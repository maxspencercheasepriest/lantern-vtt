// End-to-end: boots the server on a spare port and drives it with socket.io clients.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';

const PORT = 3999;
const URL = `http://localhost:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-test-'));
let proc;

before(async () => {
  // two props uploaded before 0.66.0 (no game of their own): one was shown in "thawgame", one never used
  for (const id of ['case-aaaaaa', 'papers-bbbbbb']) {
    fs.mkdirSync(path.join(dataDir, 'props', id), { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'props', id, 'index.html'), `<html><head><title>${id}</title></head></html>`);
  }
  fs.writeFileSync(path.join(dataDir, 'props', 'props.json'), JSON.stringify({ collections: [{ id: 'case-aaaaaa', title: 'Case' }, { id: 'papers-bbbbbb', title: 'Papers' }] }));
  fs.mkdirSync(path.join(dataDir, 'rooms'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'rooms', 'thawgame.json'), JSON.stringify({ id: 'thawgame', settings: { ruleset: 'cpr' },
    chat: [{ id: 'm1', kind: 'prop', coll: 'case-aaaaaa', file: 'index.html', text: 'Case', ts: 1 }] }));
  proc = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, GM_PASSWORD: 'secret', DATA_DIR: dataDir }, stdio: 'pipe' });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => d.toString().includes('running') && resolve());
    proc.on('exit', reject);
  });
});
after(() => { proc.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const client = () => io(URL, { transports: ['websocket'], forceNew: true });
const emit = (s, evt, p) => new Promise((r) => s.emit(evt, p, r));
const next = (s, evt) => new Promise((r) => s.once(evt, r));

test('GM and player permissions, hidden tokens, sheets, rolls', async () => {
  const gm = client(), pl = client();
  try {
    assert.equal((await emit(gm, 'join', { room: 'test', name: 'GM', gmPassword: 'nope' })).error, 'Wrong GM password');
    const gj = await emit(gm, 'join', { room: 'test', name: 'Flick', gmPassword: 'secret' });
    assert.ok(gj.ok && gj.isGM);
    const pj = await emit(pl, 'join', { room: 'test', name: 'Portia' });
    assert.ok(pj.ok && !pj.isGM);

    // players can't add tokens; GM can
    assert.equal((await emit(pl, 'token:add', { x: 0, y: 0 })).error, 'GM only');
    const mine = await emit(gm, 'token:add', { x: 70, y: 70, label: 'Portia', owners: ['Portia'] });
    const secret = await emit(gm, 'token:add', { x: 140, y: 70, label: 'Ambush', hidden: true });

    // player view hides the hidden token
    await new Promise((r) => setTimeout(r, 120));
    const sceneP = next(pl, 'scene');
    await emit(pl, 'token:move', { id: mine.id, x: 210, y: 70, final: true });
    const s = await sceneP;
    assert.equal(s.tokens.length, 1);
    assert.equal(s.tokens[0].x, 210);
    assert.equal((await emit(pl, 'token:move', { id: secret.id, x: 0, y: 0 })).error, "That's not your token");

    // sheets: player creates, GM sees, other player can't edit
    const sh = await emit(pl, 'sheet:create', { system: 'traveller', data: { name: 'Jax' } });
    assert.ok(sh.id);
    const other = client();
    await emit(other, 'join', { room: 'test', name: 'Ben' });
    assert.equal((await emit(other, 'sheet:update', { id: sh.id, data: { name: 'hacked' } })).error, "You can't edit that sheet");
    assert.ok((await emit(gm, 'sheet:update', { id: sh.id, data: { name: 'Jax II' } })).ok);
    other.close();

    // digital roll lands in chat for both; GM-only roll is hidden from the other player
    const chatP = next(pl, 'chat');
    const r = await emit(gm, 'roll:digital', { expr: '2d6+1', label: 'Test' });
    assert.ok(r.total >= 3 && r.total <= 13);
    const m = await chatP;
    assert.equal(m.kind, 'roll');
    assert.equal(m.result.total, r.total);

    let leaked = false;
    pl.on('chat', (msg) => { if (msg.label === 'secret') leaked = true; });
    await emit(gm, 'roll:digital', { expr: '1d20', label: 'secret', visibility: 'gm' });
    await new Promise((res) => setTimeout(res, 150));
    assert.equal(leaked, false);

    // physical (GoDice) results are accepted and tagged
    const physP = next(gm, 'chat');
    await emit(pl, 'roll:physical', {
      result: { expr: '2d6', total: 9, flags: [], parts: [{ type: 'dice', sign: 1, sides: 6, count: 2, subtotal: 9, dice: [{ sides: 6, chain: [4], value: 4, kept: true }, { sides: 6, chain: [5], value: 5, kept: true }] }] },
      sources: ['godice'], label: 'Pilot',
    });
    const pm = await physP;
    assert.equal(pm.source, 'godice');
    assert.equal(pm.result.total, 9);

    // bad expressions are rejected
    assert.ok((await emit(gm, 'roll:digital', { expr: '1d6; drop table' })).error);
  } finally {
    gm.close(); pl.close();
  }
});

test('state persists to disk', async () => {
  await new Promise((r) => setTimeout(r, 1000));
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'rooms', 'test.json'), 'utf8'));
  assert.equal(saved.scenes.length, 1);
  assert.equal(saved.activeScene, saved.scenes[0].id);
  assert.equal(saved.scenes[0].tokens.length, 2);
  assert.equal(saved.sheets[0].data.name, 'Jax II');
});

test('the page loads its files from this start\'s address, so an update never mixes old and new scripts', async () => {
  const res = await fetch(`${URL}/`);
  assert.equal(res.headers.get('cache-control'), 'no-cache');
  const html = await res.text();
  const stamp = html.match(/src="\/v\/([^/]+)\/js\/app\.js"/)?.[1];
  assert.ok(stamp && stamp.startsWith(JSON.parse(fs.readFileSync('package.json', 'utf8')).version), 'app.js is stamped');
  assert.ok(!/(src|href)="\/(js|css)\//.test(html), 'nothing left on the old addresses');
  const map = JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/)[1]).imports;
  assert.equal(map['/js/'], `/v/${stamp}/js/`);
  assert.equal(map['/v/shared/'], `/v/${stamp}/shared/`); // '../../shared/' from a stamped /js/ file
  const app = await fetch(`${URL}/v/${stamp}/js/app.js`);
  assert.equal(app.status, 200);
  assert.match(app.headers.get('cache-control'), /immutable/);
  assert.equal((await fetch(`${URL}/v/${stamp}/shared/coc.js`)).status, 200);
  const old = await fetch(`${URL}/v/0.1.0-old/js/app.js`); // a page from before a restart still works, uncached
  assert.equal(old.status, 200);
  assert.equal(old.headers.get('cache-control'), 'no-cache');
});

test('upload requires a joined session and an image', async () => {
  const fd = new FormData();
  fd.append('file', new Blob([Buffer.from('89504e470d0a1a0a', 'hex')], { type: 'image/png' }), 'a.png');
  const res = await fetch(`${URL}/api/upload`, { method: 'POST', body: fd });
  assert.equal(res.status, 401);
});

test('audio: GM uploads and plays, players follow, effects reach everyone', async () => {
  const gm = client(), pl = client();
  try {
    const gj = await emit(gm, 'join', { room: 'sound', name: 'Flick', gmPassword: 'secret' });
    const pj = await emit(pl, 'join', { room: 'sound', name: 'Portia' });
    const tone = fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'tone.mp3'));
    const up = (token, name = 'tone.mp3', kind = 'music', duration = '3') => {
      const fd = new FormData();
      fd.append('kind', kind);
      fd.append('duration', duration);
      fd.append('file', new Blob([tone], { type: 'audio/mpeg' }), name);
      return fetch(`${URL}/api/audio`, { method: 'POST', body: fd, headers: { 'x-upload-token': token } });
    };
    // players can't upload, and only audio is accepted
    assert.equal((await up(pj.uploadToken)).status, 403);
    const fd = new FormData();
    fd.append('file', new Blob(['hello'], { type: 'text/plain' }), 'notes.txt');
    assert.equal((await fetch(`${URL}/api/audio`, { method: 'POST', body: fd, headers: { 'x-upload-token': gj.uploadToken } })).status, 400);

    const stateP = next(pl, 'audio');
    const res = await up(gj.uploadToken, 'Tavern_Theme.mp3');
    assert.equal(res.status, 200);
    const { id } = await res.json();
    const st = await stateP;
    assert.equal(st.tracks[0].name, 'Tavern Theme');
    assert.equal(st.tracks[0].duration, 3);
    // the file is served, with ranges (seeking)
    const file = await fetch(`${URL}${st.tracks[0].url}`, { headers: { range: 'bytes=0-99' } });
    assert.equal(file.status, 206);

    assert.equal((await emit(pl, 'audio:music', { action: 'play', id })).error, 'GM only');
    const playP = next(pl, 'audio');
    assert.ok((await emit(gm, 'audio:music', { action: 'play', id })).ok);
    const playing = await playP;
    assert.ok(playing.music.playing && playing.music.trackId === id);
    assert.ok(Math.abs(playing.serverNow - Date.now()) < 2000);

    // a 3-second track with nothing after it, repeat off: the server stops it when it ends
    await emit(gm, 'audio:music', { action: 'repeat', value: 'off' });
    const endP = new Promise((r) => pl.on('audio', (a) => { if (!a.music.playing) r(a); }));
    const ended = await endP;
    assert.equal(ended.music.playing, false);

    // ambience and effects
    const amb = await (await up(gj.uploadToken, 'rain.mp3', 'ambience', '0')).json();
    assert.ok((await emit(gm, 'audio:ambience', { id: amb.id, on: true })).ok);
    const fxP = next(pl, 'audio:effect');
    await emit(gm, 'audio:effect', { id: amb.id });
    assert.equal((await fxP).id, amb.id);
    // late joiners get the current state
    const late = client();
    const lateP = next(late, 'audio');
    await emit(late, 'join', { room: 'sound', name: 'Ben' });
    assert.deepEqual((await lateP).ambience, [amb.id]);
    late.close();
    // deleting removes the file
    const url = st.tracks[0].url;
    assert.ok((await emit(gm, 'audio:delete', { id })).ok);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal((await fetch(`${URL}${url}`)).status, 404);
  } finally {
    gm.close(); pl.close();
  }
});

test('scenes: GM previews and moves players; walls block players; doors; drawings', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'scenes', name: 'Flick', gmPassword: 'secret' });
    const listP = next(pl, 'scenes');
    await emit(pl, 'join', { room: 'scenes', name: 'Portia' });
    const first = await listP;
    assert.deepEqual(first.list, []); // players don't get the GM's scene list

    // GM makes a second scene and looks at it; the player stays put
    const gmSceneP = next(gm, 'scene');
    const { id: cellar } = await emit(gm, 'scene:create', { name: 'Cellar', map: { width: 1000, height: 1000, gridSize: 100 } });
    assert.equal((await gmSceneP).name, 'Cellar');
    assert.equal((await emit(pl, 'scene:create', { name: 'x' })).error, 'GM only');
    // a token added now goes on the scene the GM is looking at
    const tok = await emit(gm, 'token:add', { x: 200, y: 450, label: 'Portia', owners: ['Portia'] });
    await emit(gm, 'wall:add', { walls: [
      { a: [500, 0], b: [500, 400] }, { a: [500, 400], b: [500, 600], kind: 'door' }, { a: [500, 600], b: [500, 1000] },
    ] });
    await emit(gm, 'fog:set', { mode: 'sight' });

    // move everyone to the cellar
    const plSceneP = next(pl, 'scene');
    assert.ok((await emit(gm, 'scene:activate', { id: cellar })).ok);
    const ps = await plSceneP;
    assert.equal(ps.name, 'Cellar');
    assert.equal(ps.walls.length, 3);
    assert.ok(ps.fog.explored?.bits, 'the party has already seen part of the cellar');
    const door = ps.walls.find((w) => w.kind === 'door');

    // walking through the closed door is refused; opening it lets the token through
    assert.equal((await emit(pl, 'token:move', { id: tok.id, x: 700, y: 450, final: true })).error, "There's a wall in the way");
    assert.ok((await emit(pl, 'door:toggle', { id: door.id })).open);
    assert.ok((await emit(pl, 'token:move', { id: tok.id, x: 700, y: 450, final: true })).ok);
    // a locked door stays shut for players
    await emit(gm, 'wall:update', { id: door.id, open: false, locked: true });
    assert.equal((await emit(pl, 'door:toggle', { id: door.id })).error, 'The door is locked');

    // drawings: players draw and erase their own; GM-only drawings stay hidden
    const mine = await emit(pl, 'draw:add', { kind: 'line', pts: [0, 0, 100, 100], color: '#ff0000' });
    assert.ok(mine.id);
    const secretP = new Promise((r) => pl.on('scene', (sc) => { if (sc.drawings.length === 1) r(sc); }));
    await emit(gm, 'draw:add', { kind: 'rect', pts: [0, 0, 50, 50], gmOnly: true });
    assert.equal((await secretP).drawings.length, 1, "the player can't see the GM's private drawing");
    const gmDraw = (await new Promise((r) => { gm.once('scene', r); emit(gm, 'scene:view', { id: cellar }); })).drawings.find((d) => d.gmOnly);
    assert.equal((await emit(pl, 'draw:remove', { id: gmDraw.id })).error, 'Nothing of yours to erase there');
    assert.ok((await emit(pl, 'draw:remove', { id: mine.id })).ok);
    await emit(gm, 'scene:update', { id: cellar, playerDraw: false });
    assert.equal((await emit(pl, 'draw:add', { kind: 'line', pts: [0, 0, 1, 1] })).error, 'The GM has turned off drawing for players');

    // the first scene can be deleted, but not the last one
    const list = await new Promise((r) => { gm.once('scenes', r); emit(gm, 'scene:view', { id: null }); });
    assert.equal(list.list.length, 2);
    assert.ok((await emit(gm, 'scene:delete', { id: list.list[0].id })).ok);
    assert.equal((await emit(gm, 'scene:delete', { id: cellar })).error, 'A campaign needs at least one scene');
  } finally {
    gm.close(); pl.close();
  }
});

test('old single-map campaigns become Scene 1', async () => {
  fs.writeFileSync(path.join(dataDir, 'rooms', 'legacy.json'), JSON.stringify({
    id: 'legacy', scene: { map: { image: null, width: 1234, height: 900, gridSize: 50 }, tokens: [{ id: 't1', x: 1, y: 2, size: 1, label: 'Old' }], fog: { enabled: true, ops: [{ type: 'reveal', x: 0, y: 0, w: 10, h: 10 }] } },
  }));
  const gm = client();
  try {
    const sceneP = next(gm, 'scene');
    await emit(gm, 'join', { room: 'legacy', name: 'Flick', gmPassword: 'secret' });
    const sc = await sceneP;
    assert.equal(sc.name, 'Scene 1');
    assert.equal(sc.map.width, 1234);
    assert.equal(sc.tokens[0].label, 'Old');
    assert.equal(sc.fog.mode, 'manual');
    assert.equal(sc.fog.ops.length, 1);
  } finally { gm.close(); }
});

test('video relay: free relay credentials by default; GM can switch; players cannot', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'vid', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'vid', name: 'Portia' });
    const j = await emit(pl, 'av:join', { audio: true, video: false });
    const relay = j.iceServers.find((s) => [].concat(s.urls).some((u) => u.startsWith('turn')));
    assert.ok(relay, 'a relay is offered by default');
    // shared-secret TURN: "<expiry>:<name>", signed with HMAC-SHA1
    const [expiry, who] = relay.username.split(':');
    assert.ok(+expiry > Date.now() / 1000 + 3600 && who === 'Portia');
    const crypto = await import('node:crypto');
    assert.equal(relay.credential, crypto.createHmac('sha1', 'openrelayprojectsecret').update(relay.username).digest('base64'));
    await emit(pl, 'av:leave', {});
    assert.equal((await emit(pl, 'video:settings', { set: { relay: 'off' } })).error, 'GM only');
    assert.equal((await emit(gm, 'video:settings', { set: { relay: 'custom', url: 'http://nope' } })).error, 'A relay address starts with turn: or turns:');
    const saved = await emit(gm, 'video:settings', { set: { relay: 'custom', url: 'turn:relay.example.com:3478', username: 'u', credential: 'p' } });
    assert.equal(saved.relay, 'custom'); assert.equal(saved.hasCredential, true); assert.equal(saved.credential, undefined);
    // saving again without a password keeps the old one
    await emit(gm, 'video:settings', { set: { relay: 'custom', url: 'turn:relay.example.com:3478', username: 'u' } });
    const j2 = await emit(pl, 'av:join', { audio: true });
    assert.deepEqual(j2.iceServers[1], { urls: ['turn:relay.example.com:3478'], username: 'u', credential: 'p' });
    await emit(pl, 'av:leave', {});
    await emit(gm, 'video:settings', { set: { relay: 'off' } });
    assert.equal((await emit(pl, 'av:join', { audio: true })).iceServers.length, 1);
    await emit(pl, 'av:leave', {});
    await emit(gm, 'video:settings', { set: { relay: 'free' } });
  } finally { gm.close(); pl.close(); }
});

test('tokens from character sheets', async () => {
  const gm = client(), pl = client(), other = client();
  try {
    await emit(gm, 'join', { room: 'drag', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'drag', name: 'Portia' });
    await emit(other, 'join', { room: 'drag', name: 'Ben' });
    const mine = await emit(pl, 'sheet:create', { system: 'coc7', data: { name: 'Harold Wainwright', portrait: '/uploads/0123456789abcdef0123.png' } });
    const npc = await emit(gm, 'sheet:create', { system: 'coc7', data: { name: 'Cultist' } });
    assert.equal((await emit(other, 'token:from-sheet', { sheetId: mine.id, x: 0, y: 0 })).error, 'You can only place your own character');
    const sceneP = new Promise((r) => pl.on('scene', (sc) => { if (sc.tokens.length) r(sc); }));
    assert.ok((await emit(pl, 'token:from-sheet', { sheetId: mine.id, x: 140, y: 70, bar: { cur: 9, max: 11 } })).ok);
    const t = (await sceneP).tokens[0];
    assert.equal(t.label, 'Harold Wainwright');
    assert.deepEqual(t.owners, ['Portia']);
    assert.equal(t.sheetId, mine.id);
    assert.equal(t.image, '/uploads/0123456789abcdef0123.png');
    assert.deepEqual(t.bar, { cur: 9, max: 11 });
    assert.equal((await emit(pl, 'token:from-sheet', { sheetId: mine.id, x: 0, y: 0 })).error, "Your character's already on this map");
    // the GM's own sheets become NPC tokens nobody else controls
    assert.ok((await emit(gm, 'token:from-sheet', { sheetId: npc.id, x: 300, y: 300 })).ok);
    const gmScene = await new Promise((r) => { gm.once('scene', r); emit(gm, 'scene:view', { id: null }); });
    assert.deepEqual(gmScene.tokens.find((x) => x.label === 'Cultist').owners, []);
  } finally { gm.close(); pl.close(); other.close(); }
});

test('props: sandboxed pages with shared storage, sharing, uploads', async () => {
  const { zipSync, strToU8 } = await import('fflate');
  const gm = client(), pl = client(), other = client();
  try {
    const g = await emit(gm, 'join', { room: 'props', name: 'Flick', gmPassword: 'secret' });
    const p = await emit(pl, 'join', { room: 'props', name: 'Portia' });
    const o = await emit(other, 'join', { room: 'props', name: 'Ben' });
    assert.ok(g.propKey && p.propKey && g.propKey !== p.propKey);
    // the Thaw props belong to Cyberpunk RED: not there until the campaign is one
    assert.equal((await fetch(`${URL}/p/${g.propKey}/thaw/market.html`)).status, 404);
    assert.equal((await emit(gm, 'prop:show', { coll: 'thaw', file: 'market.html', to: 'all' })).error, 'No such prop');
    const cprList = next(gm, 'props');
    await emit(gm, 'settings:update', { ruleset: 'cpr' });
    assert.ok((await cprList).some((c) => c.id === 'thaw'), 'listed once it is a Cyberpunk game');
    // the built-in Thaw props are listed for the GM, not yet for players
    const page = (key, file = 'market.html') => fetch(`${URL}/p/${key}/thaw/${file}`);
    let r = await page(g.propKey);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-security-policy'), /^sandbox allow-scripts/);
    const html = await r.text();
    assert.ok(html.indexOf('window.lantern') < html.indexOf('nightmarket.v1'), 'the helper runs before the prop');
    assert.equal((await page(p.propKey)).status, 404, 'not shared with the player yet');
    assert.equal((await fetch(`${URL}/p/nonsense/thaw/market.html`)).status, 401);
    assert.equal((await page(g.propKey, '../../server.js')).status, 404, 'no escaping the prop folder');

    // GM shows the market to Portia only: she gets a chat card and access to the whole collection
    const cardP = next(pl, 'chat');
    const listForHer = next(pl, 'props');
    assert.ok((await emit(gm, 'prop:show', { coll: 'thaw', file: 'market.html', to: ['Portia'] })).ok);
    const card = await cardP;
    assert.equal(card.kind, 'prop'); assert.equal(card.title, 'NIGHT MARKET');
    // her Library lists only what she's been shown; the rest of the set still loads (DECK/OS launches it)
    assert.deepEqual((await listForHer)[0].pages.map((x) => x.file), ['market.html']);
    assert.equal((await page(p.propKey, 'ripper.html')).status, 200);
    assert.equal((await page(o.propKey)).status, 404, 'Ben still can\'t see it');

    // shared storage: Portia's purse change reaches the GM's open page as an event
    const api = (key) => `${URL}/p/${key}/thaw/__lantern`;
    const ac = new AbortController();
    const events = await fetch(`${api(g.propKey)}/events`, { signal: ac.signal });
    const reader = events.body.getReader();
    const post = (key, body) => fetch(`${api(key)}/state`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal((await post(p.propKey, { key: 'nightmarket.v1', value: '{"eddies":500}', by: 'x' })).status, 200);
    let got = '';
    while (!got.includes('nightmarket')) got += new TextDecoder().decode((await reader.read()).value);
    assert.match(got, /event: state\ndata: .*"value":"\{\\"eddies\\":500\}"/);
    ac.abort();
    const st = await (await fetch(`${api(g.propKey)}/state`)).json();
    assert.equal(st.state['nightmarket.v1'], '{"eddies":500}');
    // and the next page load starts with it
    assert.match(await (await page(p.propKey, 'gigs.html')).text(), /eddies\\":500/);
    // spending from a shared purse: many changes at the same moment all count, nothing is lost
    const upd = (key, body) => fetch(`${api(key)}/update`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const init = JSON.stringify({ balance: 1500, items: [{ stock: 3 }, { stock: 1 }] });
    await post(p.propKey, { key: 'purse.test', value: null, by: 'x' });
    const spends = [];
    for (let i = 0; i < 20; i++) spends.push(upd(i % 2 ? p.propKey : g.propKey, { key: 'purse.test', init, ops: [{ path: 'balance', add: -10 }, { path: 'items.1.stock', add: -1, min: 0 }] }));
    const results = await Promise.all(spends);
    assert.ok(results.every((x) => x.status === 200));
    const purse = JSON.parse((await (await fetch(`${api(g.propKey)}/state`)).json()).state['purse.test']);
    assert.equal(purse.balance, 1300, 'twenty spends of 10 from 1500');
    assert.equal(purse.items[1].stock, 0, 'stock never goes below zero');
    assert.equal(purse.items[0].stock, 3);
    const set = await (await upd(g.propKey, { key: 'purse.test', ops: [{ path: 'balance', set: 2000 }] })).json();
    assert.equal(JSON.parse(set.value).balance, 2000);
    assert.equal((await upd(g.propKey, { key: 'purse.test', ops: [{ path: '__proto__.x', add: 1 }] })).status, 400);
    assert.equal((await upd(g.propKey, { key: 'purse.test', ops: [{ path: 'nope.deeper', add: 1 }] })).status, 409);
    assert.equal((await upd('nonsense', { key: 'purse.test', ops: [{ path: 'balance', add: 1 }] })).status, 401);
    // the toolkit: rolls land in chat as the player
    const rollP = new Promise((res) => gm.on('chat', (m) => { if (m.kind === 'roll') res(m); }));
    const roll = await (await fetch(`${api(p.propKey)}/roll`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"expr":"1d10+4","label":"Interface"}' })).json();
    assert.ok(roll.total >= 5 && roll.total <= 14);
    assert.equal((await rollP).from, 'Portia');

    // shopping: what a prop sells goes on the buyer's own sheet, and nowhere else
    const buy = (key, items) => fetch(`${api(key)}/buy`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }) });
    assert.equal((await (await buy(p.propKey, [{ name: 'Agent', qty: 1, price: 120 }])).json()).reason, 'nosheet',
      'nothing to put it on until she has a character');
    const sheetP = next(pl, 'sheets');
    await emit(pl, 'sheet:create', { system: 'cpr', data: { name: 'Portia', eddies: 500, weapons: [], cyberware: '', gear: '' } });
    await sheetP;
    const gmSeesChat = new Promise((res) => gm.on('chat', (m) => { if (/bought/.test(m.text || '')) res(m); }));
    const sold = await (await buy(p.propKey, [
      { name: 'Heavy Pistol', qty: 1, price: 140, kind: 'weapon', skill: 'Handgun', damage: '3d6', rof: 2 },
      { name: 'Anti-Smog Mask', qty: 2, price: 25 },
    ])).json();
    assert.equal(sold.ok, true);
    assert.equal(sold.money, 500 - 140 - 50, 'eddies come off the sheet');
    assert.equal(sold.name, 'Portia');
    const hers = (await (await fetch(`${api(p.propKey)}/sheet`)).json()).data;
    assert.deepEqual(hers.weapons, [{ name: 'Heavy Pistol', skill: 'Handgun', damage: '3d6', rof: 2 }]);
    assert.equal(hers.gear, '2× Anti-Smog Mask (50eb)');
    assert.equal(hers.eddies, 310);
    assert.match((await gmSeesChat).text, /^bought 2 items \(190eb\) · Thaw/);
    assert.equal((await buy(o.propKey, [{ name: 'Agent', qty: 1, price: 120 }])).status, 404,
      "Ben can't buy from a prop he hasn't been shown");
    assert.equal((await buy(p.propKey, [])).status, 400);

    // uploads: a zip of a folder becomes a collection; players can't upload
    const zip = zipSync({ 'console/index.html': strToU8('<html><head><title>Ship Console</title></head><body>hi</body></html>'), 'console/img/x.txt': strToU8('x') });
    const fd = (key) => { const f = new FormData(); f.append('file', new Blob([zip]), 'console.zip'); return fetch(`${URL}/api/props`, { method: 'POST', body: f, headers: { 'x-upload-token': key } }); };
    assert.equal((await fd(p.uploadToken)).status, 403);
    const listP = next(gm, 'props');
    const up = await fd(g.uploadToken);
    assert.equal(up.status, 200);
    const { id } = await up.json();
    const list = await listP;
    const c = list.find((x) => x.id === id);
    assert.equal(c.pages[0].title, 'Ship Console');
    assert.match(await (await fetch(`${URL}/p/${g.propKey}/${id}/index.html`)).text(), /Ship Console/);
    // an uploaded prop belongs to the game it was added in: another game doesn't list, open or delete it
    const elsewhere = client();
    try {
      const listE = next(elsewhere, 'props');
      const e = await emit(elsewhere, 'join', { room: 'elsewhere', name: 'Flick', gmPassword: 'secret' });
      const theirs = await listE;
      assert.ok(!theirs.some((x) => x.id === id), 'not listed in another game');
      assert.equal((await fetch(`${URL}/p/${e.propKey}/${id}/index.html`)).status, 404);
      assert.equal((await emit(elsewhere, 'prop:delete', { coll: id })).error, 'No such prop');
      // old props: the one shown in thawgame is now only there; the unused one is everywhere until "Only this game"
      assert.ok(!theirs.some((x) => x.id === 'case-aaaaaa'));
      assert.ok(theirs.find((x) => x.id === 'papers-bbbbbb')?.everywhere);
      assert.ok(!list.some((x) => x.id === 'case-aaaaaa'));
      assert.ok(list.find((x) => x.id === 'papers-bbbbbb'));
      const mine = next(gm, 'props');
      assert.ok((await emit(gm, 'prop:only-here', { coll: 'papers-bbbbbb' })).ok);
      assert.equal((await mine).find((x) => x.id === 'papers-bbbbbb')?.everywhere, false);
      const again = client();
      try {
        const after = next(again, 'props');
        await emit(again, 'join', { room: 'elsewhere', name: 'Flick', gmPassword: 'secret' });
        assert.ok(!(await after).some((x) => x.id === 'papers-bbbbbb'), 'gone from other games');
      } finally { again.close(); }
      const thaw = client();
      try {
        const listT = next(thaw, 'props');
        await emit(thaw, 'join', { room: 'thawgame', name: 'Flick', gmPassword: 'secret' });
        assert.ok((await listT).some((x) => x.id === 'case-aaaaaa'), 'still in the game it was used in');
      } finally { thaw.close(); }
    } finally { elsewhere.close(); }
    // PDFs too: one added in this game isn't in another game's library
    const pdfFd = new FormData();
    pdfFd.append('file', new Blob([fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'handouts.pdf'))], { type: 'application/pdf' }), 'Secret Book.pdf');
    const pdfId = (await (await fetch(`${URL}/api/library`, { method: 'POST', body: pdfFd, headers: { 'x-upload-token': g.uploadToken } })).json()).ids[0];
    assert.ok(pdfId);
    const libE = client();
    try {
      const gotLib = next(libE, 'library');
      const le = await emit(libE, 'join', { room: 'elsewhere', name: 'Flick', gmPassword: 'secret' });
      assert.ok(!(await gotLib).some((d) => d.id === pdfId), 'not listed in another game');
      assert.equal((await fetch(`${URL}/api/library/${pdfId}.pdf?t=${le.uploadToken}`)).status, 404);
      assert.equal((await emit(libE, 'library:delete', { id: pdfId })).error, 'No such document');
    } finally { libE.close(); }
    assert.ok((await emit(gm, 'library:delete', { id: pdfId })).ok);
    assert.ok((await emit(gm, 'prop:delete', { coll: id })).ok);
    assert.equal((await emit(gm, 'prop:delete', { coll: 'thaw' })).error, "Built-in props can't be deleted");
  } finally { gm.close(); pl.close(); other.close(); }
});

test('props: 0.14 whole-collection shares become page shares', async () => {
  fs.writeFileSync(path.join(dataDir, 'rooms', 'oldprops.json'), JSON.stringify({
    id: 'oldprops', settings: { ruleset: 'cpr' }, propShares: { thaw: ['Portia'] },
    chat: [{ id: 'c1', ts: 1, kind: 'prop', coll: 'thaw', file: 'gigs.html', title: 'GIG BOARD', to: ['Portia'], visibility: 'whisper', from: 'Flick' }],
  }));
  const pl = client();
  try {
    const listP = next(pl, 'props');
    await emit(pl, 'join', { room: 'oldprops', name: 'Portia' });
    assert.deepEqual((await listP)[0].pages.map((x) => x.file), ['gigs.html']);
  } finally { pl.close(); }
});

test('3D dice: throws reach everyone before the chat card; table dice move tokens; GM can put them back', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'dice3d', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'dice3d', name: 'Portia' });
    // over the screen (the default): the throw comes first, with the same id as the chat card
    const order = [];
    pl.on('dice:throw', (t) => order.push(['throw', t.id, t]));
    pl.on('chat', (m) => order.push(['chat', m.id]));
    await emit(pl, 'roll:digital', { expr: '2d6+1d20' });
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(order[0][0], 'throw');
    assert.equal(order[1][0], 'chat');
    assert.equal(order[0][1], order[1][1]);
    const t = order[0][2];
    assert.equal(t.mode, 'screen');
    assert.equal(t.dice.length, 3);
    assert.equal(t.frames[0].length, 21);
    // secret rolls: only the GM gets the dice
    order.length = 0;
    let gmGot = 0; gm.on('dice:throw', () => gmGot++);
    await emit(gm, 'roll:digital', { expr: '1d20', visibility: 'gm' });
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(order.length, 0);
    assert.equal(gmGot, 1);

    // players can't change the setting or put tokens back
    const scene = await new Promise((r) => { gm.once('scene', r); emit(gm, 'token:add', { x: 0, y: 0, label: 'probe' }); });
    assert.equal((await emit(pl, 'scene:update', { id: scene.id, dice: 'off' })).error, 'GM only');
    assert.equal((await emit(pl, 'dice:putback', {})).error, 'GM only');

    // off: no dice
    assert.ok((await emit(gm, 'scene:update', { id: scene.id, dice: 'off' })).ok);
    await emit(pl, 'roll:digital', { expr: '1d6' });
    await new Promise((r) => setTimeout(r, 150));
    assert.deepEqual(order.map((o) => o[0]), ['chat']);

    // on the table: crowd the view with tokens and throw until something gets knocked about
    assert.ok((await emit(gm, 'scene:update', { id: scene.id, dice: 'table' })).ok);
    for (let i = 0; i < 20; i++) await emit(gm, 'token:add', { x: 140 + (i % 5) * 100, y: 140 + Math.floor(i / 5) * 100, label: `t${i}` });
    pl.emit('dice:view', { x: 0, y: 0, w: 700, h: 560 });
    await new Promise((r) => setTimeout(r, 50));
    let moved = null;
    for (let k = 0; k < 8 && !moved; k++) {
      const got = new Promise((r) => pl.once('dice:throw', r));
      await emit(pl, 'roll:digital', { expr: '4d6+1d20' });
      const th = await got;
      assert.equal(th.mode, 'table');
      assert.deepEqual(th.rect, { x: 0, y: 0, w: 700, h: 560 });
      if (th.tokens.length) moved = th;
    }
    assert.ok(moved, 'the dice hit a token');
    const knocked = new Promise((r) => gm.once('dice:knocked', r));
    const k = await knocked;
    assert.ok(k.count >= 1);
    const putBack = await emit(gm, 'dice:putback', {});
    assert.ok(putBack.ok && putBack.count === k.count);
    const after = await new Promise((r) => { gm.once('scene', r); emit(gm, 'token:update', { id: scene.tokens[0].id, patch: {} }); });
    for (let i = 0; i < 20; i++) {
      const tk = after.tokens.find((x) => x.label === `t${i}`);
      assert.equal(tk.x, 140 + (i % 5) * 100, `${tk.label} back in place`);
      assert.equal(tk.fallen, undefined);
    }
    assert.equal((await emit(gm, 'dice:putback', {})).error, 'Nothing to put back');
  } finally { gm.close(); pl.close(); }
});

test('the campaign page: the GM page, write-ups and replies, who has played', async () => {
  const { listCampaigns } = await import('../server.js');
  const gm = client(), pl = client(), other = client();
  try {
    let page = next(gm, 'page');
    await emit(gm, 'join', { room: 'forest-of-fear', name: 'Flick', gmPassword: 'secret' });
    let pg = await page;
    assert.equal(pg.id, 'forest-of-fear');
    assert.deepEqual(pg.players, [], 'the GM on their own is prep, not a session');
    page = next(gm, 'page');
    await emit(pl, 'join', { room: 'forest-of-fear', name: 'Molly' });
    pg = await page;
    assert.deepEqual(pg.players.map((u) => [u.name, u.gm, u.sessions]), [['Flick', true, 1], ['Molly', false, 1]], 'two people in: a session for both');
    assert.equal(pg.sessions, 1);

    // only the GM edits the page itself
    assert.equal((await emit(pl, 'page:update', { title: 'Mine now' })).error, 'GM only');
    page = next(pl, 'page');
    const when = new Date(Date.now() + 3 * 864e5).toISOString();
    await emit(gm, 'page:update', { title: 'Forest of Fear - Flight into Darkness', description: 'Weird War II. **Savage Worlds.**', nextSession: when, lookingForPlayers: true });
    pg = await page;
    assert.equal(pg.title, 'Forest of Fear - Flight into Darkness');
    assert.equal(pg.nextSession, when);
    assert.ok(pg.lookingForPlayers);
    page = next(pl, 'page');
    await emit(gm, 'page:update', { nextSession: 'whenever' });
    assert.equal((await page).nextSession, null, 'nonsense dates are cleared');

    // anyone writes up a session; its writer or the GM can change it
    assert.match((await emit(pl, 'page:log:add', { title: 'Session 1', text: '  ' })).error, /Write something/);
    const { id } = await emit(pl, 'page:log:add', { title: 'Session 1: 23/04/2020 plot summary', date: '2020-04-23', text: 'We bailed out over the forest.' });
    await emit(other, 'join', { room: 'forest-of-fear', name: 'Cameron' });
    assert.match((await emit(other, 'page:log:edit', { id, text: 'Rewritten' })).error, /writer or the GM/);
    assert.ok((await emit(pl, 'page:log:edit', { id, text: 'We bailed out over the Black Forest.' })).ok);
    assert.ok((await emit(other, 'page:reply', { id, text: 'And lost the radio.' })).ok);
    // wait for the page with both replies (the first reply's update can still be on its way)
    page = new Promise((r) => { const f = (x) => { if (x.log.find((y) => y.id === id)?.replies.length === 2) { pl.off('page', f); r(x); } }; pl.on('page', f); });
    await emit(gm, 'page:reply', { id, text: 'Nice write-up' });
    pg = await page;
    const e = pg.log.find((x) => x.id === id);
    assert.equal(e.by, 'Molly'); assert.equal(e.date, '2020-04-23'); assert.match(e.text, /Black Forest/); assert.ok(e.edited);
    assert.deepEqual(e.replies.map((r) => r.by), ['Cameron', 'Flick']);
    assert.match((await emit(pl, 'page:reply:delete', { id, reply: e.replies[0].id })).error, /writer or the GM/);
    assert.ok((await emit(gm, 'page:reply:delete', { id, reply: e.replies[0].id })).ok);
    assert.equal(pg.players.length, 3);

    // the launcher sees it too
    await new Promise((r) => setTimeout(r, 1500)); // saves are debounced
    const c = listCampaigns(dataDir).find((x) => x.id === 'forest-of-fear');
    assert.equal(c.title, 'Forest of Fear - Flight into Darkness');
    assert.equal(c.writeups, 1);
    assert.equal(c.lastWriteup.by, 'Molly');
    assert.deepEqual(c.players.map((u) => u.name).sort(), ['Cameron', 'Flick', 'Molly']);
    assert.ok((await emit(gm, 'page:log:delete', { id })).ok);
  } finally { gm.close(); pl.close(); other.close(); }
});

test('campaign list for the launcher: newest first, with the GM\'s thumbnail', async () => {
  const { listCampaigns } = await import('../server.js');
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'thumbs', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'thumbs', name: 'Portia' });
    await emit(gm, 'settings:update', { ruleset: 'coc7' });
    const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
    assert.equal((await emit(pl, 'campaign:thumb', { image: jpeg })).error, 'GM only');
    assert.equal((await emit(gm, 'campaign:thumb', { image: 'data:image/png;base64,AAAA' })).error, 'Bad thumbnail');
    assert.ok((await emit(gm, 'campaign:thumb', { image: jpeg })).ok);
    await new Promise((r) => setTimeout(r, 1500)); // saves are debounced
    const list = listCampaigns(dataDir);
    const c = list.find((x) => x.id === 'thumbs');
    assert.ok(c, 'listed');
    assert.equal(c.ruleset, 'coc7');
    assert.equal(c.scenes, 1);
    assert.ok(c.thumb && fs.readFileSync(c.thumb)[0] === 0xff);
    assert.equal(list[0].id, 'thumbs', 'most recently played first');
    assert.deepEqual(listCampaigns(path.join(dataDir, 'nowhere')), []);
  } finally { gm.close(); pl.close(); }
});

test('in person: the GM can have only their device play the sound', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'round-the-table', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'round-the-table', name: 'Portia' });
    assert.equal((await emit(pl, 'settings:update', { soundOn: 'gm' })).error, 'GM only');
    let seen = next(pl, 'settings');
    await emit(gm, 'settings:update', { soundOn: 'gm' });
    assert.equal((await seen).soundOn, 'gm', 'players are told');
    seen = next(pl, 'settings');
    await emit(gm, 'settings:update', { soundOn: 'loud!' });
    assert.equal((await seen).soundOn, 'all', 'anything odd means everyone');
  } finally { gm.close(); pl.close(); }
});

test('importing a Roll20 campaign: GM only, and everything lands in the room', async () => {
  const gm = client(), pl = client();
  try {
    const gj = await emit(gm, 'join', { room: 'brought-over', name: 'Flick', gmPassword: 'secret' });
    const pj = await emit(pl, 'join', { room: 'brought-over', name: 'Portia' });
    await emit(gm, 'settings:update', { ruleset: 'dnd5e' });

    // no pictures in the fixture, so nothing is fetched from the internet
    const campaign = {
      format: 'lantern-roll20', version: 1,
      campaign: { id: 'c9', name: 'Old Game' },
      pages: [{
        id: 'p1', name: 'Crypt', width: 20, height: 15, scale_number: 5, scale_units: 'ft',
        graphics: [{ id: 'g1', name: 'Skeleton', imgsrc: '', left: 175, top: 175, width: 70, height: 70, layer: 'objects', bars: [{ value: '7', max: '7' }] }],
        paths: [{ id: 'w1', layer: 'walls', barrierType: 'wall', points: [[0, 0], [140, 0]] }],
        doors: [],
      }],
      characters: [{ id: 'ch1', name: 'Maela', attribs: [{ name: 'strength', current: '14', max: '' }, { name: 'hp', current: '9', max: '11' }] }],
      handouts: [{ id: 'h1', name: 'A Warning', notes: '<p>Turn <b>back</b>.</p>', inplayerjournals: 'all' }],
      diagnostics: [],
    };
    const post = (token, body = campaign, name = 'old-game.lantern.json') => {
      const fd = new FormData();
      fd.append('file', new Blob([JSON.stringify(body)], { type: 'application/json' }), name);
      return fetch(`${URL}/api/import`, { method: 'POST', body: fd, headers: token ? { 'x-upload-token': token } : {} });
    };

    assert.equal((await post(null)).status, 401, 'strangers cannot import');
    assert.equal((await post(pj.uploadToken)).status, 403, 'players cannot import');
    assert.equal((await post(gj.uploadToken, { format: 'something-else' })).status, 400, 'only our own export is accepted');

    const donePromise = next(gm, 'import:done');
    const res = await post(gj.uploadToken);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, pages: 1, characters: 1, handouts: 1 });

    const { report } = await donePromise;
    assert.equal(report.campaign, 'Old Game');
    assert.deepEqual([report.scenes, report.tokens, report.walls, report.sheets, report.notes], [1, 1, 1, 1, 1]);

    // and it is really in the campaign, saved, with the ruleset's own sheet
    const sheets = await new Promise((r) => { gm.once('sheets', r); gm.emit('sheet:create', { system: 'dnd5e', data: {} }, () => {}); });
    assert.ok(sheets.find((s) => s.data.name === 'Maela' && s.data.abilities.STR === 14 && s.data.hpMax === 11));
    const notes = await new Promise((r) => { gm.once('notes', r); gm.emit('notes:create', { title: 'ping' }, () => {}); });
    const warning = notes.find((n) => n.title === 'A Warning');
    assert.equal(warning.folder, 'Roll20');
    assert.equal(warning.share, 'all');
    assert.match(warning.body, /Turn \*\*back\*\*/);
  } finally { gm.close(); pl.close(); }
});

test('Call of Cthulhu: successful skill rolls tick the sheet; the development phase raises them', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'arkwright', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'arkwright', name: 'Ada' });
    const skills = [{ name: 'Spot Hidden', value: 100 }, { name: 'Cthulhu Mythos', value: 100 }, { name: 'Listen', value: 0 }, { name: 'Library Use', value: 99 }];
    const { id } = await emit(pl, 'sheet:create', { system: 'coc7', data: { name: 'Ada', skills, san: 50 } });
    const roll = (skill, target) => emit(pl, 'roll:digital', { expr: 'd100b0', label: skill, meta: { check: { type: 'pct', target, need: 'regular' }, pushable: 'coc', improve: { sheet: id, skill } } });
    const sheet = async () => { const got = next(pl, 'sheets'); await emit(pl, 'sheet:update', { id }); return (await got).find((s) => s.id === id); };
    // a skill of 100 only fails on a fumble (a roll of 100), so a couple of tries is plenty
    for (let i = 0; i < 4 && !(await sheet()).data.skills[0].tick; i++) await roll('Spot Hidden', 100);
    await roll('Cthulhu Mythos', 100);
    const listen = await roll('Listen', 0);
    let s = await sheet();
    assert.equal(s.data.skills[0].tick, true, 'Spot Hidden ticked');
    assert.ok(!s.data.skills[1].tick, 'Cthulhu Mythos never ticks');
    assert.equal(!!s.data.skills[2].tick, listen.total === 1, 'Listen 0 only ticks on a critical');
    // someone else's roll can't tick Ada's sheet
    const other = client();
    await emit(other, 'join', { room: 'arkwright', name: 'Bob' });
    for (let i = 0; i < 3; i++) await emit(other, 'roll:digital', { expr: 'd100b0', meta: { check: { type: 'pct', target: 100 }, improve: { sheet: id, skill: 'Library Use' } } });
    other.close();
    assert.ok(!(await sheet()).data.skills[3].tick, "only the sheet's owner or the GM ticks it");

    assert.match((await emit(gm, 'sheet:develop', { id: 'nope' })).error, /No such sheet/);
    const chat = next(pl, 'chat');
    const dev = await emit(pl, 'sheet:develop', { id });
    assert.ok(dev.ok && dev.checked >= 1);
    const msg = await chat;
    assert.match(msg.text, /Development phase for Ada/);
    assert.match(msg.text, /Spot Hidden: (stays 100|100 → 1\d\d)/);
    s = await sheet();
    assert.ok(s.data.skills.every((sk) => !sk.tick), 'ticks cleared');
    assert.match((await emit(pl, 'sheet:develop', { id })).error, /No skills are ticked/);
  } finally { gm.close(); pl.close(); }
});

test('picture handouts: a zip of pictures, the GM-only list, showing one to everyone', async () => {
  const { zipSync } = await import('fflate');
  const gm = client(), pl = client();
  try {
    const gj = await emit(gm, 'join', { room: 'papers', name: 'Flick', gmPassword: 'secret' });
    const pj = await emit(pl, 'join', { room: 'papers', name: 'Portia' });
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    const zip = zipSync({
      'Pack/Big Campaign - Bloody Garden (Shanghai) - Handout #1.png': png,
      'Pack/Big Campaign - Last Stand (New York) - Handout #2.png': png,
      '__MACOSX/Pack/._Big Campaign - Bloody Garden (Shanghai) - Handout #1.png': new Uint8Array([0, 5, 22, 7]),
      'Pack/readme.txt': new TextEncoder().encode('not a picture'),
      'Pack/fake.png': new TextEncoder().encode('<html>'),
    });
    const up = (token) => { const fd = new FormData(); fd.append('file', new Blob([zip], { type: 'application/zip' }), 'pack.zip'); return fetch(`${URL}/api/upload/zip`, { method: 'POST', body: fd, headers: { 'x-upload-token': token } }); };
    assert.equal((await up(pj.uploadToken)).status, 403, 'players cannot');
    const res = await up(gj.uploadToken);
    assert.equal(res.status, 200);
    const { pictures } = await res.json();
    assert.deepEqual(pictures.map((p) => [p.name, p.group]), [['Bloody Garden - Handout #1', 'Shanghai'], ['Last Stand - Handout #2', 'New York']]);
    assert.equal((await fetch(`${URL}${pictures[0].url}`)).status, 200, 'saved like any upload');

    const list = next(gm, 'handouts');
    let playerGotList = false;
    pl.on('handouts', () => { playerGotList = true; });
    assert.match((await emit(pl, 'handouts:add', { items: pictures.map((p) => ({ ...p, image: p.url })) })).error, /GM/);
    assert.equal((await emit(gm, 'handouts:add', { items: pictures.map((p) => ({ ...p, image: p.url, width: 10, height: 10 })) })).added, 2);
    const hs = await list;
    assert.equal(hs.length, 2);
    // show one: everyone gets it in chat, and the list remembers it's been shown
    const chat = next(pl, 'chat'), after = next(gm, 'handouts');
    await emit(gm, 'handout:show', { id: hs[0].id, image: hs[0].image, caption: hs[0].name });
    const m = await chat;
    assert.equal(m.kind, 'handout'); assert.equal(m.caption, 'Bloody Garden - Handout #1');
    assert.ok((await after).find((h) => h.id === hs[0].id).shown);
    const renamed = next(gm, 'handouts');
    await emit(gm, 'handouts:update', { id: hs[1].id, name: 'Cutting', group: 'Harlem' });
    assert.deepEqual((await renamed).find((h) => h.id === hs[1].id) && ['Cutting', 'Harlem'], ['Cutting', 'Harlem']);
    const gone = next(gm, 'handouts');
    await emit(gm, 'handouts:delete', { id: hs[1].id });
    assert.equal((await gone).length, 1);
    assert.ok(!playerGotList, 'players never get the list');
  } finally { gm.close(); pl.close(); }
});

test('secret doors: players see wall until the GM opens it once', async () => {
  const { generateMap1920 } = await import('../shared/mapgen1920.js');
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'old-house', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'old-house', name: 'Ben' });
    await emit(gm, 'settings:update', { ruleset: 'coc7' });
    const L = generateMap1920({ kind: 'manor', size: 'small', seed: 3 });
    const P = 70, px = (q) => [Math.round(q[0] * P), Math.round(q[1] * P)];
    const made = await emit(gm, 'scene:build', {
      name: 'The house', map: { width: L.cols * P, height: L.rows * P, gridSize: P },
      walls: L.walls.map((w) => ({ a: px(w.a), b: px(w.b), kind: w.kind, locked: w.locked, name: w.name, secret: w.secret })),
      devices: [], fog: 'sight',
    });
    const both = () => Promise.all([next(gm, 'scene'), next(pl, 'scene')]);
    let seen = both();
    await emit(gm, 'scene:activate', { id: made.id });
    let [gs, ps] = await seen;
    const hidden = gs.walls.find((w) => w.secret);
    assert.ok(hidden && hidden.kind === 'door' && !hidden.found, 'the GM sees the secret door');
    const theirs = ps.walls.find((w) => w.id === hidden.id);
    assert.deepEqual(Object.keys(theirs).sort(), ['a', 'b', 'id', 'kind'], 'players get a bare wall');
    assert.equal(theirs.kind, 'wall');
    assert.ok(!ps.walls.some((w) => w.secret || w.name === hidden.name && w.kind === 'wall' && w.name), 'no hint of it');
    assert.equal((await emit(pl, 'door:toggle', { id: hidden.id })).error, 'No such door', "players can't open what they haven't found");

    // the GM opens it: found for good, an ordinary door from now on
    seen = both();
    await emit(gm, 'door:toggle', { id: hidden.id });
    [gs, ps] = await seen;
    assert.ok(gs.walls.find((w) => w.id === hidden.id).found);
    const found = ps.walls.find((w) => w.id === hidden.id);
    assert.equal(found.kind, 'door'); assert.ok(found.open);
    seen = both();
    assert.ok((await emit(pl, 'door:toggle', { id: hidden.id })).ok, 'and players can shut it again');
    [, ps] = await seen;
    assert.equal(ps.walls.find((w) => w.id === hidden.id).kind, 'door', 'still a door once closed');

    // the GM can make any door secret (and it is hidden again)
    const plain = gs.walls.find((w) => w.kind === 'door' && !w.secret && w.name !== 'Front door');
    seen = both();
    await emit(gm, 'wall:update', { id: plain.id, secret: true });
    [, ps] = await seen;
    assert.equal(ps.walls.find((w) => w.id === plain.id).kind, 'wall');
  } finally { gm.close(); pl.close(); }
});

test('generated maps: walls, devices, and the security console working them', async () => {
  const { generateMap } = await import('../shared/mapgen.js');
  const gm = client(), pl = client();
  try {
    const g = await emit(gm, 'join', { room: 'heist', name: 'Flick', gmPassword: 'secret' });
    const p = await emit(pl, 'join', { room: 'heist', name: 'Ben' });
    await emit(gm, 'settings:update', { ruleset: 'cpr' });
    const L = generateMap({ kind: 'server', size: 'small', seed: 5 });
    const P = 70, px = (q) => [Math.round(q[0] * P), Math.round(q[1] * P)];
    const build = {
      name: 'Colo hall', title: L.title, map: { width: L.cols * P, height: L.rows * P, gridSize: P },
      walls: L.walls.map((w) => ({ a: px(w.a), b: px(w.b), kind: w.kind, locked: w.locked, name: w.name })),
      devices: L.devices.map((d) => ({ ...d, x: Math.round(d.x * P), y: Math.round(d.y * P) })),
      rooms: L.rooms, fog: 'sight', security: true,
    };
    assert.equal((await emit(pl, 'scene:build', build)).error, 'GM only');
    const made = await emit(gm, 'scene:build', build);
    assert.ok(made.ok && made.devices === L.devices.length);
    const sceneP = next(gm, 'scene');
    await emit(gm, 'scene:activate', { id: made.id });
    const sc = await sceneP;
    assert.equal(sc.walls.length, L.walls.filter((w) => w.a.join() !== w.b.join()).length);
    assert.equal(sc.fog.mode, 'sight');
    const lock = sc.devices.find((d) => d.type === 'lock');
    const cam = sc.devices.find((d) => d.type === 'camera');
    const turret = sc.devices.find((d) => d.type === 'turret');
    const door = sc.walls.find((w) => w.id === lock.wall);
    assert.ok(door.locked, 'the door starts locked');
    assert.ok(sc.tokens.some((t) => t.id === turret.token), 'the turret is a token');

    // the security console in the Thaw props now describes this building, linked to the map
    await emit(gm, 'prop:show', { coll: 'thaw', file: 'security.html', to: 'all' });
    const api = (key) => `${URL}/p/${key}/thaw/__lantern`;
    const sec = JSON.parse((await (await fetch(`${api(p.propKey)}/state`)).json()).state['security.v1']);
    assert.equal(sec.scene, made.id);
    assert.equal(sec.devices.length, L.devices.length);
    assert.ok(sec.devices.every((d) => d.ref && d.node));

    // players don't know about the cameras until they've hacked one
    const plScene = async () => { const s = next(pl, 'scene'); await emit(gm, 'token:add', { x: 0, y: 0, label: 'nudge' }); return s; };
    assert.deepEqual((await plScene()).devices, []);

    const work = (ref, state) => fetch(`${api(p.propKey)}/device`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ref, state }) });
    assert.equal((await work(lock.id, 'unlocked')).status, 200);
    assert.equal((await work(cam.id, 'looped')).status, 200);
    assert.equal((await work(turret.id, 'slaved')).status, 200);
    assert.equal((await work(cam.id, 'exploded')).status, 400);
    assert.equal((await work('nope', 'looped')).status, 404);
    const alarmP = next(pl, 'alarm');
    const alarm = sc.devices.find((d) => d.type === 'alarm');
    assert.equal((await work(alarm.id, 'triggered')).status, 200);
    assert.equal((await alarmP).name, alarm.name);

    const after = await plScene();
    assert.equal(after.walls.find((w) => w.id === lock.wall).locked, false, 'the door unlocked');
    assert.deepEqual(after.devices.map((d) => d.id), [cam.id], 'the hacked camera is theirs to see through');
    const tt = after.tokens.find((t) => t.id === turret.token);
    assert.deepEqual(tt.owners, ['*']); assert.match(tt.label, /yours/);
    // the hacked camera shows the party what it sees (explored fog)
    assert.notEqual(after.fog.explored, sc.fog.explored);
    // the door can now be opened by a player; locking it again shuts it
    assert.ok((await emit(pl, 'door:toggle', { id: lock.wall })).ok);
    await work(lock.id, 'locked');
    const relocked = await plScene();
    const d2 = relocked.walls.find((w) => w.id === lock.wall);
    assert.ok(d2.locked && !d2.open);
  } finally { gm.close(); pl.close(); }
});

test('opening a .lantern module: GM only, into a blank game, both the new format and an old zip', async () => {
  const { writeLantern } = await import('../modulefile.js');
  const { zipSync } = await import('fflate');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-mod-'));
  const gm = client(), pl = client();
  try {
    const gj = await emit(gm, 'join', { room: 'gallows', name: 'Flick', gmPassword: 'secret' });
    const pj = await emit(pl, 'join', { room: 'gallows', name: 'Portia' });
    const pic = 'a1b2c3d4e5f60718293a4b5c.png';
    const pdfId = 'abcdef0123456789';
    const head = {
      format: 1,
      meta: { title: 'The Haunting of Gallows Hill', ruleset: 'coc7', visibility: 'private', pdfs: [{ id: pdfId, title: 'Players’ guide', share: 'all' }] },
      snapshot: {
        scenes: [{ id: 's1', name: 'The Hill', map: { image: `/uploads/${pic}`, width: 1400, height: 1000, gridSize: 70 },
          tokens: [{ id: 't1', x: 70, y: 70, label: 'Ghost', sheetId: 'sh1', hidden: true }],
          walls: [{ id: 'w1', a: { x: 0, y: 0 }, b: { x: 140, y: 0 }, kind: 'door', locked: true }],
          devices: [{ id: 'd1', kind: 'lock', wall: 'w1' }] }],
        activeScene: 's1',
        sheets: [{ id: 'sh1', owner: '', system: 'coc7', data: { name: 'The Ghost' } }],
        notes: [{ id: 'n1', title: 'Arrival', body: 'Read [[pdf:Players’ guide#1]].', folder: 'Chapter 1', share: 'all' }],
        handouts: [{ id: 'h1', name: 'The Letter', group: 'Chapter 1', image: `/uploads/${pic}`, width: 10, height: 10, shown: true }],
        page: { title: 'Gallows Hill', description: 'A small town with a big secret.' },
        tables: [{ id: 'c:x', name: 'Hill weather', group: 'Gallows', rows: [{ min: 1, max: 1, text: 'Fog' }, { min: 2, max: 2, text: 'Rain' }] }, { name: '', rows: [] }],
        npcs: [{ id: 'q', name: 'The Hangman', system: 'coc7', group: 'Gallows', about: 'Still on duty.', image: `/uploads/${pic}`, data: { name: 'The Hangman' } }],
      },
      docs: [{ id: pdfId, title: 'Players’ guide', pages: 1 }],
    };
    fs.writeFileSync(path.join(tmp, pic), Buffer.from('89504e470d0a1a0a', 'hex'));
    fs.writeFileSync(path.join(tmp, 'g.pdf'), '%PDF-1.4\n%%EOF\n');
    const file = path.join(tmp, 'Gallows Hill.lantern');
    await writeLantern(file, head, [{ name: `uploads/${pic}`, file: path.join(tmp, pic) }, { name: `pdfs/${pdfId}.pdf`, file: path.join(tmp, 'g.pdf') }]);
    const post = (token, f = file) => {
      const fd = new FormData();
      fd.append('file', new Blob([fs.readFileSync(f)]), path.basename(f));
      return fetch(`${URL}/api/import-module`, { method: 'POST', body: fd, headers: token ? { 'x-upload-token': token } : {} });
    };
    assert.equal((await post(null)).status, 401, 'strangers cannot');
    assert.equal((await post(pj.uploadToken)).status, 403, 'players cannot');
    fs.writeFileSync(path.join(tmp, 'junk.lantern'), 'not a module');
    const bad = await post(gj.uploadToken, path.join(tmp, 'junk.lantern'));
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /isn't a Lantern module/);

    const scenesP = next(gm, 'scenes');
    const res = await post(gj.uploadToken);
    assert.equal(res.status, 200);
    const { report } = await res.json();
    assert.deepEqual([report.title, report.scenes, report.notes, report.handouts, report.sheets, report.pdfs, report.tables, report.npcs], ['The Haunting of Gallows Hill', 1, 1, 1, 1, 1, 1, 1]);
    const scenes = await scenesP;
    assert.deepEqual(scenes.list.map((s) => s.name), ['The Hill'], 'the blank Scene 1 made way for the module');
    assert.ok(fs.existsSync(path.join(dataDir, 'uploads', pic)), 'its pictures are unpacked');

    // everything is in the game, and nothing is shown to players
    const saved = await (async () => { await new Promise((r) => setTimeout(r, 1200)); return JSON.parse(fs.readFileSync(path.join(dataDir, 'rooms', 'gallows.json'), 'utf8')); })();
    const sc = saved.scenes[0];
    assert.equal(saved.activeScene, sc.id);
    assert.equal(sc.map.image, `/uploads/${pic}`);
    assert.equal(sc.tokens[0].sheetId, saved.sheets[0].id, 'tokens follow their sheets to the new ids');
    assert.equal(sc.tokens[0].hidden, true);
    assert.equal(sc.devices[0].wall, sc.walls[0].id, 'devices still point at their walls');
    assert.deepEqual([saved.sheets[0].owner, saved.sheets[0].data.name], ['Flick', 'The Ghost']);
    assert.deepEqual([saved.notes[0].title, saved.notes[0].folder, saved.notes[0].share], ['Arrival', 'Chapter 1', 'none']);
    assert.deepEqual([saved.handouts[0].name, saved.handouts[0].shown], ['The Letter', false]);
    assert.equal(saved.settings.ruleset, 'coc7');
    assert.equal(saved.page.title, 'Gallows Hill');
    assert.deepEqual([saved.tables[0].name, saved.tables[0].group, saved.tables[0].rows.length], ['Hill weather', 'Gallows', 2], 'the module brings its random tables (a broken one is left out)');
    assert.notEqual(saved.tables[0].id, 'c:x');
    assert.deepEqual([saved.npcs[0].name, saved.npcs[0].image], ['The Hangman', `/uploads/${pic}`]);
    const lib = JSON.parse(fs.readFileSync(path.join(dataDir, 'library', 'library.json'), 'utf8'));
    const doc = (lib.docs || lib).find((d) => d.id === pdfId);
    assert.equal(doc?.title, 'Players’ guide', 'the PDF is in the library, keeping its id');
    assert.equal(doc.share.gallows, 'all', 'shared with the players as the module had it');

    // an older zip-style .lantern, a folder down (as a Mac re-zips it), adds to a game that's already going
    const entries = { 'Gallows Hill/lantern-module.json': new TextEncoder().encode(JSON.stringify({ ...head, meta: { ...head.meta, title: 'Act Two' } })), '__MACOSX/Gallows Hill/._x': new Uint8Array([0]) };
    entries[`Gallows Hill/uploads/${pic}`] = fs.readFileSync(path.join(tmp, pic));
    const zipFile = path.join(tmp, 'Act Two.zip');
    fs.writeFileSync(zipFile, zipSync(entries));
    const r2 = await post(gj.uploadToken, zipFile);
    assert.equal(r2.status, 200);
    assert.equal((await r2.json()).report.title, 'Act Two');
    await new Promise((r) => setTimeout(r, 1200));
    const again = JSON.parse(fs.readFileSync(path.join(dataDir, 'rooms', 'gallows.json'), 'utf8'));
    assert.equal(again.scenes.length, 2, 'added alongside, not replacing');
    assert.equal(again.tables.length, 1, 'a table with the same name isn\'t added twice');
    assert.equal(again.npcs.length, 2);
    assert.equal(again.page.title, 'Gallows Hill', "a game that's going keeps its own page");

    // a module that's just a Traveller market: its catalogue goes server-wide and a blank game picks it up
    const gm2 = client();
    try {
      const g2 = await emit(gm2, 'join', { room: 'mkt-mod', name: 'Flick', gmPassword: 'secret' });
      const mhead = { format: 1, meta: { title: 'Market', ruleset: 'traveller', visibility: 'private' }, snapshot: {
        market: { catalogue: { name: 'Test Supply Catalogue', items: [{ cat: 'armour', name: 'Vest', tl: 8, price: 500, kg: 1, law: 6, kind: 'armour', protection: 4 }, { cat: 'augments', name: 'Eye', tl: 12, price: 5000 }, { name: '' }] },
          settings: { builtin: false, open: true, catalogue: 'other' } } } };
      const mfile = path.join(tmp, 'Market.lantern');
      await writeLantern(mfile, mhead, []);
      const marketP = new Promise((res) => gm2.on('market', (x) => { if (x) res(x); }));
      const r3 = await post(g2.uploadToken, mfile);
      assert.equal(r3.status, 200);
      assert.equal((await r3.json()).report.market, 2);
      const m = await marketP;
      assert.deepEqual([m.catalogue, m.catalogueName, m.items.length, m.builtin, m.open], ['test-supply-catalogue', 'Test Supply Catalogue', 2, false, false], 'uses the catalogue, closed until the GM opens it');
      assert.ok(fs.existsSync(path.join(dataDir, 'market-catalogues', 'test-supply-catalogue.json')));
    } finally { gm2.close(); }
  } finally { gm.close(); pl.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('custom dice: saved per person with the campaign, cleaned, and sent back on joining', async () => {
  const a = client();
  try {
    await emit(a, 'join', { room: 'dicestyles', name: 'Rick' });
    const bad = await emit(a, 'dice:style', { style: { body: 'blood' } });
    assert.match(bad.error, /pick a colour/);
    const r = await emit(a, 'dice:style', { style: { body: '#7A1020', finish: 'pearl', pattern: 'marble', picture: 'http://x/y.png' } });
    assert.deepEqual([r.style.body, r.style.finish, r.style.picture], ['#7a1020', 'pearl', null]);
    // the free app: every material is there
    assert.equal((await emit(a, 'dice:style', { style: { body: '#0b0b2a', finish: 'eldritch' } })).style.finish, 'eldritch');
    assert.equal((await emit(a, 'dice:style', { style: { body: '#7A1020', finish: 'pearl', pattern: 'marble' } })).style.finish, 'pearl');
  } finally { a.close(); }
  const b = client();
  try {
    const back = next(b, 'dice:style'), unlocks = next(b, 'dice:unlocks');
    await emit(b, 'join', { room: 'dicestyles', name: 'Rick' });
    assert.equal(await unlocks, null, 'nothing locked without an add-on');
    assert.equal((await back).body, '#7a1020', 'your dice come back when you rejoin');
    await new Promise((res) => setTimeout(res, 1200));
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'rooms', 'dicestyles.json'), 'utf8'));
    assert.equal(saved.diceStyles.Rick.pattern, 'marble');
  } finally { b.close(); }
});

test('dice designer sets and token designer tokens: no add-on, so the browser keeps them; tokens for characters', async () => {
  const gm = client();
  try {
    await emit(gm, 'join', { room: 'tokendesign', name: 'Keeper', gmPassword: 'secret' });
    assert.equal((await emit(gm, 'dice:sets', {})).sets, null);
    assert.equal((await emit(gm, 'tokens:get', {})).tokens, null);
    assert.equal((await emit(gm, 'tokens:save', { tokens: [] })).tokens, null);
    const set = await emit(gm, 'dice:style', { style: { body: '#101010', finish: 'obsidian', overlay: 'galaxy', rim: 'royal', dice: { d20: { body: '#aa0000', finish: 'garnet' } } } });
    assert.equal(set.style.dice.d20.finish, 'garnet');
    const pic = '/uploads/0123456789abcdef0123.png';
    const { id: sheetId } = await emit(gm, 'sheet:create', { system: 'generic', data: { name: 'Hale' } });
    const t = await emit(gm, 'token:from-sheet', { sheetId, x: 0, y: 0 });
    assert.ok(t.ok, t.error);
    const scene = next(gm, 'scene');
    assert.ok((await emit(gm, 'sheet:token', { sheetId, image: pic })).ok);
    const tok = (await scene).tokens.find((x) => x.sheetId === sheetId);
    assert.deepEqual([tok.image, tok.framed], [pic, true], 'the token on the map changes');
    assert.match((await emit(gm, 'sheet:token', { sheetId, image: 'https://elsewhere/x.png' })).error, /isn't on this server/);
    const add = await emit(gm, 'token:add', { label: 'Cultist', image: pic, framed: true });
    assert.ok(add.ok);
    // character cards: shown in chat, kept with the character
    assert.ok((await emit(gm, 'card:show', { sheetId, image: pic })).ok);
    assert.ok((await emit(gm, 'sheet:card', { sheetId, image: pic, design: { theme: 'gothic', layout: 'framed' } })).ok);
    assert.match((await emit(gm, 'card:show', { sheetId, image: 'https://x/y.png' })).error, /isn't on this server/);
  } finally { gm.close(); }
});

test('game plugins: the GM installs one, turns it on, plays its game; its rolls keep their outcome table', async () => {
  const gm = client(), pl = client();
  try {
    const gj = await emit(gm, 'join', { room: 'plugged', name: 'Flick', gmPassword: 'secret' });
    const pj = await emit(pl, 'join', { room: 'plugged', name: 'Portia' });
    const zip = await (await fetch(`${URL}/api/plugins/example.zip`)).arrayBuffer();
    const send = (token) => { const fd = new FormData(); fd.append('file', new Blob([zip], { type: 'application/zip' }), 'hearth.zip'); return fetch(`${URL}/api/plugins`, { method: 'POST', body: fd, headers: { 'x-upload-token': token } }); };
    assert.equal((await send(pj.uploadToken)).status, 403, 'players can’t add plugins');
    const seen = next(pl, 'plugins');
    const res = await (await send(gj.uploadToken)).json();
    assert.equal(res.name, 'Hearth & Hazard');
    const list = await seen;
    assert.equal(list[0].key, res.key, 'it’s on in the campaign it was added from, for everyone');
    const rs = list[0].ruleset;
    assert.match(rs, /^p:[a-f0-9]{12}$/);
    // its panels are a prop collection in this campaign
    const props = next(gm, 'props');
    await emit(gm, 'plugins:enable', { key: res.key, on: true });
    assert.ok((await props).some((c) => c.id === `plugin-${res.key}` && c.pages[0].file === 'clocks.html'));
    // play its game; combat initiative uses its dice
    assert.ok((await emit(gm, 'settings:update', { ruleset: rs })).ok);
    assert.match((await emit(gm, 'plugins:enable', { key: res.key, on: false })).error, /pick another ruleset first/);
    assert.equal((await emit(pl, 'plugins:enable', { key: res.key, on: false })).error, 'GM only');
    // a roll with its outcome table keeps it (cleaned)
    const chat = next(pl, 'chat');
    await emit(gm, 'roll:digital', { expr: '3d6kh1', label: 'Might', meta: { outcome: { bands: [{ min: 6, text: 'It works', tone: 'good' }, { max: 5, text: 'x'.repeat(99), tone: 'odd' }], crit: { face: 6, count: 2, text: 'Triumph' } } } });
    const m = await chat;
    assert.equal(m.meta.outcome.bands[1].text.length, 40);
    assert.equal(m.meta.outcome.bands[1].tone, 'neutral');
    assert.equal(m.meta.outcome.crit.text, 'Triumph');
    // a campaign without it can't pick its game
    const other = client();
    try {
      await emit(other, 'join', { room: 'unplugged', name: 'Ben', gmPassword: 'secret' });
      assert.match((await emit(other, 'settings:update', { ruleset: rs })).error, /Turn that plugin on/);
      // it was added in another game, so it isn't listed here and can't be turned on or removed from here
      assert.ok(!(await emit(other, 'plugins:list', {})).plugins.some((p) => p.key === res.key));
      assert.equal((await emit(other, 'plugins:enable', { key: res.key, on: true })).error, 'No such plugin');
      assert.equal((await emit(other, 'plugins:remove', { key: res.key })).error, 'No such plugin');
    } finally { other.close(); }
    // turned off, it's still listed in its own game
    assert.ok((await emit(gm, 'settings:update', { ruleset: 'generic' })).ok);
    assert.ok((await emit(gm, 'plugins:enable', { key: res.key, on: false })).ok);
    const mine = (await emit(gm, 'plugins:list', {})).plugins.find((p) => p.key === res.key);
    assert.deepEqual([mine.on, mine.has.system, mine.has.panels], [false, true, 1]);
    assert.equal((await fetch(`${URL}/api/plugins/${res.key}.zip?t=${pj.uploadToken}`)).status, 403);
    assert.equal((await fetch(`${URL}/api/plugins/${res.key}.zip?t=${gj.uploadToken}`)).headers.get('content-type'), 'application/zip');
  } finally { gm.close(); pl.close(); }
});

test('GM prep: own tables and NPCs are GM only; table rolls are secret unless shown', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'prep', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'prep', name: 'Portia' });
    await emit(gm, 'settings:update', { ruleset: 'coc7' });
    let playerGotLib = false;
    pl.on('gmlib', () => { playerGotLib = true; });
    const seen = [];
    pl.on('chat', (m) => seen.push(m));

    assert.match((await emit(pl, 'tables:save', { table: { name: 'Mine', rows: ['a'] } })).error, /GM/);
    assert.match((await emit(gm, 'tables:save', { table: { name: '', rows: ['a'] } })).error, /name/);
    const lib = next(gm, 'gmlib');
    const { id } = await emit(gm, 'tables:save', { table: { name: 'Weird hat', rows: ['a {@Cult name} hat', 'a plain hat'] } });
    assert.equal((await lib).tables[0].name, 'Weird hat');

    // the GM's own table can use built-in ones by name; a secret roll reaches the GM only
    const gmChat = next(gm, 'chat');
    const r = await emit(gm, 'table:roll', { id });
    assert.ok(r.text.endsWith('hat'));
    const m = await gmChat;
    assert.equal(m.visibility, 'gm');
    assert.match(m.text, /^🎲 Weird hat \(d2 → [12]\)/);
    const shown = next(pl, 'chat');
    await emit(gm, 'table:roll', { id: 'coc7:newspaper-headline', show: true });
    assert.match((await shown).text, /Newspaper headline \(d20 → \d+\)/);
    assert.equal(seen.filter((x) => /Weird hat/.test(x.text)).length, 0, 'players never saw the secret roll');
    assert.match((await emit(pl, 'table:roll', { id })).error, /GM/);

    const lib2 = next(gm, 'gmlib');
    const n = await emit(gm, 'npcs:save', { npc: { name: 'Mrs Pratt', system: 'coc7', group: 'Arkham', about: 'Landlady', data: { name: 'Mrs Pratt', chars: { POW: 70 } }, image: 'javascript:alert(1)' } });
    const got = (await lib2).npcs.find((x) => x.id === n.id);
    assert.equal(got.group, 'Arkham'); assert.equal(got.image, null); assert.equal(got.data.chars.POW, 70);
    assert.match((await emit(pl, 'npcs:save', { npc: { name: 'x' } })).error, /GM/);
    const lib3 = next(gm, 'gmlib');
    await emit(gm, 'npcs:delete', { id: n.id });
    await emit(gm, 'tables:delete', { id });
    const after = await lib3;
    assert.equal(after.npcs.length, 0);
    assert.ok(!playerGotLib, 'players never get the GM library');
  } finally { gm.close(); pl.close(); }
});

test('settings on top of a ruleset, and 2d20 Momentum/Threat pools', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'settings-test', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'settings-test', name: 'Portia' });
    await new Promise((r) => setTimeout(r, 150)); // let the join's own settings arrive first
    // a ruleset and a setting in one go; a new setting brings its theme
    const st = next(pl, 'settings');
    assert.ok((await emit(gm, 'settings:update', { ruleset: 'swade', setting: 'deadlands' })).ok);
    const s1 = await st;
    assert.equal(s1.ruleset, 'swade');
    assert.equal(s1.setting, 'deadlands');
    assert.equal(s1.theme, 'western');
    assert.match((await emit(gm, 'settings:update', { setting: 'vaesen' })).error, /isn’t for this campaign’s game/);
    assert.equal((await emit(pl, 'settings:update', { setting: null })).error, 'GM only');
    // changing game drops a setting that doesn't fit; Tales from the Loop picks its own ruleset
    await emit(gm, 'settings:update', { ruleset: 'fate' });
    await emit(gm, 'settings:update', { setting: 'tftl' });
    const s2 = await (async () => { const p = next(pl, 'settings'); await emit(gm, 'settings:update', { soundOn: 'all' }); return p; })();
    assert.equal(s2.ruleset, 'tftl');
    assert.equal(s2.setting, undefined);
    // pools: anyone moves Momentum (0–6), only the GM moves Threat
    await emit(gm, 'settings:update', { ruleset: '2d20', setting: 'achtung-2d20' });
    assert.deepEqual((await emit(pl, 'pools:set', { momentum: 9 })).momentum, 6);
    assert.equal((await emit(pl, 'pools:set', { threat: 3 })).error, 'Only the GM changes Threat');
    const s3 = next(pl, 'settings');
    assert.equal((await emit(gm, 'pools:set', { threat: 4, momentum: 2 })).threat, 4);
    assert.deepEqual((await s3).pools, { momentum: 2, threat: 4 });
    // a 2d20 roll from the sheet keeps its target, focus and complications through the server
    const rolled = next(pl, 'chat');
    await emit(pl, 'roll:digital', { expr: '3d20u12f2c19', meta: { check: { type: 'd20', target: 2 } } });
    const m = await rolled;
    const msg = Array.isArray(m) ? m.at(-1) : m;
    assert.equal(msg.result.mode, 'successes');
    assert.equal(msg.result.parts[0].under, 12);
    assert.equal(msg.meta.check.type, 'd20');
  } finally { gm.close(); pl.close(); }
});

test('progress clocks: the GM adds and fills them, secret ones stay with the GM, a full clock is announced', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'clocks-test', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'clocks-test', name: 'Portia' });
    await new Promise((r) => setTimeout(r, 150));
    assert.equal((await emit(pl, 'clocks:add', { name: 'Nope' })).error, 'GM only');
    let seen = next(pl, 'clocks');
    const { id } = await emit(gm, 'clocks:add', { name: 'Alarm', size: 4 });
    assert.equal((await seen)[0].name, 'Alarm');
    seen = next(pl, 'clocks');
    await emit(gm, 'clocks:add', { name: 'The cult’s ritual', size: 8, secret: true });
    assert.equal((await seen).length, 1, 'players don’t get the secret clock');
    const chat = next(pl, 'chat');
    await emit(gm, 'clocks:update', { id, filled: 9 });
    const m = await chat;
    assert.match((Array.isArray(m) ? m.at(-1) : m).text, /Alarm is full/);
    seen = next(gm, 'clocks');
    await emit(gm, 'clocks:delete', { id });
    assert.deepEqual((await seen).map((c) => c.name), ['The cult’s ritual']);
  } finally { gm.close(); pl.close(); }
});

test('in-game calendar: the ruleset’s default, the GM moves time on, events are announced, secret ones stay with the GM', async () => {
  const gm = client(), pl = client();
  try {
    let seen = next(pl, 'calendar');
    await emit(gm, 'join', { room: 'calendar-test', name: 'Flick', gmPassword: 'secret' });
    await emit(gm, 'settings:update', { ruleset: 'coc7' });
    await emit(pl, 'join', { room: 'calendar-test', name: 'Portia' });
    let cal = await seen;
    assert.equal(cal.kind, 'gregorian');
    assert.equal(cal.show, true);
    await new Promise((r) => setTimeout(r, 150));
    assert.equal((await emit(pl, 'calendar:advance', { days: 1 })).error, 'GM only');
    await emit(gm, 'calendar:event:save', { title: 'The ship sails', day: cal.day + 2 });
    await emit(gm, 'calendar:event:save', { title: 'The ritual', day: cal.day + 2, secret: true });
    seen = next(pl, 'calendar');
    const chats = [];
    const listen = (m) => chats.push(...(Array.isArray(m) ? m : [m]));
    pl.on('chat', listen);
    const res = await emit(gm, 'calendar:advance', { days: 3 });
    assert.equal(res.day, cal.day + 3);
    cal = await seen;
    assert.deepEqual(cal.events.map((e) => e.title), ['The ship sails'], 'players don’t get secret events');
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(chats.some((m) => /3 days pass\. It is now Sunday 18 January 1925/.test(m.text)), chats.map((m) => m.text).join(' | '));
    assert.ok(chats.some((m) => /The ship sails/.test(m.text)));
    assert.ok(!chats.some((m) => /ritual/.test(m.text)), 'the secret event isn’t told to players');
    assert.equal((await emit(gm, 'calendar:set', { kind: 'fantasy' })).ok, true);
    await new Promise((r) => setTimeout(r, 150));
    seen = next(pl, 'calendar');
    await emit(gm, 'calendar:set', { date: { year: 1201, month: 2, date: 4 }, minute: 600 });
    cal = await seen;
    assert.equal(cal.kind, 'fantasy');
    assert.equal(cal.minute, 600);
  } finally { gm.close(); pl.close(); }
});

test('Traveller market: Traveller games only; GM opens it; a player buys onto their own sheet; catalogues stay on the server', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'market-test', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'market-test', name: 'Portia' });
    await new Promise((r) => setTimeout(r, 150));
    assert.match((await emit(gm, 'market:set', { open: true })).error, /Traveller/);
    await emit(gm, 'settings:update', { ruleset: 'traveller' });
    assert.equal((await emit(pl, 'market:buy', { sheetId: 'x', items: [] })).error, 'The market is closed');
    const cat = await emit(gm, 'market:catalogue:add', { name: 'Test list', items: [{ cat: 'tools', name: 'Wrench', tl: 5, price: 20, kg: 1 }] });
    assert.equal(cat.count, 1);
    assert.equal((await emit(gm, 'market:set', { open: true, catalogue: cat.id, tl: 9, starport: 'C', law: 0 })).ok, true);
    const sheet = await emit(pl, 'sheet:create', { system: 'traveller', data: { name: 'Jax', credits: 'Cr100' } });
    const bought = await emit(pl, 'market:buy', { sheetId: sheet.id, items: [{ id: 'c-wrench-0', qty: 1 }, { id: 'rope', qty: 1 }] });
    assert.equal(bought.ok, true, bought.error);
    assert.equal(bought.spent, 30);
    assert.equal(bought.left, 70);
    const refused = await emit(pl, 'market:buy', { sheetId: sheet.id, items: [{ id: 'combat', qty: 1 }] });
    assert.match(refused.error, /Not on sale here/);
    const poor = await emit(pl, 'market:buy', { sheetId: sheet.id, items: [{ id: 'mesh', qty: 1 }, { id: 'powerpack', qty: 1 }, { id: 'c-wrench-0', qty: 3 }] });
    assert.match(poor.error, /Not enough credits/);
    assert.equal((await emit(pl, 'market:catalogue:add', { name: 'x', items: [{ name: 'y' }] })).error, 'GM only');
    assert.equal((await emit(gm, 'market:catalogue:remove', { id: cat.id })).ok, true);
  } finally { gm.close(); pl.close(); }
});

test('free music: the GM browses the (cached) catalogue and adds a track that keeps its credit', async () => {
  // no network in tests: seed the catalogue cache and the downloaded file
  fs.mkdirSync(path.join(dataDir, 'freemusic'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'freemusic', 'catalogue.json'), JSON.stringify([{ title: 'Tavern Jig', filename: 'Tavern Jig.mp3', length: '00:02:05', feel: 'Medieval, Bouncy' }]));
  fs.mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'uploads', 'freemusic-tavern-jig.mp3'), Buffer.concat([Buffer.from('ID3'), Buffer.alloc(4000)]));
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'music-test', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'music-test', name: 'Portia' });
    assert.equal((await emit(pl, 'audio:free:list', {})).error, 'GM only');
    const list = await emit(gm, 'audio:free:list', { mood: 'tavern' });
    assert.deepEqual(list.pieces.map((p) => p.title), ['Tavern Jig']);
    assert.ok(list.moods.horror);
    const done = next(gm, 'audio:free:done');
    const audio = next(gm, 'audio');
    assert.ok((await emit(gm, 'audio:free:add', { filename: 'Tavern Jig.mp3' })).pending);
    assert.equal((await done).name, 'Tavern Jig');
    const t = (await audio).tracks.find((x) => x.name === 'Tavern Jig');
    assert.equal(t.url, '/uploads/freemusic-tavern-jig.mp3');
    assert.equal(t.duration, 125);
    assert.match(t.credit, /Kevin MacLeod \(incompetech\.com\)/);
    assert.match((await emit(gm, 'audio:free:add', { filename: 'Nope.mp3' })).error, /isn’t in the music list/);
  } finally { gm.close(); pl.close(); }
});

test('token art library: the GM adds a zip, it is sorted by genre, everyone can use it, the GM can remove it; tokens go into another scene', async () => {
  const { zipSync } = await import('fflate');
  const gm = client(), pl = client();
  try {
    const gj = await emit(gm, 'join', { room: 'artful', name: 'Flick', gmPassword: 'secret' });
    const pj = await emit(pl, 'join', { room: 'artful', name: 'Portia' });
    const png = (n) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, n]);
    const zip = zipSync({
      'Pack/Creatures/Undead/Ghoul_A1_Medium_Undead_01.png': png(1),
      'Pack/Creatures/Mounts/Horse_A1_Large_Beast_01.png': png(2),
      'Pack/Creatures/Mounts/Horse_Copy.png': png(2),
      '__MACOSX/Pack/._Ghoul.png': png(3),
      'Pack/notes.txt': new TextEncoder().encode('hello'),
    });
    const up = (token) => { const fd = new FormData(); fd.append('name', 'Test pack'); fd.append('credit', 'Made for the tests'); fd.append('file', new Blob([zip], { type: 'application/zip' }), 'pack.zip'); return fetch(`${URL}/api/token-art`, { method: 'POST', body: fd, headers: { 'x-upload-token': token } }); };
    assert.equal((await up(pj.uploadToken)).status, 403, 'players cannot add art');
    const res = await up(gj.uploadToken);
    assert.equal(res.status, 200);
    const added = await res.json();
    assert.equal(added.added, 2, 'the same picture twice is kept once');
    const list = await (await fetch(`${URL}/api/token-art`, { headers: { 'x-upload-token': pj.uploadToken } })).json();
    assert.equal(list.canManage, false);
    assert.equal(list.collections[0].name, 'Test pack');
    const ghoul = list.items.find((t) => t.name === 'Ghoul');
    assert.ok(ghoul.genres.includes('cosmic'));
    assert.equal(list.items.find((t) => t.name === 'Horse').size, 2);
    assert.equal((await fetch(`${URL}/token-art/${ghoul.file}`)).status, 200);
    assert.equal((await fetch(`${URL}/token-art/index.json`)).status, 404, 'the index is not served');
    assert.equal((await fetch(`${URL}/api/token-art`)).status, 401);
    // removing: players can't, the GM can, and the pictures go
    assert.equal((await fetch(`${URL}/api/token-art/${added.collection.id}/delete`, { method: 'POST', headers: { 'x-upload-token': pj.uploadToken } })).status, 403);
    assert.equal((await fetch(`${URL}/api/token-art/${added.collection.id}/delete`, { method: 'POST', headers: { 'x-upload-token': gj.uploadToken } })).status, 200);
    assert.equal((await (await fetch(`${URL}/api/token-art`, { headers: { 'x-upload-token': gj.uploadToken } })).json()).items.length, 0);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal((await fetch(`${URL}/token-art/${ghoul.file}`)).status, 404);
    // "Put in" another scene: the token lands in the middle of that scene's map at its size
    const { id: sceneId } = await emit(gm, 'scene:create', { name: 'Crypt', map: { width: 1000, height: 800, gridSize: 100 } });
    assert.ok(sceneId, 'a second scene');
    assert.ok((await emit(gm, 'token:add', { label: 'Ghoul', size: 2, framed: true, sceneId })).id);
    const crypt = await new Promise((r) => { gm.once('scene', r); emit(gm, 'scene:view', { id: sceneId }); });
    const tok = crypt.tokens.find((t) => t.label === 'Ghoul');
    assert.deepEqual([tok.x, tok.y, tok.size, tok.framed], [500, 400, 2, true]);
    assert.equal(tok.sceneId, undefined, 'the scene id is not kept on the token');
    assert.equal((await emit(pl, 'token:add', { label: 'x', sceneId })).error, 'GM only');
  } finally { gm.close(); pl.close(); }
});

test('GM cues: saved per game, GM only, run music and the screen glow for everyone', async () => {
  const gm = client(), pl = client();
  try {
    const gj = await emit(gm, 'join', { room: 'cues', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'cues', name: 'Portia' });
    const tone = fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'tone.mp3'));
    const fd = new FormData();
    fd.append('kind', 'music'); fd.append('duration', '60');
    fd.append('file', new Blob([tone], { type: 'audio/mpeg' }), 'battle.mp3');
    const { id: track } = await (await fetch(`${URL}/api/audio`, { method: 'POST', body: fd, headers: { 'x-upload-token': gj.uploadToken } })).json();

    assert.equal((await emit(pl, 'cues:save', { cue: { name: 'x' } })).error, 'GM only');
    let gotCues = false;
    pl.on('cues', () => { gotCues = true; });
    const cuesP = next(gm, 'cues');
    const saved = await emit(gm, 'cues:save', { cue: { name: 'Combat!', keys: 'Ctrl+Alt+Digit2', actions: [
      { type: 'music.play', track }, { type: 'lights.look', color: '#d81e1e', bri: 85, fx: 'pulse', screen: true },
    ] } });
    assert.ok(saved.ok);
    const list = await cuesP;
    assert.equal(list[0].name, 'Combat!');
    // a second cue on the same key takes it over
    await emit(gm, 'cues:save', { cue: { name: 'Other', keys: 'Ctrl+Alt+Digit2', actions: [{ type: 'music.stop' }] } });

    assert.equal((await emit(pl, 'cue:run', { id: saved.id })).error, 'GM only');
    const audioP = next(pl, 'audio');
    const moodP = next(pl, 'mood');
    const res = await emit(gm, 'cue:run', { id: saved.id });
    assert.ok(res.ok);
    assert.deepEqual(res.misses, []);
    const a = await audioP;
    assert.ok(a.music.playing && a.music.trackId === track);
    const mood = await moodP;
    assert.equal(mood.color, '#d81e1e');
    assert.equal(mood.fx, 'pulse');

    // a one-off (the editor's Try), and a missing track is reported, not fatal
    const flashP = next(pl, 'mood:flash');
    const tried = await emit(gm, 'cue:run', { actions: [{ type: 'lights.flash', color: '#ffffff' }, { type: 'effect.play', track: 'gone' }] });
    assert.equal(tried.misses.length, 1);
    assert.equal((await flashP).color, '#ffffff');

    // late joiners see the glow; players never get the cue list
    const late = client();
    const lateMood = next(late, 'mood');
    await emit(late, 'join', { room: 'cues', name: 'Ben' });
    assert.equal((await lateMood).color, '#d81e1e');
    late.close();
    assert.equal(gotCues, false);

    // lights: without a bridge, the status says so
    const st = await emit(gm, 'lights:status', {});
    assert.equal(st.paired, false);
    assert.equal((await emit(gm, 'lights:pair', { ip: 'nope' })).error.includes('address'), true);

    await new Promise((r) => setTimeout(r, 1300));
    const room = JSON.parse(fs.readFileSync(path.join(dataDir, 'rooms', 'cues.json'), 'utf8'));
    assert.equal(room.cues.length, 2);
    assert.equal(room.cues.find((c) => c.name === 'Combat!').keys, '');
    assert.equal(room.cues.find((c) => c.name === 'Other').keys, 'Ctrl+Alt+Digit2');
  } finally { gm.close(); pl.close(); }
});

test('recap, table display and deleting a campaign', async () => {
  const gm = client(), pl = client(), tv = client();
  try {
    await emit(gm, 'join', { room: 'tvgame', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'tvgame', name: 'Portia' });
    for (let i = 0; i < 6; i++) await emit(pl, 'chat:send', { text: `Line ${i}: we head down into the cellar with the lantern` });
    // the recap: only the GM drafts; publishing puts it on the page for everyone
    assert.equal((await emit(pl, 'recap:days', {})).error, 'GM only');
    const days = await emit(gm, 'recap:days', {});
    assert.ok(days.day);
    const draft = await emit(gm, 'recap:draft', { day: days.day });
    assert.match(draft.recap.markdown, /Portia/);
    const pageP = new Promise((r) => pl.on('page', (p) => p.recap && r(p)));
    assert.ok((await emit(gm, 'recap:save', { day: days.day, text: 'They went down. The door slammed.', publish: true })).ok);
    assert.equal((await pageP).recap.text, 'They went down. The door slammed.');
    const playP = next(pl, 'recap:play');
    await emit(gm, 'recap:play', {});
    assert.match((await playP).recap.text, /door slammed/);

    // the table display: joins with the GM's key, only watches, isn't counted as a player
    assert.match((await emit(tv, 'join', { room: 'tvgame', display: 'nope' })).error, /old/);
    const { path: link } = await emit(gm, 'display:link', {});
    const key = new globalThis.URL(link, 'http://x').searchParams.get('display');
    const displaysP = new Promise((r) => gm.on('displays', (l) => l.length && l[0].inW && r(l)));
    const presP = next(pl, 'presence');
    const tj = await emit(tv, 'join', { room: 'tvgame', display: key });
    assert.ok(!(await presP).some((u) => u.name === 'Table'), 'the display isn’t a player');
    assert.ok(tj.ok && tj.display && !tj.isGM);
    assert.ok((await emit(tv, 'display:hello', { inW: 20.5, inH: 11.5, calibrated: true })).ok);
    assert.equal((await displaysP)[0].inW, 20.5);
    assert.match((await emit(tv, 'chat:send', { text: 'hi' })).error, /only shows/);
    const sceneP = new Promise((r) => tv.on('scene', (s) => s.table && r(s)));
    await emit(gm, 'table:set', { x: 300, y: 200, rot: 90 });
    assert.deepEqual((await sceneP).table, { x: 300, y: 200, rot: 90 });

    // deleting: the GM types the name; everyone is sent away; the files go to deleted/
    assert.equal((await emit(pl, 'room:delete', { confirm: 'tvgame' })).error, 'GM only');
    assert.match((await emit(gm, 'room:delete', { confirm: 'wrong' })).error, /Type/);
    const goneP = next(pl, 'room:deleted');
    assert.ok((await emit(gm, 'room:delete', { confirm: 'tvgame' })).ok);
    await goneP;
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(fs.existsSync(path.join(dataDir, 'rooms', 'tvgame.json')), false);
    const bin = fs.readdirSync(path.join(dataDir, 'deleted'));
    assert.ok(bin.some((d) => d.startsWith('tvgame-') && fs.existsSync(path.join(dataDir, 'deleted', d, 'tvgame.json'))));
  } finally { gm.close(); pl.close(); tv.close(); }
});

test('device API: keys, the live stream, state, commands and webhooks', async () => {
  const http = await import('node:http');
  const hooked = [];
  const hookSrv = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { hooked.push(JSON.parse(b)); res.end('ok'); }); });
  await new Promise((r) => hookSrv.listen(0, '127.0.0.1', r));
  const gm = client(), pl = client();
  const ac = new AbortController();
  try {
    await emit(gm, 'join', { room: 'gadgets', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'gadgets', name: 'Portia' });
    assert.equal((await emit(pl, 'device:info', {})).error, 'GM only');
    const info = await emit(gm, 'device:info', {});
    const { listen, control } = info.keys;
    assert.ok(listen && control && listen !== control);
    const api = `${URL}/api/device/gadgets`;
    assert.equal((await fetch(`${api}/state`)).status, 401);
    assert.equal((await fetch(`${api}/state?key=${listen}`)).status, 200);
    assert.equal((await fetch(`${URL}/api/device/nogame/state?key=${listen}`)).status, 404);
    // the listening key can't send commands
    const post = (key, body) => fetch(`${api}?key=${key}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal((await post(listen, { action: 'ping' })).status, 403);

    // webhooks
    assert.ok((await emit(gm, 'device:webhooks', { webhooks: [`http://127.0.0.1:${hookSrv.address().port}/hook`] })).ok);
    assert.match((await emit(gm, 'device:webhooks', { webhooks: ['ftp://x'] })).error, /http/);

    // the stream
    const res = await fetch(`${api}/events?key=${listen}`, { signal: ac.signal });
    assert.equal(res.headers.get('content-type'), 'text/event-stream');
    const reader = res.body.getReader();
    let buf = '';
    const events = [];
    const pump = (async () => {
      for (;;) {
        const { value, done } = await reader.read().catch(() => ({ done: true }));
        if (done) return;
        buf += new TextDecoder().decode(value);
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) { const chunk = buf.slice(0, i); buf = buf.slice(i + 2); const m = /^data: (.*)$/m.exec(chunk); if (m) events.push(JSON.parse(m[1])); }
      }
    })();
    const waitFor = async (fn, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { const e = events.find(fn); if (e) return e; await new Promise((r) => setTimeout(r, 30)); } throw new Error('event never came'); };
    assert.equal((await waitFor((e) => e.type === 'hello')).level, 'listen');

    // a public roll arrives; a secret one doesn't
    await emit(pl, 'roll:digital', { expr: '1d20', label: 'Spot Hidden' });
    await emit(pl, 'roll:digital', { expr: '1d20', label: 'Sneaky', visibility: 'gm' });
    assert.equal((await waitFor((e) => e.type === 'roll')).roll.label, 'Spot Hidden');

    // commands with the control key
    const r = await (await post(control, { action: 'roll', expr: '2d6', label: 'Dice tower', from: 'Tower' })).json();
    assert.ok(r.ok && r.roll.total >= 2 && r.roll.who === 'Tower');
    const chatP = new Promise((res2) => pl.on('chat', (m) => m.kind === 'text' && res2(m)));
    assert.ok((await (await post(control, { action: 'say', text: 'The radio crackles', from: 'Radio' })).json()).ok);
    assert.equal((await chatP).text, 'The radio crackles');
    const moodP = next(pl, 'mood');
    assert.ok((await (await post(control, { action: 'mood', color: '#d81e1e', fx: 'pulse' })).json()).ok);
    assert.equal((await moodP).color, '#d81e1e');
    await waitFor((e) => e.type === 'mood');
    assert.match((await (await post(control, { action: 'cue', name: 'nope' })).json()).error, /No cue/);
    await emit(gm, 'cues:save', { cue: { name: 'Combat!', actions: [{ type: 'lights.flash', color: '#ffffff' }] } });
    assert.ok((await (await post(control, { action: 'cue', name: 'combat!' })).json()).ok);
    await waitFor((e) => e.type === 'cue' && e.name === 'Combat!');
    assert.match((await (await post(control, { action: 'next' })).json()).error, /hasn’t started/);
    assert.match((await (await post(control, { action: 'dance' })).json()).error, /Unknown action/);

    // the webhook got events too
    const t0 = Date.now();
    while (!hooked.some((e) => e.type === 'roll') && Date.now() - t0 < 3000) await new Promise((r2) => setTimeout(r2, 30));
    assert.ok(hooked.some((e) => e.type === 'roll' && e.game === 'gadgets'));
    assert.ok(!hooked.some((e) => e.roll?.label === 'Sneaky'), 'secret rolls stay secret');

    // new keys cut off the old ones
    const fresh = await emit(gm, 'device:keys:new', {});
    assert.notEqual(fresh.keys.control, control);
    assert.equal((await post(control, { action: 'ping' })).status, 401);
    ac.abort();
    await pump;
  } finally { ac.abort(); gm.close(); pl.close(); hookSrv.close(); }
});

