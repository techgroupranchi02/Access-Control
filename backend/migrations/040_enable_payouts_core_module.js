/**
 * Migration 040: Payouts becomes a core module, so switch it on for existing festivals.
 *
 * The spec sync changes the module's type to core, but switching SaaS on only adds core modules to festivals
 * that are newly switched on. This adds the events_modules row for Payouts to every festival that already has
 * at least one module (same approach as 039). Runs after the sync. Idempotent: INSERT IGNORE, and it does
 * nothing if the module row is missing.
 */

const { query } = require('../src/config/database');

async function run() {
  const rows = await query("SELECT id FROM modules WHERE module_key = 'payouts' LIMIT 1");
  if (!rows.length) {
    console.warn('[Migration 040] Module "payouts" not found; run the spec sync first. Nothing changed.');
    return;
  }
  const moduleId = rows[0].id;
  const res = await query(
    `INSERT IGNORE INTO events_modules (event_id, module_id)
     SELECT DISTINCT em.event_id, ? FROM events_modules em`,
    [moduleId]
  );
  console.log(`[Migration 040] Payouts switched on for ${res.affectedRows || 0} festival(s).`);
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[Migration 040] Failed:', err.message);
    process.exit(1);
  });
