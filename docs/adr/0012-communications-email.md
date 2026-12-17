# ADR 0012: Communications email (Phase 1)

- **Status:** Accepted
- **Date:** 2026-12-14
- **Area:** Communications (`comms` add-on), `/chat` page
- **Plan:** "FestiPlus Communications, Phase 1: requirements, plan and estimate" (Google Doc, owner's Drive)

## Context
- The Communications page showed "Coming soon" to every festival except the test festival, which sees demo tabs (ADR 0011 Amendment 2).
- Festivals need to email people at once: delegates, filmmakers, jury and team, and also addresses that aren't linked to the festival. Staff must be able to search those people and see who each one is.
- The owner fixed Phase 1 at 3 days (2 build, 1 test and deploy), later 5 days: documentation, backend, frontend, testing and deployment, and 1 day of buffer. Drafts, sub-groups and "Retry failed" are Phase 2; unsubscribe (Amendment 1), daily sending caps (Amendment 2) and rich text, saved templates and attachments (Amendment 3) are in Phase 1. Estimate: 6 days in total (owner, 15 Dec 2026).

## Decision
1. **One copy per person.** Every recipient gets their own email (never To/CC/BCC lists), so addresses stay private and `{{name}}` works.
2. **Who is "linked to the festival"** (`commsContacts.service.js`), one entry per lower-cased address, with every role:
   - delegates: `saas_attendees` of the festival, labelled with the delegate label (`delegateLabel.service.js`) and pass type or category;
   - filmmakers: `film_festivals_submissions` → `users.email` (submitted or paid). Never `submissions.email`: the sync writes a placeholder when an address is missing;
   - jury: `user_event_groups`, Jury group; team: the other groups plus custom groups (joined on `ecg.event_id = uecg.event_id`);
   - invites: pending, unexpired `team_invitations`.
   The list is cached for 20 seconds for search and group counts; at send time it is read fresh, groups are turned into people and that list is saved.
3. **Plain text, escaped.** The message is plain text with `{{name}}` ("there" when there is no name) and `{{festival_name}}`. It is escaped and laid out as HTML (paragraphs, line breaks, clickable links) by `commsEmail.js`; nothing typed is treated as HTML, so no sanitiser is needed. Sender name: the festival's name; address: `MAIL_FROM_ADDRESS`. Reply-To: the festival's support email (Settings › Audience venue info), else the sender's email.
4. **Queued in the database, sent in the background.** `POST /api/comms/messages` writes `comms_messages` and one `comms_recipients` row per address (migration 041) and returns at once. `commsSend.service.js` (started in `app.js`) sends queued rows at `COMMS_SEND_RATE_PER_SEC`:
   - each row is claimed with one `UPDATE … status 'queued' → 'sending'` before sending, so a row is never sent twice, even with two loops;
   - after a restart, queued rows are sent; a row left in `sending` for 5 minutes is marked failed ("may not have gone out") and is **not** sent again: a missed email is better than a duplicate;
   - a message is `sent` when no row is waiting (`failed` if none was sent).
5. **A double click sends once.** The browser sends a `client_token` per send; `(event_id, client_token)` is unique and a repeat returns the first email. `dry_run: true` only counts the people (for the confirmation).
6. **Safety.**
   - `comms:publish` sends (festival Admin by default; custom groups can be given it); `comms:view` sees contacts and history. Both exist in `sync_specs_to_database.js`.
   - `COMMS_MAX_RECIPIENTS_PER_MESSAGE` (default 100 since Amendment 2, was 2,000) caps one email.
   - `COMMS_REDIRECT_ALL_TO`: on dev and staging every email goes to that inbox, with the real address in the subject, because their databases hold copies of real people. Never set in production.
7. **Page.** `/chat` shows New email (`comms:publish`) and Sent (`comms:view`) to every festival with the `comms` module; demo festivals also get the demo tabs; festivals with neither see "Coming soon" (`ChatPage.jsx`, no longer wrapped in `DemoPagesGate` in `App.jsx`).

## API (`/api/comms`, `comms` module required)
| Route | Permission |
|---|---|
| `GET /contacts?q=`, `GET /groups`, `POST /contacts/lookup`, `POST /messages/preview` | `comms:view` |
| `POST /messages/test`, `POST /messages` | `comms:publish` |
| `GET /messages`, `GET /messages/:id` | `comms:view` |

## Consequences
- Unsubscribe was first left for Phase 2; the owner moved it into Phase 1 on 14 Dec 2026 (Amendment 1).
- Speed: each email opens its own SMTP connection (about 15 a second in a local test). The rate and daily caps are set from the SES account's limits (Amendment 2); at 5 a second, 1,300 emails take about 4–5 minutes.

## Amendment 1 (2026-12-14): unsubscribe in Phase 1
- **Why:** the owner moved unsubscribe into Phase 1 (estimate now 4 days: 2 build, 1 test and deploy, 1 documentation). Bulk email without it risks spam complaints, which Amazon SES watches.
- **Per festival.** An address can stop one festival's Communications emails; other festivals, delegate confirmations and team invitations aren't affected. Stored in `comms_suppressions` (event, address, source `link` / `one-click`; migration 041, unique per festival).
- **Signed link** (`commsUnsubscribe.service.js`): `base64url({e: eventId, m: email}).HMAC-SHA256`, key derived from `JWT_SECRET_KEY`; built on `FRONTEND_URL` (`/api/public/comms/unsubscribe/:token`, nginx sends `/api` to the backend). No new setting. A changed or forged token gets a 400 page.
- **Confirm first.** `GET` shows a page (address masked) and changes nothing, so mail scanners that open links don't unsubscribe anyone; `POST` unsubscribes. Mail apps get `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058) and post to the same link. `POST …/undo` ("Subscribe again") removes it, for accidental clicks; staff can't re-add someone.
- **Sending.** `POST /api/comms/messages` leaves unsubscribed people out (dry run returns `unsubscribed_count`; refused if everyone picked has unsubscribed) and stores them as `comms_recipients.status = 'skipped'`; the sender skips anyone who unsubscribes after the email was queued. Search and lookup return `unsubscribed: true`; New email shows them crossed out; Sent shows "Unsubscribed" with its own filter and `skipped_count`.
- **Verified:** 22 checks on the dev DB (signed and forged links, confirm page, page and one-click unsubscribe, per festival, subscribe again, dry run and send leave them out, late unsubscribe skipped, headers and footer link).

## Amendment 2 (2026-12-15): daily caps, unlinked-address limit, who sees the page
- **Why:** owner review of the plan doc (14 Dec). The Amazon SES account is shared with the Freecomers site (registrations, OTPs, receipts): if Communications used up its quota, or SES paused the account for bounces (10%+) or complaints (0.5%+), every Freecomers email would stop. The owner set Communications to at most **half** of the SES limits, and at most 100 unlinked addresses per festival a day. SES is still in the sandbox (200 a day, 1 a second, verified recipients only).
- **Settings** (`environment.js` › `comms`; 0 = no cap). Defaults are half of the sandbox limits; raise them to half of the real limits once SES production access is granted:
  - `COMMS_SEND_RATE_PER_SEC`: default now 0.5 (was 5).
  - `COMMS_DAILY_LIMIT_TOTAL` (default 100): emails all festivals together may queue in a rolling 24 hours.
  - `COMMS_DAILY_LIMIT_PER_EVENT` (default = the total cap): per festival.
  - `COMMS_UNLINKED_DAILY_LIMIT` (default 100): addresses not linked to the festival, per festival, rolling 24 hours.
- **Counting:** `comms_recipients` rows of emails created in the last 24 hours, except `skipped` (unsubscribed, never sent); failed rows count, because SES may have seen them. Unlinked rows are those whose `roles` is `NOT_LINKED` (`commsContacts.service.js`). No new table or migration.
- **Checked in `send`, dry run included,** before anything is queued: 400 with `code: 'daily_limit'` and how many can still be sent. The real send counts again under a MySQL named lock (`GET_LOCK('comms_daily_limit')`), so two sends at once can't both fit under a cap. `POST /contacts/lookup` returns `unlinked_limit` and `unlinked_remaining`; New email warns before Send when the unlinked addresses are over what is left.
- **Who sees Communications:** the festival context treats `chat` and `comms` as one module, and the menu showed for `chat:view`, which Jury and Volunteer have, so they opened a "Coming soon" page. Now `canOpenCommunications()` (`utils/routePermissions.js`, used by `Sidebar.jsx` and `checkRouteAccess`): the `comms` module itself is on (`isModuleEnabled('comms', true)`, no alias) and the user has `comms:view` or `comms:publish`, or the festival shows the demo pages and the user has `chat:view`.
- **At most 100 recipients per email by default** (`COMMS_MAX_RECIPIENTS_PER_MESSAGE`, was 2,000): the owner's answer to the open question on the recipient limit. Larger festivals send in several emails, or raise the setting.
- **`comms:templates` removed** from the spec until saved templates are built (Phase 2); nothing used it. The spec sync deletes it and its grants on the next migrate. Admin keeps View and Publish.
- **Also before go-live (owner):** freecomers.com has two SPF and two DMARC records (both invalid as duplicates; merge into one each); confirm Easy DKIM in SES, turn on SES account-level suppression, set up Google Postmaster Tools; request SES production access.
- **Verified:** 16 checks on the dev DB (total and festival caps, dry run, 1 left, two parallel sends with room for one, unlinked limit in lookup and send, linked people not limited, 0 = no cap); the 21 and 19 + 3 earlier checks rerun; 9 checks of the menu rule (Admin, Jury on normal and demo festivals, Chat-only festival).

## Amendment 3 (2026-12-15): rich text, saved templates and attachments
- **Why:** the owner moved the rich-text editor, saved templates and attachments into Phase 1 and set the whole phase to 6 days, so the scope is reduced: images by web address only (no upload), templates from a menu in New email (no separate screen). Open questions 17–19 of the plan doc were built with their suggested answers.
- **Migration 042:** `comms_messages.body_html` (NULL for plain-text emails sent before), `comms_templates` (per festival, unique name; saving under an existing name replaces it), `comms_attachments` (file in a MEDIUMBLOB, `message_id` set when the email is sent).
- **Rich text** (`commsRichText.service.js`): the editor (TipTap, `RichTextEditor.jsx`, loaded only when New email opens) sends HTML; the server cleans it with `sanitize-html` against an allow-list (p, br, h1–h3, strong, em, u, s, ul, ol, li, blockquote, hr, a href http/https/mailto, img src http/https) before it is saved, previewed or sent. The email gets inline styles; a plain-text copy is made from the HTML and stored in `body_text`. Merge fields are escaped. Sent shows the message in a sandboxed frame.
- **Templates:** `GET/POST /api/comms/templates`, `DELETE /api/comms/templates/:id`, with Publish Comms (no third permission); at most 200 per festival.
- **Attachments** (`commsAttachments.service.js`): nginx refuses request bodies over 1 MB, so files upload in pieces of 512 KB (`POST /attachments` with name and size, then `POST /attachments/:id/chunk` with offset and base64; a repeated piece is ignored, pieces out of order are refused). Type is checked from the file's first bytes (PDF, JPEG, PNG; DOCX/XLSX as ZIP with that extension). Only the uploader can add to or attach an upload. Limits per email: `COMMS_ATTACHMENT_MAX_FILES` (5) and `COMMS_ATTACHMENT_MAX_MB` (7, at most 10), checked in dry run and again with the rows locked when sending. Every copy carries the files (the sender caches the last few emails' files). Uploads never sent are removed after a day by the sender's sweep.
- **Verified:** 40 checks on the dev DB (cleaning, merge fields, empty message, templates per festival, upload pieces, type and size limits, ownership, every copy carries the files byte for byte, Sent data, clean-up); 20 browser checks on a sample-data copy (toolbar, link, chunked upload, preview, templates menu, send payload, Sent, dark mode); the 21, 19 + 3 and 16 earlier checks rerun; lint (no new warnings) and a build.

