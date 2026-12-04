/**
 * Route table of the Submissions demo layer (ADR 0011): method + path → handler({ params, body, match }).
 * Each handler returns { status, data } in the backend's response shape and changes only the in-memory state
 * (store.js). Errors use { error } with a 4xx status, like the real controllers.
 */

import {
  getState, filmRow, filmDetail, counts, pipelineStepper, flagsList, stageOfFilm, findStage, findFilm, moveFilm,
  rejectFilm, submitScorecard, log, juryName, reviewsFor, assignmentsFor, isUnassigned, isSubmittedScope,
  awardCategoriesFor, juryRating, currentRating, isIntakeName, newId, lower,
} from './store';

const ok = (data, status = 200) => ({ status, data });
const fail = (status, error, extra = {}) => ({ status, data: { error, ...extra } });
const toIds = (body) => [...new Set([...(body.film_ids || []), ...(body.submission_ids || [])].map(Number))];
const stageRef = (s) => (s ? { id: s.id, stage_order: s.order, unique_name: s.unique_name } : null);

/* ── list ─────────────────────────────────────────────── */

function listFilms({ params }) {
  const st = getState();
  let films = st.films.slice();
  if (params.stage_id) {
    const stage = findStage(params.stage_id);
    films = films.filter((f) => stage && f.stageIndex === stage.order - 1);
  } else if (params.stage_name) {
    const stage = findStage(params.stage_name);
    films = films.filter((f) => stage && f.stageIndex === stage.order - 1);
  } else if (params.scope === 'submitted') films = films.filter(isSubmittedScope);
  else if (params.scope === 'rejected') films = films.filter((f) => f.rejected);
  else if (params.scope === 'under_review') films = films.filter((f) => !f.rejected && !isSubmittedScope(f));

  const has = (v) => v != null && v !== '' && v !== 'all';
  if (has(params.category)) films = films.filter((f) => f.category === params.category);
  if (has(params.flag_id)) films = films.filter((f) => String(f.flag_id) === String(params.flag_id));
  if (has(params.country)) films = films.filter((f) => f.country === params.country);
  if (has(params.score_range)) {
    films = films.filter((f) => {
      const r = Number(currentRating(f, { scale5: true })) || 0;
      return { high: r >= 4, mid: r >= 3 && r < 4, low: r > 0 && r < 3, unrated: r === 0 }[params.score_range] ?? true;
    });
  }
  if (has(params.assignment_status)) {
    films = films.filter((f) => {
      const assigned = !isUnassigned(f);
      const completed = st.reviews.some((r) => r.film_id === f.id);
      return { unassigned: !assigned, assigned, completed }[params.assignment_status] ?? true;
    });
  }
  if (has(params.runtime_range)) {
    films = films.filter((f) => ({ short: f.runtime >= 1 && f.runtime <= 14, medium: f.runtime >= 15 && f.runtime <= 45, feature: f.runtime > 45 }[params.runtime_range] ?? true));
  }
  if (params.search && String(params.search).trim()) {
    const q = String(params.search).trim().replace(/^#/, '');
    const n = Number(q);
    films = films.filter((f) => {
      const row = filmRow(f);
      const jurors = assignmentsFor(f.id).map((a) => juryName(a.jury_user_id)).join(' ');
      const hay = `${f.title} ${f.director} ${f.country} ${f.category} ${f.rejection_reason || ''} ${row.current_stage_name} ${jurors}`.toLowerCase();
      return (Number.isFinite(n) && f.id === n) || hay.includes(q.toLowerCase());
    });
  }
  films.sort((a, b) => a.id - b.id);
  const limit = Number(params.limit) || null;
  const rows = films.map(filmRow);
  return ok({
    data: limit ? rows.slice(0, limit) : rows,
    total: rows.length,
    counts: counts(),
    pipelineStepper: pipelineStepper(),
    flags: flagsList().map(({ id, label, color, is_active, sort_order }) => ({ id, label, color, is_active, sort_order })),
    availableCountries: [...new Set(st.films.map((f) => f.country))].sort(),
    availableCategories: [...new Set(st.films.map((f) => f.category))].sort(),
  });
}

function exportCsvText(stageId) {
  const st = getState();
  const stage = stageId ? findStage(stageId) : null;
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = st.films.filter((f) => !stage || (!f.rejected && f.stageIndex === stage.order - 1)).map(filmRow).map((r) => [r.id, r.title, r.director, r.category, r.runtime, r.country, r.current_stage_name, r.status, r.rating ?? '', r.flag_label ?? '']);
  return [['ID', 'Title', 'Director', 'Category', 'Runtime', 'Country', 'Review Stage', 'Status', 'Rating', 'Flag'], ...rows].map((r) => r.map(esc).join(',')).join('\n');
}
export { exportCsvText };

/* ── film actions ─────────────────────────────────────── */

function withFilm(fn) {
  return (req) => {
    const film = findFilm(req.match[1]);
    if (!film) return fail(404, 'Submission not found.');
    return fn(film, req);
  };
}

const getFilm = withFilm((film) => ok(filmDetail(film)));

const updateCategory = withFilm((film, { body }) => {
  if (!String(body.category || '').trim()) return fail(400, 'Category is required.');
  const before = film.category;
  film.category = String(body.category).trim();
  log(film.id, 'CATEGORY_UPDATE', `Category changed from ${before} to ${film.category}.`);
  return ok({ success: true, message: 'Category updated.', category: film.category });
});

const updateStage = withFilm((film, { body }) => {
  if (body.review_state_id == null && isIntakeName(body.stage_name)) {
    moveFilm(film, -1, { action: 'STAGE_CHANGE', auto: false });
    return ok({ success: true, message: 'Moved back to intake.', submission: filmRow(film) });
  }
  const stage = findStage(body.review_state_id ?? body.stage_name);
  if (!stage) return fail(404, 'Review stage not found.');
  moveFilm(film, stage.order - 1, { action: 'STAGE_CHANGE' });
  return ok({ success: true, message: `Moved to ${stage.unique_name}.`, stage: stageRef(stage), submission: filmRow(film) });
});

function advanceOne(film) {
  if (film.rejected) return null;
  const st = getState();
  const nextIndex = film.stageIndex + 1;
  if (nextIndex >= st.stages.length) return null;
  return moveFilm(film, nextIndex);
}

const advanceFilm = withFilm((film) => {
  if (film.rejected) return fail(400, 'Rejected films can’t be advanced.');
  const next = advanceOne(film);
  if (!next) return fail(400, 'This film is already in the final review stage.');
  return ok({ success: true, message: `Advanced to ${next.unique_name}.`, nextStage: stageRef(next), next_stage_name: next.unique_name, submission: filmRow(film) });
});

const updateStatus = withFilm((film, { body }) => {
  if (body.status === 'Rejected') rejectFilm(film, 'Status set to Rejected.');
  else {
    const stage = findStage(body.status);
    if (stage) moveFilm(film, stage.order - 1, { action: 'STATUS_CHANGE' });
    else log(film.id, 'STATUS_CHANGE', `Status set to ${body.status}.`);
  }
  return ok({ message: 'Status updated.' });
});

const reject = withFilm((film, { body }) => {
  const reason = String(body.reason || '').trim();
  if (reason.length < 10) return fail(400, 'Please give a rejection reason of at least 10 characters.');
  rejectFilm(film, reason);
  return ok({ message: 'Submission rejected.', submissionId: film.id, status: 'Rejected', reason });
});

const flag = withFilm((film, { body }) => {
  const id = body.flag_id || null;
  const f = id ? getState().flags.find((x) => x.id === id) : null;
  if (id && !f) return fail(404, 'Flag not found.');
  film.flag_id = id;
  log(film.id, 'FLAG_UPDATE', f ? `Flag set to ${f.label}.` : 'Flag removed.');
  return ok({ message: f ? `Flagged as ${f.label}.` : 'Flag removed.', flag_id: id, film: filmRow(film) });
});

function bulkAdvance({ body }) {
  let n = 0;
  toIds(body).forEach((id) => { const f = findFilm(id); if (f && advanceOne(f)) n += 1; });
  return ok({ success: true, message: `Advanced ${n} film${n === 1 ? '' : 's'} to the next stage.`, advancedCount: n });
}

function bulkReject({ body }) {
  const reason = String(body.reason || '').trim() || 'Not selected for this edition.';
  let n = 0;
  toIds(body).forEach((id) => { const f = findFilm(id); if (f && !f.rejected) { rejectFilm(f, reason); n += 1; } });
  return ok({ success: true, message: `Rejected ${n} film${n === 1 ? '' : 's'}.`, rejectedCount: n });
}

function bulkAssign({ body }) {
  const st = getState();
  const jurors = [...new Set([...(body.jury_user_ids || []), ...(body.jury_ids || [])].map(Number))];
  let created = 0;
  toIds(body).forEach((id) => {
    const film = findFilm(id);
    if (!film || film.rejected) return;
    if (film.stageIndex < 0) moveFilm(film, 0, { auto: false });
    const stageFromParam = body.stage_id ? findStage(body.stage_id) : null;
    const round = Number(body.round_number) || stageFromParam?.order || stageOfFilm(film)?.order || 1;
    if (body.replace) {
      st.assignments = st.assignments.filter((a) => !(a.film_id === film.id && a.round_number === round && !jurors.includes(a.jury_user_id) && !st.reviews.some((r) => r.assignment_id === a.assignment_id)));
    }
    jurors.forEach((jid) => {
      if (st.assignments.some((a) => a.film_id === film.id && a.round_number === round && a.jury_user_id === jid)) return;
      st.assignments.push({ assignment_id: newId('assignment'), film_id: film.id, round_number: round, jury_user_id: jid, assignment_status: 'assigned', assigned_at: new Date().toISOString(), completed_at: null });
      created += 1;
    });
    if (jurors.length) log(film.id, 'JURY_ASSIGNED', `Assigned ${jurors.map(juryName).join(', ')} for Round ${round}.`);
  });
  return ok({ success: true, message: `${created} jury assignment${created === 1 ? '' : 's'} created.`, assignmentsCreated: created });
}

/* ── reviews ─────────────────────────────────────────── */

function listJury() {
  return ok({ data: getState().jury.slice().sort((a, b) => a.name.localeCompare(b.name)).map((j) => ({ id: j.id, email: j.email, name: j.name, thumbnail_pic: null, thumbnail: null, thumbnailPic: null, group_key: 'jury' })) });
}

function assignJury({ body }) {
  const st = getState();
  const film = findFilm(body.film_id);
  if (!film) return fail(400, 'film_id is required.');
  const round = Number(body.round_number) || 1;
  const ids = [...new Set((body.judge_ids || body.jury_ids || []).map(Number))];
  if (film.stageIndex < 0 && ids.length) moveFilm(film, Math.min(round, st.stages.length) - 1, { auto: false });
  st.assignments = st.assignments.filter((a) => !(a.film_id === film.id && a.round_number === round && !ids.includes(a.jury_user_id) && !st.reviews.some((r) => r.assignment_id === a.assignment_id)));
  ids.forEach((jid) => {
    if (!st.assignments.some((a) => a.film_id === film.id && a.round_number === round && a.jury_user_id === jid)) {
      st.assignments.push({ assignment_id: newId('assignment'), film_id: film.id, round_number: round, jury_user_id: jid, assignment_status: 'in_progress', assigned_at: new Date().toISOString(), completed_at: null });
    }
  });
  log(film.id, 'JURY_ASSIGNED', ids.length ? `Assigned ${ids.map(juryName).join(', ')} for Round ${round}.` : `Removed the jury for Round ${round}.`);
  return ok({ message: 'Jury assignments updated.', film_id: film.id, round_number: round, assigned_count: ids.length, jury_ids: ids, judge_ids: ids });
}

function scorecard({ body }) {
  const film = findFilm(body.film_id);
  if (!film || !body.scores) return fail(400, 'film_id and scores are required.');
  const round = Number(body.round_number) || stageOfFilm(film)?.order || 1;
  const overall = submitScorecard({ assignmentId: body.assignment_id, film, round, scores: body.scores, notes: body.notes });
  return ok({ message: 'Scorecard submitted.', overallRating: overall.toFixed(2), scores: body.scores, notes: body.notes || '' });
}

function decision({ body }) {
  const st = getState();
  const film = findFilm(body.film_id);
  if (!film) return fail(404, 'Submission not found.');
  const d = String(body.decision || '');
  const byName = (part) => st.stages.find((s) => lower(s.unique_name).includes(part));
  let status = d;
  if (d === 'rejected') { rejectFilm(film, 'Not selected in the pipeline decision.'); status = 'Rejected'; } else {
    const target = { advance_round_2: st.stages[1], official_selection: byName('official') || byName('selection'), consideration: byName('consideration') }[d];
    if (target) { moveFilm(film, target.order - 1, { action: 'DECISION', note: `Pipeline decision applied: ${target.unique_name}.` }); status = target.unique_name; } else log(film.id, 'DECISION', `Pipeline decision applied: ${d}.`);
  }
  return ok({ message: 'Decision applied.', film_id: film.id, status });
}

function completeStage({ body }) {
  const st = getState();
  const stage = findStage(body.stage_id ?? body.stage_order);
  if (!stage) return fail(404, 'Stage not found.');
  if (stage.order === st.stages.length) return fail(400, 'This is the last stage.');
  const next = st.stages[stage.order];
  const adv = []; const rej = []; let pending = 0;
  st.films.filter((f) => !f.rejected && f.stageIndex === stage.order - 1).forEach((f) => {
    const score = Number(currentRating(f)) || 0;
    if (score >= (stage.auto_advance_cutoff ?? 4.5)) { moveFilm(f, next.order - 1, { action: 'AUTO_ADVANCE' }); f.auto_promoted = 1; adv.push({ id: f.id, title: f.title, score }); }
    else if (score > 0 && score < (stage.auto_reject_cutoff ?? 3)) { rejectFilm(f, `Scored ${score} in ${stage.unique_name}, below the cut-off.`); rej.push({ id: f.id, title: f.title, score }); }
    else pending += 1;
  });
  return ok({ success: true, message: `${stage.unique_name} completed.`, currentStage: stage.unique_name, nextStage: next.unique_name, advancedCount: adv.length, rejectedCount: rej.length, pendingCount: pending, advancedFilms: adv, rejectedFilms: rej });
}

function pipeline({ params }) {
  const st = getState();
  const round = Number(params.round) || 1;
  const inRound = st.films.filter((f) => !f.rejected && stageOfFilm(f)?.order === round);
  const roundStats = (r) => { const as = st.assignments.filter((a) => a.round_number === r); const done = as.filter((a) => st.reviews.some((x) => x.assignment_id === a.assignment_id)).length; return { assigned: as.length, completed: done }; };
  const r1 = roundStats(1); const r2 = roundStats(2);
  return ok({
    awardCategories: st.awardCategories,
    metrics: { total_films: st.films.length, round1_assigned: r1.assigned, round1_completed: r1.completed, round1_pending: r1.assigned - r1.completed, consideration: st.films.filter((f) => !f.rejected && f.stageIndex === 1).length, round2_assigned: r2.assigned, round2_completed: r2.completed, finalists: st.films.filter((f) => !f.rejected && f.stageIndex === st.stages.length - 2).length, winners: st.nominations.filter((n) => n.is_winner).length, rejected: st.films.filter((f) => f.rejected).length },
    progressMatrix: st.films.map((f) => ({ id: f.id, title: f.title, status: filmRow(f).status, round1_reviews: reviewsFor(f.id, 1).length, round2_reviews: reviewsFor(f.id, 2).length, overall_avg: currentRating(f) })),
    filmsInRound: inRound.map((f) => { const d = filmDetail(f); return { ...filmRow(f), assigned_jury_ids: d.assigned_jury.map((x) => x.jury_id), assigned_judge_ids: d.assigned_jury.map((x) => x.jury_id), assigned_jury: d.assigned_jury, assigned_judges: d.assigned_jury, reviews: d.reviews, reviews_count: d.reviews.filter((x) => x.overall_rating != null).length, criteria_averages: {} }; }),
  });
}

function assignmentsList({ params }) {
  const st = getState();
  const round = Number(params.round) || null;
  const rows = st.assignments.filter((a) => params.all_rounds || !round || a.round_number === round).map((a) => {
    const f = findFilm(a.film_id); const r = st.reviews.find((x) => x.assignment_id === a.assignment_id); const row = filmRow(f);
    return { assignment_id: a.assignment_id, film_id: f.id, round_number: a.round_number, assignment_status: a.assignment_status, title: f.title, director: f.director, category: f.category, runtime: f.runtime, country: f.country, synopsis: f.synopsis, film_status: row.status, flag_id: row.flag_id, flag_label: row.flag_label, flag_color: row.flag_color, review_id: r?.review_id || null, criteria_scores: r?.criteria_scores || null, overall_rating: r?.overall_rating ?? null, notes: r?.notes || null, submitted_at: r?.submitted_at || null, jury_name: juryName(a.jury_user_id), judge_name: juryName(a.jury_user_id), jury_id: a.jury_user_id, judge_id: a.jury_user_id, isCompleted: Boolean(r), scores: r?.criteria_scores || {} };
  });
  return ok({ isJury: false, isJudge: false, data: rows });
}

/* ── boards ──────────────────────────────────────────── */

const boardFilm = (f) => { const row = filmRow(f); return { id: f.id, title: f.title, director: f.director, category: f.category, runtime: f.runtime, country: f.country, status: row.status, current_stage_name: row.current_stage_name, review_state_id: row.review_state_id, rating: row.rating ?? 'Unrated' }; };
const inStage = (f, stage) => !f.rejected && stage && f.stageIndex === stage.order - 1;

function nominationsBoard({ params }) {
  const st = getState();
  const stage = findStage(params.stage_id) || st.stages.find((s) => s.vote_mode === 'nomination') || null;
  const cats = awardCategoriesFor(stage);
  const names = cats.map((c) => lower(c.name));
  const nominatedIds = new Set(st.nominations.map((n) => n.submission_id));
  const films = st.films.filter((f) => !f.rejected && ((stage && f.stageIndex >= stage.order - 1) || nominatedIds.has(f.id))).map(boardFilm);
  return ok({ success: true, categories: cats, films, nominations: st.nominations.filter((n) => names.includes(lower(n.award_name))).map(({ id, award_category_id, award_name, submission_id }) => ({ id, award_category_id, award_name, submission_id })), stage: stageRef(stage) });
}

function toggleNomination({ body }) {
  const st = getState();
  const id = Number(body.submission_id);
  const i = st.nominations.findIndex((n) => n.submission_id === id && lower(n.award_name) === lower(body.award_name));
  const film = findFilm(id);
  if (i >= 0) { st.nominations.splice(i, 1); if (film) log(id, 'STATUS_UPDATE', `Nomination for ${body.award_name} removed.`); return ok({ success: true, nominated: false, message: 'Nomination removed.' }); }
  const cat = st.awardCategories.find((c) => lower(c.name) === lower(body.award_name));
  st.nominations.push({ id: newId('nomination'), award_name: cat?.name || body.award_name, award_category_id: body.award_category_id ?? cat?.id ?? null, submission_id: id, is_winner: 0 });
  if (film) log(id, 'STATUS_UPDATE', `Nominated for ${cat?.name || body.award_name}.`);
  return ok({ success: true, nominated: true, message: 'Nominated.' });
}

function addAwardCategory({ body }) {
  const st = getState();
  const name = String(body.name || '').trim();
  if (!name) return fail(400, 'Name is required.');
  let cat = st.awardCategories.find((c) => lower(c.name) === lower(name));
  if (!cat) { cat = { id: newId('award'), event_id: st.eventId, name, order_index: Math.max(0, ...st.awardCategories.map((c) => c.order_index)) + 1 }; st.awardCategories.push(cat); }
  return ok({ success: true, category: cat });
}

function removeAwardCategory({ body }) {
  const st = getState();
  const cat = st.awardCategories.find((c) => String(c.id) === String(body.id) || lower(c.name) === lower(body.name));
  if (cat) { st.awardCategories = st.awardCategories.filter((c) => c !== cat); if (body.name) st.nominations = st.nominations.filter((n) => lower(n.award_name) !== lower(body.name)); }
  return ok({ success: true, message: 'Award category removed.' });
}

function advanceBetween(body, pickFilms, emptyMessage) {
  const st = getState();
  const current = findStage(body.current_stage_id);
  const target = findStage(body.target_stage_id) || (current ? st.stages[current.order] : null);
  if (!current || !target) return { error: fail(400, 'Unknown stage.') };
  const films = pickFilms(current);
  if (!films.length) return { error: fail(400, emptyMessage) };
  films.forEach((f) => moveFilm(f, target.order - 1));
  return { current, target, count: films.length };
}

function advanceNominationsToJury({ body }) {
  const st = getState();
  const r = advanceBetween(body, (current) => {
    const nominated = new Set(st.nominations.map((n) => n.submission_id));
    const here = st.films.filter((f) => inStage(f, current));
    const picked = here.filter((f) => nominated.has(f.id));
    return picked.length ? picked : here;
  }, 'There are no films to advance from this stage.');
  if (r.error) return r.error;
  return ok({ success: true, message: `${r.count} film${r.count === 1 ? '' : 's'} advanced to ${r.target.unique_name}.`, advancedCount: r.count, targetStage: r.target.unique_name, targetStageId: r.target.id });
}

function votingStats(stage, filmIds) {
  const st = getState();
  const round = stage ? stage.order : 1;
  const list = st.assignments.filter((a) => a.round_number === round && filmIds.includes(a.film_id));
  const rows = list.map((a) => { const r = st.reviews.find((x) => x.assignment_id === a.assignment_id); return { assignment_id: a.assignment_id, film_id: a.film_id, film_title: findFilm(a.film_id)?.title, jury_user_id: a.jury_user_id, jury_name: juryName(a.jury_user_id), assignment_status: r ? 'completed' : a.assignment_status === 'completed' ? 'completed' : 'assigned', review_id: r?.review_id || null, overall_rating: r?.overall_rating ?? null, submitted_at: r?.submitted_at || null }; });
  const done = rows.filter((x) => x.assignment_status === 'completed' || x.review_id);
  const pendingRows = rows.filter((x) => !(x.assignment_status === 'completed' || x.review_id));
  const filmReviewStats = {};
  filmIds.forEach((id) => { const fr = rows.filter((x) => x.film_id === id); filmReviewStats[id] = { total: fr.length, completed: fr.filter((x) => x.review_id).length, ratings: fr.filter((x) => x.overall_rating != null).map((x) => Number(x.overall_rating)) }; });
  return { totalAssignments: rows.length, completedAssignments: done.length, pendingAssignments: pendingRows.length, allReviewsCompleted: rows.length > 0 && pendingRows.length === 0, pendingList: pendingRows.map((x) => ({ assignmentId: x.assignment_id, filmId: x.film_id, filmTitle: x.film_title, juryUserId: x.jury_user_id, juryName: x.jury_name })), filmReviewStats, roundNumber: round, assignments: rows };
}

function juryVotingBoard({ params }) {
  const st = getState();
  const stage = findStage(params.stage_id) || null;
  const here = st.films.filter((f) => inStage(f, stage));
  const ids = here.map((f) => f.id);
  const noms = st.nominations.filter((n) => ids.includes(n.submission_id)).map((n) => { const f = findFilm(n.submission_id); const row = filmRow(f); return { id: n.id, award_name: n.award_name, award_category_id: n.award_category_id, submission_id: f.id, title: f.title, director: f.director, category: f.category, runtime: f.runtime, country: f.country, status: row.status, current_stage_name: row.current_stage_name, rating: row.rating }; });
  return ok({ success: true, categories: st.awardCategories, availableJury: st.jury.map((j) => ({ id: j.id, email: j.email, name: j.name, group_key: 'jury' })), nominations: noms, categoryJuryAssignments: st.categoryJury.map((c) => ({ ...c })), stage: stageRef(stage), votingStats: votingStats(stage, [...new Set(noms.map((n) => n.submission_id))]) });
}

function setCategoryJury(awardName, awardCategoryId, juryUserId, assign, stage) {
  const st = getState();
  const exists = st.categoryJury.find((c) => lower(c.award_name) === lower(awardName) && c.jury_user_id === juryUserId);
  const round = stage ? stage.order : 1;
  const filmIds = st.nominations.filter((n) => lower(n.award_name) === lower(awardName)).map((n) => n.submission_id).filter((id) => { const f = findFilm(id); return f && (!stage || inStage(f, stage)); });
  if (assign && !exists) {
    st.categoryJury.push({ id: newId('categoryJury'), award_name: awardName, award_category_id: awardCategoryId ?? null, jury_user_id: juryUserId });
    filmIds.forEach((fid) => {
      if (!st.assignments.some((a) => a.film_id === fid && a.round_number === round && a.jury_user_id === juryUserId)) {
        st.assignments.push({ assignment_id: newId('assignment'), film_id: fid, round_number: round, jury_user_id: juryUserId, assignment_status: 'assigned', assigned_at: new Date().toISOString(), completed_at: null });
        log(fid, 'JURY_ASSIGNED', `Assigned ${juryName(juryUserId)} to judge ${awardName}.`);
      }
    });
  } else if (!assign && exists) {
    st.categoryJury = st.categoryJury.filter((c) => c !== exists);
    filmIds.forEach((fid) => {
      const stillCovered = st.nominations.some((n) => n.submission_id === fid && lower(n.award_name) !== lower(awardName) && st.categoryJury.some((c) => lower(c.award_name) === lower(n.award_name) && c.jury_user_id === juryUserId));
      if (stillCovered) return;
      st.assignments = st.assignments.filter((a) => !(a.film_id === fid && a.round_number === round && a.jury_user_id === juryUserId && !st.reviews.some((r) => r.assignment_id === a.assignment_id)));
      log(fid, 'JURY_REMOVED', `Removed ${juryName(juryUserId)} from ${awardName}.`);
    });
  }
}

function toggleCategoryJury({ body }) {
  const st = getState();
  const jid = Number(body.jury_user_id);
  const assigned = !st.categoryJury.some((c) => lower(c.award_name) === lower(body.award_name) && c.jury_user_id === jid);
  setCategoryJury(body.award_name, body.award_category_id, jid, assigned, findStage(body.stage_id));
  return ok({ success: true, assigned, message: assigned ? 'Juror assigned.' : 'Juror removed.' });
}

function assignAllCategoryJury({ body }) {
  const st = getState();
  const stage = findStage(body.stage_id);
  st.jury.forEach((j) => setCategoryJury(body.award_name, body.award_category_id, j.id, body.assign !== false, stage));
  return ok({ success: true, message: body.assign === false ? 'All jurors removed.' : 'All jurors assigned.' });
}

function advanceToResults({ body }) {
  const st = getState();
  const current = findStage(body.current_stage_id);
  if (current) {
    const ids = st.films.filter((f) => inStage(f, current)).map((f) => f.id);
    const stats = votingStats(current, ids);
    if (stats.pendingAssignments > 0) return fail(400, `${stats.pendingAssignments} jury review${stats.pendingAssignments === 1 ? ' is' : 's are'} still pending.`, { pendingCount: stats.pendingAssignments, pending: stats.pendingList.map((p) => ({ id: p.filmId, title: p.filmTitle, jury_name: p.juryName })) });
  }
  const r = advanceBetween(body, (cur) => st.films.filter((f) => inStage(f, cur)), 'There are no films to advance from this stage.');
  if (r.error) return r.error;
  return ok({ success: true, message: `${r.count} film${r.count === 1 ? '' : 's'} advanced to ${r.target.unique_name}.`, advancedCount: r.count, targetStage: r.target.unique_name, targetStageId: r.target.id });
}

function nomObject(n, stage, extra = {}) {
  const f = findFilm(n.submission_id);
  const row = filmRow(f);
  const jr = juryRating(f.id, n.award_name, stage);
  return { nomination_id: n.id, award_name: n.award_name, award_category_id: n.award_category_id, is_winner: n.is_winner ? 1 : 0, submission_id: f.id, title: f.title, director: f.director, category: f.category, country: f.country, runtime: f.runtime, runtime_minutes: f.runtime, status: row.status, current_stage_name: row.current_stage_name, jury_rating: jr.rating.toFixed(2), review_count: jr.count, ...extra };
}

function finalistsBoard({ params }) {
  const st = getState();
  const stage = findStage(params.stage_id) || null;
  const here = st.films.filter((f) => inStage(f, stage));
  const ids = here.map((f) => f.id);
  const noms = st.nominations.filter((n) => ids.includes(n.submission_id)).map((n) => nomObject(n, stage));
  const byCat = {};
  st.awardCategories.forEach((c) => { byCat[c.name] = noms.filter((n) => lower(n.award_name) === lower(c.name)).sort((a, b) => Number(b.jury_rating) - Number(a.jury_rating)); });
  const plain = (f) => { const row = filmRow(f); const jr = juryRating(f.id, null, stage); return { submission_id: f.id, title: f.title, director: f.director, category: f.category, country: f.country, runtime: f.runtime, runtime_minutes: f.runtime, status: row.status, current_stage_name: row.current_stage_name, jury_rating: Number(jr.rating.toFixed(2)), review_count: jr.count }; };
  const nominatedIds = new Set(noms.map((n) => n.submission_id));
  return ok({ success: true, categories: st.awardCategories, finalistsByCategory: byCat, allStageFinalists: here.map(plain), unassignedFinalists: here.filter((f) => !nominatedIds.has(f.id)).map(plain), finalistNoms: noms, stage: stageRef(stage) });
}

function selectWinner({ body }) {
  const st = getState();
  const id = Number(body.submission_id);
  const film = findFilm(id);
  if (!film) return fail(404, 'Submission not found.');
  st.nominations.forEach((n) => { if (lower(n.award_name) === lower(body.award_name)) n.is_winner = 0; });
  let nom = st.nominations.find((n) => n.submission_id === id && lower(n.award_name) === lower(body.award_name));
  if (!nom) { nom = { id: newId('nomination'), award_name: body.award_name, award_category_id: body.award_category_id ?? null, submission_id: id, is_winner: 0 }; st.nominations.push(nom); }
  nom.is_winner = 1;
  log(id, 'WINNER_SELECTED', `Selected as the winner of ${body.award_name}.`);
  return ok({ success: true, message: `${film.title} is the winner of ${body.award_name}.`, award_name: body.award_name, submission_id: id, filmTitle: film.title });
}

function removeWinner({ body }) {
  const st = getState();
  const id = Number(body.submission_id);
  const nom = st.nominations.find((n) => n.submission_id === id && lower(n.award_name) === lower(body.award_name));
  if (nom) { nom.is_winner = 0; log(id, 'WINNER_REVOKED', `Winner of ${body.award_name} revoked.`); }
  return ok({ success: true, message: 'Winner removed.' });
}

function advanceToWinners({ body }) {
  const st = getState();
  const winners = new Set(st.nominations.filter((n) => n.is_winner).map((n) => n.submission_id));
  const r = advanceBetween(body, (cur) => st.films.filter((f) => inStage(f, cur) && winners.has(f.id)), 'Select at least one winner first.');
  if (r.error) return r.error;
  return ok({ success: true, message: `${r.count} winner${r.count === 1 ? '' : 's'} moved to ${r.target.unique_name}.`, advancedCount: r.count, targetStage: r.target.unique_name });
}

function winnersBoard({ params }) {
  const st = getState();
  const stage = findStage(params.stage_id) || st.stages[st.stages.length - 1];
  const here = st.films.filter((f) => inStage(f, stage));
  const ids = new Set(here.map((f) => f.id));
  const noms = st.nominations.filter((n) => ids.has(n.submission_id) || n.is_winner).map((n) => nomObject(n, stage, { synopsis: findFilm(n.submission_id)?.synopsis }));
  const categoryWinners = st.awardCategories.map((c) => {
    const list = noms.filter((n) => lower(n.award_name) === lower(c.name));
    const winner = list.find((n) => n.is_winner) || null;
    return { category_id: c.id, category_name: c.name, order_index: c.order_index, winner, nominees: list.filter((n) => !n.is_winner).sort((a, b) => Number(b.jury_rating) - Number(a.jury_rating)), total_nominees: list.length };
  });
  const winnerIds = new Set(noms.filter((n) => n.is_winner).map((n) => n.submission_id));
  const unassigned = here.filter((f) => !winnerIds.has(f.id)).map((f) => ({ submission_id: f.id, title: f.title, director: f.director, category: f.category, country: f.country, runtime: f.runtime, runtime_minutes: f.runtime, synopsis: f.synopsis, status: filmRow(f).status, current_stage_name: filmRow(f).current_stage_name }));
  return ok({ success: true, categories: st.awardCategories, categoryWinners, unassignedWinners: unassigned, finalistNoms: noms, stage: stageRef(stage), stats: { totalCategories: st.awardCategories.length, awardedCategories: categoryWinners.filter((c) => c.winner).length, totalWinningFilms: winnerIds.size } });
}

/* ── activity ────────────────────────────────────────── */

function filteredLogs(params) {
  const st = getState();
  let logs = st.logs.slice();
  if (params.action && params.action !== 'ALL') logs = logs.filter((l) => l.action === params.action);
  if (params.group) logs = logs.filter((l) => l.actor_group_key === params.group);
  if (params.submissionId) logs = logs.filter((l) => String(l.submission_id) === String(params.submissionId));
  if (params.startDate) logs = logs.filter((l) => l.created_at >= new Date(`${params.startDate}T00:00:00`).toISOString());
  if (params.endDate) logs = logs.filter((l) => l.created_at <= new Date(`${params.endDate}T23:59:59`).toISOString());
  if (params.search) {
    const q = String(params.search).toLowerCase();
    logs = logs.filter((l) => `${findFilm(l.submission_id)?.title || ''} ${l.actor_name} ${l.actor_email || ''} ${l.notes}`.toLowerCase().includes(q));
  }
  return logs.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
}

const logRow = (l) => { const f = findFilm(l.submission_id); return { id: l.id, submission_id: l.submission_id, action: l.action, notes: l.notes, created_at: l.created_at, actor_user_id: l.actor_user_id, film_title: f?.title || null, film_director: f?.director || null, category_name: f?.category || null, current_stage_name: f ? filmRow(f).current_stage_name : null, event_id: getState().eventId, actor_name: l.actor_name, actor_thumbnail_pic: null, actor_email: l.actor_email, actor_group: l.actor_group_key === 'jury' ? 'Jury' : 'Admin', actor_group_key: l.actor_group_key }; };

function activityLogs({ params }) {
  const st = getState();
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(params.limit) || 25));
  const all = filteredLogs(params);
  const actionCounts = {};
  st.logs.forEach((l) => { actionCounts[l.action] = (actionCounts[l.action] || 0) + 1; });
  return ok({ success: true, logs: all.slice((page - 1) * limit, page * limit).map(logRow), total: all.length, page, limit, totalPages: Math.max(1, Math.ceil(all.length / limit)), actionCounts, isJuryUser: false });
}

