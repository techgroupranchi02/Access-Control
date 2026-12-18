# CLAUDE.md

Guidance for working in this repository.

## Overview
- **FestiPlus**: a multi-tenant film-festival SaaS run by **Freecomers**.
  - Production domains: `ffestiplus.freecomers.com`.
  - Dev and staging domains: `*.autovertest.com`.
- **Monorepo layout**:
  - `backend/`: Express 4, CommonJS, `mysql2/promise` on MySQL (InnoDB, utf8mb4).
  - `frontend/`: React 19 and Vite, ESM, plain `.jsx` with no TypeScript.
  - `Jenkinsfile`: CI/CD.
- **Tests**: there are none. Frontend lint is `npm run lint` (oxlint, `frontend/.oxlintrc.json`). The backend has no linter.

## Commands
```bash
# backend (port 4000)
cd backend && npm run dev          # node src/app.js
npm run migrate                    # migrations/run_all_migrations.js
# no seed: the old demo seeders are archived (seeders/archive/, unsafe on the shared DB)

# frontend (port 5173, proxies /api -> 127.0.0.1:4000)
cd frontend && npm run dev
npm run build
npm run lint
```

## Backend architecture
- **Bootstrap** (`backend/src/app.js`):
  - Middleware order: helmet, CORS allowlist, permissions policy, general rate limiter, JSON body (10mb), cookie-parser.
  - `start()` tests the DB connection, then runs `loadPlugins(app)`, then adds the error and 404 handlers.
