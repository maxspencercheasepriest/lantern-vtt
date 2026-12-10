// The GM's "Devices" window (Scene tab): the game's two device keys, ready-made addresses to paste into a
// gadget, webhooks for Home Assistant or Node-RED, and a test. The API itself is in devices.js / server.js.
import { $, esc, store, call, toast, openWindow, getWindow } from './util.js';

let socket;
let info = null;
let reveal = false;

export function initDevices(s) {
  socket = s;
  $('#devices-open')?.addEventListener('click', open);
}

const base = () => {
  // what a gadget on the network should use: the page's own address unless that's this computer only
  const here = location.origin;
  if (!/\/\/(localhost|127\.)/.test(here)) return here;
  return info?.lan?.[0] || here;
};
const mask = (k) => (reveal ? k : `${k.slice(0, 4)}${'•'.repeat(Math.max(4, k.length - 4))}`);

async function open() {
  const w = openWindow('devices', { title: 'Devices and the device API', width: 640, height: 720 });
  if (!w.existed) w.body.classList.add('dev-win');
  try { info = await call(socket, 'device:info', {}); } catch (e) { toast(e.message, true); return; }
  render();
}

function render() {
  const w = getWindow('devices');
  if (!w || !info) return;
  const g = encodeURIComponent(store.room);
  const b = base();
  const ev = `${b}/api/device/${g}/events?key=${info.keys.listen}`;
  const st = `${b}/api/device/${g}/state?key=${info.keys.listen}`;
  const cmd = `${b}/api/device/${g}?key=${info.keys.control}`;
  const show = (u) => (reveal ? u : u.replace(/key=[^&]+/, (m) => `key=${mask(m.slice(4))}`));
  w.body.innerHTML = `
    <p>Gadgets on your network can follow this game, and with the control key run it: a Cardputer, ESP32 name tents or a dice tower, Bitfocus Companion for a Stream Deck, Home Assistant or Node-RED. They only ever get what every player can see.</p>
    <h4>Keys</h4>
    <div class="dev-key"><b>Listen</b> <code>${esc(mask(info.keys.listen))}</code> <span class="muted small">events and what's going on, nothing else</span></div>
    <div class="dev-key"><b>Control</b> <code>${esc(mask(info.keys.control))}</code> <span class="muted small">also runs cues, rolls, next turn, handouts, lights</span></div>
    <div class="row wrap"><button class="btn small" data-d="reveal">${reveal ? 'Hide keys' : 'Show keys'}</button>
      <button class="btn small ghost danger" data-d="new" title="Gadgets using the old keys stop working">New keys</button></div>
    <h4>Addresses to paste into a gadget</h4>
    ${row('Live events (a stream)', ev, show(ev))}
    ${row('What’s going on now', st, show(st))}
    ${row('Commands (POST JSON)', cmd, show(cmd))}
    ${info.lan?.length && /localhost|127\./.test(location.origin) ? `<p class="muted small">This computer on your network: ${info.lan.map(esc).join(', ')}</p>` : ''}
    <details class="dev-help"><summary>Commands and events</summary>
      <p class="small">POST JSON to the commands address, e.g.</p>
      <pre>{"action": "cue", "name": "Combat!"}
{"action": "next"}            (next turn; "prev" goes back)
{"action": "roll", "expr": "1d20", "label": "Dice tower", "from": "Tower"}
{"action": "say", "text": "The lights flicker…", "from": "Radio"}
{"action": "handout", "name": "The diary"}
{"action": "mood", "color": "#d81e1e", "bri": 80, "fx": "pulse"}
{"action": "flash", "color": "#ffffff"}
{"action": "clear"}            (no screen glow)
{"action": "ping"}             (answers with what's going on)</pre>
      <p class="small">Events arrive as JSON with a <code>type</code>: <code>roll</code> (who, label, total, crit, fumble), <code>combat</code> (round, whose turn, order), <code>party</code> (each player's token and health), <code>players</code> (who's at the table), <code>scene</code>, <code>handout</code>, <code>cue</code>, <code>mood</code>, <code>flash</code>, <code>clocks</code>. The README has examples for curl, an ESP32 and Home Assistant.</p>
    </details>
    <h4>Webhooks <span class="muted small">— Lantern sends each event here as it happens</span></h4>
    <p class="muted small">For Home Assistant, make an automation with a Webhook trigger and paste its address (http://homeassistant.local:8123/api/webhook/…). Up to 5.</p>
    <div class="dev-hooks">${(info.webhooks.length ? info.webhooks : [{ url: '' }]).map((h) => `<input class="mono" value="${esc(h.url)}" placeholder="http://homeassistant.local:8123/api/webhook/lantern">`).join('')}</div>
    <div class="row wrap"><button class="btn small" data-d="addhook">+ Another</button><button class="btn small primary" data-d="savehooks">Save webhooks</button>
      <button class="btn small" data-d="test" title="Sends a hello event to every webhook and open stream">Send a test event</button>
      <span class="muted small">${info.listening ? `${info.listening} gadget${info.listening === 1 ? '' : 's'} listening now` : 'Nothing listening now'}</span></div>`;
  w.body.onclick = onClick;
}

const row = (label, url, shown) => `<div class="dev-url"><span class="small">${esc(label)}</span><code class="mono">${esc(shown)}</code><button class="btn small" data-copy="${esc(url)}">Copy</button></div>`;

async function onClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  try {
    if (b.dataset.copy) { await navigator.clipboard.writeText(b.dataset.copy).catch(() => prompt('Copy this:', b.dataset.copy)); toast('Copied'); return; }
    const d = b.dataset.d;
    if (d === 'reveal') { reveal = !reveal; render(); }
    else if (d === 'new') { if (confirm('Make new keys? Every gadget using the old ones stops until you give it the new ones.')) { info = await call(socket, 'device:keys:new', {}); render(); toast('New keys made'); } }
    else if (d === 'addhook') { const box = getWindow('devices').body.querySelector('.dev-hooks'); if (box.children.length < 5) box.insertAdjacentHTML('beforeend', '<input class="mono" placeholder="http://…">'); }
    else if (d === 'savehooks') {
      const webhooks = [...getWindow('devices').body.querySelectorAll('.dev-hooks input')].map((i) => i.value.trim()).filter(Boolean);
      info = await call(socket, 'device:webhooks', { webhooks }); render(); toast(`Saved ${info.webhooks.length} webhook${info.webhooks.length === 1 ? '' : 's'}`);
    } else if (d === 'test') {
      const r = await call(socket, 'device:test', {});
      toast(`Test sent to ${r.sent} webhook${r.sent === 1 ? '' : 's'} and ${r.listening} stream${r.listening === 1 ? '' : 's'}`);
    }
  } catch (er) { toast(er.message, true); }
}
