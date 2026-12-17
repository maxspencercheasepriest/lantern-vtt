// The logic editor (GM): wire triggers, conditions and actions together like Node-RED, with no code. Edits are a
// draft until Deploy; the server (logic.js) runs the deployed flows. Also the Library ▸ Logic tab (on / paused /
// off, GM buttons, Stop everything) and the Go / Skip questions flows ask the GM. The format: shared/logic.js.
import { $, $$, esc, store, call, toast, openWindow, getWindow, debounce } from './util.js';
import { NODES, KINDS, WHO, RULE_OPS, LIMITS, cleanNode, cleanFlows, outsOf, outLabels, summaryOf, missingOf, powersOf, hasInput, subOuts } from '../../shared/logic.js';
import { TEMPLATES } from '../../shared/logic-templates.js';
import { FX, LOOKS, ACTIONS as CUE_ACTIONS } from '../../shared/cues.js';

let socket;
let state = { mode: 'on', flows: [], draft: null, vars: { campaign: {}, chars: {} }, events: {}, asks: [], buttons: [] };
let status = {};
let log = [];
let refs = { doors: [], scenes: [], handouts: [], tracks: [], cues: [], players: [], requests: [], zones: [], npcs: [], clocks: [], tables: [] };

// the editor's own state
let draft = [];     // the flows being edited
let tab = null;     // the flow tab showing
let sel = new Set(); // selected node ids
let selWire = null; // { from, port, to }
let view = { x: 40, y: 40, z: 1 };
let bottom = 'debug';

const W = 200;                       // node width
const portY = (i) => 34 + i * 20;    // where a way out sits, from the node's top
const heightOf = (n) => Math.max(52, 26 + Math.max(1, outsOf(n)) * 20);
const uid = () => Math.random().toString(36).slice(2, 10);
const clone = (x) => JSON.parse(JSON.stringify(x));
const flowOf = () => draft.find((f) => f.id === tab) || draft[0];
const dirty = () => JSON.stringify(draft) !== JSON.stringify(state.flows);

export function initLogic(s) {
  socket = s;
  socket.on('logic', (st) => {
    const wasDeployed = JSON.stringify(state.flows);
    state = { ...state, ...st };
    renderTab(); renderAsks();
    // someone else (another GM tab) deployed: take it if nothing is being edited here
    if (getWindow('logic') && JSON.stringify(state.flows) !== wasDeployed && JSON.stringify(draft) === wasDeployed) { draft = clone(state.flows); render(); }
    else if (getWindow('logic')) { renderTop(); renderBottom(); }
  });
  socket.on('logic:refs', (r) => { refs = { ...refs, ...r }; if (getWindow('logic')) { renderNodes(); renderInspector(); } });
  socket.on('logic:status', (st) => { status = st || {}; if (getWindow('logic')) renderNodes(); });
  socket.on('logic:debug', (e) => { log.push(e); if (log.length > 200) log.shift(); if (getWindow('logic') && bottom === 'debug') renderBottom(); if (e.bad && !getWindow('logic') && store.isGM) toast(`Logic: ${e.text}`, true); });
  $('#logic-open')?.addEventListener('click', openEditor);
  $('#logic-mode')?.addEventListener('change', (e) => setMode(e.target.value));
  $('#logic-stop')?.addEventListener('click', stopAll);
  $('#logic-session')?.addEventListener('click', () => call(socket, 'logic:session', {}).then((r) => toast(r.fired ? 'Session started' : 'Session started (no flow listens for it)'), (e) => toast(e.message, true)));
  $('#logic-buttons')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-btn]');
    if (b) call(socket, 'logic:button', { node: b.dataset.btn }).catch((err) => toast(err.message, true));
  });
}

/** A chat line starting with / that isn't one of Lantern's own commands: the GM's flows may be listening. */
export async function chatCommand(text) {
  const r = await call(socket, 'chat:command', { text });
  return r.fired > 0;
}

const setMode = (mode) => call(socket, 'logic:mode', { mode }).catch((e) => toast(e.message, true));
async function stopAll() {
  try {
    const r = await call(socket, 'logic:stop', { audio: true });
    toast(`Stopped everything${r.stopped ? ` (${r.stopped} waiting)` : ''}`);
  } catch (e) { toast(e.message, true); }
}

// ---------- Library ▸ Logic ----------
function renderTab() {
  const m = $('#logic-mode');
  if (m) m.value = state.mode;
  const b = $('#logic-buttons');
  if (b) b.innerHTML = state.buttons.length ? state.buttons.map((x) => `<button class="btn" data-btn="${esc(x.node)}" title="${esc(x.flowName)}">${esc(x.label)}</button>`).join('') : '';
  const sum = $('#logic-summary');
  if (sum) {
    const nodes = state.flows.reduce((s, f) => s + f.nodes.length, 0);
    const on = state.flows.filter((f) => f.on).length;
    sum.innerHTML = state.flows.length
      ? `${state.flows.length} flow tab${state.flows.length === 1 ? '' : 's'} (${on} on), ${nodes} nodes.${state.queued ? ` ${state.queued} waiting for logic to be back on.` : ''}${state.draft ? ' <b>You have changes that aren’t deployed.</b>' : ''}`
      : 'No flows yet. Logic makes things happen by themselves: a door that screams once its seal is broken, lights that change when a scene does. Open the editor and start from a template.';
  }
}

// ---------- Go / Skip questions ----------
function renderAsks() {
  let box = $('#logic-asks');
  if (!store.isGM || !state.asks.length) { box?.remove(); return; }
  if (!box) { box = document.createElement('div'); box.id = 'logic-asks'; document.body.append(box); }
  box.innerHTML = state.asks.map((a) => `<div class="la-card" data-ask="${esc(a.id)}"><div class="la-q">${esc(a.question)}</div><div class="muted small">${esc(a.flowName)}${a.who ? ` · ${esc(a.who)}` : ''}</div>
    <div class="row"><button class="btn primary small" data-go="1">Go</button><button class="btn small" data-go="0">Skip</button></div></div>`).join('');
  box.onclick = (e) => {
    const b = e.target.closest('[data-go]');
    if (!b) return;
    call(socket, 'logic:answer', { id: b.closest('[data-ask]').dataset.ask, go: b.dataset.go === '1' }).catch((err) => toast(err.message, true));
  };
}

