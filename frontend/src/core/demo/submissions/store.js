/**
 * Session state and response builders for the Submissions demo layer (ADR 0011).
 *
 * The state is built once per session from data.js and the festival's REAL review stages (read from
 * GET /api/settings/review-states), then every demo response is derived from it, so the list, the drawer, the four
 * stage boards and the activity log always agree. Field names and enums copy the backend controllers
 * (submission.controller.js, review.controller.js, settings.controller.js flags). Nothing here talks to the database.
 */

import {
  FILM_ID_BASE, JURY_ID_BASE, DEMO_AWARDS, DEMO_JURY, DEMO_FLAGS, DEMO_FILMS, FALLBACK_STAGES, DRAWER_CRITERIA_KEYS,
} from './data';

const INTAKE = 'New Submission';
const INTAKE_NAMES = ['submitted', 'submitted (intake)', 'intake-submitted', 'stage-submitted', 'new submission', 'new submission (intake)'];

let state = null;

/* ── helpers ─────────────────────────────────────────── */

/** Deterministic random numbers (mulberry32), so the demo looks the same on every load. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** ISO time `days` days before now, at a given hour. */
function daysAgo(days, hour = 11, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

export const slug = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const lc = (s) => String(s || '').trim().toLowerCase();
const nextId = (key) => { state.seq[key] += 1; return state.seq[key]; };
const nowIso = () => new Date().toISOString();

export const getState = () => state;
export const isReady = () => Boolean(state);

/* ── stages ──────────────────────────────────────────── */

function normaliseStages(rows) {
  const list = (rows || [])
    .filter((r) => r && r.status !== 'inactive')
    .sort((a, b) => (Number(a.stage_order) || 0) - (Number(b.stage_order) || 0));
  return list.map((r, i) => {
    let award = r.award_criteria;
    if (typeof award === 'string') { try { award = JSON.parse(award); } catch { award = []; } }
    return {
      id: r.id,
      order: i + 1,
      unique_name: r.unique_name || r.name || `Stage ${i + 1}`,
      review_type: r.review_type || 'star_based',
      star_scale: Number(r.star_scale) || (String(r.review_type || '').includes('star') ? 5 : null),
      vote_mode: r.vote_mode || null,
      rank_mode: r.rank_mode || null,
      jury_assignment_mode: r.jury_assignment_mode || 'auto',
      award_criteria: Array.isArray(award) ? award.map((a) => (typeof a === 'string' ? a : a?.name)).filter(Boolean) : [],
      auto_advance_cutoff: r.auto_advance_cutoff != null ? Number(r.auto_advance_cutoff) : null,
      auto_reject_cutoff: r.auto_reject_cutoff != null ? Number(r.auto_reject_cutoff) : null,
      criteria: (r.criteria || []).map((c, ci) => ({
        id: c.id ?? `${r.id}-${ci}`, label: c.label, criterion_key: c.criterion_key, weight_percentage: Number(c.weight_percentage) || 0, sort_order: c.sort_order ?? ci,
      })),
    };
  });
}

function fallbackStages() {
  return FALLBACK_STAGES.map((s, i) => ({
    id: `demo-stage-${i + 1}`,
    order: i + 1,
    unique_name: s.unique_name,
    review_type: s.review_type,
    star_scale: s.star_scale || null,
    vote_mode: s.vote_mode || null,
    rank_mode: s.rank_mode || null,
    jury_assignment_mode: 'auto',
    award_criteria: [],
    auto_advance_cutoff: s.auto_advance_cutoff ?? null,
    auto_reject_cutoff: s.auto_reject_cutoff ?? null,
    criteria: s.criteria.map((c, ci) => { const [key, label] = c.split(':'); return { id: `demo-crit-${i}-${ci}`, label, criterion_key: key, weight_percentage: Math.round(100 / s.criteria.length), sort_order: ci }; }),
  }));
}

/** Stages where jurors score films (star reviews); vote and rank stages have no scorecards. */
export const isScoredStage = (stage) => Boolean(stage) && !/vote|rank/.test(String(stage.review_type || '')) && !stage.vote_mode && !stage.rank_mode;
/**
 * Stages the Submissions page shows as the Jury & Voting board (same rule as its stage archetype: not the winner or
 * finalist stage, and a vote-based type, a single/multi vote, or "voting"/"jury" in the name). Jurors there are the
 * award juries of the nominated films.
 */
export function isBallotStage(stage) {
  if (!stage) return false;
  const name = lc(stage.unique_name);
  const terminal = stage.order === state.stages.length;
  const award = stage.award_criteria.length > 0;
  if (terminal && (name.includes('winner') || stage.rank_mode === 'podium' || award)) return false;
  if (['podium', 'top_n'].includes(stage.rank_mode) || name.includes('finalist')) return false;
  return stage.review_type === 'vote_based' || ['single', 'multi'].includes(stage.vote_mode) || name.includes('voting') || (name.includes('jury') && !name.includes('screening'));
}
const hasJury = (stage) => isScoredStage(stage) || isBallotStage(stage);

export const stageByIndex = (i) => state.stages[Math.max(0, Math.min(i, state.stages.length - 1))];
export const stageOfFilm = (film) => (film.stageIndex >= 0 ? state.stages[film.stageIndex] : null);
export const findStage = (idOrName) => state.stages.find((s) => String(s.id) === String(idOrName) || lc(s.unique_name) === lc(idOrName) || String(s.order) === String(idOrName)) || null;

/* ── build ───────────────────────────────────────────── */

export function initState({ eventId, stageRows, actorName }) {
  const stages = normaliseStages(stageRows);
  state = {
    eventId: Number(eventId),
    actor: { id: null, name: actorName || 'Festival Admin', group_key: 'admin' },
    stages: stages.length ? stages : fallbackStages(),
    films: [],
    assignments: [],
    reviews: [],
    nominations: [],
    categoryJury: [],
    flags: [],
    logs: [],
    awardCategories: [],
    jury: DEMO_JURY.map((j, i) => ({ id: JURY_ID_BASE + i + 1, ...j, group_key: 'jury' })),
    seq: { assignment: 980000, review: 985000, nomination: 986000, categoryJury: 987000, log: 988000, award: 989000, film: FILM_ID_BASE + DEMO_FILMS.length },
  };
  const n = state.stages.length;

  // Awards: the stages' own award_criteria, else the demo set
  const fromStages = [...new Set(state.stages.flatMap((s) => s.award_criteria))];
  state.awardCategories = (fromStages.length ? fromStages : DEMO_AWARDS).map((name, i) => ({ id: nextId('award'), event_id: state.eventId, name, order_index: i + 1 }));
  const awardNames = state.awardCategories.map((a) => a.name);
  const mapAward = (name) => awardNames.find((a) => lc(a) === lc(name)) || awardNames[DEMO_AWARDS.indexOf(name) % awardNames.length] || awardNames[0];

  state.flags = DEMO_FLAGS.map((f, i) => ({ id: `flag-${state.eventId}-${f.key}`, event_id: state.eventId, label: f.label, color: f.color, is_active: 1, sort_order: i + 1, created_at: daysAgo(160) }));

  // Each award has two or three jurors
  state.awardCategories.forEach((a, i) => {
    [0, 1, 2].slice(0, i % 2 === 0 ? 3 : 2).forEach((k) => {
      const juror = state.jury[(i + k) % state.jury.length];
      state.categoryJury.push({ id: nextId('categoryJury'), award_name: a.name, award_category_id: a.id, jury_user_id: juror.id });
    });
  });

  DEMO_FILMS.forEach((seed, i) => {
    const id = FILM_ID_BASE + i + 1;
    const created = 150 - Math.round((i * 108) / DEMO_FILMS.length); // spread over the submission season
    const rejected = seed.where === 'rejected';
    const intake = seed.where === 'intake';
    const stageIndex = intake ? -1 : rejected ? Math.min(i % 2, n - 1) : Math.min(seed.where, n - 1);
    const film = {
      id,
      title: seed.title,
      director: seed.director,
      category: seed.category,
      runtime: seed.runtime,
      country: seed.country,
      email: `${slug(seed.director).replace(/_/g, '.')}@films.example`,
      synopsis: seed.synopsis,
      created_at: daysAgo(created, 9 + (i % 9), (i * 7) % 60),
      stageIndex,
      rejected,
      rejection_reason: rejected ? seed.reject : null,
      rejected_at: rejected ? daysAgo(36 - (i % 4), 15) : null,
      flag_id: seed.flag ? `flag-${state.eventId}-${seed.flag}` : null,
      auto_promoted: 0,
      project_id: 960000 + i + 1,
      q: seed.q ?? 0.6,
    };
    state.films.push(film);
    log(film.id, 'STAGE_CHANGE', 'Submission received and entered intake.', film.created_at, null);

    if (seed.flag) log(film.id, 'FLAG_UPDATE', `Flag set to ${state.flags.find((f) => f.id === film.flag_id)?.label}.`, daysAgo(created - 3, 14), state.actor);

    if (intake) return;
    const reach = rejected ? stageIndex : stageIndex;
    for (let s = 0; s <= reach; s += 1) {
      const stage = state.stages[s];
      const enteredDay = 40 - s * 5;
      if (s > 0) log(film.id, 'STAGE_ADVANCE', `Advanced from ${state.stages[s - 1].unique_name} to ${stage.unique_name}.`, daysAgo(enteredDay + 1, 12), state.actor);
      else log(film.id, 'STAGE_ADVANCE', `Moved from intake to ${stage.unique_name}.`, daysAgo(enteredDay + 2, 10), state.actor);
      if (!hasJury(stage)) continue;
      const current = s === reach && !rejected;
      const nominatedAwards = (seed.nominated || []).map(mapAward);
      if (!isScoredStage(stage) && !nominatedAwards.length) continue; // a ballot stage only judges nominated films
      const jurors = isBallotStage(stage) && nominatedAwards.length
        ? [...new Set(state.categoryJury.filter((cj) => nominatedAwards.includes(cj.award_name)).map((cj) => cj.jury_user_id))]
        : [0, 1, 2].map((k) => state.jury[(i + s + k) % state.jury.length].id);
      log(film.id, 'JURY_ASSIGNED', `Assigned ${jurors.map((j) => juryName(j)).join(', ')} for Round ${stage.order}.`, daysAgo(enteredDay, 11), state.actor);
      jurors.forEach((jid, k) => {
        // In the current stage of Round 1 and Round 2 a few scorecards are still outstanding
        const pending = current && ((s === 0 && i % 3 === 0 && k === 2) || (s === 1 && i % 5 === 0 && k === 1));
        const a = { assignment_id: nextId('assignment'), film_id: film.id, round_number: stage.order, jury_user_id: jid, assignment_status: pending ? 'assigned' : 'completed', assigned_at: daysAgo(enteredDay, 11), completed_at: pending ? null : daysAgo(enteredDay - 2 - k, 16) };
        state.assignments.push(a);
        if (!pending) addReview(a, film, stage, rng(id * 31 + s * 7 + k), nominatedAwards, daysAgo(enteredDay - 2 - k, 16));
      });
    }

    if (rejected) log(film.id, 'REJECT', `Rejected: ${seed.reject}`, film.rejected_at, state.actor);

    const wins = [].concat(seed.winner || []).map(mapAward);
    (seed.nominated || []).forEach((award) => {
      const name = mapAward(award);
      if (state.nominations.some((x) => x.submission_id === id && x.award_name === name)) return;
      const cat = state.awardCategories.find((c) => c.name === name);
      state.nominations.push({ id: nextId('nomination'), award_name: name, award_category_id: cat?.id ?? null, submission_id: id, is_winner: wins.includes(name) ? 1 : 0 });
    });
    wins.forEach((name) => log(film.id, 'WINNER_SELECTED', `Selected as the winner of ${name}.`, daysAgo(13, 18), state.actor));
  });
  return state;
}

function addReview(assignment, film, stage, rand, awards = [], when = nowIso()) {
  const scale = scaleOf(stage);
  const base = Math.max(1, Math.min(scale, film.q * scale + (rand() - 0.5) * (scale / 4)));
  const keys = [...new Set([...stage.criteria.map((c) => c.criterion_key), ...DRAWER_CRITERIA_KEYS, ...awards.map((a) => `award_${slug(a)}`)])];
  const criteria = {};
  keys.forEach((k) => { criteria[k] = Math.max(1, Math.min(scale, Math.round((base + (rand() - 0.5) * (scale / 5)) * 2) / 2)); });
  const stageKeys = stage.criteria.length ? stage.criteria.map((c) => c.criterion_key) : DRAWER_CRITERIA_KEYS;
  const overall = Number((stageKeys.reduce((t, k) => t + criteria[k], 0) / stageKeys.length).toFixed(2));
  const notes = ['Strong visual language; the third act drags a little.', 'Assured direction and a memorable lead performance.', 'Ambitious, uneven sound mix but worth discussing.', 'A clear voice. Recommend for the next round.', 'Beautifully observed; pacing could be tighter.'][Math.floor(rand() * 5)];
  state.reviews.push({ review_id: nextId('review'), assignment_id: assignment.assignment_id, film_id: film.id, round_number: assignment.round_number, jury_user_id: assignment.jury_user_id, overall_rating: overall, criteria_scores: criteria, notes, submitted_at: when });
  log(film.id, 'REVIEW_SUBMITTED', `Submitted scorecard evaluation for Round ${assignment.round_number} with overall score: ${overall.toFixed(2)} ("${notes}")`, when, juryActor(assignment.jury_user_id));
}

/* ── people and logs ─────────────────────────────────── */

export const juryName = (id) => state.jury.find((j) => j.id === Number(id))?.name || 'Juror';
const juryActor = (id) => { const j = state.jury.find((x) => x.id === Number(id)); return j ? { id: j.id, name: j.name, email: j.email, group_key: 'jury' } : null; };

export function log(filmId, action, notes, when = nowIso(), actor = state.actor) {
  state.logs.push({ id: nextId('log'), submission_id: filmId, action, notes, created_at: when, actor_user_id: actor?.id ?? null, actor_name: actor?.name || 'System', actor_email: actor?.email || null, actor_group_key: actor?.group_key || 'admin' });
}

/* ── derived values ──────────────────────────────────── */

export const reviewsFor = (filmId, round) => state.reviews.filter((r) => r.film_id === filmId && (round == null || r.round_number === round));
export const assignmentsFor = (filmId, round) => state.assignments.filter((a) => a.film_id === filmId && (round == null || a.round_number === round));

export function filmStatus(film) {
  if (film.rejected) return 'Rejected';
  const stage = stageOfFilm(film);
  return stage ? stage.unique_name : INTAKE;
}

const scaleOf = (stage) => stage.star_scale || (isBallotStage(stage) ? 10 : 5);

/**
 * A film's average for its current stage, on that stage's own scale (what the cut-offs use). With `scale5` it is on
 * the 5-point scale the films list shows ("★ 4.2 / 5"). Stages without scorecards (finalist, winner) use the latest
 * reviewed round, on the 5-point scale, so those rows carry a score in the demo.
 */
export function currentRating(film, { scale5 = false } = {}) {
  const stage = stageOfFilm(film);
  if (!stage) return null;
  let list = reviewsFor(film.id, stage.order);
  let source = stage;
  for (let r = stage.order - 1; !list.length && r >= 1 && !hasJury(stage); r -= 1) {
    list = reviewsFor(film.id, r);
    source = state.stages[r - 1];
  }
  if (!list.length) return null;
  const avg = list.reduce((t, r) => t + r.overall_rating, 0) / list.length;
  const factor = scale5 || source !== stage ? 5 / scaleOf(source) : 1;
  return (avg * factor).toFixed(1);
}

const flagOf = (film) => state.flags.find((f) => f.id === film.flag_id) || null;
const firstName = (name) => String(name).replace(/^Dr\.\s*/, '').split(' ')[0];

function juryLabel(film) {
  const stage = stageOfFilm(film);
  const list = stage ? assignmentsFor(film.id, stage.order) : [];
  if (film.rejected && !list.length) return 'No jury assigned';
  if (stage && (!hasJury(stage) || stage.jury_assignment_mode === 'none')) return 'No jury required';
  if (!list.length) return 'Unassigned';
  return list.map((a) => firstName(juryName(a.jury_user_id))).join(', ');
}

/** A film as GET /submissions returns it (admin view). */
export function filmRow(film) {
  const stage = stageOfFilm(film);
  const rating = currentRating(film, { scale5: true });
  const flag = flagOf(film);
  const list = stage ? assignmentsFor(film.id, stage.order) : [];
  const isLast = stage && stage.order === state.stages.length;
  return {
    id: film.id,
    title: film.title,
    director: film.director,
    category: film.category,
    runtime: film.runtime,
    country: film.country,
    email: film.email,
    synopsis: film.synopsis,
    created_at: film.created_at,
    status: filmStatus(film),
    review_state_id: stage ? stage.id : null,
    current_stage_name: stage ? stage.unique_name : INTAKE,
    stage_order: stage ? stage.order : null,
    jury_assignment_mode: stage ? stage.jury_assignment_mode : 'auto',
    auto_promoted: film.auto_promoted,
    is_no_jury_stage: Boolean(stage) && !hasJury(stage),
    canAdvance: !film.rejected && !isLast && Number(rating) >= 4,
    flag_id: film.flag_id,
    flag_label: flag?.label || null,
    flag_color: flag?.color || null,
    flag_is_active: flag ? flag.is_active : null,
    rating,
    composite_score: rating,
    overall_average_rating: rating,
    rejection_reason: film.rejection_reason,
    rejected_at: film.rejected_at,
    submission_status: film.rejected ? 'rejected' : 'submitted',
    is_refunded: 0,
    project_id: film.project_id,
    watch_link: null,
    watch_link_password: null,
    trailer_link: null,
    jury: juryLabel(film),
    jurorScores: list.map((a) => {
      const r = state.reviews.find((x) => x.assignment_id === a.assignment_id);
      return { name: juryName(a.jury_user_id), role: `Stage ${a.round_number} Panel`, score: r ? `★ ${Number(r.overall_rating).toFixed(1)}` : '—', status: r ? 'Done' : 'Pending', note: r?.notes || '', thumbnail: null };
    }),
  };
}

function reviewItem(a) {
  const r = state.reviews.find((x) => x.assignment_id === a.assignment_id);
  const j = state.jury.find((x) => x.id === a.jury_user_id);
  return {
    assignment_id: a.assignment_id, jury_user_id: a.jury_user_id, jury_id: a.jury_user_id, judge_id: a.jury_user_id,
    jury_name: j?.name, judge_name: j?.name, name: j?.name, jury_email: j?.email, email: j?.email,
    round_number: a.round_number, status: r ? 'completed' : a.assignment_status === 'completed' ? 'completed' : 'in_progress',
    overall_rating: r ? r.overall_rating : null, criteria_scores: r ? r.criteria_scores : null, notes: r?.notes || '', submitted_at: r?.submitted_at || null,
  };
}

/** A film as GET /submissions/:id returns it. */
export function filmDetail(film) {
  const row = filmRow(film);
  const stage = stageOfFilm(film);
  const items = stage ? assignmentsFor(film.id, stage.order).map(reviewItem) : [];
  const awardStage = Boolean(stage) && (/jury/.test(lc(stage.unique_name)) || stage.award_criteria.length > 0);
  const criteria = stage ? stage.criteria.map((c) => ({ id: c.id, label: c.label, criterion_key: c.criterion_key, weight_percentage: c.weight_percentage, sort_order: c.sort_order })) : [];
  if (awardStage) {
    state.awardCategories.forEach((a, i) => criteria.push({ id: `award-${a.id}`, label: a.name, criterion_key: `award_${slug(a.name)}`, weight_percentage: 0, sort_order: 100 + i, is_award_category: true, description: `Score for ${a.name}` }));
  }
  delete row.stage_order; delete row.jury_assignment_mode; delete row.auto_promoted; delete row.flag_is_active;
  return {
    ...row,
    event_id: state.eventId,
    current_round: stage ? stage.order : 0,
    is_award_category_stage: awardStage,
    assigned_jury: items,
    assigned_judges: items,
    reviews: items,
    assignments: assignmentsFor(film.id).map((a) => ({ assignment_id: a.assignment_id, film_id: a.film_id, round_number: a.round_number, jury_user_id: a.jury_user_id, assignment_status: a.assignment_status, assigned_at: a.assigned_at, completed_at: a.completed_at, jury_name: juryName(a.jury_user_id), jury_email: state.jury.find((j) => j.id === a.jury_user_id)?.email })),
    stage_criteria: criteria,
    logs: state.logs.filter((l) => l.submission_id === film.id).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((l) => ({ action: l.action, notes: l.notes, created_at: l.created_at, actor_name: l.actor_name })),
  };
}

export const isUnassigned = (film) => !state.assignments.some((a) => a.film_id === film.id) && !state.reviews.some((r) => r.film_id === film.id);
export const isSubmittedScope = (film) => !film.rejected && film.stageIndex < 0 && isUnassigned(film);

export function counts() {
  const total = state.films.length;
  const submitted = state.films.filter(isSubmittedScope).length;
  const rejected = state.films.filter((f) => f.rejected).length;
  const underReview = total - submitted - rejected;
  return { total, submitted, under_review: underReview, underReview, rejected };
}

export function pipelineStepper() {
  return state.stages.map((s) => {
    const count = state.films.filter((f) => !f.rejected && f.stageIndex === s.order - 1).length;
    return {
      id: s.id, stage_order: s.order, order: s.order, unique_name: s.unique_name, name: s.unique_name, title: s.unique_name,
      status: 'active', count, film_count: count, filmCount: count,
      subText: `Active · ${count} Film${count === 1 ? '' : 's'}${s.star_scale ? ` · ${s.star_scale} Stars` : ''}`,
      review_type: s.review_type, star_scale: s.star_scale, vote_mode: s.vote_mode, rank_mode: s.rank_mode,
      jury_assignment_mode: s.jury_assignment_mode, award_criteria: s.award_criteria,
      auto_advance_cutoff: s.auto_advance_cutoff, auto_reject_cutoff: s.auto_reject_cutoff,
    };
  });
}

export const flagsList = () => state.flags.slice().sort((a, b) => a.sort_order - b.sort_order);

/* ── mutations ───────────────────────────────────────── */

/**
 * Assign jurors for a film's stage the way the backend's auto-assignment does: all jurors (unless manual/none), and
 * on the Jury & Voting board the award juries of the film's nominations.
 */
export function autoAssign(film, stage) {
  if (!stage || !hasJury(stage) || ['manual', 'none'].includes(stage.jury_assignment_mode)) return [];
  if (assignmentsFor(film.id, stage.order).length) return [];
  const awards = state.nominations.filter((x) => x.submission_id === film.id).map((x) => lc(x.award_name));
  const awardJury = [...new Set(state.categoryJury.filter((c) => awards.includes(lc(c.award_name))).map((c) => c.jury_user_id))];
  let jurorIds = state.jury.map((j) => j.id);
  if (isBallotStage(stage) && (awardJury.length || !isScoredStage(stage))) jurorIds = awardJury;
  const added = jurorIds.map((jid) => ({ id: jid })).map((j) => {
    const a = { assignment_id: nextId('assignment'), film_id: film.id, round_number: stage.order, jury_user_id: j.id, assignment_status: 'assigned', assigned_at: nowIso(), completed_at: null };
    state.assignments.push(a);
    return a;
  });
  if (added.length) log(film.id, 'JURY_ASSIGNED', `Assigned ${added.map((a) => juryName(a.jury_user_id)).join(', ')} for Round ${stage.order}.`);
  return added;
}

export function moveFilm(film, stageIndex, { action = 'STAGE_ADVANCE', note, auto = true } = {}) {
  const from = film.rejected ? 'Rejected' : (stageOfFilm(film)?.unique_name || INTAKE);
  film.rejected = false;
  film.rejection_reason = null;
  film.rejected_at = null;
  film.stageIndex = stageIndex;
  const stage = stageOfFilm(film);
  log(film.id, action, note || `${action === 'STAGE_ADVANCE' ? 'Advanced' : 'Moved'} from ${from} to ${stage ? stage.unique_name : INTAKE}.`);
  if (auto && stage) autoAssign(film, stage);
  return stage;
}

export function rejectFilm(film, reason) {
  film.rejected = true;
  film.rejection_reason = reason;
  film.rejected_at = nowIso();
  log(film.id, 'REJECT', `Rejected: ${reason}`);
}

export function submitScorecard({ assignmentId, film, round, scores, notes }) {
  let a = assignmentId ? state.assignments.find((x) => x.assignment_id === Number(assignmentId)) : null;
  if (!a) {
    a = state.assignments.find((x) => x.film_id === film.id && x.round_number === round);
    if (!a) {
      a = { assignment_id: nextId('assignment'), film_id: film.id, round_number: round, jury_user_id: state.jury[0].id, assignment_status: 'assigned', assigned_at: nowIso(), completed_at: null };
      state.assignments.push(a);
    }
  }
  const values = Object.values(scores || {}).map(Number).filter((v) => v > 0);
  const overall = values.length ? Number((values.reduce((t, v) => t + v, 0) / values.length).toFixed(2)) : 3;
  const existing = state.reviews.find((r) => r.assignment_id === a.assignment_id);
  if (existing) Object.assign(existing, { overall_rating: overall, criteria_scores: { ...existing.criteria_scores, ...scores }, notes: notes || '', submitted_at: nowIso() });
  else state.reviews.push({ review_id: nextId('review'), assignment_id: a.assignment_id, film_id: film.id, round_number: a.round_number, jury_user_id: a.jury_user_id, overall_rating: overall, criteria_scores: { ...scores }, notes: notes || '', submitted_at: nowIso() });
  a.assignment_status = 'completed';
  a.completed_at = nowIso();
  log(film.id, 'REVIEW_SUBMITTED', `Submitted scorecard evaluation for Round ${a.round_number} with overall score: ${overall.toFixed(2)}${notes ? ` ("${notes}")` : ''}`, nowIso(), juryActor(a.jury_user_id) || state.actor);
  return overall;
}

export const awardCategoriesFor = (stage) => {
  if (stage && stage.award_criteria.length) return state.awardCategories.filter((c) => stage.award_criteria.some((n) => lc(n) === lc(c.name)));
  return state.awardCategories;
};

/** Jury rating for a finalist: the previous stage's reviews, award score first, else the overall rating. */
/**
 * A film's jury rating for the finalist and winner boards, on the 5-point scale they show ("★ 4.3 / 5.0"): the latest
 * reviewed round before `stage` (the award's own score when the jurors gave one).
 */
export function juryRating(filmId, awardName, stage) {
  let list = [];
  let round = (stage ? stage.order : state.stages.length + 1) - 1;
  for (; round >= 1 && !list.length; round -= 1) list = state.reviews.filter((r) => r.film_id === filmId && r.round_number === round);
  if (!list.length) return { rating: 0, count: 0 };
  const key = awardName ? `award_${slug(awardName)}` : null;
  const factor = 5 / scaleOf(state.stages[list[0].round_number - 1]);
  const values = list.map((r) => (key && r.criteria_scores?.[key] != null ? Number(r.criteria_scores[key]) : Number(r.overall_rating)) * factor);
  return { rating: values.reduce((t, v) => t + v, 0) / values.length, count: list.length };
}

export const nextFilmId = () => nextId('film');
export const newId = (key) => nextId(key);
export const isIntakeName = (name) => INTAKE_NAMES.includes(lc(name));
export const findFilm = (id) => state.films.find((f) => f.id === Number(id)) || null;
export const lower = lc;
