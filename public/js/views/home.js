import { $, esc, plural, countUp, reveal } from '../ui.js';
import { state, api } from '../store.js';
import { BATS, TABLES, OPPONENTS, progress, dailyChallenge, won, streak } from '../shared/rules.js';
import { mount3d } from './lazy3d.js';

export function home(root) {
  const d = dailyChallenge();
  const mine = progress(state.matches);
  const solo = state.matches.filter(m => m.mode === '1p');
  const played = state.matches.length;
  root.innerHTML = `
  <div class="tour">
  <div class="stage3d" id="hero3d" role="img" aria-label="A rally on a match table in the Pong Ultra arena"></div>
  <div class="story">
    <section class="hero">
      <p class="kicker">Table tennis arena</p>
      <h1>One table.<br>One ball.<br><em>Keep your nerve.</em></h1>
      <p>Play the computer or the person beside you, drill your aim, run a club night and watch your best rallies again.</p>
      <div class="row"><a class="btn primary" href="#/play">Play now</a><a class="btn" href="#/training">Start training</a></div>
    </section>

    <section class="chapter reveal">
      <h2>Ways to play</h2>
      <ul class="modes">
        <li><a href="#/play?mode=1p"><b>Quick match</b><span>Four difficulties, first to 3, 5, 7 or 10.</span></a></li>
        <li><a href="#/play?mode=2p"><b>Two players</b><span>One keyboard, or one phone with a thumb each.</span></a></li>
        <li><a href="#/circuit"><b>The Circuit</b><span>A three round knockout against named rivals.</span></a></li>
        <li><a href="#/training"><b>Training drills</b><span>Twenty balls, a target zone and a best score.</span></a></li>
        <li><a href="#/club"><b>Club night</b><span>A round robin for three to eight players.</span></a></li>
        <li><a href="#/play?mode=practice"><b>Practice wall</b><span>Three lives. Build the longest rally you can.</span></a></li>
      </ul>
    </section>

    <section class="chapter reveal">
      <h2>Today: ${esc(d.name)}</h2>
      <p>${esc(d.text)} First to ${d.target} on ${d.difficulty}. The same rules for everyone until midnight UTC.</p>
      <a class="btn" href="#/daily">See today's challenge</a>
    </section>

    <section class="chapter reveal">
      <h2>Your game, kept</h2>
      ${played ? `<dl class="figures">
          <div><dt>Level</dt><dd data-count="${mine.level.n}">0</dd></div>
          <div><dt>Matches</dt><dd data-count="${played}">0</dd></div>
          <div><dt>Wins</dt><dd data-count="${solo.filter(won).length}">0</dd></div>
          <div><dt>Day streak</dt><dd data-count="${streak(state.matches)}">0</dd></div>
        </dl><a class="btn" href="#/career">Open your career</a>`
    : `<p>Every match records its points and rallies. Earn experience, medals and new bats${state.user ? '' : ', with or without an account'}.</p><a class="btn" href="#/play">Play your first match</a>`}
    </section>
  </div>
  </div>

  <div class="below">
    <section class="reveal">
      <h2>Waiting on the Circuit</h2>
      <ol class="roster">${OPPONENTS.map(o => `<li><b>${o.name}</b><span>${o.style}</span><meter min="4" max="11" value="${o.speed}" aria-label="Speed ${o.speed} of 11"></meter></li>`).join('')}</ol>
    </section>
    <section class="reveal" id="top">
      <h2>Leaderboard</h2>
      <div data-board><p class="muted">Loading</p></div>
      <a class="more" href="#/leaderboard">Full leaderboard</a>
    </section>
    <footer><p>Pong Ultra. ${plural(mine.achievements.length, 'medal')} to collect, ${BATS.length} bats, ${Object.keys(TABLES).length} tables.</p>
      <p><a href="#/account">${state.user ? 'Account' : 'Sign in or create an account'}</a></p></footer>
  </div>`;

  countUp(root);
  reveal(root);
  api('GET', 'leaderboard').then(out => {
    const host = $('[data-board]', root);
    if (!host) return;
    host.innerHTML = out.rows.length
      ? `<ol class="board">${out.rows.slice(0, 5).map(r => `<li class="${r.you ? 'you' : ''}"><i>${r.rank}</i><b>${esc(r.name)}</b><span>${r.detail}</span><strong>${r.value}</strong></li>`).join('')}</ol>`
      : '<p>Nobody is on the board yet. Sign in, beat the computer, and the first place is yours.</p>';
  }, () => { const host = $('[data-board]', root); if (host) host.innerHTML = '<p class="muted">The leaderboard is unavailable right now.</p>'; });

  let scene, gone = false;
  const story = $('.story', root);
  const scroll = () => {
    const main = document.scrollingElement;
    return Math.min(1, Math.max(0, main.scrollTop / Math.max(1, story.offsetHeight - innerHeight)));
  };
  mount3d($('#hero3d', root), 'heroScene', scroll, TABLES[state.profile.prefs.theme] || TABLES.neon, BATS.find(b => b.id === state.profile.bat) || BATS[0])
    .then(s => { if (gone) s?.dispose(); else scene = s; });
  return () => { gone = true; scene?.dispose(); };
}
