// Traveller's market (Sheets ▸ 🛒 Market, Traveller games). The GM sets it up at a world (a UWP, or starport, TL and
// law level by hand), picks a price %, the black market, their own specials and, if they like, a catalogue of their
// own loaded from a file; then opens it. Players pick a character, fill a basket and buy: the server checks the
// prices and the credits, puts weapons and armour on the sheet and the rest under Equipment. Rules: shared/travmarket.js.
import { esc, call, toast, openWindow, getWindow, store } from './util.js';
import { CATEGORIES, STARPORTS, IMPORTS, catName, marketView, parseCatalogue, formatCredits, BLACK_MARKUP, IMPORT_MARKUP } from '../../shared/travmarket.js';
import { moneyOf } from '../../shared/purchase.js';

let socket;
const st = { cat: 'all', q: '', all: false, basket: new Map(), sheet: null, setup: false };
const button = () => document.getElementById('trav-market');

export function initTravMarket(s) {
  socket = s;
  socket.on('market', (m) => {
    const was = store.market;
    store.market = m;
    const b = button();
    if (b) b.hidden = !m || (!m.open && !store.isGM);
    if (!m || (!m.open && !store.isGM)) { getWindow('travmarket')?.close(); return; }
    if (getWindow('travmarket')) draw();
    if (m.open && was && !was.open && !store.isGM) toast(`The market${m.world ? ` at ${m.world}` : ''} is open: Sheets ▸ 🛒 Market`);
  });
  store.on('sheets', () => { if (getWindow('travmarket')) drawWho(); });
  const b = button();
  if (b) b.onclick = () => openTravMarket();
}

const mySheets = () => store.sheets.filter((s) => s.system === 'traveller' && (store.isGM || s.owner === store.me));
const credits = (sh) => (sh ? moneyOf(sh.data, 'traveller') : null);
const cr = (x) => (x === null || x === undefined ? '—' : formatCredits(x));
const kg = (x) => (x ? `${x} kg` : '');

export function openTravMarket() {
  if (!store.market) return;
  const w = openWindow('travmarket', { title: '🛒 Market', width: 640, height: 760 });
  if (w.existed) return;
  if (store.isGM && !store.market.open) st.setup = true;
  draw();
}

function body() { return getWindow('travmarket')?.el.querySelector('.win-body'); }

function draw() {
  const el = body(); if (!el) return;
  const m = store.market;
  const gm = store.isGM;
  el.innerHTML = `<div class="travmarket">
    <div class="tm-top">
      <div><b>${esc(m.world || 'The market')}</b> <span class="muted small">Starport ${esc(m.starport)} · TL ${m.tl} · Law ${m.law}${m.pricePct !== 100 ? ` · prices ${m.pricePct}%` : ''}${m.black ? ' · black market' : ''}</span>
        ${gm ? `<span class="flag ${m.open ? '' : 'bad'}">${m.open ? 'Open to players' : 'Closed'}</span>` : ''}</div>
      ${gm ? `<span class="row"><button class="btn ghost small" data-act="setup">⚙ Set up</button><button class="btn small" data-act="open">${m.open ? 'Close it' : 'Open to players'}</button></span>` : ''}
    </div>
    ${gm ? setupHtml(m) : ''}
    <div class="tm-who"></div>
    <div class="tm-filter">
      <input type="search" data-f="q" placeholder="Search…" value="${esc(st.q)}">
      <select data-f="cat"><option value="all">Everything</option>${cats(m).map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('')}</select>
      <label class="check small"><input type="checkbox" data-f="all" ${st.all ? 'checked' : ''}> Show what isn't sold here</label>
    </div>
    <div class="tm-list"></div>
    <div class="tm-basket"></div>
    <p class="muted small">Goods up to the world's tech level are on sale. Class A and B starports also bring in off-world goods (up to TL ${IMPORTS.A} and TL ${IMPORTS.B}) at ×${IMPORT_MARKUP}. Things banned at this law level can only be had on the black market, if the GM allows it, at ×${BLACK_MARKUP}. Weapons and armour go on your sheet; everything else goes under Equipment.</p>
  </div>`;
  const f = (k) => el.querySelector(`[data-f="${k}"]`);
  f('cat').value = st.cat;
  f('q').oninput = () => { st.q = f('q').value; drawList(); };
  f('cat').onchange = () => { st.cat = f('cat').value; drawList(); };
  f('all').onchange = () => { st.all = f('all').checked; drawList(); };
  if (gm) wireSetup(el, m);
  drawWho(); drawList(); drawBasket();
}

