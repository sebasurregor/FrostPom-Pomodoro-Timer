/*
 * FrostPom — reglas del progreso: rangos, XP, rachas, misiones, logros y salud del polo.
 * Todo aquí son funciones puras (no tocan el DOM ni el almacenamiento) para poder probarlas.
 * Lo que se puede elegir o poseer (temas, compañeros, sonidos, duraciones) vive en catalog.js.
 */
import * as U from './util.js';
import { t, tr } from './i18n.js';

// =========================================================
// Rangos: 6 rangos con 3 divisiones (III → II → I) + Leyenda con estrellas.
// XP ≈ minutos estudiados, así que los umbrales se leen como "minutos".
// =========================================================
export const TIERS = [
  { id: 'bronce',   name: tr('Bronce'),   thresholds: [0, 60, 150],        colors: { a: '#F6A971', b: '#9C4A1E', glow: '#FFB27A' } },
  { id: 'plata',    name: tr('Plata'),    thresholds: [300, 480, 720],     colors: { a: '#F4F8FF', b: '#8494B3', glow: '#DCE6FF' } },
  { id: 'oro',      name: tr('Oro'),      thresholds: [1000, 1400, 1900],  colors: { a: '#FFE680', b: '#CF8A06', glow: '#FFD54A' } },
  { id: 'platino',  name: tr('Platino'),  thresholds: [2500, 3200, 4000],  colors: { a: '#93F8E4', b: '#12968C', glow: '#5FF0D6' } },
  { id: 'diamante', name: tr('Diamante'), thresholds: [5000, 6200, 7600],  colors: { a: '#B3E8FF', b: '#4553F5', glow: '#86B6FF' } },
  { id: 'maestro',  name: tr('Maestro'),  thresholds: [9000, 11000, 13500], colors: { a: '#F5B1FF', b: '#7426E8', glow: '#D884FF' } },
  { id: 'leyenda',  name: tr('Leyenda'),  thresholds: [16000],             colors: { a: '#FFF1A6', b: '#F2522F', glow: '#FFB347' } },
];
const ROMAN = { 1: 'I', 2: 'II', 3: 'III' };
const LEGEND_STAR_XP = 4000;

export const STEPS = TIERS.flatMap((tier, tierIndex) => (tier.id === 'leyenda'
  ? [{ tierIndex, division: null, minXp: tier.thresholds[0] }]
  : tier.thresholds.map((minXp, i) => ({ tierIndex, division: 3 - i, minXp }))));

function stepName(i) {
  const st = STEPS[i];
  const tier = TIERS[st.tierIndex];
  return st.division ? `${tr(tier.name)} ${ROMAN[st.division]}` : tr(tier.name);
}

export function rankForXp(xpValue) {
  const xp = Math.max(0, Math.floor(U.toNum(xpValue)));
  let idx = 0;
  for (let i = 0; i < STEPS.length; i++) if (xp >= STEPS[i].minXp) idx = i;
  const st = STEPS[idx];
  const tier = TIERS[st.tierIndex];
  const isLegend = tier.id === 'leyenda';
  let nextMinXp, progress, nextName;
  let stars = 0;
  if (!isLegend) {
    nextMinXp = STEPS[idx + 1].minXp;
    progress = (xp - st.minXp) / (nextMinXp - st.minXp);
    nextName = stepName(idx + 1);
  } else {
    const over = xp - st.minXp;
    stars = Math.floor(over / LEGEND_STAR_XP);
    nextMinXp = st.minXp + (stars + 1) * LEGEND_STAR_XP;
    progress = (over % LEGEND_STAR_XP) / LEGEND_STAR_XP;
    nextName = t('{rank} con {stars}', { rank: tr(tier.name), stars: U.plural(stars + 1, 'estrella', 'estrellas') });
  }
  return {
    index: idx,
    level: idx * 1000 + stars, // número comparable para detectar subidas
    tierIndex: st.tierIndex,
    tierId: tier.id,
    tierName: tr(tier.name),
    division: st.division,
    name: stepName(idx) + (stars > 0 ? ` ★${stars}` : ''),
    colors: tier.colors,
    minXp: st.minXp,
    nextMinXp,
    nextName,
    xpToNext: nextMinXp - xp,
    progress: U.clamp(progress, 0, 1),
    stars,
    isLegend,
    xp,
  };
}

export function rankLadder() {
  return STEPS.map((st, i) => ({ index: i, name: stepName(i), minXp: st.minXp }));
}

