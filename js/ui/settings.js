/*
 * FrostPom — vista Ajustes: cuenta, región, sonido, recordatorios, temporizador,
 * límite saludable, ranking y guardado automático.
 * Ya no hay copias manuales ni "borrar todo": el progreso se guarda solo, y cada temporada
 * (season.js) archiva lo viejo. Solo queda "Eliminar mi cuenta", que exigen Apple y Google.
 */
import * as U from '../util.js';
import * as C from '../catalog.js';
import { config } from '../config.js';
import { pic } from './pics.js';
import * as FX from './effects.js';
import { widgetTour } from './welcome.js';
import { askNotificationsCard } from './notify-ask.js';
import { $, $$, h } from './dom.js';
import { toast } from './feedback.js';
import { onBoardToggle } from './board-ui.js';
import { renderCloudSettings, onCloudButton } from './cloud-ui.js';
import * as BOARD from '../board.js';
import { renderSound } from './sound.js';
import { renderReminders } from './reminders.js';
import { updatePhase } from './hud.js';
import { wakeLock } from './focus.js';
import { changePasswordFlow, logout, deleteAccountFlow, rememberDevice, forgetDevice, isRemembered, emailFlow, removeEmailFlow } from './account.js';
import * as CLOUD from '../cloud.js';
import { state, store, mutate, today, session, lastSavedAt } from './context.js';
import { t, tr, lang, setLang, LANGS } from '../i18n.js';
import { notificationPermission } from '../native.js';
import { isNative, enableFromSettings, notifPlayer, setNotifPlayer } from './native-ui.js';
import { isAndroid } from '../native.js';

