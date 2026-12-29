// A player's public card: ranked results only, side by side with yours when signed in.
import { $, esc, when, plural } from '../ui.js';
import { state, api } from '../store.js';
import { DIFFICULTY } from '../shared/rules.js';

const card = (p, you) => `<article class="card player">
  <h2>${esc(p.name)}${you ? ' <small>you</small>' : ''}</h2>
  <p class="muted">Member since ${when(p.since)}${p.rank ? `, number ${p.rank} by experience` : ''}</p>
  <dl class="figures"><div><dt>Ranked</dt><dd>${p.played}</dd></div><div><dt>Won</dt><dd>${p.wins}</dd></div><div><dt>Best rally</dt><dd>${p.rally}</dd></div><div><dt>Experience</dt><dd>${p.points}</dd></div></dl>
  <ul class="rates">${Object.entries(DIFFICULTY).map(([k, d]) => { const [w, n] = p.byDifficulty[k] || [0, 0]; return `<li><span>${d.label}</span><div class="meter"><i style="--to:${n ? Math.round(w / n * 100) : 0}%"></i></div><b>${n ? `${w} of ${n}` : 'None'}</b></li>`; }).join('')}</ul>
  ${p.recent.length ? `<h3>Recent ranked matches</h3><ul class="recent">${p.recent.map(m => `<li><span>${when(m.at)}</span><span>${DIFFICULTY[m.difficulty]?.label || ''}</span><strong>${m.left}-${m.right}</strong></li>`).join('')}</ul>` : ''}
</article>`;

export function player(root, params, id) {
  let name = '';
  try { name = decodeURIComponent(id || ''); } catch { /* a malformed link shows the search box */ }
  root.innerHTML = `<header class="page-head"><a class="back" href="#/leaderboard">Leaderboard</a><h1>Players</h1><p>Look up anyone by player name. Cards count ranked matches only.</p></header>
    <form class="find"><label class="field">Player name<input name="name" maxlength="20" required value="${esc(name)}"></label><button class="btn primary" type="submit">Look up</button></form>
    <div data-cards class="cols"></div>`;
  $('form', root).onsubmit = e => {
    e.preventDefault();
    const to = `#/player/${encodeURIComponent(e.target.elements.name.value.trim())}`;
    if (location.hash === to) dispatchEvent(new Event('pong:refresh')); else location.hash = to;
  };
  if (!name) return;
  const host = $('[data-cards]', root);
  host.innerHTML = '<div class="skeleton"><i></i><i></i><i></i></div>';
  const get = n => api('GET', `player?${new URLSearchParams({ name: n })}`);
  get(name).then(async p => {
    const mine = state.user && state.user.name.toLowerCase() !== p.name.toLowerCase() ? await get(state.user.name).catch(() => null) : null;
    host.innerHTML = card(p, state.user?.name === p.name) + (mine ? card(mine, true) : '');
  }).catch(e => {
    host.innerHTML = `<p class="empty">${esc(e.code === 'no_database' ? 'Player cards are unavailable right now.' : e.message)}</p>`;
  });
}
