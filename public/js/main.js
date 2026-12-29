// Router, navigation, notifications and the command palette.
import { $, $$, esc, when } from './ui.js';
import { state, load, subscribe, readNotes, saveProfile } from './store.js';
import { home } from './views/home.js';
import { setupView, startMatch, dailyConfig } from './views/play.js';
import { career, history, trophies } from './views/career.js';
import { leaderboard, daily, circuit } from './views/compete.js';
import { locker, account } from './views/account.js';
import { training, drillConfig } from './views/training.js';
import { club } from './views/club.js';
import { replayStudio } from './views/replays.js';
import { player } from './views/player.js';

const ROUTES = {
  '': ['Pong Ultra', home], play: ['Play', setupView], training: ['Training', training], club: ['Club night', club], replays: ['Replays', replayStudio], player: ['Players', player], circuit: ['Circuit', circuit], daily: ['Daily challenge', daily],
  leaderboard: ['Leaderboard', leaderboard], career: ['Career', career], history: ['History', history],
  trophies: ['Medals', trophies], locker: ['Locker', locker], account: ['Account', account],
};

let dispose = null;
function render(keepScroll) {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [name, id] = path.split('/');
  const [title, view] = ROUTES[name] || ['Not found', null];
  if (typeof dispose === 'function') dispose();
  dispose = null;
  const root = document.createElement('div');
  root.className = `view view-${view ? name || 'home' : 'missing'}`;
  $('#main').replaceChildren(root);
  document.body.dataset.route = view ? name || 'home' : 'missing';
  document.title = name ? `${title} - Pong Ultra` : 'Pong Ultra - table tennis arena';
  if (view) dispose = view(root, new URLSearchParams(query), id);
  else root.innerHTML = '<div class="empty"><h1>That page is out of bounds</h1><a class="btn primary" href="#/">Back to the table</a></div>';
  $$('header.top nav a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === `#/${name}`));
  $('#menu').setAttribute('aria-expanded', 'false');
  if (keepScroll !== true) window.scrollTo(0, 0);
}

function chrome() {
  const unread = state.notes.filter(n => !n.read).length;
  $('#bell b').textContent = unread || '';
  $('#bell').setAttribute('aria-label', `Notifications, ${unread} unread`);
  $('#who').textContent = state.user ? state.user.name : 'Sign in';
  if (!$('#notes').hidden) paintNotes();
}

function paintNotes() {
  $('#notes').innerHTML = `<div class="notes-head"><h2>Notifications</h2>${state.notes.length ? '<button type="button" data-clear>Clear</button>' : ''}</div>
    ${state.notes.length ? `<ul>${state.notes.map(n => `<li class="${n.read ? '' : 'new'}"><a href="${esc(n.link)}"><b>${esc(n.title)}</b><span>${esc(n.text)}</span><small>${when(n.at)}</small></a></li>`).join('')}</ul>` : '<p class="muted">Medals and level ups will show here.</p>'}`;
}

// Command palette
const commands = () => [
  ['Play a quick match', '#/play'], ['Two player match', '#/play?mode=2p'], ['Practice wall', '#/play?mode=practice'], ['The Circuit', '#/circuit'],
  ['Training drills', '#/training'], ['Corners drill', () => startMatch(drillConfig('corners'))], ['Club night league', '#/club'], ['Replay studio', '#/replays'], ['Find a player', '#/player'],
  ['Daily challenge', '#/daily'], ['Start today\'s challenge', () => startMatch(dailyConfig())], ['Leaderboard', '#/leaderboard'], ['Career and statistics', '#/career'],
  ['Match history', '#/history'], ['Medal cabinet', '#/trophies'], ['Locker: bats and tables', '#/locker'], [state.user ? 'Account settings' : 'Sign in or create an account', '#/account'],
  [state.profile.prefs.sound ? 'Turn sound off' : 'Turn sound on', () => saveProfile({ prefs: { sound: !state.profile.prefs.sound } })],
];

const palette = $('#palette');
let found = [], cursor = 0;
function paintPalette() {
  const q = $('input', palette).value.trim().toLowerCase();
  found = commands().filter(([label]) => q.split(/\s+/).every(w => label.toLowerCase().includes(w)));
  cursor = Math.min(cursor, Math.max(0, found.length - 1));
  $('ul', palette).innerHTML = found.map(([label], i) => `<li role="option" data-i="${i}" aria-selected="${i === cursor}">${esc(label)}</li>`).join('') || '<li class="none">Nothing matches.</li>';
}
function openPalette() {
  if (document.body.classList.contains('playing') || palette.open) return;
  $('input', palette).value = '';
  cursor = 0;
  paintPalette();
  palette.showModal();
}
function run(i) {
  const item = found[i];
  if (!item) return;
  palette.close();
  if (typeof item[1] === 'string') location.hash = item[1];
  else item[1]();
}
$('input', palette).addEventListener('input', () => { cursor = 0; paintPalette(); });
palette.addEventListener('click', e => { const li = e.target.closest('[data-i]'); if (li) run(Number(li.dataset.i)); else if (e.target === palette) palette.close(); });
palette.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); cursor = (cursor + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % (found.length || 1); paintPalette(); $(`[data-i="${cursor}"]`, palette)?.scrollIntoView({ block: 'nearest' }); }
  if (e.key === 'Enter') { e.preventDefault(); run(cursor); }
});

addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  if (e.key === 'Escape') { $('#notes').hidden = true; $('#menu').setAttribute('aria-expanded', 'false'); }
});
$('#search').onclick = openPalette;
$('#menu').onclick = () => $('#menu').setAttribute('aria-expanded', String($('#menu').getAttribute('aria-expanded') !== 'true'));
$('#bell').onclick = () => {
  const panel = $('#notes');
  panel.hidden = !panel.hidden;
  if (!panel.hidden) { paintNotes(); readNotes(false); }
};
$('#notes').onclick = e => {
  e.stopPropagation();
  if (e.target.closest('[data-clear]')) readNotes(true);
  else if (e.target.closest('a')) $('#notes').hidden = true;
};
document.addEventListener('click', e => { if (!e.target.closest('#bell, #notes')) $('#notes').hidden = true; });

let ready = state.server;
subscribe(() => {
  chrome();
  // Redraw once the account has loaded, unless someone is in the middle of a match or a form.
  if (ready === 'checking' && state.server !== 'checking') {
    ready = state.server;
    const stale = state.user || document.body.dataset.route === 'account';
    if (stale && !document.body.classList.contains('playing') && !document.activeElement?.closest('form')) render(true);
  }
});
addEventListener('hashchange', () => render());
addEventListener('pong:refresh', () => { chrome(); render(); });
render();
chrome();
load();
