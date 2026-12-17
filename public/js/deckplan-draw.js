// Draws one deck of a starship deck plan (shared/deckplan.js) onto a canvas: the hull against open space, each
// room's floor, the fittings, walls and sliding doors, and the room names. Our own top-down art, all drawn in code.
// `P` is pixels per grid square (70 matches Lantern's default grid; one square is 1.5 m).
import { rng } from '/shared/mapgen.js';

const FLOORS = {
  corridor: { base: '#2c3238', kind: 'grate' },
  bridge: { base: '#1f2a37', kind: 'carpet', speck: '#26334a' },
  stateroom: { base: '#433a33', kind: 'carpet', speck: '#4c4239' },
  lounge: { base: '#38344a', kind: 'carpet', speck: '#413c55' },
  galley: { base: '#8f979d', kind: 'tile', line: '#7b8389' },
  medical: { base: '#c4cfd3', kind: 'tile', line: '#aab6bb' },
  lowberth: { base: '#25343d', kind: 'plate', line: '#1f2c33' },
  airlock: { base: '#373d43', kind: 'plate', line: '#2c3136', hazard: true },
  turret: { base: '#353b41', kind: 'plate', line: '#2b3035' },
  barbette: { base: '#353b41', kind: 'plate', line: '#2b3035' },
  armoury: { base: '#343a34', kind: 'plate', line: '#2a2f2a' },
  brig: { base: '#3d3f42', kind: 'plate', line: '#323437' },
  workshop: { base: '#3b3f44', kind: 'plate', line: '#30343a' },
  training: { base: '#3a3f47', kind: 'plate', line: '#30343b' },
  store: { base: '#3a4046', kind: 'plate', line: '#2f353a' },
  cargo: { base: '#3a4046', kind: 'plate', line: '#2f353a', aisle: true },
  bay: { base: '#34393f', kind: 'plate', line: '#2a2f34', pad: true },
  weaponbay: { base: '#34393f', kind: 'plate', line: '#2a2f34' },
  engineering: { base: '#30353a', kind: 'plate', line: '#262a2e', hazard: true },
  fuel: { base: '#15303d', kind: 'tank' },
  sensors: { base: '#1d2430', kind: 'circuit' },
  // stations
  hub: { base: '#5d6670', kind: 'tile', line: '#525a63', inlay: '#7fd0ff' },
  plaza: { base: '#8a8170', kind: 'tile', line: '#7b7363', inlay: '#e0b860' },
  control: { base: '#1f2a37', kind: 'carpet', speck: '#26334a' },
  customs: { base: '#9aa2a8', kind: 'tile', line: '#868e94', hazard: true },
  office: { base: '#3d3a46', kind: 'carpet', speck: '#45424f' },
  shop: { base: '#a08a6a', kind: 'tile', line: '#8d785a' },
  bar: { base: '#5a3c26', kind: 'planks' },
  diner: { base: '#9c8f7e', kind: 'tile', line: '#8a7e6e' },
  lobby: { base: '#4a3640', kind: 'carpet', speck: '#553f4a' },
  hotel: { base: '#3e3a4a', kind: 'carpet', speck: '#474254' },
  barracks: { base: '#3c4038', kind: 'plate', line: '#32362f' },
  quarters: { base: '#433a33', kind: 'carpet', speck: '#4c4239' },
  suite: { base: '#4a2f36', kind: 'carpet', speck: '#56363f' },
  mess: { base: '#7d8288', kind: 'tile', line: '#6d7278' },
  briefing: { base: '#2c3442', kind: 'carpet', speck: '#333c4c' },
  security: { base: '#363c44', kind: 'plate', line: '#2c3139' },
  power: { base: '#30353a', kind: 'plate', line: '#262a2e', hazard: true },
  lifesupport: { base: '#2f3d3f', kind: 'plate', line: '#263234' },
  hydro: { base: '#263a2b', kind: 'grate' },
  comms: { base: '#1d2430', kind: 'circuit' },
  lab: { base: '#d3dadd', kind: 'tile', line: '#bcc4c8' },
  archive: { base: '#2f3440', kind: 'carpet', speck: '#363c49' },
  washroom: { base: '#b6c3c8', kind: 'tile', line: '#9eacb2' },
  range: { base: '#3a3d40', kind: 'plate', line: '#303336', hazard: true },
  vault: { base: '#3b3d42', kind: 'plate', line: '#303237' },
  magazine: { base: '#343a34', kind: 'plate', line: '#2a2f2a', hazard: true },
  suits: { base: '#373d43', kind: 'plate', line: '#2c3136' },
  hangar: { base: '#34393f', kind: 'plate', line: '#2a2f34', pad: true },
  // pirate caverns (most are bare rock; fitted ones get plating)
  bunks: { base: '#4a4239', kind: 'rock' }, boss: { base: '#4a2f36', kind: 'carpet', speck: '#56363f' },
  bladders: { base: '#3f3a33', kind: 'rock' }, pit: { base: '#5a4a38', kind: 'rock' }, bolthole: { base: '#373d43', kind: 'plate', line: '#2c3136' },
};
/** On an asteroid, any room not listed here is bare rock floor in its own tint. */
const FITTED = ['boss', 'vault', 'power', 'medical', 'office', 'bolthole', 'hangar'];
const HULL = '#6f7a86', HULL_DARK = '#3f4852', HULL_LINE = '#8995a3';

/** Render one deck to a new canvas. `labels`: write the room names on the floor. */
export function drawDeck(L, P = 70, { labels = true } = {}) {
  const c = document.createElement('canvas');
  c.width = L.cols * P; c.height = L.rows * P;
  const g = c.getContext('2d');
  const r = rng((L.seed * 7919 + L.deck * 131 + 5) >>> 0);
  space(g, c.width, c.height, r);
  if (L.kind === 'station') stationHull(g, L, P, r);
  else if (L.kind === 'asteroid') rockShape(g, L, P, r);
  else hullShape(g, L, P);
  L.rooms.forEach((rm, i) => floor(g, L, i, rm, P, r));
  const ground = ['stairs', 'mat', 'hydro', 'fountain'];
  for (const o of L.objects.filter((o) => ground.includes(o.type))) object(g, o, P, r);
  for (const o of L.objects.filter((o) => !ground.includes(o.type))) { shadow(g, o, P); object(g, o, P, r); }
  walls(g, L, P);
  if (labels) roomLabels(g, L, P);
  titleBlock(g, L, P);
  vignette(g, c.width, c.height);
  return c;
}

// ---------- space and hull ----------
function space(g, w, h, r) {
  const bg = g.createRadialGradient(w * 0.5, h * 0.45, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.7);
  bg.addColorStop(0, '#111c31'); bg.addColorStop(1, '#04060b');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 2600; i++) {
    g.globalAlpha = 0.15 + r() * 0.65;
    g.fillStyle = r() < 0.15 ? '#ffd9a8' : '#dfe8ff';
    const s = r() < 0.92 ? 1 : 2;
    g.fillRect(r() * w, r() * h, s, s);
  }
  g.globalAlpha = 1;
}

/** Each row of the ship: where its floor starts and ends. */
function rowSpans(L) {
  const out = [];
  for (let y = L.ship.y; y < L.ship.y + L.ship.h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < L.cols; x++) if (L.grid[y][x] >= 0) { if (a < 0) a = x; b = x + 1; }
    if (a >= 0) out.push({ y, a, b });
  }
  return out;
}

