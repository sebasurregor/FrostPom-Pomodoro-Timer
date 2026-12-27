/*
 * FrostPom — arranque y navegación.
 * Aquí se conectan las piezas: qué se pinta, en qué orden, y los eventos globales
 * (cambio de ruta, otra pestaña, volver a la app, barra espaciadora).
 */
// (v4.9.1) PRIMERO: si otra página metió la app en un <iframe>, no arranca (js/frame-guard.js)
import './frame-guard.js';
import { KEY, TIMER_KEY } from './storage.js';
import * as U from './util.js';
import * as E from './engine.js';
import { config } from './config.js';
import { seasonFor } from './season.js';
import * as FX from './ui/effects.js';
import { $, $$ } from './ui/dom.js';
import { toast, dlg } from './ui/feedback.js';
import { state, store, session, prefs, configure, reloadFromStore, mutate, today } from './ui/context.js';
import { play } from './ui/celebrations.js';
import { checkStreak } from './ui/streak.js';
import { bindAds, bootAds, openingAd } from './ui/ads-ui.js';
import { bindChest } from './ui/chest.js';
import { bindGems, bootGems } from './ui/gems-ui.js'; // (v4.8.0) "¿Necesitas más gemas?" y los paquetes de gemas
import { renderHUD, renderPole, updatePhase, bindHUD } from './ui/hud.js';
import { startChatter } from './ui/scenery.js';
import { renderPremium, maybePaywall, bindPremium, syncStorePremium, initPlayPremium, bootPlayPremium } from './ui/premium.js';
import { bindSound } from './ui/sound.js';
import { checkReminder, bindReminders } from './ui/reminders.js';
import { renderTimer, renderPresets, renderToday, startOrToggle, tick, onDue, wakeLock, bindFocus, renderBuddy } from './ui/focus.js';
import { renderProgress, bindProgress } from './ui/progress.js';
import { bindActivity } from './ui/activity.js';
import { renderProfile, bindProfile } from './ui/profile.js';
import { renderRanking, bindRanking } from './ui/ranking.js';
import { bindFeeding, renderShopBtn, openTray, petLabel } from './ui/feeding.js';
import { needsSettle, currentPetId, petStatus } from './pet.js';
import { renderSettings, bindSettings } from './ui/settings.js';
import { onboarding, loginGate, createAccountFlow, renameIfBlocked, oauthReturn } from './ui/account.js';
import { resumeOAuth } from './ui/oauth-ui.js';
import { t, translateDom, isSpanish } from './i18n.js';
import { applyTheme } from './ui/theme.js';
import { mountGateSnow } from './ui/gate-snow.js';
import { mountGateNight } from './ui/night.js';
import { initSheets, renderSheetTiles } from './ui/sheets.js';
import { initPip } from './ui/pip.js';
import { bootBoard } from './ui/board-ui.js';
import { openVault } from './board.js';
import { secureBox } from './native.js';
import { bootCloud } from './ui/cloud-ui.js';
import { bootLive } from './ui/live.js';
import { initNative, isNative } from './ui/native-ui.js';
import { initPerf } from './ui/perf.js';

// =====================================================================
// Pintar
// =====================================================================
const VIEWS = {
  enfocar: () => {},
  progreso: renderProgress,
  ranking: renderRanking,
  perfil: renderProfile,
  ajustes: renderSettings,
};
let currentRoute = null;

function renderAll() {
  const p = prefs();
  FX.setPrefs({ sound: state.settings.sound, vibrate: state.settings.vibrate, reduceMotion: state.settings.reduceMotion, tonePack: p.tonePack });
  // Las animaciones las decide el ajuste "Menos animaciones" de la app (ver hintReducedMotion).
  document.documentElement.classList.toggle('reduce-motion', state.settings.reduceMotion);
  applyTheme(state.settings.theme);
  renderPremium();
  renderHUD();
  renderPole();
  renderPresets();
  renderTimer();
  renderShopBtn();
  if (currentRoute) VIEWS[currentRoute]();
  renderSheetTiles(); // (v4.3) los botones de las secciones que en el celular se abren como ventana
}

