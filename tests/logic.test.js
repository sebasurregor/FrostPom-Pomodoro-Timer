/* Pruebas de la lógica pura. Ejecuta: node --test tests/ (o npm test) */
import test from 'node:test';
import assert from 'node:assert/strict';

import * as U from '../js/util.js';
import * as game from '../js/game.js';
import * as catalog from '../js/catalog.js';
import * as identity from '../js/identity.js';
import * as T from '../js/timer.js';
import * as E from '../js/engine.js';
import * as S from '../js/storage.js';
import * as L from '../js/leaderboard.js';
import { RECORDED } from '../js/ui/effects.js';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createSession } from '../js/session.js';
import * as SEA from '../js/season.js';
import * as W from '../js/weather.js';
import * as V from '../js/voices.js';
import * as PET from '../js/pet.js';
import * as SEC from '../js/security.js';

const G = { ...game, ...catalog, ...identity };

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
function studyRec(endMs, { sec = 1500, completed = true, focus = 'Matemáticas', notes = '', pauses = 0 } = {}) {
  return { mode: 'study', completed, plannedSec: 1500, actualSec: sec, sessionStartMs: endMs - sec * 1000, startedAt: new Date(endMs - sec * 1000).toISOString(), endMs, endedAt: new Date(endMs).toISOString(), pauses, focus, notes };
}

test('util: dateKey usa hora local y daysBetween es exacto', () => {
  assert.equal(U.dateKey(new Date(2026, 10, 2, 23, 30)), '2026-11-02'); // 11:30 p. m. sigue siendo el mismo día
  assert.equal(U.daysBetween('2026-11-02', '2026-11-05'), 3);
  assert.equal(U.daysBetween('2026-11-05', '2026-11-02'), -3);
  assert.equal(U.isDateKey('2026-02-31'), false);
  assert.equal(U.formatClock(3725), '1:02:05');
  assert.equal(U.formatMinutes(135), '2 h 15 min');
});

test('util: cleanText quita caracteres de control y de dirección', () => {
  assert.equal(U.cleanText('hola\u202Eadmin\u0000  mundo', 50), 'hola admin mundo');
  assert.equal(U.cleanText('x'.repeat(300), 10).length, 10);
});

test('util: los índices por id no tienen prototipo', () => {
  assert.equal(G.ACHIEVEMENT_BY_ID.constructor, undefined);
  assert.equal(G.SKIN_BY_ID.__proto__, undefined);
  assert.equal(G.SKIN_BY_ID.menta.name, 'Menta');
});

test('rangos: umbrales, progreso y Leyenda con estrellas', () => {
  assert.equal(G.rankForXp(0).name, 'Bronce III');
  assert.equal(G.rankForXp(59).name, 'Bronce III');
  assert.equal(G.rankForXp(60).name, 'Bronce II');
  assert.equal(G.rankForXp(300).name, 'Plata III');
  assert.equal(G.rankForXp(1000).tierName, 'Oro');
  assert.equal(G.rankForXp(16000).name, 'Leyenda');
  assert.equal(G.rankForXp(20000).name, 'Leyenda ★1');
  const r = G.rankForXp(105);
  assert.ok(Math.abs(r.progress - 0.5) < 1e-9);
  assert.equal(r.xpToNext, 45);
  assert.equal(G.STEPS.length, 19);
});

test('XP: minutos + bono de sesión completa + primera del día con racha', () => {
  const r = G.studyReward({ actualSec: 1500, completed: true, dayCreditedSec: 0, capSec: 14400, isFirstToday: true, streak: 3 });
  assert.equal(r.creditedSec, 1500);
  assert.deepEqual(r.items.map((i) => i.xp), [25, 3, 8]);
  assert.equal(r.xp, 36);
});

test('XP: menos de 1 minuto no cuenta y el límite diario recorta', () => {
  assert.equal(G.studyReward({ actualSec: 59, completed: false }).tooShort, true);
  const r = G.studyReward({ actualSec: 3600, completed: true, dayCreditedSec: 14000, capSec: 14400 });
  assert.equal(r.creditedSec, 400);
  assert.equal(r.capped, true);
  const full = G.studyReward({ actualSec: 3600, completed: true, dayCreditedSec: 14400, capSec: 14400 });
  assert.equal(full.xp, 0);
});

test('racha: cuenta días seguidos con 10+ minutos', () => {
  const daily = { '2026-10-30': { studySec: 900 }, '2026-10-31': { studySec: 600 }, '2026-11-01': { studySec: 1200 } };
  assert.deepEqual(G.computeStreak(daily, '2026-11-01'), { current: 3, activeToday: true });
  assert.deepEqual(G.computeStreak(daily, '2026-11-02'), { current: 3, activeToday: false }); // hoy aún puede salvarla
  assert.deepEqual(G.computeStreak(daily, '2026-11-03'), { current: 0, activeToday: false });
  daily['2026-10-31'].studySec = 300;
  assert.equal(G.computeStreak(daily, '2026-11-01').current, 1);
});

test('misiones: 3 por día, deterministas y con una misión principal', () => {
  const a = G.dailyMissions('2026-11-02');
  const b = G.dailyMissions('2026-11-02');
  assert.deepEqual(a, b);
  assert.equal(a.length, 3);
  assert.ok(['sessions', 'minutes'].includes(a[0].type));
  assert.equal(new Set(a.map((m) => m.type)).size, 3);
  const day = G.emptyDay();
  day.sessions = 5; day.studySec = 4000; day.breaks = 3; day.noPauseSessions = 1;
  assert.ok(a.every((m) => !['subjects', 'goal'].includes(m.type))); // ya no hay misiones de materias ni metas
  for (const m of a) assert.equal(G.missionProgress(m, day).done, true);
});

test('temporizador: pausas y reanudaciones cuentan el tiempo real', () => {
  let now = 0;
  const t = T.createTimer({ now: () => now });
  t.start({ mode: 'study', durationSec: 600, focus: 'Física' });
  now = 100_000; t.pause();
  now = 400_000; t.resume(); // 5 minutos en pausa no cuentan
  now = 450_000;
  assert.equal(Math.round(t.elapsedMs() / 1000), 150);
  const rec = t.stopEarly();
  assert.equal(rec.actualSec, 150);
  assert.equal(rec.pauses, 1);
  assert.equal(rec.startedAt, new Date(0).toISOString()); // la hora de inicio real se conserva
});

test('temporizador: complete() usa la hora real de fin aunque se procese tarde', () => {
  let now = 1_000_000;
  const t = T.createTimer({ now: () => now });
  t.start({ mode: 'study', durationSec: 60 });
  now += 30_000; t.pause(); now += 30_000; t.resume();
  now += 500_000; // se cerró la app y volvió mucho después
  assert.equal(t.isDue(), true);
  const rec = t.complete();
  assert.equal(rec.actualSec, 60);
  assert.equal(rec.endMs, 1_000_000 + 30_000 + 30_000 + 30_000);
});

test('temporizador: restore rechaza datos manipulados', () => {
  const t = T.createTimer({ now: () => 1000 });
  assert.equal(t.restore({ status: 'hacked', mode: 'study' }), false);
  assert.equal(t.restore({ status: 'running', mode: 'study', durationSec: 99999999, sessionStartMs: 'x' }), false);
  assert.equal(t.restore({ status: 'running', mode: 'study', durationSec: 99999999, sessionStartMs: 500, runStartMs: 900000, accumulatedMs: -5 }), true);
  assert.equal(t.state.durationSec, T.MAX_SEC); // duración recortada a 3 h
  assert.equal(t.state.runStartMs, 1000); // inicio en el futuro → recortado a "ahora"
  assert.equal(t.state.accumulatedMs, 0);
});

test('motor: una sesión suma XP, racha, logros y gemas', () => {
  const st = S.defaultState();
  const { events } = E.applyStudy(st, studyRec(at(2026, 11, 2)), { todayKey: '2026-11-02' });
  assert.equal(st.progress.xp, 25 + 3 + 5);
  assert.ok(events.some((e) => e.type === 'achievement' && e.id === 'primer-paso'));
  assert.equal(st.progress.gems, G.RARITY.comun.gems);
  assert.equal(st.daily['2026-11-02'].sessions, 1);
  assert.equal(st.progress.cycle, 1);
  assert.equal(st.progress.breakEarned, true);
});

test('motor: subir de rango genera evento y gemas', () => {
  const st = S.defaultState();
  st.progress.xp = 50;
  const { events } = E.applyStudy(st, studyRec(at(2026, 11, 2), { sec: 1500 }), { todayKey: '2026-11-02' });
  const up = events.find((e) => e.type === 'rankup');
  assert.ok(up);
  assert.equal(up.to.name, 'Bronce II');
});

test('motor: el descanso solo da XP tras una sesión completa', () => {
  const st = S.defaultState();
  const brk = { mode: 'break', completed: true, endMs: at(2026, 11, 2, 13) };
  E.applyBreak(st, brk, { todayKey: '2026-11-02' });
  assert.equal(st.progress.xp, 0);
  E.applyStudy(st, studyRec(at(2026, 11, 2, 12)), { todayKey: '2026-11-02' });
  const xp = st.progress.xp;
  E.applyBreak(st, brk, { todayKey: '2026-11-02' });
  assert.equal(st.progress.xp, xp + G.RULES.breakXp);
  E.applyBreak(st, brk, { todayKey: '2026-11-02' });
  assert.equal(st.progress.xp, xp + G.RULES.breakXp); // no se puede repetir
});

test('motor: bono de racha usa la racha que venía hasta ayer', () => {
  const st = S.defaultState();
  E.applyStudy(st, studyRec(at(2026, 10, 31)), { todayKey: '2026-10-31' });
  E.applyStudy(st, studyRec(at(2026, 11, 1)), { todayKey: '2026-11-01' });
  const { reward } = E.applyStudy(st, studyRec(at(2026, 11, 2)), { todayKey: '2026-11-02' });
  assert.equal(reward.items.at(-1).xp, G.RULES.firstOfDayXp + 2);
  const st2 = S.defaultState();
  E.applyStudy(st2, studyRec(at(2026, 10, 30)), { todayKey: '2026-10-30' });
  const r2 = E.applyStudy(st2, studyRec(at(2026, 11, 2)), { todayKey: '2026-11-02' }).reward; // racha rota
  assert.equal(r2.items.at(-1).xp, G.RULES.firstOfDayXp);
});

test('motor: borrar una sesión descuenta su tiempo y XP', () => {
  const st = S.defaultState();
  E.applyStudy(st, studyRec(at(2026, 11, 2)), { todayKey: '2026-11-02' });
  const xpBefore = st.progress.xp;
  const s = st.sessions[0];
  assert.equal(st.daily['2026-11-02'].noPauseSessions, 1);
  assert.equal(E.removeSession(st, s.id).ok, true);
  assert.equal(st.progress.xp, xpBefore - s.xp);
  assert.equal(st.daily['2026-11-02'].studySec, 0);
  assert.equal(st.daily['2026-11-02'].noPauseSessions, 0); // la misión "sin pausar" tampoco queda cumplida
  assert.equal(st.progress.totals.sessions, 0);
  assert.equal(E.removeSession(st, 'no-existe').ok, false);
});

test('motor: reclamar misión exige completarla y solo una vez', () => {
  const st = S.defaultState();
  const [m] = G.dailyMissions('2026-11-02');
  assert.equal(E.claimMission(st, m.id, '2026-11-02').ok, false);
  const day = E.ensureDay(st, '2026-11-02');
  day.sessions = 5; day.studySec = 5000;
  assert.equal(E.claimMission(st, m.id, '2026-11-02').ok, true);
  assert.equal(E.claimMission(st, m.id, '2026-11-02').ok, false);
  assert.equal(E.claimMission(st, 'inventada:x:1', '2026-11-02').ok, false);
});

test('tienda: comprar con gemas y desbloquear por rango', () => {
  const st = S.defaultState();
  assert.equal(E.chooseSkin(st, 'menta', '2026-11-02').ok, false);
  st.progress.gems = 40;
  assert.equal(E.chooseSkin(st, 'menta', '2026-11-02').ok, true);
  assert.equal(st.progress.gems, 10);
  assert.equal(st.settings.skin, 'menta');
  assert.equal(E.chooseSkin(st, 'dorado', '2026-11-02').ok, false);
  st.progress.xp = 1000;
  assert.equal(E.chooseSkin(st, 'dorado', '2026-11-02').ok, true);
  assert.ok(st.progress.owned.includes('dorado'));
});

test('tienda: con Premium usar un tema NO cobra gemas (antes las cobraba)', () => {
  const st = S.defaultState();
  st.progress.gems = 100;
  E.setPremium(st, true);
  const g = st.progress.gems; // ya incluye el regalo de bienvenida
  assert.equal(E.chooseSkin(st, 'menta', '2026-11-02').ok, true);
  assert.equal(st.progress.gems, g);
  assert.equal(st.settings.skin, 'menta');
  assert.ok(!st.progress.owned.includes('menta')); // se usa con Premium, no se compra
  E.setPremium(st, false);
  assert.equal(G.effectivePrefs(st).skin.id, 'clasico'); // Premium venció: vuelve al Clásico
});

test('almacenamiento: una copia manipulada se limpia sin romper nada', () => {
  const evil = JSON.parse(`{
    "app":"studytimer","format":2,"data":{
      "profile":{"nick":"<img src=x onerror=alert(1)>","avatar":"💣","companion":"pinguino","onboarded":true},
      "settings":{"studyMin":99999,"dailyCapMin":-5,"skin":"inexistente","sound":"si"},
      "parental":{"hash":"00","salt":"zz"},
      "progress":{"xp":"1e99","gems":-10,"achievements":{"__proto__":{"x":1},"primer-paso":"2026-11-01T00:00:00Z","falso":"2026-11-01T00:00:00Z"}},
      "daily":{"__proto__":{"studySec":1},"2026-11-01":{"studySec":"600","subjects":{"__proto__":5,"Mate\u202Eticas":3,"Física":"60"}},"no-fecha":{}},
      "tasks":[{"course":"A","title":"B","due":"2026-13-40"},{"course":"Ciencias","title":"Lab","due":"2026-11-09","estHours":1000,"difficulty":9}],
      "sessions":[{"startedAt":"x","endedAt":"y"}]
    }}`);
  const st = S.importBackup(JSON.stringify(evil));
  assert.equal(st.profile.nick, '');
  assert.equal(st.profile.onboarded, false);
  assert.equal(st.profile.avatar, '🐧');
  assert.equal(st.profile.companion, 'pinguino'); // su logro (primer-paso) viene en la copia
  assert.equal('studyMin' in st.settings, false); // los minutos en efecto se derivan, no se guardan
  assert.equal(st.settings.dailyCapMin, 30);
  assert.equal(st.settings.skin, 'clasico');
  assert.equal(st.settings.sound, true);
  assert.equal('parental' in st, false); // el control parental ya no existe: un PIN viejo se descarta
  assert.equal(st.progress.xp, 1e9);
  assert.equal(st.progress.gems, 0);
  assert.deepEqual(Object.keys(st.progress.achievements), ['primer-paso']);
  assert.deepEqual(Object.keys(st.daily), ['2026-11-01']);
  assert.equal(st.daily['2026-11-01'].subjects, undefined); // ya no se guardan materias
  assert.equal(st.daily['2026-11-01'].studySec, 600);
  assert.equal('tasks' in st, false);
  assert.equal(st.sessions.length, 0);
  assert.equal({}.x, undefined); // Object.prototype no fue contaminado
});

test('almacenamiento: importar rechaza archivos ajenos o enormes', () => {
  assert.throws(() => S.importBackup('no es json'), /no es una copia válida/);
  assert.throws(() => S.importBackup('{"app":"otra"}'), /no es una copia de FrostPom/);
  assert.throws(() => S.importBackup('x'.repeat(3 * 1024 * 1024)), /demasiado grande/);
});

