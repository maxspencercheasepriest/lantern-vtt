// Lantern Connect: the GM's integrations window (Scene tab ▸ Connect…). Connections (Home Assistant, any web address,
// MQTT brokers) with their keys, requests that go out when things happen, incoming webhooks and MQTT topics, Lantern's
// own MQTT endpoint, .lantern-connect files, Send test and the log.
// The server side is connect.js; the format is shared/connect.js.
import { $, esc, store, call, toast, openWindow, getWindow, extButtons, runExt } from './util.js';
import { cleanBundle, bundleSummary } from '../../shared/connect.js';

let socket;
let state = { connections: [], requests: [], hooks: [], log: [], policy: { use: true, local: true } };
let meta = null;   // kinds, events, blanks… from connect:get
let tab = 'connections';
let edit = null;   // { what: 'connection' | 'request' | 'hook', draft }
let testOut = null;
let haList = {};   // connection id → { entities, services }
let cueList = [];  // the GM's cues and scenes, for the webhook editor's pickers
let sceneList = [];
let pending = null; // a .lantern-connect file waiting for Add: { bundle, summary, file }
let showKey = false;

/** The latest requests (for the cue editor's picker). */
export const connectRequests = () => state.requests;

export function initConnect(s) {
  socket = s;
  $('#connect-open')?.addEventListener('click', open);
  socket.on('connect:state', (st) => { state = { ...state, ...st }; render(); });
  socket.on('cues', (l) => { cueList = Array.isArray(l) ? l : []; });
  socket.on('scenes', (sc) => { if (sc?.list?.length) sceneList = sc.list; });
  socket.on('connect:log', (e) => {
    state.log = [...state.log, e].slice(-100);
    if (tab === 'log') render();
    if (!e.ok && e.dir === 'out' && !getWindow('connect')) toast(`Connect: ${e.name} failed (${e.error || e.status}). See Scene ▸ Connect… ▸ Log`, true);
  });
}

export async function open(which) {
  const w = openWindow('connect', { title: 'Lantern Connect', width: 720, height: 760 });
  if (!w.existed) {
    w.body.classList.add('cx-win');
    w.body.addEventListener('click', onClick);
    w.body.addEventListener('input', onInput);
    w.body.addEventListener('change', onInput);
    w.body.addEventListener('change', onFile);
  }
  if (typeof which === 'string') tab = which;
  try { const r = await call(socket, 'connect:get', {}); meta = r; state = { ...state, ...r }; } catch (e) { toast(e.message, true); return; }
  render();
}

const when = (t) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const connName = (id) => state.connections.find((c) => c.id === id)?.name || '(deleted)';
const hookUrl = (h) => `${location.origin}/api/connect/${encodeURIComponent(store.room)}/in/${h.id}`;
const subText = (s) => `${meta.events[s.type] || s.type}${s.field ? ` when ${s.field} ${meta.ops[s.op]}${s.value ? ` ${s.value}` : ''}` : ''}`;

function render() {
  const w = getWindow('connect');
  if (!w || !meta) return;
  const tabs = { connections: 'Connections', requests: 'Sending', hooks: 'Listening', log: 'Log' };
  const bad = state.log.filter((l) => !l.ok && Date.now() - l.at < 3600e3).length;
  w.body.innerHTML = `
    <nav class="cx-tabs">${Object.entries(tabs).map(([k, v]) => `<button class="btn small ${tab === k ? '' : 'ghost'}" data-tab="${k}">${v}${k === 'log' && bad ? ` <span class="cx-bad">${bad}</span>` : ''}</button>`).join('')}</nav>
    ${!state.policy?.use ? '<p class="cx-warn">Connect is switched off for you on this server.</p>' : ''}
    <div class="cx-body">${edit ? editor() : tab === 'connections' ? connections() : tab === 'requests' ? requests() : tab === 'hooks' ? hooks() : logView()}</div>`;
}

