// Lantern VTT desktop shell: a launcher to host or join a game, the table window,
// a Bluetooth picker for GoDice, and local storage for settings and campaigns.
import { app, BrowserWindow, ipcMain, Menu, shell, dialog, net, systemPreferences, screen } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { startServer, listCampaigns, binCampaign } from '../server.js';
import { readModuleHead } from '../modulefile.js';
import { toOrigin } from '../shared/address.js';
import { findCloudflared, downloadCloudflared, startTunnel, isTailscaleIp } from '../tunnel.js';
import { onChromeOS, isCrostiniIp, chromeosHosting } from '../shared/chromeos.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isMac = process.platform === 'darwin';
const USER_DATA = app.getPath('userData');
const SETTINGS_FILE = path.join(USER_DATA, 'settings.json');
const DATA_DIR = path.join(USER_DATA, 'campaigns');
const VENDOR_DIR = path.join(USER_DATA, 'vendor');
const GODICE_FILE = path.join(VENDOR_DIR, 'godice.js');
const GODICE_URL = 'https://raw.githubusercontent.com/ParticulaCode/GoDiceJavaScriptAPI/main/godice.js';

// Web Bluetooth (GoDice) is on by default in Chromium on Windows/macOS but behind this flag on Linux;
// setting it everywhere keeps behaviour the same across platforms.
app.commandLine.appendSwitch('enable-experimental-web-platform-features');
// Let Windows complete Bluetooth pairing when a die asks for it, instead of dropping the link.
app.commandLine.appendSwitch('enable-features', 'WebBluetoothConfirmPairingSupport');

// ---------- settings ----------
function loadSettings() {
  try { return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')); } catch { return {}; }
}
let settings = {
  name: '', room: 'campaign', port: 3000, gmPassword: '', joinAddress: '', recent: [], mode: 'host',
  ...loadSettings(),
};
function saveSettings() {
  fs.mkdirSync(USER_DATA, { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
}

// Web Bluetooth only works on secure pages. Pages from servers we've joined over plain
// http are marked trustworthy here — this has to happen before the app is ready, which is
// why joining a brand-new address restarts the app once.
const STARTUP_TRUSTED = [...new Set((settings.recent || []).map(toOrigin).filter(Boolean))];
if (STARTUP_TRUSTED.length) {
  app.commandLine.appendSwitch('unsafely-treat-insecure-origin-as-secure', STARTUP_TRUSTED.join(','));
}

// ---------- windows ----------
let launcherWin = null;
let tableWin = null;
let hosted = null; // { port, close }
let pickerWin = null;
let bluetoothCallback = null;
const icon = path.join(__dirname, 'icon.png');

function openLauncher() {
  if (launcherWin) return launcherWin.focus();
  launcherWin = new BrowserWindow({
    width: 1040, height: 760, resizable: true, minWidth: 480, minHeight: 600,
    title: 'Lantern VTT', backgroundColor: '#121214', icon, show: false,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'launcher-preload.cjs') },
  });
  launcherWin.setMenu(null);
  if (isMac) Menu.setApplicationMenu(launcherMenu());
  launcherWin.loadFile(path.join(__dirname, 'launcher.html'));
  launcherWin.once('ready-to-show', () => launcherWin.show());
  launcherWin.on('closed', () => { launcherWin = null; });
}

// ---------- opening a .lantern module: double-clicked, dropped on the app, or picked in the launcher ----------
let pendingModule = null; // { file, title, ruleset, room }
const slug = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '') || 'module';
const moduleArg = (argv) => argv.slice(1).find((a) => /\.lantern$/i.test(a) && fs.existsSync(a));
async function moduleOpened(file) {
  let meta;
  try { meta = await readModuleHead(file); } catch (e) {
    if (app.isReady()) dialog.showMessageBox(launcherWin || tableWin, { type: 'warning', message: "That file didn't open", detail: e.message });
    return null;
  }
  const title = String(meta.title || path.basename(file, path.extname(file))).slice(0, 80);
  pendingModule = { file, title, ruleset: /^[a-z0-9]{2,12}$/.test(meta.ruleset || '') ? meta.ruleset : '', room: slug(title) };
  if (!app.isReady()) return pendingModule; // the launcher asks for it when it opens
  if (tableWin) {
    dialog.showMessageBox(tableWin, { type: 'info', message: `${title} is ready to open`, detail: 'Close this table to go back to the launcher, then press Start hosting to make a new campaign from it.' });
  } else if (launcherWin) {
    launcherWin.webContents.send('launcher:module', pendingModule);
    launcherWin.focus();
  } else openLauncher();
  return pendingModule;
}
// macOS hands files over this way (also before the app is ready); Windows and Linux put them on the command line
app.on('open-file', (e, file) => { e.preventDefault(); moduleOpened(file); });
{
  const first = moduleArg(process.argv);
  if (first) moduleOpened(first);
  // a second copy started with a .lantern file passes it to this one and closes; one started without carries on
  app.requestSingleInstanceLock();
  app.on('second-instance', (e, argv) => { const f = moduleArg(argv); if (f) moduleOpened(f); });
  if (first && !app.hasSingleInstanceLock()) app.quit();
}

