/*
 * FrostPom — la nieve, dibujada en un solo <canvas> (v4.2.1, para que el celular no se ponga lento).
 *
 * Antes cada copo era un elemento con su propia animación de CSS: hasta 150 en el paisaje y 40
 * (con dos animaciones cada uno) en la pantalla de entrada. En un computador no se notaba, pero en
 * un celular el navegador tenía que recalcular cada copo en cada cuadro y se ponía lento todo,
 * hasta el teclado. Ahora un solo dibujo se repinta unas 30 veces por segundo, con todos los copos
 * de una vez (y se detiene cuando no se ve).
 *
 * Se ve igual: tres profundidades (lejos: pequeños y lentos; cerca: grandes, desenfocados y
 * rápidos), cada copo se balancea de lado y el viento los inclina según el clima.
 */
import { isLite, onLiteChange } from './perf.js';

// radio (px), opacidad, velocidad de caída (px/s), balanceo (px), borde difuminado
const LAYERS = {
  // la nevada suave de la entrada: los de adelante, grandes y desenfocados (como fuera de foco)
  gate: [
    { r: [1.1, 1.8], op: [0.5, 0.75], v: [38, 54], sway: [5, 11], soft: false },   // lejos
    { r: [2.0, 2.9], op: [0.72, 0.9], v: [58, 82], sway: [8, 16], soft: false },   // en medio
    { r: [4.2, 6.2], op: [0.38, 0.55], v: [88, 116], sway: [14, 24], soft: true }, // cerca
  ],
  // el paisaje de adentro: copos nítidos, como antes
  scene: [
    { r: [1.0, 1.5], op: [0.55, 0.65], v: [42, 60], sway: [3, 8], soft: false },
    { r: [1.6, 2.3], op: [0.8, 0.9], v: [60, 85], sway: [5, 12], soft: false },
    { r: [2.3, 3.0], op: [0.9, 0.97], v: [85, 115], sway: [8, 16], soft: false },
  ],
};

// Copos por cada 100.000 px² de pantalla en cada profundidad, viento (px/s) y rapidez.
// (v5.1.0) 30 % menos copos que antes: en un celular (≈ 380.000 px²) la nieve ligera da unos 20
// copos, la media 55 y la fuerte 100 (y con el modo liviano, menos de la mitad: ver perf.js).
// size = qué tan grandes (como antes: la nieve media ×1,3 y la fuerte ×1,8).
export const WEATHER = Object.freeze({
  clear: { n: [0, 0, 0], wind: 0, speed: 1, size: 1 },
  light: { n: [2.8, 1.8, 1.1], wind: 6, speed: 1, size: 1 },
  medium: { n: [6.3, 4.9, 3.5], wind: 14, speed: 1.1, size: 1.3 },
  heavy: { n: [10.5, 9, 7.7], wind: 46, speed: 1.6, size: 1.8 },
  gate: { n: [3.7, 2.6, 1.1], wind: 4, speed: 0.72, size: 1 }, // la nevada suave de la entrada
});
// En pantallas muy grandes no se dibujan más (v5.1.0: antes 260; con el modo liviano, 70)
const maxFlakes = () => (isLite() ? 70 : 170);
/**
 * (v4.9.0) Medido con la CPU de un celular medio (Chrome, 6 veces más lento): con la app quieta en
 * Enfocar, la nieve tenía ocupado el hilo principal ~75 % del tiempo, y eso hacía que todo (tocar,
 * escribir, cambiar de pestaña) se sintiera lento. Ahora:
 *  - el dibujo se pide solo cuando toca (un temporizador), no 60 veces por segundo;
 *  - en celulares, 24 cuadros por segundo y a la resolución de la pantalla (los copos son borrosos);
 *  - en celulares modestos (4 núcleos o menos, o 2 GB o menos), menos copos.
 * (v5.1.0) El "modo liviano" (perf.js) decide eso para toda la app: 40 % de los copos y 18 cuadros
 * por segundo; y si la app nota que el celular va a tirones, lo enciende sola.
 */
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const fps = () => (isLite() ? 18 : coarse() ? 24 : 30);
const density = () => (isLite() ? 0.4 : 1);

/** Copo pre-dibujado (borde nítido o difuminado), para no calcular el degradado en cada cuadro. */
function dot(color, soft) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, color);
  grad.addColorStop(soft ? 0.22 : 0.55, color);
  grad.addColorStop(soft ? 0.5 : 0.78, soft ? 'rgba(255,255,255,0.45)' : color);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}

