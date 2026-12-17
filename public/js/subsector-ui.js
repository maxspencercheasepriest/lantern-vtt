// Traveller's own map generator: a subsector of star systems on a hex map (Scene bar → Subsector…, Traveller games).
// The layout comes from shared/subsector.js; this file draws it, shows a world when you click its hex, and makes the
// scene (and, if wanted, the GM's notes: an overview and one note per world).
import { store, call, toast, uploadImage, openWindow, esc } from './util.js';
import { DENSITIES, COLS, ROWS, generateSubsector, describeWorld, subsectorNotes } from '/shared/subsector.js';
import { tables as travTables } from '/shared/gmlib/traveller.js';
import { STATION_TYPES, stationFor } from '/shared/stationplan.js';
import { openStationPlan } from './stationplan-ui.js';
import { SUBSECTOR_LETTERS, secUrl, metadataUrl, universeUrl, sectorNames, subsectorNameFrom, fromSec } from '/shared/travellermap.js';

let socket;
export function initSubsector(s) { socket = s; }

const S3 = Math.sqrt(3);

/** Where things go for a hex radius R. */
export function geometry(R) {
  const M = Math.round(R * 0.6), top = Math.round(R * 1.1);
  const width = Math.round(2 * M + R * (1.5 * (COLS - 1) + 2));
  const height = Math.round(top + M + S3 * R * (ROWS + 0.5));
  const centre = (col, row) => [M + R + (col - 1) * 1.5 * R, top + (S3 / 2) * R + (row - 1) * S3 * R + (col % 2 === 0 ? (S3 / 2) * R : 0)];
  return { M, top, width, height, centre };
}

/** The hex under a point on the map, or null. */
export function hexAt(R, x, y) {
  const g = geometry(R);
  let best = null, bd = Infinity;
  for (let col = 1; col <= COLS; col++) for (let row = 1; row <= ROWS; row++) {
    const [cx, cy] = g.centre(col, row), d = (cx - x) ** 2 + (cy - y) ** 2;
    if (d < bd) { bd = d; best = { col, row }; }
  }
  return bd <= (R * 0.95) ** 2 ? best : null;
}

function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

const PORT_COLOURS = { A: '#9fe6a0', B: '#b7e3ff', C: '#e8e2c8', D: '#d9b98a', E: '#c99a7a', X: '#9a8f8f' };

/**
 * Draw a subsector. `gm` adds what only the referee should see (pirate havens); `pick` rings one hex.
 */
