/*
 * FrostPom — "Tu estudio": últimos 7 días o calendario del mes.
 */
import * as U from '../util.js';
import * as G from '../game.js';
import { $, $$, h } from './dom.js';
import { state, store, today } from './context.js';
import { pic } from './pics.js';
import { t, tr, isSpanish } from '../i18n.js';

let tab = store.pref.get('activity_tab') === 'week' ? 'week' : 'cal'; // el calendario va primero; recuerda la última pestaña vista
let calView = null; // { y, m } del mes que se está viendo; null = el mes actual
let calSelected = null; // día elegido en el calendario
let weekSelected = null; // día elegido en «7 días» (al abrir, hoy)

const dayMinutes = (key) => Math.round(((state.daily[key] || {}).studySec || 0) / 60);
const monthIndex = (o) => o.y * 12 + o.m;

export function renderActivity() {
  const isCal = tab === 'cal';
  for (const [id, on] of [['#tabWeek', !isCal], ['#tabCal', isCal]]) {
    $(id).setAttribute('aria-selected', String(on));
    $(id).tabIndex = on ? 0 : -1;
  }
  $('#weekPane').hidden = isCal;
  $('#calPane').hidden = !isCal;
  if (isCal) renderCalendar(); else renderWeek();
}

function setTab(next, focus = false) {
  tab = next;
  store.pref.set('activity_tab', next);
  renderActivity();
  if (focus) $(next === 'cal' ? '#tabCal' : '#tabWeek').focus();
}

/** Los últimos 7 días: una barra por día con la meta del polo, y abajo el detalle del día que toques. */
function renderWeek(focusKey) {
  const days = Array.from({ length: 7 }, (_, i) => U.dateKey(U.addDays(new Date(), i - 6)));
  const mins = days.map(dayMinutes);
  const goal = G.POLE_GOAL_MIN;
  const max = Math.max(60, ...mins);
  const total = mins.reduce((a, b) => a + b, 0);
  const todayKey = today();
  if (!days.includes(weekSelected)) weekSelected = todayKey;
  $('#weekMeta').replaceChildren(
    h('b', { text: t('{time} en total', { time: U.formatMinutes(total) }) }),
    h('span', { text: t('Promedio: {time} al día', { time: U.formatMinutes(Math.round(total / 7)) }) }),
    h('span', { class: 'bars-goal', text: t('Meta: {time}', { time: U.formatMinutes(goal) }) }));
  const bars = days.map((k, i) => {
    const d = U.parseDateKey(k);
    const kind = streakDay(k, todayKey);
    const sel = k === weekSelected;
    return h('button', {
      type: 'button', 'data-key': k, 'aria-pressed': String(sel),
      class: `bar${k === todayKey ? ' is-today' : ''}${mins[i] === 0 ? ' is-zero' : ''}${sel ? ' is-sel' : ''}`,
      'aria-label': `${U.WEEKDAY_LONG[d.getDay()]} ${d.getDate()}: ${U.formatMinutes(mins[i])}`,
      onclick: () => { weekSelected = k; renderWeek(k); },
    },
    h('span', { class: 'bar__track' },
      h('span', { class: 'bar__fill', vars: { '--h': `${(mins[i] / max) * 100}%` } }, h('span', { class: 'bar__value', text: mins[i] ? U.formatMinutes(mins[i]) : '' }))),
    h('span', { class: 'bar__art', 'aria-hidden': 'true' }, dayArt(kind, 24)),
    h('span', { class: 'bar__day', text: k === todayKey ? tr('Hoy') : U.WEEKDAY_SHORT[d.getDay()] }));
  });
  $('#weekBars').replaceChildren(
    h('span', { class: 'bars__goal', 'aria-hidden': 'true', vars: { '--g': String(goal / max) } }),
    ...bars);
  renderDetail(weekSelected, null, '#weekDetail');
  if (focusKey) { const b = $(`#weekBars [data-key="${focusKey}"]`); if (b) b.focus(); }
}

/** Primer mes que se puede ver: el de tu primer día con datos o el de tu perfil (máx. 26 meses atrás). */
function firstCalendarMonth(now) {
  const keys = Object.keys(state.daily).sort();
  let first = U.dateKey(new Date(state.createdAt));
  if (keys.length && keys[0] < first) first = keys[0];
  const d = U.isDateKey(first) ? U.parseDateKey(first) : now;
  const min = { y: now.getFullYear(), m: now.getMonth() - 26 };
  const f = { y: d.getFullYear(), m: d.getMonth() };
  return monthIndex(f) < monthIndex(min) ? min : f;
}

