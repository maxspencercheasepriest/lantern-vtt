// Traveller market: a shop the GM opens at a world, where players buy gear onto their own sheets.
// Pure, no DOM: the server (prices, checks) and the browser (travmarket-ui.js) both use it.
//
// The built-in list is our own: generic science-fiction kit with our own one-line descriptions and our own prices
// (the weapon damage and armour numbers are the ones shared/travnpc.js already uses). Nothing here comes from a
// published catalogue. A GM can load their own catalogue on top (`parseCatalogue`: a text/CSV list or JSON): the
// server keeps it in DATA_DIR/market-catalogues/<id>.json, so it's loaded once and every Traveller game on that
// server can pick it. It never goes anywhere else.
//
// What's on sale depends on the world (our own simple rules, explained in the window):
//   - tech level: goods up to the world's TL; class A/B starports also bring in off-world goods (up to TL 12 / TL 10),
//     which cost half as much again;
//   - law level: an item with a `law` number is banned at that law level and above; with the black market on it can
//     still be had, at three times the price;
//   - the GM's price %, and their own one-off specials.

import { WEAPONS } from './travnpc.js';

export const CATEGORIES = [
  ['armour', 'Armour'], ['melee', 'Blades and clubs'], ['slug', 'Slug guns'], ['energy', 'Energy weapons'],
  ['heavy', 'Grenades and explosives'], ['ammo', 'Ammunition'], ['survival', 'Survival and exploration'],
  ['comms', 'Comms'], ['computers', 'Computers and software'], ['sensors', 'Sensors and optics'],
  ['medical', 'Medical'], ['tools', 'Tools'], ['personal', 'Clothing and personal'], ['robots', 'Drones and robots'],
  ['vehicles', 'Vehicles'], ['services', 'Travel and services'], ['other', 'Other'],
];
const CAT_IDS = new Set(CATEGORIES.map(([k]) => k));
// a category of the GM's own ("augments") is shown with a capital letter
export const catName = (k) => (CATEGORIES.find(([id]) => id === k) || [k, String(k || '').replace(/^./, (c) => c.toUpperCase())])[1];

export const STARPORTS = ['A', 'B', 'C', 'D', 'E', 'X'];
/** Off-world goods a starport brings in, by class: the highest TL it imports (0 = only the world's own). */
export const IMPORTS = { A: 12, B: 10, C: 0, D: 0, E: 0, X: 0 };
export const IMPORT_MARKUP = 1.5;
export const BLACK_MARKUP = 3;

