import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTokenDesign, cleanTokenLib, tokenMaterials, DEFAULT_TOKEN, MAX_TOKENS } from '../shared/tokenstyle.js';

test('token designer: designs are made safe, libraries are capped, materials are listed for unlocks', () => {
  const d = cleanTokenDesign({ photo: '/uploads/0123456789abcdef0123.png', zoom: 99, ox: -9, rim: 'royal', c1: '#ABCDEF', trim: 'laser', glow: 'red', plate: 'A very long name plate indeed, far too long', width: 0 });
  assert.equal(d.zoom, 5);
  assert.equal(d.ox, -1.5);
  assert.equal(d.c1, '#abcdef');
  assert.equal(d.trim, 'double', 'an unknown trim gets the usual one');
  assert.equal(d.glow, null);
  assert.equal(d.plate.length, 24);
  assert.equal(d.width, 0.04);
  assert.equal(cleanTokenDesign({ photo: 'https://evil.example/x.png' }).photo, null, 'only pictures on this server');
  assert.deepEqual(cleanTokenDesign(null), { ...DEFAULT_TOKEN });
  assert.deepEqual(tokenMaterials(d), ['royal']);
  assert.deepEqual(tokenMaterials(cleanTokenDesign({ rim: 'gloss' })), []);
  const img = '/uploads/0123456789abcdef0123.png';
  const lib = cleanTokenLib([{ id: 'abcd1234', name: 'Hale', image: img, design: d }, { id: 'abcd1234', name: 'Dup', image: img }, { id: 'zz', image: img }, { id: 'nopic123', image: 'x' },
    ...Array.from({ length: 50 }, (_, i) => ({ id: `tok${i}xxxx`, name: '', image: img }))]);
  assert.equal(lib.length, MAX_TOKENS);
  assert.equal(lib[0].name, 'Hale');
  assert.equal(lib[1].name, 'Token', 'a token always has a name');
});

test('token designer: genre frames, banners, status pips, sizes and token art pictures', async () => {
  const { TOKEN_THEMES, FRAMES, BANNERS } = await import('../shared/tokenstyle.js');
  const d = cleanTokenDesign({ frame: 'neon', banner: 'tag', pip: '#FF0000', pipText: 'abc', pipAt: 'bl', size: '3', photo: '/token-art/0123456789abcdef01234567.webp' });
  assert.equal(d.frame, 'neon');
  assert.equal(d.banner, 'tag');
  assert.equal(d.pip, '#ff0000');
  assert.equal(d.pipText, 'ab');
  assert.equal(d.pipAt, 'bl');
  assert.equal(d.size, 3);
  assert.equal(d.photo, '/token-art/0123456789abcdef01234567.webp', 'pictures from the token art library are fine');
  const bad = cleanTokenDesign({ frame: 'laser', banner: 'x', pip: 'red', pipAt: 'middle', size: 9, photo: '/token-art/../index.json' });
  assert.deepEqual([bad.frame, bad.banner, bad.pip, bad.pipAt, bad.size, bad.photo], ['ring', 'plate', null, 'tr', 1, null]);
  for (const [id, t] of Object.entries(TOKEN_THEMES)) {
    const c = cleanTokenDesign({ ...DEFAULT_TOKEN, ...t });
    assert.equal(c.frame, t.frame, id);
    assert.equal(FRAMES[t.frame].genre, id, `${id}: its frame is its genre's`);
    assert.ok(BANNERS[t.banner], id);
    assert.equal(c.c1, t.c1, id);
  }
});

test('token art: pack paths are sorted into genres, named and sized', async () => {
  const { sortArt, cleanArtIndex, findArt } = await import('../shared/tokenart.js');
  const a = sortArt('Pack/Creatures/Undead/Ghoul_A1_Medium_Undead_01.webp');
  assert.deepEqual(a, { name: 'Ghoul', group: 'Undead', genres: ['fantasy', 'cosmic', 'weirdwest'], size: 1 });
  assert.equal(sortArt('Pack/Adventurers/!Core_Adventurers/!Core_Monk_A2_Unarmed_01.webp').name, 'Monk');
  assert.equal(sortArt('Pack/Creatures/Giant/Cyclops_A1_Huge_Giant_01.webp').size, 3);
  assert.equal(sortArt('Pack/Creatures/Mounts/Horse_A1_Large_Beast_01.webp').size, 2);
  assert.ok(sortArt('Pack/Creatures/Construct/Iron_Golem_A1_Large_Construct_01.webp').genres.includes('cyberpunk'));
  assert.ok(!sortArt('Pack/Creatures/Plant/Lichen_A1_Plant_01.webp').genres.includes('cosmic'), 'words, not bits of words');
  // a zip already sorted into genre folders keeps its own sorting
  assert.deepEqual(sortArt('My art/Weird West/Townsfolk/Barkeep.png'), { name: 'Barkeep', group: 'Townsfolk', genres: ['weirdwest'], size: 1 });
  const c = '0123456789abcdef';
  const idx = cleanArtIndex({
    collections: [{ id: c, name: 'Pack', link: 'javascript:alert(1)' }, { id: 'nope' }],
    items: [
      { id: 'aaaaaaaaaaaaaaaa', c, file: '0123456789abcdef01234567.webp', name: 'Ghoul', group: 'Undead', genres: ['cosmic', 'space'], size: 2 },
      { id: 'bbbbbbbbbbbbbbbb', c, file: '../../etc/passwd', name: 'x' },
      { id: 'cccccccccccccccc', c: 'ffffffffffffffff', file: '0123456789abcdef01234567.webp' },
    ],
  });
  assert.equal(idx.collections.length, 1);
  assert.equal(idx.collections[0].link, '');
  assert.equal(idx.items.length, 1);
  assert.deepEqual(idx.items[0].genres, ['cosmic']);
  assert.equal(findArt(idx.items, { genre: 'cosmic', q: 'und' }).length, 1);
  assert.equal(findArt(idx.items, { genre: 'cyberpunk' }).length, 0);
});
