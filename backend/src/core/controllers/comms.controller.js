/**
 * Communications email API (/api/comms; docs/adr/0012-communications-email.md).
 *
 *   GET  /contacts?q=           search the festival's contacts (comms:view)
 *   GET  /groups                the quick-add groups with their sizes (comms:view)
 *   POST /contacts/lookup       who each typed or pasted address is (comms:view)
 *   POST /messages/preview      the email as the first recipient will see it (comms:view)
 *   POST /messages/test         send one copy to the signed-in user (comms:publish)
 *   POST /messages              send to groups and addresses; dry_run: true only counts the people (comms:publish)
 *   GET  /messages              sent emails with their counts (comms:view)
 *   GET  /messages/:id          one email and every recipient's status (comms:view)
 */

const { query, getConnection } = require('../../config/database');
const env = require('../../config/environment');
const { getEventId } = require('../utils/eventId');
const { actorUserId, actorAdminId, FREECOMERS_ADMIN_LABEL } = require('../utils/actor');
const contacts = require('../services/commsContacts.service');
const { renderEmail, festivalSender, MAX_SUBJECT, MAX_BODY } = require('../services/commsEmail');
const sender = require('../services/commsSend.service');

const MAX_LOOKUP = 5000;

/** Subject and message from the body, or an error message. */
function readDraft(body) {
  const subject = String(body?.subject || '').replace(/[\r\n]+/g, ' ').trim();
  const text = String(body?.body || '').replace(/\r\n?/g, '\n').trim();
  if (!subject) return { error: 'Add a subject.' };
  if (subject.length > MAX_SUBJECT) return { error: `Keep the subject under ${MAX_SUBJECT} characters.` };
  if (!text) return { error: 'Write a message.' };
  if (text.length > MAX_BODY) return { error: `Keep the message under ${MAX_BODY.toLocaleString('en-IN')} characters.` };
  return { subject, text };
}

const asList = (v) => (Array.isArray(v) ? v : []).map((x) => String(x ?? '')).filter((x) => x.trim()).slice(0, MAX_LOOKUP);

async function searchContacts(req, res) {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    res.json(await contacts.searchContacts(getEventId(req), req.query.q || '', limit));
  } catch (err) {
    console.error('[Comms] searchContacts:', err.message);
    res.status(500).json({ error: 'Could not search contacts.' });
  }
}

async function listGroups(req, res) {
  try {
    res.json({ groups: await contacts.groupCounts(getEventId(req)) });
  } catch (err) {
    console.error('[Comms] listGroups:', err.message);
    res.status(500).json({ error: 'Could not load the groups.' });
  }
}

async function lookup(req, res) {
  try {
    res.json({ results: await contacts.lookupEmails(getEventId(req), asList(req.body?.emails)) });
  } catch (err) {
    console.error('[Comms] lookup:', err.message);
    res.status(500).json({ error: 'Could not check the addresses.' });
  }
}

async function preview(req, res) {
  try {
    const subject = String(req.body?.subject || '');
    const body = String(req.body?.body || '').slice(0, MAX_BODY);
    const { festivalName } = await festivalSender(getEventId(req));
    const mail = renderEmail({ subject, body, name: String(req.body?.name || '').trim(), festivalName });
    res.json({ subject: mail.subject, html: mail.html, from_name: festivalName });
  } catch (err) {
    console.error('[Comms] preview:', err.message);
    res.status(500).json({ error: 'Could not build the preview.' });
  }
}

/** Reply-To: the festival's support email, else the sender's own email. */
async function replyToFor(req, eventId) {
  const { supportEmail } = await festivalSender(eventId);
  if (contacts.isEmail(supportEmail)) return supportEmail;
  const own = contacts.normEmail(req.user?.email);
  return contacts.isEmail(own) ? own : null;
}

