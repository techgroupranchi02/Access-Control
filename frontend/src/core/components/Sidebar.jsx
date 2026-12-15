/**
 * Freecomers Workbench Sidebar
 * Matches the canonical UI layout from freecomers.pages.dev and screenshot:
 * - Brand: "freecomers" + "FESTIVAL OPERATING SYSTEM"
 * - ACTIVE ROLE box with instant persona switcher (Admin, Judge, Volunteer)
 * - Festival Edition card: festival name and its edition (events.edition)
 * - Grouped navigation with canonical badges:
 *   - Submissions [23]
 *   - Schedule [1] (conflict indicator)
 *   - Sponsors [5]
 *   - Guests & Hospitality [1]
 *   - Team [3]
 *   - Tickets [Soon]
 * - User profile footer with initials and moon icon
 */

import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useFestivalConfig } from '../hooks/useFestivalConfig';
import { usePermissions } from '../hooks/usePermissions';
import { useTheme } from '../context/ThemeContext';
import api from '../services/api';
import { canOpenCommunications } from '../utils/routePermissions';
import {
  DashboardIcon,
  InsightsIcon,
  MovieIcon,
  PeopleIcon,
  SettingsIcon,
  TuneIcon,
  LightModeIcon,
  DarkModeIcon,
  SearchIcon,
  LocalOfferIcon,
  ScheduleIcon,
  StarIcon,
  InboxIcon,
  PersonIcon,
  ConfirmationNumberIcon,
  QrCodeScannerIcon,
  HowToVoteIcon,
  TrophyIcon,
  OpenInNewIcon,
  AddIcon, CloseIcon, BadgeIcon, ExpandMoreIcon } from './common/Icons';