test('almacenamiento: migra la v1 y reconstruye el progreso', () => {
  const b = S.memoryBackend();
  b.setItem('st_settings_v1', JSON.stringify({ studyMin: 60, breakMin: 15, autoContinue: false, soundOn: true }));
  b.setItem('st_availability_v1', JSON.stringify({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }));
  b.setItem('st_tasks_v1', JSON.stringify([{ id: 'abcdefgh-1', course: 'Calculus II', title: 'Problem Set 4', dueDateISO: '2026-11-05', estHours: 3, difficulty: 4 }]));
  b.setItem('st_log_v1', JSON.stringify([
    { id: 'a', type: 'study', focus: 'Calculus II', plannedMin: 60, actualSec: 3600, partial: false, startedAtISO: '2026-11-01T14:00:00.000Z', endedAtISO: '2026-11-01T15:00:00.000Z', notes: '' },
    { id: 'b', type: 'study', focus: 'Psychology', plannedMin: 60, actualSec: 1200, partial: true, startedAtISO: '2026-10-31T14:00:00.000Z', endedAtISO: '2026-10-31T14:20:00.000Z', notes: 'ch 6' },
  ]));
  const store = S.createStore(b);
  const { state, migrated } = store.load();
  assert.equal(migrated, true);
  assert.equal(state.settings.preset, 'largo');
  assert.equal(state.settings.autoContinue, false);
  assert.equal('tasks' in state || 'availability' in state, false); // el planificador ya no existe
  assert.equal(state.sessions.length, 2);
  assert.ok(state.sessions.every((x) => x.focus === undefined && x.notes === undefined)); // solo se migra el tiempo
  assert.equal(state.progress.totals.studySec, 4800);
  assert.ok(state.progress.xp >= 80);
  assert.ok(b.getItem('st_log_v1')); // la v1 no se borra
  assert.equal(store.load().migrated, false); // la segunda vez ya lee la v2
});

test('almacenamiento: wipe borra solo las claves de la app', () => {
  const b = S.memoryBackend();
  b.setItem('st2_state', '{}'); b.setItem('st_log_v1', '[]'); b.setItem('otra_app', 'x');
  assert.equal(S.createStore(b).wipe(), 2);
  assert.equal(b.getItem('otra_app'), 'x');
});

test('ranking (primer MVP): sin rivales simulados, solo tu marca', () => {
  const you = { nick: 'ZorroVeloz42', avatar: '🦊', xp: 500, week: 75, season: 900, optIn: true };
  const week = L.localBoard({ period: 'week', you });
  assert.equal(week.length, 1);
  assert.equal(week[0].isYou, true);
  assert.equal(week[0].minutes, 75);
  assert.equal(L.localBoard({ period: 'season', you })[0].minutes, 900);
  assert.equal(L.getProvider({ leaderboard: { mode: 'local' } }).mode, 'local');
  assert.equal(L.getProvider({}).mode, 'local'); // por defecto nunca aparecen bots
});

test('ranking: el orden y los empates para el futuro ranking en línea', () => {
  const rows = L.rankRows([
    { nick: 'b', minutes: 30, xp: 0 }, { nick: 'tú', minutes: 50, xp: 0, isYou: true },
    { nick: 'a', minutes: 50, xp: 0 }, { nick: 'c', minutes: 10, xp: 0 },
  ]);
  assert.deepEqual(rows.map((r) => [r.nick, r.position]), [['tú', 1], ['a', 1], ['b', 3], ['c', 4]]);
});

test('apodos: el generador siempre produce apodos válidos', () => {
  const rnd = U.mulberry32(7);
  for (let i = 0; i < 500; i++) assert.ok(G.isValidNick(G.makeNickname(rnd).nick));
  assert.equal(G.isValidNick('Juan Pérez'), false);
  assert.equal(G.isValidNick('<script>'), false);
});

test('privacidad: las sesiones solo guardan tiempo, no materia ni notas', () => {
  const st = S.defaultState();
  E.applyStudy(st, studyRec(at(2026, 11, 2), { focus: 'Diario íntimo', notes: 'secreto' }), { todayKey: '2026-11-02' });
  const json = JSON.stringify(st);
  assert.ok(!json.includes('Diario') && !json.includes('secreto'));
  assert.equal(st.daily['2026-11-02'].subjects, undefined);
});

test('logro: semana constante (5 días activos en la misma semana)', () => {
  const st = S.defaultState();
  for (const d of [2, 3, 4, 5]) E.applyStudy(st, studyRec(at(2026, 11, d)), { todayKey: `2026-11-0${d}` });
  assert.ok(!st.progress.achievements['semana-constante']);
  const { events } = E.applyStudy(st, studyRec(at(2026, 11, 8)), { todayKey: '2026-11-08' }); // domingo, misma semana
  assert.ok(st.progress.achievements['semana-constante']);
});

test('compañeros: el Pingüino viene con la cuenta; los demás, con su logro', () => {
  const st = S.defaultState();
  assert.equal(E.equipCompanion(st, 'pinguino').ok, true); // incluido desde el inicio
  assert.equal(G.lockedCompanions(st.progress).some((c) => c.id === 'pinguino'), false); // nunca es regalo de Premium
  assert.equal(G.lockedCompanions(st.progress).length, G.COMPANIONS.length - 1);
  const { events } = E.applyStudy(st, studyRec(at(2026, 11, 2)), { todayKey: '2026-11-02' });
  assert.ok(events.some((e) => e.type === 'achievement' && e.id === 'primer-paso'));
  assert.ok(!events.some((e) => e.type === 'companion')); // el primer pomodoro ya no "desbloquea" al pingüino
  assert.equal(st.profile.companion, 'pinguino');
  assert.equal(E.equipCompanion(st, 'oso-polar').ok, false);
  assert.equal(E.equipCompanion(st, null).ok, true);
  const earned = G.COMPANIONS.filter((c) => !c.starter);
  assert.equal(earned.every((c) => G.ACHIEVEMENT_BY_ID[c.unlock]), true);
  assert.equal(new Set(earned.map((c) => c.unlock)).size, earned.length); // un logro por compañero
});

test('duración personalizada: se valida y sobrevive a la migración', () => {
  const st = S.validateState({ settings: { preset: 'personalizado', customStudyMin: 60, customBreakMin: 15, customLongMin: 999 } });
  assert.equal(st.settings.customStudyMin, 60);
  assert.equal(st.settings.customBreakMin, 15);
  assert.deepEqual(G.sessionDurations(st.settings, false), { study: 60, brk: 15, long: 30 }); // largo: el doble del descanso
  const b = S.memoryBackend();
  b.setItem('st_settings_v1', JSON.stringify({ studyMin: 70, breakMin: 12 }));
  const m = S.createStore(b).load().state;
  assert.equal(m.settings.preset, 'personalizado');
  assert.equal(m.settings.customStudyMin, 70);
  assert.equal(m.settings.customBreakMin, 12);
});

test('salud del polo: estudiar limpia, dejar de estudiar contamina', () => {
  const daily = {};
  // Perfil nuevo: empieza casi limpio y se limpia del todo al cumplir la meta de hoy.
  assert.ok(Math.abs(G.poleHealth(daily, '2026-11-02', '2026-11-02') - 0.7) < 1e-9);
  daily['2026-11-02'] = { studySec: G.POLE_GOAL_MIN * 60 };
  assert.equal(G.poleHealth(daily, '2026-11-02', '2026-11-02'), 1);
  // Tres días sin estudiar: muy contaminado.
  assert.equal(G.poleHealth(daily, '2026-11-06', '2026-11-02'), 0);
  assert.equal(G.poleLevel(0).id, 'critico');
  // Volver a estudiar hoy lo recupera bastante.
  daily['2026-11-06'] = { studySec: G.POLE_GOAL_MIN * 60 };
  assert.equal(G.poleLevel(G.poleHealth(daily, '2026-11-06', '2026-11-02')).id, 'contaminado');
  assert.equal(G.poleLevel(0.9).id, 'limpio');
});

test('salud del polo (v6.0.2): después de días sin estudiar, no se queda en 50 %', () => {
  const today = '2026-12-28';
  const at = (min) => G.poleHealth({ [today]: { studySec: min * 60 } }, today, '2026-10-01');
  assert.equal(at(45), 0.5, 'la meta del día limpia la mitad');
  assert.ok(at(70) > at(45), 'después de la meta sigue subiendo');
  assert.equal(at(90), 1);
  assert.equal(at(120), 1, '2 horas: polo limpio, y nunca pasa de 100 %');
  // Ayer cuenta igual que antes: estudiar de más un día no adelanta el siguiente
  assert.ok(Math.abs(G.poleHealth({ '2026-12-27': { studySec: 7200 } }, today, '2026-10-01') - 0.35) < 1e-9);
});

test('cuentas: el nombre de usuario se valida y se filtran ofensas', () => {
  for (const ok of ['Sebas_23', 'pingu.estudia', 'MariaCálculo', 'Calculo2026', 'Ana']) assert.equal(G.checkUsername(ok).ok, true, ok);
  for (const bad of ['ab', 'nombre con espacios', '<script>', '12345', 'putito99', 'Pu7a_123', 'm.i.e.r.d.a', 'n1gg4', 'Hitler88', 'admin', 'x'.repeat(21)]) {
    assert.equal(G.checkUsername(bad).ok, false, bad);
  }
});

test('premium: límites de duración, temas y sonidos', () => {
  assert.deepEqual(G.durationLimits(false), { study: [10, 60], brk: [5, 15] });
  assert.deepEqual(G.durationLimits(true), { study: [1, 180], brk: [1, 60] });
  const aurora = G.SKIN_BY_ID.aurora;
  assert.equal(G.skinStatus(aurora, { gems: 999 }).state, 'premium');
  assert.equal(G.skinStatus(aurora, { premium: true }).state, 'included');
  assert.equal(G.skinStatus(G.SKIN_BY_ID.leyenda, { premium: true }).state, 'included'); // Premium deja usar todos
  assert.equal(G.skinStatus(G.SKIN_BY_ID.dorado, { premium: true, tierIndex: 2 }).state, 'unlockable'); // por rango queda tuyo
  assert.equal(G.canUse(G.AMBIENTS.find((a) => a.id === 'lluvia'), false), true);
  assert.equal(G.canUse(G.AMBIENTS.find((a) => a.id === 'olas'), false), false);
  assert.equal(G.canUse(G.AMBIENTS.find((a) => a.id === 'olas'), true), true);
  assert.equal(G.longBreakFor(15), 30);
  assert.equal(G.longBreakFor(5), 15);
});

test('países: validación (v5.1.0: sin banderas en emoji)', () => {
  assert.equal(G.flagEmoji, undefined, 'el país se muestra con su código, no con un emoji');
  assert.equal(G.isCountry('CO'), true);
  assert.equal(G.isCountry('XX'), false);
  assert.ok(G.countryList().length > 200);
  const st = S.validateState({ profile: { country: '<b>', nick: 'pingu' }, settings: { longBreakOn: false, longEvery: 7, ambient: 'hack', reminders: { time: '25:99', days: [9, 1] } }, premium: { active: 'si' } });
  assert.equal(st.profile.country, '');
  assert.equal('longBreakOn' in st.settings || 'longEvery' in st.settings, false); // el descanso largo ya no se configura
  assert.equal(st.settings.ambient, '');
  assert.equal(st.settings.reminders.time, '18:00');
  assert.deepEqual(st.settings.reminders.days, [1]);
  assert.equal(st.premium.active, false);
});

test('calendario: el mes empieza el lunes y solo tiene los días de ese mes', () => {
  const nov = U.monthCells(2026, 10); // noviembre de 2026 empieza en domingo
  assert.equal(nov.length % 7, 0);
  assert.deepEqual(nov.slice(0, 7), [null, null, null, null, null, null, '2026-11-01']);
  assert.equal(nov.filter(Boolean).length, 30);
  assert.equal(nov.filter(Boolean).at(-1), '2026-11-30');
  const feb = U.monthCells(2027, 1); // febrero de 2027 empieza en lunes y no es bisiesto
  assert.equal(feb[0], '2027-02-01');
  assert.equal(feb.filter(Boolean).length, 28);
  assert.equal(U.formatDayLong('2026-11-03'), 'Martes 3 de noviembre');
});