test('note folders: make, nest, move, rename, delete; GM layer tokens stay with the GM', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'folders', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'folders', name: 'Portia' });
    const folders = (s) => new Promise((r) => s.once('notes:folders', r));
    // empty folders, nested as deep as you like
    let f = folders(gm);
    assert.ok((await emit(gm, 'notes:folder:add', { path: 'Chapter 1/Arkham/Clues/Hidden/Deeper' })).ok);
    assert.deepEqual(await f, ['Chapter 1/Arkham/Clues/Hidden/Deeper']);
    assert.equal((await emit(gm, 'notes:folder:add', { path: '  ' })).error, 'Give the folder a name');
    // players don't see the GM's folders, and have their own
    f = folders(pl);
    await emit(pl, 'notes:folder:add', { path: 'Suspects' });
    assert.deepEqual(await f, ['Suspects']);
    // a note in a folder; moving the folder takes the note with it
    const n = await emit(gm, 'notes:create', { title: 'The letter', folder: 'Chapter 1/Arkham' });
    assert.ok((await emit(gm, 'notes:folder:move', { path: 'Chapter 1/Arkham', to: 'Chapter 2/Arkham' })).ok);
    const notesNow = next(gm, 'notes');
    f = folders(gm);
    await emit(gm, 'notes:update', { id: n.id, title: 'The letter' });
    assert.equal((await notesNow).find((x) => x.id === n.id).folder, 'Chapter 2/Arkham');
    assert.deepEqual(await f, ['Chapter 2/Arkham/Clues/Hidden/Deeper']);
    assert.equal((await emit(gm, 'notes:folder:move', { path: 'Chapter 2', to: 'Chapter 2/Inside' })).error, "A folder can't go inside itself");
    // taking a note out of a folder leaves the folder there
    f = folders(gm);
    await emit(gm, 'notes:folder:add', { path: 'Loose' });
    await f;
    const m = await emit(gm, 'notes:create', { title: 'Lonely', folder: 'Solo' });
    f = folders(gm);
    await emit(gm, 'notes:update', { id: m.id, folder: '' });
    assert.ok((await f).includes('Solo'));
    // deleting a folder moves what's in it up a level
    const del = await emit(gm, 'notes:folder:delete', { path: 'Chapter 2' });
    assert.equal(del.moved, 1);
    const after = next(gm, 'notes');
    f = folders(gm);
    await emit(gm, 'notes:update', { id: n.id, body: 'x' });
    assert.equal((await after).find((x) => x.id === n.id).folder, 'Arkham');
    assert.ok((await f).includes('Arkham/Clues/Hidden/Deeper'));

    // handouts: folders inside folders, and moving a folder
    await emit(gm, 'handouts:add', { items: [{ name: 'Map', group: 'Act 1 / Maps', image: '/uploads/0123456789abcdef0123.png' }] });
    const ho = next(gm, 'handouts');
    assert.ok((await emit(gm, 'handouts:move', { from: 'Act 1', to: 'Book/Act One' })).ok);
    assert.equal((await ho)[0].group, 'Book/Act One/Maps');

    // map layers: a GM-layer token never reaches the players, a map-layer one can't be moved by them
    const sec = await emit(gm, 'token:add', { x: 0, y: 0, label: 'Lurker', layer: 'gm', owners: ['Portia'] });
    const scen = await emit(gm, 'token:add', { x: 70, y: 0, label: 'Table', layer: 'map', owners: ['Portia'] });
    await new Promise((r) => setTimeout(r, 120));
    const seen = next(pl, 'scene');
    await emit(gm, 'token:update', { id: scen.id, patch: { label: 'Big table' } });
    const sc = await seen;
    assert.ok(!sc.tokens.some((t) => t.id === sec.id));
    assert.equal(sc.tokens.find((t) => t.id === scen.id).layer, 'map');
    assert.equal((await emit(pl, 'token:move', { id: scen.id, x: 5, y: 5 })).error, "That's not your token");
    // back to the token layer: now the players see it
    const seen2 = next(pl, 'scene');
    await emit(gm, 'token:update', { id: sec.id, patch: { layer: 'tokens' } });
    const t2 = (await seen2).tokens.find((t) => t.id === sec.id);
    assert.ok(t2 && !('layer' in t2));
    // floor, room and roof: a roof over a building, sized in squares, taken off and put back
    const inside = await emit(gm, 'token:add', { x: 0, y: 0, layer: 'room', owners: ['Portia'] });
    const roof = await emit(gm, 'token:add', { x: 0, y: 0, size: 6, rows: 4, layer: 'roof' });
    assert.equal((await emit(pl, 'token:move', { id: inside.id, x: 5, y: 5 })).error, "That's not your token");
    assert.equal((await emit(pl, 'token:update', { id: roof.id, patch: { lifted: true } })).error, "That's not your token");
    assert.equal((await emit(pl, 'roofs:set', { lifted: true })).error, 'GM only');
    const seen3 = next(pl, 'scene');
    await emit(gm, 'token:update', { id: roof.id, patch: { lifted: true } });
    const r3 = (await seen3).tokens.find((t) => t.id === roof.id);
    assert.ok(r3.layer === 'roof' && r3.lifted === true && r3.size === 6 && r3.rows === 4);
    const seen4 = next(pl, 'scene');
    assert.equal((await emit(gm, 'roofs:set', { lifted: false })).count, 1);
    assert.ok(!('lifted' in (await seen4).tokens.find((t) => t.id === roof.id)));
    const seen5 = next(pl, 'scene');
    await emit(gm, 'scene:update', { id: (await seen4).id, roofAuto: false });
    assert.equal((await seen5).roofAuto, false);
  } finally { gm.close(); pl.close(); }
});

