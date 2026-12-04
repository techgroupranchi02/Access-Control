/**
 * Analytics › Submissions Insights: the submission season, told after it closed.
 * A season summary, the submissions trend chart (this edition vs last), and how many submissions each deadline
 * tier brought. Money is deliberately not here: revenue by deadline tier is on Payouts, from real payments.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarTodayIcon, ArrowForwardIcon } from '../common/Icons';
import TrendChart from './TrendChart';

export default function SubmissionsTab({ a }) {
  const { season, weeks, tiers, totals } = a;
  const peakTier = tiers.find((t) => t.id === season.peak.tier);
  return (
    <div className="fc-ana-subs">
      <p className="fc-ana-season">
        <CalendarTodayIcon size={15} />
        <span>Submissions opened <b>{season.opens}</b> and closed <b>{season.closes}</b> ({season.weeks} weeks)</span>
        <span>Busiest week: <b>{season.peak.label}</b>, {season.peak.count} submissions, before the {peakTier?.name.toLowerCase()} deadline</span>
        <span>Results went out <b>{season.resultsOut}</b></span>
      </p>

      <section className="fc-ana-section" aria-labelledby="fc-ana-trend-h">
        <header className="fc-ana-section-head">
          <h2 id="fc-ana-trend-h">Submissions trend</h2>
          <span>{totals.current} this edition vs {totals.last} last edition, week by week</span>
        </header>
        <TrendChart weeks={weeks} tiers={tiers} />
      </section>

      <section className="fc-ana-section" aria-labelledby="fc-ana-tiers-h">
        <header className="fc-ana-section-head">
          <h2 id="fc-ana-tiers-h">Deadline tier performance</h2>
          <span>Submissions per deadline tier</span>
        </header>
        <div className="fc-ana-tiers">
          {tiers.map((t) => (
            <div key={t.id} className="fc-ana-tier">
              <span className="fc-ana-tier-top">
                <strong>{t.name}</strong>
                <span className={`fc-ana-tier-status is-${t.status.toLowerCase()}`}>{t.status}</span>
              </span>
              <span className="fc-ana-tier-dates">{t.fromLabel} – {t.closesLabel}</span>
              <span className="fc-ana-tier-count">{t.count}<small> submissions</small></span>
              <span className="fc-ana-bar-track" aria-hidden="true"><span style={{ width: `${Math.round(t.share * 100)}%` }} /></span>
              <span className="fc-ana-tier-share">{Math.round(t.share * 100)}% of the season</span>
            </div>
          ))}
        </div>
        <p className="fc-ana-insight">
          Revenue by deadline tier, from real payments, is on Payouts. <Link to="/payouts" className="fc-ana-link">Open Payouts <ArrowForwardIcon size={13} /></Link>
        </p>
      </section>
    </div>
  );
}
