/**
 * Demo festival programme for the Schedule page (Tasks › Schedule, CalendarPage.jsx).
 *
 * DEMO DATA, not from the database. It exists so the timeline can be shown before the page is wired to the
 * festival's real shows (screening_blocks, edited in Settings › Audience › Screenings). To go live, replace
 * DEMO_DAYS / DEMO_VENUES / DEMO_SHOWS with data from the API; the helpers below work on any data of this shape.
 *
 * Nothing derived is written here: counts, the day's hour range, conflicts and suggested fixes are all computed.
 * Dates are relative: Day 1 is the day the page is opened, so the dates and the "Now" line always look current.
 */

export const DEMO_DAYS = [
  { index: 0, theme: 'Opening Night' },
  { index: 1, theme: 'Indie Showcase' },
  { index: 2, theme: 'Documentary Day' },
  { index: 3, theme: 'Awards Gala' },
];

export const DEMO_VENUES = [
  { id: 'main', name: 'Main Auditorium', seats: 480 },
  { id: 'indie', name: 'Indie Room', seats: 120 },
  { id: 'outdoor', name: 'Outdoor Screen', seats: 300 },
];

/** Show types and how they read on screen. */
export const SHOW_TYPES = {
  screening: 'Screening',
  shorts: 'Shorts block',
  ceremony: 'Ceremony',
  panel: 'Panel / talk',
};

/**
 * Shows. Times are festival wall-clock "HH:MM"; `guests[].arrives` is on the show's day.
 * A guest who arrives after the show starts is a conflict (see findConflicts).
 * `expected` (optional) is the expected audience; more than the venue's seats is a capacity issue.
 */
