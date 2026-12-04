# ADR 0001: QR credentials use a UUID payload and a random 6-digit serial per festival (event)

- **Status:** Accepted
- **Date:** 2026-11-03
- **Area:** Audience addon: registration and badges, attendance, voting

## Context
Delegate badges carry a QR code. That code is used for three things:
1. Gate check-in at screenings (`POST /api/attendance/scan`).
2. Authenticating a ballot in audience voting (`/api/public/vote/:token/submit`).
3. Pre-printed sticker stock that is assigned to delegates at the desk.

When the camera can't read the QR (low light, a damaged sticker), volunteers type the code by hand. So the human-readable code is a credential too.

The current implementation has these problems:
- **Weak, racy generation.** `bulkGenerateQRs` (`backend/src/core/controllers/audience.controller.js`) makes 6-digit codes with `Math.random()`. It loads every existing `qr_data` from every festival into memory on each call and checks uniqueness only in the app. There is no unique index on `saas_qr.qr_data`, so two generation requests running at the same time can insert duplicates. The global space of 900k values is shared across all festivals.
- **Mixed formats.** Other issuance paths write UUIDs or `kashish_<hex>` strings into the same column.
- **Guessable credentials accepted.** The delegate serial `KB26-<attendee_id>` comes from an auto-increment id, so it is sequential. Even so, attendance scan and voting accept it as a credential, along with the raw `attendee_id`, and voting also accepts the last 10 digits of a phone number. Anyone who has seen one badge can enumerate the rest.
- **Unindexed lookups.** Scan and vote resolve a code with OR chains over `qr_token`, `qr_data`, `attendee_id` and `JSON_EXTRACT(custom_data,'$.serial_no')`, which forces full scans. The scan query isn't scoped to the event.
- **No effective rate limiting.** The global limit is 50k requests per 15 minutes, and the credential endpoints have no limiter of their own.

We also considered whether random codes "don't scale". They do. The collision probability of a new random code is N/space, so at 100k codes in a 900k space you get about 11% retries, which is cheap. A uniquely indexed lookup is O(log n) whether codes are random or sequential. What actually limits scale is the implementation above, plus the fact that a small shared space gets denser and easier to guess as it fills.

## Decision
Separate the **machine credential** from the **human credential**, and make both unguessable.

1. **`saas_qr.qr_data` = UUID v4** (`crypto.randomUUID()`).
   - This is what the QR image encodes.
   - It carries 122 random bits, so generation needs no collision check.
   - It gets `UNIQUE KEY uk_qr_data (qr_data)`.
2. **`saas_qr.serial_no` = random 6-digit number, unique per festival** (`crypto.randomInt(100000, 1000000)`).
   - It is printed large on the badge and typed when the camera fails.
   - It gets `UNIQUE KEY uk_event_serial (event_id, serial_no)`. See Amendment 1 for why this is scoped by `event_id`.
   - It is **random, not sequential**, because it works as a credential.
   - Generation inserts with `INSERT IGNORE` and tops up any shortfall. The database enforces uniqueness.
