/*
 * FrostPom — (Aurora Editorial) recuperar la contraseña en tres pantallas cortas, como en los tableros:
 *   AV-recuperar-codigo → «Revisa tu correo»: solo el código, con «Reenviar en 0:42»;
 *   AV-nueva-contrasena → «Elige una contraseña nueva»: las dos contraseñas y lo que falta por cumplir;
 *   AV-contrasena-lista → «¡Contraseña lista!» y «Entrar».
 * Qué se le pide al servidor en cada paso lo decide quien llama (cuenta en línea: cloud-ui.js; cuenta de
 * este dispositivo: account.js).
 */
import { $, h } from './dom.js';
import { openDialog, dlg, gateArt, gateHello } from './feedback.js';
import { penguin } from './companions.js';
import { codeBoxes } from './code-boxes.js';
import * as CLOUD from '../cloud.js';
import { t, tr } from '../i18n.js';

const WAIT_S = 60; // el correo no se puede volver a pedir antes de un minuto

/** El botón de reenviar: espera un minuto y dice cuánto falta. send() pide otro código; err muestra lo que pasó. */
function resendButton(id, send, err) {
  let until = Date.now() + WAIT_S * 1000;
  let timer = 0;
  const btn = h('button', { type: 'button', class: 'link-btn', id });
  const tick = () => {
    const left = Math.ceil((until - Date.now()) / 1000);
    btn.disabled = left > 0;
    btn.classList.toggle('is-waiting', left > 0);
    btn.textContent = left > 0 ? t('Reenviar en {time}', { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` }) : tr('Reenviar el código');
    if (left <= 0) { clearInterval(timer); timer = 0; }
  };
  const start = () => { clearInterval(timer); tick(); timer = setInterval(tick, 1000); };
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    err.textContent = tr('Enviando…');
    try { await send(); err.textContent = tr('Te enviamos un código nuevo. Usa el del último correo.'); } catch (x) { err.textContent = CLOUD.errorText(x); }
    until = Date.now() + WAIT_S * 1000;
    start();
  });
  return { btn, start, stop: () => clearInterval(timer) };
}

/**
 * Paso 2: el código. verify(código) habla con el servidor (si falla, lanza el error) y send() pide otro.
 * info = el consejo de abajo. Devuelve lo que devolvió verify, o null si tocó volver.
 */
export async function codeStep({ email, id, send, verify, info }) {
  const code = h('input', { type: 'text', class: 'acc-input acc-input--code', id, inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '10', spellcheck: 'false' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  const again = resendButton(`${id}Resend`, send, err);
  let out = null;
  const res = await openDialog({
    className: 'dlg--onb dlg--gate dlg--verify',
    dismissable: false,
    back: 'back',
    kicker: 'Código para recuperar',
    title: 'Revisa tu correo',
    art: gateArt('gold', penguin('amor', { size: 112 })),
    body: [
      h('form', { class: 'pin-form code-card', onsubmit: (e) => { e.preventDefault(); $('[data-primary]', dlg).click(); } },
        h('label', { class: 'pin-label code-card__label', for: id }, tr('Código de 6 dígitos enviado a'), ' ', h('b', { text: CLOUD.maskEmail(email) })),
        codeBoxes(code, { onFull: () => { const b = $('[data-primary]', dlg); if (b) b.click(); } }),
        h('p', { class: 'code-card__hint', text: 'Pega el código o escríbelo; avanzamos solos al llenarlo' }),
        err,
        h('button', { type: 'submit', hidden: true, tabindex: '-1' })),
    ],
    footer: [
      h('div', { class: 'gate-row' }, again.btn, h('button', { type: 'button', class: 'link-btn', onclick: () => dlg.close('back') }, 'Cambiar correo')),
      h('p', { class: 'gate-info' }, h('span', { class: 'gate-info__icon', 'aria-hidden': 'true', text: 'i' }), h('span', { text: info })),
    ],
    actions: [{ label: 'Verificar código', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
      if (!/^\d{6,10}$/.test(code.value.replace(/\s+/g, ''))) { err.textContent = tr('Escribe el código de 6 dígitos que te llegó.'); code.focus(); return false; }
      err.textContent = tr('Comprobando…');
      try { out = await verify(code.value, err); return true; } catch (x) { err.textContent = CLOUD.errorText(x); code.focus(); code.select(); return false; }
    } }],
    onOpen: () => { again.start(); code.focus(); },
  });
  again.stop();
  return res === 'ok' ? { value: out } : null;
}

/** Paso 3: la contraseña nueva. check(p1, p2) devuelve el problema (o ''); save(p1, err) la guarda (o lanza el error). */
export async function passwordStep({ who, id, check, save, extra = null }) {
  const p1 = h('input', { type: 'password', class: 'acc-input', id: `${id}1`, maxlength: '64', autocomplete: 'new-password' });
  const p2 = h('input', { type: 'password', class: 'acc-input', id: `${id}2`, maxlength: '64', autocomplete: 'new-password' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  const rules = [
    ['8 caracteres o más', () => p1.value.length >= 8],
    ['Una letra y un número', () => /\p{L}/u.test(p1.value) && /\d/.test(p1.value)],
    ['Las dos son iguales', () => !!p1.value && p1.value === p2.value],
  ].map(([label, ok]) => ({ ok, el: h('li', { class: 'pass-rules__item' }, h('span', { text: label })) }));
  const paint = () => rules.forEach((r) => r.el.classList.toggle('is-ok', r.ok()));
  for (const p of [p1, p2]) p.addEventListener('input', () => { err.textContent = ''; paint(); });
  const res = await openDialog({
    className: 'dlg--onb dlg--gate gate--center',
    dismissable: false,
    back: 'back',
    title: 'Elige una contraseña nueva',
    sub: t('Para la cuenta {name}.', { name: who }),
    body: [
      h('form', { class: 'pin-form gate-card', onsubmit: (e) => { e.preventDefault(); $('[data-primary]', dlg).click(); } },
        h('label', { class: 'pin-label', for: `${id}1`, text: 'Contraseña nueva' }), p1,
        h('label', { class: 'pin-label', for: `${id}2`, text: 'Repite la contraseña' }), p2,
        h('ul', { class: 'pass-rules' }, rules.map((r) => r.el)),
        err, extra,
        h('button', { type: 'submit', hidden: true, tabindex: '-1' })),
    ],
    actions: [{ label: 'Guardar contraseña', value: 'ok', variant: 'btn--gold', primary: true, validate: async () => {
      const problem = check(p1.value, p2.value);
      if (problem) { err.textContent = tr(problem); p1.focus(); return false; }
      err.textContent = tr('Guardando…');
      try { await save(p1.value, err); return true; } catch (x) { err.textContent = CLOUD.errorText(x); return false; }
    } }],
    onOpen: () => p1.focus(),
  });
  return res === 'ok' ? p1.value : null;
}

/** Paso 4: «¡Contraseña lista!». */
export function readyStep({ online = true } = {}) {
  return openDialog({
    className: 'dlg--onb dlg--gate gate--center',
    dismissable: false,
    title: '¡Contraseña lista!',
    sub: online ? 'Ya puedes entrar con tu contraseña nueva. Cerramos la sesión en tus otros dispositivos.' : 'Ya puedes entrar con tu contraseña nueva.',
    art: gateHello('¡Bien!'),
    body: [h('div', { class: 'pin-form gate-card' })],
    actions: [{ label: 'Entrar', value: 'ok', variant: 'btn--gold', primary: true }],
  });
}
