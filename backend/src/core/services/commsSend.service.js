/**
 * Background sender for Communications email (docs/adr/0012-communications-email.md).
 *
 * Every recipient is a comms_recipients row. The sender claims one queued row at a time with a single UPDATE
 * (status queued → sending), sends it, then records sent or failed. A row is only ever claimed once, so nobody gets
 * the same email twice, even if two sender loops run at the same time. Rows still queued when the server stops are
 * sent after it starts again. A row left in "sending" by a restart is not sent again (it may already have gone out):
 * it is marked failed with a reason, after a grace period.
 *
 * Rate: COMMS_SEND_RATE_PER_SEC. Dev and staging: COMMS_REDIRECT_ALL_TO sends every email to one test inbox.
 * Unsubscribe (ADR 0012 Amendment 1): a person who unsubscribed after the email was queued is skipped, not sent; each
 * copy carries its own unsubscribe link plus List-Unsubscribe / List-Unsubscribe-Post headers (one click in mail apps).
 * Formatted messages and attachments (ADR 0012 Amendment 3): body_html is used when set, and every copy carries the
 * email's attachments (commsAttachments.service.js).
 */

const { query } = require('../../config/database');
const env = require('../../config/environment');
const { sendMail } = require('./mail.service');
const { renderEmail, festivalSender } = require('./commsEmail');
const unsub = require('./commsUnsubscribe.service');
const files = require('./commsAttachments.service');

const SWEEP_MS = 30 * 1000;
const CLEANUP_EVERY = 120; // sweeps (about an hour) between removals of unsent attachment uploads
const STUCK_MINUTES = 5;
const INTERRUPTED = 'The server restarted while this email was being sent, so it may not have gone out.';
const UNSUBSCRIBED = "Unsubscribed from this festival's emails.";

let running = false;
let started = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Claim the next queued recipient, or null. */
async function claimNext() {
  const res = await query(
    `UPDATE comms_recipients SET status = 'sending', claimed_at = NOW(), id = LAST_INSERT_ID(id)
     WHERE status = 'queued' ORDER BY id LIMIT 1`
  );
  if (!res.affectedRows) return null;
  const rows = await query(
    `SELECT r.id, r.message_id, r.email, r.name, m.event_id, m.subject, m.body_text, m.body_html, m.reply_to
     FROM comms_recipients r JOIN comms_messages m ON m.id = r.message_id
     WHERE r.id = ?`, [res.insertId]
  );
  return rows[0] || null;
}

/** Mark a message finished once none of its recipients are waiting. */
async function finishMessage(messageId) {
  await query(
    `UPDATE comms_messages m
     SET m.status = IF(EXISTS (SELECT 1 FROM comms_recipients r WHERE r.message_id = m.id AND r.status = 'sent'), 'sent', 'failed'),
         m.finished_at = NOW()
     WHERE m.id = ? AND m.status = 'sending'
       AND NOT EXISTS (SELECT 1 FROM comms_recipients r WHERE r.message_id = m.id AND r.status IN ('queued', 'sending'))`,
    [messageId]
  );
}

/** Send one email now (also used for "Send a test to me"). */
async function deliver({ to, subject, body, bodyHtml, attachments, name, festivalName, replyTo, eventId }) {
  const unsubscribeUrl = eventId ? unsub.unsubscribeUrl(eventId, to) : null;
  const mail = renderEmail({ subject, body, bodyHtml, name, festivalName, unsubscribeUrl });
  const redirect = env.comms.redirectAllTo;
  return sendMail({
    to: redirect || to,
    subject: redirect ? `[To ${to}] ${mail.subject}` : mail.subject,
    text: mail.text,
    html: mail.html,
    replyTo: replyTo || undefined,
    fromName: festivalName,
    attachments: attachments && attachments.length ? attachments : undefined,
    // RFC 8058 one-click unsubscribe: mail apps POST to the link
    headers: unsubscribeUrl ? { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined,
  });
}

async function sendOne(row, senders) {
  if (!senders.has(row.event_id)) senders.set(row.event_id, await festivalSender(row.event_id));
  const { festivalName } = senders.get(row.event_id);
  if (await unsub.isSuppressed(row.event_id, row.email)) {
    await query(`UPDATE comms_recipients SET status = 'skipped', error = ? WHERE id = ?`, [UNSUBSCRIBED, row.id]);
    return;
  }
  let result;
  try {
    result = await deliver({
      to: row.email, subject: row.subject, body: row.body_text, bodyHtml: row.body_html, attachments: await files.filesForMessage(row.message_id),
      name: row.name, festivalName, replyTo: row.reply_to, eventId: row.event_id,
    });
  } catch (err) {
    result = { sent: false, reason: 'Could not prepare the email.' };
    console.error('[Comms] Failed to prepare email', row.id, err.message);
  }
  await query(
    `UPDATE comms_recipients SET status = ?, error = ?, smtp_message_id = ?, sent_at = IF(? = 'sent', NOW(), NULL) WHERE id = ?`,
    [result.sent ? 'sent' : 'failed', result.sent ? null : String(result.reason || 'Not sent.').slice(0, 255),
      result.messageId ? String(result.messageId).slice(0, 255) : null, result.sent ? 'sent' : 'failed', row.id]
  );
}

/** Send every queued email, one at a time at the configured rate. Safe to call often: one loop per process. */
async function kick() {
  if (running) return;
  running = true;
  const gapMs = 1000 / env.comms.sendRatePerSec;
  const senders = new Map(); // event_id -> festival name, for this run
  try {
    for (;;) {
      const row = await claimNext();
      if (!row) break;
      const t0 = Date.now();
      await sendOne(row, senders);
      await finishMessage(row.message_id);
      const wait = gapMs - (Date.now() - t0);
      if (wait > 0) await sleep(wait);
    }
  } catch (err) {
    console.error('[Comms] Sender stopped:', err.message);
  } finally {
    running = false;
  }
}

/** Rows left in "sending" by a restart → failed (never re-sent); then close any finished messages. */
async function sweep() {
  try {
    const stuck = await query(
      `SELECT DISTINCT message_id FROM comms_recipients WHERE status = 'sending' AND claimed_at < NOW() - INTERVAL ${STUCK_MINUTES} MINUTE`
    );
    if (stuck.length) {
      await query(
        `UPDATE comms_recipients SET status = 'failed', error = ? WHERE status = 'sending' AND claimed_at < NOW() - INTERVAL ${STUCK_MINUTES} MINUTE`,
        [INTERRUPTED]
      );
    }
    const open = await query(`SELECT id FROM comms_messages WHERE status = 'sending'`);
    for (const m of open) await finishMessage(m.id);
  } catch (err) {
    console.error('[Comms] Sweep failed:', err.message);
  }
}

/** Start the sender: picks up queued emails now and every 30 seconds (app.js, after the server starts). */
function startCommsSender() {
  if (started) return;
  started = true;
  let sweeps = 0;
  const tick = () => sweep()
    .then(() => (sweeps++ % CLEANUP_EVERY === 0 ? files.cleanUp().catch((err) => console.error('[Comms] Attachment clean-up failed:', err.message)) : null))
    .then(kick);
  tick();
  setInterval(tick, SWEEP_MS).unref();
  console.log(`[Comms] Sender started (${env.comms.sendRatePerSec}/s${env.comms.redirectAllTo ? ', redirecting every email to the test inbox' : ''}).`);
}

module.exports = { startCommsSender, kick, deliver };