## Amendment 4 (2026-12-17): the page is a dashboard; New email and a sent email are pages of their own
- **Why:** the owner's review of the page (mock design "Communications dashboard mock", signed off 17 Dec): no New email / Sent tabs; templates should be visible as tiles; coming back from an email should show where you were.
- **Dashboard** (`/chat`, `ChatPage.jsx`): header with a **New email** button at the top right (Publish Comms) and "N of M emails left today"; **Templates** (`TemplateTiles.jsx`, Publish Comms): saved templates as tiles in one row, most recently changed first, scrolling sideways when there are many, with the **New template** tile always last (outside the scrolling list, so always in view); each tile has Use template and Delete. **Sent** below it (`SentEmailsTab.jsx`, View Comms): a table (subject, status, to, sent, by) with a search box.
- **New email** (`?view=new`; `&template=<id>` from Use template, dropped from the URL once used): back link to the dashboard; a "Start from a template" tile row (Blank email first, the chosen tile highlighted, replacing the old Templates menu) and otherwise the same controls as before; Save as template moved to the action bar. After Send the email's own page opens.
- **A sent email** (`?email=<id>`, `SentEmailDetail`): back link returns to the dashboard with `?highlight=<id>`, which marks that row ("You just viewed this email") and scrolls it into view. Each screen is a browser-history entry, so the back button works too. Old links (`?tab=sent`, `?tab=sent&email=<id>`) still land.
- **Demo festivals** keep their demo tabs; the dashboard is their first tab, **Email**.
- **New endpoint** `GET /api/comms/allowance` (View Comms): `{ limit, left, per_email }`, the tighter of the per-festival and all-festivals daily caps (Amendment 2) for the header; `limit`/`left` are null with no cap.
- **Verified:** 34 browser checks on a sample-data copy (no tabs, header, one-row tiles with New template last and in view, Sent table, open + back highlight, browser back, New email page and its options, template tiles, Use template, Send opens the email, Use again, delete a tile, old links, no sideways scroll at 390 px), light and dark screenshots; lint and build.

