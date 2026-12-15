// Library ▸ Tables and Library ▸ NPCs (GM only): the GM's preparation tools.
// Tables: built-in ones for the campaign's game (shared/gmlib/) plus the GM's own; rolls go to chat, GM only unless
// "Show rolls to players" is ticked. NPCs: built-in townsfolk and baddies for each game (D&D's are the SRD stat
// blocks) plus the GM's own; "Add" makes ready-to-use character sheets, owned by the GM and not shared.
import { $, esc, store, call, toast, openWindow, uploadImage } from './util.js';
import { serverUrl } from './net.js';
import { SYSTEMS } from './systems.js';
import { loadCat, openEntry } from './rules.js';
import { cardFacts } from '../../shared/cards.js';
import { parseRows, rowsToText, tableDie, rollTable, finder } from '../../shared/gmtables.js';
import { mergeSheet, monsterSheet, rollHitDice } from '../../shared/npcsheet.js';
import { GM_SYSTEMS, builtinTables, builtinNpcs, campaignPack, sheetSystemOf } from '../../shared/gmlib/index.js';
import { SETTINGS } from '../../shared/settings.js';
import { buildTree, treeHtml } from './foldertree.js';
import { ancestorsOf } from '../../shared/folders.js';
import { openTravGen } from './travgen-ui.js';

let socket;
let own = { tables: [], npcs: [] };
const pick = { tables: null, npcs: null }; // the game whose built-ins are listed (null = the campaign's)
const query = { tables: '', npcs: '' };
const opened = { tables: new Set(), npcs: new Set() };
let srd = null; // D&D SRD creatures, loaded when first needed

const sysName = (s) => (SETTINGS[s] && !SETTINGS[s].ruleset ? `${SETTINGS[s].name} (setting)` : SYSTEMS[s]?.name || s);
const systemOf = (kind) => pick[kind] || campaignPack(store.settings);
const showRolls = () => localStorage.getItem('lantern.tableShow') === '1';
const randomRoll = (sides) => 1 + Math.floor(Math.random() * sides);

export function initGmPrep(s) {
  socket = s;
  socket.on('gmlib', (lib) => {
    own = { tables: lib?.tables || [], npcs: lib?.npcs || [] };
    renderTables(); renderNpcs();
  });
  store.on('settings', () => { renderTables(); renderNpcs(); });
  for (const kind of ['tables', 'npcs']) {
    const sel = $(`#${kind}-system`);
    sel.innerHTML = GM_SYSTEMS.map((k) => `<option value="${k}">${esc(sysName(k))}</option>`).join('');
    sel.onchange = () => { pick[kind] = sel.value === campaignPack(store.settings) ? null : sel.value; kind === 'tables' ? renderTables() : renderNpcs(); };
    $(`#${kind}-q`).oninput = (e) => { query[kind] = e.target.value.trim().toLowerCase(); kind === 'tables' ? renderTables() : renderNpcs(); };
  }
  const show = $('#tables-show');
  show.checked = showRolls();
  show.onchange = () => localStorage.setItem('lantern.tableShow', show.checked ? '1' : '0');
  $('#table-new').onclick = () => editTable(null);
  $('#npc-new').onclick = () => editNpc(null);
  // Traveller only: the NPC generator and encounter tables (travgen-ui.js)
  $('#tables-travgen').onclick = () => openTravGen('enc');
  $('#npcs-travgen').onclick = () => openTravGen('npc');
}

