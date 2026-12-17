/**
 * Festival contacts for Communications email (docs/adr/0012-communications-email.md).
 *
 * Everyone whose email is linked to the festival, one entry per address (lower-case, trimmed), with every role
 * the person has there:
 *   delegates   saas_attendees of the festival                         "Delegate · KB26-0275 · Day Pass"
 *   filmmakers  film_festivals_submissions → users (paid / submitted)  "Filmmaker · 2 films"
 *   jury        user_event_groups, Jury group                          "Jury"
 *   team        user_event_groups (other groups) + custom groups       "Team · Admin, Volunteer"
 *   invites     team_invitations still pending                         "Invited to the team"
 * Filmmakers are read from users.email directly, never from submissions.email: the submissions sync fills a missing
 * address with a placeholder that must never be emailed.
 */

const { query } = require('../../config/database');
const { prefixFor, delegateLabel } = require('./delegateLabel.service');

const GROUPS = [
  { key: 'delegates', label: 'All delegates' },
  { key: 'filmmakers', label: 'All filmmakers' },
  { key: 'jury', label: 'Jury' },
  { key: 'team', label: 'Team' },
];
const GROUP_KEYS = GROUPS.map((g) => g.key);

const EMAIL_RE = /^[^\s@<>"(),;:]+@[^\s@<>"(),;:]+\.[^\s@<>"(),;:]{2,}$/;
const normEmail = (v) => String(v || '').trim().toLowerCase();
const isEmail = (v) => typeof v === 'string' && v.length <= 254 && EMAIL_RE.test(v);
const cleanName = (v) => String(v || '').replace(/\s+/g, ' ').trim();
const parseJson = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw) || {}; } catch { return {}; }
};

const CACHE_MS = 20 * 1000;
const cache = new Map(); // eventId -> { at, contacts }

/** All contacts of a festival: Map email -> { email, name, roles: [label], sources: Set } */
async function loadContacts(eventId, { fresh = false } = {}) {
  const key = Number(eventId);
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.contacts;

  const [prefix, delegates, filmmakers, members, customMembers, invites] = await Promise.all([
    prefixFor(key),
    query(
      `SELECT sa.attendee_id, sa.name, sa.email, sa.custom_data, COALESCE(ac.name, sa.delegate_category) AS category
       FROM saas_attendees sa
       LEFT JOIN audience_categories ac ON ac.event_id = sa.event_id AND ac.code = sa.delegate_category
       WHERE sa.event_id = ? AND sa.email IS NOT NULL AND TRIM(sa.email) <> ''
       ORDER BY sa.attendee_id`, [key]),
    query(
      `SELECT u.email, MAX(COALESCE(i.name, o.name)) AS name, COUNT(DISTINCT ffs.film_festivals_submission_id) AS films
       FROM film_festivals_submissions ffs
       JOIN film_festivals ff ON ff.film_festival_id = ffs.festival_id
       JOIN users u ON u.id = ffs.user_id
       LEFT JOIN individuals i ON i.user_id = u.id
       LEFT JOIN organizations o ON o.user_id = u.id
       WHERE ff.event_id = ? AND u.email IS NOT NULL AND TRIM(u.email) <> ''
         AND (ffs.submission_status IN ('submitted', 'refunded') OR ffs.transaction_record_id IS NOT NULL)
       GROUP BY u.email`, [key]),
    query(
      `SELECT u.email, COALESCE(i.name, o.name) AS name, g.group_key, g.label
       FROM user_event_groups ueg
       JOIN \`groups\` g ON g.id = ueg.group_id
       JOIN users u ON u.id = ueg.user_id
       LEFT JOIN individuals i ON i.user_id = u.id
       LEFT JOIN organizations o ON o.user_id = u.id
       WHERE ueg.event_id = ? AND u.email IS NOT NULL AND TRIM(u.email) <> ''`, [key]),
    query(
      `SELECT u.email, COALESCE(i.name, o.name) AS name, ecg.name AS label
       FROM user_event_custom_groups uecg
       JOIN event_custom_groups ecg ON ecg.id = uecg.custom_group_id AND ecg.event_id = uecg.event_id
       JOIN users u ON u.id = uecg.user_id
       LEFT JOIN individuals i ON i.user_id = u.id
       LEFT JOIN organizations o ON o.user_id = u.id
       WHERE uecg.event_id = ? AND u.email IS NOT NULL AND TRIM(u.email) <> ''`, [key]),
    query(
      `SELECT email FROM team_invitations WHERE event_id = ? AND status = 'pending' AND expires_at > NOW()`, [key]),
  ]);

  const contacts = new Map();
  const add = (rawEmail, name, source, role) => {
    const email = normEmail(rawEmail);
    if (!isEmail(email)) return null;
    let c = contacts.get(email);
    if (!c) { c = { email, name: '', roles: [], sources: new Set(), teamGroups: [] }; contacts.set(email, c); }
    if (!c.name && cleanName(name)) c.name = cleanName(name);
    c.sources.add(source);
    if (role && !c.roles.includes(role)) c.roles.push(role);
    return c;
  };

  for (const d of delegates) {
    const cd = parseJson(d.custom_data);
    const parts = ['Delegate', delegateLabel(prefix, d.attendee_id), cleanName(cd.pass_type) || cleanName(d.category)].filter(Boolean);
    add(d.email, d.name, 'delegates', parts.join(' · '));
  }
  for (const f of filmmakers) {
    const n = Number(f.films) || 0;
    add(f.email, f.name, 'filmmakers', `Filmmaker · ${n} ${n === 1 ? 'film' : 'films'}`);
  }
  for (const m of members) {
    if (m.group_key === 'jury') { add(m.email, m.name, 'jury', 'Jury'); continue; }
    const c = add(m.email, m.name, 'team', null);
    if (c && !c.teamGroups.includes(m.label)) c.teamGroups.push(m.label);
  }
  for (const m of customMembers) {
    const c = add(m.email, m.name, 'team', null);
    if (c && m.label && !c.teamGroups.includes(m.label)) c.teamGroups.push(m.label);
  }
  for (const c of contacts.values()) {
    if (c.teamGroups.length) c.roles.push(`Team · ${c.teamGroups.join(', ')}`);
  }
  for (const inv of invites) {
    const email = normEmail(inv.email);
    if (contacts.get(email)?.sources.has('team')) continue; // already a member
    add(email, '', 'invites', 'Invited to the team');
  }

  cache.set(key, { at: Date.now(), contacts });
  return contacts;
}

