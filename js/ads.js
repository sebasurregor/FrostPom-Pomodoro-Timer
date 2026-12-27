/*
 * FrostPom — anuncios de Google AdMob (v4.5.3), SOLO en la app de Android.
 *
 * Las reglas (quién, cuántos, cuándo) están en js/ad-rules.js; este archivo habla con el
 * complemento @capacitor-community/admob. Decisiones del autor y paso a paso: docs/ANUNCIOS.md
 *
 *  - En la web y en Microsoft Store no hay anuncios: aquí nada hace nada.
 *  - Menores de 13 y edad desconocida: la app NUNCA inicia AdMob ni pide anuncios (Google recoge
 *    el identificador de publicidad al pedir un anuncio; así nunca se pide para ellos).
 *  - Al abrir la app (13+): primero el mensaje de consentimiento de Google (solo donde la ley lo
 *    pide, como Europa), después se inicia AdMob. Menores de 18 o sin saber la edad: anuncios no
 *    personalizados (npa) y de contenido apto para su edad.
 *  - config.ads.enabled = false (o sin el complemento): nada de anuncios, y los botones de
 *    "Ver un anuncio" no aparecen.
 *  - Ningún error de aquí puede romper la app: si algo falla, simplemente no hay anuncio.
 */
import { config } from './config.js';
import * as NATIVE from './native.js';
import * as R from './ad-rules.js';

// Las unidades de PRUEBA de Google (siempre dan anuncios de prueba)
export const TEST_IDS = Object.freeze({
  app: 'ca-app-pub-3940256099942544~3347511713',
  rewarded: 'ca-app-pub-3940256099942544/5224354917',
  interstitial: 'ca-app-pub-3940256099942544/1033173712',
  appOpen: 'ca-app-pub-3940256099942544/9257395921',
});

const cfg = () => config.ads || {};
const KEY = 'st2_ads'; // contadores de hoy (ad-rules.js)
const KEY_OPEN = 'st2_ads_open'; // (v6.0.0) el anuncio al abrir la app: { opens, at, day, n }
const KEY_CHEST = 'st2_ads_chest'; // (v6.0.0) el cofre que espera: { until }
const KEY_REVIVE = 'st2_ads_revive'; // avance de "revivir con anuncios" { pet: {id, n}, streak: {id, n} }

const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin espacio: no pasa nada */ } };
const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

let plugin = null;
let who = null; // la audiencia de la cuenta con la que se inició (ad-rules.audience)
let started = false;
let starting = null;
let privacyRequired = false;
let why = ''; // (v4.8.2) por qué no se iniciaron (para el diagnóstico de Ajustes → Acerca de)
let whyMsg = '';

/** ¿Esta versión de la app puede mostrar anuncios? (config encendida y app de Android) */
export const enabled = () => !!cfg().enabled && NATIVE.isAndroid();
/** ¿Ya se inició AdMob para esta cuenta? */
export const ready = () => started && !!plugin;

function unit(kind) {
  const id = cfg()[`${kind}Id`];
  return cfg().testing || !id ? TEST_IDS[kind] : id;
}
const adOptions = (kind) => ({ adId: unit(kind), isTesting: !!cfg().testing, npa: !who || who.under18 });

/**
 * Al abrir la app (y con la cuenta lista): consentimiento y AdMob. Devuelve true si se pueden
 * pedir anuncios. Se puede llamar varias veces (lo hace una sola).
 */
export function start(account) {
  if (started) return Promise.resolve(true);
  if (starting) return starting;
  const aud = R.audience(account);
  if (!enabled() || !aud) { why = !enabled() ? '' : 'age'; return Promise.resolve(false); }
  why = 'pending';
  starting = (async () => {
    const box = await NATIVE.adMob(); // { api } (ver native.js: el complemento no se puede "esperar" solo)
    plugin = box ? box.api : null;
    if (!plugin) { why = 'noplugin'; return false; }
    let info = await plugin.requestConsentInfo({ tagForUnderAgeOfConsent: aud.under16 });
    if (info && info.isConsentFormAvailable && info.status === 'REQUIRED') info = await plugin.showConsentForm();
    privacyRequired = !!info && info.privacyOptionsRequirementStatus === 'REQUIRED';
    if (!info || !info.canRequestAds) { why = 'consent'; return false; }
    await plugin.initialize({
      tagForChildDirectedTreatment: false, // la app nunca inicia AdMob para menores de 13
      tagForUnderAgeOfConsent: aud.under16,
      maxAdContentRating: aud.under18 ? 'ParentalGuidance' : 'Teen',
    });
    who = aud;
    started = true;
    why = 'ok';
    return true;
  })().catch((e) => {
    console.info('[FrostPom] AdMob no se pudo iniciar:', (e && e.message) || e);
    why = 'error';
    whyMsg = String((e && (e.message || e.code)) || e || '').slice(0, 80);
    return false;
  }).finally(() => { starting = null; });
  return starting;
}

