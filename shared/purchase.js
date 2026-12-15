// What happens to a character sheet when somebody buys something in a prop.
//
// A prop (the Night Market, or anything like it) posts a purchase to the client;
// this works out where it belongs on the sheet for whichever ruleset is in play.
// Pure on purpose: no DOM, no socket, so it can be tested on its own.

// Per ruleset: where the money is, what it's called, where loose gear goes, and
// whether bought weapons deserve a row of their own. Rulesets whose weapon rows
// carry extra columns (range, attacks) keep bought weapons in the gear box instead,
// so nothing arrives half-filled.
const SHOPS = {
  cpr: { money: 'eddies', currency: 'eb', gear: 'gear', weapons: 'weapons', cyberware: 'cyberware' },
  dnd5e: { money: 'coins.gp', currency: 'gp', gear: 'equipment', weapons: 'weapons' },
  traveller: { money: 'credits', currency: 'Cr', gear: 'equipment', weapons: 'weapons', armour: ['armour', 'protection'], moneyText: true },
  coc7: { money: null, currency: '', gear: 'gear', weapons: null },
  swade: { money: null, currency: '', gear: 'gear', weapons: null },
  tftl: { money: null, currency: '', gear: 'items', weapons: null },
  fate: { money: null, currency: '', gear: 'extras', weapons: null },
  yze: { money: null, currency: '', gear: 'gear', weapons: null },
  '2d20': { money: null, currency: '', gear: 'gear', weapons: null },
  fitd: { money: null, currency: '', gear: 'gear', weapons: null },
  lasers: { money: null, currency: '', gear: 'notes', weapons: null },
  honeyheist: { money: null, currency: '', gear: 'notes', weapons: null },
  risus: { money: null, currency: '', gear: 'notes', weapons: null },
  generic: { money: null, currency: '', gear: 'notes', weapons: null },
};

export const shopFor = (system) => SHOPS[system] || SHOPS.generic;

const n = (v, def = 0) => { const x = Number(v); return Number.isFinite(x) ? x : def; };
const clean = (s, max = 80) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Money as a person might type it: "12,000", "Cr1,200", "MCr1.5", "1200 Cr". null if it's something else. */
export function readMoney(v) {
  if (v === undefined || v === null) return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  if (!s) return 0;
  const m = /^(-)?\s*([MK])?Cr\s*(-)?\s*([\d,. ]+)$|^(-)?\s*([\d,. ]+)\s*([MK])?(?:Cr|eb|gp)?$/i.exec(s);
  if (!m) return null;
  const neg = m[1] || m[3] || m[5];
  const unit = (m[2] || m[7] || '').toUpperCase();
  const x = Number((m[4] ?? m[6]).replace(/[, ]/g, '')) * (unit === 'M' ? 1e6 : unit === 'K' ? 1e3 : 1);
  return Number.isFinite(x) ? (neg ? -x : x) : null;
}
/** How much money a sheet has, or null if it keeps none (or the box holds words). */
export function moneyOf(data, system) {
  const shop = shopFor(system);
  return shop.money ? readMoney(getPath(data || {}, shop.money)) : null;
}

const getPath = (o, p) => p.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
function setPath(o, p, v) {
  const keys = p.split('.');
  const last = keys.pop();
  let t = o;
  for (const k of keys) { if (typeof t[k] !== 'object' || t[k] === null) t[k] = {}; t = t[k]; }
  t[last] = v;
}

/** One line as it reads on a sheet: "2× Heavy Pistol (200eb)". */
export function itemLine(item, currency = '') {
  const qty = Math.max(1, Math.round(n(item.qty, 1)));
  const name = clean(item.name) || 'Unnamed';
  const cost = n(item.price, 0) * qty;
  return (qty > 1 ? `${qty}× ` : '') + name + (cost ? ` (${cost}${currency})` : '');
}

/**
 * Add what was bought to a copy of the sheet's data.
 * Returns the new data, a one-line summary, what it cost, and whether the
 * character is now in the red. A ruleset with no money field (Tales from the
 * Loop, Savage Worlds) just gets the kit: the GM can settle up at the table.
 */
