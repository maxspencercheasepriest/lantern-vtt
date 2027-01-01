import { $, $$, esc, store, toast, call, uploadImage, imageSize, debounce, openWindow, closeWindow } from './util.js';
import { initMap, viewCenter, requestDraw, snapToken , getLayer } from './map.js';
import { initRolls, roll, renderRollCard, rollSource, setRollSource } from './rolls.js';
import { initSheets, openSheet } from './sheets.js';
import { initPhone } from './phone.js';
import { initGoDice } from './godice.js';
import { initLibrary, renderHandoutCard, openPdfByTitle } from './library.js';
import { initCombat, addTokens } from './combat.js';
import { initVideo } from './video.js';
import { initNotes, renderNotesList, newNote, openNoteByTitle, openNote } from './notes.js';
import { renderRulesPanel, openEntryByName, setPanelRuleset } from './rules.js';
import { RULESET_INFO } from '/rules/references.js';
import { SETTINGS, settingsFor } from '../../shared/settings.js';
import { APP, SERVER } from './net.js';
import { initSounds } from './sounds.js';
import { initAudio } from './audio.js';
import { initCues } from './cues.js';
import { initLogic, chatCommand } from './logic.js';
import { initTableDisplay, startDisplay } from './tabledisplay.js';
import { initDevices } from './devicesui.js';
import { initConnect } from './connect.js';
import { initScenes, sceneChoices } from './scenes.js';
import { initProps, renderPropCard } from './propsui.js';
import { initPlugins, pluginQuickRolls, renderSection as renderPluginSection, openPluginHelp } from './plugins.js';
import { initImport } from './importui.js';
import { initHandouts } from './handouts.js';
import { initGmPrep } from './gmprep.js';
import { initRequests, renderRequestCard } from './requests.js';
import { initCampaign } from './campaign.js';
import { initShare } from './share.js';
import { initDice3d, diceDone } from './dice3d.js';
import { initMyDice, myUnlocks } from './mydice.js';
import { openTokenDesigner } from './tokendesigner.js';
import { THEMES, themeBackdrop } from './themes.js';
import { openCardDesigner, cardDesignerSheets } from './carddesigner.js';
import { initThumb } from './thumb.js';
import { initMapgen } from './mapgen-ui.js';
import { initSubsector } from './subsector-ui.js';
import { initDeckPlan } from './deckplan-ui.js';
import { initTravGen } from './travgen-ui.js';
import { initLifePath } from './lifepath-ui.js';
import { initTravMarket } from './travmarket-ui.js';
import { initPools } from './pools.js';
import { initClocks, addClock } from './clocks.js';
import { initCalendar, openCalendar } from './calendar.js';
import { initBoards } from './board.js';

// In the Android app the interface is local and the server is wherever the player points it.
const socket = APP ? io(SERVER || 'http://invalid.local', { autoConnect: !!SERVER }) : io({ autoConnect: true });
window.__lanternSocket = socket;
let joined = null; // last successful join payload, for reconnects

// ---------- join ----------
const form = $('#join-form');
const params = new URLSearchParams(location.search);
form.room.value = params.get('room') || localStorage.getItem('lantern.room') || '';
form.name.value = localStorage.getItem('lantern.name') || '';

if (APP) {
  // the app has to be told where the game is
  $('#server-field').hidden = false;
  form.server.value = APP.server || '';
  form.room.required = true;
  $('#join-hint').textContent = "Paste the invite link your GM sent, or their address from the launcher, e.g. 192.168.1.20:3000.";
  // pasting a whole invite link fills in the room too
  form.server.addEventListener('input', () => {
    const m = /[?&]room=([a-z0-9-]{1,40})/i.exec(form.server.value);
    if (m) form.room.value = m[1].toLowerCase();
    accountFields();
  });
  // games with logins open from their own site, where your login says who you are: no room or name to fill in
  const accountFields = () => {
    const on = !!APP.accountUrl?.(form.server.value);
    for (const f of [form.room, form.name, form.gmPassword]) { f.closest('label').hidden = on; f.disabled = on; }
  };
  accountFields();
  $('#app-login').hidden = false;
  $('#app-login button').addEventListener('click', () => { location.href = APP.accountUrl(APP.accountSite); });
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = { room: form.room.value.trim().toLowerCase(), name: form.name.value.trim(), gmPassword: form.gmPassword.value };
  if (APP) {
    const site = APP.accountUrl?.(form.server.value);
    if (site) { location.href = site; return; }
    const addr = APP.normalise(form.server.value);
    if (!addr) { $('#join-error').textContent = 'Enter the GM\'s address, e.g. 192.168.1.20:3000'; return; }
    if (addr !== SERVER) {
      // connect to the new address: remember it and start fresh, then join automatically
      APP.setServer(addr, payload);
      return;
    }
    if (!socket.connected) {
      $('#join-error').textContent = `Can't reach ${SERVER} — check the address, that the GM is hosting, and that you're on the same network (or their port is forwarded).`;
      socket.connect();
      return;
    }
  }
  try {
    await join(payload);
  } catch (err) {
    $('#join-error').textContent = APP && err.message === 'Log in first' ? `This game needs a login. Open ${SERVER} in your tablet's or phone's browser instead.` : err.message;
  }
});

