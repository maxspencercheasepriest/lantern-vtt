// GM cues: one key combo (keyboard, macro pad, stream controller) runs a few things at once — pick and play
// music, switch ambience, fire a sound effect, set the Hue lights and a colour glow on everyone's screen.
// The server runs the cue (cue:run), so it's the same however it was triggered. Also: the mood glow every player
// sees on the map, and the Hue set-up. Shared rules (combos, actions, looks) live in shared/cues.js.
import { $, $$, esc, store, call, toast, openWindow, getWindow } from './util.js';
import { connectRequests } from './connect.js';
import { ACTIONS, FX, LOOKS, comboOf, comboLabel, clashOf, worksWhileTyping, cleanCue } from '../../shared/cues.js';

let socket;
let cues = [];
let lights = { paired: false, found: [], lights: [] };
let audio = { tracks: [] };
let recording = null; // (combo) => void while the editor is listening for a key
const mac = /Mac|iP(hone|ad|od)/.test(navigator.platform || navigator.userAgent);
const label = (combo) => comboLabel(combo, { mac });

export function initCues(s) {
  socket = s;
  socket.on('cues', (list) => { cues = Array.isArray(list) ? list : []; renderButtons(); renderList(); });
  socket.on('lights', (st) => { lights = st || lights; renderLights(); });
  socket.on('audio', (a) => { audio = a || audio; });
  socket.on('mood', setMood);
  socket.on('mood:flash', (f) => flashScreen(f?.color));
  addEventListener('keydown', onKey, { capture: true });
  $('#audio-cues')?.addEventListener('click', openCues);
  $('#cue-buttons')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-run]');
    if (b) run(b.dataset.run);
  });
}

// ---------- running ----------
async function run(id, actions) {
  try {
    const res = await call(socket, 'cue:run', id ? { id } : { actions });
    const c = cues.find((x) => x.id === id);
    if (res?.misses?.length) toast(res.misses.join(' · '), true);
    else if (c) toast(`▶ ${c.name}`);
  } catch (e) { toast(e.message, true); }
}

function onKey(e) {
  if (e.repeat) return;
  const combo = comboOf(e);
  if (!combo) return;
  if (recording) { // the editor is waiting for a key: take it, whatever it is
    e.preventDefault(); e.stopImmediatePropagation();
    if (combo === 'Escape') recording(null);
    else if (combo === 'Backspace' || combo === 'Delete') recording('');
    else recording(combo);
    return;
  }
  if (!store.isGM) return;
  const cue = cues.find((c) => c.keys === combo);
  if (!cue) return;
  const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
  if (typing && !worksWhileTyping(combo)) return;
  e.preventDefault();
  e.stopImmediatePropagation(); // so the map's own keys (and the browser) don't act on it too
  run(cue.id);
}

// ---------- the Audio tab's cue buttons (handy on a touch screen) ----------
function renderButtons() {
  const box = $('#cue-buttons');
  if (!box) return;
  box.innerHTML = cues.length
    ? cues.map((c) => `<button class="btn cue-btn" data-run="${esc(c.id)}" title="${esc(c.keys ? label(c.keys) : 'No key yet')}">${esc(c.name)}${c.keys ? `<kbd>${esc(label(c.keys))}</kbd>` : ''}</button>`).join('')
    : '<span class="muted small">No cues yet. A cue is one key that changes the music, the sounds and the lights together.</span>';
}

// ---------- the window: list, editor, lights ----------
function openCues() {
  if (!store.isGM) return;
  const w = openWindow('cues', { title: 'Shortcuts & lights', width: 560, height: 660 });
  if (w.existed) return;
  w.body.classList.add('cues-win');
  w.body.innerHTML = `
    <div class="cue-tabs row"><button class="btn small on" data-tab="list">Cues</button><button class="btn small" data-tab="lights">Hue lights</button></div>
    <section data-pane="list">
      <p class="muted small">Give each cue a key combo. Macro pads and stream controllers work too: set their buttons to send a key combo (F13–F24 are ideal, as they never type anything), then record it here. Keys only work while Lantern is the active window.</p>
      <ul class="cue-list"></ul>
      <div class="row"><button class="btn primary" data-act="new">+ New cue</button><button class="btn ghost" data-act="starter" title="Adds a few ready-made cues for your tracks and lights">Add starter cues</button></div>
    </section>
    <section data-pane="lights" hidden><div class="lights-box"></div></section>
    <section data-pane="edit" hidden></section>`;
  w.body.addEventListener('click', onWinClick);
  renderList();
  renderLights();
  call(socket, 'lights:status', {}).then((st) => { lights = st; renderLights(); }).catch(() => {});
}

