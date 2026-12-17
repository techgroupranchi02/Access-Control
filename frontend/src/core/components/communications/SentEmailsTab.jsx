/**
 * Communications › Sent (docs/adr/0012-communications-email.md).
 *
 * The dashboard's Sent list (default export): every email the festival sent, with subject, status, recipients, when
 * and who sent it. SentEmailDetail: one email on its own page, with the message and each recipient's status (with the
 * mail server's reason for failures). Both refresh every few seconds while an email is still sending. Both lists come a
 * page at a time from the server, which also does the search and the status filter (so they cover every email and
 * every recipient); the rows-per-page choice is remembered in this browser.
 * API: GET /api/comms/messages(/:id).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../services/api';
import { ArrowBackIcon, ContentCopyIcon, DescriptionIcon, SearchIcon } from '../common/Icons';
import { StatusChip } from '../common/PageParts';
import Pagination from '../common/Pagination';

const fmt = (n) => new Intl.NumberFormat('en-IN').format(n || 0);
const when = (v) => (v ? new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const POLL_MS = 3000;
const sizeLabel = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB` : `${Math.max(Math.round(bytes / 1024), 1)} KB`);
// A formatted message (cleaned on the server) shown in a sandboxed frame. No scripts run in it; allow-same-origin only
// lets this page read the frame's height so the frame grows to fit the message (no box scrolling inside the page).
const fitFrame = (e) => {
  const frame = e.currentTarget;
  try {
    // the body's own height (the document is never shorter than the frame, so it can't be used to shrink it)
    const h = Math.ceil(frame.contentDocument?.body?.getBoundingClientRect().height || 0);
    if (h) frame.style.height = `${Math.min(Math.max(h + 2, 120), 4000)}px`;
  } catch { /* leave the default height */ }
};
const messageDoc = (html) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;padding:14px 16px;font:14px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#27272a;background:#fff}img{max-width:100%;height:auto}a{color:#2563eb}h2,h3{margin:0 0 10px}p{margin:0 0 12px}</style></head><body>${html}</body></html>`;
const GROUP_NAMES = { delegates: 'delegates', filmmakers: 'filmmakers', jury: 'jury', team: 'team' };
const PAGE_SIZES = [25, 50, 100];
const SEARCH_DELAY_MS = 300;

/** Rows per page, remembered per list in this browser. */
function useRowsPerPage(key, fallback) {
  const [size, setSize] = useState(() => {
    try {
      const n = Number(localStorage.getItem(key));
      return PAGE_SIZES.includes(n) ? n : fallback;
    } catch { return fallback; }
  });
  const change = useCallback((n) => {
    setSize(n);
    try { localStorage.setItem(key, String(n)); } catch { /* storage unavailable */ }
  }, [key]);
  return [size, change];
}

/**
 * A search box's text (q) and the search actually run (search), which follows q once typing stops; onSettle runs then
 * too (to go back to page 1).
 */
function useSearch(onSettle) {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (text) => {
    setQ(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { setSearch(text.trim()); onSettle(); }, SEARCH_DELAY_MS);
  };
  return [q, search, change];
}

/** "Showing 26–50 of 130", rows per page, and the pager. Hidden when nothing is listed. */
function PagerBar({ page, pageSize, total, totalPages, onPage, onPageSize, noun }) {
  if (!total) return null;
  const first = (page - 1) * pageSize + 1;
  return (
    <div className="fc-pg-bar">
      <div className="fc-pg-bar-left">
        <span className="fc-pg-summary">
          Showing <strong>{fmt(first)}</strong>–<strong>{fmt(Math.min(page * pageSize, total))}</strong> of <strong>{fmt(total)}</strong> {noun}
        </span>
        <label className="fc-pg-size">
          Rows per page
          <select value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>
      <Pagination page={page} totalPages={totalPages} onChange={onPage} />
    </div>
  );
}

