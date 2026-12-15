// Traveller Map (travellermap.com) → a Lantern subsector. Traveller Map is a fan site with a public API for the
// official Traveller setting's sectors. Nothing from it is bundled with Lantern: the GM's browser asks for one
// subsector when they want it, and this file turns the answer (the "tab delimited" SEC format) into the same shape
// shared/subsector.js makes, so the subsector window, map drawing and notes work the same. Pure: no fetching here.
import { COLS, ROWS, hexId, parseUwp, uwpOf, tradeCodes, TRADE_CODES, routesFor } from './subsector.js';

export const TM_SITE = 'https://travellermap.com';
export const SUBSECTOR_LETTERS = 'ABCDEFGHIJKLMNOP'.split('');

/** Where to ask for one subsector's worlds. */
export const secUrl = (sector, letter) => `${TM_SITE}/api/sec?${new URLSearchParams({ sector: String(sector).trim(), subsector: letter, type: 'TabDelimited' })}`;
export const metadataUrl = (sector) => `${TM_SITE}/api/metadata?${new URLSearchParams({ sector: String(sector).trim() })}`;
export const universeUrl = () => `${TM_SITE}/api/universe?requireData=1`;

/** Sector names from /api/universe, sorted, for a pick list. */
export function sectorNames(universe) {
  const list = Array.isArray(universe?.Sectors) ? universe.Sectors : [];
  return [...new Set(list.map((s) => s?.Names?.[0]?.Text).filter((n) => typeof n === 'string' && n.trim()))].sort((a, b) => a.localeCompare(b));
}

/** The subsector's own name from /api/metadata ("Regina"), or ''. */
export function subsectorNameFrom(meta, letter) {
  const subs = Array.isArray(meta?.Subsectors) ? meta.Subsectors : [];
  const s = subs.find((x) => String(x?.Index || '').toUpperCase() === letter);
  return typeof s?.Name === 'string' ? s.Name.trim().slice(0, 60) : '';
}

/** Read a UWP that may have unknown digits ("?"): unknowns read as 0, and `uwp` keeps what the map said. */
function readUwp(text) {
  const raw = String(text || '').trim().toUpperCase();
  const exact = parseUwp(raw);
  if (exact) return { ...exact, uwp: raw };
  const tidy = raw.replace(/\?/g, '0');
  const p = parseUwp(tidy);
  return p ? { ...p, uwp: raw } : null;
}

// Traveller Map's base codes → ours (N naval, S scout, P pirate); depots count as naval, way stations as scout
const BASES = { N: 'N', D: 'N', K: 'N', S: 'S', W: 'S', V: 'S', P: 'P', C: 'P' };

/**
 * Turn Traveller Map's tab-delimited SEC text for one subsector into a subsector.
 * Hexes in the file are sector hexes ("1910"): they become subsector hexes (col 1–8, row 1–10).
 */
export function fromSec(text, { sector = '', letter = 'A', name = '' } = {}) {
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  if (!lines.length) throw new Error('Traveller Map sent back nothing for that subsector');
  const head = lines[0].split('\t').map((h) => h.trim().toLowerCase());
  const col = (n) => head.indexOf(n);
  if (col('hex') < 0 || col('uwp') < 0) throw new Error('That isn’t a subsector list from Traveller Map');
  const get = (cells, n) => (col(n) >= 0 ? String(cells[col(n)] ?? '').trim() : '');
  const worlds = [];
  for (const line of lines.slice(1)) {
    const c = line.split('\t');
    const hex = get(c, 'hex');
    if (!/^\d{4}$/.test(hex)) continue;
    const hx = +hex.slice(0, 2), hy = +hex.slice(2);
    if (hx < 1 || hy < 1) continue;
    const u = readUwp(get(c, 'uwp'));
    if (!u) continue;
    const pbg = get(c, 'pbg');
    const remarks = get(c, 'remarks').slice(0, 200);
    const ours = tradeCodes(u);
    const listed = remarks.split(/\s+/).filter((r) => TRADE_CODES[r]);
    const w = {
      hex: hexId(((hx - 1) % COLS) + 1, ((hy - 1) % ROWS) + 1), col: ((hx - 1) % COLS) + 1, row: ((hy - 1) % ROWS) + 1,
      sectorHex: hex,
      name: (get(c, 'name') || `Hex ${hex}`).slice(0, 40),
      starport: u.starport, size: u.size, atm: u.atm, hydro: u.hydro, pop: u.pop, gov: u.gov, law: u.law, tech: u.tech,
      bases: [...new Set(get(c, 'bases').toUpperCase().split('').map((b) => BASES[b]).filter(Boolean))].sort(),
      gasGiant: /^\d\d[1-9]/.test(pbg),
      zone: /^[AR]$/i.test(get(c, 'zone')) ? get(c, 'zone').toUpperCase() : '',
      codes: listed.length ? listed : ours,
      allegiance: get(c, 'allegiance').slice(0, 8),
      remarks,
    };
    w.uwp = /\?/.test(u.uwp) ? u.uwp : uwpOf(w);
    worlds.push(w);
  }
  worlds.sort((a, b) => a.hex.localeCompare(b.hex));
  const label = name || `${sector} ${letter}`.trim();
  return {
    seed: hashOf(`${sector}/${letter}`), density: 'standard', name: label.slice(0, 60), cols: COLS, rows: ROWS,
    worlds, routes: routesFor(worlds),
    source: { site: 'Traveller Map', url: TM_SITE, sector: String(sector).slice(0, 60), subsector: letter },
  };
}

/** A steady number from a name, so the background stars stay the same for the same subsector. */
export function hashOf(s) {
  let h = 2166136261;
  for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0 || 1;
}
