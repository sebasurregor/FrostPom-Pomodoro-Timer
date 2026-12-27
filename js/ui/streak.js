/*
 * FrostPom — (v4.5.2) la racha se ve: el fuego que se enciende, crece y se congela.
 *
 *  - El primer día de una racha: una vista con el fuego ENCENDIÉNDOSE y "+1 día de racha".
 *  - A los 5, 10, 20, 50, 100, 200 y 365 días: la misma vista, con el fuego cada vez más grande.
 *  - Los demás días: un aviso corto ("+1 día de racha").
 *  - Si la racha se apagó AYER: tu compañero triste, el fuego congelado y la opción de revivirla
 *    con gemas (o, cuando haya anuncios, viendo uno: js/ads.js y docs/ANUNCIOS.md).
 *
 * (v6.0.0) Aurora: la llama es la nueva de js/ui/flame.js (AN-llama), que se enciende sobre una
 * noche con aurora y queda en reposo, balanceándose.
 */
import * as G from '../game.js';
import * as E from '../engine.js';
import * as FX from './effects.js';
import { streakAd } from './ads-ui.js';
import { currentPetId } from '../pet.js';
import { h, svg, wait, fmtInt } from './dom.js';
import { toast, openDialog, focusPrimary } from './feedback.js';
import { petArt } from './companions.js';
import { state, store, mutate, today } from './context.js';
import { t, tr } from '../i18n.js';
import { flame } from './flame.js';
import { weekKeys, weekdayLetters } from './progress.js';

const ORANGE = { a: '#FFB347', b: '#E4572E', glow: '#FF8A3D' };

const nextGoal = (days) => G.STREAK_MILESTONES.find((m) => m > days) || 0;

