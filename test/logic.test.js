import test from 'node:test';
import assert from 'node:assert/strict';
import { NODES, cleanNode, cleanFlows, cleanLogic, outsOf, outLabels, switchOut, pickWeighted, fillText, applyVar, passed, summaryOf, missingOf, powersOf, LIMITS } from '../shared/logic.js';
import { createLogic } from '../logic.js';
import { TEMPLATES } from '../shared/logic-templates.js';

const node = (id, type, cfg = {}, wires = [[]], extra = {}) => ({ id, type, cfg, wires, ...extra });

test('every node type cleans from nothing and says what it is', () => {
  for (const [type, def] of Object.entries(NODES)) {
    const n = cleanNode({ type });
    assert.equal(n.type, type);
    assert.ok(def.label && def.about, type);
    assert.ok(outsOf(n) >= 1, type);
    assert.equal(n.wires.length, def.kind === 'trigger' ? 1 : outsOf(n), type);
    assert.equal(typeof summaryOf(n), 'string');
  }
});

test('unknown nodes are refused; no code can get in', () => {
  assert.throws(() => cleanNode({ type: 'function', cfg: { code: 'process.exit()' } }), /isn’t a kind of node/);
  const n = cleanNode({ type: 'a.chat', cfg: { text: 'hi', code: 'evil()' }, extra: 1 });
  assert.deepEqual(Object.keys(n.cfg).sort(), ['from', 'text', 'to']);
  assert.equal(n.extra, undefined);
});

test('wires only go to nodes on the same tab, never into a trigger or itself', () => {
  const [fl] = cleanFlows([{ id: 'f1', nodes: [
    node('t1', 't.button', {}, [['a1', 't2', 'zz', 't1']]),
    node('t2', 't.button'),
    node('a1', 'a.debug', {}, [['a1', 't1']]),
  ] }]);
  assert.deepEqual(fl.nodes[0].wires, [['a1']]);
  assert.deepEqual(fl.nodes[2].wires, [[]]);
});

test('limits are enforced', () => {
  assert.throws(() => cleanFlows(Array.from({ length: LIMITS.flows + 1 }, () => ({ nodes: [] }))), /flow tabs/);
  assert.throws(() => cleanFlows([{ nodes: Array.from({ length: LIMITS.nodes + 1 }, () => ({ type: 'a.debug' })) }]), /holds up to/);
});

test('switch conditions: one way out per rule plus otherwise', () => {
  const n = cleanNode({ type: 'c.roll', cfg: { rules: [{ op: 'crit' }, { op: 'ge', a: 10 }], otherwise: true } });
  assert.equal(outsOf(n), 3);
  assert.deepEqual(outLabels(n), ['critical / natural 20', 'at least 10', 'otherwise']);
  assert.equal(switchOut(n, { roll: { total: 20, crit: true } }), 0);
  assert.equal(switchOut(n, { roll: { total: 12 } }), 1);
  assert.equal(switchOut(n, { roll: { total: 3 } }), 2);
  const v = cleanNode({ type: 'c.var', cfg: { name: 'seal', rules: [{ op: 'yes' }], otherwise: false } });
  assert.equal(switchOut(v, { value: true }), 0);
  assert.equal(switchOut(v, { value: undefined }), -1);
});

test('checks, weights, text and variables', () => {
  assert.equal(passed({ total: 30, check: { type: 'pct', target: 50 } }), true);
  assert.equal(passed({ total: 8, check: { type: 'dc', target: 12 } }), false);
  assert.equal(passed({ total: 8 }), null);
  assert.equal(pickWeighted([1, 3], 0.1), 0);
  assert.equal(pickWeighted([1, 3], 0.5), 1);
  assert.equal(fillText('{who} rolled {total} ({var:seal})', { who: 'Ada', roll: { total: 7 } }, (n) => (n === 'seal' ? 'broken' : undefined)), 'Ada rolled 7 (broken)');
  assert.equal(applyVar(2, 'add', '3'), 5);
  assert.equal(applyVar(undefined, 'set', '7'), 7);
  assert.equal(applyVar(true, 'toggle'), false);
  assert.deepEqual(missingOf(cleanNode({ type: 'a.door' })), ['Door']);
  assert.ok(powersOf(cleanFlows([{ nodes: [{ type: 'a.scene', cfg: { scene: 's' } }] }])).includes('moves players between scenes'));
});