function pane(name) {
  const w = getWindow('cues');
  if (!w) return;
  for (const p of $$('[data-pane]', w.body)) p.hidden = p.dataset.pane !== name;
  for (const b of $$('.cue-tabs [data-tab]', w.body)) b.classList.toggle('on', b.dataset.tab === name);
  $('.cue-tabs', w.body).hidden = name === 'edit';
}

const trackName = (id) => audio.tracks?.find((t) => t.id === id)?.name;
function actionText(a) {
  const def = ACTIONS[a.type];
  if (!def) return '';
  if (def.track) return `${def.label}: ${trackName(a.track) || '(track gone)'}`;
  if (def.look) return `Lights: <span class="swatch" style="background:${esc(a.color)}"></span>${a.bri}% · ${esc(FX[a.fx])}${a.screen ? ' · screens' : ''}`;
  if (def.request) return `Connect: ${esc(connectRequests().find((r) => r.id === a.request)?.name || '(request gone)')}`;
  if (def.flash) return `Flash <span class="swatch" style="background:${esc(a.color)}"></span>`;
  return def.label;
}

function renderList() {
  const ul = $('.cues-win .cue-list');
  if (!ul) return;
  ul.innerHTML = cues.length ? cues.map((c) => `
    <li data-cue="${esc(c.id)}">
      <div class="cue-head"><strong>${esc(c.name)}</strong>${c.keys ? `<kbd>${esc(label(c.keys))}</kbd>` : '<span class="muted small">no key</span>'}
        <span class="grow"></span>
        <button class="iconbtn" data-act="run" title="Run it now">▶</button>
        <button class="iconbtn" data-act="up" title="Move up">↑</button>
        <button class="iconbtn" data-act="edit" title="Change">✎</button>
        <button class="iconbtn" data-act="del" title="Delete">🗑</button></div>
      <div class="muted small">${c.actions.map(actionText).join(' → ') || 'Does nothing yet'}</div>
    </li>`).join('') : '<li class="muted small">No cues yet.</li>';
}

async function onWinClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.tab) { pane(b.dataset.tab); return; }
  const id = b.closest('[data-cue]')?.dataset.cue;
  const act = b.dataset.act;
  try {
    if (act === 'new') edit({ name: '', keys: '', actions: [{ type: 'music.play', track: '' }] });
    else if (act === 'edit') edit(structuredClone(cues.find((c) => c.id === id)));
    else if (act === 'run') run(id);
    else if (act === 'up') {
      const ids = cues.map((c) => c.id);
      const i = ids.indexOf(id);
      if (i > 0) { [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; await call(socket, 'cues:order', { ids }); }
    } else if (act === 'del') {
      if (confirm(`Delete the cue "${cues.find((c) => c.id === id)?.name}"?`)) await call(socket, 'cues:delete', { id });
    } else if (act === 'starter') await addStarters();
    else if (lightActs[act]) await lightActs[act](b);
  } catch (er) { toast(er.message, true); }
}

/** A few useful cues to start from: F13 onwards (macro pads) and Ctrl+Alt+number on a keyboard. */
async function addStarters() {
  const music = (audio.tracks || []).filter((t) => t.kind === 'music');
  const used = new Set(cues.map((c) => c.keys));
  const free = (k) => (used.has(k) ? '' : k);
  const list = [
    { name: 'Play / pause', keys: free('Ctrl+Alt+KeyP'), actions: [{ type: 'music.toggle' }] },
    { name: 'Next track', keys: free('Ctrl+Alt+KeyN'), actions: [{ type: 'music.next' }] },
    { name: 'Calm', keys: free('Ctrl+Alt+Digit1'), actions: [...(music[0] ? [{ type: 'music.play', track: music[0].id }] : []), { type: 'lights.look', ...LOOKS[1], fade: 3, screen: true }] },
    { name: 'Combat!', keys: free('Ctrl+Alt+Digit2'), actions: [...(music[1] ? [{ type: 'music.play', track: music[1].id }] : []), { type: 'lights.flash', color: '#ffffff', screen: true }, { type: 'lights.look', ...LOOKS[6], fade: 0.5, screen: true }] },
    { name: 'Dread', keys: free('Ctrl+Alt+Digit3'), actions: [{ type: 'lights.look', ...LOOKS[4], fade: 4, screen: true }] },
    { name: 'Lightning', keys: free('Ctrl+Alt+KeyL'), actions: [{ type: 'lights.flash', color: '#e8f0ff', screen: true }] },
    { name: 'Lights back to normal', keys: free('Ctrl+Alt+Digit0'), actions: [{ type: 'lights.look', ...LOOKS[2], fade: 2, screen: false }, { type: 'lights.clear' }] },
    { name: 'Silence', keys: free('Ctrl+Alt+KeyS'), actions: [{ type: 'audio.stop' }] },
  ];
  const have = new Set(cues.map((c) => c.name));
  const fresh = list.filter((c) => !have.has(c.name));
  for (const cue of fresh) await call(socket, 'cues:save', { cue });
  toast(fresh.length ? `Added ${fresh.length} cues — change them to suit` : 'You have the starter cues already');
}

