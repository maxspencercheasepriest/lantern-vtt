// Traveller space stations and pirate bases: seeded plans of every level, the same kind of layout as the starship
// deck plans (shared/deckplan.js), so the browser draws them with deckplan-draw.js and scene:build takes each level
// as it is (walls, sliding doors, locked outer doors, secret doors).
//
// Stations (highport, orbital station, naval base, scout base) are an octagon round a central core: a ring corridor
// round the core, rooms on all four sides, a pair of rooms in each cut-off corner (the corner room is reached through
// the one in front of it), and on the docking level arms out to airlocks with ships tied up, or to small-craft bays.
// Every level is the same size and the lift is in the same place on each.
//
// Pirate bases are dug into an asteroid: caverns of every shape joined by rough tunnels with pressure hatches, a hangar
// whose doors pass for bare rock, a loot vault, and a captain's bolt hole behind a secret door.
//
// Scale as the deck plans: one square is 1.5 m. Our own layout rules, names and words; no published plans are copied.
//
// Plan:  { type, size, seed, name, kind, levels: [Level], rooms, crew?, ships?, loot? }
// Level: { kind: 'station' | 'asteroid', seed, deck, deckName, cols, rows, title, compass, grid, ship: {x,y,w,h},
//          rooms: [{ id, name, role, x, y, w, h }], walls: [{ a, b, kind, locked, secret, name }], objects, devices: [],
//          docked?: [{ x, y, dir, len, name }], rock?: ['0101…'] }
import { rng, buildWalls } from './mapgen.js';
import { worldName } from './subsector.js';

export const SQUARE_M = 1.5;

/** Sizes: the core's width, the depth of the rooms round the ring, and (asteroids) the rock's radii. */
export const SIZES = {
  small: { label: 'Small', C: 6, D: 5, rx: 17, ry: 13 },
  standard: { label: 'Standard', C: 8, D: 6, rx: 22, ry: 17 },
  large: { label: 'Large', C: 10, D: 7, rx: 27, ry: 21 },
};

// [name, role] pairs. A level: the core, four corner suites [front room, room behind], then rooms for the sides.
const DOCKING = (extra = []) => ({
  name: 'Docking level', core: ['Transit hub', 'hub'],
  suites: [[['Customs', 'customs'], ['Bonded store', 'store']], [['Freight office', 'office'], ['Warehouse', 'cargo']],
    [['Ship chandler', 'shop'], ['Spares store', 'store']], [['Fuel control', 'office'], ['Fuel tanks', 'fuel']]],
  rooms: [...extra, ['Passenger lounge', 'lounge'], ['Security post', 'security'], ['Baggage', 'store'], ['Suit room', 'suits'],
    ['Maintenance', 'workshop'], ['Medical post', 'medical'], ['Crew rest', 'lounge'], ['Waiting room', 'lounge']],
});

export const STATION_TYPES = {
  highport: {
    label: 'Highport', blurb: 'An orbital starport above a busy world: docks, a concourse of shops and bars, and the offices that run it.',
    arms: 4, bays: 1,
    levels: [
      DOCKING(),
      { name: 'Concourse', core: ['Concourse', 'plaza'],
        suites: [[['Bar', 'bar'], ['Back room', 'store']], [['Hotel desk', 'lobby'], ['Hotel rooms', 'hotel']],
          [['Clinic', 'medical'], ['Ward', 'medical']], [['Broker', 'office'], ['Strongroom', 'vault']]],
        rooms: [['General store', 'shop'], ['Noodle bar', 'diner'], ['Arms dealer', 'shop'], ['Outfitter', 'shop'], ['Information', 'office'],
          ['Freshers', 'washroom'], ['Gym', 'training'], ['Pawnbroker', 'shop'], ['Tea room', 'diner'], ['Gaming room', 'lounge']] },
      { name: 'Operations', core: ['Station control', 'control'],
        suites: [[['Power control', 'power'], ['Fusion plant', 'power']], [['Life support', 'lifesupport'], ['Hydroponics', 'hydro']],
          [['Security', 'security'], ['Cells', 'brig']], [['Station master', 'office'], ['Records', 'store']]],
        rooms: [['Comms', 'comms'], ['Armoury', 'armoury'], ['Crew quarters', 'quarters'], ['Crew mess', 'diner'], ['Workshop', 'workshop'],
          ['Stores', 'store'], ['Crew quarters 2', 'quarters'], ['Water plant', 'lifesupport']] },
    ],
  },
  orbital: {
    label: 'Orbital station', blurb: 'A small station: somewhere to dock, refuel, sleep and drink, run by a handful of staff.',
    arms: 2, bays: 0,
    levels: [
      DOCKING([['Bar', 'bar'], ['Diner', 'diner']]),
      { name: 'Habitat', core: ['Control room', 'control'],
        suites: [[['Bunkhouse desk', 'lobby'], ['Bunkhouse', 'hotel']], [['Power control', 'power'], ['Fusion plant', 'power']],
          [['Life support', 'lifesupport'], ['Hydroponics', 'hydro']], [['Manager', 'office'], ['Safe room', 'vault']]],
        rooms: [['Staff quarters', 'quarters'], ['Store', 'shop'], ['Clinic', 'medical'], ['Comms', 'comms'], ['Workshop', 'workshop'], ['Freshers', 'washroom'], ['Galley', 'diner']] },
    ],
  },
  naval: {
    label: 'Naval base', blurb: 'A navy station: fighter bays, barracks for the crews and marines, and a command deck.',
    arms: 4, bays: 2,
    levels: [
      { ...DOCKING([['Ready room', 'briefing'], ['Armoury', 'armoury']]), suites: [[['Guard post', 'security'], ['Magazine', 'magazine']], [['Fleet stores', 'office'], ['Warehouse', 'cargo']],
        [['Repair shop', 'workshop'], ['Spares store', 'store']], [['Fuel control', 'office'], ['Fuel tanks', 'fuel']]] },
      { name: 'Barracks', core: ['Mess hall', 'mess'],
        suites: [[['Marines', 'quarters'], ['Marine barracks', 'barracks']], [['Pilots', 'quarters'], ['Pilots\u2019 bunks', 'barracks']],
          [['Sick bay', 'medical'], ['Ward', 'medical']], [['Galley', 'diner'], ['Cold store', 'store']]],
        rooms: [['Gym', 'training'], ['Officers\u2019 quarters', 'quarters'], ['Freshers', 'washroom'], ['Chapel', 'lounge'], ['Firing range', 'range'], ['Laundry', 'workshop'], ['Recreation', 'lounge']] },
      { name: 'Command', core: ['Operations room', 'control'],
        suites: [[['Power control', 'power'], ['Fusion plant', 'power']], [['Life support', 'lifesupport'], ['Hydroponics', 'hydro']],
          [['Provost', 'security'], ['Brig', 'brig']], [['Admiral\u2019s office', 'office'], ['Admiral\u2019s quarters', 'suite']]],
        rooms: [['Briefing room', 'briefing'], ['Intelligence', 'comms'], ['Signals', 'comms'], ['Armoury', 'armoury'], ['Staff officers', 'office'], ['Records', 'store']] },
    ],
  },
  scout: {
    label: 'Scout base', blurb: 'A survey station: a hangar for scout ships, laboratories, map archives and a relay for the mail.',
    arms: 2, bays: 1,
    levels: [
      DOCKING([['Survey office', 'office'], ['Ready room', 'briefing']]),
      { name: 'Survey level', core: ['Mapping room', 'control'],
        suites: [[['Laboratory', 'lab'], ['Specimen store', 'store']], [['Power control', 'power'], ['Fusion plant', 'power']],
          [['Life support', 'lifesupport'], ['Hydroponics', 'hydro']], [['Archive desk', 'office'], ['Data archive', 'archive']]],
        rooms: [['Mail relay', 'comms'], ['Crew quarters', 'quarters'], ['Galley', 'diner'], ['Workshop', 'workshop'], ['Sick bay', 'medical'], ['Freshers', 'washroom'], ['Lounge', 'lounge']] },
    ],
  },
  pirate: {
    label: 'Pirate base', blurb: 'A hollowed-out asteroid: a hidden hangar, rough tunnels, bunks, a grog shop, cells and a vault of loot.',
  },
};

