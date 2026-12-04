/**
 * Demo data for the Communications module (ChatPage.jsx and components/communications/*).
 *
 * DEMO DATA, not from the database (the chat API has no channels for the demo festival). It tells the same story
 * as the demo schedule, tasks and sponsors: same team, same shows, same Day 1 conflict. Times are minutes of a
 * relative festival day (Day 1 = today), so "today 09:42" always looks current. Everything edited here stays in
 * memory for the session; a reload starts again.
 *
 * Nothing is ever sent: posts, announcements, test emails and filmmaker notifications only change this demo state.
 */

import { getDemoShows, dateOfDay } from './demoSchedule';

/** The demo festival's public identity (used on posts, captions and email previews). */
export const DEMO_FESTIVAL = {
  name: 'Indie Film Festival Bangalore',
  short: 'IFFB',
  edition: 4,
  city: 'Bengaluru',
  get year() { return dateOfDay(0).getFullYear(); },
  get opening() { return dateOfDay(0).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' }); },
};

/* ── Channels ───────────────────────────────────────────── */

export const CHANNELS = [
  { id: 'control', name: 'control-tower', purpose: 'Festival leads: live decisions and escalations', members: 6 },
  { id: 'guests', name: 'guest-relations', purpose: 'Pickups, hotels and green rooms', members: 4 },
  { id: 'tech', name: 'tech-crew', purpose: 'Projection, sound and live stream', members: 5 },
  { id: 'volunteers', name: 'volunteers', purpose: 'Shifts, desks and ushers', members: 64 },
  { id: 'jury', name: 'jury-room', purpose: 'Private: jury deliberations', members: 9 },
];

/** at: { day, time } relative festival day; author: team id from demoTasks, or a named guest. */
const INITIAL_MESSAGES = {
  control: [
    { id: 'm1', author: 'u2', at: { day: -1, time: '18:10' }, text: 'Final programme is locked. 42 shows across 3 venues. Printing the booklet tonight.' },
    { id: 'm2', author: 'u5', at: { day: 0, time: '08:05' }, text: 'Main Auditorium is open and the stage is set for the Opening Ceremony.' },
    { id: 'm3', author: 'u4', at: { day: 0, time: '09:20' }, text: 'Heads-up: Deepa Rao’s flight AI 302 lands at 19:00, but The Long Walk starts 17:30. She won’t make her own screening.' },
    { id: 'm4', author: 'u2', at: { day: 0, time: '09:34' }, text: 'Seeing it on the Schedule too. The optimizer suggests Indie Room at 20:30. I’ll confirm with the venue team and update the booklet errata.' },
    { id: 'm5', author: 'u5', at: { day: 0, time: '09:41' }, text: 'Indie Room is free from 20:30. Go ahead.' },
    { id: 'm6', author: 'u1', at: { day: 0, time: '09:48' }, text: 'Desk is busy: about 300 walk-ins expected by noon. Two more volunteers to Registration please.' },
  ],
  guests: [
    { id: 'm7', author: 'u4', at: { day: 0, time: '07:30' }, text: 'Tanvi Shah landed (6E 512). Driver is on the way, ETA to the hotel 09:15.' },
    { id: 'm8', author: 'u4', at: { day: 0, time: '09:25' }, text: 'Still need someone for Deepa Rao’s pickup at 19:00. Task is unassigned on the board.' },
    { id: 'm9', author: 'u1', at: { day: 0, time: '09:52' }, text: 'I can take it after the evening desk shift ends at 18:00.' },
  ],
  tech: [
    { id: 'm10', author: 'u3', at: { day: 0, time: '08:40' }, text: 'Blue Hour DCP and subtitles tested in Main Auditorium. All good.' },
    { id: 'm11', author: 'u3', at: { day: 0, time: '09:05' }, text: 'Outdoor Screen projector check moved to 19:30, after sunset, so we can judge brightness properly.' },
    { id: 'm12', author: 'u5', at: { day: 0, time: '09:12' }, text: 'Generator for the Outdoor Screen arrives at 17:00.' },
  ],
  volunteers: [
    { id: 'm13', author: 'u1', at: { day: -1, time: '20:00' }, text: 'Tomorrow’s rota is on the Tasks Board. Desk opens 08:30, ushers at the Main Auditorium from 09:30.' },
    { id: 'm14', author: 'u6', at: { day: 0, time: '08:32' }, text: 'Badge printer is warm. Spot registration only needs the mobile number.' },
    { id: 'm15', author: 'u1', at: { day: 0, time: '09:50' }, text: 'Reminder: lunch for volunteers is 13:00–14:00 in the green room.' },
  ],
  jury: [
    { id: 'm16', author: 'u2', at: { day: 0, time: '08:00' }, text: 'Welcome to the jury room. Screener links for the 12 competition films are in your inbox.' },
    { id: 'm17', author: 'u2', at: { day: 0, time: '08:02' }, text: 'Deliberation is on Day 4 at 14:30, before the Jury in Conversation panel.' },
  ],
};

/* ── Festival posts ─────────────────────────────────────── */

const INITIAL_POSTS = [
  { id: 'p1', title: 'Festival week is here', body: 'Doors open today at 10:00 with the Opening Ceremony in the Main Auditorium. Collect your delegate pass at the desk; on-spot registration needs only your mobile number.', status: 'published', at: { day: 0, time: '07:00' }, views: 4820, likes: 312, comments: 41 },
  { id: 'p2', title: 'Official Selection announced', body: '42 shows, 3 venues, 4 days. Meet the films and filmmakers of this year’s Official Selection.', status: 'published', at: { day: -12, time: '11:00' }, views: 6140, likes: 528, comments: 77 },
  { id: 'p3', title: 'Outdoor Screen: bring a blanket', body: 'Every evening from 20:30 under the stars, starting with Blue Hour tonight and Late Night Shorts at 22:30.', status: 'published', at: { day: -2, time: '17:30' }, views: 1520, likes: 140, comments: 12 },
  { id: 'p4', title: 'Day 2 highlights', body: 'Pitch Lab at 10:30, Salt & Smoke with director Arjun Mehta at 12:00, and Midnight Rickshaw on the Outdoor Screen.', status: 'scheduled', at: { day: 1, time: '07:00' } },
  { id: 'p5', title: '', body: 'Thank you to our sponsors Meridian Bank, ShowPass, Lumen Studios, Aperture Optics and Monsoon Tea Co.', status: 'draft', at: { day: 0, time: '09:10' } },
];

/* ── Announcements ──────────────────────────────────────── */

export const AUDIENCES = [
  { id: 'filmmakers', label: 'All filmmakers', count: 347, hint: 'Everyone who submitted a film' },
  { id: 'selected', label: 'Selected filmmakers', count: 42, hint: 'Filmmakers in the Official Selection' },
  { id: 'delegates', label: 'Delegates', count: 1280, hint: 'Registered festival delegates' },
  { id: 'jury', label: 'Jury', count: 9, hint: 'Jury members' },
  { id: 'volunteers', label: 'Volunteers', count: 64, hint: 'Festival volunteers' },
];

const INITIAL_ANNOUNCEMENTS = [
  { id: 'a1', audience: 'delegates', subject: 'Your delegate pass is ready', body: 'Show the QR in your confirmation email at the desk. Doors open at 10:00.', status: 'sent', at: { day: -1, time: '18:00' }, sent: 1280, opened: 0.68 },
  { id: 'a2', audience: 'selected', subject: 'Screening times and Q&A details', body: 'Your screening time, venue and Q&A slot are attached. Please confirm your arrival time with guest relations.', status: 'sent', at: { day: -5, time: '12:00' }, sent: 42, opened: 0.93 },
  { id: 'a3', audience: 'filmmakers', subject: 'Official Selection results are out', body: 'Thank you for submitting. Results for every film are now on your Freecomers dashboard.', status: 'sent', at: { day: -12, time: '11:05' }, sent: 347, opened: 0.61 },
  { id: 'a4', audience: 'volunteers', subject: 'Day 1 rota and briefing', body: 'Briefing at 08:15 at the registration desk. Lunch 13:00–14:00.', status: 'draft', at: { day: 0, time: '07:45' } },
];

/* ── Email templates ────────────────────────────────────── */

export const MERGE_FIELDS = [
  { key: 'filmmaker_name', label: 'Filmmaker name', sample: 'Tanvi Shah' },
  { key: 'film_title', label: 'Film title', sample: 'Blue Hour' },
  { key: 'festival_name', label: 'Festival name', get sample() { return DEMO_FESTIVAL.name; } },
  { key: 'festival_dates', label: 'Festival dates', get sample() { return `${DEMO_FESTIVAL.opening} onwards`; } },
  { key: 'screening_time', label: 'Screening time', sample: 'Day 1 · 11:30, Main Auditorium' },
  { key: 'guest_name', label: 'Guest name', sample: 'Deepa Rao' },
];

const INITIAL_TEMPLATES = [
  { id: 't1', name: 'Submission Received', trigger: 'On submit', auto: true, lastSent: { day: 0, time: '08:58' }, sentCount: 347,
    subject: 'We received {{film_title}}', body: 'Hi {{filmmaker_name}},\n\nThank you for submitting {{film_title}} to {{festival_name}}. Our programming team will review it and you’ll hear from us before results are announced.\n\nWarmly,\nThe {{festival_name}} team' },
  { id: 't2', name: 'Official Selection', trigger: 'Sent from Submissions', auto: false, lastSent: { day: -12, time: '11:05' }, sentCount: 42,
    subject: '{{film_title}} is in the Official Selection', body: 'Dear {{filmmaker_name}},\n\nCongratulations! {{film_title}} has been selected for {{festival_name}}, {{festival_dates}}.\n\nYour screening: {{screening_time}}.\n\nWe can’t wait to see you there.' },
  { id: 't3', name: 'Not Selected', trigger: 'Sent from Submissions', auto: false, lastSent: { day: -12, time: '11:10' }, sentCount: 305,
    subject: 'About {{film_title}}', body: 'Dear {{filmmaker_name}},\n\nThank you for sharing {{film_title}} with us. This year we received over 300 films and couldn’t include yours in the Official Selection. We hope to see your next film.\n\nThe {{festival_name}} team' },
  { id: 't4', name: 'Guest Welcome', trigger: 'On guest invite', auto: true, lastSent: { day: -3, time: '16:20' }, sentCount: 18,
    subject: 'Welcome to {{festival_name}}, {{guest_name}}', body: 'Hi {{guest_name}},\n\nWe’re delighted to host you at {{festival_name}}. Your pickup and hotel details follow in a separate email.\n\nSee you soon!' },
  { id: 't5', name: 'Delegate Pass Ready', trigger: 'On registration', auto: true, lastSent: { day: 0, time: '09:47' }, sentCount: 1280,
    subject: 'Your delegate pass for {{festival_name}}', body: 'Hi {{filmmaker_name}},\n\nYour delegate pass is ready. Show the QR code at the desk to collect your badge.\n\nFestival dates: {{festival_dates}}.' },
  { id: 't6', name: 'Screening Reminder', trigger: '24 hours before a show', auto: true, lastSent: null, sentCount: 0,
    subject: 'Tomorrow: {{film_title}}', body: 'Hi {{filmmaker_name}},\n\nA reminder that {{film_title}} screens {{screening_time}}. Please arrive 30 minutes early for the tech check.' },
];

/* ── Session store ──────────────────────────────────────── */

let state = null;

function initialState() {
  return {
    messages: Object.fromEntries(Object.entries(INITIAL_MESSAGES).map(([k, list]) => [k, list.map((m) => ({ ...m }))])),
    posts: INITIAL_POSTS.map((p) => ({ ...p })),
    announcements: INITIAL_ANNOUNCEMENTS.map((a) => ({ ...a })),
    templates: INITIAL_TEMPLATES.map((t) => ({ ...t })),
  };
}

export function getComms() {
  if (!state) state = initialState();
  return state;
}

export function saveComms(next) {
  state = next;
}

/* ── Helpers ────────────────────────────────────────────── */

/** "Today 09:42", "Yesterday 18:10", "Tomorrow 07:00" or "18 Nov · 11:00" for a relative { day, time }. */
export function whenLabel(at) {
  if (!at) return 'Never';
  if (at.day === 0) return `Today ${at.time}`;
  if (at.day === -1) return `Yesterday ${at.time}`;
  if (at.day === 1) return `Tomorrow ${at.time}`;
  return `${dateOfDay(at.day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${at.time}`;
}

/** The current moment as a relative { day: 0, time } (for new posts and messages). */
export function nowAt() {
  const d = new Date();
  return { day: 0, time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` };
}

let idSeq = 0;
/** A unique id for items created in this session. */
export function newId(prefix) {
  idSeq += 1;
  return `${prefix}-${idSeq}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Sort key for { day, time }. */
export const atKey = (at) => (at ? at.day * 1440 + Number(at.time.slice(0, 2)) * 60 + Number(at.time.slice(3, 5)) : -Infinity);

/** Fill {{merge_fields}} with sample values for previews. */
export function fillMergeFields(text) {
  return String(text || '').replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (all, key) => MERGE_FIELDS.find((f) => f.key === key)?.sample ?? all);
}

/** Films for selection posts: the schedule's screenings and shorts blocks, one per title (repeats folded in). */
export function selectionFilms() {
  const seen = new Map();
  for (const s of getDemoShows()) {
    if (!['screening', 'shorts'].includes(s.type)) continue;
    const title = s.title.replace(/\s*\((Repeat)\)\s*$/i, '').replace(/\s*\+\s*Q&A$/i, '');
    if (/encore|classic/i.test(title) || seen.has(title)) continue;
    seen.set(title, { id: s.id, title, director: s.director && !/print/i.test(s.director) ? s.director : null, category: s.category || '' });
  }
  return [...seen.values()];
}

/* ── Selection post artwork ─────────────────────────────── */

/**
 * Poster palettes for exported images. These are artwork colours baked into the PNG, not UI colours, so they stay
 * the same in light and dark mode (the UI itself uses --fc-* tokens only).
 */
export const POSTER_TEMPLATES = [
  { id: 'dark', name: 'Dark Classic', bg: '#141414', ink: '#ffffff', muted: '#8a8580', accent: '#d64545', align: 'center' },
  { id: 'light', name: 'Clean Light', bg: '#ffffff', ink: '#1c1917', muted: '#8c827a', accent: '#a82f2f', align: 'center' },
  { id: 'gala', name: 'Award Gala', bg: '#101010', ink: '#f5efe0', muted: '#a39477', accent: '#d4a843', align: 'center', ring: true },
  { id: 'list', name: 'List Reveal', bg: '#faf7f2', ink: '#1c1917', muted: '#8c827a', accent: '#a82f2f', align: 'left', rules: true },
];

export const POST_TYPES = [
  { id: 'selection', label: 'Official Selection', heading: 'Official Selection' },
  { id: 'winners', label: 'Award Winners', heading: 'Award Winners', awards: ['Best Feature', 'Best Director', 'Audience Choice', 'Jury Special Mention', 'Best Documentary', 'Best Short'] },
  { id: 'shortlist', label: 'Shortlist', heading: 'Shortlist' },
  { id: 'custom', label: 'Custom', heading: '' },
];

export const POST_FORMATS = [
  { id: 'square', label: 'Square 1:1', w: 1080, h: 1080 },
  { id: 'story', label: 'Story 9:16', w: 1080, h: 1920 },
  { id: 'banner', label: 'Banner 16:9', w: 1920, h: 1080 },
];

export const TEXT_SIZES = [
  { id: 'small', label: 'Small', scale: 0.85 },
  { id: 'medium', label: 'Medium', scale: 1 },
  { id: 'large', label: 'Large', scale: 1.18 },
];

/** The caption written for a selection post (the user can edit it). */
export function autoCaption(type, heading, films) {
  const f = DEMO_FESTIVAL;
  const n = films.length;
  if (!n) return '';
  const tags = `#${f.short}${f.year} #IndieFilm #${f.city}`;
  if (type === 'winners') {
    const awards = POST_TYPES.find((t) => t.id === 'winners').awards;
    const lines = films.map((film, i) => `${awards[i % awards.length]}: ${film.title}${film.director ? ` (${film.director})` : ''}`);
    return `And the winners of ${f.name} ${f.year} are…\n\n${lines.join('\n')}\n\nCongratulations to every filmmaker. ${tags}`;
  }
  if (type === 'shortlist') {
    return `The ${f.name} shortlist is here: ${n} film${n === 1 ? '' : 's'} still in the running.\n\n${films.map((x) => `• ${x.title}`).join('\n')}\n\nWinners are announced at the Awards Gala. ${tags}`;
  }
  const what = type === 'custom' && heading ? heading : 'the Official Selection';
  return `We are proud to announce ${what} for ${f.name}, Edition ${f.edition}.\n\nThese ${n} remarkable film${n === 1 ? '' : 's'} will screen at ${f.short} ${f.year}, from ${f.opening}, ${f.city}.\n\n${tags}`;
}
