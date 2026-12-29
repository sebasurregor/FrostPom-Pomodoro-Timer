/*
 * FrostPom — service worker (modo sin conexión).
 * Correcciones respecto a la v1:
 *  - Antes la página nunca registraba este archivo, así que no había modo offline.
 *  - addAll() fallaba porque la carpeta icons/ no existía; ahora todos los archivos existen.
 *  - La app abre SIEMPRE con la copia guardada (HTML, CSS y JS de la misma versión), sin esperar a la red.
 *    Antes el HTML se pedía primero a la red: con mala señal la app no abría, y justo después de publicar
 *    se mezclaban el HTML nuevo con el JS viejo. La versión nueva se descarga detrás y se ve al abrir
 *    la app la próxima vez (el navegador revisa este archivo en cada visita).
 *  - Solo se guarda en caché lo de este mismo sitio y respuestas correctas. Nunca respuestas de APIs
 *    ni de otros dominios (podrían contener datos personales).
 */
// (v6.0.0) Durante el rediseño Aurora cada fase cambia el número de -dev, así el navegador no se queda
// con los estilos viejos guardados. Al terminar (Fase 10) vuelve a ser la versión de la app.
const VERSION = '6.0.2';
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
  './css/desktop.css',
  './css/editorial.css',
  './privacidad.html',
  './normas.html',
  './terminos.html', // (v5.0.0) términos de uso
  './eliminar-cuenta.html',
  './css/legal.css',
  './assets/icons/icon-48.png',
  './assets/icons/icon-96.png',
  './assets/icons/icon-carga.webp', // el logo del menú de escritorio (22 KB; el de 512 pesa 270). El de la carga va dentro de index.html
  './js/config.js',
  './js/i18n.js',
  './js/i18n-en.js',
  './js/cloud.js',
  './js/captcha.js',
  './js/billing.js',
  './js/ui/theme.js',
  './js/ui/gate-snow.js',
  './js/ui/night.js',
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
  './js/ui/flame.js', // (v6.0.0) Aurora: la llama de racha nueva
  './js/ui/session-done.js', // (v6.0.0) Aurora: «Sesión completada»
  './js/ui/chest.js', // (v6.0.0) el cofre que se abre con un anuncio
  './js/ui/keypad.js', // (v6.0.0) «Personalizar» con teclado
  './js/ui/notify-ask.js', // (v6.0.0) el aviso antes del permiso de notificaciones
  './js/ui/welcome.js', // (v6.0.0) la bienvenida y el tutorial del widget
  './js/ui/icons.js', // (v6.0.0) íconos de línea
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
  './js/ui/perf.js', // (v5.1.0) el modo liviano
  './js/ui/snow-worker.js', // (v5.1.0) la nieve en otro hilo
  './assets/icons/fuego.webp',
  './assets/icons/cofre-tapa.webp', // (v6.0.0) el cofre en dos capas (AN-logro)
  './assets/icons/cofre-base.webp',
  './assets/icons/copo.webp',
  './assets/icons/congelada.webp', // (v4.5.2) el día congelado del calendario
  './assets/icons/fuego-congelado.webp', // (v4.5.2) la racha apagada
  './assets/icons/fuego-congelado-lg.webp',
  './assets/icons/corona.webp',
  './assets/icons/cofre.webp',
  './assets/icons/candado.webp',
  './assets/icons/check.webp',
  './assets/icons/info.webp',
  './assets/icons/reloj.webp',
  './assets/icons/musica.webp',
  './assets/icons/llave.webp',
  './assets/icons/quitar.webp',
  './assets/icons/gema.webp',
  './assets/icons/foto.webp',
  // (v5.1.0) los íconos que reemplazaron a los emojis (logros, misiones, clima, avisos y avatares)
  './assets/icons/calendario.webp', './assets/icons/reloj-pared.webp', './assets/icons/pinguino.webp', './assets/icons/trofeo.webp',
  './assets/icons/paleta.webp', './assets/icons/medalla.webp', './assets/icons/cronometro.webp', './assets/icons/diana.webp',
  './assets/icons/coco.webp', './assets/icons/tumbona.webp', './assets/icons/planta.webp', './assets/icons/llave-inglesa.webp',
  './assets/icons/destellos.webp', './assets/icons/bici.webp', './assets/icons/llama.webp', './assets/icons/correr.webp',
  './assets/icons/reloj-arena.webp', './assets/icons/cohete.webp', './assets/icons/escarapela.webp', './assets/icons/libros.webp',
  './assets/icons/iceberg.webp', './assets/icons/templo.webp', './assets/icons/clima-sol.webp', './assets/icons/clima-luna.webp',
  './assets/icons/clima-nieve.webp', './assets/icons/clima-nevando.webp', './assets/icons/clima-ventisca.webp', './assets/icons/despertador.webp',
  './assets/icons/prohibido.webp', './assets/icons/anuncio.webp', './assets/icons/pantalla.webp', './assets/icons/alerta.webp',
  './assets/icons/corazon.webp', './assets/icons/placa.webp', './assets/icons/lupa.webp', './assets/icons/mundo.webp',
  './assets/icons/nota.webp', './assets/icons/plato.webp', './assets/icons/oso.webp', './assets/icons/ballena.webp',
  './assets/icons/tiburon.webp', './assets/icons/delfin.webp', './assets/icons/pulpo.webp', './assets/icons/cangrejo.webp',
  './assets/icons/pez.webp', './assets/icons/buho.webp', './assets/icons/lobo.webp', './assets/icons/liebre.webp',
  './assets/icons/pato.webp',
  './assets/scenes/artico-amigos.webp',
  './assets/scenes/artico-amigos-celular.webp',
  './assets/scenes/fogata-llama.webp',
  './assets/scenes/fogata-centro.webp',
  './assets/icons/globo.webp',
  './assets/icons/globo-quieto.webp',
  './js/ui/feedback.js',
  './js/ui/code-boxes.js',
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
  './js/ui/recover.js',
  './js/ui/settings.js',
  './js/ui/account.js',
  './js/ui/guardian.js', // (v5.0.0) el permiso del adulto (13 a 17 años)
  './js/ui/feeding.js',
  './js/ui/fireworks.js',
  './js/ui/photo.js',
  './assets/fonts/archivo-latin-var.woff2', // (v6.0.0) títulos (Aurora Editorial)
  './assets/fonts/plus-jakarta-sans-latin-var.woff2', // (v6.0.0) el texto de la interfaz
  './assets/fonts/lilita-one-latin.woff2', // las páginas legales (hasta la Fase 10)
  './assets/fonts/nunito-latin-wght.woff2',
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
  './assets/sprites/fabrica.webp', // (v5.2.0) la fábrica, el iglú y la basura dibujados
  './assets/sprites/iglu.webp',
  './assets/sprites/basura-solo-cup.webp',
  './assets/sprites/basura-broken-bottle.webp',
  './assets/sprites/basura-paper-waste.webp',
  './assets/sprites/basura-plastic-food-container.webp',
  './assets/sprites/basura-bad-banana.webp',
  './assets/sprites/basura-beer-bottle.webp',
  './assets/sprites/basura-rotten-cheese.webp',
  './assets/sprites/basura-tube.webp',
  './assets/sprites/basura-bad-apple.webp',
  './assets/sprites/basura-rotten-bread.webp',
  './assets/sprites/basura-vodka.webp',
  './assets/sprites/basura-rotten-meat.webp',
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

