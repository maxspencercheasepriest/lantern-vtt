// Lantern Connect: the GM's integrations page. Pure parts, shared by the server (connect.js at the root), the
// browser (public/js/connect.js) and the tests.
//
//   connection: { id, kind 'ha' | 'web' | 'mqtt', name, url (the base address), auth 'bearer' | 'header' | 'user' | 'none',
//                 header (the header's name for 'header'), allowLocks (Home Assistant: lock and alarm services),
//                 by (the GM who made it), hasSecret } — the secret itself is kept apart (encrypted, never sent out)
//                 MQTT: url mqtt:// mqtts:// ws:// wss://, user (with auth 'user'; the password is the secret),
//                 topics (filters Connect listens to: each message is an `mqtt` event)
//   request on an MQTT connection: path = the topic it publishes to, retain; the body is JSON or plain text
//   broker:     { on, key } Lantern's own MQTT endpoint (wss://<server>/mqtt) for this game: user = the game,
//                 password = key; topics lantern/<game>/<event type> out, lantern/<game>/in/… in
//   request:    { id, name, connection, method, path, body (JSON text with {{blanks}}), on: [subscription…], enabled }
//   subscription: { type (an event type), field (a blank's path, or ''), op, value }
//   hook:       { id (the secret part of its address), name, enabled, action: { kind, text, ref } }
//
// Nothing here runs code: blanks are looked up by path and dropped into JSON as values.

export const KINDS = {
  ha: { label: 'Home Assistant', blurb: 'Your Home Assistant: turn on scenes, run scripts, fire events for its automations.', auth: 'bearer', url: 'http://homeassistant.local:8123' },
  web: { label: 'Web address', blurb: 'Any web address that takes JSON: Node-RED, a Discord webhook, your own gadget.', auth: 'none', url: 'https://' },
  mqtt: { label: 'MQTT broker', blurb: 'An MQTT broker on the internet (Mosquitto, EMQX, HiveMQ Cloud): publish to topics, and listen to topics.', auth: 'user', url: 'mqtts://' },
};
export const METHODS = ['POST', 'GET', 'PUT', 'PATCH', 'DELETE'];
export const AUTHS = { bearer: 'Bearer token (Authorization header)', header: 'A header of its own', user: 'User name and password', none: 'No key' };
const AUTHS_FOR = { ha: ['bearer', 'header', 'none'], web: ['bearer', 'header', 'none'], mqtt: ['user', 'none'] };

// what a request can listen for: the device API's events (only what every player can see), plus Connect's own
export const EVENTS = {
  roll: 'A public roll',
  scene: 'The players move to a scene',
  combat: 'Combat changes (start, next turn, end)',
  party: 'The party’s health changes',
  players: 'Someone joins or leaves',
  handout: 'A handout is shown',
  cue: 'A cue runs',
  mood: 'The screen glow changes',
  flash: 'A flash (lightning, a gunshot)',
  clocks: 'A progress clock changes',
  webhook: 'One of your incoming webhooks is called',
  mqtt: 'A message arrives on an MQTT topic you listen to',
};
export const OPS = { any: 'always', eq: 'is', ne: 'isn’t', gt: 'is above', lt: 'is below', has: 'contains', yes: 'is true', no: 'is false' };

// the blanks the page offers for each event (any path into the event works; these are the useful ones)
export const BLANKS = {
  any: ['type', 'game', 'title', 'at'],
  roll: ['roll.who', 'roll.label', 'roll.total', 'roll.expr', 'roll.crit', 'roll.fumble', 'roll.natural', 'roll.source'],
  scene: ['scene.name', 'scene.slug', 'scene.id'],
  combat: ['combat.active', 'combat.round', 'combat.turn'],
  party: ['party'],
  players: ['players'],
  handout: ['handout.caption', 'handout.image'],
  cue: ['cue.name', 'name'],
  mood: ['mood.color', 'mood.bri', 'mood.fx'],
  flash: ['color'],
  clocks: ['clocks'],
  webhook: ['hook', 'data'],
  mqtt: ['topic', 'text', 'data', 'connection'],
  logic: ['who', 'roll.total', 'roll.label', 'text', 'trigger'],
};

