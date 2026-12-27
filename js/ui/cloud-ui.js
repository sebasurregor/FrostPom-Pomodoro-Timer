/*
 * FrostPom — cuentas en línea (v4.0): ventanas y sincronización. La lógica de guardar y traer
 * el progreso está en js/sync.js; la sesión de Supabase la guarda js/board.js.
 *
 *  - "Inicia sesión" (desde la pantalla de crear cuenta, con la flecha para volver): correo y
 *    contraseña → se trae el progreso de la cuenta.
 *  - "Conecta tu cuenta" (Ajustes): para quien ya tenía cuenta en este equipo.
 *  - Mientras usas la app, cada cambio se sube unos segundos después.
 *  - "Cerrar sesión": el progreso queda en tu cuenta y vuelves a "Inicia sesión" (no hace falta
 *    borrar nada). La foto se queda guardada en este equipo para cuando vuelvas.
 *  - Las cuentas de menores de 13 años viven solo en su dispositivo.
 *  - (v5.3.0) Con "Confirm email" encendido en Supabase, al crear o conectar una cuenta con correo
 *    llega un código: la cuenta queda lista cuando la persona lo escribe (verifyEmailFlow).
 */
import * as SEC from '../security.js';
import * as CLOUD from '../cloud.js';
import * as BOARD from '../board.js';
import * as SYNC from '../sync.js';
import { checkUsername, checkUsernameFormat, makeNickname } from '../identity.js';
import { defaultState } from '../storage.js';
import { codeBoxes } from './code-boxes.js';
import { $, h } from './dom.js';
import { toast, openDialog, confirmDialog, dlg, gateArt, gateHello, gateNotice } from './feedback.js';
import { codeStep, passwordStep, readyStep } from './recover.js';
import * as G from '../game.js';
import { penguin } from './companions.js';
import { birthField, ensureJoined } from './board-ui.js';
import { settleClaims } from './live.js';
import { markUnlocked, rememberDevice, forgetDevice, keepSignedInField, newPasswordError, verifyWithGuard } from './account.js';
import { oauthButtons, startOAuth, failText as oauthFailText, providerLabel, setOAuthNotice, takeOAuthNotice } from './oauth-ui.js';
import { state, store, mutate, replaceState, today } from './context.js';
import { t, tr, locale } from '../i18n.js';
import { guardianField, GUARDIAN_MISSING } from './guardian.js';
import * as U from '../util.js';

/** ¿Esta cuenta guarda su progreso en línea? */
export const isOnline = () => SYNC.enabled() && !!state.account && state.account.online === true;
/**
 * (v4.5.1) ¿La sesión de este equipo es la de TU cuenta en línea? No basta con que sea "con correo":
 * si es de OTRO correo (por ejemplo, el de recuperación de una versión vieja), el progreso se estaba
 * guardando en esa otra cuenta y en tu celular aparecía vacío.
 */
export const sessionOk = () => BOARD.hasAccountSession() && !BOARD.sessionMismatch(state.account && state.account.email);
/** ¿Puede tener cuenta en línea? (13+ o fecha aún desconocida) */
const canBeOnline = () => SYNC.enabled() && !!state.account && (!state.account.birth || BOARD.oldEnough(state.account.birth));

const errText = (e, when = '') => (e && e.kind === 'notready' ? tr('Las cuentas en línea todavía no están disponibles.') : CLOUD.errorText(e, { when }));
const hours = (s) => {
  const h1 = Math.round(((s && s.progress && s.progress.totals && s.progress.totals.studySec) || 0) / 360) / 10;
  return t('{n} h estudiadas', { n: h1.toLocaleString() });
};

// ---------------------------------------------------------------------
// Crear la cuenta en línea (lo usa el registro, en account.js)
// ---------------------------------------------------------------------
let triedNow = false; // ya se intentó crear la cuenta en línea al abrir esta vez: no se vuelve a preguntar enseguida
export async function createOnline(email, password) {
  try {
    return { ok: true, session: await CLOUD.signUp(email, password) };
  } catch (e) {
    triedNow = true;
    if (e.kind === 'confirm' || e.kind === 'exists') markCodeSent(email); // (v5.3.0) llegó un código al correo
    // (v6.0.0, auditoría X01) Si el correo ya tenía cuenta se ve exactamente lo mismo que con uno nuevo: así
    // nadie puede averiguar aquí si otra persona usa FrostPom. A quien sí es el dueño, la ventana del código
    // le dice que inicie sesión.
    if (e.kind === 'exists') return { ok: false, kind: 'confirm' };
    // (v5.3.0) Volvió del código para corregir algo y tocó "Crear cuenta" otra vez antes de 60 s:
    // Supabase no envía otro correo todavía, pero el código de hace un momento sigue sirviendo.
    if (e.kind === 'rate' && codeSentRecently(email)) return { ok: false, kind: 'confirm' };
    return { ok: false, kind: e.kind || 'server' };
  }
}

// ---------------------------------------------------------------------
// (v5.3.0) Confirmar el correo con el código que llega al crear la cuenta
// ---------------------------------------------------------------------
const RESEND_WAIT_MS = 60_000; // Supabase no envía otro correo a la misma dirección antes de 60 s
const codeSentAt = new Map();  // correo → cuándo se envió su último código (en esta pestaña)
export function markCodeSent(email) { codeSentAt.set(CLOUD.cleanEmail(email), Date.now()); }
/** ¿Se envió un código a este correo hace poco (sigue sirviendo)? */
export function codeSentRecently(email) {
  return Date.now() - (codeSentAt.get(CLOUD.cleanEmail(email)) || 0) < 10 * 60_000;
}

/**
 * La ventana "Revisa tu correo": pide el código de 6 dígitos que Supabase envió a `email` y con él
 * confirma la cuenta. Después deja `password` como contraseña en línea: si alguien había empezado
 * a crear una cuenta con ese correo (sin confirmarla), Supabase conserva la contraseña de ese
 * primer intento, y la que vale es la de quien demostró que el correo es suyo.
 * Devuelve la sesión, o null si la persona tocó volver (por ejemplo, para corregir el correo).
 *
 * (v6.0.0) isNew = se acaba de pedir la cuenta: explica qué pasa si ese correo ya tenía una. onSignIn = además,
 * el botón «Inicia sesión» (la ventana se cierra y se llama). owned = el correo ya tiene cuenta y se le envió
 * un código para entrar (connectFlow): la ventana es idéntica, solo cambia cómo se comprueba.
 */