// ---------- shared bits ----------
function groupsHtml(kind, sections) {
  // sections: [{ key, title, items: [html] }]
  if (!sections.some((s) => s.items.length)) return `<p class="muted small empty">${query[kind] ? 'Nothing matches that.' : 'Nothing here yet.'}</p>`;
  return sections.filter((s) => s.items.length).map((s) => {
    const isOpen = query[kind] || opened[kind].has(s.key) || s.open;
    return `<details class="ho-group gp-group" data-group="${esc(s.key)}" ${isOpen ? 'open' : ''}>
      <summary><b>${esc(s.title)}</b> <span class="muted small">${s.items.length}</span></summary>
      ${s.html ? `<div class="gp-tree">${s.html}</div>` : `<ul class="gp-list">${s.items.join('')}</ul>`}</details>`;
  }).join('');
}
/** Your own tables or NPCs in their folders (a group may be a path: "Encounters/Town/Night"). */
const ownTree = (kind, list, row) => treeHtml(buildTree(list, (x) => x.group), {
  key: kind, eager: true, ulClass: 'gp-list', item: row, isOpen: (k) => !!query[kind] || opened[kind].has(k),
});
/** Folders already used, for the editor's suggestions. */
const groupChoices = (list) => [...new Set(list.flatMap((x) => ancestorsOf(x.group || '')))].sort();
function trackOpen(el, kind) {
  el.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', (e) => {
    if (e.target !== d) return;
    const k = d.dataset.group || d.dataset.key;
    d.open ? opened[kind].add(k) : opened[kind].delete(k);
  }));
}
const byGroup = (list) => {
  const m = new Map();
  for (const x of list) { const g = x.group || 'Other'; if (!m.has(g)) m.set(g, []); m.get(g).push(x); }
  return m;
};
function armDelete(btn, run) {
  btn.onclick = () => {
    if (!btn.dataset.armed) {
      btn.dataset.armed = '1'; btn.textContent = 'Delete?'; btn.classList.add('armed');
      setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = 'Delete'; btn.classList.remove('armed'); } }, 4000);
      return;
    }
    run();
  };
}

// ---------- tables ----------
const tablesFor = (sys) => builtinTables(sys);
const findAny = (sys) => finder(own.tables, tablesFor(sys), tablesFor(campaignPack(store.settings)));
const tableById = (id) => own.tables.find((t) => t.id === id) || tablesFor(systemOf('tables')).find((t) => t.id === id);
const matchT = (t) => !query.tables || `${t.name} ${t.group} ${t.rows.map((r) => r.text).join(' ')}`.toLowerCase().includes(query.tables);

function renderTables() {
  const el = $('#tables-list');
  if (!el) return;
  const sys = systemOf('tables');
  $('#tables-system').value = sys;
  $('#tables-travgen').hidden = sys !== 'traveller';
  const row = (t) => `<li class="gp-row" data-id="${esc(t.id)}">
      <button class="gp-name" data-act="open" title="See the table">${esc(t.name)}</button>
      <span class="muted small gp-die">${esc(tableDie(t))}</span>
      <button class="btn gp-roll" data-act="roll" title="Roll on it">🎲 Roll</button></li>`;
  const mine = own.tables.filter(matchT);
  const built = byGroup(tablesFor(sys).filter(matchT));
  const sections = [{ key: '_own', title: 'Your tables', items: mine.map(row), html: ownTree('tables', mine, row), open: true }];
  for (const [g, list] of built) sections.push({ key: `${sys}:${g}`, title: g, items: list.map(row) });
  el.innerHTML = groupsHtml('tables', sections)
    + (own.tables.length ? '' : '<p class="muted small gp-hint">Make your own with <b>+ New table</b>, or open a built-in one and press <b>Copy and edit</b>.</p>');
  trackOpen(el, 'tables');
  el.querySelectorAll('.gp-row').forEach((li) => {
    const t = tableById(li.dataset.id);
    li.querySelector('[data-act="open"]').onclick = () => openTable(t);
    li.querySelector('[data-act="roll"]').onclick = (e) => rollOn(t, e.target);
  });
}

async function rollOn(t, btn) {
  if (btn) btn.disabled = true;
  try { await call(socket, 'table:roll', { id: t.id, show: showRolls() }); }
  catch (e) { toast(e.message, true); }
  if (btn) btn.disabled = false;
}

