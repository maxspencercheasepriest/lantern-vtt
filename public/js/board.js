// The investigation board: cork boards with pinned photos, documents, maps, clippings, notes and suspect cards,
// tied together with string. Shared boards are everyone's; the GM also has private ones (the real solution) and can
// pin evidence hidden, then reveal it. Lantern never says whether a theory is right.
// Server: board:* events, `boards` (all you can see) and `board` (one changed). Pure rules in shared/board.js.
import { $, $$, esc, store, call, toast, uploadImage, openWindow } from './util.js';
import { ITEM_TYPES, NOTE_COLORS, STRING_COLORS, SUSPECT_STATUS, BOARD_SIZE } from '../../shared/board.js';

let socket;
let boards = [];
let handouts = [];
let current = localStorage.getItem('lantern.board') || null;
let zoom = Number(localStorage.getItem('lantern.boardZoom')) || 0.6;
let stringColor = 'red';
let stringFrom = null; // item id while tying a string
let drag = null; // { id, sx, sy, ox, oy, moved } while moving an item
let dirty = false; // an update arrived mid-drag
let win = null;
const seen = new Map(); // board id -> visible item count (for the "new evidence" dot)

const STATUS_TEXT = { unknown: 'Unknown', suspect: 'Suspect', cleared: 'Cleared', missing: 'Missing', dead: 'Dead', culprit: 'Culprit?' };
const board = () => boards.find((b) => b.id === current) || null;
const canEdit = (x) => store.isGM || x.by === store.me;
const send = (evt, p) => call(socket, evt, p).catch((e) => { toast(e.message, true); throw e; });

export function initBoards(s) {
  socket = s;
  const btn = document.createElement('button');
  btn.id = 'board-btn';
  btn.className = 'campaign-btn';
  btn.title = 'The investigation board: clues, suspects and string';
  btn.innerHTML = '🕵 Board<span class="bd-dot" hidden></span>';
  btn.onclick = () => openBoard();
  $('#campaign-btn')?.after(btn);
  socket.on('boards', (list) => {
    boards = Array.isArray(list) ? list : [];
    for (const b of boards) if (!seen.has(b.id)) seen.set(b.id, b.items.length);
    if (!board()) current = boards.find((b) => b.kind === 'shared')?.id || boards[0]?.id || null;
    render();
  });
  socket.on('board', (b) => {
    const i = boards.findIndex((x) => x.id === b.id);
    if (i < 0) boards.push(b); else boards[i] = b;
    const before = seen.get(b.id) ?? 0;
    if (!win && b.items.length > before && b.items.some((x) => x.by !== store.me)) $('.bd-dot', btn).hidden = false;
    if (win) seen.set(b.id, b.items.length);
    if (b.id === current) render();
  });
  socket.on('handouts', (list) => { handouts = Array.isArray(list) ? list : []; });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && stringFrom) { stringFrom = null; render(); }
  });
}

export function openBoard(id) {
  if (id) current = id;
  const w = openWindow('board', {
    title: 'Investigation board', width: Math.min(1180, innerWidth - 40), height: Math.min(760, innerHeight - 60),
    onClose: () => { win = null; stringFrom = null; },
  });
  win = w;
  w.body.classList.add('bd-win');
  $('#board-btn .bd-dot').hidden = true;
  for (const b of boards) seen.set(b.id, b.items.length);
  if (!w.existed) wire(w.body);
  render();
}

// ---------- drawing ----------

