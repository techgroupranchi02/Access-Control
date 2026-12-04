/**
 * The Dashboard's festival overview for demo festivals (DashboardPage.jsx, shown when the festival config says
 * demo.dashboard, ADR 0011).
 *
 * DEMO DATA, but nothing is stored here: every number, alert and list is computed from the session stores the other
 * demo pages use (Schedule, Tasks Board, Guests, Sponsors, Communications). So an edit made on one of those pages
 * this session shows up here too. The Submissions pipeline comes from GET /api/submissions in the page itself.
 * Day 1 is today, as on the other demo pages.
 */

import { DEMO_DAYS, DEMO_VENUES, SHOW_TYPES, getDemoShows, showsForDay, findConflicts, isOverCapacity, minutesOf, dateOfDay } from './demoSchedule';
import { getDemoTasks, dueState, dueDate, memberById } from './demoTasks';
import { getDemoGuests, arrivalOf } from './demoGuests';
import { getDemoSponsors, deliverableState, deliverableDue, formatMoney } from './demoSponsors';
import { getComms, atKey } from './demoComms';

const venueName = (id) => DEMO_VENUES.find((v) => v.id === id)?.name || id;
const minutesNow = (now) => now.getHours() * 60 + now.getMinutes();
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listNames = (items, max = 2) => (items.length <= max ? items.join(', ') : `${items.slice(0, max).join(', ')} and ${items.length - max} more`);

/** Today's festival day (0-based): Day 1 is the day the page is opened, so it is always 0 in the demo. */
const TODAY = 0;

/** Where each show stands at `now`: past, now (playing) or upcoming. */
function showState(show, now) {
  const m = minutesNow(now);
  if (minutesOf(show.end) <= m) return 'past';
  if (minutesOf(show.start) <= m) return 'now';
  return 'upcoming';
}