function openTable(t) {
  const w = openWindow(`table:${t.id}`, { title: t.name, width: 440, height: 560 });
  const mine = own.tables.some((x) => x.id === t.id);
  w.body.innerHTML = `
    <div class="gp-head">
      <span class="muted small">${esc(t.group ? t.group.split('/').join(' › ') : 'No folder')} · roll ${esc(tableDie(t))}${mine ? '' : ' · built in'}</span>
      <span class="gp-actions">
        <button class="btn" data-act="roll">🎲 Roll</button>
        <button class="btn ghost" data-act="try" title="Roll here without posting to chat">Try</button>
        <button class="btn ghost" data-act="edit">${mine ? 'Edit' : 'Copy and edit'}</button>
        ${mine ? '<button class="btn ghost" data-act="delete">Delete</button>' : ''}
      </span>
    </div>
    <div class="gp-try" hidden></div>
    <table class="gp-table"><tbody>${t.rows.map((r) => `<tr><td class="gp-n">${r.min === r.max ? r.min : `${r.min}–${r.max}`}</td><td>${linkRefs(r.text)}</td></tr>`).join('')}</tbody></table>
    <p class="muted small">{2d6} rolls dice in a result; {@Table name} rolls on another table.</p>`;
  const q = (s) => w.body.querySelector(s);
  q('[data-act="roll"]').onclick = (e) => rollOn(t, e.target);
  q('[data-act="try"]').onclick = async () => {
    const r = await rollTable(t, { roll: randomRoll, find: findAny(t.system === 'any' ? campaignPack(store.settings) : t.system) });
    const box = q('.gp-try');
    box.hidden = false;
    box.innerHTML = `<b>${esc(r.die)} → ${r.total}</b>: ${esc(r.text)}${r.steps.length ? `<div class="muted small">${r.steps.map((x) => `${esc(x.name)} (${esc(x.die)} → ${x.total})`).join(' · ')}</div>` : ''}`;
  };
  q('[data-act="edit"]').onclick = () => { w.close(); editTable(mine ? t : { ...t, id: null, name: `${t.name} (mine)`, group: t.group }); };
  if (mine) armDelete(q('[data-act="delete"]'), () => call(socket, 'tables:delete', { id: t.id }).then(() => w.close()).catch((e) => toast(e.message, true)));
  w.body.querySelectorAll('[data-table]').forEach((a) => (a.onclick = (e) => {
    e.preventDefault();
    const sub = findAny(t.system === 'any' ? campaignPack(store.settings) : t.system)(a.dataset.table);
    if (sub) openTable(sub); else toast(`There's no table called "${a.dataset.table}"`, true);
  }));
}
const linkRefs = (text) => esc(text).replace(/\{@([^{}]+)\}/g, (_, n) => `<a href="#" data-table="${n.trim()}">${n.trim()}</a>`);

