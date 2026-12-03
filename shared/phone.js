// The phone companion's pure helpers (public/phone.html + public/js/phone.js), shared with the server and the tests.
// No DOM here: what a player's characters are, how each one is doing (HP, conditions, initiative, whose turn),
// and the web app manifest that lets a phone install one game as an app.

/** The web app manifest for one game (room '' = the plain companion, which asks which game). */
export function phoneManifest(room = '', title = '') {
  const q = room ? `?room=${encodeURIComponent(room)}` : '';
  const name = room ? `${title || room} · Lantern` : 'Lantern companion';
  return {
    name,
    short_name: room ? String(title || room).slice(0, 12) : 'Lantern',
    description: 'Your character sheet, dice, chat and handouts for a Lantern game, on your phone.',
    id: `/phone${q}`,
    start_url: `/phone${q}`,
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#121214',
    theme_color: '#121214',
    icons: [
      { src: '/icons/lantern-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/lantern-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/lantern-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

/** The sheets this player plays: their own first (the GM sees every sheet they own, i.e. GM-only ones). */
export function myCharacters(sheets = [], me = '', isGM = false) {
  const mine = sheets.filter((s) => s.owner === me);
  if (mine.length || !isGM) return mine;
  return sheets.filter((s) => !s.owner);
}

/** Tokens that stand for this sheet or this player on the scene. */
export function tokensFor(scene, sheet, me) {
  const tokens = scene?.tokens || [];
  const bySheet = tokens.filter((t) => t.sheetId === sheet.id);
  if (bySheet.length) return bySheet;
  // a token the GM gave you without linking a sheet: only when you have exactly one character
  return [];
}

/** The combat entry for this sheet (by sheet, or by one of its tokens). */
export function entryFor(combat, sheet, tokens = []) {
  const ids = new Set(tokens.map((t) => t.id));
  return (combat?.entries || []).find((e) => (e.sheetId && e.sheetId === sheet.id) || (e.tokenId && ids.has(e.tokenId))) || null;
}

/**
 * How a character is doing, for the status card.
 *   bar: the sheet's own (system.bar(data)), else the combat entry's HP, else the token's bar
 *   conditions: the combat tracker's, with rounds left
 */
export function statusFor({ sheet, scene, combat, me, sheetBar = null }) {
  const tokens = tokensFor(scene, sheet, me);
  const entry = entryFor(combat, sheet, tokens);
  const bar = okBar(sheetBar) || okBar(entry?.hp) || okBar(tokens[0]?.bar) || null;
  const turnEntry = combat?.active && combat.turn >= 0 ? combat.entries?.[combat.turn] : null;
  return {
    id: sheet.id,
    name: sheet.data?.name || 'Unnamed',
    image: sheet.data?.tokenImage || tokens[0]?.image || null,
    bar,
    temp: entry?.hp?.temp || 0,
    conditions: (entry?.conditions || []).map((c) => ({ name: c.name, rounds: c.rounds ?? null })),
    init: entry?.init ?? null,
    entryId: entry?.id || null,
    inCombat: !!(combat?.active && entry),
    onMap: tokens.length > 0,
    fallen: tokens.some((t) => t.fallen != null),
    myTurn: !!(turnEntry && entry && turnEntry.id === entry.id),
    // whose turn is next, so a player can get ready
    upNext: !!(combat?.active && entry && nextEntry(combat)?.id === entry.id),
  };
}

function okBar(b) {
  if (!b || typeof b !== 'object') return null;
  const cur = Number(b.cur), max = Number(b.max);
  if (!Number.isFinite(cur) || !Number.isFinite(max) || max <= 0) return null;
  return { cur, max };
}

/** The entry after the current one (wrapping to the top for the next round). */
export function nextEntry(combat) {
  const list = combat?.entries || [];
  if (!combat?.active || list.length < 2 || combat.turn < 0) return null;
  return list[(combat.turn + 1) % list.length];
}

/** A word for how hurt someone is (players see this for NPCs instead of numbers). */
export function hurtWord(bar) {
  if (!bar) return '';
  const f = bar.cur / bar.max;
  if (bar.cur <= 0) return 'Down';
  if (f <= 0.25) return 'Critical';
  if (f <= 0.5) return 'Bloodied';
  if (f < 1) return 'Hurt';
  return 'Healthy';
}

/**
 * Whether a sheet has a plain hit point number the phone's − / + buttons can change, and where.
 * Returns { path, max } or null. Systems that track harm as boxes or wounds are changed on the sheet itself.
 */
export function hpField(data, sheetBar) {
  if (!data || typeof data !== 'object') return null;
  const v = data.hp;
  if (v === '' || v == null || !Number.isFinite(Number(v))) return null;
  const max = Number(sheetBar?.max) || Number(data.hpMax) || null;
  return { path: 'hp', max };
}

/** Change a number on a copy of the sheet's data; HP stays between 0 (or −max for systems that go below) and max. */
export function adjustHp(data, delta, { max = null, floor = 0 } = {}) {
  const out = structuredClone(data);
  let v = (Number(out.hp) || 0) + Number(delta || 0);
  if (max != null) v = Math.min(v, max);
  out.hp = Math.max(floor, v);
  return out;
}

/** What a chat message should notify a phone about, or null. */
export function alertFor(m, me) {
  if (!m || m.from === me) return null;
  if (m.kind === 'handout' || m.kind === 'card') return { kind: 'handout', title: 'New handout', body: m.caption || 'The GM showed you something' };
  if (m.kind === 'note') return { kind: 'handout', title: 'The GM shared a note', body: m.text || '' };
  if (m.visibility === 'whisper' && (m.to || []).includes(me)) return { kind: 'chat', title: `${m.from} whispers`, body: m.kind === 'roll' ? (m.label || 'A roll') : m.text || '' };
  return null;
}
