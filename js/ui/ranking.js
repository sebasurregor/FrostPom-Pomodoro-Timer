/*
 * FrostPom — vista Ranking.
 *  - Modo "local" (config.leaderboard.mode): solo tu marca y el aviso "llega pronto".
 *  - Modo "remote" (v3.9): ranking global con el servidor (js/board.js): podio, tabla y tu
 *    lugar; avisos para unirte, para menores de 13 años y si elegiste no aparecer. Sin conexión
 *    se muestra tu marca local con un botón para reintentar.
 *  - (v4.1) Cada nombre de otra persona tiene un botón ⋯: "Reportar nombre" (al servidor; sin
 *    cuenta en línea, por correo) y "No ver más a esta persona" (solo en este dispositivo).
 *    Normas: normas.html. Lo piden Google Play y App Store para el contenido de los usuarios.
 */
import * as FX from './effects.js';
import * as U from '../util.js';
import * as E from '../engine.js';
import * as BOARD from '../board.js';
import { getProvider } from '../leaderboard.js';
import { rankForXp } from '../game.js';
import { currentAvatar, countryName } from '../identity.js';
import { companion } from './companions.js';
import { config } from '../config.js';
import { seasonFor, daysLeft } from '../season.js';
import { $, $$, h } from './dom.js';
import { pic } from './pics.js';
import { avatarContent, avatarPic, flagEl } from './widgets.js';
import { joinDialog, ensureJoined, onBoardToggle, boardBlocker, relinkFlow } from './board-ui.js';
import { reconnectFlow } from './cloud-ui.js';
import { openDialog, toast } from './feedback.js';
import { state, store, mutate } from './context.js';
import { icon } from './icons.js';
import { t, tr, locale, isolateLtr } from '../i18n.js';

const LIMIT = 30;
let period = 'week';
let token = 0;
let shown = ''; // qué periodo se ve en la tabla ('' = ninguno: al cargar se dibuja el esqueleto)
let retriedAt = 0; // cuándo se tocó «Reintentar» (para que la carga alcance a verse)

/** Tu fila usa tu avatar real; las demás, el animal de cada persona (v5.1.0: ícono, no emoji). */
const who = (r) => ({
  avatar: (size) => (r.isYou ? avatarContent(size) : avatarPic(r.avatar, size)),
  name: [flagEl(r.isYou ? state.profile.country : r.country), ' ', r.isYou ? t('{name} (tú)', { name: r.nick }) : r.nick],
});

// ---------------------------------------------------------------------
// (v4.1) Reportar y ocultar personas
// ---------------------------------------------------------------------
const HIDDEN_KEY = 'board_hidden';
const MAX_HIDDEN = 300;

/** Nombres que elegiste no ver (en minúsculas, solo en este dispositivo). */
export function hiddenNames() {
  try {
    const v = JSON.parse(store.pref.get(HIDDEN_KEY) || '[]');
    return Array.isArray(v) ? v.filter((n) => typeof n === 'string' && n.length <= 40).slice(-MAX_HIDDEN) : [];
  } catch {
    return [];
  }
}
function setHiddenNames(list) {
  store.pref.set(HIDDEN_KEY, JSON.stringify([...new Set(list.map((n) => n.toLowerCase()))].slice(-MAX_HIDDEN)));
}
const hidePerson = (nick) => setHiddenNames([...hiddenNames(), nick]);

/** Botón ⋯ de un nombre (no está en tu propia fila ni en el ranking local). */
const moreBtn = (r) => (r.canAct ? h('button', {
  type: 'button', class: 'row__more', 'aria-label': t('Opciones para {name}', { name: r.nick }), title: t('Opciones para {name}', { name: r.nick }),
  onclick: () => personMenu(r.nick, r),
}, '⋯') : null);

