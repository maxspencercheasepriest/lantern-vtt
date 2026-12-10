// The dice inspector: one die from your set, big, in 3D. Drag to turn it, scroll or pinch to zoom, pick a die and
// the light. It follows the dice designer and the Dice tab as you change them (refreshInspector). An overlay of
// its own (not a table window), so Lantern Plus's account pages can open it too.
import { loadThree, studio, dieMesh, picture } from './dicepaint.js';
import { valuesFor } from '/shared/dice3d.js';
import { styleFor, DIE_SLOTS } from '/shared/dicestyle.js';

const DICE = { d4: [4, 'd'], d6: [6, 'd'], d8: [8, 'd'], d10: [10, 'd'], d100: [10, 'tens'], d12: [12, 'd'], d20: [20, 'd'] };
const LIGHTS = { studio: 'Studio', candle: 'Candlelight', table: 'On the table', dark: 'Torch in the dark' };
let ins = null; // { el, cv, r, scene, camera, mesh, rig, get, die, light, spin, zoom, rot }
let THREE;

/** Open the inspector. `get()` → the dice style (a set) to show; `die` → which one to start on ('d20'…). */
export async function openInspector({ get, die = 'd20' } = {}) {
  THREE = await loadThree();
  if (ins) { ins.get = get; if (DICE[die]) ins.die = die; await rebuild(); return; }
  const el = document.createElement('div');
  el.className = 'dice-inspector';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Dice inspector');
  el.innerHTML = `
    <div class="di-bar">
      <strong>Dice inspector</strong>
      <span class="di-dice">${Object.keys(DICE).filter((k) => DIE_SLOTS.includes(k) || k === 'd100').map((k) => `<button type="button" data-die="${k}">${k}</button>`).join('')}</span>
      <label class="small">Light <select class="di-light">${Object.entries(LIGHTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label class="small"><input type="checkbox" class="di-spin" checked> Spin</label>
      <span class="grow"></span>
      <button type="button" class="btn ghost di-close" title="Close (Esc)">✕</button>
    </div>
    <canvas class="di-canvas" aria-label="The die, in 3D"></canvas>
    <p class="di-hint muted small">Drag to turn it · scroll or pinch to zoom · double-click to reset</p>`;
  document.body.append(el);
  const cv = el.querySelector('.di-canvas');
  const r = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.NeutralToneMapping;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.VSMShadowMap;
  const scene = new THREE.Scene();
  const env = studio(r);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  camera.position.set(0, 0, 6);
  const rig = new THREE.Group(); // the lights, swapped by the Light menu
  scene.add(rig);
  const holder = new THREE.Group(); // turned by dragging
  scene.add(holder);
  ins = { el, cv, r, scene, env, camera, rig, holder, mesh: null, get, die: DICE[die] ? die : 'd20', light: 'studio', spin: true, zoom: 1, ticket: 0, vx: 0, vy: 0 };
  holder.rotation.set(0.45, -0.5, 0);

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.die) { ins.die = b.dataset.die; rebuild(); }
    if (b.classList.contains('di-close')) closeInspector();
  });
  el.querySelector('.di-light').onchange = (e) => { ins.light = e.target.value; lightUp(); };
  el.querySelector('.di-spin').onchange = (e) => { ins.spin = e.target.checked; };
  // turning: drag (with a little momentum), zoom: wheel or two fingers
  const pointers = new Map();
  let pinch = 0;
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); ins.vx = ins.vy = 0; });
  cv.addEventListener('pointermove', (e) => {
    const was = pointers.get(e.pointerId);
    if (!was) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) ins.zoom = Math.max(0.5, Math.min(3, ins.zoom * (d / pinch)));
      pinch = d;
      return;
    }
    const dx = e.clientX - was[0], dy = e.clientY - was[1];
    turn(dx * 0.01, dy * 0.01);
    ins.vx = dx * 0.01; ins.vy = dy * 0.01;
  });
  const up = (e) => { pointers.delete(e.pointerId); if (pointers.size < 2) pinch = 0; };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); ins.zoom = Math.max(0.5, Math.min(3, ins.zoom * Math.exp(-e.deltaY * 0.0015))); }, { passive: false });
  cv.addEventListener('dblclick', () => { ins.holder.quaternion.identity(); ins.holder.rotation.set(0.45, -0.5, 0); ins.zoom = 1; });
  ins.onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeInspector(); } };
  addEventListener('keydown', ins.onKey, true);

  lightUp();
  await rebuild();
  const tick = () => {
    if (!ins || ins.cv !== cv) return;
    requestAnimationFrame(tick);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * r.getPixelRatio()) || cv.height !== Math.round(h * r.getPixelRatio())) {
      r.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    if (!pointers.size) {
      if (Math.abs(ins.vx) + Math.abs(ins.vy) > 0.0005) { turn(ins.vx, ins.vy); ins.vx *= 0.94; ins.vy *= 0.94; }
      else if (ins.spin) turn(0.004, 0);
    }
    camera.position.z += (6 / ins.zoom - camera.position.z) * 0.2;
    r.render(scene, camera);
  };
  requestAnimationFrame(tick);
}

