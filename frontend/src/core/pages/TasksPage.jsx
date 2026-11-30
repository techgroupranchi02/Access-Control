/**
 * TasksPage: Tasks Board (Tasks › Tasks Board, /tasks)
 *
 * A board with To Do / In Progress / Done columns. Cards show priority, department, the linked show
 * (opens it on the Schedule), when the task is due (overdue / due soon computed live) and who has it.
 * Cards move with their buttons or by drag and drop; filters by department, unassigned and search.
 *
 * Data: core/data/demoTasks.js (demo tasks for presentations, linked to the demo schedule; not from the
 * database). Changes live in memory for the session, so a reload starts again from the demo list.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CloseIcon, SearchIcon, AddIcon, UndoIcon, CheckCircleIcon, ArrowForwardIcon, PlaceIcon } from '../components/common/Icons';
import { DEMO_DAYS, DEMO_VENUES, showsForDay, getDemoShows, dateOfDay } from '../data/demoSchedule';
import {
  TASK_STATUSES, TASK_PRIORITIES, TASK_DEPARTMENTS, DEMO_TEAM,
  getDemoTasks, saveDemoTasks, showById, memberById, dueState, initialsOf,
} from '../data/demoTasks';

const NEXT_STATUS = { 'To Do': 'In Progress', 'In Progress': 'Done' };
const COLUMN_HINT = { 'To Do': 'Not started', 'In Progress': 'Someone is on it', Done: 'Finished' };
const PRIORITY_ORDER = Object.fromEntries(TASK_PRIORITIES.map((p, i) => [p, i]));
/** A blank task, due at the next full hour today (so a new task never starts out overdue). */
function emptyTask() {
  const next = Math.min(new Date().getHours() + 1, 23);
  return { title: '', department: TASK_DEPARTMENTS[0], priority: 'medium', day: 0, time: `${String(next).padStart(2, '0')}:00`, assignee: '', showId: '' };
}

const venueName = (id) => DEMO_VENUES.find((v) => v.id === id)?.name || '';

