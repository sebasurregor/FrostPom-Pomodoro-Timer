/*
 * FrostPom — vista Enfocar: el anillo del temporizador, los modos y "Mi ritmo".
 * El bloque en curso vive en session.js; aquí se decide qué se ve y qué suena.
 * (v4.5) Con cuenta en línea, cada acción viaja a tus otros aparatos (live.js) y, cuando un
 * bloque termina, solo UN aparato lo guarda (la XP y los minutos no se cuentan doble).
 */
import * as U from '../util.js';
import * as G from '../game.js';
import * as C from '../catalog.js';
import * as E from '../engine.js';
import * as FX from './effects.js';
import { $, $$, h } from './dom.js';
import { toast, notify } from './feedback.js';
import { askOnFirstSession, syncNativeTimer, connectNative, maybeAskExactAlarms, nativeReady } from './native-ui.js';
import { petArt, headTop, say } from './companions.js';
import { openSheet, closeSheet } from './sheets.js';
import { pickVoice, COMPANION_KIND } from '../voices.js';
import { currentPetId, petStatus, petName, face as petFace } from '../pet.js';
import { presetButton, mascotPop } from './widgets.js';
import { premiumDialog } from './premium.js';
import { syncAmbient } from './sound.js';
import { pic } from './pics.js';
import { onStudyStart, onStudyRecorded, onStudyDropped } from './board-ui.js';
import * as LIVE from './live.js';
import * as ADS_UI from './ads-ui.js';
import { sessionDone } from './session-done.js';
import { keypadDialog } from './keypad.js';
import { state, mutate, prefs, today, session, isPremium, poleNow } from './context.js';
import { t, tr } from '../i18n.js';

const MODE_NAMES = { study: tr('Estudio'), break: tr('Descanso'), long: tr('Descanso largo') };
const RING_R = 133; // (v6.0.0) el arco del reloj Aurora (tablero de 262 px llevado a 300)
const RING_C = 2 * Math.PI * RING_R;
const LATE_MS = 5 * 60 * 1000; // si volviste mucho después del fin, no se arranca solo

// =====================================================================
// Acciones del temporizador
// =====================================================================
/** Tras cualquier cambio del bloque: pantalla encendida solo mientras corre, y repintar. */
function timerChanged() {
  wakeLock(session.running);
  renderTimer();
}

/**
 * Opciones de una acción: { at, auto, quiet }. at = cuándo se tocó (por ejemplo, en la
 * notificación de Android con la app cerrada); quiet = sin sonidos. Un clic llega con el evento.
 */
const opt = (o) => (o && typeof o === 'object' && !(typeof Event !== 'undefined' && o instanceof Event) ? o : {});

// (v4.3.1) Sin nombre, de vez en cuando te recuerda que se lo pongas (tocándolo; ver feeding.js)
const NAME_HINTS = [
  tr('¡Todavía no tengo nombre! Tócame para ponerme uno.'),
  tr('¿Cómo me vas a llamar? Tócame y elige mi nombre.'),
  tr('Psst… tócame: quiero un nombre.'),
];
const NAME_HINT_ODDS = 0.25; // más o menos 1 de cada 4 frases, y nunca dos seguidas
let hintedLast = false;

/** Tu compañero de Enfocar dice algo (onomatopeya de su especie). Si murió, no dice nada. */
export function buddySays(ctx = {}) {
  const petId = currentPetId(state);
  const st = petStatus(state, petId);
  if (st.dead) return;
  const hint = !petName(state, petId) && !hintedLast && Math.random() < NAME_HINT_ODDS;
  hintedLast = hint;
  const kind = COMPANION_KIND[state.profile.companion] || 'penguin';
  const hungry = st.fullness < 25; // con mucha hambre, te lo recuerda
  const text = hint ? NAME_HINTS[Math.floor(Math.random() * NAME_HINTS.length)] : pickVoice(kind, { hungry, starving: st.fullness <= 0, ...ctx });
  say($('#buddy'), text, { ms: hint ? 3200 : 2400 });
}