export function renderSettings() {
  renderSound();
  renderReminders();
  const reg = $('#setRegion');
  if (!reg.options.length) reg.append(...C.REGIONS.map((r) => h('option', { value: r.id, text: r.name })));
  reg.value = state.settings.timeZone || '';
  $('#accStatus').textContent = state.account ? t('Tu usuario es {name}.', { name: state.account.username }) : tr('Aún no tienes cuenta. Créala para proteger tu progreso con contraseña.');
  const theme = state.settings.theme || 'auto';
  $$('#setTheme .ae-seg__btn').forEach((b) => { const on = b.dataset.themeOpt === theme; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
  $('#accPassLabel').textContent = tr(state.account ? 'Cambiar contraseña' : 'Crear cuenta');
  // (v4.9.0) Con Google, Microsoft o Discord no hay contraseña de FrostPom que cambiar
  $('#accPassBtn').hidden = !!(state.account && state.account.oauth);
  const mail = state.account && state.account.email;
  // Menores de 13 (o edad desconocida): no se ofrece agregar un correo. Si quedó uno de antes, se puede quitar.
  const canMail = BOARD.canLinkEmail(state.account);
  $('#accMailRow').hidden = !CLOUD.isConfigured() || !(canMail || mail);
  $('#accMailBtn').hidden = !canMail;
  $('#accMailText').textContent = mail ? CLOUD.maskEmail(mail) : tr('Sin correo: si olvidas la contraseña no podrás recuperarla.');
  $('#accMailBtn').textContent = tr(mail ? 'Cambiar correo' : 'Agregar correo');
  $('#accMailRemove').hidden = !mail;
  renderCloudSettings(); // cuenta en línea (v4.0): conectar, salir de este equipo…
  $('#accLogoutBtn').hidden = !state.account;
  $('#rememberRow').hidden = !state.account;
  $('#setRemember').checked = isRemembered();
  const s = state.settings;
  for (const [id, key] of TOGGLES) $(id).checked = s[key];
  $('#setAutoNext').checked = !!s.autoBreak;
  $('#capValue').textContent = U.formatMinutes(s.dailyCapMin);
  $('#setAwake').disabled = !('wakeLock' in navigator);
  // (v4.9.0) Estilo de la notificación del pomodoro: solo existe en la app de Android
  $('#playerRow').hidden = !isAndroid();
  $('#widgetTourBtn').hidden = !isAndroid(); // (v6.0.0) el tutorial del widget (AN-widget)
  $('#setPlayer').checked = notifPlayer();

  const nb = $('#notifBtn');
  if (isNative()) {
    renderNativeNotif(nb); // app de Android: el permiso del teléfono (v4.1)
  } else {
    const notice = !('Notification' in window) ? 'Notificaciones no disponibles'
      : Notification.permission === 'granted' ? 'Notificaciones activadas'
        : Notification.permission === 'denied' ? 'Notificaciones bloqueadas en el navegador' : null;
    if (notice) {
      nb.disabled = true;
      nb.textContent = tr(notice);
    }
  }

  renderSaveStatus();
  $('#appVersion').textContent = t('versión {v}', { v: config.version });
}

/** Estado del guardado automático y de la temporada actual. */
function renderSaveStatus() {
  const at = lastSavedAt();
  const status = $('#saveStatus');
  status.classList.toggle('is-off', !store.persistent);
  const text = !store.persistent
    ? 'Este navegador no deja guardar (¿modo privado?).'
    : at ? t('Guardado automático activo. Último guardado: hoy a las {time}.', { time: `${U.pad2(at.getHours())}:${U.pad2(at.getMinutes())}` }) : 'Guardado automático activo.';
  status.replaceChildren(pic(store.persistent ? 'check' : 'alerta', 22), h('span', { text })); // (v5.1.0) ícono, no emoji
}

/** Interruptores que guardan un ajuste booleano, y qué hacer después (opcional). */
const TOGGLES = [
  ['#setSound', 'sound', (on) => { if (on) { FX.setPrefs({ sound: true }); FX.sfx.start(); } }],
  ['#setVibrate', 'vibrate', (on) => { if (on) FX.buzz(40); }],
  ['#setAwake', 'keepAwake', (on) => wakeLock(on && session.running)],
  ['#setMotion', 'reduceMotion'],
  ['#setBoard', 'leaderboardOn', (on) => onBoardToggle(on).then(renderSettings)],
];

function changeCap(delta) {
  const next = U.clamp(state.settings.dailyCapMin + delta, 60, 600);
  if (next !== state.settings.dailyCapMin) mutate((s) => { s.settings.dailyCapMin = next; });
}

/** App de Android: el botón muestra el permiso del teléfono. */
async function renderNativeNotif(nb) {
  const perm = await notificationPermission();
  const notice = perm === 'granted' ? 'Notificaciones activadas'
    : perm === 'denied' ? 'Notificaciones bloqueadas: actívalas en los ajustes del teléfono'
      : perm === 'unavailable' ? 'Notificaciones no disponibles' : null;
  nb.disabled = !!notice;
  nb.textContent = tr(notice || 'Activar notificaciones');
}

async function enableNotifications() {
  if (isNative()) {
    const perm = await enableFromSettings();
    toast(perm === 'granted' ? 'Listo: te avisaremos aunque la app esté en segundo plano.' : 'No se activaron las notificaciones.', perm === 'granted' ? 'good' : 'warn');
    renderSettings();
    return;
  }
  // (v6.0.0) MOV-13: primero se explica para qué sirve; la ventana del navegador sale solo si toca «Activar»
  if (Notification.permission === 'default' && !(await askNotificationsCard())) return;
  try {
    const perm = await Notification.requestPermission();
    toast(perm === 'granted' ? 'Listo: te avisaremos aunque la app esté en segundo plano.' : 'No se activaron las notificaciones.', perm === 'granted' ? 'good' : 'warn');
  } catch {
    toast('Este navegador no permitió activar notificaciones.', 'warn');
  }
  renderSettings();
}

/** (Fase 9) Las dos páginas de Ajustes en el escritorio: Tu cuenta y Reloj y sonido (el CSS esconde la otra). */
function bindSettingsTabs() {
  const view = $('#view-ajustes');
  const tabs = [$('#setTabCuenta'), $('#setTabReloj')].filter(Boolean);
  const show = (btn) => {
    tabs.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    view.dataset.setTab = btn === tabs[1] ? 'reloj' : 'cuenta';
  };
  tabs.forEach((b) => b.addEventListener('click', () => show(b)));
  if (tabs[0]) show(tabs[0]);
}

export function bindSettings() {
  bindSettingsTabs();
  $('#widgetTourBtn').addEventListener('click', () => widgetTour());
  // (v6.0.0) Un «tic» al mover cualquier interruptor (las vibraciones solo donde pasa algo)
  document.addEventListener('change', (e) => { if (e.target.matches && e.target.matches('.switch input[type="checkbox"]')) FX.haptic('tick'); });
  for (const [id, key, after] of TOGGLES) {
    $(id).addEventListener('change', (e) => {
      mutate((s) => { s.settings[key] = e.target.checked; });
      if (after) after(e.target.checked);
    });
  }
  $$('#capStepper .stepper__btn').forEach((b) => b.addEventListener('click', () => changeCap(Number(b.dataset.cap))));
  $('#notifBtn').addEventListener('click', enableNotifications);
  $('#setPlayer').addEventListener('change', (e) => setNotifPlayer(e.target.checked));
  $('#setRegion').addEventListener('change', (e) => {
    mutate((s) => { s.settings.timeZone = e.target.value; });
    updatePhase();
  });
  $('#setAutoNext').addEventListener('change', (e) => {
    const auto = e.target.checked;
    mutate((s) => { s.settings.autoBreak = auto; s.settings.autoContinue = auto; }); // (v4.3) un solo ajuste para los dos
    toast(auto ? 'Al terminar el estudio o el descanso, lo siguiente empezará solo.' : 'Al terminar el estudio o el descanso, el reloj te esperará.', 'good');
  });
  $('#setRemember').addEventListener('change', async (e) => {
    if (e.target.checked) {
      if (await rememberDevice()) toast('Listo: no te pediremos la contraseña en este dispositivo.', 'good');
    } else {
      forgetDevice();
      toast('La próxima vez que abras FrostPom te pediremos la contraseña.');
    }
    renderSettings();
  });
  $('#accPassBtn').addEventListener('click', changePasswordFlow);
  $('#accLogoutBtn').addEventListener('click', logout);
  $('#accDeleteBtn').addEventListener('click', deleteAccountFlow);
  // (v6.0.0) Apariencia: tres botones (Automática, Clara, Oscura); las flechas se mueven entre ellos
  const themeBtns = $$('#setTheme .ae-seg__btn');
  themeBtns.forEach((b, i) => {
    b.addEventListener('click', () => mutate((s) => { s.settings.theme = b.dataset.themeOpt; }));
    b.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const rtl = document.dir === 'rtl' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') ? -1 : 1;
      const next = themeBtns[(i + d * rtl + themeBtns.length) % themeBtns.length];
      next.focus();
      next.click();
    });
  });
  // (v5.2.0) Los 15 idiomas, cada uno escrito en su idioma (lang/dir para que se lea bien)
  $('#setLang').replaceChildren(...LANGS.map((l) => { const o = document.createElement('option'); o.value = l.id; o.textContent = l.name; o.lang = l.id; if (l.dir) o.dir = l.dir; return o; }));
  $('#setLang').value = lang;
  $('#setLang').addEventListener('change', (e) => setLang(e.target.value));
  $('#accMailBtn').addEventListener('click', emailFlow);
  $('#accMailRemove').addEventListener('click', removeEmailFlow);
  $('#accCloudBtn').addEventListener('click', onCloudButton);
  document.addEventListener('frostpom:cloud', renderCloudSettings);
}
