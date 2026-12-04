/**
 * App-wide notices and dialogs in the theme's colours.
 *
 * The browser's alert() / confirm() / prompt() are drawn by the browser, follow the operating system's theme and
 * can't be styled, so they look out of place (and dark in light mode). Use these instead; `<AppDialogs />` is
 * mounted once in App.jsx.
 *
 *   notify('Saved.')                                  // a notice that fades out (errors stay until closed)
 *   if (!(await confirmAction('Delete this?'))) return; // resolves true / false
 *   const reason = await promptText('Reason?', 'default text'); // resolves the text, or null when cancelled
 *
 * The functions keep the browser's arguments, so a call site only needs `await` (and an async handler).
 */

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircleIcon, WarningIcon, InfoIcon, CloseIcon } from './Icons';

/* ── tiny store (no context needed, callable from anywhere) ─────────────────────── */

let toasts = [];
let dialogs = [];
let seq = 0;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

const ERROR_RE = /\b(fail|failed|error|could not|couldn['’]t|cannot|can['’]t|unable|invalid|not allowed|denied)\b/i;
const DANGER_RE = /\b(delete|remove|revoke|reject|cancel the|void|lost|close voting|permanently)\b/i;

const toText = (v) => (v == null ? '' : String(v));

/** Show a notice. tone: 'success' | 'error' | 'info' (guessed from the text when not given). */
export function notify(message, { tone } = {}) {
  const text = toText(message);
  const kind = tone || (ERROR_RE.test(text) ? 'error' : /\b(success|saved|done|updated|created|sent|copied)\b/i.test(text) ? 'success' : 'info');
  const id = ++seq;
  toasts = [...toasts, { id, text, kind }];
  emit();
  if (kind !== 'error') setTimeout(() => dismissToast(id), 5000);
}

function dismissToast(id) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

/** Ask a yes/no question. Resolves true (confirmed) or false. */
export function confirmAction(message, { title, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger } = {}) {
  const text = toText(message);
  return new Promise((resolve) => {
    dialogs = [...dialogs, { id: ++seq, type: 'confirm', text, title, confirmLabel, cancelLabel, danger: danger ?? DANGER_RE.test(text), resolve }];
    emit();
  });
}

/** Ask for a line of text. Resolves the text (possibly empty) or null when cancelled, like window.prompt. */
export function promptText(message, defaultValue = '', { title, confirmLabel = 'OK', cancelLabel = 'Cancel', multiline } = {}) {
  const text = toText(message);
  return new Promise((resolve) => {
    dialogs = [...dialogs, { id: ++seq, type: 'prompt', text, title, confirmLabel, cancelLabel, defaultValue: toText(defaultValue), multiline: multiline ?? text.length > 60, resolve }];
    emit();
  });
}

function closeDialog(dialog, value) {
  dialogs = dialogs.filter((d) => d.id !== dialog.id);
  emit();
  dialog.resolve(value);
}

/* ── UI ──────────────────────────────────────────────────────────────────────────── */

function Dialog({ dialog }) {
  const [value, setValue] = useState(dialog.defaultValue || '');
  const okRef = useRef(null);
  const inputRef = useRef(null);
  const cancel = () => closeDialog(dialog, dialog.type === 'prompt' ? null : false);
  const ok = () => closeDialog(dialog, dialog.type === 'prompt' ? value : true);

  useEffect(() => {
    const el = dialog.type === 'prompt' ? inputRef.current : okRef.current;
    if (el) { el.focus(); if (el.select && dialog.type === 'prompt') el.select(); }
  }, [dialog]);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); cancel(); }
    if (e.key === 'Enter' && !(dialog.multiline && e.target.tagName === 'TEXTAREA' && !e.metaKey && !e.ctrlKey)) {
      if (e.target.tagName !== 'BUTTON') { e.preventDefault(); ok(); }
    }
  };

  return (
    <div className="fc-appdlg-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) cancel(); }}>
      <div className="fc-appdlg" role={dialog.type === 'confirm' ? 'alertdialog' : 'dialog'} aria-modal="true" aria-labelledby={`fc-appdlg-${dialog.id}`} onKeyDown={onKeyDown}>
        {dialog.title && <h2 className="fc-appdlg-title">{dialog.title}</h2>}
        <p className="fc-appdlg-text" id={`fc-appdlg-${dialog.id}`}>{dialog.text}</p>
        {dialog.type === 'prompt' && (dialog.multiline ? (
          <textarea ref={inputRef} className="fc-appdlg-input" rows={3} value={value} onChange={(e) => setValue(e.target.value)} />
        ) : (
          <input ref={inputRef} className="fc-appdlg-input" value={value} onChange={(e) => setValue(e.target.value)} />
        ))}
        <div className="fc-appdlg-actions">
          <button type="button" className="fc-sched-quiet-btn" onClick={cancel}>{dialog.cancelLabel}</button>
          <button type="button" ref={okRef} className={`fc-btn-primary${dialog.danger ? ' is-danger' : ''}`} onClick={ok}>{dialog.confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

export default function AppDialogs() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, []);

  const current = dialogs[0];
  return createPortal(
    <>
      {toasts.length > 0 && (
        <div className="fc-appdlg-toasts" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`fc-appdlg-toast is-${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'}>
              <span className="fc-appdlg-toast-icon">
                {t.kind === 'success' ? <CheckCircleIcon size={18} /> : t.kind === 'error' ? <WarningIcon size={18} /> : <InfoIcon size={18} />}
              </span>
              <span className="fc-appdlg-toast-text">{t.text}</span>
              <button type="button" className="fc-appdlg-toast-close" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
                <CloseIcon size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
      {current && <Dialog key={current.id} dialog={current} />}
    </>,
    document.body,
  );
}