function render() {
  if (!win) return;
  if (drag) { dirty = true; return; }
  if (!$('.bd-main', win.body)) win.body.innerHTML = '<div class="bd-main"></div><div class="bd-form" hidden></div>';
  const body = $('.bd-main', win.body);
  const b = board();
  if (b) localStorage.setItem('lantern.board', b.id);
  const scroll = $('.bd-wrap', body) ? { l: $('.bd-wrap', body).scrollLeft, t: $('.bd-wrap', body).scrollTop } : null;
  body.innerHTML = `
    <div class="bd-bar">
      <div class="bd-tabs">${boards.map((x) => `<button class="bd-tab ${x.id === current ? 'on' : ''} ${x.kind === 'gm' ? 'gm' : ''}" data-board="${esc(x.id)}" title="${x.kind === 'gm' ? 'Only you can see this board' : 'Everyone at the table sees this board'}">${x.kind === 'gm' ? '🔒 ' : ''}${esc(x.name)}</button>`).join('')}
        <button class="bd-tab bd-new" data-a="newboard" title="Start another board">＋</button></div>
      ${b ? `<div class="bd-tools-row">
        ${['note', 'suspect', 'clipping', 'photo', 'document', 'map'].map((t) => `<button class="b" data-add="${t}" title="Pin a ${ITEM_TYPES[t].name.toLowerCase()}">${ITEM_TYPES[t].icon} ${ITEM_TYPES[t].name}</button>`).join('')}
        ${store.isGM ? '<button class="b" data-a="evidence" title="Pin one of your handouts (hidden until you reveal it)">🗂 Evidence…</button>' : ''}
        <span class="bd-sep"></span>
        <span class="bd-strings-pick" title="String colour">${Object.entries(STRING_COLORS).map(([k, c]) => `<button class="sw ${k === stringColor ? 'on' : ''}" data-string="${k}" style="background:${c}" title="${k} string"></button>`).join('')}</span>
        <span class="bd-sep"></span>
        <button class="b" data-zoom="-1" title="Zoom out">−</button><button class="b" data-zoom="0" title="Fit the board">${Math.round(zoom * 100)}%</button><button class="b" data-zoom="1" title="Zoom in">＋</button>
        ${canEdit(b) ? `<button class="b" data-a="editboard" title="Rename this board">✎</button><button class="b" data-a="delboard" title="Take this board down">🗑</button>` : ''}
      </div>` : ''}
    </div>
    ${stringFrom ? '<div class="bd-hint">🧵 Click what it connects to. Esc to stop.</div>' : ''}
    ${b ? `<div class="bd-wrap ${b.kind === 'gm' ? 'gm' : ''} ${stringFrom ? 'tying' : ''}">
      <div class="bd-sizer" style="width:${BOARD_SIZE.w * zoom}px;height:${BOARD_SIZE.h * zoom}px">
        <div class="bd-surface" style="width:${BOARD_SIZE.w}px;height:${BOARD_SIZE.h}px;transform:scale(${zoom})">
          ${b.kind === 'gm' ? '<div class="bd-stamp">GM ONLY · the truth</div>' : ''}
          ${b.items.map(itemHtml).join('')}
          <svg class="bd-svg" width="${BOARD_SIZE.w}" height="${BOARD_SIZE.h}"></svg>
        </div>
      </div>
    </div>` : `<div class="bd-empty"><p>No boards yet.</p><p class="muted">A board is a cork board for clues: pin photos, documents, maps, clippings, notes and suspects, then tie them together with string.</p><button class="btn primary" data-a="newboard">＋ Start a board</button></div>`}`;
  if (b) drawStrings();
  const wrap = $('.bd-wrap', body);
  if (wrap && scroll) { wrap.scrollLeft = scroll.l; wrap.scrollTop = scroll.t; }
}

