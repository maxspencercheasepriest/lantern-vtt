// The phone companion (/phone): a player's own character, dice, chat, handouts and the turn order, made for a phone
// held in one hand at the table, and installable as an app. It joins the game like the table page does (and a
// Lantern Plus login joins it for you), then listens to the same live events. The sheets, notes and roll cards are
// the table's own modules, so every system, game plugin and setting works the same here; windows fill the screen.
import { $, $$, esc, store, toast, call, debounce } from './util.js';
import { initRolls, roll, renderRollCard } from './rolls.js';
import { initSheets, openSheet } from './sheets.js';
import { initNotes, renderNotesList, newNote, openNote, openNoteByTitle } from './notes.js';
import { initPlugins, pluginQuickRolls } from './plugins.js';
import { systemFor } from './systems.js';
import { MACROS } from './macros.js';
import { RULESET_INFO } from '/rules/references.js';
import { serverUrl } from './net.js';
import { myCharacters, statusFor, hurtWord, hpField, adjustHp, alertFor } from '../../shared/phone.js';

const socket = io({ autoConnect: true });
window.__lanternSocket = socket; // Lantern Plus's script joins through this
let joined = null;
const CACHE = (room) => `lantern.phone.cache.${room}`;
const LAST = 'lantern.phone.last';
const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or private mode */ } };

Object.assign(store, { combat: { active: false, entries: [], turn: 0, round: 0 }, clocks: [], notes: [], page: null });

// ---------- join ----------
const form = $('#join-form');
const params = new URLSearchParams(location.search);
const last = readJSON(LAST);
form.room.value = params.get('room') || last?.room || localStorage.getItem('lantern.room') || '';
form.name.value = last?.name || localStorage.getItem('lantern.name') || '';

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = { room: form.room.value.trim().toLowerCase(), name: form.name.value.trim(), gmPassword: form.gmPassword.value };
  $('#join-error').textContent = '';
  try { await join(payload); } catch (err) { $('#join-error').textContent = err.message; }
});

async function join(payload) {
  const res = await call(socket, 'join', { ...payload, resumeToken: store.uploadToken || undefined });
  joined = payload;
  Object.assign(store, { me: res.name, isGM: res.isGM, color: res.color, uploadToken: res.uploadToken, propKey: res.propKey, room: payload.room });
  localStorage.setItem('lantern.room', payload.room);
  localStorage.setItem('lantern.name', res.name);
  // a player comes straight back in next time they open the app (a GM types their password again)
  if (!res.isGM) writeJSON(LAST, { room: payload.room, name: res.name });
  const url = new URL(location.href);
  url.searchParams.set('room', payload.room);
  history.replaceState(history.state, '', url);
  $('#manifest').href = `/phone.webmanifest?room=${encodeURIComponent(payload.room)}`;
  document.body.classList.toggle('is-gm', res.isGM);
  $('#room-name').textContent = payload.room;
  document.title = `${payload.room} · Lantern`;
  $('#join').hidden = true;
  $('#app').hidden = false;
  setOnline(true);
  store.emit('joined');
  renderAll();
}

socket.on('connect', () => {
  if (joined) join(joined).catch((e) => toast(`Couldn't rejoin: ${e.message}`, true));
});
socket.on('disconnect', () => { if (joined) setOnline(false); combatSeen = false; });
// phones put pages to sleep: when it wakes, reconnect straight away rather than waiting for the back-off
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (!socket.connected) socket.connect();
  clearAppBadge();
  if (wantAwake) keepAwake(true);
});

// Come straight back into the last game (players only; Lantern Plus's login does its own join)
const auto = params.get('room') ? (last?.room === params.get('room') ? last : null) : last;
if (auto?.room && auto?.name) {
  // show what we had while the connection comes up (on a train, in a cellar…)
  const cached = readJSON(CACHE(auto.room));
  if (cached) {
    Object.assign(store, { me: auto.name, room: auto.room, sheets: cached.sheets || [], chat: cached.chat || [], settings: cached.settings || null, notes: [] });
    $('#room-name').textContent = auto.room;
    $('#join').hidden = true;
    $('#app').hidden = false;
    setOnline(false);
    queueMicrotask(renderAll); // once the rest of this file has run
  }
  setTimeout(() => {
    if (joined) return; // Lantern Plus got there first
    form.room.value = auto.room;
    form.name.value = auto.name;
    const go = () => { if (!joined) form.requestSubmit(); };
    if (socket.connected) go(); else socket.once('connect', go);
  }, 150);
}

