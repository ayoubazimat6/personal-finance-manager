/*
 * Service worker : met en cache UNIQUEMENT les fichiers publics de l'application (liste fermée ci-dessous).
 * Les requêtes vers Supabase ne sont jamais interceptées : aucune donnée financière n'est stockée hors ligne.
 */
const CACHE = 'pfm-__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/index.html')));
  } else if (FILES.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname).then((hit) => hit ?? fetch(request)));
  }
});

/* Rappels : le contenu arrive chiffré de bout en bout, rien n'est conservé. */
self.addEventListener('push', (event) => {
  let message = {};
  try { message = event.data.json(); } catch { /* message vide : texte par défaut */ }
  event.waitUntil(self.registration.showNotification(message.title || 'Mes finances', {
    body: message.body || 'Une échéance approche.',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    tag: message.tag,
    renotify: Boolean(message.tag),
    requireInteraction: true,
    lang: 'fr',
    data: { url: '/calendrier' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!open) return self.clients.openWindow(event.notification.data.url);
    await open.focus();
    return open.navigate(event.notification.data.url).catch(() => undefined);
  })());
});
