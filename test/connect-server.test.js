// Lantern Connect end to end: the real server, a pretend Home Assistant on this computer, socket.io clients.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';

const PORT = 3989;
const URL = `http://localhost:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-cx-'));
let proc, ha;
const seen = [];

before(async () => {
  ha = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });
      if (req.headers.authorization !== 'Bearer ha-token') { res.writeHead(401); return res.end('401: Unauthorized'); }
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/api/services') return res.end(JSON.stringify([{ domain: 'light', services: { turn_on: {} } }, { domain: 'lock', services: { unlock: {} } }]));
      if (req.url === '/api/states') return res.end(JSON.stringify([{ entity_id: 'light.lounge', state: 'off', attributes: { friendly_name: 'Lounge' } }]));
      res.end('[]');
    });
  });
  await new Promise((r) => ha.listen(0, '127.0.0.1', r));
  proc = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, GM_PASSWORD: 'secret', DATA_DIR: dataDir }, stdio: 'pipe' });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => d.toString().includes('running') && resolve());
    proc.on('exit', reject);
  });
});
after(() => { proc.kill(); ha.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const client = () => io(URL, { transports: ['websocket'], forceNew: true });
const emit = (s, evt, p) => new Promise((r) => s.emit(evt, p, r));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('Connect: Home Assistant out, a webhook in, keys kept secret', async () => {
  const gm = client(), pl = client();
  const states = [];
  gm.on('connect:state', (s) => states.push(s));
  try {
    assert.ok((await emit(gm, 'join', { room: 'cx', name: 'Flick', gmPassword: 'secret' })).ok);
    assert.ok((await emit(pl, 'join', { room: 'cx', name: 'Portia' })).ok);
    assert.equal((await emit(pl, 'connect:get', {})).error, 'GM only');

    const haUrl = `http://127.0.0.1:${ha.address().port}`;
    const c = await emit(gm, 'connect:connection:save', { connection: { kind: 'ha', name: 'House', url: haUrl }, secret: 'ha-token' });
    assert.ok(c.ok, c.error);
    const got = await emit(gm, 'connect:get', {});
    assert.equal(got.connections[0].hasSecret, true);
    assert.ok(!JSON.stringify(got).includes('ha-token'), 'the key never comes back');
    assert.ok(got.templates.length >= 4);

    // the pickers list the house, without locks
    const sv = await emit(gm, 'connect:ha', { connection: c.id, what: 'services' });
    assert.deepEqual(sv.services.map((s) => s.id), ['light.turn_on']);
    const en = await emit(gm, 'connect:ha', { connection: c.id, what: 'states' });
    assert.equal(en.entities[0].name, 'Lounge');

    // a request on every roll above 0, from the ready-made one
    const tpl = got.templates.find((t) => t.id === 'ha-event-roll');
    const r = await emit(gm, 'connect:request:save', { request: { ...tpl.request, connection: c.id } });
    assert.ok(r.ok, r.error);
    const test1 = await emit(gm, 'connect:test', { id: r.id });
    assert.ok(test1.ok, test1.error);
    assert.equal(test1.sent.headers.Authorization, 'Bearer ••••••');

    const before = seen.length;
    await emit(pl, 'roll:digital', { expr: '1d20+100', label: 'Big' });
    await emit(pl, 'roll:digital', { expr: '1d20', label: 'secret', visibility: 'gm' }); // not public: not sent
    await wait(400);
    const posts = seen.slice(before).filter((x) => x.url === '/api/events/lantern_roll');
    assert.equal(posts.length, 1);
    const body = JSON.parse(posts[0].body);
    assert.equal(body.who, 'Portia'); assert.ok(body.total > 100); assert.equal(posts[0].auth, 'Bearer ha-token');

    // a cue can send it too
    const cue = await emit(gm, 'cues:save', { cue: { name: 'Ping HA', actions: [{ type: 'connect.send', request: r.id }] } });
    assert.ok(cue.ok, cue.error);
    const ran = await emit(gm, 'cue:run', { id: cue.id });
    assert.ok(ran.ok, ran.error); assert.deepEqual(ran.misses, []);

    // an incoming webhook posts to chat
    const h = await emit(gm, 'connect:hook:save', { hook: { name: 'Doorbell', action: { kind: 'chat', text: '{{data.who}} is at the door' } } });
    assert.match(h.id, /^[a-f0-9]{32}$/);
    const chat = new Promise((res) => pl.on('chat', (m) => /at the door/.test(m.text || '') && res(m)));
    const hit = await fetch(`${URL}/api/connect/cx/in/${h.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ who: 'A stranger' }) });
    assert.equal(hit.status, 200);
    assert.equal((await chat).text, 'A stranger is at the door');
    assert.equal((await fetch(`${URL}/api/connect/cx/in/${'0'.repeat(32)}`, { method: 'POST', body: '{}' })).status, 404);
    const moved = await emit(gm, 'connect:hook:address', { id: h.id });
    assert.equal((await fetch(`${URL}/api/connect/cx/in/${h.id}`, { method: 'POST', body: '{}' })).status, 404, 'the old address stops working');
    assert.notEqual(moved.id, h.id);

    // the log has it all, and the save file has the key only locked
    const log = (await emit(gm, 'connect:get', {})).log;
    assert.ok(log.some((l) => l.dir === 'in' && l.name === 'Doorbell'));
    assert.ok(log.some((l) => l.dir === 'out' && l.ok));
    await wait(1500);
    const saved = fs.readFileSync(path.join(dataDir, 'rooms', 'cx.json'), 'utf8');
    assert.ok(saved.includes('"connect"'));
    assert.ok(!saved.includes('ha-token'));
    assert.ok(fs.existsSync(path.join(dataDir, 'connect.key')));
    assert.ok(states.length > 0 && !JSON.stringify(states).includes('ha-token'));
  } finally { gm.close(); pl.close(); }
});