// ---------- lists ----------
function connections() {
  return `
    <p>A connection is something Lantern talks to: your Home Assistant, or any web address that takes JSON. Its key is kept on the server, locked, and never shown again.${state.policy?.local ? '' : ' <b>On this server, addresses must be on the internet</b> (for Home Assistant: Home Assistant Link, or a tunnel of your own).'}</p>
    <ul class="cx-list">${state.connections.map((c) => `<li>
      <div><b>${esc(c.name)}</b> <span class="muted small">${esc(meta.kinds[c.kind]?.label || c.kind)}</span><br><code class="small">${esc(c.url)}</code>
        <span class="small ${c.hasSecret || c.auth === 'none' ? 'muted' : 'cx-warnt'}">${c.auth === 'none' ? 'no key' : c.hasSecret ? `🔒 ${c.kind === 'mqtt' ? 'password' : 'key'} saved` : `no ${c.kind === 'mqtt' ? 'password' : 'key'} yet`}</span>${linkChip(c)}
        ${c.kind === 'mqtt' && c.topics?.length ? `<br><span class="small">Listening to: ${c.topics.map((t) => `<code>${esc(t)}</code>`).join(' ')}</span>` : ''}</div>
      <div class="row"><button class="btn small ghost" data-edit-conn="${c.id}">Edit</button><button class="iconbtn" data-del-conn="${c.id}" title="Delete (and its requests)">✕</button></div></li>`).join('') || '<li class="muted">None yet.</li>'}</ul>
    <div class="row wrap">${Object.entries(meta.kinds).map(([k, v]) => `<button class="btn small" data-new-conn="${k}">＋ ${esc(v.label)}</button>`).join('')}</div>
    ${filesBox()}
    <details class="cx-help"><summary>Home Assistant: how to set it up</summary>
      <ol class="small">
        <li>In Home Assistant, it's safest to make a user just for Lantern (Settings ▸ People), so the key can only do what that user can.</li>
        <li>Log in as that user, open your profile (bottom left) ▸ Security ▸ <b>Long-lived access tokens</b> ▸ Create token, and copy it.</li>
        <li>Here: ＋ Home Assistant, paste the address you open Home Assistant at and the token.</li>
        <li>In Sending, pick a ready-made request (every roll as an HA event, scenes following the map, crits flashing a light) or make your own.</li>
      </ol>
      <p class="small">Lantern runs on the computer hosting the game, so that computer must reach Home Assistant. On the same home network, use the local address. From a shared server, Home Assistant needs an address on the internet. Locks and alarms are hidden unless you allow them per connection.</p>
    </details>`;
}

const LINK = { connected: ['🟢', 'connected'], connecting: ['🟡', 'connecting…'], error: ['🔴', ''] };
function linkChip(c) {
  const l = state.links?.[c.id];
  if (c.kind !== 'mqtt' || !l) return '';
  const [dot, word] = LINK[l.state] || LINK.error;
  return ` <span class="small cx-link ${l.state}">${dot} ${esc(l.error || word)}</span>`;
}

function filesBox() {
  const ctx = extCtx();
  return `<h4>Files and templates</h4>
    ${pending ? `<div class="cx-test good"><b>Add “${esc(pending.bundle.name)}”?</b><div class="small">${esc(pending.summary.text)}.</div>
      ${pending.bundle.about ? `<p class="small">${esc(pending.bundle.about)}</p>` : ''}
      ${pending.summary.addresses.length ? `<div class="small">It talks to: ${pending.summary.addresses.map((a) => `<code>${esc(a)}</code>`).join(' ')}</div>` : ''}
      <p class="small muted">No keys come with it: type your own in each connection afterwards. Webhooks get new addresses.</p>
      <div class="row"><button class="btn small" data-import-go>Add it</button><button class="btn small ghost" data-import-cancel>Cancel</button></div></div>` : ''}
    <div class="row wrap"><button class="btn small ghost" data-export title="Connections, requests and webhooks, without keys or webhook addresses">⤓ Save everything as a file</button>
      <label class="btn small ghost">Open a Connect file…<input type="file" accept=".lantern-connect,.json,application/json" data-import hidden></label>
      ${extButtons('connect', ctx, 'btn small ghost')}</div>
    <p class="small muted">A <code>.lantern-connect</code> file holds a setup to share or keep: never keys, passwords or webhook addresses.</p>`;
}
const extCtx = () => ({ socket, room: store.room, bundle: async (o = {}) => (await call(socket, 'connect:export', o)).bundle });

function download(bundle) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }));
  a.download = `${(bundle.name || 'connect').replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'connect'}.lantern-connect`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function onFile(e) {
  const t = e.target;
  if (!t.matches?.('[data-import]') || !t.files?.[0]) return;
  try {
    const f = t.files[0];
    if (f.size > 200 * 1024) throw new Error('That file is too big for a Connect file');
    const bundle = cleanBundle(await f.text());
    pending = { bundle, summary: bundleSummary(bundle) };
  } catch (x) { err(x); }
  t.value = '';
  render();
}

