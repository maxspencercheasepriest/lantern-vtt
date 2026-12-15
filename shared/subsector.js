// Traveller subsector generator: an 8 × 10 hex map of star systems, each with a main world described by its UWP
// (Universal World Profile). Pure and seeded: the same seed and density always give the same subsector, here and in
// the browser. The world rules follow the usual 2D procedure (size, atmosphere, hydrographics, population,
// government, law, starport, tech level, bases, trade codes); the names, wording and routes are our own.
//
// Subsector: { seed, density, name, cols: 8, rows: 10, worlds: [World], routes: [[hexA, hexB]] }
// World:     { hex: '0304', col, row, name, starport, size, atm, hydro, pop, gov, law, tech,
//              bases: ['N', 'S'], gasGiant, zone: '' | 'A' | 'R', codes: ['Ag', …], uwp: 'A788899-C' }
import { rng } from './mapgen.js';

export const COLS = 8, ROWS = 10;
export const EHEX = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ehex = (n) => EHEX[Math.max(0, Math.min(33, n | 0))];

/** How likely each hex is to hold a star system. */
export const DENSITIES = {
  rift: { label: 'Rift', chance: 1 / 6 },
  sparse: { label: 'Sparse', chance: 1 / 3 },
  standard: { label: 'Standard', chance: 1 / 2 },
  dense: { label: 'Dense', chance: 2 / 3 },
};

const d6 = (r) => r.int(1, 6);
const twoD = (r) => d6(r) + d6(r);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/** Hex number as Traveller writes it: column then row, two digits each ("0310"). */
export const hexId = (col, row) => `${String(col).padStart(2, '0')}${String(row).padStart(2, '0')}`;

/** Distance in parsecs between two hexes (columns 1-based; even columns sit half a hex lower). */
export function hexDistance(a, b) {
  const cube = (h) => { const q = h.col - 1, rr = h.row - 1; const x = q, z = rr - (q - (q & 1)) / 2; return [x, -x - z, z]; };
  const [ax, ay, az] = cube(a), [bx, by, bz] = cube(b);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}

// ---------- names (made-up syllables; nothing from any published setting) ----------
const START = ['Ar', 'Bel', 'Cor', 'Dra', 'El', 'Fen', 'Gal', 'Hal', 'Ix', 'Jor', 'Kel', 'Lun', 'Mar', 'Nor', 'Or', 'Pel', 'Quen', 'Ros',
  'Sar', 'Tal', 'Ul', 'Ves', 'Wen', 'Yar', 'Zan', 'Ath', 'Bry', 'Cas', 'Dun', 'Esk', 'Gry', 'Hesp', 'Iv', 'Kor', 'Lir', 'Mog', 'Nym', 'Ost', 'Pry', 'Sev', 'Tor', 'Vor'];
const MID = ['a', 'e', 'i', 'o', 'u', 'ae', 'ia', 'or', 'an', 'el', 'is', 'ur', 'en', 'ol', 'ar'];
const END = ['dor', 'ra', 'nis', 'thos', 'mere', 'van', 'lia', 'gard', 'ston', 'x', 'ne', 'rin', 'tis', 'hold', 'mar', 'cy', 'ven', 'dal', 'ka', 'ros', 'ith', 'um', 'on', 'ess'];
const TAILS = ['Prime', 'Reach', 'Station', 'Landing', 'Deep', 'Beta', 'Minor', 'Haven', 'Drift', 'Point'];

export function worldName(r) {
  let n = r.pick(START) + (r.chance(0.6) ? r.pick(MID) : '') + r.pick(END);
  n = n[0] + n.slice(1).toLowerCase();
  if (r.chance(0.1)) n += ` ${r.pick(TAILS)}`;
  return n;
}
const SUB_NAMES = ['Marches', 'Reach', 'Expanse', 'Verge', 'Cluster', 'Drift', 'Frontier', 'Gulf', 'Spinward Run', 'Pale', 'Main', 'Hollows'];
export function subsectorName(r) {
  const n = r.pick(START) + r.pick(END);
  return `${n[0]}${n.slice(1).toLowerCase()} ${r.pick(SUB_NAMES)}`;
}

