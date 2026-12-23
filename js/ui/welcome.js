/**
 * FrostPom — (v6.0.0) Aurora: la bienvenida y el tutorial del widget.
 *
 *  - welcomeTour(): AV-animacion-bienvenida + AV-bienvenida-1/2/3. La primera vez que se abre la app
 *    (sin cuenta), el reloj aurora se dibuja, Pingu salta adentro y saluda, y después vienen 3
 *    tarjetas: compañía, tu polo y rangos. Devuelve 'create', 'signin' o 'skip'.
 *  - widgetTour(): AN-widget. Solo en la app de Android: la misma entrada y 4 pasos para poner el
 *    widget en la pantalla de inicio.
 *
 * Con «Menos animaciones» (o reducir movimiento del sistema) todo aparece en su estado final y el
 * carrusel no avanza solo.
 */
import * as FX from './effects.js';
import { h, svg } from './dom.js';
import { openDialog, gateArt } from './feedback.js';
import { companion, penguin } from './companions.js';
import { pic } from './pics.js';
import { store } from './context.js';
import { t, tr } from '../i18n.js';

const calm = () => FX.motionOff() || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
const WELCOME_KEY = 'welcome_seen';
export const welcomeSeen = () => store.pref.get(WELCOME_KEY) === '1';

/** El anillo de Enfocar (el mismo dibujo: marca gruesa con borde), para las ilustraciones. */
function miniRing({ size = 300, part = 1, cls = '' } = {}) {
  const R = 120;
  const C = 2 * Math.PI * R;
  const at = (n, r, k) => svg('circle', { cx: 150, cy: 150, r, class: `mring__${k}`, ...n });
  const arc = at({ 'stroke-dasharray': C.toFixed(1), 'stroke-dashoffset': (C * (1 - part)).toFixed(1), transform: 'rotate(-90 150 150)' }, R, 'arc');
  arc.style.setProperty('--c', C.toFixed(1));
  return svg('svg', { viewBox: '0 0 300 300', width: size, height: size, class: `mring ${cls}`.trim(), 'aria-hidden': 'true', focusable: 'false' },
    at({}, R, 'track'), arc, at({}, 138, 'edge'), at({}, 102, 'edge'),
    svg('g', { class: 'splash__knob' }, svg('circle', { cx: 150, cy: 30, r: 13, class: 'mring__knob' })));
}

/** El reloj de Enfocar que se dibuja solo, con Pingu que salta adentro y saluda. */
function splashClock() {
  return h('div', { class: 'splash__clock', 'aria-hidden': 'true' },
    h('span', { class: 'splash__glow' }),
    miniRing({ cls: 'splash__svg' }),
    h('b', { class: 'splash__time', text: '25:00' }),
    h('span', { class: 'splash__pingu' }, penguin('saludo', { size: 120 })));
}

/**
 * Un carrusel de tarjetas: avanza solo cada 3,6 s (no con menos animaciones), se desliza con el
 * dedo y los puntos llevan a cada tarjeta. Devuelve { el, start, stop, index }.
 */
function carousel(slides, { label, onChange } = {}) {
  let i = 0;
  let timer = 0;
  const track = h('div', { class: 'tour__track', 'aria-live': 'polite' });
  const panes = slides.map((s, n) => h('section', {
    class: 'tour__slide', role: 'group', 'aria-roledescription': tr('tarjeta'), 'aria-label': t('{n} de {total}', { n: n + 1, total: slides.length }),
    dataset: { tint: s.tint || '' },
  }, h('div', { class: 'tour__art', 'aria-hidden': 'true' }, s.art), h('h3', { class: 'tour__title', text: s.title }), h('p', { class: 'tour__text', text: s.text })));
  track.append(...panes);
  const dots = h('div', { class: 'tour__dots', role: 'group', 'aria-label': tr('Elegir tarjeta') }, slides.map((s, n) => h('button', {
    type: 'button', class: 'tour__dot', 'aria-label': t('Tarjeta {n}', { n: n + 1 }), onclick: () => { go(n); stop(); },
  })));
  dots.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) stop(); }); // con el teclado, las tarjetas dejan de pasar solas
  function go(n) {
    i = (n + slides.length) % slides.length;
    panes.forEach((p, k) => { p.classList.toggle('is-on', k === i); p.toggleAttribute('inert', k !== i); p.setAttribute('aria-hidden', String(k !== i)); });
    [...dots.children].forEach((d, k) => d.setAttribute('aria-current', String(k === i)));
    if (onChange) onChange(i);
  }
  function start() { stop(); if (!calm()) timer = setInterval(() => go(i + 1), 3600); }
  function stop() { clearInterval(timer); timer = 0; }
  // Deslizar con el dedo
  let x0 = null;
  track.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
  track.addEventListener('pointerup', (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (Math.abs(dx) < 40) return;
    const rtl = document.documentElement.dir === 'rtl';
    go(i + ((dx < 0) !== rtl ? 1 : -1));
    stop();
  });
  go(0);
  const el = h('div', { class: 'tour__carousel', role: 'region', 'aria-roledescription': tr('carrusel'), 'aria-label': label }, track, dots);
  return { el, start, stop, index: () => i, go };
}