function dueLabel(task) {
  const { day, time } = task.due;
  if (day === 0) return `Today ${time}`;
  if (day === 1) return `Tomorrow ${time}`;
  return `${dateOfDay(day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${time}`;
}

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30 * 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export default function TasksPage() {
  const [tasks, setTasksState] = useState(getDemoTasks);
  const [department, setDepartment] = useState('all');
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [dragId, setDragId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [newTask, setNewTask] = useState(emptyTask);
  const now = useNow();

  const setTasks = (next) => { saveDemoTasks(next); setTasksState(next); };
  const moveTask = (id, status) => setTasks(tasks.map((t) => (t.id === id ? { ...t, status } : t)));

  const counts = useMemo(() => {
    const unassigned = tasks.filter((t) => t.assignees.length === 0 && t.status !== 'Done').length;
    const overdue = tasks.filter((t) => dueState(t, now) === 'overdue').length;
    const soon = tasks.filter((t) => dueState(t, now) === 'soon').length;
    const done = tasks.filter((t) => t.status === 'Done').length;
    const byDept = Object.fromEntries(TASK_DEPARTMENTS.map((d) => [d, tasks.filter((t) => t.department === d).length]));
    return { unassigned, overdue, soon, done, byDept };
  }, [tasks, now]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (department !== 'all' && t.department !== department) return false;
      if (unassignedOnly && t.assignees.length > 0) return false;
      if (!q) return true;
      const show = showById(t.showId);
      const people = t.assignees.map((id) => memberById(id)?.name || '').join(' ');
      return `${t.title} ${t.department} ${show?.title || ''} ${people}`.toLowerCase().includes(q);
    });
  }, [tasks, department, unassignedOnly, search]);

  const columns = TASK_STATUSES.map((status) => ({
    status,
    tasks: visible
      .filter((t) => t.status === status)
      .sort((a, b) => (a.due.day - b.due.day) || a.due.time.localeCompare(b.due.time) || (PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])),
  }));

  const handleCreateTask = (e) => {
    e.preventDefault();
    const title = newTask.title.trim();
    if (!title) return;
    setTasks([
      ...tasks,
      {
        id: `t-${Date.now()}`,
        title,
        department: newTask.department,
        priority: newTask.priority,
        status: 'To Do',
        assignees: newTask.assignee ? [newTask.assignee] : [],
        due: { day: Number(newTask.day), time: newTask.time || '12:00' },
        showId: newTask.showId || undefined,
      },
    ]);
    setShowModal(false);
  };

  const pct = tasks.length ? Math.round((counts.done / tasks.length) * 100) : 0;

  return (
    <div className="fc-tasks-page">
      {/* Tasks module sub-pages */}
      <div className="fc-sched-subnav">
        <Link to="/tasks" className="fc-sched-subnav-link is-active" aria-current="page">Tasks Board</Link>
        <Link to="/schedule" className="fc-sched-subnav-link">Schedule</Link>
      </div>

      {/* Header */}
      <div className="fc-page-header">
        <div>
          <h1 className="fc-page-title">Operational Tasks</h1>
          <p className="fc-page-subtitle">
            {tasks.length} tasks · {counts.unassigned} unassigned · {counts.overdue} overdue
          </p>
        </div>
        <button type="button" className="fc-btn-primary fc-board-create" onClick={() => { setNewTask(emptyTask()); setShowModal(true); }}>
          <AddIcon size={16} /> Create Task
        </button>
      </div>

      {/* Progress and summary: plain text, no pills */}
      <div className="fc-board-summary">
        <div className="fc-board-progress" aria-label={`${pct}% of tasks done`}>
          <div className="fc-board-progress-bar"><span style={{ width: `${pct}%` }} /></div>
          <span className="fc-board-progress-text"><strong>{pct}%</strong> done · {counts.done} of {tasks.length}</span>
        </div>
        <div className="fc-board-stats">
          <span className={counts.overdue ? 'is-danger' : ''}><strong>{counts.overdue}</strong> overdue</span>
          <span className={counts.soon ? 'is-warning' : ''}><strong>{counts.soon}</strong> due in 2 hours</span>
          <button type="button" className={`fc-board-stat-btn ${unassignedOnly ? 'is-selected' : ''}`} onClick={() => setUnassignedOnly((v) => !v)} aria-pressed={unassignedOnly}>
            <strong>{counts.unassigned}</strong> unassigned{unassignedOnly ? ' · showing only these' : ''}
          </button>
        </div>
      </div>

      {/* Filters: department tabs and a search line */}
      <div className="fc-board-filters">
        <div className="fc-board-tabs" role="group" aria-label="Department">
          <button type="button" className={`fc-board-tab ${department === 'all' ? 'is-active' : ''}`} onClick={() => setDepartment('all')} aria-pressed={department === 'all'}>
            All <span>{tasks.length}</span>
          </button>
          {TASK_DEPARTMENTS.map((d) => (
            <button key={d} type="button" className={`fc-board-tab ${department === d ? 'is-active' : ''}`} onClick={() => setDepartment(d)} aria-pressed={department === d}>
              {d} <span>{counts.byDept[d]}</span>
            </button>
          ))}
        </div>
        <label className="fc-board-search">
          <SearchIcon size={16} />
          <input type="search" placeholder="Search tasks, shows or people" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search tasks" />
        </label>
      </div>

      {/* Board */}
      <div className="fc-board">
        {columns.map((col) => (
          <section
            key={col.status}
            className={`fc-board-col status-${col.status.replace(/\s+/g, '-').toLowerCase()} ${dropTarget === col.status ? 'is-drop' : ''}`}
            aria-label={col.status}
            onDragOver={(e) => { if (dragId) { e.preventDefault(); setDropTarget(col.status); } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropTarget(null); }}
            onDrop={(e) => { e.preventDefault(); if (dragId) moveTask(dragId, col.status); setDragId(null); setDropTarget(null); }}
          >
            <header className="fc-board-col-head">
              <h2>{col.status}</h2>
              <span className="fc-board-col-count">{col.tasks.length}</span>
              <span className="fc-board-col-hint">{COLUMN_HINT[col.status]}</span>
            </header>

            <div className="fc-board-col-body">
              {col.tasks.length === 0 && <div className="fc-board-empty">{dragId ? 'Drop here' : 'Nothing here'}</div>}
              {col.tasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  state={dueState(task, now)}
                  dragging={dragId === task.id}
                  onDragStart={(e) => { setDragId(task.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', task.id); }}
                  onDragEnd={() => { setDragId(null); setDropTarget(null); }}
                  onMove={(status) => moveTask(task.id, status)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* Create Task */}
      {showModal && (
        <div className="fc-modal-overlay" onClick={() => setShowModal(false)}>
          <div className="fc-modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Create task">
            <div className="fc-modal-header">
              <h2>Create Task</h2>
              <button type="button" className="fc-modal-close" onClick={() => setShowModal(false)} aria-label="Close"><CloseIcon size={16} /></button>
            </div>
            <form onSubmit={handleCreateTask}>
              <div className="fc-modal-body">
                <div className="fc-form-group">
                  <label htmlFor="fc-task-title">Task</label>
                  <input id="fc-task-title" type="text" required autoFocus placeholder="e.g. VIP green room setup" value={newTask.title} onChange={(e) => setNewTask({ ...newTask, title: e.target.value })} />
                </div>
                <div className="fc-board-form-row">
                  <div className="fc-form-group">
                    <label htmlFor="fc-task-dept">Department</label>
                    <select id="fc-task-dept" value={newTask.department} onChange={(e) => setNewTask({ ...newTask, department: e.target.value })}>
                      {TASK_DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div className="fc-form-group">
                    <label htmlFor="fc-task-priority">Priority</label>
                    <select id="fc-task-priority" value={newTask.priority} onChange={(e) => setNewTask({ ...newTask, priority: e.target.value })}>
                      {TASK_PRIORITIES.map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
                    </select>
                  </div>
                </div>
                <div className="fc-board-form-row">
                  <div className="fc-form-group">
                    <label htmlFor="fc-task-day">Due day</label>
                    <select id="fc-task-day" value={newTask.day} onChange={(e) => setNewTask({ ...newTask, day: Number(e.target.value), showId: '' })}>
                      {DEMO_DAYS.map((d) => <option key={d.index} value={d.index}>Day {d.index + 1} · {d.theme}</option>)}
                    </select>
                  </div>
                  <div className="fc-form-group">
                    <label htmlFor="fc-task-time">Due time</label>
                    <input id="fc-task-time" type="time" value={newTask.time} onChange={(e) => setNewTask({ ...newTask, time: e.target.value })} />
                  </div>
                </div>
                <div className="fc-board-form-row">
                  <div className="fc-form-group">
                    <label htmlFor="fc-task-assignee">Assign to</label>
                    <select id="fc-task-assignee" value={newTask.assignee} onChange={(e) => setNewTask({ ...newTask, assignee: e.target.value })}>
                      <option value="">Nobody yet</option>
                      {DEMO_TEAM.map((m) => <option key={m.id} value={m.id}>{m.name} · {m.role}</option>)}
                    </select>
                  </div>
                  <div className="fc-form-group">
                    <label htmlFor="fc-task-show">For show</label>
                    <select id="fc-task-show" value={newTask.showId} onChange={(e) => setNewTask({ ...newTask, showId: e.target.value })}>
                      <option value="">No show</option>
                      {showsForDay(getDemoShows(), newTask.day).map((s) => <option key={s.id} value={s.id}>{s.start} · {s.title}</option>)}
                    </select>
                  </div>
                </div>
              </div>
              <div className="fc-modal-footer">
                <button type="button" className="fc-sched-quiet-btn" onClick={() => setShowModal(false)}>Cancel</button>
                <button type="submit" className="fc-btn-primary">Create Task</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function TaskCard({ task, state, dragging, onDragStart, onDragEnd, onMove }) {
  const show = showById(task.showId);
  const people = task.assignees.map(memberById).filter(Boolean);
  const next = NEXT_STATUS[task.status];
  const done = task.status === 'Done';

  return (
    <article
      className={`fc-board-card priority-${task.priority} ${done ? 'is-done' : ''} ${state ? `is-${state}` : ''} ${dragging ? 'is-dragging' : ''}`}
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      <div className="fc-board-card-top">
        <span className={`fc-board-priority priority-${task.priority}`}><i />{task.priority}</span>
        <span className="fc-board-dept">{task.department}</span>
      </div>

      <h3 className="fc-board-card-title">{task.title}</h3>
      {task.note && !done && <p className="fc-board-card-note">{task.note}</p>}

      {show && (
        <Link to={`/schedule?show=${show.id}`} className="fc-board-card-show" title="Open on the schedule">
          <PlaceIcon size={13} />
          <span>{show.title} · {venueName(show.venue)} · {show.start}</span>
        </Link>
      )}

      <footer className="fc-board-card-foot">
        <span className={`fc-board-due ${state ? `is-${state}` : ''}`}>
          {done ? <><CheckCircleIcon size={13} /> Done</> : <>{state === 'overdue' ? 'Overdue · ' : state === 'soon' ? 'Due soon · ' : 'Due '}{dueLabel(task)}</>}
        </span>
        <span className="fc-board-card-end">
          {next ? (
            <button type="button" className="fc-board-move" onClick={() => onMove(next)}>
              {next === 'Done' ? <><CheckCircleIcon size={14} /> Mark done</> : <><ArrowForwardIcon size={14} /> Start</>}
            </button>
          ) : (
            <button type="button" className="fc-board-move" onClick={() => onMove('In Progress')}>
              <UndoIcon size={14} /> Reopen
            </button>
          )}
          <span className="fc-board-people">
            {people.length === 0
              ? <span className="fc-board-unassigned">Unassigned</span>
              : people.map((p) => <span key={p.id} className="fc-board-avatar" title={`${p.name} · ${p.role}`}>{initialsOf(p.name)}</span>)}
          </span>
        </span>
      </footer>
    </article>
  );
}
