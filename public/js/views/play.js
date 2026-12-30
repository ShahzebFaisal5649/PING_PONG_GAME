// Match setup, the match itself and the result screen. Also used by the daily challenge and Circuit.
import { $, $$, esc, clock, momentum, plural } from '../ui.js';
import { state, saveProfile, recordMatch, ticket, uid } from '../store.js';
import { COURT, DIFFICULTY, TABLES, BATS, OPPONENTS, ROUNDS, dailyChallenge, rankedOptions } from '../shared/rules.js';
import { inputLog, seededRandom } from '../game/verify.js';
import { createGame, STEP } from '../game/engine.js';
import { createFlat } from '../game/flat.js';
import { play as sound } from '../game/sound.js';
import { hasWebGL, pointMap } from '../views/lazy3d.js';
import { createDrill, DRILLS, DRILL_BALLS } from '../game/drill.js';
import { recorder, saveReplay } from '../game/replay.js';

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
        options: mode === '1p' ? rankedOptions({ context: 'quick', difficulty: q.difficulty, target: Number(q.target), deuce: q.deuce, powerups: q.powerups })
          : { mode, ai: DIFFICULTY[q.difficulty], target: Number(q.target), deuce: q.deuce, powerups: q.powerups } });
  };
}

export function dailyConfig() {
  const d = dailyChallenge();
  return { context: 'daily', mode: '1p', difficulty: d.difficulty, target: d.target, day: d.day, rival: 'Daily rival',
    options: rankedOptions({ context: 'daily', difficulty: d.difficulty, target: d.target, day: d.day }) };
}

export function circuitConfig(draw) {
  const o = OPPONENTS.find(x => x.id === draw.path[draw.round]);
  const difficulty = ['medium', 'hard', 'insane'][draw.round];
  return { context: 'circuit', mode: '1p', difficulty, target: 5, opponent: o.id, rival: o.name, round: ROUNDS[draw.round],
    options: rankedOptions({ context: 'circuit', difficulty, opponent: o.id }) };
}

