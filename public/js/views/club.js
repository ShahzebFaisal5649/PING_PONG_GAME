// Club night: a round robin for up to eight named players. Play each fixture on this screen,
// or type in the score of a game played on a real table.
import { $, $$, esc, plural, toast } from '../ui.js';
import { state, saveProfile } from '../store.js';
import { roundRobin, standings } from '../shared/league.js';
import { startMatch } from './play.js';

export const clubConfig = (league, i) => {
  const [a, b] = league.fixtures[i];
  return { context: 'club', mode: '2p', fixture: i, names: [league.players[a], league.players[b]], rival: league.players[b], target: league.target,
    options: { mode: '2p', target: league.target, deuce: true, powerups: false } };
};

export function club(root) {
  const league = state.profile.league;
  if (!league) return setup(root);
  const table = standings(league);
  const left = league.fixtures.filter(f => f[2] == null).length;
  root.innerHTML = `<header class="page-head"><h1>Club night</h1><p>${plural(league.players.length, 'player')}, ${plural(league.fixtures.length, 'fixture')}, games to ${league.target}, win by two. ${left ? `${left} still to play.` : `Finished: ${esc(table[0].name)} takes it.`}</p></header>
    <section class="card scroll"><h2>Standings</h2><table class="standings"><thead><tr><th>#</th><th>Player</th><th>P</th><th>W</th><th>L</th><th>Diff</th></tr></thead>
      <tbody>${table.map((r, i) => `<tr class="${!left && !i ? 'champ' : ''}"><td>${i + 1}</td><th scope="row">${esc(r.name)}</th><td>${r.played}</td><td>${r.won}</td><td>${r.lost}</td><td>${r.diff > 0 ? '+' : ''}${r.diff}</td></tr>`).join('')}</tbody></table></section>
    <section class="block"><h2>Fixtures</h2><ol class="fixtures">${league.fixtures.map(([a, b, sa, sb], i) => `<li class="${sa == null ? '' : 'done'}">
      <span class="who"><b class="${sa > sb ? 'won' : ''}">${esc(league.players[a])}</b><i>v</i><b class="${sb > sa ? 'won' : ''}">${esc(league.players[b])}</b></span>
      ${sa == null ? `<form data-score="${i}" aria-label="Score for fixture ${i + 1}"><input type="number" name="a" min="0" max="99" required aria-label="${esc(league.players[a])} points"><input type="number" name="b" min="0" max="99" required aria-label="${esc(league.players[b])} points"><button class="btn small" type="submit">Record</button></form>
        <button type="button" class="btn small primary" data-play="${i}">Play</button>`
      : `<strong>${sa} - ${sb}</strong><button type="button" class="btn small" data-undo="${i}">Undo</button>`}</li>`).join('')}</ol></section>
    <div class="row"><button type="button" class="btn" data-csv>Download results</button><button type="button" class="btn danger" data-end>End this club night</button></div>`;
  const update = fixtures => { saveProfile({ league: { ...league, fixtures } }); club(root); };
  const set = (i, a, b) => update(league.fixtures.map((f, n) => n === i ? (a == null ? [f[0], f[1]] : [f[0], f[1], a, b]) : f));
  let armed = false;
  root.onclick = e => {
    const play = e.target.closest('[data-play]'), undo = e.target.closest('[data-undo]'), end = e.target.closest('[data-end]');
    if (play) startMatch(clubConfig(league, Number(play.dataset.play)));
    if (undo) set(Number(undo.dataset.undo));
    if (end) {
      if (!armed) { armed = true; end.textContent = 'Press again to end it'; return; }
      saveProfile({ league: null });
      club(root);
    }
    if (e.target.closest('[data-csv]')) {
      const cell = v => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
      const csv = ['player a,player b,score a,score b', ...league.fixtures.map(([a, b, sa, sb]) => [cell(league.players[a]), cell(league.players[b]), sa ?? '', sb ?? ''].join(','))].join('\n');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      link.download = 'pong-ultra-club-night.csv';
      link.click();
      URL.revokeObjectURL(link.href);
    }
  };
  root.onsubmit = e => {
    e.preventDefault();
    const a = Number(e.target.elements.a.value), b = Number(e.target.elements.b.value);
    const high = Math.max(a, b), lead = Math.abs(a - b);
    // A game ends when someone reaches the target two clear; past the target the lead is exactly two.
    if (high < league.target || lead < 2 || (high > league.target && lead !== 2)) return toast(`Not a finished game: first to ${league.target}, two points clear.`);
    set(Number(e.target.dataset.score), a, b);
  };
}

function setup(root) {
  root.innerHTML = `<header class="page-head"><h1>Club night</h1><p>A round robin for the people in the room. Everyone meets everyone once and the table sorts itself.</p></header>
    <form class="panel narrow" data-new>
      <label class="field">Players, one per line (3 to 8)<textarea name="players" rows="8" maxlength="200" placeholder="Player one&#10;Player two&#10;Player three" required></textarea></label>
      <label class="field">Games to<select name="target"><option value="5">5 points</option><option value="7">7 points</option><option value="11" selected>11 points</option></select></label>
      <p class="error" role="alert"></p>
      <button type="submit" class="btn primary wide">Draw the fixtures</button>
    </form>`;
  root.onclick = null;
  root.onsubmit = e => {
    e.preventDefault();
    const players = e.target.elements.players.value.split('\n').map(s => s.trim().replace(/\s+/g, ' ').slice(0, 18)).filter(Boolean);
    const problem = players.length < 3 || players.length > 8 ? 'Enter between 3 and 8 names, one per line.'
      : new Set(players.map(p => p.toLowerCase())).size !== players.length ? 'Each name can appear only once.' : '';
    if (problem) return void ($('.error', e.target).textContent = problem);
    saveProfile({ league: { players, target: Number(e.target.elements.target.value), fixtures: roundRobin(players.length) } });
    club(root);
  };
}
