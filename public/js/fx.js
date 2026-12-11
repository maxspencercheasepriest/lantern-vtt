// Map effects (shared/fx.js): fire, water, smoke and magic circles that stay on a scene, and one-off bursts
// (explosion, spell, splash). The FX tool places them; everything is drawn here with canvas, from the time,
// so no state is kept per frame. Particles are "stateless": particle i's age is (time × speed + its seed) mod 1.
import { $, $$, store, call, toast, esc } from './util.js';
import { PLACED, BURSTS } from '../../shared/fx.js';

let socket, api;
const bursts = []; // { kind, x, y, r, color, t0, ms }
export const fxOpts = { kind: 'fire', size: 1, color: '', erase: false };

const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgba = (h, a) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`; };
const mix = (h1, h2, t) => { const a = hexRgb(h1), b = hexRgb(h2); return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initFx(s, mapApi) {
  socket = s; api = mapApi;
  socket.on('fx:burst', (b) => { bursts.push({ ...b, t0: performance.now(), ms: BURSTS[b.kind]?.ms || 1500 }); api.requestDraw(); });
  const box = $('#fx-opts');
  if (!box) return;
  const kinds = [...Object.entries(PLACED).map(([k, d]) => ({ k, d, placed: true })), ...Object.entries(BURSTS).map(([k, d]) => ({ k, d, placed: false }))];
  box.innerHTML = `<span class="seg fx-kinds">${kinds.map(({ k, d, placed }) => `<button data-fx="${k}" class="${placed ? 'gm-only' : ''}" title="${esc(d.name)}${placed ? ' (stays on the map)' : ' (a one-off burst)'}">${d.icon}<small>${esc(d.name)}</small></button>`).join('')}<button data-fx="erase" class="gm-only" title="Take an effect off the map: click it">⌫<small>Remove</small></button></span>
    <label class="small" title="How big, in squares across the middle">Size <input type="range" id="fx-size" min="0.5" max="8" step="0.5"></label>
    <input type="color" id="fx-color" title="Colour (spells and magic circles)">
    <button class="btn ghost small gm-only" id="fx-clear" title="Take every placed effect off this scene">Clear all</button>`;
  const pick = (k) => {
    fxOpts.erase = k === 'erase';
    if (!fxOpts.erase) {
      fxOpts.kind = k;
      const d = PLACED[k] || BURSTS[k];
      fxOpts.size = d.r * 2; fxOpts.color = d.color;
      $('#fx-size').value = fxOpts.size; $('#fx-color').value = fxOpts.color;
    }
    $$('#fx-opts [data-fx]').forEach((b) => b.classList.toggle('active', b.dataset.fx === k));
  };
  $$('#fx-opts [data-fx]').forEach((b) => (b.onclick = () => pick(b.dataset.fx)));
  $('#fx-size').oninput = (e) => { fxOpts.size = Number(e.target.value); };
  $('#fx-color').oninput = (e) => { fxOpts.color = e.target.value; };
  $('#fx-clear').onclick = () => confirm('Take every placed effect off this scene?') && call(socket, 'fx:clear', {}).catch((e) => toast(e.message, true));
  store.on('joined', () => pick(store.isGM ? 'fire' : 'spell'));
  pick('fire');
}

/** A click with the FX tool, at world point w. */
export function fxDown(w) {
  const g = store.scene?.map?.gridSize || 70;
  if (fxOpts.erase) {
    const hit = [...(store.scene?.fx || [])].reverse().find((f) => Math.hypot(f.x - w.x, f.y - w.y) <= Math.max(f.r * g, g * 0.5));
    if (hit) call(socket, 'fx:remove', { id: hit.id }).catch((e) => toast(e.message, true));
    return;
  }
  const r = fxOpts.size / 2;
  if (BURSTS[fxOpts.kind]) {
    socket.emit('fx:burst', { kind: fxOpts.kind, x: w.x, y: w.y, r, color: fxOpts.color });
    return;
  }
  if (!store.isGM) return toast('Only the GM can leave effects on the map: try Explosion, Spell or Splash', true);
  call(socket, 'fx:add', { kind: fxOpts.kind, x: w.x, y: w.y, r, color: fxOpts.color, layer: store.layer === 'gm' ? 'gm' : undefined }).catch((e) => toast(e.message, true));
}

/** Placed effects (under the tokens). Returns true while anything is moving. */
export function renderPlacedFx(ctx, z, now) {
  const list = store.scene?.fx || [];
  if (!list.length) return false;
  const g = store.scene.map.gridSize;
  const t = reduced() ? 0 : now / 1000;
  for (const f of list) {
    const R = f.r * g;
    ctx.save();
    if (f.layer === 'gm') ctx.globalAlpha = 0.55;
    if (f.kind === 'fire') drawFire(ctx, f, R, t);
    else if (f.kind === 'water') drawWater(ctx, f, R, t);
    else if (f.kind === 'smoke') drawSmoke(ctx, f, R, t);
    else if (f.kind === 'magic') drawMagic(ctx, f, R, t);
    ctx.restore();
  }
  return !reduced();
}

/** Bursts (over the tokens). Returns true while any is still playing. */
export function renderBursts(ctx, z, now) {
  if (!bursts.length) return false;
  const g = store.scene?.map?.gridSize || 70;
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    const p = (now - b.t0) / b.ms;
    if (p >= 1) { bursts.splice(i, 1); continue; }
    const R = b.r * g;
    ctx.save();
    if (b.kind === 'explosion') drawExplosion(ctx, b, R, p);
    else if (b.kind === 'spell') drawSpell(ctx, b, R, p, now / 1000);
    else drawSplash(ctx, b, R, p);
    ctx.restore();
  }
  return bursts.length > 0;
}

// ---------- placed ----------
function glow(ctx, x, y, r, color, a) {
  const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(color, a)); gr.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

function drawFire(ctx, f, R, t) {
  const flick = 0.85 + 0.15 * Math.sin(t * 9 + f.x) * Math.sin(t * 13.7 + f.y);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, f.x, f.y, R * 2.6, f.color, 0.22 * flick); // light on the floor round it
  // flame tongues: narrow at the bottom, rising, swaying and burning out from yellow to deep red
  const n = 34;
  for (let i = 0; i < n; i++) {
    const s = hash(i + 1), s2 = hash(i + 51);
    const age = (t * (1.1 + s * 0.9) + s2) % 1;
    const sx = (s - 0.5) * R * 1.1;
    const x = f.x + sx * (1 - age * 0.75) + Math.sin(t * 7 + i * 1.7) * R * 0.12 * age;
    const y = f.y + R * 0.5 - age * R * (1.6 + s2 * 0.9);
    const size = R * (0.34 - age * 0.26) * (0.7 + s2 * 0.5);
    const col = age < 0.2 ? mix('#fff0a0', '#ffb52e', age / 0.2) : age < 0.55 ? mix('#ffb52e', f.color, (age - 0.2) / 0.35) : mix(f.color, '#a8180f', (age - 0.55) / 0.45);
    glow(ctx, x, y, Math.max(1, size), col, (1 - age) * 0.5);
  }
  glow(ctx, f.x, f.y + R * 0.35, R * 0.45, '#fff2b8', 0.35 * flick); // the hot heart, low down
  // sparks
  for (let i = 0; i < 6; i++) {
    const s = hash(i + 200), age = (t * (0.5 + s * 0.5) + hash(i + 300)) % 1;
    const x = f.x + (s - 0.5) * R + Math.sin(t * 4 + i * 2) * R * 0.3 * age, y = f.y - age * R * 2.8;
    ctx.fillStyle = rgba('#ffd27a', 1 - age); ctx.beginPath(); ctx.arc(x, y, Math.max(0.8, R * 0.03), 0, Math.PI * 2); ctx.fill();
  }
}

function drawWater(ctx, f, R, t) {
  ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, Math.PI * 2); ctx.clip();
  const gr = ctx.createRadialGradient(f.x, f.y, R * 0.1, f.x, f.y, R);
  gr.addColorStop(0, rgba(mix(f.color, '#06213f', 0.35), 0.78)); gr.addColorStop(1, rgba(f.color, 0.55));
  ctx.fillStyle = gr; ctx.fillRect(f.x - R, f.y - R, R * 2, R * 2);
  // moving light on the surface
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineWidth = Math.max(1, R * 0.025);
  for (let k = 0; k < 9; k++) {
    const yy = f.y - R + (k + 0.5) * (R * 2 / 9);
    ctx.strokeStyle = rgba('#cfe8ff', 0.16);
    ctx.beginPath();
    for (let x = -R; x <= R; x += R / 16) {
      const y = yy + Math.sin(x / R * 6 + t * 1.6 + k * 1.3) * R * 0.04 + Math.sin(x / R * 13 - t * 2.3 + k) * R * 0.015;
      x === -R ? ctx.moveTo(f.x + x, y) : ctx.lineTo(f.x + x, y);
    }
    ctx.stroke();
  }
  // ripples
  for (let i = 0; i < 3; i++) {
    const s = hash(i + 7), age = (t * 0.35 + s) % 1;
    const cx = f.x + (hash(i + Math.floor(t * 0.35 + s) * 13) - 0.5) * R, cy = f.y + (hash(i + 40 + Math.floor(t * 0.35 + s) * 7) - 0.5) * R;
    ctx.strokeStyle = rgba('#e6f4ff', (1 - age) * 0.45);
    ctx.beginPath(); ctx.ellipse(cx, cy, age * R * 0.45, age * R * 0.3, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = rgba('#d8ecff', 0.35); ctx.lineWidth = Math.max(1.5, R * 0.04);
  ctx.beginPath(); ctx.arc(f.x, f.y, R - ctx.lineWidth / 2, 0, Math.PI * 2); ctx.stroke();
}

function drawSmoke(ctx, f, R, t) {
  for (let i = 0; i < 14; i++) {
    const s = hash(i + 11), age = (t * (0.12 + s * 0.08) + hash(i + 90)) % 1;
    const x = f.x + (s - 0.5) * R * 1.2 + Math.sin(t * 0.7 + i) * R * 0.35 * age;
    const y = f.y + R * 0.3 - age * R * 1.6;
    const size = R * (0.35 + age * 0.75);
    glow(ctx, x, y, size, f.color, Math.sin(age * Math.PI) * 0.38);
  }
}

function drawMagic(ctx, f, R, t) {
  ctx.globalCompositeOperation = 'lighter';
  const pulse = 0.75 + 0.25 * Math.sin(t * 2.2);
  glow(ctx, f.x, f.y, R * 1.3, f.color, 0.25 * pulse);
  ctx.strokeStyle = rgba(f.color, 0.85 * pulse); ctx.lineWidth = Math.max(1.5, R * 0.035);
  for (const k of [1, 0.78]) { ctx.beginPath(); ctx.arc(f.x, f.y, R * k, 0, Math.PI * 2); ctx.stroke(); }
  // a turning star and our own made-up marks between the rings
  ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(t * 0.35);
  ctx.beginPath();
  for (let i = 0; i <= 5; i++) { const a = (i * 2 * Math.PI * 2) / 5 - Math.PI / 2; const x = Math.cos(a) * R * 0.74, y = Math.sin(a) * R * 0.74; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.stroke();
  ctx.rotate(-t * 0.8);
  for (let i = 0; i < 16; i++) {
    ctx.rotate((Math.PI * 2) / 16);
    const h = hash(i + 5);
    ctx.beginPath(); ctx.moveTo(R * 0.82, -R * 0.03); ctx.lineTo(R * (0.86 + h * 0.08), 0); ctx.lineTo(R * 0.82, R * 0.03 * (h > 0.5 ? 1 : -1)); ctx.stroke();
  }
  ctx.restore();
  // motes rising
  for (let i = 0; i < 10; i++) {
    const s = hash(i + 70), age = (t * 0.4 + s) % 1, a = s * Math.PI * 2;
    ctx.fillStyle = rgba(mix(f.color, '#ffffff', 0.5), Math.sin(age * Math.PI));
    ctx.beginPath(); ctx.arc(f.x + Math.cos(a) * R * 0.85, f.y + Math.sin(a) * R * 0.85 - age * R * 0.6, Math.max(0.8, R * 0.03), 0, Math.PI * 2); ctx.fill();
  }
}

// ---------- bursts ----------
function drawExplosion(ctx, b, R, p) {
  const e = 1 - (1 - p) ** 3;
  ctx.globalCompositeOperation = 'lighter';
  if (p < 0.15) glow(ctx, b.x, b.y, R * 3, '#ffffff', (1 - p / 0.15) * 0.9); // the flash
  glow(ctx, b.x, b.y, R * (0.6 + e * 1.2), b.color, (1 - p) * 0.9);
  glow(ctx, b.x, b.y, R * (0.3 + e * 0.7), '#fff1a8', Math.max(0, 1 - p * 1.8) * 0.9);
  for (let i = 0; i < 40; i++) {
    const a = hash(i + 3) * Math.PI * 2, sp = 0.6 + hash(i + 33) * 0.9, d = e * R * 1.8 * sp;
    const col = mix('#ffe27a', b.color, Math.min(1, p * 2));
    glow(ctx, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, R * (0.25 + 0.2 * hash(i)) * (1 - p * 0.6), col, (1 - p) * 0.7);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = rgba('#ffffff', (1 - p) * 0.6); ctx.lineWidth = Math.max(2, R * 0.06 * (1 - p));
  ctx.beginPath(); ctx.arc(b.x, b.y, R * (0.3 + e * 2.4), 0, Math.PI * 2); ctx.stroke(); // shock wave
  if (p > 0.35) for (let i = 0; i < 10; i++) { // smoke left behind
    const a = hash(i + 61) * Math.PI * 2, q = (p - 0.35) / 0.65;
    glow(ctx, b.x + Math.cos(a) * R * 0.9 * q, b.y + Math.sin(a) * R * 0.9 * q - q * R * 0.5, R * (0.4 + q * 0.6), '#3b3b40', Math.sin(q * Math.PI) * 0.5);
  }
}

function drawSpell(ctx, b, R, p, t) {
  ctx.globalCompositeOperation = 'lighter';
  const gather = Math.min(1, p / 0.45), out = Math.max(0, (p - 0.45) / 0.55);
  for (let i = 0; i < 28; i++) { // sparks drawn in…
    const a = hash(i + 9) * Math.PI * 2 + t * 2, d = R * 1.8 * (1 - gather) * (0.6 + hash(i + 19) * 0.6);
    ctx.fillStyle = rgba(mix(b.color, '#ffffff', 0.5), (1 - out) * 0.95);
    ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, Math.max(1, R * 0.05), 0, Math.PI * 2); ctx.fill();
  }
  glow(ctx, b.x, b.y, R * (0.4 + gather * 0.8), b.color, gather * (1 - out) * 0.8);
  if (out > 0) { // …then a ring and a flash going out
    glow(ctx, b.x, b.y, R * (1 + out * 1.5), mix(b.color, '#ffffff', 0.3), (1 - out) * 0.6);
    ctx.strokeStyle = rgba(b.color, 1 - out); ctx.lineWidth = Math.max(2, R * 0.08 * (1 - out));
    ctx.beginPath(); ctx.arc(b.x, b.y, R * (0.4 + out * 1.8), 0, Math.PI * 2); ctx.stroke();
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(out * 2);
    ctx.strokeStyle = rgba('#ffffff', (1 - out) * 0.8); ctx.lineWidth = Math.max(1, R * 0.03);
    for (let i = 0; i < 6; i++) { ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(R * 0.3, 0); ctx.lineTo(R * (0.6 + out * 1.4), 0); ctx.stroke(); }
    ctx.restore();
  }
}

function drawSplash(ctx, b, R, p) {
  const e = 1 - (1 - p) ** 2;
  for (const k of [0, 0.25]) {
    const q = Math.max(0, e - k);
    ctx.strokeStyle = rgba('#d8eeff', (1 - p) * 0.7); ctx.lineWidth = Math.max(1.5, R * 0.05 * (1 - p));
    ctx.beginPath(); ctx.ellipse(b.x, b.y, R * q * 1.6, R * q * 1.1, 0, 0, Math.PI * 2); ctx.stroke();
  }
  glow(ctx, b.x, b.y, R * (0.5 + e * 0.8), b.color, (1 - p) * 0.6);
  for (let i = 0; i < 24; i++) { // drops thrown up and out
    const a = hash(i + 17) * Math.PI * 2, sp = 0.5 + hash(i + 27) * 0.9;
    const d = e * R * 1.5 * sp, up = Math.sin(p * Math.PI) * R * 0.6 * sp;
    ctx.fillStyle = rgba(mix(b.color, '#ffffff', 0.45), 1 - p);
    ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d * 0.7 - up, Math.max(1, R * 0.045), 0, Math.PI * 2); ctx.fill();
  }
}
