// Traveller life path builder (shared/travlifepath.js): driven with made-up rolls and choices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { newLife, nextStep, apply, toSheet, LIFE, HOMEWORLDS, EVENTS, MISHAPS, DRAFT, MAX_TERMS, tablesFor } from '../shared/travlifepath.js';
import { CAREERS, SK } from '../shared/travnpc.js';

globalThis.window ??= {};
globalThis.document ??= { addEventListener() {}, querySelector() { return null; } };
const T = globalThis.Traveller = createRequire(import.meta.url)('../public/js/lib/traveller.js');
const { SYSTEMS } = await import('../public/js/systems.js');

function seeded(seed) {
  let s = seed >>> 0 || 1;
  return (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return 1 + Math.floor((s / 4294967296) * n); };
}
/** Play a whole life: answer(need) can override; otherwise random rolls and choices. */
function play(rnd, answer = () => undefined) {
  const s = newLife();
  for (let need = nextStep(s), n = 0; need.kind !== 'done'; need = nextStep(s), n++) {
    assert.ok(n < 400, `stuck at ${s.phase}`);
    let a = answer(need, s);
    if (a === undefined) {
      if (need.kind === 'roll') { const [k, d] = need.dice.split('d').map(Number); a = need.dm; for (let i = 0; i < k; i++) a += rnd(d); }
      else { assert.ok(need.options.length, `no options at ${s.phase}`); a = need.options[rnd(need.options.length) - 1][0]; }
    }
    apply(s, a);
    JSON.parse(JSON.stringify(s)); // stays plain JSON, so it can be saved part-way
  }
  return s;
}

test('every career has its rolls and three skill tables of real skills', () => {
  assert.deepEqual(Object.keys(LIFE).sort(), Object.keys(CAREERS).sort());
  for (const id of Object.keys(LIFE)) {
    const t = tablesFor(id);
    for (const table of Object.values(t)) {
      assert.equal(table.rows.length, 6, id);
      for (const r of table.rows) assert.ok(/^\+1 (STR|DEX|END|INT|EDU|SOC)$/.test(r) || T.SKILLS.some(([k]) => k === r), `${id}: ${r}`);
    }
  }
  for (const h of Object.values(HOMEWORLDS)) for (const k of h.skills) assert.ok(SK[k], k);
  for (const d of DRAFT) assert.ok(LIFE[d]);
  assert.equal(EVENTS.length, 11); assert.equal(MISHAPS.length, 6);
});

test('hundreds of random lives all finish and make a sheet that renders', () => {
  const rnd = seeded(5);
  for (let i = 0; i < 300; i++) {
    const s = play(rnd);
    assert.equal(s.phase, 'done');
    assert.ok(s.terms >= 1 && s.terms <= MAX_TERMS, `terms ${s.terms}`);
    assert.equal(s.age, 18 + 4 * s.terms);
    const d = toSheet(s, { ...SYSTEMS.traveller.defaults(), name: 'Test' });
    assert.equal(d.name, 'Test');
    for (const sk of d.skills) assert.equal(sk.char, T.defaultCharFor(sk.name), sk.name);
    assert.doesNotThrow(() => SYSTEMS.traveller.render(d));
    assert.match(d.notes, /Life so far/);
  }
});

test('a lucky pirate: joins, survives, gets promoted and musters out', () => {
  const picks = { 'Where did you grow up?': 'belt', 'Pick a career': 'pirate' };
  const s = play(seeded(9), (need, st) => {
    if (need.kind === 'roll') return need.label === 'What happened this term' ? 7 : need.label.startsWith('Ageing') ? 5 : need.dice === '1d6' ? 2 : 12;
    if (picks[need.label]) return picks[need.label];
    if (need.label.startsWith('Background')) return need.options[0][0];
    if (need.label.includes('skill table')) return 'service';
    if (need.label === 'Another term?') return st.terms < 3 ? 'stay' : 'leave';
    if (need.label.startsWith('Mustering')) return need.options.some((o) => o[0] === 'cash') ? 'cash' : 'benefit';
    if (need.label === 'What next?') return 'done';
    return undefined;
  });
  const c = s.careers[0];
  assert.equal(c.id, 'pirate'); assert.equal(c.terms, 3); assert.equal(c.rank, 3);
  assert.equal(s.age, 30);
  // 3 terms + 1 for rank 3 = 4 rolls, but only 3 may be cash, so the fourth is a benefit
  assert.equal(s.cashRolls, 3);
  assert.ok(s.cash > 0);
  const d = toSheet(s);
  assert.match(d.career, /^Pirate: Bosun \(3 terms\)/);
  assert.ok(d.skills.find((x) => x.name === 'Vacc Suit').level >= 3); // every skill roll was a 2: the service table's Vacc Suit
});

test('turned down: drift or take the draft (once); a mishap ends the career', () => {
  const s = newLife();
  for (let i = 0; i < 6; i++) apply(s, 7);
  apply(s, 'city'); while (s.phase === 'background') apply(s, nextStep(s).options[0][0]);
  apply(s, 'noble'); apply(s, 2); // SOC 7: no chance
  assert.equal(s.phase, 'rejected');
  assert.deepEqual(nextStep(s).options.map((o) => o[0]), ['drifter', 'draft']);
  apply(s, 'draft'); apply(s, 2);
  assert.equal(s.careers[0].id, 'marine');
  assert.throws(() => apply(s, 'nonsense'), /Pick one/);
  apply(s, 'service'); apply(s, 1); apply(s, 2); // survival fails
  assert.equal(s.phase, 'mishap');
  apply(s, 1);
  assert.equal(s.chars.STR, 6);
  assert.deepEqual(nextStep(s).options.map((o) => o[0]), ['leave']);
  apply(s, 'leave');
  assert.equal(s.phase, 'next'); // the mishap term earns no benefits
  apply(s, 'career');
  const opts = nextStep(s).options.map((o) => o[0]);
  assert.ok(!opts.includes('noble') && !opts.includes('marine') && opts.includes('drifter'));
});