// Desktop app: the launcher already asked for room / name / password, so join straight away.
const desktop = window.lanternDesktop;
if (desktop?.autoJoin) {
  const a = desktop.autoJoin;
  form.room.value = a.room || form.room.value;
  form.name.value = a.name || form.name.value;
  form.gmPassword.value = a.gmPassword || '';
  if (socket.connected) form.requestSubmit();
  else socket.once('connect', () => form.requestSubmit());
}

// The table display (a TV on the table or a second screen): it joins with the GM's display key, no name
const displayKey = new URLSearchParams(location.search).get('display');
if (displayKey) {
  const room = new URLSearchParams(location.search).get('room') || '';
  const go = () => join({ room, display: displayKey }).then(() => startDisplay(socket)).catch((e) => { $('#join-error').textContent = e.message; });
  document.body.classList.add('table-display');
  if (socket.connected) go(); else socket.once('connect', go);
}

// An add-on (Lantern Plus) can take over the join, e.g. from a login: see its own script.
// App: finish a join that was waiting for the reload onto a new server address
if (APP?.pendingJoin && SERVER) {
  const a = APP.pendingJoin;
  form.room.value = a.room || ''; form.name.value = a.name || ''; form.gmPassword.value = a.gmPassword || '';
  const go = () => form.requestSubmit();
  if (socket.connected) go(); else socket.once('connect', go);
  setTimeout(() => { if (!socket.connected && !joined) $('#join-error').textContent = `Can't reach ${SERVER}. Check the address, that the GM is hosting, and that you're on the same network (or their port is forwarded).`; }, 8000);
}

async function join(payload) {
  const res = await call(socket, 'join', { ...payload, resumeToken: store.uploadToken || undefined });
  if (APP && res.version && APP.version && res.version.split('.').slice(0, 2).join('.') !== APP.version.split('.').slice(0, 2).join('.')) {
    toast(`This app is Lantern ${APP.version} but the GM is running ${res.version} — update so you're on the same version.`, true);
  }
  joined = payload;
  Object.assign(store, { me: res.name, isGM: res.isGM, color: res.color, uploadToken: res.uploadToken, propKey: res.propKey, room: payload.room, accounts: !!res.accounts, display: !!res.display });
  if (!payload.display) {
    localStorage.setItem('lantern.room', payload.room);
    localStorage.setItem('lantern.name', payload.name);
  }
  const url = new URL(location.href);
  url.searchParams.set('room', payload.room);
  history.replaceState(null, '', url);
  document.body.classList.toggle('is-gm', res.isGM);
  $('#room-name').textContent = payload.room;
  document.title = `${payload.room} — Lantern`;
  $('#join').hidden = true;
  $('#app').hidden = false;
  requestDraw();
  store.emit('joined');
}

// the GM deleted this campaign: don't try to rejoin it
socket.on('room:deleted', () => {
  joined = null;
  localStorage.removeItem('lantern.room');
  document.body.innerHTML = '<div class="deleted-note"><h1>This campaign has been deleted</h1><p>The GM deleted it, so there’s nothing here any more.</p><p><a href="/">Back to the start</a></p></div>';
});

socket.on('connect', () => {
  if (joined) join(joined).catch((e) => toast(`Rejoin failed: ${e.message}`, true));
});
socket.on('disconnect', () => joined && toast('Connection lost — reconnecting…', true));
// app: say plainly when the GM's address can't be reached
if (APP) socket.on('connect_error', () => { if (!joined) $('#join-error').textContent = `Can't reach ${SERVER}. Check the address, that the GM is hosting, and that you're on the same network (or their port is forwarded).`; });

// ---------- server events ----------
socket.on('scene', (scene) => { store.scene = scene; store.emit('scene', scene); syncSceneForm(); });
// the game's theme (Scene tab, GM): artwork round the map
const themeSel = $('#game-theme');
if (themeSel) {
  themeSel.innerHTML = Object.entries(THEMES).map(([k, t]) => `<option value="${k}">${t.icon} ${esc(t.name)}</option>`).join('');
  themeSel.onchange = () => call(socket, 'settings:update', { theme: themeSel.value }).catch((e) => toast(e.message, true));
}
socket.on('settings', (st) => {
  const first = !store.settings;
  store.settings = st;
  themeBackdrop($('.stage'), st.theme || 'none');
  if (themeSel) themeSel.value = st.theme || 'none';
  store.emit('settings', st);
  syncRuleset();
  if (st.ruleset) closeWindow('ruleset-choose'); // chosen somewhere else (the import asks too)
  if (first && store.isGM && !st.ruleset) {
    // the desktop launcher may already know which ruleset the GM wants
    const [wanted, setting] = String(window.lanternDesktop?.autoJoin?.ruleset || '').split(':');
    if (wanted && RULESET_INFO[wanted]) call(socket, 'settings:update', { ruleset: wanted, ...(setting ? { setting } : {}) }).catch(() => {});
    else chooseRuleset();
  }
});
socket.on('sheets', (sheets) => { store.sheets = sheets; store.emit('sheets', sheets); cardDesignerSheets(); });
socket.on('presence', (users) => { store.users = users; renderPresence(); renderOwnerSelect(); });
socket.on('ping', (p) => store.emit('ping', p));
socket.on('chat:history', (msgs) => { store.chat = msgs; $('#chat-log').innerHTML = ''; msgs.forEach(addMessage); scrollChat(true); });
socket.on('chat', (m) => {
  store.chat.push(m);
  const show = () => { addMessage(m); scrollChat(); };
  const wait = diceDone(m.id); // a roll's card waits for its 3D dice to stop
  if (wait) wait.then(show); else show();
});

