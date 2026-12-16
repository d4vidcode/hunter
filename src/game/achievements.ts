/**
 * Logros persistentes (meta/progreso): estadísticas acumuladas entre
 * partidas y logros derivados de ellas, guardados en localStorage. Las
 * skins del perro se desbloquean con logros (ver skins.ts).
 */
import { claveHoyLima, desplazarClave, semillaDeClave, varianteReto } from './seed.ts';
import { RETICLE_SKIN_IDS, type ReticleSkinId } from './skins.ts';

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
  { id: 'diaria', name: 'Reto cumplido', description: 'Completa las 3 metas del reto de hoy.', icon: '📅' },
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

/** Estado persistido: estadísticas + fecha (ISO) de cada logro desbloqueado
 *  + claves de fecha (`YYYY-MM-DD`) de los retos diarios completados. */
/** Progreso acumulado en el reto de un día concreto (mejores marcas de ese
 *  día): alimenta los logros a cumplir del día seteado. */
/** Fecha-hora (ISO) en que se cumplió cada meta del reto de un día, si aplica. */
export interface MetasDiaCumplidas {
  ronda?: string;
  cacerias?: string;
  puntos?: string;
}

export type MetaDiaId = keyof MetasDiaCumplidas;

/** Umbrales de las 3 metas diarias según dificultad. */
export function objetivosMetasDia(dificultad: 'normal' | 'hard'): {
  ronda: number;
  cacerias: number;
  puntos: number;
} {
  return dificultad === 'hard'
    ? { ronda: 4, cacerias: 8, puntos: 1000 }
    : { ronda: 3, cacerias: 5, puntos: 500 };
}

export interface RetoDiaProgreso {
  mejorPuntuacion: number;
  mejorRonda: number;
  cacerias: number;
  doradas: number;
  completado: boolean;
  /** Cuándo se cumplió cada meta de este día (no se sobrescribe ni re-premia). */
  metasCumplidas: MetasDiaCumplidas;
}

export interface ProgressionState {
  stats: ProgressionStats;
  unlocked: Partial<Record<AchievementId, string>>;
  retosCompletados: string[];
  /** Clave de fecha (`YYYY-MM-DD`) del día seteado como reto activo, si hay. */
  retoActivoClave: string | null;
  /** Marcas por día en su reto diario, indexadas por clave de fecha. */
  retosProgreso: Record<string, RetoDiaProgreso>;
  /** Monedas ganadas con las metas del reto de hoy (Fase 3), gastables en miras. */
  monedas: number;
  /** Miras compradas con monedas (la clásica es siempre propia). */
  mirasCompradas: ReticleSkinId[];
}

export const EMPTY_PROGRESSION: ProgressionState = {
  stats: { ...EMPTY_STATS },
  unlocked: {},
  retosCompletados: [],
  retoActivoClave: null,
  retosProgreso: {},
  monedas: 0,
  mirasCompradas: [],
};

/** Monedas por cada meta diaria cumplida por primera vez ese día (Fase 3). */
export const MONEDAS_POR_META = 10;
/** Extra al completar las 3 metas del día por primera vez (total diario: 50). */
export const MONEDAS_EXTRA_TODAS = 20;

/** Precio en monedas de cada skin de mira (la clásica va incluida). */
export const PRECIO_MIRAS: Record<ReticleSkinId, number> = {
  clasica: 0,
  neon: 30,
  hielo: 60,
  inferno: 100,
  dorada: 150,
};

/** ¿La mira ya es del jugador? La clásica siempre; las demás, si las compró. */
export function esMiraPropia(state: ProgressionState, id: ReticleSkinId): boolean {
  return id === 'clasica' || (state.mirasCompradas ?? []).includes(id);
}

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

/** Progreso (actual/objetivo) hacia un logro, para mostrar cuánto falta
 *  y poder intentar superarlo desde el modal de Logros. */
