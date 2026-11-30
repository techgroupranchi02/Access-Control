/**
 * Venue entries (docs/adr/0010-festease-data-import.md): a delegate entering a venue, with no show.
 * They come from the retired festease app's gate check-ins (BISFF 2026), imported by migration 034a.
 *
 * GET /api/attendance/venue-entries (attendance:view)
 *   ?venue_id=&day=YYYY-MM-DD (festival-local)&search=&page=&page_size= (up to 200)
 *   -> { total, page, page_size, total_pages, timezone, entries, summary }
 *   The summary covers the whole festival (filters apply to the list only): scans, people, first/last entry,
 *   and scans + people by venue, day and category, plus scans by hour of day.
 * GET /api/attendance/venue-entries/export (attendance:export): the filtered list as CSV.
 */

const { query } = require('../../config/database');
const { getEventId } = require('../utils/eventId');
const showWindows = require('../services/showWindows.service');
const { venueNameMap } = require('../services/venues.service');
const { sendCsv } = require('../utils/csv');

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const SCANNER_SQL = "COALESCE(NULLIF(TRIM(ind.name), ''), ve.recorded_by_name, u.email)";
const FROM_SQL = `
  FROM venue_entries ve
  JOIN saas_attendees sa ON sa.attendee_id = ve.attendee_id
  LEFT JOIN users u ON u.id = ve.recorded_by_user_id
  LEFT JOIN individuals ind ON ind.user_id = u.id`;
const PHONE_DIGITS_SQL = "REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(sa.phone, ' ', ''), '-', ''), '+', ''), '(', ''), ')', '')";

const isMissingTable = (err) => err && err.code === 'ER_NO_SUCH_TABLE';

/** Festival-local day ('YYYY-MM-DD') and hour of an instant. */
function localParts(at, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24, clock: `${p.hour}:${p.minute}` };
}

const nextDay = (day) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** WHERE clause and params for the list filters (venue, festival-local day, search). */
function listFilters(req, eventId, timeZone) {
  const where = ['ve.event_id = ?'];
  const params = [eventId];
  const venueId = parseInt(req.query.venue_id, 10);
  if (Number.isInteger(venueId) && venueId > 0) {
    where.push('ve.venue_id = ?');
    params.push(venueId);
  }
  const day = typeof req.query.day === 'string' && DAY_RE.test(req.query.day) ? req.query.day : null;
  if (day) {
    where.push('ve.entered_at >= ? AND ve.entered_at < ?');
    params.push(showWindows.localDate(day, '00:00', timeZone), showWindows.localDate(nextDay(day), '00:00', timeZone));
  }
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  if (search) {
    const like = `%${search}%`;
    const digits = search.replace(/\D/g, '');
    const phone = digits.length >= 4 ? digits.slice(-10) : '';
    where.push(`(sa.name LIKE ? OR sa.email LIKE ? OR sa.phone LIKE ? OR ve.delegate_category LIKE ? OR ${SCANNER_SQL} LIKE ?
      OR (? <> '' AND ${PHONE_DIGITS_SQL} LIKE ?))`);
    params.push(like, like, like, like, like, phone, `%${phone}%`);
  }
  return { where: where.join(' AND '), params };
}

/** Counts for the whole festival: totals, and by venue, day, category and hour. */
async function summarise(eventId, timeZone, names) {
  const rows = await query('SELECT venue_id, attendee_id, entered_at, delegate_category FROM venue_entries WHERE event_id = ?', [eventId]);
  const people = new Set();
  const groups = { venues: new Map(), days: new Map(), categories: new Map() };
  const hours = new Map();
  const add = (map, key) => {
    if (!map.has(key)) map.set(key, { scans: 0, people: new Set() });
    return map.get(key);
  };
  let first = null;
  let last = null;
  for (const r of rows) {
    const at = new Date(r.entered_at);
    const { day, hour } = localParts(at, timeZone);
    people.add(r.attendee_id);
    for (const [map, key] of [[groups.venues, Number(r.venue_id)], [groups.days, day], [groups.categories, r.delegate_category || '']]) {
      const g = add(map, key);
      g.scans++;
      g.people.add(r.attendee_id);
    }
    hours.set(hour, (hours.get(hour) || 0) + 1);
    if (!first || at < first) first = at;
    if (!last || at > last) last = at;
  }
  const out = (map, keyName, extra = () => ({})) => [...map.entries()].map(([key, g]) => ({ [keyName]: key, scans: g.scans, people: g.people.size, ...extra(key) }));
  return {
    scans: rows.length,
    people: people.size,
    first_at: first,
    last_at: last,
    venues: out(groups.venues, 'venue_id', (id) => ({ name: names.get(id) || `Venue #${id}` })).sort((a, b) => b.scans - a.scans),
    days: out(groups.days, 'day', (day) => ({ label: showWindows.dayLabel(showWindows.localDate(day, '12:00', timeZone), timeZone) })).sort((a, b) => a.day.localeCompare(b.day)),
    categories: out(groups.categories, 'category').sort((a, b) => b.scans - a.scans),
    hours: [...hours.entries()].map(([hour, scans]) => ({ hour, scans })).sort((a, b) => a.hour - b.hour)
  };
}

