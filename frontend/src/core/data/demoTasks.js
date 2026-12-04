/**
 * Demo operations tasks for the Tasks Board (Tasks › Tasks Board, TasksPage.jsx).
 *
 * DEMO DATA, not from the database, kept alongside demoSchedule.js so the two pages tell one story: tasks point
 * at the schedule's shows (showId) and guests, and their due days are the same relative festival days
 * (Day 1 = the day the page is opened). To go live, load tasks from GET /api/tasks instead.
 *
 * Status changes made on the board are kept in memory for the session (getDemoTasks / saveDemoTasks), so moving a
 * card, opening the Schedule and coming back keeps the change. A page reload starts again from this list.
 */

import { getDemoShows, dateOfDay, minutesOf } from './demoSchedule';

export const TASK_STATUSES = ['To Do', 'In Progress', 'Done'];
export const TASK_PRIORITIES = ['urgent', 'high', 'medium', 'low'];
export const TASK_DEPARTMENTS = ['Programming', 'Guest Relations', 'Venue', 'Tech', 'Registration', 'Hospitality'];

export const DEMO_TEAM = [
  { id: 'u1', name: 'Amit Sharma', role: 'Volunteer lead' },
  { id: 'u2', name: 'Priya Nair', role: 'Programming' },
  { id: 'u3', name: 'Rohan Gupta', role: 'Tech' },
  { id: 'u4', name: 'Sneha Iyer', role: 'Guest relations' },
  { id: 'u5', name: 'Karan Mehta', role: 'Venue manager' },
  { id: 'u6', name: 'Nisha Verma', role: 'Registration desk' },
];

/** due: { day (0-based festival day), time "HH:MM" }; showId links to demoSchedule. */
const INITIAL_TASKS = [
  { id: 't1', title: 'Reschedule “The Long Walk”: director lands after the show starts', department: 'Programming', priority: 'urgent', status: 'To Do', assignees: ['u2'], due: { day: 0, time: '16:00' }, showId: 'd1-4', note: 'Deepa Rao lands 19:00 (AI 302). Suggested slot: Indie Room 20:30.' },
  { id: 't2', title: 'Airport pickup: Deepa Rao (AI 302, 19:00)', department: 'Guest Relations', priority: 'high', status: 'To Do', assignees: [], due: { day: 0, time: '18:15' }, showId: 'd1-4' },
  { id: 't3', title: 'Test DCP and subtitles for “Blue Hour”', department: 'Tech', priority: 'high', status: 'Done', assignees: ['u3'], due: { day: 0, time: '10:30' }, showId: 'd1-2' },
  { id: 't4', title: 'Q&A mics and moderator brief for Tanvi Shah', department: 'Programming', priority: 'medium', status: 'In Progress', assignees: ['u2', 'u4'], due: { day: 0, time: '11:00' }, showId: 'd1-2' },
  { id: 't5', title: 'Opening Ceremony stage and lamp setup', department: 'Venue', priority: 'high', status: 'Done', assignees: ['u5', 'u1'], due: { day: 0, time: '09:15' }, showId: 'd1-1' },
  { id: 't6', title: 'Delegate desk: print badges for walk-ins', department: 'Registration', priority: 'medium', status: 'In Progress', assignees: ['u6'], due: { day: 0, time: '09:30' } },
  { id: 't7', title: 'Green room catering for the Industry Panel', department: 'Hospitality', priority: 'low', status: 'To Do', assignees: ['u1'], due: { day: 0, time: '17:00' }, showId: 'd1-8' },
  { id: 't8', title: 'Outdoor Screen: projector and sound check', department: 'Tech', priority: 'high', status: 'In Progress', assignees: ['u3'], due: { day: 0, time: '19:30' }, showId: 'd1-10' },
  { id: 't9', title: 'Red carpet and photo wall for the Opening Night Gala', department: 'Venue', priority: 'medium', status: 'To Do', assignees: ['u5'], due: { day: 0, time: '19:45' }, showId: 'd1-5' },
  { id: 't10', title: 'Hotel check-in list for Day 2 guests', department: 'Guest Relations', priority: 'medium', status: 'Done', assignees: ['u4'], due: { day: 0, time: '12:00' } },
  { id: 't11', title: 'Airport pickup: Arjun Mehta (SG 144, 09:00)', department: 'Guest Relations', priority: 'high', status: 'To Do', assignees: ['u4'], due: { day: 1, time: '08:15' }, showId: 'd2-2' },
  { id: 't12', title: 'Pitch Lab: confirm the 8 projects and jury seating', department: 'Programming', priority: 'medium', status: 'In Progress', assignees: ['u2'], due: { day: 1, time: '10:00' }, showId: 'd2-6' },
  { id: 't13', title: 'Volunteer rota for Indie Room, Day 2', department: 'Registration', priority: 'low', status: 'To Do', assignees: [], due: { day: 1, time: '09:00' } },
  { id: 't14', title: 'Masterclass travel and honorarium: Priya Raman', department: 'Hospitality', priority: 'medium', status: 'To Do', assignees: ['u1'], due: { day: 2, time: '11:30' }, showId: 'd3-3' },
  { id: 't15', title: 'Ethics panel: collect speaker consent forms', department: 'Programming', priority: 'low', status: 'Done', assignees: ['u2'], due: { day: 2, time: '12:00' }, showId: 'd3-7' },
  { id: 't16', title: 'Awards Gala trophies and envelopes', department: 'Venue', priority: 'urgent', status: 'In Progress', assignees: ['u5', 'u2'], due: { day: 3, time: '17:00' }, showId: 'd4-5' },
  { id: 't17', title: 'Live-stream the Awards Gala', department: 'Tech', priority: 'high', status: 'To Do', assignees: [], due: { day: 3, time: '18:00' }, showId: 'd4-5' },
  { id: 't18', title: 'Audience Choice: freeze votes and print the result', department: 'Programming', priority: 'high', status: 'To Do', assignees: ['u2'], due: { day: 3, time: '15:00' }, showId: 'd4-5' },
];

let current = null; // the session's board, shared by the Tasks Board and the Schedule drawer

export function getDemoTasks() {
  if (!current) current = INITIAL_TASKS.map((t) => ({ ...t, assignees: [...t.assignees] }));
  return current;
}

export function saveDemoTasks(tasks) {
  current = tasks;
}

/** The show as it is now on the Schedule (it may have been edited or moved this session). */
export const showById = (id) => getDemoShows().find((s) => s.id === id) || null;
export const memberById = (id) => DEMO_TEAM.find((m) => m.id === id) || null;

/** When the task is due, as a Date, relative to `today` (Day 1). */
export function dueDate(task, today = new Date()) {
  const d = dateOfDay(task.due.day, today);
  const m = minutesOf(task.due.time);
  d.setHours(Math.floor(m / 60), m % 60, 0, 0);
  return d;
}

/** 'overdue' | 'soon' (within 2 hours) | null, for tasks not done. */
export function dueState(task, now = new Date()) {
  if (task.status === 'Done') return null;
  const diff = dueDate(task, now).getTime() - now.getTime();
  if (diff < 0) return 'overdue';
  if (diff <= 2 * 60 * 60 * 1000) return 'soon';
  return null;
}

export function initialsOf(name) {
  return String(name).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}
