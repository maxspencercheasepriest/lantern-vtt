// The logic editor's format: flows of nodes wired together, the way Node-RED does it, but with no code in them.
// A sequence is plain data. The server (logic.js at the root) interprets it; nothing in it is ever run as code.
// Pure, so the server, the browser and the tests share it.
//
//   logic:  { mode: 'on' | 'paused' | 'off', flows: [flow], draft: [flow] | null, vars, events, waits, deployedAt }
//   flow:   { id, name, on, ask, nodes: [node] }            (one tab in the editor)
//   node:   { id, type, x, y, name, cfg: {…}, wires: [[nodeId, …], …] }   (one list of targets per output)
//   msg:    what travels along a wire: { who, gm, roll, door, scene, text, … } plus anything a node adds
//
// Every node type is listed in NODES with its settings (`fields`), so the editor can draw its inspector and
// cleanNode() can check it. Unknown node types are refused.

import { ACTIONS as CUE_ACTIONS, FX, cleanLook } from './cues.js';
import { PLACED, BURSTS } from './fx.js';

export const LIMITS = {
  flows: 30,        // tabs per campaign
  nodes: 200,       // nodes per tab
  totalNodes: 1000, // nodes per campaign
  steps: 500,       // steps in one run
  waits: 50,        // runs waiting (delays, GM questions) at once
  depth: 8,         // a run that sets off another trigger, that sets off another…
  actionsPerSecond: 20,
  delay: 3600,      // longest delay, seconds
  vars: 500,
  events: 500,
  queue: 50,        // triggers kept while logic is paused
  params: 8,        // a subflow's settings
  nesting: 5,       // subflows inside subflows
  spawn: 10,        // tokens one Spawn NPC node makes at once
};

export const MODES = ['on', 'paused', 'off'];
export const KINDS = { trigger: 'Triggers', condition: 'Conditions', action: 'Actions', flow: 'Flow', wiring: 'Links, subflows and errors' };

const AUDIO_ACTS = Object.fromEntries(Object.entries(CUE_ACTIONS).filter(([k]) => /^(music|ambience|effect|audio)\./.test(k)).map(([k, v]) => [k, v.label]));
const LIGHT_ACTS = { 'lights.look': 'Set the lights and screen glow', 'lights.flash': 'Flash', 'lights.off': 'Lights off', 'lights.clear': 'Clear the screen glow' };
const WHO = { any: 'Anyone', players: 'Players only', gm: 'The GM only', name: 'One person (by name)' };
const RULE_OPS = {
  roll: { ge: 'Total at least', le: 'Total at most', between: 'Total between', eq: 'Total exactly', pass: 'Passed its check', fail: 'Failed its check', crit: 'Critical / natural 20', fumble: 'Fumble / natural 1' },
  var: { eq: 'is', ne: 'is not', gt: 'more than', lt: 'less than', ge: 'at least', le: 'at most', yes: 'is yes', no: 'is no or not set', empty: 'is not set' },
  who: { gm: 'The GM', player: 'Any player', name: 'This person' },
};
export { RULE_OPS, WHO };

// Field types: text, area, num, select, check, who, var, event, scope, rules, weights, look, color,
//              door, scene, handout, cue, track (the last five are pickers of the campaign's real things)
const f = (key, type, label, extra = {}) => ({ key, type, label, ...extra });
const WHOSE = { trigger: 'Whoever set it off', name: 'A character by name' };
const whoseFields = () => [f('whose', 'select', 'Whose character', { options: WHOSE, def: 'trigger' }), f('char', 'text', 'Character name', { max: 60, hint: 'Only for “a character by name”' })];
const TOKENS = { any: 'Any token', players: 'Players’ tokens', npcs: 'NPCs and monsters' };
const FX_KINDS = { ...Object.fromEntries(Object.entries(BURSTS).map(([k, v]) => [k, `${v.icon} ${v.name} (once)`])), ...Object.fromEntries(Object.entries(PLACED).map(([k, v]) => [k, `${v.icon} ${v.name} (stays)`])), clear: 'Clear lasting effects there' };
export const WAIT_ON = { roll: 'A roll', zone: 'A token entering an area', command: 'A chat command', door: 'A door opening', signal: 'A prop signal', down: 'A character going down' };
const scopeField = f('scope', 'select', 'Kept for', { options: { campaign: 'The whole campaign', char: 'Each person', run: 'This run only' }, def: 'campaign' });

