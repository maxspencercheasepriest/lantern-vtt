// Traveller starship deck plans: a seeded layout of every deck of a ship, worked out from its tonnage and what it
// carries (the Starship sheet's numbers, or one of the usual kinds of hull). Pure: the same ship and seed always
// give the same plan, here and in the browser. The browser draws each deck (deckplan-draw.js) and makes a scene of
// it, with walls and doors, like the battlemap generator.
//
// Scale: one grid square is 1.5 m, and a displacement ton of ship is about two squares of deck (14 m³ under a 3 m
// ceiling). The nose points up the map. Our own layout rules and names; no published deck plans are copied.
//
// Plan:  { spec, hull, seed, name, width, decks: [Deck], parts: [{ name, role, tons, deck }], fuelShown }
// Deck:  the same shape as a battlemap layout (shared/mapgen.js) so scene:build takes it as it is:
//        { kind: 'deck', seed, cols, rows, title, deck, deckName, grid, ship: { x, y, w, h },
//          rooms: [{ id, name, role, x, y, w, h, side, tons }], walls: [{ a, b, kind, locked, name }],
//          objects: [{ type, x, y, w, h, rot, room }], devices: [] }
import { rng, buildWalls } from './mapgen.js';

export const SQUARE_M = 1.5;
export const SQUARES_PER_TON = 2;
export const MAX_DECKS = 4;
const MARGIN_X = 5, MARGIN_TOP = 3, MARGIN_BOTTOM = 4;

/** Hull shapes, seen from above. `nose` = how long the nose is, against the hull's width. */
export const HULLS = {
  wedge: { label: 'Wedge', nose: 1.1, round: false },
  lifting: { label: 'Lifting body', nose: 0.6, round: true },
  needle: { label: 'Needle', nose: 1.4, round: true },
  blunt: { label: 'Blunt', nose: 0.35, round: true },
};

/** The usual kinds of hull (the same ones the Starship sheet's quick generator picks from), with extra spaces each has. */
export const SHIP_TYPES = {
  'Free trader': { tons: 200, jump: 1, thrust: 1, power: 60, fuel: 41, cargo: 82, staterooms: 10, lowBerths: 20, turrets: 1, hulls: ['lifting', 'blunt'], extras: [] },
  'Far trader': { tons: 200, jump: 2, thrust: 1, power: 75, fuel: 61, cargo: 64, staterooms: 10, lowBerths: 6, turrets: 1, hulls: ['lifting', 'wedge'], extras: [] },
  Scout: { tons: 100, jump: 2, thrust: 2, power: 60, fuel: 23, cargo: 12, staterooms: 4, lowBerths: 0, turrets: 1, hulls: ['wedge'],
    extras: [['Air/raft bay', 'bay', 4], ['Workshop', 'workshop', 2]] },
  Yacht: { tons: 200, jump: 1, thrust: 1, power: 75, fuel: 32, cargo: 22, staterooms: 13, lowBerths: 0, turrets: 0, hulls: ['needle', 'lifting'],
    extras: [['Launch bay', 'bay', 20], ['Medical bay', 'medical', 4]] },
  'Patrol corvette': { tons: 400, jump: 3, thrust: 4, power: 300, fuel: 136, cargo: 32, staterooms: 18, lowBerths: 0, turrets: 2, barbettes: 1, hulls: ['wedge', 'needle'],
    extras: [['Armoury', 'armoury', 2], ['Brig', 'brig', 4], ['Medical bay', 'medical', 4], ['Gig bay', 'bay', 24]] },
  'Mercenary cruiser': { tons: 800, jump: 3, thrust: 3, power: 520, fuel: 260, cargo: 90, staterooms: 25, lowBerths: 4, turrets: 4, hulls: ['blunt'],
    extras: [['Cutter bay', 'bay', 60], ['Armoury', 'armoury', 4], ['Medical bay', 'medical', 8], ['Training room', 'training', 8], ['Brig', 'brig', 4]] },
};

/** Rooms nobody walks into: no door is put on them. */
const SEALED = ['fuel', 'sensors'];

const clampInt = (v, def, lo, hi) => { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : def; };
const sq = (tons) => Math.max(2, Math.round(tons * SQUARES_PER_TON));

