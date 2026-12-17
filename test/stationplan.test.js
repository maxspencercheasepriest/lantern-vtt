// Traveller stations and pirate bases (shared/stationplan.js): every room can be reached, levels line up, notes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateStation, stationFor, stationNotes, STATION_TYPES, SIZES } from '../shared/stationplan.js';

/** Walk from the first corridor through open floor and doors (secret ones too); return the rooms reached. */
function reachable(L) {
  const doors = new Set();
  for (const w of L.walls) if (w.kind === 'door') {
    const v = w.a[0] === w.b[0];
    const len = v ? w.b[1] - w.a[1] : w.b[0] - w.a[0];
    for (let k = 0; k < len; k++) doors.add(v ? `v${w.a[0]},${w.a[1] + k}` : `h${w.a[0] + k},${w.a[1]}`);
  }
  const corridor = L.rooms.findIndex((r) => r.role === 'corridor');
  const start = [];
  for (let y = 0; y < L.rows; y++) for (let x = 0; x < L.cols; x++) if (L.grid[y][x] === corridor) start.push([x, y]);
  const seen = new Set(start.map(([x, y]) => `${x},${y}`));
  const queue = [...start];
  while (queue.length) {
    const [x, y] = queue.pop();
    const here = L.grid[y][x];
    for (const [nx, ny, edge] of [[x + 1, y, `v${x + 1},${y}`], [x - 1, y, `v${x},${y}`], [x, y + 1, `h${x},${y + 1}`], [x, y - 1, `h${x},${y}`]]) {
      const there = L.grid[ny]?.[nx];
      if (there === undefined || there < 0 || seen.has(`${nx},${ny}`)) continue;
      if (there !== here && !doors.has(edge)) continue;
      seen.add(`${nx},${ny}`); queue.push([nx, ny]);
    }
  }
  const rooms = new Set();
  for (const k of seen) { const [x, y] = k.split(',').map(Number); rooms.add(L.grid[y][x]); }
  return rooms;
}

test('stations: same type, size and seed, same plan', () => {
  for (const type of Object.keys(STATION_TYPES)) {
    assert.deepEqual(generateStation({ type, seed: 5 }), generateStation({ type, seed: 5 }));
    assert.notDeepEqual(JSON.stringify(generateStation({ type, seed: 5 }).levels[0].grid), JSON.stringify(generateStation({ type, seed: 6 }).levels[0].grid), type);
  }
});

test('stations and pirate bases: every room but the tanks can be reached; fittings stay in their rooms', () => {
  for (const type of Object.keys(STATION_TYPES)) for (const size of Object.keys(SIZES)) for (let seed = 1; seed <= 10; seed++) {
    const plan = generateStation({ type, size, seed });
    for (const L of plan.levels) {
      const got = reachable(L);
      L.rooms.forEach((rm, i) => {
        if (rm.role === 'fuel') return;
        assert.ok(got.has(i), `${type} ${size} seed ${seed}, ${L.deckName}: can't reach ${rm.name}`);
      });
      for (const w of L.walls) {
        assert.ok(w.a[0] === w.b[0] || w.a[1] === w.b[1], 'walls are straight');
        for (const [x, y] of [w.a, w.b]) assert.ok(Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x <= L.cols && y <= L.rows);
      }
      for (const o of L.objects) for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) {
        const v = L.grid[o.y + j]?.[o.x + i];
        assert.ok(v >= 0 && L.rooms[v].id === o.room, `${type}: ${o.type} sticks out of its room`);
      }
    }
  }
});

