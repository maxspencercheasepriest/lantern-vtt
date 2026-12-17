// The device API: lets gadgets on your network follow the game and (with the control key) run it.
// Cardputers, ESP32 e-ink name tents, dice towers, Bitfocus Companion (Stream Decks), Home Assistant, Node-RED…
//
//   GET  /api/device/<game>/events?key=…   a live stream of events (Server-Sent Events: "data: {json}\n\n")
//   GET  /api/device/<game>/state?key=…    what's going on now, in one go (for gadgets that just poll)
//   POST /api/device/<game>?key=…          a command, JSON {action, …} (needs the control key)
//   and webhooks: Lantern POSTs each event as JSON to URLs the GM adds (Home Assistant, Node-RED).
//
// Two keys per game: `listen` (events and state only) and `control` (also commands). They live in
// room.deviceKeys. Only things every player can see are ever sent: no secret rolls, hidden tokens or whispers.
// This file holds the stream/webhook plumbing and the pure "views" of the game; server.js wires the routes.

export const EVENT_TYPES = ['roll', 'combat', 'party', 'players', 'scene', 'handout', 'cue', 'mood', 'flash', 'clocks', 'hello'];
export const ACTIONS = ['ping', 'cue', 'next', 'prev', 'roll', 'say', 'handout', 'signal', 'mood', 'flash', 'clear'];
export const MAX_WEBHOOKS = 5;

/** Webhook addresses the GM typed: http(s) only, ≤ 5, each ≤ 400 characters. */
export function cleanWebhooks(list) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const url = String(raw?.url ?? raw ?? '').trim().slice(0, 400);
    if (!url) continue;
    let u;
    try { u = new URL(url); } catch { throw new Error(`“${url.slice(0, 60)}” isn’t a web address`); }
    if (!/^https?:$/.test(u.protocol)) throw new Error('Webhooks start with http:// or https://');
    const types = Array.isArray(raw?.types) ? raw.types.filter((t) => EVENT_TYPES.includes(t)) : [];
    if (!out.some((w) => w.url === u.toString())) out.push({ url: u.toString(), types });
    if (out.length >= MAX_WEBHOOKS) break;
  }
  return out;
}

// ---------- views: what devices see of the game (only what every player can see) ----------
/** A public roll, made small. */
export function rollView(m) {
  const f = new Set(m.result?.flags || []);
  return {
    who: m.from, label: m.label || '', expr: m.result?.expr || '', total: m.result?.total ?? null,
    successes: m.result?.mode === 'successes',
    crit: f.has('crit') || f.has('nat20'), fumble: f.has('fumble') || f.has('nat1'),
    natural: f.has('nat20') ? 20 : f.has('nat1') ? 1 : null,
    source: m.source || 'digital',
  };
}

/** Combat as the players see it (from campaign.js's combatFor for a player). */
export function combatView(c) {
  if (!c) return { active: false, round: 0, turn: null, order: [] };
  const order = c.entries.map((e) => ({ name: e.name, init: e.init ?? null, side: e.side, hp: e.side === 'pc' ? e.hp || null : null, status: e.status || null }));
  const cur = c.turn >= 0 ? c.entries[c.turn] : null;
  return { active: !!c.active, round: c.round || 0, turn: c.active && cur ? cur.name : null, order };
}

/** The party: tokens with an owner on the scene the players are on, with their health bars. */
export function partyView(scene) {
  return (scene?.tokens || []).filter((t) => !t.hidden && t.layer !== 'gm' && t.layer !== 'map' && (t.owners || []).length).map((t) => ({
    name: t.label || 'Unnamed', owners: t.owners.filter((o) => o !== '*'), hp: t.bar ? { cur: t.bar.cur, max: t.bar.max } : null, color: t.color || null,
  }));
}

export const clocksView = (clocks) => (clocks || []).filter((c) => !c.secret).map((c) => ({ name: c.name, filled: c.filled, size: c.size }));

// ---------- the hub: live streams and webhooks ----------
export class DeviceHub {
  constructor({ fetchImpl = globalThis.fetch, log = () => {} } = {}) {
    this.fetch = fetchImpl;
    this.log = log;
    this.streams = new Map(); // room id → Set of open event-stream responses
    this.last = new Map();    // "room:type" → the last JSON sent, so unchanged views aren't sent again
    this.queue = new Map();   // webhook url → a promise chain (one at a time per address, in order)
  }

  /** A device opened the event stream: keep it, send a hello and a comment every 25 s so proxies keep it open. */
  attach(roomId, res, hello) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    const set = this.streams.get(roomId) || new Set();
    this.streams.set(roomId, set);
    set.add(res);
    const beat = setInterval(() => res.write(': still here\n\n'), 25e3);
    beat.unref?.();
    res.on('close', () => { clearInterval(beat); set.delete(res); });
    if (hello) res.write(`data: ${JSON.stringify({ type: 'hello', at: Date.now(), ...hello })}\n\n`);
  }

  listeners(roomId) { return this.streams.get(roomId)?.size || 0; }

  /** Send an event to the game's streams and webhooks. */
  emit(room, type, data = {}) {
    const ev = { type, at: Date.now(), game: room.id, ...data };
    const line = `data: ${JSON.stringify(ev)}\n\n`;
    for (const res of this.streams.get(room.id) || []) res.write(line);
    for (const w of room.webhooks || []) {
      if (w.types?.length && !w.types.includes(type)) continue;
      this.post(w.url, ev);
    }
  }

  /** Send a view only when it has changed since last time (party health, combat order, clocks…). */
  changed(room, type, view) {
    const key = `${room.id}:${type}`;
    const json = JSON.stringify(view);
    if (this.last.get(key) === json) return;
    const first = !this.last.has(key);
    this.last.set(key, json);
    if (!first || this.listeners(room.id) || room.webhooks?.length || room.connect?.requests?.length) this.emit(room, type, { [type]: view });
  }

  /** POST to a webhook: one at a time per address, 5 s each, failures logged and dropped (never blocks the game). */
  post(url, body) {
    const prev = this.queue.get(url) || Promise.resolve();
    const next = prev.then(() => this.fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'Lantern VTT' }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000),
    }).then((r) => { if (!r.ok) this.log(`webhook ${new URL(url).host}: ${r.status}`); }, (e) => this.log(`webhook ${new URL(url).host}: ${e.message}`)));
    this.queue.set(url, next);
    next.finally(() => { if (this.queue.get(url) === next) this.queue.delete(url); });
    return next;
  }

  /** The game was deleted: close its streams. */
  close(roomId) {
    for (const res of this.streams.get(roomId) || []) res.end();
    this.streams.delete(roomId);
  }
}