// ---------- the editor window ----------
async function openEditor() {
  if (!store.isGM) return;
  const w = openWindow('logic', { title: 'Logic editor', width: Math.min(1280, innerWidth - 30), height: Math.min(820, innerHeight - 30), onClose: () => saveDraft.flush() });
  if (w.existed) return;
  w.el.classList.add('logic-window');
  w.body.innerHTML = `
    <div class="lg">
      <div class="lg-top"></div>
      <div class="lg-main">
        <div class="lg-palette"></div>
        <div class="lg-canvas" tabindex="0"><div class="lg-world"><svg class="lg-wires"></svg><div class="lg-nodes"></div></div>
          <div class="lg-hint muted small" hidden>Drag nodes in from the left. Drag from a dot on a node’s right to another node to wire them. Delete removes what’s selected; Ctrl+C / Ctrl+V copy and paste.</div></div>
        <div class="lg-inspector"></div>
      </div>
      <div class="lg-bottom"></div>
    </div>`;
  try {
    const r = await call(socket, 'logic:get', {});
    state = { ...state, ...r.state }; refs = r.refs; status = r.status || {}; log = r.log || [];
  } catch (e) { toast(e.message, true); }
  draft = clone(state.draft || state.flows);
  tab = draft[0]?.id || null;
  wireCanvas(w);
  render();
}
const refresh = async () => { try { refs = (await call(socket, 'logic:get', {})).refs; } catch { /* keep the old names */ } };

const saveDraft = debounce(() => {
  if (!getWindow('logic')) return;
  call(socket, 'logic:draft', { flows: dirty() ? draft : null }).catch((e) => toast(e.message, true));
}, 800);
function edited() { syncSubs(); saveDraft(); renderTop(); }
/** Copies of a subflow follow it: as many ways out as its outputs, one box per setting. */
function syncSubs() {
  const subs = new Map(draft.filter((f) => f.sub).map((f) => [f.id, f]));
  for (const f of draft) for (const n of f.nodes) {
    if (n.type !== 'sub' || !subs.has(n.cfg.sub)) continue;
    const sf = subs.get(n.cfg.sub);
    n.cfg.outs = subOuts(sf);
    n.cfg.values = Object.fromEntries((sf.params || []).map((p) => [p, n.cfg.values?.[p] ?? '']));
    n.wires = Array.from({ length: n.cfg.outs }, (_, i) => n.wires[i] || []);
  }
}

function render() { renderTop(); renderPalette(); renderNodes(); renderInspector(); renderBottom(); }
const body = () => getWindow('logic')?.body;

function renderTop() {
  const el = $('.lg-top', body());
  if (!el) return;
  const fl = flowOf();
  el.innerHTML = `
    <div class="lg-tabs">${draft.map((f) => `<button class="lg-tab${f.id === fl?.id ? ' on' : ''}${f.on || f.sub ? '' : ' off'}${f.sub ? ' sub' : ''}" data-tab="${esc(f.id)}" title="${f.sub ? 'A subflow: use it from the palette’s Your subflows' : f.on ? '' : 'Switched off'}">${f.sub ? '⧉ ' : ''}${esc(f.name)}</button>`).join('')}
      <button class="lg-tab lg-addtab" data-act="tab-add" title="New flow tab">＋</button><button class="lg-tab lg-addtab" data-act="sub-add" title="New subflow: a group of nodes you can use as one node, with its own settings">＋ Subflow</button></div>
    <div class="lg-tools">
      ${fl?.sub ? `<label class="small" title="Settings each copy fills in; inside the subflow they're {var:name}">Settings <input data-act="sub-params" value="${esc((fl.params || []).join(', '))}" placeholder="e.g. depth, colour" style="width:160px"></label>
      <button class="btn small ghost" data-act="tab-rename">Rename</button><button class="btn small ghost danger" data-act="tab-del">Delete subflow</button>` : ''}
      ${fl && !fl.sub ? `<label class="small"><input type="checkbox" data-act="tab-on" ${fl.on ? 'checked' : ''}> On</label>
      <label class="small" title="Every time this tab is set off, you’re asked Go or Skip first"><input type="checkbox" data-act="tab-ask" ${fl.ask ? 'checked' : ''}> Ask me first</label>
      <button class="btn small ghost" data-act="tab-rename">Rename</button><button class="btn small ghost danger" data-act="tab-del">Delete tab</button>` : ''}
      <span class="grow"></span>
      <select data-act="template" title="Start from a ready-made flow"><option value="">Templates…</option>${TEMPLATES.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select>
      <button class="btn small ghost" data-act="export" title="Copy this tab (or the selected nodes) as JSON">Export</button>
      <button class="btn small ghost" data-act="import" title="Paste flows or nodes as JSON">Import</button>
      <select data-act="mode" title="Logic on, paused (triggers wait) or off"><option value="on">Logic on</option><option value="paused">Paused</option><option value="off">Off</option></select>
      <button class="btn small ghost danger" data-act="stop" title="Drop every waiting run, stop audio and clear the lights">Stop everything</button>
      <button class="btn small ${dirty() ? 'primary' : ''}" data-act="deploy" title="Make your changes live">${dirty() ? 'Deploy' : 'Deployed'}</button>
    </div>`;
  $('[data-act=mode]', el).value = state.mode;
  el.onclick = onTopClick;
  el.onchange = onTopChange;
}

function onTopClick(e) {
  const t = e.target.closest('[data-tab]');
  if (t) { tab = t.dataset.tab; sel.clear(); selWire = null; render(); return; }
  const act = e.target.closest('[data-act]')?.dataset.act;
  const fl = flowOf();
  if (act === 'tab-add') addTab({ name: `Flow ${draft.length + 1}`, nodes: [] });
  if (act === 'sub-add') addTab({ name: `Subflow ${draft.filter((f) => f.sub).length + 1}`, sub: true, params: [], nodes: [
    { id: uid(), type: 's.in', x: 40, y: 80, cfg: {}, wires: [[]] }, { id: uid(), type: 's.out', x: 520, y: 80, cfg: { port: 1 }, wires: [] }] });
  if (act === 'tab-rename' && fl) askText('Name this tab', fl.name, (v) => { fl.name = v.slice(0, 40) || fl.name; edited(); renderTop(); });
  if (act === 'tab-del' && fl) confirmInline(`Delete “${fl.name}” and its ${fl.nodes.length} nodes? (Not live until you deploy.)`, () => { draft = draft.filter((x) => x !== fl); tab = draft[0]?.id || null; sel.clear(); edited(); render(); });
  if (act === 'deploy') deploy();
  if (act === 'stop') stopAll();
  if (act === 'export') exportJson();
  if (act === 'import') importJson();
}
function onTopChange(e) {
  const act = e.target.dataset.act;
  const fl = flowOf();
  if (act === 'tab-on' && fl) { fl.on = e.target.checked; edited(); renderTop(); }
  if (act === 'tab-ask' && fl) { fl.ask = e.target.checked; edited(); }
  if (act === 'sub-params' && fl) { fl.params = [...new Set(e.target.value.split(',').map((x) => x.trim()).filter(Boolean))].slice(0, LIMITS.params); edited(); renderNodes(); }
  if (act === 'mode') setMode(e.target.value);
  if (act === 'template') {
    const t = TEMPLATES.find((x) => x.id === e.target.value);
    e.target.value = '';
    if (t) { addTab(freshIds(clone(t.flow))); toast(`Added “${t.name}”. ${t.about} Set the pickers marked “needs”, then deploy.`); }
  }
}

