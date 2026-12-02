import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseRows, rowsToText, cleanTable, rollTable, rowFor, tableDie, finder, tableRefs } from '../shared/gmtables.js';
import { mergeSheet, monsterSheet, rollHitDice } from '../shared/npcsheet.js';
import { allBuiltinTables, builtinTables, builtinNpcs, builtinTable, GM_SYSTEMS, sheetSystemOf } from '../shared/gmlib/index.js';

// systems.js expects a browser; a bare window/document is enough for defaults()
globalThis.window ??= { location: { origin: 'http://localhost' }, addEventListener() {} };
globalThis.document ??= { addEventListener() {}, querySelector: () => null };
const { SYSTEMS } = await import('../public/js/systems.js');

const fixed = (...seq) => { let i = 0; return async (sides) => Math.min(sides, seq[i++ % seq.length]); };

test('parseRows reads ranges, single numbers and plain lines', () => {
  assert.deepEqual(parseRows('1-3 Wolves\n4 | Bandits\n5. A storm'), [
    { min: 1, max: 3, text: 'Wolves' }, { min: 4, max: 4, text: 'Bandits' }, { min: 5, max: 5, text: 'A storm' }]);
  assert.deepEqual(parseRows('Apple\n\nPear\nPlum').map((r) => [r.min, r.text]), [[1, 'Apple'], [2, 'Pear'], [3, 'Plum']]);
  // a list where only one line happens to start with a number isn't a range table
  assert.deepEqual(parseRows('3 blind mice\nA cat\nA dog').map((r) => r.min), [1, 2, 3]);
  const rows = parseRows('2 Snake eyes\n3-11 Middling\n12 Boxcars');
  assert.deepEqual(parseRows(rowsToText(rows)), rows);
});

test('cleanTable checks names, rows and dice', () => {
  assert.throws(() => cleanTable({ name: '', rows: ['a'] }), /name/);
  assert.throws(() => cleanTable({ name: 'T', rows: [] }), /row/);
  assert.throws(() => cleanTable({ name: 'T', rows: ['a'], die: 'banana' }), /dice/);
  const t = cleanTable({ name: 'T', rows: ['a', 'b', 'c'] });
  assert.equal(tableDie(t), 'd3');
  assert.equal(cleanTable({ name: 'T', rows: [[2, 'x'], [3, 12, 'y']], die: '2D6' }).die, '2d6');
});

test('rowFor falls back across gaps', () => {
  const t = cleanTable({ name: 'T', rows: [[1, 2, 'low'], [5, 6, 'high']] });
  assert.equal(rowFor(t, 3).text, 'low');
  assert.equal(rowFor(t, 6).text, 'high');
  assert.equal(rowFor(t, 0).text, 'low');
});

test('rollTable rolls inline dice and nested tables', async () => {
  const inner = cleanTable({ name: 'Colour', rows: ['red', 'blue'] });
  const outer = cleanTable({ name: 'Thing', rows: ['{2d6} {@colour} hats', 'a {@Missing}'] });
  const find = finder([inner]);
  const r = await rollTable(outer, { roll: fixed(1, 3, 4, 2), find });
  assert.equal(r.total, 1);
  assert.equal(r.text, '7 blue hats');
  assert.equal(r.steps.length, 1);
  const r2 = await rollTable(outer, { roll: fixed(2), find });
  assert.equal(r2.text, 'a [no table "Missing"]');
  // loops stop at the depth limit instead of running forever
  const loop = cleanTable({ name: 'Loop', rows: ['again {@Loop}'] });
  const r3 = await rollTable(loop, { roll: fixed(1), find: finder([loop]) });
  assert.match(r3.text, /\[Loop\]$/);
});

