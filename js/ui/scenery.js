/*
 * FrostPom — paisaje polar del fondo.
 * (v6.0.0) Aurora Editorial: los colores de cada hora salen de los tableros AE-Enfocar-* (amanecer,
 * día y atardecer) y la noche es la escena de noche ártica del nivel B (NA-enfocar).
 * - El cielo sigue la hora real: amanecer, día, atardecer y noche (data-phase). En el tema oscuro la
 *   escena siempre es la de noche ártica, teñida con los colores de la hora (tableros HOR-11 a HOR-14).
 * - Capas, de atrás hacia adelante:
 *     1. el cielo (un degradado por hora, en CSS);
 *     2. el sol o la luna con su halo, y las estrellas (un SVG en porcentajes de la pantalla);
 *     3. de noche: estrellas que titilan, la estrella fugaz y la aurora que respira;
 *     4. el dibujo: montañas en 3 planos, mar helado, nieve, iglú, fogata, oso y zorro con malvaviscos;
 *     5. de noche: los icebergs a la deriva y su reflejo;
 *     6. los animales que caminan y la nieve que cae.
 *   Lo que se anima (capas 3 y 5) va fuera del dibujo grande: así moverlo no obliga a repintarlo.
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
const GROUND_DOWN = 520;
const SNOW_LOW = 748; // el punto más bajo de la orilla de la nieve (y en el dibujo)
const FEET_IN = 8;    // cuántos px se hunden las patas en la nieve
// (Aurora) Dónde van la orilla de la nieve, la fogata y el iglú, en px de pantalla desde abajo, como en los
// tableros NA-enfocar y AE-Enfocar-dia (393 × 852) y AW-Enfocar (1440 × 900)
// (diciembre de 2026) La fogata, sus animales y el iglú, más del doble de grandes: en los tableros se veían perdidos
const PHONE_SCENE = { snow: 202, fire: [0.35, 90, 0.8], igloo: [0.8, 108, 0.66] };
const DESK_SCENE = { fire: [0.655, 22, 1.2], igloo: [0.885, 40, 0.98] };
// Las montañas se aplastan hacia esta línea (los tableros las quieren bajas): el horizonte no cambia
const MTN_BASE = 720;
// La fábrica se asienta en una terraza de la cresta media, por encima del hielo. `art` es el dibujo en sus propias
// unidades; `foot`, el centro de su base; `at`, dónde se apoya (en las unidades de las montañas, antes de aplastarlas)
// y `k`, su tamaño a lo lejos. fitScene la pone ahí con todo su grupo, humo incluido: nada se mueve por separado.
const FACTORY = { art: [758, 575.8, 150, 134.6], foot: [833, 710.4], chimney: [871.4, 575.8], at: [800, 610], k: 0.72 };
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

// ---------- (diciembre de 2026) Lo que se mueve va aparte del dibujo ----------
// Cada cosa que se anima DENTRO de un SVG obliga a repintar el dibujo entero unas 60 veces por segundo (15-20 %
// del procesador con la app quieta, de noche). Por eso el dibujo (.scenery__svg) queda quieto, y la fogata, el oso,
// el zorro, el humo, los icebergs… son elementos sueltos encima, que mueve la tarjeta gráfica. Van dentro de un
// «escenario» (.scenery__stage) de 1440 × 900 con las mismas unidades del dibujo; fitScene lo pone en su sitio.
const box = (tag, cls, [x, y, w, h], ...kids) => {
  const el = document.createElement(tag);
  el.className = cls;
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  if (tag === 'img') Object.assign(el, { alt: '', decoding: 'async', draggable: false });
  el.append(...kids);
  return el;
};
const group = (cls, ...kids) => { const el = document.createElement('div'); el.className = cls; el.append(...kids); return el; };
/** Un dibujito suelto en el escenario: [x, y, ancho, alto] en unidades del paisaje. */
const shape = (cls, [x, y, w, h], viewBox, ...kids) => {
  const el = s('svg', { class: cls, viewBox, 'aria-hidden': 'true', focusable: 'false' }, ...kids);
  Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  return el;
};

/**
 * Qué parte del dibujo se ve: en el celular de pie, 900 de ancho (y el cielo que haga falta).
 * (v4.5.1) Si la orilla de la nieve queda por debajo de las patas de los animales, se sube el
 * paisaje (se ve un poco más de nieve abajo) hasta que caminen sobre ella.
 */