// ---------- tabs ----------
$$('.tabs [data-tab]').forEach((b) => (b.onclick = () => {
  $$('.tabs [data-tab]').forEach((x) => x.classList.toggle('active', x === b));
  $$('.panel').forEach((p) => p.classList.toggle('active', p.dataset.panel === b.dataset.tab));
  if (b.dataset.tab === 'chat') scrollChat(true);
}));

function renderPresence() {
  $('#presence').innerHTML = store.users
    .filter((u, i, a) => a.findIndex((x) => x.name === u.name) === i)
    .map((u) => `<span class="${u.isGM ? 'gm' : ''}" style="color:${esc(u.color)}" title="${u.isGM ? 'GM' : 'Player'}${u.av ? ' · in the video call' : ''}">${u.av ? '● ' : ''}${esc(u.name)}</span>`).join('');
}

// ---------- chat ----------
const fmtTime = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function addMessage(m) {
  const li = document.createElement('li');
  li.className = `msg ${m.visibility === 'whisper' ? 'whisper' : ''}`;
  li.dataset.id = m.id || '';
  const tags = [
    m.isGM ? '<span class="tag gm">GM</span>' : '',
    m.visibility === 'gm' ? '<span class="tag gm">to GM</span>' : '',
    m.visibility === 'whisper' ? `<span class="tag">to ${esc((m.to || []).join(', '))}</span>` : '',
  ].join('');
  const body = m.kind === 'roll' ? renderRollCard(m)
    : m.kind === 'handout' || m.kind === 'card' ? renderHandoutCard(m)
    : m.kind === 'prop' ? renderPropCard(m)
    : m.kind === 'request' ? renderRequestCard(m)
    : m.kind === 'note' ? `<button class="notecard" data-note="${esc(m.noteId)}"><span class="muted small">Shared a note</span><b>${esc(m.text)}</b></button>`
    : `<div class="body">${esc(m.text)}</div>`;
  li.innerHTML = `<div class="who"><span style="color:${esc(m.color || '#ccc')}">${esc(m.from)}</span>${tags}<time>${fmtTime(m.ts)}</time></div>${body}`;
  $('#chat-log').append(li);
}
let chatPinned = true; // follow new messages unless the reader has scrolled up
$('#chat-log').addEventListener('scroll', (e) => {
  const log = e.target;
  if (log.clientHeight) chatPinned = log.scrollHeight - log.scrollTop - log.clientHeight < 160;
});
function scrollChat(force) {
  const log = $('#chat-log');
  const near = chatPinned;
  if (force || near) log.scrollTop = log.scrollHeight;
}

const chatInput = $('#chat-input');
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
});
const gmOnly = $('#gm-only-rolls');
gmOnly.checked = localStorage.getItem('lantern.gmRolls') === '1';
gmOnly.onchange = () => localStorage.setItem('lantern.gmRolls', gmOnly.checked ? '1' : '0');

async function sendChat() {
  const text = chatInput.value.trim();
  if (!text) return;
  chatInput.value = '';
  let m;
  if ((m = /^\/(r|roll|gr|gmroll)\s+(.+)$/i.exec(text))) {
    // "/r 2d6+1 Pilot check" — anything after the expression becomes the label
    const [, cmd, rest] = m;
    const [, ex, label] = /^(\S+)\s*(.*)$/.exec(rest);
    await roll(ex, { label: label || undefined, visibility: /^g/i.test(cmd) ? 'gm' : undefined });
  } else if ((m = /^\/w\s+(\S+)\s+([\s\S]+)$/i.exec(text))) {
    const target = store.users.find((u) => u.name.toLowerCase() === m[1].toLowerCase())?.name || m[1];
    call(socket, 'chat:send', { text: m[2], to: [target] }).catch((e) => toast(e.message, true));
  } else if (text.startsWith('/')) {
    // not one of Lantern's own: the GM's logic flows may be listening for it (/pull lever)
    const heard = await chatCommand(text).catch(() => false);
    if (!heard) {
      toast('Commands: /r 2d6+1 [label] · /gr (roll to GM) · /w Name message', true);
      chatInput.value = text;
    }
  } else {
    call(socket, 'chat:send', { text }).catch((e) => toast(e.message, true));
  }
}

