// Built-in GM content: random tables and NPCs for each ruleset, plus tables that suit any game.
// Tables are cleaned once here; ids are "<system>:<slug>" so the server can find them by id.
import { cleanTable } from '../gmtables.js';
import * as common from './common.js';
import * as dnd5e from './dnd5e.js';
import * as coc7 from './coc7.js';
import * as traveller from './traveller.js';
import * as tftl from './tftl.js';
import * as cpr from './cpr.js';
import * as swade from './swade.js';
import * as generic from './generic.js';
import * as fate from './fate.js';
import * as yze from './yze.js';
import * as d2d20 from './2d20.js';
import * as fitd from './fitd.js';
import * as lasers from './lasers.js';
import * as honeyheist from './honeyheist.js';
import * as risus from './risus.js';
import * as deadlands from './deadlands.js';
import * as achtungSw from './achtung-sw.js';
import * as achtung2d20 from './achtung-2d20.js';
import * as vaesen from './vaesen.js';
import * as dresden from './dresden.js';
import { SETTINGS } from '../settings.js';

const PACKS = {
  any: common, dnd5e, coc7, traveller, tftl, cpr, swade, generic, fate, yze, '2d20': d2d20, fitd, lasers, honeyheist, risus,
  // settings: their own pack first, then their system's
  deadlands, 'achtung-sw': achtungSw, 'achtung-2d20': achtung2d20, vaesen, dresden,
};
/** Every pack: game systems, then settings (whose NPCs are sheets of the setting's system). */
export const GM_SYSTEMS = ['dnd5e', 'coc7', 'traveller', 'tftl', 'cpr', 'swade', 'fate', 'yze', '2d20', 'fitd', 'lasers', 'honeyheist', 'risus', 'generic',
  'deadlands', 'achtung-sw', 'achtung-2d20', 'vaesen', 'dresden'];
/** The sheet system a pack's NPCs use. */
export const sheetSystemOf = (pack) => (SETTINGS[pack] && !SETTINGS[pack].ruleset ? SETTINGS[pack].system : pack);
const PARENT_NAMES = { swade: 'Savage Worlds', yze: 'Year Zero', '2d20': '2d20', fate: 'Fate' };
const parentOf = (pack) => (SETTINGS[pack] && !SETTINGS[pack].ruleset ? SETTINGS[pack].system : null);
export const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const TABLES = Object.entries(PACKS).flatMap(([system, p]) => (p.tables || []).map((t) => cleanTable({ ...t, system }, { id: `${system}:${slug(t.name)}` })));
const byId = new Map(TABLES.map((t) => [t.id, t]));

/** The system a campaign's built-ins come from (plugins and unset rulesets get the generic pack). */
export const packFor = (ruleset) => (GM_SYSTEMS.includes(ruleset) ? ruleset : 'generic');
/** Built-in tables for a system, its own first, then the ones for any game. */
export const builtinTables = (system) => {
  const p = packFor(system), parent = parentOf(p);
  return TABLES.filter((t) => t.system === p).concat(parent ? TABLES.filter((t) => t.system === parent) : [], TABLES.filter((t) => t.system === 'any'));
};
/** The pack a campaign's built-ins come from: its setting's if it has one, else its ruleset's. */
export const campaignPack = (settings) => (settings?.setting && PACKS[settings.setting] ? settings.setting : packFor(settings?.ruleset));
export const builtinTable = (id) => byId.get(id) || null;
export const allBuiltinTables = () => TABLES;

/**
 * Built-in NPCs for a system: { id, name, group, about, system, data } — or, for D&D, { id, srd, group, about, system }
 * where srd is a monsters.json id (the browser loads the stat block and makes the sheet with monsterSheet()).
 */
export function builtinNpcs(system) {
  const p = packFor(system), parent = parentOf(p);
  const of = (sys) => (PACKS[sys].npcs || []).map((n) => (Array.isArray(n)
    ? { id: `${sys}:${n[0]}`, srd: n[0], group: n[1], about: n[2], system: sheetSystemOf(sys) }
    : { id: `${sys}:${slug(n.name)}`, ...n, system: sheetSystemOf(sys) }));
  return [...of(p), ...(parent ? of(parent).map((n) => ({ ...n, group: `${n.group} (${PARENT_NAMES[parent] || parent})` })) : [])];
}
