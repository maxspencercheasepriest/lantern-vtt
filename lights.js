// Philips Hue lights, driven by the server (so it works from any laptop or phone at the table: the bridge only has
// to be on the same network as the computer running Lantern). Uses the bridge's local API (v1), no Hue account.
//
//   DATA_DIR/lights.json: { bridge: '192.168.1.20', user: '<key the bridge gave us>', lights: ['1', '4'] }
//
// Pairing: the GM presses the round button on the bridge, then Lantern asks it for a key within 30 seconds.
// Effects (flicker, pulse, storm, alarm) are timers here sending small changes; colour loop is the bulbs' own.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { hexToXy, hueBri, cleanLook } from './shared/cues.js';

const okIp = (s) => /^(\d{1,3}\.){3}\d{1,3}$/.test(String(s || '')) && String(s).split('.').every((n) => Number(n) <= 255);

/** A small request to the bridge: HTTPS first (newer bridges; their certificate is Signify's own, so it isn't
 *  checked against public roots), plain HTTP if that fails. Resolves the parsed JSON. */
export function bridgeRequest(method, url, body, { timeout = 4000 } = {}) {
  const once = (u, mod, extra = {}) => new Promise((resolve, reject) => {
    const req = mod.request(u, { method, timeout, headers: body ? { 'Content-Type': 'application/json' } : {}, ...extra }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; if (data.length > 2e6) req.destroy(new Error('Too much data')); });
      res.on('end', () => { try { resolve(JSON.parse(data || 'null')); } catch { reject(new Error('The bridge sent something unexpected')); } });
    });
    req.on('timeout', () => req.destroy(new Error('The bridge didn’t answer')));
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
  return once(`https://${url}`, https, { rejectUnauthorized: false }).catch(() => once(`http://${url}`, http));
}

const hueError = (res) => (Array.isArray(res) ? res.find((r) => r?.error)?.error : null);

export class HueLights {
  constructor(dataDir, { request = bridgeRequest, fetchImpl = globalThis.fetch, log = () => {} } = {}) {
    this.file = path.join(dataDir, 'lights.json');
    this.request = request;
    this.fetch = fetchImpl;
    this.log = log;
    this.cfg = { bridge: '', user: '', lights: [] };
    try { Object.assign(this.cfg, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch { /* not set up yet */ }
    if (!okIp(this.cfg.bridge)) this.cfg.bridge = '';
    this.cfg.lights = Array.isArray(this.cfg.lights) ? this.cfg.lights.map(String).filter((x) => /^\d{1,4}$/.test(x)) : [];
    this.timers = [];
    this.busy = new Set();
    this.found = [];      // lights the bridge reported last time: [{ id, name, color }]
    this.lastError = '';
    this.current = null;  // the look that's on now
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.cfg, null, 1));
  }

  get ready() { return !!(this.cfg.bridge && this.cfg.user); }

  /** What the GM's set-up window shows. */
  status() {
    return { bridge: this.cfg.bridge, paired: this.ready, lights: this.cfg.lights, found: this.found, error: this.lastError, current: this.current };
  }

  /** Bridges on this network, from Philips' finder (needs the internet). */
  async discover() {
    const res = await this.fetch('https://discovery.meethue.com/', { signal: AbortSignal.timeout(6000) }).catch(() => null);
    if (!res?.ok) throw new Error('Couldn’t look for bridges (Philips’ finder didn’t answer). Type the bridge’s address instead: it’s in the Hue app under Settings ▸ Hue Bridges ▸ ⓘ.');
    const list = await res.json().catch(() => []);
    return (Array.isArray(list) ? list : []).map((b) => b?.internalipaddress).filter(okIp);
  }

  /** Ask the bridge for a key (its button must have been pressed in the last 30 s). */
  async pair(ip) {
    if (!okIp(ip)) throw new Error('That isn’t an address like 192.168.1.20');
    let res;
    try { res = await this.request('POST', `${ip}/api`, { devicetype: 'lantern#server' }); } catch { throw new Error(`Nothing answered at ${ip}. Check the address, and that this computer is on the same network as the bridge.`); }
    const err = hueError(res);
    if (err?.type === 101) throw new Error('Press the round button on top of the bridge, then click Pair within 30 seconds.');
    if (err) throw new Error(`The bridge said: ${err.description}`);
    const user = Array.isArray(res) && res[0]?.success?.username;
    if (!user) throw new Error('The bridge didn’t give a key. Is that a Hue bridge?');
    Object.assign(this.cfg, { bridge: ip, user });
    this.save();
    await this.refresh().catch(() => {});
    if (!this.cfg.lights.length) { this.cfg.lights = this.found.map((l) => l.id); this.save(); }
    return this.status();
  }