export function progresoLogro(
  id: AchievementId,
  stats: ProgressionStats,
): { actual: number; objetivo: number } {
  switch (id) {
    case 'primerave':
      return { actual: stats.totalHunts, objetivo: 1 };
    case 'caceria10':
      return { actual: stats.totalHunts, objetivo: 10 };
    case 'caceria50':
      return { actual: stats.totalHunts, objetivo: 50 };
    case 'dorado':
      return { actual: stats.goldenHunts, objetivo: 1 };
    case 'perfecto':
      return { actual: stats.perfectRounds, objetivo: 1 };
    case 'racha5':
      return { actual: stats.bestStreak, objetivo: 5 };
    case 'ronda5':
      return { actual: stats.bestRound, objetivo: 5 };
    case 'puntos3000':
      return { actual: stats.bestScore, objetivo: 3000 };
    case 'diaria':
      return { actual: stats.dailyCompleted, objetivo: 1 };
    case 'veterano':
      return { actual: stats.totalGames, objetivo: 10 };
    case 'amigo-perro':
      return { actual: stats.dogHits, objetivo: 1 };
  }
}

export interface LogroDiaObjetivo {
  id: MetaDiaId;
  label: string;
  actual: number;
  objetivo: number;
  cumplido: boolean;
  /** Fecha-hora ISO de cumplimiento, o null si aún no (o legado sin fecha). */
  cumplidaEn: string | null;
}

/** Logros a cumplir del reto de un día concreto (el día seteado o el de hoy):
 *  cambian al setear otra fecha, con sus objetivos según la dificultad de ese
 *  día y el progreso guardado en ese día (0 si nunca se jugó). Una meta se
 *  considera cumplida si tiene fecha registrada o si las mejores marcas del
 *  día (posiblemente legadas) ya alcanzan el umbral. */
export function logrosDelDia(
  dificultad: 'normal' | 'hard',
  progreso?: RetoDiaProgreso | null,
): LogroDiaObjetivo[] {
  const objetivos = objetivosMetasDia(dificultad);
  const metas = progreso?.metasCumplidas ?? {};
  const item = (
    id: MetaDiaId,
    label: string,
    actual: number,
    objetivo: number,
  ): LogroDiaObjetivo => ({
    id,
    label,
    actual,
    objetivo,
    cumplido: metas[id] != null || actual >= objetivo,
    cumplidaEn: metas[id] ?? null,
  });
  return [
    item('ronda', `Llegar a la ronda ${objetivos.ronda}`, progreso?.mejorRonda ?? 0, objetivos.ronda),
    item('cacerias', `Cazar ${objetivos.cacerias} aves en este reto`, progreso?.cacerias ?? 0, objetivos.cacerias),
    item('puntos', `Lograr ${objetivos.puntos} pts en este reto`, progreso?.mejorPuntuacion ?? 0, objetivos.puntos),
  ];
}

/** ¿Ese día tiene las 3 metas cumplidas? (para racha y marcas ✅). */
export function retoCompletoEn(
  clave: string,
  progreso?: RetoDiaProgreso | null,
): boolean {
  const dificultad = varianteReto(semillaDeClave(clave)).dificultad;
  return logrosDelDia(dificultad, progreso ?? null).every((o) => o.cumplido);
}

/** Racha de días seguidos (hacia atrás desde hoy en Lima; si hoy aún no está
 *  completo, la racha sigue viva contando desde ayer) con las 3 metas. */