// =========================================================
// XP
// =========================================================
export const RULES = Object.freeze({
  minCreditSec: 60,        // menos de 1 minuto no cuenta
  completionBonusRate: 0.1,
  completionBonusMin: 2,
  breakXp: 3,              // premiamos descansar (solo tras una sesión completa)
  firstOfDayXp: 5,
  streakXpPerDay: 1,
  streakXpMax: 10,
  activeDaySec: 600,       // 10 min estudiados = día activo para la racha
  rankUpGems: 15,
});

/**
 * Calcula la recompensa de un bloque de estudio.
 * capSec = límite saludable diario (en segundos) que cuenta para XP y ranking.
 */
export function studyReward({ actualSec, completed, dayCreditedSec = 0, capSec = 14400, isFirstToday = false, streak = 0 }) {
  const secs = Math.max(0, Math.floor(U.toNum(actualSec)));
  if (secs < RULES.minCreditSec) return { creditedSec: 0, xp: 0, items: [], capped: false, tooShort: true };
  const room = Math.max(0, Math.floor(capSec) - Math.floor(dayCreditedSec));
  const creditedSec = Math.min(secs, room);
  const capped = creditedSec < secs;
  const minutes = Math.floor(creditedSec / 60);
  const items = [];
  if (minutes > 0) {
    items.push({ label: t('{n} min de estudio', { n: minutes }), xp: minutes });
    if (completed) {
      items.push({ label: tr('Sesión completa'), xp: Math.max(RULES.completionBonusMin, Math.round(minutes * RULES.completionBonusRate)) });
    }
    if (isFirstToday) {
      const s = U.clamp(Math.floor(streak), 0, RULES.streakXpMax);
      items.push({
        label: s > 0 ? t('Primera sesión del día (racha de {n})', { n: s }) : tr('Primera sesión del día'),
        xp: RULES.firstOfDayXp + s * RULES.streakXpPerDay,
      });
    }
  }
  return { creditedSec, xp: items.reduce((a, b) => a + b.xp, 0), items, capped, tooShort: false };
}

/**
 * Lo que ganarías al completar un bloque de estudio de durationSec que empieza ahora.
 * La racha que da bono es la que venía hasta ayer (y solo en la primera sesión del día).
 */
export function previewStudyReward(state, durationSec, todayKey) {
  const day = state.daily[todayKey] || emptyDay();
  return studyReward({
    actualSec: durationSec,
    completed: true,
    dayCreditedSec: day.creditedSec,
    capSec: state.settings.dailyCapMin * 60,
    isFirstToday: day.creditedSec === 0,
    streak: streakBefore(state.daily, todayKey),
  });
}

// =========================================================
// Rachas
// =========================================================
/** ¿Ese día estudiaste lo suficiente (10 min)? */
export function isActiveDay(daily, key) {
  const d = daily && daily[key];
  return !!d && d.studySec >= RULES.activeDaySec;
}
/**
 * (v4.5.2) ¿Ese día cuenta para la racha? Si estudiaste, o si revivías la racha y ese día quedó
 * "congelado" (daily[día].frozen). Los logros de días estudiados siguen usando isActiveDay.
 */
export function isStreakDay(daily, key) {
  const d = daily && daily[key];
  return !!d && (d.studySec >= RULES.activeDaySec || d.frozen > 0);
}
/** Días seguidos que cuentan, hacia atrás desde `key` (incluido). */
function runBack(daily, key) {
  let n = 0;
  while (n < 4000 && isStreakDay(daily, key)) {
    n++;
    key = U.shiftKey(key, -1);
  }
  return n;
}
export function computeStreak(daily, todayKey) {
  const activeToday = isActiveDay(daily, todayKey);
  return { current: runBack(daily, activeToday ? todayKey : U.shiftKey(todayKey, -1)), activeToday };
}
/** Racha que venía hasta ayer (0 si ayer no estudiaste). */
export function streakBefore(daily, dayKey) {
  return runBack(daily, U.shiftKey(dayKey, -1));
}

/** (v4.5.2) Rachas que se celebran en grande: el fuego crece en cada una. */
export const STREAK_MILESTONES = Object.freeze([5, 10, 20, 50, 100, 200, 365]);
/** Qué tan grande es el fuego (0 = recién encendido … 7 = 365 días o más). */
export function streakTier(days) {
  let tier = 0;
  for (const m of STREAK_MILESTONES) if (days >= m) tier++;
  return tier;
}