/** opts.auto = lo empezó la app sola ("Lo siguiente empieza solo"). También es el clic del botón. */
export function startOrToggle(opts) {
  const { auto = false, at, quiet = false } = opt(opts);
  if (!quiet) FX.sfx.unlock();
  const action = session.toggle({ at });
  if (!quiet) {
    if (action === 'pause') FX.sfx.pause();
    else FX.sfx.start();
  }
  if (action === 'start') {
    if (!quiet) {
      FX.buzz(25);
      buddySays();
    }
    // App de Android: pide permiso para avisarte del final (una sola vez) y, (v4.7.3) desde el
    // primer pomodoro, explica y pide el de alarmas exactas (sin él, el aviso puede llegar tarde)
    askOnFirstSession().then(() => setTimeout(maybeAskExactAlarms, 1500)).catch(() => {});
    if (session.state.mode === 'study') {
      // Ranking global: el servidor anota la hora. (v4.5) Su número viaja con el reloj en vivo.
      const block = session.state.block;
      Promise.resolve(onStudyStart(session.state)).then((r) => { if (r && r.ok && r.id) LIVE.rankReady(block, r.id); });
      // (v4.5.3) Si al terminar este pomodoro toca el anuncio del descanso, se carga desde ya
      ADS_UI.onFocusStart(session.state.durationSec || 0);
    }
  }
  LIVE.local(action, { auto, at });
  timerChanged();
}

function finishEarly(opts) {
  const { at } = opt(opts);
  const res = session.finishEarly({ at });
  if (!res) return;
  if (res.tooShort) toast('Necesitas al menos 1 minuto para guardar la sesión.', 'warn');
  else settle(res.rec, { auto: false });
}

function skip(opts) {
  const { at } = opt(opts);
  const { sessionStartMs: startMs, rank } = session.state;
  const { skippedStudy, lost } = session.skip();
  if (skippedStudy) onStudyDropped(startMs, rank);
  if (skippedStudy) mutate((s) => E.skipStudy(s));
  LIVE.local('skip', { at });
  timerChanged();
  if (lost) toast('Saltaste la sesión y ese tiempo no se guardó. Usa "Terminar y guardar" si quieres que cuente.');
}

function resetTimer(opts) {
  const { at } = opt(opts);
  if (session.state.mode === 'study') onStudyDropped(session.state.sessionStartMs, session.state.rank);
  session.reset();
  LIVE.local('reset', { at });
  timerChanged();
}

/**
 * (v4.6) Lo que tocaste en la notificación o en el widget de Android, con la hora en que lo
 * tocaste: a = { act, at, block }. Solo vale para el bloque que sigue aquí (si mientras tanto
 * cambió, por ejemplo desde otro aparato, la acción ya no aplica).
 */
export function applyNative(a) {
  const st = session.state;
  const same = !a.block || !st.block || a.block === st.block;
  const o = { at: a.at, quiet: true };
  if (a.act === 'pause' && st.status === 'running' && same) startOrToggle(o);
  else if (a.act === 'resume' && st.status === 'paused' && same) startOrToggle(o);
  else if (a.act === 'start' && st.status === 'idle') startOrToggle(o);
  else if (a.act === 'skip' && same) skip(o);
  else if (a.act === 'reset' && st.status !== 'idle' && same) resetTimer(o);
  else if (a.act === 'finish' && st.mode === 'study' && st.status !== 'idle' && same) finishEarly(o);
}

let dueBusy = false;
/** El bloque llegó a cero (o ya había llegado mientras la app estaba cerrada). */
export async function onDue() {
  if (dueBusy) return;
  dueBusy = true;
  try {
    // Antes de guardarlo: lo que tocaste en la notificación de Android con la app cerrada (v4.6) y
    // lo que hicieron tus otros aparatos (v4.5). Quizás lo pausaste antes de que llegara a cero.
    await nativeReady();
    await LIVE.freshen();
    if (!session.isDue()) {
      timerChanged();
      return;
    }
    LIVE.hold(); // mientras se guarda, lo que llegue de otro aparato espera
    try {
      const rec = await session.completeDue();
      if (rec) await settle(rec, { auto: true });
      else renderTimer(); // otra pestaña ya lo registró
    } finally {
      LIVE.release();
    }
  } finally {
    dueBusy = false;
  }
}

/**
 * (v4.5) Terminó un bloque aquí. Con cuenta en línea se pregunta primero si otro aparato ya lo
 * guardó: solo uno se queda con la XP y los minutos. Sin internet se guarda aquí (y se pregunta
 * después: live.js, settleClaims).
 */