function fitScene(svgs, stages) {
  const phone = innerWidth < 900 && innerHeight > innerWidth;
  const h = phone ? Math.min(SCENE_H + SKY_UP, Math.ceil(PHONE_SHOW_W * innerHeight / innerWidth)) : SCENE_H;
  const scale = Math.max(innerWidth / SCENE_W, innerHeight / h) || 1; // "slice": llena la pantalla
  const base = walkersBase();
  const need = (phone ? Math.max(base + FEET_IN, base + PHONE_SCENE.snow - 74) : base + FEET_IN) - (SCENE_H - SNOW_LOW) * scale; // px que le faltan a la nieve
  const lift = Math.min(GROUND_DOWN, Math.max(0, Math.ceil(need / scale)));
  const top = SCENE_H - h + lift;
  for (const el of svgs) {
    el.setAttribute('viewBox', `0 ${top} ${SCENE_W} ${h}`);
    for (const g of el.querySelectorAll('[data-sky]')) g.setAttribute('y1', String(top));
  }
  // El escenario de lo que se mueve, igual que el dibujo: centrado, pegado abajo y llenando la pantalla
  const w = rootEl.clientWidth || innerWidth;
  const tall = rootEl.clientHeight || innerHeight;
  const k0 = Math.max(w / SCENE_W, tall / h) || 1;
  for (const el of stages) el.style.transform = `translate(${(w / 2 - SCENE_W / 2 * k0).toFixed(2)}px, ${(tall - (top + h) * k0).toFixed(2)}px) scale(${k0.toFixed(5)})`;
  // La fogata y el iglú: [x (0–1 del ancho), px desde abajo, tamaño en px por unidad del dibujo]
  const spots = phone ? PHONE_SCENE : DESK_SCENE;
  const up = phone ? base - 74 : 0; // lo que sube la barra de gestos del celular
  // Lo mismo para el dibujo (SVG) y para lo que se mueve encima (el escenario): los dos usan las mismas unidades
  const place = (sel, tx, ty, z) => {
    for (const g of rootEl.querySelectorAll(sel)) {
      if (g instanceof SVGElement) g.setAttribute('transform', `translate(${tx} ${ty}) scale(${z.toFixed(4)})`);
      else g.style.transform = `translate(${tx}px, ${ty}px) scale(${z.toFixed(4)})`;
    }
  };
  const put = (sel, [fx, bottom, k], [ox, oy]) => {
    const x = SCENE_W / 2 + (fx - 0.5) * w / scale;
    const y = SCENE_H + lift - (bottom + up) / scale;
    const z = k * (phone ? 1 : Math.min(1.15, Math.max(0.7, innerHeight / 900))) / scale; // en pantallas bajitas, un poco menos
    place(sel, (x - ox * z).toFixed(1), (y - oy * z).toFixed(1), z);
  };
  // Las montañas de los tableros son más bajas (la línea del horizonte no cambia)
  const low = phone ? 0.65 : 0.45;
  for (const g of rootEl.querySelectorAll('.sc-mtns')) g.setAttribute('transform', `translate(0 ${(MTN_BASE * (1 - low)).toFixed(1)}) scale(1 ${low})`);
  // La fábrica baja o sube con su terraza, pero no se aplasta con ella
  const { foot, at, k } = FACTORY;
  place('.sc-factory', (at[0] - foot[0] * k).toFixed(1), (MTN_BASE - (MTN_BASE - at[1]) * low - foot[1] * k).toFixed(1), k);
  put('.sc-camp', spots.fire, [FIRE.x, FIRE.y]);
  put('.sc-igloo, .sc-igloo-light', spots.igloo, [480, 806]);
}