function renderCalendar(focusKey) {
  const now = new Date();
  const cur = { y: now.getFullYear(), m: now.getMonth() };
  const first = firstCalendarMonth(now);
  let view = calView || cur;
  if (monthIndex(view) > monthIndex(cur)) view = cur;
  if (monthIndex(view) < monthIndex(first)) view = first;
  calView = monthIndex(view) === monthIndex(cur) ? null : view;

  const todayKey = today();
  const cells = U.monthCells(view.y, view.m);
  const monthName = U.MONTHS_LONG[view.m];
  if (calSelected && !cells.includes(calSelected)) calSelected = null;
  if (!calSelected && cells.includes(todayKey)) calSelected = todayKey;

  const sum = G.monthSummary(state.daily, view.y, view.m);
  $('#calTitle').textContent = `${monthName[0].toUpperCase()}${monthName.slice(1)} ${view.y}`;
  $('#calMeta').textContent = sum.activeDays
    ? t('{time} en {days}', { time: U.formatMinutes(sum.totalMin), days: U.plural(sum.activeDays, 'día', 'días') })
    : tr('Sin estudio este mes');
  $('#calPrev').disabled = monthIndex(view) <= monthIndex(first);
  $('#calNext').disabled = monthIndex(view) >= monthIndex(cur);

  // Solo un día recibe Tab (el elegido o el primero con datos); las flechas mueven entre días.
  const tabKey = calSelected || cells.find((k) => k && k <= todayKey);
  $('#calGrid').replaceChildren(...cells.map((k, i) => {
    if (!k) return h('span', { class: 'cal__pad', 'aria-hidden': 'true' });
    const day = Number(k.slice(8));
    const kind = streakDay(k, todayKey);
    if (k > todayKey) return h('span', { class: 'cal__day is-future', 'aria-hidden': 'true' }, h('span', { class: 'cal__num', text: String(day) }));
    const min = dayMinutes(k);
    const isToday = k === todayKey;
    const sel = k === calSelected;
    const col = i % 7;
    // Los días de una misma racha van unidos por una línea; al cambiar de semana, la línea sigue en la otra fila
    const joinL = inStreak(k) && inStreak(shift(k, -1));
    const joinR = inStreak(k) && inStreak(shift(k, 1));
    return h('button', {
      type: 'button', 'data-key': k, tabindex: k === tabKey ? '0' : '-1', 'aria-pressed': String(sel),
      // (v4.7.3) is-goal: el día que cumpliste la meta del polo, el hielo reemplaza al círculo naranja
      class: `cal__day lv-${G.studyLevel(min)}${isToday ? ' is-today' : ''}${sel ? ' is-sel' : ''}${joinL ? ` join-l${col === 0 ? ' is-row-start' : ''}` : ''}${joinR ? ` join-r${col === 6 ? ' is-row-end' : ''}` : ''}${kind ? ` cal__day--${kind}` : ''}${ICE.has(kind) ? ' cal__day--ice' : ''}`,
      'aria-label': `${U.formatDayLong(k)}${isToday ? tr(' (hoy)') : ''}: ${min ? U.formatMinutes(min) : tr('sin estudio')}${kind === 'saved' ? tr(' (racha revivida)') : kind === 'lost' ? tr(' (aquí se perdió la racha)') : ''}`,
      onclick: () => { calSelected = k; renderCalendar(k); playStreak(k); },
    },
    HAS_ART.has(kind) ? h('span', { class: 'cal__art', 'aria-hidden': 'true' }, dayArt(kind, 40)) : null,
    h('span', { class: 'cal__num', text: String(day) }));
  }));
  $('.cal__week').replaceChildren(...weekdayLetters().map((l) => h('span', { text: l })));
  renderDetail(calSelected, sum);
  watchStreak();
  if (focusKey) {
    const b = $(`#calGrid [data-key="${focusKey}"]`);
    if (b) b.focus();
  }
}