// Home Assistant services hidden unless the GM ticks a box (HA's docs warn against locks and alarms from webhooks)
export const RISKY_DOMAINS = ['lock', 'alarm_control_panel'];

export const LIMITS = { topics: 5, topic: 200, brokerClients: 5, mqttPayload: 64 * 1024, connections: 20, requests: 60, hooks: 20, subs: 6, body: 8000, path: 400, log: 200, logDays: 7, answer: 64 * 1024, timeout: 5000, perSecond: 20, hookRate: 30 };

const text = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const okId = (s) => (/^[a-z0-9]{4,40}$/i.test(String(s || '')) ? String(s) : null);
const rid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);

/** A base address the GM typed: http(s), no user:password, no #, trailing slash dropped. Throws with what to fix. */
export function cleanBase(raw, kind = 'web') {
  const s = text(raw, 300);
  const mq = kind === 'mqtt';
  if (!s) throw new Error(mq ? 'Type the broker’s address, e.g. mqtts://broker.example.com:8883' : 'Type the address, e.g. http://homeassistant.local:8123');
  let u;
  try { u = new URL(s); } catch { throw new Error(mq ? `“${s.slice(0, 60)}” isn’t a broker address: it starts with mqtt://, mqtts://, ws:// or wss://` : `“${s.slice(0, 60)}” isn’t a web address: it starts with http:// or https://`); }
  if (mq ? !/^(mqtts?|wss?):$/.test(u.protocol) : !/^https?:$/.test(u.protocol)) throw new Error(mq ? 'Broker addresses start with mqtt://, mqtts://, ws:// or wss://' : 'Addresses start with http:// or https://');
  if (mq && !u.hostname) throw new Error('Put the broker’s name or address after the ://');
  if (u.username || u.password) throw new Error('Leave the user and password out of the address: put the key in the key box');
  u.hash = '';
  return u.toString().replace(/\/+$/, '');
}

export function cleanConnection(c = {}, old = {}) {
  const kind = KINDS[old.kind] ? old.kind : KINDS[c.kind] ? c.kind : 'web'; // a connection keeps its kind
  const want = c.auth ?? old.auth;
  const auth = AUTHS_FOR[kind].includes(want) ? want : KINDS[kind].auth;
  const out = {
    id: okId(old.id) || okId(c.id) || rid(),
    kind,
    name: text(c.name ?? old.name, 60) || KINDS[kind].label,
    url: cleanBase(c.url ?? old.url, kind),
    auth,
    header: auth === 'header' ? (/^[A-Za-z0-9-]{1,60}$/.test(String(c.header ?? old.header ?? '')) ? String(c.header ?? old.header) : 'X-Api-Key') : '',
    allowLocks: kind === 'ha' && !!(c.allowLocks ?? old.allowLocks),
    by: text(old.by || c.by, 60),
  };
  if (kind === 'mqtt') {
    out.user = auth === 'user' ? text(c.user ?? old.user, 100) : '';
    const raw = c.topics ?? old.topics;
    const list = (Array.isArray(raw) ? raw : String(raw || '').split(/[\n,]+/)).map((t) => String(t).trim()).filter(Boolean);
    out.topics = [...new Set(list.map((t) => cleanTopic(t, { filter: true })))].slice(0, LIMITS.topics);
  }
  return out;
}

