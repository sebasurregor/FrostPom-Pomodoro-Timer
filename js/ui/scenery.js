/*
 * FrostPom — paisaje polar del fondo.
 * Estilo simple con montañas en #93c0ed, #749eda y #2d68bc, nieve y animales que pasan.
 * - El cielo sigue la hora real: amanecer, día, atardecer y noche (data-phase).
 *   De noche hay estrellas, luna, aurora y una fogata con el oso polar asando malvaviscos.
 * - Si el estudiante deja de estudiar, aparecen esmog, una fábrica, basura, petróleo y
 *   nieve sucia. Se controla con la variable CSS --p (0 = limpio, 1 = muy contaminado).
 * - Clima (data-weather): despejado, nieve ligera, nevando o nevada fuerte (ver weather.js).
 * - Los animales caminan, saltan y de vez en cuando dicen algo en un globo (voices.js).
 */
import { svg as s } from './dom.js';
import { walker, say } from './companions.js';
import { localParts } from '../util.js';
import { pickVoice } from '../voices.js';
import { createSnow } from './snow.js';

const lg = (id, stops, x2 = 0, y2 = 1, attrs = {}) => s('linearGradient', { id, x1: 0, y1: 0, x2, y2, ...attrs }, ...stops.map(([o, c, op]) => s('stop', { offset: o, 'stop-color': c, 'stop-opacity': op == null ? 1 : op })));

// El dibujo mide 1440 × 900. (v4.3.1) En el celular de pie se ve más lejos: solo cabían ~400 unidades
// de ancho (el iglú enorme, todo amontonado); ahora se ven 900, y por arriba sigue el cielo.
const SCENE_W = 1440;
const SCENE_H = 900;
const PHONE_SHOW_W = 900;
const SKY_UP = 3000; // cuánto cielo hay dibujado por encima del borde de arriba (para el celular)
// (v4.5.1) Nieve dibujada por DEBAJO del borde de abajo: en el celular el paisaje se sube para que
// los animales caminen SOBRE la nieve. Antes, encima de la barra de abajo (y, en la app de Android,
// también encima de la barra de gestos del teléfono) quedaban caminando en el aire.
const GROUND_DOWN = 400;
const SNOW_LOW = 748; // el punto más bajo de la orilla de la nieve (y en el dibujo)
const FEET_IN = 8;    // cuántos px se hunden las patas en la nieve
// Degradados del cielo (y de la ventisca y el esmog) en unidades del dibujo: van de y1 a 900.
// fitViewBox sube y1 hasta el borde de arriba de lo que se ve, así el degradado llena todo el cielo.
const vertical = (id, stops) => lg(id, stops, 0, SCENE_H, { gradientUnits: 'userSpaceOnUse', 'data-sky': '' });
const tallRect = (cls, fill) => s('rect', { class: cls, y: -SKY_UP, width: SCENE_W, height: SCENE_H + SKY_UP + GROUND_DOWN, fill });

/** (v4.5.1) A qué altura (px desde abajo de la pantalla) caminan los animales. 0 si aún no están. */
function walkersBase() {
  const w = rootEl && rootEl.querySelector('.scenery__walkers');
  if (!w) return 0;
  return Math.max(0, innerHeight - w.getBoundingClientRect().bottom);
}

/**
 * Qué parte del dibujo se ve: en el celular de pie, 900 de ancho (y el cielo que haga falta).
 * (v4.5.1) Si la orilla de la nieve queda por debajo de las patas de los animales, se sube el
 * paisaje (se ve un poco más de nieve abajo) hasta que caminen sobre ella.
 */
function fitViewBox(el) {
  const phone = innerWidth < 900 && innerHeight > innerWidth;
  const h = phone ? Math.min(SCENE_H + SKY_UP, Math.ceil(PHONE_SHOW_W * innerHeight / innerWidth)) : SCENE_H;
  const scale = Math.max(innerWidth / SCENE_W, innerHeight / h) || 1; // "slice": llena la pantalla
  const need = walkersBase() + FEET_IN - (SCENE_H - SNOW_LOW) * scale; // px que le faltan a la nieve
  const lift = Math.min(GROUND_DOWN, Math.max(0, Math.ceil(need / scale)));
  const top = SCENE_H - h + lift;
  el.setAttribute('viewBox', `0 ${top} ${SCENE_W} ${h}`);
  el.dataset.lift = String(lift);
  for (const g of el.querySelectorAll('[data-sky]')) g.setAttribute('y1', String(top));
}