/** (v6.0.0) Aurora: los días de esta semana (L … D), con un check en los que estudiaste. */
function weekDots() {
  const keys = weekKeys();
  const letters = weekdayLetters(keys);
  const now = today();
  return h('ol', { class: 'streak-week', 'aria-label': tr('Esta semana') },
    keys.map((k, i) => {
      const on = G.isActiveDay(state.daily, k);
      return h('li', { class: `streak-week__day${on ? ' is-on' : ''}${k === now ? ' is-today' : ''}`, 'aria-label': `${letters[i]}: ${tr(on ? 'estudiaste' : 'sin estudiar')}` },
        h('span', { class: 'streak-week__letter', 'aria-hidden': 'true', text: letters[i] }),
        h('span', { class: 'streak-week__dot', 'aria-hidden': 'true' }, on ? svg('svg', { viewBox: '0 0 24 24', width: 16, height: 16, focusable: 'false' }, svg('path', { d: 'M5 12.5l4.2 4.2L19 7', fill: 'none', stroke: 'currentColor', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) : null));
    }));
}

/**
 * La racha de hoy se encendió (engine.js: evento 'streak'). (v6.0.0) Aurora (AN-racha, AN-llama y
 * AV-racha-hito): noche con aurora, la llama nueva que se enciende y queda en reposo, el número de
 * días, la semana L … D y «¡Sigamos!». En las metas (5, 10, 20…) la llama es más grande.
 */
export async function showStreakLit(e) {
  if (!e.first && !e.milestone) {
    FX.sfx.claim();
    toast(t('+1 día de racha: llevas {n} días seguidos.', { n: e.days }), 'good streak-toast', { icon: 'fuego', ms: 4200 });
    return wait(200);
  }
  FX.sfx.rankUp();
  FX.buzz([30, 40, 30, 40, 90]);
  // El confeti sale cuando la llama cae y se enciende (≈ 1,7 s de la secuencia)
  setTimeout(() => FX.confetti({ count: e.first ? 70 : 90 + G.streakTier(e.days) * 20, colors: [ORANGE.a, ORANGE.b, '#FFE6AE', '#ffffff'] }), 1700);
  const next = nextGoal(e.days);
  const tier = G.streakTier(e.days);
  const big = !e.first; // una meta: «¡Racha en llamas!» y «N DÍAS SEGUIDOS»
  await openDialog({
    className: `dlg--rankup dlg--fest dlg--streak${big ? ' is-milestone' : ''}`,
    body: [h('div', { class: 'rankup streak-lit', vars: { '--rank-a': ORANGE.a, '--rank-b': ORANGE.b, '--rank-glow': ORANGE.glow } },
      big ? h('div', { class: 'rankup__rays', 'aria-hidden': 'true' }) : null,
      h('div', { class: `streak-lit__stage streak-flame streak-flame--t${tier}`, vars: { '--tier': String(tier) } }, flame({ mode: 'ignite', size: big ? 210 : 190 })),
      h('p', { class: 'rankup__kicker', text: e.first ? tr('¡Encendiste tu racha!') : tr('¡Racha en llamas!') }),
      big
        ? h('h2', { class: 'rankup__name rankup__name--sm', id: 'dlgTitle', text: t('{n} días seguidos', { n: e.days }) })
        : h('h2', { class: 'streak-lit__num', id: 'dlgTitle' },
          h('b', { class: 'streak-lit__n', text: String(e.days) }), ' ',
          h('span', { class: 'streak-lit__label', text: tr(e.days === 1 ? 'día de racha' : 'días de racha') })),
      h('p', { class: 'rankup__tagline', text: e.first
        ? tr('Estudia mañana para que siga ardiendo. Cada meta lo hace más grande.')
        : next ? t('Llevas {n} días seguidos. Próxima meta: {next} días.', { n: e.days, next }) : t('Llevas {n} días seguidos. ¡Eres imparable!', { n: e.days }) }),
      weekDots())],
    actions: [{ label: '¡Sigamos!', value: 'ok', variant: 'btn--gold btn--xl', primary: true }],
    onOpen: focusPrimary,
  });
}

/** Se revivió la racha (engine.js: evento 'streakRevived'). */
export function showStreakRevived(e) {
  FX.sfx.achievement();
  FX.buzz([30, 40, 60]);
  FX.confetti({ count: 60, colors: [ORANGE.a, ORANGE.b, '#FFE6AE', '#45C6EE'] });
  toast(e.gems
    ? t('¡Tu racha volvió! Llevas {n} días. Gastaste {g} gemas: estudia hoy para que siga ardiendo.', { n: e.days, g: fmtInt(e.gems) })
    : t('¡Tu racha volvió! Llevas {n} días: estudia hoy para que siga ardiendo.', { n: e.days }), 'good', { icon: 'fuego', ms: 6000 });
  return wait(200);
}

// ---------------------------------------------------------------------
// La racha se apagó
// ---------------------------------------------------------------------
/** ¿Hay una racha apagada que todavía se puede revivir? (G.lostStreak) */
export const lostNow = () => (state.profile.onboarded ? G.lostStreak(state.daily, today()) : null);

/**
 * La vista de la racha apagada: tu compañero triste y el fuego congelado. Devuelve true si la
 * revivió.
 */
export async function lostStreakDialog(lost = lostNow()) {
  if (!lost) return false;
  const pet = currentPetId(state);
  const err = h('p', { class: 'form-error', role: 'alert' });
  const ad = streakAd(lost); // (v4.5.3) 1 anuncio por cada día que faltó (solo en Android, 13+)
  let revived = false;
  const gemsBtn = { label: t('Revivir por {n} gemas', { n: fmtInt(lost.gems) }), value: 'gems', variant: 'btn--gold', primary: true, validate: () => {
    const res = mutate((s) => E.reviveStreak(s, today()));
    if (res.ok) { revived = true; return true; }
    err.textContent = res.reason === 'gems'
      ? t('Te faltan {n} gemas. Las ganas estudiando y con las misiones.', { n: fmtInt(res.need - state.progress.gems) })
      : tr('Esta racha ya no se puede revivir.');
    return false;
  } };
  const adLabel = (seen) => (ad.need > 1 ? t('Ver anuncios y revivirla ({n} de {total})', { n: seen, total: ad.need }) : tr('Ver un anuncio y revivirla'));
  const adBtn = ad ? { label: adLabel(ad.seen), value: 'ad', variant: 'btn--mint', validate: async (btn) => {
    err.textContent = '';
    const r = await ad.watch(btn);
    if (r === 'more') {
      ad.seen += 1;
      if (btn) btn.textContent = adLabel(ad.seen);
      return false; // falta otro: la ventana sigue abierta
    }
    if (r !== 'done') { err.textContent = r; return false; }
    const res = mutate((s) => E.reviveStreak(s, today(), { via: 'ad' }));
    revived = res.ok;
    return res.ok;
  } } : null;
  await openDialog({
    className: 'dlg--rankup dlg--fest dlg--streaklost',
    body: [h('div', { class: 'rankup streak-lost' },
      h('div', { class: 'rankup__stage streak-lost__art', 'aria-hidden': 'true' },
        h('img', { class: 'streak-lost__fire', src: 'assets/icons/fuego-congelado-lg.webp', width: 170, height: 170, alt: '', decoding: 'async' }),
        h('span', { class: 'streak-lost__pet' }, petArt(pet, 'llorando', { size: 84 }))),
      h('h2', { class: 'rankup__name', id: 'dlgTitle', text: 'Tu racha se apagó' }),
      h('p', { class: 'rankup__gems', text: lost.missed.length > 1
        ? t('Tenías {n} días seguidos, pero faltaron 2 días y el fuego se congeló.', { n: lost.length })
        : t('Tenías {n} días seguidos, pero ayer no estudiaste y el fuego se congeló.', { n: lost.length }) }),
      h('p', { class: 'rankup__gems', text: t('Todavía puedes revivirla: volverías a tener {n} días de racha.', { n: lost.restored }) }),
      h('p', { class: 'rankup__tagline', text: t('Tienes {n} gemas.', { n: fmtInt(state.progress.gems) }) }),
      err)],
    actions: [
      { label: 'Empezar de nuevo', value: 'no' },
      adBtn,
      gemsBtn,
    ].filter(Boolean),
  });
  return revived;
}

/**
 * Al abrir la app: si la racha se apagó ayer y todavía se puede revivir, se muestra la vista una
 * vez (por cada racha apagada). Después sigue en Progreso, en la tarjeta de la racha.
 */
export async function checkStreak({ running = false } = {}) {
  const lost = lostNow();
  if (!lost || running) return;
  const id = `${lost.missed[0]}:${lost.length}`;
  if (store.pref.get('streak_lost_seen') === id) return;
  store.pref.set('streak_lost_seen', id);
  await lostStreakDialog(lost);
}