test('map effects: the GM places fire and water (GM-layer ones stay hidden); anyone can cast a burst', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'fx', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'fx', name: 'Portia' });
    assert.equal((await emit(pl, 'fx:add', { kind: 'fire', x: 10, y: 10 })).error, 'GM only');
    assert.match((await emit(gm, 'fx:add', { kind: 'lava', x: 0, y: 0 })).error, /Pick fire/);
    const fire = await emit(gm, 'fx:add', { kind: 'fire', x: 140, y: 140, r: 1 });
    await emit(gm, 'fx:add', { kind: 'water', x: 300, y: 300, r: 99, layer: 'gm' });
    await new Promise((r) => setTimeout(r, 120));
    const seen = next(pl, 'scene');
    await emit(gm, 'fx:add', { kind: 'smoke', x: 0, y: 0 });
    const sc = await seen;
    assert.deepEqual(sc.fx.map((f) => f.kind), ['fire', 'smoke']); // the GM-layer water isn't sent
    const gmSeen = next(gm, 'scene');
    await emit(gm, 'fx:remove', { id: fire.id });
    const g = await gmSeen;
    assert.deepEqual(g.fx.map((f) => f.kind), ['water', 'smoke']);
    assert.equal(g.fx[0].r, 20); // capped
    // a player's spell reaches everyone on the scene
    const got = next(gm, 'fx:burst');
    pl.emit('fx:burst', { kind: 'spell', x: 50, y: 60, color: '#ff00aa' });
    const b = await got;
    assert.equal(b.kind, 'spell'); assert.equal(b.from, 'Portia'); assert.equal(b.color, '#ff00aa');
  } finally { gm.close(); pl.close(); }
});