export function drawSubsector(sub, R, { gm = false, pick = null, canvas } = {}) {
  const g = geometry(R);
  const cv = canvas || document.createElement('canvas');
  cv.width = g.width; cv.height = g.height;
  const c = cv.getContext('2d');
  // deep space with a scatter of stars
  const bg = c.createRadialGradient(g.width * 0.4, g.height * 0.35, 0, g.width / 2, g.height / 2, g.height * 0.8);
  bg.addColorStop(0, '#13213b'); bg.addColorStop(1, '#05070d');
  c.fillStyle = bg; c.fillRect(0, 0, g.width, g.height);
  const rnd = seeded(sub.seed);
  for (let i = 0; i < 420; i++) {
    c.globalAlpha = 0.15 + rnd() * 0.6;
    c.fillStyle = rnd() < 0.15 ? '#ffd9a8' : '#dfe8ff';
    c.fillRect(rnd() * g.width, rnd() * g.height, rnd() < 0.9 ? 1 : 2, rnd() < 0.9 ? 1 : 2);
  }
  c.globalAlpha = 1;
  const font = (px, weight = 400) => `${weight} ${Math.round(px)}px "Segoe UI", system-ui, sans-serif`;
  // title
  c.fillStyle = '#e9eefc'; c.font = font(R * 0.46, 700); c.textAlign = 'left'; c.textBaseline = 'middle';
  c.fillText(sub.name.toUpperCase(), g.M, g.top * 0.48);
  c.fillStyle = '#8b97b5'; c.font = font(R * 0.2); c.textAlign = 'right';
  c.fillText(`Subsector · ${sub.worlds.length} worlds · 1 hex = 1 parsec`, g.width - g.M, g.top * 0.5);

  // hex grid
  const hexPath = (cx, cy, r = R) => {
    c.beginPath();
    for (let k = 0; k < 6; k++) { const a = (Math.PI / 3) * k; c[k ? 'lineTo' : 'moveTo'](cx + r * Math.cos(a), cy + r * Math.sin(a)); }
    c.closePath();
  };
  c.lineWidth = Math.max(1, R / 40); c.strokeStyle = 'rgba(140,170,230,0.35)';
  for (let col = 1; col <= COLS; col++) for (let row = 1; row <= ROWS; row++) { const [x, y] = g.centre(col, row); hexPath(x, y); c.stroke(); }
  c.textAlign = 'center'; c.font = font(R * 0.15); c.fillStyle = 'rgba(160,180,220,0.55)';
  for (let col = 1; col <= COLS; col++) for (let row = 1; row <= ROWS; row++) {
    const [x, y] = g.centre(col, row);
    c.fillText(`${String(col).padStart(2, '0')}${String(row).padStart(2, '0')}`, x, y - R * 0.68);
  }

  const at = Object.fromEntries(sub.worlds.map((w) => [w.hex, w]));
  // trade routes under the worlds
  c.strokeStyle = 'rgba(120,200,255,0.35)'; c.lineWidth = Math.max(2, R / 14); c.lineCap = 'round';
  for (const [a, b] of sub.routes) {
    const [x1, y1] = g.centre(at[a].col, at[a].row), [x2, y2] = g.centre(at[b].col, at[b].row);
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  }

  for (const w of sub.worlds) {
    const [x, y] = g.centre(w.col, w.row);
    // travel zones: a ring round the hex
    if (w.zone) {
      c.strokeStyle = w.zone === 'R' ? '#ff4d4d' : '#ffb43b'; c.lineWidth = Math.max(2, R / 18);
      c.setLineDash(w.zone === 'R' ? [] : [R / 8, R / 12]);
      c.beginPath(); c.arc(x, y, R * 0.76, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    }
    // the world itself
    const wr = R * (0.1 + Math.min(10, w.size) * 0.011);
    if (w.size === 0) {
      c.fillStyle = '#b9a98f';
      for (let k = 0; k < 7; k++) { const a = k * 0.9; c.beginPath(); c.arc(x + Math.cos(a) * R * 0.13, y + Math.sin(a) * R * 0.09, R * 0.03, 0, Math.PI * 2); c.fill(); }
    } else {
      const wet = w.hydro > 0 && w.atm >= 2;
      const grad = c.createRadialGradient(x - wr * 0.35, y - wr * 0.35, wr * 0.1, x, y, wr);
      grad.addColorStop(0, wet ? '#7fc4ff' : w.atm >= 10 ? '#d9c36a' : '#d8b48a');
      grad.addColorStop(1, wet ? '#1d4f8f' : w.atm >= 10 ? '#6b5a1e' : '#6b4a2e');
      c.fillStyle = grad; c.beginPath(); c.arc(x, y, wr, 0, Math.PI * 2); c.fill();
      if (w.atm <= 1 && w.hydro > 0) { c.fillStyle = '#f2f8ff'; c.beginPath(); c.arc(x, y - wr * 0.7, wr * 0.45, 0, Math.PI * 2); c.fill(); }
    }
    // starport letter above, gas giant top right, bases on the left
    c.fillStyle = PORT_COLOURS[w.starport]; c.font = font(R * 0.24, 700); c.textAlign = 'center';
    c.fillText(w.starport, x, y - R * 0.36);
    if (w.gasGiant) { c.fillStyle = '#e0a96d'; c.beginPath(); c.arc(x + R * 0.42, y - R * 0.34, R * 0.06, 0, Math.PI * 2); c.fill(); }
    const bases = w.bases.filter((b) => b !== 'P' || gm);
    bases.forEach((b, i) => {
      const bx = x - R * 0.44, by = y - R * 0.34 + i * R * 0.24;
      c.fillStyle = b === 'N' ? '#ffd84d' : b === 'S' ? '#7fe0c0' : '#ff6b6b';
      if (b === 'N') star(c, bx, by, R * 0.09);
      else if (b === 'S') { c.beginPath(); c.moveTo(bx, by - R * 0.08); c.lineTo(bx + R * 0.08, by + R * 0.06); c.lineTo(bx - R * 0.08, by + R * 0.06); c.closePath(); c.fill(); }
      else { c.beginPath(); c.moveTo(bx, by - R * 0.08); c.lineTo(bx + R * 0.07, by); c.lineTo(bx, by + R * 0.08); c.lineTo(bx - R * 0.07, by); c.closePath(); c.fill(); }
    });
    // name (capitals for a world of billions) and UWP
    c.fillStyle = '#f1f4ff'; c.font = font(R * 0.19, w.pop >= 9 ? 700 : 500);
    c.fillText(w.pop >= 9 ? w.name.toUpperCase() : w.name, x, y + R * 0.36, R * 1.5);
    c.fillStyle = '#9fb0d6'; c.font = font(R * 0.15);
    c.fillText(w.uwp, x, y + R * 0.58);
  }
  if (pick) {
    const [x, y] = g.centre(pick.col, pick.row);
    c.strokeStyle = '#ffd48a'; c.lineWidth = Math.max(2, R / 14); hexPath(x, y, R * 0.94); c.stroke();
  }
  return cv;
}

function star(c, x, y, r) {
  c.beginPath();
  for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (Math.PI / 5) * k, rr = k % 2 ? r * 0.45 : r; c[k ? 'lineTo' : 'moveTo'](x + rr * Math.cos(a), y + rr * Math.sin(a)); }
  c.closePath(); c.fill();
}