function setOnline(on) {
  $('#ph-conn').classList.toggle('off', !on);
  $('#ph-conn').title = on ? 'Connected' : 'Reconnecting…';
  $('#ph-offline').hidden = on;
  document.body.classList.toggle('offline', !on);
}

const saveCache = debounce(() => {
  if (!store.room || !store.me) return;
  writeJSON(CACHE(store.room), {
    at: Date.now(),
    settings: store.settings,
    sheets: myCharacters(store.sheets, store.me, store.isGM),
    chat: store.chat.slice(-60),
  });
}, 1500);

// ---------- live events ----------
initRolls(socket);
initSheets(socket);
initNotes(socket);
initPlugins(socket);

socket.on('settings', (st) => { store.settings = st; store.emit('settings', st); renderDiceQuick(); renderTable(); saveCache(); });
socket.on('scene', (sc) => { store.scene = sc; $('#ph-scene').textContent = sc?.name || ''; renderChars(); });
socket.on('sheets', (sheets) => { store.sheets = sheets; store.emit('sheets', sheets); renderChars(); saveCache(); });
socket.on('presence', (users) => { store.users = users; renderPeople(); renderTo(); });
let combatSeen = false; // the first combat event after joining is the state of play, not news
socket.on('combat', (c) => {
  const before = store.combat;
  store.combat = c || { active: false, entries: [] };
  if (combatSeen && c?.active && !before?.active) { badge('table'); notify('A fight starts', 'the turn order is on the Table tab', 'combat'); }
  combatSeen = true;
  renderChars(); renderTable(); renderTurn();
});
socket.on('clocks', (list) => { store.clocks = Array.isArray(list) ? list : []; renderTable(); });
socket.on('page', (pg) => { store.page = pg; renderTable(); if (pg?.title) $('#room-name').textContent = pg.title; });
socket.on('chat:history', (msgs) => { store.chat = msgs; renderChat(); renderHandouts(); renderMyRolls(); saveCache(); });
socket.on('chat', (m) => {
  store.chat.push(m);
  addMessage(m); scrollChat();
  if (m.kind === 'handout' || m.kind === 'card') renderHandouts();
  if (m.kind === 'roll' && m.from === store.me) { showLast(m); renderMyRolls(); }
  const a = alertFor(m, store.me);
  if (a) { badge(a.kind === 'handout' ? 'handouts' : 'chat'); notify(a.title, a.body, a.kind); if (a.kind === 'handout' && (m.kind === 'handout' || m.kind === 'card')) openHandout(m); }
  else if (m.from !== store.me && m.kind !== 'roll') badge('chat');
  saveCache();
});
store.on('notes', () => renderNotesList());
store.on('plugins', renderDiceQuick);

function renderAll() { renderChars(); renderChat(); renderHandouts(); renderMyRolls(); renderDiceQuick(); renderTable(); renderPeople(); renderTo(); renderTurn(); renderNotesList(); }

