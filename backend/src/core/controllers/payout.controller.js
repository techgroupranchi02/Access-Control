/**
 * Payout Controller
 * Full-fidelity payout ledger, KPIs, CSV export, and PDF Tax Invoices
 * using real database queries matching festease_backend.
 */

const { query } = require('../../config/database');
const { getEventId } = require('../utils/eventId');
let generateTaxInvoicePdf = null;
let formatDate = null;
let getSettlementPeriod = null;

try {
  const taxModule = require('/var/www/festease_backend/utils/taxInvoiceGenerator');
  generateTaxInvoicePdf = taxModule.generateTaxInvoicePdf;
  formatDate = taxModule.formatDate;
  getSettlementPeriod = taxModule.getSettlementPeriod;
} catch (err) {
  console.warn('[PayoutController] Could not load festease taxInvoiceGenerator:', err.message);
}

// In-memory cache for generated PDF invoices (fast downloads)
const pdfReceiptCache = new Map();

/**
 * Resolve festival_id (film_festival_id) from event_id or headers
 */
async function resolveFestivalId(req) {
  // The festival comes from the request; never a fixed one (a request without it is refused by requireEventId)
  const eventId = getEventId(req);
  if (!eventId) return { festivalId: null, eventId: null };
  try {
    const festRows = await query(
      'SELECT film_festival_id FROM film_festivals WHERE event_id = ? LIMIT 1',
      [eventId]
    );
    if (festRows.length > 0 && festRows[0].film_festival_id) {
      return { festivalId: festRows[0].film_festival_id, eventId };
    }
  } catch (err) {
    console.error('[PayoutController] Failed to resolve festivalId:', err.message);
  }
  // No film_festivals row: the festival has no Freecomers payments (festival_id is not the event id)
  return { festivalId: null, eventId };
}

/**
 * GET /api/payouts
 * Retrieve KPIs, bank details, and paginated payout ledger.
 */