export const NODES = {
  // ---------- triggers: no input, one output ----------
  't.roll': { kind: 'trigger', label: 'Dice rolled', about: 'Someone rolls dice: on screen, or with GoDice and other real dice.', fires: 'roll',
    fields: [f('who', 'who', 'Who rolls'), f('label', 'text', 'Label contains', { max: 60, hint: 'e.g. Sanity. Blank = any roll' }),
      f('source', 'select', 'Dice', { options: { any: 'Any', digital: 'On screen', real: 'Real dice (GoDice, typed in)' }, def: 'any' })] },
  't.door': { kind: 'trigger', label: 'Door', about: 'A door is opened, closed, or tried while it is locked.', fires: 'door',
    fields: [f('door', 'door', 'Door', { need: true }), f('event', 'select', 'When it is', { options: { open: 'Opened', close: 'Closed', locked: 'Tried while locked', any: 'Opened or closed' }, def: 'open' }), f('who', 'who', 'Who by')] },
  't.timer': { kind: 'trigger', label: 'Timer', about: 'After a time, or every few minutes while anyone is at the table.', fires: 'timer',
    fields: [f('mode', 'select', 'Fires', { options: { every: 'Every few minutes', after: 'Once, after the session begins' }, def: 'every' }), f('minutes', 'num', 'Minutes', { min: 0.1, max: 600, def: 10, step: 0.1 })] },
  't.session': { kind: 'trigger', label: 'Session begins', about: 'The first person arrives after 3 quiet hours, or the GM presses Start session.', fires: 'session', fields: [] },
  't.scene': { kind: 'trigger', label: 'Scene changes', about: 'The GM moves the players to a scene.', fires: 'scene',
    fields: [f('scene', 'scene', 'To scene', { hint: 'Blank = any scene' })] },
  't.command': { kind: 'trigger', label: 'Chat command', about: 'Someone types a command in chat, like /pull lever. Players never see the logic, only what it does.', fires: 'command',
    fields: [f('command', 'text', 'Command', { max: 40, need: true, hint: 'Without the /, e.g. pull lever' }), f('who', 'who', 'Who may use it')] },
  't.connect': { kind: 'trigger', label: 'Webhook or MQTT', about: 'One of your Connect webhooks is called, or a message arrives on an MQTT topic Connect listens to. {text} is what came in.', fires: 'connect',
    fields: [f('source', 'select', 'From', { options: { any: 'A webhook or MQTT', webhook: 'A webhook', mqtt: 'An MQTT message' }, def: 'any' }), f('match', 'text', 'Name or topic contains', { max: 120, hint: 'e.g. doorbell. Blank = any' })] },
  't.button': { kind: 'trigger', label: 'GM button', about: 'A button in the Logic tab that the GM presses.', fires: 'button',
    fields: [f('label', 'text', 'Button text', { max: 40, def: 'Go' })] },
  't.zone': { kind: 'trigger', label: 'Token enters area', about: 'A token moves into (or out of) an area you drew with the Areas tool on the map.', fires: 'zone',
    fields: [f('zone', 'zone', 'Area', { need: true }), f('event', 'select', 'When it', { options: { enter: 'Goes in', leave: 'Comes out', either: 'Goes in or comes out' }, def: 'enter' }),
      f('tokens', 'select', 'Which tokens', { options: TOKENS, def: 'players' }), f('name', 'text', 'Token name contains', { max: 40, hint: 'Blank = any' })] },
  't.down': { kind: 'trigger', label: 'Character goes down', about: 'A character’s health reaches zero on their sheet (goes down), or the GM marks them as dead (dies).', fires: 'down',
    fields: [f('event', 'select', 'When they', { options: { down: 'Go down (no health left)', dies: 'Die (marked by the GM)', either: 'Go down or die' }, def: 'either' }),
      f('tokens', 'select', 'Whose', { options: { any: 'Anyone', players: 'Players’ characters', npcs: 'NPCs' }, def: 'any' })] },
  't.signal': { kind: 'trigger', label: 'Prop signal', about: 'A prop sends a signal: a button, a keypad code, a terminal command, or a gadget through the device API.', fires: 'signal',
    fields: [f('name', 'text', 'Signal name', { max: 40, need: true, hint: 'The same name as in the prop, e.g. vault keypad' }), f('who', 'who', 'Who sends it')] },

  // ---------- conditions: one input, one output per rule (and "otherwise") ----------
  'c.roll': { kind: 'condition', label: 'Roll result', about: 'Looks at the roll that set this off. One way out per rule, and one for anything else.',
    fields: [f('rules', 'rules', 'Rules', { ops: 'roll', def: [{ op: 'pass' }] }), f('otherwise', 'check', 'Add an “otherwise” way out', { def: true })] },
  'c.var': { kind: 'condition', label: 'Variable', about: 'Checks a variable. One way out per rule, and one for anything else.',
    fields: [scopeField, f('name', 'var', 'Variable', { need: true }), f('rules', 'rules', 'Rules', { ops: 'var', def: [{ op: 'yes' }] }), f('otherwise', 'check', 'Add an “otherwise” way out', { def: true })] },
  'c.chance': { kind: 'condition', label: 'Random chance', about: 'A percentage chance, rolled with the server’s secure dice. Top way out = it happened.',
    outs: 2, labels: ['yes', 'no'], fields: [f('percent', 'num', 'Chance (%)', { min: 0, max: 100, def: 50 })] },
  'c.event': { kind: 'condition', label: 'Has it happened?', about: 'Whether an event was marked before (with Mark event). Top way out = yes.',
    outs: 2, labels: ['yes', 'no'], fields: [f('event', 'event', 'Event', { need: true }), f('when', 'select', 'When', { options: { ever: 'Ever', session: 'This session' }, def: 'ever' })] },
  'c.who': { kind: 'condition', label: 'Who did it', about: 'Who set this off. One way out per rule, and one for anyone else.',
    fields: [f('rules', 'rules', 'Rules', { ops: 'who', def: [{ op: 'gm' }] }), f('otherwise', 'check', 'Add an “otherwise” way out', { def: true })] },
  'c.attr': { kind: 'condition', label: 'Character value', about: 'Looks at a number or word on a character sheet: HP, Sanity, STR, a skill. One way out per rule.',
    fields: [...whoseFields(), f('field', 'text', 'Value', { max: 40, need: true, hint: 'As on the sheet, e.g. HP, Sanity, DEX, Spot Hidden' }), f('rules', 'rules', 'Rules', { ops: 'var', def: [{ op: 'le', value: '0' }] }), f('otherwise', 'check', 'Add an “otherwise” way out', { def: true })] },
  'c.item': { kind: 'condition', label: 'Carries an item', about: 'Whether a character has something in their gear (the words are looked for in the sheet’s gear boxes). Top way out = yes.',
    outs: 2, labels: ['yes', 'no'], fields: [...whoseFields(), f('item', 'text', 'Item', { max: 60, need: true, hint: 'e.g. brass key' })] },
  'c.password': { kind: 'condition', label: 'Password', about: 'Checks the words or code that came with a signal or chat command. The password never reaches anyone’s browser. Top way out = right.',
    outs: 2, labels: ['right', 'wrong'], fields: [f('password', 'text', 'Password or code', { max: 80, need: true }), f('match', 'select', 'Match', { options: { loose: 'Ignore capitals and spaces', exact: 'Exactly' }, def: 'loose' })] },

  // ---------- actions: one input, one output (the message carries on) ----------
  'a.audio': { kind: 'action', label: 'Play audio', about: 'Music, ambience and sound effects from the Audio tab.',
    fields: [f('act', 'select', 'Do', { options: AUDIO_ACTS, def: 'effect.play' }), f('track', 'track', 'Track')] },
  'a.lights': { kind: 'action', label: 'Hue lights and glow', about: 'Sets the Hue lights and the colour glow on everyone’s screen, like a cue.',
    fields: [f('act', 'select', 'Do', { options: LIGHT_ACTS, def: 'lights.look' }), f('look', 'look', 'Look')] },
  'a.chat': { kind: 'action', label: 'Post to chat', about: 'Posts a line to chat. {who}, {total}, {text} and {var:name} are filled in.',
    fields: [f('text', 'area', 'Message', { max: 1000, need: true }), f('to', 'select', 'Who sees it', { options: { all: 'Everyone', gm: 'Only the GM', who: 'Only whoever set it off' }, def: 'all' }), f('from', 'text', 'From', { max: 40, def: 'Narrator' })] },
  'a.handout': { kind: 'action', label: 'Show handout', about: 'Shows one of your handouts in chat.',
    fields: [f('handout', 'handout', 'Handout', { need: true })] },
  'a.scene': { kind: 'action', label: 'Change scene', about: 'Moves everyone to a scene.',
    fields: [f('scene', 'scene', 'Scene', { need: true })] },
  'a.door': { kind: 'action', label: 'Door', about: 'Locks, unlocks, opens or closes a door, or reveals a secret door.',
    fields: [f('door', 'door', 'Door', { need: true }), f('act', 'select', 'Do', { options: { unlock: 'Unlock', lock: 'Lock', open: 'Open (and unlock)', close: 'Close', reveal: 'Reveal (secret door found)' }, def: 'unlock' })] },
  'a.var': { kind: 'action', label: 'Set variable', about: 'Sets, adds to or clears a variable (Node-RED’s Change node).',
    fields: [scopeField, f('name', 'var', 'Variable', { need: true }), f('op', 'select', 'Do', { options: { set: 'Set to', add: 'Add', yes: 'Set to yes', no: 'Set to no', toggle: 'Flip yes / no', clear: 'Clear' }, def: 'set' }), f('value', 'text', 'Value', { max: 200, hint: 'A number or words. {total} and {text} are filled in' })] },
  'a.event': { kind: 'action', label: 'Mark event', about: 'Records that something happened, for Has it happened? to check later.',
    fields: [f('event', 'event', 'Event', { need: true })] },
  'a.cue': { kind: 'action', label: 'Run a cue', about: 'Runs one of your shortcut cues (music, sounds and lights together).',
    fields: [f('cue', 'cue', 'Cue', { need: true })] },
  'a.spawn': { kind: 'action', label: 'Spawn NPC', about: 'Adds tokens for one of your NPCs (Library ▸ NPCs) inside an area, each with its own sheet.',
    fields: [f('npc', 'npc', 'NPC', { need: true }), f('zone', 'zone', 'In area', { need: true }), f('count', 'num', 'How many', { min: 1, max: LIMITS.spawn, def: 1 }),
      f('layer', 'select', 'Layer', { options: { tokens: 'Tokens (players see them)', gm: 'GM layer (hidden)' }, def: 'tokens' }), f('hidden', 'check', 'Hidden from players', { def: false })] },
  'a.token': { kind: 'action', label: 'Token', about: 'Shows, hides, moves or removes a token: the one that set this off, or one by name.',
    fields: [f('which', 'select', 'Which token', { options: { trigger: 'The one that set it off (or was spawned)', name: 'A token by name' }, def: 'trigger' }), f('name', 'text', 'Token name', { max: 40 }),
      f('act', 'select', 'Do', { options: { show: 'Show to players', hide: 'Hide from players', move: 'Move into an area', remove: 'Remove from the map' }, def: 'show' }), f('zone', 'zone', 'Area (for Move)')] },
  'a.fx': { kind: 'action', label: 'Map effect', about: 'An explosion, spell or splash once, or fire, water, smoke or a magic circle that stays.',
    fields: [f('kind', 'select', 'Effect', { options: FX_KINDS, def: 'explosion' }), f('at', 'select', 'Where', { options: { zone: 'In an area', token: 'On the token that set it off' }, def: 'zone' }),
      f('zone', 'zone', 'Area'), f('size', 'num', 'Size (squares across)', { min: 0.5, max: 40, def: 3, step: 0.5 }), f('color', 'text', 'Colour', { max: 7, hint: '#rrggbb, blank = the usual' })] },
  'a.clock': { kind: 'action', label: 'Progress clock', about: 'Fills or empties one of your progress clocks.',
    fields: [f('clock', 'clock', 'Clock', { need: true }), f('act', 'select', 'Do', { options: { add: 'Fill some', take: 'Empty some', set: 'Set to', fill: 'Fill it', empty: 'Empty it' }, def: 'add' }), f('n', 'num', 'Segments', { min: 0, max: 12, def: 1 })] },
  'a.table': { kind: 'action', label: 'Roll on a table', about: 'Rolls on one of your random tables. The result goes on as {text}.',
    fields: [f('table', 'table', 'Table', { need: true }), f('show', 'select', 'Who sees it', { options: { gm: 'Only the GM', all: 'Everyone', none: 'Nobody (just pass it on)' }, def: 'gm' })] },
  'a.sheet': { kind: 'action', label: 'Change character', about: 'Changes a character sheet: adds to or sets a value (HP, Sanity, Luck), or gives or takes an item.',
    fields: [...whoseFields(), f('act', 'select', 'Do', { options: { add: 'Add to a value (minus to take away)', set: 'Set a value', give: 'Give an item', take: 'Take an item' }, def: 'add' }),
      f('field', 'text', 'Value', { max: 40, hint: 'e.g. HP, Sanity. Not for items' }), f('value', 'text', 'Amount, value or item', { max: 120, need: true, hint: 'e.g. -1, or a dice roll like -1d6, or brass key' })] },
  'a.request': { kind: 'action', label: 'Ask for a roll', about: 'Puts a roll request card in front of a player (or everyone). Goes on when they roll; the bottom way out if nobody does in time.',
    outs: 2, labels: ['rolled', 'no roll'],
    fields: [f('to', 'select', 'Who rolls', { options: { trigger: 'Whoever set it off', name: 'One person (by name)', all: 'Every player here' }, def: 'trigger' }), f('name', 'text', 'Name', { max: 40 }),
      f('label', 'text', 'What for', { max: 60, def: 'Sanity', need: true }), f('dice', 'text', 'Dice', { max: 40, def: '1d100' }),
      f('check', 'select', 'Against', { options: { none: 'Nothing (just a roll)', sheet: 'A value on their sheet (roll under)', le: 'A number (roll under)', ge: 'A number (roll this or more)' }, def: 'sheet' }),
      f('target', 'text', 'Sheet value or number', { max: 40, def: 'Sanity' }), f('note', 'text', 'Note on the card', { max: 120 }), f('timeout', 'num', 'Give up after (seconds, 0 = wait)', { min: 0, max: LIMITS.delay, def: 0 })] },
  'a.reply': { kind: 'action', label: 'Answer the prop', about: 'Sends words back to the prop that sent the signal, and can open it (a keypad’s door, a terminal’s file).',
    fields: [f('text', 'area', 'Words to show', { max: 500 }), f('unlock', 'check', 'Open it (the code was right)', { def: false })] },
  'a.connect': { kind: 'action', label: 'Send a request', about: 'Sends one of your Connect requests (Home Assistant, a web address, MQTT). Its {{blanks}} come from this message, e.g. {{who}} or {{roll.total}}.',
    fields: [f('request', 'request', 'Request', { need: true }), f('save', 'var', 'Keep the answer in (optional)'), f('field', 'text', 'Part of the answer', { max: 80, hint: 'A path into the JSON answer, e.g. state. Blank = the whole answer (up to 200 letters)' })] },
  'a.debug': { kind: 'action', label: 'Debug', about: 'Shows the message in the debug panel. Only the GM sees it.',
    fields: [f('note', 'text', 'Note', { max: 80 })] },

  // ---------- flow ----------
  'f.delay': { kind: 'flow', label: 'Delay', about: 'Waits, then carries on. Survives a restart.',
    fields: [f('seconds', 'num', 'Seconds', { min: 0, max: LIMITS.delay, def: 5, step: 0.5 })] },
  'f.random': { kind: 'flow', label: 'Random path', about: 'Picks one way out at random. Bigger weights come up more often.',
    fields: [f('weights', 'weights', 'Weights', { def: [1, 1] })] },
  'f.gm': { kind: 'flow', label: 'Ask the GM', about: 'Asks the GM Go or Skip before carrying on. Top way out = Go.',
    outs: 2, labels: ['go', 'skip'], fields: [f('question', 'text', 'Question', { max: 120, def: 'Carry on?' }), f('timeout', 'num', 'Skip after (seconds, 0 = wait)', { min: 0, max: LIMITS.delay, def: 0 })] },
  'f.gate': { kind: 'flow', label: 'Gate', about: 'Lets a message through only once, once a session, or not again until a cool-down has passed.',
    fields: [f('mode', 'select', 'Let through', { options: { once: 'Once ever', session: 'Once a session', cooldown: 'Then wait (cool-down)' }, def: 'once' }), f('seconds', 'num', 'Cool-down seconds', { min: 1, max: 86400, def: 60 })] },
  'f.wait': { kind: 'flow', label: 'Wait for', about: 'Holds the message until something else happens (a roll, a token in an area, a command…), then carries on with both. Bottom way out = it timed out.',
    outs: 2, labels: ['happened', 'timed out'],
    fields: [f('on', 'select', 'Wait for', { options: WAIT_ON, def: 'roll' }), f('label', 'text', 'Roll label, command or signal', { max: 60, hint: 'Blank = any' }),
      f('zone', 'zone', 'Area (for an area)'), f('door', 'door', 'Door (for a door)'), f('same', 'check', 'Only from the same person', { def: true }),
      f('timeout', 'num', 'Give up after (seconds, 0 = never)', { min: 0, max: 86400, def: 120 })] },

  // ---------- wiring: links between tabs, subflows, errors ----------
  'l.in': { kind: 'wiring', input: false, label: 'Link in', about: 'Starts here when a Link out with the same name sends something, on any tab.', fires: 'link',
    fields: [f('name', 'text', 'Link name', { max: 40, need: true })] },
  'l.out': { kind: 'wiring', label: 'Link out', about: 'Sends the message to every Link in with the same name, on any tab that’s on.', outs: 0,
    fields: [f('name', 'text', 'Link name', { max: 40, need: true })] },
  'f.catch': { kind: 'wiring', input: false, label: 'Catch', about: 'Starts here when a node on this tab goes wrong (a gone handout, a sheet it can’t find). {text} is what went wrong.', fires: 'catch', fields: [] },
  's.in': { kind: 'wiring', input: false, subOnly: true, label: 'Subflow input', about: 'Where a subflow starts when one of its copies gets a message.', fields: [] },
  's.out': { kind: 'wiring', subOnly: true, label: 'Subflow output', about: 'A way out of the subflow: output 1 is the top way out of each copy.', outs: 0,
    fields: [f('port', 'num', 'Output', { min: 1, max: 8, def: 1 })] },
  sub: { kind: 'wiring', label: 'Subflow', about: 'A copy of one of your subflows, with its own settings.',
    fields: [f('sub', 'sub', 'Subflow', { need: true }), f('values', 'params', 'Settings'), f('outs', 'num', 'Ways out', { min: 1, max: 8, def: 1, hidden: true })] },
};