test('calendario: intensidad por día y resumen del mes', () => {
  assert.deepEqual([0, 5, 14, 15, 44, 45, 89, 90, 200].map((m) => G.studyLevel(m)), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
  const daily = {
    '2026-10-31': { studySec: 9000 }, // otro mes: no cuenta
    '2026-11-01': { studySec: 2820 },
    '2026-11-02': { studySec: 1200 },
    '2026-11-03': { studySec: 0 },
  };
  const sum = G.monthSummary(daily, 2026, 10);
  assert.equal(sum.totalMin, 67);
  assert.equal(sum.activeDays, 2);
  assert.equal(sum.goalDays, 1);
  assert.deepEqual(sum.best, { key: '2026-11-01', min: 47 });
  assert.deepEqual(G.monthSummary({}, 2026, 10), { totalMin: 0, activeDays: 0, goalDays: 0, best: null });
});

test('duración: se deriva del modo elegido y Premium vencido vuelve a los límites gratis', () => {
  const settings = { preset: 'enfoque', customStudyMin: 120, customBreakMin: 30 };
  assert.deepEqual(G.sessionDurations(settings, false), { study: 45, brk: 10, long: 20 });
  settings.preset = 'personalizado';
  assert.deepEqual(G.sessionDurations(settings, true), { study: 120, brk: 30, long: 45 });
  assert.deepEqual(G.sessionDurations(settings, false), { study: 60, brk: 15, long: 30 });
  const st = S.defaultState();
  const r = E.setCustomMinutes(st, 'customStudyMin', 120, '2026-11-02');
  assert.equal(r.clamped, true);
  assert.equal(st.settings.customStudyMin, 60);
  assert.equal(st.settings.preset, 'personalizado');
  assert.ok(r.events.some((e) => e.type === 'achievement' && e.id === 'a-tu-medida'));
  assert.equal(E.choosePreset(st, 'mini', '2026-11-02').ok, true);
  assert.equal(st.settings.customStudyMin, 60); // Mi ritmo se conserva al cambiar de modo
  assert.equal(E.choosePreset(st, 'inventado', '2026-11-02').ok, false);
});

test('duración: el descanso largo llega cada 4 pomodoros completos', () => {
  assert.equal(G.nextModeAfter({ mode: 'study', completed: true }, 3), 'break');
  assert.equal(G.nextModeAfter({ mode: 'study', completed: true }, 4), 'long');
  assert.equal(G.nextModeAfter({ mode: 'study', completed: false }, 4), 'break');
  assert.equal(G.nextModeAfter({ mode: 'long', completed: true }, 4), 'study');
});

test('preferencias en efecto: tono y sonido Premium no suenan sin Premium', () => {
  const st = S.defaultState();
  st.settings.tonePack = 'arcade';
  st.settings.ambient = 'olas';
  assert.equal(G.effectivePrefs(st).tonePack, 'clasico');
  assert.equal(G.effectivePrefs(st).ambient, null);
  E.setPremium(st, true);
  assert.equal(G.effectivePrefs(st).tonePack, 'arcade');
  assert.equal(G.effectivePrefs(st).ambient.id, 'olas');
});

test('almacenamiento: si guardar falla, los cambios en memoria no se pierden', () => {
  const b = S.memoryBackend();
  const store = S.createStore(b);
  const { state } = store.load();
  store.save(state);
  state.progress.xp = 77; // cambio en memoria
  const realSet = b.setItem;
  b.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.equal(store.save(state), false);
  assert.equal(store.refresh(state).progress.xp, 77); // antes se releía lo viejo y se perdía
  b.setItem = realSet;
  // Otra pestaña sí guardó algo distinto: refresh lo trae.
  const other = S.defaultState();
  other.progress.xp = 500;
  b.setItem(S.KEY, JSON.stringify(other));
  assert.equal(store.refresh(state).progress.xp, 500);
});

test('almacenamiento: preferencias pequeñas con prefijo propio', () => {
  const b = S.memoryBackend();
  const store = S.createStore(b, S.memoryBackend());
  store.pref.set('activity_tab', 'cal');
  assert.equal(store.pref.get('activity_tab'), 'cal');
  assert.equal(b.getItem('st2_activity_tab'), 'cal');
  store.tab.set('unlocked', '1');
  assert.equal(store.tab.get('unlocked'), '1');
  assert.equal(b.getItem('st2_unlocked'), null); // va a sessionStorage, no a localStorage
});

function sessionRig() {
  let now = at(2026, 11, 2, 9);
  const store = S.createStore(S.memoryBackend());
  const mins = { study: 25, break: 5, long: 15 };
  const durationFor = (m) => mins[m] * 60;
  const session = createSession({ store, now: () => now, durationFor });
  return { store, session, durationFor, now: () => now, tick: (ms) => { now += ms; } };
}

test('bloque en curso: empezar, pausar, continuar y terminar a tiempo', async () => {
  const { session, tick, store } = sessionRig();
  assert.equal(session.state.durationSec, 25 * 60);
  assert.equal(session.toggle(), 'start');
  tick(10 * 60e3);
  assert.equal(session.toggle(), 'pause');
  assert.equal(store.loadTimer().status, 'paused'); // cada acción queda guardada
  tick(60 * 60e3);
  assert.equal(session.toggle(), 'resume');
  tick(15 * 60e3);
  assert.equal(session.isDue(), true);
  const rec = await session.completeDue();
  assert.equal(rec.actualSec, 25 * 60);
  assert.equal(rec.completed, true);
  assert.equal(rec.pauses, 1);
  session.advance('break');
  assert.equal(session.state.mode, 'break');
  assert.equal(session.state.durationSec, 5 * 60);
});

test('bloque en curso: dos pestañas no registran la misma sesión dos veces', async () => {
  const { session, tick, store, durationFor, now } = sessionRig();
  session.toggle();
  tick(26 * 60e3);
  const other = createSession({ store, now, durationFor });
  assert.ok(await other.completeDue()); // la otra pestaña llega primero
  assert.equal(await session.completeDue(), null);
  assert.equal(session.state.status, 'idle');
});

test('bloque en curso: terminar antes exige 1 minuto y saltar avisa si se pierde tiempo', () => {
  const { session, tick } = sessionRig();
  assert.equal(session.finishEarly(), null); // no hay nada corriendo
  session.toggle();
  tick(30e3);
  assert.deepEqual(session.finishEarly(), { tooShort: true });
  tick(5 * 60e3);
  assert.deepEqual(session.skip(), { skippedStudy: true, lost: true });
  assert.equal(session.state.mode, 'break');
  assert.deepEqual(session.skip(), { skippedStudy: false, lost: false });
  assert.equal(session.state.mode, 'study');
  session.toggle();
  tick(10 * 60e3);
  const { rec } = session.finishEarly();
  assert.equal(rec.actualSec, 600);
  assert.equal(rec.completed, false);
});

test('bloque en curso: una recarga retoma el bloque donde iba', () => {
  const { session, tick, store, durationFor, now } = sessionRig();
  session.toggle();
  tick(5 * 60e3);
  const reopened = createSession({ store, now, durationFor });
  assert.equal(reopened.state.status, 'running');
  assert.equal(Math.round(reopened.elapsedMs() / 1000), 300);
});

test('temporadas: trimestres del calendario con nombre y días restantes', () => {
  const nov = SEA.seasonFor(new Date(2026, 10, 3));
  assert.equal(nov.id, '2026-10');
  assert.equal(nov.name, 'Temporada oct – dic 2026');
  assert.equal(nov.startKey, '2026-10-01');
  assert.equal(nov.endKey, '2026-12-31');
  assert.equal(SEA.daysLeft(nov, '2026-11-03'), 59);
  assert.equal(SEA.daysLeft(nov, '2026-12-31'), 1);
  assert.equal(SEA.seasonFor(new Date(2027, 0, 1)).id, '2027-01');
  assert.equal(SEA.seasonFor(new Date(2026, 10, 3), 1).name, 'Temporada Noviembre 2026');
  assert.equal(SEA.seasonById('2026-11').id, '2026-10'); // un mes dentro del trimestre
  assert.equal(SEA.seasonById('2026-13'), null);
  assert.equal(SEA.seasonReward(0), 10);
  assert.equal(SEA.seasonReward(6), 100);
});

test('temporadas: al cambiar, se archiva el resumen, se dan gemas y vuelve Bronce III', () => {
  const st = S.defaultState();
  st.progress.xp = 1450; // Oro II
  st.progress.gems = 5;
  st.progress.achievements['primer-paso'] = '2026-11-01T00:00:00Z';
  st.progress.owned.push('menta');
  st.daily['2026-11-01'] = { ...game.emptyDay(), studySec: 3000, creditedSec: 3000 };
  st.daily['2026-11-02'] = { ...game.emptyDay(), studySec: 1200, creditedSec: 1200 };
  st.sessions = [
    { id: 'aaaaaaaa1', startedAt: '2026-11-02T15:00:00.000Z', endedAt: '2026-11-02T15:20:00.000Z', actualSec: 1200, xp: 20 },
  ];
  // Datos de antes de las temporadas: solo adopta la actual, sin borrar nada.
  let r = E.rolloverSeason(st, new Date(2026, 10, 3));
  assert.equal(st.progress.season, '2026-10');
  assert.equal(r.events.length, 0);
  assert.equal(st.progress.xp, 1450);
  // Misma temporada: nada cambia.
  assert.equal(E.rolloverSeason(st, new Date(2026, 11, 31)).ok, false);
  // Nueva temporada.
  r = E.rolloverSeason(st, new Date(2027, 0, 1, 9));
  assert.equal(r.events[0].type, 'season');
  assert.equal(st.progress.season, '2027-01');
  assert.equal(st.progress.xp, 0);
  assert.equal(game.rankForXp(st.progress.xp).name, 'Bronce III');
  assert.equal(st.progress.gems, 5 + SEA.seasonReward(2));
  assert.deepEqual(st.seasons[0], { id: '2026-10', months: 3, xp: 1450, rank: 'Oro II', tierIndex: 2, studyMin: 70, activeDays: 2, goalDays: 1, gems: 40 });
  assert.equal(st.sessions.length, 0); // detalle viejo borrado
  assert.equal(st.daily['2026-11-01'].studySec, 3000); // el calendario se conserva
  assert.ok(st.progress.achievements['primer-paso'] && st.progress.owned.includes('menta'));
  // Reloj atrasado: no se borra nada.
  st.progress.xp = 99;
  assert.equal(E.rolloverSeason(st, new Date(2026, 5, 1)).ok, false);
  assert.equal(st.progress.xp, 99);
});

test('temporadas: el archivo se valida y el ranking usa minutos de la temporada', () => {
  const st = S.validateState({
    progress: { xp: 10, season: '2026-10' },
    seasons: [{ id: '2026-07', xp: 1450, rank: '<b>Hack</b>', studyMin: 99, gems: 9999 }, { id: 'malo' }, { id: '__proto__' }],
    daily: { '2026-11-01': { studySec: 600, creditedSec: 600 }, '2026-09-30': { studySec: 600, creditedSec: 600 } },
  });
  assert.equal(st.progress.season, '2026-10');
  assert.equal(st.seasons.length, 1);
  assert.equal(st.seasons[0].rank, 'Oro II'); // el nombre se recalcula, no se confía en la copia
  assert.equal(st.seasons[0].gems, 1000);
  assert.equal(E.boardMinutes(st, new Date(2026, 10, 3, 12)).season, 10);
  const rows = L.localBoard({ period: 'season', you: { nick: 'pingu_estudia', avatar: '🐧', xp: 10, week: 0, season: 10, optIn: true } });
  assert.equal(rows.find((x) => x.isYou).minutes, 10);
});

test('clima: nieva casi siempre, cambia cada 3 horas y es igual para todos', () => {
  const count = { clear: 0, light: 0, medium: 0, heavy: 0 };
  for (let d = 1; d <= 30; d++) for (let h = 0; h < 24; h += 3) count[W.weatherAt(`2026-11-${U.pad2(d)}`, h)]++;
  const total = 240;
  assert.ok(count.clear / total < 0.4, 'más días con nieve que despejados');
  assert.ok(count.light > 0 && count.medium > 0 && count.heavy > 0, 'hay nieve poca, media y mucha');
  assert.equal(W.weatherAt('2026-11-03', 15), W.weatherAt('2026-11-03', 17.9)); // mismo bloque
  assert.ok(W.WEATHER_IDS.includes(W.weatherFor(new Date(2026, 10, 3, 16), 'America/Bogota')));
  assert.deepEqual(W.weatherLabel('clear', { night: true }), { icon: 'clima-luna', text: 'Noche despejada' });
  assert.equal(W.weatherLabel('heavy', { dirty: true }).text, 'Nevada fuerte (gris por el esmog)');
});

test('onomatopeyas: cada animal tiene su voz y cambia con el momento', () => {
  const first = () => 0;
  assert.equal(V.pickVoice('penguin', {}, () => 0.9), V.VOICES.penguin[Math.floor(0.9 * V.VOICES.penguin.length)]);
  assert.equal(V.pickVoice('bear', { night: true }, first), 'Zzz…');
  assert.equal(V.pickVoice('fox', { weather: 'heavy' }, first), '¡Brrr, yip!');
  assert.ok(['¡Cof, cof!', '¡Puaj!', '¡Cof!'].includes(V.pickVoice('seal', { dirty: true }, first)));
  assert.match(V.pickVoice('penguin', { studying: true }), /bajito/);
  assert.ok(V.VOICES.penguin.includes(V.pickVoice('desconocido', {}, () => 0.1)));
  for (const kind of Object.values(V.COMPANION_KIND)) assert.ok(V.VOICES[kind], kind);
});

test('util: localParts da el día y la hora de otra zona horaria', () => {
  const at = new Date(Date.UTC(2026, 10, 4, 2, 30)); // 4 nov 02:30 UTC = 3 nov 21:30 en Bogotá
  assert.deepEqual(U.localParts(at, 'America/Bogota'), { key: '2026-11-03', hour: 21.5 });
  assert.equal(U.localParts(at, 'Asia/Tokyo').key, '2026-11-04');
});

test('tienda: la barriguita baja con el tiempo y cada animal tiene sus favoritas', () => {
  const st = S.defaultState();
  const t0 = new Date('2026-11-03T12:00:00.000Z');
  assert.equal(PET.currentPetId(st), 'pinguino'); // sin compañero, el pingüino
  assert.equal(PET.fullness(st, 'pinguino', t0), PET.START_FULLNESS); // recién llegado
  PET.settle(st, t0); // al abrir la app, su barriguita empieza a correr
  assert.deepEqual(st.pets.pinguino, { fullness: PET.START_FULLNESS, at: t0.toISOString() });
  assert.equal(PET.fullness(st, 'pinguino', new Date('2026-11-03T22:00:00.000Z')), 30); // 10 h × 3
  assert.equal(PET.fullness(st, 'pinguino', new Date('2026-11-05T12:00:00.000Z')), 0); // nunca baja de 0
  assert.equal(PET.mood(90).id, 'lleno');
  assert.equal(PET.mood(10).id, 'mucha-hambre');
  assert.equal(PET.mood(0).id, 'muriendo');
  assert.equal(PET.fillFor('pinguino', 'pescado'), 18); // favorito: 12 × 1,5
  assert.equal(PET.fillFor('oso-polar', 'pescado'), 12);
  assert.equal(PET.FOODS.length, 12);
  assert.ok(PET.FOODS.every((f) => f.cost >= 2 && f.cost <= 8 && /^assets\/food\/[a-z-]+\.webp$/.test(f.img)));
  for (const [id, pet] of Object.entries(PET.PETS)) {
    assert.ok(catalog.COMPANION_BY_ID[id], `${id} es un compañero`);
    assert.ok(pet.favorites.every((f) => PET.FOOD_BY_ID[f]), `${id}: favoritas válidas`);
  }
});

test('tienda: darle de comer cobra gemas, llena la barriguita y respeta los límites', () => {
  const st = S.defaultState();
  st.pets.pinguino = { fullness: 60, at: '2026-11-03T12:00:00.000Z' };
  const now = new Date('2026-11-03T22:00:00.000Z'); // barriguita en 30
  st.progress.gems = 3;
  let r = E.feedPet(st, 'pescado', now);
  assert.equal(r.ok, true);
  assert.equal(st.progress.gems, 1);
  assert.equal(st.pets.pinguino.fullness, 48); // 30 + 18 (favorito)
  assert.equal(r.events[0].type, 'fed');
  assert.equal(r.events[0].favorite, true);
  assert.equal(st.progress.totals.fed, 1);
  r = E.feedPet(st, 'pollo', now);
  assert.deepEqual([r.ok, r.reason], [false, 'gems']);
  assert.equal(st.progress.gems, 1); // no se cobró nada
  st.progress.gems = 100;
  for (let i = 0; i < 3; i++) E.feedPet(st, 'almeja', now);
  assert.equal(st.pets.pinguino.fullness, 100);
  r = E.feedPet(st, 'pescado', now);
  assert.deepEqual([r.ok, r.reason], [false, 'full']);
  assert.equal(E.feedPet(st, 'piedra', now).reason, 'unknown');
  // Con otro compañero, come él (cada mascota tiene su propia barriguita) y el pingüino descansa.
  st.progress.gifted.push('oso-polar');
  assert.equal(E.equipCompanion(st, 'oso-polar', now).ok, true);
  assert.equal(st.pets['oso-polar'].fullness, PET.START_FULLNESS); // llega con 60
  E.feedPet(st, 'jamon', now);
  assert.ok(st.pets['oso-polar'].fullness > 60);
  assert.deepEqual(st.pets.pinguino, { fullness: 100, at: now.toISOString(), rest: true });
});

test('tienda: los datos de las mascotas se validan al cargar', () => {
  const st = S.validateState({
    v: 4,
    pets: {
      pinguino: { fullness: 250, at: '2026-11-03T12:00:00.000Z', name: '  Copito   Nieve ' },
      dragon: { fullness: 50, at: '2026-11-03T12:00:00.000Z' },
      __proto__: { fullness: 1 },
      'oso-polar': { fullness: 40, at: 'ayer' },
      'zorro-artico': { fullness: 30, at: '2026-11-03T12:00:00.000Z', rest: true, name: '<script>' },
      'oso-marino': { fullness: 70, at: '2026-11-03T12:00:00.000Z', dead: '2026-11-06T12:00:00.000Z', rest: true },
    },
    progress: { totals: { fed: 7, revived: 2 } },
  });
  assert.deepEqual(Object.keys(st.pets).sort(), ['oso-marino', 'pinguino', 'zorro-artico']);
  assert.equal(st.pets.pinguino.fullness, 100);
  assert.equal(st.pets.pinguino.name, 'Copito Nieve');
  assert.deepEqual(st.pets['zorro-artico'], { fullness: 30, at: '2026-11-03T12:00:00.000Z', rest: true }); // el nombre raro se descarta
  assert.deepEqual(st.pets['oso-marino'], { fullness: 0, at: '2026-11-03T12:00:00.000Z', dead: '2026-11-06T12:00:00.000Z' });
  assert.equal(st.progress.totals.fed, 7);
  assert.equal(st.progress.totals.revived, 2);
  assert.equal(V.pickVoice('bear', { ate: 'favorite' }), '¡Mi favorito! ¡Groar!');
  assert.equal(V.pickVoice('penguin', { hungry: true }, () => 0.1), '¡Pi-pi… tengo hambre!');
  assert.equal(V.pickVoice('fox', { starving: true, hungry: true }, () => 0.1), '¡Buaaa! ¡Yip… hambre!');
  assert.equal(V.pickVoice('seal', { revived: true }), '¡Volví! ¡Arf arf!');
});

test('v4.2: con hambre se pone triste, llora y a los 3 días en 0 se muere', () => {
  const st = S.defaultState();
  const t0 = new Date('2026-11-01T00:00:00.000Z');
  st.pets.pinguino = { fullness: 90, at: t0.toISOString() };
  const at = (h) => new Date(t0.getTime() + h * 3600000);
  assert.equal(PET.face(PET.petStatus(st, 'pinguino', at(0))), 'feliz');
  assert.equal(PET.face(PET.petStatus(st, 'pinguino', at(15))), 'triste'); // 45
  assert.equal(PET.face(PET.petStatus(st, 'pinguino', at(25))), 'lloroso'); // 15
  const zero = PET.petStatus(st, 'pinguino', at(31)); // llegó a 0 a las 30 h
  assert.equal(PET.face(zero), 'llorando');
  assert.equal(Math.round(zero.hoursLeft), 71);
  assert.equal(PET.face(PET.petStatus(st, 'pinguino', at(30 + 60))), 'debil'); // le quedan 12 h
  const dead = PET.petStatus(st, 'pinguino', at(30 + 72));
  assert.equal(dead.dead, true);
  assert.equal(dead.diedAt, at(102).toISOString());
  assert.equal(PET.face(dead), 'muerto');
  assert.equal(PET.mood(0, dead).id, 'muerto');
  // Muerta no come
  st.progress.gems = 100;
  assert.deepEqual([E.feedPet(st, 'pescado', at(110)).reason], ['dead']);
  assert.equal(st.progress.gems, 100);
});

test('v4.2: revivir cuesta gemas y vuelve con la barriguita a la mitad (con su nombre)', () => {
  const st = S.defaultState();
  st.pets.pinguino = { fullness: 0, at: '2026-11-01T00:00:00.000Z', name: 'Copito' };
  const now = new Date('2026-11-05T00:00:00.000Z'); // 96 h en 0: muerto
  st.progress.gems = PET.REVIVE_COST - 1;
  assert.equal(E.revivePet(st, now).reason, 'gems');
  st.progress.gems = PET.REVIVE_COST + 5;
  const r = E.revivePet(st, now);
  assert.equal(r.ok, true);
  assert.equal(r.events[0].type, 'revived');
  assert.equal(st.progress.gems, 5);
  assert.deepEqual(st.pets.pinguino, { fullness: PET.REVIVE_FULLNESS, at: now.toISOString(), name: 'Copito' });
  assert.equal(st.progress.totals.revived, 1);
  assert.equal(E.revivePet(st, now).reason, 'alive'); // vivo no se revive
});

test('v4.2: solo le da hambre a la mascota que está contigo; las demás descansan', () => {
  const st = S.defaultState();
  st.progress.gifted.push('zorro-artico');
  const t0 = new Date('2026-11-01T00:00:00.000Z');
  st.pets.pinguino = { fullness: 80, at: t0.toISOString(), name: 'Pingu' };
  E.equipCompanion(st, 'zorro-artico', new Date('2026-11-01T10:00:00.000Z')); // pingüino en 50
  assert.deepEqual(st.pets.pinguino, { fullness: 50, at: '2026-11-01T10:00:00.000Z', name: 'Pingu', rest: true });
  // Un mes después el pingüino sigue igual (descansando) y no se murió
  const later = new Date('2026-12-01T10:00:00.000Z');
  assert.deepEqual([PET.fullness(st, 'pinguino', later), PET.isDead(st, 'pinguino', later)], [50, false]);
  assert.equal(PET.isDead(st, 'zorro-artico', later), true); // el zorro sí estaba contigo
  // Al volver, su barriguita corre desde ese momento
  E.equipCompanion(st, null, later);
  assert.deepEqual(st.pets.pinguino, { fullness: 50, at: later.toISOString(), name: 'Pingu' });
  assert.equal(st.pets['zorro-artico'].dead, '2026-11-05T06:00:00.000Z'); // llegó a las 10:00 con 60: 20 h hasta 0 + 72 h
  assert.equal(PET.needsSettle(st), false);
  st.profile.companion = 'zorro-artico'; // cambió en otro equipo (sin equipCompanion)
  assert.equal(PET.needsSettle(st), true);
});

test('v4.2: los datos de la v4.1 no encuentran a la mascota muerta al actualizar', () => {
  const st = S.validateState({ v: 3, createdAt: '2026-01-01T00:00:00.000Z', pets: { 'oso-polar': { fullness: 90, at: '2026-01-02T00:00:00.000Z' } } });
  assert.equal(st.v, 4);
  // El pingüino (de ahora) estaba en 0 hace meses: ahora tiene sus 3 días de gracia
  const p = PET.petStatus(st, 'pinguino');
  assert.equal(p.dead, false);
  assert.ok(p.hoursLeft > 71);
  assert.equal(st.pets['oso-polar'].rest, true); // el oso descansa
  assert.equal(st.pets['oso-polar'].fullness, 0);
});

test('v4.2: el nombre de la mascota se revisa (largo, letras y respeto)', () => {
  assert.deepEqual(PET.checkPetName('  Señor   Copito '), { ok: true, value: 'Señor Copito' });
  assert.deepEqual(PET.checkPetName(''), { ok: true, value: '' }); // vacío = quitar el nombre
  assert.equal(PET.checkPetName('Pingüinito del Polo Sur').ok, false); // más de 16
  assert.equal(PET.checkPetName('<b>hola</b>').ok, false);
  assert.equal(PET.checkPetName('🐧🐧').ok, false);
  assert.equal(PET.checkPetName('...').ok, false);
  assert.equal(PET.checkPetName('puta').ok, false);
  assert.equal(PET.checkPetName("¡Kiki-2!").ok, true);
  assert.equal(PET.checkPetName(42).ok, false);
  const st = S.defaultState();
  assert.equal(E.namePet(st, 'Copito').ok, true);
  assert.equal(PET.petName(st, 'pinguino'), 'Copito');
  assert.equal(E.namePet(st, 'puta').ok, false);
  assert.equal(PET.petName(st, 'pinguino'), 'Copito');
  E.namePet(st, '');
  assert.equal(PET.petName(st, 'pinguino'), '');
});

test('foto de perfil: solo imágenes WebP, JPEG o PNG en base64 y de tamaño razonable', () => {
  const ok = 'data:image/webp;base64,UklGRhIAAABXRUJQVlA4TAYAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
  const v = (photo) => S.validateState({ profile: { nick: 'pingu', photo } }).profile.photo;
  assert.equal(v(ok), ok);
  assert.equal(v('data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Pi8vPC9zY3JpcHQ+PC9zdmc+'), ''); // SVG no
  assert.equal(v('https://ejemplo.com/foto.jpg'), ''); // enlaces no
  assert.equal(v('data:image/png;base64,abc"><img src=x onerror=alert(1)>'), '');
  assert.equal(v('data:image/jpeg;base64,' + 'A'.repeat(400000)), ''); // demasiado grande
  assert.equal(S.defaultState().profile.photo, '');
});

test('premium: el regalo de bienvenida da 1000 gemas y una mascota limitada, una sola vez', () => {
  const st = S.defaultState();
  st.progress.gems = 20;
  const r = E.setPremium(st, true);
  assert.equal(st.progress.gems, 1020);
  assert.ok(r.events.some((e) => e.type === 'premiumGift' && e.gems === 1000 && e.choosePet));
  assert.equal(st.premium.bonusClaimed, true);
  assert.equal(st.premium.giftPending, true);
  // Activar y desactivar no repite el regalo
  E.setPremium(st, false);
  E.setPremium(st, true);
  assert.equal(st.progress.gems, 1020);
  // Elegir la mascota: solo una que no tengas
  assert.equal(E.giftCompanion(st, 'no-existe').ok, false);
  assert.equal(E.giftCompanion(st, 'oso-polar').ok, true);
  assert.deepEqual(st.progress.gifted, ['oso-polar']);
  assert.equal(st.premium.giftPending, false);
  assert.equal(E.giftCompanion(st, 'zorro-artico').ok, false); // el regalo ya se usó
  assert.equal(E.equipCompanion(st, 'oso-polar').ok, true);
  assert.equal(st.profile.companion, 'oso-polar');
});

test('premium: la mascota regalada sobrevive a guardar/cargar y no repite la ceremonia', () => {
  const st = S.defaultState();
  E.setPremium(st, true);
  E.giftCompanion(st, 'oso-polar');
  E.equipCompanion(st, 'oso-polar');
  const back = S.validateState(JSON.parse(JSON.stringify(st)));
  assert.deepEqual(back.progress.gifted, ['oso-polar']);
  assert.equal(back.profile.companion, 'oso-polar');
  assert.equal(back.premium.bonusClaimed, true);
  assert.equal(back.premium.giftPending, false);
  // Una copia manipulada no puede inventarse mascotas ni un regalo pendiente
  const evil = S.validateState({ ...JSON.parse(JSON.stringify(S.defaultState())), premium: { active: true, giftPending: true }, progress: { gifted: ['dragon', 'oso-polar', 'oso-polar'] } });
  assert.deepEqual(evil.progress.gifted, ['oso-polar']);
  assert.equal(evil.premium.giftPending, false);
});

// ---------------------------------------------------------------------------
// v3.5: "el reloj me espera" y "mantener sesión iniciada"
// ---------------------------------------------------------------------------
test('ajustes: el descanso automático se elige aparte y hereda el ajuste antiguo', () => {
  assert.equal(S.defaultState().settings.autoBreak, true);
  // Datos de antes (solo "Seguir solo" apagado): el descanso tampoco empieza solo.
  assert.equal(S.validateState({ settings: { autoContinue: false } }).settings.autoBreak, false);
  // Ya elegido por separado: se respeta cada uno.
  const st = S.validateState({ settings: { autoContinue: true, autoBreak: false } });
  assert.equal(st.settings.autoBreak, false);
  assert.equal(st.settings.autoContinue, true);
  assert.equal(S.validateState({ settings: { autoBreak: 'sí' } }).settings.autoBreak, true); // tipo inválido → por defecto
});

test('sesión recordada: el token abre solo su cuenta, vigente y con la huella correcta', async () => {
  const t = SEC.newRememberToken();
  assert.match(t, /^[0-9a-f]{64}$/);
  const tag = await SEC.rememberTag(t);
  const acc = { username: 'Pingu.Estudia', remember: tag };
  const now = Date.now();
  const rec = { u: 'pingu.estudia', t, exp: now + 1000 };
  assert.equal(await SEC.rememberValid(rec, acc, now), true);
  assert.equal(await SEC.rememberValid({ ...rec, exp: now - 1 }, acc, now), false); // vencido
  assert.equal(await SEC.rememberValid({ ...rec, exp: now + SEC.REMEMBER_MS * 2 }, acc, now), false); // fecha inventada
  assert.equal(await SEC.rememberValid({ ...rec, u: 'otro_usuario' }, acc, now), false); // otra cuenta
  assert.equal(await SEC.rememberValid({ ...rec, t: SEC.newRememberToken() }, acc, now), false); // otro token
  assert.equal(await SEC.rememberValid(rec, { username: 'Pingu.Estudia' }, now), false); // la cuenta lo desactivó
});

test('sesión recordada: la cuenta solo guarda la huella y el token se valida al leerlo', () => {
  const base = { username: 'pingu_estudia', hash: 'a'.repeat(64), salt: 'b'.repeat(32), iter: 210000 };
  assert.equal(S.validateState({ account: { ...base, remember: 'c'.repeat(64) } }).account.remember, 'c'.repeat(64));
  assert.equal('remember' in S.validateState({ account: { ...base, remember: '<script>' } }).account, false);
  const b = S.memoryBackend();
  const store = S.createStore(b, S.memoryBackend());
  assert.equal(store.loadRemember(), null);
  store.saveRemember({ u: 'pingu_estudia', t: 'd'.repeat(64), exp: 123 });
  assert.deepEqual(store.loadRemember(), { u: 'pingu_estudia', t: 'd'.repeat(64), exp: 123 });
  assert.ok(b.getItem('st2_remember')); // vive en localStorage: sobrevive al cerrar la app
  b.setItem('st2_remember', JSON.stringify({ u: 'pingu_estudia', t: 'corto', exp: 1 }));
  assert.equal(store.loadRemember(), null); // manipulado → se ignora
  store.clearRemember();
  assert.equal(b.getItem('st2_remember'), null);
});

// ---------------------------------------------------------------------
// v3.9 — Ranking global
// ---------------------------------------------------------------------
import * as BOARD from '../js/board.js';
// (readFileSync y existsSync se importan arriba)

test('ranking global: la edad se calcula con mes y año (13 años o más)', () => {
  const now = new Date(2026, 10, 15); // 15 de noviembre de 2026
  assert.equal(BOARD.ageYears('2013-10', now), 13); // cumplió en octubre
  assert.equal(BOARD.ageYears('2013-11', now), 12); // en el mes del cumpleaños se cuenta como "aún no"
  assert.equal(BOARD.ageYears('2013-12', now), 12);
  assert.equal(BOARD.oldEnough('2013-10', now), true);
  assert.equal(BOARD.oldEnough('2014-01', now), false);
  assert.equal(BOARD.oldEnough('2000-05', now), true);
  for (const bad of ['', '2013', '2013-13', '13-2013', '1800-01', null]) assert.equal(BOARD.isBirth(bad), false, String(bad));
  assert.equal(BOARD.ageYears('nope', now), -1);
});

test('ranking global: la semana se reinicia el lunes 00:00 UTC', () => {
  const at = (iso) => BOARD.nextWeekReset(new Date(iso)).toISOString();
  assert.equal(at('2026-11-08T23:59:00Z'), '2026-11-09T00:00:00.000Z'); // domingo → lunes siguiente
  assert.equal(at('2026-11-09T00:00:00Z'), '2026-11-16T00:00:00.000Z'); // lunes → el otro lunes
  assert.equal(at('2026-11-11T12:00:00Z'), '2026-11-16T00:00:00.000Z'); // miércoles
});

test('ranking global: el servidor usa las mismas reglas de nombres y avatares que la app', () => {
  const sql = readFileSync(new URL('../server/supabase/schema.sql', import.meta.url), 'utf8');
  const arr = (fn) => {
    const body = sql.slice(sql.indexOf(`function private.${fn}()`));
    const inside = body.slice(body.indexOf('array[') + 6, body.indexOf(']', body.indexOf('array[')));
    return [...inside.matchAll(/'([^']*)'/g)].map((m) => m[1]);
  };
  assert.deepEqual(arr('blocked_patterns'), identity.BLOCKED_PATTERNS, 'private.blocked_patterns() debe coincidir con identity.BLOCKED_PATTERNS');
  assert.deepEqual(arr('blocked_sounds'), identity.BLOCKED_SOUNDS, 'private.blocked_sounds() debe coincidir con identity.BLOCKED_SOUNDS (node tools/nombres-sql.mjs)');
  assert.deepEqual(arr('avatars'), identity.SERVER_AVATARS, 'private.avatars() debe coincidir con identity.SERVER_AVATARS');
  for (const a of identity.AVATARS) assert.ok(identity.SERVER_AVATARS.includes(a), `el servidor acepta el avatar ${a}`);
  assert.ok(sql.includes(`'${identity.ALLOWED_PARTS.join('|')}'`), 'las palabras permitidas deben coincidir');
  assert.ok(sql.includes(identity.LOOKALIKES[0]) && sql.includes(identity.LOOKALIKES[1]), 'las letras parecidas deben coincidir (node tools/nombres-sql.mjs)');
  assert.ok(sql.includes('select 4 * 60 * 60'), 'el tope diario del servidor es 4 h');
});

test('nombres (v4.5.1): la lista de prueba de los dos lados (tests/_nombres.json)', () => {
  const d = JSON.parse(readFileSync(new URL('./_nombres.json', import.meta.url), 'utf8'));
  for (const ok of d.permitidos) assert.equal(identity.checkUsername(ok).ok, true, `debería permitir "${ok}"`);
  for (const bad of d.bloqueados) assert.equal(identity.isBlockedName(bad), true, `debería bloquear "${bad}"`);
  // Los que pasaron en la prueba cerrada
  assert.equal(identity.checkUsername('PoossyDestroyer').ok, false);
  assert.equal(identity.checkUsername('Jeffery_Epstein').ok, false);
});

test('nombres (v4.5.1): ningún apodo que inventa la app queda bloqueado', () => {
  const adjs = ['Veloz', 'Brillante', 'Valiente', 'Tenaz', 'Ágil', 'Feliz', 'Audaz', 'Genial', 'Fugaz', 'Estelar', 'Lunar', 'Solar', 'Imparable', 'Increíble', 'Alegre', 'Leal', 'Capaz', 'Gentil', 'Paciente', 'Constante'];
  const bad = [];
  for (const [animal] of identity.ANIMALS) for (const adj of adjs) for (let n = 10; n < 100; n++) {
    if (identity.isBlockedName(`${animal}${adj}${n}`)) bad.push(`${animal}${adj}${n}`);
  }
  assert.deepEqual(bad.slice(0, 5), [], `apodos bloqueados por error: ${bad.length}`);
});

test('nombres (v4.5.1): una cuenta vieja con un nombre que el filtro nuevo no permite NO se pierde', () => {
  const st = S.defaultState();
  st.account = { username: 'Jeffery_Epstein', hash: 'a'.repeat(64), salt: 'b'.repeat(32), iter: 210000 };
  st.profile.nick = 'Jeffery_Epstein'; st.profile.onboarded = true;
  const v = S.validateState(JSON.parse(JSON.stringify(st)));
  assert.ok(v.account, 'la cuenta sigue ahí');
  assert.equal(v.account.username, 'Jeffery_Epstein');
  assert.equal(identity.checkUsername(v.account.username).ok, false, 'pero hay que elegir otro nombre');
});

test('nombres (v4.5.1): las mascotas usan el mismo filtro (con letras de otros alfabetos)', async () => {
  const P = await import('../js/pet.js');
  assert.equal(P.checkPetName('Copito').ok, true);
  assert.equal(P.checkPetName('Pingüi de Nieve').ok, true);
  assert.equal(P.checkPetName('рuta').ok, false, 'p cirílica');
  assert.equal(P.checkPetName('B!tch').ok, false);
  assert.equal(P.checkPetName('Epstein').ok, false);
});

test('nombres de usuario: ya no se bloquean nombres inocentes (v3.9)', () => {
  for (const ok of ['kevin', 'nightowl', 'conocer', 'xavier', 'luna.k', 'Kaka', 'computadora', 'esperanza', 'operador', 'diputado']) {
    assert.equal(identity.checkUsername(ok).ok, true, ok);
  }
  for (const bad of ['puuuta', 'kkk_fan', 'xxx99', 'perrra', 'p_e_r_r_a', 'fuuuck', 'hdp_fan']) {
    assert.equal(identity.checkUsername(bad).ok, false, bad);
  }
});

test('ranking global: sin unirse, los pomodoros no se envían', async () => {
  const r = await BOARD.startSession(Date.now(), 1500);
  assert.equal(r.ok, false);
  assert.equal(r.kind, 'notjoined');
  assert.deepEqual(await BOARD.flush(), { ok: true, credited: 0 });
});

test('cuentas en línea: lo que se sube no lleva la cuenta local ni la foto', async () => {
  const SYNC = await import('../js/sync.js');
  const st = S.defaultState();
  st.profile.nick = 'Ana_23'; st.profile.onboarded = true;
  st.profile.photo = 'data:image/png;base64,AAAA';
  st.account = { username: 'Ana_23', hash: 'a'.repeat(64), salt: 'b'.repeat(32), iter: 210000, email: 'ana@example.com', online: true };
  st.progress.xp = 321; st.progress.totals.studySec = 7200;
  const snap = SYNC.snapshot(st);
  assert.equal(snap.account, undefined, 'la huella de la contraseña nunca se sube');
  assert.equal(snap.profile.photo, '', 'la foto nunca se sube');
  assert.equal(snap.progress.xp, 321);
  assert.equal(st.profile.photo.startsWith('data:'), true, 'el estado local no se toca');
  assert.equal(SYNC.studied(snap), 7200);
  // Traer: se conserva la cuenta y la foto de ESTE equipo
  const local = S.defaultState();
  local.account = { username: 'Ana_23', hash: 'c'.repeat(64), salt: 'd'.repeat(32), iter: 210000, email: 'ana@example.com', online: true };
  local.profile.photo = 'data:image/png;base64,BBBB';
  const back = SYNC.restore(snap, local);
  assert.equal(back.progress.xp, 321);
  assert.equal(back.account.hash, 'c'.repeat(64));
  assert.equal(back.account.online, true);
  assert.equal(back.profile.photo, 'data:image/png;base64,BBBB');
  assert.equal(back.profile.onboarded, true);
  // Si el nombre se cambió en otro equipo, también cambia aquí (y la cuenta de este equipo lo sigue)
  const renamed = SYNC.restore({ ...snap, profile: { ...snap.profile, nick: 'Ana_nueva' } }, local);
  assert.equal(renamed.profile.nick, 'Ana_nueva');
  assert.equal(renamed.account.username, 'Ana_nueva');
  assert.equal(renamed.account.hash, 'c'.repeat(64));
  // Algo raro en la nube se limpia (validateState)
  const weird = SYNC.restore({ ...snap, progress: { ...snap.progress, xp: 'muchísimo' }, profile: { ...snap.profile, photo: 'javascript:alert(1)' } }, null);
  assert.equal(weird.progress.xp, 0);
  assert.equal(weird.profile.photo, '');
  assert.equal(weird.account, null);
});

test('cuentas en línea: una cuenta en línea cuenta como 13+ en el ranking', () => {
  assert.equal(BOARD.eligible({ username: 'Ana_23', online: true }), true);
  assert.equal(BOARD.eligible({ username: 'Peque', birth: '2020-01' }), false);
  // El correo solo sale del dispositivo si se sabe que tiene 13 años o más
  const day = new Date(2027, 0, 1);
  assert.equal(BOARD.canLinkEmail({ birth: '2016-02' }, day), false, 'menor de 13');
  assert.equal(BOARD.canLinkEmail({ birth: '' }, day), false, 'edad desconocida');
  assert.equal(BOARD.canLinkEmail({ birth: '2010-05' }, day), true);
  assert.equal(BOARD.canLinkEmail({ online: true }, day), true, 'en línea: solo se crea desde los 13');
  assert.equal(BOARD.canRecoverByEmail({ birth: '2016-02', email: 'a@b.co', emailLinked: true }, day), false, 'menor de 13, aunque ya lo tuviera');
  assert.equal(BOARD.canRecoverByEmail({ email: 'a@b.co', emailLinked: true }, day), true, 'cuenta de antes, correo ya registrado');
  assert.equal(BOARD.canRecoverByEmail({ email: 'a@b.co' }, day), false);
  assert.equal(BOARD.eligible({ username: 'Sin_fecha' }), false);
});

test('cuenta: la fecha de nacimiento se guarda solo si es válida', () => {
  const base = { username: 'Ana_23', hash: 'a'.repeat(64), salt: 'b'.repeat(32), iter: 210000 };
  const ok = S.validateState({ ...S.defaultState(), account: { ...base, birth: '2010-04', email: 'ana@example.com', online: true } });
  assert.equal(ok.account.birth, '2010-04');
  assert.equal(ok.account.online, true);
  const noMail = S.validateState({ ...S.defaultState(), account: { ...base, online: true } });
  assert.equal(noMail.account.online, undefined, 'sin correo no puede ser cuenta en línea');
  const bad = S.validateState({ ...S.defaultState(), account: { ...base, birth: '2010-4' } });
  assert.equal(bad.account.birth, undefined);
});

test('cerrar sesión (v4.0.1): la foto se guarda aparte por cuenta, se conservan idioma y fotos, y ya no se guarda nada', () => {
  const b = S.memoryBackend();
  const store = S.createStore(b);
  const id = (n) => `00000000-0000-4000-8000-00000000000${n}`;
  const foto = 'data:image/webp;base64,AAAA';
  assert.equal(store.keepPhoto('no-es-un-id', foto), false, 'solo con el id de una cuenta');
  assert.equal(store.keepPhoto(id(1), 'javascript:alert(1)'), false, 'solo fotos de verdad');
  for (const n of [1, 2, 3, 4]) store.keepPhoto(id(n), foto);
  assert.equal(store.photoFor(id(1)), '', 'se guardan solo las 3 más recientes');
  assert.equal(store.photoFor(id(4)), foto);
  store.dropPhoto(id(3)); // al volver a entrar, la foto pasa a la cuenta y se quita de aquí
  assert.equal(store.photoFor(id(3)), '');
  b.setItem('st2_lang', 'en');
  b.setItem('st2_state', '{}');
  b.setItem('st2_board', '{}');
  store.wipe({ keep: ['lang', 'photos'], final: true });
  assert.equal(b.getItem('st2_lang'), 'en', 'el idioma es del equipo');
  assert.equal(store.photoFor(id(4)), foto, 'la foto espera a que la cuenta vuelva');
  assert.equal(b.getItem('st2_state'), null);
  assert.equal(b.getItem('st2_board'), null);
  // Lo que siga corriendo antes de recargar ya no puede volver a escribir la cuenta
  assert.equal(store.save({ account: { username: 'x' } }), false);
  store.pref.set('paywall_day', '2026-11-08');
  assert.equal(b.getItem('st2_state'), null);
  assert.equal(b.getItem('st2_paywall_day'), null);
});

test('sonidos grabados (v4.0.2): cada uno existe, está en el catálogo y el bucle tiene sentido', () => {
  const ids = catalog.AMBIENTS.map((a) => a.id);
  assert.ok(ids.includes('pajaros'), 'está "Lluvia y pájaros"');
  assert.equal(catalog.AMBIENT_BY_ID.pajaros.premium, true);
  assert.equal(catalog.AMBIENT_BY_ID.lluvia.premium, undefined, 'Lluvia sigue gratis');
  const sw = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
  for (const [id, rec] of Object.entries(RECORDED)) {
    assert.ok(ids.includes(id), `${id} está en el catálogo`);
    assert.ok(existsSync(new URL(`../assets/sounds/${rec.file}`, import.meta.url)), `existe assets/sounds/${rec.file}`);
    assert.ok(rec.loopStart >= 0.5 && rec.loopEnd - rec.loopStart >= 20, `${id}: el bucle deja margen y dura al menos 20 s`);
    if (!catalog.AMBIENT_BY_ID[id].premium) assert.ok(sw.includes(`./assets/sounds/${rec.file}`), `${id} (gratis) queda guardado para usarlo sin internet`);
  }
  assert.ok(catalog.AMBIENTS.find((a) => a.id === catalog.DEFAULT_AMBIENT), 'el sonido de siempre existe');
  // El sonido nuevo se valida como cualquier otro
  const st = S.validateState({ settings: { ambient: 'pajaros' } });
  assert.equal(st.settings.ambient, 'pajaros');
});

test('las reglas de seguridad de _headers son las mismas de index.html (más frame-ancestors)', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const meta = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const hdr = readFileSync(new URL('../_headers', import.meta.url), 'utf8').match(/Content-Security-Policy: (.+)/)[1];
  const parts = (csp) => csp.split(';').map((d) => d.trim()).filter(Boolean);
  const fromHeaders = parts(hdr).filter((d) => !d.startsWith('frame-ancestors'));
  assert.deepEqual(fromHeaders, parts(meta), 'si cambias la CSP de index.html, cámbiala también en _headers');
  assert.ok(parts(hdr).includes("frame-ancestors 'none'"), '_headers impide que otros sitios metan la app en un marco');
});

