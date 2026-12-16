// Traveller starship deck plans (shared/deckplan.js): every room can be reached, the decks line up, the sheet feeds it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { generateDeckPlan, deckPlanNotes, shipSpec, partsOf, driveTons, SHIP_TYPES, HULLS, SQUARES_PER_TON } from '../shared/deckplan.js';

globalThis.window ??= {};
globalThis.document ??= { addEventListener() {}, querySelector() { return null; } };
globalThis.Traveller ??= createRequire(import.meta.url)('../public/js/lib/traveller.js');
const { SYSTEMS } = await import('../public/js/systems.js');
const { GENERATORS } = await import('../public/js/chargen.js');

/** Walk from the corridor through open floor and doors; return the rooms reached. */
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

const SHIPS = [
  ...Object.keys(SHIP_TYPES).map((kind) => ({ kind })),
  { kind: 'Lifeboat', tons: 10, jump: 0, thrust: 1, cargo: 0, staterooms: 0, lowBerths: 0, weapons: [] },
  { kind: 'Bulk hauler', tons: 2000, jump: 1, thrust: 1, power: 400, cargo: 1200, staterooms: 12, lowBerths: 40 },
  { kind: 'Free trader', tons: 200, cargo: 0, staterooms: 0, lowBerths: 0, weapons: [] },
];

test('deck plans: same ship and seed, same plan; another seed, another layout', () => {
  const a = generateDeckPlan('Free trader', { seed: 7 }), b = generateDeckPlan('Free trader', { seed: 7 });
  assert.deepEqual(a, b);
  const others = [8, 9, 10, 11].map((seed) => generateDeckPlan('Free trader', { seed }));
  assert.ok(others.some((o) => JSON.stringify(o.decks.map((L) => L.rooms)) !== JSON.stringify(a.decks.map((L) => L.rooms))));
});

test('deck plans: every room but the tanks can be reached through doors, on every deck of every kind', () => {
  for (const ship of SHIPS) for (let seed = 1; seed <= 12; seed++) {
    const plan = generateDeckPlan(ship, { seed });
    assert.ok(plan.decks.length >= 1 && plan.decks.length <= 4, ship.kind);
    for (const L of plan.decks) {
      const got = reachable(L);
      L.rooms.forEach((rm, i) => {
        if (rm.role === 'fuel' || rm.role === 'sensors') return;
        assert.ok(got.has(i), `${ship.kind} seed ${seed}, ${L.deckName}: can't reach ${rm.name}`);
      });
      // every wall is on the grid, inside the map, and has a length
      for (const w of L.walls) {
        assert.ok(w.a[0] === w.b[0] || w.a[1] === w.b[1], 'walls are straight');
        assert.ok(Math.abs(w.a[0] - w.b[0]) + Math.abs(w.a[1] - w.b[1]) > 0);
        for (const [x, y] of [w.a, w.b]) assert.ok(x >= 0 && y >= 0 && x <= L.cols && y <= L.rows && Number.isInteger(x) && Number.isInteger(y));
      }
      // fittings stay inside their own room
      for (const o of L.objects) for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) {
        const v = L.grid[o.y + j]?.[o.x + i];
        assert.ok(v >= 0 && L.rooms[v].id === o.room, `${ship.kind}: ${o.type} sticks out of its room`);
      }
    }
  }
});

test('deck plans: the decks are the same shape, with the stairs in the same place', () => {
  for (const kind of ['Free trader', 'Patrol corvette', 'Mercenary cruiser']) {
    const plan = generateDeckPlan(kind, { seed: 3 });
    assert.ok(plan.decks.length > 1, kind);
    const outline = (L) => L.grid.map((row) => row.map((v) => (v >= 0 ? 1 : 0)).join('')).join('\n');
    const stairs = plan.decks.map((L) => L.objects.find((o) => o.type === 'stairs'));
    for (const L of plan.decks) assert.equal(outline(L), outline(plan.decks[0]));
    for (const s of stairs) { assert.ok(s); assert.equal(s.x, stairs[0].x); assert.equal(s.y, stairs[0].y); }
    // the bridge is on the top deck and the drives on the bottom one, at the stern
    assert.ok(plan.decks[0].rooms.some((r) => r.role === 'bridge'));
    const last = plan.decks[plan.decks.length - 1];
    const sternRoom = last.rooms[last.grid[last.ship.y + last.ship.h - 1][last.ship.x + last.ship.w / 2]];
    assert.equal(sternRoom.role, 'engineering', kind);
    assert.ok(last.objects.some((o) => o.type === 'thruster'));
  }
  assert.equal(generateDeckPlan('Scout', { seed: 1 }).decks.length, 1);
  assert.ok(!generateDeckPlan('Scout', { seed: 1 }).decks[0].objects.some((o) => o.type === 'stairs'));
});