/** Does this kind of node take messages in? Triggers, Link in, Catch and Subflow input don't. */
export const hasInput = (type) => !!NODES[type] && NODES[type].kind !== 'trigger' && NODES[type].input !== false;

export const TRIGGERS = Object.keys(NODES).filter((k) => NODES[k].kind === 'trigger');

// ---------- cleaning ----------
const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const text = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, n);
const okId = (s) => (/^[A-Za-z0-9_-]{1,40}$/.test(String(s ?? '')) ? String(s) : '');
const okRef = (s) => (/^[A-Za-z0-9_:.-]{1,80}$/.test(String(s ?? '')) ? String(s) : ''); // tables: built-in ones are "dnd5e:wild-magic"
const okPath = (s) => (/^[A-Za-z0-9_-]{1,40}(~[A-Za-z0-9_-]{1,40}){0,6}$/.test(String(s ?? '')) ? String(s) : ''); // a flow inside subflows: tab~copy~copy
const rid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
/** A variable or event name: letters, digits, spaces, _ and -, ≤ 40. */
export const cleanName = (s) => String(s ?? '').replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40);

function cleanRules(list, ops) {
  const allowed = RULE_OPS[ops];
  return (Array.isArray(list) ? list : []).slice(0, 8).map((r) => {
    const op = allowed[r?.op] ? r.op : Object.keys(allowed)[0];
    const out = { op };
    if (ops === 'roll' && ['ge', 'le', 'eq', 'between'].includes(op)) out.a = clamp(r.a, -1e6, 1e6, 0);
    if (ops === 'roll' && op === 'between') out.b = clamp(r.b, -1e6, 1e6, out.a);
    if (ops === 'var' && ['eq', 'ne', 'gt', 'lt', 'ge', 'le'].includes(op)) out.value = text(r.value, 200);
    if (ops === 'who' && op === 'name') out.name = text(r.name, 40);
    return out;
  });
}

