// Shared three.js pieces: renderer lifecycle, hall lighting, the arena, the table, bats and ball.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export { THREE, RoundedBoxGeometry };
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const HALL = '#e7e7ea';
export const MAGENTA = '#e0218a';

export function hasWebGL() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

// Creates a renderer inside `host`. The frame callback only runs while the canvas is on screen
// and the tab is visible; with reduced motion it renders a still frame and on demand.
export function stage(host, { fov = 36, alpha = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  host.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 140);
  scene.add(new THREE.HemisphereLight('#ffffff', '#8d8b90', 0.55));
  const key = new THREE.DirectionalLight('#fff6ea', 1.7);
  key.position.set(-3, 11, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { left: -12, right: 12, top: 10, bottom: -10 });
  scene.add(key);
  const fill = new THREE.DirectionalLight('#dfe8ff', 0.5);
  fill.position.set(6, 5, -6);
  scene.add(fill);

  let onFrame = null, onResize = null, visible = true, raf = 0, last = performance.now(), dead = false, env = null;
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
  const redraw = () => { if (!dead) draw(performance.now()); };
  // Reflections come from a photographed hall (Poly Haven, CC0).
  new HDRLoader().load('assets/hall.hdr', hdr => {
    if (dead) return hdr.dispose();
    const pmrem = new THREE.PMREMGenerator(renderer);
    env = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose();
    pmrem.dispose();
    scene.environment = env;
    scene.environmentIntensity = 0.45;
    redraw();
  }, undefined, () => {});
  const ro = new ResizeObserver(resize);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });

  return {
    renderer, scene, camera, key, redraw, canvas: renderer.domElement,
    start(frame, sized, { manual = false } = {}) { onFrame = frame; onResize = sized; ro.observe(host); io.observe(host); resize(); if (!reducedMotion() && !manual) raf = requestAnimationFrame(loop); },
    draw: () => draw(performance.now()),
    dispose() {
      if (dead) return;
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      scene.traverse(o => {
        o.geometry?.dispose();
        for (const m of [o.material].flat()) { if (!m) continue; for (const k of ['map', 'normalMap', 'roughnessMap', 'alphaMap']) m[k]?.dispose(); m.dispose(); }
      });
      env?.dispose();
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

function canvasTexture(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function photo(file, repeat, { colour = false, onload } = {}) {
  const t = new THREE.TextureLoader().load(`assets/${file}`, onload);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// A soft dark patch used as a contact shadow under the ball and the table feet.
export function blob(size, opacity = 0.45) {
  const map = canvasTexture(64, 64, g => {
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

export const FLOOR = -2.5;

// The hall: a white-sealed plank floor, the magenta competition mat and the surround barriers.
export function arena(st, { barriers = true } = {}) {
  const g = new THREE.Group();
  const { scene, redraw } = st;
  scene.background = new THREE.Color(HALL);
  scene.fog = new THREE.Fog(HALL, 30, 66);

  const wood = mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({
    color: '#dcdad7',
    normalMap: photo('wood_nor_gl.jpg', [22, 22], { onload: redraw }), roughnessMap: photo('wood_rough.jpg', [22, 22], { onload: redraw }), roughness: 0.75,
  }), g, 0, FLOOR, 0);
  wood.rotation.x = -Math.PI / 2;
  wood.castShadow = false;

  const rug = mesh(new THREE.PlaneGeometry(19, 13.6), new THREE.MeshStandardMaterial({
    color: '#b51d70', normalMap: photo('mat_nor_gl.jpg', [7, 5], { onload: redraw }), roughnessMap: photo('mat_rough.jpg', [7, 5], { onload: redraw }), roughness: 0.95,
  }), g, 0, FLOOR + 0.02, 0);
  rug.rotation.x = -Math.PI / 2;
  rug.castShadow = false;

  if (barriers) {
    const face = () => canvasTexture(1024, 256, (c, w, h) => {
      c.fillStyle = '#101010'; c.fillRect(0, 0, w, h);
      c.fillStyle = MAGENTA; c.fillRect(0, h - 34, w, 12);
      c.fillStyle = '#f7f7f7';
      c.font = 'italic 800 108px Archivo, "Arial Narrow", sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('PONG ULTRA', w / 2, h / 2 - 12);
    });
    const material = new THREE.MeshStandardMaterial({ map: face(), roughness: 0.6 });
    const edge = mat('#101010', { roughness: 0.5 });
    const panel = (x, z, turn) => {
      const p = mesh(new THREE.BoxGeometry(4.4, 1.35, 0.14), [edge, edge, edge, edge, material, material], g, x, FLOOR + 0.78, z);
      p.rotation.y = turn;
      for (const d of [-1.9, 1.9]) mesh(new THREE.BoxGeometry(0.14, 0.12, 0.75), edge, g, x + Math.cos(turn) * d, FLOOR + 0.07, z - Math.sin(turn) * d);
    };
    for (const x of [-6.9, -2.3, 2.3, 6.9]) { panel(x, -7.3, 0); panel(x, 7.3, 0); }
    for (const z of [-4.6, 0, 4.6]) { panel(-10, z, Math.PI / 2); panel(10, z, -Math.PI / 2); }
  }
  scene.add(g);
  return g;
}

// Match table of 9.3 x 5.7 units with its playing surface at y = 0.
export function table(theme, { net = false, floor = true } = {}) {
  const g = new THREE.Group();
  const surface = new THREE.MeshStandardMaterial({ color: theme.table, roughness: 0.62, envMapIntensity: 0.6 });
  const lines = mat(theme.line, { roughness: 0.55 });
  const steel = mat('#17181b', { roughness: 0.38, metalness: 0.75 });
  const chrome = mat('#c8cacf', { roughness: 0.25, metalness: 0.95 });
  mesh(new RoundedBoxGeometry(9.3, 0.12, 5.7, 3, 0.02), surface, g, 0, -0.06, 0);
  mesh(new THREE.BoxGeometry(9.12, 0.3, 5.52), steel, g, 0, -0.27, 0).material = steel;
  for (const z of [-2.77, 2.77]) mesh(new THREE.BoxGeometry(9.22, 0.006, 0.08), lines, g, 0, 0.003, z);
  for (const x of [-4.57, 4.57]) mesh(new THREE.BoxGeometry(0.08, 0.006, 5.62), lines, g, x, 0.003, 0);
  mesh(new THREE.BoxGeometry(9.14, 0.004, 0.022), lines, g, 0, 0.002, 0);
  // Folding undercarriage: two braced leg frames on castors.
  for (const x of [-3.1, 3.1]) {
    for (const z of [-2.15, 2.15]) {
      mesh(new RoundedBoxGeometry(0.22, 2.0, 0.22, 2, 0.05), steel, g, x, -1.37, z);
      const wheel = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 24), mat('#24252a', { roughness: 0.7 }), g, x, FLOOR + 0.14, z);
      wheel.rotation.x = Math.PI / 2;
      mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 12), chrome, g, x, FLOOR + 0.14, z).rotation.x = Math.PI / 2;
      if (floor) { const s = blob(1, 0.5); s.position.set(x, FLOOR + 0.045, z); g.add(s); }
    }
    mesh(new RoundedBoxGeometry(0.16, 0.16, 4.3, 2, 0.04), steel, g, x, -1.7, 0);
    const brace = mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.1, 12), chrome, g, x > 0 ? 2.45 : -2.45, -1.02, 0);
    brace.rotation.z = x > 0 ? -0.82 : 0.82;
  }
  for (const z of [-2.94, 2.94]) {
    mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.56, 16), steel, g, 0, 0.26, z);
    mesh(new RoundedBoxGeometry(0.34, 0.26, 0.28, 2, 0.04), steel, g, 0, -0.12, z - Math.sign(z) * 0.08);
  }
  if (net) {
    const weave = canvasTexture(1024, 96, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.strokeStyle = 'rgba(28,28,32,.85)'; c.lineWidth = 2;
      for (let x = 0; x <= w; x += 9) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
      for (let y = 0; y <= h; y += 9) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    });
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(5.86, 0.46), new THREE.MeshStandardMaterial({ map: weave, transparent: true, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false }));
    cloth.rotation.y = Math.PI / 2;
    cloth.position.y = 0.25;
    g.add(cloth);
    mesh(new THREE.BoxGeometry(0.04, 0.055, 5.9), mat('#f7f7f7', { roughness: 0.8 }), g, 0, 0.5, 0);
  }
  return { group: g, setTheme(t) { surface.color.set(t.table); lines.color.set(t.line); } };
}