/** A Starship sheet's data (or a kind's name) → the numbers a plan is made from. Anything missing comes from the kind. */
export function shipSpec(d = {}) {
  if (typeof d === 'string') d = { kind: d };
  const kindText = String(d.kind || '').trim();
  const known = Object.keys(SHIP_TYPES).find((k) => k.toLowerCase() === kindText.toLowerCase())
    || Object.keys(SHIP_TYPES).find((k) => kindText && kindText.toLowerCase().includes(k.toLowerCase()));
  const base = SHIP_TYPES[known] || SHIP_TYPES['Free trader'];
  const tons = clampInt(d.tons, base.tons, 10, 2000);
  const weapons = Array.isArray(d.weapons) ? d.weapons.filter((w) => w && typeof w === 'object') : null;
  const hardpoints = Math.max(1, Math.floor(tons / 100));
  // the sheet's weapons say how many turrets and barbettes there are; without them, the numbers given (or the kind's)
  const count = (mount, given, def) => (weapons ? weapons.filter((w) => w.mount === mount).length : given ?? def ?? 0);
  const scale = tons / base.tons; // a kind's extras grow (a little) with the hull
  return {
    name: String(d.name || '').trim().slice(0, 40) || 'Unnamed ship',
    kind: known || kindText.slice(0, 40) || 'Starship',
    tons,
    jump: clampInt(d.jump, base.jump, 0, 6),
    thrust: clampInt(d.thrust, base.thrust, 0, 9),
    power: clampInt(d.power, base.power, 0, 20000),
    fuel: clampInt(d.fuelMax ?? d.fuel, base.fuel, 0, tons),
    cargo: clampInt(d.cargo, base.cargo, 0, tons),
    staterooms: clampInt(d.staterooms, base.staterooms, 0, 60),
    lowBerths: clampInt(d.lowBerths, base.lowBerths, 0, 60),
    turrets: Math.min(hardpoints, clampInt(count('turret', d.turrets, base.turrets), 0, 0, 12)),
    barbettes: Math.min(Math.max(1, Math.floor(hardpoints / 2)), clampInt(count('barbette', d.barbettes, base.barbettes), 0, 0, 4)),
    bays: tons >= 400 ? clampInt(count('bay', d.bays, 0), 0, 0, 2) : 0,
    hulls: base.hulls,
    extras: (known ? base.extras : []).map(([name, role, t]) => [name, role, Math.max(1, Math.round(t * Math.min(2, Math.max(0.5, scale))))]),
  };
}

export const bridgeTons = (tons) => (tons <= 50 ? 3 : tons < 100 ? 6 : tons <= 200 ? 10 : tons <= 1000 ? 20 : 40);
/** Tons of jump drive, manoeuvre drive and power plant (fusion), roughly as the rules have them. */
export function driveTons(spec) {
  const jump = spec.jump ? Math.ceil(spec.tons * spec.jump * 0.025 + 5) : 0;
  const mdrive = Math.max(spec.thrust ? 1 : 0, Math.ceil(spec.tons * spec.thrust * 0.01));
  const plant = Math.max(1, Math.ceil(spec.power / 15));
  return { jump, mdrive, plant, total: jump + mdrive + plant };
}

