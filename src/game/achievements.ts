/**
 * Logros persistentes (meta/progreso): estadísticas acumuladas entre
 * partidas y logros derivados de ellas, guardados en localStorage. Las
 * skins del perro se desbloquean con logros (ver skins.ts).
 */

export type AchievementId =
  | 'primerave'
  | 'caceria10'
  | 'caceria50'
  | 'dorado'
  | 'perfecto'
  | 'racha5'
  | 'ronda5'
  | 'puntos3000'
  | 'diaria'
  | 'veterano'
  | 'amigo-perro';

export interface AchievementDef {
  id: AchievementId;
  name: string;
  description: string;
  icon: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'primerave', name: 'Primera caza', description: 'Abate tu primera ave.', icon: '🎯' },
  { id: 'caceria10', name: 'Cazador', description: 'Abate 10 aves en total.', icon: '🦆' },
  { id: 'caceria50', name: 'Francotirador', description: 'Abate 50 aves en total.', icon: '🔭' },
  { id: 'dorado', name: 'Ave dorada', description: 'Caza un ave dorada.', icon: '✨' },
  { id: 'perfecto', name: 'Ronda perfecta', description: 'Abate todas las aves abatibles de una ronda.', icon: '💯' },
  { id: 'racha5', name: 'En racha', description: 'Encadena 5 aciertos seguidos sin fallar.', icon: '🔥' },
  { id: 'ronda5', name: 'Veterano de rondas', description: 'Alcanza la ronda 5.', icon: '🏅' },
  { id: 'puntos3000', name: '3.000 puntos', description: 'Consigue 3.000 puntos en una partida.', icon: '⭐' },
  { id: 'diaria', name: 'Reto cumplido', description: 'Termina el reto diario.', icon: '📅' },
  { id: 'veterano', name: 'Diez partidas', description: 'Juega 10 partidas completas.', icon: '🎖️' },
  { id: 'amigo-perro', name: 'El perro se ríe', description: 'Alcanza al perro una vez (sí, fue sin querer).', icon: '🐕' },
];

/** Estadísticas acumuladas entre partidas (solo partidas normales, no práctica). */
export interface ProgressionStats {
  totalHunts: number;
  totalGames: number;
  goldenHunts: number;
  bestRound: number;
  bestScore: number;
  perfectRounds: number;
  dailyCompleted: number;
  dogHits: number;
  protectedHits: number;
  /** Mejor racha de aciertos seguidos (combo) en una partida. */
  bestStreak: number;
}

export const EMPTY_STATS: ProgressionStats = {
  totalHunts: 0,
  totalGames: 0,
  goldenHunts: 0,
  bestRound: 0,
  bestScore: 0,
  perfectRounds: 0,
  dailyCompleted: 0,
  dogHits: 0,
  protectedHits: 0,
  bestStreak: 0,
};

/** Estado persistido: estadísticas + fecha (ISO) de cada logro desbloqueado. */
export interface ProgressionState {
  stats: ProgressionStats;
  unlocked: Partial<Record<AchievementId, string>>;
}

export const EMPTY_PROGRESSION: ProgressionState = { stats: { ...EMPTY_STATS }, unlocked: {} };

export const PROGRESSION_STORAGE_KEY = 'mata-patos-ar.progression.v1';

