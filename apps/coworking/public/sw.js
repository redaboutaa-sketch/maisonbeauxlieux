// Service worker de l'application coworking. Met en cache uniquement la coque statique publique (HTML de l'application,
// scripts, styles, polices, icônes). Jamais l'API (/api/), jamais une réponse privée : disponibilités, demandes, forfaits et
// compte sont toujours lus en ligne. Changement de version : nouveau cache, anciens supprimés.
const VERSION = "__BUILD_VERSION__";
const CACHE = `mbl-coworking-${VERSION}`;
const scope = new URL(self.registration.scope);
const shell = new URL("./", scope).pathname;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([shell])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("mbl-coworking-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("message", event => {
  // Déconnexion : purge des caches (ils ne contiennent aucune donnée privée, purge par précaution).
  if (event.data === "logout") event.waitUntil(caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k)))));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    // Réseau d'abord ; hors ligne, la coque en cache affiche l'état « hors connexion » de l'application.
    event.respondWith(fetch(request).catch(() => caches.match(shell)));
    return;
  }
  if (url.pathname.startsWith("/coworking-assets/")) {
    event.respondWith(caches.match(request).then(hit => hit || fetch(request).then(response => {
      if (response.ok) { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(request, copy)); }
      return response;
    })));
  }
});
