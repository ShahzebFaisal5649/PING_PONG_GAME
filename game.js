/* Pong Ultra: simulation, input, rules and records. Rendering is 3D (render3d.js) with a 2D canvas fallback. */

const W = 900, H = 540;
const STEP = 1000 / 60;               // fixed simulation step, so speed is the same on every screen

const THEMES = {
  neon:   { table: '#17406b', line: '#f2efe6', p1: '#f2efe6', p2: '#f5c542', ball: '#ff6a2b' },
  retro:  { table: '#8a4330', line: '#f5e6c8', p1: '#f5e6c8', p2: '#1f2a2a', ball: '#ffd23f' },
  matrix: { table: '#14502f', line: '#dff0e2', p1: '#dff0e2', p2: '#7ddc6f', ball: '#f2efe6' },
  gold:   { table: '#262624', line: '#c9a54a', p1: '#c9a54a', p2: '#e8e4d8', ball: '#ee7b2d' },
};
const DIFFICULTY = {
  easy:   { speed: 4.2,  error: 120, ball: 0.78 },
  medium: { speed: 6.2,  error: 80,  ball: 0.9 },
  hard:   { speed: 8.6,  error: 46,  ball: 1.02 },
  insane: { speed: 11.5, error: 14,  ball: 1.16 },
};
const CFG = { PADDLE_W: 16, PADDLE_H: 110, BALL_SIZE: 16, BASE_SPEED: 6.5, BALL_ACC: 0.25, MAX_SPEED: 15, KEY_SPEED: 9.5 };
const POWERUPS = [
  { type: 'big',   label: 'Big paddle',  color: '#5fd38d', duration: 400 },
  { type: 'small', label: 'Small rival', color: '#e8574a', duration: 380 },
  { type: 'speed', label: 'Speed boost', color: '#f5c542', duration: 350 },
  { type: 'multi', label: 'Multi ball',  color: '#62b6e8', duration: 300 },
];

const $ = id => document.getElementById(id);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Saved data ---------- */
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be blocked */ }
}
const settings = { mode: '1p', difficulty: 'medium', target: '7', theme: 'neon', deuce: false, powerups: true, sound: true, topView: false, ...load('pong_settings', {}) };
if (!THEMES[settings.theme]) settings.theme = 'neon';
if (!DIFFICULTY[settings.difficulty]) settings.difficulty = 'medium';
let history = load('pong_history', []);

/* ---------- State ---------- */
const state = { left: null, right: null, balls: [], particles: [], powerup: null, shakeX: 0, shakeY: 0 };
let phase = 'attract';                 // attract | countdown | playing | over
let paused = false;
let score = { left: 0, right: 0 };
let stats, active = null, shake = 0, countdown = 0, goTimer = 0, lastHit = 'left';
let pointer = { left: null, right: null };
const keys = new Set();
const unlocked = new Set();

const makePaddle = x => ({ x, y: H / 2 - CFG.PADDLE_H / 2, w: CFG.PADDLE_W, h: CFG.PADDLE_H, vy: 0, aim: 0, sign: 0 });
function makeBall(dir) {
  const attract = phase === 'attract';
  const speed = CFG.BASE_SPEED * (attract ? 0.8 : DIFFICULTY[settings.difficulty].ball);
  const angle = (Math.random() - 0.5) * Math.PI / 3;
  return { x: W / 2 - 8, y: H / 2 - 8, size: CFG.BALL_SIZE, speed, vx: dir * speed * Math.cos(angle), vy: speed * Math.sin(angle), trail: [] };
}
function resetCourt() {
  state.left = makePaddle(28);
  state.right = makePaddle(W - 28 - CFG.PADDLE_W);
  state.balls = [];
  state.particles = [];
  state.powerup = null;
  clearPowerup();
}

/* ---------- Flow ---------- */
function startAttract() {
  phase = 'attract';
  paused = false;
  resetCourt();
  if (!still) state.balls = [makeBall(1)];
  document.body.dataset.screen = 'menu';
  setStatus('');
  hideOverlays();
  renderRecords();
}

function startMatch() {
  score = { left: 0, right: 0 };
  stats = { rally: 0, longest: 0, hits: 0, powerups: 0, started: Date.now() };
  unlocked.clear();
  document.body.dataset.screen = 'game';
  window.scrollTo(0, 0);
  $('p1-name').textContent = 'Player 1';
  $('p2-name').textContent = rightName();
  hideOverlays();
  buildPips();
  updateScore();
  phase = 'countdown';
  resetCourt();
  pointer = { left: null, right: null };
  serve(Math.random() < 0.5 ? 1 : -1);
  document.activeElement?.blur();
}

