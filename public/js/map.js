import { serverUrl } from './net.js';
import { store, $, $$, call, toast, uploadImage, imageSize } from './util.js';
import * as V from '/shared/vision.js';
import { initFx, fxDown, renderPlacedFx, renderBursts } from './fx.js';
import { initDraw, drawDown, drawMove, drawUp, renderDrawings, cancelDraw } from './draw.js';
import { paintRoof } from './roofs.js';
import { initZones, zoneDown, zoneMove, zoneUp, renderZones, showOpts as showZoneOpts } from './zones.js';
import { initSight, computeViews, renderSightFog, renderWalls, tokenShown, seeingAsPlayer, sightOn, doorAt, toggleDoor, wallDown, wallMove, wallUp, wallHover, endChain, chaining } from './sight.js';

const images = new Map();
function img(url) {
  if (!url) return null;
  let i = images.get(url);
  if (!i) {
    i = new Image();
    i.onload = () => requestDraw();
    i.src = serverUrl(url);
    images.set(url, i);
  }
  return i.complete && i.naturalWidth ? i : null;
}

let canvas, ctx, socket, onTokenOpen;
let dpr = 1;
const view = { x: 40, y: 60, zoom: 0.6 }; // screen = world * zoom + (x, y)
let tool = 'select';
let selectedId = null;
// The GM's map layers, bottom to top: 'map' = the floor (scenery under everything), 'room' = a building's insides,
// 'tokens' = the usual, 'roof' = roofs over the rooms (drawn over the tokens until lifted), 'gm' = only the GM
// sees it; Walls is the Walls tool. You can only pick up things on the layer you're working on.
let layer = (() => { try { const l = localStorage.getItem('lantern.layer'); return V.LAYERS.includes(l) ? l : 'tokens'; } catch { return 'tokens'; } })();
store.layer = layer;
export const getLayer = () => (store.isGM ? layer : 'tokens');
export function setLayer(l) {
  if (l === 'walls') { setTool('walls'); return; }
  if (!V.LAYERS.includes(l)) return;
  layer = l; store.layer = l;
  try { localStorage.setItem('lantern.layer', l); } catch {}
  if (tool === 'walls') setTool('select');
  const t = tokens().find((x) => x.id === selectedId);
  if (t && V.layerOf(t) !== l) selectedId = null;
  showLayer();
  requestDraw();
}
function showLayer() {
  const on = tool === 'walls' ? 'walls' : layer;
  $$('#layer-bar [data-layer]').forEach((b) => b.classList.toggle('active', b.dataset.layer === on));
  document.body.dataset.layer = store.isGM ? on : '';
  const ro = $('#roof-opts');
  if (ro) {
    ro.hidden = !(store.isGM && on === 'roof' && tool === 'select');
    const auto = $('#roof-auto');
    if (auto) auto.checked = store.scene?.roofAuto !== false;
  }
}
// the layer keys: 1 Floor, 2 Room, 3 Tokens, 4 Roof, 5 GM, 6 Walls
const LAYER_KEYS = ['map', 'room', 'tokens', 'roof', 'gm', 'walls'];
let action = null; // current pointer action
let measure = null; // { a: {x,y}, b: {x,y}, until }
const pings = [];
let fogCanvas = null, fogKey = '';
let spaceHeld = false;
let fitted = false;

// 3D dice: tokens being knocked about are drawn by the dice layer for a moment, not here
const diceHidden = new Set();
export function setDiceHidden(ids, on) { for (const id of ids) on ? diceHidden.add(id) : diceHidden.delete(id); requestDraw(); }
/** Where the map is on screen and how it's zoomed (screen = world * zoom + x/y, relative to the canvas). */
// the table display sets the view itself (true size, from its calibration), and nobody pans or zooms it
let viewLock = null;
export function lockView(fn) { viewLock = fn; requestDraw(); }
let frameDrag = null; // the GM dragging the table display's frame: { dx, dy, x, y }
export function mapView() { return canvas ? { ...view, rect: canvas.getBoundingClientRect() } : null; }
/** Could this person see the token right now (not hidden, not under fog)? */
export function tokenVisible(id) {
  const t = tokens().find((x) => x.id === id), m = map();
  if (!t || !m) return false;
  if (!tokenShown(t, lastViews, m.gridSize)) return false;
  if (m && store.scene.fog.mode === 'manual' && !store.isGM) {
    const fc = buildFog(m, store.scene.fog), k = fc.scale;
    const half = (t.size * m.gridSize) / 2;
    try {
      const a = fc.getContext('2d').getImageData(Math.floor((t.x + half) * k), Math.floor((t.y + half) * k), 1, 1).data[3];
      if (a > 128) return false;
    } catch { /* outside the map */ }
  }
  return true;
}
let viewTimer = null, lastViewKey = '';
function reportView() {
  clearTimeout(viewTimer);
  viewTimer = setTimeout(() => {
    if (!canvas || !socket) return;
    const w = canvas.clientWidth / view.zoom, h = canvas.clientHeight / view.zoom;
    const v = { x: Math.round(-view.x / view.zoom), y: Math.round(-view.y / view.zoom), w: Math.round(w), h: Math.round(h) };
    const key = JSON.stringify(v);
    if (key !== lastViewKey) { lastViewKey = key; socket.emit('dice:view', v); }
  }, 400);
}

