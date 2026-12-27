/*
 * FrostPom (v5.1.0) — el modo liviano: que la app vaya fluida hasta en el celular más modesto.
 *
 * Se enciende solo (clase .perf-lite en <html>) cuando:
 *  - el teléfono es modesto: 3 GB de memoria o menos (el navegador dice 2) o 4 núcleos o menos;
 *  - el sistema pide ahorrar datos ("Ahorro de datos" / prefers-reduced-data);
 *  - o, en cualquier otro teléfono, los primeros segundos de la app salen a tirones (menos de ~35
 *    cuadros por segundo; si va clarísimo, se decide antes). Esa medida se recuerda 7 días y después se vuelve a medir.
 *
 * Qué cambia con el modo liviano (css/scenery.css, snow.js y effects.js):
 *  - menos de la mitad de copos de nieve, y se repintan 18 veces por segundo (antes 24);
 *  - caminan 2 animales en vez de 4, sin saltitos ni bamboleo;
 *  - la fogata sin humo, chispas ni resplandor; sin ráfagas de viento ni el humo de la fábrica;
 *  - menos confeti en las celebraciones.
 * "Menos animaciones" (Ajustes) sigue quitándolas todas. Para pruebas: localStorage st2_perf =
 * 'lite' o 'full' fuerza un modo (y no se mide).
 */
const KEY = 'st2_perf_lite'; // { at } = cuándo la medida encendió el modo liviano
const FORCE = 'st2_perf';
const REMEASURE_MS = 7 * 86400_000;

function read(k) {
  try { return localStorage.getItem(k); } catch { return null; }
}
function write(k, v) {
  try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* sin almacenamiento */ }
}

/** ¿El teléfono es modesto o el sistema pide ahorrar? (sin medir nada) */
export function modestDevice(n = typeof navigator !== 'undefined' ? navigator : {}, mm = typeof matchMedia === 'function' ? matchMedia : null) {
  const mem = Number(n.deviceMemory) || 0;
  const cores = Number(n.hardwareConcurrency) || 0;
  const saveData = !!(n.connection && n.connection.saveData);
  let reducedData = false;
  try { reducedData = !!(mm && mm('(prefers-reduced-data: reduce)').matches); } catch { /* sin media query */ }
  return (mem > 0 && mem <= 2) || (cores > 0 && cores <= 4) || saveData || reducedData;
}

/** ¿La medida de hace menos de 7 días dijo que este teléfono va lento? */
function measuredSlow(now = Date.now()) {
  const at = Number(read(KEY)) || 0;
  return at > 0 && now - at < REMEASURE_MS;
}

const forced = typeof window !== 'undefined' ? read(FORCE) : null;
let lite = typeof window !== 'undefined'
  && (forced === 'lite' || (forced !== 'full' && (modestDevice() || measuredSlow())));
const listeners = new Set();

/** ¿Está encendido el modo liviano? */
export const isLite = () => lite;
/** Avisa cuando se enciende (por ejemplo, la nieve se rearma con menos copos). */
export function onLiteChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function setLite(on) {
  if (lite === on) return;
  lite = on;
  document.documentElement.classList.toggle('perf-lite', lite);
  for (const fn of listeners) { try { fn(lite); } catch { /* que un oyente no rompa a los demás */ } }
}

/**
 * Decide con los tiempos entre cuadros (ms): va lento si la mitad de los cuadros tarda más de
 * 28 ms (menos de ~35 por segundo) o si más de 1 de cada 5 tarda más de 50 ms (tirones).
 */
export function slowFrames(gaps) {
  if (!gaps || gaps.length < 30) return false;
  const sorted = [...gaps].sort((a, b) => a - b);
  const median = sorted[sorted.length >> 1];
  const janky = gaps.filter((g) => g > 50).length / gaps.length;
  return median > 28 || janky > 0.2;
}

/**
 * ¿Va tan lento que no hace falta seguir midiendo? Bastan 2 segundos si la mitad de los cuadros tarda más de
 * 45 ms (menos de ~22 por segundo). Pasa en computadores sin tarjeta gráfica: a 10 por segundo, juntar los
 * 120 cuadros tomaba 12 segundos de tirones.
 */
export function clearlySlow(gaps) {
  if (!gaps || gaps.length < 15 || gaps.reduce((sum, g) => sum + g, 0) < 2000) return false;
  return [...gaps].sort((a, b) => a - b)[gaps.length >> 1] > 45;
}

/** Mide unos 120 cuadros con la app a la vista, 3 s después de abrir (una vez por arranque). */
function measure() {
  if (typeof requestAnimationFrame !== 'function') return;
  const gaps = [];
  let last = 0;
  const step = (t) => {
    if (document.hidden) { last = 0; requestAnimationFrame(step); return; } // en segundo plano no se mide: sigue al volver
    if (last) gaps.push(t - last);
    last = t;
    const slow = clearlySlow(gaps);
    if (!slow && gaps.length < 120) { requestAnimationFrame(step); return; }
    if (slow || slowFrames(gaps)) {
      write(KEY, String(Date.now()));
      setLite(true);
    }
  };
  setTimeout(() => {
    if (!document.hidden) requestAnimationFrame(step);
    else document.addEventListener('visibilitychange', function again() {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', again);
      requestAnimationFrame(step);
    });
  }, 3000);
}

/** Al arrancar la app (main.js): pone la clase y, si hace falta, mide. */
export function initPerf() {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('perf-lite', lite);
  if (!lite && forced !== 'full' && !measuredSlow()) {
    if (read(KEY)) write(KEY, null); // la medida venció: se mide de nuevo
    measure();
  }
}
