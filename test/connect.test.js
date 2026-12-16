// Lantern Connect's pure parts (shared/connect.js) and the server side's sending (connect.js) with a pretend Home Assistant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {
  cleanBase, cleanConnection, cleanRequest, cleanHook, cleanConnect, cleanSub, fillBody, fillText, matches, isPrivateAddress,
  haServices, haEntities, riskyCall, sampleEvent, TEMPLATES, KINDS, EVENTS,
} from '../shared/connect.js';
import { Connect, hookId } from '../connect.js';
import { cleanAction } from '../shared/cues.js';

test('addresses: http(s) only, no passwords in them, tidy', () => {
  assert.equal(cleanBase(' http://homeassistant.local:8123/ '), 'http://homeassistant.local:8123');
  assert.throws(() => cleanBase('ftp://x'), /http/);
  assert.throws(() => cleanBase('nope'), /web address/);
  assert.throws(() => cleanBase('https://me:pw@x.com'), /key box/);
  assert.throws(() => cleanBase(''), /Type the address/);
});

test('connections and requests are cleaned; a body must be JSON once filled', () => {
  const c = cleanConnection({ kind: 'ha', name: 'House', url: 'http://ha.local:8123', allowLocks: 'yes', secret: 'x' });
  assert.equal(c.kind, 'ha'); assert.equal(c.auth, 'bearer'); assert.equal(c.allowLocks, true); assert.equal(c.secret, undefined);
  assert.equal(cleanConnection({ kind: 'evil', url: 'https://x.com' }).kind, 'web');
  const r = cleanRequest({ name: 'Rolls', connection: c.id, method: 'post', path: '/api/events/lantern_roll', body: '{"t": {{roll.total}}}', on: [{ type: 'roll' }, { type: 'nope' }] }, {}, [c]);
  assert.equal(r.method, 'POST'); assert.equal(r.on.length, 1);
  assert.throws(() => cleanRequest({ connection: c.id, body: '{"t": }' }, {}, [c]), /JSON body/);
  assert.throws(() => cleanRequest({ connection: c.id, path: 'api' }, {}, [c]), /starts with \//);
  assert.throws(() => cleanRequest({ body: '' }, {}, []), /connection first/);
  assert.equal(cleanRequest({ connection: c.id, method: 'GET', body: '{"x":1}' }, {}, [c]).body, '');
  assert.deepEqual(cleanSub({ type: 'roll', field: 'roll.total', op: 'gt', value: 15 }), { type: 'roll', field: 'roll.total', op: 'gt', value: '15' });
  assert.equal(cleanSub({ type: 'roll', field: 'constructor.prototype', op: 'eq' }).field, 'constructor.prototype'); // a path, but valueAt only reads own properties
  const h = cleanHook({ name: 'Bell', action: { kind: 'chat' } }, { id: hookId() });
  assert.match(h.id, /^[a-f0-9]{32}$/); assert.match(h.action.text, /\{\{data\}\}/);
});

test('blanks: values stay values, text inside strings is escaped', () => {
  const ev = { roll: { who: 'Po"rtia', total: 25, crit: true }, list: [1, 2] };
  assert.deepEqual(fillBody('{"who": "{{roll.who}} rolled {{roll.total}}", "n": {{roll.total}}, "c": {{roll.crit}}, "l": {{list}}, "m": {{missing}}}', ev),
    { who: 'Po"rtia rolled 25', n: 25, c: true, l: [1, 2], m: null });
  assert.equal(fillBody('', ev), undefined);
  assert.equal(fillBody('"a \\" {{roll.total}}"', ev), 'a " 25');
  assert.equal(fillText('/api/states/{{roll.who}}', ev, encodeURIComponent), '/api/states/Po%22rtia');
  assert.equal(fillText('{{__proto__}}x{{roll.constructor}}', ev), 'x');
});

test('subscriptions match events by type and a field', () => {
  const ev = sampleEvent('roll');
  assert.ok(matches({ type: 'roll', op: 'any' }, ev));
  assert.ok(!matches({ type: 'scene', op: 'any' }, ev));
  assert.ok(matches({ type: 'roll', field: 'roll.total', op: 'gt', value: '20' }, ev));
  assert.ok(!matches({ type: 'roll', field: 'roll.total', op: 'lt', value: '20' }, ev));
  assert.ok(matches({ type: 'roll', field: 'roll.crit', op: 'yes' }, ev));
  assert.ok(matches({ type: 'roll', field: 'roll.who', op: 'eq', value: 'portia' }, ev));
  assert.ok(matches({ type: 'roll', field: 'roll.label', op: 'has', value: 'tack' }, ev));
});

test('the network guard knows local addresses', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.20', '172.16.0.1', '172.31.9.9', '169.254.169.254', '100.100.1.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:192.168.1.1', '::ffff:7f00:1', 'weird']) assert.ok(isPrivateAddress(ip), ip);
  for (const ip of ['1.1.1.1', '104.16.1.1', '172.32.0.1', '2606:4700::1111', '::ffff:8.8.8.8']) assert.ok(!isPrivateAddress(ip), ip);
});