  forget() {
    this.stopFx();
    this.cfg = { bridge: '', user: '', lights: [] };
    this.found = [];
    this.current = null;
    this.save();
  }

  /** Read the bridge's lights. */
  async refresh() {
    if (!this.ready) return [];
    const res = await this.request('GET', `${this.cfg.bridge}/api/${this.cfg.user}/lights`);
    const err = hueError(res);
    if (err) { this.lastError = err.type === 1 ? 'The bridge no longer knows Lantern: pair it again.' : err.description; throw new Error(this.lastError); }
    this.found = Object.entries(res || {}).map(([id, l]) => ({ id, name: String(l?.name || `Light ${id}`).slice(0, 60), color: !!l?.state && 'xy' in l.state }));
    this.lastError = '';
    return this.found;
  }

  choose(ids) {
    const known = new Set(this.found.map((l) => l.id));
    this.cfg.lights = (Array.isArray(ids) ? ids : []).map(String).filter((x) => known.has(x) || /^\d{1,4}$/.test(x)).slice(0, 50);
    this.save();
  }

  /** Send one change to one light; never more than one at a time per light, so a slow bridge doesn't pile up. */
  async send(id, state, { skipIfBusy = false } = {}) {
    if (!this.ready) return;
    if (skipIfBusy && this.busy.has(id)) return;
    this.busy.add(id);
    try {
      const res = await this.request('PUT', `${this.cfg.bridge}/api/${this.cfg.user}/lights/${id}/state`, state, { timeout: 2500 });
      const err = hueError(res);
      if (err && err.type !== 201) this.lastError = err.description; // 201 = "can't change while off", harmless
    } catch (e) {
      this.lastError = `Couldn’t reach the bridge at ${this.cfg.bridge}`;
    } finally { this.busy.delete(id); }
  }

  all(state, opts) { return Promise.all(this.cfg.lights.map((id) => this.send(id, state, opts))); }

  stopFx() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  /** `fn` again and again, every `ms()` milliseconds, until the next look. */
  repeat(fn, ms) {
    const tick = () => {
      fn();
      const t = setTimeout(tick, ms());
      t.unref?.();
      this.timers[0] = t;
    };
    const t = setTimeout(tick, ms());
    t.unref?.();
    this.timers = [t];
  }

  /** Put a look on the chosen lights: colour, brightness, fade, then any effect. */
  async look(input, rnd = Math.random) {
    const l = cleanLook(input);
    this.stopFx();
    this.current = l;
    if (!this.ready || !this.cfg.lights.length) return;
    const bri = hueBri(l.bri);
    const xy = hexToXy(l.color);
    const tt = Math.round(l.fade * 10); // Hue counts in tenths of a second
    if (!bri) { await this.all({ on: false, transitiontime: tt }); return; }
    await this.all({ on: true, bri, xy, transitiontime: tt, effect: l.fx === 'loop' ? 'colorloop' : 'none', alert: 'none' });
    const lo = (f) => Math.max(1, Math.round(bri * f));
    switch (l.fx) {
      case 'flicker': // each light wanders on its own, like flames
        this.repeat(() => { for (const id of this.cfg.lights) this.send(id, { bri: lo(0.55 + rnd() * 0.45), transitiontime: 2 }, { skipIfBusy: true }); }, () => 250 + rnd() * 300);
        break;
      case 'pulse': { // slow breathing, everyone together
        let up = false;
        this.repeat(() => { up = !up; this.all({ bri: up ? bri : lo(0.3), transitiontime: 20 }, { skipIfBusy: true }); }, () => 2100);
        break;
      }
      case 'alarm': { // hard on and off
        let on = false;
        this.repeat(() => { on = !on; this.all({ bri: on ? bri : 1, transitiontime: 0 }, { skipIfBusy: true }); }, () => 700);
        break;
      }
      case 'storm': // dim, with lightning now and then
        this.repeat(() => { this.flash('#e8f0ff', { back: l }); }, () => 4000 + rnd() * 9000);
        break;
      default: break;
    }
  }

  /** A quick bright flash, then back to `back` (or what was on). */
  async flash(color = '#ffffff', { back = this.current } = {}) {
    if (!this.ready || !this.cfg.lights.length) return;
    await this.all({ on: true, bri: 254, xy: hexToXy(color), transitiontime: 0 }, { skipIfBusy: true });
    const t = setTimeout(() => {
      if (back && hueBri(back.bri)) this.all({ bri: hueBri(back.bri), xy: hexToXy(back.color), transitiontime: 3 });
      else this.all({ on: false, transitiontime: 3 });
    }, 140);
    t.unref?.();
  }

  async off() {
    this.stopFx();
    this.current = { ...cleanLook({}), bri: 0 };
    await this.all({ on: false, transitiontime: 10 });
  }

  stop() { this.stopFx(); }
}