test('saved state cleans, and keeps waits for a restart', () => {
  const l = cleanLogic({ mode: 'nonsense', flows: [{ nodes: [{ type: 'bad' }] }], waits: [{ flow: 'f', node: 'n', kind: 'delay', until: 5, msg: { who: 'Ada' } }], vars: { campaign: { 'se@l': true } } });
  assert.equal(l.mode, 'on');
  assert.deepEqual(l.flows, []); // a bad flow list is dropped, not half-loaded
  assert.equal(l.waits[0].msg.who, 'Ada');
  assert.deepEqual(l.vars.campaign, { sel: true });
});

// ---------- the engine, with a pretend table ----------
function rig(flows, extra = {}) {
  let t = 1_000_000;
  const did = [];
  const sent = [];
  const room = { id: 'r', sockets: new Set([{ data: { name: 'Ada' } }]), logic: cleanLogic({}) };
  const logic = createLogic({
    act: (r, n, msg, ctx) => { did.push([n.type, n.type === 'a.chat' ? ctx.fill(n.cfg.text) : n.cfg]); return extra.miss; },
    toGMs: (r, e, d) => sent.push([e, d]), now: () => t, random: () => extra.random ?? 0.1,
  });
  logic.deploy(room, flows);
  return { room, logic, did, sent, advance: (ms) => { t += ms; logic.tick(room); }, setT: (v) => { t = v; } };
}

test('the cursed door: a trigger, a condition on a variable, then actions in order', () => {
  const flows = [{ id: 'f', name: 'Cursed door', nodes: [
    node('t', 't.door', { door: 'd1', event: 'open' }, [['c']]),
    node('c', 'c.var', { name: 'seal broken', rules: [{ op: 'yes' }], otherwise: true }, [['red'], ['calm']]),
    node('red', 'a.lights', { act: 'lights.flash' }, [['scream']]),
    node('scream', 'a.chat', { text: '{who} hears a scream' }),
    node('calm', 'a.chat', { text: 'The door opens.' }),
    node('cmd', 't.command', { command: 'break seal' }, [['set']]),
    node('set', 'a.var', { name: 'seal broken', op: 'yes' }),
  ] }];
  const { room, logic, did } = rig(flows);
  assert.equal(logic.fire(room, 'door', { who: 'Ada', door: { id: 'd1', event: 'open' } }), 1);
  assert.deepEqual(did.at(-1), ['a.chat', 'The door opens.']);
  assert.equal(logic.fire(room, 'door', { who: 'Ada', door: { id: 'd2', event: 'open' } }), 0);
  assert.equal(logic.fire(room, 'command', { who: 'Ada', command: 'Break   Seal now' }), 1);
  assert.equal(room.logic.vars.campaign['seal broken'], true);
  did.length = 0;
  logic.fire(room, 'door', { who: 'Ada', door: { id: 'd1', event: 'open' } });
  assert.deepEqual(did.map((d) => d[0]), ['a.lights', 'a.chat']);
  assert.equal(did[1][1], 'Ada hears a scream');
});

test('delays wait, survive a "restart", and the GM can be asked', () => {
  const flows = [{ id: 'f', nodes: [
    node('b', 't.button', {}, [['d']]),
    node('d', 'f.delay', { seconds: 10 }, [['ask']]),
    node('ask', 'f.gm', { question: 'Spawn it?', timeout: 0 }, [['go'], ['skip']]),
    node('go', 'a.chat', { text: 'go' }), node('skip', 'a.chat', { text: 'skip' }),
  ] }];
  const r = rig(flows);
  r.logic.fire(r.room, 'button', { node: 'b' });
  assert.equal(r.room.logic.waits.length, 1);
  // a restart: the saved state comes back through cleanLogic, the in-memory part is gone
  r.room.logic = cleanLogic(JSON.parse(JSON.stringify(r.room.logic)));
  delete r.room.logicRt;
  r.advance(5000);
  assert.equal(r.did.length, 0);
  r.advance(6000);
  const ask = r.logic.stateFor(r.room).asks;
  assert.equal(ask.length, 1);
  assert.equal(ask[0].question, 'Spawn it?');
  r.logic.answer(r.room, ask[0].id, true);
  assert.deepEqual(r.did, [['a.chat', 'go']]);
});