// ---------- tabs ----------
let view = 'me';
function show(v) {
  view = v;
  $$('.ph-nav [data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  $$('.ph-view').forEach((s) => s.classList.toggle('active', s.dataset.view === v));
  const b = $(`.ph-nav [data-view="${v}"] .ph-badge`);
  if (b) { b.hidden = true; b.textContent = ''; }
  if (v === 'chat') scrollChat(true);
  localStorage.setItem('lantern.phone.view', v);
}
$$('.ph-nav [data-view]').forEach((b) => (b.onclick = () => show(b.dataset.view)));
show(localStorage.getItem('lantern.phone.view') || 'me');
function badge(v) {
  if (v === view && document.visibilityState === 'visible') return;
  const b = $(`.ph-nav [data-view="${v}"] .ph-badge`);
  if (!b) return;
  b.textContent = String((+b.textContent || 0) + 1);
  b.hidden = false;
}

// ---------- your characters ----------
const barOf = (sh) => { try { return systemFor(sh.system).bar?.(sh.data) || null; } catch { return null; } };
const initials = (n) => esc(String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase());

let hadNone = false;
function renderChars() {
  const box = $('#ph-chars');
  if (!box || !store.me) return;
  const chars = myCharacters(store.sheets, store.me, store.isGM);
  if (!chars.length) {
    box.innerHTML = `<div class="ph-empty"><p><b>No character here yet.</b></p><p class="muted">Make one below with <i>Quick character</i> or <i>New sheet</i>, or ask the GM to hand you one.</p></div>`;
    $('.ph-more').open = true;
    hadNone = true;
    return;
  }
  if (hadNone) { $('.ph-more').open = false; hadNone = false; } // the character they just made is on top now
  box.innerHTML = chars.map((sh) => {
    const sbar = barOf(sh);
    const st = statusFor({ sheet: sh, scene: store.scene, combat: store.combat, me: store.me, sheetBar: sbar });
    const hp = hpField(sh.data, sbar);
    const pct = st.bar ? Math.max(0, Math.min(100, (st.bar.cur / st.bar.max) * 100)) : 0;
    const sys = systemFor(sh.system);
    return `<article class="ph-char ${st.myTurn ? 'turn' : ''}" data-id="${esc(sh.id)}">
      <div class="ph-char-head">
        ${st.image ? `<img class="ph-face" src="${esc(serverUrl(st.image))}" alt="">` : `<span class="ph-face ph-initials">${initials(st.name)}</span>`}
        <div class="ph-char-name"><h2>${esc(st.name)}</h2><small class="muted">${esc(sys.name)}${st.onMap ? ' · on the map' : ''}${st.fallen ? ' · knocked over' : ''}</small></div>
        <button class="btn primary" data-open="${esc(sh.id)}">Sheet</button>
      </div>
      ${st.bar ? `<div class="ph-bar ${pct <= 25 ? 'low' : pct <= 50 ? 'mid' : ''}"><span style="width:${pct}%"></span><b>${st.bar.cur} / ${st.bar.max}${st.temp ? ` <small>+${st.temp} temp</small>` : ''}</b><i>${esc(hurtWord(st.bar))}</i></div>` : ''}
      ${hp && canEdit(sh) ? `<div class="ph-hp" role="group" aria-label="Change hit points">
        <button data-hp="-5">−5</button><button data-hp="-1">−1</button><span class="muted small">HP</span><button data-hp="1">+1</button><button data-hp="5">+5</button></div>` : ''}
      ${st.conditions.length ? `<div class="ph-conds">${st.conditions.map((c) => `<span class="ph-cond">${esc(c.name)}${c.rounds != null ? ` <small>${c.rounds} rd</small>` : ''}</span>`).join('')}</div>` : ''}
      ${st.inCombat ? `<div class="ph-init">${st.myTurn ? '<b class="ph-yourturn">⚔️ Your turn</b>' : st.upNext ? '<b>⏳ You’re up next</b>' : ''}<span class="muted">Initiative</span> <b>${st.init ?? '—'}</b>${st.init == null && st.entryId ? ` <input type="number" inputmode="numeric" class="ph-initin" data-entry="${esc(st.entryId)}" placeholder="Set" aria-label="Your initiative">` : ''}</div>` : ''}
    </article>`;
  }).join('');
  renderTurn();
}
const canEdit = (sh) => store.isGM || sh.owner === store.me;
$('#ph-chars').addEventListener('click', (e) => {
  const o = e.target.closest('[data-open]');
  if (o) return openSheet(o.dataset.open);
  const h = e.target.closest('[data-hp]');
  if (h) return changeHp(h.closest('[data-id]').dataset.id, +h.dataset.hp);
});
$('#ph-chars').addEventListener('change', (e) => {
  const i = e.target.closest('.ph-initin');
  if (i && i.value !== '') call(socket, 'combat:set-init', { id: i.dataset.entry, value: Number(i.value) }).catch((er) => toast(er.message, true));
});

// HP changes add up while you tap, then go to the server once
const hpPending = new Map();
const hpFlush = debounce(() => {
  for (const [id, delta] of hpPending) {
    const sh = store.sheets.find((s) => s.id === id);
    if (!sh) continue;
    const sys = systemFor(sh.system);
    const field = hpField(sh.data, barOf(sh));
    const data = adjustHp(sh.data, delta, { max: field?.max ?? null, floor: sh.system === 'dnd5e' || sh.system === 'cpr' ? 0 : -999 });
    call(socket, 'sheet:update', { id, data, bar: sys.bar ? sys.bar(data) : undefined }).catch((er) => toast(er.message, true));
  }
  hpPending.clear();
}, 600);
function changeHp(id, d) {
  hpPending.set(id, (hpPending.get(id) || 0) + d);
  const card = $(`.ph-char[data-id="${CSS.escape(id)}"] .ph-bar b`);
  if (card) card.textContent = `${card.textContent.split(' ')[0]} (${hpPending.get(id) > 0 ? '+' : ''}${hpPending.get(id)})`;
  navigator.vibrate?.(10);
  hpFlush();
}

// ---------- turn banner ----------
let lastTurnKey = '';
function renderTurn() {
  const el = $('#ph-turn');
  const chars = store.me ? myCharacters(store.sheets, store.me, store.isGM) : [];
  const sts = chars.map((sh) => statusFor({ sheet: sh, scene: store.scene, combat: store.combat, me: store.me, sheetBar: barOf(sh) }));
  const now = sts.find((s) => s.myTurn);
  const next = sts.find((s) => s.upNext);
  el.hidden = !now && !next;
  el.className = `ph-turn ${now ? 'now' : ''}`;
  el.textContent = now ? `⚔️ ${now.name}: it’s your turn!` : next ? `⏳ ${next.name} is up next` : '';
  const key = now ? `${store.combat.round}:${now.id}` : '';
  if (key && key !== lastTurnKey) { navigator.vibrate?.([120, 60, 120]); notify('Your turn!', `${now.name}, it's your turn.`, 'turn'); }
  lastTurnKey = key;
}

// ---------- dice ----------
const expr = $('#ph-expr');
$('#ph-dice').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  navigator.vibrate?.(8);
  if (b.dataset.mod) {
    const m = /^(.*?)([+-]\d+)?$/.exec(expr.value.trim());
    const cur = Number(m[2] || 0) + Number(b.dataset.mod);
    expr.value = `${m[1]}${cur ? (cur > 0 ? `+${cur}` : cur) : ''}`;
    return;
  }
  const d = b.dataset.d;
  const tail = /([+-]\d+)$/.exec(expr.value)?.[1] || '';
  const parts = expr.value.replace(/[+-]\d+$/, '').split('+').filter(Boolean);
  const idx = parts.findIndex((p) => new RegExp(`^\\d*d${d}$`).test(p));
  if (idx >= 0) parts[idx] = `${(parseInt(parts[idx], 10) || 1) + 1}d${d}`;
  else parts.push(`1d${d}`);
  expr.value = parts.join('+') + tail;
});
$('#ph-clear').onclick = () => { expr.value = ''; };
const gmRolls = $('#gm-only-rolls');
gmRolls.checked = localStorage.getItem('lantern.gmRolls') === '1';
gmRolls.onchange = () => localStorage.setItem('lantern.gmRolls', gmRolls.checked ? '1' : '0');
async function doRoll(ex, label) {
  if (!ex) return toast('Tap some dice first, or type e.g. 2d6+1', true);
  $('#ph-roll').disabled = true;
  try { await roll(ex, { label: label || undefined }); } finally { $('#ph-roll').disabled = false; }
}
$('#ph-roll').onclick = () => doRoll(expr.value.trim(), $('#ph-label').value.trim());
expr.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#ph-roll').click(); } };

