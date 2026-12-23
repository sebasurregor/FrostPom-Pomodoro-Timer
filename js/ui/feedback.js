/*
 * FrostPom — avisos: toasts, notificaciones del sistema y diálogos (uno a la vez).
 */
import { fireworks } from './fireworks.js';
import { enhancePasswords } from './password.js';
import { $, h, svg } from './dom.js';
import { pic } from './pics.js';
import { icon } from './icons.js';
import { petArt } from './companions.js';
import { tr } from '../i18n.js';

/** sub: una segunda línea más suave; action: { label, onClick }, un botón dentro del aviso (Aurora, FOC-05). */
export function toast(text, tone = 'info', { icon, ms = 3800, sub = '', action = null } = {}) {
  // (v5.1.0) icon: el nombre de un ícono de assets/icons ('fuego') o un elemento (pic(...)). Sin emojis.
  const art = typeof icon === 'string' ? (icon ? pic(icon, 26) : null) : icon;
  // (v6.0.0) aviso de cristal (Liquid Glass): la clase ae-lq
  const el = h('div', { class: `toast toast--${tone} ae-lq`, role: 'status' }, art ? h('span', { class: 'toast__icon', 'aria-hidden': 'true' }, art) : null, h('span', { class: 'toast__text' }, h('span', { text }), sub ? h('span', { class: 'toast__sub', text: sub }) : null),
    action ? h('button', { type: 'button', class: 'toast__btn', onclick: () => { el.remove(); action.onClick(); } }, action.label) : null);
  const box = $('#toasts');
  box.append(el);
  // (v4.4.1) Si la ventanita "Siempre encima" está abierta, el aviso también sale allá (pip.js)
  document.dispatchEvent(new CustomEvent('frostpom:toast', { detail: { text: el.textContent, tone } }));
  while (box.children.length > 3) box.firstElementChild.remove();
  setTimeout(() => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 350);
  }, ms);
  return el;
}

/** Toast siempre; además, notificación del sistema si la app está en segundo plano y hay permiso. */
export async function notify(title, body) {
  title = tr(title); body = tr(body);
  toast(`${title} ${body}`, 'good');
  if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = 'serviceWorker' in navigator ? await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 800))]) : null;
    const opts = { body, icon: 'assets/icons/icon-192.png', badge: 'assets/icons/icon-192.png', tag: 'frostpom', renotify: true };
    if (reg && reg.showNotification) await reg.showNotification(title, opts);
    else new Notification(title, opts);
  } catch {
    /* sin notificación del sistema; el toast ya avisó */
  }
}

// =====================================================================
// Diálogos: se encolan para que nunca haya dos abiertos a la vez.
// =====================================================================
export const dlg = $('#dlg');
let dialogChain = Promise.resolve();

/**
 * actions: [{ label, value, variant, primary, validate }]. validate() puede ser async y
 * devolver false para dejar el diálogo abierto. Resuelve con el value elegido o 'cancel'.
 */
