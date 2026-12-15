// Traveller: the subsector generator (shared/subsector.js), the sheet's damage and psionics, the starship sheet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  generateSubsector, makeWorld, uwpOf, parseUwp, tradeCodes, hexDistance, hexId, routesFor, describeWorld, subsectorNotes,
  DENSITIES, COLS, ROWS,
} from '../shared/subsector.js';
import { rng } from '../shared/mapgen.js';
import { cardFacts } from '../shared/cards.js';
import { tables, npcs } from '../shared/gmlib/traveller.js';

globalThis.window ??= {};
globalThis.document ??= { addEventListener() {}, querySelector() { return null; } };
globalThis.Traveller = createRequire(import.meta.url)('../public/js/lib/traveller.js');
const { SYSTEMS } = await import('../public/js/systems.js');
const { GENERATORS } = await import('../public/js/chargen.js');
const { REFERENCES } = await import('../public/rules/references.js');

test('subsector: same seed, same map; another seed, another map', () => {
  const a = generateSubsector({ seed: 99 }), b = generateSubsector({ seed: 99 }), c = generateSubsector({ seed: 100 });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.worlds, c.worlds);
  assert.equal(a.cols, 8); assert.equal(a.rows, 10);
  assert.ok(a.name.length > 3);
  assert.equal(generateSubsector({ seed: 99, name: '  Test Reach  ' }).name, 'Test Reach');
});

test('subsector: density changes how many worlds there are', () => {
  const avg = (density) => { let n = 0; for (let s = 1; s <= 40; s++) n += generateSubsector({ seed: s, density }).worlds.length; return n / 40; };
  const rift = avg('rift'), sparse = avg('sparse'), standard = avg('standard'), dense = avg('dense');
  assert.ok(rift < sparse && sparse < standard && standard < dense, `${rift} ${sparse} ${standard} ${dense}`);
  assert.ok(Math.abs(standard - 40) < 6, `standard averages ${standard}`);
  assert.equal(generateSubsector({ seed: 1, density: 'nonsense' }).density, 'standard');
  assert.deepEqual(Object.keys(DENSITIES), ['rift', 'sparse', 'standard', 'dense']);
});

test('worlds: every UWP is in range and reads back', () => {
  const r = rng(7);
  for (let i = 0; i < 3000; i++) {
    const w = makeWorld(r);
    assert.ok(w.size >= 0 && w.size <= 10);
    assert.ok(w.atm >= 0 && w.atm <= 15);
    assert.ok(w.hydro >= 0 && w.hydro <= 10);
    assert.ok(w.pop >= 0 && w.pop <= 10);
    assert.ok(w.gov >= 0 && w.gov <= 15 && w.law >= 0 && w.law <= 15 && w.tech >= 0 && w.tech <= 15);
    if (w.size === 0) assert.equal(w.atm, 0);
    if (w.size <= 1) assert.equal(w.hydro, 0);
    if (w.pop === 0) { assert.equal(w.gov, 0); assert.equal(w.law, 0); assert.equal(w.tech, 0); }
    // people need air: thin or no atmosphere means enough tech to make it
    if (w.pop > 0 && w.atm <= 1) assert.ok(w.tech >= 8);
    assert.match(w.uwp, /^[ABCDEX][0-9A-F]{6}-[0-9A-F]$/);
    const back = parseUwp(w.uwp);
    for (const k of ['starport', 'size', 'atm', 'hydro', 'pop', 'gov', 'law', 'tech']) assert.equal(back[k], w[k]);
    if (w.bases.includes('N')) assert.ok('AB'.includes(w.starport));
    if (w.zone === 'R') assert.ok(w.pop > 0);
    assert.equal(uwpOf(w), w.uwp);
    assert.ok(describeWorld(w).every(([k, v]) => k && v && !/undefined/.test(v)), JSON.stringify(describeWorld(w)));
  }
  assert.equal(parseUwp('nonsense'), null);
  assert.deepEqual(parseUwp('a788899-c'), { starport: 'A', size: 7, atm: 8, hydro: 8, pop: 8, gov: 9, law: 9, tech: 12 });
});