/** Aleatorio con semilla (la nieve queda bien repartida y no cambia al recargar). */
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * (v5.1.0) Cuántos copos hay en cada profundidad (n) y, si pasan del máximo, cada cuántos se deja
 * uno (keep). total = los que quedan. Lo usan el dibujo de aquí y el del worker (snow-worker.js).
 */
export function plan(current, W, H, { dens = current === 'gate' && isLite() ? 0.6 : density(), max = maxFlakes() } = {}) {
  // (la nevada de la entrada, que se ve poco rato, conserva un poco más de copos en el modo liviano)
  const w = WEATHER[current] || WEATHER.light;
  const area = (W * H) / 100000;
  const n = w.n.map((x) => Math.round(x * area * dens));
  const all = n[0] + n[1] + n[2];
  const keep = all > max ? Math.ceil(all / max) : 1;
  return { n, keep, total: keep > 1 ? Math.ceil(all / keep) : all };
}

// (v5.1.0) La nieve en otro hilo (snow-worker.js), si el navegador puede. Con Trusted Types (la CSP
// de la app) solo se permite esta URL exacta, igual que el service worker en main.js.
const WORKER_URL = './js/ui/snow-worker.js';
let workerPolicy = null;
function workerUrl() {
  if (typeof window !== 'undefined' && window.trustedTypes && window.trustedTypes.createPolicy) {
    workerPolicy = workerPolicy || window.trustedTypes.createPolicy('st-snow', {
      createScriptURL: (u) => {
        if (u === WORKER_URL) return u;
        throw new TypeError('URL de worker no permitida');
      },
    });
    return workerPolicy.createScriptURL(WORKER_URL);
  }
  return WORKER_URL;
}
const canUseWorker = () => typeof Worker === 'function' && typeof OffscreenCanvas === 'function'
  && typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.transferControlToOffscreen === 'function';

/**
 * (v5.3.0) En Android la nieve se dibuja aquí, no en el worker. En un Samsung A33 (SM-A336M), al
 * cerrar el teclado (escribir la duración de "Mi ritmo" y Enter) el lienzo que dibujaba el worker
 * (OffscreenCanvas) se quedaba BLANCO encima del paisaje: con la capa oscura del tema oscuro se veía
 * gris y titilaba, hasta cerrar la app. Con "Menos animaciones" (sin nieve) se veía bien. El lienzo
 * de siempre es el camino que Android tiene más probado.
 * Para pruebas: localStorage st2_snow = 'worker' o 'main' fuerza uno de los dos.
 */
export function preferWorker(ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '', forced = readForce()) {
  if (forced === 'main') return false;
  if (forced === 'worker') return true;
  return !/Android/i.test(ua);
}
function readForce() {
  try { return typeof localStorage !== 'undefined' ? localStorage.getItem('st2_snow') : null; } catch { return null; }
}

/**
 * (v5.3.0) El tamaño con el que se dibuja la nieve. En el celular, el teclado encoge la pantalla de
 * alto (y al subir o bajar manda muchos "resize" seguidos): el lienzo NO se achica, se queda con el
 * alto mayor para ese ancho (lo que sobra queda escondido detrás del teclado). Así no se rehace el
 * lienzo una y otra vez mientras se mueve el teclado, que es lo que más le cuesta al celular.
 */
export function stableSize(prevW, prevH, nw, nh, phone) {
  if (phone && prevW === nw && prevH > nh) return { W: prevW, H: prevH };
  return { W: nw, H: nh };
}

/** (v5.3.0) Los "resize" de un teclado que sube o baja llegan en ráfaga: se espera a que terminen. */
function onResizeSettled(fn, ms = 160) {
  let t = 0;
  window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(fn, ms); });
}

/** (v5.3.0) Si el celular pierde el dibujo del lienzo, se esconde (nunca un rectángulo blanco). */
function guardContext(canvas, onRestored) {
  canvas.addEventListener('contextlost', () => { canvas.style.visibility = 'hidden'; });
  canvas.addEventListener('contextrestored', () => { canvas.style.visibility = ''; onRestored(); });
}

/**
 * Crea la nieve dentro de `host` (ocupa todo su tamaño).
 *   weather: 'clear' | 'light' | 'medium' | 'heavy' | 'gate'
 *   active(): ¿se debe animar ahora? (por ejemplo, solo si se ve la pantalla de entrada)
 * Devuelve { setWeather, setDirty, refresh, flakes, canvas }.
 * (v5.1.0) Si el navegador puede, la dibuja un worker (otro hilo): ver snow-worker.js.
 */
