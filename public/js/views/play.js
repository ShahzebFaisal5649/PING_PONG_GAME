// Match setup, the match itself and the result screen. Also used by the daily challenge and Circuit.
import { $, $$, esc, clock, momentum, plural } from '../ui.js';
import { state, saveProfile, recordMatch, ticket, uid } from '../store.js';
import { COURT, DIFFICULTY, TABLES, BATS, OPPONENTS, ROUNDS, dailyChallenge } from '../shared/rules.js';
import { createGame, STEP } from '../game/engine.js';
import { createFlat } from '../game/flat.js';
import { play as sound } from '../game/sound.js';
import { hasWebGL, pointMap } from '../views/lazy3d.js';

const skin = () => BATS.find(b => b.id === state.profile.bat) || BATS[0];
const theme = () => TABLES[state.profile.prefs.theme] || TABLES.neon;

const seg = (name, label, options, value, disabled) => `<fieldset class="seg" data-pref="${name}"><legend>${label}</legend>${options.map(([v, t]) =>
  `<button type="button" data-value="${v}" aria-pressed="${String(v) === String(value)}" ${disabled ? 'disabled' : ''}>${t}</button>`).join('')}</fieldset>`;

export function setupView(root, params) {
  const p = state.profile.prefs;
  const practice = params.get('mode') === 'practice';
  if (params.get('mode') && !practice) saveProfile({ prefs: { mode: params.get('mode') } });
  const mode = practice ? 'practice' : state.profile.prefs.mode;
  root.innerHTML = `<header class="page-head"><h1>Play</h1><p>Set the table, then start. Every finished match counts towards your level.</p></header>
  <div class="setup">
    <form class="panel" id="setup">
      ${seg('mode', 'Opponent', [['1p', 'Computer'], ['2p', 'Friend, same screen'], ['practice', 'Practice wall']], mode)}
      ${mode === '1p' ? seg('difficulty', 'Difficulty', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.label]), p.difficulty) : ''}
      ${mode !== 'practice' ? seg('target', 'Points to win', [[3, 3], [5, 5], [7, 7], [10, 10]], p.target) : ''}
      ${seg('theme', 'Table', Object.entries(TABLES).map(([k, t]) => [k, t.label]), p.theme)}
      ${mode !== 'practice' ? `<label class="check"><input type="checkbox" data-check="deuce" ${p.deuce ? 'checked' : ''}> Must win by two points</label>
      <label class="check"><input type="checkbox" data-check="powerups" ${p.powerups ? 'checked' : ''}> Power-ups</label>` : '<p class="muted">Three lives. Keep the ball in play as long as you can.</p>'}
      <button type="submit" class="btn primary wide">${mode === 'practice' ? 'Start practice' : 'Start match'}</button>
    </form>
    <section class="controls">
      <h2>Controls</h2>
      <dl>
        <dt>Player 1</dt><dd>Mouse, finger, or <kbd>W</kbd> <kbd>S</kbd></dd>
        <dt>Player 2</dt><dd><kbd>Up</kbd> <kbd>Down</kbd>, or a second finger on the far half</dd>
        <dt>Pause</dt><dd><kbd>Space</kbd>, <kbd>P</kbd> or <kbd>Esc</kbd></dd>
        <dt>Phone held upright</dt><dd>You play from the bottom; slide left and right.</dd>
      </dl>
      <p class="muted">${state.user ? 'Signed in: matches against the computer can appear on the leaderboards.' : 'Playing signed out. Results are saved on this device. <a href="#/account">Create an account</a> to appear on the leaderboards.'}</p>
    </section>
  </div>`;

  root.onclick = e => {
    const b = e.target.closest('[data-pref] button');
    if (!b) return;
    const name = b.parentElement.dataset.pref;
    if (name === 'mode') return void (location.hash = b.dataset.value === 'practice' ? '#/play?mode=practice' : `#/play?mode=${b.dataset.value}`);
    saveProfile({ prefs: { [name]: b.dataset.value } });
    $$('button', b.parentElement).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  };
  root.onchange = e => e.target.dataset.check && saveProfile({ prefs: { [e.target.dataset.check]: e.target.checked } });
  $('#setup', root).onsubmit = e => {
    e.preventDefault();
    const q = state.profile.prefs;
    startMatch(mode === 'practice'
      ? { context: 'practice', mode: 'practice', difficulty: q.difficulty, options: { mode: 'practice', ai: DIFFICULTY[q.difficulty], powerups: false }, target: 0, rival: 'The wall' }
      : { context: 'quick', mode, difficulty: q.difficulty, target: Number(q.target), rival: mode === '2p' ? 'Player 2' : 'Computer',
        options: { mode, ai: DIFFICULTY[q.difficulty], target: Number(q.target), deuce: q.deuce, powerups: q.powerups } });
  };
}