function cats(m) {
  const have = new Set(marketView(m).map((x) => x.cat));
  const known = CATEGORIES.filter(([k]) => have.has(k));
  const extra = [...have].filter((k) => !CATEGORIES.some(([c]) => c === k) && k !== 'specials').map((k) => [k, k[0].toUpperCase() + k.slice(1)]);
  return [...(have.has('specials') ? [['specials', 'Specials']] : []), ...known, ...extra];
}

function drawWho() {
  const el = body()?.querySelector('.tm-who'); if (!el) return;
  const list = mySheets();
  if (!list.some((s) => s.id === st.sheet)) st.sheet = list[0]?.id || null;
  const sh = list.find((s) => s.id === st.sheet);
  el.innerHTML = list.length
    ? `<label class="small">Buying for <select data-f="sheet">${list.map((s) => `<option value="${esc(s.id)}">${esc(s.data?.name || s.owner)}${store.isGM ? ` (${esc(s.owner || 'GM')})` : ''}</option>`).join('')}</select></label>
       <span class="small">Credits: <b>${credits(sh) === null ? `<span title="The sheet's Credits box needs a number">${esc(sh?.data?.credits || '?')}</span>` : cr(credits(sh))}</b></span>`
    : '<span class="muted small">You need a Traveller character sheet to buy anything.</span>';
  const sel = el.querySelector('[data-f="sheet"]');
  if (sel) { sel.value = st.sheet; sel.onchange = () => { st.sheet = sel.value; drawWho(); drawBasket(); }; }
  drawBasket();
}

const label = (x) => (x.cat === 'specials' ? catName('other') : catName(x.cat));
function drawList() {
  const el = body()?.querySelector('.tm-list'); if (!el) return;
  const q = st.q.trim().toLowerCase();
  const items = marketView(store.market).filter((x) => (st.cat === 'all' || x.cat === st.cat)
    && (!q || `${x.name} ${x.about}`.toLowerCase().includes(q))
    && (st.all || x.price !== null));
  if (!items.length) { el.innerHTML = '<p class="muted small">Nothing here matches.</p>'; return; }
  let last = null;
  el.innerHTML = items.slice(0, 400).map((x) => {
    const head = st.cat === 'all' && x.cat !== last ? `<h4 class="tm-cat">${esc(x.cat === 'specials' ? 'Specials' : label(x))}</h4>` : '';
    last = x.cat;
    const stats = [x.kind === 'weapon' && x.damage ? `${x.damage}` : '', x.kind === 'armour' ? `Protection +${x.protection}` : '', `TL ${x.tl}`, kg(x.kg)].filter(Boolean).join(' · ');
    return `${head}<div class="tm-item ${x.price === null ? 'off' : ''} ${x.status}">
      <div><b>${esc(x.name)}</b> <span class="muted small">${esc(stats)}</span>${x.why ? ` <span class="tm-why small">${esc(x.why)}</span>` : ''}
        ${x.about ? `<div class="muted small">${esc(x.about)}</div>` : ''}</div>
      <div class="tm-price">${x.price === null ? '' : `${cr(x.price)} <button class="btn small" data-add="${esc(x.id)}" title="Add to the basket">+</button>`}</div>
    </div>`;
  }).join('') + (items.length > 400 ? `<p class="muted small">…and ${items.length - 400} more: search to narrow it down.</p>` : '');
  el.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => { st.basket.set(b.dataset.add, (st.basket.get(b.dataset.add) || 0) + 1); drawBasket(); }));
}

