/**
 * Configuración central de dificultad y reglas (Fase 6B).
 * Todos los parámetros ajustables del juego viven aquí: rondas, munición,
 * velocidad, puntuación y probabilidad de patos dorados.
 */

export type Difficulty = 'normal' | 'hard';

/** Especies de aves del juego. Solo `pato` y `paloma` son abatibles. */
export type Species =
  | 'pato'
  | 'condor'
  | 'cuervo'
  | 'gallito'
  | 'aguila'
  | 'buho'
  | 'guacamayo'
  | 'pelicano'
  | 'ciguena'
  | 'paloma'
  | 'carpintero'
  | 'colibri';

/** Reglas realistas/ecológicas por especie (ajustables aquí). */
export const SPECIES_RULES: Record<Species, { protected: boolean; huntable: boolean }> = {
  pato: { protected: false, huntable: true }, // Doméstico o caza regulada
  paloma: { protected: false, huntable: true }, // Especie urbana/común
  cuervo: { protected: true, huntable: false },
  condor: { protected: true, huntable: false },
  gallito: { protected: true, huntable: false },
  aguila: { protected: true, huntable: false },
  buho: { protected: true, huntable: false },
  guacamayo: { protected: true, huntable: false },
  pelicano: { protected: true, huntable: false },
  ciguena: { protected: true, huntable: false },
  carpintero: { protected: true, huntable: false },
  colibri: { protected: true, huntable: false },
};

/**
 * Pesos de aparición por especie (relativos): las abatibles dominan (92 %:
 * pato 64 % + paloma 28 %) y las protegidas son apariciones raras (0,8 % c/u).
 */
export const SPECIES_SPAWN_WEIGHTS: Record<Species, number> = {
  pato: 640,
  condor: 8,
  cuervo: 8,
  gallito: 8,
  aguila: 8,
  buho: 8,
  guacamayo: 8,
  pelicano: 8,
  ciguena: 8,
  paloma: 280,
  carpintero: 8,
  colibri: 8,
};

/** Nombres legibles de cada especie (UI de ajustes). */
export const SPECIES_NAMES: Record<Species, string> = {
  pato: 'Pato',
  condor: 'Cóndor',
  cuervo: 'Cuervo',
  gallito: 'Gallito',
  aguila: 'Águila',
  buho: 'Búho',
  guacamayo: 'Guacamayo',
  pelicano: 'Pelícano',
  ciguena: 'Cigüeña',
  paloma: 'Paloma',
  carpintero: 'Carpintero',
  colibri: 'Colibrí',
};

/** Una especie es abatible solo si es cazable y no está protegida. */
export function isHuntableSpecies(species: Species): boolean {
  const reglas = SPECIES_RULES[species];
  return reglas.huntable && !reglas.protected;
}

/** Elige una especie según SPECIES_SPAWN_WEIGHTS × multiplicadores de ajustes. */
export function pickSpecies(random: () => number = Math.random): Species {
  const pesos = (Object.entries(SPECIES_SPAWN_WEIGHTS) as Array<[Species, number]>).map(
    ([species, peso]) => [species, peso * (speciesMultipliers[species] ?? 1)] as [Species, number],
  );
  const total = pesos.reduce((acc, [, w]) => acc + w, 0);
  if (total <= 0) {
    return 'pato';
  }
  let objetivo = Math.max(0, Math.min(0.999999, random())) * total;
  for (const [species, peso] of pesos) {
    objetivo -= peso;
    if (objetivo < 0) {
      return species;
    }
  }
  return 'pato';
}

// --- Ajustes en caliente (panel de configuración, src/settings.ts) ---
let speciesMultipliers: Partial<Record<Species, number>> = {};
let goldenChanceMultiplier = 1;
// = GAME_CONFIG.protectedPenalty (literal: GAME_CONFIG se declara más abajo).
let protectedPenaltyRuntime = 200;

/** Fija los multiplicadores de frecuencia por especie [0, 3] (100 % = base). */
export function setSpeciesMultipliers(multipliers: Partial<Record<Species, number>> | null): void {
  const saneados: Partial<Record<Species, number>> = {};
  for (const species of Object.keys(SPECIES_RULES) as Species[]) {
    const valor = multipliers?.[species];
    if (typeof valor === 'number' && Number.isFinite(valor)) {
      saneados[species] = Math.max(0, Math.min(3, valor));
    }
  }
  speciesMultipliers = saneados;
}

