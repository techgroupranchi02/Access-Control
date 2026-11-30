#!/usr/bin/env node
/**
 * One-off: import the retired festease app's data into FestiPlus from another database
 * (docs/adr/0010-festease-data-import.md, festeaseImport.service.js).
 *
 * Production imports its own festease tables in place (migration 034a). Dev never had the real festease data,
 * so it imports from the nightly production copy on the dev server:
 *   node scripts/one-off/import_festease.js --source mirror_fc_db --dry-run   # counts only
 *   node scripts/one-off/import_festease.js --source mirror_fc_db
 * Without --source it reads this database's own festease tables. Safe to re-run: imported items are skipped.
 */

const { importFestease } = require('../../src/core/services/festeaseImport.service');

const args = process.argv.slice(2);
const valueOf = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null;
};

(async () => {
  const report = await importFestease({ sourceSchema: valueOf('--source'), dryRun: args.includes('--dry-run') });
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
})().catch((err) => {
  console.error('[FesteaseImport] failed:', err);
  process.exit(1);
});