function renderDiceQuick() {
  const box = $('#ph-quick');
  const list = MACROS[store.settings?.ruleset] || [];
  const extra = pluginQuickRolls();
  const name = RULESET_INFO[store.settings?.ruleset]?.name || '';
  box.innerHTML = (list.length || extra.length ? `<p class="muted small">${esc(name || 'This game')}</p>` : '')
    + list.map(([l, e]) => `<button class="btn" data-expr="${esc(e)}">${esc(l)}</button>`).join('')
    + extra.map((q, i) => `<button class="btn" data-plugin-roll="${i}">${esc(q.name)}</button>`).join('');
  box.querySelectorAll('[data-expr]').forEach((b) => (b.onclick = () => doRoll(b.dataset.expr, b.textContent)));
  box.querySelectorAll('[data-plugin-roll]').forEach((b) => (b.onclick = () => extra[+b.dataset.pluginRoll].run()));
}
function showLast(m) {
  const t = m.result?.total;
  $('#ph-last').innerHTML = `<div class="ph-total">${esc(t ?? '')}</div><div class="ph-lastlabel">${esc(m.label || m.result?.expr || '')}${m.visibility === 'gm' ? ' <span class="tag gm">to GM</span>' : ''}</div>${renderRollCard(m)}`;
  $('#ph-last').classList.remove('pop'); void $('#ph-last').offsetWidth; $('#ph-last').classList.add('pop');
  navigator.vibrate?.(30);
}
function renderMyRolls() {
  const mine = store.chat.filter((m) => m.kind === 'roll' && m.from === store.me).slice(-15).reverse();
  $('#ph-myrolls').innerHTML = mine.map((m) => `<li class="msg"><div class="who"><b>${esc(m.label || m.result?.expr || 'Roll')}</b><time>${fmtTime(m.ts)}</time></div>${renderRollCard(m)}</li>`).join('')
    || '<li class="muted small">Nothing rolled yet.</li>';
}