function requests() {
  if (!state.connections.length) return '<p>Add a connection first (Connections tab).</p>';
  return `
    <p>Requests go out when something happens at the table (a roll, a scene change, combat), from a cue, or with Send test. Blanks like <code>{{roll.total}}</code> are filled in from what happened.</p>
    <ul class="cx-list">${state.requests.map((r) => `<li>
      <div><label class="small"><input type="checkbox" data-toggle-req="${r.id}" ${r.enabled ? 'checked' : ''}> <b>${esc(r.name)}</b></label>
        <span class="muted small">${esc(connName(r.connection))} · ${r.method} ${esc(r.path || '/')}</span><br>
        <span class="small">${r.on.length ? r.on.map((s) => esc(subText(s))).join('; ') : '<span class="muted">Only from cues and tests</span>'}</span></div>
      <div class="row"><button class="btn small ghost" data-test-req="${r.id}">Send test</button><button class="btn small ghost" data-edit-req="${r.id}">Edit</button><button class="iconbtn" data-export-req="${r.id}" title="Save this request (and its connection) as a file">⤓</button><button class="iconbtn" data-del-req="${r.id}" title="Delete">✕</button></div></li>`).join('') || '<li class="muted">None yet.</li>'}</ul>
    ${testOut ? testView() : ''}
    <div class="row wrap"><button class="btn small" data-new-req>＋ New request</button></div>
    <h4>Ready-made</h4>
    <ul class="cx-list cx-tpl">${meta.templates.map((t) => `<li><div><b>${esc(t.name)}</b> <span class="muted small">${esc(meta.kinds[t.kind].label)}</span><br><span class="small">${esc(t.about)}</span></div>
      <button class="btn small" data-tpl="${t.id}" ${state.connections.some((c) => c.kind === t.kind) ? '' : `disabled title="Add a ${esc(meta.kinds[t.kind].label)} connection first"`}>Use</button></li>`).join('')}</ul>`;
}

function hooks() {
  return `
    <p>An incoming webhook is a secret address that other things (Home Assistant, a doorbell button, Node-RED) call with JSON to make something happen here. Keep the address secret: anyone with it can call it.</p>
    <ul class="cx-list">${state.hooks.map((h) => `<li>
      <div><label class="small"><input type="checkbox" data-toggle-hook="${h.id}" ${h.enabled ? 'checked' : ''}> <b>${esc(h.name)}</b></label> <span class="muted small">${esc(meta.hookActions[h.action.kind])}</span><br>
        <code class="small cx-url">${esc(hookUrl(h))}</code></div>
      <div class="row"><button class="btn small ghost" data-copy="${esc(hookUrl(h))}">Copy</button><button class="btn small ghost" data-edit-hook="${h.id}">Edit</button>
        <button class="btn small ghost" data-addr-hook="${h.id}" title="The old address stops working">New address</button><button class="iconbtn" data-del-hook="${h.id}" title="Delete">✕</button></div></li>`).join('') || '<li class="muted">None yet.</li>'}</ul>
    <div class="row wrap"><button class="btn small" data-new-hook>＋ New webhook</button></div>
    ${mqttListening()}
    <details class="cx-help"><summary>Calling it from Home Assistant</summary>
      <p class="small">Add a <b>RESTful Command</b> in Home Assistant's configuration with this address, method POST and a JSON payload, then call it from an automation (a motion sensor, a button by the table). Whatever JSON you send can go into the chat line as <code>{{data.something}}</code>, and requests and cues can listen for “One of your incoming webhooks is called”.</p>
      <pre class="small">rest_command:
  lantern_doorbell:
    url: "${esc(state.hooks[0] ? hookUrl(state.hooks[0]) : 'the address above')}"
    method: POST
    content_type: "application/json"
    payload: '{"who": "the front door"}'</pre>
    </details>`;
}