async function sendTest(req, res) {
  try {
    const eventId = getEventId(req);
    const draft = readDraft(req.body);
    if (draft.error) return res.status(400).json({ error: draft.error });
    const to = contacts.normEmail(req.user?.email);
    if (!contacts.isEmail(to)) return res.status(400).json({ error: 'Your account has no email address to send the test to.' });
    const { festivalName } = await festivalSender(eventId);
    const result = await sender.deliver({
      to, subject: `[Test] ${draft.subject}`, body: draft.text, name: req.user?.name || '', festivalName, replyTo: await replyToFor(req, eventId),
    });
    if (!result.sent) return res.status(502).json({ error: result.reason || 'The test email was not sent.' });
    res.json({ sent: true, to: env.comms.redirectAllTo || to, redirected: Boolean(env.comms.redirectAllTo) });
  } catch (err) {
    console.error('[Comms] sendTest:', err.message);
    res.status(500).json({ error: 'Could not send the test email.' });
  }
}

async function send(req, res) {
  const eventId = getEventId(req);
  const draft = readDraft(req.body);
  if (draft.error) return res.status(400).json({ error: draft.error });
  const groups = asList(req.body?.groups).filter((g) => contacts.GROUP_KEYS.includes(g));
  const emails = asList(req.body?.emails);
  const clientToken = String(req.body?.client_token || '').trim().slice(0, 64) || null;

  let conn;
  try {
    // A repeated request (double click, retry after a timeout) returns the email already sent
    if (clientToken) {
      const prior = await query('SELECT id, recipient_count FROM comms_messages WHERE event_id = ? AND client_token = ? LIMIT 1', [eventId, clientToken]);
      if (prior.length) return res.json({ id: prior[0].id, recipient_count: prior[0].recipient_count, repeated: true });
    }

    const { recipients, invalid } = await contacts.resolveRecipients(eventId, { groups, emails });
    if (invalid.length) return res.status(400).json({ error: `These aren't valid email addresses: ${invalid.slice(0, 5).join(', ')}${invalid.length > 5 ? '…' : ''}`, invalid });
    if (!recipients.length) return res.status(400).json({ error: 'Add at least one recipient.' });
    const max = env.comms.maxRecipientsPerMessage;
    if (recipients.length > max) {
      return res.status(400).json({ error: `One email can go to at most ${max.toLocaleString('en-IN')} people; this one has ${recipients.length.toLocaleString('en-IN')}. Split it into smaller groups.` });
    }
    // dry_run: only count the people (for the confirmation), queue nothing
    if (req.body?.dry_run === true) return res.json({ recipient_count: recipients.length, dry_run: true });

    const replyTo = await replyToFor(req, eventId);
    conn = await getConnection();
    await conn.beginTransaction();
    const [ins] = await conn.execute(
      `INSERT INTO comms_messages (event_id, subject, body_text, reply_to, groups_json, status, recipient_count, client_token, sent_by_user_id, sent_by_admin_id)
       VALUES (?, ?, ?, ?, ?, 'sending', ?, ?, ?, ?)`,
      [eventId, draft.subject, draft.text, replyTo, JSON.stringify(groups), recipients.length, clientToken, actorUserId(req), actorAdminId(req)]
    );
    const messageId = ins.insertId;
    for (let i = 0; i < recipients.length; i += 500) {
      const chunk = recipients.slice(i, i + 500);
      await conn.query(
        'INSERT INTO comms_recipients (message_id, event_id, email, name, roles) VALUES ?',
        [chunk.map((r) => [messageId, eventId, r.email, r.name ? r.name.slice(0, 255) : null, r.roles ? r.roles.slice(0, 500) : null])]
      );
    }
    await conn.commit();
    console.log(`[Comms] Event ${eventId}: email ${messageId} queued for ${recipients.length} recipient(s).`);
    sender.kick();
    res.status(201).json({ id: messageId, recipient_count: recipients.length });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    if (err.code === 'ER_DUP_ENTRY' && clientToken) {
      const prior = await query('SELECT id, recipient_count FROM comms_messages WHERE event_id = ? AND client_token = ? LIMIT 1', [eventId, clientToken]);
      if (prior.length) return res.json({ id: prior[0].id, recipient_count: prior[0].recipient_count, repeated: true });
    }
    console.error('[Comms] send:', err.message);
    res.status(500).json({ error: 'Could not send the email.' });
  } finally {
    if (conn) conn.release();
  }
}