test('stations: levels are the same size, the lift is in the same place, the docking level has locked outer doors', () => {
  for (const type of ['highport', 'orbital', 'naval', 'scout']) {
    const plan = generateStation({ type, seed: 3 });
    assert.equal(plan.levels.length, STATION_TYPES[type].levels.length);
    const lifts = plan.levels.map((L) => L.objects.find((o) => o.type === 'lift'));
    for (const [i, L] of plan.levels.entries()) {
      assert.equal(L.cols, plan.levels[0].cols); assert.equal(L.rows, plan.levels[0].rows);
      assert.ok(lifts[i]); assert.equal(lifts[i].x, lifts[0].x); assert.equal(lifts[i].y, lifts[0].y);
      assert.ok(L.rooms.some((r) => r.role === 'corridor' && r.name === 'Ring corridor'));
    }
    const outer = plan.levels[0].walls.filter((w) => w.kind === 'door' && w.locked).map((w) => w.name);
    assert.equal(outer.filter((n) => /^(Airlock|Bay) . (outer door|doors)$/.test(n)).length, STATION_TYPES[type].arms, `${type}: ${outer}`);
    assert.equal(plan.levels[0].docked.length, STATION_TYPES[type].arms - STATION_TYPES[type].bays);
  }
  const names = generateStation({ type: 'highport' }).rooms.map((r) => r.name);
  for (const n of ['Customs', 'Warehouse', 'Bar', 'Hotel rooms', 'Station control', 'Fusion plant', 'Cells']) assert.ok(names.includes(n), n);
});

test('pirate bases: a hidden hangar open to space, a secret bolt hole, a locked vault, caverns by size', () => {
  for (const size of Object.keys(SIZES)) for (let seed = 1; seed <= 10; seed++) {
    const plan = generateStation({ type: 'pirate', size, seed });
    const [L] = plan.levels;
    assert.equal(L.kind, 'asteroid');
    assert.equal(L.rock.length, L.rows);
    const doors = L.walls.filter((w) => w.kind === 'door');
    assert.ok(doors.some((w) => w.locked && /^Hangar doors/.test(w.name)), `${size} ${seed}: hangar doors`);
    // the hangar doors lead out to open space, not into rock
    const hd = doors.find((w) => /^Hangar doors/.test(w.name));
    const v = hd.a[0] === hd.b[0];
    const cells = v ? [[hd.a[0] - 1, hd.a[1]], [hd.a[0], hd.a[1]]] : [[hd.a[0], hd.a[1] - 1], [hd.a[0], hd.a[1]]];
    const outside = cells.find(([x, y]) => (L.grid[y]?.[x] ?? -1) < 0);
    assert.ok(outside && L.rock[outside[1]]?.[outside[0]] !== '1', `${size} ${seed}: hangar opens onto rock`);
    if (L.rooms.some((r) => r.role === 'bolthole')) {
      assert.ok(doors.some((w) => w.secret), 'bolt hole door is secret');
      assert.ok(doors.some((w) => w.name === 'Escape pod hatch'));
    }
    assert.ok(L.objects.some((o) => o.type === 'craft' && o.label), 'a ship in the hangar');
    assert.ok(plan.crew.count > 0 && plan.ships.length >= 1 && plan.loot.length === 3);
  }
  const count = (size) => generateStation({ type: 'pirate', size, seed: 4 }).rooms.length;
  assert.ok(count('small') < count('large'));
  const vault = generateStation({ type: 'pirate', seed: 2 }).levels[0].walls.filter((w) => w.name === 'Vault door');
  assert.ok(vault.length >= 1 && vault.every((w) => w.locked));
});

test('stations: a subsector world picks its station; the GM note', () => {
  assert.equal(stationFor({ name: 'Ost', starport: 'A', bases: [] }).type, 'highport');
  assert.equal(stationFor({ name: 'Ost', starport: 'A', bases: [] }).size, 'large');
  assert.equal(stationFor({ name: 'Ost', starport: 'B', bases: ['N', 'S'] }).type, 'naval');
  assert.equal(stationFor({ name: 'Ost', starport: 'C', bases: ['S'] }).type, 'scout');
  assert.equal(stationFor({ name: 'Ost', starport: 'C', bases: [] }).name, 'Ost Station');
  const plan = generateStation({ type: 'highport', name: 'Ost Highport', seed: 9 });
  const [note] = stationNotes(plan);
  assert.equal(note.title, 'Ost Highport plans');
  assert.equal(note.folder, 'Stations/Ost Highport');
  for (const lvl of plan.levelNames) assert.ok(note.body.includes(`**${lvl}:**`), lvl);
  const pir = generateStation({ type: 'pirate', name: 'Black Rock', seed: 9 });
  const [pn] = stationNotes(pir);
  assert.equal(pn.folder, 'Pirate bases/Black Rock');
  assert.match(pn.body, /secret/);
  assert.ok(pn.body.includes(pir.crew.captain));
  // a junk type falls back to a highport
  assert.equal(generateStation({ type: 'nope' }).type, 'highport');
});
