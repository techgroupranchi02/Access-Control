/**
 * Import the retired festease app's data into FestiPlus (docs/adr/0010-festease-data-import.md).
 *
 * festease (festease_backend / festease-by-freecomers) ran registration and venue check-in for BISFF 2026 on
 * its own tables. This copies what FestiPlus can show into FestiPlus's model, per festival: every festease row
 * carries its own event_id, so no festival id is written anywhere.
 *   saas_venues                 -> venues (venues.service.ensureVenue)
 *   bisff_events                -> screening_blocks (shows; Audience Choice vote off)
 *   saas_checkins               -> venue_entries (a venue and a time, no show)
 *   saas_unregistered_attendees -> saas_attendees for people on the uploaded list who never became delegates
 *                                  (registration_type 'uploaded_list', no badge)
 *   saas_attendees / saas_qr    -> already FestiPlus's own tables; copied (with new ids) only when the source
 *                                  is another database (dev imports from the nightly production copy)
 *   categories in use           -> audience_categories
 * saas_volunteers is not imported: each entry keeps the name of whoever scanned it. revoked_tokens is empty.
 *
 * Festival-specific input (time zone, show types, venue name pairs) is in
 * migrations/data/festease/festease_import.json. Every item is recorded in data_seed_log (seed_key
 * 'festease_import', target_id = the row it became), so a re-run only adds what is missing. A successful run
 * writes the marker `done:<source schema>`, which migration 035 requires before it drops the festease tables.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { query } = require('../../config/database');
const { ensureSeedLog, setTimezoneIfMissing, DATA_DIR, SHOW_TYPES } = require('./scheduleSeed.service');
const { ensureVenue, listEventVenues, tidyVenueName, venueNameKey } = require('./venues.service');
const { getFilmFestivalId } = require('./festivalIds.service');
const { isValidTimeZone } = require('./showWindows.service');

const SEED_KEY = 'festease_import';
const ENTRY_SOURCE = 'festease';
const CONFIG_FILE = path.join(DATA_DIR, 'festease', 'festease_import.json');
const FESTEASE_TABLES = ['saas_venues', 'bisff_events', 'saas_checkins', 'saas_unregistered_attendees', 'saas_volunteers', 'revoked_tokens'];
const SQL_TIME = '%Y-%m-%d %H:%i:%s';
const BATCH = 400;

const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const emailKey = (e) => tidy(e).toLowerCase();
const phoneKey = (p) => { const d = String(p ?? '').replace(/\D/g, '').slice(-10); return d.length === 10 ? d : ''; };
const asJsonText = (v) => (v === null || v === undefined ? null : typeof v === 'string' ? v : JSON.stringify(v));

/** Read and check migrations/data/festease/festease_import.json. */
function readConfig() {
  const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  if (!isValidTimeZone(raw.timezone)) throw new Error(`festease_import.json: unknown timezone ${raw.timezone}`);
  if (!SHOW_TYPES.includes(raw.default_block_type)) throw new Error(`festease_import.json: unknown default_block_type ${raw.default_block_type}`);
  const rules = (raw.block_type_rules || []).map((r, i) => {
    if (!r || typeof r.pattern !== 'string' || !SHOW_TYPES.includes(r.type)) throw new Error(`festease_import.json: block_type_rules[${i}]`);
    return { re: new RegExp(r.pattern, 'i'), type: r.type };
  });
  const aliases = new Map(Object.entries(raw.venue_aliases || {}).map(([from, to]) => [venueNameKey(from), tidyVenueName(to)]));
  return { timezone: raw.timezone.trim(), defaultType: raw.default_block_type, rules, aliases };
}

async function tableExists(schema, table) {
  return (await query('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? LIMIT 1', [schema, table])).length > 0;
}

async function columnExists(table, column) {
  return (await query('SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1', [table, column])).length > 0;
}

