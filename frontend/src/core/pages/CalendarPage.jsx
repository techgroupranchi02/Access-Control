/**
 * CalendarPage: Festival Schedule (Tasks › Schedule, /schedule)
 *
 * A timeline per day: one lane per venue, time left to right, each show placed and sized by its start and
 * end. Conflicts (a guest landing after their show starts, or two shows overlapping in a venue) are computed,
 * listed above the timeline and marked on the show. Clicking a show opens its details in a side drawer.
 *
 * Editing (demo): Add show (or click an empty spot in a lane), Edit / Delete from a show's drawer, and
 * "Optimize by AI", which proposes moves you can pick and apply, with Undo. Changes are kept in memory for the
 * session (getDemoShows / saveDemoShows), so the Tasks Board sees them; a reload starts again.
 *
 * Data: core/data/demoSchedule.js (demo programme for presentations, not from the database). "Optimize by AI"
 * runs the rule-based optimizeSchedule() there; no AI service is called.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  WarningIcon, PlaceIcon, ScheduleIcon, PersonIcon, CloseIcon, MovieIcon, CalendarTodayIcon,
  EditIcon, AddIcon, FlashOnIcon, DeleteIcon, CheckCircleIcon, ArrowForwardIcon, UndoIcon, GroupIcon,
} from '../components/common/Icons';
import {
  DEMO_DAYS, DEMO_VENUES, SHOW_TYPES, GUEST_BUFFER_MIN,
  showsForDay, dayRange, findConflicts, minutesOf, clockOf, dateOfDay,
  getDemoShows, saveDemoShows, isOverCapacity, optimizeSchedule,
} from '../data/demoSchedule';
import { getDemoTasks } from '../data/demoTasks';

const PX_PER_MIN = 1.5; // minimum timeline scale (a full day fits a laptop screen); wider screens stretch it
const SNAP_MIN = 15;
const DEFAULT_LENGTH_MIN = 90;
const FLASH_MS = 2400;
const NOTICE_MS = 15000;

const dayDateLabel = (date) => date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const longDateLabel = (date) => date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const sameDate = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const venueById = (id) => DEMO_VENUES.find((v) => v.id === id);

/** Current minutes of the day, refreshed every 30 seconds. */
function useNowMinutes() {
  const read = () => { const d = new Date(); return { date: d, minutes: d.getHours() * 60 + d.getMinutes() }; };
  const [now, setNow] = useState(read);
  useEffect(() => {
    const t = setInterval(() => setNow(read()), 30 * 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function conflictText(c) {
  if (c.kind === 'guest') {
    return `“${c.show.title}” starts ${c.show.start}, but ${c.guest.role.toLowerCase()} ${c.guest.name} lands at ${c.guest.arrives}${c.guest.flight ? ` (${c.guest.flight})` : ''}.`;
  }
  return `“${c.show.title}” and “${c.other.title}” overlap in ${venueById(c.show.venue)?.name}.`;
}

export default function CalendarPage() {
  const [shows, setShowsState] = useState(getDemoShows);
  const setShows = useCallback((next) => { saveDemoShows(next); setShowsState(next); }, []);

  // ?show=<id> (from a Tasks Board card) opens that show's day and details
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedShow = shows.find((s) => s.id === searchParams.get('show'));
  const [selectedDay, setSelectedDay] = useState(linkedShow ? linkedShow.day : 0);
  const [openShowId, setOpenShowId] = useState(linkedShow ? linkedShow.id : null);
  const [form, setForm] = useState(null); // { mode: 'add' | 'edit', show }
  const [aiOpen, setAiOpen] = useState(false);
  const [notice, setNotice] = useState(null); // { text, undo: previous shows }
  const [flashIds, setFlashIds] = useState([]);
  const now = useNowMinutes();

  const closeShow = useCallback(() => {
    setOpenShowId(null);
    if (searchParams.has('show')) setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  // Everything per day, computed from the data
  const days = useMemo(() => DEMO_DAYS.map((d) => {
    const dayShows = showsForDay(shows, d.index);
    return { ...d, date: dateOfDay(d.index), shows: dayShows, range: dayRange(dayShows), conflicts: findConflicts(dayShows, DEMO_VENUES) };
  }), [shows]);

  const day = days[selectedDay];
  const conflictByShow = useMemo(() => {
    const map = {};
    day.conflicts.forEach((c) => c.showIds.forEach((id) => { (map[id] ||= []).push(c); }));
    return map;
  }, [day]);

  const stats = useMemo(() => {
    const count = (types) => day.shows.filter((s) => types.includes(s.type)).length;
    const guests = day.shows.reduce((n, s) => n + (s.guests?.length || 0), 0);
    return [
      { label: 'Shows', value: day.shows.length },
      { label: 'Screenings', value: count(['screening', 'shorts']) },
      { label: 'Panels & ceremonies', value: count(['panel', 'ceremony']) },
      { label: 'Guests arriving', value: guests },
      { label: day.conflicts.length === 1 ? 'Conflict' : 'Conflicts', value: day.conflicts.length, danger: day.conflicts.length > 0 },
    ];
  }, [day]);

  const span = day.range.end - day.range.start;
  const pct = (minutes) => `${((minutes - day.range.start) / span) * 100}%`;
  const hourTicks = [];
  for (let m = day.range.start; m <= day.range.end; m += 60) hourTicks.push(m);

  const showNow = sameDate(now.date, day.date) && now.minutes >= day.range.start && now.minutes <= day.range.end;
  const openShow = openShowId ? shows.find((s) => s.id === openShowId) : null;
  const openShowConflicts = openShow ? findConflicts(showsForDay(shows, openShow.day), DEMO_VENUES).filter((c) => c.showIds.includes(openShow.id)) : [];

  // Escape closes the top layer: form, then the AI panel, then the show drawer
  useEffect(() => {
    if (!form && !aiOpen && !openShow) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (form) setForm(null);
      else if (aiOpen) setAiOpen(false);
      else closeShow();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [form, aiOpen, openShow, closeShow]);

  // Notices and highlights fade on their own
  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!flashIds.length) return undefined;
    const t = setTimeout(() => setFlashIds([]), FLASH_MS);
    return () => clearTimeout(t);
  }, [flashIds]);

  const commit = (next, text, changedIds = []) => {
    setNotice({ text, undo: shows });
    setShows(next);
    setFlashIds(changedIds);
  };

  const openAdd = (venueId = DEMO_VENUES[0].id, startMin = Math.max(day.range.start, 10 * 60)) => {
    const start = Math.min(startMin, 24 * 60 - 30);
    const end = Math.min(start + DEFAULT_LENGTH_MIN, 24 * 60 - 1);
    setForm({ mode: 'add', show: { id: null, day: selectedDay, venue: venueId, start: clockOf(start), end: clockOf(end), type: 'screening', title: '' } });
  };

  // Click an empty spot in a lane: add a show there, snapped to 15 minutes
  const onLaneClick = (e, venueId) => {
    if (e.target.closest('.fc-sched-show')) return;
    const track = e.currentTarget.querySelector('.fc-sched-track');
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    const minutes = Math.round((day.range.start + ratio * span) / SNAP_MIN) * SNAP_MIN;
    openAdd(venueId, minutes);
  };

  const saveShow = (draft) => {
    const exists = shows.some((s) => s.id === draft.id);
    const id = draft.id || `s-${Date.now()}`;
    const saved = { ...draft, id };
    const next = exists ? shows.map((s) => (s.id === id ? saved : s)) : [...shows, saved];
    commit(next, exists ? `Saved “${saved.title}”.` : `Added “${saved.title}” to Day ${saved.day + 1}.`, [id]);
    setSelectedDay(saved.day);
    setForm(null);
    setOpenShowId(null);
  };

  const deleteShow = (show) => {
    commit(shows.filter((s) => s.id !== show.id), `Deleted “${show.title}”.`);
    setForm(null);
    closeShow();
  };

  const applyOptimization = (changes) => {
    const byShow = Object.fromEntries(changes.map((c) => [c.showId, c.to]));
    const next = shows.map((s) => (byShow[s.id] ? { ...s, ...byShow[s.id] } : s));
    commit(next, `Optimized: ${changes.length} change${changes.length === 1 ? '' : 's'} applied.`, changes.map((c) => c.showId));
    setAiOpen(false);
    if (changes.length && !changes.some((c) => c.day === selectedDay)) setSelectedDay(changes[0].day);
  };

  const totalShows = days.reduce((n, d) => n + d.shows.length, 0);

  return (
    <div className="fc-schedule-page">
      {/* Tasks module sub-pages */}
      <div className="fc-sched-subnav">
        <Link to="/tasks" className="fc-sched-subnav-link">Tasks Board</Link>
        <Link to="/schedule" className="fc-sched-subnav-link is-active" aria-current="page">Schedule</Link>
      </div>

      {/* Header */}
      <div className="fc-sched-header">
        <div>
          <h1 className="fc-page-title">Festival Schedule</h1>
          <p className="fc-page-subtitle">
            {days.length} days · {DEMO_VENUES.length} venues · {totalShows} shows
          </p>
        </div>
        <div className="fc-sched-actions">
          <button type="button" className="fc-sched-add-btn" onClick={() => openAdd()}>
            <AddIcon size={16} /> Add show
          </button>
          <button type="button" className="fc-sched-ai-btn" onClick={() => setAiOpen(true)}>
            <FlashOnIcon size={16} /> Optimize by AI
          </button>
        </div>
      </div>

      {/* Days */}
      <div className="fc-sched-days" role="tablist" aria-label="Festival days">
        {days.map((d) => (
          <button
            key={d.index}
            type="button"
            role="tab"
            aria-selected={selectedDay === d.index}
            className={`fc-sched-day ${selectedDay === d.index ? 'is-active' : ''}`}
            onClick={() => { setSelectedDay(d.index); closeShow(); }}
          >
            <span className="fc-sched-day-name">
              Day {d.index + 1} · {d.theme}
              {d.conflicts.length > 0 && <span className="fc-sched-dot" title={`${d.conflicts.length} conflict${d.conflicts.length === 1 ? '' : 's'}`} />}
            </span>
            <span className="fc-sched-day-date">{dayDateLabel(d.date)}</span>
          </button>
        ))}
      </div>

      {/* Day summary */}
      <div className="fc-sched-stats">
        <span className="fc-sched-stats-date"><CalendarTodayIcon size={15} /> {longDateLabel(day.date)}</span>
        {stats.map((s) => (
          <span key={s.label} className={`fc-sched-stat ${s.danger ? 'is-danger' : ''}`}>
            <strong>{s.value}</strong> {s.label}
          </span>
        ))}
      </div>

      {/* Last change, with Undo */}
      {notice && (
        <div className="fc-sched-notice" role="status">
          <CheckCircleIcon size={16} />
          <span>{notice.text}</span>
          <button type="button" className="fc-sched-link" onClick={() => { setShows(notice.undo); setNotice(null); setFlashIds([]); }}>
            <UndoIcon size={13} /> Undo
          </button>
        </div>
      )}

      {/* Conflicts */}
      {day.conflicts.length > 0 && (
        <div className="fc-sched-conflicts" role="alert">
          <WarningIcon size={18} className="fc-sched-conflicts-icon" />
          <div className="fc-sched-conflicts-list">
            {day.conflicts.map((c) => (
              <div key={c.id} className="fc-sched-conflict">
                <span>{conflictText(c)}</span>
                <button type="button" className="fc-sched-link" onClick={() => setOpenShowId(c.show.id)}>View</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Timeline */}
      <div className="fc-sched-timeline">
        <div className="fc-sched-scroll">
          <div className="fc-sched-grid" style={{ '--fc-sched-track-min': `${span * PX_PER_MIN}px` }}>
            {/* Time axis */}
            <div className="fc-sched-corner" />
            <div className="fc-sched-axis"><div className="fc-sched-track">
              {hourTicks.map((m) => (
                <span key={m} className="fc-sched-tick" style={{ left: pct(m) }}>{clockOf(m)}</span>
              ))}
              {showNow && (
                <span className="fc-sched-now-label" style={{ left: pct(now.minutes) }}>Now {clockOf(now.minutes)}</span>
              )}
            </div></div>

            {/* Venue lanes */}
            {DEMO_VENUES.map((venue) => {
              const laneShows = day.shows.filter((s) => s.venue === venue.id);
              return (
                <React.Fragment key={venue.id}>
                  <div className="fc-sched-venue">
                    <span className="fc-sched-venue-name">{venue.name}</span>
                    <span className="fc-sched-venue-meta">{venue.seats} seats · {laneShows.length} show{laneShows.length === 1 ? '' : 's'}</span>
                  </div>
                  <div className="fc-sched-lane" onClick={(e) => onLaneClick(e, venue.id)} title="Click an empty spot to add a show">
                    <div className="fc-sched-track">
                      {hourTicks.map((m) => <span key={m} className="fc-sched-guide" style={{ left: pct(m) }} />)}
                      {showNow && <span className="fc-sched-now" style={{ left: pct(now.minutes) }} />}
                      {laneShows.length === 0 && <span className="fc-sched-lane-empty">Nothing scheduled · click to add</span>}
                      {laneShows.map((show) => {
                        const start = minutesOf(show.start);
                        const end = minutesOf(show.end);
                        const conflicted = Boolean(conflictByShow[show.id]);
                        const sub = show.director || SHOW_TYPES[show.type];
                        return (
                          <button
                            key={show.id}
                            type="button"
                            className={`fc-sched-show type-${show.type} ${conflicted ? 'is-conflict' : ''} ${flashIds.includes(show.id) ? 'is-flash' : ''}`}
                            style={{ left: pct(start), width: `calc(${((end - start) / span) * 100}% - 6px)` }}
                            title={`${show.title}\n${show.start}–${show.end}${sub ? ` · ${sub}` : ''}${conflicted ? '\nConflict: see details' : ''}`}
                            onClick={() => setOpenShowId(show.id)}
                          >
                            <span className="fc-sched-show-time">
                              {conflicted && <WarningIcon size={12} />}
                              {show.start}–{show.end}
                            </span>
                            <span className="fc-sched-show-title">{show.title}</span>
                            {sub && <span className="fc-sched-show-sub">{sub}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Legend */}
        <div className="fc-sched-legend">
          <span><i className="fc-sched-swatch type-screening" /> Screening</span>
          <span><i className="fc-sched-swatch type-shorts" /> Shorts block</span>
          <span><i className="fc-sched-swatch type-ceremony" /> Ceremony</span>
          <span><i className="fc-sched-swatch type-panel" /> Panel / talk</span>
          <span><i className="fc-sched-swatch is-conflict" /> Conflict</span>
          <span className="fc-sched-legend-hint">Click an empty spot in a lane to add a show</span>
        </div>
      </div>

      {openShow && (
        <ShowDrawer
          show={openShow}
          date={dateOfDay(openShow.day)}
          conflicts={openShowConflicts}
          onEdit={() => setForm({ mode: 'edit', show: openShow })}
          onClose={closeShow}
        />
      )}

      {form && (
        <ShowForm
          mode={form.mode}
          initial={form.show}
          shows={shows}
          onSave={saveShow}
          onDelete={deleteShow}
          onClose={() => setForm(null)}
        />
      )}

      {aiOpen && (
        <OptimizePanel
          shows={shows}
          onApply={applyOptimization}
          onClose={() => setAiOpen(false)}
        />
      )}
    </div>
  );
}

function ShowDrawer({ show, date, conflicts, onEdit, onClose }) {
  const venue = venueById(show.venue);
  const over = isOverCapacity(show, DEMO_VENUES);
  const facts = [
    { icon: <CalendarTodayIcon size={16} />, label: 'When', value: `${longDateLabel(date)} · ${show.start}–${show.end}` },
    { icon: <PlaceIcon size={16} />, label: 'Venue', value: `${venue?.name} (${venue?.seats} seats)` },
    show.expected && { icon: <GroupIcon size={16} />, label: 'Expected', value: `${show.expected} people${over ? ` · more than the ${venue?.seats} seats` : ''}`, warn: over },
    show.director && { icon: <PersonIcon size={16} />, label: 'Director', value: show.director },
    show.runtime && { icon: <ScheduleIcon size={16} />, label: 'Runtime', value: `${show.runtime} min` },
    show.category && { icon: <MovieIcon size={16} />, label: 'Category', value: show.category },
  ].filter(Boolean);

  return (
    <div className="fc-drawer-backdrop" onClick={onClose}>
      <div className="fc-drawer-panel fc-sched-drawer" role="dialog" aria-modal="true" aria-label={show.title} onClick={(e) => e.stopPropagation()}>
        <div className="fc-drawer-header">
          <div className="fc-drawer-title-area">
            <h2 className="fc-drawer-title">{show.title}</h2>
            <div className="fc-drawer-badge-row">
              <span className={`fc-sched-type-badge type-${show.type}`}>{SHOW_TYPES[show.type]}</span>
              {conflicts.length > 0 && <span className="fc-sched-type-badge is-conflict"><WarningIcon size={12} /> Conflict</span>}
            </div>
          </div>
          <div className="fc-sched-drawer-tools">
            <button type="button" className="fc-sched-tool-btn" onClick={onEdit}><EditIcon size={15} /> Edit</button>
            <button type="button" className="fc-drawer-close-btn" onClick={onClose} aria-label="Close" autoFocus>
              <CloseIcon size={18} />
            </button>
          </div>
        </div>

        <div className="fc-drawer-body">
          {conflicts.map((c) => (
            <div key={c.id} className="fc-sched-drawer-conflict">
              <div className="fc-sched-drawer-conflict-title"><WarningIcon size={16} /> Needs attention</div>
              <p>{conflictText(c)}</p>
              {c.kind === 'guest' && (
                <p className="fc-sched-drawer-fix">
                  {c.suggestion
                    ? <>Suggested: move to <strong>{c.suggestion.venue.name}</strong> at <strong>{c.suggestion.start}–{c.suggestion.end}</strong> (the first free slot {GUEST_BUFFER_MIN} min after landing), or to another day.</>
                    : <>No free slot is left today after {clockOf(minutesOf(c.guest.arrives) + GUEST_BUFFER_MIN)}. Move it to another day.</>}
                </p>
              )}
            </div>
          ))}

          {show.synopsis && <p className="fc-sched-drawer-synopsis">{show.synopsis}</p>}

          <dl className="fc-sched-facts">
            {facts.map((f) => (
              <div key={f.label} className={`fc-sched-fact ${f.warn ? 'is-warn' : ''}`}>
                <dt>{f.icon} {f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>

          <ShowTasks showId={show.id} />

          {show.guests?.length > 0 && (
            <>
              <h3 className="fc-sched-drawer-h">Guests</h3>
              <ul className="fc-sched-guests">
                {show.guests.map((g) => {
                  const late = minutesOf(g.arrives) + GUEST_BUFFER_MIN > minutesOf(show.start);
                  return (
                    <li key={g.name} className={late ? 'is-late' : ''}>
                      <span className="fc-sched-guest-name">{g.name}<small>{g.role}</small></span>
                      <span className="fc-sched-guest-arrival">
                        Lands {g.arrives}{g.flight ? ` · ${g.flight}` : ''}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** The show's tasks from the Tasks Board (demo board, current session state). */
function ShowTasks({ showId }) {
  const tasks = getDemoTasks().filter((t) => t.showId === showId);
  if (!tasks.length) return null;
  return (
    <>
      <h3 className="fc-sched-drawer-h">Tasks</h3>
      <ul className="fc-sched-tasks">
        {tasks.map((t) => (
          <li key={t.id}>
            <span className={`fc-sched-task-status status-${t.status.replace(/\s+/g, '-').toLowerCase()}`}>{t.status}</span>
            <span className="fc-sched-task-title">{t.title}</span>
          </li>
        ))}
      </ul>
      <Link to="/tasks" className="fc-sched-drawer-link">Open the Tasks Board</Link>
    </>
  );
}

/** Add or edit a show. Warns about clashes as you type; saving is still allowed (the conflict then shows on the page). */
function ShowForm({ mode, initial, shows, onSave, onDelete, onClose }) {
  const firstGuest = initial.guests?.[0] || {};
  const [draft, setDraft] = useState({
    title: initial.title || '',
    type: initial.type || 'screening',
    day: initial.day ?? 0,
    venue: initial.venue || DEMO_VENUES[0].id,
    start: initial.start || '10:00',
    end: initial.end || '11:30',
    director: initial.director || '',
    category: initial.category || '',
    expected: initial.expected || '',
    synopsis: initial.synopsis || '',
    guestName: firstGuest.name || '',
    guestRole: firstGuest.role || 'Director',
    guestArrives: firstGuest.arrives || '',
    guestFlight: firstGuest.flight || '',
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const titleRef = useRef(null);
  useEffect(() => { titleRef.current?.focus(); }, []);
  const set = (key) => (e) => setDraft({ ...draft, [key]: e.target.value });

  const length = minutesOf(draft.end) - minutesOf(draft.start);
  const timeError = length <= 0 ? 'The end time must be after the start time.' : null;

  const toShow = () => {
    const guests = [...(initial.guests || [])];
    if (draft.guestName.trim()) {
      // No landing time given: assume two hours before the show
      const arrives = draft.guestArrives || clockOf(Math.max(minutesOf(draft.start) - 2 * 60, 0));
      guests[0] = { name: draft.guestName.trim(), role: draft.guestRole.trim() || 'Guest', arrives, flight: draft.guestFlight.trim() || undefined };
    } else if (guests.length) {
      guests.shift();
    }
    return {
      ...initial,
      title: draft.title.trim(),
      type: draft.type,
      day: Number(draft.day),
      venue: draft.venue,
      start: draft.start,
      end: draft.end,
      director: draft.director.trim() || undefined,
      category: draft.category.trim() || undefined,
      expected: Number(draft.expected) > 0 ? Number(draft.expected) : undefined,
      synopsis: draft.synopsis.trim() || undefined,
      runtime: ['screening', 'shorts'].includes(draft.type) ? (initial.runtime && initial.start === draft.start && initial.end === draft.end ? initial.runtime : Math.max(length - 10, 1)) : undefined,
      guests: guests.length ? guests : undefined,
    };
  };

  // Live check against the rest of that day
  const warnings = useMemo(() => {
    if (timeError || !draft.title.trim()) return [];
    const candidate = { ...toShow(), id: initial.id || '__draft__' };
    const dayShows = showsForDay([...shows.filter((s) => s.id !== candidate.id), candidate], candidate.day);
    const list = findConflicts(dayShows, DEMO_VENUES).filter((c) => c.showIds.includes(candidate.id)).map((c) => (
      c.kind === 'guest'
        ? `${c.guest.name} lands at ${c.guest.arrives}, less than ${GUEST_BUFFER_MIN} min before the start.`
        : `Overlaps “${c.show.id === candidate.id ? c.other.title : c.show.title}” in ${venueById(candidate.venue)?.name}.`
    ));
    if (isOverCapacity(candidate, DEMO_VENUES)) list.push(`${candidate.expected} people expected, but ${venueById(candidate.venue)?.name} seats ${venueById(candidate.venue)?.seats}.`);
    return list;
  }, [draft, shows]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e) => {
    e.preventDefault();
    if (timeError || !draft.title.trim()) return;
    onSave(toShow());
  };

  return (
    <div className="fc-modal-overlay" onClick={onClose}>
      <div className="fc-modal-card fc-sched-form" role="dialog" aria-modal="true" aria-label={mode === 'add' ? 'Add show' : 'Edit show'} onClick={(e) => e.stopPropagation()}>
        <div className="fc-modal-header">
          <h2>{mode === 'add' ? 'Add show' : 'Edit show'}</h2>
          <button type="button" className="fc-modal-close" onClick={onClose} aria-label="Close"><CloseIcon size={16} /></button>
        </div>
        <form onSubmit={submit}>
          <div className="fc-modal-body">
            <div className="fc-form-group">
              <label htmlFor="fc-show-title">Title</label>
              <input id="fc-show-title" ref={titleRef} type="text" required placeholder="e.g. Midnight Rickshaw + Q&A" value={draft.title} onChange={set('title')} />
            </div>
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-show-type">Type</label>
                <select id="fc-show-type" value={draft.type} onChange={set('type')}>
                  {Object.entries(SHOW_TYPES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-show-day">Day</label>
                <select id="fc-show-day" value={draft.day} onChange={set('day')}>
                  {DEMO_DAYS.map((d) => <option key={d.index} value={d.index}>Day {d.index + 1} · {d.theme} ({dayDateLabel(dateOfDay(d.index))})</option>)}
                </select>
              </div>
            </div>
            <div className="fc-sched-form-row is-three">
              <div className="fc-form-group">
                <label htmlFor="fc-show-venue">Venue</label>
                <select id="fc-show-venue" value={draft.venue} onChange={set('venue')}>
                  {DEMO_VENUES.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.seats})</option>)}
                </select>
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-show-start">Starts</label>
                <input id="fc-show-start" type="time" step={SNAP_MIN * 60} required value={draft.start} onChange={set('start')} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-show-end">Ends</label>
                <input id="fc-show-end" type="time" step={SNAP_MIN * 60} required value={draft.end} onChange={set('end')} />
              </div>
            </div>
            {timeError
              ? <p className="fc-sched-form-error">{timeError}</p>
              : <p className="fc-sched-form-hint">{length} min</p>}
            {warnings.length > 0 && (
              <div className="fc-sched-form-warn" role="status">
                {warnings.map((w) => <div key={w}><WarningIcon size={14} /> {w}</div>)}
                <small>You can still save. It will show as a conflict, and Optimize by AI can fix it.</small>
              </div>
            )}
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-show-director">Director / host</label>
                <input id="fc-show-director" type="text" value={draft.director} onChange={set('director')} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-show-expected">Expected audience</label>
                <input id="fc-show-expected" type="number" min="0" placeholder="Optional" value={draft.expected} onChange={set('expected')} />
              </div>
            </div>
            <div className="fc-form-group">
              <label htmlFor="fc-show-synopsis">Synopsis</label>
              <input id="fc-show-synopsis" type="text" placeholder="One line about the show" value={draft.synopsis} onChange={set('synopsis')} />
            </div>

            <h3 className="fc-sched-form-h">Guest (optional)</h3>
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-show-guest">Name</label>
                <input id="fc-show-guest" type="text" value={draft.guestName} onChange={set('guestName')} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-show-guest-role">Role</label>
                <input id="fc-show-guest-role" type="text" value={draft.guestRole} onChange={set('guestRole')} />
              </div>
            </div>
            <div className="fc-sched-form-row">
              <div className="fc-form-group">
                <label htmlFor="fc-show-guest-arrives">Lands at</label>
                <input id="fc-show-guest-arrives" type="time" value={draft.guestArrives} onChange={set('guestArrives')} />
              </div>
              <div className="fc-form-group">
                <label htmlFor="fc-show-guest-flight">Flight</label>
                <input id="fc-show-guest-flight" type="text" placeholder="e.g. AI 302" value={draft.guestFlight} onChange={set('guestFlight')} />
              </div>
            </div>

          </div>
          <div className="fc-modal-footer fc-sched-form-footer">
            {mode === 'edit' && (
              confirmDelete
                ? <span className="fc-sched-form-confirm">Delete this show? <button type="button" className="fc-sched-danger-btn" onClick={() => onDelete(initial)}>Delete</button> <button type="button" className="fc-sched-link" onClick={() => setConfirmDelete(false)}>Keep</button></span>
                : <button type="button" className="fc-sched-tool-btn is-danger" onClick={() => setConfirmDelete(true)}><DeleteIcon size={15} /> Delete</button>
            )}
            <span className="fc-sched-form-spacer" />
            <button type="button" className="fc-sched-quiet-btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="fc-btn-primary" disabled={Boolean(timeError) || !draft.title.trim()}>{mode === 'add' ? 'Add show' : 'Save'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

const AI_STEPS = [
  (n) => `Reading ${n.shows} shows across ${n.days} days and ${n.venues} venues`,
  () => 'Checking guest arrivals against show times',
  () => 'Looking for venue overlaps',
  () => 'Matching expected audiences to seats',
];
const AI_STEP_MS = 550;
const KIND_LABEL = { guest: 'Guest arrival', overlap: 'Venue overlap', capacity: 'Audience size' };

/** "Optimize by AI": a short analysis animation, then the proposed changes to pick and apply. */
function OptimizePanel({ shows, onApply, onClose }) {
  const result = useMemo(() => optimizeSchedule(shows, DEMO_DAYS, DEMO_VENUES), [shows]);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState(() => new Set(result.changes.map((c) => c.id)));
  const done = step >= AI_STEPS.length;
  const counts = { shows: shows.length, days: DEMO_DAYS.length, venues: DEMO_VENUES.length };

  useEffect(() => {
    if (done) return undefined;
    const t = setTimeout(() => setStep((s) => s + 1), AI_STEP_MS);
    return () => clearTimeout(t);
  }, [step, done]);

  const chosen = result.changes.filter((c) => picked.has(c.id));
  const toggle = (id) => setPicked((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const kinds = result.changes.reduce((acc, c) => ({ ...acc, [c.kind]: (acc[c.kind] || 0) + 1 }), {});
  const summary = [
    kinds.guest && `${kinds.guest} guest conflict${kinds.guest === 1 ? '' : 's'}`,
    kinds.overlap && `${kinds.overlap} venue overlap${kinds.overlap === 1 ? '' : 's'}`,
    kinds.capacity && `${kinds.capacity} show${kinds.capacity === 1 ? '' : 's'} over capacity`,
  ].filter(Boolean).join(', ');

  return (
    <div className="fc-drawer-backdrop" onClick={onClose}>
      <div className="fc-drawer-panel fc-sched-drawer fc-sched-ai" role="dialog" aria-modal="true" aria-label="Optimize by AI" onClick={(e) => e.stopPropagation()}>
        <div className="fc-drawer-header">
          <div className="fc-drawer-title-area">
            <h2 className="fc-drawer-title fc-sched-ai-title"><FlashOnIcon size={18} /> Optimize by AI</h2>
            <p className="fc-sched-ai-sub">Reviews the whole programme and proposes moves. Nothing changes until you apply.</p>
          </div>
          <button type="button" className="fc-drawer-close-btn" onClick={onClose} aria-label="Close"><CloseIcon size={18} /></button>
        </div>

        <div className="fc-drawer-body">
          <ol className="fc-sched-ai-steps">
            {AI_STEPS.map((label, i) => (
              <li key={i} className={i < step ? 'is-done' : i === step ? 'is-active' : ''}>
                {i < step ? <CheckCircleIcon size={15} /> : <span className="fc-sched-ai-spinner" aria-hidden="true" />}
                {label(counts)}
              </li>
            ))}
          </ol>

          {done && (
            result.changes.length === 0 ? (
              <div className="fc-sched-ai-empty">
                <CheckCircleIcon size={20} />
                <div>
                  <strong>The programme is in good shape.</strong>
                  <p>No guest conflicts, no overlaps, and every show fits its venue.</p>
                </div>
              </div>
            ) : (
              <>
                <h3 className="fc-sched-ai-found">{result.changes.length} improvement{result.changes.length === 1 ? '' : 's'} found</h3>
                <p className="fc-sched-ai-summary">Fixes {summary}. Untick any you don’t want.</p>
                <ul className="fc-sched-ai-changes">
                  {result.changes.map((c) => {
                    const from = venueById(c.from.venue);
                    const to = venueById(c.to.venue);
                    return (
                      <li key={c.id}>
                        <label className="fc-sched-ai-change">
                          <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
                          <span className="fc-sched-ai-change-body">
                            <span className="fc-sched-ai-change-head">
                              <span className={`fc-sched-ai-kind kind-${c.kind}`}>{KIND_LABEL[c.kind]}</span>
                              <span className="fc-sched-ai-day">Day {c.day + 1} · {dayDateLabel(dateOfDay(c.day))}</span>
                            </span>
                            <strong>{c.title}</strong>
                            <span className="fc-sched-ai-move">
                              <span className="is-from">{from?.name} {c.from.start}–{c.from.end}</span>
                              <ArrowForwardIcon size={13} />
                              <span className="is-to">{to?.name} {c.to.start}–{c.to.end}</span>
                            </span>
                            <span className="fc-sched-ai-reason">{c.reason}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </>
            )
          )}
        </div>

        {done && result.changes.length > 0 && (
          <div className="fc-sched-ai-footer">
            <button type="button" className="fc-sched-quiet-btn" onClick={onClose}>Not now</button>
            <button type="button" className="fc-sched-ai-btn" disabled={!chosen.length} onClick={() => onApply(chosen)}>
              <CheckCircleIcon size={16} /> Apply {chosen.length} change{chosen.length === 1 ? '' : 's'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
