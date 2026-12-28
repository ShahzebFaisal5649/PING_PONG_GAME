// Small DOM helpers, number and chart motion, and toasts.
import { reducedMotion } from './motion.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const clock = secs => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
export const when = at => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function toast(text) {
  const el = document.createElement('p');
  el.textContent = text;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 3600);
}

// Counts up elements marked data-count.
export function countUp(root) {
  for (const el of $$('[data-count]', root)) {
    const to = Number(el.dataset.count), suffix = el.dataset.suffix || '';
    if (reducedMotion() || !to) { el.textContent = to + suffix; continue; }
    const t0 = performance.now();
    const tick = now => {
      const k = Math.min(1, (now - t0) / 900);
      el.textContent = Math.round(to * (1 - (1 - k) ** 3)) + suffix;
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

// Sections slide in as they are scrolled to.
export function reveal(root) {
  const items = $$('.reveal', root);
  if (reducedMotion()) return items.forEach(el => el.classList.add('in'));
  const io = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { threshold: 0.12 });
  items.forEach(el => io.observe(el));
}

// Rally length per point, above the line for points won and below for points lost.
export function momentum(match) {
  if (!match.points?.length) return '<p class="muted">Point by point detail was not recorded for this match.</p>';
  const max = Math.max(4, ...match.points.map(p => p.r));
  let l = 0, r = 0;
  const bars = match.points.map((p, i) => {
    p.w === 'left' ? l++ : r++;
    return `<span class="${p.w === 'left' ? 'up' : 'down'}" style="--h:${Math.max(6, (p.r / max) * 100)}%;--i:${i}" title="Point ${i + 1}: ${p.w === 'left' ? 'won' : 'lost'} after ${plural(p.r, 'hit')}, ${l}-${r}"><i></i></span>`;
  }).join('');
  return `<figure class="momentum"><div role="img" aria-label="Rally length for each of ${match.points.length} points, won above the line, lost below">${bars}</div>
    <figcaption>Each bar is one point; its height is the rally length. Above the line: points won. Below: points lost.</figcaption></figure>`;
}