const EMPTY_SUMMARY = { scans: 0, people: 0, first_at: null, last_at: null, venues: [], days: [], categories: [], hours: [] };

/** GET /api/attendance/venue-entries */
async function listVenueEntries(req, res) {
  try {
    const eventId = getEventId(req);
    const { timeZone } = await showWindows.getWindowSettings(eventId);
    const pageSize = Math.min(Math.max(parseInt(req.query.page_size, 10) || 50, 1), 200);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const f = listFilters(req, eventId, timeZone);

    let total;
    try {
      total = Number((await query(`SELECT COUNT(*) AS n ${FROM_SQL} WHERE ${f.where}`, f.params))[0]?.n) || 0;
    } catch (err) {
      if (isMissingTable(err)) return res.json({ success: true, total: 0, page: 1, page_size: pageSize, total_pages: 1, timezone: timeZone, entries: [], summary: EMPTY_SUMMARY });
      throw err;
    }
    const lastPage = Math.max(Math.ceil(total / pageSize), 1);
    const currentPage = Math.min(page, lastPage);
    const rows = await query(`
      SELECT ve.id, ve.venue_id, ve.attendee_id, ve.entered_at, ve.delegate_category, ve.recorded_by_role,
             COALESCE(NULLIF(TRIM(sa.name), ''), sa.phone) AS attendee_name,
             ${SCANNER_SQL} AS scanned_by_name,
             (SELECT ac.badge_color FROM audience_categories ac
               WHERE ac.event_id = ve.event_id AND (ac.code = ve.delegate_category OR ac.name = ve.delegate_category) LIMIT 1) AS badge_color
      ${FROM_SQL}
      WHERE ${f.where}
      ORDER BY ve.entered_at DESC, ve.id DESC
      LIMIT ${pageSize} OFFSET ${(currentPage - 1) * pageSize}`, f.params);

    const names = await venueNameMap(eventId);
    const entries = rows.map((r) => ({
      id: r.id,
      venue_id: r.venue_id,
      venue_name: names.get(Number(r.venue_id)) || `Venue #${r.venue_id}`,
      attendee_id: r.attendee_id,
      attendee_name: r.attendee_name,
      delegate_category: r.delegate_category,
      badge_color: r.badge_color,
      entered_at: r.entered_at,
      day_label: showWindows.dayLabel(r.entered_at, timeZone),
      time_label: showWindows.clockLabel(r.entered_at, timeZone),
      scanned_by_name: r.scanned_by_name || null,
      scanned_by_role: r.recorded_by_role
    }));

    res.json({
      success: true,
      total,
      page: currentPage,
      page_size: pageSize,
      total_pages: lastPage,
      timezone: timeZone,
      entries,
      summary: await summarise(eventId, timeZone, names)
    });
  } catch (error) {
    console.error('[VenueEntries] list error:', error.message);
    res.status(500).json({ error: 'Failed to load venue entries.' });
  }
}

/** GET /api/attendance/venue-entries/export: the filtered entries as CSV, oldest first. */
async function exportVenueEntries(req, res) {
  try {
    const eventId = getEventId(req);
    const { timeZone } = await showWindows.getWindowSettings(eventId);
    const f = listFilters(req, eventId, timeZone);
    let rows;
    try {
      rows = await query(`
        SELECT ve.venue_id, ve.entered_at, ve.delegate_category, ve.recorded_by_role,
               COALESCE(NULLIF(TRIM(sa.name), ''), '') AS name, sa.email, sa.phone, ${SCANNER_SQL} AS scanned_by
        ${FROM_SQL}
        WHERE ${f.where}
        ORDER BY ve.entered_at ASC, ve.id ASC`, f.params);
    } catch (err) {
      if (!isMissingTable(err)) throw err;
      rows = [];
    }
    const names = await venueNameMap(eventId);
    const lines = rows.map((r) => {
      const p = localParts(r.entered_at, timeZone);
      return [`${p.day} ${p.clock}`, names.get(Number(r.venue_id)) || `Venue #${r.venue_id}`, r.name, r.email, r.phone, r.delegate_category,
        r.scanned_by, r.recorded_by_role === 'admin' ? 'Admin' : r.recorded_by_role === 'volunteer' ? 'Volunteer' : ''];
    });
    const header = [`Entered at (${timeZone})`, 'Venue', 'Delegate', 'Email', 'Phone', 'Category', 'Scanned by', 'Role'];
    return sendCsv(res, `venue-entries-${new Date().toISOString().slice(0, 10)}.csv`, header, lines);
  } catch (error) {
    console.error('[VenueEntries] export error:', error.message);
    res.status(500).json({ error: 'Failed to export venue entries.' });
  }
}

module.exports = { listVenueEntries, exportVenueEntries };