/** Security on a generated map: the GM sees every device; players see the cameras they've hacked into. */
function renderDevices(ctx, z) {
  const sc = store.scene;
  if (!sc?.devices?.length) return;
  const COL = { camera: '#4cf2ff', lock: '#ffb43b', alarm: '#ff3b3b', turret: '#ff3bd4' };
  const ICON = { camera: '◉', lock: '🔒', alarm: '!', turret: '⌖' };
  for (const d of sc.devices) {
    if (d.type === 'turret') continue; // a turret is a token
    const hacked = d.state === 'looped' || d.state === 'unlocked' || d.state === 'disarmed';
    const dead = d.state === 'dark';
    const col = hacked ? '#3dff8a' : dead ? '#666' : COL[d.type];
    const rad = 9 / z;
    ctx.save();
    if (d.type === 'camera' && store.isGM && !dead) {
      ctx.globalAlpha = 0.12; ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.arc(d.x, d.y, (d.range || 8) * (sc.map.gridSize || 70), (d.dir || 0) - 0.65, (d.dir || 0) + 0.65); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (d.type === 'lock') { ctx.restore(); continue; } // the door itself shows locked or not
    ctx.shadowColor = col; ctx.shadowBlur = 8;
    ctx.fillStyle = '#0d0f14'; ctx.strokeStyle = col; ctx.lineWidth = 2 / z;
    ctx.beginPath(); ctx.arc(d.x, d.y, rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = col; ctx.font = `${12 / z}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(ICON[d.type], d.x, d.y + 0.5 / z);
    ctx.restore();
  }
}

const toWorld = (sx, sy) => ({ x: (sx - view.x) / view.zoom, y: (sy - view.y) / view.zoom });
const map = () => store.scene?.map;
const tokens = () => store.scene?.tokens || [];
const canMove = (t) => store.isGM || (!t.locked && (t.owners || []).some((o) => o === '*' || o === store.me));

export function initMap(s, opts) {
  socket = s;
  onTokenOpen = opts.onTokenOpen;
  canvas = $('#map');
  ctx = canvas.getContext('2d');
  new ResizeObserver(resize).observe(canvas);
  resize();

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('dblclick', dbl);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', wheel, { passive: false });
  // Safari on a Mac: a trackpad pinch arrives as "gesture" events, not ctrl+wheel, and if nothing stops it
  // Safari zooms the whole page (the map, chat and buttons all blow up). Pinch zooms the map instead,
  // and is ignored over the rest of the page, so the layout never gets stuck zoomed in.
  let gScale = 1;
  const onMap = (e) => e.target === canvas || canvas.contains(e.target);
  document.addEventListener('gesturestart', (e) => { e.preventDefault(); gScale = 1; }, { passive: false });
  document.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    if (!onMap(e) || !e.scale) return;
    const r = canvas.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, e.scale / gScale);
    gScale = e.scale;
  }, { passive: false });
  document.addEventListener('gestureend', (e) => e.preventDefault(), { passive: false });
  // drop a character sheet from the Sheets tab onto the map: a token linked to it
  canvas.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types?.includes('application/x-lantern-sheet')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
    else if (store.isGM && getLayer() !== 'tokens' && e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; }
  });
  canvas.addEventListener('drop', (e) => {
    const id = e.dataTransfer?.getData('application/x-lantern-sheet');
    if (!id && store.isGM && getLayer() !== 'tokens' && e.dataTransfer?.files?.length) {
      // pictures dropped on the map while on the Map or GM layer: scenery / GM-only tokens there
      // (on the token layer they still make new scenes, scenes.js)
      const files = [...e.dataTransfer.files].filter((f) => /^image\//.test(f.type));
      if (!files.length) return;
      e.preventDefault(); e.stopPropagation();
      const { sx, sy } = local(e);
      dropPictures(files, toWorld(sx, sy));
      return;
    }
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    const { sx, sy } = local(e);
    placeSheet(id, toWorld(sx, sy));
  });

  $$('#toolbar [data-tool]').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
  $$('#layer-bar [data-layer]').forEach((b) => (b.onclick = () => setLayer(b.dataset.layer)));
  const roofsSet = (lifted) => call(socket, 'roofs:set', { lifted })
    .then((r) => toast(r?.count ? (lifted ? 'Roofs off: everyone sees inside' : 'Roofs back on') : 'No roofs on this scene yet: drag on the map to add one'))
    .catch((er) => toast(er.message, true));
  if ($('#roofs-off')) $('#roofs-off').onclick = () => roofsSet(true);
  if ($('#roofs-on')) $('#roofs-on').onclick = () => roofsSet(false);
  if ($('#roof-auto')) $('#roof-auto').onchange = (e) => call(socket, 'scene:update', { id: store.scene?.id, roofAuto: e.target.checked }).catch((er) => toast(er.message, true));
  showLayer();
  const mapApi = { zoom: () => view.zoom, requestDraw, toScreen: (x, y) => ({ x: x * view.zoom + view.x, y: y * view.zoom + view.y }) };
  window.__lantern_view = () => ({ ...view }); // read-only, for automated tests
  initDraw(s, mapApi);
  initFx(s, mapApi);
  initZones(s, requestDraw);
  initSight(s, mapApi);
  $('#fog-undo').onclick = () => call(socket, 'fog:set', { undo: true }).catch((e) => toast(e.message, true));
  $('#zoom-in').onclick = () => zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1.25);
  $('#zoom-out').onclick = () => zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 0.8);
  $('#zoom-fit').onclick = fit;

  addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (e.code === 'Space') { spaceHeld = true; canvas.style.cursor = 'grab'; e.preventDefault(); return; }
    if (e.key === 'Escape') { endChain(); return; }
    const keys = { v: 'select', m: 'measure', p: 'ping', d: 'draw', w: 'walls', r: 'reveal', h: 'hide', f: 'fx' };
    const k = e.key.toLowerCase();
    if (keys[k] && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if ((k === 'r' || k === 'h' || k === 'w') && !store.isGM) return;
      setTool(keys[k]);
    }
    if (store.isGM && !e.ctrlKey && !e.metaKey && !e.altKey && /^Digit[1-6]$/.test(e.code)) setLayer(LAYER_KEYS[Number(e.code.slice(5)) - 1]);
    if ((e.key === 'Delete' || e.key === 'Backspace') && store.isGM && selectedId) {
      const t = tokens().find((x) => x.id === selectedId);
      if (t && confirm(`Delete token "${t.label || 'unnamed'}"?`)) call(socket, 'token:remove', { id: t.id }).catch((er) => toast(er.message, true));
    }
  });
  addEventListener('keyup', (e) => { if (e.code === 'Space') { spaceHeld = false; canvas.style.cursor = ''; } });

  let lastMapKey = '';
  store.on('scene', () => {
    const m = store.scene?.map;
    const key = m ? `${m.image}|${m.width}x${m.height}` : '';
    if (m && (!fitted || key !== lastMapKey)) { fitted = true; fit(); } // new map: frame it
    lastMapKey = key;
    showLayer();
    requestDraw();
  });
  store.on('ping', (p) => { pings.push({ ...p, t0: performance.now() }); requestDraw(); });
}

export const getSelectedTokenId = () => selectedId;

async function dropPictures(files, at) {
  const g = map().gridSize;
  let dx = 0;
  for (const f of files.slice(0, 20)) {
    try {
      const image = await uploadImage(f);
      const l = getLayer();
      let size = 1;
      if (V.SCENERY.includes(l)) { const sz = await imageSize(image).catch(() => null); if (sz?.width) size = Math.max(0.25, Math.min(40, Math.round((sz.width / g) * 4) / 4)); }
      const t = { size };
      const pos = V.SCENERY.includes(l) ? { x: at.x + dx, y: at.y } : snapToken(t, at.x + dx - (size * g) / 2, at.y - (size * g) / 2);
      await call(socket, 'token:add', { ...pos, size, image, label: V.SCENERY.includes(l) ? '' : f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').slice(0, 40), color: '#5b616b', owners: [], layer: l });
      dx += size * g + g * 0.25;
    } catch (er) { toast(er.message, true); }
  }
}

/** Put a token for a character sheet on the map, centred on `at` (or the middle of the view). */
export async function placeSheet(sheetId, at) {
  if (!store.scene) return;
  const { sheetBar } = await import('./sheets.js');
  const m = map(), g = m.gridSize;
  const c = at || viewCenter();
  const t = { size: 1 };
  const pos = snapToken(t, c.x - g / 2, c.y - g / 2);
  try {
    await call(socket, 'token:from-sheet', { sheetId, x: pos.x, y: pos.y, size: 1, bar: sheetBar(sheetId), layer: getLayer() });
  } catch (e) { toast(e.message, true); }
}

export function setTool(t) {
  if (tool === 'walls' && t !== 'walls') endChain();
  tool = t;
  showLayer();
  $$('#toolbar [data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
  $('#draw-opts').hidden = t !== 'draw';
  $('#wall-opts').hidden = t !== 'walls';
  $('#fx-opts').hidden = t !== 'fx';
  const zo = $('#zone-opts');
  if (zo) { zo.hidden = t !== 'zone'; if (t === 'zone') showZoneOpts(); }
  canvas.style.cursor = t === 'select' ? '' : 'crosshair';
  requestDraw();
}

export function viewCenter() {
  return toWorld(canvas.clientWidth / 2, canvas.clientHeight / 2);
}

export function fit() {
  const m = map();
  if (!m) return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  view.zoom = Math.min(w / m.width, h / m.height) * 0.92;
  view.x = (w - m.width * view.zoom) / 2;
  view.y = (h - m.height * view.zoom) / 2;
  requestDraw();
}

function resize() {
  dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
  requestDraw();
}

function zoomAt(sx, sy, factor) {
  const z = Math.min(6, Math.max(0.08, view.zoom * factor));
  const w = toWorld(sx, sy);
  view.zoom = z;
  view.x = sx - w.x * z;
  view.y = sy - w.y * z;
  requestDraw();
}

function wheel(e) {
  if (store.display) return;
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
  else { view.x -= e.deltaX; requestDraw(); }
}

function local(e) {
  const r = canvas.getBoundingClientRect();
  return { sx: e.clientX - r.left, sy: e.clientY - r.top };
}

/** Scenery (Floor, Room, Roof) keeps its picture's shape, or `rows` squares tall; everything else is a round token. */
function tokenBox(t, g) {
  const w = t.size * g;
  if (!V.isScenery(t)) return { x: t.x, y: t.y, w, h: w };
  if (t.rows) return { x: t.x, y: t.y, w, h: t.rows * g };
  const i = img(t.image);
  return { x: t.x, y: t.y, w, h: i ? (w * i.naturalHeight) / i.naturalWidth : w };
}
const centreOf = (t) => V.tokenCenter(t, map().gridSize);
/** Whose tokens lift a roof for this screen: your own (players), the party's (the GM's player view, the table display). */
function roofWatchers() {
  const party = tokens().filter((t) => V.isPlayerToken(t));
  if (store.isGM || store.display) return party;
  return party.filter((t) => (t.owners || []).some((o) => o === '*' || o === store.me));
}
/** Is this roof off on my screen? */
function roofOffHere(t, mine) {
  const g = map().gridSize;
  return V.roofOff(t, store.scene, mine, (r) => tokenBox(r, g), centreOf);
}
/** The token under a point, on the layer you're working on (players: the token layer). */
function tokenAt(wx, wy) {
  const g = map().gridSize;
  const list = tokens();
  const on = getLayer();
  for (let i = list.length - 1; i >= 0; i--) {
    const t = list[i];
    if (V.layerOf(t) !== on) continue;
    if (V.SCENERY.includes(on)) {
      const b = tokenBox(t, g);
      if (wx >= b.x && wx <= b.x + b.w && wy >= b.y && wy <= b.y + b.h) return t;
      continue;
    }
    const s = t.size * g;
    const cx = t.x + s / 2, cy = t.y + s / 2;
    if ((wx - cx) ** 2 + (wy - cy) ** 2 <= (s / 2) ** 2) return t;
  }
  return null;
}
/** Map-layer scenery snaps its corner to the grid. */
function snapCorner(x, y) {
  const m = map(), g = m.gridSize;
  return { x: Math.round((x - m.offsetX) / g) * g + m.offsetX, y: Math.round((y - m.offsetY) / g) * g + m.offsetY };
}

function snapCenter(p) {
  const m = map();
  const g = m.gridSize;
  return {
    x: Math.floor((p.x - m.offsetX) / g) * g + m.offsetX + g / 2,
    y: Math.floor((p.y - m.offsetY) / g) * g + m.offsetY + g / 2,
  };
}

// Snap a token's top-left so it sits neatly on the grid.
// Odd-sized tokens centre on a cell, even-sized ones on a grid intersection; tiny tokens use a sub-grid.
export function snapToken(t, x, y) {
  const m = map(), g = m.gridSize;
  if (t.size < 1) {
    const step = g * t.size;
    return {
      x: Math.round((x - m.offsetX) / step) * step + m.offsetX,
      y: Math.round((y - m.offsetY) / step) * step + m.offsetY,
    };
  }
  const s = t.size * g;
  const align = Math.round(t.size) % 2 ? g / 2 : 0;
  const cx = Math.round((x + s / 2 - m.offsetX - align) / g) * g + m.offsetX + align;
  const cy = Math.round((y + s / 2 - m.offsetY - align) / g) * g + m.offsetY + align;
  return { x: cx - s / 2, y: cy - s / 2 };
}

// ---- touch (tablets): two fingers pinch-zoom and pan; a long press is the touch version of right-click ----
const touches = new Map(); // pointerId -> {sx, sy}
let pinch = null;
let longPress = null;
const pinchInfo = () => {
  const [a, b] = [...touches.values()];
  return { d: Math.hypot(a.sx - b.sx, a.sy - b.sy) || 1, mx: (a.sx + b.sx) / 2, my: (a.sy + b.sy) / 2 };
};
function touchDown(e) {
  if (e.pointerType !== 'touch') return false;
  const p = local(e);
  touches.set(e.pointerId, p);
  if (touches.size === 2) {
    clearTimeout(longPress?.timer); longPress = null;
    action = null; // a second finger turns whatever the first was doing into a pinch
    cancelDraw();
    const i = pinchInfo();
    pinch = { ...i, zoom: view.zoom, vx: view.x, vy: view.y };
    return true;
  }
  if (touches.size > 2) return true;
  clearTimeout(longPress?.timer);
  longPress = {
    sx: p.sx, sy: p.sy,
    timer: setTimeout(() => {
      const w = toWorld(p.sx, p.sy);
      const t = tokenAt(w.x, w.y);
      if (t && touches.size === 1) { action = null; navigator.vibrate?.(15); onTokenOpen(t); }
      longPress = null;
    }, 550),
  };
  return false;
}
function touchMove(e) {
  if (e.pointerType !== 'touch' || !touches.has(e.pointerId)) return false;
  const p = local(e);
  touches.set(e.pointerId, p);
  if (longPress && Math.hypot(p.sx - longPress.sx, p.sy - longPress.sy) > 8) { clearTimeout(longPress.timer); longPress = null; }
  if (pinch && touches.size === 2) {
    const i = pinchInfo();
    const z = Math.min(6, Math.max(0.08, pinch.zoom * (i.d / pinch.d)));
    // keep the point that was under the fingers' midpoint under it, then follow the midpoint
    const wx = (pinch.mx - pinch.vx) / pinch.zoom, wy = (pinch.my - pinch.vy) / pinch.zoom;
    view.zoom = z;
    view.x = i.mx - wx * z;
    view.y = i.my - wy * z;
    requestDraw();
    return true;
  }
  return !!pinch;
}
function touchUp(e) {
  if (e.pointerType !== 'touch') return false;
  touches.delete(e.pointerId);
  clearTimeout(longPress?.timer); longPress = null;
  if (pinch) { if (touches.size < 2) { pinch = null; action = null; } return true; }
  return false;
}

let lastMoveSent = 0;
function down(e) {
  if (store.display) return;
  if (tool === 'tableframe' && store.isGM) {
    const f = tableFrame();
    const { sx, sy } = local(e);
    const p = toWorld(sx, sy);
    if (!f) { toast('Open the table display first (Scene tab)', true); return; }
    canvas.setPointerCapture?.(e.pointerId);
    frameDrag = { dx: p.x - f.x, dy: p.y - f.y, x: f.x, y: f.y, rot: f.rot };
    return;
  }
  if (!store.scene) return;
  canvas.setPointerCapture(e.pointerId);
  if (touchDown(e)) return;
  const { sx, sy } = local(e);
  const w = toWorld(sx, sy);
  if (e.button === 2 && tool === 'walls' && chaining()) { endChain(); return; }
  if (e.button === 1 || e.button === 2 || spaceHeld) {
    const t = e.button === 2 ? tokenAt(w.x, w.y) : null;
    action = { type: 'pan', sx, sy, vx: view.x, vy: view.y, moved: false, rightToken: t };
    return;
  }
  if (e.altKey || tool === 'ping') {
    socket.emit('ping', w);
    return;
  }
  if (tool === 'measure') {
    const a = snapCenter(w);
    measure = { a, b: a };
    action = { type: 'measure' };
    requestDraw();
    return;
  }
  if ((tool === 'reveal' || tool === 'hide') && store.isGM) {
    action = { type: 'fog', mode: tool, a: w, b: w };
    return;
  }
  if (tool === 'fx') { fxDown(w); requestDraw(); return; }
  if (tool === 'zone' && store.isGM) { zoneDown(w, e.shiftKey ? w : snapCorner(w.x, w.y)); action = { type: 'zone' }; requestDraw(); return; }
  if (tool === 'draw') {
    if (drawDown(w, e)) action = { type: 'draw' };
    requestDraw();
    return;
  }
  if (tool === 'walls' && store.isGM) {
    if (wallDown(w, view.zoom, e)) action = { type: 'walls' };
    requestDraw();
    return;
  }
  // doors open and close with a click
  const door = doorAt(w, view.zoom, lastViews);
  if (door) { toggleDoor(door); return; }
  const t = tokenAt(w.x, w.y);
  selectedId = t?.id || null;
  if (!t && store.isGM && getLayer() === 'roof' && !e.shiftKey) {
    // the Roof layer: drag over a building to put a roof on it (Shift+drag pans)
    const a = snapCorner(w.x, w.y);
    roofBox = { a, b: a };
    action = { type: 'roofbox' };
    requestDraw();
    return;
  }
  if (t && canMove(t)) {
    action = { type: 'drag', id: t.id, dx: w.x - t.x, dy: w.y - t.y, x: t.x, y: t.y, moved: false, size: t.size };
  } else {
    action = { type: 'pan', sx, sy, vx: view.x, vy: view.y };
  }
  requestDraw();
}

function move(e) {
  if (frameDrag) {
    const { sx, sy } = local(e);
    const p = toWorld(sx, sy);
    frameDrag.x = p.x - frameDrag.dx; frameDrag.y = p.y - frameDrag.dy;
    requestDraw();
    return;
  }
  if (touchMove(e)) return;
  if (!action) {
    if (tool === 'walls' && chaining()) { const { sx, sy } = local(e); wallHover(toWorld(sx, sy), view.zoom, e); requestDraw(); }
    return;
  }
  const { sx, sy } = local(e);
  const w = toWorld(sx, sy);
  if (action.type === 'draw') { drawMove(w); requestDraw(); return; }
  if (action.type === 'zone') { zoneMove(e.shiftKey ? w : snapCorner(w.x, w.y)); requestDraw(); return; }
  if (action.type === 'roofbox') { roofBox.b = e.shiftKey ? w : snapCorner(w.x, w.y); requestDraw(); return; }
  if (action.type === 'walls') { wallMove(w, view.zoom, e); requestDraw(); return; }
  if (action.type === 'pan') {
    if (Math.abs(sx - action.sx) + Math.abs(sy - action.sy) > 3) action.moved = true;
    view.x = action.vx + (sx - action.sx);
    view.y = action.vy + (sy - action.sy);
  } else if (action.type === 'drag') {
    const nx = w.x - action.dx, ny = w.y - action.dy;
    // line of sight: players' tokens stop at walls and closed doors
    if (!store.isGM && sightOn()) {
      const half = (action.size * map().gridSize) / 2;
      if (V.crossesWall([action.x + half, action.y + half], [nx + half, ny + half], store.scene)) { requestDraw(); return; }
    }
    action.x = nx;
    action.y = ny;
    action.moved = true;
    const now = performance.now();
    if (now - lastMoveSent > 70) {
      lastMoveSent = now;
      socket.emit('token:move', { id: action.id, x: action.x, y: action.y });
    }
  } else if (action.type === 'measure') {
    measure.b = snapCenter(w);
  } else if (action.type === 'fog') {
    action.b = w;
  }
  requestDraw();
}

function up(e) {
  if (frameDrag) {
    const { x, y, rot } = frameDrag;
    frameDrag = null;
    call(socket, 'table:set', { sceneId: store.scene?.id, x, y, rot }).catch((er) => toast(er.message, true));
    return;
  }
  if (touchUp(e)) return;
  if (!action) return;
  const a = action;
  action = null;
  if (a.type === 'draw') { drawUp(); requestDraw(); return; }
  if (a.type === 'zone') { zoneUp(map().gridSize); requestDraw(); return; }
  if (a.type === 'roofbox') { addRoof(roofBox); roofBox = null; requestDraw(); return; }
  if (a.type === 'walls') { const { sx, sy } = local(e); wallUp(toWorld(sx, sy), view.zoom, e); requestDraw(); return; }
  if (a.type === 'pan' && !a.moved && a.rightToken && store.isGM) onTokenOpen(a.rightToken);
  if (a.type === 'drag' && a.moved) {
    const t = tokens().find((x) => x.id === a.id);
    let { x, y } = a;
    if (!e.shiftKey && t) {
      const snapped = V.isScenery(t) ? snapCorner(x, y) : snapToken(t, x, y);
      // don't let snapping nudge a token through a wall
      const half = (t.size * map().gridSize) / 2;
      if (store.isGM || !sightOn() || !V.crossesWall([a.x + half, a.y + half], [snapped.x + half, snapped.y + half], store.scene)) ({ x, y } = snapped);
    }
    if (t) { t.x = x; t.y = y; } // optimistic
    call(socket, 'token:move', { id: a.id, x, y, final: true }).catch((er) => toast(er.message, true));
  }
  if (a.type === 'measure') {
    measure.until = performance.now() + 1500;
    requestDraw();
  }
  if (a.type === 'fog') {
    const x = Math.min(a.a.x, a.b.x), y = Math.min(a.a.y, a.b.y);
    const w = Math.abs(a.b.x - a.a.x), h = Math.abs(a.b.y - a.a.y);
    if (w > 4 && h > 4) call(socket, 'fog:op', { type: a.mode, x, y, w, h }).catch((er) => toast(er.message, true));
  }
  requestDraw();
}

function dbl(e) {
  if (store.display) return;
  if (tool === 'walls') { endChain(); return; }
  const { sx, sy } = local(e);
  const w = toWorld(sx, sy);
  const t = tokenAt(w.x, w.y);
  // the Roof layer: double-click a roof to take it off or put it back (right-click for its settings)
  if (t && store.isGM && V.layerOf(t) === 'roof') { liftRoof(t, !t.lifted); return; }
  if (t) onTokenOpen(t);
}

/** Take a roof off (players see the rooms under it) or put it back. */
export function liftRoof(t, lifted) {
  t.lifted = lifted; requestDraw(); // optimistic
  call(socket, 'token:update', { id: t.id, patch: { lifted } })
    .then(() => toast(lifted ? 'Roof off: everyone sees inside' : 'Roof back on'))
    .catch((er) => toast(er.message, true));
}

/** A new roof (no picture: drawn in code) over a box dragged out on the Roof layer. */
function addRoof(box) {
  const g = map().gridSize;
  const x = Math.min(box.a.x, box.b.x), y = Math.min(box.a.y, box.b.y);
  const w = Math.abs(box.b.x - box.a.x), h = Math.abs(box.b.y - box.a.y);
  if (w < g * 0.5 || h < g * 0.5) { toast('Drag over a building to put a roof on it (double-click a roof to take it off)'); return; }
  const size = Math.min(40, Math.round((w / g) * 4) / 4), rows = Math.min(40, Math.round((h / g) * 4) / 4);
  call(socket, 'token:add', { x, y, size, rows, label: '', color: '#8a5a44', owners: [], layer: 'roof', image: null })
    .catch((er) => toast(er.message, true));
}

// ---------- drawing ----------
let drawQueued = false;
export function requestDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(draw);
}

let lastViews = [];
function buildFog(m, fog) {
  const key = `${m.width}x${m.height}:${fog.ops.length}:${JSON.stringify(fog.ops.slice(-3))}`;
  if (key === fogKey && fogCanvas) return fogCanvas;
  fogKey = key;
  const scale = Math.min(1, 2048 / Math.max(m.width, m.height)); // fog doesn't need full resolution
  fogCanvas = fogCanvas || document.createElement('canvas');
  fogCanvas.width = Math.ceil(m.width * scale);
  fogCanvas.height = Math.ceil(m.height * scale);
  fogCanvas.scale = scale;
  const f = fogCanvas.getContext('2d');
  f.globalCompositeOperation = 'source-over';
  f.fillStyle = '#050507';
  f.fillRect(0, 0, fogCanvas.width, fogCanvas.height);
  for (const op of fog.ops) {
    f.globalCompositeOperation = op.type === 'reveal' ? 'destination-out' : 'source-over';
    if (op.poly) {
      f.beginPath();
      f.moveTo(op.poly[0] * scale, op.poly[1] * scale);
      for (let i = 2; i + 1 < op.poly.length; i += 2) f.lineTo(op.poly[i] * scale, op.poly[i + 1] * scale);
      f.closePath();
      f.fill();
    } else f.fillRect(op.x * scale, op.y * scale, op.w * scale, op.h * scale);
  }
  return fogCanvas;
}

/** The party's tokens under a roof that's still on (on this screen): a dashed ring over the roof, so nobody is lost. */
function drawPartyUnderRoofs(mine) {
  const g = map().gridSize, z = view.zoom;
  const roofs = tokens().filter((t) => V.layerOf(t) === 'roof' && !(store.isGM && t.lifted));
  if (!roofs.length) return;
  for (const t of tokens()) {
    if (!V.isPlayerToken(t) || V.secretToken(t) || diceHidden.has(t.id)) continue;
    const pos = action?.type === 'drag' && action.id === t.id ? action : t;
    const [cx, cy] = V.tokenCenter({ ...t, x: pos.x, y: pos.y }, g);
    if (!roofs.some((r) => !roofOffHere(r, mine) && V.inBox(cx, cy, tokenBox(r, g)))) continue;
    const r = (t.size * g) / 2;
    ctx.save();
    ctx.lineWidth = Math.max(2 / z, r * 0.08);
    ctx.strokeStyle = t.color || '#f3c26b';
    ctx.setLineDash([r * 0.25, r * 0.18]);
    ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.9, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}

let roofBox = null; // a roof being dragged out on the Roof layer: { a, b }

function draw() {
  drawQueued = false;
  const W = canvas.width, H = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const m = map();
  if (!m) return;
  if (viewLock) Object.assign(view, viewLock(canvas.clientWidth, canvas.clientHeight, m));
  ctx.setTransform(dpr * view.zoom, 0, 0, dpr * view.zoom, dpr * view.x, dpr * view.y);
  const z = view.zoom;
  reportView();

  // map
  const mi = img(m.image);
  if (mi) ctx.drawImage(mi, 0, 0, m.width, m.height);
  else {
    ctx.fillStyle = '#1b1b1f';
    ctx.fillRect(0, 0, m.width, m.height);
  }

  // grid
  if (m.showGrid && m.gridOpacity > 0) {
    ctx.save();
    ctx.globalAlpha = mi ? m.gridOpacity : Math.max(m.gridOpacity, 0.25);
    ctx.strokeStyle = mi ? m.gridColor : '#55555f';
    ctx.lineWidth = 1 / z;
    ctx.beginPath();
    const g = m.gridSize;
    const ox = ((m.offsetX % g) + g) % g, oy = ((m.offsetY % g) + g) % g;
    for (let x = ox; x <= m.width; x += g) { ctx.moveTo(x, 0); ctx.lineTo(x, m.height); }
    for (let y = oy; y <= m.height; y += g) { ctx.moveTo(0, y); ctx.lineTo(m.width, y); }
    ctx.stroke();
    ctx.restore();
  }

  // scenery pictures: the Floor layer, then the Room layer, under the drawings and tokens
  const g0 = m.gridSize;
  const working = store.isGM && tool !== 'walls' ? layer : null; // the GM's layer (none while drawing walls)
  const mine = roofWatchers();
  const drawScenery = (which) => {
    for (const t of tokens()) {
      if (V.layerOf(t) !== which || diceHidden.has(t.id)) continue;
      const pos = action?.type === 'drag' && action.id === t.id ? action : t;
      const b = tokenBox({ ...t, x: pos.x, y: pos.y }, g0);
      const ti = img(t.image);
      let off = false;
      if (which === 'roof') {
        off = roofOffHere(t, mine);
        if (!store.isGM && off) continue;
      }
      ctx.save();
      if (which === 'roof' && store.isGM) {
        // the GM sees through a roof that's off (faint), and through every roof while working underneath it
        if (t.lifted) ctx.globalAlpha = working === 'roof' ? 0.3 : 0.12;
        else if (working === 'map' || working === 'room') ctx.globalAlpha = 0.2;
        else if (off) ctx.globalAlpha = 0.55; // off for a player inside: you see what they see
      } else if (which !== 'roof' && working && working !== which) ctx.globalAlpha = 0.95;
      if (ti) ctx.drawImage(ti, b.x, b.y, b.w, b.h);
      else if (which === 'roof') { ctx.shadowColor = '#000a'; ctx.shadowBlur = g0 * 0.25 * z * dpr; paintRoof(ctx, t, b, g0); ctx.shadowBlur = 0; }
      else { ctx.fillStyle = `${t.color || '#5b616b'}cc`; ctx.fillRect(b.x, b.y, b.w, b.h); }
      if (working === which) {
        ctx.globalAlpha = 1;
        ctx.lineWidth = Math.max(1.5 / z, 1);
        ctx.strokeStyle = t.id === selectedId ? '#f3c26b' : which === 'roof' && t.lifted ? '#e8a33d' : '#ffffff55';
        ctx.setLineDash(t.id === selectedId ? [] : [6 / z, 4 / z]);
        ctx.strokeRect(b.x, b.y, b.w, b.h);
        if (which === 'roof' && t.lifted) {
          const fs = Math.max(11 / z, g0 * 0.2);
          ctx.font = `600 ${fs}px "IBM Plex Sans", sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
          ctx.fillStyle = '#e8a33d'; ctx.fillText('Roof off', b.x + fs * 0.4, b.y + fs * 0.3);
        }
      }
      ctx.restore();
    }
  };
  drawScenery('map');
  drawScenery('room');

  // drawings sit on the map, under the tokens
  renderDrawings(ctx, z);

  // fire, water, smoke, magic circles left on the scene (fx.js): under the tokens
  const fxMoving = renderPlacedFx(ctx, z, performance.now());

  // what the party can see (line of sight)
  const views = computeViews(action?.type === 'drag' ? action : null);
  lastViews = views;

  // tokens
  const g = m.gridSize;
  const c = store.combat;
  const turnToken = c?.active && c.turn >= 0 ? c.entries[c.turn]?.tokenId : null;
  // the token layer, then roofs, then the GM layer on top (faint while the GM works on another layer)
  const drawTokens = (list) => { for (const t of list) {
    const pos = action?.type === 'drag' && action.id === t.id ? action : t;
    if (diceHidden.has(t.id)) continue;
    const gmLayer = V.layerOf(t) === 'gm';
    if (!tokenShown({ ...t, x: pos.x, y: pos.y }, views, g)) continue;
    const s = t.size * g;
    const cx = pos.x + s / 2, cy = pos.y + s / 2, r = s / 2;
    ctx.save();
    if (t.hidden) ctx.globalAlpha = 0.5;
    if (gmLayer) ctx.globalAlpha = layer === 'gm' && tool !== 'walls' ? 0.8 : 0.35;
    else if (store.isGM && (layer === 'map' || layer === 'room') && tool !== 'walls') ctx.globalAlpha *= 0.45;
    const fallen = typeof t.fallen === 'number' && !(action?.type === 'drag' && action.id === t.id);
    if (fallen) {
      // knocked over by the dice: lying on its side, pointing the way it fell
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(t.fallen); ctx.scale(0.5, 1); ctx.translate(-cx, -cy);
    }
    const ti = img(t.image);
    // a token designer token brings its own rim: the whole picture, no colour disc round it
    const framed = t.framed && ti;
    ctx.shadowColor = '#000a';
    ctx.shadowBlur = s * 0.08 * z * dpr;
    ctx.beginPath();
    ctx.arc(cx, cy, r * (framed ? 0.97 : 0.94), 0, Math.PI * 2);
    ctx.fillStyle = framed ? '#000' : t.color || '#c0392b';
    ctx.fill();
    ctx.shadowBlur = 0;
    if (framed) {
      ctx.drawImage(ti, cx - r, cy - r, r * 2, r * 2);
    } else if (ti) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.86, 0, Math.PI * 2);
      ctx.clip();
      const d = s * 0.86; // clip diameter; scale image to cover it
      const k = Math.max(d / ti.naturalWidth, d / ti.naturalHeight);
      const iw = ti.naturalWidth * k, ih = ti.naturalHeight * k;
      ctx.drawImage(ti, cx - iw / 2, cy - ih / 2, iw, ih);
      ctx.restore();
    } else {
      ctx.fillStyle = '#fff';
      ctx.font = `600 ${s * 0.36}px "IBM Plex Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initials(t.label), cx, cy + s * 0.02);
    }
    if (t.id === turnToken) {
      // whose turn it is in combat
      ctx.save();
      ctx.lineWidth = Math.max(3 / z, s * 0.07);
      ctx.strokeStyle = '#e8a33d';
      ctx.shadowColor = '#e8a33d';
      ctx.shadowBlur = s * 0.3 * z * dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.08, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (!framed || t.id === selectedId || t.hidden || gmLayer) {
      ctx.lineWidth = Math.max(2 / z, s * 0.04);
      ctx.strokeStyle = t.id === selectedId ? '#f3c26b' : gmLayer ? '#b58cff' : '#0009';
      if (t.hidden || gmLayer) ctx.setLineDash([s * 0.08, s * 0.06]);
      ctx.beginPath();
      ctx.arc(cx, cy, r * (framed ? 1 : 0.92), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (fallen) ctx.restore();
    // health bar
    if (t.bar && t.bar.max > 0) {
      const frac = Math.max(0, Math.min(1, t.bar.cur / t.bar.max));
      const bw = s * 0.8, bh = Math.max(4 / z, s * 0.08), bx = cx - bw / 2, by = pos.y - bh * 0.5;
      ctx.fillStyle = '#000b';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = frac > 0.5 ? '#6fbf73' : frac > 0.25 ? '#e8a33d' : '#d9534f';
      ctx.fillRect(bx, by, bw * frac, bh);
    }
    // label
    if (t.label) {
      const fs = Math.max(12 / z, g * 0.2);
      ctx.font = `500 ${fs}px "IBM Plex Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const tw = ctx.measureText(t.label).width;
      ctx.fillStyle = '#000b';
      ctx.fillRect(cx - tw / 2 - fs * 0.3, pos.y + s + fs * 0.1, tw + fs * 0.6, fs * 1.3);
      ctx.fillStyle = '#fff';
      ctx.fillText(t.label, cx, pos.y + s + fs * 0.25);
    }
    ctx.restore();
  } };
  drawTokens(tokens().filter((t) => V.layerOf(t) === 'tokens'));
  drawScenery('roof');
  drawPartyUnderRoofs(mine);
  drawTokens(tokens().filter((t) => V.layerOf(t) === 'gm'));
  if (roofBox) {
    const x = Math.min(roofBox.a.x, roofBox.b.x), y = Math.min(roofBox.a.y, roofBox.b.y);
    const w = Math.abs(roofBox.b.x - roofBox.a.x), h = Math.abs(roofBox.b.y - roofBox.a.y);
    ctx.save();
    ctx.fillStyle = '#e8a33d33'; ctx.strokeStyle = '#e8a33d'; ctx.lineWidth = 2 / z; ctx.setLineDash([6 / z, 4 / z]);
    ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  // explosions, spells, splashes: over the tokens, under the fog
  const burstsPlaying = renderBursts(ctx, z, performance.now());

  // fog
  const fog = store.scene.fog;
  if (fog.mode === 'sight') {
    if (seeingAsPlayer()) renderSightFog(ctx, views);
  } else if (fog.mode === 'manual') {
    const fc = buildFog(m, fog);
    ctx.save();
    ctx.globalAlpha = store.isGM ? 0.5 : 1;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(fc, 0, 0, m.width, m.height);
    ctx.restore();
  }

  // walls (GM) and door markers (everyone who can see them)
  renderWalls(ctx, z, tool === 'walls', views);
  renderDevices(ctx, z);

  // fog rectangle in progress
  if (action?.type === 'fog') {
    const x = Math.min(action.a.x, action.b.x), y = Math.min(action.a.y, action.b.y);
    const w = Math.abs(action.b.x - action.a.x), h = Math.abs(action.b.y - action.a.y);
    ctx.save();
    ctx.fillStyle = action.mode === 'reveal' ? '#e8a33d33' : '#00000099';
    ctx.strokeStyle = '#e8a33d';
    ctx.lineWidth = 2 / z;
    ctx.setLineDash([8 / z, 6 / z]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  const now = performance.now();
  let animating = false;

  // measure
  if (measure) {
    if (measure.until && now > measure.until) measure = null;
    else {
      animating = !!measure.until;
      const { a, b } = measure;
      ctx.save();
      ctx.strokeStyle = '#f3c26b';
      ctx.lineWidth = 3 / z;
      ctx.setLineDash([10 / z, 6 / z]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#f3c26b';
      ctx.beginPath(); ctx.arc(a.x, a.y, 5 / z, 0, Math.PI * 2); ctx.fill();
      const sq = Math.round(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / g);
      const label = `${sq} sq · ${+(sq * m.unitsPerSquare).toFixed(2)} ${m.unitName}`;
      const fs = 14 / z;
      ctx.font = `600 ${fs}px "IBM Plex Mono", monospace`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = '#18181bee';
      ctx.fillRect(b.x + 10 / z, b.y - fs * 1.6, tw + fs, fs * 1.6);
      ctx.fillStyle = '#f3c26b';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(label, b.x + 10 / z + fs / 2, b.y - fs * 0.8);
      ctx.restore();
    }
  }

  // pings
  for (let i = pings.length - 1; i >= 0; i--) {
    const p = pings[i];
    const t = (now - p.t0) / 1600;
    if (t >= 1) { pings.splice(i, 1); continue; }
    animating = true;
    ctx.save();
    for (const k of [0, 0.3]) {
      const tt = (t + k) % 1;
      ctx.globalAlpha = 1 - tt;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 4 / z;
      ctx.beginPath();
      ctx.arc(p.x, p.y, (10 + tt * 60) / z, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = p.color;
    ctx.font = `600 ${13 / z}px "IBM Plex Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(p.name, p.x, p.y - 22 / z);
    ctx.restore();
  }

  // where the table display is looking (GM): a dashed frame the size of the TV, in real squares
  if (store.isGM && store.displays?.length) renderTableFrames(z, m);
  // the logic editor's areas (GM only; players never get them)
  if (store.isGM && !seeingAsPlayer()) renderZones(ctx, z, tool === 'zone');

  if (animating || burstsPlaying) requestDraw();
  // placed effects keep moving: about 30 frames a second is plenty, and kinder to laptops
  else if (fxMoving && !fxTimer) fxTimer = setTimeout(() => { fxTimer = null; requestDraw(); }, 33);
}
let fxTimer = null;

/** The table display's footprint on the map, so the GM can see what's on the TV (and drag it with the 📺 tool). */
export function tableFrame(m = map()) {
  const sc = store.scene;
  if (!m || !sc) return null;
  const t = frameDrag || sc.table || {};
  const d = (store.displays || []).find((x) => x.inW && x.inH);
  if (!d) return null;
  const w = d.inW * m.gridSize, h = d.inH * m.gridSize;
  const x = t.x ?? m.width / 2, y = t.y ?? m.height / 2;
  return { x, y, w, h, rot: t.rot || 0, calibrated: d.calibrated };
}
function renderTableFrames(z, m) {
  const f = tableFrame(m);
  if (!f) return;
  ctx.save();
  ctx.strokeStyle = tool === 'tableframe' ? '#f3c26b' : '#f3c26baa';
  ctx.lineWidth = 3 / z;
  ctx.setLineDash([14 / z, 8 / z]);
  ctx.strokeRect(f.x - f.w / 2, f.y - f.h / 2, f.w, f.h);
  ctx.setLineDash([]);
  // the TV's bottom edge (where its "down" is), a little bar
  const ang = (f.rot * Math.PI) / 180;
  ctx.translate(f.x, f.y);
  ctx.rotate(-ang);
  const halfH = (f.rot % 180 ? f.w : f.h) / 2;
  ctx.fillStyle = '#f3c26b';
  ctx.fillRect(-40 / z, halfH - 6 / z, 80 / z, 6 / z);
  ctx.font = `600 ${13 / z}px "IBM Plex Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(f.calibrated ? '📺 Table' : '📺 Table (not calibrated yet)', 0, halfH - 12 / z);
  ctx.restore();
}

const initials = (s) => (s || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