/** Rooms nobody walks into. */
const SEALED = ['fuel'];

// pirate caverns: [name, role, radius x, radius y, fitted (square walls)]
const CAVERNS = [
  ['Mess hall', 'mess', 4.5, 3.5], ['Bunkhouse', 'bunks', 4, 3], ['Captain\u2019s cabin', 'boss', 3, 2.5, true], ['Loot vault', 'vault', 2.5, 2.5, true],
  ['Armoury', 'armoury', 2.5, 2], ['Workshop', 'workshop', 3.5, 3], ['Reactor', 'power', 3, 3, true], ['Cells', 'brig', 3, 2],
  ['Grog shop', 'bar', 3.5, 3], ['Fuel bladders', 'bladders', 3.5, 2.5], ['Sensor nest', 'comms', 2.5, 2], ['Sawbones', 'medical', 2.5, 2, true],
  ['Bunkhouse 2', 'bunks', 3.5, 3], ['Fence\u2019s office', 'office', 2.5, 2, true], ['Fighting pit', 'pit', 3.5, 3.5], ['Cold store', 'store', 3, 2.5],
];
const CAVERN_COUNT = { small: 9, standard: 13, large: 16 };

const SHIP_WORDS = ['Black', 'Red', 'Grinning', 'Hungry', 'Silent', 'Lucky', 'Rusty', 'Bloody', 'Cold', 'Crooked', 'Last', 'Night'];
const SHIP_NOUNS = ['Jackal', 'Gull', 'Knife', 'Debt', 'Widow', 'Wake', 'Hook', 'Lantern', 'Promise', 'Fang', 'Magpie', 'Margin'];
const SHIP_KINDS = ['a converted far trader', 'a stolen patrol corvette', 'a fast, ugly corsair', 'a scout with extra guns', 'a bulk freighter full of hidden turrets'];
const LOOT = ['crates of luxury wine with the labels scraped off', 'a jump drive spares kit worth more than the ship it came from', 'two low berths with sleepers still in them',
  'a strongbox of a dead noble\u2019s jewellery', 'military-grade body armour, still in its wrapping', 'a cargo of medical drugs, a third gone already',
  'an art collection nobody can sell', 'a navy courier\u2019s pouch, unopened', 'a pallet of gold ingots from a mining company', 'a robot that keeps asking for its owner'];
const HIDDEN = ['The hangar doors are faced with rock: from outside they look like any other crater wall.',
  'The base runs cold and dark: power goes to the reactor only when a ship comes in.', 'A transponder on the surface claims this is an abandoned mining claim.',
  'Mines and decoy beacons are scattered through the rocks around it.'];

const people = (r) => { const n = worldName(r).split(' ')[0]; return `${r.pick(['Old', 'One-eyed', 'Captain', 'Mad', 'Quiet', 'Lucky'])} ${n}`; };

const clampSize = (s) => (SIZES[s] ? s : 'standard');

/**
 * Make a station or a pirate base. `type`: a key of STATION_TYPES; `size`: small/standard/large; `name`: shown in the
 * titles. The same type, size and seed always give the same plan.
 */
export function generateStation({ type = 'highport', size = 'standard', seed = 1, name = '' } = {}) {
  const t = STATION_TYPES[type] ? type : 'highport';
  const sz = clampSize(size);
  const nm = String(name || '').trim().slice(0, 40) || (t === 'pirate' ? 'Pirate base' : STATION_TYPES[t].label);
  return t === 'pirate' ? pirateBase({ size: sz, seed, name: nm }) : station({ type: t, size: sz, seed, name: nm });
}

/** Which kind of station a subsector world would have: its base if it has one, else its starport's. */
export function stationFor(world) {
  const w = world || {};
  const bases = w.bases || [];
  const name = String(w.name || '').trim();
  if (bases.includes('N')) return { type: 'naval', size: w.starport === 'A' ? 'large' : 'standard', name: `${name} Naval Base`.trim() };
  if (bases.includes('S')) return { type: 'scout', size: 'standard', name: `${name} Scout Base`.trim() };
  if (w.starport === 'A') return { type: 'highport', size: 'large', name: `${name} Highport`.trim() };
  if (w.starport === 'B') return { type: 'highport', size: 'standard', name: `${name} Highport`.trim() };
  return { type: 'orbital', size: 'small', name: `${name} Station`.trim() };
}