/** Una cápsula pequeña de ejemplo (ícono + texto) para las ilustraciones. */
const chip = (icon, text, cls = '') => h('span', { class: `tour-chip ${cls}`.trim() }, pic(icon, 20), h('b', { text }));

function welcomeSlides() {
  return [
    {
      tint: 'mint',
      title: 'Estudia con compañía',
      text: 'Elige a tu compañero ártico: cada pomodoro lo alimenta y lo pone feliz.',
      art: h('div', { class: 'tour-art tour-art--pets' },
        ['zorro-artico', 'pinguino', 'oso-polar', 'oso-marino', 'tiburon-martillo'].map((id, n) => h('span', { class: `tour-blob tour-blob--${n + 1}` }, gateArt(['mint', 'lavender', 'gold', 'peach', 'blue'][n], companion(id, { size: n === 1 ? 104 : 92 }))))),
    },
    {
      tint: 'blue',
      title: 'Tu polo cambia contigo',
      text: 'Ciclos de enfoque y descanso con un paisaje que va del amanecer a la noche.',
      art: h('div', { class: 'tour-art tour-art--phone' },
        h('span', { class: 'tour-phone' },
          h('span', { class: 'tour-phone__hud' }, h('span', { class: 'tour-phone__pill' }, pic('fuego', 14), h('b', { text: '4' })), h('span', { class: 'tour-phone__pill' }, pic('gema', 14), h('b', { text: '140' }))),
          h('span', { class: 'tour-phone__ring' }, miniRing({ size: 146, part: 0.72 }), h('b', { text: '25:00' }), h('span', { class: 'tour-phone__pet' }, companion('zorro-artico', { size: 58 }))),
          h('span', { class: 'tour-phone__btn', text: 'Empezar' }),
          h('span', { class: 'tour-phone__snow' })),
        chip('copo', tr('Amanecer → noche'), 'tour-chip--a'),
        chip('reloj', '25 + 5', 'tour-chip--b')),
    },
    {
      tint: 'gold',
      title: 'Sube de rango cada semana',
      text: 'Gana XP y gemas, cumple misiones y compite en el ranking.',
      art: h('div', { class: 'tour-art tour-art--rank' },
        h('span', { class: 'tour-shield' }, svg('svg', { viewBox: '0 0 120 140', 'aria-hidden': 'true', focusable: 'false' },
          svg('path', { d: 'M60 6l48 16v40c0 34-20 58-48 72C32 120 12 96 12 62V22z', class: 'tour-shield__out' }),
          svg('path', { d: 'M60 20l36 12v30c0 26-15 45-36 56-21-11-36-30-36-56V32z', class: 'tour-shield__in' }),
          svg('path', { d: 'M50 52v34M70 52v34', class: 'tour-shield__mark' }))),
        chip('fuego', t('{n} días', { n: 4 }), 'tour-chip--a'),
        chip('gema', '+20', 'tour-chip--b'),
        chip('corona', t('Puesto {n}', { n: 12 }), 'tour-chip--c'),
        h('span', { class: 'tour-pingus' }, penguin('amor', { size: 104 }))),
    },
  ];
}

/** La entrada animada: el reloj, Pingu, el círculo que se cierra y la tarjeta que sigue. */
function introScene(after) {
  return h('div', { class: 'splash' }, splashClock(), h('div', { class: 'splash__after' }, after));
}

/** AV-animacion-bienvenida + AV-bienvenida-1/2/3. Devuelve 'create', 'signin' o 'skip'. */
export async function welcomeTour() {
  const tour = carousel(welcomeSlides(), { label: tr('Bienvenida a FrostPom') });
  const scene = h('div', { class: 'welcome' },
    h('h2', { class: 'sr-only', id: 'dlgTitle', text: 'Bienvenida a FrostPom' }),
    introScene(tour.el));
  const r = await openDialog({
    className: 'dlg--welcome',
    dismissable: false,
    body: [scene],
    actions: [{ label: 'Crear cuenta', value: 'create', variant: 'btn--gold btn--xl', primary: true }],
    footer: [h('p', { class: 'signin-switch' }, h('button', { type: 'button', class: 'link-btn', id: 'welcomeSignIn', onclick: (e) => e.currentTarget.closest('dialog').close('signin') }, '¿Ya tienes cuenta? Inicia sesión'))],
    onOpen: (dlg) => playIntro(dlg, scene, tour, 'skip'),
  });
  store.pref.set(WELCOME_KEY, '1');
  return r === 'create' || r === 'signin' ? r : 'skip';
}

