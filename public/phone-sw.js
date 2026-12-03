// The phone companion's service worker (registered by /js/phone.js with scope /phone).
// It makes the companion installable and lets it open with no signal: the page falls back to the last copy,
// and the scripts under /v/<stamp>/ never change, so they're kept. The game itself always comes live from the server.
const CACHE = 'lantern-phone-1';
const PICTURES = 'lantern-phone-pictures-1';
const MAX_PICTURES = 150;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (![CACHE, PICTURES].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function trim() {
  const c = await caches.open(PICTURES);
  const keys = await c.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_PICTURES))) await c.delete(k);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const p = url.pathname;
  // the page: fresh when we can, the last copy when we can't
  if (req.mode === 'navigate' && (p === '/phone' || p === '/phone.html')) {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) (await caches.open(CACHE)).put('/phone', res.clone());
        return res;
      } catch {
        return (await caches.match('/phone')) || new Response('<h1>Offline</h1><p>Lantern needs a connection the first time.</p>', { headers: { 'Content-Type': 'text/html' } });
      }
    })());
    return;
  }
  // stamped scripts and styles never change; icons and pictures hardly ever
  const lasting = p.startsWith('/v/') || p.startsWith('/icons/');
  const picture = p.startsWith('/uploads/') || p.startsWith('/token-art/');
  if (lasting || picture) {
    e.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') {
        const c = await caches.open(picture ? PICTURES : CACHE);
        await c.put(req, res.clone());
        if (picture) trim();
      }
      return res;
    })());
    return;
  }
  // socket.io's client and the manifest: fresh, with the last copy as a fallback
  if (p === '/socket.io/socket.io.js' || p === '/phone.webmanifest') {
    e.respondWith(fetch(req).then(async (res) => {
      if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
      return res;
    }).catch(async () => (await caches.match(req)) || Response.error()));
  }
});

// tapping an alert brings the companion back
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const want = e.notification.data?.url || '/phone';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = all.find((c) => new URL(c.url).pathname === '/phone');
    if (open) return open.focus();
    return self.clients.openWindow(want);
  })());
});
