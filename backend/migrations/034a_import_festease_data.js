/**
 * Migration 034a: bring the retired festease app's data into FestiPlus before migration 035 drops its tables
 * (docs/adr/0010-festease-data-import.md).
 *
 * - Creates `venue_entries` (a delegate entering a venue, no show) and `data_seed_log.target_id`.
 * - Imports this database's festease tables (production) with festeaseImport.service.js: venues, the BISFF
 *   schedule as shows, check-ins as venue entries, people on the uploaded list who never became delegates as
 *   delegates without a badge, and the categories they use. It turns on the Audience add-on for those
 *   festivals and sets their time zone if they have none (once each).
 * - Dev never had the real festease data: it was imported once from the nightly production copy with
 *   scripts/one-off/import_festease.js. Here, with the festease tables gone, nothing happens.
 *
 * Idempotent: every item is recorded in data_seed_log. Must run before 035, which keeps the festease tables
 * unless this import has finished (its `done:<database>` marker).
 */

const { importFestease, ensureVenueEntriesTable, ensureSeedLogTargetId } = require('../src/core/services/festeaseImport.service');

async function up() {
  console.log('[Migration 034a] festease data import: starting...');
  await ensureVenueEntriesTable();
  await ensureSeedLogTargetId();
  const report = await importFestease({ log: (m) => console.log(`[Migration 034a] ${m}`) });
  if (report.skipped && typeof report.skipped === 'string') {
    console.log(`[Migration 034a] • ${report.skipped}, nothing to import`);
  } else {
    console.log(`[Migration 034a] ✓ Imported from ${report.source}: ${JSON.stringify(report.festivals)} (skipped: ${JSON.stringify(report.skipped)})`);
  }
  console.log('[Migration 034a] ✓ Completed.');
}

async function down() {
  // Imported rows are ordinary FestiPlus data (shows, venues, delegates, venue entries); remove them by hand if ever needed.
}

module.exports = { up, down };

if (require.main === module) {
  up()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
