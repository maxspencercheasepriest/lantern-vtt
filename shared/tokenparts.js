// Token parts: the top-down pieces cut from the four part sheets (public/tokenparts/, listed in its manifest.json,
// made by tools/tokenparts/). Pure, shared by the browser's part maker and the NPC generator and the tests.
// A token is stacked: base, jacket, arms (left and right, or one two-hand pair), head, hat (optional).
// Every part carries its sheet, its place on that sheet, and `u` (its size against the sheet's typical jacket or
// head), so parts from different sheets line up at the same scale.

export const PART_KINDS = ['base', 'jacket', 'arm', 'arms', 'head', 'hat'];
// NPC types: the tags each slot prefers (a part with any of them is a good fit; none = any part of that kind)
export const NPC_TYPES = {
  pirate: { name: 'Pirate', jacket: ['ragged', 'leather', 'cloak', 'street', 'coat', 'armour'], hat: ['hood', 'cap', 'visor', 'helmet', 'goggles', 'mask'], hold: ['pistol', 'longgun', 'melee'], base: ['rust', 'deck', 'hazard', 'street', 'wood'] },
  soldier: { name: 'Soldier', jacket: ['military', 'armour'], hat: ['helmet', 'cap', 'visor', 'mask'], hold: ['longgun', 'pistol'], base: ['deck', 'hazard', 'stone', 'grim'] },
  marine: { name: 'Marine', jacket: ['armour', 'military', 'spacer'], hat: ['helmet', 'spacehelmet', 'visor'], hold: ['longgun', 'pistol', 'tech'], base: ['deck', 'grim', 'hazard'] },
  navy: { name: 'Naval crew', jacket: ['officer', 'spacer', 'work', 'coat'], hat: ['smart', 'cap', 'spacehelmet'], hold: ['tech', 'light', 'goods'], base: ['deck', 'rust', 'snow'] },
  pilot: { name: 'Pilot', jacket: ['spacer', 'leather', 'officer'], hat: ['goggles', 'spacehelmet', 'headset'], hold: ['tech', 'pistol'], base: ['deck', 'desert'] },
  trader: { name: 'Trader', jacket: ['coat', 'lab', 'officer', 'street', 'scarf'], hat: ['hat', 'smart', 'cap'], hold: ['goods', 'scholar', 'tech'], base: ['stone', 'wood', 'street', 'desert'] },
  scout: { name: 'Scout', jacket: ['cloak', 'ragged', 'work', 'leather'], hat: ['hood', 'goggles', 'cap', 'helmet'], hold: ['light', 'tech', 'pistol', 'goods'], base: ['wild', 'desert', 'snow', 'rust'] },
  engineer: { name: 'Engineer', jacket: ['work', 'hazard', 'armour'], hat: ['goggles', 'cap', 'headset'], hold: ['tech', 'light', 'goods'], base: ['rust', 'deck', 'hazard'] },
  enforcer: { name: 'Enforcer', jacket: ['armour', 'military', 'street', 'leather'], hat: ['helmet', 'visor', 'cap', 'mask'], hold: ['pistol', 'melee', 'tech'], base: ['street', 'stone', 'deck'] },
  agent: { name: 'Agent', jacket: ['coat', 'leather', 'street', 'neon'], hat: ['hat', 'visor', 'hood', 'smart'], hold: ['pistol', 'tech', 'scholar'], base: ['street', 'stone', 'neon'] },
  criminal: { name: 'Criminal', jacket: ['leather', 'street', 'hood', 'cloak', 'ragged'], hat: ['hood', 'cap', 'mask'], hold: ['pistol', 'melee', 'goods'], base: ['street', 'rust', 'grim'] },
  noble: { name: 'Noble', jacket: ['coat', 'fur', 'officer', 'lab'], hat: ['hat', 'smart'], hold: ['scholar', 'goods', 'light'], base: ['stone', 'wood'] },
  scientist: { name: 'Scientist', jacket: ['lab', 'coat', 'work'], hat: ['smart', 'goggles', 'hat'], hold: ['scholar', 'tech', 'light'], base: ['stone', 'snow', 'wood'] },
  medic: { name: 'Medic', jacket: ['lab', 'medic', 'work'], hat: ['cap', 'smart', 'headset'], hold: ['medkit', 'tech', 'goods'], base: ['stone', 'snow'] },
  drifter: { name: 'Drifter', jacket: ['ragged', 'cloak', 'fur', 'coat'], hat: ['hood', 'hat', 'cap'], hold: ['melee', 'pistol', 'goods'], base: ['desert', 'wild', 'rust', 'snow'] },
};