// ---------- dice panel ----------
function syncSource() {
  $$('#dice-source button').forEach((b) => b.classList.toggle('active', b.dataset.source === rollSource.value));
  $('#dice-source-note').textContent = rollSource.value === 'godice'
    ? 'Checks wait for your connected GoDice. You can type values or finish digitally from the tray.'
    : 'Rolls are made on the server with secure randomness.';
}
$$('#dice-source button').forEach((b) => (b.onclick = () => { setRollSource(b.dataset.source); syncSource(); }));
syncSource();

const quickExpr = $('#quick-expr');
$$('#quick-dice button').forEach((b) => (b.onclick = () => {
  // clicking d6 three times builds "3d6"; mixing dice builds "2d6+1d8"
  const d = b.dataset.d;
  const parts = quickExpr.value.split('+').filter(Boolean);
  const idx = parts.findIndex((p) => new RegExp(`^\\d*d${d}$`).test(p));
  if (idx >= 0) parts[idx] = `${(parseInt(parts[idx], 10) || 1) + 1}d${d}`;
  else parts.push(`1d${d}`);
  quickExpr.value = parts.join('+');
}));
$('#quick-roll').onclick = () => quickExpr.value.trim() && roll(quickExpr.value.trim());
quickExpr.onkeydown = (e) => { if (e.key === 'Enter') $('#quick-roll').click(); };
$('#quick-clear').onclick = () => { quickExpr.value = ''; };

// ---------- scene panel (GM) ----------
const mapUpdate = (patch) => call(socket, 'map:update', patch).catch((e) => toast(e.message, true));
$('#map-file').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    toast('Uploading map…');
    const url = await uploadImage(file);
    const { width, height } = await imageSize(url);
    await mapUpdate({ image: url, width, height });
    toast('Map set. Line the grid up with Grid px and offsets.');
    setTimeout(() => $('#zoom-fit').click(), 200);
  } catch (err) { toast(err.message, true); }
};
$('#map-clear').onclick = () => confirm('Remove the map image?') && mapUpdate({ image: null, width: 2800, height: 2100 });

const gridFields = {
  'grid-size': ['gridSize', Number], 'grid-ox': ['offsetX', Number], 'grid-oy': ['offsetY', Number],
  'grid-color': ['gridColor', String], 'grid-opacity': ['gridOpacity', Number], 'grid-show': ['showGrid', null],
  'grid-units': ['unitsPerSquare', Number], 'grid-unit': ['unitName', String],
};
const pushGrid = debounce((patch) => mapUpdate(patch), 150);
for (const [id, [key, cast]] of Object.entries(gridFields)) {
  $(`#${id}`).addEventListener('input', (e) => {
    const v = cast ? cast(e.target.value) : e.target.checked;
    store.scene.map[key] = v; // preview locally straight away
    requestDraw();
    pushGrid({ [key]: v });
  });
}
function syncSceneForm() {
  if (!store.isGM || !store.scene) return;
  const m = store.scene.map;
  for (const [id, [key]] of Object.entries(gridFields)) {
    const el = $(`#${id}`);
    if (el === document.activeElement) continue;
    if (el.type === 'checkbox') el.checked = !!m[key]; else el.value = m[key];
  }
  const f = store.scene.fog;
  $('#fog-mode').value = f.mode;
  $('#fog-mode-quick').value = f.mode;
  if ($('#fog-radius') !== document.activeElement) $('#fog-radius').value = f.radius || 0;
  $('#fog-shared').checked = f.shared !== false;
  document.body.dataset.fog = f.mode; // shows the right fog buttons
}
const setFog = (patch) => call(socket, 'fog:set', patch).catch((er) => toast(er.message, true));
for (const id of ['fog-mode', 'fog-mode-quick']) {
  $(`#${id}`).onchange = (e) => {
    const mode = e.target.value;
    setFog({ mode });
    if (mode === 'sight' && !store.scene.walls.length) toast('Line of sight is on. Trace walls and doors with the Walls tool, and give players their tokens.');
    if (mode === 'sight' && !store.scene.tokens.some((t) => (t.owners || []).length)) toast('No player owns a token on this scene yet, so the players will see nothing. Set a token\'s owner.', true);
  };
}
$('#fog-radius').onchange = (e) => setFog({ radius: Number(e.target.value) || 0 });
$('#fog-shared').onchange = (e) => setFog({ shared: e.target.checked });
$('#fog-reset-explored').onclick = () => confirm('Forget everywhere the party has explored on this scene?') && setFog({ resetExplored: true });
$('#fog-hide-all').onclick = () => confirm('Cover the whole map in fog?') && call(socket, 'fog:set', { reset: 'hide-all', mode: 'manual' });
$('#fog-reveal-all').onclick = () => call(socket, 'fog:set', { reset: 'reveal-all' });
// ---------- video relay (GM) ----------
async function loadVideoSettings() {
  try {
    const v = await call(socket, 'video:settings', {});
    $('#video-relay').value = v.relay;
    $('#video-url').value = v.url || '';
    $('#video-user').value = v.username || '';
    $('#video-pass').placeholder = v.hasCredential ? '(saved — leave blank to keep)' : '';
    $('#video-custom').hidden = v.relay !== 'custom';
    for (const el of ['#video-relay', '#video-url', '#video-user', '#video-pass', '#video-save']) $(el).disabled = !!v.fromEnv;
    if (v.fromEnv) $('#video-relay-note').textContent = 'The relay is set when the server starts (TURN_URL), so it can\'t be changed here.';
  } catch { /* not the GM */ }
}
$('#video-relay').onchange = () => { $('#video-custom').hidden = $('#video-relay').value !== 'custom'; };
$('#video-save').onclick = async () => {
  const set = { relay: $('#video-relay').value, url: $('#video-url').value, username: $('#video-user').value, credential: $('#video-pass').value };
  if (set.relay === 'custom' && !set.credential && $('#video-pass').placeholder) delete set.credential;
  try {
    await call(socket, 'video:settings', { set: set.credential === undefined ? { ...set, credential: undefined } : set });
    toast('Relay saved. Anyone in the call: Leave, then Join video again.');
    $('#video-pass').value = '';
    loadVideoSettings();
  } catch (e) { toast(e.message, true); }
};
store.on('joined', () => { if (store.isGM) loadVideoSettings(); });

