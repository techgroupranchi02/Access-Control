/**
 * Migration 039: switch the Discount and Waiver module ("discounts", type core) on for existing festivals.
 *
 * The spec sync only provisions modules for festivals that have none yet, and switching SaaS on adds core
 * modules, so festivals that already have modules would never get a new core module. This adds the
 * events_modules row for every festival that already has at least one module. Runs after the sync (which
 * creates the module row). Idempotent: INSERT IGNORE, and it does nothing if the module row is missing.
 */

const { query } = require('../src/config/database');

async function run() {
  const rows = await query("SELECT id FROM modules WHERE module_key = 'discounts' LIMIT 1");
  if (!rows.length) {
    console.warn('[Migration 039] Module "discounts" not found; run the spec sync first. Nothing changed.');
    return;
  }
  const moduleId = rows[0].id;
  const res = await query(
    `INSERT IGNORE INTO events_modules (event_id, module_id)
     SELECT DISTINCT em.event_id, ? FROM events_modules em`,
    [moduleId]
  );
  console.log(`[Migration 039] Discount and Waiver switched on for ${res.affectedRows || 0} festival(s).`);
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[Migration 039] Failed:', err.message);
    process.exit(1);
  });
