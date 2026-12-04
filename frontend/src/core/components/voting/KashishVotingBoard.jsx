/**
 * KashishVotingBoard: the Voting page for festivals whose audience votes come from the
 * Kashish Pride app (Settings › Audience › Voting Rules › "Kashish Pride app"; docs/adr/0004).
 *
 * Two tabs only:
 *   - Leaderboard: standings by Kashish film name (films are not FestiPlus submissions),
 *     Approve & Publish (freezes the published results), Publish again, winners screen link.
 *   - Sync status: last sync, why votes did or didn't count, per-film counts, recent syncs.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { useFestivalConfig } from '../../hooks/useFestivalConfig';
import KashishVoteListDialog from './KashishVoteListDialog';
import {
  TrophyIcon,
  SyncIcon,
  CheckCircleIcon,
  WarningIcon,
  InfoIcon,
  OpenInNewIcon,
  FileDownloadIcon
} from '../common/Icons';
import { confirmAction } from '../common/AppDialogs';

const OUTCOME_TILES = [
  { key: 'counted', label: 'Counted', hint: "Registered delegates scanned in during the film's show, before voting, inside the voting period", tone: 'success' },
  { key: 'unregistered', label: 'Not a registered delegate', hint: 'No registration for this festival with the same email or mobile number', tone: 'warning' },
  { key: 'not_checked_in', label: 'Not scanned in for the show', hint: "Registered, but not scanned in during the attendance window of a show of that film", tone: 'warning' },
  { key: 'voted_before_checkin', label: 'Voted before the scan', hint: 'Scanned in for the show only after voting, so the vote does not count', tone: 'warning' },
  { key: 'unscheduled', label: 'Not in the vote / not on the schedule', hint: 'The film plays only in shows with voting off, or is on no show yet. Add it to a voting show in Settings › Audience › Screenings; its votes are then re-checked', tone: 'warning' },
  { key: 'outside_period', label: 'Outside voting period', hint: 'Cast before or after the voting dates in Settings', tone: 'neutral' },
  { key: 'other', label: 'Other', hint: 'Not verified, invalid, a repeat vote, another Kashish event or not a scan vote', tone: 'neutral' },
  { key: 'removed', label: 'Not in this event', hint: "Earlier votes that aren't in this festival's Kashish event feed", tone: 'neutral' }
];

function formatDateTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function errorText(err, fallback) {
  return err?.response?.data?.error || err?.response?.data?.message || fallback;
}

export default function KashishVotingBoard({ initialData, festivalId }) {
  const [tab, setTab] = useState('leaderboard');
  const [data, setData] = useState(initialData || {});
  const [summary, setSummary] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState(null); // { tone: 'success' | 'error', text }
  const [voteList, setVoteList] = useState(null); // the Sync status tile whose votes are open
  const [exporting, setExporting] = useState(null); // 'csv' | 'pdf' while a download runs
  // Voter names, emails and mobiles: the same permission as the vote audit (server checks it too)
  const { hasPermission, isSuperAdmin, currentUserGroup } = useFestivalConfig();
  const canSeeVoters = Boolean(isSuperAdmin || currentUserGroup === 'admin'
    || (hasPermission && (hasPermission('voting.audit_fraud') || hasPermission('voting:audit_fraud'))));

  const loadLeaderboard = useCallback(async () => {
    try {
      const res = await api.get('/voting/leaderboard');
      setData(res.data || {});
    } catch (err) {
      console.error('Failed to load leaderboard:', err);
    }
  }, []);

  const loadSummary = useCallback(async () => {
    try {
      const res = await api.get('/kashish-sync/external-summary');
      setSummary(res.data || null);
    } catch (err) {
      setNotice({ tone: 'error', text: errorText(err, 'Could not load the sync status.') });
    }
  }, []);

  // Leaderboard refreshes quietly every 15s (auto-sync brings in new votes); sync status loads on open
  useEffect(() => {
    if (tab === 'sync') {
      loadSummary();
      return undefined;
    }
    const t = setInterval(loadLeaderboard, 15000);
    return () => clearInterval(t);
  }, [tab, loadLeaderboard, loadSummary]);

  const handleSync = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await api.post('/kashish-sync/sync-votes');
      setNotice({ tone: 'success', text: res.data?.message || 'Sync completed.' });
      await Promise.all([loadLeaderboard(), loadSummary()]);
    } catch (err) {
      setNotice({ tone: 'error', text: errorText(err, 'Sync failed. Please try again.') });
    } finally {
      setSyncing(false);
    }
  };

  // The standings as shown (live), built by the server so the file matches the scoring exactly
  const exportStandings = async (format) => {
    setExporting(format);
    setNotice(null);
    try {
      const res = await api.get('/voting/leaderboard/export', { params: { format }, responseType: 'blob' });
      const name = /filename="([^"]+)"/.exec(res.headers?.['content-disposition'] || '')?.[1] || `audience-choice-standings.${format}`;
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setNotice({ tone: 'error', text: `Could not export the standings as ${format.toUpperCase()}. Please try again.` });
    } finally {
      setExporting(null);
    }
  };

  const handlePublish = async () => {
    const again = data?.approval?.is_approved;
    const ok = await confirmAction(again
      ? 'Publish the current standings? The winners screen and the Kashish app will switch to them.'
      : 'Publish these standings as the official Audience Choice results? The winners screen and the Kashish app will show them.');
    if (!ok) return;
    setPublishing(true);
    setNotice(null);
    try {
      const res = await api.post('/voting/approve-results');
      setNotice({ tone: 'success', text: res.data?.message || 'Results published.' });
      await loadLeaderboard();
    } catch (err) {
      setNotice({ tone: 'error', text: errorText(err, 'Could not publish the results.') });
    } finally {
      setPublishing(false);
    }
  };

  const rows = data?.leaderboard || [];
  const approval = data?.approval || { is_approved: false };
  const period = data?.voting_period || {};
  const countedTotal = rows.reduce((t, r) => t + Number(r.total_votes || 0), 0);
  const periodText = period.from || period.to
    ? `${period.from ? formatDateTime(period.from) : 'any time'} – ${period.to ? formatDateTime(period.to) : 'no end date'}`
    : null;

  return (
    <div className="fc-kv">
      <div className="fc-kv-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'leaderboard'} className={`fc-kv-tab ${tab === 'leaderboard' ? 'active' : ''}`} onClick={() => setTab('leaderboard')}>
          <TrophyIcon size={14} /> Leaderboard
        </button>
        <button type="button" role="tab" aria-selected={tab === 'sync'} className={`fc-kv-tab ${tab === 'sync' ? 'active' : ''}`} onClick={() => setTab('sync')}>
          <SyncIcon size={14} /> Sync status
        </button>
      </div>

      {notice && (
        <div className={`fc-kv-notice is-${notice.tone}`} role="status">
          {notice.tone === 'success' ? <CheckCircleIcon size={16} /> : <WarningIcon size={16} />}
          <span>{notice.text}</span>
          <button type="button" className="fc-kv-notice-close" onClick={() => setNotice(null)} aria-label="Dismiss">×</button>
        </div>
      )}

      {tab === 'leaderboard' && (
        <section className="fc-kv-card">
          {/* Publish banner */}
          <div className={`fc-kv-banner ${approval.is_approved ? 'is-published' : 'is-draft'}`}>
            <div className="fc-kv-banner-text">
              <div className="fc-kv-banner-title">
                {approval.is_approved ? <CheckCircleIcon size={18} /> : <WarningIcon size={18} />}
                <strong>{approval.is_approved ? 'Results published' : 'Draft standings, not published yet'}</strong>
              </div>
              <p>
                {approval.is_approved
                  ? `Published by ${approval.approved_by || 'Festival Administration'} on ${formatDateTime(approval.approved_at)}. The winners screen and the Kashish app show these standings.`
                  : 'The winners screen and the Kashish app show results only after you publish.'}
              </p>
              {approval.is_approved && approval.changed_since && (
                <p className="fc-kv-banner-warn">
                  <InfoIcon size={14} /> Votes have changed since then. Publish again to update the public results.
                </p>
              )}
            </div>
            <div className="fc-kv-banner-actions">
              {approval.is_approved && festivalId && (
                <a className="fc-kv-btn" href={`/results/${festivalId}`} target="_blank" rel="noopener noreferrer">
                  Open winners screen <OpenInNewIcon size={13} />
                </a>
              )}
              <button type="button" className="fc-kv-btn fc-kv-btn--primary" onClick={handlePublish} disabled={publishing || countedTotal === 0} title={countedTotal === 0 ? 'Nothing to publish until at least one vote counts' : undefined}>
                {publishing ? 'Publishing…' : approval.is_approved ? 'Publish again' : 'Approve & Publish'}
              </button>
            </div>
          </div>

          <div className="fc-kv-head">
            <div>
              <h2>Audience Choice standings</h2>
              <p>
                Votes from the Kashish Pride app
                {data?.last_sync_at ? ` · Last synced ${formatDateTime(data.last_sync_at)}` : ' · Not synced yet'}
                {periodText ? ` · Voting period ${periodText}` : ''}
              </p>
              <p>Ranked by Bayesian score (m = {data?.adjustment_number ?? 10}). Ties: more votes, then higher average.</p>
            </div>
            <div className="fc-kv-head-actions">
              <button type="button" className="fc-kv-btn" onClick={loadLeaderboard}>
                <SyncIcon size={13} /> Refresh
              </button>
              <button type="button" className="fc-kv-btn" onClick={() => exportStandings('csv')} disabled={!rows.length || exporting !== null} title="Download these standings as a spreadsheet (CSV)">
                <FileDownloadIcon size={13} /> {exporting === 'csv' ? 'Exporting…' : 'CSV'}
              </button>
              <button type="button" className="fc-kv-btn" onClick={() => exportStandings('pdf')} disabled={!rows.length || exporting !== null} title="Download these standings as a PDF">
                <FileDownloadIcon size={13} /> {exporting === 'pdf' ? 'Exporting…' : 'PDF'}
              </button>
            </div>
          </div>

          {!periodText && (
            <div className="fc-kv-hint">
              <InfoIcon size={15} />
              <span>
                No voting period is set, so votes from any date count.{' '}
                <Link to="/settings/audience">Set the voting dates</Link> in Settings › Audience › Voting Rules.
              </span>
            </div>
          )}

          {rows.length > 0 && countedTotal === 0 && (
            <div className="fc-kv-hint">
              <InfoIcon size={15} />
              <span>
                No votes have counted yet.{' '}
                <button type="button" className="fc-kv-link" onClick={() => setTab('sync')}>See why on Sync status</button>.
              </span>
            </div>
          )}

          {rows.length === 0 ? (
            <div className="fc-kv-empty">No films yet. Films appear here after the first sync with the Kashish app.</div>
          ) : (
            <div className="fc-kv-table-wrap">
              <table className="fc-kv-table">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Film</th>
                    <th className="num">Votes</th>
                    <th className="num">Avg rating</th>
                    <th className="num">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const rank = r.standing_rank || i + 1;
                    const podium = Number(r.total_votes) > 0 && rank <= 3;
                    return (
                      <tr key={r.film_id} className={podium && rank === 1 ? 'is-leader' : undefined}>
                        <td className="fc-kv-rank" data-label="Rank">
                          {Number(r.total_votes) > 0 ? <>{podium && <TrophyIcon size={14} />} #{rank}</> : '—'}
                        </td>
                        <td className="fc-kv-film" data-label="Film">{r.film_title}</td>
                        <td className="num" data-label="Votes">{Number(r.total_votes)}</td>
                        <td className="num" data-label="Avg rating">{Number(r.total_votes) > 0 ? `${Number(r.raw_average).toFixed(2)} ★` : '—'}</td>
                        <td className="num fc-kv-score" data-label="Score">{Number(r.total_votes) > 0 ? Number(r.bayesian_score).toFixed(3) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'sync' && (
        <section className="fc-kv-card">
          <div className="fc-kv-head">
            <div>
              <h2>Kashish Pride app sync</h2>
              <p>
                New votes are pulled automatically every few minutes during the voting period. "Sync now" re-reads the festival's whole Kashish feed.
              </p>
            </div>
            <button type="button" className="fc-kv-btn fc-kv-btn--primary" onClick={handleSync} disabled={syncing}>
              <SyncIcon size={13} /> {syncing ? 'Syncing…' : 'Sync now'}
            </button>
          </div>

          {summary && (
            <dl className="fc-kv-sync-meta">
              <div>
                <dt>Kashish event ID</dt>
                <dd>{summary.kashish_event_id ? <code>{summary.kashish_event_id}</code> : <span className="fc-kv-warn-text">Not set</span>}</dd>
              </div>
              <div>
                <dt>Last check for new votes</dt>
                <dd>{summary.sync_state?.last_synced_at ? formatDateTime(summary.sync_state.last_synced_at) : 'Not yet'}</dd>
              </div>
              <div>
                <dt>Last full sync</dt>
                <dd>{summary.sync_state?.last_full_sync_at ? formatDateTime(summary.sync_state.last_full_sync_at) : 'Not yet'}</dd>
              </div>
            </dl>
          )}
          {summary && !summary.kashish_event_id && (
            <p className="fc-kv-banner is-warning" role="status">
              No Kashish event ID is set, so votes from every Kashish event are read. Add it in Settings › Audience › Voting Rules.
            </p>
          )}

          {!summary ? (
            <div className="fc-kv-empty">Loading sync status…</div>
          ) : (
            <>
              <div className="fc-kv-tiles">
                {OUTCOME_TILES.map(t => {
                  const o = summary.outcomes || {};
                  const value = t.key === 'other' ? (o.not_verified || 0) + (o.invalid || 0) + (o.duplicate || 0) : (o[t.key] || 0);
                  const body = (
                    <>
                      <div className="fc-kv-tile-value">{value}</div>
                      <div className="fc-kv-tile-label">{t.label}</div>
                      <div className="fc-kv-tile-hint">{t.hint}</div>
                    </>
                  );
                  return canSeeVoters && value > 0 ? (
                    <button key={t.key} type="button" className={`fc-kv-tile is-${t.tone} is-clickable`} onClick={() => setVoteList(t)} aria-label={`${t.label}: ${value}. See the voters`}>
                      {body}
                      <span className="fc-kv-tile-more">See voters</span>
                    </button>
                  ) : (
                    <div key={t.key} className={`fc-kv-tile is-${t.tone}`}>{body}</div>
                  );
                })}
              </div>
              <p className="fc-kv-note">
                {summary.total - (summary.outcomes?.removed || 0)} votes received for this festival from the Kashish app. Voters are matched to KASHISH delegates by email, then by mobile number, so delegates should use the same email or phone in the Kashish app as when they registered.
              </p>

              <h3 className="fc-kv-subhead">Votes by film</h3>
              {summary.films?.length ? (
                <div className="fc-kv-table-wrap">
                  <table className="fc-kv-table">
                    <thead>
                      <tr>
                        <th>Film</th>
                        <th className="num">Counted</th>
                        <th className="num">Not registered</th>
                        <th className="num">Not scanned in</th>
                        <th className="num">Not in the vote</th>
                        <th className="num">Outside period</th>
                        <th className="num">Other</th>
                        <th className="num">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.films.map(f => (
                        <tr key={f.film_id}>
                          <td className="fc-kv-film" data-label="Film">{f.film_title}</td>
                          <td className="num" data-label="Counted"><strong>{f.counted}</strong></td>
                          <td className="num" data-label="Not registered">{f.unregistered}</td>
                          <td className="num" data-label="Not scanned in">{(f.not_checked_in || 0) + (f.voted_before_checkin || 0)}</td>
                          <td className="num" data-label="Not in the vote">{f.unscheduled || 0}</td>
                          <td className="num" data-label="Outside period">{f.outside_period}</td>
                          <td className="num" data-label="Other">{f.other_skipped}</td>
                          <td className="num" data-label="Total">{f.total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="fc-kv-empty">No votes received yet.</div>
              )}

              <h3 className="fc-kv-subhead">Recent syncs</h3>
              {summary.recent_syncs?.length ? (
                <div className="fc-kv-table-wrap">
                  <table className="fc-kv-table">
                    <thead>
                      <tr>
                        <th>Started</th>
                        <th>Status</th>
                        <th className="num">Votes received</th>
                        <th className="num">Counted</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.recent_syncs.map(l => (
                        <tr key={l.id}>
                          <td data-label="Started">{formatDateTime(l.started_at)}</td>
                          <td data-label="Status">
                            <span className={`fc-kv-status is-${l.status}`} title={l.error_message || undefined}>
                              {l.status === 'completed' ? 'Completed' : l.status === 'failed' ? 'Failed' : 'Running'}
                            </span>
                          </td>
                          <td className="num" data-label="Votes received">{l.total_fetched ?? '—'}</td>
                          <td className="num" data-label="Counted">{l.counted ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="fc-kv-empty">No syncs yet.</div>
              )}
            </>
          )}
        </section>
      )}

      {voteList && (
        <KashishVoteListDialog group={voteList.key} label={voteList.label} hint={voteList.hint} onClose={() => setVoteList(null)} />
      )}
    </div>
  );
}