/**
 * (v4.8.2) Por qué hay o no hay anuncios: 'off' (apagados en config), 'web', 'age' (la cuenta no
 * puede verlos), 'noplugin' (la app se compiló sin AdMob), 'consent', 'error', 'pending' u 'ok'.
 */
export function status() {
  if (!cfg().enabled) return { why: 'off', testing: !!cfg().testing, msg: '' };
  if (!NATIVE.isAndroid()) return { why: 'web', testing: !!cfg().testing, msg: '' };
  return { why: ready() ? 'ok' : (why || 'pending'), testing: !!cfg().testing, msg: whyMsg };
}

/** ¿Hay que mostrar "Opciones de privacidad de los anuncios" en Ajustes? (Europa y similares) */
export const privacyOptions = () => ready() && privacyRequired;
export async function showPrivacyOptions() {
  try { if (plugin) await plugin.showPrivacyOptionsForm(); } catch { /* nada */ }
}

// ---------------------------------------------------------------------
// Anuncios con recompensa (la persona elige verlos)
// ---------------------------------------------------------------------
/**
 * ¿Se puede ofrecer un anuncio con recompensa? reason: 'gems' | 'pet' | 'streak'.
 * Premium también puede (decisión del autor), y para ganar gemas hay un límite al día.
 */
export function canReward(reason) {
  if (!ready()) return false;
  if (reason === 'gems') return gemAdsLeft() > 0;
  return true;
}

let rewardPrep = null; // el que ya se está cargando (para que salga más rápido)
let rewardAt = 0;
const PREP_TTL_MS = 50 * 60_000; // Google los da por 1 hora: se cambian antes
/** Empieza a cargar un anuncio con recompensa (al abrir la tienda o la racha apagada). */
export function warmRewarded() {
  if (!ready() || (rewardPrep && Date.now() - rewardAt < PREP_TTL_MS)) return;
  rewardAt = Date.now();
  const p = plugin.prepareRewardVideoAd(adOptions('rewarded'));
  rewardPrep = p;
  p.catch(() => { if (rewardPrep === p) rewardPrep = null; });
}

/**
 * Muestra un anuncio con recompensa. Devuelve { ok: true } SOLO si se vio completo; si no,
 * { ok: false, reason: 'off' | 'load' | 'cancel' }.
 */
export async function showRewarded() {
  if (!ready()) return { ok: false, reason: 'off' };
  try {
    warmRewarded();
    await rewardPrep;
  } catch {
    rewardPrep = null;
    return { ok: false, reason: 'load' };
  }
  rewardPrep = null;
  try {
    const item = await plugin.showRewardVideoAd();
    return { ok: true, item };
  } catch (e) {
    return { ok: false, reason: /cancel/i.test(String((e && (e.code || e.message)) || '')) ? 'cancel' : 'show' };
  }
}

// Ganar gemas: hasta 5 al día
export const gemAdsLeft = () => R.gemAdsLeft(read(KEY), dayKey());
export const gemsPerAd = () => R.rules().gemsPerAd;
export function noteGemAd() { write(KEY, R.gemAdSeen(read(KEY), dayKey())); }

// (v6.0.0) El cofre: aparece de vez en cuando, espera unos minutos y se abre con un anuncio
/** El cofre que espera ({ until } en ms), o null si no hay o ya se fue. */
export function chest() {
  const c = read(KEY_CHEST);
  return c && Number(c.until) > Date.now() ? { until: Number(c.until) } : null;
}
/** Al terminar un pomodoro: quizá aparece un cofre. Devuelve el cofre nuevo o null. */
export function maybeChest(roll = Math.random()) {
  if (!ready() || chest() || !R.chestDue(read(KEY), dayKey(), roll)) return null;
  write(KEY, R.chestShown(read(KEY), dayKey()));
  const c = { until: Date.now() + R.rules().chestMinutes * 60_000 };
  write(KEY_CHEST, c);
  return c;
}
/** Se abrió (o se fue): ya no hay cofre. */
export function dropChest() { try { localStorage.removeItem(KEY_CHEST); } catch { /* nada */ } }

// Revivir con anuncios: el avance se guarda (por mascota muerta y por racha apagada)
export function reviveProgress(kind, id) {
  const all = read(KEY_REVIVE) || {};
  const p = all[kind];
  return p && p.id === id ? Math.max(0, p.n | 0) : 0;
}
export function noteReviveAd(kind, id) {
  const all = read(KEY_REVIVE) || {};
  const n = reviveProgress(kind, id) + 1;
  write(KEY_REVIVE, { ...all, [kind]: { id, n } });
  return n;
}
export function clearRevive(kind) {
  const all = read(KEY_REVIVE) || {};
  delete all[kind];
  write(KEY_REVIVE, all);
}
export const petReviveAds = () => R.rules().petReviveAds;

