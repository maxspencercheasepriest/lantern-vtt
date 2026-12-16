import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanBoard, cleanItem, cleanLink, cleanBoards, boardFor, boardsFor, dropItem, copyItem, BOARD_SIZE } from '../shared/board.js';

let n = 0;
const uid = () => `id${++n}`;
const IMG = '/uploads/0123456789abcdef.png';

test('boards: names, kinds, and only the GM sees a GM board', () => {
  const b = cleanBoard({ name: '  ', kind: 'gm' }, {}, { id: 'b1', by: 'Flick' });
  assert.equal(b.name, 'Investigation');
  assert.equal(b.kind, 'gm');
  assert.equal(cleanBoard({ kind: 'weird' }, {}, { id: 'b2' }).kind, 'shared');
  assert.equal(boardFor(b, false), null);
  assert.equal(boardFor(b, true), b);
  const renamed = cleanBoard({ name: 'The truth' }, b);
  assert.equal(renamed.kind, 'gm');
  assert.equal(renamed.id, 'b1');
});

test('items: cleaned, kept on the board, and only the GM can hide them', () => {
  const it = cleanItem({ type: 'photo', x: -50, y: 99999, w: 5, rot: 40, title: 'The cultist', image: IMG, hidden: true }, {}, { id: 'i1', by: 'Ada' });
  assert.equal(it.type, 'photo');
  assert.equal(it.x, 0);
  assert.equal(it.y, BOARD_SIZE.h - 40);
  assert.equal(it.w, 100);
  assert.equal(it.rot, 15);
  assert.equal(it.image, IMG);
  assert.equal(it.hidden, false, 'players never hide things');
  assert.equal(cleanItem({ hidden: true }, {}, { id: 'i2', isGM: true }).hidden, true);
  assert.equal(cleanItem({ type: 'note', image: 'javascript:alert(1)' }, {}, { id: 'i3' }).image, null);
  assert.equal(cleanItem({ type: 'nonsense' }, {}, { id: 'i4' }).type, 'note');
  // the type never changes after pinning
  assert.equal(cleanItem({ type: 'map' }, it).type, 'photo');
});

test('items: others may move it and change a suspect\'s status, not its words', () => {
  const old = cleanItem({ type: 'suspect', title: 'Dr Mortimer', suspect: { role: 'doctor', motive: 'money' } }, {}, { id: 's1', by: 'Keeper' });
  const moved = cleanItem({ x: 500, title: 'Innocent!', suspect: { motive: 'none', status: 'culprit' } }, old, { canEdit: false });
  assert.equal(moved.x, 500);
  assert.equal(moved.title, 'Dr Mortimer');
  assert.equal(moved.suspect.motive, 'money');
  assert.equal(moved.suspect.status, 'culprit');
  assert.equal(cleanItem({ suspect: { status: 'bogus' } }, old).suspect.status, 'unknown');
});

test('strings: any two things, never checked for being right', () => {
  const board = { items: [{ id: 'a' }, { id: 'b' }], links: [] };
  const l = cleanLink({ a: 'a', b: 'b', color: 'blue', label: 'same handwriting' }, {}, board, { id: 'l1', by: 'Ada' });
  assert.deepEqual([l.a, l.b, l.color, l.label], ['a', 'b', 'blue', 'same handwriting']);
  assert.equal(cleanLink({ a: 'a', b: 'b', color: 'tartan' }, {}, board, { id: 'l2' }).color, 'red');
  assert.throws(() => cleanLink({ a: 'a', b: 'a' }, {}, board, { id: 'l3' }), /two different/);
  assert.throws(() => cleanLink({ a: 'a', b: 'zzz' }, {}, board, { id: 'l4' }), /gone/);
  // an edit keeps the ends
  assert.deepEqual([cleanLink({ a: 'x', label: 'wrong!' }, l, board).a, cleanLink({ label: 'wrong!' }, l, board).label], ['a', 'wrong!']);
});

test('players never get hidden evidence or the strings tied to it', () => {
  const board = { id: 'b', kind: 'shared', items: [{ id: 'a' }, { id: 'h', hidden: true }, { id: 'c' }], links: [{ id: 'l1', a: 'a', b: 'c' }, { id: 'l2', a: 'a', b: 'h' }] };
  const p = boardFor(board, false);
  assert.deepEqual(p.items.map((x) => x.id), ['a', 'c']);
  assert.deepEqual(p.links.map((x) => x.id), ['l1']);
  assert.equal(boardFor(board, true).items.length, 3);
  assert.equal(boardsFor([board, { ...board, id: 'g', kind: 'gm' }], false).length, 1);
  dropItem(board, 'a');
  assert.deepEqual(board.links, []);
});

test('saved boards come back in shape; copies are new things', () => {
  const list = cleanBoards([{ id: 'b1', name: 'Clues', items: [{ id: 'x', type: 'note', text: 'Who?' }, { id: 'y', type: 'clipping' }, null], links: [{ id: 'l', a: 'x', b: 'y' }, { id: 'm', a: 'x', b: 'gone' }] }, 'junk'], uid);
  assert.equal(list.length, 1);
  assert.equal(list[0].items.length, 2);
  assert.deepEqual(list[0].links.map((l) => l.id), ['l']);
  assert.deepEqual(cleanBoards(null, uid), []);
  const c = copyItem(list[0].items[0], { id: 'new', by: 'GM', hidden: true });
  assert.equal(c.id, 'new');
  assert.equal(c.hidden, true);
  assert.equal(c.text, 'Who?');
});