const shift = (k, n) => U.dateKey(U.addDays(U.parseDateKey(k), n));
/** Un día sin estudio que igual cuenta, porque reviviste la racha. */
const isSaved = (k) => !G.isActiveDay(state.daily, k) && !!state.daily[k] && state.daily[k].frozen > 0;
const inStreak = (k) => G.isActiveDay(state.daily, k) || isSaved(k);

// Llevan dibujo el último día que estudiaste de cada racha (fuego) y los días congelados o perdidos (hielo).
// El fuego congelado es solo de la ventana «Perdiste tu racha» (js/ui/streak.js)
const ICE = new Set(['saved', 'lost']);
const HAS_ART = new Set(['fire', ...ICE]);

/** El fuego del calendario, vivo: los dos dibujos de la fogata, cada uno con su vaivén. */
function liveFire(size) {
  const part = (cls, file) => h('img', { class: cls, src: `assets/scenes/${file}.webp`, alt: '', decoding: 'async', draggable: 'false' });
  return h('span', { class: 'live-fire', vars: { '--fire': `${size}px` } },
    part('live-fire__flame', 'fogata-llama'), part('live-fire__core', 'fogata-centro'));
}
const dayArt = (kind, size) => (kind === 'fire' ? liveFire(size) : ICE.has(kind) ? pic('congelada', size) : null);

/**
 * Qué pasó con la racha ese día: 'fire' (el último que estudiaste de una racha), 'run' (los de antes, unidos por
 * la línea), 'saved' (no estudiaste, pero reviviste la racha), 'lost' (la traías y ese día se perdió) o ''
 * (no pasó nada, o es hoy y aún no cuenta).
 */
function streakDay(k, todayKey) {
  if (isSaved(k)) return 'saved';
  if (inStreak(k)) {
    let next = shift(k, 1);
    while (isSaved(next)) next = shift(next, 1);
    return inStreak(next) ? 'run' : 'fire';
  }
  return k < todayKey && inStreak(shift(k, -1)) ? 'lost' : '';
}

// ---------- El fuego pasa de un día al otro, o tiembla, se apaga y queda el hielo ----------
const calmMotion = () => document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const calCell = (k) => $(`#calGrid [data-key="${k}"]`);

/** Un fuego de paso: se apaga (o tiembla y se apaga) y se quita solo. */
function dyingFire(cell, cls) {
  const ghost = h('span', { class: `cal__art cal__ghost ${cls}`, 'aria-hidden': 'true' }, liveFire(40));
  // El vaivén de la llama no termina nunca: solo cuenta el final de la animación de paso
  ghost.addEventListener('animationend', () => ghost.remove());
  cell.append(ghost);
}

/** La animación de ese día: el fuego llega desde el día anterior, o tiembla, se apaga y se congela. */
function playStreak(k) {
  const cell = calCell(k);
  const kind = streakDay(k, today());
  if (!cell || !HAS_ART.has(kind) || calmMotion()) return;
  const art = cell.querySelector('.cal__art');
  if (kind !== 'fire') {
    dyingFire(cell, 'is-shaking');
    art.classList.add('is-freezing');
    return;
  }
  const prev = inStreak(shift(k, -1)) ? calCell(shift(k, -1)) : null;
  if (prev) dyingFire(prev, 'is-dying');
  art.classList.add('is-lighting');
  if (prev) art.classList.add('is-after');
}

let streakWatcher = null;
/** Lo último que pasó con la racha se anima una sola vez, cuando el calendario queda a la vista. */
function watchStreak() {
  if (streakWatcher) { streakWatcher.disconnect(); streakWatcher = null; }
  const day = $$('#calGrid .cal__day--fire, #calGrid .cal__day--ice').map((b) => b.dataset.key).pop();
  if (!day || day <= (store.pref.get('cal_streak_seen') || '')) return;
  streakWatcher = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    streakWatcher.disconnect();
    streakWatcher = null;
    store.pref.set('cal_streak_seen', day);
    playStreak(day);
  }, { threshold: 0.9 });
  streakWatcher.observe(calCell(day));
}

/** Letras de lunes a domingo («X» para el miércoles, como en el tablero y en la gráfica de la semana). */
function weekdayLetters() {
  const monday = new Date(2024, 0, 1);
  return Array.from({ length: 7 }, (_, i) => {
    const d = U.addDays(monday, i);
    if (isSpanish) return 'LMXJVSD'[i];
    return (U.WEEKDAY_SHORT[d.getDay()] || '').slice(0, 1).toUpperCase();
  });
}