async function personMenu(nick, r = null) {
  // (v6.0.0) AV-opciones-fila: hoja de abajo con el animal, el puesto y el tiempo de esa persona
  const tile = h('span', { class: 'row__tile person-head__tile' }, r ? avatarPic(r.avatar, 44) : null);
  if (r) tile.style.setProperty('--tile', TILE_COLORS[Math.max(0, r.position - 1) % TILE_COLORS.length]);
  const head = r ? h('div', { class: 'person-head' }, tile,
    h('span', { class: 'person-head__who' },
      h('span', { class: 'person-head__meta' }, flagEl(r.country), ' ', t('Puesto {n} · {time}', { n: r.position, time: U.formatMinutes(r.minutes) })))) : null;
  const v = await openDialog({
    title: t('Opciones para {name}', { name: nick }),
    className: 'dlg--sheet dlg--list dlg--person',
    body: [head],
    actions: [
      { label: 'Reportar nombre', icon: 'bandera', value: 'report', variant: 'btn--danger-soft' },
      { label: 'No ver más a esta persona', value: 'hide' },
      { label: 'Cancelar', value: 'cancel' },
    ],
  });
  if (v === 'report') return reportFlow(nick);
  if (v === 'hide') {
    hidePerson(nick);
    toast(t('Ya no verás a {name} en tu ranking.', { name: nick }), 'good');
    renderRanking();
  }
  return undefined;
}

const REASONS = [
  ['ofensivo', 'Es grosero u ofensivo'],
  ['suplantacion', 'Se hace pasar por otra persona'],
  ['datos', 'Muestra datos personales'],
  ['otro', 'Otro motivo'],
];

async function reportFlow(nick) {
  if (!BOARD.canReport()) return reportByEmail(nick);
  let choice = REASONS[0][0];
  const err = h('p', { class: 'form-error', role: 'alert' });
  const group = h('div', { class: 'report-reasons', role: 'radiogroup', 'aria-label': 'Motivo del reporte' },
    REASONS.map(([value, label], i) => h('label', { class: 'report-reason' },
      h('input', { type: 'radio', name: 'reportReason', id: `reportReason-${value}`, value, checked: i === 0, onchange: () => { choice = value; } }),
      h('span', { text: label }))));
  const res = await openDialog({
    title: t('Reportar a {name}', { name: nick }),
    className: 'dlg--report',
    body: [h('p', { class: 'dlg__text', text: '¿Por qué lo reportas? Lo revisaremos según las normas de la comunidad. Esa persona no sabrá que fuiste tú.' }), group, err],
    actions: [
      { label: 'Cancelar', value: 'cancel' },
      {
        label: 'Enviar reporte', value: 'ok', variant: 'btn--coral', primary: true,
        validate: async () => {
          err.textContent = '';
          const r = await BOARD.reportName(nick, choice);
          if (r.ok) return true;
          err.textContent = r.kind === 'rate' ? tr('Ya enviaste muchos reportes hoy. Inténtalo mañana.')
            : r.kind === 'offline' ? tr('Sin conexión: no pudimos enviar el reporte. Inténtalo de nuevo.')
              : t('No pudimos enviar el reporte. Escríbenos a {email} con el nombre.', { email: config.supportEmail });
          return false;
        },
      },
    ],
  });
  if (res !== 'ok') return undefined;
  hidePerson(nick);
  renderRanking();
  await openDialog({
    title: '¡Gracias por avisar!',
    body: [h('p', { class: 'dlg__text', text: 'Revisaremos el nombre que reportaste. Ya no lo verás en tu ranking.' })],
    actions: [{ label: 'Entendido', value: 'ok', variant: 'btn--gold', primary: true }],
  });
  return undefined;
}

/** Sin cuenta en línea (por ejemplo, menores de 13) el reporte se envía por correo. */
async function reportByEmail(nick) {
  const res = await openDialog({
    title: t('Reportar a {name}', { name: nick }),
    body: [h('p', { class: 'dlg__text', text: t('Para reportar sin cuenta en línea, escríbenos a {email} con el nombre y el motivo. Lo revisaremos según las normas de la comunidad.', { email: config.supportEmail }) })],
    actions: [
      { label: 'Cancelar', value: 'cancel' },
      { label: 'Escribir el correo', value: 'ok', variant: 'btn--coral', primary: true },
    ],
  });
  if (res !== 'ok') return;
  const subject = encodeURIComponent(tr('Reporte de un nombre del ranking'));
  const body = encodeURIComponent(t('Quiero reportar este nombre del ranking de FrostPom: {name}\n\nMotivo: ', { name: nick }));
  hidePerson(nick);
  location.href = `mailto:${config.supportEmail}?subject=${subject}&body=${body}`;
  renderRanking();
}