export function createSnow(host, opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = opts.className || 'snow';
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  if (canUseWorker() && preferWorker()) {
    try {
      return workerSnow(host, canvas, opts);
    } catch {
      // Sin worker (bloqueado o sin soporte): se dibuja aquí, como antes. El lienzo pudo quedar
      // transferido: se cambia por uno nuevo.
      const fresh = document.createElement('canvas');
      fresh.className = canvas.className;
      fresh.setAttribute('aria-hidden', 'true');
      canvas.replaceWith(fresh);
      return mainSnow(host, fresh, opts);
    }
  }
  return mainSnow(host, canvas, opts);
}

/** (v5.1.0) La nieve dibujada por snow-worker.js: aquí solo se mide, se decide y se avisa. */
function workerSnow(host, canvas, { weather = 'light', active = () => true, seed = 2026 } = {}) {
  const worker = new Worker(workerUrl());
  const off = canvas.transferControlToOffscreen();
  let current = WEATHER[weather] ? weather : 'light';
  let W = 0;
  let H = 0;
  let scale = 1;
  let p = { n: [0, 0, 0], keep: 1, total: 0 };
  let lastRun = null;
  worker.onmessage = (e) => {
    const t = e.data && e.data.type;
    if (t === 'drawn') canvas.dataset.drawn = '1';
    // (v5.3.0) el worker perdió el dibujo: el lienzo se esconde hasta que lo recupere
    else if (t === 'lost') canvas.style.visibility = 'hidden';
    else if (t === 'restored') canvas.style.visibility = '';
  };
  worker.postMessage({ type: 'init', canvas: off, seed, layers: LAYERS, weather: WEATHER, current, tint: 'white', fps: fps() }, [off]);

  const reduce = () => document.documentElement.classList.contains('reduce-motion');
  const running = () => !document.hidden && !reduce() && current !== 'clear' && W > 0 && active();
  function count() {
    p = plan(current, W, H);
    canvas.dataset.flakes = String(p.total);
    return p;
  }
  function resize() {
    const rect = host.getBoundingClientRect();
    const nw = Math.round(rect.width);
    const nh = Math.round(rect.height);
    if (!nw || !nh) return false;
    const ns = coarse() ? 1 : Math.min(window.devicePixelRatio || 1, 1.25);
    const next = stableSize(W, H, nw, nh, coarse());
    if (next.W !== W || next.H !== H || ns !== scale) {
      W = next.W; H = next.H; scale = ns;
      canvas.style.height = `${H}px`; // (v5.3.0) mide lo mismo que su dibujo (no se estira con el teclado)
      count();
      worker.postMessage({ type: 'size', W, H, scale, n: p.n, keep: p.keep });
    }
    return true;
  }
  let measuring = 0;
  function refresh() {
    if (!W || !H) {
      if (!measuring) measuring = requestAnimationFrame(() => { measuring = 0; if (resize()) refresh(); });
      return;
    }
    const on = running();
    if (on === lastRun) return;
    lastRun = on;
    worker.postMessage({ type: 'run', on });
  }
  onResizeSettled(() => { resize(); refresh(); });
  onLiteChange(() => { if (W) { count(); worker.postMessage({ type: 'fps', fps: fps(), n: p.n, keep: p.keep }); } });
  document.addEventListener('visibilitychange', refresh);
  new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-typing'] });

  return {
    canvas,
    get flakes() { return p.total; },
    setWeather(next) {
      if (!WEATHER[next] || next === current) return;
      current = next;
      if (W) { count(); worker.postMessage({ type: 'weather', current, n: p.n, keep: p.keep }); }
      lastRun = null;
      refresh();
    },
    setDirty(dirty) { worker.postMessage({ type: 'tint', tint: dirty ? 'ash' : 'white' }); },
    refresh,
  };
}