test('estilos (v4.4.0): cada CSS de index.html existe, va en orden y queda guardado para usar sin internet', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
  const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(links, ['tokens', 'base', 'layout', 'components', 'scenery', 'utilities', 'desktop', 'editorial'].map((n) => `css/${n}.css`),
    'el orden importa: si dos reglas pesan lo mismo, gana la del archivo que va después');
  for (const href of links) {
    assert.ok(existsSync(new URL(`../${href}`, import.meta.url)), `existe ${href}`);
    assert.ok(sw.includes(`'./${href}'`), `${href} está en el PRECACHE de service-worker.js`);
    // CSP: style-src 'self' no deja cargar @import de otro lado; los archivos no se importan entre sí
    assert.ok(!readFileSync(new URL(`../${href}`, import.meta.url), 'utf8').includes('@import'), `${href} no usa @import`);
  }
  assert.ok(!existsSync(new URL('../css/styles.css', import.meta.url)), 'css/styles.css ya no existe (se repartió en los archivos de arriba)');
  assert.ok(!html.includes('styles.css') && !sw.includes('styles.css'), 'nadie pide css/styles.css');
  // Las variables nuevas viven en tokens.css, el primero
  const tokens = readFileSync(new URL('../css/tokens.css', import.meta.url), 'utf8');
  for (const v of ['--r-pill', '--shadow-chip', '--sp-4', '--card']) assert.ok(tokens.includes(`${v}:`), `tokens.css define ${v}`);
});