// ---------- one world ----------
export function makeWorld(r) {
  const size = twoD(r) - 2;
  const atm = size === 0 ? 0 : clamp(twoD(r) - 7 + size, 0, 15);
  let hydro = 0;
  if (size > 1) {
    let dm = 0;
    if (atm <= 1 || atm >= 10) dm -= 4;
    hydro = clamp(twoD(r) - 7 + size + dm, 0, 10);
  }
  const pop = twoD(r) - 2;
  const gov = pop === 0 ? 0 : clamp(twoD(r) - 7 + pop, 0, 15);
  const law = pop === 0 ? 0 : clamp(twoD(r) - 7 + gov, 0, 15);
  // starport: busier worlds get better ports
  let sp = twoD(r) + (pop >= 10 ? 2 : pop >= 8 ? 1 : pop <= 2 ? -2 : pop <= 4 ? -1 : 0);
  const starport = sp <= 2 ? 'X' : sp <= 4 ? 'E' : sp <= 6 ? 'D' : sp <= 8 ? 'C' : sp <= 10 ? 'B' : 'A';
  let tech = 0;
  if (pop > 0) {
    let dm = { A: 6, B: 4, C: 2, D: 0, E: 0, X: -4 }[starport];
    dm += size <= 1 ? 2 : size <= 4 ? 1 : 0;
    dm += atm <= 3 || atm >= 10 ? 1 : 0;
    dm += hydro === 0 || hydro === 9 ? 1 : hydro === 10 ? 2 : 0;
    dm += pop >= 1 && pop <= 5 ? 1 : pop === 8 ? 1 : pop === 9 ? 2 : pop >= 10 ? 4 : 0;
    dm += gov === 0 || gov === 5 ? 1 : gov === 7 ? 2 : gov >= 13 ? -2 : 0;
    tech = clamp(d6(r) + dm, 0, 15);
    // nobody lives without air they can't make
    const minTech = atm <= 1 || atm === 10 ? 8 : atm <= 3 || atm === 11 ? 9 : atm === 12 || atm >= 13 ? 7 : atm === 4 || atm === 7 || atm === 9 ? 5 : 0;
    if (tech < minTech) tech = minTech;
  }
  const bases = [];
  if ((starport === 'A' || starport === 'B') && twoD(r) >= 8) bases.push('N');
  const scoutOn = { A: 10, B: 9, C: 8, D: 7 }[starport];
  if (scoutOn && twoD(r) >= scoutOn) bases.push('S');
  if ((starport === 'D' || starport === 'E' || starport === 'X') && pop > 0 && law <= 3 && twoD(r) >= 11) bases.push('P');
  const gasGiant = twoD(r) <= 9;
  const w = { starport, size, atm, hydro, pop, gov, law, tech, bases, gasGiant };
  w.codes = tradeCodes(w);
  // amber worlds are worth a warning; red ones are closed to travellers
  let zone = '';
  if (pop > 0 && (atm >= 10 || gov === 0 || gov === 7 || gov === 10 || law === 0 || law >= 9) && r.chance(0.5)) zone = 'A';
  if (zone === 'A' && r.chance(0.12)) zone = 'R';
  w.zone = zone;
  w.uwp = uwpOf(w);
  return w;
}

export const uwpOf = (w) => `${w.starport}${[w.size, w.atm, w.hydro, w.pop, w.gov, w.law].map(ehex).join('')}-${ehex(w.tech)}`;

/** Parse "A788899-C" back to numbers; null if it isn't a UWP. */
export function parseUwp(s) {
  const m = /^([ABCDEX])([0-9A-HJ-NP-Z]{6})-([0-9A-HJ-NP-Z])$/i.exec(String(s || '').trim());
  if (!m) return null;
  const v = m[2].toUpperCase().split('').map((c) => EHEX.indexOf(c));
  return { starport: m[1].toUpperCase(), size: v[0], atm: v[1], hydro: v[2], pop: v[3], gov: v[4], law: v[5], tech: EHEX.indexOf(m[3].toUpperCase()) };
}