/** venue_entries: a delegate entering a venue (no show). Our own table. */
async function ensureVenueEntriesTable() {
  await query(`
    CREATE TABLE IF NOT EXISTS venue_entries (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      event_id BIGINT UNSIGNED NOT NULL,
      venue_id BIGINT UNSIGNED NOT NULL,
      attendee_id BIGINT UNSIGNED NOT NULL,
      entered_at TIMESTAMP NOT NULL,
      delegate_category VARCHAR(255) NULL COMMENT 'category confirmed at the scan',
      recorded_by_user_id BIGINT UNSIGNED NULL,
      recorded_by_name VARCHAR(255) NULL COMMENT 'who scanned, as named when imported',
      recorded_by_role ENUM('admin', 'volunteer') NULL,
      source VARCHAR(32) NOT NULL,
      source_id BIGINT UNSIGNED NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uk_venue_entry_source (source, source_id),
      KEY idx_venue_entry_event_time (event_id, entered_at),
      KEY idx_venue_entry_event_venue (event_id, venue_id),
      KEY idx_venue_entry_attendee (attendee_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

/** data_seed_log.target_id: the row an applied item became (nullable, our own table). */
async function ensureSeedLogTargetId() {
  await ensureSeedLog();
  if (!(await columnExists('data_seed_log', 'target_id'))) {
    await query('ALTER TABLE data_seed_log ADD COLUMN target_id BIGINT UNSIGNED NULL AFTER item_key');
  }
}

/** True when an import from `source` finished in this database (migration 035 checks this). */
async function importDone(source) {
  if (!(await tableExists((await query('SELECT DATABASE() AS db'))[0].db, 'data_seed_log'))) return false;
  return (await query('SELECT 1 FROM data_seed_log WHERE seed_key = ? AND event_id = 0 AND item_key = ? LIMIT 1', [SEED_KEY, `done:${source}`])).length > 0;
}

/** A unique category code from a name, by createCategory's rule (lower case, [a-z0-9_]), tidied. */
function categoryCode(name, taken) {
  const base = name.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'category';
  let code = base.slice(0, 60);
  for (let n = 2; taken.has(code); n++) code = `${base.slice(0, 56)}_${n}`;
  taken.add(code);
  return code;
}

/**
 * Import festease data into FestiPlus.
 * @param {object} opts
 * @param {string|null} opts.sourceSchema database holding the festease tables (default: this database)
 * @param {boolean} opts.dryRun count only, write nothing
 * @param {(msg: string) => void} opts.log
 * @returns {Promise<object>} report: per-festival counts and totals
 */
async function importFestease({ sourceSchema = null, dryRun = false, log = (m) => console.log(m) } = {}) {
  const config = readConfig();
  const db = (await query('SELECT DATABASE() AS db'))[0].db;
  const source = sourceSchema || db;
  if (!/^[A-Za-z0-9_]+$/.test(source)) throw new Error(`Bad source database name: ${source}`);
  const sameDb = source === db;
  const T = (table) => `\`${source}\`.\`${table}\``;

  const present = new Set((await query(
    `SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (${FESTEASE_TABLES.map(() => '?').join(',')})`,
    [source, ...FESTEASE_TABLES]
  )).map((r) => r.t));
  if (!['saas_venues', 'bisff_events', 'saas_checkins', 'saas_unregistered_attendees'].some((t) => present.has(t))) {
    return { source, sameDb, dryRun, skipped: `no festease tables in ${source}` };
  }

  // ── Seed log (what was applied before) ────────────────────────────────────
  if (!dryRun) {
    await ensureSeedLogTargetId();
    await ensureVenueEntriesTable();
  }
  const seeded = new Map();
  if (await tableExists(db, 'data_seed_log')) {
    const withTarget = await columnExists('data_seed_log', 'target_id');
    const rows = await query(`SELECT event_id, item_key, ${withTarget ? 'target_id' : 'NULL AS target_id'} FROM data_seed_log WHERE seed_key = ?`, [SEED_KEY]);
    rows.forEach((r) => seeded.set(`${r.event_id}|${r.item_key}`, r.target_id === null ? null : Number(r.target_id)));
  }
  const seen = (ev, item) => seeded.has(`${ev}|${item}`);
  const target = (ev, item) => seeded.get(`${ev}|${item}`);
  const mark = async (ev, item, targetId = null) => {
    seeded.set(`${ev}|${item}`, targetId);
    if (!dryRun) {
      await query(
        'INSERT INTO data_seed_log (seed_key, event_id, item_key, target_id) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE target_id = VALUES(target_id)',
        [SEED_KEY, ev, item, targetId]
      );
    }
  };
  let fakeIds = 0;
  const fakeId = () => --fakeIds; // stands in for new row ids in a dry run

  // ── Source rows ───────────────────────────────────────────────────────────
  const venues = present.has('saas_venues')
    ? await query(`SELECT venue_id, event_id, venue_name FROM ${T('saas_venues')} ORDER BY venue_id`) : [];
  // bisff_events holds the schedule sheet's local times ("10:00 AM") written by Freecomers_backend's
  // import_bisff_events.py into a UTC database session, so each stored moment is the sheet time read as UTC.
  // Reading the moment in UTC (UNIX_TIMESTAMP) gives the sheet time on any server; DATE_FORMAT would add the
  // server's offset (+5:30 on an IST server). Checked against scripts/data/bisff_schedule.csv: 0 minutes apart.
  const utcParts = (unix) => {
    if (unix === null || unix === undefined) return null;
    const iso = new Date(Number(unix) * 1000).toISOString();
    return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
  };
  const shows = present.has('bisff_events')
    ? (await query(`
        SELECT id, venue_id, event_name, UNIX_TIMESTAMP(start_timestamp) AS start_unix, UNIX_TIMESTAMP(end_timestamp) AS end_unix
        FROM ${T('bisff_events')} ORDER BY id`)).map((r) => {
      const start = utcParts(r.start_unix);
      const end = utcParts(r.end_unix);
      return { id: r.id, venue_id: r.venue_id, event_name: r.event_name, d: start?.date, s: start?.time, e: end?.time };
    }) : [];
  const withPeople = (await tableExists(source, 'users')) && (await tableExists(source, 'individuals'));
  const checkins = present.has('saas_checkins')
    ? await query(`
        SELECT c.checkin_id, c.attendee_id, c.event_id, c.checkin_venue_id, c.delegate_category, c.checked_in_by_user_id, c.checked_in_by_role,
               DATE_FORMAT(COALESCE(c.check_in_at, c.created_at), '${SQL_TIME}') AS at,
               ${withPeople ? `COALESCE(
                 (SELECT NULLIF(TRIM(i.name), '') FROM ${T('individuals')} i WHERE i.user_id = c.checked_in_by_user_id LIMIT 1),
                 (SELECT u.email FROM ${T('users')} u WHERE u.id = c.checked_in_by_user_id LIMIT 1))` : 'NULL'} AS scanner_name
        FROM ${T('saas_checkins')} c ORDER BY c.checkin_id`) : [];
  const listed = present.has('saas_unregistered_attendees')
    ? await query(`
        SELECT saas_unregistered_attendee_id AS id, event_id, name, email, phone_number AS phone, delegate_category,
               DATE_FORMAT(created_at, '${SQL_TIME}') AS at
        FROM ${T('saas_unregistered_attendees')} ORDER BY saas_unregistered_attendee_id`) : [];

  // Festivals festease was used for (check-ins or an uploaded list), and the festivals this database has
  const active = new Set([...checkins, ...listed].map((r) => Number(r.event_id)));
  const allEvents = [...new Set([...venues.map((v) => Number(v.event_id)), ...active])];
  const eventInfo = new Map();
  if (allEvents.length) {
    (await query(`SELECT event_id, name, user_id FROM events WHERE event_id IN (${allEvents.map(() => '?').join(',')})`, allEvents))
      .forEach((e) => eventInfo.set(Number(e.event_id), { name: tidy(e.name).toLowerCase(), ownerId: Number(e.user_id) || 0 }));
  }

  const report = { source, target: db, sameDb, dryRun, festivals: {}, skipped: { venues: 0, shows: 0, entries: 0 } };
  const rep = (ev) => {
    if (!report.festivals[ev]) {
      report.festivals[ev] = {
        venues_created: 0, venues_merged: 0, shows: 0, delegates_copied: 0, badges_claimed: 0, badges_created: 0, badges_unlinked: 0,
        listed_added: 0, listed_matched: 0, listed_duplicates: 0, entries: 0, categories: 0, timezone_set: false, audience_enabled: false
      };
    }
    return report.festivals[ev];
  };

  // ── 1. Venues ─────────────────────────────────────────────────────────────
  // A venue stays with its festival, unless that festival had no festease activity and the venue (or its alias
  // in the data file) is a venue of a same-named festival that had: the BISFF schedule importer made 6 of the
  // schedule's venues under an unowned duplicate listing of the festival.
  const resolveVenue = (v) => {
    const own = { eventId: Number(v.event_id), name: tidyVenueName(v.venue_name) };
    if (active.has(own.eventId)) return own;
    const ownName = eventInfo.get(own.eventId)?.name;
    const wanted = venueNameKey(config.aliases.get(venueNameKey(v.venue_name)) || v.venue_name);
    for (const ev of active) {
      if (!ownName || eventInfo.get(ev)?.name !== ownName) continue;
      const match = venues.find((x) => Number(x.event_id) === ev && venueNameKey(x.venue_name) === wanted);
      if (match) return { eventId: ev, name: tidyVenueName(match.venue_name) };
    }
    return own;
  };
  const venueIndex = new Map(); // eventId -> Map(name key -> venue id)
  const festivalVenues = async (ev) => {
    if (!venueIndex.has(ev)) venueIndex.set(ev, new Map((await listEventVenues(ev)).map((x) => [venueNameKey(x.name), Number(x.id)])));
    return venueIndex.get(ev);
  };
  const venueFor = async (ev, name) => {
    const index = await festivalVenues(ev);
    const key = venueNameKey(name);
    if (index.has(key)) return index.get(key);
    const id = dryRun ? fakeId() : await ensureVenue(ev, name);
    if (id === null) throw new Error('The venues table cannot hold venues (see [Venues] warning).');
    index.set(key, id);
    rep(ev).venues_created++;
    return id;
  };
  const venueMap = new Map(); // festease venue_id -> { eventId, venueId }
  for (const v of venues) {
    const r = resolveVenue(v);
    if (!eventInfo.has(r.eventId)) { report.skipped.venues++; continue; }
    const item = `venue:${v.venue_id}`;
    let venueId = target(r.eventId, item);
    if (venueId === undefined) {
      venueId = await venueFor(r.eventId, r.name);
      await mark(r.eventId, item, venueId);
      if (r.eventId !== Number(v.event_id)) rep(r.eventId).venues_merged++;
    }
    venueMap.set(Number(v.venue_id), { eventId: r.eventId, venueId });
  }
  log(`[FesteaseImport] Venues: ${venues.length} in festease, ${venues.length - report.skipped.venues} mapped`);

  // ── 2. Shows (bisff_events) ───────────────────────────────────────────────
  const showType = (title) => (config.rules.find((r) => r.re.test(title)) || { type: config.defaultType }).type;
  for (const s of shows) {
    const vm = venueMap.get(Number(s.venue_id));
    if (!vm || !s.d || !s.s || !s.e) { report.skipped.shows++; continue; }
    const item = `show:${s.id}`;
    if (seen(vm.eventId, item)) continue;
    const title = (tidy(s.event_name) || 'Untitled show').slice(0, 255);
    let id = fakeId();
    if (!dryRun) {
      const qrToken = 'sb_' + crypto.randomBytes(8).toString('hex');
      const r = await query(
        `INSERT INTO screening_blocks (event_id, venue_id, title, block_type, voting_enabled, screening_date, start_time, end_time, qr_token, voting_status)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, 'pending')`,
        [vm.eventId, vm.venueId, title, showType(title), s.d, s.s, s.e, qrToken]
      );
      id = r.insertId;
    }
    await mark(vm.eventId, item, id);
    rep(vm.eventId).shows++;
  }
  log(`[FesteaseImport] Shows: ${shows.length} in festease`);

  // ── 3–5. Per festease festival: delegates, uploaded list, venue entries ────
  for (const ev of active) {
    if (!eventInfo.has(ev)) {
      log(`[FesteaseImport] • Festival ${ev} is not in this database; its delegates, list and entries are skipped`);
      report.skipped.entries += checkins.filter((c) => Number(c.event_id) === ev).length;
      continue;
    }
    const r = rep(ev);
    const filmFestivalId = await getFilmFestivalId(ev);
    const ownerId = eventInfo.get(ev).ownerId;
    const attendeeMap = new Map(); // festease attendee_id -> FestiPlus attendee_id
    const known = new Map(); // 'e:<email>' / 'p:<last 10 digits>' -> attendee id (not cancelled)
    const remember = (a, id) => {
      if (a.status === 'cancelled') return;
      const e = emailKey(a.email);
      const p = phoneKey(a.phone);
      if (e && !known.has(`e:${e}`)) known.set(`e:${e}`, id);
      if (p && !known.has(`p:${p}`)) known.set(`p:${p}`, id);
    };

    // 3. Delegates: the same rows when festease shared this database; otherwise copied with new ids
    const current = await query('SELECT attendee_id, email, phone, status FROM saas_attendees WHERE event_id = ?', [ev]);
    current.forEach((a) => remember(a, Number(a.attendee_id)));
    if (sameDb) {
      current.forEach((a) => attendeeMap.set(Number(a.attendee_id), Number(a.attendee_id)));
    } else {
      const delegates = await query(`
        SELECT attendee_id, festival_id, name, email, phone, delegate_category, registration_type, registered_by_user_id, registered_by_role,
               status, qr_token, custom_data, DATE_FORMAT(registered_at, '${SQL_TIME}') AS registered_at, DATE_FORMAT(created_at, '${SQL_TIME}') AS created_at
        FROM ${T('saas_attendees')} WHERE event_id = ? ORDER BY attendee_id`, [ev]);
      const tokens = delegates.map((a) => a.qr_token).filter(Boolean);
      const takenTokens = new Set();
      for (let i = 0; i < tokens.length; i += BATCH) {
        const part = tokens.slice(i, i + BATCH);
        (await query(`SELECT qr_token FROM saas_attendees WHERE qr_token IN (${part.map(() => '?').join(',')})`, part)).forEach((x) => takenTokens.add(x.qr_token));
      }
      for (const a of delegates) {
        const item = `attendee:${a.attendee_id}`;
        let id = target(ev, item);
        if (id === undefined) {
          if (dryRun) {
            id = fakeId();
          } else {
            const token = a.qr_token && !takenTokens.has(a.qr_token) ? a.qr_token : null;
            const res = await query(`
              INSERT INTO saas_attendees (event_id, festival_id, name, email, phone, delegate_category, registration_type, registered_by_user_id,
                                          registered_by_role, status, qr_token, custom_data, registered_at, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [ev, filmFestivalId ?? a.festival_id ?? 0, a.name ?? '', a.email, a.phone, a.delegate_category, a.registration_type,
              a.registered_by_user_id ?? ownerId, a.registered_by_role || 'admin', a.status, token, asJsonText(a.custom_data),
              a.registered_at, a.created_at]);
            id = res.insertId;
          }
          await mark(ev, item, id);
          r.delegates_copied++;
        }
        attendeeMap.set(Number(a.attendee_id), id);
        remember(a, id);
      }

      // Their badges: claim the same code when it is unused here (no festival, this festival, or a festival this
      // database doesn't have), else add it; a code assigned to someone else stays unlinked
      const badges = await query(
        `SELECT qr_id, qr_data, attendee_id, DATE_FORMAT(created_at, '${SQL_TIME}') AS created_at FROM ${T('saas_qr')} WHERE event_id = ? AND attendee_id IS NOT NULL ORDER BY qr_id`,
        [ev]
      );
      const festivalExists = new Map();
      const exists = async (id) => {
        if (!festivalExists.has(id)) festivalExists.set(id, (await query('SELECT 1 FROM events WHERE event_id = ? LIMIT 1', [id])).length > 0);
        return festivalExists.get(id);
      };
      for (const b of badges) {
        const item = `badge:${b.qr_id}`;
        const attendeeId = attendeeMap.get(Number(b.attendee_id));
        if (seen(ev, item) || !attendeeId || !b.qr_data) continue;
        const found = (await query('SELECT qr_id, event_id, attendee_id FROM saas_qr WHERE qr_data = ? LIMIT 1', [b.qr_data]))[0];
        let qrId = null;
        const unused = found && found.attendee_id === null
          && (found.event_id === null || Number(found.event_id) === ev || !(await exists(Number(found.event_id))));
        if (unused) {
          qrId = Number(found.qr_id);
          if (!dryRun) {
            // sequence_no is per festival: keep it only when the badge already belonged to this festival
            await query(
              'UPDATE saas_qr SET sequence_no = IF(event_id <=> ?, sequence_no, NULL), attendee_id = ?, event_id = ?, festival_id = ? WHERE qr_id = ? AND attendee_id IS NULL',
              [ev, attendeeId, ev, filmFestivalId, qrId]
            );
          }
          r.badges_claimed++;
        } else if (found && Number(found.attendee_id) === attendeeId) {
          qrId = Number(found.qr_id);
        } else if (found) {
          r.badges_unlinked++;
        } else {
          if (dryRun) {
            qrId = fakeId();
          } else {
            const res = await query(
              'INSERT INTO saas_qr (qr_data, event_id, festival_id, attendee_id, created_at) VALUES (?, ?, ?, ?, ?)',
              [b.qr_data, ev, filmFestivalId, attendeeId, b.created_at]
            );
            qrId = res.insertId;
          }
          r.badges_created++;
        }
        if (qrId && !dryRun) await query('UPDATE saas_attendees SET qr_id = ? WHERE attendee_id = ?', [qrId, attendeeId]);
        await mark(ev, item, qrId);
      }
    }

    // 4. Uploaded list: people who match no delegate (email, or the last 10 phone digits) become delegates without a badge
    const addedNow = new Set();
    const addedCategories = new Set();
    for (const row of listed.filter((x) => Number(x.event_id) === ev)) {
      const item = `listed:${row.id}`;
      if (seen(ev, item)) continue;
      const e = emailKey(row.email);
      const p = phoneKey(row.phone);
      let hit;
      if (e && known.has(`e:${e}`)) hit = known.get(`e:${e}`);
      else if (p && known.has(`p:${p}`)) hit = known.get(`p:${p}`);
      if (hit !== undefined) {
        if (addedNow.has(hit)) r.listed_duplicates++; else r.listed_matched++;
        await mark(ev, item, hit);
        continue;
      }
      if (tidy(row.delegate_category)) addedCategories.add(tidy(row.delegate_category));
      let id = fakeId();
      if (!dryRun) {
        const res = await query(`
          INSERT INTO saas_attendees (event_id, festival_id, name, email, phone, delegate_category, registration_type, registered_by_user_id,
                                      registered_by_role, status, qr_token, custom_data, registered_at)
          VALUES (?, ?, ?, ?, ?, ?, 'uploaded_list', ?, 'admin', 'registered', NULL, NULL, ?)`,
        [ev, filmFestivalId ?? 0, tidy(row.name), tidy(row.email) || null, tidy(row.phone) || null, tidy(row.delegate_category) || null, ownerId, row.at]);
        id = res.insertId;
      }
      addedNow.add(id);
      remember({ email: row.email, phone: row.phone, status: 'registered' }, id);
      await mark(ev, item, id);
      r.listed_added++;
    }

    // 5. Venue entries (one per festease check-in)
    let existing = new Set();
    if (await tableExists(db, 'venue_entries')) {
      existing = new Set((await query('SELECT source_id FROM venue_entries WHERE source = ? AND event_id = ?', [ENTRY_SOURCE, ev])).map((x) => Number(x.source_id)));
    }
    const rows = [];
    for (const c of checkins.filter((x) => Number(x.event_id) === ev)) {
      if (existing.has(Number(c.checkin_id))) continue;
      const attendeeId = attendeeMap.get(Number(c.attendee_id));
      if (!attendeeId) { report.skipped.entries++; continue; }
      let vm = venueMap.get(Number(c.checkin_venue_id));
      if (!vm || vm.eventId !== ev) {
        // festease could leave check-ins on a deleted or list-position venue id: keep them under "Venue #id"
        const item = `venue:${c.checkin_venue_id ?? 'none'}`;
        let venueId = target(ev, item);
        if (venueId === undefined) {
          venueId = await venueFor(ev, c.checkin_venue_id ? `Venue #${c.checkin_venue_id}` : 'Unspecified venue');
          await mark(ev, item, venueId);
        }
        vm = { eventId: ev, venueId };
        venueMap.set(Number(c.checkin_venue_id), vm);
      }
      const role = ['admin', 'volunteer'].includes(c.checked_in_by_role) ? c.checked_in_by_role : null;
      rows.push([ev, vm.venueId, attendeeId, c.at, tidy(c.delegate_category) || null, c.checked_in_by_user_id || null,
        c.scanner_name ? String(c.scanner_name).slice(0, 255) : null, role, ENTRY_SOURCE, c.checkin_id]);
    }
    if (dryRun) {
      r.entries += rows.length;
    } else {
      for (let i = 0; i < rows.length; i += BATCH) {
        const part = rows.slice(i, i + BATCH);
        const res = await query(
          `INSERT IGNORE INTO venue_entries (event_id, venue_id, attendee_id, entered_at, delegate_category, recorded_by_user_id, recorded_by_name, recorded_by_role, source, source_id)
           VALUES ${part.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
          part.flat()
        );
        r.entries += res.affectedRows;
      }
    }

    // 6. Categories used by the festival's delegates and entries
    // (a dry run reads the delegates as they would be: the source's when they would be copied, plus the list rows it would add)
    const used = new Set();
    const delegateTable = dryRun && !sameDb ? T('saas_attendees') : 'saas_attendees';
    (await query(`SELECT DISTINCT delegate_category AS c FROM ${delegateTable} WHERE event_id = ? AND delegate_category IS NOT NULL`, [ev])).forEach((x) => used.add(tidy(x.c)));
    if (dryRun) addedCategories.forEach((c) => used.add(c));
    checkins.filter((x) => Number(x.event_id) === ev && x.delegate_category).forEach((x) => used.add(tidy(x.delegate_category)));
    used.delete('');
    const cats = await query('SELECT name, code FROM audience_categories WHERE event_id = ?', [ev]);
    const haveName = new Set(cats.map((c) => tidy(c.name).toLowerCase()));
    const haveCode = new Set(cats.map((c) => String(c.code).toLowerCase()));
    for (const name of [...used].sort((a, b) => a.localeCompare(b))) {
      if (haveName.has(name.toLowerCase()) || haveCode.has(name.toLowerCase())) continue;
      const code = categoryCode(name, haveCode);
      if (!dryRun) {
        await query('INSERT INTO audience_categories (event_id, name, code, badge_ribbon_text) VALUES (?, ?, ?, ?)', [ev, name.slice(0, 100), code, name.toUpperCase().slice(0, 100)]);
      }
      haveName.add(name.toLowerCase());
      r.categories++;
    }

    // 7. The festival's time zone (once, only if it has none) and the Audience add-on (once), so the pages show
    if (!seen(ev, 'setting:timezone')) {
      if (dryRun) {
        const row = (await query("SELECT JSON_UNQUOTE(JSON_EXTRACT(settings_json, '$.timezone')) AS tz FROM audience_settings WHERE event_id = ? LIMIT 1", [ev]))[0];
        r.timezone_set = !(row && row.tz && row.tz !== 'null');
      } else {
        r.timezone_set = await setTimezoneIfMissing(ev, config.timezone);
      }
      await mark(ev, 'setting:timezone');
    }
    if (!seen(ev, 'setting:audience_addon')) {
      const mod = (await query("SELECT id FROM modules WHERE module_key = 'audience' LIMIT 1"))[0];
      if (mod) {
        if (dryRun) {
          r.audience_enabled = (await query('SELECT 1 FROM events_modules WHERE event_id = ? AND module_id = ? LIMIT 1', [ev, mod.id])).length === 0;
        } else {
          r.audience_enabled = (await query('INSERT IGNORE INTO events_modules (event_id, module_id) VALUES (?, ?)', [ev, mod.id])).affectedRows > 0;
        }
        await mark(ev, 'setting:audience_addon');
      }
    }
    log(`[FesteaseImport] Festival ${ev}: ${JSON.stringify(r)}`);
  }

  await mark(0, `done:${source}`);
  return report;
}

module.exports = { importFestease, importDone, ensureVenueEntriesTable, ensureSeedLogTargetId, FESTEASE_TABLES, SEED_KEY, ENTRY_SOURCE };
