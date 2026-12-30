// Fixed-step Pong simulation. No DOM and no timers, so it behaves the same on every screen
// and can be run in tests.
import { COURT, DIFFICULTY } from '../shared/rules.js';

const { w: W, h: H } = COURT;
export const STEP = 1000 / 60;
export const CFG = { paddleW: 16, paddleH: 110, ball: 16, baseSpeed: 6.5, accel: 0.25, maxSpeed: 15, keySpeed: 9.5 };
export const POWERUPS = [
  { type: 'big',   label: 'Big paddle',  color: '#5fd38d', duration: 400 },
  { type: 'small', label: 'Small rival', color: '#e8574a', duration: 380 },
  { type: 'speed', label: 'Speed boost', color: '#f5c542', duration: 350 },
  { type: 'multi', label: 'Multi ball',  color: '#62b6e8', duration: 300 },
];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Math.sin, cos and hypot may differ in the last digit between browsers and the server, which would
// make a replayed match drift. Plain arithmetic does not. Accurate for the angles used here (under 1 rad).
const sin = x => { const q = x * x; return x * (1 - q / 6 * (1 - q / 20 * (1 - q / 42 * (1 - q / 72 * (1 - q / 110))))); };
const cos = x => { const q = x * x; return 1 - q / 2 * (1 - q / 12 * (1 - q / 30 * (1 - q / 56 * (1 - q / 90 * (1 - q / 132))))); };
const length = (x, y) => Math.sqrt(x * x + y * y);