async function list(req, res) {
  try {
    const { festivalId, eventId } = await resolveFestivalId(req);

    const page = parseInt(req.query.page, 10) || 1;
    const perPage = parseInt(req.query.per_page, 10) || 10;
    const offset = (page - 1) * perPage;
    const status = req.query.status || 'all';
    const search = req.query.search ? req.query.search.trim() : '';
    const sort = req.query.sort || 'recent';

    // 1. Fetch Aggregated KPIs
    const kpiRows = await query(`
      SELECT 
        COUNT(*) as total_submissions,
        COALESCE(SUM(CASE WHEN settlement_status != 'refunded' THEN base_fee_amount ELSE 0 END), 0) as gross_revenue,
        COALESCE(SUM(CASE WHEN settlement_status != 'refunded' THEN platform_fee_amount ELSE 0 END), 0) as total_platform_fees,
        COALESCE(SUM(CASE WHEN settlement_status != 'refunded' THEN (commission_amount + route_fee_amount + route_gst_amount) ELSE 0 END), 0) as total_deductions,
        COALESCE(SUM(CASE WHEN settlement_status = 'settled' THEN net_settled_amount ELSE 0 END), 0) as net_settled_to_bank,
        COALESCE(SUM(CASE WHEN settlement_status = 'pending' THEN net_settled_amount ELSE 0 END), 0) as pending_amount,
        -- 'not_applicable' (nothing to transfer: free order or an entry a coupon made ₹0) is listed with settled
        SUM(CASE WHEN settlement_status IN ('settled', 'not_applicable') THEN 1 ELSE 0 END) as settled_count,
        COALESCE(SUM(CASE WHEN settlement_status != 'refunded' THEN discount_amount ELSE 0 END), 0) as total_coupon_discounts,
        SUM(CASE WHEN settlement_status = 'pending' THEN 1 ELSE 0 END) as pending_count,
        SUM(CASE WHEN settlement_status = 'refunded' THEN 1 ELSE 0 END) as refunded_count,
        COALESCE(SUM(CASE WHEN settlement_status = 'refunded' THEN refund_amount ELSE 0 END), 0) as total_refunded_amount,
        COALESCE(SUM(CASE WHEN settlement_status = 'refunded' THEN net_settled_amount ELSE 0 END), 0) as total_reversed_amount
      FROM festival_payments
      WHERE festival_id = ?
    `, [festivalId]);

    const kpis = kpiRows[0] || {
      total_submissions: 0,
      gross_revenue: 0,
      total_platform_fees: 0,
      total_deductions: 0,
      net_settled_to_bank: 0,
      pending_amount: 0,
      settled_count: 0,
      pending_count: 0,
      refunded_count: 0,
      total_refunded_amount: 0,
      total_coupon_discounts: 0,
      total_reversed_amount: 0,
    };

    // 2. Fetch Bank Details
    const bankRows = await query(`
      SELECT id, festival_id, beneficiary_name, account_type,
             account_number_masked, ifsc_code, bank_name, branch_name,
             pan_number, legal_entity_name, verification_status
      FROM festival_bank_accounts
      WHERE festival_id = ?
      LIMIT 1
    `, [festivalId]);

    const bankAccount = bankRows[0] || null;

    // 3. Build Ledger Filter
    let whereClause = 'fp.festival_id = ?';
    const params = [festivalId];

    if (status === 'settled') {
      // Entries with nothing to transfer (free, or ₹0 after a coupon) sit with the settled ones
      whereClause += " AND fp.settlement_status IN ('settled', 'not_applicable')";
    } else if (status && status !== 'all') {
      whereClause += ' AND fp.settlement_status = ?';
      params.push(status);
    }

    if (search) {
      // Name, email, film title, category, Razorpay IDs, and phone (formatting ignored, last 10 digits)
      const term = `%${search.slice(0, 100)}%`;
      const searchDigits = search.replace(/\D/g, '');
      const phoneDigits = searchDigits.length >= 4 ? searchDigits.slice(-10) : '';
      const phoneSql = (col) => `REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(${col}, ' ', ''), '-', ''), '+', ''), '(', ''), ')', '')`;
      whereClause += ` AND (
        ind.name LIKE ? OR org.name LIKE ? OR u.email LIKE ? OR p.title LIKE ? OR cat.name LIKE ?
        OR fp.razorpay_transfer_id LIKE ? OR fp.razorpay_payment_id LIKE ?
        OR (? <> '' AND (${phoneSql('ind.phone')} LIKE ? OR ${phoneSql('org.phone')} LIKE ?))
      )`;
      params.push(term, term, term, term, term, term, term, phoneDigits, `%${phoneDigits}%`, `%${phoneDigits}%`);
    }

    // Total Count
    const countResult = await query(`
      SELECT COUNT(*) as total
      FROM festival_payments fp
      LEFT JOIN users u ON fp.user_id = u.id
      LEFT JOIN individuals ind ON ind.user_id = u.id
      LEFT JOIN organizations org ON org.user_id = u.id
      LEFT JOIN projects p ON fp.project_id = p.project_id
      LEFT JOIN film_festivals_submissions sub ON fp.submission_id = sub.film_festivals_submission_id
      LEFT JOIN film_festivals_category_milestone_prices price ON sub.film_festival_category_milestone_price_id = price.film_festival_category_milestone_price_id
      LEFT JOIN film_festivals_categories cat ON price.film_festival_category_id = cat.film_festival_category_id
      WHERE ${whereClause}
    `, params);
    const total = countResult[0]?.total || 0;

    // Sorting
    let orderBy = 'ORDER BY fp.created_at DESC';
    if (sort === 'amount_high') orderBy = 'ORDER BY fp.net_settled_amount DESC';
    else if (sort === 'amount_low') orderBy = 'ORDER BY fp.net_settled_amount ASC';

    // Paginated Ledger Data
    const dataRows = await query(`
      SELECT 
        fp.*,
        COALESCE(p.title, 'Untitled Film') as film_title,
        COALESCE(cat.name, 'General Entry') as category_name,
        COALESCE(ind.name, org.name, 'Filmmaker') as filmmaker_name,
        u.email as filmmaker_email,
        (SELECT m.discount_code FROM film_festivals_submissions_maps m WHERE m.film_festivals_submission_id = fp.submission_id ORDER BY m.film_festivals_submissions_map_id DESC LIMIT 1) as coupon_code,
        (fp.commission_amount + fp.route_fee_amount + fp.route_gst_amount) as total_deductions
      FROM festival_payments fp
      LEFT JOIN users u ON fp.user_id = u.id
      LEFT JOIN individuals ind ON ind.user_id = u.id
      LEFT JOIN organizations org ON org.user_id = u.id
      LEFT JOIN projects p ON fp.project_id = p.project_id
      LEFT JOIN film_festivals_submissions sub ON fp.submission_id = sub.film_festivals_submission_id
      LEFT JOIN film_festivals_category_milestone_prices price ON sub.film_festival_category_milestone_price_id = price.film_festival_category_milestone_price_id
      LEFT JOIN film_festivals_categories cat ON price.film_festival_category_id = cat.film_festival_category_id
      WHERE ${whereClause}
      ${orderBy}
      LIMIT ? OFFSET ?
    `, [...params, perPage, offset]);

    return res.json({
      success: true,
      status: true,
      message: 'Payout data retrieved.',
      data: {
        kpis,
        bank_account: bankAccount,
        ledger: {
          data: dataRows || [],
          total,
          page,
          per_page: perPage,
          last_page: Math.ceil(total / perPage) || 1,
        },
      },
    });
  } catch (error) {
    console.error('[PayoutController] list error:', error);
    return res.status(500).json({ error: 'Failed to retrieve payout data.' });
  }
}