// ---------- chat ----------
const fmtTime = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function messageHtml(m) {
  const tags = [
    m.isGM ? '<span class="tag gm">GM</span>' : '',
    m.visibility === 'gm' ? '<span class="tag gm">to GM</span>' : '',
    m.visibility === 'whisper' ? `<span class="tag">to ${esc((m.to || []).join(', '))}</span>` : '',
  ].join('');
  const body = m.kind === 'roll' ? renderRollCard(m)
    : m.kind === 'handout' || m.kind === 'card' ? `<button class="handout" data-ph-handout="${esc(m.id)}"><img src="${esc(serverUrl(m.image))}" alt="" loading="lazy"><span>${esc(m.caption || 'Handout')}</span></button>`
    : m.kind === 'note' ? `<button class="notecard" data-note="${esc(m.noteId)}"><span class="muted small">Shared a note</span><b>${esc(m.text)}</b></button>`
    : m.kind === 'prop' ? `<div class="body muted">Shared a screen: open the full table to use it.</div>`
    : `<div class="body">${esc(m.text)}</div>`;
  return `<li class="msg ${m.visibility === 'whisper' ? 'whisper' : ''} ${m.from === store.me ? 'mine' : ''}"><div class="who"><span style="color:${esc(m.color || '#ccc')}">${esc(m.from)}</span>${tags}<time>${fmtTime(m.ts)}</time></div>${body}</li>`;
}
function renderChat() { $('#chat-log').innerHTML = store.chat.map(messageHtml).join(''); scrollChat(true); }
function addMessage(m) { $('#chat-log').insertAdjacentHTML('beforeend', messageHtml(m)); }
let pinned = true;
$('#chat-log').addEventListener('scroll', (e) => { const l = e.target; if (l.clientHeight) pinned = l.scrollHeight - l.scrollTop - l.clientHeight < 120; });
function scrollChat(force) { const l = $('#chat-log'); if (force || pinned) l.scrollTop = l.scrollHeight; }

