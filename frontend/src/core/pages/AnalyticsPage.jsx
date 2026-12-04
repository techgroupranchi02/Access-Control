/**
 * AnalyticsPage: Analytics add-on (/analytics)
 *
 * Two tabs (kept in ?tab=): Growth Insights (this edition vs last: headline numbers, submission source, geographic
 * reach, Category Insights) and Submissions Insights (season summary, submissions trend chart, deadline tiers).
 * Export CSV downloads the open tab's figures; Export PDF opens a printable report (Save as PDF in the print
 * dialog). Both need analytics:export.
 *
 * Data: core/data/demoAnalytics.js (demo data for presentations; see that file). Module and permissions are real:
 * the add-on is switched on per festival in the Freecomers admin panel (SaaS console).
 */

import React, { useContext, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FestivalContext } from '../context/FestivalContext';
import { FileDownloadIcon, PrintIcon, CheckCircleIcon } from '../components/common/Icons';
import { computeAnalytics, csvRows } from '../data/demoAnalytics';
import GrowthTab from '../components/analytics/GrowthTab';
import SubmissionsTab from '../components/analytics/SubmissionsTab';

const TABS = [
  { id: 'growth', label: 'Growth Insights' },
  { id: 'submissions', label: 'Submissions Insights' },
];

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export default function AnalyticsPage() {
  const festival = useContext(FestivalContext); // null-safe: the page also renders outside the provider
  const canExport = festival?.hasPermission ? festival.hasPermission('analytics:export') : true;
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === searchParams.get('tab')) ? searchParams.get('tab') : TABS[0].id;
  const a = useMemo(() => computeAnalytics(), []);
  const [notice, setNotice] = useState(null);
  // The open festival's name (the numbers are demo data, but the name shown is always this festival's)
  const festivalName = festival?.currentFestival?.name || '';
  const fileSlug = (festivalName || 'festival').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'festival';

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const baseName = `${fileSlug}-analytics-${tab}`;

  const exportCsv = () => {
    const text = csvRows(tab, a).map((row) => row.map(csvCell).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([`﻿${text}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${baseName}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice(`Downloaded ${baseName}.csv.`);
  };

  // A clean, printable report of the open tab (print styles are self-contained: no app CSS in the new window)
  const exportPdf = () => {
    const rows = csvRows(tab, a).filter((r) => r.length);
    const title = [festivalName, TABS.find((t) => t.id === tab).label].filter(Boolean).join(' · ');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
      <style>
        body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: black; margin: 32px; }
        h1 { font-size: 20px; margin: 0 0 4px; } p { color: dimgray; margin: 0 0 20px; font-size: 12px; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid gainsboro; }
        th { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: dimgray; }
        tr.head td { font-weight: 700; padding-top: 14px; border-bottom: 1px solid silver; }
      </style></head><body>
      <h1>${esc(title)}</h1>
      <p>Submissions ${esc(a.season.opens)} – ${esc(a.season.closes)} · exported ${esc(new Date().toLocaleString())}</p>
      <table>${rows.map((r, i) => (i === 0 || r[0] === 'Deadline tier'
        ? `<tr class="${i === 0 ? '' : 'head'}">${r.map((c) => `${i === 0 ? '<th>' : '<td>'}${esc(c)}${i === 0 ? '</th>' : '</td>'}`).join('')}</tr>`
        : `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`)).join('')}</table>
      </body></html>`;
    const win = window.open('', '_blank', 'width=900,height=1000');
    if (!win) { setNotice('Allow pop-ups for this site to export the PDF.'); return; }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 300);
    setNotice('Report opened: choose “Save as PDF” in the print dialog.');
  };

  return (
    <div className="fc-ana-page">
      <div className="fc-page-header">
        <div>
          <h1 className="fc-page-title">Analytics</h1>
          <p className="fc-page-subtitle">
            {festivalName ? `${festivalName} · ` : ''}submissions {a.season.opens} – {a.season.closes}
          </p>
        </div>
        {canExport && (
          <div className="fc-ana-actions">
            <button type="button" className="fc-sched-quiet-btn fc-ana-export" onClick={exportPdf}><PrintIcon size={15} /> Export PDF</button>
            <button type="button" className="fc-sched-quiet-btn fc-ana-export" onClick={exportCsv}><FileDownloadIcon size={15} /> Export CSV</button>
          </div>
        )}
      </div>

      <div className="fc-board-filters fc-ana-tabs">
        <div className="fc-board-tabs" role="tablist" aria-label="Analytics">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`fc-board-tab ${tab === t.id ? 'is-active' : ''}`}
              onClick={() => setSearchParams(t.id === TABS[0].id ? {} : { tab: t.id }, { replace: true })}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && <div className="fc-sched-notice" role="status"><CheckCircleIcon size={16} /><span>{notice}</span></div>}

      {tab === 'growth' ? <GrowthTab a={a} /> : <SubmissionsTab a={a} />}
    </div>
  );
}