// Picos: [x, y] de cada cima; los casquetes de nieve se dibujan en las más altas.
function ridge(points, baseY) {
  return `0,${baseY} ` + points.map(([x, y]) => `${x},${y}`).join(' ') + ` 1440,${baseY} 1440,900 0,900`;
}
function caps(peaks, minHeight, depth = 26, baseY = 900) {
  // El casquete sigue las dos laderas reales de cada cima (antes era un triángulo fijo que
  // sobresalía en las cimas empinadas y quedaba corto en las suaves).
  return peaks.map(([x, y], i) => {
    if (y > minHeight) return null;
    const [lx, ly] = peaks[i - 1] || [0, baseY];
    const [rx, ry] = peaks[i + 1] || [1440, baseY];
    const d = Math.min(depth, (ly - y) * 0.6, (ry - y) * 0.6);
    const left = x + (lx - x) * (d / (ly - y));
    const right = x + (rx - x) * (d / (ry - y));
    const yb = y + d;
    const pts = [[x, y], [right, yb], [x + (right - x) * 0.45, yb - d * 0.28], [x, yb + d * 0.05], [x + (left - x) * 0.5, yb - d * 0.3], [left, yb]];
    return s('polygon', { class: 'sc-snowcap', points: pts.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' '), fill: '#F4F9FF' });
  }).filter(Boolean);
}

// (v5.2.0) Basura sobre la nieve: [archivo, x, y, tamaño, giro]. assets/sprites/basura-*.webp
const TRASH_A = [
  ['solo-cup', 486, 812, 36, -20], ['broken-bottle', 905, 790, 40, 15], ['paper-waste', 770, 806, 40, 0],
  ['plastic-food-container', 1075, 826, 38, 8], ['bad-banana', 360, 822, 38, -10], ['beer-bottle', 1010, 812, 36, 70],
];
const TRASH_B = [
  ['rotten-cheese', 470, 846, 34, 0], ['tube', 1210, 806, 34, 30], ['bad-apple', 990, 846, 32, 0],
  ['rotten-bread', 250, 800, 38, -8], ['vodka', 1150, 788, 34, -80], ['rotten-meat', 700, 848, 36, 6],
];
const trash = ([name, x, y, size, turn]) => s('image', {
  href: `assets/sprites/basura-${name}.webp`, x, y, width: size, height: size,
  transform: turn ? `rotate(${turn} ${x + size / 2} ${y + size / 2})` : undefined,
});

