/**
 * FrostPom — (v6.0.0) Aurora: la llama de racha nueva (02-animaciones/llama-racha.html, AN-llama).
 * Llama plana propia: punta gordita a la izquierda, lengüita a la derecha y, apagada, una llama
 * CONGELADA que suelta astillas de escarcha al encenderse.
 *
 *   flame({ mode: 'ignite' | 'idle' | 'off', size })  → el escenario completo (celebración de racha)
 *   flameIcon(active, size)                          → solo el reposo, pequeño (barra de arriba y Progreso)
 *
 * Solo se animan transform y opacity. Con «Menos animaciones», reducir movimiento del sistema o el
 * modo ligero, la llama aparece directamente en su estado final (css/components.css, «Llama de racha»).
 */
import { h, svg } from './dom.js';

const W = 240;
const H = 320;
const layer = (cls, ...kids) => h('div', { class: `fp-l ${cls}` }, ...kids);
const art = (...paths) => svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: 'fp-svg', 'aria-hidden': 'true', focusable: 'false' }, ...paths);
const path = (d, fill, extra = {}) => svg('path', { d, fill, ...extra });

const OUTER = 'M120 272C78 272 54 247 54 208C54 170 76 146 90 120C97 107 99 90 92 70C126 80 148 104 157 128C163 118 165 106 162 95C179 114 186 147 186 199C186 243 160 272 120 272Z';
const MIDDLE = 'M120 270C89 270 72 252 72 224C72 197 88 180 100 162C106 153 109 141 105 128C130 140 146 160 151 182C156 174 158 165 156 156C167 171 170 192 169 214C167 250 147 270 120 270Z';
const CORE = 'M120 267C103 267 93 256 93 241C93 224 106 212 116 196C121 206 128 213 136 221C143 228 147 233 147 242C147 257 136 267 120 267Z';

/** Pone propiedades CSS a un elemento (la política de seguridad solo deja CSSOM). */
function vars(el, map) {
  for (const [k, v] of Object.entries(map)) el.style.setProperty(k, v);
  return el;
}

/** Las tres capas de la llama en reposo (amarilla, naranja y la gota blanca). */
function restLayers(on) {
  return layer('fp-rest',
    layer('fp-ro', art(path(OUTER, on ? '#FFC800' : '#3C4650'))),
    layer('fp-rm', art(path(MIDDLE, on ? '#FF6B00' : '#525E6A'))),
    on ? layer('fp-rc', art(path(CORE, '#FFFFFF'))) : null);
}

function stageBox(size, stage, extra = '') {
  const box = h('span', { class: `fp-box ${extra}`.trim(), 'aria-hidden': 'true' }, stage);
  vars(box, { '--fp-w': `${Math.round(size * 0.75)}px`, '--fp-h': `${size}px`, '--fp-k': String(size / H) });
  return box;
}

