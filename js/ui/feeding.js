/*
 * FrostPom — tienda de comida dentro de Enfocar.
 * Un ícono junto al compañero del reloj abre una bandeja. La comida se ARRASTRA hasta la
 * mascota con el mouse o con el dedo (Pointer Events: funciona igual en computador y celular).
 * Con el teclado (Tab + Enter) la comida se le da directamente, para que nadie se quede por
 * fuera. Las reglas (precios, favoritas, barriguita) viven en pet.js; el cobro, en engine.feedPet.
 */
import * as E from '../engine.js';
import * as P from '../pet.js';
import * as FX from './effects.js';
import { $, h, fmtInt } from './dom.js';
import { toast, openDialog } from './feedback.js';
import { say, companion } from './companions.js';
import * as C from '../catalog.js';
import { closeSheet } from './sheets.js';
import { state, mutate } from './context.js';
import { setEating, EATING_MS, buddySays } from './focus.js';
import { pic } from './pics.js';
import { t, tr } from '../i18n.js';
import { renderTrayAds } from './ads-ui.js';

const tray = () => $('#foodTray');
export const trayOpen = () => !tray().hidden;

export function openTray() {
  closeSheet({ restore: false }); // (v4.3) en el celular, la tienda y la duración no se abren a la vez
  tray().hidden = false;
  document.documentElement.classList.add('tray-open'); // (v4.3.1) en el celular, el reloj se achica
  $('#shopBtn').setAttribute('aria-expanded', 'true');
  renderTray();
  const first = $('#trayFoods .tray-food:not([disabled])');
  if (first) first.focus({ preventScroll: true });
  requestAnimationFrame(showPetAboveTray);
}
/** Que se vean la mascota y la bandeja a la vez (en el celular la bandeja flota abajo). */
function showPetAboveTray() {
  const pet = $('#buddy').getBoundingClientRect();
  const css = getComputedStyle(tray());
  const behavior = FX.motionOff() ? 'auto' : 'smooth';
  if (css.position === 'fixed') {
    const hud = $('.hud').getBoundingClientRect().bottom;
    // Arriba final de la bandeja (sin contar su animación de entrada)
    const top = innerHeight - parseFloat(css.bottom) - tray().offsetHeight;
    const want = top - 20; // el borde de abajo de la mascota, un poco arriba de la bandeja
    if (pet.bottom > want || pet.top < hud + 8) window.scrollBy({ top: pet.bottom - want, behavior });
  } else if (pet.top < 0 || pet.bottom > innerHeight) {
    $('#buddy').scrollIntoView({ block: 'center', behavior });
  }
}

export function closeTray() {
  cancelDrag(); // (v4.5.1) ni un pescado a medio arrastrar se queda en la pantalla
  tray().hidden = true;
  document.documentElement.classList.remove('tray-open');
  $('#shopBtn').setAttribute('aria-expanded', 'false');
}
const toggleTray = () => (trayOpen() ? closeTray() : openTray());

/** Cómo se llama la mascota en los textos: su nombre, o "tu pingüino", "tu oso polar"… */
export function petLabel(petId = P.currentPetId(state)) {
  return P.petName(state, petId) || (petId === 'pinguino' ? tr('tu pingüino') : t('tu {pet}', { pet: P.PETS[petId].name.toLowerCase() }));
}

/** Ícono de la tienda: avisa con un "!" cuando la mascota tiene mucha hambre (o se murió). */
export function renderShopBtn() {
  const st = P.petStatus(state, P.currentPetId(state));
  const hungry = st.dead || st.fullness < 25;
  $('#shopHungry').hidden = !hungry;
  $('#shopBtn').classList.toggle('is-hungry', hungry);
  const label = st.dead ? t('Tienda: {pet} se murió de hambre. Revívelo con gemas', { pet: petLabel() }) : tr('Tienda: dale de comer a tu compañero');
  $('#shopBtn').setAttribute('aria-label', label);
  $('#shopBtn').title = label;
  renderPetNotice(st);
  if (trayOpen()) renderTray();
}

