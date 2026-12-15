// Traveller life path, step by step (Sheets ▸ Quick character ▸ Build step by step…, Traveller games).
// Each step either asks for a roll (rolled through rolls.js, so it goes to chat and GoDice work when picked in the
// Dice tab) or a choice. The rules are in shared/travlifepath.js; the half-built character is kept in localStorage
// (per campaign) so closing the window doesn't lose it.
import { esc, call, toast, openWindow, store } from './util.js';
import { roll } from './rolls.js';
import { SYSTEMS } from './systems.js';
import { CHARS } from '../../shared/travnpc.js';
import { newLife, nextStep, apply, toSheet } from '../../shared/travlifepath.js';
import { cryptoRnd } from './chargen.js';

let socket;
export function initLifePath(s) { socket = s; }

const KEY = () => `lantern.lifepath.${store.room || 'game'}`;
const load = () => { try { const s = JSON.parse(localStorage.getItem(KEY())); return s?.phase ? s : null; } catch { return null; } };
const keep = (s) => localStorage.setItem(KEY(), JSON.stringify(s));
const ehex = (v) => '0123456789ABCDEFG'[Math.max(0, Math.min(16, v ?? 0))];
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '');

/** Open the builder (onDone(sheetId) after the sheet is made). */
export function openLifePath({ onDone } = {}) {
  const w = openWindow('lifepath', { title: 'Traveller: build step by step', width: 560, height: 760 });
  if (w.existed) return;
  let s = load() || newLife();
  let busy = false;
  const body = w.body;
  const draw = () => {
    const need = nextStep(s);
    const d = toSheet(s);
    const upp = CHARS.map((k) => (k in s.chars ? ehex(s.chars[k]) : '_')).join('');
    const skills = d.skills.map((x) => `${x.name} ${x.level}`).join(', ');
    body.innerHTML = `<div class="lifepath">
      <div class="lp-top">
        <div><span class="muted small">UPP</span> <b class="mono lp-upp">${esc(upp)}</b> <span class="muted small">· age ${s.age} · ${s.terms} term${s.terms === 1 ? '' : 's'}${s.cash ? ` · Cr${s.cash.toLocaleString('en-GB')}` : ''}</span></div>
        <button class="btn ghost small" data-act="restart" title="Throw this one away and start again">Start again</button>
      </div>
      ${s.careers.length ? `<div class="small"><b>Career</b> ${esc(d.career)}</div>` : ''}
      ${skills ? `<div class="small"><b>Skills</b> ${esc(skills)}</div>` : ''}
      <ol class="lp-log">${s.log.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>
      <div class="lp-step">${stepHtml(need)}</div>
      <label class="check small"><input type="checkbox" class="lp-chat" ${localStorage.getItem('lantern.lifepathChat') === '0' ? '' : 'checked'}> Roll in chat (and with GoDice, if they're picked in the Dice tab)</label>
    </div>`;
    const log = body.querySelector('.lp-log');
    log.scrollTop = log.scrollHeight;
    body.querySelector('.lp-chat').onchange = (e) => localStorage.setItem('lantern.lifepathChat', e.target.checked ? '1' : '0');
    body.querySelector('[data-act="restart"]').onclick = () => { s = newLife(); keep(s); draw(); };
    body.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => step(b.dataset.pick)));
    const rb = body.querySelector('[data-act="roll"]');
    if (rb) rb.onclick = () => rollFor(need);
    const all = body.querySelector('[data-act="roll-all"]');
    if (all) all.onclick = async () => { for (let n = nextStep(s); s.phase === 'chars'; n = nextStep(s)) if (!(await rollFor(n, { quiet: true }))) break; draw(); };
    const make = body.querySelector('[data-act="make"]');
    if (make) make.onclick = () => finish(make);
  };
  const step = (answer) => {
    try { apply(s, answer); keep(s); } catch (e) { toast(e.message, true); }
    draw();
  };
  async function rollFor(need, { quiet = false } = {}) {
    if (busy) return false;
    busy = true;
    try {
      const expr = `${need.dice}${need.dm ? (need.dm > 0 ? `+${need.dm}` : `${need.dm}`) : ''}`;
      let total;
      if (body.querySelector('.lp-chat')?.checked) {
        const r = await roll(expr, { label: need.label });
        if (!r) return false; // cancelled or failed (rolls.js says why)
        total = r.total;
      } else {
        const [n, sides] = need.dice.split('d').map(Number);
        total = need.dm;
        for (let i = 0; i < n; i++) total += cryptoRnd(sides);
      }
      apply(s, total); keep(s);
      if (!quiet) draw();
      return true;
    } catch (e) { toast(e.message, true); return false; } finally { busy = false; }
  }
  async function finish(btn) {
    btn.disabled = true;
    const name = body.querySelector('.lp-name')?.value.trim() || 'New Traveller';
    try {
      const data = toSheet(s, { ...SYSTEMS.traveller.defaults(), name });
      const { id } = await call(socket, 'sheet:create', { system: 'traveller', data });
      localStorage.removeItem(KEY());
      w.close();
      onDone?.(id);
    } catch (e) { toast(e.message, true); btn.disabled = false; }
  }
  draw();
}

function stepHtml(need) {
  if (need.kind === 'done') {
    return `<h4>All done</h4>
      <label class="f">Name <input class="lp-name" maxlength="60" placeholder="Your traveller's name"></label>
      <div class="row"><button class="btn primary" data-act="make">Create sheet</button></div>
      <p class="muted small">The life story goes in the sheet's notes.</p>`;
  }
  if (need.kind === 'roll') {
    const dm = need.dm ? ` ${signed(need.dm)}` : '';
    return `<h4>${esc(need.label)}</h4>
      <div class="row"><button class="btn primary" data-act="roll">🎲 Roll ${esc(need.dice.toUpperCase().replace('1D6', '1D').replace('2D6', '2D'))}${esc(dm)}</button>
      ${need.label.startsWith('Characteristic') ? '<button class="btn ghost" data-act="roll-all">Roll all six</button>' : ''}</div>
      ${need.target != null ? `<p class="muted small">You need ${need.target} or more${need.dm ? ` (DM ${signed(need.dm)} included)` : ''}.</p>` : ''}`;
  }
  return `<h4>${esc(need.label)}</h4>
    <div class="lp-opts">${need.options.map(([v, t, note]) => `<button class="lp-opt" data-pick="${esc(v)}"><b>${esc(t)}</b>${note ? `<span class="muted small">${esc(note)}</span>` : ''}</button>`).join('')}</div>`;
}
