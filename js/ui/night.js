/*
 * FrostPom — (v6.0.0) Aurora · Fase 8b: los fondos de noche ártica (03-pantallas/FONDOS-NOCHE.md).
 *   Nivel A  · la escena de entrar: el dibujo con la aurora que respira, rayos suaves, estrellas que
 *              titilan y una estrella fugaz (la fogata está en index.html; la nieve, en gate-snow.js).
 *   Nivel C′ · formularios de acceso en el celular con tema oscuro: el degradado con brillos de aurora
 *              (tokens.css) y aquí sus estrellas.
 *   Dentro de la app el fondo es siempre el polo con sus animales (scenery.js), en todas las pestañas y
 *   en los dos temas: estos fondos son solo para entrar y crear cuenta.
 * Solo se mueven transform y opacity: el desenfoque va dentro de cada SVG, que no cambia.
 */
import { svg as s } from './dom.js';

const div = (cls, ...kids) => {
  const el = document.createElement('div');
  el.className = cls;
  el.append(...kids);
  return el;
};

/** Estrellas que titilan: [x %, y %, retraso en ms]. */
function twinkles(list) {
  return list.map(([x, y, delay]) => {
    const st = document.createElement('span');
    st.className = 'sc-twinkle';
    st.style.left = `${x}%`;
    st.style.top = `${y}%`;
    st.style.animationDelay = `${delay}ms`;
    return st;
  });
}
const CALM_STARS = [[14, 6, 0], [63, 4, 470], [86, 14, 940], [37, 20, 1410]];
const SCENE_STARS = [[8, 4, 0], [22, 9, 470], [37, 3, 940], [55, 7, 1410], [70, 11, 1880], [86, 5, 2350],
  [12, 17, 2820], [48, 15, 90], [93, 19, 560], [30, 24, 1030], [64, 22, 1500], [5, 31, 1970]];

/** Un trazo de aurora desenfocado que sigue la aurora pintada del dibujo. */
function band({ cls, id, box, colors: [a, b], d, width, blur }) {
  return s('svg', { class: `sc-aurora ${cls}`, viewBox: `0 0 ${box}`, preserveAspectRatio: 'none', focusable: 'false' },
    s('defs', {},
      s('linearGradient', { id: `${id}g`, x1: 0, y1: 0, x2: 1, y2: 0 },
        s('stop', { offset: 0, 'stop-color': a, 'stop-opacity': 0 }),
        s('stop', { offset: 0.25, 'stop-color': a }),
        s('stop', { offset: 0.8, 'stop-color': b }),
        s('stop', { offset: 1, 'stop-color': b, 'stop-opacity': 0.6 })),
      s('filter', { id: `${id}f`, x: '-30%', y: '-60%', width: '160%', height: '220%' }, s('feGaussianBlur', { stdDeviation: blur }))),
    s('path', { d, stroke: `url(#${id}g)`, 'stroke-width': width, fill: 'none', 'stroke-linecap': 'round', filter: `url(#${id}f)` }));
}
const GREEN = ['#7CF7C2', '#5BE3A6'];
const VIOLET = ['#C68CFF', '#9B6BFF'];
// Cada dibujo (vertical y ancho) tiene su propia aurora: los trazos están en las medidas del dibujo
const LIVE = {
  tall: [
    { cls: 'sc-aurora--green', id: 'gnTG', box: '1206 2160', colors: GREEN, d: 'M-40 840 C 200 700, 400 590, 600 520 S 900 360, 1250 170', width: 150, blur: 40 },
    { cls: 'sc-aurora--violet', id: 'gnTV', box: '1206 2160', colors: VIOLET, d: 'M-40 760 C 200 620, 420 500, 620 430 S 920 220, 1250 0', width: 90, blur: 36 },
  ],
  wide: [
    { cls: 'sc-aurora--green', id: 'gnWG', box: '1920 1072', colors: GREEN, d: 'M300 640 C 450 420, 650 330, 800 300 S 1200 230, 1950 110', width: 130, blur: 34 },
    { cls: 'sc-aurora--violet', id: 'gnWV', box: '1920 1072', colors: VIOLET, d: 'M330 560 C 450 380, 700 200, 950 120 S 1150 20, 1300 -20', width: 80, blur: 30 },
  ],
};

/** Niveles A y C′: lo que vive en la pantalla de entrar (#gateScene). Va antes de la nieve. */
export function mountGateNight(scene = document.getElementById('gateScene')) {
  const art = scene && scene.querySelector('.gate-scene__art');
  if (!art || scene.querySelector('.gate-stars')) return;
  const rays = div('gate-rays', document.createElement('i'));
  const live = div('gate-live',
    div('gate-live__tall', ...LIVE.tall.map(band)),
    div('gate-live__wide', ...LIVE.wide.map(band)),
    rays, ...twinkles(SCENE_STARS));
  art.insertBefore(live, art.querySelector('.campfire'));
  const shoot = document.createElement('span');
  shoot.className = 'sc-shoot gate-shoot';
  scene.append(shoot, div('gate-stars', ...twinkles(CALM_STARS)));
}
