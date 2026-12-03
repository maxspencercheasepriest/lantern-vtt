// Printable fold-over standees of your tokens. Each standee is one strip: a base tab, the front, the back (upside
// down, so it reads the right way once folded), and another base tab. Cut round the solid line, fold on the dashed
// lines, glue the front to the back, and fold the tabs out to stand it up (or slot it into a base).
// The sizes follow the map: 1×1 is 25 mm wide (an inch is close enough for most grids), 2×2 is 50 mm, 3×3 75 mm.
import { $, esc, toast } from './util.js';
import { cleanTokenDesign } from '/shared/tokenstyle.js';
import { renderStandee } from './tokenpaint.js';
import { serverUrl } from './net.js';

const PX_PER_MM = 12;              // about 300 dots an inch
const PAPER = { a4: { name: 'A4', w: 210, h: 297 }, letter: { name: 'US Letter', w: 216, h: 279 } };
const MARGIN = 10;

/** The standee's measurements in mm for a token size (1, 2 or 3 squares), and a scale for small paper. */
export function standeeSize(size, square = 25) {
  const w = square * size;
  return { w, face: Math.round(w * 1.5), tab: Math.round(Math.max(10, w * 0.5)) };
}

/** Lay strips (each { w, h } in mm) on pages: rows left to right, then a new page. Returns [[{ i, x, y }…]…]. */
export function layoutStrips(strips, paper, margin = MARGIN, gap = 4) {
  const pages = [[]];
  let x = margin, y = margin, rowH = 0;
  strips.forEach((s, i) => {
    if (s.w > paper.w - margin * 2 || s.h > paper.h - margin * 2) return; // too big for this paper
    if (x + s.w > paper.w - margin) { x = margin; y += rowH + gap; rowH = 0; }
    if (y + s.h > paper.h - margin) { pages.push([]); x = margin; y = margin; rowH = 0; }
    pages[pages.length - 1].push({ i, x, y });
    x += s.w + gap; rowH = Math.max(rowH, s.h);
  });
  return pages.filter((p) => p.length);
}

/** One standee strip as a canvas: tab, front, back (turned round), tab, with cut and fold lines. */
export function stripCanvas(d, photo, sw, size, square) {
  const m = standeeSize(size, square);
  const W = m.w * PX_PER_MM, F = m.face * PX_PER_MM, T = m.tab * PX_PER_MM;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = F * 2 + T * 2;
  const g = cv.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height);
  // the tabs: the banner colour, with the name small
  for (const ty of [0, T + F * 2]) {
    g.fillStyle = d.plateColor; g.fillRect(0, ty, W, T);
    g.fillStyle = d.plateInk; g.globalAlpha = 0.8; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `600 ${Math.min(T * 0.32, W * 0.1)}px Georgia, serif`;
    if (d.plate) {
      g.save(); g.translate(W / 2, ty + T / 2); if (ty === 0) g.rotate(Math.PI); g.fillText(d.plate, 0, 0); g.restore();
    }
    g.globalAlpha = 1;
  }
  // front
  const face = document.createElement('canvas');
  face.width = W; face.height = F;
  renderStandee(face.getContext('2d'), d, photo, W, F, sw);
  g.drawImage(face, 0, T);
  // back: the same picture turned upside down
  g.save(); g.translate(W, T + F * 2); g.rotate(Math.PI); g.drawImage(face, 0, 0); g.restore();
  // fold lines (dashed) and the cut line round it all
  g.strokeStyle = '#555'; g.lineWidth = Math.max(2, PX_PER_MM * 0.25); g.setLineDash([PX_PER_MM * 1.5, PX_PER_MM]);
  for (const y of [T, T + F, T + F * 2]) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.setLineDash([]); g.strokeStyle = '#000'; g.lineWidth = Math.max(2, PX_PER_MM * 0.2);
  g.strokeRect(1, 1, W - 2, cv.height - 2);
  return { cv, w: m.w, h: m.face * 2 + m.tab * 2 };
}