// Qué tanto rojo, verde y azul deja pasar la luz de cada hora (1 = el dibujo tal cual)
const TINTS = {
  dawn: [1, 0.86, 0.9],
  dusk: [1, 0.78, 0.84],
  night: [0.7, 0.79, 0.97],
  fire: [0.98, 0.8, 0.78], // junto a la fogata: la noche con la luz naranja encima
  walk: [0.74, 0.81, 0.97],
};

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

  return s('svg', { class: 'scenery__svg', viewBox: `0 0 ${SCENE_W} ${SCENE_H}`, preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': 'true', focusable: 'false' },
    s('defs', {},
      // La luz de cada hora sobre los dibujos (iglú, animales): multiplica sus colores, como si la escena los iluminara
      ...Object.entries(TINTS).map(([id, [r, g, b]]) => s('filter', { id: `scTint-${id}`, x: '0%', y: '0%', width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' },
        s('feColorMatrix', { type: 'matrix', values: `${r} 0 0 0 0  0 ${g} 0 0 0  0 0 ${b} 0 0  0 0 0 1 0` }))),
      s('radialGradient', { id: 'scFire', cx: '0.5', cy: '0.5', r: '0.5' },
        s('stop', { offset: 0, 'stop-color': '#FFA64D', 'stop-opacity': 0.55 }),
        s('stop', { offset: 0.45, 'stop-color': '#FF8C3C', 'stop-opacity': 0.22 }),
        s('stop', { offset: 1, 'stop-color': '#FF8C3C', 'stop-opacity': 0 })),
      // (v6.0.0) La nieve cambia de color con la hora (css/scenery.css: .sc-snow-a y .sc-snow-b)
      s('linearGradient', { id: 'scSnow', x1: 0, y1: 0, x2: 0, y2: 1 },
        s('stop', { class: 'sc-snow-a', offset: 0, 'stop-color': '#F7FBFF' }),
        s('stop', { class: 'sc-snow-b', offset: 1, 'stop-color': '#E6EFF9' })),
      lg('scOil', [[0, '#14131A'], [0.5, '#2A2433'], [1, '#14131A']], 1, 0)),
    s('g', { class: 'sc-mtns' },
      s('polygon', { class: 'sc-mtn sc-mtn--far', points: ridge(far, 600), fill: '#B9CCEB' }),
      ...caps(far, 500, 26, 600),
      s('polygon', { class: 'sc-mtn sc-mtn--mid', points: ridge(mid, 660), fill: '#93C0ED' }),
      ...caps(mid, 600, 22, 660)),
    // Fábrica (aparece con la contaminación)
    // El dibujo de la fábrica azul del autor (assets/sprites/fabrica.webp); su humo, en buildMoving
    s('g', { class: 'sc-factory' },
      s('image', { href: 'assets/sprites/fabrica.webp', x: FACTORY.art[0], y: FACTORY.art[1], width: FACTORY.art[2], height: FACTORY.art[3], preserveAspectRatio: 'xMidYMid meet' })),
    s('g', { class: 'sc-mtns' },
      // La terraza: el relieve de la cresta media pasa por delante del pie de la fábrica (mismo color, así se funden)
      s('polygon', { class: 'sc-mtn sc-mtn--mid sc-terrace', points: '690,664 716,646 734,606 756,597 800,600 838,592 858,594 880,612 930,634 980,664', fill: '#93C0ED' }),
      s('polygon', { class: 'sc-mtn sc-mtn--near', points: ridge(near, 720), fill: '#749EDA' })),
    // (v6.0.0) De noche, un mar helado entre las montañas y la nieve, con su línea de luz de luna
    s('g', { class: 'sc-sea' },
      s('rect', { y: 694, width: SCENE_W, height: 56, fill: '#14295A' }),
      s('rect', { y: 694, width: SCENE_W, height: 2, fill: '#4F6FB0', opacity: '0.55' })),
    s('path', { class: 'sc-snowfield', d: 'M0 742 Q240 722 480 740 T960 736 T1440 734 V900 H0 Z', fill: 'url(#scSnow)' }),
    s('rect', { class: 'sc-snowfield-low', y: SCENE_H - 1, width: SCENE_W, height: GROUND_DOWN + 1, fill: '#E6EFF9' }), // (v4.5.1) la nieve sigue hacia abajo
    s('path', { class: 'sc-snowline', d: 'M90 790 Q180 772 270 792 M620 812 Q720 796 820 814 M1080 786 Q1180 770 1280 790', fill: 'none', stroke: '#E2ECF7', 'stroke-width': 4, 'stroke-linecap': 'round' }),
    // Contaminación sobre la nieve
    s('path', { class: 'sc-dirt', d: 'M0 742 Q240 722 480 740 T960 736 T1440 734 V900 H0 Z', fill: '#8B8472' }),
    s('rect', { class: 'sc-dirt', y: SCENE_H - 1, width: SCENE_W, height: GROUND_DOWN + 1, fill: '#8B8472' }),
    s('g', { class: 'sc-oil' },
      s('ellipse', { cx: 860, cy: 846, rx: 106, ry: 19.6, fill: 'url(#scOil)' }),
      s('ellipse', { cx: 847, cy: 841, rx: 34, ry: 4, fill: '#7E5BB0', opacity: '0.4' }),
      s('ellipse', { cx: 240, cy: 830, rx: 130, ry: 20, fill: 'url(#scOil)' })),
    // (v5.2.0) Basura dibujada (Icons8, la eligió el autor): primero un poco y, con más contaminación, más
    s('g', { class: 'sc-trash' }, ...TRASH_A.map(trash)),
    s('g', { class: 'sc-trash sc-trash--more' }, ...TRASH_B.map(trash)),
    // Con contaminación, el suelo de noche se oscurece como en la v5.3.1
    s('rect', { class: 'sc-nighttint', y: 440, width: SCENE_W, height: 460 + GROUND_DOWN, fill: '#071733' }),
    igloo());
}

/** Lo que va delante de todo el paisaje: la ventisca y el esmog. */
function buildHaze() {
  return s('svg', { class: 'scenery__svg scenery__haze', viewBox: `0 0 ${SCENE_W} ${SCENE_H}`, preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': 'true', focusable: 'false' },
    s('defs', {},
      vertical('scSmog', [[0, '#3E3C38', 0.65], [0.55, '#7D7666', 0.85], [1, '#9A9281', 0.75]]),
      vertical('scBlizzard', [[0, '#FFFFFF', 0.05], [0.55, '#EAF3FF', 0.45], [1, '#FFFFFF', 0.6]])),
    tallRect('sc-blizzard', 'url(#scBlizzard)'),
    tallRect('sc-smog', 'url(#scSmog)'));
}

/** Lo que se mueve entre el dibujo y el esmog: humo, la gota de petróleo, luz del iglú, fogata y viento. */
function buildMoving() {
  // 2 bocanadas de humo que salen de la chimenea de la fábrica
  const [cx, cy] = FACTORY.chimney;
  const smoke = [0, 1].map((i) => { const d = 26 + i * 8; return box('i', `sc-puff sc-puff--${i}`, [cx - d / 2, cy - d / 2, d, d]); });
  return group('scenery__stage',
    group('sc-factory', ...smoke),
    group('sc-oil sc-factory',
      shape('sc-oil-drip', [893, 694, 10, 14], '0 0 10 14', s('path', { d: 'M5 0 q4 10 0 14 q-4 -4 0 -14 Z', fill: '#1A1820' }))),
    // De noche la entrada del iglú se ilumina por dentro, encima de la puerta del dibujo
    group('sc-igloo-light', shape('sc-igloo-glow', [449, 743, 62, 57], '449 743 62 57', s('path', { d: 'M449 800 L449 774 A31 31 0 0 1 511 774 L511 800 Z', fill: '#FFC96B' }))),
    camp(),
    // (v5.1.0) 3 ráfagas (antes 5), y solo se ven con viento o con esmog (css/scenery.css)
    group('sc-wind', ...[[120, 610], [760, 560], [1040, 660]].map(([x, y], i) =>
      shape(`sc-gust sc-gust--${i}`, [x, y - 10, 66, 14], '0 0 66 14', s('path', { d: 'M3 10 q30 -10 60 0', fill: 'none', 'stroke-width': 3, 'stroke-linecap': 'round' })))));
}

// ---------- (v6.0.0) Las capas de atrás: cielo, sol o luna, estrellas y aurora ----------
// Van en porcentajes de la pantalla (no en unidades del dibujo): así el sol queda arriba a la derecha
// tanto en el celular como en el computador, como en los tableros AE-Enfocar-*.
const SUNS = [
  // [hora, x %, y %, color] — tableros AE-Enfocar-amanecer, -dia y -atardecer (393 × 852)
  ['dawn', 76.3, 35.2, '#FFE1B8'],
  ['day', 80.9, 17.6, '#FFF4CF'],
  ['dusk', 20.4, 35.2, '#FFC28A'],
];
// Las 22 estrellas del tablero de noche (x %, y %, radio, brillo)
const STARS = [
  [5.6, 4.7, 1.1, 0.7], [14.8, 10.8, 0.8, 0.7], [24.4, 3.5, 1.3, 0.5], [35.6, 8.2, 0.9, 0.5], [44.8, 2.8, 1, 0.5],
  [53.4, 13.1, 0.8, 0.7], [62.6, 6.1, 1.2, 0.7], [71.8, 10.6, 0.9, 0.7], [91.6, 4.7, 1.1, 0.5], [96.7, 17.6, 0.8, 0.5],
  [7.6, 21.1, 0.9, 0.7], [30.5, 17.6, 1.1, 0.5], [50.9, 22.3, 0.7, 0.5], [67.2, 24.2, 1, 0.5], [87.5, 26.5, 0.9, 0.5],
  [17.8, 29.3, 0.8, 0.7], [40.7, 30.8, 1, 0.5], [94.7, 35.2, 0.8, 0.5], [3.1, 37.6, 1, 0.5], [58.5, 35.2, 0.7, 0.7],
  [76.3, 38.7, 0.9, 0.5], [28, 41.1, 0.8, 0.7],
];
// Las 8 que titilan (x %, y %)
const TWINKLES = [[9, 5], [28, 11], [46, 3], [61, 9], [78, 21], [90, 6], [16, 25], [52, 30]];

function buildSky() {
  const sky = document.createElement('div');
  sky.className = 'scenery__sky';
  for (const p of ['dawn', 'day', 'dusk', 'night']) {
    const layer = document.createElement('div');
    layer.className = `sc-sky sc-sky--${p}`;
    sky.append(layer);
  }
  return sky;
}

function buildCelestial() {
  const halo = (id, color, mid) => s('radialGradient', { id },
    s('stop', { offset: 0, 'stop-color': color }),
    s('stop', { offset: 0.4, 'stop-color': color, 'stop-opacity': mid }),
    s('stop', { offset: 1, 'stop-color': color, 'stop-opacity': 0 }));
  return s('svg', { class: 'scenery__celestial', width: '100%', height: '100%', 'aria-hidden': 'true', focusable: 'false' },
    s('defs', {}, ...SUNS.map(([p, , , c]) => halo(`scHalo-${p}`, c, 0.55)), halo('scHalo-moon', '#F6F1DA', 0.3)),
    ...SUNS.map(([p, x, y, c]) => s('g', { class: `sc-sun sc-sun--${p}` },
      s('circle', { cx: `${x}%`, cy: `${y}%`, r: 80, fill: `url(#scHalo-${p})` }),
      s('circle', { cx: `${x}%`, cy: `${y}%`, r: 22, fill: c }))),
    s('g', { class: 'sc-stars' }, ...STARS.map(([x, y, r, o]) => s('circle', { cx: `${x}%`, cy: `${y}%`, r, fill: '#FFFFFF', opacity: o }))),
    // la luna con sus cráteres (x 80,9 %, y 13,8 %)
    s('svg', { class: 'sc-moon', x: '80.9%', y: '13.8%', overflow: 'visible' },
      s('circle', { r: 80, fill: 'url(#scHalo-moon)' }),
      s('circle', { r: 18, fill: '#F6F1DA' }),
      s('circle', { cx: -6, cy: -4, r: 4, fill: '#E4DDC0' }),
      s('circle', { cx: 6, cy: 5, r: 3, fill: '#E4DDC0' })));
}

/** Lo que se mueve en el cielo de noche: estrellas que titilan, la estrella fugaz y la aurora. */
function buildNightSky() {
  const wrap = document.createElement('div');
  wrap.className = 'scenery__night';
  TWINKLES.forEach(([x, y], i) => {
    const st = document.createElement('span');
    st.className = 'sc-twinkle';
    st.style.left = `${x}%`;
    st.style.top = `${y}%`;
    st.style.animationDelay = `${(i * 470) % 3290}ms`;
    wrap.append(st);
  });
  // La aurora: dos trazos desenfocados (verde y violeta). El desenfoque está dentro de cada SVG, que no
  // cambia; lo que se mueve es el SVG entero (transform y opacity), y eso lo hace la tarjeta gráfica.
  const band = (cls, id, [a, b], d, width, blur) => s('svg', { class: `sc-aurora ${cls}`, viewBox: '0 0 393 852', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' },
    s('defs', {},
      s('linearGradient', { id: `${id}g`, x1: 0, y1: 0, x2: 1, y2: 0 },
        s('stop', { offset: 0, 'stop-color': a, 'stop-opacity': 0 }),
        s('stop', { offset: 0.25, 'stop-color': a }),
        s('stop', { offset: 0.8, 'stop-color': b }),
        s('stop', { offset: 1, 'stop-color': b, 'stop-opacity': 0.6 })),
      s('filter', { id: `${id}f`, x: '-30%', y: '-60%', width: '160%', height: '220%' }, s('feGaussianBlur', { stdDeviation: blur }))),
    s('path', { d, stroke: `url(#${id}g)`, 'stroke-width': width, fill: 'none', 'stroke-linecap': 'round', filter: `url(#${id}f)` }));
  wrap.append(
    band('sc-aurora--green', 'scAuG', ['#7CF7C2', '#5BE3A6'], 'M-40 250 C 80 150, 170 290, 260 200 S 380 120, 440 170', 64, 14),
    band('sc-aurora--violet', 'scAuV', ['#C68CFF', '#9B6BFF'], 'M-30 315 C 90 240, 200 360, 300 280 S 400 230, 430 260', 36, 12));
  const shoot = document.createElement('span');
  shoot.className = 'sc-shoot';
  wrap.append(shoot);
  return wrap;
}

// Icebergs a la deriva en el mar helado (en unidades del dibujo): [x, y de la base, ancho, deriva, duración, retraso]
// En el computador van en los dos huecos entre las tarjetas (si no, parecían flotar detrás de una); en el celular, a los lados.
const BERGS = [[212, 716, 74, 14, 46, -2.4, 'desk'], [1406, 714, 56, -14, 60, 0, 'desk'], [330, 714, 80, 40, 46, -2.4, 'phone'], [1080, 712, 69, -32, 60, 0, 'phone']];
function buildBergs() {
  const berg = ([x, y, w, d, dur, delay, where]) => {
    const k = w / 60;
    // el de afuera se desplaza despacio y el dibujo se mece adentro
    const bob = shape('sc-berg', [x, y - 34 * k, w, 34 * k], '0 0 60 34',
      s('path', { class: 'sc-ice', d: 'M2 30 L12 14 L20 18 L30 2 L38 12 L46 8 L58 30 Z' }),
      s('path', { class: 'sc-ice-shade', d: 'M30 2 L38 12 L33 30 L24 30 Z' }),
      s('path', { class: 'sc-ice-edge', d: 'M12 14 L20 18 L30 2', fill: 'none', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }));
    // el reflejo que brilla en el agua
    const glint = box('i', 'sc-glint', [x + 4 * k, y + 3, w * 0.8, 2.2]);
    bob.style.animationDelay = `${delay}s`;
    glint.style.animationDelay = `${delay}s`;
    const drift = group(`sc-berg-drift sc-berg-drift--${where}`, bob, glint);
    drift.style.setProperty('--d', `${d}px`);
    drift.style.animationDuration = `${dur}s`;
    return drift;
  };
  return group('scenery__bergs', group('scenery__stage', ...BERGS.map(berg)));
}

// Iglú (siempre visible; de noche su entrada brilla)
function igloo() {
  // (v5.2.0) El iglú es el dibujo que eligió el autor (assets/sprites/iglu.webp, sin el borde blanco).
  // De noche, la entrada se ilumina por dentro (sc-igloo-glow, en buildMoving).
  return s('g', { class: 'sc-igloo', transform: 'translate(170 0)' },
    s('ellipse', { cx: 480, cy: 802, rx: 112, ry: 11, fill: '#9FBFE0', opacity: '0.55' }),
    s('image', { href: 'assets/sprites/iglu.webp', x: 375, y: 637.4, width: 210, height: 168.6, preserveAspectRatio: 'xMidYMid meet' }));
}

// Escena nocturna: el oso polar y (v4.2) el zorro ártico asan malvaviscos junto a la fogata (arte del autor).
// El oso tiene 5 cuadros (mira el malvavisco, sonríe, se le antoja, se asusta y lo sopla).
// La fogata es la del mismo dibujo, separada en llama (titila) y leños (quietos), con
// resplandor, chispas y humo animados encima.
const ROAST = { x: 762, y: 658.5, w: 182.5, h: 150, frames: 5 }; // ventana de un cuadro, en unidades del paisaje
// (v4.2) El zorro, al otro lado de la fogata: su malvavisco queda junto al del oso, en la punta
// de la llama. Hoja de 5 cuadros de 400 × 320 (tools/preparar_sprites.py).
const ROAST2 = { x: 877, y: 670, w: 174.8, h: 139.8, frames: 5 };
const FIRE = { x: 905, y: 806 }; // centro de la base de los leños
function camp() {
  const img = (cls, src, at) => Object.assign(box('img', cls, at), { src });
  // una tira de 5 cuadros que se recorre dentro de una ventana (la imagen se pide de noche: loadCamp)
  const roast = (cls, file, { x, y, w, h, frames }) => {
    const strip = box('img', `${cls}__strip`, [0, 0, w * frames, h]);
    strip.dataset.src = `assets/sprites/${file}.webp`;
    return box('div', cls, [x, y, w, h], strip);
  };
  const dot = (cls, cx, cy, rad) => box('i', cls, [cx - rad, cy - rad, rad * 2, rad * 2]);
  return group('sc-camp',
    shape('sc-fire-light', [FIRE.x - 140, FIRE.y - 160, 280, 180], `${FIRE.x - 140} ${FIRE.y - 160} 280 180`,
      s('circle', { class: 'sc-fire-glow', cx: FIRE.x, cy: FIRE.y - 34, r: 125, fill: 'url(#scFire)' }),
      s('ellipse', { class: 'sc-fire-ground', cx: FIRE.x - 20, cy: FIRE.y + 2, rx: 120, ry: 15, fill: '#FFC478', opacity: '0.32' })),
    roast('sc-roast', 'oso-malvavisco', ROAST),
    // el zorro: mira el malvavisco, se asoma, se le hace agua la boca, ¡se quema!, se lo come
    roast('sc-roast2', 'zorro-malvavisco', ROAST2),
    // fogata del dibujo: leños quietos y llama que titila
    img('sc-fire-logs', 'assets/sprites/fogata-lenos.webp', [FIRE.x - 24.75, FIRE.y - 17.75, 49.5, 18]),
    // (v6.0.0) La fogata nueva de la noche ártica (la misma de la entrada): la llama crece y se ladea desde
    // la base, siempre a 100 % o más, y el centro amarillo se estira a otro ritmo (FONDOS-NOCHE.md)
    img('sc-flame', 'assets/scenes/fogata-llama.webp', [FIRE.x - 15.3, FIRE.y - 51.4, 30.6, 42.4]),
    img('sc-flame-core', 'assets/scenes/fogata-centro.webp', [FIRE.x - 9.2, FIRE.y - 34.4, 18.4, 24.1]),
    // (v5.1.0) 2 chispas y 2 bocanadas de humo (antes 3 y 4)
    ...[0, 1].map((i) => dot(`sc-spark sc-spark--${i}`, FIRE.x - 4 + i * 9, FIRE.y - 56, 2)),
    // humo de la fogata
    ...[0, 1].map((i) => dot(`sc-firesmoke sc-firesmoke--${i}`, FIRE.x, FIRE.y - 64, 10 + i * 3)));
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
  // Al pasar al tema oscuro la escena es de noche ártica aunque sea de día: se piden el oso y el zorro
  new MutationObserver(loadCamp).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const art = buildSvg();
  const haze = buildHaze();
  const moving = buildMoving();
  const bergs = buildBergs();
  rootEl.replaceChildren(buildSky(), buildCelestial(), buildNightSky(), art, moving, haze, bergs);
  const fit = () => fitScene([art, haze], [moving, bergs.firstChild]);
  window.addEventListener('resize', fit);
  // En Windows la barra de desplazamiento cambia el ancho del paisaje sin avisar a la ventana: sin esto, la luz del
  // iglú y la fogata se quedaban corridas frente al dibujo (tests/e2e_iglu.py)
  if (globalThis.ResizeObserver) new ResizeObserver(fit).observe(rootEl);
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
  fit(); // (v4.5.1) con los animales ya puestos: se sabe a qué altura caminan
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
  if (!rootEl) return;
  rootEl.dataset.phase = phase;
  loadCamp();
}
/** El oso y el zorro de la fogata (170 KB) solo salen de noche o en el tema oscuro: se piden cuando hacen falta. */
function loadCamp() {
  if (!rootEl || (rootEl.dataset.phase !== 'night' && document.documentElement.dataset.theme !== 'dark')) return;
  for (const img of rootEl.querySelectorAll('img[data-src]')) {
    img.src = img.dataset.src;
    img.removeAttribute('data-src');
  }
}
