// NPCs → character sheets. Pure, shared by the browser and the tests.
//
// A library NPC: { id, name, system, group, about, image, data }
//   data   part of a sheet for its system, laid over that system's defaults by mergeSheet():
//          plain objects merge key by key; arrays replace; and a skills/attributes *list* in the defaults
//          (rows with a name) can be given as a map { 'Skill name': value } to change or add rows by name,
//          where value is a number/string (the row's value, level or die) or an object merged into the row.
//
// D&D 5e NPCs come straight from the SRD monster list (public/rules/dnd5e/monsters.json) via monsterSheet().

export const NPC_LIMITS = { name: 60, group: 300, about: 4000, npcs: 500 };

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const VALUE_KEYS = ['value', 'level', 'die'];

function mergeRows(rows, map) {
  const out = rows.map((r) => ({ ...r }));
  const proto = out[0] || { name: '' };
  const key = VALUE_KEYS.find((k) => k in proto) || 'value';
  for (const [name, v] of Object.entries(map)) {
    let row = out.find((r) => String(r.name).toLowerCase() === name.toLowerCase());
    if (!row) {
      row = { ...Object.fromEntries(Object.entries(proto).map(([k, x]) => [k, typeof x === 'number' ? 0 : typeof x === 'boolean' ? false : ''])), name };
      if ('char' in proto) row.char = proto.char;
      if ('stat' in proto) row.stat = proto.stat;
      if ('attr' in proto) row.attr = proto.attr;
      out.push(row);
    }
    if (isObj(v)) Object.assign(row, v);
    else row[key] = v;
  }
  return out;
}

/** Lay an NPC's stats over a system's default sheet. */
export function mergeSheet(defaults, data) {
  const out = structuredClone(defaults);
  for (const [k, v] of Object.entries(data || {})) {
    const base = out[k];
    if (Array.isArray(base) && isObj(v) && (base.length === 0 || 'name' in (base[0] || {}))) out[k] = mergeRows(base, v);
    else if (isObj(base) && isObj(v)) out[k] = mergeSheet(base, v);
    else out[k] = structuredClone(v);
  }
  return out;
}

const abMod = (v) => Math.floor(((Number(v) || 10) - 10) / 2);
const ABIL = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];
const DND_SKILLS = ['Acrobatics', 'Animal Handling', 'Arcana', 'Athletics', 'Deception', 'History', 'Insight', 'Intimidation', 'Investigation', 'Medicine', 'Nature', 'Perception', 'Performance', 'Persuasion', 'Religion', 'Sleight of Hand', 'Stealth', 'Survival'];
const SKILL_ABIL = { Acrobatics: 'DEX', 'Animal Handling': 'WIS', Arcana: 'INT', Athletics: 'STR', Deception: 'CHA', History: 'INT', Insight: 'WIS', Intimidation: 'CHA', Investigation: 'INT', Medicine: 'WIS', Nature: 'INT', Perception: 'WIS', Performance: 'CHA', Persuasion: 'CHA', Religion: 'INT', 'Sleight of Hand': 'DEX', Stealth: 'DEX', Survival: 'WIS' };

const block = (title, list) => (list?.length ? `${title}\n${list.map((x) => `• ${x.name}. ${x.desc}`).join('\n')}` : '');

/** An SRD monster (monsters.json entry) as D&D 5e sheet data, so it rolls from the sheet like a character. */
export function monsterSheet(m) {
  const level = Math.min(20, Math.max(1, ((+m.pb || 2) - 2) * 4 + 1));
  const pb = 2 + Math.floor((level - 1) / 4); // the sheet tops out at +6: anything above goes into the bonuses
  const abilities = Object.fromEntries(ABIL.map((a, i) => [a, +m.abilities?.[i] || 10]));
  const mod = (a) => abMod(abilities[a]);
  const saves = Object.fromEntries(ABIL.map((a) => [a, (m.saves || []).some((x) => x.startsWith(`${a} `))]));
  const skills = Object.fromEntries(DND_SKILLS.map((n) => [n, 0]));
  for (const x of m.skills || []) {
    const mm = /^(.+?)\s*([+-]\d+)$/.exec(x);
    if (!mm || !(mm[1] in skills)) continue;
    const extra = +mm[2] - mod(SKILL_ABIL[mm[1]]);
    skills[mm[1]] = extra >= pb * 2 ? 2 : extra > 0 ? 1 : 0;
  }
  const attacks = (m.actions || []).filter((a) => Number.isFinite(a.bonus) && a.dmg?.length).map((a) => {
    // pick the ability that explains the to-hit bonus, so the sheet's roll matches the stat block
    const ability = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'].find((x) => mod(x) + pb === a.bonus) || (mod('DEX') > mod('STR') ? 'DEX' : 'STR');
    return {
      name: a.name, ability, prof: true, bonus: a.bonus - mod(ability) - pb,
      damage: a.dmg.map((d) => d.dice.replace(/\s+/g, '')).join('+'), addMod: false,
      type: a.dmg.map((d) => String(d.type || '').toLowerCase()).filter(Boolean).join(' + '),
    };
  });
  const speed = parseInt(m.speed, 10) || 30;
  const features = [
    `${m.size} ${m.type}, ${m.alignment}. CR ${m.cr} (${m.xp} XP).`,
    `Speed ${m.speed}. ${m.senses ? `Senses ${m.senses}.` : ''} ${m.languages ? `Languages ${m.languages}.` : ''}`.trim(),
    ...['vuln', 'resist', 'immune', 'condImmune'].filter((k) => m[k]?.length).map((k) => `${{ vuln: 'Vulnerable', resist: 'Resists', immune: 'Immune', condImmune: 'Condition immunities' }[k]}: ${m[k].join(', ')}.`),
    block('Traits', m.traits), block('Actions', m.actions), block('Reactions', m.reactions), block('Legendary actions', m.legendary),
  ].filter(Boolean).join('\n\n');
  return {
    name: m.name, classLevel: `CR ${m.cr}`, level, race: `${m.size} ${m.type}`, alignment: m.alignment || '',
    abilities, saves, skills, ac: +m.acValue || parseInt(m.ac, 10) || 10, speed, hp: +m.hp || 1, hpMax: +m.hp || 1,
    hitDice: m.hd || '1d8', initBonus: (+m.initMod || mod('DEX')) - mod('DEX'),
    attacks, features, notes: `SRD 5.1 (CC-BY-4.0). AC ${m.ac}.`,
  };
}

/** Roll hit points from hit dice ('2d8+2') with roll(sides); null if it isn't plain dice. */
export function rollHitDice(hd, roll) {
  const m = /^(\d+)d(\d+)([+-]\d+)?$/.exec(String(hd || '').replace(/\s+/g, ''));
  if (!m) return null;
  let t = +(m[3] || 0);
  for (let i = 0; i < +m[1]; i++) t += roll(+m[2]);
  return Math.max(1, t);
}

// Fill in anything a sheet is missing from its system's blank sheet, so a sheet
// that arrived with only part of its data (a Roll20 import, an old save) still
// draws instead of coming up as an empty window.
const plainObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
export function fillMissing(blank, data) {
  const out = plainObj(data) ? { ...data } : {};
  for (const [k, v] of Object.entries(blank || {})) {
    if (out[k] === undefined) out[k] = structuredClone(v);
    else if (plainObj(v) && plainObj(out[k])) out[k] = fillMissing(v, out[k]);
  }
  return out;
}