/** Every space aboard, in the order they are laid out (crew spaces first, the engines last). */
export function partsOf(spec, r = Math.random) {
  const out = [];
  const add = (name, role, tons, zone, extra = {}) => out.push({ name, role, tons, zone, ...extra });
  add('Bridge', 'bridge', bridgeTons(spec.tons), 'nose');
  add('Airlock', 'airlock', 2, 'side');
  const crew = [];
  for (let i = 1; i <= spec.staterooms; i++) crew.push(['stateroom', `Stateroom ${i}`, 4]);
  const common = Math.max(spec.staterooms ? 2 : 0, spec.staterooms);
  if (common >= 6) { crew.push(['lounge', 'Lounge', Math.ceil(common * 0.6)]); crew.push(['galley', 'Galley', common - Math.ceil(common * 0.6)]); } else if (common) crew.push(['lounge', 'Common area', common]);
  for (const [name, role, tons] of spec.extras) if (tons <= 8) crew.push([role, name, tons]);
  if (spec.lowBerths) crew.push(['lowberth', 'Low berths', spec.lowBerths * 0.5 + 1, { count: spec.lowBerths }]);
  // a little shuffle so two ships of a kind aren't the same inside (staterooms stay in their numbered order)
  for (let i = crew.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); if (crew[i][0] !== 'stateroom' && crew[j][0] !== 'stateroom') [crew[i], crew[j]] = [crew[j], crew[i]]; }
  for (const [role, name, tons, extra] of crew) add(name, role, tons, 'side', extra);
  for (let i = 1; i <= spec.turrets; i++) add(spec.turrets > 1 ? `Turret ${i}` : 'Turret', 'turret', 1, 'side');
  for (let i = 1; i <= spec.barbettes; i++) add(spec.barbettes > 1 ? `Barbette ${i}` : 'Barbette', 'barbette', 5, 'side');
  if (spec.tons >= 400) add('Airlock 2', 'airlock', 2, 'side');
  if (spec.tons >= 1000) add('Airlock 3', 'airlock', 2, 'side');
  for (const [name, role, tons] of spec.extras) if (tons > 8) add(name, role, tons, 'block');
  for (let i = 1; i <= spec.bays; i++) add(spec.bays > 1 ? `Weapon bay ${i}` : 'Weapon bay', 'weaponbay', 50, 'block');
  // the hold, in parts of 50 tons at most so it can spread over decks
  const holds = Math.ceil(spec.cargo / 50);
  for (let i = 0, left = spec.cargo; i < holds; i++) { const t = Math.ceil(left / (holds - i)); left -= t; add(holds > 1 ? `Cargo hold ${i + 1}` : 'Cargo hold', 'cargo', t, 'block'); }
  // the engines: one engine room, or (on a big ship) the jump drive and the power plant in rooms of their own
  const dt = driveTons(spec);
  if (dt.total > 40) {
    if (dt.jump) add('Jump drive', 'engineering', dt.jump, 'block', { drives: { jump: dt.jump, mdrive: 0, plant: 0 } });
    add('Power plant', 'engineering', dt.plant, 'block', { drives: { jump: 0, mdrive: 0, plant: dt.plant } });
    add('Drive room', 'engineering', Math.max(dt.mdrive, 4), 'block', { drives: { jump: 0, mdrive: dt.mdrive, plant: 0 } });
  } else add('Engineering', 'engineering', dt.total, 'block', { drives: dt });
  return out;
}

/** Where a nose of `rows` rows is `w` squares wide, row by row (even widths, so the ship is symmetrical). */
function noseWidths(hull, W, rows) {
  const out = [];
  for (let y = 0; y < rows; y++) {
    const t = (y + 0.6) / rows;
    const w = HULLS[hull].round ? W * Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)) : W * t;
    out.push(Math.min(W, Math.max(2, 2 * Math.round(w / 2))));
  }
  return out;
}

const DECK_NAMES = (n) => (n === 1 ? ['Main deck'] : n === 2 ? ['Upper deck', 'Lower deck'] : n === 3 ? ['Upper deck', 'Middle deck', 'Lower deck'] : ['Deck A', 'Deck B', 'Deck C', 'Deck D']);

/**
 * Make the plan. `input` is a Starship sheet's data or a kind's name; `hull` picks a shape (else the kind's own, by seed).
 */
