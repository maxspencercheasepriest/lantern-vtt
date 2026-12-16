// The logic editor's engine: runs the GM's flows (shared/logic.js has the format) when things happen at the table.
// Event-driven, like Node-RED: a trigger node makes a message, the message travels along the wires, each node
// looks at it, does its job and passes it on. Nothing here ever runs code from a flow: each node type is a fixed
// piece of code below (or in server.js, for the actions that change the game), and a flow only picks them.
//
// Saved with the campaign (room.logic): the deployed flows, a draft, variables, marked events, gates and runs that
// are waiting (delays, GM questions), so a restart carries on where it left off. Kept in memory only
// (room.logicRt): each node's status, the debug log, timers, triggers queued while paused.
//
//   const logic = createLogic({ act, toGMs, save, random, now, log })
//   logic.fire(room, 'roll', msg)      a trigger kind happened (roll, door, scene, command, session…)
//   logic.tick(room)                   once a second: delays, GM time-outs, timers

import {
  NODES, LIMITS, MODES, cleanLogic, cleanFlows, cleanMsg, whoMatches, switchOut, pickWeighted, fillText, applyVar, missingOf, cleanName,
} from './shared/logic.js';

const SESSION_GAP = 3 * 3600e3; // the first person after 3 quiet hours starts a new session
const LOG_SIZE = 200;
class Stop extends Error {}

