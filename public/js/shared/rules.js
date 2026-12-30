// Game rules shared by the browser and the server: opponents, daily challenge, experience,
// achievements and match validation. Everything here is pure, so progress is always derived
// from the list of matches and can never drift from it.

export const COURT = { w: 900, h: 540 };

export const DIFFICULTY = {
  easy:   { label: 'Easy',   speed: 4.2,  error: 120, ball: 0.78, weight: 1 },
  medium: { label: 'Medium', speed: 6.2,  error: 80,  ball: 0.9,  weight: 2 },
  hard:   { label: 'Hard',   speed: 8.6,  error: 46,  ball: 1.02, weight: 3 },
  insane: { label: 'Insane', speed: 11.5, error: 14,  ball: 1.16, weight: 5 },
};

export const TABLES = {
  neon:   { label: 'Match black', table: '#141519', line: '#f7f7f7', p1: '#ffffff', p2: '#1b1b1f', ball: '#ffffff' },
  retro:  { label: 'Magenta',     table: '#8e1258', line: '#ffffff', p1: '#ffffff', p2: '#1b1b1f', ball: '#ffffff' },
  matrix: { label: 'Tour blue',   table: '#123f73', line: '#f7f7f7', p1: '#ffffff', p2: '#1b1b1f', ball: '#ff8a1f' },
  gold:   { label: 'Graphite',    table: '#4b4e55', line: '#f7f7f7', p1: '#ffffff', p2: '#101010', ball: '#ff8a1f' },
};

export const BATS = [
  { id: 'club',    name: 'Club',    level: 1, rubber: '#d61c80', wood: '#d3ad78', note: 'The bat everyone starts with.' },
  { id: 'graphite',name: 'Graphite',level: 3, rubber: '#2b2c31', wood: '#8a7a66', note: 'Black rubber on a dark blade.' },
  { id: 'court',   name: 'Court',   level: 5, rubber: '#c3252b', wood: '#e0c296', note: 'Red rubber, pale limba blade.' },
  { id: 'cobalt',  name: 'Cobalt',  level: 8, rubber: '#1e5fbf', wood: '#9b653c', note: 'Blue rubber, walnut handle.' },
  { id: 'ivory',   name: 'Ivory',   level: 12, rubber: '#17875a', wood: '#5a4331', note: 'Green rubber, for long-standing members.' },
];

// Computer players in the Circuit. "edge" is how far from the paddle centre they try to strike,
// which gives sharper returns.
export const OPPONENTS = [
  { id: 'novak',  name: 'Bruno Vale',   style: 'Steady and patient',        speed: 5.0, error: 100, ball: 0.85, edge: 0.0 },
  { id: 'ines',   name: 'Ines Marlow',  style: 'Plays wide angles',         speed: 5.8, error: 88,  ball: 0.9,  edge: 0.55 },
  { id: 'teo',    name: 'Teo Lindqvist',style: 'Quick feet, soft hands',    speed: 7.6, error: 82,  ball: 0.9,  edge: 0.15 },
  { id: 'odile',  name: 'Odile Ferran', style: 'Hits early and hard',       speed: 7.0, error: 62,  ball: 1.08, edge: 0.3 },
  { id: 'kasper', name: 'Kasper Roan',  style: 'Rarely misses a reachable', speed: 8.4, error: 44,  ball: 0.98, edge: 0.2 },
  { id: 'mira',   name: 'Mira Solen',   style: 'Cuts every return',         speed: 9.0, error: 38,  ball: 1.05, edge: 0.7 },
  { id: 'atlas',  name: 'Atlas Quill',  style: 'The circuit holder',        speed: 10.6, error: 24, ball: 1.12, edge: 0.45 },
];

export const ROUNDS = ['Quarter-final', 'Semi-final', 'Final'];

export function newDraw(seed = Date.now()) {
  const rand = seeded(String(seed));
  const pick = list => list[Math.floor(rand() * list.length)];
  return { seed: String(seed), round: 0, out: false, results: [],
    path: [pick(OPPONENTS.slice(0, 3)).id, pick(OPPONENTS.slice(3, 6)).id, 'atlas'] };
}

