import test from 'node:test';
import assert from 'node:assert/strict';
import { NODES, hasInput, cleanNode, cleanFlows, cleanLogic, outsOf, outLabels, switchOut, pickWeighted, fillText, applyVar, passed, summaryOf, missingOf, powersOf, LIMITS } from '../shared/logic.js';
import { createLogic } from '../logic.js';
import { TEMPLATES } from '../shared/logic-templates.js';

const node = (id, type, cfg = {}, wires = [[]], extra = {}) => ({ id, type, cfg, wires, ...extra });

test('every node type cleans from nothing and says what it is', () => {
  for (const [type, def] of Object.entries(NODES)) {
    const n = cleanNode({ type });
    assert.equal(n.type, type);
    assert.ok(def.label && def.about, type);
    assert.ok(outsOf(n) >= (def.outs === 0 ? 0 : 1), type);
    assert.equal(n.wires.length, hasInput(type) ? outsOf(n) : 1, type);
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
  const msgs = [];
  const sent = [];
  const room = { id: 'r', sockets: new Set([{ data: { name: 'Ada' } }]), logic: cleanLogic({}) };
  const logic = createLogic({
    act: (r, n, msg, ctx) => { did.push([n.type, n.type === 'a.chat' ? ctx.fill(n.cfg.text) : n.cfg]); msgs.push(msg); return extra.act ? extra.act(n, msg, ctx) : extra.miss; },
    toGMs: (r, e, d) => sent.push([e, d]), now: () => t, random: () => extra.random ?? 0.1, findSheet: extra.findSheet,
  });
  logic.deploy(room, flows);
  return { room, logic, did, msgs, sent, advance: (ms) => { t += ms; logic.tick(room); }, setT: (v) => { t = v; } };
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

// ---------- phase 2 ----------
import { findField, setField, hasItem, giveItem, takeItem, healthOf } from '../shared/logic-sheets.js';
import { wantMatches, passwordMatches, subOuts } from '../shared/logic.js';

test('character values are found by the names a GM would use, in any game', () => {
  const coc = { name: 'Ada', hp: 11, san: 55, chars: { STR: 60, DEX: 70 }, skills: [{ name: 'Spot Hidden', value: 45 }], gear: 'torch, brass key\nrevolver' };
  assert.equal(findField(coc, 'Sanity').value, 55);
  assert.equal(findField(coc, 'HP').value, 11);
  assert.equal(findField(coc, 'dex').value, 70);
  assert.equal(findField(coc, 'spot hidden').value, 45);
  assert.equal(findField(coc, 'Cthulhu Mythos'), null);
  const trav = { chars: { STR: { max: 7, cur: 7 }, DEX: { max: 8, cur: 0 }, END: { max: 6, cur: 0 } } };
  assert.equal(findField(trav, 'STR').value, 7);
  assert.equal(setField(trav, 'END', 'add', 2).data.chars.END.cur, 2);
  assert.equal(healthOf('traveller', trav).down, true);
  const dnd = { hp: 3, hpMax: 12, abilities: { str: 14 }, skills: { perception: 4 }, equipment: 'rope' };
  assert.equal(setField(dnd, 'HP', 'add', -5).after, -2);
  assert.equal(healthOf('dnd5e', setField(dnd, 'HP', 'add', -5).data).down, true);
  assert.equal(findField(dnd, 'Perception').value, 4);
  assert.throws(() => setField(dnd, 'Luck', 'add', 1), /isn’t on that sheet/);
  assert.equal(hasItem(coc, 'Brass Key'), true);
  assert.equal(hasItem(coc, 'crowbar'), false);
  assert.equal(hasItem(giveItem(coc, 'crowbar'), 'crowbar'), true);
  const taken = takeItem(coc, 'brass key');
  assert.equal(hasItem(taken, 'brass key'), false);
  assert.equal(hasItem(taken, 'torch'), true);
  assert.equal(takeItem(coc, 'elder sign'), null);
  assert.equal(hasItem(giveItem({ items: [{ name: 'Rope', bonus: 1 }] }, 'Walkie-talkie'), 'walkie'), true);
  assert.equal(healthOf('swade', { wounds: 4 }).down, true);
});

test('passwords, Wait for and subflow outputs', () => {
  assert.equal(passwordMatches('Open Sesame', 'open  sesame'), true);
  assert.equal(passwordMatches('Open Sesame', 'open sesame', 'exact'), false);
  assert.equal(passwordMatches('', ''), false);
  assert.equal(wantMatches({ on: 'roll', label: 'luck', zone: '', door: '', who: 'Ada' }, 'roll', { who: 'ada', roll: { label: 'Luck check' } }), true);
  assert.equal(wantMatches({ on: 'roll', label: 'luck', zone: '', door: '', who: 'Ada' }, 'roll', { who: 'Bo', roll: { label: 'Luck' } }), false);
  assert.equal(wantMatches({ on: 'zone', label: '', zone: 'z1', door: '', who: '' }, 'zone', { zone: { id: 'z1' }, event: 'enter' }), true);
  assert.equal(subOuts({ nodes: [{ type: 's.out', cfg: { port: 3 } }] }), 3);
  // subflow-only nodes can't sit on a normal tab, triggers can't sit in a subflow
  const [plain, sub] = cleanFlows([{ id: 'a', nodes: [{ type: 's.in' }, { type: 't.button' }] }, { id: 'b', sub: true, params: ['depth', 'de@pth'], nodes: [{ type: 't.button' }, { type: 's.in' }] }]);
  assert.deepEqual(plain.nodes.map((n) => n.type), ['t.button']);
  assert.deepEqual(sub.nodes.map((n) => n.type), ['s.in']);
  assert.deepEqual(sub.params, ['depth']);
});

test('areas, going down and prop signals set flows off; a password checks the code', () => {
  const flows = [{ id: 'f', nodes: [
    node('z', 't.zone', { zone: 'z1', event: 'enter', tokens: 'players' }, [['say']]),
    node('say', 'a.chat', { text: '{token} steps into {zone}' }),
    node('d', 't.down', { event: 'either', tokens: 'players' }, [['rip']]),
    node('rip', 'a.chat', { text: '{who} falls' }),
    node('s', 't.signal', { name: 'vault keypad' }, [['pw']]),
    node('pw', 'c.password', { password: '1234' }, [['open'], ['no']]),
    node('open', 'a.reply', { text: 'Click', unlock: true }), node('no', 'a.reply', { text: 'Wrong' }),
  ] }];
  const r = rig(flows);
  assert.equal(r.logic.fire(r.room, 'zone', { who: 'Ada', token: { label: 'Ada', npc: false }, zone: { id: 'z1', name: 'the crypt' }, event: 'enter' }), 1);
  assert.deepEqual(r.did.at(-1), ['a.chat', 'Ada steps into the crypt']);
  assert.equal(r.logic.fire(r.room, 'zone', { token: { label: 'Ghoul', npc: true }, zone: { id: 'z1' }, event: 'enter' }), 0);
  assert.equal(r.logic.fire(r.room, 'zone', { token: { label: 'Ada' }, zone: { id: 'z1' }, event: 'leave' }), 0);
  assert.equal(r.logic.fire(r.room, 'down', { who: 'Ada', event: 'dies', npc: false }), 1);
  assert.equal(r.logic.fire(r.room, 'down', { who: '', event: 'down', npc: true }), 0);
  r.logic.fire(r.room, 'signal', { who: 'Ada', signal: 'Vault Keypad', code: '1234', signalId: 'x' });
  assert.equal(r.did.at(-1)[1].text, 'Click');
  r.logic.fire(r.room, 'signal', { who: 'Ada', signal: 'vault keypad', code: '9', signalId: 'y' });
  assert.equal(r.did.at(-1)[1].text, 'Wrong');
});

test('character nodes read the sheet the engine is given', () => {
  const sheet = { data: { name: 'Ada', san: 20, gear: 'brass key' } };
  const flows = [{ id: 'f', nodes: [
    node('b', 't.button', {}, [['v']]),
    node('v', 'c.attr', { field: 'Sanity', rules: [{ op: 'lt', value: '30' }], otherwise: true }, [['k'], ['fine']]),
    node('k', 'c.item', { item: 'Brass key' }, [['has'], ['hasnt']]),
    node('has', 'a.chat', { text: 'unlocks it' }), node('hasnt', 'a.chat', { text: 'no key' }), node('fine', 'a.chat', { text: 'fine' }),
  ] }];
  const r = rig(flows, { findSheet: (room, msg) => (msg.who === 'Ada' ? sheet : null) });
  r.logic.fire(r.room, 'button', { node: 'b', who: 'Ada' });
  assert.deepEqual(r.did.at(-1), ['a.chat', 'unlocks it']);
  sheet.data.san = 50;
  r.logic.fire(r.room, 'button', { node: 'b', who: 'Ada' });
  assert.deepEqual(r.did.at(-1), ['a.chat', 'fine']);
});

test('a roll request waits for each person, and gives up on the bottom way out', () => {
  const flows = [{ id: 'f', nodes: [
    node('b', 't.button', {}, [['req']]),
    node('req', 'a.request', { to: 'all', label: 'Sanity', timeout: 30 }, [['got'], ['none']]),
    node('got', 'a.chat', { text: '{who} rolled {total}' }), node('none', 'a.chat', { text: 'missing' }),
  ] }];
  const r = rig(flows, { act: (n) => (n.type === 'a.request' ? { wait: { kind: 'roll', request: 'rq1', need: ['Ada', 'Bo'], until: 1_000_000 + 30_000 } } : undefined) });
  r.logic.fire(r.room, 'button', { node: 'b' });
  assert.equal(r.room.logic.waits[0].kind, 'roll');
  assert.equal(r.logic.stateFor(r.room).waiting[0].what, 'Waiting for a roll');
  assert.equal(r.logic.answered(r.room, 'rq1', 'Ada', { total: 42 }), true);
  assert.deepEqual(r.did.at(-1), ['a.chat', 'Ada rolled 42']);
  assert.deepEqual(r.room.logic.waits[0].need, ['Bo']);
  r.advance(31_000);
  assert.deepEqual(r.did.at(-1), ['a.chat', 'missing']);
  assert.deepEqual(r.msgs.at(-1).missing, ['Bo']);
  assert.equal(r.room.logic.waits.length, 0);
});

test('Wait for holds a run until the next thing happens; the GM can cancel waits', () => {
  const flows = [{ id: 'f', nodes: [
    node('c', 't.command', { command: 'search' }, [['w']]),
    node('w', 'f.wait', { on: 'roll', label: 'Spot', same: true, timeout: 60 }, [['found'], ['bored']]),
    node('found', 'a.chat', { text: '{who} found it with {total}' }), node('bored', 'a.chat', { text: 'gave up' }),
  ] }];
  const r = rig(flows);
  r.logic.fire(r.room, 'command', { who: 'Ada', command: 'search' });
  assert.equal(r.room.logic.waits.length, 1);
  r.logic.fire(r.room, 'roll', { who: 'Bo', roll: { total: 3, label: 'Spot Hidden' } }); // someone else
  assert.equal(r.did.length, 0);
  r.logic.fire(r.room, 'roll', { who: 'Ada', roll: { total: 12, label: 'Spot Hidden' } });
  assert.deepEqual(r.did.at(-1), ['a.chat', 'Ada found it with 12']);
  r.logic.fire(r.room, 'command', { who: 'Ada', command: 'search' });
  const id = r.room.logic.waits[0].id;
  r.logic.cancel(r.room, id);
  assert.equal(r.room.logic.waits.length, 0);
  r.advance(61_000);
  assert.deepEqual(r.did.at(-1), ['a.chat', 'Ada found it with 12']); // nothing more
});

test('links, subflows with settings, and catch', () => {
  const flows = [
    { id: 'a', nodes: [
      node('b', 't.button', {}, [['out']]), node('out', 'l.out', { name: 'alarm' }),
      node('b2', 't.button', {}, [['copy']]),
      node('copy', 'sub', { sub: 'S', values: { what: '{who}' } }, [['one'], ['two']]),
      node('one', 'a.chat', { text: 'one {var:what}' }), node('two', 'a.chat', { text: 'two {var:what}' }),
      node('b3', 't.button', {}, [['bad']]), node('bad', 'a.handout', { handout: 'gone' }),
      node('catch', 'f.catch', {}, [['oops']]), node('oops', 'a.chat', { text: 'caught: {text}' }),
    ] },
    { id: 'c', nodes: [node('in', 'l.in', { name: 'Alarm' }, [['bell']]), node('bell', 'a.chat', { text: 'bell' })] },
    { id: 'S', sub: true, params: ['what'], nodes: [
      node('si', 's.in', {}, [['ch']]),
      node('ch', 'c.chance', { percent: 50 }, [['o2'], ['o1']]),
      node('o1', 's.out', { port: 1 }), node('o2', 's.out', { port: 2 }),
    ] },
  ];
  const r = rig(flows, { act: (n) => (n.type === 'a.handout' ? 'That handout has gone' : undefined) });
  r.logic.fire(r.room, 'button', { node: 'b' });
  assert.deepEqual(r.did.at(-1), ['a.chat', 'bell']);
  r.logic.fire(r.room, 'button', { node: 'b2', who: 'Ada' }); // random 0.1 < 50% → port 0 → output 2
  assert.deepEqual(r.did.at(-1), ['a.chat', 'two Ada']);
  r.logic.fire(r.room, 'button', { node: 'b3' });
  assert.deepEqual(r.did.at(-1), ['a.chat', 'caught: That handout has gone']);
  // subflow tabs never fire by themselves, and a copy's ways out follow its subflow
  assert.equal(r.room.logic.flows[0].nodes.find((n) => n.id === 'copy').cfg.outs, 2);
});

test('a wait inside a subflow comes back after a restart', () => {
  const flows = [
    { id: 'a', nodes: [node('b', 't.button', {}, [['copy']]), node('copy', 'sub', { sub: 'S' }, [['done']]), node('done', 'a.chat', { text: 'done' })] },
    { id: 'S', sub: true, nodes: [node('si', 's.in', {}, [['d']]), node('d', 'f.delay', { seconds: 5 }, [['o']]), node('o', 's.out', { port: 1 })] },
  ];
  const r = rig(flows);
  r.logic.fire(r.room, 'button', { node: 'b' });
  assert.equal(r.room.logic.waits[0].flow, 'a~copy');
  r.room.logic = cleanLogic(JSON.parse(JSON.stringify(r.room.logic)));
  delete r.room.logicRt;
  r.advance(6000);
  assert.deepEqual(r.did.at(-1), ['a.chat', 'done']);
});