/** Al final de la tabla: cuántas personas ocultaste y un botón para volver a verlas. */
function hiddenFooter() {
  const n = hiddenNames().length;
  if (!n) return null;
  return h('li', { class: 'board__label board__hidden' },
    h('span', { text: n === 1 ? tr('Ocultaste a 1 persona en este dispositivo.') : t('Ocultaste a {n} personas en este dispositivo.', { n }) }), ' ',
    h('button', {
      type: 'button', class: 'link-btn', id: 'boardUnhide',
      onclick: () => { setHiddenNames([]); toast('Listo: vuelves a ver a todas las personas.', 'good'); renderRanking(); },
    }, 'Mostrar de nuevo'));
}

// (v6.0.0) Colores de los mosaicos de los animales en la tabla (AE-Ranking)
const TILE_COLORS = ['#CDBAFF', '#B5D9FF', '#FFCC9E', '#BDE8C4'];
const rowEl = (r, pos = String(r.position), i = 0) => {
  const w = who(r);
  const tile = h('span', { class: 'avatar avatar--sm row__tile' }, w.avatar(40));
  tile.style.setProperty('--tile', TILE_COLORS[i % TILE_COLORS.length]);
  return h('li', { class: `row${r.isYou ? ' is-you' : ''}${r.canAct ? ' has-more' : ''}` },
    h('span', { class: 'row__pos', text: pos }),
    tile,
    h('span', { class: 'row__nick' }, h('span', { class: 'row__name' }, r.isYou ? tr('Tú') : r.nick, r.isYou ? h('span', { class: 'dk-only' }, ` · ${r.nick}`) : null),
      h('span', { class: 'row__flag' }, flagEl(r.isYou ? state.profile.country : r.country))),
    // En el escritorio la bandera va con el nombre del país, en su propia columna (AW-Ranking)
    h('span', { class: 'row__country dk-only' }, flagEl(r.isYou ? state.profile.country : r.country), h('span', { text: countryName(r.isYou ? state.profile.country : r.country) || '' })),
    h('span', { class: 'row__min', text: U.formatMinutes(r.minutes) }),
    moreBtn(r));
};

/** (v6.0.0) Arte grande de una persona del podio: su compañero (si su animal tiene dibujo) o su animal. */
const ART_OF = { '🐧': 'pinguino', '🐻‍❄️': 'oso-polar', '🦈': 'tiburon-martillo' };
function podiumArt(r, size) {
  if (r.isYou) {
    if (state.profile.companion && !state.profile.photo) return companion(state.profile.companion, { size });
    return h('span', { class: 'avatar podium__face' }, avatarContent(Math.round(size * 0.7)));
  }
  const id = ART_OF[currentAvatar(r.avatar)];
  return id ? companion(id, { size }) : avatarPic(r.avatar, Math.round(size * 0.9));
}

/** (v6.0.0) Cuánto falta para que se reinicie la semana o termine la temporada ("3 d 6 h"). */
function timeLeftLabel() {
  if (period === 'week') {
    const ms = BOARD.nextWeekReset().getTime() - Date.now();
    if (ms <= 0) return '';
    const hrs = Math.floor(ms / 3600_000);
    return isolateLtr(hrs >= 24 ? `${Math.floor(hrs / 24)} d ${hrs % 24} h` : `${hrs} h ${Math.floor((ms % 3600_000) / 60_000)} min`);
  }
  const left = daysLeft(seasonFor(new Date(), config.season.months), U.dateKey());
  return `${left} d`;
}

function renderTimeLeft() {
  const pill = $('#boardLeft');
  const label = timeLeftLabel();
  pill.hidden = !label;
  pill.replaceChildren(pic('reloj', 14), h('span', { class: 'sr-only', text: period === 'week' ? 'La semana se reinicia en' : 'La temporada termina en' }), ' ', label);
  pill.title = period === 'week' ? tr('La semana se reinicia en') : tr('La temporada termina en');
}

