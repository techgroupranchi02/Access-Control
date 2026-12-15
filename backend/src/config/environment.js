/**
 * Environment Configuration
 * Loads environment variables and provides secure secret resolution.
 * 
 * Secret resolution order: env var → local file → ephemeral random (with warning)
 */

const dotenv = require('dotenv');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/** A whole number from .env, 0 or more; unset or not a number gives the default. */
function intSetting(key, fallback) {
  const n = parseInt(process.env[key], 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/**
 * Resolves a secret value using a multi-tiered fallback strategy.
 * 1. Environment variable
 * 2. Local file (e.g., jwt_secret.txt)
 * 3. Ephemeral random value + severe warning
 * 
 * @param {string} envKey - Environment variable name
 * @param {string} fileName - Local file name for fallback
 * @returns {string} The resolved secret
 */
function resolveSecret(envKey, fileName) {
  // Tier 1: Environment variable
  if (process.env[envKey]) {
    return process.env[envKey];
  }

  // Tier 2: Local file
  const filePath = path.resolve(__dirname, '../../', fileName);
  if (fs.existsSync(filePath)) {
    return fs.readFileSync(filePath, 'utf-8').trim();
  }

  // Tier 3: Ephemeral random value
  console.warn(
    `[SECURITY WARNING] ${envKey} not set. Generating ephemeral secret. ` +
    `This instance is isolated and sessions will not survive restarts. ` +
    `Set ${envKey} in .env for production!`
  );
  return crypto.randomBytes(32).toString('hex');
}

const FREECOMERS_API_URL = (
  process.env.FREECOMERS_API_URL ||
  ((process.env.FRONTEND_URL || '').includes('autovertest.com')
    ? 'https://api.autovertest.com'
    : 'https://api.freecomers.com')
).replace(/\/$/, '');

// Public Freecomers website (festival pages, delegate pass): next.autovertest.com on dev/staging
const FREECOMERS_SITE_URL = (
  process.env.FREECOMERS_SITE_URL ||
  ((process.env.FRONTEND_URL || '').includes('autovertest.com')
    ? 'https://next.autovertest.com'
    : 'https://freecomers.com')
).replace(/\/$/, '');

const env = {
  // Application
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.APP_PORT, 10) || 4000,
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',

  // Database
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT, 10) || 3306,
    database: process.env.DB_DATABASE || 'access_control_database',
    user: process.env.DB_USERNAME || 'root',
    // TODO(security): Create a dedicated DB user with restricted permissions for production.
    // Using root is acceptable only for development.
    password: process.env.DB_PASSWORD || '',
  },

  // JWT
  jwtSecret: resolveSecret('JWT_SECRET_KEY', 'jwt_secret.txt'),
  jwtExpiresIn: '24h',
  // Lifetime when the user ticks "Remember me" on the login page
  jwtRememberExpiresIn: '30d',

  // Google OAuth
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleRedirectUrl: process.env.GOOGLE_REDIRECT_URL || 'https://apiffestiplus.freecomers.com/api/v1/auth/google/callback',

  // Cookie
  cookieName: '__Host-access-token',
  cookieSecure: process.env.NODE_ENV === 'production',
  cookieSameSite: 'lax',

  // Freecomers Laravel API for this environment: media URLs, login fallback, admin-panel JWT
  // verification (docs/adr/0002). Set FREECOMERS_API_URL; otherwise it follows the environment
  // family of FRONTEND_URL (autovertest = dev/staging, anything else = production).
  freecomersApiUrl: FREECOMERS_API_URL,
  freecomersAdminApiUrl: process.env.FREECOMERS_ADMIN_API_URL
    ? process.env.FREECOMERS_ADMIN_API_URL.replace(/\/$/, '')
    : FREECOMERS_API_URL,

  freecomersSiteUrl: FREECOMERS_SITE_URL,

  // Outgoing email (same keys as the Freecomers Laravel .env). Without MAIL_HOST no email is sent.
  mail: {
    host: process.env.MAIL_HOST || '',
    port: parseInt(process.env.MAIL_PORT, 10) || 587,
    username: process.env.MAIL_USERNAME || '',
    password: process.env.MAIL_PASSWORD || '',
    encryption: (process.env.MAIL_ENCRYPTION || '').toLowerCase(), // 'ssl' | 'tls' | ''
    fromAddress: process.env.MAIL_FROM_ADDRESS || process.env.MAIL_USERNAME || '',
    fromName: process.env.MAIL_FROM_NAME || 'FestiPlus'
  },

  // Communications email (docs/adr/0012-communications-email.md)
  comms: {
    // The mail account (Amazon SES) is shared with the Freecomers site, so Communications keeps to half of its limits
    // (ADR 0012 Amendment 2). The defaults are half of the SES sandbox limits (1/s, 200 a day); raise them to half of
    // the account's real limits once SES production access is granted.
    // Emails sent per second by the background sender (commsSend.service.js)
    sendRatePerSec: Math.min(Math.max(parseFloat(process.env.COMMS_SEND_RATE_PER_SEC) || 0.5, 0.2), 50),
    // Emails all festivals together may queue in a rolling 24 hours; 0 = no cap
    dailyLimitTotal: intSetting('COMMS_DAILY_LIMIT_TOTAL', 100),
    // Emails one festival may queue in a rolling 24 hours; 0 = no cap (default: the total cap)
    dailyLimitPerEvent: intSetting('COMMS_DAILY_LIMIT_PER_EVENT', intSetting('COMMS_DAILY_LIMIT_TOTAL', 100)),
    // Addresses not linked to the festival one festival may email in a rolling 24 hours; 0 = no cap
    unlinkedDailyLimit: intSetting('COMMS_UNLINKED_DAILY_LIMIT', 100),
    // Attachments per email (ADR 0012 Amendment 3; suggested answer to the plan's open question 17). Every copy
    // carries the files, so keep them small. At least 1 file and 1 MB; at most 10 MB (mail providers' limits).
    attachmentMaxFiles: Math.max(intSetting('COMMS_ATTACHMENT_MAX_FILES', 5), 1),
    attachmentMaxBytes: Math.min(Math.max(intSetting('COMMS_ATTACHMENT_MAX_MB', 7), 1), 10) * 1024 * 1024,
    // Most recipients one email can have (owner decision 14 Dec 2026: 100 by default)
    maxRecipientsPerMessage: Math.max(parseInt(process.env.COMMS_MAX_RECIPIENTS_PER_MESSAGE, 10) || 100, 1),
    // Dev and staging: every email goes to this inbox instead (the real address goes in the subject), because their
    // databases hold copies of real people. Leave unset only in production.
    redirectAllTo: (process.env.COMMS_REDIRECT_ALL_TO || '').trim().toLowerCase()
  },

  // Kashish External Votes API
  // No fallback: the key must come from .env (the old fallback was published in Kashish's docs)
  kashishApiKey: process.env.KASHISH_API_KEY || '',
  kashishApiUrl: process.env.KASHISH_API_URL || 'https://kashish-admin.vercel.app/api/v1/votes',
  kashishMoviesApiUrl: process.env.KASHISH_MOVIES_API_URL || '',  // default: KASHISH_API_URL with /votes -> /movies
  // Minutes between automatic full Kashish syncs (the rest use updatedSince); 0 = only on "Sync now"
  // Default time zone for festival show times (IANA, e.g. "Asia/Kolkata") when a festival has none set in
  // Settings › Audience › Screenings. Unset = the server's own zone. showWindows.service.js
  festivalTimeZone: (process.env.FESTIVAL_TIMEZONE || '').trim() || null,
  kashishFullSyncIntervalMin: Number.isFinite(parseInt(process.env.KASHISH_FULL_SYNC_INTERVAL_MIN, 10)) ? Math.max(parseInt(process.env.KASHISH_FULL_SYNC_INTERVAL_MIN, 10), 0) : 60,
  // Kashish sync log retention (API review D8): days to keep (0 = never trim) and runs always kept per festival
  kashishSyncLogRetentionDays: Number.isFinite(parseInt(process.env.KASHISH_SYNC_LOG_RETENTION_DAYS, 10)) ? Math.max(parseInt(process.env.KASHISH_SYNC_LOG_RETENTION_DAYS, 10), 0) : 90,
  kashishSyncLogKeepPerEvent: Number.isFinite(parseInt(process.env.KASHISH_SYNC_LOG_KEEP_PER_EVENT, 10)) ? Math.max(parseInt(process.env.KASHISH_SYNC_LOG_KEEP_PER_EVENT, 10), 0) : 50,
  // Festivals (event ids, comma separated) whose Submissions module shows demo films for presentations. The
  // browser then answers Submissions / Reviews / Flags calls from frontend/src/core/demo/submissions and never writes
  // them to the database (docs/adr/0011-demo-data-layer.md). Dev only; leave unset in production.
  demoSubmissionsEventIds: (process.env.DEMO_SUBMISSIONS_EVENT_IDS || '').split(',').map((v) => parseInt(v.trim(), 10)).filter(Number.isFinite),
  // Festivals whose Dashboard shows the demo festival overview (built from the demo pages' data, ADR 0011). Dev only.
  demoDashboardEventIds: (process.env.DEMO_DASHBOARD_EVENT_IDS || '').split(',').map((v) => parseInt(v.trim(), 10)).filter(Number.isFinite),
  // Presentation pages with demo data (Schedule, Tasks Board, Sponsors, Guests, Communications, Discovery, Analytics):
  // shown only for these festivals; every other festival sees "Coming soon" (ADR 0011 Amendment 2). Never set in production.
  demoPagesEventIds: (process.env.DEMO_PAGES_EVENT_IDS || '').split(',').map((v) => parseInt(v.trim(), 10)).filter(Number.isFinite),
  // Festivals that get the new page look on real-data pages (Voting, Attendance, Registration, Payouts, Team) while it
  // is tried out (docs/design.md § 7.10). Event ids, comma separated; unset = nobody.
  newLookEventIds: (process.env.NEW_LOOK_EVENT_IDS || '').split(',').map((v) => parseInt(v.trim(), 10)).filter(Number.isFinite),
};

module.exports = env;
