// Traveller's NPCs & encounters window (Library ▸ NPCs or Tables ▸ "NPCs & encounters…", Traveller games, GM only).
// NPCs: pick a career (pirate, soldier, pilot, trader…) and how seasoned, make one or a crew, then add them to the
// game as sheets or keep them in the NPC library. Encounters: roll on a place's 2D table (with a DM for how busy or
// lawless it is); the people it names can be made in one click. The rules and lists live in shared/travnpc.js and
// shared/travencounter.js.
import { esc, call, toast, openWindow } from './util.js';
import { cryptoRnd } from './chargen.js';
import { SYSTEMS } from './systems.js';
import { mergeSheet } from '../../shared/npcsheet.js';
import { finder } from '../../shared/gmtables.js';
import { builtinTables } from '../../shared/gmlib/index.js';
import { CAREERS, EXPERIENCE, EXPERIENCE_IDS, careerGroups, generateNpc } from '../../shared/travnpc.js';
import { ENCOUNTERS, PLACES, rollEncounter } from '../../shared/travencounter.js';

let socket;
export function initTravGen(s) { socket = s; }

const st = { tab: 'npc', career: 'pirate', exp: 'regular', count: 1, npcs: [], place: 'starport', dm: 0, enc: null };
const showRolls = () => localStorage.getItem('lantern.tableShow') === '1';
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');

function careerOptions(withRandom) {
  return (withRandom ? '<option value="random">Any career</option>' : '')
    + careerGroups().map(([g, ids]) => `<optgroup label="${esc(g)}">${ids.map((id) => `<option value="${id}">${esc(CAREERS[id].name)}</option>`).join('')}</optgroup>`).join('');
}
const expOptions = () => `<option value="random">Any experience</option>${EXPERIENCE_IDS.map((k) => `<option value="${k}">${esc(EXPERIENCE[k].name)}: ${esc(EXPERIENCE[k].blurb.toLowerCase())}</option>`).join('')}`;

function npcCard(n, i) {
  const d = n.data;
  const skills = d.skills.map((s) => `${s.name} ${s.level}`).join(', ');
  const weapons = d.weapons.map((w) => `${w.name} (${w.damage})`).join(', ');
  return `<div class="tg-npc" data-i="${i}">
    <div class="tg-head"><b>${esc(n.name)}</b> <span class="mono tg-upp" title="UPP: STR DEX END INT EDU SOC">${esc(n.upp)}</span>
      <span class="tg-btns"><button class="btn ghost small" data-act="again" title="Make a different one">↻</button>
      <button class="btn ghost small" data-act="save" title="Keep in Library ▸ NPCs (Your NPCs ▸ Generated)">Save</button>
      <button class="btn small" data-act="add" title="Add a sheet to the game (only you see it)">+ Add</button></span></div>
    <div class="muted small">${esc(d.career)} · age ${esc(d.age)}</div>
    <div class="small"><b>Skills</b> ${esc(skills)}</div>
    <div class="small"><b>Carries</b> ${esc(weapons)}${d.armour ? `; ${esc(d.armour)} (+${d.protection})` : ''}; ${esc(d.equipment)}; ${esc(d.credits)}</div>
    <div class="small tg-notes">${esc(d.notes).replace(/\n/g, '<br>')}</div>
  </div>`;
}

const sheetOf = (n) => mergeSheet(SYSTEMS.traveller.defaults(), n.data);
async function addNpcs(list, btn) {
  if (btn) btn.disabled = true;
  try {
    for (const n of list) await call(socket, 'sheet:create', { system: 'traveller', data: sheetOf(n) });
    toast(list.length > 1 ? `Added ${list.length} NPCs to Sheets` : `Added ${list[0].name} to Sheets`);
  } catch (e) { toast(e.message, true); }
  if (btn) btn.disabled = false;
}
async function saveNpcs(list, btn) {
  if (btn) btn.disabled = true;
  try {
    for (const n of list) await call(socket, 'npcs:save', { npc: { name: n.name, group: n.group, about: n.about, system: 'traveller', data: n.data } });
    toast(list.length > 1 ? `Saved ${list.length} NPCs in Library ▸ NPCs` : `Saved ${list[0].name} in Library ▸ NPCs`);
  } catch (e) { toast(e.message, true); }
  if (btn) btn.disabled = false;
}

