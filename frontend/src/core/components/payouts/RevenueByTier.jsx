/**
 * RevenueByTier: gross revenue split by deadline tier, on Payouts (moved here from Analytics, 2026-11-30).
 *
 * Real payments from GET /api/payouts/by-deadline-tier, which uses the same rule as the page's Gross Revenue
 * (base fee of payments that aren't refunded), so the total always matches it. Every tier of the festival is
 * listed, with Closed / Open / Upcoming worked out from today; payments with no tier get their own row.
 * Hidden when the festival has no tiers and no payments.
 */

import React, { useEffect, useState } from 'react';
import api from '../../services/api';

const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const shortDate = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');

function statusOf(tier, today) {
  if (tier.start_date && today < tier.start_date) return 'Upcoming';
  if (tier.end_date && today > tier.end_date) return 'Closed';
  return 'Open';
}

export default function RevenueByTier({ grossRevenue }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    api.get('/payouts/by-deadline-tier')
      .then((res) => { if (alive) { setData(res.data?.data || null); setError(null); } })
      .catch((err) => { if (alive) setError(err?.response?.data?.error || 'Could not load revenue by deadline tier.'); });
    return () => { alive = false; };
  }, [grossRevenue]);

  if (error) return <p className="fc-pay-tier-error" role="alert">{error}</p>;
  if (!data) return null;

  const today = todayIso();
  const rows = [
    ...data.tiers.map((t) => ({ ...t, status: statusOf(t, today) })),
    ...(data.unassigned.submissions > 0 ? [{ id: 'unassigned', name: 'No deadline tier', ...data.unassigned, unassigned: true }] : []),
  ];
  if (!rows.length) return null;

  const total = data.total.gross_amount;
  const share = (n) => (total ? n / total : 0);
  const top = rows.reduce((a, b) => (b.gross_amount > a.gross_amount ? b : a), rows[0]);

  return (
    <section className="fc-pay-tier" aria-labelledby="fc-pay-tier-h">
      <header className="fc-pay-tier-head">
        <h2 id="fc-pay-tier-h">Revenue by deadline tier</h2>
        <span>Gross fees collected under each deadline tier · refunds excluded</span>
      </header>

      {total > 0 && (
        <div className="fc-pay-tier-bar" role="img" aria-label={rows.filter((r) => r.gross_amount > 0).map((r) => `${r.name} ${Math.round(share(r.gross_amount) * 100)}%`).join(', ')}>
          {rows.filter((r) => r.gross_amount > 0).map((r, i) => (
            <span key={r.id} className={`tone-${i % 4}`} style={{ flexGrow: r.gross_amount }} title={`${r.name}: ${rupees(r.gross_amount)}`} />
          ))}
        </div>
      )}

      <ul className="fc-pay-tier-list">
        {rows.map((r) => {
          const colourIndex = rows.filter((x) => x.gross_amount > 0).findIndex((x) => x.id === r.id);
          return (
            <li key={r.id} className={r.unassigned ? 'is-unassigned' : ''}>
              <span className="fc-pay-tier-name">
                <i className={colourIndex >= 0 ? `tone-${colourIndex % 4}` : 'tone-none'} aria-hidden="true" />
                <strong>{r.name}</strong>
                {!r.unassigned && <span className={`fc-pay-tier-status is-${r.status.toLowerCase()}`}>{r.status}</span>}
              </span>
              <span className="fc-pay-tier-dates">{r.unassigned ? 'Paid without a deadline tier' : `${shortDate(r.start_date)} – ${shortDate(r.end_date)}`}</span>
              <span className="fc-pay-tier-num">{r.submissions} <small>paid</small></span>
              <span className="fc-pay-tier-amount">{rupees(r.gross_amount)}</span>
              <span className="fc-pay-tier-share">{total ? `${Math.round(share(r.gross_amount) * 100)}%` : '—'}</span>
            </li>
          );
        })}
      </ul>

      <p className="fc-pay-tier-foot">
        <span><b>{rupees(total)}</b> from {data.total.submissions} paid submission{data.total.submissions === 1 ? '' : 's'}</span>
        <span>{total > 0 ? <>Top tier: <b>{top.name}</b> ({Math.round(share(top.gross_amount) * 100)}% of revenue)</> : 'No paid submissions yet.'}</span>
      </p>
    </section>
  );
}