// ---------- editor ----------
let draft = null;
function edit(cue) {
  draft = cue;
  const w = getWindow('cues');
  const box = $('[data-pane="edit"]', w.body);
  box.innerHTML = `
    <label>Name <input class="ce-name" maxlength="60" placeholder="e.g. Tavern brawl"></label>
    <div class="row ce-keys"><span>Key</span><kbd class="ce-combo"></kbd>
      <button class="btn small" data-ed="record">Record key…</button><button class="btn small ghost" data-ed="clear-key">No key</button></div>
    <p class="ce-clash small" hidden></p>
    <h4>Does, in order</h4>
    <ol class="ce-actions"></ol>
    <div class="row"><button class="btn small" data-ed="add">+ Add</button></div>
    <div class="row ce-foot"><button class="btn ghost" data-ed="try">▶ Try</button><span class="grow"></span>
      <button class="btn ghost" data-ed="cancel">Cancel</button><button class="btn primary" data-ed="save">Save</button></div>`;
  $('.ce-name', box).value = cue.name || '';
  $('.ce-name', box).oninput = (e) => { draft.name = e.target.value; };
  box.onclick = onEditClick;
  box.oninput = onEditInput;
  box.onchange = onEditInput;
  renderKey();
  renderActions();
  pane('edit');
  $('.ce-name', box).focus();
}

function renderKey() {
  const box = $('.cues-win [data-pane="edit"]');
  if (!box) return;
  $('.ce-combo', box).textContent = draft.keys ? label(draft.keys) : 'none';
  const clash = clashOf(draft.keys);
  const other = cues.find((c) => c.keys && c.keys === draft.keys && c.id !== draft.id);
  const msg = [clash && `This takes over ${clash}.`, other && `“${other.name}” uses this key now; saving moves it here.`].filter(Boolean).join(' ');
  $('.ce-clash', box).hidden = !msg;
  $('.ce-clash', box).textContent = msg;
}