export function applyPurchase(data, items, system = 'generic') {
  const shop = shopFor(system);
  const d = JSON.parse(JSON.stringify(data || {}));
  const list = (Array.isArray(items) ? items : [items]).filter((x) => x && clean(x.name)).slice(0, 50);
  if (!list.length) return { data: d, summary: '', spent: 0, added: 0, short: false, money: null };

  let spent = 0;
  let added = 0;
  const lines = { gear: [], cyberware: [] };

  for (const raw of list) {
    const qty = Math.max(1, Math.round(n(raw.qty, 1)));
    const name = clean(raw.name);
    spent += n(raw.price, 0) * qty;
    added += qty;

    if (raw.kind === 'weapon' && shop.weapons) {
      // A sheet saved before this ruleset had a weapons table hasn't got the array
      // yet; start one rather than quietly filing a gun under Gear.
      if (!Array.isArray(d[shop.weapons])) d[shop.weapons] = [];
      for (let i = 0; i < Math.min(qty, 10); i++) {
        const row = {
          name,
          skill: clean(raw.skill, 40) || (system === 'cpr' ? 'Handgun' : ''),
          damage: clean(raw.damage, 30),       // blank if nobody knows: the player fills it in
        };
        if (system !== 'traveller') row.rof = n(raw.rof, 1); // Traveller's weapon rows have no rate of fire
        d[shop.weapons].push(row);
      }
      continue;
    }
    // Armour: worn straight away if it protects better than what's on, otherwise it goes in the kit
    if (raw.kind === 'armour' && shop.armour) {
      const [nameField, protField] = shop.armour;
      const prot = Math.max(0, Math.round(n(raw.protection, 0)));
      if (prot > n(d[protField], 0) || !clean(d[nameField])) {
        if (clean(d[nameField])) lines.gear.push(`${clean(d[nameField])} (taken off)`);
        d[nameField] = name;
        d[protField] = prot;
        if (qty > 1) lines.gear.push(itemLine({ ...raw, qty: qty - 1, price: raw.price }, shop.currency));
        continue;
      }
    }
    const where = raw.kind === 'cyberware' && shop.cyberware && (shop.cyberware in d) ? 'cyberware' : 'gear';
    lines[where].push(itemLine({ ...raw, qty }, shop.currency));
  }

  for (const [bucket, got] of Object.entries(lines)) {
    if (!got.length) continue;
    const want = bucket === 'cyberware' ? shop.cyberware : shop.gear;
    const f = want && (want in d) ? want : 'notes';
    const cur = d[f];
    if (Array.isArray(cur)) {
      // Rows of objects (Tales from the Loop items) keep their shape.
      const asObjects = cur.length === 0 || typeof cur[0] === 'object';
      for (const line of got) cur.push(asObjects ? { name: line, bonus: 1 } : line);
    } else {
      d[f] = [String(cur ?? '').trimEnd(), ...got].filter(Boolean).join('\n');
    }
  }

  // Money. A sheet saved before the field existed, or one that keeps its cash as
  // text (Traveller), is still handled: read what's there, write back a number.
  let short = false;
  let money = null;
  if (shop.money && spent) {
    const before = getPath(d, shop.money);
    const was = readMoney(before);
    if (was !== null) {
      const left = Math.round((was - spent) * 100) / 100;
      // Traveller's credits box is text: if it said "Cr…" it still does
      const asText = shop.moneyText && typeof before === 'string' && /cr/i.test(before);
      setPath(d, shop.money, asText ? `Cr${left.toLocaleString('en-GB')}` : left);
      money = shop.money;
      short = left < 0;                  // allowed: the sheet shows the hole
    }
  }

  const summary = list.length === 1
    ? itemLine(list[0], shop.currency)
    : `${list.length} items${spent ? ` (${spent}${shop.currency})` : ''}`;

  return { data: d, summary, spent, added, short, money, currency: shop.currency };
}
