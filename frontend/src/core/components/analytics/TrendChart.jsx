/**
 * Submissions trend: this edition vs last edition across the submission season, week by week.
 *
 * Two views on one axis: Cumulative (2px lines: this edition solid, last edition dashed) or Per week (paired bars).
 * Dashed markers show where each deadline tier closed. Hover, focus + arrow keys or touch show a crosshair with a
 * tooltip; a legend is always shown and both lines are labelled at their end; "Show as table" gives the numbers.
 * Colours: --fc-chart-1 (this edition) and --fc-chart-2 (last edition), a pair validated for light and dark.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';

const HEIGHT = 300;
const M = { top: 28, right: 118, bottom: 34, left: 44 };

/** A rounded axis maximum with 4 even steps. */
function niceMax(value) {
  const raw = value / 4;
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) || raw;
  return { max: step * 4, step };
}

/** Rounded-top bar path anchored to the baseline (4px data end). */
function barPath(x, y, w, h, r = 4) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

export default function TrendChart({ weeks, tiers }) {
  const [mode, setMode] = useState('cumulative');
  const [active, setActive] = useState(null);
  const [showTable, setShowTable] = useState(false);
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(900);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(320, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cumulative = mode === 'cumulative';
  const plotW = width - M.left - M.right;
  const plotH = HEIGHT - M.top - M.bottom;
  const n = weeks.length;
  const colW = plotW / n;
  const values = weeks.flatMap((w) => (cumulative ? [w.cumulative, w.cumulativeLast] : [w.count, w.last]));
  const { max, step } = niceMax(Math.max(...values));
  const y = (v) => M.top + plotH - (v / max) * plotH;
  const xMid = (i) => M.left + colW * i + colW / 2;

  const lines = useMemo(() => {
    if (!cumulative) return null;
    const pts = (key) => weeks.map((w, i) => `${i === 0 ? 'M' : 'L'}${xMid(i).toFixed(1)},${y(w[key]).toFixed(1)}`).join(' ');
    return { current: pts('cumulative'), last: pts('cumulativeLast') };
  }, [cumulative, weeks, width, max]); // eslint-disable-line react-hooks/exhaustive-deps

  // Deadline markers at the end of each tier's last week
  const markers = tiers.map((t) => {
    const lastWeek = weeks.reduce((idx, w, i) => (w.tier === t.id ? i : idx), -1);
    return { id: t.id, name: t.name, x: M.left + colW * (lastWeek + 1) };
  });

  const ticks = [];
  for (let v = 0; v <= max + 0.001; v += step) ticks.push(v);
  const labelEvery = width < 640 ? 4 : 2;
  const a = active != null ? weeks[active] : null;
  const tierName = (id) => tiers.find((t) => t.id === id)?.name || '';
  const lastWeek = weeks[n - 1];

  // End labels, nudged apart so they never overlap
  let yCur = y(cumulative ? lastWeek.cumulative : lastWeek.count);
  let yLast = y(cumulative ? lastWeek.cumulativeLast : lastWeek.last);
  if (Math.abs(yCur - yLast) < 30) {
    const mid = (yCur + yLast) / 2;
    if (yCur <= yLast) { yCur = mid - 15; yLast = mid + 15; } else { yCur = mid + 15; yLast = mid - 15; }
  }

  const onKey = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); setActive((v) => (v == null ? 0 : Math.min(n - 1, v + 1))); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); setActive((v) => (v == null ? n - 1 : Math.max(0, v - 1))); }
    if (e.key === 'Escape') setActive(null);
  };

  const summary = `Submissions by week over ${n} weeks. This edition: ${lastWeek.cumulative} in total, peaking at ${Math.max(...weeks.map((w) => w.count))} in one week. Last edition: ${lastWeek.cumulativeLast} in total.`;
  const tipLeft = a ? Math.min(Math.max(xMid(active) - 110, 4), width - 224) : 0;

  return (
    <div className="fc-ana-trend">
      <div className="fc-ana-trend-head">
        <div className="fc-ana-legend" aria-hidden="true">
          <span><i className="fc-ana-swatch is-current" /> This edition</span>
          <span><i className="fc-ana-swatch is-last" /> Last edition</span>
          <span><i className="fc-ana-swatch is-marker" /> Deadline closed</span>
        </div>
        <div className="fc-ana-seg" role="radiogroup" aria-label="Chart view">
          {[['cumulative', 'Cumulative'], ['weekly', 'Per week']].map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={mode === id} className={mode === id ? 'is-active' : ''} onClick={() => setMode(id)}>{label}</button>
          ))}
        </div>
      </div>

      <div className="fc-ana-trend-plot" ref={wrapRef}>
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={summary}
          tabIndex={0}
          onKeyDown={onKey}
          onMouseLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          className="fc-ana-svg"
        >
          {/* Grid and y axis */}
          {ticks.map((v) => (
            <g key={v}>
              <line x1={M.left} x2={M.left + plotW} y1={y(v)} y2={y(v)} className={v === 0 ? 'fc-ana-baseline' : 'fc-ana-grid'} />
              <text x={M.left - 8} y={y(v) + 4} textAnchor="end" className="fc-ana-tick">{v}</text>
            </g>
          ))}
          {/* Week labels */}
          {weeks.map((w, i) => (i % labelEvery === 0 ? (
            <text key={w.index} x={xMid(i)} y={HEIGHT - 12} textAnchor="middle" className="fc-ana-tick">{w.label}</text>
          ) : null))}
          {/* Deadline markers */}
          {markers.map((m) => (
            <g key={m.id}>
              <line x1={m.x} x2={m.x} y1={M.top - 6} y2={M.top + plotH} className="fc-ana-marker" />
              <text x={m.x - 4} y={M.top - 12} textAnchor="end" className="fc-ana-marker-label">{m.name}</text>
            </g>
          ))}

          {/* Data */}
          {cumulative ? (
            <>
              <path d={lines.last} className="fc-ana-line is-last" />
              <path d={lines.current} className="fc-ana-line is-current" />
            </>
          ) : (
            weeks.map((w, i) => {
              const gap = 2;
              const bw = Math.max(2, (colW - 10) / 2 - gap / 2);
              const x0 = M.left + colW * i + (colW - (bw * 2 + gap)) / 2;
              return (
                <g key={w.index}>
                  <path d={barPath(x0, y(w.count), bw, M.top + plotH - y(w.count))} className="fc-ana-bar is-current" />
                  <path d={barPath(x0 + bw + gap, y(w.last), bw, M.top + plotH - y(w.last))} className="fc-ana-bar is-last" />
                </g>
              );
            })
          )}

          {/* Crosshair + markers for the active week */}
          {a && (
            <g pointerEvents="none">
              <line x1={xMid(active)} x2={xMid(active)} y1={M.top} y2={M.top + plotH} className="fc-ana-crosshair" />
              {cumulative && (
                <>
                  <circle cx={xMid(active)} cy={y(a.cumulativeLast)} r={4.5} className="fc-ana-dot is-last" />
                  <circle cx={xMid(active)} cy={y(a.cumulative)} r={4.5} className="fc-ana-dot is-current" />
                </>
              )}
            </g>
          )}

          {/* Per week: label each series' peak bar (selective direct labels) */}
          {!cumulative && (() => {
            const gap = 2;
            const bw = Math.max(2, (colW - 10) / 2 - gap / 2);
            const peakOf = (key) => weeks.reduce((pi, w, i) => (w[key] > weeks[pi][key] ? i : pi), 0);
            const pc = peakOf('count');
            const pl = peakOf('last');
            const xBar = (i, second) => M.left + colW * i + (colW - (bw * 2 + gap)) / 2 + (second ? bw + gap : 0) + bw / 2;
            return (
              <g pointerEvents="none">
                <text x={xBar(pc, false)} y={y(weeks[pc].count) - 6} textAnchor="middle" className="fc-ana-end"><tspan className="fc-ana-end-value">{weeks[pc].count}</tspan></text>
                <text x={xBar(pl, true)} y={y(weeks[pl].last) - 6} textAnchor="middle" className="fc-ana-end">{weeks[pl].last}</text>
              </g>
            );
          })()}

          {/* Cumulative: end labels (text in text colours, the coloured line beside it carries identity) */}
          {cumulative && (
          <g>
            <line x1={M.left + plotW + 10} x2={M.left + plotW + 22} y1={yCur} y2={yCur} className="fc-ana-line is-current" />
            <text x={M.left + plotW + 28} y={yCur + 4} className="fc-ana-end"><tspan className="fc-ana-end-value">{lastWeek.cumulative}</tspan> this ed.</text>
            <line x1={M.left + plotW + 10} x2={M.left + plotW + 22} y1={yLast} y2={yLast} className="fc-ana-line is-last" />
            <text x={M.left + plotW + 28} y={yLast + 4} className="fc-ana-end"><tspan className="fc-ana-end-value">{lastWeek.cumulativeLast}</tspan> last ed.</text>
          </g>
          )}

          {/* Hit targets: one column per week, bigger than the marks */}
          {weeks.map((w, i) => (
            <rect
              key={w.index}
              x={M.left + colW * i}
              y={M.top}
              width={colW}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setActive(i)}
              onTouchStart={() => setActive(i)}
            />
          ))}
        </svg>

        {a && (
          <div className="fc-ana-tip" style={{ left: tipLeft }} role="status">
            <strong>Week of {a.label}</strong>
            <span className="fc-ana-tip-tier">{tierName(a.tier)} deadline</span>
            <span><i className="fc-ana-swatch is-current" /> This edition <b>{a.count}</b> <small>({a.cumulative} so far)</small></span>
            <span><i className="fc-ana-swatch is-last" /> Last edition <b>{a.last}</b> <small>({a.cumulativeLast} so far)</small></span>
          </div>
        )}
      </div>

      <div className="fc-ana-trend-foot">
        <button type="button" className="fc-sched-link" onClick={() => setShowTable((v) => !v)} aria-expanded={showTable}>
          {showTable ? 'Hide table' : 'Show as table'}
        </button>
        <span className="fc-ana-hint">Hover or use the arrow keys to read each week.</span>
      </div>

      {showTable && (
        <div className="fc-ana-table-wrap">
          <table className="fc-ana-table">
            <thead>
              <tr><th>Week of</th><th>Tier</th><th className="is-num">This edition</th><th className="is-num">So far</th><th className="is-num">Last edition</th><th className="is-num">So far</th></tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.index}>
                  <td>{w.label}</td><td>{tierName(w.tier)}</td>
                  <td className="is-num">{w.count}</td><td className="is-num">{w.cumulative}</td>
                  <td className="is-num">{w.last}</td><td className="is-num">{w.cumulativeLast}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