function hullShape(g, L, P) {
  const spans = rowSpans(L);
  const pad = 0.55;
  const first = spans[0], last = spans[spans.length - 1];
  const cx = (L.ship.x + L.ship.w / 2) * P;
  const pts = [[cx, (first.y - pad) * P]];
  for (const s of spans) pts.push([(s.b + pad) * P, (s.y + 0.5) * P]);
  pts.push([(last.b + pad * 0.6) * P, (last.y + 1 + pad) * P], [(last.a - pad * 0.6) * P, (last.y + 1 + pad) * P]);
  for (const s of [...spans].reverse()) pts.push([(s.a - pad) * P, (s.y + 0.5) * P]);
  const outline = () => {
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = pts[i], [nx, ny] = pts[(i + 1) % pts.length];
      g.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    }
    g.closePath();
  };
  // wings or fins near the stern (a streamlined hull flies in air too), then the engines' glow
  const wingY = last.y - Math.min(8, Math.floor(spans.length * 0.35));
  if (L.hull !== 'blunt') {
    g.fillStyle = HULL_DARK; g.strokeStyle = HULL_LINE; g.lineWidth = P * 0.05;
    for (const side of [-1, 1]) {
      const edge = side < 0 ? (last.a - pad) * P : (last.b + pad) * P;
      const span = (L.hull === 'needle' ? 1.6 : 3.2) * P;
      g.beginPath();
      g.moveTo(edge, wingY * P);
      g.lineTo(edge + side * span, (last.y - 0.5) * P);
      g.lineTo(edge + side * span, (last.y + 1) * P);
      g.lineTo(edge, (last.y + 0.6) * P);
      g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.08)';
      g.beginPath(); g.moveTo(edge + side * P * 0.3, (wingY + 1.2) * P); g.lineTo(edge + side * (span - P * 0.3), (last.y - 0.2) * P); g.stroke();
      g.strokeStyle = HULL_LINE;
    }
  }
  const sternY = (last.y + 1 + pad) * P;
  for (let x = last.a + 1; x < last.b - 1; x += 2) {
    const ex = (x + 0.5) * P;
    const plume = g.createRadialGradient(ex, sternY, 0, ex, sternY + P * 1.2, P * 1.6);
    plume.addColorStop(0, 'rgba(140,210,255,0.55)'); plume.addColorStop(0.5, 'rgba(70,120,255,0.18)'); plume.addColorStop(1, 'rgba(40,60,200,0)');
    g.fillStyle = plume; g.beginPath(); g.ellipse(ex, sternY + P * 0.7, P * 0.55, P * 1.5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a3036'; g.strokeStyle = '#99a5b2'; g.lineWidth = P * 0.05;
    g.beginPath(); g.moveTo(ex - P * 0.42, sternY - P * 0.1); g.lineTo(ex + P * 0.42, sternY - P * 0.1); g.lineTo(ex + P * 0.32, sternY + P * 0.35); g.lineTo(ex - P * 0.32, sternY + P * 0.35); g.closePath(); g.fill(); g.stroke();
  }
  // the hull itself: plating with a highlight down one side
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = P * 0.6;
  outline(); g.fillStyle = HULL; g.fill();
  g.restore();
  g.save(); outline(); g.clip();
  const sheen = g.createLinearGradient(L.ship.x * P, 0, (L.ship.x + L.ship.w) * P, 0);
  sheen.addColorStop(0, 'rgba(255,255,255,0.18)'); sheen.addColorStop(0.45, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = sheen; g.fillRect(0, 0, L.cols * P, L.rows * P);
  g.strokeStyle = 'rgba(30,36,44,0.35)'; g.lineWidth = 1;
  for (let y = first.y - 1; y <= last.y + 2; y += 1) { g.beginPath(); g.moveTo(0, y * P + P * 0.5); g.lineTo(L.cols * P, y * P + P * 0.5); g.stroke(); }
  g.restore();
  g.lineWidth = P * 0.06; g.strokeStyle = '#a7b2bf'; outline(); g.stroke();
}

// ---------- stations ----------
/** A station: solar wings off the corners, the hull plating round every room, ships tied up at the airlocks. */
function stationHull(g, L, P, r) {
  const { x: sx, y: sy, w: sw } = L.ship;
  const cx = (sx + sw / 2) * P, cy = (sy + sw / 2) * P;
  // solar wings on the diagonals, on every level (they're the same structure seen at that height)
  g.save(); g.translate(cx, cy);
  for (let k = 0; k < 4; k++) {
    g.save(); g.rotate(Math.PI / 4 + k * Math.PI / 2);
    const from = sw * 0.47 * P, len = Math.min(L.cols, L.rows) * 0.5 * P - from - P * 0.6, wid = P * 2.2;
    g.fillStyle = '#59636e'; g.fillRect(from - P * 0.4, -P * 0.18, len + P * 0.4, P * 0.36); // the truss
    for (let s = 0; s < 2; s++) {
      const y0 = s ? P * 0.3 : -P * 0.3 - wid;
      const pg = g.createLinearGradient(0, y0, 0, y0 + wid);
      pg.addColorStop(0, '#1f3a6e'); pg.addColorStop(1, '#14284d');
      g.fillStyle = pg; g.fillRect(from + P * 0.6, y0, len - P * 0.6, wid);
      g.strokeStyle = 'rgba(150,190,255,0.35)'; g.lineWidth = 1;
      for (let x = from + P * 0.6; x <= from + len; x += P * 0.5) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + wid); g.stroke(); }
      for (let y = y0; y <= y0 + wid; y += P * 0.55) { g.beginPath(); g.moveTo(from + P * 0.6, y); g.lineTo(from + len, y); g.stroke(); }
      g.strokeStyle = '#8b97a4'; g.lineWidth = P * 0.04; g.strokeRect(from + P * 0.6, y0, len - P * 0.6, wid);
    }
    g.restore();
  }
  g.restore();
  // docked ships outside the airlocks
  for (const d of L.docked || []) dockedShip(g, d, P, r);
  // the hull: every floor square, padded out, in two tones so it reads as a rim
  const cellsIn = [];
  for (let y = 0; y < L.rows; y++) for (let x = 0; x < L.cols; x++) if (L.grid[y][x] >= 0) cellsIn.push([x, y]);
  g.save(); g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = P * 0.6;
  g.fillStyle = '#3f4852';
  for (const [x, y] of cellsIn) g.fillRect((x - 0.45) * P, (y - 0.45) * P, P * 1.9, P * 1.9);
  g.restore();
  g.fillStyle = '#6f7a86';
  for (const [x, y] of cellsIn) g.fillRect((x - 0.3) * P, (y - 0.3) * P, P * 1.6, P * 1.6);
  // marker lights round the rim
  for (const [x, y] of cellsIn) {
    if ((x * 31 + y * 17) % 23) continue;
    const open = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => (L.grid[y + dy]?.[x + dx] ?? -1) < 0);
    if (!open) continue;
    const lx = (x + 0.5 + open[0] * 0.75) * P, ly = (y + 0.5 + open[1] * 0.75) * P;
    const lg = g.createRadialGradient(lx, ly, 0, lx, ly, P * 0.3);
    lg.addColorStop(0, (x + y) % 2 ? 'rgba(255,80,70,0.9)' : 'rgba(120,255,160,0.9)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = lg; g.fillRect(lx - P * 0.3, ly - P * 0.3, P * 0.6, P * 0.6);
  }
}