function drawBasket() {
  const el = body()?.querySelector('.tm-basket'); if (!el) return;
  const view = new Map(marketView(store.market).map((x) => [x.id, x]));
  for (const id of [...st.basket.keys()]) if (!view.get(id) || view.get(id).price === null) st.basket.delete(id);
  if (!st.basket.size) { el.innerHTML = ''; return; }
  let total = 0;
  const rows = [...st.basket].map(([id, qty]) => {
    const x = view.get(id); total += x.price * qty;
    return `<div class="tm-line"><span>${esc(x.name)}</span>
      <span class="row"><button class="btn ghost small" data-q="${esc(id)}:-1">−</button><b>${qty}</b><button class="btn ghost small" data-q="${esc(id)}:1">+</button></span>
      <span class="tm-price">${cr(x.price * qty)}</span></div>`;
  }).join('');
  const sh = mySheets().find((s) => s.id === st.sheet);
  const have = credits(sh);
  const short = !store.isGM && (have === null || have < total);
  el.innerHTML = `<h4>Basket</h4>${rows}
    <div class="tm-line tm-total"><span>Total</span><span></span><span class="tm-price">${cr(total)}</span></div>
    <div class="row"><button class="btn ghost" data-act="empty">Empty</button>
      <button class="btn" data-act="buy" ${!sh || short ? 'disabled' : ''}>Buy${sh ? ` for ${esc(sh.data?.name || sh.owner)}` : ''}</button>
      ${sh && short ? `<span class="small tm-why">${have === null ? 'Put a number in the sheet’s Credits box first' : `Short by ${cr(total - have)}`}</span>` : ''}
      ${store.isGM && sh && have !== null && have < total ? '<span class="small muted">(you’re the GM: it can go below zero)</span>' : ''}</div>`;
  el.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => {
    const [id, d] = b.dataset.q.split(':');
    const n = (st.basket.get(id) || 0) + Number(d);
    if (n <= 0) st.basket.delete(id); else st.basket.set(id, Math.min(99, n));
    drawBasket();
  }));
  el.querySelector('[data-act="empty"]').onclick = () => { st.basket.clear(); drawBasket(); };
  el.querySelector('[data-act="buy"]').onclick = async (e) => {
    e.target.disabled = true;
    try {
      const r = await call(socket, 'market:buy', { sheetId: st.sheet, items: [...st.basket].map(([id, qty]) => ({ id, qty })) });
      toast(`${r.name} spent ${cr(r.spent)}${r.left !== null && r.left !== undefined ? `: ${cr(r.left)} left` : ''}`);
      st.basket.clear(); drawBasket();
    } catch (err) { toast(err.message, true); e.target.disabled = false; }
  };
}