/** Reads a manifest (from public/tokenparts/manifest.json) into the parts that are usable: strictly top-down ones
 * (parts marked view: 'front', which show a face, visor or mask, stay in the manifest but are never offered). */
export function partsOf(manifest) {
  const parts = Array.isArray(manifest?.parts) ? manifest.parts : [];
  return parts.filter((p) => PART_KINDS.includes(p?.kind) && typeof p.id === 'string' && typeof p.sheet === 'string' && p.view !== 'front');
}

/** The file a part is served from, under /tokenparts/. */
export const partPath = (p) => `/tokenparts/${p.sheet}/${p.id}.webp`;

const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];
const tagged = (list, tags) => (tags?.length ? list.filter((p) => (p.tags || []).some((t) => tags.includes(t))) : list);
// prefer parts from one sheet (so a token looks of a piece), but fall back to any sheet
function choose(list, tags, sheet, rnd) {
  const good = tagged(list, tags);
  const same = sheet ? good.filter((p) => p.sheet === sheet) : [];
  if (same.length && rnd() < 0.75) return pick(same, rnd);
  return good.length ? pick(good, rnd) : (list.length ? pick(list, rnd) : null);
}

/**
 * A random token of an NPC type. Returns the parts by slot: { base, jacket, left, right, both, head, hat }.
 * `rnd` is Math.random or a seeded generator returning [0, 1).
 */
export function randomNpc(manifest, typeKey, rnd = Math.random) {
  const type = NPC_TYPES[typeKey] || NPC_TYPES.pirate;
  const all = partsOf(manifest);
  const of = (kind) => all.filter((p) => p.kind === kind);
  const sheet = pick(manifest?.sheets ? Object.keys(manifest.sheets) : ['gritty'], rnd);
  const jacket = choose(of('jacket'), type.jacket, sheet, rnd);
  const head = choose(of('head'), [], sheet, rnd);
  const hat = rnd() < 0.6 ? choose(of('hat'), type.hat, sheet, rnd) : null;
  const base = choose(of('base'), type.base, sheet, rnd);
  const arms = of('arm');
  const holding = arms.filter((p) => (p.tags || []).includes('holding'));
  const neutral = arms.filter((p) => !(p.tags || []).includes('holding'));
  const slots = { base, jacket, head, hat, left: null, right: null, both: null };
  const twoHand = of('arms');
  if (twoHand.length && rnd() < 0.25) {
    slots.both = choose(twoHand, type.hold, sheet, rnd);
  } else {
    // one hand holds something that fits the type (on whichever side it was drawn), the other is empty
    const want = holding.filter((p) => (p.tags || []).some((t) => type.hold.includes(t)));
    const hold = choose(want, type.hold, sheet, rnd);
    const side = hold ? hold.side : (rnd() < 0.5 ? 'left' : 'right');
    const other = side === 'left' ? 'right' : 'left';
    slots[side] = hold || choose(neutral.filter((p) => p.side === side), [], sheet, rnd);
    slots[other] = choose(neutral.filter((p) => p.side === other), [], sheet, rnd);
  }
  return slots;
}

/** The slots as a list of part ids, in the order they're drawn (for the chat or the manifest). */
export const slotIds = (slots) => Object.fromEntries(Object.entries(slots).map(([k, p]) => [k, p ? p.id : null]));