async function settle(rec, opts) {
  LIVE.hold();
  try {
    const v = await LIVE.claimBlock(rec);
    if (v === 'dup') timerChanged(); // ya se había guardado aquí
    else if (v === false) lostBlock(rec, opts);
    else afterRecord(rec, opts);
  } finally {
    LIVE.release();
  }
}

/** Otro aparato ya guardó este bloque: aquí solo se avisa (y se espera lo que haga después). */
function lostBlock(rec, { auto }) {
  if (rec.mode === 'study') {
    onStudyDropped(rec.sessionStartMs, rec.rank);
    if (rec.completed && auto) {
      FX.sfx.complete();
      FX.buzz([60, 40, 60]);
    }
    toast(rec.completed ? 'Sesión completa: se guardó desde tu otro aparato.' : 'Esta sesión ya se había guardado desde tu otro aparato.', 'good', { icon: 'pantalla', ms: 5000 });
  } else {
    if (auto) FX.sfx.breakDone();
    toast('Descanso terminado.', 'info', { icon: 'pantalla' });
  }
  // Lo siguiente, mientras llega lo que hizo tu otro aparato (esto no se envía)
  if (session.state.status === 'idle') session.advance(C.nextModeAfter(rec, state.progress.cycle));
  timerChanged();
  LIVE.lost();
}

function celebrate(rec, res) {
  if (rec.mode !== 'study') {
    FX.sfx.breakDone();
    FX.buzz([40, 30, 40]);
    notify('Descanso terminado', 'Cuando quieras, empieza otra sesión.');
  } else if (rec.completed) {
    FX.sfx.complete();
    mascotPop('saludo', $('#mainBtn'));
    buddySays();
    FX.haptic('success');
    // (v6.0.0) Lo raro se celebra en grande: tu PRIMER pomodoro trae confeti; los demás, un saludo tranquilo
    if (state.sessions.filter((x) => x.completed).length === 1) FX.confetti({ count: 120 });
    const next = state.settings.autoBreak ? 'Ahora toca descansar.' : 'Empieza tu descanso cuando quieras.';
    notify('¡Sesión completa!', res.reward.xp ? `${t('Ganaste {n} XP.', { n: res.reward.xp })} ${tr(next)}` : next);
    setTimeout(maybeAskExactAlarms, 4000); // (v4.6) Android: aviso puntual del final (si no se pudo preguntar al empezar)
  } else if (!res.reward.tooShort) {
    toast(t('Sesión guardada: {time}.', { time: U.formatMinutes(rec.actualSec / 60) }));
  }
}

function afterRecord(rec, { auto }) {
  const poleBefore = poleNow();
  const res = mutate((s) => E.applyRecord(s, rec, { todayKey: today() }));
  onStudyRecorded(rec); // ranking global: el servidor decide cuánto cuenta
  celebrate(rec, res);
  const poleAfter = poleNow();
  if (poleAfter - poleBefore > 0.015) {
    setTimeout(() => toast(t('¡Limpiaste tu polo! Ahora está al {n} %.', { n: Math.round(poleAfter * 100) }), 'good', { icon: 'pinguino' }), 900);
  }
  // (v4.5) Si mientras tanto empezó otro bloque (aquí o en otro aparato), ese no se toca
  if (session.state.status === 'idle') {
    session.advance(C.nextModeAfter(rec, state.progress.cycle));
    LIVE.local(rec.completed ? 'complete' : 'finish', { at: rec.endMs, done: rec.mode });
  }
  timerChanged();
  // (v4.3) Un solo ajuste: "Lo siguiente empieza solo" (autoBreak) vale para el estudio y el descanso.
  const autoNext = state.settings.autoBreak;
  const live = auto && rec.completed && Date.now() - rec.endMs <= LATE_MS;
  // (v4.5.3) Terminó un pomodoro con la app abierta: si toca, el anuncio de pantalla completa (solo
  // en Android, 13+, sin Premium). El descanso empieza cuando se cierra: no pierdes ni un segundo.
  const ad = live && rec.mode === 'study' ? new Promise((r) => setTimeout(r, 1600)).then(() => ADS_UI.afterStudy(rec)).catch(() => false) : null;
  if (live && autoNext) {
    Promise.resolve(ad || new Promise((r) => setTimeout(r, 1600))).then(() => {
      if (session.state.status === 'idle') startOrToggle({ auto: true });
    });
  }
  // (v6.0.0) Aurora: «Sesión completada» (js/ui/session-done.js), solo cuando el descanso espera.
  // Sus botones hacen lo mismo que el botón principal («Empezar descanso») o «Saltar descanso».
  if (live && !autoNext && rec.mode === 'study' && document.visibilityState !== 'hidden') {
    const breakMin = Math.max(1, Math.round((session.state.durationSec || 0) / 60));
    Promise.resolve(ad).then(() => sessionDone(rec, res, { breakMin })).then((v) => {
      // Si mientras tanto empezó otro bloque (aquí, en el widget o en otro aparato), no se toca
      if (session.state.status !== 'idle' || session.state.mode === 'study') return;
      if (v === 'break') startOrToggle();
      else if (v === 'skip') skip();
      else if (v === 'missions') location.hash = '#/progreso';
    }).catch(() => {});
  }
}