/** El escenario completo. mode: 'ignite' (se enciende y queda en reposo), 'idle' o 'off'. */
export function flame({ mode = 'ignite', size = 240 } = {}) {
  const shards = [[-86, 4, -140, '#B8C8D8'], [-62, -52, 90, '#E1EAF2'], [-22, -78, -60, '#B8C8D8'], [26, -74, 120, '#E1EAF2'], [66, -46, -100, '#B8C8D8'], [88, 8, 150, '#E1EAF2'], [-40, 16, 40, '#E1EAF2'], [44, 18, -30, '#B8C8D8']]
    .map(([dx, dy, rot, fill]) => vars(h('i', { class: 'fp-shard' },
      svg('svg', { width: 22, height: 22, viewBox: '-11 -11 22 22', 'aria-hidden': 'true' }, path('M0 -9L8 6L-8 5Z', fill))), { '--dx': `${dx}px`, '--dy': `${dy}px`, '--rot': `${rot}deg` }));
  const ballSparks = [0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => vars(h('i', { class: `fp-bsp fp-bsp--${i % 2 ? 'o' : 'y'}` }), { '--a': `${a}deg` }));
  const embers = [[96, 150, -30, -66, -24, 'o'], [146, 140, 34, -72, 26, 'y'], [78, 186, -44, -40, -48, 'y'], [160, 180, 46, -46, 46, 'o']]
    .map(([l, t, dx, dy, rot, c]) => vars(h('i', { class: `fp-emb fp-emb--${c}` }), { left: `${l}px`, top: `${t}px`, '--dx': `${dx}px`, '--dy': `${dy}px`, '--rot': `${rot}deg` }));
  const rising = [[100, 104, 0], [130, 78, 600], [152, 112, 1200]]
    .map(([l, t, d]) => vars(h('i', { class: 'fp-isp' }), { left: `${l}px`, top: `${t}px`, 'animation-delay': `${d}ms` }));
  const stage = h('div', { class: `fp-stage m-${mode}` },
    layer('fp-shadow', art(svg('ellipse', { cx: 120, cy: 276, rx: 40, ry: 8, fill: '#07090C' }))),
    h('div', { class: 'fp-shards' }, ...shards),
    layer('fp-jump',
      layer('fp-off', art(path(OUTER, '#3C4650'), path(MIDDLE, '#525E6A'))),
      layer('fp-ball',
        art(svg('circle', { cx: 120, cy: 200, r: 30, fill: '#FF4B2B' }), svg('circle', { cx: 114, cy: 194, r: 17, fill: '#FF6B00' }), svg('circle', { cx: 110, cy: 190, r: 6, fill: '#FFC800' })),
        layer('fp-rib', art(
          path('M120 160a40 40 0 0 1 38 28', 'none', { stroke: '#FFC800', 'stroke-width': 10, 'stroke-linecap': 'round' }),
          path('M156 216a40 40 0 0 1 -46 22', 'none', { stroke: '#FFC800', 'stroke-width': 10, 'stroke-linecap': 'round' }),
          path('M86 214a40 40 0 0 1 8 -44', 'none', { stroke: '#FFC800', 'stroke-width': 10, 'stroke-linecap': 'round' }),
          svg('circle', { cx: 164, cy: 196, r: 4, fill: '#FFC800' }), svg('circle', { cx: 104, cy: 242, r: 4, fill: '#FFC800' }))),
        ...ballSparks),
      layer('fp-spear', art(
        path('M120 272C103 272 97 258 99 238C102 198 112 146 121 92C127 146 137 198 140 238C142 258 136 272 120 272Z', '#FF4B2B'),
        path('M120 265C113 265 110 256 111 245C113 218 117 186 121 152C124 186 128 218 129 245C130 256 127 265 120 265Z', '#FFC800'),
        path('M84 150v28M156 150v28', 'none', { stroke: '#FFC800', 'stroke-width': 5, 'stroke-linecap': 'round' }))),
      layer('fp-tall', art(
        path('M120 272C76 272 52 245 54 205C56 172 66 152 62 118C78 130 85 146 87 162C88 128 100 96 91 52C112 72 122 100 124 128C129 98 141 70 138 28C162 62 169 102 161 140C170 129 176 114 176 96C191 126 191 168 187 206C183 247 159 272 120 272Z', '#FFC800'),
        path('M120 270C90 270 73 252 73 222C73 197 85 183 85 160C96 172 101 185 101 198C104 172 112 148 109 118C127 138 133 163 131 188C139 173 147 156 147 136C163 164 167 196 165 222C163 253 147 270 120 270Z', '#FF4B2B'),
        path('M120 267C104 267 95 257 95 243C95 227 107 216 117 201C121 211 128 218 135 225C141 231 145 236 145 244C145 258 135 267 120 267Z', '#FFFFFF'))),
      restLayers(true),
      ...embers),
    ...rising);
  const box = stageBox(size, stage, 'fp-box--full');
  // Al terminar de encenderse (2,8 s) queda en reposo, balanceándose
  if (mode === 'ignite') setTimeout(() => { stage.className = 'fp-stage m-idle'; }, 2800);
  return box;
}

/** La llama pequeña en reposo (encendida o congelada), sin las capas de la secuencia. */
export function flameIcon(active, size = 22) {
  const stage = h('div', { class: `fp-stage fp-stage--icon m-${active ? 'idle' : 'off-icon'}` }, restLayers(active));
  return stageBox(size, stage, `fp-box--icon${active ? ' is-on' : ''}`);
}