export function generateDeckPlan(input = {}, { seed = 1, hull } = {}) {
  const spec = shipSpec(input);
  const r = rng((seed ^ 0x5d1c) >>> 0);
  const shape = HULLS[hull] ? hull : r.pick(spec.hulls);
  const parts = partsOf(spec, r);
  const s = spec.tons < 400 ? 4 : spec.tons < 1000 ? 5 : 6; // a side room's width
  const cw = 2; // the corridor down the middle
  const W = 2 * s + cw;
  const total = parts.reduce((a, p) => a + sq(p.tons), 0);
  const n = Math.max(1, Math.min(MAX_DECKS, Math.ceil(total / (W * 24))));

  // share the spaces out over the decks in order, about the same floor on each; the engines are always on the bottom one
  const target = total / n;
  let deck = 0, acc = 0;
  for (const p of parts) {
    if (p.zone === 'nose') { p.deck = 0; acc += sq(p.tons); continue; }
    if (deck < n - 1 && acc + sq(p.tons) / 2 > target * (deck + 1)) deck++;
    p.deck = p.role === 'engineering' && p.drives.mdrive ? n - 1 : deck;
    acc += sq(p.tons);
  }

  // the nose: the bridge fills it from the back; if it's too small the bridge takes whole rows behind it as well
  const noseRows = Math.max(2, Math.round(W * HULLS[shape].nose));
  const widths = noseWidths(shape, W, noseRows);
  const bridge = parts[0];
  let bridgeFrom = noseRows, bridgeArea = 0; // rows bridgeFrom.. of the nose are bridge; the tip above is sensors
  while (bridgeFrom > 0 && bridgeArea < sq(bridge.tons)) { bridgeFrom--; bridgeArea += widths[bridgeFrom]; }
  if (bridgeFrom > 0 && widths[bridgeFrom - 1] < 4) { /* a tip too thin to stand in stays sensors */ }
  if (bridgeFrom === 1 && widths[0] >= 4) bridgeFrom = 0;
  const extraRows = bridgeArea < sq(bridge.tons) ? Math.ceil((sq(bridge.tons) - bridgeArea) / W) : 0;

  // side rooms in two columns either side of the corridor; full-width blocks (holds, bays, engines) behind them
  const per = [];
  for (let d = 0; d < n; d++) {
    const cols = [[], []], height = [0, 0];
    for (const p of parts.filter((q) => q.deck === d && q.zone === 'side')) {
      const h = Math.max(2, Math.ceil(sq(p.tons) / s));
      const c = height[0] <= height[1] ? 0 : 1;
      cols[c].push({ p, h }); height[c] += h;
    }
    const blocks = parts.filter((q) => q.deck === d && q.zone === 'block').map((p) => ({ p, h: Math.max(2, Math.ceil(sq(p.tons) / W)) }));
    per.push({ cols, height, blocks, C: Math.max(3, height[0], height[1]), M: Math.max(3, height[0], height[1]), B: blocks.reduce((a, b) => a + b.h, 0) });
  }
  const body = Math.max(...per.map((x) => x.M + x.B));
  // every deck is the same length: the slack is fuel tank, beside the corridor if it leads on to a hold, else across the stern
  for (const pd of per) { pd.M = body - pd.B; if (pd.blocks.length) pd.C = pd.M; }
  const H = noseRows + extraRows + body;
  const top = MARGIN_TOP, ox = MARGIN_X;
  const cols = W + 2 * MARGIN_X, rows = H + MARGIN_TOP + MARGIN_BOTTOM;
  const sideTop = top + noseRows + extraRows;
  const names = DECK_NAMES(n);
  const airlockSide = r.chance(0.5) ? 'L' : 'R';

  const decks = per.map((pd, d) => {
    const L = { kind: 'deck', seed, deck: d, deckName: names[d], cols, rows, title: `${spec.name}: ${names[d]}`,
      ship: { x: ox, y: top, w: W, h: H }, hull: shape, grid: [], rooms: [], walls: [], objects: [], devices: [] };
    const grid = Array.from({ length: rows }, () => new Array(cols).fill(-1));
    L.grid = grid;
    const inHull = (x, y) => {
      const ly = y - top;
      if (ly < 0 || ly >= H || x < ox || x >= ox + W) return false;
      if (ly < noseRows) { const w = widths[ly]; return x >= ox + (W - w) / 2 && x < ox + (W + w) / 2; }
      if (ly === H - 1 && shape !== 'wedge') return x > ox && x < ox + W - 1; // the stern's corners are rounded off
      return true;
    };
    const room = (name, role, x, y, w, h, extra = {}) => {
      const id = L.rooms.length;
      const rm = { id: `r${id}`, idx: id, name, role, x, y, w, h, ...extra };
      let cells = 0;
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (inHull(i, j) && grid[j][i] === -1) { grid[j][i] = id; cells++; }
      if (!cells) return null;
      L.rooms.push(rm);
      return rm;
    };
    // nose
    if (d === 0) {
      if (bridgeFrom > 0) room('Sensors', 'sensors', ox, top, W, bridgeFrom);
      room(bridge.name, 'bridge', ox, top + bridgeFrom, W, noseRows - bridgeFrom + extraRows, { tons: bridge.tons });
    } else {
      let area = 0;
      for (let y = 0; y < noseRows; y++) area += widths[y];
      area += extraRows * W;
      if (area >= 6) room('Forward hold', 'store', ox, top, W, noseRows + extraRows);
      else room('Sensors', 'sensors', ox, top, W, noseRows + extraRows);
    }
    const corridor = room('Corridor', 'corridor', ox + s, sideTop, cw, pd.C);
    // the two columns of side rooms; whatever is left at the bottom of a column is fuel tank
    const sideRooms = [];
    pd.cols.forEach((list, c) => {
      const x = c === 0 ? ox : ox + s + cw;
      let y = sideTop;
      for (const { p, h } of list) { const rm = room(p.name, p.role, x, y, s, h, { side: c ? 'R' : 'L', tons: p.tons, count: p.count }); if (rm) sideRooms.push(rm); y += h; }
      if (y < sideTop + pd.C) room('Fuel tank', 'fuel', x, y, s, sideTop + pd.C - y, { side: c ? 'R' : 'L' });
    });
    // the corridor stops where the rooms do; the rest of a short deck is tank
    if (pd.M > pd.C) room('Fuel tank', 'fuel', ox, sideTop + pd.C, W, pd.M - pd.C);
    // blocks behind; the last deck's last block is the engine room
    let y = sideTop + pd.M;
    const blockRooms = [];
    for (const { p, h } of pd.blocks) { const rm = room(p.name, p.role, ox, y, W, h, { tons: p.tons, drives: p.drives }); if (rm) blockRooms.push(rm); y += h; }
    if (y < top + H) room('Fuel tank', 'fuel', ox, y, W, top + H - y);

    // ---- doors ----
    const doorSet = new Set();
    const doors = [];
    const door = (vertical, x, y, len, extra = {}) => {
      for (let k = 0; k < len; k++) doorSet.add(vertical ? `v${x},${y + k}` : `h${x + k},${y}`);
      doors.push({ a: [x, y], b: vertical ? [x, y + len] : [x + len, y], kind: 'door', ...extra });
    };
    const cx = ox + s;
    // into the corridor from the nose (bridge or forward hold) and to the first block
    const front = grid[sideTop - 1]?.[cx];
    if (front >= 0 && !SEALED.includes(L.rooms[front].role)) door(false, cx, sideTop, cw);
    if (blockRooms.length && blockRooms[0].y === sideTop + pd.C) door(false, cx, sideTop + pd.M, cw);
    for (let k = 1; k < blockRooms.length; k++) door(false, cx, blockRooms[k].y, cw);
    for (const rm of sideRooms) {
      if (SEALED.includes(rm.role)) continue;
      const dy = rm.y + Math.min(rm.h - 1, Math.floor((rm.h - 1) / 2));
      door(true, rm.side === 'L' ? ox + s : ox + s + cw, dy, 1);
    }
    // ways out through the hull: airlocks, cargo doors, bay doors
    const hullDoor = (rm, len, side, name) => {
      const x = side === 'L' ? ox : ox + W;
      const inside = side === 'L' ? ox : ox + W - 1;
      const ys = [];
      for (let j = rm.y; j < rm.y + rm.h; j++) if (grid[j][inside] === rm.idx) ys.push(j);
      if (ys.length < len) return;
      const at = ys[Math.floor((ys.length - len) / 2)];
      door(true, x, at, len, { locked: true, name });
    };
    for (const rm of sideRooms) if (rm.role === 'airlock') hullDoor(rm, 1, rm.side, `${rm.name} outer door`);
    const firstHold = blockRooms.find((b) => b.role === 'cargo');
    if (firstHold) hullDoor(firstHold, Math.min(3, firstHold.h), airlockSide, 'Cargo doors');
    for (const b of blockRooms) if (b.role === 'bay') hullDoor(b, Math.min(4, b.h), airlockSide === 'L' ? 'R' : 'L', 'Bay doors');
    buildWalls(L, grid, doorSet);
    L.walls.push(...doors);

    // ---- furniture ----
    if (n > 1) L.objects.push({ type: 'stairs', x: cx, y: sideTop, w: cw, h: 2, rot: d === 0 ? 180 : 0, room: corridor?.id, label: d === 0 ? 'Down' : d === n - 1 ? 'Up' : 'Up / down' });
    furnishDeck(L, { r, s, cw, ox, W, doors, spec, stairs: n > 1 ? { x: cx, y: sideTop } : null });
    for (const rm of L.rooms) delete rm.idx;
    return L;
  });

  // how much fuel the drawn tanks hold (two squares a ton), against what the ship carries
  let tankSquares = 0;
  for (const L of decks) for (const row of L.grid) for (const v of row) if (v >= 0 && L.rooms[v].role === 'fuel') tankSquares++;
  return {
    spec, hull: shape, seed, name: spec.name, width: W, decks,
    parts: parts.map(({ name, role, tons, deck: dk }) => ({ name, role, tons, deck: dk })),
    fuelShown: Math.round(tankSquares / SQUARES_PER_TON),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Furniture: each room gets the things its job needs, placed against the right walls and clear of the doors.
// ---------------------------------------------------------------------------------------------------------------
function furnishDeck(L, { r, s, cw, ox, W, doors, stairs }) {
  const { grid } = L;
  // squares just inside a door stay clear, and so does the walk straight through a hold
  const clear = new Set();
  for (const d of doors) {
    const vertical = d.a[0] === d.b[0];
    const len = vertical ? d.b[1] - d.a[1] : d.b[0] - d.a[0];
    for (let k = 0; k < len; k++) {
      if (vertical) { clear.add(`${d.a[0]},${d.a[1] + k}`); clear.add(`${d.a[0] - 1},${d.a[1] + k}`); } else { clear.add(`${d.a[0] + k},${d.a[1]}`); clear.add(`${d.a[0] + k},${d.a[1] - 1}`); }
    }
  }
  if (stairs) for (let j = 0; j < 2; j++) for (let i = 0; i < cw; i++) clear.add(`${stairs.x + i},${stairs.y + j}`);
  const taken = new Set();
  L.rooms.forEach((rm, idx) => {
    const free = (x, y) => grid[y]?.[x] === idx && !clear.has(`${x},${y}`) && !taken.has(`${x},${y}`);
    const fits = (x, y, w, h) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!free(x + i, y + j)) return false; return true; };
    const hullX = rm.side === 'R' ? rm.x + rm.w - 1 : rm.x; // the outer wall of a side room
    const corrX = rm.side === 'R' ? rm.x : rm.x + rm.w - 1;
    const midX = rm.x + rm.w / 2;
    // candidates sorted by how well they suit `pref`: 'hull' / 'corr' (side rooms), 'mid', 'left', 'right', 'bottom', 'top'
    const place = (type, w, h, pref = 'mid', extra = {}) => {
      const cand = [];
      for (let y = rm.y; y <= rm.y + rm.h - h; y++) for (let x = rm.x; x <= rm.x + rm.w - w; x++) {
        let score;
        if (pref === 'hull') score = Math.abs(x + (rm.side === 'R' ? w - 1 : 0) - hullX) * 10 + (y - rm.y);
        else if (pref === 'corr') score = Math.abs(x + (rm.side === 'R' ? 0 : w - 1) - corrX) * 10 + (rm.y + rm.h - y);
        else if (pref === 'left') score = (x - rm.x) * 10 + Math.abs(y + h / 2 - (rm.y + rm.h / 2));
        else if (pref === 'right') score = (rm.x + rm.w - x - w) * 10 + Math.abs(y + h / 2 - (rm.y + rm.h / 2));
        else if (pref === 'bottom') score = (rm.y + rm.h - y - h) * 10 + Math.abs(x + w / 2 - midX);
        else if (pref === 'top') score = (y - rm.y) * 10 + Math.abs(x + w / 2 - midX);
        else score = Math.abs(x + w / 2 - midX) + Math.abs(y + h / 2 - (rm.y + rm.h / 2));
        cand.push([score + r() * 0.5, x, y]);
      }
      cand.sort((a, b) => a[0] - b[0]);
      for (const [, x, y] of cand) {
        if (!fits(x, y, w, h)) continue;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) taken.add(`${x + i},${y + j}`);
        const rot = extra.rot ?? (rm.side === 'L' ? 270 : rm.side === 'R' ? 90 : 0); // things face into the room
        L.objects.push({ type, x, y, w, h, rot, room: rm.id, ...extra });
        return true;
      }
      return false;
    };
    const many = (type, n, w, h, pref, extra) => { let k = 0; while (k < n && place(type, w, h, pref, extra)) k++; return k; };
    switch (rm.role) {
      case 'bridge': {
        // consoles round the front, seats behind them, the plot table in the middle
        const rows = [];
        for (let y = rm.y; y < rm.y + rm.h; y++) { const xs = []; for (let x = ox; x < ox + W; x++) if (grid[y][x] === idx) xs.push(x); if (xs.length) rows.push([y, xs]); }
        const [fy, fxs] = rows[0];
        for (const x of fxs) if (free(x, fy)) { taken.add(`${x},${fy}`); L.objects.push({ type: 'console', x, y: fy, w: 1, h: 1, rot: 0, room: rm.id }); }
        if (rows[1]) {
          const [sy, sxs] = rows[1];
          const seats = sxs.filter((x, i) => i % 2 === (sxs.length % 4 === 0 ? 1 : 0) && x !== sxs[0] && x !== sxs[sxs.length - 1]);
          for (const x of seats) if (free(x, sy)) { taken.add(`${x},${sy}`); L.objects.push({ type: 'seat', x, y: sy, w: 1, h: 1, rot: 0, room: rm.id }); }
          for (const x of [sxs[0], sxs[sxs.length - 1]]) if (free(x, sy) && sxs.length > 2) { taken.add(`${x},${sy}`); L.objects.push({ type: 'console', x, y: sy, w: 1, h: 1, rot: x === sxs[0] ? 270 : 90, room: rm.id }); }
        }
        if (rm.h >= 4 && !place('holotable', 2, 2, 'bottom', { rot: 0 })) place('holotable', 1, 1, 'bottom', { rot: 0 });
        place('captain', 1, 1, 'mid', { rot: 0 });
        place('locker', 1, 1, 'left', { rot: 90 });
        break;
      }
      case 'stateroom':
        place('bed', 1, 2, 'hull'); place('fresher', 1, 1, 'corr'); place('desk', 1, 1, 'hull'); place('locker', 1, 1, 'corr');
        break;
      case 'lounge':
        if (!place('table', 2, 2, 'mid')) place('table', 1, 1, 'mid');
        place('sofa', 1, 2, 'hull'); place('screen', 1, 1, 'hull'); place('plant', 1, 1, 'corr');
        if (rm.h >= 6) { place('sofa', 1, 2, 'hull'); place('table', 2, 2, 'mid'); }
        break;
      case 'galley':
        place('counter', 1, Math.min(3, rm.h), 'hull'); place('autochef', 1, 1, 'hull'); if (!place('table', 2, 1, 'mid', { rot: 0 })) place('table', 1, 1, 'mid');
        break;
      case 'medical':
        many('medbed', Math.max(1, Math.floor(rm.h / 2)), 1, 2, 'hull'); place('cabinet', 1, 1, 'corr'); place('scanner', 1, 1, 'mid');
        break;
      case 'armoury':
        many('rack', rm.h * 2, 1, 1, 'hull');
        break;
      case 'brig':
        place('cot', 1, 2, 'hull'); place('fresher', 1, 1, 'hull');
        break;
      case 'workshop':
        place('bench', 1, 2, 'hull'); place('tools', 1, 1, 'corr');
        break;
      case 'training':
        place('mat', 2, 2, 'mid'); many('rack', 2, 1, 1, 'hull');
        break;
      case 'lowberth': {
        // pods along every wall but the aisle by the door
        const n = rm.count || 1;
        let k = 0;
        for (let y = rm.y; y < rm.y + rm.h && k < n; y++) for (let x = rm.x; x < rm.x + rm.w && k < n; x++) {
          if (x === corrX || !free(x, y)) continue;
          taken.add(`${x},${y}`); L.objects.push({ type: 'pod', x, y, w: 1, h: 1, rot: rm.side === 'R' ? 90 : 270, room: rm.id }); k++;
        }
        break;
      }
      case 'airlock':
        many('suit', 2, 1, 1, 'corr'); place('locker', 1, 1, 'corr');
        break;
      case 'turret':
        place('turret', 2, 2, 'hull') || place('turret', 1, 1, 'hull'); place('ladder', 1, 1, 'corr');
        break;
      case 'barbette':
        place('barbette', 2, 2, 'hull') || place('barbette', 1, 1, 'hull'); many('ammo', 2, 1, 1, 'corr');
        break;
      case 'store':
      case 'cargo': {
        // keep the walk down the middle clear, crates either side
        for (let y = rm.y; y < rm.y + rm.h; y++) for (let i = 0; i < cw; i++) clear.add(`${ox + s + i},${y}`);
        const room = rm.w * rm.h * (rm.role === 'store' ? 0.5 : 1);
        many('crate', Math.round(room * 0.07), 2, 2, r.chance(0.5) ? 'left' : 'right', { rot: 0 });
        many('crate', Math.round(room * 0.08), 2, 1, 'mid', { rot: 0 });
        many('crate', Math.round(room * 0.08), 1, 1, 'mid', { rot: 0 });
        if (rm.role === 'cargo') place('loader', 1, 1, 'top', { rot: 0 });
        break;
      }
      case 'bay': {
        const cw2 = Math.max(2, Math.min(s, Math.round(Math.sqrt(rm.w * rm.h * 0.45 / 2))));
        const ch = Math.max(2, Math.min(rm.h - 1, cw2 * 2));
        place('craft', cw2, ch, 'left', { rot: 0, label: rm.name.replace(/ bay$/i, '') }) || place('craft', 2, 2, 'left', { rot: 0 });
        place('fuelhose', 1, 1, 'right', { rot: 0 }); place('tools', 1, 1, 'right', { rot: 0 });
        break;
      }
      case 'weaponbay':
        place('baygun', Math.min(4, rm.w - 4), Math.min(4, rm.h), 'left', { rot: 0 }); many('ammo', 4, 1, 1, 'right', { rot: 0 });
        break;
      case 'engineering': {
        for (let y = rm.y; y < rm.y + 2 && y < rm.y + rm.h; y++) for (let i = 0; i < cw; i++) clear.add(`${ox + s + i},${y}`);
        const dt = rm.drives || { jump: 0, mdrive: 1, plant: 1 };
        // thrusters across the stern, the jump drive on one side, the plant on the other
        if (dt.mdrive) {
          const sternY = rm.y + rm.h - 1;
          for (let x = rm.x; x < rm.x + rm.w; x++) if (free(x, sternY) && (x - rm.x) % 2 === 1) { taken.add(`${x},${sternY}`); L.objects.push({ type: 'thruster', x, y: sternY, w: 1, h: 1, rot: 180, room: rm.id }); }
        }
        const room = rm.w * Math.max(1, rm.h - (dt.mdrive ? 1 : 0));
        const alone = (dt.jump ? 1 : 0) + (dt.plant ? 1 : 0) === 1; // a room for one machine gives it most of the floor
        if (dt.jump) {
          const want = alone ? room * 0.55 : Math.min(room * 0.3, dt.jump * 2 * 0.5);
          const jw = Math.max(2, Math.min(alone ? rm.w - cw - 2 : s, Math.round(Math.sqrt(want))));
          const jh = Math.max(2, Math.min(rm.h - (dt.mdrive ? 2 : 1), Math.ceil(want / jw)));
          if (alone) { place('jdrive', s - 1, jh, 'left', { rot: 0 }); place('jdrive', s - 1, jh, 'right', { rot: 0 }); } else place('jdrive', jw, jh, 'left', { rot: 0 }) || place('jdrive', 2, 2, 'left', { rot: 0 });
        }
        if (dt.plant) {
          const p = Math.max(2, Math.min(alone ? s - 1 : s - 1, Math.round(Math.sqrt(alone ? room * 0.25 : dt.plant))));
          place('reactor', p, p, 'right', { rot: 0 }) || place('reactor', 2, 2, 'right', { rot: 0 });
          if (alone && rm.h >= p * 2 + 2) place('reactor', p, p, 'left', { rot: 0 });
        }
        place('console', 1, 1, 'top', { rot: 0 }); place('fuelproc', 1, 1, 'right', { rot: 0 }); place('tools', 1, 1, 'left', { rot: 0 });
        if (!dt.jump && !dt.plant) many('crate', 2, 1, 1, 'left', { rot: 0 });
        break;
      }
      case 'sensors':
        place('sensor', 1, 1, 'mid', { rot: 0 });
        break;
      default:
    }
  });
}