- **Route files** live in `backend/src/core/routes/`. The main mounts are:
  - `/api/auth` (`/api/v1/auth` keeps only `GET /google/callback`, the Google OAuth redirect URI), `/api/events`, `/api/submissions`, `/api/team`, `/api/admin/saas`, `/api/admin`.
  - `/api/modules/:moduleKey/settings`, served by the "Format B" settings engine.
  - `modules.routes.js` exports several sub-routers: `/api/reviews`, `/api/calendar`, `/api/tasks`, `/api/departments`, `/api/guests`, `/api/chat`, `/api/sponsors`, `/api/payouts`, `/api/settings`. Every festival router runs `authenticate`, `requireEventId` (400 without a festival) and `requireFestivalMember` (403 for festivals the user isn't on); read the festival with `getEventId(req)` from `core/utils/eventId.js`, never a fixed fallback.
  - `audience.routes.js`: `/api/audience`, `/api/attendance`, `/api/voting`, `/api/registration`, plus the **unauthenticated** `/api/public/vote/:token` and `/api/public/*`.
  - `/api/kashish-sync`.
- **Plugins**:
  - `backend/src/config/pluginLoader.js` reads `modules` rows where `type='custom'` and `plugin_dir` is set.
  - It mounts `src/plugins/<dir>/<dir>.routes.js` at `/api/plugins/<module_key>`.
  - Every plugin must also be registered in `frontend/src/config/pluginRegistry.js`.
- **Modules**:
  - Each module is a row in the `modules` table, with type `core`, `addon` or `custom`.
  - A module is enabled for an event when a row exists in `events_modules`.
  - Pages and permissions live in DB tables, which `src/scripts/sync_specs_to_database.js` keeps in sync.
- **Code layers**:
  - `core/controllers/`: async `(req, res)` functions that call `query()` directly.
  - `core/services/`: shared logic for auth, editions, permissions, scoping, plugins and the Kashish API.

## Auth and permissions
- **JWT**:
  - HS256, signed with `JWT_SECRET_KEY`. Lifetime is 24h, or 30 days when "Remember me" is ticked at login (`jwtExpiresIn` / `jwtRememberExpiresIn` in `config/environment.js`).
  - The `authenticate` middleware (`core/middleware/auth.middleware.js`) checks `Authorization: Bearer` first, then the `__Host-access-token` or `access-token` cookie.
  - The frontend stores the token in `localStorage.authToken`.
- **User types**:
  - **Platform admin**: a row in the `admins` table. Gets `role:'admin'` and `isSuperAdmin:true`. **`admins.id` is not a `users.id`** (users.id 1 is a real person):
    - `req.user` for them has `id: null`, `adminId` and `isFreecomersAdmin` (`auth.middleware.js` › `toRequestUser`). `/auth/me` returns the same.
    - Record who acted with `core/utils/actor.js` (`actorUserId`, `actorAdminId`, `requiredActorUserId`, `logActor`). **Never fall back to a fixed user id such as 1.**
    - Tables that show an actor by name have a nullable `*_admin_id` column (migration 029) and show "Freecomers Admin". See [ADR 0007](docs/adr/0007-freecomers-admin-identity.md).
    - `getProfile` adds a user as festival Admin automatically only when they own the festival. It never falls back from a users id to the admins table, and never makes up an admin (ADR 0007, Amendment 1).
  - **Every request re-checks the account** (`authenticate`): the user must still be able to sign in (`users.status` 1/2) or the admins row must exist; cached 60 s per account. A deactivated account gets 401 and the browser signs out.
  - **Festival users**: rows in the shared `users` table. Access comes from `user_event_groups` (admin, volunteer or jury), event ownership, or approved `film_festivals_claims`.
    - **Who can sign in:** `users.status` 1 (onboarding done) or 2 (email verified, onboarding skipped); 0 (unverified) and 3 (deactivated) can't. Use `canSignInSql()` / `SIGN_IN_STATUSES` from `core/utils/userStatus.js`, never `status = 1`.
    - **Group Config** ([ADR 0009](docs/adr/0009-team-group-config.md)): Team › Group Config (`/team/groups`, `GroupConfig.jsx`, `teamGroups.service.js`). Default groups (Admin, Jury, Volunteer) are read-only (global, rebuilt from the spec); custom groups belong to one festival and can be created, edited (409 on a stale save, `updated_at`) and deleted (members keep their default groups; invites lose the group). Reads need `team:view`; changes need festival Admin. Always join custom-group memberships with `ecg.event_id = uecg.event_id`. Only festival Admins can give the Admin group or a custom group with `team:manage` / `settings:manage` (`assertCanGrant`).
    - **Team invitations** ([ADR 0008](docs/adr/0008-team-invitations.md)): Team › Add Team Member can invite an email with no usable account (`team_invitations`, `teamInvites.service.js`). The invite email says to create the Freecomers account with that email; `claimInvitations()` in password and Google login turns pending invites into team access before the role gate. Existing accounts get a "You've been added" email. Pending invites hold a seat; the seat limit is `event_user_limits.max_users` (SaaS console), default 25 (`teamSeatLimit`). Team edits change only festival groups, never the shared `users` / `individuals` rows. Signup/sign-in links come from `FREECOMERS_SITE_URL` and `FRONTEND_URL`.
- **Route guards** (`core/middleware/permission.middleware.js`):
  - `requirePermission('module:action')`: write keys in the colon form the `permissions` table stores (`.` still works, and so do `view` / `read`), and only use keys that exist in `sync_specs_to_database.js`. It sets `req.permissionScope.scopeKey` to `all`, `jury_panel` or `assigned`.
  - `requireModule(key)`: checks the event has the module enabled.
  - **Full delegate list:** `/audience` and Bulk QR stock need `registration:view_roster`. Admin has it and volunteers don't, so volunteers only get Registration (spot registration and Assign QR) and Attendance.
    - Frontend check: `hooks/useCanViewRoster.js`.
    - `registration:view` stays with volunteers for desk lookups.
    - Permissions come only from `sync_specs_to_database.js`, which runs on every `npm run migrate`. It deletes permissions that aren't in the spec and rebuilds each group's grants, so add new keys there, not in a separate migration.
- **SaaS console** (`/api/admin/saas/*`):
  - Called by the separate Freecomers admin panel (`/var/www/freecomers_frontend`) through nginx `admin.*/api/saas/`.
  - Guarded by `requireFreecomersAdmin` (`core/middleware/freecomersAdmin.middleware.js`), not by `authenticate`. It checks the panel's **Laravel** admin JWT by calling `GET {FREECOMERS_ADMIN_API_URL}/api/v1/admin/verify-token`. See [ADR 0002](docs/adr/0002-saas-admin-console-auth-via-freecomers-laravel.md).
- **Modules for every festival or one by one** (ADR 0012 Amendment 5): `module_rollouts.for_everyone = 0` marks an add-on that is switched on festival by festival (the spec sync leaves it out of new festivals); `PUT /api/admin/saas/modules/:moduleId/rollout { forEveryone }` switches it on for every SaaS festival or off for all (list kept in `module_rollout_backup`). Communications starts that way (migration 043).
- **Launch-token SSO**: `POST /api/admin/saas/festivals/:id/launch-token` (`generateLaunchToken`) creates a 24h super-admin JWT for the requesting admin. The frontend's `AuthContext` reads it from `?token=`.

## Multi-tenancy
- The tenant is `events.event_id`. "Festival", "edition" and "event" mean the same thing in code. The legacy `festivals` and `editions` tables were renamed to `events`.
- The current tenant comes from the `X-Event-Id`, `X-Edition-Id` or `X-Festival-Id` header, or the matching query param.
  - `getEventId(req)` (`core/utils/eventId.js`) returns null when no festival is sent; there is no fallback to a fixed festival (API review A2). Always scope queries by event explicitly.

## Database
- **Connection**:
  - `backend/src/config/database.js` exports `query(sql, params)` (uses `pool.execute`), `getConnection()` for transactions, and `testConnection()`.
  - Always use `?` placeholders.
- **Migrations**:
  - Files are named `backend/migrations/NNN_snake_description.js`, and each is a standalone node script.
  - They **must be idempotent** (`IF NOT EXISTS`, column checks), because Jenkins runs `npm run migrate` on every deploy.
  - **Data migrations** (e.g. `027_kashish_bengaluru_2026_schedule.js`) read a JSON file from `migrations/data/`, find their festival by a setting (never a hard-coded event id), and record each applied item in `data_seed_log`, so staff edits survive the next deploy. Schedule files are applied by `scheduleSeed.service.js`, which also runs when the Kashish event ID is saved in Voting Rules and from Screenings › Import films from Kashish, so the order of deploy and settings doesn't matter.
  - **festease import** ([ADR 0010](docs/adr/0010-festease-data-import.md)): migration `034a_import_festease_data.js` (`festeaseImport.service.js`, input `migrations/data/festease/festease_import.json`) copies the retired festease app's data (BISFF 2026) into FestiPlus before 035 drops its tables: venues, the schedule as shows, check-ins as `venue_entries`, the uploaded list's never-registered people as delegates (`registration_type 'uploaded_list'`). 035 keeps the festease tables while they hold rows and the import's `done:<database>` marker is missing. Dev imported once from the nightly production copy (`scripts/one-off/import_festease.js --source mirror_fc_db`). Files in `migrations/data/` subfolders are not schedule files.
  - **The runner keeps going after a failed migration** and lists the failures at the end (exit 1). A failure stops the deploy before the new release is switched in, and the build goes red.
  - **Add each new migration to the `MIGRATION_SCRIPTS` array** in `migrations/run_all_migrations.js` by hand. The runner currently starts at 005.
- **`venues` differs between databases**: production kept its own `venues` table (no `venue_name`), because migration 006 uses `CREATE TABLE IF NOT EXISTS`. Read venues only through `core/services/venues.service.js`, never `v.venue_name` in SQL.
- **Server scripts and presence**: `users.is_online` / `last_activity` are set only by the presence service (Freecomers_backend `scripts/online_offline/`, systemd `online_offline` / `online-monitor` on the servers); don't write them from FestiPlus. Competition and work-listing jobs run on Laravel's scheduler (`config/scheduler.php`), not on public trigger URLs. `session_time` is legacy (dropped by 035 once nothing writes it).
- **Shared Freecomers tables**: these come from the shared Freecomers DB, not from migrations. Never alter them destructively:
  - `admins`, `users`, the base `events` table, `film_festivals*`, `saas_attendees`, `saas_qr`, `delegate_reviews`, `countries`.

## Frontend
- **Entry and providers**: `src/main.jsx` loads `src/App.jsx`. Providers wrap in this order: `ThemeProvider` > `AuthProvider` > `FestivalProvider` > `BrowserRouter`.
- **Route gating**: routes go through `ProtectedRoute`, then `Layout`, then `ModuleGate` or `PermissionGate`. The only public routes are `/login` and `/vote/:token`.
- **API client**: `src/core/services/api.js` is an axios instance with `baseURL = VITE_API_URL || '/api'`.
  - It adds the event headers and the Bearer token.
  - On a 401 it clears storage and redirects to `/login`.
- **Folders**:
  - `src/core/pages/*Page.jsx`: large page components that mostly use inline styles and CSS variables (`--fc-*`).
  - `src/core/components/`, `src/core/context/`, `src/core/hooks/`.
- **Notices and dialogs**: never `alert()` / `confirm()` / `prompt()` (browser-drawn, they ignore the theme). Use `notify(msg)`, `await confirmAction(msg)` and `await promptText(msg, default)` from `components/common/AppDialogs.jsx` (mounted once in `App.jsx`).
- **Tooltips**: use the plain `title` attribute. `components/common/GlobalTooltip.jsx` (mounted once in `App.jsx`) shows every `title` in the theme's colours (`.fc-global-tip`) instead of the browser's tooltip, which follows the OS theme. Opt out with `data-native-title`.
- **QR scanning** uses `html5-qrcode` in `AttendancePage.jsx`, `AttendeeAssignQrPage.jsx` and `components/registration/AssignQrModal.jsx`.
- **QR rendering** is local: use `components/common/QrCode.jsx` (`<QrCode value size />`, or `qrSvgMarkup()` for print HTML), built on the `qrcode` package. Never use an external QR image service: it is slow and sends badge credentials off-site.

## Conventions
- **Routers**: create the router, call `router.use(authenticate)`, add `requireModule(...)`, then add `requirePermission(...)` on each route.
- **Errors**: return `res.status(4xx|500).json({ error: '...' })`, never `{ success: false, message }` (the frontend reads `error`). Successful responses do not share one shape, so match the neighbouring endpoints.
- **Log lines**: prefix them with a tag such as `[PluginLoader]` or `[Permission]`.

## Domain glossary
- **Audience addon** (`audience`): registration and badges, attendance, voting and delegate reviews.
  - Code: `core/controllers/audience.controller.js` and `audience.routes.js`.
- **Delegates**: registered attendees in `saas_attendees`, grouped by `audience_categories`.
  - **Pass days:** only a Day Pass (pass type containing "Day Pass", `isDayPass()`) keeps `custom_data.pass_days`; every other pass saves `[]`. The public confirmation on the Freecomers site prints `pass_days` when it isn't empty.
  - **Desk (On Spot) registration needs only the mobile number** (10–15 digits, one delegate per mobile per festival: `findAttendeeByPhone()` compares the last 10 digits, `registerAttendee` returns `409`). Name may be `''` until the paper form is entered; show delegates with `attendeeLabel()` (`utils/attendeeDisplay.js`) or `labelOf()` / `COALESCE(NULLIF(TRIM(name),''), phone)` on the backend, never a bare `name`. `listAttendees` returns `details_pending` (no name or no email). The form schema's `required` flags still apply to the edit page and the public Laravel form.
  - **Confirmation email:** Laravel sends the first one for online registrations. FestiPlus sends it for desk registrations (On Spot form, "Email the confirmation", `registerAttendee` with `send_confirmation`) and after edits (the edit form's "Email the updated confirmation"), through `delegateConfirmationEmail.js` and `mail.service.js`. See [ADR 0006](docs/adr/0006-festiplus-delegate-confirmation-email.md), Amendment 2.
  - **Delegate category:** always one of the festival's `audience_categories` codes, resolved by `categoryResolver(eventId)` in `audience.controller.js` (code or name, any case; empty or unknown → the festival's first category). Never a fixed default such as `bangalore_general`.
  - **Registration source:** `saas_attendees.registration_type` (`online` / `guest_online` from Laravel, `desk` from FestiPlus; festease rows use `On-Spot` and `uploaded_list`). Show it with `registrationSourceLabel()`; never write the source as fixed text.
- **QR badges**: `saas_qr` rows, which are issued, assigned, revoked or bulk-generated as pre-printed stock. See [ADR 0001](docs/adr/0001-qr-credential-uuid-and-festival-serial.md).
  - **Lost badges** (ADR 0001, Amendment 2): `saas_qr.is_lost` / `lost_at` / `lost_by_user_id`.
    - A lost badge is refused at check-in, voting and pairing, and never returns to stock.
    - Mark badges lost only through `qrCredential.markBadgesLost()`. This covers the Registration › Lost Badge tab (`/registration/lost-badge`, with a last-4-mobile-digits check) and admin Revoke QR.
    - Any new "current badge" query must add `AND is_lost = 0`.
  - `qr_data` is a UUID, encoded in the QR image.
  - `serial_no` is a random 6-digit badge number, unique per `event_id`. The API returns it as **`badge_serial`**.
  - `serial_no` in API responses is still the delegate label (`<prefix>-0275`), which is display only and **never a credential**. The prefix is the festival's Settings › Audience › Delegate labels value, else made from its name and year (KASHISH x BENGALURU 2026 gives KB26); build it only with `delegateLabel.service.js` (`prefixFor`, `delegateLabel`), never a fixed prefix. Freecomers_backend applies the same rule (`FilmFestivalController::delegateLabelPrefix`). See ADR 0001 Amendment 4.
  - Always create and look up badges through `core/services/qrCredential.service.js`.
  - `sequence_no` is the badge's permanent running number within its event (#1, #2 …, ADR 0001 Amendment 3), stored in `saas_qr.sequence_no`. `createQrRows()` assigns the event's highest number + 1 under a per-event lock; there is no counter table. Display only; never compute it from `qr_id`.
  - `saas_qr` is also written by Laravel and by `festease_backend`, so keep schema changes additive.
  - **`festival_id` on saas_* tables is `film_festivals.film_festival_id`, not the event id** (event 40 = film festival 29).
    - Filter saas_* rows by `event_id` only; never `event_id = ? OR festival_id = ?` with the same value.
    - When inserting, write `festival_id` from `getFilmFestivalId(eventId)` in `core/services/festivalIds.service.js`.
- **Pass templates** (Settings › Badges & Passes, `/settings/badges`): `pass_templates`, one festival can have several. See [ADR 0005](docs/adr/0005-pass-templates.md).
  - Every template is a background plus **elements** in `pass_template_elements` (type `text` / `image` / `checklist`, name, position JSON in mm, metadata JSON, sort_order). Design types: `layout` (colour background; elements placed by `buildLayoutElements()`) and `artwork` (uploaded design). See ADR 0005 Amendment 1.
    - Text uses merge fields (`{{name}}`, `{{custom.<field>}}` …) and one of 7 fonts; images are `upload` (`pass_template_assets`), `festival_logo` or `badge_qr`; colours can be `accent` or `category`.
    - Each template prints as Pass + QR or QR only, on A4 (orientation, margins and columns × rows; `sheetLayout()`) or one pre-cut card per page at the pass size.
    - Artwork templates can have a bleed (`config.bleedMm`): the template size is the card, the artwork covers card + bleed and is cropped at the card edge (`bleedOf()`). See ADR 0005 Amendment 4.
    - The print dialog lets staff pick a badge range (From / To), shows it (#001–#075) and records each Print press per badge in `qr_print_log` (`qrPrintLog.service.js`); badges printed before get a warning with "Leave out". See ADR 0005 Amendment 3.
    - **Download PDFs** (Card paper) makes one PDF per card on the server and returns a ZIP: the browser sends the fitted card markup to `POST /api/registration/qr/card-pdfs`, and `cardPdf.service.js` renders it with Puppeteer, loading template images from the DB by id (the proxy refuses bodies over 1 MB). See ADR 0005 Amendment 5.
    - QR-only stickers don't use a template: they follow the festival's **QR Settings** (`pass_print_settings`, set in the print dialog; saving the default needs `settings.manage`).
  - API: `/api/pass-templates` (`pass-templates.controller.js`, validation and starters in `passTemplates.service.js`). Listing needs `registration.view`; changes need `settings.manage`.
  - **Where staff print:** Bulk QR › **Print & export** (badge stock: Passes with QR, QR stickers, CSV, badge list) and one delegate's pass from their row or the Assign QR success screen. There is no bulk delegate print (ADR 0005 Amendment 6).
  - Print badges and passes only through `frontend/src/core/utils/passRenderer.js` and `components/print/PrintPassesDialog.jsx`. Never hard-code festival text (name, venue, dates) on a pass; it comes from the festival's records or the template.
- **Screening blocks** (shows): venue time slots with a film playlist (`screening_blocks`, `screening_block_films`; Kashish films in `screening_block_kashish_films`), edited in Settings › Audience › Screenings (`ScreeningsEditor.jsx`). `voting_enabled` is off for ceremonies, panels and films out of the vote (KASHISH: the 4 features); their films' votes are `unscheduled` with the reason "Film's shows have no Audience Choice vote".
- **Attendance**: gate check-ins recorded in `screening_checkins`. Every scan is kept (no unique key since migration 026); `scan_status` is `valid` (inside the selected show's window) or `outside_window` (before the window opens); once a show's window has closed its scans are refused (409) and the page turns scanning off. Count delegates with `COUNT(DISTINCT attendee_id)`. `GET /api/attendance/logs` is paged (`page`, `page_size` ≤ 200; returns `total`, `total_pages`); optional `max_id` lists only scans up to that id and returns `new_since_anchor`. The Venue Checkins card shows 25 / 50 / 100 rows per page (remembered in `localStorage` `fc_attendance_page_size`), scrolls inside its own box with a sticky header, and keeps pages 2+ still with `max_id` (a "N new scans · Show latest" button instead).
  - **Downloads** (`attendance:export`, admin only; `attendanceExport.controller.js`): `GET /api/attendance/shows/summary/export?format=csv|pdf` (one row per show: day, start, end, venue, seats, check-ins in window / outside window, unique delegates, % of seats, audience vote, plus totals; the PDF is A4 landscape through `cardPdf.htmlToPdf()`) and `GET /api/attendance/shows/:showId/export` (that show's scans, oldest first, CSV: time in the festival's zone, delegate, email, phone, category, delegate label, current badge number, status, scanned by). Buttons: "Show summary" CSV / PDF in the Attendance header and "Download this show's check-ins" under the show picker.
  - **Venue entries** (`venue_entries`, ADR 0010): a delegate entering a venue with no show, imported from festease's gate check-ins. `GET /api/attendance/venue-entries` (`attendance:view`: paged list with venue/day/search filters plus a whole-festival summary by venue, day, category and hour) and `/venue-entries/export` (`attendance:export`, CSV). The Attendance page shows the section (`components/attendance/VenueEntries.jsx`) only when the festival has entries.
  - **Venues** have no create API; imports use `venues.service.ensureVenue(eventId, name)`, which writes whichever `venues` shape the database has.
  - **Show times are wall-clock times in the festival's time zone** (`settings_json.timezone`, Settings › Audience › Screenings; else `FESTIVAL_TIMEZONE`; else the server's). Never turn a show date/time into a Date with `new Date('…T…')`: use `showWindows.localDate(date, time, timeZone)` and format times with `showWindows.clockLabel` / `dayLabel`. After changing windows, `showWindows.recomputeScanStatus(eventId)` re-marks stored scans. See ADR 0004 Amendment 8.
- **Audience voting**: done through `/vote/:token`, stored in `audience_votes`, with scores in `audience_voting_scores`.
- **Jury ballots**: kept separately in `jury_ballots`.
- **Review stages**: submissions move through a 6-stage pipeline: Screening, Consideration, Official Selection, Jury & Voting, Finalist, Winner.
- **Kashish**: the external app delegates vote in. See [ADR 0003](docs/adr/0003-kashish-vote-verification-and-results-publication.md).
  - **Kashish-source festivals** (`audience_settings.settings_json.voting_source = 'kashish'`, set in Settings › Audience › Voting Rules, a tab shown only to users with Manage Audience Settings plus a voting permission; the server keeps those fields for others. Each Settings › Audience tab shows only to users who can change it; `audience:manage_screenings` opens Screenings alone. ADR 0004 Amendment 7) rank films by Kashish's own movie ID and title, with no link to `submissions`. See [ADR 0004](docs/adr/0004-kashish-external-leaderboard.md).
    - Code: `core/services/kashishExternalVotes.service.js`.
    - Tables: `kashish_external_votes` and `kashish_results_publications`.
    - A vote counts only from a registered delegate (matched by email, then phone) who was **scanned in during the attendance window of a show of that film, before voting**, inside the voting period (ADR 0004 Amendment 2). Window: `attendance_window_before_min` before the start to `attendance_window_end_before_min` before the end (default 15/15, set in Settings › Audience › Screenings), in `showWindows.service.js`. Films are linked to shows in `screening_block_kashish_films`; votes for films on no show are `unscheduled`.
    - **Films catalog:** `kashish_movies` (migration 028) holds the festival's films from the Kashish Movies API (`fetchKashishMovies`, `KASHISH_MOVIES_API_URL`, default `KASHISH_API_URL` with `/votes` → `/movies`). Screenings › **Import films from Kashish** refreshes it and links each film that is on no show by its screening slot or Kashish show name (`kashishMovies.service.js`, adds links only); full "Sync now" refreshes it too. See ADR 0004 Amendment 4.
    - Votes are fetched for the festival's **Kashish event ID** (`settings_json.kashish_event_id`, KASHISH = `EF3j920261`), scan votes only. Scheduled runs use `updatedSince` (state in `kashish_sync_state`), except one full sync every `KASHISH_FULL_SYNC_INTERVAL_MIN` (default 60) because `updatedSince` doesn't return deleted votes; "Sync now" is a full sync that marks votes outside the event `removed`. See ADR 0004 Amendments 1 and 6.
    - **Sync status voter lists:** each count tile on Voting › Sync status opens the votes behind it (`KashishVoteListDialog.jsx`): voter's Kashish name, email, mobile, film, rating, time, matched delegate and their scans, reason; search, pages, CSV export. API `GET /api/kashish-sync/external-votes?group=…` (`listExternalVotes` in `kashishExternalVotes.service.js`; `format=csv` exports every match in the festival's time zone). Shows personal data, so it needs `voting.audit_fraud`; other users see plain tiles.
    - **Leaderboard export:** CSV and PDF buttons next to Refresh download the live standings as shown (`GET /api/voting/leaderboard/export?format=csv|pdf`, `exportVotingLeaderboard` in `audience.controller.js`, `voting.view_results`). The PDF is rendered on the server with Puppeteer through `cardPdf.htmlToPdf()` (A4, festival name, draft/published status, last sync, scoring method, page numbers); times use the festival's time zone.
    - Published results are frozen snapshots.
    - FestiPlus `/vote` is off for these festivals.
  - Votes are pulled from its API by `syncEventVotes()` in `kashish-sync.controller.js`, which runs automatically every `KASHISH_SYNC_INTERVAL_SEC` while a voting window is open (`core/services/kashishSyncScheduler.js`), plus a manual button.
  - A vote counts only for a registered, checked-in delegate. Attendees are never auto-created. Every vote gets a row in `kashish_vote_receipts`, and `audience_votes.qr_id` records the badge it was cast with.
- **Analytics add-on** (`analytics` in `sync_specs_to_database.js`, permissions `analytics:view` / `analytics:export`, admin only; route `/analytics`, `AnalyticsPage.jsx` + `components/analytics/`): Growth Insights and Submissions Insights. **Shows demo data** (`core/data/demoAnalytics.js`) until it is wired to real submissions. Existing festivals start with it switched off; switch it on per festival in the SaaS console. On dev it is on for the test festival (event 14692) only.
- **Submissions demo films** (ADR 0011, temporary): for the festivals in `DEMO_SUBMISSIONS_EVENT_IDS` (dev: 14692), `GET /events/:id/config` returns `demo.submissions` and the frontend answers Submissions / Reviews / Flags calls in the browser (`core/demo/submissions/`, axios adapter set in `services/api.js`). 42 demo films on the festival's real review stages; actions change session state only, never the database. Production sets it to 14692 (the test festival) since 5 Dec 2026; never list a real festival. If you change a submissions endpoint's response, update `core/demo/submissions/handlers.js` too.
- **Dashboard demo overview** (ADR 0011 Amendment 1, temporary): for the festivals in `DEMO_DASHBOARD_EVENT_IDS` (dev: 14692) the Dashboard shows `components/dashboard/DemoDashboard.jsx`, computed by `core/data/demoDashboard.js` from the other demo pages' stores; the config's `demo` flags are in `FestivalContext` (`demo`). Other festivals see "Coming soon".
- **Demo pages** (ADR 0011 Amendment 2, temporary): Schedule, Tasks Board, Sponsors, Guests & Hospitality, Communications (its demo tabs; its email tabs are real, ADR 0012), Discovery and Analytics run on demo data (`core/data/demo*.js`). They show only for the festivals in `DEMO_PAGES_EVENT_IDS` (dev and, since 5 Dec 2026, production: 14692, the test festival only); `components/common/DemoPagesGate.jsx` shows "Coming soon" to every other festival, and they are never a non-demo festival's landing page. When a page gets real data, remove its route from the gate.
- **New page look, per festival** (trial): festivals in `NEW_LOOK_EVENT_IDS` (dev: 14692) get the shared page pieces (`PageParts.jsx`, design.md § 7.10) on Voting, Attendance, Registration, Payouts and Team: `demo.newLook` in the festival config, `hooks/useNewLook.js`, `.fc-look-v2` on `<main>`. Other festivals keep the old look; new work on these pages must keep both until the trial ends.
- **Communications email** ([ADR 0012](docs/adr/0012-communications-email.md)): `/chat` is a dashboard for every festival with the `comms` module (Amendment 4): Templates as one row of tiles (New template last) and Sent as a table, paged on the server (`GET /api/comms/messages?page&page_size&q&around`; a sent email's recipients likewise with `status` and `q`), with New email (`?view=new`) and a sent email (`?email=<id>`; back highlights its row with `?highlight=`) as pages of their own (`comms:publish` sends and sees templates, `comms:view` sees history); demo festivals also get the demo tabs, with the dashboard as the Email tab. `GET /api/comms/allowance` gives the header's emails left today. API `/api/comms` (`comms.controller.js`). Recipients come from `commsContacts.service.js` (delegates, filmmakers via `users.email`, jury, team, pending invites; one entry per address) plus typed addresses; each person gets their own copy. Sends are queued in `comms_messages` / `comms_recipients` (migration 041) and sent by `commsSend.service.js`, which claims each row before sending, so nobody gets an email twice; rows stuck in `sending` after a restart are marked failed, never re-sent. Plain-text body, escaped (`commsEmail.js`); `{{name}}`, `{{festival_name}}`. Reply-To and the test email go to the festival's email (Amendment 6: its Help Desk Email from Settings › Audience › Step 4, else its owner's account email; the sender's only when neither exists). **Unsubscribe** (ADR 0012 Amendment 1): per festival, `comms_suppressions`; every email has a signed link (`commsUnsubscribe.service.js`, key from `JWT_SECRET_KEY`, URL on `FRONTEND_URL`) and RFC 8058 one-click headers; public `GET/POST /api/public/comms/unsubscribe/:token` (GET only asks to confirm) and `POST …/undo`; unsubscribed people are left out at send time and recorded as `skipped`. **Daily caps** (Amendment 2): `send` (dry run too) refuses with `code: 'daily_limit'` over the total, per-festival or unlinked-address cap, counting again under `GET_LOCK('comms_daily_limit')`. The menu and `/chat` follow `canOpenCommunications()` (`utils/routePermissions.js`): the `comms` module itself (`isModuleEnabled('comms', true)`) plus `comms:view` / `comms:publish`, or demo pages plus `chat:view`. **Rich text, templates, attachments** (Amendment 3, migration 042): the editor's HTML is always cleaned on the server by `commsRichText.service.js` (sanitize-html allow-list) before it is saved, previewed or sent; `body_html` wins over `body_text`. Templates: `/api/comms/templates` (Publish Comms). Attachments upload in 512 KB pieces (nginx's 1 MB body limit) through `commsAttachments.service.js`; type checked from the file's bytes; every copy carries them.
- **Payouts › Revenue by deadline tier**: `GET /api/payouts/by-deadline-tier` (`payouts:view`) groups real payments by `film_festivals_milestones`, with the same rule as the Gross Revenue KPI (base fee of payments that aren't refunded), so its total always matches; shown by `components/payouts/RevenueByTier.jsx`.
- **Results**: `GET /api/public/results/:eventId` and the public winners screen `/results/:eventId` show standings only after the team approves them; before that the endpoint returns 403.

## Deployment
- **Jenkins**: pushes to `main` deploy to prod, and any other branch deploys to dev.
  - Steps: secret scan, `npm ci`, lint, build the frontend, package with a checksum; then `deploy/activate.sh` on the server unpacks it into `/var/www/Access-Control-deploy/releases/<id>` (`shared/.env` and `shared/logs` linked into `backend/`), runs `npm ci --omit=dev`, backs up the DB (production), runs `npm run migrate` (a failure stops the deploy before the switch), switches `current`, reloads pm2 and checks the API and the site, putting the previous release back if they fail. Details in README › Deployment.
  - Migrations run while the previous release is still live, so they must suit it too (additive changes). A rollback (`ACTION=rollback` in Jenkins) doesn't undo migrations.
  - On dev, `/var/www/Access-Control` is a git working copy; deploys don't touch it.
- **pm2**: `deploy/ecosystem.config.cjs` runs one instance (cluster mode) from `current/backend`; the port comes from `APP_PORT` in `shared/.env`. `backend/ecosystem.config.cjs` is for running by hand only.
- **Backend env keys**: `DB_*`, `APP_PORT`, `NODE_ENV`, `FRONTEND_URL`, `JWT_SECRET_KEY`, `GOOGLE_CLIENT_ID/SECRET/REDIRECT_URL`, `KASHISH_API_KEY`, `KASHISH_API_URL`, `KASHISH_MOVIES_API_URL` (optional), `KASHISH_SYNC_INTERVAL_SEC` (default 120; 0 disables auto-sync), `KASHISH_FULL_SYNC_INTERVAL_MIN` (default 60; 0 = full sync only on "Sync now"), `KASHISH_SYNC_LOG_RETENTION_DAYS` (default 90; 0 = never trim) and `KASHISH_SYNC_LOG_KEEP_PER_EVENT` (default 50): the daily clean-up of `kashish_sync_logs` in `logRetention.service.js`, which always keeps each festival's latest runs, `FESTIVAL_TIMEZONE` (optional IANA zone for festivals without their own), and `FREECOMERS_API_URL`.
  - `FREECOMERS_API_URL` is this environment's Freecomers Laravel API, used for media/avatar URLs, the login fallback and admin JWT checks.
    - If unset, it follows `FRONTEND_URL`: autovertest gives `api.autovertest.com`, anything else gives `api.freecomers.com`.
    - Never hard-code either host; use `env.freecomersApiUrl` and `utils/media.utils.js`.
  - `FREECOMERS_ADMIN_API_URL` optionally overrides it for admin JWT checks only.
  - `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_ENCRYPTION`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME`: outgoing email, the same keys and account as the Laravel `.env`. Without `MAIL_HOST` no email is sent.
  - `COMMS_REDIRECT_ALL_TO` (dev and staging: every Communications email goes to this inbox instead; never set in production), `COMMS_MAX_RECIPIENTS_PER_MESSAGE` (default 100), and the caps that keep Communications at half of the shared SES account's limits (ADR 0012 Amendment 2; defaults are half of the SES sandbox; 0 = no cap): `COMMS_SEND_RATE_PER_SEC` (default 0.5), `COMMS_DAILY_LIMIT_TOTAL` (default 100, all festivals, rolling 24 h), `COMMS_DAILY_LIMIT_PER_EVENT` (default = total), `COMMS_UNLINKED_DAILY_LIMIT` (default 100 unlinked addresses per festival a day), `COMMS_ATTACHMENT_MAX_FILES` (default 5) and `COMMS_ATTACHMENT_MAX_MB` (default 7, at most 10) per email (Amendment 3).
  - `FREECOMERS_SITE_URL`: the public Freecomers site for festival page links. If unset: `next.autovertest.com` on autovertest, `freecomers.com` otherwise.
- **Frontend env keys**: `VITE_API_URL`. Google sign-in runs through the backend (`/api/auth/google/redirect`), so the frontend has no client ID.
- **CORS and CSP domains** are hardcoded in `core/middleware/security.middleware.js`.

## Docs
`docs/` holds the project specs, execution plans and Architecture Decision Records.
- **Keep [docs/execution-plan.md](docs/execution-plan.md) current.** It is the live task tracker.
  - When a task starts, add it under **In progress**.
  - When it finishes, move it to **Done** (newest first), with the files changed, how it was verified, and its status: `uncommitted`, `committed` or `deployed`.
  - Anything waiting on a person goes under **Needs action**, with an owner.
  - Move **Done** entries older than 30 days to the **Archive** section.
- **UI work must follow [docs/design.md](docs/design.md)**: colours only from `--fc-*` tokens, so every screen works in light and dark; icons only from `common/Icons.jsx`; no emoji on staff screens; pages use the full width of the content area (no fixed `max-width` on a page or its sections; design.md §1 rule 6).
- ADRs live in `docs/adr/NNNN-kebab-title.md`. Read the relevant ADRs before changing that area, and add a new ADR for any significant decision.

## Known risks (not yet fixed)
- The Kashish API key printed in Kashish's own guide is still the live key until Kashish rotates it (the code no longer has a fallback; it comes from `.env`).
- The rate limits are effectively off: the general limit is 50000 requests per 15 minutes, and credential and public-vote endpoints have no limiter of their own.
