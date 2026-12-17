// Traveller deck plans: the window (Scene bar → Deck plan… in Traveller games, or 🛠 Deck plan on a Starship sheet).
// The layout comes from shared/deckplan.js; deckplan-draw.js draws each deck. The GM makes one scene per deck
// (walls and doors included) and, if wanted, a note listing what's aboard. Anyone can save the pictures.
import { store, call, toast, uploadImage, openWindow, esc } from './util.js';
import { SHIP_TYPES, HULLS, SQUARE_M, generateDeckPlan, deckPlanNotes, shipSpec } from '/shared/deckplan.js';
import { drawDeck } from './deckplan-draw.js';

let socket;
export function initDeckPlan(s) { socket = s; }

const P = 70; // pixels per square in the saved maps
const newSeed = () => Math.floor(Math.random() * 2 ** 31);
const NUMBERS = [['tons', 'Tons', 10, 2000], ['jump', 'Jump', 0, 6], ['thrust', 'Thrust', 0, 9], ['staterooms', 'Staterooms', 0, 60],
  ['lowBerths', 'Low berths', 0, 60], ['cargo', 'Cargo (t)', 0, 2000], ['fuel', 'Fuel (t)', 0, 2000], ['turrets', 'Turrets', 0, 12]];

/**
 * Open the window. `ship`: a Starship sheet's data to start from (else a free trader). `onKeep({seed, hull})` is
 * called when the GM makes the scenes or anyone saves the pictures, so the sheet can remember this layout.
 */
