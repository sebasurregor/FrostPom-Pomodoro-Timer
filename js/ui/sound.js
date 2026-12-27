/*
 * FrostPom — sonidos de concentración (suenan mientras estudias) y tonos de aviso.
 * Qué suena lo decide catalog.effectivePrefs(): un sonido Premium sin Premium no suena.
 */
import * as U from '../util.js';
import * as C from '../catalog.js';
import * as FX from './effects.js';
import { $, h } from './dom.js';
import { state, mutate, prefs, session, isPremium } from './context.js';
import { requirePremium } from './premium.js';
import { pic } from './pics.js';
import { t, tr } from '../i18n.js';
import { isNative } from '../native.js';

let previewTimer = 0;

/** Pone o quita el sonido de concentración según el bloque en curso. */
export function syncAmbient() {
  const ambient = prefs().ambient;
  const st = session.state;
  if (ambient && st.status === 'running' && st.mode === 'study') FX.playAmbient(ambient.id, state.settings.ambientVolume);
  else if (!previewTimer) FX.stopAmbient();
  renderAmbientBtn();
}

function toggleSilence() {
  FX.sfx.unlock();
  mutate((st) => {
    const s = st.settings;
    if (s.ambient) {
      s.lastAmbient = s.ambient;
      s.ambient = '';
    } else {
      s.ambient = C.canUse(C.AMBIENT_BY_ID[s.lastAmbient], C.isPremium(st)) ? s.lastAmbient : C.DEFAULT_AMBIENT;
    }
  });
}

/**
 * (v6.0.0) Los sonidos en Enfocar: una fila de chips de cristal que se desliza de lado.
 * El primero es «Silencio» (el botón de siempre, #ambientBtn); el activo va en azul marino.
 * Los sonidos Premium muestran la corona y, sin Premium, abren su aviso (como en Ajustes).
 */
export function renderAmbientBtn() {
  const a = prefs().ambient;
  const premium = isPremium();
  const btn = $('#ambientBtn');
  const note = pic('nota', 18);
  if (!a) note.classList.add('is-off');
  btn.replaceChildren(note, ` ${tr('Silencio')}`);
  btn.setAttribute('aria-pressed', String(!a));
  btn.setAttribute('aria-label', a ? t('Sonido de concentración: {name}. Toca para silenciar.', { name: a.name }) : tr('Sonido de concentración apagado. Toca para activarlo.'));
  btn.classList.toggle('is-on', !a);
  // El botón de la tarjeta de Enfocar: dice qué suena y lo apaga o lo vuelve a poner
  const quick = $('#soundBtn');
  const quickNote = pic('nota', 20);
  if (!a) quickNote.classList.add('is-off');
  quick.replaceChildren(quickNote, h('span', { text: a ? a.name : tr('Silencio') }));
  quick.setAttribute('aria-pressed', String(!!a));
  const row = $('#ambientChips');
  const chips = C.AMBIENTS.map((item) => {
    const locked = item.premium && !premium;
    const on = !!a && a.id === item.id;
    return h('button', {
      type: 'button', class: `ambient-chip ae-lq${on ? ' is-on' : ''}${locked ? ' is-locked' : ''}`,
      'aria-pressed': String(on), dataset: { ambient: item.id },
      'aria-label': `${item.name}${locked ? ', Premium' : ''}`,
      onclick: () => chooseAmbient(item.id),
    }, h('span', { text: item.name }), locked ? h('span', { class: 'ambient-chip__crown', 'aria-hidden': 'true' }, pic('corona', 16)) : null);
  });
  row.replaceChildren(btn, ...chips);
}

/** Suena unos segundos para que la persona lo escuche antes de estudiar. */
function previewAmbient(id) {
  FX.sfx.unlock();
  clearTimeout(previewTimer);
  if (!id) { previewTimer = 0; FX.stopAmbient(); return; }
  FX.playAmbient(id, state.settings.ambientVolume);
  previewTimer = setTimeout(() => { previewTimer = 0; syncAmbient(); }, 4000);
}