// =====================================================================
// Navegación
// =====================================================================
function route(fromUser) {
  let name = (location.hash.match(/^#\/([a-z]+)/) || [])[1];
  if (name === 'tienda') { // la tienda vive en Enfocar (las gemas de la barra llevan aquí)
    history.replaceState(null, '', '#/enfocar');
    name = 'enfocar';
    setTimeout(openTray, 0);
  }
  const r = Object.hasOwn(VIEWS, name || '') ? name : 'enfocar';
  if (r === currentRoute) return;
  currentRoute = r;
  for (const v of $$('.view')) v.hidden = v.dataset.view !== r;
  const tabRoute = r === 'ajustes' ? 'perfil' : r; // Ajustes vive dentro de Perfil
  const nav = $('.tabs');
  $$('.tab').forEach((t, i) => {
    if (t.dataset.route !== tabRoute) { t.removeAttribute('aria-current'); return; }
    t.setAttribute('aria-current', 'page');
    nav.style.setProperty('--tab', String(i)); // la lente viaja hasta aquí
  });
  // Al abrir la app la lente aparece en su sitio; desde el primer cambio, viaja
  if (fromUser) nav.classList.add('is-live');
  document.body.dataset.route = r;
  VIEWS[r]();
  renderSheetTiles();
  if (fromUser) {
    $('#main').focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }
}

// =====================================================================
// Service worker (con Trusted Types: solo se permite esta URL exacta)
// =====================================================================
function registerServiceWorker() {
  // En la app de Android los archivos ya están dentro del teléfono: no hace falta (v4.1)
  if (isNative() || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  let url = './service-worker.js';
  if (window.trustedTypes && window.trustedTypes.createPolicy) {
    const policy = window.trustedTypes.createPolicy('st-sw', {
      createScriptURL: (u) => {
        if (u === './service-worker.js') return u;
        throw new TypeError('URL de service worker no permitida');
      },
    });
    url = policy.createScriptURL(url);
  }
  navigator.serviceWorker.register(url, { scope: './' }).catch(() => { /* la app sigue funcionando sin modo offline */ });
}

// =====================================================================
// Eventos globales
// =====================================================================
function bindGlobal() {
  window.addEventListener('hashchange', () => route(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    tick();
    if (session.running) wakeLock(true);
    renderHUD();
    renderPole();
    renderToday();
    checkPet();
  });
  // Otra pestaña cambió los datos: nos sincronizamos.
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) reloadFromStore();
    else if (e.key === TIMER_KEY) {
      session.syncFromStore();
      renderTimer();
    }
  });
  // Barra espaciadora: empezar / pausar (solo en Enfocar y fuera de campos o botones).
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || currentRoute !== 'enfocar' || dlg.open) return;
    const tag = (e.target && e.target.tagName) || '';
    if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A', 'SUMMARY'].includes(tag)) return;
    e.preventDefault();
    startOrToggle();
  });
  document.addEventListener('pointerdown', () => FX.sfx.unlock(), { once: true });
}

// =====================================================================
// Temporadas, guardado del día y animaciones
// =====================================================================
/** Si empezó una temporada nueva, se cierra la anterior (con su ceremonia). */
function checkSeason() {
  if (!state.profile.onboarded) return;
  if (state.progress.season === seasonFor(new Date(), config.season.months).id) return;
  mutate((s) => E.rolloverSeason(s, new Date(), config.season.months));
}

/**
 * Guardado automático del día: cada minuto estudiado ya se guarda al instante. Cuando cambia
 * el día, avisamos que el total de ayer quedó guardado en el calendario.
 */
function checkNewDay() {
  const now = today();
  const last = store.pref.get('last_day');
  if (last === now) return;
  store.pref.set('last_day', now);
  const d = last && U.isDateKey(last) ? state.daily[last] : null;
  if (d && d.studySec >= 60) {
    toast(t('Guardado automático: el {day} estudiaste {time}. Ya está en tu calendario.', { day: isSpanish ? U.formatDayLong(last).toLowerCase() : U.formatDayLong(last), time: U.formatMinutes(d.studySec / 60) }), 'good', { icon: 'calendario', ms: 6500 });
  }
}

/**
 * (v4.2.1) En el celular, mientras escribes en un campo, el paisaje, la fogata y la nieve se quedan
 * quietos: así el teclado responde al instante (en celulares sencillos las animaciones lo frenaban).
 * Vuelven a moverse 2 segundos después de la última tecla (o al salir del campo).
 *
 * (v4.9.1) La marca "is-typing" va SOLO en el paisaje y en la escena de entrada, no en <html>: medido,
 * cambiar una clase de <html> que usan reglas con "*" obligaba a recalcular los estilos de TODA la
 * página (~6 ms en un computador, ~50 ms en un celular medio) justo al empezar a escribir y en cada
 * pausa: eran los "microlags" al escribir el usuario. Ahora cuesta casi nada. La nieve se entera por
 * el atributo data-typing de <html>, que ninguna regla de CSS usa (no hace recalcular nada).
 */
