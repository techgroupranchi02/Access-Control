# ADR 0012: Communications email (Phase 1)

- **Status:** Accepted
- **Date:** 2026-12-14
- **Area:** Communications (`comms` add-on), `/chat` page
- **Plan:** "FestiPlus Communications, Phase 1: requirements, plan and estimate" (Google Doc, owner's Drive)

## Context
- The Communications page showed "Coming soon" to every festival except the test festival, which sees demo tabs (ADR 0011 Amendment 2).
- Festivals need to email people at once: delegates, filmmakers, jury and team, and also addresses that aren't linked to the festival. Staff must be able to search those people and see who each one is.
- The owner fixed Phase 1 at 3 days (2 build, 1 test and deploy), later 4 days with 1 day of documentation. Rich text, a daily limit, sub-groups and "Retry failed" are Phase 2; unsubscribe is in Phase 1 (Amendment 1).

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
   - `COMMS_MAX_RECIPIENTS_PER_MESSAGE` (default 2,000) caps one email.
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
- Speed: each email opens its own SMTP connection (about 15 a second in a local test); the default rate of 5 a second sends 1,300 emails in about 4–5 minutes.
- Check the SES account's sending quota before the first large send.

## Amendment 1 (2026-12-14): unsubscribe in Phase 1
- **Why:** the owner moved unsubscribe into Phase 1 (estimate now 4 days: 2 build, 1 test and deploy, 1 documentation). Bulk email without it risks spam complaints, which Amazon SES watches.
- **Per festival.** An address can stop one festival's Communications emails; other festivals, delegate confirmations and team invitations aren't affected. Stored in `comms_suppressions` (event, address, source `link` / `one-click`; migration 041, unique per festival).
- **Signed link** (`commsUnsubscribe.service.js`): `base64url({e: eventId, m: email}).HMAC-SHA256`, key derived from `JWT_SECRET_KEY`; built on `FRONTEND_URL` (`/api/public/comms/unsubscribe/:token`, nginx sends `/api` to the backend). No new setting. A changed or forged token gets a 400 page.
- **Confirm first.** `GET` shows a page (address masked) and changes nothing, so mail scanners that open links don't unsubscribe anyone; `POST` unsubscribes. Mail apps get `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058) and post to the same link. `POST …/undo` ("Subscribe again") removes it, for accidental clicks; staff can't re-add someone.
- **Sending.** `POST /api/comms/messages` leaves unsubscribed people out (dry run returns `unsubscribed_count`; refused if everyone picked has unsubscribed) and stores them as `comms_recipients.status = 'skipped'`; the sender skips anyone who unsubscribes after the email was queued. Search and lookup return `unsubscribed: true`; New email shows them crossed out; Sent shows "Unsubscribed" with its own filter and `skipped_count`.
- **Verified:** 22 checks on the dev DB (signed and forged links, confirm page, page and one-click unsubscribe, per festival, subscribe again, dry run and send leave them out, late unsubscribe skipped, headers and footer link).

