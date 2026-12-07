/**
 * VotingPage Component (/voting)
 * 
 * Audience Choice Voting Hub & Official Tabulation:
 * - Screening Voting Windows Controller (open/close balloting, countdown timer)
 * - Fullscreen Projected Screen QR Modal for projectionists
 * - Real-Time Audience Choice Leaderboard (Bayesian Weighted Scoring & Results Approval Workflow)
 * - Fraud Inspector & Vote Moderation Deck (voiding suspicious entries)
 * - Delegate Reviews & Community Moderation Deck (Phase 7)
 */

import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import QrCode from '../components/common/QrCode';
import KashishVotingBoard from '../components/voting/KashishVotingBoard';
import { useFestivalConfig } from '../hooks/useFestivalConfig';
import { usePermissions } from '../hooks/usePermissions';
import {
  MovieIcon,
  InfoIcon,
  TrophyIcon,
  ShieldIcon,
  SyncIcon,
  PlaceIcon,
  ScheduleIcon,
  PlayArrowIcon,
  QrCodeScannerIcon,
  StopIcon,
  CheckCircleIcon,
  WarningIcon,
  StarIcon,
  DeleteIcon,
  SearchIcon,
  OpenInNewIcon, StarBorderIcon
} from '../components/common/Icons';
import { notify, confirmAction, promptText } from '../components/common/AppDialogs';
import { PageHeader, Tabs, AlertBar } from '../components/common/PageParts';
import { useNewLook } from '../hooks/useNewLook';

// Helper to format screening date and times safely
const formatScreeningSchedule = (dateStr, startStr, endStr) => {
  const formatTime = (t) => {
    if (!t) return '';
    const parts = String(t).split(':');
    if (parts.length >= 2) {
      let h = parseInt(parts[0], 10);
      const m = parts[1];
      const ampm = h >= 12 ? 'PM' : 'AM';
      h = h % 12 || 12;
      return `${h}:${m} ${ampm}`;
    }
    return t;
  };
  const dateFormatted = dateStr ? new Date(dateStr + 'T00:00:00').toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  const timeFormatted = (startStr || endStr) ? `${formatTime(startStr)} – ${formatTime(endStr)}` : '';
  return [dateFormatted, timeFormatted].filter(Boolean).join(' · ');
};

