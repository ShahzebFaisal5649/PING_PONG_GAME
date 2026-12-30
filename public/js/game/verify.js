// What makes a ranked match checkable. The server's ticket seeds the game, the browser records the
// input for every step, and the server plays the same steps again to find the real result.
import { createGame } from './engine.js';
import { seeded } from '../shared/rules.js';

export const MAX_STEPS = 60 * 60 * 60;          // one hour of play
const MAX_ENTRIES = 60000 * 3;

export const seededRandom = ticket => seeded('match:' + ticket);

// Run length encoded as [steps, keys, pointer, ...]. Keys: 1 is up, 2 is down. Pointer: -1 is none.
export function inputLog() {
  const data = [];
  return {
    data,
    add({ keys, pointer }) {
      const k = (keys.has('w') ? 1 : 0) | (keys.has('s') ? 2 : 0), p = pointer.left ?? -1, i = data.length - 3;
      if (i >= 0 && data[i + 1] === k && data[i + 2] === p) data[i]++;
      else data.push(1, k, p);
    },
  };
}

// The finished game, or null when the log is malformed or does not play to the end.
export function simulate(options, ticket, data) {
  if (!Array.isArray(data) || data.length % 3 || data.length > MAX_ENTRIES) return null;
  const game = createGame(options, () => {}, seededRandom(ticket));
  const input = { keys: new Set(), pointer: { left: null, right: null } };
  let steps = 0;
  for (let i = 0; i < data.length && game.phase !== 'over'; i += 3) {
    const [n, k, p] = [data[i], data[i + 1], data[i + 2]];
    if (!Number.isInteger(n) || n < 1 || (steps += n) > MAX_STEPS || !Number.isInteger(k) || k < 0 || k > 3 || !Number.isInteger(p) || p < -1 || p > 540) return null;
    for (let j = 0; j < n && game.phase !== 'over'; j++) {
      input.keys.clear();
      if (k & 1) input.keys.add('w');
      if (k & 2) input.keys.add('s');
      input.pointer.left = p < 0 ? null : p;
      game.step(input);
    }
  }
  return game.phase === 'over' ? game : null;
}
