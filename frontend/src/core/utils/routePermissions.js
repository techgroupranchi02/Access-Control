/**
 * Route Permission Helpers
 * Determines whether a route is accessible for given modules and permissions,
 * and calculates the primary default landing route for any role / persona.
 */

/**
 * Who sees Communications (ADR 0012 Amendment 2): the comms module itself is on and the user can view or send
 * email, or the festival shows the demo pages (their demo tabs need chat:view). Jury and Volunteer have only
 * chat:view, so they don't see it on other festivals.
 * isModuleEnabled(key, exact): exact = true skips the chat/comms alias.
 */
export function canOpenCommunications({ isModuleEnabled, canAccess, demoPages = false }) {
  const on = (key, exact) => (isModuleEnabled ? isModuleEnabled(key, exact) : true);
  if (on('comms', true) && (canAccess('comms.view') || canAccess('comms.publish'))) return true;
  return Boolean(demoPages && (on('chat') || on('comms')) && canAccess('chat.view'));
}

export function checkRouteAccess(pathname, isModuleEnabled, hasPermission, isSuperAdmin, userGroup, { demoPages = false } = {}) {
  if (!pathname || pathname === '/' || pathname === '') return true;
  const isAdmin = Boolean(isSuperAdmin || userGroup === 'admin');
  const canAccess = (perm) => isAdmin || (hasPermission && hasPermission(perm));
  const isModOn = (mod) => isModuleEnabled ? isModuleEnabled(mod) : true;

  // Clean pathname without query parameters
  const path = pathname.split('?')[0].split('#')[0];

  // Dashboard
  if (path.startsWith('/dashboard')) {
    return isModOn('dashboard') && (isAdmin || canAccess('dashboard.view') || canAccess('dashboard.manage'));
  }

  // Submissions & Reviews
  if (path.startsWith('/submissions') || path.startsWith('/review') || path.startsWith('/submission')) {
    return isModOn('submissions') && (isAdmin || canAccess('submission.view') || canAccess('review.view') || canAccess('review.score') || canAccess('jury.submit_ballot'));
  }

  // Team
  if (path.startsWith('/team')) {
    return isModOn('team') && (isAdmin || canAccess('team.view') || canAccess('team.manage'));
  }

  // Payouts / Payments
  if (path.startsWith('/payouts') || path.startsWith('/payments')) {
    return (isModOn('payouts') || isModOn('payments')) && (isAdmin || canAccess('payouts.view') || canAccess('payment.view'));
  }

  // Audience Settings
  if (path.startsWith('/settings/audience')) {
    return isModOn('audience') && (isAdmin || canAccess('audience.manage_settings') || canAccess('audience.manage_categories') || canAccess('audience.manage_screenings'));
  }

  // General Settings & Review Stages
  if (path.startsWith('/settings') || path.startsWith('/setting')) {
    return isModOn('settings') && (isAdmin || canAccess('settings.view') || canAccess('settings.manage'));
  }

  // Tasks & Schedule
  if (path.startsWith('/tasks') || path.startsWith('/schedule') || path.startsWith('/calendar')) {
    return (isModOn('tasks') || isModOn('schedule')) && (isAdmin || canAccess('task.view') || canAccess('schedule.view') || canAccess('calendar.view'));
  }

  // Audience: Attendance
  if (path.startsWith('/attendance')) {
    return isModOn('audience') && (isAdmin || canAccess('attendance.view') || canAccess('attendance.scan_checkin') || canAccess('audience.view'));
  }

  // Audience: Voting
  if (path.startsWith('/voting') || path.startsWith('/vote')) {
    return isModOn('audience') && (isAdmin || canAccess('voting.view_results') || canAccess('voting.vote') || canAccess('audience.view'));
  }

  // Audience delegate list + Bulk QR stock: needs the full-roster permission (not desk volunteers)
  if (path.startsWith('/audience') || path.startsWith('/registration/bulk-qr')) {
    return isModOn('audience') && (isAdmin || canAccess('registration.view_roster'));
  }

  // Audience: Registration desk (spot registration, Assign QR, edit)
  if (path.startsWith('/registration')) {
    return isModOn('audience') && (isAdmin || canAccess('registration.view') || canAccess('registration.create') || canAccess('audience.view'));
  }

  // Guests
  if (path.startsWith('/guests')) {
    return isModOn('guests') && (isAdmin || canAccess('guest.view'));
  }

  // Sponsors
  if (path.startsWith('/sponsors')) {
    return isModOn('sponsors') && (isAdmin || canAccess('sponsors.view'));
  }

  // Comms / Chat
  if (path.startsWith('/chat') || path.startsWith('/comms')) {
    return canOpenCommunications({ isModuleEnabled, canAccess, demoPages });
  }

  return true;
}