function editTable(t) {
  const isNew = !t?.id;
  const w = openWindow(`table-edit:${t?.id || 'new'}`, { title: isNew ? 'New table' : `Edit ${t.name}`, width: 460, height: 600 });
  w.body.innerHTML = `
    <div class="gp-form">
      <label>Name <input class="te-name" maxlength="60" value="${esc(t?.name || '')}" placeholder="e.g. Sewer encounters"></label>
      <div class="gp-two">
        <label>Folder <input class="te-group" maxlength="300" value="${esc(t?.group || '')}" placeholder="e.g. Encounters/Town" title="Folders inside folders: put / between them" list="te-groups"></label>
        <label>Dice <input class="te-die" maxlength="30" value="${esc(t?.die || '')}" placeholder="auto"></label>
      </div>
      <datalist id="te-groups">${groupChoices(own.tables).map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
      <label>Results, one per line
        <textarea class="te-rows" rows="14" placeholder="1-3  A pack of {1d4+1} wolves&#10;4    A lost merchant&#10;5-6  Nothing, but it's very quiet&#10;&#10;…or just one result per line, all equally likely">${esc(t ? rowsToText(t.rows) : '')}</textarea></label>
      <p class="muted small">Start a line with a number or range (<code>1-3</code>) to weight it; otherwise each line gets one slot.
        Leave Dice blank to roll one of each line, or set it (<code>2d6</code>, <code>d100</code>).
        <code>{2d6}</code> rolls dice in the result; <code>{@Table name}</code> rolls on another table, yours or a built-in one.</p>
      <div class="gp-preview muted small"></div>
      <div class="row"><button class="btn" data-act="save">Save</button><button class="btn ghost" data-act="try">Try a roll</button></div>
    </div>`;
  const q = (s) => w.body.querySelector(s);
  const read = () => ({ name: q('.te-name').value.trim(), group: q('.te-group').value.trim(), die: q('.te-die').value.trim(), rows: parseRows(q('.te-rows').value) });
  const preview = () => { const n = parseRows(q('.te-rows').value); q('.gp-preview').textContent = n.length ? `${n.length} result${n.length === 1 ? '' : 's'}, rolled on ${q('.te-die').value.trim() || tableDie({ rows: n })}` : ''; };
  q('.te-rows').oninput = preview; q('.te-die').oninput = preview; preview();
  q('[data-act="try"]').onclick = async () => {
    const d = read();
    if (!d.rows.length) return toast('Add some results first', true);
    try { const r = await rollTable(d, { roll: randomRoll, find: findAny(campaignPack(store.settings)) }); q('.gp-preview').innerHTML = `<b>${esc(tableDie(d))} → ${r.total}</b>: ${esc(r.text)}`; }
    catch (e) { toast(e.message, true); }
  };
  let warned = '';
  q('[data-act="save"]').onclick = async () => {
    const d = read();
    // a die that can't reach every result (or rolls past them all) is usually a leftover from a copied table
    const m = /^(\d*)d(\d+)$/i.exec(d.die);
    if (m && d.rows.length) {
      const lo = +m[1] || 1; const hi = lo * +m[2];
      const top = Math.max(...d.rows.map((r) => r.max)); const bottom = Math.min(...d.rows.map((r) => r.min));
      const key = `${d.die}|${bottom}|${top}`;
      if ((hi !== top || lo > bottom) && warned !== key) {
        warned = key;
        q('.gp-preview').innerHTML = `<b>Check the dice:</b> ${esc(d.die)} rolls ${lo}–${hi}, but your results run ${bottom}–${top}. Rolls outside land on the nearest result. Clear Dice to roll one of each line, or press Save again to keep it.`;
        return;
      }
    }
    try {
      const r = await call(socket, 'tables:save', { id: isNew ? null : t.id, table: d });
      toast(isNew ? 'Table saved' : 'Table updated');
      opened.tables.add('_own');
      w.close();
      setTimeout(() => { const nt = own.tables.find((x) => x.id === r.id); if (nt) openTable(nt); }, 150);
    } catch (e) { toast(e.message, true); }
  };
  q('.te-name').focus();
}

// ---------- NPCs ----------
async function loadSrd() {
  if (!srd) srd = await loadCat('dnd5e', 'monsters');
  return srd;
}
const srdMonster = (id) => srd?.find((m) => m.id === id);
// an NPC from any source as { id, name, group, about, system, image, data, srd?, mine }
function npcView(n) {
  if (n.srd) {
    const m = srdMonster(n.srd);
    return { ...n, name: m?.name || n.srd, data: m ? monsterSheet(m) : null, mine: false };
  }
  return { ...n, name: n.name || n.data?.name, mine: own.npcs.some((x) => x.id === n.id) };
}
const matchN = (n) => !query.npcs || `${n.name} ${n.group} ${n.about}`.toLowerCase().includes(query.npcs);

