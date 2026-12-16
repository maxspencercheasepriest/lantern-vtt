// The investigation board (any game, made for Call of Cthulhu and other mysteries): cork boards with pinned photos,
// documents, maps, newspaper clippings, handwritten notes and suspect cards, joined by coloured string.
// Pure: cleaning and who-sees-what live here so Node tests can check them; server.js stores `room.boards`.
//
// A board: { id, name, kind: 'shared' | 'gm', by, at, items: [item], links: [link] }
//   shared = everyone sees it and anyone can pin, move and string things on it;
//   gm     = the GM's private board (the real solution); players never get it.
// An item: { id, type, x, y, w, rot, title, text, image, color, by, at, hidden, suspect? }
//   hidden = evidence the GM has prepared but not revealed yet (shared boards only); players never get it,
//   nor the strings tied to it.
// A link: { id, a, b, color, label, by, at } between two items on the same board.
// Lantern never checks the players' theories: a wrong string is as good as a right one.

export const ITEM_TYPES = {
  photo: { name: 'Photo', icon: '📷', w: 200 },
  document: { name: 'Document', icon: '📄', w: 230 },
  map: { name: 'Map', icon: '🗺', w: 320 },
  clipping: { name: 'Clipping', icon: '📰', w: 230 },
  note: { name: 'Note', icon: '📝', w: 170 },
  suspect: { name: 'Suspect', icon: '🕵', w: 240 },
};
export const NOTE_COLORS = ['#f6e27a', '#f7b2c4', '#a8d8f0', '#b8e0a0', '#f5f0e1', '#f4b77a'];
export const STRING_COLORS = { red: '#c0262d', blue: '#2a5db0', green: '#2f8a3c', yellow: '#d9a400', black: '#222222', white: '#eeeeee' };
export const SUSPECT_STATUS = ['unknown', 'suspect', 'cleared', 'missing', 'dead', 'culprit'];
export const BOARD_LIMITS = { boards: 20, items: 300, links: 600 };
export const BOARD_SIZE = { w: 3000, h: 2000 };

const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n) : '');
const num = (v, d, lo, hi) => { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d; };
const has = (o, k) => o && Object.prototype.hasOwnProperty.call(o, k);
export const okBoardImage = (u) => (typeof u === 'string' && /^\/uploads\/[a-f0-9]{16,40}\.(png|jpe?g|webp|gif)$/.test(u) ? u : null);
const okHex = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null);

/** A board's name and kind. `old` keeps what isn't given. */
export function cleanBoard(b = {}, old = {}, { id, by, now = Date.now() } = {}) {
  return {
    id: old.id || id,
    name: str(has(b, 'name') ? b.name : old.name, 60).trim() || 'Investigation',
    kind: (has(b, 'kind') ? b.kind : old.kind) === 'gm' ? 'gm' : 'shared',
    by: old.by ?? str(by, 40),
    at: old.at || now,
    items: Array.isArray(old.items) ? old.items : [],
    links: Array.isArray(old.links) ? old.links : [],
  };
}

function cleanSuspect(s = {}, old = {}) {
  const pick = (k, n) => str(has(s, k) ? s[k] : old[k], n);
  const status = has(s, 'status') ? s.status : old.status;
  return {
    role: pick('role', 80), motive: pick('motive', 300), alibi: pick('alibi', 300), seen: pick('seen', 300),
    status: SUSPECT_STATUS.includes(status) ? status : 'unknown',
  };
}