/** An MQTT topic (or, with `filter`, a topic filter with + and #). Throws with what to fix. */
export function cleanTopic(raw, { filter = false } = {}) {
  const t = String(raw ?? '').trim();
  if (!t) throw new Error('Type the topic, e.g. lantern/rolls');
  if (t.length > LIMITS.topic) throw new Error(`Topics are at most ${LIMITS.topic} letters`);
  if (/[\u0000-\u001f]/.test(t)) throw new Error('A topic can’t have line breaks in it');
  if (t.startsWith('$')) throw new Error('Topics starting with $ belong to the broker');
  if (!filter && /[+#]/.test(t)) throw new Error('A topic you publish to can’t have + or # in it (those are for listening)');
  if (filter) {
    const parts = t.split('/');
    parts.forEach((p, i) => {
      if (p.includes('#') && (p !== '#' || i !== parts.length - 1)) throw new Error('# goes on its own at the end, e.g. home/#');
      if (p.includes('+') && p !== '+') throw new Error('+ stands for one whole level, e.g. home/+/state');
    });
    if (t === '#') throw new Error('Listening to every topic (#) is too much: narrow it, e.g. lantern/#');
  }
  return t;
}

/** Does a topic match a filter (with + and #)? */
export function topicMatches(filter, topic) {
  const f = String(filter).split('/');
  const t = String(topic).split('/');
  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return true;
    if (i >= t.length) return false;
    if (f[i] !== '+' && f[i] !== t[i]) return false;
  }
  return f.length === t.length;
}

/** What an MQTT message turns into: the event's `text`, and `data` if it's JSON. */
export function mqttEvent(topic, payload, connection = '') {
  const textOf = typeof Buffer !== 'undefined' && Buffer.isBuffer(payload) ? payload.toString('utf8') : String(payload ?? '');
  let data = null;
  try { data = JSON.parse(textOf); } catch { /* plain text */ }
  return { type: 'mqtt', topic: String(topic), connection, text: textOf.slice(0, 4000), data };
}

/** The bytes an MQTT request publishes for an event: JSON bodies are filled like a web request's; other text
 *  has its blanks filled as text (e.g. ON, or {{roll.total}}); no body = the whole event as JSON. */
export function mqttPayload(body, ev) {
  const b = String(body || '');
  if (!b.trim()) return JSON.stringify(ev);
  if (/^\s*[[{"]/.test(b) || /^\s*\{\{[^}]*\}\}\s*$/.test(b)) {
    try { return JSON.stringify(fillBody(b, ev)); } catch { /* not JSON after all: send it as text */ }
  }
  return fillText(b, ev);
}

export function cleanSub(s = {}) {
  const type = EVENTS[s.type] ? s.type : null;
  if (!type) return null;
  const op = OPS[s.op] ? s.op : 'any';
  const field = op === 'any' ? '' : cleanPath(s.field);
  return { type, field, op: field ? op : 'any', value: ['any', 'yes', 'no'].includes(op) ? '' : text(s.value, 120) };
}

const cleanPath = (p) => (/^[A-Za-z_][\w]*(\.[\w]+){0,5}$/.test(String(p || '')) ? String(p) : '');

/** A request: throws with what to fix (a body that isn't JSON once its blanks are filled, a path that isn't a path). */
export function cleanRequest(r = {}, old = {}, connections = []) {
  const method = METHODS.includes(String(r.method || '').toUpperCase()) ? String(r.method).toUpperCase() : 'POST';
  const connection = okId(r.connection) && connections.some((c) => c.id === r.connection) ? r.connection : connections[0]?.id || '';
  if (!connection) throw new Error('Add a connection first (Connections tab)');
  const mq = connections.find((c) => c.id === connection)?.kind === 'mqtt';
  const path = mq ? cleanTopic(r.path ?? old.path) : text(r.path ?? old.path, LIMITS.path);
  if (!mq && path && !path.startsWith('/') && !path.startsWith('?')) throw new Error('The path starts with / (e.g. /api/events/lantern_roll), or leave it empty');
  const body = String(r.body ?? old.body ?? '').slice(0, LIMITS.body);
  if (!mq && body.trim() && method !== 'GET') {
    try { fillBody(body, sampleEvent('roll')); } catch (e) { throw new Error(`The JSON body doesn’t work: ${e.message}`); }
  }
  return {
    id: okId(old.id) || okId(r.id) || rid(),
    name: text(r.name ?? old.name, 60) || 'Request',
    connection, method: mq ? 'PUBLISH' : method, path,
    body: !mq && method === 'GET' ? '' : body,
    ...(mq && { retain: !!(r.retain ?? old.retain) }),
    on: (Array.isArray(r.on) ? r.on : []).map(cleanSub).filter(Boolean).slice(0, LIMITS.subs),
    enabled: r.enabled !== false,
  };
}

export const HOOK_ACTIONS = {
  none: 'Nothing (just log it; requests and cues can listen for it)',
  chat: 'Post to chat',
  gmchat: 'Post to chat for the GM only',
  cue: 'Run a cue',
  handout: 'Show a handout',
  scene: 'Move the players to a scene',
};

export function cleanHook(h = {}, old = {}) {
  const kind = HOOK_ACTIONS[h.action?.kind] ? h.action.kind : 'none';
  return {
    id: /^[a-f0-9]{32}$/.test(String(old.id || '')) ? old.id : /^[a-f0-9]{32}$/.test(String(h.id || '')) ? h.id : '',
    name: text(h.name ?? old.name, 60) || 'Webhook',
    enabled: h.enabled !== false,
    action: { kind, text: ['chat', 'gmchat'].includes(kind) ? text(h.action?.text, 400) || '{{hook}}: {{data}}' : '', ref: ['cue', 'handout', 'scene'].includes(kind) ? text(h.action?.ref, 40) : '' },
  };
}

/** The whole room.connect, safe (secrets are kept apart, in room.connect.secrets, and never pass through here). */
export function cleanConnect(raw = {}) {
  const connections = [];
  for (const c of Array.isArray(raw.connections) ? raw.connections : []) {
    try { connections.push(cleanConnection(c, c)); } catch { /* a broken address is dropped */ }
    if (connections.length >= LIMITS.connections) break;
  }
  const requests = [];
  for (const r of Array.isArray(raw.requests) ? raw.requests : []) {
    if (!connections.some((c) => c.id === r.connection)) continue;
    try { requests.push(cleanRequest(r, r, connections)); } catch { /* skipped */ }
    if (requests.length >= LIMITS.requests) break;
  }
  const hooks = (Array.isArray(raw.hooks) ? raw.hooks : []).map((h) => cleanHook(h, h)).filter((h) => h.id).slice(0, LIMITS.hooks);
  const broker = { on: !!raw.broker?.on, key: /^[a-f0-9]{32}$/.test(String(raw.broker?.key || '')) ? raw.broker.key : '' };
  const secrets = {};
  for (const c of connections) if (typeof raw.secrets?.[c.id] === 'string' && raw.secrets[c.id].length < 4000) secrets[c.id] = raw.secrets[c.id];
  const now = Date.now();
  const log = (Array.isArray(raw.log) ? raw.log : []).filter((l) => l && now - (l.at || 0) < LIMITS.logDays * 864e5).slice(-LIMITS.log);
  return { connections, requests, hooks, secrets, log, broker };
}

// ---------- blanks ----------
/** The value at a path like 'roll.total' (own properties only). */
export function valueAt(obj, path) {
  let v = obj;
  for (const k of String(path).split('.')) {
    if (v == null || typeof v !== 'object' || !Object.prototype.hasOwnProperty.call(v, k)) return undefined;
    v = v[k];
  }
  return v;
}

const BLANK = /\{\{\s*([A-Za-z_][\w]*(?:\.[\w]+)*)\s*\}\}/g;
const asText = (v) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

/** Blanks in plain text (a path, a chat line): each becomes text. `enc` = encodeURIComponent for paths. */
export function fillText(s, ev, enc = (x) => x) {
  return String(s || '').replace(BLANK, (_, p) => enc(asText(valueAt(ev, p))));
}

/** A JSON body with blanks → the parsed value. Inside a "string" a blank becomes text; on its own it becomes the value
 *  itself (a number stays a number, an object stays an object, a missing one is null). Throws if it isn't JSON. */
export function fillBody(s, ev) {
  const src = String(s || '');
  if (!src.trim()) return undefined;
  let out = '';
  let inStr = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{' && src[i + 1] === '{') {
      BLANK.lastIndex = i;
      const m = BLANK.exec(src);
      if (m && m.index === i) {
        const v = valueAt(ev, m[1]);
        out += inStr ? JSON.stringify(asText(v)).slice(1, -1) : JSON.stringify(v === undefined ? null : v);
        i += m[0].length - 1;
        continue;
      }
    }
    if (inStr && ch === '\\') { out += ch + (src[i + 1] ?? ''); i++; continue; }
    if (ch === '"') inStr = !inStr;
    out += ch;
  }
  return JSON.parse(out);
}

/** Does an event match a subscription? */
export function matches(sub, ev) {
  if (!sub || sub.type !== ev?.type) return false;
  if (!sub.field || sub.op === 'any') return true;
  const v = valueAt(ev, sub.field);
  const n = Number(sub.value);
  switch (sub.op) {
    case 'eq': return asText(v).toLowerCase() === sub.value.toLowerCase();
    case 'ne': return asText(v).toLowerCase() !== sub.value.toLowerCase();
    case 'gt': return Number.isFinite(Number(v)) && Number(v) > n;
    case 'lt': return Number.isFinite(Number(v)) && Number(v) < n;
    case 'has': return asText(v).toLowerCase().includes(sub.value.toLowerCase());
    case 'yes': return !!v;
    case 'no': return !v;
    default: return false;
  }
}

export const slugOf = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s-]+/g, '_').slice(0, 60);

/** A made-up event of a type, for Send test and for checking a body. */
export function sampleEvent(type = 'roll') {
  const base = { type, at: Date.now(), game: 'my-game', title: 'My game' };
  const extra = {
    roll: { roll: { who: 'Portia', label: 'Attack', expr: '1d20+5', total: 25, successes: false, crit: true, fumble: false, natural: 20, source: 'digital' } },
    scene: { scene: { id: 'abc123', name: 'The Old Mill', slug: 'the_old_mill' } },
    combat: { combat: { active: true, round: 2, turn: 'Portia', order: [] } },
    party: { party: [{ name: 'Portia', owners: ['Portia'], hp: { cur: 7, max: 12 } }] },
    players: { players: [{ name: 'Flick', gm: true }, { name: 'Portia', gm: false }] },
    handout: { handout: { caption: 'The diary', image: '/uploads/diary.jpg' } },
    cue: { name: 'Combat!', cue: { name: 'Combat!' } },
    mood: { mood: { color: '#d81e1e', bri: 85, fx: 'none' } },
    flash: { color: '#ffffff' },
    clocks: { clocks: [{ name: 'Alarm', filled: 3, size: 6 }] },
    webhook: { hook: 'Doorbell', data: { pressed: true } },
    mqtt: { topic: 'home/doorbell', connection: 'My broker', text: '{"pressed":true}', data: { pressed: true } },
    logic: { who: 'Portia', gm: false, trigger: 'Dice rolled', roll: { label: 'Attack', total: 25 }, text: '' },
  };
  return { ...base, ...(extra[type] || {}) };
}

// ---------- network guard ----------
/** Is this IP address one that only reaches the hosting computer or its local network? */
export function isPrivateAddress(ip) {
  let s = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '');
  const v4in6 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4in6) s = v4in6[1];
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);
  if (m) {
    const [a, b] = [+m[1], +m[2]];
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (!s.includes(':')) return true; // not an address we understand: treat as local
  return s === '::' || s === '::1' || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || /^ff/.test(s) || /^64:ff9b:/.test(s) || /^::ffff:/.test(s);
}