$('#chat-clear').onclick = () => confirm('Clear the chat log for everyone?') && call(socket, 'chat:clear', {});

function renderOwnerSelect() {
  const sel = $('#tok-owner');
  const cur = sel.value;
  const players = [...new Set(store.users.filter((u) => !u.isGM).map((u) => u.name))];
  sel.innerHTML = `<option value="">GM only</option><option value="*">Everyone</option>${players.map((p) => `<option>${esc(p)}</option>`).join('')}`;
  sel.value = [...sel.options].some((o) => o.value === cur) ? cur : '';
}

let tokenImage = null;
$('#tok-file').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    tokenImage = await uploadImage(file);
    $('#tok-file-name').textContent = `Image: ${file.name}`;
  } catch (err) { toast(err.message, true); }
};
// the token designer: a framed token from a picture (the Sheets tab, and Add token for the GM)
const openTokens = () => openTokenDesigner({
  socket, unlocks: myUnlocks,
  placeAt: (size = 1) => { const c = viewCenter(), g = store.scene.map.gridSize; return snapToken({ size }, c.x - (g * size) / 2, c.y - (g * size) / 2); },
  scenes: sceneChoices,
});
for (const id of ['#token-designer', '#tok-designer']) { const b = $(id); if (b) b.onclick = openTokens; }
// character cards (Sheets tab)
if ($('#card-designer')) $('#card-designer').onclick = () => openCardDesigner({ socket });

$('#tok-add').onclick = async () => {
  const size = Number($('#tok-size').value) || 1;
  const c = viewCenter();
  const g = store.scene.map.gridSize;
  const t = { size };
  const pos = snapToken(t, c.x - (size * g) / 2, c.y - (size * g) / 2);
  const owner = $('#tok-owner').value;
  try {
    await call(socket, 'token:add', {
      ...pos, size, label: $('#tok-label').value.trim(), color: $('#tok-color').value,
      owners: owner ? [owner] : [], hidden: $('#tok-hidden').checked, image: tokenImage, layer: getLayer(),
    });
    tokenImage = null;
    $('#tok-file-name').textContent = '';
    $('#tok-label').value = '';
  } catch (err) { toast(err.message, true); }
};