test('deck plans: what is aboard follows the numbers', () => {
  const plan = generateDeckPlan({ kind: 'Free trader', staterooms: 6, lowBerths: 8, cargo: 30 }, { seed: 2 });
  const rooms = plan.decks.flatMap((L) => L.rooms);
  assert.equal(rooms.filter((r) => r.role === 'stateroom').length, 6);
  assert.equal(rooms.find((r) => r.role === 'lowberth').count, 8);
  assert.equal(plan.decks.flatMap((L) => L.objects).filter((o) => o.type === 'pod').length, 8);
  assert.equal(rooms.filter((r) => r.role === 'cargo').reduce((a, r) => a + r.tons, 0), 30);
  // airlocks and the hold open to space through locked outer doors
  const outer = plan.decks.flatMap((L) => L.walls).filter((w) => w.kind === 'door' && w.locked).map((w) => w.name);
  assert.ok(outer.includes('Airlock outer door'));
  assert.ok(outer.includes('Cargo doors'));
  // a hold's floor is about two squares a ton
  const hold = rooms.filter((r) => r.role === 'cargo').reduce((a, r) => a + r.w * r.h, 0);
  assert.ok(hold >= 30 * SQUARES_PER_TON * 0.9 && hold <= 30 * SQUARES_PER_TON * 1.6, `hold ${hold}`);
  // a kind's own spaces: the scout's air/raft bay, the cruiser's cutter bay and armoury
  assert.ok(generateDeckPlan('Scout').decks.flatMap((L) => L.rooms).some((r) => r.name === 'Air/raft bay'));
  const merc = generateDeckPlan('Mercenary cruiser').decks.flatMap((L) => L.rooms).map((r) => r.name);
  for (const n of ['Cutter bay', 'Armoury', 'Medical bay', 'Jump drive', 'Power plant', 'Drive room']) assert.ok(merc.includes(n), n);
});

test('deck plans: a Starship sheet feeds the plan, its weapons say how many turrets', () => {
  const d = SYSTEMS.travship.defaults();
  const spec = shipSpec(d);
  assert.equal(spec.kind, 'Free trader');
  assert.equal(spec.tons, 200); assert.equal(spec.staterooms, 10); assert.equal(spec.turrets, 1);
  assert.equal(shipSpec({ ...d, weapons: [] }).turrets, 0);
  assert.equal(shipSpec({ ...d, weapons: [{ mount: 'turret' }, { mount: 'turret' }, { mount: 'turret' }] }).turrets, 2, 'one hardpoint per 100 tons');
  assert.equal(shipSpec({ kind: 'Mercenary cruiser' }).turrets, 4);
  assert.equal(shipSpec({ kind: 'my old scout ship' }).kind, 'Scout');
  assert.equal(shipSpec({ tons: 'lots', jump: 99 }).tons, 200);
  assert.equal(shipSpec({ jump: 99 }).jump, 6);
  // every quick-generated ship makes a plan
  let s = 1;
  const rnd = (n) => 1 + Math.floor(((s = (s * 16807) % 2147483647) / 2147483647) * n); // chargen's dice: 1..n
  for (let i = 0; i < 20; i++) {
    const { data } = GENERATORS.travship(SYSTEMS.travship.defaults(), rnd);
    const plan = generateDeckPlan(data, { seed: i });
    assert.equal(plan.name, data.name);
    assert.ok(plan.decks.every((L) => L.rooms.some((r) => r.role === 'corridor')));
  }
  // the sheet's button
  assert.deepEqual(SYSTEMS.travship.roll('deckplan', '', d), { action: 'deckplan' });
  assert.match(SYSTEMS.travship.render(d), /data-roll="deckplan"/);
});

test('deck plans: drives, parts and the GM note', () => {
  assert.deepEqual(driveTons({ tons: 200, jump: 2, thrust: 1, power: 75 }), { jump: 15, mdrive: 2, plant: 5, total: 22 });
  assert.equal(driveTons({ tons: 100, jump: 0, thrust: 0, power: 0 }).jump, 0);
  const parts = partsOf(shipSpec('Patrol corvette'), () => 0.5);
  assert.equal(parts[0].role, 'bridge');
  assert.equal(parts.filter((p) => p.role === 'turret').length, 2);
  assert.equal(parts.filter((p) => p.role === 'barbette').length, 1);
  for (const hull of Object.keys(HULLS)) assert.equal(generateDeckPlan('Yacht', { seed: 4, hull }).hull, hull);
  const plan = generateDeckPlan({ kind: 'Far trader', name: 'Quiet Margin' }, { seed: 5 });
  const [note] = deckPlanNotes(plan);
  assert.equal(note.title, 'Quiet Margin deck plans');
  assert.equal(note.folder, 'Ships/Quiet Margin');
  for (const p of plan.parts) assert.ok(note.body.includes(`| ${p.name} |`), p.name);
  assert.match(note.body, /jump drive 15 t/);
  assert.match(note.body, /locked/);
});
