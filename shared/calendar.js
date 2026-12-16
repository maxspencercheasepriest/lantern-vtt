// The in-game calendar (0.57.0): the date and time in the game's world, and the GM's events on it.
// Pure, shared by the server (cleaning, announcing) and the browser (the Calendar window and the date on the map).
//
// A date is a whole day number plus a minute of the day (0–1439):
// - `gregorian`: the real calendar (Call of Cthulhu's 1920s), day 0 = 1 January 1970, weeks start on Monday,
//   real moon phases.
// - `fantasy`: our own made-up reckoning for D&D (12 months of 30 days, a 7-day week, one 30-day moon).
// - `custom`: the GM's own months, weekdays, era and moon (`def`); day 0 = the first day of year 0.
// Events: {id, day, title, text, secret, color, yearly}. Secret events are the GM's only.

export const KINDS = { gregorian: 'Real calendar (1920s and other eras)', fantasy: 'The Lantern Reckoning (fantasy)', custom: 'Your own calendar' };
export const DAY_MINUTES = 1440;
export const MAX_EVENTS = 500;

export const GREGORIAN = {
  months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  weekdays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
};

// Our own names (nothing from a published setting).
export const FANTASY = {
  months: [
    { name: 'Deepfrost', days: 30 }, { name: 'Thawing', days: 30 }, { name: 'Seedtide', days: 30 },
    { name: 'Rainmoot', days: 30 }, { name: 'Bloomtide', days: 30 }, { name: 'Highsun', days: 30 },
    { name: 'Goldfield', days: 30 }, { name: 'Reaping', days: 30 }, { name: 'Leaffall', days: 30 },
    { name: 'Mistmonth', days: 30 }, { name: 'Embertide', days: 30 }, { name: 'Longnight', days: 30 },
  ],
  weekdays: ['Firstday', 'Tradeday', 'Hearthday', 'Midweek', 'Marketday', 'Starday', 'Restday'],
  era: 'AL',
  moon: 30,
};

const MOON_NAMES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
const MOON_ICONS = ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'];
const SYNODIC = 29.530588853;
const NEW_MOON_2000 = 10962.76; // 6 January 2000, 18:14 UTC, as a day number from 1970

