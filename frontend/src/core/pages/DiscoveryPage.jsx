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
  StarIcon, StarBorderIcon, TrophyIcon, CheckCircleIcon, CloseIcon, MailIcon, AddIcon, PlaceIcon, VisibilityIcon, UndoIcon,
} from '../components/common/Icons';
import { PageHeader, Tabs, StatRow, StatusChip, RowActions } from '../components/common/PageParts';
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

  const [search, setSearch] = useState('');
  const confirmed = data.jury.filter((j) => j.status === 'Confirmed').length;
  const open = Math.max(JURY_SLOTS - confirmed, 0);
  const switchTo = (id) => { setSearchParams(id === 'films' ? {} : { section: id }, { replace: true }); setNotice(null); setSearch(''); };

  return (
    <div className="fc-disc-page">
      <PageHeader title="Discovery" meta={`${data.films.length} curated films · ${data.jury.length} jury professionals`} />

      <Tabs
        label="Discover"
        value={section}
        onChange={switchTo}
        items={[{ id: 'films', label: 'Films', count: data.films.length }, { id: 'jury', label: 'Jury', count: data.jury.length }]}
        search={{
          value: search,
          onChange: setSearch,
          placeholder: section === 'films' ? 'Search title, director, language, award' : 'Name, role, city, expertise',
        }}
      />

      {notice && <div className="fc-sched-notice" role="status"><CheckCircleIcon size={16} /><span>{notice}</span></div>}

      {section === 'films'
        ? <FilmsSection films={data.films} search={search} onChange={(films) => setData({ films })} notify={setNotice} />
        : <JurySection jury={data.jury} search={search} onChange={(jury) => setData({ jury })} notify={setNotice} confirmed={confirmed} open={open} />}
    </div>
  );
}

/* ── Films ─────────────────────────────────────────────── */