// ---------------------------------------------------------------------------------------------------------------
// Shared helpers: rooms on a grid, doors found from the grid, furniture.
// ---------------------------------------------------------------------------------------------------------------
function newLevel(kind, { seed, deck, deckName, cols, rows, name, compass }) {
  return { kind, seed, deck, deckName, cols, rows, title: `${name}: ${deckName}`, compass, ship: { x: 0, y: 0, w: cols, h: rows },
    grid: Array.from({ length: rows }, () => new Array(cols).fill(-1)), rooms: [], walls: [], objects: [], devices: [] };
}

/** The edges between two rooms (b = -1 for outside), as straight runs: [{ vertical, x, y, len, out }] (`out` = which side b is on). */
function contacts(L, a, b) {
  const g = L.grid, at = (x, y) => g[y]?.[x] ?? -1;
  const runs = [];
  for (let y = 0; y <= L.rows; y++) {
    let run = null;
    for (let x = 0; x <= L.cols; x++) {
      const up = at(x, y - 1), dn = at(x, y);
      const hit = x < L.cols && ((up === a && dn === b) || (up === b && dn === a));
      const out = hit ? (up === b ? 'N' : 'S') : null;
      if (hit && run && run.out === out) run.len++;
      else { if (run) runs.push(run); run = hit ? { vertical: false, x, y, len: 1, out } : null; }
    }
  }
  for (let x = 0; x <= L.cols; x++) {
    let run = null;
    for (let y = 0; y <= L.rows; y++) {
      const lf = at(x - 1, y), rt = at(x, y);
      const hit = y < L.rows && ((lf === a && rt === b) || (lf === b && rt === a));
      const out = hit ? (lf === b ? 'W' : 'E') : null;
      if (hit && run && run.out === out) run.len++;
      else { if (run) runs.push(run); run = hit ? { vertical: true, x, y, len: 1, out } : null; }
    }
  }
  return runs;
}

function doorMaker(L) {
  const doorSet = new Set(), doors = [];
  const put = (run, len, extra = {}) => {
    const n = Math.min(len, run.len);
    const at = Math.floor((run.len - n) / 2);
    const x = run.vertical ? run.x : run.x + at, y = run.vertical ? run.y + at : run.y;
    for (let k = 0; k < n; k++) doorSet.add(run.vertical ? `v${x},${y + k}` : `h${x + k},${y}`);
    doors.push({ a: [x, y], b: run.vertical ? [x, y + n] : [x + n, y], kind: 'door', ...extra });
    return true;
  };
  /** One door between rooms a and b on their longest shared run (or the run `pick` likes best). */
  const between = (a, b, len = 1, extra = {}, pick) => {
    let runs = contacts(L, a, b);
    if (pick) runs = runs.filter(pick);
    if (!runs.length) return false;
    runs.sort((p, q) => q.len - p.len);
    return put(runs[0], len, extra);
  };
  return { doorSet, doors, between, put };
}

/**
 * Furnish one room from a recipe: [[type, w, h, where, count]] where `where` is 'wall' (back to a wall; w × h is the
 * thing facing up), 'mid' (away from the walls) or 'any'. Squares by doors stay clear.
 */
function furnishRoom(L, idx, recipe, r, clear, taken) {
  const rm = L.rooms[idx];
  const g = L.grid;
  const free = (x, y) => g[y]?.[x] === idx && !clear.has(`${x},${y}`) && !taken.has(`${x},${y}`);
  const fits = (x, y, w, h) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!free(x + i, y + j)) return false; return true; };
  const wallOn = (x, y, w, h, side) => { // every square along that side has something not this room behind it
    for (let k = 0; k < (side === 'N' || side === 'S' ? w : h); k++) {
      const [px, py] = side === 'N' ? [x + k, y - 1] : side === 'S' ? [x + k, y + h] : side === 'W' ? [x - 1, y + k] : [x + w, y + k];
      if (g[py]?.[px] === idx) return false;
    }
    return true;
  };
  const near = (x, y, w, h) => { let n = 0; for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) if (g[y + j]?.[x + i] !== idx) n++; return n; };
  const place = (type, w, h, where) => {
    const cand = [];
    for (const rot of where === 'wall' ? [0, 90, 180, 270] : [0]) {
      const fw = rot % 180 ? h : w, fh = rot % 180 ? w : h;
      const side = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[rot];
      for (let y = rm.y; y <= rm.y + rm.h - fh; y++) for (let x = rm.x; x <= rm.x + rm.w - fw; x++) {
        if (!fits(x, y, fw, fh)) continue;
        if (where === 'wall' && !wallOn(x, y, fw, fh, side)) continue;
        const score = where === 'mid' ? near(x, y, fw, fh) : 0;
        if (where === 'mid' && score > 0 && (fw * fh > 1 || rm.w * rm.h > 12)) continue; // keep the middle clear of the walls
        cand.push([score + r() * 2, x, y, fw, fh, rot]);
      }
    }
    if (!cand.length) return false;
    cand.sort((a, b) => a[0] - b[0]);
    const [, x, y, fw, fh, rot] = cand[0];
    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) taken.add(`${x + i},${y + j}`);
    L.objects.push({ type, x, y, w: fw, h: fh, rot, room: rm.id });
    return true;
  };
  for (const [type, w, h, where, count = 1] of recipe) for (let k = 0; k < count; k++) if (!place(type, w, h, where)) break;
}