test('paused queues triggers, off drops them, Stop everything clears waits', () => {
  const flows = [{ id: 'f', nodes: [node('b', 't.button', {}, [['d']]), node('d', 'f.delay', { seconds: 60 }, [['c']]), node('c', 'a.chat', { text: 'x' })] }];
  const r = rig(flows);
  r.logic.setMode(r.room, 'paused');
  r.logic.fire(r.room, 'button', { node: 'b' });
  assert.equal(r.room.logic.waits.length, 0);
  r.logic.setMode(r.room, 'on');
  assert.equal(r.room.logic.waits.length, 1);
  assert.equal(r.logic.stopAll(r.room), 1);
  r.logic.setMode(r.room, 'off');
  assert.equal(r.logic.fire(r.room, 'button', { node: 'b' }), 0);
});

test('Ask me first turns a flow into a Go / Skip question', () => {
  const r = rig([{ id: 'f', ask: true, name: 'Haunt', nodes: [node('b', 't.button', {}, [['c']]), node('c', 'a.chat', { text: 'boo' })] }]);
  r.logic.fire(r.room, 'button', { node: 'b' });
  const [a] = r.logic.stateFor(r.room).asks;
  assert.match(a.question, /Haunt/);
  r.logic.answer(r.room, a.id, false);
  assert.equal(r.did.length, 0);
});

test('gates, random paths, chance and rolls', () => {
  const flows = [{ id: 'f', nodes: [
    node('t', 't.roll', { label: 'sanity', who: { by: 'players' } }, [['g']]),
    node('g', 'f.gate', { mode: 'cooldown', seconds: 30 }, [['r']]),
    node('r', 'c.roll', { rules: [{ op: 'fail' }], otherwise: false }, [['p']]),
    node('p', 'f.random', { weights: [1, 1] }, [['x'], ['y']]),
    node('x', 'a.chat', { text: 'x' }), node('y', 'a.chat', { text: 'y' }),
  ] }];
  const r = rig(flows);
  const roll = (total) => ({ who: 'Ada', gm: false, roll: { total, label: 'Sanity check', source: 'digital', check: { type: 'pct', target: 50 } } });
  assert.equal(r.logic.fire(r.room, 'roll', { ...roll(80), gm: true }), 0); // players only
  r.logic.fire(r.room, 'roll', roll(80));
  assert.deepEqual(r.did, [['a.chat', 'x']]);
  r.logic.fire(r.room, 'roll', roll(90)); // the gate is shut for 30 s
  assert.equal(r.did.length, 1);
  r.advance(31000);
  r.logic.fire(r.room, 'roll', roll(10)); // passed: no way out
  assert.equal(r.did.length, 1);
});

test('a loop in the wires is stopped, and actions are rate limited', () => {
  const flows = [{ id: 'f', nodes: [node('b', 't.button', {}, [['a']]), node('a', 'a.debug', {}, [['b2']]), node('b2', 'f.random', { weights: [1, 1] }, [['a'], ['a']])] }];
  const r = rig(flows);
  r.logic.fire(r.room, 'button', { node: 'b' });
  const bad = r.logic.logOf(r.room).filter((e) => e.bad);
  assert.ok(bad.some((e) => /actions in a second|steps/.test(e.text)), JSON.stringify(bad));
});

test('session begins after a quiet spell, and once-a-session timers', () => {
  const flows = [{ id: 'f', nodes: [
    node('s', 't.session', {}, [['c']]), node('c', 'a.chat', { text: 'welcome' }),
    node('t', 't.timer', { mode: 'after', minutes: 1 }, [['c2']]), node('c2', 'a.chat', { text: 'a minute in' }),
  ] }];
  const r = rig(flows);
  r.logic.joined(r.room, { name: 'Ada' });
  assert.deepEqual(r.did, [['a.chat', 'welcome']]);
  r.logic.joined(r.room, { name: 'Bea' }); // same session
  assert.equal(r.did.length, 1);
  r.advance(61000);
  r.advance(1000);
  assert.deepEqual(r.did.map((d) => d[1]), ['welcome', 'a minute in']);
});

test('the templates are valid flows', () => {
  for (const t of TEMPLATES) {
    const [fl] = cleanFlows([t.flow]);
    assert.ok(fl.nodes.length >= 2, t.name);
    for (const n of t.flow.nodes) assert.deepEqual(fl.nodes.find((x) => x.id === n.id).wires.flat().sort(), (n.wires || []).flat().sort(), `${t.name}: ${n.id}`);
  }
});