## Amendment 5 (2026-12-17): Communications starts off; switched on festival by festival from the SaaS console
- **Why:** before the production deploy the owner decided Communications should not reach every festival while Amazon SES is in its sandbox and the DNS items are open: off for everyone, on only for the festival they choose (KASHISH x BENGALURU 2026 first), with no festival named in code, and a way to switch it on for everyone later from the admin panel. In production's copy (16 Dec) the module was on for 2,476 festivals, of which 2 have SaaS switched on (7 SaaS festivals in all): the spec sync gives every module to festivals that have none.
- **Migration 043** (`module_rollouts`, `module_rollout_backup`): runs once per module. It saves the festivals that have Communications, switches it off for all of them and marks the module as not for everyone (`for_everyone = 0`). It never runs again once the row exists, so festivals switched on later stay on.
- **Spec sync** (`sync_specs_to_database.js`, step 8): modules with `for_everyone = 0` are left out when a new festival's modules are set up.
- **SaaS console:** the festival's own module switch is unchanged (switch Communications on for a festival there). New `PUT /api/admin/saas/modules/:moduleId/rollout { forEveryone }` (add-on and custom modules; core refused): true switches the module on for every SaaS festival (`saas_enabled = 1 OR is_saas = 1`) and lets new festivals get it; false switches it off for all (saving the list) and new festivals don't get it. The architecture response gives each module `forEveryone`, `enabledFestivalCount` and `festivalCount`. The admin panel (`freecomers_frontend`, `FestivalAccessControl.jsx`) shows "On for N of M festivals" on each add-on and the buttons "Switch on for every festival" / "Switch off for every festival", each with a confirmation. Changes are logged with the admin's id (`updated_by_admin_id`).
- **Verified** on a scratch copy of the dev module tables: 043 switched Communications off for 2,478 festivals and saved them, a second run changed nothing; one festival switched on with its own switch; architecture shows on / not for everyone / 1 of 7; core module and a missing flag refused; on for every festival (7) and off again; the sync's selection leaves the module out. Admin panel built (no warnings in the changed files).

## Amendment 6 (2026-12-17): replies and test emails go to the festival's email
- **Why:** the owner's first production send (KASHISH x BENGALURU 2026) had Reply-To set to the staff member who sent it, because the festival has no Help Desk Email in its settings; replies and "Send a test" should reach the festival instead.
- **The festival's email** (`festivalSender()` in `commsEmail.js`, `festivalAddress()` in `comms.controller.js`): the **Help Desk Email** in Settings › Audience › Registration Form Builder › Step 4 › Confirmation email (`venue_info.support_email`) when set, else the email of the account that owns the festival (`events.user_id` → `users.email`; for KASHISH x BENGALURU 2026 that is the festival's own account). Only when neither exists does it fall back to the sender's own email.
- Used for every email's Reply-To and as the recipient of the test email; the button is now "Send a test to the festival email" and the notice names the address.

