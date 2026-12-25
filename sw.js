const CACHE = 'gracevoice-esv-v4';
const ASSETS = [
  './',
  './index.html',
  './styles.css?v=4',
  './speech-engine.js?v=4',
  './app.js?v=4',
  './ai-worker.js?v=4',
  './john-verses.js?v=4',
  './john-lexicon.js?v=4',
  './app.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  // Never intercept or double-cache large WASM / ONNX AI model files (handled by Transformers.js Cache API)
  if (url.pathname.includes('/lib/') || url.pathname.includes('/models/')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(event.request, { cache: 'no-cache' });
      if (res.ok && !res.redirected) {
        cache.put(event.request, res.clone()).catch(() => {});
      }
      return res;
    } catch {
      return (await cache.match(event.request)) || (await cache.match('./index.html')) || Response.error();
    }
  })());
});
