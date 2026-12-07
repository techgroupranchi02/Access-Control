/**
 * Communications › Announcements: pick who gets it, write it, save a draft or send it. The list shows what was
 * sent, to how many people and how many opened it (demo data, kept in memory; no email is sent).
 */

import React, { useMemo, useState } from 'react';
import { EditIcon, DeleteIcon, MailIcon } from '../common/Icons';
import { StatRow, StatusChip, RowActions } from '../common/PageParts';
import { AUDIENCES, whenLabel, nowAt, atKey, newId } from '../../data/demoComms';

const fmt = (n) => new Intl.NumberFormat('en-IN').format(n || 0);
const audienceOf = (id) => AUDIENCES.find((a) => a.id === id) || AUDIENCES[0];

export default function AnnouncementsTab({ announcements, onChange, notify }) {
  const [audience, setAudience] = useState(AUDIENCES[0].id);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const target = audienceOf(audience);

  const ordered = useMemo(() => [...announcements].sort((a, b) => (a.status === 'draft') - (b.status === 'draft') || atKey(b.at) - atKey(a.at)), [announcements]);
  const sent = announcements.filter((a) => a.status === 'sent');
  const reached = sent.reduce((n, a) => n + (a.sent || 0), 0);
  const openRate = sent.filter((a) => a.opened != null);
  const avgOpen = openRate.length ? Math.round((openRate.reduce((n, a) => n + a.opened, 0) / openRate.length) * 100) : 0;

  const reset = () => { setSubject(''); setBody(''); setEditingId(null); };

  const save = (status) => {
    if (!body.trim()) return;
    const item = { audience, subject: subject.trim(), body: body.trim(), status, at: nowAt(), ...(status === 'sent' ? { sent: target.count, opened: null } : {}) };
    onChange(editingId ? announcements.map((a) => (a.id === editingId ? { ...a, ...item } : a)) : [{ id: newId('a'), ...item }, ...announcements]);
    notify(status === 'sent' ? `Sent to ${fmt(target.count)} ${target.label.toLowerCase()}.` : 'Draft saved.');
    reset();
  };

  const edit = (a) => { setEditingId(a.id); setAudience(a.audience); setSubject(a.subject); setBody(a.body); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <div className="fc-comms-posts">
      <section className="fc-comms-compose" aria-label="Send announcement">
        <h2 className="fc-comms-h">{editingId ? 'Edit announcement' : 'Send announcement'}</h2>
        <div className="fc-comms-chips" role="radiogroup" aria-label="Who gets it">
          {AUDIENCES.map((a) => (
            <button key={a.id} type="button" role="radio" aria-checked={audience === a.id} className={`fc-comms-chip ${audience === a.id ? 'is-active' : ''}`} onClick={() => setAudience(a.id)} title={a.hint}>
              {a.label} <span>{fmt(a.count)}</span>
            </button>
          ))}
        </div>
        <p className="fc-comms-target"><MailIcon size={14} /> Sending to <strong>{fmt(target.count)} {target.label.toLowerCase()}</strong> when you send it.</p>
        <input className="fc-comms-title-input" type="text" placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject" />
        <textarea className="fc-comms-body-input" rows={4} placeholder="Announcement message…" value={body} onChange={(e) => setBody(e.target.value)} aria-label="Message" />
        <div className="fc-comms-compose-actions">
          {editingId && <button type="button" className="fc-sched-link" onClick={reset}>Cancel editing</button>}
          <span className="fc-sched-form-spacer" />
          <button type="button" className="fc-sched-quiet-btn" onClick={() => save('draft')} disabled={!body.trim()}>Save draft</button>
          <button type="button" className="fc-btn-primary" onClick={() => save('sent')} disabled={!body.trim()}>Send to {fmt(target.count)}</button>
        </div>
      </section>

      <div className="fc-comms-stats">
        <StatRow
          items={[
            { label: 'Sent', value: sent.length, note: `${announcements.length - sent.length} draft` },
            { label: 'People reached', value: fmt(reached) },
            { label: 'Average open rate', value: `${avgOpen}%` },
          ]}
        />
      </div>

      <h2 className="fc-comms-h fc-comms-list-h">Announcements <span>{announcements.length}</span></h2>
      {ordered.length === 0 ? <p className="fc-comms-empty">No announcements yet.</p> : (
        <ul className="fc-comms-rows">
          {ordered.map((a) => {
            const aud = audienceOf(a.audience);
            return (
              <li key={a.id} className="fc-comms-row fc-ui-row">
                <div className="fc-comms-row-main">
                  <span className="fc-comms-row-top">
                    <StatusChip tone={a.status === 'sent' ? 'success' : 'neutral'}>{a.status === 'sent' ? 'Sent' : 'Draft'}</StatusChip>
                    <span className="fc-comms-row-when">{whenLabel(a.at)}</span>
                    <span className="fc-comms-row-when">To {aud.label.toLowerCase()}</span>
                  </span>
                  <strong className="fc-comms-row-title">{a.subject || '(no subject)'}</strong>
                  <p className="fc-comms-row-text">{a.body}</p>
                  {a.status === 'sent' && (
                    <span className="fc-comms-row-meta">
                      {fmt(a.sent)} sent · {a.opened == null ? 'opens are still coming in' : `${Math.round(a.opened * 100)}% opened (${fmt(Math.round(a.sent * a.opened))})`}
                    </span>
                  )}
                </div>
                <div className="fc-comms-row-tools">
                  {confirmId === a.id ? (
                    <span className="fc-sched-form-confirm">Delete? <button type="button" className="fc-sched-danger-btn" onClick={() => { onChange(announcements.filter((x) => x.id !== a.id)); setConfirmId(null); }}>Delete</button> <button type="button" className="fc-sched-link" onClick={() => setConfirmId(null)}>Keep</button></span>
                  ) : a.status === 'draft' ? (
                    <RowActions
                      primary={{ label: 'Edit', icon: <EditIcon size={14} />, onClick: () => edit(a) }}
                      more={[{ label: 'Delete draft', icon: <DeleteIcon size={15} />, danger: true, onClick: () => setConfirmId(a.id) }]}
                    />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