/** (Aurora, COM-03 y COM-04) El aviso debajo del reproductor: tiene hambre, o se quedó sin comida. */
function renderPetNotice(st) {
  const box = $('#petNotice');
  const show = st.dead || st.fullness < 25;
  box.hidden = !show;
  if (!show) return;
  const pet = capital(petLabel());
  const key = `${st.dead}|${P.currentPetId(state)}`;
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    $('#petNoticeArt').replaceChildren(st.dead
      ? h('img', { src: 'assets/sprites/tumba.webp', width: '36', height: '36', alt: '', decoding: 'async' })
      : h('img', { src: P.FOODS[0].img, width: '36', height: '36', alt: '', decoding: 'async' }));
  }
  $('#petNoticeTitle').textContent = st.dead ? t('{pet} se quedó sin comida', { pet }) : t('{pet} tiene hambre · {n} %', { pet, n: Math.round(st.fullness) });
  $('#petNoticeSub').textContent = tr(st.dead ? 'Tócalo para revivirlo con gemas' : 'Dale algo de la bandeja');
  $('#petNoticeBtn').textContent = tr(st.dead ? 'Revivir' : 'Bandeja');
}

/** (v4.3) Tus compañeros desbloqueados, para cambiar de compañero desde la tienda. */
function renderPetPicker(current) {
  const { achievements, gifted } = state.progress;
  const mine = C.COMPANIONS.filter((c) => C.companionUnlocked(c.id, achievements, gifted));
  const box = $('#trayPets');
  box.hidden = mine.length < 2; // con un solo compañero no hay nada que elegir
  box.replaceChildren(...mine.map((c) => {
    const dead = P.isDead(state, c.id);
    const name = P.petName(state, c.id);
    const label = `${name || c.name}${dead ? ` (${tr('se murió de hambre')})` : ''}`;
    return h('button', {
      type: 'button', class: `tray-pet${c.id === current ? ' is-current' : ''}${dead ? ' is-dead' : ''}`, 'data-id': c.id,
      'aria-pressed': String(c.id === current), 'aria-label': label, title: label,
      onclick: () => {
        if (c.id === current) return;
        mutate((s) => E.equipCompanion(s, c.id));
        buddySays();
      },
    }, dead
      ? h('img', { src: 'assets/sprites/tumba.webp', width: '44', height: '44', alt: '', decoding: 'async' })
      : companion(c.id, { size: 44 }));
  }));
}

/** Cuánto le falta para morirse, en palabras ("2 días", "5 horas"). */
function timeLeft(hours) {
  const h = Math.max(1, Math.ceil(hours));
  const hrs = (n) => (n === 1 ? tr('1 hora') : t('{n} horas', { n }));
  if (h < 24) return hrs(h);
  const d = Math.floor(h / 24);
  const days = d === 1 ? tr('1 día') : t('{n} días', { n: d });
  return h % 24 ? t('{days} y {hours}', { days, hours: hrs(h % 24) }) : days;
}

