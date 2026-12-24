// Keeps a copy of the app on the phone so it opens without a connection, using the last downloaded data.
// Network first: weekly data and code updates arrive whenever there's a connection; the saved copy is the fallback.
const CACHE = 'kmap-v18'; // a new version: this number, and the same one in index.html
const SHELL = [
  './', 'index.html', 'app.js', 'ui.js', 'price.js', 'store.js', 'geo.js', 'i18n.js', 'style.css', 'manifest.webmanifest', 'icon.svg',
  'data/shops.json', 'data/holidays.json',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet.markercluster/1.5.3/MarkerCluster.css',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet.markercluster/1.5.3/leaflet.markercluster.js',
];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).hostname.endsWith('tile.openstreetmap.org')) return; // map tiles aren't stored (OpenStreetMap's usage policy)
  const saved = () => caches.match(req, { ignoreSearch: true, ignoreVary: true });
  // Our own files: always ask the server whether they changed, or the browser's 10-minute copies mix two versions. Saved without "?v=", as in SHELL.
  const own = new URL(req.url).origin === self.location.origin;
  const load = () => (own ? fetch(req.url, { cache: 'no-cache', redirect: req.redirect }) : fetch(req)).then(async res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(own ? req.url.split('?')[0] : req, copy)); }
    return res.ok || res.type.startsWith('opaque') ? res : await saved() ?? res; // an error page (404, 500) is no better than no connection; a redirect (/next → /next/) goes back to the browser, which follows it
  }, saved);
  // cdnjs addresses name a version, so they never change: the saved copy first, also when that server hangs.
  e.respondWith(new URL(req.url).hostname === 'cdnjs.cloudflare.com' ? saved().then(res => res ?? load()) : load());
});
