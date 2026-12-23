// I segnaposto sono riempiti durante la build (vedi vite.config.ts) con l'elenco di tutti i file:
// così l'app funziona offline già dalla prima apertura.
const PREFIX = 'diario-emicrania-';
const CACHE_NAME = PREFIX + 'f77ef930ea3b';
const FILES = ["./apple-touch-icon.png","./assets/html2canvas-C0te0_JL.js","./assets/index-5nak0wq9.css","./assets/index-Brcwx0pb.js","./assets/index.es-BnHfEOf8.js","./assets/pdfReport-C2FPynio.js","./assets/purify.es-BKhw-OoW.js","./icon.svg","./","./manifest.webmanifest"];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
  );
  // Niente skipWaiting: la versione nuova entra alla riapertura, mai a metà di una compilazione.
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      // ignoreVary: alcuni server rispondono «Vary: Origin» e il file salvato non verrebbe trovato.
      const hit = await cache.match(request.mode === 'navigate' ? './' : request, {
        ignoreVary: true,
      });
      return hit || fetch(request);
    })
  );
});