// ---------- trade codes ----------
const between = (v, lo, hi) => v >= lo && v <= hi;
export const TRADE_CODES = {
  Ag: { name: 'Agricultural', test: (w) => between(w.atm, 4, 9) && between(w.hydro, 4, 8) && between(w.pop, 5, 7) },
  As: { name: 'Asteroid belt', test: (w) => w.size === 0 && w.atm === 0 && w.hydro === 0 },
  Ba: { name: 'Barren', test: (w) => w.pop === 0 && w.gov === 0 && w.law === 0 },
  De: { name: 'Desert', test: (w) => w.atm >= 2 && w.atm <= 9 && w.hydro === 0 },
  Fl: { name: 'Fluid oceans', test: (w) => w.atm >= 10 && w.hydro >= 1 },
  Ga: { name: 'Garden world', test: (w) => between(w.size, 6, 8) && [5, 6, 8].includes(w.atm) && between(w.hydro, 5, 7) },
  Hi: { name: 'High population', test: (w) => w.pop >= 9 },
  Ht: { name: 'High tech', test: (w) => w.tech >= 12 },
  Ic: { name: 'Ice-capped', test: (w) => w.atm <= 1 && w.hydro >= 1 },
  In: { name: 'Industrial', test: (w) => [0, 1, 2, 4, 7, 9, 10, 11, 12].includes(w.atm) && w.pop >= 9 },
  Lo: { name: 'Low population', test: (w) => between(w.pop, 1, 3) },
  Lt: { name: 'Low tech', test: (w) => w.pop >= 1 && w.tech <= 5 },
  Na: { name: 'Non-agricultural', test: (w) => w.atm <= 3 && w.hydro <= 3 && w.pop >= 6 },
  Ni: { name: 'Non-industrial', test: (w) => between(w.pop, 4, 6) },
  Po: { name: 'Poor', test: (w) => between(w.atm, 2, 5) && w.hydro <= 3 },
  Ri: { name: 'Rich', test: (w) => [6, 8].includes(w.atm) && between(w.pop, 6, 8) && between(w.gov, 4, 9) },
  Va: { name: 'Vacuum', test: (w) => w.atm === 0 },
  Wa: { name: 'Water world', test: (w) => (between(w.atm, 3, 9) || w.atm >= 13) && w.hydro >= 10 },
};
export const tradeCodes = (w) => Object.entries(TRADE_CODES).filter(([, c]) => c.test(w)).map(([k]) => k);

// ---------- the subsector ----------
export function generateSubsector({ seed = 1, density = 'standard', name = '' } = {}) {
  const dens = DENSITIES[density] ? density : 'standard';
  const r = rng((seed ^ 0x7a5e) >>> 0);
  const worlds = [];
  const names = new Set();
  for (let col = 1; col <= COLS; col++) {
    for (let row = 1; row <= ROWS; row++) {
      if (!r.chance(DENSITIES[dens].chance)) continue;
      const w = makeWorld(r);
      let n = worldName(r), tries = 0;
      while (names.has(n) && tries++ < 20) n = worldName(r);
      names.add(n);
      worlds.push({ hex: hexId(col, row), col, row, name: n, ...w });
    }
  }
  const sub = { seed, density: dens, name: String(name || '').trim().slice(0, 60) || subsectorName(r), cols: COLS, rows: ROWS, worlds, routes: routesFor(worlds) };
  return sub;
}

/**
 * Trade routes: good ports (A or B) are linked to each other up to 3 parsecs apart, and to a C port up to 2 parsecs away;
 * each world keeps only its three nearest links so the map stays readable.
 */