/** (Aurora, AV-tu-estudio) La tarjeta de abajo: el dibujo, el día, cuánto estudiaste y «Detalle». */
function renderDetail(key, sum, into = '#calDetail') {
  const text = calendarDetail(key, sum);
  const cut = key && dayMinutes(key) ? text.indexOf(': ') : -1;
  const kind = key ? streakDay(key, today()) : 'fire';
  $(into).replaceChildren(
    h('span', { class: 'cal__detail-icon', 'aria-hidden': 'true' }, dayArt(ICE.has(kind) ? kind : 'fire', 30)),
    cut > 0
      ? h('span', { class: 'cal__detail-text' }, h('b', { text: `${key === today() ? `${tr('Hoy')} · ` : ''}${text.slice(0, cut)}` }), h('span', { class: 'sr-only', text: ': ' }), h('small', { text: text.slice(cut + 2) }))
      : h('span', { class: 'cal__detail-text' }, h('b', { text })),
    h('button', { type: 'button', class: 'link-btn cal__detail-more', 'data-opens-sheet': 'Historial', 'aria-haspopup': 'dialog' }, 'Detalle'));
}

function calendarDetail(key, sum) {
  if (!key) {
    if (!sum.best) return tr('Este mes no hay sesiones guardadas.');
    return t('Tu mejor día fue el {day}, con {time}. Cumpliste la meta del polo {days}.', { day: isSpanish ? U.formatDayLong(sum.best.key).toLowerCase() : U.formatDayLong(sum.best.key), time: U.formatMinutes(sum.best.min), days: U.plural(sum.goalDays, 'día', 'días') });
  }
  const d = state.daily[key] || G.emptyDay();
  const min = dayMinutes(key);
  const label = U.formatDayLong(key);
  if (!min) return t('{day}: no estudiaste.', { day: label });
  const blocks = d.sessions + d.partials;
  const parts = [`${label}: ${U.formatMinutes(min)}`];
  if (blocks) parts[0] += t(' en {n}', { n: U.plural(blocks, 'sesión', 'sesiones') });
  if (min >= G.POLE_GOAL_MIN) parts.push(tr('¡meta del polo cumplida!'));
  return parts.join(' · ');
}

function moveCalendar(delta) {
  const now = new Date();
  const base = calView || { y: now.getFullYear(), m: now.getMonth() };
  const idx = monthIndex(base) + delta;
  calView = { y: Math.floor(idx / 12), m: ((idx % 12) + 12) % 12 };
  calSelected = null;
  renderCalendar();
}

/** Flechas, Inicio y Fin para moverse entre los días (como un calendario de escritorio). */
function calendarKeys(e) {
  const btn = e.target.closest('.cal__day[data-key]');
  if (!btn) return;
  const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  const days = $$('#calGrid .cal__day[data-key]');
  let target = null;
  if (e.key in steps) {
    const key = U.shiftKey(btn.dataset.key, steps[e.key]);
    target = days.find((b) => b.dataset.key === key) || null;
  } else if (e.key === 'Home') target = days[0];
  else if (e.key === 'End') target = days[days.length - 1];
  else return;
  e.preventDefault();
  if (!target) return;
  for (const b of days) b.tabIndex = b === target ? 0 : -1;
  target.focus();
}

export function bindActivity() {
  // Iniciales de los días (el calendario empieza el lunes)
  // (v5.2.0) En otros idiomas, las letras de los días (de lunes a domingo) en ese idioma
  if (!isSpanish) $('.cal__week').replaceChildren(...[1, 2, 3, 4, 5, 6, 0].map((i) => h('span', { text: U.WEEKDAY_NARROW[i] })));
  $('#tabWeek').addEventListener('click', () => setTab('week'));
  $('#tabCal').addEventListener('click', () => setTab('cal'));
  for (const id of ['#tabWeek', '#tabCal']) {
    $(id).addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setTab(tab === 'cal' ? 'week' : 'cal', true); }
    });
  }
  $('#calPrev').addEventListener('click', () => moveCalendar(-1));
  $('#calNext').addEventListener('click', () => moveCalendar(1));
  $('#calGrid').addEventListener('keydown', calendarKeys);
}
