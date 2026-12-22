/*
 * FrostPom — en el celular, menos paneles y más paisaje (v4.3).
 *
 * Una sección con data-sheet="Título" se esconde en el celular y en su lugar aparece un botón
 * (dentro del contenedor que dice data-sheet-in). Al tocarlo, la sección se abre encima como una
 * ventana, con una × para cerrarla (también se cierra con Escape, con el botón atrás de Android y
 * al cambiar de pantalla). En pantallas grandes todo se ve como siempre: no cambia nada.
 *
 *   data-sheet-icon  = el ícono del botón (assets/icons/<nombre>.webp; v5.1.0, antes un emoji)
 *   data-sheet-meta  = selector de un texto de la sección que se copia en el botón ("3 de 18")
 *   data-sheet-style = "bottom" para una ventana pequeña abajo (Duración), si no ocupa la pantalla
 */
import { h } from './dom.js';
import { pic } from './pics.js';
import { tr } from '../i18n.js';

const PHONE = '(max-width: 899px)';
const isPhone = () => typeof window.matchMedia === 'function' && window.matchMedia(PHONE).matches;
let current = null;
let opener = null;
let holder = null; // (Fase 9) en el escritorio guarda el lugar de la sección mientras es ventana

export const sheetOpen = () => !!current;
export const isWide = () => !isPhone();

/** Abre una sección como ventana. (Fase 9) En el escritorio también: una ventana centrada (VERSION-WEB.md). */
export function openSheet(sec, from = null) {
  if (!sec) return;
  closeSheet({ restore: false });
  if (!isPhone()) {
    // La sección sigue en su lugar de la página: un hueco del mismo tamaño evita que lo de alrededor se mueva
    const r = sec.getBoundingClientRect();
    if (r.height) {
      holder = h('div', { class: 'dk-holder', 'aria-hidden': 'true' });
      holder.style.height = `${r.height}px`;
      sec.before(holder);
    }
  }
  document.dispatchEvent(new Event('frostpom:sheet-open')); // la tienda de comida se cierra
  current = sec;
  opener = from;
  sec.classList.add('is-open');
  sec.setAttribute('role', 'dialog');
  sec.setAttribute('aria-modal', sec.dataset.sheetStyle === 'bottom' && isPhone() ? 'false' : 'true');
  document.documentElement.classList.add('sheet-open');
  if (sec.dataset.sheetStyle !== 'bottom' || !isPhone()) document.documentElement.classList.add('sheet-full');
  if (from) from.setAttribute('aria-expanded', 'true');
  const x = sec.querySelector('.sheet-close');
  if (x) x.focus({ preventScroll: true });
  sec.scrollTop = 0;
}

/** Cierra la ventana abierta. Devuelve true si había una. */
export function closeSheet({ restore = true } = {}) {
  if (!current) return false;
  current.classList.remove('is-open');
  current.removeAttribute('role');
  current.removeAttribute('aria-modal');
  if (holder) { holder.remove(); holder = null; }
  const was = current;
  queueMicrotask(() => document.dispatchEvent(new CustomEvent('frostpom:sheet-close', { detail: was })));
  document.documentElement.classList.remove('sheet-open', 'sheet-full');
  if (opener) {
    opener.setAttribute('aria-expanded', 'false');
    if (restore) opener.focus({ preventScroll: true });
  }
  current = null;
  opener = null;
  return true;
}

// (v6.0.0, QA-001) Una ventana que ocupa la pantalla es modal: con Tab el foco da la vuelta dentro de ella
// y no se escapa a los botones que quedan tapados detrás (las misiones, la barra de abajo…).
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
function trapTab(e) {
  if (!current || current.getAttribute('aria-modal') !== 'true' || document.querySelector('dialog[open]')) return;
  const items = [...current.querySelectorAll(FOCUSABLE)].filter((el) => el.getClientRects().length && !el.closest('[hidden], [inert]'));
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  const inside = current.contains(document.activeElement);
  if (e.shiftKey && (!inside || document.activeElement === first)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (!inside || document.activeElement === last)) { e.preventDefault(); first.focus(); }
}

/** Botones de las secciones escondidas (se vuelven a pintar cuando cambian los datos). */
export function renderSheetTiles() {
  const boxes = new Map();
  document.querySelectorAll('[data-sheet][data-sheet-in]').forEach((sec) => {
    const box = document.querySelector(sec.dataset.sheetIn);
    if (!box) return;
    if (!boxes.has(box)) boxes.set(box, []);
    const metaEl = sec.dataset.sheetMeta ? sec.querySelector(sec.dataset.sheetMeta) : null;
    const meta = metaEl ? metaEl.textContent.trim() : '';
    const btn = h('button', {
      type: 'button', class: 'sheet-tile', 'aria-expanded': String(current === sec), 'aria-haspopup': 'dialog',
      onclick: (e) => openSheet(sec, e.currentTarget),
    },
    h('span', { class: 'sheet-tile__icon', 'aria-hidden': 'true' }, sec.dataset.sheetIcon ? pic(sec.dataset.sheetIcon, 30) : '•'),
    h('span', { class: 'sheet-tile__text' },
      h('b', { text: sec.dataset.sheet }),
      meta ? h('small', { text: meta }) : null));
    if (current === sec) opener = btn;
    boxes.get(box).push(btn);
  });
  for (const [box, btns] of boxes) box.replaceChildren(...btns);
}

/** Pone la × a cada sección y escucha Escape, el cambio de pantalla y el tamaño de la ventana. */
export function initSheets() {
  document.querySelectorAll('[data-sheet]').forEach((sec) => {
    if (sec.querySelector(':scope > .sheet-close, :scope > * > .sheet-close')) return;
    const head = sec.querySelector(':scope > .panel__head, :scope > .prog__head') || sec;
    head.append(h('button', { type: 'button', class: 'icon-btn sheet-close', 'aria-label': tr('Cerrar'), title: tr('Cerrar'), onclick: () => closeSheet() }, '×'));
  });
  renderSheetTiles();
  // (v6.0.0) Cualquier elemento con data-opens-sheet="Título" abre esa ventana (la píldora de la semana,
  // «Historial ↗», el carrusel de compañeros…). En pantallas grandes la sección ya está a la vista: se lleva hasta ella.
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('[data-opens-sheet]');
    if (!el) return;
    const sec = document.querySelector(`[data-sheet="${CSS.escape(el.dataset.opensSheet)}"]`);
    if (!sec) return;
    e.preventDefault();
    openSheet(sec, el); // (Fase 9) la web no se desplaza: también se abre como ventana
  });
  // (Fase 9) En el escritorio, un clic en el fondo oscurecido cierra la ventana (y no toca lo de detrás)
  document.addEventListener('click', (e) => {
    if (!current || isPhone() || document.querySelector('dialog[open]')) return;
    if (current.contains(e.target) || !e.target.isConnected) return;
    e.preventDefault();
    e.stopPropagation();
    closeSheet();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && current && !document.querySelector('dialog[open]')) closeSheet();
    if (e.key === 'Tab') trapTab(e);
  });
  window.addEventListener('hashchange', () => closeSheet({ restore: false }));
  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia(PHONE);
    const onChange = () => closeSheet({ restore: false }); // de celular a escritorio (o al revés) cambia la ventana
    if (mq.addEventListener) mq.addEventListener('change', onChange);
  }
}
