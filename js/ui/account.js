/*
 * FrostPom — cuenta: nombre de usuario y contraseña (se guardan en este dispositivo;
 * la contraseña solo como hash PBKDF2), bienvenida e inicio de sesión.
 * Cuando exista el servidor, esta misma validación se repite allá.
 */
import * as G from '../game.js';
import * as SEC from '../security.js';
import * as CLOUD from '../cloud.js';
import { checkUsername, isValidNick, makeNickname } from '../identity.js';
import * as FX from './effects.js';
import { $, h, fmtInt } from './dom.js';
import { toast, openDialog, confirmDialog, dlg, gateArt, gateHello, gateNotice, placeGateActions } from './feedback.js';
import { penguin } from './companions.js';
import { countryPicker, avatarPic } from './widgets.js';
import { chooseAndLoad, photoCropper } from './photo.js';
import { pic } from './pics.js';
import { icon } from './icons.js';
import { skipPaywallToday, hasPlaySubscription, hasLifetime } from './premium.js';
import { welcomeTour, welcomeSeen } from './welcome.js';
import { oauthButtons, providers, startOAuth, failText as oauthFailText, providerLabel, setOAuthNotice, takeOAuthNotice, connectOrbit } from './oauth-ui.js';
import * as BOARD from '../board.js';
import { birthField, applyRename, adoptEmailSession, deleteBoardOnAccountDelete, errorText as boardErrorText } from './board-ui.js';
import * as SYNC from '../sync.js';
import { createOnline, afterOnlineCreated, signInFlow, deleteOnlineAccount, changeOnlinePassword, isOnline, signOutOnline, justSignedOut, reloadApp, oauthEnter, oauthUnlock, verifyEmailFlow } from './cloud-ui.js';
import { state, store, mutate, migrated } from './context.js';
import { t, tr, isSpanish, isolateLtr } from '../i18n.js';
import { guardianField, GUARDIAN_MISSING } from './guardian.js';
import { companion } from './companions.js';
import { currentPetId } from '../pet.js';
import { codeStep, passwordStep, readyStep } from './recover.js';

/** (v6.0.0) La cápsula con tu animal, tu nombre y tu rango («pingu_estudia · Oro II»). */
function whoChip() {
  const r = G.rankForXp(state.progress.xp);
  return h('p', { class: 'gate-chip' },
    h('span', { class: 'gate-chip__face' }, avatarPic(state.profile.avatar, 26)),
    h('span', { class: 'gate-chip__name', text: state.account.username }),
    h('span', { class: 'gate-chip__rank' }, ' · ', r.name));
}

// ---------- Sesión desbloqueada (solo mientras la pestaña esté abierta) ----------
export const isUnlocked = () => store.tab.get('unlocked') === '1';
export const markUnlocked = () => { store.tab.set('unlocked', '1'); noteLastLogin(); };
/**
 * Cerrar sesión. Con cuenta en línea, el progreso queda en la cuenta y se vuelve a "Inicia sesión"
 * (cloud-ui.js). Con una cuenta solo de este dispositivo, la app se bloquea y pide la contraseña
 * al abrirla; desde ahí también se puede usar otra cuenta.
 */
export async function logout() {
  if (isOnline()) { signOutOnline(); return; }
  // (v6.0.0) AV-cerrar-sesion: se pregunta antes, diciendo qué pasa con el progreso
  if (!await confirmDialog('¿Cerrar sesión?', 'Tu progreso queda guardado en este dispositivo. Podrás volver a entrar con tu contraseña.', 'Cerrar sesión', 'btn--light')) return;
  forgetDevice(); // cerrar sesión también apaga "mantener sesión iniciada"
  store.tab.remove('unlocked');
  location.reload();
}

/**
 * "Usar otra cuenta" en la pantalla de entrar. Devuelve true si se cerró la cuenta (la app se recarga).
 *  - Cuenta en línea: se cierra la sesión; su progreso queda en la cuenta. No se borra nada de ella.
 *  - Cuenta solo de este dispositivo: no hay otro lugar donde quede, así que se explica qué pasa y
 *    cómo conectarla primero (13+) para no perder nada.
 */
async function otherAccountFlow() {
  if (isOnline()) return signOutOnline({ title: '¿Usar otra cuenta?', confirmLabel: 'Usar otra cuenta' });
  const name = state.account.username;
  const minor = !!state.account.birth && !BOARD.oldEnough(state.account.birth);
  const canConnect = SYNC.enabled() && !minor;
  const res = await openDialog({
    className: 'dlg--onb dlg--gate',
    title: 'Esta cuenta está solo en este dispositivo',
    body: [
      h('p', { class: 'dlg__text', text: t('Para usar otra cuenta aquí, hay que borrar la de {name} con todo su progreso. No se puede deshacer.', { name }) }),
      canConnect
        ? h('p', { class: 'dlg__text', text: 'Para no perderla, toca «Volver», entra con tu contraseña y ve a Ajustes → Tu cuenta → «Conectar». Así tu progreso queda guardado en línea y puedes cerrar sesión cuando quieras sin borrar nada.' })
        : minor ? h('p', { class: 'dlg__text', text: 'Las cuentas de menores de 13 años se guardan solo en este dispositivo.' }) : null,
    ],
    actions: [
      { label: 'Borrar y usar otra cuenta', value: 'wipe', variant: 'btn--coral' },
      { label: 'Volver', value: 'back', variant: 'btn--gold', primary: true },
    ],
  });
  if (res !== 'wipe') return false;
  // (v4.3) Su lugar en el ranking también se borra del servidor: si no, el nombre quedaba atrapado
  // en una sesión que ya nadie puede usar (y esa persona no podía volver a llamarse así)
  // (una sesión con correo no se toca: el nombre sigue siendo de esa cuenta y se recupera entrando)
  if (BOARD.load().anon) { try { await BOARD.deleteData(); } catch { /* sin internet: lo limpia el servidor con el tiempo */ } }
  store.wipe({ final: true });
  return reloadApp();
}

// ---------- Mantener la sesión iniciada en este dispositivo ----------
/** Guarda un token nuevo en este dispositivo y su huella en la cuenta (el anterior deja de servir). */
export async function rememberDevice() {
  if (!state.account || !SEC.isAvailable()) return false;
  const token = SEC.newRememberToken();
  const tag = await SEC.rememberTag(token);
  store.saveRemember({ u: state.account.username.toLowerCase(), t: token, exp: Date.now() + SEC.REMEMBER_MS });
  mutate((s) => { if (s.account) s.account.remember = tag; });
  return true;
}
export function forgetDevice() {
  store.clearRemember();
  if (state.account && state.account.remember) mutate((s) => { delete s.account.remember; });
}
export const isRemembered = () => !!(state.account && state.account.remember && store.loadRemember());

/** Si este dispositivo tiene un token válido, entra sin pedir la contraseña (y renueva el plazo). */
async function enterRemembered() {
  const rec = store.loadRemember();
  if (!rec) return false;
  if (await SEC.rememberValid(rec, state.account)) {
    store.saveRemember({ ...rec, exp: Date.now() + SEC.REMEMBER_MS });
    markUnlocked();
    return true;
  }
  forgetDevice(); // vencido o de otra cuenta: se borra
  return false;
}

/** Casilla "Mantener mi sesión iniciada" (marcada por defecto). */
export function keepSignedInField(id) {
  const box = h('input', { type: 'checkbox', id, checked: true });
  const field = h('label', { class: 'switch switch--compact', for: id }, box,
    h('span', { class: 'switch__ui', 'aria-hidden': 'true' }),
    h('span', { class: 'switch__text' }, h('b', { text: 'Mantener mi sesión iniciada' }),
      h('small', { text: 'En este dispositivo' })));
  return { box, field };
}

/**
 * Reglas de una contraseña nueva. Devuelve el motivo del error (ya traducido) o '' si está bien.
 * (v4.9.0) Un tester veía las dos contraseñas iguales y aun así "no coinciden": al tocar el ojo, el
 * campo pasa a texto y el teclado de Android puede añadir un espacio al final (al elegir una
 * sugerencia) o escribir la misma letra con otro código (é compuesta o separada). Ahora las letras
 * se comparan normalizadas, y si solo cambia un espacio se dice exactamente eso.
 */
export function newPasswordError(pass1, pass2, username) {
  const pc = SEC.checkPassword(pass1);
  if (!pc.ok) return pc.reason;
  const a = String(pass1).normalize('NFC');
  const b = String(pass2).normalize('NFC');
  if (a !== b) {
    if (a.replace(/\s+/g, '') === b.replace(/\s+/g, '')) return tr('Las contraseñas solo se diferencian en un espacio (a veces lo pone el teclado al final). Bórralo y vuelve a intentarlo.');
    return tr('Las dos contraseñas no coinciden.');
  }
  if (a.toLowerCase().includes(username.toLowerCase())) return tr('La contraseña no puede contener tu nombre de usuario.');
  return '';
}

/**
 * Comprueba usuario y contraseña respetando el bloqueo por intentos fallidos
 * (el mismo para iniciar sesión y para cambiar la contraseña).
 */