let currentAutoJoin = null;
function openTable(origin, autoJoin) {
  currentAutoJoin = autoJoin;
  const url = new URL(origin);
  url.searchParams.set('room', autoJoin.room);
  tableWin = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600,
    title: 'Lantern VTT', backgroundColor: '#121214', icon, show: false,
    webPreferences: {
      preload: path.join(__dirname, 'table-preload.cjs'),
      backgroundThrottling: false, // keep dice reconnecting and video running when the window isn't in front
    },
  });
  tableWin.maximize();
  tableWin.setMenu(tableMenu());
  if (isMac) Menu.setApplicationMenu(tableMenu()); // macOS has one menu bar for the whole app
  tableWin.loadURL(url.toString());
  tableWin.once('ready-to-show', () => tableWin.show());

  tableWin.webContents.on('did-fail-load', (e, code, desc, failedUrl, isMainFrame) => {
    if (!isMainFrame) return;
    dialog.showMessageBox(tableWin, {
      type: 'error', title: "Couldn't reach the table",
      message: `Couldn't connect to ${origin}`,
      detail: `${desc}\n\nCheck the address and port, that the GM is hosting, and that their router forwards the port to their PC.`,
    }).then(() => tableWin?.close());
  });

  // links open in the real browser
  tableWin.webContents.setWindowOpenHandler(({ url: u }) => { shell.openExternal(u); return { action: 'deny' }; });

  // GoDice: Electron has no built-in Bluetooth chooser, so we show our own
  tableWin.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    bluetoothCallback = callback;
    if (!pickerWin) openPicker();
    pickerWin.webContents.send('devices', devices.map((d) => ({ id: d.deviceId, name: d.deviceName || 'Unknown device' })));
  });
  // camera and microphone for video calls; on macOS also ask the system the first time
  tableWin.webContents.session.setPermissionRequestHandler(async (wc, permission, callback, details) => {
    if (permission === 'media') {
      if (isMac) {
        const kinds = details.mediaTypes?.length ? details.mediaTypes : ['video', 'audio'];
        for (const k of kinds) {
          const what = k === 'video' ? 'camera' : 'microphone';
          if (systemPreferences.getMediaAccessStatus(what) !== 'granted') {
            const okd = await systemPreferences.askForMediaAccess(what).catch(() => false);
            if (!okd && what === 'camera' && kinds.length > 1) continue; // sound-only is still useful
            if (!okd && kinds.length === 1) return callback(false);
          }
        }
      }
      return callback(true);
    }
    callback(['fullscreen', 'clipboard-read', 'clipboard-sanitized-write', 'pointerLock'].includes(permission));
  });
  tableWin.webContents.session.setBluetoothPairingHandler((details, callback) => {
    // GoDice use "just works" pairing; accept that (and a matching-PIN confirmation), refuse anything needing a typed PIN
    callback({ confirmed: details.pairingKind === 'confirm' || details.pairingKind === 'confirmPin' });
  });

  tableWin.on('closed', () => {
    tableWin = null;
    if (pickerWin) pickerWin.close();
    openLauncher(); // open first, so the app doesn't think every window has gone
    stopHosting();
  });
  launcherWin?.close();
}

function openPicker() {
  pickerWin = new BrowserWindow({
    parent: tableWin, modal: true, width: 380, height: 440, resizable: false,
    title: 'Connect a GoDice', backgroundColor: '#1d1d21', icon, show: false,
    minimizable: false, maximizable: false,
    webPreferences: { preload: path.join(__dirname, 'picker-preload.cjs') },
  });
  pickerWin.setMenu(null);
  pickerWin.loadFile(path.join(__dirname, 'picker.html'));
  pickerWin.once('ready-to-show', () => pickerWin.show());
  pickerWin.on('closed', () => {
    pickerWin = null;
    if (bluetoothCallback) { bluetoothCallback(''); bluetoothCallback = null; } // closed = cancelled
  });
}
ipcMain.on('picker:choose', (e, id) => {
  if (bluetoothCallback) { bluetoothCallback(id || ''); bluetoothCallback = null; }
  pickerWin?.close();
});