/** Cards for a list of NPCs, with their buttons wired; again(i) makes a replacement for card i. */
function wireCards(box, list, again) {
  box.querySelectorAll('.tg-npc').forEach((el) => {
    const i = +el.dataset.i;
    el.querySelector('[data-act="add"]').onclick = (e) => addNpcs([list[i]], e.target);
    el.querySelector('[data-act="save"]').onclick = (e) => saveNpcs([list[i]], e.target);
    el.querySelector('[data-act="again"]').onclick = () => { list[i] = again(list[i]); el.outerHTML = npcCard(list[i], i); wireCards(box, list, again); };
  });
}

export function openTravGen(tab) {
  if (tab) st.tab = tab;
  const w = openWindow('travgen', { title: 'Traveller NPCs & encounters', width: 560, height: 720 });
  if (w.existed) { show(w.body); return; }
  w.body.innerHTML = `
    <div class="mapgen travgen">
      <div class="chips tg-tabs"><button class="chip" data-tab="npc">NPCs</button><button class="chip" data-tab="enc">Encounters</button></div>
      <section data-pane="npc">
        <div class="tg-form">
          <label>Career <select data-f="career">${careerOptions(true)}</select></label>
          <label>Experience <select data-f="exp">${expOptions()}</select></label>
          <label>How many <input type="number" data-f="count" min="1" max="12" value="1"></label>
          <button class="btn" data-act="make">Make</button>
        </div>
        <p class="muted small tg-blurb"></p>
        <div class="tg-bulk row" hidden><button class="btn ghost" data-act="save-all">Save all</button><button class="btn" data-act="add-all">+ Add all to the game</button></div>
        <div class="tg-list"></div>
      </section>
      <section data-pane="enc">
        <div class="tg-form">
          <label>Where <select data-f="place">${PLACES.map((p) => `<option value="${p}">${esc(ENCOUNTERS[p].place)}</option>`).join('')}</select></label>
          <label>DM <select data-f="dm"></select></label>
          <button class="btn" data-act="roll">Roll 2D</button>
        </div>
        <p class="muted small tg-place"></p>
        <div class="tg-enc"></div>
      </section>
      <p class="muted small">Made NPCs are Traveller sheets, owned by you and hidden from players: drag one onto the map for a token. These tables are also in Library ▸ Tables, to roll straight into chat.</p>
    </div>`;
  const body = w.body;
  const f = (k) => body.querySelector(`[data-f="${k}"]`);
  f('career').value = st.career; f('exp').value = st.exp; f('count').value = st.count; f('place').value = st.place;
  body.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { st.tab = b.dataset.tab; show(body); }));

  // ---- NPCs
  const blurb = () => { body.querySelector('.tg-blurb').textContent = CAREERS[st.career]?.blurb ? `${CAREERS[st.career].blurb}.` : 'A career picked at random for each one.'; };
  f('career').onchange = () => { st.career = f('career').value; blurb(); };
  f('exp').onchange = () => { st.exp = f('exp').value; };
  f('count').oninput = () => { st.count = Math.max(1, Math.min(12, +f('count').value || 1)); };
  const make = () => generateNpc({ career: st.career, experience: st.exp, rnd: cryptoRnd });
  const list = body.querySelector('.tg-list');
  const drawNpcs = () => {
    list.innerHTML = st.npcs.map(npcCard).join('');
    body.querySelector('.tg-bulk').hidden = st.npcs.length < 2;
    wireCards(list, st.npcs, (old) => generateNpc({ career: old.career, experience: st.exp === 'random' ? 'random' : old.experience, rnd: cryptoRnd }));
  };
  body.querySelector('[data-act="make"]').onclick = () => { st.npcs = Array.from({ length: st.count }, () => make()); drawNpcs(); };
  body.querySelector('[data-act="add-all"]').onclick = (e) => addNpcs(st.npcs, e.target);
  body.querySelector('[data-act="save-all"]').onclick = (e) => saveNpcs(st.npcs, e.target);
  blurb();
  if (st.npcs.length) drawNpcs();

  // ---- encounters
  const dms = () => {
    const e = ENCOUNTERS[st.place];
    f('dm').innerHTML = e.dms.map(([n, label]) => `<option value="${n}">${esc(signed(n))} ${esc(label)}</option>`).join('');
    if (!e.dms.some(([n]) => n === st.dm)) st.dm = 0;
    f('dm').value = st.dm;
    body.querySelector('.tg-place').textContent = `${e.blurb}. Low rolls are rough, high rolls orderly.`;
  };
  f('place').onchange = () => { st.place = f('place').value; dms(); };
  f('dm').onchange = () => { st.dm = +f('dm').value; };
  dms();
  const encBox = body.querySelector('.tg-enc');
  const drawEnc = () => {
    const e = st.enc;
    if (!e) { encBox.innerHTML = ''; return; }
    encBox.innerHTML = `<div class="tg-result">
      <div class="muted small">${esc(e.name)}: 2D ${e.dice.join('+')}${e.dm ? ` ${signed(e.dm)}` : ''} → <b>${e.total}</b></div>
      <p class="tg-text">${esc(e.text)}</p>
      ${e.reaction ? `<div class="small"><b>Reaction</b> (2D ${e.reaction.total}): ${esc(e.reaction.text)}</div>` : ''}
      ${e.people.length ? `<div class="small"><b>Who</b> ${e.people.map((p) => `${esc(p.label)}${p.count > 1 ? ` ×${p.count}` : ''} <span class="muted">(${esc(p.career === 'random' ? 'any career' : CAREERS[p.career].name)}${EXPERIENCE[p.experience] ? `, ${esc(EXPERIENCE[p.experience].name.toLowerCase())}` : ''})</span>`).join(', ')}</div>` : ''}
      <div class="row tg-enc-btns">
        <button class="btn ghost" data-act="chat" title="${showRolls() ? 'Everyone sees it (Library ▸ Tables ▸ Show rolls to players)' : 'Only you see it'}">Post to chat</button>
        ${e.people.length && !e.npcs ? '<button class="btn" data-act="people">Make these NPCs</button>' : ''}
      </div>
      ${e.npcs ? `<div class="tg-bulk row"><button class="btn ghost" data-act="save-all">Save all</button><button class="btn" data-act="add-all">+ Add all to the game</button></div><div class="tg-list"></div>` : ''}
    </div>`;
    encBox.querySelector('[data-act="chat"]').onclick = () => postEncounter(e);
    const ppl = encBox.querySelector('[data-act="people"]');
    if (ppl) ppl.onclick = () => {
      e.npcs = e.people.flatMap((p) => Array.from({ length: Math.min(12, p.count) }, (_, k) => {
        const n = generateNpc({ career: p.career, experience: p.experience, rnd: cryptoRnd });
        return label(n, p, k);
      }));
      drawEnc();
    };
    if (e.npcs) {
      const box = encBox.querySelector('.tg-list');
      box.innerHTML = e.npcs.map(npcCard).join('');
      wireCards(box, e.npcs, (old) => label(generateNpc({ career: old.career, experience: old.role.experience, rnd: cryptoRnd }), old.role, old.k));
      encBox.querySelector('[data-act="add-all"]').onclick = (ev) => addNpcs(e.npcs, ev.target);
      encBox.querySelector('[data-act="save-all"]').onclick = (ev) => saveNpcs(e.npcs, ev.target);
    }
  };
  body.querySelector('[data-act="roll"]').onclick = async () => {
    try {
      const find = finder(builtinTables('traveller'));
      st.enc = await rollEncounter(st.place, { rnd: cryptoRnd, dm: st.dm, find });
      drawEnc();
    } catch (err) { toast(err.message, true); }
  };
  drawEnc();
  show(body);
}

/** An encounter's NPC keeps its role (the Bosun, Customs officer 2…) in front of its name and in its folder. */
function label(n, role, k) {
  const tag = role.count > 1 ? `${role.label} ${k + 1}` : role.label;
  const data = { ...n.data, name: `${n.name} (${tag})` };
  return { ...n, name: data.name, group: `Generated/Encounters/${role.label}`, data, role, k };
}

async function postEncounter(e) {
  const who = e.people.map((p) => `${p.label}${p.count > 1 ? ` ×${p.count}` : ''}`).join(', ');
  const text = `🎲 ${e.name} (2D${e.dm ? ` ${signed(e.dm)}` : ''} → ${e.total})${showRolls() ? '' : ' · GM only'}\n${e.text}${who ? `\nWho: ${who}` : ''}${e.reaction ? `\nReaction: ${e.reaction.text}` : ''}`;
  try { await call(socket, 'chat:send', { text, gm: !showRolls() }); } catch (err) { toast(err.message, true); }
}

function show(body) {
  body.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === st.tab));
  body.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== st.tab; });
}

