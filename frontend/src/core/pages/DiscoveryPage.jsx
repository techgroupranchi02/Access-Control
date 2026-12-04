/**
 * DiscoveryPage: Discovery (/discovery)
 *
 * Two parts (kept in ?section=):
 *   Films: curated titles for non-competition special screenings. Search, category filter, save to a shortlist,
 *          request a screening (with cancel).
 *   Jury:  industry professionals to invite. Slots filled vs open, type filter, available only, search, invite /
 *          withdraw / record that they accepted, a profile drawer, and "invite someone not on Freecomers".
 *
 * Data: core/data/demoDiscovery.js (demo data for presentations; films, festivals and awards are fictional;
 * changes stay in memory and nothing is sent).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  SearchIcon, StarIcon, StarBorderIcon, TrophyIcon, CheckCircleIcon, CloseIcon, InfoIcon, MailIcon, AddIcon, PlaceIcon,
} from '../components/common/Icons';
import { FILM_CATEGORIES, JURY_TYPES, JURY_SLOTS, getDiscovery, saveDiscovery, initialsOfName } from '../data/demoDiscovery';

const SECTIONS = ['films', 'jury'];

export default function DiscoveryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const section = SECTIONS.includes(searchParams.get('section')) ? searchParams.get('section') : 'films';
  const [data, setDataState] = useState(getDiscovery);
  const [notice, setNotice] = useState(null);
  const setData = (patch) => { const next = { ...data, ...patch }; saveDiscovery(next); setDataState(next); };

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const confirmed = data.jury.filter((j) => j.status === 'Confirmed').length;
  const open = Math.max(JURY_SLOTS - confirmed, 0);

  return (
    <div className="fc-disc-page">
      <div className="fc-page-header">
        <div>
          <h1 className="fc-page-title">Discovery</h1>
          <p className="fc-page-subtitle">Curated films for special screenings and jury professionals for your festival.</p>
        </div>
      </div>

      <div className="fc-disc-sections" role="tablist" aria-label="Discover">
        {[
          { id: 'films', title: 'Films', text: 'Acclaimed titles from other festivals for non-competition special screenings.', meta: `${data.films.length} curated titles · ${data.films.filter((f) => f.saved).length} on your shortlist` },
          { id: 'jury', title: 'Jury', text: 'Industry professionals available to jury your festival.', meta: `${data.jury.length} professionals · ${open} of ${JURY_SLOTS} slots open` },
        ].map((s) => (
          <button key={s.id} type="button" role="tab" aria-selected={section === s.id} className={`fc-disc-section ${section === s.id ? 'is-active' : ''}`} onClick={() => { setSearchParams(s.id === 'films' ? {} : { section: s.id }, { replace: true }); setNotice(null); }}>
            <span className="fc-disc-section-kicker">Discover</span>
            <span className="fc-disc-section-title">{s.title}</span>
            <span className="fc-disc-section-text">{s.text}</span>
            <span className="fc-disc-section-meta">{s.meta}</span>
          </button>
        ))}
      </div>

      {notice && <div className="fc-sched-notice" role="status"><CheckCircleIcon size={16} /><span>{notice}</span></div>}

      {section === 'films'
        ? <FilmsSection films={data.films} onChange={(films) => setData({ films })} notify={setNotice} />
        : <JurySection jury={data.jury} onChange={(jury) => setData({ jury })} notify={setNotice} confirmed={confirmed} open={open} />}
    </div>
  );
}

/* ── Films ─────────────────────────────────────────────── */

