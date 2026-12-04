/**
 * Demo data for the Analytics add-on (AnalyticsPage.jsx and components/analytics/*).
 *
 * DEMO DATA, not from the database (the demo festival has almost no real submissions on dev). It tells the same
 * story as the other demo pages: the edition that is happening now (Day 1 = today) closed its submissions 40 days
 * ago, with 347 submissions and 42 films selected (as in Communications). Only raw counts live here; every total,
 * percentage, change, health label and insight is computed by the helpers below, so editing a number keeps the
 * page consistent. Money is not part of Analytics: revenue by deadline tier is on Payouts, from real payments.
 */

import { dateOfDay } from './demoSchedule';

/** Season milestones, as festival days relative to Day 1 (negative = before the festival). */
export const SEASON = {
  opens: -152,
  resultsOut: -12,
  tiers: [
    { id: 'early', name: 'Early bird', closes: -124 },
    { id: 'regular', name: 'Regular', closes: -82 },
    { id: 'late', name: 'Late', closes: -61 },
    { id: 'final', name: 'Final', closes: -40 },
  ],
};

/** Submissions per week of the season, in tier order (the weeks before each deadline peak). */
export const WEEKLY = {
  current: [12, 16, 20, 32, 18, 22, 26, 30, 38, 54, 12, 16, 26, 5, 7, 13],
  last: [9, 12, 15, 26, 14, 18, 21, 24, 30, 44, 10, 13, 20, 6, 7, 11],
  /** How many weeks fall in each tier (same order as SEASON.tiers). */
  tierWeeks: [4, 6, 3, 3],
};

export const LAST_EDITION = { submissions: 280, acceptanceRate: 0.11, returnRate: 0.29, countries: 21 };

export const SELECTED = 42;

export const RETURNING = { returning: 118, avgEditions: 2.3 };

/** Where filmmakers heard about the festival (UTM tracking + "How did you hear about us?"). */
export const SOURCES = [
  { name: 'Freecomers Discovery', count: 112 },
  { name: 'Direct link share', count: 74 },
  { name: 'Instagram', count: 48 },
  { name: 'WhatsApp', count: 28 },
  { name: 'Filmmaker referral', count: 14 },
  { name: 'Google search', count: 8 },
];

/** Submissions by country; `others` folds the long tail. */
export const COUNTRIES = [
  { name: 'India', count: 218 },
  { name: 'United States', count: 32 },
  { name: 'United Kingdom', count: 24 },
  { name: 'Germany', count: 18 },
  { name: 'France', count: 14 },
  { name: 'South Korea', count: 10, isNew: true },
  { name: 'Brazil', count: 8, isNew: true },
];
export const OTHER_COUNTRIES = { countries: 21, count: 23, newOnes: ['Nigeria'] };

/** Category counts this and last edition, and the places (films selected) in each. */
export const CATEGORIES = [
  { name: 'Short Film', current: 156, last: 122, selected: 15 },
  { name: 'Documentary', current: 62, last: 54, selected: 6 },
  { name: 'Animation', current: 54, last: 34, selected: 8 },
  { name: 'Student Film', current: 48, last: 52, selected: 8 },
  { name: 'Music Video', current: 27, last: 18, selected: 5 },
];

/** Submissions per selected film: >= healthy is Healthy, >= watchlist is Watchlist, below is Needs push. */
export const HEALTH_THRESHOLDS = { healthy: 10, watchlist: 5 };

/* ── Helpers ───────────────────────────────────────────── */

export const sum = (list, key) => list.reduce((n, x) => n + (key ? x[key] : x), 0);

/** Percentage change, rounded: +24, -8. */
export const changePct = (now, before) => (before ? Math.round(((now - before) / before) * 100) : null);

export function healthOf(category) {
  const ratio = category.selected ? category.current / category.selected : null;
  if (ratio == null) return { ratio: null, label: 'No places', tone: 'muted' };
  if (ratio >= HEALTH_THRESHOLDS.healthy) return { ratio, label: 'Healthy', tone: 'good' };
  if (ratio >= HEALTH_THRESHOLDS.watchlist) return { ratio, label: 'Watchlist', tone: 'warn' };
  return { ratio, label: 'Needs push', tone: 'bad' };
}

