/**
 * Communications email API (/api/comms; docs/adr/0012-communications-email.md).
 *
 *   GET  /contacts?q=           search the festival's contacts (comms:view)
 *   GET  /groups                the quick-add groups with their sizes (comms:view)
 *   POST /contacts/lookup       who each typed or pasted address is (comms:view)
 *   POST /messages/preview      the email as the first recipient will see it (comms:view)
 *   POST /messages/test         send one copy to the signed-in user (comms:publish)
 *   POST /messages              send to groups and addresses; dry_run: true only counts the people (comms:publish)
 *   GET  /messages              sent emails with their counts, a page at a time (comms:view)
 *   GET  /messages/:id          one email, its attachments and a page of its recipients' statuses (comms:view)
 *   GET  /templates             the festival's saved templates (comms:publish; ADR 0012 Amendment 3)
 *   POST /templates             save a template; a name already used replaces that template (comms:publish)
 *   DELETE /templates/:id       delete a template (comms:publish)
 *   GET  /attachments/limits    attachment limits for the screen (comms:publish)
 *   POST /attachments           start an upload { file_name, size } (comms:publish)
 *   POST /attachments/:id/chunk add the next piece { offset, data (base64) }; pieces stay under the proxy's 1 MB
 *   DELETE /attachments/:id     remove an upload that wasn't sent (comms:publish)
 * Public (no sign-in; ADR 0012 Amendment 1), mounted at /api/public/comms:
 *   GET  /unsubscribe/:token    page asking to confirm
 *   POST /unsubscribe/:token    unsubscribe (the page's button, or one click from a mail app, RFC 8058)
 *   POST /unsubscribe/:token/undo  subscribe again (the button on the confirmation page)
 */

const { query, getConnection } = require('../../config/database');
const env = require('../../config/environment');
const { getEventId } = require('../utils/eventId');
const { actorUserId, actorAdminId, FREECOMERS_ADMIN_LABEL } = require('../utils/actor');
const contacts = require('../services/commsContacts.service');
const { renderEmail, festivalSender, MAX_SUBJECT, MAX_BODY } = require('../services/commsEmail');
const sender = require('../services/commsSend.service');
const unsub = require('../services/commsUnsubscribe.service');
const rich = require('../services/commsRichText.service');
const files = require('../services/commsAttachments.service');

const MAX_LOOKUP = 5000;

/**
 * Subject and message from the body, or an error message. A formatted message (body_html, from the editor) is
 * cleaned here and its plain-text copy kept as text; otherwise body is a plain-text message.
 */
function readDraft(body) {
  const subject = String(body?.subject || '').replace(/[\r\n]+/g, ' ').trim();
  if (!subject) return { error: 'Add a subject.' };
  if (subject.length > MAX_SUBJECT) return { error: `Keep the subject under ${MAX_SUBJECT} characters.` };
  if (typeof body?.body_html === 'string') {
    if (body.body_html.length > rich.MAX_HTML) return { error: 'The message is too long.' };
    const html = rich.cleanHtml(body.body_html);
    if (rich.isEmpty(html)) return { error: 'Write a message.' };
    const text = rich.htmlToText(html);
    if (text.length > MAX_BODY) return { error: `Keep the message under ${MAX_BODY.toLocaleString('en-IN')} characters.` };
    return { subject, text, html };
  }
  const text = String(body?.body || '').replace(/\r\n?/g, '\n').trim();
  if (!text) return { error: 'Write a message.' };
  if (text.length > MAX_BODY) return { error: `Keep the message under ${MAX_BODY.toLocaleString('en-IN')} characters.` };
  return { subject, text, html: null };
}

const actorOf = (req) => ({ userId: actorUserId(req), adminId: actorAdminId(req) });

const asList = (v) => (Array.isArray(v) ? v : []).map((x) => String(x ?? '')).filter((x) => x.trim()).slice(0, MAX_LOOKUP);

const n = (v) => Number(v || 0).toLocaleString('en-IN');

/**
 * Emails queued in the last 24 hours (ADR 0012 Amendment 2): all festivals, this festival, and this festival's
 * addresses not linked to it. Unsubscribed people (skipped) are never sent, so they don't count.
 * run(sql, params) returns the rows (query(), or a transaction's connection).
 */
