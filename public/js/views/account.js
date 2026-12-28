// Locker (bats, table, preferences) and account.
import { $, $$, esc, when, plural, toast } from '../ui.js';
import { state, saveProfile, api, signIn, signOut, forget, localCount, importLocal } from '../store.js';
import { BATS, TABLES, progress } from '../shared/rules.js';
import { mount3d } from './lazy3d.js';

export function locker(root) {
  const lv = progress(state.matches).level.n;
  const prefs = state.profile.prefs;
  const bat = () => BATS.find(b => b.id === state.profile.bat) || BATS[0];
  root.innerHTML = `<header class="page-head"><h1>Locker</h1><p>You are level ${lv}. Your bat colours your paddle on the table.</p></header>
    <div class="locker">
      <div class="scene stand" data-stand aria-label="Your bat. Drag to turn it."></div>
      <div>
        <ul class="bats">${BATS.map(b => `<li><button type="button" data-bat="${b.id}" aria-pressed="${b.id === bat().id}" ${lv < b.level ? 'disabled' : ''}>
          <i style="background:${b.rubber};border-color:${b.wood}"></i><b>${b.name}</b><span>${lv < b.level ? `Unlocks at level ${b.level}` : b.note}</span></button></li>`).join('')}</ul>
      </div>
    </div>
    <section class="block settings"><h2>Preferences</h2>
      <fieldset class="seg" data-pref="theme"><legend>Table</legend>${Object.entries(TABLES).map(([k, t]) => `<button type="button" data-value="${k}" aria-pressed="${prefs.theme === k}"><i style="background:${t.table}"></i>${t.label}</button>`).join('')}</fieldset>
      <fieldset class="seg" data-pref="view"><legend>Camera</legend>${[['angled', 'Broadcast'], ['behind', 'Behind you'], ['top', 'Overhead']].map(([k, t]) => `<button type="button" data-value="${k}" aria-pressed="${prefs.view === k}">${t}</button>`).join('')}</fieldset>
      <label class="check"><input type="checkbox" data-sound ${prefs.sound ? 'checked' : ''}> Sound</label>
    </section>`;
  let scene, gone = false;
  root.onclick = e => {
    const b = e.target.closest('[data-bat]');
    if (b) {
      saveProfile({ bat: b.dataset.bat });
      $$('[data-bat]', root).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      scene?.setSkin(bat());
    }
    const p = e.target.closest('[data-pref] button');
    if (p) {
      saveProfile({ prefs: { [p.parentElement.dataset.pref]: p.dataset.value } });
      $$('button', p.parentElement).forEach(x => x.setAttribute('aria-pressed', String(x === p)));
    }
  };
  root.onchange = e => e.target.matches('[data-sound]') && saveProfile({ prefs: { sound: e.target.checked } });
  mount3d($('[data-stand]', root), 'batStand', bat(), TABLES[prefs.theme] || TABLES.neon).then(s => { if (gone) s?.dispose(); else scene = s; });
  return () => { gone = true; scene?.dispose(); };
}

const field = (label, name, type, auto, extra = '') => `<label class="field">${label}<input name="${name}" type="${type}" autocomplete="${auto}" required ${extra}></label>`;

async function submit(form, run) {
  const button = $('button[type="submit"]', form), error = $('.error', form);
  button.disabled = true;
  error.textContent = '';
  try { await run(new FormData(form)); }
  catch (e) { error.textContent = e.message; }
  finally { button.disabled = false; }
}

export function account(root, params) {
  if (state.server === 'checking') return void (root.innerHTML = '<div class="skeleton"><i></i><i></i><i></i></div>');
  if (state.server === 'unavailable') return void (root.innerHTML = `<header class="page-head"><h1>Account</h1></header>
    <div class="empty"><h2>Accounts are unavailable right now</h2><p>You can play everything as usual. Your matches, medals and locker are saved on this device.</p><a class="btn primary" href="#/play">Play</a></div>`);

  if (!state.user) {
    const create = params.get('mode') !== 'signin';
    root.innerHTML = `<header class="page-head"><h1>${create ? 'Create your account' : 'Sign in'}</h1><p>Keep your career on every device and put your name on the leaderboards.</p></header>
      <div class="seg" role="group" aria-label="Account"><a href="#/account" aria-current="${create}">New player</a><a href="#/account?mode=signin" aria-current="${!create}">I have an account</a></div>
      <form class="panel narrow">
        ${field('Player name (shown on the leaderboards)', 'name', 'text', 'username', 'minlength="2" maxlength="20"')}
        ${field('Password', 'password', 'password', create ? 'new-password' : 'current-password', create ? 'minlength="8" maxlength="128"' : '')}
        ${create ? '<p class="muted">No email is asked for, so a forgotten password cannot be reset. Keep it somewhere safe.</p>' : ''}
        <p class="error" role="alert"></p>
        <button type="submit" class="btn primary wide">${create ? 'Create account' : 'Sign in'}</button>
      </form>`;
    $('form', root).onsubmit = e => {
      e.preventDefault();
      submit(e.target, async data => {
        await signIn(create ? 'signup' : 'signin', data.get('name'), data.get('password'));
        toast(`Signed in as ${state.user.name}.`);
        dispatchEvent(new Event('pong:refresh'));
      });
    };
    return;
  }

  root.innerHTML = `<header class="page-head"><h1>${esc(state.user.name)}</h1><p>Member since ${when(state.user.since)}. ${plural(state.matches.length, 'match', 'matches')} saved.</p></header>
    ${localCount() ? `<section class="block notice"><h2>Matches on this device</h2><p>${plural(localCount(), 'match', 'matches')} played while signed out. Add them to your record; they do not count on the leaderboards.</p><button type="button" class="btn primary" data-import>Add to my account</button></section>` : ''}
    <div class="cols">
      <form class="panel" data-password><h2>Change password</h2>
        ${field('Current password', 'current', 'password', 'current-password')}
        ${field('New password', 'next', 'password', 'new-password', 'minlength="8" maxlength="128"')}
        <p class="error" role="alert"></p><button type="submit" class="btn">Change password</button></form>
      <form class="panel" data-delete><h2>Delete account</h2>
        <p class="muted">Removes your name, matches and leaderboard places for good.</p>
        ${field('Password', 'password', 'password', 'current-password')}
        <p class="error" role="alert"></p><button type="submit" class="btn danger">Delete my account</button></form>
    </div>
    <button type="button" class="btn" data-signout>Sign out</button>`;
  root.onclick = async e => {
    try {
      if (e.target.closest('[data-signout]')) { await signOut(); toast('Signed out.'); dispatchEvent(new Event('pong:refresh')); }
      const add = e.target.closest('[data-import]');
      if (add) { add.disabled = true; toast(`Added ${plural(await importLocal(), 'match', 'matches')}.`); dispatchEvent(new Event('pong:refresh')); }
    } catch (err) { toast(err.message); }
  };
  $('[data-password]', root).onsubmit = e => {
    e.preventDefault();
    submit(e.target, async data => { await api('POST', 'password', { current: data.get('current'), next: data.get('next') }); e.target.reset(); toast('Password changed. Other devices are signed out.'); });
  };
  $('[data-delete]', root).onsubmit = e => {
    e.preventDefault();
    submit(e.target, async data => { await api('POST', 'delete-account', { password: data.get('password') }); forget(); toast('Account deleted.'); dispatchEvent(new Event('pong:refresh')); });
  };
}
