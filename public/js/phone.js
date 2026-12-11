// On a phone: Lantern as a character sheet first. The sheet fills the screen, with a bar along the bottom for
// Sheet, Dice, Chat, Map and More (the full sidebar). Your own rolls pop up over the sheet, so you can roll from
// it without going to the chat. Turned on by a narrow screen, or ?phone=1 in the address; "Full table" in More
// turns it off on this device (and "Phone view" back on).
import { $, $$, store, esc, getWindow, allWindows } from './util.js';
import { openSheet } from './sheets.js';

const KEY = 'lantern.phone';
const pref = () => { try { return localStorage.getItem(KEY); } catch { return null; } }; // 'on' | 'off' | null (automatic)
const narrow = matchMedia('(max-width: 700px)');
export const phoneWanted = () => new URLSearchParams(location.search).get('phone') === '1' || pref() === 'on' || (pref() !== 'off' && narrow.matches);

let view = 'sheet';
let sheetId = null;
let started = false;

export function initPhone(socket) {
  if (store.display) return; // the table display has its own layout
  const bar = document.createElement('nav');
  bar.id = 'phone-bar';
  bar.className = 'phone-bar';
  bar.innerHTML = [['sheet', '📜', 'Sheet'], ['dice', '🎲', 'Dice'], ['chat', '💬', 'Chat'], ['map', '🗺️', 'Map'], ['more', '☰', 'More']]
    .map(([k, i, t]) => `<button data-pv="${k}"><span aria-hidden="true">${i}</span>${t}<span class="pv-badge" hidden></span></button>`).join('');
  document.body.append(bar);
  bar.querySelectorAll('[data-pv]').forEach((b) => (b.onclick = () => show(b.dataset.pv)));
  // a switch in the sidebar, both ways
  const sw = document.createElement('button');
  sw.id = 'phone-switch';
  sw.className = 'btn ghost phone-switch';
  $('.sidebar')?.prepend(sw);
  sw.onclick = () => { try { localStorage.setItem(KEY, document.body.classList.contains('phone') ? 'off' : 'on'); } catch {} apply(); };
  narrow.addEventListener('change', apply);

  store.on('joined', () => { started = true; apply(); });
  store.on('sheets', () => { if (isOn() && view === 'sheet') showSheet(); });
  socket.on('chat', (m) => {
    if (!isOn()) return;
    if (m.kind === 'roll' && m.from === store.me && view !== 'chat') rollPop(m);
    else if (view !== 'chat' && m.from !== store.me) bar.querySelector('[data-pv=chat] .pv-badge').hidden = false;
  });
  apply();
}

const isOn = () => document.body.classList.contains('phone');

function apply() {
  const on = phoneWanted();
  document.body.classList.toggle('phone', on);
  const sw = $('#phone-switch');
  if (sw) sw.textContent = on ? '🖥 Full table on this device' : '📱 Phone view (character sheet first)';
  if (on && started) show(view);
  if (!on) { document.body.dataset.pv = ''; for (const [, w] of allWindows()) w.el.classList.remove('pv-docked'); }
}

/** Your character: the one you picked, else your own sheet, else the first one you can open. */
function mySheet() {
  const mine = store.sheets.filter((s) => s.owner === store.me);
  if (sheetId && store.sheets.some((s) => s.id === sheetId)) return sheetId;
  return (mine[0] || (store.isGM ? null : store.sheets[0]))?.id || null;
}

function tab(name) { document.querySelector(`.tabs [data-tab="${name}"]`)?.click(); }

function show(v) {
  view = v;
  document.body.dataset.pv = v;
  $$('#phone-bar [data-pv]').forEach((b) => b.classList.toggle('active', b.dataset.pv === v));
  if (v === 'chat') { $('#phone-bar [data-pv=chat] .pv-badge').hidden = true; tab('chat'); }
  if (v === 'dice') tab('dice');
  if (v === 'more' && ['chat', 'dice'].includes(document.querySelector('.tabs .active')?.dataset.tab)) tab('sheets');
  if (v === 'sheet') showSheet();
  if (v === 'map') import('./map.js').then((m) => setTimeout(() => m.fit(), 50));
}

function showSheet() {
  const id = mySheet();
  const box = $('#phone-nosheet') || Object.assign(document.createElement('div'), { id: 'phone-nosheet', className: 'phone-nosheet' });
  if (!box.isConnected) document.body.append(box);
  const others = store.sheets.filter((s) => s.owner === store.me || store.isGM);
  if (!id) {
    box.hidden = false;
    box.innerHTML = `<h2>Your character</h2>
      <p class="muted">${store.isGM ? 'Pick a sheet to keep open here.' : "You don't have a character in this game yet."}</p>
      ${others.length ? `<ul class="phone-pick">${others.map((s) => `<li><button data-sid="${s.id}">${esc(s.data?.name || 'Unnamed')}</button></li>`).join('')}</ul>` : ''}
      <div class="row"><button class="btn primary" data-a="new">+ New sheet</button><button class="btn" data-a="quick">🎲 Quick character</button></div>`;
    box.querySelectorAll('[data-sid]').forEach((b) => (b.onclick = () => { sheetId = b.dataset.sid; showSheet(); }));
    box.querySelector('[data-a=new]').onclick = () => { tab('sheets'); show('more'); $('#new-sheet')?.click(); };
    box.querySelector('[data-a=quick]').onclick = () => { $('#quick-char')?.click(); };
    return;
  }
  box.hidden = true;
  sheetId = id;
  if (!getWindow(`sheet:${id}`)) openSheet(id); // already open: the sheets module keeps it up to date (and won't clobber typing)
  const w = getWindow(`sheet:${id}`);
  if (!w) return;
  w.el.classList.add('pv-docked', 'pv-sheet');
  // more than one character: a switcher in the window's header
  const mine = store.sheets.filter((s) => s.owner === store.me);
  let pick = w.el.querySelector('.pv-switch');
  if (mine.length > 1) {
    if (!pick) { pick = document.createElement('select'); pick.className = 'pv-switch'; w.el.querySelector('.win-head .title').after(pick); }
    pick.innerHTML = mine.map((s) => `<option value="${s.id}" ${s.id === id ? 'selected' : ''}>${esc(s.data?.name || 'Unnamed')}</option>`).join('');
    pick.onchange = () => { sheetId = pick.value; w.close(); showSheet(); };
  } else pick?.remove();
}

/** Your roll, big, over the sheet for a few seconds (tap to close). */
let popTimer = null;
function rollPop(m) {
  let el = $('#phone-roll');
  if (!el) { el = Object.assign(document.createElement('div'), { id: 'phone-roll', className: 'phone-roll' }); document.body.append(el); el.onclick = () => el.classList.remove('show'); }
  const r = m.result || {};
  const total = r.total ?? (Array.isArray(r.parts) ? '' : '');
  const outcome = m.outcome?.text || m.meta?.outcome?.text || r.outcomeText || '';
  el.innerHTML = `<div class="pr-label">${esc(m.label || r.expr || 'Roll')}</div><div class="pr-total">${esc(String(total ?? ''))}</div>
    <div class="pr-expr muted">${esc(r.expr || '')}${outcome ? ` · ${esc(outcome)}` : ''}</div>`;
  el.classList.add('show');
  clearTimeout(popTimer);
  popTimer = setTimeout(() => el.classList.remove('show'), 4500);
}
