// Areas for the logic editor (GM only): boxes on the map that "Token enters area", "Spawn NPC", "Move token" and
// "Map effect" use. Drag on the map with the Areas tool to draw one; click one to rename it, recolour it or delete it.
// Players never get them (the server leaves them out of their scene).
import { store, $, call, toast, esc } from './util.js';

let socket, redraw;
let box = null;      // the area being drawn: { a, b }
let picked = null;   // the area clicked on (its id)

export function initZones(s, requestDraw) { socket = s; redraw = requestDraw; }

const zones = () => store.scene?.zones || [];
const zoneAt = (w) => zones().slice().reverse().find((z) => w.x >= z.x && w.x <= z.x + z.w && w.y >= z.y && w.y <= z.y + z.h);

/** Pointer down with the Areas tool. `at` is already snapped to the grid's corners. */
export function zoneDown(w, at) {
  box = { a: at, b: at, from: w };
}
export function zoneMove(at) { if (box) box.b = at; }
export function zoneUp(g) {
  const b = box;
  box = null;
  if (!b) return;
  const x = Math.min(b.a.x, b.b.x), y = Math.min(b.a.y, b.b.y), w = Math.abs(b.b.x - b.a.x), h = Math.abs(b.b.y - b.a.y);
  if (w < g * 0.5 || h < g * 0.5) { // a click: pick the area under it
    const z = zoneAt(b.from);
    picked = z?.id || null;
    showOpts();
    redraw();
    return;
  }
  call(socket, 'zone:add', { x, y, w, h })
    .then((r) => { picked = r.id; setTimeout(showOpts, 120); toast('Area added: name it, then use it in Library ▸ Logic'); })
    .catch((e) => toast(e.message, true));
}

/** The tool's bar: what to do, and the picked area's name, colour and Delete. */
export function showOpts() {
  const el = $('#zone-opts');
  if (!el) return;
  const z = zones().find((x) => x.id === picked);
  if (!z) {
    el.innerHTML = '<span class="muted">Drag on the map to draw an area for the logic editor. Click one to rename or delete it.</span>';
    return;
  }
  el.innerHTML = `<label>Area <input id="zone-name" maxlength="40" value="${esc(z.name)}" style="width:150px"></label>
    <input id="zone-color" type="color" value="${esc(z.color)}" title="Colour" aria-label="Colour">
    <button class="btn" id="zone-save">Save</button> <button class="btn ghost" id="zone-del">Delete</button> <button class="btn ghost" id="zone-done">Done</button>`;
  const save = () => call(socket, 'zone:update', { id: z.id, name: $('#zone-name').value, color: $('#zone-color').value }).then(() => toast('Area saved')).catch((e) => toast(e.message, true));
  $('#zone-save').onclick = save;
  $('#zone-name').onkeydown = (e) => { if (e.key === 'Enter') save(); };
  $('#zone-del').onclick = () => call(socket, 'zone:delete', { id: z.id }).then(() => { picked = null; showOpts(); }).catch((e) => toast(e.message, true));
  $('#zone-done').onclick = () => { picked = null; showOpts(); redraw(); };
}

/** Draw the areas (in world coordinates; z = the zoom). Faint unless the Areas tool is in use. */
export function renderZones(ctx, z, active) {
  const list = zones();
  if (!list.length && !box) return;
  ctx.save();
  ctx.font = `600 ${12 / z}px "IBM Plex Sans", sans-serif`;
  ctx.textBaseline = 'top';
  for (const a of list) {
    const on = a.id === picked;
    ctx.globalAlpha = active ? 1 : 0.45;
    ctx.fillStyle = `${a.color}${active ? '26' : '14'}`;
    ctx.fillRect(a.x, a.y, a.w, a.h);
    ctx.strokeStyle = a.color;
    ctx.lineWidth = (on ? 3 : 1.5) / z;
    ctx.setLineDash(on ? [] : [8 / z, 5 / z]);
    ctx.strokeRect(a.x, a.y, a.w, a.h);
    ctx.setLineDash([]);
    ctx.fillStyle = a.color;
    ctx.fillText(`⚑ ${a.name}`, a.x + 5 / z, a.y + 4 / z);
  }
  if (box) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#e0a030';
    ctx.lineWidth = 2 / z;
    ctx.setLineDash([6 / z, 4 / z]);
    ctx.strokeRect(Math.min(box.a.x, box.b.x), Math.min(box.a.y, box.b.y), Math.abs(box.b.x - box.a.x), Math.abs(box.b.y - box.a.y));
  }
  ctx.restore();
}