// ---------- token dialog ----------
function openTokenDialog(t) {
  if (!store.isGM) {
    if (t.sheetId && store.sheets.some((s) => s.id === t.sheetId)) openSheet(t.sheetId);
    return;
  }
  const w = openWindow(`token:${t.id}`, { title: `Token — ${t.label || 'unnamed'}`, width: 360, height: 510 });
  const scenery = ['map', 'room', 'roof'].includes(t.layer);
  const players = [...new Set([...store.users.filter((u) => !u.isGM).map((u) => u.name), ...(t.owners || []).filter((o) => o !== '*')])];
  w.body.innerHTML = `
    <div class="dialog">
      <div class="grid-form">
        <label>Name <input name="label" value="${esc(t.label || '')}" maxlength="40"></label>
        <label>Colour <input type="color" name="color" value="${esc(t.color || '#c0392b')}"></label>
        <label>${scenery ? 'Width' : 'Size'} (squares) <input type="number" name="size" value="${t.size}" min="0.25" max="40" step="0.25"></label>
        ${scenery ? `<label>Height (squares) <input type="number" name="rows" value="${t.rows || ''}" min="0.25" max="40" step="0.25" placeholder="the picture's shape"></label>` : ''}
        <label>Sheet <select name="sheetId"><option value="">— none —</option>${store.sheets.map((s) => `<option value="${s.id}" ${s.id === t.sheetId ? 'selected' : ''}>${esc(s.data?.name || 'Unnamed')}</option>`).join('')}</select></label>
        <label>Layer <select name="layer" title="Floor: under everything. Room: a building's insides. Tokens: the usual. Roof: over the rooms until it's taken off. GM: only you see it">
          ${[['map', 'Floor (scenery)'], ['room', 'Room (insides)'], ['tokens', 'Tokens'], ['roof', 'Roof'], ['gm', 'GM only']].map(([k, n]) => `<option value="${k}" ${(t.layer || 'tokens') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        ${t.layer === 'roof' ? `<label class="check"><input type="checkbox" name="lifted" ${t.lifted ? 'checked' : ''}> Roof off (everyone sees inside)</label>` : ''}
        <label class="check"><input type="checkbox" name="hidden" ${t.hidden ? 'checked' : ''}> Hidden from players</label>
        <label class="check"><input type="checkbox" name="locked" ${t.locked ? 'checked' : ''}> Locked (only GM can move)</label>
      </div>
      <h3>Who can move it</h3>
      <div class="grid-form">
        <label class="check"><input type="checkbox" name="owner" value="*" ${(t.owners || []).includes('*') ? 'checked' : ''}> Everyone</label>
        ${players.map((p) => `<label class="check"><input type="checkbox" name="owner" value="${esc(p)}" ${(t.owners || []).includes(p) ? 'checked' : ''}> ${esc(p)}</label>`).join('')}
      </div>
      <div class="row" style="margin-top:14px">
        <label class="btn file">New image…<input type="file" name="image" accept="image/*" hidden></label>
        ${t.image ? '<button class="btn ghost" data-act="noimg">Remove image</button>' : ''}
      </div>
      <div class="row">
        <button class="btn primary" data-act="save">Save</button>
        ${t.sheetId ? '<button class="btn" data-act="sheet">Open sheet</button>' : ''}
        <button class="btn" data-act="combat" title="Add to the combat tracker">+ Combat</button>
        <button class="btn ghost" data-act="front" title="Bring to front">↑</button>
        <button class="btn ghost" data-act="back" title="Send to back">↓</button>
        <span style="flex:1"></span>
        <button class="btn ghost danger" data-act="delete">Delete</button>
      </div>
    </div>`;
  const q = (n) => w.body.querySelector(`[name="${n}"]`);
  let image;
  q('image').onchange = async (e) => {
    try { image = await uploadImage(e.target.files[0]); toast('Image ready — press Save'); } catch (er) { toast(er.message, true); }
  };
  const act = async (a) => {
    try {
      if (a === 'save') {
        const patch = {
          label: q('label').value.trim(), color: q('color').value, size: Number(q('size').value) || 1,
          sheetId: q('sheetId').value || null, hidden: q('hidden').checked, locked: q('locked').checked, layer: q('layer').value,
          owners: [...w.body.querySelectorAll('[name=owner]:checked')].map((x) => x.value),
        };
        if (q('rows')) patch.rows = Number(q('rows').value) || null;
        if (q('lifted')) patch.lifted = q('lifted').checked;
        if (image) Object.assign(patch, { image, framed: false }); // a plain picture: back to a colour rim
        if (patch.sheetId) {
          const sheet = store.sheets.find((s) => s.id === patch.sheetId);
          if (sheet?.owner && !patch.owners.length) patch.owners = [sheet.owner]; // sensible default
        }
        await call(socket, 'token:update', { id: t.id, patch });
        w.close();
      } else if (a === 'noimg') { await call(socket, 'token:update', { id: t.id, patch: { image: null, framed: false } }); w.close(); }
      else if (a === 'sheet') openSheet(t.sheetId);
      else if (a === 'combat') { await addTokens([store.scene.tokens.find((x) => x.id === t.id) || t]); }
      else if (a === 'front' || a === 'back') await call(socket, 'token:order', { id: t.id, to: a });
      else if (a === 'delete' && confirm('Delete this token?')) { await call(socket, 'token:remove', { id: t.id }); w.close(); }
    } catch (er) { toast(er.message, true); }
  };
  w.body.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => act(b.dataset.act)));
}

// ---------- boot ----------
// Desktop app: if this server doesn't have the GoDice library, use the copy the launcher downloaded.
if (desktop && (typeof GoDice === 'undefined' || window.__godiceMissing)) { // eslint-disable-line no-undef
  const src = desktop.godiceSource();
  if (src) {
    const s = document.createElement('script');
    s.textContent = src;
    document.head.append(s);
    window.__godiceMissing = false;
  }
}
initRolls(socket);
initSounds(socket);
initAudio(socket);
initCues(socket);
initLogic(socket);
initTableDisplay(socket);
initDevices(socket);
initConnect(socket);
initScenes(socket);
initProps(socket);
initPlugins(socket);
$('#plugin-help').onclick = openPluginHelp;
initImport(socket);
initHandouts(socket);
initGmPrep(socket);
initRequests(socket);
initCampaign(socket);
initDice3d(socket);
initMyDice(socket);
initThumb(socket);
initMapgen(socket);
initSubsector(socket);
initDeckPlan(socket);
initTravGen(socket);
initLifePath(socket);
initTravMarket(socket);
initPools(socket);
initClocks(socket);
initBoards(socket);
$('#add-clock')?.addEventListener('click', addClock);
initCalendar(socket);
$('#open-calendar')?.addEventListener('click', openCalendar);
initShare();
initCombat(socket);
initVideo(socket);
initNotes(socket);
initLibrary(socket, {
  // "Use as map" from a PDF makes a new scene, so it never overwrites a map you've set up
  setMapFromImage: (image, width, height, name) => call(socket, 'scene:create', { name: name || 'Map from PDF', map: { image, width, height } }),
});
initMap(socket, { onTokenOpen: openTokenDialog });
initSheets(socket);
initPhone(socket);
initGoDice({
  postLooseRoll: ({ result, sources, label }) =>
    call(socket, 'roll:physical', { result, sources, label, visibility: gmOnly.checked ? 'gm' : 'all' }).catch((e) => toast(e.message, true)),
});

// ---------- campaign ruleset ----------
const rsSel = $('#ruleset');
// the games a campaign can be: the built-in ones, and any plugin's in play here
const pickable = () => Object.entries(RULESET_INFO).filter(([, v]) => !v.rulesOnly);
const opt = ([k, v]) => `<option value="${k}">${esc(v.name)}${v.plugin ? ' (plugin)' : ''}</option>`;
const fillRulesets = () => {
  const list = pickable();
  rsSel.innerHTML = list.filter(([, v]) => !v.fun).map(opt).join('') + (list.some(([, v]) => v.fun) ? `<optgroup label="Just for fun">${list.filter(([, v]) => v.fun).map(opt).join('')}</optgroup>` : '');
  rsSel.value = store.settings?.ruleset || 'generic';
};
// settings sit under their game system (Tales from the Loop counts as a Year Zero setting with its own ruleset)
const setSel = $('#setting');
const systemOfRuleset = (rs) => (rs === 'tftl' ? 'yze' : rs);
function syncSetting() {
  const rs = store.settings?.ruleset || 'generic';
  const list = settingsFor(systemOfRuleset(rs));
  $('#setting-row').hidden = !list.length;
  setSel.innerHTML = `<option value="">None (plain ${esc(RULESET_INFO[systemOfRuleset(rs)]?.name || '')})</option>` + list.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
  setSel.value = rs === 'tftl' ? 'tftl' : store.settings?.setting || '';
}
/** What to send to pick a setting (or none) from the current ruleset. */
function settingChange(v) {
  const rs = store.settings?.ruleset || 'generic';
  if (!v) return rs === 'tftl' ? { ruleset: 'yze' } : { setting: null };
  if (SETTINGS[v].ruleset) return { setting: v };
  return rs === SETTINGS[v].system ? { setting: v } : { ruleset: SETTINGS[v].system, setting: v };
}
setSel.onchange = () => call(socket, 'settings:update', settingChange(setSel.value)).then(() => toast(setSel.value ? `Setting: ${SETTINGS[setSel.value].name}` : 'No setting'), (e) => toast(e.message, true));
fillRulesets();
store.on('plugins', () => { fillRulesets(); renderMacros(); if (store.settings) syncRuleset(); });
rsSel.onchange = () => call(socket, 'settings:update', { ruleset: rsSel.value }).then(() => toast(`Ruleset: ${RULESET_INFO[rsSel.value].name}`), (e) => toast(e.message, true));
function syncRuleset() {
  const rs = store.settings?.ruleset || 'generic';
  rsSel.value = rs;
  const set = SETTINGS[store.settings?.setting];
  $('#ruleset-blurb').textContent = set ? set.blurb : RULESET_INFO[rs]?.blurb || '';
  syncSetting();
  setPanelRuleset(null);
  if (currentSection === 'rules') renderRulesPanel($('#rules-panel'));
  renderMacros();
}
function chooseRuleset() {
  const w = openWindow('ruleset-choose', { title: 'Which game is this campaign?', width: 420, height: 520 });
  w.body.innerHTML = `<p class="muted small" style="margin-top:0">This sets the character sheets, initiative and built-in rules. You can change it later in the Scene tab.</p>
    <div class="rs-choices">${pickable().filter(([, v]) => !v.fun).map(([k, v]) => `<button class="rs-choice" data-rs="${k}"><b>${esc(v.name)}</b><span>${esc(v.blurb)}</span></button>
      ${settingsFor(k).map((x) => `<button class="rs-choice rs-setting" data-rs="${x.ruleset || k}" data-setting="${x.ruleset ? '' : x.id}"><b>↳ ${esc(x.name)}</b><span>${esc(x.blurb)}</span></button>`).join('')}`).join('')}
      <h4 class="muted small" style="margin:10px 0 2px">Just for fun</h4>
      ${pickable().filter(([, v]) => v.fun).map(([k, v]) => `<button class="rs-choice" data-rs="${k}"><b>${esc(v.name)}</b><span>${esc(v.blurb)}</span></button>`).join('')}</div>`;
  w.body.querySelectorAll('[data-rs]').forEach((b) => (b.onclick = () => call(socket, 'settings:update', { ruleset: b.dataset.rs, ...(b.dataset.setting ? { setting: b.dataset.setting } : {}) }).then(() => w.close(), (e) => toast(e.message, true))));
}

// quick rolls that suit the ruleset, in the Dice tab
const MACROS = {
  dnd5e: [['d20', '1d20'], ['Advantage', '2d20kh1'], ['Disadvantage', '2d20kl1']],
  coc7: [['d100', 'd100b0'], ['Bonus die', 'd100b1'], ['Penalty die', 'd100p1']],
  tftl: [['3 dice', '3d6s6'], ['4 dice', '4d6s6'], ['5 dice', '5d6s6'], ['6 dice', '6d6s6']],
  traveller: [['2D', '2d6'], ['Boon', '3d6kh2'], ['Bane', '3d6kl2']],
  cpr: [['d10 check', '1d10cp']],
  swade: [['d6 + Wild', 'sw6'], ['d8 + Wild', 'sw8'], ['d10 + Wild', 'sw10']],
  fate: [['4dF', '4df'], ['4dF +2', '4df+2'], ['4dF +4', '4df+4']],
  yze: [['3 dice', '3d6s6'], ['4 dice', '4d6s6'], ['5 dice', '5d6s6'], ['6 dice', '6d6s6']],
  '2d20': [['2d20 ≤10', '2d20u10'], ['2d20 ≤12', '2d20u12'], ['3d20 ≤12', '3d20u12'], ['4 challenge', '4cd'], ['6 challenge', '6cd']],
  fitd: [['0d (2, low)', '2d6kl1'], ['1d', '1d6'], ['2d', '2d6kh1'], ['3d', '3d6kh1'], ['4d', '4d6kh1']],
  lasers: [['1d6', '1d6'], ['2d6', '2d6'], ['3d6', '3d6']],
  honeyheist: [['d6', '1d6']],
  risus: [['2d6', '2d6'], ['3d6', '3d6'], ['4d6', '4d6']],
};
function renderMacros() {
  const box = $('#quick-macros');
  const list = MACROS[store.settings?.ruleset] || [];
  const extra = pluginQuickRolls(); // from the campaign's game plugins
  box.innerHTML = list.map(([l, e]) => `<button class="btn" data-expr="${esc(e)}" title="${esc(e)}">${esc(l)}</button>`).join('')
    + extra.map((q, i) => `<button class="btn" data-plugin-roll="${i}" title="${esc(q.plugin)}">${esc(q.name)}</button>`).join('');
  box.hidden = !list.length && !extra.length;
  box.querySelectorAll('[data-expr]').forEach((b) => (b.onclick = () => roll(b.dataset.expr)));
  box.querySelectorAll('[data-plugin-roll]').forEach((b) => (b.onclick = () => extra[+b.dataset.pluginRoll].run()));
}

// ---------- library sections ----------
let currentSection = localStorage.getItem('lantern.libSection') || 'notes';
function showSection(sec) {
  currentSection = sec;
  localStorage.setItem('lantern.libSection', sec);
  $$('#lib-sections [data-sec]').forEach((b) => b.classList.toggle('active', b.dataset.sec === sec));
  $$('.lib-sec').forEach((d) => { d.hidden = d.dataset.sec !== sec; });
  if (sec === 'rules') renderRulesPanel($('#rules-panel'));
  if (sec === 'plugins') renderPluginSection();
  if (sec === 'notes') renderNotesList();
}
$$('#lib-sections [data-sec]').forEach((b) => (b.onclick = () => showSection(b.dataset.sec)));
showSection(currentSection);
$('#note-new').onclick = newNote;

// ---------- cross-links in notes and rules ----------
document.addEventListener('click', (e) => {
  const x = e.target.closest('[data-xref], [data-note]');
  if (!x) return;
  e.preventDefault();
  if (x.dataset.note) return openNote(x.dataset.note);
  const kind = x.dataset.xref;
  if (kind === 'note') openNoteByTitle(x.dataset.title);
  if (kind === 'pdf') openPdfByTitle(x.dataset.title, Number(x.dataset.page) || 1);
  // [[ref:…]] points at this campaign's quick reference; monsters, spells etc. live in the D&D SRD
  if (kind === 'rules') openEntryByName(x.dataset.cat === 'reference' ? store.settings?.ruleset || 'generic' : 'dnd5e', x.dataset.cat, x.dataset.name);
});
