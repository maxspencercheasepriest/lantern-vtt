// Roll requests: the GM (or a logic flow) asks someone to roll, and a card in chat has a Roll button for them.
// The server rolls with its secure dice and checks it against their sheet (Sanity, a skill) or the GM's number.
// A roll with the same label made another way (GoDice, typed in) answers it too.
import { store, $, esc, call, toast, openWindow } from './util.js';

let socket;
const CHECKS = { none: 'Just a roll', sheet: 'A value on their sheet (roll under)', le: 'A number (roll under)', ge: 'A number (roll this or more)' };

/** The card in chat for a request message. */
export function renderRequestCard(m) {
  const r = m.request || {};
  const me = typeof store.me === 'string' ? store.me : store.me?.name || '';
  const mine = !r.closed && !r.answers?.[me] && (r.who?.length ? r.who.some((n) => n.toLowerCase() === me.toLowerCase()) : !store.isGM);
  const against = r.check?.type === 'sheet' ? `under your ${esc(r.check.value)}` : r.check?.type === 'le' ? `${esc(r.check.value)} or under` : r.check?.type === 'ge' ? `${esc(r.check.value)} or more` : '';
  const answers = Object.entries(r.answers || {}).map(([n, a]) => `<li><b>${esc(n)}</b> ${esc(a.total)}${a.passed === true ? ' <span class="ok">✓</span>' : a.passed === false ? ' <span class="bad">✗</span>' : ''}</li>`).join('');
  const waiting = (r.who || []).filter((n) => !r.answers?.[n]);
  return `<div class="reqcard" data-req="${esc(r.id)}">
    <div class="rq-head">🎲 Roll for <b>${esc(r.label)}</b> <span class="muted">${esc(r.expr)}${against ? ` · ${against}` : ''}</span></div>
    ${r.note ? `<div class="rq-note">${esc(r.note)}</div>` : ''}
    ${mine ? `<button class="btn primary rq-roll" data-req-roll="${esc(r.id)}">Roll ${esc(r.expr)}</button>` : ''}
    ${answers ? `<ul class="rq-answers">${answers}</ul>` : ''}
    <div class="rq-foot muted small">${r.closed ? 'Closed' : waiting.length ? `Waiting for ${esc(waiting.join(', '))}` : r.who?.length ? '' : 'Anyone can roll'}
      ${store.isGM && !r.closed ? `<button class="linklike" data-req-close="${esc(r.id)}">Close</button>` : ''}</div>
  </div>`;
}

export function initRequests(s) {
  socket = s;
  // a request changed (someone rolled, the GM closed it): redraw its card where it is
  socket.on('chat:patch', (p) => {
    const m = store.chat.find((x) => x.id === p.id);
    if (!m) return;
    if (p.request) m.request = p.request;
    const card = document.querySelector(`#chat-log [data-req="${CSS.escape(p.request?.id || '')}"]`);
    if (card) card.outerHTML = renderRequestCard(m);
  });
  $('#chat-log').addEventListener('click', (e) => {
    const roll = e.target.closest('[data-req-roll]');
    if (roll) {
      roll.disabled = true;
      call(socket, 'request:roll', { id: roll.dataset.reqRoll }).catch((er) => { roll.disabled = false; toast(er.message, true); });
      return;
    }
    const close = e.target.closest('[data-req-close]');
    if (close) call(socket, 'request:close', { id: close.dataset.reqClose }).catch((er) => toast(er.message, true));
  });
  const btn = $('#ask-roll');
  if (btn) btn.onclick = openRequestWindow;
}

/** The GM's "Ask for a roll…" window. */
export function openRequestWindow() {
  const w = openWindow('request', { title: 'Ask for a roll', width: 380, height: 470 });
  if (w.existed) return;
  const players = [...new Set((store.users || []).filter((u) => !u.isGM).map((u) => u.name))];
  w.body.innerHTML = `<div class="form rq-form">
    <label>What for <input id="rq-label" maxlength="60" value="Sanity" placeholder="e.g. Sanity, Spot Hidden, Dexterity save"></label>
    <label>Dice <input id="rq-expr" maxlength="60" value="1d100"></label>
    <label>Against <select id="rq-check">${Object.entries(CHECKS).map(([k, v]) => `<option value="${k}"${k === 'sheet' ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
    <label id="rq-value-row">Sheet value or number <input id="rq-value" maxlength="40" value="Sanity"></label>
    <label>Note on the card <input id="rq-note" maxlength="120" placeholder="Optional, e.g. the thing in the cellar moves"></label>
    <fieldset><legend>Who rolls</legend>
      ${players.length ? players.map((n) => `<label class="check"><input type="checkbox" name="rq-who" value="${esc(n)}" checked> ${esc(n)}</label>`).join('') : '<p class="muted small">Nobody else is here yet: the card will be for anyone.</p>'}
    </fieldset>
    <div class="row"><button class="btn primary" id="rq-send">Ask</button></div>
  </div>`;
  const syncCheck = () => { $('#rq-value-row', w.body).hidden = $('#rq-check', w.body).value === 'none'; };
  $('#rq-check', w.body).onchange = syncCheck;
  syncCheck();
  $('#rq-send', w.body).onclick = () => {
    const to = [...w.body.querySelectorAll('[name=rq-who]:checked')].map((x) => x.value);
    if (players.length && !to.length) { toast('Tick who should roll', true); return; }
    call(socket, 'request:send', {
      label: $('#rq-label', w.body).value, expr: $('#rq-expr', w.body).value, note: $('#rq-note', w.body).value, to,
      check: { type: $('#rq-check', w.body).value, value: $('#rq-value', w.body).value },
    }).then(() => toast('Asked: the card is in chat')).catch((e) => toast(e.message, true));
  };
}