async function renderNpcs() {
  const el = $('#npcs-list');
  if (!el) return;
  const sys = systemOf('npcs');
  $('#npcs-system').value = sys;
  $('#npcs-travgen').hidden = sys !== 'traveller';
  if (sys === 'dnd5e' && !srd) { el.innerHTML = '<p class="muted small">Loading the SRD creatures…</p>'; await loadSrd().catch(() => { srd = []; }); }
  const row = (n) => `<li class="gp-row gp-npc" data-id="${esc(n.id)}">
      ${n.image ? `<img src="${esc(serverUrl(n.image))}" alt="">` : `<span class="gp-dot">${esc((n.name || '?')[0])}</span>`}
      <button class="gp-name" data-act="open" title="${esc(n.about || '')}">${esc(n.name)}<span class="muted small">${esc(n.about || '')}</span></button>
      <button class="btn gp-roll" data-act="add" title="Add a sheet for this NPC to the game (only you see it)">+ Add</button></li>`;
  const mine = own.npcs.filter((n) => (n.system || 'generic') === sheetSystemOf(sys)).map(npcView).filter(matchN);
  const built = builtinNpcs(sys).map(npcView).filter((n) => n.data).filter(matchN);
  const sections = [{ key: '_own', title: 'Your NPCs', items: mine.map(row), html: ownTree('npcs', mine, row), open: true }];
  for (const [g, list] of byGroup(built)) sections.push({ key: `${sys}:${g}`, title: g, items: list.map(row) });
  if (sys === 'dnd5e' && query.npcs) {
    const listed = new Set(built.map((n) => n.srd));
    const extra = (srd || []).filter((m) => !listed.has(m.id) && m.name.toLowerCase().includes(query.npcs)).slice(0, 60)
      .map((m) => npcView({ id: `dnd5e:${m.id}`, srd: m.id, group: 'Every SRD creature', about: `CR ${m.cr} ${m.type}`, system: 'dnd5e' }));
    sections.push({ key: 'srd-all', title: 'Every SRD creature', items: extra.map(row) });
  }
  const others = own.npcs.filter((n) => (n.system || 'generic') !== sys).length;
  el.innerHTML = groupsHtml('npcs', sections)
    + (sys === 'dnd5e' && !query.npcs ? '<p class="muted small gp-hint">Search to find any of the SRD\'s creatures.</p>' : '')
    + (others ? `<p class="muted small gp-hint">${others} of your NPCs are for other games: pick the game above to see them.</p>` : '');
  trackOpen(el, 'npcs');
  const views = [...mine, ...built];
  el.querySelectorAll('.gp-npc').forEach((li) => {
    const n = findNpc(li.dataset.id, sys) || views.find((x) => x.id === li.dataset.id);
    li.querySelector('[data-act="open"]').onclick = () => openNpc(n);
    li.querySelector('[data-act="add"]').onclick = (e) => addToGame(n, 1, e.target);
  });
}
function findNpc(id, sys) {
  const o = own.npcs.find((x) => x.id === id);
  if (o) return npcView(o);
  const b = builtinNpcs(sys).find((x) => x.id === id);
  if (b) return npcView(b);
  if (id.startsWith('dnd5e:') && srdMonster(id.slice(6))) return npcView({ id, srd: id.slice(6), group: 'Every SRD creature', about: '', system: 'dnd5e' });
  return null;
}

/** Make sheets for an NPC: numbered when there's more than one; D&D can roll each one's hit points. */
async function addToGame(n, count = 1, btn, { rollHp = false } = {}) {
  const sys = SYSTEMS[n.system] ? n.system : 'generic';
  if (!n.data) return toast('That NPC has no stats yet', true);
  if (btn) btn.disabled = true;
  try {
    const base = mergeSheet(SYSTEMS[sys].defaults({ setting: store.settings?.setting }), n.data);
    if (n.image && !base.portrait) base.portrait = n.image;
    for (let i = 1; i <= count; i++) {
      const data = structuredClone(base);
      if (count > 1) data.name = `${base.name || n.name} ${i}`;
      if (rollHp && sys === 'dnd5e') { const hp = rollHitDice(data.hitDice, randomRoll); if (hp) { data.hp = hp; data.hpMax = hp; } }
      await call(socket, 'sheet:create', { system: sys, data });
    }
    toast(count > 1 ? `Added ${count} × ${n.name} to Sheets` : `Added ${n.name} to Sheets`);
  } catch (e) { toast(e.message, true); }
  if (btn) btn.disabled = false;
}

