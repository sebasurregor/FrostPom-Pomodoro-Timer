/*
 * FrostPom — ranking global (v3.9): ventanas y avisos. La lógica está en js/board.js.
 *
 *  - La fecha de nacimiento (mes y año) se pregunta al crear la cuenta o, a quien ya tenía
 *    cuenta, una sola vez con "¡Llegó el ranking global!". Se queda en el dispositivo.
 *  - Con 13 años o más, todos aparecen con su nombre de usuario; se puede salir en Ajustes.
 *  - Si el nombre ya lo tiene otra persona del ranking, se elige otro (cambia también en la
 *    cuenta) o, si es tuyo de otro equipo, se recupera con el correo.
 */
import * as U from '../util.js';
import { config } from '../config.js';
import * as BOARD from '../board.js';
import * as CLOUD from '../cloud.js';
import * as SYNC from '../sync.js';
import { checkUsername } from '../identity.js';
import { h } from './dom.js';
import { companion } from './companions.js';
import { toast, openDialog, dlg } from './feedback.js';
import { state, store, mutate } from './context.js';
import { t, tr } from '../i18n.js';
import { connectFlow } from './cloud-ui.js'; // se importan entre sí: aquí solo se usa dentro de funciones

/** Avisa a la vista Ranking (y a Ajustes) que algo del ranking cambió. */
const changed = () => document.dispatchEvent(new CustomEvent('frostpom:board'));

export function errorText(kind) {
  switch (kind) {
    case 'offline': return tr('No hay conexión a internet. Inténtalo cuando vuelvas a estar en línea.');
    case 'name_taken': return tr('Ese nombre ya lo usa otra persona en FrostPom. Prueba con otro.');
    case 'name_invalid':
    case 'name_blocked': return tr('Ese nombre no está permitido. Elige uno respetuoso para todos.');
    case 'notready': return tr('El ranking global todavía no está disponible.');
    case 'captcha': return tr('No pudimos comprobar que eres una persona. Revisa tu conexión e inténtalo de nuevo.');
    case 'rate': return tr('Demasiados intentos seguidos. Espera un momento y vuelve a intentarlo.');
    case 'code_invalid':
    case 'badcode': return tr('El código no es correcto o ya venció. Revisa el correo o pide uno nuevo.');
    case 'relink': return tr('Tu lugar en el ranking está en tu cuenta con correo y su sesión se cerró en este equipo. Vuelve a conectarla en Ajustes → Tu cuenta.');
    case 'nosession': return tr('Tu sesión en línea se cerró. Vuelve a entrar en Ajustes → Tu cuenta.');
    default: return tr('Algo falló al hablar con el servidor. Inténtalo de nuevo en un rato.');
  }
}

// ---------------------------------------------------------------------
// Mes y año de nacimiento
// ---------------------------------------------------------------------
/** Dos listas (mes y año), sin sugerir ninguna respuesta. value() → "YYYY-MM" o "". */
export function birthField(id = 'accBirth', initial = '', { hint = true } = {}) {
  const [iy, im] = BOARD.isBirth(initial) ? initial.split('-') : ['', ''];
  const year = new Date().getFullYear();
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const month = h('select', { class: 'acc-input birth__month', id: `${id}M`, 'aria-label': 'Mes' },
    h('option', { value: '', text: 'Mes' }),
    ...U.MONTHS_LONG.map((m, i) => h('option', { value: U.pad2(i + 1), text: cap(m), selected: U.pad2(i + 1) === im })));
  const yr = h('select', { class: 'acc-input birth__year', id: `${id}Y`, 'aria-label': 'Año' },
    h('option', { value: '', text: 'Año' }),
    ...Array.from({ length: 100 }, (_, i) => String(year - i)).map((y) => h('option', { value: y, text: y, selected: y === iy })));
  return {
    nodes: [
      h('label', { class: 'pin-label', for: `${id}M`, text: '¿Cuándo naciste?' }),
      h('div', { class: 'birth' }, month, yr),
      hint ? h('p', { class: 'acc-hint', text: SYNC.enabled() && BOARD.enabled()
        ? 'Para saber si puedes tener cuenta en línea y aparecer en el ranking global. Se queda en tu dispositivo.'
        : SYNC.enabled() ? 'Para saber si puedes tener cuenta en línea. Se queda en tu dispositivo.'
          : 'Solo para saber si puedes aparecer en el ranking global. Se queda en tu dispositivo.' }) : null,
    ],
    value: () => (month.value && yr.value ? `${yr.value}-${month.value}` : ''),
    focus: () => month.focus(),
    // (v5.0.0) Para mostrar la casilla del permiso del adulto (13 a 17 años) apenas se elige la fecha
    onChange: (fn) => { month.addEventListener('change', fn); yr.addEventListener('change', fn); },
  };
}