/** Turn the die about the screen's axes, so dragging always feels the same whichever way up it is. */
function turn(ax, ay) {
  const q = new THREE.Quaternion();
  q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ax);
  ins.holder.quaternion.premultiply(q);
  q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), ay);
  ins.holder.quaternion.premultiply(q);
}

function lightUp() {
  const { rig, scene, env } = ins;
  rig.clear();
  scene.environment = env;
  scene.environmentIntensity = 1;
  const dir = (color, intensity, x, y, z, shadow = false) => {
    const l = new THREE.DirectionalLight(color, intensity);
    l.position.set(x, y, z);
    if (shadow) {
      l.castShadow = true;
      l.shadow.mapSize.set(1024, 1024);
      l.shadow.radius = 8;
      Object.assign(l.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 30 });
    }
    rig.add(l);
    return l;
  };
  ins.floor && scene.remove(ins.floor);
  ins.floor = null;
  if (ins.light === 'studio') {
    rig.add(new THREE.HemisphereLight(0xfff4e0, 0x30303a, 1.3));
    dir(0xfff1dc, 2.4, 3, 4, 6);
    dir(0xa8c4ff, 1.4, -4, 3, -5);
  } else if (ins.light === 'candle') {
    scene.environmentIntensity = 0.35;
    rig.add(new THREE.HemisphereLight(0x3a2210, 0x0a0806, 0.5));
    const c = new THREE.PointLight(0xff9a3c, 30, 12, 2);
    c.position.set(-2.2, -0.6, 2.4);
    rig.add(c);
    dir(0x4060a0, 0.5, 3, 2, -4);
  } else if (ins.light === 'table') {
    rig.add(new THREE.HemisphereLight(0xffffff, 0x404040, 1));
    dir(0xffffff, 2.6, 1, 6, 3, true);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.4 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.05;
    floor.receiveShadow = true;
    scene.add(floor);
    ins.floor = floor;
  } else if (ins.light === 'dark') {
    scene.environmentIntensity = 0.15;
    const s = new THREE.SpotLight(0xfff2d0, 60, 14, 0.32, 0.6, 2);
    s.position.set(2.5, 2.5, 4);
    rig.add(s, s.target);
  }
}

async function rebuild() {
  if (!ins) return;
  const ticket = ++ins.ticket;
  const [sides, kind] = DICE[ins.die];
  const style = styleFor(ins.get(), { sides, kind });
  const pic = await picture(style?.picture);
  if (!ins || ticket !== ins.ticket) return;
  for (const b of ins.el.querySelectorAll('[data-die]')) b.classList.toggle('on', b.dataset.die === ins.die);
  if (ins.mesh) { ins.holder.remove(ins.mesh); dispose(ins.mesh); }
  const top = kind === 'tens' ? 0 : sides;
  const m = dieMesh({ sides, kind, value: top, labels: valuesFor(kind, sides) }, style, pic);
  m.scale.setScalar(sides === 4 ? 1.25 : sides === 6 ? 1.05 : 1.15);
  ins.holder.add(m);
  ins.mesh = m;
}

function dispose(m) {
  m.traverse((o) => { o.geometry?.dispose?.(); for (const mt of [].concat(o.material || [])) { mt.map?.dispose?.(); mt.emissiveMap?.dispose?.(); mt.metalnessMap?.dispose?.(); mt.alphaMap?.dispose?.(); mt.dispose?.(); } });
}

/** The dice changed (a colour, a material…): show the new look. */
export function refreshInspector() { if (ins) rebuild(); }

export function closeInspector() {
  if (!ins) return;
  removeEventListener('keydown', ins.onKey, true);
  if (ins.mesh) dispose(ins.mesh);
  ins.r.dispose();
  ins.el.remove();
  ins = null;
}
