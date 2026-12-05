# ADR 0011: Demo data for the test festival: Submissions films and the Dashboard

- **Status:** Accepted (temporary: remove after the demo)
- **Date:** 2026-11-30
- **Area:** Submissions, Reviews, Flags (frontend API client); festival config
- **Relation:** the same idea as the other demo pages (`frontend/src/core/data/demo*.js`), but for a server-driven module.

## Context
- FestiPlus is being demoed with the test festival "[TESTING ONLY - DO NOT SUBMIT OR PAY] Freecomers International Indie Film Festival 2026(TEST)" (event 14692). Its Submissions module is empty: no submissions, jury, reviews or award categories on dev.
- The module is large and entirely server-driven: the page, the film drawer, four stage boards (Nominations, Jury & Voting, Finalist, Winner) and the activity log make about 40 different API calls by film id. Hardcoding data into each component would be fragile and would touch about 11,600 lines.
- The demo films must show **only** for that festival. Real festivals and the database must not be affected.

## Decision
1. **A demo layer at the API client.** For a demo festival, the Submissions, Reviews and Flags calls are answered by an axios adapter from an in-memory store that copies the real response shapes. Every existing screen works unchanged.
   - `frontend/src/core/demo/submissions/`: `data.js` (seed: 42 films, 5 jurors, 5 awards, 4 flags), `store.js` (session state, builders, mutations), `handlers.js` (route table: method + path → handler returning `{status, data}`), `index.js` (`setDemoSubmissions`, `isDemoSubmissions`, `isDemoRequest`, `demoAdapter`, `downloadDemoCsv`).
   - `services/api.js`: the request interceptor sets `config.adapter = demoAdapter` when the request's `X-Event-Id` is a demo festival **and** the route table knows the path. Everything else goes to the backend.
2. **Turned on by the backend, per festival.** `DEMO_SUBMISSIONS_EVENT_IDS` (comma-separated event ids, `backend/src/config/environment.js`) makes `GET /api/events/:id/config` return `demo: { submissions: true }`. `FestivalContext.selectFestival` passes it to `setDemoSubmissions` before features load. Dev sets `14692`; production never sets it.
3. **Stages are the festival's real ones.** On first use, the store reads the real `GET /api/settings/review-states` (read only) for stage ids, names, order, types, scales, cut-offs and criteria, so the stepper and boards match Settings › Review Stages. If the read fails, built-in copies of the same six stages are used.
4. **Writes never reach the database.** Advancing, rejecting, flagging, nominating, assigning jurors, scorecards and winners change only the session state, and each adds an activity-log entry. A reload starts again.
5. **CSV exports.** The films export opens a server URL (`window.open`), so `SubmissionPage.jsx` builds it in the browser for a demo festival; the activity-log export is answered by the adapter as a Blob.
6. **Shown on the scales the screens print.** The films list and the finalist and winner boards print "/ 5", so the demo sends those ratings on a 5-point scale; the Jury & Voting board keeps each stage's own scale.

## Amendment 1 (2026-11-30): Dashboard overview
- The Dashboard is a "Coming soon" placeholder. For the festivals in `DEMO_DASHBOARD_EVENT_IDS` (dev: 14692), `getConfig` returns `demo.dashboard`; `FestivalContext` exposes the config's `demo` flags, and `DashboardPage.jsx` then shows `components/dashboard/DemoDashboard.jsx`. Every other festival keeps "Coming soon".
- **Nothing is stored for it.** `core/data/demoDashboard.js` › `computeDashboard(now)` derives everything from the other demo pages' session stores (Schedule, Tasks Board, Guests, Sponsors, Communications): today's headline numbers, "Needs attention" (guest arrives after their show, overlaps, over capacity, overdue or unassigned tasks, missing pickups, unconfirmed guests, overdue sponsor deliverables), today's programme with Now/Done, arrivals, tasks due next, sponsorship and deliverables, today's communications. It recomputes every minute. The Submissions pipeline is read from `GET /api/submissions`, which the Submissions demo layer answers for the same festival.
- **Removal:** clear `DEMO_DASHBOARD_EVENT_IDS`, reload the backend; later delete `DemoDashboard.jsx`, `demoDashboard.js`, the `.fc-dash-*` CSS block, the branch in `DashboardPage.jsx` and `demo.dashboard`.

## Amendment 2 (2026-12-04): demo pages only for demo festivals
- **Why:** Schedule, Tasks Board, Sponsors, Guests & Hospitality, Communications, Discovery and Analytics run on demo data for presentations (`core/data/demo*.js`), not on the festival's records, and they showed for every festival. On production those modules are switched on for all festivals (13,810 on 4 Dec 2026), so real festivals would have seen a fictional team, schedule, sponsors and guests.
- **Decision:** they show only for the festivals in `DEMO_PAGES_EVENT_IDS` (dev: 14692; never set in production). `getConfig` returns `demo.pages`; `components/common/DemoPagesGate.jsx` wraps the seven routes in `App.jsx` and shows a "Coming soon" page (`.fc-coming-soon`) to every other festival, like the Dashboard. While the festival's config loads it shows nothing, so a demo festival doesn't flash "Coming soon".
- **Landing page:** `getPrimaryAccessibleRoute(..., { demoPages })` never sends a non-demo festival to `/schedule`, `/guests` or `/chat`.
- **Removal:** when a page is built on real data, take its route out of `DemoPagesGate`; when none is left, delete the gate, `demo.pages` and `demoPagesEventIds`.

## Amendment 3 (2026-12-05): demo data on production for the test festival
- At the product owner's request, production sets `DEMO_SUBMISSIONS_EVENT_IDS`, `DEMO_DASHBOARD_EVENT_IDS` and `DEMO_PAGES_EVENT_IDS` to 14692, the "[TESTING ONLY - DO NOT SUBMIT OR PAY]" festival (same event id on dev and production), so it can be shown to people there. This replaces "never set in production" above for that festival only.
- Never list a real festival: its staff would see fictional films, schedule, sponsors and guests instead of their own. The demo still never writes to the database.

## Consequences
- **Not demo:** `GET /settings/review-states` and `/settings/review-rounds` stay real. A call the route table doesn't know goes to the real backend (for a demo festival it then sees the real, empty data).
- **Settings › Review Stages** shows the real film counts (0) for the demo festival.
- **The demo and the real backend can drift.** If a submissions endpoint changes its response shape, update `handlers.js` too, or the demo screens may break for the demo festival only.
- **Removal:** clear `DEMO_SUBMISSIONS_EVENT_IDS` and reload the backend; the demo switches off at once. Later delete `frontend/src/core/demo/submissions/`, the interceptor branch in `api.js`, the call in `FestivalContext.jsx`, the CSV branch in `SubmissionPage.jsx`, `demoSubmissionsEventIds` and the `demo` field in `festival.controller.getConfig`.
