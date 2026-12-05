/**
 * Audience Module Routes
 * 
 * Defines protected API endpoints for festival staff (Admin, Volunteer, Jury)
 * and public endpoints for mobile voters scanning projected screen QR codes.
 */

const express = require('express');
const { authenticate } = require('../middleware/auth.middleware');
const { requirePermission, requireAnyPermission, requireModule, requireEventId, requireFestivalMember } = require('../middleware/permission.middleware');

// Settings › Audience › Screenings: full audience settings, or Manage Screenings alone (e.g. a Volunteer Manager group)
const canManageScreenings = requireAnyPermission(['audience:manage_settings', 'audience:manage_screenings']);
const audienceController = require('../controllers/audience.controller');
const venueEntriesController = require('../controllers/venueEntries.controller');
const attendanceExportController = require('../controllers/attendanceExport.controller');
const {
  publicVoteIpLimiter,
  publicVoteBadgeLimiter,
  publicVoteReadLimiter,
  staffCredentialLimiter,
  lostBadgeLimiter,
} = require('../middleware/rateLimiter.middleware');

// ── 1. Audience Settings & Categories Router (/api/audience) ─────────────────
const audienceRouter = express.Router();
audienceRouter.use(authenticate, requireEventId, requireFestivalMember);
audienceRouter.use(requireModule('audience'));

audienceRouter.get('/categories', requirePermission('audience:view'), audienceController.listCategories);
audienceRouter.post('/categories', requirePermission('audience:manage_categories'), audienceController.createCategory);
audienceRouter.put('/categories/:id', requirePermission('audience:manage_categories'), audienceController.updateCategory);
audienceRouter.delete('/categories/:id', requirePermission('audience:manage_categories'), audienceController.deleteCategory);

audienceRouter.get('/venues', requirePermission('audience:view'), audienceController.listVenues);
audienceRouter.get('/settings', requirePermission('audience:view'), audienceController.getAudienceSettings);
audienceRouter.put('/settings', requirePermission('audience:manage_settings'), audienceController.updateAudienceSettings);
audienceRouter.put('/settings/attendance-window', canManageScreenings, audienceController.updateAttendanceWindow);
audienceRouter.get('/registration-form', requirePermission('audience:view'), audienceController.getRegistrationFormSchema);
audienceRouter.put('/registration-form', requirePermission('audience:manage_settings'), audienceController.saveRegistrationFormSchema);

audienceRouter.get('/screenings', requirePermission('audience:view'), audienceController.listScreeningBlocks);
audienceRouter.get('/screenings/kashish-movies', canManageScreenings, audienceController.listKashishMoviesForSchedule);
audienceRouter.post('/screenings/kashish-movies/import', canManageScreenings, audienceController.importKashishMovies);
audienceRouter.post('/screenings', canManageScreenings, audienceController.createScreeningBlock);
audienceRouter.put('/screenings/:id', canManageScreenings, audienceController.updateScreeningBlock);
audienceRouter.delete('/screenings/:id', canManageScreenings, audienceController.deleteScreeningBlock);
audienceRouter.post('/screenings/:id/open-voting', requirePermission('voting:control_window'), audienceController.openVotingWindow);
audienceRouter.post('/screenings/:id/close-voting', requirePermission('voting:control_window'), audienceController.closeVotingWindow);

// ── 2. Attendance & Check-in Router (/api/attendance) ─────────────────────────
const attendanceRouter = express.Router();
attendanceRouter.use(authenticate, requireEventId, requireFestivalMember);
attendanceRouter.use(requireModule('audience'));

attendanceRouter.post('/scan', requirePermission('attendance:scan_checkin'), staffCredentialLimiter, audienceController.performScreeningCheckin);
attendanceRouter.get('/logs', requirePermission('attendance:view'), audienceController.listAttendance);
// Venue entries (a venue and a time, no show): imported festease gate check-ins (docs/adr/0010)
attendanceRouter.get('/venue-entries', requirePermission('attendance:view'), venueEntriesController.listVenueEntries);
attendanceRouter.get('/venue-entries/export', requirePermission('attendance:export'), venueEntriesController.exportVenueEntries);
// Downloads: a summary of every show (CSV or PDF) and one show's check-ins (CSV)
attendanceRouter.get('/shows/summary/export', requirePermission('attendance:export'), attendanceExportController.exportShowSummary);
attendanceRouter.get('/shows/:showId/export', requirePermission('attendance:export'), attendanceExportController.exportShowCheckins);

// ── 3. Voting & Results Router (/api/voting) ──────────────────────────────────
const votingRouter = express.Router();
votingRouter.use(authenticate, requireEventId, requireFestivalMember);
votingRouter.use(requireModule('audience'));

