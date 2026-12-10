// The device API's pure parts (devices.js): webhooks, views, and the hub's streams and webhook queue.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { cleanWebhooks, rollView, combatView, partyView, clocksView, DeviceHub } from '../devices.js';

test('webhooks: http(s) only, no repeats, five at most', () => {
  assert.deepEqual(cleanWebhooks(['http://ha.local:8123/api/webhook/x', ' http://ha.local:8123/api/webhook/x ', '']).length, 1);
  assert.throws(() => cleanWebhooks(['ftp://nope']), /http/);
  assert.throws(() => cleanWebhooks(['not a url']), /web address/);
  assert.equal(cleanWebhooks(Array.from({ length: 9 }, (_, i) => `https://e.com/${i}`)).length, 5);
  assert.deepEqual(cleanWebhooks([{ url: 'https://e.com/a', types: ['roll', 'evil'] }])[0].types, ['roll']);
});

test('views: only what players can see', () => {
  const r = rollView({ from: 'Portia', label: 'Attack', result: { expr: '1d20+3', total: 23, flags: ['nat20'] }, source: 'godice' });
  assert.deepEqual(r, { who: 'Portia', label: 'Attack', expr: '1d20+3', total: 23, successes: false, crit: true, fumble: false, natural: 20, source: 'godice' });
  const c = combatView({ active: true, round: 2, turn: 1, entries: [{ name: 'Ogre', side: 'npc', init: 15, hp: null, status: 'Wounded' }, { name: 'Portia', side: 'pc', init: 12, hp: { cur: 7, max: 12 } }] });
  assert.equal(c.turn, 'Portia');
  assert.equal(c.order[0].hp, null);
  assert.deepEqual(c.order[1].hp, { cur: 7, max: 12 });
  const party = partyView({ tokens: [{ label: 'Portia', owners: ['Portia'], bar: { cur: 3, max: 12 } }, { label: 'Ghost', owners: ['Portia'], hidden: true }, { label: 'Ogre', owners: [] }] });
  assert.deepEqual(party.map((p) => p.name), ['Portia']);
  assert.deepEqual(clocksView([{ name: 'Alarm', filled: 2, size: 6 }, { name: 'Secret', filled: 1, size: 4, secret: true }]), [{ name: 'Alarm', filled: 2, size: 6 }]);
});

class FakeRes extends EventEmitter {
  constructor() { super(); this.out = ''; }
  writeHead() {} write(s) { this.out += s; } end() { this.ended = true; }
}

test('hub: streams get events, unchanged views are skipped, webhooks are posted in order', async () => {
  const posts = [];
  const hub = new DeviceHub({ fetchImpl: async (url, o) => { posts.push([url, JSON.parse(o.body).type]); return { ok: true }; } });
  const room = { id: 'g', webhooks: [{ url: 'http://ha/x', types: [] }, { url: 'http://ha/rolls', types: ['roll'] }] };
  const res = new FakeRes();
  hub.attach('g', res, { level: 'listen' });
  assert.match(res.out, /"type":"hello"/);
  hub.emit(room, 'roll', { roll: { total: 20 } });
  hub.changed(room, 'party', [{ name: 'A' }]);
  hub.changed(room, 'party', [{ name: 'A' }]); // same: not sent again
  hub.changed(room, 'party', [{ name: 'B' }]);
  await Promise.all([...hub.queue.values()]);
  assert.equal((res.out.match(/"type":"party"/g) || []).length, 2);
  assert.deepEqual(posts, [['http://ha/x', 'roll'], ['http://ha/rolls', 'roll'], ['http://ha/x', 'party'], ['http://ha/x', 'party']]);
  res.emit('close');
  assert.equal(hub.listeners('g'), 0);
});
