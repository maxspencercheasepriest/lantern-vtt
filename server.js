// Lantern VTT — a small self-hosted virtual tabletop.
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { Server } from 'socket.io';
import multer from 'multer';
import { onChromeOS, chromeosHostingText } from './shared/chromeos.js';
import { imageUrls, downloadImages, buildCampaign, readRoll20File } from './importer.js';
import { zipSync, unzipSync } from 'fflate';
import { tidyNames, imageKind } from './shared/picnames.js';
import { rollExpression, sanitizeResult, pushPool } from './shared/dice.js';
import { earnsTick, skillRow, canTick, develop } from './shared/coc.js';
import { Library } from './library.js';
import {
  RULESETS, freshCombat, newEntry, cleanEntry, sortEntries, rollInitiative, nextTurn, combatFor,
  cleanNote, noteVisible, noteEditable, cleanNoteFolders, keepDeepest,
} from './campaign.js';
import { cleanFx, FX_LIMITS, BURSTS as FX_BURSTS } from './shared/fx.js';
import { cleanPath, isWithin, movePath, parentOf, nameOf, joinPath, ancestorsOf, FOLDER_LIMITS } from './shared/folders.js';
import * as SB from './soundboard.js';
import * as V from './shared/vision.js';
import { Props, injectHelper, PROP_LIMITS } from './props.js';
import { applyPurchase, moneyOf } from './shared/purchase.js';
import { cleanMarket, cleanCatalogue, catalogueId, priceBasket, purchaseItems, formatCredits, MAX_ITEMS as MARKET_MAX_ITEMS } from './shared/travmarket.js';
import { simulateThrow } from './dicesim.js';
import { unpackModule } from './modulefile.js';
import { cleanDiceStyle, FINISHES, materialsIn, cleanDiceSets } from './shared/dicestyle.js';
import { cleanTokenLib } from './shared/tokenstyle.js';
import { sortArt, cleanArtIndex, MAX_ART as ART_MAX, MAX_COLLECTIONS as ART_COLLECTIONS } from './shared/tokenart.js';
import { okTheme } from './shared/themes.js';
import * as CAL from './shared/calendar.js';
import { SETTINGS, okSetting } from './shared/settings.js';
import { FreeMusic, searchPieces, creditFor, MOODS } from './freemusic.js';
import { HueLights } from './lights.js';
import { Connect, hookId } from './connect.js';
import { WebSocketServer, createWebSocketStream } from 'ws';
import { Aedes } from 'aedes';
import { valueAt, mqttEvent, makeBundle, cleanBundle, adoptBundle, bundleSummary, cleanConnect, cleanConnection, cleanRequest, cleanHook, sampleEvent, haServices, haEntities, fillText, LIMITS as CONNECT_LIMITS, KINDS as CONNECT_KINDS, EVENTS as CONNECT_EVENTS, BLANKS as CONNECT_BLANKS, OPS as CONNECT_OPS, HOOK_ACTIONS, TEMPLATES as CONNECT_TEMPLATES, METHODS as CONNECT_METHODS, AUTHS as CONNECT_AUTHS } from './shared/connect.js';
import { DeviceHub, rollView, combatView, partyView, clocksView, cleanWebhooks, ACTIONS as DEVICE_ACTIONS } from './devices.js';
import { buildRecap, sessionDays, defaultDay, cleanRecap } from './shared/recap.js';
import { cleanCue, cleanCues, cleanLook, MAX_CUES, ACTIONS as CUE_ACTIONS } from './shared/cues.js';
import { createLogic } from './logic.js';
import { cleanLogic, cleanName as logicName, passed as rollPassed } from './shared/logic.js';
import { findField, setField, giveItem, takeItem, healthOf } from './shared/logic-sheets.js';
import { cleanCardDesign } from './shared/cards.js';
import { diceForResult } from './shared/dice3d.js';
import { GamePlugins, zipFolder } from './plugins.js';
import { cleanOutcome, pluginRuleset, isPluginRuleset, keyOfRuleset } from './shared/plugin.js';
import { cleanTable, rollTable, finder, TABLE_LIMITS } from './shared/gmtables.js';
import { NPC_LIMITS } from './shared/npcsheet.js';
import { cleanBoard, cleanItem, cleanLink, cleanBoards, boardFor, boardsFor, dropItem, copyItem, BOARD_LIMITS } from './shared/board.js';
import { builtinTables, builtinTable, campaignPack } from './shared/gmlib/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VERSION = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version;

/**
 * The campaigns saved in a data folder, most recently played first, for the desktop launcher:
 * [{ id, ruleset, scenes, scene, sheets, played (ms), thumb (file path or null),
 *    title, description, nextSession, players, sessions, writeups, lastWriteup }]  (the campaign page's bits)
 */
/**
 * Delete a campaign by moving its files into DATA_DIR/deleted/<id>-<date>/ (its saved game, its thumbnail and
 * anything else named after it in rooms/), so a mistake can be undone by moving them back. Uploaded pictures and
 * music stay where they are (other games may use the same files). → the folder they went to, or null.
 */
export function binCampaign(dataDir, id) {
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(String(id))) throw new Error('That isn’t a campaign name');
  const dir = path.join(dataDir, 'rooms');
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f === `${id}.json` || f.startsWith(`${id}.`)); } catch { return null; }
  if (!files.includes(`${id}.json`)) throw new Error('There’s no campaign by that name');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const to = path.join(dataDir, 'deleted', `${id}-${stamp}`);
  fs.mkdirSync(to, { recursive: true });
  for (const f of files) fs.renameSync(path.join(dir, f), path.join(to, f));
  return to;
}

export function listCampaigns(dataDir) {
  const dir = path.join(dataDir, 'rooms');
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => /^[a-z0-9][a-z0-9-]{0,39}\.json$/.test(f)); } catch { return []; }
  const out = [];
  for (const f of files) {
    const id = f.slice(0, -5), file = path.join(dir, f);
    try {
      const st = fs.statSync(file);
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      const scenes = Array.isArray(d.scenes) ? d.scenes : d.scene ? [d.scene] : [];
      const active = scenes.find((x) => x.id === d.activeScene) || scenes[0];
      const thumb = path.join(dir, `${id}.thumb.jpg`);
      const thumbAt = fs.existsSync(thumb) ? fs.statSync(thumb).mtimeMs : 0;
      const page = normalPage(d.page);
      const players = Object.entries(d.played || {}).map(([name, p]) => ({ name, color: p.color, gm: !!p.gm, sessions: (p.days || []).length, last: (p.days || []).at(-1) }))
        .sort((a, b) => b.gm - a.gm || b.sessions - a.sessions);
      const last = page.log.at(-1);
      out.push({
        id, ruleset: d.settings?.ruleset || '', scenes: scenes.length, scene: active?.name || '',
        sheets: Array.isArray(d.sheets) ? d.sheets.length : 0,
        played: Math.max(st.mtimeMs, thumbAt), thumb: thumbAt ? thumb : null,
        title: page.title, description: page.description.slice(0, 1500), nextSession: page.nextSession, players,
        sessions: new Set(Object.values(d.played || {}).flatMap((p) => p.days || [])).size, writeups: page.log.length,
        lastWriteup: last ? { title: last.title, date: last.date, by: last.by, text: last.text.slice(0, 600) } : null,
      });
    } catch { /* unreadable: leave it out */ }
  }
  return out.sort((a, b) => b.played - a.played);
}

// ---------- the campaign page ----------
export const freshPage = () => ({ title: '', description: '', banner: null, nextSession: null, lookingForPlayers: false, log: [] });
export function normalPage(pg) {
  const out = { ...freshPage(), ...(pg && typeof pg === 'object' ? pg : {}) };
  if (!Array.isArray(out.log)) out.log = [];
  for (const e of out.log) if (!Array.isArray(e.replies)) e.replies = [];
  return out;
}
/** Today's date where the server is, as YYYY-MM-DD. */
export const localDay = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
/** "Forest of Fear - Flight into Darkness" → "forest-of-fear-flight-into-darkness" (a game's address). */
export const slugOf = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

const okDay = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null);