function renderTo() {
  const sel = $('#ph-to');
  const was = sel.value;
  const names = [...new Set((store.users || []).filter((u) => u.name !== store.me).map((u) => u.name))];
  sel.innerHTML = `<option value="">Everyone</option>${store.isGM ? '' : '<option value="@gm">The GM only</option>'}${names.map((n) => `<option value="${esc(n)}">Whisper to ${esc(n)}</option>`).join('')}`;
  if ([...sel.options].some((o) => o.value === was)) sel.value = was;
  sel.classList.toggle('secret', !!sel.value);
}
$('#ph-to').onchange = (e) => e.target.classList.toggle('secret', !!e.target.value);
const input = $('#ph-chat-input');
input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = `${Math.min(120, input.scrollHeight)}px`; });
input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); sendChat(); } });
$('#ph-chat-form').addEventListener('submit', (e) => { e.preventDefault(); sendChat(); });
async function sendChat() {
  const text = input.value.trim();
  if (!text) return;
  const to = $('#ph-to').value;
  let m;
  if ((m = /^\/(r|roll|gr|gmroll)\s+(.+)$/i.exec(text))) {
    const [, cmd, rest] = m;
    const [, ex, label] = /^(\S+)\s*(.*)$/.exec(rest);
    input.value = '';
    await roll(ex, { label: label || undefined, visibility: /^g/i.test(cmd) || to === '@gm' ? 'gm' : undefined });
    return;
  }
  const payload = to === '@gm' ? { text, gm: true } : to ? { text, to: [to] } : { text };
  input.value = ''; input.style.height = 'auto';
  call(socket, 'chat:send', payload).catch((er) => { toast(er.message, true); input.value = text; });
}

// ---------- handouts and notes ----------
function renderHandouts() {
  const list = store.chat.filter((m) => m.kind === 'handout' || m.kind === 'card').reverse();
  const seen = new Set();
  const uniq = list.filter((m) => (seen.has(m.image) ? false : seen.add(m.image)));
  $('#ph-handouts').innerHTML = uniq.length ? uniq.map((m) => `<button class="ph-ho" data-ph-handout="${esc(m.id)}"><img src="${esc(serverUrl(m.image))}" alt="" loading="lazy"><span>${esc(m.caption || 'Handout')}</span>${m.visibility === 'whisper' ? '<small class="tag">just you</small>' : ''}</button>`).join('')
    : '<p class="muted small">Pictures the GM shows you land here: letters, maps, photos.</p>';
}
document.addEventListener('click', (e) => {
  const h = e.target.closest('[data-ph-handout]');
  if (h) { const m = store.chat.find((x) => x.id === h.dataset.phHandout); if (m) openHandout(m); return; }
  const x = e.target.closest('[data-xref], [data-note]');
  if (!x) return;
  e.preventDefault();
  if (x.dataset.note) return openNote(x.dataset.note);
  if (x.dataset.xref === 'note') openNoteByTitle(x.dataset.title);
});
$('#ph-new-note').onclick = newNote;

const viewer = $('#ph-viewer');
function openHandout(m) {
  $('#ph-viewer-title').textContent = m.caption || 'Handout';
  const img = $('#ph-viewer-img');
  img.src = serverUrl(m.image);
  img.classList.remove('zoomed');
  if (viewer.hidden) pushBack();
  viewer.hidden = false;
}
const closeViewer = () => { viewer.hidden = true; };
$('#ph-viewer-close').onclick = () => { closeViewer(); popBack(); };
$('#ph-viewer-img').ondblclick = (e) => e.target.classList.toggle('zoomed');