function itemHtml(it) {
  const t = it.type;
  const pic = it.image ? `<img src="${esc(it.image)}" alt="" draggable="false">` : '';
  const tools = `<span class="bd-itools">
    <button data-i="string" title="Tie a string from here">🧵</button>
    ${canEdit(it) ? '<button data-i="edit" title="Edit">✎</button>' : ''}
    ${store.isGM && board()?.kind === 'shared' ? `<button data-i="reveal" title="${it.hidden ? 'Reveal to the players' : 'Hide from the players'}">${it.hidden ? '👁 Reveal' : '🙈'}</button>` : ''}
    ${store.isGM && boards.length > 1 ? '<button data-i="copy" title="Copy to another board">⧉</button>' : ''}
    ${canEdit(it) ? '<button data-i="del" title="Take it down">✕</button>' : ''}</span>`;
  let inner = '';
  if (t === 'photo') inner = `<div class="ph">${pic || '<div class="noimg">📷</div>'}</div><div class="cap hand">${esc(it.title)}</div>`;
  else if (t === 'map') inner = `${pic || '<div class="noimg">🗺</div>'}${it.title ? `<div class="cap hand">${esc(it.title)}</div>` : ''}`;
  else if (t === 'document') inner = `${it.title ? `<div class="dt">${esc(it.title)}</div>` : ''}${pic}${it.text ? `<div class="type">${esc(it.text)}</div>` : ''}`;
  else if (t === 'clipping') inner = `${it.title ? `<div class="hl">${esc(it.title)}</div>` : ''}${pic}${it.text ? `<div class="col">${esc(it.text)}</div>` : ''}`;
  else if (t === 'note') inner = `<div class="hand">${esc(it.text || it.title)}</div>`;
  else if (t === 'suspect') {
    const s = it.suspect || {};
    inner = `<div class="sp-top">${it.image ? `<img src="${esc(it.image)}" alt="" draggable="false">` : '<div class="noimg">?</div>'}
      <div><div class="sp-name">${esc(it.title || 'Unknown')}</div>${s.role ? `<div class="sp-role">${esc(s.role)}</div>` : ''}</div></div>
      ${s.motive ? `<div class="sp-row"><b>Motive</b> <span class="hand">${esc(s.motive)}</span></div>` : ''}
      ${s.alibi ? `<div class="sp-row"><b>Alibi</b> <span class="hand">${esc(s.alibi)}</span></div>` : ''}
      ${s.seen ? `<div class="sp-row"><b>Last seen</b> <span class="hand">${esc(s.seen)}</span></div>` : ''}
      ${it.text ? `<div class="sp-row hand">${esc(it.text)}</div>` : ''}
      <button class="sp-status st-${esc(s.status || 'unknown')}" data-i="status" title="Change what you think (anyone can)">${STATUS_TEXT[s.status] || 'Unknown'}</button>`;
  }
  const style = `left:${it.x}px;top:${it.y}px;width:${it.w}px;transform:rotate(${it.rot || 0}deg);${t === 'note' && it.color ? `background:${it.color};` : ''}`;
  return `<div class="bd-item t-${t} ${it.hidden ? 'hidden' : ''} ${stringFrom === it.id ? 'from' : ''}" data-item="${esc(it.id)}" style="${style}" title="${esc(it.by ? `Pinned by ${it.by}` : '')}">
    <span class="bd-pin"></span>${it.hidden ? '<span class="bd-hidden">Hidden from players</span>' : ''}${inner}${tools}</div>`;
}

const pinOf = (it) => ({ x: it.x + it.w / 2, y: it.y + 6 });

function drawStrings() {
  const b = board();
  const svg = win && $('.bd-svg', win.body);
  if (!b || !svg) return;
  const byId = new Map(b.items.map((x) => [x.id, x]));
  svg.innerHTML = b.links.map((l) => {
    const a = byId.get(l.a), c = byId.get(l.b);
    if (!a || !c) return '';
    const p = pinOf(a), q = pinOf(c);
    const sag = Math.min(80, Math.hypot(q.x - p.x, q.y - p.y) * 0.08);
    const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2 + sag;
    const d = `M${p.x},${p.y} Q${mx},${my + sag} ${q.x},${q.y}`;
    const col = STRING_COLORS[l.color] || STRING_COLORS.red;
    return `<g class="bd-link" data-link="${esc(l.id)}"><path class="hit" d="${d}"/><path class="shadow" d="${d}"/><path class="str" d="${d}" stroke="${col}"/>
      ${l.label ? `<text x="${mx}" y="${my + sag / 2 - 6}" text-anchor="middle" class="lbl">${esc(l.label)}</text>` : ''}</g>`;
  }).join('') + (b.items.map((it) => { const p = pinOf(it); return `<circle class="pinhead" cx="${p.x}" cy="${p.y}" r="7"/>`; }).join(''));
}

