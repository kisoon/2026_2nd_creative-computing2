/* =====================================================================
   sw.js — 서비스 워커 (오프라인 캐시)
   https / localhost 에서만 등록된다.
   ===================================================================== */
const CACHE_PREFIX = 'a-week-03-team-11-';
const CACHE = CACHE_PREFIX + 'v3';
const ASSETS = [
  './',
  './index.html',
  './styles/main.css',
  './manifest.webmanifest',
  './js/utils.js',
  './js/history.js',
  './js/patterns.js',
  './js/io.js',
  './js/menu.js',
  './js/tools/tool.js',
  './js/tools/pen.js',
  './js/tools/eraser.js',
  './js/tools/shapes.js',
  './js/tools/paint.js',
  './js/tools/hand.js',
  './js/tools/select.js',
  './js/editor.js',
  './js/palette.js',
  './js/main.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(ASSETS).catch(function () {}); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        const oldCaches = keys.filter(function (key) { return key.startsWith(CACHE_PREFIX) && key !== CACHE; });
        return Promise.all(oldCaches.map(function (key) { return caches.delete(key); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.open(CACHE).then(async function (cache) {
      const cached = await cache.match(e.request);
      if (cached) return cached;
      return fetch(e.request).then(function (resp) {
        const copy = resp.clone();
        cache.put(e.request, copy).catch(function () {});
        return resp;
      }).catch(function () {
        return e.request.mode === 'navigate' ? cache.match('./index.html') : Response.error();
      });
    })
  );
});