export function createLogic({ act, toGMs = () => {}, save = () => {}, random = Math.random, now = Date.now, log = () => {} } = {}) {
  let depthNow = -1; // the depth of the run going on right now (runs are synchronous), -1 = none

  const L = (room) => (room.logic ||= cleanLogic({}));
  const rt = (room) => (room.logicRt ||= { status: {}, log: [], queue: [], timers: {}, rate: { sec: 0, n: 0 }, sendTimer: null, stateTimer: null });
  const flowById = (room, id) => L(room).flows.find((f) => f.id === id);
  const nodeIn = (flow, id) => flow?.nodes.find((n) => n.id === id);

  // ---------- telling the GM ----------
  function debug(room, flow, node, text, { bad = false, msg } = {}) {
    const r = rt(room);
    const e = { at: now(), flow: flow?.id || '', flowName: flow?.name || '', node: node?.id || '', nodeName: node ? node.name || NODES[node.type]?.label : '', text: String(text).slice(0, 300), bad, ...(msg ? { msg: cleanMsg(msg) } : {}) };
    r.log.push(e);
    if (r.log.length > LOG_SIZE) r.log.splice(0, r.log.length - LOG_SIZE);
    toGMs(room, 'logic:debug', e);
    if (bad) log(`logic (${room.id}): ${e.flowName} › ${e.nodeName}: ${e.text}`);
  }
  function status(room, node, patch) {
    const r = rt(room);
    const s = (r.status[node.id] ||= { n: 0, t: 0, note: '', bad: false });
    Object.assign(s, patch);
    if (!r.sendTimer) r.sendTimer = setTimeout(() => { r.sendTimer = null; toGMs(room, 'logic:status', statusFor(room)); }, 250);
  }
  function statusFor(room) {
    const r = rt(room);
    const waiting = {};
    for (const w of L(room).waits) waiting[w.node] = (waiting[w.node] || 0) + 1;
    const out = {};
    for (const [id, s] of Object.entries(r.status)) out[id] = { ...s };
    for (const [id, n] of Object.entries(waiting)) out[id] = { ...(out[id] || { n: 0, t: 0, note: '', bad: false }), waiting: n };
    return out;
  }
  /** Everything the GM's editor shows. */
  function stateFor(room) {
    const l = L(room);
    return {
      mode: l.mode, flows: l.flows, draft: l.draft, vars: l.vars, events: l.events, deployedAt: l.deployedAt,
      asks: asksFor(room), queued: rt(room).queue.length, session: l.session,
      buttons: l.flows.filter((f) => f.on).flatMap((f) => f.nodes.filter((n) => n.type === 't.button').map((n) => ({ flow: f.id, node: n.id, label: n.cfg.label || 'Go', flowName: f.name }))),
    };
  }
  const asksFor = (room) => L(room).waits.filter((w) => w.kind === 'gm').map((w) => ({ id: w.id, question: w.question, flowName: flowById(room, w.flow)?.name || '', who: w.msg?.who || '', until: w.until }));
  function sendState(room) {
    const r = rt(room);
    if (r.stateTimer) return;
    r.stateTimer = setTimeout(() => { r.stateTimer = null; toGMs(room, 'logic', stateFor(room)); }, 120);
  }
  const changed = (room) => { sendState(room); save(room); };

  // ---------- variables and events ----------
  function getVar(room, scope, name, msg) {
    const l = L(room);
    if (scope === 'run') return msg.vars?.[name];
    if (scope === 'char') return msg.who ? l.vars.chars[msg.who]?.[name] : undefined;
    return l.vars.campaign[name];
  }
  function setVar(room, scope, name, value, msg) {
    const l = L(room);
    let box;
    if (scope === 'run') box = (msg.vars ||= {});
    else if (scope === 'char') { if (!msg.who) return false; box = (l.vars.chars[msg.who] ||= {}); }
    else box = l.vars.campaign;
    if (value === undefined) { delete box[name]; return true; }
    if (!(name in box) && Object.keys(box).length >= LIMITS.vars) return false;
    box[name] = value;
    return true;
  }
  /** {var:name} in texts: the person's own variable first, then the campaign's, then the run's. */
  const lookup = (room, msg) => (name) => getVar(room, 'run', name, msg) ?? getVar(room, 'char', name, msg) ?? getVar(room, 'campaign', name, msg);

  // ---------- running ----------
  /** One node gets a message. Returns [[port, msg], …] to send on. */
  function exec(room, flow, node, msg, depth) {
    const def = NODES[node.type];
    const c = node.cfg;
    status(room, node, { n: (rt(room).status[node.id]?.n || 0) + 1, t: now() });
    const missing = missingOf(node);
    if (missing.length) {
      status(room, node, { note: `needs: ${missing.join(', ')}`, bad: true });
      // an unfinished action is skipped but the message carries on, so the rest of a template still works
      const goOn = def.kind === 'action';
      debug(room, flow, node, `Skipped: set ${missing.join(', ')} first${goOn ? ' (carried on to the next step)' : ''}`, { bad: true });
      return goOn ? [[0, msg]] : [];
    }
    switch (node.type) {
      case 'c.roll': { const i = switchOut(node, { roll: msg.roll }); return i < 0 ? [] : [[i, msg]]; }
      case 'c.var': { const i = switchOut(node, { value: getVar(room, c.scope, c.name, msg) }); return i < 0 ? [] : [[i, msg]]; }
      case 'c.who': { const i = switchOut(node, msg); return i < 0 ? [] : [[i, msg]]; }
      case 'c.chance': return [[random() * 100 < c.percent ? 0 : 1, msg]];
      case 'c.event': {
        const e = L(room).events[c.event];
        const yes = !!e && (c.when !== 'session' || e.last >= L(room).session.started);
        return [[yes ? 0 : 1, msg]];
      }
      case 'a.var': {
        const value = applyVar(getVar(room, c.scope, c.name, msg), c.op, fillText(c.value, msg, lookup(room, msg)));
        if (!setVar(room, c.scope, c.name, value, msg)) debug(room, flow, node, c.scope === 'char' ? 'Nobody set this off, so there’s no one to keep it for' : `That’s ${LIMITS.vars} variables already`, { bad: true });
        else if (c.scope !== 'run') changed(room);
        status(room, node, { note: `${c.name} = ${value === undefined ? '(cleared)' : value}`, bad: false });
        return [[0, msg]];
      }
      case 'a.event': {
        const ev = L(room).events;
        if (!ev[c.event] && Object.keys(ev).length >= LIMITS.events) { debug(room, flow, node, `That’s ${LIMITS.events} events already`, { bad: true }); return [[0, msg]]; }
        ev[c.event] = { count: (ev[c.event]?.count || 0) + 1, last: now() };
        changed(room);
        return [[0, msg]];
      }
      case 'a.debug': debug(room, flow, node, c.note || 'Message', { msg }); return [[0, msg]];
      case 'f.delay': {
        if (c.seconds <= 0) return [[0, msg]];
        wait(room, flow, node, { kind: 'delay', until: now() + c.seconds * 1000, port: 0, msg, depth });
        return [];
      }
      case 'f.random': return [[pickWeighted(c.weights, random()), msg]];
      case 'f.gm':
        wait(room, flow, node, { kind: 'gm', until: c.timeout > 0 ? now() + c.timeout * 1000 : 0, question: fillText(c.question, msg, lookup(room, msg)) || 'Carry on?', msg, depth });
        return [];
      case 'f.gate': {
        const g = L(room).gates;
        const last = g[node.id] || 0;
        const shut = c.mode === 'once' ? last > 0 : c.mode === 'session' ? last >= L(room).session.started && last > 0 : now() - last < c.seconds * 1000;
        if (shut) { status(room, node, { note: 'closed', bad: false }); return []; }
        g[node.id] = now(); save(room);
        status(room, node, { note: '', bad: false });
        return [[0, msg]];
      }
      default:
        if (def.kind === 'action') {
          spend(room);
          let res;
          try { res = act(room, node, msg, { fill: (s) => fillText(s, msg, lookup(room, msg)), depth }); } catch (e) { res = e.message || 'It went wrong'; }
          const report = (miss) => {
            if (miss) { status(room, node, { note: String(miss).slice(0, 80), bad: true }); debug(room, flow, node, miss, { bad: true }); }
            else status(room, node, { note: '', bad: false });
          };
          if (res && typeof res.then === 'function') res.then(report, (e) => report(e.message || 'It went wrong'));
          else report(res);
          return [[0, msg]];
        }
        return [];
    }
  }
  /** Actions per second per campaign: past the limit, the run stops (a flow wired into a loop can't flood the table). */
  function spend(room) {
    const r = rt(room).rate;
    const sec = Math.floor(now() / 1000);
    if (r.sec !== sec) { r.sec = sec; r.n = 0; }
    if (++r.n > LIMITS.actionsPerSecond) throw new Stop(`More than ${LIMITS.actionsPerSecond} actions in a second: this run was stopped`);
  }

  /** Send a message from a node's way out, and keep going until nothing is left to do. */
  function run(room, flow, items, depth) {
    const q = items.slice();
    let steps = 0;
    const was = depthNow;
    depthNow = depth;
    try {
      while (q.length) {
        const { id, msg } = q.shift();
        const node = nodeIn(flow, id);
        if (!node) continue;
        if (++steps > LIMITS.steps) throw new Stop(`More than ${LIMITS.steps} steps: is there a loop in the wires? This run was stopped`);
        let outs;
        try { outs = exec(room, flow, node, msg, depth); } catch (e) {
          if (e instanceof Stop) throw Object.assign(e, { node });
          debug(room, flow, node, e.message || 'It went wrong', { bad: true }); status(room, node, { note: 'failed', bad: true });
          continue;
        }
        for (const [port, m] of outs) {
          const targets = node.wires[port] || [];
          for (const t of targets) q.push({ id: t, msg: targets.length > 1 ? cleanMsg(m) : m });
        }
      }
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      debug(room, flow, e.node, e.message, { bad: true });
    } finally { depthNow = was; }
  }
  const sendOn = (room, flow, node, port, msg, depth) => run(room, flow, (node.wires[port] || []).map((id) => ({ id, msg })), depth);

  function wait(room, flow, node, w) {
    const l = L(room);
    if (l.waits.length >= LIMITS.waits) { debug(room, flow, node, `${LIMITS.waits} runs are waiting already: this one was dropped`, { bad: true }); return; }
    l.waits.push({ id: Math.random().toString(36).slice(2, 12), flow: flow.id, node: node.id, kind: w.kind, at: now(), until: w.until || 0, question: w.question || '', msg: cleanMsg(w.msg), depth: w.depth || 0, port: w.port || 0 });
    status(room, node, {});
    changed(room);
  }
  /** A waiting run carries on: Go (port 0) or Skip (port 1). A trigger's "Ask me first" just stops on Skip. */
  function resume(room, w, port) {
    const l = L(room);
    l.waits = l.waits.filter((x) => x.id !== w.id);
    changed(room);
    const flow = flowById(room, w.flow);
    const node = nodeIn(flow, w.node);
    if (!node) return;
    status(room, node, {});
    if (NODES[node.type].kind === 'trigger' && port !== 0) { debug(room, flow, node, 'Skipped by the GM'); return; }
    if (w.kind === 'gm') debug(room, flow, node, port === 0 ? 'The GM said Go' : (w.until && now() >= w.until ? 'Nobody answered in time: skipped' : 'The GM said Skip'));
    sendOn(room, flow, node, w.kind === 'delay' ? 0 : port, w.msg, w.depth);
  }

  // ---------- triggers ----------
  function matches(node, kind, msg) {
    const c = node.cfg;
    switch (kind) {
      case 'roll':
        if (!whoMatches(c.who, msg)) return false;
        if (c.label && !String(msg.roll?.label || '').toLowerCase().includes(c.label.toLowerCase())) return false;
        if (c.source === 'digital' && msg.roll?.source !== 'digital') return false;
        if (c.source === 'real' && msg.roll?.source === 'digital') return false;
        return true;
      case 'door':
        if (!c.door || c.door !== msg.door?.id || !whoMatches(c.who, msg)) return false;
        return c.event === 'any' ? msg.door.event !== 'locked' : c.event === msg.door.event;
      case 'scene': return !c.scene || c.scene === msg.scene?.id;
      case 'command': {
        const want = c.command.toLowerCase().replace(/^\//, '').replace(/\s+/g, ' ').trim();
        const said = String(msg.command || '').toLowerCase().replace(/\s+/g, ' ').trim();
        if (!want || !(said === want || said.startsWith(`${want} `)) || !whoMatches(c.who, msg)) return false;
        return true;
      }
      case 'timer': case 'button': return msg.node === node.id;
      case 'connect': {
        const k = msg.connect || {};
        if (c.source !== 'any' && c.source !== k.source) return false;
        return !c.match || String(k.name || '').toLowerCase().includes(c.match.toLowerCase());
      }
      case 'session': return true;
      default: return false;
    }
  }
  /** Start a run from a trigger node (after asking the GM, if the flow says so). */
  function start(room, flow, node, msg, depth) {
    status(room, node, { n: (rt(room).status[node.id]?.n || 0) + 1, t: now(), note: '', bad: false });
    if (flow.ask) { wait(room, flow, node, { kind: 'gm', question: `Run “${flow.name}”${msg.who ? ` (${msg.who})` : ''}?`, msg, depth }); return; }
    sendOn(room, flow, node, 0, msg, depth);
  }
  /** Something happened at the table. Returns how many triggers it set off. */
  function fire(room, kind, data = {}, { depth } = {}) {
    const l = room.logic;
    if (!l?.flows?.length || l.mode === 'off') return 0;
    const d = depth ?? depthNow + 1;
    const hits = [];
    for (const flow of l.flows) {
      if (!flow.on) continue;
      for (const node of flow.nodes) if (NODES[node.type].fires === kind && matches(node, kind, data)) hits.push({ flow, node });
    }
    if (!hits.length) return 0;
    if (d > LIMITS.depth) { debug(room, hits[0].flow, hits[0].node, `Flows set each other off more than ${LIMITS.depth} deep: stopped`, { bad: true }); return 0; }
    if (l.mode === 'paused') {
      const q = rt(room).queue;
      for (const h of hits) if (q.length < LIMITS.queue) q.push({ flow: h.flow.id, node: h.node.id, msg: cleanMsg(data) });
      sendState(room);
      return hits.length;
    }
    for (const h of hits) {
      const msg = cleanMsg({ ...data, trigger: h.node.name || NODES[h.node.type].label, at: now() });
      delete msg.node;
      start(room, h.flow, h.node, msg, d);
    }
    return hits.length;
  }

  /** Once a second: waits that are due, timers, and the session clock. */
  function tick(room) {
    const l = room.logic;
    if (!l) return;
    const t = now();
    const here = [...(room.sockets || [])].some((s) => !s.data?.display);
    if (here) l.session.lastSeen = t;
    if (l.mode !== 'on') return;
    for (const w of l.waits.slice()) {
      if (!w.until || w.until > t) continue;
      resume(room, w, w.kind === 'gm' ? 1 : 0);
    }
    const r = rt(room);
    for (const flow of l.flows) {
      if (!flow.on) continue;
      for (const node of flow.nodes) {
        if (node.type !== 't.timer') continue;
        const ms = node.cfg.minutes * 60e3;
        if (node.cfg.mode === 'every') {
          if (!here) continue;
          if (!r.timers[node.id]) { r.timers[node.id] = t + ms; continue; }
          if (t < r.timers[node.id]) continue;
          r.timers[node.id] = t + ms;
          fire(room, 'timer', { node: node.id }, { depth: 0 });
        } else if (l.session.started && !r.timers[`${node.id}:done${l.session.started}`] && t >= l.session.started + ms) {
          r.timers[`${node.id}:done${l.session.started}`] = 1;
          fire(room, 'timer', { node: node.id }, { depth: 0 });
        }
      }
    }
  }

  /** Someone joined: after 3 quiet hours, that's a new session. */
  function joined(room, who) {
    const l = L(room);
    const t = now();
    const fresh = !l.session.lastSeen || t - l.session.lastSeen > SESSION_GAP;
    l.session.lastSeen = t;
    if (fresh) startSession(room, who);
  }
  function startSession(room, who) {
    const l = L(room);
    l.session.started = now();
    l.session.lastSeen = now();
    save(room);
    sendState(room);
    return fire(room, 'session', { who: who?.name || '', gm: !!who?.isGM }, { depth: 0 });
  }

  // ---------- the GM's controls ----------
  /** Deploy: the GM's edited flows become the running ones. Waiting runs on nodes that changed are dropped. */
  function deploy(room, flows) {
    const l = L(room);
    const next = cleanFlows(flows);
    const before = new Map(l.flows.flatMap((f) => f.nodes.map((n) => [`${f.id}/${n.id}`, JSON.stringify(n)])));
    const after = new Map(next.flatMap((f) => f.nodes.map((n) => [`${f.id}/${n.id}`, JSON.stringify(n)])));
    const dropped = l.waits.filter((w) => before.get(`${w.flow}/${w.node}`) !== after.get(`${w.flow}/${w.node}`));
    l.waits = l.waits.filter((w) => !dropped.includes(w));
    l.flows = next;
    l.draft = null;
    l.deployedAt = now();
    const ids = new Set(next.flatMap((f) => f.nodes.map((n) => n.id)));
    for (const k of Object.keys(l.gates)) if (!ids.has(k)) delete l.gates[k];
    const r = rt(room);
    r.timers = {};
    for (const k of Object.keys(r.status)) if (!ids.has(k)) delete r.status[k];
    r.queue = r.queue.filter((x) => ids.has(x.node));
    debug(room, null, null, `Deployed ${next.length} flow tab${next.length === 1 ? '' : 's'}, ${ids.size} node${ids.size === 1 ? '' : 's'}${dropped.length ? `; ${dropped.length} waiting run${dropped.length === 1 ? '' : 's'} on changed nodes dropped` : ''}`);
    toGMs(room, 'logic:status', statusFor(room));
    changed(room);
    return { flows: next.length, nodes: ids.size, dropped: dropped.length };
  }
  function saveDraft(room, flows) {
    L(room).draft = flows === null ? null : cleanFlows(flows);
    changed(room);
  }
  function setMode(room, mode) {
    if (!MODES.includes(mode)) throw new Error('On, paused or off');
    const l = L(room);
    l.mode = mode;
    const r = rt(room);
    if (mode === 'off') r.queue = [];
    if (mode === 'on' && r.queue.length) {
      const q = r.queue.splice(0);
      for (const x of q) { const f = flowById(room, x.flow); const n = nodeIn(f, x.node); if (f?.on && n) start(room, f, n, x.msg, 0); }
    }
    debug(room, null, null, { on: 'Logic is on', paused: 'Logic is paused: triggers wait until it’s back on', off: 'Logic is off' }[mode]);
    changed(room);
  }
  /** Stop everything: every waiting run and queued trigger is dropped. */
  function stopAll(room) {
    const l = L(room);
    const n = l.waits.length + rt(room).queue.length;
    l.waits = [];
    rt(room).queue = [];
    rt(room).timers = {};
    debug(room, null, null, `Stopped everything (${n} waiting)`);
    toGMs(room, 'logic:status', statusFor(room));
    changed(room);
    return n;
  }
  function answer(room, id, go) {
    const w = L(room).waits.find((x) => x.id === id && x.kind === 'gm');
    if (!w) throw new Error('That question has gone');
    resume(room, w, go ? 0 : 1);
  }
  /** The GM's Run it now: a trigger fires by hand (its filters don't apply). */
  function runNow(room, flowId, nodeId, msg = {}) {
    const flow = flowById(room, flowId);
    const node = nodeIn(flow, nodeId);
    if (!node || NODES[node.type].kind !== 'trigger') throw new Error('Deploy first: that trigger isn’t running yet');
    debug(room, flow, node, `Run by hand${msg.who ? ` as ${msg.who}` : ''}`);
    start(room, flow, node, cleanMsg({ ...msg, trigger: node.name || NODES[node.type].label, at: now() }), 0);
  }
  function setVarByGM(room, scope, who, name, value) {
    const n = cleanName(name);
    if (!n) throw new Error('Name the variable');
    const l = L(room);
    if (scope === 'char') {
      if (!who) throw new Error('Whose variable?');
      const box = (l.vars.chars[who] ||= {});
      if (value === null || value === '') delete box[n]; else box[n] = value;
    } else if (value === null || value === '') delete l.vars.campaign[n]; else l.vars.campaign[n] = value;
    changed(room);
  }
  function resetEvents(room) { L(room).events = {}; L(room).gates = {}; changed(room); }

  return {
    fire, tick, joined, setVar: (room, name, value) => { const ok = setVar(room, 'campaign', name, value, {}); if (ok) changed(room); return ok; }, startSession, deploy, saveDraft, setMode, stopAll, answer, runNow, setVarByGM, resetEvents,
    stateFor, statusFor, logOf: (room) => rt(room).log, getVar,
  };
}
