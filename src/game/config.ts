/**
 * Configuración central de dificultad y reglas (Fase 6B).
 * Todos los parámetros ajustables del juego viven aquí: rondas, munición,
 * velocidad, puntuación y probabilidad de patos dorados.
 */

export type Difficulty = 'normal' | 'hard';

export interface DifficultyParams {
  /** Patos de la ronda 1. */
  ducksBase: number;
  /** +1 pato cada cuántas rondas (2 = en las rondas 3, 5, 7…). */
  ducksStepEveryRounds: number;
  /** Tope de patos por ronda. */
  ducksCap: number;
  /** Balas por pato de la ronda (ajuste principal de la economía de juego). */
  ammoPerDuck: number;
  /** Fracción de patos a abatir para no perder una vida al cerrar la ronda. */
  requiredHitRatio: number;
  /** Velocidad base del pato en el mundo (unidades 3D/s, a Z de referencia). */
  speedBaseWorld: number;
  /** Multiplicador de velocidad por ronda. */
  speedPerRound: number;
  /** Tope de velocidad (unidades/s): las rondas altas no se vuelven imposibles. */
  speedCapWorld: number;
  /** Segundos por ronda. */
  roundTimeSeconds: number;
  /** Tiempo de vuelo base de un pato (ms) antes de escapar por sí mismo. */
  flightTimeBaseMs: number;
  /** Ms menos de vuelo por cada ronda extra. */
  flightTimeStepMs: number;
  /** Mínimo de tiempo de vuelo (ms). */
  flightTimeMinMs: number;
  /** Probabilidad de que un pato sea dorado (×5 puntos, más rápido). */
  goldenChance: number;
}

/** Reglas compartidas por ambas dificultades. */
export const GAME_CONFIG = {
  /** Vidas por partida. */
  lives: 3,
  /** Puntos por pato abatido. */
  pointsPerDuck: 100,
  /** Bonus si el primer disparo de la ronda abate un pato. */
  firstShotBonus: 50,
  /** Penalización por pato escapado: 0 (solo cuenta para el umbral del 60%). */
  escapedPenalty: 0,
  /** Puntos que resta disparar al perro risueño. */
  dogPenalty: 100,
  /** Multiplicador de puntos del pato dorado. */
  goldenScoreMultiplier: 5,
  /** Multiplicador de velocidad del pato dorado. */
  goldenSpeedMultiplier: 1.4,
} as const;

/**
 * Parámetros por dificultad. Normal está ajustado para ser fácil y
 * divertido (rondas 1–3 cómodas); difícil recorta munición y tiempo.
 */
export const DIFFICULTY_CONFIG: Record<Difficulty, DifficultyParams> = {
  normal: {
    ducksBase: 5,
    ducksStepEveryRounds: 2,
    ducksCap: 10,
    ammoPerDuck: 3,
    requiredHitRatio: 0.6,
    speedBaseWorld: 3,
    speedPerRound: 1.12,
    speedCapWorld: 8,
    roundTimeSeconds: 30,
    flightTimeBaseMs: 12000,
    flightTimeStepMs: 1000,
    flightTimeMinMs: 6000,
    goldenChance: 0.05,
  },
  hard: {
    ducksBase: 5,
    ducksStepEveryRounds: 2,
    ducksCap: 10,
    ammoPerDuck: 2,
    requiredHitRatio: 0.6,
    speedBaseWorld: 3.8,
    speedPerRound: 1.12,
    speedCapWorld: 8,
    roundTimeSeconds: 25,
    flightTimeBaseMs: 10000,
    flightTimeStepMs: 1000,
    flightTimeMinMs: 5000,
    goldenChance: 0.25,
  },
};
