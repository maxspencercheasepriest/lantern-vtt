// Lantern Connect on the server: keeps each game's connection keys encrypted, sends requests (from events, cues and
// Send test), and takes incoming webhooks. The format and the pure helpers are in shared/connect.js; server.js
// wires the socket events and the incoming route.
//
// Safety: a request goes only where the GM pointed it. When `policy(name).local` is false (Lantern Plus for anyone
// but an admin), addresses on the hosting computer or its network are refused: the name is looked up first, every
// address it gives is checked, and the connection is made to the address that was checked. Redirects aren't
// followed. Keys are encrypted with AES-256-GCM (a key file in the data folder, or LANTERN_CONNECT_KEY), never sent
// to a browser, and blanked in the log.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { LIMITS, fillBody, fillText, isPrivateAddress, matches, riskyCall, slugOf } from './shared/connect.js';

export class Connect {
  constructor(dataDir, { log = () => {}, policy = () => ({ use: true, local: true }), request = null, lookup = dns.lookup } = {}) {
    this.dataDir = dataDir;
    this.log = log;
    this.policy = policy;
    this.lookup = lookup;
    this.requestImpl = request; // tests: (opts) → {status, ms, body}
    this.queue = new Map();     // origin → promise chain: one request at a time per address, in order
    this.rate = new Map();      // room id → recent send times
    this.key = null;
  }

