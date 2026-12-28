// The playing view. The simulation works in a 900 x 540 court; 100 units are one scene unit.
import { THREE, RoundedBoxGeometry, stage, table, ball, mat, mesh, reducedMotion } from './kit.js';
import { COURT } from '../shared/rules.js';

const sx = x => (x - COURT.w / 2) / 100;
const sz = y => (y - COURT.h / 2) / 100;

export function createCourt(host) {
  const st = stage(host, { fov: 36, alpha: false });
  const { scene, camera } = st;
  scene.background = new THREE.Color('#111411');
  scene.fog = new THREE.Fog('#111411', 16, 34);
  st.canvas.setAttribute('aria-label', 'Table with two paddles and a ball');

  const theme = { table: '#17406b', line: '#f2efe6', p1: '#b8372b', p2: '#f5c542', ball: '#ff6a2b' };
  const top = table(theme);
  scene.add(top.group);
  const floor = mesh(new THREE.PlaneGeometry(80, 80), mat('#171b17', { roughness: 1 }), scene, 0, -2.21, 0);
  floor.rotation.x = -Math.PI / 2;

  const wood = mat('#8a6a48', { roughness: 0.4 });
  const paddles = [theme.p1, theme.p2].map(color => {
    const g = new THREE.Group();
    const material = mat(color, { roughness: 0.5 });
    const blade = mesh(new RoundedBoxGeometry(0.2, 0.34, 1, 4, 0.08), material, g, 0, 0.2, 0);
    const grip = mesh(new RoundedBoxGeometry(0.1, 0.08, 0.8, 2, 0.03), wood, g, 0, 0.41, 0);
    scene.add(g);
    return { g, blade, grip, material };
  });

  const pool = (n, make) => Array.from({ length: n }, () => { const m = make(); m.visible = false; scene.add(m); return m; });
  const balls = pool(3, () => ball(theme.ball, 0.09));
  const trailMat = mat(theme.ball, { transparent: true, opacity: 0.22 });
  const sphere = new THREE.SphereGeometry(1, 12, 10);
  const trail = pool(24, () => new THREE.Mesh(sphere, trailMat));
  const bitGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
  const bitMat = mat('#f2efe6');
  const bits = pool(48, () => new THREE.Mesh(bitGeo, bitMat));
  const orbMat = mat('#ffffff', { emissive: '#222222' });
  const orb = new THREE.Group();
  orb.add(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 14, 40), orbMat), new THREE.Mesh(new THREE.OctahedronGeometry(0.11), orbMat));
  orb.visible = false;
  scene.add(orb);

  let mode = 'angled', portrait = false, dist = 10, intro = 1, sway = 0;
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), at = new THREE.Vector3();

  function place() {
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.up.set(0, 1, 0);
    const ease = reducedMotion() ? 0 : intro * intro;
    if (portrait) {
      // On a tall screen the table is turned so the first player is at the bottom.
      dist = Math.max(3.7 / (half * camera.aspect), 5.4 / half);
      if (mode === 'top') { camera.up.set(1, 0, 0); camera.position.set(-0.001, dist, 0); }
      else camera.position.set(-dist * (mode === 'behind' ? 0.72 : 0.52), dist * (mode === 'behind' ? 0.66 : 0.82), 0);
      camera.lookAt(0, -0.2, 0);
    } else {
      dist = Math.max(5.2 / (half * camera.aspect), 3.6 / half);
      if (mode === 'top') { camera.up.set(0, 0, -1); camera.position.set(0, dist, 0.001); camera.lookAt(0, 0, 0); return; }
      if (mode === 'behind') { camera.position.set(-dist * 0.92 - ease * 2, dist * 0.55 + ease * 2, sway); camera.lookAt(0.4, -0.3, sway * 0.4); return; }
      camera.position.set(ease * 7 + sway, dist * 0.8 + ease * 3, dist * 0.62 + ease * 3);
      camera.lookAt(sway * 0.3, -0.2, 0.15);
    }
  }

  st.start(null, (w, h) => { portrait = w / h < 0.95; place(); }, { manual: true });

  return {
    canvas: st.canvas,
    setView(v) { mode = v; place(); st.draw(); },
    setTheme(t, skin) {
      top.setTheme(t);
      paddles[0].material.color.set(skin.rubber); paddles[1].material.color.set(t.p2);
      for (const m of balls) m.material.color.set(t.ball);
      trailMat.color.set(t.ball);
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
        const { g, blade, grip } = paddles[i];
        g.position.set(sx(p.x + p.w / 2), 0, sz(p.y + p.h / 2));
        blade.scale.z = p.h / 100;
        grip.scale.z = p.h / 100;
      });
      balls.forEach((m, i) => {
        const b = s.balls[i];
        m.visible = !!b;
        if (!b) return;
        // The height is for the eye only: the ball hops once on each half of the table.
        const t = THREE.MathUtils.clamp((b.x + 8 - 44) / (COURT.w - 88), 0, 1);
        m.position.set(sx(b.x + 8), 0.12 + Math.abs(Math.sin(t * Math.PI * 2)) * 0.34, sz(b.y + 8));
      });
      const tail = s.balls[0]?.trail || [];
      trail.forEach((m, i) => {
        const t = tail[i];
        m.visible = !!t;
        if (!t) return;
        const u = THREE.MathUtils.clamp((t.x + 8 - 44) / (COURT.w - 88), 0, 1);
        m.position.set(sx(t.x + 8), 0.12 + Math.abs(Math.sin(u * Math.PI * 2)) * 0.34, sz(t.y + 8));
        m.scale.setScalar(0.015 + (i / tail.length) * 0.06);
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
      intro = Math.max(0, intro - 0.022);
      sway += ((s.balls[0] && !reducedMotion() ? sz(s.balls[0].y + 8) * (mode === 'behind' ? 0.22 : 0) : 0) - sway) * 0.05;
      place();
      const k = reducedMotion() ? 0 : s.shake / 100;
      scene.position.set((Math.random() - 0.5) * k, 0, (Math.random() - 0.5) * k);
      st.draw();
    },
    dispose: st.dispose,
  };
}