function buildSvg() {
  const far = [[90, 520], [170, 562], [262, 466], [360, 556], [452, 500], [560, 578], [654, 486], [760, 560], [862, 468], [962, 548], [1064, 482], [1170, 566], [1272, 498], [1362, 556]];
  const mid = [[120, 584], [232, 640], [342, 560], [470, 648], [600, 592], [722, 656], [842, 574], [980, 648], [1102, 590], [1232, 658], [1342, 600]];
  const near = [[140, 690], [300, 716], [470, 680], [640, 712], [800, 684], [960, 716], [1130, 686], [1290, 712]];
  // (v5.1.0) 2 bocanadas de humo (antes 4): se ve igual y el dibujo se repinta menos
  // (v5.2.0) …y salen de la chimenea del dibujo nuevo de la fábrica
  const smoke = [0, 1].map((i) => s('circle', { class: `sc-puff sc-puff--${i}`, cx: 862 + i * 10, cy: 578, r: 13 + i * 4, fill: '#6F6B62' }));

  return s('svg', { class: 'scenery__svg', viewBox: `0 0 ${SCENE_W} ${SCENE_H}`, preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': 'true', focusable: 'false' },
    s('defs', {},
      vertical('scSkyDay', [[0, '#3F86D6'], [0.5, '#7DB3EA'], [0.75, '#B9D8F6'], [1, '#E3F0FC']]),
      vertical('scSkyDawn', [[0, '#2B5DA8'], [0.45, '#8DA6DA'], [0.68, '#F4B7C3'], [1, '#FFD9A8']]),
      vertical('scSkyDusk', [[0, '#23468A'], [0.45, '#7C6FB4'], [0.66, '#E9909E'], [1, '#FFB27A']]),
      vertical('scSkyNight', [[0, '#061430'], [0.5, '#0F2A5C'], [0.8, '#1F4782'], [1, '#2d5a9a']]),
      s('radialGradient', { id: 'scFire', cx: '0.5', cy: '0.5', r: '0.5' },
        s('stop', { offset: 0, 'stop-color': '#FFB86B', 'stop-opacity': 0.55 }),
        s('stop', { offset: 1, 'stop-color': '#FFB86B', 'stop-opacity': 0 })),
      lg('scSnow', [[0, '#F2F8FF'], [1, '#CFE3F8']]),
      vertical('scSmog', [[0, '#3E3C38', 0.65], [0.55, '#7D7666', 0.85], [1, '#9A9281', 0.75]]),
      lg('scAurora', [[0, '#5EF2C8', 0], [0.3, '#5EF2C8', 0.55], [0.6, '#7FB6FF', 0.45], [1, '#B98CFF', 0]], 1, 0),
      lg('scOil', [[0, '#14131A'], [0.5, '#2A2433'], [1, '#14131A']], 1, 0),
      vertical('scBlizzard', [[0, '#FFFFFF', 0.05], [0.55, '#EAF3FF', 0.45], [1, '#FFFFFF', 0.6]])),
    tallRect('sc-sky sc-sky--day', 'url(#scSkyDay)'),
    tallRect('sc-sky sc-sky--dawn', 'url(#scSkyDawn)'),
    tallRect('sc-sky sc-sky--dusk', 'url(#scSkyDusk)'),
    tallRect('sc-sky sc-sky--night', 'url(#scSkyNight)'),
    s('g', { class: 'sc-stars' }, ...[[120, 80], [260, 150], [420, 60], [610, 120], [780, 40], [930, 140], [1110, 70], [1280, 130], [1380, 50], [520, 200], [1010, 210], [200, 240]].map(([x, y], i) =>
      s('circle', { cx: x, cy: y, r: i % 3 === 0 ? 2.2 : 1.4, fill: '#ffffff', opacity: '0.85' }))),
    s('g', { class: 'sc-aurora' },
      s('path', { d: 'M-40 230 C200 150 380 290 640 210 C900 130 1080 270 1480 170 L1480 250 C1080 350 900 220 640 300 C380 380 200 240 -40 320 Z', fill: 'url(#scAurora)' }),
      s('path', { d: 'M-40 300 C260 240 460 340 760 280 C1040 220 1220 320 1480 260 L1480 300 C1220 360 1040 270 760 330 C460 390 260 290 -40 350 Z', fill: 'url(#scAurora)', opacity: '0.6' })),
    s('ellipse', { class: 'sc-glow', cx: 720, cy: 580, rx: 820, ry: 120, fill: '#F9C9D3', opacity: '0.45' }),
    s('circle', { class: 'sc-sun sc-sun--day', cx: 1040, cy: 250, r: 40, fill: '#FFF3C4' }),
    s('circle', { class: 'sc-sun sc-sun--dawn', cx: 330, cy: 545, r: 44, fill: '#FFE0A8' }),
    s('circle', { class: 'sc-sun sc-sun--dusk', cx: 1110, cy: 545, r: 46, fill: '#FFC28A' }),
    s('g', { class: 'sc-moon' },
      s('circle', { cx: 1080, cy: 170, r: 30, fill: '#F4F1E4' }),
      s('circle', { cx: 1070, cy: 162, r: 6, fill: '#DDD8C4' }),
      s('circle', { cx: 1090, cy: 182, r: 4, fill: '#DDD8C4' })),
    s('polygon', { points: ridge(far, 600), fill: '#93c0ed' }),
    ...caps(far, 500, 26, 600),
    s('polygon', { points: ridge(mid, 660), fill: '#749eda' }),
    ...caps(mid, 600, 22, 660),
    // Fábrica (aparece con la contaminación)
    // (v5.2.0) El dibujo de la fábrica que eligió el autor (assets/sprites/fabrica.webp), con su humo
    s('g', { class: 'sc-factory' },
      s('image', { href: 'assets/sprites/fabrica.webp', x: 758, y: 574, width: 150, height: 136.4, preserveAspectRatio: 'xMidYMid meet' }),
      ...smoke),
    s('polygon', { points: ridge(near, 720), fill: '#2d68bc' }),
    s('path', { d: 'M0 742 Q240 722 480 740 T960 736 T1440 734 V900 H0 Z', fill: 'url(#scSnow)' }),
    s('rect', { y: SCENE_H - 1, width: SCENE_W, height: GROUND_DOWN + 1, fill: '#CFE3F8' }), // (v4.5.1) la nieve sigue hacia abajo
    s('path', { d: 'M90 790 Q180 772 270 792 M620 812 Q720 796 820 814 M1080 786 Q1180 770 1280 790', fill: 'none', stroke: '#BBD6F2', 'stroke-width': 5, 'stroke-linecap': 'round' }),
    // Contaminación sobre la nieve
    s('path', { class: 'sc-dirt', d: 'M0 742 Q240 722 480 740 T960 736 T1440 734 V900 H0 Z', fill: '#8B8472' }),
    s('rect', { class: 'sc-dirt', y: SCENE_H - 1, width: SCENE_W, height: GROUND_DOWN + 1, fill: '#8B8472' }),
    s('g', { class: 'sc-oil' },
      s('ellipse', { class: 'sc-oil-pool', cx: 860, cy: 846, rx: 100, ry: 18, fill: 'url(#scOil)' }),
      s('ellipse', { class: 'sc-oil-sheen', cx: 840, cy: 841, rx: 34, ry: 4, fill: '#7E5BB0', opacity: '0.45' }),
      s('path', { class: 'sc-oil-drip', d: 'M890 700 q4 10 0 14 q-4 -4 0 -14 Z', fill: '#1A1820' }),
      s('ellipse', { cx: 240, cy: 830, rx: 130, ry: 20, fill: 'url(#scOil)' })),
    // (v5.2.0) Basura dibujada (Icons8, la eligió el autor): primero un poco y, con más contaminación, más
    s('g', { class: 'sc-trash' }, ...TRASH_A.map(trash)),
    s('g', { class: 'sc-trash sc-trash--more' }, ...TRASH_B.map(trash)),
    s('rect', { class: 'sc-nighttint', y: 440, width: 1440, height: 460 + GROUND_DOWN, fill: '#071733' }),
    igloo(),
    camp(),
    // (v5.1.0) 3 ráfagas (antes 5), y solo se ven con viento o con esmog (css/scenery.css)
    s('g', { class: 'sc-wind' }, ...[[120, 610], [760, 560], [1040, 660]].map(([x, y], i) =>
      s('path', { class: `sc-gust sc-gust--${i}`, d: `M${x} ${y} q40 -10 80 0 t80 0`, fill: 'none', stroke: '#ffffff', 'stroke-width': 3, 'stroke-linecap': 'round' }))),
    tallRect('sc-blizzard', 'url(#scBlizzard)'),
    tallRect('sc-smog', 'url(#scSmog)'));
}

// Iglú (siempre visible; de noche su entrada brilla)
function igloo() {
  // (v5.2.0) El iglú es el dibujo que eligió el autor (assets/sprites/iglu.webp, sin el borde blanco).
  // De noche, la entrada se ilumina por dentro (sc-igloo-glow, encima de la puerta del dibujo).
  return s('g', { class: 'sc-igloo', transform: 'translate(170 0)' },
    s('ellipse', { cx: 480, cy: 802, rx: 112, ry: 11, fill: '#9FBFE0', opacity: '0.55' }),
    s('image', { href: 'assets/sprites/iglu.webp', x: 375, y: 637.4, width: 210, height: 168.6, preserveAspectRatio: 'xMidYMid meet' }),
    s('path', { class: 'sc-igloo-glow', d: 'M449 800 L449 774 A31 31 0 0 1 511 774 L511 800 Z', fill: '#FFB86B' }));
}

// Escena nocturna: el oso polar y (v4.2) el zorro ártico asan malvaviscos junto a la fogata (arte del autor).
// El oso tiene 5 cuadros (mira el malvavisco, sonríe, se le antoja, se asusta y lo sopla).
// La fogata es la del mismo dibujo, separada en llama (titila) y leños (quietos), con
// resplandor, chispas y humo animados encima.
const ROAST = { x: 750, y: 658.5, w: 182.5, h: 150, frames: 5 }; // ventana de un cuadro, en unidades del paisaje
// (v4.2) El zorro, al otro lado de la fogata: su malvavisco queda junto al del oso, en la punta
// de la llama. Hoja de 5 cuadros de 400 × 320 (tools/preparar_sprites.py).
const ROAST2 = { x: 889, y: 670, w: 174.8, h: 139.8, frames: 5 };
const FIRE = { x: 905, y: 806 }; // centro de la base de los leños
function camp() {
  return s('g', { class: 'sc-camp' },
    s('circle', { cx: FIRE.x, cy: FIRE.y - 34, r: 125, fill: 'url(#scFire)' }),
    s('ellipse', { cx: FIRE.x - 20, cy: FIRE.y + 2, rx: 120, ry: 15, fill: '#FFB86B', opacity: '0.28' }),
    // oso con malvavisco: una tira de 5 cuadros que se recorre dentro de una ventana
    s('svg', { class: 'sc-roast', x: ROAST.x, y: ROAST.y, width: ROAST.w, height: ROAST.h, viewBox: `0 0 ${ROAST.w} ${ROAST.h}`, overflow: 'hidden' },
      s('image', { class: 'sc-roast__strip', href: 'assets/sprites/oso-malvavisco.webp', x: 0, y: 0, width: ROAST.w * ROAST.frames, height: ROAST.h, preserveAspectRatio: 'none' })),
    // zorro con malvavisco (mira el malvavisco, se asoma, se le hace agua la boca, ¡se quema!, se lo come)
    s('svg', { class: 'sc-roast2', x: ROAST2.x, y: ROAST2.y, width: ROAST2.w, height: ROAST2.h, viewBox: `0 0 ${ROAST2.w} ${ROAST2.h}`, overflow: 'hidden' },
      s('image', { class: 'sc-roast2__strip', href: 'assets/sprites/zorro-malvavisco.webp', x: 0, y: 0, width: ROAST2.w * ROAST2.frames, height: ROAST2.h, preserveAspectRatio: 'none' })),
    // fogata del dibujo: leños quietos y llama que titila
    s('image', { class: 'sc-fire-logs', href: 'assets/sprites/fogata-lenos.webp', x: FIRE.x - 24.75, y: FIRE.y - 17.75, width: 49.5, height: 18, preserveAspectRatio: 'none' }),
    s('image', { class: 'sc-flame sc-fire-art', href: 'assets/sprites/fogata-llama.webp', x: FIRE.x - 21.75, y: FIRE.y - 58.25, width: 43.25, height: 40.5, preserveAspectRatio: 'none' }),
    // (v5.1.0) 2 chispas y 2 bocanadas de humo (antes 3 y 4)
    ...[0, 1].map((i) => s('circle', { class: `sc-spark sc-spark--${i}`, cx: FIRE.x - 4 + i * 9, cy: FIRE.y - 56, r: 2, fill: '#FFC46B' })),
    // humo de la fogata
    ...[0, 1].map((i) => s('circle', { class: `sc-firesmoke sc-firesmoke--${i}`, cx: FIRE.x, cy: FIRE.y - 64, r: 10 + i * 3, fill: '#D9DEE6' })));
}

// Animales que caminan: [tipo, dirección, duración (s), retraso (s)].
// El orden importa: con contaminación se van primero los últimos (ver css/scenery.css), y con el
// modo liviano (perf.js) solo caminan los 2 primeros.
// (v5.1.0) 4 animales (antes 6: se fueron el segundo pingüino y la foca).
const WALKERS = [
  ['penguin', 'ltr', 46, -6],
  ['bear', 'rtl', 72, -30],
  ['fox', 'ltr', 32, -20],
  ['penguin', 'rtl', 58, -48],
];
let rootEl = null;
let snow = null;
export function mount(container) {
  rootEl = container;
  const art = buildSvg();
  rootEl.replaceChildren(art);
  window.addEventListener('resize', () => fitViewBox(art));
  const walkers = document.createElement('div');
  walkers.className = 'scenery__walkers';
  WALKERS.forEach(([kind, dir, dur, delay], i) => {
    const w = document.createElement('div');
    w.className = `walker walker--${dir} walker--${kind}`;
    w.dataset.kind = kind;
    w.style.setProperty('--dur', `${dur}s`);
    w.style.setProperty('--delay', `${delay}s`);
    w.style.setProperty('--i', String(i));
    const hop = document.createElement('div'); // salticos (cada animal a su ritmo)
    hop.className = 'walker__hop';
    const body = document.createElement('div'); // bamboleo al caminar
    body.className = 'walker__body';
    body.append(walker(kind));
    hop.append(body);
    w.append(hop);
    walkers.append(w);
  });
  rootEl.append(walkers);
  fitViewBox(art); // (v4.5.1) con los animales ya puestos: se sabe a qué altura caminan
  rootEl.dataset.weather = rootEl.dataset.weather || 'light';
  // (v4.2.1) La nieve es un solo dibujo (snow.js); no se anima mientras la tapa la pantalla de
  // entrada u otra ventana, ni mientras escribes en el celular (ver main.js: is-typing)
  const html = document.documentElement;
  snow = createSnow(rootEl, {
    weather: rootEl.dataset.weather,
    className: 'scenery__snow',
    active: () => !html.classList.contains('gate-open') && !html.classList.contains('dlg-open') && !html.classList.contains('sheet-full') && !html.hasAttribute('data-typing'),
  });
}

export function setWeather(id) {
  if (rootEl) rootEl.dataset.weather = id;
  if (snow) snow.setWeather(id);
}

// ---------- Onomatopeyas: de vez en cuando un animal dice algo ----------
let chatterTimer = null;
/** isStudying() dice si hay un bloque de estudio corriendo (entonces hablan menos y bajito). */
export function startChatter(isStudying = () => false) {
  if (chatterTimer || typeof window === 'undefined') return;
  const next = () => {
    const wait = isStudying() ? 16000 + Math.random() * 10000 : 5500 + Math.random() * 5500;
    chatterTimer = setTimeout(() => { speakOnce(isStudying()); next(); }, wait);
  };
  next();
}

/** Hace hablar a un animal visible. Devuelve el texto o '' si no había nadie a la vista. */
export function speakOnce(studying = false) {
  if (!rootEl || document.hidden) return '';
  const w = innerWidth;
  const visible = [...rootEl.querySelectorAll('.walker')].filter((el) => {
    if (getComputedStyle(el).display === 'none') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.left > 16 && r.right < w - 16;
  });
  if (!visible.length) return '';
  const el = visible[Math.floor(Math.random() * visible.length)];
  const ctx = {
    night: rootEl.dataset.phase === 'night',
    weather: rootEl.dataset.weather,
    dirty: rootEl.dataset.level === 'contaminado' || rootEl.dataset.level === 'critico',
    studying,
  };
  const text = pickVoice(el.dataset.kind, ctx);
  say(el, text, { ms: 2600 });
  return text;
}

export function setHealth(health, levelId) {
  if (!rootEl) return;
  const p = Math.max(0, Math.min(1, 1 - health));
  rootEl.style.setProperty('--p', p.toFixed(3));
  rootEl.dataset.level = levelId;
  if (snow) snow.setDirty(levelId === 'contaminado' || levelId === 'critico'); // con contaminación cae ceniza
}

/** Fase del día según la hora local: amanecer, día, atardecer o noche. */
export function phaseFor(date = new Date(), timeZone) {
  const h = localParts(date, timeZone).hour;
  if (h >= 5 && h < 6.75) return 'dawn';
  if (h >= 6.75 && h < 17.25) return 'day';
  if (h >= 17.25 && h < 18.75) return 'dusk';
  return 'night';
}
export function setPhase(phase) {
  if (rootEl) rootEl.dataset.phase = phase;
}