test('Home Assistant lists: locks and alarms hidden unless allowed', () => {
  const services = [{ domain: 'light', services: { turn_on: { name: 'Turn on' } } }, { domain: 'lock', services: { unlock: {} } }];
  assert.deepEqual(haServices(services).map((s) => s.id), ['light.turn_on']);
  assert.equal(haServices(services, true).length, 2);
  const states = [{ entity_id: 'light.lounge', state: 'on', attributes: { friendly_name: 'Lounge' } }, { entity_id: 'lock.front_door', state: 'locked' }, { entity_id: 'bad id' }];
  assert.deepEqual(haEntities(states).map((e) => e.id), ['light.lounge']);
  assert.ok(riskyCall({ kind: 'ha' }, { path: '/api/services/lock/unlock' }));
  assert.ok(!riskyCall({ kind: 'ha', allowLocks: true }, { path: '/api/services/lock/unlock' }));
  assert.ok(!riskyCall({ kind: 'ha' }, { path: '/api/services/light/turn_on' }));
});

test('every template is a valid request, and the cue action keeps its request', () => {
  const conns = Object.keys(KINDS).map((kind) => cleanConnection({ kind, url: kind === 'mqtt' ? 'mqtts://x.example' : 'https://x.example' }));
  for (const t of TEMPLATES) {
    assert.ok(KINDS[t.kind], t.id);
    const conn = conns.find((c) => c.kind === t.kind);
    const r = cleanRequest({ ...t.request, connection: conn.id }, {}, conns);
    assert.ok(r.on.length >= 1 && r.on.every((s) => EVENTS[s.type]), t.id);
    assert.ok(!/anthropic|openai|claude|gpt/i.test(JSON.stringify(t)), 'no AI services');
  }
  assert.deepEqual(cleanAction({ type: 'connect.send', request: 'abcd1234' }), { type: 'connect.send', request: 'abcd1234' });
});

test('cleanConnect drops broken parts and requests whose connection is gone', () => {
  const ok = cleanConnection({ kind: 'web', url: 'https://x.example' });
  const out = cleanConnect({
    connections: [ok, { kind: 'web', url: 'nope' }],
    requests: [{ name: 'a', connection: ok.id, body: '{}' }, { name: 'b', connection: 'gone1234', body: '{}' }],
    hooks: [{ id: 'short' }, { id: hookId(), name: 'Bell' }],
    secrets: { [ok.id]: 'v1:x', other: 'v1:y' },
    log: [{ at: Date.now(), ok: true }, { at: 1, ok: true }],
  });
  assert.equal(out.connections.length, 1); assert.equal(out.requests.length, 1); assert.equal(out.hooks.length, 1);
  assert.deepEqual(Object.keys(out.secrets), [ok.id]); assert.equal(out.log.length, 1);
});

/** A pretend Home Assistant on this computer: remembers what it was sent. */
function fakeHA() {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });
      if (req.headers.authorization !== 'Bearer good-token') { res.writeHead(401); return res.end('401: Unauthorized'); }
      if (req.url === '/api/services') return res.end(JSON.stringify([{ domain: 'light', services: { turn_on: {} } }, { domain: 'lock', services: { unlock: {} } }]));
      if (req.url === '/redirect') { res.writeHead(302, { Location: 'http://example.com/' }); return res.end(); }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ message: 'Event lantern_roll fired.' }));
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, seen, url: `http://127.0.0.1:${srv.address().port}` })));
}

