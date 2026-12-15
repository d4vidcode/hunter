/** Récord persistido en localStorage (Fase 7). */
export interface Highscore {
  puntuacion: number;
  ronda: number;
}

const STORAGE_KEY = 'mata-patos-ar.highscore.v1';

const EMPTY: Highscore = { puntuacion: 0, ronda: 0 };

/** Lee el récord guardado; devuelve ceros si no hay nada válido. */
export function loadHighscore(): Highscore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...EMPTY };
    }
    const parsed = JSON.parse(raw) as Partial<Highscore>;
    return {
      puntuacion: Number.isFinite(parsed.puntuacion) ? Math.max(0, parsed.puntuacion!) : 0,
      ronda: Number.isFinite(parsed.ronda) ? Math.max(0, parsed.ronda!) : 0,
    };
  } catch {
    return { ...EMPTY };
  }
}

export interface SaveHighscoreResult {
  highscore: Highscore;
  /** true si esta partida ha superado el récord anterior. */
  isRecord: boolean;
}

/** Guarda la partida si supera el récord actual; informa de si es récord nuevo. */
export function saveHighscore(puntuacion: number, ronda: number): SaveHighscoreResult {
  const actual = loadHighscore();
  const isRecord = puntuacion > actual.puntuacion;
  const highscore: Highscore = isRecord
    ? { puntuacion, ronda }
    : { puntuacion: actual.puntuacion, ronda: Math.max(actual.ronda, ronda) };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(highscore));
  } catch {
    // Sin almacenamiento disponible: el récord solo vive en memoria.
  }
  return { highscore, isRecord };
}