function cleanField(fd, v) {
  switch (fd.type) {
    case 'text': case 'area': return text(v ?? fd.def ?? '', fd.max || 200);
    case 'num': return clamp(v, fd.min ?? -1e6, fd.max ?? 1e6, fd.def ?? 0);
    case 'select': return Object.hasOwn(fd.options, v) ? v : (fd.def ?? Object.keys(fd.options)[0]);
    case 'check': return v === undefined ? !!fd.def : !!v;
    case 'who': {
      const o = v && typeof v === 'object' ? v : { by: v };
      const by = Object.hasOwn(WHO, o.by) ? o.by : 'any';
      return by === 'name' ? { by, name: text(o.name, 40) } : { by };
    }
    case 'var': case 'event': return cleanName(v);
    case 'rules': return cleanRules(v === undefined ? fd.def : v, fd.ops);
    case 'weights': {
      const w = (Array.isArray(v) ? v : fd.def).slice(0, 8).map((x) => clamp(x, 0, 1000, 1));
      return w.length >= 2 ? w : [1, 1];
    }
    case 'look': return cleanLook(v && typeof v === 'object' ? v : {});
    case 'door': case 'scene': case 'handout': case 'cue': case 'track': case 'zone': case 'npc': case 'clock': case 'sub': case 'request': return okId(v);
    case 'table': return okRef(v);
    case 'params': {
      const out = {};
      for (const [k, x] of Object.entries(v && typeof v === 'object' ? v : {}).slice(0, LIMITS.params)) { const n = cleanName(k); if (n) out[n] = text(x, 200); }
      return out;
    }
    default: return null;
  }
}