/** Se llama 4 veces por segundo. */
export function tick() {
  LIVE.tick(); // (v4.5) cada 10 s pregunta por tus otros aparatos
  if (!session.running) return;
  if (session.isDue()) onDue();
  else updateClock();
}

// ----- Pantalla encendida (Screen Wake Lock) -----
let lock = null;
export async function wakeLock(on) {
  try {
    if (on && state.settings.keepAwake && 'wakeLock' in navigator && !lock && document.visibilityState === 'visible') {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } else if (!on && lock) {
      await lock.release();
      lock = null;
    }
  } catch {
    lock = null;
  }
}

// =====================================================================
// Duración: modos y "Mi ritmo"
// =====================================================================
function choosePreset(id) {
  mutate((s) => E.choosePreset(s, id, today()));
  afterDurationChange();
  if (id !== C.CUSTOM_PRESET) closeSheet(); // en el celular, al elegir se cierra la ventana de duración
  const btn = $(`.preset[data-preset="${id}"]`);
  if (btn) btn.focus();
}

function setCustomValue(key, value) {
  const res = mutate((s) => E.setCustomMinutes(s, key, value, today()));
  if (res.clamped && !isPremium()) {
    toast(t('En la versión gratis el límite es de {a} a {b} min. Con Premium la duración es libre.', { a: res.limits[0], b: res.limits[1] }), 'warn', { icon: pic('corona', 30) });
  }
  afterDurationChange();
}

function afterDurationChange() {
  if (!session.syncDuration()) toast('El cambio se aplicará en el siguiente bloque.');
}

/**
 * (v6.0.0) Aurora (AN-personalizar): «Personalizar» abre el teclado para escribir los minutos.
 * Al guardar se usan los mismos límites de siempre (E.setCustomMinutes).
 */
async function openCustomizer() {
  const r = await keypadDialog();
  if (r === 'premium') { premiumDialog(); return; }
  if (!r) return;
  mutate((s) => {
    E.setCustomMinutes(s, 'customStudyMin', r.study, today());
    E.setCustomMinutes(s, 'customBreakMin', r.brk, today());
  });
  afterDurationChange();
  closeSheet();
}

export function renderPresets() {
  const s = state.settings;
  $('#presets').replaceChildren(...C.PRESETS.map((p) => {
    const active = s.preset === p.id;
    return presetButton(p, { checked: active, onclick: () => choosePreset(p.id), extra: { tabindex: active ? '0' : '-1', dataset: { preset: p.id } } });
  }));
  const custom = s.preset === C.CUSTOM_PRESET;
  // (v4.3) En el celular, la duración se abre desde este botón (y dice cuál tienes)
  const cur = C.PRESETS.find((p) => p.id === s.preset);
  // (v6.0.0) En el círculo de la izquierda del reproductor: los minutos arriba y el nombre abajo
  const curName = cur ? cur.name : tr('Mi ritmo');
  const curTime = C.presetLabel(cur || { id: C.CUSTOM_PRESET }, s);
  $('#durationChipText').replaceChildren(h('b', { text: curTime }), h('span', { class: 'player__sub', text: curName }));
  $('#durationChip').setAttribute('aria-label', `${tr('Duración')}: ${curName} · ${curTime}`);
  $('#customPanel').hidden = !custom;
  $('#customizeBtn').setAttribute('aria-expanded', String(custom));
  const { limits: L, premium } = prefs();
  for (const st of $$('.stepper[data-key]')) {
    const input = $('.stepper__input', st);
    const [min, max] = st.dataset.key === 'customStudyMin' ? L.study : L.brk;
    st.dataset.min = input.min = String(min);
    st.dataset.max = input.max = String(max);
    if (document.activeElement !== input) input.value = String(s[st.dataset.key]);
  }
  $('#customLimits').replaceChildren(premium
    ? tr('De 1 a 180 min.')
    : h('span', {}, t('Estudio {a}–{b} min, descanso {c}–{d} min. ', { a: L.study[0], b: L.study[1], c: L.brk[0], d: L.brk[1] }),
      h('button', { type: 'button', class: 'link-btn', onclick: premiumDialog }, pic('corona', 18), ' Duración libre con Premium')));
}

