/*
 * FrostPom — vista Progreso: rango y racha, misiones diarias e historial.
 * "Tu estudio" (semana y calendario) vive en activity.js.
 */
import * as U from '../util.js';
import * as G from '../game.js';
import * as E from '../engine.js';
import * as FX from './effects.js';
import { openSheet, isWide } from './sheets.js';
import { $, h, fmtInt } from './dom.js';
import { confirmDialog } from './feedback.js';
import { emblem } from './emblems.js';
import { mascotPop } from './widgets.js';
import { state, mutate, today, session } from './context.js';
import { config } from '../config.js';
import { seasonFor, daysLeft } from '../season.js';
import { renderActivity } from './activity.js';
import { pic } from './pics.js';
import { icon } from './icons.js';
import { lostNow, lostStreakDialog } from './streak.js';
import { t, tr, locale, isSpanish, isEnglish, isolateLtr } from '../i18n.js';
import { penguin } from './companions.js';

// ---------------------------------------------------------------------
// (v6.0.0) Aurora: la semana de lunes a domingo, cifras compactas y la gráfica de minutos por día
// ---------------------------------------------------------------------
const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};

/** Las 7 claves de esta semana, de lunes a domingo. */
export function weekKeys(now = new Date()) {
  const monday = U.addDays(now, -((now.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => U.dateKey(U.addDays(monday, i)));
}
const dayOf = (k) => state.daily[k] || G.emptyDay();
const dayMin = (k) => Math.round((dayOf(k).studySec || 0) / 60);
const daySessions = (k) => (dayOf(k).sessions || 0) + (dayOf(k).partials || 0);

/** "50 min", "6 h 40", "2 h" (para que quepa en el mosaico grande). */
function compactMin(min) {
  min = Math.max(0, Math.round(min));
  if (min < 60) return isolateLtr(`${min} min`);
  const hh = Math.floor(min / 60);
  const mm = min % 60;
  return isolateLtr(mm ? `${hh} h ${String(mm).padStart(2, '0')}` : `${hh} h`);
}

/** "7–13 dic" (o la forma de cada idioma). */
function weekRangeLabel(keys) {
  const a = U.parseDateKey(keys[0]);
  const b = U.parseDateKey(keys[6]);
  if (isSpanish || isEnglish) {
    const m1 = U.MONTHS_SHORT[a.getMonth()]; const m2 = U.MONTHS_SHORT[b.getMonth()];
    if (isEnglish) return m1 === m2 ? `${m1} ${a.getDate()}–${b.getDate()}` : `${m1} ${a.getDate()} – ${m2} ${b.getDate()}`;
    return m1 === m2 ? `${a.getDate()}–${b.getDate()} ${m2}` : `${a.getDate()} ${m1} – ${b.getDate()} ${m2}`;
  }
  try {
    const fmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
    if (typeof fmt.formatRange === 'function') return fmt.formatRange(a, b).replace(/\.$/, '');
  } catch { /* sin Intl */ }
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${U.MONTHS_SHORT[b.getMonth()]}`
    : `${a.getDate()} ${U.MONTHS_SHORT[a.getMonth()]} – ${b.getDate()} ${U.MONTHS_SHORT[b.getMonth()]}`;
}

/** Letras de los días (L M X J V S D en español). */
export function weekdayLetters(keys) {
  if (isSpanish) return ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  try {
    const fmt = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
    return keys.map((k) => fmt.format(U.parseDateKey(k)).toLocaleUpperCase(locale));
  } catch {
    return keys.map((k) => U.WEEKDAY_SHORT[U.parseDateKey(k).getDay()].slice(0, 1));
  }
}

/** ¿Todavía no hay ninguna sesión? (Progreso vacío, AV-progreso-vacio) */
const isEmpty = () => !state.sessions.length && !Object.values(state.daily).some((d) => (d.studySec || 0) > 0);

/** Un mosaico de cifra: ícono + nombre arriba, número grande y una línea abajo. */
const statTile = (cls, icon, label, value, sub, extra = null) => h('div', { class: `stat-tile ${cls}` },
  h('span', { class: 'stat-tile__top' }, h('span', { class: 'stat-tile__icon' }, icon), label),
  h('span', { class: 'stat-tile__body' },
    h('b', { class: 'stat-tile__value', text: value }),
    h('span', { class: 'stat-tile__sub' }, sub, extra)));

function renderShowcase() {
  const r = G.rankForXp(state.progress.xp);
  const streak = G.computeStreak(state.daily, today());
  const best = Math.max(state.progress.bestStreak, streak.current);
  const lost = lostNow();
  const pct = Math.round(r.progress * 100);
  const keys = weekKeys();
  const t0 = today();
  const weekMin = keys.reduce((a, k) => a + dayMin(k), 0);
  const weekSes = keys.reduce((a, k) => a + daySessions(k), 0);
  const empty = isEmpty();
  $('#weekRange').textContent = weekRangeLabel(keys);
  $('#view-progreso .prog').classList.toggle('is-empty', empty);

  const rankHead = h('div', { class: 'hero__row' },
    h('span', { class: 'hero__emblem' }, emblem(r, { size: 44, label: false })),
    h('span', { class: 'hero__info' },
      h('h2', { class: 'hero__name', text: r.name }),
      h('span', { class: 'hero__next', text: empty ? t('{n} XP · tu primera sesión te da puntos', { n: fmtInt(state.progress.xp) }) : t('{n} XP para {rank}', { n: fmtInt(r.xpToNext), rank: r.nextName }) }),
      h('span', { class: 'xpbar xpbar--hero', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct), 'aria-label': t('Progreso hacia {rank}', { rank: r.nextName }) },
        h('span', { class: 'xpbar__fill', vars: { '--p': `${pct}%` } }))),
    h('button', { type: 'button', class: 'hero__more', 'data-opens-sheet': 'Rangos', 'aria-haspopup': 'dialog', 'aria-label': tr('Ver todos los rangos'), title: tr('Ver todos los rangos') },
      (() => { const a = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }); a.append(svgEl('path', { d: 'M8 16 16 8M9.5 8H16v6.5' })); return a; })()));

  // La racha (con la opción de revivirla si se apagó ayer: js/ui/streak.js)
  const streakSub = lost ? tr('Se apagó.') : streak.activeToday ? t('mejor: {n}', { n: best }) : tr('Estudia hoy para mantenerla');
  const streakExtra = lost ? [' ', h('button', { type: 'button', class: 'link-btn streak-card__go', id: 'streakRevive', onclick: () => lostStreakDialog() }, 'Revivir')] : null;
  const streakTile = h('div', { class: `stat-tile stat-tile--streak streak-card${streak.activeToday ? ' is-hot' : ''}` },
    h('span', { class: 'stat-tile__top' }, h('span', { class: 'stat-tile__icon streak-card__icon' }, pic(streak.activeToday ? 'fuego' : 'fuego-congelado', 20)), tr('Racha')),
    h('span', { class: 'stat-tile__body' },
      h('b', { class: 'stat-tile__value streak-card__n', text: U.plural(streak.current, 'día', 'días') }),
      h('span', { class: 'stat-tile__sub', title: lost ? t('Tu racha de {n} días se apagó. Todavía puedes revivirla.', { n: lost.length }) : null }, streakSub, streakExtra)));

  if (empty) {
    $('#showcase').replaceChildren(
      h('div', { class: 'hero hero--compact', vars: { '--rank-a': r.colors.a, '--rank-b': r.colors.b } }, rankHead),
      h('div', { class: 'prog-empty' },
        h('span', { class: 'prog-empty__art' }, penguin('saludo', { size: 112 })),
        h('h2', { class: 'prog-empty__title', text: 'Aún no hay sesiones' }),
        h('p', { class: 'prog-empty__text', text: 'Cuando termines tu primer pomodoro, aquí verás tu racha, tus minutos y tu calendario.' }),
        h('a', { class: 'btn btn--gold prog-empty__go', href: '#/enfocar' }, session.state.status === 'idle' ? 'Empezar a estudiar' : 'Volver al reloj')),
      h('div', { class: 'streak-row streak-card' },
        h('span', { class: 'streak-row__icon streak-card__icon' }, pic('fuego-congelado', 26)),
        h('span', { class: 'streak-row__text' },
          h('b', { text: t('Racha: {n}', { n: U.plural(streak.current, 'día', 'días') }) }),
          h('small', { text: 'Estudia hoy para encenderla' }))));
  } else {
    $('#showcase').replaceChildren(
      h('div', { class: 'hero', vars: { '--rank-a': r.colors.a, '--rank-b': r.colors.b } },
        rankHead,
        h('div', { class: 'stat-tiles' },
          statTile('stat-tile--today', icon('sun', 20), tr('Hoy'), compactMin(dayMin(t0)), U.plural(daySessions(t0), 'sesión', 'sesiones')),
          streakTile,
          statTile('stat-tile--week', icon('calendar', 20), tr('Semana'), compactMin(weekMin), tr('tiempo estudiado')),
          statTile('stat-tile--sessions', icon('layers', 20), tr('Sesiones'), fmtInt(weekSes), weekSes ? t('media {time}', { time: U.formatMinutes(weekMin / weekSes) }) : tr('esta semana')))));
  }

  // Todos los rangos (ventana «Rangos»)
  $('#ladderList').replaceChildren(...G.rankLadder().map((step) => {
    const reached = state.progress.xp >= step.minXp;
    return h('li', { class: `ladder__item${reached ? ' is-reached' : ''}${step.index === r.index ? ' is-current' : ''}` },
      emblem({ ...G.rankForXp(step.minXp), stars: 0 }, { size: 34, label: false }),
      h('span', { class: 'ladder__name', text: step.name }),
      h('span', { class: 'ladder__xp', text: isolateLtr(`${fmtInt(step.minXp)} XP`) }));
  }));
}

/** (v6.0.0) Gráfica de línea: minutos de cada día de esta semana; la línea llega hasta hoy. */
function renderChart() {
  const keys = weekKeys();
  const t0 = today();
  const upto = keys.indexOf(t0); // hoy (los días que vienen no se dibujan)
  const mins = keys.map(dayMin);
  const letters = weekdayLetters(keys);
  const W = 369; const H = 142; const X0 = 18; const STEP = 52; const TOP = 34; const BASE = 116;
  const max = Math.max(60, ...mins);
  const pts = mins.map((m, i) => [X0 + i * STEP, BASE - (m / max) * (BASE - TOP)]);
  const shown = pts.slice(0, upto + 1);
  const svg = svgEl('svg', { class: 'day-chart__svg', viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true', focusable: 'false' });
  const defs = svgEl('defs');
  const grad = svgEl('linearGradient', { id: 'dayChartFill', x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(svgEl('stop', { offset: 0, class: 'day-chart__stop-a' }), svgEl('stop', { offset: 1, class: 'day-chart__stop-b' }));
  defs.append(grad);
  svg.append(defs);
  if (shown.length) {
    const line = shown.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
    const last = shown[shown.length - 1];
    svg.append(
      svgEl('path', { class: 'day-chart__area', d: `M${line} L${last[0]},${BASE} L${X0},${BASE} Z`, fill: 'url(#dayChartFill)' }),
      svgEl('path', { class: 'day-chart__line', d: `M${line}`, fill: 'none' }),
      svgEl('circle', { class: 'day-chart__dot', cx: last[0], cy: last[1].toFixed(1), r: 5 }));
  }
  letters.forEach((l, i) => {
    const tx = svgEl('text', { class: `day-chart__day${i === upto ? ' is-today' : ''}`, x: X0 + i * STEP, y: H - 6, 'text-anchor': 'middle' });
    tx.textContent = l;
    svg.append(tx);
  });
  const plot = $('#dayChartPlot');
  const kids = [svg];
  if (upto >= 0) {
    const bubble = h('span', { class: `day-chart__bubble${upto >= 4 && document.documentElement.dir !== 'rtl' ? ' is-right' : ''}`, text: t('Hoy {n}', { n: mins[upto] }) });
    const rtl = document.documentElement.dir === 'rtl'; // la gráfica se dibuja al revés (de derecha a izquierda)
    bubble.style.left = `${((rtl ? W - pts[upto][0] : pts[upto][0]) / W) * 100}%`;
    if (rtl) bubble.classList.toggle('is-right', upto < 3);
    const y = pts[upto][1];
    bubble.style.top = `${((y - 34 < 30 ? y + 10 : y - 34) / H) * 100}%`; // sin tapar el título
    kids.push(bubble);
  }
  // Para lectores de pantalla: la misma información en texto
  const fmtDay = (k) => { try { return new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(U.parseDateKey(k)); } catch { return k; } };
  kids.push(h('p', { class: 'sr-only', text: keys.slice(0, upto + 1).map((k, i) => `${fmtDay(k)}: ${U.formatMinutes(mins[i])}`).join('; ') }));
  plot.replaceChildren(...kids);
}

/** Anillo de progreso de una misión (verde al completarla). */
function missionRing(cur, target, done) {
  const C = 2 * Math.PI * 11;
  const p = Math.max(0, Math.min(1, cur / target));
  const svg = svgEl('svg', { class: `mission__ring${done ? ' is-done' : ''}`, viewBox: '0 0 28 28', width: 28, height: 28, 'aria-hidden': 'true', focusable: 'false' });
  svg.append(svgEl('circle', { class: 'mission__ring-track', cx: 14, cy: 14, r: 11 }),
    svgEl('circle', { class: 'mission__ring-fill', cx: 14, cy: 14, r: 11, 'stroke-dasharray': `${(C * (done ? 1 : p)).toFixed(1)} ${C.toFixed(1)}`, transform: 'rotate(-90 14 14)' }));
  return svg;
}

function renderMissions() {
  const t0 = today();
  const day = state.daily[t0] || G.emptyDay();
  const missions = G.dailyMissions(t0);
  const claimedCount = missions.filter((m) => state.progress.claimed[m.id]).length;
  $('#missionsMeta').textContent = t('{a} de {b}', { a: claimedCount, b: missions.length });
  // (QA-004) Si hay varias misiones por reclamar, solo la primera lleva el botón dorado: el dorado marca una sola acción.
  let goldLeft = true;
  $('#missionList').replaceChildren(...missions.map((m) => {
    const prog = G.missionProgress(m, day);
    const claimed = !!state.progress.claimed[m.id];
    let action;
    if (claimed) action = h('span', { class: 'mission__done' }, pic('check', 20), 'Reclamada');
    else if (prog.done) {
      action = h('button', { type: 'button', class: `btn ${goldLeft ? 'btn--gold' : 'btn--paper'} btn--sm mission__claim`, onclick: (e) => claimMission(m.id, e.currentTarget) }, 'Reclamar');
      goldLeft = false;
    }
    else action = h('span', { class: 'mission__reward', text: t('+{xp} XP y +{gems} gemas', { xp: m.reward.xp, gems: m.reward.gems }) });
    return h('li', { class: `mission${claimed ? ' is-claimed' : prog.done ? ' is-ready' : ''}` },
      h('span', { class: 'mission__icon', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(prog.target), 'aria-valuenow': String(prog.current), 'aria-label': m.text }, missionRing(prog.current, prog.target, prog.done || claimed)),
      h('p', { class: 'mission__text' }, m.text, h('span', { class: 'mission__count', text: ` · ${prog.current}/${prog.target}` })),
      action);
  }));
}

function claimMission(id, btn) {
  const anchor = btn.getBoundingClientRect();
  const res = mutate((s) => E.claimMission(s, id, today()));
  if (res.ok) {
    // (v6.0.0) Reclamar una misión es de todos los días: la gema vuela a tus gemas de arriba y ya.
    // El confeti queda para lo raro: completar las misiones del día.
    FX.flyTo(btn, $('#hudGems'));
    FX.haptic('success');
    const all = G.dailyMissions(today()).every((m) => state.progress.claimed[m.id]);
    if (all) {
      FX.confetti({ x: anchor.left + anchor.width / 2, y: anchor.top, count: 60, spread: 0.6 });
      mascotPop('amor', $('#missionList'), 2200);
    }
  }
}

const HISTORY_SHORT = 5;
let historyOpen = false;
function renderHistory() {
  const list = $('#historyList');
  const more = $('#historyMore');
  const all = state.sessions.slice(0, 30);
  $('#historyMeta').textContent = all.length > HISTORY_SHORT ? U.plural(all.length, 'sesión reciente', 'sesiones recientes') : '';
  more.hidden = all.length <= HISTORY_SHORT;
  more.textContent = historyOpen ? tr('Ver menos') : t('Ver más ({n})', { n: all.length - HISTORY_SHORT });
  more.setAttribute('aria-expanded', String(historyOpen));
  const items = historyOpen ? all : all.slice(0, HISTORY_SHORT);
  if (!items.length) {
    list.replaceChildren(h('li', { class: 'empty', text: 'Tus sesiones aparecerán aquí. Empieza una en Enfocar.' }));
    return;
  }
  list.replaceChildren(...items.map((s) => h('li', { class: 'hist' },
    h('div', { class: 'hist__main' },
      h('b', { text: t('{time} de estudio', { time: U.formatMinutes(s.actualSec / 60) }) }),
      h('span', { class: 'hist__meta', text: U.formatDateTime(s.startedAt) })),
    // (v6.0.0) Una etiqueta solo cuando dice algo: casi todas son completas, así que se marca la excepción
    s.completed ? null : h('span', { class: 'hist__tag', text: 'Guardada antes' }),
    h('span', { class: 'hist__xp', text: isolateLtr(`+${s.xp} XP`) }),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('Eliminar la sesión del {date}', { date: U.formatDateTime(s.startedAt) }), onclick: () => deleteSession(s) }, icon('trash', 18)))));
}

async function deleteSession(s) {
  const ok = await confirmDialog('¿Eliminar esta sesión?', t('Se descuentan {time} y {xp} XP. Úsalo si el temporizador se quedó corriendo por error.', { time: U.formatMinutes(s.actualSec / 60), xp: s.xp }), 'Eliminar');
  if (ok) mutate((st) => E.removeSession(st, s.id));
}

export function renderProgress() {
  renderShowcase();
  renderChart();
  renderMissions();
  renderActivity();
  renderHistory();
}

export function bindProgress() {
  $('#historyMore').addEventListener('click', (e) => {
    // (Fase 9) En la web no hay desplazamiento: «Ver más» abre el historial completo en una ventana
    const sec = e.currentTarget.closest('[data-sheet]');
    if (isWide() && sec && !sec.classList.contains('is-open')) {
      historyOpen = true; renderHistory(); openSheet(sec, e.currentTarget); return;
    }
    historyOpen = !historyOpen; renderHistory();
  });
  document.addEventListener('frostpom:sheet-close', (e) => {
    if (historyOpen && isWide() && e.detail && e.detail.contains($('#historyList'))) { historyOpen = false; renderHistory(); }
  });
}
