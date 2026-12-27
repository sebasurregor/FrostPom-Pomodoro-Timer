/**
 * FrostPom — (v6.0.0) Aurora: el aviso antes del permiso de notificaciones (AN-notificaciones).
 *
 * Android 13 o superior pide el permiso con una ventana del sistema que solo sale una vez. Antes de
 * esa ventana, FrostPom explica para qué sirve con una tarjeta y una campana que se mece. Solo si
 * toca «Activar» se abre la ventana del sistema; con «Ahora no» no se pierde la oportunidad.
 */
import { h, svg } from './dom.js';
import { openDialog, focusPrimary } from './feedback.js';

/** La campana en capas: asa, cuerpo que se aplasta desde arriba, boca que se abre y badajo. */
function bell() {
  const body = svg('svg', { width: 160, height: 170, viewBox: '0 0 160 170', class: 'nb__svg', 'aria-hidden': 'true', focusable: 'false' },
    svg('defs', {},
      svg('linearGradient', { id: 'nbBody', x1: 0, y1: 0, x2: 1, y2: 1 }, svg('stop', { offset: 0, 'stop-color': '#F3EEFF' }), svg('stop', { offset: 0.45, 'stop-color': '#BBA6F7' }), svg('stop', { offset: 1, 'stop-color': '#6E5AC4' })),
      svg('radialGradient', { id: 'nbShine', cx: 0.32, cy: 0.28, r: 0.55 }, svg('stop', { offset: 0, 'stop-color': '#FFFFFF', 'stop-opacity': 0.95 }), svg('stop', { offset: 1, 'stop-color': '#FFFFFF', 'stop-opacity': 0 }))),
    svg('path', { d: 'M80 22c-32 0-46 24-48 56-2 26-8 40-18 50h132c-10-10-16-24-18-50-2-32-16-56-48-56z', fill: 'url(#nbBody)' }),
    svg('ellipse', { cx: 62, cy: 60, rx: 15, ry: 24, fill: 'url(#nbShine)' }));
  const mouth = svg('svg', { width: 160, height: 170, viewBox: '0 0 160 170', class: 'nb__svg', 'aria-hidden': 'true', focusable: 'false' },
    svg('defs', {},
      svg('linearGradient', { id: 'nbIn', x1: 0, y1: 0, x2: 0, y2: 1 }, svg('stop', { offset: 0, 'stop-color': '#2E2470' }), svg('stop', { offset: 1, 'stop-color': '#5440A8' })),
      svg('clipPath', { id: 'nbInClip' }, svg('ellipse', { cx: 80, cy: 128, rx: 57, ry: 17 })),
      svg('clipPath', { id: 'nbLow' }, svg('rect', { x: 0, y: 128, width: 160, height: 60 }))),
    svg('g', { 'clip-path': 'url(#nbLow)' },
      svg('ellipse', { cx: 80, cy: 128, rx: 66, ry: 22, fill: '#D7CBFF' }),
      svg('ellipse', { cx: 80, cy: 128, rx: 57, ry: 17, fill: 'url(#nbIn)' }),
      svg('g', { 'clip-path': 'url(#nbInClip)' },
        svg('g', { class: 'nb__clap' },
          svg('rect', { x: 78, y: 112, width: 4, height: 22, rx: 2, fill: '#B9A8F5' }),
          svg('circle', { cx: 80, cy: 140, r: 12, fill: '#9A86EA' }),
          svg('circle', { cx: 76, cy: 136, r: 4, fill: '#E7DEFF' })))));
  const knob = svg('svg', { width: 160, height: 170, viewBox: '0 0 160 170', class: 'nb__svg', 'aria-hidden': 'true', focusable: 'false' },
    svg('rect', { x: 72, y: 8, width: 16, height: 20, rx: 8, fill: '#A894F2' }),
    svg('rect', { x: 76, y: 11, width: 4, height: 8, rx: 2, fill: '#E7DEFF', opacity: 0.8 }));
  return h('div', { class: 'nb', 'aria-hidden': 'true' },
    h('span', { class: 'nb__glow' }), h('span', { class: 'nb__wave' }), h('span', { class: 'nb__wave nb__wave--2' }),
    h('span', { class: 'nb__arc nb__arc--l' }), h('span', { class: 'nb__arc nb__arc--r' }),
    h('div', { class: 'nb__sway' }, h('div', { class: 'nb__body' }, body), h('div', { class: 'nb__mouth' }, mouth), h('div', { class: 'nb__knob' }, knob)));
}

/** true si tocó «Activar» (entonces se pide el permiso del sistema). */
export async function askNotificationsCard() {
  const r = await openDialog({
    className: 'dlg--sheet dlg--notify',
    body: [
      h('div', { class: 'notify__art' },
        h('button', { type: 'button', class: 'notify__close', 'aria-label': 'Cerrar', onclick: (e) => e.currentTarget.closest('dialog').close('later') }, '×'),
        bell()),
      h('h2', { class: 'dlg__title notify__title', id: 'dlgTitle', text: 'Activa las notificaciones' }),
      h('p', { class: 'dlg__text', text: 'Te avisamos cuando termine cada sesión y cada descanso, aunque cierres la app.' }),
    ],
    actions: [
      { label: 'Ahora no', value: 'later' },
      { label: 'Activar', value: 'on', variant: 'btn--lilac', primary: true },
    ],
    onOpen: focusPrimary,
  });
  return r === 'on';
}
