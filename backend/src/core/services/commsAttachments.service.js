/**
 * Attachments for Communications emails (docs/adr/0012-communications-email.md, Amendment 3).
 *
 * The FestiPlus web server (nginx) refuses requests over 1 MB, so a file is uploaded in pieces of at most
 * CHUNK_BYTES, in order, and joined in comms_attachments.data. The type is checked from the file's own first bytes
 * (not the name the browser sends): PDF, JPEG, PNG, and DOCX / XLSX (ZIP files with that extension). An upload
 * belongs to the festival and to whoever started it; it is linked to an email when the email is sent
 * (claimForMessage) and every copy of that email carries the files. Uploads never sent are removed after a day.
 * Limits per email: COMMS_ATTACHMENT_MAX_FILES files and COMMS_ATTACHMENT_MAX_MB in total.
 */

const { query } = require('../../config/database');
const env = require('../../config/environment');

const CHUNK_BYTES = 512 * 1024;
const NAME_MAX = 200;

const TYPES = {
  pdf: { mime: 'application/pdf', sig: (b) => b.slice(0, 5).toString('latin1') === '%PDF-' },
  jpg: { mime: 'image/jpeg', sig: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: 'image/jpeg', sig: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  png: { mime: 'image/png', sig: (b) => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', sig: (b) => b.slice(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', sig: (b) => b.slice(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) },
};
const ALLOWED_LABEL = 'PDF, JPG, PNG, DOCX or XLSX';

const mb = (bytes) => `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
const extOf = (name) => (String(name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || '';
/** A safe file name: no folders, no control characters, at most NAME_MAX characters, extension kept. */
function safeName(name) {
  const base = String(name || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '').trim();
  if (base.length <= NAME_MAX) return base;
  const ext = extOf(base);
  return `${base.slice(0, NAME_MAX - ext.length - 1)}.${ext}`;
}

class AttachmentError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

/** Limits for the screen. */
function limits() {
  return { max_files: env.comms.attachmentMaxFiles, max_bytes: env.comms.attachmentMaxBytes, chunk_bytes: CHUNK_BYTES, types: ALLOWED_LABEL };
}

/** Start an upload: checks the name and size; returns { id, chunk_bytes }. */
async function start(eventId, actor, { fileName, size }) {
  const name = safeName(fileName);
  const type = TYPES[extOf(name)];
  if (!name || !type) throw new AttachmentError(`Attach ${ALLOWED_LABEL} files only.`);
  const bytes = Number(size);
  if (!Number.isInteger(bytes) || bytes <= 0) throw new AttachmentError('This file is empty.');
  if (bytes > env.comms.attachmentMaxBytes) throw new AttachmentError(`"${name}" is ${mb(bytes)}; attachments can be at most ${mb(env.comms.attachmentMaxBytes)} in total.`);
  const res = await query(
    `INSERT INTO comms_attachments (event_id, file_name, mime_type, size_bytes, received_bytes, data, uploaded_by_user_id, uploaded_by_admin_id)
     VALUES (?, ?, ?, ?, 0, '', ?, ?)`,
    [eventId, name, type.mime, bytes, actor.userId, actor.adminId]
  );
  return { id: res.insertId, chunk_bytes: CHUNK_BYTES };
}

async function ownUpload(eventId, actor, id) {
  const rows = await query(
    `SELECT id, file_name, size_bytes, received_bytes, uploaded_by_user_id, uploaded_by_admin_id, message_id
     FROM comms_attachments WHERE id = ? AND event_id = ? LIMIT 1`, [id, eventId]
  );
  const a = rows[0];
  const mine = a && (actor.userId ? Number(a.uploaded_by_user_id) === Number(actor.userId) : Number(a.uploaded_by_admin_id) === Number(actor.adminId));
  if (!mine) throw new AttachmentError('Upload not found.', 404);
  if (a.message_id) throw new AttachmentError('This file was already sent with an email.', 409);
  return a;
}

/**
 * Add the next piece. offset must equal the bytes received so far; a repeated piece (same offset, already stored)
 * is accepted without storing it twice. Returns { received, done }.
 */
async function appendChunk(eventId, actor, id, { offset, data }) {
  const a = await ownUpload(eventId, actor, id);
  const buf = Buffer.from(String(data || ''), 'base64');
  const off = Number(offset);
  if (!buf.length || buf.length > CHUNK_BYTES) throw new AttachmentError('Upload piece is empty or too large.');
  const received = Number(a.received_bytes);
  if (off + buf.length <= received) return { received, done: received === Number(a.size_bytes) }; // a retry
  if (off !== received) throw new AttachmentError('Upload pieces arrived out of order. Add the file again.', 409);
  if (received + buf.length > Number(a.size_bytes)) throw new AttachmentError('The file is bigger than announced. Add it again.');
  if (received === 0 && !TYPES[extOf(a.file_name)].sig(buf)) {
    await query('DELETE FROM comms_attachments WHERE id = ?', [id]);
    throw new AttachmentError(`"${a.file_name}" isn't a real ${extOf(a.file_name).toUpperCase()} file.`);
  }
  const res = await query(
    'UPDATE comms_attachments SET data = CONCAT(data, ?), received_bytes = received_bytes + ? WHERE id = ? AND received_bytes = ?',
    [buf, buf.length, id, received]
  );
  if (!res.affectedRows) throw new AttachmentError('Upload pieces arrived out of order. Add the file again.', 409);
  const now = received + buf.length;
  return { received: now, done: now === Number(a.size_bytes) };
}

