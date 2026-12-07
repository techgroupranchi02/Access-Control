/**
 * Shared page pieces for the module pages (docs/design.md § 7.10). One look for every page:
 *   PageHeader  title, one muted meta line, actions on the right
 *   Tabs        one underline style; counts as plain muted text; optional search on the right
 *   StatRow     up to 4 figures: label, number, one muted line (optionally a filter button)
 *   StatusChip  small neutral chip with a coloured dot
 *   RowActions  one visible action + a "More" menu for the rest
 *   AlertBar    one warning style, dismissible for the session
 * Styles: .fc-ui-* in index.css. Colours only from --fc-* tokens.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { MoreHorizIcon, SearchIcon, WarningIcon, InfoIcon, CloseIcon } from './Icons';

export function PageHeader({ title, meta, actions }) {
  return (
    <header className="fc-ui-header">
      <div className="fc-ui-header-text">
        <h1 className="fc-ui-title">{title}</h1>
        {meta && <p className="fc-ui-meta">{meta}</p>}
      </div>
      {actions && <div className="fc-ui-header-actions">{actions}</div>}
    </header>
  );
}

/** items: [{ id, label, count }]; search: { value, onChange, placeholder, label } */
export function Tabs({ items, value, onChange, label, search }) {
  return (
    <div className="fc-ui-tabs-bar">
      <div className="fc-ui-tabs" role="group" aria-label={label}>
        {items.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`fc-ui-tab ${value === t.id ? 'is-active' : ''}`}
            aria-pressed={value === t.id}
            onClick={() => onChange(t.id)}
          >
            {t.label}
            {t.count != null && <span className="fc-ui-tab-count">{t.count}</span>}
          </button>
        ))}
      </div>
      {search && (
        <label className="fc-ui-search">
          <SearchIcon size={16} />
          <input type="search" value={search.value} onChange={(e) => search.onChange(e.target.value)} placeholder={search.placeholder} aria-label={search.label || search.placeholder} />
        </label>
      )}
    </div>
  );
}

/** items: [{ label, value, note, tone: 'danger'|'warning'|'success', onClick, active }] */
export function StatRow({ items }) {
  return (
    <div className="fc-ui-stats">
      {items.map((s) => {
        const body = (
          <>
            <span className="fc-ui-stat-label">{s.label}</span>
            <span className={`fc-ui-stat-value ${s.tone ? `is-${s.tone}` : ''}`}>{s.value}</span>
            {s.note && <span className="fc-ui-stat-note">{s.note}</span>}
          </>
        );
        return s.onClick ? (
          <button key={s.label} type="button" className={`fc-ui-stat is-button ${s.active ? 'is-active' : ''}`} onClick={s.onClick} aria-pressed={Boolean(s.active)}>
            {body}
          </button>
        ) : (
          <div key={s.label} className="fc-ui-stat">{body}</div>
        );
      })}
    </div>
  );
}

/** tone: neutral | info | success | warning | danger */
export function StatusChip({ tone = 'neutral', children, title }) {
  return <span className={`fc-ui-chip tone-${tone}`} title={title}><i aria-hidden="true" />{children}</span>;
}

/**
 * primary: { label, icon, onClick } (the next step, shown on row hover/focus; always on touch screens)
 * more: [{ label, icon, onClick, danger }] in a menu (Enter/Space opens, arrows move, Esc closes)
 */
export function RowActions({ primary, more = [] }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    const first = wrapRef.current?.querySelector('.fc-ui-menu-item');
    first?.focus();
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const onMenuKey = (e) => {
    const items = [...wrapRef.current.querySelectorAll('.fc-ui-menu-item')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); wrapRef.current.querySelector('.fc-ui-more')?.focus(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
  };

  return (
    <span className="fc-ui-row-actions" ref={wrapRef} onClick={(e) => e.stopPropagation()}>
      {primary && (
        <button type="button" className="fc-ui-row-primary" onClick={primary.onClick}>
          {primary.icon}{primary.label}
        </button>
      )}
      {more.length > 0 && (
        <>
          <button
            type="button"
            className={`fc-ui-more ${open ? 'is-open' : ''}`}
            aria-label="More actions"
            aria-haspopup="menu"
            aria-expanded={open}
            aria-controls={open ? menuId : undefined}
            onClick={() => setOpen((v) => !v)}
          >
            <MoreHorizIcon size={18} />
          </button>
          {open && (
            <div className="fc-ui-menu" role="menu" id={menuId} onKeyDown={onMenuKey}>
              {more.map((m) => (
                <button
                  key={m.label}
                  type="button"
                  role="menuitem"
                  className={`fc-ui-menu-item ${m.danger ? 'is-danger' : ''}`}
                  onClick={() => { setOpen(false); m.onClick(); }}
                >
                  {m.icon}{m.label}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </span>
  );
}

/** tone: danger | warning | info. children: the message lines. Dismiss hides it until the page is opened again. */
export function AlertBar({ tone = 'danger', children, dismissible = true }) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <div className={`fc-ui-alert tone-${tone}`} role={tone === 'info' ? 'status' : 'alert'}>
      {tone === 'info' ? <InfoIcon size={16} className="fc-ui-alert-icon" /> : <WarningIcon size={16} className="fc-ui-alert-icon" />}
      <div className="fc-ui-alert-body">{children}</div>
      {dismissible && (
        <button type="button" className="fc-ui-alert-close" onClick={() => setHidden(true)} aria-label="Dismiss">
          <CloseIcon size={14} />
        </button>
      )}
    </div>
  );
}
