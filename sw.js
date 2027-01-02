// PrintFlow phone app – opens at once from the phone's own copy, works offline, shows notifications even when the app is closed.
// app 4.0 (PrintFlow 11.26.0): the app file comes from the saved copy at once and is refreshed in the background (the new version is
// used at the next opening); every notification is confirmed to the Master; Open / Noted buttons; the sign-up repairs itself.
const VERSION = 'pf-app-v135';
const SHELL = ['./', './index.html', './manifest.webmanifest', './pf-theme.css', './pf-modern-app.css', './icons/icon-192.png', './icons/icon-512.png', './icons/badge-96.png', './vendor/pdf.min.mjs', './vendor/pdf.worker.min.mjs'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('pf-app-') && k !== VERSION) /* only the old app copy is swapped – your data stays */.map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const fresh = (req, key) => fetch(new Request(req.url, { cache: 'no-store', credentials: 'same-origin' })).then((r) => { if (r && r.ok) { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(key || req, cp)); } return r; });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.endsWith('install.html') || u.pathname.endsWith('pc-setup.html')) return; // the install page always comes fresh from the web
  const page = u.pathname.endsWith('/') || u.pathname.endsWith('index.html'), cfg = u.pathname.endsWith('config.json');
  if (page && /[?&](v|vc)=/.test(u.search)) { // the version check and the switch to a new version always ask the web (3 s limit, then the saved copy)
    e.respondWith(Promise.race([fresh(e.request, new URL('./index.html', self.registration.scope).href).catch(() => null), new Promise((r) => setTimeout(() => r(null), 3000))]).then((r) => r || caches.match(e.request, { ignoreSearch: true })).then((r) => r || new Response('Offline', { status: 503 })));
    return;
  }
  if (page || cfg) { // app 4.0: the saved copy at once, a fresh copy fetched in the background for the next opening (3 s limit when there is no copy yet)
    e.respondWith(caches.match(e.request, { ignoreSearch: page }).then((hit) => {
      const net = fresh(e.request).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return Promise.race([net, new Promise((r) => setTimeout(() => r(null), 3000))]).then((r) => r || net).then((r) => r || caches.match('./index.html')).then((r) => r || new Response('Offline', { status: 503 }));
    }));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, cp)); return r; })));
});
const meta = () => caches.open('pf-meta').then((c) => c.match('/__pf_meta')).then((r) => (r ? r.json() : null)).catch(() => null);
const post = (m, body) => fetch(m.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ token: m.token }, body)), redirect: 'follow' });
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'PrintFlow', body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'PrintFlow – new update';
  const tag = d.tag || ('pf-' + Date.now()); // each notification keeps its own place in the notification bar
  const opt = { body: d.body || '', icon: './icons/icon-192.png', badge: './icons/badge-96.png', tag: tag, renotify: true, data: { url: d.url || './#updates', nid: d.nid || '' }, vibrate: [120, 60, 120], timestamp: Date.now() };
  if (d.nid) opt.actions = [{ action: 'open', title: 'Open' }, { action: 'noted', title: 'Noted' }];
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, opt),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => list.forEach((c) => c.postMessage({ type: 'push', title: title, body: d.body || '' }))),
    caches.open('pf-meta').then((c) => c.put('/__pf_got', new Response(JSON.stringify({ at: Date.now() })))).catch(() => {}),
    meta().then((m) => (m && m.api && m.token ? post(m, { app: 'push_ack' }).catch(() => {}) : null)), // the Master sees this phone got it
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const data = e.notification.data || {}, url = data.url || './';
  if (e.action === 'noted' && data.nid) { e.waitUntil(meta().then((m) => (m && m.token ? post(m, { app: 'me_task', id: 'nt:' + data.nid, act: 'comment', note: '' }).catch(() => {}) : null))); return; }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.postMessage({ type: 'open', url: url }); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
// the browser renewed the notification sign-up by itself – sign up again and tell the Master, without opening the app
self.addEventListener('pushsubscriptionchange', (e) => {
  e.waitUntil(meta().then((m) => {
    if (!m || !m.vapid || !m.token) return null;
    const pad = '='.repeat((4 - (m.vapid.length % 4)) % 4), raw = atob((m.vapid + pad).replace(/-/g, '+').replace(/_/g, '/')), key = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) key[i] = raw.charCodeAt(i);
    return self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).then((sub) => post(m, { app: 'subscribe', sub: sub.toJSON() }));
  }).catch(() => {}));
});