votingRouter.get('/leaderboard', requirePermission('voting:view_results'), audienceController.getVotingLeaderboard);
votingRouter.get('/leaderboard/export', requirePermission('voting:view_results'), audienceController.exportVotingLeaderboard);
votingRouter.get('/flagged', requirePermission('voting:audit_fraud'), audienceController.listFlaggedVotes);
votingRouter.post('/void-vote', requirePermission('voting:audit_fraud'), audienceController.voidVote);
votingRouter.post('/approve-results', requirePermission('voting:control_window'), audienceController.approveResults);
votingRouter.get('/approval-status', requirePermission('voting:view_results'), audienceController.getApprovalStatus);

// ── 4. Registration & Badges Router (/api/registration) ───────────────────────
const registrationRouter = express.Router();
registrationRouter.use(authenticate, requireEventId, requireFestivalMember);
registrationRouter.use(requireModule('audience'));

registrationRouter.get('/attendees', requirePermission('registration:view'), audienceController.listAttendees);
registrationRouter.get('/attendees/:id', requirePermission('registration:view'), audienceController.getAttendee);
registrationRouter.post('/attendees', requirePermission('registration:create'), audienceController.registerAttendee);
registrationRouter.put('/attendees/:id', requirePermission('registration:create'), audienceController.updateAttendee);
registrationRouter.post('/attendees/:id/issue-qr', requirePermission('registration:create'), audienceController.issueAttendeeQrCode);
registrationRouter.post('/attendees/:id/assign-qr', requirePermission('registration:create'), audienceController.assignAttendeeQR);
registrationRouter.post('/attendees/:id/revoke-qr', requirePermission('registration:create'), audienceController.revokeAttendeeQrCode);
// Lost Badge tab (desk): checks the last 4 mobile digits, then marks the delegate's badge lost (ADR 0001, Amendment 2)
registrationRouter.post('/attendees/:id/verify-phone', requirePermission('registration:create'), lostBadgeLimiter, audienceController.verifyLostBadgePhone);
registrationRouter.post('/attendees/:id/report-lost', requirePermission('registration:create'), lostBadgeLimiter, audienceController.reportLostBadge);
// Bulk badge stock + bulk import belong to the full Audience page (registration.view_roster), not desk volunteers
registrationRouter.post('/bulk-import', requirePermission('registration:view_roster'), audienceController.bulkImportAttendees);
registrationRouter.post('/qr/bulk-generate', requirePermission('registration:view_roster'), audienceController.bulkGenerateQRs);
registrationRouter.get('/qr/pool', requirePermission('registration:view_roster'), audienceController.getQRPool);
// Badge print history: every print dialog (Bulk QR, Audience, Assign QR desk) checks and records it (ADR 0005, Amendment 3)
registrationRouter.post('/qr/print-status', requirePermission('registration:view'), audienceController.getQrPrintStatus);
registrationRouter.post('/qr/print-log', requirePermission('registration:view'), audienceController.logQrPrints);
// One PDF per card, as a ZIP (same permission as printing)
registrationRouter.post('/qr/card-pdfs', requirePermission('registration:view'), audienceController.downloadCardPdfs);
registrationRouter.get('/qr/check/:code', requirePermission('registration:view'), staffCredentialLimiter, audienceController.checkQRCode);

// ── 5. Public Mobile Voter Router (/api/public/vote) [No Staff Auth] ──────────
const publicVoteRouter = express.Router();
// Credential rate limits count failed attempts only, per IP and per badge (docs/adr/0001)
publicVoteRouter.get('/:token', publicVoteReadLimiter, audienceController.getPublicScreeningVoteData);
publicVoteRouter.post('/:token/submit', publicVoteIpLimiter, publicVoteBadgeLimiter, audienceController.submitAudienceVote);

// ── 6. Public Registration & Reviews Router (/api/public) [No Auth] ───────────
const publicRegistrationRouter = express.Router();
publicRegistrationRouter.get('/registration-status', audienceController.getPublicRegistrationStatus);
// Approved Audience Choice results (big screen + Kashish app); 403 until approved (docs/adr/0003)
publicRegistrationRouter.get('/results/:eventId', publicVoteReadLimiter, audienceController.getPublicResults);
publicRegistrationRouter.get('/registration-form-schema', audienceController.getPublicRegistrationFormSchema);

// Phase 7: Public Film Catalog & Delegate Reviews
publicRegistrationRouter.get('/films', audienceController.listFestivalFilms);
publicRegistrationRouter.get('/films/:filmId/reviews', audienceController.listPublicFilmReviews);
publicRegistrationRouter.post('/films/:filmId/reviews', audienceController.submitDelegateReview);

// ── 7. Delegate Reviews Moderation Router (/api/audience/reviews) ─────────────
audienceRouter.get('/reviews/moderation', requirePermission('audience:view'), audienceController.listModerationReviews);
audienceRouter.put('/reviews/:id/moderate', requirePermission('audience:view'), audienceController.moderateDelegateReview);
audienceRouter.delete('/reviews/:id', requirePermission('audience:view'), audienceController.deleteDelegateReview);

module.exports = {
  audienceRouter,
  attendanceRouter,
  votingRouter,
  registrationRouter,
  publicVoteRouter,
  publicRegistrationRouter
};
