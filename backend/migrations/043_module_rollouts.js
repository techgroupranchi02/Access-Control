/**
 * Migration 043: add-on modules switched on festival by festival (module_rollouts); Communications starts off
 * (docs/adr/0012-communications-email.md, Amendment 5)
 *
 * module_rollouts        one row per add-on module that is NOT given to every festival automatically
 *                        (for_everyone = 0): the spec sync then leaves it out when it sets up a new festival's
 *                        modules, and the SaaS console switches it on per festival. "Switch on for every festival"
 *                        in the SaaS console sets for_everyone = 1 again.
 * module_rollout_backup  the festivals a module was on for when it was switched off for everyone, so that list is
 *                        never lost (kept; the SaaS console's "for every festival" uses all SaaS festivals).
 *
 * Communications: the email feature reached production with the module already on for every SaaS festival (the spec
 * sync gave new festivals every module), while Amazon SES is still in its sandbox. The owner decided (17 Dec 2026)
 * that it starts off for everyone and is switched on per festival from the SaaS console. This runs once: when
 * module_rollouts already has the module's row, the switch-off is never repeated, so festivals switched on later stay
 * on. No festival is named here; which festivals get the module is decided in the SaaS console.
 * FestiPlus-owned tables; idempotent (Jenkins runs migrate on every deploy).
 */

const { query, getConnection } = require('../src/config/database');

const MODULE_KEY = 'comms';

async function up() {
  console.log('[Migration 043] Module rollouts: starting...');

  await query(`CREATE TABLE IF NOT EXISTS module_rollouts (
    module_id INT NOT NULL PRIMARY KEY,
    for_everyone TINYINT(1) NOT NULL DEFAULT 1 COMMENT '0 = only festivals switched on one by one in the SaaS console',
    updated_by_admin_id BIGINT UNSIGNED NULL DEFAULT NULL COMMENT 'admins.id of the SaaS console user; NULL = this migration',
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await query(`CREATE TABLE IF NOT EXISTS module_rollout_backup (
    module_id INT NOT NULL,
    event_id BIGINT UNSIGNED NOT NULL,
    saved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (module_id, event_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  console.log('[Migration 043] ✓ module_rollouts and module_rollout_backup ready');

  const [mod] = await query('SELECT id, label FROM modules WHERE module_key = ? LIMIT 1', [MODULE_KEY]);
  if (!mod) {
    console.log(`[Migration 043] • no ${MODULE_KEY} module row; nothing to switch off`);
    return;
  }
  const [done] = await query('SELECT for_everyone FROM module_rollouts WHERE module_id = ? LIMIT 1', [mod.id]);
  if (done) {
    console.log(`[Migration 043] • ${mod.label} already has a rollout setting (for everyone: ${done.for_everyone ? 'yes' : 'no'}); left as it is`);
    return;
  }

  const conn = await getConnection();
  try {
    await conn.beginTransaction();
    const [saved] = await conn.query(
      'INSERT IGNORE INTO module_rollout_backup (module_id, event_id) SELECT module_id, event_id FROM events_modules WHERE module_id = ?',
      [mod.id]
    );
    const [removed] = await conn.query('DELETE FROM events_modules WHERE module_id = ?', [mod.id]);
    await conn.query('INSERT INTO module_rollouts (module_id, for_everyone) VALUES (?, 0)', [mod.id]);
    await conn.commit();
    console.log(`[Migration 043] ✓ ${mod.label} switched off for ${removed.affectedRows} festivals (list saved in module_rollout_backup: ${saved.affectedRows}); switch it on per festival in the SaaS console`);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

if (require.main === module) {
  up()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Migration 043] Failed:', err.message);
      process.exit(1);
    });
}

module.exports = { up };