/** What goes in each kind of room. Counts may grow with the room's floor (`a` = squares). */
function recipeFor(role, a) {
  const by = (n) => Math.max(1, Math.round(a / n));
  switch (role) {
    case 'hub': return [['seats', 2, 1, 'wall', by(14)], ['screen', 1, 1, 'wall', 2], ['plant', 1, 1, 'any', 2], ['kiosk', 1, 1, 'mid', 1]];
    case 'plaza': return [['fountain', 2, 2, 'mid', 1], ['plant', 1, 1, 'mid', 2], ['seats', 2, 1, 'wall', by(16)], ['stall', 1, 1, 'mid', by(20)]];
    case 'control': return [['console', 1, 1, 'wall', by(4)], ['holotable', 2, 2, 'mid', 1], ['seat', 1, 1, 'mid', 2]];
    case 'customs': return [['desk', 1, 1, 'wall', 2], ['arch', 1, 1, 'mid', 1], ['locker', 1, 1, 'wall', 2], ['seats', 2, 1, 'wall', 1]];
    case 'office': return [['desk', 1, 1, 'wall', 1], ['seat', 1, 1, 'mid', 1], ['locker', 1, 1, 'wall', 1], ['plant', 1, 1, 'any', 1], ['shelf', 1, 1, 'wall', 1]];
    case 'shop': return [['shelf', 1, 1, 'wall', by(3)], ['counter', 2, 1, 'wall', 1], ['crate', 1, 1, 'any', 1]];
    case 'bar': return [['counter', 3, 1, 'wall', 1], ['stool', 1, 1, 'any', 3], ['table', 1, 1, 'mid', by(10)], ['screen', 1, 1, 'wall', 1], ['still', 1, 1, 'wall', 1]];
    case 'diner': return [['counter', 2, 1, 'wall', 1], ['autochef', 1, 1, 'wall', 1], ['table', 1, 1, 'mid', by(9)]];
    case 'lounge': case 'briefing': return role === 'briefing'
      ? [['screen', 2, 1, 'wall', 1], ['seats', 2, 1, 'mid', by(8)], ['seat', 1, 1, 'any', 1]]
      : [['sofa', 2, 1, 'wall', by(14)], ['table', 1, 1, 'mid', by(14)], ['screen', 1, 1, 'wall', 1], ['plant', 1, 1, 'any', 1]];
    case 'lobby': return [['counter', 2, 1, 'wall', 1], ['sofa', 2, 1, 'wall', 1], ['plant', 1, 1, 'any', 2]];
    case 'hotel': case 'barracks': return [['bunk', 1, 2, 'wall', by(4)], ['locker', 1, 1, 'wall', by(10)]];
    case 'quarters': case 'suite': return [['bed', 2, 1, 'wall', role === 'suite' ? 1 : by(8)], ['desk', 1, 1, 'wall', 1], ['locker', 1, 1, 'wall', by(10)], ['fresher', 1, 1, 'wall', 1], ...(role === 'suite' ? [['sofa', 2, 1, 'wall', 1], ['plant', 1, 1, 'any', 1]] : [])];
    case 'medical': return [['medbed', 1, 2, 'wall', by(8)], ['cabinet', 1, 1, 'wall', 1], ['scanner', 1, 1, 'mid', 1]];
    case 'security': return [['desk', 1, 1, 'wall', 1], ['screen', 1, 1, 'wall', 2], ['rack', 1, 1, 'wall', 2], ['locker', 1, 1, 'wall', 1]];
    case 'brig': return [['cot', 1, 2, 'wall', by(6)], ['fresher', 1, 1, 'wall', 1]];
    case 'power': return [['reactor', 2, 2, 'mid', a >= 20 ? 1 : 0], ['console', 1, 1, 'wall', 2], ['tools', 1, 1, 'wall', 1], ['lsunit', 1, 1, 'wall', 1]];
    case 'lifesupport': return [['lsunit', 1, 1, 'wall', by(4)], ['console', 1, 1, 'wall', 1]];
    case 'hydro': return [['hydro', 2, 1, 'mid', by(6)], ['plant', 1, 1, 'wall', 2]];
    case 'workshop': return [['bench', 1, 2, 'wall', 2], ['tools', 1, 1, 'wall', 1], ['crate', 1, 1, 'any', 1]];
    case 'store': case 'cargo': case 'magazine': return [[role === 'magazine' ? 'ammo' : 'crate', 2, 2, 'any', by(10)], [role === 'magazine' ? 'ammo' : 'crate', 1, 1, 'any', by(8)], ...(role === 'cargo' ? [['loader', 1, 1, 'any', 1]] : [])];
    case 'armoury': return [['rack', 1, 1, 'wall', by(2)]];
    case 'comms': return [['console', 1, 1, 'wall', by(5)], ['screen', 1, 1, 'wall', 1], ['seat', 1, 1, 'mid', 1]];
    case 'training': return [['mat', 2, 2, 'mid', 1], ['rack', 1, 1, 'wall', 2]];
    case 'range': return [['target', 1, 1, 'wall', 3], ['rack', 1, 1, 'wall', 1]];
    case 'washroom': return [['fresher', 1, 1, 'wall', by(3)]];
    case 'lab': return [['bench', 1, 2, 'wall', 2], ['cabinet', 1, 1, 'wall', 2], ['scanner', 1, 1, 'mid', 1], ['console', 1, 1, 'wall', 1]];
    case 'archive': return [['shelf', 1, 1, 'wall', by(2)], ['console', 1, 1, 'mid', 1]];
    case 'vault': return [['safe', 1, 1, 'wall', 2], ['loot', 1, 1, 'any', by(5)], ['crate', 1, 1, 'any', 2]];
    case 'suits': case 'airlock': return [['suit', 1, 1, 'wall', role === 'suits' ? by(3) : 2], ['locker', 1, 1, 'wall', 1]];
    case 'mess': return [['table', 2, 1, 'mid', by(10)], ['counter', 2, 1, 'wall', 1], ['autochef', 1, 1, 'wall', 1], ['stool', 1, 1, 'any', 2]];
    // pirates
    case 'bunks': return [['bunk', 1, 2, 'wall', by(5)], ['crate', 1, 1, 'any', 2], ['loot', 1, 1, 'any', 1]];
    case 'boss': return [['bed', 2, 1, 'wall', 1], ['desk', 1, 1, 'wall', 1], ['safe', 1, 1, 'wall', 1], ['loot', 1, 1, 'any', 2], ['sofa', 2, 1, 'wall', 1]];
    case 'bladders': return [['bladder', 2, 2, 'any', by(7)]];
    case 'pit': return [['mat', 2, 2, 'mid', 1], ['stool', 1, 1, 'wall', 3], ['loot', 1, 1, 'any', 1]];
    case 'bolthole': return [['pod', 1, 1, 'wall', 1], ['locker', 1, 1, 'wall', 1]];
    default: return [];
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Stations
// ---------------------------------------------------------------------------------------------------------------
function station({ type, size, seed, name }) {
  const T = STATION_TYPES[type];
  const { C, D } = SIZES[size];
  const r = rng((seed ^ 0x57a7) >>> 0);
  const L0 = C + 4; // the ring's outer side: the core and the corridor round it
  const S = L0 + 2 * D; // the octagon's width
  const A = 2, BAY = { w: C, d: C - 1 }; // arm length outside the hull; a small-craft bay
  const reach = A + Math.max(3 + 8, BAY.d) + 1; // how far the docking level sticks out (ships included)
  const pad = reach + 1;
  const cols = S + 2 * pad, rows = S + 2 * pad;
  const Rx0 = pad + D, Ry0 = pad + D, Rx1 = Rx0 + L0, Ry1 = Ry0 + L0;
  const chamfer = Math.max(2, Math.floor(D * 0.7));
  // u runs clockwise along side k, v outwards from the ring
  const rect = (k, u0, u1, v0, v1) => (k === 0 ? { x: Rx0 + u0, y: Ry0 - v1, w: u1 - u0, h: v1 - v0 }
    : k === 1 ? { x: Rx1 + v0, y: Ry0 + u0, w: v1 - v0, h: u1 - u0 }
      : k === 2 ? { x: Rx1 - u1, y: Ry1 + v0, w: u1 - u0, h: v1 - v0 }
        : { x: Rx0 - v1, y: Ry1 - u1, w: v1 - v0, h: u1 - u0 });
  const OUT = ['N', 'E', 'S', 'W'];
  const inOctagon = (x, y) => {
    if (x < pad || y < pad || x >= pad + S || y >= pad + S) return false;
    const i = Math.min(x - pad, pad + S - 1 - x), j = Math.min(y - pad, pad + S - 1 - y);
    return i + j >= chamfer;
  };
  // which sides have arms, and which arms end in a bay rather than an airlock
  const armSides = T.arms >= 4 ? [0, 1, 2, 3] : r.chance(0.5) ? [0, 2] : [1, 3];
  const baySides = [...armSides].sort(() => r() - 0.5).slice(0, T.bays);
  const n = T.levels.length;
  const levelNames = T.levels.map((lv) => lv.name);
  const crewNames = [];
  const levels = T.levels.map((lv, d) => {
    const L = newLevel('station', { seed, deck: d, deckName: lv.name, cols, rows, name, compass: 'north ↑' });
    L.ship = { x: pad, y: pad, w: S, h: S };
    L.docked = [];
    const { grid } = L;
    const room = (nm, role, R, inside = inOctagon, extra = {}) => {
      const id = L.rooms.length;
      let cells = 0;
      for (let y = R.y; y < R.y + R.h; y++) for (let x = R.x; x < R.x + R.w; x++) if (grid[y]?.[x] === -1 && inside(x, y)) { grid[y][x] = id; cells++; }
      if (!cells) return -1;
      L.rooms.push({ id: `r${id}`, name: nm, role, ...R, ...extra });
      return id;
    };
    const anywhere = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows;
    const core = room(lv.core[0], lv.core[1], { x: Rx0 + 2, y: Ry0 + 2, w: C, h: C });
    const ring = room('Ring corridor', 'corridor', { x: Rx0, y: Ry0, w: L0, h: L0 });
    const docking = d === 0;
    const arms = [];
    if (docking) {
      for (const k of armSides) {
        const letter = 'ABCD'[arms.length];
        const mid = L0 / 2;
        const arm = room(`Docking arm ${letter}`, 'corridor', rect(k, mid - 1, mid + 1, 0, D + A), anywhere);
        const bay = baySides.includes(k);
        const end = bay
          ? room(`Bay ${letter}`, 'bay', rect(k, mid - BAY.w / 2, mid + BAY.w / 2, D + A, D + A + BAY.d), anywhere)
          : room(`Airlock ${letter}`, 'airlock', rect(k, mid - 2, mid + 2, D + A, D + A + 3), anywhere);
        arms.push({ k, arm, end, bay, letter });
      }
    }
    // the corners: a room behind each front room
    const suiteRooms = [];
    lv.suites.forEach(([, back], k) => {
      const c = room(back[0], back[1], rect(k, -D, 0, 0, D));
      suiteRooms.push(c);
    });
    // the sides: split each into rooms 3 to 6 wide, around an arm if there is one
    const list = [...lv.rooms];
    const sideRooms = [];
    const fronts = [];
    for (let k = 0; k < 4; k++) {
      const hasArm = docking && armSides.includes(k);
      const segs = hasArm ? [[0, L0 / 2 - 1], [L0 / 2 + 1, L0]] : [[0, L0]];
      segs.forEach(([u0, u1], si) => {
        let u = u0;
        let first = si === 0;
        while (u < u1) {
          const left = u1 - u;
          let w = left <= 6 ? left : Math.min(left - 3, r.int(3, 6));
          if (w < 3 && sideRooms.length) w = left;
          const [nm, role] = first ? lv.suites[k][0] : list.length ? list.shift() : r.pick([['Stores', 'store'], ['Office', 'office'], ['Crew quarters', 'quarters']]);
          const id = room(nm, role, rect(k, u, u + w, 0, D));
          if (id >= 0) { sideRooms.push(id); if (first) fronts[k] = id; }
          first = false;
          u += w;
        }
      });
    }

    // ---- doors ----
    const dm = doorMaker(L);
    // four doors into the core, one a side
    for (const side of OUT) {
      const runs = contacts(L, core, ring).filter((run) => run.out === side);
      if (runs.length) dm.put(runs[0], 2);
    }
    for (const id of sideRooms) if (!SEALED.includes(L.rooms[id].role)) dm.between(id, ring, ['hub', 'plaza', 'bar', 'shop', 'diner', 'lounge', 'cargo'].includes(L.rooms[id].role) ? 2 : 1);
    suiteRooms.forEach((c, k) => { if (c >= 0 && fronts[k] >= 0 && !SEALED.includes(L.rooms[c].role)) dm.between(c, fronts[k], L.rooms[c].role === 'cargo' ? 2 : 1); });
    for (const a of arms) {
      dm.between(a.arm, ring, 2);
      dm.between(a.end, a.arm, 2);
      const out = OUT[a.k];
      dm.between(a.end, -1, a.bay ? 4 : 2, { locked: true, name: a.bay ? `Bay ${a.letter} doors` : `Airlock ${a.letter} outer door` }, (run) => run.out === out);
      const er = L.rooms[a.end];
      if (!a.bay) { // a ship tied up outside the airlock
        const cx = er.x + er.w / 2, cy = er.y + er.h / 2;
        const off = er[a.k % 2 ? 'w' : 'h'] / 2;
        const len = 7 + r.int(0, 1);
        const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][a.k];
        L.docked.push({ x: cx + dx * (off + len / 2 + 0.6), y: cy + dy * (off + len / 2 + 0.6), dir: a.k * 90, len, name: shipName(r) });
      }
    }
    // the warehouse's own cargo door, if it reaches the hull
    const wh = L.rooms.findIndex((rm) => rm.role === 'cargo');
    if (wh >= 0) dm.between(wh, -1, 2, { locked: true, name: 'Cargo door' });
    buildWalls(L, grid, dm.doorSet);
    L.walls.push(...dm.doors);

    // ---- fittings ----
    const clear = clearAround(dm.doors);
    const taken = new Set();
    // the lift in the middle of the core, the same on every level
    const lx = Rx0 + 2 + C / 2 - 1, ly = Ry0 + 2 + C / 2 - 1;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) taken.add(`${lx + i},${ly + j}`);
    if (n > 1) L.objects.push({ type: 'lift', x: lx, y: ly, w: 2, h: 2, rot: 0, room: L.rooms[core].id, label: d === 0 ? 'Lift ↓' : d === n - 1 ? 'Lift ↑' : 'Lift ↕' });
    else L.objects.push({ type: 'lift', x: lx, y: ly, w: 2, h: 2, rot: 0, room: L.rooms[core].id, label: 'Lift' });
    // walk lanes stay clear: the ring and the arms
    L.rooms.forEach((rm, idx) => {
      if (rm.role === 'corridor') return;
      if (rm.role === 'bay') {
        furnishRoom(L, idx, [['craft', Math.min(4, rm.w - 2), Math.min(6, rm.h - 1), 'mid', 1], ['fuelhose', 1, 1, 'wall', 1], ['tools', 1, 1, 'wall', 1], ['crate', 1, 1, 'wall', 2]], r, clear, taken);
        const craft = L.objects.find((o) => o.type === 'craft' && o.room === rm.id);
        if (craft) craft.label = r.pick(['Shuttle', 'Pinnace', 'Cutter', 'Fighter', 'Launch']);
        return;
      }
      furnishRoom(L, idx, recipeFor(rm.role, cellCount(L, idx)), r, clear, taken);
    });
    for (const rm of L.rooms) if (rm.role === 'quarters' || rm.role === 'office' || rm.role === 'suite') crewNames.push(rm.name);
    return L;
  });
  const rooms = levels.flatMap((L) => L.rooms.filter((rm) => rm.role !== 'corridor').map((rm) => ({ name: rm.name, role: rm.role, level: L.deckName })));
  return { type, size, seed, name, kind: T.label, levels, levelNames, rooms, ships: levels[0].docked.map((s) => s.name) };
}

