// Tiene in memoria solo i file dell'app, mai i dati del database.
const V = 'salesiani-7';
const F = ['./', 'index.html', 'stile.css', 'config.js', 'api.js', 'app.js', 'manifest.webmanifest', 'icone/192.png', 'icone/512.png', 'icone/segno.png', 'font/barlow-latin-400-normal.woff2', 'font/barlow-latin-600-normal.woff2', 'font/barlow-condensed-latin-600-normal.woff2', 'font/barlow-condensed-latin-700-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(V).then(x => x.put(e.request, c))); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { /* messaggio vuoto */ }
  e.waitUntil(self.registration.showNotification(d.titolo || 'Salesiani', { body: d.testo || 'Apri l’app per vedere le novità.', icon: 'icone/192.png', badge: 'icone/segno.png', tag: d.tag || 'salesiani', renotify: true, lang: 'it', data: { scheda: d.scheda || '' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const scheda = e.notification.data?.scheda || '';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async f => {
    const c = f.find(x => !x.url.includes('aggiorna.html'));
    if (c) { c.postMessage({ scheda }); return c.focus(); }
    return self.clients.openWindow('./' + (scheda ? `?scheda=${encodeURIComponent(scheda)}` : ''));
  }));
});
