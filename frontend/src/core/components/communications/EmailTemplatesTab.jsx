/**
 * Communications › Email Templates: the festival's automatic and manual emails. Opening one shows an editor with
 * merge fields and a live preview filled with sample values (demo data, kept in memory; nothing is sent).
 */

import React, { useEffect, useRef, useState } from 'react';
import { CloseIcon, MailIcon } from '../common/Icons';
import { StatusChip } from '../common/PageParts';
import { MERGE_FIELDS, whenLabel, fillMergeFields } from '../../data/demoComms';

const fmt = (n) => new Intl.NumberFormat('en-IN').format(n || 0);

export default function EmailTemplatesTab({ templates, onChange, notify }) {
  const [openId, setOpenId] = useState(null);
  const open = templates.find((t) => t.id === openId);

  return (
    <div className="fc-comms-posts">
      <p className="fc-comms-intro">Emails the festival sends. Automatic ones go out on their trigger; manual ones are sent from Submissions or Announcements.</p>
      <ul className="fc-comms-rows">
        {templates.map((t) => (
          <li key={t.id} className="fc-comms-row is-clickable" onClick={() => setOpenId(t.id)}>
            <div className="fc-comms-row-main">
              <span className="fc-comms-row-top">
                <StatusChip tone={t.auto ? 'info' : 'neutral'}>{t.auto ? 'Automatic' : 'Manual'}</StatusChip>
                <span className="fc-comms-row-when">{t.trigger}</span>
              </span>
              <strong className="fc-comms-row-title">{t.name}</strong>
              <span className="fc-comms-row-meta">Subject: {fillMergeFields(t.subject)}</span>
            </div>
            <div className="fc-comms-row-side">
              <span>Last sent {t.lastSent ? whenLabel(t.lastSent) : 'never'}</span>
              <span>{fmt(t.sentCount)} sent</span>
            </div>
          </li>
        ))}
      </ul>

      {open && (
        <TemplateEditor
          template={open}
          onSave={(next) => { onChange(templates.map((t) => (t.id === next.id ? next : t))); notify(`Saved “${next.name}”.`); setOpenId(null); }}
          onTest={() => notify('In the demo nothing is sent. The preview shows what a filmmaker would receive.')}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

function TemplateEditor({ template, onSave, onTest, onClose }) {
  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  const bodyRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Insert a merge field at the cursor in the body
  const insert = (key) => {
    const el = bodyRef.current;
    const token = `{{${key}}}`;
    if (!el) { setBody((b) => b + token); return; }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = body.slice(0, start) + token + body.slice(end);
    setBody(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + token.length, start + token.length); });
  };

  return (
    <div className="fc-drawer-backdrop" onClick={onClose}>
      <div className="fc-drawer-panel fc-sched-drawer fc-comms-editor" role="dialog" aria-modal="true" aria-label={template.name} onClick={(e) => e.stopPropagation()}>
        <div className="fc-drawer-header">
          <div className="fc-drawer-title-area">
            <h2 className="fc-drawer-title">{template.name}</h2>
            <p className="fc-sched-ai-sub">{template.auto ? 'Automatic' : 'Manual'} · {template.trigger}</p>
          </div>
          <button type="button" className="fc-drawer-close-btn" onClick={onClose} aria-label="Close" autoFocus><CloseIcon size={18} /></button>
        </div>
        <div className="fc-drawer-body">
          <div className="fc-form-group">
            <label htmlFor="fc-tpl-subject">Subject</label>
            <input id="fc-tpl-subject" type="text" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div className="fc-form-group">
            <label htmlFor="fc-tpl-body">Message</label>
            <textarea id="fc-tpl-body" ref={bodyRef} rows={9} value={body} onChange={(e) => setBody(e.target.value)} className="fc-comms-tpl-body" />
          </div>
          <div className="fc-comms-merge">
            <span>Insert:</span>
            {MERGE_FIELDS.map((f) => <button key={f.key} type="button" className="fc-comms-merge-btn" onClick={() => insert(f.key)}>{f.label}</button>)}
          </div>

          <h3 className="fc-sched-drawer-h">Preview</h3>
          <div className="fc-comms-preview">
            <div className="fc-comms-preview-subject"><MailIcon size={14} /> {fillMergeFields(subject)}</div>
            <div className="fc-comms-preview-body">{fillMergeFields(body)}</div>
          </div>
        </div>
        <div className="fc-sched-ai-footer">
          <button type="button" className="fc-sched-quiet-btn" onClick={onTest}>Send test to me</button>
          <button type="button" className="fc-btn-primary" onClick={() => onSave({ ...template, subject, body })} disabled={!subject.trim() || !body.trim()}>Save template</button>
        </div>
      </div>
    </div>
  );
}