export const DEMO_SHOWS = [
  // Day 1 · Opening Night
  { id: 'd1-1', day: 0, venue: 'main', start: '10:00', end: '11:00', type: 'ceremony', title: 'Opening Ceremony', synopsis: 'Welcome address, lamp lighting and the festival trailer premiere.', category: 'Ceremony' },
  { id: 'd1-2', day: 0, venue: 'main', start: '11:30', end: '13:15', type: 'screening', title: 'Blue Hour + Q&A', director: 'Tanvi Shah', runtime: 94, category: 'Feature · Drama', synopsis: 'Two estranged sisters drive across the Deccan to scatter their father’s ashes.', guests: [{ name: 'Tanvi Shah', role: 'Director', arrives: '08:30', flight: '6E 512' }] },
  { id: 'd1-3', day: 0, venue: 'main', start: '14:30', end: '16:00', type: 'screening', title: 'Voices Unheard', director: 'Maya Singh', runtime: 82, category: 'Documentary', synopsis: 'Sign-language poets of Kolkata take their work to the stage.' },
  { id: 'd1-4', day: 0, venue: 'main', start: '17:30', end: '19:15', type: 'screening', title: 'The Long Walk', director: 'Deepa Rao', runtime: 98, category: 'Feature · Drama', synopsis: 'A migrant worker walks home 900 km during the lockdown.', guests: [{ name: 'Deepa Rao', role: 'Director', arrives: '19:00', flight: 'AI 302' }] },
  { id: 'd1-5', day: 0, venue: 'main', start: '20:30', end: '22:00', type: 'ceremony', title: 'Opening Night Gala', synopsis: 'Red carpet, jury introductions and the opening night reception.', category: 'Ceremony' },
  { id: 'd1-6', day: 0, venue: 'indie', start: '11:30', end: '12:45', type: 'screening', title: 'Paper Moon', director: 'Kiran Das', runtime: 68, category: 'Feature · Animation', synopsis: 'A paper-cut fable about a girl who mails letters to the moon.' },
  { id: 'd1-7', day: 0, venue: 'indie', start: '14:30', end: '15:45', type: 'screening', title: 'The Red Bicycle', director: 'Rahul Jain', runtime: 71, category: 'Feature · Children', synopsis: 'A boy in Jaipur saves for a bicycle one coin at a time.' },
  { id: 'd1-8', day: 0, venue: 'indie', start: '17:30', end: '18:45', type: 'panel', title: 'Industry Panel: Financing Indie Film', synopsis: 'Producers and platform buyers on grants, co-productions and pre-sales.', category: 'Panel', guests: [{ name: 'Meera Pillai', role: 'Producer', arrives: '13:00', flight: 'UK 815' }] },
  { id: 'd1-9', day: 0, venue: 'indie', start: '19:00', end: '20:30', type: 'screening', title: 'Dust & Dreams', director: 'Fatima Ali', runtime: 84, category: 'Feature · Drama', synopsis: 'A wrestler from Haryana fights for a place on the national team.', expected: 260 },
  { id: 'd1-10', day: 0, venue: 'outdoor', start: '20:30', end: '22:15', type: 'screening', title: 'Blue Hour (Repeat)', director: 'Tanvi Shah', runtime: 94, category: 'Feature · Drama', synopsis: 'Open-air repeat of the opening feature.' },
  { id: 'd1-11', day: 0, venue: 'outdoor', start: '22:30', end: '23:30', type: 'shorts', title: 'Late Night Shorts', runtime: 58, category: 'Shorts · Genre', synopsis: 'Six horror and sci-fi shorts under the stars.' },

  // Day 2 · Indie Showcase
  { id: 'd2-1', day: 1, venue: 'main', start: '10:00', end: '11:30', type: 'shorts', title: 'Indie Shorts: Block A', runtime: 86, category: 'Shorts', synopsis: 'Seven debut shorts from first-time filmmakers.' },
  { id: 'd2-2', day: 1, venue: 'main', start: '12:00', end: '13:45', type: 'screening', title: 'Salt & Smoke', director: 'Arjun Mehta', runtime: 96, category: 'Feature · Thriller', synopsis: 'A Goa fisherman is pulled into a smuggling ring.', guests: [{ name: 'Arjun Mehta', role: 'Director', arrives: '09:00', flight: 'SG 144' }] },
  { id: 'd2-3', day: 1, venue: 'main', start: '14:30', end: '16:10', type: 'screening', title: 'Monsoon Letters', director: 'Neha Kapoor', runtime: 92, category: 'Feature · Romance', synopsis: 'Pen pals across Kerala and Assam meet after twenty years.' },
  { id: 'd2-4', day: 1, venue: 'main', start: '16:30', end: '17:30', type: 'panel', title: 'Filmmakers in Conversation', synopsis: 'This year’s indie directors on making films without a studio.', category: 'Panel' },
  { id: 'd2-5', day: 1, venue: 'main', start: '18:00', end: '19:50', type: 'screening', title: 'The Quiet Hours', director: 'Sameer Khan', runtime: 105, category: 'Feature · Drama', synopsis: 'A night-shift nurse and a sleepless city.' },
  { id: 'd2-6', day: 1, venue: 'indie', start: '10:30', end: '12:30', type: 'panel', title: 'Pitch Lab', synopsis: 'Eight projects pitch to a panel of producers.', category: 'Workshop' },
  { id: 'd2-7', day: 1, venue: 'indie', start: '13:00', end: '14:20', type: 'screening', title: 'Small Town Static', director: 'Ritu Nair', runtime: 74, category: 'Feature · Comedy', synopsis: 'A pirate radio station shakes up a sleepy hill town.' },
  { id: 'd2-8', day: 1, venue: 'indie', start: '15:00', end: '16:15', type: 'screening', title: 'Paper Moon (Repeat)', director: 'Kiran Das', runtime: 68, category: 'Feature · Animation', synopsis: 'Second screening of the paper-cut fable.' },
  { id: 'd2-9', day: 1, venue: 'indie', start: '17:00', end: '18:30', type: 'shorts', title: 'Indie Shorts: Block B', runtime: 84, category: 'Shorts', synopsis: 'Six shorts on family, home and leaving.' },
  { id: 'd2-10', day: 1, venue: 'outdoor', start: '19:30', end: '21:10', type: 'screening', title: 'Under the Neem Tree', director: 'Vikram Bose', runtime: 95, category: 'Feature · Drama', synopsis: 'Three generations argue over the family tree, literally.' },
  { id: 'd2-11', day: 1, venue: 'outdoor', start: '21:30', end: '23:00', type: 'screening', title: 'Midnight Rickshaw', director: 'Ananya Rao', runtime: 81, category: 'Feature · Comedy', synopsis: 'One rickshaw, one night, five passengers.' },

  // Day 3 · Documentary Day
  { id: 'd3-1', day: 2, venue: 'main', start: '10:00', end: '11:35', type: 'screening', title: 'The River Remembers', director: 'Leela Menon', runtime: 88, category: 'Documentary', synopsis: 'Communities along the Periyar, a decade after the floods.' },
  { id: 'd3-2', day: 2, venue: 'main', start: '12:00', end: '13:20', type: 'screening', title: 'Mill Workers', director: 'Imran Qureshi', runtime: 76, category: 'Documentary', synopsis: 'The last textile mill in Mumbai’s Girangaon.', guests: [{ name: 'Imran Qureshi', role: 'Director', arrives: '10:15', flight: 'AI 619' }] },
  { id: 'd3-3', day: 2, venue: 'main', start: '14:00', end: '15:30', type: 'panel', title: 'Documentary Masterclass', synopsis: 'Access, ethics and story in non-fiction filmmaking.', category: 'Masterclass', guests: [{ name: 'Priya Raman', role: 'Speaker', arrives: '11:00', flight: '6E 203' }] },
  { id: 'd3-4', day: 2, venue: 'main', start: '16:00', end: '17:45', type: 'screening', title: 'Last Light in Leh', director: 'Tenzin Dorje', runtime: 98, category: 'Documentary', synopsis: 'A winter with the last nomadic herders of Changthang.' },
  { id: 'd3-5', day: 2, venue: 'main', start: '18:30', end: '20:00', type: 'screening', title: 'Ground Zero Diaries', director: 'Kavya Iyer', runtime: 85, category: 'Documentary', synopsis: 'Reporters on India’s climate front lines.' },
  { id: 'd3-6', day: 2, venue: 'indie', start: '10:30', end: '11:45', type: 'screening', title: 'Archive Fever', director: 'Sunil Varma', runtime: 70, category: 'Documentary', synopsis: 'Restoring a lost 1970s Malayalam film reel by reel.' },
  { id: 'd3-7', day: 2, venue: 'indie', start: '12:30', end: '13:30', type: 'panel', title: 'Ethics of the Lens', synopsis: 'Consent and representation when filming real lives.', category: 'Panel' },
  { id: 'd3-8', day: 2, venue: 'indie', start: '14:00', end: '15:30', type: 'screening', title: 'Voices Unheard (Repeat)', director: 'Maya Singh', runtime: 82, category: 'Documentary', synopsis: 'Second screening.' },
  { id: 'd3-9', day: 2, venue: 'indie', start: '16:00', end: '17:15', type: 'screening', title: 'Tea Garden Songs', director: 'Mitali Das', runtime: 72, category: 'Documentary', synopsis: 'Work songs of Assam’s tea pickers.' },
  { id: 'd3-10', day: 2, venue: 'outdoor', start: '19:00', end: '20:25', type: 'screening', title: 'Salt Pan Stories', director: 'Hari Patel', runtime: 79, category: 'Documentary', synopsis: 'A season in the salt pans of the Little Rann.' },
  { id: 'd3-11', day: 2, venue: 'outdoor', start: '20:45', end: '22:15', type: 'shorts', title: 'Night Docs: Shorts', runtime: 84, category: 'Shorts · Documentary', synopsis: 'Five short documentaries under the stars.' },

  // Day 4 · Awards Gala
  { id: 'd4-1', day: 3, venue: 'main', start: '10:00', end: '11:40', type: 'screening', title: 'Audience Choice Encore', director: 'Tanvi Shah', runtime: 94, category: 'Feature · Drama', synopsis: 'Encore of the film with the most audience votes so far.' },
  { id: 'd4-2', day: 3, venue: 'main', start: '12:00', end: '13:45', type: 'screening', title: 'The Long Walk (Repeat)', director: 'Deepa Rao', runtime: 98, category: 'Feature · Drama', synopsis: 'Second screening, with the director in attendance.' },
  { id: 'd4-3', day: 3, venue: 'main', start: '14:30', end: '15:30', type: 'panel', title: 'Jury in Conversation', synopsis: 'The jury on what they looked for this year.', category: 'Panel' },
  { id: 'd4-4', day: 3, venue: 'main', start: '16:30', end: '18:20', type: 'screening', title: 'Closing Film: Homecoming', director: 'Aisha Siddiqui', runtime: 104, category: 'Feature · Drama', synopsis: 'A soldier returns to a village that has moved on without him.', guests: [{ name: 'Aisha Siddiqui', role: 'Director', arrives: '14:00', flight: 'AI 865' }] },
  { id: 'd4-5', day: 3, venue: 'main', start: '19:00', end: '21:00', type: 'ceremony', title: 'Awards Gala', synopsis: 'Jury awards, Audience Choice and the closing address.', category: 'Ceremony' },
  { id: 'd4-6', day: 3, venue: 'indie', start: '10:30', end: '12:00', type: 'shorts', title: 'Best of Shorts', runtime: 88, category: 'Shorts', synopsis: 'The jury’s shortlisted shorts.' },
  { id: 'd4-7', day: 3, venue: 'indie', start: '12:30', end: '14:00', type: 'screening', title: 'Dust & Dreams (Repeat)', director: 'Fatima Ali', runtime: 84, category: 'Feature · Drama', synopsis: 'Second screening.' },
  { id: 'd4-8', day: 3, venue: 'indie', start: '15:30', end: '16:30', type: 'panel', title: 'Meet the Winners', synopsis: 'Last year’s winners on what happened next.', category: 'Panel' },
  { id: 'd4-9', day: 3, venue: 'outdoor', start: '21:30', end: '23:30', type: 'screening', title: 'Closing Night Classic', director: 'Restored print', runtime: 112, category: 'Classic', synopsis: 'A restored classic to close the festival.' },
];

