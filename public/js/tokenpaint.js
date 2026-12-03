// Drawing for the token designer: genre frames (neon circuit, gilded leaves, eldritch sigils, tooled brass), name
// banners, the status pip, and the printable standee panel. All our own designs, drawn in code. Used by
// tokendesigner.js (round tokens) and standees.js (fold-over standees to print).
import { FINISHES } from '/shared/dicestyle.js';

// a small seeded random, so a frame looks the same every time it's drawn
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const TAU = Math.PI * 2;
const at = (c, r, a) => [c + Math.cos(a) * r, c + Math.sin(a) * r];

function rgba(hex, a) {
  const n = parseInt(String(hex).slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// ---------- round frames, drawn over the rim (c = centre, R = outside, inner = inside of the rim) ----------

function neon(g, d, c, R, inner) {
  const band = R - inner, mid = (R + inner) / 2;
  g.save();
  // darken the rim so the light reads
  g.beginPath(); g.arc(c, c, R, 0, TAU); g.arc(c, c, inner, 0, TAU, true);
  g.fillStyle = 'rgba(5,6,16,0.55)'; g.fill();
  g.lineCap = 'round';
  g.shadowColor = d.c1; g.shadowBlur = band * 0.5;
  // broken outer ring: eight arcs with gaps, like a hex-cut bezel
  g.strokeStyle = d.c1; g.lineWidth = Math.max(3, band * 0.12);
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * TAU + 0.07, a1 = ((i + 1) / 8) * TAU - 0.07;
    g.beginPath(); g.arc(c, c, R - band * 0.18, a0, a1); g.stroke();
  }
  // inner line in the second colour
  g.strokeStyle = d.c2; g.shadowColor = d.c2; g.lineWidth = Math.max(2, band * 0.07);
  g.beginPath(); g.arc(c, c, inner + band * 0.14, -Math.PI * 0.9, -Math.PI * 0.1); g.stroke();
  g.beginPath(); g.arc(c, c, inner + band * 0.14, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
  // circuit traces: out from the inner line, a bend, a dot
  const r = rng(77);
  g.strokeStyle = d.c1; g.shadowColor = d.c1; g.lineWidth = Math.max(1.5, band * 0.05);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU + r() * 0.12;
    const [x0, y0] = at(c, inner + band * 0.2, a);
    const [x1, y1] = at(c, mid + band * 0.05, a);
    const [x2, y2] = at(c, mid + band * 0.05, a + (r() > 0.5 ? 1 : -1) * 0.07);
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    g.fillStyle = d.c1; g.beginPath(); g.arc(x2, y2, band * 0.06, 0, TAU); g.fill();
  }
  // a notch at the top, like a sight
  g.fillStyle = d.c2; g.shadowColor = d.c2;
  g.beginPath(); g.moveTo(c - band * 0.35, c - R + 2); g.lineTo(c + band * 0.35, c - R + 2); g.lineTo(c, c - R + band * 0.55); g.closePath(); g.fill();
  g.restore();
}

function leaf(g, x, y, a, len, wid, c1, c2) {
  g.save(); g.translate(x, y); g.rotate(a);
  const gr = g.createLinearGradient(-len / 2, 0, len / 2, 0);
  gr.addColorStop(0, c2); gr.addColorStop(0.5, c1); gr.addColorStop(1, c2);
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(-len / 2, 0); g.quadraticCurveTo(0, -wid, len / 2, 0); g.quadraticCurveTo(0, wid, -len / 2, 0); g.fill();
  g.strokeStyle = rgba('#000000', 0.45); g.lineWidth = 1.2; g.stroke();
  g.beginPath(); g.moveTo(-len / 2, 0); g.lineTo(len / 2, 0); g.strokeStyle = c2; g.stroke();
  g.restore();
}

function gem(g, x, y, r, col) {
  g.save();
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, col); gr.addColorStop(1, '#000000');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = '#f5dc8a'; g.lineWidth = Math.max(2, r * 0.22); g.stroke();
  g.restore();
}

