// Training drills: choose one, play it on the table, keep your best.
import { $, $$, esc, toast } from '../ui.js';
import { state, saveProfile } from '../store.js';
import { DRILLS, DRILL_BALLS } from '../game/drill.js';
import { startMatch } from './play.js';

export const drillConfig = kind => ({ context: 'drill', mode: 'drill', kind, rival: DRILLS[kind].label, target: 0, options: {} });

export function training(root) {
  const best = state.profile.drills || {};
  root.innerHTML = `<header class="page-head"><h1>Training</h1><p>${DRILL_BALLS} balls per drill. Where the ball meets your bat sets the angle: centre sends it straight, the edges send it wide. 10 points in the zone, 15 dead centre.</p></header>
    <ul class="drills">${Object.entries(DRILLS).map(([k, d], i) => `<li class="card">
      <span class="num">0${i + 1}</span><h2>${d.label}</h2><p>${d.text}</p>
      <dl class="figures"><div><dt>Best score</dt><dd>${best[k]?.score ?? '-'}</dd></div><div><dt>In the zone</dt><dd>${best[k] ? `${best[k].hit}/${DRILL_BALLS}` : '-'}</dd></div></dl>
      <button type="button" class="btn primary" data-drill="${k}">Start ${esc(d.label.toLowerCase())}</button></li>`).join('')}</ul>
    ${Object.keys(best).length ? '<button type="button" class="btn" data-reset>Clear my best scores</button>' : ''}`;
  root.onclick = e => {
    const b = e.target.closest('[data-drill]');
    if (b) startMatch(drillConfig(b.dataset.drill));
    if (e.target.closest('[data-reset]')) { saveProfile({ drills: {} }); toast('Best scores cleared.'); training(root); }
  };
}
