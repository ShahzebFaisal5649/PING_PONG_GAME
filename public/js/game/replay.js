// Point replays: paddle and ball positions sampled during play, kept in this browser.
import { CFG } from './engine.js';
import { COURT } from '../shared/rules.js';

const KEY = 'pong.replays', KEEP = 12, EVERY = 2;
export const REPLAY_FPS = 60 / EVERY;

export function replays() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
function store(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage may be full or blocked */ }
}
export const removeReplay = id => store(replays().filter(r => r.id !== id));
export const clearReplays = () => store([]);
export function saveReplay(entry) {
  store([entry, ...replays().filter(r => r.id !== entry.id)].slice(0, KEEP));
}

// Watches a running game and remembers the longest rally.
export function recorder(game) {
  let frames = [], tick = 0, hits = 0, best = null, points = 0;
  const close = () => {
    if (frames.length > 10 && hits > 0 && (!best || hits > best.rally)) best = { rally: hits, point: points + 1, frames };
    frames = []; hits = 0;
  };
  return {
    sample() {
      if (game.phase !== 'playing' || tick++ % EVERY) return;
      if (frames.length >= 2400) frames.shift();
      const f = [game.left.y, game.left.h, game.right.y, game.right.h];
      for (const b of game.balls.slice(0, 3)) f.push(b.x, b.y);
      frames.push(f.map(Math.round));
      hits = Math.max(hits, game.stats.rally);
    },
    point() { close(); points++; },
    best() { close(); return best; },
  };
}

// A state the table views can draw, taken from one recorded frame.
export function stateAt(frames, i) {
  const f = frames[i];
  const paddle = (x, y, h) => ({ x, y, w: CFG.paddleW, h });
  const balls = [];
  for (let b = 4; b < f.length; b += 2) {
    const trail = [];
    for (let j = Math.max(0, i - 8); j <= i; j++) if (frames[j].length > b) trail.push({ x: frames[j][b], y: frames[j][b + 1] });
    balls.push({ x: f[b], y: f[b + 1], size: CFG.ball, trail });
  }
  return { left: paddle(28, f[0], f[1]), right: paddle(COURT.w - 44, f[2], f[3]), balls, particles: [], powerup: null, shake: 0 };
}