/**
 * (v4.5.2) Revivir la racha: si se apagó AYER (faltaron 1 o 2 días) y era de 2 días o más, se puede
 * volver a encender pagando gemas (o, cuando haya anuncios, viendo uno: docs/ANUNCIOS.md). Los días
 * que faltaron quedan "congelados": cuentan para la racha, pero no como días estudiados.
 */
export const STREAK_REVIVE = Object.freeze({ maxMissed: 2, gemsPerDay: 100, minLength: 2 });
/**
 * La racha que se apagó y todavía se puede revivir, o null. Devuelve { length (los días que tenía),
 * missed (días que faltaron, del más viejo al más nuevo), gems (lo que cuesta), restored (la racha
 * que quedaría) }.
 */
export function lostStreak(daily, todayKey) {
  const now = computeStreak(daily, todayKey);
  // Sigue viva (aunque falte estudiar hoy), o ya volvió a empezar hace más de un día
  if (now.current > (now.activeToday ? 1 : 0)) return null;
  const missed = [];
  let k = U.shiftKey(todayKey, -1);
  while (missed.length <= STREAK_REVIVE.maxMissed && !isStreakDay(daily, k)) {
    missed.push(k);
    k = U.shiftKey(k, -1);
  }
  if (!missed.length || missed.length > STREAK_REVIVE.maxMissed) return null;
  const length = runBack(daily, k);
  if (length < STREAK_REVIVE.minLength) return null;
  return {
    length,
    missed: missed.reverse(),
    gems: missed.length * STREAK_REVIVE.gemsPerDay,
    restored: length + missed.length + (now.activeToday ? 1 : 0),
  };
}

// =========================================================
// Día vacío (estructura de estadísticas diarias)
// =========================================================
export function emptyDay() {
  // frozen (v4.5.2): 1 si ese día no estudiaste pero reviviste la racha (cuenta para la racha)
  return { studySec: 0, creditedSec: 0, sessions: 0, partials: 0, breaks: 0, xp: 0, noPauseSessions: 0, frozen: 0 };
}

// =========================================================
// Misiones diarias (3 por día, iguales para todos ese día)
// =========================================================
// (v5.1.0) icon = el archivo en assets/icons (<nombre>.webp): ya no son emojis
const MISSION_TYPES = {
  sessions: { core: true, icon: 'diana', pick: [1, 2], text: (n) => (n === 1 ? tr('Completa 1 sesión de estudio') : t('Completa {n} sesiones de estudio', { n })), progress: (d) => d.sessions, reward: (n) => ({ xp: 10 + 5 * n, gems: 5 + 2 * n }) },
  minutes:  { core: true, icon: 'cronometro', pick: [20, 30, 45], text: (n) => t('Estudia {n} minutos', { n }), progress: (d) => Math.floor(d.studySec / 60), reward: (n) => ({ xp: Math.round(n / 3) + 5, gems: n >= 45 ? 9 : 6 }) },
  breaks:   { icon: 'coco', pick: [1, 2], text: (n) => (n === 1 ? tr('Toma 1 descanso completo') : t('Toma {n} descansos completos', { n })), progress: (d) => d.breaks, reward: (n) => ({ xp: 6 * n, gems: 3 + 2 * n }) },
  nopause:  { icon: 'reloj-arena', pick: [1], text: () => tr('Completa una sesión sin pausar'), progress: (d) => d.noPauseSessions, reward: () => ({ xp: 12, gems: 6 }) },
};

export function dailyMissions(dayKey) {
  const rnd = U.mulberry32(U.hashString('missions:' + dayKey));
  const pickOne = (arr) => arr[Math.floor(rnd() * arr.length)];
  const core = pickOne(Object.keys(MISSION_TYPES).filter((k) => MISSION_TYPES[k].core));
  const others = Object.keys(MISSION_TYPES).filter((k) => !MISSION_TYPES[k].core);
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }
  return [core, others[0], others[1]].map((type) => {
    const def = MISSION_TYPES[type];
    const target = pickOne(def.pick);
    return { id: `${dayKey}:${type}:${target}`, day: dayKey, type, icon: def.icon, target, text: def.text(target), reward: def.reward(target) };
  });
}

export function missionProgress(mission, day) {
  const def = MISSION_TYPES[mission.type];
  const raw = def ? Math.floor(U.toNum(def.progress(day || emptyDay()))) : 0;
  const current = U.clamp(raw, 0, mission.target);
  return { current, target: mission.target, done: raw >= mission.target };
}