// ---------- the table: turn order, pools, clocks, who's here ----------
function renderTable() {
  const c = store.combat;
  const mineIds = new Set();
  for (const sh of (store.me ? myCharacters(store.sheets, store.me, store.isGM) : [])) {
    const st = statusFor({ sheet: sh, scene: store.scene, combat: c, me: store.me });
    if (st.entryId) mineIds.add(st.entryId);
  }
  $('#ph-combat').innerHTML = c?.active && c.entries?.length ? `<h3 class="ph-h">Round ${c.round || 1}</h3>
    <ol class="ph-order">${c.entries.map((e, i) => {
      const bar = e.hp && e.hp.max ? `${e.hp.cur}/${e.hp.max}` : e.status || '';
      return `<li class="${i === c.turn ? 'now' : ''} ${mineIds.has(e.id) ? 'mine' : ''} ${e.side}">
        <span class="ph-oi">${e.init ?? '–'}</span><span class="ph-on">${esc(e.name)}${(e.conditions || []).map((x) => ` <small class="ph-cond">${esc(x.name)}</small>`).join('')}</span><span class="ph-ohp muted small">${esc(bar)}</span></li>`;
    }).join('')}</ol>`
    : '<p class="muted small ph-calm">No fight on. When the GM starts combat, the turn order shows here and your phone buzzes on your turn.</p>';
  // 2d20's shared pools
  const st = store.settings || {};
  $('#ph-pools').innerHTML = st.ruleset === '2d20' ? (() => {
    const p = { momentum: 0, threat: 0, ...(st.pools || {}) };
    return `<h3 class="ph-h">Pools</h3><div class="ph-pools"><div><span>Momentum</span><b>${p.momentum}</b><button data-pool="momentum" data-d="-1">−</button><button data-pool="momentum" data-d="1">+</button></div><div><span>Threat</span><b>${p.threat}</b></div></div>`;
  })() : '';
  // clocks (only the ones the GM hasn't kept secret reach us)
  const clocks = store.clocks || [];
  $('#ph-clocks').innerHTML = clocks.length ? `<h3 class="ph-h">Clocks</h3><div class="ph-clocks">${clocks.map((k) => `<div class="ph-clock"><svg viewBox="-1 -1 2 2" aria-hidden="true">${clockSvg(k)}</svg><span>${esc(k.name)}<small class="muted"> ${k.filled}/${k.size}</small></span></div>`).join('')}</div>` : '';
  const pg = store.page;
  $('#ph-page').innerHTML = pg?.nextSession ? `<p class="muted small">Next session: <b>${esc(new Date(pg.nextSession).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</b></p>` : '';
}
function clockSvg(k) {
  const n = k.size || 4;
  let out = '';
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2;
    const p = (a) => `${(0.92 * Math.cos(a)).toFixed(3)} ${(0.92 * Math.sin(a)).toFixed(3)}`;
    out += `<path d="M0 0 L${p(a0)} A0.92 0.92 0 0 1 ${p(a1)} Z" fill="${i < k.filled ? esc(k.color || '#e8a33d') : 'transparent'}" stroke="#ece8e1" stroke-width="0.05"/>`;
  }
  return out;
}
$('#ph-pools').addEventListener('click', (e) => {
  const b = e.target.closest('[data-pool]');
  if (!b) return;
  const cur = store.settings?.pools?.[b.dataset.pool] || 0;
  call(socket, 'pools:set', { [b.dataset.pool]: cur + Number(b.dataset.d) }).catch((er) => toast(er.message, true));
});
function renderPeople() {
  const users = (store.users || []).filter((u, i, a) => a.findIndex((x) => x.name === u.name) === i);
  $('#ph-people').innerHTML = users.map((u) => `<li><span class="dot" style="background:${esc(u.color)}"></span>${esc(u.name)}${u.isGM ? ' <span class="tag gm">GM</span>' : ''}${u.name === store.me ? ' <span class="muted small">(you)</span>' : ''}</li>`).join('');
}

// ---------- full-screen windows and the back button ----------
// Sheets and notes open in the table's windows, which fill the screen here. Android's back button closes them.
let backDepth = 0;      // history entries we added for open windows
let ignorePop = 0;      // history.back() calls of our own, not the back button
let closingFromBack = false;
function pushBack() { history.pushState({ phBack: true }, ''); backDepth++; }
function popBack() { if (backDepth > 0) { backDepth--; ignorePop++; history.back(); } }
addEventListener('popstate', () => {
  if (ignorePop) { ignorePop--; return; }
  backDepth = Math.max(0, backDepth - 1);
  closingFromBack = true;
  setTimeout(() => { closingFromBack = false; }, 0);
  if (!viewer.hidden) return closeViewer();
  $$('#windows .window').at(-1)?.querySelector('.close')?.click();
});
new MutationObserver((muts) => {
  for (const m of muts) {
    for (const n of m.addedNodes) if (n.classList?.contains('window')) pushBack();
    for (const n of m.removedNodes) if (n.classList?.contains('window') && !closingFromBack) popBack();
  }
}).observe($('#windows'), { childList: true });