const shipName = (r) => `${r.pick(SHIP_WORDS)} ${r.pick(SHIP_NOUNS)}`;
function cellCount(L, idx) { let n = 0; for (const row of L.grid) for (const v of row) if (v === idx) n++; return n; }
function clearAround(doors) {
  const clear = new Set();
  for (const d of doors) {
    const v = d.a[0] === d.b[0];
    const len = v ? d.b[1] - d.a[1] : d.b[0] - d.a[0];
    for (let k = 0; k < len; k++) {
      if (v) { clear.add(`${d.a[0]},${d.a[1] + k}`); clear.add(`${d.a[0] - 1},${d.a[1] + k}`); } else { clear.add(`${d.a[0] + k},${d.a[1]}`); clear.add(`${d.a[0] + k},${d.a[1] - 1}`); }
    }
  }
  return clear;
}

// ---------------------------------------------------------------------------------------------------------------
// Pirate bases
// ---------------------------------------------------------------------------------------------------------------
function pirateBase({ size, seed, name }) {
  const r = rng((seed ^ 0x9a7e) >>> 0);
  const { rx, ry } = SIZES[size];
  const margin = 4;
  const cols = 2 * rx + 2 * margin + 4, rows = 2 * ry + 2 * margin + 4;
  const cx = cols / 2, cy = rows / 2;
  const L = newLevel('asteroid', { seed, deck: 0, deckName: 'Inside the rock', cols, rows, name, compass: 'north ↑' });
  L.ship = { x: margin, y: margin, w: cols - 2 * margin, h: rows - 2 * margin };
  const { grid } = L;
  // the rock: an ellipse with a lumpy edge (a few waves of different sizes)
  const waves = Array.from({ length: 5 }, (_, i) => ({ f: i + 2, p: r() * Math.PI * 2, a: 0.09 / (1 + i * 0.4) }));
  const edgeAt = (ang) => 1 + waves.reduce((s, w) => s + w.a * Math.sin(w.f * ang + w.p), 0);
  const rockD = (x, y) => { const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry; return Math.hypot(dx, dy) / edgeAt(Math.atan2(dy, dx)); };
  const inRock = (x, y, shrink = 0) => rockD(x, y) < 1 - shrink;
  const noise = (x, y) => { let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  const blobs = [];
  const room = (nm, role, cells, extra = {}) => {
    const id = L.rooms.length;
    const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
    for (const [x, y] of cells) grid[y][x] = id;
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    L.rooms.push({ id: `r${id}`, name: nm, role, x: x0, y: y0, w: Math.max(...xs) - x0 + 1, h: Math.max(...ys) - y0 + 1, ...extra });
    return id;
  };
  const blobCells = (bx, by, brx, bry, fitted) => {
    const out = [];
    for (let y = Math.floor(by - bry - 1); y <= by + bry + 1; y++) for (let x = Math.floor(bx - brx - 1); x <= bx + brx + 1; x++) {
      const dx = (x + 0.5 - bx) / brx, dy = (y + 0.5 - by) / bry;
      const ok = fitted ? Math.abs(dx) < 1 && Math.abs(dy) < 1 : dx * dx + dy * dy < 1 + (noise(x, y) - 0.5) * 0.7;
      if (ok) out.push([x, y]);
    }
    return out;
  };
  const freeFor = (cells, gap, edge) => cells.every(([x, y]) => {
    if (!inRock(x, y, edge)) return false;
    for (let j = -gap; j <= gap; j++) for (let i = -gap; i <= gap; i++) if (grid[y + j]?.[x + i] >= 0) return false;
    return true;
  });

  // the hangar first, on the rim, its mouth open to space behind disguised doors
  const ang = r() * Math.PI * 2;
  const hw = size === 'small' ? 5 : size === 'standard' ? 6 : 7, hd = size === 'small' ? 4 : 5;
  const ex = cx + Math.cos(ang) * rx * edgeAt(ang) * 0.62, ey = cy + Math.sin(ang) * ry * edgeAt(ang) * 0.62;
  const hangarCells = blobCells(ex, ey, hw, hd, false).filter(([x, y]) => inRock(x, y, 0.04));
  // the mouth: a channel four squares wide straight out along the nearest axis
  const axis = Math.abs(Math.cos(ang)) * rx > Math.abs(Math.sin(ang)) * ry ? (Math.cos(ang) > 0 ? 'E' : 'W') : (Math.sin(ang) > 0 ? 'S' : 'N');
  const [mdx, mdy] = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }[axis];
  const mouth = [];
  for (let s = 0; s < rx + ry; s++) {
    const px = Math.round(ex + mdx * s), py = Math.round(ey + mdy * s);
    const row = [];
    for (let k = -2; k < 2; k++) row.push(mdx ? [px, py + k] : [px + k, py]);
    if (row.every(([x, y]) => !inRock(x, y))) break;
    mouth.push(...row.filter(([x, y]) => inRock(x, y)));
  }
  const hangarSet = new Map([...hangarCells, ...mouth].map((c) => [`${c[0]},${c[1]}`, c]));
  const hangar = room('Hidden hangar', 'hangar', [...hangarSet.values()]);
  blobs.push({ id: hangar, x: ex, y: ey });

  // the bolt hole: a little room near the rim, away from the hangar, with a shaft out to the surface for its escape pod
  const shaft = (bx, by, dx, dy, width) => {
    const out = [];
    for (let s = 0; s < rx + ry; s++) {
      const px = Math.round(bx + dx * s), py = Math.round(by + dy * s);
      const row = [];
      for (let k = -Math.floor(width / 2); k < Math.ceil(width / 2); k++) row.push(dx ? [px, py + k] : [px + k, py]);
      if (row.every(([x, y]) => !inRock(x, y))) break;
      out.push(...row.filter(([x, y]) => inRock(x, y)));
    }
    return out;
  };
  const axisOf = (a) => (Math.abs(Math.cos(a)) * rx > Math.abs(Math.sin(a)) * ry ? (Math.cos(a) > 0 ? 'E' : 'W') : (Math.sin(a) > 0 ? 'S' : 'N'));
  const STEP = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
  let bolt = -1, boltAxis = 'N';
  for (let tries = 0; tries < 40 && bolt < 0; tries++) {
    const bang = ang + Math.PI + (r() - 0.5) * 2;
    const bx = cx + Math.cos(bang) * rx * edgeAt(bang) * 0.78, by = cy + Math.sin(bang) * ry * edgeAt(bang) * 0.78;
    const ax = axisOf(bang);
    const cells = blobCells(bx, by, 1.6, 1.6, true);
    const out = shaft(bx, by, ...STEP[ax], 2).filter(([x, y]) => !cells.some(([p, q]) => p === x && q === y));
    const all = [...cells, ...out];
    if (cells.length && all.every(([x, y]) => grid[y]?.[x] === -1) && freeFor(cells, 2, 0)) {
      bolt = room('Bolt hole', 'bolthole', all); boltAxis = ax; blobs.push({ id: bolt, x: bx, y: by, bolt: true });
    }
  }

  // the caverns
  const want = CAVERNS.slice(0, CAVERN_COUNT[size]);
  for (const [nm, role, brx, bry, fitted] of want) {
    const s = size === 'small' ? 0.75 : size === 'large' ? 0.95 : 0.85;
    for (let tries = 0; tries < 800; tries++) {
      const bx = cx + (r() * 2 - 1) * rx * 0.85, by = cy + (r() * 2 - 1) * ry * 0.85;
      const turned = r.chance(0.5);
      const cells = blobCells(bx, by, (turned ? bry : brx) * s, (turned ? brx : bry) * s, !!fitted);
      if (cells.length < 6 || !freeFor(cells, tries < 400 ? 2 : 1, 0.1)) continue;
      blobs.push({ id: room(nm, role, cells, fitted ? { fitted: true } : {}), x: bx, y: by });
      break;
    }
  }

  // tunnels: the shortest set of links joining every cavern, plus a couple more so there's more than one way round
  const tunnel = L.rooms.length;
  L.rooms.push({ id: `r${tunnel}`, name: 'Tunnels', role: 'corridor', x: 0, y: 0, w: cols, h: rows });
  const linked = [blobs.find((b) => !b.bolt)];
  const links = [];
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const rest = blobs.filter((b) => !b.bolt && b !== linked[0]);
  while (rest.length) {
    let best = null;
    for (const a of linked) for (const b of rest) if (!best || dist(a, b) < best[2]) best = [a, b, dist(a, b)];
    links.push([best[0], best[1]]); linked.push(best[1]); rest.splice(rest.indexOf(best[1]), 1);
  }
  const extra = [];
  for (const a of linked) for (const b of linked) if (a.id < b.id && !links.some(([p, q]) => (p === a && q === b) || (p === b && q === a))) extra.push([a, b, dist(a, b)]);
  extra.sort((p, q) => p[2] - q[2]);
  for (const [a, b] of extra.slice(0, size === 'small' ? 1 : 2)) links.push([a, b]);
  // the bolt hole hangs off the captain's cabin (or the nearest cavern)
  const boltBlob = blobs.find((b) => b.bolt);
  if (boltBlob) {
    const boss = blobs.find((b) => L.rooms[b.id].role === 'boss') || linked[0];
    const nearest = linked.reduce((a, b) => (dist(b, boltBlob) < dist(a, boltBlob) ? b : a));
    links.push([dist(boss, boltBlob) < dist(nearest, boltBlob) * 1.6 ? boss : nearest, boltBlob, 'secret']);
  }
  const boltTunnel = [];
  const carve = (a, b, list) => {
    const ax = Math.floor(a.x), ay = Math.floor(a.y), bx = Math.floor(b.x), by = Math.floor(b.y);
    const flip = r.chance(0.5);
    const pts = [];
    const lineX = (y, x0, x1) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1) + 1; x++) pts.push([x, y], [x, y + 1]); };
    const lineY = (x, y0, y1) => { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1) + 1; y++) pts.push([x, y], [x + 1, y]); };
    if (flip) { lineX(ay, ax, bx); lineY(bx, ay, by); } else { lineY(ax, ay, by); lineX(by, ax, bx); }
    for (const [x, y] of pts) if (grid[y]?.[x] === -1) { grid[y][x] = tunnel; list?.push([x, y]); }
  };
  for (const [a, b, kind] of links) carve(a, b, kind === 'secret' ? boltTunnel : null);

  // ---- doors: a hatch wherever a tunnel meets a cavern (never more than four a cavern) ----
  const dm = doorMaker(L);
  L.rooms.forEach((rm, idx) => {
    if (idx === tunnel) return;
    const runs = contacts(L, idx, tunnel).sort((p, q) => q.len - p.len).slice(0, 4);
    const secret = rm.role === 'bolthole';
    for (const run of runs) dm.put(run, rm.role === 'hangar' ? 2 : 1, secret ? { secret: true, name: 'Hidden door' } : rm.role === 'vault' ? { locked: true, name: 'Vault door' } : {});
  });
  const outermost = (id, ax, len, extra) => {
    const runs = contacts(L, id, -1).filter((run) => run.out === ax);
    const key = (run) => ({ N: -run.y, S: run.y, W: -run.x, E: run.x }[ax] * 100 + run.len);
    runs.sort((p, q) => key(q) - key(p));
    if (runs.length) dm.put(runs[0], len, extra);
  };
  outermost(hangar, axis, 4, { locked: true, name: 'Hangar doors (faced with rock)' });
  if (bolt >= 0) outermost(bolt, boltAxis, 2, { locked: true, name: 'Escape pod hatch' });
  buildWalls(L, grid, dm.doorSet);
  L.walls.push(...dm.doors);
  // the room box for the tunnels: what they cover
  { let x0 = cols, y0 = rows, x1 = 0, y1 = 0; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (grid[y][x] === tunnel) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } Object.assign(L.rooms[tunnel], { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }); }

  // the rock round it all: the asteroid, and a skin of rock round anything dug past its edge
  L.rock = [];
  for (let y = 0; y < rows; y++) {
    let s = '';
    for (let x = 0; x < cols; x++) {
      let rock = inRock(x, y) && grid[y][x] < 0;
      if (!rock && grid[y][x] < 0) for (let j = -1; j <= 1 && !rock; j++) for (let i = -1; i <= 1 && !rock; i++) if ((grid[y + j]?.[x + i] ?? -1) >= 0 && L.rooms[grid[y + j][x + i]].role !== 'hangar') rock = true;
      s += rock ? '1' : '0';
    }
    L.rock.push(s);
  }

  // ---- fittings ----
  const clear = clearAround(dm.doors);
  const taken = new Set();
  // ships in the hangar
  const ships = [];
  const hr = L.rooms[hangar];
  const nShips = size === 'small' ? 1 : 2;
  for (let k = 0; k < nShips; k++) {
    const before = L.objects.length;
    for (const [cw, ch, where] of [[4, 6, 'mid'], [4, 6, 'any'], [3, 5, 'any'], [3, 4, 'any']]) {
      furnishRoom(L, hangar, [['craft', cw, ch, where, 1]], r, clear, taken);
      if (L.objects.length > before) break;
    }
    if (L.objects.length > before) { const nm = shipName(r); L.objects[L.objects.length - 1].label = nm; ships.push({ name: nm, kind: r.pick(SHIP_KINDS) }); }
  }
  furnishRoom(L, hangar, [['fuelhose', 1, 1, 'wall', 1], ['crate', 2, 2, 'any', 2], ['crate', 1, 1, 'any', 3], ['loader', 1, 1, 'any', 1], ['tools', 1, 1, 'wall', 1]], r, clear, taken);
  L.rooms.forEach((rm, idx) => {
    if (idx === tunnel || idx === hangar) return;
    furnishRoom(L, idx, recipeFor(rm.role, cellCount(L, idx)), r, clear, taken);
    // loose rock in the rougher caverns
    if (!rm.fitted && rm.role !== 'bolthole') furnishRoom(L, idx, [['boulder', 1, 1, 'wall', r.int(0, 2)]], r, clear, taken);
  });
  // a dish on the surface by the sensor nest
  const nest = L.rooms.findIndex((rm) => rm.role === 'comms');
  if (nest >= 0) L.objects.forEach((o) => { if (o.room === L.rooms[nest].id && o.type === 'screen') o.type = 'console'; });

  const crew = { count: { small: r.int(8, 15), standard: r.int(18, 35), large: r.int(40, 70) }[size], captain: people(r), second: people(r) };
  const loot = [...LOOT].sort(() => r() - 0.5).slice(0, 3);
  return {
    type: 'pirate', size, seed, name, kind: 'Pirate base', levels: [L], levelNames: [L.deckName],
    rooms: L.rooms.filter((rm) => rm.role !== 'corridor').map((rm) => ({ name: rm.name, role: rm.role, level: L.deckName })),
    crew, ships, loot, hidden: r.pick(HIDDEN), mouth: axis,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The GM's note
// ---------------------------------------------------------------------------------------------------------------
export function stationNotes(plan) {
  const folder = `${plan.type === 'pirate' ? 'Pirate bases' : 'Stations'}/${plan.name.replace(/\//g, '-')}`;
  const byLevel = plan.levelNames.map((lvl) => `**${lvl}:** ${plan.rooms.filter((rm) => rm.level === lvl).map((rm) => rm.name).join(', ')}.`).join('\n\n');
  let body = `**${plan.kind}**, ${SIZES[plan.size].label.toLowerCase()}. Seed ${plan.seed}. ${STATION_TYPES[plan.type].blurb}\n\n`
    + `${plan.levels.length} level${plan.levels.length === 1 ? '' : 's'}; one square is ${SQUARE_M} m, north up the map.\n\n${byLevel}`;
  if (plan.type === 'pirate') {
    const dir = { N: 'north', E: 'east', S: 'south', W: 'west' }[plan.mouth];
    body += `\n\n**Crew:** about ${plan.crew.count}, under ${plan.crew.captain} (second: ${plan.crew.second}).`
      + `\n\n**Ships in the hangar:** ${plan.ships.length ? plan.ships.map((s) => `the *${s.name}*, ${s.kind}`).join('; ') : 'none right now'}.`
      + `\n\n**Hidden how:** ${plan.hidden}\n\n**In the vault:** ${plan.loot.join('; ')}.`
      + `\n\n**Ways in:** the hangar doors on the ${dir} face (locked; they look like bare rock from outside), and the escape pod hatch in the bolt hole. The bolt hole's door into the tunnels is **secret**: players only see it once you open it.`;
  } else {
    body += `\n\n**Docked now:** ${plan.ships.length ? plan.ships.map((s) => `the *${s}*`).join(', ') : 'nobody'}.`
      + '\n\nAirlock outer doors, bay doors and the cargo door start **locked**: you open them. The lift is in the middle of the core on every level.'
      + ' Each corner room is reached through the room in front of it; the fuel tanks have no doors.';
  }
  return [{ title: `${plan.name} plans`, folder, body }];
}
