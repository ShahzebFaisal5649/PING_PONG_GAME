// Career overview, match history, single match and the medal cabinet.
import { $, $$, esc, clock, when, plural, countUp, momentum, toast } from '../ui.js';
import { state, opponentName, clearMatches } from '../store.js';
import { progress, won, streak, dayKey, DIFFICULTY, TABLES } from '../shared/rules.js';
import { mount3d, pointMap } from './lazy3d.js';

const theme = () => TABLES[state.profile.prefs.theme] || TABLES.neon;
const empty = (title, text) => `<div class="empty"><h2>${title}</h2><p>${text}</p><a class="btn primary" href="#/play">Play a match</a></div>`;
const result = m => m.mode === 'practice' ? 'Practice' : m.mode === '2p' ? 'Two players' : won(m) ? 'Win' : 'Loss';
const score = m => (m.mode === 'practice' ? `${m.longest} hits` : `${m.left}-${m.right}`);
const row = m => `<li><a href="#/history/${esc(m.id)}"><i class="tag ${result(m).toLowerCase().replace(' ', '')}">${result(m)}</i><b>${esc(opponentName(m))}</b><span>${when(m.at)}</span><strong>${score(m)}</strong></a></li>`;

// Shows one 3D map and disposes it with the view.
function withMap(host, matches) {
  let scene, gone = false;
  if (host) pointMap(host, matches, theme()).then(s => { if (gone) s?.dispose(); else scene = s; });
  return () => { gone = true; scene?.dispose(); };
}

// Plain readings of your own point records; nothing is shown until there are enough points.
export function coachNotes(matches) {
  const points = matches.flatMap(m => m.points || []);
  const lost = points.filter(p => p.w !== 'left');
  const out = [];
  if (points.length < 10) return out;
  if (lost.length >= 5) {
    const thirds = [0, 0, 0];
    for (const p of lost) thirds[Math.min(2, Math.floor(p.y / 33.4))]++;
    const worst = thirds.indexOf(Math.max(...thirds));
    out.push(['Where you are beaten', `${thirds[worst]} of the ${lost.length} points you lost went past you ${['on your left', 'down the middle', 'on your right'][worst]}.`]);
  }
  const share = list => Math.round(list.filter(p => p.w === 'left').length / list.length * 100);
  const short = points.filter(p => p.r <= 3), long = points.filter(p => p.r >= 8);
  if (short.length >= 3 && long.length >= 3) {
    const a = share(short), b = share(long);
    out.push(['Short against long', `You win ${a}% of points decided within 3 hits and ${b}% of rallies of 8 or more. ${a >= b ? 'Finish early, or practise staying patient.' : 'You gain as the rally goes on, so keep the ball in play.'}`]);
  }
  out.push(['Points won', `${share(points)}% of ${points.length} points against the computer.`]);
  return out;
}