function gilded(g, d, c, R, inner) {
  const band = R - inner, mid = (R + inner) / 2;
  // two laurel branches climbing from the bottom to the top
  for (const side of [-1, 1]) {
    for (let i = 0; i < 13; i++) {
      const t = i / 13;
      const a = Math.PI / 2 + side * (0.3 + t * (Math.PI - 0.45));
      const [x, y] = at(c, mid, a);
      const tangent = a + side * Math.PI / 2;
      leaf(g, x, y, tangent + side * (i % 2 ? 0.5 : -0.5), band * 1.05, band * 0.42, d.c1, d.c2);
    }
  }
  gem(g, c, c - mid, band * 0.34, '#c1272d');
  gem(g, c - mid, c, band * 0.24, '#1f5fbf');
  gem(g, c + mid, c, band * 0.24, '#1f8f4f');
}

// little made-up glyphs: a few strokes and a ring, never a real alphabet
function sigil(g, x, y, s, r) {
  g.beginPath();
  const n = 2 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, b = a + (r() - 0.5) * 2.4;
    g.moveTo(x + Math.cos(a) * s, y + Math.sin(a) * s); g.lineTo(x + Math.cos(b) * s * 0.6, y + Math.sin(b) * s * 0.6);
  }
  if (r() > 0.4) { g.moveTo(x + s * 0.35, y); g.arc(x, y, s * 0.35, 0, TAU); }
  if (r() > 0.6) { g.moveTo(x - s, y + s * 0.8); g.lineTo(x + s, y + s * 0.8); }
  g.stroke();
}

function eldritch(g, d, c, R, inner) {
  const band = R - inner, mid = (R + inner) / 2;
  g.save();
  // a dark, wet-looking rim
  g.beginPath(); g.arc(c, c, R, 0, TAU); g.arc(c, c, inner, 0, TAU, true);
  g.fillStyle = 'rgba(6,10,10,0.5)'; g.fill();
  // feelers reaching in over the picture's edge
  const r = rng(13);
  g.fillStyle = '#0a100e'; g.strokeStyle = d.c1; g.lineWidth = Math.max(1.5, band * 0.05);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + r() * 0.3 - Math.PI / 2 + 0.35;
    const len = band * (1.1 + r() * 1.1), w = band * 0.42, curl = (r() - 0.5) * 0.9;
    const [bx, by] = at(c, inner + 2, a);
    const [tx, ty] = at(c, inner - len, a + curl * 0.12);
    const [cx1, cy1] = at(c, inner - len * 0.5, a + curl * 0.25);
    const [lx, ly] = at(c, inner + 2, a - w / inner), [rx, ry] = at(c, inner + 2, a + w / inner);
    g.beginPath(); g.moveTo(lx, ly); g.quadraticCurveTo(cx1, cy1, tx, ty); g.quadraticCurveTo(cx1, cy1, rx, ry); g.closePath(); g.fill(); g.stroke();
    g.save(); g.fillStyle = rgba(d.c2, 0.75);
    for (let k = 1; k < 4; k++) { const [sx, sy] = at(c, inner - len * k * 0.22, a + curl * 0.06 * k); g.beginPath(); g.arc(sx, sy, w * 0.16 * (1 - k * 0.15), 0, TAU); g.fill(); }
    g.restore();
    void bx; void by;
  }
  // a ring of sigils that glow faintly
  g.strokeStyle = d.c2; g.lineWidth = Math.max(1.5, band * 0.06); g.lineCap = 'round';
  g.shadowColor = d.c2; g.shadowBlur = band * 0.35;
  const sr = rng(1890);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU - Math.PI / 2 + 0.22;
    if (Math.abs(Math.sin(a) - 1) < 0.08) continue;
    const [x, y] = at(c, mid, a);
    sigil(g, x, y, band * 0.3, sr);
  }
  // the eye at the top
  const [ex, ey] = at(c, mid, -Math.PI / 2), ew = band * 0.62, eh = band * 0.3;
  g.shadowBlur = band * 0.5;
  g.fillStyle = '#e8e2c8';
  g.beginPath(); g.moveTo(ex - ew, ey); g.quadraticCurveTo(ex, ey - eh * 2, ex + ew, ey); g.quadraticCurveTo(ex, ey + eh * 2, ex - ew, ey); g.fill();
  g.fillStyle = d.c2; g.beginPath(); g.arc(ex, ey, eh * 0.85, 0, TAU); g.fill();
  g.fillStyle = '#050505'; g.beginPath(); g.ellipse(ex, ey, eh * 0.22, eh * 0.75, 0, 0, TAU); g.fill();
  g.restore();
}

