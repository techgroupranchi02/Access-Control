/**
 * Delegate labels ("KB26-0275"): the festival's prefix + the delegate number, padded to 4 digits.
 * Display only, never a credential (docs/adr/0001-qr-credential-uuid-and-festival-serial.md).
 *
 * The prefix is the festival's Settings › Audience "Delegate label prefix"
 * (audience_settings.settings_json.delegate_label_prefix). Without one it is made from the festival itself:
 * the initials of its name (skipping connecting words such as "x", "and", "of", and numbers) plus the last two
 * digits of the festival's year (a year in the name, else in its edition, else its start date).
 *   "KASHISH x BENGALURU 2026"                      -> KB26
 *   "Bengaluru International Short Film Festival"   -> BISFF26 (edition "Edition 4 · 2026")
 * Freecomers_backend builds the same prefix for online registrations (FilmFestivalController::delegateLabelPrefix).
 * A label already saved on a delegate (custom_data.serial_no) is kept: it is printed on their pass.
 */

const { query } = require('../../config/database');

const CONNECTING_WORDS = new Set(['x', 'and', 'of', 'the', 'for', 'in', 'on', 'at', 'a', 'an', 'by', 'with', 'de', 'la', 'le', 'du', 'des']);
const MAX_PREFIX = 12;
const TTL_MS = 60 * 1000;
const cache = new Map(); // eventId -> { prefix, at }

/** A prefix as stored: letters and digits only, upper case, up to 12 characters; '' when nothing usable. */
function cleanPrefix(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, MAX_PREFIX);
}

const yearIn = (value) => (String(value ?? '').match(/\b(?:19|20)\d{2}\b/) || [])[0] || null;

/**
 * The prefix made from a festival's name and year.
 * @param {string} name festival name
 * @param {Array<string|Date|null>} yearSources where to look for the year after the name (edition, start date)
 */
function derivePrefix(name, yearSources = []) {
  const words = String(name ?? '').split(/[^A-Za-z0-9]+/).filter(Boolean);
  const initials = words
    .filter((w) => !/^\d+$/.test(w) && !CONNECTING_WORDS.has(w.toLowerCase()))
    .map((w) => w[0].toUpperCase())
    .join('')
    .slice(0, MAX_PREFIX - 2);
  const year = yearIn(name) || yearSources.map(yearIn).find(Boolean);
  return cleanPrefix(`${initials}${year ? year.slice(2) : ''}`) || 'DEL';
}

/** { saved, derived } prefixes for a festival (saved is '' when the setting is empty). */
async function prefixesFor(eventId) {
  const rows = await query(`
    SELECT e.name, e.edition, ff.film_festival_start_date AS start_date, s.settings_json
    FROM events e
    LEFT JOIN film_festivals ff ON ff.event_id = e.event_id AND ff.is_deleted = 0
    LEFT JOIN audience_settings s ON s.event_id = e.event_id
    WHERE e.event_id = ?
    ORDER BY ff.film_festival_id
    LIMIT 1`, [eventId]);
  const row = rows[0] || {};
  let settings = row.settings_json || {};
  if (typeof settings === 'string') { try { settings = JSON.parse(settings); } catch { settings = {}; } }
  return { saved: cleanPrefix(settings.delegate_label_prefix), derived: derivePrefix(row.name, [row.edition, row.start_date]) };
}

/** The festival's label prefix (its setting, else made from the festival). Cached for a minute. */
async function prefixFor(eventId) {
  const key = Number(eventId);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.prefix;
  const { saved, derived } = await prefixesFor(key);
  const prefix = saved || derived;
  cache.set(key, { prefix, at: Date.now() });
  return prefix;
}

/** Forget the cached prefix (after the festival's settings change). */
function clearPrefixCache(eventId) {
  cache.delete(Number(eventId));
}

/** "PREFIX-0275" for a delegate number, or null without one. */
function delegateLabel(prefix, attendeeId) {
  return attendeeId ? `${prefix}-${String(attendeeId).padStart(4, '0')}` : null;
}

module.exports = { prefixFor, prefixesFor, clearPrefixCache, delegateLabel, derivePrefix, cleanPrefix };