/** La nieve dibujada aquí mismo (navegadores sin OffscreenCanvas y, desde la v5.3.0, Android). */
function mainSnow(host, canvas, { weather = 'light', active = () => true, seed = 2026 } = {}) {
  const ctx = canvas.getContext('2d');
  const sprites = { white: [dot('#ffffff', false), dot('#ffffff', true)], ash: [dot('#7D7666', false), dot('#8B8472', true)] };
  let tint = 'white';
  let W = 0;
  let H = 0;
  let scale = 1;
  let list = [];
  let current = WEATHER[weather] ? weather : 'light';
  let raf = 0;
  let last = 0;

  const reduce = () => document.documentElement.classList.contains('reduce-motion');

  function build() {
    const rnd = seeded(seed);
    const pick = ([a, b]) => a + (b - a) * rnd();
    const w = WEATHER[current];
    const p = plan(current, W, H);
    list = [];
    LAYERS[current === 'gate' ? 'gate' : 'scene'].forEach((L, layer) => {
      const n = p.n[layer];
      for (let i = 0; i < n; i++) {
        list.push({
          layer, soft: L.soft,
          x: ((i + rnd() * 0.9) / Math.max(1, n)) * (W + 60) - 30, // repartidos a lo ancho, sin amontonarse
          y: rnd() * (H + 40) - 20,
          r: pick(L.r) * w.size, op: pick(L.op), v: pick(L.v),
          sway: pick(L.sway), phase: rnd() * Math.PI * 2, swayT: pick([3.2, 6]),
        });
      }
    });
    if (p.keep > 1) list = list.filter((_, i) => i % p.keep === 0);
    canvas.dataset.flakes = String(list.length);
  }

  function resize() {
    const rect = host.getBoundingClientRect();
    const nw = Math.round(rect.width);
    const nh = Math.round(rect.height);
    if (!nw || !nh) return false;
    const ns = coarse() ? 1 : Math.min(window.devicePixelRatio || 1, 1.25); // copos difuminados: no hace falta más resolución
    const next = stableSize(W, H, nw, nh, coarse());
    if (next.W !== W || next.H !== H || ns !== scale) {
      W = next.W;
      H = next.H;
      scale = ns;
      canvas.width = Math.round(W * scale);
      canvas.height = Math.round(H * scale);
      canvas.style.height = `${H}px`; // (v5.3.0) mide lo mismo que su dibujo (no se estira con el teclado)
      build();
    }
    return true;
  }

  function draw(dt, t) {
    const w = WEATHER[current];
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const sp = sprites[tint];
    for (const f of list) {
      f.y += f.v * w.speed * dt;
      f.x += w.wind * (0.5 + f.layer * 0.35) * dt;
      if (f.y > H + 12) { f.y = -12; }
      if (f.x > W + 30) f.x -= W + 60;
      else if (f.x < -30) f.x += W + 60;
      const sx = Math.sin(t / f.swayT + f.phase) * f.sway;
      const d = f.r * 2;
      ctx.globalAlpha = f.op;
      ctx.drawImage(sp[f.soft ? 1 : 0], f.x + sx - f.r, f.y - f.r, d, d);
    }
    ctx.globalAlpha = 1;
  }

  let wait = 0; // el temporizador hasta el próximo cuadro
  function frame(now) {
    raf = 0;
    if (!running()) { ctx.clearRect(0, 0, canvas.width, canvas.height); return; }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / fps();
    last = now;
    draw(dt, now / 1000);
    schedule();
  }
  // (v4.9.0) El próximo cuadro se pide justo cuando toca (y se dibuja al ritmo de la pantalla)
  function schedule() {
    clearTimeout(wait);
    wait = setTimeout(() => { wait = 0; if (!raf) raf = requestAnimationFrame(frame); }, Math.max(0, 1000 / fps() - 8));
  }

  const running = () => !document.hidden && !reduce() && current !== 'clear' && W > 0 && active();

  /** Revisa si hay que empezar a animar (al cambiar de pantalla, de clima o de ajuste). */
  let measuring = 0;
  function refresh() {
    if (!W || !H) {
      // (v4.9.0) La primera medida va en el próximo cuadro: medir mientras la app todavía se arma
      // obligaba al navegador a calcular toda la página una vez de más al abrir
      if (!measuring) measuring = requestAnimationFrame(() => { measuring = 0; if (resize()) refresh(); });
      return;
    }
    if (raf || wait || !running()) return;
    last = 0;
    raf = requestAnimationFrame(frame);
  }

  onResizeSettled(() => { resize(); refresh(); });
  guardContext(canvas, () => { last = 0; refresh(); });
  onLiteChange(() => { if (W) build(); }); // (v5.1.0) el modo liviano se encendió: menos copos
  document.addEventListener('visibilitychange', refresh);
  // (v4.9.1) también data-typing: mientras escribes en el celular se queda quieta (ver main.js)
  new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-typing'] });

  return {
    canvas,
    get flakes() { return list.length; },
    setWeather(next) {
      if (!WEATHER[next] || next === current) return;
      current = next;
      if (W) build();
      refresh();
    },
    setDirty(dirty) { tint = dirty ? 'ash' : 'white'; },
    refresh,
  };
}
