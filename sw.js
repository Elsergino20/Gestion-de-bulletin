// Service worker : met l'application en cache pour qu'elle s'ouvre et fonctionne hors ligne.
// Pour publier une mise à jour importante, changez le numéro de VERSION (par exemple v2).
const VERSION = 'bulletins-v12';
const FICHIERS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(VERSION).then(cache => cache.addAll(FICHIERS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(noms => Promise.all(noms.filter(nom => nom !== VERSION).map(nom => caches.delete(nom))))
      .then(() => self.clients.claim())
  );
});

// On répond depuis le cache si possible, et on met le cache à jour en arrière-plan.
// Les ressources d'autres sites (par exemple la bibliothèque PDF) ne sont pas mises en cache.
self.addEventListener('fetch', event => {
  const requete = event.request;
  if (requete.method !== 'GET' || new URL(requete.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const enCache = await cache.match(requete, { ignoreSearch: true });
    const reseau = fetch(requete)
      .then(reponse => { if (reponse.ok) cache.put(requete, reponse.clone()); return reponse; })
      .catch(() => null);
    return enCache || (await reseau) || new Response('Hors ligne', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  })());
});
