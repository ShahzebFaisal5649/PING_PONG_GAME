// Training drills: a feeder sends balls and you return them into a taped zone at the far end.
// Same court, same fixed step and same bounce rule as a match, so what you learn carries over.
import { COURT } from '../shared/rules.js';
import { CFG } from './engine.js';

const { w: W, h: H } = COURT;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const DRILLS = {
  corners: { label: 'Corners', text: 'The zone swaps between your far left and far right.', feed: 100, speed: 6.6, zone: 150, pick: (n, r) => (n % 2 ? H - 85 : 85) + (r() - 0.5) * 20 },
  placement: { label: 'Placement', text: 'A smaller zone that can appear anywhere.', feed: 108, speed: 6.8, zone: 110, pick: (n, r) => 65 + r() * (H - 130) },
  rapid: { label: 'Rapid feed', text: 'Balls arrive quickly. Wide zone, fast hands.', feed: 62, speed: 8.4, zone: 200, pick: (n, r) => 100 + r() * (H - 200) },
};
export const DRILL_BALLS = 20;

export function createDrill(kind, emit = () => {}, random = Math.random) {
  const d = DRILLS[kind] || DRILLS.corners;
  const s = {
    left: { x: 28, y: H / 2 - CFG.paddleH / 2, w: CFG.paddleW, h: CFG.paddleH, vy: 0 },
    right: { x: W - 44, y: H / 2, w: CFG.paddleW, h: 0 },
    balls: [], particles: [], powerup: null, shake: 0, flash: 0, target: null,
    fed: 0, done: 0, onTarget: 0, returned: 0, score: 0, run: 0, bestRun: 0, phase: 'countdown', countdown: 126, wait: 0, ticks: 0,
  };
  const aim = () => { s.target = { y: d.pick(s.fed, random), h: d.zone }; };
  aim();

  function feed() {
    const angle = (random() - 0.5) * 0.7;
    s.balls.push({ x: W - 60, y: H / 2 - 8 + (random() - 0.5) * 200, size: CFG.ball, vx: -d.speed * Math.cos(angle), vy: d.speed * Math.sin(angle), trail: [], zone: s.target });
    s.fed++;
    emit('feed', s.fed);
  }
  function settle(points) {
    s.done++;
    if (points) { s.onTarget++; s.run++; s.bestRun = Math.max(s.bestRun, s.run); s.score += points; s.flash = 1; } else s.run = 0;
    emit('result', points);
    if (s.done >= DRILL_BALLS) { s.phase = 'over'; emit('over'); }
    else if (s.fed < DRILL_BALLS) aim();
  }

  s.step = (input = { keys: new Set(), pointer: {} }) => {
    s.flash *= 0.9;
    if (s.phase === 'over') return;
    const p = s.left, before = p.y;
    const up = input.keys.has('w'), down = input.keys.has('s');
    if (up || down) { input.pointer.left = null; p.y += (down - up) * CFG.keySpeed; }
    else if (input.pointer.left != null) p.y += (input.pointer.left - p.h / 2 - p.y) * 0.32;
    p.y = clamp(p.y, 0, H - p.h);
    p.vy = p.y - before;
    if (s.phase === 'countdown') {
      if (s.countdown % 42 === 0 && s.countdown > 0) emit('count', s.countdown / 42);
      if (--s.countdown <= 0) { s.phase = 'playing'; emit('go'); }
      return;
    }
    s.ticks++;
    if (s.fed < DRILL_BALLS && --s.wait <= 0) { feed(); s.wait = d.feed; }
    for (let i = s.balls.length - 1; i >= 0; i--) {
      const b = s.balls[i];
      b.x += b.vx; b.y += b.vy;
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 12) b.trail.shift();
      if (b.y <= 0) { b.y = 0; b.vy = Math.abs(b.vy); emit('wall'); }
      else if (b.y + b.size >= H) { b.y = H - b.size; b.vy = -Math.abs(b.vy); emit('wall'); }
      if (b.vx < 0 && b.x < p.x + p.w && b.x + b.size > p.x && b.y < p.y + p.h && b.y + b.size > p.y && b.x - b.vx >= p.x + p.w - b.size / 2) {
        const rel = clamp((b.y + b.size / 2 - (p.y + p.h / 2)) / (p.h / 2), -1, 1), angle = rel * (Math.PI / 3.8), speed = d.speed * 1.35;
        b.vx = speed * Math.cos(angle);
        b.vy = speed * Math.sin(angle) + p.vy * 0.14;
        b.x = p.x + p.w + 0.5;
        s.returned++;
        emit('hit', 'left');
      }
      if (b.vx > 0 && b.x + b.size >= W - 40) {
        const off = Math.abs(b.y + b.size / 2 - b.zone.y), inside = off <= b.zone.h / 2;
        s.balls.splice(i, 1);
        settle(inside ? (off <= b.zone.h / 6 ? 15 : 10) : 0);
      } else if (b.x + b.size < 0) { s.balls.splice(i, 1); settle(0); }
    }
  };
  return s;
}
