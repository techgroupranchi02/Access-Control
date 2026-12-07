/**
 * GuestsPage: Guests & Hospitality (/guests)
 *
 * Every festival guest: role, the show they're here for, arrival (flight, from where), hotel and room, who picks
 * them up, and status (Invited → Confirmed → Arrived → Checked in). A guest landing after their own show starts is
 * flagged, with a link to fix it on the Schedule. Filters, search, a details panel, and add / edit.
 *
 * Data: core/data/demoGuests.js (demo data for presentations, kept in memory). Arrivals of guests listed on a
 * show come from the Schedule and are written back to it, so both pages always agree.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AddIcon, EditIcon, CloseIcon, WarningIcon, PlaceIcon, CheckCircleIcon, ArrowForwardIcon,
  MailIcon, PersonIcon, BadgeIcon, ScheduleIcon, VisibilityIcon,
} from '../components/common/Icons';
import { PageHeader, Tabs, StatRow, StatusChip, RowActions, AlertBar } from '../components/common/PageParts';
import { DEMO_VENUES, DEMO_DAYS, dateOfDay, getDemoShows, GUEST_BUFFER_MIN, minutesOf, clockOf } from '../data/demoSchedule';
import { DEMO_TEAM, memberById } from '../data/demoTasks';
import { whenLabel } from '../data/demoComms';
import {
  GUEST_ROLES, GUEST_STATUSES, DEMO_HOTELS,
  getDemoGuests, saveDemoGuests, arrivalOf, guestConflict, syncGuestToSchedule,
} from '../data/demoGuests';

const NEXT_STATUS = { Invited: 'Confirmed', Confirmed: 'Arrived', Arrived: 'Checked in' };
const NEXT_LABEL = { Confirmed: 'Confirm', Arrived: 'Mark arrived', 'Checked in': 'Check in' };
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'today', label: 'Arriving today' },
  { id: 'pickup', label: 'Needs pickup' },
  { id: 'Filmmaker', label: 'Filmmakers' },
  { id: 'Jury', label: 'Jury' },
  { id: 'other', label: 'Speakers & press' },
];
const ARRIVAL_DAYS = [-3, -2, -1, 0, 1, 2, 3];
const STATUS_TONE = { Invited: 'neutral', Confirmed: 'info', Arrived: 'warning', 'Checked in': 'success' };

const venueName = (id) => DEMO_VENUES.find((v) => v.id === id)?.name || '';
const showById = (id) => (id ? getDemoShows().find((s) => s.id === id) || null : null);
const here = (g) => g.status === 'Arrived' || g.status === 'Checked in';
const needsPickup = (g) => !here(g) && !g.pickup && !/by road/i.test(g.arrival.flight || '');

function dayLabel(day) {
  const date = dateOfDay(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  if (day >= 0 && day < DEMO_DAYS.length) return `Day ${day + 1} · ${date}`;
  return `${date} (${day < 0 ? 'before' : 'after'} the festival)`;
}

function conflictText(g, c) {
  if (c.kind === 'too-late') return `${g.name} arrives ${whenLabel(c.arrival)}, after “${c.show.title}” has screened (${dayLabel(c.show.day)} ${c.show.start}).`;
  return `${g.name} lands ${c.arrival.time}${c.arrival.flight ? ` (${c.arrival.flight})` : ''}, but “${c.show.title}” starts ${c.show.start}.`;
}

export default function GuestsPage() {
  const [guests, setGuestsState] = useState(getDemoGuests);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null); // { mode, guest }
  const [notice, setNotice] = useState(null);

  const setGuests = (next) => { saveDemoGuests(next); setGuestsState(next); };
  const update = (id, patch, text) => {
    setGuests(guests.map((g) => (g.id === id ? { ...g, ...patch } : g)));
    if (text) setNotice(text);
  };

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (!openId && !form) return undefined;
    const onKey = (e) => { if (e.key !== 'Escape') return; if (form) setForm(null); else setOpenId(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openId, form]);

  const conflicts = guests.map((g) => ({ g, c: guestConflict(g) })).filter((x) => x.c);
  const conflictIds = new Set(conflicts.map((x) => x.g.id));
  const arrivingToday = guests.filter((g) => arrivalOf(g).day === 0 && !here(g));
  const nextArrival = [...arrivingToday].sort((a, b) => minutesOf(arrivalOf(a).time) - minutesOf(arrivalOf(b).time))[0];
  const pickups = guests.filter(needsPickup);
  const rooms = guests.filter((g) => g.hotel);
  const hotels = new Set(rooms.map((g) => g.hotel)).size;
  const counts = {
    all: guests.length,
    today: arrivingToday.length,
    pickup: pickups.length,
    Filmmaker: guests.filter((g) => g.role === 'Filmmaker').length,
    Jury: guests.filter((g) => g.role === 'Jury').length,
    other: guests.filter((g) => !['Filmmaker', 'Jury'].includes(g.role)).length,
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return guests
      .filter((g) => {
        if (filter === 'today' && !(arrivalOf(g).day === 0 && !here(g))) return false;
        if (filter === 'pickup' && !needsPickup(g)) return false;
        if (['Filmmaker', 'Jury'].includes(filter) && g.role !== filter) return false;
        if (filter === 'other' && ['Filmmaker', 'Jury'].includes(g.role)) return false;
        if (!q) return true;
        const show = showById(g.showId);
        return `${g.name} ${g.role} ${show?.title || ''} ${g.hotel} ${g.arrival.from || ''} ${g.arrival.flight || ''}`.toLowerCase().includes(q);
      })
      .sort((a, b) => (conflictIds.has(b.id) - conflictIds.has(a.id))
        || (here(a) - here(b))
        || (arrivalOf(a).day - arrivalOf(b).day)
        || minutesOf(arrivalOf(a).time) - minutesOf(arrivalOf(b).time));
  }, [guests, filter, search]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveGuest = (draft) => {
    const previous = guests.find((g) => g.id === draft.id) || null;
    const saved = { ...draft, id: draft.id || `g-${guests.length + 1}-${draft.name.replace(/\W+/g, '').slice(0, 6)}` };
    setGuests(previous ? guests.map((g) => (g.id === saved.id ? saved : g)) : [...guests, saved]);
    syncGuestToSchedule(saved, previous);
    setNotice(previous ? `Saved ${saved.name}.` : `Added ${saved.name}.`);
    setForm(null);
  };

  const open = guests.find((g) => g.id === openId);

  return (
    <div className="fc-guests-page">
      <PageHeader
        title="Guests & Hospitality"
        meta={`${guests.length} guests · ${rooms.length} rooms in ${hotels} ${hotels === 1 ? 'hotel' : 'hotels'}`}
        actions={(
          <button type="button" className="fc-btn-primary" onClick={() => setForm({ mode: 'add', guest: null })}>
            <AddIcon size={16} /> Add guest
          </button>
        )}
      />

      <StatRow
        items={[
          {
            label: 'Arriving today', value: arrivingToday.length,
            note: nextArrival ? `Next: ${nextArrival.name} at ${arrivalOf(nextArrival).time}` : 'Nobody else today',
          },
          {
            label: 'Need a pickup', value: pickups.length, tone: pickups.length ? 'danger' : undefined,
            note: filter === 'pickup' ? 'Showing only these' : 'Show only these', active: filter === 'pickup',
            onClick: () => setFilter(filter === 'pickup' ? 'all' : 'pickup'),
          },
          { label: 'Rooms booked', value: rooms.length, note: `In ${hotels} ${hotels === 1 ? 'hotel' : 'hotels'}` },
          { label: 'Badges issued', value: guests.filter((g) => g.badge).length, note: `Of ${guests.length} guests` },
        ]}
      />

      {conflicts.length > 0 && (
        <AlertBar tone="danger">
          {conflicts.map(({ g, c }) => (
            <span key={g.id}>
              {conflictText(g, c)}
              <Link to={`/schedule?show=${c.show.id}`}>Fix on the Schedule</Link>
            </span>
          ))}
        </AlertBar>
      )}

      {notice && <div className="fc-sched-notice" role="status"><CheckCircleIcon size={16} /><span>{notice}</span></div>}

      <Tabs
        label="Filter guests"
        value={filter}
        onChange={setFilter}
        items={FILTERS.map((f) => ({ id: f.id, label: f.label, count: counts[f.id] }))}
        search={{ value: search, onChange: setSearch, placeholder: 'Search guests, films, hotels or flights' }}
      />

      <div className="fc-gst-head" aria-hidden="true">
        <span>Guest</span><span>Arrival</span><span>Hotel</span><span>Status</span><span />
      </div>
      {visible.length === 0 ? <p className="fc-comms-empty">No guests match.</p> : (
        <ul className="fc-gst-list">
          {visible.map((g) => (
            <GuestRow
              key={g.id}
              guest={g}
              conflict={guestConflict(g)}
              onOpen={() => setOpenId(g.id)}
              onAdvance={(status) => update(g.id, { status }, `${g.name}: ${status.toLowerCase()}.`)}
              onEdit={() => setForm({ mode: 'edit', guest: g })}
            />
          ))}
        </ul>
      )}

      {open && (
        <GuestDrawer
          guest={open}
          conflict={guestConflict(open)}
          onClose={() => setOpenId(null)}
          onEdit={() => setForm({ mode: 'edit', guest: open })}
          onAdvance={(status) => update(open.id, { status }, `${open.name}: ${status.toLowerCase()}.`)}
          onBadge={() => update(open.id, { badge: true }, `Badge issued to ${open.name}.`)}
        />
      )}

      {form && <GuestForm mode={form.mode} initial={form.guest} onSave={saveGuest} onClose={() => setForm(null)} />}
    </div>
  );
}

function GuestRow({ guest: g, conflict, onOpen, onAdvance, onEdit }) {
  const show = showById(g.showId);
  const arrival = arrivalOf(g);
  const owner = g.pickup ? memberById(g.pickup) : null;
  const next = NEXT_STATUS[g.status];
  const meta = [g.role, show && `${show.title} · ${show.start}`].filter(Boolean).join(' · ');
  return (
    <li
      className={`fc-gst-row fc-ui-row ${here(g) ? 'is-here' : ''}`}
      onClick={onOpen}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); onOpen(); } }}
      tabIndex={0}
      aria-label={`${g.name}, ${g.role}`}
    >
      <span className="fc-gst-cell fc-gst-name">
        <strong>{conflict && <WarningIcon size={14} className="fc-gst-warn" />}{g.name}</strong>
        <small>{meta}</small>
      </span>
      <span className={`fc-gst-cell ${conflict ? 'is-danger' : ''}`}>
        <span className="fc-gst-num">{whenLabel(arrival)}</span>
        <small>{[arrival.flight, arrival.from && `from ${arrival.from}`].filter(Boolean).join(' · ') || '—'}</small>
      </span>
      <span className="fc-gst-cell">
        {g.hotel ? <><span>{g.hotel}</span><small>Room {g.room || '—'}</small></> : <span className="fc-gst-muted">No hotel</span>}
      </span>
      <span className="fc-gst-cell">
        <span><StatusChip tone={STATUS_TONE[g.status]}>{g.status}</StatusChip></span>
        {needsPickup(g)
          ? <small className="is-danger">Needs pickup</small>
          : owner ? <small>Pickup: {owner.name}</small> : null}
      </span>
      <span className="fc-gst-actions">
        <RowActions
          primary={next ? { label: NEXT_LABEL[next], icon: <ArrowForwardIcon size={13} />, onClick: () => onAdvance(next) } : null}
          more={[
            { label: 'Open details', icon: <VisibilityIcon size={15} />, onClick: onOpen },
            { label: 'Edit guest', icon: <EditIcon size={15} />, onClick: onEdit },
          ]}
        />
      </span>
    </li>
  );
}

function GuestDrawer({ guest: g, conflict, onClose, onEdit, onAdvance, onBadge }) {
  const show = showById(g.showId);
  const arrival = arrivalOf(g);
  const owner = g.pickup ? memberById(g.pickup) : null;
  const next = NEXT_STATUS[g.status];
  const facts = [
    { icon: <ScheduleIcon size={16} />, label: 'Arrives', value: `${whenLabel(arrival)}${arrival.flight ? ` · ${arrival.flight}` : ''}${arrival.from ? ` from ${arrival.from}` : ''}`, warn: Boolean(conflict) },
    g.departure && { icon: <ScheduleIcon size={16} />, label: 'Leaves', value: whenLabel(g.departure) },
    { icon: <PlaceIcon size={16} />, label: 'Hotel', value: g.hotel ? `${g.hotel}, room ${g.room || '—'}` : 'No hotel' },
    { icon: <PersonIcon size={16} />, label: 'Pickup', value: owner ? `${owner.name} (${owner.role})` : needsPickup(g) ? 'Nobody yet' : 'Not needed', warn: !owner && needsPickup(g) },
    { icon: <BadgeIcon size={16} />, label: 'Badge', value: g.badge ? 'Issued' : 'Not issued yet' },
    g.dietary && { icon: <CheckCircleIcon size={16} />, label: 'Dietary', value: g.dietary },
    (g.email || g.phone) && { icon: <MailIcon size={16} />, label: 'Contact', value: <>{g.email && <a href={`mailto:${g.email}`} className="fc-spons-mail">{g.email}</a>}{g.email && g.phone ? ' · ' : ''}{g.phone}</> },
  ].filter(Boolean);

  return (
    <div className="fc-drawer-backdrop" onClick={onClose}>
      <div className="fc-drawer-panel fc-sched-drawer" role="dialog" aria-modal="true" aria-label={g.name} onClick={(e) => e.stopPropagation()}>
        <div className="fc-drawer-header">
          <div className="fc-drawer-title-area">
            <h2 className="fc-drawer-title">{g.name}</h2>
            <div className="fc-drawer-badge-row">
              <span className="fc-gst-role">{g.role}</span>
              <StatusChip tone={STATUS_TONE[g.status]}>{g.status}</StatusChip>
            </div>
          </div>
          <div className="fc-sched-drawer-tools">
            <button type="button" className="fc-sched-tool-btn" onClick={onEdit}><EditIcon size={15} /> Edit</button>
            <button type="button" className="fc-drawer-close-btn" onClick={onClose} aria-label="Close" autoFocus><CloseIcon size={18} /></button>
          </div>
        </div>
        <div className="fc-drawer-body">
          {conflict && (
            <div className="fc-sched-drawer-conflict">
              <div className="fc-sched-drawer-conflict-title"><WarningIcon size={16} /> Needs attention</div>
              <p>{conflictText(g, conflict)}</p>
              <p className="fc-sched-drawer-fix">Move the show to {conflict.kind === 'late' ? clockOf(minutesOf(conflict.arrival.time) + GUEST_BUFFER_MIN) : 'a day after they arrive'} or later, or change the flight. <Link to={`/schedule?show=${conflict.show.id}`} className="fc-sched-drawer-link">Fix on the Schedule</Link></p>
            </div>
          )}
          {show && (
            <p className="fc-sched-drawer-synopsis">
              Here for <Link to={`/schedule?show=${show.id}`} className="fc-sched-drawer-link">{show.title}</Link>, {dayLabel(show.day)} at {show.start}, {venueName(show.venue)}.
            </p>
          )}
          <dl className="fc-sched-facts">
            {facts.map((f) => (
              <div key={f.label} className={`fc-sched-fact ${f.warn ? 'is-warn' : ''}`}>
                <dt>{f.icon} {f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
          {g.notes && <><h3 className="fc-sched-drawer-h">Notes</h3><p className="fc-sched-drawer-synopsis">{g.notes}</p></>}
          <div className="fc-guests-drawer-actions">
            {next && <button type="button" className="fc-btn-primary" onClick={() => onAdvance(next)}>{NEXT_LABEL[next]}</button>}
            {!g.badge && <button type="button" className="fc-sched-quiet-btn" onClick={onBadge}>Issue badge</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

function GuestForm({ mode, initial, onSave, onClose }) {
  const shows = getDemoShows().filter((s) => ['screening', 'shorts', 'panel'].includes(s.type)).sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  const startArrival = initial ? arrivalOf(initial) : null;
  const [d, setD] = useState({
    name: initial?.name || '',
    role: initial?.role || 'Filmmaker',
    showId: initial?.showId || '',
    arrivalDay: startArrival?.day ?? 0,
    arrivalTime: startArrival?.time || '12:00',
    flight: startArrival?.flight || '',
    from: startArrival?.from || '',
    departureDay: initial?.departure?.day ?? 1,
    departureTime: initial?.departure?.time || '12:00',
    hotel: initial?.hotel ?? DEMO_HOTELS[0],
    room: initial?.room || '',
    pickup: initial?.pickup || '',
    status: initial?.status || 'Invited',
    email: initial?.email || '',
    phone: initial?.phone || '',
    dietary: initial?.dietary || '',
    notes: initial?.notes || '',
  });
  const set = (k) => (e) => setD({ ...d, [k]: e.target.value });

  // Live check against the chosen show
  const show = shows.find((s) => s.id === d.showId);
  let warn = null;
  if (show) {
    const day = Number(d.arrivalDay);
    if (day > show.day) warn = `Arrives after “${show.title}” has screened.`;
    else if (day === show.day && minutesOf(d.arrivalTime) + GUEST_BUFFER_MIN > minutesOf(show.start)) warn = `Lands less than ${GUEST_BUFFER_MIN} min before “${show.title}” starts at ${show.start}.`;
  }

  const submit = (e) => {
    e.preventDefault();
    if (!d.name.trim()) return;
    onSave({
      ...(initial || { badge: false }),
      name: d.name.trim(), role: d.role, showId: d.showId || null, status: d.status,
      arrival: { day: Number(d.arrivalDay), time: d.arrivalTime, flight: d.flight.trim() || undefined, from: d.from.trim() || undefined },
      departure: { day: Number(d.departureDay), time: d.departureTime },
      hotel: d.hotel, room: d.room.trim(), pickup: d.pickup || null,
      email: d.email.trim(), phone: d.phone.trim(), dietary: d.dietary.trim(), notes: d.notes.trim(),
    });
  };

  return (
    <div className="fc-modal-overlay" onClick={onClose}>
      <div className="fc-modal-card fc-sched-form" role="dialog" aria-modal="true" aria-label={mode === 'add' ? 'Add guest' : 'Edit guest'} onClick={(e) => e.stopPropagation()}>
        <div className="fc-modal-header">
          <h2>{mode === 'add' ? 'Add guest' : `Edit ${initial.name}`}</h2>
          <button type="button" className="fc-modal-close" onClick={onClose} aria-label="Close"><CloseIcon size={16} /></button>
        </div>
        <form onSubmit={submit}>
          <div className="fc-modal-body">
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-g-name">Name</label>
                <input id="fc-g-name" type="text" required autoFocus value={d.name} onChange={set('name')} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-g-role">Role</label>
                <select id="fc-g-role" value={d.role} onChange={set('role')}>{GUEST_ROLES.map((r) => <option key={r}>{r}</option>)}</select>
              </div>
            </div>
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-g-show">Here for</label>
                <select id="fc-g-show" value={d.showId} onChange={set('showId')}>
                  <option value="">No particular show</option>
                  {shows.map((s) => <option key={s.id} value={s.id}>Day {s.day + 1} {s.start} · {s.title}</option>)}
                </select>
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-g-status">Status</label>
                <select id="fc-g-status" value={d.status} onChange={set('status')}>{GUEST_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
              </div>
            </div>

            <h3 className="fc-sched-form-h">Travel</h3>
            <div className="fc-sched-form-row is-three">
              <div className="fc-form-group">
                <label htmlFor="fc-g-aday">Arrives</label>
                <select id="fc-g-aday" value={d.arrivalDay} onChange={set('arrivalDay')}>{ARRIVAL_DAYS.map((x) => <option key={x} value={x}>{dayLabel(x)}</option>)}</select>
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-g-atime">At</label>
                <input id="fc-g-atime" type="time" value={d.arrivalTime} onChange={set('arrivalTime')} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-g-flight">Flight / train</label>
                <input id="fc-g-flight" type="text" value={d.flight} onChange={set('flight')} placeholder="e.g. AI 302" />
              </div>
            </div>
            {warn && <div className="fc-sched-form-warn" role="status"><div><WarningIcon size={14} /> {warn}</div><small>You can still save; it shows as a conflict here and on the Schedule.</small></div>}
            <div className="fc-sched-form-row is-three">
              <div className="fc-form-group">
                <label htmlFor="fc-g-from">From</label>
                <input id="fc-g-from" type="text" value={d.from} onChange={set('from')} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-g-dday">Leaves</label>
                <select id="fc-g-dday" value={d.departureDay} onChange={set('departureDay')}>{[...ARRIVAL_DAYS, 4, 5].map((x) => <option key={x} value={x}>{dayLabel(x)}</option>)}</select>
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-g-dtime">At</label>
                <input id="fc-g-dtime" type="time" value={d.departureTime} onChange={set('departureTime')} />
              </div>
            </div>

            <h3 className="fc-sched-form-h">Stay and pickup</h3>
            <div className="fc-sched-form-row is-three">
              <div className="fc-form-group">
                <label htmlFor="fc-g-hotel">Hotel</label>
                <select id="fc-g-hotel" value={d.hotel} onChange={set('hotel')}>
                  <option value="">No hotel</option>
                  {DEMO_HOTELS.map((h) => <option key={h}>{h}</option>)}
                </select>
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-g-room">Room</label>
                <input id="fc-g-room" type="text" value={d.room} onChange={set('room')} disabled={!d.hotel} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-g-pickup">Pickup by</label>
                <select id="fc-g-pickup" value={d.pickup} onChange={set('pickup')}>
                  <option value="">Nobody yet</option>
                  {DEMO_TEAM.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </div>
            </div>

            <h3 className="fc-sched-form-h">Contact and notes</h3>
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-g-email">Email</label>
                <input id="fc-g-email" type="email" value={d.email} onChange={set('email')} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-g-phone">Phone</label>
                <input id="fc-g-phone" type="tel" value={d.phone} onChange={set('phone')} />
              </div>
            </div>
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-g-diet">Dietary</label>
                <input id="fc-g-diet" type="text" value={d.dietary} onChange={set('dietary')} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-g-notes">Notes</label>
                <input id="fc-g-notes" type="text" value={d.notes} onChange={set('notes')} />
              </div>
            </div>
          </div>
          <div className="fc-modal-footer fc-sched-form-footer">
            <span className="fc-sched-form-spacer" />
            <button type="button" className="fc-sched-quiet-btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="fc-btn-primary" disabled={!d.name.trim()}>{mode === 'add' ? 'Add guest' : 'Save'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
