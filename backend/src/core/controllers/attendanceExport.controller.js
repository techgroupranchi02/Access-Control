/**
 * Attendance downloads (attendance:export): a summary of every show (CSV or PDF) and one show's check-ins (CSV).
 *
 *   GET /api/attendance/shows/summary/export?format=csv|pdf
 *   GET /api/attendance/shows/:showId/export
 *
 * Shows and their wall-clock times come from showWindows.listShows; scan times are written in the festival's time
 * zone (Settings › Audience › Screenings, else FESTIVAL_TIMEZONE, else the server's). Counts follow the Attendance page:
 * every scan is kept, scan_status is 'valid' (inside the show's window) or 'outside_window', and delegates are counted
 * with COUNT(DISTINCT attendee_id).
 */

const { query } = require('../../config/database');
const { getEventId } = require('../utils/eventId');
const { FREECOMERS_ADMIN_LABEL } = require('../utils/actor');
const showWindows = require('../services/showWindows.service');
const { listEventVenues } = require('../services/venues.service');
const { prefixFor, delegateLabel } = require('../services/delegateLabel.service');
const cardPdf = require('../services/cardPdf.service');
const { sendCsv } = require('../utils/csv');

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slugOf = (text, fallback) => String(text || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || fallback;
const pct = (part, whole) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '');

