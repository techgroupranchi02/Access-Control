/**
 * Demo guests for the Guests & Hospitality page (GuestsPage.jsx).
 *
 * DEMO DATA, not from the database (GET /api/guests has nothing for the demo festival). The guests are the same
 * people as the demo schedule's show guests, and for them the schedule is the source of truth: a guest's arrival
 * is read from the show's `guests` entry, and editing it here writes it back (syncGuestToSchedule), so the
 * Schedule, its conflicts and "Optimize by AI" always agree with this page. Hotel names are fictional.
 * Pickup owners are the demo team (demoTasks.js). Changes stay in memory for the session.
 */

import { getDemoShows, saveDemoShows, minutesOf, GUEST_BUFFER_MIN } from './demoSchedule';

export const GUEST_ROLES = ['Filmmaker', 'Jury', 'Speaker', 'Producer', 'Press'];
export const GUEST_STATUSES = ['Invited', 'Confirmed', 'Arrived', 'Checked in'];
export const DEMO_HOTELS = ['The Grand Banyan', 'Cubbon Residency', 'Lalbagh Suites'];

/**
 * arrival / departure: { day (festival day, 0 = Day 1, negative = before), time, flight, from }.
 * For guests with a show (showId) and an entry in that show's `guests`, arrival time and flight come from the
 * schedule at load time.
 */
const INITIAL_GUESTS = [
  { id: 'g1', name: 'Tanvi Shah', role: 'Filmmaker', showId: 'd1-2', arrival: { day: 0, from: 'Mumbai' }, departure: { day: 1, time: '18:00' }, hotel: 'The Grand Banyan', room: '304', pickup: 'u4', status: 'Checked in', badge: true, email: 'tanvi@bluehourfilms.example', phone: '+91 98200 11223', dietary: 'Vegetarian', notes: 'Q&A after the 11:30 screening. Prefers a lapel mic.' },
  { id: 'g2', name: 'Deepa Rao', role: 'Filmmaker', showId: 'd1-4', arrival: { day: 0, from: 'Delhi' }, departure: { day: 2, time: '10:00' }, hotel: 'The Grand Banyan', room: '307', pickup: null, status: 'Confirmed', badge: false, email: 'deepa.rao@longwalk.example', phone: '+91 98110 44556', dietary: '', notes: 'Flight lands after her film starts. See the Schedule.' },
  { id: 'g3', name: 'Meera Pillai', role: 'Producer', showId: 'd1-8', arrival: { day: 0, from: 'Delhi' }, departure: { day: 1, time: '09:00' }, hotel: 'Cubbon Residency', room: '112', pickup: 'u1', status: 'Confirmed', badge: false, email: 'meera@pillaiproductions.example', phone: '+91 99100 22334', dietary: 'Gluten free', notes: 'Industry Panel speaker.' },
  { id: 'g4', name: 'Maya Singh', role: 'Filmmaker', showId: 'd1-3', arrival: { day: -1, time: '20:15', flight: 'Shatabdi 12007', from: 'Chennai' }, departure: { day: 1, time: '16:00' }, hotel: 'Cubbon Residency', room: '120', pickup: 'u4', status: 'Arrived', badge: true, email: 'maya@voicesunheard.example', phone: '+91 94440 55667', dietary: 'Vegan', notes: 'Sign-language interpreter booked for her Q&A.' },
  { id: 'g5', name: 'Dr. Anita Roy', role: 'Jury', showId: null, arrival: { day: -1, time: '17:40', flight: '6E 771', from: 'Pune' }, departure: { day: 3, time: '23:00' }, hotel: 'Lalbagh Suites', room: '25', pickup: 'u4', status: 'Checked in', badge: true, email: 'anita.roy@university.example', phone: '+91 98220 77889', dietary: '', notes: 'Jury chair.' },
  { id: 'g6', name: 'Vikram Desai', role: 'Jury', showId: null, arrival: { day: 0, time: '09:30', flight: 'AI 505', from: 'Mumbai' }, departure: { day: 3, time: '22:30' }, hotel: 'Lalbagh Suites', room: '26', pickup: null, status: 'Confirmed', badge: false, email: 'vikram@desaifilms.example', phone: '+91 98201 99001', dietary: 'Jain', notes: '' },
  { id: 'g7', name: 'Arjun Mehta', role: 'Filmmaker', showId: 'd2-2', arrival: { day: 1, from: 'Goa' }, departure: { day: 2, time: '12:00' }, hotel: 'Lalbagh Suites', room: '21', pickup: 'u4', status: 'Confirmed', badge: false, email: 'arjun@saltandsmoke.example', phone: '+91 98500 33445', dietary: '', notes: '' },
  { id: 'g8', name: 'Imran Qureshi', role: 'Filmmaker', showId: 'd3-2', arrival: { day: 2, from: 'Mumbai' }, departure: { day: 3, time: '08:00' }, hotel: 'Cubbon Residency', room: '118', pickup: null, status: 'Invited', badge: false, email: 'imran@millworkers.example', phone: '+91 98190 66778', dietary: 'Halal', notes: 'Waiting for travel confirmation.' },
  { id: 'g9', name: 'Priya Raman', role: 'Speaker', showId: 'd3-3', arrival: { day: 2, from: 'Chennai' }, departure: { day: 2, time: '20:00' }, hotel: 'Lalbagh Suites', room: '23', pickup: 'u1', status: 'Confirmed', badge: false, email: 'priya@docmasterclass.example', phone: '+91 94450 12121', dietary: '', notes: 'Documentary Masterclass. Needs a clicker and HDMI.' },
  { id: 'g10', name: 'Aisha Siddiqui', role: 'Filmmaker', showId: 'd4-4', arrival: { day: 3, from: 'Kolkata' }, departure: { day: 4, time: '11:00' }, hotel: 'The Grand Banyan', room: '402', pickup: 'u4', status: 'Invited', badge: false, email: 'aisha@homecoming.example', phone: '+91 98300 45454', dietary: '', notes: 'Closing film director.' },
  { id: 'g11', name: 'Rhea Kapoor', role: 'Press', showId: null, arrival: { day: 0, time: '11:00', flight: 'By road', from: 'Bengaluru' }, departure: { day: 3, time: '23:30' }, hotel: '', room: '', pickup: null, status: 'Confirmed', badge: false, email: 'rhea@filmweekly.example', phone: '+91 99000 13579', dietary: '', notes: 'Film Weekly. Local, no hotel.' },
];

