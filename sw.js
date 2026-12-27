const CACHE = 'gracevoice-esv-v10';
const ASSETS = [
  './',
  './index.html',
  './styles.css?v=10',
  './speech-engine.js?v=10',
  './app.js?v=10',
  './john-verses.js?v=10',
  './john-lexicon.js?v=10',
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

function fetchWithTimeout(request, ms, init = {}) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(request, init).then(
      (res) => { clearTimeout(timer); resolve(res); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;
  // Never intercept media audio streams or large model files — let browser stream & HTTP-cache cleanly
  if (url.pathname.includes('/coach-audio/') || url.pathname.includes('/lib/') || url.pathname.includes('/models/')) return;

  // App shell & scripts: Network-First with 5s timeout fallback to cache so slow networks never stall!
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetchWithTimeout(event.request, 5000, { cache: 'no-cache' });
      if (res.ok && !res.redirected) {
        cache.put(event.request, res.clone()).catch(() => {});
      }
      return res;
    } catch {
      return (await cache.match(event.request)) || (await cache.match('./index.html')) || Response.error();
    }
  })());
});