/** A ship tied up at a station: nose out, its airlock against the station's. */
function dockedShip(g, d, P, r) {
  g.save();
  g.translate(d.x * P, d.y * P);
  g.rotate((d.dir || 0) * Math.PI / 180);
  const len = d.len * P, wid = len * 0.5;
  // engines' glow at the far end (pointing away from the station = up in this frame is the nose)
  g.fillStyle = '#7d8995'; g.strokeStyle = '#2a3038'; g.lineWidth = P * 0.06;
  g.beginPath(); g.moveTo(0, -len / 2);
  g.bezierCurveTo(wid * 0.55, -len * 0.3, wid * 0.55, len * 0.2, wid * 0.42, len / 2);
  g.lineTo(-wid * 0.42, len / 2);
  g.bezierCurveTo(-wid * 0.55, len * 0.2, -wid * 0.55, -len * 0.3, 0, -len / 2);
  g.fill(); g.stroke();
  g.strokeStyle = 'rgba(30,36,44,0.4)'; g.lineWidth = 1;
  for (let y = -len * 0.3; y < len / 2; y += P * 0.6) { g.beginPath(); g.moveTo(-wid * 0.5, y); g.lineTo(wid * 0.5, y); g.stroke(); }
  g.fillStyle = '#2a4a66'; g.beginPath(); g.ellipse(0, -len * 0.3, wid * 0.16, len * 0.08, 0, 0, Math.PI * 2); g.fill();
  for (const s of [-1, 1]) { g.fillStyle = '#4a545e'; g.fillRect(s * wid * 0.55 - P * 0.3, -len * 0.05, P * 0.6, len * 0.35); }
  // a boarding tube to the station
  g.fillStyle = '#c9c2ae'; g.fillRect(-P * 0.45, len / 2 - P * 0.1, P * 0.9, P * 0.75);
  g.rotate(-(d.dir || 0) * Math.PI / 180); // the name reads upright
  if (d.name) {
    g.font = `700 ${Math.round(P * 0.26)}px "Segoe UI", system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.strokeStyle = 'rgba(0,0,0,0.8)'; g.lineWidth = 3; g.strokeText(d.name.toUpperCase(), 0, 0); g.fillStyle = '#e9eefc'; g.fillText(d.name.toUpperCase(), 0, 0);
  }
  g.restore();
}

// ---------- asteroids ----------
/** The rock a pirate base is dug into: a lumpy grey-brown mass with craters, lit from the top left. */
function rockShape(g, L, P, r) {
  const rock = L.rock || [];
  const solid = (x, y) => rock[y]?.[x] === '1' || (L.grid[y]?.[x] ?? -1) >= 0;
  const cellsIn = [];
  for (let y = 0; y < L.rows; y++) for (let x = 0; x < L.cols; x++) if (solid(x, y)) cellsIn.push([x, y]);
  g.save(); g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = P;
  g.fillStyle = '#3d3832';
  for (const [x, y] of cellsIn) { g.beginPath(); g.arc((x + 0.5) * P, (y + 0.5) * P, P * 0.85, 0, Math.PI * 2); g.fill(); }
  g.restore();
  const { x: bx, y: by, w: bw, h: bh } = L.ship;
  const light = g.createLinearGradient(bx * P, by * P, (bx + bw) * P, (by + bh) * P);
  light.addColorStop(0, '#6e665b'); light.addColorStop(0.55, '#4b453d'); light.addColorStop(1, '#2a2622');
  g.fillStyle = light;
  for (const [x, y] of cellsIn) { g.beginPath(); g.arc((x + 0.5) * P, (y + 0.5) * P, P * 0.72, 0, Math.PI * 2); g.fill(); }
  // texture: lumps, then craters
  for (let k = 0; k < cellsIn.length * 1.5; k++) {
    const [x, y] = cellsIn[Math.floor(r() * cellsIn.length)];
    const px = (x + r()) * P, py = (y + r()) * P, pr = P * (0.3 + r() * 0.9);
    const lg = g.createRadialGradient(px - pr * 0.3, py - pr * 0.3, 0, px, py, pr);
    lg.addColorStop(0, r() < 0.5 ? 'rgba(255,240,220,0.08)' : 'rgba(0,0,0,0.14)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = lg; g.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }
  for (let k = 0; k < cellsIn.length / 25; k++) {
    const [x, y] = cellsIn[Math.floor(r() * cellsIn.length)];
    const px = (x + 0.5) * P, py = (y + 0.5) * P, cr = P * (0.4 + r() * 1.4);
    g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.ellipse(px, py, cr, cr * 0.85, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,235,205,0.14)'; g.lineWidth = P * 0.08; g.beginPath(); g.arc(px, py, cr, Math.PI * 0.1, Math.PI * 1.0); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(px, py, cr, Math.PI * 1.1, Math.PI * 2); g.stroke();
  }
}
function rockTint(hex) { // a room's colour mixed into bare stone
  const n = parseInt(hex.slice(1), 16), m = 0x4a4038;
  const mix = (sh) => Math.round(((n >> sh) & 255) * 0.3 + ((m >> sh) & 255) * 0.7);
  return `#${((mix(16) << 16) | (mix(8) << 8) | mix(0)).toString(16).padStart(6, '0')}`;
}

// ---------- floors ----------
function cellsOf(L, i) {
  const out = [];
  for (let y = 0; y < L.rows; y++) for (let x = 0; x < L.cols; x++) if (L.grid[y][x] === i) out.push([x, y]);
  return out;
}

function floor(g, L, i, rm, P, r) {
  let f = FLOORS[rm.role] || FLOORS.store;
  if (L.kind === 'asteroid' && !FITTED.includes(rm.role)) f = { base: f.kind === 'rock' ? f.base : rockTint(f.base), kind: 'rock', tunnel: rm.role === 'corridor' };
  const cells = cellsOf(L, i);
  if (!cells.length) return;
  g.save();
  g.beginPath(); for (const [x, y] of cells) g.rect(x * P, y * P, P, P); g.clip();
  const x0 = rm.x * P, y0 = rm.y * P, w = rm.w * P, h = rm.h * P;
  g.fillStyle = f.base; g.fillRect(x0, y0, w, h);
  if (f.kind === 'carpet') {
    for (let k = 0; k < (w * h) / 70; k++) { g.fillStyle = r() < 0.5 ? f.speck : shade(f.base, -10); g.fillRect(x0 + r() * w, y0 + r() * h, 2, 2); }
  } else if (f.kind === 'tile') {
    g.strokeStyle = f.line; g.lineWidth = 1.5;
    for (let x = x0; x <= x0 + w; x += P / 2) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + h); g.stroke(); }
    for (let y = y0; y <= y0 + h; y += P / 2) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w, y); g.stroke(); }
  } else if (f.kind === 'plate') {
    g.strokeStyle = f.line; g.lineWidth = 2;
    for (let x = x0; x <= x0 + w; x += P) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + h); g.stroke(); }
    for (let y = y0; y <= y0 + h; y += P) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w, y); g.stroke(); }
    g.fillStyle = shade(f.base, 10);
    for (const [x, y] of cells) for (const [dx, dy] of [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]]) { g.beginPath(); g.arc((x + dx) * P, (y + dy) * P, P * 0.025, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = shade(f.base, 7); g.lineWidth = 1;
    for (let j = 0; j * 10 < h; j++) for (let k = 0; k * 10 < w; k++) {
      const xx = x0 + k * 10 + (j % 2) * 5, yy = y0 + j * 10;
      g.beginPath(); if ((k + j) % 2) { g.moveTo(xx, yy); g.lineTo(xx + 5, yy + 2); } else { g.moveTo(xx, yy + 2); g.lineTo(xx + 5, yy); } g.stroke();
    }
  } else if (f.kind === 'grate') {
    g.strokeStyle = '#22272c'; g.lineWidth = 2;
    for (let x = x0; x <= x0 + w; x += P / 5) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + h); g.stroke(); }
    g.strokeStyle = '#3a4148'; g.lineWidth = 1;
    for (let y = y0; y <= y0 + h; y += P / 5) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w, y); g.stroke(); }
    // guide lights down both edges
    for (let y = y0 + P * 0.5; y < y0 + h; y += P) for (const x of [x0 + P * 0.12, x0 + w - P * 0.12]) {
      const lg = g.createRadialGradient(x, y, 0, x, y, P * 0.25);
      lg.addColorStop(0, 'rgba(130,220,255,0.75)'); lg.addColorStop(1, 'rgba(130,220,255,0)');
      g.fillStyle = lg; g.fillRect(x - P * 0.25, y - P * 0.25, P * 0.5, P * 0.5);
    }
  } else if (f.kind === 'tank') {
    const tg = g.createLinearGradient(x0, y0, x0 + w, y0 + h);
    tg.addColorStop(0, '#1b3b4b'); tg.addColorStop(1, '#0f2530');
    g.fillStyle = tg; g.fillRect(x0, y0, w, h);
    g.strokeStyle = 'rgba(120,190,220,0.14)'; g.lineWidth = 3;
    for (let k = -h; k < w; k += P * 0.35) { g.beginPath(); g.moveTo(x0 + k, y0 + h); g.lineTo(x0 + k + h, y0); g.stroke(); }
    g.strokeStyle = 'rgba(160,210,230,0.35)'; g.lineWidth = P * 0.05;
    for (let y = y0 + P * 1.5; y < y0 + h - P * 0.5; y += P * 3) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w, y); g.stroke(); } // baffles
  } else if (f.kind === 'circuit') {
    g.strokeStyle = 'rgba(90,200,255,0.25)'; g.lineWidth = 2;
    for (let k = 0; k < (w * h) / (P * 20); k++) {
      let x = x0 + Math.floor(r() * rm.w) * P + P / 2, y = y0 + Math.floor(r() * rm.h) * P + P / 2;
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 3; s++) { if (r() < 0.5) x += (r() < 0.5 ? -1 : 1) * P * 0.5; else y += (r() < 0.5 ? -1 : 1) * P * 0.5; g.lineTo(x, y); }
      g.stroke();
    }
  }
  else if (f.kind === 'planks') {
    for (let y = y0, k = 0; y < y0 + h; y += P / 4, k++) {
      g.fillStyle = k % 2 ? '#5f4029' : '#553923'; g.fillRect(x0, y, w, P / 4);
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w, y); g.stroke();
      for (let x = x0 + ((k * 37) % 3) * P * 0.4; x < x0 + w; x += P * 1.2) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + P / 4); g.stroke(); }
    }
  } else if (f.kind === 'rock') {
    // bare stone: blotches, grit and scratches from tools, darker for tunnels
    const at = () => { const [cx, cy] = cells[Math.floor(r() * cells.length)]; return [(cx + r()) * P, (cy + r()) * P]; };
    for (let k = 0; k < cells.length * 2; k++) {
      const [bx, by] = at(), br = P * (0.2 + r() * 0.6);
      const bg = g.createRadialGradient(bx, by, 0, bx, by, br);
      bg.addColorStop(0, r() < 0.5 ? 'rgba(255,240,220,0.07)' : 'rgba(0,0,0,0.12)'); bg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = bg; g.fillRect(bx - br, by - br, br * 2, br * 2);
    }
    for (let k = 0; k < cells.length * 40; k++) { const [gx, gy] = at(); g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.08)'; g.fillRect(gx, gy, 2, 2); }
    g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 1;
    for (let k = 0; k < cells.length * 4; k++) { const [sx, sy] = at(); g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + (r() - 0.5) * P * 0.6, sy + (r() - 0.5) * P * 0.6); g.stroke(); }
    if (f.tunnel) { // work lights strung along the tunnels
      for (const [cx, cy] of cells) if ((cx * 7 + cy * 13) % 9 === 0) {
        const lx = (cx + 0.5) * P, ly = (cy + 0.5) * P;
        const lg = g.createRadialGradient(lx, ly, 0, lx, ly, P * 0.9);
        lg.addColorStop(0, 'rgba(255,190,110,0.28)'); lg.addColorStop(1, 'rgba(255,190,110,0)');
        g.fillStyle = lg; g.fillRect(lx - P, ly - P, P * 2, P * 2);
      }
    }
  }
  if (f.inlay) { // a ring of light set into the floor of a hub
    const ix = x0 + w / 2, iy = y0 + h / 2, ir = Math.min(w, h) * 0.38;
    g.strokeStyle = f.inlay; g.globalAlpha = 0.35; g.lineWidth = P * 0.08;
    g.beginPath(); g.arc(ix, iy, ir, 0, Math.PI * 2); g.stroke();
    g.lineWidth = P * 0.03; g.beginPath(); g.arc(ix, iy, ir * 0.8, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
  }
  if (f.aisle) { // a painted walkway down the middle of a hold
    const ax = (L.ship.x + L.ship.w / 2 - 1) * P;
    g.fillStyle = 'rgba(240,200,60,0.12)'; g.fillRect(ax, y0, 2 * P, h);
    g.strokeStyle = 'rgba(240,200,60,0.55)'; g.lineWidth = P * 0.05; g.setLineDash([P * 0.3, P * 0.2]);
    for (const x of [ax, ax + 2 * P]) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + h); g.stroke(); }
    g.setLineDash([]);
  }
  if (f.pad) { // a landing circle
    const px = x0 + w * 0.3, py = y0 + h / 2, pr = Math.min(w * 0.28, h * 0.45);
    g.strokeStyle = 'rgba(240,200,60,0.45)'; g.lineWidth = P * 0.07;
    g.beginPath(); g.arc(px, py, pr, 0, Math.PI * 2); g.stroke();
  }
  if (f.hazard) { // hazard stripes round the edge
    g.save(); g.lineWidth = P * 0.12;
    for (const [x, y] of cells) {
      for (const [nx, ny, ax, ay, bx, by] of [[x, y - 1, x, y, x + 1, y], [x, y + 1, x, y + 1, x + 1, y + 1], [x - 1, y, x, y, x, y + 1], [x + 1, y, x + 1, y, x + 1, y + 1]]) {
        if (L.grid[ny]?.[nx] === i) continue;
        const grad = g.createLinearGradient(ax * P, ay * P, bx * P + 1, by * P + 1);
        for (let k = 0; k < 6; k++) { grad.addColorStop(k / 6, k % 2 ? '#1b1b1b' : '#c9a227'); grad.addColorStop((k + 1) / 6 - 0.001, k % 2 ? '#1b1b1b' : '#c9a227'); }
        g.strokeStyle = grad; g.globalAlpha = 0.5;
        const ix = ax === bx ? (nx < x ? 1 : -1) * P * 0.08 : 0, iy = ay === by ? (ny < y ? 1 : -1) * P * 0.08 : 0;
        g.beginPath(); g.moveTo(ax * P + ix, ay * P + iy); g.lineTo(bx * P + ix, by * P + iy); g.stroke();
      }
    }
    g.restore();
  }
  // a little dirt and wear
  const wear = g.createRadialGradient(x0 + w / 2, y0 + h / 2, 0, x0 + w / 2, y0 + h / 2, Math.max(w, h) * 0.7);
  wear.addColorStop(0, 'rgba(255,255,255,0.03)'); wear.addColorStop(1, 'rgba(0,0,0,0.22)');
  g.fillStyle = wear; g.fillRect(x0, y0, w, h);
  g.restore();
}