// ---------------------------------------------------------------------
// Pantalla completa al empezar el descanso
// ---------------------------------------------------------------------
let interPrep = null;
let interAt = 0;
const INTER_TTL_MS = PREP_TTL_MS;

/** Terminó un pomodoro completo aquí: se anota (para saber cuándo toca el anuncio). */
export function noteStudy(sec) {
  write(KEY, R.noteStudy(read(KEY), dayKey(), sec));
}

/** ¿Toca el anuncio de pantalla completa ahora? Nunca con Premium. */
export function interstitialDue(premium) {
  return ready() && !premium && R.interstitialDue(read(KEY), dayKey());
}

/**
 * Empieza a cargar el anuncio de pantalla completa (al empezar un pomodoro que podría
 * terminar en anuncio), para que al empezar el descanso ya esté listo.
 */
export function warmInterstitial(premium, plannedSec = 0) {
  if (!ready() || premium) return;
  if (interPrep && Date.now() - interAt < INTER_TTL_MS) return;
  const after = R.noteStudy(read(KEY), dayKey(), plannedSec);
  if (!R.interstitialDue(after, dayKey())) return;
  interAt = Date.now();
  const p = plugin.prepareInterstitial(adOptions('interstitial'));
  interPrep = p;
  p.catch(() => { if (interPrep === p) interPrep = null; });
}

/**
 * Muestra el anuncio de pantalla completa y espera a que se cierre (así el descanso empieza
 * después, sin perder ni un segundo). Si no está listo, no se muestra (no se hace esperar a nadie).
 */
export async function showInterstitial() {
  if (!ready() || !interPrep || Date.now() - interAt >= INTER_TTL_MS) return false;
  try { await interPrep; } catch { interPrep = null; return false; }
  interPrep = null;
  const handles = [];
  let finish = () => {};
  const closed = new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => finish(false), 180_000);
    finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      for (const hd of handles) { try { hd.remove(); } catch { /* nada */ } }
      resolve(ok);
    };
  });
  try {
    handles.push(await plugin.addListener('interstitialAdDismissed', () => finish(true)));
    handles.push(await plugin.addListener('interstitialAdFailedToShow', () => finish(false)));
    await plugin.showInterstitial();
  } catch {
    finish(false);
  }
  const ok = await closed;
  if (ok) write(KEY, R.interstitialShown(read(KEY), dayKey()));
  return ok;
}

// ---------------------------------------------------------------------
// (v6.0.0) Un anuncio corto al abrir la app (formato "Al abrir la app" de AdMob)
// ---------------------------------------------------------------------
/** ¿Está encendido? Sin tu unidad de AdMob no hay anuncio: el de prueba de Google NUNCA sale en la app publicada. */
const openOn = () => enabled() && (!!cfg().testing || !!cfg().appOpenId);

/** Se abrió la app: se cuenta. Devuelve true si en esta apertura toca el anuncio. */
export function openingAdDue(account, { premium = false, busy = false } = {}) {
  if (!openOn() || !account) return false;
  const log = R.noteOpen(read(KEY_OPEN), dayKey());
  write(KEY_OPEN, log);
  return !premium && !busy && R.openAudience(R.audience(account)) && R.openAdDue(log, dayKey(), Date.now());
}

/**
 * Lo pide y lo muestra encima de la pantalla de carga. Si en `waitMs` no está listo, la app abre
 * normal y ese anuncio ya no sale (nunca aparece de repente cuando ya estás usando la app).
 * Termina cuando la persona lo cierra; true si salió.
 */
export async function showOpeningAd(account, { waitMs = cfg().openWaitMs || 3000, calm = () => true } = {}) {
  let late = false;
  const load = (async () => {
    if (!await start(account) || late) return false;
    await plugin.loadAppOpen({ adId: unit('appOpen') });
    return true;
  })().catch(() => false);
  let timer = 0;
  const limit = new Promise((r) => { timer = setTimeout(() => { late = true; r(false); }, waitMs); });
  const loaded = await Promise.race([load, limit]);
  clearTimeout(timer);
  if (!loaded || document.visibilityState !== 'visible' || !calm()) return false;
  try {
    // Se anota antes de mostrarlo: si cierras la app con el anuncio abierto, no vuelve a salir enseguida
    write(KEY_OPEN, R.openAdShown(read(KEY_OPEN), dayKey(), Date.now()));
    // El complemento responde cuando se cierra. Si nunca responde, la app no se queda en la carga.
    let guard = 0;
    await Promise.race([plugin.showAppOpen(), new Promise((r) => { guard = setTimeout(r, 90_000); })]);
    clearTimeout(guard);
    return true;
  } catch {
    return false;
  }
}

/** Para las pruebas: olvidar todo lo de esta sesión. */
export function _reset() { plugin = null; who = null; started = false; starting = null; rewardPrep = null; interPrep = null; privacyRequired = false; why = ''; whyMsg = ''; }