function mqttListening() {
  const mq = state.connections.filter((c) => c.kind === 'mqtt');
  const b = state.broker || {};
  const secure = location.protocol === 'https:';
  const host = location.hostname;
  const addr = `${secure ? 'wss' : 'ws'}://${location.host}/mqtt`;
  const local = /^(localhost|127\.|\[::1\])/.test(host);
  const t = (s) => `lantern/${store.room}/${s}`;
  return `<h4>MQTT</h4>
    <p class="small">Messages on the topics your MQTT connections listen to arrive here too (set the topics in Connections). Requests and logic flows can act on them (“A message arrives on an MQTT topic you listen to”, and the logic editor's <b>Webhook or MQTT</b> trigger).</p>
    ${mq.length ? `<ul class="cx-list">${mq.map((c) => `<li><div><b>${esc(c.name)}</b>${linkChip(c)}<br><span class="small">${c.topics?.length ? c.topics.map((x) => `<code>${esc(x)}</code>`).join(' ') : '<span class="muted">Not listening to any topic</span>'}</span></div>
      <button class="btn small ghost" data-edit-conn="${c.id}">Topics…</button></li>`).join('')}</ul>` : ''}
    <div class="cx-broker">
      <label class="small"><input type="checkbox" data-broker ${b.on ? 'checked' : ''}> <b>Lantern's own MQTT for this game</b>: your Home Assistant (or Node-RED) signs in to Lantern, so nothing at home has to be reachable from here.</label>
      ${b.on ? `<table class="cx-kv small">
        <tr><td>Address</td><td><code>${esc(addr)}</code> <button class="btn small ghost" data-copy="${esc(addr)}">Copy</button></td></tr>
        <tr><td>Broker</td><td><code>${esc(host)}</code>, port <code>${esc(location.port || (secure ? '443' : '80'))}</code>, websockets, path <code>/mqtt</code>${secure ? ', TLS on' : ''}</td></tr>
        <tr><td>User name</td><td><code>${esc(store.room)}</code></td></tr>
        <tr><td>Password</td><td><code>${showKey ? esc(b.key) : '••••••••••••'}</code> <button class="btn small ghost" data-show-key>${showKey ? 'Hide' : 'Show'}</button> <button class="btn small ghost" data-copy="${esc(b.key || '')}">Copy</button> <button class="btn small ghost" data-broker-fresh title="Everyone signed in is signed out">New password</button></td></tr>
        <tr><td>Lantern sends</td><td><code>${esc(t('roll'))}</code>, <code>${esc(t('scene'))}</code>, <code>${esc(t('combat'))}</code>… (one topic per event type, as JSON; scene and combat are retained)</td></tr>
        <tr><td>You send</td><td><code>${esc(t('in/'))}<i>anything</i></code>, e.g. <code>${esc(t('in/doorbell'))}</code></td></tr>
        <tr><td>Signed in now</td><td>${b.clients || 0}</td></tr></table>
      ${local ? '<p class="small cx-warnt">This page is open at this computer’s own address: from another device, use this computer’s network address instead of localhost.</p>' : ''}
      <details class="cx-help"><summary>Home Assistant: signing in to Lantern</summary><ol class="small">
        <li>Home Assistant can use one MQTT broker. If yours already has one (Mosquitto), use a Home Assistant connection or Node-RED instead.</li>
        <li>Turn on <b>Advanced mode</b> on your Home Assistant profile page, then Settings ▸ Devices &amp; services ▸ Add integration ▸ <b>MQTT</b>.</li>
        <li>Broker <code>${esc(host)}</code>, port <code>${esc(location.port || (secure ? '443' : '80'))}</code>, the user name and password above. Under Advanced options: transport <b>websockets</b>, WebSocket path <code>/mqtt</code>${secure ? ', and TLS (broker certificate validation: Auto)' : ''}.</li>
        <li>In an automation, trigger on <b>MQTT</b> with topic <code>${esc(t('roll'))}</code> (the roll is in <code>trigger.payload_json</code>), or call <b>MQTT: Publish</b> to <code>${esc(t('in/doorbell'))}</code> to tell the game something.</li>
      </ol></details>` : ''}
    </div>`;
}