function chooseAmbient(id) {
  if (requirePremium(C.AMBIENT_BY_ID[id])) return;
  mutate((st) => { st.settings.ambient = id; if (id) st.settings.lastAmbient = id; });
  if (!session.running || session.state.mode !== 'study') previewAmbient(id);
}

function chooseTone(id) {
  if (requirePremium(C.TONE_BY_ID[id])) return;
  mutate((st) => { st.settings.tonePack = id; });
  FX.sfx.unlock();
  FX.sfx.complete();
}

export function renderSound() {
  const s = state.settings;
  const premium = isPremium();
  const chip = (item, selected, onclick) => {
    const locked = item.premium && !premium;
    return h('button', {
      type: 'button', role: 'radio', class: `sound-chip${selected ? ' is-on' : ''}${locked ? ' is-locked' : ''}`,
      'aria-checked': String(selected), onclick,
      'aria-label': `${item.name}${locked ? ', Premium' : ''}`,
    }, h('span', { class: 'sound-chip__name', text: item.name }), // v3.8: solo el nombre, sin emoji
    locked ? h('span', { class: 'sound-chip__crown', 'aria-hidden': 'true' }, pic('corona', 20)) : null);
  };
  $('#ambientGrid').replaceChildren(
    chip({ id: '', name: 'Silencio' }, !s.ambient, () => chooseAmbient('')),
    ...C.AMBIENTS.map((a) => chip(a, s.ambient === a.id, () => chooseAmbient(a.id))));
  $('#toneGrid').replaceChildren(...C.TONE_PACKS.map((tone) => chip(tone, s.tonePack === tone.id, () => chooseTone(tone.id))));
  const vol = $('#ambientVol');
  if (document.activeElement !== vol) vol.value = String(s.ambientVolume);
  // (v6.0.0) Las píldoras de Ajustes dicen lo elegido y abren la lista (AV-ajustes-reloj)
  const amb = s.ambient ? C.AMBIENTS.find((a) => a.id === s.ambient) : null;
  const tone = C.TONE_PACKS.find((x) => x.id === s.tonePack) || C.TONE_PACKS[0];
  const pill = (el, name, label) => { el.textContent = tr(name); el.setAttribute('aria-label', `${tr(label)}: ${tr(name)}`); };
  if ($('#ambientPill')) pill($('#ambientPill'), amb ? amb.name : 'Silencio', 'Sonido de concentración');
  if ($('#tonePill')) pill($('#tonePill'), tone.name, 'Tono al terminar');
}

export function bindSound() {
  // La grabación elegida se descarga para que después suene también sin internet.
  // (v4.9.0) Ya no al abrir: unos segundos después, cuando la app está quieta (la lluvia pesa 1 MB
  // y competía con lo que se carga al entrar). En la app de Android no hace falta: vienen dentro.
  const id = state.settings.ambient || state.settings.lastAmbient;
  if (id && !isNative()) {
    const idle = typeof requestIdleCallback === 'function' ? requestIdleCallback : (f) => setTimeout(f, 1000);
    setTimeout(() => idle(() => FX.prefetchAmbient(id), { timeout: 10_000 }), 4000);
  }
  $('#soundBtn').addEventListener('click', toggleSilence);
  // (v6.0.0) «Silencio» es un chip más: apaga el sonido (antes alternaba con el último)
  $('#ambientBtn').addEventListener('click', () => { FX.sfx.unlock(); if (state.settings.ambient) chooseAmbient(''); });
  $('#ambientVol').addEventListener('input', (e) => FX.setAmbientVolume(Number(e.target.value)));
  $('#ambientVol').addEventListener('change', (e) => mutate((st) => { st.settings.ambientVolume = U.clamp(Number(e.target.value), 0, 100); }));
}