/** "Fri, 20 Nov" for a show date ('YYYY-MM-DD'); it's a calendar date, so no time zone shift. */
function showDay(ymd) {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** "11:00 AM" for a wall-clock 'HH:MM'. */
function showClock(hhmm) {
  if (!hhmm) return '';
  const [h, mi] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "2026-11-20 11:56:51" for an instant, in the festival's time zone. */
function localStamp(at, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone || undefined, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/** Shows with their venue, seats and check-in counts, plus festival totals. */
async function showSummary(eventId) {
  const [{ settings, shows }, venues, counts, uniques, totalUnique, eventRows] = await Promise.all([
    showWindows.listShows(eventId),
    listEventVenues(eventId),
    query('SELECT screening_block_id, scan_status, COUNT(*) AS n FROM screening_checkins WHERE event_id = ? GROUP BY screening_block_id, scan_status', [eventId]),
    query('SELECT screening_block_id, COUNT(DISTINCT attendee_id) AS n FROM screening_checkins WHERE event_id = ? GROUP BY screening_block_id', [eventId]),
    query('SELECT COUNT(DISTINCT attendee_id) AS n FROM screening_checkins WHERE event_id = ?', [eventId]),
    query('SELECT name FROM events WHERE event_id = ? LIMIT 1', [eventId]),
  ]);
  const venueById = new Map(venues.map((v) => [Number(v.id), v]));
  const scans = new Map();
  counts.forEach((c) => {
    const k = Number(c.screening_block_id);
    if (!scans.has(k)) scans.set(k, { valid: 0, outside: 0 });
    if (c.scan_status === 'outside_window') scans.get(k).outside += Number(c.n);
    else scans.get(k).valid += Number(c.n);
  });
  const uniqueBy = new Map(uniques.map((u) => [Number(u.screening_block_id), Number(u.n)]));

  const rows = shows.map((s) => {
    const venue = venueById.get(Number(s.venue_id));
    const seats = venue && Number(venue.capacity) > 0 ? Number(venue.capacity) : null;
    const c = scans.get(Number(s.id)) || { valid: 0, outside: 0 };
    const delegates = uniqueBy.get(Number(s.id)) || 0;
    return {
      id: s.id, date: s.screening_date, day: showDay(s.screening_date), start: showClock(s.start_time), end: showClock(s.end_time),
      title: s.title, venue: venue?.name || '', seats, valid: c.valid, outside: c.outside, delegates,
      filled: seats ? pct(delegates, seats) : '', vote: s.voting_enabled ? 'Yes' : 'No',
    };
  });
  const totals = rows.reduce((t, r) => ({ valid: t.valid + r.valid, outside: t.outside + r.outside }), { valid: 0, outside: 0 });
  return {
    festival: eventRows[0]?.name || `Festival ${eventId}`,
    timeZone: settings.timeZone || showWindows.serverTimeZone?.() || 'server time',
    rows,
    totals: { ...totals, delegates: Number(totalUnique[0]?.n) || 0 },
  };
}

/** GET /api/attendance/shows/summary/export?format=csv|pdf */
async function exportShowSummary(req, res) {
  try {
    const eventId = getEventId(req);
    const format = req.query.format === 'pdf' ? 'pdf' : req.query.format === 'csv' ? 'csv' : null;
    if (!format) return res.status(400).json({ error: 'Pick CSV or PDF.' });
    const { festival, timeZone, rows, totals } = await showSummary(eventId);
    const now = new Date();
    const fileBase = `${slugOf(festival, `festival-${eventId}`)}-show-attendance-${localStamp(now, timeZone).slice(0, 10)}`;

    if (format === 'csv') {
      const header = ['Day', 'Start', 'End', 'Show', 'Venue', 'Seats', 'Check-ins in window', 'Outside window', 'Unique delegates', '% of seats', 'Audience vote'];
      const lines = rows.map((r) => [r.date, r.start, r.end, r.title, r.venue, r.seats ?? '', r.valid, r.outside, r.delegates, r.filled, r.vote]);
      lines.push(['Total', '', '', `${rows.length} show(s)`, '', '', totals.valid, totals.outside, totals.delegates, '', '']);
      return sendCsv(res, `${fileBase}.csv`, header, lines);
    }

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(festival)}: show attendance</title><style>
      * { box-sizing: border-box; }
      body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #1f1f1f; font-size: 10pt; }
      .festival { font-size: 10pt; color: #6b6b6b; text-transform: uppercase; letter-spacing: 0.06em; font-weight: 700; }
      h1 { margin: 4px 0 8px; font-size: 19pt; }
      .meta { margin: 2px 0; color: #4d4d4d; font-size: 9pt; line-height: 1.45; }
      .tiles { display: flex; gap: 10px; margin: 10px 0 2px; }
      .tile { flex: 1; border: 1px solid #e0e0e0; border-radius: 8px; padding: 6px 10px; }
      .tile b { display: block; font-size: 15pt; }
      .tile span { font-size: 8.5pt; color: #6b6b6b; text-transform: uppercase; letter-spacing: 0.05em; }
      table { width: 100%; border-collapse: collapse; margin-top: 10px; }
      thead { display: table-header-group; }
      th { text-align: left; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.05em; color: #5f5f5f; background: #f2f2f2; padding: 6px 7px; border-bottom: 1px solid #cfcfcf; }
      td { padding: 5px 7px; border-bottom: 1px solid #e3e3e3; vertical-align: top; }
      tr { page-break-inside: avoid; }
      .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .show { font-weight: 700; }
      .muted { color: #8a8a8a; }
      .nowrap { white-space: nowrap; }
      tfoot { display: table-row-group; } /* totals once, after the last show, not repeated at the foot of every page */
      tfoot td { font-weight: 700; background: #faf6ec; border-top: 1px solid #cfcfcf; }
    </style></head><body>
      <div class="festival">${esc(festival)}</div>
      <h1>Show attendance</h1>
      <p class="meta">Badge scans at each show · Exported ${esc(localStamp(now, timeZone))} (${esc(timeZone)}) · "In window" means scanned during the show's attendance window.</p>
      <p class="meta">Delegates: each delegate counted once per show (the total counts each delegate once across the festival). % seats uses the venue's seats where they are set.</p>
      <div class="tiles">
        <div class="tile"><b>${rows.length}</b><span>Shows</span></div>
        <div class="tile"><b>${totals.valid + totals.outside}</b><span>Check-ins</span></div>
        <div class="tile"><b>${totals.valid}</b><span>In window</span></div>
        <div class="tile"><b>${totals.delegates}</b><span>Unique delegates</span></div>
      </div>
      <table>
        <thead><tr><th>Day</th><th>Time</th><th>Show</th><th>Venue</th><th class="num">Seats</th><th class="num">In window</th><th class="num">Outside</th><th class="num">Delegates</th><th class="num">% seats</th><th>Vote</th></tr></thead>
        <tbody>${rows.map((r) => `<tr>
          <td class="nowrap">${esc(r.day)}</td><td class="num">${esc(r.start)}–${esc(r.end)}</td><td class="show">${esc(r.title)}</td><td>${esc(r.venue) || '<span class="muted">—</span>'}</td>
          <td class="num">${r.seats ?? '<span class="muted">—</span>'}</td><td class="num">${r.valid}</td><td class="num">${r.outside}</td><td class="num">${r.delegates}</td>
          <td class="num">${esc(r.filled) || '<span class="muted">—</span>'}</td><td>${esc(r.vote)}</td></tr>`).join('') || '<tr><td colspan="10" class="muted">No shows yet.</td></tr>'}
        </tbody>
        <tfoot><tr><td colspan="5">Total · ${rows.length} show(s)</td><td class="num">${totals.valid}</td><td class="num">${totals.outside}</td><td class="num">${totals.delegates}</td><td colspan="2"></td></tr></tfoot>
      </table>
    </body></html>`;
    const pdf = await cardPdf.htmlToPdf(html, {
      format: 'A4',
      landscape: true,
      margin: { top: '14mm', bottom: '16mm', left: '12mm', right: '12mm' },
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: `<div style="width:100%;font-family:Arial,sans-serif;font-size:8px;color:#7a7a7a;padding:0 12mm;display:flex;justify-content:space-between;"><span>${esc(festival)} · Show attendance</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.pdf"`);
    return res.send(pdf);
  } catch (error) {
    console.error('[AttendanceExport] summary error:', error.message);
    return res.status(500).json({ error: 'Could not export the show attendance.' });
  }
}

/** GET /api/attendance/shows/:showId/export: every scan of one show, oldest first (CSV). */
async function exportShowCheckins(req, res) {
  try {
    const eventId = getEventId(req);
    const showId = parseInt(req.params.showId, 10);
    if (!Number.isInteger(showId) || showId <= 0) return res.status(400).json({ error: 'Invalid show.' });
    const shows = await query(
      "SELECT id, title, DATE_FORMAT(screening_date, '%Y-%m-%d') AS screening_date FROM screening_blocks WHERE id = ? AND event_id = ? LIMIT 1",
      [showId, eventId]
    );
    if (!shows.length) return res.status(404).json({ error: 'Show not found.' });
    const show = shows[0];
    const [{ timeZone }, prefix, rows] = await Promise.all([
      showWindows.getWindowSettings(eventId),
      prefixFor(eventId),
      query(`
        SELECT sc.scanned_at, sc.scan_status, sa.attendee_id,
               COALESCE(NULLIF(TRIM(sa.name), ''), sa.phone) AS name, sa.email, sa.phone, sa.delegate_category,
               COALESCE(ac.badge_ribbon_text, ac.name, sa.delegate_category) AS category,
               (SELECT sq.serial_no FROM saas_qr sq WHERE sq.attendee_id = sa.attendee_id AND sq.event_id = sc.event_id AND sq.is_lost = 0
                 ORDER BY sq.qr_id DESC LIMIT 1) AS badge_serial,
               CASE WHEN sc.scanned_by_admin_id IS NOT NULL THEN ? ELSE COALESCE(ind.name, u.email, 'Gate Staff') END AS scanned_by
        FROM screening_checkins sc
        JOIN saas_attendees sa ON sa.attendee_id = sc.attendee_id
        LEFT JOIN audience_categories ac ON ac.code = sa.delegate_category AND ac.event_id = sc.event_id
        LEFT JOIN users u ON u.id = sc.scanned_by_user_id
        LEFT JOIN individuals ind ON ind.user_id = u.id
        WHERE sc.event_id = ? AND sc.screening_block_id = ?
        ORDER BY sc.scanned_at ASC, sc.id ASC`, [FREECOMERS_ADMIN_LABEL, eventId, showId]),
    ]);
    const tz = timeZone || 'server time';
    const header = [`Scanned at (${tz})`, 'Delegate', 'Email', 'Phone', 'Category', 'Delegate label', 'Badge no.', 'Status', 'Scanned by'];
    const lines = rows.map((r) => [
      localStamp(r.scanned_at, timeZone), r.name, r.email, r.phone, r.category, delegateLabel(prefix, r.attendee_id), r.badge_serial || '',
      r.scan_status === 'outside_window' ? 'Outside window' : 'In window', r.scanned_by,
    ]);
    const file = `${slugOf(show.title, `show-${showId}`)}-${show.screening_date || ''}-checkins.csv`.replace(/--+/g, '-');
    return sendCsv(res, file, header, lines);
  } catch (error) {
    console.error('[AttendanceExport] show check-ins error:', error.message);
    return res.status(500).json({ error: 'Could not export the show\'s check-ins.' });
  }
}

module.exports = { exportShowSummary, exportShowCheckins };
