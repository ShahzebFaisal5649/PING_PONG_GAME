// three.js view of the table. The simulation works in a 900 x 540 court; 100 units = 1 scene unit.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.min.js';

const W = 900, H = 540;
const sx = x => (x - W / 2) / 100;
const sz = y => (y - H / 2) / 100;

export function createRenderer(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.domElement.setAttribute('aria-label', 'Table with two paddles and a ball');
  container.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#151815');
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight('#ffffff', '#3a3f36', 1.5));
  const lamp = new THREE.DirectionalLight('#fff6e6', 1.8);
  lamp.position.set(-2, 8, 3);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  Object.assign(lamp.shadow.camera, { left: -7, right: 7, top: 5, bottom: -5 });
  scene.add(lamp);

  const std = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
  const box = (w, h, d, material, x, y, z, parent = scene) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  const surface = std('#1d5c4a', { roughness: 0.85 });
  const lines = std('#f2efe6');
  const wood = std('#4a4038');
  box(9.3, 0.3, 5.7, surface, 0, -0.15, 0);
  for (const z of [-2.78, 2.78]) box(9.3, 0.04, 0.07, lines, 0, 0.01, z);
  for (const x of [-4.58, 4.58]) box(0.07, 0.04, 5.6, lines, x, 0.01, 0);
  for (let z = -2.55; z < 2.6; z += 0.34) box(0.05, 0.02, 0.18, lines, 0, 0.006, z);
  for (const z of [-2.92, 2.92]) box(0.1, 0.34, 0.1, wood, 0, 0.15, z);
  for (const x of [-3.9, 3.9]) for (const z of [-2.3, 2.3]) box(0.28, 1.8, 0.28, wood, x, -1.2, z);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), std('#20241f', { roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.1;
  floor.receiveShadow = true;
  scene.add(floor);

  const paddles = [std('#f2efe6'), std('#ee7b2d')].map(material => {
    const g = new THREE.Group();
    const blade = box(1, 0.34, 1, material, 0, 0.19, 0, g);
    const grip = box(1, 0.1, 1, wood, 0, 0.41, 0, g);
    scene.add(g);
    return { g, blade, grip, material };
  });

  const ballMat = std('#ee7b2d', { roughness: 0.35 });
  const ballGeo = new THREE.SphereGeometry(1, 24, 18);
  const pool = (count, make) => Array.from({ length: count }, make);
  const sphere = material => { const m = new THREE.Mesh(ballGeo, material); m.visible = false; scene.add(m); return m; };
  const balls = pool(3, () => { const m = sphere(ballMat); m.castShadow = true; return m; });
  const trailMat = std('#ee7b2d', { transparent: true, opacity: 0.25 });
  const trail = pool(30, () => sphere(trailMat));
  const bitGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
  const bits = pool(48, () => { const m = new THREE.Mesh(bitGeo, lines); m.visible = false; scene.add(m); return m; });
  const orb = new THREE.Group();
  const orbMat = std('#ffffff');
  orb.add(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 12, 32), orbMat), new THREE.Mesh(new THREE.OctahedronGeometry(0.11), orbMat));
  scene.add(orb);

  let topView = false;
  const ray = new THREE.Raycaster(), table = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();

  function frameCamera() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // Pull back until the whole 9.3 x 5.7 table fits the frame.
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max(5.2 / (half * camera.aspect), 3.5 / half);
    if (topView) { camera.up.set(0, 0, -1); camera.position.set(0, dist, 0.001); }
    else { camera.up.set(0, 1, 0); camera.position.set(0, dist * 0.82, dist * 0.62); }
    camera.lookAt(0, -0.2, 0.1);
  }
  new ResizeObserver(frameCamera).observe(container);
  frameCamera();

  return {
    canvas: renderer.domElement,
    setTopView(on) { topView = on; frameCamera(); },
    setTheme(t) {
      surface.color.set(t.table); lines.color.set(t.line);
      paddles[0].material.color.set(t.p1); paddles[1].material.color.set(t.p2);
      ballMat.color.set(t.ball); trailMat.color.set(t.ball);
    },
    // Cast a ray from the pointer onto the playing surface.
    courtY(x, y) {
      const el = renderer.domElement;
      ray.setFromCamera(new THREE.Vector2((x / el.clientWidth) * 2 - 1, -(y / el.clientHeight) * 2 + 1), camera);
      return ray.ray.intersectPlane(table, hit) ? hit.z * 100 + H / 2 : null;
    },
    render(state, time) {
      [state.left, state.right].forEach((p, i) => {
        const { g, blade, grip } = paddles[i];
        g.position.set(sx(p.x + p.w / 2), 0, sz(p.y + p.h / 2));
        blade.scale.set(p.w / 100, 1, p.h / 100);
        grip.scale.set(p.w / 100 * 0.6, 1, p.h / 100 * 0.8);
      });
      balls.forEach((m, i) => {
        const b = state.balls[i];
        m.visible = !!b;
        if (b) { m.position.set(sx(b.x + b.size / 2), b.size / 200 + 0.02, sz(b.y + b.size / 2)); m.scale.setScalar(b.size / 200); }
      });
      const tail = state.balls[0]?.trail || [];
      trail.forEach((m, i) => {
        const t = tail[i];
        m.visible = !!t;
        if (t) { m.position.set(sx(t.x + 8), 0.06, sz(t.y + 8)); m.scale.setScalar(0.02 + (i / tail.length) * 0.05); }
      });
      bits.forEach((m, i) => {
        const p = state.particles[i];
        m.visible = !!p;
        if (p) { m.position.set(sx(p.x), 0.1 + p.life * 0.9, sz(p.y)); m.rotation.set(p.life * 8, p.life * 5, 0); }
      });
      orb.visible = !!state.powerup;
      if (state.powerup) {
        orb.position.set(sx(state.powerup.x), 0.32, sz(state.powerup.y));
        orb.rotation.set(1.1, time / 500, 0);
        orbMat.color.set(state.powerup.def.color);
      }
      scene.position.set(state.shakeX / 100, 0, state.shakeY / 100);
      renderer.render(scene, camera);
    },
  };
}