function logView() {
  const rows = [...state.log].reverse();
  return `
    <div class="row wrap"><span class="muted small">The last ${rows.length} sends and arrivals (kept a week, keys never shown).</span><button class="btn small ghost" data-clear-log>Clear</button></div>
    <table class="cx-log"><thead><tr><th></th><th>When</th><th>What</th><th>Why</th><th>Result</th></tr></thead><tbody>
    ${rows.map((l) => `<tr class="${l.ok ? '' : 'bad'}"><td>${l.dir === 'in' ? '⬇' : '⬆'}</td><td class="small">${esc(when(l.at))}</td><td>${esc(l.name)}</td><td class="small">${esc(l.why || '')}</td>
      <td class="small">${l.ok ? `✓ ${l.status || ''}${l.ms != null ? ` · ${l.ms} ms` : ''}` : `✕ ${esc(l.error || `answered ${l.status}`)}`}${l.answer ? `<div class="muted cx-ans">${esc(l.answer)}</div>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nothing yet.</td></tr>'}
    </tbody></table>`;
}

function testView() {
  const t = testOut;
  return `<div class="cx-test ${t.ok ? 'good' : 'bad'}"><b>${t.ok ? (t.sent?.method === 'PUBLISH' ? '✓ Published' : `✓ It worked: ${t.status}`) : `✕ ${esc(t.error || `It answered ${t.status}`)}`}</b>${t.ms != null ? ` <span class="muted small">${t.ms} ms</span>` : ''}
    ${t.sent ? `<div class="small">Sent: <code>${esc(t.sent.method)} ${esc(t.sent.url)}</code></div>${t.sent.body ? `<pre class="small">${esc(t.sent.body)}</pre>` : ''}` : ''}
    ${t.answer ? `<div class="small">Answer:</div><pre class="small">${esc(t.answer)}</pre>` : ''}
    <button class="btn small ghost" data-close-test>Close</button></div>`;
}

// ---------- editors ----------
function editor() {
  const d = edit.draft;
  if (edit.what === 'connection') {
    const k = meta.kinds[d.kind];
    return `<h4>${d.id ? 'Edit' : 'New'} ${esc(k.label)} connection</h4>
      <p class="small muted">${esc(k.blurb)}</p>
      <label>Name <input data-f="name" value="${esc(d.name)}" maxlength="60"></label>
      <label>Address <input data-f="url" value="${esc(d.url)}" placeholder="${esc(k.url)}"></label>
      ${d.kind === 'web' ? `<label>Key <select data-f="auth">${Object.entries(meta.auths).map(([a, l]) => `<option value="${a}" ${a === d.auth ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        ${d.auth === 'header' ? `<label>Header name <input data-f="header" value="${esc(d.header || 'X-Api-Key')}"></label>` : ''}` : ''}
      ${d.kind === 'mqtt' ? `<label>Sign in <select data-f="auth">${['user', 'none'].map((a) => `<option value="${a}" ${a === d.auth ? 'selected' : ''}>${esc(meta.auths[a])}</option>`).join('')}</select></label>
        ${d.auth === 'user' ? `<label>User name <input data-f="user" value="${esc(d.user || '')}" maxlength="100" autocomplete="off"></label>` : ''}` : ''}
      ${d.auth !== 'none' ? `<label>${d.kind === 'ha' ? 'Long-lived access token' : d.kind === 'mqtt' ? 'Password' : 'Key'} <input data-f="secret" type="password" autocomplete="off" placeholder="${d.hasSecret ? '🔒 saved: leave empty to keep it' : 'paste it here'}"></label>` : ''}
      ${d.kind === 'mqtt' ? `<label>Listen to these topics <span class="muted small">(one a line, up to 5; + and # work, e.g. home/doorbell/#)</span><textarea data-f="topics" rows="3" spellcheck="false">${esc(Array.isArray(d.topics) ? d.topics.join('\n') : d.topics || '')}</textarea></label>
        <p class="small muted">mqtts:// (port 8883) and wss:// keep the password safe on the way; mqtt:// and ws:// don't.</p>` : ''}
      ${d.kind === 'ha' ? `<label class="small"><input type="checkbox" data-f="allowLocks" ${d.allowLocks ? 'checked' : ''}> Allow locks and alarms (Home Assistant advises against unlocking doors from automations)</label>` : ''}
      <div class="row wrap"><button class="btn" data-save>Save</button><button class="btn ghost" data-cancel>Cancel</button></div>`;
  }
  if (edit.what === 'request') {
    const conn = state.connections.find((c) => c.id === d.connection) || state.connections[0];
    const types = Object.entries(meta.events);
    const blanks = [...meta.blanks.any, ...new Set(d.on.flatMap((s) => meta.blanks[s.type] || []))];
    const ha = haList[conn?.id] || {};
    return `<h4>${d.id ? 'Edit' : 'New'} request</h4>
      <label>Name <input data-f="name" value="${esc(d.name)}" maxlength="60"></label>
      <label>Connection <select data-f="connection">${state.connections.map((c) => `<option value="${c.id}" ${c.id === conn?.id ? 'selected' : ''}>${esc(c.name)} (${esc(c.url)})</option>`).join('')}</select></label>
      ${conn?.kind === 'mqtt' ? `<label>Topic <input data-f="path" value="${esc(d.path)}" placeholder="lantern/{{game}}/roll" class="cx-path"></label>
        <label class="small"><input type="checkbox" data-f="retain" ${d.retain ? 'checked' : ''}> Retained (the broker keeps the last one for anyone who listens later)</label>`
    : `<div class="row wrap"><select data-f="method">${meta.methods.map((m) => `<option ${m === d.method ? 'selected' : ''}>${m}</option>`).join('')}</select>
        <input data-f="path" value="${esc(d.path)}" placeholder="/api/events/lantern_roll" class="cx-path"></div>`}
      ${conn?.kind === 'ha' ? `<div class="cx-ha"><span class="small">Home Assistant:</span>
        <button class="btn small ghost" data-ha="services">Pick a service…</button><button class="btn small ghost" data-ha="states">Pick a light or scene…</button>
        ${ha.services ? `<select data-ha-pick="service"><option value="">Service…</option>${ha.services.map((s) => `<option value="${esc(s.id)}">${esc(s.id)}</option>`).join('')}</select>` : ''}
        ${ha.entities ? `<select data-ha-pick="entity"><option value="">Entity…</option>${ha.entities.map((e) => `<option value="${esc(e.id)}">${esc(e.name ? `${e.name} (${e.id})` : e.id)}</option>`).join('')}</select>` : ''}</div>` : ''}
      ${conn?.kind === 'mqtt' || d.method !== 'GET' ? `<label>${conn?.kind === 'mqtt' ? 'Message <span class="muted small">(JSON, or plain text like ON; empty = the whole event)</span>' : 'JSON body <span class="muted small">(empty = the whole event)</span>'}<textarea data-f="body" rows="7" spellcheck="false" class="cx-body-in">${esc(d.body)}</textarea></label>
        <div class="cx-blanks small">Blanks: ${blanks.map((b) => `<button class="chip" data-blank="${esc(b)}">{{${esc(b)}}}</button>`).join(' ')}</div>` : ''}
      <h4>When to send it</h4>
      <ul class="cx-subs">${d.on.map((s, i) => `<li data-i="${i}">
        <select data-s="type">${types.map(([t, l]) => `<option value="${t}" ${t === s.type ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        <select data-s="field"><option value="">every time</option>${(meta.blanks[s.type] || []).map((b) => `<option ${b === s.field ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>
        ${s.field ? `<select data-s="op">${Object.entries(meta.ops).filter(([o]) => o !== 'any').map(([o, l]) => `<option value="${o}" ${o === s.op ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
          ${['yes', 'no'].includes(s.op) ? '' : `<input data-s="value" value="${esc(s.value)}" class="cx-val">`}` : ''}
        <button class="iconbtn" data-del-sub="${i}">✕</button></li>`).join('') || '<li class="muted small">Never by itself: only from cues and Send test.</li>'}</ul>
      <button class="btn small ghost" data-add-sub>＋ When…</button>
      <p class="small muted">Only what every player can see is sent: no secret rolls or whispers.</p>
      ${testOut ? testView() : ''}
      <div class="row wrap"><button class="btn" data-save>Save</button><button class="btn ghost" data-test-draft>Send test</button><button class="btn ghost" data-cancel>Cancel</button></div>`;
  }
  const cues = cueList;
  return `<h4>${d.id ? 'Edit' : 'New'} incoming webhook</h4>
    <label>Name <input data-f="name" value="${esc(d.name)}" maxlength="60" placeholder="Doorbell"></label>
    <label>When it's called <select data-f="kind">${Object.entries(meta.hookActions).map(([k, l]) => `<option value="${k}" ${k === d.action.kind ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    ${['chat', 'gmchat'].includes(d.action.kind) ? `<label>Chat line <input data-f="text" value="${esc(d.action.text)}" placeholder="{{hook}}: {{data.who}} is at the door"></label>` : ''}
    ${d.action.kind === 'cue' ? `<label>Cue <select data-f="ref">${cues.map((c) => `<option value="${esc(c.id)}" ${c.id === d.action.ref ? 'selected' : ''}>${esc(c.name)}</option>`).join('') || '<option value="">Make a cue in the Audio tab first</option>'}</select></label>` : ''}
    ${d.action.kind === 'handout' ? `<label>Handout <input data-f="ref" value="${esc(d.action.ref)}" placeholder="The handout's name"></label>` : ''}
    ${d.action.kind === 'scene' ? `<label>Scene <select data-f="ref">${sceneList.map((s) => `<option value="${esc(s.id)}" ${s.id === d.action.ref ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>` : ''}
    <div class="row wrap"><button class="btn" data-save>Save</button><button class="btn ghost" data-cancel>Cancel</button></div>`;
}

// ---------- events ----------
const err = (e) => toast(e.message, true);
async function onClick(e) {
  const b = e.target.closest('button, [data-copy]');
  if (!b) return;
  const d = b.dataset;
  try {
    if (d.tab) { tab = d.tab; edit = null; testOut = null; }
    else if (d.newConn) { const k = meta.kinds[d.newConn]; edit = { what: 'connection', draft: { kind: d.newConn, name: k.label, url: k.url, auth: k.auth, header: '', allowLocks: false } }; }
    else if (d.editConn) edit = { what: 'connection', draft: { ...state.connections.find((c) => c.id === d.editConn) } };
    else if (d.delConn) { if (!confirm('Delete this connection and every request that uses it?')) return; await call(socket, 'connect:connection:delete', { id: d.delConn }); }
    else if (d.newReq !== undefined && b.hasAttribute('data-new-req')) edit = { what: 'request', draft: { name: '', connection: state.connections[0]?.id, method: 'POST', path: '', body: '', on: [{ type: 'roll', field: '', op: 'any', value: '' }] } };
    else if (d.editReq) edit = { what: 'request', draft: structuredClone(state.requests.find((r) => r.id === d.editReq)) };
    else if (d.delReq) { if (!confirm('Delete this request?')) return; await call(socket, 'connect:request:delete', { id: d.delReq }); }
    else if (d.testReq) { b.disabled = true; testOut = await call(socket, 'connect:test', { id: d.testReq }); }
    else if (d.tpl) {
      const t = meta.templates.find((x) => x.id === d.tpl);
      edit = { what: 'request', draft: { ...structuredClone(t.request), connection: state.connections.find((c) => c.kind === t.kind)?.id } };
    }
    else if (b.hasAttribute('data-new-hook')) edit = { what: 'hook', draft: { name: '', enabled: true, action: { kind: 'chat', text: '{{hook}}: {{data}}', ref: '' } } };
    else if (d.editHook) edit = { what: 'hook', draft: structuredClone(state.hooks.find((h) => h.id === d.editHook)) };
    else if (d.delHook) { if (!confirm('Delete this webhook? Its address stops working.')) return; await call(socket, 'connect:hook:delete', { id: d.delHook }); }
    else if (d.addrHook) { if (!confirm('Make a new address? The old one stops working.')) return; await call(socket, 'connect:hook:address', { id: d.addrHook }); }
    else if (d.copy) { await navigator.clipboard.writeText(d.copy); toast('Copied'); return; }
    else if (d.ext) { await runExt(b, extCtx()); return; }
    else if (b.hasAttribute('data-export')) { download((await call(socket, 'connect:export', { name: `${store.room} Connect` })).bundle); return; }
    else if (d.exportReq) { const r = state.requests.find((x) => x.id === d.exportReq); download((await call(socket, 'connect:export', { requests: [d.exportReq], name: r?.name })).bundle); return; }
    else if (b.hasAttribute('data-import-go')) { const r = await call(socket, 'connect:import', { bundle: pending.bundle }); pending = null; toast(`Added: ${r.summary}.${r.needKeys.length ? ` Type the key for ${r.needKeys.join(', ')} in Connections.` : ''}`); }
    else if (b.hasAttribute('data-import-cancel')) pending = null;
    else if (b.hasAttribute('data-show-key')) showKey = !showKey;
    else if (b.hasAttribute('data-broker-fresh')) { if (!confirm('Make a new password? Everything signed in with the old one is signed out.')) return; await call(socket, 'connect:broker', { fresh: true }); }
    else if (b.hasAttribute('data-clear-log')) await call(socket, 'connect:log:clear', {});
    else if (b.hasAttribute('data-close-test')) testOut = null;
    else if (b.hasAttribute('data-cancel')) { edit = null; testOut = null; }
    else if (b.hasAttribute('data-save')) await save();
    else if (b.hasAttribute('data-test-draft')) { b.disabled = true; testOut = await call(socket, 'connect:test', { request: edit.draft }); }
    else if (b.hasAttribute('data-add-sub')) edit.draft.on.push({ type: 'roll', field: '', op: 'any', value: '' });
    else if (d.delSub !== undefined) edit.draft.on.splice(+d.delSub, 1);
    else if (d.blank) { insertAt($('.cx-body-in'), `{{${d.blank}}}`); return; }
    else if (d.ha) {
      b.disabled = true;
      const r = await call(socket, 'connect:ha', { connection: edit.draft.connection, what: d.ha });
      haList[edit.draft.connection] = { ...haList[edit.draft.connection], ...r };
    } else return;
  } catch (x) { err(x); }
  render();
}

function insertAt(ta, text) {
  if (!ta) return;
  const s = ta.selectionStart ?? ta.value.length;
  ta.value = ta.value.slice(0, s) + text + ta.value.slice(ta.selectionEnd ?? s);
  ta.focus(); ta.selectionStart = ta.selectionEnd = s + text.length;
  edit.draft.body = ta.value;
}

function onInput(e) {
  const t = e.target;
  if (t.dataset.toggleReq && e.type === 'change') {
    const r = state.requests.find((x) => x.id === t.dataset.toggleReq);
    call(socket, 'connect:request:save', { request: { ...r, enabled: t.checked } }).catch(err);
    return;
  }
  if (t.hasAttribute?.('data-broker') && e.type === 'change') {
    call(socket, 'connect:broker', { on: t.checked }).catch(err);
    return;
  }
  if (t.dataset.toggleHook && e.type === 'change') {
    const h = state.hooks.find((x) => x.id === t.dataset.toggleHook);
    call(socket, 'connect:hook:save', { hook: { ...h, enabled: t.checked } }).catch(err);
    return;
  }
  if (!edit) return;
  const d = edit.draft;
  if (t.dataset.haPick && e.type === 'change' && t.value) {
    if (t.dataset.haPick === 'service') { const [dom, svc] = t.value.split('.'); d.path = `/api/services/${dom}/${svc}`; d.method = 'POST'; if (!d.body.trim()) d.body = '{ "entity_id": "" }'; }
    else if (/"entity_id"\s*:\s*"[^"]*"/.test(d.body)) d.body = d.body.replace(/"entity_id"\s*:\s*"[^"]*"/, `"entity_id": "${t.value}"`);
    else d.body = `{ "entity_id": "${t.value}" }`;
    render(); return;
  }
  const f = t.dataset.f;
  if (f) {
    const v = t.type === 'checkbox' ? t.checked : t.value;
    if (edit.what === 'hook' && ['kind', 'text', 'ref'].includes(f)) {
      d.action[f] = v;
      if (f === 'kind') { d.action.ref = ''; render(); }
      return;
    }
    d[f] = v;
    if (['method', 'connection', 'auth', 'kind'].includes(f) && e.type === 'change') render();
    return;
  }
  const s = t.dataset.s;
  const li = t.closest('[data-i]');
  if (s && li) {
    const sub = d.on[+li.dataset.i];
    sub[s] = t.value;
    if (s === 'type') { sub.field = ''; sub.op = 'any'; sub.value = ''; }
    if (s === 'field') sub.op = t.value ? 'eq' : 'any';
    if (e.type === 'change' && s !== 'value') render();
  }
}

async function save() {
  const d = edit.draft;
  if (edit.what === 'connection') {
    const secret = $('.cx-win [data-f=secret]')?.value || '';
    await call(socket, 'connect:connection:save', { connection: d, secret });
    toast('Saved');
  } else if (edit.what === 'request') {
    await call(socket, 'connect:request:save', { request: d });
  } else {
    if (d.action.kind === 'cue' && !d.action.ref) d.action.ref = cueList[0]?.id || '';
    if (d.action.kind === 'scene' && !d.action.ref) d.action.ref = sceneList[0]?.id || '';
    await call(socket, 'connect:hook:save', { hook: d });
  }
  edit = null; testOut = null;
}