function factsHtml(n) {
  if (!n.data) return '';
  const f = cardFacts(n.system, mergeSheet(SYSTEMS[n.system]?.defaults() || {}, n.data));
  return `<div class="gp-facts">
    ${f.subtitle ? `<div class="muted small">${esc(f.subtitle)}</div>` : ''}
    <div class="gp-stats">${[...f.stats, ...f.extras].map(([k, v]) => `<span><b>${esc(v)}</b><small>${esc(k)}</small></span>`).join('')}</div></div>`;
}

function openNpc(n) {
  if (!n) return;
  const w = openWindow(`npc:${n.id}`, { title: n.name, width: 440, height: 520 });
  const notes = String(n.data?.notes || n.data?.features || '').trim();
  w.body.innerHTML = `
    <div class="gp-npc-top">
      ${n.image ? `<img class="gp-portrait" src="${esc(serverUrl(n.image))}" alt="">` : ''}
      <div><div class="muted small">${esc(sysName(n.system))} · ${esc(n.group ? n.group.split('/').join(' › ') : 'No folder')}${n.mine ? '' : ' · built in'}</div>
        <p>${esc(n.about || '')}</p></div>
    </div>
    ${factsHtml(n)}
    <div class="gp-add row">
      <label class="small">How many <input type="number" class="np-count" min="1" max="20" value="1"></label>
      ${n.system === 'dnd5e' ? '<label class="small"><input type="checkbox" class="np-hp"> Roll hit points</label>' : ''}
      <button class="btn" data-act="add">+ Add to game</button>
    </div>
    <div class="row">
      ${n.srd ? '<button class="btn ghost" data-act="block">Stat block</button>' : ''}
      <button class="btn ghost" data-act="edit">${n.mine ? 'Edit' : 'Copy to your NPCs'}</button>
      ${n.mine ? '<button class="btn ghost" data-act="delete">Delete</button>' : ''}
    </div>
    ${notes ? `<pre class="gp-notes">${esc(notes)}</pre>` : ''}
    <p class="muted small">Added NPCs appear in Sheets, owned by you and hidden from players. Drag one onto the map for a token.</p>`;
  const q = (s) => w.body.querySelector(s);
  q('[data-act="add"]').onclick = (e) => addToGame(n, Math.max(1, Math.min(20, +q('.np-count').value || 1)), e.target, { rollHp: !!q('.np-hp')?.checked });
  if (n.srd) q('[data-act="block"]').onclick = () => openEntry('dnd5e', 'monsters', n.srd);
  q('[data-act="edit"]').onclick = () => { w.close(); editNpc(n.mine ? n : { ...n, id: null, srd: null, mine: false }); };
  if (n.mine) armDelete(q('[data-act="delete"]'), () => call(socket, 'npcs:delete', { id: n.id }).then(() => w.close()).catch((e) => toast(e.message, true)));
}