function activityExport({ params }) {
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = filteredLogs(params).map(logRow).map((l) => [l.id, l.created_at, new Date(l.created_at).toLocaleString(), l.film_title, l.action, l.actor_name, l.actor_group, l.notes]);
  const text = [['Log ID', 'Timestamp UTC', 'Date & Time (Local)', 'Film Title', 'Action Type', 'Performed By', 'Role / Group', 'Activity Details'], ...rows].map((r) => r.map(esc).join(',')).join('\n');
  return ok(new Blob([text], { type: 'text/csv' }));
}

/* ── flags ───────────────────────────────────────────── */

const flagOut = (f) => ({ id: f.id, event_id: f.event_id, label: f.label, color: f.color, is_active: f.is_active, sort_order: f.sort_order, created_at: f.created_at });
const validHex = (c) => (/^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? c : '#e05252');

function listFlags() { const list = flagsList(); return ok({ data: list.map(flagOut), total: list.length }); }

function createFlag({ body }) {
  const st = getState();
  if (!String(body.label || '').trim()) return fail(400, 'Label is required.');
  const f = { id: `flag-${st.eventId}-${Date.now().toString(36)}`, event_id: st.eventId, label: String(body.label).trim(), color: validHex(body.color), is_active: body.is_active === false || body.is_active === 0 ? 0 : 1, sort_order: Math.max(0, ...st.flags.map((x) => x.sort_order)) + 1, created_at: new Date().toISOString() };
  st.flags.push(f);
  return ok({ message: 'Flag created.', data: flagOut(f) }, 201);
}

