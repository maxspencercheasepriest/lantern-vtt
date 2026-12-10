// The table display: a TV laid flat on the table (minis stand on it) or a second screen, showing what the players
// see, with no buttons. Calibrated once with a bank card, so one map square is exactly one inch (25 mm minis fit).
// The GM opens it from the Scene tab, sees its footprint on the map as a dashed frame and drags it with the 📺 tool.
//   GM: initTableDisplay(socket) wires the Scene tab buttons. Display: startDisplay(socket) when the page was
//   opened with ?display=<key> (app.js joins with that key instead of a name).
import { $, store, call, toast } from './util.js';
import { lockView, requestDraw, setTool, viewCenter } from './map.js';
import { serverUrl } from './net.js';

const CARD_MM = 85.6; // a bank card is 85.6 × 53.98 mm (ISO/IEC 7810 ID-1)
const CAL_KEY = 'lantern.tableCal';

// ---------- the GM's side ----------
export function initTableDisplay(socket) {
  socket.on('displays', (list) => { store.displays = Array.isArray(list) ? list : []; renderStatus(); requestDraw(); });
  const box = $('#table-display');
  if (!box) return;
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-td]');
    if (!b) return;
    try {
      if (b.dataset.td === 'open' || b.dataset.td === 'copy' || b.dataset.td === 'fresh') {
        if (b.dataset.td === 'fresh' && !confirm('Make a new link? Any table display open now will be sent away.')) return;
        const { path } = await call(socket, 'display:link', { fresh: b.dataset.td === 'fresh' });
        const url = new URL(path, serverUrl('/').startsWith('http') ? serverUrl('/') : location.origin).toString();
        if (b.dataset.td === 'open') {
          // the desktop app can put it straight onto another screen, full screen
          if (window.lanternDesktop?.openDisplay) await window.lanternDesktop.openDisplay(url);
          else window.open(url, 'lantern-table', 'popup,width=1280,height=800');
          toast('Table display opened: drag it to the TV and press F11 for full screen');
        } else {
          await navigator.clipboard.writeText(url).catch(() => prompt('Open this on the TV’s computer:', url));
          toast('Link copied: open it in a browser on the TV’s computer');
        }
      } else if (b.dataset.td === 'move') {
        setTool('tableframe');
        toast('Drag on the map to move what the table shows');
      } else if (b.dataset.td === 'rotate') {
        const t = store.scene?.table || {};
        await call(socket, 'table:set', { sceneId: store.scene?.id, x: t.x, y: t.y, rot: ((t.rot || 0) + 90) % 360 });
      } else if (b.dataset.td === 'here') {
        const c = viewCenter();
        await call(socket, 'table:set', { sceneId: store.scene?.id, x: c.x, y: c.y });
      }
    } catch (er) { toast(er.message, true); }
  });
  store.on('scene', renderStatus);
  renderStatus();
}

function renderStatus() {
  const el = $('#table-display-status');
  if (!el) return;
  const list = store.displays || [];
  el.textContent = list.length
    ? list.map((d) => (d.inW ? `📺 ${d.inW.toFixed(1)} × ${d.inH.toFixed(1)} in${d.calibrated ? '' : ' (not calibrated yet: press C on the TV)'}` : '📺 connecting…')).join(' · ')
    : 'No table display open.';
  for (const b of document.querySelectorAll('#table-display [data-needs-display]')) b.disabled = !list.length;
}

// ---------- the display's side ----------
let cal = null; // { pxPerMm }
try { cal = JSON.parse(localStorage.getItem(CAL_KEY) || 'null'); } catch { /* private window */ }
let socketRef = null;

