/* HMI iOS PWA Shell — service worker.
   Cache-first app shell so the installed app opens fully offline.
   pwpush is NEVER cached (one-time activation key). payload.bin lives in
   IndexedDB after activation, not in Cache Storage. */
'use strict';

var VERSION = 'hmi-ios-shell-v1';
var SHELL_CACHE = VERSION + '-shell';
var RUNTIME_CACHE = VERSION + '-runtime';
var SHELL_FILES = ['./', './index.html'];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(function (cache) { return cache.addAll(SHELL_FILES); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== SHELL_CACHE && key !== RUNTIME_CACHE) return caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  // Never intercept or cache the one-time activation endpoint.
  if (url.hostname === 'pwpush.com' || url.hostname.endsWith('.pwpush.com')) return;

  // Encrypted payload: network only at activation; afterwards it is in IndexedDB.
  if (/\/machines\/[^/]+\/payload\.bin$/.test(url.pathname)) return;

  // App shell + machine icons: cache-first, refresh in background.
  var isShell = url.origin === self.location.origin &&
    (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html') ||
     /\/machines\/[^/]+\/icon\.png$/.test(url.pathname));
  if (!isShell) return;

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (cached) {
      var network = fetch(req).then(function (resp) {
        if (resp && resp.ok) {
          var copy = resp.clone();
          caches.open(url.pathname.endsWith('icon.png') ? RUNTIME_CACHE : SHELL_CACHE)
            .then(function (cache) { cache.put(req, copy); });
        }
        return resp;
      }).catch(function () { return cached; });
      // Offline-first: serve cache instantly when present.
      return cached || network;
    })
  );
});
