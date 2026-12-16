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
export const LAYOUT = { size: 512, body: 300, head: 120, headY: -10, armY: 0.2, pairY: 0.25, armScale: 1.1, shoulders: 0.42 };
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
  if (J) add('jacket', J, jx, jy, jw);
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
  // the tops of the shoulders go over the arms (the shirt front is under them), so the arms sit between the layers
  if (J && !slots.both) { add('shoulders', J, jx, jy, jw); out[out.length - 1].clip = L.shoulders; }
  const H = slots.head;
  const hw = H ? L.head * H.u : 0;
  const cx = S / 2, cy = S / 2 + L.headY;
  if (H) { const s = sizeOf(H); add('head', H, cx - hw / 2, cy - ((s.h / s.w) * hw) / 2, hw); }
  if (slots.hat) { const w = L.head * slots.hat.u; const s = sizeOf(slots.hat); add('hat', slots.hat, cx - w / 2, cy - ((s.h / s.w) * w) / 2, w); }
  return out;
}