export async function verifyWithGuard(password, { username = state.account.username, wrong }) {
  const guard = store.loadGuard();
  const wait = SEC.lockRemainingMs(guard);
  if (wait > 0) return { ok: false, message: t('Demasiados intentos. Espera {n} segundos.', { n: Math.ceil(wait / 1000) }) };
  const ok = username.trim().toLowerCase() === state.account.username.toLowerCase() && await SEC.verifyPassword(password, state.account);
  if (ok) {
    store.saveGuard({ fails: 0, lockedUntil: 0 });
    return { ok: true, message: '' };
  }
  const g = SEC.registerFailure(guard);
  store.saveGuard(g);
  FX.sfx.error();
  const lockMs = SEC.lockRemainingMs(g);
  return { ok: false, message: lockMs > 0 ? t('Datos incorrectos. Espera {n} segundos.', { n: Math.ceil(lockMs / 1000) }) : tr(wrong) };
}

const NAME_HINT = '3 a 20 caracteres: letras, números, punto o guion bajo.';

/** Campos de nombre (y contraseña) con su validación. validate() devuelve el registro o null. */
function accountFields({ withPassword = true, withEmail = false, withBirth = false, initialName = '' } = {}) {
  const name = h('input', { type: 'text', class: 'acc-input', id: 'accUser', maxlength: '20', autocomplete: 'username', autocapitalize: 'off', spellcheck: 'false', value: initialName, placeholder: 'Ej.: pingu_estudia' });
  const nameHint = h('p', { class: 'acc-hint', 'aria-live': 'polite', text: NAME_HINT });
  const pass1 = h('input', { type: 'password', class: 'acc-input', id: 'accPass1', maxlength: '64', autocomplete: 'new-password' });
  const pass2 = h('input', { type: 'password', class: 'acc-input', id: 'accPass2', maxlength: '64', autocomplete: 'new-password' });
  const email = h('input', { type: 'email', class: 'acc-input', id: 'accEmail', 'aria-describedby': SYNC.enabled() ? 'accEmailHint' : null, maxlength: '254', autocomplete: 'email', autocapitalize: 'off', spellcheck: 'false', inputmode: 'email', placeholder: 'tucorreo@ejemplo.com' });
  const showEmail = withEmail && CLOUD.isConfigured();
  // Mes y año: para el ranking global (v3.9) y para saber si puede tener cuenta en línea (v4.0)
  // Sin ranking ni cuentas en línea solo hace falta si se escribe un correo (a menores de 13 no se les pide)
  const birth = withBirth && CLOUD.isConfigured() ? birthField('accBirth', '', { hint: false }) : null; // sin nota: la pantalla queda más corta
  // (v5.0.0) 13 a 17 años con cuenta en línea: el permiso de su madre, padre o acudiente (guardian.js)
  const guardian = birth && SYNC.enabled() ? guardianField('accGuardian') : null;
  if (guardian) birth.onChange(() => guardian.update(birth.value()));
  let session = null; // sesión de la cuenta en línea recién creada
  const err = h('p', { class: 'form-error', role: 'alert' });
  function check() {
    const r = checkUsername(name.value);
    // Con el ranking global, si está libre se sabe al crear la cuenta (lo revisa el servidor)
    nameHint.textContent = r.ok ? tr(BOARD.enabled() ? '¡Ese nombre cumple las reglas!' : '¡Ese nombre está disponible!') : (name.value ? r.reason : tr(NAME_HINT));
    nameHint.classList.toggle('is-ok', r.ok);
    return r;
  }
  name.addEventListener('input', check);
  // (v4.5.2) Al escribir el correo de una cuenta en línea (13 años o más), se prepara la creación de la
  // cuenta (la conexión y el token de Cloudflare): "Creando tu cuenta…" ya no espera a Cloudflare.
  // Para menores de 13 no se prepara nada: sus cuentas nunca salen del equipo.
  if (showEmail && SYNC.enabled() && birth) {
    CLOUD.warmOnInput([email], 1, () => { const born = birth.value(); return !!born && BOARD.oldEnough(born) && email.value.includes('@'); });
  }
  // Menores de 13: no se pide correo (ni se guarda ni se envía). Se esconde apenas la fecha lo dice.
  const tooYoung = (born) => !!born && !BOARD.oldEnough(born);
  const emailNodes = !showEmail ? null : SYNC.enabled() ? [
    h('label', { class: 'pin-label', for: 'accEmail', text: 'Correo' }),
    h('p', { class: 'acc-hint', id: 'accEmailHint', text: 'Escribe tu correo: con él y tu contraseña entras desde cualquier equipo.' }), email,
  ] : [
    h('label', { class: 'pin-label', for: 'accEmail', text: 'Correo (opcional)' }), email,
    h('p', { class: 'acc-hint', text: 'Solo para enviarte un código si olvidas la contraseña.' }),
  ];
  if (birth && emailNodes) {
    birth.onChange(() => {
      const young = tooYoung(birth.value());
      if (young) { if (email.classList.contains('is-bad')) clearFail(); email.value = ''; }
      for (const n of emailNodes) n.hidden = young;
    });
  }
  const nodes = [
    h('label', { class: 'pin-label', for: 'accUser', text: 'Nombre de usuario' }),
    h('p', { class: 'acc-hint acc-hint--privacy', id: 'accPrivacy', text: 'Usa un nombre que no revele quién eres.' }),
    name, nameHint,
    withPassword ? [
      h('label', { class: 'pin-label', for: 'accPass1', text: 'Contraseña' }), pass1,
      h('p', { class: 'acc-hint', text: 'Mínimo 8 caracteres, con letras y números.' }),
      h('label', { class: 'pin-label', for: 'accPass2', text: 'Repite la contraseña' }), pass2,
    ] : null,
    birth ? birth.nodes : null,
    guardian ? guardian.node : null,
    emailNodes,
    err,
  ];
  // (v6.0.0) AV-crear-cuenta en 2 pasos: el paso 1 (nombre y contraseña) y el paso 2 (fecha, correo)
  const nodes1 = nodes.slice(0, 4).concat(withPassword ? [nodes[4]] : []);
  const nodes2 = [birth ? birth.nodes : null, guardian ? guardian.node : null, nodes[nodes.length - 2]];
  /** (Aurora, AV-crear-cuenta-errores) El error sale en rojo debajo de su propio campo, que también se marca. */
  const under = new Map([[name, nameHint], [pass1, null], [email, null]]);
  function fail(input, msg) {
    for (const i of [name, pass1, pass2, email]) i.classList.toggle('is-bad', i === input);
    nameHint.hidden = input === name;
    const box = input.closest('.pass-wrap') || input;
    (under.get(input) || box).after(err);
    err.textContent = msg;
    input.focus();
  }
  function clearFail() {
    for (const i of [name, pass1, pass2, email]) i.classList.remove('is-bad');
    nameHint.hidden = false;
    err.textContent = '';
  }
  for (const i of [name, pass1, pass2, email]) i.addEventListener('input', () => { if (i.classList.contains('is-bad')) clearFail(); });
  /** (v6.0.0) El paso 1 del registro: nombre y contraseña (lo mismo que revisa validate al final). */
  function validateStep1() {
    const r = check();
    if (!r.ok) { fail(name, r.reason); return false; }
    if (withPassword) {
      const problem = newPasswordError(pass1.value, pass2.value, r.value);
      if (problem) { fail(pass1, problem); return false; }
    }
    clearFail();
    return true;
  }
  /** Con el ranking global: ¿el nombre está libre? (si no hay internet, se sigue y se revisa al unirse) */
  async function nameFree(username, born) {
    if (!BOARD.enabled() || (born && !BOARD.oldEnough(born))) return true;
    if (state.account && state.account.username === username) return true;
    const free = await BOARD.nameAvailable(username);
    if (free === false) { fail(name, tr('Ese nombre ya lo usa otra persona en FrostPom. Prueba con otro.')); return false; }
    return true;
  }
  async function validate() {
    const r = check();
    if (!r.ok) { fail(name, r.reason); return null; }
    if (!withPassword) { err.textContent = ''; return { username: r.value }; }
    const problem = newPasswordError(pass1.value, pass2.value, r.value);
    if (problem) { fail(pass1, problem); return null; }
    let mail = '';
    if (showEmail && email.value.trim() && !tooYoung(birth ? birth.value() : '')) {
      mail = CLOUD.cleanEmail(email.value);
      if (!mail) { fail(email, tr('Revisa el correo: parece que está mal escrito.')); return null; }
    }
    const born = birth ? birth.value() : '';
    if (birth && !born && (BOARD.enabled() || SYNC.enabled() || mail)) { err.textContent = tr('Elige el mes y el año en que naciste.'); birth.focus(); return null; }
    // Cuenta en línea (v4.0): para mayores de 13, el correo es obligatorio (con él entran desde otro equipo)
    const online = showEmail && SYNC.enabled() && !!born && BOARD.oldEnough(born);
    if (online && !mail) { fail(email, tr('Escribe tu correo: con él y tu contraseña entras desde cualquier equipo.')); return null; }
    if (online && guardian && !guardian.ok(born)) { err.textContent = tr(GUARDIAN_MISSING); guardian.focus(); return null; }
    if (birth) {
      err.textContent = tr('Comprobando…');
      if (!(await nameFree(r.value, born))) return null;
    }
    let cloud = {};
    if (online) {
      err.textContent = tr('Creando tu cuenta…');
      const c = await createOnline(mail, pass1.value);
      if (c.ok) { session = c.session; cloud = { online: true }; }
      else if (c.kind === 'offline') cloud = { cloudPending: true }; // se termina cuando haya internet
      // (v5.3.0) "Confirm email" encendido: llegó un código al correo. La cuenta se guarda cuando lo escriba
      else if (c.kind === 'confirm') cloud = { verifyEmail: mail };
      else { err.textContent = CLOUD.errorText(c); return null; }
    }
    try {
      const rec = await SEC.hashPassword(pass1.value);
      err.textContent = '';
      return { username: r.value, ...rec, ...(mail ? { email: mail } : {}), ...(born ? { birth: born } : {}), ...cloud };
    } catch (e) { err.textContent = e.message; return null; }
  }
  const setError = (msg) => { err.textContent = msg; };
  // (v4.9.0) Para "Continuar con Google…": el mes y el año ya elegidos ('' si todavía no)
  const birthValue = () => (birth ? birth.value() : '');
  // (v5.0.0) ¿Ya está el permiso del adulto (si hace falta)? Para "Continuar con Google…" desde el formulario
  const guardianOk = (born) => !guardian || guardian.ok(born);
  const focusGuardian = () => guardian && guardian.focus();
  return {
    nodes, nodes1, nodes2, err, showError: () => { const bad = [name, pass1, pass2, email].find((i) => i.classList.contains('is-bad')); if (bad) bad.focus(); }, validateStep1, validate, focus: () => name.focus(), setError, session: () => session, birthValue, guardianOk, focusGuardian, focusBirth: () => birth && birth.focus(),
    // (v5.3.0) Para confirmar el correo después del formulario (confirmEmailStep)
    password: () => pass1.value,
    setSession: (s) => { session = s; },
  };
}

