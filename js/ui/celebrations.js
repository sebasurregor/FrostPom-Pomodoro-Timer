/*
 * FrostPom — eventos de recompensa → animaciones.
 * engine.js devuelve eventos (xp, rankup, achievement…); aquí se muestran uno tras otro.
 */
import * as U from '../util.js';
import * as G from '../game.js';
import * as E from '../engine.js';
import * as FX from './effects.js';
import { $, h, wait, fmtInt } from './dom.js';
import { toast, openDialog, focusPrimary } from './feedback.js';
import { emblem } from './emblems.js';
import { companion, penguin, say, artOffset } from './companions.js';
import { pickVoice } from '../voices.js';
import { PETS } from '../pet.js';
import { mutate } from './context.js';
import { giftCompanionDialog } from './premium.js';
import { pic } from './pics.js';
import { t, tr, isolateLtr } from '../i18n.js';
import { openSheet } from './sheets.js';
import { chestCeremony } from './chest.js';
import { showStreakLit, showStreakRevived } from './streak.js';

const queue = [];
let playing = false;

export function play(events) {
  queue.push(...groupAchievements(events));
  if (!playing) pump();
}
async function pump() {
  playing = true;
  while (queue.length) await showEvent(queue.shift());
  playing = false;
}

/** Varios logros a la vez salen en un solo aviso («3 logros desbloqueados»), no uno detrás de otro. */
function groupAchievements(events) {
  const won = events.filter((e) => e.type === 'achievement');
  if (won.length < 2) return events;
  const first = events.indexOf(won[0]);
  return events.flatMap((e, i) => (e.type !== 'achievement' ? [e] : i === first ? [{ type: 'achievements', list: won }] : []));
}

/** Abre Perfil → Logros (la ventana se abre cuando la pantalla ya cambió). */
function openAchievements() {
  const open = () => openSheet($('[data-sheet="Logros"]'));
  if (location.hash === '#/perfil') { open(); return; }
  window.addEventListener('hashchange', () => setTimeout(open, 0), { once: true });
  location.hash = '#/perfil';
}

const SHOW = {
  xp(e) {
    const anchor = location.hash.includes('progreso') ? $('#showcase') : $('#ring');
    FX.floatText(isolateLtr(`+${e.amount} XP`), anchor && anchor.offsetParent ? anchor : $('#hudXpBar'), 'xp');
    const bar = $('#hudXpBar');
    bar.classList.remove('is-gaining');
    void bar.offsetWidth;
    bar.classList.add('is-gaining');
    return wait(250);
  },
  gems(e) {
    FX.floatText(t('+{n} gemas', { n: e.amount }), $('#hudGems'), 'gem');
    return wait(200);
  },
  rankup: showRankUp,
  achievement(e) {
    const a = G.ACHIEVEMENT_BY_ID[e.id];
    // (v6.0.0) MOV-02: un logro raro, épico o legendario se celebra con el cofre que sube de rareza
    if (a.rarity !== 'comun') return chestCeremony({ id: a.rarity, gems: e.gems }, { logro: a });
    FX.sfx.achievement();
    toast(t('Logro: {name}. {rarity}, +{n} gemas.', { name: a.name, rarity: G.RARITY[a.rarity].label, n: e.gems }), `ach toast--${a.rarity}`, { icon: a.icon, ms: 4600 });
    return wait(700);
  },
  achievements(e) {
    const all = e.list.map((x) => G.ACHIEVEMENT_BY_ID[x.id]);
    FX.sfx.achievement();
    toast(t('{n} logros desbloqueados', { n: all.length }), 'ach', {
      icon: h('span', { class: 'toast__pics' }, all.slice(0, 3).map((a) => pic(a.icon, 28))),
      sub: t('+{n} gemas en total', { n: e.list.reduce((s, x) => s + x.gems, 0) }),
      action: { label: tr('Ver detalles'), onClick: openAchievements },
      ms: 7000,
    });
    // Si en el grupo hay uno raro o mejor, el cofre celebra el más valioso
    const order = Object.keys(G.RARITY);
    const best = e.list.reduce((m, x) => (order.indexOf(G.ACHIEVEMENT_BY_ID[x.id].rarity) > order.indexOf(G.ACHIEVEMENT_BY_ID[m.id].rarity) ? x : m));
    const top = G.ACHIEVEMENT_BY_ID[best.id];
    if (top.rarity !== 'comun') return chestCeremony({ id: top.rarity, gems: best.gems }, { logro: top });
    return wait(700);
  },
  mission() {
    FX.sfx.claim();
    return wait(150);
  },
  capped(e) {
    toast(t('Llegaste a tu límite saludable de hoy ({time}). Lo que sigas estudiando ya no suma XP: buen momento para descansar.', { time: U.formatMinutes(e.capMin) }), 'warn', { ms: 6000 });
    return wait(300);
  },
  tooShort() {
    toast('Menos de 1 minuto no se guarda.');
    return wait(100);
  },
  companion: showCompanionUnlock,
  premiumGift: showPremiumGift,
  season: showNewSeason,
  fed(e) {
    const stage = $('#buddy');
    FX.sfx.claim();
    FX.buzz(30);
    if (stage) {
      say(stage, pickVoice(PETS[e.petId].kind, { ate: e.favorite ? 'favorite' : 'yum' }), { ms: 2200 });
      FX.floatText(t('+{n} barriguita', { n: e.gained }), stage, 'gem');
      const r = stage.getBoundingClientRect();
      FX.confetti({ x: r.left + r.width / 2, y: r.top + r.height / 3, count: e.favorite ? 40 : 22, spread: 0.45, colors: ['#FF5E7E', '#FFE6AE', '#ffffff'] });
    }
    return wait(150);
  },
  revived(e) {
    const stage = $('#buddy');
    FX.sfx.achievement();
    FX.buzz([30, 40, 60]);
    if (stage) {
      say(stage, pickVoice(PETS[e.petId].kind, { revived: true }), { ms: 2600 });
      const r = stage.getBoundingClientRect();
      FX.confetti({ x: r.left + r.width / 2, y: r.top + r.height / 3, count: 50, spread: 0.5, colors: ['#FF5E7E', '#FFE6AE', '#ffffff', '#45C6EE'] });
    }
    toast(t('¡Volvió! Gastaste {n} gemas. Dale de comer seguido para que no vuelva a pasar.', { n: e.gems }), 'good', { icon: 'corazon', ms: 5000 });
    return wait(200);
  },
  skin(e) {
    toast(t('Nuevo estilo para tu anillo: {name}.', { name: e.skin.name }), 'good');
    return wait(100);
  },
  // (v4.5.2) La racha: se enciende, crece y se revive (js/ui/streak.js)
  streak: showStreakLit,
  streakRevived: showStreakRevived,
};

