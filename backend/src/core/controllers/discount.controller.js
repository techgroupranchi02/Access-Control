/**
 * Discount and Waiver (festival coupons) — owner screen API.
 *
 * Coupons live in the Freecomers tables film_festivals_discounts* (Laravel migrations own their schema;
 * Laravel's checkout reads them). FestiPlus only reads and writes rows. Rules: "Final spec" tab of the
 * Discount Coupons doc. All routes run authenticate, requireEventId, requireFestivalMember,
 * requireModule('discounts') and a discount:view / discount:manage permission.
 */

const { query, getConnection } = require('../../config/database');
const { getEventId } = require('../utils/eventId');
const { actorUserId, actorAdminId } = require('../utils/actor');
const env = require('../../config/environment');

const CODE_RE = /^[A-Z0-9]{3,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_EMAILS = 5000;
const MAX_INVITE = 3000;
// Fields that can't change once a coupon has been used (only label, note, invite text, dates, max uses, emails, status can).
const LOCKED_AFTER_USE = ['code', 'discount_type', 'discount_value', 'max_discount_amount', 'audience',
  'applies_to_offer_price', 'one_use_per_submitter', 'category_ids', 'milestone_ids'];

/** The festival's film_festival_id (Freecomers festival) from the request's event. */
async function resolveFilmFestivalId(req) {
  const eventId = getEventId(req);
  if (!eventId) return null;
  const rows = await query('SELECT film_festival_id FROM film_festivals WHERE event_id = ? LIMIT 1', [eventId]);
  return rows[0]?.film_festival_id || null;
}

const slugify = (v) => String(v || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Festival name and its Freecomers page (same link as the delegate confirmation email). */
async function festivalInfo(req, filmFestivalId) {
  const rows = await query('SELECT name FROM events WHERE event_id = ? LIMIT 1', [getEventId(req)]);
  const name = rows[0]?.name || 'Festival';
  return { name, url: `${env.freecomersSiteUrl}/festivals/${filmFestivalId}/${slugify(name)}` };
}

function noFestival(res) {
  return res.status(404).json({ error: 'This festival takes no submissions on Freecomers, so it has no coupons.' });
}

// Uses that count against limits: used, plus holds that haven't expired.
const ACTIVE_USE_SQL = "(r.status = 'used' OR (r.status = 'held' AND r.held_until > NOW()))";

function dateOnly(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function shape(row, extra = {}) {
  return {
    id: row.id,
    code: row.code,
    label: row.label,
    discount_type: row.discount_type,
    discount_value: Number(row.discount_value),
    max_discount_amount: row.max_discount_amount === null ? null : Number(row.max_discount_amount),
    audience: row.audience,
    applies_to_offer_price: Boolean(row.applies_to_offer_price),
    one_use_per_submitter: Boolean(row.one_use_per_submitter),
    max_total_uses: row.max_total_uses === null ? null : Number(row.max_total_uses),
    starts_on: dateOnly(row.starts_at),
    ends_on: dateOnly(row.ends_at),
    status: row.status,
    internal_note: row.internal_note,
    invite_text: row.invite_text || null,
    uses: Number(row.uses || 0),
    discount_given: Number(row.discount_given || 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
    ...extra,
  };
}

async function loadCoupon(filmFestivalId, id) {
  const rows = await query(
    `SELECT d.*,
            (SELECT COUNT(*) FROM film_festivals_discount_redemptions r WHERE r.discount_id = d.id AND ${ACTIVE_USE_SQL}) AS uses,
            (SELECT COALESCE(SUM(r.discount_amount), 0) FROM film_festivals_discount_redemptions r WHERE r.discount_id = d.id AND r.status = 'used') AS discount_given
       FROM film_festivals_discounts d WHERE d.id = ? AND d.film_festival_id = ? LIMIT 1`,
    [id, filmFestivalId]
  );
  return rows[0] || null;
}

/** Ever used (or held)? Released holds don't count. */
async function hasBeenUsed(id) {
  const rows = await query(
    "SELECT 1 FROM film_festivals_discount_redemptions WHERE discount_id = ? AND status IN ('used', 'held') LIMIT 1",
    [id]
  );
  return rows.length > 0;
}

function parseEmails(input) {
  const list = Array.isArray(input) ? input : String(input || '').split(/[\s,;]+/);
  const emails = [...new Set(list.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
  const invalid = emails.filter((e) => !EMAIL_RE.test(e));
  return { emails, invalid };
}

/**
 * Validate a create/edit body. Returns { error, field } (field: the body key at fault) or { values } with the normalised fields.
 * `partial` (edit) validates only the fields sent, merged over the current coupon.
 */
async function validate(body, filmFestivalId, current = null) {
  const v = {};
  const has = (k) => body[k] !== undefined;
  const pick = (k, fallback) => (has(k) ? body[k] : fallback);

  v.code = String(pick('code', current?.code) || '').replace(/\s+/g, '').toUpperCase();
  if (!CODE_RE.test(v.code)) return { field: 'code', error: 'The code must be 3 to 20 letters and numbers.' };

  v.label = pick('label', current?.label);
  v.label = v.label ? String(v.label).trim().slice(0, 120) : null;

  v.discount_type = pick('discount_type', current?.discount_type);
  if (!['percentage', 'fixed'].includes(v.discount_type)) return { field: 'discount_type', error: 'Choose a percentage or a fixed amount.' };

  v.discount_value = Number(pick('discount_value', current?.discount_value));
  if (!Number.isFinite(v.discount_value)) return { field: 'discount_value', error: 'Enter the discount amount.' };
  v.discount_value = Math.round(v.discount_value * 100) / 100;
  if (v.discount_type === 'percentage' && (v.discount_value < 1 || v.discount_value > 100)) {
    return { field: 'discount_value', error: 'A percentage discount must be from 1 to 100.' };
  }
  if (v.discount_type === 'fixed' && (v.discount_value <= 0 || v.discount_value > 999999)) {
    return { field: 'discount_value', error: 'A fixed discount must be above ₹0.' };
  }

  const maxD = pick('max_discount_amount', current?.max_discount_amount);
  v.max_discount_amount = maxD === null || maxD === '' || maxD === undefined || v.discount_type !== 'percentage' ? null : Number(maxD);
  if (v.max_discount_amount !== null && (!Number.isFinite(v.max_discount_amount) || v.max_discount_amount <= 0)) {
    return { field: 'max_discount_amount', error: 'The maximum discount must be above ₹0, or left blank.' };
  }

  v.audience = pick('audience', current?.audience || 'anyone');
  if (!['anyone', 'assigned'].includes(v.audience)) return { field: 'audience', error: 'Choose who can use the coupon.' };

  v.applies_to_offer_price = Boolean(pick('applies_to_offer_price', current ? current.applies_to_offer_price : true));
  v.one_use_per_submitter = Boolean(pick('one_use_per_submitter', current ? current.one_use_per_submitter : false));

  const maxUses = pick('max_total_uses', current?.max_total_uses ?? null);
  v.max_total_uses = maxUses === null || maxUses === '' || maxUses === undefined ? null : Number(maxUses);
  if (v.max_total_uses !== null && (!Number.isInteger(v.max_total_uses) || v.max_total_uses < 1)) {
    return { field: 'max_total_uses', error: 'Maximum uses must be a whole number of 1 or more, or unlimited.' };
  }

  const startsOn = pick('starts_on', current ? dateOnly(current.starts_at) : null);
  const endsOn = pick('ends_on', current ? dateOnly(current.ends_at) : null);
  if (!DATE_RE.test(String(startsOn || '')) || !DATE_RE.test(String(endsOn || ''))) {
    return { field: DATE_RE.test(String(startsOn || '')) ? 'ends_on' : 'starts_on', error: 'Both the start date and the end date are required.' };
  }
  if (endsOn < startsOn) return { field: 'ends_on', error: 'The end date can\'t be before the start date.' };
  // Dates are IST wall-clock; the end date runs to 23:59:59.
  v.starts_at = `${startsOn} 00:00:00`;
  v.ends_at = `${endsOn} 23:59:59`;

  v.internal_note = pick('internal_note', current?.internal_note);
  v.internal_note = v.internal_note ? String(v.internal_note).slice(0, 2000) : null;

  v.invite_text = pick('invite_text', current?.invite_text);
  v.invite_text = v.invite_text && String(v.invite_text).trim() ? String(v.invite_text).trim() : null;
  if (v.invite_text && v.invite_text.length > MAX_INVITE) return { field: 'invite_text', error: `The invite text can be at most ${MAX_INVITE} characters.` };

  // Scope: ids must belong to this festival
  if (has('category_ids') || !current) {
    v.category_ids = [...new Set((body.category_ids || []).map(Number).filter(Number.isInteger))];
    if (v.category_ids.length) {
      const ok = await query(
        `SELECT COUNT(*) AS n FROM film_festivals_categories WHERE film_festival_id = ? AND film_festival_category_id IN (${v.category_ids.map(() => '?').join(',')})`,
        [filmFestivalId, ...v.category_ids]
      );
      if (Number(ok[0].n) !== v.category_ids.length) return { field: 'category_ids', error: 'One of the chosen categories isn\'t part of this festival.' };
    }
  }
  if (has('milestone_ids') || !current) {
    v.milestone_ids = [...new Set((body.milestone_ids || []).map(Number).filter(Number.isInteger))];
    if (v.milestone_ids.length) {
      const ok = await query(
        `SELECT COUNT(*) AS n FROM film_festivals_milestones WHERE film_festival_id = ? AND film_festival_milestone_id IN (${v.milestone_ids.map(() => '?').join(',')})`,
        [filmFestivalId, ...v.milestone_ids]
      );
      if (Number(ok[0].n) !== v.milestone_ids.length) return { field: 'milestone_ids', error: 'One of the chosen deadlines isn\'t part of this festival.' };
    }
  }

  if (has('emails') || !current) {
    const { emails, invalid } = parseEmails(body.emails);
    if (invalid.length) return { field: 'emails', error: `These email addresses aren't valid: ${invalid.slice(0, 5).join(', ')}` };
    if (emails.length > MAX_EMAILS) return { field: 'emails', error: `A coupon can be assigned to at most ${MAX_EMAILS} email addresses.` };
    v.emails = emails;
  }
  if (v.audience === 'assigned' && v.emails && v.emails.length === 0) {
    return { field: 'emails', error: 'Add at least one email address, or let anyone with the code use it.' };
  }

  // Unique code within the festival
  const dup = await query(
    'SELECT id FROM film_festivals_discounts WHERE film_festival_id = ? AND code = ? AND id <> ? LIMIT 1',
    [filmFestivalId, v.code, current?.id || 0]
  );
  if (dup.length) return { field: 'code', error: 'This festival already has a coupon with that code.' };

  return { values: v };
}

async function writeScopeAndEmails(conn, id, v) {
  if (v.category_ids) {
    await conn.execute('DELETE FROM film_festivals_discount_categories WHERE discount_id = ?', [id]);
    for (const cid of v.category_ids) {
      await conn.execute('INSERT INTO film_festivals_discount_categories (discount_id, film_festival_category_id) VALUES (?, ?)', [id, cid]);
    }
  }
  if (v.milestone_ids) {
    await conn.execute('DELETE FROM film_festivals_discount_milestones WHERE discount_id = ?', [id]);
    for (const mid of v.milestone_ids) {
      await conn.execute('INSERT INTO film_festivals_discount_milestones (discount_id, film_festival_milestone_id) VALUES (?, ?)', [id, mid]);
    }
  }
  if (v.emails) {
    await conn.execute('DELETE FROM film_festivals_discount_assignments WHERE discount_id = ?', [id]);
    for (const email of v.emails) {
      await conn.execute('INSERT INTO film_festivals_discount_assignments (discount_id, email, created_at, updated_at) VALUES (?, ?, NOW(), NOW())', [id, email]);
    }
  }
}

function csvCell(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function sendCsv(res, filename, header, rows) {
  const body = [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send('﻿' + body);
}

// ── Handlers ────────────────────────────────────────────────────────────────

/** GET /api/discounts — the festival's coupons with use counts (?format=csv to export). */
async function list(req, res) {
  try {
    const ffId = await resolveFilmFestivalId(req);
    if (!ffId) return noFestival(res);
    const rows = await query(
      `SELECT d.*,
              (SELECT COUNT(*) FROM film_festivals_discount_redemptions r WHERE r.discount_id = d.id AND ${ACTIVE_USE_SQL}) AS uses,
              (SELECT COALESCE(SUM(r.discount_amount), 0) FROM film_festivals_discount_redemptions r WHERE r.discount_id = d.id AND r.status = 'used') AS discount_given
         FROM film_festivals_discounts d
        WHERE d.film_festival_id = ?
        ORDER BY FIELD(d.status, 'active', 'paused', 'archived'), d.created_at DESC`,
      [ffId]
    );
    const coupons = rows.map((r) => shape(r));
    if (req.query.format === 'csv') {
      return sendCsv(res, 'coupons.csv',
        ['Code', 'Label', 'Type', 'Amount', 'Max discount', 'Who can use it', 'Uses', 'Max uses', 'One per submitter', 'Starts', 'Ends', 'Status', 'Discount given (INR)'],
        coupons.map((c) => [c.code, c.label, c.discount_type, c.discount_value, c.max_discount_amount, c.audience === 'assigned' ? 'Assigned emails' : 'Anyone with the code',
          c.uses, c.max_total_uses ?? 'Unlimited', c.one_use_per_submitter ? 'Yes' : 'No', c.starts_on, c.ends_on, c.status, c.discount_given.toFixed(2)]));
    }
    return res.json({ coupons });
  } catch (err) {
    console.error('[Discounts] list failed:', err.message);
    return res.status(500).json({ error: 'Failed to load coupons.' });
  }
}

/** GET /api/discounts/options — the festival's categories and deadlines for the form. */
async function options(req, res) {
  try {
    const ffId = await resolveFilmFestivalId(req);
    if (!ffId) return noFestival(res);
    const [categories, milestones] = await Promise.all([
      query('SELECT film_festival_category_id AS id, name FROM film_festivals_categories WHERE film_festival_id = ? ORDER BY name', [ffId]),
      query('SELECT film_festival_milestone_id AS id, name, start_date, end_date FROM film_festivals_milestones WHERE film_festival_id = ? ORDER BY start_date, film_festival_milestone_id', [ffId]),
    ]);
    return res.json({ categories, milestones, festival: await festivalInfo(req, ffId) });
  } catch (err) {
    console.error('[Discounts] options failed:', err.message);
    return res.status(500).json({ error: 'Failed to load the festival\'s categories and deadlines.' });
  }
}

/** GET /api/discounts/:id — one coupon with its scope and assigned emails. */
async function get(req, res) {
  try {
    const ffId = await resolveFilmFestivalId(req);
    if (!ffId) return noFestival(res);
    const row = await loadCoupon(ffId, req.params.id);
    if (!row) return res.status(404).json({ error: 'Coupon not found.' });
    const [cats, mils, emails] = await Promise.all([
      query('SELECT film_festival_category_id AS id FROM film_festivals_discount_categories WHERE discount_id = ?', [row.id]),
      query('SELECT film_festival_milestone_id AS id FROM film_festivals_discount_milestones WHERE discount_id = ?', [row.id]),
      query('SELECT email FROM film_festivals_discount_assignments WHERE discount_id = ? ORDER BY email', [row.id]),
    ]);
    return res.json({
      coupon: shape(row, {
        category_ids: cats.map((c) => c.id),
        milestone_ids: mils.map((m) => m.id),
        emails: emails.map((e) => e.email),
        used: await hasBeenUsed(row.id),
      }),
    });
  } catch (err) {
    console.error('[Discounts] get failed:', err.message);
    return res.status(500).json({ error: 'Failed to load the coupon.' });
  }
}

/** POST /api/discounts — create a coupon. */
async function create(req, res) {
  let conn;
  try {
    const ffId = await resolveFilmFestivalId(req);
    if (!ffId) return noFestival(res);
    const { error, field, values: v } = await validate(req.body || {}, ffId);
    if (error) return res.status(422).json({ error, field });

    conn = await getConnection();
    await conn.beginTransaction();
    const [result] = await conn.execute(
      `INSERT INTO film_festivals_discounts
         (film_festival_id, code, label, discount_type, discount_value, max_discount_amount, audience,
          applies_to_offer_price, one_use_per_submitter, max_total_uses, starts_at, ends_at, status,
          internal_note, invite_text, created_by_user_id, created_by_admin_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, NOW(), NOW())`,
      [ffId, v.code, v.label, v.discount_type, v.discount_value, v.max_discount_amount, v.audience,
        v.applies_to_offer_price ? 1 : 0, v.one_use_per_submitter ? 1 : 0, v.max_total_uses, v.starts_at, v.ends_at,
        v.internal_note, v.invite_text, actorUserId(req), actorAdminId(req)]
    );
    await writeScopeAndEmails(conn, result.insertId, v);
    await conn.commit();
    const row = await loadCoupon(ffId, result.insertId);
    return res.status(201).json({ coupon: shape(row) });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    if (err.code === 'ER_DUP_ENTRY') return res.status(422).json({ error: 'This festival already has a coupon with that code.', field: 'code' });
    console.error('[Discounts] create failed:', err.message);
    return res.status(500).json({ error: 'Failed to create the coupon.' });
  } finally {
    if (conn) conn.release();
  }
}

/** PUT /api/discounts/:id — edit; after the first use only label, note, invite text, dates, max uses, emails and status change. */
async function update(req, res) {
  let conn;
  try {
    const ffId = await resolveFilmFestivalId(req);
    if (!ffId) return noFestival(res);
    const current = await loadCoupon(ffId, req.params.id);
    if (!current) return res.status(404).json({ error: 'Coupon not found.' });

    const body = req.body || {};
    if (await hasBeenUsed(current.id)) {
      const [cats, mils] = await Promise.all([
        query('SELECT film_festival_category_id AS id FROM film_festivals_discount_categories WHERE discount_id = ? ORDER BY id', [current.id]),
        query('SELECT film_festival_milestone_id AS id FROM film_festivals_discount_milestones WHERE discount_id = ? ORDER BY id', [current.id]),
      ]);
      const now = {
        ...shape(current),
        category_ids: cats.map((c) => Number(c.id)).sort((a, b) => a - b),
        milestone_ids: mils.map((m) => Number(m.id)).sort((a, b) => a - b),
      };
      const changed = LOCKED_AFTER_USE.filter((k) => {
        if (body[k] === undefined) return false;
        if (k === 'category_ids' || k === 'milestone_ids') {
          const next = [...new Set(body[k].map(Number))].sort((a, b) => a - b);
          return JSON.stringify(next) !== JSON.stringify(now[k]);
        }
        if (k === 'code') return String(body.code).replace(/\s+/g, '').toUpperCase() !== now.code;
        if (k === 'max_discount_amount') return (body[k] === '' || body[k] === null ? null : Number(body[k])) !== now[k];
        if (typeof now[k] === 'boolean') return Boolean(body[k]) !== now[k];
        if (typeof now[k] === 'number') return Number(body[k]) !== now[k];
        return body[k] !== now[k];
      });
      if (changed.length) {
        return res.status(409).json({ error: 'This coupon has been used, so only its label, note, invite text, dates, maximum uses, assigned emails and status can change.' });
      }
    }

    const { error, field, values: v } = await validate(body, ffId, current);
    if (error) return res.status(422).json({ error, field });

    conn = await getConnection();
    await conn.beginTransaction();
    await conn.execute(
      `UPDATE film_festivals_discounts
          SET code = ?, label = ?, discount_type = ?, discount_value = ?, max_discount_amount = ?, audience = ?,
              applies_to_offer_price = ?, one_use_per_submitter = ?, max_total_uses = ?, starts_at = ?, ends_at = ?,
              internal_note = ?, invite_text = ?, updated_at = NOW()
        WHERE id = ? AND film_festival_id = ?`,
      [v.code, v.label, v.discount_type, v.discount_value, v.max_discount_amount, v.audience,
        v.applies_to_offer_price ? 1 : 0, v.one_use_per_submitter ? 1 : 0, v.max_total_uses, v.starts_at, v.ends_at,
        v.internal_note, v.invite_text, current.id, ffId]
    );
    await writeScopeAndEmails(conn, current.id, v);
    await conn.commit();
    return res.json({ coupon: shape(await loadCoupon(ffId, current.id)) });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    if (err.code === 'ER_DUP_ENTRY') return res.status(422).json({ error: 'This festival already has a coupon with that code.', field: 'code' });
    console.error('[Discounts] update failed:', err.message);
    return res.status(500).json({ error: 'Failed to save the coupon.' });
  } finally {
    if (conn) conn.release();
  }
}

/** POST /api/discounts/:id/status { status: active | paused | archived } — takes effect at once. */
async function setStatus(req, res) {
  try {
    const ffId = await resolveFilmFestivalId(req);
    if (!ffId) return noFestival(res);
    const status = req.body?.status;
    if (!['active', 'paused', 'archived'].includes(status)) return res.status(422).json({ error: 'Unknown status.' });
    const result = await query(
      'UPDATE film_festivals_discounts SET status = ?, updated_at = NOW() WHERE id = ? AND film_festival_id = ?',
      [status, req.params.id, ffId]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Coupon not found.' });
    return res.json({ coupon: shape(await loadCoupon(ffId, req.params.id)) });
  } catch (err) {
    console.error('[Discounts] setStatus failed:', err.message);
    return res.status(500).json({ error: 'Failed to change the coupon\'s status.' });
  }
}

/** DELETE /api/discounts/:id — only a coupon that was never used; used ones are archived instead. */
async function remove(req, res) {
  try {
    const ffId = await resolveFilmFestivalId(req);
    if (!ffId) return noFestival(res);
    const current = await loadCoupon(ffId, req.params.id);
    if (!current) return res.status(404).json({ error: 'Coupon not found.' });
    if (await hasBeenUsed(current.id)) {
      return res.status(409).json({ error: 'This coupon has been used, so it can\'t be deleted. Archive it instead.' });
    }
    // Releases leftover (released) holds and cart links through the foreign keys (cascade / set null).
    await query('DELETE FROM film_festivals_discounts WHERE id = ? AND film_festival_id = ?', [current.id, ffId]);
    return res.json({ deleted: true });
  } catch (err) {
    console.error('[Discounts] remove failed:', err.message);
    return res.status(500).json({ error: 'Failed to delete the coupon.' });
  }
}

// One row per active use (used, or held during payment), newest first. couponId null = every coupon.
async function fetchUses(filmFestivalId, couponId = null) {
  const rows = await query(
    `SELECT r.id, r.status, r.entry_fee, r.discount_amount, r.created_at, r.updated_at,
            d.id AS coupon_id, d.code AS coupon_code,
            u.email, COALESCE(i.name, o.name) AS name, p.title AS film,
            cat.name AS category, mil.name AS deadline, o2.razorpay_order_id
       FROM film_festivals_discount_redemptions r
       JOIN film_festivals_discounts d ON d.id = r.discount_id
       JOIN film_festivals_checkout_orders o2 ON o2.id = r.checkout_order_id
       LEFT JOIN users u ON u.id = r.user_id
       LEFT JOIN individuals i ON i.user_id = r.user_id
       LEFT JOIN organizations o ON o.user_id = r.user_id
       LEFT JOIN film_festivals_submissions s ON s.film_festivals_submission_id = r.film_festivals_submission_id
       LEFT JOIN projects p ON p.project_id = s.project_id
       LEFT JOIN film_festivals_category_milestone_prices pr ON pr.film_festival_category_milestone_price_id = s.film_festival_category_milestone_price_id
       LEFT JOIN film_festivals_categories cat ON cat.film_festival_category_id = pr.film_festival_category_id
       LEFT JOIN film_festivals_milestones mil ON mil.film_festival_milestone_id = pr.film_festival_milestone_id
      WHERE d.film_festival_id = ? ${couponId ? 'AND r.discount_id = ?' : ''} AND ${ACTIVE_USE_SQL}
      ORDER BY r.created_at DESC`,
    couponId ? [filmFestivalId, couponId] : [filmFestivalId]
  );
  return rows.map((r) => ({
    id: r.id,
    coupon_id: r.coupon_id,
    coupon_code: r.coupon_code,
    status: r.status === 'used' ? 'used' : 'in_payment',
    filmmaker: r.name || r.email || '',
    email: r.email,
    film: r.film,
    category: r.category,
    deadline: r.deadline,
    entry_fee: Number(r.entry_fee),
    discount: Number(r.discount_amount),
    date: r.status === 'used' ? r.updated_at : r.created_at,
    order: r.razorpay_order_id,
  }));
}

const USES_CSV_HEADER = ['Coupon', 'Filmmaker', 'Email', 'Film', 'Category', 'Deadline', 'Entry fee (INR)', 'Discount (INR)', 'Status', 'Date', 'Order'];
const usesCsvRow = (u) => [u.coupon_code, u.filmmaker, u.email, u.film, u.category, u.deadline, u.entry_fee.toFixed(2), u.discount.toFixed(2),
  u.status === 'used' ? 'Used' : 'In payment', u.date ? new Date(u.date).toISOString() : '', u.order];
const usesTotals = (list) => ({
  entries: list.filter((u) => u.status === 'used').length,
  discount_given: Math.round(list.filter((u) => u.status === 'used').reduce((sum, u) => sum + u.discount, 0) * 100) / 100,
});

/** GET /api/discounts/uses — every use of the festival's coupons: who, which film, when (?format=csv to export). */
async function allUses(req, res) {
  try {
    const ffId = await resolveFilmFestivalId(req);
    if (!ffId) return noFestival(res);
    const list = await fetchUses(ffId);
    if (req.query.format === 'csv') return sendCsv(res, 'coupon-uses.csv', USES_CSV_HEADER, list.map(usesCsvRow));
    return res.json({ uses: list, totals: usesTotals(list) });
  } catch (err) {
    console.error('[Discounts] allUses failed:', err.message);
    return res.status(500).json({ error: 'Failed to load the coupon uses.' });
  }
}

/** GET /api/discounts/:id/uses — who used one coupon (?format=csv to export). */
async function uses(req, res) {
  try {
    const ffId = await resolveFilmFestivalId(req);
    if (!ffId) return noFestival(res);
    const coupon = await loadCoupon(ffId, req.params.id);
    if (!coupon) return res.status(404).json({ error: 'Coupon not found.' });
    const list = await fetchUses(ffId, coupon.id);
    if (req.query.format === 'csv') return sendCsv(res, `coupon-${coupon.code}-uses.csv`, USES_CSV_HEADER, list.map(usesCsvRow));
    return res.json({ coupon: shape(coupon), uses: list, totals: usesTotals(list) });
  } catch (err) {
    console.error('[Discounts] uses failed:', err.message);
    return res.status(500).json({ error: 'Failed to load the coupon\'s uses.' });
  }
}

module.exports = { list, options, get, create, update, setStatus, remove, uses, allUses };