// =====================================================================
// Pintar el temporizador
// =====================================================================
function buildRingTicks() {
  const g = $('#ringTicks');
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r1 = 100, r2 = i % 3 === 0 ? 86 : 91; // (v6.0.0) marcas largas cada 3
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', String(150 + r1 * Math.sin(a)));
    line.setAttribute('y1', String(150 - r1 * Math.cos(a)));
    line.setAttribute('x2', String(150 + r2 * Math.sin(a)));
    line.setAttribute('y2', String(150 - r2 * Math.cos(a)));
    line.setAttribute('class', 'ring__tick');
    g.append(line);
  }
  $('#ringArc').setAttribute('stroke-dasharray', RING_C.toFixed(2));
}

function updateClock() {
  const st = session.state;
  const remaining = st.status === 'idle' ? st.durationSec * 1000 : session.remainingMs();
  const sec = Math.ceil(remaining / 1000);
  $('#clock').textContent = U.formatClock(sec);
  const frac = U.clamp(remaining / (st.durationSec * 1000), 0, 1);
  // El arco restante va de la bola (que avanza como las manecillas del reloj) hasta las 12.
  // Con desplazamiento negativo, lo ya estudiado queda vacío justo detrás de la bola.
  $('#ringArc').setAttribute('stroke-dashoffset', (-RING_C * (1 - frac)).toFixed(2));
  const ang = (1 - frac) * Math.PI * 2;
  $('#ringKnob').setAttribute('cx', (150 + RING_R * Math.sin(ang)).toFixed(2));
  $('#ringKnob').setAttribute('cy', (150 - RING_R * Math.cos(ang)).toFixed(2));
  // (v6.0.0) La línea de avance del reproductor (solo transform: no obliga a repintar el panel)
  $('#playerFill').style.transform = `scaleX(${(1 - frac).toFixed(4)})`;
  $('#playerDot').style.setProperty('--x', (1 - frac).toFixed(4));
  document.title = st.status === 'idle' ? 'FrostPom' : `${U.formatClock(sec)} ${MODE_NAMES[st.mode].toLowerCase()} - FrostPom`;
}

let eatingUntil = 0;
/** Mientras come (ms), el compañero pone ojos de corazón (en bucle) o salta si no tiene esa animación. */
export const EATING_MS = 3600; // dos vueltas completas de la animación de corazones
export function setEating(ms) {
  eatingUntil = ms ? Date.now() + ms : 0;
  renderBuddy();
  if (ms) setTimeout(renderBuddy, ms + 50);
}

/**
 * (v4.2) El compañero de Enfocar según cómo está su barriguita: contento, triste, llorando,
 * débil o la tumba. Arriba lleva su nombre (si se lo pusiste), como una etiqueta de nombre.
 * El pingüino contento está quieto mientras estudias y saluda en los descansos.
 */
export function renderBuddy() {
  const b = $('#buddy');
  const petId = currentPetId(state);
  const st = petStatus(state, petId);
  const face = petFace(st);
  const eating = Date.now() < eatingUntil && !st.dead;
  const run = session.state;
  const pose = run.status === 'running' && run.mode !== 'study' ? 'saludo' : 'quieto';
  const key = `${petId}:${eating ? 'amor' : face}:${pose}`;
  b.classList.toggle('is-eating', eating);
  b.dataset.face = eating ? 'amor' : face;
  if (b.dataset.id !== key) {
    const body = h('span', { class: 'buddy__body' }, petArt(petId, face, { eating, pose }));
    const old = $('.buddy__body', b);
    if (old) old.replaceWith(body);
    else b.append(body);
    b.dataset.id = key;
  }
  // Etiqueta con el nombre, apoyada sobre la cabeza (como en los juegos de bloques)
  const name = petName(state, petId);
  let tag = $('.nametag', b);
  if (name) {
    if (!tag) {
      tag = h('span', { class: 'nametag', 'aria-hidden': 'true' });
      b.prepend(tag);
    }
    tag.textContent = name;
    b.style.setProperty('--head', String(headTop(petId, eating ? 'feliz' : face)));
  } else if (tag) {
    tag.remove();
  }
  b.classList.toggle('has-tag', !!name);
  b.hidden = false;
}