// ---------------------------------------------------------------------
// Unirse
// ---------------------------------------------------------------------
const profileFields = (username = state.account.username) => ({
  username, country: state.profile.country, avatar: state.profile.avatar, show: state.settings.leaderboardOn,
});
const inBoard = () => BOARD.isJoined() && BOARD.joinedName() === (state.account && state.account.username);

/**
 * (v4.3) ¿Por qué este dispositivo NO está sumando tus pomodoros en el ranking? '' = sí suma.
 * 'off' (sin ranking) · 'noaccount' · 'nobirth' · 'minor' · 'optout' (eligió no aparecer) ·
 * 'nosession' (la sesión de la cuenta en línea se cerró) · 'notjoined'.
 * (v4.5.1) 'mismatch' (la sesión es de OTRA cuenta con correo: los minutos iban allá) ·
 * 'relink' (la sesión de tu cuenta con correo se cerró en una cuenta de este equipo).
 */
export function boardBlocker() {
  if (!BOARD.enabled()) return 'off';
  const acc = state.account;
  if (!acc) return 'noaccount';
  if (!acc.online && !acc.birth) return 'nobirth';
  if (!BOARD.eligible(acc)) return 'minor';
  if (!state.settings.leaderboardOn) return 'optout';
  if (acc.online && !BOARD.hasAccountSession()) return 'nosession';
  if (acc.online && BOARD.sessionMismatch(acc.email)) return 'mismatch';
  if (!acc.online && BOARD.needsRelink()) return 'relink';
  if (!inBoard()) return 'notjoined';
  return '';
}

/** Cambia el nombre de usuario en este dispositivo (cuenta, perfil y "mantener sesión"). */
export function applyRename(username) {
  mutate((s) => { s.profile.nick = username; if (s.account) s.account.username = username; });
  const kept = store.loadRemember();
  if (kept) store.saveRemember({ ...kept, u: username.toLowerCase() });
}

/**
 * Se une al ranking (o actualiza el nombre) si la cuenta puede y quiere aparecer.
 * interactive = si el nombre está ocupado, abre la ventana para elegir otro.
 */
export async function ensureJoined({ interactive = false, welcome = false } = {}) {
  if (!BOARD.eligible(state.account) || !state.settings.leaderboardOn) return null;
  // (v4.3) Una cuenta en línea sin su sesión no se une con una sesión anónima nueva: antes eso
  // hacía que el servidor dijera "ese nombre ya está ocupado" (por la misma persona)
  if (state.account.online && !BOARD.hasAccountSession()) return { ok: false, kind: 'nosession' };
  // (v4.5.1) Con la sesión de otra cuenta no se une (se arregla al volver a entrar: cloud-ui.js)
  if (state.account.online && BOARD.sessionMismatch(state.account.email)) return { ok: false, kind: 'mismatch' };
  // (v4.5.1) La sesión de tu cuenta con correo se cerró: antes se creaba una anónima y aparecías
  // como otra persona con tu nombre "ocupado". Ahora se pide volver a conectarla.
  if (!state.account.online && BOARD.needsRelink()) {
    if (interactive && !store.tab.get('relink_asked')) { store.tab.set('relink_asked', '1'); return relinkFlow(); }
    return { ok: false, kind: 'relink' };
  }
  if (inBoard()) return { ok: true };
  const r = await BOARD.join(profileFields(), { create: !state.account.online });
  if (r.ok) {
    if (!BOARD.load().noticed) {
      BOARD.markNoticed();
      if (!welcome) toast(t('Apareces en el ranking global como {name}. Puedes salir en Ajustes.', { name: state.account.username }), 'good', { ms: 6500 });
    }
    changed();
    return r;
  }
  if (interactive && ['name_taken', 'name_invalid', 'name_blocked'].includes(r.kind)) return nameTakenFlow(r.kind);
  return r;
}

