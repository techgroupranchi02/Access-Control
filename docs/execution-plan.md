# Execution Plan

The live status of work on FestiPlus Access Control: what is in progress, what is next, what is waiting on someone, and what was recently finished.

## How to use this file

- **Starting a task:** add it to **In progress** with today's date and a one-line goal.
- **Finishing a task:** move it to **Done**, newest first. Note what changed, how it was verified, and where it stands:
  - `uncommitted`: changed on dev, not yet committed;
  - `committed`: committed, not yet on production;
  - `deployed`: live on production.
- **Waiting on a person** (a credential, a decision, a production action): put it under **Needs action** and name the owner.
- **Keep it short:**
  - one bullet per task, with file links instead of long explanations;
  - move **Done** items older than 30 days into the **Archive** section at the bottom, and delete them once they are deployed and in git history;
  - big design decisions go in an ADR under [docs/adr/](adr/), not here.

Dates are written as YYYY-MM-DD.

---

## In progress

- **2026-12-14 Communications email, Phase 1** ([ADR 0012](adr/0012-communications-email.md); plan: Google Doc "FestiPlus Communications, Phase 1"). Estimate now 5 days (documentation, backend, frontend, testing and deployment, buffer). Built; first part `committed` (264fc5a), unsubscribe `committed`; both pushed to `new_saas` (dev):
  - backend: [041_comms_email.js](../backend/migrations/041_comms_email.js), [commsContacts.service.js](../backend/src/core/services/commsContacts.service.js), [commsEmail.js](../backend/src/core/services/commsEmail.js), [commsSend.service.js](../backend/src/core/services/commsSend.service.js), [comms.controller.js](../backend/src/core/controllers/comms.controller.js), routes in `modules.routes.js` / `app.js`, `comms` settings in `environment.js`, `fromName` in `mail.service.js`;
  - frontend: [ComposeEmailTab.jsx](../frontend/src/core/components/communications/ComposeEmailTab.jsx), [SentEmailsTab.jsx](../frontend/src/core/components/communications/SentEmailsTab.jsx), `ChatPage.jsx`, `App.jsx` (`/chat` no longer in `DemoPagesGate`), `.fc-mail-*` in `index.css`;
  - verified: migration 041 run on dev; 21 backend checks against the dev DB with a local SMTP sink and the redirect inbox (guards, groups, search, lookup, preview escaping, validation, test send, send + repeat token, counts, sender name, history, restart: stuck row failed and not re-sent); load test 1,256 delegates with the process stopped mid-send, every person once, none twice; frontend lint and build clean;
  - fixed while writing the design doc: `ChatPage.jsx` now checks the `comms` module itself (the festival context treats `chat` and `comms` as aliases, so a Chat-only festival saw the email tabs and got 403s); a stray gap in the "Sending to …" line (`ComposeEmailTab.jsx`);
  - unsubscribe (ADR 0012 Amendment 1): [commsUnsubscribe.service.js](../backend/src/core/services/commsUnsubscribe.service.js), `comms_suppressions` + `skipped` status in migration 041, public unsubscribe page and "Subscribe again" in `comms.controller.js` / `modules.routes.js` / `app.js`, List-Unsubscribe headers (`headers` in `mail.service.js`), unsubscribed shown in `ComposeEmailTab.jsx` / `SentEmailsTab.jsx`; verified with 22 checks on the dev DB, and the 21 earlier checks rerun;
  - design doc: tabs "Design" and "API and database changes" in the Google Doc "FestiPlus Communications, Phase 1" (screenshots from a local copy on sample data), updated for unsubscribe; "Plan and estimate" has the 4-day estimate and Open questions;
  - review of the plan doc (12 owner comments, 15 Dec; ADR 0012 Amendment 2): daily caps at half of the shared SES account's limits (`COMMS_DAILY_LIMIT_TOTAL`, `COMMS_DAILY_LIMIT_PER_EVENT`, send rate default 0.5/s) and at most 100 unlinked addresses per festival a day (`COMMS_UNLINKED_DAILY_LIMIT`) in `environment.js` / `comms.controller.js` / `commsContacts.service.js` (`NOT_LINKED`), warning in `ComposeEmailTab.jsx`; Communications menu and `/chat` only for people who can use it (`canOpenCommunications()` in `routePermissions.js`, `Sidebar.jsx`, exact module check in `FestivalContext.jsx`); `comms:templates` removed from `sync_specs_to_database.js`; at most 100 recipients per email by default (owner's answer in the doc, was 2,000). Verified: 16 cap checks, 21 + 19 + 3 earlier checks rerun, 9 menu-rule checks; lint (no new warnings) and a scratch build. Doc split into tabs Raw Requirements, PRD, PDD (with API and database changes), Open Questions, Estimations, with an answer comment on each review comment;
  - rich text, saved templates and attachments (ADR 0012 Amendment 3, 15 Dec; estimate now 6 days in total, reduced scope): migration 042, [commsRichText.service.js](../backend/src/core/services/commsRichText.service.js), [commsAttachments.service.js](../backend/src/core/services/commsAttachments.service.js), `comms.controller.js` (templates and attachment endpoints, formatted drafts), `commsSend.service.js`, `commsEmail.js`, `environment.js` (`COMMS_ATTACHMENT_MAX_FILES`, `COMMS_ATTACHMENT_MAX_MB`); frontend [RichTextEditor.jsx](../frontend/src/core/components/communications/RichTextEditor.jsx) (TipTap, lazy-loaded), `ComposeEmailTab.jsx` (editor, Templates menu, attachments), `SentEmailsTab.jsx`, `.fc-rte-*` / `.fc-mail-tpl-*` / `.fc-mail-file*` in `index.css`; new packages `sanitize-html` (backend) and `@tiptap/*` (frontend). Migration 042 run on dev. Verified: 40 backend checks, 20 browser checks on sample data, earlier suites rerun, lint and build. `committed` and pushed to `new_saas` (dev); implementation plan and statuses in the plan doc's Implementation Plan tab;
  - manual test on dev (16 Dec, plan doc's Test Plan tab) found: the preview couldn't be closed after emptying the message; no notice after deleting a template; one sent email didn't fit a phone. Fixed in `ComposeEmailTab.jsx` / `SentEmailsTab.jsx` / `index.css`, plus Sent › **Use again** (copies subject and message into New email; `ChatPage.jsx`) instead of saving every sent email as a template. Dev mail: FestiPlus dev sends through the Hostinger account in the server's `backend/.env` (Jenkins never touches `.env`), with no redirect since 15 Dec (owner's decision);
  - dashboard layout (17 Dec, ADR 0012 Amendment 4, from the signed-off mock "Communications dashboard mock"): no tabs; Templates as one row of tiles (New template always last) and Sent as a table below; New email button opens New email as its own page (template tiles at the top, Save as template in the action bar); back from a sent email highlights its row. New [TemplateTiles.jsx](../frontend/src/core/components/communications/TemplateTiles.jsx) and `GET /api/comms/allowance`; changed `ChatPage.jsx`, `ComposeEmailTab.jsx`, `SentEmailsTab.jsx`, `index.css`, `comms.controller.js`, `modules.routes.js`. Verified: 34 browser checks on sample data, light/dark and 390 px screenshots, lint, build. `deployed` (production, 17 Dec).
  - production rollout (17 Dec, ADR 0012 Amendment 5, owner's decision): Communications off for every festival by migration 043 ([043_module_rollouts.js](../backend/migrations/043_module_rollouts.js), list saved in `module_rollout_backup`), switched on per festival in the SaaS console (first: KASHISH x BENGALURU 2026, 14693); new SaaS console endpoint `PUT /api/admin/saas/modules/:moduleId/rollout` and the admin panel's "Switch on / off for every festival" (`freecomers_frontend`); the spec sync leaves such modules out of new festivals. Verified on a scratch copy of the module tables. `deployed` (production, 17 Dec; Communications switched on for 14693 in the SaaS console).
  - replies and test emails go to the festival's email (17 Dec, ADR 0012 Amendment 6): its Help Desk Email (Settings › Audience › Step 4), else its owner's account email (KASHISH x BENGALURU 2026: the festival account), sender only as a last resort; button "Send a test to the festival email". Checked the resolution on dev and production data (no email sent). `deployed` (production, 17 Dec).
  - left: dev test with `COMMS_REDIRECT_ALL_TO` and a real login, production deploy (after the SES and DNS items under Needs action).

## Up next

- **Limit `/api/admin/*` to Freecomers admins** (found in API review A7). It lists every user and assigns or removes roles in any festival (`festivalId` in the body), but only needs `admin:access`, which every festival Admin passes.
- **Calendar page:** `GET /api/calendar` requires a `calendar` module that doesn't exist (the module is `schedule`), so the page always gets 404.
- **`POST /api/reviews/complete-stage`** defaults to stage 1 when no stage is sent; require `stage_id`.
- **`PUT /api/sponsors/deliverables/:id/status`** answers 500 on a missing body (bind parameter undefined); validate the input.
- **D7, the remaining links:** about 34 more links between Access-Control tables could get foreign keys.
- **Review rounds setting:** `festival_edition_settings.max_screening_rounds` still works through `PUT /api/settings/review-rounds/max-rounds`, but no screen calls it since review stages replaced rounds. Decide whether to bring the setting back or drop the endpoint and table (found in the 2026-11-25 column sweep).

- **Remove Kashish wording from the fallback registration FAQ** in `RegistrationPage.jsx` (used only when a festival hasn't saved its own FAQ).
- **Bring `.env.example` up to date.** It lists only the database, app and JWT keys; it should list every key in the [README](../README.md#configuration).
- **Replace `frontend/README.md`.** It is still the default Vite template; point it to the root README.
- **Optional: move Edit Member to its own page** (`/team/:id/edit`), like Add Team Member and Add Custom Group.

## Needs action

- **Communications email env keys** (owner: whoever runs Jenkins): add `COMMS_REDIRECT_ALL_TO=<a test inbox>` to the **dev** env credential before dev gets a mail server. Production works with the defaults (half of the SES sandbox: 0.5/s, 100 a day, 100 unlinked per festival a day; 100 recipients per email); once SES production access is granted, set `COMMS_SEND_RATE_PER_SEC`, `COMMS_DAILY_LIMIT_TOTAL` and `COMMS_DAILY_LIMIT_PER_EVENT` to half of the account's real limits (ADR 0012 Amendment 2).
- **Before Communications goes live in production** (owner: Saurav / whoever holds AWS and DNS): request SES production access (the account is in the sandbox: verified recipients only); merge freecomers.com's two SPF records into one and its two DMARC records into one; confirm Easy DKIM for freecomers.com in SES; turn on SES account-level suppression for bounces and complaints; set up Google Postmaster Tools for freecomers.com.

- **Production: new page look for the test festival** (owner: whoever deploys). Set `NEW_LOOK_EVENT_IDS=14692` in the production backend `.env` and reload, if the test festival should show the new look there too. Leave it unset for real festivals until the look is approved.
| Since | Item | Owner | Notes |
| --- | --- | --- | --- |
| 2026-12-02 | UI review round 2 backlog (owner to choose): **B** wrong content shown to every festival (KASHISH/NGMA/18+ text on ballot, QR screen, attendee pages, form preview, FAQ reset; Payouts \"100% Completed\", fake transfer ref, \"Short Film\"; invented film data; \"DRM Protected\" badge; sidebar fallback name; fixed Round 1/2 wording); **C** theme (112 browser pop-ups → themed dialogs, dark-mode colours, missing dropdown arrows, symbol icons); **D** duplicate buttons/text, jargon, raw permission keys; **E** dead code and ungated `/guests`, `/chat`, `/sponsors`. Full list in the session plan. | User | All batches A–E done (2026-12-02 / 03). |
| 2026-11-30 | After the demo: switch off the Submissions demo films and the Dashboard overview. Remove `DEMO_SUBMISSIONS_EVENT_IDS=14692` and `DEMO_DASHBOARD_EVENT_IDS=14692` from dev's `backend/.env` and `pm2 reload access-control-backend` (off at once), then delete the demo layer (list in ADR 0011 › Consequences). | User | Production never sets the variable; deploys don't touch dev's `.env`. |
| 2026-11-30 | Analytics add-on: wire it to real submissions (sources, countries, categories, weekly trend, tiers) before switching it on for a real festival; it shows demo data now. The next deploy creates the module on production, switched off for existing festivals. | User | Payouts › Revenue by deadline tier is already real. |
| 2026-11-30 | After the demo: replace the demo data on the Schedule (`frontend/src/core/data/demoSchedule.js`), the Tasks Board (`demoTasks.js`), Sponsors (`demoSponsors.js`), Communications (`demoComms.js`), Guests (`demoGuests.js`) and Discovery (`demoDiscovery.js`) with the festival's real shows (`screening_blocks`, Settings › Audience › Screenings), or hide the page. The helpers already take any shows of the same shape. | User | Until then every festival sees the same demo programme at /schedule. |
| 2026-11-26 | **Urgent, production: close the open Laravel routes.** Deploy the Freecomers_backend change: `POST /api/v1/admin/register` lets anyone create a platform admin (also a FestiPlus super admin), and `DELETE /api/v1/admin/delete-user-account/{id}` lets anyone delete a user's profile and images. Then check the `admins` table and the request logs (`log.requests` middleware) for past calls to both. | User | Production had 1 admin (Feb 2025) in last night's copy. Until then, an nginx `deny` for those two paths is a quick stopgap. |
| 2026-11-26 | Production and dev: change the shared database / RabbitMQ admin password that is written in every `/opt/freecomers/scripts/*.py` (it was pasted into chat), update every app's `.env`, and stop exposing MySQL 3306 and RabbitMQ management 15672 publicly. | User | The new presence script reads its password from `/opt/freecomers/scripts/online_offline.env` (chmod 600). |
| 2026-11-26 | Production server scripts: after deploying Laravel, make sure its cron has `* * * * * cd <app> && php artisan schedule:run`, and check `php artisan schedule:list`. Then stop and disable `competition_api_scheduler`, remove the cron lines for `expire_work.py` and `hastagTrendTracker.py`, and delete those scripts and both `trendingHashtags.json` files. Install `scripts/online_offline/` per its README (DRY_RUN first), replace `online_offline.service`, and delete the 550 MB log. Deploy the old React app without the Trending widget. | User | `festival-payments:sync-transfers` also needs the `schedule:run` cron. |
| 2026-11-26 | Dev server scripts: the same tidy-up on this server. `online-monitor.service` runs `online_offline_track.py`, which writes dev's `session_time`. Root cron runs `hashtagTrendTracker.py` every 30 minutes (it recreates `trendingHashtags.json`), `expiry_work.py` daily and `db_health_check.py` every 5 minutes; the last connects to 82.112.226.152 and production RabbitMQ and has a 79 MB log. Replace or remove them as on production. | User | Left running on purpose: nothing was deployed. 035 drops `session_time` on dev once `online-monitor` is replaced and 24 hours pass. |
| 2026-11-26 | Production deploy of this batch: check the migrate log for `[Migration 034a] ✓ Imported from <database>` with BISFF's counts (expect about 12 venues, 105 shows, 0 delegates copied, 590 from the list, 2,460 entries, 15 categories) **before** `[Migration 035]` drops the festease tables. If 034a failed, 035 logs `⚠ Kept saas_checkins, …` and nothing is lost: fix and redeploy. Then open BISFF › Attendance › Venue entries. | User | 034a also turns on the Audience add-on for BISFF and sets its time zone to Asia/Kolkata (it has none). ADR 0010. |
| 2026-11-25 | Commit and deploy the Freecomers_backend change (branch `new_saas`: 6 models and 2 console commands deleted, 2 controllers cleaned, delegate label prefix in `FilmFestivalController`) together with this Access-Control batch. | User | Without it Laravel still has models for tables migration 035 drops. Nothing calls them, so it won't break, but the code would point at missing tables. |
| 2026-11-24 | Production: before deploying the API review fixes, check whether review stages of festivals 40, 1 or 126 have been disappearing (old migration 013 deleted them on every deploy). After deploying, check the migrate log for `[Migration 035]`, `[Migration 036]` and `[Migration 038]` (keep the backup files they name; a `⚠` line from 038 means scans point to deleted shows and need a look). | User | 035 drops 22 unused tables (including 6 from the retired festease app), 036 drops 18 unused columns, 038 removes orphan rows; each backs them up to `backend/logs/db-backups/` first. |
| 2026-11-23 | Optional: pre-fill the email on Freecomers signup from the invite link (`/signup?email=…`) | Freecomers web team | `freecomers_frontend_next` (separate repo). FestiPlus would then add the email to the link. |
| 2026-11-20 | Production: set delegates whose category is not one of the festival's (e.g. Sarang Bhakra, BANGALORE_GENERAL) to the festival's category: preview + UPDATE query given in chat on 2026-11-20. | User | Data only; the code fix stops new ones after deploy. |
| 2026-11-20 | Production: after the next deploy, check the migrate log for `[Migration 027] … 1 change(s)` (time zone set) and `[Migration 030] ✓ festival …: N of M scan(s) re-marked`; then Attendance shows today's scans as valid inside their windows. | User | The "server time zone must be IST" item below is no longer required once this is deployed. |
| 2026-11-19 | Production: optional wider check for auto-added Admin rows, for every admins id: ``SELECT ueg.user_id, ueg.event_id, e.name FROM user_event_groups ueg JOIN `groups` g ON g.id = ueg.group_id JOIN events e ON e.event_id = ueg.event_id WHERE g.group_key = 'admin' AND ueg.user_id IN (SELECT id FROM admins);`` | User | 2026-11-19: the check for the first admins id returned no rows on production. Only needed if production has more than one admin. |
| 2026-11-19 | Production: set KASHISH's edition: `UPDATE events SET edition = 'Edition 1 · 2026' WHERE name = 'KASHISH x BENGALURU 2026' AND is_deleted = 0;` | User | Check the row with a SELECT first; one row only. Not a deploy step. |
| 2026-11-18 | Production: run the read-only check (`venues` columns; `voting_enabled`, `screening_block_kashish_films`, `data_seed_log`, `kashish_movies` present) and send the output. After the next deploy, check the deploy log for `FAILED` migrations, then press **Import films from Kashish** in Settings › Audience › Screenings if shows are still missing | DevOps / Festival team | Confirms whether migrations 026–028 ran on production. The venue fix works with any `venues` columns. |
| 2026-11-14 | Production server time zone must be IST (attendance windows use the server's local time) | DevOps | Check `timedatectl` on the production host. |
| 2026-11-12 | Ask Kashish to rotate the API key printed in their guide, then update `KASHISH_API_KEY` in dev and prod `.env` | Team | The guide's examples show our live key. Their Movies API guide (2026-11-18) prints a key again. |
| 2026-11-14 | Ask Kashish whether shorts are voted on individually or as a package | Team | The Movies API lists each short as its own film, so individual voting is assumed. |
| 2026-11-12 | On production, open Settings › Audience › Audience Voting Rules for KASHISH x BENGALURU 2026: set **Where audience votes come from** = Kashish Pride app and **Kashish event ID** = EF3j920261, then Save and run Voting › Sync status › Sync now | Festival team | Root cause of prod showing the screening-QR tabs on /voting: the vote source is per festival in each database and was set only on dev (dev festival 40; prod's KASHISH has another ID). |
| 2026-11-12 | Production backend `.env`: set `KASHISH_API_KEY` | DevOps | The code has no fallback key; without it Kashish sync stops with "API key is missing". |
| 2026-11-12 | Production: run `node migrations/run_all_migrations.js` (018–025) | DevOps | 023 `kashish_sync_state` (Kashish sync), 024 `qr_print_log` (print history) and 025 (clears stale pass days) are needed by the deployed code. |
| 2026-11-13 | Production server: check headless Chrome can start for the backend user (Chrome system libraries; the Jenkins `npm install` adds `puppeteer`, which downloads Chrome into `~/.cache/puppeteer`, and `archiver`) | DevOps | Needed by Print dialog › Card › Download PDFs. If Chrome cannot start, the button shows "Could not make the PDFs" and the backend log has `[CardPdf]`. |
| 2026-11-13 | Production backend `.env`: add the `MAIL_*` keys (same account as production Laravel) | DevOps | Without them the "Email the updated confirmation" option reports "Email isn't set up on the server". |
| 2026-11-13 | Production: fill Settings › Audience › Step 4 for KASHISH: Screening Hours, Donation Link, and the Confirmation email fields (address, organiser, donation message, app name, description, Android and iOS links) | Festival team | Used by the updated confirmation email; empty sections are left out. Dev festival 40 has the values to copy. |
| 2026-11-10 | Send the Kashish API requests to the Kashish team | Team | [kashish-votes-api-requirements.md](kashish-votes-api-requirements.md). Most important: a festival/edition filter, plus keep sending email and mobile on every vote. |
| 2026-11-10 | Set the KASHISH voting period | Festival team | Settings › Audience › Voting Rules → "Voting from / to". Until it is set, votes from any date count, including 77 votes from before July. |
| — | Set `FREECOMERS_API_URL` in the production `.env` | DevOps | If it is unset, it falls back to a host worked out from `FRONTEND_URL`. |
| — | Deploy the pending Laravel and Next.js fixes to production | DevOps | Production deploy only; they are not in this repo. |

## Done

- **2026-12-18: Deploys use release folders, with a database backup, health checks and rollback** (`deployed`, production 18 Dec 2026, merge 2710882; both servers moved to the new layout by hand first). Jenkins used to rsync over the live folder (the dev git working copy included), run migrations after the new code was already live and roll nothing back. Now the build is packaged once with a checksum and [deploy/activate.sh](../deploy/activate.sh) puts it live in `/var/www/Access-Control-deploy`: `releases/<id>` with `shared/.env` and `shared/logs` linked in, `npm ci --omit=dev`, a database backup on production (`backups/db`, last 10), migrations before the switch (a failure stops the deploy and leaves the live release alone), `current` switched atomically, pm2 reloaded from [deploy/ecosystem.config.cjs](../deploy/ecosystem.config.cjs) (cluster mode, so a reload has no gap), then the API and the site checked through nginx and Jenkins' public check; a failure puts the previous release back. `ACTION=rollback` in Jenkins or [deploy/rollback.sh](../deploy/rollback.sh) goes back by hand. Also: gitleaks secret scan (`.gitleaks.toml` lists two false positives), backend syntax check, frontend lint in the pipeline; `npm ci` without the `npm install` fallback; the unused Google client ID removed from `LoginPage.jsx` and the Jenkinsfile (sign-in goes through the backend). Dev: nginx serves `current/frontend/dist`, pm2 runs from `current/backend`, `/var/www/Access-Control` stays a working copy that deploys don't touch. Verified on dev with test packages: a good release with backup (23 s; 8.2 MB dump, 188 tables), a failing migration (not switched, half-made release removed), an API that doesn't start (switched back, previous release healthy), rollbacks one back and to a named release, bad ids and checksums refused; a request every 0.2 s through a deploy and two rollbacks had no errors. First runs on the new pipeline found three faults, all fixed: leftover build output in the Jenkins workspace tripped the secret scan (`git clean -ffdx` after checkout); Jenkins drops an env var set to an empty string, so the dev deploy stopped after the upload (`${ACTIVATE_FLAGS:-}`); production's DB password has a `#`, which an option file reads as a comment, so the backup refused and the deploy stopped before migrating (values now quoted). Production: backup 10.6 MB (188 tables) before migrating, and a request every 0.5 s through the deploy had no errors.

- **2026-12-17: Phones: top bar no longer pushed out, page bottoms no longer behind the toolbar** (`deployed`, production 17 Dec 2026, merge c475969). On phones the app frame is 100dvh (visible height) but the scrolling area `.fc-main-viewport` was still 100vh (height without the browser toolbar), so the frame itself scrolled by the toolbar's height: the top bar went above the screen (iPhone and Android) and the bottom of pages, such as the Communications pager, sat behind the Android toolbar. In the phone shell block of `index.css`: the scrolling area is `height: 100%` of the frame, the frame can't scroll, `body` / `#root` lose their 100vh minimum, dialog backdrops use the visible height. `Layout.jsx`: the top bar's hide/show ignores iPhone's bounce positions. All pages on phones. Verified by simulating an 80px toolbar (old rules: frame scrolls, top bar ends 80px above the screen; new: frame doesn't scroll, top bar at the top); dashboard 34/34, paging 15/15, header checks at 390/360px; desktop unchanged. Needs a check on a real iPhone and Android phone.

- **2026-12-17: Communications: New email beside the title on phones** (`deployed`, production 17 Dec 2026, merge c475969). On phones the shared page header wrapped New email onto its own line under the description, left-aligned. For Communications only (other pages' headers can hold several buttons), the header is a two-column grid on phones: title and New email on one row, the description below at full width (`index.css`). Verified at 390 and 360px, light and dark (same row, no overlap, no sideways scroll); desktop unchanged; dashboard 34/34, paging 15/15.

- **2026-12-17: Communications: Sent and Recipients as compact cards on phones** (`deployed`, production 17 Dec 2026, merge c475969). The recipients table's phone rules came before the normal `.fc-mail-table` rules in `index.css`, so on phones every cell kept its padding and divider and sat on its own line; the Sent rows stacked five lines. Now one phone block after all those rules: a Sent card shows the subject with the status on its right, then one line "N people · date · sender" (`.fc-mail-phone-meta` in `SentEmailsTab.jsx`, hidden on desktop) across the card; a recipient card shows name, address, who they are, then the status with its time or failure reason on one line, inside a card; "Find a recipient" spans the width. Verified at 390px on sample data (screenshots; no sideways scroll); desktop table unchanged; paging 15/15, dashboard 34/34.

- **2026-12-17: Communications: Sent list and recipients are paged** (`deployed`, production 17 Dec 2026, merge c475969). `GET /api/comms/messages` returned only the latest 200 emails (older ones couldn't be seen or found) and `GET /api/comms/messages/:id` every recipient at once; search and the status chips ran in the browser. Now both page on the server (`comms.controller.js`): Sent 25 a page (25/50/100, remembered: `fc_comms_sent_page_size`), search by subject or sender over every email, `around=<id>` opens the page holding the email you came back from (still highlighted); recipients 50 a page (`fc_comms_recipients_page_size`), `status` and `q` filter on the server, the chip counts still cover everyone. Shared `Pagination` and the `.fc-pg-bar` pager (`SentEmailsTab.jsx`); older answers are dropped while an email is sending and the page refreshes. Verified: dev data through the controller (paging fields, search by sender, `%` matched literally, status filter, out-of-range page clamped); sample data with 105 emails and an 860-recipient email: 15 paging checks (pages, rows per page remembered, server search, highlight after coming back, recipients pages, Failed chip, recipient search, 390px) and the 34 dashboard checks.

- **2026-12-17: Four more pages use the full width** (`deployed`, production 17 Dec 2026, merge c475969). Removed the page caps from Team › Add member and Group Config (`.fc-team-add-page`, 1180px), the pass template editor (`.fc-pt-page`, 1280px, centred), the Discount form (`.fc-disc-form-page`, 880px) and the Communications demo tabs (`.fc-comms-compose` 860px, `.fc-comms-rows` 1100px), per design.md §1 rule 6. The discount uses dialog (`.fc-disc-uses`) keeps its cap (a dialog). Verified at 1916px against the dev backend (test festival 14692, through a local build): Add member, New custom group, New coupon and New pass template end at 1880px with their summary/preview panels on the right; demo tabs on sample data likewise; 390px: no sideways scroll.

- **2026-12-17: New email and sent email pages use the full width; design rule** (`deployed`, production 17 Dec 2026, merge c475969). New email was capped at 960px (`.fc-mail-compose-page`, plus 860px on `.fc-mail-compose`) and a sent email's page at 1100px (`.fc-mail-detail`) while the page header spans the full width; the caps are gone (`index.css`). New rule in `docs/design.md` (§1 rule 6, §7.1) and `CLAUDE.md`: pages and their sections use the full width of the content area; fixed caps only for dialogs, single fields, help text and tiles. The other pages that capped their width were fixed next (entry above). Verified on sample data at 1916px (both pages end at 1880px, the header's edge) and 390px (no sideways scroll); dashboard checks 34/34.

- **2026-12-17: Template tiles no longer repeat the name** (`deployed`, production 17 Dec 2026, merge c475969). Save as template suggests the subject as the name, so templates saved that way ("Leave" / "Leave") showed the same text twice. A tile's second line is now the subject only when it differs from the name; otherwise the start of the message as plain text (paragraphs spaced, read with `DOMParser`, so nothing in it runs), or "No message" (`TemplateTiles.jsx`). Verified on sample data: a template named like its subject shows its message, one with an empty message shows "No message", a script tag in the message didn't run; dashboard checks 34/34; lint.

- **2026-12-17: New template tile follows the last template** (`deployed`, production 17 Dec 2026, merge c475969). The template list stretched over all free space (`flex: 1`), so New template sat at the far right even with one template. The list now takes only the width its tiles need (`flex: 0 1 auto`, `index.css`): New template comes right after the last template while they fit, and stays at the row's right end once the row scrolls. Verified on sample data at 1916 px with 8 templates (row scrolls, New template at the right end), 3 and 1 (New template 16 px after the last tile), and at 390 px (below the templates, no sideways scroll); dashboard checks.

- **2026-12-17: Communications dashboard uses the full page width** (`deployed`, production 17 Dec 2026, merge c475969). `.fc-comms-dashboard` kept the mock's `max-width: 1120px`, but in the page the header (title, emails left, New email) sits outside that box, so on wide screens Templates and Sent stopped short while New email sat at the right edge. The cap is gone (`index.css`). Verified: dashboard checks on sample data (33 of 34; the other expects the old "Send a test to me" label), measured at 1916 px: dashboard, Sent table and New template tile end at the New email button's edge.

- **2026-12-17: Payouts fee labels** (`deployed`, production 17 Dec 2026). The Payouts tooltip called the Freecomers fee (the festival's payout cut, `commission_amount`) "Platform fee", so KASHISH Pride Film Festival (platform fee override 0%, Freecomers fee override 3%) showed "Platform fee ₹45". Now "Freecomers fee (3%)" with the payment's stored rate; the Total Deductions card reads "Freecomers fee, transfer fee & GST" (`PaymentsPage.jsx`). Admin panel (`freecomers_frontend`, Festival Payments overview and detail): no fixed 3% / 6% / 9% labels (each festival's own rates); the refund window and table rows show stored amounts instead of guessing 3% / 6% (the refund window showed a 3% platform fee for a 0% festival). Verified: production data for the payment (platform fee 0%, Freecomers fee 3% = ₹45, overrides saved 2 Nov, paid 13 Dec); lint; admin build.

- **2026-12-08: Payouts › Tax Invoice no longer depends on the retired festease app** (`committed`; backend reloaded on dev). `payout.controller.js` loaded its PDF generator with `require('/var/www/festease_backend/utils/taxInvoiceGenerator')`, an absolute path to another repo on the server: the invoice worked only where that old folder still existed (and its own Puppeteer browser), otherwise `GET /api/payouts/:paymentId/receipt` answered 500 "PDF generator is not available". The template and helpers now live in `core/services/taxInvoice.service.js` (logo `core/assets/logo-red.png`) and render through `cardPdf.htmlToPdf()` on the shared browser. Verified: `node --check`; a sample invoice and the real receipt endpoint for a test-festival payment (28) both return a PDF; the rendered page shows the logo, parties, fee table and net settlement.

- **2026-12-08: Lean requirements for the demo pages + requirements-doc gap report** (document only, no code change). New Google Doc "FestiPlus demo pages: lean requirements" (https://docs.google.com/document/d/1CJWSJO7SDrQAfrLmDteKuLBaH1-UlFaujBwyb6ItA8s/edit): Overview, one tab per demo page (Dashboard, Tasks, Schedule, Guests & Hospitality, Sponsors, Communications, Discovery, Analytics) with lean requirements tagged [Built] / [Gap], what is left out and what changed from the full spec, and a "Doc vs project" tab comparing the "Freecomers Festival - Prototype Brief" doc with the code (changed in code, in doc only, in project only, suggested doc updates). Notable: Marketing & Laurel sidebar links (/submission-buttons, /laurel) have no pages; Discount & Waiver, Analytics, Badges & Passes, Bulk QR and Lost Badge have no doc tabs. Verified by reading the doc back (10 tabs, 51 [Built], 18 [Gap]).

- **2026-12-07: Settings › Audience title is "Audience & Delegate Settings"** (was "Audience & Delegate Operations"; `AudienceSettingsPage.jsx`) (`deployed` 2026-12-07; frontend built on dev). Verified: lint exit 0; the new title is in the built bundle.

- **2026-12-07: New page look on real-data pages, test festival only** (`deployed` 2026-12-07; backend reloaded and frontend built on dev). Voting, Attendance, Registration (On Spot, Assign QR, Lost Badge), Payouts and Team get the shared look only for festivals in the new `NEW_LOOK_EVENT_IDS` (dev: 14692); every other festival is unchanged.
  - Switch: `env.newLookEventIds` → `GET /festivals/:id/config` `demo.newLook`; `hooks/useNewLook.js`; `Layout.jsx` adds `.fc-look-v2` to `<main>`.
  - With it on: `PageHeader` on Voting (both layouts; the vote-source note as an `AlertBar`, plain `Tabs` with counts), Attendance (exports in the header), Registration (`RegistrationHeader`: no breadcrumb or tagline, plain `Tabs`), Payouts (bank button in the header, `StatRow` instead of the 4 boxed cards); Team filter counts as plain text. `.fc-look-v2` styles (index.css, end): calmer cards, Voting board tabs as underline tabs, its banners and hints in the AlertBar style, open tables, neutral category / group / transfer-id chips, quiet Tax invoice and CSV buttons, Payouts tabs left-aligned plain.
  - Verified: lint exit 0; config controller called on dev data: 14692 `newLook: true`, KASHISH (40) `false`; harness with captured read-only responses (test festival and KASHISH): all five pages light/dark, no sideways scroll at 390 px, no page errors; without the switch the pages render exactly as before.

- **2026-12-07: Demo modules clean-up, step 3 of 3: Submissions, Communications, Analytics + final pass** (`deployed` 2026-12-07; frontend built on dev). All 9 demo-data pages now use the shared pieces (`PageParts.jsx`, design.md § 7.10).
  - Submissions (`SubmissionPage.jsx`, every festival, not only demo): title "Submissions" with "N films"; tabs plain (no red count pills; outranks the older `!important` tab rules); category as plain text (the inline pill/pencil editor removed; change it in the film drawer, which already had it); stage pills neutral chips with a coloured dot; clicking a row opens the film (jury: the review page); one visible button, Advance, and a More menu (View details, Reject film) on desktop and phone cards; "Juror Breakdown" a small text link.
  - Communications: shared header (channel / post / announcement counts) and tabs; post / announcement / template statuses as chips instead of coloured capitals; figures rows instead of the stats line; row actions: one next step (Publish now / Edit) + More (Edit, Delete); unread counts neutral.
  - Analytics: shared header and tabs; figures in the shared style (smaller numbers, plain labels, top/bottom rules); bars 4 px.
  - Verified: lint exit 0; harness screenshots of all 9 pages light/dark, no sideways scroll at 390 px on any; Submissions: a row click opens the drawer, More lists View details / Reject film and does not open the drawer, Reject and Advance open their windows; tab colours checked in light and dark; no page errors.

- **2026-12-07: Demo modules clean-up, step 2 of 3: Dashboard, Sponsors, Schedule, Discovery** (`deployed` 2026-12-07; frontend built on dev). Same shared pieces as step 1 (`PageParts.jsx`).
  - Dashboard (`DemoDashboard.jsx`): header with day and date, 4 figures, Needs attention shows the top 3 (Show all 8), next 5 shows instead of the whole day, next 4 arrivals, 3 tasks / 3 deliverables (one received bar instead of a bar per sponsor) / 3 communications, the pipeline as a plain list; each section links to its page. Page about 1,590 px instead of 2,780. `festivalName` prop dropped.
  - Sponsors: header + 4 figures (Received, Still to come, Deliverables done, Overdue); tier as plain text; sponsor Edit / Delete in a More menu (Delete keeps the inline confirm); deliverable rows: due · category · show, status chip, one action + More (Edit, Delete with a themed confirm); neutral received bar.
  - Schedule: title "Schedule", Add show primary, Optimize by AI a plain quiet button (no gradient); day figures (shows, guests arriving, conflicts); conflicts in `AlertBar`; show cards neutral with only the type's colour on the left edge (conflict: red edge and time).
  - Discovery: the two big cards → shared tabs (Films 8 · Jury 9) with search; the info sentence removed; figures (Films: shortlist / requested work as filters; Jury: slots filled, awaiting reply, available); category / type as a dropdown; film rows: neutral tile, one meta line, first award + "+N more", "Request screening" text button and a star icon; jury cards: type in the meta line, status chip, one action (Invite / Mark accepted) + More (View profile, Withdraw, Remove).
  - Verified: lint exit 0; harness light/dark/phone screenshots, no sideways scroll at 390 px; Show all 3 → 8; a deliverable's Start/Mark done changes its chip; Delete deliverable → themed confirm → row removed; Delete sponsor → inline confirm; star + shortlist filter; no page errors.

- **2026-12-07: Demo modules clean-up, step 1 of 3: shared page pieces + Tasks and Guests** (`deployed` 2026-12-07; frontend built on dev). Owner found the demo pages messy; plan: one shared look, rolled out in 3 steps (this pilot, then Dashboard / Sponsors / Schedule / Discovery, then Submissions / Communications / Analytics).
  - New `components/common/PageParts.jsx` (`PageHeader`, `Tabs`, `StatRow`, `StatusChip`, `RowActions` with a keyboard More menu, `AlertBar`), `.fc-ui-*` styles in `index.css`, `MoreHorizIcon`; `docs/design.md` § 7.10. Initials circles neutral grey everywhere.
  - Tasks: header + 4 figures (Done %, Overdue, Due in 2 hours, Unassigned as a filter), shared tabs with search; cards are 2 lines (priority dot + title; due · department · actions · initials), description and show link open from the title; one action per card (Start / Mark done / Reopen) + More; Done column folded by default; column heads one neutral line.
  - Guests: header + 4 figures (Need a pickup as a filter), conflict in `AlertBar`, shared tabs; 5 columns (Guest with role · film, Arrival, Hotel, Status chip with pickup line, actions); no pink row, no coloured capitals; next step + More (Open details, Edit guest); rows open with Enter/Space.
  - Verified: lint exit 0; harness light/dark/phone screenshots, no sideways scroll at 390 px; Start moves a card (9/5/4 → 8/6/4), More opens with Enter, focuses its first item, closes with Esc; Done fold; Unassigned filter; Guests More › Edit opens the form; no page errors.

- **2026-12-07: Tasks page tidied; generic default registration form** (`deployed` 2026-12-07; backend reloaded and frontend built on dev).
  - Tasks: heading "Tasks" (was "Operational Tasks"); removed the Tasks Board / Schedule pill bar from Tasks and Schedule (the sidebar has both) and its `.fc-sched-subnav` CSS.
  - Registration form: a festival without a saved form (Settings › Audience) got the KASHISH template (KASHISH title, Trans* option, "Community Affiliation", "Did you attend KASHISH 2025 in Mumbai?", 18+ wording, NGMA venue). New festival-neutral `standard_delegate` template in `registration-form-templates.js` is now the default: contact details, optional DOB and gender, pass type, day-pass days built from the festival's own dates, the festival's categories, updates/directory consent and a plain "information is true" confirmation; venue and dates from `film_festivals` (`venueText()` also reads the JSON-array venue). One `buildActiveSchema()` replaces the two copied fallbacks in `audience.controller.js` (staff and public form endpoints); a saved form is filled from the template it was built on, so KASHISH keeps its own FAQs and policy. `pass-templates.controller.js` uses the standard fields when there is no saved form. `kashish_lgbtq` stays as a selectable template.
  - Verified: `node --check`; lint exit 0; form endpoint called against dev data: test festival 14692 gets "Delegate Registration" with days Fri 25 Dec to Mon 28 Dec and its PVR ICON venue; KASHISH festivals 40 and 14693 return their saved KASHISH forms unchanged (8 FAQs). Production KASHISH also needs its saved form for its wording to stay; if it has none it gets the standard form.

- **2026-12-05 Payouts is a core module** — `deployed` (main `13ca28c`, 5 Dec). On production Payouts is core and on for all 13,816 festivals with modules (they already had it, so 040 added none). Asked by the user: Payouts is on for every festival and can't be switched off in the SaaS console (shows "Always on", like Discount & Waiver).
  - `sync_specs_to_database.js`: `payouts` type `addon` → `core`. New [migration 040](../backend/migrations/040_enable_payouts_core_module.js) (after the sync in `run_all_migrations.js`) adds Payouts to every festival that already has modules; on dev it switched Payouts on for 9 festivals (13,825 in total). `toggleFestivalModule` already refuses switching off core modules; the admin panel locks the switch from the module type.

- **2026-12-05 FestiPlus email switched on in production** (owner's decision) — production `.env` only, no code change.
  - Production FestiPlus had no `MAIL_*` keys, so desk confirmations, updated confirmations, team invitations and "You've been added" emails were skipped ("Email isn't set up on the server"). Copied `MAIL_HOST/PORT/USERNAME/PASSWORD/ENCRYPTION/FROM_ADDRESS/FROM_NAME` from the Laravel production `.env` (Amazon SES, ap-south-1, port 587, from "Freecomers" <info@freecomers.com>); backup `backend/.env.before-mail-202612050820`; `pm2 reload access-control-backend`.
  - Verified: a test email through `mail.service.sendMail` on production was accepted by SES (250 Ok). Nothing is sent retroactively; emails go only when staff tick "Email the confirmation" / "Email the updated confirmation" or add team members.

- **2026-12-05 New presence script on dev** (Freecomers_backend `scripts/online_offline/`) — dev only; production still runs the old script.
  - Installed to `/opt/freecomers/scripts/online_offline/` with its settings in `/opt/freecomers/scripts/online_offline.env` (chmod 600; RabbitMQ API on 127.0.0.1:15672; DB through 147.93.105.85 because MySQL root@localhost only allows socket login). `online_offline.service` enabled and running; the old `online-monitor.service` (patched `online_offline_track.py`) stopped and disabled, files kept for rollback.
  - Verified: the script's 7 unit tests pass; a 70 s dry run (31 passes a minute, 0 errors, nothing written); live: first summary 31 passes, 0 errors, no open DB transactions; a real browser session marked Filmmaker B online within 5 s and offline 60 s after leaving, with last_activity set to the moment they left.
  - Next: production after a day on dev (old script `/opt/freecomers/scripts/online_offline.py`, service `online_offline`; its settings file needs production's DB and RabbitMQ logins); a later FestiPlus deploy then drops `session_time`.

- **2026-12-05 Follow-ups: finance OTP, home carousel, dev competition service** — `deployed` (Freecomers_backend main `7322096`, release 67).
  - Finance settings: GST, global platform fee and Freecomers fee saves are refused without the OTP (they used to save when it was left out); GST sent through the platform-fee or festival bulk endpoints also needs the OTP and a 0–100 rate (it had no check at all). Tested on dev 11/11 with unchanged values; on production confirmed in the deployed code (write requests to production's admin endpoints were not sent).
  - Home carousel: the 24-hour cache moved from `public/` (root-owned release folder, so every visit rebuilt it and logged an error) to `storage/app/home_page_carousel.json`; on production the file now exists, owned by www-data, and no carousel errors since the release.
  - Dev: `competition-api.service` stopped and disabled (it called production's removed trigger URLs and an unreachable old database).

- **2026-12-05 Attendance downloads** — `deployed` (main `a46af41`, 5 Dec). On production, KASHISH x BENGALURU 2026 (event 14693): summary CSV 16 shows with totals matching the database (1,052 check-ins, 1,034 in window, 18 outside, 413 unique delegates), PDF in about 3 s, busiest show's CSV 144 rows. Same day: SaaS console core modules "Always on" (freecomers_frontend main `ee28ffa`) deployed.
  - New [attendanceExport.controller.js](../backend/src/core/controllers/attendanceExport.controller.js) and two routes in `audience.routes.js` (`attendance:export`): show summary `GET /api/attendance/shows/summary/export?format=csv|pdf` (one row per show with venue, seats, check-ins in / outside the window, unique delegates, % of seats, audience vote, totals; PDF A4 landscape with summary tiles, totals once at the end) and one show's check-ins `GET /api/attendance/shows/:showId/export` (CSV, festival time zone, delegate label and current badge number). Reuses `showWindows.listShows`, `venues.service.listEventVenues`, `delegateLabel.service`, `utils/csv.sendCsv`, `cardPdf.htmlToPdf`.
  - [AttendancePage.jsx](../frontend/src/core/pages/AttendancePage.jsx): "Show summary" CSV / PDF in the header and "Download this show's check-ins" under the show picker, only with `attendance:export`; `.fc-att-*` styles in `index.css` (buttons full width on phones). CLAUDE.md updated.
  - Verified on dev: KASHISH x BENGALURU (event 40) summary 16 shows + totals matching the database (5 scans: 1 in window, 4 outside, 1 delegate); BISFF (event 1156, 105 shows with venues and seats) fills venue, seats and %; TINY TAILS check-ins CSV lists the 5 scans with local times, KB26-0303 and badge 270167; another festival's show 404; no format 400; volunteer 403. PDFs checked as images (1 page for event 40, 10 pages with repeated headings for 1156). Headless browser: buttons for admin, none for a volunteer, all three downloads 200 with the right file names, no page errors, 390 px without overflow (7/7).

- **2026-12-04 Production release** (coupon feature, Phase 8 and everything on `new_saas`) — `deployed`.
  - Merged `new_saas` into `main` in order and checked each on production (31.97.239.167): Freecomers_backend `26cff96` (release 65; 3 coupon migrations ran; config now cached), Access-Control `b5bb68e` (migrations 031–039: festease import 2,460 venue entries and 590 uploaded-list delegates, unused tables and columns dropped with backups in `backend/logs/db-backups/`, `session_time` kept while the old presence script writes it, 5 foreign keys, Discount & Waiver on for 13,816 festivals), freecomers_frontend_next `35e253d`, freecomers_frontend `590ee47` (Jenkinsfile now uses the `node22` tool; `NodeJS-25` no longer exists in Jenkins, which had failed every admin build since 24 Nov).
  - Fixed before release: coupon wrong-code limit now trusts nginx's X-Real-IP when the request comes from the server's own address (production proxies to nginx + PHP-FPM on 31.97.239.167:1000); admin finance OTP hint returned only with APP_DEBUG (production runs APP_ENV=local).
  - Production server: fresh DB backup `/backup/mysql/freecomers_database_prerelease_20261204_1236.sql.gz`; crontab saved to `/root/crontab.before-release-20261204`, then `schedule:run` added (log `shared/storage/logs/scheduler.log`) and the `expire_work.py` and direct `festival-payments:sync-transfers` lines removed; `competition_scheduler.service` stopped and disabled. **Mistake:** the `schedule:run` line was added to root's crontab, so at midnight (5 Dec) it created the day's Laravel log as root; php-fpm (www-data) couldn't write to it and every API request returned 500 until storage was given back to www-data and the line changed to `su -s /bin/sh www-data -c "cd /var/www/Freecomers_backend/current && php artisan schedule:run >> /var/www/Freecomers_backend/shared/storage/logs/scheduler.log 2>&1"` (5 Dec). Follow-up the same day: the pm2 `laravel_queue` worker (root) removed from `ecosystem.config.js` and pm2 (Supervisor's www-data workers run the queue), and the Laravel Jenkinsfile now runs `chown -R www-data:www-data` on shared storage and `bootstrap/cache` after the artisan steps.
  - Verified: all sites 200, pm2 apps online, scheduler running each minute, no new Laravel or FestiPlus errors from the release.
  - Production demo data: on 5 Dec the three `DEMO_*` keys were set to 14692 (the test festival) on production at the owner's request, reversing ADR 0011's "never in production"; real festivals are unaffected.
  - Still to do: install the new presence script (`Freecomers_backend/scripts/online_offline/`), after which a later FestiPlus deploy drops `session_time`; decide the minimum platform fee; remove the dev server's SSH key from production when no longer needed.

- **2026-12-04 Discount & Waiver on phones** (coupon feature) — `deployed`; frontend built on dev.
  - Below 720px the coupon list, the Uses tab and the per-coupon Uses dialog show each row as a card: values labelled with their column (`data-label` in [DiscountsPage.jsx](../frontend/src/core/pages/DiscountsPage.jsx), `.fc-disc-stack` / `.fc-disc-stack-card` in `index.css`), action buttons in a row at the bottom with 40px tap targets. Desktop keeps the table.
  - Verified in a headless browser at 390×844: no sideways overflow on the list, Uses tab, Uses dialog, Share dialog and New coupon page; every action button on screen; desktop (1366) still shows the table header (9/9).
  - New / Edit coupon page on phones (≤640px): 16px text in every field (iPhones don't zoom in on tap), 44px fields and buttons, Cancel and Create / Save as two equal buttons across the bottom bar (clear of the home bar), 18px checkboxes with 36px rows, larger back link and "Fill in the standard text" tap areas, the snackbar full width above the bar. Code and label hints now sit under their own field (all sizes). Verified at 390×844 on both pages (10/10: font size, button size and position, checkboxes, no overflow, snackbar placement, desktop unchanged); field-error checks still 11/11.

- **2026-12-04 Demo pages only for demo festivals** (pre-release, ADR 0011 Amendment 2) — `deployed`; frontend built and backend reloaded on dev.
  - Schedule, Tasks Board, Sponsors, Guests & Hospitality, Communications, Discovery and Analytics run on demo data and showed for every festival; production has those modules on for all 13,810 festivals. They now show only for `DEMO_PAGES_EVENT_IDS` (dev `.env`: 14692; leave unset in production): [festival.controller.js](../backend/src/core/controllers/festival.controller.js) returns `demo.pages`, new [DemoPagesGate.jsx](../frontend/src/core/components/common/DemoPagesGate.jsx) wraps the seven routes in `App.jsx` with a "Coming soon" page (`.fc-coming-soon` in `index.css`), and `getPrimaryAccessibleRoute` (`utils/routePermissions.js`, called from `App.jsx` and `FestivalContext.jsx`) no longer lands a non-demo festival on Schedule, Guests or Communications. `.env.example`, ADR 0011 Amendment 2, CLAUDE.md updated.
  - Verified: oxlint (only older warnings in FestivalContext.jsx); `vite build`; API: `demo.pages` true for 14692, false for 1031 and 40; headless browser: the test festival shows all seven demo pages; with `DEMO_PAGES_EVENT_IDS` briefly emptied the same festival shows "Coming soon" with the right title on all seven and lands on the Dashboard (8/8), then 14692 was put back.

- **2026-12-04 "My Submissions" shows straight after payment** (coupon testing fix) — `deployed`; freecomers_frontend_next (separate repo) rebuilt and reloaded on dev.
  - The payment success page (`app/(main)/festivals/submission/success/page.tsx`) only set `cart_count` to 0 in memory, so `submission_count` stayed at its old value and the profile's "My Submissions" tab and the account menu link appeared only after a reload. It now reloads the account with `refreshUser()` (both counts from the server; also right when only some cart items were paid), falling back to the old cart-count reset if that fails.
  - Verified: tsc and eslint clean; headless browser on dev: moving to the success page inside the app fetches `/user/profile` again. The server's `submission_count` counts submitted and refunded entries, so it is current right after payment.

- **2026-12-04 Wrong-code limit per IP raised to 20** (coupon feature) — `deployed`; Freecomers_backend (separate repo), live on dev.
  - `FestivalCouponController`: wrong codes per 15 minutes are now 5 per account (unchanged) and 20 per IP address (was 5). Two filmmakers testing from one connection blocked each other; real filmmakers often share an address (mobile carrier NAT, a film school's or office's Wi-Fi). Guessing stays blocked because each account still gets 5.
  - Verified over HTTP on dev: A's 6th wrong code refused; B on the same IP not blocked; B refused after its own 5; a fresh account refused once the IP count reaches 20. Counters cleared afterwards.

- **2026-12-04 Cart shows each entry's price after its coupon** (coupon feature) — `deployed`; freecomers_frontend_next (separate repo) rebuilt and reloaded on dev.
  - `CartItemRow.tsx` / `FestivalGroup.tsx` / cart `page.tsx`, `CouponSection.tsx` (`entryCouponsFromSummary`): each cart entry with a coupon shows the fee after the coupon ("Free" at ₹0), the fee before it struck out, and "CODE applied: −₹X", from the payment summary the cart already fetches (`fees_calculated`, `coupon_discount`, `amount_after_coupon`). Entries without a coupon are unchanged (offer prices still show struck out).
  - Verified: tsc clean (eslint's `any` errors in these files were already there); headless browser on dev: Filmmaker B's cart shows ₹7.50, ₹15.00 struck, "HALF50 applied: −₹7.50". The Next.js scratch build now also includes the submit-to-festival loading fix made during testing.

- **2026-12-04 Coupon create and edit as pages** (coupon feature, Phase 11) — `deployed`; frontend built on dev.
  - New [DiscountFormPage.jsx](../frontend/src/core/pages/DiscountFormPage.jsx) at `/discounts/new` and `/discounts/:id/edit` (routes in `App.jsx`: `ModuleGate discounts` + `PermissionGate discount:manage`), replacing the form dialog. Same fields and rules, in five sections (Code and discount, Who can use it, Where it applies, Limits and dates, Notes and invite text), with a back link, actions pinned to the bottom, a "Discard changes" question when leaving with unsaved edits (Cancel, back link, closing the tab), and an error instead of a blank form for an unknown coupon.
  - [DiscountsPage.jsx](../frontend/src/core/pages/DiscountsPage.jsx): New coupon / Edit go to the pages; after saving the list shows "Coupon X created." / "Changes to X saved." (once; cleared from history). Shared text helpers moved to [utils/discountText.js](../frontend/src/core/utils/discountText.js). CSS: `.fc-disc-form-page`, `.fc-disc-section`, `.fc-disc-form-actions`, `.fc-disc-back`, `.fc-disc-flash`; the dialog-only `.fc-disc-form` rules removed.
  - Verified: oxlint clean; `vite build`; headless browser on dev (13 checks: routes, no dialog, sidebar stays active, create and edit with messages, discard question, reload clears the message, unknown id). The temporary PAGETEST coupon was deleted afterwards.
  - Field errors: the form checks the same rules as the API before saving, highlights every invalid field (red border, message under it, `aria-invalid`), focuses the first one and shows the problem in a snackbar (bottom right, above the action bar; "(N more fields need attention)"). [discount.controller.js](../backend/src/core/controllers/discount.controller.js) `validate()` now returns `{ error, field }` and create/update reply `{ error, field }` (duplicate code: `field: 'code'`), so server-side errors (duplicate code, bad emails) highlight their field too; backend reloaded on dev. Verified: 11 browser checks (empty form, typing clears a field's error, 150%, duplicate code and bad email from the server, dismiss); no coupon created.

- **2026-12-04 Coupons only for Filmmaker accounts** (coupon feature, Phase 10; Sridhar's Assumption 2, confirmed 4 Dec) — `deployed`; frontend built on dev.
  - Freecomers_backend (separate repo, uncommitted) `DiscountService`: `isFilmmaker()` (`users.account_type = 'individual'`); applying a code from a Film Organization account is refused with "Coupons are for Filmmaker accounts. Switch to your Filmmaker account to use this coupon."; `refreshCart` drops a coupon already on the cart with the same message (cart summary, order creation and Razorpay verify all use it); `availableFor` lists nothing. Unknown codes still get the invalid-code message and count toward the wrong-code limit. Live on dev (artisan serve).
  - [DiscountsPage.jsx](../frontend/src/core/pages/DiscountsPage.jsx): the standard invite text says to sign in with the Filmmaker account; the assigned-emails hint and the assigned line say "Freecomers Filmmaker account".
  - Verified against dev: Phase 7's 42 HTTP checks plus 15 new ones (user 1 switched to `organization` during the test, with a temporary organization row, then put back): Available coupons empty, apply refused for generic and assigned coupons, unknown code message unchanged, create-order returns 409 and removes the coupon with no order or held use, payment summary drops it, back to Filmmaker works. Headless browser: the cart shows the message under the Coupons box; Share text and form hint updated; no page errors. Dev data restored.
  - Not part of this: Film Organization accounts can still reach Submit Now, the cart and checkout (nothing blocks them; production has no organization submissions). Decide separately if they should be blocked from submitting.

- **2026-12-04 Discount & Waiver gaps from Sridhar's list** (coupon feature, Phase 9) — `deployed`; frontend built and backend reloaded on dev.
  - Invite text and sharing: [DiscountsPage.jsx](../frontend/src/core/pages/DiscountsPage.jsx) gets a Share button per coupon (dialog: editable message, Copy message, Open in email via `mailto:` with the assigned emails in Bcc when 50 or fewer, WhatsApp via `wa.me`, Copy emails, Reset to the standard text, Save for this coupon) and an Invite text field in the form ("Fill in the standard text"). The standard text is built in the browser from the festival, offer, code, dates, categories, deadlines and the festival page link. No email is sent from the server.
  - [discount.controller.js](../backend/src/core/controllers/discount.controller.js): `invite_text` (trimmed, blank = null, max 3,000; still editable after first use), `options` returns the festival name and its Freecomers page URL (`env.freecomersSiteUrl`), new `GET /api/discounts/uses` (`discount:view`, route before `/:id` in `modules.routes.js`): every use across the festival's coupons, totals, `format=csv`. Per-coupon uses share the same query helpers.
  - Uses tab on the page (`AllUses`: search, totals, CSV). Wording: module/page label "Discount & Waiver" (`sync_specs_to_database.js`, synced on dev; Sidebar; page title).
  - Other repos (uncommitted): Freecomers_backend migration `2026_12_04_120000_add_invite_text_to_film_festivals_discounts` (run on dev, rollback tested) and `invite_text` fillable; freecomers_frontend_next `CouponSection.tsx` heading "Coupons" (rebuilt and reloaded on dev).
  - Verified against dev: Phase 7's 42 HTTP checks plus 15 new ones (options, invite text create/blank/too long/edit after use, Uses tab before and after use, totals, CSVs); headless browser: title and sidebar, Share dialog (mailto with Bcc and body, WhatsApp link), Uses tab search, "Fill in", cart and checkout heading "Coupons", no page errors. Dev data restored.
  - Only individual Freecomers accounts can use coupons (Sridhar's Assumption 2): done in Phase 10, above.

- **2026-12-04 Discount and Waiver live on dev, end-to-end tested** (coupon feature, Phase 7) — `deployed`; frontend built and backend reloaded on dev.
  - Dev: `frontend/dist` rebuilt (new assets first, `index.html` last; backup `fp-dist-before-phase7.tgz` in the session scratchpad), `pm2 reload access-control-backend` (only `payout.controller.js` was newer than the running process). The Phase 5 and 6 entries below are now live on dev.
  - Tested over HTTP against dev with the Laravel API (festival 14678 / event 14692, data restored afterwards): owner API (create, duplicate and range checks, pause, locked edit 409, delete refused after use, archive, CSVs), filmmaker cart and checkout, paid path to a Razorpay test order, free checkout, Payouts list/CSV/receipt with the coupon, invoice PDF. 50 checks pass. Headless-browser screenshots of Discount and Waiver (list, form, uses dialog) and Payouts (coupon line, "No payout").
  - Fixed in Freecomers_backend and freecomers_frontend_next (separate repos, uncommitted): coupon wrong-code limit keyed on nginx's 127.0.0.1 for every visitor (now `X-Real-IP` when the request comes from nginx); an unpaid Razorpay order's holds blocked the same filmmaker's retry or dropped their coupon on reload (holds on the entry being checked out no longer count; a new checkout expires the earlier unpaid order); checkout's Coupon Discount line was hidden.
  - Not done: one Razorpay test-card payment through the paid path (needs the team).

- **2026-12-04 Payouts show coupon discounts** (coupon feature, Phase 6) — `deployed`.
  - [payout.controller.js](../backend/src/core/controllers/payout.controller.js): list and CSV carry the coupon (entry fee, coupon code, discount, fee after coupon); KPI `total_coupon_discounts`; `not_applicable` payouts (free entry, or ₹0 after a coupon) listed under Settled and counted in `settled_count` (they were in no tab before); receipt uses the recorded fee and commission (a ₹0 fee no longer falls back to the gross amount).
  - [PaymentsPage.jsx](../frontend/src/core/pages/PaymentsPage.jsx): coupon line under the fee (table and cards); "No payout" for `not_applicable` rows.
  - Verified in-process with two temporary payout rows (removed): ₹0 coupon entry under Settled, discounted entry under Pending, CSV columns and values. oxlint unchanged (2 before/after); scratch build OK. Needs the Phase 7 reload/build to show on dev.

- **2026-12-04 Discount and Waiver owner screen** (coupon feature, Phase 5) — `deployed`.
  - New [DiscountsPage.jsx](../frontend/src/core/pages/DiscountsPage.jsx) at `/discounts` (route in `App.jsx` inside `ModuleGate discounts` + `PermissionGate discount:view`; Sidebar entry after Payouts): coupon list with status filter, create/edit form (spec fields; fields locked after first use shown read-only), pause/activate/archive/delete (never used only), uses dialog, CSV exports. Styles `.fc-disc-*` in `index.css` (tokens only).
  - Backend (also uncommitted): `discounts` core module in `sync_specs_to_database.js` (`discount:view` / `discount:manage`, Admin), [migration 039](../backend/migrations/039_enable_discounts_core_module.js) (on for every festival with modules; ran on dev: 13,825), `toggleFestivalModule` refuses switching off core modules, [discount.controller.js](../backend/src/core/controllers/discount.controller.js) on `/api/discounts`. Coupon tables are Freecomers tables (Laravel migrations).
  - Verified: oxlint no new findings; `vite build` into a scratch folder (live `dist` untouched); API tested in-process (validation, duplicate code, locked-after-use edit, delete refused after use, uses, CSV; test data removed). Not yet on the dev site: needs `pm2 reload access-control-backend` and a frontend build (coupon plan Phase 7).

- **2026-12-03: UI review round 2 — Batch E, unused code and open routes** (`uncommitted`; frontend built on dev).
  - **Removed unused files** (nothing imported or routed them; moved to the session scratchpad `removed-code-20261203/`, not deleted): `pages/ReviewPage.jsx` (imported in `App.jsx` but never rendered; `/reviews` and `/review-dashboard` redirect to `/submissions`), `components/review/AdminReviewDashboardWizard.jsx`, `components/review/JudgeReviewDashboardShell.jsx`, `pages/JuryPage.jsx`, `pages/DepartmentsPage.jsx`, `components/submissions/StageCompletionModal.jsx`, `components/common/ModuleHeaderTabs.jsx`, `components/registration/BulkQrModal.jsx`, `components/registration/AssignQrModal.jsx`.
  - **Removed modals that could never open** (their `show…` state was never set to true): Registration's FAQ and CSV-import modals (+ the import handler/state) and Edit Attendee's FAQ modal; Login's unused `handleForgotPassword`; unused icon imports.
  - **Access**: `/guests`, `/chat` and `/sponsors` had no module or permission check (anyone signed in could open them by URL). They now use `ModuleGate` + `PermissionGate` with the same rules as the sidebar (guests: `guests` module + `guest:view`…; communications: `comms` or `chat` module + `comms:view` / `chat:view`; sponsors: `sponsors` module + `sponsors:view` / `manage`). `ModuleGate` gained an `anyOf` prop.
  - Not touched: `/admin` (legacy, linked nowhere but reachable by URL); `RegistrationPage.jsx` still has older unused code from a replaced desk form (lint warnings, pre-existing).
  - Verified: lint exit 0; grep shows no imports of the removed files; Admin-group grants include each view permission (spec), super admins and `*` pass `hasPermission`.

- **2026-12-03: UI review round 2 — Batch D, unnecessary text and duplicate buttons** (`uncommitted`; frontend built on dev).
  - **Winners** (`WinnersBoard.jsx`): removed the footer bar (second Export "Download Press List" + second "Back to …" + tagline), the header subtitle and the repeated "N Winners Crowned · N Award Categories Total" line; unawarded rows show "Not awarded yet" instead of a primary "Crown Winner" / "Select a winner in …" that only went back.
  - **Boards**: no "Admin View —" (Jury & Voting, Finalist), no Finalist subtitle, no second jurors/finalists count; locked button reads "Advance to {next} · N reviews pending"; shorter Nominations explainer.
  - **Review stages**: page titled "Review stages" (was "Settings & Workflow" + subtitle + "Review Pipeline Architecture"); one "Add stage" button (removed the dashed second add card); status shown as the toggle + a plain Active/Inactive label (no duplicate pill); intake card without disabled "Default Entry"/"Active (Default)" and "Awaiting Assignment to Round 1"; connectors "Next: {stage}" (no connector to a stage that doesn't exist). Stage builder: removed "Back to Pipeline" and "✕ Close" (breadcrumb + Cancel stay), marketing badges, "In-Page Stage Editor", "New Dynamic Review Stage", "Create & Deploy Review-State" → "Create stage", plain footer note and toast.
  - **Jargon**: "Unified Stage Advance…" → "Assigning reviewers also moves … to {stage}", removed the `scope_key: assigned` footnote; removed the Voting, Registration and Bulk QR taglines; Payouts: one header row (title + bank account), no tagline or boxed festival banner, no table heading repeating the tab and totals, no extra "Reversed" badge, plain "Transfer / reversal ID", tier footer without "Matches gross revenue above"; Team: "Full access" (no "Control Tower governance"), no "· internal coordination".
  - **Duplicates**: Team search "Clear" link removed (the × stays); filter drawers' "Apply Filters" (filters already apply) → "Done".
  - **Readability**: permission lists show labels ("View Submissions") and capitalised module names instead of raw keys, in the normal font; Edit Member: no wrong subtitle, no "User Profile" label, one "Permissions from these groups (N)" line instead of the read-only tag/banner/summary card.
  - **Demo pages**: removed subtitles that repeated the stats/tabs (Tasks, Guests, Communications, Sponsors) and "(demo: nothing was sent)" notes.
  - **Secondary buttons** (`.fc-btn-secondary`, e.g. Cancel) were solid blue in one CSS block → neutral outline.
  - Verified: lint exit 0; harness: Winners shows one Export and one Back, no tagline or "Crown Winner"; Jury & Voting / Finalist without "Admin View", locked button "Advance to …"; Edit Member trimmed with readable permission names; Cancel neutral.

- **2026-12-03: UI review round 2 — Batch C, theme fixes** (`uncommitted`; frontend built on dev).
  - **No more browser pop-ups**: new `components/common/AppDialogs.jsx` (mounted in `App.jsx`) with `notify()`, `confirmAction()` and `promptText()` in the theme's colours (notices top-right, errors stay until closed; confirm/prompt as a modal, Esc/Enter, destructive actions get a red button). Replaced all 76 `alert`, 24 `confirm` and 4 `prompt` calls in 24 files (handlers made async where needed); `CLAUDE.md` rule added.
  - **Dark-mode colours**: 13 undefined tokens mapped to real ones (`--fc-primary`, `--fc-surface-sunken`, `--fc-shadow-*`, `--fc-*-light-*`, `--fc-brand-subtle`, `--fc-bg-subtle`); brand red used as text now uses `--fc-brand-text` (61 inline styles, 28 CSS rules; same colour in light, readable in dark); 32 light-only inline colours → tokens (Winners board rating pills and buttons, etc.); Payouts refunded rows, the stage status pill, the permission tree (muted collapse control instead of solid red squares, brand ticks, card surfaces) and the custom group tag now work in dark.
  - **Dropdowns**: every `select` shows its arrow even where an inline `background:` wiped it (Attendee pages, filters, Voting, Audience Settings, rows-per-page selects, Screenings editor); lighter arrow in dark; the Filters drawer keeps its own icon.
  - **Symbols → icons**: ★ → `StarIcon`, ↗ → `OpenInNewIcon`, → / &rarr; → `ArrowForwardIcon`, ↺ → `UndoIcon`, ▾ → `ExpandMoreIcon`, sidebar ‹ › → rotated chevron icon; decorative ● ○ dots and the fake ⠿ drag handle removed; score filter labels without ★.
  - Verified: lint exit 0 (no browser dialogs left: grep finds none; 30 awaited dialogs, 103 notify calls); harness: Team delete → themed confirm (light/dark) → themed error notice, no native dialog; permission tree surfaces and collapse control in light/dark; Activity Log select shows its arrow.

- **2026-12-02: UI review round 2 — Batch B, wrong content shown to every festival** (`uncommitted`; backend reloaded and frontend built on dev). Fixed text or invented values replaced by the festival's own data, or hidden when missing:
  - **Public ballot** (`PublicVotingPage.jsx`): festival name from `GET /public/vote/:token` (backend now returns `festival.name`; the invented "Main Auditorium" venue fallback is gone) instead of "KASHISH PRIDE FILM FESTIVAL · BANGALORE"; no empty "Directed by · mins".
  - **Voting** (`VotingPage.jsx`): cinema QR screen shows the open festival's name; removed the "Kashish Sync" tab from the QR-voting layout (it claimed users are auto-created; Kashish festivals keep `KashishVotingBoard`); leaderboard shows the real m (`adjustment_number` now in the QR leaderboard response), real quorum instead of "Eligible" on every row, plain column names; no "Main Cinema Hall"; no "(Phase 7)" / "Per Kashish Festival rules".
  - **Attendees**: no NGMA / Nov 20–22 / 10:15 fallbacks or "NGMA registration desk" (`AttendeeEditPage.jsx`); removed the fixed "intake protocol" box with NGMA and 18+ (`AttendeeAssignQrPage.jsx`); no "(18+ Verified)" (`RegistrationPage.jsx`); `place` no longer defaults to Bengaluru when saving; identity options, day-pass options and question labels only from the festival's form (text box or a note when not set); KASHISH FAQ fallbacks removed.
  - **Audience Settings**: form preview shows the festival name, no "MINIBOXOFFICE PRESENTS", dates/venue only when set, maps link from the venue (and the gold badge title is readable in dark); loading the form no longer injects KASHISH FAQs or "Bangalore Attendee…" categories (a missing Delegate Category field gets the festival's own categories); removed "Reset to / Load Full Festival FAQs" (KASHISH content) and the KASHISH list; "None" instead of "KASHISH / LGBTQ+" preset names; real rule counts (no `|| 4`) and no invented policy rules; neutral placeholders; "Require check-in before voting", no "per Kashish Scoring Guide".
  - **Payouts** (`PaymentsPage.jsx`): removed "100% Completed"; no fake transfer ref (`trf_TR12345678` → "Not transferred yet"); category "—" instead of "Short Film"; fees from the API only (no 6% / 0.25%×1.18 estimate, no hard-coded % in tooltips).
  - **Submissions**: category pickers use the festival's categories (`availableCategories` added to `GET /submissions` from `film_festivals_categories`; the demo layer returns its own) plus categories on films — no fixed six; no country fallback list; "—" instead of "Filmmaker", "India", "Short Film", "General", "Standard", "15/16 min"; jurors without a role show "Jury"; stage names from the festival in the drawer and assign modal instead of fixed "Round 1/2"; review page heading uses the film's stage; removed "DRM Protected" (player and review page), "Secure Jury Screening · Freecomers Festival Platform", and "…in the projects database".
  - **Shell**: festival switcher shows the real Live / SaaS inactive status (no "Accepting Submissions" for all, no "2026 Edition" fallback); sidebar fallback name/initials no longer "SHASHANK"/"SH"; Analytics and Discovery use the open festival's name, not the demo festival's.
  - **Readable values**: scan result shows the category name (`category_label` added to the check-in response) instead of the code; unknown scanner "—" instead of "Volunteer"; "Delegate no." instead of "Badge Serial" on Assign QR; login placeholder `you@example.com` instead of a real address.
  - Verified: `node --check`; controllers called against dev data (test festival categories = its real one; a real ballot token returns its own festival name and venue); lint exit 0; harness: drawer category picker shows the festival's categories, no DRM/invented director; ballot shows the festival name with no KASHISH/venue/director placeholders; a platform sweep finds KASHISH/NGMA text only in the Kashish-source board (correct) and the unused `BulkQrModal` (Batch E).

- **2026-12-02: UI review round 2 — Batch A, real bugs fixed** (`uncommitted`; frontend built on dev). Three read-only reviews of every live screen found ~75 issues (batches A–E; B–E are under Needs action). Fixed:
  - **Scorecard submit from the film drawer always failed**: `FilmDetailDrawer.jsx` used an undefined `CRITERIA_DEFINITIONS` (ReferenceError) → now `activeCriteriaList`.
  - Phone heading "Juror Evaluations (2/$3)" → "Juror evaluations (2/3)" (`SubmissionPage.jsx`).
  - Removed the drawer's "Open in pipeline →" (went to `/review-dashboard`, which redirects and loses the film) and its CSS.
  - Access Denied (`App.jsx`): buttons used non-existent tokens (white-on-white in dark) → `fc-btn-primary` / `fc-sched-quiet-btn`; no raw module key; arrow icon.
  - Labels that lied: "View Results & … Rankings" / "View Official …" (they advance the stage) → "Advance to {next}"; "Change" (revokes the winner) → "Revoke" (`JuryVotingBoard.jsx`, `FinalistsBoard.jsx`).
  - Nominations phone labels "Stage" / "Round score" were swapped (`NominationsBoard.jsx`).
  - Google sign-in now works with Enter/Space (`LoginPage.jsx`).
  - Admins land on the Dashboard only when it has content (`demo.dashboard`), otherwise on the first real module (`routePermissions.js` `getPrimaryAccessibleRoute(..., { dashboardReady })`, callers in `App.jsx` and `FestivalContext.jsx`); a sign-in link with `?festival=` now goes to `/?festival=` instead of always `/dashboard`.
  - Guard: `.oxlintrc.json` now has `env` browser/es2022 and `no-undef: error` (a whole-`src` scan found no other undefined names).
  - Verified: lint exit 0 (0 errors); harness as a demo juror — scorecard submits ("Scorecard successfully submitted"), phone heading, no pipeline link, "Advance to …" on Jury & Voting and Finalist boards, "Revoke" after crowning; Google button Enter starts the redirect; Access Denied button colours in light/dark; route rule unit-checked (admin with/without demo flag, jury).

- **2026-12-02: Every tooltip in the platform follows the FestiPlus theme** (`uncommitted`; frontend built on dev). New `core/components/common/GlobalTooltip.jsx`, mounted once in `App.jsx`: when the pointer enters any element with a `title` it moves the text to `data-fc-title` before the browser shows its own tooltip (the browser's follows the OS theme, so it was dark in light mode), shows it in `.fc-global-tip` (theme colours, below the element or above when there's no room, kept inside the window, also on keyboard focus), and puts `title` back on leave. Covers all ~214 `title` uses without editing them; `data-native-title` opts out. `CLAUDE.md` Frontend note added. Verified in the harness on Submissions › Export CSV: `title` taken at once, themed tip in light and dark, restored on leave, focus works; no errors.

- **2026-12-02: Sidebar hover names in the theme's colours** (`uncommitted`; frontend built on dev). Every `title` in `Sidebar.jsx` (menu items, logo, collapse button, festival badge, profile, theme toggle, sign out) is now `data-nav-tip`, shown by one in-page tooltip (`navTip` state, `.fc-nav-tip`, `position: fixed`): beside the rail for every item when the sidebar is collapsed, and above/below the icon-only buttons (collapse, theme, sign out) when it is open; menu items in the open sidebar show none (their names are visible). The browser's `title` tooltips followed the OS theme, so they showed dark in light mode. Chrome's link-address strip at the bottom-left is browser UI and can't be styled. Verified in the harness: light/dark colours, placements, hides on leave; no errors.

- **2026-12-02: Team screens tidied** (`uncommitted`; frontend built on dev). `TeamPage.jsx`, `index.css`.
  - Individual / Organization account: an icon only (green person / blue building), name on hover and keyboard focus (`AccountTypeIcon`, `.fc-icon-tip`), in the member list, search results, the chosen-person card and Edit Member.
  - Permissions column: plain comma-separated text ("View Submissions, View Reviews, Score Submission, +6 more"), not chips; custom permissions shown as an amber tune icon (name on hover) instead of the yellow "CUSTOM" label.
  - Add Team Member: no group is pre-selected (was Jury); the summary shows only the number of permissions given ("6 permissions", no "of 56" bar); hints say what is missing (person, group or both).
  - New shared `.fc-icon-tip` tooltip (theme colours, hover and focus) for icon-only labels.
  - Member permission preview (View): only the module list; removed the "Effective Permissions for …" heading and Close Preview (the row's Hide closes it), the "Permissions Grouped by Module · N / 56 Granted · Inherited & Read-Only" line, the inherited-permissions notice and the group summary card (`PermissionsByModuleSection` `bare` prop; Add/Edit Member and Group Config unchanged). Its Expand All / Collapse All are small text links with no toolbar box (`.fc-perm-toolbar.is-bare`).
  - Verified in the harness with stub team data: list (light/dark), tooltips, Add Member with nothing pre-selected, then Jury picked → count and hint update; no errors.

- **2026-12-02: Sidebar festival card → compact switcher row** (`uncommitted`; frontend built on dev). The boxed card with the red "Switch" chip is replaced by an open row (`Sidebar.jsx`, `.fc-festival-row` in `index.css`): status dot, the festival name cut to 2 lines (full name, edition and status in an in-page tooltip in the theme's colours, `.fc-festival-row-tip`; the browser's `title` tooltip followed the OS theme, so it showed dark in light mode; the collapsed rail keeps `title`), "Edition · Live" on one quiet line, and up/down chevrons; the whole row opens the festival switcher (click, Enter or Space; `role="button"`, `aria-label`) when the user has more than one festival. The collapsed rail keeps its mini card. Also removed the hard-coded fallback name "Indie Film Festival Bangalore" (now "Select a festival"). Verified in the harness: long and short names, light/dark, click and keyboard open the switcher, collapsed rail unchanged.

- **2026-12-02: Sidebar profile pinned** (`uncommitted`; frontend built on dev). The profile footer (avatar, name, theme toggle, sign out) stays at the bottom of the sidebar while the menu scrolls behind it: `.fc-user-footer` is `position: sticky` with the sidebar's own background, covering its bottom padding (and the phone safe area when the mobile sidebar is open). `index.css` only. Verified in the harness: footer flush with the sidebar bottom at the top, middle and end of the scroll, light and dark.

- **2026-12-02: Submissions screens tidied** (`uncommitted`; frontend built on dev). Removed the "Sequential Review Pipeline & Master Catalog" phrase (the list keeps "N total entries") and the Activity Log subtitle; removed the Activity Log's four summary cards (the action chips already show the counts); Filters › Film category and Country of origin are now clear dropdowns (chevron, pointer, hover and focus, `.fc-filter-select`); the Jury & Evaluation cell of a no-jury stage now shows one line, "No jury · admin decides" (was "No jury required" plus "Admin-Only Stage"; desktop and mobile). The Flag column (and the phone card's Flag) shows only a flag icon in the flag's own colour, not a pill; its name appears on hover and keyboard focus (`.fc-flag-mark`, `aria-label` for screen readers). Applies to every festival.

- **2026-11-30: Dashboard demo overview, test festival only** (`uncommitted`; applied on dev: env set, backend reloaded, frontend built). ADR 0011 Amendment 1.
  - `DEMO_DASHBOARD_EVENT_IDS` → `getConfig` `demo.dashboard` → `FestivalContext.demo` → `DashboardPage.jsx` shows `components/dashboard/DemoDashboard.jsx` (others keep "Coming soon"). Data: `core/data/demoDashboard.js`, all computed from the Schedule, Tasks, Guests, Sponsors and Communications demo stores; pipeline from `GET /submissions`. CSS `.fc-dash-*` (reuses `.fc-ana-*` layout).
  - Sections: Day 1 of 4 line; On today / Guests / Tasks due today / Sponsorship received; Needs attention (8 items today, each linking to the page that fixes it); Today's programme (Now / Done); Arrivals; Submissions pipeline; Tasks due next; Sponsors and deliverables; Communications.
  - Verified: oxlint clean; harness at frozen times (12:10, 17:45): every section, alert link navigates, light/dark, 390 px (no horizontal scroll), no errors; a non-demo festival still sees "Coming soon"; `getConfig` flag for 14692 only.

- **2026-11-30: Demo films in the Submissions module, test festival only** (`uncommitted`; applied on dev: env set, backend reloaded, frontend built). ADR 0011.
  - **How:** `DEMO_SUBMISSIONS_EVENT_IDS` (`backend/src/config/environment.js`, `.env.example`) → `GET /api/events/:id/config` returns `demo.submissions` (`festival.controller.js`) → `FestivalContext` turns the demo on for that festival → the `api.js` interceptor answers its Submissions / Reviews / Flags calls with `demoAdapter` (`frontend/src/core/demo/submissions/`: `data.js`, `store.js`, `handlers.js`, `index.js`). Films CSV built in the browser (`SubmissionPage.jsx`).
  - **Data:** 42 films (4 new, 7 Round 1, 5 Round 2, 7 Nominations, 6 Jury & Voting, 5 Finalist, 4 Winner, 4 rejected) on the festival's **real** review stages (read from `/settings/review-states`); 5 jurors, 5 awards (all with a winner), 4 flags; reviews, nominations, award juries and about 500 activity-log entries, dated relative to today.
  - **Every screen:** list, tabs and counts, filters and search, film drawer, advance / reject / flag / bulk actions, the four stage boards with their actions (advance to results is blocked while jury reviews are pending), activity log with filters and CSV. Actions change session state only.
  - **Verified:**
    - node test of the handlers with the real stages (109–114) and the fallback stages: shapes, counts (4 + 34 + 4 = 42), filters, advance, reject, flag, the pending-review gate, winners, activity log, flags CRUD;
    - harness as event 14692: list, drawer, every board, activity log, light/dark, 390 px, no errors; the only real call is the stage read;
    - isolation: a non-demo festival's calls all go to the backend;
    - backend: `getConfig` has `demo.submissions` for 14692 only.

- **2026-11-30: New add-on module Analytics (demo data) + real "Revenue by deadline tier" on Payouts** (`uncommitted`; applied on dev: spec sync run, module on for the test festival, backend reloaded, frontend built).
  - **Module (real):** `analytics` added to `backend/src/scripts/sync_specs_to_database.js` (addon, route `/analytics`, display order 16, page `analytics_insights`, permissions `analytics:view` and `analytics:export`, admin only). `App.jsx` route behind `ModuleGate analytics` + `PermissionGate`; Sidebar add-on entry (`canAccessAnalytics`) with a new `InsightsIcon`. The SaaS console lists it automatically.
  - **Page (demo data, season recap):** `frontend/src/core/pages/AnalyticsPage.jsx`, `components/analytics/` (`GrowthTab`, `SubmissionsTab`, `TrendChart`), data `core/data/demoAnalytics.js` (347 submissions, 42 selected, the same story as the other demo pages; every total, change and insight computed).
    - **Growth Insights:** headline numbers (submissions, acceptance, **filmmaker return rate instead of gross revenue**, countries), submission source, geographic reach, **Category Insights** (renamed from Category Health, with Selection Depth merged in: Selected and **Health**, the old "Ratio").
    - **Submissions Insights:** season line, **submissions trend chart** (this edition vs last; Cumulative / Per week; deadline markers, hover/keyboard tooltip, table view), deadline tier performance (submissions only).
    - **Removed at the user's request:** Gross Revenue card, Incomplete Submissions, Review Queue Status; Revenue by Deadline Tier moved to Payouts.
    - **Exports:** CSV (real file) and PDF (printable report window), both need `analytics:export`.
  - **Payouts (real data):** `GET /api/payouts/by-deadline-tier` (`payout.controller.js` › `revenueByDeadlineTier`, `modules.routes.js`) and `components/payouts/RevenueByTier.jsx` in `PaymentsPage.jsx` above the ledger tabs. It covers every tier of the festival with Closed / Open / Upcoming, a "No deadline tier" row when needed, and a total that equals Gross Revenue.
  - **Styles and tokens:** `.fc-ana-*` and `.fc-pay-tier-*` blocks in `index.css`; new chart tokens `--fc-chart-1` / `--fc-chart-2` (validated pair, documented in `docs/design.md` 3.6b).
  - **Applied on dev:**
    - **sync script only** (not `npm run migrate`): a before/after diff of modules, permissions, grants and festival modules showed exactly +1 module, +2 permissions, +2 admin grants;
    - `events_modules` row for event 14692 only;
    - `pm2 reload access-control-backend`;
    - frontend built and synced into `dist` (previous `dist` backed up in the session scratchpad).
  - **Verified:**
    - oxlint clean;
    - the data helpers sum correctly (347 / 280 / 42);
    - the new endpoint against dev data: test festival tiers Early Bird 1 · ₹10, Regular 0, Late 0, total equals the KPI gross revenue; a festival with no film festival returns empty tiers; 401 without a token;
    - harness: both tabs, trend tooltip at the peak (Sep 2 · 54 vs 44), Per-week bars, keyboard, table view, CSV (24 rows), PDF window, tier section with the real dev response and a four-tier sample, light/dark, 390 px, no errors;
    - live: `/analytics` and `/payouts` 200 and in the bundle. Not checked signed in on the live site.

- **2026-11-30: Discovery: demo films and jury** (`uncommitted`; frontend built onto dev, ffestiplus.autovertest.com/discovery).
  - **Why:** the page showed three placeholder rows and a permissions banner. The user wanted demo data, with reference screens (Films with shortlist; Jury with invites and slots) as a guide.
  - `frontend/src/core/pages/DiscoveryPage.jsx` rewritten in the open style with two sections (kept in `?section=`). **Films:** All / My shortlist / Requested, category chips, search, rows with a generated poster tile, director and school, details, awards, logline, Save (star) and Request screening (with cancel). **Jury:** slots filled bar (5 slots), confirmed / awaiting / open, type tabs, Available only, search, people in a 3-column open grid (expertise, past juries, rating, availability), Invite / Mark accepted / Withdraw / Remove, a 6th acceptance is refused while 5 are confirmed, an unavailable person can't be invited, a profile drawer, and "Invite someone" (not on Freecomers yet).
  - **Data is demo, not from the database:** `frontend/src/core/data/demoDiscovery.js`, 8 films, 9 jury. **Films, festivals and awards are fictional on purpose** (the reference used real films and real festival awards, which would claim availability that isn't true). Dr. Anita Roy and Vikram Desai are the confirmed jury, matching the Guests page. Requests and invitations send nothing.
  - Styles: `.fc-disc-*` block at the end of `frontend/src/index.css`, tokens only.
  - **Verified:** oxlint clean; build OK; harness test: save + request, shortlist and Documentary filters, unavailable invite disabled, slots 2 → 3 → 5 of 5 and the 6th refused, Available only and Programmer filters, invite someone adds a person, profile drawer; no errors; no sideways scroll at 390 px; light and dark screenshots.

- **2026-11-30: Guests & Hospitality: demo guests linked to the schedule** (`uncommitted`; frontend built onto dev, ffestiplus.autovertest.com/guests).
  - **Why:** the page showed 0 guests. The user wanted demo data, with a reference table (guest, role, film, arrival, hotel, assigned, status) as a guide.
  - `frontend/src/core/pages/GuestsPage.jsx` rewritten in the open style: summary line (arriving today and who's next, pickups needed, rooms and hotels, badges), conflict line with **Fix on the Schedule** / Open guest, tabs (All, Arriving today, Needs pickup, Filmmakers, Jury, Speakers & press), search, aligned rows (guest + role, the show they're here for linking to the Schedule, arrival with flight and origin, hotel and room, pickup owner or "Needs pickup", status with Confirm / Mark arrived / Check in and Edit), a details drawer (arrives, leaves, hotel, pickup, badge with Issue badge, dietary, contact, notes) and an add / edit form with a live "lands too late" warning.
  - **Data is demo, not from the database:** `frontend/src/core/data/demoGuests.js`, 11 guests (filmmakers, jury, speaker, producer, press). They are the schedule's show guests, and **the schedule is the source of truth for their arrival**: arrivals are read from the show's guest entry and edits are written back (`syncGuestToSchedule`), so the Guests conflict, the Schedule conflict and Optimize by AI always agree. Hotel names are fictional; pickup owners are the demo team.
  - Styles: `.fc-guests-*` block at the end of `frontend/src/index.css`, tokens only; rows stack on narrow screens.
  - **Verified:** oxlint clean; build OK; harness test: 11 guests, the Deepa Rao conflict line, Needs pickup lists Deepa Rao, Vikram Desai and Imran Qureshi, Mark arrived + Issue badge from the drawer, editing Deepa Rao's arrival to 14:00 clears the conflict on Guests **and** on the Schedule (its drawer shows "Lands 14:00"), adding a guest landing 12:50 for a 13:00 show warns and shows a conflict; no errors; no sideways scroll at 390 px; light and dark screenshots.

- **2026-11-30: Communications: five tabs with demo data** (`uncommitted`; frontend built onto dev, ffestiplus.autovertest.com/chat).
  - **Why:** the page showed only empty chat channels. The user wanted demo data, with the user's reference screens (Festival Posts, Announcements, Email Templates, Selection Posts) as the guide.
  - `frontend/src/core/pages/ChatPage.jsx` is now the Communications shell with tabs (kept in `?tab=`): **Channels** (5 team channels, messages grouped by day, send as the signed-in user), **Festival Posts** (write, save draft, publish; list with views / likes / comments, scheduled and drafts; edit, publish now, delete), **Announcements** (audience with counts, "Sending to N…", draft / send; sent history with open rates), **Email Templates** (6 templates with trigger, last sent, count; editor drawer with merge-field buttons and a live preview filled with sample values) and **Selection Posts** (Official Selection / Award Winners / Shortlist / Custom heading, 4 designs, films from the schedule, auto-written editable caption, Square / Story / Banner, text size; the preview is a canvas, **Download PNG saves the real image**, WhatsApp and X open a share with the caption, Instagram downloads it, Copy caption; Notify filmmakers toggles).
  - Tabs live in `frontend/src/core/components/communications/` (`ChannelsTab`, `PostsTab`, `AnnouncementsTab`, `EmailTemplatesTab`, `SelectionPostsTab`, `posterCanvas.js`).
  - **Data is demo, not from the database:** `frontend/src/core/data/demoComms.js`. It tells the same story as the schedule, tasks and sponsors (same team and shows, the Long Walk conflict in #control-tower). The demo festival identity on posts and captions is `DEMO_FESTIVAL` (Indie Film Festival Bangalore). **Nothing is ever posted or emailed**: sends, test emails and notifications only change demo state and say so. Poster colours are artwork palettes baked into the PNG (they don't follow the UI theme); the UI uses `--fc-*` tokens only.
  - Styles: `.fc-comms-*` block at the end of `frontend/src/index.css`.
  - **Verified:** oxlint clean; build OK; harness test of every tab: a message sends, a post publishes, an announcement to Selected filmmakers says 42, the template editor inserts a merge field and previews Tanvi Shah / Deepa Rao and saves, Selection Posts lists 25 films with the caption written, switching to Award Winners + Award Gala + Story rewrites the caption, and **Download PNG produced a real 1080×1920 PNG**; no errors; no sideways scroll at 390 px.

- **2026-11-30: Sponsors page: demo sponsors and deliverables** (`uncommitted`; frontend built onto dev, ffestiplus.autovertest.com/sponsors).
  - **Why:** the page called `GET /api/sponsors`, which has nothing for the demo festival ("0 commercial partners · $0"). The user wanted demo data for the presentation, in the same open style as the Schedule and Tasks Board.
  - `frontend/src/core/pages/SponsorsPage.jsx` rewritten: sponsor list (tier as dot + word, committed, done / overdue) beside the selected sponsor (contact and email, received vs committed with "still to come" / "paid in full", deliverables as rows: category, due time with overdue / due soon computed live, owner initials, the linked show opening `/schedule?show=<id>`). Add / edit / delete sponsors (name, tier, contact, email, committed, received; received can't exceed committed) and deliverables (title, category, status, due day incl. up to 14 days before the festival, time, owner, show); deliverables move Start → Mark done → Reopen from their row.
  - **Data is demo, not from the database:** `frontend/src/core/data/demoSponsors.js`, 5 sponsors (Title, Presenting, 2 Gold, Silver), 14 deliverables, ₹92,00,000 committed / ₹66,00,000 received, shown in rupees (`DEMO_CURRENCY`). **Sponsor names are fictional** (Meridian Bank, ShowPass, Lumen Studios, Aperture Optics, Monsoon Tea Co.) so the demo never suggests a deal with a real company; owners come from the demo team and shows from the demo schedule. Changes stay in memory for the session.
  - Styles: `.fc-spons-*` block at the end of `frontend/src/index.css`, tokens only; on phones the summary wraps and the sponsor list becomes a sideways strip.
  - **Verified:** oxlint clean; build OK; harness test: 5 sponsors listed, Start + Mark done moves a deliverable to Done, adding a deliverable and editing the received amount work ("₹2,50,000 received of ₹5,00,000 · ₹2,50,000 still to come"), a new sponsor is added and selected, a deliverable's show link opens the Opening Night Gala on the Schedule; no errors; no sideways scroll at 390 px; light and dark screenshots.

- **2026-11-30: Schedule: add / edit shows and "Optimize by AI" (demo)** (`uncommitted`; frontend built onto dev, ffestiplus.autovertest.com/schedule).
  - **Add / edit:** Add show (or click an empty spot in a lane: venue and time pre-filled, snapped to 15 min), Edit from a show's drawer, Delete with a confirm. The form (title, type, day, venue, times, director, expected audience, synopsis, one guest with landing time and flight) warns live about overlaps, late guests and over-capacity before saving; saving is still allowed and the conflict then shows. Every change shows a notice with **Undo**; changed shows briefly pulse.
  - **"Optimize by AI"** (highlighted button): a short analysis animation, then proposed moves to tick and apply (with Undo). It is `optimizeSchedule()` in `demoSchedule.js`, a deterministic rule-based pass; **no AI service is called**. Rules per day: guests landing less than 30 min before their show are moved to the first free slot after landing; overlapping shows in a venue are moved to the next free slot; a show whose `expected` audience exceeds its venue moves to a bigger venue free at the same time. On the demo data: The Long Walk to Indie Room 20:30 and Dust & Dreams (260 expected) to Outdoor Screen; afterwards 0 issues, and a second run proposes nothing.
  - Shows now live in a session store (`getDemoShows` / `saveDemoShows`) shared with the Tasks Board (its show links and Create Task list read it).
  - Files: `frontend/src/core/pages/CalendarPage.jsx`, `frontend/src/core/data/demoSchedule.js`, `frontend/src/core/data/demoTasks.js`, `frontend/src/core/pages/TasksPage.jsx` (show store, quiet Cancel button), `frontend/src/index.css` (editing and AI styles, tokens only).
  - **Verified:** oxlint clean; build OK; node run of the optimizer; harness test: AI proposes 2 changes, Apply clears the conflict, Undo restores it, a lane click opens the form at Outdoor 12:15–13:45 and adds the show, editing Paper Moon into the Main Auditorium warns "Overlaps Blue Hour + Q&A" and saving shows the conflict, Delete removes it; no errors.
  - Note: `.fc-btn-secondary` turns solid blue under a media query at `index.css:11335` (pre-existing); the new dialogs use `.fc-sched-quiet-btn` instead.

- **2026-11-30: Tasks Board: board with demo tasks, linked to the schedule** (`uncommitted`; frontend built onto dev, ffestiplus.autovertest.com/tasks).
  - **Why:** the board called `GET /api/tasks`, which returns nothing for the demo festival. The user wanted demo data on it too, for the same presentation.
  - `frontend/src/core/pages/TasksPage.jsx` rewritten as a board: To Do / In Progress / Done columns, a progress bar, overdue / due in 2 hours / unassigned counts (Unassigned filters), department chips, search, and cards with priority, department, the linked show, due time (overdue and due soon computed live), initials and Start / Mark done / Reopen. Cards also move by drag and drop. Create Task adds a card (due day and time, assignee, show), due the next full hour by default.
  - **Data is demo, not from the database:** `frontend/src/core/data/demoTasks.js`, 18 tasks for 6 team members across 6 departments, tied to the demo schedule's shows and guests (e.g. "Reschedule The Long Walk" for the Day 1 conflict). Changes are kept in memory for the session (`getDemoTasks` / `saveDemoTasks`); a reload starts again.
  - **Linked to the Schedule:** a card's show opens `/schedule?show=<id>` on that show's day with its details open; the show's drawer now lists its tasks and links back to the board (`CalendarPage.jsx`).
  - Styles: `.fc-board-*` block at the end of `frontend/src/index.css`, tokens only. **Open layout at the user's request ("not boxy"):** no column panels or card borders; columns are a heading with a coloured rule, tasks are rows with hairline dividers and a hover highlight, priority is a dot + word, stats are plain text, departments are underline tabs, and the row's action shows on hover (always on touch screens).
  - **Verified:** oxlint clean; build OK. In a local harness of both pages: Start moves a card to In Progress, the Tech chip shows 3 tasks, Create adds to To Do (due soon, not overdue), the show link opens The Long Walk with its 2 tasks, changes survive switching pages, no errors, no sideways scroll at 390 px; screenshots in light, dark and phone.

- **2026-11-30: Schedule page: timeline with demo programme** (`uncommitted`; frontend built onto dev, ffestiplus.autovertest.com/schedule).
  - **Why:** the page called `GET /api/calendar`, which returns nothing, so it showed only day tabs. The user needed a convincing schedule for a demo.
  - `frontend/src/core/pages/CalendarPage.jsx` rewritten as a timeline: one lane per venue, shows placed and sized by start and end, day chips (red dot on days with conflicts), a day summary, a conflict strip with View, a red Now line on the current day, a legend, and a details drawer (`fc-drawer-*` classes) with guests, arrival times and a suggested fix. Escape closes it. The Tasks sub-nav says "Schedule" (also in `TasksPage.jsx`).
  - **Data is demo, not from the database:** `frontend/src/core/data/demoSchedule.js`, 4 days × 3 venues, 42 shows. Day 1 is the day the page is opened. Counts, the day's hour range, conflicts (a guest landing less than 30 min before their show, or two shows overlapping in a venue) and the suggested slot are all computed.
  - Styles: a scoped `.fc-sched-*` block at the end of `frontend/src/index.css`, `--fc-*` tokens only (works in dark mode). Short shows wrap their title through a container query.
  - **Open layout at the user's request ("not boxy", same day as the board):** day underline tabs, the day summary and conflict as plain text lines, no card around the timeline (lanes on the page with hairlines), shows as soft fills with a thin accent bar and no outline or shadow, and the drawer's conflict note, guests and task statuses as open text.
  - **Verified:** oxlint clean on the new files; build OK. Helpers give exactly one conflict on Day 1 (The Long Walk vs Deepa Rao's 19:00 landing, suggested Indie Room 20:30). Screenshots of the component in a local harness (Day 1, drawer, Day 3 dark, 390 px phone): block widths match durations, Escape closes the drawer, no sideways page scroll on a phone. The live page was not screenshotted signed in.
  - **Dev build:** built into a scratch folder and synced into `frontend/dist` (nginx root); the previous `dist` was backed up in the session scratchpad. No backend change.

- **2026-11-26: Server scripts: open Laravel routes closed, timed jobs moved into Laravel, presence script rewritten, session_time on its way out** (`uncommitted` in Freecomers_backend, freecomers_frontend and Access-Control; nothing deployed).
  - **Found:** `session_time` is written only by the presence script in `/opt/freecomers/scripts`: `online_offline.py` on production, `online_offline_track.py` as `online-monitor.service` on dev. The other scripts there have the production database / RabbitMQ admin password written in plain text. While reading the URLs they call, five Laravel routes turned out to be open to anyone, including **`POST /api/v1/admin/register`** (creates a platform admin, which is also a FestiPlus super admin) and **`DELETE /api/v1/admin/delete-user-account/{id}`** (deletes any user's profile and images). Both are on `origin/main`, the production branch. Production still had its single admin from Feb 2025.
  - **Freecomers_backend:**
    - `routes/api.php`: `admin/register` and `admin/delete-user-account` moved into the `auth:admin` group; the 3 `admin/auto-*` competition triggers, `send-applicant-status/{id}` and `trending` removed (414 routes, was 419).
    - New scheduled commands in `app/Console/Commands/Scheduled/`: `competitions:update-status` (00:01 and 11:57), `competitions:send-notifications` and `competitions:declare-results` (every minute, run only when something is due), and `work:expire-listings` (00:05). Each calls the controller code directly, logs to `freecomers_api_info` / `freecomers_api_errors`, and has `--dry-run`. Times come from `config/scheduler.php` / `.env`; they're registered in `app/Console/Kernel.php`.
    - `PostHashtagController::TrendingHashtags()` removed (the platform no longer uses trending hashtags), and the generated `public/trendingHashtags.json` deleted.
    - New `scripts/online_offline/`: the rewritten presence script (no `session_time`, statuses in memory with batched writes, offline after a 60 s grace, a RabbitMQ failure changes nothing, failed writes retried, settings and passwords from an env file, a summary log line per minute), plus unit tests, the env example, the systemd unit, requirements, `.gitignore` and a README with deploy and rollback steps and what replaced each old script.
  - **freecomers_frontend (old React app):** the two "Trending Now" blocks removed from `src/pages/Home.jsx`, along with `src/components/Trending.jsx` and `getTrending` in `FeedApi.js`. The leftover `/var/www/trendingHashtags.json` (Apr 2025) was deleted.
  - **Access-Control:** migration 035 drops `session_time`, backed up first, but only once nothing has written it for 24 hours. On dev it's kept for now, because `online-monitor.service` still writes it (212 rows in the last 24 hours).
  - **Verified on dev:**
    - Routes: anonymous `admin/register` and `delete-user-account` get 401; with an admin token they get 422 (validation) and 404 (no user 0). The removed URLs return 404; admin login and public pages still work.
    - Scheduler: `schedule:list` shows the 4 jobs; each `--dry-run` works (1 notification due on dev was not sent, because dev holds real users); `competitions:update-status` ran for real and logged its result.
    - Presence script: 7 unit tests pass; a 15-second `DRY_RUN` against dev's database and RabbitMQ read 33 usernames and 1 connected user (no changes needed), and it stopped cleanly on SIGTERM.
    - 035: keeps `session_time` while written; the guard query was checked on a throwaway copy (0 recent rows means drop, 1 means keep); `npm run migrate` passed twice.
    - Old React app: builds (into a scratch folder; the dev server on pm2 recompiled), with no new warnings.

- **2026-11-26: Seven more unused tables dropped** (`uncommitted` in Access-Control and Freecomers_backend).
  - **How they were found:** all 180 tables were checked against the three apps on `freecomers_database`: Access-Control, Freecomers_backend and TheFreecomers_backend. festi-plus-backend and AI-Analyst don't use it. The check looked for strict table references (SQL clauses, `DB::table`, validation rules, `$table`) and live Eloquent model use, and compared row counts and activity with the nightly production copy.
  - **Migration 035 now also drops:** `volunteers` (dev only, empty, no code), `chat_notifications`, `event_registration_custom_fields`, `saas_attendances`, `locations`, `scopes` (4 rows on production; scopes live in `scoping.service.js`) and `mirror_users`. Each is backed up first. `saas_attendances` goes before `saas_venues` / `saas_volunteers`, because on production it holds foreign keys to them; without it, 035 would have skipped those two.
  - **Freecomers_backend:** deleted the unused `ChatNotification` and `EventRegistrationCustomField` models and the manual `app:mirror-users` / `app:mirror-users-revert` commands. Laravel's create migrations for these tables are recorded as run on dev and production, so they are not recreated.
  - **Checked and kept:**
    - `qr_print_log`: badge print history, 2,400 rows on production.
    - `session_time`: 409,218 rows on production, still being written, but nothing on this server writes or reads it (see Needs action).
    - `jobs` / `failed_jobs`: Laravel's database queue.
    - `migrations`, and `personal_access_tokens` (Laravel's HasApiTokens).
    - `user_social_media`: Laravel profile.
    - Empty tables behind working features (FestiPlus chat, guests, sponsors, tasks, awards, Kashish receipts; Laravel videos, block lists and others).
  - **Verified:**
    - on dev, 035 backed up and dropped the 4 tables that exist there (`035_unused_tables_2026-11-26T09-31-32-343Z.json`); `npm run migrate` passed twice; dev now has 176 tables;
    - Laravel: no references left, `route:list` shows 419 routes, public festival endpoints return 200, and the log is clean after restart.

- **2026-11-26: Delegate label prefix per festival** (`uncommitted` in Access-Control and Freecomers_backend; ADR 0001 Amendment 4). The delegate label (`KB26-0275`) no longer uses KASHISH's fixed prefix.
  - **How it works:** the prefix comes from Settings › Audience › Registration form › **Delegate labels**. When that's empty, it's made from the festival's name initials plus its year, so KASHISH stays KB26 and BISFF becomes BISFF26. Labels already saved on delegates are kept, because they're printed.
  - **Files:**
    - new: `src/core/services/delegateLabel.service.js`, `frontend/src/core/components/audience/DelegateLabelSettings.jsx`;
    - changed: `audience.controller.js` (9 places, plus settings read and save), `qrCredential.service.js` (comment), `AudienceSettingsPage.jsx`, `attendeeDisplay.js` (`delegateLabelOf`), `AssignQrModal.jsx`, `AttendeeAssignQrPage.jsx`, `AttendeeEditPage.jsx`, `useAttendeeSearch.js` (comment), `index.css`, CLAUDE.md, ADR 0001 and 0005;
    - Freecomers_backend `FilmFestivalController.php`: `delegateLabelPrefix()`, used by online registration (including its running number) and the delegate pass.
  - **Verified:**
    - prefixes match between FestiPlus and Laravel for festivals 40, 1156, 14693, 949 and 1510 (KB26, BISFF26, KB26, PBISFF26, BISFF26);
    - API: BISFF delegates and its QR pool show `BISFF26-…`; festival 40 keeps `KB26-…`; settings return the default; an invalid prefix gets 400; saving "bisff" switches labels to `BISFF-…`, and clearing it returns them to `BISFF26-…` (BISFF's settings row restored afterwards);
    - `php -l`; frontend build; lint (no new warnings);
    - Puppeteer: the Delegate labels card in light and in dark at 390px, with no errors and no sideways scroll.

- **2026-11-26: BISFF 2026 festease data imported into FestiPlus** (`uncommitted`; [ADR 0010](adr/0010-festease-data-import.md)). The retired festease app held BISFF's venues, schedule, gate check-ins and uploaded delegate list in the tables migration 035 drops; they now become FestiPlus data first.
  - **Files:**
    - new: `migrations/034a_import_festease_data.js`, `src/core/services/festeaseImport.service.js`, `migrations/data/festease/festease_import.json`, `scripts/one-off/import_festease.js`, `src/core/controllers/venueEntries.controller.js`, `src/core/utils/csv.js`, `frontend/src/core/components/attendance/VenueEntries.jsx`;
    - changed: `035_drop_unused_tables.js` (keeps the festease tables until the import's marker exists), `run_all_migrations.js`, `venues.service.js` (`ensureVenue`), `scheduleSeed.service.js` (`setTimezoneIfMissing`), `audience.routes.js`, `kashish-sync.controller.js` (shared `csvCell`), `AttendancePage.jsx`, `attendeeDisplay.js` (`uploaded_list` → "Pre-registration list"), `index.css`, CLAUDE.md, ADR 0010.
  - **What BISFF (event 1156) gets:** 12 venues (the schedule importer's 6 duplicate venues under event 1510 merged in by name), 105 shows at the sheet's IST times (audience vote off), 2,460 venue entries by 1,096 people, the 590 people from the uploaded list who never became delegates (no badge), 15 categories, the time zone and the Audience add-on.
  - **Dev:** imported once from `mirror_fc_db` (the nightly production copy), with the delegates (1,443) and their badges copied under new ids: 999 dev badge codes claimed (unused, from the deleted test festival 309), 441 added, 3 left unlinked (assigned to old test delegates). Backup of the claimed rows first: `backend/logs/db-backups/festease_import_dev_before_2026-11-26T05-35-07-305Z.json`.
  - **Found and fixed on the way:**
    - `bisff_events` stores the sheet's local times as UTC moments, so they are read in UTC. 93 shows match the sheet exactly; the rest differ only in title text.
    - The delegate list took 7.4 s for 2,033 delegates: its newest-badge subqueries now use `MAX(qr_id)` (0.26 s, identical results for BISFF and festival 40).
  - **Verified:**
    - dry runs (dev path from the mirror; production path with the mirror as the current database, read-only: 0 delegates copied, other counts the same);
    - the real run, and a re-run that added 0;
    - `npm run migrate` twice (034a: nothing to import on dev; 035 unchanged);
    - 035's guard with a throwaway table: kept without the marker, backed up and dropped with it;
    - API as a Freecomers admin: venue-entries totals, per venue (Suchitra - Puravankara Audi 742 …) and per day (9 / 634 / 1,014 / 803) match festease's production data; venue, day and search filters; CSV 2,460 lines; delegates 2,033; shows 105 with venues; festival 40 has no venue entries and its attendance is unchanged;
    - Puppeteer: Attendance › Venue entries in light, dark and 390px (no sideways scroll), the Registration roster ("2033 registered delegates"), Settings › Audience, festival 40 Attendance: no API or page errors;
    - frontend build passes; lint clean for the new component.

- **2026-11-25: Tables of the retired festease app removed** (`uncommitted` in Access-Control and in Freecomers_backend, branch `new_saas`). `festease_backend` and `festease-by-freecomers` no longer run on dev or production (Access-Control replaces them, per the product owner). `saas_checkins` turned out to be festease's venue-entry check-in, not a duplicate of FestiPlus's per-show `screening_checkins`, and no running app used it.
  - **Migration 035** now also backs up and drops 6 tables that no running app uses (checked against Access-Control, both Laravel apps, both Freecomers frontends, festi-plus-backend, the logo-questions apps and AI-Analyst): `saas_checkins` (9 rows on dev), `saas_unregistered_attendees` (2,242), `revoked_tokens` (0), `bisff_events` (105, a one-off BISFF schedule import with a foreign key to saas_venues), `saas_volunteers` (2) and `saas_venues` (22).
  - **Freecomers_backend:** deleted the models `SaasVenue`, `SaasVolunteer`, `SaasAttendance` (its table was already gone) and `BisffEvent`; removed the `SaasVenue` imports and the three commented-out "create SaaS venues" blocks in `User/EventController.php` and `User/FilmFestivalController.php`. Laravel's old create migrations stay as history: they are recorded as run, so `php artisan migrate` won't recreate the tables.
  - Kept: `saas_attendees`, `saas_qr` (FestiPlus delegates and badges, also written by Laravel registration) and every Freecomers platform table festease read.
  - Verified: `npm run migrate` twice (first run backed up all 2,380 rows to `logs/db-backups/035_unused_tables_2026-11-25T12-15-05-332Z.json` and dropped the 6 tables; second found nothing). Laravel: `php -l` on both controllers, no references left to the four models, `php artisan route:list` boots (419 routes), both controllers load, `laravel_app` restarted, and `GET /api/v1/film-festivals`, `/featured` and `/film-festivals/29` return 200 with nothing new in `laravel.log`. Access-Control: registration attendees, QR pool, audience venues, screenings and categories, voting leaderboard, flagged and approval status, attendance logs, Kashish sync logs, team groups and `/auth/me` return 200.

- **2026-11-25: Second sweep for useless columns** (`uncommitted`). Prompted by `screening_checkins.venue_id` always being NULL. Profiled all 473 columns of the 62 FestiPlus tables on dev (non-NULL, distinct and default-only counts), grepped each name in Access-Control, the Freecomers Laravel apps and festease, and read every hit. Dropped only what is empty and that no code ever fills:
  - **Columns** (added to migration 036, which backs each one up to `backend/logs/db-backups/` first):
    - `screening_checkins.venue_id`: set from a request field the scanner never sends; a scan's venue is its show's `screening_blocks.venue_id`;
    - `festival_review_states.custom_group_id`, `audience_voting_audit_logs.metadata`: never read or written;
    - `submissions.composite_score`: only ever reset to NULL; the rating filters, Advance check and board ratings now use `overall_average_rating` alone (the `composite_score` response key stays, computed in code);
    - `submissions.premiere`: always `'None'`, never written; the film drawer's Premiere row is gone, and its Country / Language / Format / Year rows show "—" instead of made-up values ('India', 'Hindi', 'MP4', 2025);
    - `permissions.page_id`, `pages.permission_id`: never written; removed from the permission and module-settings SELECTs and from `scripts/migrate_format_b_settings.js`;
    - `kashish_sync_logs.users_auto_created`: always 0; removed from both sync writers and the Voting page (stat tile and log column).
  - **Table** `pipeline_states` (added to migration 035, backed up first): `current_stage` was never written, and `voting_open` only by `POST /api/reviews/toggle-voting`, which no screen called. The route, `toggleVoting` and the unused `pipelineState` field of `GET /api/reviews/pipeline` are removed.
  - Migrations 005, 006, 008, 010 and 015a no longer create them; 012 only aligns `premiere` while it exists.
  - Kept on purpose: columns at their default only because dev data is thin but written by features, columns filled by particular actions (admin actor ids, voting window times, show venue), `modules.plugin_dir` (plugin loader hook) and `venues` (differs on production).
  - Verified: `npm run migrate` twice (first run backed up and dropped, second skipped everything; 005 and 012 ran clean), `information_schema` shows all 8 columns and the table gone. The check-in INSERT run in a rolled-back transaction, the scan endpoint answers 409 for a closed show, and the stage reset SET clause is valid. GET submissions (every rating filter, boards, film detail without `premiere`), reviews pipeline (no `pipelineState`), attendance logs, Kashish sync logs, team groups, `/auth/me`, module settings and admin permissions all return 200. Puppeteer: Submissions, film drawer (no Premiere row), Voting (no Users Created), Attendance, Settings and Group Config load with no API or page errors. Frontend build passes; lint has warnings only.
  - On deploy, the old process can log one `Unknown column 'users_auto_created'` from an auto-sync tick between `npm run migrate` and `pm2 reload`; the next tick succeeds.

- **2026-11-24: API and database review fixes** (`uncommitted`). Findings from the API and Database Reference (Google Doc); each fixed finding has a Status line there.
  - **A1:**
    - permission checks on the unprotected review, settings, guest, chat, sponsor and payout routes;
    - new `requireFestivalMember` (`permission.middleware.js`) on every festival router.
  - **A2:**
    - `core/utils/eventId.js` › `getEventId(req)` replaces 53 inline `|| 1` fallbacks, the festival-40 fallbacks and the local helpers;
    - `requireEventId` returns 400 "Choose a festival first." on every festival router; `requirePermission` / `requireModule` do the same.
  - **D2:** migration `033_ensure_reviews_and_module_settings.js`.
  - **A3:** removed `GET /api/admin/permission-groups`.
  - **A4:** removed News, Analytics, Custom A/B/C (backend and frontend), and the demo handlers in `modules.controller.js`. The plugin registry is now empty.
  - **A6:**
    - deleted `jury.routes.js` / `jury.controller.js` / `festival.service.js`, `check_groups.js` and `fix_perms.js`;
    - moved `migrate_to_freecomers.js` to `backend/scripts/one-off/`;
    - moved `src/scripts/migrate_kashish_integration.js` to `migrations/015a_kashish_integration.js`, at the same place in the run order.
  - **D3:**
    - migrations 001–004 moved to `migrations/archive/` behind a guard;
    - `013_dedup_and_constrain_review_stages.js` limited to its one-time situation. It deleted the review stages of festivals 40, 1 and 126 except fixed dev ids on every deploy.
  - **D5:** migration `034_kashish_sync_logs_index.js`.
  - **A5:** production nginx logs show only `/api/v1/auth/google/callback` in use (the Google OAuth redirect URI), so it stays. Removed: the other `/api/v1/auth` paths, `/api/schedule`, the `/api/payments` router, `/api/reviews/judges`, the bare `/api/reviews`, and the frontend's `/reviews/judges` fallbacks.
  - **D4:**
    - `guests.checked_in_at` is set at guest check-in (first arrival), and the delegate bulk import logs skipped rows in `festival_external_sync_logs.records_failed` / `error_payload`;
    - migration `036_drop_unused_columns.js` backs up 10 never-used columns (18 after the 2026-11-25 sweep) to `backend/logs/db-backups/`, then drops them;
    - 006/008/010/012 no longer define or modify them.
  - **D6:** migration `037_drop_redundant_indexes.js` drops 14 indexes that a unique index on the same table already covers, re-checking each one first. Kept `screening_checkins.idx_checkin_event`: it serves the attendance log's `event_id = ? AND id <= ?` anchor.
  - **D7:** migration `038_orphans_and_foreign_keys.js`:
    - 5 foreign keys: checkins → shows `RESTRICT` (the same rule the app applies); Kashish film links → shows, task assignees → tasks, chat messages → channels, sponsor deliverables → sponsors `CASCADE`;
    - removed (after a backup) 1 orphan `pages` row and 4 `task_assignees` rows for deleted users;
    - on production, orphan scans are kept and only that foreign key is skipped.
  - **D8:** `core/services/logRetention.service.js` (started in `app.js`) deletes `kashish_sync_logs` rows older than `KASHISH_SYNC_LOG_RETENTION_DAYS` (90) once a day, keeping each festival's latest `KASHISH_SYNC_LOG_KEEP_PER_EVENT` (50) runs. Tested on a temporary copy of the table with 7 days: 10,116 of 15,261 removed, exactly as expected.
  - **A7:**
    - **Permission keys:** route and handler keys use the colon form. Typo fixed: `task.update_status` → `task:status_update`, so Volunteers can update task status. `submission.update_status` → `review:advance`, `settings.view` / `settings.manage_addons` → `settings:manage`, `calendar.*` → `schedule:*`.
    - **Errors:** 22 `{ success: false, message }` error responses → `{ error }`, and the frontend readers accept both.
    - **Festival id:** one name, `X-Event-Id` / `eventId` (`getEventId`); the frontend sends only `X-Event-Id`, and a request that names a festival keeps it.
  - **D1:**
    - migration `035_drop_unused_tables.js` backs up the 8 tables to `backend/logs/db-backups/`, then drops them;
    - 006 no longer recreates them;
    - seeders 001/002 archived behind a guard (they wrote to the shared users/roles/events tables); npm `seed` / `setup` removed.
  - **Test (dev):**
    - role matrix (Admin / Volunteer / Jury / other festival) on every changed route;
    - every festival endpoint answers 400 without a festival and 200 with one;
    - the migration runner passes;
    - Puppeteer page check for all three roles: no 400/401/403/500.
  - **During testing:** a probe of `POST /reviews/complete-stage` with an empty body completed festival 40's stage 1 (stage 224). No films moved; its status was set back to `active`. That handler defaults to stage 1 when no stage is given, which is worth fixing.

- **2026-11-23: Team › Group Config** (`uncommitted`). [ADR 0009](adr/0009-team-group-config.md).
  - **Why:** custom groups could only be created (no edit or delete), and the default groups' permissions weren't shown anywhere.
  - **Change:**
    - "Group Config" replaces "Add Custom Group" on the Team page.
      - `/team/groups`: default groups (read-only) and this festival's custom groups, with members, invites, last change, View / Edit / Delete.
      - `/team/groups/view/:key`: read-only permissions and members; Duplicate as custom group.
      - `/team/groups/new` and `/team/groups/:id`: create / edit with "Start from", a changes summary and the members affected.
      - The permission list marks Sensitive and Module off.
    - `teamGroups.service.js` (new): validation, transactions, 409 on a stale save, delete usage (members keep their default groups; invites updated), `isFestivalAdmin`, `assertCanGrant`.
    - `team.controller.js` / `team.routes.js`: `GET /team/groups`, `GET|PUT /custom-groups/:id`, `GET /custom-groups/:id/usage`; the group handlers need the festival header (no fallback to festival 1).
    - **Escalation fix:** only festival Admins can give the Admin group or a group with team / settings management (member add/edit, invite edit).
    - **Festival isolation:** permission checks and profiles require the group's festival to match the membership's (`permission.middleware.js`, `permission.service.js`, `auth.service.js`, `team.controller.js`).
    - Migration `032_custom_group_audit.js` (`updated_at`, `updated_by_user_id`, `updated_by_admin_id`).
    - Frontend: `components/team/GroupConfig.jsx` (new), `TeamPage.jsx`; CSS `.fc-gc-*`, `.fc-perm-flag`.
  - **Test (dev, festival 40):**
    - API: 30 checks pass:
      - overview; reads refused without `team:view`;
      - validation (short / reserved / hidden-style / duplicate name, no permissions, unknown key, bad scope, raw id, no festival header);
      - create with scopes; another festival can't get, update, delete or see it;
      - stale save → 409; case-only rename;
      - a non-admin with `team:manage` can't give Admin or a sensitive group, but can give a normal one; a non-admin can't edit groups;
      - a cross-festival membership grants nothing;
      - usage; delete updates the invite to Volunteer and the member keeps a default group;
      - "Volunteer Manager" unchanged.
    - Puppeteer, light, dark and 390px: overview; Admin view (read-only note, flags); Duplicate Volunteer → create; edit with the changes summary; stale-save notice and Reload; delete dialog (unused and in use, Delete disabled until confirmed); not-found page; no sideways scroll. Test groups removed.

- **2026-11-23: Signed-in accounts that are deactivated, or not Freecomers admins, no longer get admin access** (`uncommitted`). [ADR 0007](adr/0007-freecomers-admin-identity.md), Amendment 1.
  - **Problem:** `getProfile` fell back from a `users` id to the `admins` table with the same id. A token for an account that was later deactivated or never verified, whose id matched an admin's id, loaded as a Freecomers admin. Also:
    - role 'admin' with no admins row got a made-up "Platform Administrator" profile;
    - an admin accepted by the Laravel admin API with no admins row signed in as admin id 1;
    - Launch Festival Portal fell back to admin id 1 with a hard-coded email;
    - tokens (up to 30 days) kept working after an account was deactivated.
  - **Change:**
    - `auth.service.js`:
      - `getProfile` throws 401 instead of the admins fallback or the made-up admin profile;
      - admin login refuses (403) when there's no admins row.
    - `auth.controller.js` › `me` returns 401 for those, so the browser signs out.
    - `saasAdmin.controller.js` › `generateLaunchToken` refuses (403) when no admin exists.
    - `auth.middleware.js` › `authenticate` checks every request that the account can still sign in: `users.status` 1/2, or the admins row exists. The result is cached 60 s per account, and a DB error gives 503.
  - **Test (dev):**
    - Active user: `/auth/me` and `/team` 200.
    - Unverified (status 0): 401 on both.
    - Onboarding (status 2): `/auth/me` 200, `/team` 403 (not in the team).
    - Real admin: 200. Removed admin id: 401. Token without an id: 401.
    - `getProfile` for an inactive user and for a missing admin: 401.
    - Invite tests re-run: 21 pass.

- **2026-11-23: Team: invite people who don't have a Freecomers account** (`uncommitted`). [ADR 0008](adr/0008-team-invitations.md).
  - **Why:** Add Team Member could only add existing Freecomers accounts, and its hint linked a hard-coded dev site.
  - **Change:**
    - Migration `031_team_invitations.js` (new FestiPlus table, added to the runner).
    - `teamInvites.service.js` (new): create / resend (5-min gap, renews expired) / edit groups / cancel; `claimInvitations` at login; invite and "added" emails; seat usage (members + pending invites, limit from `event_user_limits`, default 25); `assignUserToGroups` moved here.
    - `team.controller.js` / `team.routes.js`:
      - `create` invites when there's no usable account, and emails existing accounts that are added;
      - `list` returns invitations, seats and links;
      - `search` returns each account's state and whether the email can be invited (unverified duplicates hidden);
      - new `/team/invitations` routes.
      - **Security fix:** `update` no longer writes `users.email` / `individuals.name`, and `update` / `remove` refuse people outside the festival. The changed endpoints no longer fall back to festival 1.
    - `auth.service.js`:
      - claims invites in password and Google login;
      - verified accounts (status 2) can sign in;
      - clear messages for invited people who haven't created or verified their account.
    - `core/utils/userStatus.js` (new). It is used in `edition.service.js`, `permission.middleware.js`, `permission.service.js` and `review.controller.js`.
    - Frontend:
      - `TeamPage.jsx`: "Invite <email>" in search, invite card, "Send invite", result notice, seats in the header and summary, no hard-coded domain.
      - `components/team/PendingInvitations.jsx` (new): Resend / Copy invite / Groups / Cancel.
      - CSS `.fc-tinv-*`, `.fc-team-notice`.
  - **Test (dev, festival 40, email stubbed so nothing was sent):**
    - Service: 21 checks pass:
      - email normalised; unknown groups dropped; seat held, and freed when the invite expires;
      - refusals: duplicate, resend too soon, empty groups, another festival, Freecomers admin email, bad email, existing account;
      - resend renews; unverified variant; revoke;
      - two parallel logins claim once; membership created; "added" email.
    - API: search states (none / unverified / onboarding / active); refusals; `PUT /team/:id` with an email leaves `users.email` unchanged; non-members → 404; volunteer → 403; login message for an invited email without an account; a status-2 profile loads.
    - Puppeteer, light, dark and 390px: pending list, Groups dialog, Cancel, invite option, Send invite, already-invited and no-match states; no sideways scroll.
    - Both emails rendered to images.
    - **Real end-to-end on dev (2026-11-23):** invite emailed to a new address at 10:45. The Freecomers account was created and verified at 10:46:12; at the first FestiPlus sign-in (10:46:46) the invite was accepted and the person joined festival 40 as Volunteer.

- **2026-11-22: Voting › Leaderboard: export as CSV and PDF** (`deployed` 2026-11-22).
  - **Change:**
    - `audience.controller.js` › `exportVotingLeaderboard` and route `GET /api/voting/leaderboard/export?format=csv|pdf` (`voting.view_results`, Kashish-app festivals). It uses the same `computeExternalStandings` as the tab, so the file matches the screen.
    - CSV: rank (blank for films with no votes), film, Kashish film ID, votes, average, score; formula guard; BOM for Excel.
    - PDF: A4 with the festival name, draft/published status (and a note when votes changed since publishing), last sync, export time and time zone, scoring method, voting period, top 3 highlighted, page numbers.
    - File names say draft/published/current and the date.
    - `cardPdf.service.js` › `htmlToPdf()` (shared browser, no scripts, no network).
    - `KashishVotingBoard.jsx`: CSV and PDF buttons next to Refresh. CSS `.fc-kv-head-actions`.
    - Export responses (also the Sync status voter CSV) send `Cache-Control: no-store`.
  - **Test (dev, festival 40):** CSV and PDF return 200 with the right file names; bad format → 400; volunteer → 403. The PDF was rendered to images: dev data (all 0 votes) and sample standings in memory (ranked rows, top-3 highlight, "Published … by …"). Puppeteer in dark and light: both buttons download; at 390px the three buttons share one row with no sideways scroll.

- **2026-11-22: Voting › Sync status: see the voters behind each count** (`deployed` 2026-11-22).
  - **Why:** staff could see how many votes didn't count (not a registered delegate, not scanned in, not in the vote) but not whose they were.
  - **Change:**
    - `kashishExternalVotes.service.js` › `listExternalVotes` and `VOTE_LIST_OUTCOMES`; `kashish-sync.controller.js` › `listExternalVotes` (JSON or `format=csv`, times in the festival's time zone, spreadsheet-formula guard); route `GET /api/kashish-sync/external-votes` (`voting.audit_fraud`).
    - `KashishVoteListDialog.jsx` (new): voter name / email / mobile, film and rating, voted time, matched delegate with every scan (show, time, in/outside window), reason; search, 25 per page, Export CSV, Esc closes.
    - `KashishVotingBoard.jsx`: tiles with votes become buttons ("See voters") for users with the permission. CSS `.fc-kvl-*`, `.fc-kv-tile.is-clickable` in `index.css`.
  - **Test (dev, festival 40):** API totals match the tiles (84 / 1 / 1 / 16); search; unknown group → 400; CSV of all 84 rows with the right file name; a volunteer gets 403. Puppeteer in light and dark mode: only tiles with votes are clickable, 25 rows and paging, CSV download, Esc closes, the scan group shows the matched delegate ("Never scanned"); at 390px rows become cards with no sideways scroll.

- **2026-11-21: API and database reference with review** (document only, no code change).
  - `/var/www/Access-Control API and Database Reference.docx`. It covers all 213 endpoints (permission, handler, tables read and written, frontend caller), the tables each endpoint uses, ER diagrams (6 areas), class diagrams (6 groups) and the schema of the 89 tables Access-Control uses or owns. Built from the code and the dev schema (read-only); generator scripts are in the session scratchpad.
  - Findings, not yet fixed:
    - A1: 21 endpoints have no permission check (reviews decision/assign/complete-stage, settings flags and review stages, guests check-in, sponsors, payouts). The festival comes from a header, so any signed-in user can call them for any festival.
    - A2: when the header is missing, 60 places fall back to festival 1 and 5 to festival 40.
    - A3: `GET /api/admin/permission-groups` always returns 500 (it calls a missing function).
    - A4: placeholder news, analytics and plugin endpoints.
    - D1: 8 unused tables.
    - D2: `delegate_reviews` and `event_module_settings` have no migration.
    - D3: old migration 004 drops the Freecomers `roles` table if run by hand.
    - D4–D8: unused columns, missing and redundant indexes, missing foreign keys, log retention.

- **2026-11-20: Venue Checkins: rows per page, scroll box, still pages** (`deployed` 2026-11-20).
  - **Why:** 50 rows (~2,150px) pushed the pager below the fold, and FACE2FACE's 43 scans showed as one long page with no pager. 15 rows would mean 10–20 pages for a busy show. The 15s refresh also pushed rows down on page 2+.
  - **Change:** `AttendancePage.jsx`:
    - 25 / 50 / 100 rows per page (default 25, saved in `localStorage` `fc_attendance_page_size`);
    - the table scrolls inside `.fc-ct-scroll` (capped to the screen, sticky header; none on phones);
    - the footer (count, rows per page, pager) shows whenever there are rows;
    - pages 2+ send `max_id` (newest id seen on page 1), so rows stay still, and a "N new scans · Show latest" button appears.
  - `listAttendance` takes an optional `max_id` and returns `new_since_anchor`. Shared `.fc-pg-size` / `.fc-pg-bar-left` CSS (aliases of the BulkQr classes).
  - **Test:** dev API, festival 40: `max_id` = 3rd-newest leaves out the 2 newest and returns `new_since_anchor` 2; an invalid `max_id` is ignored. Puppeteer with a mocked 60-scan list at 1400×900: 25 rows, pager in view with no window scroll, header stays put while the box scrolls; on page 2 a new scan leaves the rows still and shows "1 new scan · Show latest", which goes back to page 1; 50 persists after reload; at 390px there is no inner scroll and no sideways scroll.
- **2026-11-20: Collapsed sidebar: the edition badge ran past its card** (`deployed` 2026-11-20).
  - **Cause:** the 68px rail showed `events.edition` as one unbroken line ("Ed. 1 · 2026", ~60px) inside a ~44px card.
  - **Fix:** `Sidebar.jsx` splits the edition on its separators (`·`, `|`, `,`, `•`, dashes) into one line per part, each cut with an ellipsis if still too wide; the full edition is the tooltip. Nothing is shown when the edition isn't set. CSS: `.fc-festival-mini` / `.fc-festival-mini-tag` in `index.css`.
  - **Test:** dev, festival 40, collapsed: the badge reads "Ed. 1" / "2026" inside the card (tag 21–46px, card 8–59px).
- **2026-11-20: Delegates shown as "BANGALORE_GENERAL" (a category that doesn't exist)** (`deployed` 2026-11-20).
  - **Root cause:** a hard-coded default `bangalore_general` in FestiPlus: the desk form (`AttendeeCreatePage.jsx`) started with it and sent it when empty; a fake dropdown option "Festival Delegate (DELEGATE)" carried it when the category list hadn't loaded (`AttendeeCreatePage.jsx`, `AttendeeEditPage.jsx`); the list request's failure was swallowed; and `registerAttendee` / `updateAttendee` saved it unchecked (`delegate_category || 'bangalore_general'`). The list shows an unmatched category in capitals, hence BANGALORE_GENERAL. Bulk import had `'delegate'` hard-coded.
  - **What:** `audience.controller.js` › `categoryResolver(eventId)`: register, edit and bulk import save only the festival's own category codes (code or name match, else the first category). Frontend: every `bangalore_general` default and the fake option removed (`AttendeeCreatePage.jsx`, `AttendeeEditPage.jsx`, `RegistrationPage.jsx`); an empty choice reads "Festival's default category".
  - **Checked on dev:** desk registration with `bangalore_general` → saved `delegate`; with none → `delegate`; with the name "Festival Delegate" → `delegate`; editing a row stored as `bangalore_general` → `delegate`. Test delegates deleted. Frontend built, backend restarted.
  - **Not FestiPlus:** the Laravel registration (`Freecomers_backend` › `FilmFestivalController.php` ~8218) also falls back to a fixed "Bangalore Attendee" when no category is sent.
- **2026-11-20: No scanning after a show's attendance window closes** (`deployed` 2026-11-20). [ADR 0004, Amendment 8](adr/0004-kashish-external-leaderboard.md).
  - **What:** `audience.controller.js` › `performScreeningCheckin` refuses a scan for a closed window (409 `window_closed`, nothing recorded, names the show whose window is open). `AttendancePage.jsx`: for a closed show the camera closes, the camera button is replaced by "Attendance for … closed at …", and the badge box and Verify are disabled. Before the window opens scans are still recorded.
  - **Checked on dev:** scan for TINY TAILS (closed 12:15 PM) at 1:51 PM → 409 "… closed at 12:15 pm. Not recorded. FACE2FACE's window is open now …", 0 rows; page screenshot shows the closed message and disabled controls. Show-time edit re-marks stored scans: TINY TAILS 11:00–11:30 turned an 11:56 scan `outside_window`, restoring 11:00–12:30 turned it `valid` again.
- **2026-11-20: Production attendance "not open yet" and every scan "Outside window"; Venue Checkins paging** (`deployed` 2026-11-20). [ADR 0004, Amendment 8](adr/0004-kashish-external-leaderboard.md).
  - **Root cause:** `showWindows.service.js` › `localDate` built show times with `new Date('YYYY-MM-DDTHH:MM')`, i.e. in the server's time zone. Production runs on UTC (dev on IST), so TINY TAILS 11:00 IST became 11:00 UTC = 4:30 PM IST: the window (10:45–12:37) opened at 4:15 PM IST. The scanner compares `opens_at` with now ("not open yet"), every scan was stored `outside_window`, and the Kashish vote check would refuse those votes. The label text looked right because it used the same server hours.
  - **Pagination:** the page asked for `limit: 50` and showed only the first 50 scans; there was no paging.
  - **What:**
    - `showWindows.service.js`: festival time zone (`settings_json.timezone`, else `FESTIVAL_TIMEZONE`, else server); zone-aware `localDate` / `windowOf` / `windowJson`; `clockLabel`, `dayLabel`; `recomputeScanStatus`.
    - `audience.controller.js`: scan messages in the festival's zone; `GET /audience/settings` returns `timezone_effective`; the attendance-window save also takes `timezone`; `recheckVotesSoon` re-marks stored scans first; `GET /attendance/logs` paged (`page`, `page_size`, `total`, `total_pages`).
    - `kashishExternalVotes.service.js`: vote reasons show window times in the festival's zone.
    - `scheduleSeed.service.js` + `migrations/data/kashish-bengaluru-2026-schedule.json`: `timezone: Asia/Kolkata`, set once if the festival has none.
    - `migrations/030_recompute_scan_status.js` (new, in the runner): re-marks stored scans and re-checks Kashish votes on deploy.
    - `environment.js`: optional `FESTIVAL_TIMEZONE`.
    - `AudienceSettingsPage.jsx`: Festival time zone picker on the Screenings card. `AttendancePage.jsx`: Venue Checkins total + shared `Pagination` (50 per page).
    - `AttendancePage.jsx`: the picked show is kept after a page refresh (sessionStorage per festival, this tab only); a new tab starts on the show on now. On production the refresh also jumped to TINY TAILS because the server's "current show" used the same wrong windows (its window "opened" at 4:15 PM IST, so it stayed the next show).
  - **Checked on dev:** with Node forced to UTC and no zone set, the TINY TAILS window opened at 10:45 UTC (the production bug); with the zone from the schedule file it opens at 05:15 UTC = 10:45 IST on a UTC and on an IST server. Migration 030: 0 of 5 dev scans changed; a deliberately wrong status was restored. Paging with 120 temporary scans: 125 → 3 pages (50/50/25), no overlap, out-of-range page clamped; temporary scans deleted. Show kept on refresh (Puppeteer): picked FACE2FACE, reloaded → FACE2FACE; new tab → the current show. Frontend built, backend restarted.
- **2026-11-19: Freecomers admin was treated as SHASHANK (users.id 1); "user 1 is admin" leak** (`deployed` 2026-11-19). [ADR 0007](adr/0007-freecomers-admin-identity.md).
  - **Root cause:** every Freecomers-admin token (Launch Festival Portal, admins-table login, Google) put `admins.id` (1) in `id`; the app reads `id` as a `users.id`, and users.id 1 is SHASHANK. So Team disabled Delete on him ("your logged-in account") and scans showed "Scanned by SHASHANK"; other admin actions were recorded as him too. Write sites also defaulted to user 1 (`|| 1`, `: 1`).
  - **Second cause found:** `auth.service.js` › `getProfile` made `users.id 1` (and "admin of any festival", using the festival from a request header) Admin of any festival opened: SHASHANK was Admin of events 1 and 250 on dev.
  - **What:**
    - `auth.middleware.js` › `toRequestUser`: admin tokens get `id: null`, `adminId`, `isFreecomersAdmin`. `/auth/me` and login responses likewise; `auth.controller.js` reads the profile by `adminId`.
    - New `core/utils/actor.js`. All actor writes use it: scans, attendee registration and bulk import, approvals, voids, review moderation, lost badges, print log, Kashish publications, submission logs (19 inserts), tasks. Jury scorecards/ballots and chat sends return 403 for an admin.
    - Migration 029: nullable `scanned_by_admin_id`, `actor_admin_id`, `printed_by_admin_id`, `published_by_admin_id`; reads show "Freecomers Admin" (scan log and its search, print status, submission activity, published results).
    - `getProfile`: automatic Admin membership only for the festival owner. `rateLimiter.middleware.js`: per-admin key. `TeamPage.jsx`: the self check ignores Freecomers admins.
    - Dev data: removed SHASHANK's Admin rows for events 1 and 250 (his KASHISH Jury row stays).
  - **Checked on dev (festival 40), with a token signed like `generateLaunchToken`:** `/auth/me` id null, adminId 1; Team: SHASHANK's Delete enabled, only the owner org row disabled; an admin scan stored `scanned_by_admin_id = 1`, `scanned_by_user_id = 69` (owner) and shows "Freecomers Admin" (search finds it); SHASHANK opening event 250 got no Admin row. Test scan deleted. Migration 029 run, frontend built, backend restarted.
- **2026-11-19: Festival card: KASHISH is Edition 1; no made-up edition** (`deployed` 2026-11-19).
  - **Cause:** `events.edition` was added (`migrate_to_freecomers.js`) with DEFAULT `'Edition 4 · 2026'`, so every event (13,379 on dev) shows "Edition 4 · 2026"; the Sidebar and SaaS admin list also fell back to that text.
  - **What:** dev `events.edition` for KASHISH (40) = `Edition 1 · 2026`. `Sidebar.jsx` shows the edition only when set (no fallback text); `saasAdmin.controller.js` returns `e.edition` without the fallback. `edition.service.js` › `getEditionById` (the festival config the sidebar reads) now selects `edition`; it never did, so the sidebar only ever showed the fallback text. The shared column default is left unchanged (shared table: additive changes only).
  - **Production:** run the one-row UPDATE (see Needs action).
- **2026-11-19: Settings › Audience: each tab only for users who can change it; new Manage Screenings permission** (`deployed` 2026-11-19). [ADR 0004, Amendment 7](adr/0004-kashish-external-leaderboard.md).
  - **Why:** the Volunteer Manager custom group should see only the Screenings tab in Settings.
  - **What:**
    - `sync_specs_to_database.js`: new `audience:manage_screenings` (Manage Screenings), Admin group only. Ran the sync on dev.
    - `permission.middleware.js`: `requireAnyPermission(keys)`. Screening writes, Kashish film import and film links accept Manage Audience Settings or Manage Screenings (`audience.routes.js`, `kashish-sync.routes.js`).
    - `audience.controller.js`: `PUT /audience/settings/attendance-window` saves only the two window fields; the Screenings card uses it.
    - `AudienceSettingsPage.jsx`: tabs by permission (Form Builder and Venues: Manage Audience Settings; Categories: that or Manage Delegate Categories; Voting Rules: that plus a voting permission; Screenings: that or Manage Screenings); a message when none apply.
    - `Sidebar.jsx`, `App.jsx`, `routePermissions.js`: Settings › Audience only for users who can change a tab; Settings section shown when any item in it is available; Review Stage still needs core Settings.
  - **Checked on dev (festival 40), user 6 with a temporary custom group (View Audience Hub + Manage Screenings), removed afterwards and settings restored:** only the Screenings tab with the attendance card and Import button; attendance-window save 200, Kashish films 200; `PUT /audience/settings`, registration form and new category 403; bad minutes 400. Without the group (standard Volunteer) there is no Settings section and the page redirects. Frontend built, backend restarted.
  - **Note:** a user in any custom group gets only that group's permissions (existing behaviour in `auth.service.js`), so the Volunteer Manager group must list the registration and attendance permissions too.
- **2026-11-19: Settings › Audience › Voting Rules only for users with a voting permission** (`deployed` 2026-11-19). [ADR 0004, Amendment 7](adr/0004-kashish-external-leaderboard.md).
  - **Why:** a Volunteer Manager custom group (Audience, Registration and Attendance permissions, no voting) could still change the vote source and Kashish event ID through Manage Audience Settings.
  - **What:**
    - `AudienceSettingsPage.jsx`: the Voting Rules tab shows only with a voting permission. The attendance window minutes moved to a card above the Screenings list, with its own Save; the list refreshes its windows after saving.
    - `audience.controller.js` › `updateAudienceSettings`: without a voting permission, the voting-rule fields are kept as stored.
    - `userHasPermission` moved from `pass-templates.controller.js` to `permission.middleware.js`, plus `hasAnyPermission`.
  - **Checked on dev (festival 40):** admin sees all five tabs; volunteer user 6 (no voting permission) sees four, without Voting Rules, and both see the attendance card on Screenings. A save as a user without a voting permission that tried to change `voting_source` and `kashish_event_id` kept both and saved the attendance minutes; admin could change them; settings restored identical. Frontend built, backend restarted.
- **2026-11-19: Kashish sync: `updatedSince` confirmed; automatic full sync every hour** (`deployed` 2026-11-19). [ADR 0004, Amendment 6](adr/0004-kashish-external-leaderboard.md).
  - **Analysis:** scheduled syncs already use `updatedSince` (resume point = Kashish's `sync.syncedAt` in `kashish_sync_state`). Kashish honours it: full feed 21 votes, since the last sync 0, since Nov 17 = 5. Gap: deleted votes don't come back incrementally, so they were cleaned up only by Sync now.
  - **What:** `kashishExternalVotes.service.js`: a scheduled run is full when the last full sync is older than `KASHISH_FULL_SYNC_INTERVAL_MIN` (new optional env in `environment.js`, default 60; 0 = off).
  - **Checked on dev (festival 40):** with the last full sync set back a day, the next scheduled-style run was full (21 fetched) and updated `last_full_sync_at`; the run after that was incremental (0 fetched). Backend restarted.
- **2026-11-18: Production Screenings: confirmed cause is the `venues` table** (`deployed` 2026-11-18).
  - **Confirmed from the production log:** `listScreeningBlocks error: Unknown column 'v.venue_name'`. Migration 006 creates `venues` with `CREATE TABLE IF NOT EXISTS`, so production kept its existing (shared) `venues` table, which has no `venue_name`. Dev has ours.
  - **What:** `src/core/services/venues.service.js` (new) reads the venues table's real column names once (id: venue_id/id; name: venue_name/name/title/venue/hall_name; festival: event_id, else festival_id). Every venue read goes through it: `listVenues`, `listScreeningBlocks` (no venues join any more; names attached after, and a venue failure can't break the list), the show save's venue check, the public vote page, and `schedule.controller.js` venues.
  - **Checked:** dev lists 16 shows and its venues; mocked production-style columns (`id`, `name`, `event_id`) read correctly; a table without a name column gives no venues instead of an error. Backend restarted.
  - **Still to confirm on production:** the columns of `venues` and whether 026–028 ran (see Needs action).
- **2026-11-18: Migration runner and schedule hardening (found while investigating production)** (`deployed` 2026-11-18). [ADR 0004, Amendment 5](adr/0004-kashish-external-leaderboard.md).
  - **Risk found (not the confirmed cause; see the entry above):** the migration runner stopped at the first failing migration, and Jenkins runs `npm run migrate || true`, so the deploy looked fine. Migration 014 throws when production's shared `saas_qr` has duplicate (event_id, serial_no). Everything after it was skipped: 026 (the `voting_enabled` column and `screening_block_kashish_films` table the screenings list reads → the 500) and 027 (the schedule → no shows). 027 also only ran at deploy, so a Kashish event ID saved later never got its schedule.
  - **What:**
    - `migrations/run_all_migrations.js`: runs every migration even after a failure, lists failures at the end, exit 1.
    - `migrations/014_qr_credential_serial.js`: duplicates are logged and the unique key skipped, instead of failing.
    - `src/core/services/scheduleSeed.service.js` (new): the schedule logic from 027, applied for every `migrations/data/*.json` matching the festival's Kashish event ID. `027` now calls it.
    - `audience.controller.js`: saving Voting Rules with a Kashish event ID applies the schedule (background, then votes re-checked); `POST /screenings/kashish-movies/import` applies it before the films catalog. `ScreeningsEditor.jsx`: the Import notice says how many shows were added.
  - **Checked on dev:**
    - A temporary festival with the Kashish event ID and no shows got 16 shows and 44 film links; a second run changed nothing; test rows removed.
    - The full `run_all_migrations.js` passes (exit 0). A copy of the runner with a failing script continued to the next script and exited 1.
    - Import on festival 40: 0 shows added, 44 films, 0 unmatched. Frontend build passes, backend restarted.
- **2026-11-18: Attendance camera closes after each scan** (`deployed` 2026-11-18).
  - **What:** `AttendancePage.jsx`: when the camera reads a badge, `executeCheckin` sets `isCameraActive` to false before recording, so the scanner stops at once (no double reads) and the result card stays on screen. The next badge is one tap on **Open Live Camera QR Scanner**. The hint under the camera says so. USB scanner and typing are unchanged.
  - **Checked:** lint shows no errors; the frontend build passes. The User Manual's Attendance steps (admin and volunteer) are updated. Not yet tried with a real camera on a phone.
- **2026-11-18: Lost Badge masks contact details like Assign QR** (`deployed` 2026-11-18).
  - **What:**
    - `utils/attendeeDisplay.js`: new `maskEmail()`: first 2 and last 1 characters before the @ (at most 6 dots), domain shown, e.g. sk••••••2@gmail.com.
    - `LostBadgePage.jsx`: uses the shared `maskPhone()` / `maskEmail()` instead of its own versions. Mobile is now first 3 + last 4 (was first 4 only); this applies to the search results, the delegate card, and the label of delegates without a name.
  - **Decision:** the user chose to show the last 4 digits. The screen now shows the digits the last-4 check asks for, so that check no longer proves identity (the user was told before choosing).
  - **Checked:** helper output verified; lint shows no errors; the frontend build passes; screenshots taken as admin and volunteer.
- **2026-11-18: Assign QR hides the middle of mobile numbers** (`deployed` 2026-11-18).
  - **What:**
    - `utils/attendeeDisplay.js`: new `maskPhone()` (first 3 and last 4 digits, e.g. 766•••0178). `attendeeLabel()` takes `{ maskPhone: true }` for delegates who have no name yet.
    - `AttendeeAssignQrPage.jsx`: masked in the target-delegate card, the roster, the paired success card and the breadcrumb. Search by the full number still works.
  - **Checked:** helper output verified; lint shows no errors; the frontend build passes.
- **2026-11-18: On Spot Registration no longer shows the form subtitle** (`deployed` 2026-11-18).
  - **Why:** the desk form showed "Every person wishing to attend the festival HAS to register as a delegate…". The line is meant for the public online form, not desk staff.
  - **What:** `AttendeeCreatePage.jsx` no longer renders the form subtitle or its hardcoded fallback text. The heading (the festival's form title) and the desk note stay. The subtitle setting (Settings › Audience › Form Subtitle) is unchanged, so the public form keeps it.
  - **Checked:** lint shows no errors; the frontend build passes.
- **2026-11-18: all 44 KASHISH films linked; films catalog from the Kashish Movies API** (`deployed` 2026-11-18). [ADR 0004, Amendment 4](adr/0004-kashish-external-leaderboard.md).
  - **Why:** only 4 of the 44 films had Kashish movie IDs, so votes for the other 40 would not have counted. Kashish then shared a Movies API that lists every film of the event.
  - **What:**
    - `migrations/data/kashish-bengaluru-2026-schedule.json`: all 44 movie IDs, taken from the Movies API and matched by title within each show; every film's Kashish show and slot agree with ours. Titles are now Kashish's own.
    - `kashish-api.service.js`: `fetchKashishMovies()`, plus a shared request helper (timeout, 429 retry). `environment.js`: optional `KASHISH_MOVIES_API_URL`.
    - `migrations/028_kashish_movies_catalog.js` (added to `run_all_migrations.js`): the `kashish_movies` table.
    - `kashishMovies.service.js` (new): `refreshCatalog()` and `autoLinkFilms()`, which matches by screening slot, then by show name, and only adds links.
    - `kashishExternalVotes.service.js`: `listKnownMovies()` merges the catalog with vote-only films.
    - `audience.controller.js` / `audience.routes.js`: `POST /api/audience/screenings/kashish-movies/import`. `kashish-sync.controller.js`: a full sync refreshes the catalog first.
    - `ScreeningsEditor.jsx` / `index.css`: the **Import films from Kashish** button with a result notice. The warning now reads "N Kashish films are not on any show"; the picker lists every film with its Kashish show name.
  - **Checked on dev (festival 40):**
    - Migration 027 linked 40 films and reported 0 without an ID; a second run made 0 changes. 44 links, and every voting show has its films.
    - Import: 44 catalog films, 0 newly linked, 0 unmatched. After unlinking DREAD, Import linked it back to FACE2FACE.
    - The picker lists 44 films, none off a show. A full sync refreshed the catalog. The 2 new votes (HOW'S ARCHIE?, NIPPLE) are now checked against Tiny Tails; both voters are not registered delegates.
    - Frontend build and lint pass (0 errors); backend restarted.
    - Follow-up: the Screenings header buttons stacked at desktop width; `.fc-sch-head-actions` now has `flex-shrink: 0` (seen while taking the user-manual screenshots).
- **2026-11-18: KASHISH schedule as a data migration** (`deployed` 2026-11-18). [ADR 0004, Amendment 3](adr/0004-kashish-external-leaderboard.md).
  - **What:**
    - `migrations/data/kashish-bengaluru-2026-schedule.json`: the final schedule. 16 shows; the short films are in the vote; the 4 features, the ceremonies and the panel are not; each show lists its films, with the Kashish movie ID where known.
    - `migrations/027_kashish_bengaluru_2026_schedule.js` (added to `run_all_migrations.js`):
      - finds the festival by the file's Kashish event ID;
      - creates any missing show (matched by date and start time) and sets each show's type and voting flag;
      - links every film that has an ID, then re-checks stored votes.
    - The new table `data_seed_log` records each applied item, so staff edits survive later deploys and IDs added to the file later are linked on the next run.
  - **IDs known (from the Kashish vote feed, which lists only voted films):** Mad Dog → Tiny Tails; Queering India, I Am Going to Miss You and Kuch Sapney Apne → their own shows. The other 40 IDs came later from the Kashish Movies API (see the entry above).
  - **Dev data:** "TEST – E2E" was deleted with its scan. Rohan was kept; his test vote is now "Not scanned in for the show", because MAD DOG plays in Tiny Tails on Nov 20.
  - **Checked on dev:** the migration found festival 40 and made 20 changes (16 shows recorded, 4 links). A second run made 0 changes. Stored votes were re-checked.
- **2026-11-18: desk registrations get the confirmation email; real registration source on the pass** (`deployed` 2026-11-18). [ADR 0006, Amendment 2](adr/0006-festiplus-delegate-confirmation-email.md).
  - **Why:** a delegate registered through On Spot Registration got no email, because only Laravel's online form sent one. The pass dialog also showed every delegate as "Online".
  - **What:**
    - `AttendeeCreatePage.jsx`: "Email the confirmation to {email}" checkbox, ticked by default once an email is entered. The success message says whether the email went.
    - `audience.controller.js`: `registerAttendee` sends the email when `send_confirmation` is true and returns `confirmation_email` and `registration_type`. `listAttendees` returns `registration_type`.
    - `delegateConfirmationEmail.js`: `{ updated: false }` drops "(updated)" from the subject.
    - `utils/attendeeDisplay.js`: `registrationSourceLabel()`. `RegistrationPage.jsx` shows "Online", "Online (guest)" or "On spot (desk)" in place of the fixed "Online".
    - CLAUDE.md, ADR 0006.
  - **Checked on dev:** `registerAttendee` was called directly with the mail sender stubbed, so nothing was sent; the 3 test rows were deleted afterwards.
    - With an email and ticked, 1 email was built, with the subject "Delegate Registration Confirmation — KASHISH x BENGALURU 2026 [KB26-0304]".
    - Unticked, or with no email, nothing was sent.
    - `send_confirmation` isn't stored in `custom_data`, and `registration_type` comes back as `desk`.
    - Lint shows no new warnings, the build passes and the backend was restarted. The browser click-through is still to do (the saved login had expired).
- **2026-11-18: dev reset of KASHISH delegates** (data only). All 21 delegates of festival 40 were deleted with their check-ins, in-house votes, reviews, Kashish vote records and receipts, and voter mappings. Badge 270167 went back to stock (425 in stock). A backup was kept in the session scratchpad.
- **2026-11-18: feature films out of the KASHISH Audience Choice vote** (`deployed` 2026-11-18). [ADR 0004, Amendment 2](adr/0004-kashish-external-leaderboard.md).
  - **Rule (client):** only the 40 short films are in the vote. The 4 features (Queering India, I Am Going to Miss You, The Crowd, Kuch Sapney Apne) are out, like the ceremonies and the panel.
  - **What:**
    - Dev data: `voting_enabled = 0` on the 4 feature shows of festival 40 (409, 411, 415, 420). Stored votes were then re-checked (`recheckStoredExternalVotes`).
    - `kashishExternalVotes.service.js`: a vote for a film that plays only in shows with voting off stays `unscheduled`, with the reason "Film's shows have no Audience Choice vote". No schema change.
    - `KashishVotingBoard.jsx`: the tile and column are renamed "Not in the vote / not on the schedule".
    - `computeExternalStandings`: the leaderboard (and published results) lists only films on a show with voting on, plus any film that still has counted votes. The 0-vote feature films no longer appear.
    - `kashish-sync.controller.js`: the "Sync now" message lists every skipped group with votes in it, named as on the tiles (`skippedText`). For example: "Skipped: 1 not a registered delegate, 3 not in the vote / not on the schedule."
  - **Checked on dev:** the 3 stored feature-film votes now show the new reason, and Counted no longer includes them. The standings list only MAD DOG (1 vote, from the end-to-end test: register, Assign QR, scan at TEST – E2E, then a vote in the Kashish app, counted). The message covers all 5 votes. Frontend built, backend restarted.
- **2026-11-14: Print & export menu hid under the sidebar on 14" laptops** (`deployed` 2026-11-14).
  - **Cause:** the menu was right-aligned to its button. With the sidebar open at about 1280–1366 px, the toolbar wraps, the button moves to the left of the card, and the menu extended left under the sidebar.
  - **Fix:** `BulkQrManagementPage.jsx` measures the space when the menu opens and lines it up with the button's left edge when a right-aligned menu wouldn't fit. `index.css` adds `.fc-bq-download-menu.is-left`.
  - **Checked:** at 1280, 1366, 1440, 1536, 1920 and 390 px the menu stays inside the content area and is the top element (Puppeteer).
- **2026-11-14: clearer badge printing: one "Print & export" menu, no bulk delegate print** (`deployed` 2026-11-14). [ADR 0005, Amendment 6](adr/0005-pass-templates.md).
  - **What:**
    - `BulkQrManagementPage.jsx`: "Export QR" and "Download" become one **Print & export** menu with a scope line ("425 in-stock badges in view"): Passes with QR…, QR stickers…, then Lists: CSV file, Badge list (PDF). Each option opens the dialog in its mode, titled "Passes with QR · …" or "QR stickers · …". The row's "Print this badge" becomes "Print pass".
    - `RegistrationPage.jsx`: the toolbar **Print passes** is removed. A row's pass preview still prints that delegate's pass ("Pass for <name>").
    - `AttendeeAssignQrPage.jsx`: title "Pass for <name>", plus a festival file name.
    - `PrintPassesDialog.jsx` and `passRenderer.js`: modes renamed **Pass with QR** / **QR sticker only**; **Save as PDFs**.
    - `PassTemplatesPage.jsx`: intro text updated.
    - `index.css`: menu scope, divider and disabled styles; the unused `.fc-aud-print-btn` removed.
  - **Checked on dev (Puppeteer):** the menu shows 4 options and the scope, closes on Escape and outside click, and stays inside the screen at 390 px. Passes and stickers open in the right mode with the right title. CSV downloads; the badge list opens the print window. The Audience toolbar is Add Attendee, Filters, Export CSV. Light, dark and 390 px.
- **2026-11-14: per-show attendance windows for KASHISH votes** (`deployed` 2026-11-14). [ADR 0004, Amendment 2](adr/0004-kashish-external-leaderboard.md).
  - **Rule:** a Kashish vote counts only when the delegate was scanned in during the attendance window of a show of that film (15 min before start → 15 min before end, Voting Rules), before voting. New outcomes "Film not on the schedule" and "Voted before the scan". Every scan is kept; the scanner says whether a scan is inside the window.
  - **What:** migration `026_show_attendance_windows.js`; `showWindows.service.js` (new); `kashishExternalVotes.service.js` (evaluation, `fetch: false` re-check, summary, `listKnownMovies`); `kashish-sync.controller.js` (`recheckStoredExternalVotes`); `audience.controller.js` (screenings create/edit/delete, Kashish films list, window-aware check-in, distinct counts, window settings); `audience.routes.js`; `ScreeningsEditor.jsx` (new, Settings › Audience › Screenings); `AudienceSettingsPage.jsx` (tab, window minutes); `AttendancePage.jsx` (current show, window status, In/Outside window); `KashishVotingBoard.jsx` (tiles, columns); `index.css`; CLAUDE.md, ADR 0004.
  - **Checked on dev:** scenario script with temporary rows (removed after): A scanned 1:15 → vote for X counted, vote for Y via B's QR photo → not counted; B counted; X delayed to 1:30–2:30 → C's 1:00 scan stops counting, re-scan at 1:20 → counted; vote before scan → "voted before the scan"; unlinked film → "not on the schedule", linked → re-checked. Scan API: repeat scans stored, 30 s bounce, in/outside-window messages, 2 simultaneous scans no 500. KASHISH's 16 shows entered for festival 40 through the API (windows match, e.g. TINY TAILS 10:45–11:41); dialog save/edit; light, dark, 390 px.
  - **Note:** on dev the existing Kashish votes now show "Not a registered delegate" or "Not scanned in for the show", because no scan falls in a festival-day window yet. That is the new rule working.
- **2026-11-14: On Spot Registration needs only the mobile number** (`deployed` 2026-11-14). For the offline paper-form desk: the volunteer types the mobile and the badge number; the rest of the paper form is entered later from the edit page.
  - **What:** `AttendeeCreatePage.jsx` requires only Mobile (10–15 digits); every other field is optional on this page, and Gender, Community, Attended-in-Mumbai and the 18+ certification start unselected so nothing is saved that wasn't given (Pass Type and Category keep their defaults). A mobile already registered in the festival (last 10 digits, formatting ignored, cancelled rows skipped) blocks the save in the form and with `409` from `registerAttendee`; the same email still only warns. Empty answers aren't copied into `custom_data`. `saas_attendees.name` is NOT NULL, so a mobile-only record stores `''`.
  - **Details pending:** `listAttendees` returns `details_pending` (no name or no email). The Audience list shows the mobile in place of the name with a "Details pending" pill, a **Details Pending** tab and drawer filter, and a CSV column; the tag clears once name and email are saved. The Settings › Audience form schema and the public Laravel form are unchanged (still strict).
  - **Name fallbacks** (`utils/attendeeDisplay.js` `attendeeLabel`, backend `labelOf` / `COALESCE(NULLIF(TRIM(name),''), phone)`): edit page heading, Assign QR page and modal, Lost Badge, Attendance last scan and log, badge modal, Kashish mapping/receipt views, and the assign / lost / issue messages.
  - **Files:** `backend/src/core/controllers/audience.controller.js`, `kashish-sync.controller.js`; `frontend/src/core/pages/AttendeeCreatePage.jsx`, `RegistrationPage.jsx`, `AttendeeEditPage.jsx`, `AttendeeAssignQrPage.jsx`, `LostBadgePage.jsx`, `AttendancePage.jsx`, `components/registration/AssignQrModal.jsx`, `AttendeeFilterDrawer.jsx`, `utils/attendeeDisplay.js` (new); CLAUDE.md.
  - **Checked:** `registerAttendee` called directly against the dev DB (no insert): no mobile / blank / 7 / 16 digits → 400; an existing delegate's number typed as `+91 98350-88308` → 409 naming that delegate. Frontend lint (no errors) and production build pass. Later reloaded on dev (`pm2 reload`, frontend built into `dist`): the API answers and `/registration/add` serves the new build. A click-through in the browser is still to be done.

- **2026-11-13: Download PDFs: progress bar, Stop, and 3× faster** (`deployed` 2026-11-13). [ADR 0005, Amendment 5, item 7](adr/0005-pass-templates.md).
  - **Why:** 400 cards on production looked stuck: about 77 s on the server plus a ~190 MB download, with no feedback.
  - **What:** `cardPdf.service.js` makes PDFs in batches of 40, 3 at a time, in order, streaming an uncompressed ZIP with `X-Card-Count` / `X-Card-Bytes`. `PrintPassesDialog.jsx` shows "Preparing…", then "Making PDFs: N of 400 · X of Y MB" with a bar, and the button becomes **Stop**. `index.css`: progress styles (reduced-motion aware).
  - **Checked on dev:** synthetic 400-card job 77 s → 24 s, files in order, ZIP intact; 75 badges in the dialog: progress counted up live, Stop left no download and no print record. Light, dark, 390 px.
- **2026-11-13: one PDF per card (Download PDFs)** (`deployed` 2026-11-13). [ADR 0005, Amendment 5](adr/0005-pass-templates.md).
  - **What:** Card paper in the print dialog has a **Download PDFs** button: the server makes one PDF per card (vector, true size, selectable text) from the same markup as Print and returns a ZIP (`KASHISH-x-BENGALURU-2026-Badges-001-075.zip` with `001-544237.pdf` …). Template images are loaded on the server by id; the page can reach nothing else and runs no JavaScript.
  - **Files:** `backend/src/core/services/cardPdf.service.js` (new), `audience.controller.js` (`downloadCardPdfs`), `audience.routes.js`, `app.js` (40 MB body limit for that path), `backend/package.json` (`puppeteer`, `archiver`); `frontend/src/core/components/print/PrintPassesDialog.jsx`, `utils/passRenderer.js` (`passFontsUrl`), `index.css`; CLAUDE.md, ADR 0005.
  - **Checked on dev (print-log calls blocked so print history is unchanged):** #010–#012 gave 3 PDFs, each 1 page at 105 × 151.7 mm with the artwork, QR and selectable badge number; all 75 in 14 s (32 MB ZIP); upload ~0.5 KB per card gzipped. A card pointing at a local server made no request, `<script>` didn't run, another festival's template image wasn't served, 501 cards → 400, no token → 401. Light, dark and 390 px.
  - **Note:** a Jenkins dev deploy at 15:24 replaced the uncommitted work with branch `new_saas`; it was re-applied and re-checked at 15:45. Commit it to keep it across deploys.
- **2026-11-13: updated confirmation email uses the first email's design** (`deployed` 2026-11-13). [ADR 0006, Amendment 1](adr/0006-festiplus-delegate-confirmation-email.md).
  - **What:** `delegateConfirmationEmail.js` copies the Laravel template's markup and styles (pill, serif heading, 3-column row, venue pin, schedule box, donation QR and button, app QR codes, footer). Text the template has written in now comes from new Settings › Audience › Step 4 › Confirmation email fields (address, organiser, help desk email, donation message, app name, description and links). QR codes come from the local `qrcode` package and are sent, with the venue pin (`backend/src/assets/email/pin-filled.png`), as inline images. Festival 40's dev settings were filled with the same text as the Laravel email.
  - **Checked:** preview rendered at 700 px and 380 px alongside the Laravel email; resent to KB26-0300 (sk0807812@gmail.com) from the edit page with "Email the updated confirmation" ticked (SMTP `250 OK`); settings fields saved and reloaded, light and dark.
- **2026-11-13: pass type edits kept the old days; FestiPlus emails the updated confirmation** (`deployed` 2026-11-13). [ADR 0006](adr/0006-festiplus-delegate-confirmation-email.md).
  - **Root cause:** switching a delegate to Full-Festival Pass only hid the day checkboxes; the edit form still sent the old days and the backend merged them into `custom_data.pass_days`. The public confirmation (Freecomers site, via Laravel `my-delegate-pass`) prints `pass_days` when it isn't empty, so it showed "Full-Festival Pass · Nov 21st".
  - **What:**
    - only a Day Pass keeps days: edit and on-spot forms, plus the backend (`updateAttendee`, `registerAttendee`);
    - migration `025_clear_stale_pass_days.js` fixed 11 delegates on dev (including KB26-0300);
    - FestiPlus can send email (`mail.service.js`, nodemailer, `MAIL_*` keys);
    - the edit form has "Email the updated confirmation to {email}", ticked when the pass details change; the email (`delegateConfirmationEmail.js`) takes everything from festival records;
    - Settings › Audience › Step 4 gains Screening Hours and Donation Link (festival 40's dev donation link set to Laravel's).
  - **Where:** `audience.controller.js`, `mail.service.js`, `delegateConfirmationEmail.js`, `environment.js`, `package.json`, migration 025, `AttendeeEditPage.jsx`, `RegistrationPage.jsx`, `AudienceSettingsPage.jsx`, `index.css`, `.env.example`, CLAUDE.md, ADR 0006.
  - **Checked:** migration ran twice (11 then 0). Puppeteer on KB26-0300: Day Pass + Nov 21st with the email unticked saved without email; back to Full-Festival with it ticked saved `pass_days: []` and emailed sk0807812@gmail.com (SMTP `250 OK`). Laravel `my-delegate-pass` now returns `pass_days: []`. On-spot API test saved `[]` for a full pass (temporary delegate deleted). Light, dark and phone checked.
- **2026-11-12: why production /voting showed the screening-QR tabs, plus a note on that layout** (`deployed` 2026-11-13).
  - **Root cause:** prod serves the same frontend bundle as dev and a current backend. `/voting` picks its layout from `GET /api/voting/leaderboard` → `source`, which comes from the festival's `audience_settings.voting_source` in that environment's database. It was set to `kashish` only on dev (festival 40); prod's KASHISH (a different ID; prod has no festival 40) still had the default. Not a code bug; fix is in Needs action.
  - **Change:** the screening-QR layout of `VotingPage.jsx` now shows admins (`settings.manage`) a note linking to "Where audience votes come from" in Settings › Audience › Voting Rules.
  - **Checked:** Puppeteer: festival 14 (screening QR) shows the note in light and dark; festival 40 (Kashish) shows the Kashish board without it.
- **2026-11-12: artwork bleed and printing on pre-cut cards** (`deployed` 2026-11-12). [ADR 0005, Amendment 4](adr/0005-pass-templates.md).
  - **What:**
    - artwork templates get a bleed (`config.bleedMm`, 0–12.7 mm): the template size is the card, and the larger artwork is centred and cropped at the card edge;
    - editor: Bleed field (None / 3 mm / ¼ in), artwork size in mm and inches, the preview shows the bleed dimmed with a dashed cut line, and size or bleed changes keep elements on the same spot of the artwork;
    - print dialog: Paper = A4 sheet or Card (e.g. "Card 4 × 6 in"), one card per page at the card size, remembered per viewer.
  - **Where:** `passTemplates.service.js` (`sanitizeConfig`), `passRenderer.js` (`bleedOf`, `inchLabel`, `renderElements`), `PassTemplateEditor.jsx`, `PrintPassesDialog.jsx`, `index.css`.
  - **Checked:** a temporary 4 × 6 in template with ¼ in bleed: the editor showed "101.6 × 152.4 mm (4 × 6 in) + 6.35 mm bleed" with the cut line on the artwork's own crop marks; printing as Card gave 3 pages of `@page 101.6mm 152.4mm` with the artwork at 114.3 × 165.1 mm offset −6.35 mm; converting template 13 (not saved) kept both elements on the same artwork spot. Light, dark and phone checked. Temporary template and test print rows deleted.
- **2026-11-12: fix the flickering ⓘ popover in the print dialog** (`deployed` 2026-11-12). The popover sat inside the dialog's scrolling body and overflowed it, adding a scrollbar that moved the icon away from the pointer, so it opened and closed repeatedly. It is now `InfoPopover` in `PrintPassesDialog.jsx`: portalled to `<body>` with `position: fixed`, below the icon or above when there's no room; hover only for a real mouse (touch browsers send a mouseleave right after a tap). Checked with Puppeteer: visible for 1.5 s straight with no layout change at 1887 light, 1440 dark and 390 phone (tap); opens above near the bottom; closes when the mouse leaves.
- **2026-11-12: "Margins" switch, on by default** (`deployed` 2026-11-12). [ADR 0005, Amendment 2](adr/0005-pass-templates.md), item 7. "No margins" renamed **Margins** (on = 8 mm margin, 4 mm cut gaps); on every time the dialog opens, and a saved "off" from before is ignored. Tooltip and the shrink fallback ("Turn margins off instead (100%)") reworded. `PrintPassesDialog.jsx`, `passRenderer.js`. Checked with Puppeteer: on at open even with an old saved "off", switching off changes the fit to 97.9%, reopening is on again.
- **2026-11-12: print dialog closes only with ×** (`deployed` 2026-11-12). [ADR 0005, Amendment 3](adr/0005-pass-templates.md), item 5. No closing on an outside click, Escape or Print; Cancel removed; after Print the footer shows "Sent N … (#range) to print." and the warning refreshes. `PrintPassesDialog.jsx`, `index.css`. Checked with Puppeteer at desktop and phone width; test print rows deleted (Saurav's 75 real QR only prints kept).
- **2026-11-12: sticker sequence number reads bottom to top** (`deployed` 2026-11-12). The #001 label beside the QR on QR only stickers is turned 180° (still on the right, centred). `passRenderer.js` (`.pps-index`). Checked in the editor's QR only preview.
- **2026-11-12: choose the badge range in the print dialog** (`deployed` 2026-11-12). [ADR 0005, Amendment 3](adr/0005-pass-templates.md), item 3.
  - **What:** "Badges to print" From / To fields, filled in with the whole list; count, footer range, preview, page count and the printed-before warning follow the range; "All badges" resets; From above To shows an error, selects nothing and disables Print.
  - **Where:** `PrintPassesDialog.jsx`, `index.css` (`.fc-pp-seq-*`).
  - **Checked:** Puppeteer: #005–#006 gave 2 passes; after printing them, #001–#010 showed "2 of 10 badges were printed before: #005–#006"; 20 → 10 showed the error with 0 passes and Print disabled; light, dark and phone checked. Test print rows deleted.
- **2026-11-12: badge range and "printed before" warning in the print dialog** (`deployed` 2026-11-12). [ADR 0005, Amendment 3](adr/0005-pass-templates.md).
  - **What:**
    - the footer shows the badge numbers in the print ("Badges #001–#075") and the preview shows page 1's range; Bulk QR prints in number order;
    - each Print press is recorded per badge in the new `qr_print_log` table (migration `024_qr_print_log.js`), from Bulk QR, Audience and Assign QR;
    - badges printed before get a warning (count, range, last time, who, mode) with "Leave out the N already printed".
  - **Where:** `qrPrintLog.service.js`, `audience.controller.js` (`getQrPrintStatus`, `logQrPrints`), `audience.routes.js`, `PrintPassesDialog.jsx`, `BulkQrManagementPage.jsx`, `index.css`.
  - **Checked:** Puppeteer: printed #001–#004 → reopening showed "All 4 badges were printed before"; the full stock showed "4 of 75 … #001–#004", and Leave out gave 71 passes, #005–#075; light, dark and phone checked; desk volunteer gets 200. The 4 test rows were deleted.
  - **Deploy:** run migration 024.
- **2026-11-12: grid in the pass template editor preview** (`deployed` 2026-11-12).
  - **What:**
    - a Grid switch and a spacing choice (1, 2, 5 or 10 mm) in the preview header; lines run from the pass's top-left corner, with every 10 mm drawn stronger and the centre lines dashed;
    - a centre line turns solid when the selected element is exactly centred, grid on or off;
    - dragging snaps an element's centre onto the pass centre (Alt places it freely);
    - the choice is remembered per browser; on screen only, never printed.
  - **Where:** `PassTemplateEditor.jsx` (`GridOverlay`), `index.css` (`.fc-pte-guides`, `.fc-pte-grid-*`).
  - **Checked:** Puppeteer at 1916 light, 1440 dark and 390 phone: 52 lines at 5 mm on a 105 × 151.69 mm pass, the snap leaves the element 0.01 px from centre, no horizontal scroll.
- **2026-11-12: Kashish API update: event filter and incremental sync** (`deployed` 2026-11-12). [ADR 0004, Amendment 1](adr/0004-kashish-external-leaderboard.md).
  - **What:**
    - `kashish_event_id` setting (Voting Rules; KASHISH = EF3j920261);
    - fetches pass `eventId` and `source=scan`;
    - scheduled runs use `updatedSince`; Sync now does a full sync that marks votes outside the event `removed`;
    - guards for other-event and non-scan votes;
    - 429 retry;
    - voter details stored for re-checks;
    - Sync tab shows the event ID, sync times and "Not in this event";
    - hard-coded API key fallback removed;
    - migration `023_kashish_sync_state.js`.
  - **Files:** `kashish-api.service.js`, `kashishExternalVotes.service.js`, `kashish-sync.controller.js`, `audience.controller.js`, `environment.js`, `AudienceSettingsPage.jsx`, `KashishVotingBoard.jsx`.
  - **Verified on dev:**
    - first full sync fetched 3 votes and marked 78 old ones removed (1 counted kept);
    - the next scheduled run sent `source=scan&eventId=EF3j920261&updatedSince=…` and got 0 new votes;
    - guards and 429 retry tested with a stubbed API;
    - the leaderboard lists only this event's films;
    - settings field and Sync tab checked in light and dark mode.

- **2026-11-11: Element rotation in 45° steps, line height and "Centre on the pass"** (`deployed` 2026-11-11).
  - **What:** [PassElementProperties.jsx](../frontend/src/core/components/print/PassElementProperties.jsx), [passRenderer.js](../frontend/src/core/utils/passRenderer.js), `passTemplates.service.js`:
    - rotation offers 0–315° in 45° steps (45° steps turn the whole box, and its editor outline turns too);
    - line height control for text;
    - Centre horizontally / vertically / both buttons.
  - **Verified on dev on a copy of the Delegate Pass:** 45° saved and rendered, line height 1.6 applied, centring exact; other angles rejected (stored as 0°).

- **2026-11-11: Themed "No margins" info popover** (`deployed` 2026-11-11). The ⓘ uses a light/dark popover instead of the browser's native tooltip (hover, keyboard focus or tap), and the print dialog footer now follows dark mode. Verified on dev in light, dark and phone.

- **2026-11-11: Print dialog ignores layouts saved before the margins default** (`deployed` 2026-11-11). Saved layouts move to `fc_print_passes_prefs_v2` and the old key is removed once, so browsers that had "No margins" saved now start with margins. New choices are still remembered. Verified on dev by simulating an old saved "No margins, 2 × 2" layout.

- **2026-11-11: Standard margins are the default again** (`deployed` 2026-11-11), at the user's request. The compact "No margins" switch starts off; a viewer's saved choice still wins. Verified on dev with fresh prefs: Delegate Pass 1 per page, QR only 12 per page, no "doesn't fit" box.

- **2026-11-11: "No margins" on by default, as a compact switch** (`deployed` 2026-11-11).
  - **What:** [PrintPassesDialog.jsx](../frontend/src/core/components/print/PrintPassesDialog.jsx):
    - a small right-aligned switch under Portrait / Landscape, with the printer-edge warning moved to an ⓘ tooltip;
    - the old card and the orange warning box removed;
    - a saved preference still wins.
  - **Verified on dev:**
    - Delegate Pass defaults to 2 × 2 at 100% (cells at 0 / 105 mm, 7 pages);
    - switch off + 2 × 2 shows Shrink to fit, and the choice is remembered after printing;
    - QR only gives 12 per page;
    - light, dark and phone checked.

- **2026-11-11: Print dialog simplified to A4 only** (`deployed` 2026-11-11).
  - **What:** [PrintPassesDialog.jsx](../frontend/src/core/components/print/PrintPassesDialog.jsx):
    - the Card printer / Paper option is removed, so prints are always A4;
    - margins are a "No margins" toggle switch instead of tabs.
  - **Verified on dev:**
    - no Paper or Card printer option;
    - with the switch on, 2 × 2 Delegate Passes fit at 100% (cells at 0 / 105 mm, 7 pages);
    - light, dark and phone checked.

- **2026-11-11: Removed "Pass only" from the print dialog** (`deployed` 2026-11-11). The dialog offers Pass + QR (the default everywhere, including Bulk QR → Export QR) and QR only; the template editor preview matches. Verified on dev: Bulk QR and Audience both open on Pass + QR.

- **2026-11-11: Bulk QR toolbar** (`deployed` 2026-11-11). [BulkQrManagementPage.jsx](../frontend/src/core/pages/BulkQrManagementPage.jsx).
  - **What:**
    - "Print badges" renamed **Export QR**;
    - "Export CSV" became a **Download** menu with CSV (unchanged file) and PDF (an A4 badge list in the print dialog, saved with "Save as PDF").
  - **Verified on dev:**
    - CSV: 25 rows plus a header;
    - PDF list: 25 rows;
    - the dialog is titled "Export QR: in stock badges";
    - phone has no sideways scroll.

- **2026-11-11: A4 grids beyond true size** (`deployed` 2026-11-11).
  - **What:** [passRenderer.js](../frontend/src/core/utils/passRenderer.js) `sheetLayout()` and [PrintPassesDialog.jsx](../frontend/src/core/components/print/PrintPassesDialog.jsx):
    - columns × rows up to 6 × 8, with ✓ marking what fits at true size;
    - a new Margins option (Standard / None);
    - Shrink to fit, with Print disabled until the grid fits.
  - **Verified on dev with the 105 × 145.55 mm Delegate Pass, 2 × 2 on A4:**
    - standard margins block printing until a choice is made;
    - Shrink to fit → 91%, 4 per page, 7 pages;
    - No margins → 100% with cells at 0 / 105 mm, 7 A4 pages in the PDF;
    - QR-only default unchanged (12 per page); phone checked.

- **2026-11-11: Print dialog QR Settings and page layout** (`deployed` 2026-11-11). [ADR 0005, Amendment 2](adr/0005-pass-templates.md).
  - **What:**
    - "QR only stickers" moved from templates to the print dialog as festival-wide **QR Settings** (`pass_print_settings`, migration `022_pass_print_settings.js`, run on dev), with admin-only Save as festival default;
    - no Template picker for QR only;
    - A4 orientation and columns × rows with a page preview and page count;
    - starter "QR sticker" renamed "Small QR pass".
  - **Verified on dev:**
    - KASHISH's settings carried over (58 mm);
    - a volunteer gets 403 on save, and 999 mm is clamped to 150;
    - 58 mm stickers: 12 per page portrait; 2 × 3 → 6 per page, 25 stickers → 5 A4 pages (PDF checked); 40 mm → 24 per page;
    - A6 passes: 2 per page landscape, 1 portrait;
    - card printer hides the layout; the editor sticker card is gone;
    - phone and dark mode checked.

- **2026-11-11: Pass template elements** (`deployed` 2026-11-11). [ADR 0005, Amendment 1](adr/0005-pass-templates.md).
  - **What:**
    - both design types are now a background plus Text / Image / Checklist elements (`pass_template_elements`, `pass_template_assets`, migration `021_pass_template_elements.js`, run on dev: 7 templates converted);
    - 7 fonts, merge fields, `accent` / `category` colours;
    - built-in layout generator with "Rearrange for me"; elements scale with the pass size;
    - new editor (element buttons, layers list, properties panel);
    - one renderer path, and print waits for fonts and fits text.
  - **Verified on dev:**
    - API: each type, validation (type, outside the pass, unknown merge field, another event's image, empty checklist); a volunteer gets 403;
    - UI on a copy of the Delegate Pass: added text in Playfair, festival logo, uploaded image, checklist and rotated text; reordered; saved and reloaded;
    - Audience print: Nov 21st and 22nd ticked; QR present in Pass + QR, absent in Pass only;
    - PDF at 105 × 145.55 mm with the Inter and Playfair Display fonts embedded;
    - built-in: accent change recolours the band; A6 → CR80 keeps elements inside; Rearrange works;
    - Bulk QR stickers unchanged; phone and dark mode checked.

- **2026-11-11: Pass template editor layout** (`deployed` 2026-11-11). [PassTemplateEditor.jsx](../frontend/src/core/components/print/PassTemplateEditor.jsx), `index.css` (`.fc-pte-*`).
  - **What:**
    - form and preview split 60:40, with minimum widths so laptops stay usable;
    - the preview fills the sticky panel's height, and its scale comes from the measured box;
    - mode toggle and "Preview with" share one row;
    - text fields capped at 420 px;
    - the design-type switch shows only on New template.
  - **Verified on dev:**
    - at 1916 px the portrait Delegate Pass preview grew from 352 × 488 to 465 × 644 px, with the whole pass visible on load;
    - the form at 1100 px is 480 px wide instead of 318;
    - dragging updates the mm values;
    - phone stacks with no sideways scroll; dark mode checked.

- **2026-11-11: Removed the `qr_sequence_counters` table** (`deployed` 2026-11-11), at the user's request. The next badge number is now the event's highest `sequence_no` + 1, assigned under a per-event lock in [qrCredential.service.js](../backend/src/core/services/qrCredential.service.js). Migration 019 no longer creates the table (and drops it where an earlier dev build made it). Verified on dev: 6 parallel batches on a test event got #1–#40 with no gaps or duplicates, and the next batch continued at #41; test rows removed.

- **2026-11-10: Cleared all QR badges for event 40 (KASHISH x BENGALURU 2026) on dev**, at the user's request. Deleted 112 `saas_qr` rows (#1–#112, including the 50 test badges), so new badges start again at #1. No votes or receipts referenced them; delegate 262's link to a lost badge was cleared by the foreign key (`SET NULL`).

- **2026-11-10: Correct `festival_id` on `saas_qr` / `saas_attendees`** (`deployed` 2026-11-11).
  - **Problem:** FestiPlus wrote the event id (40) where Laravel and festease_backend write `film_festivals.film_festival_id` (29). 26 queries also filtered with `event_id = ? OR festival_id = ?` using the same value, which can pull in another festival's rows (film festival #40 is event 51).
  - **Fix:**
    - inserts use the new `festivalIds.service.js`;
    - all 26 filters now use `event_id` only;
    - migration `020_fix_saas_festival_id.js` corrected 110 badges and 7 delegates on dev (only rows with this mistake; `updated_at` preserved);
    - removed a hard-coded `dr.event_id = 40` from the delegate reviews queries.
  - **Verified:** pool, delegate list and detail, badge check, categories, venues and the Kashish summary return the same data as before.

- **2026-11-10: QR sequence number per festival** (`deployed` 2026-11-11). [ADR 0001, Amendment 3](adr/0001-qr-credential-uuid-and-festival-serial.md).
  - **What:**
    - `saas_qr.sequence_no` (migration `019_qr_sequence.js`, run on dev);
    - Bulk QR "No." column, `#45` search, #from–#to range (Print badges follows it), "Show this batch" after generating, CSV column;
    - stickers print the real number;
    - optional template field.
  - **Verified on dev:**
    - migration re-run is a no-op;
    - 20 parallel counter reservations gave contiguous, non-overlapping blocks;
    - `#5` search finds exactly badge #5;
    - the range #1–#10 printed stickers #010, #009, #006 and #001, with lost badges skipped;
    - phone and dark mode.

- **2026-11-10: Badge & pass templates** (`deployed` 2026-11-11). [ADR 0005](adr/0005-pass-templates.md).
  - **What:**
    - new Settings › Badges & Passes (`/settings/badges`) with a built-in layout editor and an uploaded-artwork editor (draggable boxes);
    - the shared print dialog (Pass + QR / Pass only / QR only, card printer or A4) in Bulk QR, the Audience list ("Print passes"), the pass dialog and the Assign QR success screen;
    - migration `018_pass_templates.js` (run on dev);
    - hard-coded festival name, venue and dates removed from the pass dialog.
  - **Verified on dev:**
    - API create, update, duplicate, default, archive, validation and permissions;
    - Bulk QR printed 98 stickers / 98 passes / 98 passes without QR;
    - category matching (11 artwork + 9 default);
    - card PDF pages at 85.6 × 54 mm, with the artwork QR box at its saved mm position;
    - phone and dark mode.

Newest first.

### 2026-11-10: Bulk QR stock as a table (`deployed` 2026-11-11)
- **Table instead of QR cards:** [BulkQrManagementPage.jsx](../frontend/src/core/pages/BulkQrManagementPage.jsx) lists badges with columns Badge no., Status (In stock / Assigned / Lost), Delegate, Added and Actions.
  - **Actions:** View QR icon, plus Pair with delegate (in stock) or Open delegate (assigned).
  - Legacy codes are tagged.
  - Uses the shared Pagination with 25 / 50 / 100 rows per page.
  - On phones each row becomes a card.
- **View QR dialog:** large QR, status, and a **Print this badge** button (reuses the sticker template). Lost badges can't be printed.
- **Fix:** Print Sticker Sheets now skips lost badges.
- **Verified on dev:** every tab, dialog open and close (Esc), single print = 1 sticker, All-tab sheet = 108 of 112 (the 4 lost skipped), dark mode, 393px with no sideways scroll; lint shows 0 errors.

### 2026-11-10: Audience page pagination (`deployed` 2026-11-11)
- **What changed:** production's 187 delegates showed 19 page buttons in a row, overflowing on phones. There is a new reusable [Pagination.jsx](../frontend/src/core/components/common/Pagination.jsx):
  - desktop shows `‹ Previous 1 … 4 5 6 … 19 Next ›`, always 7 slots, so the buttons don't shift;
  - phones show `‹ Previous · Page 5 of 19 · Next ›`;
  - changing page scrolls back to the top of the list.
- **Used in** [RegistrationPage.jsx](../frontend/src/core/pages/RegistrationPage.jsx) (`/audience`).
- **Verified on dev** by repeating the delegate list in the browser to 200 rows (no data written): no sideways scroll at 393px or desktop.

### 2026-11-10: Registration › Lost Badge (`deployed` 2026-11-11)
- **Database:** `saas_qr` has new `is_lost`, `lost_at` and `lost_by_user_id` columns (migration [017](../backend/migrations/017_saas_qr_lost_flag.js), run on dev).
- **New Lost Badge tab** (`/registration/lost-badge`): the volunteer finds the delegate by name, phone, email or badge number. They enter the last 4 mobile digits (checked by the server, 5 wrong tries per 15 min), mark the badge lost, then Assign new badge opens Assign QR prefilled.
- **A lost badge is refused everywhere:** gate check-in, voting, badge check and pairing. It never returns to stock and keeps its owner and history.
- **Admin Revoke QR** marks the badge lost instead of deleting it. Bulk QR has a Lost filter and status.
- **Files:**
  - backend: [qrCredential.service.js](../backend/src/core/services/qrCredential.service.js), [audience.controller.js](../backend/src/core/controllers/audience.controller.js), [audience.routes.js](../backend/src/core/routes/audience.routes.js), [rateLimiter.middleware.js](../backend/src/core/middleware/rateLimiter.middleware.js);
  - frontend: [LostBadgePage.jsx](../frontend/src/core/pages/LostBadgePage.jsx), [RegistrationHeader.jsx](../frontend/src/core/components/registration/RegistrationHeader.jsx), [AttendeeAssignQrPage.jsx](../frontend/src/core/pages/AttendeeAssignQrPage.jsx), [RegistrationPage.jsx](../frontend/src/core/pages/RegistrationPage.jsx), [BulkQrManagementPage.jsx](../frontend/src/core/pages/BulkQrManagementPage.jsx);
  - docs: [ADR 0001, Amendment 2](adr/0001-qr-credential-uuid-and-festival-serial.md).
- **Verified on dev** with test delegate #298 (Ruchi) and a volunteer account:
  - The API checks (search by badge number, wrong/right digits, lost badge refused at check-in, badge check, pairing and voting, re-pair, history, pool status, admin revoke) and the full UI flow on desktop and 393px all pass.
  - #298 now has badge #168821.
  - Lint shows 0 errors.

### 2026-11-10: KASHISH leaderboard from Kashish-app votes (`deployed` 2026-11-11)
- **New setting:** a per-festival "Where audience votes come from" option (FestiPlus / Kashish Pride app), with an optional voting period, in Settings › Audience › Voting Rules. KASHISH (event 40) on dev is set to Kashish, with no period yet.
- **Leaderboard:** uses Kashish's own film names, with no link to Submissions.
- **Which votes count:** only from a registered delegate (email, then phone) who has checked in, inside the voting period.
- **Publishing:** published results are frozen; the page shows "Publish again" when votes change.
- **Voting page:** in this mode it shows only Leaderboard and Sync status. Sync status gives a plain reason for every skipped vote. FestiPlus `/vote` and open-voting return 403.
- **Files:**
  - backend: [kashishExternalVotes.service.js](../backend/src/core/services/kashishExternalVotes.service.js), [kashish-sync.controller.js](../backend/src/core/controllers/kashish-sync.controller.js), [audience.controller.js](../backend/src/core/controllers/audience.controller.js), [kashishSyncScheduler.js](../backend/src/core/services/kashishSyncScheduler.js), migration [016](../backend/migrations/016_kashish_external_leaderboard.js) (run on dev);
  - frontend: [KashishVotingBoard.jsx](../frontend/src/core/components/voting/KashishVotingBoard.jsx), [VotingPage.jsx](../frontend/src/core/pages/VotingPage.jsx), [AudienceSettingsPage.jsx](../frontend/src/core/pages/AudienceSettingsPage.jsx);
  - docs: [ADR 0004](adr/0004-kashish-external-leaderboard.md).
- **Verified on dev:**
  - Migration is idempotent; a repeat sync writes nothing new.
  - The 78 votes are all accounted for, and no submissions, audience votes, scores or movie mappings are written.
  - Bayesian scores were checked by hand with a temporary voter link, since removed.
  - Publish, freeze, "changed since" and the public 403 work. The voting period, the invalid-range check and the `/vote` block work.
  - Other festivals are unchanged.
  - Desktop and 393px screenshots look right; lint shows 0 errors.
- **Dev note:** 0 of 58 Kashish voters exist as delegates in the dev database, so dev shows 0 counted votes.

### 2026-11-05: README and execution plan (`deployed` 2026-11-10)
- Added [README.md](../README.md), covering setup, configuration, commands, architecture overview, database rules and deployment.
- Added this file.

### 2026-11-05: Mobile layouts for the remaining screens (`deployed` 2026-11-10)
- **Submissions › Under Review** (Official Selection, Jury & Voting, Finalist, Winner):
  - tables turn into one card per film on phones;
  - award filter pills become one swipeable row;
  - headers stack.
  - Files: [JuryVotingBoard.jsx](../frontend/src/core/components/submissions/JuryVotingBoard.jsx), [FinalistsBoard.jsx](../frontend/src/core/components/submissions/FinalistsBoard.jsx), [WinnersBoard.jsx](../frontend/src/core/components/submissions/WinnersBoard.jsx), [NominationsBoard.jsx](../frontend/src/core/components/submissions/NominationsBoard.jsx).
- **Submissions › Activity Log:** 2×2 stat boxes, compact filters, swipeable action pills, and Stream view only on phones. File: [ActivityLogBoard.jsx](../frontend/src/core/components/submissions/ActivityLogBoard.jsx).
- **Settings › Review Stage:** 2-column stage details. In the create/edit form, name and status are stacked, and touch-friendly arrows reorder stages. File: [InPageReviewStateBuilder.jsx](../frontend/src/core/components/settings/InPageReviewStateBuilder.jsx).
- **Settings › Audience:** FAQ rows no longer overflow, field labels use the full width, and the header is tidier. File: [AudienceSettingsPage.jsx](../frontend/src/core/pages/AudienceSettingsPage.jsx).
- **Verified** with headless screenshots at 393px: no sideways scrolling. Desktop is unchanged.

### 2026-11-05: Payouts: settlement bank account dialog (`deployed` 2026-11-10)
- Clicking the "Settlement: …" pill opens the bank details: holder, bank, masked account number, IFSC, type, masked PAN and verification status.
- Removed the hard-coded fallbacks ("State Bank of India", "••••8399", festival name).
- **Verified** in light and dark mode, on desktop and phone.
- File: [PaymentsPage.jsx](../frontend/src/core/pages/PaymentsPage.jsx).

### 2026-11-05: Submissions: bulk selection bar (`deployed` 2026-11-10)
- The bar now shows on phones. It has a two-row layout and follows the light/dark theme instead of always being dark.
- **Root cause of the hidden bar:** a `forwards` fade-in animation left a transform on the page, which broke `position: fixed`.
- Files: [SubmissionPage.jsx](../frontend/src/core/pages/SubmissionPage.jsx), [JuryVotingBoard.jsx](../frontend/src/core/components/submissions/JuryVotingBoard.jsx), [index.css](../frontend/src/index.css).

### 2026-11-05: Payouts mobile layout (`deployed` 2026-11-10)
- Phone layout for the banner, KPIs, tabs and toolbar. Phones show Grid view only; List view is desktop only.

### 2026-11-05: Team module (`deployed` 2026-11-10)
- **Mobile layout** for the members table.
- **Own pages:** Add Team Member (`/team/add`) and Add Custom Group (`/team/groups/new`) moved from dialogs to separate pages with a redesigned layout.
- **Expand All / Collapse All** in the permission lists now works.
- Files: [TeamPage.jsx](../frontend/src/core/pages/TeamPage.jsx), [App.jsx](../frontend/src/App.jsx).

### 2026-11-05: Attendance: auto-refresh (`deployed` 2026-11-10)
- Removed the manual Refresh button. Logs now refresh every 15 seconds and when the tab becomes visible again.
- File: [AttendancePage.jsx](../frontend/src/core/pages/AttendancePage.jsx).

### 2026-11-04: QR codes rendered locally (`deployed`, ec36409)
- QR images are made in the browser with the `qrcode` package; badge data is no longer sent to `api.qrserver.com`.

### 2026-11-04: Volunteers can't open the full delegate list (`deployed`, 4c23b8c)
- `/audience` and Bulk QR stock now need the `registration:view_roster` permission. Volunteers keep Registration and Attendance.

---

## Archive

_Empty._