export async function verifyEmailFlow(email, password, { intro = '', isNew = false, onSignIn = null, owned = false } = {}) {
  const code = h('input', { type: 'text', class: 'acc-input acc-input--code', id: 'veCode', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '10', spellcheck: 'false' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  const resend = h('button', { type: 'button', class: 'link-btn', id: 'veResend' }, 'Reenviar el código');
  const key = CLOUD.cleanEmail(email);
  let session = null;
  let timer = 0;
  // El botón de reenviar espera los 60 s de Supabase y dice cuántos faltan
  const tick = () => {
    const left = Math.ceil((RESEND_WAIT_MS - (Date.now() - (codeSentAt.get(key) || 0))) / 1000);
    if (left > 0) {
      resend.disabled = true;
      resend.classList.add('is-waiting');
      resend.textContent = t('Reenviar en {time}', { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` });
    } else {
      resend.disabled = false;
      resend.classList.remove('is-waiting');
      resend.textContent = tr('Reenviar el código');
      clearInterval(timer);
      timer = 0;
    }
  };
  const startTick = () => { clearInterval(timer); tick(); timer = setInterval(tick, 1000); };
  resend.addEventListener('click', async () => {
    if (resend.disabled) return;
    resend.disabled = true;
    err.textContent = tr('Enviando…');
    try {
      await (owned ? CLOUD.sendRecoveryCode(email) : CLOUD.resendSignupCode(email));
      markCodeSent(email);
      err.textContent = tr('Te enviamos un código nuevo. Usa el del último correo.');
    } catch (x) {
      err.textContent = errText(x);
      if (x.kind === 'rate') markCodeSent(email); // Supabase pide esperar: el contador vuelve a empezar
    }
    startTick();
  });
  // (v6.0.0) AV-codigo: la tarjeta dorada con las 6 cajitas; al llenarlas se confirma sola
  const boxes = codeBoxes(code, { onFull: () => { const b = $('[data-primary]', dlg); if (b) b.click(); } });
  const res = await openDialog({
    className: 'dlg--onb dlg--gate dlg--verify',
    dismissable: false,
    back: 'back',
    kicker: 'Te enviamos un código',
    title: 'Revisa tu correo',
    art: gateArt('gold', penguin('amor', { size: 112 })),
    body: [
      intro ? h('p', { class: 'dlg__text', text: intro }) : null,
      h('form', { class: 'pin-form code-card', onsubmit: (e) => { e.preventDefault(); $('[data-primary]', dlg).click(); } },
        h('label', { class: 'pin-label code-card__label', for: 'veCode' }, tr('Código de 6 dígitos enviado a'), ' ', h('b', { text: CLOUD.maskEmail(email) })),
        boxes,
        h('p', { class: 'code-card__hint', text: 'Pega el código o escríbelo; avanzamos solos al llenarlo' }),
        err,
        h('button', { type: 'submit', hidden: true, tabindex: '-1' })),
    ],
    footer: [
      h('div', { class: 'gate-row' }, resend, h('button', { type: 'button', class: 'link-btn', id: 'veBack', onclick: () => dlg.close('back') }, 'Cambiar correo')),
      h('p', { class: 'gate-info' }, h('span', { class: 'gate-info__icon', 'aria-hidden': 'true', text: 'i' }), tr('¿No llega? Revisa las carpetas de spam o promociones. El código vence a los pocos minutos.')),
      isNew ? h('p', { class: 'gate-links gate-links--have', id: 'veHave' }, h('span', { text: '¿Ya tenías cuenta con este correo? Entonces no llega ningún código.' }),
        onSignIn ? h('button', { type: 'button', class: 'link-btn', id: 'veSignIn', onclick: () => dlg.close('signin') }, 'Inicia sesión') : null) : null,
    ].filter(Boolean),
    actions: [{
      label: 'Confirmar', value: 'ok', variant: 'btn--gold btn--xl', primary: true,
      validate: async () => {
        if (!/^\d{6,10}$/.test(code.value.replace(/\s+/g, ''))) { err.textContent = tr('Escribe el código de 6 dígitos que te llegó.'); code.focus(); return false; }
        err.textContent = tr('Comprobando…');
        try {
          session = owned ? await CLOUD.verifyRecoveryCode(email, code.value, { keep: true }) : await CLOUD.verifySignupCode(email, code.value);
          if (!session || !session.access) throw Object.assign(new Error('server'), { kind: 'server' });
        } catch (x) {
          err.textContent = errText(x, x.kind === 'rate' ? 'login' : '');
          code.select();
          return false;
        }
        // El correo ya quedó confirmado. Si poner la contraseña falla (por ejemplo, se cortó el
        // internet justo ahora), se sigue igual: casi siempre ya era esa, y si no, "¿Olvidaste la
        // contraseña?" la arregla con otro código.
        if (!owned) try { await CLOUD.updatePassword(session.access, password); } catch (x) { console.warn('[FrostPom] contraseña en línea:', x && x.kind); }
        return true;
      },
    }],
    onOpen: () => { startTick(); code.focus(); },
  });
  clearInterval(timer);
  if (res === 'signin' && onSignIn) onSignIn();
  return res === 'ok' ? session : null;
}

/** Después de guardar la cuenta local: se guarda la sesión y se sube el progreso. */
export async function afterOnlineCreated(session) {
  if (!session) return;
  await BOARD.adoptSession(session, { takeover: true }); // si ya estaba en el ranking (cuenta anónima), su lugar pasa a esta cuenta
  SYNC.markDirty();
  await flush();
  ensureJoined().catch(() => {});
}

// ---------------------------------------------------------------------
// Iniciar sesión en un equipo nuevo
// ---------------------------------------------------------------------
/** Devuelve true si entró (y trajo el progreso) o false si tocó "volver". */
export async function signInFlow(prefill = '', { signedOut = false, notice = '' } = {}) {
  const mail = h('input', { type: 'email', class: 'acc-input', id: 'signMail', maxlength: '254', autocomplete: 'email', autocapitalize: 'off', spellcheck: 'false', inputmode: 'email', placeholder: 'tucorreo@ejemplo.com', value: prefill });
  const pass = h('input', { type: 'password', class: 'acc-input', id: 'signPass', maxlength: '64', autocomplete: 'current-password' });
  const keep = keepSignedInField('signKeep');
  const err = h('p', { class: 'form-error', role: 'alert' });
  // (v4.5.1) "El correo o la contraseña no coinciden" casi siempre era una cuenta que vive SOLO en el
  // computador (nunca se tocó "Conectar"): Supabase responde lo mismo en los dos casos, así que se
  // explica qué hacer en cada uno.
  const hint = h('div', { class: 'signin-hint', id: 'signHint', hidden: true },
    h('p', { text: '¿Creaste tu cuenta en otro equipo, por ejemplo en tu computador? Si allá nunca tocaste «Conectar», tu cuenta todavía vive solo en ese equipo.' }),
    h('p', { text: 'Ábrela allá y ve a Ajustes → Tu cuenta → Conectar. Después entra aquí con el mismo correo y la misma contraseña.' }));
  let session = null;
  let remote = null;
  let picked = '';
  let unconfirmed = false; // (v5.3.0) la cuenta existe, pero su correo nunca se confirmó con el código
  // (v4.5.2) Mientras escribes, se prepara la entrada: al tocar "Entrar" ya no se espera a Cloudflare
  CLOUD.warmOnInput([mail, pass], 1);
  const res = await openDialog({
    className: 'dlg--onb dlg--gate dlg--signin',
    dismissable: false,
    back: 'back',
    // (v6.0.0) AV-iniciar-sesion: «Qué bueno verte», el formulario en cristal y las otras formas de entrar debajo
    kicker: 'Qué bueno verte',
    title: 'Inicia sesión',
    art: gateArt('blue', penguin('saludo', { size: 120 })),
    footer: [
      // (v4.9.0) Entrar con Google, Microsoft, Discord… (los que estén encendidos en config)
      oauthButtons((id) => { picked = id; dlg.close('oauth'); }, { lead: 'o continúa con' }),
      h('p', { class: 'signin-switch' }, h('button', { type: 'button', class: 'link-btn', id: 'toCreate', onclick: () => dlg.close('back') }, '¿No tienes cuenta? Créala')),
    ],
    body: [
      notice !== 'connect-first' && !signedOut ? null : h('p', { class: 'dlg__text', text: notice === 'connect-first'
        ? 'Primero conecta tu cuenta en el equipo donde la creaste (Ajustes → Tu cuenta → Conectar). Después entra aquí con tu correo y tu contraseña: tu progreso llega contigo.'
        : 'Cerraste sesión. Tu progreso sigue guardado en tu cuenta: entra cuando quieras con tu correo y tu contraseña.' }),
      h('form', { class: 'pin-form', onsubmit: (e) => { e.preventDefault(); $('[data-primary]', dlg).click(); } },
        h('label', { class: 'pin-label', for: 'signMail', text: 'Correo' }), mail,
        h('label', { class: 'pin-label', for: 'signPass', text: 'Contraseña' }), pass, err, hint,
        keep.field,
        h('p', { class: 'pin-form__forgot' }, h('button', { type: 'button', class: 'link-btn', id: 'signForgot', onclick: () => dlg.close('forgot') }, '¿Olvidaste tu contraseña?')),
        h('button', { type: 'submit', hidden: true, tabindex: '-1' })),
    ],
    actions: [{
      label: 'Entrar', value: 'ok', variant: 'btn--gold btn--xl', primary: true,
      validate: async () => {
        hint.hidden = true;
        const e = CLOUD.cleanEmail(mail.value);
        if (!e) { err.textContent = tr('Revisa el correo: parece que está mal escrito.'); mail.focus(); return false; }
        if (!pass.value) { err.textContent = tr('Escribe tu contraseña.'); pass.focus(); return false; }
        err.textContent = tr('Conectando…');
        const t0 = Date.now();
        try {
          session = await CLOUD.signIn(e, pass.value);
          BOARD.forget(); // este equipo no tenía cuenta: empieza limpio
          await BOARD.adoptSession(session);
          err.textContent = tr('Trayendo tu progreso…'); // (v4.5.2) ya entró: se nota que avanza
          remote = await SYNC.pull();
          console.info(`[FrostPom] Entrar: ${Date.now() - t0} ms en total`);
          return true;
        } catch (x) {
          if (x.kind === 'unconfirmed') { unconfirmed = true; err.textContent = ''; return true; } // sigue con el código
          err.textContent = errText(x, 'login');
          hint.hidden = x.kind !== 'badlogin';
          pass.classList.toggle('is-bad', x.kind === 'badlogin');
          pass.value = '';
          return false;
        }
      },
    }],
    onOpen: () => {
      const n = takeOAuthNotice(); // (v4.9.0) por qué no se pudo entrar con Google…
      if (n) gateNotice(n);
      (prefill ? pass : mail).focus();
    },
  });
  if (res === 'forgot') return forgotOnlineFlow(CLOUD.cleanEmail(mail.value));
  if (res === 'oauth' && picked) {
    const r = await startOAuth(picked, { intent: 'signin', keep: keep.box.checked });
    if (r.ok && (await oauthEnter(r.session, r.pending))) return true;
    setOAuthNotice(oauthFailText(r)); // se dice dentro de "Inicia sesión"
    return signInFlow(prefill, { signedOut, notice });
  }
  // (v5.3.0) La cuenta existe pero su correo no se confirmó (por ejemplo, alguien empezó a crearla y no
  // escribió el código): se envía un código nuevo y, al escribirlo, se entra.
  if (res === 'ok' && unconfirmed) {
    const e = CLOUD.cleanEmail(mail.value);
    try {
      await CLOUD.resendSignupCode(e);
      markCodeSent(e);
    } catch (x) {
      if (x.kind !== 'rate') { toast(errText(x), 'warn', { ms: 6000 }); return signInFlow(e); }
      markCodeSent(e); // se envió uno hace menos de un minuto: ese sirve
    }
    const s = await verifyEmailFlow(e, pass.value, { intro: t('Tu correo todavía no está confirmado. Enviamos un código a {mail}: escríbelo para entrar.', { mail: CLOUD.maskEmail(e) }) });
    if (!s) return signInFlow(e);
    try {
      session = s;
      BOARD.forget();
      await BOARD.adoptSession(session);
      remote = await SYNC.pull();
    } catch (x) {
      toast(errText(x), 'warn', { ms: 6000 });
      return signInFlow(e);
    }
  }
  if (res !== 'ok' || !session) return false;
  if (!remote) {
    // (v4.5.1) Entró, pero la cuenta no tiene progreso guardado: ¿vive en otro equipo?
    const status = await accountStatus();
    const choice = await notOnlineYetDialog(CLOUD.cleanEmail(mail.value), status);
    if (choice !== 'here') {
      await CLOUD.signOut(session.access);
      BOARD.forget();
      return signInFlow(CLOUD.cleanEmail(mail.value), { notice: 'connect-first' });
    }
    return finishSignIn({ email: CLOUD.cleanEmail(mail.value), password: pass.value, remote, keep: keep.box.checked, suggest: status && status.name });
  }
  return finishSignIn({ email: CLOUD.cleanEmail(mail.value), password: pass.value, remote, keep: keep.box.checked });
}

/**
 * (v4.5.1) Lo que el servidor sabe de TU cuenta (con tu sesión): si tiene progreso guardado y tu
 * nombre y minutos en el ranking. null si no se pudo saber (por ejemplo, schema.sql viejo).
 */
async function accountStatus() {
  try {
    const rows = await BOARD.callServer('account_status', {});
    const r = Array.isArray(rows) ? rows[0] : rows;
    if (!r) return null;
    return { progress: r.has_progress === true, name: typeof r.board_name === 'string' ? r.board_name : '', minutes: Number(r.board_minutes) || 0 };
  } catch {
    return null;
  }
}

/**
 * (v4.5.1) La cuenta existe pero no tiene progreso en línea. Casi siempre es una cuenta que se creó
 * en otro equipo y allá nunca se conectó (o se conectó con otro correo): su progreso sigue allá.
 * Antes la app pedía "Elige tu nombre de usuario" y la persona empezaba de cero, con otro nombre.
 * Devuelve 'here' (empezar aquí) o 'other' (lo conecto en mi otro equipo).
 */
async function notOnlineYetDialog(email, status) {
  const name = status && status.name;
  return openDialog({
    className: 'dlg--onb dlg--gate',
    dismissable: false,
    title: 'Tu progreso todavía no está en línea',
    body: [
      h('p', { class: 'dlg__text', text: name
        ? t('Tu cuenta ({mail}) existe y en el ranking te llamas {name}, pero tu progreso todavía no está guardado en línea. Si estudiabas en otro equipo (por ejemplo, tu computador), tu progreso sigue allá:', { mail: CLOUD.maskEmail(email), name })
        : t('Tu cuenta ({mail}) todavía no tiene progreso guardado en línea. Si estudiabas en otro equipo (por ejemplo, tu computador), tu progreso sigue allá:', { mail: CLOUD.maskEmail(email) }) }),
      h('ol', { class: 'steps-list' },
        h('li', { text: 'Abre FrostPom en ese equipo.' }),
        h('li', { text: 'Ve a Ajustes → Tu cuenta → Conectar (o «Volver a entrar», si te lo pide).' }),
        h('li', { text: 'Vuelve aquí y entra con tu correo y tu contraseña.' })),
    ],
    actions: [
      { label: 'Empezar de cero aquí', value: 'here' },
      { label: 'Lo conecto en mi otro equipo', value: 'other', variant: 'btn--gold', primary: true },
    ],
  });
}

/** Con la sesión abierta: arma la cuenta de este equipo con el progreso de la nube. */
async function finishSignIn({ email, password, remote, keep, suggest = '', oauth = '' }) {
  // (v4.9.0) Con Google/Microsoft/Discord no hay contraseña de FrostPom: la cuenta de este equipo
  // guarda la huella de un secreto al azar que nadie conoce, y se abre otra vez con ese proveedor
  const rec = await SEC.hashPassword(oauth ? localSecret() : password);
  let next;
  // (v4.5.1) Solo se revisa la FORMA del nombre: si el filtro nuevo no lo permite, se pide otro
  // nombre después (antes, el progreso se descartaba y había que empezar de cero)
  if (remote && remote.data && remote.data.profile && checkUsernameFormat(remote.data.profile.nick).ok) {
    next = SYNC.restore(remote.data, null);
    SYNC.adopted(remote.version, remote.data);
  } else {
    // La cuenta existe pero todavía no tiene progreso guardado: se elige el nombre de usuario
    // (si ya estaba en el ranking, se propone ese nombre: es suyo)
    const username = await chooseNameFlow(suggest);
    next = defaultState();
    next.profile.nick = username;
    next.profile.avatar = makeNickname().avatar;
  }
  next.profile.onboarded = true;
  next.account = { username: next.profile.nick, ...rec, email, emailLinked: true, online: true, ...(oauth ? { oauth } : {}) };
  // Si esta cuenta cerró sesión antes en este equipo, su foto sigue aquí (nunca se sube)
  const id = BOARD.load().uid;
  const photo = id ? store.photoFor(id) : '';
  if (photo) { next.profile.photo = photo; store.dropPhoto(id); }
  replaceState(next);
  markUnlocked();
  if (keep) await rememberDevice(); else forgetDevice();
  SYNC.markDirty();
  flush();
  ensureJoined().catch(() => {});
  toast(remote ? t('¡Hola de nuevo, {name}! Trajimos tu progreso.', { name: next.profile.nick }) : t('¡Bienvenido, {name}!', { name: next.profile.nick }), 'good', { ms: 5000 });
  return true;
}

async function chooseNameFlow(suggest = '') {
  const name = h('input', { type: 'text', class: 'acc-input', id: 'signName', maxlength: '20', autocomplete: 'username', autocapitalize: 'off', spellcheck: 'false', value: checkUsername(suggest).ok ? suggest : '' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  let chosen = '';
  await openDialog({
    className: 'dlg--onb dlg--gate gate--center',
    dismissable: false,
    title: 'Elige tu nombre',
    sub: 'Tu cuenta todavía no tiene progreso guardado. Elige cómo te llamarás en FrostPom.',
    art: gateHello('¡Conectado!'),
    body: [h('div', { class: 'pin-form gate-card' },
      h('label', { class: 'pin-label', for: 'signName', text: 'Nombre de usuario' }), name,
      h('p', { class: 'acc-hint', text: '3 a 20 caracteres: letras, números, punto o guion bajo.' }), err)],
    actions: [{ label: 'Listo', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
      const c = checkUsername(name.value);
      if (!c.ok) { err.textContent = c.reason; return false; }
      if (BOARD.enabled() && (await BOARD.nameAvailable(c.value)) === false) { err.textContent = tr('Ese nombre ya lo usa otra persona en FrostPom. Prueba con otro.'); return false; }
      chosen = c.value;
      return true;
    } }],
    onOpen: () => name.focus(),
  });
  return chosen;
}

// ---------------------------------------------------------------------
// (v4.9.0) Después de entrar con Google, Microsoft, Discord… (js/ui/oauth-ui.js)
// ---------------------------------------------------------------------
/** Un secreto al azar para la cuenta de este equipo (nadie lo conoce ni lo necesita). */
function localSecret() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return `${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}Aa9`;
}

/**
 * Entró con un proveedor en un equipo SIN cuenta (al crear la cuenta o en "Inicia sesión"):
 * si la cuenta ya tiene progreso, se trae; si es nueva, se termina de crear (nombre y edad).
 * Devuelve true si quedó adentro; false si no (la app vuelve a la bienvenida).
 */
export async function oauthEnter(session, pending = {}) {
  // El que eligió la persona (Supabase dice el PRIMERO con el que se creó la cuenta: "email" si
  // antes se registró con correo y contraseña y ahora entra con Microsoft con el mismo correo)
  const provider = pending.provider || session.provider || '';
  if (!session.email) {
    // Sin correo no hay cuenta en línea posible (pasa con Microsoft si falta el permiso "email")
    await CLOUD.signOut(session.access);
    setOAuthNotice(t('{name} no compartió tu correo, y FrostPom lo necesita para guardar tu cuenta. Prueba con otra forma de entrar.', { name: providerLabel(provider) }));
    return false;
  }
  if (pending.intent === 'join') {
    // Desde "Crea tu cuenta": si este equipo ya sumaba en el ranking sin cuenta, su lugar pasa a esta
    await BOARD.adoptSession(session, { takeover: true });
  } else {
    BOARD.forget(); // "Inicia sesión": este equipo no tenía cuenta, empieza limpio
    await BOARD.adoptSession(session);
  }
  let remote = null;
  try { remote = await SYNC.pull(); } catch { remote = null; }
  if (remote && remote.data && remote.data.profile && checkUsernameFormat(remote.data.profile.nick).ok) {
    if (pending.intent === 'join' && !(await hasProgressDialog(provider, remote.data))) {
      await CLOUD.signOut(session.access);
      BOARD.forget();
      return false;
    }
    return finishSignIn({ email: session.email, remote, keep: pending.keep !== false, oauth: provider });
  }
  const status = await accountStatus();
  if (status && status.name) {
    // La cuenta existe (con ese correo) y tiene nombre en el ranking, pero su progreso vive en otro equipo
    const choice = await notOnlineYetDialog(session.email, status);
    if (choice !== 'here') {
      await CLOUD.signOut(session.access);
      BOARD.forget();
      return false;
    }
    return finishSignIn({ email: session.email, remote: null, keep: pending.keep !== false, suggest: status.name, oauth: provider });
  }
  return newOAuthAccount(session, { ...pending, provider });
}

/** (Aurora, AV-oauth-progreso) Iba a crear una cuenta, pero esa ya existe y tiene progreso: se dice antes de entrar. */
async function hasProgressDialog(provider, data) {
  const nick = data.profile.nick;
  const rank = G.rankForXp((data.progress && data.progress.xp) || 0).name;
  const r = await openDialog({
    className: 'dlg--onb dlg--gate gate--center',
    dismissable: false,
    title: 'Tu cuenta ya tiene progreso',
    sub: t('Esta cuenta de {name} ya está unida a {user} · {rank}. Entramos con ese progreso.', { name: providerLabel(provider), user: nick, rank }),
    art: gateHello('¡Te conozco!'),
    body: [h('div', { class: 'pin-form gate-card' })],
    footer: h('p', { class: 'signin-switch' }, h('button', { type: 'button', class: 'link-btn', onclick: () => dlg.close('other') }, 'Usar otra cuenta')),
    actions: [{ label: t('Entrar como {user}', { user: nick }), value: 'ok', variant: 'btn--gold', primary: true }],
  });
  return r === 'ok';
}

/** Cuenta nueva con un proveedor: nombre de usuario (anónimo) y, si falta, el mes y el año. */
async function newOAuthAccount(session, pending) {
  const suggest = makeNickname().nick;
  const name = h('input', { type: 'text', class: 'acc-input', id: 'oaName', maxlength: '20', autocomplete: 'username', autocapitalize: 'off', spellcheck: 'false', value: checkUsername(suggest).ok ? suggest : '' });
  const birth = pending.birth ? null : birthField('oaBirth', '', { hint: false });
  // (v5.0.0) 13 a 17 años: el permiso del adulto (si la fecha vino de la bienvenida, ya se pidió allí)
  const guardian = birth ? guardianField('oaGuardian') : null;
  if (guardian) birth.onChange(() => guardian.update(birth.value()));
  const err = h('p', { class: 'form-error', role: 'alert' });
  let chosen = null;
  const res = await openDialog({
    className: 'dlg--onb dlg--gate gate--center',
    dismissable: false,
    title: 'Elige tu nombre',
    sub: t('Conectaste tu cuenta de {name}. Ahora elige cómo te verán en FrostPom.', { name: providerLabel(pending.provider) }),
    art: gateHello('¡Conectado!'),
    footer: h('p', { class: 'signin-switch' }, h('button', { type: 'button', class: 'link-btn', onclick: () => dlg.close('cancel') }, 'Cancelar')),
    body: [h('div', { class: 'pin-form gate-card' },
      h('label', { class: 'pin-label', for: 'oaName', text: 'Nombre de usuario' }), name,
      h('p', { class: 'acc-hint', text: '3 a 20 caracteres: letras, números, punto o guion bajo.' }),
      birth ? birth.nodes : null,
      guardian ? guardian.node : null,
      err)],
    actions: [
      { label: 'Terminar de crear mi cuenta', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
        const c = checkUsername(name.value);
        if (!c.ok) { err.textContent = c.reason; name.focus(); return false; }
        const born = pending.birth || (birth ? birth.value() : '');
        if (!born) { err.textContent = tr('Elige el mes y el año en que naciste.'); return false; }
        if (!BOARD.oldEnough(born)) { chosen = { young: true }; return true; }
        if (guardian && !guardian.ok(born)) { err.textContent = tr(GUARDIAN_MISSING); guardian.focus(); return false; }
        err.textContent = tr('Comprobando…');
        if (BOARD.enabled() && (await BOARD.nameAvailable(c.value)) === false) { err.textContent = tr('Ese nombre ya lo usa otra persona en FrostPom. Prueba con otro.'); return false; }
        err.textContent = '';
        chosen = { username: c.value, born };
        return true;
      } },
    ],
    onOpen: () => name.select(),
  });
  if (res !== 'ok' || !chosen || chosen.young) {
    // Menor de 13 (o canceló): la cuenta que acaba de crear el proveedor se borra en el servidor
    try { await BOARD.callServer('delete_my_cloud_account', {}); } catch { await CLOUD.signOut(session.access); }
    BOARD.forget();
    if (chosen && chosen.young) setOAuthNotice(tr('Las cuentas en línea son desde los 13 años. Puedes crear una cuenta en este equipo con un nombre y una contraseña.'));
    return false;
  }
  const rec = await SEC.hashPassword(localSecret());
  mutate((s) => {
    s.profile.nick = chosen.username;
    if (!s.profile.avatar) s.profile.avatar = makeNickname().avatar;
    if (pending.country) s.profile.country = pending.country;
    s.profile.onboarded = true;
    s.account = { username: chosen.username, ...rec, email: session.email, emailLinked: true, online: true, birth: chosen.born, oauth: pending.provider };
  });
  markUnlocked();
  if (pending.keep !== false) await rememberDevice(); else forgetDevice();
  await afterOnlineCreated(session);
  toast(t('Cuenta creada. ¡Bienvenido, {name}!', { name: chosen.username }), 'good');
  return true;
}

/**
 * Volvió a entrar con su proveedor (para abrir la app o desde "Volver a entrar"): solo vale si es
 * la MISMA cuenta de este equipo. Devuelve true si quedó adentro.
 */
export async function oauthUnlock(session, { reconnect = false } = {}) {
  const acc = state.account;
  if (!acc || !session || CLOUD.cleanEmail(session.email) !== acc.email) {
    if (session) await CLOUD.signOut(session.access);
    toast(t('Esa cuenta no es la de este equipo ({mail}). Entra con la misma con la que la creaste.', { mail: CLOUD.maskEmail(acc ? acc.email : '') }), 'warn', { ms: 7000 });
    return false;
  }
  await BOARD.adoptSession(session, { takeover: true });
  if (reconnect) {
    await startOrResume();
    await ensureJoined().catch(() => null);
    BOARD.retryTransfer().catch(() => {});
    toast('Listo: tu progreso se vuelve a guardar en tu cuenta.', 'good');
    document.dispatchEvent(new CustomEvent('frostpom:cloud'));
    document.dispatchEvent(new CustomEvent('frostpom:board'));
  }
  return true;
}

/** "¿Olvidaste la contraseña?" en la pantalla de iniciar sesión: código al correo + contraseña nueva. */
async function forgotOnlineFlow(prefill = '') {
  const mail = h('input', { type: 'email', class: 'acc-input', id: 'fgMail', maxlength: '254', autocomplete: 'email', autocapitalize: 'off', spellcheck: 'false', inputmode: 'email', value: prefill });
  const err1 = h('p', { class: 'form-error', role: 'alert' });
  let email = '';
  const s1 = await openDialog({
    className: 'dlg--onb dlg--gate gate--center',
    dismissable: false,
    back: 'back',
    title: 'Recupera tu contraseña',
    sub: 'Escribe el correo de tu cuenta. Te enviaremos un código.',
    art: gateHello('Te ayudo'),
    footer: h('p', { class: 'signin-switch' }, h('button', { type: 'button', class: 'link-btn', onclick: () => dlg.close('back') }, 'Volver a iniciar sesión')),
    body: [
      h('form', { class: 'pin-form gate-card', onsubmit: (e) => { e.preventDefault(); $('[data-primary]', dlg).click(); } },
        h('label', { class: 'pin-label', for: 'fgMail', text: 'Correo' }), mail,
        h('p', { class: 'acc-hint', text: 'Usa el correo con el que te registraste.' }), err1,
        h('button', { type: 'submit', hidden: true, tabindex: '-1' })),
    ],
    actions: [{ label: 'Enviarme el código', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
      email = CLOUD.cleanEmail(mail.value);
      if (!email) { err1.textContent = tr('Revisa el correo: parece que está mal escrito.'); return false; }
      err1.textContent = tr('Enviando…');
      try { await CLOUD.sendRecoveryCode(email); return true; } catch (x) { err1.textContent = errText(x); return false; }
    } }],
    onOpen: () => { mail.focus(); CLOUD.warmAuth(1); }, // (v4.5.2) tocaste "¿Olvidaste la contraseña?": se prepara ya
  });
  if (s1 !== 'ok') return signInFlow(prefill);
  let remote = null;
  let status = null;
  // Paso 2: el código (js/ui/recover.js)
  const s2 = await codeStep({
    email, id: 'fgCode',
    // (v4.5.1) Si el correo no tiene cuenta en línea, Supabase no envía nada (y no lo dice, por privacidad)
    info: 'Si no llega en unos minutos, puede que ese correo todavía no tenga cuenta en línea: ábrela en el equipo donde la creaste y toca Ajustes → Tu cuenta → Conectar.',
    send: () => CLOUD.sendRecoveryCode(email),
    verify: async (code, err) => {
      const ses = await CLOUD.verifyRecoveryCode(email, code, { keep: true });
      if (!ses || typeof ses !== 'object') throw Object.assign(new Error('server'), { kind: 'server' });
      BOARD.forget();
      await BOARD.adoptSession(ses);
      err.textContent = tr('Trayendo tu progreso…');
      remote = await SYNC.pull();
      // (v4.5.1) Sin progreso en línea, la contraseña TODAVÍA no se cambia: cambiarla cerraría la
      // sesión de tu otro equipo (y allá el ranking dejaba de sumar). Primero se pregunta.
      if (!remote) status = await accountStatus();
      return ses;
    },
  });
  if (!s2) return signInFlow(email);
  const session = s2.value;
  const leave = async () => { await CLOUD.signOut(session.access); BOARD.forget(); }; // sin cambiar la contraseña: tu otro equipo sigue igual
  if (!remote) {
    const choice = await notOnlineYetDialog(email, status);
    if (choice !== 'here') {
      await leave();
      return signInFlow(email, { notice: 'connect-first' });
    }
  }
  // Paso 3: la contraseña nueva, y paso 4: «¡Contraseña lista!»
  const password = await passwordStep({
    who: (remote && remote.data && remote.data.profile && remote.data.profile.nick) || CLOUD.maskEmail(email), id: 'fgPass',
    check: (a, b) => newPasswordError(a, b, '\u0001'),
    save: (value) => CLOUD.updatePassword(session.access, value),
  });
  if (!password) { await leave(); return signInFlow(email); }
  await readyStep();
  return finishSignIn({ email, password, remote, keep: true, suggest: status && status.name });
}

// ---------------------------------------------------------------------
// Conectar una cuenta de este equipo (Ajustes)
// ---------------------------------------------------------------------
export async function connectFlow({ pending = false, prefill = '' } = {}) {
  if (!state.account || !SYNC.enabled() || isOnline()) return;
  if (state.account.birth && !BOARD.oldEnough(state.account.birth)) {
    toast('Las cuentas en línea son para mayores de 13 años. Tu progreso sigue guardado en este dispositivo.', 'info', { ms: 6500 });
    return;
  }
  const b = state.account.birth ? null : birthField('conBirth');
  // (v5.0.0) 13 a 17 años: el permiso del adulto (con la fecha guardada se ve desde el principio)
  const guardian = guardianField('conGuardian');
  guardian.update(state.account.birth || '');
  if (b) b.onChange(() => guardian.update(b.value()));
  const mail = h('input', { type: 'email', class: 'acc-input', id: 'conMail', maxlength: '254', autocomplete: 'email', autocapitalize: 'off', spellcheck: 'false', inputmode: 'email', value: prefill || state.account.email || '' });
  const pass = h('input', { type: 'password', class: 'acc-input', id: 'conPass', maxlength: '64', autocomplete: 'current-password' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  let email = '';
  let birth = state.account.birth || '';
  let session = null;
  let needsCode = false;
  let needsSignupCode = false; // (v5.3.0) cuenta nueva: falta el código que llegó al correo
  // (v4.5.2) Se prepara mientras escribes (hasta 2 llamadas: crear la cuenta y, si ya existía, entrar).
  // Nunca para menores de 13: sin la fecha elegida (o con menos de 13) no se prepara nada.
  CLOUD.warmOnInput([mail, pass], 2, () => (b ? !!b.value() && BOARD.oldEnough(b.value()) : true));
  const res = await openDialog({
    title: pending ? 'Termina de crear tu cuenta en línea' : 'Conecta tu cuenta',
    body: [
      h('p', { class: 'dlg__text', text: 'Con tu correo y tu contraseña podrás entrar desde cualquier equipo, y tu progreso (menos la foto) quedará guardado en tu cuenta.' }),
      b ? b.nodes : null,
      guardian.node,
      h('label', { class: 'pin-label', for: 'conMail', text: 'Correo' }), mail,
      h('label', { class: 'pin-label', for: 'conPass', text: 'Tu contraseña de FrostPom' }), pass, err,
    ],
    actions: [
      { label: 'Ahora no', value: 'cancel' },
      { label: 'Conectar', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
        if (b) {
          birth = b.value();
          if (!birth) { err.textContent = tr('Elige el mes y el año en que naciste.'); return false; }
          if (!BOARD.oldEnough(birth)) { err.textContent = tr('Las cuentas en línea son para mayores de 13 años.'); return false; }
        }
        if (!guardian.ok(birth)) { err.textContent = tr(GUARDIAN_MISSING); guardian.focus(); return false; }
        email = CLOUD.cleanEmail(mail.value);
        if (!email) { err.textContent = tr('Revisa el correo: parece que está mal escrito.'); mail.focus(); return false; }
        err.textContent = tr('Conectando…');
        const v = await verifyWithGuard(pass.value, { wrong: 'La contraseña no es correcta.' });
        if (!v.ok) { err.textContent = v.message; pass.value = ''; return false; }
        err.textContent = tr('Conectando…');
        try {
          session = await CLOUD.signUp(email, pass.value);
          return true;
        } catch (x) {
          // (v4.5.1) Una contraseña vieja que no cumple las reglas de las cuentas en línea
          if (x.kind === 'weak') { err.textContent = tr('Tu contraseña de FrostPom no cumple las reglas de las cuentas en línea. Cámbiala en Ajustes → Tu cuenta → Cambiar contraseña y vuelve a conectar.'); return false; }
          // (v5.3.0) Llegó un código al correo (o llegó hace un momento y sigue sirviendo): se pide en la ventana siguiente
          if (x.kind === 'confirm' || (x.kind === 'rate' && codeSentRecently(email))) {
            markCodeSent(email);
            needsSignupCode = true;
            return true;
          }
          if (x.kind !== 'exists') { err.textContent = errText(x); return false; }
        }
        // El correo ya tiene cuenta: si la contraseña es la misma, entra; si no, se confirma con un código.
        // (v6.0.0, X01) Con otra contraseña se ve igual que un correo nuevo: llega un código y la misma ventana.
        try {
          session = await CLOUD.signIn(email, pass.value);
        } catch (x) {
          if (x.kind !== 'badlogin') { err.textContent = errText(x, 'login'); return false; }
          try { await CLOUD.sendRecoveryCode(email); } catch (y) { if (y.kind !== 'rate') { err.textContent = errText(y); return false; } }
          markCodeSent(email);
          needsCode = true;
        }
        return true;
      } },
    ],
    onOpen: () => (b ? b.focus() : pass.focus()),
  });
  if (res !== 'ok') return;
  const password = pass.value;
  if (needsSignupCode || needsCode) {
    session = await verifyEmailFlow(email, password, { owned: needsCode, intro: t('Enviamos un código de 6 dígitos a {mail}. Escríbelo aquí para conectar tu cuenta.', { mail: CLOUD.maskEmail(email) }) });
    if (!session) return connectFlow({ pending, prefill: email }); // volvió: puede corregir el correo
  }
  if (needsCode) {
    // (v4.5.1) Antes, si esto fallaba, la cuenta quedaba "conectada" con OTRA contraseña en línea y
    // en el celular decía "El correo o la contraseña no coinciden". Ahora no se sigue sin lograrlo.
    const pw = await setOnlinePassword(session, password);
    if (!pw) { CLOUD.signOut(session.access); return; }
    if (pw.rec) mutate((s) => { Object.assign(s.account, pw.rec); }); // eligió otra: también aquí
  }
  await bindAccount(session, { email, birth });
  toast(t('¡Listo! Ya puedes entrar desde cualquier equipo con {mail}.', { mail: CLOUD.maskEmail(email) }), 'good', { ms: 6000 });
  document.dispatchEvent(new CustomEvent('frostpom:cloud'));
}

/**
 * (v4.5.1) Deja la cuenta de este equipo EN LÍNEA con la sesión de `session` (correo `email`):
 *  - la sesión del ranking y del progreso pasa a ser la de esa cuenta, y tu lugar en el ranking
 *    también (aunque estuviera en una sesión anónima o con otro correo de este equipo);
 *  - si la cuenta ya tenía progreso (de otro equipo), se elige con cuál seguir.
 * fromOther = este equipo guardaba en OTRA cuenta: su versión del progreso no sirve para esta.
 */
async function bindAccount(session, { email, birth = '', fromOther = false }) {
  await BOARD.adoptSession(session, { takeover: true });
  if (fromOther) SYNC.forget();
  let remote = null;
  try { remote = await SYNC.pull(); } catch { /* sin progreso o sin conexión: se sube el de aquí */ }
  let useRemote = false;
  if (remote && remote.data) {
    const pick = await openDialog({
      title: 'Tu cuenta ya tiene progreso',
      body: [h('p', { class: 'dlg__text', text: '¿Con cuál progreso quieres seguir? El otro se reemplaza.' })],
      actions: [
        { label: t('El de mi cuenta ({h})', { h: hours(remote.data) }), value: 'remote' },
        { label: t('El de este equipo ({h})', { h: hours(state) }), value: 'local', variant: 'btn--gold', primary: true },
      ],
      dismissable: false,
    });
    useRemote = pick === 'remote';
    SYNC.adopted(remote.version, remote.data);
  }
  mutate((s) => {
    s.account.email = email;
    s.account.emailLinked = true;
    s.account.online = true;
    delete s.account.cloudPending;
    if (birth) s.account.birth = birth;
  });
  if (useRemote) applyRemote(remote.data);
  else { SYNC.markDirty(); await flush(); }
  ensureJoined().catch(() => {});
  BOARD.retryTransfer().catch(() => {});
}

/**
 * (v4.5.1) Pone `password` como contraseña de la cuenta en línea. Si no cumple las reglas de
 * Supabase, pide una nueva (que también queda en este equipo). Devuelve { password } o, si se
 * eligió otra, { password, rec } (rec = su huella para este equipo). null si no se pudo.
 */
async function setOnlinePassword(session, password) {
  try {
    await CLOUD.updatePassword(session.access, password);
    return { password };
  } catch (e) {
    if (e.kind !== 'weak') { toast(errText(e), 'warn', { ms: 7000 }); return null; }
  }
  const p1 = h('input', { type: 'password', class: 'acc-input', id: 'npPass1', maxlength: '64', autocomplete: 'new-password' });
  const p2 = h('input', { type: 'password', class: 'acc-input', id: 'npPass2', maxlength: '64', autocomplete: 'new-password' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  let chosen = null;
  const res = await openDialog({
    title: 'Elige una contraseña nueva',
    body: [
      h('p', { class: 'dlg__text', text: 'Tu contraseña de FrostPom no cumple las reglas de las cuentas en línea. Elige otra: la usarás aquí y en cualquier equipo.' }),
      h('label', { class: 'pin-label', for: 'npPass1', text: 'Nueva contraseña' }), p1,
      h('label', { class: 'pin-label', for: 'npPass2', text: 'Repite la nueva contraseña' }), p2, err,
    ],
    actions: [
      { label: 'Cancelar', value: 'cancel' },
      { label: 'Guardar', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
        const problem = newPasswordError(p1.value, p2.value, state.account.username);
        if (problem) { err.textContent = tr(problem); return false; }
        err.textContent = tr('Guardando…');
        try {
          await CLOUD.updatePassword(session.access, p1.value);
          chosen = p1.value;
          return true;
        } catch (x) { err.textContent = errText(x); return false; }
      } },
    ],
    onOpen: () => p1.focus(),
  });
  if (res !== 'ok' || !chosen) return null;
  return { password: chosen, rec: await SEC.hashPassword(chosen) };
}

/** Se confirma con un código que el correo de TU cuenta sigue siendo tuyo (olvidaste la contraseña). */
async function confirmEmailFlow(email, { text }) {
  try { await CLOUD.sendRecoveryCode(email); } catch (x) { toast(errText(x), 'warn'); return null; }
  const code = h('input', { type: 'text', class: 'acc-input acc-input--code', id: 'conCode', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '10', spellcheck: 'false', placeholder: '123456' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  let session = null;
  const res = await openDialog({
    title: 'Confirma que el correo es tuyo',
    body: [
      h('p', { class: 'dlg__text', text }),
      h('label', { class: 'pin-label', for: 'conCode', text: 'Código' }), code, err,
    ],
    actions: [
      { label: 'Cancelar', value: 'cancel' },
      { label: 'Confirmar', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
        err.textContent = tr('Comprobando…');
        try {
          session = await CLOUD.verifyRecoveryCode(email, code.value, { keep: true });
          return !!session && typeof session === 'object';
        } catch (x) { err.textContent = errText(x); return false; }
      } },
    ],
    onOpen: () => code.focus(),
  });
  return res === 'ok' ? session : null;
}

// ---------------------------------------------------------------------
// La sesión en línea se cerró (por ejemplo, cambiaste la contraseña en otro equipo)
// ---------------------------------------------------------------------
export async function reconnectFlow() {
  if (!isOnline()) return;
  const email = state.account.email;
  // (v4.9.0) Cuenta creada con Google, Microsoft o Discord: se vuelve a entrar con ese proveedor
  if (state.account.oauth) {
    const name = providerLabel(state.account.oauth);
    const go = await confirmDialog('Vuelve a entrar a tu cuenta',
      t('Entra otra vez con {name} ({mail}) para seguir guardando tu progreso.', { name, mail: CLOUD.maskEmail(email) }),
      t('Continuar con {name}', { name }), 'btn--gold');
    if (!go) return;
    const r = await startOAuth(state.account.oauth, { intent: 'reconnect' });
    if (r.ok) await oauthUnlock(r.session, { reconnect: true });
    else if (oauthFailText(r)) toast(oauthFailText(r), 'warn', { ms: 6000 });
    return;
  }
  // (v4.5.1) La sesión de este equipo es de OTRO correo: el progreso se estaba guardando allá
  const other = BOARD.sessionMismatch(email) ? BOARD.load().email : '';
  const pass = h('input', { type: 'password', class: 'acc-input', id: 'recPass', maxlength: '64', autocomplete: 'current-password' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  let session = null;
  CLOUD.warmOnInput([pass], 1); // (v4.5.2)
  const res = await openDialog({
    className: 'dlg--onb dlg--gate gate--center',
    title: 'Vuelve a entrar',
    sub: other
        ? t('Este equipo estaba guardando tu progreso en otra cuenta ({other}). Escribe la contraseña de tu cuenta ({mail}) para que vuelva a guardarse en la tuya y sumar en tu ranking.', { other: CLOUD.maskEmail(other), mail: CLOUD.maskEmail(email) })
        : t('Escribe la contraseña de tu cuenta ({mail}) para seguir guardando tu progreso.', { mail: CLOUD.maskEmail(email) }),
    art: gateHello('Por seguridad'),
    body: [h('form', { class: 'pin-form gate-card', onsubmit: (e) => { e.preventDefault(); $('[data-primary]', dlg).click(); } },
      h('label', { class: 'pin-label', for: 'recPass', text: 'Tu contraseña' }), pass, err,
      h('button', { type: 'submit', hidden: true, tabindex: '-1' }))],
    footer: h('p', { class: 'gate-links' },
      h('button', { type: 'button', class: 'link-btn', id: 'recCode', onclick: () => dlg.close('code') }, '¿Olvidaste tu contraseña?'),
      h('button', { type: 'button', class: 'link-btn gate-links__soft', onclick: () => dlg.close('cancel') }, 'Ahora no')),
    actions: [
      { label: 'Entrar', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
        err.textContent = tr('Conectando…');
        try { session = await CLOUD.signIn(email, pass.value); return true; } catch (x) {
          err.textContent = errText(x, 'login');
          pass.classList.toggle('is-bad', x.kind === 'badlogin');
          return false;
        }
      } },
    ],
    onOpen: () => pass.focus(),
  });
  let password = pass.value;
  if (res === 'code') {
    // (v4.5.1) La contraseña en línea no coincide (por ejemplo, la de "Conectar" nunca se guardó):
    // con un código del correo se pone una nueva, aquí y en línea
    session = await confirmEmailFlow(email, { text: t('Enviamos un código a {mail}. Escríbelo y después eliges una contraseña nueva.', { mail: CLOUD.maskEmail(email) }) });
    if (!session) return;
    const pw = await newOnlinePassword(session);
    if (!pw) { CLOUD.signOut(session.access); return; }
    password = pw;
  } else if (res !== 'ok' || !session) return;
  // Si la contraseña cambió en otro equipo, aquí también
  if (!(await SEC.verifyPassword(password, state.account))) {
    const rec = await SEC.hashPassword(password);
    mutate((s) => { Object.assign(s.account, rec); });
  }
  if (other) {
    await bindAccount(session, { email, fromOther: true });
  } else {
    await BOARD.adoptSession(session, { takeover: true });
    await startOrResume();
    await ensureJoined().catch(() => null); // (v4.3) y tus pomodoros vuelven a sumar en el ranking
    BOARD.retryTransfer().catch(() => {});
  }
  toast('Listo: tu progreso se vuelve a guardar en tu cuenta.', 'good');
  document.dispatchEvent(new CustomEvent('frostpom:cloud'));
  document.dispatchEvent(new CustomEvent('frostpom:board'));
}

/** (v4.5.1) Pide una contraseña nueva y la pone en la cuenta en línea. La devuelve, o null. */
async function newOnlinePassword(session) {
  const p1 = h('input', { type: 'password', class: 'acc-input', id: 'rpPass1', maxlength: '64', autocomplete: 'new-password' });
  const p2 = h('input', { type: 'password', class: 'acc-input', id: 'rpPass2', maxlength: '64', autocomplete: 'new-password' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  let chosen = null;
  const res = await openDialog({
    title: 'Elige una contraseña nueva',
    body: [
      h('p', { class: 'dlg__text', text: 'La usarás aquí y en cualquier equipo.' }),
      h('label', { class: 'pin-label', for: 'rpPass1', text: 'Nueva contraseña' }), p1,
      h('label', { class: 'pin-label', for: 'rpPass2', text: 'Repite la nueva contraseña' }), p2, err,
    ],
    actions: [
      { label: 'Cancelar', value: 'cancel' },
      { label: 'Guardar', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
        const problem = newPasswordError(p1.value, p2.value, state.account.username);
        if (problem) { err.textContent = tr(problem); return false; }
        err.textContent = tr('Guardando…');
        try { await CLOUD.updatePassword(session.access, p1.value); chosen = p1.value; return true; } catch (x) { err.textContent = errText(x); return false; }
      } },
    ],
    onOpen: () => p1.focus(),
  });
  return res === 'ok' ? chosen : null;
}

// ---------------------------------------------------------------------
// Cerrar sesión
// ---------------------------------------------------------------------
/**
 * Cerrar sesión en una cuenta en línea (v4.0.1). El progreso queda guardado en la cuenta y este
 * equipo vuelve a la pantalla de "Inicia sesión", con el correo ya escrito. No hace falta borrar
 * la cuenta para salir. La foto (que nunca se sube) se guarda aparte en este equipo y vuelve si
 * la misma cuenta entra otra vez aquí. Devuelve false si no se cerró.
 */
export async function signOutOnline({ title = '¿Cerrar sesión?', confirmLabel = 'Cerrar sesión' } = {}) {
  if (!isOnline()) return false;
  const email = state.account.email;
  const ok = await confirmDialog(title,
    state.account.oauth
      ? t('Tu progreso queda guardado en tu cuenta ({mail}). Para volver, entra con {name}, en este o en cualquier equipo.', { mail: CLOUD.maskEmail(email), name: providerLabel(state.account.oauth) })
      : t('Tu progreso queda guardado en tu cuenta ({mail}). Para volver, entra con tu correo y tu contraseña, en este o en cualquier equipo.', { mail: CLOUD.maskEmail(email) }),
    confirmLabel, 'btn--light'); // no se borra nada: no es un botón rojo
  if (!ok) return false;
  clearTimeout(timer);
  const r = await SYNC.push(state, { force: true }); // al cerrar sesión no se espera el freno
  if (!r.ok && SYNC.load().dirty) {
    const anyway = await confirmDialog('No pudimos guardar tus últimos cambios',
      'Puede que no haya internet. Si cierras sesión ahora, se pierde lo que hiciste desde el último guardado. Mejor conéctate y vuelve a intentarlo.',
      'Cerrar sesión igual');
    if (!anyway) return false;
  }
  await BOARD.flush().catch(() => {}); // minutos del ranking que quedaron pendientes
  const id = BOARD.load().uid;
  const photo = state.profile.photo;
  try { await CLOUD.signOut(await BOARD.authToken()); } catch { /* sin conexión: igual se cierra aquí */ }
  if (id && photo) store.keepPhoto(id, photo);
  store.tab.remove('unlocked');
  store.tab.set('signedout', email);
  clearTimeout(timer);
  BOARD.forget();
  SYNC.forget();
  store.wipe({ keep: ['lang', 'photos', 'welcome_seen', 'last_login'], final: true }); // el idioma, el recorrido de bienvenida y «Último uso» son del equipo, no de la cuenta
  return reloadApp();
}

/** Recarga la app. La promesa nunca se cumple: lo que esperaba (la entrada) ya no debe seguir. */
export function reloadApp() {
  location.reload();
  return new Promise(() => {});
}

/** Correo de la cuenta que acaba de cerrar sesión en esta pestaña (para escribirlo en "Inicia sesión"). */
export function justSignedOut() {
  const v = store.tab.get('signedout');
  if (v === null) return null;
  store.tab.remove('signedout');
  return CLOUD.cleanEmail(v) || '';
}

/** Al eliminar la cuenta: la cuenta en línea se borra completa (necesita internet). */
export async function deleteOnlineAccount() {
  if (!isOnline()) return { ok: true };
  try {
    await BOARD.callServer('delete_my_cloud_account', {});
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e.kind === 'offline' ? tr('Necesitas internet para eliminar tu cuenta en línea.') : errText(e) };
  }
}

/** Cambiar la contraseña: en una cuenta en línea, también allá (necesita internet). */
export async function changeOnlinePassword(password) {
  if (!isOnline()) return { ok: true };
  try {
    const tk = await BOARD.authToken();
    if (!tk) return { ok: false, message: tr('Tu sesión en línea se cerró. Vuelve a entrar desde Ajustes → Tu cuenta.') };
    await CLOUD.updatePassword(tk, password);
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e.kind === 'offline' ? tr('Necesitas internet para cambiar la contraseña de tu cuenta en línea.') : errText(e) };
  }
}

// ---------------------------------------------------------------------
// Sincronizar mientras usas la app
// ---------------------------------------------------------------------
let timer = 0;
let applying = false;
let bound = false;

/** Reemplaza el progreso de este equipo por el de la cuenta (sin volver a subirlo). */
function adoptState(next) {
  const before = state.account && state.account.username;
  applying = true;
  try { replaceState(next); } finally { applying = false; }
  // Si el nombre se cambió en otro equipo, el "mantener sesión iniciada" sigue valiendo
  if (before && state.account && state.account.username !== before) {
    const kept = store.loadRemember();
    if (kept) store.saveRemember({ ...kept, u: state.account.username.toLowerCase() });
  }
}
const applyRemote = (data) => adoptState(SYNC.restore(data, state));

/**
 * (v4.5) Usa lo que llegó de la nube SIN perder lo que hiciste mientras se esperaba la respuesta
 * (si hubo cambios aquí, se juntan y quedan pendientes de subir).
 */
function adoptFromCloud(r) {
  const { state: next, changed } = SYNC.rebase(r.adopt, r.from, state);
  adoptState(next);
  if (changed) {
    SYNC.markDirty();
    clearTimeout(timer);
    timer = setTimeout(flush, 8000);
  }
}

const RETRY_FIRST_MS = 30_000;
const RETRY_MAX_MS = 8 * 60_000;
let retryMs = RETRY_FIRST_MS;
async function flush() {
  clearTimeout(timer);
  // (v4.5.1) Con la sesión de OTRA cuenta no se sube nada (antes se guardaba en esa otra cuenta)
  if (!isOnline() || !sessionOk()) return;
  // (v4.5) Antes de subir: los pomodoros guardados sin internet que otro aparato ya había guardado se quitan
  await settleClaims().catch(() => {});
  const r = await SYNC.push(state);
  if (r.kind === 'wait') { timer = setTimeout(flush, 5000); return; } // (v4.3) muy seguido: se guarda en un momento
  // No se pudo (mala señal o el servidor falló un momento): se reintenta solo, cada vez más espaciado (30 s…
  // 8 min). Antes quedaba pendiente hasta el siguiente cambio: con señal pero sin datos no hay aviso «online».
  if (r.ok) retryMs = RETRY_FIRST_MS;
  else if (['offline', 'server', 'rate'].includes(r.kind)) {
    timer = setTimeout(flush, retryMs);
    retryMs = Math.min(retryMs * 2, RETRY_MAX_MS);
  }
  if (r.adopt) adoptFromCloud(r); // (v4.5) se juntaron los cambios de los dos equipos: sin aviso
  document.dispatchEvent(new CustomEvent('frostpom:cloud'));
}

/** Al abrir la app (y cuando otro equipo guardó algo: quiet = sin aviso). */
async function startOrResume({ quiet = false } = {}) {
  await settleClaims().catch(() => {});
  const r = await SYNC.syncOnOpen(() => state); // el estado de después de traer lo de la nube
  if (r.adopt) {
    adoptFromCloud(r);
    if (!quiet) toast('Trajimos tu progreso más reciente de tu cuenta.', 'info');
  }
  if (r.push) await flush();
  document.dispatchEvent(new CustomEvent('frostpom:cloud'));
}

/** Al abrir la app (después de entrar). */
export async function bootCloud() {
  if (!SYNC.enabled() || !state.account) return;
  if (!bound) {
    bound = true;
    document.addEventListener('frostpom:saved', () => {
      if (applying || !isOnline()) return;
      SYNC.markDirty();
      clearTimeout(timer);
      timer = setTimeout(flush, 8000);
    });
    window.addEventListener('online', () => { if (isOnline() && SYNC.load().dirty) flush(); });
    // (v4.5) Otro aparato guardó un pomodoro que también terminó aquí: se trae su progreso
    document.addEventListener('frostpom:pull', () => { if (isOnline() && sessionOk()) startOrResume({ quiet: true }).catch(() => {}); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && isOnline() && SYNC.load().dirty) flush(); });
  }
  if (isOnline()) {
    // (v4.5.1) Primero se revisa la sesión: si se cerró en otro equipo, o si es de OTRA cuenta (lo dice
    // el token), se nota ahora, ANTES de traer o subir progreso de la cuenta equivocada
    if (BOARD.load().refresh && navigator.onLine !== false) await BOARD.authToken().catch(() => '');
    if (sessionOk()) {
      await startOrResume(); // (si la sesión ya no sirve, aquí se nota)
      // (v4.5.1) Si al conectar no se pudo pasar tu lugar del ranking a tu cuenta, se reintenta
      BOARD.retryTransfer().then((r) => { if (r.moved) ensureJoined().then(() => document.dispatchEvent(new CustomEvent('frostpom:board'))); }).catch(() => {});
    }
    // (v4.3) Si la sesión se cerró (por ejemplo, cerraste sesión en otro equipo con una versión
    // anterior), se pide la contraseña una vez al abrir: antes solo se veía en Ajustes y, mientras
    // tanto, no se guardaba el progreso ni sumaban los pomodoros en el ranking.
    // (v4.5.1) También si la sesión es de OTRA cuenta (el progreso se guardaba allá).
    if (!sessionOk() && navigator.onLine !== false && !store.tab.get('reconnect_asked')) {
      store.tab.set('reconnect_asked', '1');
      await reconnectFlow();
    }
    return;
  }
  // «Ahora no» se respeta el resto del día: antes la ventana volvía a tapar el reloj cada vez que se abría la app
  // (en Ajustes → Tu cuenta sigue estando «Conectar»).
  if (state.account.cloudPending && navigator.onLine && !triedNow && store.pref.get('connect_day') !== today()) {
    await connectFlow({ pending: true });
    if (state.account && state.account.cloudPending) store.pref.set('connect_day', today());
  }
}

// ---------------------------------------------------------------------
// Ajustes → Tu cuenta
// ---------------------------------------------------------------------
export function renderCloudSettings() {
  const row = $('#accCloudRow');
  if (!row) return;
  const show = SYNC.enabled() && !!state.account;
  row.hidden = !show;
  $('#accMailRow').hidden = !state.account || !CLOUD.isConfigured() || isOnline(); // en línea, el correo es para entrar
  if (!show) return;
  const text = $('#accCloudText');
  const btn = $('#accCloudBtn');
  btn.hidden = false;
  if (isOnline() && !sessionOk()) {
    text.textContent = BOARD.hasAccountSession()
      ? tr('Este equipo está guardando tu progreso en otra cuenta. Vuelve a entrar con la tuya para arreglarlo.')
      : tr('Tu sesión en línea se cerró. Vuelve a entrar para seguir guardando tu progreso.');
    btn.textContent = tr('Volver a entrar');
    btn.dataset.action = 'reconnect';
  } else if (isOnline()) {
    const at = SYNC.lastSync();
    let when = '';
    if (at) {
      const d = new Date(at);
      let day = '';
      try { day = d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }); } catch { day = ''; }
      when = `${day ? `${day}, ` : ''}${U.pad2(d.getHours())}:${U.pad2(d.getMinutes())}`;
    }
    text.textContent = t('Cuenta en línea: {mail}. Tu progreso (menos la foto) se guarda en tu cuenta.', { mail: CLOUD.maskEmail(state.account.email) })
      + (when ? ` ${t('Último guardado: {when}.', { when })}` : '');
    btn.hidden = true; // para salir: "Cerrar sesión" (el progreso queda en la cuenta)
    btn.dataset.action = '';
  } else if (!canBeOnline()) {
    text.textContent = tr('Las cuentas de menores de 13 años se guardan solo en este dispositivo.');
    btn.hidden = true;
  } else {
    text.textContent = tr(state.account.cloudPending
      ? 'Tu cuenta en línea quedó pendiente porque no había internet. Termina de crearla para entrar desde cualquier equipo.'
      : 'Conecta tu cuenta para entrar desde cualquier equipo con tu correo y tu contraseña.');
    btn.textContent = tr('Conectar');
    btn.dataset.action = 'connect';
  }
}

export function onCloudButton(e) {
  const a = e.currentTarget.dataset.action;
  if (a === 'reconnect') reconnectFlow();
  else if (a === 'connect') connectFlow({ pending: !!(state.account && state.account.cloudPending) });
}
