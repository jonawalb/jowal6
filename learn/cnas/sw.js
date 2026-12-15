// Offline support. Audio files (already encrypted) are cached on first fetch and served from cache after that.
// Everything else is network-first with a cached fallback, so updates show at once and the app still opens offline.
var SCOPE = self.registration.scope;
var AUDIO = 'fn-audio-' + SCOPE, SHELL = 'fn-shell-' + SCOPE;

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  // Only handle this folder's own files (a deck in a subfolder has its own worker).
  if (url.origin === location.origin && !url.href.startsWith(SCOPE)) return;
  if (url.origin === location.origin && url.pathname.indexOf('/data/audio/') >= 0) {
    e.respondWith(caches.open(AUDIO).then(function (c) {
      return c.match(req, { ignoreSearch: true }).then(function (hit) {
        return hit || fetch(req).then(function (r) { if (r.ok) c.put(req, r.clone()); return r; });
      });
    }));
    return;
  }
  e.respondWith(fetch(req).then(function (r) {
    if (r.ok && (url.origin === location.origin || r.type === 'cors')) { var copy = r.clone(); caches.open(SHELL).then(function (c) { c.put(req, copy); }); }
    return r;
  }).catch(function () { return caches.open(SHELL).then(function (c) { return c.match(req, { ignoreSearch: true }); }); }));
});