/** How many ways out a node has. */
export function outsOf(node) {
  const def = NODES[node?.type];
  if (!def) return 0;
  if ('outs' in def) return def.outs;
  if (node.type === 'sub') return node.cfg?.outs || 1;
  if (def.kind === 'condition') return (node.cfg?.rules?.length || 0) + (node.cfg?.otherwise ? 1 : 0) || 1;
  if (node.type === 'f.random') return node.cfg?.weights?.length || 2;
  return 1;
}

/** The words beside each way out, for the editor. */
export function outLabels(node) {
  const def = NODES[node?.type];
  if (!def) return [];
  if (def.labels) return def.labels;
  const n = outsOf(node);
  if (def.kind === 'condition') {
    const ops = def.fields.find((x) => x.type === 'rules')?.ops;
    const ls = (node.cfg?.rules || []).map((r) => ruleText(r, ops));
    if (node.cfg?.otherwise) ls.push('otherwise');
    return ls;
  }
  if (node.type === 'f.random') return (node.cfg?.weights || []).map((w) => `weight ${w}`);
  return n > 1 ? Array.from({ length: n }, (_, i) => String(i + 1)) : [];
}

export function ruleText(r, ops) {
  const label = RULE_OPS[ops]?.[r.op] || r.op;
  if (ops === 'roll') return r.op === 'between' ? `total ${r.a}–${r.b}` : ['ge', 'le', 'eq'].includes(r.op) ? `${label.replace('Total ', '')} ${r.a}` : label.toLowerCase();
  if (ops === 'var') return 'value' in r ? `${label} ${r.value}` : label;
  if (ops === 'who') return r.op === 'name' ? r.name || '(a name)' : label.toLowerCase();
  return label;
}

/** One node, checked. Throws with what to fix if its type isn't one Lantern knows. */
export function cleanNode(n, { uid = rid } = {}) {
  const def = NODES[n?.type];
  if (!def) throw new Error(`“${text(n?.type, 30) || 'a node'}” isn’t a kind of node Lantern knows`);
  const cfg = {};
  for (const fd of def.fields) cfg[fd.key] = cleanField(fd, n.cfg?.[fd.key]);
  const node = { id: okId(n.id) || uid(), type: n.type, x: Math.round(clamp(n.x, -20000, 20000, 0)), y: Math.round(clamp(n.y, -20000, 20000, 0)), name: text(n.name, 60), cfg, wires: [] };
  const outs = outsOf(node);
  // a subflow copy's ways out are only known once its subflow is (cleanFlows trims them), so keep what came
  const len = !hasInput(n.type) ? 1 : n.type === 'sub' ? Math.max(outs, Math.min(8, Array.isArray(n.wires) ? n.wires.length : 0)) : outs;
  node.wires = Array.from({ length: len }, (_, i) => [...new Set((Array.isArray(n.wires?.[i]) ? n.wires[i] : []).map(okId).filter(Boolean))].slice(0, 20));
  return node;
}

/**
 * One tab of nodes. Wires to nodes that aren't on the tab (or into a trigger) are dropped.
 * A subflow tab (`sub: true`, with `params`: names its copies fill in) has no triggers of its own: it starts at its
 * Subflow input and leaves by its Subflow outputs. Those two only belong on subflow tabs.
 */
export function cleanFlow(fl, opts = {}) {
  const uid = opts.uid || rid;
  const sub = !!fl?.sub;
  const nodes = [];
  const seen = new Set();
  for (const n of (Array.isArray(fl?.nodes) ? fl.nodes : []).slice(0, LIMITS.nodes)) {
    const node = cleanNode(n, { uid });
    const def = NODES[node.type];
    if (sub ? def.kind === 'trigger' || node.type === 'l.in' : def.subOnly) continue;
    if (seen.has(node.id)) node.id = uid();
    seen.add(node.id);
    nodes.push(node);
  }
  const inputs = new Set(nodes.filter((n) => hasInput(n.type)).map((n) => n.id));
  for (const n of nodes) n.wires = n.wires.map((w) => w.filter((id) => inputs.has(id) && id !== n.id));
  const out = { id: okId(fl?.id) || uid(), name: text(fl?.name, 40) || 'Flow', on: fl?.on !== false, ask: !!fl?.ask, nodes };
  if (sub) {
    out.sub = true;
    out.ask = false;
    out.params = [...new Set((Array.isArray(fl.params) ? fl.params : []).map(cleanName).filter(Boolean))].slice(0, LIMITS.params);
    out.about = text(fl.about, 200);
  }
  return out;
}