export function rachaRetosHoy(
  claveHoy: string,
  retosProgreso: Record<string, RetoDiaProgreso>,
): number {
  let clave = retoCompletoEn(claveHoy, retosProgreso[claveHoy])
    ? claveHoy
    : desplazarClave(claveHoy, -1);
  let total = 0;
  while (total < 366 && retoCompletoEn(clave, retosProgreso[clave])) {
    total++;
    clave = desplazarClave(clave, -1);
  }
  return total;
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
  const retosRaw = Array.isArray(raw?.retosCompletados) ? raw.retosCompletados : [];
  const retosCompletados = [...new Set(retosRaw.filter(
    (c): c is string => typeof c === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c),
  ))].slice(-60);
  const retoActivoClave =
    typeof raw?.retoActivoClave === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.retoActivoClave)
      ? raw.retoActivoClave
      : null;
  const retosProgreso: Record<string, RetoDiaProgreso> = {};
  const retosProgresoRaw = (raw?.retosProgreso ?? {}) as Record<string, unknown>;
  for (const [clave, valor] of Object.entries(retosProgresoRaw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clave) || typeof valor !== 'object' || valor === null) {
      continue;
    }
    const v = valor as Partial<RetoDiaProgreso>;
    const metasRaw = (v.metasCumplidas ?? {}) as Partial<MetasDiaCumplidas>;
    const metasCumplidas: MetasDiaCumplidas = {};
    for (const id of ['ronda', 'cacerias', 'puntos'] as MetaDiaId[]) {
      const iso = metasRaw[id];
      if (typeof iso === 'string' && iso.length > 0) metasCumplidas[id] = iso;
    }
    retosProgreso[clave] = {
      mejorPuntuacion: numeroSano(v.mejorPuntuacion),
      mejorRonda: numeroSano(v.mejorRonda),
      cacerias: numeroSano(v.cacerias),
      doradas: numeroSano(v.doradas),
      completado: v.completado === true,
      metasCumplidas,
    };
  }
  const mirasValidas = new Set<string>(RETICLE_SKIN_IDS);
  const mirasRaw = Array.isArray(raw?.mirasCompradas) ? raw.mirasCompradas : [];
  const mirasCompradas = [
    ...new Set(
      mirasRaw.filter(
        (id): id is ReticleSkinId => typeof id === 'string' && mirasValidas.has(id) && id !== 'clasica',
      ),
    ),
  ];
  return {
    stats,
    unlocked,
    retosCompletados,
    retoActivoClave,
    retosProgreso,
    monedas: numeroSano(raw?.monedas),
    mirasCompradas,
  };
}