function renderCycleDots(st) {
  const every = C.LONG_EVERY;
  const filled = st.mode === 'long' ? every : state.progress.cycle % every;
  const dots = $('#cycleDots');
  dots.replaceChildren(...Array.from({ length: every }, (_, i) => h('span', { class: `dot${i < filled ? ' is-done' : ''}` })));
  dots.setAttribute('aria-label', t('Sesión {n} de {m} antes del descanso largo', { n: Math.min(filled + (st.mode === 'study' ? 1 : 0), every), m: every }));
  dots.setAttribute('role', 'img');
  dots.hidden = false;
}

function renderXpHint(st) {
  const hint = $('#xpHint');
  if (st.mode === 'study') {
    const r = G.previewStudyReward(state, st.durationSec, today());
    hint.className = 'xp-hint';
    if (r.xp === 0) {
      hint.classList.add('is-capped');
      hint.textContent = tr('Ya llegaste a tu límite saludable de hoy. Puedes seguir, pero no suma XP.');
    } else {
      hint.textContent = t('Si completas esta sesión: +{n} XP', { n: r.xp }) + (r.capped ? tr(' (llegarás a tu límite de hoy)') : '');
    }
  } else {
    hint.className = 'xp-hint xp-hint--break';
    hint.textContent = state.progress.breakEarned
      ? t('Descanso completo: +{n} XP. Párate, toma agua y mira algo lejano 20 segundos.', { n: G.RULES.breakXp })
      : tr('Párate, toma agua y mira algo lejano 20 segundos.');
  }
}

export function renderToday() {
  const day = state.daily[today()] || G.emptyDay();
  $('#todayMin').textContent = U.formatMinutes(day.studySec / 60);
  $('#todaySessions').textContent = U.plural(day.sessions, 'sesión completa', 'sesiones completas');
  $('#todayBtn').setAttribute('aria-label', t('Hoy llevas {min} en {n}. Abrir Progreso', { min: $('#todayMin').textContent, n: $('#todaySessions').textContent }));
}

const SVGNS = 'http://www.w3.org/2000/svg';
/** (v6.0.0) El ícono del botón dorado: empezar (▶) o pausar (❚❚). */
function playerIcon(kind) {
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'player__icon');
  const p = document.createElementNS(SVGNS, 'path');
  p.setAttribute('d', kind === 'pause' ? 'M7.5 5h3v14h-3zM13.5 5h3v14h-3z' : 'M8 5.2v13.6L19 12z');
  svg.append(p);
  return svg;
}

/** (v6.0.0) El menú de «Opciones» del reproductor: Terminar y guardar, Saltar y Reiniciar. */
function togglePlayerMenu(open) {
  const menu = $('#playerMenu');
  const btn = $('#optionsBtn');
  const show = open ?? menu.hidden;
  menu.hidden = !show;
  btn.setAttribute('aria-expanded', String(show));
  if (show) ($$('button:not([hidden]):not(:disabled)', menu)[0] || btn).focus({ preventScroll: true });
}
function closePlayerMenu() {
  const menu = $('#playerMenu');
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  $('#optionsBtn').setAttribute('aria-expanded', 'false');
}