// The countdown is counted in simulation steps, so pausing or leaving also stops it.
function serve(dir) {
  phase = 'countdown';
  paused = false;
  countdown = 126;
  state.balls = [makeBall(dir)];
  state.powerup = null;
  clearPowerup();
  stats.rally = 0;
  updateCombo();
}

function setPaused(value) {
  if (phase !== 'playing' && phase !== 'countdown') return;
  paused = value;
  $('pause-overlay').hidden = !value;
  if (value) $('btn-resume').focus();
  else document.activeElement?.blur();
}
function hideOverlays() { $('pause-overlay').hidden = true; $('gameover-overlay').hidden = true; }
const rightName = () => (settings.mode === '2p' ? 'Player 2' : 'CPU');

function point(side, y) {
  score[side]++;
  shake = still ? 0 : 18;
  spawnParticles(side === 'left' ? W - 8 : 8, y);
  sound('score');
  updateScore();
  const target = Number(settings.target);
  const lead = Math.abs(score.left - score.right);
  if (score[side] >= target && (!settings.deuce || lead >= 2)) return endMatch(side);
  setStatus('');
  serve(side === 'left' ? 1 : -1);     // serve towards the player who lost the point
}

function endMatch(side) {
  phase = 'over';
  state.balls = [];
  clearPowerup();
  const names = { left: 'Player 1', right: rightName() };
  const record = load('pong_rally', 0);
  if (stats.longest > record) save('pong_rally', stats.longest);
  history = [{ mode: settings.mode, difficulty: settings.difficulty, left: score.left, right: score.right, rally: stats.longest, at: Date.now() }, ...history].slice(0, 20);
  save('pong_history', history);
  $('winner-title').textContent = `${names[side]} wins`;
  $('final-scores').textContent = `${score.left} - ${score.right}`;
  $('new-record-badge').hidden = !(stats.longest > record && stats.longest >= 3);
  const secs = Math.round((Date.now() - stats.started) / 1000);
  $('match-stats').innerHTML = [['Longest rally', stats.longest], ['Paddle hits', stats.hits], ['Power-ups taken', stats.powerups], ['Match time', `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`]]
    .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  setStatus('');
  $('gameover-overlay').hidden = false;
  $('btn-play-again').focus();
}

/* ---------- Simulation ---------- */
function step() {
  if (goTimer && --goTimer === 0) setStatus('');
  if (shake > 0.5) { state.shakeX = (Math.random() - 0.5) * shake; state.shakeY = (Math.random() - 0.5) * shake; shake *= 0.82; }
  else { shake = 0; state.shakeX = state.shakeY = 0; }
  updateParticles();
  if (phase === 'over') return;

  if (phase === 'attract') { moveAI(state.left, -1, DIFFICULTY.hard); moveAI(state.right, 1, DIFFICULTY.hard); }
  else {
    movePlayer(state.left, 'left', 'w', 's');
    if (settings.mode === '2p') movePlayer(state.right, 'right', 'arrowup', 'arrowdown');
    else moveAI(state.right, 1, DIFFICULTY[settings.difficulty]);
  }

  if (phase === 'countdown') {
    if (countdown % 42 === 0 && countdown > 0) setStatus(String(countdown / 42));
    if (--countdown <= 0) { phase = 'playing'; setStatus('GO'); goTimer = 40; }
    return;
  }

  for (let i = state.balls.length - 1; i >= 0; i--) {
    const b = state.balls[i];
    b.x += b.vx;
    b.y += b.vy;
    b.trail.push({ x: b.x, y: b.y });
    if (b.trail.length > 24) b.trail.shift();
    if (b.y <= 0) { b.y = 0; b.vy = Math.abs(b.vy); sound('wall'); }
    else if (b.y + b.size >= H) { b.y = H - b.size; b.vy = -Math.abs(b.vy); sound('wall'); }
    if (b.vx < 0 && hits(b, state.left)) bounce(b, state.left, 1, 'left');
    else if (b.vx > 0 && hits(b, state.right)) bounce(b, state.right, -1, 'right');

    const p = state.powerup;
    if (p && Math.hypot(p.x - b.x - 8, p.y - b.y - 8) < 30) applyPowerup(p.def);

    const out = b.x + b.size < 0 ? 'right' : b.x > W ? 'left' : null;
    if (!out) continue;
    state.balls.splice(i, 1);
    if (phase === 'attract') state.balls.push(makeBall(out === 'left' ? 1 : -1));
    else if (state.balls.length === 0) return point(out, b.y + 8);   // extra balls just drop out
  }

  if (phase !== 'playing') return;
  if (settings.powerups && !state.powerup && !active && stats.rally > 0 && Math.random() < 0.004) {
    state.powerup = { x: W * 0.2 + Math.random() * W * 0.6, y: H * 0.15 + Math.random() * H * 0.7, def: POWERUPS[Math.floor(Math.random() * POWERUPS.length)] };
  }
  if (active) {
    active.remaining--;
    $('powerup-bar-fill').style.width = `${(active.remaining / active.def.duration) * 100}%`;
    if (active.remaining <= 0) clearPowerup();
  }
}