async function usedToday(run, eventId) {
  const rows = await run(
    `SELECT COUNT(*) AS total, COALESCE(SUM(m.event_id = ?), 0) AS festival, COALESCE(SUM(m.event_id = ? AND r.roles = ?), 0) AS unlinked
       FROM comms_recipients r JOIN comms_messages m ON m.id = r.message_id
      WHERE m.created_at >= NOW() - INTERVAL 1 DAY AND r.status <> 'skipped'`,
    [eventId, eventId, contacts.NOT_LINKED]
  );
  const u = rows[0] || {};
  return { total: Number(u.total || 0), festival: Number(u.festival || 0), unlinked: Number(u.unlinked || 0) };
}

/** How many more addresses not linked to the festival it may email today; null when there is no cap. */
function unlinkedLeft(used) {
  const cap = env.comms.unlinkedDailyLimit;
  return cap ? Math.max(cap - used.unlinked, 0) : null;
}

/** The error to show when sending to these people would go over a daily cap, else null. */
function overCap(used, people) {
  const { dailyLimitTotal: total, dailyLimitPerEvent: festival, unlinkedDailyLimit: unlinked } = env.comms;
  const count = people.length;
  const unlinkedCount = people.filter((r) => r.roles === contacts.NOT_LINKED).length;
  if (festival && used.festival + count > festival) {
    return `This festival can send at most ${n(festival)} emails a day. ${n(Math.max(festival - used.festival, 0))} can still be sent in the next 24 hours; this email has ${n(count)}.`;
  }
  if (total && used.total + count > total) {
    return `Communications can send at most ${n(total)} emails a day across all festivals, to keep the shared mail account safe. ${n(Math.max(total - used.total, 0))} can still be sent in the next 24 hours; this email has ${n(count)}.`;
  }
  if (unlinked && unlinkedCount && used.unlinked + unlinkedCount > unlinked) {
    return `At most ${n(unlinked)} addresses not linked to this festival can be emailed a day. ${n(unlinkedLeft(used))} can still be added in the next 24 hours; this email has ${n(unlinkedCount)}.`;
  }
  return null;
}

async function searchContacts(req, res) {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const eventId = getEventId(req);
    const out = await contacts.searchContacts(eventId, req.query.q || '', limit);
    const off = await unsub.suppressedSet(eventId, out.contacts.map((c) => c.email));
    out.contacts = out.contacts.map((c) => ({ ...c, unsubscribed: off.has(c.email) }));
    res.json(out);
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
    const eventId = getEventId(req);
    const results = await contacts.lookupEmails(eventId, asList(req.body?.emails));
    const off = await unsub.suppressedSet(eventId, results.filter((r) => r.valid).map((r) => r.email));
    // How many more unlinked addresses the festival may email today, so New email can warn before Send
    const used = await usedToday(query, eventId);
    res.json({
      results: results.map((r) => (r.valid ? { ...r, unsubscribed: off.has(r.email) } : r)),
      unlinked_limit: env.comms.unlinkedDailyLimit || null,
      unlinked_remaining: unlinkedLeft(used),
    });
  } catch (err) {
    console.error('[Comms] lookup:', err.message);
    res.status(500).json({ error: 'Could not check the addresses.' });
  }
}

async function preview(req, res) {
  try {
    const subject = String(req.body?.subject || '');
    const body = String(req.body?.body || '').slice(0, MAX_BODY);
    const bodyHtml = typeof req.body?.body_html === 'string' ? req.body.body_html.slice(0, rich.MAX_HTML) : null;
    const { festivalName } = await festivalSender(getEventId(req));
    const mail = renderEmail({ subject, body, bodyHtml, name: String(req.body?.name || '').trim(), festivalName });
    res.json({ subject: mail.subject, html: mail.html, from_name: festivalName });
  } catch (err) {
    console.error('[Comms] preview:', err.message);
    res.status(500).json({ error: 'Could not build the preview.' });
  }
}

