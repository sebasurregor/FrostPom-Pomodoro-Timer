/**
 * FrostPom — (v6.0.0) Aurora: el cofre (AN-logro, decisión del autor, 20 dic 2026).
 *
 * De vez en cuando, al terminar un pomodoro, aparece un cofre en Enfocar con una cuenta regresiva
 * (ad-rules.js: cuántas veces, cada cuánto y cuánto espera). Se abre viendo un anuncio con
 * recompensa; si el anuncio no se ve completo, el cofre sigue esperando hasta que se acabe el tiempo.
 * Al abrirlo, el cofre «quiere salirse»: rebota, traquetea, sube de rareza (común → raro → épico)
 * y se abre con gemas. La rareza se decide al azar al abrirlo; la animación solo la muestra.
 *
 * Sin anuncios (web, menores de 13, AdMob apagado) nunca aparece el cofre de Enfocar. La misma
 * animación celebra los logros raros, épicos y legendarios (celebrations.js), y esa sí sale siempre.
 */
import * as ADS from '../ads.js';
import * as R from '../ad-rules.js';
import * as E from '../engine.js';
import * as FX from './effects.js';
import { $, h, fmtInt } from './dom.js';
import { openDialog, toast, focusPrimary } from './feedback.js';
import { pic } from './pics.js';
import { state, mutate } from './context.js';
import { t, tr } from '../i18n.js';
import { rewardedAd, adFailText } from './ads-ui.js';

const calm = () => FX.motionOff() || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

let ticker = 0;
/** El cofre de Enfocar: visible solo mientras espera, con los minutos que le quedan. */
export function renderChest() {
  const btn = $('#chestBtn');
  if (!btn) return;
  const c = ADS.ready() ? ADS.chest() : null;
  btn.hidden = !c;
  clearInterval(ticker);
  if (!c) return;
  const paint = () => {
    const left = c.until - Date.now();
    if (left <= 0) { clearInterval(ticker); btn.hidden = true; ADS.dropChest(); return; }
    $('#chestLeft').textContent = mmss(left);
    btn.setAttribute('aria-label', t('Cofre: ábrelo viendo un anuncio. Se va en {time}', { time: mmss(left) }));
  };
  paint();
  ticker = setInterval(paint, 1000);
}

/** Lo llama ads-ui.js al terminar un pomodoro si apareció un cofre. */
export function chestAppeared() {
  renderChest();
  FX.sfx.claim();
  toast(t('¡Apareció un cofre! Tienes {n} min para abrirlo.', { n: R.rules().chestMinutes }), 'good', { icon: 'cofre', ms: 5000 });
}

/** Tocar el cofre: «¿Lo abres?» y, si ve el anuncio completo, la animación con las gemas. */
export async function openChestFlow() {
  const c = ADS.chest();
  if (!c) { renderChest(); return; }
  const left = h('b', { class: 'chest-offer__left', text: mmss(c.until - Date.now()) });
  const tick = setInterval(() => { left.textContent = mmss(c.until - Date.now()); }, 1000);
  const err = h('p', { class: 'form-error', role: 'alert' });
  let opened = null;
  const r = await openDialog({
    className: 'dlg--sheet dlg--chest-offer',
    title: '¡Un cofre!',
    body: [
      h('div', { class: 'chest-offer__art', 'aria-hidden': 'true' }, chestArt()),
      h('p', { class: 'dlg__text', text: 'Mira un anuncio para abrirlo. Puede ser común, raro o épico: cuanto más raro, más gemas.' }),
      h('p', { class: 'chest-offer__timer' }, pic('reloj', 20), h('span', { text: 'Se va en ' }), left),
      err,
    ],
    actions: [
      { label: 'Ahora no', value: 'later' },
      {
        label: 'Ver anuncio y abrir', value: 'open', variant: 'btn--gold', primary: true,
        validate: async (btn) => {
          if (!ADS.chest()) { err.textContent = tr('El cofre ya se fue. Aparecerá otro más adelante.'); return false; }
          err.textContent = '';
          const res = await rewardedAd(btn);
          if (!res.ok) { if (res.reason !== 'busy') err.textContent = adFailText(res.reason); return false; }
          opened = R.chestRarity(Math.random());
          ADS.dropChest();
          mutate((s) => E.adGems(s, opened.gems));
          return true;
        },
      },
    ],
    onOpen: focusPrimary,
  });
  clearInterval(tick);
  renderChest();
  if (r === 'open' && opened) await chestCeremony(opened);
}