export function createGame(options, emit = () => {}, random = Math.random) {
  const o = { mode: '1p', ai: DIFFICULTY.medium, target: 7, deuce: false, powerups: true, paddle: 1, rival: 1, ball: 1, drops: 1, spin: 1, lives: 3, ...options };
  const demoRally = o.mode === 'attract';
  const practice = o.mode === 'practice';
  const base = { left: CFG.paddleH * o.paddle, right: practice ? H : CFG.paddleH * o.rival };
  const baseSpeed = () => CFG.baseSpeed * (demoRally ? 0.8 : o.ai.ball) * o.ball;
  const paddle = (x, h) => ({ x, y: H / 2 - h / 2, w: CFG.paddleW, h, vy: 0, aim: 0, sign: 0, error: 0 });

  const s = {
    left: paddle(28, base.left), right: paddle(W - 28 - CFG.paddleW, base.right),
    balls: [], particles: [], powerup: null, active: null, shake: 0,
    score: { left: 0, right: 0 }, lives: o.lives, points: [],
    stats: { rally: 0, longest: 0, hits: 0, powerups: 0, ticks: 0 },
    phase: 'countdown', countdown: 0, lastHit: 'left', winner: null,
  };

  function makeBall(dir) {
    const speed = baseSpeed();
    const angle = (random() - 0.5) * Math.PI / 3;
    return { x: W / 2 - 8, y: H / 2 - 8, size: CFG.ball, speed, vx: dir * speed * cos(angle), vy: speed * sin(angle), trail: [] };
  }

  function serve(dir) {
    clearPowerup();
    s.balls = [makeBall(dir)];
    s.powerup = null;
    s.stats.rally = 0;
    s.phase = demoRally ? 'playing' : 'countdown';
    s.countdown = demoRally ? 0 : 126;
    emit('rally', 0);
  }

  function setSpeed(b, speed) {
    const k = speed / (length(b.vx, b.vy) || 1);
    b.vx *= k; b.vy *= k; b.speed = speed;
  }

  function clearPowerup() {
    const a = s.active;
    if (!a) return;
    for (const [side, p] of [['left', s.left], ['right', s.right]]) { p.h = base[side]; p.y = clamp(p.y, 0, H - p.h); }
    if (a.def.type === 'speed') for (const b of s.balls) setSpeed(b, baseSpeed());
    if (a.def.type === 'multi') s.balls.length = Math.min(s.balls.length, 1);
    s.active = null;
    emit('powerup-end');
  }

  function applyPowerup(def) {
    s.powerup = null;
    const own = s[s.lastHit], rival = s[s.lastHit === 'left' ? 'right' : 'left'];
    if (def.type === 'big') own.h = Math.min(own.h * 1.7, H);
    if (def.type === 'small') rival.h *= 0.55;
    if (def.type === 'speed') for (const b of s.balls) setSpeed(b, Math.min(b.speed * 1.4, CFG.maxSpeed));
    if (def.type === 'multi' && s.balls.length < 3) {
      const src = s.balls[0];
      s.balls.push({ ...src, vy: -src.vy || 3, trail: [] });
    }
    own.y = clamp(own.y, 0, H - own.h);
    s.active = { def, side: s.lastHit, remaining: def.duration };
    s.stats.powerups++;
    emit('powerup', s.active);
  }

  function movePlayer(p, side, input, upKey, downKey) {
    const before = p.y;
    const up = input.keys.has(upKey), down = input.keys.has(downKey);
    if (up || down) { input.pointer[side] = null; p.y += (down - up) * CFG.keySpeed; }  // keys take over from the pointer
    else if (input.pointer[side] != null) p.y += (input.pointer[side] - p.h / 2 - p.y) * 0.32;
    p.y = clamp(p.y, 0, H - p.h);
    p.vy = p.y - before;
  }

  // Where the ball will cross x = targetX, folding in the wall bounces.
  function predictY(b, targetX) {
    const range = H - b.size;
    let y = b.y + b.vy * Math.max(0, (targetX - b.x) / b.vx);
    y = ((y % (range * 2)) + range * 2) % (range * 2);
    return (y > range ? range * 2 - y : y) + b.size / 2;
  }

  function moveAI(p, side, level) {
    const ball = s.balls.filter(b => Math.sign(b.vx) === side).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
    if (!ball) { p.sign = 0; p.aim = H / 2 - p.h / 2; }
    else if (p.sign !== side) {          // one target per approach, with a human-like error
      p.sign = side;
      p.error = (random() - 0.5) * 2 * level.error + (random() < 0.5 ? -1 : 1) * (level.edge || 0) * p.h * 0.4;
    }
    if (ball) p.aim = predictY(ball, p.x) - p.h / 2 + p.error;
    const before = p.y;
    p.y = clamp(p.y + clamp(p.aim - p.y, -level.speed, level.speed), 0, H - p.h);
    p.vy = p.y - before;
  }

  const overlaps = (b, p) => b.x < p.x + p.w && b.x + b.size > p.x && b.y < p.y + p.h && b.y + b.size > p.y;

  function bounce(b, pad, dir, side) {
    const rel = clamp((b.y + b.size / 2 - (pad.y + pad.h / 2)) / (pad.h / 2), -1, 1);
    const angle = rel * (Math.PI / 3.8);
    b.speed = Math.min(b.speed + CFG.accel, CFG.maxSpeed);
    b.vx = dir * b.speed * cos(angle);
    b.vy = b.speed * sin(angle) + pad.vy * 0.14 * o.spin + (random() - 0.5) * 0.4;
    b.x = dir > 0 ? pad.x + pad.w + 0.5 : pad.x - b.size - 0.5;
    pad.sign = 0;
    emit('hit', side);
    if (practice && side === 'right') return;       // the practice wall is not a player
    s.lastHit = side;
    s.stats.hits++;
    s.stats.rally++;
    s.stats.longest = Math.max(s.stats.longest, s.stats.rally);
    emit('rally', s.stats.rally);
  }

  function finish(winner) {
    s.phase = 'over';
    s.winner = winner;
    clearPowerup();
    s.balls = [];
    emit('over', winner);
  }

  function point(winner, exitY) {
    s.shake = 18;
    const x = winner === 'left' ? W - 8 : 8;
    for (let i = 0; i < 36; i++) {
      const a = random() * Math.PI * 2, v = 2 + random() * 6;
      s.particles.push({ x, y: exitY, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1 });
    }
    if (practice) {
      s.lives--;
      emit('score', winner);
      return s.lives <= 0 ? finish('right') : serve(-1);
    }
    s.score[winner]++;
    s.points.push({ w: winner, r: s.stats.rally, y: Math.round(clamp(exitY / H, 0, 1) * 100) });
    emit('score', winner);
    const lead = Math.abs(s.score.left - s.score.right);
    if (s.score[winner] >= o.target && (!o.deuce || lead >= 2)) return finish(winner);
    // Very long deuce games are capped so a match always ends.
    if (s.score[winner] >= o.target + 20) return finish(winner);
    serve(winner === 'left' ? 1 : -1);             // serve towards the player who lost the point
  }

  function step(input = { keys: new Set(), pointer: {} }) {
    if (s.shake > 0.5) s.shake *= 0.82; else s.shake = 0;
    for (const p of s.particles) { p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.vy *= 0.96; p.life -= 0.025; }
    s.particles = s.particles.filter(p => p.life > 0);
    if (s.phase === 'over') return;
    if (!demoRally) s.stats.ticks++;

    if (demoRally) { moveAI(s.left, -1, DIFFICULTY.hard); moveAI(s.right, 1, DIFFICULTY.hard); }
    else {
      movePlayer(s.left, 'left', input, 'w', 's');
      if (o.mode === '2p') movePlayer(s.right, 'right', input, 'arrowup', 'arrowdown');
      else if (!practice) moveAI(s.right, 1, o.ai);
    }

    if (s.phase === 'countdown') {
      if (s.countdown % 42 === 0 && s.countdown > 0) emit('count', s.countdown / 42);
      if (--s.countdown <= 0) { s.phase = 'playing'; emit('go'); }
      return;
    }

    for (let i = s.balls.length - 1; i >= 0; i--) {
      const b = s.balls[i];
      b.x += b.vx;
      b.y += b.vy;
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 24) b.trail.shift();
      if (b.y <= 0) { b.y = 0; b.vy = Math.abs(b.vy); emit('wall'); }
      else if (b.y + b.size >= H) { b.y = H - b.size; b.vy = -Math.abs(b.vy); emit('wall'); }
      if (b.vx < 0 && overlaps(b, s.left) && b.x - b.vx >= s.left.x + s.left.w - b.size / 2) bounce(b, s.left, 1, 'left');
      else if (b.vx > 0 && overlaps(b, s.right) && b.x - b.vx + b.size <= s.right.x + b.size / 2) bounce(b, s.right, -1, 'right');

      const p = s.powerup;
      if (p && length(p.x - b.x - 8, p.y - b.y - 8) < 30) applyPowerup(p.def);

      const out = b.x + b.size < 0 ? 'right' : b.x > W ? 'left' : null;
      if (!out) continue;
      s.balls.splice(i, 1);
      if (demoRally) s.balls.push(makeBall(out === 'left' ? 1 : -1));
      else if (s.balls.length === 0) return point(out, b.y + 8);    // extra balls just drop out
    }

    if (s.phase !== 'playing' || demoRally) return;
    if (o.powerups && !practice && !s.powerup && !s.active && s.stats.rally > 0 && random() < 0.004 * o.drops)
      s.powerup = { x: W * 0.2 + random() * W * 0.6, y: H * 0.15 + random() * H * 0.7, def: POWERUPS[Math.floor(random() * POWERUPS.length)] };
    if (s.active && --s.active.remaining <= 0) clearPowerup();
  }

  s.step = step;
  serve(random() < 0.5 && !practice ? 1 : -1);
  return s;
}