/** Reply-To: the festival's support email, else the sender's own email. */
/**
 * Where replies and test emails go: the festival's email (its Help Desk Email, else its owner's account email;
 * ADR 0012 Amendment 6), and only when the festival has neither, the email of the staff member sending.
 */
async function festivalAddress(req, eventId) {
  const { festivalEmail } = await festivalSender(eventId);
  if (contacts.isEmail(festivalEmail)) return festivalEmail;
  const own = contacts.normEmail(req.user?.email);
  return contacts.isEmail(own) ? own : null;
}

async function sendTest(req, res) {
  try {
    const eventId = getEventId(req);
    const draft = readDraft(req.body);
    if (draft.error) return res.status(400).json({ error: draft.error });
    // The test goes to the festival's email, the address replies go to
    const to = await festivalAddress(req, eventId);
    if (!to) return res.status(400).json({ error: "The festival has no email address to send the test to. Add a Help Desk Email in Settings › Audience › Step 4." });
    const picked = await files.checkIds(eventId, actorOf(req), req.body?.attachment_ids);
    const { festivalName } = await festivalSender(eventId);
    const result = await sender.deliver({
      to, subject: `[Test] ${draft.subject}`, body: draft.text, bodyHtml: draft.html, attachments: await files.filesByIds(eventId, picked.map((a) => a.id)),
      name: req.user?.name || '', festivalName, replyTo: to, eventId,
    });
    if (!result.sent) return res.status(502).json({ error: result.reason || 'The test email was not sent.' });
    res.json({ sent: true, to: env.comms.redirectAllTo || to, redirected: Boolean(env.comms.redirectAllTo) });
  } catch (err) {
    if (err instanceof files.AttachmentError) return res.status(err.status).json({ error: err.message });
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
  let locked = false;
  try {
    // A repeated request (double click, retry after a timeout) returns the email already sent
    if (clientToken) {
      const prior = await query('SELECT id, recipient_count FROM comms_messages WHERE event_id = ? AND client_token = ? LIMIT 1', [eventId, clientToken]);
      if (prior.length) return res.json({ id: prior[0].id, recipient_count: prior[0].recipient_count, repeated: true });
    }

    const { recipients, invalid } = await contacts.resolveRecipients(eventId, { groups, emails });
    if (invalid.length) return res.status(400).json({ error: `These aren't valid email addresses: ${invalid.slice(0, 5).join(', ')}${invalid.length > 5 ? '…' : ''}`, invalid });
    if (!recipients.length) return res.status(400).json({ error: 'Add at least one recipient.' });
    // People who unsubscribed from this festival's emails are left out (recorded as skipped)
    const off = await unsub.suppressedSet(eventId, recipients.map((r) => r.email));
    const sendable = recipients.filter((r) => !off.has(r.email));
    if (!sendable.length) return res.status(400).json({ error: "Everyone you picked has unsubscribed from this festival's emails." });
    const max = env.comms.maxRecipientsPerMessage;
    if (sendable.length > max) {
      return res.status(400).json({ error: `One email can go to at most ${max.toLocaleString('en-IN')} people; this one has ${sendable.length.toLocaleString('en-IN')}. Split it into smaller groups.` });
    }
    // Daily caps (ADR 0012 Amendment 2); checked again under the lock below
    const capError = overCap(await usedToday(query, eventId), sendable);
    if (capError) return res.status(400).json({ error: capError, code: 'daily_limit' });
    // Attachments (ADR 0012 Amendment 3): finished uploads of this person, within the limits
    const attachmentIds = req.body?.attachment_ids;
    await files.checkIds(eventId, actorOf(req), attachmentIds);
    // dry_run: only count the people (for the confirmation), queue nothing
    if (req.body?.dry_run === true) return res.json({ recipient_count: sendable.length, unsubscribed_count: off.size, dry_run: true });

    const replyTo = await festivalAddress(req, eventId);
    conn = await getConnection();
    // One send at a time counts and queues, so two sends can't both fit under a cap
    const [[lock]] = await conn.query("SELECT GET_LOCK('comms_daily_limit', 10) AS ok");
    if (!lock || lock.ok !== 1) return res.status(503).json({ error: 'Another email is being queued. Try again in a moment.' });
    locked = true;
    const capNow = overCap(await usedToday(async (sql, params) => (await conn.execute(sql, params))[0], eventId), sendable);
    if (capNow) return res.status(400).json({ error: capNow, code: 'daily_limit' });
    await conn.beginTransaction();
    const [ins] = await conn.execute(
      `INSERT INTO comms_messages (event_id, subject, body_text, body_html, reply_to, groups_json, status, recipient_count, client_token, sent_by_user_id, sent_by_admin_id)
       VALUES (?, ?, ?, ?, ?, ?, 'sending', ?, ?, ?, ?)`,
      [eventId, draft.subject, draft.text, draft.html, replyTo, JSON.stringify(groups), sendable.length, clientToken, actorUserId(req), actorAdminId(req)]
    );
    const messageId = ins.insertId;
    // Checked again with the rows locked, then linked to this email
    const attached = await files.checkIds(eventId, actorOf(req), attachmentIds, conn);
    await files.claimForMessage(conn, eventId, attached.map((a) => a.id), messageId);
    for (let i = 0; i < recipients.length; i += 500) {
      const chunk = recipients.slice(i, i + 500);
      await conn.query(
        'INSERT INTO comms_recipients (message_id, event_id, email, name, roles, status, error) VALUES ?',
        [chunk.map((r) => [messageId, eventId, r.email, r.name ? r.name.slice(0, 255) : null, r.roles ? r.roles.slice(0, 500) : null,
          off.has(r.email) ? 'skipped' : 'queued', off.has(r.email) ? "Unsubscribed from this festival's emails." : null])]
      );
    }
    await conn.commit();
    console.log(`[Comms] Event ${eventId}: email ${messageId} queued for ${sendable.length} recipient(s), ${off.size} unsubscribed left out.`);
    sender.kick();
    res.status(201).json({ id: messageId, recipient_count: sendable.length, unsubscribed_count: off.size });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    if (err.code === 'ER_DUP_ENTRY' && clientToken) {
      const prior = await query('SELECT id, recipient_count FROM comms_messages WHERE event_id = ? AND client_token = ? LIMIT 1', [eventId, clientToken]);
      if (prior.length) return res.json({ id: prior[0].id, recipient_count: prior[0].recipient_count, repeated: true });
    }
    if (err instanceof files.AttachmentError) return res.status(err.status).json({ error: err.message });
    console.error('[Comms] send:', err.message);
    res.status(500).json({ error: 'Could not send the email.' });
  } finally {
    if (conn && locked) await conn.query("SELECT RELEASE_LOCK('comms_daily_limit')").catch(() => {});
    if (conn) conn.release();
  }
}

const COUNTS = `
  SUM(r.status = 'sent') AS sent_count,
  SUM(r.status = 'failed') AS failed_count,
  SUM(r.status IN ('queued', 'sending')) AS waiting_count,
  SUM(r.status = 'skipped') AS skipped_count`;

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
    skipped_count: Number(m.skipped_count) || 0,
    groups: typeof m.groups_json === 'string' ? JSON.parse(m.groups_json || '[]') : (m.groups_json || []),
    reply_to: m.reply_to,
    sent_by: m.sent_by || '',
    created_at: m.created_at,
    finished_at: m.finished_at,
    attachment_count: Number(m.attachment_count) || 0,
  };
}