const COUNTS = `
  SUM(r.status = 'sent') AS sent_count,
  SUM(r.status = 'failed') AS failed_count,
  SUM(r.status IN ('queued', 'sending')) AS waiting_count`;

// MAX(): one sender per email; keeps MySQL's only_full_group_by happy (individuals/organizations aren't unique per user)
const SENDER = `
  MAX(CASE WHEN m.sent_by_admin_id IS NOT NULL AND m.sent_by_user_id IS NULL THEN ?
       ELSE COALESCE(i.name, o.name, u.email) END) AS sent_by`;

function shapeMessage(m) {
  return {
    id: m.id,
    subject: m.subject,
    status: m.status,
    recipient_count: Number(m.recipient_count) || 0,
    sent_count: Number(m.sent_count) || 0,
    failed_count: Number(m.failed_count) || 0,
    waiting_count: Number(m.waiting_count) || 0,
    groups: typeof m.groups_json === 'string' ? JSON.parse(m.groups_json || '[]') : (m.groups_json || []),
    reply_to: m.reply_to,
    sent_by: m.sent_by || '',
    created_at: m.created_at,
    finished_at: m.finished_at,
  };
}

async function listMessages(req, res) {
  try {
    const eventId = getEventId(req);
    const rows = await query(
      `SELECT m.id, m.subject, m.status, m.recipient_count, m.groups_json, m.reply_to, m.created_at, m.finished_at, ${SENDER}, ${COUNTS}
       FROM comms_messages m
       LEFT JOIN comms_recipients r ON r.message_id = m.id
       LEFT JOIN users u ON u.id = m.sent_by_user_id
       LEFT JOIN individuals i ON i.user_id = u.id
       LEFT JOIN organizations o ON o.user_id = u.id
       WHERE m.event_id = ?
       GROUP BY m.id
       ORDER BY m.id DESC
       LIMIT 200`,
      [FREECOMERS_ADMIN_LABEL, eventId]
    );
    res.json({ messages: rows.map(shapeMessage) });
  } catch (err) {
    console.error('[Comms] listMessages:', err.message);
    res.status(500).json({ error: 'Could not load sent emails.' });
  }
}

async function getMessage(req, res) {
  try {
    const eventId = getEventId(req);
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(404).json({ error: 'Email not found.' });
    const rows = await query(
      `SELECT m.id, m.subject, m.body_text, m.status, m.recipient_count, m.groups_json, m.reply_to, m.created_at, m.finished_at, ${SENDER}, ${COUNTS}
       FROM comms_messages m
       LEFT JOIN comms_recipients r ON r.message_id = m.id
       LEFT JOIN users u ON u.id = m.sent_by_user_id
       LEFT JOIN individuals i ON i.user_id = u.id
       LEFT JOIN organizations o ON o.user_id = u.id
       WHERE m.id = ? AND m.event_id = ?
       GROUP BY m.id`,
      [FREECOMERS_ADMIN_LABEL, id, eventId]
    );
    if (!rows.length) return res.status(404).json({ error: 'Email not found.' });
    const recipients = await query(
      `SELECT email, name, roles, status, error, sent_at FROM comms_recipients WHERE message_id = ? ORDER BY (status = 'failed') DESC, id`,
      [id]
    );
    res.json({ message: { ...shapeMessage(rows[0]), body: rows[0].body_text }, recipients });
  } catch (err) {
    console.error('[Comms] getMessage:', err.message);
    res.status(500).json({ error: 'Could not load the email.' });
  }
}

module.exports = { searchContacts, listGroups, lookup, preview, sendTest, send, listMessages, getMessage };
