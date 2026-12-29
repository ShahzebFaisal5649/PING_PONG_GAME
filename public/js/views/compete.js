// Leaderboards, the daily challenge and the Circuit.
import { $, $$, esc, when } from '../ui.js';
import { state, api, saveProfile } from '../store.js';
import { DIFFICULTY, OPPONENTS, ROUNDS, dailyChallenge, newDraw, won } from '../shared/rules.js';
import { startMatch, dailyConfig, circuitConfig } from './play.js';

const RANKED_NOTE = 'Only signed-in matches against the computer count. Scores are reported by each player\'s browser and checked for plausibility.';

async function fillBoard(host, query, nobody) {
  host.innerHTML = '<div class="skeleton"><i></i><i></i><i></i></div>';
  try {
    const out = await api('GET', `leaderboard?${new URLSearchParams(query)}`);
    const li = r => `<li class="${r.you ? 'you' : ''}"><i>${r.rank}</i><b><a href="#/player/${encodeURIComponent(r.name)}">${esc(r.name)}</a>${r.you ? ' (you)' : ''}</b><span>${r.detail}</span><strong>${r.value}</strong></li>`;
    host.innerHTML = out.rows.length ? `<ol class="board">${out.rows.map(li).join('')}${out.you ? li(out.you) : ''}</ol>` : `<p class="empty">${nobody}</p>`;
  } catch (e) {
    host.innerHTML = `<p class="empty">${esc(e.code === 'no_database' ? 'Leaderboards are unavailable right now. You can still play, and results are saved on this device.' : e.message)}</p>`;
  }
}

export function leaderboard(root) {
  const q = { board: 'points', difficulty: '' };
  root.innerHTML = `<header class="page-head"><h1>Leaderboard</h1><p>${RANKED_NOTE}</p></header>
    <div class="filters">
      <div class="seg" role="group" aria-label="Ranked by"><button type="button" data-k="board" data-v="points" aria-pressed="true">Experience</button><button type="button" data-k="board" data-v="rally" aria-pressed="false">Longest rally</button></div>
      <label>Difficulty <select><option value="">All</option>${Object.entries(DIFFICULTY).map(([k, d]) => `<option value="${k}">${d.label}</option>`).join('')}</select></label>
    </div>
    <div data-board></div>
    <p><a class="more" href="#/player">Look up a player</a></p>
    ${state.user ? '' : '<p class="muted">Want your name here? <a href="#/account">Create an account</a>.</p>'}`;
  const load = () => fillBoard($('[data-board]', root), q, 'No ranked matches yet. Be the first.');
  root.onclick = e => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    q[b.dataset.k] = b.dataset.v;
    $$('[data-k]', root).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    load();
  };
  root.onchange = e => { q.difficulty = e.target.value; load(); };
  load();
}

export function daily(root) {
  const d = dailyChallenge();
  const tries = state.matches.filter(m => m.context === 'daily' && m.day === d.day);
  const beaten = tries.some(won);
  root.innerHTML = `<header class="page-head"><h1>Daily challenge</h1><p>${when(Date.parse(d.day + 'T12:00:00Z'))}. New rules at midnight UTC.</p></header>
    <section class="feature">
      <h2>${esc(d.name)}</h2>
      <p class="lead">${esc(d.text)}</p>
      <dl class="figures"><div><dt>First to</dt><dd>${d.target}</dd></div><div><dt>Difficulty</dt><dd>${DIFFICULTY[d.difficulty].label}</dd></div><div><dt>Power-ups</dt><dd>${d.powerups ? 'On' : 'Off'}</dd></div><div><dt>Your tries</dt><dd>${tries.length}</dd></div></dl>
      <p>${beaten ? 'Beaten today. Try again for a wider margin.' : 'Not beaten yet today.'}</p>
      <button type="button" class="btn primary" data-start>Take the challenge</button>
    </section>
    <section class="block"><h2>Today's winners</h2><p class="muted">Ranked by margin, then by time. ${RANKED_NOTE}</p><div data-board></div></section>`;
  $('[data-start]', root).onclick = () => startMatch(dailyConfig());
  fillBoard($('[data-board]', root), { board: 'daily' }, 'No one has beaten it today.');
}

export function circuit(root) {
  const draw = state.profile.draw;
  const champion = draw && draw.round >= draw.path.length;
  const name = id => OPPONENTS.find(o => o.id === id);
  root.innerHTML = `<header class="page-head"><h1>The Circuit</h1><p>Three rounds, knockout. First to 5, win by two, no power-ups. Lose once and you are out.</p></header>
    ${draw ? `<ol class="bracket">${draw.path.map((id, i) => {
      const o = name(id), score = draw.results[i];
      const status = score ? (draw.out && i === draw.round ? 'lost' : 'won') : i === draw.round && !draw.out ? 'next' : 'later';
      return `<li class="${status}"><small>${ROUNDS[i]}</small><b>${o.name}</b><span>${o.style}</span><strong>${score || (status === 'next' ? 'Up next' : '')}</strong></li>`;
    }).join('')}<li class="cup ${champion ? 'won' : 'later'}"><small>Title</small><b>${champion ? 'Yours' : 'Open'}</b><span>${champion ? 'You beat the holder.' : 'Win all three.'}</span></li></ol>` : `<div class="empty"><h2>No draw yet</h2><p>A draw gives you a quarter-final, semi-final and final. The holder, Atlas Quill, waits in the final.</p></div>`}
    <div class="row">
      ${draw && !draw.out && !champion ? `<button type="button" class="btn primary" data-play>Play the ${ROUNDS[draw.round].toLowerCase()}</button>` : ''}
      <button type="button" class="btn ${draw && !draw.out && !champion ? '' : 'primary'}" data-draw>${draw ? 'New draw' : 'Make the draw'}</button>
    </div>
    <section class="block"><h2>The field</h2><ol class="roster">${OPPONENTS.map(o => `<li><b>${o.name}</b><span>${o.style}</span><meter min="4" max="11" value="${o.speed}" aria-label="Speed ${o.speed} of 11"></meter></li>`).join('')}</ol></section>`;
  root.onclick = e => {
    if (e.target.closest('[data-draw]')) { saveProfile({ draw: newDraw() }); circuit(root); }
    if (e.target.closest('[data-play]')) startMatch(circuitConfig(state.profile.draw));
  };
}
