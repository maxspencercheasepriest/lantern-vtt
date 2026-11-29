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

const PACKS = { any: common, dnd5e, coc7, traveller, tftl, cpr, swade, generic };
export const GM_SYSTEMS = ['dnd5e', 'coc7', 'traveller', 'tftl', 'cpr', 'swade', 'generic'];
export const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const TABLES = Object.entries(PACKS).flatMap(([system, p]) => (p.tables || []).map((t) => cleanTable({ ...t, system }, { id: `${system}:${slug(t.name)}` })));
const byId = new Map(TABLES.map((t) => [t.id, t]));

/** The system a campaign's built-ins come from (plugins and unset rulesets get the generic pack). */
export const packFor = (ruleset) => (GM_SYSTEMS.includes(ruleset) ? ruleset : 'generic');
/** Built-in tables for a system, its own first, then the ones for any game. */
export const builtinTables = (system) => TABLES.filter((t) => t.system === packFor(system)).concat(TABLES.filter((t) => t.system === 'any'));
export const builtinTable = (id) => byId.get(id) || null;
export const allBuiltinTables = () => TABLES;

/**
 * Built-in NPCs for a system: { id, name, group, about, system, data } — or, for D&D, { id, srd, group, about, system }
 * where srd is a monsters.json id (the browser loads the stat block and makes the sheet with monsterSheet()).
 */
export function builtinNpcs(system) {
  const sys = packFor(system);
  return (PACKS[sys].npcs || []).map((n) => (Array.isArray(n)
    ? { id: `${sys}:${n[0]}`, srd: n[0], group: n[1], about: n[2], system: sys }
    : { id: `${sys}:${slug(n.name)}`, system: sys, ...n }));
}