/**
 * How many more emails this festival can send in the next 24 hours: the tighter of the per-festival and all-festivals
 * caps (ADR 0012 Amendment 2), for the page header. limit and left are null when neither cap is set.
 */
async function allowance(req, res) {
  try {
    const used = await usedToday(query, getEventId(req));
    const { dailyLimitTotal: total, dailyLimitPerEvent: festival, maxRecipientsPerMessage: perEmail } = env.comms;
    const caps = [];
    if (festival) caps.push({ limit: festival, left: Math.max(festival - used.festival, 0) });
    if (total) caps.push({ limit: total, left: Math.max(total - used.total, 0) });
    const tightest = caps.sort((a, b) => a.left - b.left)[0] || { limit: null, left: null };
    res.json({ ...tightest, per_email: perEmail });
  } catch (err) {
    console.error('[Comms] allowance:', err.message);
    res.status(500).json({ error: 'Could not load the daily limit.' });
  }
}

/** Page size from the query: one of the allowed sizes, else the default. */
function pageSizeOf(value, allowed, fallback) {
  const n = parseInt(value, 10);
  return allowed.includes(n) ? n : fallback;
}
const pageOf = (value) => Math.max(parseInt(value, 10) || 1, 1);
const likeText = (value) => `%${String(value).replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
const searchText = (value) => String(value || '').trim().slice(0, 100);
const SENT_PAGE_SIZES = [25, 50, 100];
const RECIPIENT_PAGE_SIZES = [25, 50, 100];
const RECIPIENT_FILTERS = {
  sent: "r.status = 'sent'",
  failed: "r.status = 'failed'",
  waiting: "r.status IN ('queued', 'sending')",
  skipped: "r.status = 'skipped'",
};

/**
 * Sent emails, newest first, a page at a time. Query: page, page_size (25/50/100), q (subject or sender), around (an
 * email id: returns the page that holds it, for coming back from that email). total counts the matches, total_all
 * every email of the festival.
 */
async function listMessages(req, res) {
  try {
    const eventId = getEventId(req);
    const pageSize = pageSizeOf(req.query.page_size, SENT_PAGE_SIZES, SENT_PAGE_SIZES[0]);
    const q = searchText(req.query.q);
    const where = ['m.event_id = ?'];
    const params = [eventId];
    if (q) {
      const like = likeText(q);
      where.push(`(m.subject LIKE ? OR i.name LIKE ? OR o.name LIKE ? OR u.email LIKE ?
        OR (m.sent_by_admin_id IS NOT NULL AND m.sent_by_user_id IS NULL AND ? LIKE ?))`);
      params.push(like, like, like, like, FREECOMERS_ADMIN_LABEL, like);
    }
    const from = `FROM comms_messages m
       LEFT JOIN users u ON u.id = m.sent_by_user_id
       LEFT JOIN individuals i ON i.user_id = u.id
       LEFT JOIN organizations o ON o.user_id = u.id
       WHERE ${where.join(' AND ')}`;
    const [{ total }] = await query(`SELECT COUNT(DISTINCT m.id) AS total ${from}`, params);
    const [{ totalAll }] = q
      ? await query('SELECT COUNT(*) AS totalAll FROM comms_messages WHERE event_id = ?', [eventId])
      : [{ totalAll: total }];
    const totalPages = Math.max(Math.ceil(Number(total) / pageSize), 1);

    let page = pageOf(req.query.page);
    const around = parseInt(req.query.around, 10);
    if (around && !q) {
      const [hit] = await query(
        'SELECT (SELECT COUNT(*) FROM comms_messages n WHERE n.event_id = m.event_id AND n.id > m.id) AS newer FROM comms_messages m WHERE m.id = ? AND m.event_id = ?',
        [around, eventId]
      );
      if (hit) page = Math.floor(Number(hit.newer) / pageSize) + 1;
    }
    page = Math.min(page, totalPages);
    const offset = (page - 1) * pageSize;

    // page_size and offset are whole numbers checked above (placeholders aren't reliable for LIMIT with execute)
    const rows = await query(
      `SELECT m.id, m.subject, m.status, m.recipient_count, m.groups_json, m.reply_to, m.created_at, m.finished_at, ${SENDER}, ${COUNTS},
              (SELECT COUNT(*) FROM comms_attachments a WHERE a.message_id = m.id) AS attachment_count
       FROM comms_messages m
       LEFT JOIN comms_recipients r ON r.message_id = m.id
       LEFT JOIN users u ON u.id = m.sent_by_user_id
       LEFT JOIN individuals i ON i.user_id = u.id
       LEFT JOIN organizations o ON o.user_id = u.id
       WHERE ${where.join(' AND ')}
       GROUP BY m.id
       ORDER BY m.id DESC
       LIMIT ${pageSize} OFFSET ${offset}`,
      [FREECOMERS_ADMIN_LABEL, ...params]
    );
    res.json({
      messages: rows.map(shapeMessage),
      page,
      page_size: pageSize,
      total: Number(total),
      total_all: Number(totalAll),
      total_pages: totalPages,
    });
  } catch (err) {
    console.error('[Comms] listMessages:', err.message);
    res.status(500).json({ error: 'Could not load sent emails.' });
  }
}

/**
 * One email with its attachments and a page of its recipients (failed and unsubscribed first). Query: page, page_size
 * (25/50/100, default 50), status (sent / failed / waiting / skipped), q (name or address). The message's counts always
 * cover every recipient; recipients_total counts the matches.
 */
async function getMessage(req, res) {
  try {
    const eventId = getEventId(req);
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(404).json({ error: 'Email not found.' });
    const rows = await query(
      `SELECT m.id, m.subject, m.body_text, m.body_html, m.status, m.recipient_count, m.groups_json, m.reply_to, m.created_at, m.finished_at, ${SENDER}, ${COUNTS}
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

    const pageSize = pageSizeOf(req.query.page_size, RECIPIENT_PAGE_SIZES, 50);
    const where = ['r.message_id = ?'];
    const params = [id];
    if (RECIPIENT_FILTERS[req.query.status]) where.push(RECIPIENT_FILTERS[req.query.status]);
    const q = searchText(req.query.q);
    if (q) {
      const like = likeText(q);
      where.push('(r.email LIKE ? OR r.name LIKE ?)');
      params.push(like, like);
    }
    const [{ total }] = await query(`SELECT COUNT(*) AS total FROM comms_recipients r WHERE ${where.join(' AND ')}`, params);
    const totalPages = Math.max(Math.ceil(Number(total) / pageSize), 1);
    const page = Math.min(pageOf(req.query.page), totalPages);
    const recipients = await query(
      `SELECT r.email, r.name, r.roles, r.status, r.error, r.sent_at FROM comms_recipients r
       WHERE ${where.join(' AND ')}
       ORDER BY (r.status = 'failed') DESC, (r.status = 'skipped') DESC, r.id
       LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
      params
    );
    const attachments = await files.listForMessage(id);
    res.json({
      message: { ...shapeMessage(rows[0]), body: rows[0].body_text, body_html: rows[0].body_html || null, attachments },
      recipients,
      page,
      page_size: pageSize,
      recipients_total: Number(total),
      total_pages: totalPages,
    });
  } catch (err) {
    console.error('[Comms] getMessage:', err.message);
    res.status(500).json({ error: 'Could not load the email.' });
  }
}

// ── Saved templates (ADR 0012 Amendment 3) ───────────────────────────

const TEMPLATE_NAME_MAX = 100;
const MAX_TEMPLATES = 200;

async function listTemplates(req, res) {
  try {
    const rows = await query(
      'SELECT id, name, subject, body_html, updated_at FROM comms_templates WHERE event_id = ? ORDER BY name LIMIT ?',
      [getEventId(req), MAX_TEMPLATES]
    );
    res.json({ templates: rows });
  } catch (err) {
    console.error('[Comms] listTemplates:', err.message);
    res.status(500).json({ error: 'Could not load the templates.' });
  }
}

/** Save a template; a name already used in this festival replaces that template. */
async function saveTemplate(req, res) {
  try {
    const eventId = getEventId(req);
    const name = String(req.body?.name || '').replace(/\s+/g, ' ').trim();
    const subject = String(req.body?.subject || '').replace(/[\r\n]+/g, ' ').trim();
    if (!name) return res.status(400).json({ error: 'Give the template a name.' });
    if (name.length > TEMPLATE_NAME_MAX) return res.status(400).json({ error: `Keep the name under ${TEMPLATE_NAME_MAX} characters.` });
    if (subject.length > MAX_SUBJECT) return res.status(400).json({ error: `Keep the subject under ${MAX_SUBJECT} characters.` });
    if (typeof req.body?.body_html !== 'string' || req.body.body_html.length > rich.MAX_HTML) return res.status(400).json({ error: 'Write a message.' });
    const html = rich.cleanHtml(req.body.body_html);
    if (rich.isEmpty(html)) return res.status(400).json({ error: 'Write a message.' });
    const existing = await query('SELECT id FROM comms_templates WHERE event_id = ? AND name = ? LIMIT 1', [eventId, name]);
    if (!existing.length) {
      const [{ n }] = await query('SELECT COUNT(*) AS n FROM comms_templates WHERE event_id = ?', [eventId]);
      if (Number(n) >= MAX_TEMPLATES) return res.status(400).json({ error: `A festival can keep at most ${MAX_TEMPLATES} templates. Delete one first.` });
    }
    await query(
      `INSERT INTO comms_templates (event_id, name, subject, body_html, saved_by_user_id, saved_by_admin_id) VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE subject = VALUES(subject), body_html = VALUES(body_html), saved_by_user_id = VALUES(saved_by_user_id), saved_by_admin_id = VALUES(saved_by_admin_id)`,
      [eventId, name, subject, html, actorUserId(req), actorAdminId(req)]
    );
    const [tpl] = await query('SELECT id, name, subject, body_html, updated_at FROM comms_templates WHERE event_id = ? AND name = ? LIMIT 1', [eventId, name]);
    res.status(existing.length ? 200 : 201).json({ template: tpl, replaced: Boolean(existing.length) });
  } catch (err) {
    console.error('[Comms] saveTemplate:', err.message);
    res.status(500).json({ error: 'Could not save the template.' });
  }
}

async function deleteTemplate(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    const result = await query('DELETE FROM comms_templates WHERE id = ? AND event_id = ?', [id || 0, getEventId(req)]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Template not found.' });
    res.json({ deleted: true });
  } catch (err) {
    console.error('[Comms] deleteTemplate:', err.message);
    res.status(500).json({ error: 'Could not delete the template.' });
  }
}

// ── Attachments (ADR 0012 Amendment 3) ───────────────────────────────

function attachmentError(res, err, what) {
  if (err instanceof files.AttachmentError) return res.status(err.status).json({ error: err.message });
  console.error(`[Comms] ${what}:`, err.message);
  return res.status(500).json({ error: 'Could not upload the file.' });
}

async function attachmentLimits(req, res) {
  res.json(files.limits());
}

async function startAttachment(req, res) {
  try {
    const out = await files.start(getEventId(req), actorOf(req), { fileName: req.body?.file_name, size: req.body?.size });
    res.status(201).json(out);
  } catch (err) {
    attachmentError(res, err, 'startAttachment');
  }
}

async function attachmentChunk(req, res) {
  try {
    const out = await files.appendChunk(getEventId(req), actorOf(req), parseInt(req.params.id, 10) || 0, { offset: req.body?.offset, data: req.body?.data });
    res.json(out);
  } catch (err) {
    attachmentError(res, err, 'attachmentChunk');
  }
}

async function deleteAttachment(req, res) {
  try {
    await files.remove(getEventId(req), actorOf(req), parseInt(req.params.id, 10) || 0);
    res.json({ deleted: true });
  } catch (err) {
    attachmentError(res, err, 'deleteAttachment');
  }
}

// ── Public unsubscribe page (no sign-in) ─────────────────────────────

const escHtml = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** a***@example.com: the link may be forwarded, so the page doesn't print the whole address. */
function maskEmail(email) {
  const [user, domain] = String(email).split('@');
  return `${user.slice(0, 1)}${'*'.repeat(Math.max(user.length - 1, 2))}@${domain}`;
}

function page(res, status, title, bodyHtml) {
  res.status(status).type('html').send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${escHtml(title)}</title>
<style>
  body { margin: 0; background: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #27272a; }
  main { max-width: 480px; margin: 64px auto; padding: 32px 28px; background: #fff; border-radius: 10px; box-shadow: 0 1px 3px rgba(0,0,0,.08); }
  h1 { margin: 0 0 12px; font-size: 20px; color: #18181b; }
  p { margin: 0 0 14px; font-size: 15px; line-height: 1.6; }
  .muted { color: #71717a; font-size: 13px; }
  button { padding: 10px 18px; border: 0; border-radius: 8px; background: #b91c1c; color: #fff; font-size: 15px; font-weight: 600; cursor: pointer; }
  button:focus-visible { outline: 3px solid #fca5a5; outline-offset: 2px; }
  button.secondary { background: #fff; color: #27272a; border: 1px solid #d4d4d8; }
</style></head><body><main>${bodyHtml}</main></body></html>`);
}

