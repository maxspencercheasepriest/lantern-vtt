// The logic editor's character nodes: reading and changing a character sheet by the names a GM would use
// ("HP", "Sanity", "Spot Hidden", "DEX"), whatever game it is. Sheets are free-form per system, so this looks in
// the places sheets keep things: top-level fields, characteristic blocks, skill lists, gear boxes. Pure.

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
// what a GM might type → the field most sheets use
const ALIASES = {
  hitpoints: 'hp', health: 'hp', hits: 'hp', hpcur: 'hp', currenthp: 'hp',
  maxhp: 'hpmax', maxhitpoints: 'hpmax', hitpointsmax: 'hpmax',
  sanity: 'san', sanitypoints: 'san', magicpoints: 'mp', magic: 'mp',
  eurodollars: 'eddies', money: 'credits', cash: 'credits',
  armorclass: 'ac', armourclass: 'ac', strain: 'stress',
};
const BLOCKS = ['chars', 'abilities', 'attrs', 'stats', 'attributes', 'characteristics', 'approaches', 'actions'];
const LISTS = ['skills', 'fields', 'rolls'];
const VALUE_KEYS = ['value', 'level', 'die', 'rank', 'cur'];
export const GEAR_KEYS = ['gear', 'equipment', 'inventory', 'items', 'possessions', 'kit', 'cargo', 'manifest', 'cyberware'];

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const numOr = (v) => (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : v);
const scalar = (v) => ['number', 'string', 'boolean'].includes(typeof v);

/** Where a named value lives on a sheet: { path: [...keys], value } or null. */
export function findField(data, name) {
  if (!isPlain(data)) return null;
  let want = norm(name);
  if (!want) return null;
  want = ALIASES[want] || want;
  const keyMatch = (obj) => Object.keys(obj).find((k) => norm(k) === want);
  const leaf = (path, v) => {
    if (scalar(v)) return { path, value: numOr(v) };
    if (isPlain(v) && 'cur' in v && scalar(v.cur)) return { path: [...path, 'cur'], value: numOr(v.cur) };
    if (isPlain(v) && 'value' in v && scalar(v.value)) return { path: [...path, 'value'], value: numOr(v.value) };
    return null;
  };
  // 1. a field of its own (hp, san, luck, credits)
  const top = keyMatch(data);
  if (top) { const r = leaf([top], data[top]); if (r) return r; }
  // 2. a characteristic block (STR, DEX, Body, Wits…)
  for (const b of BLOCKS) {
    if (!isPlain(data[b])) continue;
    const k = keyMatch(data[b]);
    if (k) { const r = leaf([b, k], data[b][k]); if (r) return r; }
  }
  // 3. a list of named rows (skills, generic fields)
  for (const l of LISTS) {
    const list = data[l];
    if (Array.isArray(list)) {
      const i = list.findIndex((row) => isPlain(row) && norm(row.name ?? row.label) === want);
      if (i >= 0) {
        const vk = VALUE_KEYS.find((k) => k in list[i] && scalar(list[i][k]));
        if (vk) return { path: [l, i, vk], value: numOr(list[i][vk]) };
      }
    } else if (isPlain(list)) { // D&D and Tales from the Loop keep skills as a map
      const k = keyMatch(list);
      if (k) { const r = leaf([l, k], list[k]); if (r) return r; }
    }
  }
  return null;
}

/** A copy of the sheet's data with one value set (numbers stay numbers). Throws if the name isn't on the sheet. */
export function setField(data, name, op, value) {
  const at = findField(data, name);
  if (!at) throw new Error(`“${String(name).slice(0, 40)}” isn’t on that sheet`);
  const out = structuredClone(data);
  let box = out;
  for (const k of at.path.slice(0, -1)) box = box[k];
  const key = at.path.at(-1);
  const old = box[key];
  const n = Number(value);
  let next;
  if (op === 'add') {
    if (!Number.isFinite(n)) throw new Error('Add needs a number');
    next = (Number(old) || 0) + n;
  } else if (typeof old === 'number' || (typeof old === 'string' && /^-?\d+(\.\d+)?$/.test(old.trim()))) {
    if (!Number.isFinite(n)) throw new Error(`“${name}” takes a number`);
    next = n;
  } else if (typeof old === 'boolean') next = /^(yes|true|1|on)$/i.test(String(value).trim());
  else next = String(value ?? '').slice(0, 200);
  if (typeof old === 'string' && typeof next === 'number') next = String(next);
  box[key] = next;
  return { data: out, before: at.value, after: numOr(next), path: at.path };
}