export function startServer(opts = {}) {
  const PORT = Number(opts.port ?? process.env.PORT ?? 3000);
  const HOST = opts.host || process.env.HOST || '0.0.0.0';
  const DATA_DIR = path.resolve(opts.dataDir || process.env.DATA_DIR || path.join(__dirname, 'data'));
  const VENDOR_DIR = opts.vendorDir || path.join(__dirname, 'public', 'vendor');
  const log = opts.quiet ? () => {} : console.log;
  const ROOMS_DIR = path.join(DATA_DIR, 'rooms');
  const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
  const devices = new DeviceHub({ log: (m) => log(m), ...(opts.deviceFetch && { fetchImpl: opts.deviceFetch }) });
  const lights = new HueLights(DATA_DIR, { log: (m) => console.log(m), ...(opts.hueRequest && { request: opts.hueRequest }), ...(opts.hueFetch && { fetchImpl: opts.hueFetch }) });
  const freeMusic = new FreeMusic(DATA_DIR, { fetchImpl: opts.freeMusicFetch || globalThis.fetch, log: (m) => console.log(m) });
  const CHAT_LIMIT = 500;
  fs.mkdirSync(ROOMS_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });

  // ---------- GM password ----------
  function loadGmPassword() {
    if (opts.gmPassword) return String(opts.gmPassword);
    if (process.env.GM_PASSWORD) return process.env.GM_PASSWORD;
    const file = path.join(DATA_DIR, 'gm-password.txt');
    if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
    const pw = crypto.randomBytes(6).toString('base64url');
    fs.writeFileSync(file, pw + '\n');
    log(`\n  No GM_PASSWORD set — generated one and saved it to ${file}`);
    return pw;
  }
  const GM_PASSWORD = loadGmPassword();
  // ---------- an add-on (Lantern Plus: logins, Lantern Server, the marketplace…) ----------
  // The core runs on its own (desktop app, npm start). An add-on can take over who's joining, add pages and
  // routes, socket events and browser scripts: see the hooks below (addon.setup / join / socket / playTime / stop).
  const addon = opts.addon || null;
  // ---------- Lantern Connect (connect.js): requests out to Home Assistant and web addresses, webhooks in ----------
  // Who may use it and reach this computer's own network: the add-on decides (Lantern Plus: admins only for local
  // addresses). With no add-on the host is the GM on their own computer, so everything is allowed.
  const connectPolicy = (name) => (addon?.connectPolicy ? addon.connectPolicy(name) : addon ? { use: true, local: false } : { use: true, local: true });
  const connectHub = new Connect(DATA_DIR, { log: (m) => log(m), policy: connectPolicy, ...(opts.connectRequest && { request: opts.connectRequest }), ...(opts.connectLookup && { lookup: opts.connectLookup }) });
  { // every device API event also goes to Connect's subscriptions (only what every player can see)
    const emitRaw = devices.emit.bind(devices);
    devices.emit = (room, type, data = {}) => {
      emitRaw(room, type, data);
      if (type === 'hello' || !room?.connect) return;
      const ev = { type, at: Date.now(), game: room.id, title: normalPage(room.page).title || room.id, ...data };
      connectHub.event(room, ev);
      if (type !== 'mqtt') mqttBroker.out(room, ev); // Lantern's own MQTT endpoint, for GMs' Home Assistants
    };
  }
  // ---------- Lantern's own MQTT endpoint: wss://<this server>/mqtt (ws:// on a LAN) ----------
  // For GMs whose Home Assistant (or Node-RED) can't be reached from here: it signs in to Lantern instead. One login per
  // game (user = the game's short name, password = its broker key, switched on in Connect ▸ Listening). Each game sees
  // only lantern/<game>/…: Lantern publishes its events to lantern/<game>/<type> (scene and combat kept, retained), and
  // messages a client publishes to lantern/<game>/in/… become `mqtt` events (requests, logic, the log).
  const mqttBroker = (() => {
    let broker = null;
    let starting = null;
    let wss = null;
    const rate = new Map();
    const prefix = (id) => `lantern/${id}/`;
    const start = () => (starting ||= (async () => {
      broker = await Aedes.createBroker({ concurrency: 50, heartbeatInterval: 60000, connectTimeout: 10000 });
      broker.authenticate = (client, user, pass, done) => {
        const id = String(user || '').toLowerCase();
        const bad = () => { const e = new Error('Bad user name or password'); e.returnCode = 4; done(e, null); };
        if (!okRoomId(id) || !(rooms.has(id) || fs.existsSync(path.join(ROOMS_DIR, `${id}.json`)))) return bad();
        const room = getRoom(id);
        const b = room.connect?.broker;
        if (!b?.on || !b.key || !safeEqual(b.key, String(pass || ''))) return bad();
        if (clientsOf(id).length >= CONNECT_LIMITS.brokerClients) { const e = new Error('Too many at once'); e.returnCode = 3; return done(e, null); }
        client.lanternRoom = id;
        done(null, true);
      };
      broker.authorizeSubscribe = (client, sub, done) => {
        const id = client.lanternRoom;
        if (!id || !(sub.topic === `lantern/${id}/#` || sub.topic.startsWith(prefix(id)))) return done(null, null); // refused (128), still signed in
        done(null, sub);
      };
      broker.authorizePublish = (client, packet, done) => {
        const id = client.lanternRoom;
        const pre = `${prefix(id)}in/`;
        if (!id || !packet.topic.startsWith(pre) || packet.topic.length > CONNECT_LIMITS.topic) return done(new Error('Publish to lantern/<your game>/in/…'));
        if (packet.payload?.length > CONNECT_LIMITS.mqttPayload) return done(new Error('Too big'));
        packet.retain = false;
        done(null);
        const room = rooms.get(id);
        if (room && !room.deleted) incoming(room, 'Lantern’s MQTT', packet.topic.slice(prefix(id).length), packet.payload);
      };
      broker.authorizeForward = (client, packet) => (client.lanternRoom && packet.topic.startsWith(prefix(client.lanternRoom)) ? packet : null);
      wss = new WebSocketServer({ noServer: true, maxPayload: CONNECT_LIMITS.mqttPayload + 1024, handleProtocols: (ps) => (ps.has('mqtt') ? 'mqtt' : [...ps][0] || false) });
      return broker;
    })());
    function clientsOf(id) { return broker ? Object.values(broker.clients || {}).filter((c) => c.lanternRoom === id) : []; }
    return {
      clientsOf,
      /** An upgrade on /mqtt: hand it to the broker (started on first use). */
      upgrade(req, socket, head) {
        start().then(() => wss.handleUpgrade(req, socket, head, (ws) => broker.handle(createWebSocketStream(ws), req)), () => socket.destroy());
      },
      out(room, ev) {
        if (!broker || !room.connect?.broker?.on || !clientsOf(room.id).length) return;
        const retain = ['scene', 'combat'].includes(ev.type);
        broker.publish({ cmd: 'publish', topic: `${prefix(room.id)}${ev.type}`, payload: Buffer.from(JSON.stringify(ev)), qos: 0, retain, dup: false }, () => {});
      },
      kick(id) { for (const c of clientsOf(id)) c.close(); },
      stop() { try { broker?.close(); wss?.close(); } catch { /* closing */ } },
      rate,
    };
  })();
  /** An MQTT message for a game (from the GM's broker, or Lantern's own endpoint): an `mqtt` event, 30 per 10 s. */
  function incoming(room, from, topic, payload) {
    const now = Date.now();
    room.mqttRate = (room.mqttRate || []).filter((t) => now - t < 10e3);
    if (room.mqttRate.length >= CONNECT_LIMITS.hookRate) {
      if (!room.mqttDropped) connectHub.note(room, { at: now, dir: 'in', name: from, why: 'mqtt', ok: false, error: 'Too many MQTT messages: some were dropped' });
      room.mqttDropped = true;
      return;
    }
    room.mqttDropped = false;
    room.mqttRate.push(now);
    const ev = mqttEvent(topic, payload, from);
    connectHub.note(room, { at: now, dir: 'in', name: from, why: `mqtt ${topic}`.slice(0, 120), ok: true, answer: ev.text.slice(0, 300) });
    save(room);
    devices.emit(room, 'mqtt', { topic: ev.topic, connection: from, text: ev.text, data: ev.data });
    logic.fire(room, 'connect', { who: '', gm: false, connect: { source: 'mqtt', name: ev.topic, connection: from, data: ev.data }, text: ev.text.slice(0, 500) });
  }
  const safeEqual = (a, b) => {
    const x = Buffer.from(String(a)), y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
  };

  // ---------- helpers ----------
  const uid = () => crypto.randomBytes(8).toString('hex');
  const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
  const num = (v, def = 0, min = -1e7, max = 1e7) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
  };
  const okRoomId = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(id);
  const okColor = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : null);
  const okImage = (u) => (typeof u === 'string' && /^\/uploads\/[a-f0-9]{16,40}\.(png|jpe?g|webp|gif)$/.test(u) ? u : null);
  const cleanName = (n) => str(n, 32).replace(/[\u0000-\u001f<>]/g, '').trim();

  // ---------- rooms ----------
  const rooms = new Map(); // id -> room

  // ---------- scenes ----------
  // A campaign has any number of scenes (maps). Players all see the active scene; the GM can look at any.
  const MAX_SCENES = 200;
  const freshFog = () => ({ mode: 'off', ops: [], explored: null, shared: true, radius: 0 });
  function freshScene(name = 'New scene', map = {}) {
    return {
      id: uid(), name,
      map: {
        image: null, width: 2800, height: 2100,
        gridSize: 70, offsetX: 0, offsetY: 0, showGrid: true,
        gridColor: '#000000', gridOpacity: 0.3, unitsPerSquare: 1.5, unitName: 'm', ...map,
      },
      tokens: [],
      fog: freshFog(),   // mode: 'off' | 'manual' (GM reveals by hand) | 'sight' (walls and line of sight)
      drawings: [],
      walls: [],
      playerDraw: true,
      dice: 'screen', // 3D dice: 'screen' (over everyone's screen), 'table' (on the map, knocking tokens about) or 'off'
      devices: [],    // security on a generated map: cameras, door locks, alarm, turrets (see 'scene:build')
      fx: [],         // map effects left on the scene: fire, water, smoke, magic circles (shared/fx.js)
      zones: [],      // areas the GM drew for the logic editor (Token enters area): only the GM sees them
    };
  }
  const MAX_ZONES = 50;
  const cleanZone = (z, old = {}) => ({
    id: old.id || (typeof z.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(z.id) ? z.id : uid()),
    name: str(z.name ?? old.name ?? '', 40).trim() || 'Area',
    x: Math.round(num(z.x, old.x ?? 0, -50000, 50000)), y: Math.round(num(z.y, old.y ?? 0, -50000, 50000)),
    w: Math.round(num(z.w, old.w ?? 70, 10, 50000)), h: Math.round(num(z.h, old.h ?? 70, 10, 50000)),
    color: okColor(z.color) || old.color || '#e0a030',
  });
  const CAMERA_HALF = 0.65; // a camera sees about 75 degrees either way of where it points
  const DEVICE_TYPES = ['camera', 'lock', 'alarm', 'turret'];
  const DEVICE_STATES = { camera: ['live', 'looped', 'dark'], lock: ['locked', 'unlocked', 'sealed'], alarm: ['armed', 'disarmed', 'triggered'], turret: ['active', 'safe', 'slaved'] };
  function normaliseScene(sc) {
    const base = freshScene(sc.name || 'Scene');
    const fog = { ...freshFog(), ...(sc.fog || {}) };
    if (!['off', 'manual', 'sight'].includes(fog.mode)) fog.mode = sc.fog?.enabled ? 'manual' : 'off';
    delete fog.enabled;
    return { ...base, ...sc, id: sc.id || base.id, map: { ...base.map, ...(sc.map || {}) }, fog,
      tokens: sc.tokens || [], drawings: sc.drawings || [], walls: sc.walls || [], devices: sc.devices || [],
      fx: (Array.isArray(sc.fx) ? sc.fx : []).flatMap((f) => { try { return [{ id: typeof f.id === 'string' ? f.id.slice(0, 32) : uid(), ...cleanFx(f) }]; } catch { return []; } }),
      zones: (Array.isArray(sc.zones) ? sc.zones : []).slice(0, MAX_ZONES).map((z) => cleanZone(z || {})) };
  }
  const sceneById = (room, id) => room.scenes.find((x) => x.id === id) || null;
  const activeScene = (room) => sceneById(room, room.activeScene) || room.scenes[0];
  /** The scene this person is looking at: players always see the active one; the GM can preview others. */
  const sceneOf = (room, viewer) => (viewer?.isGM && viewer.view && sceneById(room, viewer.view)) || activeScene(room);
  const allTokens = (room) => room.scenes.flatMap((sc) => sc.tokens);
  function findToken(room, id) {
    for (const sc of room.scenes) { const t = sc.tokens.find((x) => x.id === id); if (t) return { sc, t }; }
    return { sc: null, t: null };
  }

  function freshRoom(id) {
    const first = freshScene('Scene 1');
    return {
      id,
      scenes: [first],
      activeScene: first.id,
      sheets: [],
      chat: [],
      settings: { ruleset: null },
      combat: freshCombat(),
      notes: [],
      noteFolders: {}, // folders made in the Notes tab, empty ones included: { [owner ('' = the GM)]: ['Chapter 1/Clues', …] }
      audio: SB.freshAudio(),
      propState: {},  // per prop collection: { state: { key: string }, version }
      page: freshPage(), // the campaign's own page: description, banner, next session, session write-ups
      played: {},     // who has played, and on which days: { [name]: { days: ['2026-11-26'], color, gm, last } }
      handouts: [],   // the GM's picture handouts: { id, name, group, image, width, height, shown }
      diceStyles: {}, // custom dice, per person: { name: { body, body2, ink, finish, pattern, picture } } (shared/dicestyle.js)
      propShares: {}, // per prop collection, per page: { [file]: 'all' | [player names] } who've been shown it
      tables: [],     // the GM's own random tables (shared/gmtables.js); built-in ones live in shared/gmlib/
      npcs: [],       // the GM's NPC library: { id, name, system, group, about, image, data } (shared/npcsheet.js)
    };
  }
  const persisted = ({ id, scenes, activeScene: active, sheets, chat, settings, combat, notes, noteFolders, audio, propState, propShares, handouts, page, played, diceStyles, tables, npcs, clocks, cues, sceneLog, displayKey, deviceKeys, webhooks, market, calendar, connect, boards, logic }) => ({ id, scenes, activeScene: active, sheets, chat, settings, combat, notes, noteFolders, audio: SB.saveAudio(audio), propState, propShares, handouts, page, played, diceStyles, tables, npcs, clocks, cues, sceneLog, displayKey, deviceKeys, webhooks, market, calendar: calendar || undefined, connect: connect && { ...connect }, boards, logic: logic ? { ...logic } : undefined });

  function getRoom(id) {
    if (rooms.has(id)) return rooms.get(id);
    const file = path.join(ROOMS_DIR, `${id}.json`);
    let room;
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      room = { ...freshRoom(id), ...saved };
      if (!Array.isArray(saved.scenes)) room.scenes = null; // older save: converted from saved.scene below
    } catch {
      room = freshRoom(id);
    }
    room.audio = SB.loadAudio(room.audio);
    room.propState ||= {};
    room.diceStyles = Object.fromEntries(Object.entries(room.diceStyles || {}).map(([k, v]) => [k, cleanDiceStyle(v)]).filter(([, v]) => v));
    room.propShares ||= {};
    room.tables = Array.isArray(room.tables) ? room.tables : [];
    room.npcs = Array.isArray(room.npcs) ? room.npcs : [];
    room.noteFolders = cleanNoteFolders(room.noteFolders);
    room.connect = cleanConnect(room.connect || {});
    if (room.connect.connections.some((c) => c.kind === 'mqtt' && c.topics?.length)) setImmediate(() => { if (!room.deleted) connectHub.syncLinks(room); }); // listen to the GM's broker while the game is loaded
    room.calendar = room.calendar ? CAL.cleanCalendar(room.calendar, room.settings?.ruleset) : null; // null = the ruleset's default, until the GM changes it
    room.boards = cleanBoards(room.boards, uid);
    room.logic = cleanLogic(room.logic); // the logic editor's flows, variables and waiting runs (logic.js)
    // 0.14 shared whole collections ('all' or [names]); now it's page by page. Rebuild from the "shown" cards in chat.
    for (const [coll, v] of Object.entries(room.propShares)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) continue;
      const pages = {};
      for (const m of room.chat) {
        if (m.kind !== 'prop' || m.coll !== coll) continue;
        const to = m.to?.length ? m.to : 'all';
        const cur = pages[m.file];
        pages[m.file] = to === 'all' || cur === 'all' ? 'all' : [...new Set([...(cur || []), ...to])];
      }
      room.propShares[coll] = pages;
    }
    room.propStreams = new Map(); // collection -> Set of open event streams
    // campaigns from before scenes had a single map: it becomes Scene 1
    if (!Array.isArray(room.scenes) || !room.scenes.length) {
      const old = room.scene;
      const first = freshScene('Scene 1');
      if (old) Object.assign(first, { map: { ...first.map, ...old.map }, tokens: old.tokens || [], fog: { ...freshFog(), ops: old.fog?.ops || [], mode: old.fog?.enabled ? 'manual' : 'off' } });
      room.scenes = [first];
    }
    delete room.scene;
    room.scenes = room.scenes.map(normaliseScene);
    if (!sceneById(room, room.activeScene)) room.activeScene = room.scenes[0].id;
    room.audioTimer = null;
    room.sockets = new Set();
    room.saveTimer = null;
    room.sceneTimer = null;
    room.sheetsTimer = null;
    rooms.set(id, room);
    return room;
  }

  /** Delete a campaign: everyone at its table is sent away, then its files go to DATA_DIR/deleted/. */
  function deleteRoom(id) {
    const room = rooms.get(id);
    if (room) {
      for (const k of Object.keys(room)) if (/Timer$/.test(k)) clearTimeout(room[k]);
      room.deleted = true;
      for (const s of [...room.sockets]) { s.emit('room:deleted', { room: id }); s.disconnect(true); }
      rooms.delete(id);
      // not saved yet (a game made a moment ago): save it now, so what's deleted can still be put back
      const file = path.join(ROOMS_DIR, `${id}.json`);
      if (!fs.existsSync(file)) { fs.mkdirSync(ROOMS_DIR, { recursive: true }); fs.writeFileSync(file, JSON.stringify(persisted(room))); }
    }
    devices.close(id);
    connectHub.closeRoom(id);
    for (const c of mqttBroker.clientsOf(id)) c.close();
    return binCampaign(DATA_DIR, id);
  }

  function save(room) {
    if (room.deleted) return;
    clearTimeout(room.saveTimer);
    room.saveTimer = setTimeout(() => {
      const file = path.join(ROOMS_DIR, `${room.id}.json`);
      const tmp = file + '.tmp';
      fs.writeFile(tmp, JSON.stringify(persisted(room)), (err) => {
        if (err) return console.error('save failed', err);
        fs.rename(tmp, file, (e) => e && console.error('save rename failed', e));
      });
    }, 800);
  }

  // ---------- per-viewer filtering ----------
  const canSeeDrawing = (d, viewer) => viewer.isGM || !d.gmOnly;
  function sceneFor(room, viewer) {
    const sc = sceneOf(room, viewer);
    return {
      ...sc,
      active: sc.id === room.activeScene,
      tokens: viewer.isGM ? sc.tokens : sc.tokens.filter((t) => !V.secretToken(t)),
      drawings: sc.drawings.filter((d) => canSeeDrawing(d, viewer)),
      // a secret door is just wall to players until it has been opened once
      walls: viewer.isGM ? sc.walls : sc.walls.map((w) => (w.secret && !w.found ? { id: w.id, a: w.a, b: w.b, kind: 'wall' } : w)),
      // players only learn about cameras the crew has hacked into (they see through them)
      devices: viewer.isGM ? sc.devices : sc.devices.filter((d) => d.type === 'camera' && d.state === 'looped'),
      fx: viewer.isGM ? sc.fx : sc.fx.filter((f) => f.layer !== 'gm'), // effects on the GM layer stay with the GM
      zones: viewer.isGM ? sc.zones || [] : [], // the logic editor's areas are the GM's secret
    };
  }
  /** Hacked cameras the party can see through, as viewpoints with a cone. */
  function cameraViews(sc, segs) {
    return sc.devices.filter((d) => d.type === 'camera' && d.state === 'looped').map((d) => ({
      origin: [d.x, d.y], poly: V.visibilityPolygon([d.x, d.y], segs), cone: { dir: d.dir || 0, half: CAMERA_HALF, range: (d.range || 8) * sc.map.gridSize },
    }));
  }
  /** The GM's list of scenes (players just learn the active scene's name). */
  function sendSceneList(room) {
    const list = room.scenes.map((sc) => ({ id: sc.id, name: sc.name, image: sc.map.image, tokens: sc.tokens.length, fog: sc.fog.mode }));
    for (const s of room.sockets) {
      s.emit('scenes', s.data.isGM
        ? { list, active: room.activeScene, view: sceneOf(room, s.data).id }
        : { list: [], active: room.activeScene, view: room.activeScene });
    }
  }
  /** After tokens move or doors open: remember what the party has now seen. */
  function updateExplored(sc) {
    if (sc.fog.mode !== 'sight') return false;
    const g = V.exploredGrid(sc);
    const segs = V.blockingSegments(sc);
    const radius = (sc.fog.radius || 0) * sc.map.gridSize;
    let changed = false;
    for (const t of sc.tokens) {
      if (V.secretToken(t) || !V.isPlayerToken(t)) continue;
      const origin = V.tokenCenter(t, sc.map.gridSize);
      if (V.markExplored(g, { origin, poly: V.visibilityPolygon(origin, segs) }, radius)) changed = true;
    }
    for (const v of cameraViews(sc, segs)) if (V.markExplored(g, v)) changed = true;
    if (changed || !sc.fog.explored) sc.fog.explored = V.packExplored(g);
    return changed;
  }
  const canSeeSheet = (sheet, viewer) => viewer.isGM || sheet.owner === viewer.name || sheet.shared;
  const canEditSheet = (sheet, viewer) => viewer.isGM || sheet.owner === viewer.name;
  const sheetsFor = (room, viewer) => room.sheets.filter((s) => canSeeSheet(s, viewer));
  const canSeeMsg = (m, viewer) =>
    m.visibility === 'all' || viewer.isGM || m.from === viewer.name || (m.to || []).includes(viewer.name);
  const canMoveToken = (t, viewer) =>
    viewer.isGM || (!t.locked && V.layerOf(t) === 'tokens' && (t.owners || []).some((o) => o === '*' || o === viewer.name));

  function sendScene(room) {
    // coalesce bursts (token drags) into ~30fps updates
    if (room.sceneTimer) return;
    room.sceneTimer = setTimeout(() => {
      room.sceneTimer = null;
      for (const s of room.sockets) s.emit('scene', sceneFor(room, s.data));
      devices.changed(room, 'party', partyView(activeScene(room)));
      try { checkZones(room); } catch (e) { log(`areas: ${e.message}`); }
    }, 33);
  }
  /**
   * The logic editor's areas: which tokens are inside each one, so a token going in or out fires Token enters area.
   * The first look at an area only notes who's there (loading a game doesn't set everything off).
   */
  function checkZones(room) {
    const seen = (room.zoneSeen ||= new Map());
    for (const sc of room.scenes) {
      if (!sc.zones?.length) continue;
      const g = sc.map.gridSize;
      for (const z of sc.zones) {
        const inside = new Set(sc.tokens.filter((t) => !V.isScenery(t) && V.inBox(...V.tokenCenter(t, g), z)).map((t) => t.id));
        const before = seen.get(z.id);
        seen.set(z.id, inside);
        if (!before || !room.logic?.flows?.length) continue;
        for (const id of inside) if (!before.has(id)) zoneEvent(room, sc, z, id, 'enter');
        for (const id of before) if (!inside.has(id) && sc.tokens.some((t) => t.id === id)) zoneEvent(room, sc, z, id, 'leave');
      }
    }
  }
  const logicToken = (t) => ({ id: t.id, label: t.label || '', sheetId: t.sheetId || null, npc: !(t.owners || []).length });
  function zoneEvent(room, sc, z, id, event) {
    const t = sc.tokens.find((x) => x.id === id);
    if (!t) return;
    const owners = (t.owners || []).filter((o) => o !== '*');
    logic.fire(room, 'zone', { who: owners[0] || '', gm: !owners.length, token: logicToken(t), zone: { id: z.id, name: z.name }, scene: { id: sc.id, name: sc.name }, event }, { depth: 0 });
  }
  function findZone(room, id) {
    for (const sc of room.scenes) { const z = (sc.zones || []).find((x) => x.id === id); if (z) return { sc, z }; }
    return { sc: null, z: null };
  }
  /** Put a token somewhere inside an area, on the grid, and count it as already there (so it doesn't set the area off). */
  function placeInZone(room, t, z, sc) {
    const g = sc.map.gridSize, size = (t.size || 1) * g;
    const spareX = Math.max(0, z.w - size), spareY = Math.max(0, z.h - size);
    const snap = (v, lo, spare) => Math.min(lo + spare, Math.max(lo, Math.round((lo + Math.random() * spare) / g) * g));
    t.x = snap(0, z.x, spareX); t.y = snap(0, z.y, spareY);
    room.zoneSeen?.get(z.id)?.add(t.id);
  }
  function sendSheets(room) {
    if (room.sheetsTimer) return;
    room.sheetsTimer = setTimeout(() => {
      room.sheetsTimer = null;
      for (const s of room.sockets) s.emit('sheets', sheetsFor(room, s.data));
    }, 60);
  }
  function sendPresence(room) {
    const users = [...room.sockets].filter((s) => !s.data?.display).map((s) => ({ name: s.data.name, isGM: s.data.isGM, color: s.data.color, av: !!room.av?.has(s.id) }));
    for (const s of room.sockets) s.emit('presence', users);
    devices.changed(room, 'players', users.map((u) => ({ name: u.name, gm: u.isGM })));
    markPlayed(room);
  }
  // A day counts as a session for everyone there when at least two people are in the game together
  // (the GM prepping on their own doesn't count).
  function markPlayed(room) {
    const here = new Map();
    for (const s of room.sockets) if (s.data?.name && !s.data.display) here.set(s.data.name, s.data);
    if (here.size < 2) return;
    const day = localDay();
    room.played ||= {};
    let changed = false;
    for (const [name, d] of here) {
      const p = room.played[name] ||= { days: [], color: d.color, gm: false };
      if (d.isGM) p.gm = true;
      p.color = d.color;
      if (p.days.at(-1) !== day) { p.days.push(day); if (p.days.length > 1000) p.days.shift(); changed = true; }
      p.last = Date.now();
    }
    if (changed) { sendPage(room); save(room); }
  }
  // Time at the table: counted per person while they're joined, onto their account (with logins) and
  // onto the campaign's list of players. Credited when they leave, and every 10 minutes so a crash loses little.
  function creditTime(s, room) {
    const d = s.data;
    if (!d?.name || !d.since || d.display) return;
    const ms = Math.min(Date.now() - d.since, 16 * 3600e3);
    d.since = Date.now();
    if (ms < 1000) return;
    addon?.playTime?.(d.name, room.id, ms);
    const p = room.played?.[d.name];
    if (p) { p.ms = (p.ms || 0) + ms; save(room); }
  }
  setInterval(() => { for (const room of rooms.values()) for (const s of room.sockets) creditTime(s, room); }, 10 * 60e3).unref?.();
  /** Everything on the campaign page, as everyone sees it. */
  function pageFor(room) {
    const players = Object.entries(room.played || {}).map(([name, p]) => ({ name, color: p.color, gm: !!p.gm, sessions: p.days.length, first: p.days[0], last: p.days.at(-1), hours: Math.round((p.ms || 0) / 360e3) / 10 }))
      .sort((a, b) => b.gm - a.gm || b.sessions - a.sessions || a.name.localeCompare(b.name));
    const sessions = new Set(Object.values(room.played || {}).flatMap((p) => p.days)).size;
    const page = normalPage(room.page);
    // the recap is only everyone's once the GM publishes it (the GM gets drafts through recap:*)
    const recap = cleanRecap(page.recap);
    return { id: room.id, ruleset: room.settings?.ruleset || '', ...page, recap: recap?.published ? recap : null, players, sessions, thumb: fs.existsSync(path.join(ROOMS_DIR, `${room.id}.thumb.jpg`)) };
  }
  function sendPage(room) { const pg = pageFor(room); for (const s of room.sockets) s.emit('page', pg); }
  let libraryTimer = null;
  function sendLibraryAll() {
    if (libraryTimer) return;
    libraryTimer = setTimeout(() => {
      libraryTimer = null;
      for (const room of rooms.values()) for (const s of room.sockets) s.emit('library', library.listFor(room.id, s.data));
    }, 150);
  }
  function sendCombat(room) {
    for (const s of room.sockets) s.emit('combat', combatFor(room.combat, s.data));
    devices.changed(room, 'combat', combatView(combatFor(room.combat, { isGM: false })));
  }
  function sendNotes(room) {
    for (const s of room.sockets) {
      s.emit('notes', room.notes.filter((n) => noteVisible(n, s.data)));
      // your own empty folders (players never see the GM's: a folder name can give a plot away)
      s.emit('notes:folders', room.noteFolders[s.data.isGM ? '' : s.data.name] || []);
    }
  }
  // Everyone gets the same audio state plus the server's clock, so they can work out where the music is.
  function sendAudio(room) {
    const payload = { ...room.audio, serverNow: Date.now() };
    for (const s of room.sockets) s.emit('audio', payload);
    scheduleAudio(room);
  }
  function scheduleAudio(room) {
    clearTimeout(room.audioTimer);
    const at = SB.musicEndsAt(room.audio);
    if (at == null) return;
    room.audioTimer = setTimeout(() => {
      room.audioTimer = null;
      if (SB.musicEndsAt(room.audio) !== at) return;
      SB.advanceMusic(room.audio, Date.now());
      sendAudio(room); save(room);
    }, Math.max(0, at - Date.now()) + 250);
    room.audioTimer.unref?.();
  }

  // progress clocks (any game; Forged in the Dark leans on them): everyone sees them, except the GM's secret ones
  const CLOCK_SIZES = [4, 6, 8, 10, 12];
  // Traveller's market (shared/travmarket.js): the GM sets it up at a world and opens it; players buy onto their sheets.
  // Catalogues a GM loads from their own books live in DATA_DIR/market-catalogues/<id>.json (server-wide, so every
  // Traveller game here can pick one); a game's market only names the one it uses.
  const CATALOGUE_DIR = path.join(DATA_DIR, 'market-catalogues');
  const catalogueCache = new Map(); // id -> { mtime, name, items }
  function catalogueGet(id) {
    if (!id || !/^[a-z0-9-]{1,40}$/.test(id)) return null;
    const file = path.join(CATALOGUE_DIR, `${id}.json`);
    let st; try { st = fs.statSync(file); } catch { catalogueCache.delete(id); return null; }
    const hit = catalogueCache.get(id);
    if (hit && hit.mtime === st.mtimeMs) return hit;
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      const items = cleanCatalogue(Array.isArray(j) ? j : j.items).map((x) => ({ ...x, id: `c-${x.id}` }));
      const c = { id, mtime: st.mtimeMs, name: str(j.name, 80) || id, items };
      catalogueCache.set(id, c);
      return c;
    } catch (e) { console.warn(`[market] can't read ${file}: ${e.message}`); return null; }
  }
  function catalogueList() {
    let files = [];
    try { files = fs.readdirSync(CATALOGUE_DIR).filter((f) => f.endsWith('.json')); } catch { /* none yet */ }
    return files.map((f) => catalogueGet(f.slice(0, -5))).filter(Boolean).map((c) => ({ id: c.id, name: c.name, count: c.items.length }));
  }
  const marketOf = (room) => (room.market = cleanMarket({}, room.market || undefined));
  /** The market as sent: the chosen catalogue's items filled in; GMs also get the catalogues to choose from. */
  function marketFull(room, isGM) {
    const m = marketOf(room);
    if (!m.open && !isGM) return { open: false };
    const c = catalogueGet(m.catalogue);
    return { ...m, items: c?.items || [], catalogueName: c?.name || '', ...(isGM ? { catalogues: catalogueList() } : {}) };
  }
  function sendMarket(room) {
    const on = room.settings.ruleset === 'traveller';
    for (const s of room.sockets) s.emit('market', on ? marketFull(room, !!s.data?.isGM) : null);
  }
  // investigation boards (shared/board.js): everyone gets the shared ones without hidden evidence; GMs get all
  function sendBoards(room) {
    for (const s of room.sockets) if (!s.data?.display) s.emit('boards', boardsFor(room.boards, !!s.data?.isGM));
  }
  function sendBoard(room, board) {
    for (const s of room.sockets) {
      if (s.data?.display) continue;
      const b = boardFor(board, !!s.data?.isGM);
      if (b) s.emit('board', b);
    }
  }
  const clocksFor = (room, isGM) => (room.clocks || []).filter((c) => isGM || !c.secret);
  function sendClocks(room) {
    for (const s of room.sockets) s.emit('clocks', clocksFor(room, !!s.data?.isGM));
    devices.changed(room, 'clocks', clocksView(room.clocks));
  }
  // the in-game calendar: the ruleset's default until the GM changes something (then it's kept in room.calendar)
  const calendarOf = (room) => room.calendar || CAL.defaultCalendar(room.settings.ruleset);
  const keepCalendar = (room) => (room.calendar ||= CAL.cleanCalendar(calendarOf(room), room.settings.ruleset));
  function sendCalendar(room) {
    const cal = calendarOf(room);
    for (const s of room.sockets) s.emit('calendar', CAL.calendarFor(cal, !!s.data?.isGM));
  }
  /** Chat lines for a date change: the new date, then events passed on the way (secret ones to the GM only). */
  function announceDate(room, cal, from, lead) {
    const when = `${CAL.formatDate(cal, cal.day)}${cal.showTime ? `, ${CAL.formatTime(cal.minute)}` : ''}`;
    postMessage(room, { kind: 'text', from: 'Lantern', isGM: true, visibility: 'all', to: [], text: `📅 ${lead}It is now ${when}.` });
    const hits = CAL.eventsBetween(cal, from, cal.day).slice(0, 12);
    for (const secret of [false, true]) {
      const list = hits.filter((h) => h.event.secret === secret);
      if (!list.length) continue;
      const lines = list.map((h) => `• ${CAL.formatDate(cal, h.day, { short: true })}: ${h.event.title}`).join('\n');
      postMessage(room, { kind: 'text', from: 'Lantern', isGM: true, visibility: secret ? 'gm' : 'all', to: [], text: `📅 ${secret ? 'Secret events' : 'On the calendar'}:\n${lines}` });
    }
  }
  // table displays (TVs and second screens): their size in inches, for the GM's frame on the map
  const displaysOf = (room) => [...room.sockets].filter((s) => s.data?.display).map((s) => ({ id: s.id, ...(s.data.size || {}) }));
  function sendDisplays(room) { const list = displaysOf(room); for (const s of room.sockets) if (s.data?.isGM) s.emit('displays', list); }
  // GM cues (shortcut keys for music, ambience, effects and lights): GM sockets only
  function sendCues(room) {
    room.cues = cleanCues(room.cues, uid);
    for (const s of room.sockets) if (s.data?.isGM) s.emit('cues', room.cues);
  }
  const sendLights = (room) => { for (const s of room.sockets) if (s.data?.isGM) s.emit('lights', lights.status()); };
  // the colour glow on everyone's screen (kept so late joiners see it too; not saved)
  const sendMood = (room) => { if (!room) return; io.to(room.id).emit('mood', room.mood || null); devices.emit(room, 'mood', { mood: room.mood || null }); };
  /** Run a cue's actions in order. Returns what couldn't be done (a missing track, no lights), for the GM's toast. */
  async function runCue(room, cue) {
    if (cue.name) devices.emit(room, 'cue', { name: cue.name });
    const a = room.audio;
    const now = Date.now();
    const misses = [];
    let audioChanged = false;
    const tr = (act, kind) => {
      const t = SB.trackById(a, act.track);
      if (!t || t.kind !== kind) { misses.push(`${CUE_ACTIONS[act.type].label}: the track has gone`); return null; }
      return t;
    };
    for (const act of cue.actions) {
      switch (act.type) {
        case 'music.play': { const t = tr(act, 'music'); if (t) { SB.playMusic(a, t.id, now); audioChanged = true; } break; }
        case 'music.toggle':
          if (a.music.playing) SB.pauseMusic(a, now);
          else if (a.music.trackId) SB.resumeMusic(a, now);
          else { const first = SB.musicTracks(a)[0]; if (first) SB.playMusic(a, first.id, now); }
          audioChanged = true; break;
        case 'music.next': case 'music.prev': {
          const id = act.type === 'music.next' ? SB.nextMusicId(a) : SB.prevMusicId(a);
          if (id) { SB.playMusic(a, id, now); audioChanged = true; }
          break;
        }
        case 'music.stop': SB.stopMusic(a); audioChanged = true; break;
        case 'music.louder': a.music.volume = Math.min(1, Math.round((a.music.volume + 0.1) * 10) / 10); audioChanged = true; break;
        case 'music.quieter': a.music.volume = Math.max(0, Math.round((a.music.volume - 0.1) * 10) / 10); audioChanged = true; break;
        case 'ambience.on': case 'ambience.off': case 'ambience.toggle': {
          const t = tr(act, 'ambience');
          if (t) {
            const on = act.type === 'ambience.toggle' ? !a.ambience.includes(t.id) : act.type === 'ambience.on';
            SB.setAmbience(a, t.id, on); audioChanged = true;
          }
          break;
        }
        case 'ambience.clear': a.ambience = []; audioChanged = true; break;
        case 'effect.play': { const t = tr(act, 'effect'); if (t) io.to(room.id).emit('audio:effect', { id: t.id, url: t.url, volume: t.volume, name: t.name }); break; }
        case 'audio.stop': SB.stopMusic(a); a.ambience = []; audioChanged = true; break;
        case 'lights.look': {
          const l = cleanLook(act);
          if (l.screen) { room.mood = { color: l.color, bri: l.bri, fx: l.fx, fade: l.fade, at: now }; sendMood(room); }
          if (lights.ready) lights.look(l).catch(() => {});
          else if (!l.screen) misses.push('No Hue bridge paired yet');
          break;
        }
        case 'lights.flash':
          if (act.screen) io.to(room.id).emit('mood:flash', { color: act.color });
          devices.emit(room, 'flash', { color: act.color });
          if (lights.ready) lights.flash(act.color).catch(() => {});
          break;
        case 'lights.off':
          if (lights.ready) lights.off().catch(() => {});
          room.mood = null; sendMood(room);
          break;
        case 'lights.clear': room.mood = null; sendMood(room); break;
        case 'connect.send': {
          const req = room.connect?.requests.find((r) => r.id === act.request);
          if (!req) { misses.push('Connect: the request has gone'); break; }
          const r = await connectHub.send(room, req, { type: 'cue', at: now, game: room.id, title: normalPage(room.page).title || room.id, name: cue.name || '', cue: { name: cue.name || '' } }, { why: `cue ${cue.name || ''}`.trim() });
          if (!r.ok) misses.push(`Connect: ${req.name}: ${r.error || `answered ${r.status}`}`);
          break;
        }
        default: break;
      }
    }
    if (audioChanged) { sendAudio(room); save(room); }
    return misses;
  }

  // ---------- the logic editor (logic.js runs the flows; these are its actions that change the game) ----------
  const toGMs = (room, evt, data) => { for (const s of room.sockets) if (s.data?.isGM) s.emit(evt, data); };
  const logic = createLogic({ act: logicAct, toGMs, save: (room) => save(room), random: () => crypto.randomInt(0, 2 ** 30) / 2 ** 30, log, findSheet: logicSheet });
  const isGmName = (room, name) => !!name && (!!room.played?.[name]?.gm || [...room.sockets].some((s) => s.data?.name === name && s.data.isGM));
  const gmNameOf = (room) => [...room.sockets].find((s) => s.data?.isGM && !s.data.display)?.data.name || Object.entries(room.played || {}).find(([, v]) => v?.gm)?.[0] || '';
  const NOT_CHARACTERS = ['travship', 'fitdcrew'];
  /** The character a node means: one by name, the sheet the message is about, the token's sheet, or the person's own. */
  function logicSheet(room, msg, c = {}) {
    const nameOf = (s) => String(s.data?.name || '').trim().toLowerCase();
    if (c.whose === 'name') {
      const want = String(c.char || '').trim().toLowerCase();
      return want ? room.sheets.find((s) => nameOf(s) === want) || room.sheets.find((s) => nameOf(s).includes(want)) || null : null;
    }
    // a player's own token first, then the person's own character, then whatever sheet or token the message is about (an NPC's)
    const byId = (id) => (id && room.sheets.find((x) => x.id === id)) || null;
    const own = msg.token && !msg.token.npc && byId(msg.token.sheetId);
    if (own && (!msg.who || own.owner === msg.who)) return own;
    const mine = msg.who && room.sheets.find((s) => s.owner === msg.who && !NOT_CHARACTERS.includes(s.system));
    return mine || byId(msg.sheet?.id) || byId(msg.token?.sheetId);
  }
  /** After a sheet changed: keep token bars in step, and a character whose health just ran out "goes down". */
  function sheetHealthChanged(room, sheet, before) {
    const after = healthOf(sheet.system, sheet.data);
    if (!after) return;
    if ('hp' in (sheet.data || {}) && after.max > 0) {
      let moved = false;
      for (const t of allTokens(room)) if (t.sheetId === sheet.id && t.bar) { t.bar = { cur: after.cur, max: after.max }; moved = true; }
      if (moved) sendScene(room);
    }
    if (after.down && !before?.down) {
      const npc = !sheet.owner || isGmName(room, sheet.owner);
      const t = allTokens(room).find((x) => x.sheetId === sheet.id);
      logic.fire(room, 'down', { who: npc ? '' : sheet.owner, gm: npc, npc, event: 'down', sheet: { id: sheet.id, name: sheet.data?.name || '' }, ...(t && { token: logicToken(t) }) });
    }
  }
  /** A roll request card in chat: the GM (or a flow) asks people to roll. Whispered to them; anyone if nobody's named. */
  function postRequest(room, { to = [], expr, label, note, check, by = 'Narrator', color = '#b48a3c' }) {
    const who = [...new Set(to.map(cleanName).filter(Boolean))].slice(0, 20);
    const type = ['sheet', 'le', 'ge'].includes(check?.type) ? check.type : 'none';
    const request = {
      id: uid(), expr: str(expr, 60).trim() || '1d100', label: str(label, 60).trim() || 'Roll', note: str(note, 120),
      check: { type, value: type === 'none' ? '' : str(check?.value, 40) }, who, answers: {}, closed: false,
    };
    postMessage(room, { kind: 'request', from: str(by, 40) || 'Narrator', color, isGM: true, text: `🎲 Roll for ${request.label}`, request, visibility: who.length ? 'whisper' : 'all', to: who });
    return request;
  }
  /** What a request's roll is checked against, for this person (their sheet's value, or the GM's number). */
  function requestCheck(room, r, name) {
    const v = r.check?.value;
    if (r.check?.type === 'le') return Number.isFinite(+v) ? { type: 'under', target: +v } : null;
    if (r.check?.type === 'ge') return Number.isFinite(+v) ? { type: 'dc', target: +v } : null;
    if (r.check?.type !== 'sheet') return null;
    const sheet = room.sheets.find((s) => s.owner === name && !NOT_CHARACTERS.includes(s.system));
    const at = sheet && findField(sheet.data, v);
    if (!at || !Number.isFinite(Number(at.value))) return null;
    return { type: /^(1?d100|d%)$/i.test(r.expr.replace(/\s/g, '')) ? 'pct' : 'under', target: Number(at.value), sheetName: sheet.data?.name || '' };
  }
  const patchChat = (room, m) => { for (const s of room.sockets) if (canSeeMsg(m, s.data)) s.emit('chat:patch', { id: m.id, request: m.request }); };
  /** A roll that answers an open request (made from its card, or with real dice and the same label). */
  function answerRequests(room, m, roll) {
    for (let i = room.chat.length - 1; i >= Math.max(0, room.chat.length - 200); i--) {
      const q = room.chat[i];
      if (q.kind !== 'request' || !q.request || q.request.closed) continue;
      const r = q.request;
      if (m.meta?.request ? m.meta.request !== r.id : r.label.toLowerCase() !== String(m.label || '').toLowerCase()) continue;
      if (r.who.length ? !r.who.some((n) => n.toLowerCase() === String(m.from).toLowerCase()) : m.isGM) continue;
      if (r.answers[m.from]) continue;
      r.answers[m.from] = { total: roll.total, passed: rollPassed(roll) };
      if (r.who.length && r.who.every((n) => r.answers[n])) r.closed = true;
      patchChat(room, q); save(room);
      logic.answered(room, r.id, m.from, roll);
      return;
    }
  }
  /** A prop (or a gadget) sends a signal: Prop signal triggers run, and one of them may answer it. */
  function propSignal(room, data) {
    const signalId = uid();
    const replies = (room.logicReplies ||= new Map());
    const fired = logic.fire(room, 'signal', { ...data, signalId }, { depth: 0 });
    const reply = replies.get(signalId) || null;
    replies.delete(signalId);
    return { fired, reply };
  }
  setInterval(() => { for (const room of rooms.values()) { try { logic.tick(room); } catch (e) { log(`logic tick: ${e.message}`); } } }, 1000).unref?.();
  function findDoor(room, id) {
    for (const sc of room.scenes) { const w = sc.walls.find((x) => x.id === id && x.kind === 'door'); if (w) return { sc, w }; }
    return { sc: null, w: null };
  }
  /** Move everyone to a scene (the GM's Scene bar, and the logic editor's Change scene). */
  function activateScene(room, sc, who = {}) {
    room.activeScene = sc.id;
    // where the party went, for the "Previously on…" recap
    room.sceneLog = Array.isArray(room.sceneLog) ? room.sceneLog : [];
    if (room.sceneLog.at(-1)?.id !== sc.id) room.sceneLog.push({ id: sc.id, name: str(sc.name, 80), at: Date.now() });
    if (room.sceneLog.length > 300) room.sceneLog.splice(0, room.sceneLog.length - 300);
    devices.emit(room, 'scene', { scene: { id: sc.id, name: sc.name } });
    updateExplored(sc);
    sendScene(room); sendSceneList(room); save(room);
    logic.fire(room, 'scene', { who: who.name || '', gm: !!who.isGM, scene: { id: sc.id, name: sc.name } });
  }
  /** The names of things a flow can point at, for the GM's editor. */
  function logicRefs(room) {
    const doors = room.scenes.flatMap((sc) => sc.walls.filter((w) => w.kind === 'door').map((w, i) => ({ id: w.id, name: `${w.name || `Door ${i + 1}`}${w.secret ? ' (secret)' : ''}`, scene: sc.name, sceneId: sc.id })));
    const players = [...new Set([...Object.keys(room.played || {}), ...[...room.sockets].filter((s) => !s.data?.display).map((s) => s.data.name)].filter(Boolean))];
    return {
      doors, scenes: room.scenes.map((sc) => ({ id: sc.id, name: sc.name })), handouts: (room.handouts || []).map((h) => ({ id: h.id, name: h.name, group: h.group || '' })),
      tracks: (room.audio.tracks || []).map((t) => ({ id: t.id, name: t.name, kind: t.kind })), cues: (room.cues || []).map((c) => ({ id: c.id, name: c.name })), players,
      zones: room.scenes.flatMap((sc) => (sc.zones || []).map((z) => ({ id: z.id, name: z.name, scene: sc.name, sceneId: sc.id }))),
      npcs: (room.npcs || []).map((n) => ({ id: n.id, name: n.name, group: n.group || '' })),
      clocks: (room.clocks || []).map((c) => ({ id: c.id, name: c.name })),
      tables: [...(room.tables || []).map((t) => ({ id: t.id, name: t.name, group: 'Your tables' })), ...builtinTables(campaignPack(room.settings)).map((t) => ({ id: t.id, name: t.name, group: 'Built in' }))],
      requests: (room.connect?.requests || []).map((r) => ({ id: r.id, name: r.name })),
    };
  }
  /** One action node does its job. Returns what it couldn't do (shown on the node and in the debug panel). */
  function logicAct(room, node, msg, ctx) {
    const c = node.cfg;
    switch (node.type) {
      case 'a.audio': return runCue(room, { actions: cleanCue({ actions: [{ type: c.act, track: c.track }] }, uid).actions }).then((m) => m.join(' · '));
      case 'a.lights': {
        const act = c.act === 'lights.flash' ? { type: c.act, color: c.look.color, screen: c.look.screen } : { type: c.act, ...c.look };
        return runCue(room, { actions: cleanCue({ actions: [act] }, uid).actions }).then((m) => m.join(' · '));
      }
      case 'a.chat': {
        const text = str(ctx.fill(c.text), 2000).trim();
        if (!text) return 'Nothing to say';
        const whisper = c.to === 'who' && msg.who && !msg.gm;
        postMessage(room, { kind: 'text', from: c.from || 'Narrator', color: '#b48a3c', isGM: true, text, to: whisper ? [msg.who] : [], visibility: whisper ? 'whisper' : c.to === 'all' ? 'all' : 'gm' });
        return;
      }
      case 'a.handout': {
        const h = (room.handouts || []).find((x) => x.id === c.handout);
        if (!h) return 'That handout has gone';
        if (!h.shown) { h.shown = true; toGMs(room, 'handouts', room.handouts); }
        devices.emit(room, 'handout', { handout: { caption: h.name, image: h.image } });
        postMessage(room, { kind: 'handout', from: 'Narrator', color: '#b48a3c', isGM: true, image: h.image, caption: str(h.name, 160), width: h.width || 0, height: h.height || 0 });
        return;
      }
      case 'a.scene': {
        const sc = sceneById(room, c.scene);
        if (!sc) return 'That scene has gone';
        activateScene(room, sc, { name: msg.who, isGM: msg.gm });
        return;
      }
      case 'a.door': {
        const { sc, w } = findDoor(room, c.door);
        if (!w) return 'That door has gone';
        if (c.act === 'unlock') w.locked = false;
        if (c.act === 'lock') { w.locked = true; w.open = false; }
        if (c.act === 'open') { w.locked = false; w.open = true; if (w.secret) w.found = true; }
        if (c.act === 'close') w.open = false;
        if (c.act === 'reveal') w.found = true;
        updateExplored(sc); sendScene(room); save(room);
        return;
      }
      case 'a.cue': {
        const cue = (room.cues || []).find((x) => x.id === c.cue);
        if (!cue) return 'That cue has gone';
        return runCue(room, cue).then((m) => m.join(' · '));
      }
      case 'a.spawn': {
        const npc = (room.npcs || []).find((x) => x.id === c.npc);
        if (!npc) return 'That NPC has gone';
        const { sc, z } = findZone(room, c.zone);
        if (!z) return 'That area has gone';
        const owner = gmNameOf(room);
        const already = room.sheets.filter((s) => String(s.data?.name || '').startsWith(npc.name)).length;
        const made = [];
        for (let i = 0; i < c.count; i++) {
          const name = str(c.count > 1 || already ? `${npc.name} ${already + i + 1}` : npc.name, 60);
          let data;
          try { data = cleanSheetData({ ...(npc.data || {}), name }); } catch { return 'That NPC’s sheet is too big to copy'; }
          const sheet = { id: uid(), owner, shared: false, system: npc.system || room.settings.ruleset || 'generic', data, updated: Date.now() };
          room.sheets.push(sheet);
          const t = cleanToken({ x: 0, y: 0, size: 1, label: str(name, 40), color: '#8e44ad', image: okImage(data.tokenImage) || okImage(npc.image) || null, framed: !!okImage(data.tokenImage), owners: [], hidden: !!c.hidden, sheetId: sheet.id, ...(c.layer === 'gm' && { layer: 'gm' }) }, { id: uid() });
          placeInZone(room, t, z, sc);
          sc.tokens.push(t);
          made.push(t);
        }
        updateExplored(sc); sendScene(room); sendSceneList(room); sendSheets(room); save(room);
        return { set: { token: logicToken(made[0]), sheet: { id: made[0].sheetId, name: made[0].label }, spawned: made.map((t) => t.id) } };
      }
      case 'a.token': {
        let found = {};
        if (c.which === 'name') {
          const want = c.name.trim().toLowerCase();
          const act = activeScene(room);
          for (const sc of [act, ...room.scenes.filter((x) => x !== act)]) { const t = sc.tokens.find((x) => String(x.label || '').trim().toLowerCase() === want); if (t) { found = { sc, t }; break; } }
        } else if (msg.token?.id) found = findToken(room, msg.token.id);
        const { sc, t } = found;
        if (!t) return c.which === 'name' ? `No token called “${c.name}”` : 'No token to change: this wasn’t set off by a token';
        if (c.act === 'show') t.hidden = false;
        if (c.act === 'hide') t.hidden = true;
        if (c.act === 'remove') sc.tokens = sc.tokens.filter((x) => x !== t);
        if (c.act === 'move') {
          const zf = findZone(room, c.zone);
          if (!zf.z) return 'That area has gone';
          if (zf.sc !== sc) { sc.tokens = sc.tokens.filter((x) => x !== t); zf.sc.tokens.push(t); updateExplored(zf.sc); sendSceneList(room); }
          placeInZone(room, t, zf.z, zf.sc);
        }
        updateExplored(sc); sendScene(room); save(room);
        return { set: { token: logicToken(t) } };
      }
      case 'a.fx': {
        let sc, x, y, z = null;
        if (c.at === 'token') {
          const f = msg.token?.id ? findToken(room, msg.token.id) : {};
          if (!f.t) return 'No token to put it on: this wasn’t set off by a token';
          sc = f.sc; [x, y] = V.tokenCenter(f.t, sc.map.gridSize);
        } else {
          ({ sc, z } = findZone(room, c.zone));
          if (!z) return 'That area has gone';
          x = z.x + z.w / 2; y = z.y + z.h / 2;
        }
        const r = c.size / 2;
        const color = okColor(c.color) || undefined;
        if (c.kind === 'clear') {
          const g = sc.map.gridSize;
          sc.fx = sc.fx.filter((f) => !(z ? V.inBox(f.x, f.y, z) : Math.hypot(f.x - x, f.y - y) <= r * g));
          sendScene(room); save(room);
          return;
        }
        if (FX_BURSTS[c.kind]) {
          const b = { ...cleanFx({ kind: c.kind, x, y, r, color }, { burst: true }), from: 'Narrator' };
          for (const s of room.sockets) if (sceneOf(room, s.data).id === sc.id) s.emit('fx:burst', b);
          return;
        }
        if (sc.fx.length >= FX_LIMITS.perScene) return 'That scene has all the effects it can hold';
        sc.fx.push({ id: uid(), ...cleanFx({ kind: c.kind, x, y, r, color }) });
        sendScene(room); save(room);
        return;
      }
      case 'a.clock': {
        const k = (room.clocks || []).find((x) => x.id === c.clock);
        if (!k) return 'That clock has gone';
        const before = k.filled;
        const want = { add: before + c.n, take: before - c.n, set: c.n, fill: k.size, empty: 0 }[c.act];
        k.filled = Math.max(0, Math.min(k.size, Math.round(want)));
        if (!k.secret && k.filled === k.size && before < k.size) postMessage(room, { kind: 'text', from: 'Lantern', isGM: true, visibility: 'all', to: [], text: `⏱ ${k.name} is full.` });
        sendClocks(room); save(room);
        return { set: { clock: { id: k.id, name: k.name, filled: k.filled, size: k.size } } };
      }
      case 'a.table': {
        const own = room.tables || [];
        const t = own.find((x) => x.id === c.table) || builtinTable(c.table);
        if (!t) return 'That table has gone';
        const find = finder(own, builtinTables(t.system === 'any' ? campaignPack(room.settings) : t.system), builtinTables(campaignPack(room.settings)));
        return { later: rollTable(t, { roll: secureRoll, find }).then((r) => {
          if (c.show !== 'none') postMessage(room, { kind: 'text', from: 'Narrator', color: '#b48a3c', isGM: true, visibility: c.show === 'all' ? 'all' : 'gm', to: [], text: `🎲 ${t.name} (${r.die} → ${r.total})\n${r.text}` });
          return { set: { text: r.text } };
        }) };
      }
      case 'a.sheet': {
        const sheet = logicSheet(room, msg, c);
        if (!sheet) return { miss: 'No character sheet to change', stop: true, port: 0 };
        const raw = ctx.fill(c.value).trim();
        const done = (data) => {
          const before = healthOf(sheet.system, sheet.data);
          sheet.data = cleanSheetData(data);
          sheet.updated = Date.now();
          sendSheets(room); save(room);
          sheetHealthChanged(room, sheet, before);
        };
        const info = { sheet: { id: sheet.id, name: sheet.data?.name || '' } };
        if (c.act === 'give') { done(giveItem(sheet.data, raw)); return { set: info }; }
        if (c.act === 'take') {
          const out = takeItem(sheet.data, raw);
          if (!out) return { miss: `${sheet.data?.name || 'They'} didn’t have ${raw}`, stop: true, port: 0 };
          done(out); return { set: info };
        }
        const apply = (value) => {
          try { const r = setField(sheet.data, c.field, c.act, value); done(r.data); return { set: { ...info, value: r.after } }; } catch (e) { return { miss: e.message, stop: true, port: 0 }; }
        };
        const dice = raw.replace(/\s/g, '').match(/^([+-]?)(\d*d\d.*)$/i);
        if (dice) return { later: rollExpression(dice[2], secureRoll).then((r) => apply((dice[1] === '-' ? -1 : 1) * r.total)) };
        return apply(raw);
      }
      case 'a.request': {
        let to;
        if (c.to === 'all') to = [...new Set([...room.sockets].filter((s) => !s.data?.display && !s.data?.isGM).map((s) => s.data.name))];
        else if (c.to === 'name') to = [c.name];
        else to = msg.who && !msg.gm ? [msg.who] : [];
        if (!to.length) return { miss: c.to === 'trigger' ? 'Nobody to ask: the GM set this off, not a player' : 'No players here to ask', stop: true, port: 1 };
        const r = postRequest(room, { to, expr: c.dice, label: ctx.fill(c.label), note: ctx.fill(c.note), check: { type: c.check, value: c.target } });
        return { wait: { kind: 'roll', request: r.id, need: to, until: c.timeout > 0 ? Date.now() + c.timeout * 1000 : 0 } };
      }
      case 'a.reply': {
        if (!msg.signalId) return 'Nothing to answer: a prop didn’t set this off';
        (room.logicReplies ||= new Map()).set(msg.signalId, { text: str(ctx.fill(c.text), 500), unlock: !!c.unlock });
        return;
      }
      case 'a.connect': {
        const req = (room.connect?.requests || []).find((x) => x.id === c.request);
        if (!req) return 'That request has gone';
        const ev = { ...msg, type: 'logic', at: Date.now(), game: room.id, title: normalPage(room.page).title || room.id };
        return connectHub.send(room, req, ev, { why: 'logic' }).then((r) => {
          if (!r.ok) return r.error || `It answered ${r.status}`;
          if (c.save) {
            let v = c.field ? valueAt(r.json, c.field) : (r.json ?? r.answer);
            if (v && typeof v === 'object') v = JSON.stringify(v);
            logic.setVar(room, c.save, v == null ? undefined : String(v).slice(0, 200));
          }
          return '';
        });
      }
      default: return 'Not something Lantern can do yet';
    }
  }
  const cleanClock = (c, old = {}) => {
    const size = CLOCK_SIZES.includes(+c.size) ? +c.size : old.size || 4;
    return {
      id: old.id || uid(), name: str(c.name ?? old.name ?? '', 60).trim() || 'Clock', size,
      filled: Math.max(0, Math.min(size, Math.round(num(c.filled, old.filled || 0, 0, 12)))),
      secret: 'secret' in c ? !!c.secret : !!old.secret, color: okColor(c.color) || old.color || null,
    };
  };
  function sendSettings(room) {
    for (const s of room.sockets) s.emit('settings', { ...room.settings, rulesets: Object.fromEntries(Object.entries(RULESETS).map(([k, v]) => [k, v.name])) });
  }
  // keep a combatant's token health bar in step with the tracker
  function syncTokenBar(room, e) {
    if (!e.tokenId || !e.hp || e.sheetId) return;
    const { t } = findToken(room, e.tokenId);
    if (t) { t.bar = { cur: e.hp.cur, max: e.hp.max }; sendScene(room); }
  }
  // ---------- 3D dice ----------
  // The server throws the dice with physics and sends everyone the recording, so all screens see the same
  // tumble. On a 'table' scene the dice land on the map and can shove and knock over tokens.
  const SCREEN = { x: 0, y: 0, w: 1000, h: 625 };
  function throwDice(room, m, who) {
    try {
      const sc = sceneOf(room, who);
      const mode = sc.dice || 'screen';
      if (mode === 'off') return;
      const dice = diceForResult(m.result);
      if (!dice.length) return;
      const g = sc.map.gridSize, mw = sc.map.width, mh = sc.map.height;
      let rect = SCREEN, s = SCREEN.h / 11;
      const tokens = [], walls = [];
      if (mode === 'table') {
        const v = who.diceView;
        rect = v ? { ...v } : { x: 0, y: 0, w: mw, h: mh };
        // keep the dice on the map, unless the map is barely in view
        const x0 = Math.max(rect.x, 0), y0 = Math.max(rect.y, 0), x1 = Math.min(rect.x + rect.w, mw), y1 = Math.min(rect.y + rect.h, mh);
        if (x1 - x0 > g * 3 && y1 - y0 > g * 3) rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        s = Math.max(g * 0.55, rect.h / 18); // px per unit: dice about half a square, never tiny
        const U = (wx, wy) => [(wx - rect.x) / s, -(wy - rect.y) / s];
        // secret rolls don't touch anything the players can see
        if (m.visibility === 'all') {
          for (const t of sc.tokens) {
            if (V.secretToken(t) || V.isScenery(t)) continue;
            const half = (t.size * g) / 2, cx = t.x + half, cy = t.y + half;
            if (cx < rect.x - half || cx > rect.x + rect.w + half || cy < rect.y - half || cy > rect.y + rect.h + half) continue;
            const [x, y] = U(cx, cy), r = (half * 0.92) / s;
            tokens.push({ id: t.id, x, y, r, h: r * 1.7, mass: t.locked ? 0 : 0.35 * t.size * t.size });
            if (tokens.length >= 80) break;
          }
        }
        for (const seg of V.blockingSegments(sc)) {
          const [ax, ay] = U(seg[0], seg[1]), [bx, by] = U(seg[2], seg[3]);
          walls.push([ax, ay, bx, by]);
        }
      }
      const sim = simulateThrow({ dice, arena: { w: rect.w / s, h: rect.h / s }, tokens, walls });
      const info = new Map(tokens.map((t) => [t.id, t]));
      const payload = {
        id: m.id, mode, sceneId: sc.id, rect, s, color: m.color, style: diceOf(room, who.name), total: m.result.total, successes: m.result.mode === 'successes',
        dt: sim.dt, duration: sim.duration, frames: sim.frames, dice: sim.dice,
        tokens: sim.tokens.map((t) => ({ id: t.id, r: info.get(t.id).r, h: info.get(t.id).h, fallen: t.fallen })),
      };
      for (const so of room.sockets) if (canSeeMsg(m, so.data)) so.emit('dice:throw', payload);
      if (!sim.tokens.length) return;
      // move the tokens for real once the dice have stopped
      setTimeout(() => {
        const before = [];
        for (const k of sim.tokens) {
          const t = sc.tokens.find((x) => x.id === k.id);
          if (!t) continue;
          before.push({ id: t.id, x: t.x, y: t.y, fallen: t.fallen ?? null });
          const half = (t.size * g) / 2;
          t.x = Math.round(Math.min(Math.max(rect.x + k.x * s, 0), mw) - half);
          t.y = Math.round(Math.min(Math.max(rect.y - k.y * s, 0), mh) - half);
          if (k.fallen) t.fallen = Math.round(k.fallAngle * 1000) / 1000; else delete t.fallen;
        }
        if (!before.length) return;
        room.diceUndo = { sceneId: sc.id, tokens: before };
        updateExplored(sc);
        sendScene(room); save(room);
        for (const so of room.sockets) if (so.data.isGM) so.emit('dice:knocked', { count: before.length, fallen: sim.tokens.filter((t) => t.fallen).length });
      }, Math.round(sim.duration * 1000));
    } catch (e) { log('3D dice:', e.message); }
  }
  /**
   * Dice materials someone hasn't earned: { locked: { finish: 'how to earn it' }, progress } from an add-on
   * (Lantern Plus counts games and hours on accounts), or null: everything's there (the free app).
   */
  const diceUnlocks = (name, o = {}) => { try { return addon?.diceUnlocks?.(name, o) || null; } catch { return null; } };
  // your dice in a game: the ones you chose there, or (Lantern Plus) the dice you picked on your account
  const diceOf = (room, name) => room.diceStyles?.[name] || (() => { try { return cleanDiceStyle(addon?.defaultDice?.(name)); } catch { return null; } })();
  /** Call of Cthulhu: a successful skill roll from a sheet ticks that skill for the development phase. */
  function tickSkill(room, m, who) {
    if (m.kind !== 'roll' || !earnsTick(m.meta, m.result?.total)) return;
    const sheet = room.sheets.find((s) => s.id === m.meta.improve.sheet);
    if (!sheet || sheet.system !== 'coc7' || !canEditSheet(sheet, who)) return;
    const row = skillRow(sheet.data, m.meta.improve.skill);
    if (!row || row.tick) return;
    row.tick = true;
    sheet.updated = Date.now();
    sendSheets(room); save(room);
  }

  /** Post a roll to chat, throwing 3D dice first. */
  function postRoll(room, msg, who) {
    const m = { id: uid(), ts: Date.now(), visibility: 'all', to: [], ...msg };
    throwDice(room, m, who);
    // an add-on can count rolls (Lantern Plus: dice stats and achievements)
    try { addon?.rolled?.({ name: m.from, room: room.id, isGM: !!m.isGM, result: m.result, label: m.label || '', source: m.source, secret: m.visibility !== 'all', ts: m.ts }); } catch (e) { log('add-on rolled:', e.message); }
    if (m.visibility === 'all' && !(m.to || []).length) devices.emit(room, 'roll', { roll: rollView(m) });
    return postMessage(room, m);
  }

  function postMessage(room, msg) {
    const m = { id: uid(), ts: Date.now(), visibility: 'all', to: [], ...msg };
    room.chat.push(m);
    if (room.chat.length > CHAT_LIMIT) room.chat.splice(0, room.chat.length - CHAT_LIMIT);
    for (const s of room.sockets) if (canSeeMsg(m, s.data)) s.emit('chat', m);
    save(room);
    if (m.kind === 'roll' && m.result) {
      const f = new Set(m.result.flags || []);
      const roll = {
        total: m.result.total, expr: m.result.expr || '', label: m.label || '', source: m.source || 'digital', secret: m.visibility !== 'all',
        crit: f.has('crit') || f.has('nat20'), fumble: f.has('fumble') || f.has('nat1'), ...(m.meta?.check && { check: m.meta.check }) };
      logic.fire(room, 'roll', { who: m.from, gm: !!m.isGM, roll });
      answerRequests(room, m, roll);
    }
    return m;
  }

  // ---------- sanitising client objects ----------
  function cleanToken(t, existing = {}) {
    const out = { ...existing };
    if ('x' in t) out.x = num(t.x, existing.x ?? 0);
    if ('y' in t) out.y = num(t.y, existing.y ?? 0);
    if ('size' in t) out.size = num(t.size, 1, 0.25, 40);
    if ('label' in t) out.label = str(t.label, 40);
    if ('color' in t) out.color = okColor(t.color) || '#c0392b';
    if ('image' in t) out.image = t.image === null ? null : okImage(t.image);
    if ('framed' in t) out.framed = !!t.framed; // a token designer token: its own rim
    if ('hidden' in t) out.hidden = !!t.hidden;
    if ('locked' in t) out.locked = !!t.locked;
    if ('layer' in t) out.layer = V.LAYERS.includes(t.layer) && t.layer !== 'tokens' ? t.layer : undefined; // map layers: see shared/vision.js
    if ('lifted' in t) { if (t.lifted) out.lifted = true; else delete out.lifted; } // a roof taken off (players see the rooms under it)
    if ('rows' in t) { if (t.rows == null) delete out.rows; else out.rows = num(t.rows, 1, 0.25, 40); } // scenery: height in squares (else the picture's shape)
    if ('owners' in t) out.owners = (Array.isArray(t.owners) ? t.owners : []).map((o) => cleanName(o)).filter(Boolean).slice(0, 20);
    if ('sheetId' in t) out.sheetId = typeof t.sheetId === 'string' ? t.sheetId.slice(0, 32) : null;
    if ('fallen' in t) { if (t.fallen == null || t.fallen === false) delete out.fallen; else out.fallen = num(t.fallen, 0); }
    if ('bar' in t) out.bar = t.bar && typeof t.bar === 'object'
      ? { cur: num(t.bar.cur, 0), max: num(t.bar.max, 0) } : null;
    return out;
  }

  function cleanMap(m, existing) {
    const out = { ...existing };
    if ('image' in m) out.image = m.image === null ? null : okImage(m.image) ?? existing.image;
    if ('width' in m) out.width = num(m.width, existing.width, 100, 20000);
    if ('height' in m) out.height = num(m.height, existing.height, 100, 20000);
    if ('gridSize' in m) out.gridSize = num(m.gridSize, existing.gridSize, 10, 500);
    if ('offsetX' in m) out.offsetX = num(m.offsetX, 0, -500, 500);
    if ('offsetY' in m) out.offsetY = num(m.offsetY, 0, -500, 500);
    if ('showGrid' in m) out.showGrid = !!m.showGrid;
    if ('gridColor' in m) out.gridColor = okColor(m.gridColor) || existing.gridColor;
    if ('gridOpacity' in m) out.gridOpacity = num(m.gridOpacity, 0.3, 0, 1);
    if ('unitsPerSquare' in m) out.unitsPerSquare = num(m.unitsPerSquare, 1.5, 0.01, 1000);
    if ('unitName' in m) out.unitName = str(m.unitName, 8);
    return out;
  }

  // Sheet data is free-form per game system; cap its size rather than its shape.
  function cleanSheetData(d) {
    const json = JSON.stringify(d ?? {});
    if (json.length > 200_000) throw new Error('Sheet too large');
    return JSON.parse(json);
  }

  // ---------- HTTP ----------
  const app = express();
  app.disable('x-powered-by');
  // The Android app runs Lantern's interface from inside the app (origin https://localhost) and talks to this
  // server across origins. Access is still controlled by each player's access key, never by cookies.
  const APP_ORIGINS = ['https://localhost', 'http://localhost', 'capacitor://localhost'];
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (origin && APP_ORIGINS.includes(origin) && /^\/(api|uploads)\//.test(req.path)) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Vary', 'Origin');
      res.set('Access-Control-Allow-Headers', 'x-upload-token, range, content-type');
      res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.set('Access-Control-Expose-Headers', 'Accept-Ranges, Content-Range, Content-Length, Content-Encoding');
      if (req.method === 'OPTIONS') return res.sendStatus(204);
    }
    next();
  });
  const require = createRequire(import.meta.url);
  const PDFJS_DIR = path.dirname(require.resolve('pdfjs-dist/package.json'));
  app.use('/pdfjs', express.static(PDFJS_DIR, { maxAge: '7d' }));
  app.use('/vendor', express.static(VENDOR_DIR));
  app.use('/three', express.static(path.dirname(require.resolve('three')), { maxAge: '7d' }));
  // ---------- props (interactive in-world screens; see props.js) ----------
  // built-in props belong to one game: the Thaw kit only appears in Cyberpunk RED campaigns
  const props = new Props(DATA_DIR, [{ id: 'thaw', title: 'Thaw (Cyberpunk RED)', dir: path.join(__dirname, 'public', 'handouts', 'thaw'), rulesets: ['cpr'] }]);
  // With an add-on that says so (Lantern Plus), what a GM uploads (props, PDFs) is theirs alone: another GM of the same
  // game doesn't see it unless it's shown to them like to any player. Without one, every GM of the game sees it.
  const ownUploads = addon?.ownUploads === true;
  const ownsProp = (c, viewer) => !ownUploads || !c || c.builtin || !c.by || c.by === viewer.name;
  /** The viewer as far as this collection goes: a GM who doesn't own it counts as a player. */
  const propViewer = (c, viewer) => (viewer.isGM && !ownsProp(c, viewer) ? { ...viewer, isGM: false } : viewer);
  // uploaded props belong to the game they were added in (`rooms`); built-in ones to their game system
  const propsAllowed = (room, c) => !!c && (c.plugin ? pluginsOf(room).includes(c.plugin) : (!c.rulesets || c.rulesets.includes(room.settings.ruleset)) && (!c.rooms || c.rooms.includes(room.id)));

  // ---------- game plugins (plugins.js, shared/plugin.js): sheets, dice, rules, stamps and panels ----------
  const plugins = new GamePlugins(DATA_DIR);
  const EXAMPLE_PLUGIN = path.join(__dirname, 'examples', 'plugins', 'hearth');
  const pluginsOf = (room) => (Array.isArray(room.settings?.plugins) ? room.settings.plugins : []);
  // plugins added to this game but turned off: still listed here (and only here) so the GM can turn them back on
  const pluginsOffIn = (room) => (Array.isArray(room.settings?.pluginsOff) ? room.settings.pluginsOff : []);
  const pluginsKnown = (room) => [...new Set([...pluginsOf(room), ...pluginsOffIn(room)])];
  /** Make an installed plugin's ruleset pickable and its panels a prop collection. */
  function registerPlugin(p) {
    const m = p.manifest;
    if (m.system) RULESETS[pluginRuleset(p.key)] = { name: m.name, plugin: p.key, init: { kind: 'roll', dice: m.system.init.dice }, grid: m.system.grid };
    if (m.panels.length) props.link({ id: `plugin-${p.key}`, title: m.name, dir: plugins.dirOf(p.key), plugin: p.key, only: m.panels.map((x) => x.file) });
  }
  for (const p of plugins.list()) registerPlugin(p);
  /** What the table needs to know about this campaign's plugins (everyone gets the same). */
  const pluginsFor = (room) => pluginsOf(room).map((k) => plugins.get(k)).filter(Boolean).map((p) => ({ key: p.key, ruleset: p.manifest.system ? pluginRuleset(p.key) : null, ...p.manifest }));
  function sendPlugins(room) { const list = pluginsFor(room); for (const s of room.sockets) s.emit('plugins', list); }
  /** Every campaign that uses a plugin (in memory or on disk). */
  function campaignsUsing(key) {
    const out = new Set();
    for (const r of rooms.values()) if (pluginsKnown(r).includes(key)) out.add(r.id);
    try {
      for (const f of fs.readdirSync(ROOMS_DIR)) {
        if (!f.endsWith('.json') || rooms.has(f.slice(0, -5))) continue;
        try { const st = JSON.parse(fs.readFileSync(path.join(ROOMS_DIR, f), 'utf8')).settings; if (pluginsKnown({ settings: st }).includes(key)) out.add(f.slice(0, -5)); } catch { /* unreadable */ }
      }
    } catch { /* no rooms yet */ }
    return [...out];
  }
  /** Props uploaded before 0.65.1 weren't tied to a game, so every game listed them. Give each to the games that
   * have used it (shown it, saved state in it, or posted it to chat); one no game has touched stays everywhere
   * until a GM presses "Only this game". */
  function claimOldProps() {
    const old = props.uploaded.filter((c) => !c.rooms);
    if (!old.length) return;
    const found = new Map(old.map((c) => [c.id, new Set()]));
    const look = (id, r) => {
      for (const [coll, set] of found) {
        if (r.propShares?.[coll] && Object.keys(r.propShares[coll]).length) set.add(id);
        else if (r.propState?.[coll] && Object.keys(r.propState[coll].state || {}).length) set.add(id);
        else if (Array.isArray(r.chat) && r.chat.some((m) => m?.kind === 'prop' && m.coll === coll)) set.add(id);
      }
    };
    try {
      for (const f of fs.readdirSync(ROOMS_DIR)) {
        if (!/^[^.]+\.json$/.test(f)) continue;
        try { look(f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(ROOMS_DIR, f), 'utf8'))); } catch { /* unreadable */ }
      }
    } catch { /* no rooms yet */ }
    for (const [coll, set] of found) if (set.size) { props.setRooms(coll, [...set]); log(`Prop "${coll}" now only shows in: ${[...set].join(', ')}`); }
  }
  try { claimOldProps(); } catch (e) { log('Props: couldn\'t sort out old props:', e.message); }
  /** A prop collection, if this campaign's game has it. */
  const propColl = (room, id) => { const c = props.get(id); return propsAllowed(room, c) ? c : null; };
  // each person gets a key for prop pages: it says who they are, without exposing their main access key
  const PROP_SECRET_FILE = path.join(DATA_DIR, 'prop-secret.txt');
  let propSecret;
  try { propSecret = fs.readFileSync(PROP_SECRET_FILE, 'utf8').trim(); } catch { propSecret = crypto.randomBytes(24).toString('hex'); fs.writeFileSync(PROP_SECRET_FILE, propSecret); }
  const propKeys = new Map(); // key -> { room, name, isGM }
  function propKeyFor(roomId, name, isGM) {
    const key = crypto.createHmac('sha256', propSecret).update(`${roomId}\n${name}\n${isGM ? 1 : 0}`).digest('base64url').slice(0, 32);
    propKeys.set(key, { room: roomId, name, isGM });
    return key;
  }
  // Sharing is page by page: a player's Library lists only the pages they've been shown. Once any page of a
  // collection is theirs, its other pages still load (so DECK/OS can launch its apps), but they aren't listed.
  const audienceHas = (a, viewer) => a === 'all' || (Array.isArray(a) && a.includes(viewer.name));
  const pageShared = (room, collId, file, viewer) => viewer.isGM || audienceHas(room.propShares[collId]?.[file], viewer);
  const propShared = (room, collId, viewer) => viewer.isGM || Object.values(room.propShares[collId] || {}).some((a) => audienceHas(a, viewer));
  function propsFor(room, viewer) {
    return props.list().filter((c) => propsAllowed(room, props.get(c.id))).map((c) => {
      const full = props.get(c.id);
      const v = propViewer(full, viewer);
      const shares = room.propShares[c.id] || {};
      const pages = v.isGM
        ? c.pages.map((pg) => ({ ...pg, share: shares[pg.file] || 'none' }))
        : c.pages.filter((pg) => pageShared(room, c.id, pg.file, v));
      // "Keep for me in this game": an upload from before it belonged to one game (or, with owners, to one person)
      const claimable = v.isGM && !c.builtin && (c.everywhere || (ownUploads && !full.by));
      return { ...c, pages, mine: v.isGM, claimable };
    }).filter((c) => c.mine || c.pages.length);
  }
  function sendProps(room) { for (const s of room.sockets) s.emit('props', propsFor(room, s.data), { maker: addon?.propMaker === true }); }
  /** Who's asking, from the key in the URL; and is this collection theirs to see? */
  function propAccess(req, res) {
    const who = propKeys.get(req.params.key);
    if (!who) { res.status(401).type('text').send('This prop link has expired. Open it again from Lantern.'); return null; }
    const room = getRoom(who.room);
    const coll = propColl(room, req.params.coll);
    if (!coll || !propShared(room, coll.id, propViewer(coll, who))) { res.status(404).type('text').send('Not shared with you.'); return null; }
    return { who, room, coll };
  }
  const propCors = (req, res, next) => {
    // prop pages run in a sealed-off (opaque) origin, so they call back cross-origin; the key in the path is the only credential
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Headers', 'content-type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  };
  const PROP_CSP = "sandbox allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads";
  const propJson = express.json({ limit: '1mb' });
  const pstate = (room, collId) => (room.propState[collId] ||= { state: {}, version: 0 });

  app.use('/p/', propCors); // props fetch their own files (e.g. a props.json) from their sealed-off origin too
  function putPropState(a, st, key, value, by) {
    if (value === null) delete st.state[key]; else st.state[key] = value;
    st.version++;
    const msg = `event: state\ndata: ${JSON.stringify({ key, value, by })}\n\n`;
    for (const r of a.room.propStreams.get(a.coll.id) || []) r.write(msg);
    save(a.room);
  }
  /** Point the Thaw security console at a generated scene: its rooms and devices, each linked to the map. */
  function wireSecurity(room, sc, p) {
    if (!propColl(room, 'thaw')) return; // only Cyberpunk RED campaigns have the console
    const g = sc.map.gridSize;
    const cols = Math.round(sc.map.width / g), rows = Math.round(sc.map.height / g);
    let rooms = (Array.isArray(p.rooms) ? p.rooms : []).slice(0, 60).map((r) => ({
      id: str(r.id, 16), name: str(r.name, 60), x: num(r.x, 0), y: num(r.y, 0), w: num(r.w, 1), h: num(r.h, 1), note: '',
    }));
    if (!rooms.length) rooms = [{ id: 'r1', name: str(p.title, 60) || sc.name, x: 0, y: 0, w: cols, h: rows, note: '' }];
    const NODES = { lock: 'DOORS', camera: 'CAMERAS', turret: 'DEFENCES', alarm: 'ALARM' };
    const TYPE = { lock: 'lock', camera: 'camera', turret: 'turret', alarm: 'alarm' };
    const inRoom = (d) => rooms.find((r) => r.id === d.room)
      || rooms.find((r) => d.x / g >= r.x && d.x / g <= r.x + r.w && d.y / g >= r.y && d.y / g <= r.y + r.h) || rooms[0];
    const devices = sc.devices.map((d, i) => ({
      id: `d${i + 1}`, ref: d.id, name: d.name, type: TYPE[d.type], room: inRoom(d).id, base: d.state, state: d.state, node: NODES[d.type],
      desc: { lock: 'Mag-lock on the door.', camera: 'Watching the room. Loop it and the crew can see through it.', turret: 'Automated. Slave it and it fights for you.', alarm: 'Trips the building alarm.' }[d.type],
    }));
    const loc = { name: (str(p.title, 60) || sc.name).toUpperCase(), note: `Generated map: ${sc.name}`, grid: { w: cols, h: rows }, susp: 2, alarmAt: 4, respSecs: 300, rooms, devices, scene: sc.id };
    const st = pstate(room, 'thaw');
    const value = JSON.stringify(loc);
    st.state['security.v1'] = value; st.version++;
    const msg = `event: state\ndata: ${JSON.stringify({ key: 'security.v1', value, by: '' })}\n\n`;
    for (const r of room.propStreams.get('thaw') || []) r.write(msg);
    save(room);
  }
  /**
   * The security console (or any prop) working a device on the map: unlock a door, loop a camera so the crew see
   * through it, slave a turret, trip the alarm. `ref` is the device's id on its scene.
   */
  app.post('/p/:key/:coll/__lantern/device', propJson, (req, res) => {
    const a = propAccess(req, res); if (!a) return;
    const ref = str(req.body?.ref, 32), state = str(req.body?.state, 20);
    const sc = a.room.scenes.find((x) => (x.devices || []).some((d) => d.id === ref));
    if (!sc) return res.status(404).json({ error: 'That system isn\'t on any map' });
    const d = sc.devices.find((x) => x.id === ref);
    if (!DEVICE_STATES[d.type].includes(state)) return res.status(400).json({ error: 'Not a state that system has' });
    const was = d.state;
    d.state = state;
    if (d.type === 'lock') {
      const w = sc.walls.find((x) => x.id === d.wall);
      if (w) { w.locked = state !== 'unlocked'; if (w.locked) w.open = false; }
    }
    if (d.type === 'turret') {
      const t = sc.tokens.find((x) => x.id === d.token);
      if (t) {
        t.owners = state === 'slaved' ? ['*'] : [];
        t.label = state === 'slaved' ? `${d.name} (yours)` : state === 'safe' ? `${d.name} (safe)` : d.name;
        t.color = state === 'slaved' ? '#2e9e5b' : state === 'safe' ? '#8a8f96' : '#5b616b';
      }
    }
    if (d.type === 'alarm' && state === 'triggered' && was !== 'triggered') {
      for (const so of a.room.sockets) if (sceneOf(a.room, so.data).id === sc.id || so.data.isGM) so.emit('alarm', { name: d.name, scene: sc.name });
    }
    updateExplored(sc);
    sendScene(a.room); save(a.room);
    res.json({ ok: true, state });
  });
  app.get('/p/:key/:coll/__lantern/state', (req, res) => {
    const a = propAccess(req, res); if (!a) return;
    const st = pstate(a.room, a.coll.id);
    res.json({ state: st.state, version: st.version });
  });
  app.post('/p/:key/:coll/__lantern/state', propJson, (req, res) => {
    const a = propAccess(req, res); if (!a) return;
    const key = str(req.body?.key, 200);
    const value = req.body?.value === null ? null : typeof req.body?.value === 'string' ? req.body.value : null;
    if (!key) return res.status(400).json({ error: 'Missing key' });
    if (value !== null && value.length > PROP_LIMITS.keyBytes) return res.status(413).json({ error: 'Too much to save under one key' });
    const st = pstate(a.room, a.coll.id);
    if ((st.state[key] ?? null) === value) return res.json({ ok: true, version: st.version });
    const size = Object.entries(st.state).reduce((n, [k, v]) => n + (k === key ? 0 : v.length), 0) + (value?.length || 0);
    if (size > PROP_LIMITS.collectionBytes) return res.status(413).json({ error: 'This prop has saved too much' });
    putPropState(a, st, key, value, str(req.body?.by, 20));
    res.json({ ok: true, version: st.version });
  });
  /**
   * Change numbers inside a saved JSON value in one step, so two players spending from a shared purse at the
   * same moment both count (a plain save would have the second one overwrite the first). Each op is
   * { path: 'balance' or 'items.3.stock', add: n } or { path, set: n }, with optional min/max. `init` is the
   * whole value to start from if nothing has been saved yet. Everyone, including the sender, gets the result.
   */
  app.post('/p/:key/:coll/__lantern/update', propJson, (req, res) => {
    const a = propAccess(req, res); if (!a) return;
    const key = str(req.body?.key, 200);
    const ops = Array.isArray(req.body?.ops) ? req.body.ops.slice(0, 50) : [];
    if (!key || !ops.length) return res.status(400).json({ error: 'Missing key or changes' });
    const st = pstate(a.room, a.coll.id);
    let obj;
    try { obj = JSON.parse(st.state[key] ?? (typeof req.body?.init === 'string' ? req.body.init : '{}')); } catch { obj = null; }
    if (!obj || typeof obj !== 'object') return res.status(409).json({ error: 'That saved value isn\'t something numbers can be changed in' });
    for (const op of ops) {
      const parts = String(op?.path ?? '').split('.').filter(Boolean).slice(0, 8);
      if (!parts.length || parts.some((x) => x === '__proto__' || x === 'constructor' || x === 'prototype')) return res.status(400).json({ error: 'Bad path' });
      let o = obj;
      for (const k of parts.slice(0, -1)) {
        if (o[k] == null || typeof o[k] !== 'object') return res.status(409).json({ error: `Nothing at ${op.path}` });
        o = o[k];
      }
      const last = parts.at(-1);
      let v = Number.isFinite(+op.set) && op.set !== null && op.set !== '' ? +op.set : (Number.isFinite(+o[last]) ? +o[last] : 0) + (Number.isFinite(+op.add) ? +op.add : 0);
      if (Number.isFinite(+op.min) && op.min !== null) v = Math.max(+op.min, v);
      if (Number.isFinite(+op.max) && op.max !== null) v = Math.min(+op.max, v);
      o[last] = Math.round(v * 1e6) / 1e6;
    }
    const value = JSON.stringify(obj);
    if (value.length > PROP_LIMITS.keyBytes) return res.status(413).json({ error: 'Too much to save under one key' });
    putPropState(a, st, key, value, ''); // '' so the sending page applies the result too
    res.json({ ok: true, value, version: st.version });
  });
  app.get('/p/:key/:coll/__lantern/events', (req, res) => {
    const a = propAccess(req, res); if (!a) return;
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders?.();
    res.write(': hello\n\n');
    const set = a.room.propStreams.get(a.coll.id) || new Set();
    a.room.propStreams.set(a.coll.id, set);
    set.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000); // keeps tunnels and proxies from closing it
    req.on('close', () => { clearInterval(ping); set.delete(res); });
  });
  app.post('/p/:key/:coll/__lantern/roll', propJson, async (req, res) => {
    const a = propAccess(req, res); if (!a) return;
    try {
      const result = await rollExpression(str(req.body?.expr, 120), secureRoll);
      const label = str(req.body?.label, 80);
      const seat = [...a.room.sockets].find((x) => x.data.name === a.who.name)?.data || a.who;
      postRoll(a.room, { kind: 'roll', from: a.who.name, color: colorFor(a.who.name), isGM: a.who.isGM, label: label || `${a.coll.title}`, meta: {}, result, source: 'digital', visibility: 'all' }, seat);
      res.json({ total: result.total, result });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/p/:key/:coll/__lantern/chat', propJson, (req, res) => {
    const a = propAccess(req, res); if (!a) return;
    const text = str(req.body?.text, 2000).trim();
    if (!text) return res.status(400).json({ error: 'Empty message' });
    postMessage(a.room, { kind: 'text', from: a.who.name, color: colorFor(a.who.name), isGM: a.who.isGM, text, to: [], visibility: 'all' });
    res.json({ ok: true });
  });
  // A prop sends a signal (a button, a keypad code, a terminal command): the logic editor's Prop signal triggers run,
  // and an Answer the prop node can send words back, or open it. The code is checked on the server, never in the page.
  app.post('/p/:key/:coll/__lantern/signal', propJson, (req, res) => {
    const a = propAccess(req, res); if (!a) return;
    const now = Date.now();
    a.room.sigRate = (a.room.sigRate || []).filter((t) => now - t < 10e3);
    if (a.room.sigRate.length >= 30) return res.status(429).json({ error: 'Too many signals: slow down' });
    a.room.sigRate.push(now);
    const name = str(req.body?.name, 40).trim();
    if (!name) return res.status(400).json({ error: 'Name the signal' });
    const out = propSignal(a.room, { who: a.who.name, gm: !!a.who.isGM, signal: name, text: str(req.body?.text, 500), code: str(req.body?.code, 80), prop: a.coll.title || a.coll.id });
    res.json({ ok: true, ...out });
  });
  app.get('/p/:key/:coll/__lantern/sheet', (req, res) => {
    const a = propAccess(req, res); if (!a) return;
    const s = a.room.sheets.find((x) => x.owner === a.who.name);
    res.json(s ? { system: s.system, data: s.data } : null);
  });
  // A shop prop (the Night Market) selling something to whoever is looking at it:
  // the kit goes on their own sheet and the price comes off their money, by the
  // rules of whichever ruleset the sheet uses. Nobody can buy on another player's
  // behalf — it's their sheet or nothing.
  app.post('/p/:key/:coll/__lantern/buy', propJson, (req, res) => {
    const a = propAccess(req, res); if (!a) return;
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [];
    if (!items.length) return res.status(400).json({ error: 'Nothing to buy' });
    const s = a.room.sheets.find((x) => x.owner === a.who.name);
    if (!s) return res.json({ ok: false, reason: 'nosheet' });
    const bought = applyPurchase(s.data, items, s.system);
    if (!bought.added) return res.json({ ok: false, reason: 'empty' });
    try { s.data = cleanSheetData(bought.data); } catch (e) { return res.status(413).json({ error: e.message }); }
    s.updated = Date.now();
    sendSheets(a.room); save(a.room);
    postMessage(a.room, {
      kind: 'text', from: a.who.name, color: colorFor(a.who.name), isGM: a.who.isGM,
      text: `bought ${bought.summary} · ${a.coll.title}`, to: [], visibility: 'gm',
    });
    const money = bought.money ? bought.money.split('.').reduce((x, k) => (x == null ? x : x[k]), s.data) : null;
    res.json({
      ok: true,
      name: s.data?.name || s.owner,
      money: Number.isFinite(+money) ? +money : null,
      currency: bought.currency,
      spent: bought.spent,
      short: bought.short,
    });
  });
  app.get('/p/:key/:coll/*', (req, res) => {
    const a = propAccess(req, res); if (!a) return;
    const rel = decodeURIComponent(req.params[0] || '');
    const file = props.resolve(a.coll, rel || 'index.html');
    if (!file) return res.status(404).type('text').send('No such page in this prop.');
    res.set('Content-Security-Policy', PROP_CSP);
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'no-referrer');
    if (!/\.html?$/i.test(file)) return res.sendFile(file, { maxAge: '1h' });
    const st = pstate(a.room, a.coll.id);
    const html = injectHelper(fs.readFileSync(file, 'utf8'), {
      base: `/p/${req.params.key}/${a.coll.id}/`, collection: a.coll.id,
      me: { name: a.who.name, isGM: a.who.isGM }, state: st.state, version: st.version,
    });
    res.set('Cache-Control', 'no-store');
    res.type('html').send(html);
  });
  // GM uploads: one .zip (a folder of pages) or one or more .html files
  const propUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: PROP_LIMITS.bytes, files: 50 } });
  app.post('/api/props', (req, res, next) => {
    const t = uploadTokens.get(req.get('x-upload-token'));
    if (!t) return res.status(401).json({ error: 'Not joined' });
    if (!t.isGM) return res.status(403).json({ error: 'Only the GM can add props' });
    req.lantern = t;
    next();
  }, propUpload.array('file', 50), (req, res) => {
    try {
      const files = (req.files || []).map((f) => ({ name: Buffer.from(f.originalname, 'latin1').toString('utf8'), data: f.buffer }));
      if (!files.length) return res.status(400).json({ error: 'Choose a .zip or .html files' });
      const c = props.add(files, str(req.body?.title, 80), [req.lantern.room], req.lantern.name);
      for (const r of rooms.values()) sendProps(r);
      res.json({ id: c.id });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // ---------- the add-on's routes, pages and browser scripts ----------
  // Everything an add-on may use from the core. Getters, because some of these are made further down.
  // Pages load their scripts and styles from /v/<stamp>/…, a new address each time the server starts, and an import
  // map sends the modules' own imports (/js/…, /shared/…, and relative ones that land there) the same way. So after
  // an update nobody can be handed last version's files, whatever a phone or Cloudflare kept. Those addresses never
  // change, so they're cached for good; an old page's stamp still works, it just isn't cached.
  const STAMP = `${VERSION}-${Date.now().toString(36)}`;
  const lasting = { setHeaders: (res) => res.set('Cache-Control', res.locals.lasting ? 'public, max-age=31536000, immutable' : 'no-cache') };
  const stamped = express.Router();
  const stampedPrefixes = ['/js/', '/css/', '/shared/', '/rules/'];
  stamped.use('/shared', express.static(path.join(__dirname, 'shared'), lasting));
  /** Serve `dir` at `prefix` (e.g. '/plus') under the stamp too, so stampPage() can point pages at it. */
  const versioned = (prefix, dir) => { stamped.use(prefix, express.static(dir, lasting)); stampedPrefixes.push(`${prefix}/`); };
  /** A page's HTML with its scripts and styles moved to this start's addresses, and the import map. */
  const stampPage = (html) => {
    // '../../shared/x.js' from /js/ (which keeps the Node tests happy) lands on /v/shared/ from a stamped /js/
    const map = { imports: Object.fromEntries(stampedPrefixes.flatMap((p) => [[p, `/v/${STAMP}${p}`], [`/v${p}`, `/v/${STAMP}${p}`]])) };
    const alts = stampedPrefixes.map((p) => p.replace(/[^\w/-]/g, '\\$&')).join('|');
    const re = new RegExp(`(\\s(?:src|href)=")(${alts})`, 'g');
    return html.replace(re, `$1/v/${STAMP}$2`).replace('</head>', `<script type="importmap">${JSON.stringify(map)}</script></head>`);
  };
  // game plugins for an add-on (Lantern Plus's marketplace): install from a .zip, turn on in a campaign, zip one up
  const gamePlugins = {
    list: () => plugins.list(),
    get: (key) => plugins.get(key),
    zip: (key) => plugins.zip(key),
    install(buf, by = '') { const p = plugins.install(buf, by); registerPlugin(p); return p; },
    enable(roomId, key) {
      const room = getRoom(roomId);
      if (!plugins.get(key)) throw new Error('No such plugin');
      if (!pluginsOf(room).includes(key)) { room.settings.plugins = [...pluginsOf(room), key].slice(-20); sendPlugins(room); sendSettings(room); sendProps(room); save(room); }
    },
  };
  // ---------- token art library (the GM brings their own token packs; the token designer offers them) ----------
  // A zip of pictures is unpacked into DATA_DIR/token-art/files/<sha1>.<ext> (the same picture twice is kept once)
  // and listed in DATA_DIR/token-art/index.json, sorted by genre (shared/tokenart.js). Server-wide: any game here.
  const ART_DIR = path.join(DATA_DIR, 'token-art');
  const ART_FILES = path.join(ART_DIR, 'files');
  fs.mkdirSync(ART_FILES, { recursive: true });
  let artIndex = (() => { try { return cleanArtIndex(JSON.parse(fs.readFileSync(path.join(ART_DIR, 'index.json'), 'utf8'))); } catch { return cleanArtIndex({}); } })();
  const saveArt = () => fs.writeFileSync(path.join(ART_DIR, 'index.json'), JSON.stringify(artIndex));
  const ART_LIMITS = { bytes: 700 * 1024 * 1024, picture: 25 * 1024 * 1024 };
  const tokenArt = {
    index: () => artIndex,
    /** Unpack a zip into a new collection. Returns { collection, added, skipped }. */
    add(buf, { name = '', credit = '', link = '' } = {}) {
      if (artIndex.collections.length >= ART_COLLECTIONS) throw new Error(`That's ${ART_COLLECTIONS} collections already: remove one first`);
      let files;
      try {
        files = unzipSync(buf instanceof Uint8Array ? buf : new Uint8Array(buf), {
          filter: (f) => !/(^|\/)(__MACOSX|\.)/.test(f.name) && /\.(png|jpe?g|webp|gif)$/i.test(f.name) && f.originalSize <= ART_LIMITS.picture,
        });
      } catch { throw new Error("That zip couldn't be opened. Try making it again."); }
      const id = crypto.randomBytes(8).toString('hex');
      const have = new Set(artIndex.items.map((t) => t.file));
      const items = [];
      let skipped = 0;
      for (const p of Object.keys(files).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
        const kind = imageKind(files[p]);
        if (!kind) { skipped++; continue; }
        if (artIndex.items.length + items.length >= ART_MAX) { skipped++; continue; }
        const hash = crypto.createHash('sha1').update(files[p]).digest('hex').slice(0, 24);
        const file = `${hash}.${kind}`;
        if (items.some((t) => t.file === file)) { skipped++; continue; }
        if (!have.has(file)) fs.writeFileSync(path.join(ART_FILES, file), files[p]);
        items.push({ id: crypto.randomBytes(8).toString('hex'), c: id, file, ...sortArt(p) });
      }
      if (!items.length) throw new Error('No pictures (PNG, JPG, WebP or GIF) in that zip');
      const top = Object.keys(files)[0]?.split('/')[0] || '';
      const collection = { id, name: str(name, 60) || str(top.replace(/[_-]+/g, ' '), 60) || 'Token art', credit: str(credit, 200), link: str(link, 200), at: Date.now() };
      artIndex = cleanArtIndex({ collections: [...artIndex.collections, collection], items: [...artIndex.items, ...items] });
      saveArt();
      log(`token art: added ${items.length} pictures as "${collection.name}"`);
      return { collection, added: items.length, skipped };
    },
    /** Take a collection away (and its pictures that no other collection has). */
    remove(id) {
      if (!artIndex.collections.some((c) => c.id === id)) throw new Error('No such collection');
      const gone = artIndex.items.filter((t) => t.c === id);
      artIndex = cleanArtIndex({ collections: artIndex.collections.filter((c) => c.id !== id), items: artIndex.items.filter((t) => t.c !== id) });
      saveArt();
      const kept = new Set(artIndex.items.map((t) => t.file));
      for (const t of gone) if (!kept.has(t.file)) fs.rm(path.join(ART_FILES, t.file), { force: true }, () => {});
    },
  };
  // who may add or remove art: the add-on decides (Lantern Plus: admins), else any GM
  const artManager = (t) => (addon?.canManageArt ? !!addon.canManageArt(t.name) : t.isGM);
  app.get('/api/token-art', (req, res) => {
    const t = uploadTokens.get(req.get('x-upload-token') || String(req.query.t || ''));
    if (!t) return res.status(401).json({ error: 'Not joined' });
    res.set('Cache-Control', 'no-cache').json({ ...artIndex, canManage: artManager(t) });
  });
  const artUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: ART_LIMITS.bytes, files: 1 } });
  app.post('/api/token-art', (req, res, next) => {
    const t = uploadTokens.get(req.get('x-upload-token'));
    if (!t) return res.status(401).json({ error: 'Not joined' });
    if (!artManager(t)) return res.status(403).json({ error: "Only the server's admins can add token art" });
    next();
  }, artUpload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Choose a .zip of token pictures' });
    try { res.json(tokenArt.add(req.file.buffer, req.body || {})); } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/token-art/:id/delete', (req, res) => {
    const t = uploadTokens.get(req.get('x-upload-token'));
    if (!t) return res.status(401).json({ error: 'Not joined' });
    if (!artManager(t)) return res.status(403).json({ error: "Only the server's admins can remove token art" });
    try { tokenArt.remove(String(req.params.id)); res.json({ ok: true }); } catch (e) { res.status(400).json({ error: e.message }); }
  });

  const core = {
    app, express, multer, log, opts, VERSION, STAMP, versioned, stampPage, gamePlugins, DATA_DIR, UPLOAD_DIR, ROOMS_DIR, PORT, GM_PASSWORD, RULESETS,
    rooms, getRoom, save, persisted, normalPage, sendPage, pageFor, deleteRoom,
    connectBundle: (roomId, o = {}) => makeBundle(getRoom(roomId).connect, o), importConnect: (roomId, raw, by) => importConnect(getRoom(roomId), raw, by), importMarket: (roomId, raw, by) => importMarket(getRoom(roomId), raw, by), cleanConnectBundle: cleanBundle, connectSummary: bundleSummary, sendSheets, sendLibraryAll, listCampaigns, slugOf,
    okRoomId, str, uid, safeEqual, cleanSheetData, canEditSheet, tokenArt,
    // an add-on telling the logic editor something happened (Lantern Plus: a character marked as dead → 'down', event 'dies')
    logicFire: (room, kind, data) => logic.fire(typeof room === 'string' ? getRoom(room) : room, kind, data, { depth: 0 }),
    get library() { return library; },
    get io() { return io; },
  };
  if (addon?.setup) addon.setup(core);
  // its browser scripts go into the table page
  const scripts = (addon?.clientScripts || []).filter((u) => /^\/[\w./-]+\.js$/.test(u));
  const tags = scripts.map((u) => `<script type="module" src="${u}"></script>`).join('');
  const page = () => stampPage(fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8').replace('</body>', `${tags}</body>`));
  app.get(['/', '/index.html'], (req, res, next) => (req.path === '/' && !req.query.room && addon?.home ? next() : res.type('html').set('Cache-Control', 'no-cache').send(page())));
  // no-cache: browsers (and Cloudflare in front of a server) check with us before reusing a file, so after an update
  // nobody gets the new page with last version's scripts (a blank screen). Unchanged files are a quick 304.
  const fresh = { setHeaders: (res) => res.set('Cache-Control', 'no-cache') };
  app.use('/v/:stamp', (req, res, next) => { res.locals.lasting = req.params.stamp === STAMP; next(); }, stamped);
  stamped.use(express.static(path.join(__dirname, 'public'), lasting));
  app.use(express.static(path.join(__dirname, 'public'), fresh));
  app.use('/shared', express.static(path.join(__dirname, 'shared'), fresh));
  // an add-on that puts a login in front of these (Lantern Plus) says so: then no shared cache (Cloudflare) may keep them
  const fileCache = (days) => ({ maxAge: `${days}d`, immutable: true, ...(addon?.privateFiles ? { setHeaders: (res) => res.set('Cache-Control', `private, max-age=${days * 86400}, immutable`) } : {}) });
  app.use('/uploads', express.static(UPLOAD_DIR, fileCache(7)));
  app.use('/token-art', express.static(ART_FILES, { ...fileCache(30), index: false }));

  const uploadTokens = new Map(); // token -> { room, name, isGM }
  const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
  const upload = multer({
    storage: multer.diskStorage({
      destination: UPLOAD_DIR,
      filename: (req, file, cb) => cb(null, `${crypto.randomBytes(12).toString('hex')}.${MIME_EXT[file.mimetype]}`),
    }),
    limits: { fileSize: 30 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => cb(null, !!MIME_EXT[file.mimetype]),
  });
  // the picture of where the campaign left off, for its page (anyone in that game: <img> can't send headers,
  // so the access key comes in the address)
  app.get('/api/campaign-thumb', (req, res) => {
    const t = uploadTokens.get(String(req.query.t || ''));
    if (!t) return res.sendStatus(401);
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(ROOMS_DIR, `${t.room}.thumb.jpg`), (err) => err && !res.headersSent && res.sendStatus(404));
  });

  // a zip of pictures (handouts or maps): unpacked here, each picture saved like a normal upload
  const ZIP_LIMITS = { bytes: 400 * 1024 * 1024, files: 300, picture: 40 * 1024 * 1024 };
  const zipUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: ZIP_LIMITS.bytes, files: 1 } });
  app.post('/api/upload/zip', (req, res, next) => {
    const t = uploadTokens.get(req.get('x-upload-token'));
    if (!t) return res.status(401).json({ error: 'Not joined' });
    if (!t.isGM) return res.status(403).json({ error: 'Only the GM can do that' });
    next();
  }, zipUpload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Choose a .zip of pictures' });
    let files;
    try {
      let n = 0;
      files = unzipSync(new Uint8Array(req.file.buffer), {
        filter: (f) => !/(^|\/)(__MACOSX|\.)/.test(f.name) && /\.(png|jpe?g|webp|gif)$/i.test(f.name) && f.originalSize <= ZIP_LIMITS.picture && n++ < ZIP_LIMITS.files,
      });
    } catch { return res.status(400).json({ error: "That zip couldn't be opened. Try making it again." }); }
    const paths = Object.keys(files).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const names = tidyNames(paths);
    const out = [];
    paths.forEach((p, i) => {
      const kind = imageKind(files[p]);
      if (!kind) return;
      const file = `${crypto.randomBytes(12).toString('hex')}.${kind}`;
      fs.writeFileSync(path.join(UPLOAD_DIR, file), files[p]);
      out.push({ url: `/uploads/${file}`, ...names[i] });
    });
    if (!out.length) return res.status(400).json({ error: 'No pictures (PNG, JPG, WebP or GIF) in that zip' });
    res.json({ pictures: out });
  });

  // ---------- the device API (devices.js): gadgets follow the game, and with the control key run it ----------
  const deviceKeysOf = (room) => (room.deviceKeys ||= { listen: crypto.randomBytes(10).toString('hex'), control: crypto.randomBytes(14).toString('hex') });
  /** The game a device asked for, and what its key allows ('listen' or 'control'), or an HTTP error. */
  function deviceAccess(req, res, need = 'listen') {
    const id = String(req.params.room || '').toLowerCase();
    if (!okRoomId(id) || !(rooms.has(id) || fs.existsSync(path.join(ROOMS_DIR, `${id}.json`)))) { res.status(404).json({ error: 'No game called that' }); return null; }
    const room = getRoom(id);
    const key = String(req.query.key || req.get('x-lantern-key') || (req.get('authorization') || '').replace(/^Bearer\s+/i, ''));
    const k = room.deviceKeys;
    const level = k && key && safeEqual(key, k.control) ? 'control' : k && key && safeEqual(key, k.listen) ? 'listen' : null;
    if (!level) { res.status(401).json({ error: 'Wrong or missing key: the GM finds the keys in the Scene tab ▸ Devices' }); return null; }
    if (need === 'control' && level !== 'control') { res.status(403).json({ error: 'That’s the listening key: commands need the control key' }); return null; }
    return { room, level };
  }
  const stateFor = (room) => {
    const sc = activeScene(room);
    return {
      game: room.id, title: normalPage(room.page).title || room.id,
      scene: { id: sc.id, name: sc.name },
      players: [...room.sockets].filter((x) => x.data?.name && !x.data.display).map((x) => ({ name: x.data.name, gm: !!x.data.isGM })),
      combat: combatView(combatFor(room.combat, { isGM: false })),
      party: partyView(sc), clocks: clocksView(room.clocks), mood: room.mood || null,
    };
  };
  const devCors = (req, res, next) => { res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, x-lantern-key, authorization' }); if (req.method === 'OPTIONS') return res.sendStatus(204); next(); };
  app.options('/api/device/:room*', devCors);
  app.get('/api/device/:room/events', devCors, (req, res) => {
    const a = deviceAccess(req, res); if (!a) return;
    devices.attach(a.room.id, res, { level: a.level, state: stateFor(a.room) });
  });
  app.get('/api/device/:room/state', devCors, (req, res) => {
    const a = deviceAccess(req, res); if (!a) return;
    res.set('Cache-Control', 'no-cache').json(stateFor(a.room));
  });
  app.post('/api/device/:room', devCors, express.json({ limit: '16kb', type: () => true }), async (req, res) => {
    const a = deviceAccess(req, res, 'control'); if (!a) return;
    const { room } = a;
    // a runaway gadget can't flood the table: 30 commands per 10 seconds per game
    const now = Date.now();
    room.devRate = (room.devRate || []).filter((t) => now - t < 10e3);
    if (room.devRate.length >= 30) return res.status(429).json({ error: 'Too many commands: slow down' });
    room.devRate.push(now);
    const p = req.body && typeof req.body === 'object' ? req.body : {};
    const from = cleanName(p.from) || 'Device';
    try {
      switch (p.action) {
        case 'ping': return res.json({ ok: true, state: stateFor(room) });
        case 'cue': {
          const want = str(p.name ?? p.id, 60).trim().toLowerCase();
          const cue = cleanCues(room.cues, uid).find((c) => c.id === p.id || c.name.toLowerCase() === want);
          if (!cue) throw new Error('No cue by that name');
          return res.json({ ok: true, misses: await runCue(room, cue) });
        }
        case 'next': case 'prev': {
          const c = room.combat;
          if (!c.active) throw new Error('Combat hasn’t started');
          const lines = nextTurn(c, room.settings.ruleset || 'generic', (sides) => crypto.randomInt(1, sides + 1), p.action === 'prev' ? -1 : 1);
          const round = lines.filter((l) => /^Round \d+$/.test(l));
          if (round.length) postMessage(room, { kind: 'text', from: 'Combat', color: '#e8a33d', isGM: true, text: round.join('\n'), visibility: 'all' });
          sendCombat(room); save(room);
          return res.json({ ok: true, combat: combatView(combatFor(c, { isGM: false })) });
        }
        case 'roll': {
          const result = await rollExpression(str(p.expr, 120) || '1d20', secureRoll);
          const m = postRoll(room, { kind: 'roll', from, color: colorFor(from), isGM: false, label: str(p.label, 80), meta: {}, result, source: 'digital', visibility: 'all' }, { name: from, isGM: false });
          return res.json({ ok: true, roll: rollView(m) });
        }
        case 'say': {
          const text = str(p.text, 500).trim();
          if (!text) throw new Error('Nothing to say');
          postMessage(room, { kind: 'text', from, color: colorFor(from), isGM: false, text, visibility: 'all' });
          return res.json({ ok: true });
        }
        case 'handout': {
          const want = str(p.name ?? '', 120).trim().toLowerCase();
          const h = (room.handouts || []).find((x) => x.id === p.id || x.name.toLowerCase() === want);
          if (!h) throw new Error('No handout by that name');
          if (!h.shown) { h.shown = true; for (const so of room.sockets) if (so.data?.isGM) so.emit('handouts', room.handouts); }
          devices.emit(room, 'handout', { handout: { caption: h.name, image: h.image } });
          postMessage(room, { kind: 'handout', from, color: colorFor(from), isGM: true, image: h.image, caption: h.name, width: h.width, height: h.height });
          return res.json({ ok: true });
        }
        case 'signal': {
          const name = str(p.name, 40).trim();
          if (!name) throw new Error('Name the signal');
          return res.json({ ok: true, ...propSignal(room, { who: from, gm: false, signal: name, text: str(p.text, 500), code: str(p.code, 80), prop: 'device' }) });
        }
        case 'mood': return res.json({ ok: true, misses: await runCue(room, cleanCue({ actions: [{ type: 'lights.look', color: p.color, bri: p.bri ?? 70, fx: p.fx, fade: p.fade ?? 1, screen: p.screen !== false }] }, uid)) });
        case 'flash': return res.json({ ok: true, misses: await runCue(room, cleanCue({ actions: [{ type: 'lights.flash', color: p.color || '#ffffff', screen: p.screen !== false }] }, uid)) });
        case 'clear': return res.json({ ok: true, misses: await runCue(room, cleanCue({ actions: [{ type: 'lights.clear' }] }, uid)) });
        default: throw new Error(`Unknown action: try one of ${DEVICE_ACTIONS.join(', ')}`);
      }
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  // ----- Lantern Connect: incoming webhooks. The address's last part is the secret; JSON only, 64 KB, 30 per 10 s -----
  app.options('/api/connect/:room/in/:hook', devCors);
  app.post('/api/connect/:room/in/:hook', devCors, express.json({ limit: '64kb', type: () => true }), async (req, res) => {
    const id = String(req.params.room || '').toLowerCase();
    if (!okRoomId(id) || !(rooms.has(id) || fs.existsSync(path.join(ROOMS_DIR, `${id}.json`)))) return res.status(404).json({ error: 'No such webhook' });
    const room = getRoom(id);
    const want = String(req.params.hook || '');
    const hook = (room.connect?.hooks || []).find((h) => safeEqual(h.id, want));
    if (!hook) return res.status(404).json({ error: 'No such webhook' });
    if (!hook.enabled) return res.status(409).json({ error: 'That webhook is switched off' });
    const now = Date.now();
    room.hookRate = (room.hookRate || []).filter((t) => now - t < 10e3);
    if (room.hookRate.length >= CONNECT_LIMITS.hookRate) return res.status(429).json({ error: 'Too many calls: slow down' });
    room.hookRate.push(now);
    const data = req.body && typeof req.body === 'object' ? req.body : {};
    const entry = { at: now, dir: 'in', name: hook.name, why: hook.action.kind, ok: true, answer: JSON.stringify(data).slice(0, 300) };
    try {
      await runHookAction(room, hook, data);
    } catch (e) { entry.ok = false; entry.error = String(e.message).slice(0, 300); }
    connectHub.note(room, entry); save(room);
    devices.emit(room, 'webhook', { hook: hook.name, data });
    logic.fire(room, 'connect', { who: '', gm: false, connect: { source: 'webhook', name: hook.name, data }, text: JSON.stringify(data).slice(0, 500) });
    res.status(entry.ok ? 200 : 400).json(entry.ok ? { ok: true } : { error: entry.error });
  });
  /** What an incoming webhook does at the table. Blanks in its chat line come from the call: {{data.who}}. */
  async function runHookAction(room, hook, data) {
    const a = hook.action;
    const ev = { type: 'webhook', hook: hook.name, data, game: room.id };
    const find = (list, ref) => (list || []).find((x) => x.id === ref || String(x.name || '').toLowerCase() === String(ref).toLowerCase());
    switch (a.kind) {
      case 'chat': case 'gmchat': {
        const text = str(fillText(a.text, ev), 500).trim();
        if (text) postMessage(room, { kind: 'text', from: hook.name, color: colorFor(hook.name), isGM: true, text, visibility: a.kind === 'gmchat' ? 'gm' : 'all' });
        break;
      }
      case 'cue': {
        const cue = find(cleanCues(room.cues, uid), a.ref);
        if (!cue) throw new Error('Its cue has been deleted');
        await runCue(room, cue); break;
      }
      case 'handout': {
        const h = find(room.handouts, a.ref);
        if (!h) throw new Error('Its handout has been deleted');
        if (!h.shown) { h.shown = true; for (const so of room.sockets) if (so.data?.isGM) so.emit('handouts', room.handouts); }
        devices.emit(room, 'handout', { handout: { caption: h.name, image: h.image } });
        postMessage(room, { kind: 'handout', from: hook.name, color: colorFor(hook.name), isGM: true, image: h.image, caption: h.name, width: h.width, height: h.height });
        break;
      }
      case 'scene': {
        const sc = find(room.scenes, a.ref);
        if (!sc) throw new Error('Its scene has been deleted');
        if (room.activeScene !== sc.id) {
          room.activeScene = sc.id;
          room.sceneLog = Array.isArray(room.sceneLog) ? room.sceneLog : [];
          room.sceneLog.push({ id: sc.id, name: str(sc.name, 80), at: Date.now() });
          devices.emit(room, 'scene', { scene: { id: sc.id, name: sc.name } });
          updateExplored(sc); sendScene(room); sendSceneList(room);
        }
        break;
      }
      default: break;
    }
  }
  /** Connect's state for the GM's page: never the keys themselves (the game's own broker password is the GM's to see). */
  const connectFor = (room) => {
    const cx = room.connect;
    return {
      connections: cx.connections.map((c) => ({ ...c, hasSecret: !!cx.secrets[c.id] })),
      requests: cx.requests, hooks: cx.hooks, log: cx.log.slice(-100),
      links: connectHub.linkStatus(room), broker: { ...cx.broker, clients: mqttBroker.clientsOf(room.id).length },
      policy: null,
    };
  };
  /** A .lantern-connect file (or a marketplace template) into a game. Returns what was added. */
  /**
   * A module's Traveller market (`snapshot.market` = { catalogue: { name, items }, settings }): the catalogue goes
   * into DATA_DIR/market-catalogues (server-wide, like one loaded in the market's setup) and the game's market uses it.
   * Only someone who may manage catalogues (Lantern Plus: admins) adds or replaces one; anyone else can still pick up
   * one of the same name that's already here. Returns { id, name, items }.
   */
  function importMarket(room, raw, by) {
    const cat = raw?.catalogue;
    if (!cat || typeof cat !== 'object') throw new Error('No catalogue in it');
    const name = str(cat.name, 80).trim() || 'Market catalogue';
    const id = catalogueId(name);
    if (!id) throw new Error('The catalogue has no name');
    const items = cleanCatalogue(Array.isArray(cat.items) ? cat.items.slice(0, MARKET_MAX_ITEMS) : []);
    if (!items.length) throw new Error('No items in the catalogue');
    const may = addon?.canManageCatalogues ? !!addon.canManageCatalogues(by) : addon?.canManageArt ? !!addon.canManageArt(by) : true;
    if (may) {
      fs.mkdirSync(CATALOGUE_DIR, { recursive: true });
      fs.writeFileSync(path.join(CATALOGUE_DIR, `${id}.json`), JSON.stringify({ name, items }));
      catalogueCache.delete(id);
    } else if (!catalogueGet(id)) throw new Error('Only the server’s admins can add market catalogues');
    const settings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    const { catalogue: _c, open: _o, ...keep } = settings; // the market opens when the GM says so
    room.market = cleanMarket({ ...keep, catalogue: id }, marketOf(room));
    for (const r of rooms.values()) if (r.market?.catalogue === id || r === room) sendMarket(r);
    save(room);
    return { id, name, items: items.length };
  }
  function importConnect(room, raw, by) {
    const b = cleanBundle(raw);
    const r = adoptBundle(room.connect, b, { by, newHookId: hookId });
    connectHub.syncLinks(room);
    sendConnect(room); save(room);
    return { ...r, summary: bundleSummary(b).text };
  }
  connectHub.onMqtt = (room, conn, topic, payload) => { if (!room.deleted) incoming(room, conn.name, topic, payload); };
  connectHub.onStatus = (room) => {
    if (room.connectStatusTimer) return;
    room.connectStatusTimer = setTimeout(() => { room.connectStatusTimer = null; if (!room.deleted) sendConnect(room); }, 300);
  };
  const sendConnect = (room) => { for (const s of room.sockets) if (s.data?.isGM) s.emit('connect:state', { ...connectFor(room), policy: connectHub.policySafe(s.data.name) }); };
  connectHub.onLog = (room, entry) => { for (const s of room.sockets) if (s.data?.isGM) s.emit('connect:log', entry); };

  /** Where gadgets on the network can reach this server (its LAN addresses on this port). */
  const lanUrls = () => Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => `http://${i.address}:${PORT}`).slice(0, 4);

  app.post('/api/upload', (req, res, next) => {
    if (!uploadTokens.has(req.get('x-upload-token'))) return res.status(401).json({ error: 'Not joined' });
    next();
  }, upload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Images only (png, jpg, webp, gif)' });
    res.json({ url: `/uploads/${req.file.filename}` });
  });
  // ---------- audio (GM's music, ambience and sound effects) ----------
  const AUDIO_MAX_MB = Number(opts.audioMaxMb ?? process.env.AUDIO_MAX_MB ?? 300);
  const AUDIO_EXT = { mp3: 'mp3', mpeg: 'mp3', ogg: 'ogg', oga: 'ogg', opus: 'opus', m4a: 'm4a', mp4: 'm4a', aac: 'aac', wav: 'wav', wave: 'wav', flac: 'flac', webm: 'webm' };
  const audioExt = (file) => {
    const fromName = /\.([a-z0-9]{2,5})$/i.exec(file.originalname || '')?.[1]?.toLowerCase();
    if (fromName && AUDIO_EXT[fromName]) return AUDIO_EXT[fromName];
    const sub = /^audio\/(x-)?([a-z0-9]+)/i.exec(file.mimetype || '')?.[2]?.toLowerCase();
    return sub ? AUDIO_EXT[sub] || null : null;
  };
  const audioUpload = multer({
    storage: multer.diskStorage({
      destination: UPLOAD_DIR,
      filename: (req, file, cb) => cb(null, `${crypto.randomBytes(12).toString('hex')}.${audioExt(file)}`),
    }),
    limits: { fileSize: AUDIO_MAX_MB * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => cb(null, !!audioExt(file)),
  });
  app.post('/api/audio', (req, res, next) => {
    const t = uploadTokens.get(req.get('x-upload-token'));
    if (!t) return res.status(401).json({ error: 'Not joined' });
    if (!t.isGM) return res.status(403).json({ error: 'Only the GM can add audio' });
    req.lantern = t;
    next();
  }, audioUpload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Audio files only (mp3, ogg, m4a, wav, flac, opus, webm)' });
    const room = getRoom(req.lantern.room);
    if (room.audio.tracks.length >= SB.MAX_TRACKS) {
      fs.rm(req.file.path, { force: true }, () => {});
      return res.status(400).json({ error: `That's the limit of ${SB.MAX_TRACKS} tracks — delete some first` });
    }
    const original = Buffer.from(req.file.originalname || '', 'latin1').toString('utf8');
    const track = SB.cleanTrack({
      id: uid(), url: `/uploads/${req.file.filename}`,
      name: str(req.body?.name, 80) || original.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' '),
      kind: req.body?.kind, duration: req.body?.duration, volume: 1,
    });
    room.audio.tracks.push(track);
    sendAudio(room); save(room);
    res.json({ id: track.id });
  });

  // ---------- PDF library ----------
  const LIBRARY_MAX_MB = Number(opts.libraryMaxMb ?? process.env.LIBRARY_MAX_MB ?? 1024);
  const library = new Library(DATA_DIR, { onChange: () => sendLibraryAll(), log });
  library.ownUploads = addon?.ownUploads === true; // PDFs are their uploader's (Lantern Plus)
  const tokenInfo = (req) => uploadTokens.get(req.get('x-upload-token') || req.query.t);
  const pdfUpload = multer({
    dest: path.join(DATA_DIR, 'library', 'incoming'),
    limits: { fileSize: LIBRARY_MAX_MB * 1024 * 1024, files: 20 },
    fileFilter: (req, file, cb) => cb(null, file.mimetype === 'application/pdf' || /\.pdf$/i.test(file.originalname)),
  });
  app.post('/api/library', (req, res, next) => {
    const t = tokenInfo(req);
    if (!t) return res.status(401).json({ error: 'Not joined' });
    if (!t.isGM) return res.status(403).json({ error: 'Only the GM can add PDFs' });
    next();
  }, pdfUpload.array('file', 20), (req, res) => {
    const t = tokenInfo(req) || {};
    const added = [], rejected = [];
    for (const f of req.files || []) {
      // check it really is a PDF before keeping it
      let head = '';
      try { const fd = fs.openSync(f.path, 'r'); const b = Buffer.alloc(1024); fs.readSync(fd, b, 0, 1024, 0); fs.closeSync(fd); head = b.toString('latin1'); } catch {}
      if (!head.includes('%PDF-')) { fs.rm(f.path, { force: true }, () => {}); rejected.push(f.originalname); continue; }
      added.push(library.add(f.path, Buffer.from(f.originalname, 'latin1').toString('utf8'), f.size, { room: t.room || '', by: t.name || '' }).id);
    }
    if (!added.length) return res.status(400).json({ error: rejected.length ? `Not a PDF: ${rejected.join(', ')}` : 'Choose a PDF file' });
    res.json({ ids: added, rejected });
  });
  // The browser add-on that reads a Roll20 campaign, zipped up for the GM.
  app.get('/api/import/extension.zip', (req, res) => {
    const dir = path.join(__dirname, 'tools', 'roll20-export');
    let files;
    try { files = fs.readdirSync(dir).filter((f) => /\.(json|js|css|md)$/.test(f)); } catch { files = []; }
    if (!files.length) return res.status(404).json({ error: 'The add-on is missing from this copy of Lantern' });
    const entries = {};
    for (const f of files) entries[`roll20-export/${f}`] = fs.readFileSync(path.join(dir, f));
    res.type('application/zip').set('Content-Disposition', 'attachment; filename="lantern-roll20-export.zip"');
    res.send(Buffer.from(zipSync(entries, { level: 6 })));
  });

  // ---------- importing a campaign from Roll20 ----------
  // The file comes from the extension in tools/roll20-export. Pictures still
  // live on Roll20's servers at this point, so we fetch them here; that takes a
  // while, which is why this is HTTP with progress over the socket rather than
  // one socket call.
  const importUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 200 * 1024 * 1024, files: 1 } });
  const importing = new Set(); // room ids, so two imports can't race
  app.post('/api/import', (req, res, next) => {
    const t = tokenInfo(req);
    if (!t) return res.status(401).json({ error: 'Not joined' });
    if (!t.isGM) return res.status(403).json({ error: 'Only the GM can import a campaign' });
    next();
  }, importUpload.single('file'), async (req, res) => {
    const t = tokenInfo(req);
    const room = getRoom(t.room);
    if (importing.has(room.id)) return res.status(409).json({ error: 'An import is already running' });

    const data = readRoll20File(req.file?.buffer);
    if (!data) return res.status(400).json({ error: 'Choose the .lantern.json file the Roll20 add-on saved, or a zip with it inside', notRoll20: true });
    res.json({ ok: true, pages: (data.pages || []).length, characters: (data.characters || []).length, handouts: (data.handouts || []).length });
    importRoll20(room, data).catch(() => {});
  });

  /**
   * Bring a Roll20 export into a game: pictures fetched from Roll20, then scenes, sheets and notes added.
   * Progress goes to the GM's sockets (`import:*`). Also on `core`, so Lantern Plus can start a new game from one.
   */
  async function importRoll20(room, data) {
    const toGM = (event, payload) => { for (const so of room.sockets) if (so.data.isGM) so.emit(event, payload); };
    if (importing.has(room.id)) throw new Error('An import is already running');
    importing.add(room.id);
    try {
      const urls = imageUrls(data);
      toGM('import:progress', { stage: 'images', done: 0, total: urls.length });
      const { images, failed } = await downloadImages(urls, UPLOAD_DIR, {
        onProgress: (done, total) => { if (done % 5 === 0 || done === total) toGM('import:progress', { stage: 'images', done, total }); },
      });
      toGM('import:progress', { stage: 'building', done: urls.length, total: urls.length });

      const built = buildCampaign(data, { images, system: room.settings?.ruleset || 'generic', owner: '' });
      if (room.scenes.length + built.scenes.length > MAX_SCENES) throw new Error(`That would be more than ${MAX_SCENES} scenes`);
      if (room.notes.length + built.notes.length > 2000) throw new Error('That would be more than 2000 notes');

      // a brand-new game's single empty scene makes way for the imported ones
      const empty = (sc) => !sc.map?.image && !sc.tokens?.length && !sc.drawings?.length && !sc.walls?.length;
      const blank = room.scenes.length === 1 && empty(room.scenes[0]) && !room.notes.length && built.scenes.length;
      for (const sc of built.scenes) {
        const scene = normaliseScene({ ...sc, id: uid(), fog: { ...freshFog(), mode: sc.fogMode } });
        delete scene.fogMode;
        scene.tokens = scene.tokens.map((tk) => cleanToken(tk, { id: uid() }));
        scene.walls = scene.walls.map((w) => ({ ...w, id: uid() }));
        room.scenes.push(scene);
      }
      if (blank) room.scenes.shift();
      if (!sceneById(room, room.activeScene)) room.activeScene = room.scenes[0].id;
      for (const sh of built.sheets) {
        delete sh._roll20Id;
        room.sheets.push({ id: uid(), owner: sh.owner, shared: sh.shared, system: sh.system, data: cleanSheetData(sh.data), updated: Date.now() });
      }
      for (const n of built.notes) {
        room.notes.push({ id: uid(), owner: '', created: Date.now(), updated: Date.now(), ...cleanNote(n) });
      }
      if (data.campaign?.name && !normalPage(room.page).title) room.page = { ...normalPage(room.page), title: str(data.campaign.name, 80) };

      sendSceneList(room); sendScene(room); sendSheets(room); sendNotes(room); sendPage(room); save(room);
      const warnings = [...built.warnings];
      if (failed.length) warnings.unshift(`${failed.length} picture${failed.length === 1 ? '' : 's'} could not be downloaded from Roll20`);
      toGM('import:done', { report: built.report, warnings });
      log(`  Imported ${built.report.scenes} scenes, ${built.report.sheets} sheets and ${built.report.notes} notes into ${room.id}`);
      return { report: built.report, warnings };
    } catch (e) {
      toGM('import:error', { message: e.message || String(e) });
      log(`  Roll20 import into ${room.id} failed: ${e.message || e}`);
      throw e;
    } finally {
      importing.delete(room.id);
    }
  }
  core.importRoll20 = (roomId, data) => importRoll20(getRoom(roomId), data);
  core.readRoll20File = readRoll20File;

  // ---------- opening a .lantern module (a prepared campaign or scenario) into a game ----------
  // Lantern Server's marketplace exports these. Everything in the module is added to the game: scenes, notes,
  // handouts, the GM's characters (NPCs), music, and its PDFs into the library. A game that's still blank gets the
  // module's title, description and game system too.
  // an NPC for the GM's library (Library ▸ NPCs); also used when a module brings its own
  const cleanNpc = (n, id) => {
    if (!n || typeof n !== 'object') throw new Error('Not an NPC');
    const name = str(n.name, NPC_LIMITS.name).trim();
    if (!name) throw new Error('Give the NPC a name');
    return {
      id, name, system: str(n.system, 20) || 'generic', group: cleanPath(str(n.group, NPC_LIMITS.group * 2)).slice(0, NPC_LIMITS.group),
      about: str(n.about, NPC_LIMITS.about), image: okImage(n.image), data: cleanSheetData(n.data || {}), updated: Date.now(),
    };
  };
  async function importModule(roomId, file, { gm = '' } = {}) {
    const room = getRoom(roomId);
    const tmp = path.join(DATA_DIR, 'tmp', `module-${Date.now()}-${uid()}`);
    try {
      const { head, uploads, pdfs } = await unpackModule(file, { uploadsDir: UPLOAD_DIR, pdfDir: tmp });
      const snap = head.snapshot;
      const meta = head.meta;
      const arr = (x) => (Array.isArray(x) ? x : []);
      const blank = (sc) => !sc.map.image && !sc.tokens.length && !sc.drawings.length && !sc.walls.length;
      const wasBlank = room.scenes.length === 1 && blank(room.scenes[0]) && !room.notes.length && !room.handouts?.length;
      const scenesIn = arr(snap.scenes).filter((sc) => sc && typeof sc === 'object');
      if (room.scenes.length + scenesIn.length > MAX_SCENES) throw new Error(`That would be more than ${MAX_SCENES} scenes`);
      if (room.notes.length + arr(snap.notes).length > 2000) throw new Error('That would be more than 2000 notes');
      // PDFs: keep their ids, so the notes' [[pdf:…]] links and the module's sharing still work
      const docs = [];
      for (const id of pdfs) {
        if (library.get(id)) continue;
        const info = arr(head.docs).find((d) => d?.id === id) || {};
        fs.copyFileSync(path.join(tmp, `${id}.pdf`), path.join(library.dir, `${id}.pdf`));
        docs.push({ id, title: str(info.title, 120) || 'PDF', pages: num(info.pages, 0, 0, 100000), size: fs.statSync(path.join(library.dir, `${id}.pdf`)).size, uploadedAt: Date.now(), share: {} });
      }
      for (const d of docs) { d.room = room.id; if (gm) d.by = gm; }
      library.adopt(docs);
      for (const id of pdfs) library.addRoom(id, room.id, gm); // one that was already here joins this game (and this GM) too
      for (const p of arr(meta.pdfs)) if (p?.share === 'all' && library.get(p.id)) library.update(p.id, room.id, { share: 'all' });
      // the GM's characters (the module's NPCs), with new ids; tokens follow them
      const sheetIds = new Map();
      for (const sh of arr(snap.sheets)) {
        if (!sh || typeof sh !== 'object') continue;
        const id = uid();
        sheetIds.set(sh.id, id);
        room.sheets.push({ id, owner: cleanName(gm) || '', shared: false, system: str(sh.system, 20) || 'generic', data: cleanSheetData(sh.data || {}), updated: Date.now() });
      }
      const sceneIds = new Map();
      if (wasBlank && scenesIn.length) room.scenes = [];
      for (const sc of scenesIn) {
        const base = normaliseScene({ ...sc, id: uid() });
        sceneIds.set(sc.id, base.id);
        base.name = str(sc.name, 60) || 'Scene';
        base.map = cleanMap(sc.map || {}, freshScene('x').map);
        base.tokens = arr(sc.tokens).map((tk) => {
          const t = cleanToken(tk, { id: uid() });
          if (t.sheetId) t.sheetId = sheetIds.get(tk.sheetId) || null;
          return t;
        });
        // walls, drawings and devices keep their ids: devices point at walls, and ids only need to be unique per scene
        room.scenes.push(base);
      }
      if (wasBlank && sceneIds.has(snap.activeScene)) room.activeScene = sceneIds.get(snap.activeScene);
      if (!sceneById(room, room.activeScene)) room.activeScene = room.scenes[0].id;
      for (const n of arr(snap.notes)) {
        if (!n || typeof n !== 'object') continue;
        room.notes.push({ id: uid(), owner: '', created: Date.now(), updated: Date.now(), ...cleanNote({ title: 'Untitled', body: '', folder: '', ...n, share: 'none' }) });
      }
      room.handouts ||= [];
      for (const h of arr(snap.handouts)) {
        const image = okImage(h?.image);
        if (!image || room.handouts.length >= 1000) continue;
        room.handouts.push({ id: uid(), name: str(h.name, 80) || 'Handout', group: cleanPath(str(h.group, 2000)), image, width: num(h.width, 0, 0, 20000), height: num(h.height, 0, 0, 20000), shown: false });
      }
      // the module's random tables and NPC library (since 0.42.0): new ids; a table whose name is taken is skipped
      room.tables ||= []; room.npcs ||= [];
      let tablesIn = 0; let npcsIn = 0;
      for (const t of arr(snap.tables)) {
        if (room.tables.length >= TABLE_LIMITS.tables) break;
        try {
          const ct = cleanTable(t, { id: `c:${uid()}` });
          if (room.tables.some((x) => x.name.toLowerCase() === ct.name.toLowerCase())) continue;
          room.tables.push(ct); tablesIn++;
        } catch { /* a broken table is left out */ }
      }
      for (const n of arr(snap.npcs)) {
        if (room.npcs.length >= NPC_LIMITS.npcs) break;
        try { room.npcs.push(cleanNpc(n, uid())); npcsIn++; } catch { /* left out */ }
      }
      for (const s of room.sockets) if (s.data?.isGM) s.emit('gmlib', { tables: room.tables, npcs: room.npcs });
      // Lantern Connect (no keys: the GM types their own; webhooks get new addresses)
      let connectIn = 0;
      if (snap.connect) { try { connectIn = importConnect(room, snap.connect, gm).requests; } catch (e) { log(`  Its Connect setup wasn't added: ${e.message}`); } }
      // a Traveller market catalogue (since 0.66.0)
      let marketIn = 0;
      if (snap.market) { try { marketIn = importMarket(room, snap.market, gm).items; } catch (e) { log(`  Its market catalogue wasn't added: ${e.message}`); } }
      // music: only into a game that has none yet
      if (snap.audio && !room.audio.tracks.length) room.audio = SB.loadAudio(snap.audio);
      if (wasBlank) {
        const rs = str(meta.ruleset || snap.settings?.ruleset, 20);
        if (!room.settings.ruleset && RULESETS[rs]) room.settings.ruleset = rs;
        const page = normalPage(room.page);
        room.page = normalPage({ ...page, title: page.title || str(snap.page?.title || meta.title, 80), description: page.description || str(snap.page?.description || meta.description, 4000), banner: page.banner || okImage(snap.page?.banner) || '' });
      }
      for (const s of room.sockets) if (s.data?.isGM) s.emit('handouts', room.handouts);
      sendSceneList(room); sendScene(room); sendSheets(room); sendNotes(room); sendAudio(room); sendSettings(room); sendPage(room); sendMarket(room); sendLibraryAll();
      save(room);
      const report = { title: str(meta.title, 80) || 'The module', scenes: scenesIn.length, notes: arr(snap.notes).length, handouts: arr(snap.handouts).length, sheets: sheetIds.size, tables: tablesIn, npcs: npcsIn, connect: connectIn, market: marketIn, pdfs: docs.length, pictures: uploads };
      log(`  Opened ${report.title} into ${room.id}: ${report.scenes} scenes, ${report.notes} notes, ${report.handouts} handouts, ${report.pdfs} PDFs`);
      return report;
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  const moduleUpload = multer({ dest: path.join(DATA_DIR, 'tmp'), limits: { fileSize: 2 * 1024 ** 3, files: 1 } });
  // game plugins: the GM installs one from a .zip; anyone can get the example to copy
  const pluginUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024, files: 1 } });
  app.post('/api/plugins', (req, res, next) => {
    const t = tokenInfo(req);
    if (!t) return res.status(401).json({ error: 'Not joined' });
    if (!t.isGM) return res.status(403).json({ error: 'Only the GM can add plugins' });
    next();
  }, (req, res, next) => pluginUpload.single('file')(req, res, (err) => (err ? res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'That plugin is too big (limit 20 MB)' : "That plugin didn't upload" }) : next())), (req, res) => {
    const t = tokenInfo(req);
    if (!req.file) return res.status(400).json({ error: 'Choose a plugin (.zip)' });
    try {
      const p = plugins.install(req.file.buffer, t.name);
      registerPlugin(p);
      // and turn it on in the campaign it was added from
      const room = rooms.get(t.room);
      if (room && !pluginsOf(room).includes(p.key)) {
        room.settings.plugins = [...pluginsOf(room), p.key].slice(-20);
        sendPlugins(room); sendSettings(room); sendProps(room); save(room);
      }
      res.json({ key: p.key, name: p.manifest.name });
    } catch (e) { res.status(400).json({ error: e.message || String(e) }); }
  });
  app.get('/api/plugins/example.zip', (req, res) => {
    try { res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="hearth-and-hazard-plugin.zip"' }).send(zipFolder(EXAMPLE_PLUGIN)); } catch { res.sendStatus(404); }
  });
  app.get('/api/plugins/:key.zip', (req, res) => {
    const t = tokenInfo(req);
    if (!t?.isGM) return res.status(403).json({ error: 'Only the GM can download plugins' });
    const p = plugins.get(req.params.key);
    if (!p) return res.sendStatus(404);
    res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${p.manifest.id}-${p.manifest.version.replace(/[^\w.-]/g, '')}.zip"` }).send(plugins.zip(p.key));
  });

  app.post('/api/import-module', (req, res, next) => {
    const t = tokenInfo(req);
    if (!t) return res.status(401).json({ error: 'Not joined' });
    if (!t.isGM) return res.status(403).json({ error: 'Only the GM can open a module' });
    if (importing.has(t.room)) return res.status(409).json({ error: 'An import is already running' });
    next();
  }, moduleUpload.single('file'), async (req, res) => {
    const t = tokenInfo(req);
    if (!req.file) return res.status(400).json({ error: 'Choose a .lantern file' });
    importing.add(t.room);
    try { res.json({ report: await importModule(t.room, req.file.path, { gm: t.name }) }); }
    catch (e) { res.status(400).json({ error: e.message || String(e) }); }
    finally { importing.delete(t.room); fs.rm(req.file.path, { force: true }, () => {}); }
  });

  app.get('/api/library/:id.pdf', (req, res) => {
    const t = tokenInfo(req);
    const doc = library.get(req.params.id);
    if (!t) return res.status(401).end();
    if (!library.canSee(doc, t.room, t)) return res.status(404).end();
    res.set('Cache-Control', 'private, max-age=3600');
    res.set('Content-Disposition', 'inline');
    res.type('application/pdf');
    res.sendFile(library.pdfPath(doc), { acceptRanges: true });
  });
  // scenario prep results (GM only; they contain the whole scenario's text)
  app.get('/api/library/:id/scenario', (req, res) => {
    const t = tokenInfo(req);
    if (!t) return res.status(401).end();
    if (!t.isGM) return res.status(403).end();
    const doc = library.get(req.params.id);
    if (!doc || !library.mine(doc, t.room, t)) return res.status(404).json({ error: 'No such PDF' });
    const r = library.scenario(req.params.id);
    if (!r) return res.status(404).json({ error: 'Not analysed yet' });
    res.set('Cache-Control', 'no-store');
    res.json(r);
  });

  app.use((err, req, res, next) => {
    if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: `File too large (limit ${req.path.startsWith('/api/audio') ? AUDIO_MAX_MB : LIBRARY_MAX_MB} MB)` });
    res.status(400).json({ error: err.message || 'Upload failed' });
  });

  const server = http.createServer(app);
  server.on('upgrade', (req, socket, head) => { if (/^\/mqtt\/?(\?|$)/.test(req.url || '')) mqttBroker.upgrade(req, socket, head); });
  const sockets = new Set();
  server.on('connection', (c) => { sockets.add(c); c.on('close', () => sockets.delete(c)); });
  const io = new Server(server, { maxHttpBufferSize: 1e6, cors: { origin: APP_ORIGINS } });

  const PLAYER_COLORS = ['#e07a5f', '#81b29a', '#f2cc8f', '#6d9dc5', '#c77dff', '#ef476f', '#06d6a0', '#ffd166'];
  const colorFor = (name) => PLAYER_COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % PLAYER_COLORS.length];

  const secureRoll = async (sides) => crypto.randomInt(1, sides + 1);

  // ---------- video relay ----------
  // STUN finds a direct route between players. Mobile data, hotspots and some broadband block direct
  // links, so a TURN relay passes the (still encrypted) video along instead. Browsers only use the relay
  // when a direct link fails. Choices, saved per server and set by the GM in the Scene tab:
  //   free   — Metered's public Open Relay (no sign-up; ~20 GB a month shared; credentials made here)
  //   custom — your own relay, e.g. a Metered or Cloudflare account, or coturn
  //   off    — direct connections only
  const STUN = { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] };
  const OPEN_RELAY = { host: 'staticauth.openrelay.metered.ca', secret: 'openrelayprojectsecret' };
  const VIDEO_FILE = path.join(DATA_DIR, 'video.json');
  const envTurn = opts.turnUrl || process.env.TURN_URL;
  let videoSettings = { relay: 'free', url: '', username: '', credential: '' };
  try { videoSettings = { ...videoSettings, ...JSON.parse(fs.readFileSync(VIDEO_FILE, 'utf8')) }; } catch { /* defaults */ }
  if (envTurn) videoSettings = { relay: 'custom', url: envTurn, username: opts.turnUsername || process.env.TURN_USERNAME || '', credential: opts.turnCredential || process.env.TURN_CREDENTIAL || '', fromEnv: true };
  /** The servers a browser should try, with fresh relay credentials (shared-secret TURN, valid a day). */
  function iceServersFor(name) {
    const list = [STUN];
    if (videoSettings.relay === 'free') {
      const username = `${Math.floor(Date.now() / 1000) + 24 * 3600}:${String(name || 'lantern').replace(/[^\w-]/g, '').slice(0, 20) || 'lantern'}`;
      const credential = crypto.createHmac('sha1', OPEN_RELAY.secret).update(username).digest('base64');
      const h = OPEN_RELAY.host;
      list.push({ urls: [`turn:${h}:80`, `turn:${h}:80?transport=tcp`, `turn:${h}:443`, `turns:${h}:443?transport=tcp`], username, credential });
    } else if (videoSettings.relay === 'custom' && videoSettings.url) {
      list.push({ urls: videoSettings.url.split(',').map((u) => u.trim()).filter(Boolean), username: videoSettings.username || undefined, credential: videoSettings.credential || undefined });
    }
    return list;
  }

  io.on('connection', (socket) => {
    let room = null;
    const me = () => socket.data;
    const fail = (ack, error) => typeof ack === 'function' && ack({ error });
    const ok = (ack, data = {}) => typeof ack === 'function' && ack({ ok: true, ...data });
    const guard = (fn, { display = false } = {}) => async (payload, ack) => {
      if (!room) return fail(ack, 'Join a room first');
      if (socket.data?.display && !display) return fail(ack, 'The table display only shows the game');
      try { await fn(payload || {}, ack); } catch (e) { fail(ack, e.message || 'Error'); }
    };
    const gmOnly = (fn) => guard((p, ack) => (me().isGM ? fn(p, ack) : fail(ack, 'GM only')));

    // an add-on's own socket events, with the same guards
    addon?.socket?.({ socket, guard, gmOnly, ok, fail, me, room: () => room, core });

    socket.on('join', (p = {}, ack) => {
      const roomId = str(p.room, 40).toLowerCase();
      if (!okRoomId(roomId)) return fail(ack, 'Room names: lowercase letters, numbers and dashes');
      let name, wantsGM, display = false;
      if (p.display) {
        // the table display (a TV or second screen showing what the players see): it has its own key, from the GM
        const r = getRoom(roomId);
        if (!r.displayKey || !safeEqual(String(p.display), r.displayKey)) return fail(ack, 'That table display link is old: open a new one from the GM’s Scene tab');
        name = 'Table'; wantsGM = false; display = true;
      } else if (addon?.join) {
        // an add-on decides who this is (e.g. from their login) and whether they're a GM here
        const who = addon.join({ socket, payload: p, room: roomId });
        if (who?.error) return fail(ack, who.error);
        name = who.name;
        wantsGM = !!who.isGM;
      } else {
        name = cleanName(p.name);
        if (!name) return fail(ack, 'Pick a name');
        wantsGM = !!p.gmPassword;
        if (wantsGM && !safeEqual(p.gmPassword, GM_PASSWORD)) return fail(ack, 'Wrong GM password');
      }
      if (room) { creditTime(socket, room); avLeave(); room.sockets.delete(socket); socket.leave(room.id); }
      room = getRoom(roomId);
      // Reuse the previous access key after a reconnect, so open PDFs keep loading pages.
      const prev = typeof p.resumeToken === 'string' ? uploadTokens.get(p.resumeToken) : null;
      const reuse = prev && prev.room === roomId && prev.name === name && prev.isGM === wantsGM;
      const uploadToken = reuse ? p.resumeToken : uid() + uid();
      if (reuse) clearTimeout(prev.expiry);
      const oldToken = socket.data?.uploadToken;
      if (oldToken && oldToken !== uploadToken) uploadTokens.delete(oldToken);
      socket.data = { name, isGM: wantsGM, color: colorFor(name), uploadToken, since: Date.now(), ...(display && { display: true }) };
      uploadTokens.set(uploadToken, { room: roomId, name, isGM: wantsGM });
      room.sockets.add(socket);
      socket.join(roomId);
      ok(ack, { name, isGM: wantsGM, color: socket.data.color, uploadToken, version: VERSION, propKey: propKeyFor(roomId, name, wantsGM), accounts: !!addon?.join, display });
      socket.emit('scene', sceneFor(room, me()));
      sendSceneList(room);
      socket.emit('sheets', sheetsFor(room, me()));
      socket.emit('chat:history', room.chat.filter((m) => canSeeMsg(m, me())));
      socket.emit('library', library.listFor(room.id, me()));
      socket.emit('combat', combatFor(room.combat, me()));
      socket.emit('notes', room.notes.filter((n) => noteVisible(n, me())));
      socket.emit('audio', { ...room.audio, serverNow: Date.now() });
      socket.emit('plugins', pluginsFor(room));
      socket.emit('props', propsFor(room, me()), { maker: addon?.propMaker === true });
      if (me().isGM) socket.emit('handouts', room.handouts || []);
      if (me().isGM) socket.emit('gmlib', { tables: room.tables, npcs: room.npcs });
      if (me().isGM) { room.cues = cleanCues(room.cues, uid); socket.emit('cues', room.cues); socket.emit('connect:state', { ...connectFor(room), policy: connectHub.policySafe(me().name) }); socket.emit('lights', lights.status()); socket.emit('displays', displaysOf(room)); }
      if (room.mood) socket.emit('mood', room.mood);
      socket.emit('clocks', clocksFor(room, me().isGM));
      socket.emit('calendar', CAL.calendarFor(calendarOf(room), me().isGM));
      if (!display) socket.emit('boards', boardsFor(room.boards, me().isGM));
      if (room.settings.ruleset === 'traveller') socket.emit('market', marketFull(room, me().isGM));
      socket.emit('page', pageFor(room));
      socket.emit('dice:unlocks', diceUnlocks(socket.data.name, { joining: true })); // materials an add-on says you haven't earned yet (and any just earned)
      socket.emit('dice:style', diceOf(room, socket.data.name)); // your dice, as saved in this campaign
      sendSettings(room);
      sendPresence(room);
      if (me().isGM) socket.emit('logic', logic.stateFor(room));
      if (!display) logic.joined(room, me());
    });

    socket.on('disconnect', () => {
      if (!room) return;
      creditTime(socket, room);
      avLeave();
      room.sockets.delete(socket);
      if (socket.data?.display) sendDisplays(room);
      const t = uploadTokens.get(socket.data?.uploadToken);
      if (t) {
        const tok = socket.data.uploadToken;
        t.expiry = setTimeout(() => uploadTokens.delete(tok), 10 * 60 * 1000);
        t.expiry.unref?.();
      }
      sendPresence(room);
    });

    // ----- video calls: the server only relays WebRTC set-up messages; audio and video go peer to peer -----
    function avLeave() {
      if (!room?.av?.has(socket.id)) return;
      room.av.delete(socket.id);
      socket.to(room.id).emit('av:peer-left', { id: socket.id });
      sendPresence(room);
    }
    socket.on('av:join', guard((p, ack) => {
      room.av ||= new Map();
      const info = { id: socket.id, name: me().name, color: me().color, audio: p.audio !== false, video: !!p.video };
      const peers = [...room.av.values()].filter((x) => x.id !== socket.id);
      room.av.set(socket.id, info);
      socket.to(room.id).emit('av:peer-joined', info);
      sendPresence(room);
      ok(ack, { id: socket.id, peers, iceServers: iceServersFor(me().name), relay: videoSettings.relay });
    }));
    socket.on('av:leave', guard((p, ack) => { avLeave(); ok(ack); }));
    socket.on('video:settings', gmOnly((p, ack) => {
      if (p.set) {
        if (videoSettings.fromEnv) throw new Error('The relay is set by the server (TURN_URL), so it can\'t be changed here');
        const relay = ['free', 'custom', 'off'].includes(p.set.relay) ? p.set.relay : 'free';
        const url = str(p.set.url, 500).trim();
        if (relay === 'custom' && !/^(turns?|stun):/i.test(url.split(',')[0] || '')) throw new Error('A relay address starts with turn: or turns:');
        const credential = p.set.credential === undefined ? videoSettings.credential : str(p.set.credential, 300); // blank = keep the saved one
        videoSettings = { relay, url, username: str(p.set.username, 200), credential };
        fs.writeFileSync(VIDEO_FILE, JSON.stringify(videoSettings));
      }
      const { credential, ...shown } = videoSettings;
      ok(ack, { ...shown, hasCredential: !!credential });
    }));
    socket.on('av:state', guard((p) => {
      const info = room.av?.get(socket.id);
      if (!info) return;
      info.audio = !!p.audio; info.video = !!p.video;
      socket.to(room.id).emit('av:state', { id: socket.id, audio: info.audio, video: info.video });
    }));
    socket.on('av:signal', guard((p) => {
      if (!room.av?.has(socket.id) || !room.av.has(p.to)) return; // both ends must be in this room's call
      const data = p.data && typeof p.data === 'object' ? p.data : null;
      if (!data || JSON.stringify(data).length > 100_000) return;
      io.to(p.to).emit('av:signal', { from: socket.id, data });
    }));

    // ----- scenes (GM) -----
    const myScene = () => sceneOf(room, me());
    const scenesChanged = () => { sendScene(room); sendSceneList(room); save(room); };
    socket.on('scene:create', gmOnly((p, ack) => {
      if (room.scenes.length >= MAX_SCENES) throw new Error(`That's the limit of ${MAX_SCENES} scenes`);
      const base = activeScene(room).map;
      const sc = freshScene(str(p.name, 60).trim() || `Scene ${room.scenes.length + 1}`, {
        gridSize: base.gridSize, unitsPerSquare: base.unitsPerSquare, unitName: base.unitName, gridColor: base.gridColor, gridOpacity: base.gridOpacity,
      });
      if (p.map) sc.map = cleanMap(p.map, sc.map);
      room.scenes.push(sc);
      if (p.view !== false) socket.data.view = sc.id;
      scenesChanged(); ok(ack, { id: sc.id });
    }));
    /**
     * A generated battlemap in one go: the picture, its walls and doors, and its security devices.
     * Optionally sets up the Thaw security console for it, so the netrunner can work the doors and cameras.
     */
    socket.on('scene:build', gmOnly((p, ack) => {
      if (room.scenes.length >= MAX_SCENES) throw new Error(`That's the limit of ${MAX_SCENES} scenes`);
      const sc = freshScene(str(p.name, 60).trim() || `Scene ${room.scenes.length + 1}`, {});
      if (p.map) sc.map = cleanMap(p.map, sc.map);
      const g = sc.map.gridSize;
      const walls = (Array.isArray(p.walls) ? p.walls : []).slice(0, 3000);
      const wallIds = [];
      for (const w of walls) {
        const a = pt(w.a), b = pt(w.b);
        if (!a || !b || (a[0] === b[0] && a[1] === b[1])) { wallIds.push(null); continue; }
        const wall = { id: uid(), a, b, kind: w.kind === 'door' ? 'door' : 'wall', open: false, locked: !!w.locked };
        if (w.kind === 'door' && w.name) wall.name = str(w.name, 60);
        if (w.kind === 'door' && w.secret) { wall.secret = true; wall.locked = false; }
        sc.walls.push(wall); wallIds.push(wall.id);
      }
      for (const d of (Array.isArray(p.devices) ? p.devices : []).slice(0, 200)) {
        if (!DEVICE_TYPES.includes(d.type)) continue;
        const dev = { id: uid(), type: d.type, name: str(d.name, 60) || d.type, x: num(d.x, 0), y: num(d.y, 0), state: DEVICE_STATES[d.type][0], room: str(d.room, 16) };
        if (d.type === 'camera') { dev.dir = num(d.dir, 0, -10, 10); dev.range = 8; }
        if (d.type === 'lock') { dev.wall = wallIds[num(d.door, -1)] || null; if (!dev.wall) continue; }
        if (d.type === 'turret') {
          const t = cleanToken({ x: dev.x, y: dev.y, size: 1, label: dev.name, color: '#5b616b', owners: [] }, { id: uid(), size: 1, owners: [] });
          sc.tokens.push(t); dev.token = t.id;
        }
        sc.devices.push(dev);
      }
      if (p.fog === 'sight') sc.fog.mode = 'sight';
      room.scenes.push(sc);
      if (p.view !== false) socket.data.view = sc.id;
      updateExplored(sc);
      if (p.security) wireSecurity(room, sc, p);
      scenesChanged(); ok(ack, { id: sc.id, devices: sc.devices.length });
    }));
    socket.on('scene:update', gmOnly((p, ack) => {
      const sc = sceneById(room, str(p.id, 32));
      if (!sc) throw new Error('No such scene');
      if ('name' in p) sc.name = str(p.name, 60).trim() || sc.name;
      if ('playerDraw' in p) sc.playerDraw = !!p.playerDraw;
      if ('dice' in p) sc.dice = ['screen', 'table', 'off'].includes(p.dice) ? p.dice : 'screen';
      if ('roofAuto' in p) { if (p.roofAuto === false) sc.roofAuto = false; else delete sc.roofAuto; } // a roof lifts for a player whose token is under it
      scenesChanged(); ok(ack);
    }));
    socket.on('scene:duplicate', gmOnly((p, ack) => {
      const src = sceneById(room, str(p.id, 32));
      if (!src) throw new Error('No such scene');
      if (room.scenes.length >= MAX_SCENES) throw new Error(`That's the limit of ${MAX_SCENES} scenes`);
      const copy = JSON.parse(JSON.stringify(src));
      copy.id = uid(); copy.name = `${src.name} (copy)`;
      for (const t of copy.tokens) { t.id = uid(); }
      for (const d of copy.drawings) d.id = uid();
      for (const w of copy.walls) w.id = uid();
      copy.fog.explored = null;
      room.scenes.splice(room.scenes.indexOf(src) + 1, 0, copy);
      socket.data.view = copy.id;
      scenesChanged(); ok(ack, { id: copy.id });
    }));
    socket.on('scene:delete', gmOnly((p, ack) => {
      const sc = sceneById(room, str(p.id, 32));
      if (!sc) throw new Error('No such scene');
      if (room.scenes.length === 1) throw new Error("A campaign needs at least one scene");
      room.scenes = room.scenes.filter((x) => x !== sc);
      if (room.activeScene === sc.id) room.activeScene = room.scenes[0].id;
      for (const s of room.sockets) if (s.data.view === sc.id) s.data.view = null;
      scenesChanged(); ok(ack);
    }));
    socket.on('scene:order', gmOnly((p, ack) => {
      const ids = Array.isArray(p.ids) ? p.ids.map((x) => str(x, 32)) : [];
      const byId = new Map(room.scenes.map((x) => [x.id, x]));
      const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
      for (const sc of room.scenes) if (!ordered.includes(sc)) ordered.push(sc);
      room.scenes = ordered;
      scenesChanged(); ok(ack);
    }));
    /** GM: look at a scene without moving the players. */
    socket.on('scene:view', gmOnly((p, ack) => {
      const sc = p.id ? sceneById(room, str(p.id, 32)) : null;
      if (p.id && !sc) throw new Error('No such scene');
      socket.data.view = sc ? sc.id : null;
      socket.emit('scene', sceneFor(room, me()));
      sendSceneList(room); ok(ack);
    }));
    /** GM: move everyone to a scene. */
    socket.on('scene:activate', gmOnly((p, ack) => {
      const sc = sceneById(room, str(p.id, 32));
      if (!sc) throw new Error('No such scene');
      socket.data.view = null; // follow the players again
      activateScene(room, sc, me());
      ok(ack);
    }));

    // ----- campaign thumbnail (the GM's view, for the launcher's campaign list) -----
    socket.on('campaign:thumb', gmOnly((p, ack) => {
      const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(typeof p.image === 'string' ? p.image : '');
      if (!m || m[1].length > 400_000) throw new Error('Bad thumbnail');
      const buf = Buffer.from(m[1], 'base64');
      if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('Bad thumbnail');
      fs.writeFile(path.join(ROOMS_DIR, `${room.id}.thumb.jpg`), buf, () => {});
      ok(ack);
    }));

    // ----- 3D dice -----
    /** Where this person is looking on the map (world pixels), so 'table' dice land in view. */
    socket.on('dice:view', (p) => {
      if (!p || typeof p !== 'object') return;
      const v = { x: num(p.x, 0), y: num(p.y, 0), w: num(p.w, 0, 0, 1e6), h: num(p.h, 0, 0, 1e6) };
      socket.data.diceView = v.w > 0 && v.h > 0 ? v : null;
    });
    /** Your own dice: colours, finish, pattern, a picture on the top face. Saved with the campaign under your name. */
    socket.on('dice:style', guard((p, ack) => {
      const style = p?.style == null ? null : cleanDiceStyle(p.style);
      if (p?.style != null && !style) throw new Error("Those dice don't look right — pick a colour and try again");
      const still = style ? diceUnlocks(me().name)?.locked || {} : {};
      const mat = style && materialsIn(style).find((k) => still[k]);
      if (mat) throw new Error(`${FINISHES[mat].label} isn't unlocked yet: ${still[mat]}`);
      if (style) room.diceStyles[me().name] = style; else delete room.diceStyles[me().name];
      save(room);
      ok(ack, { style });
    }));
    /**
     * Your saved dice sets, from the dice designer. An add-on with accounts keeps them with your login
     * (addon.diceSets); without one, sets: null tells the browser to keep them itself.
     */
    socket.on('dice:sets', guard((p, ack) => {
      const store = addon?.diceSets;
      ok(ack, { sets: store ? cleanDiceSets(store.get(me().name)) : null });
    }));
    socket.on('dice:sets:save', guard((p, ack) => {
      const store = addon?.diceSets;
      const sets = cleanDiceSets(p?.sets);
      if (store) store.set(me().name, sets);
      ok(ack, { sets: store ? sets : null });
    }));
    /** Your tokens from the token designer: kept by an add-on with your login (addon.tokens), else by the browser. */
    socket.on('tokens:get', guard((p, ack) => {
      const keep = addon?.tokens;
      ok(ack, { tokens: keep ? cleanTokenLib(keep.get(me().name)) : null });
    }));
    socket.on('tokens:save', guard((p, ack) => {
      const keep = addon?.tokens;
      const list = cleanTokenLib(p?.tokens);
      if (keep) keep.set(me().name, list);
      ok(ack, { tokens: keep ? list : null });
    }));
    /** A token designer token for a character: their tokens on every map change, and new ones use it. */
    socket.on('sheet:token', guard((p, ack) => {
      const sheet = room.sheets.find((x) => x.id === p?.sheetId);
      if (!sheet) throw new Error('No such sheet');
      if (!me().isGM && sheet.owner !== me().name) throw new Error('You can only change your own character');
      const image = p.image == null ? null : okImage(p.image);
      if (p.image != null && !image) throw new Error("That picture isn't on this server");
      sheet.data = { ...(sheet.data || {}) };
      if (image) sheet.data.tokenImage = image; else delete sheet.data.tokenImage;
      for (const sc of room.scenes) {
        for (const t of sc.tokens) {
          if (t.sheetId !== sheet.id) continue;
          if (image) Object.assign(t, { image, framed: true });
          else { t.image = okImage(sheet.data.portrait) || null; delete t.framed; }
        }
      }
      sendSheets(room); sendScene(room); save(room);
      ok(ack, {});
    }));
    /** A character card (the card designer): shown in chat, or kept with the character. Your own, or anyone's for the GM. */
    const cardSheet = (p) => {
      const sheet = room.sheets.find((x) => x.id === p?.sheetId);
      if (!sheet) throw new Error('No such sheet');
      if (!me().isGM && sheet.owner !== me().name) throw new Error('That isn’t your character');
      const image = okImage(p.image);
      if (!image) throw new Error("That card isn't on this server");
      return { sheet, image };
    };
    socket.on('card:show', guard((p, ack) => {
      const { sheet, image } = cardSheet(p);
      postMessage(room, { kind: 'card', from: me().name, color: me().color, isGM: me().isGM, image, caption: str(sheet.data?.name || 'A character', 60), width: 600, height: 840 });
      ok(ack);
    }));
    socket.on('sheet:card', guard((p, ack) => {
      const { sheet, image } = cardSheet(p);
      sheet.data = { ...(sheet.data || {}), card: { image, design: cleanCardDesign(p.design) } };
      sendSheets(room); save(room);
      ok(ack);
    }));
    /** GM: undo the last time the dice knocked tokens about. */
    socket.on('dice:putback', gmOnly((p, ack) => {
      const u = room.diceUndo;
      if (!u) throw new Error('Nothing to put back');
      const sc = sceneById(room, u.sceneId);
      if (sc) for (const b of u.tokens) {
        const t = sc.tokens.find((x) => x.id === b.id);
        if (!t) continue;
        t.x = b.x; t.y = b.y;
        if (b.fallen == null) delete t.fallen; else t.fallen = b.fallen;
      }
      room.diceUndo = null;
      if (sc) updateExplored(sc);
      sendScene(room); save(room); ok(ack, { count: u.tokens.length });
    }));

    // ----- map & fog (GM, on the scene they're looking at) -----
    socket.on('map:update', gmOnly((p, ack) => {
      const sc = myScene();
      sc.map = cleanMap(p, sc.map);
      updateExplored(sc);
      sendScene(room); if ('image' in p) sendSceneList(room); save(room); ok(ack);
    }));
    socket.on('fog:op', gmOnly((p, ack) => {
      const sc = myScene();
      if (!['reveal', 'hide'].includes(p.type)) throw new Error('Bad fog op');
      const r = { x: num(p.x), y: num(p.y), w: num(p.w, 0, 0), h: num(p.h, 0, 0) };
      if (Array.isArray(p.poly)) {
        // freehand or polygon reveal: a list of points
        const pts = p.poly.slice(0, 2000).map((v) => num(v)).filter(Number.isFinite);
        if (pts.length < 6) throw new Error('Bad shape');
        sc.fog.ops.push({ type: p.type, poly: pts });
      } else sc.fog.ops.push({ type: p.type, ...r });
      if (sc.fog.ops.length > 2000) sc.fog.ops.splice(0, 500);
      sendScene(room); save(room); ok(ack);
    }));
    socket.on('fog:set', gmOnly((p, ack) => {
      const sc = myScene();
      if ('enabled' in p) sc.fog.mode = p.enabled ? (sc.fog.mode === 'off' ? 'manual' : sc.fog.mode) : 'off';
      if ('mode' in p) { if (!['off', 'manual', 'sight'].includes(p.mode)) throw new Error('Bad fog mode'); sc.fog.mode = p.mode; }
      if ('shared' in p) sc.fog.shared = !!p.shared;
      if ('radius' in p) sc.fog.radius = num(p.radius, 0, 0, 200);
      if (p.reset === 'hide-all') sc.fog.ops = [];
      if (p.reset === 'reveal-all') sc.fog.ops = [{ type: 'reveal', x: -1e6, y: -1e6, w: 2e6, h: 2e6 }];
      if (p.resetExplored) sc.fog.explored = null;
      if (p.undo) sc.fog.ops.pop();
      updateExplored(sc);
      sendScene(room); sendSceneList(room); save(room); ok(ack);
    }));

    // ----- walls and doors (GM draws them; anyone can open an unlocked door) -----
    const pt = (v) => (Array.isArray(v) ? [num(v[0], 0, -1e5, 1e5), num(v[1], 0, -1e5, 1e5)] : null);
    socket.on('wall:add', gmOnly((p, ack) => {
      const sc = myScene();
      const list = (Array.isArray(p.walls) ? p.walls : [p]).slice(0, 500);
      const ids = [];
      for (const w of list) {
        const a = pt(w.a), b = pt(w.b);
        if (!a || !b || (a[0] === b[0] && a[1] === b[1])) continue;
        if (sc.walls.length >= 5000) throw new Error('Too many walls on this scene');
        const wall = { id: uid(), a, b, kind: w.kind === 'door' ? 'door' : 'wall', open: false, locked: false };
        sc.walls.push(wall); ids.push(wall.id);
      }
      updateExplored(sc);
      sendScene(room); save(room); ok(ack, { ids });
    }));
    socket.on('wall:remove', gmOnly((p, ack) => {
      const sc = myScene();
      const ids = new Set((Array.isArray(p.ids) ? p.ids : [p.id]).map((x) => str(x, 32)));
      sc.walls = sc.walls.filter((w) => !ids.has(w.id));
      updateExplored(sc);
      sendScene(room); save(room); ok(ack);
    }));
    socket.on('wall:clear', gmOnly((p, ack) => {
      const sc = myScene();
      sc.walls = [];
      sendScene(room); save(room); ok(ack);
    }));
    socket.on('wall:update', gmOnly((p, ack) => {
      const sc = myScene();
      const w = sc.walls.find((x) => x.id === p.id);
      if (!w) throw new Error('No such wall');
      if ('kind' in p) w.kind = p.kind === 'door' ? 'door' : 'wall';
      if ('locked' in p) w.locked = !!p.locked;
      if ('open' in p) w.open = !!p.open;
      if ('secret' in p) { w.secret = !!p.secret && w.kind === 'door'; w.found = false; if (w.secret) w.locked = false; }
      if (w.secret && w.open) w.found = true;
      updateExplored(sc);
      sendScene(room); save(room); ok(ack);
    }));
    socket.on('door:toggle', guard((p, ack) => {
      const sc = sceneOf(room, me());
      const w = sc.walls.find((x) => x.id === p.id && x.kind === 'door');
      if (!w || (!me().isGM && w.secret && !w.found)) throw new Error('No such door');
      const doorMsg = (event) => ({ who: me().name, gm: !!me().isGM, door: { id: w.id, name: w.name || '', event, scene: sc.name } });
      if (!me().isGM && w.locked) { logic.fire(room, 'door', doorMsg('locked')); throw new Error('The door is locked'); }
      w.open = !w.open;
      if (w.secret && w.open) w.found = true; // found it: from now on it's an ordinary door
      updateExplored(sc);
      sendScene(room); save(room); ok(ack, { open: w.open });
      logic.fire(room, 'door', doorMsg(w.open ? 'open' : 'close'));
    }));

    // ----- drawings (GM, and players when the scene allows it) -----
    const DRAW_KINDS = ['free', 'line', 'rect', 'ellipse', 'text', 'arrow', 'poly']; // poly: a plugin's cone or line stamp
    socket.on('draw:add', guard((p, ack) => {
      const sc = sceneOf(room, me());
      if (!me().isGM && !sc.playerDraw) throw new Error('The GM has turned off drawing for players');
      if (!DRAW_KINDS.includes(p.kind)) throw new Error('Bad drawing');
      if (sc.drawings.length >= 3000) throw new Error('Too many drawings on this scene — clear some first');
      const pts = (Array.isArray(p.pts) ? p.pts : []).slice(0, 4000).map((v) => num(v, 0, -1e5, 1e5));
      if (pts.length < 2 || pts.length % 2) throw new Error('Bad drawing');
      const d = {
        id: uid(), kind: p.kind, pts,
        color: okColor(p.color) || '#e8a33d',
        width: num(p.width, 4, 1, 60),
        fill: !!p.fill,
        text: p.kind === 'text' ? str(p.text, 300) : undefined,
        size: p.kind === 'text' ? num(p.size, 28, 8, 400) : undefined,
        gmOnly: !!(me().isGM && p.gmOnly),
        author: me().name,
      };
      if (d.kind === 'text' && !d.text.trim()) throw new Error('Type some text');
      sc.drawings.push(d);
      sendScene(room); save(room); ok(ack, { id: d.id });
    }));
    socket.on('draw:remove', guard((p, ack) => {
      const sc = sceneOf(room, me());
      const ids = new Set((Array.isArray(p.ids) ? p.ids : [p.id]).map((x) => str(x, 32)));
      const before = sc.drawings.length;
      sc.drawings = sc.drawings.filter((d) => !(ids.has(d.id) && (me().isGM || d.author === me().name)));
      if (sc.drawings.length === before) throw new Error("Nothing of yours to erase there");
      sendScene(room); save(room); ok(ack);
    }));
    socket.on('draw:clear', guard((p, ack) => {
      const sc = sceneOf(room, me());
      const mineOnly = !me().isGM || p.mine;
      sc.drawings = sc.drawings.filter((d) => (mineOnly ? d.author !== me().name : false));
      sendScene(room); save(room); ok(ack);
    }));

    // ----- tokens -----
    socket.on('token:add', gmOnly((p, ack) => {
      // straight into another scene (the token designer's "Put in a scene"): the middle of its map unless told where
      const other = typeof p.sceneId === 'string' ? room.scenes.find((x) => x.id === p.sceneId) : null;
      const sc = other || myScene();
      if (other && !('x' in p)) p = { ...p, x: (sc.map.width || 1000) / 2, y: (sc.map.height || 1000) / 2 };
      const { sceneId, ...rest } = p;
      const t = cleanToken({ size: 1, color: '#c0392b', label: '', owners: [], hidden: false, image: null, sheetId: null, ...rest }, { id: uid() });
      sc.tokens.push(t);
      updateExplored(sc);
      sendScene(room); if (other) sendSceneList(room); save(room); ok(ack, { id: t.id });
    }));
    // drag a character sheet onto the map: a token linked to it (players can place their own sheet)
    socket.on('token:from-sheet', guard((p, ack) => {
      const sheet = room.sheets.find((x) => x.id === p.sheetId);
      if (!sheet) throw new Error('No such sheet');
      if (!me().isGM && sheet.owner !== me().name) throw new Error("You can only place your own character");
      const sc = sceneOf(room, me());
      if (!me().isGM && sc.tokens.some((t) => t.sheetId === sheet.id)) throw new Error("Your character's already on this map");
      const d = sheet.data || {};
      const playerSheet = !(me().isGM && sheet.owner === me().name); // the GM's own sheets are NPCs
      const t = cleanToken({
        x: p.x, y: p.y, size: num(p.size, 1, 0.25, 20), label: str(d.name || 'Unnamed', 40),
        color: playerSheet ? colorFor(sheet.owner) : '#8e44ad', image: okImage(d.tokenImage) || okImage(d.portrait) || null, framed: !!okImage(d.tokenImage),
        owners: playerSheet ? [sheet.owner] : [], hidden: false, sheetId: sheet.id, ...(me().isGM && p.layer === 'gm' && { layer: 'gm' }),
        bar: p.bar && typeof p.bar === 'object' ? p.bar : null,
      }, { id: uid() });
      sc.tokens.push(t);
      updateExplored(sc);
      sendScene(room); sendSceneList(room); save(room); ok(ack, { id: t.id });
    }));
    socket.on('token:move', guard((p, ack) => {
      const { sc, t } = findToken(room, p.id);
      if (!t) throw new Error('No such token');
      if (!canMoveToken(t, me())) throw new Error("That's not your token");
      if (!me().isGM && sc.id !== room.activeScene) throw new Error('That token is on another scene');
      const x = num(p.x, t.x), y = num(p.y, t.y);
      // with line of sight on, players can't walk through walls or closed doors
      if (!me().isGM && sc.fog.mode === 'sight') {
        const g = sc.map.gridSize, half = (t.size * g) / 2;
        if (V.crossesWall([t.x + half, t.y + half], [x + half, y + half], sc)) {
          sendScene(room); // put it back where it was on their screen
          throw new Error("There's a wall in the way");
        }
      }
      t.x = x; t.y = y;
      delete t.fallen; // picked up again
      if (p.final && updateExplored(sc)) { /* explored map changed */ }
      sendScene(room); if (p.final) save(room); ok(ack);
    }));
    socket.on('token:update', guard((p, ack) => {
      const { sc, t } = findToken(room, p.id);
      if (!t) throw new Error('No such token');
      // players may only update the bar on their own tokens
      if (!me().isGM) {
        if (!canMoveToken(t, me())) throw new Error("That's not your token");
        if (p.patch && p.patch.bar !== undefined) Object.assign(t, cleanToken({ bar: p.patch.bar }, t));
      } else {
        Object.assign(t, cleanToken(p.patch || {}, t));
        if (!t.layer) delete t.layer; // back on the token layer
      }
      updateExplored(sc);
      sendScene(room); save(room); ok(ack);
    }));
    // roofs (the Roof layer): lift or put back every roof on the scene you're looking at
    socket.on('roofs:set', gmOnly((p, ack) => {
      const sc = sceneOf(room, me());
      let n = 0;
      for (const t of sc.tokens) if (V.layerOf(t) === 'roof') { if (p.lifted) t.lifted = true; else delete t.lifted; n++; }
      sendScene(room); save(room); ok(ack, { count: n });
    }));
    socket.on('token:remove', gmOnly((p, ack) => {
      for (const sc of room.scenes) sc.tokens = sc.tokens.filter((t) => t.id !== p.id);
      sendScene(room); sendSceneList(room); save(room); ok(ack);
    }));
    socket.on('token:order', gmOnly((p, ack) => {
      const { sc } = findToken(room, p.id);
      if (!sc) throw new Error('No such token');
      const i = sc.tokens.findIndex((t) => t.id === p.id);
      const [t] = sc.tokens.splice(i, 1);
      if (p.to === 'front') sc.tokens.push(t); else sc.tokens.unshift(t);
      sendScene(room); save(room); ok(ack);
    }));

    // ----- map effects (shared/fx.js): placed ones are the GM's and saved with the scene; bursts are anyone's, not saved -----
    socket.on('fx:add', gmOnly((p, ack) => {
      const sc = sceneOf(room, me());
      if (sc.fx.length >= FX_LIMITS.perScene) throw new Error(`That's ${FX_LIMITS.perScene} effects on this scene: remove some first`);
      const f = { id: uid(), ...cleanFx(p) };
      sc.fx.push(f);
      sendScene(room); save(room); ok(ack, { id: f.id });
    }));
    socket.on('fx:remove', gmOnly((p, ack) => {
      const sc = sceneOf(room, me());
      sc.fx = sc.fx.filter((f) => f.id !== p.id);
      sendScene(room); save(room); ok(ack);
    }));
    socket.on('fx:clear', gmOnly((p, ack) => {
      sceneOf(room, me()).fx = [];
      sendScene(room); save(room); ok(ack);
    }));
    let lastBurst = 0;
    socket.on('fx:burst', guard((p, ack) => {
      const now = Date.now();
      if (!me().isGM && now - lastBurst < 600) return; // a player can't spam them
      if (!me().isGM && sceneOf(room, me()).playerDraw === false) throw new Error('The GM has turned off drawing for players on this scene');
      lastBurst = now;
      const b = { ...cleanFx(p, { burst: true }), from: me().name };
      const where = sceneOf(room, me()).id;
      for (const s of room.sockets) if (sceneOf(room, s.data).id === where) s.emit('fx:burst', b);
      if (typeof ack === 'function') ok(ack);
    }));

    // ----- areas for the logic editor (GM only): Token enters area, Spawn NPC, Move token -----
    socket.on('zone:add', gmOnly((p, ack) => {
      const sc = myScene();
      sc.zones ||= [];
      if (sc.zones.length >= MAX_ZONES) throw new Error(`A scene can have ${MAX_ZONES} areas`);
      const z = cleanZone({ ...p, id: undefined, name: p.name || `Area ${sc.zones.length + 1}` });
      sc.zones.push(z);
      sendScene(room); save(room); ok(ack, { id: z.id });
    }));
    socket.on('zone:update', gmOnly((p, ack) => {
      const { sc, z } = findZone(room, p.id);
      if (!z) throw new Error('That area has gone');
      Object.assign(z, cleanZone(p, z));
      sendScene(room); save(room); ok(ack);
      if (sc) for (const s of room.sockets) if (s.data?.isGM) s.emit('logic:refs', logicRefs(room));
    }));
    socket.on('zone:delete', gmOnly((p, ack) => {
      const { sc } = findZone(room, p.id);
      if (!sc) throw new Error('That area has gone');
      sc.zones = sc.zones.filter((x) => x.id !== p.id);
      room.zoneSeen?.delete(p.id);
      sendScene(room); save(room); ok(ack);
    }));

    // ----- roll requests: the GM asks someone to roll; the card in chat has a Roll button -----
    socket.on('request:send', gmOnly(async (p, ack) => {
      const expr = str(p.expr, 60).trim() || '1d100';
      try { await rollExpression(expr, async () => 1); } catch { throw new Error(`Lantern can't roll “${expr}”: try something like 1d100 or 2d6+1`); }
      const to = Array.isArray(p.to) ? p.to : [];
      const r = postRequest(room, { to, expr, label: p.label, note: p.note, check: p.check, by: me().name, color: me().color });
      ok(ack, { id: r.id });
    }));
    socket.on('request:roll', guard(async (p, ack) => {
      const m = room.chat.find((x) => x.kind === 'request' && x.request?.id === p.id);
      if (!m) throw new Error('That roll request has gone');
      const r = m.request;
      if (r.closed) throw new Error('That roll request is closed');
      if (r.who.length ? !r.who.some((n) => n.toLowerCase() === me().name.toLowerCase()) : me().isGM) throw new Error('That roll isn’t for you');
      if (r.answers[me().name]) throw new Error('You’ve rolled for that already');
      const check = requestCheck(room, r, me().name);
      const result = await rollExpression(r.expr, secureRoll);
      const meta = { request: r.id, ...(check && { check: { type: check.type, target: check.target } }), ...(check?.sheetName && { sheetName: check.sheetName }), ...(r.note && { note: r.note }) };
      postRoll(room, { kind: 'roll', from: me().name, color: me().color, isGM: me().isGM, label: r.label, meta, result, source: 'digital', visibility: 'all' }, me());
      ok(ack, { total: result.total });
    }));
    socket.on('request:close', gmOnly((p, ack) => {
      const m = room.chat.find((x) => x.kind === 'request' && x.request?.id === p.id);
      if (!m) throw new Error('That roll request has gone');
      m.request.closed = true;
      patchChat(room, m); save(room); ok(ack);
    }));

    socket.on('ping', guard((p) => {
      const where = sceneOf(room, me()).id;
      const ping = { x: num(p.x), y: num(p.y), color: me().color, name: me().name };
      for (const s of room.sockets) if (sceneOf(room, s.data).id === where) s.emit('ping', ping);
    }));

    // ----- sheets -----
    socket.on('sheet:create', guard((p, ack) => {
      const owner = me().isGM && typeof p.owner === 'string' ? cleanName(p.owner) : me().name;
      const sheet = {
        id: uid(), owner, shared: !!p.shared,
        system: str(p.system, 20) || 'generic',
        data: cleanSheetData(p.data || {}),
        updated: Date.now(),
      };
      room.sheets.push(sheet);
      sendSheets(room); save(room); ok(ack, { id: sheet.id });
    }));
    socket.on('sheet:update', guard((p, ack) => {
      const s = room.sheets.find((x) => x.id === p.id);
      if (!s) throw new Error('No such sheet');
      if (!canEditSheet(s, me())) throw new Error("You can't edit that sheet");
      const health = healthOf(s.system, s.data);
      if ('data' in p) s.data = cleanSheetData(p.data);
      if ('shared' in p) s.shared = !!p.shared;
      if (me().isGM && typeof p.owner === 'string') s.owner = cleanName(p.owner);
      s.updated = Date.now();
      // keep linked token bars in step with HP-style fields the sheet reports
      if (p.bar && typeof p.bar === 'object') {
        for (const t of allTokens(room)) if (t.sheetId === s.id) t.bar = { cur: num(p.bar.cur), max: num(p.bar.max) };
        sendScene(room);
      }
      sendSheets(room); save(room); ok(ack, { updated: s.updated });
      if ('data' in p) sheetHealthChanged(room, s, health);
    }));
    // Call of Cthulhu development phase: roll for every ticked skill, raise the ones that improve, clear the ticks
    socket.on('sheet:develop', guard(async (p, ack) => {
      const s = room.sheets.find((x) => x.id === p.id);
      if (!s) throw new Error('No such sheet');
      if (!canEditSheet(s, me())) throw new Error("You can't change that sheet");
      if (s.system !== 'coc7') throw new Error('Only Call of Cthulhu sheets have a development phase');
      const ticked = (s.data.skills || []).filter((sk) => sk.tick && canTick(sk.name));
      if (!ticked.length) throw new Error('No skills are ticked. A successful skill roll from the sheet ticks it.');
      const lines = [];
      let sanity = 0;
      for (const sk of ticked) {
        const r = develop(sk.value, await secureRoll(100), await secureRoll(10), (await secureRoll(6)) + (await secureRoll(6)));
        sk.value = r.after;
        sanity += r.sanity;
        lines.push(r.up ? `${sk.name}: ${r.before} → ${r.after} (rolled ${r.rolled}, +${r.gain})` : `${sk.name}: stays ${r.before} (rolled ${r.rolled})`);
        if (r.sanity) lines.push(`  …and reaching ${r.after} restores ${r.sanity} Sanity`);
      }
      for (const sk of s.data.skills || []) delete sk.tick;
      if (sanity) s.data.san = (+s.data.san || 0) + sanity;
      s.updated = Date.now();
      postMessage(room, {
        kind: 'text', from: me().name, color: me().color, isGM: me().isGM, visibility: 'all', to: [],
        text: `📈 Development phase for ${s.data.name || 'an investigator'}\n${lines.join('\n')}`,
      });
      sendSheets(room); save(room);
      ok(ack, { improved: lines.filter((l) => l.includes('→')).length, checked: ticked.length });
    }));
    socket.on('sheet:delete', guard((p, ack) => {
      const s = room.sheets.find((x) => x.id === p.id);
      if (!s) throw new Error('No such sheet');
      if (!canEditSheet(s, me())) throw new Error("You can't delete that sheet");
      room.sheets = room.sheets.filter((x) => x !== s);
      for (const t of allTokens(room)) if (t.sheetId === s.id) t.sheetId = null;
      sendSheets(room); sendScene(room); save(room); ok(ack);
    }));

    // ----- chat & rolls -----
    const visibilityFrom = (v) => (v === 'gm' ? 'gm' : 'all');

    socket.on('chat:send', guard((p, ack) => {
      const text = str(p.text, 2000).trim();
      if (!text) throw new Error('Empty message');
      let to = [];
      let visibility = 'all';
      if (Array.isArray(p.to) && p.to.length) { to = p.to.map(cleanName).filter(Boolean).slice(0, 10); visibility = 'whisper'; }
      else if (p.gm && me().isGM) visibility = 'gm'; // a GM's note to themselves (Traveller encounters posted from their window)
      postMessage(room, { kind: 'text', from: me().name, color: me().color, isGM: me().isGM, text, to, visibility });
      ok(ack);
    }));

    socket.on('roll:digital', guard(async (p, ack) => {
      const result = await rollExpression(str(p.expr, 120), secureRoll);
      const posted = postRoll(room, {
        kind: 'roll', from: me().name, color: me().color, isGM: me().isGM,
        label: str(p.label, 80), meta: cleanMeta(p.meta), result, source: 'digital',
        visibility: visibilityFrom(p.visibility),
      }, me());
      tickSkill(room, posted, me());
      ok(ack, { total: result.total });
    }));

    socket.on('roll:physical', guard((p, ack) => {
      const result = sanitizeResult(p.result);
      if (p.meta?.pushOf) {
        const orig = room.chat.find((x) => x.id === p.meta.pushOf);
        if (!orig || orig.from !== me().name || !orig.meta?.pushable || room.chat.some((x) => x.meta?.pushOf === orig.id)) throw new Error("Can't push that roll");
      }
      const sources = (Array.isArray(p.sources) ? p.sources : []).filter((s) => ['godice', 'manual', 'digital'].includes(s));
      const posted = postMessage(room, {
        kind: 'roll', from: me().name, color: me().color, isGM: me().isGM,
        label: str(p.label, 80), meta: cleanMeta(p.meta), result,
        source: sources.length === 1 ? sources[0] : 'mixed', sources,
        visibility: visibilityFrom(p.visibility),
      });
      tickSkill(room, posted, me());
      ok(ack);
    }));

    // ----- push a roll (Call of Cthulhu: roll again; Year Zero: re-roll every die that isn't a success) -----
    socket.on('roll:push', guard(async (p, ack) => {
      const m = room.chat.find((x) => x.id === p.id);
      if (!m || m.kind !== 'roll') throw new Error('No such roll');
      if (m.from !== me().name) throw new Error('You can only push your own rolls');
      if (!m.meta?.pushable) throw new Error("That roll can't be pushed");
      if (m.meta.pushed || room.chat.some((x) => x.meta?.pushOf === m.id)) throw new Error('Already pushed');
      const result = m.meta.pushable === 'yze' ? await pushPool(m.result, secureRoll) : await rollExpression(m.result.expr, secureRoll);
      const posted = postRoll(room, {
        kind: 'roll', from: me().name, color: me().color, isGM: me().isGM,
        label: `${m.label || 'Roll'} — pushed`, meta: { ...m.meta, pushed: true, pushOf: m.id }, result, source: 'digital',
        visibility: m.visibility === 'gm' ? 'gm' : 'all',
      }, me());
      tickSkill(room, posted, me());
      ok(ack, { total: result.total });
    }));

    // ----- game plugins -----
    socket.on('plugins:list', gmOnly((p, ack) => {
      // only the plugins added to this game: one added in another game isn't listed here
      ok(ack, { plugins: plugins.list().filter((x) => pluginsKnown(room).includes(x.key)).map((x) => ({
        key: x.key, installed: x.installed, by: x.by, on: pluginsOf(room).includes(x.key),
        name: x.manifest.name, id: x.manifest.id, version: x.manifest.version, author: x.manifest.author, about: x.manifest.about, licence: x.manifest.licence,
        has: { system: !!x.manifest.system, rolls: Object.keys(x.manifest.rolls).length + x.manifest.quickRolls.length, rules: x.manifest.rules.length, stamps: x.manifest.stamps.length, panels: x.manifest.panels.length },
      })) });
    }));
    socket.on('plugins:enable', gmOnly((p, ack) => {
      const key = str(p.key, 12);
      if (!plugins.get(key) || !pluginsKnown(room).includes(key)) throw new Error('No such plugin');
      const on = p.on !== false;
      if (!on && room.settings.ruleset === pluginRuleset(key)) throw new Error('This campaign plays this plugin’s game: pick another ruleset first (Scene tab)');
      const list = pluginsOf(room).filter((k) => k !== key);
      room.settings.plugins = on ? [...list, key].slice(-20) : list;
      const off = pluginsOffIn(room).filter((k) => k !== key);
      room.settings.pluginsOff = on ? off : [...off, key].slice(-40);
      sendPlugins(room); sendSettings(room); sendProps(room); save(room); ok(ack);
    }));
    socket.on('plugins:remove', gmOnly((p, ack) => {
      const key = str(p.key, 12);
      if (!pluginsKnown(room).includes(key)) throw new Error('No such plugin');
      if (room.settings.ruleset === pluginRuleset(key)) throw new Error('This campaign plays this plugin’s game: pick another ruleset first (Scene tab)');
      room.settings.plugins = pluginsOf(room).filter((k) => k !== key);
      room.settings.pluginsOff = pluginsOffIn(room).filter((k) => k !== key);
      // other games that have it keep it; the last one to remove it takes it off the server
      if (!campaignsUsing(key).filter((id) => id !== room.id).length) {
        plugins.remove(key);
        delete RULESETS[pluginRuleset(key)];
        props.unlink(`plugin-${key}`);
      }
      sendPlugins(room); sendSettings(room); sendProps(room); save(room); ok(ack);
    }));

    // ----- campaign settings -----
    socket.on('settings:update', gmOnly((p, ack) => {
      // a setting that is really its own ruleset (Tales from the Loop under Year Zero) picks that ruleset
      if (typeof p.setting === 'string' && SETTINGS[p.setting]?.ruleset) { p = { ...p, ruleset: SETTINGS[p.setting].ruleset, setting: null }; }
      const prevSetting = room.settings.setting;
      if ('ruleset' in p) {
        if (!RULESETS[p.ruleset]) throw new Error('Unknown ruleset');
        if (isPluginRuleset(p.ruleset) && !pluginsOf(room).includes(keyOfRuleset(p.ruleset))) throw new Error('Turn that plugin on for this campaign first (Library ▸ Plugins)');
        const first = !room.settings.ruleset;
        // a new version of the same plugin: the campaign's sheets move over with it
        const was = room.settings.ruleset;
        if (isPluginRuleset(was) && isPluginRuleset(p.ruleset) && plugins.get(keyOfRuleset(was))?.manifest.id === plugins.get(keyOfRuleset(p.ruleset))?.manifest.id) {
          for (const sh of room.sheets) if (sh.system === was) sh.system = p.ruleset;
          sendSheets(room);
        }
        room.settings.ruleset = p.ruleset;
        // a brand-new campaign gets the ruleset's usual grid scale
        if (first) for (const sc of room.scenes) if (!sc.map.image) Object.assign(sc.map, RULESETS[p.ruleset].grid);
        sendScene(room);
        // initiative from another game's method no longer means anything
        if (!first) for (const e of room.combat.entries) { e.init = null; e.initLabel = null; }
        room.combat.deck = null;
        sortEntries(room.combat, p.ruleset);
        sendCombat(room);
        sendProps(room); // some props belong to one game
        if (room.settings.setting && !okSetting(p.ruleset, room.settings.setting)) {
          if (room.settings.theme === SETTINGS[room.settings.setting]?.theme && !('setting' in p)) delete room.settings.theme;
          delete room.settings.setting;
        }
      }
      // a setting on top of the game system (Deadlands on Savage Worlds…): extra sheet fields, theme, tables
      if ('setting' in p) {
        if (!p.setting) delete room.settings.setting;
        else if (!okSetting(room.settings.ruleset, p.setting)) throw new Error('That setting isn’t for this campaign’s game');
        else {
          const old = prevSetting;
          room.settings.setting = p.setting;
          // the setting's theme, unless the GM picked their own (one that isn't the last setting's)
          const own = room.settings.theme && room.settings.theme !== SETTINGS[old]?.theme;
          if (old !== p.setting && !('theme' in p) && !own && SETTINGS[p.setting].theme) room.settings.theme = SETTINGS[p.setting].theme;
        }
      }
      // round one table, only the GM's device plays the sound (players away from it can still opt in)
      if ('soundOn' in p) room.settings.soundOn = p.soundOn === 'gm' ? 'gm' : 'all';
      // the game's theme: artwork round the map, on the campaign page (and the matching dice in the Dice tab)
      if ('theme' in p) { const t = okTheme(p.theme); if (t === 'none') delete room.settings.theme; else room.settings.theme = t; }
      sendSettings(room); sendMarket(room); if (!room.calendar) sendCalendar(room); save(room); ok(ack);
    }));

    // ----- the in-game calendar (GM): the world's date and time, and events on it -----
    socket.on('calendar:set', gmOnly((p, ack) => {
      const cal = keepCalendar(room);
      const from = cal.day;
      if ('kind' in p && CAL.KINDS[p.kind] && p.kind !== cal.kind) {
        const was = cal.kind;
        cal.kind = p.kind;
        if (p.kind === 'custom') cal.def = CAL.cleanDef(p.def || CAL.FANTASY); else delete cal.def;
        // a date in one calendar means nothing in another: start at that kind's usual date unless one is given
        // (fantasy and custom both count from year 0, so the day carries over between them)
        if (!('day' in p) && !('date' in p) && (p.kind === 'gregorian' || was === 'gregorian')) {
          const d = CAL.defaultCalendar(p.kind === 'gregorian' ? (room.settings.ruleset === 'coc7' ? 'coc7' : '') : 'dnd5e');
          cal.day = p.kind === 'custom' ? CAL.dayFrom(cal, { year: 1, month: 0, date: 1 }) : d.day;
        }
      }
      if (p.def && cal.kind === 'custom') cal.def = CAL.cleanDef(p.def);
      if (p.date && typeof p.date === 'object') cal.day = CAL.dayFrom(cal, p.date);
      else if ('day' in p) cal.day = Math.round(num(p.day, cal.day, -4e6, 4e6));
      if ('minute' in p) cal.minute = Math.round(num(p.minute, cal.minute, 0, CAL.DAY_MINUTES - 1));
      if ('show' in p) cal.show = !!p.show;
      if ('showTime' in p) cal.showTime = !!p.showTime;
      if (p.announce && (cal.day !== from || 'minute' in p)) announceDate(room, cal, cal.day - 1, ''); // a jump: just the new day's events
      sendCalendar(room); save(room); ok(ack, { day: cal.day, minute: cal.minute });
    }));
    socket.on('calendar:advance', gmOnly((p, ack) => {
      const cal = keepCalendar(room);
      const minutes = Math.round(num(p.days, 0, -36500, 36500)) * CAL.DAY_MINUTES + Math.round(num(p.minutes, 0, -525600, 525600));
      if (!minutes) throw new Error('Pick how much time passes');
      const from = cal.day;
      Object.assign(cal, CAL.advance(cal, { minutes }));
      const span = CAL.spanText(minutes);
      if (!p.quiet) announceDate(room, cal, from, minutes > 0 ? `${span[0].toUpperCase()}${span.slice(1)} ${/^(1|a) [a-z]+$/.test(span) ? 'passes' : 'pass'}. ` : `The calendar goes back ${span}. `);
      sendCalendar(room); save(room); ok(ack, { day: cal.day, minute: cal.minute });
    }));
    socket.on('calendar:event:save', gmOnly((p, ack) => {
      const cal = keepCalendar(room);
      const i = p.id ? cal.events.findIndex((e) => e.id === p.id) : -1;
      if (p.id && i < 0) throw new Error('That event has gone');
      if (i < 0 && cal.events.length >= CAL.MAX_EVENTS) throw new Error(`That’s ${CAL.MAX_EVENTS} events: remove some first`);
      const ev = CAL.cleanEvent({ ...p, id: undefined }, i >= 0 ? cal.events[i] : {}, uid);
      if (i >= 0) cal.events[i] = ev; else cal.events.push(ev);
      cal.events.sort((a, b) => a.day - b.day);
      sendCalendar(room); save(room); ok(ack, { id: ev.id });
    }));
    socket.on('calendar:event:delete', gmOnly((p, ack) => {
      const cal = keepCalendar(room);
      cal.events = cal.events.filter((e) => e.id !== p.id);
      sendCalendar(room); save(room); ok(ack);
    }));

    // ----- Traveller's market -----
    const travellerOnly = () => { if (room.settings.ruleset !== 'traveller') throw new Error('The market is for Traveller games'); };
    socket.on('market:set', gmOnly((p, ack) => {
      travellerOnly();
      const before = marketOf(room);
      const m = cleanMarket(p, before);
      room.market = m;
      if (m.open && !before.open) {
        postMessage(room, { kind: 'text', from: 'Lantern', isGM: true, visibility: 'all', to: [], text: `🛒 The market${m.world ? ` at ${m.world}` : ''} is open: Sheets ▸ Market.` });
      }
      sendMarket(room); save(room); ok(ack);
    }));
    // a catalogue the GM made from their own books: kept on this server only, for every Traveller game here
    // who may add or remove a server-wide catalogue: the add-on says (Lantern Plus: admins), else any GM
    const catalogueManager = () => (addon?.canManageCatalogues ? !!addon.canManageCatalogues(me().name) : addon?.canManageArt ? !!addon.canManageArt(me().name) : true);
    socket.on('market:catalogue:add', gmOnly((p, ack) => {
      travellerOnly();
      if (!catalogueManager()) throw new Error('Only the server’s admins can add catalogues');
      const name = str(p.name, 80).trim() || 'My catalogue';
      const id = catalogueId(name);
      if (!id) throw new Error('Give the catalogue a name with some letters in it');
      const items = cleanCatalogue(Array.isArray(p.items) ? p.items.slice(0, MARKET_MAX_ITEMS) : []);
      if (!items.length) throw new Error('No items in that catalogue');
      fs.mkdirSync(CATALOGUE_DIR, { recursive: true });
      fs.writeFileSync(path.join(CATALOGUE_DIR, `${id}.json`), JSON.stringify({ name, items }));
      catalogueCache.delete(id);
      room.market = cleanMarket({ catalogue: id }, marketOf(room));
      for (const r of rooms.values()) if (r.market?.catalogue === id || r === room) sendMarket(r);
      save(room); ok(ack, { id, count: items.length });
    }));
    socket.on('market:catalogue:remove', gmOnly((p, ack) => {
      travellerOnly();
      if (!catalogueManager()) throw new Error('Only the server’s admins can remove catalogues');
      const id = catalogueId(p.id);
      if (!catalogueGet(id)) throw new Error('That catalogue has gone');
      fs.rmSync(path.join(CATALOGUE_DIR, `${id}.json`), { force: true });
      catalogueCache.delete(id);
      for (const r of rooms.values()) if (r.market?.catalogue === id) { r.market.catalogue = ''; sendMarket(r); save(r); }
      sendMarket(room); ok(ack);
    }));
    socket.on('market:buy', guard((p, ack) => {
      travellerOnly();
      const m = marketFull(room, true);
      if (!m.open && !me().isGM) throw new Error('The market is closed');
      const s = room.sheets.find((x) => x.id === p.sheetId);
      if (!s) throw new Error('Pick a character to buy for');
      if (s.owner !== me().name && !me().isGM) throw new Error('You can only buy for your own characters');
      if (s.system !== 'traveller') throw new Error('That isn’t a Traveller sheet');
      const basket = priceBasket(m, p.items);
      if (basket.refused.length) throw new Error(`Not on sale here: ${basket.refused.join(', ')}`);
      if (!basket.lines.length) throw new Error('The basket is empty');
      const have = moneyOf(s.data, 'traveller');
      if (!me().isGM) {
        if (have === null) throw new Error('Your Credits box needs a number (like Cr2,500) before you can buy');
        if (have < basket.total) throw new Error(`Not enough credits: that’s ${formatCredits(basket.total)} and you have ${formatCredits(have)}`);
      }
      const bought = applyPurchase(s.data, purchaseItems(basket.lines), 'traveller');
      try { s.data = cleanSheetData(bought.data); } catch (e) { throw new Error(e.message); }
      s.updated = Date.now();
      sendSheets(room); save(room);
      const black = basket.lines.some((l) => l.black);
      const what = basket.lines.map((l) => `${l.qty > 1 ? `${l.qty}× ` : ''}${l.item.name}`).join(', ');
      postMessage(room, {
        kind: 'text', from: me().name, color: colorFor(me().name), isGM: me().isGM, to: [], visibility: 'gm',
        text: `🛒 ${s.data?.name || s.owner} bought ${what} for ${formatCredits(basket.total)}${black ? ' (black market)' : ''}${m.world ? ` at ${m.world}` : ''}.`,
      });
      ok(ack, { spent: basket.total, left: moneyOf(s.data, 'traveller'), name: s.data?.name || s.owner });
    }));

    socket.on('clocks:add', gmOnly((p, ack) => {
      room.clocks = Array.isArray(room.clocks) ? room.clocks : [];
      if (room.clocks.length >= 24) throw new Error('That’s 24 clocks: remove some first');
      const c = cleanClock(p || {});
      room.clocks.push(c);
      sendClocks(room); save(room); ok(ack, { id: c.id });
    }));
    socket.on('clocks:update', gmOnly((p, ack) => {
      const i = (room.clocks || []).findIndex((c) => c.id === p.id);
      if (i < 0) throw new Error('That clock has gone');
      const before = room.clocks[i];
      room.clocks[i] = cleanClock(p, before);
      const after = room.clocks[i];
      if (!after.secret && after.filled === after.size && before.filled < before.size) {
        postMessage(room, { kind: 'text', from: 'Lantern', isGM: true, visibility: 'all', to: [], text: `⏱ ${after.name} is full.` });
      }
      sendClocks(room); save(room); ok(ack);
    }));
    socket.on('clocks:delete', gmOnly((p, ack) => {
      room.clocks = (room.clocks || []).filter((c) => c.id !== p.id);
      sendClocks(room); save(room); ok(ack);
    }));

    // ----- investigation boards: pinned clues, string and theories. Lantern never says whether a theory is right. -----
    const boardOf = (id) => {
      const b = (room.boards || []).find((x) => x.id === id);
      if (!b || (b.kind === 'gm' && !me().isGM)) throw new Error('That board has gone');
      return b;
    };
    const itemOf = (b, id) => {
      const it = b.items.find((x) => x.id === id);
      if (!it || (it.hidden && !me().isGM)) throw new Error('That has come off the board');
      return it;
    };
    const mineOrGM = (x) => me().isGM || x.by === me().name;
    socket.on('board:add', guard((p, ack) => {
      room.boards ||= [];
      if (room.boards.length >= BOARD_LIMITS.boards) throw new Error(`A campaign can have ${BOARD_LIMITS.boards} boards. Delete one first`);
      if (p.kind === 'gm' && !me().isGM) throw new Error('Only the GM has a private board');
      const b = cleanBoard(p, {}, { id: uid(), by: me().name });
      room.boards.push(b);
      sendBoards(room); save(room); ok(ack, { id: b.id });
    }));
    socket.on('board:update', guard((p, ack) => {
      const b = boardOf(p.id);
      if (!mineOrGM(b)) throw new Error('Only the GM or whoever made it can rename this board');
      if ('kind' in p && !me().isGM) throw new Error('Only the GM can make a board private');
      const was = b.kind;
      Object.assign(b, cleanBoard(p, b));
      if (was !== b.kind) sendBoards(room); else sendBoard(room, b);
      save(room); ok(ack);
    }));
    socket.on('board:delete', guard((p, ack) => {
      const b = boardOf(p.id);
      if (!mineOrGM(b)) throw new Error('Only the GM or whoever made it can take this board down');
      room.boards = room.boards.filter((x) => x !== b);
      sendBoards(room); save(room); ok(ack);
    }));
    socket.on('board:item:add', guard((p, ack) => {
      const b = boardOf(p.board);
      if (b.items.length >= BOARD_LIMITS.items) throw new Error(`That board is full (${BOARD_LIMITS.items} things). Use another board`);
      const it = cleanItem(p.item || {}, {}, { id: uid(), by: me().name, isGM: me().isGM && b.kind === 'shared' });
      b.items.push(it);
      sendBoard(room, b); save(room); ok(ack, { id: it.id });
    }));
    socket.on('board:item:update', guard((p, ack) => {
      const b = boardOf(p.board);
      const it = itemOf(b, p.id);
      const was = it.hidden;
      Object.assign(it, cleanItem(p.item || {}, it, { isGM: me().isGM && b.kind === 'shared', canEdit: mineOrGM(it) }));
      if (was && !it.hidden && b.kind === 'shared') {
        postMessage(room, { kind: 'text', from: 'Lantern', isGM: true, visibility: 'all', to: [], text: `📌 New evidence on the board “${b.name}”: ${it.title || 'something to look at'}.` });
      }
      sendBoard(room, b); save(room); ok(ack);
    }));
    socket.on('board:item:delete', guard((p, ack) => {
      const b = boardOf(p.board);
      const it = itemOf(b, p.id);
      if (!mineOrGM(it)) throw new Error('Only the GM or whoever pinned it can take that down');
      dropItem(b, it.id);
      sendBoard(room, b); save(room); ok(ack);
    }));
    // the GM copies something to another board (from the private solution board to the players', hidden or not)
    socket.on('board:item:copy', gmOnly((p, ack) => {
      const from = boardOf(p.board), to = boardOf(p.to);
      const it = itemOf(from, p.id);
      if (to.items.length >= BOARD_LIMITS.items) throw new Error('That board is full');
      const copy = copyItem(it, { id: uid(), by: me().name, hidden: to.kind === 'shared' && p.hidden !== false });
      to.items.push(copy);
      sendBoard(room, to); save(room); ok(ack, { id: copy.id });
    }));
    socket.on('board:link:add', guard((p, ack) => {
      const b = boardOf(p.board);
      if (b.links.length >= BOARD_LIMITS.links) throw new Error('That board has as much string as it can take');
      itemOf(b, p.link?.a); itemOf(b, p.link?.b);
      const l = cleanLink(p.link || {}, {}, b, { id: uid(), by: me().name });
      b.links.push(l);
      sendBoard(room, b); save(room); ok(ack, { id: l.id });
    }));
    socket.on('board:link:update', guard((p, ack) => {
      const b = boardOf(p.board);
      const l = b.links.find((x) => x.id === p.id);
      if (!l) throw new Error('That string has gone');
      itemOf(b, l.a); itemOf(b, l.b);
      Object.assign(l, cleanLink(p.link || {}, l, b));
      sendBoard(room, b); save(room); ok(ack);
    }));
    socket.on('board:link:delete', guard((p, ack) => {
      const b = boardOf(p.board);
      const l = b.links.find((x) => x.id === p.id);
      if (!l) throw new Error('That string has gone');
      itemOf(b, l.a); itemOf(b, l.b);
      if (!mineOrGM(l)) throw new Error('Only the GM or whoever tied it can cut that string');
      b.links = b.links.filter((x) => x !== l);
      sendBoard(room, b); save(room); ok(ack);
    }));

    // ----- 2d20's Momentum (the players', up to 6) and Threat (the GM's), shown to everyone -----
    socket.on('pools:set', guard((p, ack) => {
      const pools = { momentum: 0, threat: 0, ...(room.settings.pools || {}) };
      if ('momentum' in p) pools.momentum = num(p.momentum, pools.momentum, 0, 6);
      if ('threat' in p) {
        if (!me().isGM) throw new Error('Only the GM changes Threat');
        pools.threat = num(p.threat, pools.threat, 0, 99);
      }
      pools.momentum = Math.round(pools.momentum); pools.threat = Math.round(pools.threat);
      room.settings.pools = pools;
      sendSettings(room); save(room); ok(ack, pools);
    }));

    // ----- combat tracker -----
    const ruleset = () => room.settings.ruleset || 'generic';
    const dieRoll = (sides) => crypto.randomInt(1, sides + 1);
    const combatChanged = () => { sendCombat(room); save(room); };
    const combatLog = (lines, title) => {
      if (lines.length) postMessage(room, { kind: 'text', from: title || 'Combat', color: '#e8a33d', isGM: true, text: lines.join('\n'), visibility: 'gm' });
    };
    const entryById = (id) => {
      const e = room.combat.entries.find((x) => x.id === id);
      if (!e) throw new Error('No such combatant');
      return e;
    };
    // a player controls an entry if they own its token or its sheet
    const controls = (e) => me().isGM
      || (e.tokenId && allTokens(room).some((t) => t.id === e.tokenId && (t.owners || []).includes(me().name)))
      || (e.sheetId && room.sheets.some((s) => s.id === e.sheetId && s.owner === me().name));

    socket.on('combat:add', gmOnly((p, ack) => {
      const list = (Array.isArray(p.entries) ? p.entries : [p]).slice(0, 50);
      const ids = [];
      for (const raw of list) {
        if (raw.tokenId && room.combat.entries.some((e) => e.tokenId === raw.tokenId)) continue; // already in
        const e = newEntry(raw);
        room.combat.entries.push(e);
        ids.push(e.id);
        syncTokenBar(room, e);
      }
      if (room.combat.active && ids.length) {
        const kind = RULESETS[ruleset()].init.kind;
        if (kind !== 'roll') combatLog(rollInitiative(room.combat, ruleset(), dieRoll, { only: ids }));
      }
      sortEntries(room.combat, ruleset());
      combatChanged(); ok(ack, { ids });
    }));
    socket.on('combat:update', guard((p, ack) => {
      const e = entryById(str(p.id, 16));
      if (!me().isGM) throw new Error('GM only');
      Object.assign(e, cleanEntry(p.patch || {}, e));
      if (p.patch && 'init' in p.patch) sortEntries(room.combat, ruleset());
      syncTokenBar(room, e);
      combatChanged(); ok(ack);
    }));
    // players set their own initiative (after rolling it, perhaps with GoDice)
    socket.on('combat:set-init', guard((p, ack) => {
      const e = entryById(str(p.id, 16));
      if (!controls(e)) throw new Error("That isn't your combatant");
      e.init = num(p.value, 0, -1000, 1000);
      e.initLabel = null;
      sortEntries(room.combat, ruleset());
      combatChanged(); ok(ack);
    }));
    socket.on('combat:damage', guard((p, ack) => {
      const e = entryById(str(p.id, 16));
      if (!me().isGM) throw new Error('GM only');
      if (!e.hp) throw new Error('No hit points to change');
      let amt = Math.round(num(p.amount, 0, -100000, 100000));
      if (amt > 0 && e.hp.temp) { const t = Math.min(e.hp.temp, amt); e.hp.temp -= t; amt -= t; } // temp HP soak damage first
      e.hp.cur = Math.min(e.hp.max, e.hp.cur - amt);
      syncTokenBar(room, e);
      combatChanged(); ok(ack, { hp: e.hp });
    }));
    socket.on('combat:remove', gmOnly((p, ack) => {
      const i = room.combat.entries.findIndex((x) => x.id === p.id);
      if (i < 0) throw new Error('No such combatant');
      room.combat.entries.splice(i, 1);
      if (room.combat.turn > i || room.combat.turn >= room.combat.entries.length) room.combat.turn = Math.max(0, room.combat.turn - 1);
      combatChanged(); ok(ack);
    }));
    socket.on('combat:roll', gmOnly((p, ack) => {
      const lines = rollInitiative(room.combat, ruleset(), dieRoll, { only: Array.isArray(p.ids) ? p.ids : null, all: !!p.all });
      combatLog(lines, 'Initiative');
      combatChanged(); ok(ack);
    }));
    socket.on('combat:start', gmOnly((p, ack) => {
      const c = room.combat;
      if (!c.entries.length) throw new Error('Add some combatants first');
      const kind = RULESETS[ruleset()].init.kind;
      if (kind !== 'roll') combatLog(rollInitiative(c, ruleset(), dieRoll, { all: true }), 'Initiative');
      else if (c.entries.some((e) => e.init == null && e.side === 'npc')) {
        combatLog(rollInitiative(c, ruleset(), dieRoll, { only: c.entries.filter((e) => e.init == null && e.side === 'npc').map((e) => e.id) }), 'Initiative');
      }
      c.active = true; c.round = 1; c.turn = 0;
      sortEntries(c, ruleset()); c.turn = 0;
      postMessage(room, { kind: 'text', from: 'Combat', color: '#e8a33d', isGM: true, text: 'Combat begins — round 1', visibility: 'all' });
      combatChanged(); ok(ack);
    }));
    socket.on('combat:next', guard((p, ack) => {
      const c = room.combat;
      if (!c.active) throw new Error('Combat has not started');
      // the GM, or the player whose turn it is, can end the turn
      if (!me().isGM && !(c.entries[c.turn] && controls(c.entries[c.turn]))) throw new Error("It isn't your turn");
      const lines = nextTurn(c, ruleset(), dieRoll, p.dir === -1 && me().isGM ? -1 : 1);
      // everyone sees the new round; the details (cards dealt, conditions ending) go to the GM
      const round = lines.filter((l) => /^Round \d+$/.test(l));
      const rest = lines.filter((l) => !/^Round \d+$/.test(l));
      if (round.length) postMessage(room, { kind: 'text', from: 'Combat', color: '#e8a33d', isGM: true, text: round.join('\n'), visibility: 'all' });
      combatLog(rest);
      combatChanged(); ok(ack);
    }));
    socket.on('combat:end', gmOnly((p, ack) => {
      const c = room.combat;
      c.active = false; c.round = 0; c.turn = 0; c.deck = null;
      for (const e of c.entries) { e.init = null; e.initLabel = null; e.conditions = []; }
      if (p.removeNpcs) c.entries = c.entries.filter((e) => e.side === 'pc');
      if (p.clearAll) c.entries = [];
      postMessage(room, { kind: 'text', from: 'Combat', color: '#e8a33d', isGM: true, text: 'Combat ends', visibility: 'all' });
      combatChanged(); ok(ack);
    }));

    // ----- story notes -----
    // a note leaving a folder doesn't make the folder vanish
    const keepFolder = (owner, was, now) => {
      if (!was || was === now) return;
      const list = room.noteFolders[owner] || [];
      if (list.length < FOLDER_LIMITS.folders) room.noteFolders[owner] = keepDeepest([...list, was]);
    };
    socket.on('notes:create', guard((p, ack) => {
      const n = { id: uid(), owner: me().isGM ? '' : me().name, created: Date.now(), ...cleanNote({ title: 'Untitled', body: '', folder: '', share: 'none', ...p }) };
      if (room.notes.length >= 2000) throw new Error('Too many notes');
      room.notes.push(n);
      n.updated = Date.now();
      sendNotes(room); save(room); ok(ack, { id: n.id });
    }));
    // GM: make many notes at once (scenario prep)
    socket.on('notes:create-many', gmOnly((p, ack) => {
      const list = (Array.isArray(p.notes) ? p.notes : []).slice(0, 700);
      if (room.notes.length + list.length > 2000) throw new Error(`That would be more than 2000 notes — untick some sections`);
      const ids = [];
      for (const raw of list) {
        const n = { id: uid(), owner: '', created: Date.now(), updated: Date.now(), ...cleanNote({ title: 'Untitled', body: '', folder: '', share: 'none', ...raw }) };
        room.notes.push(n);
        ids.push(n.id);
      }
      sendNotes(room); save(room); ok(ack, { ids });
    }));
    socket.on('notes:update', guard((p, ack) => {
      const n = room.notes.find((x) => x.id === p.id);
      if (!n || !noteVisible(n, me())) throw new Error('No such note');
      if (!noteEditable(n, me())) throw new Error("You can't edit that note");
      const wasIn = n.folder || '';
      Object.assign(n, cleanNote(p, n));
      keepFolder(n.owner, wasIn, n.folder);
      n.updated = Date.now();
      sendNotes(room); save(room); ok(ack, { updated: n.updated });
    }));
    socket.on('notes:delete', guard((p, ack) => {
      const n = room.notes.find((x) => x.id === p.id);
      if (!n || !noteEditable(n, me())) throw new Error("You can't delete that note");
      room.notes = room.notes.filter((x) => x !== n);
      keepFolder(n.owner, n.folder || '', null);
      sendNotes(room); save(room); ok(ack);
    }));
    // ----- note folders: as deep as you like; your own folders only (the GM's are '') -----
    const folderOwner = () => (me().isGM ? '' : me().name);
    const ownNotes = () => room.notes.filter((n) => n.owner === folderOwner());
    const folderPath = (v) => { const f = cleanPath(str(v, FOLDER_LIMITS.path * 2), { strict: true }); if (!f) throw new Error('Give the folder a name'); return f; };
    const setFolders = (list) => {
      const o = folderOwner();
      const kept = keepDeepest(list.filter(Boolean));
      if (kept.length > FOLDER_LIMITS.folders) throw new Error(`That's more than ${FOLDER_LIMITS.folders} folders`);
      if (kept.length) room.noteFolders[o] = kept; else delete room.noteFolders[o];
    };
    socket.on('notes:folder:add', guard((p, ack) => {
      const f = folderPath(p.path);
      setFolders([...(room.noteFolders[folderOwner()] || []), f]);
      sendNotes(room); save(room); ok(ack, { path: f });
    }));
    // rename or move a folder: every note and folder inside it goes with it
    socket.on('notes:folder:move', guard((p, ack) => {
      const from = folderPath(p.path);
      const to = cleanPath(str(p.to, FOLDER_LIMITS.path * 2), { strict: true });
      if (!to) throw new Error('Give the folder a name');
      if (isWithin(to, from)) throw new Error("A folder can't go inside itself");
      const known = new Set([...(room.noteFolders[folderOwner()] || []).flatMap(ancestorsOf), ...ownNotes().flatMap((n) => ancestorsOf(n.folder || ''))]);
      if (!known.has(from)) throw new Error('No such folder');
      if (known.has(to)) throw new Error(`There's already a folder called “${nameOf(to)}” there`);
      const moved = (x) => { const m = movePath(x, from, to); if (m.length > FOLDER_LIMITS.path) throw new Error('That folder path would be too long'); return m; };
      const notesNow = ownNotes().filter((n) => isWithin(n.folder || '', from)).map((n) => [n, moved(n.folder)]);
      setFolders([...(room.noteFolders[folderOwner()] || []).map(moved), to]);
      for (const [n, f] of notesNow) { n.folder = f; n.updated = Date.now(); }
      sendNotes(room); save(room); ok(ack, { path: to });
    }));
    // delete a folder: what was in it moves up a level (notes are never deleted with their folder)
    socket.on('notes:folder:delete', guard((p, ack) => {
      const f = folderPath(p.path);
      const up = parentOf(f);
      const strip = (x) => (isWithin(x, f) ? joinPath(up, x.slice(f.length + 1)) : x);
      let moved = 0;
      for (const n of ownNotes()) if (isWithin(n.folder || '', f)) { n.folder = strip(n.folder); n.updated = Date.now(); moved++; }
      setFolders([...(room.noteFolders[folderOwner()] || []).map(strip), ...(up ? [up] : [])]);
      sendNotes(room); save(room); ok(ack, { moved });
    }));
    // GM: share a note with everyone and say so in chat
    socket.on('notes:reveal', gmOnly((p, ack) => {
      const n = room.notes.find((x) => x.id === p.id);
      if (!n) throw new Error('No such note');
      n.share = 'all'; n.updated = Date.now();
      sendNotes(room);
      postMessage(room, { kind: 'note', from: me().name, color: me().color, isGM: true, noteId: n.id, text: n.title, visibility: 'all' });
      save(room); ok(ack);
    }));

    // ----- audio -----
    const audioDone = (ack) => { sendAudio(room); save(room); ok(ack); };
    socket.on('audio:track', gmOnly((p, ack) => {
      const t = SB.trackById(room.audio, str(p.id, 32));
      if (!t) throw new Error('No such track');
      const was = t.kind;
      Object.assign(t, SB.cleanTrack({ ...t, ...(p.name !== undefined && { name: p.name }), ...(p.kind !== undefined && { kind: p.kind }), ...(p.volume !== undefined && { volume: p.volume }), ...(p.duration !== undefined && !t.duration && { duration: p.duration }) }));
      if (was !== t.kind) {
        if (was === 'ambience') SB.setAmbience(room.audio, t.id, false);
        if (was === 'music' && room.audio.music.trackId === t.id) { SB.stopMusic(room.audio); room.audio.music.trackId = null; }
      }
      audioDone(ack);
    }));
    // ----- free music (Kevin MacLeod, CC BY 4.0): browse the catalogue, add a track with its credit -----
    socket.on('audio:free:list', gmOnly(async (p, ack) => {
      const moods = Object.fromEntries(Object.entries(MOODS).map(([k, v]) => [k, v.label]));
      const ready = await Promise.race([freeMusic.catalogue(), new Promise((r) => setTimeout(() => r(null), 6000))]);
      if (!ready) return ok(ack, { loading: true, moods });
      ok(ack, { ...searchPieces(ready, { q: str(p.q, 80), mood: str(p.mood, 20) }), moods });
    }));
    socket.on('audio:free:add', gmOnly(async (p, ack) => {
      await freeMusic.catalogue();
      const piece = freeMusic.find(str(p.filename, 140));
      if (!piece) throw new Error('That track isn’t in the music list');
      if (room.audio.tracks.length >= SB.MAX_TRACKS) throw new Error(`That's the limit of ${SB.MAX_TRACKS} tracks — delete some first`);
      const kind = SB.KINDS.includes(p.kind) ? p.kind : 'music';
      ok(ack, { pending: true });
      try {
        const file = await freeMusic.download(piece, UPLOAD_DIR);
        const url = `/uploads/${file}`;
        if (room.audio.tracks.some((t) => t.url === url && t.kind === kind)) { socket.emit('audio:free:done', { name: piece.title, already: true }); return; }
        room.audio.tracks.push(SB.cleanTrack({ id: uid(), url, name: piece.title, kind, duration: piece.length, volume: 1, credit: creditFor(piece.title) }));
        sendAudio(room); save(room);
        socket.emit('audio:free:done', { name: piece.title });
      } catch (e) {
        socket.emit('audio:free:error', { name: piece.title, error: e.message });
      }
    }));
    socket.on('audio:delete', gmOnly((p, ack) => {
      const t = SB.removeTrack(room.audio, str(p.id, 32));
      if (!t) throw new Error('No such track');
      // the file has a random name used only by this track
      if (/^\/uploads\/[a-f0-9]{24}\.[a-z0-9]{2,5}$/.test(t.url)) fs.rm(path.join(UPLOAD_DIR, path.basename(t.url)), { force: true }, () => {});
      audioDone(ack);
    }));
    socket.on('audio:music', gmOnly((p, ack) => {
      const a = room.audio;
      const now = Date.now();
      switch (p.action) {
        case 'play': SB.playMusic(a, str(p.id, 32), now, num(p.at, 0, 0, 86400)); break;
        case 'pause': SB.pauseMusic(a, now); break;
        case 'resume': SB.resumeMusic(a, now); break;
        case 'stop': SB.stopMusic(a); break;
        case 'seek': SB.seekMusic(a, num(p.at, 0, 0, 86400), now); break;
        case 'next': { const id = SB.nextMusicId(a); if (id) SB.playMusic(a, id, now); break; }
        case 'prev': { const id = SB.prevMusicId(a); if (id) SB.playMusic(a, id, now); break; }
        case 'repeat': { const pos = SB.musicPosition(a, now); a.music.repeat = SB.REPEATS.includes(p.value) ? p.value : 'all'; if (a.music.playing) SB.seekMusic(a, pos, now); else a.music.offset = pos; break; }
        case 'shuffle': a.music.shuffle = !!p.value; break;
        case 'volume': a.music.volume = num(p.value, 0.8, 0, 1); break;
        default: throw new Error('Unknown action');
      }
      audioDone(ack);
    }));
    socket.on('audio:ambience', gmOnly((p, ack) => {
      SB.setAmbience(room.audio, str(p.id, 32), !!p.on);
      audioDone(ack);
    }));
    socket.on('audio:stop-all', gmOnly((p, ack) => {
      SB.stopMusic(room.audio);
      room.audio.ambience = [];
      audioDone(ack);
    }));
    socket.on('audio:effect', gmOnly((p, ack) => {
      const t = SB.trackById(room.audio, str(p.id, 32));
      if (!t) throw new Error('No such track');
      io.to(room.id).emit('audio:effect', { id: t.id, url: t.url, volume: t.volume, name: t.name });
      ok(ack);
    }));

    // ----- GM cues: shortcut keys that play music, ambience and effects, and set the lights -----
    socket.on('cues:save', gmOnly((p, ack) => {
      room.cues = cleanCues(room.cues, uid);
      const cue = cleanCue(p.cue || {}, uid);
      const i = room.cues.findIndex((c) => c.id === cue.id);
      if (i < 0 && room.cues.length >= MAX_CUES) throw new Error(`That's ${MAX_CUES} cues: delete some first`);
      // a key does one thing: take it off any other cue
      if (cue.keys) for (const c of room.cues) if (c.id !== cue.id && c.keys === cue.keys) c.keys = '';
      if (i < 0) room.cues.push(cue); else room.cues[i] = cue;
      sendCues(room); save(room); ok(ack, { id: cue.id });
    }));
    socket.on('cues:delete', gmOnly((p, ack) => {
      room.cues = (room.cues || []).filter((c) => c.id !== str(p.id, 32));
      sendCues(room); save(room); ok(ack);
    }));
    socket.on('cues:order', gmOnly((p, ack) => {
      const ids = Array.isArray(p.ids) ? p.ids.map((x) => str(x, 32)) : [];
      const by = new Map((room.cues || []).map((c) => [c.id, c]));
      room.cues = [...ids.map((id) => by.get(id)).filter(Boolean), ...(room.cues || []).filter((c) => !ids.includes(c.id))];
      sendCues(room); save(room); ok(ack);
    }));
    socket.on('cue:run', gmOnly(async (p, ack) => {
      // a saved cue by id, or a one-off list of actions (the editor's Try button)
      const cue = p.id ? (room.cues || []).find((c) => c.id === str(p.id, 32)) : cleanCue({ actions: p.actions }, uid);
      if (!cue) throw new Error('No such cue');
      ok(ack, { misses: await runCue(room, cue) });
    }));
    // ----- the logic editor (GM): flows that run when things happen at the table; logic.js runs them -----
    socket.on('logic:get', gmOnly((p, ack) => ok(ack, { state: logic.stateFor(room), refs: logicRefs(room), status: logic.statusFor(room), log: logic.logOf(room) })));
    socket.on('logic:draft', gmOnly((p, ack) => { logic.saveDraft(room, p.flows ?? null); ok(ack); }));
    socket.on('logic:deploy', gmOnly((p, ack) => ok(ack, logic.deploy(room, p.flows))));
    socket.on('logic:mode', gmOnly((p, ack) => { logic.setMode(room, str(p.mode, 10)); ok(ack); }));
    socket.on('logic:stop', gmOnly((p, ack) => {
      const n = logic.stopAll(room);
      if (p.audio) runCue(room, { actions: [{ type: 'audio.stop' }, { type: 'lights.clear' }] }).catch(() => {});
      ok(ack, { stopped: n });
    }));
    socket.on('logic:answer', gmOnly((p, ack) => { logic.answer(room, str(p.id, 40), !!p.go); ok(ack); }));
    socket.on('logic:run', gmOnly((p, ack) => {
      const who = str(p.who, 40);
      logic.runNow(room, str(p.flow, 40), str(p.node, 40), { who: who || me().name, gm: !who || who === me().name });
      ok(ack);
    }));
    socket.on('logic:button', gmOnly((p, ack) => { ok(ack, { fired: logic.fire(room, 'button', { who: me().name, gm: true, node: str(p.node, 40) }, { depth: 0 }) }); }));
    socket.on('logic:session', gmOnly((p, ack) => ok(ack, { fired: logic.startSession(room, me()) })));
    socket.on('logic:var', gmOnly((p, ack) => {
      const v = p.value;
      const value = v === null || v === '' ? null : typeof v === 'boolean' ? v : Number.isFinite(Number(v)) && String(v).trim() !== '' ? Number(v) : str(v, 200);
      logic.setVarByGM(room, p.scope === 'char' ? 'char' : 'campaign', str(p.who, 40), logicName(p.name), value);
      ok(ack);
    }));
    socket.on('logic:reset', gmOnly((p, ack) => { logic.resetEvents(room); ok(ack); }));
    socket.on('logic:cancel', gmOnly((p, ack) => { logic.cancel(room, str(p.id, 40)); ok(ack); }));
    // a chat command (/pull lever) that isn't one of Lantern's own: the GM's flows may be listening
    socket.on('chat:command', guard((p, ack) => {
      const text = str(p.text, 300).replace(/^\//, '').trim();
      if (!text) throw new Error('Type a command');
      const fired = logic.fire(room, 'command', { who: me().name, gm: !!me().isGM, command: text, text: text.split(/\s+/).slice(1).join(' ') }, { depth: 0 });
      ok(ack, { fired });
    }));

    // ----- Hue lights (server-wide: one bridge for the computer running Lantern) -----
    const lightsDone = (ack, extra = {}) => { for (const r of rooms.values()) sendLights(r); ok(ack, { ...lights.status(), ...extra }); };
    socket.on('lights:status', gmOnly(async (p, ack) => {
      if (lights.ready) await lights.refresh().catch(() => {});
      lightsDone(ack);
    }));
    socket.on('lights:discover', gmOnly(async (p, ack) => { ok(ack, { bridges: await lights.discover() }); }));
    socket.on('lights:pair', gmOnly(async (p, ack) => { await lights.pair(str(p.ip, 15).trim()); lightsDone(ack); }));
    socket.on('lights:choose', gmOnly((p, ack) => { lights.choose(p.lights); lightsDone(ack); }));
    socket.on('lights:forget', gmOnly((p, ack) => { lights.forget(); lightsDone(ack); }));

    // ----- props -----
    // a prop this GM may manage: in this game and (with owners) their own upload
    const myProp = (id) => { const c = propColl(room, str(id, 60)); if (!c || !ownsProp(c, me())) throw new Error('No such prop'); return c; };
    socket.on('prop:show', gmOnly((p, ack) => {
      const c = myProp(p.coll);
      const file = str(p.file, 300) || 'index.html';
      if (!props.resolve(c, file)) throw new Error('No such page in that prop');
      const to = Array.isArray(p.to) ? p.to.map(cleanName).filter(Boolean).slice(0, 20) : [];
      const shares = (room.propShares[c.id] ||= {});
      const cur = shares[file];
      if (!to.length) shares[file] = 'all';
      else if (cur !== 'all') shares[file] = [...new Set([...(Array.isArray(cur) ? cur : []), ...to])];
      const page = props.pages(c).find((x) => x.file === file);
      postMessage(room, { kind: 'prop', from: me().name, color: me().color, isGM: true, coll: c.id, file, title: page?.title || file, text: page?.title || file, to, visibility: to.length ? 'whisper' : 'all' });
      sendProps(room); save(room); ok(ack);
    }));
    socket.on('prop:unshare', gmOnly((p, ack) => {
      const id = myProp(p.coll).id;
      if (p.file) { if (room.propShares[id]) delete room.propShares[id][str(p.file, 300)]; }
      else delete room.propShares[id];
      sendProps(room); save(room); ok(ack);
    }));
    socket.on('prop:reset', gmOnly((p, ack) => {
      const id = myProp(p.coll).id;
      room.propState[id] = { state: {}, version: (room.propState[id]?.version || 0) + 1 };
      for (const r of room.propStreams.get(id) || []) r.write('event: reset\ndata: {}\n\n');
      save(room); ok(ack);
    }));
    // a prop from before 0.65.1 that every game lists: keep it to this game only
    socket.on('prop:only-here', gmOnly((p, ack) => {
      const c = myProp(p.coll);
      if (c.builtin) throw new Error('No such prop');
      props.setRooms(c.id, [room.id], ownUploads ? me().name : undefined);
      for (const r of rooms.values()) sendProps(r);
      ok(ack);
    }));
    socket.on('prop:delete', gmOnly((p, ack) => {
      const c = myProp(p.coll);
      props.remove(c.id);
      for (const r of rooms.values()) sendProps(r);
      ok(ack);
    }));

    // ----- PDF library -----
    // a PDF of this game (one from another game is "No such document")
    const myDoc = (id) => { const d = library.get(str(id, 32)); if (!d || !library.mine(d, room.id, me())) throw new Error('No such document'); return d; };
    socket.on('library:update', gmOnly((p, ack) => {
      myDoc(p.id);
      library.update(str(p.id, 32), room.id, {
        title: typeof p.title === 'string' ? p.title : undefined,
        ...('share' in p ? { share: p.share === 'all' ? 'all' : Array.isArray(p.share) ? p.share.map(cleanName) : null } : {}),
      });
      ok(ack);
    }));
    socket.on('library:delete', gmOnly((p, ack) => { library.removeFrom(myDoc(p.id).id, room.id); ok(ack); }));
    socket.on('library:only-here', gmOnly((p, ack) => { library.onlyIn(myDoc(p.id).id, room.id, library.ownUploads ? me().name : ''); ok(ack); }));
    socket.on('library:reindex', gmOnly((p, ack) => { library.index(myDoc(p.id).id); ok(ack); }));
    // scenario prep: analyse in the background, report progress, say when it's ready
    socket.on('library:analyse', gmOnly((p, ack) => {
      const id = str(p.id, 32);
      const doc = library.get(id);
      if (!doc || !library.mine(doc, room.id, me())) throw new Error('No such PDF');
      if (doc.status !== 'ready') throw new Error('Wait until the PDF has finished indexing');
      if (!p.force && library.scenario(id)) return ok(ack, { state: 'ready' });
      if (p.force) fs.rm(library.scenarioPath(doc), { force: true }, () => {});
      let last = 0;
      library.analyse(id, {
        onProgress: (done, total) => {
          if (Date.now() - last < 300 && done < total) return;
          last = Date.now();
          socket.emit('scenario:progress', { id, done, total });
        },
      }).then(() => socket.emit('scenario:ready', { id }), (e) => socket.emit('scenario:error', { id, error: e?.message || String(e) }));
      ok(ack, { state: 'working' });
    }));
    socket.on('library:search', guard((p, ack) => {
      const r = library.search(str(p.q, 200), room.id, me(), p.docId ? str(p.docId, 32) : undefined);
      ok(ack, r);
    }));
    // GM shows a page (rendered to an image in their browser) to the table
    // ----- the campaign page: the GM sets the title, picture, description and next game; anyone writes up a session -----
    const pg = () => (room.page = normalPage(room.page));
    socket.on('page:update', gmOnly((p, ack) => {
      const page = pg();
      if ('title' in p) page.title = str(p.title, 80).trim();
      if ('description' in p) page.description = str(p.description, 20_000);
      if ('banner' in p) page.banner = p.banner ? okImage(p.banner) || page.banner : null;
      if ('nextSession' in p) page.nextSession = p.nextSession && !Number.isNaN(Date.parse(p.nextSession)) ? new Date(p.nextSession).toISOString() : null;
      if ('lookingForPlayers' in p) page.lookingForPlayers = !!p.lookingForPlayers;
      sendPage(room); save(room); ok(ack);
    }));
    // ----- the table display: a TV (flat on the table, minis on it) or a second screen showing the players' view -----
    socket.on('display:link', gmOnly((p, ack) => {
      if (!room.displayKey || p.fresh) {
        room.displayKey = crypto.randomBytes(12).toString('hex');
        // a new key sends the old displays away
        for (const s of [...room.sockets]) if (s.data?.display) s.disconnect(true);
        save(room);
      }
      ok(ack, { path: `/?room=${encodeURIComponent(room.id)}&display=${room.displayKey}` });
    }));
    socket.on('display:hello', guard((p, ack) => {
      if (!me().display) throw new Error('Only the table display says hello');
      me().size = { inW: num(p.inW, 0, 0, 400), inH: num(p.inH, 0, 0, 400), calibrated: !!p.calibrated };
      sendDisplays(room); ok(ack);
    }, { display: true }));
    socket.on('table:set', gmOnly((p, ack) => {
      const sc = sceneById(room, str(p.sceneId, 32)) || sceneOf(room, me());
      const old = sc.table || {};
      sc.table = {
        x: num(p.x, old.x ?? sc.map.width / 2, -1e6, 1e6), y: num(p.y, old.y ?? sc.map.height / 2, -1e6, 1e6),
        rot: [0, 90, 180, 270].includes(Number(p.rot)) ? Number(p.rot) : old.rot || 0,
      };
      sendScene(room); save(room); ok(ack);
    }));
    // ----- the device API: keys, webhooks (GM) -----
    const deviceInfo = () => ({ keys: deviceKeysOf(room), webhooks: room.webhooks || [], lan: lanUrls(), listening: devices.listeners(room.id) });
    socket.on('device:info', gmOnly((p, ack) => { const info = deviceInfo(); save(room); ok(ack, info); }));
    socket.on('device:keys:new', gmOnly((p, ack) => {
      room.deviceKeys = null;
      devices.close(room.id); // gadgets using the old keys are cut off
      const info = deviceInfo(); save(room); ok(ack, info);
    }));
    socket.on('device:webhooks', gmOnly((p, ack) => { room.webhooks = cleanWebhooks(p.webhooks); save(room); ok(ack, deviceInfo()); }));
    socket.on('device:test', gmOnly(async (p, ack) => {
      devices.emit(room, 'hello', { test: true, from: me().name, state: stateFor(room) });
      await Promise.all((room.webhooks || []).map((w) => devices.queue.get(w.url)).filter(Boolean));
      ok(ack, { sent: (room.webhooks || []).length, listening: devices.listeners(room.id) });
    }));

    // ----- Lantern Connect (GM): connections, requests, incoming webhooks, test, log -----
    const cx = () => room.connect;
    const mayConnect = () => { if (!connectHub.policySafe(me().name).use) throw new Error('Connect is switched off for you on this server'); };
    socket.on('connect:get', gmOnly((p, ack) => ok(ack, {
      ...connectFor(room), policy: connectHub.policySafe(me().name),
      kinds: CONNECT_KINDS, events: CONNECT_EVENTS, blanks: CONNECT_BLANKS, ops: CONNECT_OPS, hookActions: HOOK_ACTIONS, templates: CONNECT_TEMPLATES, methods: CONNECT_METHODS, auths: CONNECT_AUTHS,
    })));
    socket.on('connect:connection:save', gmOnly(async (p, ack) => {
      mayConnect();
      const list = cx().connections;
      const old = list.find((c) => c.id === p.connection?.id);
      if (!old && list.length >= CONNECT_LIMITS.connections) throw new Error(`That's the limit of ${CONNECT_LIMITS.connections} connections`);
      const c = cleanConnection(p.connection || {}, old || {});
      c.by = me().name; // whoever saves it last is who it's checked against
      try { await connectHub.check(new URL(c.url), c.by); } catch (e) { if (/network|switched off/.test(e.message)) throw e; } // an address that's offline right now is fine
      if (old) Object.assign(old, c); else list.push(c);
      if (typeof p.secret === 'string' && p.secret.trim()) cx().secrets[c.id] = connectHub.seal(p.secret.trim().slice(0, 2000));
      if (p.clearSecret) delete cx().secrets[c.id];
      connectHub.syncLinks(room);
      sendConnect(room); save(room); ok(ack, { id: c.id });
    }));
    socket.on('connect:connection:delete', gmOnly((p, ack) => {
      const id = str(p.id, 40);
      cx().connections = cx().connections.filter((c) => c.id !== id);
      cx().requests = cx().requests.filter((r) => r.connection !== id);
      delete cx().secrets[id];
      connectHub.syncLinks(room);
      sendConnect(room); save(room); ok(ack);
    }));
    socket.on('connect:request:save', gmOnly((p, ack) => {
      mayConnect();
      const list = cx().requests;
      const old = list.find((r) => r.id === p.request?.id);
      if (!old && list.length >= CONNECT_LIMITS.requests) throw new Error(`That's the limit of ${CONNECT_LIMITS.requests} requests`);
      const r = cleanRequest(p.request || {}, old || {}, cx().connections);
      if (old) Object.assign(old, r); else list.push(r);
      sendConnect(room); save(room); ok(ack, { id: r.id });
    }));
    socket.on('connect:request:delete', gmOnly((p, ack) => {
      cx().requests = cx().requests.filter((r) => r.id !== str(p.id, 40));
      sendConnect(room); save(room); ok(ack);
    }));
    socket.on('connect:test', gmOnly(async (p, ack) => {
      mayConnect();
      // a saved request, or the editor's draft; the event is a sample one (or the last real roll)
      const draft = p.request ? cleanRequest(p.request, {}, cx().connections) : cx().requests.find((r) => r.id === p.id);
      if (!draft) throw new Error('No such request');
      const type = draft.on[0]?.type || 'roll';
      let ev = sampleEvent(type);
      ev = { ...ev, game: room.id, title: normalPage(room.page).title || room.id };
      ok(ack, await connectHub.send(room, { ...draft, name: `${draft.name} (test)` }, ev, { test: true, why: 'Send test' }));
    }));
    socket.on('connect:hook:save', gmOnly((p, ack) => {
      mayConnect();
      const list = cx().hooks;
      const old = list.find((h) => h.id === p.hook?.id);
      if (!old && list.length >= CONNECT_LIMITS.hooks) throw new Error(`That's the limit of ${CONNECT_LIMITS.hooks} webhooks`);
      const h = cleanHook(p.hook || {}, old || { id: hookId() });
      if (old) Object.assign(old, h); else list.push(h);
      sendConnect(room); save(room); ok(ack, { id: h.id });
    }));
    socket.on('connect:hook:address', gmOnly((p, ack) => { // a new secret address: the old one stops working
      const h = cx().hooks.find((x) => x.id === str(p.id, 40));
      if (!h) throw new Error('No such webhook');
      h.id = hookId();
      sendConnect(room); save(room); ok(ack, { id: h.id });
    }));
    socket.on('connect:hook:delete', gmOnly((p, ack) => {
      cx().hooks = cx().hooks.filter((h) => h.id !== str(p.id, 40));
      sendConnect(room); save(room); ok(ack);
    }));
    socket.on('connect:log:clear', gmOnly((p, ack) => { cx().log = []; sendConnect(room); save(room); ok(ack); }));
    // Lantern's own MQTT endpoint for this game: on/off, and a new password (which signs everyone out)
    socket.on('connect:broker', gmOnly((p, ack) => {
      mayConnect();
      const b = (cx().broker ||= { on: false, key: '' });
      if (typeof p.on === 'boolean') b.on = p.on;
      if (p.fresh || (b.on && !b.key)) { b.key = crypto.randomBytes(16).toString('hex'); mqttBroker.kick(room.id); }
      if (!b.on) mqttBroker.kick(room.id);
      sendConnect(room); save(room); ok(ack, { broker: b });
    }));
    // .lantern-connect files: everything (or some requests/webhooks) out, a file in (no keys either way)
    socket.on('connect:export', gmOnly((p, ack) => {
      const pick = (v) => (Array.isArray(v) ? v.map((x) => str(x, 40)).slice(0, 100) : null);
      ok(ack, { bundle: makeBundle(cx(), { name: str(p.name, 80), about: str(p.about, 500), requests: pick(p.requests), hooks: pick(p.hooks) }) });
    }));
    socket.on('connect:import', gmOnly((p, ack) => {
      mayConnect();
      const r = importConnect(room, p.bundle, me().name);
      ok(ack, r);
    }));
    // Home Assistant: the house's own lights, scenes and services for the pickers
    socket.on('connect:ha', gmOnly(async (p, ack) => {
      mayConnect();
      const conn = cx().connections.find((c) => c.id === str(p.connection, 40));
      if (!conn || conn.kind !== 'ha') throw new Error('Pick a Home Assistant connection');
      const what = p.what === 'services' ? 'services' : 'states';
      const r = await connectHub.send(room, { id: 'ha', name: `HA: list ${what}`, connection: conn.id, method: 'GET', path: `/api/${what}`, body: '', on: [] }, { type: 'ha' }, { test: true, why: 'Home Assistant picker', max: 4 * 1024 * 1024 });
      if (!r.ok) throw new Error(r.error || (r.status === 401 ? 'Home Assistant said the token is wrong (401): make a new long-lived token on your HA profile page' : `Home Assistant answered ${r.status}`));
      ok(ack, { [what === 'services' ? 'services' : 'entities']: what === 'services' ? haServices(r.json, conn.allowLocks) : haEntities(r.json, conn.allowLocks) });
    }));

    // ----- deleting the campaign (with logins, Lantern Plus does this from Your games, where it also tidies up) -----
    socket.on('room:delete', gmOnly((p, ack) => {
      if (addon?.join) throw new Error('Delete it from Your games');
      if (str(p.confirm, 40) !== room.id) throw new Error('Type the campaign’s name to confirm');
      ok(ack);
      setTimeout(() => { try { deleteRoom(room.id); } catch (e) { log('delete failed:', e.message); } }, 50);
    }));
    // ----- "Previously on…": the GM drafts a recap of a session from what happened, edits it, publishes it -----
    const recapFor = (day) => buildRecap({ day, chat: room.chat, sceneLog: room.sceneLog || [], played: room.played || {}, title: pg().title || '' });
    socket.on('recap:days', gmOnly((p, ack) => {
      const days = sessionDays(room.chat, room.sceneLog || []).slice(0, 60);
      ok(ack, { days, day: defaultDay(days), saved: cleanRecap(pg().recap) });
    }));
    socket.on('recap:draft', gmOnly((p, ack) => {
      const day = /^\d{4}-\d{2}-\d{2}$/.test(String(p.day)) ? p.day : null;
      if (!day) throw new Error('Pick a session first');
      ok(ack, { recap: recapFor(day) });
    }));
    socket.on('recap:save', gmOnly((p, ack) => {
      const day = /^\d{4}-\d{2}-\d{2}$/.test(String(p.day)) ? p.day : null;
      if (!day) throw new Error('Pick a session first');
      const r = recapFor(day);
      const page = pg();
      page.recap = cleanRecap({ day, text: str(p.text, 20_000), published: !!p.publish, at: Date.now(), by: me().name,
        facts: { players: r.players, scenes: r.scenes, handouts: r.handouts, moments: r.moments } });
      sendPage(room); save(room); ok(ack, { recap: page.recap });
    }));
    socket.on('recap:play', gmOnly((p, ack) => {
      const recap = cleanRecap(pg().recap);
      if (!recap?.text) throw new Error('Write the recap first');
      const page = pageFor(room);
      io.to(room.id).emit('recap:play', { title: page.title || room.id, banner: page.banner, thumb: page.thumb, recap });
      ok(ack);
    }));
    const entry = (id) => { const e = pg().log.find((x) => x.id === id); if (!e) throw new Error('That write-up has gone'); return e; };
    const mayEdit = (who) => me().isGM || who === me().name;
    socket.on('page:log:add', guard((p, ack) => {
      const page = pg();
      if (page.log.length >= 500) throw new Error('That’s 500 write-ups: delete an old one first');
      const text = str(p.text, 20_000).trim();
      if (!text) throw new Error('Write something about the session first');
      const e = { id: uid(), title: str(p.title, 100).trim() || `Session ${page.log.length + 1}`, date: okDay(p.date) || localDay(), text, by: me().name, at: Date.now(), replies: [] };
      page.log.push(e);
      sendPage(room); save(room); ok(ack, { id: e.id });
    }));
    socket.on('page:log:edit', guard((p, ack) => {
      const e = entry(p.id);
      if (!mayEdit(e.by)) throw new Error('Only its writer or the GM can change that');
      if ('title' in p) e.title = str(p.title, 100).trim() || e.title;
      if ('date' in p) e.date = okDay(p.date) || e.date;
      if ('text' in p) e.text = str(p.text, 20_000).trim() || e.text;
      e.edited = Date.now();
      sendPage(room); save(room); ok(ack);
    }));
    socket.on('page:log:delete', guard((p, ack) => {
      const e = entry(p.id);
      if (!mayEdit(e.by)) throw new Error('Only its writer or the GM can delete that');
      room.page.log = room.page.log.filter((x) => x !== e);
      sendPage(room); save(room); ok(ack);
    }));
    socket.on('page:reply', guard((p, ack) => {
      const e = entry(p.id);
      const text = str(p.text, 4000).trim();
      if (!text) throw new Error('Write a reply first');
      if (e.replies.length >= 200) throw new Error('That write-up has 200 replies already');
      e.replies.push({ id: uid(), by: me().name, text, at: Date.now() });
      sendPage(room); save(room); ok(ack);
    }));
    socket.on('page:reply:delete', guard((p, ack) => {
      const e = entry(p.id);
      const r = e.replies.find((x) => x.id === p.reply);
      if (!r) throw new Error('That reply has gone');
      if (!mayEdit(r.by)) throw new Error('Only its writer or the GM can delete that');
      e.replies = e.replies.filter((x) => x !== r);
      sendPage(room); save(room); ok(ack);
    }));

    // the GM's picture handouts (Library → Handouts): only the GM sees the list; showing one posts it to chat
    const sendHandouts = () => { for (const s of room.sockets) if (s.data?.isGM) s.emit('handouts', room.handouts); };
    socket.on('handouts:add', gmOnly((p, ack) => {
      room.handouts ||= [];
      const list = (Array.isArray(p.items) ? p.items : []).slice(0, 300);
      if (room.handouts.length + list.length > 1000) throw new Error('That would be more than 1000 handouts. Delete some first');
      const added = [];
      for (const it of list) {
        const image = okImage(it.image);
        if (!image) continue;
        const h = { id: uid(), name: str(it.name, 80) || 'Handout', group: cleanPath(str(it.group, 2000)), image, width: num(it.width, 0, 0, 20000), height: num(it.height, 0, 0, 20000), shown: false };
        room.handouts.push(h); added.push(h.id);
      }
      sendHandouts(); save(room); ok(ack, { added: added.length });
    }));
    socket.on('handouts:update', gmOnly((p, ack) => {
      const h = (room.handouts || []).find((x) => x.id === p.id);
      if (!h) throw new Error('No such handout');
      if ('name' in p) h.name = str(p.name, 80) || h.name;
      if ('group' in p) h.group = cleanPath(str(p.group, 2000));
      sendHandouts(); save(room); ok(ack);
    }));
    // rename or move a handout folder (and every folder inside it)
    socket.on('handouts:move', gmOnly((p, ack) => {
      const from = cleanPath(str(p.from, 2000));
      const to = cleanPath(str(p.to, 2000), { strict: true });
      if (!from) throw new Error('No such folder');
      if (to && isWithin(to, from)) throw new Error("A folder can't go inside itself");
      let n = 0;
      for (const h of room.handouts || []) if (isWithin(h.group || '', from)) { h.group = movePath(h.group, from, to); n++; }
      sendHandouts(); save(room); ok(ack, { moved: n });
    }));
    socket.on('handouts:delete', gmOnly((p, ack) => {
      const ids = new Set([].concat(p.id || [], p.ids || []));
      room.handouts = (room.handouts || []).filter((x) => !ids.has(x.id));
      sendHandouts(); save(room); ok(ack);
    }));

    socket.on('handout:show', gmOnly((p, ack) => {
      const image = okImage(p.image);
      if (!image) throw new Error('Bad image');
      const kept = (room.handouts || []).find((x) => x.id === p.id);
      if (kept && !kept.shown) { kept.shown = true; sendHandouts(); save(room); }
      devices.emit(room, 'handout', { handout: { caption: str(p.caption, 160), image } });
      postMessage(room, {
        kind: 'handout', from: me().name, color: me().color, isGM: true,
        image, caption: str(p.caption, 160), width: num(p.width, 0, 0, 20000), height: num(p.height, 0, 0, 20000),
      });
      ok(ack);
    }));

    // ----- GM prep: the campaign's own random tables and NPC library (built-ins are in shared/gmlib/) -----
    const sendGmLib = () => { for (const s of room.sockets) if (s.data?.isGM) s.emit('gmlib', { tables: room.tables, npcs: room.npcs }); };
    socket.on('tables:save', gmOnly((p, ack) => {
      const old = p.id ? room.tables.find((x) => x.id === p.id) : null;
      if (p.id && !old) throw new Error('That table has gone');
      if (!old && room.tables.length >= TABLE_LIMITS.tables) throw new Error(`A campaign can have ${TABLE_LIMITS.tables} tables. Delete some first`);
      const t = cleanTable(p.table, { id: old?.id || `c:${uid()}` });
      if (old) Object.assign(old, t); else room.tables.push(t);
      sendGmLib(); save(room); ok(ack, { id: t.id });
    }));
    socket.on('tables:delete', gmOnly((p, ack) => {
      room.tables = room.tables.filter((x) => x.id !== p.id);
      sendGmLib(); save(room); ok(ack);
    }));
    socket.on('table:roll', gmOnly(async (p, ack) => {
      const own = room.tables;
      const t = own.find((x) => x.id === p.id) || builtinTable(str(p.id, 80));
      if (!t) throw new Error('No such table');
      const find = finder(own, builtinTables(t.system === 'any' ? campaignPack(room.settings) : t.system), builtinTables(campaignPack(room.settings)));
      const r = await rollTable(t, { roll: secureRoll, find });
      const nested = r.steps.length ? `\n${r.steps.map((x) => `  ${x.name} (${x.die} → ${x.total}): ${x.text}`).join('\n')}` : '';
      postMessage(room, {
        kind: 'text', from: me().name, color: me().color, isGM: true, visibility: p.show ? 'all' : 'gm', to: [],
        text: `🎲 ${t.name} (${r.die} → ${r.total})${p.show ? '' : ' · GM only'}\n${r.text}${nested}`,
      });
      ok(ack, { total: r.total, text: r.text });
    }));
    socket.on('npcs:save', gmOnly((p, ack) => {
      const old = p.id ? room.npcs.find((x) => x.id === p.id) : null;
      if (p.id && !old) throw new Error('That NPC has gone');
      if (!old && room.npcs.length >= NPC_LIMITS.npcs) throw new Error(`A campaign can keep ${NPC_LIMITS.npcs} NPCs. Delete some first`);
      const n = cleanNpc(p.npc, old?.id || uid());
      if (old) Object.assign(old, n); else room.npcs.push(n);
      sendGmLib(); save(room); ok(ack, { id: n.id });
    }));
    socket.on('npcs:delete', gmOnly((p, ack) => {
      room.npcs = room.npcs.filter((x) => x.id !== p.id);
      sendGmLib(); save(room); ok(ack);
    }));

    socket.on('chat:clear', gmOnly((p, ack) => {
      room.chat = [];
      for (const s of room.sockets) s.emit('chat:history', []);
      save(room); ok(ack);
    }));
  });

  function cleanMeta(m) {
    if (!m || typeof m !== 'object') return {};
    const out = {};
    if (m.check && typeof m.check === 'object') {
      const type = ['effect', 'raises', 'beat', 'pct', 'succ', 'dc', 'ladder', 'lf', 'under', 'tn', 'd20', 'fitd', 'resist', 'engage'].includes(m.check.type) ? m.check.type : null;
      if (type) out.check = { type, target: num(m.check.target, 8, -100, 1000) };
      if (type === 'lf') out.check.mode = m.check.mode === 'feelings' ? 'feelings' : 'lasers';
      if (type === 'pct' && ['regular', 'hard', 'extreme'].includes(m.check.need)) out.check.need = m.check.need;
    }
    if (m.cprDamage) out.cprDamage = true;
    if (['coc', 'yze'].includes(m.pushable)) out.pushable = m.pushable;
    if (m.pushed) out.pushed = true;
    if (m.improve && typeof m.improve === 'object' && typeof m.improve.sheet === 'string') out.improve = { sheet: m.improve.sheet.slice(0, 32), skill: str(m.improve.skill, 60) };
    if (typeof m.pushOf === 'string') out.pushOf = m.pushOf.slice(0, 32);
    if (m.initiative) out.initiative = true;
    if (m.sheetName) out.sheetName = str(m.sheetName, 60);
    if (m.note) out.note = str(m.note, 120);
    const outcome = cleanOutcome(m.outcome); // a game plugin's results table
    if (outcome) out.outcome = outcome;
    if (m.flavour && typeof m.flavour === 'object') {
      out.flavour = { name: str(m.flavour.name, 60), weapon: str(m.flavour.weapon, 60), skill: str(m.flavour.skill, 60), power: str(m.flavour.power, 60) };
    }
    return out;
  }


  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, HOST, () => {
      const port = server.address().port;
      log(`\n  Lantern VTT running on http://localhost:${port}`);
      log(`  Data folder: ${DATA_DIR}`);
      log(`  GM password: ${opts.gmPassword || process.env.GM_PASSWORD ? '(as configured)' : GM_PASSWORD}\n`);
      // On a Chromebook the container's address goes nowhere until the port is forwarded.
      if (onChromeOS()) log(chromeosHostingText(port) + '\n');
      resolve({
        port,
        dataDir: DATA_DIR,
        gmPassword: GM_PASSWORD,
        // open a .lantern file into a game (the desktop app does this when you host from one)
        importModule: (room, file, o) => importModule(room, file, o),
        deleteRoom: (id) => deleteRoom(id),
        // flush pending saves, then stop accepting and drop live connections
        close: () => new Promise((done) => {
          for (const room of rooms.values()) {
            if (room.saveTimer) {
              clearTimeout(room.saveTimer);
              try { fs.writeFileSync(path.join(ROOMS_DIR, `${room.id}.json`), JSON.stringify(persisted(room))); } catch {}
            }
          }
          addon?.stop?.();
          lights.stop();
          connectHub.stop();
          mqttBroker.stop();
          io.close();
          for (const c of sockets) c.destroy();
          server.close(() => done());
        }),
      });
    });
  });
}

// Run directly: `node server.js`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().then(async (srv) => {
    // `npm start -- --share` (or SHARE=1): also put the server online with a Cloudflare quick tunnel
    if (!process.argv.includes('--share') && !/^(1|true|yes)$/i.test(process.env.SHARE || '')) return;
    const { findCloudflared, downloadCloudflared, startTunnel } = await import('./tunnel.js');
    const binDir = path.join(srv.dataDir, 'bin');
    try {
      let bin = findCloudflared(binDir);
      if (!bin) { console.log('  Downloading Cloudflare\'s tunnel program (first time only)…'); bin = await downloadCloudflared(binDir); }
      console.log('  Asking Cloudflare for a link…');
      const t = await startTunnel(bin, srv.port);
      console.log(`\n  Shared online: ${t.url}\n  Anyone with this link can join as a player — only send it to your group.\n`);
      t.onExit(() => console.log('\n  The online link stopped working. Restart with --share for a new one.\n'));
      for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { t.stop(); process.exit(0); });
    } catch (e) {
      console.error(`  Couldn't share online: ${e.message}`);
    }
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
