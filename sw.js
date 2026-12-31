// PrintFlow phone app - works offline, shows notifications.
const VERSION = 'pf-app-v130';
const SHELL = ['./', './index.html', './manifest.webmanifest', './pf-theme.css', './pf-modern-app.css', './icons/icon-192.png', './icons/icon-512.png', './icons/badge-96.png', './vendor/pdf.min.mjs', './vendor/pdf.worker.min.mjs'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('pf-app-') && k !== VERSION) /* only the old app copy is swapped – your data stays */.map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.endsWith('install.html') || u.pathname.endsWith('pc-setup.html')) return; // v9.8.3: the install page always comes fresh from the web
  const fresh = u.pathname.endsWith('/') || u.pathname.endsWith('index.html') || u.pathname.endsWith('config.json');
  if (fresh) { // network first: new version / settings reach the phone
    e.respondWith(fetch(new Request(e.request.url, { cache: 'no-store', credentials: 'same-origin' })).then((r) => { /* v2.51: never the phone's old copy */ const cp = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, cp)); return r; })));
});
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'PrintFlow', body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'PrintFlow – new update';
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, { body: d.body || '', icon: './icons/icon-192.png', badge: './icons/badge-96.png', tag: d.tag || 'pf', renotify: true, data: { url: d.url || './#updates' }, vibrate: [80, 40, 80] }),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => list.forEach((c) => c.postMessage({ type: 'push', title, body: d.body || '' }))),
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.postMessage({ type: 'open', url }); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
