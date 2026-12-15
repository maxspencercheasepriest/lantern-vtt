// A sheet with only part of its data (a Roll20 import gives just name, picture
// and notes for most games) must still draw once the blank sheet fills the gaps.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= {};
globalThis.document ??= { addEventListener() {}, querySelector() { return null; } };
globalThis.localStorage ??= { getItem() { return null; }, setItem() {} };

const { SYSTEMS, systemFor } = await import('../public/js/systems.js');
const { fillMissing } = await import('../shared/npcsheet.js');

test('fillMissing keeps what is there and adds what is missing', () => {
  const out = fillMissing({ a: 1, b: { c: 2, d: 3 }, list: [1, 2] }, { a: 5, b: { c: 9 }, list: [] , extra: 'x' });
  assert.deepEqual(out, { a: 5, b: { c: 9, d: 3 }, list: [], extra: 'x' });
});

test('a partly filled sheet draws for every system', () => {
  const ids = Array.isArray(SYSTEMS) ? SYSTEMS.map((s) => s.id) : Object.keys(SYSTEMS);
  assert.ok(ids.length > 5);
  for (const id of ids) {
    const sys = systemFor(id);
    const data = fillMissing(sys.defaults({}), { name: 'Vass', portrait: null, notes: 'From Roll20' });
    assert.doesNotThrow(() => sys.render(data), id);
    assert.equal(data.name, 'Vass');
  }
});