function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address)
    // A Chromebook's Linux container sits on 100.115.92.x, which no player can
    // reach (and which otherwise looks like a Tailscale address).
    .filter((a) => !isCrostiniIp(a));
}

function launcherMenu() {
  return Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]);
}

function tableMenu() {
  return Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'Game',
      submenu: [
        { label: 'Hosting info…', enabled: true, click: showHostingInfo },
        { label: 'Open campaign folder', click: () => shell.openPath(DATA_DIR) },
        { type: 'separator' },
        { label: 'Leave table', accelerator: 'CmdOrCtrl+W', click: () => tableWin?.close() },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' }, { role: 'togglefullscreen' }, { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' },
        { role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'GoDice JavaScript API', click: () => shell.openExternal('https://github.com/ParticulaCode/GoDiceJavaScriptAPI') },
        { label: `Lantern VTT ${app.getVersion()}`, enabled: false },
      ],
    },
  ]);
}

function showHostingInfo() {
  if (!hosted) {
    return dialog.showMessageBox(tableWin, { type: 'info', title: 'Hosting', message: "You joined someone else's game, so there's nothing to share from here." });
  }
  const all = lanAddresses();
  const lan = all.filter((a) => !isTailscaleIp(a)).map((a) => `   ${a}:${hosted.port}`).join('\n') || '   (no network found)';
  const ts = all.filter(isTailscaleIp).map((a) => `   ${a}:${hosted.port}`).join('\n');
  const online = share.state === 'on' ? `   ${inviteLink()}` : '   Not shared. Use Scene → Players outside your network → Share online.';
  if (onChromeOS()) {
    const h = chromeosHosting(hosted.port);
    return dialog.showMessageBox(tableWin, {
      type: 'info', title: 'Hosting info',
      message: `${h.title} — room "${settings.room}"`,
      detail: `${h.steps.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n${h.note}\n\nOnline link (works from anywhere, no port forwarding):\n${online}\n\n${h.dice}`,
    });
  }
  dialog.showMessageBox(tableWin, {
    type: 'info', title: 'Hosting info',
    message: `Players join with one of these addresses and room "${settings.room}"`,
    detail: `Online link (works from anywhere):\n${online}\n\nSame network (home Wi-Fi / LAN):\n${lan}${ts ? `\n\nTailscale (private network):\n${ts}` : ''}\n\nOr forward TCP port ${hosted.port} on your router to this PC and give players your public IP followed by :${hosted.port}.`,
  });
}

// ---------- sharing online (Cloudflare quick tunnel, see tunnel.js) ----------
let share = { state: 'off' }; // off | downloading | starting | on | error
let tunnel = null;
const inviteLink = () => (share.url ? `${share.url}/?room=${encodeURIComponent(settings.room)}` : null);
function setShare(next) {
  share = next;
  const status = { ...share, invite: inviteLink() };
  if (tableWin && !tableWin.isDestroyed()) tableWin.webContents.send('share:status', status);
  return status;
}
async function startSharing() {
  if (!hosted) throw new Error('Start hosting first');
  if (tunnel || share.state === 'starting' || share.state === 'downloading') return share;
  try {
    let bin = findCloudflared(VENDOR_DIR);
    if (!bin) {
      setShare({ state: 'downloading' });
      bin = await downloadCloudflared(VENDOR_DIR, (u) => net.fetch(u));
    }
    setShare({ state: 'starting' });
    const t = await startTunnel(bin, hosted.port);
    if (!hosted) { t.stop(); return setShare({ state: 'off' }); }
    tunnel = t;
    t.onExit(() => {
      if (tunnel !== t) return;
      tunnel = null;
      setShare({ state: 'error', error: 'The online link stopped working (the internet connection may have dropped). Share again for a new link.' });
    });
    return setShare({ state: 'on', url: t.url });
  } catch (e) {
    setShare({ state: 'error', error: e.message });
    throw e;
  }
}
function stopSharing() {
  const t = tunnel;
  tunnel = null;
  t?.stop();
  return setShare({ state: 'off' });
}
// only the GM's own table (served from this computer) may switch sharing on
const fromOwnTable = (e) => !!hosted && /^http:\/\/localhost:\d+\//.test(e.sender.getURL()) && e.sender === tableWin?.webContents;
ipcMain.handle('share:status', (e) => (fromOwnTable(e) ? { ...share, invite: inviteLink() } : { state: 'unavailable' }));
ipcMain.handle('share:start', (e) => { if (!fromOwnTable(e)) throw new Error('Only the host can share'); return startSharing().then(() => ({ ...share, invite: inviteLink() })); });
ipcMain.handle('share:stop', (e) => { if (!fromOwnTable(e)) throw new Error('Only the host can share'); return stopSharing(); });