/**
 * GET /api/payouts/export-csv
 */
async function exportCsv(req, res) {
  try {
    const { festivalId } = await resolveFestivalId(req);

    const dataRows = await query(`
      SELECT 
        fp.*,
        COALESCE(p.title, 'Untitled Film') as film_title,
        COALESCE(cat.name, 'General Entry') as category_name,
        COALESCE(ind.name, org.name, 'Filmmaker') as filmmaker_name,
        u.email as filmmaker_email,
        (SELECT m.discount_code FROM film_festivals_submissions_maps m WHERE m.film_festivals_submission_id = fp.submission_id ORDER BY m.film_festivals_submissions_map_id DESC LIMIT 1) as coupon_code,
        (fp.commission_amount + fp.route_fee_amount + fp.route_gst_amount) as total_deductions
      FROM festival_payments fp
      LEFT JOIN users u ON fp.user_id = u.id
      LEFT JOIN individuals ind ON ind.user_id = u.id
      LEFT JOIN organizations org ON org.user_id = u.id
      LEFT JOIN projects p ON fp.project_id = p.project_id
      LEFT JOIN film_festivals_submissions sub ON fp.submission_id = sub.film_festivals_submission_id
      LEFT JOIN film_festivals_category_milestone_prices price ON sub.film_festival_category_milestone_price_id = price.film_festival_category_milestone_price_id
      LEFT JOIN film_festivals_categories cat ON price.film_festival_category_id = cat.film_festival_category_id
      WHERE fp.festival_id = ?
      ORDER BY fp.created_at DESC
      LIMIT 10000
    `, [festivalId]);

    const csvHeader = [
      'Submission ID', 'Filmmaker', 'Email', 'Film Title', 'Category', 'Currency',
      'Entry Fee', 'Coupon', 'Coupon Discount', 'Base Fee (after coupon)', 'Platform Fee', 'GST', 'Gateway Fee', 'Gateway GST',
      'Gross Amount', 'Freecomers Fee', 'Route Fee', 'Route GST',
      'Net Settled', 'Transfer ID', 'Status', 'Refund ID', 'Refund Amount', 'Reverse Transfer ID', 'Refund Reason', 'Refunded At', 'Date'
    ].join(',');

    const csvRows = (dataRows || []).map(p => [
      p.submission_id,
      `"${(p.filmmaker_name || 'N/A').replace(/"/g, '""')}"`,
      `"${(p.filmmaker_email || 'N/A').replace(/"/g, '""')}"`,
      `"${(p.film_title || 'N/A').replace(/"/g, '""')}"`,
      `"${(p.category_name || 'N/A').replace(/"/g, '""')}"`,
      p.currency || 'INR',
      p.original_fee_amount ?? p.base_fee_amount ?? 0,
      `"${(p.coupon_code || '').replace(/"/g, '""')}"`,
      p.discount_amount || 0,
      p.base_fee_amount || 0,
      p.platform_fee_amount || 0,
      p.freecomers_gst_amount || 0,
      p.gateway_fee_amount || 0,
      p.gateway_gst_amount || 0,
      p.gross_amount || 0,
      p.commission_amount || 0,
      p.route_fee_amount || 0,
      p.route_gst_amount || 0,
      p.settlement_status === 'refunded' ? 0 : p.net_settled_amount,
      p.razorpay_transfer_id || '',
      p.settlement_status === 'not_applicable' ? 'not applicable (nothing to transfer)' : (p.settlement_status || ''),
      p.refund_id || '',
      p.refund_amount || '',
      p.reverse_transfer_id || '',
      `"${(p.refund_reason || '').replace(/"/g, '""')}"`,
      p.refunded_at || '',
      p.created_at || '',
    ].join(','));

    const csvContent = [csvHeader, ...csvRows].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="Submissions_Payouts_${festivalId}_${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.send(csvContent);
  } catch (error) {
    console.error('[PayoutController] exportCsv error:', error);
    return res.status(500).json({ error: 'Failed to export CSV.' });
  }
}

