const CACHE_STATIC = 'motoatlas-static-v284-clima-trafego';
const CACHE_TILES = 'motoatlas-osm-tiles-v284-clima-trafego';

const CORE_ASSETS = [
  './manifest.json',
  './favicon.png',
  './apple-touch-icon.png',
  './logos/motoatlas.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_STATIC).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_STATIC && k !== CACHE_TILES)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Cache-first para mosaicos OpenStreetMap (resiliência offline em serra)
  if (url.hostname.includes('tile.openstreetmap.org')) {
    event.respondWith(
      caches.open(CACHE_TILES).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        try {
          const networkRes = await fetch(event.request);
          if (networkRes && networkRes.ok) {
            cache.put(event.request, networkRes.clone());
          }
          return networkRes;
        } catch {
          return cached || Response.error();
        }
      })
    );
    return;
  }

  // Navegação HTML (index.html): sempre rede primeiro e nunca servir HTML obsoleto com hashes antigos
  if (event.request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/')) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Assets da app: rede primeiro, sem devolver HTML 404 como se fosse JS/CSS
  if (event.request.method === 'GET' && url.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const contentType = res.headers.get('content-type') || '';
          const isAsset = url.pathname.includes('/assets/');
          if (res && res.ok && (!isAsset || !contentType.includes('text/html'))) {
            const copy = res.clone();
            caches.open(CACHE_STATIC).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(event.request))
    );
  }
});
