/*
 * FrostPom — vista Perfil: tarjeta, estadísticas, compañeros, temas y logros.
 */
import * as U from '../util.js';
import * as G from '../game.js';
import * as C from '../catalog.js';
import * as E from '../engine.js';
import { countryName, countryList, animalName } from '../identity.js';
import { $, h, fmtInt } from './dom.js';
import { openDialog, confirmDialog, dlg } from './feedback.js';
import { icon } from './icons.js';
import { emblem } from './emblems.js';
import { companion } from './companions.js';
import * as P from '../pet.js';
import { avatarContent, flagEl } from './widgets.js';
import { pickProfilePhoto } from './photo.js';
import { premiumDialog, giftCompanionDialog } from './premium.js';
import { renameFlow } from './account.js';
import * as BOARD from '../board.js';
import { pic } from './pics.js';
import { state, mutate, today } from './context.js';
import { config } from '../config.js';
import { seasonFor, seasonById, daysLeft } from '../season.js';
import { t, tr, isEnglish, isSpanish, locale, isolateLtr } from '../i18n.js';

// Países que se ofrecen primero (AV-nacionalidad); los demás van debajo, en orden alfabético
const FREQUENT = ['CO', 'AR', 'CL', 'EC', 'ES', 'MX', 'PE'];
const foldText = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** (v6.0.0) AV-nacionalidad: buscador y lista a la vista; tocar un país lo guarda y cierra. */
function countryRows(current, onPick) {
  const all = countryList();
  const input = h('input', { type: 'search', class: 'acc-input country-find__input', id: 'countryFind', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Buscar país o región', placeholder: 'Buscar país o región' });
  const list = h('div', { class: 'country-rows' });
  const row = (c) => h('button', { type: 'button', class: `country-row${c.code === current ? ' is-on' : ''}`, 'data-code': c.code, 'aria-pressed': String(c.code === current), onclick: () => onPick(c.code) },
    c.code ? flagEl(c.code) : pic('mundo', 26), h('span', { text: c.name }), c.code === current ? icon('check', 20) : null);
  const none = { code: '', name: tr('Prefiero no decirlo') };
  const draw = () => {
    const q = foldText(input.value.trim());
    if (q) {
      const found = all.filter((c) => foldText(c.name).includes(q) || c.code.toLowerCase() === q);
      list.replaceChildren(...(found.length ? found.map(row) : [h('p', { class: 'empty', text: 'No encontramos ese país.' })]));
      return;
    }
    const first = [...new Set([current, ...FREQUENT].filter(Boolean))].map((code) => all.find((c) => c.code === code)).filter(Boolean);
    list.replaceChildren(...(current ? [] : [row(none)]), ...first.map(row),
      h('h3', { class: 'country-rows__head', text: 'Todos los países' }), ...all.filter((c) => !first.includes(c)).map(row), current ? row(none) : null);
  };
  input.addEventListener('input', draw);
  draw();
  return [h('div', { class: 'country-find' }, icon('buscar', 20), input), list];
}

async function changeCountryFlow() {
  let pick = state.profile.country;
  const res = await openDialog({
    title: 'Tu nacionalidad',
    className: 'dlg--sheet dlg--country', // (v6.0.0) AV-nacionalidad: hoja de abajo
    body: [h('p', { class: 'dlg__text', text: 'Se ve junto a tu nombre en el ranking.' }),
      h('button', { type: 'button', class: 'sheet-close dlg__x', 'aria-label': 'Cerrar', onclick: () => dlg.close('cancel') }, '×'),
      ...countryRows(pick, (code) => { pick = code; dlg.close('ok'); })],
    onOpen: () => dlg.querySelector('.dlg__x').focus({ preventScroll: true }),
  });
  if (res === 'ok') {
    mutate((st) => { st.profile.country = pick; });
    // Ranking global: la bandera también cambia allá (si no hay internet, al volver a unirte)
    BOARD.update({ username: state.profile.nick, country: pick, avatar: state.profile.avatar, show: state.settings.leaderboardOn }).catch(() => {});
  }
}

// La sección de la foto sigue abierta después de guardar o quitar la foto (la tarjeta se vuelve a dibujar).
let photoOpen = false;

// (v6.0.0) Color de la tarjeta de cada compañero en el carrusel (AE-Perfil)
const COMP_TINT = { 'zorro-artico': 'mint', pinguino: 'lilac', 'oso-polar': 'gold', 'oso-marino': 'peach', 'tiburon-martillo': 'blue' };
const svgIcon = (d, cls = 'ae-ico') => {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', cls);
  const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); s.append(p);
  return s;
};
const CAMERA = 'M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5zM12 9.3a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z';
const PENCIL = 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4';

function renderProfileCard() {
  const r = G.rankForXp(state.progress.xp);
  const comp = state.profile.companion ? C.COMPANION_BY_ID[state.profile.companion] : null;
  const nick = state.profile.nick || tr('Estudiante');
  $('#profileCard').replaceChildren(
    h('div', { class: 'profile-card__top', vars: { '--rank-a': r.colors.a, '--rank-b': r.colors.b } },
      h('div', { class: 'profile-card__face' },
        h('span', { class: `avatar avatar--profile${comp || state.profile.photo ? ' has-companion' : ''}` }, avatarContent(84)),
        // La cámara abre las opciones de la foto (subir, cambiar o quitar)
        h('details', { class: 'avatar-picker', open: photoOpen, ontoggle: (e) => { photoOpen = e.currentTarget.open; } },
          h('summary', { class: 'avatar-picker__cam', 'aria-label': tr('Cambiar foto de perfil'), title: tr('Cambiar foto de perfil') }, svgIcon(CAMERA), h('span', { class: 'sr-only', text: 'Tu foto de perfil' })),
          h('div', { class: 'avatar-picker__pop' },
            h('div', { class: 'btn-row photo-row' },
              h('button', { type: 'button', class: 'btn btn--gold btn--sm', id: 'photoBtn', onclick: uploadPhoto }, pic('foto', 22), state.profile.photo ? 'Cambiar foto' : 'Subir una foto'),
              state.profile.photo ? h('button', { type: 'button', class: 'btn btn--paper btn--sm', id: 'photoRemoveBtn', onclick: () => mutate((st) => { st.profile.photo = ''; }) }, 'Quitar foto') : null),
            h('p', { class: 'photo-note', text: state.profile.photo
              ? 'Tu foto se queda solo en este dispositivo. En el ranking, los demás ven tu animal.'
              : t('Sin foto, te acompaña tu animal ({animal}). La foto se queda solo en este dispositivo.', { animal: tr(animalName(state.profile.avatar) || 'Pingüino') }) })))),
      h('div', { class: 'profile-card__who' },
        h('button', { type: 'button', class: 'profile-card__nick', 'aria-label': t('Cambiar nombre: {name}', { name: nick }), title: tr('Cambiar nombre'), onclick: renameFlow },
          h('span', { class: 'profile-card__nick-text', text: nick }), svgIcon(PENCIL, 'ae-ico profile-card__pen')),
        h('p', { class: 'profile-card__rank' }, h('span', { class: 'profile-card__emblem' }, emblem(r, { size: 22, label: false })), r.name),
        h('p', { class: 'profile-card__country' },
          h('button', { type: 'button', class: 'link-btn profile-card__flagbtn', 'aria-label': state.profile.country ? t('Cambiar nacionalidad: {country}', { country: countryName(state.profile.country) }) : tr('Elegir país'), onclick: changeCountryFlow },
            flagEl(state.profile.country), ' ', state.profile.country ? countryName(state.profile.country) : tr('Elegir país'))),
        // En el escritorio, las dos acciones van con su nombre (AW-Perfil)
        h('div', { class: 'profile-card__btns dk-only' },
          h('button', { type: 'button', class: 'btn btn--paper', onclick: renameFlow }, 'Cambiar nombre'),
          h('a', { class: 'btn btn--ink', href: '#/ajustes' }, icon('ajustes', 18), h('span', { text: 'Ajustes' }))))));
}

/** (v6.0.0) Lo que en AE-Perfil va debajo de la tarjeta: cifras, compañeros, logros, temas y temporadas. */
function renderPreviews() {
  const tot = state.progress.totals;
  const streak = G.computeStreak(state.daily, today());
  const best = Math.max(state.progress.bestStreak, streak.current);
  const { achievements, gifted } = state.progress;
  const hrs = tot.studySec / 3600;
  const timeTotal = hrs >= 1 ? isolateLtr(`${fmtInt(Math.floor(hrs))} h`) : U.formatMinutes(tot.studySec / 60);
  const opener = (name, cls, attrs, ...kids) => h('button', { type: 'button', class: cls, 'data-opens-sheet': name, 'aria-haspopup': 'dialog', ...attrs }, ...kids);
  const stat = (v, k) => h('span', { class: 'pstat' }, h('b', { text: v }), h('span', { text: k }));

  // Compañeros: tarjetas grandes en una fila que se desliza
  const isActive = (c) => state.profile.companion === c.id || (!state.profile.companion && c.starter);
  const comps = [...C.COMPANIONS].sort((a, b) => isActive(b) - isActive(a)).map((c) => {
    const unlocked = C.companionUnlocked(c.id, achievements, gifted);
    const using = isActive(c);
    const dead = unlocked && P.isDead(state, c.id);
    const art = dead
      ? h('img', { class: 'companion companion--img companion--tomb', src: 'assets/sprites/tumba.webp', width: '96', height: '96', alt: '', decoding: 'async' })
      : companion(c.id, { size: 96, locked: !unlocked });
    return opener('Compañeros', `pcomp pcomp--${COMP_TINT[c.id] || 'blue'}${unlocked ? '' : ' is-locked'}`,
      { 'aria-label': unlocked ? `${c.name}${using ? `, ${tr('Activo')}` : ''}` : t('{name}, bloqueado', { name: c.name }) },
      h('span', { class: 'pcomp__art', 'aria-hidden': 'true' }, art),
      h('b', { class: 'pcomp__name', text: unlocked ? c.name : '???' }),
      using ? h('span', { class: 'pcomp__badge', text: 'Activo' }) : null,
      !unlocked ? h('span', { class: 'pcomp__lock', 'aria-hidden': 'true' }, pic('candado', 18)) : null);
  });

  // Logros: los conseguidos primero (los más recientes), hasta 5; el resto con candado
  const got = G.ACHIEVEMENTS.filter((a) => achievements[a.id]).sort((a, b) => String(achievements[b.id]).localeCompare(String(achievements[a.id])));
  const badges = Array.from({ length: 5 }, (_, i) => h('span', { class: `pbadge${got[i] ? '' : ' is-locked'}` }, pic(got[i] ? got[i].icon : 'candado', 28)));
  // En la web se ven los 18 con su nombre, en su orden de siempre (AW-Perfil)
  const tiles = G.ACHIEVEMENTS.map((a) => h('span', { class: `ptile${achievements[a.id] ? '' : ' is-locked'}` },
    h('span', { class: 'ptile__pic' }, pic(achievements[a.id] ? a.icon : 'candado', 22)), h('span', { class: 'ptile__name', text: a.name })));

  // Temas del reloj: el que usas y dos más
  const { study } = C.sessionDurations(state.settings, state.premium.active);
  const clock = `${study}:00`;
  const mine = C.SKINS.find((s) => s.id === state.settings.skin) || C.SKINS[0];
  // (Fase 9) En la web se ven todos con su nombre (AW-Perfil); en el celular, el que usas y dos más
  const three = [mine, ...C.SKINS.filter((s) => s.id !== mine.id)];
  const skinOpen = (s) => s.id === mine.id || ['owned', 'included', 'unlockable'].includes(C.skinStatusFor(state, s).state);
  const swatches = three.map((s, i) => {
    const el = h('span', { class: `pskin${i === 0 ? ' is-using' : ''}${i >= 3 ? ' pskin--wide' : ''}${skinOpen(s) ? '' : ' is-locked'}` },
      h('span', { class: 'pskin__clock', text: clock }), h('span', { class: 'pskin__name', text: s.name }));
    el.style.setProperty('--a', s.a);
    el.style.setProperty('--b', s.b);
    return el;
  });

  const cur = seasonFor(new Date(), config.season.months);
  const left = daysLeft(cur, today());
  const rank = G.rankForXp(state.progress.xp);
  const total = Math.round((cur.end - cur.start) / 86_400_000);

  $('#profilePreviews').replaceChildren(
    opener('Resumen', 'pstats', { 'aria-label': t('{a} de tiempo total, mejor racha de {b}, {c} sesiones. Ver el resumen', { a: timeTotal, b: U.plural(best, 'día', 'días'), c: fmtInt(tot.sessions) }) },
      stat(timeTotal, tr('tiempo total')), stat(fmtInt(best), tr('mejor racha')), stat(fmtInt(tot.sessions), tr('sesiones'))),
    // En el celular estos bloques van sueltos; en el escritorio, en tarjetas a la derecha
    h('div', { class: 'pwide' },
    h('section', { class: 'pcard' },
    h('div', { class: 'psec-head' },
      h('h2', { class: 'psec-head__title', text: 'Compañeros' }),
      state.premium.giftPending
        ? h('button', { type: 'button', class: 'btn btn--crown btn--sm', onclick: giftCompanionDialog }, pic('cofre', 20), 'Elige tu mascota')
        : opener('Compañeros', 'psec-head__link', {}, h('span', { class: 'mb-only' }, t('Ver los {n}', { n: C.COMPANIONS.length })), h('span', { class: 'dk-only' }, t('{n} especies', { n: C.COMPANIONS.length })))),
    h('div', { class: 'pcomps', role: 'group', 'aria-label': tr('Compañeros') }, ...comps)),
    opener('Logros', 'pbadges', { 'aria-label': t('Logros: {a} de {b}', { a: got.length, b: G.ACHIEVEMENTS.length }) },
      h('span', { class: 'pblock-head dk-only' }, h('b', { text: 'Logros' }), h('span', { text: t('{a} de {b}', { a: got.length, b: G.ACHIEVEMENTS.length }) })),
      h('span', { class: 'ptiles dk-only', 'aria-hidden': 'true' }, ...tiles),
      h('span', { class: 'pbadges__row', 'aria-hidden': 'true' }, ...badges),
      h('span', { class: 'pbadges__count' }, h('b', { text: `${got.length}/${G.ACHIEVEMENTS.length}` }), h('span', { text: 'logros' }))),
    h('div', { class: 'pduo' },
      opener('Temas', 'pskins', {}, h('span', { class: 'pblock-head' }, h('b', { class: 'pskins__title', text: 'Temas del reloj' }), h('span', { class: 'dk-only', text: t('{a} de {b}', { a: C.SKINS.filter(skinOpen).length, b: C.SKINS.length }) })), h('span', { class: 'pskins__row', 'aria-hidden': 'true' }, ...swatches)),
      opener('Temporadas', 'pseason', {}, h('span', { class: 'pseason__title', text: 'Temporadas' }),
        h('b', { class: 'pseason__name' }, cur.label, h('span', { class: 'dk-only' }, ` · ${rank.name}`)),
        h('span', { class: 'pseason__left' }, h('span', { class: 'dk-only' }, `${isolateLtr(`${fmtInt(state.progress.xp)} XP`)} · `), left === 1 ? tr('¡Último día!') : t('Quedan {n} días', { n: left })),
        h('span', { class: 'pseason__bar dk-only', 'aria-hidden': 'true', vars: { '--p': `${Math.round((1 - Math.min(1, left / Math.max(1, total))) * 100)}%` } }, h('i'))))));
}

async function uploadPhoto() {
  const url = await pickProfilePhoto();
  if (url) mutate((st) => { st.profile.photo = url; });
}

function renderStats() {
  const tot = state.progress.totals;
  const streak = G.computeStreak(state.daily, today());
  const got = G.ACHIEVEMENTS.filter((a) => state.progress.achievements[a.id]).length;
  const tiles = [
    ['Tiempo estudiado', U.formatMinutes(tot.studySec / 60)],
    ['Sesiones completas', fmtInt(tot.sessions)],
    ['Racha actual', U.plural(streak.current, 'día', 'días')],
    ['Mejor racha', U.plural(Math.max(state.progress.bestStreak, streak.current), 'día', 'días')],
    ['Descansos tomados', fmtInt(tot.breaks)],
    ['Mejor combo', U.plural(state.progress.bestCombo, 'sesión', 'sesiones')],
    ['Logros', t('{a} de {b}', { a: got, b: G.ACHIEVEMENTS.length })],
    ['Misiones reclamadas', fmtInt(tot.missionsClaimed)],
  ];
  $('#statsGrid').replaceChildren(...tiles.map(([k, v]) => h('div', { class: 'stat' }, h('dt', { text: k }), h('dd', { text: v }))));
}

function renderCompanions() {
  const { achievements, gifted } = state.progress;
  const owned = C.COMPANIONS.filter((c) => C.companionUnlocked(c.id, achievements, gifted)).length;
  $('#compMeta').replaceChildren(state.premium.giftPending
    ? h('button', { type: 'button', class: 'btn btn--crown btn--sm', id: 'giftPetBtn', onclick: giftCompanionDialog }, pic('cofre', 22), 'Elige tu mascota')
    : t('{a} de {b}', { a: owned, b: C.COMPANIONS.length }));
  // (Aurora, AE-Companeros) Primero el que te acompaña, en la tarjeta grande; después los demás
  const isUsing = (c) => state.profile.companion === c.id || (!state.profile.companion && c.starter);
  $('#companionGrid').replaceChildren(...[...C.COMPANIONS].sort((x, y) => isUsing(y) - isUsing(x)).map((c) => {
    const unlocked = C.companionUnlocked(c.id, achievements, gifted);
    const isGift = gifted.includes(c.id);
    // Sin compañero elegido, el que te acompaña en Enfocar es el Pingüino
    const using = isUsing(c);
    const ach = c.unlock ? G.ACHIEVEMENT_BY_ID[c.unlock] : null;
    const rarity = ach ? ach.rarity : 'comun';
    let action;
    if (using) action = h('span', { class: 'companion-card__using' },
      state.profile.companion === c.id ? h('button', { type: 'button', class: 'link-btn companion-card__drop', onclick: () => mutate((s) => E.equipCompanion(s, null)) }, 'Quitar compañero') : null,
      h('span', { class: 'skin__using', text: 'Activo' }));
    else if (unlocked) action = h('button', { type: 'button', class: 'btn btn--gold btn--sm', onclick: () => mutate((s) => E.equipCompanion(s, c.id)) }, 'Elegir');
    else action = h('span', { class: 'companion-card__lock' }, pic('candado', 18), t('Logro: {name}', { name: ach.name }));
    // (v4.2) Su nombre (si se lo pusiste) y, si se murió de hambre, la tumba
    const name = unlocked ? P.petName(state, c.id) : '';
    const dead = unlocked && P.isDead(state, c.id);
    const art = dead
      ? h('img', { class: 'companion companion--img companion--tomb', src: 'assets/sprites/tumba.webp', width: '88', height: '88', alt: t('{name}: se murió de hambre', { name: name || c.name }), decoding: 'async' })
      : companion(c.id, { size: 88, locked: !unlocked, title: unlocked ? c.name : `${c.name}, bloqueado` });
    const tint = unlocked ? ` companion-card--${COMP_TINT[c.id] || 'blue'}` : '';
    // El que te acompaña muestra su nombre en grande y debajo qué animal es
    const shown = using && name ? name : unlocked ? c.name : '???';
    return h('li', { class: `companion-card${tint} companion-card--${rarity}${unlocked ? ' is-unlocked' : ''}${using ? ' is-using' : ''}${dead ? ' is-dead' : ''}` },
      c.starter || using ? null : h('span', { class: 'companion-card__tag', text: isGift ? 'Regalo Premium' : unlocked ? G.RARITY[rarity].label : 'Limitado' }),
      h('span', { class: 'companion-card__art' }, art),
      h('span', { class: 'companion-card__name', text: shown }),
      using && !dead ? h('span', { class: 'companion-card__now', text: name ? t('{pet} · contigo ahora', { pet: tr(c.name) }) : 'Contigo ahora' })
        : name ? h('span', { class: 'companion-card__pet' }, h('span', { class: 'nametag nametag--card' }, name)) : null,
      h('span', { class: 'companion-card__how', text: dead ? 'Se murió de hambre. Elígelo y revívelo con gemas en la tienda.' : unlocked || !ach ? c.tagline : ach.desc }),
      action);
  }));
}

const chooseSkin = (skin) => mutate((s) => E.chooseSkin(s, skin.id, today()));
async function buySkin(skin) {
  const ok = await confirmDialog(t('¿Comprar {name}?', { name: skin.name }), t('Cuesta {cost} gemas y te quedarían {left}. Las gemas solo se ganan estudiando.', { cost: skin.cost, left: state.progress.gems - skin.cost }), 'Comprar', 'btn--gold');
  if (ok) chooseSkin(skin);
}

/** Botón (o etiqueta) de cada tema según su estado en el catálogo. */
const SKIN_ACTIONS = {
  owned: (skin) => h('button', { type: 'button', class: 'btn btn--paper btn--sm', onclick: () => chooseSkin(skin) }, 'Elegir'),
  included: (skin) => h('button', { type: 'button', class: 'btn btn--mint btn--sm', onclick: () => chooseSkin(skin) }, 'Elegir'),
  unlockable: (skin) => h('button', { type: 'button', class: 'btn btn--mint btn--sm', onclick: () => chooseSkin(skin) }, 'Desbloquear'),
  buyable: (skin) => h('button', { type: 'button', class: 'btn btn--gold btn--sm', 'aria-label': t('Comprar {name} por {cost} gemas', { name: skin.name, cost: skin.cost }), onclick: () => buySkin(skin) }, t('{n} gemas', { n: skin.cost })),
  premium: () => h('button', { type: 'button', class: 'btn btn--crown btn--sm', onclick: premiumDialog }, pic('corona', 20), 'Premium'),
};

function renderSkins() {
  $('#shopMeta').textContent = `${t('{a} de {b} disponibles', { a: C.SKINS.filter((k) => ['owned', 'included', 'unlockable'].includes(C.skinStatusFor(state, k).state) || state.settings.skin === k.id).length, b: C.SKINS.length })} · ${t('Tienes {n} gemas', { n: fmtInt(state.progress.gems) })}`;
  $('#skinGrid').replaceChildren(...C.SKINS.map((skin) => {
    const st = C.skinStatusFor(state, skin);
    const using = state.settings.skin === skin.id;
    const action = using
      ? h('span', { class: 'skin__using', text: 'Activo' })
      : SKIN_ACTIONS[st.state] ? SKIN_ACTIONS[st.state](skin) : h('span', { class: 'skin__locked', text: st.reason });
    return h('li', { class: `skin${using ? ' is-using' : ''}${skin.premium ? ' is-premium' : ''}` },
      skin.premium ? h('span', { class: 'skin__crown' }, pic('corona', 22, 'Tema Premium')) : null,
      h('span', { class: 'skin__preview', vars: { '--a': skin.a, '--b': skin.b }, 'aria-hidden': 'true' }, h('span', { text: '25:00' })),
      h('span', { class: 'skin__side' }, h('span', { class: 'skin__name', text: skin.name }), action));
  }));
}

let selectedBadge = null;
function renderBadges() {
  const unlocked = state.progress.achievements;
  const count = G.ACHIEVEMENTS.filter((a) => unlocked[a.id]).length;
  $('#achMeta').textContent = t('{a} de {b} desbloqueados', { a: count, b: G.ACHIEVEMENTS.length });
  let nth = 0;
  const select = (id) => { selectedBadge = id; showBadgeCaption(); };
  $('#badgeGrid').replaceChildren(...G.ACHIEVEMENTS.map((a) => {
    const got = !!unlocked[a.id];
    return h('li', {},
      h('button', {
        type: 'button', class: `badge badge--${a.rarity}${got ? ` is-got${nth++ % 2 ? ' is-blue' : ''}` : ''}`, 'aria-describedby': 'badgeCaption',
        'aria-label': `${a.name}, ${tr(got ? 'desbloqueado' : 'bloqueado')}`,
        onclick: () => { select(a.id); achievementDialog(a); },
        onfocus: () => select(a.id),
      },
      h('span', { class: 'badge__icon', 'aria-hidden': 'true' }, got ? pic(a.icon, 26) : pic('candado', 18)),
      h('span', { class: 'badge__name', text: a.name })));
  }));
  showBadgeCaption();
}
/** Detalle de un logro (AV-logro-detalle): qué es, su rareza y cuánto falta. */
function achievementDialog(a) {
  const got = state.progress.achievements[a.id];
  const p = got ? null : G.achievementProgress(a.id, E.achievementContext(state, today()));
  return openDialog({
    className: 'dlg--ach',
    title: a.name,
    body: [
      h('div', { class: 'ach-detail' },
        h('span', { class: `ach-detail__tile${got ? ' is-got' : ''}`, 'aria-hidden': 'true' }, got ? pic(a.icon, 40) : pic('candado', 28)),
        h('p', { class: 'ach-detail__text' },
          h('b', { text: t('{rarity}, +{n} gemas', { rarity: G.RARITY[a.rarity].label, n: G.RARITY[a.rarity].gems }) }),
          h('span', { text: a.desc }))),
      p ? h('p', { class: 'ach-detail__count', text: t('{a} de {b}', { a: p.now, b: p.goal }) }) : null,
      p ? h('div', { class: 'ach-detail__bar', 'aria-hidden': 'true' }, h('span', { vars: { '--w': `${Math.round((p.now / p.goal) * 100)}%` } })) : null,
      got ? h('p', { class: 'ach-detail__count', text: t(' Conseguido el {date}.', { date: U.formatDateTime(got) }).trim() }) : null,
    ],
    actions: [{ label: 'Cerrar', value: 'ok', variant: 'btn--light', primary: true }],
  });
}
function showBadgeCaption() {
  const cap = $('#badgeCaption');
  if (!cap) return;
  const a = G.ACHIEVEMENT_BY_ID[selectedBadge];
  if (!a) {
    cap.textContent = tr('Toca un logro para ver cómo conseguirlo.');
    return;
  }
  const got = state.progress.achievements[a.id];
  cap.textContent = t('{name}: {desc} {rarity}, +{n} gemas.', { name: a.name, desc: a.desc, rarity: G.RARITY[a.rarity].label, n: G.RARITY[a.rarity].gems }) + (got ? t(' Conseguido el {date}.', { date: U.formatDateTime(got) }) : '');
}

/** Barra de la temporada actual (se llena con los días) y medallas de las pasadas. */
function renderSeasons() {
  const months = config.season.months;
  const cur = seasonFor(new Date(), months);
  const left = daysLeft(cur, today());
  const total = U.daysBetween(cur.startKey, cur.endKey) + 1;
  const day = total - left + 1; // hoy cuenta como día jugado
  const pct = Math.round((day / total) * 100);
  const last = new Date(cur.end.getTime() - 86400000);
  const short = (d) => {
    if (isEnglish) return `${U.MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
    if (isSpanish) return `${d.getDate()} ${U.MONTHS_SHORT[d.getMonth()]}`;
    try { return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(d); } catch { return `${d.getDate()}/${d.getMonth() + 1}`; }
  };
  $('#seasonMeta').textContent = U.plural(state.seasons.length, 'terminada', 'terminadas');
  $('#seasonName').textContent = cur.label || cur.name;
  $('#seasonLeft').textContent = `${left === 1 ? tr('¡Último día!') : t('Quedan {n} días', { n: left })} · ${tr('al terminar, el rango de temporada vuelve a empezar')}`;
  $('#seasonFill').style.setProperty('--p', `${pct}%`);
  $('#seasonMeter').setAttribute('aria-valuenow', String(pct));
  $('#seasonMeter').setAttribute('aria-valuetext', t('Día {day} de {total}, quedan {left} días', { day, total, left }));
  $('#seasonStart').textContent = short(cur.start);
  $('#seasonEnd').textContent = short(last);
  const rk = G.rankForXp(state.progress.xp);
  $('#seasonRank').replaceChildren(emblem(rk, { size: 44, label: false }), h('b', { text: isolateLtr(`${rk.name} · ${fmtInt(state.progress.xp)} XP`) }));
  $('#seasonNow').textContent = t('Cada temporada dura {months}. Esta termina el {date}. Al terminar recibes de 10 a 100 gemas según tu rango, queda una medalla aquí abajo y empiezas otra vez desde Bronce III.', { months: U.plural(months, 'mes', 'meses'), date: U.formatDayMonth(last) });
  if (!state.seasons.length) {
    $('#seasonList').replaceChildren(h('li', { class: 'empty', text: 'Aquí aparecerán tus medallas cuando termine tu primera temporada.' }));
    return;
  }
  $('#seasonList').replaceChildren(...state.seasons.map((x) => {
    const sea = seasonById(x.id, x.months);
    const r = G.rankForXp(x.xp);
    return h('li', { class: 'season-row' },
      h('span', { class: 'season-row__emblem' }, emblem(r, { size: 40, label: false })),
      h('span', { class: 'season-row__main' },
        h('b', { text: sea ? sea.label : x.id }),
        h('small', { text: `${t('Rango final: {rank}', { rank: r.name })} · ${t('{time} en {days}', { time: U.formatMinutes(x.studyMin), days: U.plural(x.activeDays, 'día', 'días') })}` })),
      h('span', { class: 'season-row__xp' }, h('b', { text: isolateLtr(`${fmtInt(x.xp)} XP`) }), x.gems ? h('small', { text: t('+{n} gemas', { n: x.gems }) }) : null));
  }));
}

function toggleSeasonInfo() {
  const btn = $('#seasonInfoBtn');
  const open = btn.getAttribute('aria-expanded') !== 'true';
  btn.setAttribute('aria-expanded', String(open));
  $('#seasonInfo').hidden = !open;
}

export function bindProfile() {
  $('#seasonInfoBtn').addEventListener('click', toggleSeasonInfo);
  $('#profilePremiumBtn').addEventListener('click', () => premiumDialog());
}

export function renderProfile() {
  renderProfileCard();
  renderPreviews();
  renderStats();
  renderCompanions();
  renderSkins();
  renderSeasons();
  renderBadges();
}
