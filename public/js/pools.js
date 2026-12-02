// 2d20's shared pools on the map: Momentum (the players', up to 6, anyone can change it) and Threat (the GM's).
// Shown to everyone whenever the campaign plays 2d20. Stored in room.settings.pools; changed with pools:set.
import { $, esc, store, call, toast } from './util.js';

let socket;
export function initPools(s) {
  socket = s;
  const el = document.createElement('div');
  el.id = 'pools';
  el.className = 'pools';
  el.hidden = true;
  $('.stage').append(el);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pool]');
    if (!b) return;
    const [pool, d] = b.dataset.pool.split(':');
    const cur = store.settings?.pools?.[pool] || 0;
    call(socket, 'pools:set', { [pool]: cur + Number(d) }).catch((er) => toast(er.message, true));
  });
  store.on('settings', render);
}

function render(st) {
  const el = $('#pools');
  if (!el) return;
  el.hidden = st?.ruleset !== '2d20';
  if (el.hidden) return;
  const p = { momentum: 0, threat: 0, ...(st.pools || {}) };
  const pips = (n, max) => Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
  const btns = (pool, can) => (can ? `<button data-pool="${pool}:-1" title="Spend one">−</button><button data-pool="${pool}:1" title="Add one">+</button>` : '');
  el.innerHTML = `
    <div class="pool momentum" title="Momentum: the players' shared pool (up to 6)"><span>Momentum</span><b>${esc(p.momentum)}</b><span class="pips">${pips(p.momentum, 6)}</span>${btns('momentum', true)}</div>
    <div class="pool threat" title="Threat: the GM's pool"><span>Threat</span><b>${esc(p.threat)}</b>${btns('threat', store.isGM)}</div>`;
}