export function dailyConfig() {
  const d = dailyChallenge();
  return { context: 'daily', mode: '1p', difficulty: d.difficulty, target: d.target, day: d.day, rival: 'Daily rival',
    options: { mode: '1p', ai: DIFFICULTY[d.difficulty], target: d.target, powerups: d.powerups, paddle: d.paddle || 1, rival: d.rival || 1, ball: d.ball || 1, drops: d.drops || 1, spin: d.spin || 1 } };
}

export function circuitConfig(draw) {
  const o = OPPONENTS.find(x => x.id === draw.path[draw.round]);
  const difficulty = ['medium', 'hard', 'insane'][draw.round];
  return { context: 'circuit', mode: '1p', difficulty, target: 5, opponent: o.id, rival: o.name, round: ROUNDS[draw.round],
    options: { mode: '1p', ai: o, target: 5, deuce: true, powerups: false } };
}

// Takes over the screen for one match.
export async function startMatch(config) {
  document.activeElement?.blur();
  const opener = location.hash;
  const root = document.createElement('div');
  root.className = 'match';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Match');
  const practice = config.mode === 'practice';
  root.innerHTML = `
    <div class="scoreboard">
      <div class="side"><span>${config.mode === '2p' ? 'Player 1' : 'You'}</span><strong data-score="left">0</strong></div>
      <div class="middle"><small>${esc(config.round || (config.context === 'daily' ? 'Daily challenge' : practice ? 'Practice' : `First to ${config.target}`))}</small><b data-rally></b></div>
      <div class="side right"><span>${esc(config.rival)}</span><strong data-score="right">${practice ? 3 : 0}</strong></div>
    </div>
    <div class="court"><p class="callout" role="status"></p><p class="power" hidden></p>
      <div class="overlay" data-pause hidden role="dialog" aria-label="Paused"><div class="sheet">
        <h2>Paused</h2>
        <button type="button" class="btn primary" data-act="resume">Resume</button>
        <button type="button" class="btn" data-act="restart">Restart</button>
        <button type="button" class="btn" data-act="quit">Leave match</button>
      </div></div>
    </div>
    <div class="matchbar">
      <button type="button" class="btn small" data-act="view"></button>
      <button type="button" class="btn small" data-act="sound"></button>
      <button type="button" class="btn small" data-act="pause">Pause</button>
    </div>`;
  document.body.append(root);
  document.body.classList.add('playing');

  const court = $('.court', root);
  let view, make3d;
  if (hasWebGL()) {
    try { make3d = (await import('../three/court.js')).createCourt; view = make3d(court); } catch (e) { console.warn('3D table unavailable:', e.message); }
  }
  view ??= createFlat(court);
  view.setTheme(theme(), skin());
  view.setView(state.profile.prefs.view);
  view.startIntro();

  const ticketId = config.mode === '1p' ? await ticket() : null;
  const input = { keys: new Set(), pointer: { left: null, right: null } };
  let paused = false, done = false, map = null, raf = 0, last = performance.now(), lag = 0, calloutTimer;
  const callout = (text, ms = 0) => {
    const el = $('.callout', root);
    el.textContent = text;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    clearTimeout(calloutTimer);
    if (ms) calloutTimer = setTimeout(() => { el.textContent = ''; }, ms);
  };
  let game = null;
  game = createGame(config.options, (type, value) => {
    if (type === 'count') callout(value);
    else if (type === 'go') callout('Go', 600);
    else if (type === 'rally') $('[data-rally]', root).textContent = value >= 3 ? `Rally ${value}` : '';
    else if (type === 'score') queueMicrotask(() => {
      $('[data-score="left"]', root).textContent = practice ? game.stats.hits : game.score.left;
      $('[data-score="right"]', root).textContent = practice ? Math.max(0, game.lives) : game.score.right;
    });
    else if (type === 'powerup') { const el = $('.power', root); el.hidden = false; el.textContent = `${value.def.label}: ${value.side === 'left' ? (config.mode === '2p' ? 'Player 1' : 'you') : config.rival}`; }
    else if (type === 'powerup-end') $('.power', root).hidden = true;
    else if (type === 'over') queueMicrotask(finish);
    if (practice && type === 'rally') $('[data-score="left"]', root).textContent = game?.stats.hits ?? 0;
    if (state.profile.prefs.sound && ['hit', 'wall', 'score', 'powerup'].includes(type)) sound(type);
  });

  const paint = () => {
    $('[data-act="sound"]', root).textContent = state.profile.prefs.sound ? 'Sound on' : 'Sound off';
    $('[data-act="view"]', root).textContent = { angled: 'View: broadcast', top: 'View: overhead', behind: 'View: behind you' }[state.profile.prefs.view];
    $('[data-act="view"]', root).hidden = !make3d;
  };
  paint();

  const setPaused = v => {
    if (done) return;
    paused = v;
    $('[data-pause]', root).hidden = !v;
    if (v) $('[data-act="resume"]', root).focus(); else document.activeElement?.blur();
  };

  function close() {
    done = true;
    cancelAnimationFrame(raf);
    removeEventListener('keydown', onKey);
    removeEventListener('keyup', onKeyUp);
    removeEventListener('hashchange', close);
    document.removeEventListener('visibilitychange', onHide);
    view.dispose();
    map?.dispose();
    root.remove();
    document.body.classList.remove('playing');
  }
  const leave = to => {
    close();
    if (to && location.hash !== to) location.hash = to;
    else dispatchEvent(new Event('pong:refresh'));
  };

  function aim(e) {
    if (paused || done) return;
    const r = view.canvas.getBoundingClientRect();
    const y = view.courtY(e.clientX - r.left, e.clientY - r.top);
    if (y === null) return;
    const farHalf = view.isPortrait() ? e.clientY < r.top + r.height / 2 : e.clientX > r.left + r.width / 2;
    const side = config.mode === '2p' && e.pointerType === 'touch' && farHalf ? 'right' : 'left';
    input.pointer[side] = Math.max(0, Math.min(COURT.h, y));
  }
  view.canvas.addEventListener('pointermove', aim);
  view.canvas.addEventListener('pointerdown', aim);

  const onKey = e => {
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey || done) return;
    if (key === 'escape' || key === 'p' || (key === ' ' && !(e.target instanceof HTMLButtonElement))) { e.preventDefault(); return setPaused(!paused); }
    if (key.startsWith('arrow')) e.preventDefault();
    input.keys.add(key);
  };
  const onKeyUp = e => input.keys.delete(e.key.toLowerCase());
  const onHide = () => { input.keys.clear(); if (document.hidden) setPaused(true); };
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKeyUp);
  addEventListener('hashchange', close);
  document.addEventListener('visibilitychange', onHide);

  root.addEventListener('click', e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    const prefs = state.profile.prefs;
    if (act === 'pause') setPaused(!paused);
    else if (act === 'resume') setPaused(false);
    else if (act === 'restart' || act === 'again') { close(); startMatch(config); }
    else if (act === 'quit') leave();
    else if (act === 'go') leave(e.target.closest('[data-act]').dataset.to);
    else if (act === 'sound') { saveProfile({ prefs: { sound: !prefs.sound } }); paint(); }
    else if (act === 'view') { saveProfile({ prefs: { view: { angled: 'behind', behind: 'top', top: 'angled' }[prefs.view] } }); view.setView(state.profile.prefs.view); paint(); }
    e.target.closest('button')?.blur();
  });

  async function finish() {
    if (done) return;
    done = true;
    $('.callout', root).textContent = '';
    $('.power', root).hidden = true;
    const { score, stats, points } = game;
    const match = {
      id: uid(), mode: config.mode, context: config.context, difficulty: config.difficulty, opponent: config.opponent || '', day: config.day || '',
      left: practice ? 0 : score.left, right: practice ? 0 : score.right, target: config.target, deuce: !!config.options.deuce,
      longest: stats.longest, hits: stats.hits, powerups: stats.powerups, duration: Math.max(1, Math.round(stats.ticks * STEP / 1000)),
      at: Date.now(), points,
    };
    const victory = match.left > match.right;
    let circuitLine = '';
    if (config.context === 'circuit' && state.profile.draw) {
      const draw = structuredClone(state.profile.draw);
      draw.results[draw.round] = `${match.left}-${match.right}`;
      if (!victory) { draw.out = true; circuitLine = 'You are out of the Circuit.'; }
      else { draw.round++; circuitLine = draw.round >= draw.path.length ? 'You won the Circuit.' : `Through to the ${ROUNDS[draw.round].toLowerCase()}.`; }
      saveProfile({ draw });
    }
    const result = await recordMatch(match, ticketId);
    if (!root.isConnected) return;
    const title = practice ? `${plural(match.longest, 'hit')} without a miss` : config.mode === '2p' ? `${victory ? 'Player 1' : 'Player 2'} wins` : victory ? 'You win' : `${config.rival} wins`;
    const savedText = { ranked: 'Saved to your account and counted on the leaderboards.', account: 'Saved to your account.', pending: 'Saved on this device. It will be sent when the server is reachable.', device: 'Saved on this device.' }[result.saved];
    const card = document.createElement('div');
    card.className = 'overlay result';
    card.innerHTML = `<div class="sheet big" role="dialog" aria-label="Match result">
      <h2>${esc(title)}</h2>
      ${practice ? '' : `<p class="final">${match.left}<span>:</span>${match.right}</p>`}
      ${circuitLine ? `<p class="lead">${circuitLine}</p>` : ''}
      <p class="xp">+${result.xp} experience, level ${result.level.n}</p>
      <div class="meter"><i style="--to:${Math.round(result.level.progress * 100)}%"></i></div>
      ${result.earned.length ? `<p class="earned">Medal earned: ${result.earned.map(a => esc(a.name)).join(', ')}</p>` : ''}
      <dl class="stats"><div><dt>Longest rally</dt><dd>${match.longest}</dd></div><div><dt>Paddle hits</dt><dd>${match.hits}</dd></div><div><dt>Power-ups</dt><dd>${match.powerups}</dd></div><div><dt>Time</dt><dd>${clock(match.duration)}</dd></div></dl>
      ${practice ? '' : momentum(match)}
      ${!practice && make3d ? '<figure class="map"><div class="scene" data-map></div><figcaption>Where points were decided. Green: you got past them. Orange: they got past you. Drag to turn.</figcaption></figure>' : ''}
      <p class="muted">${savedText}</p>
      <div class="row">
        ${config.context === 'circuit' ? '<button type="button" class="btn primary" data-act="go" data-to="#/circuit">Back to the Circuit</button>' : '<button type="button" class="btn primary" data-act="again">Play again</button>'}
        <button type="button" class="btn" data-act="go" data-to="#/career">My career</button>
        <button type="button" class="btn" data-act="go" data-to="${esc(opener || '#/play')}">Done</button>
      </div></div>`;
    court.append(card);
    root.classList.add('finished');
    $('.btn.primary', card).focus({ preventScroll: true });
    if ($('[data-map]', card)) map = await pointMap($('[data-map]', card), [match], theme());
  }

  const frame = now => {
    raf = requestAnimationFrame(frame);
    lag += Math.min(100, now - last);
    last = now;
    for (; lag >= STEP; lag -= STEP) if (!paused) game.step(input);
    if (!root.classList.contains('finished')) view.render(game, now);
  };
  raf = requestAnimationFrame(frame);
  if (location.hostname === 'localhost') window.__pong = { game, input };   // local test hook
}