/** Remove an upload that hasn't been sent. */
async function remove(eventId, actor, id) {
  await ownUpload(eventId, actor, id);
  await query('DELETE FROM comms_attachments WHERE id = ? AND message_id IS NULL', [id]);
}

/**
 * The finished, unsent uploads with these ids, checked against the limits. With a connection (inside the send
 * transaction) the rows are locked. Returns [{ id, file_name, size_bytes }].
 */
async function checkIds(eventId, actor, ids, conn) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map((x) => parseInt(x, 10)).filter((x) => x > 0))];
  if (!list.length) return [];
  if (list.length > env.comms.attachmentMaxFiles) throw new AttachmentError(`Attach at most ${env.comms.attachmentMaxFiles} files to one email.`);
  const sql = `SELECT id, file_name, size_bytes, received_bytes, message_id, uploaded_by_user_id, uploaded_by_admin_id
               FROM comms_attachments WHERE event_id = ? AND id IN (${list.map(() => '?').join(',')})${conn ? ' FOR UPDATE' : ''}`;
  const rows = conn ? (await conn.execute(sql, [eventId, ...list]))[0] : await query(sql, [eventId, ...list]);
  const mine = (a) => (actor.userId ? Number(a.uploaded_by_user_id) === Number(actor.userId) : Number(a.uploaded_by_admin_id) === Number(actor.adminId));
  if (rows.length !== list.length || !rows.every(mine)) throw new AttachmentError('An attachment is missing. Add it again.');
  if (rows.some((a) => a.message_id)) throw new AttachmentError('An attachment was already sent with another email. Add it again.');
  const unfinished = rows.find((a) => Number(a.received_bytes) !== Number(a.size_bytes));
  if (unfinished) throw new AttachmentError(`"${unfinished.file_name}" hasn't finished uploading.`);
  const total = rows.reduce((n, a) => n + Number(a.size_bytes), 0);
  if (total > env.comms.attachmentMaxBytes) throw new AttachmentError(`Attachments are ${mb(total)}; at most ${mb(env.comms.attachmentMaxBytes)} in total.`);
  return rows.map((a) => ({ id: a.id, file_name: a.file_name, size_bytes: Number(a.size_bytes) }));
}

/** Link checked uploads to the email being sent (inside the send transaction). */
async function claimForMessage(conn, eventId, ids, messageId) {
  if (!ids.length) return;
  await conn.execute(
    `UPDATE comms_attachments SET message_id = ? WHERE event_id = ? AND message_id IS NULL AND id IN (${ids.map(() => '?').join(',')})`,
    [messageId, eventId, ...ids]
  );
}

/** Files of uploads by id (for "Send a test to me", before the email exists), as nodemailer attachments. */
async function filesByIds(eventId, ids) {
  if (!ids.length) return [];
  const rows = await query(
    `SELECT file_name, mime_type, data FROM comms_attachments WHERE event_id = ? AND id IN (${ids.map(() => '?').join(',')}) ORDER BY id`,
    [eventId, ...ids]
  );
  return rows.map((a) => ({ filename: a.file_name, contentType: a.mime_type, content: a.data }));
}

// The sender sends one copy at a time; keep the last few emails' files in memory instead of reading them per copy.
const cache = new Map();
const CACHE_SIZE = 4;
/** An email's files as nodemailer attachments (cached). */
async function filesForMessage(messageId) {
  if (cache.has(messageId)) return cache.get(messageId);
  const rows = await query('SELECT file_name, mime_type, data FROM comms_attachments WHERE message_id = ? ORDER BY id', [messageId]);
  const files = rows.map((a) => ({ filename: a.file_name, contentType: a.mime_type, content: a.data }));
  cache.set(messageId, files);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
  return files;
}

/** Names and sizes of an email's files, for Sent. */
async function listForMessage(messageId) {
  const rows = await query('SELECT id, file_name, mime_type, size_bytes FROM comms_attachments WHERE message_id = ? ORDER BY id', [messageId]);
  return rows.map((a) => ({ id: a.id, file_name: a.file_name, mime_type: a.mime_type, size_bytes: Number(a.size_bytes) }));
}

/** Remove uploads that were never sent, after a day (called by the sender's sweep). */
async function cleanUp() {
  const res = await query('DELETE FROM comms_attachments WHERE message_id IS NULL AND created_at < NOW() - INTERVAL 1 DAY');
  if (res.affectedRows) console.log(`[Comms] Removed ${res.affectedRows} unsent attachment upload(s).`);
}

module.exports = {
  AttachmentError, CHUNK_BYTES, limits, start, appendChunk, remove, checkIds, claimForMessage,
  filesByIds, filesForMessage, listForMessage, cleanUp,
};