const QUIRKS = (travTables.find((t) => t.name === 'World quirk')?.rows || []).map((x) => (typeof x === 'string' ? x : x[1]));
const newSeed = () => Math.floor(Math.random() * 2 ** 31);
const R_PREVIEW = 30, R_MAP = 80;

export function openSubsector() {
  const w = openWindow('subsector', { title: 'Generate a subsector', width: 760, height: 760 });
  if (w.existed) return;
  const st = { density: 'standard', seed: newSeed(), name: '', sub: null, pick: null };
  w.body.innerHTML = `
    <div class="mapgen subsector">
      <div class="mg-row"><b>Stars</b><div class="chips">${Object.entries(DENSITIES).map(([k, v]) => `<button class="chip" data-density="${k}">${esc(v.label)}</button>`).join('')}</div></div>
      <div class="mg-row"><b>Or real</b><div class="ss-tm">
        <input data-tm="sector" list="ss-sectors" placeholder="Sector, e.g. Spinward Marches" maxlength="60">
        <select data-tm="letter" title="Subsector">${SUBSECTOR_LETTERS.map((l) => `<option>${l}</option>`).join('')}</select>
        <button class="btn ghost" data-act="tm">Load from Traveller Map</button>
        <datalist id="ss-sectors"></datalist>
      </div></div>
      <div class="ss-main">
        <div class="mg-preview"><canvas></canvas></div>
        <div class="ss-world"></div>
      </div>
      <div class="mg-row mg-actions"><button class="btn ghost" data-act="reroll">↻ Another one</button><span class="muted small mg-count"></span></div>
      <p class="muted small ss-source" hidden>Worlds from <a href="https://travellermap.com" target="_blank" rel="noopener">Traveller Map</a>, fetched just now for this game. The map art and trade routes are Lantern's own.</p>
      <label class="mg-name">Subsector name <input data-opt="name" maxlength="60"></label>
      <label class="check"><input type="checkbox" data-opt="notes" checked> Add GM notes: an overview with every world's UWP, and a note for each world (Notes ▸ Subsectors)</label>
      <label class="check"><input type="checkbox" data-opt="pirates"> Show pirate havens on the players' map</label>
      <button class="btn" data-act="make">Make the scene</button>
      <p class="muted small">Click a hex to see its world. Letters above each world are starports (A best, X none); <span style="color:#ffd84d">★</span> naval base, <span style="color:#7fe0c0">▲</span> scout base, <span style="color:#ff6b6b">◆</span> pirate haven (only you see these unless you tick the box); a small orange dot is a gas giant. A world's panel has buttons to draw its station, or its pirate base. Rings: <span style="color:#ffb43b">amber</span> and <span style="color:#ff4d4d">red</span> travel zones. Blue lines are trade routes.</p>
    </div>`;
  const body = w.body;
  const cv = body.querySelector('canvas');
  const nameInput = body.querySelector('[data-opt="name"]');
  const showWorld = () => {
    const box = body.querySelector('.ss-world');
    const hex = st.pick && `${String(st.pick.col).padStart(2, '0')}${String(st.pick.row).padStart(2, '0')}`;
    const wd = hex && st.sub.worlds.find((x) => x.hex === hex);
    if (!st.pick) { box.innerHTML = '<p class="muted small">Click a hex on the map to see the world there.</p>'; return; }
    if (!wd) { box.innerHTML = `<h4>Hex ${esc(hex)}</h4><p class="muted small">Empty space: no star system here.</p>`; return; }
    const stn = wd.starport !== 'X' && wd.starport !== 'E' ? stationFor(wd) : null;
    box.innerHTML = `<h4>${esc(wd.name)} <span class="muted small">${esc(hex)}</span></h4><div class="mono ss-uwp">${esc(wd.uwp)}</div>
      <dl>${describeWorld(wd).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      <div class="ss-plans">${stn ? `<button class="btn ghost small" data-plan="station">🛰 ${esc(STATION_TYPES[stn.type].label)} plans…</button>` : ''}
      ${wd.bases.includes('P') ? '<button class="btn ghost small" data-plan="pirate">☠ Pirate base plans…</button>' : ''}</div>`;
    // the same world always gets the same station: the seed comes from the subsector's and the hex
    const seed = ((st.sub.seed || 1) * 31 + Number(hex)) >>> 0;
    box.querySelector('[data-plan="station"]')?.addEventListener('click', () => openStationPlan({ ...stn, seed }));
    box.querySelector('[data-plan="pirate"]')?.addEventListener('click', () => openStationPlan({ type: 'pirate', size: wd.pop >= 6 ? 'large' : wd.pop >= 3 ? 'standard' : 'small', name: `${wd.name} pirate base`, seed: seed ^ 0x51 }));
  };
  const render = (fresh) => {
    if (fresh) { st.sub = generateSubsector({ seed: st.seed, density: st.density }); nameInput.value = st.sub.name; st.pick = null; }
    body.querySelector('.ss-source').hidden = !st.sub.source;
    st.sub.name = nameInput.value.trim() || st.sub.name;
    drawSubsector(st.sub, R_PREVIEW, { gm: true, pick: st.pick, canvas: cv });
    body.querySelectorAll('[data-density]').forEach((b) => b.classList.toggle('on', b.dataset.density === st.density));
    const s = st.sub;
    body.querySelector('.mg-count').textContent = `${s.worlds.length} worlds · ${s.worlds.filter((x) => x.starport === 'A' || x.starport === 'B').length} good starports · ${s.routes.length} trade routes`;
    showWorld();
  };
  cv.onclick = (e) => {
    const box = cv.getBoundingClientRect();
    const x = (e.clientX - box.left) * (cv.width / box.width), y = (e.clientY - box.top) * (cv.height / box.height);
    st.pick = hexAt(R_PREVIEW, x, y);
    render(false);
  };
  nameInput.oninput = () => render(false);
  body.querySelectorAll('[data-density]').forEach((b) => (b.onclick = () => { st.density = b.dataset.density; st.seed = newSeed(); render(true); }));
  // a real subsector from Traveller Map: asked for by this browser, only when the GM presses Load
  const tmBtn = body.querySelector('[data-act="tm"]');
  // the list of sectors is only fetched once the GM starts typing one
  body.querySelector('[data-tm="sector"]').addEventListener('focus', () => {
    fetch(universeUrl()).then((r) => (r.ok ? r.json() : null)).then((u) => {
      body.querySelector('#ss-sectors').innerHTML = sectorNames(u).map((n) => `<option value="${esc(n)}">`).join('');
    }).catch(() => { /* offline: the GM can still type a name */ });
  }, { once: true });
  tmBtn.onclick = async () => {
    const sector = body.querySelector('[data-tm="sector"]').value.trim();
    const letter = body.querySelector('[data-tm="letter"]').value;
    if (!sector) return toast('Type a sector name first, e.g. Spinward Marches', true);
    tmBtn.disabled = true; tmBtn.textContent = 'Loading…';
    try {
      st.sub = await loadFromTravellerMap(sector, letter);
      nameInput.value = st.sub.name; st.pick = null;
      render(false);
      toast(`${st.sub.name}: ${st.sub.worlds.length} worlds from Traveller Map`);
    } catch (err) {
      toast(err.message, true);
    } finally { tmBtn.disabled = false; tmBtn.textContent = 'Load from Traveller Map'; }
  };
  body.querySelector('[data-act="reroll"]').onclick = () => { st.seed = newSeed(); render(true); };
  body.querySelector('[data-act="make"]').onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true; btn.textContent = 'Drawing the map…';
    try {
      st.sub.name = nameInput.value.trim() || st.sub.name;
      await makeSubsectorScene(st.sub, {
        notes: body.querySelector('[data-opt="notes"]').checked,
        pirates: body.querySelector('[data-opt="pirates"]').checked,
      });
      toast('Subsector made. Double-click it in the scene bar when you want everyone there.');
      w.close();
    } catch (err) {
      toast(err.message, true);
      btn.disabled = false; btn.textContent = 'Make the scene';
    }
  };
  render(true);
}