/**
 * Where to send a user after sign-in / festival switch / access denied.
 * `dashboardReady`: the Dashboard has content for this festival (the demo overview, festival config `demo.dashboard`).
 * Until the real overview exists, the Dashboard is a "Coming soon" placeholder, so admins land on the first real module.
 */
// demoPages: the festival shows the demo-data pages (Schedule, Guests, Communications…); otherwise they say "Coming soon"
// and are never the landing page (ADR 0011 Amendment 2).
export function getPrimaryAccessibleRoute(isModuleEnabled, hasPermission, isSuperAdmin, userGroup, { dashboardReady = false, demoPages = false } = {}) {
  const isAdmin = Boolean(isSuperAdmin || userGroup === 'admin');
  const canAccess = (perm) => isAdmin || (hasPermission && hasPermission(perm));
  const isModOn = (mod) => isModuleEnabled ? isModuleEnabled(mod) : true;

  // 1. Admin: Dashboard (when it has content) -> Submissions -> Audience -> Schedule -> Team
  if (isAdmin) {
    if (dashboardReady && isModOn('dashboard') && canAccess('dashboard.view')) return '/dashboard';
    if (isModOn('submissions')) return '/submissions';
    if (isModOn('audience')) return '/audience';
    if (demoPages && (isModOn('tasks') || isModOn('schedule'))) return '/schedule';
    if (isModOn('team')) return '/team';
    return '/dashboard';
  }

  // 2. Jury: prefer Submissions
  if (userGroup === 'jury' || userGroup === 'judge' || canAccess('review.score') || canAccess('jury.submit_ballot')) {
    if (isModOn('submissions') && (canAccess('submission.view') || canAccess('review.view') || canAccess('review.score') || canAccess('jury.submit_ballot'))) {
      return '/submissions';
    }
  }

  // 3. Submissions (if permitted for any role)
  if (isModOn('submissions') && (canAccess('submission.view') || canAccess('review.view'))) {
    return '/submissions';
  }

  // 4. Audience & Voting (Volunteer, Operations, Registration Desk)
  if (isModOn('audience')) {
    if (canAccess('registration.view_roster')) return '/audience';
    if (canAccess('registration.create')) return '/registration/add';
    if (canAccess('attendance.view')) return '/attendance';
    if (canAccess('voting.view_results')) return '/voting';
    if (canAccess('registration.view')) return '/registration/assign-qr';
  }

  // 5. Tasks & Schedule
  if (demoPages && (isModOn('tasks') || isModOn('schedule')) && (canAccess('schedule.view') || canAccess('task.view') || canAccess('calendar.view'))) {
    return '/schedule';
  }

  // 6. Payouts
  if ((isModOn('payouts') || isModOn('payments')) && (canAccess('payouts.view') || canAccess('payment.view'))) {
    return '/payouts';
  }

  // 7. Team
  if (isModOn('team') && canAccess('team.view')) {
    return '/team';
  }

  // 8. Guests
  if (demoPages && isModOn('guests') && canAccess('guest.view')) {
    return '/guests';
  }

  // 9. Comms
  if (demoPages && (isModOn('comms') || isModOn('chat')) && canAccess('chat.view')) {
    return '/chat';
  }

  // 10. Settings
  if (isModOn('settings') && (canAccess('settings.view') || canAccess('settings.manage'))) {
    return '/settings';
  }

  // Default fallback
  if (isModOn('audience') && canAccess('registration.view_roster')) return '/audience';
  return '/dashboard';
}