test('a GM can post a note only they see (Traveller encounters)', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'travnote', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'travnote', name: 'Portia' });
    const seen = { gm: [], pl: [] };
    gm.on('chat', (m) => seen.gm.push(m)); pl.on('chat', (m) => seen.pl.push(m));
    await emit(gm, 'chat:send', { text: 'Pirates in the asteroid belt', gm: true });
    await emit(pl, 'chat:send', { text: 'Can I hide it too?', gm: true }); // players can't: it goes to everyone
    await new Promise((r) => setTimeout(r, 200));
    assert.ok(seen.gm.some((m) => m.text === 'Pirates in the asteroid belt' && m.visibility === 'gm'));
    assert.ok(!seen.pl.some((m) => m.text === 'Pirates in the asteroid belt'));
    assert.ok(seen.pl.some((m) => m.text === 'Can I hide it too?' && m.visibility === 'all'));
  } finally { gm.close(); pl.close(); }
});

test('logic flows: GM only, deploy, a roll and a chat command set them off, players never see them', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'logicflows', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'logicflows', name: 'Portia' });
    let plGotLogic = false;
    pl.on('logic', () => { plGotLogic = true; });
    const flows = [{ id: 'f1', name: 'Test', nodes: [
      { id: 'r', type: 't.roll', cfg: { label: 'luck' }, wires: [['big']] },
      { id: 'big', type: 'c.roll', cfg: { rules: [{ op: 'ge', a: 1 }], otherwise: false }, wires: [['say']] },
      { id: 'say', type: 'a.chat', cfg: { text: '{who} rolled {total}', to: 'all' }, wires: [[]] },
      { id: 'c', type: 't.command', cfg: { command: 'pull lever' }, wires: [['set']] },
      { id: 'set', type: 'a.var', cfg: { name: 'lever', op: 'add', value: '1' }, wires: [[]] },
    ] }];
    assert.match((await emit(pl, 'logic:deploy', { flows })).error, /GM only/);
    assert.equal((await emit(gm, 'logic:deploy', { flows: [{ nodes: [{ type: 'function', cfg: { code: 'x' } }] }] })).error.includes('isn’t a kind of node'), true);
    const d = await emit(gm, 'logic:deploy', { flows });
    assert.equal(d.nodes, 5);
    const said = new Promise((r) => pl.on('chat', (m) => m.from === 'Narrator' && r(m)));
    await emit(pl, 'roll:digital', { expr: '1d6', label: 'Luck' });
    const m = await said;
    assert.match(m.text, /^Portia rolled [1-6]$/);
    assert.equal((await emit(pl, 'chat:command', { text: '/pull lever' })).fired, 1);
    assert.equal((await emit(pl, 'chat:command', { text: '/dance' })).fired, 0);
    const got = await emit(gm, 'logic:get', {});
    assert.equal(got.state.vars.campaign.lever, 1);
    assert.ok(got.log.some((e) => /Deployed/.test(e.text)));
    assert.match((await emit(pl, 'logic:get', {})).error, /GM only/);
    assert.equal(plGotLogic, false);
  } finally { gm.close(); pl.close(); }
});