function showEvent(e) {
  return SHOW[e.type] ? SHOW[e.type](e) : undefined;
}

/** Tarjeta de celebración con rayos, imagen grande y textos. */
function ceremony({ colors, art, artDy = 0, mascot = true, prize = false, kicker, name, nameClass = '', lines }) {
  const rays = h('div', { class: 'rankup__rays', 'aria-hidden': 'true' });
  const emblemBox = (cls) => h('div', { class: `rankup__emblem ${cls}`, vars: { '--art-dy': `${artDy}%` } }, art);
  return h('div', { class: 'rankup', vars: { '--rank-a': colors.a, '--rank-b': colors.b, '--rank-glow': colors.glow } },
    // Un regalo (el cofre o una mascota, dlg--prize): los rayos y el dibujo comparten la misma casilla de la misma capa,
    // así el centro del giro cae siempre detrás del premio. La capa también recorta los rayos: sin ella, el cuadro que
    // gira alargaba la ventana y salía la barra de desplazamiento.
    ...(prize
      ? [h('div', { class: 'prize' }, rays, emblemBox('prize__art')), h('div', { class: 'prize__space', 'aria-hidden': 'true' })]
      : [rays, emblemBox('rankup__stage')]),
    mascot ? h('div', { class: 'rankup__mascot' }, penguin('amor', { size: 92 })) : null,
    h('p', { class: 'rankup__kicker', text: kicker }),
    h('h2', { class: `rankup__name ${nameClass}`.trim(), id: 'dlgTitle', text: name }),
    lines);
}

function fanfare(confettiOpts) {
  FX.sfx.rankUp();
  FX.buzz([30, 40, 30, 40, 90]);
  setTimeout(() => FX.confetti(confettiOpts), 250);
}

async function showRankUp(e) {
  const to = e.to;
  fanfare({ count: 140, colors: [to.colors.a, to.colors.b, '#FFE6AE', '#ffffff'] });
  await openDialog({
    className: 'dlg--rankup dlg--fest',
    body: [ceremony({
      colors: to.colors,
      art: emblem(to, { size: 168 }),
      kicker: e.from.tierIndex !== to.tierIndex ? '¡Nuevo rango!' : '¡Subiste de división!',
      name: to.name,
      lines: h('p', { class: 'rankup__gems', text: t('+{n} gemas de premio', { n: e.gems }) }),
    })],
    actions: [{ label: '¡Vamos!', value: 'ok', variant: 'btn--gold btn--xl', primary: true }],
    onOpen: focusPrimary,
  });
}