function star(g, x, y, r, points = 5) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 ? r * 0.45 : r, a = (i / (points * 2)) * TAU - Math.PI / 2;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}

function brass(g, d, c, R, inner) {
  const band = R - inner;
  g.save();
  // rope twist round the outside edge
  g.strokeStyle = d.c2; g.lineWidth = Math.max(2, band * 0.07); g.lineCap = 'round';
  const rr = R - band * 0.12;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU;
    const [x0, y0] = at(c, rr - band * 0.08, a), [x1, y1] = at(c, rr + band * 0.06, a + 0.05);
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  }
  // tooled scrolls in the band
  g.strokeStyle = rgba(d.c2, 0.7); g.lineWidth = Math.max(1.5, band * 0.04);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    const [x, y] = at(c, inner + band * 0.42, a);
    g.beginPath(); g.arc(x, y, band * 0.13, a, a + Math.PI * 1.4); g.stroke();
  }
  // a star badge at the top
  const [sx, sy] = at(c, (R + inner) / 2, -Math.PI / 2), s = band * 0.75;
  const gr = g.createLinearGradient(sx - s, sy - s, sx + s, sy + s);
  gr.addColorStop(0, '#fff2c4'); gr.addColorStop(0.4, d.c1); gr.addColorStop(1, d.c2);
  g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
  g.fillStyle = gr; star(g, sx, sy, s); g.fill();
  g.shadowColor = 'transparent';
  g.strokeStyle = d.c2; g.lineWidth = 2; g.stroke();
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU - Math.PI / 2; g.fillStyle = '#fff2c4'; g.beginPath(); g.arc(sx + Math.cos(a) * s, sy + Math.sin(a) * s, s * 0.11, 0, TAU); g.fill(); }
  g.fillStyle = d.c2; g.beginPath(); g.arc(sx, sy, s * 0.2, 0, TAU); g.fill();
  g.restore();
}

const FRAME_DRAW = { neon, gilded, eldritch, brass };
export function drawFrame(g, d, c, R, inner) { FRAME_DRAW[d.frame]?.(g, d, c, R, inner); }

// ---------- name banners ----------

const BANNER_FONT = {
  plate: (d) => (FINISHES[d.rim]?.serif ? '"Fraunces", Georgia, serif' : '"IBM Plex Sans", Arial, sans-serif'),
  ribbon: () => '"Fraunces", Georgia, serif',
  tag: () => '"IBM Plex Mono", "Courier New", monospace',
  scroll: () => 'Georgia, "Times New Roman", serif',
  board: () => '"Rockwell", "Roboto Slab", "Courier New", serif',
};

