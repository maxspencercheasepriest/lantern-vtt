// PDF library: indexing, search, sharing and access control, through the real server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';
import { fileURLToPath } from 'node:url';
import { parseQuery, fold, Library } from '../library.js';

const PORT = 3998;
const URL = `http://localhost:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-lib-'));
const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
let proc;

before(async () => {
  proc = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, GM_PASSWORD: 'secret', DATA_DIR: dataDir }, stdio: 'pipe' });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => d.toString().includes('running') && resolve());
    proc.on('exit', reject);
  });
});
after(() => { proc.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const client = () => io(URL, { transports: ['websocket'], forceNew: true });
const emit = (s, evt, p) => new Promise((r) => s.emit(evt, p, r));
const waitFor = async (fn, ms = 15000) => {
  const t0 = Date.now();
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 100)); }
};

test('query parsing', () => {
  assert.deepEqual(parseQuery('Laser "Gun Combat" laser'), ['laser', 'gun combat']);
  assert.equal(fold('Café  “Quote”'), 'cafe "quote"');
});

test('upload, index, share, search, access control', async () => {
  const gm = client(), pl = client(), other = client();
  let gmLib = [], plLib = [];
  gm.on('library', (l) => { gmLib = l; });
  pl.on('library', (l) => { plLib = l; });
  try {
    const g = await emit(gm, 'join', { room: 'camp', name: 'Flick', gmPassword: 'secret' });
    const p = await emit(pl, 'join', { room: 'camp', name: 'Portia' });
    const o = await emit(other, 'join', { room: 'elsewhere', name: 'Portia' });

    // players can't upload
    const fd0 = new FormData();
    fd0.append('file', new Blob([fs.readFileSync(path.join(fixtures, 'handouts.pdf'))], { type: 'application/pdf' }), 'h.pdf');
    assert.equal((await fetch(`${URL}/api/library`, { method: 'POST', body: fd0, headers: { 'x-upload-token': p.uploadToken } })).status, 403);

    // non-PDFs are refused
    const bad = new FormData();
    bad.append('file', new Blob(['hello'], { type: 'application/pdf' }), 'fake.pdf');
    assert.equal((await fetch(`${URL}/api/library`, { method: 'POST', body: bad, headers: { 'x-upload-token': g.uploadToken } })).status, 400);

    const fd = new FormData();
    for (const f of ['frontier-core.pdf', 'handouts.pdf']) fd.append('file', new Blob([fs.readFileSync(path.join(fixtures, f))], { type: 'application/pdf' }), f);
    const up = await (await fetch(`${URL}/api/library`, { method: 'POST', body: fd, headers: { 'x-upload-token': g.uploadToken } })).json();
    assert.equal(up.ids.length, 2);
    await waitFor(() => gmLib.length === 2 && gmLib.every((d) => d.status === 'ready'));
    const core = gmLib.find((d) => d.title === 'frontier-core');
    const hand = gmLib.find((d) => d.title === 'handouts');
    assert.equal(core.pages, 8);

    // nothing shared yet
    assert.equal(plLib.length, 0);
    assert.equal((await emit(pl, 'library:search', { q: 'laser' })).results.length, 0);
    assert.equal((await fetch(`${URL}/api/library/${core.id}.pdf`, { headers: { 'x-upload-token': p.uploadToken } })).status, 404);

    // share the core book with everyone in this campaign, handouts with nobody
    assert.ok((await emit(pl, 'library:update', { id: core.id, share: 'all' })).error);
    assert.ok((await emit(gm, 'library:update', { id: core.id, share: 'all' })).ok);
    await waitFor(() => plLib.length === 1);
    const r = await emit(pl, 'library:search', { q: 'laser pistol' });
    assert.equal(r.results[0].page, 6);
    assert.match(r.results[0].snippet, /Laser pistols/);
    assert.equal((await emit(pl, 'library:search', { q: 'merchant princess' })).results.length, 0); // in the unshared handouts
    assert.equal((await emit(gm, 'library:search', { q: '"merchant princess"' })).results[0].docId, hand.id);

    // the PDF itself, with range requests (pdf.js loads big books a piece at a time)
    const res = await fetch(`${URL}/api/library/${core.id}.pdf`, { headers: { 'x-upload-token': p.uploadToken, Range: 'bytes=0-7' } });
    assert.equal(res.status, 206);
    assert.equal(await res.text(), '%PDF-1.4');

    // sharing is per campaign: same player name in another room sees nothing
    assert.equal((await emit(other, 'library:search', { q: 'laser' })).results.length, 0);
    assert.equal((await fetch(`${URL}/api/library/${core.id}.pdf`, { headers: { 'x-upload-token': o.uploadToken } })).status, 404);

    // delete
    assert.ok((await emit(gm, 'library:delete', { id: hand.id })).ok);
    await waitFor(() => gmLib.length === 1);
  } finally {
    gm.close(); pl.close(); other.close();
  }
});

test('PDFs belong to their games; old ones go to the games they were shared in', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-lib-'));
  try {
    fs.mkdirSync(path.join(dir, 'library'));
    const doc = (id, extra) => ({ id, title: id, status: 'ready', share: {}, ...extra });
    fs.writeFileSync(path.join(dir, 'library', 'library.json'), JSON.stringify({ docs: [
      doc('aaaaaaaa', { share: { thaw: 'all' } }), doc('bbbbbbbb'), doc('cccccccc', { room: 'thaw' }),
    ] }));
    const lib = new Library(dir);
    const gm = { isGM: true, name: 'Flick' };
    const ids = (room) => lib.listFor(room, gm).map((d) => d.id).sort();
    assert.deepEqual(ids('thaw'), ['aaaaaaaa', 'bbbbbbbb', 'cccccccc']);
    assert.deepEqual(ids('other'), ['bbbbbbbb'], 'only the never-shared old one is everywhere');
    assert.equal(lib.listFor('other', gm)[0].everywhere, true);
    lib.onlyIn('bbbbbbbb', 'thaw');
    assert.deepEqual(ids('other'), []);
    // a module brings a PDF into another game; deleting it there leaves the first game's copy
    assert.ok(lib.addRoom('cccccccc', 'other'));
    assert.deepEqual(ids('other'), ['cccccccc']);
    assert.equal(lib.removeFrom('cccccccc', 'other'), false);
    assert.deepEqual(ids('other'), []);
    assert.deepEqual(ids('thaw'), ['aaaaaaaa', 'bbbbbbbb', 'cccccccc']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('with owners on (Lantern Plus), a PDF is its uploader’s: another GM of the game sees it only if shared', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-lib-'));
  try {
    fs.mkdirSync(path.join(dir, 'library'));
    fs.writeFileSync(path.join(dir, 'library', 'library.json'), JSON.stringify({ docs: [
      { id: 'aaaaaaaa', title: 'Mine', status: 'ready', room: 'thaw', by: 'Flick', share: {} },
      { id: 'bbbbbbbb', title: 'Shared', status: 'ready', room: 'thaw', by: 'Flick', share: { thaw: 'all' } },
      { id: 'cccccccc', title: 'Old', status: 'ready', room: 'thaw', share: {} },
    ] }));
    const lib = new Library(dir);
    lib.ownUploads = true;
    const flick = { isGM: true, name: 'Flick' }, ben = { isGM: true, name: 'Ben' };
    assert.deepEqual(lib.listFor('thaw', flick).map((d) => d.id).sort(), ['aaaaaaaa', 'bbbbbbbb', 'cccccccc']);
    const bens = lib.listFor('thaw', ben);
    assert.deepEqual(bens.map((d) => d.id).sort(), ['bbbbbbbb', 'cccccccc']);
    assert.equal(bens.find((d) => d.id === 'bbbbbbbb').share, undefined, 'no GM controls on someone else’s');
    assert.equal(lib.mine(lib.get('bbbbbbbb'), 'thaw', ben), false);
    assert.equal(bens.find((d) => d.id === 'cccccccc').claimable, true);
    lib.onlyIn('cccccccc', 'thaw', 'Flick');
    assert.deepEqual(lib.listFor('thaw', ben).map((d) => d.id), ['bbbbbbbb']);
    // a module brings Flick's PDF into Ben's game: Ben owns it there too
    lib.addRoom('aaaaaaaa', 'bens', 'Ben');
    assert.ok(lib.mine(lib.get('aaaaaaaa'), 'bens', ben));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
