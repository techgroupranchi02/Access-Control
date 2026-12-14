/**
 * Unsubscribe for Communications email (docs/adr/0012-communications-email.md, Amendment 1).
 *
 * Every email carries a link that unsubscribes that address from that festival's Communications emails (not from
 * other festivals, and not from delegate confirmations or team invitations, which aren't bulk email). The link holds
 * a signed token: base64url({ e: eventId, m: email }) + "." + HMAC-SHA256 signature with a key derived from
 * JWT_SECRET_KEY, so it can't be forged or pointed at another address. Unsubscribed addresses are kept in
 * comms_suppressions and are skipped at send time.
 */

const crypto = require('crypto');
const { query } = require('../../config/database');
const env = require('../../config/environment');

const normEmail = (v) => String(v || '').trim().toLowerCase();
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

function key() {
  return crypto.createHmac('sha256', String(env.jwtSecret || '')).update('festiplus-comms-unsubscribe-v1').digest();
}

function makeToken(eventId, email) {
  const payload = b64url(JSON.stringify({ e: Number(eventId), m: normEmail(email) }));
  const sig = b64url(crypto.createHmac('sha256', key()).update(payload).digest());
  return `${payload}.${sig}`;
}

/** { eventId, email } for a valid token, else null. */
function readToken(token) {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig || payload.length > 600) return null;
  const expected = b64url(crypto.createHmac('sha256', key()).update(payload).digest());
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(fromB64url(payload).toString('utf8'));
    const eventId = Number(data.e);
    const email = normEmail(data.m);
    return eventId > 0 && email ? { eventId, email } : null;
  } catch {
    return null;
  }
}

/** The link put in each email. FRONTEND_URL serves /api through the same host (nginx), so no other host is needed. */
function unsubscribeUrl(eventId, email) {
  return `${String(env.frontendUrl).replace(/\/$/, '')}/api/public/comms/unsubscribe/${makeToken(eventId, email)}`;
}

/** Addresses (lower-case) of this festival that have unsubscribed, from the given list (or all when no list). */
async function suppressedSet(eventId, emails = null) {
  if (Array.isArray(emails) && !emails.length) return new Set();
  const rows = Array.isArray(emails)
    ? await query(`SELECT email FROM comms_suppressions WHERE event_id = ? AND email IN (${emails.map(() => '?').join(',')})`, [eventId, ...emails.map(normEmail)])
    : await query('SELECT email FROM comms_suppressions WHERE event_id = ?', [eventId]);
  return new Set(rows.map((r) => r.email));
}

async function isSuppressed(eventId, email) {
  const rows = await query('SELECT 1 FROM comms_suppressions WHERE event_id = ? AND email = ? LIMIT 1', [eventId, normEmail(email)]);
  return rows.length > 0;
}

/** Record an unsubscribe (idempotent). */
async function suppress(eventId, email, { source = 'link' } = {}) {
  await query(
    `INSERT INTO comms_suppressions (event_id, email, reason, source) VALUES (?, ?, 'unsubscribed', ?)
     ON DUPLICATE KEY UPDATE email = email`,
    [eventId, normEmail(email), String(source).slice(0, 20)]
  );
}

/** Undo an unsubscribe (the "Subscribe again" button on the confirmation page). */
async function unsuppress(eventId, email) {
  await query('DELETE FROM comms_suppressions WHERE event_id = ? AND email = ?', [eventId, normEmail(email)]);
}

module.exports = { makeToken, readToken, unsubscribeUrl, suppressedSet, isSuppressed, suppress, unsuppress };
