/**
 * Master Migration Runner for Access-Control
 * Runs every migration in order, then the platform spec sync. A failed migration does not stop the
 * later ones (all are idempotent); failures are listed at the end and the exit code is 1.
 * 
 * Usage: node migrations/run_all_migrations.js
 */

const { execFileSync } = require('child_process');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const MIGRATION_SCRIPTS = [
  path.resolve(__dirname, '005_implement_new_schema_no_scope.js'),
  path.resolve(__dirname, '006_freecomers_all_modules_schema.js'),
  path.resolve(__dirname, '007_settings_and_criteria_schema.js'),
  path.resolve(__dirname, '008_audience_addon_module_schema.js'),
  path.resolve(__dirname, '009_implement_scope_key_scoping.js'),
  path.resolve(__dirname, '010_sequential_6_stages_review_workflow.js'),
  path.resolve(__dirname, '011_remove_jury_addon_module.js'),
  path.resolve(__dirname, '012_align_submissions_and_review_schema.js'),
  path.resolve(__dirname, '013_dedup_and_constrain_review_stages.js'),
  path.resolve(__dirname, '014_qr_credential_serial.js'),
  path.resolve(__dirname, '015_vote_badge_link_and_kashish_receipts.js'),
  path.resolve(__dirname, '015a_kashish_integration.js'),
  path.resolve(__dirname, '016_kashish_external_leaderboard.js'),
  path.resolve(__dirname, '017_saas_qr_lost_flag.js'),
  path.resolve(__dirname, '018_pass_templates.js'),
  path.resolve(__dirname, '019_qr_sequence.js'),
  path.resolve(__dirname, '020_fix_saas_festival_id.js'),
  path.resolve(__dirname, '021_pass_template_elements.js'),
  path.resolve(__dirname, '022_pass_print_settings.js'),
  path.resolve(__dirname, '023_kashish_sync_state.js'),
  path.resolve(__dirname, '024_qr_print_log.js'),
  path.resolve(__dirname, '025_clear_stale_pass_days.js'),
  path.resolve(__dirname, '026_show_attendance_windows.js'),
  path.resolve(__dirname, '027_kashish_bengaluru_2026_schedule.js'),
  path.resolve(__dirname, '028_kashish_movies_catalog.js'),
  path.resolve(__dirname, '029_freecomers_admin_actor.js'),
  path.resolve(__dirname, '030_recompute_scan_status.js'),
  path.resolve(__dirname, '031_team_invitations.js'),
  path.resolve(__dirname, '032_custom_group_audit.js'),
  path.resolve(__dirname, '033_ensure_reviews_and_module_settings.js'),
  path.resolve(__dirname, '034_kashish_sync_logs_index.js'),
  path.resolve(__dirname, '034a_import_festease_data.js'), // must run before 035 (festease tables)
  path.resolve(__dirname, '035_drop_unused_tables.js'),
  path.resolve(__dirname, '036_drop_unused_columns.js'),
  path.resolve(__dirname, '037_drop_redundant_indexes.js'),
  path.resolve(__dirname, '038_orphans_and_foreign_keys.js'),
  path.resolve(__dirname, '../src/scripts/sync_specs_to_database.js'),
  path.resolve(__dirname, '039_enable_discounts_core_module.js'), // after the sync, which creates the module row
  path.resolve(__dirname, '040_enable_payouts_core_module.js'), // after the sync, which makes payouts core
  path.resolve(__dirname, '041_comms_email.js'),
  path.resolve(__dirname, '042_comms_rich_templates_attachments.js'),
  path.resolve(__dirname, '043_module_rollouts.js'),
];

async function run() {
  console.log('====================================================');
  console.log(`[Master Migration] Target Database: ${process.env.DB_DATABASE || 'freecomers_database'}`);
  console.log(`[Master Migration] Target Host    : ${process.env.DB_HOST || '127.0.0.1'}`);
  console.log('====================================================\n');

  // Every migration is idempotent, so one failure must not stop the later ones: a migration blocked by
  // production data (e.g. 014's duplicate badge numbers) used to leave every later table missing while the
  // deploy still looked green (Jenkins runs `npm run migrate || true`). Failures are listed at the end.
  const failed = [];
  for (let i = 0; i < MIGRATION_SCRIPTS.length; i++) {
    const scriptPath = MIGRATION_SCRIPTS[i];
    const scriptName = path.basename(scriptPath);

    console.log(`>>> [Step ${i + 1}/${MIGRATION_SCRIPTS.length}] Running ${scriptName}...`);
    try {
      execFileSync(process.execPath, [scriptPath], {
        stdio: 'inherit',
        env: {
          ...process.env,
          NODE_ENV: process.env.NODE_ENV || 'production',
        },
      });
      console.log(`✓ [Step ${i + 1}/${MIGRATION_SCRIPTS.length}] ${scriptName} completed.\n`);
    } catch (err) {
      console.error(`\n❌ [Step ${i + 1}/${MIGRATION_SCRIPTS.length}] ${scriptName} FAILED; continuing with the next migration.`);
      console.error(err.message);
      failed.push(scriptName);
    }
  }

  console.log('====================================================');
  if (failed.length) {
    console.error(`[Master Migration] ${failed.length} migration(s) FAILED: ${failed.join(', ')}`);
    console.error('[Master Migration] Every other migration ran. Fix the failures above and run `npm run migrate` again.');
    console.log('====================================================');
    process.exit(1);
  }
  console.log('🎉 All Access-Control migrations & specs synced successfully!');
  console.log('====================================================');
}

run();