function addTab(fl) {
  if (draft.length >= LIMITS.flows) return toast(`That’s ${LIMITS.flows} tabs already`, true);
  const f = { id: uid(), name: fl.name || 'Flow', on: fl.on !== false, ask: false, nodes: fl.nodes || [], ...(fl.sub && { sub: true, params: fl.params || [] }) };
  try { draft.push(cleanFlows([f])[0]); } catch (err) { return toast(err.message, true); }
  tab = draft.at(-1).id;
  sel.clear(); view = { x: 40, y: 40, z: 1 };
  edited(); render();
}
/** New ids for pasted or template nodes, so two copies never share one (wires follow). */
function freshIds(fl) {
  const map = new Map(fl.nodes.map((n) => [n.id, uid()]));
  for (const n of fl.nodes) { n.id = map.get(n.id); n.wires = (n.wires || []).map((w) => w.map((id) => map.get(id)).filter(Boolean)); }
  return fl;
}

async function deploy() {
  try {
    const clean = cleanFlows(draft);
    const r = await call(socket, 'logic:deploy', { flows: clean });
    state.flows = clone(clean); state.draft = null; draft = clone(clean);
    toast(`Deployed: ${r.nodes} node${r.nodes === 1 ? '' : 's'} running${r.dropped ? ` (${r.dropped} waiting run${r.dropped === 1 ? '' : 's'} on changed nodes dropped)` : ''}`);
    render();
  } catch (e) { toast(e.message, true); }
}

// ---------- palette ----------
function renderPalette() {
  const el = $('.lg-palette', body());
  if (!el) return;
  const inSub = !!flowOf()?.sub;
  const fits = (type, d) => (inSub ? d.kind !== 'trigger' && type !== 'l.in' : !d.subOnly);
  const mine = draft.filter((f) => f.sub && f.id !== flowOf()?.id);
  el.innerHTML = `<input type="search" class="lg-find" placeholder="Find a node…">` + Object.entries(KINDS).map(([k, label]) => `<h3>${esc(label)}</h3>`
    + Object.entries(NODES).filter(([type, d]) => d.kind === k && fits(type, d)).map(([type, d]) => `<div class="lg-pal k-${k}" draggable="true" data-type="${type}" title="${esc(d.about)}">${esc(d.label)}</div>`).join('')).join('')
    + (mine.length ? `<h3>Your subflows</h3>${mine.map((f) => `<div class="lg-pal k-wiring" draggable="true" data-type="sub" data-sub="${esc(f.id)}" title="A copy of your subflow “${esc(f.name)}”">⧉ ${esc(f.name)}</div>`).join('')}` : '');
  $('.lg-find', el).oninput = (e) => {
    const q = e.target.value.toLowerCase();
    for (const p of $$('.lg-pal', el)) p.hidden = !!q && !(`${NODES[p.dataset.type].label} ${NODES[p.dataset.type].about}`.toLowerCase().includes(q));
  };
  for (const p of $$('.lg-pal', el)) {
    p.ondragstart = (e) => e.dataTransfer.setData('text/lantern-node', p.dataset.sub ? `sub:${p.dataset.sub}` : p.dataset.type);
    p.onclick = () => { const c = $('.lg-canvas', body()); addNode(p.dataset.type, (c.clientWidth / 2 - view.x) / view.z - W / 2 + Math.random() * 40, (c.clientHeight / 2 - view.y) / view.z - 30 + Math.random() * 40, p.dataset.sub); };
  }
}
function addNode(type, x, y, sub) {
  let fl = flowOf();
  if (!fl) { addTab({ name: 'Flow 1', nodes: [] }); fl = flowOf(); }
  if (fl.nodes.length >= LIMITS.nodes) return toast(`A tab holds ${LIMITS.nodes} nodes`, true);
  if (sub && sub === fl.id) return toast('A subflow can’t hold a copy of itself', true);
  const n = cleanNode({ type, x, y, id: uid(), ...(sub && { cfg: { sub } }) });
  fl.nodes.push(n);
  syncSubs();
  sel = new Set([n.id]); selWire = null;
  edited(); renderNodes(); renderInspector();
}

