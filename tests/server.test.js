import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { connectPglite, migrate, qualify } from '../server/db.js';
import { handle } from '../server/app.js';
import { simulate } from '../public/js/game/verify.js';
import { play } from './play-match.js';
import { rankedOptions } from '../public/js/shared/rules.js';

let db;
before(async () => { db = await migrate(await connectPglite()); });
after(() => db.close());

const call = async (method, path, { body, cookie, query, ip } = {}) => {
  const out = await handle({ method, path, query, body, ip: ip || '1.1.1.1', headers: { 'x-requested-with': 'pong', cookie } }, db);
  return { status: out.status, data: JSON.parse(out.body), cookie: out.headers['Set-Cookie']?.split(';')[0] };
};
const match = (id, extra = {}) => ({
  id, mode: '1p', context: 'quick', difficulty: 'hard', left: 3, right: 1, target: 3, deuce: false,
  longest: 4, hits: 9, powerups: 0, duration: 12, at: Date.now(),
  points: ['left', 'right', 'left', 'left'].map(w => ({ w, r: 2, y: 40 })), ...extra,
});

test('every table lives in the pong schema and none in public', async () => {
  const rows = await db.query("select table_schema, table_name from information_schema.tables where table_schema in ('pong','public')");
  assert.ok(rows.length >= 7);
  assert.deepEqual(rows.filter(r => r.table_schema !== 'pong'), []);
  await migrate(db);   // running it again is harmless
  assert.equal(qualify('select 1 from users u join matches m on m.user_id=u.id'), 'select 1 from pong.users u join pong.matches m on m.user_id=u.id');
});

test('sign up, sign in, sessions and sign out', async () => {
  const a = await call('POST', '/signup', { body: { name: 'Riley', password: 'long-enough-1' } });
  assert.equal(a.status, 200);
  assert.match(a.cookie, /^pong_session=/);
  assert.equal((await call('POST', '/signup', { body: { name: 'riley', password: 'long-enough-1' } })).status, 409);
  assert.equal((await call('POST', '/signup', { body: { name: 'x', password: 'long-enough-1' } })).status, 400);
  assert.equal((await call('POST', '/signin', { body: { name: 'Riley', password: 'wrong-password' } })).status, 401);
  const b = await call('POST', '/signin', { body: { name: 'RILEY', password: 'long-enough-1' } });
  assert.equal((await call('GET', '/me', { cookie: b.cookie })).data.user.name, 'Riley');
  await call('POST', '/signout', { cookie: b.cookie });
  assert.equal((await call('GET', '/me', { cookie: b.cookie })).data.user, null);
  const [row] = await db.query('select password_hash from users');
  assert.match(row.password_hash, /^scrypt\$/);
});

const choice = { context: 'quick', difficulty: 'medium', target: 3, deuce: false, powerups: true };

test('a replayed match gives the same result as the one played', () => {
  for (const ticket of ['seed-one', 'seed-two', 'seed-three']) {
    const { game, proof } = play(ticket, { ...choice, target: 7 });
    const again = simulate(rankedOptions({ ...choice, target: 7 }), ticket, proof.inputs);
    assert.deepEqual([again.score, again.stats, again.points], [game.score, game.stats, game.points]);
  }
  assert.equal(simulate(rankedOptions(choice), 'x', [1, 0, 9999]), null);
  assert.equal(simulate(rankedOptions(choice), 'x', [10, 0, -1]), null);   // never finishes
  assert.equal(simulate(rankedOptions(choice), 'x', [1e9, 0, -1]), null);
});

