/**
 * Migration 035: drop the unused early-schema tables (API review D1).
 *
 * attendances, email_templates, features, festival_features, festivals, payout_milestones,
 * permission_group_items and permission_groups come from the first schema (archived migrations 001–004,
 * migration 006 and the pre-merge seeder). Checked on 24 Nov 2026: nothing reads or writes them in
 * Access-Control, the Freecomers Laravel app (Freecomers_backend, TheFreecomers_backend) or festease_backend,
 * which all use this database (Laravel's `festivals` relation is film_festivals, its attendance model is
 * saas_attendances). No view, trigger or routine uses them, and no other table has a foreign key to them.
 *
 * Added 25 Nov 2026: pipeline_states (migration 006). current_stage was never written; voting_open was only
 * written by POST /api/reviews/toggle-voting, which no screen called, and GET /api/reviews/pipeline returned it
 * as pipelineState, which the dashboard never read. The route, the handler and the read were removed with it.
 *
 * Added 25 Nov 2026: the tables of the retired festease app (festease_backend / festease-by-freecomers are no
 * longer run on dev or production; Access-Control replaces them, per the product owner). No running app uses them:
 *   saas_checkins (festease gate check-in), saas_unregistered_attendees (festease bulk import),
 *   revoked_tokens (festease logout blacklist), saas_volunteers and saas_venues (created by Laravel for festease;
 *   Laravel's SaasVolunteer / SaasVenue / SaasAttendance models and its commented-out venue code were removed in
 *   Freecomers_backend at the same time), and bisff_events (a one-off BISFF schedule import from 20 Aug 2026 whose
 *   BisffEvent model was never called; it has a foreign key to saas_venues, so it goes first).
 * Laravel's old create migrations for them stay as history: they are already recorded as run, so
 * `php artisan migrate` does not recreate the tables.
 *
 * Added 26 Nov 2026, after checking all 180 tables against Access-Control, Freecomers_backend and
 * TheFreecomers_backend (the apps on this database) and against the nightly production copy:
 *   volunteers (dev only, empty, no code), chat_notifications and event_registration_custom_fields (empty here
 *   and on production; only unused Laravel model files, now deleted), saas_attendances (production only, empty;
 *   its model was deleted with the festease models; it points at saas_venues / saas_volunteers, so it goes before
 *   them), locations (production only, empty, no code), scopes (production only, 4 rows: an early FestiPlus
 *   lookup; scopes are defined in scoping.service.js) and mirror_users (dev only, empty; filled only by a manual
 *   Laravel command, now deleted). Their Laravel create migrations are recorded as run on dev and production.
 *
 * Added 26 Nov 2026: session_time. Only the presence script writes it (/opt/freecomers/scripts/online_offline.py
 * on production, online_offline_track.py as online-monitor.service on dev), one row per WebSocket reconnect, and
 * nothing reads it. The rewritten script (Freecomers_backend scripts/online_offline/) no longer writes it. While a
 * row started or ended in the last 24 hours the old script is still running, so the table is kept (dropping it
 * would make the old script's passes fail and lose users.is_online updates).
 * Their data is first imported into FestiPlus by migration 034a (docs/adr/0010-festease-data-import.md); the
 * festease tables are kept, with a warning, while they hold rows and that import hasn't finished.
 *
 * Before dropping, every table is written (definition and rows) to
 * backend/logs/db-backups/035_unused_tables_<timestamp>.json (logs/ survives deploys: the Jenkins rsync
 * excludes it). Nothing is dropped if the backup can't be written. A table that another table now points to
 * is skipped with a warning. Idempotent: tables already gone are skipped.
 */

const fs = require('fs');
const path = require('path');
const { query } = require('../src/config/database');
const { importDone, FESTEASE_TABLES } = require('../src/core/services/festeaseImport.service');

// Children first (festival_features -> festivals/features, permission_group_items -> permission_groups)
const TABLES = [
  'festival_features',
  'permission_group_items',
  'attendances',
  'email_templates',
  'features',
  'festivals',
  'payout_milestones',
  'permission_groups',
  'pipeline_states',
  // unused (26 Nov 2026 check); saas_attendances before the festease venue/volunteer tables it points at
  'volunteers',
  'chat_notifications',
  'event_registration_custom_fields',
  'saas_attendances',
  'locations',
  'scopes',
  'mirror_users',
  'session_time', // kept while it is still being written (see the guard in up())
  // retired festease app (children first: saas_checkins -> saas_attendees is kept; bisff_events -> saas_venues)
  'saas_checkins',
  'saas_unregistered_attendees',
  'revoked_tokens',
  'bisff_events',
  'saas_volunteers',
  'saas_venues'
];