// [id, cat, name, tl, price Cr, kg, law (banned at this law level and above, or 0 = never), about, extras]
const W = (name) => ({ kind: 'weapon', damage: WEAPONS[name]?.[0] || '', skill: WEAPONS[name]?.[1] || '' });
const A = (protection) => ({ kind: 'armour', protection });
const G = (damage, skill) => ({ kind: 'weapon', damage, skill });
const ROWS = [
  // armour
  ['jack', 'armour', 'Jack', 1, 50, 1, 0, 'A heavy coat of hardened leather or hide. Turns a glancing knife.', A(1)],
  ['mesh', 'armour', 'Mesh', 6, 150, 2, 0, 'A jacket lined with fine metal-fibre mesh, light enough to wear every day.', A(2)],
  ['flak', 'armour', 'Flak jacket', 7, 300, 4, 6, 'Padded vest with ceramic plates front and back.', A(3)],
  ['vacc', 'armour', 'Vacc suit', 8, 9000, 17, 0, 'Sealed suit with helmet and air for six hours in vacuum.', A(4)],
  ['cloth', 'armour', 'Cloth', 10, 250, 2, 0, 'Layered fabric that stiffens on impact; cut as a long coat or a suit.', A(5)],
  ['hostile', 'armour', 'Hostile environment suit', 8, 12000, 20, 0, 'Insulated, sealed and armoured for searing heat, deep cold or bad air.', A(6)],
  ['combat', 'armour', 'Combat armour', 11, 90000, 18, 2, 'Military full-body armour, sealed against vacuum, with a sensor helmet.', A(13)],
  ['powered', 'armour', 'Powered armour', 13, 220000, 26, 1, 'Motorised military armour: more strength, more protection, and very noticeable.', A(22)],
  ['helmet', 'armour', 'Ballistic helmet', 5, 80, 1, 0, 'A hard shell for the head. Worn with other armour, it adds nothing to Protection here.', { kind: 'gear' }],
  // blades and clubs
  ['dagger', 'melee', 'Dagger', 1, 10, 0.5, 8, 'A fighting knife, easy to hide.', W('Dagger')],
  ['blade', 'melee', 'Blade', 2, 100, 1, 8, 'A long knife or short sword, the spacer’s favourite.', W('Blade')],
  ['cutlass', 'melee', 'Cutlass', 2, 200, 1.5, 8, 'A heavy shipboard sword, at home in corridors.', W('Cutlass')],
  ['rapier', 'melee', 'Rapier', 3, 200, 1, 8, 'A slim duelling sword; carried by those who like to be noticed.', W('Rapier')],
  ['monoblade', 'melee', 'Monoblade', 12, 2500, 1, 7, 'A blade with an edge one molecule thick. Treat it with respect.', W('Monoblade')],
  ['spear', 'melee', 'Spear', 0, 10, 2, 9, 'A long shaft with a point. Simple and reach-y.', G('1d6+2', 'Melee (Blade)')],
  ['cosh', 'melee', 'Cosh', 1, 5, 0.5, 9, 'A weighted club that fits up a sleeve.', W('Cosh')],
  ['stunbaton', 'melee', 'Stun baton', 8, 300, 1, 9, 'A police baton that delivers a shock on contact.', W('Stun baton')],
  // slug guns
  ['bodypistol', 'slug', 'Body pistol', 8, 500, 0.5, 5, 'A small pistol made to slip past scanners.', W('Body pistol')],
  ['snub', 'slug', 'Snub pistol', 8, 150, 0.5, 5, 'A short, low-velocity pistol, safe to fire aboard ship.', W('Snub pistol')],
  ['revolver', 'slug', 'Revolver', 5, 150, 1, 6, 'Six shots, never jams, never goes out of fashion on the frontier.', W('Revolver')],
  ['autopistol', 'slug', 'Autopistol', 6, 200, 1, 6, 'An ordinary self-loading pistol.', W('Autopistol')],
  ['smg', 'slug', 'Submachine gun', 6, 400, 2.5, 4, 'A compact automatic for close-quarters fighting.', G('3d6', 'Gun Combat (Slug)')],
  ['shotgun', 'slug', 'Shotgun', 4, 200, 3.5, 7, 'Pellets or slugs; the settler’s answer to most problems.', W('Shotgun')],
  ['rifle', 'slug', 'Rifle', 5, 200, 4, 6, 'A plain bolt or lever rifle.', W('Rifle')],
  ['huntrifle', 'slug', 'Hunting rifle', 5, 500, 4, 7, 'A rifle with a good scope, licensed on most worlds for game.', W('Hunting rifle')],
  ['assault', 'slug', 'Assault rifle', 7, 500, 4, 4, 'A military rifle that fires single shots or bursts.', W('Assault rifle')],
  ['accurised', 'slug', 'Accurised rifle', 8, 2500, 5, 5, 'A precision rifle with smart optics, for very long shots.', W('Accurised rifle')],
  ['gauss', 'slug', 'Gauss rifle', 12, 1500, 3.5, 4, 'Fires steel needles with magnets: fast, quiet and hard-hitting.', W('Gauss rifle')],
  ['gausspistol', 'slug', 'Gauss pistol', 13, 600, 1, 4, 'A sidearm version of the gauss rifle.', G('3d6', 'Gun Combat (Slug)')],
  // energy weapons
  ['stunner', 'energy', 'Stunner', 10, 500, 0.5, 9, 'Knocks a person out with a pulse. Legal where guns aren’t.', W('Stunner')],
  ['laserpistol', 'energy', 'Laser pistol', 9, 2000, 1.5, 4, 'A sidearm with a belt power pack. No recoil, no noise.', W('Laser pistol')],
  ['lasercarbine', 'energy', 'Laser carbine', 10, 2500, 3, 3, 'A short laser long-arm with a heavier pack.', W('Laser carbine')],
  ['laserrifle', 'energy', 'Laser rifle', 10, 3500, 5, 3, 'A full-size military laser.', G('5d6', 'Gun Combat (Energy)')],
  // grenades and explosives
  ['fraggrenade', 'heavy', 'Fragmentation grenade', 6, 30, 0.5, 2, 'Blasts shrapnel in every direction.', W('Grenade')],
  ['stungrenade', 'heavy', 'Stun grenade', 7, 30, 0.5, 3, 'A flash and a bang that leaves people dazed.', G('3d6 (stun, blast 9m)', 'Athletics (Dexterity)')],
  ['smoke', 'heavy', 'Smoke grenade', 6, 15, 0.5, 4, 'A thick cloud that blocks sight for a few minutes.', { kind: 'gear' }],
  ['rocket', 'heavy', 'Rocket launcher', 9, 2000, 8, 1, 'A shoulder-fired launcher with one reload.', W('Rocket launcher')],
  ['plastic', 'heavy', 'Plastic explosive (1 kg)', 6, 200, 1, 2, 'Mouldable explosive. Detonators extra.', { kind: 'gear' }],
  ['detonators', 'heavy', 'Detonators (5)', 6, 50, 0.2, 2, 'Remote or timed caps for explosives.', { kind: 'gear' }],
  // ammunition
  ['ammopistol', 'ammo', 'Pistol magazine', 6, 10, 0.2, 6, 'A full magazine for a slug pistol.'],
  ['ammorifle', 'ammo', 'Rifle magazine', 6, 15, 0.3, 6, 'A full magazine for a slug rifle or SMG.'],
  ['ammoshot', 'ammo', 'Shotgun shells (box of 20)', 4, 10, 0.5, 7, 'Pellet or slug, as you like.'],
  ['ammogauss', 'ammo', 'Gauss magazine', 12, 40, 0.3, 4, 'Needles and a power cell for a gauss weapon.'],
  ['powerpack', 'ammo', 'Laser power pack', 9, 200, 1, 4, 'A spare pack for a laser pistol or carbine.'],
  ['bodyammo', 'ammo', 'Body pistol clip', 8, 20, 0.1, 5, 'Plastic rounds for a body pistol.'],
  // survival and exploration
  ['backpack', 'survival', 'Backpack', 1, 20, 1, 0, 'A sturdy pack with a frame.'],
  ['rope', 'survival', 'Rope (50 m)', 1, 10, 2, 0, 'Synthetic climbing rope.'],
  ['climbing', 'survival', 'Climbing kit', 5, 200, 4, 0, 'Harness, pitons, ascenders and a hammer.'],
  ['tent', 'survival', 'Tent (two people)', 3, 200, 3, 0, 'Lightweight and quick to pitch.'],
  ['presstent', 'survival', 'Pressure tent', 7, 2000, 25, 0, 'An airtight shelter for two, with a small airlock.'],
  ['rations', 'survival', 'Field rations (a week)', 5, 50, 3, 0, 'Dried meals for one person.'],
  ['filter', 'survival', 'Filter mask', 3, 10, 0.2, 0, 'Lets you breathe a tainted atmosphere.'],
  ['respirator', 'survival', 'Respirator', 5, 100, 0.5, 0, 'Compresses a thin atmosphere so you can breathe it.'],
  ['oxygen', 'survival', 'Oxygen tanks', 5, 500, 5, 0, 'Air for six hours anywhere.'],
  ['coldgear', 'survival', 'Cold-weather clothing', 1, 200, 2, 0, 'Layers and a parka for polar worlds.'],
  ['purifier', 'survival', 'Water purifier', 7, 150, 1, 0, 'Makes local water safe to drink.'],
  ['survivalkit', 'survival', 'Survival kit', 5, 300, 3, 0, 'Fire, water, shelter, signals and a first aid pouch in one bag.'],
  ['torch', 'survival', 'Hand light', 4, 10, 0.2, 0, 'A bright torch that runs for days.'],
  ['locator', 'survival', 'Inertial locator', 9, 1200, 1, 0, 'Knows where you are without satellites.'],
  ['gravbelt', 'survival', 'Grav belt', 12, 100000, 6, 0, 'A belt that lets one person fly for hours.'],
  ['generator', 'survival', 'Portable generator', 8, 5000, 30, 0, 'Power for a camp for a month.'],
  // comms
  ['commdot', 'comms', 'Commdot', 13, 10, 0, 0, 'A tiny comm stuck behind the ear.'],
  ['handset', 'comms', 'Personal comm', 8, 150, 0.2, 0, 'A phone, map, camera and diary in one.'],
  ['radio', 'comms', 'Short-range radio', 5, 100, 1, 0, 'A rugged hand radio, good for a few kilometres.'],
  ['longcomm', 'comms', 'Long-range transceiver', 9, 5000, 10, 0, 'Reaches orbit, or across a continent.'],
  ['uplink', 'comms', 'Satellite uplink', 8, 2000, 2, 0, 'Talks to the world’s satellite network, if it has one.'],
  ['bug', 'comms', 'Listening bug', 9, 200, 0, 4, 'Hides in a room and sends what it hears.'],
  ['jammer', 'comms', 'Comm jammer', 10, 3000, 2, 3, 'Drowns out radio nearby. Very unpopular with the police.'],
  // computers and software
  ['handcomp', 'computers', 'Hand computer', 8, 500, 0.5, 0, 'A pocket computer for notes, maps and small programs.'],
  ['portcomp', 'computers', 'Portable computer', 10, 5000, 1, 0, 'A powerful machine in a tough case.'],
  ['datastick', 'computers', 'Data stick', 7, 5, 0, 0, 'A small storage stick.'],
  ['translator', 'computers', 'Translator program', 10, 500, 0, 0, 'Turns common languages into yours, slowly and literally.'],
  ['expert', 'computers', 'Expert program', 11, 1000, 0, 0, 'Gives a little help with one skill when you have a computer to run it.'],
  ['security', 'computers', 'Security program', 9, 200, 0, 0, 'Keeps your own systems locked.'],
  ['intrusion', 'computers', 'Intrusion program', 10, 10000, 0, 4, 'Helps you get into other people’s systems.'],
  // sensors and optics
  ['binoculars', 'sensors', 'Binoculars', 3, 75, 1, 0, 'Plain, dependable magnification.'],
  ['ebinoculars', 'sensors', 'Electronic binoculars', 8, 750, 1, 0, 'Zoom, low light and a rangefinder.'],
  ['nightvision', 'sensors', 'Night-vision goggles', 9, 500, 0.5, 0, 'See in the dark by starlight or heat.'],
  ['motion', 'sensors', 'Motion sensor', 8, 1000, 1, 0, 'Warns when something moves nearby.'],
  ['radcounter', 'sensors', 'Radiation counter', 5, 250, 0.5, 0, 'Clicks when it matters.'],
  ['metaldet', 'sensors', 'Metal detector', 6, 200, 1, 0, 'Finds metal under soil or in luggage.'],
  ['scanner', 'sensors', 'Hand scanner', 11, 4000, 1, 0, 'Reads the air, the ground, and anything alive within 50 m.'],
  // medical
  ['firstaid', 'medical', 'First aid kit', 4, 50, 1, 0, 'Bandages, splints and painkillers.'],
  ['medikit', 'medical', 'Medikit', 8, 1000, 3, 0, 'A doctor’s bag with diagnostics and drugs.'],
  ['surgery', 'medical', 'Field surgery kit', 10, 5000, 8, 0, 'Enough to operate away from a hospital.'],
  ['healdrug', 'medical', 'Healing accelerant (dose)', 10, 200, 0, 0, 'Speeds up natural healing for a few days.'],
  ['painhypo', 'medical', 'Painkiller hypo', 7, 50, 0, 0, 'Blocks pain for an hour; keeps a hurt person on their feet.'],
  ['antirad', 'medical', 'Anti-radiation drug (dose)', 8, 1000, 0, 0, 'Flushes out some of a radiation dose if taken in time.'],
  ['combatstim', 'medical', 'Combat stimulant (dose)', 10, 1000, 0, 4, 'Faster reactions for a fight, and a crash afterwards.'],
  // tools
  ['mechtools', 'tools', 'Mechanical toolkit', 4, 1000, 12, 0, 'Spanners, drivers, a vice and a lot of patience.'],
  ['electools', 'tools', 'Electronics toolkit', 7, 2000, 3, 0, 'Meters, probes and fine tools for circuits.'],
  ['spanner', 'tools', 'Hydro-spanner', 10, 500, 2, 0, 'A powered spanner for ship fittings. Hits hard, too.', W('Hydro-spanner')],
  ['cutter', 'tools', 'Cutting torch', 6, 500, 5, 0, 'Cuts through hull plate and locked doors.'],
  ['suitpatch', 'tools', 'Vacc suit patch kit', 8, 50, 0.5, 0, 'Seals a torn suit in seconds.'],
  ['lockbreaker', 'tools', 'Electronic lock breaker', 9, 1000, 1, 5, 'Talks a lock into opening.'],
  ['disguise', 'tools', 'Disguise kit', 6, 1000, 2, 0, 'Makeup, hair, small prosthetics.'],
  ['forgery', 'tools', 'Forgery kit', 8, 3000, 2, 3, 'For papers and IDs that aren’t quite real.'],
  // clothing and personal
  ['clothes', 'personal', 'Everyday clothes', 1, 50, 1, 0, 'What people wear here.'],
  ['shipsuit', 'personal', 'Shipsuit', 7, 100, 0.5, 0, 'A one-piece working suit with lots of pockets.'],
  ['fineclothes', 'personal', 'Fine clothes', 1, 500, 1, 0, 'Good enough for a dinner with the local gentry.'],
  ['formal', 'personal', 'Formal wear', 1, 1500, 1, 0, 'For a noble’s reception or a court appearance.'],
  ['holster', 'personal', 'Holster', 1, 50, 0.2, 0, 'Belt, shoulder or ankle.'],
  ['luggage', 'personal', 'Travel case', 4, 100, 2, 0, 'A lockable case for a long trip.'],
  // drones and robots
  ['recondrone', 'robots', 'Recon drone', 9, 5000, 2, 0, 'A small flying camera with an hour of flight.'],
  ['courier', 'robots', 'Courier drone', 10, 8000, 5, 0, 'Carries a parcel across town by itself.'],
  ['servant', 'robots', 'Servant robot', 11, 40000, 80, 0, 'Cleans, carries and makes tea. Not clever.'],
  ['pet', 'robots', 'Robot pet', 9, 1500, 5, 0, 'Friendly, quiet, never needs feeding.'],
  // vehicles
  ['bicycle', 'vehicles', 'Bicycle', 3, 100, 15, 0, 'Two wheels and your own legs.'],
  ['motorbike', 'vehicles', 'Motorbike', 5, 3000, 150, 0, 'Fast and fun on a road.'],
  ['groundcar', 'vehicles', 'Ground car', 6, 8000, 1000, 0, 'A four-seat car for roads.'],
  ['atv', 'vehicles', 'All-terrain vehicle', 7, 30000, 4000, 0, 'A sealed, tracked or six-wheeled explorer for rough country.'],
  ['gravbike', 'vehicles', 'Grav bike', 10, 50000, 200, 0, 'Floats and flies a few metres up, very quickly.'],
  ['airraft', 'vehicles', 'Air/raft', 8, 275000, 4000, 0, 'An open grav flyer: the everyday workhorse of travellers.'],
  // travel and services
  ['lowpass', 'services', 'Low passage (one jump)', 9, 1000, 0, 0, 'A cold-sleep berth. Usually you wake up.'],
  ['midpass', 'services', 'Middle passage (one jump)', 9, 8000, 0, 0, 'A shared cabin and the ship’s food.'],
  ['highpass', 'services', 'High passage (one jump)', 9, 10000, 0, 0, 'A cabin to yourself and dinner with the captain.'],
  ['lodging', 'services', 'Starport hotel (a week)', 5, 300, 0, 0, 'A clean room near the docks.'],
  ['meals', 'services', 'Meals (a week)', 1, 100, 0, 0, 'Eating out, nothing fancy.'],
  ['permit', 'services', 'Weapon permit', 5, 500, 0, 0, 'Lets you carry one listed weapon openly on this world.'],
];