let renderLater = false;
export function renderTray() {
  // (v4.5.1) Mientras arrastras una comida no se rehace la bandeja: si se rehacía (por ejemplo, al
  // terminar de comer la anterior), el botón que arrastrabas desaparecía, el navegador soltaba el
  // "agarre" y el pescado se quedaba pegado en la pantalla (también al cambiar de vista).
  if (drag) { renderLater = true; return; }
  renderLater = false;
  const petId = P.currentPetId(state);
  const st = P.petStatus(state, petId);
  const full = st.fullness;
  const pct = Math.round(full);
  const m = P.mood(full, st);
  const isFull = full >= P.FULL_AT;
  const label = petLabel(petId);
  renderPetPicker(petId);
  tray().classList.toggle('is-dead', !!st.dead);
  $('#trayFace').replaceChildren(st.dead
    ? h('img', { src: 'assets/sprites/tumba.webp', width: '120', height: '120', alt: '', decoding: 'async' })
    : companion(petId, { size: 60 }));
  $('#trayName').textContent = P.petName(state, petId) || P.PETS[petId].name;
  $('#trayRename').textContent = tr(P.petName(state, petId) ? 'Cambiar nombre' : 'Ponerle nombre');
  $('#h-tray').textContent = st.dead ? t('Revive a {pet}', { pet: label }) : t('Dale de comer a {pet}', { pet: label });
  $('#trayNameBtn').setAttribute('aria-label', P.petName(state, petId) ? tr('Cambiar el nombre de tu compañero') : tr('Ponle nombre a tu compañero'));
  $('#trayPct').textContent = `${pct} %`;
  $('#trayFill').style.setProperty('--p', `${pct}%`);
  $('#trayMeter').setAttribute('aria-valuenow', String(pct));
  $('#trayMeter').setAttribute('aria-valuetext', `${pct} %: ${m.label}`);
  $('#trayMeter').dataset.mood = m.id;
  $('#trayGems').textContent = fmtInt(state.progress.gems);
  // Se murió: la tumba y el botón para revivirlo (la comida no se muestra)
  $('#trayRevive').hidden = !st.dead;
  $('#trayFoods').hidden = st.dead;
  $('#trayRename').hidden = st.dead;
  $('#trayLater').hidden = !st.dead;
  $('#trayActions').hidden = st.dead && state.progress.gems >= P.REVIVE_COST;
  renderTrayAds(st); // (v4.5.3) "+10 gemas" y "revivir con anuncios" (solo en Android, 13+)
  if (st.dead) {
    const missing = P.REVIVE_COST - state.progress.gems;
    $('#trayHint').replaceChildren(pic(m.icon, 20), ` ${t('{pet} se murió porque pasó 3 días sin comer.', { pet: capital(label) })}`);
    $('#reviveCost').textContent = String(P.REVIVE_COST);
    $('#reviveBtn').disabled = missing > 0;
    $('#reviveNote').textContent = missing > 0
      ? t('Te faltan {n} gemas. Las ganas estudiando y con las misiones.', { n: missing })
      : t('Vuelve con la barriguita a la mitad ({n} %).', { n: P.REVIVE_FULLNESS });
    $('#trayHave').replaceChildren(`${tr('Tienes')} `, pic('gema', 16), ` ${fmtInt(state.progress.gems)}`,
      ...(missing > 0 ? [' · ', h('span', { class: 'tray-revive__missing', text: t('te faltan {n} gemas', { n: missing }) })] : []));
    $('#trayFoods').replaceChildren();
    return;
  }
  // (v5.1.0) El ícono de cómo se siente (antes, un emoji de cara)
  $('#trayHint').replaceChildren(...(isFull
    ? [pic(m.icon, 20), ` ${tr('¡Está lleno!')}`]
    : st.hoursLeft !== undefined
      ? [pic(m.icon, 20), ` ${t('¡Su barriguita está vacía! Si no come en {time}, se muere.', { time: timeLeft(st.hoursLeft) })}`]
      : [tr('Arrástrala hasta tu compañero. ★ = favorita.')]));
  $('#trayFoods').replaceChildren(...P.FOODS.map((f) => {
    const fav = P.isFavorite(petId, f.id);
    const missing = f.cost - state.progress.gems;
    const can = !isFull && missing <= 0;
    const why = isFull ? tr('está lleno') : missing > 0 ? t('te faltan {n} gemas', { n: missing }) : t('{cost} gemas, +{fill} barriguita', { cost: f.cost, fill: P.fillFor(petId, f.id) }) + (fav ? tr(', su favorita') : '');
    return h('li', {},
      h('button', {
        type: 'button', class: `tray-food${fav ? ' is-fav' : ''}`, 'data-food': f.id, disabled: !can,
        'aria-label': t('Darle {food}: {why}', { food: f.name, why }), title: `${f.name}: ${why}`,
      },
      fav ? h('span', { class: 'tray-food__fav', 'aria-hidden': 'true', text: '★' }) : null,
      h('img', { class: 'tray-food__img', src: f.img, alt: '', width: '52', height: '52', draggable: 'false', decoding: 'async' }),
      h('span', { class: 'tray-food__name', 'aria-hidden': 'true', text: f.name }),
      h('span', { class: 'tray-food__price', 'aria-hidden': 'true' }, pic('gema', 14), String(f.cost))));
  }));
}

// ---------------------------------------------------------------------
// Arrastrar y soltar (mouse, dedo o lápiz)
// ---------------------------------------------------------------------
let drag = null;
const DRAG_START_PX = 6;

/** ¿El puntero está sobre la mascota? (con un margen generoso para los dedos) */
function overPet(x, y) {
  const r = $('#buddy').getBoundingClientRect();
  const pad = 34;
  return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
}