/** The schedule guest entry for a guest (same show, same name), if any. */
function scheduleEntry(guest, shows = getDemoShows()) {
  const show = guest.showId ? shows.find((s) => s.id === guest.showId) : null;
  return show?.guests?.find((g) => g.name === guest.name) || null;
}

let current = null;

export function getDemoGuests() {
  if (!current) {
    current = INITIAL_GUESTS.map((g) => {
      const entry = scheduleEntry(g);
      const arrival = { ...g.arrival };
      if (entry) { arrival.time = entry.arrives; arrival.flight = entry.flight || arrival.flight; }
      return { ...g, arrival: { time: '12:00', ...arrival }, departure: { ...g.departure } };
    });
  }
  return current;
}

export function saveDemoGuests(guests) {
  current = guests;
}

/** The guest's arrival as it is now: the schedule wins for guests listed on their show. */
export function arrivalOf(guest) {
  const entry = scheduleEntry(guest);
  if (entry && guest.arrival.day === getDemoShows().find((s) => s.id === guest.showId)?.day) {
    return { ...guest.arrival, time: entry.arrives, flight: entry.flight || guest.arrival.flight };
  }
  return guest.arrival;
}

/**
 * Write a guest's arrival into their show's guest list on the Schedule (adds the entry if missing; removes it from
 * a show they no longer belong to), so both pages and the schedule's conflict check agree.
 */
export function syncGuestToSchedule(guest, previous) {
  const oldName = previous?.name || guest.name;
  const next = getDemoShows().map((s) => {
    const old = s.guests?.find((x) => x.name === oldName);
    const guests = (s.guests || []).filter((x) => x.name !== oldName);
    // Listed on the show only when they arrive on the show's day (an earlier day can't clash)
    if (s.id === guest.showId && guest.arrival.day === s.day) {
      guests.push({ ...(old || {}), name: guest.name, role: guest.role === 'Filmmaker' ? 'Director' : guest.role, arrives: guest.arrival.time, flight: guest.arrival.flight || undefined });
    }
    return { ...s, guests: guests.length ? guests : undefined };
  });
  saveDemoShows(next);
}

/**
 * The guest's clash with their own show, or null:
 *   'late'     lands less than GUEST_BUFFER_MIN before the show starts (same day);
 *   'too-late' arrives on a later day than the show.
 */
export function guestConflict(guest) {
  if (!guest.showId) return null;
  const show = getDemoShows().find((s) => s.id === guest.showId);
  if (!show) return null;
  const arrival = arrivalOf(guest);
  if (arrival.day > show.day) return { kind: 'too-late', show, arrival };
  if (arrival.day === show.day && minutesOf(arrival.time) + GUEST_BUFFER_MIN > minutesOf(show.start)) return { kind: 'late', show, arrival };
  return null;
}