/** Public shape of one contact. */
function view(c) {
  return { email: c.email, name: c.name, roles: c.roles, sources: [...c.sources] };
}

/** Contacts matching a search (name, email or role), best matches first. */
async function searchContacts(eventId, q, limit = 20) {
  const contacts = await loadContacts(eventId);
  const needle = cleanName(q).toLowerCase();
  if (!needle) return { contacts: [], total: contacts.size };
  const scored = [];
  for (const c of contacts.values()) {
    const name = c.name.toLowerCase();
    let score = -1;
    if (c.email.startsWith(needle) || name.startsWith(needle)) score = 0;
    else if (name.split(' ').some((w) => w.startsWith(needle))) score = 1;
    else if (c.email.includes(needle) || name.includes(needle)) score = 2;
    else if (c.roles.some((r) => r.toLowerCase().includes(needle))) score = 3;
    if (score >= 0) scored.push([score, c]);
  }
  scored.sort((a, b) => a[0] - b[0] || (a[1].name || a[1].email).localeCompare(b[1].name || b[1].email));
  return { contacts: scored.slice(0, limit).map(([, c]) => view(c)), matches: scored.length, total: contacts.size };
}

/** The quick-add groups with their sizes. */
async function groupCounts(eventId) {
  const contacts = await loadContacts(eventId);
  const counts = Object.fromEntries(GROUP_KEYS.map((k) => [k, 0]));
  for (const c of contacts.values()) for (const k of GROUP_KEYS) if (c.sources.has(k)) counts[k] += 1;
  return GROUPS.map((g) => ({ ...g, count: counts[g.key] }));
}

/** roles text stored for a typed address with no link to the festival (counted by the unlinked daily limit) */
const NOT_LINKED = 'Not linked to this festival';

/** Who each address is at this festival (linked: false for addresses with no link). */
async function lookupEmails(eventId, emails) {
  const contacts = await loadContacts(eventId);
  return emails.map((raw) => {
    const email = normEmail(raw);
    if (!isEmail(email)) return { email: String(raw || '').trim(), valid: false };
    const c = contacts.get(email);
    return c ? { ...view(c), valid: true, linked: true } : { email, name: '', roles: [], sources: [], valid: true, linked: false };
  });
}

/**
 * Final recipient list at send time, from fresh data: every member of the picked groups plus the picked addresses,
 * one row per address. Returns { recipients: [{ email, name, roles }], invalid: [address] }.
 */
async function resolveRecipients(eventId, { groups = [], emails = [] }) {
  const contacts = await loadContacts(eventId, { fresh: true });
  const out = new Map();
  const invalid = [];
  const picked = groups.filter((g) => GROUP_KEYS.includes(g));
  for (const c of contacts.values()) {
    if (picked.some((g) => c.sources.has(g))) out.set(c.email, { email: c.email, name: c.name, roles: c.roles.join(' | ') });
  }
  for (const raw of emails) {
    const email = normEmail(raw);
    if (!isEmail(email)) { invalid.push(String(raw || '').trim()); continue; }
    if (out.has(email)) continue;
    const c = contacts.get(email);
    out.set(email, { email, name: c?.name || '', roles: c ? c.roles.join(' | ') : NOT_LINKED });
  }
  return { recipients: [...out.values()], invalid };
}

module.exports = { GROUPS, GROUP_KEYS, NOT_LINKED, isEmail, normEmail, searchContacts, groupCounts, lookupEmails, resolveRecipients, loadContacts };