function onDown(e) {
  const btn = e.target.closest('.tray-food');
  if (!btn || btn.disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
  e.preventDefault(); // sin selección de texto ni el "arrastrar imagen" del navegador
  if (drag) cancelDrag(); // (v4.5.1) un arrastre anterior que no terminó bien
  sweepGhosts();
  drag = { id: btn.dataset.food, btn, pid: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, ghost: null };
  try { btn.setPointerCapture(e.pointerId); } catch { /* sin captura: igual se escucha en la ventana */ }
}

/** (v4.5.1) Quita las comidas "fantasma" que quedaron quietas en la pantalla (las que vuelan se quitan solas). */
function sweepGhosts() {
  for (const g of document.querySelectorAll('.food-ghost:not(.is-eaten):not(.is-back)')) {
    if (!drag || g !== drag.ghost) g.remove();
  }
}

/** (v4.5.1) Se interrumpió el arrastre (cambiaste de vista, la ventana perdió el foco…): la comida vuelve. */
function cancelDrag() {
  if (!drag) return;
  const d = drag;
  drag = null;
  d.btn.classList.remove('is-dragging');
  const buddy = $('#buddy');
  if (buddy) buddy.classList.remove('is-waiting', 'is-target');
  document.documentElement.classList.remove('is-feeding');
  if (d.ghost) d.ghost.remove();
  if (renderLater) renderTray();
}

function onMove(e) {
  if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.pid)) return;
  if (!drag.moved) {
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < DRAG_START_PX) return;
    drag.moved = true;
    const img = $('img', drag.btn);
    const r = img.getBoundingClientRect();
    drag.home = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    drag.ghost = h('img', { class: 'food-ghost', src: img.src, alt: '', 'aria-hidden': 'true', draggable: 'false' });
    document.body.append(drag.ghost);
    drag.btn.classList.add('is-dragging');
    $('#buddy').classList.add('is-waiting');
    document.documentElement.classList.add('is-feeding');
  }
  drag.ghost.style.setProperty('--x', `${e.clientX}px`);
  drag.ghost.style.setProperty('--y', `${e.clientY}px`);
  const over = overPet(e.clientX, e.clientY);
  if (over !== drag.over) {
    drag.over = over;
    $('#buddy').classList.toggle('is-target', over);
    if (over) say($('#buddy'), '¿Ñam?', { ms: 900 });
  }
}

function onUp(e) {
  if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.pid)) return;
  const d = drag;
  drag = null;
  if (!d.moved) { if (renderLater) renderTray(); return; } // fue un toque: lo maneja onClick
  d.btn.dataset.dragged = '1'; // el "click" que llega después de soltar no cuenta
  setTimeout(() => { delete d.btn.dataset.dragged; }, 0);
  d.btn.classList.remove('is-dragging');
  $('#buddy').classList.remove('is-waiting', 'is-target');
  document.documentElement.classList.remove('is-feeding');
  const dropped = e.type === 'pointerup' && overPet(e.clientX, e.clientY);
  if (dropped) {
    const r = $('#buddy').getBoundingClientRect();
    flyGhost(d.ghost, r.left + r.width / 2, r.top + r.height * 0.45, true);
    feed(d.id);
  } else {
    flyGhost(d.ghost, d.home.x, d.home.y, false);
  }
  if (renderLater) renderTray();
}

/** La comida vuela a la boca de la mascota (y se encoge) o vuelve a su lugar. */
function flyGhost(ghost, x, y, eaten) {
  if (!ghost) return;
  if (FX.motionOff()) { ghost.remove(); return; }
  ghost.classList.add(eaten ? 'is-eaten' : 'is-back');
  ghost.style.setProperty('--x', `${x}px`);
  ghost.style.setProperty('--y', `${y}px`);
  setTimeout(() => ghost.remove(), 320);
}

/** Toque sin arrastrar: le enseña a arrastrar. Teclado (Enter/Espacio): le da la comida. */
function onClick(e) {
  const btn = e.target.closest('.tray-food');
  if (!btn || btn.disabled || btn.dataset.dragged) return;
  if (e.detail === 0) { feed(btn.dataset.food); return; } // activado con el teclado
  say($('#buddy'), '¡Arrástrala hasta mí!', { ms: 1800 });
  $('#buddy').classList.remove('is-hint');
  void $('#buddy').offsetWidth;
  $('#buddy').classList.add('is-hint');
}

const capital = (txt) => (txt ? txt[0].toLocaleUpperCase() + txt.slice(1) : txt);

function feed(foodId) {
  const res = mutate((s) => E.feedPet(s, foodId));
  if (res.ok) setEating(EATING_MS); // corazones en bucle (dos vueltas completas)
  else {
    const why = { full: 'Tu compañero ya está lleno. Vuelve más tarde.', dead: 'Tu compañero se murió de hambre. Primero revívelo.' };
    toast(why[res.reason] || 'No te alcanzan las gemas. Las ganas estudiando y con las misiones.', 'warn');
  }
}

