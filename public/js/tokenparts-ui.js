// The part maker: builds a token from the top-down parts in /tokenparts/ (base, jacket, arms, head, hat), or rolls a
// random, dressed NPC of a type (pirate, soldier, trader…). Opens as an overlay inside the token designer, which
// saves what it makes to your tokens. Drawing is canvas only, the layout is shared/tokenparts.js.
import { $, $$, esc, toast } from './util.js';
import { serverUrl } from './net.js';
import { NPC_TYPES, partsOf, partPath, randomNpc, placeSlots, adjustPlaced, cleanAdjust, ADJUST, LAYOUT } from '/shared/tokenparts.js';

let manifest = null;
async function loadManifest() {
  if (!manifest) {
    const r = await fetch(serverUrl('/tokenparts/manifest.json'));
    if (!r.ok) throw new Error("The token parts didn't load");
    manifest = await r.json();
  }
  return manifest;
}
const images = new Map();
const loadPart = (p) => {
  if (!images.has(p.id)) images.set(p.id, new Promise((res) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => res(null); im.src = serverUrl(partPath(p)); }));
  return images.get(p.id);
};

/** Draw a token's slots onto a canvas (512 px, transparent outside the base), with any hand adjustments
 *  ({ slot: { dx, dy, scale } }). Returns where each part landed, in 512 px units, in draw order. */
export async function drawParts(cv, slots, adjust = {}) {
  const g = cv.getContext('2d');
  const list = Object.values(slots).filter(Boolean);
  const loaded = new Map(await Promise.all(list.map(async (p) => [p.id, await loadPart(p)])));
  g.clearRect(0, 0, cv.width, cv.height);
  const k = cv.width / LAYOUT.size;
  const placed = adjustPlaced(placeSlots(slots, (p) => ({ w: p.w, h: p.h })), adjust);
  for (const x of placed) {
    const im = loaded.get(x.part.id);
    if (!im) continue;
    g.drawImage(im, x.x * k, x.y * k, x.w * k, x.h * k);
  }
  return placed.map((x) => ({ ...x, im: loaded.get(x.part.id) }));
}

// is the picture solid at this point? (so a click on a sleeve picks the arm, not the jacket's empty corner)
const alphas = new Map();
function solidAt(x, px, py) {
  if (!x.im) return false;
  let a = alphas.get(x.part.id);
  if (!a) {
    const w = Math.min(128, x.im.naturalWidth || 128), h = Math.max(1, Math.round(w * ((x.im.naturalHeight || 1) / (x.im.naturalWidth || 1))));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const cg = c.getContext('2d'); cg.drawImage(x.im, 0, 0, w, h);
    try { a = { w, h, d: cg.getImageData(0, 0, w, h).data }; } catch { a = { w, h, d: null }; }
    alphas.set(x.part.id, a);
  }
  const u = (px - x.x) / x.w, v = (py - x.y) / x.h;
  if (u < 0 || v < 0 || u >= 1 || v >= 1) return false;
  if (!a.d) return true;
  return a.d[(Math.floor(v * a.h) * a.w + Math.floor(u * a.w)) * 4 + 3] > 40;
}
const SLOT_NAMES = { jacket: 'jacket', head: 'head', hat: 'hat', left: 'left arm', right: 'right arm', both: 'hands' };

const SLOTS = [['base', 'Base'], ['jacket', 'Jacket'], ['head', 'Head & hair'], ['hat', 'Hat or helmet'], ['left', 'Left arm'], ['right', 'Right arm'], ['both', 'Two hands']];
const KIND_OF = { base: 'base', jacket: 'jacket', head: 'head', hat: 'hat', left: 'arm', right: 'arm', both: 'arms' };