/** The name in its banner, centred on (cx, cy), at most maxW wide, text about `size` px. */
export function drawBanner(g, d, text, cx, cy, maxW, size0) {
  if (!text) return;
  const style = d.banner || 'plate';
  const words = style === 'tag' ? text.toUpperCase() : text;
  const family = BANNER_FONT[style](d);
  const weight = style === 'scroll' ? 'italic 700' : '700';
  let size = size0;
  g.font = `${weight} ${size}px ${family}`;
  while (g.measureText(words).width > maxW * 0.74 && size > size0 * 0.4) { size -= 1; g.font = `${weight} ${size}px ${family}`; }
  const w = Math.min(maxW, g.measureText(words).width + size * 1.3), h = size * 1.5;
  const x0 = cx - w / 2, y0 = cy - h / 2;
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = size * 0.22; g.shadowOffsetY = size * 0.06;
  g.fillStyle = d.plateColor;
  if (style === 'ribbon') {
    // tails behind, folded under
    const tw = h * 0.9, dark = 'rgba(0,0,0,0.35)';
    for (const s of [-1, 1]) {
      const ex = s < 0 ? x0 : x0 + w;
      g.beginPath();
      g.moveTo(ex, y0 + h * 0.25); g.lineTo(ex + s * tw, y0 + h * 0.25); g.lineTo(ex + s * tw * 0.65, y0 + h * 0.75); g.lineTo(ex + s * tw, y0 + h * 1.25); g.lineTo(ex, y0 + h * 1.25);
      g.closePath(); g.fill();
      g.save(); g.shadowColor = 'transparent'; g.fillStyle = dark; g.fill(); g.restore();
    }
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, y0 - h * 0.25, x0 + w, y0); g.lineTo(x0 + w, y0 + h); g.quadraticCurveTo(cx, y0 + h * 0.75, x0, y0 + h); g.closePath(); g.fill();
    g.shadowColor = 'transparent'; g.strokeStyle = d.c1; g.lineWidth = Math.max(2, size * 0.08); g.stroke();
  } else if (style === 'tag') {
    const k = h * 0.35;
    g.beginPath(); g.moveTo(x0 + k, y0); g.lineTo(x0 + w, y0); g.lineTo(x0 + w, y0 + h - k); g.lineTo(x0 + w - k, y0 + h); g.lineTo(x0, y0 + h); g.lineTo(x0, y0 + k); g.closePath(); g.fill();
    g.shadowColor = d.c1; g.shadowBlur = size * 0.4; g.shadowOffsetY = 0;
    g.strokeStyle = d.c1; g.lineWidth = Math.max(2, size * 0.07); g.stroke();
    g.shadowColor = 'transparent';
    g.fillStyle = d.c2; g.fillRect(x0 + w - k * 1.6, y0 + h * 0.18, k * 0.9, h * 0.1);
  } else if (style === 'scroll') {
    const r = rng(text.length * 31 + 7), step = Math.max(6, size * 0.35);
    g.beginPath(); g.moveTo(x0, y0 + r() * 4);
    for (let x = x0 + step; x < x0 + w; x += step) g.lineTo(x, y0 + r() * size * 0.18);
    g.lineTo(x0 + w, y0 + r() * 4);
    for (let y = y0; y < y0 + h; y += step) g.lineTo(x0 + w - r() * size * 0.15, y);
    for (let x = x0 + w - step; x > x0; x -= step) g.lineTo(x, y0 + h - r() * size * 0.18);
    for (let y = y0 + h; y > y0; y -= step) g.lineTo(x0 + r() * size * 0.15, y);
    g.closePath(); g.fill();
    g.shadowColor = 'transparent';
    const stain = g.createRadialGradient(cx, cy, 0, cx, cy, w * 0.6);
    stain.addColorStop(0, 'rgba(0,0,0,0)'); stain.addColorStop(1, 'rgba(90,60,20,0.35)');
    g.fillStyle = stain; g.fill();
  } else if (style === 'board') {
    g.beginPath(); g.roundRect(x0, y0, w, h, size * 0.12); g.fill();
    g.shadowColor = 'transparent';
    g.save(); g.clip();
    const r = rng(5);
    g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      const y = y0 + h * (0.12 + i * 0.16) + r() * 3;
      g.beginPath(); g.moveTo(x0, y); g.bezierCurveTo(x0 + w * 0.3, y + (r() - 0.5) * 6, x0 + w * 0.7, y + (r() - 0.5) * 6, x0 + w, y); g.stroke();
    }
    g.restore();
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 2; g.beginPath(); g.roundRect(x0, y0, w, h, size * 0.12); g.stroke();
    for (const nx of [x0 + size * 0.35, x0 + w - size * 0.35]) { g.fillStyle = '#2b2b2b'; g.beginPath(); g.arc(nx, cy, size * 0.09, 0, TAU); g.fill(); g.fillStyle = '#9a9a9a'; g.beginPath(); g.arc(nx - size * 0.025, cy - size * 0.025, size * 0.035, 0, TAU); g.fill(); }
  } else {
    g.beginPath(); g.roundRect(x0, y0, w, h, h * 0.3); g.fill();
    g.shadowColor = 'transparent';
    g.strokeStyle = d.c1; g.lineWidth = Math.max(2, size * 0.09); g.stroke();
  }
  g.shadowColor = 'transparent';
  g.fillStyle = d.plateInk; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (style === 'tag') { g.shadowColor = d.plateInk; g.shadowBlur = size * 0.3; }
  g.fillText(words, cx, cy + size * 0.04);
  g.restore();
}