export function routesFor(worlds) {
  const good = (w) => w.starport === 'A' || w.starport === 'B';
  const cand = [];
  for (let i = 0; i < worlds.length; i++) {
    for (let j = i + 1; j < worlds.length; j++) {
      const a = worlds[i], b = worlds[j], d = hexDistance(a, b);
      const ok = (good(a) && good(b) && d <= 3) || ((good(a) || good(b)) && (a.starport === 'C' || b.starport === 'C') && d <= 2);
      if (ok && a.zone !== 'R' && b.zone !== 'R') cand.push([d, a.hex, b.hex]);
    }
  }
  cand.sort((x, y) => x[0] - y[0] || (x[1] + x[2]).localeCompare(y[1] + y[2]));
  const links = {}, out = [];
  for (const [, a, b] of cand) {
    if ((links[a] || 0) >= 3 || (links[b] || 0) >= 3) continue;
    links[a] = (links[a] || 0) + 1; links[b] = (links[b] || 0) + 1;
    out.push([a, b]);
  }
  return out;
}

// ---------- plain words for the GM ----------
const STARPORTS = {
  A: 'Excellent: refined fuel, a shipyard that builds starships, full repairs',
  B: 'Good: refined fuel, a shipyard for small craft, full repairs',
  C: 'Routine: unrefined fuel, some repairs',
  D: 'Poor: unrefined fuel, no repairs',
  E: 'Frontier: a cleared landing area, no fuel',
  X: 'None: no port at all',
};
const SIZES = ['Asteroid belt or tiny body', 'About 1,600 km across', 'About 3,200 km across', 'About 4,800 km across', 'About 6,400 km across',
  'About 8,000 km across', 'About 9,600 km across', 'About 11,200 km across', 'About 12,800 km across (Earth-sized)', 'About 14,400 km across', 'About 16,000 km across'];
const ATMOS = ['None (vacuum)', 'Trace', 'Very thin, tainted', 'Very thin', 'Thin, tainted', 'Thin', 'Standard', 'Standard, tainted', 'Dense',
  'Dense, tainted', 'Exotic', 'Corrosive', 'Insidious', 'Very dense', 'Low', 'Unusual'];
const GOVS = ['None', 'Company or corporation', 'Participating democracy', 'Self-perpetuating oligarchy', 'Representative democracy',
  'Feudal technocracy', 'Captive government (a colony or occupied world)', 'Balkanised (several rival nations)', 'Civil service bureaucracy',
  'Impersonal bureaucracy', 'Charismatic dictator', 'Non-charismatic leader', 'Charismatic oligarchy', 'Religious dictatorship',
  'Religious autocracy', 'Totalitarian oligarchy'];
const LAWS = ['No law', 'Poison gas, explosives and undetectable weapons banned', 'Portable energy and laser weapons banned', 'Military weapons banned',
  'Light assault weapons and submachine guns banned', 'Personal concealable weapons banned', 'All firearms except shotguns and stunners banned',
  'Shotguns banned', 'Bladed weapons controlled; no weapons in public', 'Any weapon outside the home banned'];
const BASES = { N: 'Naval base', S: 'Scout base', P: 'Pirate haven' };
const ZONES = { A: 'Amber zone: travellers should take care', R: 'Red zone: travel here is forbidden' };
const POP = ['Nobody (or a handful of visitors)', 'A few people', 'Hundreds', 'Thousands', 'Tens of thousands', 'Hundreds of thousands', 'Millions',
  'Tens of millions', 'Hundreds of millions', 'Billions', 'Tens of billions'];
const TECH = (t) => (t <= 3 ? 'Pre-industrial' : t <= 5 ? 'Industrial' : t <= 8 ? 'Pre-stellar (spaceflight in the system)' : t <= 11 ? 'Early stellar (jump drives)' : t <= 14 ? 'Average stellar' : 'High stellar');