function watchTyping() {
  if (!window.matchMedia || !window.matchMedia('(pointer: coarse)').matches) return;
  const html = document.documentElement;
  const roots = () => document.querySelectorAll('.scenery, .gate-scene');
  let timer = 0;
  let on = false;
  const set = (value) => {
    if (on === value) return;
    on = value;
    html.toggleAttribute('data-typing', value);
    for (const r of roots()) r.classList.toggle('is-typing', value);
  };
  const stop = () => { clearTimeout(timer); set(false); };
  const typing = (e) => {
    if (!e.target || !e.target.matches || !e.target.matches('input, textarea')) return;
    set(true);
    clearTimeout(timer);
    timer = setTimeout(stop, 2000);
  };
  document.addEventListener('keydown', typing, true);
  document.addEventListener('input', typing, true);
  document.addEventListener('focusout', stop, true);
}

/**
 * (v4.2) Tu mascota: ordena sus registros (la que no está contigo descansa), vuelve a pintar su
 * cara (el hambre cambia con el tiempo) y, si se murió, lo avisa una sola vez.
 */
function checkPet() {
  if (!state.profile.onboarded) return;
  if (needsSettle(state)) mutate((s) => E.settlePets(s));
  else {
    renderBuddy();
    renderShopBtn();
  }
  const petId = currentPetId(state);
  const st = petStatus(state, petId);
  if (!st.dead) return;
  const mark = `${petId}@${st.diedAt}`;
  if (store.pref.get('pet_rip') === mark) return;
  store.pref.set('pet_rip', mark);
  const who = petLabel(petId);
  toast(t('{pet} se murió de hambre. Tócalo para revivirlo con gemas.', { pet: who[0].toLocaleUpperCase() + who.slice(1) }), 'warn', { icon: 'alerta', ms: 8000 });
}

/**
 * Windows, macOS, Android e iOS tienen un ajuste para "reducir movimiento". Antes la app lo
 * obedecía en silencio y el paisaje se quedaba quieto. Ahora el control es "Menos animaciones"
 * en Ajustes (cumple WCAG 2.2.2: hay una forma de detener el movimiento), y si el sistema lo
 * pide, se avisa una sola vez dónde está.
 */
function hintReducedMotion() {
  const asks = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!asks || state.settings.reduceMotion || store.pref.get('motion_hint')) return;
  store.pref.set('motion_hint', '1');
  setTimeout(() => toast('Tu dispositivo pide menos movimiento. Si los animales y la nieve te molestan, activa "Menos animaciones" en Ajustes.', 'info', { icon: 'pinguino', ms: 8000 }), 2500);
}

/** Bienvenida, inicio de sesión u oferta de crear cuenta, según el caso. */
async function greet() {
  // (v4.9.0) ¿Vuelve de entrar con Google, Microsoft o Discord? (en la web, la página se recargó)
  // Si entró, la cuenta ya quedó lista y abierta: lo de abajo sigue como siempre (sin pedir nada)
  const back = await resumeOAuth().catch(() => null);
  if (back) await oauthReturn(back).catch(() => false);
  if (!state.profile.onboarded) return onboarding();
  if (state.account) return loginGate().then(maybePaywall);
  if (!store.tab.get('acc_later')) return createAccountFlow().then(() => store.tab.set('acc_later', '1'));
  if (!store.persistent) toast('Este navegador no permite guardar datos: tu progreso se perderá al cerrar.', 'warn', { ms: 7000 });
}

/** (QA-010) Términos, Privacidad, Normas y Eliminar cuenta tienen versión en español y en inglés (#english).
 * Con la app en cualquier idioma que no sea español, los enlaces abren directo la versión en inglés. */
const legalHref = (page) => (isSpanish ? page : `${page.split('#')[0]}#english`);
function legalInLanguage() {
  if (isSpanish) return;
  document.querySelectorAll('a[data-page]').forEach((a) => a.setAttribute('href', legalHref(a.dataset.page)));
  // Los enlaces que se crean después (en las ventanas): se ajustan al tocarlos, antes de abrirse
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[data-page]') : null;
    if (a) a.setAttribute('href', legalHref(a.dataset.page));
  }, true);
}

/** Corre algo cuando la página terminó de cargar y hay un respiro (como mucho, 4 s después). */
function afterLoad(fn) {
  const soon = () => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 1500));
  if (document.readyState === 'complete') soon();
  else window.addEventListener('load', soon, { once: true });
}