// ---------------------------------------------------------------------
// v4.5 — Tu cuenta en todos tus aparatos: el reloj en vivo y la mezcla de tres copias
// ---------------------------------------------------------------------
import * as TS from '../js/timer-sync.js';
import { mergeStates } from '../js/merge.js';

const BLK = (n) => `blk-0000-${String(n).padStart(4, '0')}`;
function sess(id, endIso, { sec = 1500, xp = 30, completed = true } = {}) {
  const end = Date.parse(endIso);
  return { id, plannedMin: 25, actualSec: sec, creditedSec: sec, completed, pauses: 0, startedAt: new Date(end - sec * 1000).toISOString(), endedAt: endIso, xp };
}
/** Aplica un pomodoro como lo haría la app (engine.js), con su número de bloque. */
function study(st, block, endIso, sec = 1500) {
  const endMs = Date.parse(endIso);
  return E.applyRecord(st, { mode: 'study', completed: true, plannedSec: 1500, actualSec: sec, sessionStartMs: endMs - sec * 1000, startedAt: new Date(endMs - sec * 1000).toISOString(), endMs, endedAt: endIso, pauses: 0, block }, { todayKey: U.dateKey(new Date(endMs)) });
}
function baseState() {
  const st = S.defaultState();
  st.profile.nick = 'Ana_23'; st.profile.onboarded = true;
  st.progress.season = '2026-10';
  st.progress.gems = 100; st.progress.xp = 200;
  st.createdAt = '2026-10-01T10:00:00.000Z';
  st.pets.pinguino = { fullness: 50, at: '2026-11-10T10:00:00.000Z' };
  return S.validateState(st);
}
const copy = (v) => JSON.parse(JSON.stringify(v));

test('mezcla (v4.5): los dos aparatos estudian sin internet → se suman los minutos y la XP de los dos', () => {
  const base = baseState();
  const mine = copy(base); const theirs = copy(base);
  study(mine, BLK(1), '2026-11-11T15:00:00.000Z');
  study(theirs, BLK(2), '2026-11-11T17:00:00.000Z', 1200);
  const out = S.validateState(mergeStates(base, mine, theirs));
  const day = '2026-11-11';
  assert.equal(out.progress.totals.studySec, 1500 + 1200);
  assert.equal(out.daily[day].studySec, 1500 + 1200);
  assert.equal(out.daily[day].sessions, 2);
  assert.equal(out.progress.xp, mine.progress.xp + theirs.progress.xp - base.progress.xp, 'base + lo que sumó cada uno');
  assert.deepEqual(out.sessions.map((s) => s.id), [BLK(2), BLK(1)], 'el historial une las dos (la más reciente primero)');
  assert.equal(out.progress.totals.sessions, 2);
});

test('mezcla (v4.5): uno compra un tema y el otro estudia → no se pierde la compra (ni las gemas que gastó)', () => {
  const base = baseState();
  const mine = copy(base); const theirs = copy(base);
  const r = E.chooseSkin(mine, 'menta', '2026-11-11');
  assert.ok(r.ok, 'compró el tema');
  const spent = base.progress.gems - mine.progress.gems;
  assert.ok(spent > 0);
  study(theirs, BLK(3), '2026-11-11T18:00:00.000Z');
  const out = S.validateState(mergeStates(base, mine, theirs));
  assert.ok(out.progress.owned.includes('menta'), 'el tema comprado sigue siendo tuyo');
  assert.equal(out.settings.skin, 'menta', 'y sigue puesto (solo ese aparato cambió el tema)');
  assert.equal(out.progress.gems, theirs.progress.gems - spent, 'las gemas: lo que ganó uno menos lo que gastó el otro');
  assert.equal(out.progress.totals.studySec, theirs.progress.totals.studySec, 'los minutos del otro aparato también están');
  // Al revés da lo mismo
  const back = S.validateState(mergeStates(base, theirs, mine));
  assert.equal(back.progress.gems, out.progress.gems);
  assert.ok(back.progress.owned.includes('menta'));
});

test('mezcla (v4.5): el mismo pomodoro guardado en los dos aparatos se cuenta una sola vez', () => {
  const base = baseState();
  const mine = copy(base); const theirs = copy(base);
  study(mine, BLK(4), '2026-11-11T15:00:00.000Z');
  study(theirs, BLK(4), '2026-11-11T15:00:00.000Z');
  const out = S.validateState(mergeStates(base, mine, theirs));
  assert.equal(out.sessions.filter((s) => s.id === BLK(4)).length, 1);
  assert.equal(out.progress.totals.studySec, 1500);
  assert.equal(out.progress.totals.sessions, 1);
  assert.equal(out.daily['2026-11-11'].studySec, 1500);
  assert.equal(out.progress.xp, mine.progress.xp, 'la XP de ese pomodoro, una vez');
});