function FilmsSection({ films, search, onChange, notify }) {
  const [view, setView] = useState('all');
  const [category, setCategory] = useState('all');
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
  const toggleView = (id) => setView((v) => (v === id ? 'all' : id));

  return (
    <>
      <StatRow
        items={[
          { label: 'Curated films', value: films.length, note: 'Screened at other festivals; open to special screenings' },
          { label: 'On your shortlist', value: saved.length, active: view === 'shortlist', note: view === 'shortlist' ? 'Showing only these' : 'Show only these', onClick: () => toggleView('shortlist') },
          { label: 'Screening requested', value: requested.length, active: view === 'requested', note: view === 'requested' ? 'Showing only these' : 'Show only these', onClick: () => toggleView('requested') },
        ]}
      />

      <div className="fc-disc-filter">
        <span>{visible.length} {visible.length === 1 ? 'film' : 'films'}</span>
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All categories</option>
            {FILM_CATEGORIES.map((c) => <option key={c} value={c}>{c} ({films.filter((f) => f.category === c).length})</option>)}
          </select>
        </label>
      </div>

      {visible.length === 0 ? (
        <p className="fc-comms-empty">{view === 'shortlist' ? 'Your shortlist is empty. Save films with the star.' : view === 'requested' ? 'No screening requests yet.' : 'No films match.'}</p>
      ) : (
        <ul className="fc-disc-films">
          {visible.map((f) => (
            <li key={f.id} className="fc-disc-film">
              <span className="fc-disc-poster" aria-hidden="true">
                <span>{initialsOfName(f.title.replace(/^The\s+/i, ''))}</span>
              </span>
              <div className="fc-disc-film-main">
                <strong className="fc-disc-film-title" title={f.logline}>{f.title}</strong>
                <span className="fc-disc-film-meta">{[`Dir. ${f.director}`, f.category, `${f.runtime} min`, f.year, f.country].join(' · ')}</span>
                {f.awards.length > 0 && (
                  <span className="fc-disc-award" title={f.awards.join('\n')}>
                    <TrophyIcon size={13} /> {f.awards[0]}{f.awards.length > 1 ? <span className="fc-disc-more"> +{f.awards.length - 1} more</span> : null}
                  </span>
                )}
                {f.request && (
                  <span className="fc-disc-request"><MailIcon size={13} /> Screening requested, waiting for the rights holder · <button type="button" className="fc-sched-link" onClick={() => { patch(f.id, { request: null }); notify(`Request for “${f.title}” cancelled.`); }}>Cancel request</button></span>
                )}
              </div>
              <div className="fc-disc-film-actions">
                {!f.request && (
                  <button type="button" className="fc-disc-text-btn" onClick={() => { patch(f.id, { request: true, saved: true }); notify(`Screening request for “${f.title}” sent to the rights holder.`); }}>Request screening</button>
                )}
                <button
                  type="button"
                  className={`fc-disc-star ${f.saved ? 'is-saved' : ''}`}
                  aria-pressed={f.saved}
                  aria-label={f.saved ? `Remove ${f.title} from your shortlist` : `Save ${f.title} to your shortlist`}
                  title={f.saved ? 'Saved to your shortlist' : 'Save to your shortlist'}
                  onClick={() => { patch(f.id, { saved: !f.saved }); notify(f.saved ? `Removed “${f.title}” from your shortlist.` : `Saved “${f.title}” to your shortlist.`); }}
                >
                  {f.saved ? <StarIcon size={18} /> : <StarBorderIcon size={18} />}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/* ── Jury ──────────────────────────────────────────────── */

function JurySection({ jury, search, onChange, notify, confirmed, open }) {
  const [type, setType] = useState('all');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [viewId, setViewId] = useState(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const invited = jury.filter((j) => j.status === 'Invited').length;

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
      <StatRow
        items={[
          { label: 'Jury slots filled', value: `${confirmed} of ${JURY_SLOTS}`, note: `${open} ${open === 1 ? 'slot' : 'slots'} open` },
          { label: 'Awaiting a reply', value: invited, tone: invited ? 'warning' : undefined, note: 'Invited, not answered yet' },
          { label: 'Available now', value: jury.filter((j) => j.available && j.status === 'Available').length, note: 'Can be invited' },
        ]}
      />

      <div className="fc-disc-filter">
        <span>{visible.length} {visible.length === 1 ? 'person' : 'people'}</span>
        <label>
          Type
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="all">All types</option>
            {JURY_TYPES.map((t) => <option key={t} value={t}>{t} ({jury.filter((j) => j.type === t).length})</option>)}
          </select>
        </label>
        <label className="fc-comms-toggle fc-disc-avail">
          <span>Available only</span>
          <input type="checkbox" role="switch" checked={availableOnly} onChange={(e) => setAvailableOnly(e.target.checked)} />
        </label>
      </div>

      {visible.length === 0 ? <p className="fc-comms-empty">Nobody matches.</p> : (
        <ul className="fc-disc-jury">
          {visible.map((j) => {
            const primary = j.status === 'Available'
              ? (j.available ? { label: 'Invite', icon: <MailIcon size={14} />, onClick: () => setStatus(j, 'Invited') } : null)
              : j.status === 'Invited' ? { label: 'Mark accepted', icon: <CheckCircleIcon size={14} />, onClick: () => setStatus(j, 'Confirmed') } : null;
            const more = [{ label: 'View profile', icon: <VisibilityIcon size={15} />, onClick: () => setViewId(j.id) }];
            if (j.status === 'Invited') more.push({ label: 'Withdraw invitation', icon: <UndoIcon size={15} />, onClick: () => setStatus(j, 'Available') });
            if (j.status === 'Confirmed') more.push({ label: 'Remove from jury', icon: <CloseIcon size={15} />, danger: true, onClick: () => setStatus(j, 'Removed') });
            const chip = j.status === 'Confirmed' ? <StatusChip tone="success">Confirmed</StatusChip>
              : j.status === 'Invited' ? <StatusChip tone="warning">Invited</StatusChip>
                : j.available ? <StatusChip tone="info">Available</StatusChip> : <StatusChip title={j.unavailableReason}>Unavailable</StatusChip>;
            return (
              <li key={j.id} className={`fc-disc-person fc-ui-row ${j.available ? '' : 'is-unavailable'}`}>
                <div className="fc-disc-person-head">
                  <span className="fc-disc-avatar">{initialsOfName(j.name)}</span>
                  <span className="fc-disc-person-name">
                    <strong>{j.name}{j.verified !== false && !j.notOnPlatform && <CheckCircleIcon size={13} />}</strong>
                    <small>{[j.type, j.role, j.city].filter(Boolean).join(' · ')}</small>
                  </span>
                </div>
                <span className="fc-disc-person-line">{j.expertise.length ? j.expertise.join(' · ') : (j.notOnPlatform ? 'Not on Freecomers yet' : '')}</span>
                <span className="fc-disc-person-foot">
                  {chip}
                  {j.rating ? <span className="fc-disc-rating"><StarIcon size={13} /> {j.rating} <small>({j.reviews})</small></span> : null}
                  <span className="fc-disc-person-actions"><RowActions primary={primary} more={more} /></span>
                </span>
              </li>
            );
          })}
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
