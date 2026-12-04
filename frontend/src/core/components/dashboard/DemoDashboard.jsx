/**
 * Festival overview for demo festivals (DashboardPage.jsx when the festival config says demo.dashboard, ADR 0011).
 *
 * Open layout like Analytics: headline numbers, "Needs attention", then pairs of sections (today's programme and
 * arrivals, submissions pipeline and tasks, sponsors and communications). Everything is computed by
 * computeDashboard() from the demo pages' session stores, and recomputed every minute so "Now" and "overdue" stay
 * current. The pipeline is read from GET /api/submissions (answered by the demo layer for demo festivals).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { computeDashboard, formatMoney } from '../../data/demoDashboard';
import { whenLabel } from '../../data/demoComms';
import { WarningIcon, ArrowForwardIcon, CheckCircleIcon } from '../common/Icons';

const clock = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function SectionHead({ title, sub, to, linkLabel }) {
  return (
    <div className="fc-dash-section-head">
      <div className="fc-ana-section-head">
        <h2>{title}</h2>
        {sub && <span>{sub}</span>}
      </div>
      {to && <Link className="fc-ana-link" to={to}>{linkLabel}<ArrowForwardIcon size={14} /></Link>}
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
  const max = Math.max(1, ...stages.map((s) => s.count || 0));
  return (
    <>
      <div className="fc-board-stats fc-dash-stats">
        <span><strong>{counts.total ?? 0}</strong>films</span>
        <span><strong>{counts.submitted ?? 0}</strong>new</span>
        <span><strong>{counts.under_review ?? 0}</strong>in review</span>
        <span><strong>{counts.rejected ?? 0}</strong>rejected</span>
      </div>
      {stages.length ? (
        <ul className="fc-ana-bars" aria-label="Films in each review stage">
          {stages.map((s) => (
            <li key={s.id}>
              <span className="fc-ana-bar-label">{s.unique_name || s.name}</span>
              <span className="fc-ana-bar-value">{s.count || 0}</span>
              <span className="fc-ana-bar-track" aria-hidden="true"><span style={{ width: `${((s.count || 0) / max) * 100}%` }} /></span>
            </li>
          ))}
        </ul>
      ) : <p className="fc-dash-empty">No review stages yet.</p>}
    </>
  );
}

export default function DemoDashboard({ festivalName }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(id);
  }, []);
  const d = useMemo(() => computeDashboard(now), [now]);
  const dateLabel = d.day.date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const todayArrivals = d.arrivals.filter((g) => g.arrivalNow.day === 0);
  const tomorrowArrivals = d.arrivals.filter((g) => g.arrivalNow.day === 1);

  const arrivalRow = (g) => {
    const a = g.arrivalNow;
    const here = ['Arrived', 'Checked in'].includes(g.status);
    const byRoad = /road/i.test(a.flight || '');
    return (
      <li key={g.id} className="fc-dash-row">
        <span className="fc-dash-time">{a.time}</span>
        <span className="fc-dash-main">
          <b>{g.name}</b>
          <small>{g.role}{a.flight ? ` · ${a.flight}` : ''}{a.from ? ` from ${a.from}` : ''}</small>
        </span>
        <span className={`fc-dash-side${!here && !byRoad && !g.pickupName ? ' is-warning' : ''}`}>
          {here ? g.status : byRoad ? 'Own travel' : g.pickupName ? `Pickup: ${g.pickupName.split(' ')[0]}` : 'No pickup'}
        </span>
      </li>
    );
  };

  return (
    <div className="fc-dashboard-page fc-dash">
      <div className="fc-page-header">
        <div>
          <h1 className="fc-page-title">Dashboard</h1>
          <p className="fc-page-subtitle">{festivalName}</p>
        </div>
      </div>

      <p className="fc-dash-today">
        <span className="fc-dash-live" aria-hidden="true" />
        <b>Day {d.day.number} of {d.day.of}</b> · {d.day.theme} · {dateLabel}
        <span className="fc-dash-updated">Updated {clock(now)}</span>
      </p>

      <div className="fc-ana-kpis">
        {d.headline.map((k) => (
          <div key={k.id} className="fc-ana-kpi">
            <span className="fc-ana-kpi-label">{k.label}</span>
            <span className="fc-ana-kpi-value">{k.value}</span>
            <span className="fc-ana-kpi-compare">{k.compare}</span>
            <span className="fc-dash-kpi-note">{k.note}</span>
          </div>
        ))}
      </div>

      <section className="fc-ana-section" aria-labelledby="dash-attention">
        <div className="fc-dash-section-head">
          <div className="fc-ana-section-head">
            <h2 id="dash-attention">Needs attention</h2>
            <span>{d.alerts.length ? `${d.alerts.length} item${d.alerts.length === 1 ? '' : 's'} across the festival, most urgent first` : 'Nothing needs you right now'}</span>
          </div>
        </div>
        {d.alerts.length ? (
          <ul className="fc-dash-alerts">
            {d.alerts.map((a) => (
              <li key={a.id} className={`fc-dash-alert tone-${a.tone}`}>
                <span className="fc-dash-alert-icon"><WarningIcon size={18} /></span>
                <span className="fc-dash-main">
                  <b>{a.title}</b>
                  <small>{a.detail}</small>
                </span>
                <Link className="fc-ana-link fc-dash-alert-link" to={a.to}>{a.action}<ArrowForwardIcon size={14} /></Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="fc-dash-clear"><CheckCircleIcon size={18} /> All clear: no conflicts, overdue tasks or missing pickups.</p>
        )}
      </section>

      <div className="fc-ana-pair">
        <section className="fc-ana-section">
          <SectionHead title="Today’s programme" sub={`${d.programme.length} shows · ${d.programme.filter((s) => s.state === 'past').length} done`} to="/schedule" linkLabel="Schedule" />
          <ul className="fc-dash-list">
            {d.programme.map((s) => (
              <li key={s.id} className={`fc-dash-row is-${s.state}`}>
                <span className="fc-dash-time">{s.start}<small>{s.end}</small></span>
                <span className="fc-dash-main">
                  <b>{s.title}</b>
                  <small>{s.venueName} · {s.typeLabel}</small>
                </span>
                <span className="fc-dash-side">{s.state === 'now' ? <em className="fc-dash-now">Now</em> : s.state === 'past' ? 'Done' : ''}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="fc-ana-section">
          <SectionHead title="Arrivals" sub={`${todayArrivals.length} today · ${tomorrowArrivals.length} tomorrow`} to="/guests" linkLabel="Guests" />
          {todayArrivals.length > 0 && <h3 className="fc-dash-sub">Today</h3>}
          <ul className="fc-dash-list">{todayArrivals.map(arrivalRow)}</ul>
          {tomorrowArrivals.length > 0 && <h3 className="fc-dash-sub">Tomorrow</h3>}
          <ul className="fc-dash-list">{tomorrowArrivals.map(arrivalRow)}</ul>
          {!d.arrivals.length && <p className="fc-dash-empty">No arrivals today or tomorrow.</p>}
        </section>
      </div>

      <div className="fc-ana-pair">
        <section className="fc-ana-section">
          <SectionHead title="Submissions pipeline" sub="Films in each review stage" to="/submissions" linkLabel="Submissions" />
          <Pipeline />
        </section>

        <section className="fc-ana-section">
          <SectionHead title="Tasks" sub="Due next, across the team" to="/tasks" linkLabel="Tasks Board" />
          <div className="fc-board-stats fc-dash-stats">
            {d.tasks.byStatus.map((s) => <span key={s.status}><strong>{s.count}</strong>{s.status.toLowerCase()}</span>)}
          </div>
          <ul className="fc-dash-list">
            {d.tasks.next.map((t) => (
              <li key={t.id} className="fc-dash-row">
                <span className={`fc-dash-time${t.state ? ` is-${t.state}` : ''}`}>{whenLabel(t.due).replace(/^Today /, '')}<small>{t.state === 'overdue' ? 'Overdue' : t.state === 'soon' ? 'Soon' : t.due.day === 0 ? 'Today' : `Day ${t.due.day + 1}`}</small></span>
                <span className="fc-dash-main">
                  <b>{t.title}</b>
                  <small>{t.department} · {t.people.length ? t.people.join(', ') : 'Unassigned'}</small>
                </span>
                <span className="fc-dash-side">{t.status}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="fc-ana-pair">
        <section className="fc-ana-section">
          <SectionHead title="Sponsors" sub={`${formatMoney(d.sponsors.received)} received of ${formatMoney(d.sponsors.committed)}`} to="/sponsors" linkLabel="Sponsors" />
          <ul className="fc-ana-bars" aria-label="Sponsorship received of committed, per sponsor">
            {d.sponsors.list.map((s) => (
              <li key={s.id}>
                <span className="fc-ana-bar-label">{s.name}<small className="fc-dash-tier">{s.tier}</small></span>
                <span className="fc-ana-bar-value">{formatMoney(s.received)} <small>of {formatMoney(s.committed)}</small></span>
                <span className="fc-ana-bar-track" aria-hidden="true"><span style={{ width: `${s.committed ? (s.received / s.committed) * 100 : 0}%` }} /></span>
              </li>
            ))}
          </ul>
          <h3 className="fc-dash-sub">Deliverables due next</h3>
          <ul className="fc-dash-list">
            {d.sponsors.next.map((x) => (
              <li key={x.id} className="fc-dash-row">
                <span className={`fc-dash-time${x.state ? ` is-${x.state}` : ''}`}>{x.due.time}<small>{x.state === 'overdue' ? 'Overdue' : x.due.day === 0 ? 'Today' : x.due.day < 0 ? whenLabel(x.due).split(' · ')[0] : `Day ${x.due.day + 1}`}</small></span>
                <span className="fc-dash-main"><b>{x.title}</b><small>{x.sponsor} · {x.category}</small></span>
                <span className="fc-dash-side">{x.status}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="fc-ana-section">
          <SectionHead title="Communications" sub={`${d.comms.reach.toLocaleString('en-IN')} views on today’s posts`} to="/chat" linkLabel="Communications" />
          <div className="fc-board-stats fc-dash-stats">
            <span><strong>{d.comms.postsToday.length}</strong>posted today</span>
            <span><strong>{d.comms.autoToday.length}</strong>automatic emails sent today</span>
            <span className={d.comms.drafts.length ? 'is-warning' : ''}><strong>{d.comms.drafts.length}</strong>draft{d.comms.drafts.length === 1 ? '' : 's'} waiting</span>
          </div>
          <ul className="fc-dash-list">
            {d.comms.postsToday.map((p) => (
              <li key={p.id} className="fc-dash-row">
                <span className="fc-dash-time">{p.at.time}<small>Posted</small></span>
                <span className="fc-dash-main"><b>{p.title}</b><small>{(p.views || 0).toLocaleString('en-IN')} views · {p.likes || 0} likes · {p.comments || 0} comments</small></span>
                <span className="fc-dash-side" />
              </li>
            ))}
            {d.comms.drafts.map((a) => (
              <li key={a.id} className="fc-dash-row">
                <span className="fc-dash-time is-soon">{a.at.time}<small>Draft</small></span>
                <span className="fc-dash-main"><b>{a.subject}</b><small>Announcement to {a.audience}, not sent yet</small></span>
                <span className="fc-dash-side" />
              </li>
            ))}
            {d.comms.scheduledPosts.slice(0, 3).map((p) => (
              <li key={p.id} className="fc-dash-row">
                <span className="fc-dash-time">{p.at.time}<small>{whenLabel(p.at).split(' ')[0]}</small></span>
                <span className="fc-dash-main"><b>{p.title}</b><small>Scheduled post</small></span>
                <span className="fc-dash-side" />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