// ---------- canvas ----------
const names = () => ({
  door: Object.fromEntries(refs.doors.map((d) => [d.id, `${d.name} (${d.scene})`])), scene: Object.fromEntries(refs.scenes.map((x) => [x.id, x.name])),
  handout: Object.fromEntries(refs.handouts.map((x) => [x.id, x.name])), cue: Object.fromEntries(refs.cues.map((x) => [x.id, x.name])), request: Object.fromEntries((refs.requests || []).map((x) => [x.id, x.name])), track: Object.fromEntries(refs.tracks.map((x) => [x.id, x.name])),
  zone: Object.fromEntries((refs.zones || []).map((x) => [x.id, x.name])), npc: Object.fromEntries((refs.npcs || []).map((x) => [x.id, x.name])),
  clock: Object.fromEntries((refs.clocks || []).map((x) => [x.id, x.name])), table: Object.fromEntries((refs.tables || []).map((x) => [x.id, x.name])),
  sub: Object.fromEntries(draft.filter((f) => f.sub).map((f) => [f.id, f.name])),
});
function statusLine(n) {
  const miss = missingOf(n);
  if (miss.length) return `<span class="lg-dot bad"></span>needs: ${esc(miss.join(', '))}`;
  const s = status[n.id];
  if (!s) return '';
  if (s.waiting) return `<span class="lg-dot wait"></span>waiting (${s.waiting})`;
  if (s.bad) return `<span class="lg-dot bad"></span>${esc(s.note)}`;
  if (s.note) return `<span class="lg-dot ok"></span>${esc(s.note)}`;
  return s.n ? `<span class="lg-dot ok"></span>ran ${s.n} time${s.n === 1 ? '' : 's'}` : '';
}
function renderNodes() {
  const b = body();
  if (!b) return;
  const fl = flowOf();
  const world = $('.lg-world', b);
  world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
  $('.lg-hint', b).hidden = (fl?.nodes.length || 0) > 2;
  const nm = names();
  const deployed = new Map((state.flows.find((f) => f.id === fl?.id)?.nodes || []).map((n) => [n.id, JSON.stringify(n)]));
  $('.lg-nodes', b).innerHTML = (fl?.nodes || []).map((n) => {
    const d = NODES[n.type];
    const outs = outsOf(n);
    const labels = outLabels(n);
    const changed = deployed.get(n.id) !== JSON.stringify(n);
    return `<div class="lg-node k-${d.kind}${sel.has(n.id) ? ' sel' : ''}${changed ? ' changed' : ''}" data-node="${esc(n.id)}" style="left:${n.x}px;top:${n.y}px;width:${W}px;height:${heightOf(n)}px">
      <div class="lg-head">${esc(n.name || d.label)}</div>
      <div class="lg-sum">${esc(summaryOf(n, nm)) || '&nbsp;'}</div>
      ${hasInput(n.type) ? '<span class="lg-in" data-in="1"></span>' : ''}
      ${Array.from({ length: hasInput(n.type) ? outs : 1 }, (_, i) => `<span class="lg-out" data-out="${i}" style="top:${portY(i) - 6}px">${labels[i] && outs > 1 ? `<i>${esc(labels[i])}</i>` : ''}</span>`).join('')}
      <div class="lg-status">${statusLine(n)}</div>
    </div>`;
  }).join('');
  renderWires();
}
function renderWires(temp) {
  const b = body();
  const fl = flowOf();
  if (!b) return;
  const by = new Map((fl?.nodes || []).map((n) => [n.id, n]));
  const path = (x1, y1, x2, y2) => { const dx = Math.max(40, Math.abs(x2 - x1) / 2); return `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`; };
  let out = '';
  for (const n of fl?.nodes || []) {
    n.wires.forEach((targets, port) => targets.forEach((to) => {
      const t = by.get(to);
      if (!t) return;
      const on = selWire && selWire.from === n.id && selWire.port === port && selWire.to === to;
      out += `<path class="lg-wire${on ? ' sel' : ''}" data-from="${esc(n.id)}" data-port="${port}" data-to="${esc(to)}" d="${path(n.x + W, n.y + portY(port), t.x, t.y + portY(0))}"/>`;
    }));
  }
  if (temp) out += `<path class="lg-wire temp" d="${path(temp.x1, temp.y1, temp.x2, temp.y2)}"/>`;
  $('.lg-wires', b).innerHTML = out;
}

