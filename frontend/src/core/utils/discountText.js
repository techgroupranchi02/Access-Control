/**
 * Shared text helpers for Discount & Waiver (DiscountsPage.jsx and DiscountFormPage.jsx).
 */

export const LOCKED_NOTE = 'This coupon has been used, so only its label, note, invite text, dates, maximum uses, assigned emails and status can change.';

export const errorOf = (err, fallback) => err?.response?.data?.error || fallback;

export const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

/** "4 Dec 2026" from "2026-12-04" (a calendar date, no time zone shift). */
export const dayLabel = (ymd) => {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const dateLabel = (value) => (value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export const discountLabel = (c) => (c.discount_type === 'percentage'
  ? `${Number(c.discount_value)}%${c.max_discount_amount ? ` (max ${money(c.max_discount_amount)})` : ''}`
  : money(c.discount_value));

export const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** "50% off the entry fee (up to ₹500)", "₹200 off the entry fee", "100% off the entry fee". */
export function offerText(c) {
  if (c.discount_type === 'fixed') return `${money(c.discount_value)} off the entry fee`;
  const cap = c.max_discount_amount ? ` (up to ${money(c.max_discount_amount)})` : '';
  return `${Number(c.discount_value)}% off the entry fee${cap}`;
}

/**
 * The default invite text for a coupon: what it gives, the code, dates, scope and how to use it.
 * `coupon` needs category_ids / milestone_ids / emails (GET /api/discounts/:id or the form draft);
 * `options` is GET /api/discounts/options (names and the festival's Freecomers page).
 */
export function defaultInviteText(coupon, options) {
  const festival = options?.festival?.name || 'our festival';
  const names = (ids, items) => (items || []).filter((x) => (ids || []).map(Number).includes(Number(x.id))).map((x) => x.name);
  const cats = names(coupon.category_ids, options?.categories);
  const mils = names(coupon.milestone_ids, options?.milestones);
  const lines = [
    'Hello,',
    '',
    `Here is a coupon for ${festival} on Freecomers: ${offerText(coupon)}.`,
    '',
    `Coupon code: ${coupon.code}`,
  ];
  if (coupon.starts_on && coupon.ends_on) lines.push(`Valid from ${dayLabel(coupon.starts_on)} to ${dayLabel(coupon.ends_on)}`);
  if (cats.length) lines.push(`Categories: ${cats.join(', ')}`);
  if (mils.length) lines.push(`Deadlines: ${mils.join(', ')}`);
  lines.push('', `To use it, sign in to Freecomers with your Filmmaker account, add your film to ${festival}${options?.festival?.url ? ` (${options.festival.url})` : ''}, and enter the code in the Coupons box on the cart or checkout page. One use covers one film.`);
  if (coupon.audience === 'assigned') lines.push('The code works only for the Freecomers Filmmaker account with this email address.');
  if (coupon.discount_type === 'percentage' && Number(coupon.discount_value) === 100) {
    lines.push('The festival entry fee becomes ₹0; the Freecomers platform fee still applies.');
  }
  lines.push('', 'Regards,', `${festival} team`);
  return lines.join('\n');
}
