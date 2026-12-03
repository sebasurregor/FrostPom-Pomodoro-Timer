/*
 * FrostPom — service worker (modo sin conexión).
 * Correcciones respecto a la v1:
 *  - Antes la página nunca registraba este archivo, así que no había modo offline.
 *  - addAll() fallaba porque la carpeta icons/ no existía; ahora todos los archivos existen.
 *  - El HTML se pide primero a la red (para recibir actualizaciones) y se usa la copia guardada sin conexión.
 *  - Solo se guarda en caché lo de este mismo sitio y respuestas correctas. Nunca respuestas de APIs
 *    ni de otros dominios (podrían contener datos personales).
 */
const VERSION = '5.0.0';
const CACHE = `frostpom-${VERSION}`;
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/tokens.css',
  './css/base.css',
  './css/layout.css',
  './css/components.css',
  './css/scenery.css',
  './css/utilities.css',
  './privacidad.html',
  './normas.html',
  './terminos.html', // (v5.0.0) términos de uso
  './eliminar-cuenta.html',
  './css/legal.css',
  './assets/icons/icon-48.png',
  './assets/icons/icon-96.png',
  './js/config.js',
  './js/i18n.js',
  './js/i18n-en.js',
  './js/cloud.js',
  './js/captcha.js',
  './js/billing.js',
  './js/ui/theme.js',
  './js/ui/gate-snow.js',
  './js/ui/snow.js',
  './js/ui/password.js',
  './js/ui/sheets.js',
  './js/ui/pip.js',
  './css/pip.css',
  './js/ui/board-ui.js',
  './js/board.js',
  './js/sync.js',
  './js/merge.js',
  './js/ui/cloud-ui.js',
  './js/util.js',
  './js/game.js',
  './js/catalog.js',
  './js/identity.js',
  './js/timer.js',
  './js/timer-sync.js',
  './js/realtime.js',
  './js/ads.js', // (v4.5.3) los anuncios de AdMob (solo en la app de Android): docs/ANUNCIOS.md
  './js/ad-rules.js',
  './js/play-billing.js', // (v4.7.0) Premium con Google Play (solo en la app de Android): docs/GOOGLE-PLAY-BILLING.md
  './js/gem-shop.js', // (v4.8.0) paquetes de gemas con Google Play
  './js/ui/ads-ui.js',
  './js/ui/gems-ui.js', // (v4.8.0) "¿Necesitas más gemas?"
  './js/oauth.js', // (v4.9.0) entrar con Google, Microsoft, Discord
  './js/ui/oauth-ui.js',
  './js/ui/streak.js', // (v4.5.2) la racha: el fuego que se enciende, crece y se congela
  './js/session.js',
  './js/engine.js',
  './js/storage.js',
  './js/security.js',
  './js/leaderboard.js',
  './js/season.js',
  './js/weather.js',
  './js/voices.js',
  './js/pet.js',
  './js/main.js',
  './js/frame-guard.js', // (v4.9.1) la app no arranca dentro del <iframe> de otra página
  './js/native.js',
  './js/ui/native-ui.js',
  './js/ui/dom.js',
  './js/ui/pics.js',
  './assets/icons/fuego.png',
  './assets/icons/copo.png',
  './assets/icons/congelada.png', // (v4.5.2) el día congelado del calendario
  './assets/icons/fuego-congelado.png', // (v4.5.2) la racha apagada
  './assets/icons/fuego-congelado-lg.webp',
  './assets/icons/corona.png',
  './assets/icons/cofre.png',
  './assets/icons/candado.png',
  './assets/icons/check.png',
  './assets/icons/info.png',
  './assets/icons/reloj.png',
  './assets/icons/musica.png',
  './assets/icons/llave.png',
  './assets/icons/quitar.png',
  './assets/icons/gema.png',
  './assets/icons/foto.png',
  './assets/scenes/artico-amigos.webp',
  './assets/scenes/artico-amigos-celular.webp',
  './assets/scenes/fogata-llama.webp',
  './assets/scenes/fogata-centro.webp',
  './assets/icons/globo.webp',
  './assets/icons/globo-quieto.webp',
  './js/ui/feedback.js',
  './js/ui/context.js',
  './js/ui/widgets.js',
  './js/ui/effects.js',
  './js/ui/emblems.js',
  './js/ui/companions.js',
  './js/ui/scenery.js',
  './js/ui/celebrations.js',
  './js/ui/premium.js',
  './js/ui/sound.js',
  './js/ui/reminders.js',
  './js/ui/hud.js',
  './js/ui/focus.js',
  './js/ui/live.js',
  './js/ui/activity.js',
  './js/ui/progress.js',
  './js/ui/profile.js',
  './js/ui/ranking.js',
  './js/ui/settings.js',
  './js/ui/account.js',
  './js/ui/guardian.js', // (v5.0.0) el permiso del adulto (13 a 17 años)
  './js/ui/feeding.js',
  './js/ui/photo.js',
  './assets/fonts/lilita-one-latin.woff2',
  './assets/fonts/nunito-latin-wght.woff2',
  './assets/fonts/twemoji-country-flags.woff2',
  './assets/fonts/pixelify-sans-latin.woff2',
  './assets/fonts/pixelify-sans-latin-ext.woff2',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/companions/pinguino.webp',
  './assets/companions/oso-polar.webp',
  './assets/companions/oso-marino.webp',
  './assets/companions/tiburon-martillo.webp',
  './assets/companions/zorro-artico.webp',
  './assets/sprites/pinguino-quieto.webp',
  './assets/sprites/pinguino-saludo.webp',
  './assets/sprites/pinguino-amor.webp',
  './assets/sprites/pinguino-camina.webp',
  './assets/sprites/oso-camina.webp',
  './assets/sprites/oso-malvavisco.webp',
  './assets/sprites/fogata-llama.webp',
  './assets/sprites/fogata-lenos.webp',
  // v4.2: corazones, llanto, tumba y el zorro (camina y asa malvaviscos)
  './assets/sprites/pinguino-llora.webp',
  './assets/sprites/oso-llora.webp',
  './assets/sprites/oso-marino-llora.webp',
  './assets/sprites/oso-marino-amor.webp',
  './assets/sprites/tiburon-llora.webp',
  './assets/sprites/tiburon-amor.webp',
  './assets/sprites/zorro-llora.webp',
  './assets/sprites/zorro-amor.webp',
  './assets/sprites/zorro-camina.webp',
  './assets/sprites/zorro-malvavisco.webp',
  './assets/sprites/tumba.webp',
  './assets/food/pescado.webp',
  './assets/food/camaron.webp',
  './assets/food/arandanos.webp',
  './assets/food/galleta.webp',
  './assets/food/cangrejo.webp',
  './assets/food/calamar.webp',
  './assets/food/pescado-helado.webp',
  './assets/food/sardinas.webp',
  './assets/food/sopa.webp',
  './assets/food/pollo.webp',
  './assets/food/jamon.webp',
  './assets/food/almeja.webp',
  // Sonidos de concentración gratis (Lluvia es el de siempre). Los Premium se guardan la primera
  // vez que suenan (o al abrir la app, si son los elegidos): así la instalación pesa menos.
  './assets/sounds/lluvia.mp3',
  './assets/sounds/blanco.mp3',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => (k.startsWith('frostpom') || k.startsWith('studytimer')) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // otros dominios: sin caché

  if (req.mode === 'navigate') {
    // Cada página se guarda con su propia dirección. Antes TODA navegación se guardaba como
    // index.html: si abrías la política de privacidad con internet, sin conexión la app
    // arrancaba mostrando la política en vez del temporizador (corregido en la v3.4).
    const root = new URL('./', self.location).pathname;
    const isApp = url.pathname === root || url.pathname === root + 'index.html';
    const key = isApp ? './index.html' : req;
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === 'basic' && !res.redirected) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(key, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(key, { ignoreSearch: true })) || caches.match('./index.html')),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      // (v4.8.1) Sin conexión, "icon-192.png?v=4.8.1" usa la copia guardada de "icon-192.png"
      }).catch(async () => (await caches.match(req, { ignoreSearch: true })) || Response.error());
    }),
  );
});

// Al tocar una notificación, vuelve a la app.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) if ('focus' in client) return client.focus();
      return self.clients.openWindow('./#/enfocar');
    }),
  );
});
