/**
 * FrostPom — (v6.0.0) Aurora: «Sesión completada» (AE-Completada y la primera parte de AN-xp).
 *
 * Sale al terminar un pomodoro con la app abierta cuando el descanso NO empieza solo (Ajustes →
 * «Lo siguiente empieza solo» apagado): así es la pausa natural para celebrar y decidir. Con el
 * ajuste encendido no sale nada nuevo (el descanso arranca como siempre y no se interrumpe).
 *
 * Todo lo que muestra es real: los minutos de la sesión, la XP que ganaste (sube como un contador),
 * los minutos de hoy, tu racha y la siguiente misión del día. Los dos botones usan las mismas
 * acciones que ya existen: «Empezar descanso» = el botón principal del reloj; «Seguir estudiando» =
 * «Saltar descanso». Cerrarla (Esc) no cambia nada.
 */
import * as G from '../game.js';
import { h, svg, fmtInt } from './dom.js';
import { openDialog, focusPrimary } from './feedback.js';
import { petArt } from './companions.js';
import { currentPetId } from '../pet.js';
import { pic } from './pics.js';
import { state, today } from './context.js';
import { updatePhase } from './hud.js';
import { t, tr, isolateLtr } from '../i18n.js';

const calm = () => document.documentElement.classList.contains('reduce-motion')
  || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

/** El número sube de 0 a n (≈ 0,9 s). Con menos animaciones aparece directo. */
function countUp(el, n) {
  const end = Math.max(0, Math.round(n));
  if (calm() || end <= 0) { el.textContent = fmtInt(end); return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / 900);
    el.textContent = fmtInt(Math.round(end * (1 - (1 - k) ** 3)));
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
  };
  el.textContent = '0';
  setTimeout(() => requestAnimationFrame(step), 450);
}

/** El aro completo, de lavanda a glaciar a menta (AE-Completada). */
function doneRing() {
  const stops = [['0', '#CDBAFF'], ['.5', '#B5D9FF'], ['1', '#BDE8C4']].map(([offset, c]) => svg('stop', { offset, 'stop-color': c }));
  return svg('svg', { class: 'done__ring-svg', viewBox: '0 0 236 236', width: 236, height: 236 },
    svg('defs', {}, svg('linearGradient', { id: 'doneRing', x1: 0, y1: 0, x2: 1, y2: 1 }, ...stops)),
    svg('circle', { cx: 118, cy: 118, r: 110, fill: 'none', stroke: 'url(#doneRing)', 'stroke-width': 10 }),
    svg('circle', { cx: 118, cy: 118, r: 96, fill: 'rgba(255,255,255,.88)' }));
}

const tile = (tint, icon, value, label) => h('div', { class: `done-tile done-tile--${tint}` },
  pic(icon, 26), value, h('span', { class: 'done-tile__label', text: label }));

/** La siguiente misión del día que todavía no reclamaste (o null). */
function nextMission() {
  const key = today();
  const day = state.daily[key] || G.emptyDay();
  for (const m of G.dailyMissions(key)) {
    if (state.progress.claimed[m.id]) continue;
    const p = G.missionProgress(m, day);
    return { m, p };
  }
  return null;
}

/**
 * rec: el bloque que terminó; res: lo que devolvió E.applyRecord; breakMin: minutos del descanso
 * que sigue. Devuelve 'break', 'skip', 'missions' o 'cancel'.
 */
export async function sessionDone(rec, res, { breakMin }) {
  const min = Math.max(1, Math.round(rec.actualSec / 60));
  const xp = (res && res.reward && res.reward.xp) || 0;
  const r = G.rankForXp(state.progress.xp);
  const day = state.daily[today()] || G.emptyDay();
  const todayMin = Math.round((day.studySec || 0) / 60);
  const streak = G.computeStreak(state.daily, today()).current;
  const xpNum = h('span', { text: fmtInt(xp) });
  const xpEl = h('b', { class: 'done-tile__n' }, '+', xpNum, ' XP');
  const mis = nextMission();
  const pet = currentPetId(state);
  // Detrás se ve tu polo de noche (el paisaje de verdad), sin la app encima
  document.documentElement.classList.add('done-open');
  updatePhase();
  const out = await openDialog({
    className: 'dlg--rankup dlg--done',
    body: [h('div', { class: 'rankup done' },
      h('div', { class: 'done__ring', 'aria-hidden': 'true' }, doneRing(), pet ? petArt(pet, 'feliz', { size: 180 }) : pic('pinguino', 150)),
      h('p', { class: 'rankup__kicker', text: tr('Sesión completada') }),
      h('h2', { class: 'rankup__name done__title', id: 'dlgTitle', text: t('¡{n} min!', { n: min }) }),
      h('div', { class: 'done__tiles' },
        tile('gold', 'destellos', xpEl, r.nextName ? t('{n} para {rank}', { n: fmtInt(r.xpToNext), rank: r.nextName }) : tr('XP ganada')),
        tile('paper', 'reloj', h('b', { class: 'done-tile__n', text: isolateLtr(`${fmtInt(todayMin)} min`) }), tr('hoy')),
        tile('blue', 'fuego', h('b', { class: 'done-tile__n', text: fmtInt(streak) }), tr(streak === 1 ? 'día de racha' : 'días de racha'))),
      mis ? h('div', { class: 'done__mission' },
        pic(mis.p.done ? 'check' : 'diana', 24),
        h('p', { class: 'done__mission-text' }, t('Misión: {text}', { text: tr(mis.m.text) }), h('span', { text: ` · ${mis.p.current}/${mis.p.target}` })),
        h('button', { type: 'button', class: 'done__mission-btn', onclick: (e) => e.currentTarget.closest('dialog').close('missions') }, tr(mis.p.done ? 'Reclamar' : 'Ver detalles'))) : null)],
    actions: [
      { label: 'Seguir estudiando', value: 'skip' },
      { label: t('Empezar descanso · {n} min', { n: breakMin }), value: 'break', variant: 'btn--mint btn--xl', primary: true },
    ],
    onOpen: (dlg) => { focusPrimary(dlg); countUp(xpNum, xp); },
  });
  document.documentElement.classList.remove('done-open');
  updatePhase();
  return out;
}
