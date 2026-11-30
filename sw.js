/* منقذ service worker — offline shell + smart caching */
var VERSION = 'munqez-v1';
var SHELL_CACHE = VERSION + '-shell';
var RUNTIME_CACHE = VERSION + '-run';

var SHELL = [
  './',
  './index.html',
  './eligibility.html',
  './terms.html',
  './privacy.html',
  './feedback.html',
  './404.html',
  './styles.css',
  './app.js',
  './donor.js',
  './hero.js',
  './cities.js',
  './social.js',
  './manifest.webmanifest',
  './logo-h.webp',
  './logo-h.png',
  './logo-v.webp',
  './logo-v.png',
  './favicon.ico',
  './icon-192.png',
  './icon-512.png',
  './maskable-512.png',
  './icon-180.png',
  './og.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(SHELL_CACHE).then(function (c) { return c.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== SHELL_CACHE && k !== RUNTIME_CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;

  var url = new URL(req.url);

  /* Never cache Supabase or other API calls — always live data */
  if (url.hostname.indexOf('supabase.co') !== -1) return;

  /* Google Fonts: cache-first (font CSS + woff2 files) */
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(cacheFirst(req));
    return;
  }

  /* Only handle same-origin beyond this point */
  if (url.origin !== location.origin) return;

  /* Pages: network-first so content stays fresh, cache fallback offline */
  if (req.mode === 'navigate' || req.destination === 'document') {
    e.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(RUNTIME_CACHE).then(function (c) { c.put(req, copy); });
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          return hit || caches.match('./index.html');
        });
      })
    );
    return;
  }

  /* Static assets: cache-first, update cache in background */
  e.respondWith(cacheFirst(req));
});

function cacheFirst(req) {
  return caches.match(req).then(function (hit) {
    if (hit) return hit;
    return fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(RUNTIME_CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    });
  });
}
