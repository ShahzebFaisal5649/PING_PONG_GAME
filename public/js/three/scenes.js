// The other 3D views: the home page rally, the point map, the medal cabinet and the bat stand.
import { THREE, stage, table, bat, ball, mat, mesh, reducedMotion, RoundedBoxGeometry } from './kit.js';

const smooth = t => t * t * (3 - 2 * t);
const lerp = THREE.MathUtils.lerp;

// Home page: a rally that keeps going while the camera follows the reader down the page.
export function heroScene(host, getScroll, theme, skin) {
  const st = stage(host, { fov: 34 });
  const { scene, camera } = st;
  scene.add(table(theme, { net: true }).group);

  const bats = [skin, { rubber: theme.p2, wood: '#b98a55' }].map(s => {
    const holder = new THREE.Group();
    const b = bat(s);
    b.group.scale.setScalar(0.62);
    b.group.rotation.y = Math.PI / 2;
    holder.add(b.group);
    scene.add(holder);
    return holder;
  });
  const b = ball(theme.ball, 0.14);
  scene.add(b);
  const ghosts = Array.from({ length: 14 }, (_, i) => {
    const g = new THREE.Mesh(b.geometry, mat(theme.ball, { transparent: true, opacity: 0.28 * (1 - i / 14) }));
    g.scale.setScalar(1 - i / 18);
    scene.add(g);
    return g;
  });

  // Each stroke runs from one end to the other with one bounce on the far half.
  const Z = [0.9, -1.5, 0.2, 1.7, -0.8, -1.9, 1.2, -0.1];
  const zAt = i => Z[((i % Z.length) + Z.length) % Z.length];
  const pos = (time, out) => {
    const i = Math.floor(time), u = time - i, dir = i % 2 === 0 ? 1 : -1;
    const x = lerp(-4.5, 4.5, u) * dir;
    const y = u < 0.72 ? 0.14 + Math.sin((u / 0.72) * Math.PI) * 1.05 + (1 - u / 0.72) * 0.5 : 0.14 + Math.sin(((u - 0.72) / 0.56) * Math.PI) * 0.75;
    return out.set(x, y, lerp(zAt(i), zAt(i + 1), u));
  };

  // [camera position, look-at] for each stretch of the page. The second set is for tall screens.
  const wide = [
    [[-13, 7.4, 13], [0, -0.6, 0]],
    [[-17, 4.6, 4.5], [0, -0.5, 0]],
    [[-2.5, 19.5, 2.5], [0, 0, 0]],
    [[12, 4, 12.5], [0, -0.4, 0]],
  ];
  const tall = [
    [[-19, 12, 8], [0, -0.6, 0]],
    [[-21, 8, 1], [0, -0.6, 0]],
    [[-9, 26, 0.01], [0, 0, 0]],
    [[11, 9, 17], [0, -0.6, 0]],
  ];
  let frames = wide, shown = 0, t = 0.3;
  const from = new THREE.Vector3(), to = new THREE.Vector3(), look = new THREE.Vector3(), tmp = new THREE.Vector3();

  const update = (now, dt) => {
    t += dt * 0.95;
    shown += (getScroll() - shown) * (reducedMotion() ? 1 : Math.min(1, dt * 4));
    const f = THREE.MathUtils.clamp(shown, 0, 1) * (frames.length - 1);
    const i = Math.min(frames.length - 2, Math.floor(f)), k = smooth(f - i);
    camera.position.lerpVectors(from.fromArray(frames[i][0]), to.fromArray(frames[i + 1][0]), k);
    camera.lookAt(look.fromArray(frames[i][1]).lerp(tmp.fromArray(frames[i + 1][1]), k));
    pos(t, b.position);
    ghosts.forEach((g, n) => pos(t - (n + 1) * 0.018, g.position));
    const turn = Math.floor(t), u = t - turn;
    bats.forEach((h, side) => {
      // The left bat strikes at even whole numbers, the right one at odd ones.
      const sign = side === 0 ? -1 : 1;
      const receiving = (turn % 2 === 0) === (side === 1);
      const next = receiving ? turn + 1 : turn + 2;
      const prev = receiving ? turn - 1 : turn;
      const w = smooth(THREE.MathUtils.clamp((t - prev) / (next - prev), 0, 1));
      const hit = Math.max(0, 1 - Math.min(Math.abs(t - next), Math.abs(t - prev)) * 9);
      h.position.set(sign * (4.95 - hit * 0.3), 0.45 + Math.sin(u * Math.PI) * 0.08, lerp(zAt(prev), zAt(next), w));
      h.rotation.z = sign * (0.18 + hit * 0.25);
    });
  };
  // The picture is shifted sideways (or up on tall screens) so the words have their own space.
  st.start(update, (w, h) => {
    const narrow = w / h < 0.9;
    frames = narrow ? tall : wide;
    camera.setViewOffset(w, h, narrow ? 0 : -w * 0.27, narrow ? h * 0.24 : 0, w, h);
  });
  const onScroll = () => reducedMotion() && st.draw();
  addEventListener('scroll', onScroll, { passive: true, capture: true });
  return { dispose() { removeEventListener('scroll', onScroll, { capture: true }); st.dispose(); } };
}