async function unsubscribeTarget(req) {
  const t = unsub.readToken(req.params.token);
  if (!t) return null;
  const { festivalName } = await festivalSender(t.eventId);
  return { ...t, festivalName: festivalName || 'this festival' };
}

/** The confirmation, with a way back for an accidental click. */
function unsubscribedHtml(t, token) {
  return `<h1>You're unsubscribed</h1><p>${escHtml(maskEmail(t.email))} won't get any more emails from ${escHtml(t.festivalName)} sent through FestiPlus.</p>
<form method="post" action="${escHtml(encodeURIComponent(token))}/undo"><button type="submit" class="secondary">Subscribe again</button></form>
<p class="muted">Clicked by mistake? Subscribe again and you'll get the festival's emails as before.</p>`;
}

const INVALID = '<h1>This link isn\'t valid</h1><p>The unsubscribe link is incomplete or was changed. Use the link at the bottom of the email you received.</p>';

async function unsubscribePage(req, res) {
  try {
    const t = await unsubscribeTarget(req);
    if (!t) return page(res, 400, 'Link not valid', INVALID);
    if (await unsub.isSuppressed(t.eventId, t.email)) {
      return page(res, 200, 'Unsubscribed', unsubscribedHtml(t, req.params.token));
    }
    return page(res, 200, 'Unsubscribe', `<h1>Unsubscribe from ${escHtml(t.festivalName)}?</h1>
<p>${escHtml(maskEmail(t.email))} will stop getting emails that ${escHtml(t.festivalName)} sends to its delegates, filmmakers, jury and team through FestiPlus.</p>
<form method="post"><button type="submit">Unsubscribe</button></form>
<p class="muted">Other festivals' emails, and messages about your own registration or submission, aren't affected.</p>`);
  } catch (err) {
    console.error('[Comms] unsubscribePage:', err.message);
    return page(res, 500, 'Something went wrong', '<h1>Something went wrong</h1><p>Please try the link again in a few minutes.</p>');
  }
}