/** "¡Llegó el ranking global!": para cuentas sin fecha de nacimiento (o desde el botón "Unirme"). */
export async function joinDialog() {
  if (!BOARD.enabled() || !state.account) return null;
  const b = birthField('joinBirth', state.account.birth || '');
  const err = h('p', { class: 'form-error', role: 'alert' });
  let birth = '';
  const res = await openDialog({
    title: '¡Llegó el ranking global!',
    className: 'dlg--board dlg--join',
    body: [
      h('div', { class: 'join-art', 'aria-hidden': 'true' }, companion('pinguino', { size: 120 })),
      h('p', { class: 'dlg__text', text: 'Compite con estudiantes de todo el mundo por los minutos de estudio de la semana y de la temporada.' }),
      h('ul', { class: 'board-facts' },
        h('li', { text: t('Apareces con tu nombre de usuario ({name}), tu país y tu animal. Tu foto nunca se sube.', { name: state.account.username }) }),
        h('li', { text: t('Solo cuentan los pomodoros que empiezas con internet, hasta {cap} al día.', { cap: U.formatMinutes(BOARD.capMin()) }) }),
      ),
      h('p', { class: 'join-chips' }, ['Semanal', 'Por temporada', 'Puedes salir en Ajustes'].map((x) => h('span', { class: 'join-chip', text: x }))),
      ...b.nodes, err,
    ],
    actions: [
      { label: 'Ahora no', value: 'later' },
      { label: 'Unirme', value: 'ok', variant: 'btn--gold', primary: true, validate: () => {
        birth = b.value();
        if (!birth) { err.textContent = tr('Elige el mes y el año.'); b.focus(); return false; }
        return true;
      } },
    ],
    onOpen: b.focus,
  });
  BOARD.markAsked();
  if (res !== 'ok') return null;
  mutate((s) => { s.account.birth = birth; s.settings.leaderboardOn = true; });
  if (!BOARD.oldEnough(birth)) {
    toast('El ranking global es para mayores de 13 años. Tus minutos siguen contando en tu progreso.', 'info', { ms: 6500 });
    changed();
    return null;
  }
  const r = await ensureJoined({ interactive: true, welcome: true });
  if (r && !r.ok && r.kind && !r.kind.startsWith('name')) toast(errorText(r.kind), 'warn', { ms: 6000 });
  changed();
  if (r && r.ok) await joinedDialog();
  return r;
}

/** AV-ranking-bienvenida: ya apareces; el botón lleva a la tabla. */
export async function joinedDialog() {
  const go = await openDialog({
    title: '¡Ya estás en el ranking!',
    body: [h('p', { class: 'dlg__text', text: 'Cada minuto que estudias suma en la semana y en la temporada.' })],
    actions: [{ label: 'Ver el ranking', value: 'ok', variant: 'btn--gold', primary: true }],
  });
  if (go === 'ok') location.hash = '#/ranking';
}