// =========================================================
// Logros
// =========================================================
export const RARITY = {
  comun:      { label: tr('Común'), gems: 10 },
  raro:       { label: tr('Raro'), gems: 20 },
  epico:      { label: tr('Épico'), gems: 40 },
  legendario: { label: tr('Legendario'), gems: 80 },
};

// (v5.1.0) icon = el archivo en assets/icons (<nombre>.webp)
export const ACHIEVEMENTS = [
  { id: 'primer-paso',     icon: 'planta', name: tr('Primer paso'),    desc: tr('Completa tu primera sesión de estudio.'), rarity: 'comun', test: (c) => c.sessions >= 1 },
  { id: 'a-tu-medida',     icon: 'llave-inglesa', name: tr('A tu medida'),    desc: tr('Ajusta la duración de tu temporizador.'), rarity: 'comun', test: (c) => c.customized },
  { id: 'madrugador',      icon: 'coco', name: tr('Pausa activa'),   desc: tr('Toma 5 descansos completos.'), rarity: 'comun', test: (c) => c.breaks >= 5 },
  { id: 'descanso-pro',    icon: 'tumbona', name: tr('Descanso pro'),   desc: tr('Completa 10 descansos.'), rarity: 'comun', test: (c) => c.breaks >= 10 },
  { id: 'chispa',          icon: 'destellos', name: tr('Chispa'),         desc: tr('Estudia 3 días seguidos.'), rarity: 'comun', test: (c) => c.bestStreak >= 3 },
  { id: 'en-marcha',       icon: 'bici', name: tr('En marcha'),      desc: tr('Completa 10 sesiones.'), rarity: 'comun', test: (c) => c.sessions >= 10 },
  { id: 'en-llamas',       icon: 'llama', name: tr('En llamas'),      desc: tr('Estudia 7 días seguidos.'), rarity: 'raro', test: (c) => c.bestStreak >= 7 },
  { id: 'combo',           icon: 'diana', name: tr('Combo x4'),       desc: tr('Completa 4 sesiones seguidas sin saltar ni terminar antes.'), rarity: 'raro', test: (c) => c.bestCombo >= 4 },
  { id: 'semana-constante', icon: 'calendario', name: tr('Semana constante'), desc: tr('Estudia al menos 10 minutos en 5 días de una misma semana.'), rarity: 'raro', test: (c) => c.maxActiveDaysInWeek >= 5 },
  { id: 'maraton',         icon: 'correr', name: tr('Maratón'),        desc: tr('Completa una sesión de 90 minutos o más.'), rarity: 'raro', test: (c) => c.longestSessionSec >= 5400 },
  { id: 'veinticinco',     icon: 'medalla', name: tr('Veinticinco'),    desc: tr('Completa 25 sesiones.'), rarity: 'raro', test: (c) => c.sessions >= 25 },
  { id: 'diez-horas',      icon: 'reloj-arena', name: tr('10 horas'),       desc: tr('Acumula 10 horas de estudio.'), rarity: 'raro', test: (c) => c.studySec >= 36000 },
  { id: 'imparable',       icon: 'cohete', name: tr('Imparable'),      desc: tr('Completa 50 sesiones.'), rarity: 'epico', test: (c) => c.sessions >= 50 },
  { id: 'cazamisiones',    icon: 'escarapela', name: tr('Cazamisiones'),   desc: tr('Reclama 15 misiones diarias.'), rarity: 'epico', test: (c) => c.missionsClaimed >= 15 },
  { id: 'toque-dorado',    icon: 'trofeo', name: tr('Toque dorado'),   desc: tr('Llega al rango Oro.'), rarity: 'epico', test: (c) => c.tierIndex >= 2 },
  { id: 'cincuenta-horas', icon: 'libros', name: tr('50 horas'),       desc: tr('Acumula 50 horas de estudio.'), rarity: 'epico', test: (c) => c.studySec >= 180000 },
  { id: 'inquebrantable',  icon: 'iceberg', name: tr('Inquebrantable'), desc: tr('Estudia 30 días seguidos.'), rarity: 'legendario', test: (c) => c.bestStreak >= 30 },
  { id: 'centenario',      icon: 'templo', name: tr('Centenario'),     desc: tr('Acumula 100 horas de estudio.'), rarity: 'legendario', test: (c) => c.studySec >= 360000 },
];
export const ACHIEVEMENT_BY_ID = U.byId(ACHIEVEMENTS);