/** Multiplicador [0, 3] sobre la probabilidad base de ave dorada. */
export function setGoldenChanceMultiplier(value: number): void {
  goldenChanceMultiplier =
    typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(3, value)) : 1;
}

export function getGoldenChanceMultiplier(): number {
  return goldenChanceMultiplier;
}

/** Penalización por alcanzar una protegida, en puntos [0, 1000]. */
export function setProtectedPenalty(value: number): void {
  protectedPenaltyRuntime =
    typeof value === 'number' && Number.isFinite(value)
      ? Math.max(0, Math.min(1000, Math.round(value)))
      : GAME_CONFIG.protectedPenalty;
}

export function getProtectedPenalty(): number {
  return protectedPenaltyRuntime;
}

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
  /** Penalización por pato escapado: 0 (solo cuenta para el cupo de la ronda). */
  escapedPenalty: 0,
  /** Puntos que resta disparar al perro risueño. */
  dogPenalty: 100,
  /** Puntos que resta alcanzar a un ave protegida (huye, no muere). */
  protectedPenalty: 200,
  /** Multiplicador de puntos del pato dorado. */
  goldenScoreMultiplier: 5,
  /** Multiplicador de velocidad del pato dorado. */
  goldenSpeedMultiplier: 1.4,
  /** Recogida de aves abatidas por el perro: siempre (1). Ya no es aleatoria. */
  retrieveChance: 1,
  /** Combo por racha: bonus extra desde este acierto consecutivo… */
  comboStartStreak: 3,
  /** …sumando este bonus por cada acierto más de la racha… */
  comboPointsPerStreak: 25,
  /** …hasta este máximo (la racha se rompe al fallar, al perro o a una protegida). */
  comboMaxBonus: 100,
  /** Viento: deriva horizontal máxima de la ronda 1 (unidades de pantalla/s). */
  windBaseMax: 0.05,
  /** +deriva máxima por ronda hasta windMax. */
  windPerRound: 0.012,
  windMax: 0.18,
  /** Probabilidad de que una aparición sea una bandada en formación (3–4 aves). */
  flockChance: 0.16,
  /** Aves evasivas: probabilidad base (ronda 1), +por ronda, con tope. */
  evasiveBaseChance: 0.12,
  evasivePerRound: 0.04,
  evasiveMaxChance: 0.35,
} as const;

/**
 * Probabilidad de que un ave sea evasiva (zigzaguea y esquiva al disparar):
 * crece por ronda y según la especie (paloma/colibrí, muy escurridizas;
 * cóndor, muy poco).
 */
export function evasiveChanceFor(round: number, species: Species): number {
  const base = Math.min(
    GAME_CONFIG.evasiveMaxChance,
    GAME_CONFIG.evasiveBaseChance + Math.max(0, round - 1) * GAME_CONFIG.evasivePerRound,
  );
  const factor =
    species === 'paloma' ? 1.5 : species === 'colibri' ? 1.8 : species === 'condor' ? 0.5 : 1;
  return Math.min(0.6, base * factor);
}

/**
 * Parámetros por dificultad. Normal es suave (más tiempo y munición,
 * aves más lentas y cupo del 50 %); difícil recorta munición y tiempo.
 */
export const DIFFICULTY_CONFIG: Record<Difficulty, DifficultyParams> = {
  normal: {
    ducksBase: 5,
    ducksStepEveryRounds: 2,
    ducksCap: 10,
    ammoPerDuck: 4,
    requiredHitRatio: 0.5,
    speedBaseWorld: 2.4,
    speedPerRound: 1.08,
    speedCapWorld: 6.5,
    roundTimeSeconds: 35,
    flightTimeBaseMs: 14000,
    flightTimeStepMs: 800,
    flightTimeMinMs: 8000,
    goldenChance: 0.05,
  },
  hard: {
    ducksBase: 5,
    ducksStepEveryRounds: 2,
    ducksCap: 10,
    ammoPerDuck: 2,
    requiredHitRatio: 0.6,
    speedBaseWorld: 3.4,
    speedPerRound: 1.1,
    speedCapWorld: 7.2,
    roundTimeSeconds: 28,
    flightTimeBaseMs: 11000,
    flightTimeStepMs: 1000,
    flightTimeMinMs: 6000,
    goldenChance: 0.25,
  },
};
