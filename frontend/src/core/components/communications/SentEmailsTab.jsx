/**
 * Communications › Sent (docs/adr/0012-communications-email.md).
 *
 * The dashboard's Sent list (default export): every email the festival sent, with subject, status, recipients, when
 * and who sent it. SentEmailDetail: one email on its own page, with the message and each recipient's status (with the
 * mail server's reason for failures). Both refresh every few seconds while an email is still sending.
 * API: GET /api/comms/messages(/:id).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '../../services/api';
import { ArrowBackIcon, ContentCopyIcon, DescriptionIcon, SearchIcon } from '../common/Icons';
import { StatusChip } from '../common/PageParts';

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
  const [q, setQ] = useState('');

  const load = useCallback(() => api.get(`/comms/messages/${id}`)
    .then((r) => { setData(r.data); setError(''); })
    .catch((err) => setError(err?.response?.data?.error || 'Could not load the email.')), [id]);

  useEffect(() => { load(); }, [load]);
  const sending = data?.message?.status === 'sending';
  useEffect(() => {
    if (!sending) return undefined;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [sending, load]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.recipients || []).filter((r) => (filter === 'all' || r.status === filter || (filter === 'waiting' && (r.status === 'queued' || r.status === 'sending')))
      && (!needle || r.email.includes(needle) || (r.name || '').toLowerCase().includes(needle)));
  }, [data, filter, q]);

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
            <button key={f.id} type="button" aria-pressed={filter === f.id} className={`fc-comms-chip ${filter === f.id ? 'is-active' : ''}`} onClick={() => setFilter(f.id)}>
              {f.label} <span>{fmt(f.count)}</span>
            </button>
          ))}
        </div>
        <label className="fc-mail-search-box fc-mail-search-small">
          <SearchIcon size={14} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a recipient" aria-label="Find a recipient" />
        </label>
      </div>

      {rows.length === 0 ? <p className="fc-comms-empty">Nobody here.</p> : (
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
    </div>
  );
}

/**
 * The Sent list on the Communications dashboard: one row per email, newest first, with a search box. highlightId marks
 * the email the user just came back from (and scrolls it into view). onOpen(id) opens one.
 */
export default function SentEmailsTab({ highlightId, onOpen }) {
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const highlightRow = useRef(null);

  const load = useCallback(() => api.get('/comms/messages')
    .then((r) => { setMessages(r.data.messages || []); setError(''); })
    .catch((err) => setError(err?.response?.data?.error || 'Could not load sent emails.')), []);

  useEffect(() => { load(); }, [load]);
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

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (messages || []).filter((m) => !needle || (m.subject || '').toLowerCase().includes(needle) || (m.sent_by || '').toLowerCase().includes(needle));
  }, [messages, q]);

  return (
    <section className="fc-comms-section" aria-labelledby="fc-comms-sent-h">
      <div className="fc-comms-section-head">
        <h2 id="fc-comms-sent-h" className="fc-comms-section-title">Sent {messages && <span>{fmt(messages.length)} {messages.length === 1 ? 'email' : 'emails'}</span>}</h2>
        {messages?.length > 0 && (
          <label className="fc-mail-search-box fc-mail-search-small fc-comms-sent-search">
            <SearchIcon size={14} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a sent email" aria-label="Find a sent email" />
          </label>
        )}
      </div>
      {error && <p className="fc-comms-empty">{error}</p>}
      {!error && !messages && <p className="fc-comms-empty">Loading…</p>}
      {!error && messages && !messages.length && <p className="fc-comms-empty">No emails sent yet. Use New email to write one.</p>}
      {!error && messages?.length > 0 && !shown.length && <p className="fc-comms-empty">No sent email matches "{q.trim()}".</p>}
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
                return (
                  <tr key={m.id} ref={lit ? highlightRow : undefined} className={`is-clickable${lit ? ' is-highlighted' : ''}`} onClick={() => onOpen(m.id)} aria-current={lit || undefined}>
                    <td data-label="Subject">
                      <button type="button" className="fc-mail-row-title" onClick={(e) => { e.stopPropagation(); onOpen(m.id); }}>{m.subject || '(no subject)'}</button>
                      {lit && <span className="fc-mail-sub fc-mail-lit-note">You just viewed this email</span>}
                      {extras && <span className="fc-mail-sub">{extras}</span>}
                    </td>
                    <td data-label="Status"><StatusChip tone={st.tone}>{st.label}</StatusChip></td>
                    <td className="fc-mail-muted" data-label="To">{fmt(m.recipient_count)} {m.recipient_count === 1 ? 'person' : 'people'}{groups.length ? ` · ${groups.join(', ')}` : ''}</td>
                    <td className="fc-mail-muted" data-label="Sent">{when(m.created_at)}</td>
                    <td className="fc-mail-muted" data-label="By">{m.sent_by || 'unknown'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
