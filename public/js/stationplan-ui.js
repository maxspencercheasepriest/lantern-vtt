// Traveller space stations and pirate bases: the window (Scene bar → Station…, a world's buttons in the subsector
// generator, or the deck plan window's link). The plans come from shared/stationplan.js and are drawn by
// deckplan-draw.js; the GM makes one scene per level (walls, doors, secret doors) and a note, as with deck plans.
import { store, toast, openWindow, esc } from './util.js';
import { STATION_TYPES, SIZES, SQUARE_M, generateStation, stationNotes } from '/shared/stationplan.js';
import { drawDeck } from './deckplan-draw.js';
import { makeDeckScenes } from './deckplan-ui.js';

const P = 70;
const newSeed = () => Math.floor(Math.random() * 2 ** 31);

/**
 * Open the window. `type`: highport / orbital / naval / scout / pirate; `size`: small / standard / large; `name`; `seed`
 * (the subsector passes one made from its own seed and the world's hex, so a world always gets the same station).
 */
export function openStationPlan({ type = 'highport', size = 'standard', name = '', seed } = {}) {
  const w = openWindow('stationplan', { title: 'Stations and pirate bases', width: 720, height: 800 });
  const st = { type: STATION_TYPES[type] ? type : 'highport', size: SIZES[size] ? size : 'standard', seed: seed ?? newSeed(), plan: null, level: 'all' };
  const gm = !!store.isGM;
  w.body.innerHTML = `
    <div class="mapgen deckplan stationplan">
      <div class="mg-row"><b>Kind</b><div class="chips">${Object.entries(STATION_TYPES).map(([k, v]) => `<button class="chip" data-type="${k}" title="${esc(v.blurb)}">${esc(v.label)}</button>`).join('')}</div></div>
      <div class="mg-row"><b>Size</b><div class="chips">${Object.entries(SIZES).map(([k, v]) => `<button class="chip" data-size="${k}">${esc(v.label)}</button>`).join('')}</div></div>
      <div class="mg-row"><b>Levels</b><div class="chips" data-list="levels"></div></div>
      <div class="mg-preview dp-preview"></div>
      <div class="mg-row mg-actions"><button class="btn ghost" data-act="reroll">↻ Another layout</button><span class="muted small mg-count"></span></div>
      <p class="muted small sp-blurb"></p>
      <label class="mg-name">Name <input data-opt="name" maxlength="40"></label>
      <label class="check"><input type="checkbox" data-opt="labels" checked> Write the room names on the floor</label>
      ${gm ? `<label class="check"><input type="checkbox" data-opt="fog" checked> Line-of-sight fog (walls block what players see)</label>
      <label class="check"><input type="checkbox" data-opt="notes" checked> Add a GM note: every room by level, and for a pirate base its crew, ships, loot and ways in</label>` : ''}
      <div class="dp-buttons">
        ${gm ? '<button class="btn" data-act="make">Make the scenes</button>' : ''}
        <button class="btn ghost" data-act="save">Save the pictures</button>
      </div>
      <p class="muted small">One square is ${SQUARE_M} m, north up. Each level becomes its own scene with walls and sliding doors; the lift is in the same place on every level of a station. Airlock, bay, cargo and hangar doors start <b>locked</b> (you open them). A pirate base's bolt hole is behind a <b>secret</b> door: players see it only once you open it.</p>
    </div>`;
  const body = w.body;
  const nameInput = body.querySelector('[data-opt="name"]');
  nameInput.value = name;
  const labels = () => body.querySelector('[data-opt="labels"]').checked;

  const render = () => {
    st.plan = generateStation({ type: st.type, size: st.size, seed: st.seed, name: nameInput.value.trim() });
    const { plan } = st;
    body.querySelectorAll('[data-type]').forEach((b) => b.classList.toggle('on', b.dataset.type === st.type));
    body.querySelectorAll('[data-size]').forEach((b) => b.classList.toggle('on', b.dataset.size === st.size));
    if (st.level !== 'all' && st.level >= plan.levels.length) st.level = 'all';
    const lv = body.querySelector('[data-list="levels"]');
    lv.innerHTML = (plan.levels.length > 1 ? '<button class="chip" data-level="all">All</button>' : '')
      + plan.levels.map((L, i) => `<button class="chip" data-level="${i}">${esc(L.deckName)}</button>`).join('');
    lv.querySelectorAll('[data-level]').forEach((b) => {
      b.classList.toggle('on', String(st.level) === b.dataset.level || plan.levels.length === 1);
      b.onclick = () => { st.level = b.dataset.level === 'all' ? 'all' : +b.dataset.level; render(); };
    });
    const box = body.querySelector('.dp-preview');
    box.innerHTML = '';
    const list = st.level === 'all' ? plan.levels : [plan.levels[st.level]];
    const width = Math.max(320, box.clientWidth || 660);
    const px = Math.max(4, Math.min(16, Math.floor(width / (list.length * list[0].cols + (list.length - 1)))));
    for (const L of list) {
      const cv = drawDeck(L, px, { labels: labels() });
      cv.title = L.deckName;
      box.appendChild(cv);
    }
    box.style.gridTemplateColumns = `repeat(${list.length}, minmax(0, 1fr))`;
    const rooms = plan.rooms.filter((r) => r.role !== 'fuel').length;
    const doors = plan.levels.reduce((a, L) => a + L.walls.filter((x) => x.kind === 'door').length, 0);
    body.querySelector('.mg-count').textContent = `${plan.kind} · ${plan.levels.length} level${plan.levels.length === 1 ? '' : 's'} · ${rooms} rooms · ${doors} doors`;
    body.querySelector('.sp-blurb').textContent = STATION_TYPES[st.type].blurb
      + (plan.type === 'pirate' ? ` About ${plan.crew.count} pirates under ${plan.crew.captain}.` : plan.ships.length ? ` Docked: ${plan.ships.join(', ')}.` : '');
  };

  body.querySelectorAll('[data-type]').forEach((b) => (b.onclick = () => {
    const wasDefault = !nameInput.value.trim() || nameInput.value.trim() === STATION_TYPES[st.type].label;
    st.type = b.dataset.type; st.seed = newSeed();
    if (wasDefault) nameInput.value = '';
    render();
  }));
  body.querySelectorAll('[data-size]').forEach((b) => (b.onclick = () => { st.size = b.dataset.size; render(); }));
  nameInput.onchange = render;
  body.querySelector('[data-opt="labels"]').onchange = render;
  body.querySelector('[data-act="reroll"]').onclick = () => { st.seed = newSeed(); render(); };
  body.querySelector('[data-act="save"]').onclick = async () => {
    for (const L of st.plan.levels) {
      const cv = drawDeck(L, P, { labels: labels() });
      const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(st.plan.name || 'station').replace(/[^\w-]+/g, '-')}-${L.deckName.replace(/\s+/g, '-').toLowerCase()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
  };
  const make = body.querySelector('[data-act="make"]');
  if (make) make.onclick = async () => {
    make.disabled = true;
    try {
      await makeDeckScenes(st.plan, {
        labels: labels(),
        fog: body.querySelector('[data-opt="fog"]').checked,
        notes: body.querySelector('[data-opt="notes"]').checked,
        notesOf: stationNotes,
        progress: (t) => { make.textContent = t; },
      });
      const n = st.plan.levels.length;
      toast(`${n === 1 ? 'Scene' : `${n} scenes`} made. Double-click one in the scene bar when you want everyone there.`);
      w.close();
    } catch (err) {
      toast(err.message, true);
      make.disabled = false; make.textContent = 'Make the scenes';
    }
  };
  render();
  requestAnimationFrame(render);
}