// ---------- Home Assistant ----------
/** HA's /api/services answer → [{id 'light.turn_on', domain, name}] without risky domains unless allowed. */
export function haServices(list, allowLocks = false) {
  const out = [];
  for (const d of Array.isArray(list) ? list : []) {
    const domain = String(d?.domain || '');
    if (!/^[a-z0-9_]+$/.test(domain) || (!allowLocks && RISKY_DOMAINS.includes(domain))) continue;
    for (const s of Object.keys(d.services || {})) if (/^[a-z0-9_]+$/.test(s)) out.push({ id: `${domain}.${s}`, domain, name: text(d.services[s]?.name, 80) || s });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id)).slice(0, 2000);
}

/** HA's /api/states answer → [{id 'light.lounge', name}] without risky domains unless allowed. */
export function haEntities(list, allowLocks = false) {
  return (Array.isArray(list) ? list : []).map((e) => ({ id: String(e?.entity_id || ''), name: text(e?.attributes?.friendly_name, 80), state: text(e?.state, 40) }))
    .filter((e) => /^[a-z0-9_]+\.[a-z0-9_]+$/.test(e.id) && (allowLocks || !RISKY_DOMAINS.includes(e.id.split('.')[0])))
    .sort((a, b) => a.id.localeCompare(b.id)).slice(0, 3000);
}

