import { cleanPath } from './folders.js';
// Random tables for the GM: the format, a plain-text editor format, and rolling (shared by server, browser and tests).
//
// A table: { id, name, group, system, die, rows: [{ min, max, text }] }
//   die    a dice expression ('d20', '2d6', 'd100'); blank = one row each, rolled on d<rows>
//   text   may contain inline dice, {2d6} or {1d4+1}, which roll a number,
//          and other tables, {@Table name}, which roll on that table and put its result in.
//
// Written as text (the editor), one row per line:
//   1-3  A pack of wolves          ranges, or a single number, then the result
//   4    {1d4} bandits
//   A plain line with no number    every line gets one slot, in order
import { rollExpression, parse } from './dice.js';

export const TABLE_LIMITS = { rows: 200, text: 500, name: 60, group: 300, tables: 300, depth: 4 };

const s = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, n);
const RANGE = /^\s*(\d{1,4})(?:\s*[-–]\s*(\d{1,4}))?\s*(?:[.:|)\t]\s*|\s+)(.+)$/;

/** Text (one row per line) → rows. Lines with a number or range keep it; otherwise each line is the next slot. */
export function parseRows(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, TABLE_LIMITS.rows);
  const ranged = lines.filter((l) => RANGE.test(l)).length;
  const useRanges = ranged && ranged >= lines.length / 2; // a list that merely starts with a number isn't a range table
  let next = 1;
  return lines.map((l) => {
    const m = useRanges && RANGE.exec(l);
    if (m) {
      const a = +m[1]; const b = m[2] ? +m[2] : a;
      next = Math.max(a, b) + 1;
      return { min: Math.min(a, b), max: Math.max(a, b), text: s(m[3], TABLE_LIMITS.text) };
    }
    const row = { min: next, max: next, text: s(l, TABLE_LIMITS.text) };
    next++;
    return row;
  });
}

/** Rows → editor text. */
export const rowsToText = (rows) => rows.map((r) => `${r.min === r.max ? r.min : `${r.min}-${r.max}`}  ${r.text}`).join('\n');

/** The dice a table is rolled with. */
export function tableDie(t) {
  if (t.die) return t.die;
  const top = Math.max(1, ...t.rows.map((r) => r.max));
  return `d${top}`;
}

/** Rows as given by built-in content: ['text', …] or [[min, max?, 'text'], …] or {min,max,text}. */
function normRows(rows) {
  let next = 1;
  return (Array.isArray(rows) ? rows : []).slice(0, TABLE_LIMITS.rows).map((r) => {
    let min; let max; let text;
    if (typeof r === 'string') { min = max = next; text = r; }
    else if (Array.isArray(r)) { min = +r[0]; max = r.length > 2 ? +r[1] : min; text = r[r.length - 1]; }
    else { min = +r.min; max = +r.max || min; text = r.text; }
    if (!Number.isFinite(min) || !Number.isFinite(max)) throw new Error('Each row needs a number');
    next = Math.max(min, max) + 1;
    return { min: Math.min(min, max), max: Math.max(min, max), text: s(text, TABLE_LIMITS.text) };
  }).filter((r) => r.text);
}

/** Check and tidy a table (from the GM or from built-in content). Throws with what to fix. */
export function cleanTable(t, { id } = {}) {
  if (!t || typeof t !== 'object') throw new Error('Not a table');
  const name = s(t.name, TABLE_LIMITS.name);
  if (!name) throw new Error('Give the table a name');
  const rows = normRows(t.rows);
  if (!rows.length) throw new Error('Add at least one row');
  let die = s(t.die, 30).toLowerCase().replace(/\s+/g, '');
  if (die) {
    try { parse(die); } catch { throw new Error(`"${t.die}" isn't a dice roll. Try d20 or 2d6, or leave it blank.`); }
  }
  return { id: s(id ?? t.id, 80), name, group: cleanPath(s(t.group, TABLE_LIMITS.group * 2)).slice(0, TABLE_LIMITS.group), system: s(t.system, 20) || 'any', die, rows };
}

/** The row for a rolled number: exact match, else the nearest row below (then above), so gaps never fail. */
export function rowFor(t, n) {
  const exact = t.rows.find((r) => n >= r.min && n <= r.max);
  if (exact) return exact;
  const below = t.rows.filter((r) => r.max < n).sort((a, b) => b.max - a.max)[0];
  return below || [...t.rows].sort((a, b) => a.min - b.min)[0];
}

const INLINE = /\{([^{}]{1,80})\}/g;

/**
 * Roll on a table. roll(sides) → integer (crypto on the server); find(name) → a table or null.
 * Returns { name, die, total, text, steps: [{ name, die, total, text }] } (steps = the nested tables rolled).
 */
export async function rollTable(t, { roll, find = () => null }, depth = 0, steps = []) {
  const die = tableDie(t);
  const r = die === 'd1' ? { total: 1 } : await rollExpression(die, roll); // a one-line table (a name builder) isn't rolled
  const row = rowFor(t, r.total);
  const text = await expand(row.text, { roll, find }, depth, steps);
  if (depth) steps.push({ name: t.name, die, total: r.total, text });
  return { name: t.name, die, total: r.total, text, steps };
}

async function expand(text, ctx, depth, steps) {
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    parts.push(text.slice(last, m.index));
    last = m.index + m[0].length;
    const inner = m[1].trim();
    if (inner.startsWith('@')) {
      const sub = ctx.find(inner.slice(1).trim());
      if (!sub) { parts.push(`[no table "${inner.slice(1).trim()}"]`); continue; }
      if (depth >= TABLE_LIMITS.depth) { parts.push(`[${sub.name}]`); continue; }
      parts.push((await rollTable(sub, ctx, depth + 1, steps)).text);
      continue;
    }
    try { parts.push(String((await rollExpression(inner, ctx.roll)).total)); }
    catch { parts.push(m[0]); } // not dice: leave it as written
  }
  parts.push(text.slice(last));
  return parts.join('');
}

/** Names of the tables a table's rows point at ({@Name}), for checking content. */
export function tableRefs(t) {
  const out = new Set();
  for (const r of t.rows) for (const m of r.text.matchAll(INLINE)) if (m[1].trim().startsWith('@')) out.add(m[1].trim().slice(1).trim());
  return [...out];
}

/** Look a table up by name, case-insensitive, in the order given (the GM's own first, then built-ins). */
export function finder(...lists) {
  return (name) => {
    const k = String(name || '').toLowerCase();
    for (const l of lists) { const t = l.find((x) => x.name.toLowerCase() === k); if (t) return t; }
    return null;
  };
}