// ---------- interaction ----------

function wire(body) {
  body.addEventListener('click', onClick);
  body.addEventListener('pointerdown', onDown);
  body.addEventListener('dblclick', (e) => {
    const el = e.target.closest('[data-item]');
    const it = el && board()?.items.find((x) => x.id === el.dataset.item);
    if (it && canEdit(it)) itemForm(it);
  });
  body.addEventListener('wheel', (e) => {
    if (!e.ctrlKey || !e.target.closest('.bd-wrap')) return;
    e.preventDefault();
    setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
  }, { passive: false });
}

function setZoom(z) {
  const wrap = $('.bd-wrap', win.body);
  const cx = wrap ? (wrap.scrollLeft + wrap.clientWidth / 2) / zoom : 0, cy = wrap ? (wrap.scrollTop + wrap.clientHeight / 2) / zoom : 0;
  zoom = Math.max(0.2, Math.min(2, Math.round(z * 100) / 100));
  localStorage.setItem('lantern.boardZoom', zoom);
  render();
  const w2 = $('.bd-wrap', win.body);
  if (w2) { w2.scrollLeft = cx * zoom - w2.clientWidth / 2; w2.scrollTop = cy * zoom - w2.clientHeight / 2; }
}

/** The middle of what you're looking at, in board units (where new things are pinned). */
function viewCentre() {
  const wrap = $('.bd-wrap', win.body);
  if (!wrap) return { x: 400, y: 300 };
  return { x: (wrap.scrollLeft + wrap.clientWidth / 2) / zoom, y: (wrap.scrollTop + wrap.clientHeight / 2) / zoom };
}
const jitter = () => Math.round((Math.random() * 6 - 3) * 10) / 10;

function onClick(e) {
  const b = board();
  const t = e.target.closest('button');
  if (t?.dataset.board) { current = t.dataset.board; stringFrom = null; render(); return; }
  if (t?.dataset.string) { stringColor = t.dataset.string; render(); return; }
  if (t?.dataset.zoom) {
    const d = +t.dataset.zoom;
    if (d) setZoom(zoom * (d > 0 ? 1.25 : 0.8));
    else { const wrap = $('.bd-wrap', win.body); setZoom(Math.min(wrap.clientWidth / BOARD_SIZE.w, wrap.clientHeight / BOARD_SIZE.h)); }
    return;
  }
  if (t?.dataset.add) { itemForm({ type: t.dataset.add }); return; }
  const a = t?.dataset.a;
  if (a === 'newboard') return boardForm();
  if (a === 'editboard' && b) return boardForm(b);
  if (a === 'delboard' && b) {
    if (confirm(`Take down the board “${b.name}” and everything pinned on it?`)) send('board:delete', { id: b.id }).catch(() => {});
    return;
  }
  if (a === 'evidence') return evidenceForm();
  const el = e.target.closest('[data-item]');
  const it = el && b?.items.find((x) => x.id === el.dataset.item);
  if (it && stringFrom && stringFrom !== it.id && !t) {
    const from = stringFrom;
    stringFrom = null;
    send('board:link:add', { board: b.id, link: { a: from, b: it.id, color: stringColor } })
      .then((r) => linkForm({ id: r.id, label: '', color: stringColor, by: store.me })).catch(() => render());
    render();
    return;
  }
  const i = t?.dataset.i;
  if (it && i) {
    if (i === 'string') { stringFrom = stringFrom === it.id ? null : it.id; render(); }
    else if (i === 'edit') itemForm(it);
    else if (i === 'del') { if (confirm(`Take “${it.title || ITEM_TYPES[it.type].name}” off the board? Its strings go too.`)) send('board:item:delete', { board: b.id, id: it.id }).catch(() => {}); }
    else if (i === 'reveal') send('board:item:update', { board: b.id, id: it.id, item: { hidden: !it.hidden } }).catch(() => {});
    else if (i === 'copy') copyForm(it);
    else if (i === 'status') {
      const s = it.suspect?.status || 'unknown';
      const next = SUSPECT_STATUS[(SUSPECT_STATUS.indexOf(s) + 1) % SUSPECT_STATUS.length];
      send('board:item:update', { board: b.id, id: it.id, item: { suspect: { status: next } } }).catch(() => {});
    }
    return;
  }
  const g = e.target.closest('[data-link]');
  const l = g && b?.links.find((x) => x.id === g.dataset.link);
  if (l) linkForm(l);
}

