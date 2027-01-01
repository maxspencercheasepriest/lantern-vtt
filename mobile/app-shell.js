// Loaded first in the Android app. Lantern's interface ships inside the app (served from http://localhost,
// which Android's web view treats as a secure page, so the camera is allowed) and talks to the GM's server
// over the home network. This remembers which server. (On the web and desktop this file isn't used.)
(function () {
  'use strict';
  const read = (k, store = localStorage) => { try { return store.getItem(k); } catch { return null; } };
  const write = (k, v, store = localStorage) => { try { store.setItem(k, v); } catch {} };

  /** Same rules as shared/address.js: home-network and Tailscale addresses → http (port 3000), domains → https. */
  function normalise(input) {
    let a = String(input || '').trim();
    if (!a) return null;
    if (!/^https?:\/\//i.test(a)) {
      const hostPort = a.split('/')[0];
      const host = hostPort.replace(/:\d+$/, '').toLowerCase();
      const hasPort = /:\d+$/.test(hostPort);
      const local = /^(\d{1,3}\.){3}\d{1,3}$/.test(host) || !host.includes('.') || /\.(local|lan|home|internal|ts\.net)$/.test(host);
      a = `${hasPort || local ? 'http' : 'https'}://${a}`;
    }
    try {
      const u = new URL(a);
      if (u.protocol === 'http:' && !u.port) u.port = '3000';
      return u.origin;
    } catch { return null; }
  }

  // Games on lanternrpg.party need a login, so they open from the site itself: its own login, Your games, and always
  // the same version as the server. The app lets its web view go to this one site (capacitor.config.json).
  const ACCOUNT_SITE = 'https://lanternrpg.party';
  /** The page to open for an address or invite link on the account site, or null for any other server. */
  function accountUrl(input, room) {
    const a = String(input || '').trim();
    let u;
    try { u = new URL(/^https?:\/\//i.test(a) ? a : `https://${a}`); } catch { return null; }
    if (u.hostname.replace(/^www\./, '') !== new URL(ACCOUNT_SITE).hostname) return null;
    if (u.pathname !== '/' || u.search) return ACCOUNT_SITE + u.pathname + u.search + u.hash;
    return ACCOUNT_SITE + (room ? `/?room=${encodeURIComponent(room)}` : '/home.html');
  }

  let pendingJoin = null;
  try { pendingJoin = JSON.parse(read('lantern.pendingJoin', sessionStorage) || 'null'); } catch {}
  try { sessionStorage.removeItem('lantern.pendingJoin'); } catch {}

  window.lanternApp = {
    version: '__VERSION__',
    platform: 'android',
    server: read('lantern.server') || '',
    pendingJoin,
    normalise,
    accountSite: ACCOUNT_SITE,
    accountUrl,
    setServer(addr, joinPayload) {
      write('lantern.server', addr);
      if (joinPayload) write('lantern.pendingJoin', JSON.stringify(joinPayload), sessionStorage);
      location.reload();
    },
  };
  document.documentElement.classList.add('in-app');
})();