export function career(root) {
  const list = state.matches;
  const me = progress(list);
  const solo = list.filter(m => m.mode === '1p');
  const wins = solo.filter(won).length;
  if (!list.length) return void (root.innerHTML = `<header class="page-head"><h1>Career</h1></header>${empty('Nothing on record yet', 'Finish one match and your level, win rate, rallies and point map appear here.')}`);

  const recent = list.slice(0, 20).reverse();
  const top = Math.max(1, ...recent.map(m => m.longest));
  const days = Array.from({ length: 56 }, (_, i) => dayKey(Date.now() - (55 - i) * 864e5));
  const per = new Map();
  for (const m of list) per.set(dayKey(m.at), (per.get(dayKey(m.at)) || 0) + 1);
  const done = me.achievements.filter(a => a.done).length;
  const next = me.achievements.filter(a => !a.done).sort((a, b) => b.value / b.goal - a.value / a.goal).slice(0, 3);
  const mapped = solo.filter(m => m.points?.length);

  const coach = coachNotes(solo);
  root.innerHTML = `<header class="page-head"><h1>Career</h1><p>${state.user ? esc(state.user.name) : 'Saved on this device'}</p></header>
  <section class="level">
    <p class="big-num">Level <span data-count="${me.level.n}">0</span></p>
    <div class="meter"><i style="--to:${Math.round(me.level.progress * 100)}%"></i></div>
    <p class="muted">${me.xp} experience, ${me.level.next - me.xp} to level ${me.level.n + 1}</p>
  </section>
  <dl class="figures wide">
    <div><dt>Matches</dt><dd data-count="${list.length}">0</dd></div>
    <div><dt>Win rate</dt><dd data-count="${solo.length ? Math.round(wins / solo.length * 100) : 0}" data-suffix="%">0</dd></div>
    <div><dt>Longest rally</dt><dd data-count="${Math.max(0, ...list.map(m => m.longest))}">0</dd></div>
    <div><dt>Day streak</dt><dd data-count="${streak(list)}">0</dd></div>
    <div><dt>Medals</dt><dd data-count="${done}" data-suffix="/${me.achievements.length}">0</dd></div>
  </dl>
  ${coach.length ? `<section class="block coach"><h2>Coach's notes</h2><ul>${coach.map(([h, t]) => `<li class="card"><b>${h}</b><p>${t}</p></li>`).join('')}</ul><a class="more" href="#/training">Work on it in training</a></section>` : ''}
  <div class="cols">
    <section class="block">
      <h2>Longest rally, last ${plural(recent.length, 'match', 'matches')}</h2>
      <div class="bars" role="img" aria-label="Longest rally in each recent match">${recent.map((m, i) => `<span style="--h:${Math.max(4, m.longest / top * 100)}%;--i:${i}" class="${m.mode === '1p' && !won(m) ? 'lost' : ''}" title="${when(m.at)}: ${m.longest}"><i></i></span>`).join('')}</div>
    </section>
    <section class="block">
      <h2>Win rate by difficulty</h2>
      <ul class="rates">${Object.entries(DIFFICULTY).map(([k, d]) => {
        const ms = solo.filter(m => m.difficulty === k), pct = ms.length ? Math.round(ms.filter(won).length / ms.length * 100) : 0;
        return `<li><span>${d.label}</span><div class="meter"><i style="--to:${pct}%"></i></div><b>${ms.length ? `${pct}%` : 'Not played'}</b></li>`;
      }).join('')}</ul>
    </section>
    <section class="block">
      <h2>Last eight weeks</h2>
      <div class="calendar" role="img" aria-label="Matches per day over eight weeks">${days.map(d => `<i data-n="${Math.min(3, per.get(d) || 0)}" title="${d}: ${plural(per.get(d) || 0, 'match', 'matches')}"></i>`).join('')}</div>
    </section>
    <section class="block">
      <h2>Within reach</h2>
      <ul class="reach">${next.map(a => `<li><b>${a.name}</b><span>${a.text}</span><div class="meter"><i style="--to:${Math.round(a.value / a.goal * 100)}%"></i></div><small>${a.value} of ${a.goal}</small></li>`).join('') || '<li>Every medal is yours.</li>'}</ul>
      <a class="more" href="#/trophies">Medal cabinet</a>
    </section>
  </div>
  ${mapped.length ? `<section class="block"><h2>Where your points are decided</h2><figure class="map"><div class="scene" data-map></div><figcaption>All matches against the computer. Magenta columns at the far end: where you scored. Grey at your end: where you were beaten. Drag to turn.</figcaption></figure></section>` : ''}
  <section class="block"><h2>Recent matches</h2><ul class="matches">${list.slice(0, 5).map(row).join('')}</ul><a class="more" href="#/history">All matches</a></section>`;
  countUp(root);
  return withMap($('[data-map]', root), mapped);
}

export function history(root, params, id) {
  if (id) return detail(root, id);
  if (!state.matches.length) return void (root.innerHTML = `<header class="page-head"><h1>History</h1></header>${empty('No matches yet', 'Every finished match is listed here with its point by point detail.')}`);
  const filters = [['all', 'All', () => true], ['wins', 'Wins', m => m.mode === '1p' && won(m)], ['losses', 'Losses', m => m.mode === '1p' && !won(m)],
    ['circuit', 'Circuit', m => m.context === 'circuit'], ['daily', 'Daily', m => m.context === 'daily'], ['2p', 'Two players', m => m.mode === '2p'], ['practice', 'Practice', m => m.mode === 'practice']];
  let current = 'all', shown = 20;
  root.innerHTML = `<header class="page-head"><h1>History</h1><p>${plural(state.matches.length, 'match', 'matches')}${state.user ? '' : ', saved on this device'}</p></header>
    <div class="seg wrap" role="group" aria-label="Filter">${filters.map(([k, label]) => `<button type="button" data-f="${k}" aria-pressed="${k === 'all'}">${label}</button>`).join('')}</div>
    <div data-list></div>
    <div class="row"><button type="button" class="btn" data-export>Download as CSV</button><button type="button" class="btn danger" data-clear>Delete history</button></div>`;
  const paint = () => {
    const found = state.matches.filter(filters.find(f => f[0] === current)[2]);
    $('[data-list]', root).innerHTML = found.length
      ? `<ul class="matches">${found.slice(0, shown).map(row).join('')}</ul>${found.length > shown ? '<button type="button" class="btn" data-older>Show more</button>' : ''}`
      : '<p class="empty">No matches of this kind yet.</p>';
  };
  paint();
  let armed = false;
  root.onclick = async e => {
    const f = e.target.closest('[data-f]');
    if (f) { current = f.dataset.f; shown = 20; $$('[data-f]', root).forEach(b => b.setAttribute('aria-pressed', String(b === f))); paint(); }
    if (e.target.closest('[data-older]')) { shown += 20; paint(); }
    if (e.target.closest('[data-export]')) {
      const csv = ['date,type,opponent,result,score,longest rally,seconds', ...state.matches.map(m =>
        [new Date(m.at).toISOString(), m.context, `"${opponentName(m)}"`, result(m), score(m), m.longest, m.duration].join(','))].join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = 'pong-ultra-matches.csv';
      a.click();
      URL.revokeObjectURL(a.href);
    }
    const clear = e.target.closest('[data-clear]');
    if (clear) {
      if (!armed) { armed = true; clear.textContent = 'Press again to delete everything'; return; }
      try { await clearMatches(); toast('History deleted.'); dispatchEvent(new Event('pong:refresh')); }
      catch (err) { toast(err.message); }
    }
  };
}

function detail(root, id) {
  const m = state.matches.find(x => x.id === id);
  if (!m) return void (root.innerHTML = `<div class="empty"><h2>Match not found</h2><p>It may have been deleted, or saved on another device.</p><a class="btn" href="#/history">Back to history</a></div>`);
  root.innerHTML = `<header class="page-head"><a class="back" href="#/history">History</a><h1>${esc(opponentName(m))}</h1><p>${result(m)}, ${when(m.at)}${m.ranked ? ', on the leaderboards' : ''}</p></header>
    <p class="final">${m.mode === 'practice' ? m.longest : `${m.left}<span>:</span>${m.right}`}</p>
    <dl class="figures"><div><dt>Longest rally</dt><dd>${m.longest}</dd></div><div><dt>Paddle hits</dt><dd>${m.hits}</dd></div><div><dt>Power-ups</dt><dd>${m.powerups}</dd></div><div><dt>Time</dt><dd>${clock(m.duration)}</dd></div></dl>
    ${m.mode === 'practice' ? '' : `<section class="block"><h2>Point by point</h2>${momentum(m)}</section>`}
    ${m.points?.length ? '<section class="block"><h2>Point map</h2><figure class="map"><div class="scene" data-map></div><figcaption>Magenta: where you scored. Grey: where you were beaten. Drag to turn.</figcaption></figure></section>' : ''}`;
  return withMap($('[data-map]', root), [m]);
}

export function trophies(root) {
  const me = progress(state.matches);
  const list = me.achievements;
  root.innerHTML = `<header class="page-head"><h1>Medal cabinet</h1><p>${list.filter(a => a.done).length} of ${list.length} earned. Choose a medal to see how.</p></header>
    <div class="scene cabinet" data-cabinet></div>
    <p class="picked" aria-live="polite"></p>
    <ul class="medals">${list.map((a, i) => `<li><button type="button" data-i="${i}" class="${a.done ? 'done ' + a.tier : ''}"><b>${a.name}</b><span>${a.text}</span><small>${a.done ? 'Earned' : `${a.value} of ${a.goal}`}</small></button></li>`).join('')}</ul>`;
  let scene, gone = false;
  const pick = i => {
    const a = list[i];
    $('.picked', root).textContent = `${a.name}. ${a.text} ${a.done ? 'Earned.' : `${a.value} of ${a.goal} so far.`}`;
    $$('[data-i]', root).forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.i) === i)));
  };
  root.onclick = e => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    pick(Number(b.dataset.i));
    scene?.select(Number(b.dataset.i));
    $('[data-cabinet]', root).scrollIntoView({ block: 'nearest' });
  };
  mount3d($('[data-cabinet]', root), 'medalCabinet', list, pick).then(s => {
    if (gone) return s?.dispose();
    scene = s;
    if (s) pick(s.selected());
  });
  return () => { gone = true; scene?.dispose(); };
}