/** Globo con birrete animado (con "Menos animaciones", la versión quieta). */
function globe() {
  const still = document.documentElement.classList.contains('reduce-motion');
  return h('img', { class: 'soon__globe', src: still ? 'assets/icons/globo-quieto.webp' : 'assets/icons/globo.webp', width: '60', height: '60', alt: '', decoding: 'async', draggable: 'false' });
}

/** Tarjeta "El ranking global llega pronto". */
function soonCard() {
  return h('div', { class: 'panel soon' },
    h('div', { class: 'soon__icon', 'aria-hidden': 'true' }, globe()),
    h('h2', { class: 'panel__title', text: 'El ranking global llega pronto' }),
    h('p', { class: 'panel__text', text: 'Mientras tanto, tus minutos ya cuentan.' }));
}

/** (v4.5.1) Por qué el último pomodoro no sumó en el ranking (aunque ahora todo esté en orden). */
const ISSUES = {
  offline: 'Tu último pomodoro empezó sin internet: no sumó en el ranking, pero sí en tu progreso. Los siguientes con internet sí suman.',
  rate: 'Empezaste muchos pomodoros seguidos: el último no sumó en el ranking, pero sí en tu progreso.',
  finish: 'El ranking no contó tu último pomodoro: lo terminaste en otro equipo, empezaste otro antes de terminarlo o duró menos de un minuto.',
  server: 'No pudimos avisarle al ranking que empezaste tu último pomodoro: no sumó allí, pero sí en tu progreso. Los siguientes deberían sumar.',
  closed: 'Tu último pomodoro no sumó en el ranking porque tu sesión estaba cerrada. Ya está arreglado: los siguientes sí suman.',
};
const CLOSED = ['auth', 'nosession', 'relink', 'mismatch', 'notjoined'];

/** Tarjeta de estado del ranking global (unirte, menores, saliste…). null si no hace falta. */
function statusCard() {
  const acc = state.account;
  if (!acc) return null;
  const card = (title, text, button) => h('div', { class: 'panel soon board-status' },
    h('div', { class: 'soon__icon', 'aria-hidden': 'true' }, globe()),
    h('h2', { class: 'panel__title', text: title }),
    h('p', { class: 'panel__text', text }),
    button || null);
  if (!acc.birth && !acc.online) {
    return card('Únete al ranking global', 'Compite con estudiantes de todo el mundo por los minutos de estudio de la semana.',
      h('button', { type: 'button', class: 'btn btn--gold', id: 'boardJoinBtn', onclick: () => joinDialog().then(renderRanking) }, 'Unirme al ranking'));
  }
  if (!BOARD.eligible(acc)) {
    return card('El ranking global es para mayores de 13 años', 'Puedes ver quién va adelante, y tus minutos siguen contando en tu progreso.');
  }
  if (!state.settings.leaderboardOn) {
    return card('No apareces en el ranking', 'Elegiste no aparecer. Tus pomodoros no se envían al servidor.',
      h('button', { type: 'button', class: 'btn btn--paper', id: 'boardBackBtn', onclick: async () => { mutate((s) => { s.settings.leaderboardOn = true; }); await onBoardToggle(true); renderRanking(); } }, 'Volver a aparecer'));
  }
  const why = boardBlocker();
  if (why === 'nosession') {
    return card('Tu sesión en línea se cerró', 'Por eso tus pomodoros no están sumando en el ranking (y tu progreso no se está guardando en tu cuenta). Vuelve a entrar con tu contraseña para arreglarlo.',
      h('button', { type: 'button', class: 'btn btn--gold', id: 'boardReconnect', onclick: () => reconnectFlow().then(renderRanking) }, 'Volver a entrar'));
  }
  // (v4.5.1) La sesión de este equipo es de OTRA cuenta con correo: los minutos iban allá
  if (why === 'mismatch') {
    return card('Este equipo está guardando en otra cuenta', 'Por eso tus pomodoros no suman en TU lugar del ranking (y tu progreso no llega a tus otros equipos). Vuelve a entrar con tu contraseña para arreglarlo: tu lugar y tus minutos pasan a tu cuenta.',
      h('button', { type: 'button', class: 'btn btn--gold', id: 'boardReconnect', onclick: () => reconnectFlow().then(renderRanking) }, 'Volver a entrar'));
  }
  // (v4.5.1) La sesión de tu cuenta con correo se cerró (por ejemplo, cambiaste la contraseña en otro equipo)
  if (why === 'relink') {
    return card('Vuelve a conectar tu lugar en el ranking', 'La sesión de tu cuenta con correo se cerró en este equipo (por ejemplo, porque cambiaste o recuperaste la contraseña en otro equipo). Mientras tanto, tus pomodoros no suman en el ranking.',
      h('button', { type: 'button', class: 'btn btn--gold', id: 'boardRelink', onclick: () => relinkFlow().then(renderRanking) }, 'Volver a conectar'));
  }
  if (!BOARD.isJoined() || BOARD.joinedName() !== acc.username) {
    return card('Todavía no estás en el ranking global', 'Toca «Unirme ahora» para aparecer (necesitas internet). Tus pomodoros empiezan a contar desde que te unas.',
      h('button', { type: 'button', class: 'btn btn--gold', id: 'boardRetryJoin', onclick: () => ensureJoined({ interactive: true }).then(renderRanking) }, 'Unirme ahora'));
  }
  // (v4.5.1) Todo en orden, pero el último pomodoro no sumó: se dice por qué (en las últimas 12 h)
  const issue = BOARD.load().issue;
  if (issue && Date.now() - issue.at < 12 * 3600_000) {
    return h('p', { class: 'board-ok board-ok--warn', id: 'boardIssue', text: tr(ISSUES[CLOSED.includes(issue.kind) ? 'closed' : issue.kind] || ISSUES.server) });
  }
  // (v4.3) Todo en orden: se dice, para que nadie se quede con la duda
  return h('p', { class: 'board-ok', id: 'boardOk' }, pic('check', 18), ` ${tr('Tus pomodoros con internet suman en el ranking desde este dispositivo.')}`);
}

