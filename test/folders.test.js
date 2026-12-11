import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPath, movePath, isWithin, buildTree, allPaths, ancestorsOf, parentOf, FOLDER_LIMITS } from '../shared/folders.js';
import { cleanNoteFolders, keepDeepest, cleanNote } from '../campaign.js';
import { tidyNames } from '../shared/picnames.js';
import { layerOf, secretToken, isPlayerToken } from '../shared/vision.js';

test('folder paths are tidied, and can go as deep as you like', () => {
  assert.equal(cleanPath('  Chapter 1 / Arkham //Clues  '), 'Chapter 1/Arkham/Clues');
  assert.equal(cleanPath(''), '');
  assert.equal(cleanPath(42), '');
  const deep = Array.from({ length: 40 }, (_, i) => `F${i}`).join('/');
  assert.equal(cleanPath(deep), deep); // 40 levels deep
  assert.equal(cleanPath('x'.repeat(200)).length, FOLDER_LIMITS.name);
  assert.throws(() => cleanPath(Array.from({ length: 30 }, () => 'y'.repeat(60)).join('/'), { strict: true }), /too long/);
  assert.ok(cleanPath(Array.from({ length: 30 }, () => 'y'.repeat(60)).join('/')).length <= FOLDER_LIMITS.path);
  assert.deepEqual(ancestorsOf('A/B/C'), ['A', 'A/B', 'A/B/C']);
  assert.equal(parentOf('A/B/C'), 'A/B');
  assert.ok(isWithin('A/B/C', 'A/B') && isWithin('A/B', 'A/B') && !isWithin('A/BC', 'A/B'));
  assert.equal(movePath('A/B/C', 'A/B', 'X'), 'X/C');
  assert.equal(movePath('A/B', 'A/B', 'X/Y'), 'X/Y');
  assert.equal(movePath('A/B', 'A/B', ''), '');
  assert.equal(movePath('Q', 'A/B', 'X'), 'Q');
});

test('a tree of folders, with empty ones and counts', () => {
  const items = [{ n: 1, f: 'A/B' }, { n: 2, f: 'A' }, { n: 3, f: '' }, { n: 4, f: 'A/B/C/D' }];
  const t = buildTree(items, (x) => x.f, ['Z/Empty']);
  assert.equal(t.count, 4);
  assert.deepEqual(t.folders.map((f) => f.name), ['A', 'Z']);
  assert.equal(t.items.length, 1);
  assert.equal(t.folders[0].count, 3);
  assert.deepEqual(allPaths(t), ['A', 'A/B', 'A/B/C', 'A/B/C/D', 'Z', 'Z/Empty']);
});

test('note folders are kept tidily, deepest only', () => {
  assert.deepEqual(keepDeepest(['A', 'A/B', 'C', 'A/B']), ['A/B', 'C']);
  assert.deepEqual(cleanNoteFolders({ '': ['A', ' A / B '], Portia: 'nope', Ben: [] }), { '': ['A/B'] });
  assert.equal(cleanNote({ folder: ' Chapter 1 / Clues ' }).folder, 'Chapter 1/Clues');
});

test('a zip of handouts keeps its folders inside folders', () => {
  const r = tidyNames(['pack/Chapter 1/Letters/a.jpg', 'pack/Chapter 1/b.jpg']);
  assert.equal(r[0].group, 'Chapter 1/Letters');
  assert.equal(r[1].group, 'Chapter 1');
});

test('map layers: the GM layer is secret, scenery is nobody\'s token', () => {
  assert.equal(layerOf({}), 'tokens');
  assert.equal(layerOf({ layer: 'gm' }), 'gm');
  assert.equal(layerOf({ layer: 'nonsense' }), 'tokens');
  assert.ok(secretToken({ layer: 'gm' }) && secretToken({ hidden: true }) && !secretToken({ layer: 'map' }));
  assert.ok(isPlayerToken({ owners: ['P'] }) && !isPlayerToken({ owners: ['P'], layer: 'gm' }) && !isPlayerToken({ owners: ['P'], layer: 'map' }));
});