/** El nombre ya está en el ranking (o no está permitido): elegir otro o recuperarlo. */
async function nameTakenFlow(kind) {
  const current = state.account.username;
  const online = !!state.account.online; // ya entró con su correo: "recuperarlo con tu correo" no ayuda
  const name = h('input', { type: 'text', class: 'acc-input', id: 'boardName', maxlength: '20', autocomplete: 'username', autocapitalize: 'off', spellcheck: 'false', value: '' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  let chosen = '';
  const res = await openDialog({
    className: 'dlg--board',
    title: kind === 'name_taken' ? 'Ese nombre ya está en el ranking' : 'Elige otro nombre para el ranking',
    body: [
      h('p', { class: 'dlg__text', text: kind !== 'name_taken'
        ? t('El nombre {name} no está permitido en el ranking global. Elige otro: también cambiará en tu cuenta.', { name: current })
        // (v4.3) Con cuenta en línea, casi siempre es su propio nombre guardado en otra sesión
        : online ? t('El nombre {name} está guardado en el ranking con otra sesión: casi siempre, la de otro equipo donde usas FrostPom sin haber tocado «Conectar». Si es tuyo, abre FrostPom en ese equipo y ve a Ajustes → Tu cuenta → Conectar con este mismo correo: tu nombre y tus minutos pasan solos a tu cuenta. Si no puedes, escríbenos a {mail}. Mientras tanto, puedes elegir otro nombre.', { name: current, mail: config.supportEmail })
          : t('Otra persona del ranking global ya se llama {name}. Elige otro nombre de usuario: también cambiará en tu cuenta.', { name: current }) }),
      h('label', { class: 'pin-label', for: 'boardName', text: 'Nuevo nombre de usuario' }), name,
      h('p', { class: 'acc-hint', text: '3 a 20 caracteres: letras, números, punto o guion bajo.' }),
      err,
      kind === 'name_taken' && CLOUD.isConfigured() && !online
        ? h('p', { class: 'dlg__note' }, h('button', { type: 'button', class: 'link-btn', id: 'boardClaim', onclick: () => dlg.close('claim') }, '¿Es tuyo, de otro equipo? Recupéralo con tu correo'))
        : null,
    ],
    actions: [
      { label: 'Ahora no', value: 'later' },
      { label: 'Usar este nombre', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
        const c = checkUsername(name.value);
        if (!c.ok) { err.textContent = c.reason; name.focus(); return false; }
        err.textContent = tr('Conectando…');
        const r = await BOARD.join(profileFields(c.value));
        if (!r.ok) { err.textContent = errorText(r.kind); name.focus(); return false; }
        chosen = c.value;
        return true;
      } },
    ],
    onOpen: () => name.focus(),
  });
  if (res === 'claim') {
    const ok = await claimFlow();
    return ok ? ensureJoined({ interactive: true }) : nameTakenFlow(kind);
  }
  if (res !== 'ok' || !chosen) return { ok: false, kind };
  applyRename(chosen);
  BOARD.markNoticed();
  toast(t('Listo: ahora eres {name} y ya apareces en el ranking global.', { name: chosen }), 'good', { ms: 6000 });
  changed();
  return { ok: true };
}

/**
 * (v4.5.1) La sesión de tu cuenta con correo se cerró en este equipo (por ejemplo, cambiaste o
 * recuperaste la contraseña en otro equipo) y esta cuenta todavía es solo de este equipo. Lo mejor:
 * conectarla (también guarda el progreso en línea); si no puede (menor de 13), con un código.
 */
export async function relinkFlow() {
  const acc = state.account;
  if (!acc) return { ok: false, kind: 'relink' };
  const canOnline = SYNC.enabled() && (!acc.birth || BOARD.oldEnough(acc.birth));
  const res = await openDialog({
    className: 'dlg--board',
    title: 'Vuelve a conectar tu lugar en el ranking',
    body: [
      h('p', { class: 'dlg__text', text: acc.email
        ? t('Tu lugar en el ranking ({name}) está guardado en tu cuenta con correo ({mail}), y su sesión se cerró en este equipo (por ejemplo, porque cambiaste o recuperaste la contraseña en otro equipo). Mientras tanto, tus pomodoros no suman en el ranking.', { name: acc.username, mail: CLOUD.maskEmail(acc.email) })
        : t('Tu lugar en el ranking ({name}) está guardado en una cuenta con correo, y su sesión se cerró en este equipo. Mientras tanto, tus pomodoros no suman en el ranking.', { name: acc.username }) }),
      canOnline ? h('p', { class: 'dlg__text', text: 'Conecta tu cuenta con tu correo y tu contraseña: así vuelves a sumar y tu progreso queda guardado para entrar desde cualquier equipo.' }) : null,
    ],
    actions: [
      { label: 'Ahora no', value: 'later' },
      canOnline
        ? { label: 'Conectar mi cuenta', value: 'connect', variant: 'btn--gold', primary: true }
        : { label: 'Recibir un código', value: 'claim', variant: 'btn--gold', primary: true },
    ],
  });
  if (res === 'connect') {
    await connectFlow();
    changed();
    return BOARD.needsRelink() ? { ok: false, kind: 'relink' } : { ok: true };
  }
  if (res === 'claim' && await claimFlow()) return ensureJoined({ interactive: true });
  changed();
  return { ok: false, kind: 'relink' };
}

/** Recuperar tu lugar con el correo (código de Supabase, el mismo de "¿Olvidaste la contraseña?"). */
async function claimFlow() {
  if (!BOARD.canLinkEmail(state.account)) return false; // menores de 13: nunca se pide un código
  const mail = h('input', { type: 'email', class: 'acc-input', id: 'claimMail', maxlength: '254', autocomplete: 'email', autocapitalize: 'off', spellcheck: 'false', inputmode: 'email', value: (state.account && state.account.email) || '' });
  const err1 = h('p', { class: 'form-error', role: 'alert' });
  let email = '';
  const step1 = await openDialog({
    className: 'dlg--board',
    title: 'Recupera tu lugar',
    body: [
      h('p', { class: 'dlg__text', text: 'Escribe el correo de recuperación que usaste en tu otro equipo. Te enviaremos un código.' }),
      h('label', { class: 'pin-label', for: 'claimMail', text: 'Correo' }), mail, err1,
    ],
    actions: [
      { label: 'Volver', value: 'back' },
      { label: 'Enviarme el código', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
        email = CLOUD.cleanEmail(mail.value);
        if (!email) { err1.textContent = tr('Revisa el correo: parece que está mal escrito.'); return false; }
        err1.textContent = tr('Enviando…');
        try { await CLOUD.sendRecoveryCode(email); return true; } catch (x) { err1.textContent = CLOUD.errorText(x); return false; }
      } },
    ],
    onOpen: () => { mail.focus(); CLOUD.warmAuth(1); }, // (v4.5.2) lo pediste tú: se prepara ya
  });
  if (step1 !== 'ok') return false;
  const code = h('input', { type: 'text', class: 'acc-input acc-input--code', id: 'claimCode', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '10', spellcheck: 'false', placeholder: '123456' });
  const err2 = h('p', { class: 'form-error', role: 'alert' });
  const step2 = await openDialog({
    className: 'dlg--board',
    title: 'Revisa tu correo',
    body: [
      h('p', { class: 'dlg__text', text: t('Enviamos un código a {mail}. Si no aparece, mira en spam.', { mail: CLOUD.maskEmail(email) }) }),
      h('label', { class: 'pin-label', for: 'claimCode', text: 'Código' }), code, err2,
    ],
    actions: [
      { label: 'Cancelar', value: 'back' },
      { label: 'Recuperar', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
        err2.textContent = tr('Conectando…');
        try {
          const session = await CLOUD.verifyRecoveryCode(email, code.value, { keep: true });
          const r = await BOARD.adoptSession(session);
          if (!r.ok) { err2.textContent = r.kind === 'already' ? tr('Tu ranking ya está conectado con otro correo.') : errorText(r.kind); return false; }
          return true;
        } catch (x) { err2.textContent = CLOUD.errorText(x); return false; }
      } },
    ],
    onOpen: () => code.focus(),
  });
  if (step2 !== 'ok') return false;
  if (state.account && !state.account.email) mutate((s) => { s.account.email = email; s.account.emailLinked = true; });
  return true;
}