export default function VotingPage() {
  const { currentFestival } = useFestivalConfig();
  const { canAny } = usePermissions();
  const canEditSettings = canAny(['settings.manage', 'settings:manage']);
  const newLook = useNewLook();
  // 'freecomers' (screening QR voting) or 'kashish' (votes come from the Kashish app, docs/adr/0004)
  const [voteSource, setVoteSource] = useState(null);
  const [kashishInitial, setKashishInitial] = useState(null);
  const [adjustmentNumber, setAdjustmentNumber] = useState(null);
  const [activeTab, setActiveTab] = useState('controller'); // 'controller' | 'leaderboard' | 'fraud' | 'reviews'
  const [screenings, setScreenings] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [approvalStatus, setApprovalStatus] = useState({ is_approved: false, approved_at: null, approved_by: null });
  const [flaggedVotes, setFlaggedVotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [approving, setApproving] = useState(false);

  // Delegate Reviews State (Phase 7)
  const [reviews, setReviews] = useState([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewStatusFilter, setReviewStatusFilter] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'
  const [reviewSearch, setReviewSearch] = useState('');
  const [pendingReviewsCount, setPendingReviewsCount] = useState(0);

  // Projected Screen QR Modal
  const [projectorModal, setProjectorModal] = useState(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const leaderRes = await api.get('/voting/leaderboard');
      if (leaderRes.data?.source === 'kashish') {
        setKashishInitial(leaderRes.data);
        setVoteSource('kashish');
        return;
      }
      setVoteSource('freecomers');
      const [screeningsRes, flaggedRes] = await Promise.all([
        api.get('/audience/screenings'),
        api.get('/voting/flagged')
      ]);
      setScreenings(screeningsRes.data.screenings || []);
      setLeaderboard(leaderRes.data.leaderboard || []);
      setAdjustmentNumber(leaderRes.data.adjustment_number ?? null);
      setApprovalStatus(leaderRes.data.approval || { is_approved: false });
      setFlaggedVotes(flaggedRes.data.flagged || []);

      // Check pending reviews count
      api.get('/audience/reviews/moderation', { params: { status: 'pending' } })
        .then(res => {
          if (res.data?.reviews) setPendingReviewsCount(res.data.reviews.length);
        })
        .catch(() => { });
    } catch (err) {
      console.error('Failed to load voting data:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchModerationReviews = async () => {
    try {
      setReviewsLoading(true);
      const res = await api.get('/audience/reviews/moderation', {
        params: {
          status: reviewStatusFilter,
          search: reviewSearch
        }
      });
      setReviews(res.data.reviews || []);
      const pendingRes = await api.get('/audience/reviews/moderation', {
        params: { status: 'pending' }
      });
      if (pendingRes.data?.reviews) {
        setPendingReviewsCount(pendingRes.data.reviews.length);
      }
    } catch (err) {
      console.error('Failed to load delegate reviews:', err);
    } finally {
      setReviewsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Live leaderboard: refresh silently every 15s while the tab is open (Kashish auto-sync feeds new votes)
  useEffect(() => {
    if (activeTab !== 'leaderboard' || voteSource !== 'freecomers') return undefined;
    const t = setInterval(() => {
      api.get('/voting/leaderboard')
        .then(res => {
          setLeaderboard(res.data.leaderboard || []);
          setApprovalStatus(res.data.approval || { is_approved: false });
        })
        .catch(() => { });
    }, 15000);
    return () => clearInterval(t);
  }, [activeTab, voteSource]);

  useEffect(() => {
    if (voteSource !== 'freecomers') return;
    if (activeTab === 'reviews') {
      fetchModerationReviews();
    }
  }, [activeTab, reviewStatusFilter, reviewSearch, voteSource]);

  const handleOpenVoting = async (blockId) => {
    try {
      const res = await api.post(`/audience/screenings/${blockId}/open-voting`);
      setScreenings(screenings.map(s => s.id === blockId ? { ...s, voting_status: 'open', qr_token: res.data.qr_token } : s));
      notify('Voting window is now OPEN! Projectionists can now display the QR code on screen.');
    } catch (err) {
      notify('Failed to open voting window.');
    }
  };

  const handleCloseVoting = async (blockId) => {
    if (!await confirmAction('Close voting window for this session and finalize ballot calculation?')) return;
    try {
      await api.post(`/audience/screenings/${blockId}/close-voting`);
      setScreenings(screenings.map(s => s.id === blockId ? { ...s, voting_status: 'closed' } : s));
      fetchData(); // refresh leaderboard
      notify('Voting window CLOSED. Leaderboard recalculated.');
    } catch (err) {
      notify('Failed to close voting window.');
    }
  };

  const handleVoidVote = async (voteId) => {
    const reason = await promptText('Reason for voiding this vote (audit record):', 'Duplicate device concentration');
    if (!reason) return;

    try {
      await api.post('/voting/void-vote', { vote_id: voteId, reason });
      setFlaggedVotes(flaggedVotes.filter(v => v.vote_id !== voteId));
      fetchData(); // refresh scores
      notify('Vote voided.');
    } catch (err) {
      notify('Failed to void vote.');
    }
  };

  const handleApproveResults = async () => {
    const confirmed = await confirmAction(
      'Are you sure you want to approve and publish the official Audience Choice Award standings?\n\n' +
      'This will certify the scores and lock the official standing ranks.'
    );
    if (!confirmed) return;

    try {
      setApproving(true);
      const res = await api.post('/voting/approve-results');
      notify(res.data.message || 'Results approved and published successfully!');
      fetchData();
    } catch (err) {
      notify('Failed to approve results: ' + (err.response?.data?.error || err.message));
    } finally {
      setApproving(false);
    }
  };

  const handleModerateReview = async (reviewId, newStatus) => {
    try {
      await api.put(`/audience/reviews/${reviewId}/moderate`, { status: newStatus });
      fetchModerationReviews();
    } catch (err) {
      notify('Failed to update review status: ' + (err.response?.data?.error || err.message));
    }
  };

  const handleDeleteReview = async (reviewId) => {
    if (!await confirmAction('Are you sure you want to permanently delete this review?')) return;
    try {
      await api.delete(`/audience/reviews/${reviewId}`);
      fetchModerationReviews();
    } catch (err) {
      notify('Failed to delete review: ' + (err.response?.data?.error || err.message));
    }
  };

  // Wait for the vote source before choosing a layout (avoids flashing the screening-window tabs)
  if (voteSource === null) {
    return (
      <div className="fc-voting-page" style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto', color: 'var(--fc-text-muted)' }}>
        {loading ? 'Loading voting…' : 'Could not load voting. Please refresh the page.'}
      </div>
    );
  }

  if (voteSource === 'kashish') {
    return (
      <div className="fc-voting-page" style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto' }}>
        {newLook ? <PageHeader title="Voting" meta="Audience Choice votes from the Kashish Pride app" /> : (
        <div className="fc-page-header" style={{ marginBottom: '20px' }}>
          <h1 className="fc-page-title" style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: 'var(--fc-text-main)' }}>
            Voting
          </h1>
          <p className="fc-page-subtitle" style={{ color: 'var(--fc-text-muted)', marginTop: '4px', fontSize: '0.9rem' }}>
            Audience Choice leaderboard from votes cast in the Kashish Pride app
          </p>
        </div>
        )}
        <KashishVotingBoard initialData={kashishInitial} festivalId={currentFestival?.id} />
      </div>
    );
  }

  return (
    <div className="fc-voting-page" style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto' }}>
      {newLook ? (
        <>
          <PageHeader title="Voting" meta="Audience votes from screening QR codes" />
          {canEditSettings && (
            <AlertBar tone="info">
              <span>
                If this festival's votes come from the Kashish Pride app, change “Where audience votes come from” in Settings › Audience › Voting Rules.
                <Link to="/settings/audience">Open Voting Rules</Link>
              </span>
            </AlertBar>
          )}
          <div style={{ marginBottom: '20px' }}>
            <Tabs
              label="Voting"
              value={activeTab}
              onChange={setActiveTab}
              items={[
                { id: 'controller', label: 'Screening windows', count: screenings.length },
                { id: 'leaderboard', label: 'Live leaderboard', count: leaderboard.length },
                { id: 'fraud', label: 'Fraud audit', count: flaggedVotes.length },
                { id: 'reviews', label: 'Delegate reviews', count: pendingReviewsCount || null },
              ]}
            />
          </div>
        </>
      ) : (
      <div className="fc-page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 className="fc-page-title" style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: 'var(--fc-text-main)' }}>
            Voting
          </h1>
          {/* The layout follows the festival's vote source (a per-database setting, docs/adr/0004):
              say so, so a festival that should use the Kashish app is easy to spot and fix */}
          {canEditSettings && (
            <div className="fc-kv-hint fc-voting-source-note">
              <InfoIcon size={15} />
              <span>
                Votes here come from screening QR codes. If this festival's votes come from the Kashish Pride app, change{' '}
                <Link to="/settings/audience">Where audience votes come from</Link> in Settings › Audience › Voting Rules.
              </span>
            </div>
          )}
        </div>

        {/* Tab Switcher */}
        <div style={{ display: 'flex', background: 'var(--fc-surface-hover)', padding: '4px', borderRadius: '8px', border: '1px solid var(--fc-border)', flexWrap: 'wrap', gap: '4px' }}>
          <button
            type="button"
            onClick={() => setActiveTab('controller')}
            style={{
              padding: '8px 16px',
              border: 'none',
              borderRadius: '6px',
              fontWeight: 600,
              fontSize: '0.85rem',
              cursor: 'pointer',
              background: activeTab === 'controller' ? 'var(--fc-surface-card)' : 'transparent',
              color: activeTab === 'controller' ? 'var(--fc-text-main)' : 'var(--fc-text-muted)',
              boxShadow: activeTab === 'controller' ? 'var(--shadow-sm)' : 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <MovieIcon size={14} />
            <span>Screening Windows</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('leaderboard')}
            style={{
              padding: '8px 16px',
              border: 'none',
              borderRadius: '6px',
              fontWeight: 600,
              fontSize: '0.85rem',
              cursor: 'pointer',
              background: activeTab === 'leaderboard' ? 'var(--fc-surface-card)' : 'transparent',
              color: activeTab === 'leaderboard' ? 'var(--fc-text-main)' : 'var(--fc-text-muted)',
              boxShadow: activeTab === 'leaderboard' ? 'var(--shadow-sm)' : 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <TrophyIcon size={14} />
            <span>Live Leaderboard ({leaderboard.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('fraud')}
            style={{
              padding: '8px 16px',
              border: 'none',
              borderRadius: '6px',
              fontWeight: 600,
              fontSize: '0.85rem',
              cursor: 'pointer',
              background: activeTab === 'fraud' ? 'var(--fc-surface-card)' : 'transparent',
              color: activeTab === 'fraud' ? 'var(--fc-text-main)' : 'var(--fc-text-muted)',
              boxShadow: activeTab === 'fraud' ? 'var(--shadow-sm)' : 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <ShieldIcon size={14} />
            <span>Fraud Audit ({flaggedVotes.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reviews')}
            style={{
              padding: '8px 16px',
              border: 'none',
              borderRadius: '6px',
              fontWeight: 600,
              fontSize: '0.85rem',
              cursor: 'pointer',
              background: activeTab === 'reviews' ? 'var(--fc-surface-card)' : 'transparent',
              color: activeTab === 'reviews' ? 'var(--fc-text-main)' : 'var(--fc-text-muted)',
              boxShadow: activeTab === 'reviews' ? 'var(--shadow-sm)' : 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <StarIcon size={14} style={{ color: activeTab === 'reviews' ? 'var(--fc-warning-text)' : 'inherit' }} />
            <span>Delegate Reviews</span>
            {pendingReviewsCount > 0 && (
              <span style={{
                background: 'var(--fc-danger)',
                color: '#fff',
                fontSize: '0.7rem',
                fontWeight: 700,
                padding: '1px 6px',
                borderRadius: '999px',
                marginLeft: '4px'
              }}>
                {pendingReviewsCount}
              </span>
            )}
          </button>
        </div>
      </div>
      )}

      {/* ── TAB 1: SCREENING CONTROLLER ─────────────────────────────────────── */}
      {activeTab === 'controller' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
          {screenings.map((s) => {
            const isOpen = s.voting_status === 'open';
            const isClosed = s.voting_status === 'closed';

            return (
              <div
                key={s.id}
                className="fc-card"
                style={{
                  background: 'var(--fc-surface-card)',
                  borderRadius: '12px',
                  border: '1px solid var(--fc-border)',
                  padding: '24px',
                  boxShadow: 'var(--shadow-sm)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  borderTop: isOpen ? '4px solid var(--fc-success)' : isClosed ? '4px solid var(--fc-border-strong)' : '4px solid var(--fc-warning)'
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                    <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: 'var(--fc-text-main)' }}>
                      {s.title}
                    </h3>
                    <span style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      background: isOpen ? 'rgba(22, 163, 74, 0.15)' : isClosed ? 'var(--fc-surface-hover)' : 'rgba(245, 158, 11, 0.15)',
                      color: isOpen ? 'var(--fc-success-text)' : isClosed ? 'var(--fc-text-muted)' : 'var(--fc-warning-text)',
                      border: isOpen ? '1px solid var(--fc-success)' : 'none'
                    }}>
                      {isOpen ? 'Live · Voting Open' : isClosed ? 'Window Closed' : 'Scheduled'}
                    </span>
                  </div>

                  <div style={{ color: 'var(--fc-text-muted)', fontSize: '0.85rem', marginBottom: '16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                      <PlaceIcon size={14} /> <span>{s.venue_name || 'Venue not set'}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <ScheduleIcon size={14} /> <span>{formatScreeningSchedule(s.screening_date, s.start_time, s.end_time)}</span>
                    </div>
                  </div>

                  {/* Films in this Screening Block */}
                  <div style={{ background: 'var(--fc-surface)', padding: '12px', borderRadius: '8px', border: '1px solid var(--fc-border)', marginBottom: '16px' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--fc-text-secondary)', marginBottom: '6px' }}>
                      Films Included in Ballot
                    </div>
                    {s.films && s.films.length > 0 ? (
                      <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.85rem', color: 'var(--fc-text-main)' }}>
                        {s.films.map((f, i) => (
                          <li key={i} style={{ marginBottom: '2px' }}>
                            <strong>{f.title}</strong> <span style={{ color: 'var(--fc-text-muted)' }}>({f.director || 'Unknown'})</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div style={{ fontSize: '0.85rem', color: 'var(--fc-text-muted)' }}>No films assigned yet</div>
                    )}
                  </div>
                </div>

                {/* Window Actions */}
                <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
                  {!isOpen && !isClosed && (
                    <button
                      type="button"
                      onClick={() => handleOpenVoting(s.id)}
                      style={{
                        flex: 1,
                        padding: '10px',
                        background: 'var(--fc-success)',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '8px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px'
                      }}
                    >
                      <PlayArrowIcon size={15} /> Open Voting Window
                    </button>
                  )}

                  {isOpen && (
                    <>
                      <button
                        type="button"
                        onClick={() => setProjectorModal(s)}
                        style={{
                          flex: 1,
                          padding: '10px',
                          background: 'var(--fc-text-main)',
                          color: 'var(--fc-surface-card)',
                          border: 'none',
                          borderRadius: '8px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px'
                        }}
                      >
                        <QrCodeScannerIcon size={15} /> Project Screen QR
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCloseVoting(s.id)}
                        style={{
                          padding: '10px 16px',
                          background: 'var(--fc-danger)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: '8px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px'
                        }}
                      >
                        <StopIcon size={14} /> Close Window
                      </button>
                    </>
                  )}

                  {isClosed && (
                    <button
                      type="button"
                      onClick={() => handleOpenVoting(s.id)}
                      style={{
                        flex: 1,
                        padding: '10px',
                        background: 'var(--fc-surface)',
                        color: 'var(--fc-text-main)',
                        border: '1px solid var(--fc-border)',
                        borderRadius: '8px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px'
                      }}
                    >
                      <PlayArrowIcon size={15} /> Reopen Voting Window
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── TAB 2: AUDIENCE CHOICE LEADERBOARD ─────────────────────────────── */}
      {activeTab === 'leaderboard' && (
        <div className="fc-card" style={{ background: 'var(--fc-surface-card)', borderRadius: '12px', border: '1px solid var(--fc-border)', padding: '24px', boxShadow: 'var(--shadow-sm)' }}>

          {/* Approval Banner */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '14px 20px',
            borderRadius: '10px',
            marginBottom: '20px',
            background: approvalStatus.is_approved ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
            border: approvalStatus.is_approved ? '1px solid var(--fc-success)' : '1px solid var(--fc-warning)',
            flexWrap: 'wrap',
            gap: '12px'
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ display: 'flex', alignItems: 'center' }}>
                  {approvalStatus.is_approved ? <CheckCircleIcon size={20} style={{ color: 'var(--fc-success-text)' }} /> : <WarningIcon size={20} style={{ color: 'var(--fc-warning-text)' }} />}
                </span>
                <strong style={{ fontSize: '0.95rem', color: approvalStatus.is_approved ? 'var(--fc-success-text)' : 'var(--fc-warning-text)' }}>
                  {approvalStatus.is_approved ? 'OFFICIAL RESULTS PUBLISHED & CERTIFIED' : 'DRAFT STANDINGS — PENDING APPROVAL'}
                </strong>
              </div>
              <p style={{ margin: '4px 0 0 28px', fontSize: '0.8rem', color: 'var(--fc-text-secondary)' }}>
                {approvalStatus.is_approved
                  ? `Certified by ${approvalStatus.approved_by || 'Festival Administration'} at ${new Date(approvalStatus.approved_at).toLocaleString()}`
                  : 'Tabulation is live and subject to change. Click "Approve & Publish" to certify official festival winners.'}
              </p>
            </div>

            {approvalStatus.is_approved && (
              <a
                href={`/results/${currentFestival?.id || ''}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  background: 'var(--fc-brand)',
                  color: '#fff',
                  padding: '8px 18px',
                  borderRadius: '6px',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  textDecoration: 'none',
                  boxShadow: 'var(--shadow-sm)'
                }}
              >
                Open Winners Screen <OpenInNewIcon size={13} />
              </a>
            )}

            {!approvalStatus.is_approved && (
              <button
                type="button"
                onClick={handleApproveResults}
                disabled={approving}
                style={{
                  background: 'var(--fc-success)',
                  color: '#fff',
                  border: 'none',
                  padding: '8px 18px',
                  borderRadius: '6px',
                  fontWeight: 700,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  boxShadow: 'var(--shadow-sm)'
                }}
              >
                {approving ? 'Publishing...' : 'Approve & Publish Results'}
              </button>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: 'var(--fc-text-main)' }}>
                Official Audience Choice Award Standings
              </h2>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: 'var(--fc-text-muted)' }}>
                Ranked by Bayesian score{adjustmentNumber != null ? ` (m = ${adjustmentNumber})` : ''} · Ties: more votes, then higher average
              </p>
            </div>
            <button
              type="button"
              onClick={fetchData}
              style={{ background: 'var(--fc-surface)', color: 'var(--fc-text-main)', border: '1px solid var(--fc-border)', padding: '6px 14px', borderRadius: '6px', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <SyncIcon size={13} /> Recalculate Now
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ background: 'var(--fc-surface)', borderBottom: '2px solid var(--fc-border)', textAlign: 'left', color: 'var(--fc-text-secondary)' }}>
                  <th style={{ padding: '12px 14px' }}>Rank</th>
                  <th style={{ padding: '12px 14px' }}>Film Title & Director</th>
                  <th style={{ padding: '12px 14px' }}>Category</th>
                  <th style={{ padding: '12px 14px' }}>Votes</th>
                  <th style={{ padding: '12px 14px' }}>Average</th>
                  <th style={{ padding: '12px 14px' }}>Score</th>
                  <th style={{ padding: '12px 14px' }}>Ratings</th>
                  <th style={{ padding: '12px 14px' }}>Quorum Status</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.map((item, idx) => {
                  const isTop3 = idx < 3;
                  return (
                    <tr key={item.film_id} style={{ borderBottom: '1px solid var(--fc-border-subtle, var(--fc-border))', background: idx === 0 ? 'var(--fc-brand-active-bg, rgba(220, 38, 38, 0.12))' : 'transparent' }}>
                      <td style={{ padding: '12px 14px', fontWeight: 800, fontSize: '1.1rem', color: idx === 0 ? 'var(--fc-warning-text)' : 'var(--fc-text-secondary)' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>{isTop3 && <TrophyIcon size={16} style={{ color: ['var(--fc-warning)', 'var(--fc-text-muted)', 'var(--fc-warning-text)'][idx] }} />}#{idx + 1}</span>
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ fontWeight: 700, color: 'var(--fc-text-main)', fontSize: '0.95rem' }}>{item.film_title}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--fc-text-muted)' }}>{[item.director && `Directed by ${item.director}`, item.runtime && `${item.runtime} mins`].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td style={{ padding: '12px 14px', color: 'var(--fc-text-secondary)' }}>
                        <span style={{ background: 'var(--fc-surface)', border: '1px solid var(--fc-border)', padding: '3px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600, color: 'var(--fc-text-secondary)' }}>
                          {item.film_category}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px', fontWeight: 700, color: 'var(--fc-text-main)' }}>
                        {item.total_votes}
                      </td>
                      <td style={{ padding: '12px 14px', color: 'var(--fc-text-muted)' }}>
                        {parseFloat(item.raw_average).toFixed(2)} <StarIcon size={12} style={{ color: 'var(--fc-warning-text)', verticalAlign: '-1px' }} />
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <strong style={{ fontSize: '1.1rem', color: isTop3 ? 'var(--fc-success-text)' : 'var(--fc-text-main)' }}>
                          {parseFloat(item.bayesian_score).toFixed(3)}
                        </strong>
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <span style={{ color: 'var(--fc-text-secondary)', fontSize: '0.8rem', background: 'var(--fc-surface)', border: '1px solid var(--fc-border)', padding: '3px 8px', borderRadius: '4px' }}>
                          {item.total_votes} rating{item.total_votes !== 1 ? 's' : ''}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <span style={{ color: item.has_quorum ? 'var(--fc-success-text)' : 'var(--fc-text-muted)', fontWeight: 600, fontSize: '0.8rem' }}>
                          {item.has_quorum ? 'Eligible' : 'Needs more votes'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 3: FRAUD AUDIT ──────────────────────────────────────────────── */}
      {activeTab === 'fraud' && (
        <div className="fc-card" style={{ background: 'var(--fc-surface-card)', borderRadius: '12px', border: '1px solid var(--fc-border)', padding: '24px' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: '0 0 16px 0', color: 'var(--fc-text-main)' }}>
            Suspicious & Flagged Votes Audit
          </h2>
          {flaggedVotes.length === 0 ? (
            <div style={{ padding: '30px', textAlign: 'center', color: 'var(--fc-success-text)', fontWeight: 600 }}>
              No suspicious voting activity detected. Voting integrity is healthy.
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ background: 'var(--fc-surface)', borderBottom: '1px solid var(--fc-border)', textAlign: 'left', color: 'var(--fc-text-muted)' }}>
                  <th style={{ padding: '10px' }}>Film</th>
                  <th style={{ padding: '10px' }}>Voter</th>
                  <th style={{ padding: '10px' }}>Rating</th>
                  <th style={{ padding: '10px' }}>Status</th>
                  <th style={{ padding: '10px' }}>IP / Device</th>
                  <th style={{ padding: '10px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {flaggedVotes.map(v => (
                  <tr key={v.vote_id} style={{ borderBottom: '1px solid var(--fc-border-subtle, var(--fc-border))' }}>
                    <td style={{ padding: '10px', fontWeight: 600, color: 'var(--fc-text-main)' }}>{v.film_title}</td>
                    <td style={{ padding: '10px', color: 'var(--fc-text-secondary)' }}>{v.attendee_name} ({v.attendee_phone})</td>
                    <td style={{ padding: '10px', fontWeight: 700, color: 'var(--fc-warning-text)' }}>{v.rating} <StarIcon size={12} style={{ color: 'var(--fc-warning-text)', verticalAlign: '-1px' }} /></td>
                    <td style={{ padding: '10px', color: 'var(--fc-danger-text)' }}>{v.status}</td>
                    <td style={{ padding: '10px', color: 'var(--fc-text-muted)', fontSize: '0.75rem' }}>{v.ip_address}</td>
                    <td style={{ padding: '10px' }}>
                      <button
                        type="button"
                        onClick={() => handleVoidVote(v.vote_id)}
                        style={{ background: 'var(--fc-danger)', color: '#fff', border: 'none', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '0.75rem' }}
                      >
                        Void Vote
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'reviews' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

          {/* Policy Banner */}
          <div style={{
            background: 'var(--fc-surface-card)',
            border: '1px solid var(--fc-border)',
            borderLeft: '4px solid var(--fc-warning)',
            borderRadius: '12px',
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
            flexWrap: 'wrap'
          }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--fc-text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <StarIcon size={16} style={{ color: 'var(--fc-warning-text)' }} />
                <span>Delegate Reviews & Community Moderation</span>
              </div>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.825rem', color: 'var(--fc-text-muted)', lineHeight: 1.4 }}>
                Delegates can submit written reviews and 1–5 star ratings for festival films. Approved reviews are displayed publicly on film pages.
                <strong style={{ color: 'var(--fc-text-main)', marginLeft: '4px' }}>
                  Reviews are qualitative only and never affect the Audience Choice scores.
                </strong>
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <span style={{
                padding: '6px 12px',
                borderRadius: '8px',
                fontSize: '0.8rem',
                fontWeight: 700,
                background: pendingReviewsCount > 0 ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.12)',
                color: pendingReviewsCount > 0 ? 'var(--fc-danger-text)' : 'var(--fc-success-text)',
                border: pendingReviewsCount > 0 ? '1px solid rgba(239, 68, 68, 0.25)' : '1px solid rgba(16, 185, 129, 0.25)'
              }}>
                {pendingReviewsCount} Pending Moderation
              </span>
            </div>
          </div>

          {/* Filter & Search Controls */}
          <div className="fc-card" style={{ background: 'var(--fc-surface-card)', borderRadius: '12px', border: '1px solid var(--fc-border)', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
            {/* Status Tabs */}
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[
                { key: 'all', label: 'All Reviews' },
                { key: 'pending', label: 'Pending Moderation', count: pendingReviewsCount },
                { key: 'approved', label: 'Approved & Public' },
                { key: 'rejected', label: 'Rejected' },
              ].map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setReviewStatusFilter(tab.key)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    border: '1px solid',
                    borderColor: reviewStatusFilter === tab.key ? 'var(--fc-brand, #a82f2f)' : 'var(--fc-border)',
                    background: reviewStatusFilter === tab.key ? 'var(--fc-brand-active-bg, rgba(168, 47, 47, 0.08))' : 'transparent',
                    color: reviewStatusFilter === tab.key ? 'var(--fc-brand, #a82f2f)' : 'var(--fc-text-secondary)',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <span>{tab.label}</span>
                  {tab.count !== undefined && tab.count > 0 && (
                    <span style={{
                      background: 'var(--fc-danger)',
                      color: '#fff',
                      fontSize: '0.65rem',
                      borderRadius: '999px',
                      padding: '1px 5px',
                      fontWeight: 800
                    }}>
                      {tab.count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ position: 'relative', width: '280px' }}>
                <span style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--fc-text-muted)' }}>
                  <SearchIcon size={14} />
                </span>
                <input
                  type="text"
                  placeholder="Filter by film, delegate, text..."
                  value={reviewSearch}
                  onChange={(e) => setReviewSearch(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '7px 10px 7px 32px',
                    borderRadius: '6px',
                    border: '1px solid var(--fc-border)',
                    background: 'var(--fc-surface)',
                    color: 'var(--fc-text-main)',
                    fontSize: '0.825rem',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
              <button
                type="button"
                onClick={fetchModerationReviews}
                style={{
                  padding: '7px 12px',
                  borderRadius: '6px',
                  border: '1px solid var(--fc-border)',
                  background: 'var(--fc-surface)',
                  color: 'var(--fc-text-secondary)',
                  fontSize: '0.825rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Refresh
              </button>
            </div>
          </div>

          {/* Reviews Moderation Table */}
          <div className="fc-card" style={{ background: 'var(--fc-surface-card)', borderRadius: '12px', border: '1px solid var(--fc-border)', padding: '20px', boxShadow: 'var(--shadow-sm)' }}>
            {reviewsLoading ? (
              <div style={{ padding: '40px', textAlign: 'center', color: 'var(--fc-text-muted)' }}>
                Loading delegate reviews...
              </div>
            ) : reviews.length === 0 ? (
              <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--fc-text-muted)' }}>
                <StarIcon size={32} style={{ color: 'var(--fc-border)', marginBottom: '8px' }} />
                <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>No reviews found</div>
                <div style={{ fontSize: '0.825rem', marginTop: '4px' }}>
                  {reviewStatusFilter === 'pending'
                    ? 'All delegate reviews have been moderated. Good job!'
                    : 'No delegate reviews match the current status filter.'}
                </div>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                  <thead>
                    <tr style={{ background: 'var(--fc-surface)', borderBottom: '1px solid var(--fc-border)', textAlign: 'left', color: 'var(--fc-text-secondary)' }}>
                      <th style={{ padding: '12px 14px' }}>Film</th>
                      <th style={{ padding: '12px 14px' }}>Delegate / Author</th>
                      <th style={{ padding: '12px 14px' }}>Stars</th>
                      <th style={{ padding: '12px 14px' }}>Review Feedback</th>
                      <th style={{ padding: '12px 14px' }}>Date</th>
                      <th style={{ padding: '12px 14px' }}>Status</th>
                      <th style={{ padding: '12px 14px', textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reviews.map((rev) => {
                      const isPending = rev.status === 'pending';
                      const isApproved = rev.status === 'approved';
                      const isRejected = rev.status === 'rejected';

                      return (
                        <tr
                          key={rev.id}
                          style={{
                            borderBottom: '1px solid var(--fc-border)',
                            background: isPending ? 'rgba(245, 158, 11, 0.03)' : 'transparent',
                            transition: 'background-color 0.12s ease'
                          }}
                        >
                          {/* Film info */}
                          <td style={{ padding: '14px', verticalAlign: 'top', minWidth: '160px' }}>
                            <div style={{ fontWeight: 700, color: 'var(--fc-text-main)', fontSize: '0.88rem' }}>
                              {rev.film_title || `Film #${rev.film_id}`}
                            </div>
                            {rev.film_director && (
                              <div style={{ fontSize: '0.775rem', color: 'var(--fc-text-muted)', marginTop: '2px' }}>
                                dir. {rev.film_director}
                              </div>
                            )}
                          </td>

                          {/* Delegate info */}
                          <td style={{ padding: '14px', verticalAlign: 'top', minWidth: '160px' }}>
                            <div style={{ fontWeight: 600, color: 'var(--fc-text-main)' }}>
                              {rev.attendee_name || 'Festival Delegate'}
                            </div>
                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', marginTop: '4px', flexWrap: 'wrap' }}>
                              {rev.delegate_category && (
                                <span style={{
                                  background: 'var(--fc-surface-hover)',
                                  color: 'var(--fc-text-secondary)',
                                  fontSize: '0.7rem',
                                  fontWeight: 600,
                                  padding: '1px 6px',
                                  borderRadius: '4px',
                                  border: '1px solid var(--fc-border)'
                                }}>
                                  {rev.delegate_category}
                                </span>
                              )}
                              {rev.is_anonymous === 1 && (
                                <span style={{
                                  background: 'rgba(99, 102, 241, 0.1)',
                                  color: 'var(--fc-info-text)',
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  padding: '1px 6px',
                                  borderRadius: '4px'
                                }} title="Delegate chose to post anonymously on public film page">
                                  Posted Anonymous
                                </span>
                              )}
                            </div>
                            {rev.attendee_email && (
                              <div style={{ fontSize: '0.75rem', color: 'var(--fc-text-muted)', marginTop: '3px' }}>
                                {rev.attendee_email}
                              </div>
                            )}
                          </td>

                          {/* Star Rating */}
                          <td style={{ padding: '14px', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                            {rev.review_stars ? (
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', color: 'var(--fc-warning-text)' }}>
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <span key={star} style={{ fontSize: '13px' }}>
                                    {star <= rev.review_stars ? <StarIcon size={14} style={{ color: 'var(--fc-warning-text)' }} /> : <StarBorderIcon size={14} style={{ color: 'var(--fc-text-light)' }} />}
                                  </span>
                                ))}
                                <span style={{ marginLeft: '4px', fontWeight: 700, fontSize: '0.8rem', color: 'var(--fc-text-main)' }}>
                                  {rev.review_stars}/5
                                </span>
                              </div>
                            ) : (
                              <span style={{ color: 'var(--fc-text-muted)', fontSize: '0.775rem' }}>Text only</span>
                            )}
                          </td>

                          {/* Review Text */}
                          <td style={{ padding: '14px', verticalAlign: 'top', maxWidth: '380px' }}>
                            <div style={{
                              color: 'var(--fc-text-main)',
                              lineHeight: 1.45,
                              fontSize: '0.825rem',
                              whiteSpace: 'pre-wrap',
                              wordBreak: 'break-word',
                              background: 'var(--fc-surface)',
                              padding: '8px 12px',
                              borderRadius: '6px',
                              border: '1px solid var(--fc-border)'
                            }}>
                              "{rev.review_text}"
                            </div>
                            {rev.moderated_by_name && (
                              <div style={{ fontSize: '0.725rem', color: 'var(--fc-text-muted)', marginTop: '4px' }}>
                                Moderated by {rev.moderated_by_name} {rev.moderated_at ? `on ${new Date(rev.moderated_at).toLocaleDateString()}` : ''}
                              </div>
                            )}
                          </td>

                          {/* Submission Date */}
                          <td style={{ padding: '14px', verticalAlign: 'top', whiteSpace: 'nowrap', color: 'var(--fc-text-muted)', fontSize: '0.775rem' }}>
                            {rev.created_at ? new Date(rev.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                          </td>

                          {/* Status Badge */}
                          <td style={{ padding: '14px', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                            <span style={{
                              padding: '3px 8px',
                              borderRadius: '5px',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              textTransform: 'uppercase',
                              letterSpacing: '0.04em',
                              background: isApproved
                                ? 'rgba(16, 185, 129, 0.15)'
                                : isRejected
                                  ? 'rgba(239, 68, 68, 0.15)'
                                  : 'rgba(245, 158, 11, 0.15)',
                              color: isApproved ? 'var(--fc-success-text)' : isRejected ? 'var(--fc-danger-text)' : 'var(--fc-warning-text)',
                              border: isApproved
                                ? '1px solid rgba(16, 185, 129, 0.3)'
                                : isRejected
                                  ? '1px solid rgba(239, 68, 68, 0.3)'
                                  : '1px solid rgba(245, 158, 11, 0.3)'
                            }}>
                              {rev.status}
                            </span>
                          </td>

                          {/* Actions */}
                          <td style={{ padding: '14px', verticalAlign: 'top', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', gap: '6px' }}>
                              {!isApproved && (
                                <button
                                  type="button"
                                  onClick={() => handleModerateReview(rev.id, 'approved')}
                                  title="Approve and make visible on public film page"
                                  style={{
                                    padding: '5px 10px',
                                    borderRadius: '5px',
                                    border: '1px solid var(--fc-success)',
                                    background: 'rgba(16, 185, 129, 0.1)',
                                    color: 'var(--fc-success-text)',
                                    fontSize: '0.775rem',
                                    fontWeight: 700,
                                    cursor: 'pointer'
                                  }}
                                >
                                  Approve
                                </button>
                              )}
                              {!isRejected && (
                                <button
                                  type="button"
                                  onClick={() => handleModerateReview(rev.id, 'rejected')}
                                  title="Reject review from public film page"
                                  style={{
                                    padding: '5px 10px',
                                    borderRadius: '5px',
                                    border: '1px solid var(--fc-warning)',
                                    background: 'rgba(245, 158, 11, 0.1)',
                                    color: 'var(--fc-warning-text)',
                                    fontSize: '0.775rem',
                                    fontWeight: 700,
                                    cursor: 'pointer'
                                  }}
                                >
                                  Reject
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteReview(rev.id)}
                                title="Delete review record"
                                style={{
                                  padding: '5px 8px',
                                  borderRadius: '5px',
                                  border: '1px solid var(--fc-border)',
                                  background: 'transparent',
                                  color: 'var(--fc-text-muted)',
                                  fontSize: '0.775rem',
                                  cursor: 'pointer'
                                }}
                              >
                                <DeleteIcon size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── PROJECTOR SCREEN QR MODAL ────────────────────────────────────────── */}
      {projectorModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
          <div style={{ background: '#0f172a', border: '2px solid #334155', borderRadius: '16px', maxWidth: '640px', width: '90%', padding: '36px', textAlign: 'center', color: '#fff', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }}>
            <div style={{ fontSize: '0.85rem', letterSpacing: '0.15em', fontWeight: 800, color: '#fca5a5', textTransform: 'uppercase', marginBottom: '8px' }}>
              {[currentFestival?.name, 'Audience Choice Award'].filter(Boolean).join(' · ')}
            </div>
            <h2 style={{ fontSize: '1.75rem', fontWeight: 800, margin: '0 0 4px 0' }}>
              Rate This Screening!
            </h2>
            <p style={{ color: '#94a3b8', margin: '0 0 24px 0', fontSize: '1rem' }}>
              {[projectorModal.title, projectorModal.venue_name].filter(Boolean).join(' · ')}
            </p>

            {/* Simulated Clean QR Code Graphic for Projection */}
            <div style={{ background: '#ffffff', padding: '24px', borderRadius: '16px', display: 'inline-block', boxShadow: '0 10px 25px rgba(0,0,0,0.3)', marginBottom: '20px' }}>
              <QrCode value={window.location.origin + '/vote/' + projectorModal.qr_token} size={240} />
            </div>

            <div style={{ background: '#1e293b', padding: '14px', borderRadius: '10px', maxWidth: '440px', margin: '0 auto 24px auto', fontSize: '0.9rem', color: '#cbd5e1' }}>
              <div><strong>Scan with your phone camera</strong> to open ballot</div>
              <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '4px' }}>Enter your 6-digit badge number and the last 4 digits of your mobile</div>
              <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid #334155' }}>
                <a
                  href={`/vote/${projectorModal.qr_token}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: '#7dd3fc', fontSize: '0.85rem', textDecoration: 'underline', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                >
                  <OpenInNewIcon size={13} /> Open Voter Ballot Directly in New Tab
                </a>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: '14px' }}>
              <button
                type="button"
                onClick={() => setProjectorModal(null)}
                style={{ padding: '10px 24px', background: '#334155', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}
              >
                Exit Projector Mode
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
