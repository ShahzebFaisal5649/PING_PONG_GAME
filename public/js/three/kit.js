// Shared three.js pieces: renderer lifecycle, studio lighting, the table, bats and ball.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export { THREE, RoundedBoxGeometry };
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function hasWebGL() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

// Creates a renderer inside `host`. The frame callback only runs while the canvas is on screen
// and the tab is visible; with reduced motion it renders a still frame and on demand.
export function stage(host, { fov = 36, alpha = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);

  scene.add(new THREE.HemisphereLight('#ffffff', '#2c322a', 0.5));
  const key = new THREE.DirectionalLight('#fff1dc', 2.2);
  key.position.set(-3, 8, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 4;
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 6, bottom: -6 });
  scene.add(key);
  const rim = new THREE.DirectionalLight('#bcd3ff', 0.7);
  rim.position.set(5, 3, -5);
  scene.add(rim);

  let onFrame = null, onResize = null, visible = true, raf = 0, last = performance.now(), dead = false;
  const draw = now => { onFrame?.(now, Math.min(0.1, (now - last) / 1000)); last = now; renderer.render(scene, camera); };
  const loop = now => {
    raf = requestAnimationFrame(loop);
    if (visible && !document.hidden) draw(now); else last = now;
  };
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    onResize?.(w, h);
    draw(performance.now());
  };
  const ro = new ResizeObserver(resize);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });

  return {
    renderer, scene, camera, key, canvas: renderer.domElement,
    start(frame, sized, { manual = false } = {}) { onFrame = frame; onResize = sized; ro.observe(host); io.observe(host); resize(); if (!reducedMotion() && !manual) raf = requestAnimationFrame(loop); },
    draw: () => draw(performance.now()),
    dispose() {
      if (dead) return;
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      scene.traverse(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) m?.dispose?.(); });
      scene.environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

export const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...extra });

export function mesh(geometry, material, parent, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

// Table of 9.3 x 5.7 units with its playing surface at y = 0.
export function table(theme, { net = false, floor = true } = {}) {
  const g = new THREE.Group();
  const surface = mat(theme.table, { roughness: 0.75 });
  const lines = mat(theme.line, { roughness: 0.6 });
  const frame = mat('#3a332c', { roughness: 0.4, metalness: 0.2 });
  mesh(new RoundedBoxGeometry(9.3, 0.3, 5.7, 3, 0.05), surface, g, 0, -0.15, 0);
  for (const z of [-2.76, 2.76]) mesh(new THREE.BoxGeometry(9.2, 0.012, 0.07), lines, g, 0, 0.005, z);
  for (const x of [-4.57, 4.57]) mesh(new THREE.BoxGeometry(0.07, 0.012, 5.6), lines, g, x, 0.005, 0);
  mesh(new THREE.BoxGeometry(9.1, 0.008, 0.025), lines, g, 0, 0.004, 0);
  mesh(new THREE.BoxGeometry(0.035, 0.008, 5.5), lines, g, 0, 0.004, 0);
  for (const x of [-3.9, 3.9]) for (const z of [-2.3, 2.3]) mesh(new THREE.CylinderGeometry(0.12, 0.09, 1.9, 20), frame, g, x, -1.25, z);
  for (const z of [-2.3, 2.3]) mesh(new THREE.BoxGeometry(7.8, 0.14, 0.08), frame, g, 0, -0.75, z);
  for (const z of [-2.96, 2.96]) mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.5, 14), frame, g, 0, 0.2, z);
  if (net) {
    const cord = mat('#e9e6dc', { roughness: 0.9 });
    mesh(new THREE.BoxGeometry(0.035, 0.05, 5.92), cord, g, 0, 0.42, 0);
    const pts = [];
    for (let z = -2.9; z <= 2.91; z += 0.14) pts.push(0, 0.03, z, 0, 0.4, z);
    for (let y = 0.03; y < 0.4; y += 0.09) pts.push(0, y, -2.93, 0, y, 2.93);
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#cfcabb', transparent: true, opacity: 0.55 })));
  }
  if (floor) {
    const ground = mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.35 }), g, 0, -2.2, 0);
    ground.rotation.x = -Math.PI / 2;
    ground.castShadow = false;
  }
  return { group: g, setTheme(t) { surface.color.set(t.table); lines.color.set(t.line); } };
}

// A table tennis bat lying in the XY plane, handle pointing down.
export function bat(skin) {
  const g = new THREE.Group();
  const wood = mat(skin.wood, { roughness: 0.45 });
  const red = mat(skin.rubber, { roughness: 0.8 });
  const black = mat('#1c1d1c', { roughness: 0.75 });
  const disc = (r, depth, material, z) => { const m = mesh(new THREE.CylinderGeometry(r, r, depth, 64), material, g, 0, 0.35, z); m.rotation.x = Math.PI / 2; m.scale.z = 1.06; return m; };
  disc(1, 0.1, wood, 0);
  disc(0.97, 0.05, red, 0.072);
  disc(0.97, 0.05, black, -0.072);
  mesh(new RoundedBoxGeometry(0.38, 1.25, 0.2, 4, 0.08), wood, g, 0, -1.12, 0);
  for (const x of [-0.1, 0.1]) mesh(new RoundedBoxGeometry(0.1, 1.05, 0.23, 3, 0.04), mat('#2a2420', { roughness: 0.6 }), g, x, -1.2, 0);
  const throat = mesh(new THREE.CylinderGeometry(0.34, 0.2, 0.3, 4), wood, g, 0, -0.56, 0);
  throat.rotation.y = Math.PI / 4;
  throat.scale.z = 0.45;
  return { group: g, setSkin(s) { wood.color.set(s.wood); red.color.set(s.rubber); } };
}

export const ball = (color = '#ff8a3d', radius = 0.11) =>
  Object.assign(new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), mat(color, { roughness: 0.35 })), { castShadow: true });

// Shown instead of a 3D view on devices without WebGL.
export function fallback(host, label) {
  host.classList.add('no3d');
  host.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 320 200" role="img" aria-label="${label}">
    <path d="M62 62h196l40 92H22z" fill="#17406b" stroke="#f2efe6" stroke-width="3"/>
    <path d="M160 62v92M42 108h236" stroke="#f2efe6" stroke-width="2"/><path d="M40 154v30M280 154v30" stroke="#6b5f50" stroke-width="8"/>
    <circle cx="204" cy="88" r="8" fill="#ee7b2d"/></svg>`);
}