// token layout, in a 512 px square: body width and head width at u = 1
export const LAYOUT = { size: 512, body: 300, head: 120, headY: -10, armY: 0.2, pairY: 0.25, armScale: 1.1 };
/** Where each slot goes, given the images' sizes: returns [{ slot, part, x, y, w, h }] in draw order. */
export function placeSlots(slots, sizeOf) {
  const L = LAYOUT, S = L.size, out = [];
  const J = slots.jacket;
  const jw = J ? L.body * J.u : 0;
  const jh = J ? (sizeOf(J).h / sizeOf(J).w) * jw : 0;
  const hole = J?.hole || [0.5, 0.3];
  const jx = S / 2 - hole[0] * jw, jy = S / 2 - hole[1] * jh - 30;
  const add = (slot, part, x, y, w) => { if (part) { const s = sizeOf(part); out.push({ slot, part, x, y, w, h: (s.h / s.w) * w }); } };
  if (slots.base) add('base', slots.base, 0, 0, S);
  if (slots.both) { const w = L.body * slots.both.u * L.armScale; add('both', slots.both, S / 2 - w / 2, jy + jh * L.pairY, w); }
  else {
    for (const side of ['left', 'right']) {
      const p = slots[side];
      if (!p) continue;
      const w = L.body * p.u * L.armScale;
      const x = side === 'left' ? jx + jw * 0.04 - w * 0.25 : jx + jw * 0.96 - w * 0.75;
      add(side, p, x, jy + jh * L.armY, w);
    }
  }
  // one jacket layer, over the arms
  if (J) add('jacket', J, jx, jy, jw);
  const H = slots.head;
  const hw = H ? L.head * H.u : 0;
  const cx = S / 2, cy = S / 2 + L.headY;
  if (H) { const s = sizeOf(H); add('head', H, cx - hw / 2, cy - ((s.h / s.w) * hw) / 2, hw); }
  if (slots.hat) { const w = L.head * slots.hat.u; const s = sizeOf(slots.hat); add('hat', slots.hat, cx - w / 2, cy - ((s.h / s.w) * w) / 2, w); }
  return out;
}

// Moving parts by hand (the part maker's drag, nudge and size): { slot: { dx, dy, scale } }, in the 512 px square.
// The hat moves with the head. The base never moves. Only the finished picture is saved, so this never reaches a server.
export const ADJUST = { slots: ['jacket', 'head', 'hat', 'left', 'right', 'both'], move: 256, minScale: 0.4, maxScale: 2.5 };
const clampNum = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);
/** One slot's adjustment, made safe (null when it does nothing). */
export function cleanAdjust(a) {
  if (!a || typeof a !== 'object') return null;
  const dx = Math.round(clampNum(a.dx, -ADJUST.move, ADJUST.move, 0)), dy = Math.round(clampNum(a.dy, -ADJUST.move, ADJUST.move, 0));
  const scale = Math.round(clampNum(a.scale, ADJUST.minScale, ADJUST.maxScale, 1) * 100) / 100;
  return dx || dy || scale !== 1 ? { dx, dy, scale } : null;
}
/** placeSlots' list with the hand adjustments applied (sizes change about each part's centre). */
export function adjustPlaced(placed, adjust = {}) {
  const head = cleanAdjust(adjust.head);
  return placed.map((x) => {
    if (!ADJUST.slots.includes(x.slot)) return x;
    const a = cleanAdjust(adjust[x.slot]) || { dx: 0, dy: 0, scale: 1 };
    let { dx, dy } = a;
    if (x.slot === 'hat' && head) { dx += head.dx; dy += head.dy; }
    if (!dx && !dy && a.scale === 1) return x;
    const w = x.w * a.scale, h = x.h * a.scale;
    return { ...x, x: x.x + x.w / 2 - w / 2 + dx, y: x.y + x.h / 2 - h / 2 + dy, w, h };
  });
}