/** Is this request a call to a risky HA service on a connection that hasn't allowed them? */
export function riskyCall(conn, req) {
  if (conn?.kind !== 'ha' || conn.allowLocks) return false;
  const m = /^\/api\/services\/([a-z0-9_]+)\//.exec(req?.path || '');
  return !!m && RISKY_DOMAINS.includes(m[1]);
}

// ---------- ready-made requests ----------
// `needs`: what the GM fills in after picking (shown above the editor). All our own; none call an AI service.
export const TEMPLATES = [
  {
    id: 'ha-event-roll', kind: 'ha', name: 'Tell Home Assistant about every roll',
    about: 'Fires a lantern_roll event in Home Assistant on every public roll, so you build the rest in HA’s own automation editor (trigger: Event, type lantern_roll).',
    request: { name: 'HA: every roll', method: 'POST', path: '/api/events/lantern_roll', on: [{ type: 'roll' }],
      body: '{\n  "who": "{{roll.who}}",\n  "label": "{{roll.label}}",\n  "total": {{roll.total}},\n  "crit": {{roll.crit}},\n  "fumble": {{roll.fumble}},\n  "game": "{{game}}"\n}' },
  },
  {
    id: 'ha-scene-follows', kind: 'ha', name: 'Home Assistant scene follows the map',
    about: 'When the players move to a map, turns on the HA scene of the same name: “The Old Mill” → scene.lantern_the_old_mill. Make those scenes in HA.',
    request: { name: 'HA: scene follows the map', method: 'POST', path: '/api/services/scene/turn_on', on: [{ type: 'scene' }],
      body: '{ "entity_id": "scene.lantern_{{scene.slug}}" }' },
  },
  {
    id: 'ha-crit-flash', kind: 'ha', name: 'Critical hits flash a light',
    about: 'A natural 20 or a critical flashes one light. Pick the light in the body (Home Assistant ▸ pick a light).',
    request: { name: 'HA: crit flash', method: 'POST', path: '/api/services/light/turn_on', on: [{ type: 'roll', field: 'roll.crit', op: 'yes' }],
      body: '{ "entity_id": "light.CHANGE_ME", "flash": "short" }' },
  },
  {
    id: 'ha-combat-lights', kind: 'ha', name: 'Combat turns a light red',
    about: 'When combat starts, sets one light red. Pick the light in the body.',
    request: { name: 'HA: combat lights', method: 'POST', path: '/api/services/light/turn_on', on: [{ type: 'combat', field: 'combat.active', op: 'yes' }],
      body: '{ "entity_id": "light.CHANGE_ME", "rgb_color": [216, 30, 30], "brightness_pct": 80 }' },
  },
  {
    id: 'web-discord', kind: 'web', name: 'Post rolls to a Discord channel',
    about: 'Make a webhook in Discord (channel ▸ Edit ▸ Integrations ▸ Webhooks), and use its address as a Web address connection. Mentions are switched off.',
    request: { name: 'Discord: rolls', method: 'POST', path: '', on: [{ type: 'roll' }],
      body: '{\n  "content": "🎲 {{roll.who}} rolled {{roll.label}}: **{{roll.total}}**",\n  "allowed_mentions": { "parse": [] }\n}' },
  },
  {
    id: 'mqtt-rolls', kind: 'mqtt', name: 'Publish rolls to MQTT',
    about: 'Publishes each public roll as JSON to lantern/<your game>/roll on your broker, for Home Assistant, Node-RED or anything else that speaks MQTT.',
    request: { name: 'MQTT: rolls', path: 'lantern/{{game}}/roll', on: [{ type: 'roll' }],
      body: '{ "who": "{{roll.who}}", "label": "{{roll.label}}", "total": {{roll.total}}, "crit": {{roll.crit}}, "fumble": {{roll.fumble}} }' },
  },
  {
    id: 'mqtt-scene', kind: 'mqtt', name: 'Keep the map’s name on an MQTT topic',
    about: 'Publishes the map’s name to lantern/<your game>/scene, kept by the broker (retained), so whatever listens always knows where the party is.',
    request: { name: 'MQTT: scene', path: 'lantern/{{game}}/scene', retain: true, on: [{ type: 'scene' }], body: '{{scene.name}}' },
  },
  {
    id: 'web-everything', kind: 'web', name: 'Send every event (Node-RED)',
    about: 'Posts each event as it happens, untouched, for Node-RED or your own code.',
    request: { name: 'Every event', method: 'POST', path: '', on: Object.keys(EVENTS).filter((t) => t !== 'webhook').slice(0, 6).map((type) => ({ type })), body: '' },
  },
];