test('every built-in table is valid and its {@references} exist', async () => {
  const all = allBuiltinTables();
  assert.ok(all.length > 40);
  assert.equal(new Set(all.map((t) => t.id)).size, all.length, 'ids are unique');
  for (const sys of GM_SYSTEMS) {
    const list = builtinTables(sys);
    assert.ok(list.some((t) => t.system === sys), `${sys} has its own tables`);
    const find = finder(list);
    for (const t of list) {
      for (const ref of tableRefs(t)) assert.ok(find(ref), `${t.name} → ${ref}`);
      const top = Math.max(...t.rows.map((r) => r.max));
      if (t.die && !/^\d*d\d+$/.test(t.die)) continue;
      const m = /^(\d*)d(\d+)$/.exec(tableDie(t));
      assert.ok((+m[1] || 1) * +m[2] >= top || top === 1, `${t.name}: ${t.die} can reach ${top}`);
      const r = await rollTable(t, { roll: async (s) => 1 + Math.floor(Math.random() * s), find });
      assert.doesNotMatch(r.text, /\{|\[no table/, `${t.name} rolled "${r.text}"`);
    }
  }
  assert.equal(builtinTable('any:reaction').die, '2d6');
});

test('built-in NPCs merge onto each system\'s sheet', () => {
  const monsters = JSON.parse(fs.readFileSync(new URL('../public/rules/dnd5e/monsters.json', import.meta.url)));
  for (const sys of GM_SYSTEMS) {
    const list = builtinNpcs(sys);
    assert.ok(list.length >= (['lasers', 'honeyheist', 'risus'].includes(sys) ? 5 : 10), `${sys} has NPCs`);
    assert.ok(list.some((n) => /Baddies/.test(n.group)), `${sys} has baddies`);
    assert.equal(new Set(list.map((n) => n.id)).size, list.length, `${sys} ids are unique`);
    // a setting's pack makes sheets of its system, from that setting's template
    const sheetSys = sheetSystemOf(sys);
    const defaults = SYSTEMS[sheetSys].defaults({ setting: sys });
    for (const n of list) {
      assert.equal(n.system, sheetSys, `${sys} ${n.name} is a ${sheetSys} sheet`);
      const data = n.srd ? monsterSheet(monsters.find((m) => m.id === n.srd) || assert.fail(`no SRD ${n.srd}`)) : n.data;
      const sheet = mergeSheet(defaults, data);
      for (const k of Object.keys(data)) assert.ok(k in defaults, `${sys} ${n.name}: unknown field ${k}`);
      // the sheet renders, and every roll button builds a roll
      const html = SYSTEMS[sheetSys].render(sheet);
      for (const [, kind, arg] of html.matchAll(/data-roll="([a-z]+):([^"]*)"/g)) {
        const a = /^\d+$/.test(arg) ? +arg : arg;
        if (['develop', 'death', 'hitdie'].includes(kind)) continue;
        const parts = kind === 'skill' && sheetSys === 'tftl' ? arg.split(':') : null;
        const r = parts ? SYSTEMS[sheetSys].roll(kind, parts[1] ? `${parts[0]}:${parts[1]}` : arg, sheet) : SYSTEMS[sheetSys].roll(kind, a, sheet);
        if (r) assert.ok(r.expr || r.action || r.error, `${sys} ${n.name} ${kind}:${arg}`);
      }
    }
  }
});

test('mergeSheet updates and adds rows by name', () => {
  const d = { skills: [{ name: 'Dodge', value: 25 }, { name: 'Listen', value: 20 }], chars: { STR: 50, DEX: 50 }, weapons: [{ name: 'Fist' }] };
  const out = mergeSheet(d, { skills: { listen: 60, 'Firearms (SMG)': { value: 40 } }, chars: { STR: 70 }, weapons: [{ name: 'Knife' }] });
  assert.deepEqual(out.skills, [{ name: 'Dodge', value: 25 }, { name: 'Listen', value: 60 }, { name: 'Firearms (SMG)', value: 40 }]);
  assert.deepEqual(out.chars, { STR: 70, DEX: 50 });
  assert.deepEqual(out.weapons, [{ name: 'Knife' }]);
  assert.equal(d.skills[1].value, 20, 'defaults untouched');
});

test('monsterSheet matches the SRD stat block', () => {
  const monsters = JSON.parse(fs.readFileSync(new URL('../public/rules/dnd5e/monsters.json', import.meta.url)));
  const cap = monsterSheet(monsters.find((m) => m.id === 'bandit-captain'));
  assert.equal(cap.hp, 65); assert.equal(cap.ac, 15); assert.equal(cap.level, 1);
  const sheet = mergeSheet(SYSTEMS.dnd5e.defaults(), cap);
  const atk = SYSTEMS.dnd5e.roll('attack', 0, sheet);
  assert.equal(atk.expr, '1d20+5');
  assert.equal(SYSTEMS.dnd5e.roll('damage', 0, sheet).expr, '1d6+3');
  assert.equal(SYSTEMS.dnd5e.roll('save', 'DEX', sheet).expr, '1d20+5');
  assert.equal(SYSTEMS.dnd5e.roll('skill', 'Athletics', sheet).expr, '1d20+4');
  // every SRD creature converts and its attacks keep the stat block's bonus
  for (const m of monsters) {
    const s = mergeSheet(SYSTEMS.dnd5e.defaults(), monsterSheet(m));
    const withAtk = m.actions.filter((a) => Number.isFinite(a.bonus) && a.dmg?.length);
    withAtk.forEach((a, i) => {
      const e = SYSTEMS.dnd5e.roll('attack', i, s).expr;
      assert.equal(e, a.bonus ? `1d20${a.bonus > 0 ? '+' : ''}${a.bonus}` : '1d20', `${m.name} ${a.name}`);
    });
  }
  assert.equal(rollHitDice('2d8+2', () => 1), 4);
  assert.equal(rollHitDice('nope', () => 1), null);
});