/** (v4.2) Revivir a la mascota con gemas. */
function revive() {
  const res = mutate((s) => E.revivePet(s));
  if (!res.ok) {
    if (res.reason === 'gems') toast('No te alcanzan las gemas. Las ganas estudiando y con las misiones.', 'warn');
    return;
  }
  setEating(EATING_MS); // vuelve feliz, con corazones
  const first = $('#trayFoods .tray-food:not([disabled])');
  if (first) first.focus({ preventScroll: true });
}

/** (v4.2) Ponerle nombre a la mascota: aparece en una etiqueta encima de su cabeza. */
export async function nameFlow() {
  const petId = P.currentPetId(state);
  const id = 'petNameInput';
  const input = h('input', {
    type: 'text', id, name: 'petName', class: 'acc-input acc-input--pet', maxlength: String(P.NAME_MAX + 4),
    autocomplete: 'off', spellcheck: 'false', value: P.petName(state, petId), placeholder: tr('Por ejemplo: Copito'),
  });
  const err = h('p', { class: 'form-error', role: 'alert' });
  input.addEventListener('input', () => { err.textContent = ''; });
  let value = '';
  const res = await openDialog({
    className: 'dlg--name',
    title: 'Ponle nombre a tu compañero',
    body: [
      h('div', { class: 'name-face' },
        h('span', { class: 'name-face__art', 'aria-hidden': 'true' }, companion(petId, { size: 52 })),
        h('span', { class: 'name-face__text', text: t('{pet} · tu compañero activo', { pet: tr(C.COMPANION_BY_ID[petId].name) }) })),
      h('div', { class: 'field' }, h('label', { for: id, text: 'Nombre' }), input,
        h('p', { class: 'acc-hint', text: 'Elige un nombre amable; se ve en el reloj y en la bandeja. Máximo 16 caracteres.' }), err),
      P.petName(state, petId) ? h('button', { type: 'button', class: 'link-btn name-clear', onclick: () => $('#dlg').close('clear') }, 'Quitar nombre') : null,
    ],
    actions: [
      { label: 'Cancelar', value: 'cancel' },
      { label: 'Guardar', value: 'ok', variant: 'btn--gold', primary: true, validate: () => {
        const c = P.checkPetName(input.value);
        if (!c.ok) { err.textContent = c.reason; input.focus(); return false; }
        value = c.value;
        return true;
      } },
    ],
    onOpen: () => { input.focus(); input.select(); },
  });
  if (res !== 'ok' && res !== 'clear') return;
  const r = mutate((s) => E.namePet(s, res === 'clear' ? '' : value));
  if (r.ok && r.name) {
    toast(t('¡Ahora se llama {name}!', { name: r.name }), 'good', { icon: 'placa' });
    buddySays();
  }
}

export function bindFeeding() {
  $('#shopBtn').addEventListener('click', toggleTray);
  $('#trayClose').addEventListener('click', () => { closeTray(); $('#shopBtn').focus(); });
  $('#trayNameBtn').addEventListener('click', nameFlow);
  $('#trayRename').addEventListener('click', nameFlow);
  $('#trayLater').addEventListener('click', () => { closeTray(); $('#shopBtn').focus(); });
  $('#petNoticeBtn').addEventListener('click', openTray);
  document.addEventListener('frostpom:sheet-open', () => { if (trayOpen()) closeTray(); });
  // (v4.3) Al ir a otra pantalla la tienda se cierra (si no, al volver tapaba los botones de abajo)
  window.addEventListener('hashchange', () => { cancelDrag(); sweepGhosts(); if (trayOpen()) closeTray(); });
  $('#reviveBtn').addEventListener('click', revive);
  // Tocar la tumba abre la tienda (ahí se revive); sin nombre, tocarlo abre "Ponle nombre" (v4.3.1);
  // con nombre, habla
  $('#buddy').addEventListener('click', () => {
    const petId = P.currentPetId(state);
    if (P.isDead(state, petId)) openTray();
    else if (!P.petName(state, petId)) nameFlow();
    else buddySays();
  });
  const list = $('#trayFoods');
  list.addEventListener('pointerdown', onDown);
  // (v4.5.1) El arrastre se sigue en TODA la ventana (no solo en la bandeja): si el navegador suelta
  // el "agarre" (por ejemplo, al soltar muy rápido sobre la mascota), igual se sabe que terminó
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('blur', cancelDrag);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') cancelDrag(); });
  list.addEventListener('click', onClick);
  list.addEventListener('dragstart', (e) => e.preventDefault());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && trayOpen() && !document.querySelector('dialog[open]')) { closeTray(); $('#shopBtn').focus(); }
  });
}