/** All tabs. Throws if there are too many, so the GM hears about it rather than losing nodes. */
export function cleanFlows(list, opts = {}) {
  const arr = Array.isArray(list) ? list : [];
  if (arr.length > LIMITS.flows) throw new Error(`That’s more than ${LIMITS.flows} flow tabs: join some together first`);
  const total = arr.reduce((s, x) => s + (Array.isArray(x?.nodes) ? x.nodes.length : 0), 0);
  if (total > LIMITS.totalNodes) throw new Error(`That’s more than ${LIMITS.totalNodes} nodes in one campaign`);
  for (const x of arr) if ((x?.nodes?.length || 0) > LIMITS.nodes) throw new Error(`A flow tab holds up to ${LIMITS.nodes} nodes: “${text(x.name, 40)}” has more`);
  const ids = new Set();
  const flows = arr.map((x) => {
    const fl = cleanFlow(x, opts);
    if (ids.has(fl.id)) fl.id = (opts.uid || rid)();
    ids.add(fl.id);
    return fl;
  });
  // a subflow copy points at a subflow tab, and has as many ways out as that subflow's highest output
  const subs = new Map(flows.filter((fl) => fl.sub).map((fl) => [fl.id, fl]));
  for (const fl of flows) {
    for (const n of fl.nodes) {
      if (n.type !== 'sub') continue;
      const s = subs.get(n.cfg.sub);
      if (!s) { n.cfg.sub = ''; continue; }
      n.cfg.outs = subOuts(s);
      n.cfg.values = Object.fromEntries(s.params.map((p) => [p, n.cfg.values[p] ?? '']));
      n.wires = Array.from({ length: n.cfg.outs }, (_, i) => n.wires[i] || []);
    }
  }
  return flows;
}

/** How many ways out a subflow's copies have: its highest Subflow output number. */
export const subOuts = (fl) => Math.max(1, ...fl.nodes.filter((n) => n.type === 's.out').map((n) => n.cfg.port));

const cleanValue = (v) => (typeof v === 'boolean' ? v : typeof v === 'number' && Number.isFinite(v) ? v : text(v, 200));
function cleanVarMap(o) {
  const out = {};
  for (const [k, v] of Object.entries(o && typeof o === 'object' ? o : {}).slice(0, LIMITS.vars)) {
    const n = cleanName(k);
    if (n && v !== null && v !== undefined && v !== '') out[n] = cleanValue(v);
  }
  return out;
}

/** The whole saved state. */
export function cleanLogic(l = {}, opts = {}) {
  const safe = (fn, d) => { try { return fn(); } catch { return d; } };
  const chars = {};
  for (const [who, m] of Object.entries(l?.vars?.chars || {}).slice(0, 200)) { const n = text(who, 40); if (n) chars[n] = cleanVarMap(m); }
  const events = {};
  for (const [k, e] of Object.entries(l?.events || {}).slice(0, LIMITS.events)) {
    const n = cleanName(k);
    if (n) events[n] = { count: Math.round(clamp(e?.count, 0, 1e9, 1)), last: clamp(e?.last, 0, 1e15, 0) };
  }
  return {
    mode: MODES.includes(l?.mode) ? l.mode : 'on',
    flows: safe(() => cleanFlows(l?.flows, opts), []),
    draft: l?.draft ? safe(() => cleanFlows(l.draft, opts), null) : null,
    vars: { campaign: cleanVarMap(l?.vars?.campaign), chars },
    events,
    gates: Object.fromEntries(Object.entries(l?.gates || {}).slice(0, 2000).filter(([k]) => okPath(k)).map(([k, v]) => [k, clamp(v, 0, 1e15, 0)])),
    waits: (Array.isArray(l?.waits) ? l.waits : []).slice(0, LIMITS.waits).filter((w) => w && okPath(w.flow) && okId(w.node)).map((w) => {
      const kind = ['gm', 'delay', 'roll', 'for'].includes(w.kind) ? w.kind : 'delay';
      const out = { id: okId(w.id) || rid(), flow: w.flow, node: w.node, kind, at: clamp(w.at, 0, 1e15, 0),
        until: clamp(w.until, 0, 1e15, 0), question: text(w.question, 160), msg: cleanMsg(w.msg), depth: Math.round(clamp(w.depth, 0, LIMITS.depth, 0)), port: w.port === 1 ? 1 : 0 };
      if (kind === 'roll') { out.request = okId(w.request); out.need = (Array.isArray(w.need) ? w.need : []).map((x) => text(x, 40)).filter(Boolean).slice(0, 30); }
      if (kind === 'for') out.want = cleanWant(w.want);
      return out;
    }),
    session: { started: clamp(l?.session?.started, 0, 1e15, 0), lastSeen: clamp(l?.session?.lastSeen, 0, 1e15, 0) },
    deployedAt: clamp(l?.deployedAt, 0, 1e15, 0),
  };
}

/** What a Wait for node is waiting for. */
export function cleanWant(w = {}) {
  return { on: Object.hasOwn(WAIT_ON, w?.on) ? w.on : 'roll', label: text(w?.label, 60), zone: okId(w?.zone), door: okId(w?.door), who: text(w?.who, 40) };
}
/** Does what just happened answer a Wait for? (kind = the trigger kind that happened) */
export function wantMatches(want, kind, data = {}) {
  if (!want || want.on !== kind) return false;
  if (want.who && String(data.who || '').toLowerCase() !== want.who.toLowerCase()) return false;
  const lab = want.label.toLowerCase();
  switch (kind) {
    case 'roll': return !lab || String(data.roll?.label || '').toLowerCase().includes(lab);
    case 'command': { const c = String(data.command || '').toLowerCase().replace(/^\//, ''); return !lab || c === lab.replace(/^\//, '') || c.startsWith(`${lab.replace(/^\//, '')} `); }
    case 'signal': return !lab || String(data.signal || '').toLowerCase() === lab;
    case 'zone': return (!want.zone || want.zone === data.zone?.id) && data.event === 'enter';
    case 'door': return (!want.door || want.door === data.door?.id) && data.door?.event === 'open';
    case 'down': return true;
    default: return false;
  }
}
/** Does a password match the words that came with the message? */
export function passwordMatches(password, said, match = 'loose') {
  if (!password) return false;
  if (match === 'exact') return String(said ?? '') === password;
  const n = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, '');
  return n(said) === n(password);
}

/** A message, made safe to keep: plain JSON, ≤ 8 KB. */
export function cleanMsg(m) {
  try {
    const json = JSON.stringify(m && typeof m === 'object' ? m : {});
    return json.length > 8000 ? { who: text(m.who, 40), gm: !!m.gm } : JSON.parse(json);
  } catch { return {}; }
}

// ---------- reading a node's settings at run time (pure: the engine and the tests use them) ----------

/** Does the trigger's "who" filter let this person through? */
export function whoMatches(w, msg) {
  const by = w?.by || 'any';
  if (by === 'any') return true;
  if (by === 'gm') return !!msg.gm;
  if (by === 'players') return !msg.gm;
  return !!w.name && String(msg.who || '').toLowerCase() === w.name.toLowerCase();
}

/** Did a roll pass the check it was made against (a sheet roll carries one)? null = no check to go by. */
export function passed(roll) {
  const c = roll?.check;
  if (!c || !Number.isFinite(roll.total)) return null;
  if (['pct', 'under', 'fitd', 'lf'].includes(c.type)) return roll.total <= c.target;
  if (['dc', 'tn', 'ladder', 'beat', 'effect'].includes(c.type)) return roll.total >= c.target;
  if (['succ', 'd20', 'raises'].includes(c.type)) return roll.total >= c.target;
  return null;
}

const asNum = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : NaN);
const truthy = (v) => v === true || (typeof v === 'number' && v !== 0) || (typeof v === 'string' && v !== '' && !/^(no|false|0)$/i.test(v));