/** Logros que cumplen unas estadísticas dadas. */
export function checkAchievements(stats: ProgressionStats): AchievementId[] {
  const logrados: AchievementId[] = [];
  if (stats.totalHunts >= 1) logrados.push('primerave');
  if (stats.totalHunts >= 10) logrados.push('caceria10');
  if (stats.totalHunts >= 50) logrados.push('caceria50');
  if (stats.goldenHunts >= 1) logrados.push('dorado');
  if (stats.perfectRounds >= 1) logrados.push('perfecto');
  if (stats.bestStreak >= 5) logrados.push('racha5');
  if (stats.bestRound >= 5) logrados.push('ronda5');
  if (stats.bestScore >= 3000) logrados.push('puntos3000');
  if (stats.dailyCompleted >= 1) logrados.push('diaria');
  if (stats.totalGames >= 10) logrados.push('veterano');
  if (stats.dogHits >= 1) logrados.push('amigo-perro');
  return logrados;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function numeroSano(valor: unknown): number {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0 ? Math.floor(valor) : 0;
}

const ACHIEVEMENT_IDS = new Set<string>(ACHIEVEMENTS.map((a) => a.id));

/** Sanea un estado parcial leído de disco (campos ausentes/inválidos a cero). */
export function sanitizeProgression(raw: Partial<ProgressionState> | null | undefined): ProgressionState {
  const statsRaw = (raw?.stats ?? {}) as Partial<ProgressionStats>;
  const stats: ProgressionStats = {
    totalHunts: numeroSano(statsRaw.totalHunts),
    totalGames: numeroSano(statsRaw.totalGames),
    goldenHunts: numeroSano(statsRaw.goldenHunts),
    bestRound: numeroSano(statsRaw.bestRound),
    bestScore: numeroSano(statsRaw.bestScore),
    perfectRounds: numeroSano(statsRaw.perfectRounds),
    dailyCompleted: numeroSano(statsRaw.dailyCompleted),
    dogHits: numeroSano(statsRaw.dogHits),
    protectedHits: numeroSano(statsRaw.protectedHits),
    bestStreak: numeroSano(statsRaw.bestStreak),
  };
  const unlocked: Partial<Record<AchievementId, string>> = {};
  const unlockedRaw = (raw?.unlocked ?? {}) as Partial<Record<string, unknown>>;
  for (const [id, fecha] of Object.entries(unlockedRaw)) {
    if (ACHIEVEMENT_IDS.has(id) && typeof fecha === 'string') {
      unlocked[id as AchievementId] = fecha;
    }
  }
  // Re-derivar por si los logros guardados no cuadran con las estadísticas.
  for (const id of checkAchievements(stats)) {
    unlocked[id] ??= '';
  }
  return { stats, unlocked };
}

/** Carga el progreso guardado (o el vacío si no hay nada válido). */
export function loadProgression(
  storage: StorageLike | null = defaultStorage(),
): ProgressionState {
  if (!storage) {
    return { stats: { ...EMPTY_STATS }, unlocked: {} };
  }
  try {
    const raw = storage.getItem(PROGRESSION_STORAGE_KEY);
    if (!raw) {
      return { stats: { ...EMPTY_STATS }, unlocked: {} };
    }
    return sanitizeProgression(JSON.parse(raw) as Partial<ProgressionState>);
  } catch {
    return { stats: { ...EMPTY_STATS }, unlocked: {} };
  }
}

/** Guarda el progreso ya saneado; sin almacenamiento disponible, no hace nada. */
export function saveProgression(
  state: ProgressionState,
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(sanitizeProgression(state)));
  } catch {
    // Sin persistencia disponible: el progreso solo vive en memoria.
  }
}

/** Contadores de una partida terminada, listos para acumular. */
export interface RunResult {
  hunts: number;
  goldenHunts: number;
  score: number;
  round: number;
  perfectRounds: number;
  dogHits: number;
  protectedHits: number;
  /** Mejor racha de la partida (aciertos seguidos). */
  bestStreak: number;
  /** true si era el reto diario (suma a dailyCompleted). */
  daily: boolean;
}

export interface RecordRunResult {
  state: ProgressionState;
  /** Logros desbloqueados por esta partida, en orden de definición. */
  newlyUnlocked: AchievementId[];
}

/** Acumula una partida terminada, guarda el progreso y devuelve los logros nuevos. */
export function recordRun(
  run: RunResult,
  storage: StorageLike | null = defaultStorage(),
  now: number = Date.now(),
): RecordRunResult {
  const actual = loadProgression(storage);
  const stats: ProgressionStats = {
    totalHunts: actual.stats.totalHunts + numeroSano(run.hunts),
    totalGames: actual.stats.totalGames + 1,
    goldenHunts: actual.stats.goldenHunts + numeroSano(run.goldenHunts),
    bestRound: Math.max(actual.stats.bestRound, numeroSano(run.round)),
    bestScore: Math.max(actual.stats.bestScore, numeroSano(run.score)),
    perfectRounds: actual.stats.perfectRounds + numeroSano(run.perfectRounds),
    dailyCompleted: actual.stats.dailyCompleted + (run.daily ? 1 : 0),
    dogHits: actual.stats.dogHits + numeroSano(run.dogHits),
    protectedHits: actual.stats.protectedHits + numeroSano(run.protectedHits),
    bestStreak: Math.max(actual.stats.bestStreak, numeroSano(run.bestStreak)),
  };
  const unlocked = { ...actual.unlocked };
  const newlyUnlocked: AchievementId[] = [];
  for (const id of checkAchievements(stats)) {
    if (!(id in unlocked)) {
      unlocked[id] = new Date(now).toISOString();
      newlyUnlocked.push(id);
    }
  }
  const state: ProgressionState = { stats, unlocked };
  saveProgression(state, storage);
  return { state, newlyUnlocked };
}
