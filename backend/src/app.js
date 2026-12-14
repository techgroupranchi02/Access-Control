/**
 * Access Control System — Express Application Entry Point
 * 
 * Config-driven, plugin-based architecture.
 * Core routes are registered statically.
 * Plugin routes are discovered and registered dynamically from the database.
 */

const express = require('express');
const cookieParser = require('cookie-parser');
const env = require('./config/environment');
const { testConnection } = require('./config/database');
const { loadPlugins } = require('./config/pluginLoader');
const { securityHeaders, corsPolicy, permissionsPolicy } = require('./core/middleware/security.middleware');
const { generalLimiter } = require('./core/middleware/rateLimiter.middleware');

// Route imports
const authRoutes = require('./core/routes/auth.routes');
const festivalRoutes = require('./core/routes/festival.routes');
const submissionRoutes = require('./core/routes/submission.routes');
const teamRoutes = require('./core/routes/team.routes');
const adminRoutes = require('./core/routes/admin.routes');
const saasAdminRoutes = require('./core/routes/saasAdmin.routes');
const {
  reviewRouter,
  calendarRouter,
  tasksRouter,
  departmentsRouter,
  guestsRouter,
  chatRouter,
  commsRouter,
  commsPublicRouter,
  sponsorsRouter,
  payoutsRouter,
  settingsRouter,
  discountsRouter,
} = require('./core/routes/modules.routes');
const {
  audienceRouter,
  attendanceRouter,
  votingRouter,
  registrationRouter,
  publicVoteRouter,
  publicRegistrationRouter,
} = require('./core/routes/audience.routes');
const { kashishSyncRouter } = require('./core/routes/kashish-sync.routes');
const { passTemplatesRouter } = require('./core/routes/pass-templates.routes');
const { authenticate } = require('./core/middleware/auth.middleware');
const { requirePermission, requireEventId, requireFestivalMember } = require('./core/middleware/permission.middleware');
const { getModuleSettings, updateModuleSettings } = require('./core/controllers/moduleSettings.controller');

const app = express();

// Trust reverse proxy (Nginx) for HTTPS headers
app.set('trust proxy', 1);

// ── Global Middleware ────────────────────────────────────────────────
app.use(securityHeaders());
app.use(corsPolicy());
app.use(permissionsPolicy());
app.use(generalLimiter);
// Per-card PDF jobs carry the card markup: a larger body, for this path only
app.use('/api/registration/qr/card-pdfs', express.json({ limit: '40mb' }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// ── Health Check ─────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Core & Module Routes ─────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/v1/auth', authRoutes.v1Router); // Google OAuth callback only (registered redirect URI)
app.use('/api/events', festivalRoutes);
app.use('/api/submissions', submissionRoutes);
app.use('/api/team', teamRoutes);
app.use('/api/admin/saas', saasAdminRoutes);
app.use('/api/admin', adminRoutes);

// Generic Module Settings Engine (Format B)
const moduleSettingsRouter = express.Router();
moduleSettingsRouter.use(authenticate, requireEventId, requireFestivalMember);
moduleSettingsRouter.get('/:moduleKey/settings', (req, res, next) => {
  const permKey = `${req.params.moduleKey}:manage`;
  requirePermission(permKey)(req, res, (err) => {
    if (err) return next(err);
    getModuleSettings(req, res);
  });
});
moduleSettingsRouter.put('/:moduleKey/settings', (req, res, next) => {
  const permKey = `${req.params.moduleKey}:manage`;
  requirePermission(permKey)(req, res, (err) => {
    if (err) return next(err);
    updateModuleSettings(req, res);
  });
});
app.use('/api/modules', moduleSettingsRouter);

// Declarative Module Routes
app.use('/api/reviews', reviewRouter);
app.use('/api/calendar', calendarRouter);
app.use('/api/tasks', tasksRouter);
app.use('/api/departments', departmentsRouter);
app.use('/api/guests', guestsRouter);
app.use('/api/chat', chatRouter);
app.use('/api/comms', commsRouter);
app.use('/api/sponsors', sponsorsRouter);
app.use('/api/payouts', payoutsRouter);
app.use('/api/discounts', discountsRouter);
app.use('/api/settings', settingsRouter);

// Audience Add-on Module Routes
app.use('/api/audience', audienceRouter);
app.use('/api/attendance', attendanceRouter);
app.use('/api/voting', votingRouter);
app.use('/api/registration', registrationRouter);
app.use('/api/public/comms', commsPublicRouter); // unsubscribe page (ADR 0012 Amendment 1)
app.use('/api/public/vote', publicVoteRouter);
app.use('/api/public', publicRegistrationRouter);
app.use('/api/kashish-sync', kashishSyncRouter);
app.use('/api/pass-templates', passTemplatesRouter);



// ── Start Server ─────────────────────────────────────────────────────
async function start() {
  // Test database connection
  const dbConnected = await testConnection();
  if (!dbConnected) {
    console.error('[App] Cannot start without database. Exiting.');
    process.exit(1);
  }

  // Dynamically load and register plugin routes
  await loadPlugins(app);

  // ── Error Handler ────────────────────────────────────────────────────
  // Generic error handler — no sensitive info exposed to client
  app.use((err, req, res, next) => {
    console.error('[App] Unhandled error:', err.message);
    res.status(500).json({ error: 'An internal server error occurred.' });
  });

  // ── 404 Handler ──────────────────────────────────────────────────────
  app.use((req, res) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  // Listen on 127.0.0.1 for security (not 0.0.0.0)
  const host = env.nodeEnv === 'production' ? '0.0.0.0' : '127.0.0.1';
  app.listen(env.port, host, () => {
    console.log(`\n[App] ══════════════════════════════════════════`);
    console.log(`[App] Access Control System running`);
    console.log(`[App] Environment: ${env.nodeEnv}`);
    console.log(`[App] URL: http://${host}:${env.port}`);
    console.log(`[App] Frontend: ${env.frontendUrl}`);
    console.log(`[App] ══════════════════════════════════════════\n`);
    // Pull Kashish votes automatically while any voting window is open (docs/adr/0003)
    require('./core/services/kashishSyncScheduler').startKashishAutoSync();
    require('./core/services/logRetention.service').startLogRetention();
    // Send queued Communications emails (docs/adr/0012)
    require('./core/services/commsSend.service').startCommsSender();
  });
}

start().catch((err) => {
  console.error('[App] Failed to start:', err.message);
  process.exit(1);
});

module.exports = app;