3. **Stock counting** uses a cosmetic print-position label ("#001", "#002", …) printed on the sticker sheet. It is never stored or accepted as a credential. Live inventory comes from the software pool stats.
4. **Accepted credentials:**
   - **Attendance:** a UUID (`qr_data`), or `serial_no` within the current festival. Lookups are explicit equality queries on indexed columns and are scoped by event.
   - **Voting:** a scanned UUID, or `serial_no` plus a second factor (the last 4 digits of the delegate's phone).
   - **No longer accepted:** `KB26-xxxx`, raw `attendee_id`, and phone `LIKE` matching. `KB26-xxxx` may stay as an internal or admin label.
5. **One issuance helper.** Every path (bulk generate, issue-qr, Kashish import, desk assignment) creates rows through a single helper. Desk assignment resolves a UUID or serial to an existing stock row. It no longer silently creates rows for unknown codes.
6. **Rate limits** on `/api/attendance/scan`, `/api/registration/qr/check/:code` and `/api/public/vote/*`.

## Alternatives considered
- **Sequential codes (100001, 100002, …).** These make physical counting easy. We rejected them because they are trivially guessable, which enables gate fraud and ballot stuffing. A one-digit typo also silently checks in a different real attendee, where a random code would fail with "not found".
- **Keep random 6-digit codes as the only credential, with fixes.** We rejected this because the global 900k space gets denser as festivals grow, and a short code would have to work as both the QR payload and the typed code.
- **8-digit or 6-digit plus check-digit codes as the only credential.** These are workable, but unnecessary once the QR carries a UUID and the serial is scoped per festival. A check digit can still be added to `serial_no` later if typos become a problem.

## Consequences
- **Positive:**
  - Generation is O(count) with no full-table load.
  - Duplicates are prevented by the database, including under concurrency.
  - Lookups use indexes.
  - Credentials can't be enumerated.
  - The QR formats are unified.
- **Migration required.**
  - Add the `serial_no` column and both unique keys, after checking for and resolving existing duplicates.
  - Backfill: existing 6-digit `qr_data` values move into `serial_no`, and `qr_data` gets a fresh UUID.
  - Stickers already printed encode the old 6-digit value. They keep working because scan falls back to the `serial_no` lookup.
  - `saas_qr` belongs to the shared Freecomers schema, so the migration must be additive and idempotent.
- **QR density.** A 36-character payload is slightly denser (QR version 3). That is fine at sticker size.
- **Inventory counting** depends on the dashboard and the printed position label rather than on code arithmetic.
- **Voting by typed serial** now asks for a second factor, which is a small extra step for delegates.

## Amendment 1: findings during implementation (2026-11-03)
The production data and the other writers of `saas_qr` changed some details of the decision above.

**What we found**
- **`qr_data` is already unique.** It has `UNIQUE KEY qr_data` in the live schema, and `saas_attendees.qr_token` has `UNIQUE uq_qr_token`. The "no unique index" risk only applied to the in-app pre-check. No new key is needed on `qr_data`.
- **Three services write to `saas_qr`:**
  - This backend.
  - The Freecomers Laravel backend, which issues badges from the delegate pass flow as UUIDs with no serial.
  - `festease_backend` (pm2 `saasbackend`, currently stopped). It wrote about 2,300 sequential legacy codes (`BISFF2026-NNNNN`, `ZDFC2026-NNNN`), which are likely already printed.
  - So `serial_no` is **nullable**, and rows from other writers stay valid.
- **`festival_id` is inconsistent.** Event 40 has rows with `festival_id` 29 and 40. The tenant key everywhere in this app is `event_id`.
- **`serial_no` already has a meaning.** The name is used for the `KB26-xxxx` delegate label in `custom_data` and in every API response.

**What changed in the decision**
1. **Uniqueness is per event.** The key is `UNIQUE KEY uk_event_serial (event_id, serial_no)`, not per `festival_id`.
2. **The API exposes the column as `badge_serial`.** The DB column stays `saas_qr.serial_no`. In API responses, `serial_no` keeps meaning the KB26 delegate label (display only).
3. **Legacy prefixed codes keep working.** They resolve by exact `qr_data` match. On public voting they count as *weak* credentials, so they need the phone second factor. Only an exact UUID match counts as *strong*.
4. **Migration 014** (`backend/migrations/014_qr_credential_serial.js`) is additive and idempotent:
   - It adds `serial_no`.
   - It moves the 55 legacy 6-digit `qr_data` values into `serial_no`, gives them new UUIDs, and moves linked `qr_token` values to the new UUIDs.
   - It adds `uk_event_serial`.
5. **One service.** All issuance and lookup goes through `backend/src/core/services/qrCredential.service.js`:
   - `createQrRows` inserts with INSERT IGNORE, reads back what landed, and retries any serial collisions.
   - `findQrRow` and `resolveAttendee` look up by credential.
   - `phoneLast4Matches` checks the second factor.
6. **Rate limits count failed attempts only** (`skipSuccessfulRequests`). Venue Wi-Fi puts many voters behind one IP, so plain per-IP limits would block real voters.
   - Public vote: 60 failures per IP per 10 min, and 8 failures per badge per 15 min.
   - Staff gate scan and badge check: 100 failures per user per 5 min.

**Follow-ups (not done here)**
- ~~**QR images are rendered by `api.qrserver.com`.**~~ **Done (2026-11-04):** QR codes are now drawn locally as inline SVG (`components/common/QrCode.jsx`, `qrcode` package). This removes the third-party leak, and also the 5–10 s (sometimes 100 s+) load delays caused by that service stalling.
- **festease and Laravel.** If `festease_backend` is ever restarted, or Laravel issuance is kept, they should create rows with a `serial_no` too. Until then, their badges can only be scanned, not typed.

## Amendment 2: Lost badges (2026-11-10)

**Context.** `saas_qr` had no state:
- Giving a delegate a new badge unlinked the old one and returned it to blank stock, where it could be handed to someone else.
- Admin "Revoke QR" deleted the badge rows.
- Volunteers had no way to deal with a lost badge, and a lost badge kept working for whoever found it.

**Decision**
1. **Three additive columns** on the shared `saas_qr` table, added in migration `017_saas_qr_lost_flag.js`:
   - `is_lost TINYINT(1) NOT NULL DEFAULT 0`
   - `lost_at DATETIME NULL`
   - `lost_by_user_id BIGINT UNSIGNED NULL`

   Other writers (Laravel, festease) insert without them and get `is_lost = 0`.
2. **Marking a badge lost** is done by `qrCredential.markBadgesLost(eventId, attendeeId, userId)`:
   - It sets the three columns on all of the delegate's active badges in the event.
   - It clears `saas_attendees.qr_token`, which closes the second credential path.
   - The row keeps its `attendee_id` (history) and its `serial_no`, so `uk_event_serial` keeps that 6-digit number reserved and it is never reissued.
3. **A lost badge is refused everywhere:**
   - `resolveAttendee` returns `{ lost: true }`, so gate check-in and public voting answer 403 with "This badge was reported lost on …".
   - `checkQRCode` returns `status: 'lost'`.
   - `assignAttendeeQR` refuses to pair it.
   - When a delegate gets a new badge, release skips lost rows, so lost badges never go back into stock.
   - "Current badge" lookups (display serial, vote `qr_id`, Kashish lookups) ignore lost rows.
4. **Desk flow: Registration › Lost Badge** (`/registration/lost-badge`, permission `registration.create`):
   - The volunteer finds the delegate by name, phone, email or badge number. Searching by a lost badge number still finds its owner.
   - They enter the **last 4 digits of the delegate's registered mobile**. The server checks them with `phoneLast4Matches` in `POST /api/registration/attendees/:id/report-lost`.
   - Wrong digits are limited to 5 per staff user per delegate per 15 minutes (`lostBadgeLimiter`).
   - A delegate with no mobile on file can only be handled by an admin.
   - After marking, Assign QR opens for that delegate.
5. **Admin "Revoke QR"** on the Audience page now marks the badge lost through the same helper, instead of deleting it. Vote and Kashish receipt links (`qr_id`) stay valid.
6. **Bulk QR stock** shows a **Lost** filter and status. Lost badges don't count as stock.

**Consequences**
- **No undo.** A lost badge that turns up again stays blocked; the delegate keeps their new badge.
- **Fixing a wrong pairing still works.** Re-pairing a badge that was not lost still frees that badge, as before.

## Amendment 3: Badge sequence numbers (2026-11-10)

**Context.** Staff wanted to see the order in which a festival's badges were generated. `qr_id` is global across all festivals, and the "#001" printed on stickers was only the position in that print job, so the same badge could print with different numbers.

**Decision**
1. **Every badge has a permanent running number within its event:** `saas_qr.sequence_no` (#1, #2, #3 … in creation order), unique per event (`uk_event_sequence`). It is display only and **not a credential**.
2. **No counter table.** The next number is the event's highest `sequence_no` + 1, read from `saas_qr` itself. Numbering runs under a per-event MySQL named lock (`GET_LOCK`), released after the commit, so parallel generation never duplicates or skips a number. A separate `qr_sequence_counters` table was tried first and removed as unnecessary (2026-11-11).
3. **All badges count:** bulk stock, digital passes and on-spot registration all go through `qrCredential.createQrRows()`, which numbers rows after they land, so serial collisions don't create gaps.
4. **Rows inserted by Laravel / festease_backend** (no number) are numbered by `assignMissingSequences()` in `qr_id` order, the next time the pool is listed or badges are generated.
5. **Numbers are never recomputed.** Losing a badge, or deleting one from the middle, leaves the other numbers as they are. The one case where a number comes back: if the highest-numbered badges are deleted from the database, the next badges take those numbers again (and an emptied festival restarts at #1). The app itself never deletes badges; it marks them lost. Migration `019_qr_sequence.js` numbered existing rows per event in `qr_id` order.
6. **Where it shows:**
   - Bulk QR: a "No." column, `#45` search, a #from–#to range filter (which **Print badges** follows), and the View QR dialog;
   - the "Show this batch" link after generating;
   - CSV export;
   - the sticker's side number;
   - an optional "Badge sequence no." field on pass templates (ADR 0005).

**Consequences**
- `saas_qr` gains one nullable column and one unique index, which is additive. Other services' inserts are unaffected.
- **Don't compute the number** from `qr_id` or `ROW_NUMBER()`, and always create badges through `createQrRows()`.

## Amendment 4: Delegate label prefix per festival (2026-11-26)
**Context**
- The delegate label (`serial_no` in API responses, e.g. `KB26-0275`) was built with KASHISH's fixed `KB26-` prefix in FestiPlus (about 10 places) and in Freecomers_backend's online registration. Every other festival's delegates showed KASHISH's prefix, BISFF's 2,033 imported delegates included (ADR 0010).

**Decision**
- The prefix is the festival's **Settings › Audience › Registration form › Delegate labels** value (`audience_settings.settings_json.delegate_label_prefix`: letters and digits, up to 12, stored upper case; `PUT /api/audience/settings` refuses anything else with 400).
- **When it's empty,** the prefix is made from the festival:
  - the initials of its name, skipping connecting words (`x`, `and`, `of`, `the` …) and numbers;
  - plus the last two digits of its year (a year in the name, else in the edition, else the start date).
  - Examples: "KASHISH x BENGALURU 2026" gives `KB26`, so its existing labels stay consistent with no data change. "Bengaluru International Short Film Festival" with edition "Edition 4 · 2026" gives `BISFF26`.
- **Where it's implemented:**
  - FestiPlus: `core/services/delegateLabel.service.js` (`prefixFor`, cached a minute and cleared when the settings are saved; `delegateLabel(prefix, id)`). `GET /api/audience/settings` returns the made-up value as `delegate_label_prefix_default` for the field's placeholder.
  - Freecomers_backend: `FilmFestivalController::delegateLabelPrefix()` applies the same rule to online registrations and the delegate pass. Checked against FestiPlus for 5 festivals: same prefixes.
  - The frontend never builds the prefix: it shows the API's `serial_no` (`delegateLabelOf()` in `utils/attendeeDisplay.js`, which falls back to `#<number>`).
- **A label already saved on a delegate** (`custom_data.serial_no`) is kept, because it's printed on their pass. A new prefix applies to delegates registered afterwards and to delegates without a saved label.
- The label stays display only and is never a credential.
