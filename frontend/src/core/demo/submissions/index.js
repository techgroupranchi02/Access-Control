/**
 * Submissions demo layer (ADR 0011): an axios adapter that answers the Submissions, Reviews and Flags calls of the
 * festivals the backend marks as demo (GET /events/:id/config → demo.submissions, from DEMO_SUBMISSIONS_EVENT_IDS).
 *
 * For those festivals the request never reaches the server; it is answered from the in-memory demo store, so every
 * existing screen works unchanged and nothing is written to the database. Every other festival, and every call the
 * route table doesn't know, goes to the real backend as before.
 */

import axios, { AxiosError } from 'axios';
import { initState, getState } from './store';
import { matchRoute, exportCsvText } from './handlers';

const STORAGE_KEY = 'fc_demo_submissions';
const enabledEvents = new Set();
const options = {};
let initPromise = null;

function loadStored() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    (raw ? JSON.parse(raw) : []).forEach((id) => enabledEvents.add(String(id)));
  } catch { /* storage unavailable: the config call sets the flag again */ }
}
loadStored();

function saveStored() {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...enabledEvents])); } catch { /* ignore */ }
}

/** Turn the demo on or off for one festival (called from the festival config). */
export function setDemoSubmissions(eventId, enabled, opts = {}) {
  if (eventId == null) return;
  const key = String(eventId);
  if (enabled) {
    enabledEvents.add(key);
    options[key] = { ...options[key], ...opts };
  } else {
    enabledEvents.delete(key);
  }
  saveStored();
}

export const isDemoSubmissions = (eventId) => eventId != null && enabledEvents.has(String(eventId));

const headerOf = (config, name) => {
  const h = config.headers || {};
  return (typeof h.get === 'function' ? h.get(name) : undefined) ?? h[name] ?? h[name.toLowerCase()];
};

/** The request path relative to the API base, without the query string. */
function pathOf(config) {
  let url = String(config.url || '');
  const base = String(config.baseURL || '');
  if (base && url.startsWith(base)) url = url.slice(base.length);
  url = url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/api(?=\/)/, '');
  const q = url.indexOf('?');
  return { path: q >= 0 ? url.slice(0, q) : url, query: q >= 0 ? url.slice(q + 1) : '' };
}

/** True when this request belongs to a demo festival and the demo answers it. */
export function isDemoRequest(config) {
  if (!config || !isDemoSubmissions(headerOf(config, 'X-Event-Id'))) return false;
  return Boolean(matchRoute(config.method, pathOf(config).path));
}

/** Build the store on first use, with the festival's real review stages (a read through the normal backend). */
function ensureState(eventId, config) {
  const st = getState();
  if (st && String(st.eventId) === String(eventId)) return Promise.resolve();
  if (initPromise && initPromise.eventId === String(eventId)) return initPromise;
  const headers = { 'X-Event-Id': eventId };
  const auth = headerOf(config, 'Authorization');
  if (auth) headers.Authorization = auth;
  const p = axios.get(`${config.baseURL || '/api'}/settings/review-states`, { headers, withCredentials: true })
    .then((res) => res.data?.data || [])
    .catch(() => [])
    .then((stageRows) => { initState({ eventId, stageRows, actorName: options[String(eventId)]?.actorName }); })
    .finally(() => { if (initPromise === p) initPromise = null; });
  p.eventId = String(eventId);
  initPromise = p;
  return p;
}

function parseBody(data) {
  if (data == null || data === '') return {};
  if (typeof data === 'string') { try { return JSON.parse(data); } catch { return {}; } }
  if (typeof FormData !== 'undefined' && data instanceof FormData) return Object.fromEntries(data.entries());
  return typeof data === 'object' ? data : {};
}

function parseParams(config, query) {
  const params = {};
  new URLSearchParams(query).forEach((v, k) => { params[k] = v; });
  Object.entries(config.params || {}).forEach(([k, v]) => { if (v !== undefined) params[k] = v; });
  return params;
}

/** The axios adapter: answers a demo request from the store with an axios-style response. */
export async function demoAdapter(config) {
  const eventId = headerOf(config, 'X-Event-Id');
  await ensureState(eventId, config);
  const { path, query } = pathOf(config);
  const route = matchRoute(config.method, path);
  // Small delay so loading states look natural
  await new Promise((r) => setTimeout(r, 120));
  let result;
  try {
    result = route
      ? route.handler({ params: parseParams(config, query), body: parseBody(config.data), match: route.match })
      : { status: 404, data: { error: 'Not found.' } };
  } catch (err) {
    console.error('[demo submissions]', err);
    result = { status: 500, data: { error: 'Something went wrong in the demo data.' } };
  }
  const response = { data: result.data, status: result.status, statusText: result.status < 400 ? 'OK' : 'Error', headers: {}, config, request: {} };
  if (result.status >= 400) {
    const code = result.status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST;
    throw new AxiosError(`Request failed with status code ${result.status}`, code, config, response.request, response);
  }
  return response;
}

/** The "Export CSV" of the films list, built in the browser for a demo festival (the real one opens a server URL). */
export async function downloadDemoCsv(eventId, stageId) {
  await ensureState(eventId, { baseURL: import.meta.env.VITE_API_URL || '/api', headers: { Authorization: (() => { try { const t = localStorage.getItem('authToken'); return t ? `Bearer ${t}` : undefined; } catch { return undefined; } })() } });
  const blob = new Blob([exportCsvText(stageId)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `submissions-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