test('trade codes', () => {
  const w = (s) => ({ ...parseUwp(s) });
  assert.deepEqual(tradeCodes(w('C000000-0')), ['As', 'Ba', 'Va']);
  assert.ok(tradeCodes(w('A867A69-F')).includes('Hi'));
  assert.ok(tradeCodes(w('A867A69-F')).includes('Ht'));
  assert.ok(tradeCodes(w('B665777-8')).includes('Ag'));
  assert.ok(tradeCodes(w('B665777-8')).includes('Ga'));
  assert.ok(tradeCodes(w('E9AA232-6')).includes('Wa') === false); // exotic atmosphere: fluid oceans instead
  assert.ok(tradeCodes(w('E9AA232-6')).includes('Fl'));
});

test('hex distances: even columns sit half a hex lower', () => {
  const h = (col, row) => ({ col, row });
  assert.equal(hexDistance(h(1, 1), h(1, 1)), 0);
  assert.equal(hexDistance(h(1, 1), h(2, 1)), 1);
  assert.equal(hexDistance(h(1, 2), h(2, 1)), 1);
  assert.equal(hexDistance(h(1, 1), h(2, 2)), 2);
  assert.equal(hexDistance(h(2, 1), h(3, 1)), 1);
  assert.equal(hexDistance(h(2, 2), h(3, 1)), 2);
  assert.equal(hexDistance(h(1, 1), h(1, 10)), 9);
  assert.equal(hexDistance(h(1, 1), h(8, 1)), 7);
  assert.equal(hexId(3, 7), '0307');
});

test('trade routes join good ports, stay short and skip red zones', () => {
  for (let s = 1; s <= 30; s++) {
    const sub = generateSubsector({ seed: s, density: 'dense' });
    const at = Object.fromEntries(sub.worlds.map((w) => [w.hex, w]));
    const count = {};
    for (const [a, b] of sub.routes) {
      assert.ok(at[a] && at[b]);
      assert.ok(hexDistance(at[a], at[b]) <= 3);
      assert.ok('AB'.includes(at[a].starport) || 'AB'.includes(at[b].starport));
      assert.ok(at[a].zone !== 'R' && at[b].zone !== 'R');
      count[a] = (count[a] || 0) + 1; count[b] = (count[b] || 0) + 1;
    }
    assert.ok(Object.values(count).every((n) => n <= 3));
    for (const w of sub.worlds) assert.ok(w.col >= 1 && w.col <= COLS && w.row >= 1 && w.row <= ROWS);
    assert.equal(new Set(sub.worlds.map((w) => w.name)).size, sub.worlds.length);
  }
  assert.deepEqual(routesFor([]), []);
});

test('subsector notes: an overview, then a note per world that links back', () => {
  const sub = generateSubsector({ seed: 5, name: 'Lantern Reach' });
  const quirks = tables.find((t) => t.name === 'World quirk').rows;
  const notes = subsectorNotes(sub, { quirks });
  assert.equal(notes.length, sub.worlds.length + 1);
  assert.equal(notes[0].title, 'Lantern Reach subsector');
  assert.ok(notes.every((n) => n.folder === 'Subsectors/Lantern Reach' && n.title.length <= 120 && n.body.length < 20000));
  for (const w of sub.worlds) {
    assert.ok(notes[0].body.includes(`[[${w.name} (${w.hex})]]`));
    assert.ok(notes.some((n) => n.title === `${w.name} (${w.hex})` && n.body.includes(w.uwp)));
  }
  // a table cell must not carry a | from a link label
  for (const line of notes[0].body.split('\n').filter((l) => l.startsWith('| 0'))) assert.equal(line.split('|').length, 9);
  assert.deepEqual(subsectorNotes(sub, { quirks }), notes);
});