/** Al agregar el correo o recuperar la contraseña: el lugar en el ranking pasa a esa cuenta. */
export function adoptEmailSession(session) {
  if (!BOARD.enabled() || !session || typeof session !== 'object') return;
  BOARD.adoptSession(session).then((r) => {
    if (r.ok) ensureJoined().then(changed);
  }).catch(() => {});
}

// ---------------------------------------------------------------------
// Al abrir la app y al volver a tener internet
// ---------------------------------------------------------------------
let bound = false;
export async function bootBoard() {
  if (!BOARD.enabled() || !state.account) return;
  if (!bound) {
    bound = true;
    window.addEventListener('online', () => {
      BOARD.flush().catch(() => {});
      if (state.account && BOARD.eligible(state.account) && state.settings.leaderboardOn && !inBoard()) ensureJoined().catch(() => {});
    });
  }
  // (v4.5.1) ¿La sesión del ranking sigue viva? Si se cerró en otro equipo (por ejemplo, cambiaste
  // la contraseña allá), se nota ahora al abrir y se explica, en vez de esperar al próximo pomodoro
  if (BOARD.load().refresh && navigator.onLine !== false) await BOARD.authToken().catch(() => '');
  BOARD.flush().catch(() => {});
  if (!state.account.birth && !state.account.online) { // una cuenta en línea ya es de 13+
    if (!BOARD.load().asked) await joinDialog();
    return;
  }
  if (!BOARD.eligible(state.account)) return;
  if (state.settings.leaderboardOn) await ensureJoined({ interactive: true });
  else if (BOARD.isJoined()) BOARD.setVisible(false).catch(() => {}); // por si salió sin internet
}