// ---------- fittings ----------
function shadow(g, o, P) {
  if (['pod', 'thruster', 'console', 'screen', 'loot', 'stool', 'boulder', 'bladder', 'target', 'arch'].includes(o.type)) return;
  g.fillStyle = 'rgba(0,0,0,0.28)';
  roundRect(g, o.x * P + P * 0.12, o.y * P + P * 0.14, o.w * P - P * 0.12, o.h * P - P * 0.12, P * 0.1); g.fill();
}

/** Draw `fn(lw, lh)` in the object's own frame: centred, turned so its back (local top) is against its wall. */
function local(g, o, P, fn) {
  const turned = o.rot === 90 || o.rot === 270;
  const lw = (turned ? o.h : o.w) * P, lh = (turned ? o.w : o.h) * P;
  g.save();
  g.translate((o.x + o.w / 2) * P, (o.y + o.h / 2) * P);
  g.rotate((o.rot || 0) * Math.PI / 180);
  fn(lw, lh);
  g.restore();
}

function object(g, o, P, r) {
  const k = P / 70; // sizes below are for 70 px squares
  g.lineJoin = 'round';
  local(g, o, P, (w, h) => {
    const x = -w / 2, y = -h / 2;
    const box = (bx, by, bw, bh, fill, stroke = 'rgba(0,0,0,0.5)', rad = 6 * k) => { roundRect(g, bx, by, bw, bh, rad); g.fillStyle = fill; g.fill(); g.strokeStyle = stroke; g.lineWidth = 2 * k; g.stroke(); };
    const dot = (cx, cy, rad, fill) => { g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
    const glow = (cx, cy, rad, col) => { const gg = g.createRadialGradient(cx, cy, 0, cx, cy, rad); gg.addColorStop(0, col); gg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gg; g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2); };
    switch (o.type) {
      case 'console':
        box(x + 4 * k, y + 2 * k, w - 8 * k, h * 0.55, '#3b4552');
        box(x + 8 * k, y + 5 * k, w - 16 * k, h * 0.22, '#0e2a3a', '#4fd1ff');
        glow(0, y + 14 * k, w * 0.45, 'rgba(80,200,255,0.35)');
        for (let i = 0; i < 4; i++) dot(x + 14 * k + i * (w - 28 * k) / 3, y + h * 0.48, 2.5 * k, ['#ff6b5b', '#ffd25b', '#6bff8f', '#5bc8ff'][i]);
        break;
      case 'seat': case 'captain': {
        const big = o.type === 'captain';
        dot(0, 4 * k, (big ? 22 : 16) * k, big ? '#5a4632' : '#3d4654');
        box(-(big ? 22 : 16) * k, (big ? 12 : 10) * k, (big ? 44 : 32) * k, 12 * k, big ? '#7a5c3a' : '#2c333d', big ? '#d9b26b' : 'rgba(0,0,0,0.5)');
        if (big) { box(-28 * k, -6 * k, 8 * k, 18 * k, '#7a5c3a'); box(20 * k, -6 * k, 8 * k, 18 * k, '#7a5c3a'); }
        break;
      }
      case 'holotable': {
        const rad = Math.min(w, h) / 2 - 6 * k;
        dot(0, 0, rad, '#1b222c'); g.strokeStyle = '#5a6878'; g.lineWidth = 3 * k; g.stroke();
        glow(0, 0, rad * 1.2, 'rgba(90,220,255,0.45)');
        g.strokeStyle = 'rgba(140,235,255,0.85)'; g.lineWidth = 1.5 * k;
        g.beginPath(); g.arc(0, 0, rad * 0.35, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.ellipse(0, 0, rad * 0.7, rad * 0.22, -0.4, 0, Math.PI * 2); g.stroke();
        dot(rad * 0.45, -rad * 0.4, 3 * k, '#ffd28a');
        break;
      }
      case 'locker': case 'cabinet':
        box(x + 6 * k, y + 4 * k, w - 12 * k, h * 0.45, o.type === 'cabinet' ? '#dfe6ea' : '#56606b');
        g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(0, y + 6 * k); g.lineTo(0, y + h * 0.45); g.stroke();
        if (o.type === 'cabinet') { g.fillStyle = '#d33'; g.fillRect(-9 * k, y + h * 0.2, 18 * k, 5 * k); g.fillRect(-2.5 * k, y + h * 0.2 - 6.5 * k, 5 * k, 18 * k); }
        break;
      case 'bed': case 'cot': case 'medbed': {
        const med = o.type === 'medbed';
        box(x + 4 * k, y + 6 * k, w - 8 * k, h - 12 * k, med ? '#d6dde2' : '#3a3e44');
        box(x + 7 * k, y + 9 * k, w - 14 * k, h - 18 * k, med ? '#eef3f5' : o.type === 'cot' ? '#6b6f63' : '#3f5f86', 'rgba(0,0,0,0.25)');
        box(x + 9 * k, y + 12 * k, 24 * k, h - 24 * k, '#e9e6df', 'rgba(0,0,0,0.25)'); // pillow end
        if (!med && o.type === 'bed') { g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x + w * 0.45, y + 9 * k, 6 * k, h - 18 * k); }
        if (med) { box(-6 * k, y - 2 * k, 26 * k, 12 * k, '#2b3440', '#5bc8ff'); glow(7 * k, y + 4 * k, 18 * k, 'rgba(91,200,255,0.4)'); }
        break;
      }
      case 'fresher':
        box(x + 4 * k, y + 4 * k, w - 8 * k, h - 8 * k, '#b9c4ca');
        g.beginPath(); g.ellipse(-8 * k, 4 * k, 9 * k, 13 * k, 0, 0, Math.PI * 2); g.fillStyle = '#eef2f4'; g.fill(); g.strokeStyle = '#8a959b'; g.stroke();
        dot(14 * k, -12 * k, 8 * k, '#eef2f4');
        break;
      case 'desk':
        box(x + 6 * k, y + 4 * k, w - 12 * k, h * 0.5, '#6b4f36');
        box(x + 16 * k, y + 8 * k, w - 32 * k, 8 * k, '#12202b', '#5bc8ff', 2 * k);
        dot(0, y + h * 0.75, 10 * k, '#2c333d');
        break;
      case 'table': {
        const round = Math.abs(w - h) < 1;
        if (round) { dot(0, 0, Math.min(w, h) * 0.3, '#6e5640'); g.strokeStyle = '#3d2f22'; g.lineWidth = 2 * k; g.stroke(); } else box(x + w * 0.2, y + h * 0.25, w * 0.6, h * 0.5, '#6e5640');
        const n = round ? (w > P * 1.5 ? 6 : 4) : 4;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + Math.PI / n;
          const rr = round ? Math.min(w, h) * 0.42 : 0;
          const cx = round ? Math.cos(a) * rr : (i < 2 ? -1 : 1) * w * 0.28, cy = round ? Math.sin(a) * rr : (i % 2 ? 1 : -1) * h * 0.38;
          dot(cx, cy, 8 * k, '#3d4654');
        }
        break;
      }
      case 'sofa':
        box(x + 4 * k, y + 4 * k, w - 8 * k, h - 8 * k, '#6a3d4f');
        box(x + 4 * k, y + 4 * k, w - 8 * k, h * 0.3, '#57303f');
        g.strokeStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.moveTo(0, y + h * 0.3); g.lineTo(0, y + h - 6 * k); g.stroke();
        break;
      case 'screen':
        box(x + 6 * k, y + 2 * k, w - 12 * k, 8 * k, '#0d1b26', '#5bc8ff', 2 * k);
        glow(0, y + 8 * k, w * 0.5, 'rgba(91,200,255,0.35)');
        break;
      case 'plant':
        dot(0, 0, 14 * k, '#5a3f2a');
        for (let i = 0; i < 7; i++) { const a = i * 0.9 + r(); dot(Math.cos(a) * 10 * k, Math.sin(a) * 10 * k, 8 * k, i % 2 ? '#3f8a4a' : '#2f6e3a'); }
        break;
      case 'counter':
        box(x + 2 * k, y + 2 * k, w - 4 * k, h * 0.6, '#aeb7bd');
        for (let i = 0; i < 2; i++) { g.strokeStyle = '#333'; g.lineWidth = 2 * k; g.beginPath(); g.arc(x + w * (0.3 + i * 0.4), y + h * 0.3, 9 * k, 0, Math.PI * 2); g.stroke(); }
        break;
      case 'autochef':
        box(x + 6 * k, y + 4 * k, w - 12 * k, h * 0.6, '#59626b');
        box(x + 14 * k, y + 10 * k, w - 28 * k, h * 0.25, '#221a12', '#ffae42', 3 * k);
        glow(0, y + h * 0.25, 22 * k, 'rgba(255,174,66,0.35)');
        break;
      case 'scanner':
        g.strokeStyle = '#7fd6ff'; g.lineWidth = 5 * k; g.beginPath(); g.arc(0, 0, Math.min(w, h) * 0.35, 0, Math.PI * 2); g.stroke();
        glow(0, 0, w * 0.4, 'rgba(127,214,255,0.25)');
        break;
      case 'rack': case 'ammo':
        box(x + 6 * k, y + 4 * k, w - 12 * k, h * 0.5, o.type === 'ammo' ? '#5c5a2e' : '#2f3437');
        if (o.type === 'ammo') { g.fillStyle = '#d1b23c'; for (let i = 0; i < 3; i++) g.fillRect(x + 12 * k + i * 16 * k, y + 8 * k, 6 * k, h * 0.4); } else { g.strokeStyle = '#8b939a'; g.lineWidth = 3 * k; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(x + 14 * k + i * 12 * k, y + 8 * k); g.lineTo(x + 14 * k + i * 12 * k, y + h * 0.5); g.stroke(); } }
        break;
      case 'bench':
        box(x + 4 * k, y + 4 * k, w - 8 * k, h * 0.5, '#6f7378');
        dot(x + w * 0.3, y + h * 0.25, 6 * k, '#c2852f'); g.fillStyle = '#ddd'; g.fillRect(x + w * 0.55, y + h * 0.18, 18 * k, 5 * k);
        break;
      case 'tools':
        box(x + 14 * k, y + 18 * k, w - 28 * k, h - 36 * k, '#b33b2e'); g.fillStyle = '#222'; g.fillRect(-10 * k, y + 22 * k, 20 * k, 4 * k);
        break;
      case 'mat':
        box(x + 4 * k, y + 4 * k, w - 8 * k, h - 8 * k, '#2f5d8a', 'rgba(255,255,255,0.25)');
        g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2 * k; g.beginPath(); g.arc(0, 0, Math.min(w, h) * 0.25, 0, Math.PI * 2); g.stroke();
        break;
      case 'pod': {
        box(x + 8 * k, y + 5 * k, w - 16 * k, h - 10 * k, '#56636e', 'rgba(0,0,0,0.6)', 14 * k);
        const gl = g.createLinearGradient(0, y, 0, y + h);
        gl.addColorStop(0, '#bfefff'); gl.addColorStop(1, '#4a9ab8');
        box(x + 14 * k, y + 11 * k, w - 28 * k, h - 26 * k, gl, 'rgba(255,255,255,0.4)', 10 * k);
        dot(0, y + h - 12 * k, 3 * k, r() < 0.85 ? '#6bff8f' : '#ffd25b');
        break;
      }
      case 'suit':
        dot(0, -8 * k, 10 * k, '#d9d4c6'); box(-12 * k, 0, 24 * k, 24 * k, '#c9c2ae');
        g.fillStyle = '#2a4a66'; g.beginPath(); g.ellipse(0, -9 * k, 6 * k, 4 * k, 0, 0, Math.PI * 2); g.fill();
        break;
      case 'turret': case 'barbette': case 'baygun': {
        const rad = Math.min(w, h) / 2 - 4 * k;
        // barrels out through the hull behind it
        g.fillStyle = '#20252b'; g.strokeStyle = '#9aa6b3'; g.lineWidth = 2 * k;
        const barrels = o.type === 'turret' ? [-8 * k, 8 * k] : o.type === 'barbette' ? [-10 * k, 0, 10 * k] : [-14 * k, 14 * k];
        for (const bx of barrels) { g.beginPath(); g.rect(bx - 3.5 * k, y - P * 0.9, 7 * k, P * 0.9 + rad * 0.4); g.fill(); g.stroke(); }
        dot(0, 0, rad, '#2c333b'); g.strokeStyle = '#ffcc4d'; g.lineWidth = 3 * k; g.setLineDash([8 * k, 6 * k]); g.beginPath(); g.arc(0, 0, rad, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
        dot(0, 0, rad * 0.62, '#4a5562'); dot(0, rad * 0.2, rad * 0.22, '#1a1f25');
        break;
      }
      case 'ladder':
        g.strokeStyle = '#a9b2bb'; g.lineWidth = 3 * k;
        g.beginPath(); g.moveTo(-10 * k, y + 8 * k); g.lineTo(-10 * k, h / 2 - 8 * k); g.moveTo(10 * k, y + 8 * k); g.lineTo(10 * k, h / 2 - 8 * k); g.stroke();
        for (let yy = y + 14 * k; yy < h / 2 - 8 * k; yy += 10 * k) { g.beginPath(); g.moveTo(-10 * k, yy); g.lineTo(10 * k, yy); g.stroke(); }
        break;
      case 'crate': {
        const cols = ['#6b5236', '#4f5d6b', '#5d6b4f', '#7a6a3a', '#5a4a6b'];
        const fill = cols[Math.floor(r() * cols.length)];
        box(x + 4 * k, y + 4 * k, w - 8 * k, h - 8 * k, fill, 'rgba(0,0,0,0.6)', 3 * k);
        g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3 * k;
        g.beginPath(); g.moveTo(x + 6 * k, y + 6 * k); g.lineTo(x + w - 6 * k, y + h - 6 * k); g.moveTo(x + w - 6 * k, y + 6 * k); g.lineTo(x + 6 * k, y + h - 6 * k); g.stroke();
        if (r() < 0.4) { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + 10 * k, y + 10 * k, 14 * k, 6 * k); }
        break;
      }
      case 'loader':
        box(x + 10 * k, y + 8 * k, w - 20 * k, h - 16 * k, '#d1a72a'); box(x + 16 * k, y + 14 * k, w - 32 * k, 16 * k, '#2c333b');
        g.fillStyle = '#555'; g.fillRect(x + 14 * k, y + h - 12 * k, w - 28 * k, 4 * k);
        break;
      case 'craft': {
        // a small craft from above: a rounded hull, a canopy and two engines
        g.fillStyle = '#8c98a6'; g.strokeStyle = '#2a3038'; g.lineWidth = 3 * k;
        g.beginPath(); g.moveTo(0, y + 6 * k);
        g.bezierCurveTo(w * 0.45, y + h * 0.2, w * 0.42, h * 0.3, w * 0.3, h / 2 - 6 * k);
        g.lineTo(-w * 0.3, h / 2 - 6 * k);
        g.bezierCurveTo(-w * 0.42, h * 0.3, -w * 0.45, y + h * 0.2, 0, y + 6 * k);
        g.fill(); g.stroke();
        g.fillStyle = '#2a4a66'; g.beginPath(); g.ellipse(0, y + h * 0.25, w * 0.14, h * 0.1, 0, 0, Math.PI * 2); g.fill();
        for (const s of [-1, 1]) box(s * w * 0.18 - 8 * k, h / 2 - 16 * k, 16 * k, 12 * k, '#3a424c');
        if (o.label) { g.fillStyle = 'rgba(20,24,30,0.8)'; g.font = `700 ${Math.round(12 * k)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(o.label.toUpperCase(), 0, h * 0.08); }
        break;
      }
      case 'fuelhose':
        g.strokeStyle = '#d1a72a'; g.lineWidth = 4 * k; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(0, 0, (6 + i * 6) * k, 0, Math.PI * 2); g.stroke(); }
        break;
      case 'jdrive': {
        box(x + 4 * k, y + 4 * k, w - 8 * k, h - 8 * k, '#262c34', '#8b97a4', 10 * k);
        const bands = Math.max(2, Math.round(h / (P * 0.5)));
        for (let i = 0; i < bands; i++) {
          const yy = y + 10 * k + (i + 0.5) * (h - 20 * k) / bands;
          g.fillStyle = '#3a6fd8'; g.fillRect(x + 10 * k, yy - 4 * k, w - 20 * k, 8 * k);
          glow(0, yy, w * 0.45, 'rgba(110,150,255,0.25)');
        }
        g.strokeStyle = 'rgba(180,210,255,0.6)'; g.lineWidth = 1.5 * k; g.strokeRect(x + 10 * k, y + 10 * k, w - 20 * k, h - 20 * k);
        break;
      }
      case 'reactor': {
        const rad = Math.min(w, h) / 2 - 5 * k;
        dot(0, 0, rad, '#2d3239'); g.strokeStyle = '#9aa6b3'; g.lineWidth = 3 * k; g.stroke();
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; box(Math.cos(a) * rad * 0.8 - 5 * k, Math.sin(a) * rad * 0.8 - 5 * k, 10 * k, 10 * k, '#4b5560'); }
        glow(0, 0, rad * 0.9, 'rgba(255,170,60,0.75)');
        dot(0, 0, rad * 0.35, '#ffe2a0');
        break;
      }
      case 'thruster':
        dot(0, 0, Math.min(w, h) * 0.38, '#1d2227'); g.strokeStyle = '#7f8a96'; g.lineWidth = 3 * k; g.stroke();
        glow(0, 0, Math.min(w, h) * 0.34, 'rgba(120,190,255,0.55)');
        break;
      case 'fuelproc':
        box(x + 8 * k, y + 8 * k, w - 16 * k, h - 16 * k, '#3a5562');
        g.strokeStyle = '#8fb8c8'; g.lineWidth = 4 * k; g.beginPath(); g.moveTo(x + 8 * k, 0); g.lineTo(x, 0); g.moveTo(w / 2 - 8 * k, 0); g.lineTo(w / 2, 0); g.stroke();
        break;
      case 'sensor':
        g.strokeStyle = '#9fd8ff'; g.lineWidth = 3 * k; g.beginPath(); g.arc(0, 6 * k, 16 * k, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
        dot(0, 0, 4 * k, '#9fd8ff'); glow(0, 0, 24 * k, 'rgba(120,220,255,0.3)');
        break;
      case 'stairs': {
        g.fillStyle = '#4b535c'; g.fillRect(x + 3 * k, y + 3 * k, w - 6 * k, h - 6 * k);
        g.strokeStyle = '#1e2328'; g.lineWidth = 3 * k;
        for (let yy = y + 10 * k; yy < h / 2; yy += 12 * k) { g.beginPath(); g.moveTo(x + 6 * k, yy); g.lineTo(w / 2 - 6 * k, yy); g.stroke(); }
        g.fillStyle = 'rgba(240,200,60,0.85)';
        g.beginPath(); g.moveTo(0, -h * 0.28); g.lineTo(w * 0.16, -h * 0.08); g.lineTo(-w * 0.16, -h * 0.08); g.closePath(); g.fill();
        g.fillRect(-w * 0.05, -h * 0.1, w * 0.1, h * 0.3);
        if (o.label) { g.rotate(-(o.rot || 0) * Math.PI / 180); g.fillStyle = '#fff'; g.font = `700 ${Math.round(13 * k)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeStyle = 'rgba(0,0,0,0.8)'; g.lineWidth = 3 * k; g.strokeText(o.label.toUpperCase(), 0, h * 0.32); g.fillText(o.label.toUpperCase(), 0, h * 0.32); }
        break;
      }
      // ---- stations and pirate bases ----
      case 'lift': {
        box(x + 3 * k, y + 3 * k, w - 6 * k, h - 6 * k, '#2a3038', '#9aa6b2', 8 * k);
        box(x + 12 * k, y + 12 * k, w - 24 * k, h - 24 * k, '#3a434d', 'rgba(255,255,255,0.25)', 6 * k);
        g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 3 * k; g.beginPath(); g.moveTo(0, y + 12 * k); g.lineTo(0, h / 2 - 12 * k); g.stroke();
        glow(0, 0, w * 0.45, 'rgba(120,200,255,0.25)');
        if (o.label) { g.fillStyle = '#fff'; g.font = `700 ${Math.round(14 * k)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineWidth = 3 * k; g.strokeText(o.label.toUpperCase(), 0, 0); g.fillText(o.label.toUpperCase(), 0, 0); }
        break;
      }
      case 'seats':
        box(x + 4 * k, y + 6 * k, w - 8 * k, h * 0.35, '#2c333d');
        for (let i = 0; i < Math.round(w / (22 * k)); i++) box(x + 6 * k + i * 22 * k, y + h * 0.38, 18 * k, h * 0.42, '#4b6a8c', 'rgba(0,0,0,0.45)', 4 * k);
        break;
      case 'kiosk':
        dot(0, 0, Math.min(w, h) * 0.38, '#3a434d'); g.strokeStyle = '#7fd0ff'; g.lineWidth = 3 * k; g.stroke();
        glow(0, 0, w * 0.5, 'rgba(127,208,255,0.35)'); dot(0, 0, 6 * k, '#cfefff');
        break;
      case 'fountain': {
        const rad = Math.min(w, h) / 2 - 6 * k;
        dot(0, 0, rad, '#8b8478'); dot(0, 0, rad * 0.82, '#2f6f8f');
        const wg = g.createRadialGradient(-rad * 0.2, -rad * 0.2, 0, 0, 0, rad * 0.8); wg.addColorStop(0, 'rgba(200,240,255,0.6)'); wg.addColorStop(1, 'rgba(60,140,180,0)');
        g.fillStyle = wg; g.beginPath(); g.arc(0, 0, rad * 0.8, 0, Math.PI * 2); g.fill();
        dot(0, 0, rad * 0.18, '#b7ad9c');
        break;
      }
      case 'stall':
        box(x + 6 * k, y + 6 * k, w - 12 * k, h - 12 * k, '#6b4f36');
        for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#d94f3d' : '#f0e2c0'; g.fillRect(x + 6 * k + i * (w - 12 * k) / 4, y + 6 * k, (w - 12 * k) / 4, h * 0.3); }
        break;
      case 'arch':
        g.strokeStyle = '#9aa6b2'; g.lineWidth = 7 * k; g.beginPath(); g.moveTo(x + 8 * k, 0); g.lineTo(w / 2 - 8 * k, 0); g.stroke();
        g.strokeStyle = '#ff6b5b'; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(x + 10 * k, 0); g.lineTo(w / 2 - 10 * k, 0); g.stroke();
        glow(0, 0, w * 0.4, 'rgba(255,107,91,0.25)');
        break;
      case 'shelf':
        box(x + 4 * k, y + 3 * k, w - 8 * k, h * 0.45, '#5a4a3a');
        for (let i = 0; i < 5; i++) { g.fillStyle = ['#c0504d', '#4f81bd', '#9bbb59', '#f2c75c', '#8064a2'][Math.floor(r() * 5)]; g.fillRect(x + 8 * k + i * (w - 16 * k) / 5, y + 6 * k, (w - 16 * k) / 5 - 2 * k, h * 0.38); }
        break;
      case 'stool':
        dot(0, 0, 11 * k, '#2c333d'); dot(0, 0, 7 * k, '#8a3a3a');
        break;
      case 'bunk':
        box(x + 4 * k, y + 4 * k, w - 8 * k, h - 8 * k, '#4a4f55');
        box(x + 7 * k, y + 7 * k, w - 14 * k, h - 14 * k, r() < 0.5 ? '#5d6b4f' : '#6b5d4f', 'rgba(0,0,0,0.3)');
        box(x + 9 * k, y + 9 * k, w - 18 * k, 18 * k, '#d9d4c6', 'rgba(0,0,0,0.25)');
        g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2 * k; g.strokeRect(x + 2 * k, y + 2 * k, w - 4 * k, h - 4 * k); // the bunk above
        break;
      case 'lsunit':
        box(x + 4 * k, y + 3 * k, w - 8 * k, h * 0.55, '#3f5a5f');
        dot(-12 * k, y + h * 0.3, 9 * k, '#22383c'); g.strokeStyle = '#8fd0d8'; g.lineWidth = 2 * k; g.beginPath(); g.arc(-12 * k, y + h * 0.3, 6 * k, 0, Math.PI * 1.5); g.stroke();
        dot(14 * k, y + h * 0.22, 3 * k, '#6bff8f');
        break;
      case 'hydro':
        box(x + 3 * k, y + 6 * k, w - 6 * k, h - 12 * k, '#3a3226', '#7a6a4a', 3 * k);
        for (let i = 0; i < Math.round(w / (14 * k)); i++) for (let j = 0; j < 2; j++) dot(x + 12 * k + i * 14 * k, y + h * (0.35 + j * 0.3), 6 * k, i % 3 ? '#4f9a4a' : '#6fbf5a');
        glow(0, 0, w * 0.5, 'rgba(255,120,220,0.12)');
        break;
      case 'safe':
        box(x + 8 * k, y + 6 * k, w - 16 * k, h - 14 * k, '#3a3f47', '#9aa6b2', 4 * k);
        dot(0, 2 * k, 10 * k, '#2a2f35'); g.strokeStyle = '#c9ced4'; g.lineWidth = 2 * k; g.beginPath(); g.arc(0, 2 * k, 7 * k, 0, Math.PI * 2); g.stroke();
        break;
      case 'loot':
        for (let i = 0; i < 9; i++) dot((r() - 0.5) * w * 0.6, (r() - 0.5) * h * 0.6, (3 + r() * 4) * k, ['#e8c547', '#d9b13a', '#cfd6dd', '#b93a3a', '#3a7fb9'][Math.floor(r() * 5)]);
        box(-12 * k, -8 * k, 24 * k, 16 * k, '#6b4a2a', 'rgba(0,0,0,0.5)', 3 * k);
        g.fillStyle = '#e8c547'; g.fillRect(-12 * k, -2 * k, 24 * k, 3 * k);
        break;
      case 'bladder': {
        const bw = w - 10 * k, bh = h - 10 * k;
        g.beginPath(); g.ellipse(0, 0, bw / 2, bh / 2, 0, 0, Math.PI * 2);
        const bg = g.createRadialGradient(-bw * 0.15, -bh * 0.2, 0, 0, 0, Math.max(bw, bh) / 2); bg.addColorStop(0, '#7a6a3a'); bg.addColorStop(1, '#3a3220');
        g.fillStyle = bg; g.fill(); g.strokeStyle = '#1e1a12'; g.lineWidth = 2 * k; g.stroke();
        g.strokeStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.moveTo(-bw * 0.4, 0); g.lineTo(bw * 0.4, 0); g.stroke();
        break;
      }
      case 'still':
        dot(-8 * k, y + h * 0.35, 14 * k, '#b0703a'); g.strokeStyle = '#6a3f1e'; g.lineWidth = 2 * k; g.stroke();
        g.strokeStyle = '#c98a4a'; g.lineWidth = 3 * k; g.beginPath(); g.moveTo(4 * k, y + h * 0.3); g.quadraticCurveTo(22 * k, y + h * 0.2, 20 * k, y + h * 0.6); g.stroke();
        break;
      case 'boulder':
        g.fillStyle = '#5b544a'; g.beginPath();
        for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, rr = (14 + r() * 10) * k; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
        g.closePath(); g.fill(); g.strokeStyle = '#2a2622'; g.lineWidth = 2 * k; g.stroke();
        g.fillStyle = 'rgba(255,240,220,0.12)'; g.beginPath(); g.arc(-5 * k, -6 * k, 7 * k, 0, Math.PI * 2); g.fill();
        break;
      case 'target':
        for (let i = 3; i > 0; i--) dot(0, y + h * 0.3, i * 6 * k, i % 2 ? '#d94f3d' : '#f0e2c0');
        break;
      default:
        box(x + 8 * k, y + 8 * k, w - 16 * k, h - 16 * k, '#555');
    }
  });
}

// ---------- walls and doors ----------
function walls(g, L, P) {
  const at = (x, y) => L.grid[y]?.[x] ?? -1;
  const doorEdge = new Set();
  for (const w of L.walls) if (w.kind === 'door') {
    const v = w.a[0] === w.b[0];
    const len = v ? w.b[1] - w.a[1] : w.b[0] - w.a[0];
    for (let k = 0; k < len; k++) doorEdge.add(v ? `v${w.a[0]},${w.a[1] + k}` : `h${w.a[0] + k},${w.a[1]}`);
  }
  const edges = { hull: [], inner: [] };
  for (let y = 0; y <= L.rows; y++) for (let x = 0; x < L.cols; x++) {
    const a = at(x, y - 1), b = at(x, y);
    if (a !== b && !doorEdge.has(`h${x},${y}`)) edges[a < 0 || b < 0 ? 'hull' : 'inner'].push([x, y, x + 1, y]);
  }
  for (let x = 0; x <= L.cols; x++) for (let y = 0; y < L.rows; y++) {
    const a = at(x - 1, y), b = at(x, y);
    if (a !== b && !doorEdge.has(`v${x},${y}`)) edges[a < 0 || b < 0 ? 'hull' : 'inner'].push([x, y, x, y + 1]);
  }
  const stroke = (list, width, col) => {
    g.strokeStyle = col; g.lineWidth = width; g.lineCap = 'square';
    g.beginPath(); for (const [x1, y1, x2, y2] of list) { g.moveTo(x1 * P, y1 * P); g.lineTo(x2 * P, y2 * P); } g.stroke();
  };
  if (L.kind === 'asteroid') { // cut stone: a dark lip and a pale broken edge
    stroke(edges.hull, P * 0.3, '#1a1714'); stroke(edges.hull, P * 0.14, '#5e564c'); stroke(edges.hull, P * 0.04, '#8d8375');
    stroke(edges.inner, P * 0.2, '#14110f'); stroke(edges.inner, P * 0.1, '#4d463e');
  } else {
    stroke(edges.hull, P * 0.26, '#101418'); stroke(edges.hull, P * 0.16, '#7c8896'); stroke(edges.hull, P * 0.04, '#b4c0cc');
    stroke(edges.inner, P * 0.17, '#0d1014'); stroke(edges.inner, P * 0.09, '#59646f');
  }
  g.lineCap = 'butt';
  for (const w of L.walls) if (w.kind === 'door') door(g, w, P);
}

function door(g, w, P) {
  const v = w.a[0] === w.b[0];
  const len = (v ? w.b[1] - w.a[1] : w.b[0] - w.a[0]) * P;
  const outer = !!w.locked; // airlocks, cargo and bay doors
  if (w.secret) { // looks like the wall, with a hairline seam if you know where to look
    g.save(); g.strokeStyle = '#4d463e'; g.lineWidth = P * 0.14; g.lineCap = 'square';
    g.beginPath(); g.moveTo(w.a[0] * P, w.a[1] * P); g.lineTo(w.b[0] * P, w.b[1] * P); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1; g.stroke(); g.restore();
    return;
  }
  g.save();
  g.translate(w.a[0] * P, w.a[1] * P);
  if (v) g.rotate(Math.PI / 2);
  const t = P * (outer ? 0.26 : 0.2);
  // frame posts, then two leaves meeting in the middle
  g.fillStyle = '#0d1014'; g.fillRect(-P * 0.06, -t / 2 - 2, P * 0.12, t + 4); g.fillRect(len - P * 0.06, -t / 2 - 2, P * 0.12, t + 4);
  const leaf = (x0, x1) => {
    g.fillStyle = outer ? '#8a7a3a' : '#9aa6b2'; g.fillRect(x0, -t / 2, x1 - x0, t);
    g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 1.5; g.strokeRect(x0, -t / 2, x1 - x0, t);
  };
  leaf(P * 0.06, len / 2 - 1); leaf(len / 2 + 1, len - P * 0.06);
  if (outer) {
    g.strokeStyle = '#1b1b1b'; g.lineWidth = 3;
    for (let x = P * 0.12; x < len - P * 0.1; x += P * 0.18) { g.beginPath(); g.moveTo(x, -t / 2); g.lineTo(x + t * 0.6, t / 2); g.stroke(); }
  }
  g.fillStyle = outer ? '#ff4a3a' : '#5bff9a';
  g.beginPath(); g.arc(len / 2, 0, P * 0.035, 0, Math.PI * 2); g.fill();
  g.restore();
}

// ---------- words ----------
function roomLabels(g, L, P) {
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const rm of L.rooms) {
    if (rm.role === 'corridor') continue;
    if (L.kind === 'station' && rm.role === 'fuel' && rm.w * rm.h < 12) continue;
    const size = Math.max(P >= 40 ? 10 : 6, Math.round(P * (rm.role === 'fuel' || rm.role === 'sensors' ? 0.2 : 0.24)));
    g.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`;
    let text = rm.name.toUpperCase();
    if (rm.role === 'lowberth' && rm.count) text += ` (${rm.count})`;
    // the label sits on the floor's open middle, a little towards the corridor for side rooms
    const cx = (rm.x + rm.w / 2) * P + (rm.side === 'L' ? P * 0.4 : rm.side === 'R' ? -P * 0.4 : 0);
    const cy = (rm.y + rm.h / 2) * P + (rm.role === 'bridge' ? P * 0.25 : 0);
    const tw = g.measureText(text).width;
    g.fillStyle = 'rgba(8,12,18,0.55)';
    roundRect(g, cx - tw / 2 - 6, cy - size * 0.7, tw + 12, size * 1.4, 4); g.fill();
    g.fillStyle = rm.role === 'fuel' ? '#9fd3e6' : '#f1f4f8';
    g.fillText(text, cx, cy + 1);
  }
}

function titleBlock(g, L, P) {
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillStyle = '#e9eefc'; g.font = `700 ${Math.round(P * 0.42)}px "Segoe UI", system-ui, sans-serif`;
  const [name, deck] = L.title.split(': ');
  g.fillText(name.toUpperCase(), P * 0.5, P * 0.9);
  g.fillStyle = '#8b97b5'; g.font = `${Math.round(P * 0.26)}px "Segoe UI", system-ui, sans-serif`;
  g.fillText(`${deck || ''} · ${L.compass || 'bow ↑'}`, P * 0.5, P * 1.35);
  // a scale bar: two squares = 3 m
  const y = (L.rows - 1) * P;
  g.fillStyle = '#e9eefc'; g.fillRect(P * 0.5, y, P, P * 0.08); g.fillStyle = '#8b97b5'; g.fillRect(P * 1.5, y, P, P * 0.08);
  g.fillStyle = '#e9eefc'; g.fillRect(P * 0.5, y - P * 0.12, 2, P * 0.32); g.fillRect(P * 2.5 - 2, y - P * 0.12, 2, P * 0.32);
  g.font = `${Math.round(P * 0.22)}px "Segoe UI", system-ui, sans-serif`;
  g.fillText('3 m', P * 0.5, y - P * 0.22);
}

function vignette(g, w, h) {
  const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = v; g.fillRect(0, 0, w, h);
}

// ---------- helpers ----------
function roundRect(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, v + amt));
  return `#${((c(n >> 16) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)).toString(16).padStart(6, '0')}`;
}