function ChevronIcon({ isOpen }) {
  return (
    <svg
      className={`fc-chevron-icon ${isOpen ? 'is-open' : ''}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

/** Up/down chevrons: this row opens a picker. */
function UnfoldIcon() {
  return (
    <span className="fc-festival-row-chevron" aria-hidden="true">
      <ExpandMoreIcon size={16} style={{ transform: 'rotate(180deg)', marginBottom: '-7px' }} />
      <ExpandMoreIcon size={16} />
    </span>
  );
}

export default function Sidebar({ isMobileOpen = false, onCloseMobile }) {
  const { user, logout, switchPersona } = useAuth();
  const {
    currentFestival,
    currentEdition,
    isModuleEnabled,
    isSaasEnabled,
    isSuperAdmin,
    festivals,
    selectFestival,
    currentUserGroup,
    openFestivalModal,
    demo
  } = useFestivalConfig();
  const { can, canAny } = usePermissions();
  const { theme, toggleTheme, isDark } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const currentPath = location.pathname;

  const [isCollapsed, setIsCollapsed] = useState(() => {
    try {
      return localStorage.getItem('fc_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const [isMobileScreen, setIsMobileScreen] = useState(() => {
    return typeof window !== 'undefined' ? window.innerWidth <= 768 : false;
  });

  useEffect(() => {
    const handleResize = () => {
      setIsMobileScreen(window.innerWidth <= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // On mobile screens (or when mobile drawer is open), the sidebar must NEVER be collapsed
  const effectivelyCollapsed = isCollapsed && !isMobileScreen && !isMobileOpen;

  const toggleCollapse = () => {
    setIsCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem('fc_sidebar_collapsed', String(next));
      } catch { }
      return next;
    });
  };

  const [openModules, setOpenModules] = useState({
    submissions: true,
    team: true,
    tasks: true,
    audience: true,
    marketing: false,
    settings: true,
  });

  // Auto-expand module when current route is within it
  useEffect(() => {
    if (['/submissions', '/review-dashboard'].some(p => currentPath.startsWith(p))) {
      setOpenModules(prev => ({ ...prev, submissions: true }));
    }
    if (currentPath.startsWith('/team')) {
      setOpenModules(prev => ({ ...prev, team: true }));
    }
    if (['/tasks', '/schedule', '/calendar'].some(p => currentPath.startsWith(p))) {
      setOpenModules(prev => ({ ...prev, tasks: true }));
    }
    if (['/registration', '/attendance', '/voting', '/vote'].some(p => currentPath.startsWith(p))) {
      setOpenModules(prev => ({ ...prev, audience: true }));
    }
    if (['/submission-buttons', '/laurel'].some(p => currentPath.startsWith(p))) {
      setOpenModules(prev => ({ ...prev, marketing: true }));
    }
    if (['/settings', '/setting'].some(p => currentPath.startsWith(p))) {
      setOpenModules(prev => ({ ...prev, settings: true }));
    }
  }, [currentPath]);

  const toggleModule = (moduleKey) => {
    setOpenModules(prev => ({ ...prev, [moduleKey]: !prev[moduleKey] }));
  };

  const isSubmissionsActive = ['/submissions', '/review-dashboard'].some(p => currentPath.startsWith(p));
  const isTeamActive = currentPath.startsWith('/team');
  const isTasksActive = ['/tasks', '/schedule', '/calendar'].some(p => currentPath.startsWith(p));
  const isAudienceActive = ['/audience', '/registration', '/attendance', '/voting', '/vote'].some(p => currentPath.startsWith(p));
  const isMarketingActive = ['/submission-buttons', '/laurel'].some(p => currentPath.startsWith(p));
  const isSettingsActive = ['/settings', '/setting'].some(p => currentPath.startsWith(p));

  // Determine current active persona / role key
  const effectiveGroup = currentUserGroup || user?.current_group || (isSuperAdmin ? 'admin' : 'jury');
  const roleKey = effectiveGroup === 'judge' ? 'jury' : effectiveGroup;
  const isAdminUser = Boolean(isSuperAdmin || effectiveGroup === 'admin');

  const userRoleKeys = Array.from(new Set([
    ...(user?.eventGroups?.map(eg => eg.group_key) || []),
    ...(user?.roles?.map(r => r.group_key) || []),
    roleKey
  ])).filter(Boolean);

  // ── Core Modules Permission & Feature Checks ──
  const canAccessDashboard = isModuleEnabled('dashboard') && (isAdminUser || canAny(['dashboard.view', 'dashboard:view', 'dashboard.manage', 'dashboard:manage']));

  const canAccessSubmissions = isModuleEnabled('submissions') && (isAdminUser || canAny([
    'submission.view', 'submission:view',
    'review.view', 'review:view',
    'review.score', 'review:score'
  ]));

  const canAccessDiscovery = isModuleEnabled('discovery') && (isAdminUser || canAny(['discovery.view', 'discovery:view', 'discovery.browse', 'discovery:browse']));

  const canAccessPayouts = (isModuleEnabled('payouts') || isModuleEnabled('payments')) && (isAdminUser || canAny([
    'payouts.view', 'payouts:view',
    'payment.view', 'payment:view',
    'payouts.manage', 'payouts:manage'
  ]));

  const canAccessDiscounts = isModuleEnabled('discounts') && (isAdminUser || canAny(['discount.view', 'discount:view', 'discount.manage', 'discount:manage']));

  const canAccessTeam = (isModuleEnabled('team') || isModuleEnabled('team_management')) && (isAdminUser || canAny(['team.view', 'team:view', 'team.manage', 'team:manage']));
  const canManageTeam = isAdminUser || canAny(['team.manage', 'team:manage', 'settings.manage', 'settings:manage']);

  const canAccessSettings = (isModuleEnabled('settings') || isModuleEnabled('edition_settings')) && (isAdminUser || canAny(['settings.view', 'settings:view', 'settings.manage', 'settings:manage']));

  const hasAnyCoreModules = canAccessDashboard || canAccessSubmissions || canAccessDiscovery || canAccessPayouts || canAccessDiscounts || canAccessTeam;

  // ── Add-On Modules Permission & Feature Checks ──
  const isTasksModEnabled = isModuleEnabled('tasks') || isModuleEnabled('schedule') || isModuleEnabled('calendar');
  const canAccessTaskBoard = isTasksModEnabled && (isAdminUser || canAny(['task.view', 'task:view', 'tasks.view', 'tasks:view', 'task.manage', 'task:manage']));
  const canAccessSchedule = isTasksModEnabled && (isAdminUser || canAny(['schedule.view', 'schedule:view', 'calendar.view', 'calendar:view']));
  const canAccessTasks = canAccessTaskBoard || canAccessSchedule;

  const canAccessSponsors = isModuleEnabled('sponsors') && (isAdminUser || canAny(['sponsors.view', 'sponsors:view', 'sponsors.manage', 'sponsors:manage']));

  const canAccessComms = canOpenCommunications({ isModuleEnabled, canAccess: (k) => isAdminUser || can(k), demoPages: Boolean(demo?.pages) });

  const canAccessGuests = isModuleEnabled('guests') && (isAdminUser || canAny(['guest.view', 'guest:view', 'guests.view', 'guests:view', 'hospitality.view', 'hospitality:view']));

  const isAudienceModEnabled = isModuleEnabled('audience');
  const canManagePassTemplates = isAudienceModEnabled && (isAdminUser || canAny(['settings.manage', 'settings:manage']));
  // Settings › Audience: only for users who can change at least one of its tabs (AudienceSettingsPage)
  const canAccessAudienceSettings = (isAudienceModEnabled || isModuleEnabled('settings')) && (isAdminUser || canAny(['audience.manage_settings', 'audience:manage_settings', 'audience.manage_categories', 'audience:manage_categories', 'audience.manage_screenings', 'audience:manage_screenings']));
  const canAccessRegistration = isAudienceModEnabled && (isAdminUser || canAny(['registration.view', 'registration:view', 'tickets.view', 'tickets:view']));
  const canAccessAttendance = isAudienceModEnabled && (isAdminUser || canAny(['attendance.view', 'attendance:view']));
  const canAccessVoting = isAudienceModEnabled && (isAdminUser || canAny(['voting.view_results', 'voting:view_results', 'voting.vote', 'voting:vote']));
  const canAccessAudience = canAccessRegistration || canAccessAttendance || canAccessVoting;
  // Full delegate list (/audience) is permission-based (registration:view_roster); desk volunteers land on Registration
  const canViewRoster = isAudienceModEnabled && (isAdminUser || canAny(['registration.view_roster', 'registration:view_roster']));
  const audienceHomeRoute = canViewRoster ? '/audience' : (canAccessRegistration ? '/registration/add' : '/attendance');

  const isMarketingModEnabled = isModuleEnabled('marketing');
  const canAccessMarketingButtons = isMarketingModEnabled && (isAdminUser || canAny(['marketing.view', 'marketing:view', 'marketing.manage', 'marketing:manage']));
  const canAccessLaurel = isMarketingModEnabled && (isAdminUser || canAny(['marketing.view', 'marketing:view', 'marketing.manage', 'marketing:manage']));
  const canAccessMarketing = canAccessMarketingButtons || canAccessLaurel;

  const canAccessAnalytics = isModuleEnabled('analytics') && (isAdminUser || canAny(['analytics.view', 'analytics:view']));

  const hasAnyAddonModules = canAccessTasks || canAccessSponsors || canAccessComms || canAccessGuests || canAccessAudience || canAccessMarketing || canAccessAnalytics;



  const getInitials = (name) => {
    if (!name) return '?';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  const displayName = user?.name || user?.email?.split('@')[0] || 'Signed in';
  const isFestivalOwner = Boolean(
    currentFestival?.is_owner ||
    (currentFestival?.user_id && (user?.id === currentFestival?.user_id || user?.userIds?.includes(currentFestival?.user_id)))
  );
  const displayRole = isFestivalOwner
    ? 'Festival Owner · Admin'
    : (roleKey === 'jury' || roleKey === 'judge')
      ? 'Jury · Jury Member'
      : roleKey === 'volunteer'
        ? 'Volunteer · Operations'
        : (currentFestival?.role_label || 'Admin · Team Member');

  // Hover/focus names for the sidebar, drawn in the theme's colours (browser title tooltips follow the OS theme).
  // Shown for every item when the sidebar is collapsed, and for icon-only buttons (data-nav-tip-always) always.
  const [navTip, setNavTip] = useState(null);
  const showNavTip = (e) => {
    const el = e.target.closest ? e.target.closest('[data-nav-tip]') : null;
    if (!el || isMobileOpen || !e.currentTarget.contains(el) || (!effectivelyCollapsed && !el.hasAttribute('data-nav-tip-always'))) {
      setNavTip(null);
      return;
    }
    const r = el.getBoundingClientRect();
    const text = el.getAttribute('data-nav-tip');
    if (effectivelyCollapsed) {
      // Beside the rail
      setNavTip({ text, place: 'right', top: r.top + r.height / 2, left: e.currentTarget.getBoundingClientRect().right + 8 });
    } else {
      // Icon buttons in the open sidebar: centred above (below near the top), so the tip never covers a neighbour
      const below = r.top < 80;
      setNavTip({ text, place: below ? 'below' : 'above', top: below ? r.bottom + 8 : r.top - 8, left: r.left + r.width / 2 });
    }
  };
  const hideNavTip = () => setNavTip(null);

  const canSwitchFestival = Boolean(festivals && festivals.length > 1 && openFestivalModal);
  const switchFestival = () => {
    if (onCloseMobile) onCloseMobile();
    openFestivalModal();
  };
  const festivalStatus = isSaasEnabled ? 'Live · Accepting submissions' : 'SaaS inactive · Central managed';

  return (
    <aside
      className={`fc-sidebar ${effectivelyCollapsed ? 'is-collapsed' : ''} ${isMobileOpen ? 'is-mobile-open' : ''}`}
      onMouseOver={showNavTip}
      onFocus={showNavTip}
      onMouseLeave={hideNavTip}
      onBlur={hideNavTip}
      onScroll={hideNavTip}
    >
      {/* Brand Header */}
      <div className="fc-sidebar-header">
        <div className="fc-sidebar-brand-lockup">
          <img
            src="/ffesti-plus-logo.png"
            alt="ffesti Plus"
            className="fc-sidebar-logo-img"
            data-nav-tip="ffesti Plus"
          />
          {!effectivelyCollapsed && (
            <div className="fc-brand">
              <span className="fc-brand-title">
                ffesti<span className="fc-brand-plus-accent">Plus</span>
              </span>
              <span className="fc-brand-subtitle">FESTIVAL OPERATING SYSTEM</span>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          {onCloseMobile && (
            <button
              type="button"
              className="fc-sidebar-mobile-close-btn"
              onClick={onCloseMobile}
              aria-label="Close menu"
            >
              <CloseIcon size={16} />
            </button>
          )}
          <button
            type="button"
            className="fc-collapse-btn fc-desktop-only-btn"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleCollapse();
            }}
            data-nav-tip={effectivelyCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            data-nav-tip-always
            aria-label={effectivelyCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <ExpandMoreIcon size={16} style={{ transform: effectivelyCollapsed ? 'rotate(-90deg)' : 'rotate(90deg)' }} />
          </button>
        </div>
      </div>

      {/* Festival: a compact row (name, edition · status); the whole row opens the festival switcher */}
      <div
        className={effectivelyCollapsed ? 'fc-festival-card' : 'fc-festival-row'}
        {...(canSwitchFestival ? { role: 'button', tabIndex: 0, 'aria-label': `Switch festival. Current: ${currentFestival?.name || 'none selected'}` } : {})}
        style={canSwitchFestival ? { cursor: 'pointer' } : undefined}
        onClick={canSwitchFestival ? switchFestival : undefined}
        onKeyDown={canSwitchFestival ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchFestival(); } } : undefined}
        data-nav-tip={[currentFestival?.name, currentFestival?.edition, festivalStatus].filter(Boolean).join(' · ') + (canSwitchFestival ? ' (click to switch)' : '')}
      >
        {!effectivelyCollapsed ? (
          <>
            <span className="fc-status-dot" style={!isSaasEnabled ? { backgroundColor: 'var(--fc-danger)' } : undefined} />
            <span className="fc-festival-row-text">
              <span className="fc-festival-row-name">{currentFestival?.name || 'Select a festival'}</span>
              <span className="fc-festival-row-meta">
                {[currentFestival?.edition, isSaasEnabled ? 'Live' : 'SaaS inactive'].filter(Boolean).join(' · ')}
              </span>
            </span>
            {canSwitchFestival && <UnfoldIcon />}
            {/* In-page tooltip in the theme's colours (the browser's title tooltip follows the OS theme, not FestiPlus's) */}
            <span className="fc-festival-row-tip" aria-hidden="true">
              <b>{currentFestival?.name || 'No festival selected'}</b>
              <span>{[currentFestival?.edition, festivalStatus].filter(Boolean).join(' · ')}</span>
              {canSwitchFestival && <small>Click to switch festival</small>}
            </span>
          </>
        ) : (
          <div className="fc-festival-mini">
            <span className="fc-status-dot" style={!isSaasEnabled ? { backgroundColor: 'var(--fc-danger)' } : {}}></span>
            {/* events.edition is free text ("Edition 1 · 2026"): one short line per part so it fits the 68px rail */}
            {currentFestival?.edition && (
              <span className="fc-festival-mini-tag">
                {currentFestival.edition
                  .replace(/Edition\s*/i, 'Ed. ')
                  .split(/\s*[·|,•–—]\s*/)
                  .filter(Boolean)
                  .map((part, i) => <span key={i}>{part}</span>)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Navigation Menu */}
      <nav
        className="fc-nav"
        style={{ flex: '1 0 auto' }}
        onClick={(e) => {
          if (onCloseMobile && e.target.closest('a')) {
            onCloseMobile();
          }
        }}
      >
        {/* ── CORE MODULES ── */}
        {hasAnyCoreModules && (
          <>
            <div className="fc-section-header">
              <span className="fc-section-title">CORE MODULES</span>
              <span className="fc-section-pill">Core</span>
            </div>

            {/* Dashboard (Single Page) */}
            {canAccessDashboard && (
              <div className="fc-module-block">
                <NavLink
                  to="/dashboard"
                  data-nav-tip="Dashboard"
                  className={({ isActive }) => `fc-nav-item ${isActive ? 'active' : ''}`}
                >
                  <DashboardIcon size={17} style={{ marginRight: '8px' }} />
                  <span>Dashboard</span>
                </NavLink>
              </div>
            )}

            {/* Submissions (All-in-One Master Submissions Hub) */}
            {canAccessSubmissions && (
              <div className="fc-module-block">
                <NavLink
                  to="/submissions"
                  data-nav-tip="Submissions"
                  className={({ isActive }) => `fc-nav-item ${isActive || location.pathname.startsWith('/submissions') || location.pathname.startsWith('/review') ? 'active' : ''}`}
                >
                  <MovieIcon size={17} style={{ marginRight: '8px' }} />
                  <span>Submissions</span>
                </NavLink>
              </div>
            )}

            {/* Discovery (Single Page) */}
            {canAccessDiscovery && (
              <div className="fc-module-block">
                <NavLink
                  to="/discovery"
                  data-nav-tip="Discovery"
                  className={({ isActive }) => `fc-nav-item ${isActive ? 'active' : ''}`}
                >
                  <SearchIcon size={17} style={{ marginRight: '8px' }} />
                  <span>Discovery</span>
                </NavLink>
              </div>
            )}

            {/* Payouts (Single Page - Core) */}
            {canAccessPayouts && (
              <div className="fc-module-block">
                <NavLink
                  to="/payouts"
                  data-nav-tip="Payouts"
                  className={({ isActive }) => `fc-nav-item ${isActive ? 'active' : ''}`}
                >
                  <LocalOfferIcon size={17} style={{ marginRight: '8px' }} />
                  <span>Payouts</span>
                </NavLink>
              </div>
            )}

            {/* Discount & Waiver (Core) */}
            {canAccessDiscounts && (
              <div className="fc-module-block">
                <NavLink
                  to="/discounts"
                  data-nav-tip="Discount & Waiver"
                  className={({ isActive }) => `fc-nav-item ${isActive ? 'active' : ''}`}
                >
                  <ConfirmationNumberIcon size={17} style={{ marginRight: '8px' }} />
                  <span>Discount &amp; Waiver</span>
                </NavLink>
              </div>
            )}

            {/* Team (Core) */}
            {canAccessTeam && (
              <div className="fc-module-block">
                <NavLink
                  to="/team"
                  data-nav-tip="Team"
                  className={({ isActive }) => `fc-nav-item ${isActive ? 'active' : ''}`}
                >
                  <PeopleIcon size={17} style={{ marginRight: '8px' }} />
                  <span>Team</span>
                </NavLink>
              </div>
            )}
          </>
        )}

        {/* ── ADD-ON MODULES ── */}
        {hasAnyAddonModules && (
          <>
            <div className="fc-section-divider"></div>
            <div className="fc-section-header">
              <span className="fc-section-title">ADD-ON MODULES</span>
              <span className="fc-section-pill fc-pill-addon">Add-ons</span>
            </div>

            {/* Tasks & Schedule */}
            {canAccessTasks && (
              <div className="fc-module-block">
                <button
                  type="button"
                  data-nav-tip="Tasks & Schedule"
                  className={`fc-module-toggle ${isTasksActive ? 'is-active-module' : ''}`}
                  onClick={() => toggleModule('tasks')}
                  aria-expanded={openModules.tasks}
                >
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <ScheduleIcon size={17} style={{ marginRight: '8px' }} />
                    <span className="fc-toggle-title">Tasks</span>
                  </div>
                  <div className="fc-toggle-actions">
                    <ChevronIcon isOpen={openModules.tasks} />
                  </div>
                </button>
                {openModules.tasks && (
                  <div className="fc-sub-nav">
                    {canAccessTaskBoard && (
                      <NavLink
                        to="/tasks"
                        data-nav-tip="Tasks Board"
                        className={({ isActive }) => `fc-nav-item ${isActive ? 'active' : ''}`}
                      >
                        <ScheduleIcon size={15} style={{ marginRight: '8px' }} />
                        <span>Tasks Board</span>
                      </NavLink>
                    )}
                    {canAccessSchedule && (
                      <NavLink
                        to="/schedule"
                        data-nav-tip="Schedule"
                        className={({ isActive }) => `fc-nav-item ${isActive ? 'active' : ''}`}
                      >
                        <TuneIcon size={15} style={{ marginRight: '8px' }} />
                        <span>Schedule</span>
                      </NavLink>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Sponsors */}
            {canAccessSponsors && (
              <div className="fc-module-block">
                <NavLink
                  to="/sponsors"
                  data-nav-tip="Sponsors"
                  className={({ isActive }) => `fc-nav-item ${isActive ? 'active' : ''}`}
                >
                  <StarIcon size={17} style={{ marginRight: '8px' }} />
                  <span>Sponsors</span>
                </NavLink>
              </div>
            )}

            {/* Communications */}
            {canAccessComms && (
              <div className="fc-module-block">
                <NavLink
                  to="/chat"
                  data-nav-tip="Communications"
                  className={({ isActive }) => `fc-nav-item ${isActive ? 'active' : ''}`}
                >
                  <InboxIcon size={17} style={{ marginRight: '8px' }} />
                  <span>Communications</span>
                </NavLink>
              </div>
            )}

            {/* Guests & Hospitality */}
            {canAccessGuests && (
              <div className="fc-module-block">
                <NavLink
                  to="/guests"
                  data-nav-tip="Guests & Hospitality"
                  className={({ isActive }) => `fc-nav-item ${isActive ? 'active' : ''}`}
                >
                  <PersonIcon size={17} style={{ marginRight: '8px' }} />
                  <span>Guests & Hospitality</span>
                </NavLink>
              </div>
            )}

            {/* Analytics */}
            {canAccessAnalytics && (
              <div className="fc-module-block">
                <NavLink
                  to="/analytics"
                  data-nav-tip="Analytics"
                  className={({ isActive }) => `fc-nav-item ${isActive ? 'active' : ''}`}
                >
                  <InsightsIcon size={17} style={{ marginRight: '8px' }} />
                  <span>Analytics</span>
                </NavLink>
              </div>
            )}

            {/* Audience */}
            {canAccessAudience && (
              <div className="fc-module-block">
                <div
                  className={`fc-module-toggle ${isAudienceActive ? 'is-active-module' : ''}`}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 0 }}
                >
                  <NavLink
                    to={audienceHomeRoute}
                    end
                    data-nav-tip="Audience"
                    className={() => `fc-nav-item ${(canViewRoster && (currentPath === '/audience' || currentPath === '/registration')) ? 'active' : ''}`}
                    style={{ flex: 1, padding: '7px 10px', background: 'transparent', border: 'none', textDecoration: 'none', display: 'flex', alignItems: 'center' }}
                    onClick={() => {
                      if (!openModules.audience) {
                        setOpenModules(prev => ({ ...prev, audience: true }));
                      }
                    }}
                  >
                    <ConfirmationNumberIcon size={17} style={{ marginRight: '8px', color: 'var(--fc-brand-text)' }} />
                    <span className="fc-toggle-title" style={{ color: 'var(--fc-brand-text)', fontWeight: 700 }}>Audience</span>
                  </NavLink>
                  <button
                    type="button"
                    aria-label="Show or hide the submenu"
                    className="fc-toggle-actions"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      toggleModule('audience');
                    }}
                    style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '8px 10px', display: 'flex', alignItems: 'center' }}
                    aria-expanded={openModules.audience}
                  >
                    <ChevronIcon isOpen={openModules.audience} />
                  </button>
                </div>
                {openModules.audience && (
                  <div className="fc-sub-nav">
                    {canAccessRegistration && (
                      <NavLink
                        to="/registration/add"
                        data-nav-tip="Registration"
                        className={({ isActive }) => `fc-nav-item ${isActive || currentPath === '/registration/add' || currentPath.startsWith('/registration/assign-qr') || currentPath.startsWith('/registration/lost-badge') ? 'active' : ''}`}
                      >
                        <AddIcon size={15} style={{ marginRight: '8px' }} />
                        <span>Registration</span>
                      </NavLink>
                    )}
                    {canAccessAttendance && (
                      <NavLink
                        to="/attendance"
                        data-nav-tip="Attendance"
                        className={({ isActive }) => `fc-nav-item ${isActive || currentPath.startsWith('/attendance') ? 'active' : ''}`}
                      >
                        <QrCodeScannerIcon size={15} style={{ marginRight: '8px' }} />
                        <span>Attendance</span>
                      </NavLink>
                    )}
                    {canAccessVoting && (
                      <NavLink
                        to="/voting"
                        data-nav-tip="Voting"
                        className={({ isActive }) => `fc-nav-item ${isActive || currentPath.startsWith('/voting') ? 'active' : ''}`}
                      >
                        <HowToVoteIcon size={15} style={{ marginRight: '8px' }} />
                        <span>Voting</span>
                      </NavLink>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Marketing */}
            {canAccessMarketing && (
              <div className="fc-module-block">
                <button
                  type="button"
                  data-nav-tip="Marketing"
                  className={`fc-module-toggle ${isMarketingActive ? 'is-active-module' : ''}`}
                  onClick={() => toggleModule('marketing')}
                  aria-expanded={openModules.marketing}
                >
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <TrophyIcon size={17} style={{ marginRight: '8px' }} />
                    <span className="fc-toggle-title">Marketing</span>
                  </div>
                  <div className="fc-toggle-actions">
                    <ChevronIcon isOpen={openModules.marketing} />
                  </div>
                </button>
                {openModules.marketing && (
                  <div className="fc-sub-nav">
                    {canAccessMarketingButtons && (
                      <NavLink
                        to="/submission-buttons"
                        data-nav-tip="Submission Buttons"
                        className={({ isActive }) => `fc-nav-item ${isActive ? 'active' : ''}`}
                      >
                        <OpenInNewIcon size={15} style={{ marginRight: '8px' }} />
                        <span>Submission Buttons</span>
                      </NavLink>
                    )}
                    {canAccessLaurel && (
                      <NavLink
                        to="/laurel"
                        data-nav-tip="Laurel Studio"
                        className={({ isActive }) => `fc-nav-item ${isActive ? 'active' : ''}`}
                      >
                        <TrophyIcon size={15} style={{ marginRight: '8px' }} />
                        <span>Laurel Studio</span>
                      </NavLink>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* ── SETTINGS: pinned to the bottom of the sidebar, just above the user footer ── */}
        {(canAccessSettings || canAccessAudienceSettings || canManagePassTemplates) && (
          <div style={{ marginTop: 'auto', paddingTop: '12px' }}>
            <div className="fc-section-divider"></div>
            <div className="fc-module-block" style={{ marginTop: '4px' }}>
              <button
                type="button"
                data-nav-tip="Settings"
                className={`fc-module-toggle ${isSettingsActive ? 'is-active-module' : ''}`}
                onClick={() => toggleModule('settings')}
                aria-expanded={openModules.settings}
              >
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <SettingsIcon size={17} style={{ marginRight: '8px' }} />
                  <span className="fc-toggle-title">Settings</span>
                </div>
                <div className="fc-toggle-actions">
                  <ChevronIcon isOpen={openModules.settings} />
                </div>
              </button>
              {openModules.settings && (
                <div className="fc-sub-nav">
                  {canAccessSettings && (
                  <NavLink
                    to="/settings/review-stage"
                    data-nav-tip="Review Stage"
                    className={({ isActive }) => `fc-nav-item ${isActive || currentPath.includes('/review-stage') || currentPath.includes('/review-state') ? 'active' : ''}`}
                  >
                    <TuneIcon size={15} style={{ marginRight: '8px' }} />
                    <span>Review Stage</span>
                  </NavLink>
                  )}
                  {canAccessAudienceSettings && (
                    <NavLink
                      to="/settings/audience"
                      data-nav-tip="Audience"
                      className={({ isActive }) => `fc-nav-item ${isActive || currentPath.startsWith('/settings/audience') ? 'active' : ''}`}
                    >
                      <PeopleIcon size={15} style={{ marginRight: '8px' }} />
                      <span>Audience</span>
                    </NavLink>
                  )}
                  {canManagePassTemplates && (
                    <NavLink
                      to="/settings/badges"
                      data-nav-tip="Badges & Passes"
                      className={({ isActive }) => `fc-nav-item ${isActive || currentPath.startsWith('/settings/badges') ? 'active' : ''}`}
                    >
                      <BadgeIcon size={15} style={{ marginRight: '8px' }} />
                      <span>Badges &amp; Passes</span>
                    </NavLink>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </nav>

      {/* User Profile Footer */}
      <div className="fc-user-footer" data-nav-tip={`${displayName} · ${displayRole}`}>
        <div className="fc-avatar" style={{ overflow: 'hidden', position: 'relative' }}>
          {user?.thumbnail_pic || user?.thumbnailPic || user?.thumbnail ? (
            <img
              src={user.thumbnail_pic || user.thumbnailPic || user.thumbnail}
              alt={displayName}
              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
                if (e.currentTarget.nextSibling) {
                  e.currentTarget.nextSibling.style.display = 'flex';
                }
              }}
            />
          ) : null}
          <span style={{ display: (user?.thumbnail_pic || user?.thumbnailPic || user?.thumbnail) ? 'none' : 'flex', width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
            {getInitials(displayName)}
          </span>
        </div>
        {!effectivelyCollapsed && (
          <div className="fc-user-meta">
            <div className="fc-user-name">{displayName}</div>
            <div className="fc-user-role">{displayRole}</div>
          </div>
        )}
        <button
          className="fc-theme-toggle"
          onClick={toggleTheme}
          data-nav-tip={isDark ? "Switch to light theme" : "Switch to dark theme"}
          data-nav-tip-always
          aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
        >
          {isDark ? <LightModeIcon size={18} /> : <DarkModeIcon size={18} />}
        </button>
        <button
          className="fc-logout-btn"
          onClick={logout}
          data-nav-tip="Sign out"
          data-nav-tip-always
          aria-label="Sign out"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
            <polyline points="16 17 21 12 16 7"></polyline>
            <line x1="21" y1="12" x2="9" y2="12"></line>
          </svg>
        </button>
      </div>
      {navTip && (
        <div className={`fc-nav-tip is-${navTip.place}`} role="tooltip" style={{ top: navTip.top, left: navTip.left }}>{navTip.text}</div>
      )}
    </aside>
  );
}