// ---------------------------------------------------------------------
// El temporizador avisa aquí
// ---------------------------------------------------------------------
let warnedDay = '';
let warnedSession = false;

/** Empezó un bloque de estudio. */
export function onStudyStart(st) {
  const why = boardBlocker();
  if (why) {
    // (v4.3) Queda escrito en F12 (Consola) por qué no cuenta, para poder revisarlo
    if (!['off', 'noaccount', 'optout', 'minor', 'nobirth'].includes(why)) console.info(`[FrostPom] Este pomodoro no suma en el ranking global (${why}).`);
    if (['nosession', 'mismatch', 'relink'].includes(why) && !warnedSession) {
      warnedSession = true;
      toast(why === 'relink'
        ? 'Tu lugar en el ranking necesita que vuelvas a conectar tu cuenta: este pomodoro no sumará allí. Ve a Ajustes → Tu cuenta.'
        : why === 'mismatch'
          ? 'Este equipo está guardando en otra cuenta: este pomodoro no sumará en tu ranking. Vuelve a entrar en Ajustes → Tu cuenta.'
          : 'Tu sesión en línea se cerró: este pomodoro no sumará en el ranking. Vuelve a entrar en Ajustes → Tu cuenta.', 'warn', { ms: 8000 });
    }
    if (['nosession', 'mismatch', 'relink', 'notjoined'].includes(why)) BOARD.noteIssue(why);
    return Promise.resolve(null);
  }
  // (v4.5) Devuelve el resultado: con { ok, id } el reloj en vivo lleva el número a tus otros aparatos
  return BOARD.startSession(st.sessionStartMs, st.durationSec).then((r) => {
    if (r.ok || warnedDay === U.dateKey(new Date())) return r;
    warnedDay = U.dateKey(new Date());
    if (r.kind === 'offline') toast('Sin conexión: este pomodoro no sumará en el ranking global, pero sí en tu progreso.', 'info', { ms: 6000 });
    else if (r.kind === 'rate') toast('Empezaste muchos pomodoros seguidos: este no sumará en el ranking, pero sí en tu progreso.', 'info', { ms: 7000 });
    else toast('No pudimos avisarle al ranking que empezaste: este pomodoro no sumará allí, pero sí en tu progreso.', 'info', { ms: 7000 });
    changed();
    return r;
  }).catch(() => null);
}

