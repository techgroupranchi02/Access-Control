/**
 * Migration 041: Communications email, Phase 1 (docs/adr/0012-communications-email.md)
 *
 * comms_messages    one row per email a festival sends (subject, message, who sent it, status)
 * comms_recipients  one row per address per email; the background sender (commsSend.service.js) claims each
 *                   row before sending, so a person never gets the same email twice
 * comms_suppressions addresses that unsubscribed from a festival's Communications emails (ADR 0012 Amendment 1);
 *                   their rows are recorded as 'skipped'
 * FestiPlus-owned tables; additive and idempotent (Jenkins runs migrate on every deploy).
 */

const { query } = require('../src/config/database');

async function tableExists(table) {
  const rows = await query('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1', [table]);
  return rows.length > 0;
}

async function up() {
  console.log('[Migration 041] Communications email: starting...');

  if (await tableExists('comms_messages')) {
    console.log('[Migration 041] • comms_messages already exists');
  } else {
    await query(`
      CREATE TABLE comms_messages (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        event_id BIGINT UNSIGNED NOT NULL,
        subject VARCHAR(255) NOT NULL,
        body_text MEDIUMTEXT NOT NULL COMMENT 'plain text as typed, with {{name}} / {{festival_name}} merge fields',
        reply_to VARCHAR(255) NULL DEFAULT NULL,
        groups_json JSON NULL COMMENT 'group keys picked at send time (delegates, filmmakers, jury, team)',
        status ENUM('sending','sent','failed') NOT NULL DEFAULT 'sending',
        recipient_count INT UNSIGNED NOT NULL DEFAULT 0,
        client_token VARCHAR(64) NULL DEFAULT NULL COMMENT 'set by the browser per send, so a double click sends once',
        sent_by_user_id BIGINT UNSIGNED NULL DEFAULT NULL,
        sent_by_admin_id BIGINT UNSIGNED NULL DEFAULT NULL COMMENT 'admins.id when a Freecomers admin sent it (ADR 0007)',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        finished_at DATETIME NULL DEFAULT NULL,
        UNIQUE KEY uq_comms_messages_client_token (event_id, client_token),
        KEY idx_comms_messages_event (event_id, id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('[Migration 041] ✓ Created comms_messages');
  }

  if (await tableExists('comms_recipients')) {
    console.log('[Migration 041] • comms_recipients already exists');
  } else {
    await query(`
      CREATE TABLE comms_recipients (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        message_id BIGINT UNSIGNED NOT NULL,
        event_id BIGINT UNSIGNED NOT NULL,
        email VARCHAR(255) NOT NULL COMMENT 'lower-case, trimmed',
        name VARCHAR(255) NULL DEFAULT NULL,
        roles VARCHAR(500) NULL DEFAULT NULL COMMENT 'who the person is at send time, e.g. Delegate · KB26-0275',
        status ENUM('queued','sending','sent','failed','skipped') NOT NULL DEFAULT 'queued',
        error VARCHAR(255) NULL DEFAULT NULL,
        smtp_message_id VARCHAR(255) NULL DEFAULT NULL,
        claimed_at DATETIME NULL DEFAULT NULL,
        sent_at DATETIME NULL DEFAULT NULL,
        UNIQUE KEY uq_comms_recipients_message_email (message_id, email),
        KEY idx_comms_recipients_status (status, id),
        CONSTRAINT fk_comms_recipients_message FOREIGN KEY (message_id) REFERENCES comms_messages (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('[Migration 041] ✓ Created comms_recipients');
  }

  // Tables created before unsubscribe existed: add the 'skipped' status
  const col = await query(
    `SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'comms_recipients' AND COLUMN_NAME = 'status'`
  );
  if (col.length && !String(col[0].t).includes("'skipped'")) {
    await query(`ALTER TABLE comms_recipients MODIFY status ENUM('queued','sending','sent','failed','skipped') NOT NULL DEFAULT 'queued'`);
    console.log("[Migration 041] ✓ comms_recipients.status: added 'skipped'");
  }

  if (await tableExists('comms_suppressions')) {
    console.log('[Migration 041] • comms_suppressions already exists');
  } else {
    await query(`
      CREATE TABLE comms_suppressions (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        event_id BIGINT UNSIGNED NOT NULL,
        email VARCHAR(255) NOT NULL COMMENT 'lower-case, trimmed',
        reason ENUM('unsubscribed') NOT NULL DEFAULT 'unsubscribed',
        source VARCHAR(20) NOT NULL DEFAULT 'link' COMMENT 'link (the page) or one-click (mail app header)',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_comms_suppressions_event_email (event_id, email)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('[Migration 041] ✓ Created comms_suppressions');
  }

  console.log('[Migration 041] ✓ Completed.');
}

module.exports = { up };

if (require.main === module) {
  up()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Migration 041] Failed:', err.message);
      process.exit(1);
    });
}