test('logic phase 2: areas, spawning NPCs, roll requests, character changes, signals and going down', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'logic2', name: 'Flick', gmPassword: 'secret' });
    await emit(pl, 'join', { room: 'logic2', name: 'Portia' });
    await emit(gm, 'settings:update', { ruleset: 'coc7' });
    const sh = await emit(pl, 'sheet:create', { system: 'coc7', data: { name: 'Portia Vale', hp: 9, san: 50, gear: 'torch' } });
    const tok = await emit(pl, 'token:from-sheet', { sheetId: sh.id, x: 0, y: 0 });
    assert.ok(tok.ok);
    // an area: GM only, players' scenes never carry it
    assert.match((await emit(pl, 'zone:add', { x: 0, y: 0, w: 100, h: 100 })).error, /GM only/);
    const zone = await emit(gm, 'zone:add', { x: 700, y: 700, w: 420, h: 420, name: 'Cellar' });
    assert.ok(zone.ok);
    const plScene = await next(pl, 'scene');
    assert.deepEqual(plScene.zones, []);
    const npc = await emit(gm, 'npcs:save', { npc: { name: 'Ghoul', system: 'coc7', data: { name: 'Ghoul', hp: 13 } } });
    const flows = [{ id: 'f', name: 'Cellar', nodes: [
      { id: 'in', type: 't.zone', cfg: { zone: zone.id, event: 'enter', tokens: 'players' }, wires: [['spawn']] },
      { id: 'spawn', type: 'a.spawn', cfg: { npc: npc.id, zone: zone.id, count: 2 }, wires: [['ask']] },
      { id: 'ask', type: 'a.request', cfg: { to: 'trigger', label: 'Sanity', dice: '1d100', check: 'sheet', target: 'Sanity' }, wires: [['lose'], []] },
      { id: 'lose', type: 'a.sheet', cfg: { act: 'add', field: 'Sanity', value: '-1' }, wires: [['give']] },
      { id: 'give', type: 'a.sheet', cfg: { act: 'give', value: 'ghoul tooth' }, wires: [[]] },
      { id: 'sig', type: 't.signal', cfg: { name: 'keypad' }, wires: [['pw']] },
      { id: 'pw', type: 'c.password', cfg: { password: '1234' }, wires: [['yes'], ['no']] },
      { id: 'yes', type: 'a.reply', cfg: { text: 'Click.', unlock: true }, wires: [[]] },
      { id: 'no', type: 'a.reply', cfg: { text: 'Bzzt.' }, wires: [[]] },
      { id: 'dn', type: 't.down', cfg: { event: 'either', tokens: 'players' }, wires: [['rip']] },
      { id: 'rip', type: 'a.chat', cfg: { text: '{who} goes down', to: 'all' }, wires: [[]] },
    ] }];
    assert.ok((await emit(gm, 'logic:deploy', { flows })).nodes === 11);
    // walk in: two ghouls appear in the cellar, and a Sanity roll card comes to the player
    const card = new Promise((r) => pl.on('chat', (m) => m.kind === 'request' && r(m)));
    await emit(pl, 'token:move', { id: tok.id, x: 840, y: 840, final: true });
    const req = await card;
    assert.equal(req.request.label, 'Sanity');
    assert.deepEqual(req.to, ['Portia']);
    const got = await emit(gm, 'logic:get', {});
    assert.equal(got.state.waiting[0].what, 'Waiting for a roll');
    // roll it from the card: checked against the sheet's Sanity, then the flow takes a point and gives a tooth
    const patched = new Promise((r) => pl.on('chat:patch', r));
    const sheetsAfter = new Promise((r) => pl.on('sheets', (list) => { const s = list.find((x) => x.id === sh.id); if (s?.data.gear?.includes('ghoul tooth')) r(s); }));
    const rolled = await emit(pl, 'request:roll', { id: req.request.id });
    assert.ok(rolled.ok);
    const p = await patched;
    assert.equal(p.request.answers.Portia.total, rolled.total);
    assert.equal(p.request.answers.Portia.passed, rolled.total <= 50);
    assert.match((await emit(pl, 'request:roll', { id: req.request.id })).error, /closed|already/);
    const s = await sheetsAfter;
    assert.equal(s.data.san, 49);
    const sc = await emit(gm, 'logic:get', {});
    assert.equal(sc.state.waiting.length, 0);
    // a gadget (or a prop) sends a code: the Password node checks it on the server
    const info = await emit(gm, 'device:info', {});
    const post = (body) => fetch(`${URL}/api/device/logic2?key=${info.keys.control}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    assert.deepEqual((await post({ action: 'signal', name: 'keypad', code: '1234' })).reply, { text: 'Click.', unlock: true });
    assert.deepEqual((await post({ action: 'signal', name: 'keypad', code: '0000' })).reply, { text: 'Bzzt.', unlock: false });
    assert.equal((await post({ action: 'signal', name: 'nothing here' })).fired, 0);
    // the GM's roll request by hand
    assert.match((await emit(gm, 'request:send', { label: 'Luck', expr: 'banana' })).error, /can't roll/);
    assert.ok((await emit(gm, 'request:send', { label: 'Luck', expr: '1d100', to: ['Portia'], check: { type: 'le', value: '60' } })).ok);
    // hit points run out: the character goes down
    const down = new Promise((r) => pl.on('chat', (m) => m.text === 'Portia goes down' && r(m)));
    const cur = (await emit(gm, 'logic:get', {})) && s.data;
    await emit(pl, 'sheet:update', { id: sh.id, data: { ...cur, hp: 0 } });
    await down;
    // the GM saw the spawned ghouls, each with a sheet
    const gmScene = await new Promise((r) => { gm.once('scene', r); emit(gm, 'zone:update', { id: zone.id, name: 'Dark cellar' }); });
    assert.equal(gmScene.tokens.filter((t) => /^Ghoul/.test(t.label)).length, 2);
    assert.equal(gmScene.zones[0].name, 'Dark cellar');
  } finally { gm.close(); pl.close(); }
});

test('investigation boards: shared and GM boards, hidden evidence, string nobody checks', async () => {
  const gm = client(), pl = client();
  try {
    await emit(gm, 'join', { room: 'mystery', name: 'Flick', gmPassword: 'secret' });
    const firstBoards = next(pl, 'boards');
    await emit(pl, 'join', { room: 'mystery', name: 'Portia' });
    assert.deepEqual(await firstBoards, []);
    // players can start a board but not a GM one
    assert.match((await emit(pl, 'board:add', { name: 'Mine', kind: 'gm' })).error, /GM/);
    const shared = await emit(gm, 'board:add', { name: 'The Carlyle case' });
    const truth = await emit(gm, 'board:add', { name: 'Solution', kind: 'gm' });
    assert.ok(shared.ok && truth.ok);
    assert.match((await emit(pl, 'board:item:add', { board: truth.id, item: { type: 'note', text: 'peek' } })).error, /gone/);
    // hidden evidence: the player never gets it, nor strings to it
    const ev = await emit(gm, 'board:item:add', { board: shared.id, item: { type: 'photo', title: 'The idol', hidden: true } });
    // the next board the player gets that passes `ok` (earlier changes may still be on their way)
    const pBoard = (ok = () => true) => new Promise((r) => { const f = (bd) => { if (ok(bd)) { pl.off('board', f); r(bd); } }; pl.on('board', f); });
    let seen = pBoard((bd) => bd.items.length === 1);
    const note = await emit(pl, 'board:item:add', { board: shared.id, item: { type: 'note', text: 'The butler did it', hidden: true } });
    let b = await seen;
    assert.deepEqual(b.items.map((x) => x.text), ['The butler did it']);
    assert.equal(b.items[0].hidden, false); // players can't hide things
    assert.match((await emit(pl, 'board:item:update', { board: shared.id, id: ev.id, item: { x: 5 } })).error, /come off/);
    const sus = await emit(gm, 'board:item:add', { board: shared.id, item: { type: 'suspect', title: 'Jackson Elias', suspect: { motive: 'none' } } });
    const tie = await emit(gm, 'board:link:add', { board: shared.id, link: { a: ev.id, b: sus.id } });
    assert.ok(tie.ok);
    // a wrong theory is fine: the player ties the suspect to their note and marks him the culprit
    const wrong = await emit(pl, 'board:link:add', { board: shared.id, link: { a: note.id, b: sus.id, label: 'obviously', color: 'blue' } });
    assert.ok(wrong.ok);
    seen = pBoard((bd) => bd.items.some((x) => x.x === 900));
    assert.ok((await emit(pl, 'board:item:update', { board: shared.id, id: sus.id, item: { title: 'Changed', x: 900, suspect: { status: 'culprit', motive: 'greed' } } })).ok);
    b = await seen;
    const s = b.items.find((x) => x.id === sus.id);
    assert.deepEqual([s.title, s.x, s.suspect.status, s.suspect.motive], ['Jackson Elias', 900, 'culprit', 'none']);
    assert.deepEqual(b.links.map((l) => l.label), ['obviously']); // the GM's string to hidden evidence isn't sent
    assert.match((await emit(pl, 'board:item:delete', { board: shared.id, id: sus.id })).error, /GM or whoever/);
    // revealing posts to chat and sends it
    const chat = new Promise((r) => pl.on('chat', (m) => m.text?.includes('New evidence') && r(m)));
    seen = pBoard((bd) => bd.items.length === 3);
    await emit(gm, 'board:item:update', { board: shared.id, id: ev.id, item: { hidden: false } });
    b = await seen;
    assert.equal(b.items.length, 3);
    assert.equal(b.links.length, 2);
    assert.match((await chat).text, /The idol/);
    // the GM copies from the solution board, hidden by default
    const real = await emit(gm, 'board:item:add', { board: truth.id, item: { type: 'note', text: 'It was the idol all along' } });
    const gmGot = new Promise((r) => { const f = (bd) => { if (bd.id === shared.id && bd.items.length === 4) { gm.off('board', f); r(bd); } }; gm.on('board', f); });
    const cp = await emit(gm, 'board:item:copy', { board: truth.id, id: real.id, to: shared.id });
    assert.ok(cp.ok);
    assert.equal((await gmGot).items.find((x) => x.id === cp.id).hidden, true);
    // taking a thing down cuts its strings
    seen = pBoard((bd) => !bd.items.some((x) => x.id === note.id));
    await emit(pl, 'board:item:delete', { board: shared.id, id: note.id });
    b = await seen;
    assert.deepEqual(b.links.map((l) => l.label), ['']);
  } finally { gm.close(); pl.close(); }
});