/** Travel time a guest needs from landing to the venue before a show can start. */
export const GUEST_BUFFER_MIN = 30;
const SLOT_STEP_MIN = 15;
const LAST_END_MIN = 24 * 60;

/** "17:30" -> 1050 */
export function minutesOf(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + (m || 0);
}

/** 1050 -> "17:30" */
export function clockOf(minutes) {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** The calendar date of a festival day: Day 1 is `today`. */
export function dateOfDay(dayIndex, today = new Date()) {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  d.setDate(d.getDate() + dayIndex);
  return d;
}

export function showsForDay(shows, dayIndex) {
  return shows
    .filter((s) => s.day === dayIndex)
    .sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
}

/** The day's visible range in minutes: the first start's hour to the last end, rounded to the half hour. */
export function dayRange(dayShows) {
  if (!dayShows.length) return { start: 10 * 60, end: 22 * 60 };
  const first = Math.min(...dayShows.map((s) => minutesOf(s.start)));
  const last = Math.max(...dayShows.map((s) => minutesOf(s.end)));
  return { start: Math.floor(first / 60) * 60, end: Math.ceil(last / 30) * 30 };
}

const overlaps = (aStart, aEnd, bStart, bEnd) => aStart < bEnd && bStart < aEnd;

/**
 * The first slot after `earliest` (same day) where a show of `duration` minutes fits in any venue.
 * Earlier times win; at the same time the show's own venue wins. Null when nothing fits that day.
 */
export function suggestSlot(show, dayShows, venues, earliest) {
  const duration = minutesOf(show.end) - minutesOf(show.start);
  const ordered = [...venues].sort((a, b) => (a.id === show.venue ? -1 : b.id === show.venue ? 1 : 0));
  const startAt = Math.ceil(earliest / SLOT_STEP_MIN) * SLOT_STEP_MIN;
  for (let t = startAt; t + duration <= LAST_END_MIN; t += SLOT_STEP_MIN) {
    for (const venue of ordered) {
      const busy = dayShows.some((s) => s.id !== show.id && s.venue === venue.id
        && overlaps(t, t + duration, minutesOf(s.start), minutesOf(s.end)));
      if (!busy) return { venue, start: clockOf(t), end: clockOf(t + duration) };
    }
  }
  return null;
}

/**
 * Conflicts on a day:
 *   - guest: a guest lands later than GUEST_BUFFER_MIN before the show starts;
 *   - overlap: two shows overlap in the same venue.
 * Each conflict: { id, kind, showIds, show, guest?, other?, suggestion? }.
 */
export function findConflicts(dayShows, venues) {
  const conflicts = [];
  for (const show of dayShows) {
    for (const guest of show.guests || []) {
      const ready = minutesOf(guest.arrives) + GUEST_BUFFER_MIN;
      if (ready > minutesOf(show.start)) {
        conflicts.push({
          id: `guest-${show.id}-${guest.name}`,
          kind: 'guest',
          showIds: [show.id],
          show,
          guest,
          suggestion: suggestSlot(show, dayShows, venues, ready),
        });
      }
    }
  }
  for (let i = 0; i < dayShows.length; i++) {
    for (let j = i + 1; j < dayShows.length; j++) {
      const a = dayShows[i];
      const b = dayShows[j];
      if (a.venue === b.venue && overlaps(minutesOf(a.start), minutesOf(a.end), minutesOf(b.start), minutesOf(b.end))) {
        conflicts.push({ id: `overlap-${a.id}-${b.id}`, kind: 'overlap', showIds: [a.id, b.id], show: a, other: b });
      }
    }
  }
  return conflicts;
}

/* ── Session store: shows added, edited or moved on the Schedule page ── */

let currentShows = null; // shared by the Schedule and the Tasks Board for the session; a reload starts again

export function getDemoShows() {
  if (!currentShows) currentShows = DEMO_SHOWS.map((s) => ({ ...s, guests: s.guests ? s.guests.map((g) => ({ ...g })) : undefined }));
  return currentShows;
}

export function saveDemoShows(shows) {
  currentShows = shows;
}

/** A show whose expected audience is larger than its venue. */
export function isOverCapacity(show, venues) {
  const venue = venues.find((v) => v.id === show.venue);
  return Boolean(show.expected && venue && show.expected > venue.seats);
}

/**
 * "Optimize by AI" for the demo: a deterministic rule-based pass over the programme (no AI service is called).
 * Per day, in order:
 *   1. guest conflicts  -> move the show to the first free slot after the guest can arrive (suggestSlot);
 *   2. venue overlaps   -> move the later show to the first free slot from its own start;
 *   3. capacity         -> move a show expected to outgrow its venue into a bigger venue free at the same time.
 * Returns { changes, shows }: each change is { id, showId, day, kind, title, from, to, reason }, and `shows` is the
 * programme with every change applied. Each step sees the earlier steps' moves, so changes never collide.
 */
export function optimizeSchedule(shows, days, venues) {
  let working = shows.map((s) => ({ ...s }));
  const changes = [];
  const place = (show) => ({ venue: show.venue, start: show.start, end: show.end });
  const move = (show, to, kind, reason) => {
    changes.push({ id: `${kind}-${show.id}`, showId: show.id, day: show.day, kind, title: show.title, from: place(show), to: { venue: to.venue.id, start: to.start, end: to.end }, reason });
    working = working.map((s) => (s.id === show.id ? { ...s, venue: to.venue.id, start: to.start, end: to.end } : s));
  };
  const venueName = (id) => venues.find((v) => v.id === id)?.name || id;

  for (const day of days) {
    // 1. Guests who can't make their show
    for (const c of findConflicts(showsForDay(working, day.index), venues).filter((x) => x.kind === 'guest')) {
      const dayShows = showsForDay(working, day.index);
      const show = dayShows.find((s) => s.id === c.show.id);
      const slot = suggestSlot(show, dayShows, venues, minutesOf(c.guest.arrives) + GUEST_BUFFER_MIN);
      if (slot) move(show, slot, 'guest', `${c.guest.role} ${c.guest.name} lands at ${c.guest.arrives} (${c.guest.flight || 'flight'}). This is the first free slot ${GUEST_BUFFER_MIN} min after landing.`);
    }
    // 2. Two shows in one venue at once
    for (const c of findConflicts(showsForDay(working, day.index), venues).filter((x) => x.kind === 'overlap')) {
      const dayShows = showsForDay(working, day.index);
      const later = [c.show, c.other].sort((a, b) => minutesOf(b.start) - minutesOf(a.start))[0];
      const show = dayShows.find((s) => s.id === later.id);
      const slot = suggestSlot(show, dayShows, venues, minutesOf(show.start));
      if (slot) move(show, slot, 'overlap', `It overlapped another show in ${venueName(show.venue)}.`);
    }
    // 3. Expected audience larger than the room
    for (const show of showsForDay(working, day.index).filter((s) => isOverCapacity(s, venues))) {
      const dayShows = showsForDay(working, day.index);
      const start = minutesOf(show.start);
      const end = minutesOf(show.end);
      const bigger = venues
        .filter((v) => v.id !== show.venue && v.seats >= show.expected)
        .sort((a, b) => a.seats - b.seats)
        .find((v) => !dayShows.some((s) => s.id !== show.id && s.venue === v.id && start < minutesOf(s.end) && minutesOf(s.start) < end));
      const from = venues.find((v) => v.id === show.venue);
      if (bigger) move(show, { venue: bigger, start: show.start, end: show.end }, 'capacity', `About ${show.expected} people are expected but ${from.name} seats ${from.seats}; ${bigger.name} (${bigger.seats} seats) is free at the same time.`);
    }
  }
  return { changes, shows: working };
}