/** Flecha para volver (el SVG que diseñó el autor; el color sale de CSS con currentColor). */
export function backArrow() {
  return svg('svg', { class: 'back-arrow', width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': 'true', focusable: 'false' },
    svg('path', { class: 'back-arrow__stem', d: 'M3.80042 8.55124H16.64', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }),
    svg('path', { d: 'M8.71799 2.1983L2.48682 8.42947L8.71799 14.6607', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
}

/**
 * back = valor con el que se cierra la ventana al tocar la flecha de volver (arriba a la
 * izquierda). Sin back, no hay flecha.
 */
let openSeq = 0; // (v4.5.1) qué ventana está abierta (para no cerrar otra por error)
/** (v6.0.0) Aurora: el dibujo de cada pantalla de acceso, en su mancha de color (mint, blue, gold, peach). */
const BLOBS = {
  onda: 'M100 8c18 0 24 16 38 22s32-2 42 12-2 30 2 46 22 26 14 42-28 14-38 26-12 34-30 36-26-14-42-16-32 12-46 2-6-30-14-44-26-22-20-40 22-22 26-38-6-32 8-42 30 0 44-6 24-6 30-6z',
  flor: 'M100 6c14 0 20 14 32 16 14 3 28-8 38 2s0 24 6 36 22 16 22 30-16 20-20 32 6 26-4 36-24 4-36 10-16 22-38 22-24-16-38-22-28 2-36-8 2-24-4-36-22-20-22-34 18-18 22-30-6-24 4-34 26 0 38-6 22-14 36-14z',
  piedra: 'M104 10c30 2 58 18 72 44s14 60-2 86-46 46-78 50-64-10-80-36S2 92 12 64 44 14 70 10c12-2 22-1 34 0z',
};
const BLOB_OF = { mint: 'onda', lavender: 'flor' };
export const gateArt = (tint, ...kids) => h('span', { class: `gate-blob gate-blob--${tint}` },
  svg('svg', { class: 'gate-blob__shape', viewBox: '0 0 200 200', focusable: 'false' }, svg('path', { d: BLOBS[BLOB_OF[tint] || 'piedra'], fill: 'currentColor' })), ...kids);
/** La flor menta grande con tu compañero y su saludo en una etiqueta («¡Te extrañé!», «Te ayudo»…). */
export const gateHello = (note, pet = 'zorro-artico') => h('span', { class: 'gate-blob gate-blob--mint gate-blob--big' },
  svg('svg', { class: 'gate-blob__shape', viewBox: '0 0 200 200', focusable: 'false' }, svg('path', { d: BLOBS.flor, fill: 'currentColor' })),
  petArt(pet, 'feliz', { eating: true, size: 186 }), h('span', { class: 'gate-blob__note', text: note }));
/** Aviso de arriba en una pantalla de acceso (AV-crear-cuenta-oauth-fallo): no tapa ni borra lo que ya escribiste. */
export function gateNotice(text) {
  const box = dlg.querySelector('.gate-box');
  if (!box) return;
  const old = box.querySelector('.gate-notice');
  if (old) old.remove();
  if (text) box.querySelector('.gate-top').after(h('p', { class: 'gate-notice', role: 'alert' }, h('span', { class: 'gate-notice__icon', 'aria-hidden': 'true', text: '!' }), h('span', { text })));
}

/** (v6.0.0) Aurora: flecha «›» dentro de un círculo, para el botón principal de las pantallas de acceso. */
function goArrow() {
  return h('span', { class: 'btn__go', 'aria-hidden': 'true' },
    svg('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', focusable: 'false' },
      svg('path', { d: 'M9.5 5.5 16 12l-6.5 6.5', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })));
}

/**
 * (v6.0.0) Pantallas de acceso (dlg--gate), como AV-iniciar-sesion y compañía:
 *   kicker = la línea pequeña de arriba ("Qué bueno verte"); sub = la línea debajo del título;
 *   art = el dibujo en su mancha de color (a la derecha, o arriba en el centro con gate--center);
 *   topAction = un botón pequeño arriba a la derecha ({ label, value }, por ejemplo «Ahora no»);
 *   footer = lo que va debajo del botón principal («o continúa con», «¿No tienes cuenta? Créala»).
 * Arriba va siempre la píldora de FrostPom (y la flecha de volver, si hay back).
 */
/** (v6.0.0) El cielo de las celebraciones: aurora, estrellas, luna y montañas (solo decoración). */
function nightSky() {
  return h('div', { class: 'night-sky', 'aria-hidden': 'true' },
    h('span', { class: 'night-sky__aurora' }),
    h('span', { class: 'night-sky__stars' }),
    h('span', { class: 'night-sky__stars night-sky__stars--b' }),
    h('span', { class: 'night-sky__moon' }),
    h('span', { class: 'night-sky__hills' }),
    h('span', { class: 'night-sky__snow' }),
    h('span', { class: 'night-sky__flakes' })); // (Fase 8b) nieve ligera
}

/**
 * (revisión del 21 de diciembre) En las pantallas de acceso, el botón principal (Entrar, Continuar, Crear cuenta)
 * va DENTRO de la tarjeta del formulario, al final, como en los tableros. Se usa la última tarjeta visible
 * (no la de las cajitas del código). onboarding() la vuelve a llamar al pasar del paso 1 al 2.
 */
export function placeGateActions() {
  const acts = dlg.querySelector('.gate-box .dlg__actions');
  if (!acts) return;
  const cards = [...dlg.querySelectorAll('.gate-box .dlg__body .pin-form:not(.code-card)')].filter((c) => !c.closest('[hidden]'));
  const card = cards[cards.length - 1];
  if (card && acts.parentElement !== card) card.append(acts);
}

export function openDialog({ title, body = [], actions = [], className = '', dismissable = true, onOpen, back = null, kicker = '', sub = '', art = null, topAction = null, footer = null }) {
  const run = () => new Promise((resolve) => {
    const me = ++openSeq;
    let busy = false;
    dlg.className = `dlg ${className}`;
    // Entrar / crear cuenta: detrás se ve el paisaje del ártico con la fogata (no la app)
    if (/\bdlg--gate\b/.test(className)) document.documentElement.classList.add('gate-open');
    // (v4.2.1) Con una ventana abierta, el paisaje de atrás (borroso) se queda quieto: el celular descansa
    document.documentElement.classList.add('dlg-open');
    const gate = /\bdlg--gate\b/.test(className);
    const backBtn = back ? h('button', { type: 'button', class: 'dlg__back', id: 'dlgBack', 'aria-label': 'Volver', title: 'Volver', onclick: () => dlg.close(back) }, backArrow()) : null;
    const titleEl = title ? h('h2', { class: 'dlg__title', id: 'dlgTitle', text: title }) : null;
    // Las tarjetas de un formulario que se vuelve a abrir (crear cuenta) traen dentro los botones de la ventana
    // anterior (placeGateActions los metió ahí): se quitan para que solo queden los de esta ventana.
    if (gate) [].concat(body).forEach((n) => { if (n && n.querySelectorAll) n.querySelectorAll('.dlg__actions').forEach((a) => a.remove()); });
    dlg.replaceChildren(
      h('div', { class: `dlg__box${back ? ' dlg__box--back' : ''}${gate ? ' gate-box' : ''}` },
        gate ? h('div', { class: 'gate-top' },
          backBtn,
          h('span', { class: 'gate-brand' }, h('img', { class: 'gate-brand__logo', src: 'assets/icons/icon-carga.webp', width: '30', height: '30', alt: '', 'aria-hidden': 'true' }), 'FrostPom'),
          topAction ? h('button', { type: 'button', class: 'gate-top__action', onclick: () => dlg.close(topAction.value) }, topAction.label) : null) : backBtn,
        gate ? h('div', { class: `gate-head${art ? ' has-art' : ''}` },
          h('div', { class: 'gate-head__text' },
            kicker ? h('p', { class: 'gate-head__kicker', text: kicker }) : null,
            titleEl,
            sub ? h('p', { class: 'gate-head__sub', text: sub }) : null),
          art ? h('div', { class: 'gate-art', 'aria-hidden': 'true' }, art) : null) : titleEl,
        h('div', { class: 'dlg__body' }, body),
        actions.length ? h('div', { class: 'dlg__actions' }, actions.map((a) => h('button', {
          type: 'button',
          class: `btn ${a.variant || 'btn--paper'}`,
          'data-primary': a.primary ? 'true' : null,
          onclick: async (ev) => {
            // (v4.5.1) Mientras se comprueba (por ejemplo, "Conectando…"), tocar otra vez no hace nada:
            // antes, tocar "Entrar" varias veces lanzaba varios inicios de sesión a la vez, cada uno
            // terminaba cerrando una ventana (a veces la SIGUIENTE) y la pantalla se desarmaba.
            if (busy) return;
            if (a.validate) {
              busy = true;
              const btn = ev.currentTarget; // (v4.5.3) validate(btn) puede cambiar su texto (por ejemplo, "1 de 2")
              const box = btn.closest('.dlg__actions');
              box.classList.add('is-busy');
              box.setAttribute('aria-busy', 'true');
              let ok = false;
              try { ok = await a.validate(btn); } finally {
                busy = false;
                box.classList.remove('is-busy');
                box.removeAttribute('aria-busy');
              }
              if (!ok) return;
            }
            if (openSeq !== me || !dlg.open) return; // esta ventana ya se cerró (por ejemplo, con la flecha)
            dlg.close(a.value);
          },
        }, a.icon ? icon(a.icon, 20) : null, a.label, gate && a.primary ? goArrow() : null))) : null,
        footer ? h('div', { class: 'dlg__footer' }, footer) : null));
    // (v6.0.0) Aurora: las celebraciones (dlg--rankup) ocupan toda la pantalla sobre una noche ártica
    // con aurora, estrellas, luna y montañas (css/components.css, «Fase 8»). Es solo decoración.
    if (/\bdlg--(rankup|welcome)\b/.test(className)) dlg.prepend(nightSky());
    const onCancel = (e) => { if (!dismissable) e.preventDefault(); };
    dlg.addEventListener('cancel', onCancel);
    dlg.addEventListener('close', () => {
      dlg.removeEventListener('cancel', onCancel);
      // Si enseguida se abre otro diálogo (por ejemplo, la foto después del registro), el paisaje sigue
      setTimeout(() => {
        if (dlg.open) return;
        document.documentElement.classList.remove('gate-open', 'dlg-open');
        // El navegador devuelve el foco a lo que abrió la ventana; si eso ya no está, el teclado sigue desde la página
        const main = $('#main');
        if (main && document.activeElement === document.body) main.focus({ preventScroll: true });
      }, 150);
      resolve(dlg.returnValue || 'cancel');
    }, { once: true });
    if (gate) placeGateActions(); // (revisión del 21 de diciembre) Entrar, Continuar y Crear cuenta dentro de la tarjeta
    enhancePasswords(dlg); // (v4.3) el ojo para ver la contraseña, en todos los campos
    dlg.returnValue = '';
    dlg.showModal();
    // Los fuegos artificiales de Premium: al ver la oferta y también cuando ya lo tienes
    if (/\b(dlg--premium|dlg--gift|has-fireworks)\b/.test(className)) fireworks(dlg);
    if (onOpen) onOpen(dlg);
  });
  const p = dialogChain.then(run, run);
  dialogChain = p.catch(() => {});
  return p;
}

// Enter dentro de un campo hace lo mismo que el botón principal. Los formularios (<form>) ya lo hacen solos, y lo que
// borra o reporta (botón coral) siempre se confirma con el botón.
if (dlg && dlg.addEventListener) {
  dlg.addEventListener('keydown', (e) => {
    const field = e.target;
    if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing || e.repeat) return;
    if (!field.matches('input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"], [type="button"])') || field.form) return;
    const btn = dlg.querySelector('.dlg__actions [data-primary]:not(.btn--coral)');
    if (!btn || btn.disabled || !btn.offsetParent) return;
    e.preventDefault();
    btn.click();
  });
}

/**
 * (v4.5.2) Los avisos de las ventanas (.form-error) que dicen que algo AVANZA ("Conectando…",
 * "Creando tu cuenta…", "Enviando…", "Comprobando…", "Guardando…") se ven en verde y con una
 * ruedita; los errores siguen en rojo. Se reconocen porque terminan en "…" (también en inglés).
 */
export const isProgressText = (text) => /(…|\.\.\.)\s*$/.test(String(text || ''));
function paintProgress() {
  for (const el of dlg.querySelectorAll('.form-error')) {
    const on = isProgressText(el.textContent);
    if (el.textContent !== el.dataset.seen) { // un aviso nuevo se trae a la vista (en pantallas bajitas quedaba cortado abajo)
      el.dataset.seen = el.textContent;
      if (el.textContent && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    }
    if (el.classList.contains('is-progress') !== on) el.classList.toggle('is-progress', on);
    // Mientras avanza no es una alerta (el lector de pantalla lo lee sin interrumpir)
    if (el.getAttribute('role') === 'alert' || el.dataset.role) {
      if (on && el.getAttribute('role') === 'alert') { el.dataset.role = 'alert'; el.setAttribute('role', 'status'); }
      else if (!on && el.dataset.role) { el.setAttribute('role', el.dataset.role); delete el.dataset.role; }
    }
  }
}
if (dlg && typeof MutationObserver === 'function') {
  new MutationObserver(paintProgress).observe(dlg, { subtree: true, childList: true, characterData: true });
}

export function confirmDialog(title, text, okLabel, variant = 'btn--coral') {
  return openDialog({
    title,
    body: [h('p', { class: 'dlg__text', text })],
    actions: [
      { label: 'Cancelar', value: 'cancel' },
      { label: okLabel, value: 'ok', variant, primary: true },
    ],
  }).then((v) => v === 'ok');
}

/** Enfoca el botón principal del diálogo abierto (para usar en onOpen). */
export const focusPrimary = () => $('[data-primary]', dlg).focus();