// 'no-cache': pregunta al servidor si cada archivo cambió, en vez de confiar en la copia de 10 minutos del
// navegador (con ella, una versión nueva podía guardarse con algún archivo de la anterior).
// Si falta un archivo, no se instala nada y sigue la versión anterior. Cloudflare Pages quita el ".html" con
// una redirección, y el navegador no acepta abrir una página con una copia "redirigida": se guarda limpia.
async function fresh(req) {
  const res = await fetch(req);
  if (!res.ok) throw new TypeError(`${res.status} ${req.url}`);
  return res.redirected ? new Response(await res.blob(), { headers: { 'Content-Type': res.headers.get('Content-Type') || '' } }) : res;
}
// La huella de cada archivo publicado. La llena tools/publicar.mjs; sin publicar (pruebas en tu computador) queda
// vacía y todo se baja, como siempre. Con ella, una versión nueva baja solo lo que cambió: GitHub Pages cambia la
// etiqueta de todos los archivos en cada publicación, y cada persona volvía a bajar más de 4 MB iguales.
const HASHES = {};
const ours = (k) => k.startsWith('frostpom') || k.startsWith('studytimer');

/** La copia que ya está en este equipo, solo si es byte por byte la publicada (una dañada no sirve). */
async function reuse(url, places) {
  if (!HASHES[url]) return null;
  for (const cache of places) {
    const copy = await cache.match(url);
    if (!copy) continue;
    const sum = await crypto.subtle.digest('SHA-256', await copy.clone().arrayBuffer());
    const hex = [...new Uint8Array(sum)].map((x) => x.toString(16).padStart(2, '0')).join('');
    if (hex.startsWith(HASHES[url])) return copy;
  }
  return null;
}