/** Carga el progreso guardado (o el vacío si no hay nada válido). */
export function loadProgression(
  storage: StorageLike | null = defaultStorage(),
): ProgressionState {
  if (!storage) {
    return {
      stats: { ...EMPTY_STATS },
      unlocked: {},
      retosCompletados: [],
      retoActivoClave: null,
      retosProgreso: {},
      monedas: 0,
      mirasCompradas: [],
    };
  }
  try {
    const raw = storage.getItem(PROGRESSION_STORAGE_KEY);
    if (!raw) {
      return {
        stats: { ...EMPTY_STATS },
        unlocked: {},
        retosCompletados: [],
        retoActivoClave: null,
        retosProgreso: {},
        monedas: 0,
        mirasCompradas: [],
      };
    }
    return sanitizeProgression(JSON.parse(raw) as Partial<ProgressionState>);
  } catch {
    return {
      stats: { ...EMPTY_STATS },
      unlocked: {},
      retosCompletados: [],
      retoActivoClave: null,
      retosProgreso: {},
      monedas: 0,
      mirasCompradas: [],
    };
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

/** Setea el día activo del reto diario (de hoy o de una fecha anterior) sin
 *  jugarlo: el logro del día y el progreso por días pasan a reflejar ese día.
 *  Persiste y devuelve el nuevo estado. `null` vuelve al reto de hoy. */
export function setRetoActivo(
  clave: string | null,
  storage: StorageLike | null = defaultStorage(),
): ProgressionState {
  const actual = loadProgression(storage);
  const retoActivoClave =
    clave !== null && /^\d{4}-\d{2}-\d{2}$/.test(clave) ? clave : null;
  const state: ProgressionState = { ...actual, retoActivoClave };
  saveProgression(state, storage);
  return state;
}

export interface MarcasDia {
  ronda: number;
  cacerias: number;
  puntuacion: number;
  doradas?: number;
}

export interface AvanceDiaResult {
  state: ProgressionState;
  /** Metas cumplidas por primera vez en esta llamada (para avisar en partida). */
  nuevasMetas: MetaDiaId[];
  /** Monedas ganadas con esas metas nuevas (+10 c/u, +20 extra por las 3). */
  monedasGanadas: number;
}

const RETO_VACIO: RetoDiaProgreso = {
  mejorPuntuacion: 0,
  mejorRonda: 0,
  cacerias: 0,
  doradas: 0,
  completado: false,
  metasCumplidas: {},
};

/** Fusiona marcas de un día con las guardadas (máximos) y fija la fecha-hora
 *  de las metas que se alcanzan por primera vez (idempotente: una meta ya
 *  cumplida nunca cambia de fecha ni se vuelve a contar). */
function fusionarDia(
  previo: RetoDiaProgreso | undefined,
  dificultad: 'normal' | 'hard',
  marcas: MarcasDia,
  now: number,
): { dia: RetoDiaProgreso; nuevasMetas: MetaDiaId[]; monedasGanadas: number } {
  const base = previo ?? RETO_VACIO;
  const objetivos = objetivosMetasDia(dificultad);
  const mejorRonda = Math.max(base.mejorRonda, numeroSano(marcas.ronda));
  const cacerias = Math.max(base.cacerias, numeroSano(marcas.cacerias));
  const mejorPuntuacion = Math.max(base.mejorPuntuacion, numeroSano(marcas.puntuacion));
  const doradas = Math.max(base.doradas, numeroSano(marcas.doradas ?? 0));
  const metasCumplidas: MetasDiaCumplidas = { ...base.metasCumplidas };
  const nuevasMetas: MetaDiaId[] = [];
  const iso = new Date(now).toISOString();
  const marcar = (id: MetaDiaId, cumple: boolean) => {
    if (cumple && metasCumplidas[id] == null) {
      metasCumplidas[id] = iso;
      nuevasMetas.push(id);
    }
  };
  marcar('ronda', mejorRonda >= objetivos.ronda);
  marcar('cacerias', cacerias >= objetivos.cacerias);
  marcar('puntos', mejorPuntuacion >= objetivos.puntos);
  const todas = metasCumplidas.ronda != null && metasCumplidas.cacerias != null && metasCumplidas.puntos != null;
  const antesTodas =
    base.metasCumplidas.ronda != null &&
    base.metasCumplidas.cacerias != null &&
    base.metasCumplidas.puntos != null;
  // Monedas (Fase 3): solo por metas nuevas de hoy; el extra sale una sola
  // vez, cuando se completa el trío por primera vez.
  const monedasGanadas =
    nuevasMetas.length * MONEDAS_POR_META + (todas && !antesTodas ? MONEDAS_EXTRA_TODAS : 0);
  return {
    dia: {
      mejorPuntuacion,
      mejorRonda,
      cacerias,
      doradas,
      completado: base.completado || todas,
      metasCumplidas,
    },
    nuevasMetas,
    monedasGanadas,
  };
}

/** Registra en vivo el avance del reto de hoy (solo la clave de hoy en Lima
 *  admite metas): actualiza mejores marcas del día, fija fecha-hora de las
 *  metas recién cumplidas y devuelve cuáles son nuevas para avisar en partida. */
export function registrarAvanceDia(
  clave: string,
  dificultad: 'normal' | 'hard',
  marcas: MarcasDia,
  storage: StorageLike | null = defaultStorage(),
  now: number = Date.now(),
): AvanceDiaResult {
  const actual = loadProgression(storage);
  if (clave !== claveHoyLima(new Date(now))) {
    return { state: actual, nuevasMetas: [], monedasGanadas: 0 };
  }
  const { dia, nuevasMetas, monedasGanadas } = fusionarDia(
    actual.retosProgreso[clave],
    dificultad,
    marcas,
    now,
  );
  const state: ProgressionState = {
    ...actual,
    retoActivoClave: clave,
    retosProgreso: { ...actual.retosProgreso, [clave]: dia },
    monedas: (actual.monedas ?? 0) + monedasGanadas,
  };
  saveProgression(state, storage);
  return { state, nuevasMetas, monedasGanadas };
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
  /** Clave de fecha del reto diario completado (`YYYY-MM-DD`), si aplica. */
  retoClave?: string | null;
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
  const retoClaveValida =
    typeof run.retoClave === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(run.retoClave)
      ? run.retoClave
      : null;
  // Solo el reto de hoy (clave de Lima) admite metas: los días pasados se
  // juegan como práctica y no mueven metas, monedas (Fase 3) ni ranking.
  const esRetoHoy = run.daily && retoClaveValida === claveHoyLima(new Date(now));
  let retosProgreso: Record<string, RetoDiaProgreso> = { ...(actual.retosProgreso ?? {}) };
  let todasMetasHoy = false;
  let monedasGanadas = 0;
  if (esRetoHoy && retoClaveValida) {
    const antesTodas = retoCompletoEn(retoClaveValida, retosProgreso[retoClaveValida]);
    const dificultad = varianteReto(semillaDeClave(retoClaveValida)).dificultad;
    const fusion = fusionarDia(
      retosProgreso[retoClaveValida],
      dificultad,
      {
        ronda: run.round,
        cacerias: run.hunts,
        puntuacion: run.score,
        doradas: run.goldenHunts,
      },
      now,
    );
    const dia = fusion.dia;
    // Si el registro en vivo ya pagó las metas, aquí no se paga de nuevo.
    monedasGanadas = fusion.monedasGanadas;
    retosProgreso = { ...retosProgreso, [retoClaveValida]: dia };
    // Solo cuenta el día en que las 3 metas se completan por primera vez.
    todasMetasHoy = !antesTodas && retoCompletoEn(retoClaveValida, dia);
  }
  const stats: ProgressionStats = {
    totalHunts: actual.stats.totalHunts + numeroSano(run.hunts),
    totalGames: actual.stats.totalGames + 1,
    goldenHunts: actual.stats.goldenHunts + numeroSano(run.goldenHunts),
    bestRound: Math.max(actual.stats.bestRound, numeroSano(run.round)),
    bestScore: Math.max(actual.stats.bestScore, numeroSano(run.score)),
    perfectRounds: actual.stats.perfectRounds + numeroSano(run.perfectRounds),
    // «Reto cumplido» (diaria) solo cuenta cuando se completan las 3 metas
    // del reto de hoy; terminar la partida ya no basta.
    dailyCompleted: actual.stats.dailyCompleted + (esRetoHoy && todasMetasHoy ? 1 : 0),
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
  const retosCompletados = [...(actual.retosCompletados ?? [])];
  if (esRetoHoy && todasMetasHoy && retoClaveValida && !retosCompletados.includes(retoClaveValida)) {
    retosCompletados.push(retoClaveValida);
  }
  const state: ProgressionState = {
    stats,
    unlocked,
    retosCompletados: retosCompletados.slice(-60),
    retosProgreso,
    monedas: (actual.monedas ?? 0) + monedasGanadas,
    mirasCompradas: actual.mirasCompradas ?? [],
    // Jugar un reto diario lo deja seteado como día activo (logro del día).
    retoActivoClave:
      run.daily &&
      typeof run.retoClave === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(run.retoClave)
        ? run.retoClave
        : (actual.retoActivoClave ?? null),
  };
  saveProgression(state, storage);
  return { state, newlyUnlocked };
}

export interface ComprarMiraResult {
  state: ProgressionState;
  /** true si la mira quedó comprada (o ya lo era); false si faltan monedas. */
  comprada: boolean;
}

/** Compra una skin de mira con monedas (Fase 3): descuenta el precio una
 *  sola vez y persiste la compra. Sin saldo suficiente no cobra ni compra. */
export function comprarMira(
  id: ReticleSkinId,
  storage: StorageLike | null = defaultStorage(),
): ComprarMiraResult {
  const actual = loadProgression(storage);
  if (esMiraPropia(actual, id)) {
    return { state: actual, comprada: true };
  }
  const precio = PRECIO_MIRAS[id];
  if ((actual.monedas ?? 0) < precio) {
    return { state: actual, comprada: false };
  }
  const state: ProgressionState = {
    ...actual,
    monedas: (actual.monedas ?? 0) - precio,
    mirasCompradas: [...(actual.mirasCompradas ?? []), id],
  };
  saveProgression(state, storage);
  return { state, comprada: true };
}