async function existing() {
  const rows = await query(
    `SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (${TABLES.map(() => '?').join(',')})`,
    TABLES
  );
  const found = new Set(rows.map((r) => r.t));
  return TABLES.filter((t) => found.has(t));
}

/** Tables outside this list that have a foreign key to `table`. */
async function outsideReferences(table) {
  const rows = await query(
    `SELECT DISTINCT TABLE_NAME AS t FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = ? AND TABLE_NAME NOT IN (${TABLES.map(() => '?').join(',')})`,
    [table, ...TABLES]
  );
  return rows.map((r) => r.t);
}

async function up() {
  console.log('[Migration 035] Drop unused tables: starting...');
  let tables = await existing();

  // festease tables go only after migration 034a has imported them into FestiPlus (or when they are empty)
  const festease = tables.filter((t) => FESTEASE_TABLES.includes(t));
  if (festease.length) {
    const db = (await query('SELECT DATABASE() AS db'))[0].db;
    let rows = 0;
    for (const t of festease) rows += Number((await query(`SELECT COUNT(*) AS n FROM \`${t}\``))[0].n);
    if (rows > 0 && !(await importDone(db))) {
      console.warn(`[Migration 035] ⚠ Kept ${festease.join(', ')}: migration 034a has not finished importing their ${rows} row(s)`);
      tables = tables.filter((t) => !FESTEASE_TABLES.includes(t));
      if (!tables.length) {
        console.log('[Migration 035] • Nothing else to drop');
        return;
      }
    }
  }
  // session_time goes only once the old presence script has stopped writing it (no activity for 24 hours)
  if (tables.includes('session_time')) {
    const [{ recent }] = await query(
      'SELECT COUNT(*) AS recent FROM session_time WHERE session_start >= NOW() - INTERVAL 24 HOUR OR session_end >= NOW() - INTERVAL 24 HOUR'
    );
    if (Number(recent) > 0) {
      console.warn(`[Migration 035] ⚠ Kept session_time: ${recent} row(s) written in the last 24 hours, so the old presence script is still running (replace it with Freecomers_backend scripts/online_offline/)`);
      tables = tables.filter((t) => t !== 'session_time');
      if (!tables.length) {
        console.log('[Migration 035] • Nothing else to drop');
        return;
      }
    }
  }
  if (!tables.length) {
    console.log('[Migration 035] • None of the unused tables exist, nothing to do');
    return;
  }

  // 1. Back up everything first
  const backup = { migration: '035_drop_unused_tables', taken_at: new Date().toISOString(), tables: {} };
  for (const t of tables) {
    const [create] = await query(`SHOW CREATE TABLE \`${t}\``);
    const rows = await query(`SELECT * FROM \`${t}\``);
    backup.tables[t] = { create: create['Create Table'], rows };
  }
  const dir = path.resolve(__dirname, '../logs/db-backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `035_unused_tables_${backup.taken_at.replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify(backup, null, 2));
  const written = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (Object.keys(written.tables).length !== tables.length) throw new Error('Backup check failed; nothing dropped.');
  console.log(`[Migration 035] ✓ Backed up ${tables.length} table(s) to ${file}`);

  // 2. Drop, children first; skip anything something else now depends on
  for (const t of tables) {
    const refs = await outsideReferences(t);
    if (refs.length) {
      console.warn(`[Migration 035] ⚠ ${t} is referenced by ${refs.join(', ')}; not dropped`);
      continue;
    }
    await query(`DROP TABLE IF EXISTS \`${t}\``);
    console.log(`[Migration 035] ✓ Dropped ${t} (${backup.tables[t].rows.length} row(s) backed up)`);
  }
  console.log('[Migration 035] ✓ Completed.');
}

async function down() {
  // Restore from the backup file by hand if ever needed: each entry has the CREATE TABLE and its rows.
}

module.exports = { up, down, TABLES };

if (require.main === module) {
  up()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
