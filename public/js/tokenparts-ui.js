// The part maker: builds a token from the top-down parts in /tokenparts/ (base, jacket, arms, head, hat), or rolls a
// random, dressed NPC of a type (pirate, soldier, trader…). Opens as an overlay inside the token designer, which
// saves what it makes to your tokens. Drawing is canvas only, the layout is shared/tokenparts.js.
import { $, $$, esc, toast } from './util.js';
import { serverUrl } from './net.js';
import { NPC_TYPES, partsOf, partPath, randomNpc, placeSlots, LAYOUT } from '/shared/tokenparts.js';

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

/** Draw a token's slots onto a canvas (512 px, transparent outside the base). */
export async function drawParts(cv, slots) {
  const g = cv.getContext('2d');
  const list = Object.values(slots).filter(Boolean);
  const loaded = new Map(await Promise.all(list.map(async (p) => [p.id, await loadPart(p)])));
  g.clearRect(0, 0, cv.width, cv.height);
  const k = cv.width / LAYOUT.size;
  for (const x of placeSlots(slots, (p) => ({ w: p.w, h: p.h }))) {
    const im = loaded.get(x.part.id);
    if (!im) continue;
    if (!x.clip) { g.drawImage(im, x.x * k, x.y * k, x.w * k, x.h * k); continue; }
    // only the middle of the picture, faded at its sides, so it blends into the same jacket underneath
    const t = document.createElement('canvas'); t.width = cv.width; t.height = cv.height;
    const tg = t.getContext('2d');
    tg.drawImage(im, x.x * k, x.y * k, x.w * k, x.h * k);
    const a = (x.x + x.w * x.clip[0]) * k, b = (x.x + x.w * x.clip[1]) * k, f = (b - a) * 0.12;
    const m = tg.createLinearGradient(a, 0, b, 0);
    m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(f / (b - a), 'rgba(0,0,0,1)'); m.addColorStop(1 - f / (b - a), 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
    tg.globalCompositeOperation = 'destination-in'; tg.fillStyle = m; tg.fillRect(a, 0, b - a, cv.height);
    g.drawImage(t, 0, 0);
  }
}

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
        <canvas class="tp-canvas" width="512" height="512" aria-label="Your token"></canvas>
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
        <p class="muted small">Parts from the cyberpunk, sci-fi and period sheets all fit together. Two hands replaces the left and right arms.</p>
      </div>
    </div>`;
  const cv = $('.tp-canvas', box);
  let ticket = 0;
  const redraw = async () => {
    const t = ++ticket;
    const probe = document.createElement('canvas'); probe.width = probe.height = 512;
    await drawParts(probe, slots);
    if (t !== ticket) return;
    const g = cv.getContext('2d'); g.clearRect(0, 0, 512, 512); g.drawImage(probe, 0, 0);
  };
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
    renderGrid(); redraw();
  };
  box.onclick = (e) => {
    if (e.target.closest('[data-close]')) return close();
    const s = e.target.closest('[data-slot]'); if (s) { slot = s.dataset.slot; renderGrid(); return; }
    const sh = e.target.closest('[data-sheet]'); if (sh) { sheet = sh.dataset.sheet; renderGrid(); return; }
    if (e.target.closest('#tp-none')) return choose(null);
    const p = e.target.closest('[data-part]'); if (p) return choose(all.find((x) => x.id === p.dataset.part));
    if (e.target.closest('#tp-roll')) {
      type = $('#tp-type', box).value;
      slots = randomNpc(man, type);
      if (!$('#tp-name', box).value || Object.values(NPC_TYPES).some((t) => t.name === $('#tp-name', box).value)) $('#tp-name', box).value = NPC_TYPES[type].name;
      renderGrid(); redraw();
    }
  };
  const blob = () => new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't make the picture"))), 'image/png'));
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
