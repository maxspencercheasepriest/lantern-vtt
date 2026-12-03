// The phone companion's pure helpers (shared/phone.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phoneManifest, myCharacters, statusFor, hurtWord, hpField, adjustHp, alertFor, nextEntry } from '../shared/phone.js';

test('a manifest per game', () => {
  const m = phoneManifest('thaw', 'The Thaw');
  assert.equal(m.start_url, '/phone?room=thaw');
  assert.equal(m.name, 'The Thaw · Lantern');
  assert.ok(m.short_name.length <= 12);
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  assert.equal(phoneManifest().start_url, '/phone');
});

test('which characters are mine', () => {
  const sheets = [{ id: 'a', owner: 'Ada' }, { id: 'b', owner: 'Bo' }, { id: 'c', owner: '' }];
  assert.deepEqual(myCharacters(sheets, 'Ada').map((s) => s.id), ['a']);
  assert.deepEqual(myCharacters(sheets, 'Keeper', true).map((s) => s.id), ['c'], 'a GM with none of their own gets the GM-only sheets');
  assert.deepEqual(myCharacters(sheets, 'Nobody'), []);
});

test('status: HP from the sheet, conditions and turn from combat', () => {
  const sheet = { id: 's1', owner: 'Ada', data: { name: 'Ada Lovelace', hp: 7, hpMax: 12 } };
  const scene = { tokens: [{ id: 't1', sheetId: 's1', image: '/uploads/x.png', bar: { cur: 7, max: 12 } }] };
  const combat = { active: true, round: 2, turn: 1, entries: [
    { id: 'e0', name: 'Ghoul', side: 'npc' },
    { id: 'e1', name: 'Ada', tokenId: 't1', side: 'pc', init: 14, hp: { cur: 7, max: 12, temp: 3 }, conditions: [{ name: 'Poisoned', rounds: 2 }] },
    { id: 'e2', name: 'Bo', side: 'pc' },
  ] };
  const st = statusFor({ sheet, scene, combat, me: 'Ada', sheetBar: { cur: 7, max: 12 } });
  assert.deepEqual(st.bar, { cur: 7, max: 12 });
  assert.equal(st.temp, 3);
  assert.deepEqual(st.conditions, [{ name: 'Poisoned', rounds: 2 }]);
  assert.equal(st.myTurn, true);
  assert.equal(st.upNext, false);
  assert.equal(st.init, 14);
  assert.equal(st.image, '/uploads/x.png');
  assert.equal(nextEntry(combat).id, 'e2');
  const later = statusFor({ sheet, scene, combat: { ...combat, turn: 0 }, me: 'Ada' });
  assert.equal(later.myTurn, false);
  assert.equal(later.upNext, true);
  assert.deepEqual(later.bar, { cur: 7, max: 12 }, 'falls back to the combat entry');
  const calm = statusFor({ sheet, scene: { tokens: [] }, combat: { active: false, entries: [] }, me: 'Ada' });
  assert.equal(calm.inCombat, false);
  assert.equal(calm.bar, null);
});

test('hurt words, HP buttons', () => {
  assert.equal(hurtWord({ cur: 12, max: 12 }), 'Healthy');
  assert.equal(hurtWord({ cur: 3, max: 12 }), 'Critical');
  assert.equal(hurtWord({ cur: 0, max: 12 }), 'Down');
  assert.deepEqual(hpField({ hp: 5, hpMax: 9 }), { path: 'hp', max: 9 });
  assert.equal(hpField({ wounds: 1 }), null, 'wounds and boxes are changed on the sheet');
  assert.equal(hpField({ hp: '' }), null);
  const d = { hp: 5, other: { a: 1 } };
  assert.equal(adjustHp(d, 10, { max: 9 }).hp, 9);
  assert.equal(adjustHp(d, -9).hp, 0);
  assert.equal(adjustHp(d, -9, { floor: -99 }).hp, -4);
  assert.equal(d.hp, 5, 'the original is untouched');
});

test('what buzzes the phone', () => {
  assert.equal(alertFor({ kind: 'handout', from: 'GM', caption: 'Map' }, 'Ada').kind, 'handout');
  assert.equal(alertFor({ kind: 'text', from: 'Bo', text: 'psst', visibility: 'whisper', to: ['Ada'] }, 'Ada').kind, 'chat');
  assert.equal(alertFor({ kind: 'text', from: 'Bo', text: 'hi', visibility: 'all' }, 'Ada'), null);
  assert.equal(alertFor({ kind: 'handout', from: 'Ada' }, 'Ada'), null, 'not your own');
});
