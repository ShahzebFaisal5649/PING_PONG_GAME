// The API: accounts, sessions, saved matches, preferences and leaderboards.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { getDb } from './db.js';
import { cleanMatch, rankedOptions, dayKey, xpFor, DIFFICULTY } from '../public/js/shared/rules.js';
import { simulate } from '../public/js/game/verify.js';

const scryptAsync = promisify(scrypt);
const COOKIE = 'pong_session';
const SESSION_SECONDS = 60 * 60 * 24 * 30;

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new HttpError(status, message); };

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}
async function verifyPassword(password, stored) {
  const [, salt, key] = (stored || '').split('$');
  if (!key) return false;
  const expected = Buffer.from(key, 'base64');
  return timingSafeEqual(await scryptAsync(password, Buffer.from(salt, 'base64'), expected.length), expected);
}
const tokenHash = t => createHash('sha256').update(t).digest('hex');

const playerName = value => {
  const s = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _.-]{1,19}$/u.test(s)) fail(400, 'Player names are 2 to 20 letters, numbers, spaces, dots or dashes.');
  return s;
};
const password = value => {
  if (typeof value !== 'string' || value.length < 8) fail(400, 'Use a password with at least 8 characters.');
  if (value.length > 128) fail(400, 'Password is too long.');
  return value;
};

async function rateLimit(db, key, limit, seconds) {
  const [row] = await db.query(
    `insert into rate_limits (key, count, reset_at) values ($1, 1, now() + make_interval(secs => $2))
     on conflict (key) do update set
       count = case when rate_limits.reset_at < now() then 1 else rate_limits.count + 1 end,
       reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end
     returning count`, [key, seconds]);
  if (row.count > limit) fail(429, 'Too many attempts. Wait a few minutes and try again.');
}

async function startSession({ db, setCookie }, user) {
  const token = randomBytes(32).toString('base64url');
  await db.query('delete from sessions where expires_at < now()');
  await db.query(`insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(secs => $3))`,
    [tokenHash(token), user.id, SESSION_SECONDS]);
  setCookie(token, SESSION_SECONDS);
}

async function account(db, user) {
  const rows = await db.query('select data, ranked from matches where user_id=$1 order by played_at desc limit 500', [user.id]);
  const [profile] = await db.query('select data from profiles where user_id=$1', [user.id]);
  return {
    user: { name: user.name, since: new Date(user.created_at).toISOString() },
    matches: rows.map(r => ({ ...r.data, ranked: r.ranked })),
    profile: profile?.data || null,
  };
}

// A match only counts for the leaderboards when the server issued a ticket before it began, the
// recorded input replays to the claimed score, and enough time has really passed. Returns the match
// with the replay's own figures, or null.
async function redeem(db, user, ticket, match, proof) {
  if (typeof ticket !== 'string') return null;
  const [row] = await db.query('delete from tickets where id=$1 and user_id=$2 returning issued_at', [ticket, user.id]);
  if (!row || match.mode !== '1p') return null;
  const options = rankedOptions({ ...match, powerups: proof?.powerups === true });
  const game = options && simulate(options, ticket, proof?.inputs);
  if (!game || game.score.left !== match.left || game.score.right !== match.right) return null;
  const duration = Math.max(1, Math.round(game.stats.ticks / 60));
  if ((Date.now() - row.issued_at) / 1000 + 3 < duration) return null;
  return { ...match, longest: game.stats.longest, hits: game.stats.hits, powerups: game.stats.powerups, duration, points: game.points };
}

async function saveMatch(db, user, match, ranked) {
  const out = await db.query(
    `insert into matches (user_id, client_id, mode, context, difficulty, day, left_score, right_score, longest, duration, played_at, ranked, data)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (user_id, client_id) do nothing returning client_id`,
    [user.id, match.id, match.mode, match.context, match.difficulty, match.day, match.left, match.right,
      match.longest, match.duration, match.at, ranked, JSON.stringify(match)]);
  return out.length > 0;
}