/**
 * GET /api/payouts/:paymentId/receipt
 * Generate & download official Tax Invoice PDF
 */
async function getReceipt(req, res) {
  try {
    const { festivalId } = await resolveFestivalId(req);
    const paymentId = parseInt(req.params.paymentId, 10);
    if (!paymentId) {
      return res.status(400).json({ error: 'Payment ID is required.' });
    }

    const rows = await query(`
      SELECT id, festival_id, submission_id, transaction_record_id, user_id, project_id,
             currency, base_fee_amount, original_fee_amount, discount_amount, gross_amount, commission_rate, commission_amount,
             route_fee_amount, route_gst_amount, net_settled_amount,
             settlement_status, settled_at, created_at
      FROM festival_payments 
      WHERE festival_id = ? AND (id = ? OR transaction_record_id = ?)
      LIMIT 1
    `, [festivalId, paymentId, paymentId]);

    const payment = rows?.[0];
    if (!payment) {
      return res.status(404).json({ error: 'Payment record not found.' });
    }

    const cacheKey = `${festivalId}_${payment.id}_${payment.settlement_status || ''}`;
    if (pdfReceiptCache.has(cacheKey)) {
      const cached = pdfReceiptCache.get(cacheKey);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${cached.filename}"`);
      res.setHeader('Content-Length', cached.buffer.length);
      return res.end(cached.buffer);
    }

    const festRows = await query(`
      SELECT ff.film_festival_id, ff.film_festival_venue,
             e.name as festival_name,
             fba.beneficiary_name, fba.legal_entity_name, fba.email as bank_email, fba.pan_number,
             u.email as user_email,
             ind.name as individual_name,
             org.name as org_name, org.address as org_address
      FROM film_festivals ff
      LEFT JOIN events e ON e.event_id = ff.event_id
      LEFT JOIN festival_bank_accounts fba ON fba.festival_id = ff.film_festival_id
      LEFT JOIN users u ON u.id = ff.user_id
      LEFT JOIN individuals ind ON ind.user_id = ff.user_id
      LEFT JOIN organizations org ON org.id = ff.organization_id
      WHERE ff.film_festival_id = ?
      LIMIT 1
    `, [festivalId]);

    const fest = festRows?.[0] || {};

    let venueAddress = fest.film_festival_venue;
    if (Array.isArray(venueAddress)) {
      venueAddress = venueAddress.filter(Boolean).join(', ');
    } else if (typeof venueAddress === 'string') {
      try {
        const parsed = JSON.parse(venueAddress);
        if (Array.isArray(parsed)) venueAddress = parsed.filter(Boolean).join(', ');
      } catch (_) {}
    }

    const festivalName = fest.festival_name || fest.org_name || 'Film Festival';
    const festivalCode = `FC-FEST-${String(festivalId).padStart(4, '0')}`;
    const contactPerson = fest.beneficiary_name || fest.legal_entity_name || fest.individual_name || fest.org_name || 'Festival Director';
    const email = fest.bank_email || fest.user_email || '—';
    const address = venueAddress || fest.org_address || '—';
    const gstin = fest.pan_number || '—';

    const invoiceId = payment.id || paymentId;
    const invoiceNumber = `FC-FEST-${String(invoiceId).padStart(6, '0')}`;
    const invoiceDate = formatDate ? formatDate(payment.created_at || new Date()) : new Date().toLocaleDateString('en-GB');
    const settlementPeriod = getSettlementPeriod ? getSettlementPeriod(payment.settled_at || payment.created_at || new Date()) : 'Current Period';
    const paymentStatus = (payment.settlement_status || 'PENDING').toUpperCase();

    // The festival's fee after any coupon; ₹0 is a real value (100% coupon), so don't fall back on it.
    const grossAmount = parseFloat(payment.base_fee_amount ?? payment.gross_amount ?? 0);
    const commissionRate = parseFloat(payment.commission_rate ?? 0);
    const commissionAmount = payment.commission_amount !== null && payment.commission_amount !== undefined
      ? parseFloat(Number(payment.commission_amount).toFixed(2))
      : parseFloat((grossAmount * (commissionRate / 100)).toFixed(2));
    const totalInvoiceAmount = commissionAmount;

    const routeBase = grossAmount - commissionAmount;
    const routeFeeRate = 0.25;
    const routeGstRate = 18.0;
    const routeFeeAmount = parseFloat(
      (payment.route_fee_amount !== null && payment.route_fee_amount !== undefined && payment.route_gst_amount !== null && payment.route_gst_amount !== undefined)
        ? (Number(payment.route_fee_amount) + Number(payment.route_gst_amount)).toFixed(2)
        : (routeBase * (routeFeeRate / 100) * (1 + (routeGstRate / 100))).toFixed(2)
    );
    const netPayable = parseFloat(
      (payment.net_settled_amount !== null && payment.net_settled_amount !== undefined)
        ? Number(payment.net_settled_amount).toFixed(2)
        : (grossAmount - commissionAmount - routeFeeAmount).toFixed(2)
    );

    if (!generateTaxInvoicePdf) {
      return res.status(500).json({ error: 'PDF generator is not available.' });
    }

    const pdfBuffer = await generateTaxInvoicePdf({
      invoiceNumber,
      invoiceDate,
      paymentStatus,
      settlementPeriod,
      festivalName,
      festivalId: festivalCode,
      contactPerson,
      email,
      address,
      gstin,
      grossAmount,
      commissionRate,
      commissionAmount,
      totalInvoiceAmount,
      routeFeeRate,
      routeGstRate,
      routeFeeAmount,
      netPayable,
    });

    const finalBuffer = Buffer.from(pdfBuffer);
    const filename = `Tax_Invoice_${invoiceNumber}.pdf`;

    pdfReceiptCache.set(cacheKey, { filename, buffer: finalBuffer });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', finalBuffer.length);
    return res.end(finalBuffer);
  } catch (error) {
    console.error('[PayoutController] getReceipt error:', error);
    return res.status(500).json({ error: 'Failed to generate tax invoice PDF.' });
  }
}