const make = ([id, cat, name, tl, price, kg, law, about, extra = {}]) => ({ id, cat, name, tl, price, kg, law, about, kind: 'gear', ...extra });
export const BUILTIN = ROWS.map(make);

// ---------- a GM's own catalogue ----------

const clean = (s, max = 80) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const n = (v, def = 0) => { const x = Number(String(v ?? '').replace(/[, ]|cr/gi, '')); return Number.isFinite(x) ? x : def; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const slug = (s) => clean(s, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
const findCat = (s) => {
  const t = clean(s, 40).toLowerCase();
  if (!t) return 'other';
  if (CAT_IDS.has(t)) return t;
  const hit = CATEGORIES.find(([, name]) => name.toLowerCase() === t);
  return hit ? hit[0] : t.replace(/[^a-z0-9 &/-]/g, '').slice(0, 40) || 'other';
};
export const MAX_ITEMS = 1500;

/** One item from a GM's catalogue, made safe. Unknown categories are kept as their own name. */
export function cleanItem(raw, i = 0) {
  const name = clean(raw?.name);
  if (!name) return null;
  const kind = ['weapon', 'armour', 'gear'].includes(raw.kind) ? raw.kind : raw.damage ? 'weapon' : raw.protection ? 'armour' : 'gear';
  const it = {
    id: clean(raw.id, 40) || `${slug(name)}-${i}`,
    cat: findCat(raw.cat || raw.category),
    name,
    tl: clamp(Math.round(n(raw.tl, 0)), 0, 33),
    price: clamp(Math.round(n(raw.price, 0) * 100) / 100, 0, 1e9),
    kg: clamp(n(raw.kg, 0), 0, 1e6),
    law: clamp(Math.round(n(raw.law, 0)), 0, 33),
    about: clean(raw.about, 300),
    kind,
  };
  if (kind === 'weapon') { it.damage = clean(raw.damage, 30); it.skill = clean(raw.skill, 40); }
  if (kind === 'armour') it.protection = clamp(Math.round(n(raw.protection, 0)), 0, 40);
  return it;
}
export function cleanCatalogue(list) {
  const out = [], seen = new Set();
  for (const raw of (Array.isArray(list) ? list : []).slice(0, MAX_ITEMS)) {
    const it = cleanItem(raw, out.length);
    if (!it) continue;
    while (seen.has(it.id)) it.id += 'x';
    seen.add(it.id);
    out.push(it);
  }
  return out;
}

export const CATALOGUE_COLUMNS = ['category', 'name', 'tl', 'price', 'kg', 'law', 'damage', 'skill', 'protection', 'about'];
/**
 * A GM's catalogue from text: JSON (an array of items, or {items}) or one item per line, fields split by | or tabs or
 * commas, in the order of CATALOGUE_COLUMNS. A first line naming the columns sets its own order. Lines starting with
 * # are comments. Returns { items, errors }.
 */
export function parseCatalogue(text) {
  const src = String(text || '').replace(/^﻿/, '').trim();
  if (!src) return { items: [], errors: ['The file is empty'] };
  if (/^[[{]/.test(src)) {
    try {
      const j = JSON.parse(src);
      return { items: cleanCatalogue(Array.isArray(j) ? j : j.items), errors: [], name: Array.isArray(j) ? '' : clean(j.name, 80) };
    } catch (e) { return { items: [], errors: [`Not valid JSON: ${e.message}`] }; }
  }
  const lines = src.split(/\r?\n/).filter((l) => l.trim() && !/^\s*#/.test(l));
  const sep = /\|/.test(lines[0]) ? '|' : /\t/.test(lines[0]) ? '\t' : ',';
  const split = (l) => (sep === ',' ? csvCells(l) : l.split(sep)).map((c) => c.trim());
  let cols = CATALOGUE_COLUMNS;
  const head = split(lines[0]).map((c) => c.toLowerCase());
  if (head.includes('name')) {
    cols = head.map((c) => (c === 'cat' ? 'category' : c === 'cost' || c === 'cr' ? 'price' : c === 'mass' ? 'kg' : c === 'description' ? 'about' : c));
    lines.shift();
  }
  const raws = [], errors = [];
  lines.forEach((l, i) => {
    const cells = split(l), o = {};
    cols.forEach((c, k) => { if (cells[k] !== undefined) o[c === 'category' ? 'cat' : c] = cells[k]; });
    if (!clean(o.name)) { errors.push(`Line ${i + 1}: no name`); return; }
    raws.push(o);
  });
  return { items: cleanCatalogue(raws), errors: errors.slice(0, 20) };
}
function csvCells(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

// ---------- the market at a world ----------

const EHEX = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const defaultMarket = () => ({
  open: false, world: '', starport: 'C', tl: 9, law: 4, pricePct: 100, black: false, builtin: true, specials: [], catalogue: '',
});

/** The GM's market settings, made safe (`before` keeps what isn't given). */
export function cleanMarket(p = {}, before = defaultMarket()) {
  const m = { ...defaultMarket(), ...before };
  if ('open' in p) m.open = !!p.open;
  if ('world' in p) m.world = clean(p.world, 60);
  if ('uwp' in p && p.uwp) {
    const u = /^([ABCDEX])[0-9A-HJ-NP-Z]{5}([0-9A-HJ-NP-Z])-([0-9A-HJ-NP-Z])$/i.exec(clean(p.uwp, 12));
    if (!u) throw new Error('That isn’t a UWP: it looks like A788899-C');
    m.starport = u[1].toUpperCase(); m.law = EHEX.indexOf(u[2].toUpperCase()); m.tl = EHEX.indexOf(u[3].toUpperCase());
  }
  if ('starport' in p && STARPORTS.includes(String(p.starport).toUpperCase())) m.starport = String(p.starport).toUpperCase();
  if ('tl' in p) m.tl = clamp(Math.round(n(p.tl, m.tl)), 0, 33);
  if ('law' in p) m.law = clamp(Math.round(n(p.law, m.law)), 0, 33);
  if ('pricePct' in p) m.pricePct = clamp(Math.round(n(p.pricePct, 100)), 10, 1000);
  if ('black' in p) m.black = !!p.black;
  if ('builtin' in p) m.builtin = !!p.builtin;
  if ('specials' in p) m.specials = cleanCatalogue(p.specials).slice(0, 60).map((x, i) => ({ ...x, id: `sp-${i}-${slug(x.name)}`, cat: 'specials' }));
  if ('catalogue' in p) m.catalogue = catalogueId(p.catalogue) || '';
  if (typeof m.catalogue !== 'string') m.catalogue = '';      // saves from before catalogues were kept server-wide
  if (!m.builtin && !m.catalogue && !m.specials.length) m.builtin = true;
  return m;
}

/** A catalogue's id from its name: what the server's file is called. */
export const catalogueId = (s) => slug(s).slice(0, 40).replace(/-+$/, '') === 'item' ? '' : slug(s).slice(0, 40).replace(/-+$/, '');

/**
 * Everything the market could sell: the built-in list (if on), the chosen catalogue's items (`m.items`, filled in by
 * the server from its catalogue file, ids prefixed so they never clash) and the GM's specials.
 */
export const stockOf = (m) => [...(m.builtin !== false ? BUILTIN : []), ...(Array.isArray(m.items) ? m.items : []), ...(m.specials || [])];

/**
 * How an item stands at this market: status 'ok' | 'import' (off-world, dearer) | 'black' (banned, black market) |
 * 'banned' | 'tl' (not made or brought here); price is what it costs here (rounded), why says so in words.
 */
export function offerFor(item, m) {
  const pct = (m.pricePct || 100) / 100;
  const own = item.tl <= m.tl;
  const imported = !own && item.tl <= (IMPORTS[m.starport] || 0);
  const special = item.cat === 'specials';
  if (!own && !imported && !special) return { status: 'tl', price: null, why: `TL ${item.tl}: not made or brought in here` };
  let mult = pct * (imported && !special ? IMPORT_MARKUP : 1);
  const banned = item.law > 0 && m.law >= item.law && !special;
  if (banned && !m.black) return { status: 'banned', price: null, why: `Banned at law level ${item.law} and above` };
  if (banned) mult *= BLACK_MARKUP;
  const price = Math.round(item.price * mult * 100) / 100;
  if (banned) return { status: 'black', price, why: `Banned here: black market, ×${BLACK_MARKUP}` };
  if (imported && !special) return { status: 'import', price, why: `Off-world goods (TL ${item.tl}), ×${IMPORT_MARKUP}` };
  return { status: 'ok', price, why: '' };
}
export const canBuy = (offer) => offer.status === 'ok' || offer.status === 'import' || offer.status === 'black';

/** The market's stock with what each item costs here. */
export const marketView = (m) => stockOf(m).map((it) => ({ ...it, ...offerFor(it, m) }));

/** What a basket [{id, qty}] comes to here: { lines [{item, qty, price}], total, refused [names] }. */
export function priceBasket(m, basket) {
  const stock = new Map(stockOf(m).map((x) => [x.id, x]));
  const lines = [], refused = [];
  let total = 0;
  for (const b of (Array.isArray(basket) ? basket : []).slice(0, 50)) {
    const it = stock.get(String(b?.id || ''));
    if (!it) { refused.push(String(b?.id || '?').slice(0, 40)); continue; }
    const offer = offerFor(it, m);
    if (!canBuy(offer)) { refused.push(it.name); continue; }
    const qty = clamp(Math.round(n(b.qty, 1)), 1, 99);
    lines.push({ item: it, qty, price: offer.price, black: offer.status === 'black' });
    total += offer.price * qty;
  }
  return { lines, total: Math.round(total * 100) / 100, refused };
}

/** A basket's lines as purchase items for shared/purchase.js. */
export const purchaseItems = (lines) => lines.map(({ item, qty, price }) => ({
  name: item.name, qty, price, kind: item.kind,
  ...(item.kind === 'weapon' ? { damage: item.damage, skill: item.skill } : {}),
  ...(item.kind === 'armour' ? { protection: item.protection } : {}),
}));

export const formatCredits = (x) => `Cr${Math.round(x).toLocaleString('en-GB')}`;