function boot() {
  initPerf(); // (v5.1.0) modo liviano en celulares modestos (antes de armar el paisaje y la nieve)
  translateDom(); // textos fijos del HTML en el idioma elegido (antes de pintar)
  legalInLanguage(); // (QA-010) las páginas legales se abren en su versión en inglés si la app no está en español
  mountGateNight(); // (Fase 8b) la aurora viva y las estrellas de la entrada, debajo de la nieve
  mountGateSnow(); // nevada suave de la pantalla de entrada
  watchTyping(); // en el celular, el paisaje se queda quieto mientras escribes
  initSheets(); // (v4.3) en el celular, varias secciones se abren como ventana
  configure({ render: renderAll, play });
  initPlayPremium(); // (v4.7.0) en la app de Android con cobro, Premium lo decide el servidor (antes de pintar)
  initNative(); // solo dentro de la app de Android: botón atrás, avisos, vibración
  bindHUD();
  updatePhase();
  setInterval(() => { updatePhase(); checkNewDay(); checkSeason(); checkPet(); }, 60 * 1000);
  startChatter(() => session.running && session.state.mode === 'study');
  for (const bind of [bindPremium, bindSound, bindReminders, bindFocus, bindProgress, bindActivity, bindProfile, bindRanking, bindSettings, bindFeeding, bindAds, bindChest, bindGems, bindGlobal]) bind();
  initPip(); // (v4.4.1) "Siempre encima" (solo donde el navegador lo permite)
  renderAll();
  route(false);
  setInterval(tick, 250);
  setInterval(checkReminder, 20 * 1000);
  const openedBusy = session.running || session.isDue();
  if (session.isDue()) onDue();
  checkNewDay();
  // Cuentas en línea (v4.0) primero: si hay progreso más nuevo en la nube, se trae antes del ranking.
  // (v4.5) Después, el reloj en vivo con tus otros aparatos.
  // (v4.5.1) Si tu nombre ya no está permitido (normas nuevas), se pide otro antes de unirte al ranking.
  // (v4.9.0) El reloj en vivo y la revisión de Premium arrancan en paralelo: antes el ranking, Premium
  // y los anuncios esperaban a que el reloj terminara de hablar con el servidor (varias idas y vueltas
  // seguidas; con internet del celular eran segundos).
  // (v6.0.0) En Android, a veces sale antes un anuncio corto encima de la pantalla de carga (js/ads.js).
  // La entrada y sus ventanas esperan a que se cierre. Casi siempre es null y no se espera nada.
  const ad = openingAd(openedBusy, () => !session.running);
  let premiumReady = null;
  Promise.resolve(ad ? ad.catch(() => {}).then(greet) : greet()).then(bootCloud).then(() => {
    bootLive().catch(() => {});
    premiumReady = bootPlayPremium().catch(() => {});
    return renameIfBlocked().catch(() => {});
  }).then(bootBoard).catch(() => {}).finally(() => {
    checkSeason(); checkPet();
    // (v4.5.3) Anuncios (solo en la app de Android, 13+): el consentimiento de Google, si tu país lo
    // pide, y AdMob. Se espera un momento para que la racha apagada ya ofrezca "Ver un anuncio".
    // (v4.5.2) Si tu racha se apagó ayer, tu compañero te cuenta y puedes revivirla (después de traer
    // el progreso de la nube: quizá estudiaste en otro aparato)
    // (v4.7.0) Primero se pregunta al servidor por tu Premium pagado (así nadie con Premium ve el
    // anuncio del descanso), después los anuncios.
    (premiumReady || bootPlayPremium()).catch(() => {}).then(() => bootGems()).catch(() => {}).then(() => bootAds()).catch(() => false).then(() => checkStreak({ running: session.running })).catch(() => {});
  });
  syncStorePremium(); // con cobro real: Premium sigue a la suscripción de Microsoft Store
  hintReducedMotion();
  // La copia para usar sin conexión (5 MB) se guarda cuando la app ya está quieta: así no le quita internet
  // ni procesador a los primeros toques
  afterLoad(registerServiceWorker);
  // La pantalla de carga ya cumplió: se va del todo (si no, su barra seguía animándose escondida)
  const open = () => {
    document.documentElement.classList.add('is-ready');
    setTimeout(() => $('#bootLoad')?.remove(), 400);
  };
  if (ad) {
    $('#bootLoad').style.pointerEvents = 'auto'; // lo de abajo todavía no se ve: que no se toque a ciegas
    ad.catch(() => {}).then(open);
  } else open();
}

// (v6.0.0) En Android, la sesión de la cuenta está cifrada con el Keystore: se abre antes de arrancar
// (en la web no se espera nada). Si algo falla, la app arranca igual.
if (isNative()) await secureBox('session').then(openVault).catch(() => false);
boot();
