// The newer games: Fate dice, 2d20 rolls and challenge dice, settings, their sheets and card facts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rollExpression, parse, diceNeeded, sanitizeResult, FATE_FACE, CD_FACE } from '../shared/dice.js';
import { diceForResult, faceText } from '../shared/dice3d.js';
import { SETTINGS, settingsFor, okSetting } from '../shared/settings.js';
import { cardFacts } from '../shared/cards.js';
import { RULESETS, rollInitiative, freshCombat, newEntry } from '../campaign.js';

globalThis.window ??= {};
globalThis.document ??= { addEventListener() {}, querySelector() { return null; } };
const { SYSTEMS } = await import('../public/js/systems.js');
const { RULESET_INFO, REFERENCES } = await import('../public/rules/references.js');

// a roller that plays back fixed faces
const faces = (...v) => { let i = 0; return async () => v[i++ % v.length]; };

test('Fate dice: 4dF reads d6s as −, blank, +', async () => {
  const r = await rollExpression('4df+2', faces(1, 3, 5, 6));
  assert.equal(r.total, -1 + 0 + 1 + 1 + 2);
  assert.deepEqual(r.parts[0].dice.map((d) => d.value), [-1, 0, 1, 1]);
  assert.deepEqual(diceNeeded(parse('4df')), [6, 6, 6, 6]);
  assert.equal(parse('df').terms[0].count, 4, 'a bare dF means four of them');
  assert.deepEqual(FATE_FACE.slice(1), [-1, -1, 0, 0, 1, 1]);
  // 3D dice show symbols for the d6 faces
  assert.deepEqual(diceForResult(r).map((d) => d.kind), ['fate', 'fate', 'fate', 'fate']);
  assert.equal(faceText('fate', 6, 1), '−');
  assert.equal(faceText('fate', 6, 6), '+');
});

test('2d20: successes under the target, a focus doubles, complications at the top', async () => {
  let r = await rollExpression('2d20u12f3', faces(3, 13));
  assert.equal(r.total, 2, 'a die under the focus is two');
  assert.equal(r.mode, 'successes');
  r = await rollExpression('3d20u12f1', faces(1, 12, 20));
  assert.equal(r.total, 3, '1 = two, 12 = one, 20 = none');
  assert.equal(r.parts[0].complications, 1);
  assert.ok(r.flags.includes('complication'));
  r = await rollExpression('2d20u15c19', faces(19, 5));
  assert.equal(r.total, 1);
  assert.equal(r.parts[0].complications, 1, '19 counts with c19');
  assert.throws(() => parse('2d20f3'), /target/);
  assert.throws(() => parse('2d20u12s6'), /mixed/);
  const clean = sanitizeResult(JSON.parse(JSON.stringify(r)));
  assert.equal(clean.parts[0].under, 15);
  assert.equal(clean.parts[0].complications, 1);
  assert.equal(clean.parts[0].dice[0].comp, true);
});

test('challenge dice: 1, 2, 0, 0, 1+Effect, 1+Effect', async () => {
  const r = await rollExpression('6cd', faces(1, 2, 3, 4, 5, 6));
  assert.equal(r.total, 1 + 2 + 0 + 0 + 1 + 1);
  assert.equal(r.parts[0].effects, 2);
  assert.ok(r.flags.includes('effect'));
  assert.deepEqual(CD_FACE.slice(1), [1, 2, 0, 0, 1, 1]);
  assert.equal(sanitizeResult(r).parts[0].type, 'cd');
});

test('settings belong to a system; aliases pick their own ruleset', () => {
  for (const [id, s] of Object.entries(SETTINGS)) {
    assert.ok(RULESETS[s.system] || s.system === 'yze', `${id}: system ${s.system}`);
    if (s.ruleset) assert.ok(RULESETS[s.ruleset], `${id}: ruleset ${s.ruleset}`);
    if (!s.ruleset) assert.ok(REFERENCES[`set:${id}`], `${id} has a quick reference page`);
  }
  assert.deepEqual(settingsFor('swade').map((s) => s.id), ['deadlands', 'achtung-sw']);
  assert.ok(okSetting('swade', 'deadlands'));
  assert.ok(!okSetting('fate', 'deadlands'));
  assert.ok(!okSetting('yze', 'tftl'), 'Tales from the Loop is picked as a ruleset');
});