/**
 * (v5.3.0) Con "Confirm email" encendido en Supabase, la cuenta en línea se crea sin sesión y llega
 * un código al correo: aquí se pide. true = listo (rec ya es una cuenta en línea con su sesión en f);
 * false = tocó volver (por ejemplo, para corregir el correo): el formulario se abre otra vez, con
 * todo lo que ya había escrito. Sin código, la cuenta no se guarda en este equipo.
 * onSignIn: tocó «Inicia sesión» porque ya tenía cuenta con ese correo.
 */
async function confirmEmailStep(f, rec, onSignIn = null) {
  if (!rec || !rec.verifyEmail) return true;
  const session = await verifyEmailFlow(rec.verifyEmail, f.password(), { isNew: true, onSignIn });
  if (!session) { f.setError(''); return false; }
  f.setSession(session);
  delete rec.verifyEmail;
  rec.online = true;
  return true;
}

/** Al abrir la app con cuenta, se pide la contraseña (una vez por pestaña). */
export async function loginGate() {
  if (!state.account || isUnlocked()) return;
  if (await enterRemembered()) return;
  if (state.account.oauth) return oauthGate();
  const keep = keepSignedInField('loginKeep');
  const user = h('input', { type: 'text', class: 'acc-input gate-hidden-user', id: 'loginUser', autocomplete: 'username', autocapitalize: 'off', value: state.account.username, tabindex: '-1', 'aria-hidden': 'true' });
  const pass = h('input', { type: 'password', class: 'acc-input', id: 'loginPass', autocomplete: 'current-password', maxlength: '64' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  const res = await openDialog({
    className: 'dlg--onb dlg--gate gate--center',
    dismissable: false,
    title: '¡Hola de nuevo!',
    // (v6.0.0) AV-hola-de-nuevo: el dibujo arriba al centro, tu cápsula y solo la contraseña a la vista
    art: gateHello('¡Te extrañé!', currentPetId(state) || 'pinguino'),
    body: [
      whoChip(),
      h('form', { class: 'pin-form', onsubmit: (e) => { e.preventDefault(); $('[data-primary]', dlg).click(); } },
        h('label', { class: 'pin-label sr-only', for: 'loginUser', text: 'Nombre de usuario' }), user,
        h('label', { class: 'pin-label', for: 'loginPass', text: 'Tu contraseña' }), pass, err,
        keep.field,
        h('button', { type: 'submit', hidden: true, tabindex: '-1' })),
    ],
    footer: h('p', { class: 'gate-links' },
      CLOUD.isConfigured()
        ? h('button', { type: 'button', class: 'link-btn', id: 'forgotBtn', onclick: () => dlg.close('forgot') }, '¿Olvidaste tu contraseña?')
        : h('span', { class: 'gate-links__note', text: '¿Olvidaste la contraseña? Puedes usar otra cuenta.' }),
      h('button', { type: 'button', class: 'link-btn gate-links__soft', onclick: () => dlg.close('other') }, 'Usar otra cuenta')),
    actions: [
      {
        label: 'Entrar', value: 'ok', variant: 'btn--gold', primary: true,
        validate: async () => {
          err.textContent = tr('Comprobando…'); // (v4.5.2) en el celular, revisar la contraseña tarda un momento
          const v = await verifyWithGuard(pass.value, { username: user.value, wrong: 'Nombre o contraseña incorrectos.' });
          if (v.ok) return true;
          pass.value = '';
          err.textContent = v.message;
          pass.classList.add('is-bad');
          return false;
        },
      },
    ],
    onOpen: () => pass.focus(),
  });
  if (res === 'forgot') {
    const done = await forgotPasswordFlow();
    if (done) return;
    return loginGate();
  }
  if (res === 'other') {
    if (await otherAccountFlow()) return;
    return loginGate();
  }
  markUnlocked();
  if (keep.box.checked) await rememberDevice();
  else forgetDevice();
}

/**
 * (v4.9.0) Abrir la app con una cuenta de Google, Microsoft o Discord (sin "mantener la sesión
 * iniciada", o si pasó mucho tiempo): se vuelve a entrar con ese proveedor.
 */
/**
 * (v4.9.0) Al abrir la app después de entrar con Google… en la web (la página se recargó al volver,
 * o la app de Android se cerró mientras tanto). Devuelve true si la persona ya quedó adentro.
 */
export async function oauthReturn(r) {
  if (!r) return false;
  if (!r.ok) {
    const why = oauthFailText(r);
    // Sin cuenta, lo siguiente es la bienvenida: allí se dice (un aviso suelto se perdía detrás)
    if (!state.account) setOAuthNotice(why);
    else if (why) toast(why, 'warn', { ms: 6000 });
    return false;
  }
  const { session, pending } = r;
  if (pending.intent === 'unlock' || pending.intent === 'reconnect') {
    if (!state.account) { await CLOUD.signOut(session.access); return false; }
    const ok = await oauthUnlock(session, { reconnect: pending.intent === 'reconnect' });
    if (ok && pending.intent === 'unlock') {
      markUnlocked();
      if (pending.keep !== false) await rememberDevice(); else forgetDevice();
    }
    return ok;
  }
  if (state.account) { await CLOUD.signOut(session.access); return false; } // ya hay otra cuenta aquí
  skipPaywallToday();
  return oauthEnter(session, pending);
}

async function oauthGate() {
  const provider = state.account.oauth;
  const name = providerLabel(provider);
  const keep = keepSignedInField('loginKeep');
  const err = h('p', { class: 'form-error', role: 'alert' });
  const res = await openDialog({
    className: 'dlg--onb dlg--gate gate--center',
    dismissable: false,
    title: '¡Hola de nuevo!',
    art: gateArt('blue', connectOrbit(provider)),
    body: [
      whoChip(),
      h('div', { class: 'pin-form' },
        h('p', { class: 'dlg__text', text: t('{user}, entra con tu cuenta de {name} para seguir.', { user: state.account.username, name }) }),
        err,
        keep.field),
    ],
    footer: h('p', { class: 'gate-links' }, h('button', { type: 'button', class: 'link-btn gate-links__soft', onclick: () => dlg.close('other') }, 'Usar otra cuenta')),
    actions: [
      { label: t('Continuar con {name}', { name }), value: 'go', variant: 'btn--gold', primary: true },
    ],
  });
  if (res === 'other') {
    if (await otherAccountFlow()) return;
    return loginGate();
  }
  const r = await startOAuth(provider, { intent: 'unlock', keep: keep.box.checked });
  if (r.ok && (await oauthUnlock(r.session))) {
    markUnlocked();
    if (keep.box.checked) await rememberDevice(); else forgetDevice();
    return;
  }
  const why = oauthFailText(r);
  if (why) toast(why, 'warn', { ms: 6000 });
  return oauthGate();
}

/**
 * (v4.1) "Al crear tu cuenta aceptas…": Google Play pide aceptar unas normas antes de que tu nombre
 * aparezca en el ranking. Los enlaces abren en otra pestaña (en la app, en el navegador del
 * teléfono) para no perder lo que ya escribiste.
 */
export function consentLine() {
  const link = (page, label) => h('a', { class: 'link-btn', href: page, target: '_blank', rel: 'noopener', 'data-page': page }, label);
  // (v5.0.0) También los términos de uso, y la autorización para tratar los datos (Ley 1581 de Colombia)
  return h('p', { class: 'consent' }, 'Al crear tu cuenta aceptas los ', link('terminos.html', 'términos de uso'), ' y las ', link('normas.html', 'normas de la comunidad'),
    ', y autorizas el uso de tus datos como explica la ', link('privacidad.html', 'política de privacidad'), '.');
}

export async function createAccountFlow({ required = false } = {}) {
  const nick = state.profile.nick;
  const f = accountFields({ withEmail: true, withBirth: true, initialName: isValidNick(nick) && checkUsername(nick).ok ? nick : '' });
  let rec = null;
  const form = {
    className: 'dlg--onb dlg--gate',
    dismissable: !required,
    title: 'Crea tu cuenta',
    body: [...f.nodes, consentLine()],
    actions: [
      required ? null : { label: 'Ahora no', value: 'later' },
      { label: 'Crear cuenta', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => { rec = await f.validate(); return !!rec; } },
    ].filter(Boolean),
    onOpen: f.focus,
  };
  let res;
  for (;;) { // (v5.3.0) si vuelve del código del correo, el mismo formulario (con lo escrito) se abre otra vez
    res = await openDialog(form);
    if (res !== 'ok' || !rec || (await confirmEmailStep(f, rec))) break;
    rec = null;
  }
  if (res === 'ok' && rec) {
    mutate((s) => { s.account = rec; s.profile.nick = rec.username; });
    markUnlocked();
    await rememberDevice();
    toast(t('Cuenta creada. ¡Bienvenido, {name}!', { name: rec.username }), 'good');
    if (rec.online) afterOnlineCreated(f.session());
    else if (rec.email && !rec.cloudPending) linkEmailQuietly(rec.email);
  }
}

/**
 * (v4.5.1) Las normas de nombres se ampliaron: si tu nombre ya no está permitido, se pide otro al
 * abrir la app. La cuenta, el progreso y los minutos del ranking siguen igual (antes, una cuenta
 * con un nombre que dejaba de pasar el filtro se habría perdido al abrir la app).
 */
export async function renameIfBlocked() {
  if (!state.account) return;
  // (v4.8.2) Además del filtro de la app, se le pregunta al servidor: puede que tu nombre tenga una
  // palabra que el dueño prohibió después, o que lo hayan escondido los reportes o la moderación.
  let why = checkUsername(state.account.username).ok ? '' : 'blocked';
  if (!why) {
    const st = await BOARD.myStatus();
    if (st && st.status === 'blocked') why = 'blocked';
    else if (st && st.status === 'hidden' && !askedHiddenToday()) why = 'hidden';
  }
  if (!why) return;
  const old = state.account.username;
  const f = accountFields({ withPassword: false, initialName: '' });
  let rec = null;
  const text = why === 'hidden'
    ? t('Varias personas reportaron el nombre {name}, así que por ahora no aparece en el ranking global. Elige otro para volver a aparecer: tu cuenta, tu progreso y tus minutos siguen igual.', { name: old })
    : t('Actualizamos las normas de la comunidad y el nombre {name} ya no está permitido. Elige otro: tu cuenta, tu progreso y tus minutos siguen igual.', { name: old });
  if (why === 'hidden') markHiddenAsked();
  await openDialog({
    className: 'dlg--onb',
    // Un nombre prohibido hay que cambiarlo sí o sí; uno reportado, la persona decide (sigue estudiando igual)
    dismissable: why === 'hidden',
    title: why === 'hidden' ? 'Tu nombre está oculto en el ranking' : 'Elige un nombre nuevo',
    body: [h('p', { class: 'dlg__text', text }), ...f.nodes],
    actions: [...(why === 'hidden' ? [{ label: 'Ahora no', value: 'later' }] : []), { label: 'Guardar', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
      rec = await f.validate();
      if (!rec) return false;
      if (BOARD.enabled() && BOARD.isJoined()) {
        f.setError(tr('Comprobando…'));
        const r = await BOARD.update({ username: rec.username, country: state.profile.country, avatar: state.profile.avatar, show: state.settings.leaderboardOn });
        // Sin internet (o sin sesión) se guarda aquí y el ranking lo recibe después
        if (!r.ok && !['offline', 'nosession', 'relink', 'rate'].includes(r.kind)) { f.setError(boardErrorText(r.kind)); return false; }
        if (!r.ok) BOARD.markRejoin();
        f.setError('');
      }
      return true;
    } }],
    onOpen: f.focus,
  });
  if (rec) {
    applyRename(rec.username);
    toast(t('Listo: ahora eres {name}.', { name: rec.username }), 'good');
  }
}

// (v4.8.2) "Tu nombre está oculto": como mucho una vez al día (con "Ahora no" no se insiste más hoy)
const HIDDEN_KEY = 'name_hidden_asked';
const today = () => new Date().toISOString().slice(0, 10);
function askedHiddenToday() { try { return store.pref.get(HIDDEN_KEY) === today(); } catch { return false; } }
function markHiddenAsked() { try { store.pref.set(HIDDEN_KEY, today()); } catch { /* nada */ } }

export async function renameFlow() {
  const f = accountFields({ withPassword: false, initialName: state.profile.nick });
  let rec = null;
  const res = await openDialog({
    title: 'Cambiar nombre de usuario', body: f.nodes,
    actions: [{ label: 'Cancelar', value: 'cancel' }, { label: 'Guardar', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
      rec = await f.validate();
      if (!rec) return false;
      // En el ranking global el nombre no se repite: se cambia primero allá (necesita internet)
      if (BOARD.enabled() && BOARD.isJoined() && rec.username !== state.profile.nick) {
        f.setError(tr('Comprobando…'));
        const r = await BOARD.update({ username: rec.username, country: state.profile.country, avatar: state.profile.avatar, show: state.settings.leaderboardOn });
        if (!r.ok) { f.setError(boardErrorText(r.kind)); return false; }
        f.setError('');
      }
      return true;
    } }],
    onOpen: f.focus,
  });
  if (res === 'ok' && rec) applyRename(rec.username);
}

