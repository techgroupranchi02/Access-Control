/**
 * SponsorsPage: Sponsors (/sponsors)
 *
 * Sponsors on the left (tier, money committed, deliverables done / overdue), the selected sponsor on the right:
 * contact, money received against committed, and its deliverables as rows (category, due time with overdue /
 * due soon computed live, owner, the show it belongs to). Sponsors and deliverables can be added, edited and
 * deleted; deliverables move To Do → In Progress → Done from their row.
 *
 * Data: core/data/demoSponsors.js (demo data for presentations, not from the database; changes stay in memory
 * for the session). Owners come from the demo team and shows from the demo schedule.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AddIcon, EditIcon, DeleteIcon, CloseIcon, MailIcon, PlaceIcon, CheckCircleIcon, ArrowForwardIcon, UndoIcon,
} from '../components/common/Icons';
import { DEMO_VENUES, DEMO_DAYS, dateOfDay, getDemoShows, showsForDay } from '../data/demoSchedule';
import { DEMO_TEAM, memberById, initialsOf } from '../data/demoTasks';
import {
  SPONSOR_TIERS, DELIVERABLE_STATUSES, DELIVERABLE_CATEGORIES,
  getDemoSponsors, saveDemoSponsors, formatMoney, deliverableState, sponsorProgress,
} from '../data/demoSponsors';

const NEXT_STATUS = { 'To Do': 'In Progress', 'In Progress': 'Done' };
const TIER_ORDER = Object.fromEntries(SPONSOR_TIERS.map((t, i) => [t, i]));
const PRE_FESTIVAL_DAYS = 14; // how far before Day 1 a deliverable can be due in the form

const venueName = (id) => DEMO_VENUES.find((v) => v.id === id)?.name || '';
const showById = (id) => getDemoShows().find((s) => s.id === id) || null;

function dueLabel(due) {
  const { day, time } = due;
  if (day === 0) return `Today ${time}`;
  if (day === 1) return `Tomorrow ${time}`;
  if (day === -1) return `Yesterday ${time}`;
  return `${dateOfDay(day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${time}`;
}

function dayOptionLabel(day) {
  const date = dateOfDay(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  if (day >= 0 && day < DEMO_DAYS.length) return `Day ${day + 1} · ${DEMO_DAYS[day].theme} (${date})`;
  return `${date}${day < 0 ? ` · ${-day} day${day === -1 ? '' : 's'} before the festival` : ''}`;
}

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30 * 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export default function SponsorsPage() {
  const [sponsors, setSponsorsState] = useState(getDemoSponsors);
  const [selectedId, setSelectedId] = useState(() => getDemoSponsors()[0]?.id || null);
  const [sponsorForm, setSponsorForm] = useState(null); // { mode, sponsor }
  const [deliverableForm, setDeliverableForm] = useState(null); // { mode, deliverable }
  const [confirmDelete, setConfirmDelete] = useState(false);
  const now = useNow();

  const setSponsors = (next) => { saveDemoSponsors(next); setSponsorsState(next); };

  const ordered = useMemo(
    () => [...sponsors].sort((a, b) => (TIER_ORDER[a.tier] - TIER_ORDER[b.tier]) || (b.committed - a.committed)),
    [sponsors],
  );
  const selected = sponsors.find((s) => s.id === selectedId) || ordered[0] || null;

  const totals = useMemo(() => {
    const committed = sponsors.reduce((n, s) => n + (s.committed || 0), 0);
    const received = sponsors.reduce((n, s) => n + (s.received || 0), 0);
    const all = sponsors.flatMap((s) => s.deliverables);
    return {
      committed,
      received,
      deliverables: all.length,
      done: all.filter((d) => d.status === 'Done').length,
      overdue: all.filter((d) => deliverableState(d, now) === 'overdue').length,
    };
  }, [sponsors, now]);

  // Escape closes an open form
  useEffect(() => {
    if (!sponsorForm && !deliverableForm) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { setSponsorForm(null); setDeliverableForm(null); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sponsorForm, deliverableForm]);

  const updateSelected = (fn) => setSponsors(sponsors.map((s) => (s.id === selected.id ? fn(s) : s)));

  const saveSponsor = (draft) => {
    if (draft.id) {
      setSponsors(sponsors.map((s) => (s.id === draft.id ? { ...s, ...draft } : s)));
    } else {
      const id = `sp-${Date.now()}`;
      setSponsors([...sponsors, { ...draft, id, deliverables: [] }]);
      setSelectedId(id);
    }
    setSponsorForm(null);
  };

  const deleteSponsor = () => {
    const rest = sponsors.filter((s) => s.id !== selected.id);
    setSponsors(rest);
    setSelectedId(rest[0]?.id || null);
    setConfirmDelete(false);
  };

  const saveDeliverable = (draft) => {
    updateSelected((s) => ({
      ...s,
      deliverables: draft.id
        ? s.deliverables.map((d) => (d.id === draft.id ? draft : d))
        : [...s.deliverables, { ...draft, id: `dl-${Date.now()}` }],
    }));
    setDeliverableForm(null);
  };

  const deleteDeliverable = (id) => {
    updateSelected((s) => ({ ...s, deliverables: s.deliverables.filter((d) => d.id !== id) }));
    setDeliverableForm(null);
  };

  const moveDeliverable = (id, status) => updateSelected((s) => ({ ...s, deliverables: s.deliverables.map((d) => (d.id === id ? { ...d, status } : d)) }));

  const receivedPct = totals.committed ? Math.round((totals.received / totals.committed) * 100) : 0;

  return (
    <div className="fc-sponsors-page">
      {/* Header */}
      <div className="fc-page-header">
        <div>
          <h1 className="fc-page-title">Sponsors</h1>
        </div>
        <button type="button" className="fc-btn-primary fc-spons-add" onClick={() => setSponsorForm({ mode: 'add', sponsor: null })}>
          <AddIcon size={16} /> Add sponsor
        </button>
      </div>

      {/* Summary: one line of text */}
      <div className="fc-board-summary">
        <div className="fc-board-progress" aria-label={`${receivedPct}% of committed money received`}>
          <div className="fc-board-progress-bar"><span style={{ width: `${receivedPct}%` }} /></div>
          <span className="fc-board-progress-text"><strong>{formatMoney(totals.received)}</strong> received of {formatMoney(totals.committed)}</span>
        </div>
        <div className="fc-board-stats">
          <span><strong>{totals.done}</strong> of {totals.deliverables} deliverables done</span>
          <span className={totals.overdue ? 'is-danger' : ''}><strong>{totals.overdue}</strong> overdue</span>
        </div>
      </div>

      {sponsors.length === 0 ? (
        <div className="fc-spons-empty">
          <p>No sponsors yet.</p>
          <button type="button" className="fc-sched-quiet-btn" onClick={() => setSponsorForm({ mode: 'add', sponsor: null })}>Add the first sponsor</button>
        </div>
      ) : (
        <div className="fc-spons-layout">
          {/* Sponsor list */}
          <nav className="fc-spons-list" aria-label="Sponsors">
            {ordered.map((s) => {
              const p = sponsorProgress(s, now);
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`fc-spons-item ${selected?.id === s.id ? 'is-active' : ''}`}
                  onClick={() => { setSelectedId(s.id); setConfirmDelete(false); }}
                  aria-current={selected?.id === s.id ? 'true' : undefined}
                >
                  <span className="fc-spons-item-top">
                    <span className="fc-spons-item-name">{s.name}</span>
                    <span className={`fc-spons-tier tier-${s.tier.toLowerCase()}`}><i />{s.tier}</span>
                  </span>
                  <span className="fc-spons-item-meta">
                    <span>{formatMoney(s.committed)}</span>
                    <span>{p.done}/{p.total} done</span>
                    {p.overdue > 0 && <span className="is-danger">{p.overdue} overdue</span>}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Selected sponsor */}
          {selected && (
            <section className="fc-spons-detail" aria-label={selected.name}>
              <header className="fc-spons-detail-head">
                <div className="fc-spons-detail-title">
                  <h2>{selected.name}</h2>
                  <p>
                    <span className={`fc-spons-tier tier-${selected.tier.toLowerCase()}`}><i />{selected.tier} sponsor</span>
                    {selected.contact && <span>{selected.contact}</span>}
                    {selected.email && <a href={`mailto:${selected.email}`} className="fc-spons-mail"><MailIcon size={13} /> {selected.email}</a>}
                  </p>
                </div>
                <div className="fc-spons-detail-actions">
                  {confirmDelete ? (
                    <span className="fc-sched-form-confirm">
                      Delete {selected.name}?
                      <button type="button" className="fc-sched-danger-btn" onClick={deleteSponsor}>Delete</button>
                      <button type="button" className="fc-sched-link" onClick={() => setConfirmDelete(false)}>Keep</button>
                    </span>
                  ) : (
                    <>
                      <button type="button" className="fc-sched-tool-btn" onClick={() => setSponsorForm({ mode: 'edit', sponsor: selected })}><EditIcon size={15} /> Edit</button>
                      <button type="button" className="fc-sched-tool-btn is-danger" onClick={() => setConfirmDelete(true)}><DeleteIcon size={15} /> Delete</button>
                    </>
                  )}
                </div>
              </header>

              <MoneyLine sponsor={selected} />

              <div className="fc-spons-deliv-head">
                <h3>Deliverables</h3>
                <span>{sponsorProgress(selected, now).done} of {selected.deliverables.length} done</span>
                <button type="button" className="fc-spons-deliv-add" onClick={() => setDeliverableForm({ mode: 'add', deliverable: null })}>
                  <AddIcon size={15} /> Add deliverable
                </button>
              </div>

              {selected.deliverables.length === 0 ? (
                <p className="fc-spons-none">No deliverables yet. Add what this sponsor gets: branding, hospitality, an award on stage…</p>
              ) : (
                <ul className="fc-spons-deliv">
                  {[...selected.deliverables]
                    .sort((a, b) => (a.status === 'Done') - (b.status === 'Done') || (a.due.day - b.due.day) || a.due.time.localeCompare(b.due.time))
                    .map((d) => (
                      <DeliverableRow
                        key={d.id}
                        deliverable={d}
                        state={deliverableState(d, now)}
                        onMove={(status) => moveDeliverable(d.id, status)}
                        onEdit={() => setDeliverableForm({ mode: 'edit', deliverable: d })}
                      />
                    ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}

      {sponsorForm && (
        <SponsorForm mode={sponsorForm.mode} initial={sponsorForm.sponsor} onSave={saveSponsor} onClose={() => setSponsorForm(null)} />
      )}
      {deliverableForm && selected && (
        <DeliverableForm
          mode={deliverableForm.mode}
          initial={deliverableForm.deliverable}
          sponsorName={selected.name}
          onSave={saveDeliverable}
          onDelete={deleteDeliverable}
          onClose={() => setDeliverableForm(null)}
        />
      )}
    </div>
  );
}

function MoneyLine({ sponsor }) {
  const pct = sponsor.committed ? Math.min(Math.round((sponsor.received / sponsor.committed) * 100), 100) : 0;
  const due = Math.max((sponsor.committed || 0) - (sponsor.received || 0), 0);
  return (
    <div className="fc-spons-money">
      <div className="fc-spons-money-bar"><span style={{ width: `${pct}%` }} /></div>
      <span><strong>{formatMoney(sponsor.received)}</strong> received of {formatMoney(sponsor.committed)}</span>
      {due > 0 ? <span className="is-pending">{formatMoney(due)} still to come</span> : <span className="is-paid"><CheckCircleIcon size={13} /> Paid in full</span>}
    </div>
  );
}

function DeliverableRow({ deliverable: d, state, onMove, onEdit }) {
  const show = d.showId ? showById(d.showId) : null;
  const owner = d.owner ? memberById(d.owner) : null;
  const next = NEXT_STATUS[d.status];
  const done = d.status === 'Done';

  return (
    <li className={`fc-spons-row status-${d.status.replace(/\s+/g, '-').toLowerCase()} ${state ? `is-${state}` : ''}`}>
      <span className="fc-spons-row-dot" title={d.status} />
      <div className="fc-spons-row-main">
        <span className="fc-spons-row-title">{d.title}</span>
        <span className="fc-spons-row-meta">
          <span>{d.category}</span>
          <span className={`fc-spons-due ${state ? `is-${state}` : ''}`}>
            {done ? 'Done' : `${state === 'overdue' ? 'Overdue · ' : state === 'soon' ? 'Due soon · ' : 'Due '}${dueLabel(d.due)}`}
          </span>
          {show && (
            <Link to={`/schedule?show=${show.id}`} className="fc-board-card-show" title="Open on the schedule">
              <PlaceIcon size={12} /><span>{show.title} · {venueName(show.venue)} · {show.start}</span>
            </Link>
          )}
        </span>
      </div>
      <div className="fc-spons-row-end">
        <span className={`fc-spons-status status-${d.status.replace(/\s+/g, '-').toLowerCase()}`}>{d.status}</span>
        <span className="fc-spons-row-tools">
          {next
            ? <button type="button" className="fc-board-move" onClick={onMove.bind(null, next)}>{next === 'Done' ? <><CheckCircleIcon size={14} /> Mark done</> : <><ArrowForwardIcon size={14} /> Start</>}</button>
            : <button type="button" className="fc-board-move" onClick={onMove.bind(null, 'In Progress')}><UndoIcon size={14} /> Reopen</button>}
          <button type="button" className="fc-board-move" onClick={onEdit} aria-label={`Edit ${d.title}`}><EditIcon size={14} /> Edit</button>
        </span>
        {owner
          ? <span className="fc-board-avatar" title={`${owner.name} · ${owner.role}`}>{initialsOf(owner.name)}</span>
          : <span className="fc-board-unassigned">No owner</span>}
      </div>
    </li>
  );
}

function SponsorForm({ mode, initial, onSave, onClose }) {
  const [draft, setDraft] = useState({
    name: initial?.name || '',
    tier: initial?.tier || 'Gold',
    contact: initial?.contact || '',
    email: initial?.email || '',
    committed: initial?.committed ?? '',
    received: initial?.received ?? '',
  });
  const set = (key) => (e) => setDraft({ ...draft, [key]: e.target.value });
  const committed = Number(draft.committed) || 0;
  const received = Number(draft.received) || 0;
  const moneyError = received > committed ? 'Received can’t be more than committed.' : null;

  const submit = (e) => {
    e.preventDefault();
    if (!draft.name.trim() || moneyError) return;
    onSave({ ...(initial || {}), name: draft.name.trim(), tier: draft.tier, contact: draft.contact.trim(), email: draft.email.trim(), committed, received });
  };

  return (
    <div className="fc-modal-overlay" onClick={onClose}>
      <div className="fc-modal-card fc-sched-form" role="dialog" aria-modal="true" aria-label={mode === 'add' ? 'Add sponsor' : 'Edit sponsor'} onClick={(e) => e.stopPropagation()}>
        <div className="fc-modal-header">
          <h2>{mode === 'add' ? 'Add sponsor' : 'Edit sponsor'}</h2>
          <button type="button" className="fc-modal-close" onClick={onClose} aria-label="Close"><CloseIcon size={16} /></button>
        </div>
        <form onSubmit={submit}>
          <div className="fc-modal-body">
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-sp-name">Sponsor</label>
                <input id="fc-sp-name" type="text" required autoFocus value={draft.name} onChange={set('name')} placeholder="Company name" />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-sp-tier">Tier</label>
                <select id="fc-sp-tier" value={draft.tier} onChange={set('tier')}>
                  {SPONSOR_TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-sp-contact">Contact person</label>
                <input id="fc-sp-contact" type="text" value={draft.contact} onChange={set('contact')} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-sp-email">Contact email</label>
                <input id="fc-sp-email" type="email" value={draft.email} onChange={set('email')} />
              </div>
            </div>
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-sp-committed">Committed</label>
                <input id="fc-sp-committed" type="number" min="0" step="1000" value={draft.committed} onChange={set('committed')} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-sp-received">Received so far</label>
                <input id="fc-sp-received" type="number" min="0" step="1000" value={draft.received} onChange={set('received')} />
              </div>
            </div>
            {moneyError
              ? <p className="fc-sched-form-error">{moneyError}</p>
              : <p className="fc-sched-form-hint">{formatMoney(committed)} committed · {formatMoney(received)} received</p>}
          </div>
          <div className="fc-modal-footer fc-sched-form-footer">
            <span className="fc-sched-form-spacer" />
            <button type="button" className="fc-sched-quiet-btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="fc-btn-primary" disabled={!draft.name.trim() || Boolean(moneyError)}>{mode === 'add' ? 'Add sponsor' : 'Save'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function DeliverableForm({ mode, initial, sponsorName, onSave, onDelete, onClose }) {
  const [draft, setDraft] = useState({
    title: initial?.title || '',
    category: initial?.category || DELIVERABLE_CATEGORIES[0],
    day: initial?.due?.day ?? 0,
    time: initial?.due?.time || '12:00',
    owner: initial?.owner || '',
    status: initial?.status || 'To Do',
    showId: initial?.showId || '',
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (key) => (e) => setDraft({ ...draft, [key]: e.target.value });
  const dayOptions = [];
  for (let d = -PRE_FESTIVAL_DAYS; d < DEMO_DAYS.length; d++) dayOptions.push(d);
  const day = Number(draft.day);
  const dayShows = day >= 0 && day < DEMO_DAYS.length ? showsForDay(getDemoShows(), day) : [];

  const submit = (e) => {
    e.preventDefault();
    if (!draft.title.trim()) return;
    onSave({
      ...(initial || {}),
      title: draft.title.trim(),
      category: draft.category,
      due: { day, time: draft.time || '12:00' },
      owner: draft.owner || undefined,
      status: draft.status,
      showId: dayShows.some((s) => s.id === draft.showId) ? draft.showId : undefined,
    });
  };

  return (
    <div className="fc-modal-overlay" onClick={onClose}>
      <div className="fc-modal-card fc-sched-form" role="dialog" aria-modal="true" aria-label={mode === 'add' ? 'Add deliverable' : 'Edit deliverable'} onClick={(e) => e.stopPropagation()}>
        <div className="fc-modal-header">
          <h2>{mode === 'add' ? `Add deliverable for ${sponsorName}` : 'Edit deliverable'}</h2>
          <button type="button" className="fc-modal-close" onClick={onClose} aria-label="Close"><CloseIcon size={16} /></button>
        </div>
        <form onSubmit={submit}>
          <div className="fc-modal-body">
            <div className="fc-form-group">
              <label htmlFor="fc-dl-title">What they get</label>
              <input id="fc-dl-title" type="text" required autoFocus value={draft.title} onChange={set('title')} placeholder="e.g. Logo on the Main Auditorium screen" />
            </div>
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-dl-cat">Category</label>
                <select id="fc-dl-cat" value={draft.category} onChange={set('category')}>
                  {DELIVERABLE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-dl-status">Status</label>
                <select id="fc-dl-status" value={draft.status} onChange={set('status')}>
                  {DELIVERABLE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-dl-day">Due</label>
                <select id="fc-dl-day" value={draft.day} onChange={set('day')}>
                  {dayOptions.map((d) => <option key={d} value={d}>{dayOptionLabel(d)}</option>)}
                </select>
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-dl-time">Time</label>
                <input id="fc-dl-time" type="time" value={draft.time} onChange={set('time')} />
              </div>
            </div>
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-dl-owner">Owner</label>
                <select id="fc-dl-owner" value={draft.owner} onChange={set('owner')}>
                  <option value="">Nobody yet</option>
                  {DEMO_TEAM.map((m) => <option key={m.id} value={m.id}>{m.name} · {m.role}</option>)}
                </select>
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-dl-show">For show</label>
                <select id="fc-dl-show" value={draft.showId} onChange={set('showId')} disabled={!dayShows.length}>
                  <option value="">{dayShows.length ? 'No show' : 'Pick a festival day first'}</option>
                  {dayShows.map((s) => <option key={s.id} value={s.id}>{s.start} · {s.title}</option>)}
                </select>
              </div>
            </div>
          </div>
          <div className="fc-modal-footer fc-sched-form-footer">
            {mode === 'edit' && (
              confirmDelete
                ? <span className="fc-sched-form-confirm">Delete this deliverable? <button type="button" className="fc-sched-danger-btn" onClick={() => onDelete(initial.id)}>Delete</button> <button type="button" className="fc-sched-link" onClick={() => setConfirmDelete(false)}>Keep</button></span>
                : <button type="button" className="fc-sched-tool-btn is-danger" onClick={() => setConfirmDelete(true)}><DeleteIcon size={15} /> Delete</button>
            )}
            <span className="fc-sched-form-spacer" />
            <button type="button" className="fc-sched-quiet-btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="fc-btn-primary" disabled={!draft.title.trim()}>{mode === 'add' ? 'Add deliverable' : 'Save'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
