// Traveller's market: what's on sale where, what it costs, catalogues a GM loads, and what buying does to a sheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN, CATEGORIES, cleanMarket, defaultMarket, offerFor, marketView, priceBasket, purchaseItems, parseCatalogue, cleanCatalogue, catalogueId } from '../shared/travmarket.js';
import { applyPurchase, readMoney, moneyOf } from '../shared/purchase.js';

globalThis.window = globalThis.window || {};
const { SYSTEMS } = await import('../public/js/systems.js');
const { parse } = await import('../shared/dice.js');

const market = (p = {}) => cleanMarket(p, defaultMarket());

test('the built-in list is complete and tidy', () => {
  const ids = new Set();
  const cats = new Set(CATEGORIES.map(([k]) => k));
  for (const it of BUILTIN) {
    assert.ok(!ids.has(it.id), `duplicate id ${it.id}`); ids.add(it.id);
    assert.ok(cats.has(it.cat), `${it.name}: category ${it.cat}`);
    assert.ok(it.price > 0 && it.tl >= 0 && it.about.length > 5, it.name);
    if (it.kind === 'weapon') {
      assert.ok(it.damage && it.skill, `${it.name} needs damage and skill`);
      assert.doesNotThrow(() => parse(it.damage.replace(/\s*\(.*\)$/, '').replace(/×10$/, '')), `${it.name}: ${it.damage}`);
    }
    if (it.kind === 'armour') assert.ok(it.protection > 0, it.name);
  }
  assert.ok(BUILTIN.length >= 100);
});

test('a UWP sets the starport, law level and tech level', () => {
  const m = market({ uwp: 'B788745-9' });
  assert.equal(m.starport, 'B'); assert.equal(m.law, 5); assert.equal(m.tl, 9);
  assert.throws(() => market({ uwp: 'nonsense' }), /UWP/);
});

test('tech level, imports, law and the black market', () => {
  const gauss = BUILTIN.find((x) => x.id === 'gauss');       // TL 12, banned at law 4
  const knife = BUILTIN.find((x) => x.id === 'dagger');      // TL 1, banned at law 8
  const rope = BUILTIN.find((x) => x.id === 'rope');
  assert.equal(offerFor(gauss, market({ tl: 9, starport: 'C', law: 0 })).status, 'tl');
  const imp = offerFor(gauss, market({ tl: 9, starport: 'A', law: 0 }));
  assert.equal(imp.status, 'import'); assert.equal(imp.price, 2250);
  assert.equal(offerFor(gauss, market({ tl: 12, law: 4 })).status, 'banned');
  const black = offerFor(gauss, market({ tl: 12, law: 4, black: true }));
  assert.equal(black.status, 'black'); assert.equal(black.price, 4500);
  assert.equal(offerFor(knife, market({ law: 7 })).status, 'ok');
  assert.equal(offerFor(rope, market({ pricePct: 150 })).price, 15);
});

test('specials are always on sale; the built-in list can be turned off', () => {
  const m = market({ tl: 2, law: 9, specials: [{ name: 'Old navy cutlass', price: 350, about: 'Engraved' }], builtin: false });
  const v = marketView(m);
  assert.equal(v.length, 1);
  assert.equal(v[0].status, 'ok'); assert.equal(v[0].cat, 'specials');
  assert.equal(market({ builtin: false }).builtin, true, 'a market with nothing else keeps the built-in list');
});

test('a basket is priced by the server, and banned things are refused', () => {
  const m = market({ tl: 12, law: 5, starport: 'B' });
  const b = priceBasket(m, [{ id: 'autopistol', qty: 2 }, { id: 'gauss', qty: 1 }, { id: 'nope' }, { id: 'mesh', qty: 1 }]);
  assert.deepEqual(b.refused, ['Gauss rifle', 'nope']);
  assert.equal(b.total, 200 * 2 + 150);
});

test('catalogues: lines, CSV with headings, JSON', () => {
  const t = parseCatalogue('# my list\narmour | Plated coat | 5 | 400 | 6 | 7 | | | 4 | Heavy\nslug | Long gun | 5 | 250 | 4 | 6 | 3D | Gun Combat (Slug) | | \narmour |  | 5 | 10');
  assert.equal(t.items.length, 2);
  assert.equal(t.items[0].kind, 'armour'); assert.equal(t.items[0].protection, 4);
  assert.equal(t.items[1].kind, 'weapon'); assert.equal(t.items[1].skill, 'Gun Combat (Slug)');
  assert.equal(t.errors.length, 1);
  const c = parseCatalogue('Name,Cost,TL,Category,Description\n"Camp stove, folding",Cr60,4,Survival,"Burns anything"');
  assert.equal(c.items[0].name, 'Camp stove, folding'); assert.equal(c.items[0].price, 60); assert.equal(c.items[0].cat, 'survival');
  const j = parseCatalogue(JSON.stringify({ name: 'Mine', items: [{ cat: 'tools', name: 'Spanner', tl: 3, price: 5 }] }));
  assert.equal(j.name, 'Mine'); assert.equal(j.items[0].kind, 'gear');
  assert.equal(cleanCatalogue([{ name: 'A' }, { name: 'A' }]).map((x) => x.id).length, 2);
  assert.equal(catalogueId('Central Supply Catalogue (your copy)'), 'central-supply-catalogue-your-copy');
});

test('credits read the way people write them', () => {
  assert.equal(readMoney('Cr1,200'), 1200);
  assert.equal(readMoney('MCr1.5'), 1500000);
  assert.equal(readMoney('2500 Cr'), 2500);
  assert.equal(readMoney(''), 0);
  assert.equal(readMoney('lots'), null);
  assert.equal(moneyOf({ credits: 'Cr800' }, 'traveller'), 800);
});

test('buying: weapons get a row, better armour is worn, the rest is equipment, credits keep their Cr', () => {
  const d = SYSTEMS.traveller.defaults();
  d.credits = 'Cr10,000'; d.armour = 'Jack'; d.protection = 1;
  const m = market({ tl: 12, law: 0 });
  const b = priceBasket(m, [{ id: 'laserpistol' }, { id: 'cloth' }, { id: 'rope', qty: 2 }]);
  const r = applyPurchase(d, purchaseItems(b.lines), 'traveller');
  assert.deepEqual(r.data.weapons.at(-1), { name: 'Laser pistol', skill: 'Gun Combat (Energy)', damage: '3d6' });
  assert.equal(r.data.armour, 'Cloth'); assert.equal(r.data.protection, 5);
  assert.match(r.data.equipment, /Jack \(taken off\)/);
  assert.match(r.data.equipment, /2× Rope \(50 m\) \(20Cr\)/);
  assert.equal(r.data.credits, 'Cr7,730');
  // worse armour just goes in the kit
  const r2 = applyPurchase(r.data, purchaseItems(priceBasket(m, [{ id: 'jack' }]).lines), 'traveller');
  assert.equal(r2.data.armour, 'Cloth');
  assert.match(r2.data.equipment, /\nJack \(50Cr\)$/);
});

test('a catalogue’s own categories get a capital letter', async () => {
  const { catName } = await import('../shared/travmarket.js');
  assert.equal(catName('augments'), 'Augments');
  assert.equal(catName('slug'), 'Slug guns');
});