// ---------- .lantern-connect files (and the marketplace's Connect templates) ----------
// { lantern: 'connect', version: 1, name, about, connections: [{ ref, kind, name, url, auth, header, user, topics,
//   allowLocks }], requests: [{ …request, connection: ref }], hooks: [{ name, enabled, action }] }
// Never any keys or passwords, and never a webhook's secret address: whoever opens it types their own keys, and
// each webhook gets a new address.
export const BUNDLE_LIMITS = { connections: 10, requests: 30, hooks: 10, size: 200 * 1024 };

/** This game's Connect (or the parts named) as a file's contents. */
export function makeBundle(cx, { name = '', about = '', requests = null, hooks = null } = {}) {
  const reqs = (cx.requests || []).filter((r) => !requests || requests.includes(r.id));
  const used = new Set(reqs.map((r) => r.connection));
  const conns = (cx.connections || []).filter((c) => used.has(c.id) || (!requests && !hooks));
  const ref = (id) => `c${conns.findIndex((c) => c.id === id) + 1}`;
  return {
    lantern: 'connect', version: 1,
    name: text(name, 80) || 'Lantern Connect', about: text(about, 500),
    connections: conns.map((c) => ({ ref: ref(c.id), kind: c.kind, name: c.name, url: c.url, auth: c.auth, ...(c.header && { header: c.header }), ...(c.kind === 'mqtt' && { user: '', topics: c.topics }), ...(c.allowLocks && { allowLocks: true }) })),
    requests: reqs.map((r) => ({ name: r.name, connection: ref(r.connection), method: r.method, path: r.path, body: r.body, on: r.on, enabled: r.enabled, ...(r.retain && { retain: true }) })),
    hooks: (cx.hooks || []).filter((h) => (hooks ? hooks.includes(h.id) : !requests)).map((h) => ({ name: h.name, enabled: h.enabled, action: { kind: h.action.kind, text: h.action.text } })),
  };
}

