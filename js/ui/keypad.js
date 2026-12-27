/**
 * FrostPom — (v6.0.0) Aurora: «Personalizar» con teclado (AN-personalizar).
 *
 * Una vista propia para escribir los minutos de «Mi ritmo»: Estudio y Descanso arriba, el número
 * grande en el centro (cada dígito nuevo sube desde abajo) y el teclado numérico. El titular
 * «PERSONALIZAR» se escribe letra por letra. Los límites son los reales (catalog.js): si el número
 * pasa el límite gratis, se pone dorado y el botón ofrece Premium; si queda por debajo del mínimo o
 * por encima del máximo de Premium, el botón se desactiva y se dice por qué.
 *
 * No cambia nada de la lógica: al guardar se usan los mismos límites de E.setCustomMinutes.
 */
import * as C from '../catalog.js';
import * as FX from './effects.js';
import { h } from './dom.js';
import { openDialog } from './feedback.js';
import { state, isPremium } from './context.js';
import { t, tr } from '../i18n.js';

const calm = () => FX.motionOff() || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

/**
 * Devuelve { study, brk } con los minutos elegidos, 'premium' si tocó «Desbloquear con Premium»,
 * o null si volvió sin guardar.
 */
export async function keypadDialog() {
  const premium = isPremium();
  const free = C.durationLimits(false);
  const paid = C.durationLimits(true);
  const values = { study: String(state.settings.customStudyMin), brk: String(state.settings.customBreakMin) };
  let tab = 'study';
  let fresh = true; // el primer número que se escribe reemplaza al que había
  let out = null;

  const title = h('h2', { class: 'kp__title', id: 'dlgTitle', 'aria-label': tr('Personalizar') }, h('span', { class: 'kp__typed', 'aria-hidden': 'true' }), h('i', { class: 'kp__caret', 'aria-hidden': 'true' }));
  const digits = h('span', { class: 'kp__digits', 'aria-hidden': 'true' });
  const live = h('span', { class: 'sr-only', 'aria-live': 'polite' });
  const msg = h('p', { class: 'kp__msg', id: 'kpMsg' });
  const tabs = ['study', 'brk'].map((id) => h('button', {
    type: 'button', role: 'tab', class: 'kp__tab', id: `kpTab-${id}`, 'aria-selected': String(id === tab),
    onclick: () => { tab = id; fresh = true; paint(true); },
  }, id === 'study' ? 'Estudio' : 'Descanso'));
  const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9, null, 0, 'del'].map((k) => (k === null ? h('span', { class: 'kp__gap', 'aria-hidden': 'true' }) : h('button', {
    type: 'button', class: `kp__key${k === 'del' ? ' kp__key--del' : ''}`, dataset: { key: String(k) },
    'aria-label': k === 'del' ? tr('Borrar') : String(k),
    onclick: () => press(String(k)),
  }, k === 'del' ? h('span', { 'aria-hidden': 'true', text: '⌫' }) : String(k))));

  function limits() { return tab === 'study' ? { f: free.study, p: paid.study } : { f: free.brk, p: paid.brk }; }
  function status() {
    const n = Number(values[tab] || 0);
    const { f, p } = limits();
    const min = premium ? p[0] : f[0];
    if (!values[tab] || n < min) return { kind: 'low', n, text: t('El mínimo es {n} min.', { n: min }) };
    if (n > p[1]) return { kind: 'high', n, text: t('El máximo es {n} min.', { n: p[1] }) };
    if (!premium && n > f[1]) return { kind: 'premium', n, text: t('Más de {n} min es con Premium.', { n: f[1] }) };
    return { kind: 'ok', n, text: tab === 'study' ? tr('Escribe los minutos de estudio') : tr('Escribe los minutos de descanso') };
  }
  function press(k) {
    let v = fresh ? '' : values[tab];
    fresh = false;
    if (k === 'del') v = v.slice(0, -1);
    else if (v.length < 3) v = (v === '0' ? '' : v) + k;
    values[tab] = v;
    paint(false, k !== 'del');
  }
  function paint(all, animateLast = false) {
    tabs.forEach((b) => b.setAttribute('aria-selected', String(b.id === `kpTab-${tab}`)));
    const v = values[tab] || '0';
    digits.replaceChildren(...[...v].map((d, i) => h('span', { class: `kp__slot${animateLast && i === v.length - 1 && !calm() ? ' is-new' : ''}` }, h('b', { text: d }))));
    const s = status();
    digits.parentElement && digits.parentElement.classList.toggle('is-premium', s.kind === 'premium');
    msg.textContent = s.text;
    msg.classList.toggle('is-warn', s.kind === 'low' || s.kind === 'high');
    live.textContent = `${tab === 'study' ? tr('Estudio') : tr('Descanso')}: ${v} min`;
    const btn = document.querySelector('#dlg [data-primary]');
    if (btn) {
      const label = btn.firstChild;
      const both = [status2('study'), status2('brk')];
      const needPremium = both.includes('premium');
      const blocked = both.includes('low') || both.includes('high');
      if (label) label.textContent = tr(needPremium ? 'Desbloquear con Premium' : 'Guardar');
      btn.disabled = blocked;
      btn.classList.toggle('btn--crown', needPremium);
    }
    if (all) fresh = true;
  }
  function status2(id) { const keep = tab; tab = id; const s = status().kind; tab = keep; return s; }
  function onKey(e) {
    if (/^[0-9]$/.test(e.key)) { press(e.key); e.preventDefault(); }
    else if (e.key === 'Backspace') { press('del'); e.preventDefault(); }
  }

  const r = await openDialog({
    className: 'dlg--keypad',
    back: 'back',
    body: [
      h('div', { class: 'kp__tabs', role: 'tablist', 'aria-label': tr('Qué quieres cambiar') }, tabs),
      title,
      h('div', { class: 'kp__number' }, digits, h('span', { class: 'kp__unit', text: 'min' })),
      live,
      msg,
      h('div', { class: 'kp__keys' }, keys),
    ],
    actions: [{
      label: 'Guardar', value: 'save', variant: 'btn--gold btn--xl', primary: true,
      validate: () => {
        const both = [status2('study'), status2('brk')];
        if (both.includes('premium')) { out = 'premium'; return true; }
        if (both.includes('low') || both.includes('high')) return false;
        out = { study: Number(values.study), brk: Number(values.brk) };
        return true;
      },
    }],
    onOpen: (dlg) => {
      // Todas las ventanas usan el mismo <dialog>: al cerrar hay que dejar de escuchar. Si no, en las siguientes no se
      // podían escribir números ni borrar (tests/e2e_personalizar.py)
      dlg.addEventListener('keydown', onKey);
      dlg.addEventListener('close', () => dlg.removeEventListener('keydown', onKey), { once: true });
      paint(true);
      // «PERSONALIZAR» letra por letra (una cada 50 ms); el cursor se va 700 ms después
      const word = tr('Personalizar').toUpperCase();
      const typed = title.querySelector('.kp__typed');
      if (calm()) { typed.textContent = word; title.classList.add('is-done'); return; }
      let i = 0;
      const step = () => {
        typed.textContent = word.slice(0, ++i);
        if (i < word.length) setTimeout(step, 50);
        else setTimeout(() => title.classList.add('is-done'), 700);
      };
      setTimeout(step, 120);
      const first = dlg.querySelector('.kp__key');
      if (first) first.focus({ preventScroll: true });
    },
  });
  return r === 'save' ? out : null;
}