function wireCanvas(w) {
  const canvas = $('.lg-canvas', w.body);
  const toWorld = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z }; };
  canvas.addEventListener('dragover', (e) => e.preventDefault());
  canvas.addEventListener('drop', (e) => {
    const raw = e.dataTransfer.getData('text/lantern-node');
    const [type, sub] = raw.startsWith('sub:') ? ['sub', raw.slice(4)] : [raw, ''];
    if (!NODES[type]) return;
    e.preventDefault();
    const p = toWorld(e);
    addNode(type, p.x - W / 2, p.y - 20, sub);
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const z = Math.min(2, Math.max(0.3, view.z * (e.deltaY < 0 ? 1.1 : 0.9)));
    view = { x: mx - ((mx - view.x) * z) / view.z, y: my - ((my - view.y) * z) / view.z, z };
    renderNodes();
  }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus();
    const fl = flowOf();
    const outEl = e.target.closest('.lg-out');
    const nodeEl = e.target.closest('.lg-node');
    const wire = e.target.closest('.lg-wire');
    if (outEl && nodeEl) { // drag a new wire
      e.preventDefault();
      const n = fl.nodes.find((x) => x.id === nodeEl.dataset.node);
      const port = +outEl.dataset.out;
      const x1 = n.x + W, y1 = n.y + portY(port);
      const move = (ev) => { const p = toWorld(ev); renderWires({ x1, y1, x2: p.x, y2: p.y }); };
      const up = (ev) => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        const target = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.lg-node');
        const t = target && fl.nodes.find((x) => x.id === target.dataset.node);
        if (t && t.id !== n.id && hasInput(t.type) && !n.wires[port].includes(t.id)) { n.wires[port].push(t.id); edited(); }
        renderWires();
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
      return;
    }
    if (wire) { selWire = { from: wire.dataset.from, port: +wire.dataset.port, to: wire.dataset.to }; sel.clear(); renderNodes(); renderInspector(); return; }
    if (nodeEl) { // select and drag nodes
      const id = nodeEl.dataset.node;
      if (e.shiftKey) { if (sel.has(id)) sel.delete(id); else sel.add(id); } else if (!sel.has(id)) sel = new Set([id]);
      selWire = null;
      const start = toWorld(e);
      const moving = fl.nodes.filter((x) => sel.has(x.id)).map((x) => ({ n: x, x: x.x, y: x.y }));
      let moved = false;
      const move = (ev) => {
        const p = toWorld(ev);
        const dx = p.x - start.x, dy = p.y - start.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
        for (const m of moving) { m.n.x = Math.round((m.x + dx) / 10) * 10; m.n.y = Math.round((m.y + dy) / 10) * 10; }
        for (const m of moving) { const el = $(`.lg-node[data-node="${CSS.escape(m.n.id)}"]`, canvas); if (el) { el.style.left = `${m.n.x}px`; el.style.top = `${m.n.y}px`; } }
        renderWires();
      };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (moved) edited(); renderNodes(); renderInspector(); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
      renderNodes(); renderInspector();
      return;
    }
    // the background: pan (and clear the selection on a click)
    const sx = e.clientX - view.x, sy = e.clientY - view.y;
    let moved = false;
    const move = (ev) => { moved = true; view.x = ev.clientX - sx; view.y = ev.clientY - sy; $('.lg-world', canvas).style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`; };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (!moved) { sel.clear(); selWire = null; renderNodes(); renderInspector(); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  });
  canvas.addEventListener('keydown', (e) => {
    const fl = flowOf();
    if (!fl || e.target !== canvas) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (selWire) { const n = fl.nodes.find((x) => x.id === selWire.from); if (n) n.wires[selWire.port] = n.wires[selWire.port].filter((id) => id !== selWire.to); selWire = null; }
      else if (sel.size) removeNodes([...sel]);
      edited(); renderNodes(); renderInspector();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); sel = new Set(fl.nodes.map((n) => n.id)); renderNodes(); renderInspector(); }
  });
  canvas.addEventListener('copy', (e) => {
    const fl = flowOf();
    if (!fl || !sel.size) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', JSON.stringify(selectedJson(fl), null, 1));
    toast(`Copied ${sel.size} node${sel.size === 1 ? '' : 's'}`);
  });
  canvas.addEventListener('paste', (e) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    e.preventDefault();
    pasteJson(text);
  });
}
function removeNodes(ids) {
  const fl = flowOf();
  const gone = new Set(ids);
  fl.nodes = fl.nodes.filter((n) => !gone.has(n.id));
  for (const n of fl.nodes) n.wires = n.wires.map((w) => w.filter((id) => !gone.has(id)));
  sel.clear();
}
const selectedJson = (fl) => {
  const nodes = clone(fl.nodes.filter((n) => sel.has(n.id)));
  for (const n of nodes) n.wires = n.wires.map((w) => w.filter((id) => sel.has(id)));
  return { lantern: 'logic', nodes };
};

/** Paste nodes, a tab or whole flows (as Export makes them). */
function pasteJson(text) {
  let data;
  try { data = JSON.parse(text); } catch { return toast('That isn’t logic JSON: copy it from Export', true); }
  const flows = Array.isArray(data?.flows) ? data.flows : data?.nodes && data?.name !== undefined && !data.lantern ? [data] : null;
  try {
    if (flows) {
      const clean = cleanFlows(flows.map((f) => freshIds(clone(f))));
      for (const f of clean) { f.on = false; addTab(f); }
      const powers = powersOf(clean);
      toast(`Added ${clean.length} tab${clean.length === 1 ? '' : 's'}, switched off. ${powers.length ? `When on, it ${powers.join(', ')}.` : ''} Tick On, then deploy.`);
      return;
    }
    const nodes = Array.isArray(data) ? data : data?.nodes;
    if (!Array.isArray(nodes) || !nodes.length) throw new Error('Nothing to paste');
    let fl = flowOf();
    if (!fl) { addTab({ name: 'Flow 1', nodes: [] }); fl = flowOf(); }
    if (fl.nodes.length + nodes.length > LIMITS.nodes) throw new Error(`A tab holds ${LIMITS.nodes} nodes`);
    const fresh = freshIds({ nodes: clone(nodes) }).nodes.map((n) => cleanNode({ ...n, x: (n.x || 0) + 40, y: (n.y || 0) + 40 }));
    fl.nodes.push(...fresh);
    sel = new Set(fresh.map((n) => n.id));
    edited(); renderNodes(); renderInspector();
    toast(`Pasted ${fresh.length} node${fresh.length === 1 ? '' : 's'}`);
  } catch (err) { toast(err.message, true); }
}

function exportJson() {
  const fl = flowOf();
  if (!fl) return toast('Nothing to export yet', true);
  const data = sel.size ? selectedJson(fl) : { lantern: 'logic', flows: [clone(fl)] };
  const text = JSON.stringify(data, null, 1);
  showJson('Export', `${sel.size ? 'The selected nodes' : `The “${fl.name}” tab`} as JSON. Copy it into another game’s logic editor with Import, or keep it as a file.`, text, null, `${(fl.name || 'flow').replace(/[^\w-]+/g, '-')}.lantern-logic.json`);
}
function importJson() {
  showJson('Import', 'Paste logic JSON (from Export) here, or choose a file. Imported tabs arrive switched off.', '', (text) => pasteJson(text));
}
function showJson(title, about, text, onOk, filename) {
  const b = body();
  const box = document.createElement('div');
  box.className = 'lg-dialog';
  box.innerHTML = `<div class="lg-dialog-in"><h3>${esc(title)}</h3><p class="muted small">${esc(about)}</p><textarea rows="12" spellcheck="false">${esc(text)}</textarea>
    <div class="row">${onOk ? '<label class="btn file small">Choose a file…<input type="file" accept=".json,application/json" hidden></label><span class="grow"></span><button class="btn primary" data-ok>Import</button>' : '<button class="btn" data-copy>Copy</button><button class="btn" data-save>Save as a file</button><span class="grow"></span>'}<button class="btn ghost" data-close>Close</button></div></div>`;
  b.append(box);
  const ta = $('textarea', box);
  ta.focus(); ta.select();
  box.onclick = async (e) => {
    if (e.target.closest('[data-close]') || e.target === box) box.remove();
    if (e.target.closest('[data-ok]')) { onOk(ta.value); box.remove(); }
    if (e.target.closest('[data-copy]')) { try { await navigator.clipboard.writeText(ta.value); toast('Copied'); } catch { ta.select(); document.execCommand('copy'); toast('Copied'); } }
    if (e.target.closest('[data-save]')) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([ta.value], { type: 'application/json' }));
      a.download = filename; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  };
  const file = $('input[type=file]', box);
  if (file) file.onchange = async () => { const f = file.files[0]; if (f && f.size < 2e6) ta.value = await f.text(); };
}
function askText(question, value, done) {
  const b = body();
  const box = document.createElement('div');
  box.className = 'lg-dialog';
  box.innerHTML = `<form class="lg-dialog-in"><h3>${esc(question)}</h3><input value="${esc(value)}" maxlength="60"><div class="row"><span class="grow"></span><button class="btn primary">OK</button><button type="button" class="btn ghost" data-close>Cancel</button></div></form>`;
  b.append(box);
  const input = $('input', box);
  input.focus(); input.select();
  $('form', box).onsubmit = (e) => { e.preventDefault(); done(input.value.trim()); box.remove(); };
  $('[data-close]', box).onclick = () => box.remove();
}
function confirmInline(question, done) {
  const b = body();
  const box = document.createElement('div');
  box.className = 'lg-dialog';
  box.innerHTML = `<div class="lg-dialog-in"><p>${esc(question)}</p><div class="row"><span class="grow"></span><button class="btn danger" data-ok>Delete</button><button class="btn ghost" data-close>Cancel</button></div></div>`;
  b.append(box);
  box.onclick = (e) => { if (e.target.closest('[data-ok]')) { done(); box.remove(); } else if (e.target.closest('[data-close]')) box.remove(); };
}

// ---------- inspector ----------
const opt = (v, label, cur) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(label)}</option>`;
function picker(kind, cur, n) {
  let list = [];
  if (kind === 'door') list = refs.doors.map((d) => [d.id, `${d.name} · ${d.scene}`]);
  if (kind === 'scene') list = refs.scenes.map((x) => [x.id, x.name]);
  if (kind === 'handout') list = refs.handouts.map((x) => [x.id, x.group ? `${x.group} / ${x.name}` : x.name]);
  if (kind === 'cue') list = refs.cues.map((x) => [x.id, x.name]);
  if (kind === 'zone') list = (refs.zones || []).map((x) => [x.id, `${x.name} · ${x.scene}`]);
  if (kind === 'npc') list = (refs.npcs || []).map((x) => [x.id, x.group ? `${x.group} / ${x.name}` : x.name]);
  if (kind === 'clock') list = (refs.clocks || []).map((x) => [x.id, x.name]);
  if (kind === 'table') list = (refs.tables || []).map((x) => [x.id, `${x.group === 'Built in' ? '📚 ' : ''}${x.name}`]);
  if (kind === 'sub') list = draft.filter((f) => f.sub && f.id !== tab).map((f) => [f.id, f.name]);
  if (kind === 'request') list = (refs.requests || []).map((x) => [x.id, x.name]);
  if (kind === 'track') {
    const want = CUE_ACTIONS[n.cfg.act]?.track;
    list = refs.tracks.filter((t) => !want || t.kind === want).map((t) => [t.id, t.name]);
  }
  const known = list.some(([id]) => id === cur);
  const empty = { door: 'Pick a door…', scene: n.type === 't.scene' ? 'Any scene' : 'Pick a scene…', handout: 'Pick a handout…', cue: 'Pick a cue…', track: 'Pick a track…', zone: 'Pick an area…', npc: 'Pick an NPC…', clock: 'Pick a clock…', table: 'Pick a table…', sub: 'Pick a subflow…', request: 'Pick a request…' }[kind];
  const hint = !list.length ? { door: 'No doors yet: draw some with the map’s Walls tool.', handout: 'No handouts yet: add them in Library ▸ Handouts.', cue: 'No cues yet: Audio ▸ Shortcuts & lights.', track: 'No tracks of that kind in the Audio tab yet.', scene: '',
    zone: 'No areas yet: draw some with the map’s Areas tool, then press Refresh lists.', npc: 'No NPCs yet: add them in Library ▸ NPCs.', clock: 'No clocks yet: add one from the Scene tab.', table: '', sub: 'No subflows yet: press ＋ Subflow at the top.', request: 'No requests yet: Scene ▸ Connect… ▸ Sending.' }[kind] : '';
  return `<select data-f>${opt('', empty, cur)}${cur && !known ? opt(cur, '(gone)', cur) : ''}${list.map(([id, l]) => opt(id, l, cur)).join('')}</select>${hint ? `<div class="muted small">${esc(hint)}</div>` : ''}`;
}
function fieldHtml(fd, n) {
  const v = n.cfg[fd.key];
  const hint = fd.hint ? `<div class="muted small">${esc(fd.hint)}</div>` : '';
  let input = '';
  switch (fd.type) {
    case 'text': input = `<input data-f value="${esc(v)}" maxlength="${fd.max || 200}">`; break;
    case 'area': input = `<textarea data-f rows="3" maxlength="${fd.max || 1000}">${esc(v)}</textarea>`; break;
    case 'num': input = `<input data-f type="number" value="${esc(v)}" min="${fd.min ?? ''}" max="${fd.max ?? ''}" step="${fd.step || 1}">`; break;
    case 'select': input = `<select data-f>${Object.entries(fd.options).map(([k, l]) => opt(k, l, v)).join('')}</select>`; break;
    case 'check': return `<label class="lg-field check"><input data-f type="checkbox" ${v ? 'checked' : ''}> ${esc(fd.label)}</label>`;
    case 'who': input = `<select data-f="by">${Object.entries(WHO).map(([k, l]) => opt(k, l, v.by)).join('')}</select>${v.by === 'name' ? `<input data-f="name" value="${esc(v.name || '')}" placeholder="Their name" list="lg-players">` : ''}`; break;
    case 'var': case 'event': {
      const known = fd.type === 'var' ? [...new Set([...Object.keys(state.vars.campaign || {}), ...Object.values(state.vars.chars || {}).flatMap(Object.keys), ...allNames('var')])] : [...new Set([...Object.keys(state.events || {}), ...allNames('event')])];
      input = `<input data-f value="${esc(v)}" maxlength="40" list="lg-${fd.type}s" placeholder="${fd.type === 'var' ? 'e.g. seal broken' : 'e.g. met the stranger'}"><datalist id="lg-${fd.type}s">${known.map((k) => `<option value="${esc(k)}">`).join('')}</datalist>`;
      break;
    }
    case 'rules': {
      const ops = RULE_OPS[fd.ops];
      input = `<div class="lg-rules">${v.map((r, i) => `<div class="lg-rule" data-rule="${i}"><select data-r="op">${Object.entries(ops).map(([k, l]) => opt(k, l, r.op)).join('')}</select>
        ${'a' in r ? `<input data-r="a" type="number" value="${esc(r.a)}">` : ''}${'b' in r ? `<input data-r="b" type="number" value="${esc(r.b)}">` : ''}
        ${'value' in r ? `<input data-r="value" value="${esc(r.value)}">` : ''}${'name' in r ? `<input data-r="name" value="${esc(r.name)}" placeholder="Their name" list="lg-players">` : ''}
        <button class="iconbtn" data-r-del title="Remove this rule">✕</button></div>`).join('')}
        ${v.length < 8 ? '<button class="btn small ghost" data-r-add>+ Rule</button>' : ''}</div>`;
      break;
    }
    case 'weights': input = `<input data-f value="${esc(v.join(', '))}" placeholder="1, 1, 2"><div class="muted small">One number per way out, e.g. 2, 1, 1</div>`; break;
    case 'look': input = `<div class="lg-look"><input data-l="color" type="color" value="${esc(v.color)}"><label class="small">Brightness <input data-l="bri" type="range" min="0" max="100" value="${v.bri}"></label>
        <select data-l="fx">${Object.entries(FX).map(([k, l]) => opt(k, l, v.fx)).join('')}</select><label class="small">Fade <input data-l="fade" type="number" min="0" max="10" step="0.5" value="${v.fade}"> s</label>
        <label class="small"><input data-l="screen" type="checkbox" ${v.screen ? 'checked' : ''}> Glow on screens too</label>
        <select data-l="preset">${opt('', 'Ready-made looks…', '')}${LOOKS.map((l, i) => opt(i, l.name, '')).join('')}</select></div>`; break;
    case 'door': case 'scene': case 'handout': case 'cue': case 'track': case 'zone': case 'npc': case 'clock': case 'table': case 'sub': case 'request': input = picker(fd.type, v, n); break;
    case 'params': {
      const keys = Object.keys(v || {});
      if (!keys.length) return '';
      input = keys.map((k) => `<label class="small">${esc(k)} <input data-p="${esc(k)}" value="${esc(v[k])}" maxlength="200"></label>`).join('') + '<div class="muted small">Inside the subflow these are {var:name}. {who}, {total} and {var:…} work here too.</div>';
      break;
    }
    default: input = '';
  }
  if (fd.hidden) return '';
  return `<div class="lg-field" data-key="${fd.key}" data-type="${fd.type}"><label>${esc(fd.label)}</label>${input}${hint}</div>`;
}
const allNames = (type) => draft.flatMap((f) => f.nodes.flatMap((n) => NODES[n.type].fields.filter((fd) => fd.type === type).map((fd) => n.cfg[fd.key]))).filter(Boolean);

function renderInspector() {
  const el = $('.lg-inspector', body());
  if (!el) return;
  const fl = flowOf();
  const nodes = (fl?.nodes || []).filter((n) => sel.has(n.id));
  if (selWire) { el.innerHTML = '<h3>Wire</h3><p class="muted small">Press Delete to remove it.</p><button class="btn small danger" data-wire-del>Remove wire</button>'; $('[data-wire-del]', el).onclick = () => { const n = fl.nodes.find((x) => x.id === selWire.from); if (n) n.wires[selWire.port] = n.wires[selWire.port].filter((id) => id !== selWire.to); selWire = null; edited(); renderNodes(); renderInspector(); }; return; }
  if (nodes.length !== 1) {
    el.innerHTML = nodes.length ? `<h3>${nodes.length} nodes</h3><p class="muted small">Drag to move them together, Ctrl+C to copy, Delete to remove.</p><button class="btn small danger" data-del>Delete them</button>`
      : `<h3>How it works</h3><p class="muted small">Like Node-RED: a <b>trigger</b> starts a message when something happens at the table. The message travels along the wires: <b>conditions</b> send it one way or another, <b>actions</b> do things and pass it on, <b>flow</b> nodes wait, ask you or pick at random.</p>
         <p class="muted small">Changes are a draft until you press <b>Deploy</b>. Players never see any of this, only what it does.</p>
         <p class="muted small">In chat texts, <code>{who}</code>, <code>{total}</code>, <code>{text}</code>, <code>{zone}</code>, <code>{token}</code> and <code>{var:name}</code> are filled in.</p>
         <p class="muted small"><b>Links, subflows and errors:</b> Link out sends a message to every Link in with the same name. ＋ Subflow makes a group of nodes you can drop in like one node. Catch starts when something on its tab goes wrong.</p>`;
    const del = $('[data-del]', el);
    if (del) del.onclick = () => { removeNodes(nodes.map((n) => n.id)); edited(); renderNodes(); renderInspector(); };
    return;
  }
  const n = nodes[0];
  const d = NODES[n.type];
  el.innerHTML = `<h3>${esc(d.label)}</h3><p class="muted small">${esc(d.about)}</p>
    <div class="lg-field"><label>Name (shown on the node)</label><input data-name value="${esc(n.name)}" maxlength="60" placeholder="${esc(d.label)}"></div>
    ${d.fields.map((fd) => fieldHtml(fd, n)).join('')}
    <datalist id="lg-players">${refs.players.map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
    ${d.kind === 'trigger' ? `<div class="lg-run"><h3>Run it now</h3><p class="muted small">Sets off the deployed version by hand, as if this person did it.</p>
      <div class="row"><select data-run-who>${opt('', 'As me (GM)', '')}${refs.players.map((p) => opt(p, p, '')).join('')}</select><button class="btn small" data-run>▶ Run</button></div></div>` : ''}
    <div class="row"><button class="btn small ghost" data-refresh title="Load the latest doors, scenes, handouts and tracks">Refresh lists</button><span class="grow"></span><button class="btn small danger" data-del>Delete node</button></div>`;
  const update = () => { Object.assign(n, cleanNode(n)); edited(); renderNodes(); };
  $('[data-name]', el).oninput = (e) => { n.name = e.target.value; update(); };
  for (const box of $$('.lg-field[data-key]', el)) {
    const key = box.dataset.key;
    const type = box.dataset.type;
    box.addEventListener('input', (e) => onField(e, n, key, type, update));
    box.addEventListener('change', (e) => onField(e, n, key, type, update, true));
    box.addEventListener('click', (e) => {
      if (e.target.closest('[data-r-add]')) { n.cfg[key].push({ op: Object.keys(RULE_OPS[NODES[n.type].fields.find((x) => x.key === key).ops])[0] }); update(); renderInspector(); }
      if (e.target.closest('[data-r-del]')) { n.cfg[key].splice(+e.target.closest('[data-rule]').dataset.rule, 1); update(); renderInspector(); }
    });
  }
  $('[data-del]', el).onclick = () => { removeNodes([n.id]); edited(); renderNodes(); renderInspector(); };
  $('[data-refresh]', el).onclick = async () => { await refresh(); renderNodes(); renderInspector(); };
  const run = $('[data-run]', el);
  if (run) run.onclick = () => call(socket, 'logic:run', { flow: fl.id, node: n.id, who: $('[data-run-who]', el).value }).then(() => toast('Run'), (e) => toast(e.message, true));
}
function onField(e, n, key, type, update, committed = false) {
  const t = e.target;
  const c = n.cfg;
  if (type === 'who') c[key] = { ...c[key], [t.dataset.f]: t.value };
  else if (type === 'params') { if (!t.dataset.p) return; c[key] = { ...c[key], [t.dataset.p]: t.value }; }
  else if (type === 'rules') {
    const row = t.closest('[data-rule]');
    if (!row) return;
    const r = c[key][+row.dataset.rule];
    r[t.dataset.r] = t.type === 'number' ? Number(t.value) : t.value;
    if (t.dataset.r === 'op') { delete r.a; delete r.b; delete r.value; delete r.name; }
  } else if (type === 'look') {
    if (t.dataset.l === 'preset') { const l = LOOKS[+t.value]; if (l) c[key] = { ...c[key], color: l.color, bri: l.bri, fx: l.fx }; }
    else c[key] = { ...c[key], [t.dataset.l]: t.type === 'checkbox' ? t.checked : t.type === 'number' || t.type === 'range' ? Number(t.value) : t.value };
  } else if (type === 'weights') { if (!committed) return; c[key] = t.value.split(/[,\s]+/).filter(Boolean).map(Number); }
  else if (type === 'check') c[key] = t.checked;
  else if (type === 'num') { if (t.value === '') return; c[key] = Number(t.value); }
  else c[key] = t.value;
  update();
  // things that change the shape of the inspector: redraw it once the choice is made
  if (type === 'sub') { syncSubs(); renderNodes(); }
  if (committed && ['who', 'rules', 'look', 'weights', 'select', 'check', 'num', 'sub'].includes(type)) renderInspector();
}

// ---------- debug and variables ----------
function renderBottom() {
  const el = $('.lg-bottom', body());
  if (!el) return;
  const time = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const vars = Object.entries(state.vars.campaign || {});
  const chars = Object.entries(state.vars.chars || {}).flatMap(([who, m]) => Object.entries(m).map(([k, v]) => [who, k, v]));
  el.innerHTML = `<div class="lg-btabs"><button class="${bottom === 'debug' ? 'on' : ''}" data-b="debug">Debug</button><button class="${bottom === 'vars' ? 'on' : ''}" data-b="vars">Variables and events</button><button class="${bottom === 'waits' ? 'on' : ''}" data-b="waits">Waiting${state.waiting?.length ? ` (${state.waiting.length})` : ''}</button>
    <span class="grow"></span>${bottom === 'debug' ? '<button class="btn small ghost" data-clear>Clear</button>' : bottom === 'vars' ? '<button class="btn small ghost" data-reset title="Forget every marked event and reopen every gate">Reset events and gates</button>' : ''}</div>
    <div class="lg-bbody">${bottom === 'waits'
      ? (state.waiting?.length ? `<table class="lg-vars"><tr><th>Flow</th><th>Node</th><th>Waiting for</th><th>Who</th><th></th></tr>${state.waiting.map((w) => `<tr><td>${esc(w.flowName)}</td><td>${esc(w.nodeName)}</td><td>${esc(w.what)}${w.need?.length ? `: ${esc(w.need.join(', '))}` : ''}${w.until ? ` <span class="muted">until ${time(w.until)}</span>` : ''}</td><td>${esc(w.who)}</td><td><button class="btn small ghost" data-wcancel="${esc(w.id)}">Cancel</button></td></tr>`).join('')}</table>` : '<p class="muted small">Nothing is waiting. Delays, Ask the GM, Ask for a roll and Wait for nodes show here while they wait.</p>')
      : bottom === 'debug'
      ? (log.length ? log.slice().reverse().map((x) => `<div class="lg-log${x.bad ? ' bad' : ''}" data-goto="${esc(x.flow)}|${esc(x.node)}"><span class="muted">${time(x.at)}</span> ${x.nodeName ? `<b>${esc(x.flowName)} › ${esc(x.nodeName)}</b> ` : ''}${esc(x.text)}${x.msg ? `<code>${esc(JSON.stringify(x.msg))}</code>` : ''}</div>`).join('') : '<p class="muted small">What your flows do shows here, with anything they couldn’t do. Add a Debug node to see the message at any point.</p>')
      : `<table class="lg-vars"><tr><th>Whose</th><th>Variable</th><th>Value</th><th></th></tr>
        ${vars.map(([k, v]) => `<tr><td class="muted">Campaign</td><td>${esc(k)}</td><td><input data-var="${esc(k)}" data-who="" value="${esc(String(v))}"></td><td><button class="iconbtn" data-vdel="${esc(k)}" data-who="">✕</button></td></tr>`).join('')}
        ${chars.map(([who, k, v]) => `<tr><td class="muted">${esc(who)}</td><td>${esc(k)}</td><td><input data-var="${esc(k)}" data-who="${esc(who)}" value="${esc(String(v))}"></td><td><button class="iconbtn" data-vdel="${esc(k)}" data-who="${esc(who)}">✕</button></td></tr>`).join('')}
        <tr><td class="muted">Campaign</td><td><input data-newvar placeholder="New variable"></td><td><input data-newval placeholder="Value"></td><td><button class="btn small" data-vadd>Add</button></td></tr></table>
        <p class="small"><b>Events:</b> ${Object.entries(state.events || {}).map(([k, e]) => `${esc(k)} (×${e.count})`).join(', ') || '<span class="muted">none marked yet</span>'}</p>`}</div>`;
  el.onclick = (e) => {
    const b = e.target.closest('[data-b]');
    if (b) { bottom = b.dataset.b; renderBottom(); return; }
    if (e.target.closest('[data-clear]')) { log = []; renderBottom(); }
    const wc = e.target.closest('[data-wcancel]');
    if (wc) call(socket, 'logic:cancel', { id: wc.dataset.wcancel }).catch((err) => toast(err.message, true));
    if (e.target.closest('[data-reset]')) call(socket, 'logic:reset', {}).then(() => toast('Events and gates reset'), (err) => toast(err.message, true));
    const g = e.target.closest('[data-goto]');
    if (g) { const [f, n] = g.dataset.goto.split('|'); if (n && draft.some((x) => x.id === f)) { tab = f; sel = new Set([n]); render(); } }
    const del = e.target.closest('[data-vdel]');
    if (del) setVar(del.dataset.vdel, del.dataset.who, null);
    if (e.target.closest('[data-vadd]')) setVar($('[data-newvar]', el).value, '', $('[data-newval]', el).value);
  };
  el.onchange = (e) => { const v = e.target.closest('[data-var]'); if (v) setVar(v.dataset.var, v.dataset.who, v.value); };
}
const setVar = (name, who, value) => call(socket, 'logic:var', { name, who, scope: who ? 'char' : 'campaign', value: value === 'yes' ? true : value === 'no' ? false : value }).catch((e) => toast(e.message, true));