/** A file someone opened (or a marketplace template), checked. Throws with what's wrong. */
export function cleanBundle(raw) {
  let b = raw;
  if (typeof b === 'string') {
    if (b.length > BUNDLE_LIMITS.size) throw new Error('That file is too big for a Connect file');
    try { b = JSON.parse(b); } catch { throw new Error('That isn’t a Lantern Connect file (it isn’t JSON)'); }
  }
  if (!b || typeof b !== 'object' || b.lantern !== 'connect') throw new Error('That isn’t a Lantern Connect file');
  if (JSON.stringify(b).length > BUNDLE_LIMITS.size) throw new Error('That file is too big for a Connect file');
  const connections = [];
  const refs = {};
  (Array.isArray(b.connections) ? b.connections : []).slice(0, BUNDLE_LIMITS.connections).forEach((c, i) => {
    let n;
    try { n = cleanConnection({ ...c, id: undefined, by: '' }); } catch (e) { throw new Error(`Connection “${text(c?.name, 40)}”: ${e.message}`); }
    n.id = `ref${i + 1}x`; // ids inside the file; adoptBundle gives real ones
    refs[text(c?.ref, 20) || n.id] = n.id;
    connections.push(n);
  });
  const requests = [];
  for (const r of (Array.isArray(b.requests) ? b.requests : []).slice(0, BUNDLE_LIMITS.requests)) {
    const id = Object.hasOwn(refs, String(r?.connection)) ? refs[r.connection] : null;
    if (!id) throw new Error(`Request “${text(r?.name, 40)}” uses a connection that isn’t in the file`);
    try { requests.push(cleanRequest({ ...r, id: undefined, connection: id }, {}, connections)); } catch (e) { throw new Error(`Request “${text(r?.name, 40)}”: ${e.message}`); }
  }
  const hooks = (Array.isArray(b.hooks) ? b.hooks : []).slice(0, BUNDLE_LIMITS.hooks).map((h) => {
    const c = cleanHook({ ...h, id: undefined, action: { kind: ['chat', 'gmchat', 'none'].includes(h?.action?.kind) ? h.action.kind : 'none', text: h?.action?.text } });
    return { name: c.name, enabled: c.enabled, action: c.action }; // cues, handouts and scenes are the game's own: set them after
  });
  if (!connections.length && !hooks.length) throw new Error('There’s nothing in that file');
  return { lantern: 'connect', version: 1, name: text(b.name, 80) || 'Lantern Connect', about: text(b.about, 500), connections, requests, hooks };
}