export function seeded(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export const dayKey = (at = Date.now()) => new Date(at).toISOString().slice(0, 10);

// One rule set per UTC day, the same for everybody.
export function dailyChallenge(day = dayKey()) {
  const rand = seeded('daily:' + day);
  const pick = list => list[Math.floor(rand() * list.length)];
  const twist = pick([
    { name: 'Short paddle', text: 'Your paddle is a third shorter.', paddle: 0.66 },
    { name: 'Fast table', text: 'The ball starts a quarter faster.', ball: 1.25 },
    { name: 'Wide rival', text: 'The computer plays with a longer paddle.', rival: 1.35 },
    { name: 'Power hour', text: 'Power-ups drop twice as often.', drops: 2 },
    { name: 'Heavy spin', text: 'Moving your paddle bends the ball much more.', spin: 3 },
  ]);
  return { day, difficulty: pick(['medium', 'medium', 'hard']), target: pick([5, 7]), powerups: !!twist.drops || rand() < 0.4, ...twist };
}

export const won = m => m.left > m.right;

export const TARGETS = [3, 5, 7, 10];

// The game settings of a match against the computer. The browser plays with them and the server
// replays with them, so a ranked result cannot claim one difficulty and be played on another.
export function rankedOptions({ context, difficulty, target, deuce, powerups, opponent, day }) {
  if (context === 'quick') {
    if (!DIFFICULTY[difficulty] || !TARGETS.includes(target)) return null;
    return { mode: '1p', ai: DIFFICULTY[difficulty], target, deuce: !!deuce, powerups: !!powerups };
  }
  if (context === 'circuit') {
    const i = OPPONENTS.findIndex(o => o.id === opponent);
    if (i < 0 || difficulty !== (i < 3 ? 'medium' : i < 6 ? 'hard' : 'insane')) return null;
    return { mode: '1p', ai: OPPONENTS[i], target: 5, deuce: true, powerups: false };
  }
  if (context === 'daily' && day) {
    const d = dailyChallenge(day);
    if (difficulty !== d.difficulty || target !== d.target) return null;
    return { mode: '1p', ai: DIFFICULTY[d.difficulty], target: d.target, powerups: d.powerups, paddle: d.paddle || 1, rival: d.rival || 1, ball: d.ball || 1, drops: d.drops || 1, spin: d.spin || 1 };
  }
  return null;
}

export function xpFor(m) {
  if (m.mode === '2p') return 15;
  if (m.mode === 'practice') return 5 + Math.min(m.longest, 100) * 2;
  const weight = DIFFICULTY[m.difficulty]?.weight || 2;
  return 20 + m.left * 8 + Math.min(m.longest, 60) * 2 + (won(m) ? 40 * weight : 0);
}

export function level(xp) {
  const n = Math.floor(Math.sqrt(xp / 120)) + 1;
  const floor = 120 * (n - 1) ** 2, next = 120 * n ** 2;
  return { n, xp, floor, next, progress: (xp - floor) / (next - floor) };
}

// Largest deficit the left player came back from.
export function deficit(m) {
  let l = 0, r = 0, worst = 0;
  for (const p of m.points || []) { p.w === 'left' ? l++ : r++; worst = Math.max(worst, r - l); }
  return worst;
}

export function streak(matches, today = dayKey()) {
  const days = new Set(matches.map(m => dayKey(m.at)));
  let n = 0, t = Date.parse(today);
  if (!days.has(today)) t -= 864e5;
  while (days.has(dayKey(t))) { n++; t -= 864e5; }
  return n;
}

function bestStreak(matches) {
  const days = [...new Set(matches.map(m => dayKey(m.at)))].sort();
  let best = 0, run = 0, prev = 0;
  for (const d of days) { const t = Date.parse(d); run = t - prev === 864e5 ? run + 1 : 1; prev = t; best = Math.max(best, run); }
  return best;
}

const solo = ms => ms.filter(m => m.mode === '1p');
const count = (ms, f) => ms.filter(f).length;
export const ACHIEVEMENTS = [
  { id: 'first',    name: 'On the board',     text: 'Win a match against the computer.', tier: 'bronze', goal: 1,  value: ms => count(solo(ms), won) },
  { id: 'regular',  name: 'Regular',          text: 'Finish 10 matches.',                tier: 'bronze', goal: 10, value: ms => ms.length },
  { id: 'veteran',  name: 'Club veteran',     text: 'Finish 50 matches.',                tier: 'silver', goal: 50, value: ms => ms.length },
  { id: 'rally10',  name: 'Ten up',           text: 'Keep a rally going for 10 hits.',   tier: 'bronze', goal: 10, value: ms => Math.max(0, ...ms.map(m => m.longest)) },
  { id: 'rally30',  name: 'Marathon',         text: 'Keep a rally going for 30 hits.',   tier: 'gold',   goal: 30, value: ms => Math.max(0, ...ms.map(m => m.longest)) },
  { id: 'clean',    name: 'Clean sheet',      text: 'Win without dropping a point.',     tier: 'silver', goal: 1,  value: ms => count(solo(ms), m => won(m) && m.right === 0) },
  { id: 'comeback', name: 'Comeback',         text: 'Win after trailing by 3 points.',   tier: 'silver', goal: 1,  value: ms => count(solo(ms), m => won(m) && deficit(m) >= 3) },
  { id: 'hard',     name: 'Hard to beat',     text: 'Win a match on Hard.',              tier: 'silver', goal: 1,  value: ms => count(solo(ms), m => won(m) && m.context === 'quick' && m.difficulty === 'hard') },
  { id: 'insane',   name: 'Nerves of steel',  text: 'Win a match on Insane.',            tier: 'gold',   goal: 1,  value: ms => count(solo(ms), m => won(m) && m.context === 'quick' && m.difficulty === 'insane') },
  { id: 'champion', name: 'Circuit champion', text: 'Win the Circuit final.',            tier: 'gold',   goal: 1,  value: ms => count(ms, m => m.context === 'circuit' && m.opponent === 'atlas' && won(m)) },
  { id: 'daily',    name: 'Daily winner',     text: 'Beat three daily challenges.',      tier: 'silver', goal: 3,  value: ms => new Set(ms.filter(m => m.context === 'daily' && won(m)).map(m => m.day)).size },
  { id: 'streak',   name: 'Three in a row',   text: 'Play on three days running.',       tier: 'bronze', goal: 3,  value: bestStreak },
  { id: 'wall',     name: 'Wall work',        text: 'Return 25 balls in practice.',      tier: 'bronze', goal: 25, value: ms => Math.max(0, ...ms.filter(m => m.mode === 'practice').map(m => m.longest)) },
];

export function progress(matches) {
  const xp = matches.reduce((sum, m) => sum + xpFor(m), 0);
  const achievements = ACHIEVEMENTS.map(a => {
    const value = Math.min(a.value(matches), a.goal);
    return { ...a, value, done: value >= a.goal };
  });
  return { xp, level: level(xp), achievements };
}

const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

// Returns a cleaned match, or a string explaining why it cannot be accepted.
// `imported` allows results from before point by point detail was recorded; they are never ranked.
export function cleanMatch(raw, { imported = false } = {}) {
  if (!raw || typeof raw !== 'object') return 'No match data.';
  const { mode, context, difficulty } = raw;
  if (!['1p', '2p', 'practice'].includes(mode)) return 'Unknown mode.';
  if (!['quick', 'circuit', 'daily', 'practice'].includes(context)) return 'Unknown match type.';
  if (!DIFFICULTY[difficulty]) return 'Unknown difficulty.';
  if (typeof raw.id !== 'string' || !/^[\w-]{8,40}$/.test(raw.id)) return 'Missing match id.';
  if (!int(raw.left, 0, 60) || !int(raw.right, 0, 60) || !int(raw.target, 0, 10)) return 'Score is out of range.';
  if (!int(raw.longest, 0, 2000) || !int(raw.hits, 0, 20000) || !int(raw.powerups, 0, 500) || !int(raw.duration, 1, 7200)) return 'Statistics are out of range.';
  if (raw.longest > raw.hits) return 'Rally is longer than the match.';
  if (!int(raw.at, 1.6e12, Date.now() + 864e5)) return 'Date is not valid.';
  const points = Array.isArray(raw.points) ? raw.points.slice(0, 130) : [];
  const clean = points.map(p => ({ w: p?.w === 'left' ? 'left' : 'right', r: int(p?.r, 0, 2000) ? p.r : 0, y: int(p?.y, 0, 100) ? p.y : 50 }));
  if (mode !== 'practice' && !(imported && !clean.length)) {
    const high = Math.max(raw.left, raw.right), lead = Math.abs(raw.left - raw.right);
    if (!raw.target || high < raw.target || lead < (raw.deuce ? 2 : 1)) return 'The match is not finished.';
    if (clean.length !== raw.left + raw.right || clean.filter(p => p.w === 'left').length !== raw.left) return 'Points do not add up to the score.';
    if (raw.duration < clean.length * 2) return 'The match was too short for that score.';
  }
  const known = OPPONENTS.some(o => o.id === raw.opponent);
  return {
    id: raw.id, mode, context, difficulty, opponent: known ? raw.opponent : '',
    day: context === 'daily' && /^\d{4}-\d\d-\d\d$/.test(raw.day) ? raw.day : '',
    left: raw.left, right: raw.right, target: raw.target, deuce: !!raw.deuce,
    longest: raw.longest, hits: raw.hits, powerups: raw.powerups, duration: raw.duration, at: raw.at, points: clean,
  };
}