async function leaderboard(db, query, me) {
  const board = ['points', 'rally', 'daily'].includes(query.board) ? query.board : 'points';
  const day = dayKey();
  let rows;
  if (board === 'daily') {
    rows = await db.query(
      `select u.id, u.name, m.left_score, m.right_score, m.duration from matches m join users u on u.id=m.user_id
       where m.ranked and m.context='daily' and m.day=$1 and m.left_score > m.right_score`, [day]);
    const best = new Map();
    const better = (a, b) => (b.left_score - b.right_score) - (a.left_score - a.right_score) || a.duration - b.duration;
    for (const r of rows) if (!best.has(r.id) || better(r, best.get(r.id)) < 0) best.set(r.id, r);
    rows = [...best.values()].sort(better).map(r => ({ id: r.id, name: r.name, value: `${r.left_score}-${r.right_score}`, detail: `${r.duration}s` }));
  } else {
    const difficulty = DIFFICULTY[query.difficulty] ? query.difficulty : null;
    const found = await db.query(
      `select u.id, u.name, m.data from matches m join users u on u.id=m.user_id
       where m.ranked and ($1::text is null or m.difficulty=$1) order by m.played_at desc limit 5000`, [difficulty]);
    const players = new Map();
    for (const { id, name, data } of found) {
      const p = players.get(id) || { id, name, points: 0, wins: 0, played: 0, rally: 0 };
      p.played++;
      p.wins += data.left > data.right ? 1 : 0;
      p.points += xpFor(data);
      p.rally = Math.max(p.rally, data.longest);
      players.set(id, p);
    }
    rows = [...players.values()]
      .sort((a, b) => (board === 'rally' ? b.rally - a.rally : b.points - a.points) || a.id - b.id)
      .map(p => ({ id: p.id, name: p.name, value: board === 'rally' ? p.rally : p.points, detail: `${p.wins} of ${p.played} won` }));
  }
  const rank = me ? rows.findIndex(r => r.id === me.id) : -1;
  const show = ({ id, ...r }, i) => ({ ...r, rank: i + 1, you: id === me?.id });
  const top = rows.slice(0, 25).map(show);
  return { board, day, rows: top, you: rank >= 25 ? show(rows[rank], rank) : null };
}

// A public card built from ranked matches only.
async function player(db, query, me) {
  const key = String(query.name || '').trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 40);
  const [user] = await db.query('select id, name, created_at from users where name_key=$1', [key]);
  if (!user) fail(404, 'There is no player with that name.');
  const rows = (await db.query('select data from matches where user_id=$1 and ranked order by played_at desc limit 500', [user.id])).map(r => r.data);
  const byDifficulty = {};
  for (const m of rows) {
    const d = byDifficulty[m.difficulty] ??= [0, 0];
    d[1]++;
    if (m.left > m.right) d[0]++;
  }
  const board = rows.length ? await leaderboard(db, { board: 'points' }, { id: user.id }) : null;
  return {
    name: user.name, since: new Date(user.created_at).toISOString(), played: rows.length,
    wins: rows.filter(m => m.left > m.right).length, rally: Math.max(0, ...rows.map(m => m.longest)),
    points: rows.reduce((sum, m) => sum + xpFor(m), 0), byDifficulty,
    rank: board ? (board.rows.find(r => r.you) || board.you)?.rank || null : null,
    recent: rows.slice(0, 5).map(({ left, right, difficulty, at }) => ({ left, right, difficulty, at })),
  };
}

const routes = {
  'GET /health': { public: true, run: async () => ({ ok: true }) },
  'GET /me': { public: true, run: async ({ db, me }) => (me ? account(db, me) : { user: null }) },
  'POST /signup': {
    public: true,
    async run(ctx) {
      const { db, body, ip } = ctx;
      await rateLimit(db, `signup:${ip}`, 10, 3600);
      const name = playerName(body.name), secret = password(body.password);
      const [user] = await db.query(
        `insert into users (name, name_key, password_hash) values ($1,$2,$3) on conflict (name_key) do nothing returning *`,
        [name, name.toLowerCase(), await hashPassword(secret)]);
      if (!user) fail(409, 'That player name is taken. Try another, or sign in.');
      await startSession(ctx, user);
      return account(db, user);
    },
  },
  'POST /signin': {
    public: true,
    async run(ctx) {
      const { db, body, ip } = ctx;
      const key = String(body.name || '').trim().toLowerCase().slice(0, 40);
      await rateLimit(db, `signin:${ip}`, 30, 900);
      await rateLimit(db, `signin:${ip}:${key}`, 8, 900);
      const [user] = await db.query('select * from users where name_key=$1', [key]);
      if (!user || !(await verifyPassword(String(body.password || '').slice(0, 128), user.password_hash)))
        fail(401, 'Player name or password is not right.');
      await startSession(ctx, user);
      return account(db, user);
    },
  },
  'POST /signout': {
    async run({ db, token, setCookie }) {
      await db.query('delete from sessions where token_hash=$1', [tokenHash(token)]);
      setCookie('', 0);
      return { ok: true };
    },
  },
  'POST /password': {
    async run(ctx) {
      const { db, me, body } = ctx;
      await rateLimit(db, `password:${me.id}`, 6, 900);
      if (!(await verifyPassword(String(body.current || ''), me.password_hash))) fail(403, 'Your current password is not right.');
      await db.query('update users set password_hash=$1 where id=$2', [await hashPassword(password(body.next)), me.id]);
      await db.query('delete from sessions where user_id=$1', [me.id]);
      await startSession(ctx, me);
      return { ok: true };
    },
  },
  'POST /delete-account': {
    async run({ db, me, body, setCookie }) {
      await rateLimit(db, `delete:${me.id}`, 6, 900);
      if (!(await verifyPassword(String(body.password || ''), me.password_hash))) fail(403, 'That password is not right.');
      await db.query('delete from users where id=$1', [me.id]);
      setCookie('', 0);
      return { ok: true };
    },
  },
  'POST /tickets': {
    async run({ db, me }) {
      await rateLimit(db, `ticket:${me.id}`, 200, 3600);
      const id = randomBytes(18).toString('base64url');
      await db.query('delete from tickets where issued_at < $1', [Date.now() - 864e5]);
      await db.query('insert into tickets (id, user_id, issued_at) values ($1,$2,$3)', [id, me.id, Date.now()]);
      return { ticket: id };
    },
  },
  'POST /matches': {
    async run({ db, me, body }) {
      await rateLimit(db, `match:${me.id}`, 200, 3600);
      const match = cleanMatch(body.match);
      if (typeof match === 'string') fail(400, match);
      if (match.context === 'daily' && ![dayKey(), dayKey(Date.now() - 864e5)].includes(match.day)) match.day = '';
      const checked = await redeem(db, me, body.ticket, match, body.proof);
      await saveMatch(db, me, checked || match, !!checked);
      return { ranked: !!checked };
    },
  },
  // Matches played while signed out. They count towards your own record, never the leaderboards.
  'POST /import': {
    async run({ db, me, body }) {
      await rateLimit(db, `import:${me.id}`, 10, 3600);
      const list = Array.isArray(body.matches) ? body.matches.slice(0, 200) : [];
      let added = 0;
      for (const raw of list) {
        const match = cleanMatch(raw, { imported: true });
        if (typeof match !== 'string' && await saveMatch(db, me, match, false)) added++;
      }
      return { added, ...(await account(db, me)) };
    },
  },
  'DELETE /matches': {
    async run({ db, me }) {
      await db.query('delete from matches where user_id=$1', [me.id]);
      return { ok: true };
    },
  },
  'PUT /profile': {
    async run({ db, me, body }) {
      await rateLimit(db, `profile:${me.id}`, 600, 3600);
      const text = JSON.stringify(body.profile ?? null);
      if (!body.profile || typeof body.profile !== 'object' || text.length > 6000) fail(400, 'Settings could not be saved.');
      await db.query(
        `insert into profiles (user_id, data) values ($1,$2)
         on conflict (user_id) do update set data=excluded.data, updated_at=now()`, [me.id, text]);
      return { ok: true };
    },
  },
  'GET /player': { public: true, run: ({ db, query, me }) => player(db, query, me) },
  'GET /leaderboard': { public: true, run: ({ db, query, me }) => leaderboard(db, query, me) },
};

