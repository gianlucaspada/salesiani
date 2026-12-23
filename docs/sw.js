// Tiene in memoria solo i file dell'app, mai i dati del database.
const V = 'salesiani-1';
const F = ['./', 'index.html', 'stile.css', 'config.js', 'api.js', 'app.js', 'manifest.webmanifest', 'icone/192.png', 'icone/512.png', 'font/barlow-latin-400-normal.woff2', 'font/barlow-latin-600-normal.woff2', 'font/barlow-condensed-latin-600-normal.woff2', 'font/barlow-condensed-latin-700-normal.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(V).then(x => x.put(e.request, c))); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