test('only verified matches with real time behind them are ranked', async () => {
  const { cookie } = await call('POST', '/signup', { body: { name: 'Sam', password: 'long-enough-2' } });
  const ticket = async (age = 600000) => {
    const id = (await call('POST', '/tickets', { cookie })).data.ticket;
    await db.query('update tickets set issued_at = issued_at - $2 where id=$1', [id, age]);
    return id;
  };
  const send = body => call('POST', '/matches', { cookie, body });
  assert.equal((await send({ match: match('noticket01') })).data.ranked, false);
  assert.equal((await send({ ticket: await ticket(), match: match('noproof001') })).data.ranked, false);

  let id = await ticket(0);
  let run = play(id, choice);
  assert.equal((await send({ ticket: id, match: run.match, proof: run.proof })).data.ranked, false, 'faster than real time');

  id = await ticket();
  run = play(id, choice);
  const flipped = { ...run.match, id: 'flipped001', left: run.match.right, right: run.match.left, points: run.match.points.map(p => ({ ...p, w: p.w === 'left' ? 'right' : 'left' })) };
  assert.equal((await send({ ticket: id, match: flipped, proof: run.proof })).data.ranked, false, 'score that was not played');

  id = await ticket();
  run = play(id, { ...choice, difficulty: 'easy' });
  assert.equal((await send({ ticket: id, match: { ...run.match, id: 'harder0001', difficulty: 'insane' }, proof: run.proof })).data.ranked, false, 'played on another difficulty');

  const other = await ticket();
  assert.equal((await send({ ticket: other, match: { ...run.match, id: 'otherseed1' }, proof: run.proof })).data.ranked, false, 'log from another ticket');

  id = await ticket();
  run = play(id, choice);
  const boosted = { ...run.match, id: 'boosted001', longest: 900, hits: 900 };
  assert.equal((await send({ ticket: id, match: boosted, proof: run.proof })).data.ranked, true);
  const [saved] = await db.query("select data, longest from matches where client_id='boosted001'");
  assert.equal(saved.longest, run.game.stats.longest, 'figures come from the replay');
  assert.equal(saved.data.hits, run.game.stats.hits);
  assert.equal((await send({ ticket: id, match: { ...run.match, id: 'reused0001' }, proof: run.proof })).data.ranked, false);
  assert.equal((await send({ match: match('bad000001', { left: 9 }) })).status, 400);

  const board = (await call('GET', '/leaderboard', { cookie, query: { board: 'points' } })).data;
  assert.equal(board.rows.length, 1);
  assert.equal(board.rows[0].name, 'Sam');
  assert.equal(board.rows[0].you, true);
  assert.equal((await call('GET', '/leaderboard', { query: { board: 'rally', difficulty: 'easy' } })).data.rows.length, 0);
});

test('import, settings, password change and account deletion', async () => {
  const { cookie } = await call('POST', '/signup', { body: { name: 'Jo', password: 'long-enough-3' } });
  const old = match('oldresult1', { points: [] });
  const list = [match('imported01'), match('imported01'), { id: 'junk' }, old];
  const imported = await call('POST', '/import', { cookie, body: { matches: list } });
  assert.equal(imported.data.added, 2);
  assert.equal((await call('POST', '/matches', { cookie, body: { match: match('nodetail01', { points: [] }) } })).status, 400);
  assert.equal(imported.data.matches[0].ranked, false);
  assert.equal((await call('PUT', '/profile', { cookie, body: { profile: { bat: 'club' } } })).status, 200);
  assert.equal((await call('GET', '/me', { cookie })).data.profile.bat, 'club');
  assert.equal((await call('PUT', '/profile', { cookie, body: { profile: { x: 'a'.repeat(7000) } } })).status, 400);
  const changed = await call('POST', '/password', { cookie, body: { current: 'long-enough-3', next: 'long-enough-4' } });
  assert.equal((await call('GET', '/me', { cookie })).data.user, null);
  assert.equal((await call('POST', '/delete-account', { cookie: changed.cookie, body: { password: 'nope-nope' } })).status, 403);
  assert.equal((await call('POST', '/delete-account', { cookie: changed.cookie, body: { password: 'long-enough-4' } })).status, 200);
  assert.equal((await db.query('select 1 from matches where client_id=$1', ['imported01'])).length, 0);
});

test('writes need the request header and a session, and sign-in is rate limited', async () => {
  const forged = await handle({ method: 'POST', path: '/signup', body: {}, headers: {} }, db);
  assert.equal(forged.status, 403);
  assert.equal((await call('POST', '/matches', { body: {} })).status, 401);
  let last;
  for (let i = 0; i < 10; i++) last = await call('POST', '/signin', { ip: '9.9.9.9', body: { name: 'Riley', password: 'no-no-no-no' } });
  assert.equal(last.status, 429);
});