function movePlayer(p, side, upKey, downKey) {
  const before = p.y;
  const up = keys.has(upKey), down = keys.has(downKey);
  if (up || down) { pointer[side] = null; p.y += (down - up) * CFG.KEY_SPEED; }   // keys take over from the mouse
  else if (pointer[side] !== null) p.y += (pointer[side] - p.h / 2 - p.y) * 0.32;
  p.y = clamp(p.y, 0, H - p.h);
  p.vy = p.y - before;
}

function moveAI(p, side, level) {
  const ball = state.balls.filter(b => Math.sign(b.vx) === side).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
  if (!ball) { p.sign = 0; p.aim = H / 2 - p.h / 2; }
  else if (p.sign !== side) {          // choose a target once per approach, with a human-like error
    p.sign = side;
    p.error = (Math.random() - 0.5) * 2 * level.error;
  }
  if (ball) p.aim = predictY(ball, p.x) - p.h / 2 + (p.error || 0);
  const before = p.y;
  p.y = clamp(p.y + clamp(p.aim - p.y, -level.speed, level.speed), 0, H - p.h);
  p.vy = p.y - before;
}

// Where the ball will cross x = targetX, folding in the wall bounces.
function predictY(b, targetX) {
  const range = H - b.size;
  let y = b.y + b.vy * Math.max(0, (targetX - b.x) / b.vx);
  y = ((y % (range * 2)) + range * 2) % (range * 2);
  return (y > range ? range * 2 - y : y) + b.size / 2;
}

const hits = (b, p) => b.x < p.x + p.w && b.x + b.size > p.x && b.y < p.y + p.h && b.y + b.size > p.y;

function bounce(b, pad, dir, side) {
  const rel = clamp((b.y + b.size / 2 - (pad.y + pad.h / 2)) / (pad.h / 2), -1, 1);
  const angle = rel * (Math.PI / 3.8);
  b.speed = Math.min(b.speed + CFG.BALL_ACC, CFG.MAX_SPEED);
  b.vx = dir * b.speed * Math.cos(angle);
  b.vy = b.speed * Math.sin(angle) + pad.vy * 0.14 + (Math.random() - 0.5) * 0.4;
  b.x = dir > 0 ? pad.x + pad.w + 0.5 : pad.x - b.size - 0.5;
  pad.sign = 0;
  sound('hit');
  if (phase === 'attract') return;
  lastHit = side;
  stats.hits++;
  stats.rally++;
  stats.longest = Math.max(stats.longest, stats.rally);
  if ([5, 10, 20].includes(stats.rally)) announce(`rally${stats.rally}`, `${stats.rally} hit rally`);
  updateCombo();
}

/* ---------- Power-ups: they reward whoever hit the ball last ---------- */
function applyPowerup(def) {
  state.powerup = null;
  const own = state[lastHit], rival = state[lastHit === 'left' ? 'right' : 'left'];
  if (def.type === 'big') own.h = CFG.PADDLE_H * 1.7;
  if (def.type === 'small') rival.h = CFG.PADDLE_H * 0.55;
  if (def.type === 'speed') for (const b of state.balls) setSpeed(b, Math.min(b.speed * 1.4, CFG.MAX_SPEED));
  if (def.type === 'multi' && state.balls.length < 3) {
    const src = state.balls[0];
    state.balls.push({ ...src, vy: -src.vy || 3, trail: [] });
  }
  own.y = clamp(own.y, 0, H - own.h);
  active = { def, remaining: def.duration };
  stats.powerups++;
  sound('powerup');
  $('powerup-bar-wrap').hidden = false;
  $('powerup-bar-label').textContent = `${def.label} (${lastHit === 'left' ? 'Player 1' : rightName()})`;
  announce('powerup', 'First power-up');
}
function setSpeed(b, speed) {
  const k = speed / (Math.hypot(b.vx, b.vy) || 1);
  b.vx *= k; b.vy *= k; b.speed = speed;
}
function clearPowerup() {
  if (active) {
    for (const p of [state.left, state.right]) { p.h = CFG.PADDLE_H; p.y = clamp(p.y, 0, H - p.h); }
    if (active.def.type === 'speed') for (const b of state.balls) setSpeed(b, CFG.BASE_SPEED * DIFFICULTY[settings.difficulty].ball);
    if (active.def.type === 'multi') state.balls.length = Math.min(state.balls.length, 1);
    active = null;
  }
  $('powerup-bar-wrap').hidden = true;
}