export function ruleMatches(r, ops, ctx) {
  if (ops === 'roll') {
    const roll = ctx.roll;
    if (!roll) return false;
    const t = roll.total;
    switch (r.op) {
      case 'ge': return t >= r.a;
      case 'le': return t <= r.a;
      case 'eq': return t === r.a;
      case 'between': return t >= Math.min(r.a, r.b) && t <= Math.max(r.a, r.b);
      case 'pass': return passed(roll) === true;
      case 'fail': return passed(roll) === false;
      case 'crit': return !!roll.crit;
      case 'fumble': return !!roll.fumble;
      default: return false;
    }
  }
  if (ops === 'var') {
    const v = ctx.value;
    const a = asNum(v), b = asNum(r.value);
    switch (r.op) {
      case 'eq': return Number.isFinite(a) && Number.isFinite(b) ? a === b : String(v ?? '').toLowerCase() === String(r.value).toLowerCase();
      case 'ne': return !(Number.isFinite(a) && Number.isFinite(b) ? a === b : String(v ?? '').toLowerCase() === String(r.value).toLowerCase());
      case 'gt': return a > b;
      case 'lt': return a < b;
      case 'ge': return a >= b;
      case 'le': return a <= b;
      case 'yes': return truthy(v);
      case 'no': return !truthy(v);
      case 'empty': return v === undefined || v === null || v === '';
      default: return false;
    }
  }
  if (ops === 'who') {
    if (r.op === 'gm') return !!ctx.gm;
    if (r.op === 'player') return !ctx.gm;
    return !!r.name && String(ctx.who || '').toLowerCase() === r.name.toLowerCase();
  }
  return false;
}

/** Which way out a switch-style condition takes, or -1 for none. Node-RED's Switch "stop at first match". */
export function switchOut(node, ctx) {
  const ops = NODES[node.type].fields.find((x) => x.type === 'rules')?.ops;
  const rules = node.cfg.rules || [];
  const i = rules.findIndex((r) => ruleMatches(r, ops, ctx));
  if (i >= 0) return i;
  return node.cfg.otherwise ? rules.length : -1;
}

/** Pick a way out by weight, with a number from 0 to 1. */
export function pickWeighted(weights, r) {
  const total = weights.reduce((s, w) => s + w, 0);
  if (total <= 0) return Math.min(weights.length - 1, Math.floor(r * weights.length));
  let x = r * total;
  for (let i = 0; i < weights.length; i++) { x -= weights[i]; if (x < 0) return i; }
  return weights.length - 1;
}

/** Fill in {who}, {total}, {text} and {var:name} from the message and the variables. */
export function fillText(s, msg = {}, getVar = () => undefined) {
  return String(s || '').replace(/\{(who|total|text|label|scene|zone|token|var:[^{}]{1,40})\}/g, (all, k) => {
    if (k === 'who') return msg.who ?? '';
    if (k === 'zone') return msg.zone?.name ?? '';
    if (k === 'token') return msg.token?.label ?? '';
    if (k === 'total') return msg.roll?.total ?? '';
    if (k === 'label') return msg.roll?.label ?? '';
    if (k === 'text') return msg.text ?? '';
    if (k === 'scene') return msg.scene?.name ?? '';
    const v = getVar(cleanName(k.slice(4)));
    return v === undefined || v === null ? '' : String(v);
  });
}

/** The new value of a variable after a Set variable node. */
export function applyVar(old, op, value) {
  switch (op) {
    case 'set': { const n = asNum(value); return Number.isFinite(n) ? n : text(value, 200); }
    case 'add': {
      const a = asNum(old), b = asNum(value);
      if (Number.isFinite(b)) return (Number.isFinite(a) ? a : 0) + b;
      return text(`${old ?? ''}${value ?? ''}`, 200);
    }
    case 'yes': return true;
    case 'no': return false;
    case 'toggle': return !truthy(old);
    case 'clear': return undefined;
    default: return old;
  }
}

/** Settings a node needs before it can do anything (shown on the node, skipped at run time). */
export function missingOf(node) {
  const def = NODES[node?.type];
  if (!def) return [];
  const out = def.fields.filter((fd) => fd.need && (node.cfg?.[fd.key] === '' || node.cfg?.[fd.key] == null)).map((fd) => fd.label);
  const c = node.cfg || {};
  if (node.type === 'a.audio' && CUE_ACTIONS[c.act]?.track && !c.track) out.push('Track'); // play / switch on needs a track
  if ((node.type === 'a.token' && c.act === 'move') || (node.type === 'a.fx' && c.at === 'zone') || (node.type === 'f.wait' && c.on === 'zone' && false)) { if (!c.zone) out.push('Area'); }
  if ((node.type === 'a.token' && c.which === 'name' && !c.name) || (node.type === 'a.request' && c.to === 'name' && !c.name)) out.push('Name');
  if (['c.attr', 'c.item', 'a.sheet'].includes(node.type) && c.whose === 'name' && !c.char) out.push('Character name');
  if (node.type === 'a.sheet' && ['add', 'set'].includes(c.act) && !c.field) out.push('Value');
  return out;
}

