# ADR 0010: Import the retired festease app's data

- **Status:** Accepted
- **Date:** 2026-11-26
- **Area:** Audience (registration, attendance), data migration
- **Relation:** runs before migration 035, which drops the festease tables (API review D1); delegates and badges follow [ADR 0001](0001-qr-credential-uuid-and-festival-serial.md); show times follow [ADR 0004](0004-kashish-external-leaderboard.md) Amendment 8.

## Context
- **festease** (`festease_backend`, `festease-by-freecomers`) ran registration and gate check-in for the Bengaluru International Short Film Festival 2026 (BISFF, event 1156). It is retired on dev and production, and FestiPlus replaces it.
- Migration 035 drops the tables only festease used. BISFF's data must not be lost with them.
- **On production** (seen in `mirror_fc_db`, the nightly production copy on the dev server):

| Data | Amount |
|---|---|
| Venues | 12 |
| Schedule (`bisff_events`) | 105 shows, 14–16 Aug |
| Gate check-ins | 2,460 by 1,096 people |
| Delegates and badges | 1,443 delegates, 3,893 badges (already in the shared `saas_attendees` / `saas_qr` tables) |
| Uploaded pre-registration list | 2,250 rows |
| Volunteers | 50 |

- **festease check-ins are venue entries.** A volunteer picked a venue and scanned the badge; there is no show. Only about 1 in 5 falls inside a scheduled show at that venue, and 715 were at venues with no shows. FestiPlus attendance (`screening_checkins`) requires a show for every scan.
- **The schedule has a time quirk.** Freecomers_backend's `import_bisff_events.py` wrote the sheet's local times ("10:00 AM") into a UTC database session. So each stored moment is the sheet time read as UTC, and an IST server shows it 5½ hours late.
- **The schedule's venues are split.** The schedule importer matched venues by name across all festivals. It created 6 of the schedule's venues under event 1510, an unowned duplicate listing of BISFF, with different names (e.g. "RV University" for BISFF's "RVU").
- **Dev never had the real data.** Its festease rows belonged to a test festival that no longer exists.

## Decision
1. **Import, then drop.**
   - Migration `034a_import_festease_data.js` runs `festeaseImport.service.js` against the database's own festease tables, before 035 drops them.
   - 035 keeps the festease tables, with a warning, while they hold rows and the import's marker (`data_seed_log`: `festease_import`, `done:<database>`) is missing. So a failed import never loses data.
2. **Mapping**, per festival (every festease row carries its own `event_id`; no festival id is written in code):

| festease | FestiPlus |
|---|---|
| `saas_venues` | `venues`, via `venues.service.ensureVenue()`, which writes whichever table shape the database has |
| `bisff_events` | shows in `screening_blocks`. Audience Choice vote is off. Times are read in UTC to recover the sheet's wall-clock time. The type comes from title rules (ceremony → gala; masterclass, talk, panel or workshop → panel; else short_block) |
| `saas_checkins` | a new table, **`venue_entries`**: event, venue, delegate, time, the category confirmed at the scan, and who scanned (user id plus the name at import time) |
| `saas_attendees` / `saas_qr` | already FestiPlus's tables, so nothing is copied on production |
| `saas_unregistered_attendees` | people who match no delegate (email, or the last 10 phone digits) become delegates with `registration_type 'uploaded_list'` ("Pre-registration list") and no badge |
| categories used | `audience_categories` rows with the exact names; codes are derived from the names |
| `saas_volunteers` | not imported. Volunteers don't get festival access; their names stay on the entries they scanned |

3. **Festival setup:** each festival that receives delegates or entries gets the data file's time zone (only if it has none) and the Audience add-on, once each.
4. **Venue merge:** a venue of a festival with no festease activity is merged into a same-named festival's venue when its name (or its alias in the data file) matches. This is how event 1510's 6 venues join BISFF.
5. **The data file** `migrations/data/festease/festease_import.json` holds the festival-specific input: time zone, show-type rules and venue name pairs. It sits in a subfolder so the schedule seeder doesn't read it.
6. **Dev** imports once from the production copy: `node scripts/one-off/import_festease.js --source mirror_fc_db`.
   - Delegates and their badges are copied with new ids.
   - A badge code already on dev is claimed when unused: no festival, BISFF, or a festival dev doesn't have. A code that belongs to someone else stays unlinked.
7. **Re-runs:** every item is recorded in `data_seed_log` (`target_id` = the row it became), so a re-run adds only what's missing.

## Venue entries in the UI
- **Where:** the Attendance page shows **Venue entries** only when the festival has some (`components/attendance/VenueEntries.jsx`).
- **Summary:** totals (scans, people, venues, days) and scans and people by venue, day and category, plus scans by hour.
- **List:** filter by venue or day, search, and a list of delegate, category, venue, date and time, and scanner. Phone numbers and emails appear only in the CSV export.
- **API:**
  - `GET /api/attendance/venue-entries` (`attendance:view`; paged; summary for the whole festival);
  - `GET /api/attendance/venue-entries/export` (`attendance:export`; CSV in festival time).

## Consequences
- BISFF in FestiPlus on dev: 12 venues, 105 shows (IST, matching the sheet), 2,033 delegates (1,443 + 590), 2,460 venue entries, 15 categories, Audience on. Production gets the same on the deploy that runs 034a.
- BISFF's printed badges carry encrypted festease tokens, so FestiPlus can't scan them. The festival is over, so nothing needs to.
- `venue_entries` can hold FestiPlus's own venue check-ins later; today only the import writes it.
- While testing, the delegate list took 7.4 s for 2,033 delegates. Its newest-badge lookups now use `MAX(qr_id)` instead of `ORDER BY qr_id DESC LIMIT 1`: 0.26 s, same results.