test('Traveller sheet: armour, then END, then STR or DEX', () => {
  const sys = SYSTEMS.traveller;
  const d = sys.defaults();
  for (const c of ['STR', 'DEX', 'END']) d.chars[c] = { max: 7, cur: 7 };
  d.protection = 3; d.hurt = 12; d.overflow = 'DEX';
  let refreshed = 0;
  assert.equal(sys.roll('hurt', '', d, () => refreshed++), null);
  assert.equal(refreshed, 1);
  assert.deepEqual([d.chars.END.cur, d.chars.DEX.cur, d.chars.STR.cur], [0, 5, 7]);
  assert.equal(d.hurt, '');
  assert.match(sys.render(d), /Seriously wounded/);
  d.hurt = 20; d.protection = 0;
  sys.roll('hurt', '', d, () => {});
  assert.deepEqual([d.chars.END.cur, d.chars.DEX.cur, d.chars.STR.cur], [0, 0, 0]);
  assert.match(sys.render(d), /Dead/);
  assert.ok(sys.roll('hurt', '', d, () => {}).error);
  sys.roll('heal', '', d, () => {});
  assert.deepEqual([d.chars.END.cur, d.chars.DEX.cur, d.chars.STR.cur], [7, 7, 7]);
  assert.doesNotMatch(sys.render(d), /class="flag/);
});

test('Traveller sheet: attacks are always 8+, psionics roll with PSI', () => {
  const sys = SYSTEMS.traveller;
  const d = sys.defaults();
  d.difficulty = 12;
  assert.equal(sys.roll('attack', 0, d).meta.check.target, 8);
  assert.equal(sys.roll('skill', 0, d).meta.check.target, 12);
  // no PSI score: no PSI box to roll, and old sheets without psi still render
  assert.doesNotMatch(sys.render(d), /data-roll="char:PSI"/);
  const old = sys.defaults(); delete old.psi; delete old.protection; delete old.overflow; delete old.rads;
  assert.ok(sys.render(old).includes('Characteristics'));
  d.psi = { max: 9, cur: 9 };
  d.skills.push({ name: 'Telepathy', level: 1, char: 'PSI' });
  assert.match(sys.render(d), /data-roll="char:PSI"/);
  assert.equal(sys.roll('skill', 3, d).expr, '2d6+2'); // PSI 9 → +1, level 1
  d.psi.cur = 0;
  assert.ok(sys.roll('skill', 3, d).error);
  // Jack-of-all-Trades shows in the untrained note
  d.skills.push({ name: 'Jack-of-all-Trades', level: 2, char: 'EDU' });
  assert.match(sys.render(d), /−1|-1/);
});

test('Traveller NPCs keep their armour as a number; chargen gives protection and a valid UPP', () => {
  for (const n of npcs) {
    assert.ok(Number.isInteger(n.data.protection) && n.data.protection >= 0, n.name);
    assert.doesNotMatch(n.data.armour, /\(\+/);
  }
  assert.equal(npcs.find((n) => n.name === 'Pirate captain').data.protection, 8);
  let r = 1;
  const rnd = (n) => 1 + Math.floor(((r = (r * 48271) % 2147483647) / 2147483647) * n);
  for (let i = 0; i < 50; i++) {
    const { data } = GENERATORS.traveller(SYSTEMS.traveller.defaults(), rnd);
    assert.ok(Number.isInteger(data.protection));
    const f = cardFacts('traveller', data);
    assert.match(f.extras[0][1], /^[0-9A-C]{6}$/);
    assert.ok(f.extras.length <= 4);
  }
});

test('starship sheet: guns, sensors, initiative, card and a quick ship', () => {
  const sys = SYSTEMS.travship;
  const d = sys.defaults();
  d.gunnerDM = 2; d.dm = -1; d.pilotDM = 1; d.thrust = 3; d.sensorsDM = 1;
  assert.deepEqual([sys.roll('attack', 0, d).expr, sys.roll('attack', 0, d).meta.check.target], ['2d6+1', 8]);
  assert.equal(sys.roll('damage', 0, d).expr, '2d6');
  assert.equal(sys.roll('sensors', '', d).expr, '2d6');
  assert.equal(sys.roll('init', '', d).expr, '2d6+4');
  assert.equal(sys.initMod(d), 4);
  assert.deepEqual(sys.bar(d), { cur: 80, max: 80 });
  assert.ok(sys.render(d).includes('Ship name'));
  d.fuel = 5;
  assert.match(sys.render(d), /Not enough fuel/);
  const f = cardFacts('travship', d);
  assert.equal(f.stats[0][0], 'Jump');
  let r = 3;
  const rnd = (n) => 1 + Math.floor(((r = (r * 48271) % 2147483647) / 2147483647) * n);
  for (let i = 0; i < 20; i++) {
    const { data, log } = GENERATORS.travship(sys.defaults(), rnd);
    assert.ok(data.name && data.kind && data.hull === data.hullMax && data.fuel === data.fuelMax && log.length);
    assert.ok(sys.render(data).length > 1000);
  }
});

test('Traveller rules pages: worlds, jump and damage', () => {
  const ids = REFERENCES.traveller.map((p) => p.id);
  for (const id of ['tasks', 'combat', 'psionics', 'damage', 'worlds', 'jump']) assert.ok(ids.includes(id), id);
});

// ---------- Traveller Map import (made-up worlds in Traveller Map's tab-delimited format) ----------
const { fromSec, secUrl, sectorNames, subsectorNameFrom, hashOf } = await import('../shared/travellermap.js');
const SEC = [
  'Sector\tSS\tHex\tName\tUWP\tBases\tRemarks\tZone\tPBG\tAllegiance\tStars\t{Ix}\t(Ex)\t[Cx]\tNobility\tW\tRU',
  'Test\tC\t1711\tAlphaville\tA867A69-F\tNS\tHi Ht In Cp\t\t712\tImDd\tG2 V\t{ 4 }\t(F8E+5)\t[9C5F]\tBcCeF\t9\t5040',
  'Test\tC\t2012\tBorealis\tC560757-8\tW\tDe Ri\tA\t300\tImDd\tK0 V\t{ 1 }\t(A6A+2)\t[8A6A]\tB\t12\t3600',
  'Test\tC\t2420\tCindercrag\tX4??000-0\t\tBa\tR\t000\tNa\tM2 V\t{ -3 }\t(300-5)\t[0000]\t\t4\t0',
  'Test\tC\t9999\tNowhere\tnonsense\t\t\t\t\t\t\t\t\t\t\t\t',
].join('\n');

test('Traveller Map: a subsector from its tab-delimited list', () => {
  const sub = fromSec(SEC, { sector: 'Test', letter: 'C', name: 'Proving Ground' });
  assert.equal(sub.name, 'Proving Ground');
  assert.deepEqual(sub.source, { site: 'Traveller Map', url: 'https://travellermap.com', sector: 'Test', subsector: 'C' });
  assert.deepEqual(sub.worlds.map((w) => [w.hex, w.sectorHex, w.name]), [['0101', '1711', 'Alphaville'], ['0402', '2012', 'Borealis'], ['0810', '2420', 'Cindercrag']]);
  const [a, b, c] = sub.worlds;
  assert.equal(a.uwp, 'A867A69-F'); assert.deepEqual(a.bases, ['N', 'S']); assert.ok(a.gasGiant);
  assert.deepEqual(a.codes, ['Hi', 'Ht', 'In']); assert.equal(a.allegiance, 'ImDd'); assert.match(a.remarks, /Cp/);
  assert.deepEqual(b.bases, ['S']); assert.equal(b.zone, 'A'); assert.equal(b.gasGiant, false);
  assert.equal(c.uwp, 'X4??000-0'); assert.equal(c.zone, 'R'); assert.equal(c.atm, 0);
  for (const w of sub.worlds) assert.ok(describeWorld(w).length > 5);
  const notes = subsectorNotes(sub);
  assert.match(notes[0].body, /from \[Traveller Map\]\(https:\/\/travellermap.com\): Test, subsector C/);
  assert.match(notes.find((n) => n.title.startsWith('Alphaville')).body, /sector hex 1711[\s\S]*Allegiance:\*\* ImDd/);
  assert.doesNotMatch(notes.map((n) => n.body).join(), /Something odd/);
  assert.equal(fromSec(SEC, { sector: 'Test', letter: 'C' }).name, 'Test C');
  assert.equal(fromSec(SEC, { sector: 'Test', letter: 'C' }).seed, hashOf('Test/C'));
  assert.throws(() => fromSec(''), /nothing/);
  assert.throws(() => fromSec('<html>oops</html>\nmore'), /isn’t a subsector/);
});

test('Traveller Map: addresses, sector list and subsector names', () => {
  assert.equal(secUrl(' Spinward Marches ', 'C'), 'https://travellermap.com/api/sec?sector=Spinward+Marches&subsector=C&type=TabDelimited');
  assert.deepEqual(sectorNames({ Sectors: [{ Names: [{ Text: 'Zeta' }] }, { Names: [{ Text: 'Alpha' }] }, { Names: [] }, {}] }), ['Alpha', 'Zeta']);
  assert.deepEqual(sectorNames(null), []);
  assert.equal(subsectorNameFrom({ Subsectors: [{ Name: 'Proving Ground', Index: 'C' }] }, 'C'), 'Proving Ground');
  assert.equal(subsectorNameFrom({}, 'C'), '');
});