function FilmsSection({ films, onChange, notify }) {
  const [view, setView] = useState('all');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const saved = films.filter((f) => f.saved);
  const requested = films.filter((f) => f.request);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return films.filter((f) => {
      if (view === 'shortlist' && !f.saved) return false;
      if (view === 'requested' && !f.request) return false;
      if (category !== 'all' && f.category !== category) return false;
      return !q || `${f.title} ${f.director} ${f.language} ${f.country} ${f.awards.join(' ')}`.toLowerCase().includes(q);
    });
  }, [films, view, category, search]);

  const patch = (id, p) => onChange(films.map((f) => (f.id === id ? { ...f, ...p } : f)));

  return (
    <>
      <div className="fc-board-filters">
        <div className="fc-board-tabs" role="group" aria-label="Films">
          {[['all', 'All films', films.length], ['shortlist', 'My shortlist', saved.length], ['requested', 'Requested', requested.length]].map(([id, label, n]) => (
            <button key={id} type="button" className={`fc-board-tab ${view === id ? 'is-active' : ''}`} onClick={() => setView(id)} aria-pressed={view === id}>{label} <span>{n}</span></button>
          ))}
        </div>
        <label className="fc-board-search">
          <SearchIcon size={16} />
          <input type="search" placeholder="Search title, director, language, award" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search films" />
        </label>
      </div>

      <div className="fc-comms-chips fc-disc-cats" role="radiogroup" aria-label="Category">
        {['all', ...FILM_CATEGORIES].map((c) => (
          <button key={c} type="button" role="radio" aria-checked={category === c} className={`fc-comms-chip ${category === c ? 'is-active' : ''}`} onClick={() => setCategory(c)}>
            {c === 'all' ? 'All' : c} <span>{c === 'all' ? films.length : films.filter((f) => f.category === c).length}</span>
          </button>
        ))}
      </div>

      <p className="fc-disc-note"><InfoIcon size={15} /> Curated by the Freecomers team: films that screened at other festivals and are open to non-competition programming. Save them to your shortlist, then request a screening.</p>

      {visible.length === 0 ? (
        <p className="fc-comms-empty">{view === 'shortlist' ? 'Your shortlist is empty. Save films with the star.' : view === 'requested' ? 'No screening requests yet.' : 'No films match.'}</p>
      ) : (
        <ul className="fc-disc-films">
          {visible.map((f) => (
            <li key={f.id} className="fc-disc-film">
              <span className={`fc-disc-poster cat-${f.category.split(' ')[0].toLowerCase()}`} aria-hidden="true">
                <span>{initialsOfName(f.title.replace(/^The\s+/i, ''))}</span>
                <small>{f.runtime}′</small>
              </span>
              <div className="fc-disc-film-main">
                <strong className="fc-disc-film-title">{f.title}</strong>
                <span className="fc-disc-film-by">Dir. <b>{f.director}</b>{f.school ? ` · ${f.school}` : ''}</span>
                <span className="fc-disc-film-meta">{[f.category, f.language, `${f.runtime} min`, f.year, f.country].join(' · ')}</span>
                <ul className="fc-disc-awards">
                  {f.awards.map((a) => <li key={a}><TrophyIcon size={13} /> {a}</li>)}
                </ul>
                <p className="fc-disc-logline">{f.logline}</p>
                {f.request && (
                  <span className="fc-disc-request"><MailIcon size={13} /> Screening requested · waiting for the rights holder · <button type="button" className="fc-sched-link" onClick={() => { patch(f.id, { request: null }); notify(`Request for “${f.title}” cancelled.`); }}>Cancel request</button></span>
                )}
              </div>
              <div className="fc-disc-film-actions">
                <button type="button" className={`fc-disc-save ${f.saved ? 'is-saved' : ''}`} aria-pressed={f.saved} onClick={() => { patch(f.id, { saved: !f.saved }); notify(f.saved ? `Removed “${f.title}” from your shortlist.` : `Saved “${f.title}” to your shortlist.`); }}>
                  {f.saved ? <StarIcon size={15} /> : <StarBorderIcon size={15} />} {f.saved ? 'Saved' : 'Save'}
                </button>
                {!f.request && (
                  <button type="button" className="fc-sched-quiet-btn" onClick={() => { patch(f.id, { request: true, saved: true }); notify(`Screening request for “${f.title}” sent to the rights holder.`); }}>Request screening</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/* ── Jury ──────────────────────────────────────────────── */

function JurySection({ jury, onChange, notify, confirmed, open }) {
  const [type, setType] = useState('all');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [viewId, setViewId] = useState(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const invited = jury.filter((j) => j.status === 'Invited').length;
  const filledPct = Math.min(Math.round((confirmed / JURY_SLOTS) * 100), 100);

  useEffect(() => {
    if (!viewId && !inviteOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { setViewId(null); setInviteOpen(false); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewId, inviteOpen]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jury.filter((j) => {
      if (type !== 'all' && j.type !== type) return false;
      if (availableOnly && !j.available) return false;
      return !q || `${j.name} ${j.role} ${j.city} ${j.expertise.join(' ')} ${j.type}`.toLowerCase().includes(q);
    });
  }, [jury, type, availableOnly, search]);

  const setStatus = (j, status) => {
    if (status === 'Confirmed' && confirmed >= JURY_SLOTS) { notify(`All ${JURY_SLOTS} jury slots are filled. Remove someone first.`); return; }
    onChange(jury.map((x) => (x.id === j.id ? { ...x, status: status === 'Removed' ? 'Available' : status } : x)));
    notify({
      Removed: `${j.name} removed from the jury. ${open + 1} of ${JURY_SLOTS} slots open.`,
      Invited: `Invitation sent to ${j.name}.`,
      Confirmed: `${j.name} accepted. ${Math.max(open - 1, 0)} of ${JURY_SLOTS} slots open.`,
      Available: `Invitation to ${j.name} withdrawn.`,
    }[status]);
  };

  const viewing = jury.find((j) => j.id === viewId);

  return (
    <>
      <div className="fc-board-summary fc-disc-jury-summary">
        <div className="fc-board-progress" aria-label={`${confirmed} of ${JURY_SLOTS} jury slots filled`}>
          <div className="fc-board-progress-bar"><span style={{ width: `${filledPct}%` }} /></div>
          <span className="fc-board-progress-text"><strong>{confirmed} of {JURY_SLOTS}</strong> jury slots filled</span>
        </div>
        <div className="fc-board-stats">
          <span><strong>{confirmed}</strong> confirmed</span>
          <span className={invited ? 'is-warning' : ''}><strong>{invited}</strong> awaiting a reply</span>
          <span className={open ? 'is-danger' : ''}><strong>{open}</strong> slot{open === 1 ? '' : 's'} open</span>
        </div>
      </div>

      <div className="fc-board-filters">
        <div className="fc-board-tabs" role="group" aria-label="Type">
          {['all', ...JURY_TYPES].map((t) => (
            <button key={t} type="button" className={`fc-board-tab ${type === t ? 'is-active' : ''}`} onClick={() => setType(t)} aria-pressed={type === t}>
              {t === 'all' ? 'All' : t} <span>{t === 'all' ? jury.length : jury.filter((j) => j.type === t).length}</span>
            </button>
          ))}
        </div>
        <div className="fc-disc-jury-tools">
          <label className="fc-comms-toggle fc-disc-avail">
            <span>Available only</span>
            <input type="checkbox" role="switch" checked={availableOnly} onChange={(e) => setAvailableOnly(e.target.checked)} />
          </label>
          <label className="fc-board-search">
            <SearchIcon size={16} />
            <input type="search" placeholder="Name, role, city, expertise" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search jury" />
          </label>
        </div>
      </div>

      {visible.length === 0 ? <p className="fc-comms-empty">Nobody matches.</p> : (
        <ul className="fc-disc-jury">
          {visible.map((j) => (
            <li key={j.id} className={`fc-disc-person status-${j.status.toLowerCase()} ${j.available ? '' : 'is-unavailable'}`}>
              <div className="fc-disc-person-head">
                <span className="fc-disc-avatar">{initialsOfName(j.name)}</span>
                <span className="fc-disc-person-name">
                  <strong>{j.name}{j.verified !== false && !j.notOnPlatform && <CheckCircleIcon size={13} />}</strong>
                  <small>{j.role} · {j.city}</small>
                </span>
                <span className={`fc-disc-type type-${j.type.toLowerCase()}`}><i />{j.type}</span>
              </div>
              <span className="fc-disc-person-line">{j.expertise.join(' · ')}</span>
              {j.pastJuries?.length > 0 && (
                <span className="fc-disc-person-line is-muted">Past jury: {j.pastJuries.slice(0, 2).join(' · ')}{j.pastJuries.length > 2 ? ` +${j.pastJuries.length - 2}` : ''}</span>
              )}
              <span className="fc-disc-person-foot">
                {j.rating ? <span className="fc-disc-rating"><StarIcon size={13} /> {j.rating} <small>({j.reviews})</small></span> : <span className="fc-disc-rating is-new">Not on Freecomers yet</span>}
                <span className={`fc-disc-avail-label ${j.available ? 'is-yes' : 'is-no'}`}>{j.available ? 'Available' : 'Unavailable'}</span>
              </span>
              {!j.available && j.unavailableReason && <span className="fc-disc-unavail">{j.unavailableReason}</span>}
              <span className="fc-disc-person-actions">
                {j.status === 'Confirmed' && (
                  <>
                    <span className="fc-disc-state is-confirmed"><CheckCircleIcon size={14} /> Confirmed</span>
                    <button type="button" className="fc-sched-link" onClick={() => setStatus(j, 'Removed')}>Remove</button>
                  </>
                )}
                {j.status === 'Invited' && (
                  <>
                    <span className="fc-disc-state is-invited">Invited · awaiting reply</span>
                    <button type="button" className="fc-sched-link" onClick={() => setStatus(j, 'Confirmed')}>Mark accepted</button>
                    <button type="button" className="fc-sched-link" onClick={() => setStatus(j, 'Available')}>Withdraw</button>
                  </>
                )}
                {j.status === 'Available' && (
                  <button type="button" className="fc-btn-primary fc-disc-invite" disabled={!j.available} onClick={() => setStatus(j, 'Invited')}>
                    Invite
                  </button>
                )}
                <button type="button" className="fc-sched-link fc-disc-view" onClick={() => setViewId(j.id)}>View</button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="fc-disc-cta">
        <div>
          <strong>Can’t find who you’re looking for?</strong>
          <p>Invite someone who isn’t on Freecomers yet. They get an email to join and are added to your jury when they accept.</p>
        </div>
        <button type="button" className="fc-sched-quiet-btn" onClick={() => setInviteOpen(true)}><AddIcon size={14} /> Invite someone</button>
      </div>

      {viewing && <PersonDrawer person={viewing} onClose={() => setViewId(null)} onInvite={() => setStatus(viewing, 'Invited')} />}
      {inviteOpen && (
        <InviteForm
          onClose={() => setInviteOpen(false)}
          onInvite={(p) => {
            onChange([...jury, { id: `j-${jury.length + 1}-${p.name.replace(/\W+/g, '').slice(0, 6)}`, ...p, expertise: [], pastJuries: [], rating: null, reviews: 0, available: true, status: 'Invited', notOnPlatform: true, bio: 'Invited by email; not on Freecomers yet.' }]);
            notify(`Invitation emailed to ${p.email}.`);
            setInviteOpen(false);
          }}
        />
      )}
    </>
  );
}

function PersonDrawer({ person: j, onClose, onInvite }) {
  return (
    <div className="fc-drawer-backdrop" onClick={onClose}>
      <div className="fc-drawer-panel fc-sched-drawer" role="dialog" aria-modal="true" aria-label={j.name} onClick={(e) => e.stopPropagation()}>
        <div className="fc-drawer-header">
          <div className="fc-drawer-title-area">
            <h2 className="fc-drawer-title">{j.name}</h2>
            <div className="fc-drawer-badge-row">
              <span className={`fc-disc-type type-${j.type.toLowerCase()}`}><i />{j.type}</span>
              <span className="fc-sched-ai-sub">{j.status === 'Available' ? (j.available ? 'Not invited yet' : 'Unavailable') : j.status}</span>
            </div>
          </div>
          <button type="button" className="fc-drawer-close-btn" onClick={onClose} aria-label="Close" autoFocus><CloseIcon size={18} /></button>
        </div>
        <div className="fc-drawer-body">
          <p className="fc-sched-drawer-synopsis">{j.bio}</p>
          <dl className="fc-sched-facts">
            <div className="fc-sched-fact"><dt>Role</dt><dd>{j.role}</dd></div>
            <div className="fc-sched-fact"><dt><PlaceIcon size={14} /> Based in</dt><dd>{j.city}</dd></div>
            {j.email && <div className="fc-sched-fact"><dt><MailIcon size={14} /> Email</dt><dd>{j.email}</dd></div>}
            {j.rating && <div className="fc-sched-fact"><dt><StarIcon size={14} /> Rating</dt><dd>{j.rating} from {j.reviews} festivals</dd></div>}
            {!j.available && <div className="fc-sched-fact is-warn"><dt>Availability</dt><dd>{j.unavailableReason || 'Unavailable'}</dd></div>}
          </dl>
          {j.expertise.length > 0 && <><h3 className="fc-sched-drawer-h">Expertise</h3><p className="fc-sched-drawer-synopsis">{j.expertise.join(' · ')}</p></>}
          {j.pastJuries.length > 0 && (
            <>
              <h3 className="fc-sched-drawer-h">Past juries</h3>
              <ul className="fc-sched-guests">{j.pastJuries.map((p) => <li key={p}><span className="fc-sched-guest-name">{p}</span></li>)}</ul>
            </>
          )}
          {j.status === 'Available' && j.available && (
            <div className="fc-guests-drawer-actions"><button type="button" className="fc-btn-primary" onClick={onInvite}>Invite</button></div>
          )}
        </div>
      </div>
    </div>
  );
}

function InviteForm({ onClose, onInvite }) {
  const [d, setD] = useState({ name: '', email: '', role: '', type: JURY_TYPES[0], city: '' });
  const set = (k) => (e) => setD({ ...d, [k]: e.target.value });
  const valid = d.name.trim() && /\S+@\S+\.\S+/.test(d.email);
  return (
    <div className="fc-modal-overlay" onClick={onClose}>
      <div className="fc-modal-card fc-sched-form" role="dialog" aria-modal="true" aria-label="Invite someone" onClick={(e) => e.stopPropagation()}>
        <div className="fc-modal-header">
          <h2>Invite someone to the jury</h2>
          <button type="button" className="fc-modal-close" onClick={onClose} aria-label="Close"><CloseIcon size={16} /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); if (valid) onInvite({ name: d.name.trim(), email: d.email.trim(), role: d.role.trim() || d.type, type: d.type, city: d.city.trim() || '—' }); }}>
          <div className="fc-modal-body">
            <div className="fc-sched-form-row">
              <div className="fc-form-group"><label htmlFor="fc-inv-name">Name</label><input id="fc-inv-name" type="text" required autoFocus value={d.name} onChange={set('name')} /></div>
              <div className="fc-form-group"><label htmlFor="fc-inv-email">Email</label><input id="fc-inv-email" type="email" required value={d.email} onChange={set('email')} /></div>
            </div>
            <div className="fc-sched-form-row is-three">
              <div className="fc-form-group"><label htmlFor="fc-inv-type">Type</label><select id="fc-inv-type" value={d.type} onChange={set('type')}>{JURY_TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>
              <div className="fc-form-group"><label htmlFor="fc-inv-role">Role</label><input id="fc-inv-role" type="text" value={d.role} onChange={set('role')} placeholder="e.g. Cinematographer" /></div>
              <div className="fc-form-group"><label htmlFor="fc-inv-city">City</label><input id="fc-inv-city" type="text" value={d.city} onChange={set('city')} /></div>
            </div>
            <p className="fc-sched-form-hint">They get an email to join Freecomers and are added to your jury when they accept.</p>
          </div>
          <div className="fc-modal-footer fc-sched-form-footer">
            <span className="fc-sched-form-spacer" />
            <button type="button" className="fc-sched-quiet-btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="fc-btn-primary" disabled={!valid}>Send invitation</button>
          </div>
        </form>
      </div>
    </div>
  );
}