/** Open the maker in `host`. onAdd(blob, name) saves the finished token; onClose() when it's closed. */
export async function openPartMaker(host, { onAdd, onClose }) {
  const box = document.createElement('div');
  box.className = 'td-art tp';
  box.innerHTML = '<p class="muted">Loading the token parts…</p>';
  host.append(box);
  let man;
  try { man = await loadManifest(); } catch (e) { box.innerHTML = `<p class="error">${esc(e.message)}</p><button type="button" class="btn small-btn" data-close>Close</button>`; box.onclick = (ev) => { if (ev.target.closest('[data-close]')) { box.remove(); onClose?.(); } }; return; }
  const all = partsOf(man);
  let slots = { base: null, jacket: null, head: null, hat: null, left: null, right: null, both: null };
  let slot = 'jacket', sheet = '', type = 'pirate';
  const close = () => { box.remove(); onClose?.(); };
  const typeOpts = Object.entries(NPC_TYPES).map(([k, t]) => `<option value="${k}">${esc(t.name)}</option>`).join('');
  box.innerHTML = `
    <div class="td-art-head"><h4>Make a token from parts</h4><button type="button" class="btn ghost small-btn" data-close>Close</button></div>
    <div class="tp-main">
      <div class="tp-left">
        <canvas class="tp-canvas" width="512" height="512" tabindex="0" aria-label="Your token: drag a part to move it, arrow keys nudge it, + and − change its size"></canvas>
        <div class="tp-adjust">
          <span class="muted small" id="tp-which">Drag a part to move it</span>
          <button type="button" class="btn small-btn ghost" id="tp-smaller" title="Smaller (−)">−</button>
          <button type="button" class="btn small-btn ghost" id="tp-bigger" title="Bigger (+)">＋</button>
          <button type="button" class="btn small-btn ghost" id="tp-reset" title="Put this part back where it was">Reset</button>
          <button type="button" class="btn small-btn ghost" id="tp-reset-all" title="Put every part back">Reset all</button>
        </div>
        <div class="td-row tp-npc"><b>Random</b>
          <select id="tp-type" aria-label="NPC type">${typeOpts}</select>
          <button type="button" class="btn small-btn" id="tp-roll" title="A new random NPC of this type">🎲 Roll</button>
        </div>
        <form class="td-save tp-save" autocomplete="off">
          <input id="tp-name" maxlength="40" placeholder="Name this token">
          <button class="btn primary small-btn" type="submit">Add to my tokens</button>
          <button class="btn ghost small-btn" type="button" id="tp-download" title="Save the picture to your computer">Download</button>
        </form>
      </div>
      <div class="tp-right">
        <div class="td-art-tabs tp-slots" role="tablist">${SLOTS.map(([k, l]) => `<button type="button" class="btn small-btn ghost" data-slot="${k}">${l}</button>`).join('')}</div>
        <div class="td-art-tabs tp-sheets"><button type="button" class="btn small-btn ghost" data-sheet="">All</button>
          ${Object.entries(man.sheets).map(([k, s]) => `<button type="button" class="btn small-btn ghost" data-sheet="${k}" title="${esc(s.name)}">${esc(s.name)}</button>`).join('')}
          <button type="button" class="btn ghost small-btn" id="tp-none" title="Take this part off">None</button></div>
        <div class="td-art-grid tp-grid"></div>
        <p class="muted small">Parts from the cyberpunk, sci-fi and period sheets all fit together. Two hands replaces the left and right arms. Drag any part on the token to line it up (the hat follows the head; pick Head &amp; hair first to grab a head under a hat); arrow keys nudge it, Shift for bigger steps, the mouse wheel or + and − change its size.</p>
      </div>
    </div>`;
  const cv = $('.tp-canvas', box);
  const clean = document.createElement('canvas'); clean.width = clean.height = 512; // the token without the outline: what's saved
  let adjust = {}, placed = [], picked = null, ticket = 0;
  const movable = (s) => ADJUST.slots.includes(s) && slots[s];
  const paint = () => {
    const g = cv.getContext('2d'); g.clearRect(0, 0, 512, 512); g.drawImage(clean, 0, 0);
    const x = picked && placed.find((p) => p.slot === picked);
    if (x) {
      g.save(); g.setLineDash([8, 6]); g.lineWidth = 3; g.strokeStyle = '#f5b94a'; g.shadowColor = '#000'; g.shadowBlur = 4;
      g.strokeRect(x.x, x.y, x.w, x.h); g.restore();
    }
    $('#tp-which', box).textContent = picked && slots[picked] ? `Moving the ${SLOT_NAMES[picked]}` : 'Drag a part to move it';
    for (const id of ['#tp-smaller', '#tp-bigger', '#tp-reset']) $(id, box).disabled = !(picked && slots[picked]);
    $('#tp-reset-all', box).disabled = !Object.values(adjust).some(Boolean);
  };
  const redraw = async () => {
    const t = ++ticket;
    const probe = document.createElement('canvas'); probe.width = probe.height = 512;
    const where = await drawParts(probe, slots, adjust);
    if (t !== ticket) return;
    placed = where;
    const g = clean.getContext('2d'); g.clearRect(0, 0, 512, 512); g.drawImage(probe, 0, 0);
    paint();
  };
  // moving parts by hand
  const setAdjust = (s, a) => { adjust[s] = cleanAdjust(a); };
  const nudge = (s, dx, dy, k = 1) => {
    const a = adjust[s] || { dx: 0, dy: 0, scale: 1 };
    setAdjust(s, { dx: a.dx + dx, dy: a.dy + dy, scale: a.scale * k });
    redraw();
  };
  const toCanvas = (e) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 512, ((e.clientY - r.top) / r.height) * 512]; };
  const partAt = (px, py) => {
    const hits = placed.filter((x) => movable(x.slot) && solidAt(x, px, py));
    if (picked && hits.some((x) => x.slot === picked)) return picked; // the chosen tab wins, so a head under a hat can be grabbed
    return hits.length ? hits[hits.length - 1].slot : null; // else the top one
  };
  let drag = null;
  cv.addEventListener('pointerdown', (e) => {
    const [px, py] = toCanvas(e);
    const s = partAt(px, py);
    picked = s;
    if (s) {
      slot = s; renderGrid();
      const a = adjust[s] || { dx: 0, dy: 0, scale: 1 };
      drag = { s, px, py, dx: a.dx, dy: a.dy, scale: a.scale };
      cv.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
    cv.focus({ preventScroll: true });
    paint();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) { cv.style.cursor = partAt(...toCanvas(e)) ? 'grab' : ''; return; }
    const [px, py] = toCanvas(e);
    cv.style.cursor = 'grabbing';
    setAdjust(drag.s, { dx: drag.dx + px - drag.px, dy: drag.dy + py - drag.py, scale: drag.scale });
    redraw();
  });
  const endDrag = () => { drag = null; cv.style.cursor = ''; };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('wheel', (e) => {
    if (!picked || !slots[picked]) return;
    e.preventDefault();
    nudge(picked, 0, 0, e.deltaY < 0 ? 1.05 : 1 / 1.05);
  }, { passive: false });
  cv.addEventListener('keydown', (e) => {
    if (!picked || !slots[picked]) return;
    const step = e.shiftKey ? 10 : 1;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) { e.preventDefault(); nudge(picked, ...moves[e.key]); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); nudge(picked, 0, 0, 1.05); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); nudge(picked, 0, 0, 1 / 1.05); }
    else if (e.key === 'Escape') { picked = null; paint(); }
  });
  const renderGrid = () => {
    const kind = KIND_OF[slot];
    let list = all.filter((p) => p.kind === kind && (!sheet || p.sheet === sheet));
    if (slot === 'left' || slot === 'right') list = list.filter((p) => p.side === slot);
    $('.tp-grid', box).innerHTML = list.length
      ? list.map((p) => `<button type="button" class="td-art-item${slots[slot]?.id === p.id ? ' on' : ''}" data-part="${p.id}" title="${esc(p.name)} (${esc(man.sheets[p.sheet].name)})"><img loading="lazy" src="${esc(serverUrl(partPath(p)))}" alt=""><span>${esc(p.name)}</span></button>`).join('')
      : '<p class="muted small">Nothing from that sheet.</p>';
    for (const b of $$('[data-slot]', box)) b.classList.toggle('on', b.dataset.slot === slot);
    for (const b of $$('[data-sheet]', box)) b.classList.toggle('on', b.dataset.sheet === sheet);
  };
  const choose = (p) => {
    slots[slot] = p;
    if (slot === 'both' && p) { slots.left = null; slots.right = null; }
    if ((slot === 'left' || slot === 'right') && p) slots.both = null;
    picked = p && movable(slot) ? slot : null;
    renderGrid(); redraw();
  };
  box.onclick = (e) => {
    if (e.target.closest('[data-close]')) return close();
    const s = e.target.closest('[data-slot]'); if (s) { slot = s.dataset.slot; picked = movable(slot) ? slot : null; renderGrid(); paint(); return; }
    if (e.target.closest('#tp-smaller')) return picked && nudge(picked, 0, 0, 1 / 1.1);
    if (e.target.closest('#tp-bigger')) return picked && nudge(picked, 0, 0, 1.1);
    if (e.target.closest('#tp-reset')) { if (picked) { adjust[picked] = null; redraw(); } return; }
    if (e.target.closest('#tp-reset-all')) { adjust = {}; redraw(); return; }
    const sh = e.target.closest('[data-sheet]'); if (sh) { sheet = sh.dataset.sheet; renderGrid(); return; }
    if (e.target.closest('#tp-none')) return choose(null);
    const p = e.target.closest('[data-part]'); if (p) return choose(all.find((x) => x.id === p.dataset.part));
    if (e.target.closest('#tp-roll')) {
      type = $('#tp-type', box).value;
      slots = randomNpc(man, type);
      adjust = {}; picked = null;
      if (!$('#tp-name', box).value || Object.values(NPC_TYPES).some((t) => t.name === $('#tp-name', box).value)) $('#tp-name', box).value = NPC_TYPES[type].name;
      renderGrid(); redraw();
    }
  };
  const blob = () => new Promise((res, rej) => clean.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't make the picture"))), 'image/png'));
  $('#tp-download', box).onclick = async () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(await blob());
    a.download = `${($('#tp-name', box).value || 'token').replace(/[^\w -]+/g, '').trim() || 'token'}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $('.tp-save', box).onsubmit = async (e) => {
    e.preventDefault();
    if (!slots.jacket && !slots.head) { toast('Pick a jacket or a head first', true); return; }
    try { await onAdd(await blob(), $('#tp-name', box).value.trim() || 'Token'); } catch (err) { toast(err.message || "That didn't save", true); }
  };
  slots = randomNpc(man, 'pirate');
  $('#tp-name', box).value = NPC_TYPES.pirate.name;
  renderGrid(); redraw();
}