const readCookie = (header = '') => header.split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || '';
const reply = (status, data, headers = {}) => ({ status, body: JSON.stringify(data), headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });

export async function handle({ method, path, query = {}, headers = {}, body = {}, ip = 'local' }, db) {
  const extra = {};
  const secure = headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  try {
    const route = routes[`${method} ${path}`];
    if (!route) return reply(404, { error: 'Not found.' });
    // Cross-site forms cannot set this header, which blocks request forgery.
    if (method !== 'GET' && headers['x-requested-with'] !== 'pong') return reply(403, { error: 'Request blocked.' });
    db ??= await getDb();
    if (!db) return reply(503, { error: 'Accounts are unavailable right now. Your matches are still saved on this device.', code: 'no_database' });
    const token = readCookie(headers.cookie);
    let me = null;
    if (token) [me = null] = await db.query(
      'select u.* from sessions s join users u on u.id=s.user_id where s.token_hash=$1 and s.expires_at > now()', [tokenHash(token)]);
    if (!route.public && !me) return reply(401, { error: 'Sign in to continue.' });
    const out = await route.run({
      db, me, token, ip, query, body: body && typeof body === 'object' ? body : {},
      setCookie: (value, maxAge) => { extra['Set-Cookie'] = `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`; },
    });
    return reply(200, out, extra);
  } catch (e) {
    if (e instanceof HttpError) return reply(e.status, { error: e.message });
    console.error('API error:', e.message);
    return reply(500, { error: 'Something went wrong on our side. Please try again.' });
  }
}

// Node's request and response, as used by Vercel and the local server.
export async function nodeHandler(req, res) {
  const url = new URL(req.url, 'http://x');
  const query = Object.fromEntries(url.searchParams);
  const path = `/${(query.path ?? url.pathname.replace(/^\/api\/?/, '')).replace(/^\/|\/$/g, '')}`;
  delete query.path;
  let body = req.body;
  if (body === undefined && req.method !== 'GET') {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 1024 * 1024) { res.statusCode = 413; return res.end('{"error":"That request is too large."}'); }
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks).toString();
  }
  if (typeof body === 'string') { try { body = body ? JSON.parse(body) : {}; } catch { body = {}; } }
  const forwarded = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const out = await handle({ method: req.method, path, query, headers: req.headers, body, ip: forwarded || req.socket?.remoteAddress || 'local' });
  res.statusCode = out.status;
  for (const [k, value] of Object.entries(out.headers)) res.setHeader(k, value);
  res.end(out.body);
}