function updateFlag({ body, match }) {
  const f = getState().flags.find((x) => x.id === decodeURIComponent(match[1]));
  if (!f) return fail(404, 'Flag not found.');
  if (body.label != null) f.label = String(body.label).trim() || f.label;
  if (body.color != null) f.color = validHex(body.color);
  if (body.is_active != null) f.is_active = body.is_active ? 1 : 0;
  if (body.sort_order != null) f.sort_order = Number(body.sort_order);
  return ok({ message: 'Flag updated.', data: flagOut(f) });
}

function deleteFlag({ match }) {
  const st = getState();
  const id = decodeURIComponent(match[1]);
  if (!st.flags.some((x) => x.id === id)) return fail(404, 'Flag not found.');
  st.flags = st.flags.filter((x) => x.id !== id);
  st.films.forEach((f) => { if (f.flag_id === id) f.flag_id = null; });
  return ok({ message: 'Flag deleted.', id });
}

/* ── route table ─────────────────────────────────────── */

export const ROUTES = [
  ['GET', /^\/submissions\/?$/, listFilms],
  ['GET', /^\/submissions\/activity-logs\/export\/?$/, activityExport],
  ['GET', /^\/submissions\/activity-logs\/?$/, activityLogs],
  ['GET', /^\/submissions\/nominations-board\/?$/, nominationsBoard],
  ['POST', /^\/submissions\/toggle-nomination\/?$/, toggleNomination],
  ['POST', /^\/submissions\/add-award-category\/?$/, addAwardCategory],
  ['POST', /^\/submissions\/remove-award-category\/?$/, removeAwardCategory],
  ['POST', /^\/submissions\/advance-nominations-to-jury\/?$/, advanceNominationsToJury],
  ['GET', /^\/submissions\/jury-voting-board\/?$/, juryVotingBoard],
  ['POST', /^\/submissions\/toggle-category-jury\/?$/, toggleCategoryJury],
  ['POST', /^\/submissions\/assign-all-category-jury\/?$/, assignAllCategoryJury],
  ['POST', /^\/submissions\/advance-to-results\/?$/, advanceToResults],
  ['GET', /^\/submissions\/finalists-board\/?$/, finalistsBoard],
  ['GET', /^\/submissions\/winners-board\/?$/, winnersBoard],
  ['POST', /^\/submissions\/select-winner\/?$/, selectWinner],
  ['POST', /^\/submissions\/remove-winner\/?$/, removeWinner],
  ['POST', /^\/submissions\/advance-to-winners\/?$/, advanceToWinners],
  ['POST', /^\/submissions\/bulk-assign\/?$/, bulkAssign],
  ['POST', /^\/submissions\/bulk-advance\/?$/, bulkAdvance],
  ['POST', /^\/submissions\/bulk-reject\/?$/, bulkReject],
  ['GET', /^\/submissions\/(\d+)\/?$/, getFilm],
  ['PUT', /^\/submissions\/(\d+)\/category\/?$/, updateCategory],
  ['PUT', /^\/submissions\/(\d+)\/stage\/?$/, updateStage],
  ['POST', /^\/submissions\/(\d+)\/advance\/?$/, advanceFilm],
  ['PUT', /^\/submissions\/(\d+)\/status\/?$/, updateStatus],
  ['POST', /^\/submissions\/(\d+)\/reject\/?$/, reject],
  ['POST', /^\/submissions\/(\d+)\/flag\/?$/, flag],
  ['GET', /^\/reviews\/jury\/?$/, listJury],
  ['POST', /^\/reviews\/assign\/?$/, assignJury],
  ['POST', /^\/reviews\/scorecard\/?$/, scorecard],
  ['POST', /^\/reviews\/decision\/?$/, decision],
  ['POST', /^\/reviews\/complete-stage\/?$/, completeStage],
  ['POST', /^\/reviews\/ballot\/?$/, () => ok({ message: 'Ballot saved.' })],
  ['GET', /^\/reviews\/pipeline\/?$/, pipeline],
  ['GET', /^\/reviews\/assignments\/?$/, assignmentsList],
  ['GET', /^\/settings\/flags\/?$/, listFlags],
  ['POST', /^\/settings\/flags\/?$/, createFlag],
  ['PUT', /^\/settings\/flags\/([^/]+)\/?$/, updateFlag],
  ['DELETE', /^\/settings\/flags\/([^/]+)\/?$/, deleteFlag],
];

/** The handler for a request, or null when the demo doesn't answer it (it then goes to the real backend). */
export function matchRoute(method, path) {
  const m = String(method || 'get').toUpperCase();
  for (const [verb, re, handler] of ROUTES) {
    if (verb !== m) continue;
    const match = path.match(re);
    if (match) return { handler, match };
  }
  return null;
}

