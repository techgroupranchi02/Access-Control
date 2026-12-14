# ADR 0012: Communications email (Phase 1)

- **Status:** Accepted
- **Date:** 2026-12-14
- **Area:** Communications (`comms` add-on), `/chat` page
- **Plan:** "FestiPlus Communications, Phase 1: requirements, plan and estimate" (Google Doc, owner's Drive)

## Context
- The Communications page showed "Coming soon" to every festival except the test festival, which sees demo tabs (ADR 0011 Amendment 2).
- Festivals need to email people at once: delegates, filmmakers, jury and team, and also addresses that aren't linked to the festival. Staff must be able to search those people and see who each one is.
- The owner fixed Phase 1 at 3 days (2 build, 1 test and deploy). Rich text, unsubscribe, a daily limit, sub-groups and "Retry failed" are Phase 2.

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
- No unsubscribe link yet. Bulk mail without one raises the risk of spam complaints, which Amazon SES watches; it is the first Phase 2 item.
- Speed: each email opens its own SMTP connection (about 15 a second in a local test); the default rate of 5 a second sends 1,300 emails in about 4–5 minutes.
- Check the SES account's sending quota before the first large send.
