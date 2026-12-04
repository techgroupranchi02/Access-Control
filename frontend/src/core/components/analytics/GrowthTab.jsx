/**
 * Analytics › Growth Insights: this edition against the last one.
 * Headline numbers (submissions, acceptance, filmmaker return rate, countries), where submissions came from,
 * geographic reach, and Category Insights (growth per category merged with selection depth: places and Health).
 * Bars are one hue (--fc-chart-1) because they show magnitude; values and labels use text colours.
 */

import React from 'react';
import { ArrowUpwardIcon, ArrowDownwardIcon } from '../common/Icons';
import { HEALTH_THRESHOLDS } from '../../data/demoAnalytics';

const pct = (share) => `${Math.round(share * 100)}%`;

function Change({ value, suffix = '%' }) {
  if (value == null) return <span className="fc-ana-change">—</span>;
  const up = value >= 0;
  return (
    <span className={`fc-ana-change ${up ? 'is-up' : 'is-down'}`}>
      {up ? <ArrowUpwardIcon size={13} /> : <ArrowDownwardIcon size={13} />}
      {up ? '+' : ''}{value}{suffix}
    </span>
  );
}

function BarList({ rows, max, total, label }) {
  return (
    <ul className="fc-ana-bars" aria-label={label}>
      {rows.map((r) => (
        <li key={r.name} className={r.other ? 'is-other' : ''}>
          <span className="fc-ana-bar-label">
            {r.name}
            {r.isNew && <em className="fc-ana-new">New</em>}
          </span>
          <span className="fc-ana-bar-value"><b>{r.count}</b>{total ? <small> ({pct(r.count / total)})</small> : null}</span>
          <span className="fc-ana-bar-track" aria-hidden="true">
            <span style={{ width: `${Math.max((r.count / max) * 100, 1.5)}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function GrowthTab({ a }) {
  const { kpis, sources, countries, categories } = a;
  return (
    <div className="fc-ana-growth">
      {/* Headline numbers */}
      <div className="fc-ana-kpis">
        {kpis.map((k) => (
          <div key={k.id} className="fc-ana-kpi">
            <span className="fc-ana-kpi-label">{k.label}</span>
            <span className="fc-ana-kpi-value">{k.value}</span>
            <span className={`fc-ana-change ${k.up ? 'is-up' : 'is-down'}`}>
              {k.up ? <ArrowUpwardIcon size={13} /> : <ArrowDownwardIcon size={13} />} {k.change}
            </span>
            <span className="fc-ana-kpi-compare">{k.compare}</span>
          </div>
        ))}
      </div>

      <div className="fc-ana-pair">
        <section className="fc-ana-section" aria-labelledby="fc-ana-source-h">
          <header className="fc-ana-section-head">
            <h2 id="fc-ana-source-h">Submission source</h2>
            <span>UTM tracking and the “How did you hear about us?” field · {sources.captured} of {sources.total} captured ({pct(sources.captured / sources.total)})</span>
          </header>
          <BarList rows={sources.list} max={sources.top.count} total={sources.total} label="Submissions by source" />
          <p className="fc-ana-insight">Top source this edition: <b>{sources.top.name}</b> ({pct(sources.top.count / sources.total)} of all submissions).</p>
        </section>

        <section className="fc-ana-section" aria-labelledby="fc-ana-geo-h">
          <header className="fc-ana-section-head">
            <h2 id="fc-ana-geo-h">Geographic reach</h2>
            <span>{countries.countryCount} countries · new this edition: {countries.newOnes.join(', ')}</span>
          </header>
          <BarList rows={countries.list} max={countries.max} label="Submissions by country" />
          <p className="fc-ana-insight">{countries.newOnes.length} new countries this edition; {countries.list[0].name} brings {pct(countries.list[0].count / countries.total)} of submissions.</p>
        </section>
      </div>

      <section className="fc-ana-section" aria-labelledby="fc-ana-cat-h">
        <header className="fc-ana-section-head">
          <h2 id="fc-ana-cat-h">Category insights</h2>
          <span>Edition over edition, and how many submissions competed for each selected place</span>
        </header>
        <div className="fc-ana-table-wrap">
          <table className="fc-ana-table fc-ana-cat-table">
            <thead>
              <tr>
                <th>Category</th>
                <th className="is-num">This edition</th>
                <th className="is-num">Last edition</th>
                <th className="is-num">Change</th>
                <th className="is-num">Selected</th>
                <th>Health</th>
              </tr>
            </thead>
            <tbody>
              {categories.list.map((c) => (
                <tr key={c.name}>
                  <td className="fc-ana-cat-name">{c.name}</td>
                  <td className="is-num"><b>{c.current}</b></td>
                  <td className="is-num">{c.last}</td>
                  <td className="is-num"><Change value={c.change} /></td>
                  <td className="is-num">{c.selected}</td>
                  <td>
                    <span className={`fc-ana-health tone-${c.health.tone}`}>
                      <i />{c.health.ratio != null ? `${c.health.ratio.toFixed(1)}:1` : '—'} · {c.health.label}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>All categories</td>
                <td className="is-num"><b>{categories.total}</b></td>
                <td className="is-num">{categories.lastTotal}</td>
                <td className="is-num"><Change value={Math.round(((categories.total - categories.lastTotal) / categories.lastTotal) * 100)} /></td>
                <td className="is-num">{categories.selected}</td>
                <td>{(categories.total / categories.selected).toFixed(1)}:1 overall</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="fc-ana-legend-note">
          Health is submissions per selected film: Healthy ≥{HEALTH_THRESHOLDS.healthy}:1 · Watchlist {HEALTH_THRESHOLDS.watchlist}–{HEALTH_THRESHOLDS.healthy}:1 · Needs push &lt;{HEALTH_THRESHOLDS.watchlist}:1
        </p>
        <div className="fc-ana-insights-row">
          <span>Fastest growing: <b>{categories.fastest.name}</b> ({categories.fastest.change > 0 ? '+' : ''}{categories.fastest.change}%)</span>
          <span>Most declined: <b>{categories.declined.name}</b> ({categories.declined.change}%)</span>
          <span>Most competitive: <b>{categories.mostCompetitive.name}</b> ({categories.mostCompetitive.health.ratio.toFixed(1)}:1)</span>
        </div>
      </section>
    </div>
  );
}