// ---------- the GM's setup ----------
function setupHtml(m) {
  const specials = (m.specials || []).map((x) => `${x.name} | ${x.price}${x.about ? ` | ${x.about}` : ''}`).join('\n');
  return `<div class="tm-setup" ${st.setup ? '' : 'hidden'}>
    <div class="tm-form">
      <label>World <input data-s="world" value="${esc(m.world)}" placeholder="World name"></label>
      <label>UWP <input data-s="uwp" placeholder="A788899-C" title="Fills in the starport, law level and tech level" style="width:110px"></label>
      <label>Starport <select data-s="starport">${STARPORTS.map((p) => `<option ${p === m.starport ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <label>TL <input type="number" data-s="tl" min="0" max="33" value="${m.tl}"></label>
      <label>Law <input type="number" data-s="law" min="0" max="33" value="${m.law}"></label>
      <label>Prices % <input type="number" data-s="pricePct" min="10" max="1000" value="${m.pricePct}"></label>
    </div>
    <div class="tm-form">
      <label class="check"><input type="checkbox" data-s="black" ${m.black ? 'checked' : ''}> Black market (banned goods at ×${BLACK_MARKUP})</label>
      <label class="check"><input type="checkbox" data-s="builtin" ${m.builtin !== false ? 'checked' : ''}> Lantern's own list</label>
    </div>
    <label class="small">Specials, one per line: <span class="mono">Name | price | about</span> (always on sale, whatever the TL and law)
      <textarea data-s="specials" rows="3" placeholder="Old navy cutlass | 350 | Engraved with a ship's name">${esc(specials)}</textarea></label>
    <div class="row small">
      <label>Catalogue <select data-s="catalogue"><option value="">None</option>${(m.catalogues || []).map((c) => `<option value="${esc(c.id)}" ${c.id === m.catalogue ? 'selected' : ''}>${esc(c.name)} (${c.count})</option>`).join('')}</select></label>
      <label class="btn ghost small">Load a file… <input type="file" data-s="file" accept=".txt,.csv,.tsv,.json,text/*,application/json" hidden></label>
      ${m.catalogue ? '<button class="btn ghost small" data-act="unload" title="Delete this catalogue from the server">Delete it</button>' : ''}
    </div>
    <p class="muted small">A catalogue is a list you've made from your own books: a JSON file, or one item per line, <span class="mono">category | name | TL | price | kg | law | damage | skill | protection | about</span> (or a CSV with those column names). It's kept on this server only, for every Traveller game here. Law = the law level it's banned at (0 = never).</p>
    <div class="row"><button class="btn" data-act="save">Save</button></div>
  </div>`;
}

function wireSetup(el, m) {
  const s = (k) => el.querySelector(`[data-s="${k}"]`);
  el.querySelector('[data-act="setup"]').onclick = () => { st.setup = !st.setup; el.querySelector('.tm-setup').hidden = !st.setup; };
  el.querySelector('[data-act="open"]').onclick = () => set({ open: !m.open });
  s('uwp').oninput = () => {
    const u = /^([ABCDEX])[0-9A-HJ-NP-Z]{5}([0-9A-HJ-NP-Z])-([0-9A-HJ-NP-Z])$/i.exec(s('uwp').value.trim());
    if (!u) return;
    const E = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    s('starport').value = u[1].toUpperCase(); s('law').value = E.indexOf(u[2].toUpperCase()); s('tl').value = E.indexOf(u[3].toUpperCase());
  };
  s('catalogue').onchange = () => set({ catalogue: s('catalogue').value });
  el.querySelector('[data-act="save"]').onclick = () => {
    const sp = s('specials').value.trim();
    const parsed = sp ? parseCatalogue(`name|price|about\n${sp}`) : { items: [], errors: [] };
    if (parsed.errors.length) toast(parsed.errors[0], true);
    set({
      world: s('world').value, starport: s('starport').value, tl: +s('tl').value, law: +s('law').value,
      pricePct: +s('pricePct').value, black: s('black').checked, builtin: s('builtin').checked, specials: parsed.items, catalogue: s('catalogue').value,
    }, 'Market saved');
  };
  s('file').onchange = async () => {
    const file = s('file').files[0]; if (!file) return;
    if (file.size > 900_000) return toast('That file is too big: keep it under 900 KB', true);
    const { items, errors, name } = parseCatalogue(await file.text());
    if (!items.length) return toast(errors[0] || 'No items found in that file', true);
    try {
      const r = await call(socket, 'market:catalogue:add', { name: name || file.name.replace(/\.[^.]+$/, ''), items });
      toast(`Loaded ${r.count} items${errors.length ? ` (${errors.length} lines skipped)` : ''}`);
    } catch (e) { toast(e.message, true); }
  };
  const un = el.querySelector('[data-act="unload"]');
  if (un) {
    un.onclick = () => {
      if (un.dataset.sure !== '1') { un.dataset.sure = '1'; un.textContent = 'Sure? Every game loses it'; return; }
      call(socket, 'market:catalogue:remove', { id: m.catalogue }).then(() => toast('Catalogue deleted'), (e) => toast(e.message, true));
    };
  }
}

async function set(p, done) {
  try { await call(socket, 'market:set', p); if (done) toast(done); } catch (e) { toast(e.message, true); }
}