/**
 * GET /api/payouts/by-deadline-tier
 * Gross revenue split by the deadline tier (film_festivals_milestones) each filmmaker paid under.
 * Uses the same rule as the gross revenue KPI in list(): base_fee_amount of payments that aren't refunded, so the
 * tier totals plus `unassigned` always equal the page's gross revenue. Every tier of the festival is listed, also
 * those with no payments yet. Dates are returned as YYYY-MM-DD (the stored times carry no meaning here).
 */
async function revenueByDeadlineTier(req, res) {
  try {
    const { festivalId } = await resolveFestivalId(req);
    if (!festivalId) {
      return res.json({ success: true, data: { tiers: [], unassigned: { submissions: 0, gross_amount: 0 }, total: { submissions: 0, gross_amount: 0 } } });
    }

    const tiers = await query(`
      SELECT ms.film_festival_milestone_id AS id,
             ms.name,
             DATE_FORMAT(ms.start_date, '%Y-%m-%d') AS start_date,
             DATE_FORMAT(ms.end_date, '%Y-%m-%d') AS end_date,
             COUNT(fp.id) AS submissions,
             COALESCE(SUM(fp.base_fee_amount), 0) AS gross_amount
      FROM film_festivals_milestones ms
      LEFT JOIN film_festivals_category_milestone_prices price
        ON price.film_festival_milestone_id = ms.film_festival_milestone_id
      LEFT JOIN film_festivals_submissions sub
        ON sub.film_festival_category_milestone_price_id = price.film_festival_category_milestone_price_id
      LEFT JOIN festival_payments fp
        ON fp.submission_id = sub.film_festivals_submission_id
       AND fp.festival_id = ?
       AND fp.settlement_status != 'refunded'
      WHERE ms.film_festival_id = ?
      GROUP BY ms.film_festival_milestone_id, ms.name, ms.start_date, ms.end_date
      ORDER BY ms.start_date ASC, ms.film_festival_milestone_id ASC
    `, [festivalId, festivalId]);

    // Paid submissions whose price isn't linked to one of this festival's tiers
    const unassignedRows = await query(`
      SELECT COUNT(*) AS submissions, COALESCE(SUM(fp.base_fee_amount), 0) AS gross_amount
      FROM festival_payments fp
      LEFT JOIN film_festivals_submissions sub ON sub.film_festivals_submission_id = fp.submission_id
      LEFT JOIN film_festivals_category_milestone_prices price
        ON price.film_festival_category_milestone_price_id = sub.film_festival_category_milestone_price_id
      LEFT JOIN film_festivals_milestones ms
        ON ms.film_festival_milestone_id = price.film_festival_milestone_id AND ms.film_festival_id = fp.festival_id
      WHERE fp.festival_id = ? AND fp.settlement_status != 'refunded' AND ms.film_festival_milestone_id IS NULL
    `, [festivalId]);

    const toTier = (r) => ({ ...r, submissions: Number(r.submissions) || 0, gross_amount: Number(r.gross_amount) || 0 });
    const list = tiers.map(toTier);
    const unassigned = toTier(unassignedRows[0] || {});
    const total = [...list, unassigned].reduce((t, r) => ({
      submissions: t.submissions + r.submissions,
      gross_amount: t.gross_amount + r.gross_amount,
    }), { submissions: 0, gross_amount: 0 });

    return res.json({ success: true, data: { tiers: list, unassigned, total } });
  } catch (error) {
    console.error('[PayoutController] revenueByDeadlineTier error:', error);
    return res.status(500).json({ error: 'Failed to load revenue by deadline tier.' });
  }
}

module.exports = {
  list,
  exportCsv,
  getReceipt,
  revenueByDeadlineTier,
};
