// Progress clocks on the map (any game): a circle cut into 4–12 segments. Everyone sees them; the GM fills them
// (click = +1, right-click = −1), renames, resizes, hides (secret) or removes them. Server: clocks:* events.
import { $, esc, store, call, toast } from './util.js';

let socket;
let clocks = [];
let open = true;

export function initClocks(s) {
  socket = s;
  const el = document.createElement('div');
  el.id = 'clocks';
  el.className = 'clocks';
  $('.stage').append(el);
  socket.on('clocks', (list) => { clocks = Array.isArray(list) ? list : []; render(); });
  store.on('settings', render);
  el.addEventListener('click', onClick);
  el.addEventListener('contextmenu', (e) => {
    const c = e.target.closest('[data-clock]');
    if (!c || !store.isGM) return;
    e.preventDefault();
    tick(c.dataset.clock, -1);
  });
}

/** Opens a small form to add a clock (also used by the Scene tab button). */
export function addClock() {
  if (!store.isGM) return;
  open = true;
  const name = prompt('Name the clock (e.g. "Alarm raised", "Escape the manor")');
  if (name == null) return;
  const size = Number(prompt('How many segments? 4, 6, 8, 10 or 12', '6')) || 6;
  call(socket, 'clocks:add', { name, size }).catch((e) => toast(e.message, true));
}

function tick(id, d) {
  const c = clocks.find((x) => x.id === id);
  if (!c) return;
  call(socket, 'clocks:update', { id, filled: Math.max(0, Math.min(c.size, c.filled + d)) }).catch((e) => toast(e.message, true));
}

function onClick(e) {
  const b = e.target.closest('button');
  const c = e.target.closest('[data-clock]');
  if (b?.dataset.act === 'toggle') { open = !open; render(); return; }
  if (b?.dataset.act === 'add') { addClock(); return; }
  if (!c || !store.isGM) return;
  const id = c.dataset.clock;
  const clock = clocks.find((x) => x.id === id);
  if (!b) { tick(id, +1); return; }
  const act = b.dataset.act;
  if (act === 'rename') {
    const name = prompt('Rename the clock', clock.name);
    if (name) call(socket, 'clocks:update', { id, name }).catch((er) => toast(er.message, true));
  } else if (act === 'size') {
    const sizes = [4, 6, 8, 10, 12];
    call(socket, 'clocks:update', { id, size: sizes[(sizes.indexOf(clock.size) + 1) % sizes.length] }).catch((er) => toast(er.message, true));
  } else if (act === 'secret') {
    call(socket, 'clocks:update', { id, secret: !clock.secret }).catch((er) => toast(er.message, true));
  } else if (act === 'del') {
    if (confirm(`Remove “${clock.name}”?`)) call(socket, 'clocks:delete', { id }).catch((er) => toast(er.message, true));
  }
}

/** An SVG pie with `size` wedges, `filled` of them shaded. */
export function clockSvg(size, filled, r = 26) {
  const c = r + 2, pt = (i) => {
    const a = (i / size) * 2 * Math.PI - Math.PI / 2;
    return `${(c + r * Math.cos(a)).toFixed(2)},${(c + r * Math.sin(a)).toFixed(2)}`;
  };
  const wedges = Array.from({ length: size }, (_, i) =>
    `<path d="M${c},${c} L${pt(i)} A${r},${r} 0 0 1 ${pt(i + 1)} Z" class="${i < filled ? 'on' : ''}"/>`).join('');
  return `<svg viewBox="0 0 ${2 * c} ${2 * c}" width="${2 * c}" height="${2 * c}" aria-hidden="true">${wedges}<circle cx="${c}" cy="${c}" r="${r}" class="rim"/></svg>`;
}

function render() {
  const el = $('#clocks');
  if (!el) return;
  const gm = store.isGM;
  const show = clocks.length || (gm && store.settings?.ruleset === 'fitd');
  el.hidden = !show;
  el.classList.toggle('below-pools', store.settings?.ruleset === '2d20');
  if (!show) return;
  el.innerHTML = `
    <div class="clocks-hd"><button data-act="toggle" title="${open ? 'Hide' : 'Show'} clocks">⏱ Clocks ${open ? '▾' : '▸'}</button>${gm ? '<button data-act="add" title="Add a clock">+</button>' : ''}</div>
    ${open ? `<div class="clocks-list">${clocks.map((c) => `
      <div class="clock ${c.secret ? 'secret' : ''} ${c.filled >= c.size ? 'full' : ''}" data-clock="${esc(c.id)}" title="${gm ? 'Click: fill a segment · right-click: clear one' : esc(c.name)}">
        ${clockSvg(c.size, c.filled)}
        <span class="nm">${esc(c.name)}</span><span class="ct">${c.filled}/${c.size}${c.secret ? ' · secret' : ''}</span>
        ${gm ? `<span class="tools"><button data-act="rename" title="Rename">✎</button><button data-act="size" title="Change the number of segments">◔</button><button data-act="secret" title="${c.secret ? 'Show to players' : 'Hide from players'}">${c.secret ? '👁' : '🕶'}</button><button data-act="del" title="Remove">✕</button></span>` : ''}
      </div>`).join('') || '<p class="muted small" style="margin:4px">No clocks yet. Press + to add one.</p>'}</div>` : ''}`;
}