/** Ranking global (modo "remote"). */
async function renderGlobal(mine, { you, season }) {
  const cap = U.formatMinutes(BOARD.capMin());
  let when = '';
  try { when = BOARD.nextWeekReset().toLocaleString(locale, { weekday: 'long', hour: 'numeric', minute: '2-digit' }); } catch { /* sin Intl */ }
  $('#boardNotice').textContent = (period === 'week' && when ? `${t('La semana se reinicia el {when} (tu hora).', { when })} ` : '')
    + t('Cada persona suma como máximo {cap} al día. Solo cuentan los pomodoros que empiezas con internet.', { cap });
  // (v6.0.0) «Todo en orden» va dentro de la (i), junto a las reglas; los avisos siguen a la vista
  const sc = statusCard();
  const ok = sc && sc.id === 'boardOk';
  $('#boardSoon').replaceChildren(...(sc && !ok ? [sc] : []));
  $('#boardInfoBody').replaceChildren(rules(), $('#boardNotice'), ...(ok ? [sc] : []));
  $('#board').setAttribute('aria-busy', 'true');
  let rows;
  const retry = Date.now() - retriedAt < 500;
  // La primera vez, al cambiar de periodo y al reintentar se ve la silueta de la tabla (NA-ranking-temporada-cargando)
  const slow = shown === period && !retry ? 0 : setTimeout(() => { if (mine === token) skeleton(retry); }, retry ? 0 : 200);
  try {
    rows = await BOARD.fetchBoard(period, LIMIT);
    clearTimeout(slow);
  } catch (e) {
    clearTimeout(slow);
    shown = '';
    // «Reintentar» sin conexión falla al instante: la carga se ve al menos medio segundo, para que se note que lo intentó
    const wait = 500 - (Date.now() - retriedAt);
    if (wait > 0) await new Promise((done) => { setTimeout(done, wait); });
    if (mine !== token) return;
    $('#board').removeAttribute('aria-busy');
    // (v4.3) Ya no se muestra "llega pronto" aquí: el ranking ya existe; si el servidor no responde
    // la función (por ejemplo, falta correr el SQL nuevo), se dice que no se pudo cargar.
    if (e.kind === 'notready') console.warn('[FrostPom] El servidor no tiene la función del ranking (get_leaderboard). Revisa que corriste server/supabase/schema.sql.');
    // (v6.0.0) AV-ranking-error: una tarjeta con el pingüino y «Reintentar» (tu tiempo sigue guardado)
    $('#podium').replaceChildren();
    $('#board').removeAttribute('start');
    $('#board').replaceChildren();
    showState('error');
    const season = period !== 'week';
    $('#boardSoon').replaceChildren(h('div', { class: `panel board-error${season ? ' board-error--season' : ''}`, role: 'status' },
      season ? h('span', { class: 'board-error__off', 'aria-hidden': 'true' }, icon('sinwifi', 34))
        : h('span', { class: 'board-error__art', 'aria-hidden': 'true' }, companion('pinguino', { size: 140 })),
      h('h2', { class: 'board-error__title', text: season ? 'No pudimos cargar la temporada' : 'No pudimos cargar el ranking' }),
      h('p', { class: 'board-error__text', text: e.kind === 'offline' ? 'Revisa tu conexión e inténtalo otra vez. Tu tiempo de estudio sigue guardado.' : 'Inténtalo otra vez en un momento. Tu tiempo de estudio sigue guardado.' }),
      h('button', { type: 'button', class: 'btn btn--gold board-error__retry', id: 'boardRetry', onclick: () => { FX.haptic('light'); retriedAt = Date.now(); renderRanking(); } }, retryIcon(), 'Reintentar')));
    return;
  }
  if (mine !== token) return;
  $('#board').removeAttribute('aria-busy');
  showState('');
  if (sc && !ok) $('#boardSoon').replaceChildren(sc);
  else $('#boardSoon').replaceChildren();
  shown = period;
  rows = rows.map((r) => ({ ...r, rank: rankForXp(r.isYou ? state.progress.xp : r.xp), canAct: !r.isYou })); // tu emblema, el de tu app
  const hidden = new Set(hiddenNames());
  rows = rows.filter((r) => r.isYou || !hidden.has(r.nick.toLowerCase())); // "No ver más a esta persona"
  if (!rows.length) {
    $('#podium').replaceChildren();
    $('#board').removeAttribute('start');
    $('#board').replaceChildren(h('li', { class: 'board__label board__empty', text: period === 'week'
      ? tr('Todavía nadie suma minutos esta semana. ¡Empieza un pomodoro y sé el primero!')
      : tr('Todavía nadie suma minutos esta temporada. ¡Empieza un pomodoro y sé el primero!') }), ...[hiddenFooter()].filter(Boolean));
    return;
  }
  renderTable(rows);
  const counting = BOARD.isJoined() && state.settings.leaderboardOn && BOARD.eligible(state.account);
  if (counting && !rows.some((r) => r.isYou)) {
    $('#board').append(h('li', { class: 'board__label board__you', text: period === 'week'
      ? tr('Aún no sumas minutos esta semana: tus pomodoros con internet aparecen aquí.')
      : tr('Aún no sumas minutos esta temporada: tus pomodoros con internet aparecen aquí.') }));
  }
  const foot = hiddenFooter();
  if (foot) $('#board').append(foot);
}