/** What a template would add, in plain words (shown before it's added, and on its marketplace card). */
export function bundleSummary(b) {
  const kinds = [...new Set(b.connections.map((c) => KINDS[c.kind].label))];
  const listens = [...new Set(b.requests.flatMap((r) => r.on.map((o) => EVENTS[o.type]?.toLowerCase())).filter(Boolean))];
  return {
    connections: b.connections.length, requests: b.requests.length, hooks: b.hooks.length, kinds,
    addresses: b.connections.map((c) => c.url),
    text: [`${b.connections.length} connection${b.connections.length === 1 ? '' : 's'} (${kinds.join(', ') || 'none'})`,
      `${b.requests.length} request${b.requests.length === 1 ? '' : 's'}`, b.hooks.length && `${b.hooks.length} incoming webhook${b.hooks.length === 1 ? '' : 's'}`].filter(Boolean).join(', ')
      + (listens.length ? `. Sends when: ${listens.slice(0, 4).join('; ')}` : ''),
  };
}

/** Add a checked bundle to a game's Connect. New ids everywhere; `newHookId` makes each webhook's secret address.
 *  Returns { connections, requests, hooks, needKeys: [connection names that need a key typed in] }. Throws if it won't fit. */
export function adoptBundle(cx, b, { by = '', newHookId }) {
  if (cx.connections.length + b.connections.length > LIMITS.connections) throw new Error(`That would be more than ${LIMITS.connections} connections: delete some first`);
  if (cx.requests.length + b.requests.length > LIMITS.requests) throw new Error(`That would be more than ${LIMITS.requests} requests: delete some first`);
  if (cx.hooks.length + b.hooks.length > LIMITS.hooks) throw new Error(`That would be more than ${LIMITS.hooks} webhooks: delete some first`);
  const ids = {};
  const taken = new Set(cx.connections.map((c) => c.name));
  const fresh = b.connections.map((c) => {
    let name = c.name;
    for (let i = 2; taken.has(name); i++) name = `${c.name} ${i}`;
    taken.add(name);
    const n = cleanConnection({ ...c, id: undefined, name, by });
    ids[c.id] = n.id;
    return n;
  });
  const all = [...cx.connections, ...fresh];
  const reqs = b.requests.map((r) => cleanRequest({ ...r, id: undefined, connection: ids[r.connection] }, {}, all));
  const hooks = b.hooks.map((h) => cleanHook({ ...h, id: newHookId() }));
  cx.connections.push(...fresh); cx.requests.push(...reqs); cx.hooks.push(...hooks);
  return { connections: fresh.length, requests: reqs.length, hooks: hooks.length, needKeys: fresh.filter((c) => c.auth !== 'none').map((c) => c.name), ids: { requests: reqs.map((r) => r.id), hooks: hooks.map((h) => h.id) } };
}