export function startDisplay(socket) {
  socketRef = socket;
  document.body.classList.add('table-display');
  // true size: one map square = one inch, wherever the GM has put the frame
  lockView((W, H, m) => {
    const t = store.scene?.table || {};
    const ppi = pxPerInch();
    const zoom = ppi / m.gridSize;
    const cx = t.x ?? m.width / 2, cy = t.y ?? m.height / 2;
    return { zoom, x: W / 2 - cx * zoom, y: H / 2 - cy * zoom };
  });
  store.on('scene', () => { applyRotation(); hello(); });
  addEventListener('resize', () => { hello(); requestDraw(); });
  // handouts the GM shows come up big, then tuck away
  socket.on('chat', (m) => { if (m?.kind === 'handout' && m.image) showHandout(m); });
  addEventListener('keydown', (e) => {
    if (e.key === 'c' || e.key === 'C') calibrate();
    if (e.key === 'f' || e.key === 'F') document.documentElement.requestFullscreen?.().catch(() => {});
  });
  // keep the TV awake, and the mouse pointer out of the way
  const wake = () => navigator.wakeLock?.request?.('screen').catch(() => {});
  wake();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });
  let idle;
  addEventListener('pointermove', () => { document.body.classList.remove('td-idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('td-idle'), 2500); });
  const hint = document.createElement('div');
  hint.className = 'td-hint';
  hint.innerHTML = 'Table display · <b>C</b> calibrate · <b>F</b> full screen';
  document.body.append(hint);
  if (!cal) setTimeout(calibrate, 400);
  applyRotation();
  hello();
}

/** CSS pixels per inch on this screen: from the bank-card calibration, else a guess (96). */
const pxPerInch = () => (cal?.pxPerMm ? cal.pxPerMm * 25.4 : 96);

function stageSize() {
  const st = $('.stage');
  return st ? { w: st.clientWidth, h: st.clientHeight } : { w: innerWidth, h: innerHeight };
}
function hello() {
  if (!socketRef?.connected || !store.display) return;
  const { w, h } = stageSize();
  const ppi = pxPerInch();
  socketRef.emit('display:hello', { inW: w / ppi, inH: h / ppi, calibrated: !!cal }, () => {});
}
function applyRotation() {
  const rot = store.scene?.table?.rot || 0;
  document.body.style.setProperty('--td-rot', `${rot}deg`);
  document.body.classList.toggle('td-sideways', rot % 180 !== 0);
  requestAnimationFrame(() => { hello(); requestDraw(); });
}

/** Hold a bank card against the screen and size the outline to match it. */
function calibrate() {
  document.querySelector('.td-cal')?.remove();
  const el = document.createElement('div');
  el.className = 'td-cal';
  const start = cal?.pxPerMm ? cal.pxPerMm * CARD_MM : 320;
  el.innerHTML = `
    <div class="td-cal-box">
      <h2>Make one square one inch</h2>
      <p>Hold a bank card (or any card that size) flat against the screen, in the corner of the outline, and slide until the outline is exactly the card's size.</p>
      <div class="td-card"><span>💳</span></div>
      <input type="range" min="120" max="900" step="0.5" value="${start}" aria-label="Card size">
      <p class="muted small">Or type the screen's size: <input class="td-diag" type="number" min="10" max="120" step="0.1" placeholder="55"> inches across the diagonal</p>
      <div class="row"><button class="btn" data-x="cancel">Cancel</button><button class="btn primary" data-x="ok">That matches</button></div>
    </div>`;
  document.body.append(el);
  const card = el.querySelector('.td-card'), range = el.querySelector('input[type=range]');
  const size = () => { const w = Number(range.value); card.style.width = `${w}px`; card.style.height = `${(w * 53.98) / CARD_MM}px`; };
  range.oninput = size;
  size();
  el.querySelector('.td-diag').oninput = (e) => {
    const d = Number(e.target.value);
    if (!(d >= 10)) return;
    // the whole screen's diagonal in CSS pixels, over its diagonal in mm
    const px = Math.hypot(screen.width, screen.height);
    range.value = (px / (d * 25.4)) * CARD_MM;
    size();
  };
  el.querySelector('[data-x=cancel]').onclick = () => el.remove();
  el.querySelector('[data-x=ok]').onclick = () => {
    cal = { pxPerMm: Number(range.value) / CARD_MM };
    try { localStorage.setItem(CAL_KEY, JSON.stringify(cal)); } catch { /* private window */ }
    el.remove();
    hello();
    requestDraw();
  };
}

let handoutTimer;
function showHandout(m) {
  document.querySelector('.td-handout')?.remove();
  clearTimeout(handoutTimer);
  const el = document.createElement('div');
  el.className = 'td-handout';
  el.innerHTML = `<figure><img src="${serverUrl(m.image)}" alt=""><figcaption></figcaption></figure>`;
  el.querySelector('figcaption').textContent = m.caption || '';
  el.onclick = () => el.remove();
  document.body.append(el);
  handoutTimer = setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 800); }, 25000);
}