/** Las dos capas del cofre (la tapa se mueve sola; el candado queda en la base). */
function chestArt() {
  return h('span', { class: 'chest-art' },
    h('img', { class: 'chest-art__base', src: 'assets/icons/cofre-base.webp', alt: '', width: '192', height: '192' }),
    h('img', { class: 'chest-art__lid', src: 'assets/icons/cofre-tapa.webp', alt: '', width: '192', height: '192' }));
}

const LEVELS = ['comun', 'raro', 'epico', 'legendario'];
const RARITY_TEXT = { comun: 'Común', raro: 'Raro', epico: 'Épico', legendario: 'Legendario' };
const UP_TEXT = ['', '¡Subió a raro!', '¡Épico!', '¡Legendario!'];

/**
 * AN-logro: el cofre espera, vibra y sube de rareza hasta la que salió; después se abre y salen
 * las gemas. Tocar el cofre adelanta un paso. Con menos animaciones se ve directo el final.
 * `rarity` es { id, gems }. Con `logro` ({ name, icon }) el cofre es el de un logro: dice cuál fue.
 */
export async function chestCeremony(rarity, { logro = null } = {}) {
  const target = Math.max(0, LEVELS.indexOf(rarity.id));
  const label = h('b', { class: 'chest__rarity', 'aria-hidden': 'true' });
  const hint = h('p', { class: 'chest__hint', 'aria-live': 'polite' });
  const beams = h('span', { class: 'chest__beams', 'aria-hidden': 'true' }, [-42, -21, 0, 21, 42].map((a, i) => h('i', { class: 'chest__beam', vars: { '--a': `${a}deg`, '--d': `${i * 160}ms` } })));
  const motes = h('span', { class: 'chest__motes', 'aria-hidden': 'true' }, [-46, -20, 8, 30, 52].map((dx, i) => h('i', { class: 'chest__mote', vars: { '--dx': `${dx}px`, '--d': `${i * 140}ms`, left: `${70 + i * 14}px` } })));
  const lid = h('img', { class: 'chest__lid', src: 'assets/icons/cofre-tapa.webp', alt: '', width: '192', height: '192' });
  const base = h('img', { class: 'chest__base', src: 'assets/icons/cofre-base.webp', alt: '', width: '192', height: '192' });
  const gap = h('span', { class: 'chest__gap', 'aria-hidden': 'true' });
  const wob = h('span', { class: 'chest__wob' }, base, gap, beams, motes, lid);
  const box = h('button', { type: 'button', class: 'chest__btn', 'aria-label': tr('Abrir el cofre') }, wob);
  const gems = h('div', { class: 'chest__gems', 'aria-hidden': 'true' },
    Array.from({ length: 10 }, (_, i) => h('img', { class: 'chest__gem', src: 'assets/icons/gema.webp', alt: '', width: '46', height: '46',
      vars: { '--mx': `${(i - 4.5) * 14}px`, '--x': `${(i % 5 - 2) * 40 + (i < 5 ? 0 : 20)}px`, '--y': `${i < 5 ? 30 : -6}px`, '--d': `${i * 45}ms` } })));
  const result = h('div', { class: 'chest__result', role: 'status', hidden: true },
    h('p', { class: 'rankup__name chest__amount', text: t('+{n} gemas', { n: rarity.gems }) }),
    logro ? h('p', { class: 'chest__logro' }, pic(logro.icon, 44), h('b', { text: logro.name })) : null,
    h('p', { class: 'rankup__tagline', text: t(logro ? 'Logro {rarity} desbloqueado. Ya tienes {n} gemas.' : 'Cofre {rarity} abierto. Ya tienes {n} gemas.', { rarity: tr(RARITY_TEXT[rarity.id]).toLowerCase(), n: fmtInt(state.progress.gems) }) }));
  const scene = h('div', { class: 'chest', dataset: { level: 'comun' } },
    h('h2', { class: 'sr-only', id: 'dlgTitle', text: logro ? t('Logro desbloqueado: {name}', { name: logro.name }) : tr('Tu cofre') }),
    h('span', { class: 'chest__aura', 'aria-hidden': 'true' }), label, h('div', { class: 'chest__stage' }, box, gems), hint, result);

  let step = 0; // 0 común … target, luego abrir
  let timers = [];
  let done = false;
  const later = (ms, fn) => { timers.push(setTimeout(fn, ms)); };
  const dots = h('span', { class: 'chest__dots', 'aria-hidden': 'true' }, LEVELS.slice(0, Math.max(3, target + 1)).map(() => h('i', {})));
  scene.insertBefore(dots, hint);
  const setLevel = (i, flash) => {
    scene.dataset.level = LEVELS[i];
    scene.dataset.speed = String(Math.min(3, i + 1));
    [...dots.children].forEach((d, k) => d.classList.toggle('is-on', k <= i));
    label.textContent = tr(RARITY_TEXT[LEVELS[i]]).toUpperCase();
    label.classList.remove('is-pop'); void label.offsetWidth; label.classList.add('is-pop');
    if (flash) {
      scene.classList.remove('is-flash'); void scene.offsetWidth; scene.classList.add('is-flash');
      FX.buzz(30);
      hint.textContent = tr(UP_TEXT[i]);
    }
  };
  const shake = (n) => { box.classList.remove('is-sh1', 'is-sh2', 'is-sh3'); void box.offsetWidth; box.classList.add(`is-sh${n}`); };
  const open = (dlg) => {
    if (done) return;
    done = true;
    timers.forEach(clearTimeout); timers = [];
    scene.classList.add('is-open');
    hint.textContent = '';
    box.disabled = true;
    result.hidden = false;
    FX.sfx.achievement();
    FX.buzz([40, 30, 80]);
    if (!calm()) FX.confetti({ count: 40 + target * 35, colors: ['#9CE7FF', '#B48CFF', '#FFE6AE', '#ffffff'] });
    const btn = dlg.querySelector('[data-primary]');
    if (btn) { btn.hidden = false; btn.focus(); }
  };
  // Línea de tiempo del tablero (ms): vibración, sube de rareza, vibración, sube, vibración fuerte y se abre
  const plan = (dlg) => {
    setLevel(0, false);
    hint.textContent = tr('Tu cofre quiere abrirse…');
    if (calm()) { setLevel(target, false); open(dlg); return; }
    later(1300, () => shake(1));
    if (target >= 1) later(1770, () => { step = 1; setLevel(1, true); });
    if (target >= 1) later(3300, () => shake(2));
    if (target >= 2) later(3810, () => { step = 2; setLevel(2, true); });
    if (target >= 3) { later(5300, () => shake(2)); later(5810, () => { step = 3; setLevel(3, true); }); }
    const last = [1770, 3810, 5300, 7300][target];
    later(last, () => shake(3));
    later(last + 660, () => open(dlg));
  };
  box.addEventListener('click', () => {
    // Tocar el cofre adelanta un paso
    const dlg = box.closest('dialog');
    if (step < target) {
      timers.forEach(clearTimeout); timers = [];
      const up = () => {
        step += 1;
        setLevel(step, true);
        later(900, step < target ? up : () => open(dlg));
      };
      up();
    }
    else open(dlg);
  });
  await openDialog({
    className: 'dlg--rankup dlg--chest',
    dismissable: false,
    body: [scene],
    actions: [{ label: 'Continuar', value: 'ok', variant: 'btn--gold btn--xl', primary: true }],
    onOpen: (dlg) => {
      const btn = dlg.querySelector('[data-primary]');
      if (btn) btn.hidden = true;
      box.focus();
      plan(dlg);
    },
  });
  timers.forEach(clearTimeout);
}

export function bindChest() {
  const btn = $('#chestBtn');
  if (btn) btn.addEventListener('click', openChestFlow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') renderChest(); });
}