async function showCompanionUnlock(e) {
  const c = e.companion;
  fanfare({ count: 120 });
  const res = await openDialog({
    className: 'dlg--rankup dlg--fest dlg--prize',
    body: [ceremony({
      prize: true,
      colors: { a: '#FFE6AE', b: '#FF5E7E', glow: '#FFE6AE' },
      art: companion(c.id, { size: 200 }),
      artDy: artOffset(c.id),
      mascot: false, // el compañero nuevo es el único protagonista, bien centrado
      kicker: '¡Compañero de edición limitada!',
      name: c.name,
      nameClass: 'rankup__name--sm',
      lines: [
        h('p', { class: 'rankup__tagline', text: c.tagline }),
        h('p', { class: 'rankup__gems', text: e.gift || !c.unlock ? 'Tu regalo por ser Premium.' : t('Lo ganaste con el logro {name}.', { name: G.ACHIEVEMENT_BY_ID[c.unlock].name }) }),
      ],
    })],
    actions: [
      { label: 'Luego', value: 'later' },
      { label: '¡Que me acompañe!', value: 'equip', variant: 'btn--gold', primary: true },
    ],
    onOpen: focusPrimary,
  });
  if (res === 'equip') mutate((s) => E.equipCompanion(s, c.id));
}

/** Bienvenida a Premium: 1000 gemas y, si quedan por ganar, elegir una mascota limitada. */
async function showPremiumGift(e) {
  fanfare({ count: 140, colors: ['#FFE6AE', '#FFE6AE', '#ffffff', '#93c0ed'] });
  const res = await openDialog({
    className: 'dlg--rankup dlg--fest dlg--prize has-fireworks',
    body: [ceremony({
      prize: true,
      colors: { a: '#FFE6AE', b: '#E2C482', glow: '#FFE6AE' },
      art: h('span', { class: 'gift-art', 'aria-hidden': 'true' }, pic('cofre', 168)),
      mascot: false,
      kicker: '¡Bienvenido a Premium!',
      name: 'Tu regalo',
      lines: [
        h('p', { class: 'rankup__gems', text: t('+{n} gemas para alimentar a tu mascota', { n: fmtInt(e.gems) }) }),
        e.choosePet ? h('p', { class: 'rankup__tagline', text: 'Y una mascota de edición limitada: elige la que más te guste.' }) : null,
      ],
    })],
    actions: e.choosePet
      ? [{ label: 'Luego', value: 'later' }, { label: [pic('cofre', 26), 'Elegir mi mascota'], value: 'pick', variant: 'btn--gold', primary: true }]
      : [{ label: '¡Genial!', value: 'ok', variant: 'btn--gold btn--xl', primary: true }],
    onOpen: focusPrimary,
  });
  if (res === 'pick') await giftCompanionDialog();
}

/** Cambio de temporada: resumen de la que terminó, premio y rango de vuelta a Bronce III. */
async function showNewSeason(e) {
  const end = e.ended;
  const newName = e.season.label;
  fanfare({ count: 120, colors: [e.rank.colors.a, e.rank.colors.b, '#FFE6AE', '#ffffff'] });
  const studied = end.studyMin ? t('{time} en {days}', { time: U.formatMinutes(end.studyMin), days: U.plural(end.activeDays, 'día', 'días') }) : tr('sin sesiones');
  await openDialog({
    className: 'dlg--rankup dlg--fest',
    body: [ceremony({
      colors: e.rank.colors,
      art: emblem(e.rank, { size: 150 }),
      kicker: '¡Nueva temporada de estudio!',
      name: newName,
      nameClass: 'rankup__name--sm',
      lines: [
        h('p', { class: 'rankup__tagline', text: t('La temporada pasada terminaste en {rank} ({studied}).', { rank: end.rank, studied }) }),
        end.gems ? h('p', { class: 'rankup__gems', text: t('+{n} gemas de premio', { n: end.gems }) }) : null,
        h('p', { class: 'rankup__tagline', text: 'Tu rango vuelve a Bronce III. Tus logros, compañeros, temas, gemas y calendario se quedan contigo. ¡A subir otra vez!' }),
      ],
    })],
    actions: [{ label: '¡Empezar la temporada!', value: 'ok', variant: 'btn--gold btn--xl', primary: true }],
    onOpen: focusPrimary,
  });
}
