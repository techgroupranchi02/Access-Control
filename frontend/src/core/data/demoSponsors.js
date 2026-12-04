/**
 * Demo sponsors and their deliverables for the Sponsors page (SponsorsPage.jsx).
 *
 * DEMO DATA, not from the database (the page's API, GET /api/sponsors, has nothing for the demo festival).
 * Sponsor names are fictional on purpose, so the demo never suggests a deal with a real company.
 * Deliverables tie into the demo schedule (showId) and team (owner, from demoTasks.js); due days are relative
 * festival days (Day 1 = the day the page is opened; negative = before the festival), so overdue is live.
 * Changes are kept in memory for the session (getDemoSponsors / saveDemoSponsors); a reload starts again.
 */

import { dateOfDay, minutesOf } from './demoSchedule';

/** Money display for the demo festival (an Indian festival, so rupees). */
export const DEMO_CURRENCY = { code: 'INR', locale: 'en-IN' };

export const SPONSOR_TIERS = ['Title', 'Presenting', 'Gold', 'Silver', 'Community'];
export const DELIVERABLE_STATUSES = ['To Do', 'In Progress', 'Done'];
export const DELIVERABLE_CATEGORIES = ['Branding', 'Hospitality', 'Ceremony', 'Digital', 'Print', 'Programming', 'Venue', 'Tech'];

/** due: { day (festival day, 0 = Day 1, negative = before), time "HH:MM" }; showId links to demoSchedule. */
const INITIAL_SPONSORS = [
  {
    id: 'sp1', name: 'Meridian Bank', tier: 'Title', contact: 'Rohit Sharma', email: 'rohit.sharma@meridianbank.example',
    committed: 4000000, received: 2500000,
    deliverables: [
      { id: 'dl1', title: 'Logo on the Main Auditorium screen before every show', category: 'Branding', due: { day: 0, time: '09:30' }, owner: 'u5', status: 'Done', showId: 'd1-1' },
      { id: 'dl2', title: 'Title branding on delegate badges', category: 'Print', due: { day: -7, time: '18:00' }, owner: 'u6', status: 'Done' },
      { id: 'dl3', title: 'Sponsor table at the Opening Night Gala', category: 'Hospitality', due: { day: 0, time: '19:30' }, owner: 'u4', status: 'In Progress', showId: 'd1-5' },
      { id: 'dl4', title: 'Four social posts tagging the bank', category: 'Digital', due: { day: 3, time: '12:00' }, owner: 'u3', status: 'In Progress' },
      { id: 'dl5', title: 'Present the Best Feature award at the Awards Gala', category: 'Ceremony', due: { day: 3, time: '19:00' }, owner: 'u2', status: 'To Do', showId: 'd4-5' },
    ],
  },
  {
    id: 'sp2', name: 'ShowPass', tier: 'Presenting', contact: 'Ananya Kapoor', email: 'ananya@showpass.example',
    committed: 2500000, received: 2500000,
    deliverables: [
      { id: 'dl6', title: 'ShowPass branding on the ticketing page', category: 'Digital', due: { day: -10, time: '12:00' }, owner: 'u3', status: 'Done' },
      { id: 'dl7', title: '“Presented by” slide before Blue Hour', category: 'Branding', due: { day: 0, time: '11:15' }, owner: 'u3', status: 'Done', showId: 'd1-2' },
      { id: 'dl8', title: 'Name the Audience Choice award', category: 'Ceremony', due: { day: 3, time: '15:00' }, owner: 'u2', status: 'To Do', showId: 'd4-5' },
    ],
  },
  {
    id: 'sp3', name: 'Lumen Studios', tier: 'Gold', contact: 'Karthik Rao', email: 'karthik@lumenstudios.example',
    committed: 1200000, received: 600000,
    deliverables: [
      { id: 'dl9', title: 'Logo on the festival trailer', category: 'Branding', due: { day: -3, time: '17:00' }, owner: 'u3', status: 'In Progress' },
      { id: 'dl10', title: 'Co-host the Pitch Lab and give a development grant', category: 'Programming', due: { day: 1, time: '10:30' }, owner: 'u2', status: 'To Do', showId: 'd2-6' },
    ],
  },
  {
    id: 'sp4', name: 'Aperture Optics', tier: 'Gold', contact: 'Meera Joshi', email: 'meera@apertureoptics.example',
    committed: 1000000, received: 1000000,
    deliverables: [
      { id: 'dl11', title: 'Camera experience booth in the foyer', category: 'Venue', due: { day: 0, time: '10:00' }, owner: 'u5', status: 'Done' },
      { id: 'dl12', title: 'Lenses and gear for the Documentary Masterclass', category: 'Tech', due: { day: 2, time: '13:30' }, owner: 'u3', status: 'To Do', showId: 'd3-3' },
    ],
  },
  {
    id: 'sp5', name: 'Monsoon Tea Co.', tier: 'Silver', contact: 'Sanjay Menon', email: 'sanjay@monsoontea.example',
    committed: 500000, received: 0,
    deliverables: [
      { id: 'dl13', title: 'Tea stall by the Outdoor Screen', category: 'Hospitality', due: { day: 0, time: '12:00' }, owner: 'u1', status: 'To Do', showId: 'd1-10' },
      { id: 'dl14', title: 'Tasting corner on Documentary Day', category: 'Hospitality', due: { day: 2, time: '09:30' }, owner: 'u1', status: 'To Do' },
    ],
  },
];

let current = null;

export function getDemoSponsors() {
  if (!current) current = INITIAL_SPONSORS.map((s) => ({ ...s, deliverables: s.deliverables.map((d) => ({ ...d, due: { ...d.due } })) }));
  return current;
}

export function saveDemoSponsors(sponsors) {
  current = sponsors;
}

/** "₹40,00,000" in the demo currency. */
export function formatMoney(amount) {
  return new Intl.NumberFormat(DEMO_CURRENCY.locale, { style: 'currency', currency: DEMO_CURRENCY.code, maximumFractionDigits: 0 }).format(amount || 0);
}

/** When a deliverable is due, as a Date (Day 1 = `today`). */
export function deliverableDue(d, today = new Date()) {
  const date = dateOfDay(d.due.day, today);
  const m = minutesOf(d.due.time || '12:00');
  date.setHours(Math.floor(m / 60), m % 60, 0, 0);
  return date;
}

/** 'overdue' | 'soon' (within 24 hours) | null, for deliverables not done. */
export function deliverableState(d, now = new Date()) {
  if (d.status === 'Done') return null;
  const diff = deliverableDue(d, now).getTime() - now.getTime();
  if (diff < 0) return 'overdue';
  if (diff <= 24 * 60 * 60 * 1000) return 'soon';
  return null;
}

/** { total, done, overdue } for a sponsor. */
export function sponsorProgress(sponsor, now = new Date()) {
  const total = sponsor.deliverables.length;
  const done = sponsor.deliverables.filter((d) => d.status === 'Done').length;
  const overdue = sponsor.deliverables.filter((d) => deliverableState(d, now) === 'overdue').length;
  return { total, done, overdue };
}
