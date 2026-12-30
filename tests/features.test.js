import test from 'node:test';
import assert from 'node:assert/strict';
import { roundRobin, standings } from '../public/js/shared/league.js';
import { createDrill, DRILLS, DRILL_BALLS } from '../public/js/game/drill.js';
import { createGame } from '../public/js/game/engine.js';
import { recorder, stateAt } from '../public/js/game/replay.js';
import { connectPglite, migrate } from '../server/db.js';
import { handle } from '../server/app.js';
import { play } from './play-match.js';

test('a round robin pairs everyone exactly once', () => {
  for (let n = 3; n <= 8; n++) {
    const pairs = roundRobin(n).map(p => [...p].sort().join('-'));
    assert.equal(pairs.length, n * (n - 1) / 2);
    assert.equal(new Set(pairs).size, pairs.length);
  }
});

test('standings follow wins, then point difference', () => {
  const table = standings({ players: ['A', 'B', 'C'], fixtures: [[0, 1, 11, 9], [0, 2, 3, 11], [1, 2, 11, 2]] });
  assert.deepEqual(table.map(r => r.name), ['B', 'C', 'A']);
  assert.equal(standings({ players: ['A', 'B'], fixtures: [[0, 1]] })[0].played, 0);
});

test('every drill feeds its balls and ends', () => {
  for (const kind of Object.keys(DRILLS)) {
    const d = createDrill(kind);
    const keys = new Set(), pointer = {};
    for (let i = 0; i < 20000 && d.phase !== 'over'; i++) {
      const ball = d.balls.find(b => b.vx < 0);
      if (ball) pointer.left = ball.y + 8;
      d.step({ keys, pointer });
    }
    assert.equal(d.phase, 'over', kind);
    assert.equal(d.done, DRILL_BALLS);
    assert.equal(d.returned, DRILL_BALLS, `${kind}: a bat that follows the ball returns everything`);
  }
});

test('an idle bat scores nothing in a drill', () => {
  const d = createDrill('corners', () => {}, () => 0.99);
  for (let i = 0; i < 20000 && d.phase !== 'over'; i++) d.step({ keys: new Set(), pointer: { left: 0 } });
  assert.equal(d.score, 0);
});

test('a ball already behind a paddle is not rescued', () => {
  const g = createGame({ mode: '2p', powerups: false });
  g.phase = 'playing';
  g.left.y = 200;
  g.balls = [{ x: 24, y: 250, size: 16, speed: 6, vx: -6, vy: 0, trail: [] }];
  g.step({ keys: new Set(), pointer: {} });
  assert.ok(g.balls[0].vx < 0);
});

test('the recorder keeps the longest rally', () => {
  const g = createGame({ mode: '1p', target: 3, powerups: false });
  const tape = recorder(g);
  const pointer = {};
  for (let i = 0; i < 400000 && g.phase !== 'over'; i++) {
    const points = g.points.length;
    if (g.balls[0]) pointer.left = g.balls[0].y + 8;
    g.step({ keys: new Set(), pointer });
    if (g.points.length !== points) tape.point();
    tape.sample();
  }
  const best = tape.best();
  assert.ok(best.rally > 0 && best.frames.length > 10);
  assert.equal(stateAt(best.frames, 0).balls.length, 1);
});

test('a player card counts ranked matches only', async () => {
  const db = await migrate(await connectPglite());
  const call = async (method, path, { body, cookie, query } = {}) => {
    const out = await handle({ method, path, query, body, ip: '2.2.2.2', headers: { 'x-requested-with': 'pong', cookie } }, db);
    return { status: out.status, data: JSON.parse(out.body), cookie: out.headers['Set-Cookie']?.split(';')[0] };
  };
  const { cookie } = await call('POST', '/signup', { body: { name: 'Card Player', password: 'long-enough-9' } });
  const match = { id: 'cardmatch01', mode: '1p', context: 'quick', difficulty: 'easy', left: 3, right: 0, target: 3, deuce: false,
    longest: 2, hits: 4, powerups: 0, duration: 8, at: Date.now(), points: [1, 2, 3].map(() => ({ w: 'left', r: 1, y: 50 })) };
  await call('POST', '/matches', { cookie, body: { match } });
  let card = (await call('GET', '/player', { query: { name: 'card player' } })).data;
  assert.equal(card.played, 0);
  assert.equal(card.rank, null);
  const ticket = (await call('POST', '/tickets', { cookie })).data.ticket;
  await db.query('update tickets set issued_at = issued_at - 600000 where id=$1', [ticket]);
  const run = play(ticket, { context: 'quick', difficulty: 'easy', target: 3, deuce: false, powerups: false });
  const sent = await call('POST', '/matches', { cookie, body: { ticket, match: { ...run.match, id: 'cardmatch02' }, proof: run.proof } });
  assert.equal(sent.data.ranked, true);
  card = (await call('GET', '/player', { query: { name: 'Card Player' } })).data;
  assert.equal(card.played, 1);
  assert.equal(card.rank, 1);
  assert.deepEqual(card.byDifficulty.easy, [run.match.left > run.match.right ? 1 : 0, 1]);
  assert.equal(JSON.stringify(card).includes('password'), false);
  assert.equal((await call('GET', '/player', { query: { name: 'Nobody' } })).status, 404);
  await db.close();
});