// ---------- alerts, app badge, keeping the screen on ----------
let swReg = null;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/phone-sw.js', { scope: '/phone' }).then((r) => { swReg = r; }).catch(() => {});
}
function notify(title, body, tag) {
  navigator.vibrate?.([80, 40, 80]);
  if (document.visibilityState === 'visible') { if (tag !== 'turn') toast(`${title}${body ? `: ${body}` : ''}`); return; }
  navigator.setAppBadge?.().catch?.(() => {});
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { body, tag: `lantern-${tag}`, icon: '/icons/lantern-192.png', badge: '/icons/lantern-192.png', renotify: true, data: { url: location.href } };
  if (swReg?.showNotification) swReg.showNotification(title, opts).catch(() => {});
  else try { new Notification(title, opts); } catch { /* not allowed here */ }
}
function clearAppBadge() { navigator.clearAppBadge?.().catch?.(() => {}); }

let wakeLock = null;
let wantAwake = localStorage.getItem('lantern.phone.awake') === '1';
async function keepAwake(on) {
  wantAwake = on;
  localStorage.setItem('lantern.phone.awake', on ? '1' : '0');
  try {
    if (on && !wakeLock && navigator.wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* the browser said no (battery saver) */ }
  renderMenu();
}
if (wantAwake) keepAwake(true);

// ---------- the ⋯ menu ----------
let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; renderMenu(); });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function renderMenu() {
  const m = $('#ph-menu');
  m.querySelector('[data-menu=install]').hidden = standalone() || (!installPrompt && !isIOS);
  const al = m.querySelector('[data-menu=alerts]');
  al.hidden = !('Notification' in window);
  al.textContent = window.Notification?.permission === 'granted' ? '🔔 Alerts are on' : '🔔 Alerts when the phone is locked';
  m.querySelector('[data-menu=awake]').textContent = wakeLock || wantAwake ? '☀️ Screen stays on (tap to stop)' : '☀️ Keep the screen on';
  m.querySelector('[data-menu=home]').hidden = $('#my-games-link').hidden;
}
$('#ph-menu-btn').onclick = (e) => { e.stopPropagation(); renderMenu(); $('#ph-menu').hidden = !$('#ph-menu').hidden; };
document.addEventListener('click', (e) => { if (!e.target.closest('#ph-menu')) $('#ph-menu').hidden = true; });
$('#ph-menu').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-menu]');
  if (!b) return;
  $('#ph-menu').hidden = true;
  const what = b.dataset.menu;
  if (what === 'install') {
    if (installPrompt) { installPrompt.prompt(); installPrompt = null; } else toast('In Safari: tap Share, then “Add to Home Screen”.');
  } else if (what === 'alerts') {
    if (Notification.permission === 'granted') return toast('Alerts are on. Turn them off in your phone’s settings for this site.');
    if (isIOS && !standalone()) return toast('On an iPhone, add Lantern to your Home Screen first, then turn alerts on from there.', true);
    const p = await Notification.requestPermission();
    toast(p === 'granted' ? 'Alerts on: your turn, whispers and handouts.' : 'Alerts are blocked. Allow them in your browser’s site settings.', p !== 'granted');
  } else if (what === 'awake') {
    if (!navigator.wakeLock) return toast('This browser can’t keep the screen on.', true);
    keepAwake(!(wakeLock || wantAwake));
  } else if (what === 'table') {
    location.href = `/?room=${encodeURIComponent(store.room || '')}`;
  } else if (what === 'leave') {
    localStorage.removeItem(LAST);
    if (store.room) localStorage.removeItem(CACHE(store.room));
    location.href = '/phone';
  }
});
