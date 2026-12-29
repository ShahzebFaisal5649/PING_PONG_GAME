// The playing view. The simulation works in a 900 x 540 court; 100 units are one scene unit.
import { THREE, stage, arena, table, bat, ball, blob, mat, mesh, reducedMotion, MAGENTA } from './kit.js';
import { COURT } from '../shared/rules.js';

const sx = x => (x - COURT.w / 2) / 100;
const sz = y => (y - COURT.h / 2) / 100;
// The height is for the eye only: the ball clears the net and bounces once on each half.
const hop = x => 0.1 + Math.abs(Math.sin(THREE.MathUtils.clamp((x - 44) / (COURT.w - 88), 0, 1) * Math.PI * 2)) * 0.34
  + Math.max(0, 1 - Math.abs(x - COURT.w / 2) / 90) * 0.56;

export function createCourt(host) {
  const st = stage(host, { fov: 36, alpha: false });
  const { scene, camera } = st;
  arena(st);
  st.canvas.setAttribute('aria-label', 'Table tennis table with two bats and a ball');

  const theme = { table: '#141519', line: '#f7f7f7', p2: '#19191c', ball: '#ffffff' };
  const top = table(theme, { net: true });
  scene.add(top.group);

  const paddles = [{ rubber: MAGENTA, wood: '#d3ad78' }, { rubber: theme.p2, wood: '#b98a55' }].map((skin, i) => {
    const g = new THREE.Group(), tilt = new THREE.Group(), turn = new THREE.Group();
    const b = bat(skin);
    b.group.position.y = -0.35;
    tilt.add(b.group);
    tilt.rotation.z = i ? -0.95 : 0.95;
    turn.add(tilt);
    turn.rotation.y = i ? -Math.PI / 2 : Math.PI / 2;
    g.add(turn);
    scene.add(g);
    return { g, b };
  });

  const pool = (n, make) => Array.from({ length: n }, () => { const m = make(); m.visible = false; scene.add(m); return m; });
  const balls = pool(4, () => ball(theme.ball, 0.095));
  const shadows = pool(4, () => blob(0.34, 0.55));
  const trailMat = new THREE.MeshBasicMaterial({ color: MAGENTA, transparent: true, opacity: 0.4 });
  const sphere = new THREE.SphereGeometry(1, 10, 8);
  const trail = pool(24, () => new THREE.Mesh(sphere, trailMat));
  const bitGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
  const bitMat = mat(MAGENTA);
  const bits = pool(48, () => new THREE.Mesh(bitGeo, bitMat));
  const orbMat = mat('#ffffff', { emissive: '#222222' });
  const orb = new THREE.Group();
  orb.add(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 14, 40), orbMat), new THREE.Mesh(new THREE.OctahedronGeometry(0.11), orbMat));
  orb.visible = false;
  scene.add(orb);

  // Drill target: a taped zone at the far end.
  const zone = new THREE.Group();
  const tape = mat(MAGENTA, { roughness: 0.6 });
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: MAGENTA, transparent: true, opacity: 0.35, depthWrite: false }));
  fill.rotation.x = -Math.PI / 2; fill.position.y = 0.012;
  const bars = [0, 1, 2, 3].map(() => mesh(new THREE.BoxGeometry(1, 0.02, 1), tape, zone, 0, 0.012, 0));
  zone.add(fill);
  zone.visible = false;
  scene.add(zone);

  let mode = 'angled', portrait = false, intro = 1, sway = 0, orbit = 0;
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), at = new THREE.Vector3();

  function place() {
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.up.set(0, 1, 0);
    const ease = reducedMotion() ? 0 : intro * intro;
    let dist;
    if (portrait) {
      // On a tall screen the table is turned so the first player is at the bottom.
      dist = Math.max(3.5 / (half * camera.aspect), 5.6 / half);
      if (mode === 'top') { camera.up.set(1, 0, 0); camera.position.set(-0.001, dist, 0); }
      else camera.position.set(-dist * (mode === 'behind' ? 0.72 : 0.52), dist * (mode === 'behind' ? 0.66 : 0.84), 0);
      camera.lookAt(0, -0.3, 0);
    } else {
      dist = Math.max(5.5 / (half * camera.aspect), 3.9 / half);
      if (mode === 'top') { camera.up.set(0, 0, -1); camera.position.set(0, dist, 0.001); camera.lookAt(0, 0, 0); return; }
      if (mode === 'behind') { camera.position.set(-dist * 0.93 - ease * 2, dist * 0.52 + ease * 2, sway); camera.lookAt(0.4, -0.4, sway * 0.4); return; }
      if (mode === 'side') { camera.position.set(orbit, dist * 0.34, dist * 0.94); camera.lookAt(0, -0.2, 0); return; }
      camera.position.set(ease * 7 + sway, dist * 0.74 + ease * 3, dist * 0.68 + ease * 3);
      camera.lookAt(sway * 0.3, -0.35, 0.1);
    }
  }

  st.start(null, (w, h) => { portrait = w / h < 0.95; place(); }, { manual: true });

  return {
    canvas: st.canvas,
    setView(v) { mode = v; place(); st.draw(); },
    setTheme(t, skin) {
      top.setTheme(t);
      paddles[0].b.setSkin(skin);
      paddles[1].b.setSkin({ rubber: t.p2, wood: '#b98a55' });
      for (const m of balls) m.material.color.set(t.ball);
      st.draw();
    },
    startIntro() { intro = 1; },
    isPortrait: () => portrait,
    // Cast a ray from the pointer onto the playing surface.
    courtY(x, y) {
      const r = st.canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1), camera);
      return ray.ray.intersectPlane(plane, at) ? at.z * 100 + COURT.h / 2 : null;
    },
    render(s, time) {
      [s.left, s.right].forEach((p, i) => {
        const { g } = paddles[i];
        g.visible = p.h > 0;
        const size = p.h / 200;
        g.scale.setScalar(Math.max(size, 0.001));
        // The blade stays where the simulation says it can hit; the handle trails to one side.
        g.position.set(sx(p.x + p.w / 2), 0.68 * Math.min(1.3, size / 0.55), sz(p.y + p.h / 2));
      });
      balls.forEach((m, i) => {
        const b = s.balls[i];
        m.visible = shadows[i].visible = !!b;
        if (!b) return;
        const h = hop(b.x + 8);
        m.position.set(sx(b.x + 8), h, sz(b.y + 8));
        const off = Math.abs(m.position.x) > 4.6;
        shadows[i].visible = !off;
        shadows[i].position.set(m.position.x, 0.014, m.position.z);
        shadows[i].material.opacity = 0.65 - h * 0.45;
      });
      const tail = s.balls[0]?.trail || [];
      trail.forEach((m, i) => {
        const t = tail[tail.length - 1 - i];
        m.visible = !!t && i < 10 && i > 0;
        if (!m.visible) return;
        m.position.set(sx(t.x + 8), hop(t.x + 8), sz(t.y + 8));
        m.scale.setScalar(0.06 * (1 - i / 11));
      });
      bits.forEach((m, i) => {
        const p = s.particles[i];
        m.visible = !!p;
        if (p) { m.position.set(sx(p.x), 0.1 + p.life * 0.9, sz(p.y)); m.rotation.set(p.life * 8, p.life * 5, 0); }
      });
      orb.visible = !!s.powerup;
      if (s.powerup) {
        orb.position.set(sx(s.powerup.x), 0.36 + Math.sin(time / 260) * 0.05, sz(s.powerup.y));
        orb.rotation.set(1.1, time / 500, 0);
        orbMat.color.set(s.powerup.def.color);
      }
      zone.visible = !!s.target;
      if (s.target) {
        const depth = 1.1, width = s.target.h / 100, x = sx(COURT.w) - depth / 2 - 0.05, z = sz(s.target.y);
        zone.position.set(x, 0, z);
        fill.scale.set(depth, width, 1);
        [[0, -width / 2, depth, 0.07], [0, width / 2, depth, 0.07], [-depth / 2, 0, 0.07, width], [depth / 2, 0, 0.07, width]]
          .forEach(([bx, bz, w, d], i) => { bars[i].position.set(bx, 0.012, bz); bars[i].scale.set(w, 1, d); });
        fill.material.opacity = 0.22 + (s.flash || 0) * 0.5;
      }
      intro = Math.max(0, intro - 0.022);
      sway += ((s.balls[0] && !reducedMotion() ? sz(s.balls[0].y + 8) * (mode === 'behind' ? 0.22 : 0) : 0) - sway) * 0.05;
      place();
      const k = reducedMotion() ? 0 : s.shake / 160;
      camera.position.x += (Math.random() - 0.5) * k;
      camera.position.y += (Math.random() - 0.5) * k;
      st.draw();
    },
    setOrbit(v) { orbit = v; },
    dispose: st.dispose,
  };
}