/** La cabecera (FrostPom + «Saltar») y la secuencia: splash → círculo → carrusel. */
function playIntro(dlg, scene, tour, skipValue) {
  const box = dlg.querySelector('.dlg__box');
  box.prepend(h('div', { class: 'welcome__top' },
    h('span', { class: 'gate-brand' }, h('img', { class: 'gate-brand__logo', src: 'assets/icons/icon-carga.webp', width: '30', height: '30', alt: '', 'aria-hidden': 'true' }), 'FrostPom'),
    h('button', { type: 'button', class: 'welcome__skip', id: 'welcomeSkip', onclick: () => { tour.stop(); dlg.close(skipValue); } }, 'Saltar')));
  if (calm()) { scene.classList.add('is-ready'); tour.start(); return; }
  scene.classList.add('is-intro');
  setTimeout(() => { scene.classList.add('is-closing'); }, 2500);
  setTimeout(() => { scene.classList.remove('is-intro', 'is-closing'); scene.classList.add('is-ready'); tour.go(0); tour.start(); }, 3200);
  dlg.addEventListener('close', () => tour.stop(), { once: true });
}

// ---------------------------------------------------------------------
// AN-widget: tutorial del widget de Android
// ---------------------------------------------------------------------
/** Un teléfono ilustrado con la pantalla de inicio y lo que cambia en cada paso. */
function phone(step) {
  const icons = h('span', { class: 'wphone__grid' }, Array.from({ length: 8 }, () => h('i', {})));
  const widget = h('span', { class: 'wphone__widget' }, h('b', { text: '25:00' }), h('span', { text: tr('Empezar') }));
  const parts = [h('span', { class: 'wphone__clock', text: '12:00' }), icons];
  if (step === 0) parts.push(h('span', { class: 'wphone__tap' }));
  if (step === 1) parts.push(h('span', { class: 'wphone__menu' }, h('span', { text: tr('Fondos') }), h('span', { class: 'is-on', text: tr('Widgets') }), h('span', { text: tr('Ajustes') })), h('span', { class: 'wphone__tap wphone__tap--menu' }));
  if (step === 2) parts.push(h('span', { class: 'wphone__sheet' }, h('span', { class: 'wphone__search', text: tr('Buscar widgets') }), h('b', { class: 'wphone__app', text: 'FrostPom' }), widget, h('span', { class: 'wphone__tap wphone__tap--drag' })));
  if (step === 3) parts.push(h('span', { class: 'wphone__placed' }, widget.cloneNode(true)));
  return h('span', { class: `wphone wphone--${step + 1}` }, ...parts);
}

/** AN-widget. Solo tiene sentido en la app de Android. */
export async function widgetTour() {
  const steps = [
    { title: 'Mantén presionado', text: 'Mantén presionado un espacio vacío de tu pantalla de inicio.' },
    { title: 'Toca «Widgets»', text: 'En el menú que aparece, toca Widgets.' },
    { title: 'Busca FrostPom', text: 'Busca FrostPom en la lista y arrastra el widget a tu pantalla.' },
    { title: '¡Listo!', text: 'Empieza un pomodoro desde tu pantalla de inicio, sin abrir la app.' },
  ].map((s, n) => ({ ...s, tint: ['blue', 'lilac', 'mint', 'gold'][n], art: phone(n) }));
  const tour = carousel(steps, { label: tr('Cómo poner el widget') });
  const orb = h('div', { class: 'widget-orb', 'aria-hidden': 'true' },
    h('span', { class: 'widget-orb__ball' }, companion('zorro-artico', { size: 86 })),
    h('b', { class: 'widget-orb__word', text: 'Widget' }),
    h('span', { class: 'widget-orb__bar' }, h('i', {})),
    h('span', { class: 'widget-orb__label', text: tr('Preparando tu tutorial…') }));
  const scene = h('div', { class: 'welcome welcome--widget' },
    h('h2', { class: 'sr-only', id: 'dlgTitle', text: 'Cómo poner el widget' }),
    introScene(h('div', { class: 'widget-tour' }, orb, tour.el)));
  await openDialog({
    className: 'dlg--welcome dlg--widget',
    body: [scene],
    actions: [{ label: 'Entendido', value: 'ok', variant: 'btn--gold btn--xl', primary: true }],
    onOpen: (dlg) => {
      playIntro(dlg, scene, tour, 'skip');
      // Después del splash: el orbe con «WIDGET» y la barra de carga, y luego los pasos
      const later = calm() ? 0 : 3200;
      setTimeout(() => scene.classList.add('is-orb'), later);
      setTimeout(() => { scene.classList.remove('is-orb'); scene.classList.add('is-steps'); tour.go(0); tour.start(); }, calm() ? 0 : later + 1500);
    },
  });
  tour.stop();
}
