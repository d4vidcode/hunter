/** Leaderboard local con nombres (Fase 9): top 5 guardado en localStorage. */
export interface LeaderboardEntry {
  name: string;
  score: number;
  round: number;
  /** ISO date del guardado; sirve para resaltar la entrada recién creada. */
  date: string;
}

const STORAGE_KEY = 'mata-patos-ar.leaderboard.v1';
export const LEADERBOARD_MAX = 5;
const MAX_NAME_LENGTH = 12;

/** Lee el leaderboard guardado (ordenado por puntuación desc), o []. */
export function loadLeaderboard(): LeaderboardEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter(
        (e): e is LeaderboardEntry =>
          typeof e === 'object' &&
          e !== null &&
          typeof (e as LeaderboardEntry).name === 'string' &&
          Number.isFinite((e as LeaderboardEntry).score) &&
          Number.isFinite((e as LeaderboardEntry).round),
      )
      .map((e) => ({
        name: e.name.slice(0, MAX_NAME_LENGTH) || 'Jugador',
        score: Math.max(0, e.score),
        round: Math.max(1, e.round),
        date: typeof e.date === 'string' ? e.date : '',
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, LEADERBOARD_MAX);
  } catch {
    return [];
  }
}

/** ¿Merece esta puntuación entrar en el top 5? */
export function entraEnLeaderboard(score: number, entries: LeaderboardEntry[]): boolean {
  if (score <= 0) {
    return false;
  }
  if (entries.length < LEADERBOARD_MAX) {
    return true;
  }
  return score > entries[entries.length - 1].score;
}

export interface AddLeaderboardResult {
  entries: LeaderboardEntry[];
  entry: LeaderboardEntry;
}

/** Añade una entrada con el nombre dado (recortado) y persiste la nueva lista. */
export function addLeaderboardEntry(
  name: string,
  score: number,
  round: number,
): AddLeaderboardResult {
  const nombreLimpio = name.trim().slice(0, MAX_NAME_LENGTH) || 'Jugador';
  const entry: LeaderboardEntry = {
    name: nombreLimpio,
    score: Math.max(0, score),
    round: Math.max(1, round),
    date: new Date().toISOString(),
  };
  const entries = [...loadLeaderboard(), entry]
    .sort((a, b) => b.score - a.score)
    .slice(0, LEADERBOARD_MAX);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Sin almacenamiento disponible: la lista solo vive en memoria.
  }
  return { entries, entry };
}