function spawnParticles(x, y) {
  if (still) return;
  for (let i = 0; i < 36; i++) {
    const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 6;
    state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1 });
  }
}
function updateParticles() {
  for (const p of state.particles) { p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.vy *= 0.96; p.life -= 0.025; }
  state.particles = state.particles.filter(p => p.life > 0);
}

/* ---------- HUD ---------- */
const setStatus = text => { $('status-text').textContent = text; };
function updateScore() {
  for (const side of ['left', 'right']) {
    $(`score-${side}`).textContent = score[side];
    [...$(`pips-${side}`).children].forEach((pip, i) => pip.classList.toggle('filled', i < score[side]));
  }
}
function buildPips() {
  for (const id of ['pips-left', 'pips-right']) $(id).innerHTML = '<i></i>'.repeat(Number(settings.target));
}
function updateCombo() { $('combo-display').textContent = stats.rally >= 3 ? `Rally ${stats.rally}` : ''; }
let popupTimer;
function announce(key, text) {
  if (unlocked.has(key)) return;
  unlocked.add(key);
  $('achievement-popup').textContent = text;
  clearTimeout(popupTimer);
  popupTimer = setTimeout(() => { $('achievement-popup').textContent = ''; }, 2000);
}
function renderRecords() {
  const solo = history.filter(m => m.mode === '1p' && m.difficulty === settings.difficulty);
  const wins = solo.filter(m => m.left > m.right).length;
  $('best-score-display').textContent = history.length
    ? `Against the ${settings.difficulty} computer: ${wins} won, ${solo.length - wins} lost. Longest rally ever: ${load('pong_rally', 0)}.`
    : 'No matches yet. Your results are saved in this browser.';
  $('history').innerHTML = history.slice(0, 5).map(m => `<li><span>${m.mode === '2p' ? 'Two players' : `Computer, ${DIFFICULTY[m.difficulty] ? m.difficulty : 'medium'}`}</span><span>${Number(m.left)} - ${Number(m.right)}</span></li>`).join('');
  $('btn-clear').hidden = !history.length;
}

/* ---------- Sound ---------- */
let audio;
function sound(type) {
  if (!settings.sound || phase === 'attract') return;
  try {
    audio ??= new AudioContext();
    const t = audio.currentTime, osc = audio.createOscillator(), gain = audio.createGain();
    const [from, to, length] = { hit: [520, 300, 0.07], wall: [240, 180, 0.06], score: [300, 700, 0.3], powerup: [400, 900, 0.22] }[type];
    osc.type = type === 'hit' ? 'square' : 'sine';
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + length);
  } catch { /* audio is optional */ }
}

/* ---------- 2D fallback ---------- */
function flatRenderer(container) {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H; canvas.className = 'flat';
  container.prepend(canvas);
  const g = canvas.getContext('2d');
  let theme = THEMES[settings.theme];
  return {
    canvas,
    setTheme(t) { theme = t; },
    setTopView() {},
    courtY(x, y) {
      const r = canvas.getBoundingClientRect(), scale = Math.min(r.width / W, r.height / H);
      return (y - (r.height - H * scale) / 2) / scale;
    },
    render(s) {
      g.fillStyle = theme.table; g.fillRect(0, 0, W, H);
      g.fillStyle = theme.line;
      for (let y = 8; y < H; y += 34) g.fillRect(W / 2 - 2, y, 4, 18);
      g.fillStyle = theme.p1; g.fillRect(s.left.x, s.left.y, s.left.w, s.left.h);
      g.fillStyle = theme.p2; g.fillRect(s.right.x, s.right.y, s.right.w, s.right.h);
      const dot = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
      for (const b of s.balls) dot(b.x + 8, b.y + 8, 8, theme.ball);
      for (const p of s.particles) dot(p.x, p.y, 4 * p.life, theme.line);
      if (s.powerup) dot(s.powerup.x, s.powerup.y, 18, s.powerup.def.color);
    },
  };
}

