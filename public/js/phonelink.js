// The table page's 📱 button: a QR code that opens this game in the phone companion (/phone), so a player
// at the table can scan it and have their sheet, dice and handouts in their hand.
import { $, esc, store, openWindow } from './util.js';
import qrcode from './qrcode-lib.js';

const LOCAL = /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/;

/** An SVG QR code for text (black on white, with a quiet zone). */
export function qrSvg(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

/** Where phones should go: this page's address, or the share link's when this is the desktop app on localhost. */
async function phoneOrigin() {
  if (!LOCAL.test(location.hostname)) return location.origin;
  const s = await window.lanternDesktop?.share?.status?.().catch(() => null);
  if (s?.invite) { try { return new URL(s.invite).origin; } catch { /* fall through */ } }
  return null;
}

export function initPhoneLink() {
  const btn = $('#phone-btn');
  if (!btn) return;
  btn.onclick = async () => {
    const w = openWindow('phone-link', { title: 'On your phone', width: 340, height: 520 });
    const origin = await phoneOrigin();
    if (!origin) {
      w.body.innerHTML = `<div class="phone-qr"><p>Phones can't reach <b>${esc(location.host)}</b>: that's this computer's own name for itself.</p>
        <p class="muted small">Turn on <b>Share online</b> (Scene tab), or use the address your players join with, then come back here.</p></div>`;
      return;
    }
    const url = `${origin}/phone?room=${encodeURIComponent(store.room || '')}`;
    w.body.innerHTML = `<div class="phone-qr">
      <p>Scan with your phone's camera for your sheet, dice, chat and handouts in your hand.</p>
      ${qrSvg(url)}
      <input readonly value="${esc(url)}" aria-label="Phone link">
      <p class="muted small">Then use your browser's <b>Install</b> or <b>Add to Home Screen</b> to keep it as an app.</p>
    </div>`;
    const inp = w.body.querySelector('input');
    inp.onclick = () => { inp.select(); navigator.clipboard?.writeText(url).catch(() => {}); };
  };
}
