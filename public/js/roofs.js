// Roofs drawn in code, for a roof on the Roof layer that has no picture: a hipped roof of shingle rows
// over the token's box, in the token's colour. Our own drawing. Cached per roof, so the map stays quick.

const cache = new Map(); // key → canvas
const PX = 48; // pixels per grid square in the cached picture

function shade(hex, k) {
  const m = /^#?([0-9a-f]{6})/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0x7a4a3a;
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * k))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
function rng(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

/** The roof's four faces (a hipped roof): [{ poly, eave: 'top'|'bottom'|'left'|'right', light }]. */
export function roofFaces(w, h) {
  const r = Math.min(w, h) / 2; // the hips meet half the short side in
  if (w >= h) {
    return [
      { eave: 'top', light: 1.08, poly: [[0, 0], [w, 0], [w - r, r], [r, r]] },
      { eave: 'bottom', light: 0.72, poly: [[0, h], [r, h - r], [w - r, h - r], [w, h]] },
      { eave: 'left', light: 0.95, poly: [[0, 0], [r, r], [0, h]] },
      { eave: 'right', light: 0.8, poly: [[w, 0], [w, h], [w - r, r]] },
    ];
  }
  return [
    { eave: 'left', light: 1.05, poly: [[0, 0], [r, r], [r, h - r], [0, h]] },
    { eave: 'right', light: 0.75, poly: [[w, 0], [w, h], [w - r, h - r], [w - r, r]] },
    { eave: 'top', light: 1.1, poly: [[0, 0], [w, 0], [r, r]] },
    { eave: 'bottom', light: 0.72, poly: [[0, h], [w - r, h - r], [w, h]] },
  ];
}

function build(wSq, hSq, color, seed) {
  const W = Math.max(8, Math.min(2048, Math.round(wSq * PX))), H = Math.max(8, Math.min(2048, Math.round(hSq * PX)));
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  const rand = rng(seed);
  const row = PX * 0.2; // a shingle row
  for (const f of roofFaces(W, H)) {
    c.save();
    c.beginPath();
    f.poly.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.clip();
    c.fillStyle = shade(color, f.light);
    c.fillRect(0, 0, W, H);
    // shingle rows parallel to the eave, joints staggered row by row
    const across = f.eave === 'top' || f.eave === 'bottom'; // rows run left–right
    const len = across ? W : H, depth = across ? H : W;
    for (let d = 0, n = 0; d < depth; d += row, n++) {
      const pos = f.eave === 'top' || f.eave === 'left' ? d : depth - d - row;
      for (let a = (n % 2) * row * 0.7 - row * 1.4; a < len; a += row * 1.4) {
        c.fillStyle = shade(color, f.light * (0.9 + rand() * 0.2));
        if (across) c.fillRect(a + 1, pos + 1, row * 1.4 - 2, row - 2);
        else c.fillRect(pos + 1, a + 1, row - 2, row * 1.4 - 2);
      }
    }
    c.restore();
  }
  // ridge and hips
  c.strokeStyle = shade(color, 0.45);
  c.lineWidth = Math.max(2, PX * 0.06);
  c.lineCap = 'round';
  const r = Math.min(W, H) / 2;
  c.beginPath();
  if (W >= H) { c.moveTo(0, 0); c.lineTo(r, r); c.lineTo(0, H); c.moveTo(r, r); c.lineTo(W - r, r); c.moveTo(W, 0); c.lineTo(W - r, r); c.lineTo(W, H); }
  else { c.moveTo(0, 0); c.lineTo(r, r); c.lineTo(W, 0); c.moveTo(r, r); c.lineTo(r, H - r); c.moveTo(0, H); c.lineTo(r, H - r); c.lineTo(W, H); }
  c.stroke();
  // eaves
  c.strokeStyle = shade(color, 0.35);
  c.lineWidth = Math.max(3, PX * 0.08);
  c.strokeRect(0, 0, W, H);
  return cv;
}

/** Draw a roof with no picture into box {x, y, w, h} (world units); `g` = grid size. */
export function paintRoof(ctx, t, box, g) {
  const wSq = box.w / g, hSq = box.h / g;
  const key = `${t.id}|${wSq.toFixed(2)}|${hSq.toFixed(2)}|${t.color}`;
  let cv = cache.get(key);
  if (!cv) {
    cv = build(wSq, hSq, t.color || '#7a4a3a', t.id);
    if (cache.size > 200) cache.clear();
    cache.set(key, cv);
  }
  ctx.drawImage(cv, box.x, box.y, box.w, box.h);
}