/** The GM's note for a plan: what's aboard, where, and how the deck plan's numbers compare with the ship's. */
export function deckPlanNotes(plan) {
  const { spec } = plan;
  const folder = `Ships/${spec.name.replace(/\//g, '-')}`;
  const deckNames = plan.decks.map((L) => L.deckName);
  const dt = driveTons(spec);
  const rows = plan.parts.map((p) => `| ${p.name} | ${Number.isInteger(p.tons) ? p.tons : p.tons.toFixed(1)} | ${deckNames[p.deck]} |`);
  const body = `**${spec.kind}**, ${spec.tons} tons · jump-${spec.jump} · thrust ${spec.thrust} · ${HULLS[plan.hull].label.toLowerCase()} hull. Seed ${plan.seed}.\n\n`
    + `${plan.decks.length} deck${plan.decks.length === 1 ? '' : 's'}, nose up the map. One square is ${SQUARE_M} m; a ton of ship is about ${SQUARES_PER_TON} squares of deck.\n\n`
    + '| Space | Tons | Deck |\n|---|---|---|\n' + rows.join('\n')
    + `\n\n**Engineering:** jump drive ${dt.jump || '–'} t, manoeuvre drive ${dt.mdrive} t, power plant ${dt.plant} t.`
    + `\n\n**Fuel:** the ship carries ${spec.fuel} tons; the tanks drawn on the plan hold about ${plan.fuelShown}. ${plan.fuelShown < spec.fuel ? 'The rest is in tanks between the decks and the hull.' : 'Not all of them need to be full.'}`
    + '\n\nOuter airlock doors, cargo doors and bay doors start **locked**: you open them. Fuel tanks and the sensor nose have no doors.'
    + (plan.decks.length > 1 ? '\n\nThe stairs are in the same place on every deck, at the front of the corridor.' : '');
  return [{ title: `${spec.name} deck plans`, folder, body }];
}