test('every new game: a ruleset, an info line, a reference, a sheet that renders and rolls, card facts', () => {
  for (const id of ['fate', 'yze', '2d20', 'fitd', 'lasers', 'honeyheist', 'risus']) {
    assert.ok(RULESETS[id], `${id} ruleset`);
    assert.ok(RULESET_INFO[id], `${id} info`);
    assert.ok(REFERENCES[id]?.length, `${id} reference`);
    const sys = SYSTEMS[id];
    for (const setting of [null, ...settingsFor(id).map((s) => s.id)]) {
      const d = sys.defaults({ setting });
      const html = sys.render(d);
      let rolls = 0;
      for (const [, kind, arg] of html.matchAll(/data-roll="([a-z0-9]+)(?::([^"]*))?"/g)) {
        const r = sys.roll(kind, /^\d+$/.test(arg) ? +arg : arg, d, () => {});
        if (r?.expr) { rolls++; assert.doesNotThrow(() => parse(r.expr), `${id} ${kind}:${arg} → ${r.expr}`); }
      }
      assert.ok(rolls > 0, `${id} ${setting || ''} has rolls`);
      const f = cardFacts(id, d);
      assert.ok(f.name && Array.isArray(f.stats));
      assert.ok(sys.bar === undefined || sys.bar(d) === null || Number.isFinite(sys.bar(d).max));
    }
  }
});

test('Vaesen-style sheets: conditions take dice from their attributes', () => {
  const sys = SYSTEMS.yze;
  const d = sys.defaults({ setting: 'vaesen' });
  assert.ok('Physique' in d.attrs && !('Strength' in d.attrs));
  d.attrs.Physique = 4; d.skills.find((s) => s.name === 'Force').level = 2;
  const force = d.skills.findIndex((s) => s.name === 'Force');
  assert.equal(sys.roll('skill', force, d).expr, '6d6s6');
  d.conditions.Exhausted = true; d.conditions.Angry = true;
  assert.equal(sys.roll('skill', force, d).expr, '5d6s6', 'Angry is mental, so only Exhausted counts');
  d.conditions.Broken = true;
  assert.ok(sys.roll('skill', force, d).error);
});

test('2d20 sheet: target, focus and complication range', () => {
  const sys = SYSTEMS['2d20'];
  const d = sys.defaults();
  d.attrs.Agility = 10; d.skills[3] = { name: 'Fighting', attr: 'Agility', level: 3, focus: 'Rifles' };
  assert.equal(sys.roll('skill', 3, d).expr, '2d20u13f1');
  d.useFocus = true; d.bought = 1; d.compRange = 2;
  assert.equal(sys.roll('skill', 3, d).expr, '3d20u13f3c19');
  assert.equal(sys.roll('damage', 0, d).expr, '4cd');
});

test('Fate and 2d20 initiative order by a stat; Year Zero deals cards', () => {
  for (const [rs, label] of [['fate', 'Notice'], ['2d20', 'Agility']]) {
    const c = freshCombat();
    c.entries.push(newEntry({ name: 'A', initMod: 2 }), newEntry({ name: 'B', initMod: 4 }));
    const lines = rollInitiative(c, rs, () => 1, { all: true });
    assert.equal(c.entries[0].name, 'B');
    assert.match(lines[0], new RegExp(label));
  }
  const c = freshCombat();
  c.entries.push(newEntry({ name: 'A' }), newEntry({ name: 'B' }));
  rollInitiative(c, 'yze', () => 1, { all: true });
  assert.ok(c.entries.every((e) => /^Card/.test(e.initLabel)));
});

test('Forged in the Dark: action dice keep the highest, zero dice the lowest of two; resist by attribute; crew engagement', () => {
  const sys = SYSTEMS.fitd;
  const d = sys.defaults();
  assert.equal(sys.roll('action', 'Prowl', d).expr, '2d6kl1', 'no dots = two dice, keep the lowest');
  assert.equal(sys.roll('action', 'Prowl', d).meta.check.target, 1);
  d.actions.Prowl = 2; d.bonus = 1;
  assert.equal(sys.roll('action', 'Prowl', d).expr, '3d6kh1');
  assert.match(sys.roll('action', 'Prowl', d).meta.note, /Risky · Standard effect · \+1d/);
  d.actions.Finesse = 1; d.actions.Hunt = 1;
  assert.equal(sys.roll('resist', 'Prowess', d).expr, '2d6kh1', 'Prowess = Finesse and Prowl have dots');
  assert.equal(sys.roll('resist', 'Resolve', d).expr, '2d6kl1');
  const crew = SYSTEMS.fitdcrew;
  const c = crew.defaults();
  c.engageDice = 3;
  assert.equal(crew.roll('engage', null, c).expr, '3d6kh1');
  assert.ok(cardFacts('fitdcrew', c).stats.length);
  assert.ok(REFERENCES.fitd.some((r) => /Creative Commons Attribution 3\.0/.test(r.text)), 'the SRD is credited');
});
