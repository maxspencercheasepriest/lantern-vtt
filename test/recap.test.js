// "Previously on…": drafting a recap from what happened at the table (shared/recap.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRecap, sessionDays, defaultDay, cleanRecap, dayOf } from '../shared/recap.js';

const at = (day, h) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`).getTime();
const chat = [
  { kind: 'text', from: 'Portia', text: 'I am not going into that basement without a lantern.', ts: at('2026-12-03', 19), visibility: 'all', to: [] },
  { kind: 'roll', from: 'Ben', label: 'Spot Hidden', result: { total: 1, flags: ['crit'], parts: [] }, ts: at('2026-12-03', 20), visibility: 'all', to: [] },
  { kind: 'roll', from: 'Portia', label: 'Attack', result: { expr: '1d20+3', total: 23, flags: ['nat20'], parts: [{ type: 'dice', sides: 20, dice: [{ value: 20 }] }] }, ts: at('2026-12-03', 20), visibility: 'all', to: [] },
  { kind: 'roll', from: 'Flick', label: 'Secret', result: { total: 99, flags: ['fumble'], parts: [] }, ts: at('2026-12-03', 21), visibility: 'gm', to: [] },
  { kind: 'text', from: 'Ben', text: 'psst, only for the GM: I pocket the silver locket', ts: at('2026-12-03', 21), visibility: 'all', to: ['Flick'] },
  { kind: 'handout', from: 'Flick', image: '/uploads/abcdef0123456789.png', caption: 'The diary', ts: at('2026-12-03', 21), visibility: 'all', to: [] },
  { kind: 'text', from: 'Flick', text: 'Welcome back, everyone. Grab a drink.', ts: at('2026-12-10', 19), visibility: 'all', to: [] },
];
const sceneLog = [{ id: 'a', name: 'Corbitt House', at: at('2026-12-03', 19) }, { id: 'b', name: 'The Cellar', at: at('2026-12-03', 21) }];

test('recap: days, the session to recap, and what counts', () => {
  const days = sessionDays(chat, sceneLog);
  assert.deepEqual(days.map((d) => d.day), ['2026-12-10', '2026-12-03']);
  assert.equal(defaultDay(days, '2026-12-10'), '2026-12-03', 'a real session before today');
  const r = buildRecap({ day: '2026-12-03', chat, sceneLog, played: { Flick: { days: ['2026-12-03'], gm: true }, Portia: { days: ['2026-12-03'] } }, title: 'Hallow Lane' });
  assert.deepEqual(r.scenes, ['Corbitt House', 'The Cellar']);
  assert.equal(r.handouts[0].caption, 'The diary');
  assert.equal(r.moments.length, 2, 'the secret fumble is left out');
  assert.equal(r.best.total, 23);
  assert.ok(!r.said.some((x) => /locket/.test(x.text)), 'whispers stay secret');
  assert.ok(r.players.some((p) => p.name === 'Ben'), 'people who rolled were there');
  assert.match(r.markdown, /Corbitt House\*\* to \*\*The Cellar/);
  assert.match(r.markdown, /natural 20/);
});

test('recap: a saved recap is cleaned', () => {
  const c = cleanRecap({ day: '2026-12-03', text: 'x'.repeat(30000), published: 1, facts: { handouts: [{ image: 'javascript:alert(1)' }, { image: '/uploads/a.png', caption: 'ok' }], moments: [{ kind: 'weird', who: 'A', total: 'nope' }] } });
  assert.equal(c.text.length, 20000);
  assert.equal(c.published, true);
  assert.deepEqual(c.facts.handouts, [{ image: '/uploads/a.png', caption: 'ok' }]);
  assert.equal(c.facts.moments[0].kind, 'crit');
  assert.equal(c.facts.moments[0].total, null);
  assert.equal(cleanRecap({ day: 'tuesday' }), null);
  assert.equal(dayOf(at('2026-12-03', 23)), '2026-12-03');
});
