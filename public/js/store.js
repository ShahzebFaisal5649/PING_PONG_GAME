// Player data. Signed out it lives in this browser; signed in the server is the record.
import { progress, OPPONENTS } from './shared/rules.js';
import { clearReplays } from './game/replay.js';

const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const write = (key, value) => {
  try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be blocked */ }
};
export const uid = () => (crypto.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

const DEFAULTS = {
  prefs: { mode: '1p', difficulty: 'medium', target: '7', theme: 'neon', deuce: false, powerups: true, sound: true, view: 'angled' },
  bat: 'club', draw: null,
};
const merge = p => ({ ...DEFAULTS, ...p, prefs: { ...DEFAULTS.prefs, ...p?.prefs } });

// Results saved by the earlier version of the game.
function migrateOld() {
  const old = read('pong_history', null);
  if (!old) return [];
  const list = old.map(m => ({
    id: uid(), mode: m.mode === '2p' ? '2p' : '1p', context: 'quick', difficulty: m.difficulty || 'medium', opponent: '', day: '',
    left: +m.left || 0, right: +m.right || 0, target: Math.max(+m.left || 0, +m.right || 0), deuce: false,
    longest: +m.rally || 0, hits: +m.rally || 0, powerups: 0, duration: 60, at: m.at || Date.now(), points: [],
  }));
  write('pong.matches', list);
  write('pong_history', null);
  return list;
}

const oldSettings = read('pong_settings', null);
const migrated = migrateOld();
export const state = {
  user: null,
  server: 'checking',                    // checking | ready | unavailable
  matches: read('pong.matches', migrated),
  profile: merge(read('pong.profile', oldSettings ? { prefs: { ...oldSettings, view: oldSettings.topView ? 'top' : 'angled' } } : {})),
  notes: read('pong.notes', []),
};
let local = { matches: state.matches, profile: state.profile };

const listeners = new Set();
export const subscribe = fn => listeners.add(fn);
const changed = () => listeners.forEach(fn => fn());

export async function api(method, path, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  let res, data;
  try {
    res = await fetch(`/api/${path}`, {
      method, signal: controller.signal, credentials: 'same-origin',
      headers: { 'X-Requested-With': 'pong', ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    data = await res.json();
  } catch {
    throw Object.assign(new Error('The server could not be reached. Check your connection and try again.'), { status: 0 });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status, code: data.code });
  return data;
}

const pendingKey = () => `pong.pending.${state.user.name.toLowerCase()}`;

function adopt(account) {
  state.user = account.user;
  state.matches = account.matches;
  state.profile = merge(account.profile || local.profile);
  if (!account.profile) saveProfile({});
  changed();
}

export async function load() {
  try {
    const me = await api('GET', 'me');
    state.server = 'ready';
    if (me.user) { adopt(me); await flush(); }
    else if (!(await api('GET', 'leaderboard').then(() => true, () => false))) state.server = 'unavailable';
  } catch {
    state.server = 'unavailable';
  }
  changed();
}

export async function signIn(kind, name, password) {
  const account = await api('POST', kind, { name, password });
  state.server = 'ready';
  adopt(account);
  await flush();
}

export async function signOut() {
  await api('POST', 'signout').catch(e => { if (e.status !== 401) throw e; });
  forget();
}

export function forget() {
  state.user = null;
  state.matches = local.matches;
  state.profile = local.profile;
  changed();
}

export const localCount = () => local.matches.length;

export async function importLocal() {
  const out = await api('POST', 'import', { matches: local.matches });
  adopt(out);
  // Anything the server would not take stays on this device.
  const kept = new Set(out.matches.map(m => m.id));
  local.matches = local.matches.filter(m => !kept.has(m.id));
  write('pong.matches', local.matches);
  changed();
  return out.added;
}

let profileTimer;
export function saveProfile(patch) {
  state.profile = merge({ ...state.profile, ...patch, prefs: { ...state.profile.prefs, ...patch.prefs } });
  if (state.user) {
    clearTimeout(profileTimer);
    profileTimer = setTimeout(() => api('PUT', 'profile', { profile: state.profile }).catch(() => {}), 500);
  } else {
    local.profile = state.profile;
    write('pong.profile', state.profile);
  }
}

export function note(title, text, link) {
  state.notes = [{ id: uid(), title, text, link, at: Date.now(), read: false }, ...state.notes].slice(0, 30);
  write('pong.notes', state.notes);
  changed();
}
export function readNotes(clear) {
  state.notes = clear ? [] : state.notes.map(n => ({ ...n, read: true }));
  write('pong.notes', state.notes);
  changed();
}

// A server ticket taken before the match seeds it and makes its result eligible for the leaderboards.
export async function ticket() {
  if (!state.user) return null;
  return api('POST', 'tickets', {}).then(r => r.ticket, () => null);
}

async function flush() {
  const queue = read(pendingKey(), []);
  const left = [];
  for (const item of queue) {
    try { await api('POST', 'matches', item); } catch (e) { if (e.status !== 400) left.push(item); }
    if (!state.matches.some(m => m.id === item.match.id)) state.matches = [item.match, ...state.matches];
  }
  write(pendingKey(), left.length ? left : null);
}

// Returns what changed, so the result screen can show it.
export async function recordMatch(match, ticketId, proof) {
  const before = progress(state.matches);
  state.matches = [match, ...state.matches].slice(0, 500);
  const after = progress(state.matches);
  const earned = after.achievements.filter((a, i) => a.done && !before.achievements[i].done);
  for (const a of earned) note(`Medal earned: ${a.name}`, a.text, '#/trophies');
  if (after.level.n > before.level.n) note(`Level ${after.level.n}`, 'Check the locker for new bats.', '#/locker');

  let saved = 'device';
  if (state.user) {
    const item = { match, ticket: ticketId, proof };
    try {
      const out = await api('POST', 'matches', item);
      match.ranked = out.ranked;
      saved = out.ranked ? 'ranked' : 'account';
    } catch (e) {
      if (e.status !== 400) write(pendingKey(), [...read(pendingKey(), []), item]);
      saved = 'pending';
    }
  } else {
    local.matches = state.matches;
    write('pong.matches', state.matches);
  }
  changed();
  return { xp: after.xp - before.xp, level: after.level, levelled: after.level.n > before.level.n, earned, saved };
}

export async function clearMatches() {
  if (state.user) await api('DELETE', 'matches', {});
  else { local.matches = []; write('pong.matches', []); }
  state.matches = [];
  clearReplays();
  if (state.user) write(pendingKey(), null);
  changed();
}

export const opponentName = m =>
  m.mode === '2p' ? 'Second player' : m.mode === 'practice' ? 'The wall'
    : OPPONENTS.find(o => o.id === m.opponent)?.name || `Computer (${m.difficulty})`;