async function install() {
  const cache = await caches.open(CACHE);
  const old = await Promise.all((await caches.keys()).filter((k) => ours(k) && k !== CACHE).map((k) => caches.open(k)));
  const from = [cache, ...old]; // la de esta versión también: si se cortó la descarga, sigue donde iba
  const keep = async (url) => cache.put(url, (await reuse(url, from)) || (await fresh(new Request(url, { cache: 'no-cache' }))));
  await Promise.all(PRECACHE.map(keep));
  // Lo que se guardó al usarlo (tu idioma, tu sonido) también pasa: si no, sin conexión faltaría tras actualizar.
  const root = new URL('./', self.location).href;
  const used = (await Promise.all(old.map((c) => c.keys()))).flat().map((r) => `./${r.url.slice(root.length)}`);
  await Promise.all([...new Set(used)].filter((u) => HASHES[u] && !PRECACHE.includes(u)).map((u) => keep(u).catch(() => { /* se bajará al usarlo */ })));
  return self.skipWaiting();
}
self.addEventListener('install', (event) => { event.waitUntil(install()); });

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ours(k) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Lo guardado por ESTA versión (nunca lo de otra que se esté instalando). */
const saved = (req, opts) => caches.open(CACHE).then((c) => c.match(req, opts));

/** Pide algo a la red y guarda la copia (solo respuestas completas y de este sitio). */
function fromNetwork(req) {
  return fetch(req).then((res) => {
    if (res.status === 200 && res.type === 'basic' && !res.redirected) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => { /* sin espacio: sigue con la red */ });
    }
    return res;
  });
}

/** Las páginas legales: primero la red (la versión vigente), pero si tarda más de 3 s, la guardada. */
const PAGE_WAIT_MS = 3000;
async function page(req) {
  const copy = await saved(req, { ignoreSearch: true });
  const net = fromNetwork(req);
  if (!copy) return net.catch(async () => (await saved('./index.html')) || Response.error());
  const late = new Promise((resolve) => { setTimeout(() => resolve(copy), PAGE_WAIT_MS); });
  return Promise.race([net.catch(() => copy), late]);
}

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
    event.respondWith(isApp ? saved('./index.html').then((copy) => copy || fetch(req)) : page(req));
    return;
  }

  event.respondWith(
    saved(req).then((copy) => copy || fromNetwork(req)
      // (v4.8.1) Sin conexión, "icon-192.png?v=4.8.1" usa la copia guardada de "icon-192.png"
      .catch(async () => (await saved(req, { ignoreSearch: true })) || Response.error())),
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