/** The window: pick tokens and how many of each, then print. `tokens` = your saved tokens [{ id, name, image, design }]. */
export function openStandees({ tokens, root, loadImage, swatch }) {
  root.querySelector('.td-standees')?.remove();
  const box = document.createElement('div');
  box.className = 'td-art td-standees';
  if (!tokens.length) {
    box.innerHTML = '<div class="td-art-head"><h4>Print standees</h4><button type="button" class="btn ghost small-btn" data-close>Close</button></div><p class="muted">Save a token first: each saved token can be printed as a fold-over standee.</p>';
    box.onclick = (e) => e.target.closest('[data-close]') && box.remove();
    root.querySelector('.td').append(box);
    return;
  }
  box.innerHTML = `
    <div class="td-art-head"><h4>Print standees</h4><button type="button" class="btn ghost small-btn" data-close>Close</button></div>
    <p class="muted small">Paper miniatures for the table. Cut round the solid line, fold on the dashed lines, glue the front to the back and fold the tabs out to stand it up. Each token prints at its size on the map.</p>
    <div class="td-st-list">${tokens.map((t) => `
      <label class="td-st-item"><img src="${esc(serverUrl(t.image))}" alt=""><span>${esc(t.name)} <span class="muted small">${t.design?.size > 1 ? `${t.design.size}×${t.design.size}` : '1×1'}</span></span>
        <input type="number" min="0" max="30" value="0" data-st="${t.id}" aria-label="How many of ${esc(t.name)}"></label>`).join('')}</div>
    <div class="td-row">
      <label>Paper <select id="td-st-paper">${Object.entries(PAPER).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join('')}</select></label>
      <label>A square is <select id="td-st-square"><option value="25">25 mm (1 inch grids)</option><option value="28">28 mm (heroic scale)</option><option value="32">32 mm (large bases)</option></select></label>
      <button type="button" class="btn primary small-btn" id="td-st-go">🖨 Print</button>
    </div>`;
  root.querySelector('.td').append(box);
  try { const sq = localStorage.getItem('lantern.standeeSquare'); if (sq) $('#td-st-square', box).value = sq; } catch { /* private mode */ }
  box.onclick = async (e) => {
    if (e.target.closest('[data-close]')) { box.remove(); return; }
    if (!e.target.closest('#td-st-go')) return;
    const want = tokens.flatMap((t) => Array.from({ length: Math.min(30, Math.max(0, Number($(`[data-st="${t.id}"]`, box).value) || 0)) }, () => t));
    if (!want.length) { toast('Pick how many of each token to print', true); return; }
    const btn = e.target.closest('#td-st-go');
    btn.disabled = true; btn.textContent = 'Drawing…';
    try {
      const square = Number($('#td-st-square', box).value) || 25;
      try { localStorage.setItem('lantern.standeeSquare', String(square)); } catch { /* private mode */ }
      const paper = PAPER[$('#td-st-paper', box).value] || PAPER.a4;
      const made = new Map();
      const strips = [];
      for (const t of want) {
        if (!made.has(t.id)) {
          const d = cleanTokenDesign(t.design);
          const photo = await loadImage(d.photo);
          const s = stripCanvas(d, photo, swatch(d.rim, d.c1, d.c2), d.size, square);
          made.set(t.id, { url: s.cv.toDataURL('image/jpeg', 0.92), w: s.w, h: s.h });
        }
        strips.push(made.get(t.id));
      }
      const pages = layoutStrips(strips, paper);
      if (!pages.length) throw new Error('Those are too big for this paper: try a smaller square');
      printPages(pages, strips, paper);
    } catch (er) { toast(er.message || "Couldn't make the standees", true); }
    btn.disabled = false; btn.textContent = '🖨 Print';
  };
}

function printPages(pages, strips, paper) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Standees</title><style>
    @page { size: ${paper.w}mm ${paper.h}mm; margin: 0; }
    html, body { margin: 0; padding: 0; background: #fff; }
    .page { position: relative; width: ${paper.w}mm; height: ${paper.h}mm; page-break-after: always; overflow: hidden; }
    .page:last-child { page-break-after: auto; }
    img { position: absolute; display: block; }
    .note { position: absolute; left: ${MARGIN}mm; bottom: 4mm; font: 8pt Georgia, serif; color: #777; }
  </style></head><body>${pages.map((p) => `<div class="page">${p.map(({ i, x, y }) => `<img src="${strips[i].url}" style="left:${x}mm;top:${y}mm;width:${strips[i].w}mm;height:${strips[i].h}mm">`).join('')}<div class="note">Print at 100% (actual size). Cut on the solid lines, fold on the dashed ones.</div></div>`).join('')}</body></html>`;
  const frame = document.createElement('iframe');
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  document.body.append(frame);
  const doc = frame.contentDocument;
  doc.open(); doc.write(html); doc.close();
  const go = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch { toast("Your browser wouldn't print from here", true); } setTimeout(() => frame.remove(), 60000); };
  const imgs = [...doc.images];
  Promise.all(imgs.map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; })))).then(go);
}