export async function changePasswordFlow() {
  if (!state.account) return createAccountFlow();
  const field = (label, autocomplete) => h('input', { type: 'password', class: 'acc-input', autocomplete, maxlength: '64', 'aria-label': label });
  const cur = field('Contraseña actual', 'current-password');
  const p1 = field('Nueva contraseña', 'new-password');
  const p2 = field('Repite la nueva contraseña', 'new-password');
  const err = h('p', { class: 'form-error', role: 'alert' });
  let rec = null;
  const res = await openDialog({
    title: 'Cambiar contraseña',
    body: [h('p', { class: 'dlg__text', text: t('Elige una contraseña nueva para {name}.', { name: state.account.username }) }), h('label', { class: 'pin-label', text: 'Contraseña actual' }), cur, h('label', { class: 'pin-label', text: 'Contraseña nueva' }), p1, h('label', { class: 'pin-label', text: 'Repítela' }), p2, err],
    actions: [{ label: 'Cancelar', value: 'cancel' }, {
      label: 'Guardar', value: 'ok', variant: 'btn--gold', primary: true,
      validate: async () => {
        // El mismo bloqueo por intentos que al iniciar sesión (antes aquí no había límite).
        const v = await verifyWithGuard(cur.value, { wrong: 'La contraseña actual no es correcta.' });
        if (!v.ok) { err.textContent = v.message; return false; }
        const problem = newPasswordError(p1.value, p2.value, state.account.username);
        if (problem) { err.textContent = problem; return false; }
        // Cuenta en línea: la contraseña cambia primero allá (necesita internet)
        const c = await changeOnlinePassword(p1.value);
        if (!c.ok) { err.textContent = c.message; return false; }
        try { rec = await SEC.hashPassword(p1.value); return true; } catch (e) { err.textContent = e.message; return false; }
      },
    }],
    onOpen: () => cur.focus(),
  });
  if (res === 'ok' && rec) {
    const wasRemembered = isRemembered();
    mutate((s) => { s.account = { ...keepEmail(s.account), username: s.account.username, ...rec }; }); // la huella anterior se descarta
    if (wasRemembered) await rememberDevice(); // este dispositivo sigue dentro, con un token nuevo
    else store.clearRemember();
    toast('Contraseña actualizada.', 'good');
  }
}

/**
 * Eliminar la cuenta desde la app (lo exigen Apple, regla 5.1.1(v), y Google Play).
 * Pide la contraseña con el mismo bloqueo por intentos que el inicio de sesión.
 */