// Takes over the screen for one match.
export async function startMatch(config) {
  if (document.body.classList.contains('playing')) return;
  document.activeElement?.blur();
  const opener = location.hash;
  const root = document.createElement('div');
  root.className = 'match';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Match');
  const practice = config.mode === 'practice', drill = config.context === 'drill', club = config.context === 'club';
  const names = club ? config.names : [config.mode === '2p' ? 'Player 1' : 'You', config.rival];
  root.innerHTML = `
    <div class="scoreboard">
      <div class="side"><span>${drill ? 'Score' : esc(names[0])}</span><strong data-score="left">0</strong></div>
      <div class="middle"><small>${esc(config.round || (config.context === 'daily' ? 'Daily challenge' : practice ? 'Practice' : drill ? config.rival : `First to ${config.target}`))}</small><b data-rally></b></div>
      <div class="side right"><span>${drill ? 'Balls left' : esc(names[1])}</span><strong data-score="right">${practice ? 3 : drill ? DRILL_BALLS : 0}</strong></div>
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
  let view, make3d, gone = false;
  if (hasWebGL()) {
    // Someone can navigate away while the 3D code is still loading; the match must not stay behind.
    const abort = () => { gone = true; };
    addEventListener('hashchange', abort);
    try { make3d = (await import('../three/court.js')).createCourt; } catch (e) { console.warn('3D table unavailable:', e.message); }
    removeEventListener('hashchange', abort);
    if (gone || location.hash !== opener) { root.remove(); document.body.classList.remove('playing'); return; }
    try { view = make3d?.(court); } catch (e) { make3d = null; console.warn('3D table unavailable:', e.message); }
  }
  view ??= createFlat(court);
  view.setTheme(theme(), skin());
  view.setView(state.profile.prefs.view);
  view.startIntro();

  const input = { keys: new Set(), pointer: { left: null, right: null } };
  let paused = false, done = false, map = null, raf = 0, last = performance.now(), lag = 0, calloutTimer;
  const callout = (text, ms = 0) => {
    const el = $('.callout', root);
    el.textContent = text;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    clearTimeout(calloutTimer);
    if (ms) calloutTimer = setTimeout(() => { el.textContent = ''; }, ms);
  };
  let game = null, tape = null, ticketId = null, log = null;
  const on = (type, value) => {
    if (drill && type === 'result') {
      $('[data-score="left"]', root).textContent = game.score;
      $('[data-score="right"]', root).textContent = DRILL_BALLS - game.done;
      $('[data-rally]', root).textContent = game.run > 1 ? `${game.run} in a row` : '';
      callout(value === 15 ? 'Dead centre' : value ? 'In' : 'Out', 450);
      if (state.profile.prefs.sound && value) sound('powerup');
    }
    if (drill && type === 'over') queueMicrotask(finishDrill);
    if (drill && (type === 'over' || type === 'result')) return;
    if (type === 'score') tape?.point();
    if (type === 'count') callout(value);
    else if (type === 'go') callout('Go', 600);
    else if (type === 'rally') $('[data-rally]', root).textContent = value >= 3 ? `Rally ${value}` : '';
    else if (type === 'score') queueMicrotask(() => {
      $('[data-score="left"]', root).textContent = practice ? game.stats.hits : game.score.left;
      $('[data-score="right"]', root).textContent = practice ? Math.max(0, game.lives) : game.score.right;
    });
    else if (type === 'powerup') { const el = $('.power', root); el.hidden = false; el.textContent = `${value.def.label}: ${value.side === 'left' ? (config.mode === '2p' ? names[0] : 'you') : names[1]}`; }
    else if (type === 'powerup-end') $('.power', root).hidden = true;
    else if (type === 'over') queueMicrotask(finish);
    if (practice && type === 'rally') $('[data-score="left"]', root).textContent = game?.stats.hits ?? 0;
    if (state.profile.prefs.sound && ['hit', 'wall', 'score', 'powerup'].includes(type)) sound(type);
  };
  // A ranked match is seeded by its ticket, so the ticket has to arrive before the game is built.
  // A slow or missing server only means the match is not ranked.
  if (config.mode === '1p' && !drill && state.user) {
    callout('Get ready');
    let left = false;
    const abort = () => { left = true; };
    addEventListener('hashchange', abort);
    ticketId = await Promise.race([ticket(), new Promise(done => setTimeout(done, 4000, null))]);
    removeEventListener('hashchange', abort);
    if (left) { view.dispose(); root.remove(); document.body.classList.remove('playing'); return; }
    callout('');
    last = performance.now();
  }
  if (ticketId) log = inputLog();
  game = drill ? createDrill(config.kind, on) : createGame(config.options, on, ticketId ? seededRandom(ticketId) : Math.random);
  if (!drill && !practice) tape = recorder(game);

  const paint = () => {
    $('[data-act="sound"]', root).textContent = state.profile.prefs.sound ? 'Sound on' : 'Sound off';
    $('[data-act="view"]', root).textContent = { side: 'View: courtside', angled: 'View: broadcast', top: 'View: overhead', behind: 'View: behind you' }[state.profile.prefs.view];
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
    input.pointer[side] = Math.round(Math.max(0, Math.min(COURT.h, y)));
  }
  view.canvas.addEventListener('pointermove', aim);
  view.canvas.addEventListener('pointerdown', aim);

  const onKey = e => {
    const key = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey || done) return;
    if (key === 'escape' || key === 'p' || (key === ' ' && !(e.target instanceof HTMLButtonElement))) { e.preventDefault(); return setPaused(!paused); }
    if (key.startsWith('arrow')) e.preventDefault();
    input.keys.add(steer(key));
  };
  // With one player the arrow keys move your bat too; with the table turned, left and right do.
  const steer = key => {
    if (config.mode === '2p') return key;
    const alias = view.isPortrait() ? { arrowleft: 'w', arrowright: 's', a: 'w', d: 's' } : { arrowup: 'w', arrowdown: 's' };
    return alias[key] || key;
  };
  const onKeyUp = e => { const key = e.key.toLowerCase(); input.keys.delete(key); input.keys.delete(steer(key)); };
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

  function finishDrill() {
    if (done) return;
    done = true;
    const bests = state.profile.drills || {}, before = bests[config.kind]?.score ?? -1;
    if (game.score > before) saveProfile({ drills: { ...bests, [config.kind]: { score: game.score, hit: game.onTarget, at: Date.now() } } });
    result(`<h2>${esc(DRILLS[config.kind].label)}</h2><p class="final">${game.score}</p>
      <p class="lead">${game.score > before ? (before < 0 ? 'First score on the board.' : `New best, up from ${before}.`) : `Your best is ${before}.`}</p>
      <dl class="stats"><div><dt>In the zone</dt><dd>${game.onTarget}/${DRILL_BALLS}</dd></div><div><dt>Returned</dt><dd>${game.returned}/${DRILL_BALLS}</dd></div><div><dt>Best run</dt><dd>${game.bestRun}</dd></div><div><dt>Time</dt><dd>${clock(Math.round(game.ticks / 60))}</dd></div></dl>
      <p class="muted">${state.user ? 'Best scores are saved to your account.' : 'Best scores are saved on this device.'}</p>
      <div class="row"><button type="button" class="btn primary" data-act="again">Run it again</button><button type="button" class="btn" data-act="go" data-to="#/training">All drills</button></div>`);
  }
  function result(html) {
    $('.callout', root).textContent = '';
    const card = document.createElement('div');
    card.className = 'overlay result';
    card.innerHTML = `<div class="sheet big" role="dialog" aria-label="Result">${html}</div>`;
    court.append(card);
    root.classList.add('finished');
    $('.btn.primary', card).focus({ preventScroll: true });
    return card;
  }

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
    const best = tape?.best();
    if (best) saveReplay({ id: match.id, at: match.at, rally: best.rally, frames: best.frames, title: `${names[0]} ${match.left}-${match.right} ${names[1]}, point ${best.point}` });
    const replayButton = best ? `<a class="btn" href="#/replays/${match.id}">Watch the best rally</a>` : '';
    if (club) {
      // Club games belong to the room, not to the career of whoever holds the device.
      const league = state.profile.league;
      if (league) saveProfile({ league: { ...league, fixtures: league.fixtures.map((f, i) => i === config.fixture ? [f[0], f[1], match.left, match.right] : f) } });
      return void result(`<h2>${esc(victory ? names[0] : names[1])} wins</h2><p class="final">${match.left}<span>:</span>${match.right}</p>
        <p class="muted">Added to the club night standings.</p>
        <div class="row"><button type="button" class="btn primary" data-act="go" data-to="#/club">Standings</button>${replayButton}</div>`);
    }
    let circuitLine = '';
    if (config.context === 'circuit' && state.profile.draw) {
      const draw = structuredClone(state.profile.draw);
      draw.results[draw.round] = `${match.left}-${match.right}`;
      if (!victory) { draw.out = true; circuitLine = 'You are out of the Circuit.'; }
      else { draw.round++; circuitLine = draw.round >= draw.path.length ? 'You won the Circuit.' : `Through to the ${ROUNDS[draw.round].toLowerCase()}.`; }
      saveProfile({ draw });
    }
    const saved = await recordMatch(match, ticketId, log && { inputs: log.data, powerups: !!config.options.powerups });
    if (!root.isConnected) return;
    const title = practice ? `${plural(match.longest, 'hit')} without a miss` : config.mode === '2p' ? `${victory ? 'Player 1' : 'Player 2'} wins` : victory ? 'You win' : `${config.rival} wins`;
    const savedText = { ranked: 'Saved to your account and counted on the leaderboards.', account: 'Saved to your account.', pending: 'Saved on this device. It will be sent when the server is reachable.', device: 'Saved on this device.' }[saved.saved];
    const card = result(`
      <h2>${esc(title)}</h2>
      ${practice ? '' : `<p class="final">${match.left}<span>:</span>${match.right}</p>`}
      ${circuitLine ? `<p class="lead">${circuitLine}</p>` : ''}
      <p class="xp">+${saved.xp} experience, level ${saved.level.n}</p>
      <div class="meter"><i style="--to:${Math.round(saved.level.progress * 100)}%"></i></div>
      ${saved.earned.length ? `<p class="earned">Medal earned: ${saved.earned.map(a => esc(a.name)).join(', ')}</p>` : ''}
      <dl class="stats"><div><dt>Longest rally</dt><dd>${match.longest}</dd></div><div><dt>Paddle hits</dt><dd>${match.hits}</dd></div><div><dt>Power-ups</dt><dd>${match.powerups}</dd></div><div><dt>Time</dt><dd>${clock(match.duration)}</dd></div></dl>
      ${practice ? '' : momentum(match)}
      ${!practice && make3d ? '<figure class="map"><div class="scene" data-map></div><figcaption>Where points were decided. Magenta: you got past them. Grey: they got past you. Drag to turn.</figcaption></figure>' : ''}
      <p class="muted">${savedText}</p>
      <div class="row">
        ${config.context === 'circuit' ? '<button type="button" class="btn primary" data-act="go" data-to="#/circuit">Back to the Circuit</button>' : '<button type="button" class="btn primary" data-act="again">Play again</button>'}
        <button type="button" class="btn" data-act="go" data-to="#/career">My career</button>
        <button type="button" class="btn" data-act="go" data-to="${esc(opener || '#/play')}">Done</button>
        ${replayButton}
      </div>`);
    if ($('[data-map]', card)) map = await pointMap($('[data-map]', card), [match], theme());
  }

  const frame = now => {
    raf = requestAnimationFrame(frame);
    lag += Math.min(100, now - last);
    last = now;
    for (; lag >= STEP; lag -= STEP) if (!paused) { if (game.phase !== 'over') log?.add(input); game.step(input); tape?.sample(); }
    if (!root.classList.contains('finished')) view.render(game, now);
  };
  raf = requestAnimationFrame(frame);
  if (location.hostname === 'localhost') window.__pong = { game, input };   // local test hook
}