function statusOf(m) {
  if (m.status === 'sending') return { tone: 'info', label: `Sending · ${fmt(m.sent_count + m.failed_count)} of ${fmt(m.recipient_count)}` };
  if (m.status === 'failed') return { tone: 'danger', label: 'Not sent' };
  if (m.failed_count > 0) return { tone: 'warning', label: 'Sent, some failed' };
  return { tone: 'success', label: 'Sent' };
}

const RECIPIENT_STATUS = {
  skipped: { tone: 'neutral', label: 'Unsubscribed' },
  sent: { tone: 'success', label: 'Sent' },
  failed: { tone: 'danger', label: 'Failed' },
  queued: { tone: 'neutral', label: 'Waiting' },
  sending: { tone: 'info', label: 'Sending' },
};

/** One sent email: the message, its files and each recipient's status. onBack returns to the dashboard. */
export function SentEmailDetail({ id, onBack, onUseAgain }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [q, search, setQ] = useSearch(() => setPage(1));
  const [pageSize, savePageSize] = useRowsPerPage('fc_comms_recipients_page_size', 50);
  // A new filter or page size starts again at page 1
  const pickFilter = (f) => { setFilter(f); setPage(1); };
  const setPageSize = (n) => { savePageSize(n); setPage(1); };

  // Only the latest request may show its rows (a slower, older answer is dropped)
  const latest = useRef(0);
  const load = useCallback(() => {
    const n = ++latest.current;
    return api.get(`/comms/messages/${id}`, {
      params: { page, page_size: pageSize, ...(filter !== 'all' ? { status: filter } : {}), ...(search ? { q: search } : {}) },
    })
      .then((r) => {
        if (n !== latest.current) return;
        setData(r.data);
        setError('');
        if (r.data.page && r.data.page !== page) setPage(r.data.page);
      })
      .catch((err) => { if (n === latest.current) setError(err?.response?.data?.error || 'Could not load the email.'); });
  }, [id, page, pageSize, filter, search]);

  useEffect(() => { load(); }, [load]);
  const sending = data?.message?.status === 'sending';
  useEffect(() => {
    if (!sending) return undefined;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [sending, load]);

  const rows = data?.recipients || [];

  if (error) return <div><button type="button" className="fc-sched-link" onClick={onBack}><ArrowBackIcon size={14} /> Communications</button><p className="fc-comms-empty">{error}</p></div>;
  if (!data) return <p className="fc-comms-empty">Loading…</p>;
  const m = data.message;
  const st = statusOf(m);
  const filters = [
    { id: 'all', label: 'Everyone', count: m.recipient_count + m.skipped_count },
    { id: 'sent', label: 'Sent', count: m.sent_count },
    { id: 'failed', label: 'Failed', count: m.failed_count },
    ...(m.waiting_count ? [{ id: 'waiting', label: 'Waiting', count: m.waiting_count }] : []),
    ...(m.skipped_count ? [{ id: 'skipped', label: 'Unsubscribed', count: m.skipped_count }] : []),
  ];

  return (
    <div className="fc-mail-detail">
      <button type="button" className="fc-sched-link fc-comms-back" onClick={onBack}><ArrowBackIcon size={14} /> Communications</button>
      <div className="fc-mail-detail-head">
        <h1 className="fc-mail-detail-title">{m.subject}</h1>
        {onUseAgain && (
          <button type="button" className="fc-sched-quiet-btn" onClick={() => onUseAgain(m)} title="Start a new email with this subject and message">
            <ContentCopyIcon size={15} /> Use again
          </button>
        )}
      </div>
      <p className="fc-comms-row-top">
        <StatusChip tone={st.tone}>{st.label}</StatusChip>
        <span>{when(m.created_at)}</span>
        <span>By {m.sent_by || 'unknown'}</span>
        {m.reply_to && <span>Replies to {m.reply_to}</span>}
      </p>
      {m.body_html
        ? <iframe title="Message" sandbox="allow-same-origin" className="fc-mail-body-frame" srcDoc={messageDoc(m.body_html)} onLoad={fitFrame} />
        : <pre className="fc-mail-body">{m.body}</pre>}
      {m.attachments?.length > 0 && (
        <ul className="fc-mail-file-list" aria-label="Attachments">
          {m.attachments.map((a) => (
            <li key={a.id} className="fc-mail-file">
              <DescriptionIcon size={15} />
              <span className="fc-mail-file-name" title={a.file_name}>{a.file_name}</span>
              <span className="fc-mail-file-size">{sizeLabel(a.size_bytes)}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="fc-comms-label-row">
        <p className="fc-comms-label">Recipients <span>{fmt(m.recipient_count + m.skipped_count)}</span></p>
        <div className="fc-comms-chips fc-mail-filter" role="group" aria-label="Show">
          {filters.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} className={`fc-comms-chip ${filter === f.id ? 'is-active' : ''}`} onClick={() => pickFilter(f.id)}>
              {f.label} <span>{fmt(f.count)}</span>
            </button>
          ))}
        </div>
        <label className="fc-mail-search-box fc-mail-search-small">
          <SearchIcon size={14} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a recipient" aria-label="Find a recipient" />
        </label>
      </div>

      {rows.length === 0 ? <p className="fc-comms-empty">{search ? `Nobody matches "${search}".` : 'Nobody here.'}</p> : (
        <div className="fc-mail-table-wrap">
          <table className="fc-mail-table">
            <thead><tr><th>Recipient</th><th>Who</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const rs = RECIPIENT_STATUS[r.status] || RECIPIENT_STATUS.queued;
                return (
                  <tr key={r.email}>
                    <td data-label="Recipient"><strong>{r.name || r.email}</strong>{r.name && <span className="fc-mail-sub">{r.email}</span>}</td>
                    <td className="fc-mail-muted" data-label="Who">{(r.roles || '').split(' | ').join(' · ')}</td>
                    <td data-label="Status">
                      <StatusChip tone={rs.tone}>{rs.label}</StatusChip>
                      {r.status === 'sent' && r.sent_at && <span className="fc-mail-sub">{when(r.sent_at)}</span>}
                      {r.status === 'failed' && r.error && <span className="fc-mail-sub fc-mail-error">{r.error}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <PagerBar
        page={data.page || 1}
        pageSize={data.page_size || pageSize}
        total={data.recipients_total ?? rows.length}
        totalPages={data.total_pages || 1}
        onPage={setPage}
        onPageSize={setPageSize}
        noun="recipients"
      />
    </div>
  );
}

/**
 * The Sent list on the Communications dashboard: one row per email, newest first, with a search box. highlightId marks
 * the email the user just came back from (and scrolls it into view). onOpen(id) opens one.
 */
export default function SentEmailsTab({ highlightId, onOpen }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [q, search, setQ] = useSearch(() => setPage(1));
  const [pageSize, savePageSize] = useRowsPerPage('fc_comms_sent_page_size', 25);
  const setPageSize = (n) => { savePageSize(n); setPage(1); };
  const highlightRow = useRef(null);
  // The first load opens the page that holds the email the user came back from
  const aroundRef = useRef(highlightId || null);

  // Only the latest request may show its rows (a slower, older answer is dropped)
  const latest = useRef(0);
  const load = useCallback(() => {
    const n = ++latest.current;
    const around = aroundRef.current;
    return api.get('/comms/messages', {
      params: { page, page_size: pageSize, ...(search ? { q: search } : {}), ...(around && !search ? { around } : {}) },
    })
      .then((r) => {
        if (n !== latest.current) return;
        aroundRef.current = null;
        setList(r.data);
        setError('');
        if (r.data.page && r.data.page !== page) setPage(r.data.page);
      })
      .catch((err) => { if (n === latest.current) setError(err?.response?.data?.error || 'Could not load sent emails.'); });
  }, [page, pageSize, search]);

  useEffect(() => { load(); }, [load]);
  const messages = list?.messages || null;
  const anySending = (messages || []).some((m) => m.status === 'sending');
  useEffect(() => {
    if (!anySending) return undefined;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [anySending, load]);

  // Bring the email the user came back from into view once the list has loaded
  const loaded = Boolean(messages);
  useEffect(() => {
    if (loaded && highlightId) highlightRow.current?.scrollIntoView({ block: 'center' });
  }, [loaded, highlightId]);

  const shown = messages || [];
  const totalAll = list?.total_all ?? 0;

  return (
    <section className="fc-comms-section" aria-labelledby="fc-comms-sent-h">
      <div className="fc-comms-section-head">
        <h2 id="fc-comms-sent-h" className="fc-comms-section-title">Sent {list && <span>{fmt(totalAll)} {totalAll === 1 ? 'email' : 'emails'}</span>}</h2>
        {totalAll > 0 && (
          <label className="fc-mail-search-box fc-mail-search-small fc-comms-sent-search">
            <SearchIcon size={14} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a sent email" aria-label="Find a sent email" />
          </label>
        )}
      </div>
      {error && <p className="fc-comms-empty">{error}</p>}
      {!error && !messages && <p className="fc-comms-empty">Loading…</p>}
      {!error && list && !totalAll && <p className="fc-comms-empty">No emails sent yet. Use New email to write one.</p>}
      {!error && totalAll > 0 && !shown.length && <p className="fc-comms-empty">No sent email matches "{search}".</p>}
      {shown.length > 0 && (
        <div className="fc-mail-table-wrap">
          <table className="fc-mail-table fc-mail-sent-table">
            <thead><tr><th>Subject</th><th>Status</th><th>To</th><th>Sent</th><th>By</th></tr></thead>
            <tbody>
              {shown.map((m) => {
                const st = statusOf(m);
                const groups = (m.groups || []).map((g) => GROUP_NAMES[g] || g);
                const extras = [
                  m.attachment_count ? `${fmt(m.attachment_count)} ${m.attachment_count === 1 ? 'attachment' : 'attachments'}` : '',
                  m.skipped_count ? `${fmt(m.skipped_count)} unsubscribed, left out` : '',
                ].filter(Boolean).join(' · ');
                const lit = m.id === highlightId;
                const to = `${fmt(m.recipient_count)} ${m.recipient_count === 1 ? 'person' : 'people'}${groups.length ? ` · ${groups.join(', ')}` : ''}`;
                return (
                  <tr key={m.id} ref={lit ? highlightRow : undefined} className={`is-clickable${lit ? ' is-highlighted' : ''}`} onClick={() => onOpen(m.id)} aria-current={lit || undefined}>
                    <td data-label="Subject">
                      <button type="button" className="fc-mail-row-title" onClick={(e) => { e.stopPropagation(); onOpen(m.id); }}>{m.subject || '(no subject)'}</button>
                      {lit && <span className="fc-mail-sub fc-mail-lit-note">You just viewed this email</span>}
                      {extras && <span className="fc-mail-sub">{extras}</span>}
                      {/* phones show the To, Sent and By columns as this one line */}
                      <span className="fc-mail-sub fc-mail-phone-meta">{[to, when(m.created_at), m.sent_by || 'unknown'].join(' · ')}</span>
                    </td>
                    <td data-label="Status"><StatusChip tone={st.tone}>{st.label}</StatusChip></td>
                    <td className="fc-mail-muted" data-label="To">{to}</td>
                    <td className="fc-mail-muted" data-label="Sent">{when(m.created_at)}</td>
                    <td className="fc-mail-muted" data-label="By">{m.sent_by || 'unknown'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {list && (
        <PagerBar
          page={list.page || 1}
          pageSize={list.page_size || pageSize}
          total={list.total ?? shown.length}
          totalPages={list.total_pages || 1}
          onPage={setPage}
          onPageSize={setPageSize}
          noun="emails"
        />
      )}
    </section>
  );
}