/** Avance de un logro que se cuenta (null si es de una sola vez): { now, goal }. Lo muestra el detalle del logro en Perfil. */
const ACH_GOALS = {
  madrugador: ['breaks', 5], 'descanso-pro': ['breaks', 10], chispa: ['bestStreak', 3], 'en-marcha': ['sessions', 10], 'en-llamas': ['bestStreak', 7],
  imparable: ['sessions', 50], combo: ['bestCombo', 4], 'semana-constante': ['maxActiveDaysInWeek', 5], veinticinco: ['sessions', 25], 'diez-horas': ['studySec', 10, 3600],
  cazamisiones: ['missionsClaimed', 15], 'cincuenta-horas': ['studySec', 50, 3600], inquebrantable: ['bestStreak', 30], centenario: ['studySec', 100, 3600],
};
export function achievementProgress(id, ctx) {
  const g = ACH_GOALS[id];
  if (!g) return null;
  return { now: Math.min(g[1], Math.floor((ctx[g[0]] || 0) / (g[2] || 1))), goal: g[1] };
}

export function evaluateAchievements(ctx, unlocked) {
  return ACHIEVEMENTS.filter((a) => !(unlocked && unlocked[a.id]) && a.test(ctx)).map((a) => a.id);
}

// =========================================================
// Salud del polo: si estudias, el paisaje se mantiene limpio; si lo dejas, se contamina.
// Usa los últimos 3 días (los días antes de crear tu perfil cuentan como limpios) y hoy.
// =========================================================
export const POLE_GOAL_MIN = 45; // minutos al día que mantienen el polo limpio

export function poleHealth(daily, todayKey, createdKey, goalMin = POLE_GOAL_MIN) {
  const ratio = (key, max = 1) => {
    if (createdKey && key < createdKey) return 1;
    const d = daily && daily[key];
    return d ? U.clamp(d.studySec / 60 / goalMin, 0, max) : 0;
  };
  const day = (n) => U.shiftKey(todayKey, -n);
  const base = 0.5 * ratio(day(1)) + 0.3 * ratio(day(2)) + 0.2 * ratio(day(3));
  // (v6.0.2) Hoy cuenta hasta el doble de la meta: 45 min limpian la mitad y 90 min lo dejan al 100 %, aunque
  // los días anteriores estén vacíos. Antes se detenía en la meta y el polo se quedaba en 50 % por más que estudiaras.
  return U.clamp(base * 0.7 + ratio(todayKey, 2) * 0.5, 0, 1);
}

export function poleLevel(health) {
  if (health >= 0.8) return { id: 'limpio', label: tr('Limpio'), text: tr('Tu polo está limpio. ¡Los pingüinos están felices!') };
  if (health >= 0.55) return { id: 'neblina', label: tr('Algo de neblina'), text: tr('Empieza a aparecer neblina. Una sesión más y vuelve a brillar.') };
  if (health >= 0.3) return { id: 'contaminado', label: tr('Contaminándose'), text: tr('El esmog está llegando. Estudia hoy para limpiarlo.') };
  return { id: 'critico', label: tr('Muy contaminado'), text: tr('Tu polo necesita ayuda. Cada sesión que completes lo limpia.') };
}

// =========================================================
// Calendario: intensidad de cada día y resumen del mes
// =========================================================
/** 0 = no estudió, 1 = poquito, 2 = casi la meta, 3 = cumplió la meta del polo, 4 = el doble o más. */
export function studyLevel(min, goalMin = POLE_GOAL_MIN) {
  if (!(min > 0)) return 0;
  if (min < goalMin / 3) return 1;
  if (min < goalMin) return 2;
  if (min < goalMin * 2) return 3;
  return 4;
}

/** Minutos totales, días con estudio, días que cumplieron la meta y el mejor día de un mes (0–11). */
export function monthSummary(daily, year, month, goalMin = POLE_GOAL_MIN) {
  const out = { totalMin: 0, activeDays: 0, goalDays: 0, best: null };
  for (const key of U.monthCells(year, month)) {
    if (!key) continue;
    const min = Math.round(((daily && daily[key] && daily[key].studySec) || 0) / 60);
    if (!min) continue;
    out.totalMin += min;
    out.activeDays += 1;
    if (min >= goalMin) out.goalDays += 1;
    if (!out.best || min > out.best.min) out.best = { key, min };
  }
  return out;
}
