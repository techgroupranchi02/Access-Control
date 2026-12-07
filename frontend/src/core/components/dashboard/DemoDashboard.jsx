/**
 * Festival overview for demo festivals (DashboardPage.jsx when the festival config says demo.dashboard, ADR 0011).
 *
 * Shared page pieces (PageParts): headline figures, the top 3 "Needs attention" items (Show all), then pairs of short
 * sections (what's on next and arrivals, tasks and sponsors, submissions and communications), each with a link to its page. Everything is computed by
 * computeDashboard() from the demo pages' session stores, and recomputed every minute so "Now" and "overdue" stay
 * current. The pipeline is read from GET /api/submissions (answered by the demo layer for demo festivals).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { computeDashboard, formatMoney } from '../../data/demoDashboard';
import { whenLabel } from '../../data/demoComms';
import { WarningIcon, ArrowForwardIcon, CheckCircleIcon } from '../common/Icons';
import { PageHeader, StatRow, StatusChip } from '../common/PageParts';

const clock = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function SectionHead({ title, sub, to, linkLabel }) {
  return (
    <div className="fc-dash-head">
      <div>
        <h2>{title}</h2>
        {sub && <span>{sub}</span>}
      </div>
      {to && <Link className="fc-dash-link" to={to}>{linkLabel}<ArrowForwardIcon size={14} /></Link>}
    </div>
  );
}

function Pipeline() {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    let alive = true;
    api.get('/submissions', { params: { limit: 1 } })
      .then((res) => { if (alive) setState({ counts: res.data?.counts || {}, stages: res.data?.pipelineStepper || [] }); })
      .catch(() => { if (alive) setState({ error: true }); });
    return () => { alive = false; };
  }, []);

  if (state.loading) return <p className="fc-dash-empty">Loading the pipeline…</p>;
  if (state.error) return <p className="fc-dash-empty">Couldn’t load the submissions pipeline.</p>;
  const { counts, stages } = state;
  return (
    <>
      <p className="fc-dash-line">
        <b>{counts.total ?? 0}</b> films · {counts.submitted ?? 0} new · {counts.under_review ?? 0} in review · {counts.rejected ?? 0} rejected
      </p>
      {stages.length ? (
        <ul className="fc-dash-list">
          {stages.map((s) => (
            <li key={s.id} className="fc-dash-row is-compact">
              <span className="fc-dash-main"><b>{s.unique_name || s.name}</b></span>
              <span className="fc-dash-count">{s.count || 0}</span>
            </li>
          ))}
        </ul>
      ) : <p className="fc-dash-empty">No review stages yet.</p>}
    </>
  );
}

const ATTENTION_SHOWN = 3;

export default function DemoDashboard() {
  const [now, setNow] = useState(() => new Date());
  const [allAlerts, setAllAlerts] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(id);
  }, []);
  const d = useMemo(() => computeDashboard(now), [now]);
  const dateLabel = d.day.date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const doneShows = d.programme.filter((s) => s.state === 'past').length;
  const comingShows = d.programme.filter((s) => s.state !== 'past').slice(0, 5);
  const arrivalsLeft = d.arrivals.filter((g) => !['Arrived', 'Checked in'].includes(g.status));
  const alerts = allAlerts ? d.alerts : d.alerts.slice(0, ATTENTION_SHOWN);
  const commsRows = [
    ...d.comms.drafts.map((a) => ({ id: a.id, time: a.at.time, when: 'Draft', soon: true, title: a.subject, meta: `Announcement to ${a.audience}, not sent yet` })),
    ...d.comms.postsToday.map((p) => ({ id: p.id, time: p.at.time, when: 'Posted', title: p.title, meta: `${(p.views || 0).toLocaleString('en-IN')} views · ${p.likes || 0} likes` })),
    ...d.comms.scheduledPosts.map((p) => ({ id: p.id, time: p.at.time, when: whenLabel(p.at).split(' ')[0], title: p.title, meta: 'Scheduled post' })),
  ].slice(0, 3);

  return (
    <div className="fc-dashboard-page fc-dash">
      <PageHeader
        title="Dashboard"
        meta={<>Day {d.day.number} of {d.day.of} · {d.day.theme} · {dateLabel}<span className="fc-dash-updated">Updated {clock(now)}</span></>}
      />

      <StatRow items={d.headline.map((k) => ({ label: k.label, value: k.value, note: k.compare }))} />

      <section className="fc-dash-block" aria-labelledby="dash-attention">
        <SectionHead
          title="Needs attention"
          sub={d.alerts.length ? `${d.alerts.length} item${d.alerts.length === 1 ? '' : 's'}, most urgent first` : 'Nothing needs you right now'}
        />
        {d.alerts.length ? (
          <>
            <ul className="fc-dash-list">
              {alerts.map((a) => (
                <li key={a.id} className={`fc-dash-row fc-dash-alert tone-${a.tone}`}>
                  <span className="fc-dash-alert-icon"><WarningIcon size={16} /></span>
                  <span className="fc-dash-main"><b>{a.title}</b><small>{a.detail}</small></span>
                  <Link className="fc-dash-link" to={a.to}>{a.action}</Link>
                </li>
              ))}
            </ul>
            {d.alerts.length > ATTENTION_SHOWN && (
              <button type="button" className="fc-dash-more" onClick={() => setAllAlerts((v) => !v)} aria-expanded={allAlerts}>
                {allAlerts ? 'Show fewer' : `Show all ${d.alerts.length}`}
              </button>
            )}
          </>
        ) : (
          <p className="fc-dash-clear"><CheckCircleIcon size={18} /> All clear: no conflicts, overdue tasks or missing pickups.</p>
        )}
      </section>

      <div className="fc-dash-pair">
        <section className="fc-dash-block">
          <SectionHead title="Today’s programme" sub={`${d.programme.length} shows · ${doneShows} done`} to="/schedule" linkLabel="Full schedule" />
          {comingShows.length ? (
            <ul className="fc-dash-list">
              {comingShows.map((s) => (
                <li key={s.id} className="fc-dash-row">
                  <span className="fc-dash-time">{s.start}</span>
                  <span className="fc-dash-main"><b>{s.title}</b><small>{s.venueName} · {s.typeLabel}</small></span>
                  <span className="fc-dash-side">{s.state === 'now' ? <StatusChip tone="success">Now</StatusChip> : `until ${s.end}`}</span>
                </li>
              ))}
            </ul>
          ) : <p className="fc-dash-empty">All of today’s shows are over.</p>}
        </section>

        <section className="fc-dash-block">
          <SectionHead title="Arrivals" sub={`${arrivalsLeft.length} still to arrive today and tomorrow`} to="/guests" linkLabel="All guests" />
          {arrivalsLeft.length ? (
            <ul className="fc-dash-list">
              {arrivalsLeft.slice(0, 4).map((g) => {
                const a = g.arrivalNow;
                const byRoad = /road/i.test(a.flight || '');
                return (
                  <li key={g.id} className="fc-dash-row">
                    <span className="fc-dash-time">{a.time}<small>{a.day === 0 ? 'Today' : 'Tomorrow'}</small></span>
                    <span className="fc-dash-main"><b>{g.name}</b><small>{g.role}{a.flight ? ` · ${a.flight}` : ''}</small></span>
                    <span className={`fc-dash-side${!byRoad && !g.pickupName ? ' is-danger' : ''}`}>
                      {byRoad ? 'Own travel' : g.pickupName ? `Pickup: ${g.pickupName.split(' ')[0]}` : 'No pickup'}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="fc-dash-empty">Everyone has arrived.</p>}
        </section>
      </div>

      <div className="fc-dash-pair">
        <section className="fc-dash-block">
          <SectionHead title="Tasks due next" sub={d.tasks.byStatus.map((x) => `${x.count} ${x.status.toLowerCase()}`).join(' · ')} to="/tasks" linkLabel="All tasks" />
          <ul className="fc-dash-list">
            {d.tasks.next.slice(0, 3).map((t) => (
              <li key={t.id} className="fc-dash-row">
                <span className={`fc-dash-time${t.state ? ` is-${t.state}` : ''}`}>{whenLabel(t.due).replace(/^Today /, '')}<small>{t.state === 'overdue' ? 'Overdue' : t.due.day === 0 ? 'Today' : `Day ${t.due.day + 1}`}</small></span>
                <span className="fc-dash-main"><b>{t.title}</b><small>{t.department} · {t.people.length ? t.people.join(', ') : 'Unassigned'}</small></span>
              </li>
            ))}
          </ul>
        </section>

        <section className="fc-dash-block">
          <SectionHead title="Sponsors" sub={`${formatMoney(d.sponsors.received)} received of ${formatMoney(d.sponsors.committed)}`} to="/sponsors" linkLabel="All sponsors" />
          <div className="fc-dash-progress" aria-label={`${Math.round(d.sponsors.share * 100)}% of sponsorship received`}><span style={{ width: `${Math.round(d.sponsors.share * 100)}%` }} /></div>
          <ul className="fc-dash-list">
            {d.sponsors.next.slice(0, 3).map((x) => (
              <li key={x.id} className="fc-dash-row">
                <span className={`fc-dash-time${x.state ? ` is-${x.state}` : ''}`}>{x.due.time}<small>{x.state === 'overdue' ? 'Overdue' : x.due.day === 0 ? 'Today' : x.due.day < 0 ? whenLabel(x.due).split(' · ')[0] : `Day ${x.due.day + 1}`}</small></span>
                <span className="fc-dash-main"><b>{x.title}</b><small>{x.sponsor}</small></span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="fc-dash-pair">
        <section className="fc-dash-block">
          <SectionHead title="Submissions" sub="Films in each review stage" to="/submissions" linkLabel="All submissions" />
          <Pipeline />
        </section>

        <section className="fc-dash-block">
          <SectionHead title="Communications" sub={`${d.comms.reach.toLocaleString('en-IN')} views on today’s posts`} to="/chat" linkLabel="Communications" />
          <ul className="fc-dash-list">
            {commsRows.map((r) => (
              <li key={r.id} className="fc-dash-row">
                <span className={`fc-dash-time${r.soon ? ' is-soon' : ''}`}>{r.time}<small>{r.when}</small></span>
                <span className="fc-dash-main"><b>{r.title}</b><small>{r.meta}</small></span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
