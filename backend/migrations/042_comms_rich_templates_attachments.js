/**
 * Migration 042: Communications email, rich text, saved templates and attachments
 * (docs/adr/0012-communications-email.md, Amendment 3)
 *
 * comms_messages.body_html  the cleaned, formatted message (NULL for plain-text emails sent before this)
 * comms_templates           saved subject + message per festival; the name is unique within the festival
 * comms_attachments         files uploaded for an email (in pieces, joined here); message_id is set when the email
 *                           is sent, and uploads never sent are removed after a day (commsAttachments.service.js)
 * FestiPlus-owned tables; additive and idempotent (Jenkins runs migrate on every deploy).
 */

const { query } = require('../src/config/database');

async function tableExists(table) {
  const rows = await query('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1', [table]);
  return rows.length > 0;
}

async function columnExists(table, column) {
  const rows = await query(
    'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1',
    [table, column]
  );
  return rows.length > 0;
}

async function up() {
  console.log('[Migration 042] Communications rich text, templates, attachments: starting...');

  if (await columnExists('comms_messages', 'body_html')) {
    console.log('[Migration 042] • comms_messages.body_html already exists');
  } else {
    await query(`ALTER TABLE comms_messages ADD COLUMN body_html MEDIUMTEXT NULL DEFAULT NULL
      COMMENT 'cleaned formatted message with merge fields; NULL = plain-text email (body_text)' AFTER body_text`);
    console.log('[Migration 042] ✓ Added comms_messages.body_html');
  }

  if (await tableExists('comms_templates')) {
    console.log('[Migration 042] • comms_templates already exists');
  } else {
    await query(`
      CREATE TABLE comms_templates (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        event_id BIGINT UNSIGNED NOT NULL,
        name VARCHAR(100) NOT NULL,
        subject VARCHAR(255) NOT NULL DEFAULT '',
        body_html MEDIUMTEXT NOT NULL COMMENT 'cleaned formatted message with merge fields',
        saved_by_user_id BIGINT UNSIGNED NULL DEFAULT NULL,
        saved_by_admin_id BIGINT UNSIGNED NULL DEFAULT NULL COMMENT 'admins.id when a Freecomers admin saved it (ADR 0007)',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_comms_templates_event_name (event_id, name)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('[Migration 042] ✓ Created comms_templates');
  }

  if (await tableExists('comms_attachments')) {
    console.log('[Migration 042] • comms_attachments already exists');
  } else {
    await query(`
      CREATE TABLE comms_attachments (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        event_id BIGINT UNSIGNED NOT NULL,
        message_id BIGINT UNSIGNED NULL DEFAULT NULL COMMENT 'set when the email is sent',
        file_name VARCHAR(200) NOT NULL,
        mime_type VARCHAR(100) NOT NULL,
        size_bytes INT UNSIGNED NOT NULL COMMENT 'size announced when the upload started',
        received_bytes INT UNSIGNED NOT NULL DEFAULT 0,
        data MEDIUMBLOB NULL,
        uploaded_by_user_id BIGINT UNSIGNED NULL DEFAULT NULL,
        uploaded_by_admin_id BIGINT UNSIGNED NULL DEFAULT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_comms_attachments_event (event_id, message_id),
        KEY idx_comms_attachments_message (message_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('[Migration 042] ✓ Created comms_attachments');
  }

  console.log('[Migration 042] ✓ Completed.');
}

module.exports = { up };

if (require.main === module) {
  up()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Migration 042] Failed:', err.message);
      process.exit(1);
    });
}
