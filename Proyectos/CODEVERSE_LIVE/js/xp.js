// CODEVERSE — Sistema de experiencia y niveles por curso
// MultiSoftCreations
//
// Diseño: niveles iniciales rápidos (motivación); cada nivel pide más EXP.
// Listo para multiplicadores (evento, racha, tiempo) vía applyXp().

/** EXP base por tipo de paso (primera vez que se completa). */
export const XP_BY_TYPE = {
  lesson: 40,
  practice: 70,
  exam: 120
};

/**
 * Multiplicador según “bloque” del curso (nivel de contenido).
 * 1–20 N1, 21–40 N2, 41–60 N3, 61–80 N4
 */
export function contentTierMultiplier(lessonIndex0) {
  // N1 1-20, N2 21-40, N3 41-60, N4 61-80, N4+ 81-100
  if (lessonIndex0 < 20) return 1;
  if (lessonIndex0 < 40) return 1.15;
  if (lessonIndex0 < 60) return 1.3;
  if (lessonIndex0 < 80) return 1.5;
  return 1.65;
}

/**
 * EXP necesaria para pasar del nivel L al L+1.
 * L=1 → ~100, sube de forma suave al inicio y más fuerte después.
 */
export function xpToAdvanceFrom(level) {
  const L = Math.max(1, Math.floor(level) || 1);
  return Math.floor(55 * Math.pow(L, 1.42) + 45);
}

/** EXP acumulada mínima para estar en `level` (level 1 = 0). */
export function totalXpForLevel(level) {
  const L = Math.max(1, Math.floor(level) || 1);
  let sum = 0;
  for (let i = 1; i < L; i++) sum += xpToAdvanceFrom(i);
  return sum;
}

/** Nivel a partir de EXP total (mínimo 1). */
export function levelFromXp(xp) {
  let x = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  // Tope práctico para no colgarse
  while (level < 200) {
    const need = xpToAdvanceFrom(level);
    if (x < need) break;
    x -= need;
    level += 1;
  }
  return level;
}

/**
 * Progreso dentro del nivel actual.
 * @returns {{ level, xp, xpIntoLevel, xpForNext, percent, title }}
 */
export function levelProgress(xp) {
  const total = Math.max(0, Math.floor(Number(xp) || 0));
  const level = levelFromXp(total);
  const floor = totalXpForLevel(level);
  const xpIntoLevel = total - floor;
  const xpForNext = xpToAdvanceFrom(level);
  const percent = xpForNext > 0 ? Math.min(100, Math.round((xpIntoLevel / xpForNext) * 100)) : 100;
  return {
    level,
    xp: total,
    xpIntoLevel,
    xpForNext,
    percent,
    title: "Nivel " + level
  };
}

/**
 * Calcula EXP a otorgar por completar un paso.
 * @param {object} lesson  { type }
 * @param {number} lessonIndex0 índice 0-based en el curso
 * @param {object} [opts]  { multiplier = 1 }  // rachas / eventos futuros
 */
export function xpRewardForLesson(lesson, lessonIndex0, opts = {}) {
  const base = XP_BY_TYPE[(lesson && lesson.type) || "lesson"] || XP_BY_TYPE.lesson;
  const tier = contentTierMultiplier(lessonIndex0);
  const mult = Number(opts.multiplier) > 0 ? Number(opts.multiplier) : 1;
  return Math.max(1, Math.round(base * tier * mult));
}

/**
 * Aplica multiplicadores globales (futuro: tiempo, eventos).
 * Por ahora solo multiplica el factor recibido.
 */
export function applyXp(amount, multipliers = {}) {
  let m = 1;
  if (multipliers && typeof multipliers === "object") {
    Object.values(multipliers).forEach((v) => {
      const n = Number(v);
      if (n > 0) m *= n;
    });
  }
  return Math.max(0, Math.round((Number(amount) || 0) * m));
}
