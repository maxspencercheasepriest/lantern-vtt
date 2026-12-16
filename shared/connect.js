// Lantern Connect: the GM's integrations page. Pure parts, shared by the server (connect.js at the root), the
// browser (public/js/connect.js) and the tests.
//
//   connection: { id, kind 'ha' | 'web', name, url (the base address), auth 'bearer' | 'header' | 'none',
//                 header (the header's name for 'header'), allowLocks (Home Assistant: lock and alarm services),
//                 by (the GM who made it), hasSecret } — the secret itself is kept apart (encrypted, never sent out)
//   request:    { id, name, connection, method, path, body (JSON text with {{blanks}}), on: [subscription…], enabled }
//   subscription: { type (an event type), field (a blank's path, or ''), op, value }
//   hook:       { id (the secret part of its address), name, enabled, action: { kind, text, ref } }
//
// Nothing here runs code: blanks are looked up by path and dropped into JSON as values.

export const KINDS = {
  ha: { label: 'Home Assistant', blurb: 'Your Home Assistant: turn on scenes, run scripts, fire events for its automations.', auth: 'bearer', url: 'http://homeassistant.local:8123' },
  web: { label: 'Web address', blurb: 'Any web address that takes JSON: Node-RED, a Discord webhook, your own gadget.', auth: 'none', url: 'https://' },
};
export const METHODS = ['POST', 'GET', 'PUT', 'PATCH', 'DELETE'];
export const AUTHS = { bearer: 'Bearer token (Authorization header)', header: 'A header of its own', none: 'No key' };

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
};

// Home Assistant services hidden unless the GM ticks a box (HA's docs warn against locks and alarms from webhooks)
export const RISKY_DOMAINS = ['lock', 'alarm_control_panel'];

export const LIMITS = { connections: 20, requests: 60, hooks: 20, subs: 6, body: 8000, path: 400, log: 200, logDays: 7, answer: 64 * 1024, timeout: 5000, perSecond: 20, hookRate: 30 };

const text = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const okId = (s) => (/^[a-z0-9]{4,40}$/i.test(String(s || '')) ? String(s) : null);
const rid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);

/** A base address the GM typed: http(s), no user:password, no #, trailing slash dropped. Throws with what to fix. */
export function cleanBase(raw) {
  const s = text(raw, 300);
  if (!s) throw new Error('Type the address, e.g. http://homeassistant.local:8123');
  let u;
  try { u = new URL(s); } catch { throw new Error(`“${s.slice(0, 60)}” isn’t a web address: it starts with http:// or https://`); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('Addresses start with http:// or https://');
  if (u.username || u.password) throw new Error('Leave the user and password out of the address: put the key in the key box');
  u.hash = '';
  return u.toString().replace(/\/+$/, '');
}

export function cleanConnection(c = {}, old = {}) {
  const kind = KINDS[c.kind] ? c.kind : KINDS[old.kind] ? old.kind : 'web';
  const auth = AUTHS[c.auth] ? c.auth : old.auth || KINDS[kind].auth;
  return {
    id: okId(old.id) || okId(c.id) || rid(),
    kind,
    name: text(c.name ?? old.name, 60) || KINDS[kind].label,
    url: cleanBase(c.url ?? old.url),
    auth,
    header: auth === 'header' ? (/^[A-Za-z0-9-]{1,60}$/.test(String(c.header ?? old.header ?? '')) ? String(c.header ?? old.header) : 'X-Api-Key') : '',
    allowLocks: kind === 'ha' && !!(c.allowLocks ?? old.allowLocks),
    by: text(old.by || c.by, 60),
  };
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
  const path = text(r.path ?? old.path, LIMITS.path);
  if (path && !path.startsWith('/') && !path.startsWith('?')) throw new Error('The path starts with / (e.g. /api/events/lantern_roll), or leave it empty');
  const body = String(r.body ?? old.body ?? '').slice(0, LIMITS.body);
  if (body.trim() && method !== 'GET') {
    try { fillBody(body, sampleEvent('roll')); } catch (e) { throw new Error(`The JSON body doesn’t work: ${e.message}`); }
  }
  const connection = okId(r.connection) && connections.some((c) => c.id === r.connection) ? r.connection : connections[0]?.id || '';
  if (!connection) throw new Error('Add a connection first (Connections tab)');
  return {
    id: okId(old.id) || okId(r.id) || rid(),
    name: text(r.name ?? old.name, 60) || 'Request',
    connection, method, path,
    body: method === 'GET' ? '' : body,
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
  const secrets = {};
  for (const c of connections) if (typeof raw.secrets?.[c.id] === 'string' && raw.secrets[c.id].length < 4000) secrets[c.id] = raw.secrets[c.id];
  const now = Date.now();
  const log = (Array.isArray(raw.log) ? raw.log : []).filter((l) => l && now - (l.at || 0) < LIMITS.logDays * 864e5).slice(-LIMITS.log);
  return { connections, requests, hooks, secrets, log };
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
    id: 'web-everything', kind: 'web', name: 'Send every event (Node-RED)',
    about: 'Posts each event as it happens, untouched, for Node-RED or your own code.',
    request: { name: 'Every event', method: 'POST', path: '', on: Object.keys(EVENTS).filter((t) => t !== 'webhook').slice(0, 6).map((type) => ({ type })), body: '' },
  },
];