/** Alerts, most serious first. tone: danger | warning; to: the page that fixes it. */
function buildAlerts({ todayShows, tasks, guests, sponsors, now }) {
  const alerts = [];

  findConflicts(todayShows, DEMO_VENUES).forEach((c) => {
    if (c.kind === 'guest') {
      alerts.push({
        id: c.id, tone: 'danger', to: '/schedule',
        title: `${c.guest.name} lands after “${c.show.title}” starts`,
        detail: `Arrives ${c.guest.arrives}${c.guest.flight ? ` (${c.guest.flight})` : ''}; the show starts ${c.show.start} in ${venueName(c.show.venue)}.${c.suggestion ? ` Suggested slot: ${c.suggestion.venue.name} ${c.suggestion.start}.` : ''}`,
        action: 'Fix on Schedule',
      });
    } else {
      alerts.push({ id: c.id, tone: 'danger', to: '/schedule', title: `“${c.show.title}” and “${c.other.title}” overlap`, detail: `Both in ${venueName(c.show.venue)}: ${c.show.start}–${c.show.end} and ${c.other.start}–${c.other.end}.`, action: 'Fix on Schedule' });
    }
  });

  todayShows.filter((s) => isOverCapacity(s, DEMO_VENUES)).forEach((s) => {
    const venue = DEMO_VENUES.find((v) => v.id === s.venue);
    alerts.push({ id: `cap-${s.id}`, tone: 'warning', to: '/schedule', title: `“${s.title}” may not fit ${venue.name}`, detail: `About ${s.expected} expected for ${venue.seats} seats at ${s.start}.`, action: 'Open Schedule' });
  });

  const overdue = tasks.filter((t) => dueState(t, now) === 'overdue');
  if (overdue.length) {
    alerts.push({ id: 'tasks-overdue', tone: 'danger', to: '/tasks', title: `${plural(overdue.length, 'task')} overdue`, detail: listNames(overdue.map((t) => t.title)), action: 'Open Tasks Board' });
  }
  const unassigned = tasks.filter((t) => t.status !== 'Done' && !t.assignees.length && t.due.day === TODAY);
  if (unassigned.length) {
    alerts.push({ id: 'tasks-unassigned', tone: 'warning', to: '/tasks', title: `${plural(unassigned.length, 'task')} due today with nobody on ${unassigned.length === 1 ? 'it' : 'them'}`, detail: listNames(unassigned.map((t) => t.title)), action: 'Assign on Tasks Board' });
  }

  const noPickup = guests.filter((g) => arrivalOf(g).day === TODAY && !g.pickup && !['Arrived', 'Checked in'].includes(g.status) && !/road/i.test(arrivalOf(g).flight || ''));
  noPickup.forEach((g) => {
    const a = arrivalOf(g);
    alerts.push({ id: `pickup-${g.id}`, tone: 'warning', to: '/guests', title: `No pickup for ${g.name}`, detail: `${g.role}, arriving ${a.time}${a.flight ? ` on ${a.flight}` : ''}${a.from ? ` from ${a.from}` : ''}.`, action: 'Open Guests' });
  });

  const unconfirmed = guests.filter((g) => g.status === 'Invited' && arrivalOf(g).day <= TODAY + 3);
  if (unconfirmed.length) {
    alerts.push({ id: 'guests-unconfirmed', tone: 'warning', to: '/guests', title: `${plural(unconfirmed.length, 'guest')} still to confirm travel`, detail: unconfirmed.map((g) => `${g.name} (Day ${arrivalOf(g).day + 1})`).join(', '), action: 'Open Guests' });
  }

  const lateDeliverables = sponsors.flatMap((s) => s.deliverables.filter((d) => deliverableState(d, now) === 'overdue').map((d) => ({ ...d, sponsor: s.name })));
  if (lateDeliverables.length) {
    alerts.push({ id: 'sponsor-overdue', tone: 'danger', to: '/sponsors', title: `${plural(lateDeliverables.length, 'sponsor deliverable')} overdue`, detail: listNames(lateDeliverables.map((d) => `${d.sponsor}: ${d.title}`)), action: 'Open Sponsors' });
  }

  const rank = { danger: 0, warning: 1 };
  return alerts.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

/** Everything the Dashboard shows, at `now`. */
export function computeDashboard(now = new Date()) {
  const shows = getDemoShows();
  const tasks = getDemoTasks();
  const guests = getDemoGuests();
  const sponsors = getDemoSponsors();
  const comms = getComms();

  const day = DEMO_DAYS.find((d) => d.index === TODAY) || DEMO_DAYS[0];
  const todayShows = showsForDay(shows, TODAY).map((s) => ({ ...s, venueName: venueName(s.venue), typeLabel: SHOW_TYPES[s.type] || s.type, state: showState(s, now) }));
  const playing = todayShows.filter((s) => s.state === 'now');
  const upcoming = todayShows.filter((s) => s.state === 'upcoming');
  const usedVenues = new Set(todayShows.map((s) => s.venue));
  const seats = todayShows.reduce((n, s) => n + (DEMO_VENUES.find((v) => v.id === s.venue)?.seats || 0), 0);
  const filmsToday = todayShows.filter((s) => s.type === 'screening' || s.type === 'shorts').length;

  // Guests arriving today and tomorrow, by time
  const arrivals = guests
    .map((g) => ({ ...g, arrivalNow: arrivalOf(g), pickupName: memberById(g.pickup)?.name || null }))
    .filter((g) => g.arrivalNow.day >= TODAY && g.arrivalNow.day <= TODAY + 1)
    .sort((a, b) => atKey(a.arrivalNow) - atKey(b.arrivalNow));
  const onSite = guests.filter((g) => ['Arrived', 'Checked in'].includes(g.status)).length;
  const arrivingToday = arrivals.filter((g) => g.arrivalNow.day === TODAY);

  // Tasks
  const open = tasks.filter((t) => t.status !== 'Done');
  const dueToday = tasks.filter((t) => t.due.day === TODAY);
  const byStatus = ['To Do', 'In Progress', 'Done'].map((status) => ({ status, count: tasks.filter((t) => t.status === status).length }));
  const nextTasks = open
    .slice()
    .sort((a, b) => dueDate(a, now) - dueDate(b, now))
    .slice(0, 5)
    .map((t) => ({ ...t, state: dueState(t, now), people: t.assignees.map((id) => memberById(id)?.name).filter(Boolean) }));

  // Sponsors
  const committed = sponsors.reduce((n, s) => n + s.committed, 0);
  const received = sponsors.reduce((n, s) => n + s.received, 0);
  const deliverables = sponsors.flatMap((s) => s.deliverables.map((d) => ({ ...d, sponsor: s.name, tier: s.tier })));
  const nextDeliverables = deliverables
    .filter((d) => d.status !== 'Done')
    .sort((a, b) => deliverableDue(a, now) - deliverableDue(b, now))
    .slice(0, 4)
    .map((d) => ({ ...d, state: deliverableState(d, now) }));

  // Communications: today's activity
  const postsToday = comms.posts.filter((p) => p.status === 'published' && p.at?.day === TODAY);
  const scheduledPosts = comms.posts.filter((p) => p.status === 'scheduled').sort((a, b) => atKey(a.at) - atKey(b.at));
  const drafts = comms.announcements.filter((a) => a.status === 'draft');
  const autoToday = comms.templates.filter((t) => t.auto && t.lastSent?.day === TODAY);

  return {
    day: { number: TODAY + 1, of: DEMO_DAYS.length, theme: day.theme, date: dateOfDay(TODAY, now) },
    headline: [
      {
        id: 'shows', label: 'On today', value: String(todayShows.length),
        compare: `${plural(filmsToday, 'screening')} · ${plural(usedVenues.size, 'venue')} · ${seats.toLocaleString('en-IN')} seats`,
        note: playing.length ? `Now: ${playing.map((s) => s.title).join(', ')}` : upcoming[0] ? `Next: ${upcoming[0].title} at ${upcoming[0].start}` : 'All of today’s shows are over',
      },
      {
        id: 'guests', label: 'Guests', value: String(arrivingToday.length),
        compare: `arriving today · ${onSite} already here`,
        note: `${plural(arrivingToday.filter((g) => !g.pickup && !['Arrived', 'Checked in'].includes(g.status) && !/road/i.test(g.arrivalNow.flight || '')).length, 'pickup')} to arrange`,
      },
      {
        id: 'tasks', label: 'Tasks due today', value: String(dueToday.filter((t) => t.status !== 'Done').length),
        compare: `open of ${dueToday.length} · ${dueToday.filter((t) => t.status === 'Done').length} done`,
        note: `${open.filter((t) => dueState(t, now) === 'overdue').length} overdue across the festival`,
      },
      {
        id: 'sponsors', label: 'Sponsorship received', value: formatMoney(received),
        compare: `of ${formatMoney(committed)} committed · ${committed ? Math.round((received / committed) * 100) : 0}%`,
        note: `${deliverables.filter((d) => d.status === 'Done').length} of ${deliverables.length} deliverables done`,
      },
    ],
    alerts: buildAlerts({ todayShows, tasks, guests, sponsors, now }),
    programme: todayShows,
    arrivals,
    tasks: { byStatus, total: tasks.length, next: nextTasks },
    sponsors: { committed, received, share: committed ? received / committed : 0, list: sponsors.map((s) => ({ id: s.id, name: s.name, tier: s.tier, committed: s.committed, received: s.received })), next: nextDeliverables },
    comms: { postsToday, scheduledPosts, drafts, autoToday, reach: postsToday.reduce((n, p) => n + (p.views || 0), 0) },
  };
}

export { formatMoney };