test('mezcla (v4.5): lo que un aparato quitó (otro ya lo había guardado) queda quitado', () => {
  const base = baseState();
  study(base, BLK(5), '2026-11-10T15:00:00.000Z');
  const mine = copy(base); const theirs = copy(base);
  E.removeSession(mine, BLK(5));
  study(theirs, BLK(6), '2026-11-11T15:00:00.000Z');
  const out = S.validateState(mergeStates(base, mine, theirs));
  assert.ok(!out.sessions.some((s) => s.id === BLK(5)), 'la sesión quitada no vuelve');
  assert.equal(out.progress.totals.studySec, 1500, 'solo queda la del otro aparato');
});

test('mezcla (v4.5): cambio de temporada → gana la más nueva y la XP vieja no se suma a la nueva', () => {
  const base = baseState();
  base.progress.season = '2026-07'; base.progress.xp = 500;
  const mine = copy(base); const theirs = copy(base);
  const r = E.rolloverSeason(mine, new Date(2026, 9, 2), 3); // octubre: temporada nueva
  assert.ok(r.ok);
  const reward = mine.seasons[0].gems;
  mine.progress.xp += 40;
  theirs.progress.xp += 60; // el otro siguió en la temporada vieja (sin abrir la app)
  const out = S.validateState(mergeStates(base, mine, theirs));
  assert.equal(out.progress.season, '2026-10');
  assert.equal(out.progress.xp, 40, 'en la temporada nueva solo cuenta lo nuevo');
  assert.equal(out.seasons[0].id, '2026-07');
  assert.equal(out.seasons[0].xp, 560, 'lo que el otro sumó en la vieja va a la temporada archivada');
  assert.equal(out.progress.gems, base.progress.gems + reward);
  // Si los dos cerraron la temporada, el premio en gemas cuenta una vez
  const both = copy(base);
  E.rolloverSeason(both, new Date(2026, 9, 3), 3);
  const twice = S.validateState(mergeStates(base, mine, both));
  assert.equal(twice.progress.gems, base.progress.gems + reward);
  assert.equal(twice.progress.xp, 40, 'los dos empezaron de 0: se suma lo de cada uno');
});

test('mezcla (v4.5): mascotas, ajustes, logros y Premium', () => {
  const base = baseState();
  const mine = copy(base); const theirs = copy(base);
  mine.pets.pinguino = { fullness: 80, at: '2026-11-11T12:00:00.000Z' }; // le dio de comer
  theirs.pets.pinguino = { fullness: 50, at: '2026-11-10T10:00:00.000Z', name: 'Copito' }; // le puso nombre
  mine.settings.theme = 'dark';
  theirs.settings.theme = 'light';
  theirs.settings.sound = false;
  mine.progress.achievements['madrugador'] = '2026-11-11T10:00:00.000Z';
  theirs.progress.achievements['madrugador'] = '2026-11-10T09:00:00.000Z';
  theirs.premium = { active: true, demo: true, since: '2026-11-10T00:00:00.000Z', bonusClaimed: false, giftPending: false };
  const out = S.validateState(mergeStates(base, mine, theirs, { mineAt: Date.parse('2026-11-11T12:00:00Z'), theirsAt: Date.parse('2026-11-10T12:00:00Z') }));
  assert.equal(out.pets.pinguino.fullness, 80, 'la comida no se pierde');
  assert.equal(out.pets.pinguino.name, 'Copito', 'el nombre tampoco');
  assert.equal(out.settings.theme, 'dark', 'si los dos cambiaron lo mismo, gana el más reciente');
  assert.equal(out.settings.sound, false, 'lo que cambió solo uno se queda');
  assert.equal(out.progress.achievements['madrugador'], '2026-11-10T09:00:00.000Z', 'un logro guarda su fecha más antigua');
  assert.equal(out.premium.active, true);
  assert.equal(out.profile.nick, 'Ana_23');
});

test('mezcla (v4.5): no cambia las copias que recibe y nunca deja números negativos', () => {
  const base = baseState();
  const mine = copy(base); const theirs = copy(base);
  mine.progress.gems = 10; theirs.progress.gems = 10; // los dos gastaron 90
  const before = JSON.stringify([base, mine, theirs]);
  const out = mergeStates(base, mine, theirs);
  assert.equal(JSON.stringify([base, mine, theirs]), before);
  assert.equal(out.progress.gems, 0);
  assert.equal(out.account, undefined, 'la cuenta local no viaja');
});

test('reloj en vivo (v4.5): el reloj de aquí ↔ el del servidor (con la diferencia de hora)', () => {
  const off = 5 * 60 * 1000; // este aparato va 5 min atrasado
  const local = { status: 'running', mode: 'study', durationSec: 1500, accumulatedMs: 2000, runStartMs: 1_000_000, sessionStartMs: 990_000, pauses: 1, block: BLK(7), rank: null };
  const sh = TS.toShared(local, off, 'resume');
  assert.equal(sh.runStartAt, 1_000_000 + off);
  assert.equal(sh.sessionStart, 990_000 + off);
  assert.equal(sh.act, 'resume');
  assert.equal(sh.block, BLK(7));
  // Otro aparato con otra diferencia lo ve igual (en sus horas)
  const there = TS.fromShared(sh, -60_000);
  assert.equal(there.runStartMs, 1_000_000 + off + 60_000);
  assert.ok(TS.same(TS.fromShared(sh, off), local), 'ida y vuelta: lo mismo');
  assert.equal(TS.fromShared({ ...sh, runStartAt: 'ayer' }, 0), null, 'lo que no sirve se ignora');
  assert.equal(TS.fromShared({ ...sh, mode: 'fiesta' }, 0), null);
  // En reposo, la duración es de cada aparato (sus ajustes)
  assert.ok(TS.same({ status: 'idle', mode: 'break', durationSec: 300 }, { status: 'idle', mode: 'break', durationSec: 600 }));
  assert.ok(!TS.same({ status: 'idle', mode: 'break', durationSec: 300 }, { status: 'idle', mode: 'study', durationSec: 300 }));
  // La medición del reloj no es exacta: hasta 1,5 s es "lo mismo"
  assert.ok(TS.same(local, { ...local, runStartMs: local.runStartMs + 1000 }));
  assert.ok(!TS.same(local, { ...local, runStartMs: local.runStartMs + 3000 }));
});

test('reloj en vivo (v4.5): qué hacer con lo que tiene el servidor', () => {
  const off = 0;
  const running = { status: 'running', mode: 'study', durationSec: 1500, accumulatedMs: 0, runStartMs: 1_000_000, sessionStartMs: 1_000_000, pauses: 0, block: BLK(8), rank: null };
  const row = (st, extra = {}) => ({ state: { ...TS.toShared(st, off, 'start'), ...extra }, version: 3 });
  const idle = { status: 'idle', mode: 'study', durationSec: 1500, accumulatedMs: 0, runStartMs: null, sessionStartMs: null, pauses: 0, block: null, rank: null };
  assert.equal(TS.decide(row(running), { local: idle, pending: { act: 'pause' } }).do, 'push', 'lo de aquí sin enviar va primero');
  assert.equal(TS.decide({ state: null, version: 0 }, { local: running }).do, 'sync', 'el servidor no tiene nada: se le envía lo de aquí');
  assert.equal(TS.decide({ state: null, version: 0 }, { local: idle }).do, 'none');
  const adopt = TS.decide(row(running), { local: idle, verdict: () => '' });
  assert.equal(adopt.do, 'adopt', 'otro aparato empezó: se pone igual');
  assert.equal(adopt.state.block, BLK(8));
  assert.equal(TS.decide(row(running), { local: running }).do, 'none', 'ya está igual');
  assert.deepEqual(TS.decide(row({ ...running, rank: BLK(9) }), { local: running }), { do: 'rank', rank: BLK(9) }, 'solo faltaba el número del ranking');
  assert.equal(TS.decide(row(running), { local: { ...running, rank: BLK(9) } }).do, 'sync', 'aquí está el número del ranking y allá no');
  // Un bloque que ya terminó aquí (noticia vieja): no se vuelve a poner a correr
  assert.equal(TS.decide(row(running), { local: idle, verdict: () => 'lost' }).do, 'none', 'lo guardó otro aparato: se espera lo suyo');
  assert.equal(TS.decide(row(running), { local: idle, verdict: () => 'won' }).do, 'sync', 'lo guardó este: se vuelve a enviar lo de aquí');
});

test('reloj en vivo (v4.5): acciones sin enviar, bloques terminados y la diferencia de hora', () => {
  const mem = S.memoryBackend();
  TS.useStorage(mem);
  try {
    const st = { status: 'running', mode: 'study', durationSec: 1500, accumulatedMs: 0, runStartMs: 5, sessionStartMs: 5, pauses: 0, block: BLK(10), rank: null };
    const s1 = TS.setPending({ at: 100, act: 'start', state: st });
    const tok1 = TS.pending().tok;
    const s2 = TS.setPending({ at: 200, act: 'pause', state: { ...st, status: 'paused' } });
    assert.equal(TS.pending().act, 'pause', 'cada acción reemplaza a la anterior (lleva el reloj completo)');
    assert.ok(TS.isTok(tok1) && TS.isTok(TS.pending().tok) && TS.pending().tok !== tok1, 'cada acción lleva un número al azar NUEVO (no identifica al aparato)');
    assert.equal(TS.pending().tok, TS.pending().tok, 'y no cambia mientras se reintenta');
    TS.sent({ seq: s1, at: 100, act: 'start' }, 'x', true);
    assert.ok(TS.pending(), 'si llegó una acción más nueva mientras se enviaba, esa sigue pendiente');
    const tok2 = TS.pending().tok;
    TS.sent(TS.pending(), '2026-11-11T21:00:00.000Z', true);
    assert.equal(TS.pending(), null);
    assert.equal(TS.lastSent().sat, '2026-11-11T21:00:00.000Z', 'se recuerda la hora enviada (para reenviar con el número del ranking)');
    assert.equal(TS.lastSent().tok, tok2, 'y su número al azar');
    // (v4.5.1) Se envía al instante: si el número del ranking llega MIENTRAS se envía la acción,
    // la misma acción (misma hora y mismo número al azar) se vuelve a enviar con él
    TS.setPending({ at: 300, act: 'start', state: st });
    const sending = TS.pending();
    TS.updatePending({ ...st, rank: 'abcd1234-rank' });
    TS.sent(sending, '2026-11-11T21:05:00.000Z', true);
    const again = TS.pending();
    assert.ok(again && again.state.rank === 'abcd1234-rank', 'el número del ranking que llegó mientras se enviaba no se pierde');
    assert.equal(again.sat, '2026-11-11T21:05:00.000Z', 'se reenvía con la misma hora del servidor');
    assert.equal(again.tok, sending.tok, 'y con el mismo número al azar (el servidor la acepta)');
    TS.sent(again, again.sat, true);
    assert.equal(TS.pending(), null, 'enviada otra vez, ya no queda nada pendiente');
    TS.markDone(BLK(10), 'won');
    TS.markDone(BLK(11), 'lost');
    assert.equal(TS.verdict(BLK(10)), 'won');
    assert.equal(TS.verdict(BLK(11)), 'lost');
    assert.equal(TS.verdict(BLK(12)), '');
    TS.addClaim({ block: BLK(12), mode: 'study' });
    assert.equal(TS.claims().length, 1);
    TS.removeClaim(BLK(12));
    assert.equal(TS.claims().length, 0);
    // La diferencia de hora: se queda con la medición más precisa…
    TS.sample('2026-11-11T21:00:10.000Z', Date.parse('2026-11-11T21:00:00.000Z'), Date.parse('2026-11-11T21:00:00.200Z'));
    const first = TS.offset();
    assert.equal(first, 10_000 - 100);
    TS.sample('2026-11-11T21:00:20.000Z', Date.parse('2026-11-11T21:00:09.000Z'), Date.parse('2026-11-11T21:00:11.000Z'));
    assert.equal(TS.offset(), first, 'una respuesta lenta (2 s) no reemplaza a una rápida');
    // …pero si el reloj de aquí saltó (alguien cambió la hora), se corrige enseguida
    TS.sample('2026-11-11T21:00:30.000Z', Date.parse('2026-11-11T20:00:20.000Z'), Date.parse('2026-11-11T20:00:20.100Z'));
    assert.ok(Math.abs(TS.offset() - 3_610_000 + 50) < 5, `el salto de 1 h se corrige (${TS.offset()})`);
    // Datos raros en el aparato se ignoran
    mem.setItem('st2_live', JSON.stringify({ pending: { act: 'hackear', at: 1, state: {} }, done: [{ b: 'x', v: 'won', t: 1 }], last: { sat: 'x', act: 'start', at: 1, tok: '<script>' } }));
    assert.equal(TS.pending(), null);
    assert.equal(TS.verdict('x'), '');
    assert.equal(TS.lastSent(), null);
  } finally {
    TS.useStorage(null);
  }
});

test('reloj en vivo (v4.5): el mismo bloque nunca se guarda dos veces en el mismo aparato', () => {
  const st = baseState();
  study(st, BLK(13), '2026-11-11T15:00:00.000Z');
  const xp = st.progress.xp;
  const again = study(st, BLK(13), '2026-11-11T15:00:00.000Z');
  assert.equal(again.reward.duplicate, true);
  assert.equal(st.progress.xp, xp);
  assert.equal(st.sessions.filter((s) => s.id === BLK(13)).length, 1);
  assert.equal(st.progress.totals.studySec, 1500);
});

test('reloj en vivo (v4.5): la sesión guarda el número del bloque y puede adoptar otro', () => {
  const mem = S.memoryBackend();
  const store = S.createStore(mem);
  let t = Date.parse('2026-11-11T21:00:00.000Z');
  const session = createSession({ store, durationFor: () => 1500, now: () => t });
  session.toggle();
  const block = session.state.block;
  assert.match(block, /^[A-Za-z0-9-]{8,64}$/, 'cada bloque nace con su número');
  assert.equal(store.loadTimer().block, block, 'y se guarda');
  assert.ok(session.setRank('5e550000-0000-4000-8000-000000000001'));
  // Pausa con la hora en que se tocó (la notificación de Android, fase 5): no regala tiempo
  t += 60_000;
  session.toggle({ at: t - 30_000 });
  assert.equal(session.state.accumulatedMs, 30_000);
  // Llega el bloque de otro aparato
  const other = { status: 'running', mode: 'study', durationSec: 1500, accumulatedMs: 0, runStartMs: t - 1000, sessionStartMs: t - 1000, pauses: 0, block: BLK(14), rank: null };
  assert.ok(session.adopt(other));
  assert.equal(session.state.block, BLK(14));
  assert.equal(store.loadTimer().block, BLK(14));
  assert.equal(session.adopt({ status: 'raro' }), false, 'lo que no sirve se ignora');
  assert.equal(session.state.block, BLK(14));
  t += 1500 * 1000;
  return session.completeDue().then((rec) => {
    assert.equal(rec.block, BLK(14), 'el registro lleva el número del bloque');
  });
});

test('sin conexión (v4.5): cada módulo de la app queda guardado en el service worker', () => {
  const sw = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
  const walk = (dir) => readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  // capacitor-core solo se usa dentro de la app de Android (ahí los archivos ya están en el teléfono)
  // (v5.2.0) Los diccionarios de idiomas (js/i18n/) no: cada uno pesa ~100 KB y cada persona usa uno.
  // Se guardan solos la primera vez que se usan (el service worker guarda todo lo que pasa por él).
  const mods = walk('js').filter((f) => f.endsWith('.js') && f !== 'js/vendor/capacitor-core.js' && !f.startsWith('js/i18n/'));
  for (const f of mods) assert.ok(sw.includes(`'./${f}'`), `${f} está en el PRECACHE de service-worker.js`);
});