async function unsubscribe(req, res) {
  try {
    const t = await unsubscribeTarget(req);
    if (!t) return page(res, 400, 'Link not valid', INVALID);
    const oneClick = String(req.body?.['List-Unsubscribe'] || '') === 'One-Click';
    await unsub.suppress(t.eventId, t.email, { source: oneClick ? 'one-click' : 'link' });
    console.log(`[Comms] Event ${t.eventId}: an address unsubscribed (${oneClick ? 'one-click' : 'link'}).`);
    return page(res, 200, 'Unsubscribed', unsubscribedHtml(t, req.params.token));
  } catch (err) {
    console.error('[Comms] unsubscribe:', err.message);
    return page(res, 500, 'Something went wrong', '<h1>Something went wrong</h1><p>You weren\'t unsubscribed. Please try the link again in a few minutes.</p>');
  }
}

async function resubscribe(req, res) {
  try {
    const t = await unsubscribeTarget(req);
    if (!t) return page(res, 400, 'Link not valid', INVALID);
    await unsub.unsuppress(t.eventId, t.email);
    console.log(`[Comms] Event ${t.eventId}: an address subscribed again.`);
    return page(res, 200, 'Subscribed again', `<h1>You're subscribed again</h1><p>${escHtml(maskEmail(t.email))} will get ${escHtml(t.festivalName)}'s emails again.</p>`);
  } catch (err) {
    console.error('[Comms] resubscribe:', err.message);
    return page(res, 500, 'Something went wrong', '<h1>Something went wrong</h1><p>Please try again in a few minutes.</p>');
  }
}

module.exports = {
  searchContacts, listGroups, lookup, preview, sendTest, send, listMessages, getMessage, allowance,
  listTemplates, saveTemplate, deleteTemplate, attachmentLimits, startAttachment, attachmentChunk, deleteAttachment,
  unsubscribePage, unsubscribe, resubscribe,
};