function onDown(e) {
  if (e.button !== 0) return;
  const b = board();
  const wrap = e.target.closest('.bd-wrap');
  if (!b || !wrap || e.target.closest('button, input, textarea, select, [data-link]')) return;
  const el = e.target.closest('[data-item]');
  if (stringFrom) return;
  if (!el) { // pan the board
    const sx = e.clientX, sy = e.clientY, l0 = wrap.scrollLeft, t0 = wrap.scrollTop;
    const move = (ev) => { wrap.scrollLeft = l0 - (ev.clientX - sx); wrap.scrollTop = t0 - (ev.clientY - sy); };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
    return;
  }
  const it = b.items.find((x) => x.id === el.dataset.item);
  if (!it) return;
  e.preventDefault();
  drag = { id: it.id, sx: e.clientX, sy: e.clientY, ox: it.x, oy: it.y, moved: false };
  el.classList.add('dragging');
  const move = (ev) => {
    const dx = (ev.clientX - drag.sx) / zoom, dy = (ev.clientY - drag.sy) / zoom;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
    it.x = Math.round(Math.max(0, Math.min(BOARD_SIZE.w - 40, drag.ox + dx)));
    it.y = Math.round(Math.max(0, Math.min(BOARD_SIZE.h - 40, drag.oy + dy)));
    el.style.left = `${it.x}px`; el.style.top = `${it.y}px`;
    drawStrings();
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    el.classList.remove('dragging');
    const moved = drag.moved;
    drag = null;
    if (moved) send('board:item:update', { board: b.id, id: it.id, item: { x: it.x, y: it.y } }).catch(() => {});
    if (dirty) { dirty = false; render(); }
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}

// ---------- forms (a panel over the board; Electron has no prompt()) ----------

function showForm(html, onWire) {
  const f = $('.bd-form', win.body);
  f.innerHTML = `<button class="bd-x" data-f="close" title="Close">✕</button>${html}`;
  f.hidden = false;
  const close = () => { f.hidden = true; f.innerHTML = ''; };
  $('[data-f=close]', f).onclick = close;
  onWire(f, close);
  $('input, textarea', f)?.focus();
}

function boardForm(b) {
  showForm(`<h3>${b ? 'Rename the board' : 'A new board'}</h3>
    <label>Name <input name="name" maxlength="60" value="${esc(b?.name || '')}" placeholder="e.g. The Carlyle Expedition"></label>
    ${store.isGM && !b ? '<label class="chk"><input type="checkbox" name="gm"> GM only (your own board, for the real solution)</label>' : ''}
    <div class="row"><button class="btn primary" data-f="save">${b ? 'Save' : 'Start it'}</button></div>`, (f, close) => {
    $('[data-f=save]', f).onclick = async () => {
      const name = $('[name=name]', f).value;
      try {
        if (b) await send('board:update', { id: b.id, name });
        else { const r = await send('board:add', { name, kind: $('[name=gm]', f)?.checked ? 'gm' : 'shared' }); current = r.id; }
        close(); render();
      } catch { /* toasted */ }
    };
  });
}

function itemForm(it) {
  const b = board();
  if (!b) return;
  const t = it.type, isNew = !it.id;
  const s = it.suspect || {};
  const titleLabel = { photo: 'Caption', document: 'Title', map: 'Caption', clipping: 'Headline', note: '', suspect: 'Name' }[t];
  const textLabel = { photo: '', document: 'Words on it (typed)', map: '', clipping: 'The article', note: 'Your note', suspect: 'Notes' }[t];
  const hasPic = t !== 'note';
  let image = it.image || null;
  showForm(`<h3>${ITEM_TYPES[t].icon} ${isNew ? 'Pin a' : 'Edit the'} ${ITEM_TYPES[t].name.toLowerCase()}</h3>
    ${titleLabel ? `<label>${titleLabel} <input name="title" maxlength="120" value="${esc(it.title || '')}"></label>` : ''}
    ${t === 'suspect' ? `<label>Who they are <input name="role" maxlength="80" value="${esc(s.role || '')}" placeholder="e.g. the butler"></label>
      <label>Motive <input name="motive" maxlength="300" value="${esc(s.motive || '')}"></label>
      <label>Alibi <input name="alibi" maxlength="300" value="${esc(s.alibi || '')}"></label>
      <label>Last seen <input name="seen" maxlength="300" value="${esc(s.seen || '')}"></label>
      <label>What you think <select name="status">${SUSPECT_STATUS.map((k) => `<option value="${k}" ${k === (s.status || 'unknown') ? 'selected' : ''}>${STATUS_TEXT[k]}</option>`).join('')}</select></label>` : ''}
    ${textLabel ? `<label>${textLabel} <textarea name="text" rows="${t === 'note' ? 4 : 5}" maxlength="4000">${esc(it.text || '')}</textarea></label>` : ''}
    ${hasPic ? `<div class="bd-picrow"><span class="bd-thumb">${image ? `<img src="${esc(image)}" alt="">` : 'No picture'}</span>
      <label class="btn">Choose a picture…<input type="file" name="pic" accept="image/*" hidden></label>${image ? '<button class="btn" data-f="nopic">Remove</button>' : ''}</div>` : ''}
    ${t === 'note' ? `<div class="bd-colors">${NOTE_COLORS.map((c) => `<button class="sw ${c === (it.color || NOTE_COLORS[0]) ? 'on' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}</div>` : ''}
    ${store.isGM && b.kind === 'shared' ? `<label class="chk"><input type="checkbox" name="hidden" ${it.hidden || (isNew && t !== 'note') ? 'checked' : ''}> Hidden from the players until I reveal it</label>` : ''}
    <div class="row"><button class="btn primary" data-f="save">${isNew ? 'Pin it' : 'Save'}</button></div>`, (f, close) => {
    let color = it.color || NOTE_COLORS[0];
    for (const sw of $$('[data-color]', f)) sw.onclick = () => { color = sw.dataset.color; for (const x of $$('[data-color]', f)) x.classList.toggle('on', x === sw); };
    const pic = $('[name=pic]', f);
    if (pic) pic.onchange = async () => {
      try { image = await uploadImage(pic.files[0]); $('.bd-thumb', f).innerHTML = `<img src="${esc(image)}" alt="">`; } catch (er) { toast(er.message, true); }
    };
    const nopic = $('[data-f=nopic]', f);
    if (nopic) nopic.onclick = () => { image = null; $('.bd-thumb', f).textContent = 'No picture'; nopic.remove(); };
    $('[data-f=save]', f).onclick = async () => {
      const v = (n) => $(`[name=${n}]`, f)?.value ?? '';
      const item = { type: t, title: v('title'), text: v('text'), image, color: t === 'note' ? color : null };
      if (t === 'suspect') item.suspect = { role: v('role'), motive: v('motive'), alibi: v('alibi'), seen: v('seen'), status: v('status') };
      const hid = $('[name=hidden]', f);
      if (hid) item.hidden = hid.checked;
      try {
        if (isNew) {
          const c = viewCentre();
          Object.assign(item, { x: Math.round(c.x - ITEM_TYPES[t].w / 2 + Math.random() * 60 - 30), y: Math.round(c.y - 80 + Math.random() * 60 - 30), rot: jitter() });
          await send('board:item:add', { board: b.id, item });
        } else await send('board:item:update', { board: b.id, id: it.id, item });
        close();
      } catch { /* toasted */ }
    };
  });
}

function linkForm(l) {
  const b = board();
  if (!b) return;
  const mine = canEdit(l);
  showForm(`<h3>🧵 String</h3>
    <label>What ties them together? <input name="label" maxlength="80" value="${esc(l.label || '')}" placeholder="e.g. same handwriting"></label>
    <div class="bd-colors">${Object.entries(STRING_COLORS).map(([k, c]) => `<button class="sw ${k === l.color ? 'on' : ''}" data-color="${k}" style="background:${c}" title="${k}"></button>`).join('')}</div>
    <div class="row"><button class="btn primary" data-f="save">Save</button>${mine ? '<button class="btn danger" data-f="cut">✂ Cut it</button>' : ''}</div>`, (f, close) => {
    let color = l.color;
    for (const sw of $$('[data-color]', f)) sw.onclick = () => { color = sw.dataset.color; for (const x of $$('[data-color]', f)) x.classList.toggle('on', x === sw); };
    $('[data-f=save]', f).onclick = () => send('board:link:update', { board: b.id, id: l.id, link: { label: $('[name=label]', f).value, color } }).then(close).catch(() => {});
    const cut = $('[data-f=cut]', f);
    if (cut) cut.onclick = () => send('board:link:delete', { board: b.id, id: l.id }).then(close).catch(() => {});
  });
}

function evidenceForm() {
  const b = board();
  if (!b) return;
  if (!handouts.length) { toast('No handouts yet: add pictures in Library ▸ Handouts, or pin a photo or document here', true); return; }
  showForm(`<h3>🗂 Pin a handout as evidence</h3>
    <label>Pin it as <select name="type"><option value="document">Document</option><option value="photo">Photo</option><option value="map">Map</option><option value="clipping">Clipping</option></select></label>
    ${b.kind === 'shared' ? '<label class="chk"><input type="checkbox" name="hidden" checked> Hidden from the players until I reveal it</label>' : ''}
    <div class="bd-handouts">${handouts.map((h) => `<button class="bd-ho" data-h="${esc(h.id)}" title="${esc(h.group ? `${h.group} ▸ ${h.name}` : h.name)}"><img src="${esc(h.image)}" alt="" loading="lazy"><span>${esc(h.name)}</span></button>`).join('')}</div>`, (f) => {
    for (const btn of $$('[data-h]', f)) btn.onclick = async () => {
      const h = handouts.find((x) => x.id === btn.dataset.h);
      const type = $('[name=type]', f).value;
      const c = viewCentre();
      try {
        await send('board:item:add', { board: b.id, item: { type, title: h.name, image: h.image, x: Math.round(c.x - 110 + Math.random() * 80 - 40), y: Math.round(c.y - 100 + Math.random() * 60 - 30), rot: jitter(), hidden: !!$('[name=hidden]', f)?.checked } });
        btn.classList.add('done');
      } catch { /* toasted */ }
    };
  });
}

function copyForm(it) {
  const b = board();
  const others = boards.filter((x) => x.id !== b.id);
  showForm(`<h3>⧉ Copy “${esc(it.title || ITEM_TYPES[it.type].name)}” to…</h3>
    <label>Board <select name="to">${others.map((x) => `<option value="${esc(x.id)}">${x.kind === 'gm' ? '🔒 ' : ''}${esc(x.name)}</option>`).join('')}</select></label>
    <label class="chk"><input type="checkbox" name="hidden" checked> Hidden from the players until I reveal it</label>
    <div class="row"><button class="btn primary" data-f="save">Copy</button></div>`, (f, close) => {
    $('[data-f=save]', f).onclick = () => send('board:item:copy', { board: b.id, id: it.id, to: $('[name=to]', f).value, hidden: $('[name=hidden]', f).checked })
      .then(() => { close(); toast('Copied'); }).catch(() => {});
  });
}