const tracksOf = (kind) => (audio.tracks || []).filter((t) => t.kind === kind);
function actionRow(a, i) {
  const def = ACTIONS[a.type];
  const groups = {};
  for (const [k, v] of Object.entries(ACTIONS)) (groups[v.group] ||= []).push(`<option value="${k}" ${k === a.type ? 'selected' : ''}>${esc(v.label)}</option>`);
  let extra = '';
  if (def.track) {
    const list = tracksOf(def.track);
    extra = list.length
      ? `<select data-f="track">${list.map((t) => `<option value="${esc(t.id)}" ${t.id === a.track ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>`
      : `<span class="muted small">Add some ${def.track === 'effect' ? 'sound effects' : def.track} in the Audio tab first.</span>`;
  } else if (def.look) {
    extra = `
      <select data-f="preset"><option value="">Ready-made look…</option>${LOOKS.map((l, j) => `<option value="${j}">${esc(l.name)}</option>`).join('')}</select>
      <input type="color" data-f="color" value="${esc(a.color)}" title="Colour">
      <label class="small">Bright <input type="range" data-f="bri" min="0" max="100" value="${a.bri}"></label>
      <select data-f="fx">${Object.entries(FX).map(([k, v]) => `<option value="${k}" ${k === a.fx ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
      <label class="small">Fade <input type="number" data-f="fade" min="0" max="10" step="0.5" value="${a.fade}" class="num">s</label>
      <label class="small"><input type="checkbox" data-f="screen" ${a.screen ? 'checked' : ''}> glow on screens too</label>`;
  } else if (def.request) {
    const list = connectRequests();
    extra = list.length
      ? `<select data-f="request">${list.map((r) => `<option value="${esc(r.id)}" ${r.id === a.request ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>`
      : '<span class="muted small">Make a request in Scene ▸ Connect… first.</span>';
  } else if (def.flash) {
    extra = `<input type="color" data-f="color" value="${esc(a.color)}" title="Colour">
      <label class="small"><input type="checkbox" data-f="screen" ${a.screen ? 'checked' : ''}> flash screens too</label>`;
  }
  return `<li data-i="${i}"><div class="row"><select data-f="type">${Object.entries(groups).map(([g, o]) => `<optgroup label="${g}">${o.join('')}</optgroup>`).join('')}</select>
    <button class="iconbtn" data-ed="del" title="Remove">✕</button></div><div class="row wrap ce-extra">${extra}</div></li>`;
}

function renderActions() {
  const ol = $('.cues-win .ce-actions');
  if (!ol) return;
  // fill in what each action needs (first track of its kind, a look's defaults) so what's shown is what's saved
  draft.actions = draft.actions.map((a) => {
    const def = ACTIONS[a.type];
    const out = cleanCue({ actions: [a] }).actions[0] || { type: 'music.toggle' };
    if (def?.track && !tracksOf(def.track).some((t) => t.id === out.track)) out.track = tracksOf(def.track)[0]?.id || '';
    if (def?.request && !connectRequests().some((r) => r.id === out.request)) out.request = connectRequests()[0]?.id || '';
    return out;
  });
  ol.innerHTML = draft.actions.map(actionRow).join('') || '<li class="muted small">Nothing yet: add something.</li>';
}

function onEditInput(e) {
  const f = e.target.dataset.f;
  const li = e.target.closest('[data-i]');
  if (!f || !li) return;
  const a = draft.actions[+li.dataset.i];
  if (f === 'type') { draft.actions[+li.dataset.i] = { type: e.target.value, ...(ACTIONS[e.target.value].look && LOOKS[0]) }; renderActions(); return; }
  if (f === 'preset') { if (e.target.value !== '') { Object.assign(a, LOOKS[+e.target.value]); delete a.name; renderActions(); } return; }
  if (f === 'screen') a.screen = e.target.checked;
  else if (f === 'bri' || f === 'fade') a[f] = Number(e.target.value);
  else a[f] = e.target.value;
}

async function onEditClick(e) {
  const b = e.target.closest('[data-ed]');
  if (!b) return;
  const ed = b.dataset.ed;
  if (ed === 'record') {
    b.textContent = 'Press the keys… (Esc to stop)';
    b.classList.add('on');
    recording = (combo) => {
      recording = null;
      b.textContent = 'Record key…';
      b.classList.remove('on');
      if (combo !== null) { draft.keys = combo; renderKey(); }
    };
  } else if (ed === 'clear-key') { draft.keys = ''; renderKey(); }
  else if (ed === 'add') { draft.actions.push({ type: 'lights.look', ...LOOKS[0] }); renderActions(); }
  else if (ed === 'del') { draft.actions.splice(+b.closest('[data-i]').dataset.i, 1); renderActions(); }
  else if (ed === 'try') run(null, draft.actions);
  else if (ed === 'cancel') { recording = null; pane('list'); }
  else if (ed === 'save') {
    try {
      await call(socket, 'cues:save', { cue: { ...draft, name: draft.name || 'Cue' } });
      recording = null;
      pane('list');
    } catch (er) { toast(er.message, true); }
  }
}

// ---------- Hue set-up ----------
function renderLights() {
  const box = $('.cues-win .lights-box');
  if (!box) return;
  if (!lights.paired) {
    box.innerHTML = `
      <p>Lantern talks to your Philips Hue bridge directly, with no Hue account. The bridge needs to be on the same network as the computer running Lantern${lights.bridge ? '' : ' (for a game hosted on a server, that’s the server’s network)'}.</p>
      <ol class="small"><li>Find the bridge’s address: <button class="btn small" data-act="find">Look for bridges</button> <span class="lt-found"></span></li>
      <li>Press the round button on top of the bridge.</li>
      <li>Within 30 seconds: <input class="lt-ip mono" placeholder="192.168.1.20" value="${esc(lights.bridge || '')}" size="15"> <button class="btn primary small" data-act="pair">Pair</button></li></ol>
      ${lights.error ? `<p class="bad small">${esc(lights.error)}</p>` : ''}`;
    return;
  }
  const on = new Set(lights.lights);
  box.innerHTML = `
    <p>Paired with the bridge at <span class="mono">${esc(lights.bridge)}</span>. Cues change the lights ticked here.</p>
    ${lights.error ? `<p class="bad small">${esc(lights.error)}</p>` : ''}
    <ul class="lt-list">${(lights.found || []).map((l) => `<li><label><input type="checkbox" value="${esc(l.id)}" ${on.has(l.id) ? 'checked' : ''}> ${esc(l.name)}${l.color ? '' : ' <span class="muted small">(white only)</span>'}</label></li>`).join('') || '<li class="muted small">The bridge didn’t list any lights.</li>'}</ul>
    <div class="row"><button class="btn small" data-act="choose">Use the ticked lights</button><button class="btn small ghost" data-act="refresh">Refresh</button></div>
    <h4>Try a look</h4>
    <div class="row wrap">${LOOKS.map((l, i) => `<button class="btn small" data-act="trylook" data-look="${i}"><span class="swatch" style="background:${l.color}"></span>${esc(l.name)}</button>`).join('')}
      <button class="btn small" data-act="tryflash">⚡ Flash</button><button class="btn small ghost" data-act="tryoff">Off</button></div>
    <p class="row"><button class="btn small ghost danger" data-act="forget">Forget this bridge</button></p>`;
}

const lightActs = {
  async find(b) {
    b.disabled = true;
    try {
      const { bridges } = await call(socket, 'lights:discover', {});
      const span = $('.cues-win .lt-found');
      if (!bridges.length) span.textContent = 'None found — type its address instead (Hue app ▸ Settings ▸ Hue Bridges ▸ ⓘ).';
      else { span.textContent = `Found ${bridges.join(', ')}`; $('.cues-win .lt-ip').value = bridges[0]; }
    } finally { b.disabled = false; }
  },
  async pair(b) {
    b.disabled = true;
    try { lights = await call(socket, 'lights:pair', { ip: $('.cues-win .lt-ip').value.trim() }); renderLights(); toast('Paired with the Hue bridge'); } finally { b.disabled = false; }
  },
  async choose() {
    const ids = $$('.cues-win .lt-list input:checked').map((i) => i.value);
    lights = await call(socket, 'lights:choose', { lights: ids }); renderLights(); toast(`Using ${ids.length} light${ids.length === 1 ? '' : 's'}`);
  },
  async refresh() { lights = await call(socket, 'lights:status', {}); renderLights(); },
  async trylook(b) { await run(null, [{ type: 'lights.look', ...LOOKS[+b.dataset.look], fade: 1, screen: false }]); },
  async tryflash() { await run(null, [{ type: 'lights.flash', color: '#ffffff', screen: false }]); },
  async tryoff() { await run(null, [{ type: 'lights.off' }]); },
  async forget() { if (confirm('Forget the Hue bridge? You’d need to press its button and pair again.')) { lights = await call(socket, 'lights:forget', {}); renderLights(); } },
};

// ---------- the mood glow on everyone's screen ----------
let stormTimer = null;
function moodEl() {
  let el = $('#mood');
  if (!el) {
    el = document.createElement('div');
    el.id = 'mood';
    el.className = 'mood';
    el.setAttribute('aria-hidden', 'true');
    $('.stage')?.append(el);
  }
  return el;
}
function setMood(m) {
  const el = moodEl();
  clearTimeout(stormTimer);
  el.style.transitionDuration = `${m?.fade ?? 1}s`;
  if (!m) { el.className = 'mood'; el.style.removeProperty('--mood'); el.style.removeProperty('--mood-a'); return; }
  el.style.setProperty('--mood', m.color);
  // brightness: 0 = darkness over the map, then from a faint tint to a strong glow
  el.style.setProperty('--mood-a', m.bri <= 0 ? '0' : String(0.12 + (m.bri / 100) * 0.3));
  el.className = `mood on fx-${m.fx}${m.bri <= 0 ? ' dark' : ''}`;
  if (m.fx === 'storm') {
    const strike = () => { flashScreen('#e8f0ff'); stormTimer = setTimeout(strike, 4000 + Math.random() * 9000); };
    stormTimer = setTimeout(strike, 2000 + Math.random() * 4000);
  }
}
function flashScreen(color = '#ffffff') {
  const stage = $('.stage');
  if (!stage || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const f = document.createElement('div');
  f.className = 'mood-flash';
  f.style.background = color;
  stage.append(f);
  setTimeout(() => f.remove(), 700);
}