// ---------------------------------------------------------------------------------------------
// (v4.5.2) La racha se ve: se enciende, crece y se revive
// ---------------------------------------------------------------------------------------------
test('racha (v4.5.2): un día congelado cuenta para la racha, pero no como día estudiado', () => {
  const day = (sec, frozen = 0) => ({ ...G.emptyDay(), studySec: sec, frozen });
  const daily = { '2026-11-01': day(900), '2026-11-02': day(0, 1), '2026-11-03': day(900) };
  assert.equal(G.isActiveDay(daily, '2026-11-02'), false);
  assert.equal(G.isStreakDay(daily, '2026-11-02'), true);
  assert.deepEqual(G.computeStreak(daily, '2026-11-03'), { current: 3, activeToday: true });
  assert.equal(G.streakBefore(daily, '2026-11-03'), 2);
  // Hoy no puede ser un día congelado que "ya cuenta": hay que estudiar
  assert.deepEqual(G.computeStreak({ ...daily, '2026-11-04': day(0, 1) }, '2026-11-04'), { current: 3, activeToday: false });
  assert.equal(G.emptyDay().frozen, 0);
});

test('racha (v4.5.2): el fuego crece en 5, 10, 20, 50, 100, 200 y 365 días', () => {
  assert.deepEqual([1, 4, 5, 9, 10, 20, 49, 50, 100, 200, 365, 900].map(G.streakTier), [0, 0, 1, 1, 2, 3, 3, 4, 5, 6, 7, 7]);
});

test('racha (v4.5.2): qué racha apagada se puede revivir y cuánto cuesta', () => {
  const on = { ...G.emptyDay(), studySec: 900 };
  const days = (...keys) => Object.fromEntries(keys.map((k) => [k, { ...on }]));
  // Estudió del 1 al 4, el 5 no: el 6 se puede revivir (1 día, 100 gemas)
  let lost = G.lostStreak(days('2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'), '2026-11-06');
  assert.deepEqual(lost, { length: 4, missed: ['2026-11-05'], gems: 100, restored: 5 });
  // Faltaron 2 días: 200 gemas
  lost = G.lostStreak(days('2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'), '2026-11-07');
  assert.deepEqual(lost, { length: 4, missed: ['2026-11-05', '2026-11-06'], gems: 200, restored: 6 });
  // Faltaron 3: ya no
  assert.equal(G.lostStreak(days('2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'), '2026-11-08'), null);
  // Sigue viva (falta estudiar hoy): nada que revivir
  assert.equal(G.lostStreak(days('2026-11-01', '2026-11-02'), '2026-11-03'), null);
  // De 1 día: no se ofrece
  assert.equal(G.lostStreak(days('2026-11-01'), '2026-11-03'), null);
  // Ya estudió hoy después del día que faltó: se puede unir (4 + 1 + hoy = 6)
  lost = G.lostStreak(days('2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-06'), '2026-11-06');
  assert.deepEqual(lost, { length: 4, missed: ['2026-11-05'], gems: 100, restored: 6 });
  // Pero si ya van 2 días de la racha nueva, no
  assert.equal(G.lostStreak(days('2026-11-01', '2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06'), '2026-11-06'), null);
});

test('racha (v4.5.2): revivir con gemas congela los días que faltaron', () => {
  const st = S.defaultState();
  for (const k of ['2026-11-01', '2026-11-02', '2026-11-03']) st.daily[k] = { ...G.emptyDay(), studySec: 1500, creditedSec: 1500 };
  st.progress.gems = 90;
  let r = E.reviveStreak(st, '2026-11-05');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'gems');
  assert.equal(r.need, 100);
  st.progress.gems = 130;
  r = E.reviveStreak(st, '2026-11-05');
  assert.equal(r.ok, true);
  assert.equal(st.progress.gems, 30);
  assert.equal(st.daily['2026-11-04'].frozen, 1);
  assert.deepEqual(r.events, [{ type: 'streakRevived', days: 4, gems: 100 }]);
  assert.deepEqual(G.computeStreak(st.daily, '2026-11-05'), { current: 4, activeToday: false });
  assert.equal(E.reviveStreak(st, '2026-11-05').reason, 'nolost'); // ya está viva
  // Con un anuncio (cuando existan): sin gemas
  const st2 = S.defaultState();
  for (const k of ['2026-11-01', '2026-11-02']) st2.daily[k] = { ...G.emptyDay(), studySec: 1500 };
  st2.progress.gems = 0;
  assert.equal(E.reviveStreak(st2, '2026-11-04', { via: 'ad' }).ok, true);
  // Un día congelado sobrevive a guardar y cargar (sanitizeDay)
  const back = S.validateState(JSON.parse(JSON.stringify(st)));
  assert.equal((back.state || back).daily['2026-11-04'].frozen, 1);
});

test('racha (v4.5.2): al encender la racha de hoy hay un evento (y el día 1, los hitos y los demás)', () => {
  const st = S.defaultState();
  const today = '2026-11-10';
  let r = E.applyStudy(st, studyRec(at(2026, 11, 10, 9)), { todayKey: today });
  assert.deepEqual(r.events.find((e) => e.type === 'streak'), { type: 'streak', days: 1, first: true, milestone: false });
  // Otro bloque el mismo día: ya estaba encendida, no se repite
  r = E.applyStudy(st, studyRec(at(2026, 11, 10, 11)), { todayKey: today });
  assert.equal(r.events.some((e) => e.type === 'streak'), false);
  // 4 días antes estudiados: hoy es el día 5 (un hito)
  const st5 = S.defaultState();
  for (const k of ['2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09']) st5.daily[k] = { ...G.emptyDay(), studySec: 1500, creditedSec: 1500 };
  r = E.applyStudy(st5, studyRec(at(2026, 11, 10, 9)), { todayKey: today });
  assert.deepEqual(r.events.find((e) => e.type === 'streak'), { type: 'streak', days: 5, first: false, milestone: true });
  // Un bloque de otro día (por ejemplo, terminó ayer a medianoche) no celebra hoy
  const sty = S.defaultState();
  r = E.applyStudy(sty, studyRec(at(2026, 11, 9, 23, 50)), { todayKey: today });
  assert.equal(r.events.some((e) => e.type === 'streak'), false);
});

// ---------------------------------------------------------------------------------------------
// (v4.5.3) Anuncios: quién los ve y cuándo (decisiones del autor, 16 nov 2026)
// ---------------------------------------------------------------------------------------------
import * as AR from '../js/ad-rules.js';

test('anuncios (v4.5.3): nunca a menores de 13 ni a edad desconocida', () => {
  const now = new Date(2026, 10, 16);
  assert.equal(AR.audience(null, now), null);
  assert.equal(AR.audience({ birth: '2015-03' }, now), null); // 11 años
  assert.equal(AR.audience({ birth: '2013-12' }, now), null); // 12 (cumple en diciembre)
  assert.equal(AR.audience({}, now), null); // cuenta del equipo sin fecha: edad desconocida
  assert.deepEqual(AR.audience({ birth: '2012-10' }, now), { age: 14, under16: true, under18: true });
  assert.deepEqual(AR.audience({ birth: '2009-01' }, now), { age: 17, under16: false, under18: true });
  assert.deepEqual(AR.audience({ birth: '2000-05' }, now), { age: 26, under16: false, under18: false });
  // En línea sin la fecha en este equipo: 13+ (solo se crea para ellos), tratada como menor de 16
  assert.deepEqual(AR.audience({ online: true }, now), { age: -1, under16: true, under18: true });
  // La fecha manda: en línea pero menor (no debería pasar) = nada
  assert.equal(AR.audience({ online: true, birth: '2016-01' }, now), null);
});

test('anuncios (v4.5.3): pantalla completa cada 4 pomodoros o 90 min de estudio, lo que llegue primero', () => {
  const day = '2026-11-16';
  let c = null;
  assert.equal(AR.interstitialDue(c, day), false); // sin pomodoros, nunca (ni al abrir la app)
  // Pomodoros de 25 min: el 4.º (100 min) llega a los dos límites a la vez
  for (let i = 1; i <= 3; i++) { c = AR.noteStudy(c, day, 1500); assert.equal(AR.interstitialDue(c, day), false, `pomodoro ${i}`); }
  c = AR.noteStudy(c, day, 1500);
  assert.equal(AR.interstitialDue(c, day), true);
  c = AR.interstitialShown(c, day);
  assert.equal(AR.interstitialDue(c, day), false);
  // Pomodoros de 50 min: a los 90 min de estudio (el 2.º)
  c = AR.noteStudy(c, day, 3000);
  assert.equal(AR.interstitialDue(c, day), false);
  c = AR.noteStudy(c, day, 3000);
  assert.equal(AR.interstitialDue(c, day), true);
  // Pomodoros de 15 min: a los 4 (60 min)
  c = AR.interstitialShown(c, day);
  for (let i = 0; i < 3; i++) c = AR.noteStudy(c, day, 900);
  assert.equal(AR.interstitialDue(c, day), false);
  c = AR.noteStudy(c, day, 900);
  assert.equal(AR.interstitialDue(c, day), true);
  // Un día nuevo empieza de cero
  assert.equal(AR.interstitialDue(c, '2026-11-17'), false);
  assert.equal(AR.noteStudy(c, '2026-11-17', 1500).pomos, 1);
});

test('anuncios (v4.5.3): gemas: +10 por anuncio, hasta 5 al día', () => {
  const day = '2026-11-16';
  let c = null;
  assert.equal(AR.rules().gemsPerAd, 10);
  assert.equal(AR.rules().petReviveAds, 3);
  for (let i = 5; i > 0; i--) { assert.equal(AR.gemAdsLeft(c, day), i); c = AR.gemAdSeen(c, day); }
  assert.equal(AR.gemAdsLeft(c, day), 0);
  assert.equal(AR.gemAdsLeft(c, '2026-11-17'), 5); // mañana, otra vez 5
  // Ver anuncios por gemas no cambia el contador del anuncio de pantalla completa
  assert.equal(AR.today(c, day).pomos, 0);
});

test('anuncios (v6.0.0): el corto al abrir la app es solo para 18+ y con calma', () => {
  const day = '2026-12-23';
  const H = 3_600_000;
  const t0 = Date.UTC(2026, 11, 23, 15);
  // Quién: 18 o más, con la fecha en el teléfono. Nadie de edad desconocida (política de Familias)
  const now = new Date(2026, 11, 23);
  assert.equal(AR.openAudience(AR.audience({ birth: '2000-05' }, now)), true);
  for (const a of [null, {}, { birth: '2015-03' }, { birth: '2012-10' }, { birth: '2009-01' }, { online: true }]) {
    assert.equal(AR.openAudience(AR.audience(a, now)), false, JSON.stringify(a));
  }
  // Las dos primeras aperturas, sin anuncio
  let o = AR.noteOpen(null, day); assert.equal(AR.openAdDue(o, day, t0), false);
  o = AR.noteOpen(o, day); assert.equal(AR.openAdDue(o, day, t0), false);
  o = AR.noteOpen(o, day); assert.equal(AR.openAdDue(o, day, t0), true);
  // Uno cada 4 horas y máximo 3 al día
  o = AR.openAdShown(o, day, t0);
  assert.equal(AR.openAdDue(o, day, t0 + 3.9 * H), false);
  assert.equal(AR.openAdDue(o, day, t0 + 4 * H), true);
  o = AR.openAdShown(AR.openAdShown(o, day, t0 + 4 * H), day, t0 + 8 * H);
  assert.equal(AR.openAdDue(o, day, t0 + 13 * H), false);
  assert.equal(AR.openAdDue(o, '2026-12-24', t0 + 13 * H), true);
  // Datos raros o el reloj del teléfono atrasado no rompen nada
  assert.deepEqual(AR.openLog('x', day), { opens: 0, at: 0, day, n: 0 });
  assert.equal(AR.openAdDue({ opens: 9, at: t0 + 999 * H, day, n: 0 }, day, t0), true);
  // Sin tu unidad en config.js no sale (y nunca el de prueba de Google en la app publicada)
  assert.match(readFileSync(new URL('../js/ads.js', import.meta.url), 'utf8'), /const openOn = \(\) => enabled\(\) && \(!!cfg\(\)\.testing \|\| !!cfg\(\)\.appOpenId\);/);
});

test('anuncios (v4.5.3): gemas por anuncio y revivir a la mascota viendo anuncios (sin gemas)', () => {
  const st = S.defaultState();
  st.progress.gems = 5;
  let r = E.adGems(st, 10);
  assert.equal(r.ok, true);
  assert.equal(st.progress.gems, 15);
  assert.deepEqual(r.events, [{ type: 'gems', amount: 10, reason: 'ad' }]);
  assert.equal(E.adGems(st, 0).ok, false);
  // La mascota se murió: con 0 gemas no se puede con gemas, pero sí con anuncios
  const petId = PET.currentPetId(st);
  st.pets[petId] = { fullness: 0, at: new Date(2026, 10, 1).toISOString(), dead: new Date(2026, 10, 4).toISOString() };
  st.progress.gems = 0;
  assert.equal(E.revivePet(st, new Date(2026, 10, 16)).reason, 'gems');
  r = E.revivePet(st, new Date(2026, 10, 16), { via: 'ad' });
  assert.equal(r.ok, true);
  assert.equal(st.progress.gems, 0);
  assert.deepEqual(r.events, [{ type: 'revived', petId, gems: 0 }]);
});

test('anuncios (v5.0.0): encendidos con la cuenta de AdMob del autor, REALES en producción', async () => {
  const { config } = await import('../js/config.js');
  assert.equal(config.ads.enabled, true, '(v4.8.1) encendidos con los ID de AdMob del autor');
  // (v5.0.0) El autor decidió lanzar con anuncios reales: testing = false, y entonces TODOS los ID
  // tienen que ser los suyos (nunca los de prueba de Google, que no pagan)
  assert.equal(config.ads.testing, false, '(v5.0.0) producción: anuncios reales');
  for (const k of ['appId', 'rewardedId', 'interstitialId']) {
    assert.ok(!config.ads[k].startsWith('ca-app-pub-3940256099942544'), `${k} es el tuyo, no el de prueba de Google`);
  }
  assert.match(config.ads.appId, /^ca-app-pub-\d{16}~\d{10}$/);
  assert.match(config.ads.rewardedId, /^ca-app-pub-\d{16}\/\d{10}$/);
  assert.match(config.ads.interstitialId, /^ca-app-pub-\d{16}\/\d{10}$/);
  const txt = readFileSync(new URL('../docs/app-ads/app-ads.txt', import.meta.url), 'utf8').trim();
  assert.equal(txt, `google.com, ${config.ads.appId.match(/ca-app-(pub-\d{16})~/)[1]}, DIRECT, f08c47fec0942fa0`, 'app-ads.txt con el mismo número de editor');
  const ADS = await import('../js/ads.js');
  assert.equal(ADS.enabled(), false); // en Node no hay app de Android
  assert.equal(ADS.TEST_IDS.app, 'ca-app-pub-3940256099942544~3347511713');
  assert.match(ADS.TEST_IDS.rewarded, /^ca-app-pub-3940256099942544\/\d+$/);
  // El complemento está en package.json (Android lo compila en tu PC)
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(pkg.dependencies['@capacitor-community/admob'], /^8\./);
});