// gear: free text (one thing a line, or commas) or a list of { name } rows
const partsOf = (s) => String(s || '').split(/\n|,|;/).map((x) => x.trim()).filter(Boolean);
const mentions = (line, item) => {
  const a = norm(line), b = norm(item);
  return !!b && (a === b || a.includes(b));
};
/** Does the character carry this? Matches words in the sheet's gear boxes. */
export function hasItem(data, item) {
  if (!isPlain(data) || !norm(item)) return false;
  for (const k of Object.keys(data)) {
    if (!GEAR_KEYS.includes(k.toLowerCase())) continue;
    const v = data[k];
    if (typeof v === 'string' && partsOf(v).some((p) => mentions(p, item))) return true;
    if (Array.isArray(v) && v.some((row) => mentions(isPlain(row) ? row.name : row, item))) return true;
  }
  // weapons count as things carried too
  if (Array.isArray(data.weapons) && data.weapons.some((w) => isPlain(w) && mentions(w.name, item))) return true;
  return false;
}
/** A copy with the thing added to the first gear box the sheet has (a new Gear box if none). */
export function giveItem(data, item) {
  const out = structuredClone(isPlain(data) ? data : {});
  const what = String(item || '').trim().slice(0, 120);
  if (!what) throw new Error('Name the thing to give');
  const k = GEAR_KEYS.find((g) => g in out);
  if (!k) out.gear = what;
  else if (Array.isArray(out[k])) out[k].push(out[k].some((r) => isPlain(r) && 'bonus' in r) ? { name: what, bonus: 1 } : isPlain(out[k][0]) || !out[k].length ? { name: what } : what);
  else out[k] = String(out[k] || '').trim() ? `${String(out[k]).replace(/\s+$/, '')}\n${what}` : what;
  return out;
}
/** A copy with the first matching thing taken out. Returns null if they didn't have it. */
export function takeItem(data, item) {
  const out = structuredClone(isPlain(data) ? data : {});
  for (const k of Object.keys(out)) {
    if (!GEAR_KEYS.includes(k.toLowerCase())) continue;
    const v = out[k];
    if (Array.isArray(v)) {
      const i = v.findIndex((row) => mentions(isPlain(row) ? row.name : row, item));
      if (i >= 0) { v.splice(i, 1); return out; }
    } else if (typeof v === 'string') {
      const lines = v.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const bits = lines[i].split(/,|;/);
        const j = bits.findIndex((b) => mentions(b, item));
        if (j < 0) continue;
        bits.splice(j, 1);
        const rest = bits.map((b) => b.trim()).filter(Boolean).join(', ');
        if (rest) lines[i] = rest; else lines.splice(i, 1);
        out[k] = lines.join('\n');
        return out;
      }
    }
  }
  return null;
}

/**
 * How healthy a character is, for "goes down": { cur, max, down } or null when Lantern can't tell for that game
 * (the GM can still mark a character down or dead by hand).
 */
export function healthOf(system, data) {
  if (!isPlain(data)) return null;
  const n = (v) => Number(v) || 0;
  switch (system) {
    case 'swade': { const w = n(data.wounds); return { cur: 3 - w, max: 3, down: w > 3 || !!data.incapacitated }; }
    case 'traveller': {
      const ch = data.chars || {};
      const phys = ['STR', 'DEX', 'END'].map((c) => ch[c] || {});
      return { cur: phys.reduce((s, c) => s + n(c.cur), 0), max: phys.reduce((s, c) => s + n(c.max), 0), down: phys.filter((c) => n(c.cur) <= 0).length >= 2 };
    }
    case 'travship': return { cur: n(data.hull), max: n(data.hullMax), down: n(data.hull) <= 0 };
    case 'tftl': return { cur: 0, max: 0, down: !!data.conditions?.Broken };
    default:
      if ('hp' in data && Number.isFinite(Number(data.hp))) return { cur: n(data.hp), max: n(data.hpMax) || n(data.hp), down: n(data.hp) <= 0 };
      return null;
  }
}