/** El aspecto de la página: con el error, en el escritorio queda una sola columna al centro (AW-Ranking-error). */
function showState(name) {
  $('#view-ranking').classList.toggle('is-error', name === 'error');
  $('#view-ranking').classList.toggle('is-season', period !== 'week');
}

/** Mientras carga: las formas del podio y de tres filas, con el aviso de que está avanzando. */
function skeleton(retry) {
  showState('');
  const bone = (cls) => h('span', { class: `bone ${cls}` });
  $('#boardSoon').replaceChildren(h('div', { class: 'board-skel' },
    bone('bone--lead'), h('div', { class: 'board-skel__pair', 'aria-hidden': 'true' }, bone('bone--spot'), bone('bone--spot')),
    h('div', { class: 'board-skel__list', 'aria-hidden': 'true' }, bone('bone--row'), bone('bone--row'), bone('bone--row')),
    h('p', { class: 'board-skel__status', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', { text: retry ? 'Reintentando…' : 'Cargando…' }))));
  $('#podium').replaceChildren();
  $('#board').replaceChildren();
}

/** «Cómo funciona» en una lista corta (AW-Ranking); debajo va el aviso con el tope diario y el reinicio. */
function rules() {
  return h('ul', { class: 'board-rules' },
    ['Suma tus minutos de estudio de la semana o de la temporada.',
      'Se ven tu nombre de usuario, tu país y tu tiempo.',
      'Toca ⋯ en una fila para reportar un nombre.',
      'Puedes dejar de aparecer desde Ajustes.'].map((x) => h('li', { text: x })));
}

/** Ranking local (modo "local", o si el servidor del ranking todavía no está montado). */
function renderLocal({ you, season, rows }) {
  const cap = U.formatMinutes(state.settings.dailyCapMin);
  const optOut = state.settings.leaderboardOn ? '' : tr(' Elegiste no aparecer en el ranking: puedes cambiarlo en Ajustes.');
  $('#boardNotice').textContent = t('Cada persona sumará como máximo {cap} al día, para premiar la constancia y no el desvelo.', { cap }) + optOut;
  $('#boardSoon').replaceChildren(soonCard());
  $('#podium').replaceChildren();
  const label = period === 'week' ? tr('Tu marca de esta semana') : t('Tu marca de la temporada ({name})', { name: season.label });
  $('#board').removeAttribute('start');
  $('#board').replaceChildren(
    h('li', { class: 'board__label', text: label }),
    ...rows.map((r) => rowEl(r, '★')));
}

/** (v6.0.0) Podio como en AE-Ranking: la tarjeta del líder y dos tarjetas (2.º y 3.º); la tabla desde el 4.º y tu fila aparte al final. */
function renderTable(rows) {
  const top3 = rows.slice(0, 3);
  const minLine = (r) => h('span', { class: 'podium__min' }, flagEl(r.isYou ? state.profile.country : r.country), ' ', U.formatMinutes(r.minutes));
  const nick = (r) => h('span', { class: 'podium__nick', text: r.isYou ? t('{name} (tú)', { name: r.nick }) : r.nick });
  const spots = [];
  if (top3[0]) {
    const r = top3[0];
    spots.push(h('section', { class: `podium__spot podium__spot--1 podium__leader${r.isYou ? ' is-you' : ''}`, 'aria-label': tr('Primer puesto') },
      h('span', { class: 'podium__label' }, pic('corona', 18), period === 'week' ? tr('Líder de la semana') : tr('Líder de la temporada')),
      h('b', { class: 'podium__title' }, h('span', { class: 'podium__pos', text: '1 · ' }), nick(r)),
      minLine(r),
      h('span', { class: 'podium__art', 'aria-hidden': 'true' }, podiumArt(r, 140)),
      moreBtn(r)));
  }
  const pair = [1, 2].filter((i) => top3[i]).map((i) => {
    const r = top3[i];
    return h('div', { class: `podium__spot podium__spot--${i + 1}${r.isYou ? ' is-you' : ''}` },
      h('b', { class: 'podium__block', text: String(r.position) }),
      h('span', { class: 'podium__art', 'aria-hidden': 'true' }, podiumArt(r, 72)),
      h('span', { class: 'podium__who' }, nick(r), minLine(r)),
      moreBtn(r));
  });
  if (pair.length) spots.push(h('div', { class: 'podium__pair' }, ...pair));
  $('#podium').replaceChildren(...spots);
  const list = rows.slice(3, LIMIT);
  const youRow = rows.find((r) => r.isYou);
  const pinned = youRow && youRow.position > 3 ? youRow : null; // tu fila va aparte, abajo
  const items = list.filter((r) => r !== pinned).map((r, i) => rowEl(r, String(r.position), i));
  if (items.length) { items[0].classList.add('is-first'); items[items.length - 1].classList.add('is-last'); }
  const you = pinned ? rowEl(pinned, String(pinned.position), 0) : null;
  if (you) you.classList.add('is-pinned');
  $('#board').replaceChildren(...items, ...(you ? [you] : []));
  $('#board').setAttribute('start', '4');
  renderMe(youRow);
}

/** (Fase 9) «Tu participación» (escritorio, AW-Ranking): tu puesto y tus minutos de la semana o la temporada. */
function renderMe(r) {
  const box = $('#boardMe');
  if (!box) return;
  box.hidden = !r;
  if (!r) return;
  $('#boardMeBody').replaceChildren(
    h('span', { class: 'board-me__art', 'aria-hidden': 'true' }, podiumArt(r, 48)),
    h('span', { class: 'board-me__text' },
      h('b', { class: 'board-me__pos', text: t('Puesto {n}', { n: r.position }) }),
      h('span', { class: 'board-me__min', text: period === 'week'
        ? t('{min} esta semana', { min: U.formatMinutes(r.minutes) })
        : t('{min} esta temporada', { min: U.formatMinutes(r.minutes) }) })),
    h('p', { class: 'board-me__left' }, pic('reloj', 18), t(period === 'week' ? 'Se reinicia en {left}' : 'Termina en {left}', { left: timeLeftLabel() })));
}

export async function renderRanking() {
  const mine = ++token;
  const provider = getProvider(config);
  const months = config.season.months;
  const season = seasonFor(new Date(), months);
  const mins = E.boardMinutes(state, new Date(), months);
  const you = { nick: state.profile.nick, avatar: state.profile.avatar, xp: state.progress.xp, week: mins.week, season: mins.season, optIn: state.settings.leaderboardOn };
  $('#seasonTab').textContent = tr('Temporada');
  $('#seasonTab').title = season.name;
  $$('.seg__btn').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.period === period)));
  renderTimeLeft();
  if (document.body.dataset.route === 'ranking') howtoOnce();
  $('#boardInfoBody').replaceChildren($('#boardNotice'));
  renderMe(null);
  if (BOARD.enabled()) return renderGlobal(mine, { you, season });
  let rows;
  try {
    rows = await provider.fetchBoard({ period, you, seasonStartKey: season.startKey });
  } catch (e) {
    if (mine !== token) return;
    $('#boardNotice').textContent = e.message;
    $('#boardSoon').replaceChildren();
    $('#podium').replaceChildren();
    $('#board').replaceChildren();
    return;
  }
  if (mine !== token) return;
  if (provider.mode === 'local') return renderLocal({ you, season, rows });
  renderTable(rows);
}

/** Flecha circular de «Reintentar». */
function retryIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'board-error__icon');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v3.8h3.8M12 8v4.2l2.6 1.6');
  s.append(p);
  return s;
}

