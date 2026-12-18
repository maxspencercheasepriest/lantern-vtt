import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NPC_TYPES, PART_KINDS, partsOf, partPath, randomNpc, placeSlots, adjustPlaced, cleanAdjust, LAYOUT } from '../shared/tokenparts.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', 'public', 'tokenparts');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const seeded = (n) => () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; };

test('every part in the manifest has its file, its sheet and a clear size', () => {
  const parts = partsOf(manifest);
  const front = manifest.parts.filter((p) => p.view === 'front');
  assert.ok(front.length > 20 && front.every((p) => p.kind === 'hat'));
  assert.equal(parts.length, manifest.parts.length - front.length);
  assert.ok(!parts.some((p) => p.view === 'front'), 'front-view parts are never offered');
  const ids = new Set();
  for (const p of parts) {
    assert.ok(!ids.has(p.id), `${p.id} twice`); ids.add(p.id);
    assert.ok(manifest.sheets[p.sheet], `${p.id}: unknown sheet ${p.sheet}`);
    assert.ok(PART_KINDS.includes(p.kind));
    assert.ok(fs.existsSync(path.join(here, '..', 'public', partPath(p))), `${p.id}: no file`);
    assert.ok(p.name && p.w > 10 && p.h > 10 && p.u > 0.2 && p.u < 5, `${p.id}: odd size`);
    assert.equal(p.box.length, 4);
    if (p.kind === 'arm') assert.ok(['left', 'right'].includes(p.side), `${p.id}: side`);
    if (p.kind === 'jacket') assert.ok(p.hole[0] > 0.2 && p.hole[0] < 0.8 && p.hole[1] > 0.1 && p.hole[1] < 0.7, `${p.id}: neck hole ${p.hole}`);
  }
  for (const s of Object.keys(manifest.sheets)) for (const k of ['base', 'jacket', 'head', 'arm']) assert.ok(parts.some((p) => p.sheet === s && p.kind === k), `${s} has no ${k}`);
});

test('every NPC type makes a whole token, over and over', () => {
  for (const key of Object.keys(NPC_TYPES)) {
    for (let i = 1; i <= 40; i++) {
      const s = randomNpc(manifest, key, seeded(i * 7 + key.length));
      assert.ok(s.base && s.jacket && s.head, `${key} ${i}: missing a body part`);
      if (s.both) assert.ok(!s.left && !s.right);
      else assert.ok(s.left && s.right && s.left.side === 'left' && s.right.side === 'right', `${key} ${i}: arms`);
    }
  }
});

test('types dress to their theme', () => {
  const count = (key, slot, tags) => {
    let n = 0;
    for (let i = 1; i <= 100; i++) { const p = randomNpc(manifest, key, seeded(i * 13))[slot]; if (p && p.tags.some((t) => tags.includes(t))) n++; }
    return n;
  };
  assert.ok(count('soldier', 'jacket', ['military', 'armour']) > 90);
  assert.ok(count('medic', 'jacket', ['lab', 'medic', 'work']) > 90);
  assert.ok(count('trader', 'jacket', NPC_TYPES.trader.jacket) > 90);
  // a hat is optional but when it is there it fits
  assert.ok(count('pilot', 'hat', NPC_TYPES.pilot.hat) >= 55);
});

test('placing a token keeps it inside the square', () => {
  const sizeOf = (p) => ({ w: p.w, h: p.h });
  for (const key of Object.keys(NPC_TYPES)) {
    const s = randomNpc(manifest, key, seeded(99));
    const placed = placeSlots(s, sizeOf);
    assert.deepEqual(placed.map((x) => x.slot)[0], 'base');
    for (const x of placed) {
      if (x.slot === 'base') continue;
      assert.ok(x.x > -40 && x.y > -40 && x.x + x.w < LAYOUT.size + 40 && x.y + x.h < LAYOUT.size + 40, `${key}: ${x.slot} spills out (${x.x | 0},${x.y | 0},${x.w | 0}x${x.h | 0})`);
    }
    const at = (n) => placed.findIndex((x) => x.slot === n);
    assert.ok(at('jacket') < at('head'));
    for (const a of ['left', 'right', 'both']) if (at(a) >= 0) assert.ok(at(a) < at('jacket'), `${key}: the jacket goes over ${a}`);
    for (const a of ['left', 'right', 'both']) if (at(a) >= 0) assert.ok(at(a) > at('base') && at(a) < at('head'), `${key}: ${a} is between base and head`);
  }
});

test('parts moved by hand: offsets and sizes, the hat follows the head, the base stays put', () => {
  const sizeOf = (p) => ({ w: p.w, h: p.h });
  const s = randomNpc(manifest, 'pirate', seeded(7));
  s.hat = s.hat || partsOf(manifest).find((p) => p.kind === 'hat');
  const placed = placeSlots(s, sizeOf);
  const at = (list, n) => list.find((x) => x.slot === n);
  assert.deepEqual(adjustPlaced(placed, {}), placed);
  const moved = adjustPlaced(placed, { jacket: { dx: 12, dy: -5, scale: 1 }, head: { dx: 3, dy: 4 }, hat: { dx: 1, dy: 0, scale: 2 }, base: { dx: 50 } });
  assert.equal(at(moved, 'jacket').x, at(placed, 'jacket').x + 12);
  assert.equal(at(moved, 'jacket').y, at(placed, 'jacket').y - 5);
  assert.equal(at(moved, 'head').x, at(placed, 'head').x + 3);
  const h0 = at(placed, 'hat'), h1 = at(moved, 'hat');
  assert.equal(h1.w, h0.w * 2);
  assert.ok(Math.abs((h1.x + h1.w / 2) - (h0.x + h0.w / 2 + 4)) < 1e-9, 'the hat follows the head and grows about its centre');
  assert.deepEqual(at(moved, 'base'), at(placed, 'base'));
  assert.deepEqual(moved.map((x) => x.slot), placed.map((x) => x.slot), 'moving never changes the drawing order');
  assert.equal(cleanAdjust({ dx: 0, dy: 0, scale: 1 }), null);
  assert.deepEqual(cleanAdjust({ dx: 9999, dy: 'x', scale: 99 }), { dx: 256, dy: 0, scale: 2.5 });
});