export function openDeckPlan({ ship = null, onKeep = null } = {}) {
  const w = openWindow('deckplan', { title: 'Starship deck plans', width: 720, height: 780 });
  if (w.existed && !ship) return;
  const kept = ship?.deckPlan || {};
  const fromSheet = !!ship;
  const st = { seed: kept.seed || newSeed(), hull: kept.hull || '', kind: '', input: null, plan: null, deck: 'all' };
  const loadKind = (kind) => {
    const t = SHIP_TYPES[kind];
    st.kind = kind;
    st.input = { kind, name: st.input?.name || '', tons: t.tons, jump: t.jump, thrust: t.thrust, power: t.power, fuel: t.fuel, cargo: t.cargo,
      staterooms: t.staterooms, lowBerths: t.lowBerths, turrets: t.turrets, barbettes: t.barbettes || 0 };
  };
  if (ship) {
    const spec = shipSpec(ship);
    st.kind = SHIP_TYPES[spec.kind] ? spec.kind : '';
    st.input = { kind: spec.kind, name: spec.name, tons: spec.tons, jump: spec.jump, thrust: spec.thrust, power: spec.power, fuel: spec.fuel,
      cargo: spec.cargo, staterooms: spec.staterooms, lowBerths: spec.lowBerths, turrets: spec.turrets, barbettes: spec.barbettes, bays: spec.bays };
  } else loadKind('Free trader');

  const gm = !!store.isGM;
  w.body.innerHTML = `
    <div class="mapgen deckplan">
      <div class="mg-row"><b>Ship</b><div class="chips">${Object.keys(SHIP_TYPES).map((k) => `<button class="chip" data-kind="${esc(k)}">${esc(k)}</button>`).join('')}</div></div>
      <div class="mg-row"><b>Hull</b><div class="chips"><button class="chip" data-hull="">Usual</button>${Object.entries(HULLS).map(([k, v]) => `<button class="chip" data-hull="${k}">${esc(v.label)}</button>`).join('')}</div></div>
      <div class="mg-row"><b>Aboard</b><div class="dp-nums">${NUMBERS.map(([k, label, lo, hi]) => `<label>${esc(label)}<input type="number" data-num="${k}" min="${lo}" max="${hi}"></label>`).join('')}</div></div>
      <div class="mg-row"><b>Decks</b><div class="chips" data-list="decks"></div></div>
      <div class="mg-preview dp-preview"></div>
      <div class="mg-row mg-actions"><button class="btn ghost" data-act="reroll">↻ Another layout</button><span class="muted small mg-count"></span></div>
      <label class="mg-name">Ship name <input data-opt="name" maxlength="40" placeholder="Unnamed ship"></label>
      <label class="check"><input type="checkbox" data-opt="labels" checked> Write the room names on the floor</label>
      ${gm ? `<label class="check"><input type="checkbox" data-opt="fog" checked> Line-of-sight fog (walls block what players see)</label>
      <label class="check"><input type="checkbox" data-opt="notes" checked> Add a GM note listing what's aboard and on which deck (Notes ▸ Ships)</label>` : ''}
      <div class="dp-buttons">
        ${gm ? '<button class="btn" data-act="make">Make the scenes</button>' : ''}
        <button class="btn ghost" data-act="save">Save the pictures</button>
      </div>
      <p class="muted small">Not a ship? <a href="#" data-act="station">Draw a space station or a pirate base</a>.</p>
      <p class="muted small">One square is ${SQUARE_M} m and the bow points up. Each deck becomes its own scene, with walls and sliding doors; the stairs are in the same place on every deck. Outer airlock, cargo and bay doors start <b>locked</b> (you open them). Fuel tanks have no doors.${fromSheet ? ' Made from this sheet: the layout is remembered on it.' : ''}</p>
    </div>`;
  const body = w.body;
  const nameInput = body.querySelector('[data-opt="name"]');
  nameInput.value = st.input.name && st.input.name !== 'Unnamed ship' ? st.input.name : '';
  const fillNumbers = () => body.querySelectorAll('[data-num]').forEach((el) => { el.value = st.input[el.dataset.num] ?? 0; });

  const render = () => {
    st.input.name = nameInput.value.trim();
    st.plan = generateDeckPlan(st.input, { seed: st.seed, hull: st.hull || undefined });
    const { plan } = st;
    body.querySelectorAll('[data-kind]').forEach((b) => b.classList.toggle('on', b.dataset.kind === st.kind));
    body.querySelectorAll('[data-hull]').forEach((b) => b.classList.toggle('on', b.dataset.hull === st.hull));
    if (st.deck !== 'all' && st.deck >= plan.decks.length) st.deck = 'all';
    body.querySelector('[data-list="decks"]').innerHTML = `<button class="chip" data-deck="all">All</button>`
      + plan.decks.map((L, i) => `<button class="chip" data-deck="${i}">${esc(L.deckName)}</button>`).join('');
    body.querySelectorAll('[data-deck]').forEach((b) => {
      b.classList.toggle('on', String(st.deck) === b.dataset.deck);
      b.onclick = () => { st.deck = b.dataset.deck === 'all' ? 'all' : +b.dataset.deck; render(); };
    });
    // the preview: every deck side by side, or one bigger
    const box = body.querySelector('.dp-preview');
    box.innerHTML = '';
    const list = st.deck === 'all' ? plan.decks : [plan.decks[st.deck]];
    const width = Math.max(320, box.clientWidth || 660);
    const px = Math.max(6, Math.min(st.deck === 'all' ? 22 : 30, Math.floor(width / (list.length * list[0].cols + (list.length - 1)))));
    for (const L of list) {
      const cv = drawDeck(L, px, { labels: body.querySelector('[data-opt="labels"]').checked });
      cv.title = L.deckName;
      box.appendChild(cv);
    }
    box.style.gridTemplateColumns = `repeat(${list.length}, minmax(0, 1fr))`;
    const rooms = plan.decks.reduce((a, L) => a + L.rooms.filter((r) => !['corridor', 'fuel'].includes(r.role)).length, 0);
    const doors = plan.decks.reduce((a, L) => a + L.walls.filter((x) => x.kind === 'door').length, 0);
    body.querySelector('.mg-count').textContent = `${plan.spec.kind} · ${plan.spec.tons} tons · ${plan.decks.length} deck${plan.decks.length === 1 ? '' : 's'} · ${rooms} rooms · ${doors} doors · ${HULLS[plan.hull].label.toLowerCase()} hull`;
  };

  body.querySelectorAll('[data-kind]').forEach((b) => (b.onclick = () => { loadKind(b.dataset.kind); st.seed = newSeed(); st.hull = ''; fillNumbers(); render(); }));
  body.querySelectorAll('[data-hull]').forEach((b) => (b.onclick = () => { st.hull = b.dataset.hull; render(); }));
  body.querySelectorAll('[data-num]').forEach((el) => (el.onchange = () => {
    st.input[el.dataset.num] = +el.value || 0;
    render();
  }));
  nameInput.onchange = render;
  body.querySelector('[data-opt="labels"]').onchange = render;
  body.querySelector('[data-act="reroll"]').onclick = () => { st.seed = newSeed(); render(); };
  const keep = () => onKeep?.({ seed: st.seed, hull: st.hull });
  body.querySelector('[data-act="save"]').onclick = async () => {
    const labels = body.querySelector('[data-opt="labels"]').checked;
    for (const L of st.plan.decks) {
      const cv = drawDeck(L, P, { labels });
      const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(st.plan.name || 'ship').replace(/[^\w-]+/g, '-')}-${L.deckName.replace(/\s+/g, '-').toLowerCase()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    keep();
  };
  const make = body.querySelector('[data-act="make"]');
  if (make) make.onclick = async () => {
    make.disabled = true;
    try {
      await makeDeckScenes(st.plan, {
        labels: body.querySelector('[data-opt="labels"]').checked,
        fog: body.querySelector('[data-opt="fog"]').checked,
        notes: body.querySelector('[data-opt="notes"]').checked,
        progress: (t) => { make.textContent = t; },
      });
      keep();
      toast(`${st.plan.decks.length === 1 ? 'Scene' : `${st.plan.decks.length} scenes`} made. Double-click one in the scene bar when you want everyone there.`);
      w.close();
    } catch (err) {
      toast(err.message, true);
      make.disabled = false; make.textContent = 'Make the scenes';
    }
  };
  body.querySelector('[data-act="station"]').onclick = async (e) => {
    e.preventDefault();
    const { openStationPlan } = await import('./stationplan-ui.js');
    w.close(); openStationPlan();
  };
  fillNumbers();
  render();
  requestAnimationFrame(render); // once the window has its width, draw the preview to fit
}

/** Draw every deck full size, upload them, make a scene each (walls and doors in), then the GM's note. */
export async function makeDeckScenes(plan, { labels = true, fog = true, notes = true, notesOf = deckPlanNotes, progress = () => {} } = {}) {
  const ids = [];
  const decks = plan.decks || plan.levels; // a station's levels are drawn and built the same way
  for (const [i, L] of decks.entries()) {
    progress(`Drawing ${L.deckName.toLowerCase()} (${i + 1} of ${decks.length})…`);
    const canvas = drawDeck(L, P, { labels });
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/webp', 0.9));
    const type = blob.type || 'image/png'; // Safari can't make webp and hands back a png
    const file = new File([blob], `deck-${plan.seed}-${i + 1}.${type.split('/')[1]}`, { type });
    const url = await uploadImage(file);
    const px = (p) => [Math.round(p[0] * P), Math.round(p[1] * P)];
    const name = decks.length === 1 ? plan.name : `${plan.name}: ${L.deckName}`;
    const res = await call(socket, 'scene:build', {
      name: name.slice(0, 60), title: L.title,
      map: { image: url, width: canvas.width, height: canvas.height, gridSize: P, unitsPerSquare: SQUARE_M, unitName: 'm' },
      walls: L.walls.map((x) => ({ a: px(x.a), b: px(x.b), kind: x.kind, locked: !!x.locked, secret: !!x.secret, name: x.name })),
      devices: [],
      rooms: L.rooms.map((r) => ({ id: r.id, name: r.name, x: r.x, y: r.y, w: r.w, h: r.h })),
      fog: fog ? 'sight' : 'off',
      view: i === 0,
    });
    ids.push(res.id);
  }
  if (notes) await call(socket, 'notes:create-many', { notes: notesOf(plan) });
  return ids;
}
