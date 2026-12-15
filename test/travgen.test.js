// Traveller NPC generator (shared/travnpc.js) and encounters (shared/travencounter.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { CAREERS, CAREER_IDS, EXPERIENCE, EXPERIENCE_IDS, WEAPONS, generateNpc, generateNpcs, uppOf } from '../shared/travnpc.js';
import { ENCOUNTERS, PLACES, REACTIONS, reactionFor, rollEncounter, encounterTables } from '../shared/travencounter.js';
import { builtinTables } from '../shared/gmlib/index.js';
import { finder, tableRefs } from '../shared/gmtables.js';
import { mergeSheet } from '../shared/npcsheet.js';
import { cardFacts } from '../shared/cards.js';

globalThis.window ??= {};
globalThis.document ??= { addEventListener() {}, querySelector() { return null; } };
const T = globalThis.Traveller = createRequire(import.meta.url)('../public/js/lib/traveller.js');
const { SYSTEMS } = await import('../public/js/systems.js');

function seeded(seed) {
  let s = seed >>> 0 || 1;
  return (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return 1 + Math.floor((s / 4294967296) * n); };
}

test('every career and experience makes a usable Traveller sheet', () => {
  const rnd = seeded(7);
  for (const career of CAREER_IDS) for (const experience of EXPERIENCE_IDS) for (let i = 0; i < 5; i++) {
    const n = generateNpc({ career, experience, rnd });
    const c = CAREERS[career], exp = EXPERIENCE[experience];
    assert.equal(n.career, career); assert.equal(n.experience, experience); assert.equal(n.system, 'traveller');
    assert.match(n.group, /^Generated\//);
    assert.match(n.upp, /^[0-9A-F]{6}$/);
    assert.equal(n.upp, uppOf(n.data.chars));
    for (const k of ['STR', 'DEX', 'END', 'INT', 'EDU', 'SOC']) assert.ok(n.data.chars[k].max >= 2 && n.data.chars[k].max <= 15, `${career} ${k}`);
    if (c.soc) assert.ok(n.data.chars.SOC.max >= c.soc[0]);
    // every skill is a real Traveller skill, rolled with its usual characteristic, within the experience's cap
    for (const s of n.data.skills) {
      assert.ok(s.level <= exp.cap, `${career} ${s.name} ${s.level}`);
      if (s.name === 'Jack-of-all-Trades') continue;
      assert.ok(T.SKILLS.some(([k]) => k === s.name), `unknown skill ${s.name}`);
      assert.equal(s.char, T.defaultCharFor(s.name), s.name);
    }
    // the career's first core skill is always there and trained
    assert.ok(n.data.skills.find((s) => s.name && s.level >= 1));
    for (const w of n.data.weapons) assert.ok(WEAPONS[w.name] && w.damage && w.skill, w.name);
    assert.ok(n.data.career.startsWith(c.name));
    // it merges onto a blank sheet, draws, and has card facts
    const sheet = mergeSheet(SYSTEMS.traveller.defaults(), n.data);
    assert.ok(SYSTEMS.traveller.render(sheet).includes(n.name.replace(/"/g, '&quot;')));
    assert.ok(cardFacts('traveller', sheet).stats.length);
  }
});

test('careers favour their own characteristics and skills', () => {
  const rnd = seeded(42);
  const avg = (career, k) => { let t = 0; for (let i = 0; i < 200; i++) t += generateNpc({ career, experience: 'regular', rnd }).data.chars[k].max; return t / 200; };
  assert.ok(avg('pirate', 'DEX') > avg('pirate', 'SOC') + 3);
  assert.ok(avg('scientist', 'EDU') > avg('scientist', 'STR') + 3);
  const pilot = generateNpc({ career: 'pilot', experience: 'veteran', rnd });
  assert.ok(pilot.data.skills.some((s) => s.name === 'Pilot (Spacecraft)' && s.level >= 1));
  const trader = generateNpc({ career: 'trader', experience: 'elite', rnd });
  assert.ok(trader.data.skills.some((s) => s.name === 'Broker' && s.level >= 1));
  assert.equal(generateNpcs(4, { career: 'soldier', rnd }).length, 4);
  assert.ok(CAREER_IDS.includes(generateNpc({ rnd }).career)); // random career
  assert.throws(() => generateNpc({}), /dice/);
});

test('encounter tables: every row, real careers, and the Library copies', async () => {
  const lib = builtinTables('traveller');
  const find = finder(lib);
  for (const p of PLACES) {
    const e = ENCOUNTERS[p];
    assert.deepEqual(e.rows.map((r) => r[0]), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], p);
    for (const r of e.rows) for (const [career] of r.slice(2)) assert.ok(career === 'random' || CAREERS[career], career);
    // the Library has the same table, with {n} turned into dice, and its {@refs} all resolve
    const t = lib.find((x) => x.name === e.name);
    assert.ok(t, e.name);
    assert.ok(!t.rows.some((r) => r.text.includes('{n}')));
    for (const ref of tableRefs(t)) assert.ok(find(ref), `${e.name} → ${ref}`);
  }
  assert.equal(encounterTables().length, PLACES.length);
  const reaction = lib.find((x) => x.name === 'Encounter reaction');
  for (let n = 2; n <= 12; n++) assert.ok(reaction.rows.find((r) => r.min <= n && n <= r.max), `reaction ${n}`);
  assert.equal(reactionFor(2), REACTIONS[0][1]); assert.equal(reactionFor(12), REACTIONS.at(-1)[1]);
});

test('rolling an encounter fills in counts, nested tables and who turns up', async () => {
  const find = finder(builtinTables('traveller'));
  const rnd = seeded(3);
  for (const p of PLACES) for (let i = 0; i < 40; i++) {
    const e = await rollEncounter(p, { rnd, find, dm: (i % 5) - 2 });
    assert.ok(e.total >= 2 && e.total <= 12);
    assert.ok(!/\{[^}]*\}/.test(e.text), e.text); // no {n}, {1d6} or {@Table} left
    assert.ok(!e.text.includes('[no table'), e.text);
    for (const who of e.people) assert.ok(who.count >= 1 && who.label);
    assert.equal(!!e.reaction, e.people.length > 0);
  }
  // a big DM can't go past the ends of the table
  const low = await rollEncounter('space', { rnd: () => 1, find, dm: -4 });
  assert.equal(low.total, 2); assert.match(low.text, /Pirates/);
  assert.equal(low.people[0].career, 'pirate'); assert.ok(low.text.includes(`(${low.people[0].count} raiders)`));
  const high = await rollEncounter('space', { rnd: () => 6, find, dm: 2 });
  assert.equal(high.total, 12);
  await assert.rejects(rollEncounter('nowhere', { rnd }), /No such/);
});

test('crowds are never elite; named leaders keep theirs', async () => {
  const rnd = seeded(11);
  for (let i = 0; i < 200; i++) assert.notEqual(generateNpc({ career: 'pirate', experience: 'mixed', rnd }).experience, 'elite');
  const find = finder(builtinTables('traveller'));
  const e = await rollEncounter('space', { rnd: () => 1, find, dm: -4 });
  assert.equal(e.people[0].experience, 'mixed'); // the raiders
  assert.equal(e.people[1].experience, 'elite'); // their captain
});