// ---------- the status pip ----------

export function drawPip(g, d, cx, cy, r) {
  if (!d.pip) return;
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = r * 0.4; g.shadowOffsetY = r * 0.1;
  const gr = g.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, d.pip); gr.addColorStop(1, rgba('#000000', 0.9));
  g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
  g.shadowColor = 'transparent';
  g.strokeStyle = '#f4f1ea'; g.lineWidth = Math.max(2, r * 0.14); g.stroke();
  if (d.pipText) {
    g.fillStyle = '#ffffff'; g.font = `800 ${r * (d.pipText.length > 1 ? 0.95 : 1.2)}px "IBM Plex Sans", Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = r * 0.16; g.strokeText(d.pipText, cx, cy + r * 0.05);
    g.fillText(d.pipText, cx, cy + r * 0.05);
  }
  g.restore();
}

export const PIP_ANGLE = { tr: -Math.PI / 4, tl: -Math.PI * 3 / 4, br: Math.PI / 4, bl: Math.PI * 3 / 4 };

// ---------- standees: a tall panel with the picture, a frame round the edge and the name along the bottom ----------

/** Draw one face of a standee (w × h px) for a token design. `sw` = the rim's painted swatch (paintSwatch). */
export function renderStandee(g, d, photo, w, h, sw) {
  g.save();
  g.fillStyle = d.bg; g.fillRect(0, 0, w, h);
  const edge = Math.round(w * 0.07);
  const iw = w - edge * 2, ih = h - edge * 2;
  if (photo) {
    g.save(); g.beginPath(); g.rect(edge, edge, iw, ih); g.clip();
    // the same zoom and nudge as the round token, measured from the panel's width
    const half = iw / 2;
    const k = Math.max(iw / photo.naturalWidth, ih / photo.naturalHeight) * d.zoom;
    const pw = photo.naturalWidth * k, ph = photo.naturalHeight * k;
    g.drawImage(photo, w / 2 - pw / 2 + d.ox * half, h / 2 - ph / 2 + d.oy * half - ih * 0.06, pw, ph);
    g.restore();
  }
  // the frame: the rim's material round the edge
  g.save();
  g.beginPath(); g.rect(0, 0, w, h); g.rect(edge, edge, iw, ih); g.clip('evenodd');
  if (sw?.canvas) { const pat = g.createPattern(sw.canvas, 'repeat'); g.fillStyle = pat || d.c1; } else g.fillStyle = d.c1;
  g.fillRect(0, 0, w, h);
  const lit = g.createLinearGradient(0, 0, w, h);
  lit.addColorStop(0, 'rgba(255,255,255,0.3)'); lit.addColorStop(0.5, 'rgba(255,255,255,0)'); lit.addColorStop(1, 'rgba(0,0,0,0.35)');
  g.fillStyle = lit; g.fillRect(0, 0, w, h);
  g.restore();
  g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = Math.max(1, w * 0.006);
  g.strokeRect(edge, edge, iw, ih);
  // genre corners
  const s = edge * 1.6;
  const corners = [[edge, edge, 0], [w - edge, edge, 1], [w - edge, h - edge, 2], [edge, h - edge, 3]];
  if (d.frame === 'neon') {
    g.save(); g.strokeStyle = d.c1; g.shadowColor = d.c1; g.shadowBlur = edge * 0.8; g.lineWidth = Math.max(2, edge * 0.22); g.lineCap = 'round';
    for (const [x, y, i] of corners) {
      const sx = i === 1 || i === 2 ? -1 : 1, sy = i >= 2 ? -1 : 1;
      g.beginPath(); g.moveTo(x, y + sy * s); g.lineTo(x, y); g.lineTo(x + sx * s, y); g.stroke();
    }
    g.strokeStyle = d.c2; g.shadowColor = d.c2;
    g.beginPath(); g.moveTo(edge * 0.5, h * 0.35); g.lineTo(edge * 0.5, h * 0.6); g.stroke();
    g.beginPath(); g.moveTo(w - edge * 0.5, h * 0.3); g.lineTo(w - edge * 0.5, h * 0.5); g.stroke();
    g.restore();
  } else if (d.frame === 'gilded') {
    for (const [x, y, i] of corners) {
      const a = [Math.PI / 4, Math.PI * 3 / 4, -Math.PI * 3 / 4, -Math.PI / 4][i];
      leaf(g, x + Math.cos(a) * s * 0.35, y + Math.sin(a) * s * 0.35, a + 0.6, s, s * 0.32, d.c1, d.c2);
      leaf(g, x + Math.cos(a) * s * 0.35, y + Math.sin(a) * s * 0.35, a - 0.6, s, s * 0.32, d.c1, d.c2);
      gem(g, x, y, edge * 0.45, i % 2 ? '#1f5fbf' : '#c1272d');
    }
  } else if (d.frame === 'eldritch') {
    g.save(); g.strokeStyle = d.c2; g.shadowColor = d.c2; g.shadowBlur = edge * 0.6; g.lineWidth = Math.max(1.2, edge * 0.12); g.lineCap = 'round';
    const r = rng(1890);
    for (let y = edge * 1.5; y < h - edge * 1.5; y += edge * 1.6) { sigil(g, edge / 2, y, edge * 0.32, r); sigil(g, w - edge / 2, y, edge * 0.32, r); }
    g.restore();
  } else if (d.frame === 'brass') {
    for (const [x, y] of corners) {
      g.save();
      const gr = g.createRadialGradient(x - edge * 0.15, y - edge * 0.15, 1, x, y, edge * 0.4);
      gr.addColorStop(0, '#fff2c4'); gr.addColorStop(0.4, d.c1); gr.addColorStop(1, d.c2);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, edge * 0.4, 0, TAU); g.fill(); g.restore();
    }
    g.save(); g.fillStyle = d.c1; g.strokeStyle = d.c2; g.lineWidth = 1.5; star(g, w / 2, edge * 0.55, edge * 0.7); g.fill(); g.stroke(); g.restore();
  }
  if (d.glow) {
    const gl = g.createLinearGradient(0, edge, 0, h - edge);
    gl.addColorStop(0, 'rgba(0,0,0,0)'); gl.addColorStop(1, rgba(d.glow, 0.35));
    g.save(); g.globalCompositeOperation = 'screen'; g.fillStyle = gl; g.fillRect(edge, edge, iw, ih); g.restore();
  }
  drawBanner(g, d, d.plate, w / 2, h - edge - w * 0.11, w * 0.9, w * 0.085);
  if (d.pip) drawPip(g, d, w - edge * 2.2, edge * 2.2, edge * 1.1);
  g.restore();
}
