// Free music (Kevin MacLeod, CC BY 4.0): catalogue cleaning, searching by mood, and downloads (with a fake fetch).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FreeMusic, cleanPieces, searchPieces, looksLikeMp3, fileUrl, creditFor, CATALOGUE_URL } from '../freemusic.js';

const RAW = [
  { title: 'Tavern Jig', filename: 'Tavern Jig.mp3', length: '00:02:05', feel: 'Medieval, Bouncy', instruments: 'Lute, Recorder' },
  { title: 'Creeping Dread', filename: 'Creeping Dread.mp3', length: '00:03:00', feel: 'Dark, Eerie', instruments: 'Piano, Strings' },
  { title: 'Big Fight', filename: 'Big Fight.mp3', length: '00:01:30', feel: 'Action, Epic', instruments: 'Drums' },
  { title: 'Sneaky', filename: '../etc/passwd.mp3', length: '00:01:00', feel: 'Dark' },
  { title: 'No file' },
];
const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2000, 1)]);
const fakeFetch = (calls) => async (url) => {
  calls.push(url);
  if (url === CATALOGUE_URL) return { ok: true, json: async () => RAW };
  return { ok: true, headers: { get: () => String(MP3.length) }, arrayBuffer: async () => MP3 };
};

test('cleanPieces keeps plain .mp3 names and reads lengths', () => {
  const p = cleanPieces(RAW);
  assert.deepEqual(p.map((x) => x.title), ['Tavern Jig', 'Creeping Dread', 'Big Fight']);
  assert.equal(p[0].length, 125);
  assert.equal(fileUrl('Big Fight.mp3'), 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Big%20Fight.mp3');
  assert.match(creditFor('Big Fight'), /“Big Fight” Kevin MacLeod \(incompetech\.com\).*Attribution 4\.0/);
});

test('searching by mood and words', () => {
  const p = cleanPieces(RAW);
  assert.deepEqual(searchPieces(p, { mood: 'horror' }).pieces.map((x) => x.title), ['Creeping Dread']);
  assert.deepEqual(searchPieces(p, { mood: 'tavern' }).pieces.map((x) => x.title), ['Tavern Jig']);
  assert.deepEqual(searchPieces(p, { q: 'drums' }).pieces.map((x) => x.title), ['Big Fight']);
  assert.equal(searchPieces(p, {}).total, 3);
});

test('the catalogue is cached, and downloads happen once and must be MP3s', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-fm-'));
  try {
    const calls = [];
    const fm = new FreeMusic(dir, { fetchImpl: fakeFetch(calls) });
    assert.equal((await fm.catalogue()).length, 3);
    assert.equal((await new FreeMusic(dir, { fetchImpl: () => { throw new Error('offline'); } }).catalogue()).length, 3, 'a second server reads the cache');
    const up = path.join(dir, 'uploads');
    const name = await fm.download(fm.find('Big Fight.mp3'), up);
    assert.equal(name, 'freemusic-big-fight.mp3');
    await fm.download(fm.find('Big Fight.mp3'), up);
    assert.equal(calls.filter((u) => u.endsWith('Big%20Fight.mp3')).length, 1);
    assert.ok(looksLikeMp3(MP3) && !looksLikeMp3(Buffer.from('<html>')));
    const bad = new FreeMusic(dir, { fetchImpl: async () => ({ ok: true, headers: { get: () => '6' }, arrayBuffer: async () => Buffer.from('<html>') }) });
    bad.pieces = cleanPieces(RAW); bad.loadedAt = Date.now();
    await assert.rejects(bad.download(bad.find('Tavern Jig.mp3'), up), /didn’t download as an MP3/);
    await assert.rejects(new FreeMusic(path.join(dir, 'x'), { fetchImpl: async () => ({ ok: false, status: 503 }) }).catalogue(), /Couldn’t reach incompetech/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