const mod = (a, b) => ((a % b) + b) % b;
const int = (v, d, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const COLOR = /^#[0-9a-f]{6}$/i;
const MAX_DAY = 4e6; // about ±10,000 years either way

// ---------- dates ----------

/** Day number of a real date (month 0–11). Years before 100 work too. */
export function gregorianDay(year, month, date) {
  const d = new Date(0);
  d.setUTCFullYear(year, month, date);
  return Math.round(d.getTime() / 864e5);
}

/** A custom/fantasy calendar's months, weekdays, era and moon, cleaned (bad input → the fantasy one). */
export function cleanDef(def) {
  const d = def && typeof def === 'object' ? def : {};
  let months = (Array.isArray(d.months) ? d.months : []).slice(0, 24)
    .map((m) => ({ name: text(m?.name, 30), days: int(m?.days, 30, 1, 400) })).filter((m) => m.name);
  if (!months.length) months = FANTASY.months.map((m) => ({ ...m }));
  let weekdays = (Array.isArray(d.weekdays) ? d.weekdays : []).slice(0, 14).map((w) => text(w, 20)).filter(Boolean);
  if (!weekdays.length) weekdays = [...FANTASY.weekdays];
  return { months, weekdays, era: text(d.era, 12), moon: int(d.moon, 0, 0, 400) };
}

/** The months/weekdays a calendar uses ('gregorian' gives plain names; month lengths come from monthDays). */
export function defOf(cal) {
  if (cal.kind === 'gregorian') return { months: GREGORIAN.months.map((name) => ({ name })), weekdays: GREGORIAN.weekdays, era: '', moon: SYNODIC };
  if (cal.kind === 'custom') return cal.def || FANTASY; // cleaned by cleanCalendar
  return FANTASY;
}

const yearLength = (def) => def.months.reduce((s, m) => s + m.days, 0);

/** How many days a month has (month 0-based). */
export function monthDays(cal, year, month) {
  if (cal.kind === 'gregorian') return gregorianDay(year, month + 1, 1) - gregorianDay(year, month, 1);
  return defOf(cal).months[month]?.days || 0;
}

/** {year, month (0-based), date (1-based), weekday (0 = the week's first day), monthName, weekdayName} */
export function dateOf(cal, day) {
  const def = defOf(cal);
  if (cal.kind === 'gregorian') {
    const d = new Date(day * 864e5);
    const weekday = mod(d.getUTCDay() - 1, 7);
    return { year: d.getUTCFullYear(), month: d.getUTCMonth(), date: d.getUTCDate(), weekday, monthName: def.months[d.getUTCMonth()].name, weekdayName: def.weekdays[weekday] };
  }
  const len = yearLength(def);
  const year = Math.floor(day / len);
  let left = day - year * len, month = 0;
  while (left >= def.months[month].days) { left -= def.months[month].days; month++; }
  const weekday = mod(day, def.weekdays.length);
  return { year, month, date: left + 1, weekday, monthName: def.months[month].name, weekdayName: def.weekdays[weekday] };
}

/** Day number of a date; the month and date are kept inside the calendar. */
export function dayFrom(cal, { year, month, date }) {
  const def = defOf(cal);
  const y = int(year, 0, -9999, 9999);
  const m = int(month, 0, 0, def.months.length - 1);
  const d = int(date, 1, 1, monthDays(cal, y, m) || 1);
  if (cal.kind === 'gregorian') return gregorianDay(y, m, d);
  let day = y * yearLength(def);
  for (let i = 0; i < m; i++) day += def.months[i].days;
  return day + d - 1;
}

export const yearText = (cal, year) => {
  const era = defOf(cal).era;
  return cal.kind === 'gregorian' && year < 1 ? `${1 - year} BC` : `${year}${era ? ` ${era}` : ''}`;
};

/** "Thursday 15 January 1925" (long) or "Thu 15 Jan 1925". */
export function formatDate(cal, day, { short = false } = {}) {
  const d = dateOf(cal, day);
  const cut = (s) => (short && s.length > 5 ? s.slice(0, 3) : s);
  return `${cut(d.weekdayName)} ${d.date} ${cut(d.monthName)}${cal.kind === 'gregorian' ? '' : ','} ${yearText(cal, d.year)}`;
}

/** "9:05 am" */
export function formatTime(minute) {
  const m = mod(Math.round(minute), DAY_MINUTES), h = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0');
  if (m === 0) return 'midnight';
  if (m === 720) return 'noon';
  return `${h % 12 || 12}:${mm} ${h < 12 ? 'am' : 'pm'}`;
}

/** Morning, afternoon… for the date on the map. */
export function partOfDay(minute) {
  const h = Math.floor(mod(minute, DAY_MINUTES) / 60);
  return h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';
}

/** The moon on a day: {phase 0–1 (0 = new), index 0–7, name, icon}, or null when the calendar has none. */
export function moonOf(cal, day) {
  const def = defOf(cal);
  if (!def.moon) return null;
  const phase = cal.kind === 'gregorian' ? mod((day + 0.5 - NEW_MOON_2000) / SYNODIC, 1) : mod((day + 0.5) / def.moon, 1);
  const index = Math.floor(phase * 8 + 0.5) % 8;
  return { phase, index, name: MOON_NAMES[index], icon: MOON_ICONS[index] };
}

/** 'full' or 'new' on the day the moon turns full or new (between its start and the next day's), else null. */
export function moonMark(cal, day) {
  const def = defOf(cal);
  if (!def.moon) return null;
  const at = (t) => (cal.kind === 'gregorian' ? mod((t - NEW_MOON_2000) / SYNODIC, 1) : mod(t / def.moon, 1));
  const a = at(day), b = at(day + 1);
  if (b < a) return 'new';
  return a <= 0.5 && b > 0.5 ? 'full' : null;
}

/** "3 days and 2 hours" */
export function spanText(minutes) {
  const parts = [];
  let left = Math.round(Math.abs(minutes));
  const unit = (n, one) => n && parts.push(`${n} ${one}${n === 1 ? '' : 's'}`);
  const weeks = left >= 14 * DAY_MINUTES && left % (7 * DAY_MINUTES) === 0 ? left / (7 * DAY_MINUTES) : 0;
  if (weeks) { unit(weeks, 'week'); left = 0; }
  unit(Math.floor(left / DAY_MINUTES), 'day'); left %= DAY_MINUTES;
  unit(Math.floor(left / 60), 'hour'); unit(left % 60, 'minute');
  if (!parts.length) return 'no time';
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
}

// ---------- the calendar a game keeps ----------

/** What a game starts with: 1920s for Call of Cthulhu, the fantasy reckoning for D&D, today's date elsewhere. */
export function defaultCalendar(ruleset, now = Date.now()) {
  if (ruleset === 'coc7') return { kind: 'gregorian', day: gregorianDay(1925, 0, 15), minute: 9 * 60, show: true, showTime: true, events: [] };
  if (ruleset === 'dnd5e') return { kind: 'fantasy', day: dayFrom({ kind: 'fantasy' }, { year: 1200, month: 0, date: 1 }), minute: 8 * 60, show: true, showTime: true, events: [] };
  return { kind: 'gregorian', day: Math.floor(now / 864e5), minute: 9 * 60, show: false, showTime: true, events: [] };
}

/** One event, cleaned; throws with what to fix. */
export function cleanEvent(e, old = {}, makeId = () => Math.random().toString(36).slice(2, 10)) {
  const title = text(e.title ?? old.title, 80);
  if (!title) throw new Error('Give the event a name');
  const color = COLOR.test(e.color) ? e.color.toLowerCase() : e.color === null ? null : old.color || null;
  return {
    id: old.id || (typeof e.id === 'string' && /^[\w-]{1,40}$/.test(e.id) ? e.id : makeId()),
    day: int(e.day ?? old.day, 0, -MAX_DAY, MAX_DAY),
    title,
    text: String(e.text ?? old.text ?? '').slice(0, 2000),
    secret: 'secret' in e ? !!e.secret : !!old.secret,
    yearly: 'yearly' in e ? !!e.yearly : !!old.yearly,
    color,
  };
}

/** A game's calendar, cleaned. */
export function cleanCalendar(c, ruleset) {
  const base = defaultCalendar(ruleset);
  if (!c || typeof c !== 'object') return base;
  const kind = KINDS[c.kind] ? c.kind : base.kind;
  const out = {
    kind,
    day: int(c.day, base.day, -MAX_DAY, MAX_DAY),
    minute: int(c.minute, base.minute, 0, DAY_MINUTES - 1),
    show: 'show' in c ? !!c.show : base.show,
    showTime: 'showTime' in c ? !!c.showTime : true,
    events: [],
  };
  if (kind === 'custom') out.def = cleanDef(c.def);
  const seen = new Set();
  for (const e of (Array.isArray(c.events) ? c.events : []).slice(0, MAX_EVENTS)) {
    try { const ev = cleanEvent(e); if (!seen.has(ev.id)) { seen.add(ev.id); out.events.push(ev); } } catch { /* a broken event is dropped */ }
  }
  return out;
}

/** What one person is sent: players don't get secret events. */
export const calendarFor = (cal, isGM) => (isGM ? cal : { ...cal, events: cal.events.filter((e) => !e.secret) });

/** Does an event fall on this day (yearly ones every year from their first)? */
export function eventOn(cal, e, day, d = dateOf(cal, day)) {
  if (e.day === day) return true;
  if (!e.yearly || day < e.day) return false;
  const first = dateOf(cal, e.day);
  if (first.month !== d.month) return false;
  // 29 February: kept on the 28th in other years
  const last = monthDays(cal, d.year, d.month);
  return first.date === d.date || (first.date > last && d.date === last);
}

export const eventsOn = (cal, day) => { const d = dateOf(cal, day); return cal.events.filter((e) => eventOn(cal, e, day, d)); };

/** Events in (from, to]: [{day, event}] in date order (repeats only looked for over up to 4 years). */
export function eventsBetween(cal, from, to) {
  const out = [];
  if (to <= from) return out;
  if (to - from <= 1500) {
    for (let day = from + 1; day <= to; day++) for (const e of eventsOn(cal, day)) out.push({ day, event: e });
    return out;
  }
  for (const e of cal.events) if (e.day > from && e.day <= to) out.push({ day: e.day, event: e });
  return out.sort((a, b) => a.day - b.day);
}

/** The next `n` events from `day` (inclusive), looking a year and a bit ahead. */
export function upcoming(cal, day, n = 6) {
  const out = [];
  for (let d = day; d < day + 400 && out.length < n; d++) for (const e of eventsOn(cal, d)) if (out.length < n) out.push({ day: d, event: e });
  return out;
}

/** Moves the date on (or back): returns {day, minute}. */
export function advance(cal, { days = 0, minutes = 0 } = {}) {
  const total = cal.day * DAY_MINUTES + cal.minute + Math.round(Number(days) || 0) * DAY_MINUTES + Math.round(Number(minutes) || 0);
  const day = Math.floor(total / DAY_MINUTES);
  return { day: Math.max(-MAX_DAY, Math.min(MAX_DAY, day)), minute: mod(total, DAY_MINUTES) };
}

/** Rows of weeks for a month grid: each cell {day, date} or null (padding before the 1st and after the last). */
export function monthGrid(cal, year, month) {
  const first = dayFrom(cal, { year, month, date: 1 });
  const n = monthDays(cal, year, month);
  const week = defOf(cal).weekdays.length;
  const cells = Array(dateOf(cal, first).weekday).fill(null);
  for (let i = 0; i < n; i++) cells.push({ day: first + i, date: i + 1 });
  while (cells.length % week) cells.push(null);
  const rows = [];
  for (let i = 0; i < cells.length; i += week) rows.push(cells.slice(i, i + week));
  return rows;
}

/** The GM's month list as text ("Name 30" per line), and back. */
export const monthsToText = (def) => def.months.map((m) => `${m.name} ${m.days}`).join('\n');
export function parseMonths(src) {
  const months = [];
  for (const line of String(src || '').split(/\r?\n/)) {
    const m = line.trim().match(/^(.*?)[\s,:]+(\d{1,3})$/);
    if (m && m[1].trim()) months.push({ name: m[1].trim().slice(0, 30), days: Math.max(1, Math.min(400, +m[2])) });
    else if (line.trim()) throw new Error(`“${line.trim().slice(0, 30)}”: write a month as its name then its days, e.g. “Frostfall 30”`);
  }
  if (!months.length) throw new Error('List at least one month');
  if (months.length > 24) throw new Error('At most 24 months');
  return months;
}