export function renderTimer() {
  session.syncDuration(); // en reposo, el reloj siempre refleja los ajustes en efecto
  const st = session.state;
  const ring = $('#ring');
  const skin = prefs().skin;
  // (v6.0.0) El tema Clásico es el arco Aurora: lavanda, glaciar y menta. Los demás temas ponen sus colores.
  const aurora = skin.id === 'clasico';
  ring.style.setProperty('--ring-a', aurora ? '#CDBAFF' : skin.a);
  ring.style.setProperty('--ring-b', aurora ? '#BDE8C4' : skin.b);
  if (aurora) ring.style.setProperty('--ring-mid', '#B5D9FF');
  else ring.style.removeProperty('--ring-mid');
  ring.dataset.mode = st.mode;
  ring.dataset.status = st.status;
  $('#modeLabel').textContent = MODE_NAMES[st.mode];
  const main = $('#mainBtn');
  // (v6.0.0) El botón dorado redondo con su ícono (empezar, pausar o seguir) y el texto debajo
  const label = tr(st.status === 'running' ? 'Pausar' : st.status === 'paused' ? 'Continuar' : st.mode === 'study' ? 'Empezar a estudiar' : 'Empezar descanso');
  const icon = st.status === 'running' ? 'pause' : 'play';
  if (main.dataset.icon !== icon || main.textContent !== label) {
    main.replaceChildren(playerIcon(icon), h('span', { class: 'player__label', text: label }));
    main.dataset.icon = icon;
  }
  main.className = `player__main player__main--${st.status === 'running' ? 'paper' : st.mode === 'study' ? 'gold' : 'mint'}`;
  const every = C.LONG_EVERY;
  const done = st.mode === 'long' ? every : state.progress.cycle % every;
  $('#playerPhase').textContent = st.mode === 'study'
    ? t('{mode} · sesión {n} de {m}', { mode: MODE_NAMES[st.mode], n: Math.min(done + 1, every), m: every })
    : MODE_NAMES[st.mode];
  // A la izquierda: la duración en reposo y las opciones (guardar, saltar o reiniciar) durante la sesión
  const inSession = !(st.status === 'idle' && st.mode === 'study');
  $('#durationChip').hidden = inSession;
  $('#optionsBtn').hidden = !inSession;
  if (!inSession) closePlayerMenu();
  const finish = $('#finishBtn');
  finish.hidden = st.mode !== 'study';
  finish.disabled = st.status === 'idle';
  $('#resetBtn').disabled = st.status === 'idle';
  $('#skipBtn').textContent = tr(st.mode === 'study' ? 'Saltar al descanso' : 'Saltar descanso');
  renderCycleDots(st);
  renderBuddy();
  syncAmbient();
  renderXpHint(st);
  renderToday();
  updateClock();
  syncNativeTimer(); // (v4.6) la notificación en curso y el widget de Android (si cambió algo)
}

export function bindFocus() {
  buildRingTicks();
  LIVE.connect({ changed: timerChanged }); // (v4.5) el reloj cambió desde otro aparato
  connectNative({ apply: applyNative }); // (v4.6) los botones de la notificación y del widget
  $('#mainBtn').addEventListener('click', startOrToggle);
  $('#finishBtn').addEventListener('click', () => { closePlayerMenu(); finishEarly(); });
  $('#skipBtn').addEventListener('click', () => { closePlayerMenu(); skip(); });
  $('#resetBtn').addEventListener('click', () => { closePlayerMenu(); resetTimer(); });
  // (v6.0.0) «Opciones» abre y cierra su menú; se cierra con Escape o tocando afuera
  $('#optionsBtn').addEventListener('click', () => togglePlayerMenu());
  $('#playerMenu').addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    closePlayerMenu();
    $('#optionsBtn').focus({ preventScroll: true });
  });
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#playerMenu, #optionsBtn')) closePlayerMenu();
  });
  $('#customizeBtn').addEventListener('click', openCustomizer);
  $('#durationChip').addEventListener('click', (e) => openSheet($('#durationPanel'), e.currentTarget));
  $('#presets').addEventListener('keydown', (e) => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const ids = C.PRESETS.map((p) => p.id);
    const i = ids.indexOf(state.settings.preset);
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    choosePreset(ids[(i + d + ids.length) % ids.length]);
  });
  for (const st of $$('.stepper[data-key]')) {
    const key = st.dataset.key;
    const step = Number(st.dataset.step);
    $$('.stepper__btn', st).forEach((b) => b.addEventListener('click', () => {
      const cur = state.settings[key];
      const d = Number(b.dataset.delta);
      const next = step > 1 ? (d > 0 ? Math.floor(cur / step) * step + step : Math.ceil(cur / step) * step - step) : cur + d;
      setCustomValue(key, next);
    }));
    $('.stepper__input', st).addEventListener('change', (e) => setCustomValue(key, e.target.value));
  }
}

// (v4.4.1) La ventanita "Siempre encima" (pip.js) usa los mismos botones que Enfocar
export { finishEarly as finishBlock, skip as skipBlock, resetTimer as resetBlock };
