// Service worker: la app funciona sin conexión y guarda las fotos de los ejercicios
const CACHE = 'gym-v2';
const IMG = 'gym-img'; // fotos de ejercicios y aparatos (también las descarga la app por adelantado, ver src/offline.js)

// Al instalar: la página y los archivos que carga (js/css con hash), para abrir sin conexión desde la primera vez
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    await c.addAll(['/', '/index.html', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/sc-today.png', '/sc-quick.png']);
    try {
      const html = await (await fetch('/index.html', { cache: 'no-store' })).text();
      const assets = [...new Set(html.match(/\/assets\/[^"'\s)]+/g) || [])];
      await c.addAll(assets);
    } catch (err) { /* sin red: se guardarán al usarlos */ }
  }));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== IMG).map((k) => caches.delete(k)))));
  self.clients.claim();
});

const isImage = (url) => url.hostname === 'cdn.jsdelivr.net' || (url.hostname.endsWith('supabase.co') && url.pathname.includes('/storage/v1/object/public/'));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // fotos: primero lo guardado; si no, de la red y se guarda
  if (isImage(url)) {
    // se pide con CORS (los dos servidores lo permiten) para no guardar respuestas opacas, que ocupan mucho
    e.respondWith(caches.match(req.url, { ignoreVary: true }).then((hit) => hit || fetch(req.url, { mode: 'cors' }).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(IMG).then((c) => c.put(req.url, copy)); }
      return r;
    }).catch(() => fetch(req))));
    return;
  }
  if (url.hostname.endsWith('supabase.co') || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put('/index.html', copy)); return r; }).catch(() => caches.match('/index.html')));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => {
    if (r.ok && url.origin === location.origin) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return r;
  })));
});
