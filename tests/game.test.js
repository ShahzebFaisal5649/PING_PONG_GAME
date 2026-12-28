import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../public/js/game/engine.js';
import { cleanMatch, progress, dailyChallenge, newDraw, deficit, OPPONENTS, DIFFICULTY } from '../public/js/shared/rules.js';

const idle = () => ({ keys: new Set(), pointer: {} });
function playOut(options) {
  const game = createGame(options);
  for (let i = 0; i < 400000 && game.phase !== 'over'; i++) game.step(idle());
  return game;
}

test('a match ends at the target and its points add up', () => {
  const g = playOut({ mode: '1p', ai: DIFFICULTY.hard, target: 5 });
  assert.equal(g.phase, 'over');
  assert.equal(Math.max(g.score.left, g.score.right), 5);
  assert.equal(g.points.length, g.score.left + g.score.right);
  assert.equal(g.points.filter(p => p.w === 'left').length, g.score.left);
});

test('win by two keeps going past the target', () => {
  const g = playOut({ mode: '1p', target: 3, deuce: true });
  assert.ok(Math.abs(g.score.left - g.score.right) >= 2);
});

test('practice ends when the lives are gone', () => {
  const g = playOut({ mode: 'practice' });
  assert.equal(g.lives, 0);
  assert.equal(g.points.length, 0);
});

const match = (extra = {}) => ({
  id: 'abcdefgh1', mode: '1p', context: 'quick', difficulty: 'medium', left: 3, right: 0, target: 3, deuce: false,
  longest: 4, hits: 9, powerups: 0, duration: 20, at: Date.now(), points: [{ w: 'left', r: 4, y: 10 }, { w: 'left', r: 2, y: 90 }, { w: 'left', r: 3, y: 50 }], ...extra,
});

test('match validation rejects impossible results', () => {
  assert.equal(typeof cleanMatch(match()), 'object');
  assert.equal(typeof cleanMatch(match({ left: 2 })), 'string');
  assert.equal(typeof cleanMatch(match({ points: [] })), 'string');
  assert.equal(typeof cleanMatch(match({ duration: 2 })), 'string');
  assert.equal(typeof cleanMatch(match({ longest: 50 })), 'string');
  assert.equal(typeof cleanMatch(null), 'string');
});

test('progress comes from the match list', () => {
  assert.equal(progress([]).level.n, 1);
  const p = progress([match()]);
  assert.ok(p.xp > 0);
  assert.ok(p.achievements.find(a => a.id === 'first').done);
  assert.ok(p.achievements.find(a => a.id === 'clean').done);
  assert.equal(deficit({ points: [{ w: 'right' }, { w: 'right' }, { w: 'right' }, { w: 'left' }] }), 3);
});

test('the daily rules and the draw are repeatable', () => {
  assert.deepEqual(dailyChallenge('2026-12-29'), dailyChallenge('2026-12-29'));
  const draw = newDraw(5);
  assert.equal(draw.path.length, 3);
  assert.ok(draw.path.every(id => OPPONENTS.some(o => o.id === id)));
});