// Outline of a blade: a little wider than it is tall, narrowing into the throat.
function bladeShape(r) {
  const s = new THREE.Shape();
  s.moveTo(-0.2 * r, -0.98 * r);
  s.bezierCurveTo(-0.45 * r, -0.92 * r, -r, -0.72 * r, -r, 0.02 * r);
  s.bezierCurveTo(-r, 0.66 * r, -0.56 * r, 1.04 * r, 0, 1.04 * r);
  s.bezierCurveTo(0.56 * r, 1.04 * r, r, 0.66 * r, r, 0.02 * r);
  s.bezierCurveTo(r, -0.72 * r, 0.45 * r, -0.92 * r, 0.2 * r, -0.98 * r);
  s.closePath();
  return s;
}
function layer(r, depth, material, z, parent, bevel = 0.012) {
  const geo = new THREE.ExtrudeGeometry(bladeShape(r), { depth, curveSegments: 40, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 });
  return mesh(geo, material, parent, 0, 0.35, z - depth / 2);
}

// A table tennis bat lying in the XY plane, handle pointing down.
export function bat(skin) {
  const g = new THREE.Group();
  const grain = canvasTexture(128, 512, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 3) { c.fillStyle = `rgba(95,60,30,${0.05 + 0.2 * Math.abs(Math.sin(x * 1.7))})`; c.fillRect(x, 0, 1.5, h); }
  });
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  const wood = mat(skin.wood, { roughness: 0.42, map: grain });
  const red = mat(skin.rubber, { roughness: 0.48 });
  const black = mat('#141416', { roughness: 0.5 });
  layer(1, 0.085, wood, 0, g);
  layer(0.975, 0.045, red, 0.075, g);
  layer(0.975, 0.045, black, -0.075, g);
  mesh(new RoundedBoxGeometry(0.34, 1.2, 0.22, 5, 0.1), wood, g, 0, -1.17, 0);
  for (const x of [-0.08, 0.08]) mesh(new RoundedBoxGeometry(0.07, 0.98, 0.25, 3, 0.03), black, g, x, -1.22, 0);
  mesh(new RoundedBoxGeometry(0.42, 0.14, 0.24, 3, 0.06), wood, g, 0, -1.74, 0);
  mesh(new RoundedBoxGeometry(0.44, 0.26, 0.19, 4, 0.08), wood, g, 0, -0.62, 0);
  return { group: g, setSkin(s) { wood.color.set(s.wood); red.color.set(s.rubber); } };
}

export const ball = (color = '#ffffff', radius = 0.11) =>
  Object.assign(new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), mat(color, { roughness: 0.32 })), { castShadow: true });