/* ---------- Input ---------- */
function aim(event, view) {
  const rect = view.canvas.getBoundingClientRect();
  const y = view.courtY(event.clientX - rect.left, event.clientY - rect.top);
  if (y === null) return;
  const side = settings.mode === '2p' && event.pointerType === 'touch' && event.clientX > rect.left + rect.width / 2 ? 'right' : 'left';
  pointer[side] = clamp(y, 0, H);
}

function bindGroup(id, key, onChange) {
  const buttons = [...$(id).querySelectorAll('button')];
  const paint = () => buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === String(settings[key]))));
  buttons.forEach(b => b.addEventListener('click', () => { settings[key] = b.dataset.value; paint(); save('pong_settings', settings); onChange?.(); }));
  paint();
}

/* ---------- Boot ---------- */
async function boot() {
  const container = $('canvas-container');
  let view;
  try {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('WebGL is not available');
    const { createRenderer } = await import('./render3d.js');
    view = createRenderer(container);
  } catch (error) {
    console.warn('Using the 2D table:', error.message);
    view = flatRenderer(container);
    $('view-note').textContent = '3D is not available on this device, so the flat table is shown.';
    $('btn-view').hidden = true;
  }

  const applyTheme = () => view.setTheme(THEMES[settings.theme]);
  bindGroup('mode-group', 'mode', () => syncMode());
  bindGroup('diff-group', 'difficulty', renderRecords);
  bindGroup('score-limit-group', 'target');
  bindGroup('theme-group', 'theme', applyTheme);
  const syncMode = () => $('diff-group').querySelectorAll('button').forEach(b => { b.disabled = settings.mode === '2p'; });
  syncMode();
  applyTheme();

  for (const key of ['deuce', 'powerups']) {
    $(key).checked = settings[key];
    $(key).addEventListener('change', e => { settings[key] = e.target.checked; save('pong_settings', settings); });
  }
  const paintToggles = () => {
    $('btn-sound').textContent = settings.sound ? 'Sound on' : 'Sound off';
    $('btn-sound').setAttribute('aria-pressed', String(settings.sound));
    $('btn-view').textContent = settings.topView ? 'Angled view' : 'Top view';
    $('btn-view').setAttribute('aria-pressed', String(settings.topView));
    view.setTopView(settings.topView);
  };
  paintToggles();
  $('btn-sound').onclick = () => { settings.sound = !settings.sound; save('pong_settings', settings); paintToggles(); };
  $('btn-view').onclick = () => { settings.topView = !settings.topView; save('pong_settings', settings); paintToggles(); };
  $('btn-play').onclick = startMatch;
  $('btn-play-again').onclick = startMatch;
  $('btn-restart').onclick = startMatch;
  $('btn-resume').onclick = () => setPaused(false);
  $('btn-pause-hud').onclick = () => setPaused(!paused);
  $('btn-to-menu').onclick = () => (phase === 'over' ? startAttract() : setPaused(true));
  $('btn-pause-to-menu').onclick = startAttract;
  $('btn-gameover-to-menu').onclick = startAttract;
  $('btn-clear').onclick = () => { history = []; save('pong_history', history); save('pong_rally', 0); renderRecords(); };

  const onPointer = e => { if (phase !== 'attract' && !paused) aim(e, view); };
  view.canvas.addEventListener('pointermove', onPointer);
  view.canvas.addEventListener('pointerdown', onPointer);
  addEventListener('keydown', e => {
    const key = e.key.toLowerCase();
    const inGame = phase === 'playing' || phase === 'countdown';
    if (inGame && (key === 'escape' || key === 'p' || (key === ' ' && !(e.target instanceof HTMLButtonElement)))) {
      e.preventDefault();
      return setPaused(!paused);
    }
    if (inGame && key.startsWith('arrow')) e.preventDefault();
    keys.add(key);
  });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());
  document.addEventListener('visibilitychange', () => { if (document.hidden && phase === 'playing') setPaused(true); });

  startAttract();
  let onScreen = true, last = performance.now(), lag = 0;
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(container);
  const frame = now => {
    requestAnimationFrame(frame);
    lag += Math.min(100, now - last);
    last = now;
    for (; lag >= STEP; lag -= STEP) if (!paused) step();
    if (onScreen) view.render(state, now);
  };
  requestAnimationFrame(frame);
}

boot();
