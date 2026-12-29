// 2D table for devices without WebGL.
import { COURT } from '../shared/rules.js';
const { w: W, h: H } = COURT;

export function createFlat(host) {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H; canvas.className = 'flat';
  canvas.setAttribute('aria-label', 'Table with two paddles and a ball');
  host.prepend(canvas);
  const g = canvas.getContext('2d');
  let theme, skin;
  return {
    canvas,
    setTheme(t, s) { theme = t; skin = s; },
    setView() {}, setOrbit() {}, startIntro() {}, isPortrait: () => false, dispose: () => canvas.remove(),
    courtY(x, y) {
      const r = canvas.getBoundingClientRect(), scale = Math.min(r.width / W, r.height / H);
      return (y - (r.height - H * scale) / 2) / scale;
    },
    render(s) {
      g.fillStyle = theme.table; g.fillRect(0, 0, W, H);
      g.fillStyle = theme.line;
      g.fillRect(0, H / 2 - 1, W, 2);
      for (let y = 8; y < H; y += 34) g.fillRect(W / 2 - 2, y, 4, 18);
      if (s.target) { g.fillStyle = '#e0218a'; g.fillRect(W - 40, s.target.y - s.target.h / 2, 40, s.target.h); }
      g.fillStyle = skin.rubber; g.fillRect(s.left.x, s.left.y, s.left.w, s.left.h);
      g.fillStyle = theme.p1; g.fillRect(s.right.x, s.right.y, s.right.w, s.right.h);
      const dot = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
      for (const b of s.balls) dot(b.x + 8, b.y + 8, 8, theme.ball);
      for (const p of s.particles) dot(p.x, p.y, 4 * p.life, '#e0218a');
      if (s.powerup) dot(s.powerup.x, s.powerup.y, 18, s.powerup.def.color);
    },
  };
}