test('sending: keys sealed and blanked, the guard, subscriptions, the log', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-connect-'));
  const ha = await fakeHA();
  try {
    let local = true;
    const hub = new Connect(dir, { policy: () => ({ use: true, local }) });
    const sealed = hub.seal('good-token');
    assert.ok(!sealed.includes('good-token'));
    assert.equal(hub.open(sealed), 'good-token');
    assert.equal(new Connect(fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-connect2-'))).open(sealed), '', 'another server’s key can’t open it');
    assert.equal(fs.statSync(path.join(dir, 'connect.key')).mode & 0o077, 0, 'key file only readable by its owner');

    const conn = cleanConnection({ kind: 'ha', url: ha.url, by: 'Flick' });
    const req = cleanRequest({ name: 'Rolls', connection: conn.id, path: '/api/events/lantern_roll', body: '{"who": "{{roll.who}}", "total": {{roll.total}}}', on: [{ type: 'roll', field: 'roll.total', op: 'gt', value: '10' }] }, {}, [conn]);
    const room = { id: 'g', connect: cleanConnect({ connections: [conn], requests: [req], secrets: { [conn.id]: sealed } }) };
    const logged = [];
    hub.onLog = (r, e) => logged.push(e);

    const t = await hub.send(room, req, sampleEvent('roll'), { test: true });
    assert.ok(t.ok, t.error); assert.equal(t.status, 200);
    assert.equal(t.sent.headers.Authorization, 'Bearer ••••••');
    assert.deepEqual(JSON.parse(ha.seen.at(-1).body), { who: 'Portia', total: 25 });
    assert.equal(ha.seen.at(-1).auth, 'Bearer good-token');

    // events: only matching ones are sent
    const before = ha.seen.length;
    hub.event(room, { ...sampleEvent('roll'), roll: { ...sampleEvent('roll').roll, total: 3 } });
    hub.event(room, sampleEvent('scene'));
    hub.event(room, sampleEvent('roll'));
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(ha.seen.length, before + 1);

    // redirects aren't followed
    const redir = await hub.send(room, { ...req, path: '/redirect', method: 'GET' }, sampleEvent('roll'), { test: true });
    assert.equal(redir.status, 302); assert.ok(!redir.ok);

    // risky HA services refused
    const lock = await hub.send(room, { ...req, path: '/api/services/lock/unlock' }, sampleEvent('roll'), { test: true });
    assert.match(lock.error, /Lock and alarm/);

    // the guard: this computer's own network is refused when the policy says so
    local = false;
    const blocked = await hub.send(room, req, sampleEvent('roll'), { test: true });
    assert.match(blocked.error, /own network/);
    const sneaky = cleanConnection({ kind: 'web', url: 'https://sneaky.example' });
    const viaName = await new Connect(dir, { policy: () => ({ local: false }), lookup: (h, o, cb) => cb(null, [{ address: '192.168.1.5', family: 4 }]) })
      .send({ id: 'g', connect: cleanConnect({ connections: [sneaky] }) }, { ...req, connection: sneaky.id }, sampleEvent('roll'), { test: true });
    assert.match(viaName.error, /own network/);

    // the log never holds the key
    assert.ok(room.connect.log.length >= 4);
    assert.ok(!JSON.stringify(room.connect.log).includes('good-token'));
    assert.ok(logged.length >= 4);
  } finally {
    ha.srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the guard checks the address a name resolves to', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-connect-'));
  try {
    const hub = new Connect(dir, { policy: () => ({ local: false }), lookup: (h, o, cb) => cb(null, [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.2', family: 4 }]) });
    await assert.rejects(hub.check(new URL('https://mixed.example'), 'x'), /own network/);
    const ok = new Connect(dir, { policy: () => ({ local: false }), lookup: (h, o, cb) => cb(null, [{ address: '8.8.8.8', family: 4 }]) });
    assert.equal((await ok.check(new URL('https://public.example'), 'x')).address, '8.8.8.8');
    const off = new Connect(dir, { policy: () => ({ use: false }) });
    await assert.rejects(off.check(new URL('https://public.example'), 'x'), /switched off/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