/** Draw the subsector full size, upload it, make the scene, and add the notes. */
export async function makeSubsectorScene(sub, { notes = true, pirates = false } = {}) {
  const canvas = drawSubsector(sub, R_MAP, { gm: pirates });
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/webp', 0.92));
  const type = blob.type || 'image/png';
  const file = new File([blob], `subsector-${sub.seed}.${type.split('/')[1]}`, { type });
  const url = await uploadImage(file);
  const res = await call(socket, 'scene:build', {
    name: `${sub.name} subsector`.slice(0, 60),
    // one grid square = one hex's height = 1 parsec, so the ruler reads close to parsecs
    map: { image: url, width: canvas.width, height: canvas.height, gridSize: Math.round(S3 * R_MAP), showGrid: false, unitsPerSquare: 1, unitName: 'pc' },
    walls: [], devices: [], rooms: [], fog: 'off',
  });
  // made-up quirks only on made-up worlds
  if (notes) await call(socket, 'notes:create-many', { notes: subsectorNotes(sub, { quirks: sub.source ? [] : QUIRKS }) });
  return res.id;
}

/** Ask Traveller Map for one subsector of a sector (and its name), as a Lantern subsector. */
export async function loadFromTravellerMap(sector, letter, fetchImpl = fetch) {
  let res;
  try { res = await fetchImpl(secUrl(sector, letter)); } catch { throw new Error('Couldn’t reach Traveller Map. Check this computer is online, then try again.'); }
  if (res.status === 404 || res.status === 400) throw new Error(`Traveller Map doesn’t know a sector called “${sector}”. Pick one from the list.`);
  if (!res.ok) throw new Error(`Traveller Map answered ${res.status}. Try again in a minute.`);
  const text = await res.text();
  let name = '';
  try { const m = await fetchImpl(metadataUrl(sector)); if (m.ok) name = subsectorNameFrom(await m.json(), letter); } catch { /* the letter will do */ }
  const sub = fromSec(text, { sector, letter, name });
  if (!sub.worlds.length) throw new Error(`Subsector ${letter} of ${sector} has no worlds on Traveller Map`);
  return sub;
}

export const isTraveller = () => store.settings?.ruleset === 'traveller';