/** Abre o cierra el aviso «Cómo funciona». */
function showBoardInfo(open) {
  $('#boardInfoBtn').setAttribute('aria-expanded', String(open));
  $('#boardInfo').hidden = !open;
  if (open) store.pref.set(HOWTO_KEY, '1');
}
const HOWTO_KEY = 'board_howto';
/** La primera vez que se entra al ranking, el aviso sale solo; nunca más (queda en la (i)). */
function howtoOnce() {
  if (store.pref.get(HOWTO_KEY) !== '1') showBoardInfo(true);
}

export function bindRanking() {
  $('#boardInfoBtn').addEventListener('click', () => showBoardInfo($('#boardInfo').hidden));
  const close = () => { showBoardInfo(false); $('#boardInfoBtn').focus({ preventScroll: true }); };
  $('#boardInfoClose').addEventListener('click', close);
  $('#boardInfoOk').addEventListener('click', close);
  window.addEventListener('hashchange', () => { if (!$('#boardInfo').hidden) showBoardInfo(false); });
  $$('.seg__btn').forEach((b) => b.addEventListener('click', () => { period = b.dataset.period; renderRanking(); }));
  // Algo del ranking global cambió (te uniste, terminaste un pomodoro…): si estás viendo el ranking, se repinta
  document.addEventListener('frostpom:board', () => { if (document.body.dataset.route === 'ranking') renderRanking(); });
}