/** [label, value] pairs describing a world, for a note or the generator's side panel. */
export function describeWorld(w) {
  return [
    ['Starport', `${w.starport}: ${STARPORTS[w.starport]}`],
    ['Size', `${ehex(w.size)}: ${SIZES[w.size] || 'Large'}`],
    ['Atmosphere', `${ehex(w.atm)}: ${ATMOS[w.atm]}`],
    ['Hydrographics', `${ehex(w.hydro)}: ${w.hydro * 10}% water`],
    ['Population', `${ehex(w.pop)}: ${POP[w.pop] || 'Huge'}`],
    ['Government', `${ehex(w.gov)}: ${GOVS[w.gov]}`],
    ['Law level', `${ehex(w.law)}: ${LAWS[Math.min(9, w.law)]}${w.law > 9 ? ' (and stricter still)' : ''}`],
    ['Tech level', `${ehex(w.tech)}: ${TECH(w.tech)}`],
    ...(w.bases.length ? [['Bases', w.bases.map((b) => BASES[b]).join(', ')]] : []),
    ['Gas giant', w.gasGiant ? 'Yes: ships can skim fuel' : 'None in the system'],
    ...(w.codes.length ? [['Trade codes', w.codes.map((c) => `${c} (${TRADE_CODES[c].name})`).join(', ')]] : []),
    ...(w.zone ? [['Travel zone', ZONES[w.zone]]] : []),
  ];
}

/** The GM's notes for a subsector: an overview with a table of worlds, then one note per world. */
export function subsectorNotes(sub, { quirks = [] } = {}) {
  const qr = rng((sub.seed ^ 0x9e3779b1) >>> 0);
  const folder = `Subsectors/${sub.name.replace(/\//g, '-')}`;
  const ordered = [...sub.worlds].sort((a, b) => a.hex.localeCompare(b.hex));
  const linkName = (w) => `${w.name} (${w.hex})`;
  const rows = ordered.map((w) => `| ${w.hex} | [[${linkName(w)}]] | ${w.uwp} | ${w.bases.join(' ') || '–'} | ${w.codes.join(' ') || '–'} | ${w.zone || '–'} | ${w.gasGiant ? 'G' : '–'} |`);
  const overview = {
    title: `${sub.name} subsector`, folder,
    body: (sub.source
      ? `**${sub.worlds.length} worlds** from [${sub.source.site}](${sub.source.url}): ${sub.source.sector}, subsector ${sub.source.subsector}. Trade routes are Lantern's own guess.\n\n`
      : `**${sub.worlds.length} worlds**, ${DENSITIES[sub.density].label.toLowerCase()} density. Seed ${sub.seed}.\n\n`)
      + '| Hex | World | UWP | Bases | Trade | Zone | GG |\n|---|---|---|---|---|---|---|\n' + rows.join('\n')
      + `\n\nBases: N naval, S scout, P pirate haven. Zones: A amber, R red. GG: a gas giant for fuel skimming.${sub.routes.length ? `\n\n**Trade routes:** ${sub.routes.map(([a, b]) => `${ordered.find((w) => w.hex === a)?.name}–${ordered.find((w) => w.hex === b)?.name}`).join(', ')}.` : ''}`,
  };
  const worlds = ordered.map((w) => {
    const near = ordered.filter((o) => o !== w && hexDistance(o, w) <= 2).map((o) => `[[${linkName(o)}|${o.name}]] (${hexDistance(o, w)} pc)`);
    return {
      title: linkName(w), folder,
      body: `**${w.uwp}** · hex ${w.hex}${w.sectorHex ? ` (sector hex ${w.sectorHex})` : ''}\n\n${describeWorld(w).map(([k, v]) => `- **${k}:** ${v}`).join('\n')}`
        + (w.allegiance ? `\n- **Allegiance:** ${w.allegiance}` : '') + (w.remarks ? `\n- **Remarks on the map:** ${w.remarks}` : '')
        + (quirks.length && w.pop > 0 && qr.chance(0.6) ? `\n\n**Something odd:** ${qr.pick(quirks)}.` : '')
        + `\n\n**Within two jumps:** ${near.length ? near.join(', ') : 'nothing. A jump-1 ship is stuck here without a jump-2 drive'}.`,
    };
  });
  return [overview, ...worlds];
}