// ---------- hosting ----------
async function stopHosting() {
  stopSharing();
  if (!hosted) return;
  const h = hosted;
  hosted = null;
  await h.close().catch(() => {});
}

// ---------- launcher IPC ----------
ipcMain.handle('launcher:state', () => ({
  settings: { ...settings },
  lan: lanAddresses(),
  tailscale: lanAddresses().filter(isTailscaleIp),
  dataDir: DATA_DIR,
  godice: fs.existsSync(GODICE_FILE),
  chromeos: onChromeOS() ? chromeosHosting(settings.port || 3000) : null,
  version: app.getVersion(),
}));

// the campaigns on this computer, with the picture of the screen last used in each
ipcMain.handle('launcher:campaigns', () => listCampaigns(DATA_DIR).map((c) => {
  let thumb = null;
  try { if (c.thumb) thumb = `data:image/jpeg;base64,${fs.readFileSync(c.thumb).toString('base64')}`; } catch { /* gone */ }
  return { ...c, thumb };
}));

// delete a campaign (its files go to the data folder's "deleted" folder, so it can be put back by hand)
ipcMain.handle('launcher:delete', (e, id) => {
  const room = String(id || '');
  const to = hosted?.deleteRoom ? hosted.deleteRoom(room) : binCampaign(DATA_DIR, room);
  return { folder: to };
});

// the table display: a window of its own, full screen on whichever screen isn't the table's (a TV, a projector)
let displayWin = null;
ipcMain.handle('table:open-display', (e, url) => {
  const u = new URL(String(url));
  if (!/^https?:$/.test(u.protocol) || !u.searchParams.get('display')) throw new Error('Not a table display link');
  const here = tableWin ? screen.getDisplayMatching(tableWin.getBounds()) : screen.getPrimaryDisplay();
  const other = screen.getAllDisplays().find((d) => d.id !== here.id);
  const b = (other || here).bounds;
  if (displayWin && !displayWin.isDestroyed()) displayWin.close();
  displayWin = new BrowserWindow({
    x: b.x + 40, y: b.y + 40, width: Math.min(1280, b.width - 80), height: Math.min(800, b.height - 80),
    title: 'Lantern — table display', backgroundColor: '#000000', icon, autoHideMenuBar: true,
    webPreferences: { backgroundThrottling: false },
  });
  displayWin.setMenuBarVisibility(false);
  displayWin.loadURL(u.toString());
  // full screen straight away on the other screen; on the same one, leave it as a window to drag
  if (other) displayWin.once('ready-to-show', () => displayWin.setFullScreen(true));
  displayWin.on('closed', () => { displayWin = null; });
  return { otherScreen: !!other };
});

ipcMain.handle('launcher:host', async (e, opts) => {
  const name = String(opts.name || '').trim();
  const room = String(opts.room || '').trim().toLowerCase();
  const port = Number(opts.port) || 3000;
  if (!name) throw new Error('Pick a name');
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(room)) throw new Error('Campaign names: lowercase letters, numbers and dashes');
  if (!(port >= 1024 && port <= 65535)) throw new Error('Port must be between 1024 and 65535');
  const gmPassword = String(opts.gmPassword || '').trim() || crypto.randomBytes(6).toString('base64url');
  const ruleset = /^[a-z0-9]{2,12}(:[a-z0-9-]{2,20})?$/.test(opts.ruleset || '') ? opts.ruleset : ''; // "swade:deadlands" = a ruleset and a setting
  const shareOnline = !!opts.shareOnline;
  Object.assign(settings, { name, room, port, gmPassword, ruleset, shareOnline, mode: 'host' });
  saveSettings();
  // starting from a .lantern module: always a new campaign, so it can't be poured into one you've played
  const mod = opts.withModule && pendingModule ? pendingModule : null;
  if (mod && fs.existsSync(path.join(DATA_DIR, 'rooms', `${room}.json`))) throw new Error(`There's already a campaign called "${room}" — give this one another name`);
  await stopHosting();
  try {
    hosted = await startServer({ port, host: '0.0.0.0', dataDir: DATA_DIR, vendorDir: VENDOR_DIR, gmPassword, quiet: true });
  } catch (err) {
    throw new Error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use — is Lantern already hosting, or another app using it?` : err.message);
  }
  if (mod) {
    try { await hosted.importModule(room, mod.file, { gm: name }); } catch (err) { await stopHosting(); throw new Error(`${mod.title} didn't open: ${err.message}`); }
    pendingModule = null;
  }
  openTable(`http://localhost:${hosted.port}`, { room, name, gmPassword, ruleset });
  if (shareOnline) startSharing().catch(() => {}); // progress and errors show at the table
  return true;
});

