/**
 * CSV helpers for staff exports.
 */

/** One CSV cell. A value a spreadsheet would run as a formula (=, @, or + / - not followed by a digit) is kept as text. */
function csvCell(value) {
  let v = value === null || value === undefined ? '' : String(value);
  if (/^[=@\t\r]/.test(v) || /^[+-](?![\d\s])/.test(v)) v = `'${v}`;
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Send rows as a UTF-8 CSV download (BOM for Excel, CRLF lines, no caching). */
function sendCsv(res, filename, header, rows) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send('﻿' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n'));
}

module.exports = { csvCell, sendCsv };
