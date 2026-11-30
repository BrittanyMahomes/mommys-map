// Caches map tiles and data so the map loads instantly on repeat visits.
// Bump VERSION whenever data.json or the tiles change.
const VERSION = 'v2'
const TILES = 'tiles-' + VERSION
const CORE = 'core-' + VERSION

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== TILES && k !== CORE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  // tiles + images never change for a version: cache first
  if (url.pathname.includes('/tiles/') || url.pathname.includes('/assets/')) {
    e.respondWith(
      caches.open(TILES).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r })),
    )
    return
  }
  // page, scripts, data: network first, fall back to cache when offline
  e.respondWith(
    fetch(e.request).then((r) => { if (r.ok) { const cl = r.clone(); caches.open(CORE).then((c) => c.put(e.request, cl)) } return r })
      .catch(() => caches.match(e.request)),
  )
})