ipcMain.handle('launcher:module', () => pendingModule);
ipcMain.handle('launcher:module-clear', () => { pendingModule = null; });
ipcMain.handle('launcher:module-pick', async () => {
  const r = await dialog.showOpenDialog(launcherWin, { title: 'Open a Lantern module', properties: ['openFile'], filters: [{ name: 'Lantern module', extensions: ['lantern', 'zip'] }] });
  if (r.canceled || !r.filePaths[0]) return pendingModule;
  const m = await moduleOpened(r.filePaths[0]);
  if (!m) throw new Error("That isn't a Lantern module (.lantern) file");
  return m;
});

ipcMain.handle('launcher:join', async (e, opts) => {
  const name = String(opts.name || '').trim();
  const room = String(opts.room || '').trim().toLowerCase();
  const origin = toOrigin(opts.address);
  if (!name) throw new Error('Pick a name');
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(room)) throw new Error('Room names: lowercase letters, numbers and dashes');
  if (!origin) throw new Error("That address doesn't look right — try something like 86.12.34.56:3000");
  Object.assign(settings, { name, room, joinAddress: opts.address, mode: 'join' });
  settings.recent = [origin, ...(settings.recent || []).filter((r) => toOrigin(r) !== origin)].slice(0, 8);
  const autoJoin = { room, name, gmPassword: String(opts.gmPassword || '') };
  const isLocal = /^https:|\/\/(localhost|127\.0\.0\.1)(:|$)/.test(origin);
  if (!isLocal && !STARTUP_TRUSTED.includes(origin)) {
    // first visit to this server: restart once so GoDice (Web Bluetooth) is allowed on it
    settings.pendingJoin = { origin, autoJoin };
    saveSettings();
    app.relaunch();
    app.exit(0);
    return true;
  }
  saveSettings();
  openTable(origin, autoJoin);
  return true;
});

ipcMain.handle('launcher:godice-download', async () => {
  const res = await net.fetch(GODICE_URL);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const body = await res.text();
  if (!body.includes('class GoDice')) throw new Error("That didn't look like the GoDice library");
  fs.mkdirSync(VENDOR_DIR, { recursive: true });
  fs.writeFileSync(GODICE_FILE, body);
  return true;
});

ipcMain.handle('launcher:open-data', () => { fs.mkdirSync(DATA_DIR, { recursive: true }); return shell.openPath(DATA_DIR); });
ipcMain.handle('launcher:public-ip', async () => {
  const res = await net.fetch('https://api.ipify.org');
  if (!res.ok) throw new Error('Could not look up your public IP');
  return (await res.text()).trim();
});
ipcMain.handle('launcher:open-external', (e, url) => {
  if (/^https:\/\//.test(url)) shell.openExternal(url);
});

ipcMain.on('table:autojoin', (e) => { e.returnValue = currentAutoJoin; });

// The table page asks for our local copy of the GoDice library when the server it's on doesn't have one.
ipcMain.on('table:godice-source', (e) => {
  try { e.returnValue = fs.readFileSync(GODICE_FILE, 'utf8'); } catch { e.returnValue = null; }
});

// ---------- lifecycle ----------
app.whenReady().then(() => {
  const pending = settings.pendingJoin;
  if (pending) {
    delete settings.pendingJoin;
    saveSettings();
    openTable(pending.origin, pending.autoJoin);
  } else {
    openLauncher();
  }
});

// never leave the tunnel program running after Lantern closes
app.on('will-quit', () => stopSharing());
process.on('exit', () => tunnel?.stop());

app.on('window-all-closed', async () => {
  await stopHosting();
  app.quit();
});