/** Se guardó un bloque de estudio. */
export function onStudyRecorded(rec) {
  if (!BOARD.enabled() || rec.mode !== 'study') return;
  BOARD.finishSession(rec.sessionStartMs, rec.actualSec, state.progress.xp, rec.rank || '').then(changed).catch(() => {});
}

/** Se saltó o reinició el bloque. (v4.5) rank = su número del ranking (si lo trajo el reloj en vivo). */
export function onStudyDropped(startMs, rank = '') {
  if (BOARD.enabled()) BOARD.dropSession(startMs, rank || '');
}

// ---------------------------------------------------------------------
// Ajustes
// ---------------------------------------------------------------------
/** Interruptor "Aparecer en el ranking". */
export async function onBoardToggle(on) {
  if (!BOARD.enabled() || !state.account) return;
  if (on) {
    if (!state.account.birth && !state.account.online) { await joinDialog(); return; }
    if (!BOARD.eligible(state.account)) {
      toast('El ranking global es para mayores de 13 años. Tus minutos siguen contando en tu progreso.', 'info', { ms: 6500 });
      return;
    }
    const r = BOARD.isJoined() ? await BOARD.setVisible(true) : await ensureJoined({ interactive: true });
    if (r && !r.ok && r.kind === 'offline') toast('Sin conexión: volverás a aparecer cuando estés en línea.', 'info');
    else if (r && r.ok) toast('Volviste a aparecer en el ranking global.', 'good');
    changed();
    return;
  }
  if (!BOARD.isJoined()) { changed(); return; }
  // Salir del ranking, en palabras simples: ¿también borrar los minutos?
  const wipe = h('input', { type: 'checkbox', id: 'boardWipe' });
  const res = await openDialog({
    className: 'dlg--board',
    title: '¿Dejar el ranking?',
    body: [
      h('p', { class: 'dlg__text', text: 'Tu nombre ya no se verá en el ranking global y tus pomodoros dejarán de enviarse. Tu progreso no cambia.' }),
      h('label', { class: 'check-row', for: 'boardWipe' }, wipe, h('span', { text: 'Borrar también mis minutos del ranking (no se puede deshacer)' })),
    ],
    actions: [
      { label: 'Cancelar', value: 'cancel' },
      { label: 'Dejar el ranking', value: 'ok', variant: 'btn--coral', primary: true },
    ],
  });
  if (res !== 'ok') {
    mutate((s) => { s.settings.leaderboardOn = true; }); // se queda como estaba
    changed();
    return;
  }
  if (wipe.checked) {
    try {
      await BOARD.deleteData();
      toast('Listo: ya no apareces en el ranking y borramos tus minutos.', 'good');
    } catch (e) {
      toast(errorText(e.kind), 'warn');
    }
  } else {
    const r = await BOARD.setVisible(false);
    toast(r.ok ? 'Ya no apareces en el ranking global.' : 'Sin conexión: dejarás de aparecer cuando vuelvas a estar en línea.', r.ok ? 'good' : 'info');
  }
  changed();
}

/** Al eliminar la cuenta: también se borra lo del servidor (si no hay internet, se olvida aquí). */
export async function deleteBoardOnAccountDelete() {
  if (!BOARD.enabled() || !BOARD.load().refresh) return;
  try {
    await Promise.race([BOARD.deleteData(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000))]);
  } catch {
    BOARD.forget();
  }
}