function editNpc(n) {
  const isNew = !n?.id;
  const sys0 = n?.system || sheetSystemOf(systemOf('npcs'));
  const SHEET_PACKS = GM_SYSTEMS.filter((k) => SYSTEMS[k]);
  const w = openWindow(`npc-edit:${n?.id || 'new'}`, { title: isNew ? (n ? `Copy of ${n.name}` : 'New NPC') : `Edit ${n.name}`, width: 460, height: 620 });
  let image = n?.image || null;
  const sheets = store.sheets || [];
  w.body.innerHTML = `
    <div class="gp-form">
      <label>Name <input class="ne-name" maxlength="60" value="${esc(n?.name || '')}" placeholder="e.g. Old Mother Hesk"></label>
      <div class="gp-two">
        <label>Game <select class="ne-sys">${SHEET_PACKS.map((k) => `<option value="${k}" ${k === sys0 ? 'selected' : ''}>${esc(sysName(k))}</option>`).join('')}</select></label>
        <label>Folder <input class="ne-group" maxlength="300" title="Folders inside folders: put / between them" value="${esc(n?.group && n?.mine !== false ? n.group : (n?.group || ''))}" placeholder="e.g. Villagers/Inn" list="ne-groups"></label>
      </div>
      <datalist id="ne-groups">${groupChoices(own.npcs).map((g) => `<option value="${esc(g)}">`).join('')}</datalist>
      <label>Description <textarea class="ne-about" rows="4" maxlength="4000" placeholder="Who they are, what they want, how they talk">${esc(n?.about || '')}</textarea></label>
      <div class="gp-pic">
        <span class="gp-pic-img">${image ? `<img src="${esc(serverUrl(image))}" alt="">` : '<span class="muted small">No picture</span>'}</span>
        <label class="btn ghost file">Picture…<input type="file" class="ne-file" accept="image/*" hidden></label>
        <button class="btn ghost ne-nopic" ${image ? '' : 'hidden'}>Remove</button>
      </div>
      <label>Stats
        <select class="ne-stats">
          ${n?.data ? '<option value="keep">Keep these stats</option>' : ''}
          <option value="blank">A blank sheet</option>
          ${sheets.map((s) => `<option value="sheet:${esc(s.id)}">From the sheet: ${esc(s.data?.name || 'Unnamed')} (${esc(sysName(s.system))})</option>`).join('')}
        </select></label>
      <p class="muted small">To change the numbers, add the NPC to the game, edit its sheet, then come back here and pick <b>From the sheet</b>.</p>
      <div class="row"><button class="btn" data-act="save">Save</button></div>
    </div>`;
  const q = (s) => w.body.querySelector(s);
  const showPic = () => {
    q('.gp-pic-img').innerHTML = image ? `<img src="${esc(serverUrl(image))}" alt="">` : '<span class="muted small">No picture</span>';
    q('.ne-nopic').hidden = !image;
  };
  q('.ne-file').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { image = await uploadImage(f); showPic(); } catch (er) { toast(er.message, true); }
  };
  q('.ne-nopic').onclick = () => { image = null; showPic(); };
  q('.ne-stats').onchange = () => {
    const v = q('.ne-stats').value;
    if (!v.startsWith('sheet:')) return;
    const s = sheets.find((x) => x.id === v.slice(6));
    if (s) { q('.ne-sys').value = SHEET_PACKS.includes(s.system) ? s.system : 'generic'; if (!q('.ne-name').value.trim()) q('.ne-name').value = s.data?.name || ''; if (!image && s.data?.portrait) { image = s.data.portrait; showPic(); } }
  };
  q('[data-act="save"]').onclick = async () => {
    const name = q('.ne-name').value.trim();
    const system = q('.ne-sys').value;
    const v = q('.ne-stats').value;
    let data;
    if (v === 'keep') data = structuredClone(n.data);
    else if (v.startsWith('sheet:')) data = structuredClone(sheets.find((x) => x.id === v.slice(6))?.data || {});
    else data = SYSTEMS[system].defaults({ setting: store.settings?.setting });
    if (v === 'keep' && system !== (n.system || 'generic')) return toast(`These stats are for ${sysName(n.system)}. Pick a blank sheet or a sheet from ${sysName(system)}.`, true);
    data.name = name || data.name;
    delete data.card; delete data.tokenImage;
    try {
      await call(socket, 'npcs:save', { id: isNew ? null : n.id, npc: { name, system, group: q('.ne-group').value.trim(), about: q('.ne-about').value, image, data } });
      toast(isNew ? 'NPC saved' : 'NPC updated');
      opened.npcs.add('_own');
      if (system !== sheetSystemOf(systemOf('npcs'))) { pick.npcs = system === campaignPack(store.settings) ? null : system; renderNpcs(); }
      w.close();
    } catch (e) { toast(e.message, true); }
  };
  q('.ne-name').focus();
}