const fmtDate = (day) => dateOfDay(day).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const fmtShort = (day) => dateOfDay(day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** Everything the page shows, computed from the raw counts above. */
export function computeAnalytics() {
  const total = sum(WEEKLY.current);
  const lastTotal = sum(WEEKLY.last);
  const categoriesTotal = sum(CATEGORIES, 'current');
  const captured = sum(SOURCES, 'count');
  const countryCount = COUNTRIES.length + OTHER_COUNTRIES.countries;

  // Weeks: start day of each week and which tier it belongs to
  const weeks = WEEKLY.current.map((count, i) => {
    const tierIndex = WEEKLY.tierWeeks.findIndex((_, t) => i < sum(WEEKLY.tierWeeks.slice(0, t + 1)));
    const startDay = SEASON.opens + i * 7;
    return { index: i, count, last: WEEKLY.last[i] ?? 0, startDay, label: fmtShort(startDay), tier: SEASON.tiers[tierIndex]?.id };
  });
  let running = 0;
  let runningLast = 0;
  weeks.forEach((w) => { running += w.count; runningLast += w.last; w.cumulative = running; w.cumulativeLast = runningLast; });
  const peak = weeks.reduce((a, b) => (b.count > a.count ? b : a));

  const tiers = SEASON.tiers.map((t, i) => {
    const from = i === 0 ? SEASON.opens : SEASON.tiers[i - 1].closes + 1;
    const count = weeks.filter((w) => w.tier === t.id).reduce((n, w) => n + w.count, 0);
    return { ...t, from, fromLabel: fmtShort(from), closesLabel: fmtShort(t.closes), count, share: total ? count / total : 0, status: t.closes < 0 ? 'Closed' : 'Open' };
  });

  const categories = CATEGORIES.map((c) => ({ ...c, change: changePct(c.current, c.last), health: healthOf(c) }));
  const fastest = categories.reduce((a, b) => (b.change > a.change ? b : a));
  const declined = categories.reduce((a, b) => (b.change < a.change ? b : a));
  const mostCompetitive = categories.reduce((a, b) => (b.health.ratio > a.health.ratio ? b : a));

  const acceptance = total ? SELECTED / total : 0;
  const returnRate = total ? RETURNING.returning / total : 0;

  return {
    season: {
      opens: fmtDate(SEASON.opens),
      closes: fmtDate(SEASON.tiers[SEASON.tiers.length - 1].closes),
      resultsOut: fmtDate(SEASON.resultsOut),
      weeks: weeks.length,
      peak,
    },
    kpis: [
      { id: 'submissions', label: 'Total submissions', value: total.toLocaleString('en-IN'), compare: `vs ${LAST_EDITION.submissions} last edition`, change: `${changePct(total, LAST_EDITION.submissions) >= 0 ? '+' : ''}${changePct(total, LAST_EDITION.submissions)}%`, up: total >= LAST_EDITION.submissions },
      { id: 'acceptance', label: 'Acceptance rate', value: `${(acceptance * 100).toFixed(1)}%`, compare: `${SELECTED} of ${total} selected · ${(LAST_EDITION.acceptanceRate * 100).toFixed(1)}% last edition`, change: `${acceptance >= LAST_EDITION.acceptanceRate ? '+' : ''}${((acceptance - LAST_EDITION.acceptanceRate) * 100).toFixed(1)} pts`, up: acceptance >= LAST_EDITION.acceptanceRate },
      { id: 'return', label: 'Filmmaker return rate', value: `${Math.round(returnRate * 100)}%`, compare: `${RETURNING.returning} returning · ${total - RETURNING.returning} first-time · avg ${RETURNING.avgEditions} editions`, change: `${returnRate >= LAST_EDITION.returnRate ? '+' : ''}${Math.round((returnRate - LAST_EDITION.returnRate) * 100)} pts vs ${Math.round(LAST_EDITION.returnRate * 100)}%`, up: returnRate >= LAST_EDITION.returnRate },
      { id: 'countries', label: 'Countries reached', value: String(countryCount), compare: `vs ${LAST_EDITION.countries} last edition`, change: `${countryCount - LAST_EDITION.countries >= 0 ? '+' : ''}${countryCount - LAST_EDITION.countries} countries`, up: countryCount >= LAST_EDITION.countries },
    ],
    sources: { list: SOURCES.map((s) => ({ ...s, share: total ? s.count / total : 0 })), captured, total, top: SOURCES.reduce((a, b) => (b.count > a.count ? b : a)) },
    countries: {
      list: [...COUNTRIES, { name: `${OTHER_COUNTRIES.countries} other countries`, count: OTHER_COUNTRIES.count, other: true }],
      max: Math.max(...COUNTRIES.map((c) => c.count), OTHER_COUNTRIES.count),
      newOnes: [...COUNTRIES.filter((c) => c.isNew).map((c) => c.name), ...OTHER_COUNTRIES.newOnes],
      total: sum(COUNTRIES, 'count') + OTHER_COUNTRIES.count,
      countryCount,
    },
    categories: { list: categories, total: categoriesTotal, lastTotal: sum(CATEGORIES, 'last'), selected: sum(CATEGORIES, 'selected'), fastest, declined, mostCompetitive },
    weeks,
    tiers,
    totals: { current: total, last: lastTotal },
  };
}

/** Rows for "Export CSV", per tab. */
export function csvRows(tab, a) {
  if (tab === 'growth') {
    return [
      ['Section', 'Item', 'This edition', 'Last edition', 'Change / note'],
      ...a.kpis.map((k) => ['Headline', k.label, k.value, '', `${k.change} (${k.compare})`]),
      ...a.sources.list.map((s) => ['Submission source', s.name, s.count, '', `${Math.round(s.share * 100)}% of all submissions`]),
      ...a.countries.list.map((c) => ['Geographic reach', c.name, c.count, '', c.isNew ? 'New this edition' : '']),
      ...a.categories.list.map((c) => ['Category insights', c.name, c.current, c.last, `${c.change > 0 ? '+' : ''}${c.change}% · ${c.selected} selected · ${c.health.ratio.toFixed(1)}:1 ${c.health.label}`]),
    ];
  }
  return [
    ['Week starting', 'Tier', 'Submissions', 'Cumulative', 'Last edition (same week)', 'Last edition cumulative'],
    ...a.weeks.map((w) => [w.label, a.tiers.find((t) => t.id === w.tier)?.name || '', w.count, w.cumulative, w.last, w.cumulativeLast]),
    [],
    ['Deadline tier', 'Dates', 'Submissions', 'Share', 'Status', ''],
    ...a.tiers.map((t) => [t.name, `${t.fromLabel} – ${t.closesLabel}`, t.count, `${Math.round(t.share * 100)}%`, t.status, '']),
  ];
}