/** A pinned item. Only the GM may hide one; `canEdit` = may change its words (its writer or the GM); anyone may move it. */
export function cleanItem(it = {}, old = {}, { id, by, isGM = false, canEdit = true, now = Date.now() } = {}) {
  const type = ITEM_TYPES[old.type] ? old.type : ITEM_TYPES[it.type] ? it.type : 'note';
  const take = (k) => (canEdit && has(it, k) ? it[k] : old[k]);
  const out = {
    id: old.id || id,
    type,
    x: Math.round(num(has(it, 'x') ? it.x : old.x, 100, 0, BOARD_SIZE.w - 40)),
    y: Math.round(num(has(it, 'y') ? it.y : old.y, 100, 0, BOARD_SIZE.h - 40)),
    w: Math.round(num(has(it, 'w') ? it.w : old.w, ITEM_TYPES[type].w, 100, 900)),
    rot: Math.round(num(has(it, 'rot') ? it.rot : old.rot, 0, -15, 15) * 10) / 10,
    title: str(take('title'), 120),
    text: str(take('text'), 4000),
    image: okBoardImage(take('image')),
    color: okHex(take('color')) || (type === 'note' ? NOTE_COLORS[0] : null),
    by: old.by ?? str(by, 40),
    at: old.at || now,
    hidden: isGM && has(it, 'hidden') ? !!it.hidden : !!old.hidden,
  };
  // anyone may change a suspect's status (it's their theory); only the writer or the GM changes the rest
  if (type === 'suspect') {
    const s = it.suspect && typeof it.suspect === 'object' ? it.suspect : {};
    out.suspect = cleanSuspect(canEdit ? s : (has(s, 'status') ? { status: s.status } : {}), old.suspect || {});
  }
  return out;
}

/** A string between two items. Throws when it can't be tied. */
export function cleanLink(l = {}, old = {}, board, { id, by, now = Date.now() } = {}) {
  const a = old.a || str(l.a, 40), b = old.b || str(l.b, 40);
  if (!a || !b || a === b) throw new Error('Tie the string between two different things');
  const items = new Set((board?.items || []).map((x) => x.id));
  if (!items.has(a) || !items.has(b)) throw new Error('One end of that string has gone');
  const color = has(l, 'color') ? l.color : old.color;
  return {
    id: old.id || id, a, b,
    color: STRING_COLORS[color] ? color : 'red',
    label: str(has(l, 'label') ? l.label : old.label, 80).trim(),
    by: old.by ?? str(by, 40),
    at: old.at || now,
  };
}

/** What one person gets of a board: null if they can't see it; players lose hidden items and strings tied to them. */
export function boardFor(board, isGM) {
  if (!board) return null;
  if (board.kind === 'gm' && !isGM) return null;
  if (isGM) return board;
  const items = (board.items || []).filter((x) => !x.hidden);
  const ids = new Set(items.map((x) => x.id));
  return { ...board, items, links: (board.links || []).filter((l) => ids.has(l.a) && ids.has(l.b)) };
}

export const boardsFor = (boards, isGM) => (boards || []).map((b) => boardFor(b, isGM)).filter(Boolean);

/** Saved boards back into shape (on load): drops broken items and strings. */
export function cleanBoards(list, uid) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, BOARD_LIMITS.boards).filter((b) => b && typeof b === 'object').map((b) => {
    const board = cleanBoard(b, {}, { id: str(b.id, 40) || uid(), by: b.by, now: b.at || Date.now() });
    board.items = (Array.isArray(b.items) ? b.items : []).slice(0, BOARD_LIMITS.items).filter((x) => x && typeof x === 'object')
      .map((x) => cleanItem(x, {}, { id: str(x.id, 40) || uid(), by: x.by, isGM: true, now: x.at || Date.now() }));
    board.links = [];
    for (const l of (Array.isArray(b.links) ? b.links : []).slice(0, BOARD_LIMITS.links)) {
      try { board.links.push(cleanLink(l, {}, board, { id: str(l?.id, 40) || uid(), by: l?.by, now: l?.at || Date.now() })); } catch { /* an end has gone */ }
    }
    return board;
  });
}

/** Removes an item and every string tied to it. */
export function dropItem(board, itemId) {
  board.items = board.items.filter((x) => x.id !== itemId);
  board.links = board.links.filter((l) => l.a !== itemId && l.b !== itemId);
}

/** A copy of an item for another board (the GM moving evidence from the solution board to the players'). */
export function copyItem(it, { id, x, y, hidden, by, now = Date.now() }) {
  return { ...structuredClone(it), id, by, at: now, hidden: !!hidden, x: x ?? it.x, y: y ?? it.y };
}