export async function deleteAccountFlow() {
  const hasAccount = !!state.account;
  const oauthAcc = !!(state.account && state.account.oauth);
  const delName = h('input', { type: 'text', class: 'acc-input', id: 'delName', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', maxlength: '20', 'aria-label': 'Tu nombre de usuario' });
  const pass = h('input', { type: 'password', class: 'acc-input', id: 'delPass', autocomplete: 'current-password', maxlength: '64', 'aria-label': 'Tu contraseña' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  const res = await openDialog({
    title: hasAccount ? '¿Eliminar tu cuenta?' : '¿Borrar los datos de este dispositivo?',
    body: [
      h('p', { class: 'dlg__text', text: 'Se borran para siempre tu cuenta, tu rango, tus temporadas, tu calendario, tus logros y tus ajustes. No se puede deshacer.' }),
      // (v4.7.0) Borrar la cuenta no cancela la suscripción de Google Play (eso solo lo puede hacer Google Play)
      hasPlaySubscription() ? h('p', { class: 'dlg__text premium__warn', id: 'delPlayWarn', text: 'Tienes una suscripción de Google Play: eliminar tu cuenta NO la cancela. Cancélala primero en Google Play → Suscripciones.' }) : null,
      hasLifetime() ? h('p', { class: 'dlg__text premium__warn', id: 'delLifetimeWarn', text: 'Tienes Premium de por vida: va unido a esta cuenta, así que si la eliminas lo pierdes.' }) : null,
      hasAccount && !oauthAcc ? [h('label', { class: 'pin-label', for: 'delPass', text: 'Escribe tu contraseña para confirmar' }), pass] : null,
      // (v4.9.0) Cuenta con Google/Microsoft/Discord: no tiene contraseña de FrostPom, se escribe el nombre
      oauthAcc ? [h('label', { class: 'pin-label', for: 'delName', text: 'Escribe tu nombre de usuario para confirmar' }), delName] : null,
      err,
    ],
    actions: [
      { label: 'Cancelar', value: 'cancel' },
      {
        label: hasAccount ? 'Eliminar mi cuenta' : 'Borrar todo', value: 'ok', variant: 'btn--coral', primary: true,
        validate: async () => {
          if (!hasAccount) return true;
          if (oauthAcc) {
            if (delName.value.trim().toLowerCase() !== state.account.username.toLowerCase()) { err.textContent = tr('Ese no es tu nombre de usuario.'); return false; }
          } else {
            const v = await verifyWithGuard(pass.value, { wrong: 'La contraseña no es correcta.' });
            if (!v.ok) { err.textContent = v.message; pass.value = ''; return false; }
          }
          // Cuenta en línea: se borra completa en el servidor (progreso, ranking y la cuenta)
          const d = await deleteOnlineAccount();
          if (!d.ok) { err.textContent = d.message; return false; }
          return true;
        },
      },
    ],
    onOpen: () => (oauthAcc ? delName.focus() : hasAccount ? pass.focus() : null),
  });
  if (res !== 'ok') return;
  await deleteBoardOnAccountDelete(); // el ranking global también (si hay internet)
  store.wipe({ final: true });
  location.reload();
}

/**
 * Primera vez, en dos pasos:
 *  1) cuenta (usuario y contraseña) y nacionalidad;
 *  2) una vista aparte para la foto de perfil (opcional).
 * El animal del avatar se asigna al azar: no se elige de una lista. Si el usuario quiere
 * personalizarlo, sube una foto (o, más adelante, equipa un compañero que haya ganado).
 * La duración de las sesiones se elige después, en Enfocar.
 */
/**
 * (v6.0.0) Aurora: cómo entró la última vez en este equipo ('google', 'microsoft', 'discord' o
 * 'password'), para la etiqueta «Último uso» de la entrada. Se anota al entrar (markUnlocked).
 */
const LAST_KEY = 'last_login';
export const lastLogin = () => store.pref.get(LAST_KEY) || '';
export function noteLastLogin() {
  const a = state.account;
  if (a && a.username) store.pref.set(LAST_KEY, a.oauth || 'password');
}

/**
 * (v6.0.0) La entrada (NA-bienvenida): arriba el dibujo del ártico con la fogata y, a la altura del
 * pulgar, Google, Microsoft y Discord como botones principales; «Crear cuenta con un nombre» es un
 * botón aparte, más tranquilo, que abre el formulario. Abajo, los términos y la privacidad.
 * Devuelve { kind: 'oauth', id } | { kind: 'create' } | { kind: 'signin' }.
 */
async function entryScreen() {
  const last = lastLogin();
  const err = h('p', { class: 'form-error', role: 'alert' });
  let pick = null;
  const badge = () => h('span', { class: 'entry__badge', text: 'Último uso' });
  const list = providers();
  const btns = list.map((p) => {
    const logo = h('img', { class: 'entry__logo', src: `assets/oauth/${p.id}.svg`, alt: '', width: '22', height: '22', 'aria-hidden': 'true' });
    logo.addEventListener('error', () => logo.remove());
    return h('button', {
      type: 'button', class: `entry__btn entry__btn--${p.id}`, id: `entry-${p.id}`, 'data-provider': p.id,
      onclick: (e) => { pick = { kind: 'oauth', id: p.id }; e.currentTarget.closest('dialog').close('pick'); },
    }, logo, h('span', { text: t('Continuar con {name}', { name: p.label }) }), last === p.id ? badge() : null);
  });
  const link = (page, label) => h('a', { class: 'link-btn', href: page, target: '_blank', rel: 'noopener', 'data-page': page }, label);
  const r = await openDialog({
    className: 'dlg--onb dlg--gate gate--entry',
    dismissable: false,
    body: [
      h('div', { class: 'entry', role: 'group', 'aria-label': tr('Formas de entrar') },
        h('h2', { class: 'entry__title', id: 'dlgTitle', text: 'Estudia con tu manada' }),
        h('p', { class: 'entry__sub', text: 'Pomodoros tranquilos junto a la fogata, con tus amigos del polo.' }),
        ...btns,
        h('button', { type: 'button', class: 'entry__btn entry__btn--create', id: 'entryCreate', onclick: (e) => { pick = { kind: 'create' }; e.currentTarget.closest('dialog').close('pick'); } },
          h('span', {}, tr('o crea tu cuenta con un nombre'), ' · ', h('b', { text: 'Empezar' })), last === 'password' ? badge() : null),
        err,
        h('p', { class: 'signin-switch' }, h('button', { type: 'button', class: 'link-btn', id: 'toSignIn', onclick: (e) => { pick = { kind: 'signin' }; e.currentTarget.closest('dialog').close('pick'); } }, '¿Ya tienes cuenta? Inicia sesión'))),
    ],
    footer: [h('p', { class: 'entry__legal' }, link('privacidad.html', 'Privacidad'), h('span', { 'aria-hidden': 'true', text: ' · ' }), link('terminos.html', 'Términos'))],
    onOpen: (dlg) => {
      document.documentElement.classList.add('gate-entry');
      dlg.addEventListener('close', () => document.documentElement.classList.remove('gate-entry'), { once: true });
      const n = takeOAuthNotice();
      if (n) err.textContent = n;
      const first = dlg.querySelector('.entry__btn');
      if (first) first.focus({ preventScroll: true });
    },
  });
  return r === 'pick' && pick ? pick : { kind: 'create' };
}

/** Crear la cuenta con Google, Microsoft o Discord (la edad va ANTES de salir: es desde los 13). */
async function joinWithOAuth(pick, country, keep) {
  skipPaywallToday();
  const born = pick.born || (await askBirthFirst(pick.id));
  if (!born) return onboarding();
  if (!BOARD.oldEnough(born)) {
    setOAuthNotice(tr('Entrar con otra cuenta es desde los 13 años. Crea tu cuenta con un nombre y una contraseña: se queda en este equipo.'));
    return onboarding();
  }
  const o = await startOAuth(pick.id, { intent: 'join', birth: born, country, keep });
  if (o.ok && (await oauthEnter(o.session, o.pending))) return;
  setOAuthNotice(oauthFailText(o)); // se dice dentro de la entrada
  return onboarding();
}

export async function onboarding() {
  // Acaba de cerrar sesión en una cuenta en línea: primero "Inicia sesión" (con la flecha se crea una cuenta)
  const left = SYNC.enabled() ? justSignedOut() : null;
  if (left !== null) {
    skipPaywallToday();
    if (await signInFlow(left, { signedOut: true })) return;
  }
  // (v6.0.0) Aurora: la bienvenida animada (solo la primera vez) y la entrada con Google, Microsoft o
  // Discord. «Crear cuenta con un nombre» abre el formulario de 2 pasos.
  const entry = SYNC.enabled() && !migrated && providers().length > 0;
  if (entry && !welcomeSeen() && !lastLogin()) { // el recorrido es solo para un equipo donde nadie ha entrado
    if ((await welcomeTour()) === 'signin') {
      skipPaywallToday();
      if (await signInFlow()) return;
      return onboarding();
    }
  }
  if (entry) {
    const e = await entryScreen();
    if (e.kind === 'signin') {
      skipPaywallToday();
      if (await signInFlow()) return;
      return onboarding();
    }
    if (e.kind === 'oauth') return joinWithOAuth({ id: e.id, born: '' }, state.profile.country || '', true);
  }
  // Si viene de la versión anterior conserva su animal; si es nuevo, uno al azar.
  const avatar = state.profile.nick && state.profile.avatar ? state.profile.avatar : makeNickname().avatar;
  const acc = accountFields({ withEmail: true, withBirth: true, initialName: '' });
  let accRec = null;
  let country = state.profile.country || '';
  const r = G.rankForXp(state.progress.xp);
  const keep = keepSignedInField('onbKeep');
  let oauthPick = null;
  function pickOAuth(id) {
    // 13+: si ya eligió el mes y el año, se revisa aquí; si no, se pregunta en el paso siguiente
    const born = acc.birthValue();
    if (born && !BOARD.oldEnough(born)) { acc.setError(tr('Entrar con otra cuenta es desde los 13 años. Crea tu cuenta con un nombre y una contraseña: se queda en este equipo.')); return; }
    if (born && !acc.guardianOk(born)) { acc.setError(tr(GUARDIAN_MISSING)); acc.focusGuardian(); return; }
    oauthPick = { id, born };
    dlg.close('oauth');
  }
  // (v6.0.0) AV-crear-cuenta y AV-crear-cuenta-2: el formulario en 2 pasos dentro de la misma ventana
  // (nada de la validación cambia: «Crear cuenta» revisa todo otra vez al final).
  const step1 = h('div', { class: 'pin-form gate-card onb-step', id: 'onbStep1' }, h('div', { class: 'onb__acc' }, ...acc.nodes1));
  const step2 = h('div', { class: 'pin-form gate-card onb-step', id: 'onbStep2', hidden: true },
    h('div', { class: 'onb__acc' }, ...acc.nodes2),
    h('label', { class: 'onb__label', text: 'País o región' }),
    countryPicker(country, (v) => { country = v; }));
  // (AV-crear-cuenta-2) La segunda tarjeta: la sesión, lo que aceptas y el botón
  const step2b = h('div', { class: 'pin-form gate-card onb-step', hidden: true }, keep.field, h('div', { id: 'onbHelp' }, consentLine()));
  step1.append(acc.err);
  const nextHint = h('p', { class: 'onb-next', id: 'onbNextHint', text: 'Sigue: fecha de nacimiento, correo y país' });
  let step = 1;
  const HEAD = {
    1: { kicker: migrated ? '' : '¡Hola!', title: migrated ? '¡Tu app subió de nivel!' : 'Crea tu cuenta', sub: migrated ? '' : 'de estudio en FrostPom', art: () => gateArt('mint', companion('zorro-artico', { size: 118 })) },
    2: { kicker: 'Paso 2 · tus datos', title: 'Casi listo', sub: '', art: () => gateArt('lavender', penguin('amor', { size: 120 })) },
  };
  // «Continuar» es también la palabra del reloj en pausa («Resume» en inglés): en los demás idiomas se usa la de «Seguir»
  const nextLabel = () => (isSpanish ? 'Continuar' : tr('Seguir'));
  function showStep(n, box) {
    step = n;
    step1.hidden = n !== 1;
    step2.hidden = n !== 2;
    step2b.hidden = n !== 2;
    const quick = box.querySelector('.oauth');
    if (quick) quick.hidden = n !== 1;
    const swap = box.querySelector('.signin-switch');
    if (swap) swap.hidden = n !== 1;
    gateNotice('');
    placeGateActions(); // el botón (Continuar o Crear cuenta) se muda a la tarjeta del paso que se ve
    nextHint.hidden = n !== 1;
    if (!acc.err.textContent) (n === 1 ? step1 : step2).append(acc.err);
    const head = HEAD[n];
    const k = box.querySelector('.gate-head__kicker');
    if (k) { k.textContent = tr(head.kicker); k.hidden = !head.kicker; }
    const ti = box.querySelector('#dlgTitle');
    if (ti) ti.textContent = tr(head.title);
    const sub = box.querySelector('.gate-head__sub');
    if (sub) { sub.textContent = tr(head.sub); sub.hidden = !head.sub; }
    const art = box.querySelector('.gate-art');
    if (art) art.replaceChildren(head.art());
    // Sin la entrada (sin cuenta en línea), la flecha solo existe en el paso 2, para volver al 1
    const back = box.querySelector('#dlgBack');
    if (back && !entry) back.hidden = n === 1;
    const pill = box.querySelector('.gate-steps');
    if (pill) { pill.dataset.step = String(n); pill.querySelector('b').textContent = isolateLtr(`${n} / 2`); }
    const btn = box.querySelector('.dlg__actions [data-primary]');
    if (btn && btn.firstChild) btn.firstChild.textContent = n === 1 ? nextLabel() : tr('Crear cuenta');
  }
  const form = {
    className: 'dlg--onb dlg--gate gate--create',
    dismissable: false,
    back: 'entry', // (en el paso 2 la flecha vuelve al paso 1; sin entrada, en el paso 1 se esconde)
    kicker: HEAD[1].kicker,
    title: HEAD[1].title,
    sub: HEAD[1].sub,
    art: HEAD[1].art(),
    body: [
      migrated ? h('p', { class: 'dlg__text', text: t('Trajimos tu progreso de la versión anterior: ya eres {rank} con {xp} XP.', { rank: r.name, xp: fmtInt(state.progress.xp) }) }) : null,
      SYNC.enabled() ? oauthButtons(pickOAuth, { lead: 'Continúa con', after: 'o con un nombre y una contraseña' }) : null,
      step1,
      step2,
      step2b,
    ],
    footer: [
      // Cuentas en línea (v4.0): quien ya tiene cuenta entra con su correo desde aquí
      SYNC.enabled() && !migrated
        ? h('p', { class: 'signin-switch' }, h('button', { type: 'button', class: 'link-btn', id: 'toSignIn', onclick: () => dlg.close('signin') }, '¿Ya tienes cuenta? Inicia sesión'))
        : null,
      nextHint,
    ],
    actions: [{
      label: nextLabel(), value: 'ok', variant: 'btn--gold btn--xl', primary: true,
      validate: async (btn) => {
        const box = btn.closest('.dlg__box');
        if (step === 1) {
          if (acc.validateStep1()) { showStep(2, box); const f = step2.querySelector('select, input'); if (f) f.focus(); }
          return false;
        }
        accRec = await acc.validate();
        // Si lo que falla es del paso 1 (por ejemplo, el nombre ya lo usa otra persona), se vuelve a él
        if (!accRec && step1.contains(acc.err)) { showStep(1, box); acc.showError(); }
        return !!accRec;
      },
    }],
    onOpen: (d) => {
      const box = d.querySelector('.dlg__box');
      // «1 / 2» arriba a la derecha y la flecha del paso 2 vuelve al paso 1 (no a la entrada)
      const top = box.querySelector('.gate-top');
      if (top) top.append(h('span', { class: 'gate-steps', dataset: { step: '1' }, 'aria-hidden': 'true' }, h('i', {}), h('i', {}), h('b', { text: isolateLtr('1 / 2') })));
      d.addEventListener('click', (ev) => {
        if (step === 2 && ev.target.closest('#dlgBack')) { ev.stopPropagation(); ev.preventDefault(); showStep(1, box); acc.focus(); }
      }, true);
      showStep(step, box);
      const n = takeOAuthNotice(); // (v4.9.0) por qué no se pudo entrar con Google…
      if (n) gateNotice(n);
      acc.focus();
    },
  };
  let res;
  let knownMail = ''; // (v6.0.0) ya tenía cuenta con este correo: se entra con él ya escrito
  for (;;) { // (v5.3.0) si vuelve del código del correo, la misma bienvenida (con lo escrito) se abre otra vez
    res = await openDialog(form);
    if (res !== 'ok' || !accRec) break;
    const typed = accRec.email || '';
    if (await confirmEmailStep(acc, accRec, () => { res = 'signin'; knownMail = typed; })) break;
    accRec = null;
    if (res === 'signin') break;
  }
  if (res === 'entry') return onboarding();
  if (res === 'signin') {
    skipPaywallToday();
    if (await signInFlow(knownMail)) return; // entró con su cuenta y trajo su progreso
    return onboarding(); // tocó la flecha para volver
  }
  if (res === 'oauth' && oauthPick) return joinWithOAuth(oauthPick, country, keep.box.checked);
  if (res !== 'ok' || !accRec) return onboarding();
  skipPaywallToday();
  if (CLOUD.isConfigured() && accRec.birth && !BOARD.oldEnough(accRec.birth) && (await localAccountNote()) === 'back') { accRec = null; return onboarding(); }
  // (v6.0.0) AN-exito: mientras se termina de guardar, la carga con Zorrito; después, «¡Cuenta creada!»
  const finishing = (async () => {
    // La cuenta se guarda YA: si la app se cierra en el paso de la foto, no se pierde nada.
    mutate((s) => {
      s.profile.nick = accRec.username;
      s.account = accRec;
      s.profile.avatar = avatar;
      s.profile.onboarded = true;
      s.profile.country = country;
    });
    markUnlocked();
    if (keep.box.checked) await rememberDevice();
    if (accRec.online) afterOnlineCreated(acc.session()); // cuenta en línea: guarda la sesión y sube el progreso
    else if (accRec.email && !accRec.cloudPending) linkEmailQuietly(accRec.email);
  })();
  await accountCreated(accRec.username, finishing);
  const photo = await photoStep(accRec.username, avatar);
  if (photo) {
    mutate((s) => { s.profile.photo = photo; });
    toast('¡Foto de perfil lista!', 'good', { icon: pic('foto', 24) });
  }
}

/**
 * (v6.0.0) AN-exito: «Creando tu cuenta… · Guardando tu progreso… · Preparando a Zorrito…» mientras
 * termina `work` (lo que de verdad falta guardar), y después el check dorado, «¡Cuenta creada!» y
 * «Empezar». Los mensajes cambian cada 1,15 s; si el trabajo termina antes, se ve al menos el primero.
 */
async function accountCreated(username, work) {
  const steps = ['Creando tu cuenta', 'Guardando tu progreso', 'Preparando a tu compañero'];
  const line = h('p', { class: 'exito__line', 'aria-live': 'polite' }, h('span', { class: 'exito__text', text: steps[0] }), h('span', { class: 'exito__dots', 'aria-hidden': 'true' }, h('i', {}), h('i', {}), h('i', {})));
  const bar = h('span', { class: 'exito__bar', 'aria-hidden': 'true' }, h('i', {}));
  const loading = h('div', { class: 'exito__loading' },
    h('span', { class: 'exito__ring', 'aria-hidden': 'true' }, h('span', { class: 'exito__arc' }), h('span', { class: 'exito__pet' }, companion('zorro-artico', { size: 96 }))),
    line, bar);
  const done = h('div', { class: 'exito__done', hidden: true },
    h('span', { class: 'exito__check', 'aria-hidden': 'true' }, svgCheck()),
    h('h2', { class: 'rankup__name exito__title', id: 'dlgTitle', text: '¡Cuenta creada!' }),
    h('p', { class: 'rankup__tagline', text: t('Bienvenido a FrostPom, {name}', { name: username }) }),
    h('span', { class: 'exito__pets', 'aria-hidden': 'true' }, companion('zorro-artico', { size: 64 })));
  await openDialog({
    className: 'dlg--rankup dlg--exito',
    dismissable: false,
    body: [h('div', { class: 'exito' }, loading, done)],
    actions: [{ label: 'Empezar', value: 'ok', variant: 'btn--gold btn--xl', primary: true }],
    onOpen: async (d) => {
      const btn = d.querySelector('[data-primary]');
      btn.hidden = true;
      const calm = FX.motionOff();
      let n = 0;
      const tick = setInterval(() => {
        n = Math.min(steps.length - 1, n + 1);
        line.firstChild.textContent = tr(steps[n]);
      }, 1150);
      await Promise.all([work.catch(() => {}), new Promise((res) => setTimeout(res, calm ? 300 : 1200))]);
      clearInterval(tick);
      loading.hidden = true;
      done.hidden = false;
      FX.sfx.achievement();
      FX.buzz([30, 40, 70]);
      btn.hidden = false;
      btn.focus();
    },
  });
}

const svgCheck = () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 64 64');
  s.setAttribute('focusable', 'false');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', 'M18 33l10 10 19-21');
  p.setAttribute('class', 'exito__tick');
  s.append(p);
  return s;
};

/** (Aurora, AV-cuenta-local) Menos de 13 años: la cuenta vive solo en este dispositivo, y se dice antes de empezar. */
function localAccountNote() {
  return openDialog({
    className: 'dlg--onb dlg--gate gate--center',
    dismissable: false,
    title: 'Tu cuenta se queda aquí',
    sub: 'Como tienes menos de 13 años, tu progreso se guarda solo en este dispositivo.',
    art: gateHello('¡Hola!'),
    body: [h('div', { class: 'pin-form gate-card' }, h('p', { class: 'acc-hint', text: 'Si cambias de teléfono o borras la app, el progreso no se puede recuperar.' }))],
    footer: h('p', { class: 'signin-switch' }, h('button', { type: 'button', class: 'link-btn', onclick: () => dlg.close('back') }, 'Volver')),
    actions: [{ label: 'Empezar a estudiar', value: 'ok', variant: 'btn--gold', primary: true }],
  });
}

/** (v4.9.0) Antes de crear la cuenta con Google…: el mes y el año (la misma pregunta neutra del registro). */
async function askBirthFirst(provider) {
  const birth = birthField('oaFirstBirth', '', { hint: false });
  const guardian = guardianField('oaFirstGuardian'); // (v5.0.0) 13 a 17 años
  birth.onChange(() => guardian.update(birth.value()));
  const err = h('p', { class: 'form-error', role: 'alert' });
  let born = '';
  const res = await openDialog({
    className: 'dlg--onb dlg--gate gate--center',
    dismissable: false,
    back: 'back',
    title: '¿Cuándo naciste?',
    sub: t('Lo pedimos una sola vez para cuidar tu cuenta antes de conectar con {name}.', { name: providerLabel(provider) }),
    art: gateHello('Una vez'),
    footer: h('p', { class: 'signin-switch' }, h('button', { type: 'button', class: 'link-btn', onclick: () => dlg.close('back') }, 'Volver')),
    body: [
      h('div', { class: 'pin-form gate-card' }, birth.nodes, guardian.node, err),
    ],
    actions: [{ label: t('Continuar con {name}', { name: providerLabel(provider) }), value: 'ok', variant: 'btn--gold', primary: true, validate: () => {
      born = birth.value();
      if (!born) { err.textContent = tr('Elige el mes y el año en que naciste.'); return false; }
      if (!guardian.ok(born)) { err.textContent = tr(GUARDIAN_MISSING); guardian.focus(); return false; }
      return true;
    } }],
  });
  return res === 'ok' ? born : '';
}

/** Paso 2 del registro: foto de perfil opcional. Devuelve la foto (data URL) o null.
 *  (v6.0.0) AV-foto: el círculo grande con la cámara, «Mi foto» / «Mi compañero» y «Guardar y empezar». */
function photoStep(username, avatar) {
  let crop = null;
  const face = () => h('span', { class: 'avatar avatar--hero' }, avatarPic(avatar, 168));
  const stage = h('div', { class: 'onb-photo__stage' }, face());
  const err = h('p', { class: 'form-error', role: 'alert' });
  const hint = h('p', { class: 'dlg__note onb-photo__hint', text: 'Si prefieres no subir una foto, te acompañará este animal. Puedes cambiarla cuando quieras en tu perfil.' });
  const choose = async () => {
    err.textContent = '';
    const got = await chooseAndLoad();
    if (!got) return;
    if (got.error) { err.textContent = got.error; return; }
    if (crop) crop.close();
    crop = photoCropper(got.bmp, { id: 'onbZoom' });
    stage.replaceChildren(crop.el, cam);
    hint.textContent = tr('Arrastra para encuadrar y usa el zoom. Puedes cambiarla cuando quieras en Perfil.');
    pickBtn.replaceChildren(icon('camera', 18), tr('Elegir otra foto'));
    setMode('photo');
    crop.focus();
  };
  const cam = h('button', { type: 'button', class: 'onb-photo__cam', 'aria-label': tr('Elegir una foto'), title: tr('Elegir una foto'), onclick: choose }, icon('camera', 22));
  stage.append(cam);
  const pickBtn = h('button', { type: 'button', class: 'btn btn--paper onb-photo__opt', id: 'onbPhotoBtn', 'aria-pressed': 'false', onclick: choose }, icon('camera', 18), 'Mi foto');
  const compBtn = h('button', { type: 'button', class: 'btn btn--paper onb-photo__opt', id: 'onbPhotoComp', 'aria-pressed': 'true', onclick: () => {
    if (crop) { crop.close(); crop = null; }
    stage.replaceChildren(face(), cam);
    pickBtn.replaceChildren(icon('camera', 18), tr('Mi foto'));
    err.textContent = '';
    setMode('comp');
  } }, h('span', { class: 'onb-photo__mini' }, avatarPic(avatar, 22)), 'Mi compañero');
  function setMode(m) {
    pickBtn.setAttribute('aria-pressed', String(m === 'photo'));
    compBtn.setAttribute('aria-pressed', String(m === 'comp'));
  }
  let result = null;
  return openDialog({
    className: 'dlg--onb dlg--onb-photo dlg--gate gate--photo',
    kicker: t('¡Bienvenido, {name}!', { name: username }),
    title: 'Ponle cara a tu perfil',
    topAction: { label: tr('Ahora no'), value: 'skip' },
    body: [
      stage,
      h('div', { class: 'onb-photo__pick', role: 'group', 'aria-label': tr('Cómo te ven en tu perfil') }, pickBtn, compBtn),
      err,
    ],
    footer: h('div', { class: 'onb-photo__foot' }, hint, h('p', { class: 'dlg__note onb-photo__hint', text: 'La foto se queda solo en este dispositivo.' })),
    actions: [
      {
        label: 'Guardar y empezar', value: 'ok', variant: 'btn--gold', primary: true,
        validate: () => {
          if (!crop) { result = null; return true; } // con tu compañero: se empieza sin foto
          result = crop.toDataURL();
          if (!result) err.textContent = tr('No pudimos guardar esa foto. Prueba con otra.');
          return !!result;
        },
      },
    ],
    onOpen: () => pickBtn.focus(),
  }).then((v) => {
    if (crop) crop.close();
    return v === 'ok' ? result : null;
  });
}

// =====================================================================
// Correo de recuperación (Supabase). La contraseña de FrostPom nunca sale del dispositivo:
// el correo solo sirve para demostrar, con un código, que la cuenta es tuya.
// =====================================================================
// Lo que se conserva de la cuenta al cambiar la contraseña: el correo y la fecha de nacimiento.
const keepEmail = (acc) => ({
  ...(acc && acc.email ? { email: acc.email, emailLinked: acc.emailLinked === true } : {}),
  ...(acc && acc.birth ? { birth: acc.birth } : {}),
  ...(acc && acc.online ? { online: true } : {}),
  ...(acc && acc.cloudPending ? { cloudPending: true } : {}),
});

/** Registra el correo en Supabase sin interrumpir (al crear la cuenta). */
async function linkEmailQuietly(email) {
  if (!BOARD.canLinkEmail(state.account)) return; // menores de 13 o edad desconocida: no sale del dispositivo
  try {
    await CLOUD.linkEmail(email);
    mutate((s) => { if (s.account && s.account.email === email) s.account.emailLinked = true; });
    adoptEmailSession(CLOUD.linkEmail.lastSession);
  } catch (e) {
    toast('No pudimos conectar tu correo ahora. Puedes hacerlo en Ajustes → Tu cuenta.', 'warn', { ms: 6000 });
  }
}

/** Ajustes → Tu cuenta: agregar o cambiar el correo de recuperación (pide la contraseña). */
export async function emailFlow() {
  if (!CLOUD.isConfigured() || !BOARD.canLinkEmail(state.account)) return;
  const cur = state.account.email || '';
  const mail = h('input', { type: 'email', class: 'acc-input', id: 'mailNew', maxlength: '254', autocomplete: 'email', autocapitalize: 'off', spellcheck: 'false', inputmode: 'email', value: cur, placeholder: 'tucorreo@ejemplo.com' });
  const pass = h('input', { type: 'password', class: 'acc-input', id: 'mailPass', autocomplete: 'current-password', maxlength: '64' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  let saved = '';
  const res = await openDialog({
    title: 'Correo de recuperación',
    body: [
      h('p', { class: 'dlg__text', text: 'Lo usamos solo para que recuperes tu cuenta si olvidas la contraseña. Te mandaremos un código para confirmarlo.' }),
      h('label', { class: 'pin-label', for: 'mailNew', text: 'Tu correo' }), mail,
      h('label', { class: 'pin-label', for: 'mailPass', text: 'Tu contraseña actual' }), pass,
      err,
    ],
    actions: [
      { label: 'Cancelar', value: 'cancel' },
      {
        label: 'Guardar', value: 'ok', variant: 'btn--gold', primary: true,
        validate: async () => {
          const e = CLOUD.cleanEmail(mail.value);
          if (!e) { err.textContent = tr('Revisa el correo: parece que está mal escrito.'); mail.focus(); return false; }
          const v = await verifyWithGuard(pass.value, { wrong: 'La contraseña no es correcta.' });
          if (!v.ok) { err.textContent = v.message; pass.value = ''; return false; }
          err.textContent = tr('Conectando…');
          try { saved = await CLOUD.linkEmail(e); return true; } catch (x) { err.textContent = CLOUD.errorText(x); return false; }
        },
      },
    ],
    onOpen: () => mail.focus(),
  });
  if (res === 'ok' && saved) {
    mutate((s) => { s.account.email = saved; s.account.emailLinked = true; });
    adoptEmailSession(CLOUD.linkEmail.lastSession);
    toast('Correo guardado. Ya puedes recuperar tu contraseña.', 'good');
  }
}

/** Quitar el correo de este dispositivo (en el servidor se borra pidiéndolo a soporte). */
export async function removeEmailFlow() {
  if (!state.account || !state.account.email) return;
  const ok = await confirmDialog('¿Quitar el correo?', 'Si olvidas la contraseña ya no podrás recuperarla; solo empezar de nuevo.', 'Quitar correo');
  if (ok) mutate((s) => { delete s.account.email; delete s.account.emailLinked; });
}

/**
 * "¿Olvidaste la contraseña?": 1) escribes tu correo, 2) llega un código, 3) lo escribes con la
 * contraseña nueva. Devuelve true si la cuenta quedó con contraseña nueva y abierta.
 */
async function forgotPasswordFlow() {
  const acc = state.account;
  if (!acc.email) {
    await openDialog({
      className: 'dlg--onb dlg--gate',
      title: 'Esta cuenta no tiene correo',
      body: [h('p', { class: 'dlg__text', text: 'Sin un correo de recuperación no hay forma de comprobar que la cuenta es tuya. Puedes volver a intentarlo o usar otra cuenta.' })],
      actions: [{ label: 'Volver', value: 'back', variant: 'btn--gold', primary: true }],
    });
    return false;
  }
  // Menores de 13: no se envía nada a ningún servidor, así que no hay código que mandar
  if (!BOARD.canRecoverByEmail(acc)) {
    await openDialog({
      className: 'dlg--onb dlg--gate',
      title: 'Esta cuenta está solo en este dispositivo',
      body: [
        BOARD.isBirth(acc.birth) ? h('p', { class: 'dlg__text', text: 'Las cuentas de menores de 13 años se guardan solo en este dispositivo.' }) : null,
        h('p', { class: 'dlg__text', text: 'Si olvidas la contraseña ya no podrás recuperarla; solo empezar de nuevo.' }),
      ],
      actions: [{ label: 'Volver', value: 'back', variant: 'btn--gold', primary: true }],
    });
    return false;
  }
  // Paso 1: confirmar el correo (se muestra a medias para no revelarlo a quien tenga el equipo)
  const mail = h('input', { type: 'email', class: 'acc-input', id: 'fpMail', maxlength: '254', autocomplete: 'email', autocapitalize: 'off', spellcheck: 'false', inputmode: 'email' });
  const err1 = h('p', { class: 'form-error', role: 'alert' });
  const step1 = await openDialog({
    className: 'dlg--onb dlg--gate gate--center',
    title: 'Recupera tu contraseña',
    sub: t('Escribe el correo de tu cuenta ({mail}) y te enviaremos un código.', { mail: CLOUD.maskEmail(acc.email) }),
    art: gateHello('Te ayudo'),
    body: [
      h('form', { class: 'pin-form', onsubmit: (e) => { e.preventDefault(); $('[data-primary]', dlg).click(); } },
        h('label', { class: 'pin-label', for: 'fpMail', text: 'Correo' }), mail, err1,
        h('button', { type: 'submit', hidden: true, tabindex: '-1' })),
    ],
    actions: [
      { label: 'Volver', value: 'back' },
      {
        label: 'Enviarme el código', value: 'ok', variant: 'btn--gold', primary: true,
        validate: async () => {
          const e = CLOUD.cleanEmail(mail.value);
          if (!e) { err1.textContent = tr('Revisa el correo: parece que está mal escrito.'); return false; }
          if (e !== acc.email) { err1.textContent = tr('Ese no es el correo de esta cuenta.'); return false; }
          err1.textContent = tr('Enviando…');
          try {
            if (!acc.emailLinked) await CLOUD.linkEmail(e); // por si al crear la cuenta no había internet
            await CLOUD.sendRecoveryCode(e);
            return true;
          } catch (x) { err1.textContent = CLOUD.errorText(x); return false; }
        },
      },
    ],
    onOpen: () => { mail.focus(); CLOUD.warmOnInput([mail], acc.emailLinked ? 1 : 2); }, // (v4.5.2)
  });
  if (step1 !== 'ok') return false;
  if (!acc.emailLinked) mutate((s) => { s.account.emailLinked = true; });

  // Paso 2: el código. Paso 3: la contraseña nueva. (js/ui/recover.js)
  const step2 = await codeStep({
    email: acc.email, id: 'fpCode',
    info: '¿No llega? Revisa las carpetas de spam o promociones. El código vence a los pocos minutos.',
    send: () => CLOUD.sendRecoveryCode(acc.email),
    verify: (code) => CLOUD.verifyRecoveryCode(acc.email, code, { keep: BOARD.enabled() || isOnline() }),
  });
  if (!step2) return false;
  const ses = step2.value;
  const keep = keepSignedInField('fpKeep');
  let rec = null;
  const pass = await passwordStep({
    who: acc.username, id: 'fpPass', extra: keep.field,
    check: (a, b) => newPasswordError(a, b, acc.username),
    save: async (value) => {
      if (isOnline() && ses && typeof ses === 'object') {
        // Cuenta en línea: la contraseña nueva también sirve para entrar desde otros equipos
        await CLOUD.updatePassword(ses.access, value);
        await BOARD.adoptSession(ses);
      } else adoptEmailSession(ses); // con el ranking global: tu lugar queda en la cuenta con correo
      rec = await SEC.hashPassword(value);
    },
  });
  if (!pass || !rec) return false;
  mutate((s) => { s.account = { ...keepEmail(s.account), username: s.account.username, ...rec }; });
  store.saveGuard({ fails: 0, lockedUntil: 0 });
  store.clearRemember();
  markUnlocked();
  if (keep.box.checked) await rememberDevice();
  await readyStep({ online: isOnline() });
  return true;
}