// Drag to turn. Returns the angle getter.
function drag(canvas, st, start, limit = Infinity) {
  let angle = start, from = null, base = 0;
  canvas.style.touchAction = 'pan-y';
  canvas.addEventListener('pointerdown', e => { from = e.clientX; base = angle; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (from === null) return;
    angle = THREE.MathUtils.clamp(base + (e.clientX - from) / 140, -limit, limit);
    st.draw();
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { from = null; });
  return { get: () => angle, held: () => from !== null, add: d => { angle += d; } };
}

// Where points were decided: one column per slice of each end line.
export function pointMap(host, matches, theme) {
  const st = stage(host);
  const { scene, camera } = st;
  const group = new THREE.Group();
  scene.add(group);
  group.add(table(theme, { net: true, floor: false }).group);
  const BINS = 6;
  const bins = { won: Array(BINS).fill(0), lost: Array(BINS).fill(0) };
  for (const m of matches) for (const p of m.points || []) bins[p.w === 'left' ? 'won' : 'lost'][Math.min(BINS - 1, Math.floor(p.y / 100 * BINS))]++;
  const max = Math.max(1, ...bins.won, ...bins.lost);
  const columns = [];
  for (const [kind, x, color] of [['won', 3.7, '#4fbf87'], ['lost', -3.7, '#e8633f']]) {
    bins[kind].forEach((n, i) => {
      if (!n) return;
      const c = mesh(new RoundedBoxGeometry(0.7, 1, 0.7, 3, 0.06), mat(color, { roughness: 0.4 }), group, x, 0, -2.25 + i * 0.9);
      c.userData.h = 0.15 + (n / max) * 2.6;
      columns.push(c);
    });
  }
  const turn = drag(st.canvas, st, -0.25, 1.4);
  let grow = reducedMotion() ? 1 : 0, dist = 14;
  const update = (now, dt) => {
    grow = Math.min(1, grow + dt * 1.2);
    for (const c of columns) { const h = c.userData.h * smooth(grow); c.scale.y = Math.max(h, 0.001); c.position.y = h / 2; }
    group.rotation.y = turn.get();
    camera.position.set(0, dist * 0.46, dist * 0.9);
    camera.lookAt(0, 0.1, 0);
  };
  st.start(update, (w, h) => { dist = Math.max(11.5, 18 / (w / h)); });
  return { dispose: st.dispose };
}

// The cabinet: one medal per achievement, lit when earned.
export function medalCabinet(host, list, onPick) {
  const st = stage(host, { fov: 30 });
  const { scene, camera } = st;
  const metal = { bronze: '#b0703f', silver: '#c9cdd1', gold: '#d9ab3f' };
  const medals = list.map((a, index) => {
    const g = new THREE.Group();
    const color = a.done ? metal[a.tier] : '#3b403a';
    const body = mat(color, a.done ? { metalness: 0.9, roughness: 0.28 } : { metalness: 0.3, roughness: 0.8 });
    const disc = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.14, 48), body, g);
    disc.rotation.x = Math.PI / 2;
    mesh(new THREE.TorusGeometry(0.62, 0.07, 16, 48), body, g);
    mesh(new THREE.TorusGeometry(0.42, 0.025, 10, 48), body, g, 0, 0, 0.08);
    mesh(new THREE.SphereGeometry(0.19, 24, 16), a.done ? mat('#ee7b2d', { roughness: 0.3 }) : body, g, 0, 0, 0.08).scale.z = 0.55;
    mesh(new THREE.BoxGeometry(0.34, 0.5, 0.05), mat(a.done ? '#b8372b' : '#2c302b', { roughness: 0.8 }), g, 0, 0.82, -0.06);
    g.userData = { index };
    scene.add(g);
    return g;
  });
  let selected = Math.max(0, list.findIndex(a => a.done)), time = 0;
  const layout = (w, h) => {
    const cols = Math.max(3, Math.min(7, Math.round((w / h) * 3.2)));
    const rows = Math.ceil(medals.length / cols);
    medals.forEach((m, i) => {
      const row = Math.floor(i / cols), inRow = Math.min(cols, medals.length - row * cols);
      m.userData.home = [(i % cols - (inRow - 1) / 2) * 1.75, ((rows - 1) / 2 - row) * 2.05];
    });
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.position.set(0, 0, Math.max((cols * 1.75) / 2 / (half * camera.aspect), (rows * 2.05) / 2 / half) + 0.8);
    camera.lookAt(0, 0, 0);
  };
  const update = (now, dt) => {
    time += dt;
    medals.forEach((m, i) => {
      const on = i === selected;
      const [x, y] = m.userData.home || [0, 0];
      m.position.set(x, y - 0.12, lerp(m.position.z, on ? 0.9 : 0, reducedMotion() ? 1 : 0.12));
      m.rotation.y = on && !reducedMotion() ? Math.sin(time * 1.6) * 0.7 : Math.sin(time * 0.7 + i) * 0.18;
    });
  };
  const ray = new THREE.Raycaster();
  st.canvas.addEventListener('click', e => {
    const r = st.canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(medals, true)[0];
    if (!hit) return;
    let o = hit.object;
    while (o.userData.index === undefined) o = o.parent;
    onPick(o.userData.index);
  });
  st.start(update, layout);
  return { select(i) { selected = i; st.draw(); }, selected: () => selected, dispose: st.dispose };
}

export function batStand(host, skin, theme) {
  const st = stage(host, { fov: 32 });
  const { scene, camera } = st;
  const b = bat(skin);
  const holder = new THREE.Group();
  b.group.position.y = 0.25;
  holder.add(b.group);
  scene.add(holder);
  const puck = ball(theme.ball, 0.2);
  scene.add(puck);
  const plinth = mesh(new THREE.CylinderGeometry(1.4, 1.5, 0.22, 64), mat('#232823', { roughness: 0.5 }), scene, 0, -1.8, 0);
  plinth.castShadow = false;
  camera.position.set(0, 0.8, 7.4);
  camera.lookAt(0, -0.1, 0);
  const turn = drag(st.canvas, st, 0.5);
  let time = 0;
  st.start((now, dt) => {
    time += dt;
    if (!turn.held() && !reducedMotion()) turn.add(dt * 0.45);
    holder.rotation.set(0, turn.get(), -0.22);
    puck.position.set(1.25, -0.2 + Math.abs(Math.sin(time * 2.4)) * 1.1, 0.4);
  });
  return { setSkin(s) { b.setSkin(s); st.draw(); }, dispose: st.dispose };
}