/** A short line saying what a node is set to, drawn on the node. */
export function summaryOf(node, names = {}) {
  const c = node.cfg || {};
  const nm = (kind, id) => (id ? names[kind]?.[id] || '(gone)' : '');
  const whoText = (w) => (w?.by === 'name' ? w.name : w?.by && w.by !== 'any' ? WHO[w.by].toLowerCase() : '');
  switch (node.type) {
    case 't.roll': return [c.label && `“${c.label}”`, whoText(c.who), c.source !== 'any' && NODES['t.roll'].fields[2].options[c.source].toLowerCase()].filter(Boolean).join(' · ');
    case 't.door': return [nm('door', c.door) || 'pick a door', NODES['t.door'].fields[1].options[c.event].toLowerCase()].join(' · ');
    case 't.timer': return c.mode === 'every' ? `every ${c.minutes} min` : `${c.minutes} min after it begins`;
    case 't.scene': return nm('scene', c.scene) || 'any scene';
    case 't.command': return c.command ? `/${c.command}` : 'type a command';
    case 't.button': return c.label;
    case 'c.var': return `${c.scope === 'char' ? 'their ' : ''}${c.name || '?'}`;
    case 'c.chance': return `${c.percent}%`;
    case 'c.event': return c.event ? `${c.event}${c.when === 'session' ? ' (this session)' : ''}` : 'pick an event';
    case 'a.audio': return `${AUDIO_ACTS[c.act]}${CUE_ACTIONS[c.act]?.track ? `: ${nm('track', c.track) || 'pick a track'}` : ''}`;
    case 'a.lights': return c.act === 'lights.look' ? `${c.look?.color} ${c.look?.bri}% ${FX[c.look?.fx] || ''}` : LIGHT_ACTS[c.act];
    case 'a.chat': return c.text.length > 40 ? `${c.text.slice(0, 38)}…` : c.text;
    case 'a.handout': return nm('handout', c.handout) || 'pick a handout';
    case 'a.scene': return nm('scene', c.scene) || 'pick a scene';
    case 'a.door': return `${NODES['a.door'].fields[1].options[c.act]}: ${nm('door', c.door) || 'pick a door'}`;
    case 'a.var': return `${c.name || '?'} ${{ set: '=', add: '+=' }[c.op] || ''} ${['set', 'add'].includes(c.op) ? c.value : NODES['a.var'].fields[2].options[c.op].toLowerCase()}`.trim();
    case 'a.event': return c.event || 'name the event';
    case 'a.cue': return nm('cue', c.cue) || 'pick a cue';
    case 'a.connect': return `${nm('request', c.request) || 'pick a request'}${c.save ? ` → ${c.save}` : ''}`;
    case 't.connect': return [c.source !== 'any' && NODES['t.connect'].fields[0].options[c.source].toLowerCase(), c.match && `“${c.match}”`].filter(Boolean).join(' · ');
    case 'a.debug': return c.note;
    case 'f.delay': return `${c.seconds} s`;
    case 'f.gm': return c.question;
    case 't.zone': return [nm('zone', c.zone) || 'pick an area', NODES['t.zone'].fields[1].options[c.event].toLowerCase(), c.tokens !== 'any' && TOKENS[c.tokens].toLowerCase(), c.name && `“${c.name}”`].filter(Boolean).join(' · ');
    case 't.down': return [NODES['t.down'].fields[0].options[c.event].replace(/ \(.*\)/, '').toLowerCase(), c.tokens !== 'any' && NODES['t.down'].fields[1].options[c.tokens].toLowerCase()].filter(Boolean).join(' · ');
    case 't.signal': return c.name ? `“${c.name}”` : 'name the signal';
    case 'c.attr': return `${c.whose === 'name' ? `${c.char || '?'}’s` : 'their'} ${c.field || '?'}`;
    case 'c.item': return `${c.whose === 'name' ? `${c.char || '?'} has` : 'has'} ${c.item || '?'}`;
    case 'c.password': return c.password ? '••••••' : 'set the password';
    case 'a.spawn': return `${c.count} × ${nm('npc', c.npc) || 'pick an NPC'} in ${nm('zone', c.zone) || 'an area'}`;
    case 'a.token': return `${NODES['a.token'].fields[2].options[c.act].replace(/ .*/, '')} ${c.which === 'name' ? c.name || '?' : 'that token'}${c.act === 'move' ? ` to ${nm('zone', c.zone) || 'an area'}` : ''}`;
    case 'a.fx': return `${FX_KINDS[c.kind]?.replace(/ \(.*\)/, '') || c.kind}${c.at === 'zone' ? ` in ${nm('zone', c.zone) || 'an area'}` : ' on the token'}`;
    case 'a.clock': return `${nm('clock', c.clock) || 'pick a clock'}: ${{ add: `+${c.n}`, take: `−${c.n}`, set: `= ${c.n}`, fill: 'full', empty: 'empty' }[c.act]}`;
    case 'a.table': return nm('table', c.table) || 'pick a table';
    case 'a.sheet': return ['give', 'take'].includes(c.act) ? `${c.act} ${c.value || '?'}` : `${c.field || '?'} ${c.act === 'add' ? (String(c.value).startsWith('-') ? c.value : `+${c.value}`) : `= ${c.value}`}`;
    case 'a.request': return `${c.label}${c.dice ? ` (${c.dice})` : ''}${c.to === 'all' ? ' · everyone' : c.to === 'name' ? ` · ${c.name || '?'}` : ''}`;
    case 'a.reply': return `${c.unlock ? '🔓 ' : ''}${(c.text || '').slice(0, 36)}`;
    case 'f.wait': return `${WAIT_ON[c.on].toLowerCase()}${c.label ? ` “${c.label}”` : ''}${c.timeout ? ` · ${c.timeout} s` : ''}`;
    case 'l.in': case 'l.out': return c.name ? `“${c.name}”` : 'name the link';
    case 's.out': return `output ${c.port}`;
    case 'sub': return nm('sub', c.sub) || 'pick a subflow';
    case 'f.gate': return c.mode === 'cooldown' ? `cool-down ${c.seconds} s` : NODES['f.gate'].fields[0].options[c.mode].toLowerCase();
    default: return '';
  }
}

/** What turning a flow on would let it do, in plain words (shown before an imported flow is switched on). */
export function powersOf(flows) {
  const types = new Set((flows || []).flatMap((fl) => fl.nodes.map((n) => n.type)));
  const say = { 'a.audio': 'plays audio', 'a.lights': 'changes the lights and screens', 'a.chat': 'posts to chat', 'a.handout': 'shows handouts',
    'a.scene': 'moves players between scenes', 'a.door': 'locks and opens doors', 'a.cue': 'runs your cues', 'a.connect': 'sends your Connect requests (Home Assistant, web, MQTT)', 't.connect': 'listens for webhooks and MQTT messages', 't.command': 'listens for chat commands from players',
    'a.spawn': 'adds NPC tokens', 'a.token': 'shows, hides, moves and removes tokens', 'a.fx': 'puts effects on the map', 'a.clock': 'changes progress clocks',
    'a.sheet': 'changes character sheets', 'a.request': 'asks players to roll', 't.signal': 'listens for signals from props and gadgets' };
  return Object.entries(say).filter(([k]) => types.has(k)).map(([, v]) => v);
}