  // ---------- secrets ----------
  secretKey() {
    if (this.key) return this.key;
    const env = process.env.LANTERN_CONNECT_KEY;
    if (env && /^[a-f0-9]{64}$/i.test(env)) return (this.key = Buffer.from(env, 'hex'));
    const file = path.join(this.dataDir, 'connect.key');
    try {
      const k = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'hex');
      if (k.length === 32) return (this.key = k);
    } catch { /* made below */ }
    const k = crypto.randomBytes(32);
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.writeFileSync(file, k.toString('hex'), { mode: 0o600 });
    return (this.key = k);
  }
  seal(secret) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', this.secretKey(), iv);
    const data = Buffer.concat([c.update(String(secret), 'utf8'), c.final()]);
    return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${data.toString('base64')}`;
  }
  open(sealed) {
    const m = /^v1:([^:]+):([^:]+):(.*)$/.exec(String(sealed || ''));
    if (!m) return '';
    try {
      const d = crypto.createDecipheriv('aes-256-gcm', this.secretKey(), Buffer.from(m[1], 'base64'));
      d.setAuthTag(Buffer.from(m[2], 'base64'));
      return Buffer.concat([d.update(Buffer.from(m[3], 'base64')), d.final()]).toString('utf8');
    } catch { return ''; } // another server's key (a copied save): the GM types the key again
  }

  // ---------- building and sending ----------
  /** The HTTP request a saved request makes for an event: {method, url, headers, body}. Throws with what's wrong. */
  build(cx, conn, req, ev) {
    if (riskyCall(conn, req)) throw new Error('Lock and alarm services are switched off for this connection (tick “Allow locks and alarms” to use them)');
    const url = new URL(conn.url + fillText(req.path || '', ev, encodeURIComponent));
    const headers = { 'User-Agent': 'Lantern VTT', Accept: 'application/json' };
    const secret = this.open(cx.secrets?.[conn.id]);
    if (conn.auth === 'bearer' && secret) headers.Authorization = `Bearer ${secret}`;
    if (conn.auth === 'header' && secret) headers[conn.header] = secret;
    let body;
    if (req.method !== 'GET') {
      const v = req.body?.trim() ? fillBody(req.body, ev) : ev; // no body: the whole event
      body = JSON.stringify(v);
      headers['Content-Type'] = 'application/json';
    }
    return { method: req.method, url: url.toString(), headers, body, secret };
  }

  /** What the GM sees of a request: the key blanked everywhere. */
  static shown(b) {
    const hide = (s) => (b.secret ? String(s).split(b.secret).join('••••••') : String(s));
    return { method: b.method, url: hide(b.url), headers: Object.fromEntries(Object.entries(b.headers).map(([k, v]) => [k, hide(v)])), body: b.body == null ? '' : hide(b.body).slice(0, 4000) };
  }

  /** Is the address allowed for this connection's maker? Resolves the name; gives the address to connect to. */
  async check(url, by) {
    const pol = this.policySafe(by);
    if (!pol.use) throw new Error('Connect is switched off for you on this server');
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const addrs = net.isIP(host) ? [{ address: host, family: net.isIP(host) }] : await new Promise((res, rej) => this.lookup(host, { all: true }, (e, a) => (e ? rej(new Error(`Can’t find ${host}: check the address`)) : res(a))));
    if (!addrs.length) throw new Error(`Can’t find ${host}`);
    if (!pol.local && addrs.some((a) => isPrivateAddress(a.address))) throw new Error(`${host} is on this server’s own network, which isn’t allowed here. Use an address on the internet (for Home Assistant: Home Assistant Link or a tunnel)`);
    return addrs[0];
  }
  policySafe(by) { try { return { use: true, local: true, ...(this.policy(by) || {}) }; } catch { return { use: false, local: false }; } }

  /** One HTTP request to the checked address: 5 s, at most 64 KB back, no redirects. */
  raw(b, addr) {
    if (this.requestImpl) return this.requestImpl(b, addr);
    const u = new URL(b.url);
    const mod = u.protocol === 'https:' ? https : http;
    const started = Date.now();
    return new Promise((resolve, reject) => {
      const rq = mod.request(u, {
        method: b.method, headers: { ...b.headers, ...(b.body != null && { 'Content-Length': Buffer.byteLength(b.body) }) },
        lookup: (h, o, cb) => (o?.all ? cb(null, [addr]) : cb(null, addr.address, addr.family)), // connect to the address that was checked
        timeout: LIMITS.timeout,
      }, (res) => {
        const chunks = [];
        let size = 0;
        res.on('data', (d) => { size += d.length; if (size <= (b.max || LIMITS.answer)) chunks.push(d); else res.destroy(); });
        res.on('end', () => resolve({ status: res.statusCode, ms: Date.now() - started, body: Buffer.concat(chunks).toString('utf8') }));
        res.on('error', reject);
        res.on('close', () => resolve({ status: res.statusCode, ms: Date.now() - started, body: Buffer.concat(chunks).toString('utf8'), cut: size > (b.max || LIMITS.answer) }));
      });
      rq.on('timeout', () => rq.destroy(new Error('No answer within 5 seconds')));
      rq.on('error', (e) => reject(new Error(e.code === 'ECONNREFUSED' ? 'Nothing answered at that address (is it running? right port?)' : e.message)));
      if (b.body != null) rq.write(b.body);
      rq.end();
    });
  }

  /** Send a saved request for an event. Logs the result; never throws unless `test` (then the error is the answer). */
  async send(room, req, ev, { test = false, why = '', max = 0 } = {}) {
    const cx = room.connect;
    const conn = cx?.connections.find((c) => c.id === req.connection);
    const entry = { at: Date.now(), dir: 'out', name: req.name, why: why || ev.type, ok: false };
    let shown = null;
    try {
      if (!conn) throw new Error('Its connection has been deleted');
      if (!test) {
        const now = Date.now();
        const recent = (this.rate.get(room.id) || []).filter((t) => now - t < 1000);
        if (recent.length >= LIMITS.perSecond) throw new Error('Too many requests this second: skipped');
        recent.push(now); this.rate.set(room.id, recent);
      }
      const b = this.build(cx, conn, req, ev);
      if (max) b.max = max;
      shown = Connect.shown(b);
      const origin = new URL(b.url).origin;
      const prev = this.queue.get(origin) || Promise.resolve();
      const run = prev.catch(() => {}).then(async () => this.raw(b, await this.check(new URL(b.url), conn.by)));
      this.queue.set(origin, run);
      run.finally(() => { if (this.queue.get(origin) === run) this.queue.delete(origin); }).catch(() => {});
      const r = await run;
      Object.assign(entry, { ok: r.status >= 200 && r.status < 300, status: r.status, ms: r.ms, answer: Connect.shown({ ...b, url: '', body: r.body }).body.slice(0, 300) });
      this.note(room, entry);
      return { ok: entry.ok, status: r.status, ms: r.ms, sent: shown, answer: r.body.slice(0, 2048), json: parseJson(r.body) };
    } catch (e) {
      entry.error = String(e.message || e).slice(0, 300);
      this.note(room, entry);
      if (test) return { ok: false, error: entry.error, sent: shown };
      return { ok: false, error: entry.error };
    }
  }

  /** An event happened in the game: send every enabled request subscribed to it. */
  event(room, ev) {
    const cx = room.connect;
    if (!cx?.requests?.length) return;
    if (ev.type === 'scene' && ev.scene) ev = { ...ev, scene: { ...ev.scene, slug: slugOf(ev.scene.name) } };
    for (const req of cx.requests) {
      if (!req.enabled || !req.on.some((s) => matches(s, ev))) continue;
      this.send(room, req, ev).catch(() => {});
    }
  }

  /** Something for the log (the newest last), and tell the GM's page. */
  note(room, entry) {
    const cx = room.connect;
    if (!cx) return;
    cx.log = [...(cx.log || []), entry].slice(-LIMITS.log);
    this.onLog?.(room, entry);
  }
}

const parseJson = (s) => { try { return JSON.parse(s); } catch { return null; } };

/** A fresh secret address part for an incoming webhook. */
export const hookId = () => crypto.randomBytes(16).toString('hex');
