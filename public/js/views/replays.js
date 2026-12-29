// Replay studio: watch a saved rally again from any camera, slow it down, export it as video.
import { $, $$, esc, when, plural, toast } from '../ui.js';
import { state } from '../store.js';
import { TABLES, BATS } from '../shared/rules.js';
import { replays, removeReplay, stateAt, REPLAY_FPS } from '../game/replay.js';
import { createFlat } from '../game/flat.js';
import { hasWebGL } from './lazy3d.js';

export function replayStudio(root, params, id) {
  const list = replays();
  if (!list.length) return void (root.innerHTML = `<header class="page-head"><h1>Replays</h1></header>
    <div class="empty"><h2>No rallies saved yet</h2><p>After each match the longest rally is kept here, so you can watch it again. The last 12 are saved on this device.</p><a class="btn primary" href="#/play">Play a match</a></div>`);
  const r = list.find(x => x.id === id) || list[0];
  root.innerHTML = `<header class="page-head"><h1>Replays</h1><p>The longest rally from ${list.length === 1 ? 'your last match' : `each of your last ${list.length} matches`}, saved on this device.</p></header>
    <div class="studio">
      <div class="studio-main">
        <div class="screen" data-screen></div>
        <div class="transport">
          <button type="button" class="btn primary small" data-toggle>Pause</button>
          <input type="range" min="0" max="${r.frames.length - 1}" value="0" aria-label="Position in the rally">
          <output data-time></output>
        </div>
        <div class="row">
          <div class="seg" role="group" aria-label="Speed">${[0.25, 0.5, 1].map(v => `<button type="button" data-speed="${v}" aria-pressed="${v === 1}">${v}x</button>`).join('')}</div>
          <div class="seg" role="group" aria-label="Camera">${[['angled', 'Broadcast'], ['side', 'Courtside'], ['behind', 'Behind'], ['top', 'Overhead']].map(([v, t]) => `<button type="button" data-cam="${v}" aria-pressed="${v === 'angled'}">${t}</button>`).join('')}</div>
          <button type="button" class="btn small" data-export>Save video</button>
          <button type="button" class="btn small danger" data-remove>Remove</button>
        </div>
      </div>
      <ul class="reel">${list.map(x => `<li><a href="#/replays/${esc(x.id)}" aria-current="${x.id === r.id}"><b>${plural(x.rally, 'hit')}</b><span>${esc(x.title)}</span><small>${when(x.at)}</small></a></li>`).join('')}</ul>
    </div>`;

  const host = $('[data-screen]', root), slider = $('input[type=range]', root);
  let view, raf = 0, gone = false, pos = 0, speed = 1, playing = true, last = performance.now(), rec = null;
  const clockText = f => `${(f / REPLAY_FPS).toFixed(1)}s`;
  const show = now => {
    const i = Math.min(r.frames.length - 1, Math.floor(pos));
    view.render(stateAt(r.frames, i), now);
    slider.value = i;
    $('[data-time]', root).textContent = `${clockText(i)} / ${clockText(r.frames.length - 1)}`;
  };
  const frame = now => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (document.hidden) return;
    if (playing) {
      pos += dt * REPLAY_FPS * speed;
      if (pos >= r.frames.length - 1) {
        pos = r.frames.length - 1;
        if (rec) rec.stop();
        else if (pos >= r.frames.length - 1) { show(now); playing = false; $('[data-toggle]', root).textContent = 'Play again'; return; }
      }
    }
    view.setOrbit(Math.sin(now / 2600) * 5);
    show(now);
  };

  (async () => {
    if (hasWebGL()) {
      try { const { createCourt } = await import('../three/court.js'); if (gone) return; view = createCourt(host); } catch (e) { console.warn('3D table unavailable:', e.message); }
    }
    if (gone) return;
    view ??= createFlat(host);
    view.setTheme(TABLES[state.profile.prefs.theme] || TABLES.neon, BATS.find(b => b.id === state.profile.bat) || BATS[0]);
    raf = requestAnimationFrame(frame);
  })();

  slider.oninput = () => { pos = Number(slider.value); playing = false; $('[data-toggle]', root).textContent = 'Play'; };
  root.onclick = e => {
    const b = e.target.closest('button');
    if (!b || !view) return;
    const press = () => $$('button', b.parentElement).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    if (b.dataset.speed) { speed = Number(b.dataset.speed); press(); }
    if (b.dataset.cam) { view.setView(b.dataset.cam); press(); }
    if ('toggle' in b.dataset) {
      if (!playing && pos >= r.frames.length - 1) pos = 0;
      playing = !playing;
      b.textContent = playing ? 'Pause' : 'Play';
    }
    if ('remove' in b.dataset) { removeReplay(r.id); if (location.hash === '#/replays') dispatchEvent(new Event('pong:refresh')); else location.hash = '#/replays'; }
    if ('export' in b.dataset) exportVideo(b);
  };

  // Records the canvas while the rally plays through once.
  function exportVideo(button) {
    if (rec || !view.canvas.captureStream || !window.MediaRecorder) return toast(rec ? 'Already recording.' : 'This browser cannot record video.');
    const type = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t));
    if (!type) return toast('This browser cannot record video.');
    const chunks = [];
    rec = new MediaRecorder(view.canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 6e6 });
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      rec = null;
      if (gone) return;
      button.textContent = 'Save video';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(chunks, { type }));
      a.download = `pong-ultra-rally.${type.includes('mp4') ? 'mp4' : 'webm'}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast('Video saved.');
    };
    pos = 0; playing = true; button.textContent = 'Recording';
    $('[data-toggle]', root).textContent = 'Pause';
    rec.start();
  }

  return () => { gone = true; cancelAnimationFrame(raf); if (rec) rec.stop(); view?.dispose(); };
}
