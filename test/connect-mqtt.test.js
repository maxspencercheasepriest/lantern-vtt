// Lantern Connect's MQTT parts (phase 2) and .lantern-connect files (phase 3): the pure helpers, the broker client
// against a real broker on this computer (aedes), the network guard, and Lantern's own MQTT endpoint end to end.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Aedes } from 'aedes';
import mqtt from 'mqtt';
import { io } from 'socket.io-client';
import {
  cleanConnect, cleanConnection, cleanRequest, cleanTopic, topicMatches, mqttPayload, mqttEvent, sampleEvent,
  makeBundle, cleanBundle, adoptBundle, bundleSummary,
} from '../shared/connect.js';
import { Connect } from '../connect.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await wait(30); } return fn(); };

test('MQTT topics, payloads and connections', () => {
  assert.equal(cleanTopic('lantern/{{game}}/roll'), 'lantern/{{game}}/roll');
  assert.throws(() => cleanTopic('home/#'), /listening/);
  assert.throws(() => cleanTopic('$SYS/x', { filter: true }), /broker/);
  assert.throws(() => cleanTopic('#', { filter: true }), /too much/);
  assert.throws(() => cleanTopic('a/#/b', { filter: true }), /end/);
  assert.equal(cleanTopic('home/+/state', { filter: true }), 'home/+/state');
  assert.ok(topicMatches('home/+/state', 'home/door/state'));
  assert.ok(topicMatches('home/#', 'home'));
  assert.ok(!topicMatches('home/+', 'home/a/b'));
  const ev = sampleEvent('roll');
  assert.equal(mqttPayload('ON', ev), 'ON');
  assert.equal(mqttPayload('{{roll.total}}', ev), '25');
  assert.deepEqual(JSON.parse(mqttPayload('{ "t": {{roll.total}}, "who": "{{roll.who}}" }', ev)), { t: 25, who: 'Portia' });
  assert.equal(JSON.parse(mqttPayload('', ev)).roll.total, 25);
  assert.deepEqual(mqttEvent('a/b', Buffer.from('{"x":1}'), 'B'), { type: 'mqtt', topic: 'a/b', connection: 'B', text: '{"x":1}', data: { x: 1 } });
  assert.equal(mqttEvent('a', 'ON').data, null);

  const c = cleanConnection({ kind: 'mqtt', url: 'mqtts://broker.example.com', user: 'me', topics: 'home/#\nhome/#\nlantern/+/in' });
  assert.deepEqual(c.topics, ['home/#', 'lantern/+/in']);
  assert.equal(c.auth, 'user');
  assert.throws(() => cleanConnection({ kind: 'mqtt', url: 'https://x.example.com' }), /mqtt:\/\//);
  assert.throws(() => cleanConnection({ kind: 'web', url: 'mqtt://x.example.com' }), /http/);
  assert.equal(cleanConnection({ kind: 'web', name: 'x' }, { kind: 'mqtt', url: 'mqtt://x.example.com' }).kind, 'mqtt', 'a connection keeps its kind');
  const r = cleanRequest({ name: 'p', connection: c.id, path: 'lantern/{{game}}/roll', retain: 1, method: 'GET' }, {}, [c]);
  assert.equal(r.method, 'PUBLISH');
  assert.equal(r.retain, true);
  assert.throws(() => cleanRequest({ connection: c.id, path: 'a/+' }, {}, [c]), /\+ or #/);
  assert.equal(cleanConnect({ broker: { on: true, key: 'nope' } }).broker.key, '');
});

test('.lantern-connect files: out without keys, back in with new ids and webhook addresses', () => {
  const cx = cleanConnect({});
  cx.connections.push(cleanConnection({ kind: 'ha', name: 'House', url: 'https://ha.example.com' }), cleanConnection({ kind: 'mqtt', name: 'Broker', url: 'mqtts://b.example.com', user: 'secret-user', topics: ['home/#'] }));
  cx.secrets[cx.connections[0].id] = 'v1:sealed';
  cx.requests.push(cleanRequest({ name: 'Rolls', connection: cx.connections[0].id, path: '/api/events/x', on: [{ type: 'roll' }] }, {}, cx.connections));
  cx.requests.push(cleanRequest({ name: 'Pub', connection: cx.connections[1].id, path: 'a/b' }, {}, cx.connections));
  cx.hooks.push({ id: 'f'.repeat(32), name: 'Bell', enabled: true, action: { kind: 'cue', text: '', ref: 'cue1' } });
  const all = makeBundle(cx, { name: 'My setup' });
  const s = JSON.stringify(all);
  assert.ok(!s.includes('sealed') && !s.includes('f'.repeat(32)) && !s.includes('secret-user'), 'no keys, users or webhook addresses');
  assert.equal(all.connections.length, 2);
  const one = makeBundle(cx, { requests: [cx.requests[1].id] });
  assert.equal(one.connections.length, 1);
  assert.equal(one.hooks.length, 0);

  const b = cleanBundle(s);
  assert.equal(bundleSummary(b).connections, 2);
  assert.equal(b.hooks[0].action.kind, 'none', 'a cue is the game’s own: not carried over');
  const into = cleanConnect({});
  into.connections.push(cleanConnection({ kind: 'ha', name: 'House', url: 'https://other.example.com' }));
  let n = 0;
  const res = adoptBundle(into, b, { by: 'GM', newHookId: () => String(++n).padStart(32, 'a') });
  assert.equal(res.requests, 2);
  assert.deepEqual(res.needKeys, ['House 2', 'Broker']);
  assert.equal(into.connections[1].name, 'House 2');
  assert.equal(into.requests[0].connection, into.connections[1].id);
  assert.equal(into.hooks[0].id.length, 32);
  assert.throws(() => cleanBundle('{"lantern":"logic"}'), /isn’t a Lantern Connect file/);
  assert.throws(() => cleanBundle({ lantern: 'connect', connections: [], requests: [{ connection: 'c9' }] }), /isn’t in the file/);
  assert.throws(() => cleanBundle({ lantern: 'connect', connections: [{ ref: 'c1', kind: 'web', url: 'ftp://x' }] }), /http/);
});

// ---------- a real broker on this computer ----------
let broker, tcp, port;
before(async () => {
  broker = await Aedes.createBroker();
  broker.authenticate = (c, u, p, done) => done(null, u === 'gm' && String(p) === 'pw');
  tcp = net.createServer(broker.handle);
  await new Promise((r) => tcp.listen(0, '127.0.0.1', r));
  port = tcp.address().port;
});
after(() => { tcp.close(); broker.close(); });

function hub(policy) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-mq-'));
  return new Connect(dir, { policy });
}

test('MQTT connections publish, listen, and keep to the network guard', async () => {
  const h = hub(() => ({ use: true, local: true }));
  const room = { id: 'game', connect: cleanConnect({}) };
  const conn = cleanConnection({ kind: 'mqtt', name: 'Home', url: `mqtt://127.0.0.1:${port}`, user: 'gm', topics: ['house/#'] });
  room.connect.connections.push(conn);
  room.connect.secrets[conn.id] = h.seal('pw');
  const got = [];
  h.onMqtt = (r, c, topic, payload) => got.push({ topic, text: payload.toString() });
  const watcher = await mqtt.connectAsync(`mqtt://127.0.0.1:${port}`, { username: 'gm', password: 'pw' });
  const seen = [];
  await watcher.subscribeAsync('lantern/#');
  watcher.on('message', (t, p, pk) => seen.push({ t, p: p.toString(), retain: pk.retain }));
  try {
    h.syncLinks(room);
    assert.ok(await until(() => h.linkStatus(room)[conn.id]?.state === 'connected'), JSON.stringify(h.linkStatus(room)));
    const req = cleanRequest({ name: 'Rolls', connection: conn.id, path: 'lantern/{{game}}/roll', body: '{ "total": {{roll.total}} }', on: [{ type: 'roll' }] }, {}, room.connect.connections);
    room.connect.requests.push(req);
    h.event(room, { ...sampleEvent('roll'), game: 'game' });
    assert.ok(await until(() => seen.length), 'the broker got it');
    assert.deepEqual(seen[0], { t: 'lantern/game/roll', p: '{"total":25}', retain: false });
    assert.match(room.connect.log.at(-1).answer, /published to lantern\/game\/roll/);
    // a message on a topic it listens to comes back as an event; others don't
    await watcher.publishAsync('house/door', 'open');
    await watcher.publishAsync('garden/gate', 'open');
    assert.ok(await until(() => got.length));
    await wait(100);
    assert.deepEqual(got, [{ topic: 'house/door', text: 'open' }]);
    // a wrong password: the status says so
    room.connect.secrets[conn.id] = h.seal('wrong');
    h.syncLinks(room);
    assert.ok(await until(() => h.linkStatus(room)[conn.id]?.state === 'error'));
    assert.match(h.linkStatus(room)[conn.id].error, /refused|authori/i);
  } finally { h.stop(); await watcher.endAsync(); }

  // on a shared server, GMs can't reach this computer's own network
  const g = hub(() => ({ use: true, local: false }));
  const r2 = { id: 'g2', connect: cleanConnect({}) };
  const c2 = cleanConnection({ kind: 'mqtt', url: `mqtt://127.0.0.1:${port}`, auth: 'none', topics: ['x'] });
  r2.connect.connections.push(c2);
  r2.connect.requests.push(cleanRequest({ connection: c2.id, path: 'x/y' }, {}, r2.connect.connections));
  const out = await g.send(r2, r2.connect.requests[0], sampleEvent('roll'), { test: true });
  assert.equal(out.ok, false);
  assert.match(out.error, /own network/);
  g.syncLinks(r2);
  assert.ok(await until(() => g.linkStatus(r2)[c2.id]?.state === 'error'));
  g.stop();
});

// ---------- Lantern's own MQTT endpoint, end to end ----------
const PORT = 3987;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-mqs-'));
let proc;
const client = () => io(`http://localhost:${PORT}`, { transports: ['websocket'], forceNew: true });
const emit = (s, evt, p) => new Promise((r) => s.emit(evt, p, r));

test('Lantern’s own MQTT: one login per game, its own topics only, events out, messages in', async () => {
  proc = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, GM_PASSWORD: 'secret', DATA_DIR: dataDir }, stdio: 'pipe' });
  await new Promise((resolve, reject) => { proc.stdout.on('data', (d) => d.toString().includes('running') && resolve()); proc.on('exit', reject); });
  const gm = client(), other = client();
  const chat = [];
  gm.on('chat', (m) => chat.push(m));
  gm.on('chat:append', (m) => chat.push(m));
  let ha;
  try {
    assert.ok((await emit(gm, 'join', { room: 'mq', name: 'Flick', gmPassword: 'secret' })).ok);
    assert.ok((await emit(other, 'join', { room: 'other', name: 'Flick', gmPassword: 'secret' })).ok);
    const b = await emit(gm, 'connect:broker', { on: true });
    assert.ok(b.ok, b.error);
    assert.match(b.broker.key, /^[a-f0-9]{32}$/);
    await emit(other, 'connect:broker', { on: true });

    // wrong password, and the off game's password: refused
    await assert.rejects(mqtt.connectAsync(`ws://localhost:${PORT}/mqtt`, { username: 'mq', password: 'nope', reconnectPeriod: 0, connectTimeout: 3000 }));

    // a flow: Webhook or MQTT → chat
    const flow = { id: 'f1', name: 'Doorbell', on: true, nodes: [
      { id: 'n1', type: 't.connect', x: 0, y: 0, cfg: { source: 'mqtt', match: 'doorbell' }, wires: [['n2']] },
      { id: 'n2', type: 'a.chat', x: 200, y: 0, cfg: { text: 'Ding dong: {text}', to: 'all', from: 'Door' }, wires: [[]] },
    ] };
    const dep = await emit(gm, 'logic:deploy', { flows: [flow] });
    assert.ok(dep.ok, dep.error);
    await emit(gm, 'logic:mode', { mode: 'on' });

    ha = await mqtt.connectAsync(`ws://localhost:${PORT}/mqtt`, { username: 'mq', password: b.broker.key, reconnectPeriod: 0 });
    const seen = [];
    ha.on('message', (t, p) => { if (!t.includes('/in/')) seen.push({ t, p: JSON.parse(p.toString()) }); });
    await assert.rejects(ha.subscribeAsync('lantern/other/#'), 'another game’s topics are refused');
    await assert.rejects(ha.subscribeAsync('#'));
    await ha.subscribeAsync('lantern/mq/#');
    assert.equal((await emit(gm, 'connect:get', {})).broker.clients, 1);

    // a roll goes out to the game's topic
    await emit(gm, 'roll:digital', { expr: '1d20', label: 'Perception' });
    assert.ok(await until(() => seen.find((s) => s.t === 'lantern/mq/roll')), JSON.stringify(seen));
    assert.equal(seen.find((s) => s.t === 'lantern/mq/roll').p.roll.label, 'Perception');
    // a message in becomes an event: the log, and the flow posts to chat
    await ha.publishAsync('lantern/mq/in/doorbell', 'front door');
    assert.ok(await until(() => chat.some((m) => m.text === 'Ding dong: front door')), JSON.stringify(chat.slice(-3)));
    const log = (await emit(gm, 'connect:get', {})).log;
    assert.ok(log.some((l) => l.dir === 'in' && /mqtt in\/doorbell/.test(l.why)));
    // a new password signs it out
    await emit(gm, 'connect:broker', { fresh: true });
    assert.ok(await until(() => ha.disconnected || !ha.connected));
  } finally {
    ha?.end(true);
    gm.close(); other.close();
    proc.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