test('(v4.9.1) frame-guard: la app no arranca dentro del <iframe> de otra página', async () => {
  const FG = await import('../js/frame-guard.js'); // en Node no hay window: importarlo no hace nada
  // Ventana normal (navegador, Android, PiP): no se toca nada
  const top = { location: { href: 'https://x/' } };
  top.self = top;
  top.top = top;
  assert.equal(FG.isFramed(top), false);
  assert.equal(FG.guardFrame(top), false);
  // Dentro de un marco de otro sitio: intenta salir y, si no puede, cambia la pantalla por un aviso
  const made = [];
  const el = () => { const e = { append: (c) => { e.child = c; } }; made.push(e); return e; };
  let shown = null;
  const doc = { createElement: el, body: { replaceChildren: (n) => { shown = n; } }, defaultView: { navigator: { language: 'es-CO' } } };
  const framed = { self: {}, document: doc, location: { href: 'https://app/#/' },
    get top() { return { location: { replace: () => { throw new Error('bloqueado'); } } }; } };
  assert.equal(FG.isFramed(framed), true);
  assert.equal(FG.guardFrame(framed), true);
  assert.match(shown.textContent, /propia ventana/);
  assert.equal(shown.child.href, 'https://app/#/');
  assert.equal(shown.child.rel, 'noopener noreferrer');
  // Si ni siquiera deja mirar la ventana de arriba (otro sitio), también cuenta como marco
  assert.equal(FG.isFramed({ get self() { return 1; }, get top() { throw new Error('otro sitio'); } }), true);
  // main.js lo importa PRIMERO y el modo sin internet lo tiene guardado
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.ok(main.indexOf("import './frame-guard.js'") < main.indexOf('import { KEY'), 'frame-guard va antes que todo');
  assert.ok(readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8').includes("'./js/frame-guard.js'"));
});

test('(v4.9.1) escribir en el celular: la pausa de animaciones no recalcula toda la página', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  // La marca va en el paisaje y en la entrada, nunca en <html> (eso causaba los microlags al escribir)
  const main = read('js/main.js');
  assert.ok(!/html\.classList\.(add|remove|toggle)\('is-typing'/.test(main), 'is-typing no va en <html>');
  assert.match(main, /querySelectorAll\('\.scenery, \.gate-scene'\)/);
  assert.match(main, /toggleAttribute\('data-typing'/);
  for (const css of ['css/utilities.css', 'css/scenery.css']) {
    assert.ok(!/\.is-typing\s+\.(scenery|gate-scene)/.test(read(css)), `${css}: la regla usa .scenery.is-typing, no .is-typing .scenery`);
  }
  assert.match(read('css/utilities.css'), /\.scenery\.is-typing \*, \.gate-scene\.is-typing \*/);
  // La nieve se entera por data-typing (que ninguna regla de CSS usa)
  assert.match(read('js/ui/snow.js'), /attributeFilter: \['class', 'data-typing'\]/);
  assert.match(read('js/ui/gate-snow.js'), /hasAttribute\('data-typing'\)/);
  assert.match(read('js/ui/scenery.js'), /hasAttribute\('data-typing'\)/);
  for (const css of ['css/base.css', 'css/components.css', 'css/layout.css', 'css/scenery.css', 'css/utilities.css']) {
    assert.ok(!read(css).includes('data-typing'), `${css}: ninguna regla usa data-typing (así cambiarlo no cuesta nada)`);
  }
});

test('avatares (v5.1.0): cada animal tiene su ícono y los que ya no están pasan al más parecido', () => {
  assert.equal(identity.AVATARS.length, 12);
  for (const [name, code, icon] of identity.ANIMALS) {
    assert.ok(existsSync(new URL(`../assets/icons/${icon}.webp`, import.meta.url)), `falta el ícono de ${name}`);
    assert.equal(identity.avatarIcon(code), icon);
    assert.equal(identity.currentAvatar(code), code);
  }
  assert.equal(identity.currentAvatar('🐋'), '🐳', 'el cachalote se ve como la ballena');
  assert.equal(identity.currentAvatar('🦑'), '🐙');
  assert.equal(identity.currentAvatar('🦊'), '🐧', 'sin parecido: el pingüino');
  assert.equal(identity.currentAvatar('<script>'), '🐧');
  assert.equal(identity.avatarIcon(undefined), 'pinguino');
  assert.equal(identity.animalName('🦞'), 'Cangrejo');
  for (let i = 0; i < 50; i++) assert.ok(identity.AVATARS.includes(identity.makeNickname().avatar));
  // Una cuenta guardada con un animal de antes no se pierde: queda con el más parecido
  const st = S.defaultState();
  st.profile.avatar = '🦐';
  assert.equal(S.validateState(JSON.parse(JSON.stringify(st))).profile.avatar, '🦀');
});


test('modo liviano (v5.1.0): celulares modestos y cuadros lentos', async () => {
  const P = await import('../js/ui/perf.js');
  const mm = (on) => () => ({ matches: on });
  assert.equal(P.modestDevice({ deviceMemory: 8, hardwareConcurrency: 8 }, mm(false)), false);
  assert.equal(P.modestDevice({ deviceMemory: 2, hardwareConcurrency: 8 }, mm(false)), true, '3 GB o menos (el navegador dice 2)');
  assert.equal(P.modestDevice({ deviceMemory: 4, hardwareConcurrency: 4 }, mm(false)), true, '4 núcleos o menos');
  assert.equal(P.modestDevice({ deviceMemory: 8, hardwareConcurrency: 8, connection: { saveData: true } }, mm(false)), true, 'ahorro de datos');
  assert.equal(P.modestDevice({ deviceMemory: 8, hardwareConcurrency: 8 }, mm(true)), true, 'prefers-reduced-data');
  assert.equal(P.modestDevice({}, null), false, 'sin datos del aparato: modo normal');
  const frames = (ms, n = 120) => Array.from({ length: n }, () => ms);
  assert.equal(P.slowFrames(frames(16.7)), false, '60 cuadros por segundo');
  assert.equal(P.slowFrames(frames(11)), false, '90 Hz');
  assert.equal(P.slowFrames(frames(33)), true, '30 cuadros por segundo: liviano');
  assert.equal(P.slowFrames([...frames(16.7, 90), ...frames(70, 30)]), true, 'muchos tirones');
  assert.equal(P.slowFrames([...frames(16.7, 110), ...frames(70, 10)]), false, 'un tirón de vez en cuando no cuenta');
  assert.equal(P.slowFrames(frames(40, 10)), false, 'con pocos cuadros no se decide');
  assert.equal(P.clearlySlow(frames(100, 20)), true, 'a 10 por segundo se decide a los 2 segundos');
  assert.equal(P.clearlySlow(frames(100, 19)), false, 'antes de los 2 segundos todavía no');
  assert.equal(P.clearlySlow([2500, ...frames(16.7, 20)]), false, 'volver de otra pestaña (un hueco largo) no cuenta');
  assert.equal(P.clearlySlow(frames(33, 90)), false, 'a 30 por segundo se mide completo');
  assert.equal(P.isLite(), false, 'en Node no hay modo liviano');
});

test('nieve (v5.1.0): 30 % menos copos y un máximo, igual en el worker y aquí', async () => {
  const SN = await import('../js/ui/snow.js');
  const phone = SN.plan('heavy', 412, 915); // un celular de pie con nevada fuerte
  assert.ok(phone.total > 80 && phone.total <= 120, `nevada fuerte en el celular: ${phone.total} copos`);
  assert.equal(phone.keep, 1);
  assert.equal(SN.plan('clear', 412, 915).total, 0, 'despejado: sin copos');
  const big = SN.plan('heavy', 2560, 1440); // pantalla enorme: se deja uno de cada `keep`
  assert.ok(big.keep > 1 && big.total <= 170, `pantalla grande: máximo 170 (salen ${big.total})`);
  const lite = SN.plan('heavy', 412, 915, { dens: 0.4, max: 70 });
  assert.ok(lite.total <= 45, `modo liviano: ${lite.total} copos`);
  assert.equal(SN.plan('light', 412, 915).n.length, 3, 'tres profundidades');
});

test('nieve (v5.3.0): en Android se dibuja aquí y el teclado no le cambia el tamaño al lienzo', async () => {
  const SN = await import('../js/ui/snow.js');
  // Samsung A33: el lienzo del worker se quedaba blanco al cerrar el teclado → en Android, sin worker
  const a33 = 'Mozilla/5.0 (Linux; Android 14; SM-A336M Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36';
  assert.equal(SN.preferWorker(a33, null), false, 'Android: la nieve en el hilo principal');
  assert.equal(SN.preferWorker('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0', null), true, 'computador: con worker, como antes');
  assert.equal(SN.preferWorker(a33, 'worker'), true, 'st2_snow = worker lo fuerza (pruebas)');
  assert.equal(SN.preferWorker('Windows', 'main'), false, 'st2_snow = main lo fuerza (pruebas)');
  // El teclado encoge la pantalla de alto: en el celular el lienzo se queda como estaba
  assert.deepEqual(SN.stableSize(384, 832, 384, 470, true), { W: 384, H: 832 }, 'teclado abierto: no se achica');
  assert.deepEqual(SN.stableSize(384, 832, 384, 832, true), { W: 384, H: 832 });
  assert.deepEqual(SN.stableSize(384, 832, 832, 384, true), { W: 832, H: 384 }, 'al girar el celular sí cambia');
  assert.deepEqual(SN.stableSize(384, 700, 384, 832, true), { W: 384, H: 832 }, 'si crece, sí cambia');
  assert.deepEqual(SN.stableSize(1280, 800, 1280, 600, false), { W: 1280, H: 600 }, 'en el computador, como antes');
  const src = readFileSync(new URL('../js/ui/snow.js', import.meta.url), 'utf8');
  assert.match(src, /contextlost/, 'si se pierde el dibujo, el lienzo se esconde (nunca blanco)');
  assert.match(readFileSync(new URL('../js/ui/snow-worker.js', import.meta.url), 'utf8'), /contextlost/);
});

// ---------------------------------------------------------------------------------------------
// (v5.2.0) 15 idiomas, banderas dibujadas, fábrica, iglú y basura dibujados
// ---------------------------------------------------------------------------------------------
test('idiomas (v5.2.0): cada diccionario traduce todas las frases y respeta los {datos}', async () => {
  const { LANGS, matchLang } = await import('../js/i18n.js');
  const { default: EN } = await import('../js/i18n-en.js');
  const ids = LANGS.map((l) => l.id);
  assert.deepEqual(ids, ['es', 'en', 'de', 'fr', 'ja', 'ko', 'pt-BR', 'ru', 'it', 'id', 'ar', 'tr', 'vi', 'zh-CN', 'zh-TW']);
  const keys = Object.keys(EN);
  const ph = (t) => (t.match(/\{\w+\}/g) || []).sort().join(',');
  const FORMS = /^(zero|one|two|few|many|other):/;
  for (const id of ids.slice(2)) {
    const file = new URL(`../js/i18n/${id}.js`, import.meta.url);
    assert.ok(existsSync(file), `existe js/i18n/${id}.js`);
    const { default: D } = await import(file);
    assert.deepEqual(Object.keys(D).sort(), [...keys].sort(), `${id}: las mismas frases que el inglés, ni una más ni una menos`);
    for (const k of keys) {
      const v = D[k];
      assert.equal(typeof v, 'string', `${id}: "${k}" es texto`);
      assert.ok(v.trim().length > 0, `${id}: "${k}" no está vacía`);
      if (FORMS.test(v)) {
        assert.ok(v.split('|').every((f) => FORMS.test(f)) && v.includes('other:'), `${id}: "${k}" trae sus formas de plural con "other"`);
      } else {
        assert.equal(ph(v), ph(k), `${id}: "${k}" conserva sus {datos}`);
      }
    }
  }
  // El idioma del sistema se reconoce
  assert.equal(matchLang('de-AT'), 'de');
  assert.equal(matchLang('pt-PT'), 'pt-BR');
  assert.equal(matchLang('zh-HK'), 'zh-TW');
  assert.equal(matchLang('zh-Hans-CN'), 'zh-CN');
  assert.equal(matchLang('in-ID'), 'id');
  assert.equal(matchLang('ar-EG'), 'ar');
  assert.equal(matchLang('sv-SE'), null, 'un idioma que FrostPom no habla → inglés (lo decide detect())');
  // El selector de Ajustes tiene los 15, en el mismo orden
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const sel = html.match(/<select id="setLang"[^>]*>([\s\S]*?)<\/select>/)[1];
  assert.deepEqual([...sel.matchAll(/value="([^"]+)"/g)].map((m) => m[1]), ids);
  assert.equal(LANGS.find((l) => l.id === 'ar').dir, 'rtl', 'el árabe se lee de derecha a izquierda');
});

test('plural (v5.2.0): ruso y árabe eligen la forma correcta; japonés no separa el número', () => {
  const ru = 'one:день|few:дня|many:дней|other:дня';
  const ruRules = new Intl.PluralRules('ru-RU');
  const pick = (n, forms, rules) => Object.fromEntries(forms.split('|').map((f) => f.split(':')))[rules.select(n)];
  assert.equal(pick(1, ru, ruRules), 'день');
  assert.equal(pick(3, ru, ruRules), 'дня');
  assert.equal(pick(5, ru, ruRules), 'дней');
  assert.equal(pick(21, ru, ruRules), 'день');
  assert.equal(U.pluralForm(5, 'one:a|other:b'), 'b', 'sin idioma raro, la forma general');
});

test('banderas (v5.2.0): cada archivo es de un país real (se guardan al verlas, no al instalar)', async () => {
  const { FLAGS, countryList } = await import('../js/identity.js');
  const sw = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
  const files = readdirSync(new URL('../assets/flags/', import.meta.url)).filter((f) => f.endsWith('.webp'));
  assert.ok(files.length >= 150, 'están las banderas del paquete de Icons8');
  const codes = new Set(countryList().map((c) => c.code));
  for (const f of files) {
    const code = f.replace('.webp', '');
    assert.ok(codes.has(code), `${f} es de un país de la lista`);
    assert.ok(FLAGS.has(code), `${code} está en FLAGS`);
    // 215 archivos: no van en el PRECACHE (la instalación sería más pesada en celulares sencillos);
    // el service worker guarda cada bandera la primera vez que se ve.
    assert.ok(!sw.includes(`'./assets/flags/${f}'`), `${f} no está en el PRECACHE`);
  }
  assert.equal(FLAGS.size, files.length, 'FLAGS no promete banderas que no existen');
});

test('banderas (v5.2.1): todos los países tienen bandera; los territorios franceses usan la de Francia', async () => {
  const { flagFile, countryList } = await import('../js/identity.js');
  const sin = countryList().filter((c) => !flagFile(c.code)).map((c) => c.code);
  assert.deepEqual(sin, [], 'ningún país se queda con la placa del código');
  for (const c of countryList()) {
    assert.ok(existsSync(new URL(`../assets/flags/${flagFile(c.code)}.webp`, import.meta.url)), `existe la bandera de ${c.code}`);
  }
  for (const code of ['GF', 'GP', 'MQ', 'RE']) assert.equal(flagFile(code), 'FR', `${code} usa la bandera de Francia`);
  assert.equal(flagFile('VA'), 'VA', 'el Vaticano ya tiene la suya');
  assert.equal(flagFile('ZZ'), null, 'un código inventado no tiene bandera');
  // widgets.js necesita el navegador: se revisa que pida el archivo con flagFile() y el nombre con el código real
  const w = readFileSync(new URL('../js/ui/widgets.js', import.meta.url), 'utf8');
  assert.ok(w.includes('const file = flagFile(code);') && w.includes('src: `assets/flags/${file}.webp`'), 'flagEl usa flagFile');
  assert.ok(w.includes('title: countryName(code)'), 'el nombre que se ve es el del territorio, no el de Francia');
  // mismo formato que las de Icons8: WebP con transparencia y pequeñas (se guardan al verlas)
  for (const f of ['AG', 'VA', 'TW', 'WS']) {
    const b = readFileSync(new URL(`../assets/flags/${f}.webp`, import.meta.url));
    assert.equal(b.toString('latin1', 0, 4), 'RIFF'); assert.equal(b.toString('latin1', 8, 12), 'WEBP');
    assert.ok(b.length < 3000, `${f}.webp pesa ${b.length} bytes`);
  }
});

test('paisaje (v5.2.0): la fábrica, el iglú y la basura son los dibujos del autor (WebP) y están guardados', () => {
  const sw = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
  const sc = readFileSync(new URL('../js/ui/scenery.js', import.meta.url), 'utf8');
  for (const f of ['fabrica', 'iglu']) {
    assert.ok(existsSync(new URL(`../assets/sprites/${f}.webp`, import.meta.url)), `existe ${f}.webp`);
    assert.ok(sw.includes(`'./assets/sprites/${f}.webp'`), `${f}.webp está en el PRECACHE`);
    assert.ok(sc.includes(`assets/sprites/${f}.webp`), `scenery.js usa ${f}.webp`);
  }
  const trash = [...sc.matchAll(/\['([a-z-]+)', \d+, \d+, \d+, -?\d+\]/g)].map((m) => m[1]);
  assert.ok(trash.length >= 10, 'hay varias basuras en el suelo');
  for (const n of trash) {
    assert.ok(existsSync(new URL(`../assets/sprites/basura-${n}.webp`, import.meta.url)), `existe basura-${n}.webp`);
    assert.ok(sw.includes(`'./assets/sprites/basura-${n}.webp'`), `basura-${n}.webp está en el PRECACHE`);
  }
  assert.ok(sc.includes("`sc-puff sc-puff--${i}`"), 'la fábrica sigue echando su humo');
});
