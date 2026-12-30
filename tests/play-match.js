import assert from 'node:assert/strict';
import { createGame } from '../public/js/game/engine.js';
import { inputLog, seededRandom } from '../public/js/game/verify.js';
import { rankedOptions } from '../public/js/shared/rules.js';

// Plays a ticketed match the way the browser does: the paddle follows the ball, every step is logged.
export function play(ticket, choice) {
  const game = createGame(rankedOptions(choice), () => {}, seededRandom(ticket));
  const input = { keys: new Set(), pointer: { left: null, right: null } };
  const log = inputLog();
  for (let i = 0; i < 200000 && game.phase !== 'over'; i++) {
    const ball = game.balls[0];
    input.pointer.left = ball ? Math.max(0, Math.min(540, Math.round(ball.y + ((i >> 6) % 5 - 2) * 20))) : null;
    input.keys.clear();
    if (i % 500 < 20) input.keys.add('w');
    log.add(input);
    game.step(input);
  }
  assert.equal(game.phase, 'over');
  const result = { mode: '1p', opponent: '', at: Date.now(), id: 'play' + ticket.slice(0, 8).replace(/[^\w-]/g, 'x'),
    context: choice.context, difficulty: choice.difficulty, target: choice.target, deuce: !!choice.deuce,
    left: game.score.left, right: game.score.right, longest: game.stats.longest, hits: game.stats.hits,
    powerups: game.stats.powerups, duration: Math.round(game.stats.ticks / 60), points: game.points,
  };
  return { game, match: result, proof: { inputs: log.data, powerups: !!choice.powerups } };
}
