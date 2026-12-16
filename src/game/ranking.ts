/**
 * Ranking online del reto diario (Fase 2): lógica pura compartida entre el
 * cliente y el servidor (Worker). Gana quien completa las 3 metas del reto
 * de hoy en menor tiempo activo; a igual tiempo, más puntos; a igual todo,
 * llegó antes. La validación es la misma en ambos lados: el servidor nunca
 * confía en el cliente.
 */
import { claveHoyLima, semillaDeClave, varianteReto } from './seed.ts';

export type DificultadReto = 'normal' | 'hard';

/** Envío del cliente al servidor para registrar un tiempo del reto de hoy. */
export interface EnvioRanking {
  jugadorId: string;
  nombre: string;
  dia: string;
  dificultad: DificultadReto;
  tiempoMs: number;
  puntos: number;
  seed: number;
}

/** Entrada ya registrada en el servidor (con llegada y posición si se ordena). */
export interface EntradaRanking extends EnvioRanking {
  llegada?: string;
  posicion?: number;
}

export type ResultadoValidacionRanking =
  | { ok: true; envio: EnvioRanking }
  | { ok: false; error: string };

export const RANKING_TIEMPO_MIN_MS = 5000;
export const RANKING_TIEMPO_MAX_MS = 30 * 60 * 1000;
export const RANKING_MAX_PUNTOS_POR_SEGUNDO = 300;
export const RANKING_NOMBRE_MAX = 12;
export const RANKING_JUGADOR_ID_MAX = 64;
export const RANKING_TOP = 10;

const CLAVE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Comparador del ranking: tiempo asc → puntos desc → llegada asc. */
export function compararRanking(a: EntradaRanking, b: EntradaRanking): number {
  if (a.tiempoMs !== b.tiempoMs) return a.tiempoMs - b.tiempoMs;
  if (a.puntos !== b.puntos) return b.puntos - a.puntos;
  const llegadaA = a.llegada ?? '';
  const llegadaB = b.llegada ?? '';
  if (llegadaA !== llegadaB) return llegadaA < llegadaB ? -1 : 1;
  return 0;
}

/** Ordena una copia de las entradas y les asigna posición (1, 2, 3…). */
export function ordenarRanking(entradas: readonly EntradaRanking[]): EntradaRanking[] {
  return [...entradas]
    .sort(compararRanking)
    .map((entrada, i) => ({ ...entrada, posicion: i + 1 }));
}

/** Conserva solo la mejor entrada por jugador, día y dificultad. */
export function mejorPorJugador(entradas: readonly EntradaRanking[]): EntradaRanking[] {
  const mejores = new Map<string, EntradaRanking>();
  for (const entrada of entradas) {
    const clave = `${entrada.dia}|${entrada.dificultad}|${entrada.jugadorId}`;
    const previa = mejores.get(clave);
    if (!previa || compararRanking(entrada, previa) < 0) {
      mejores.set(clave, entrada);
    }
  }
  return [...mejores.values()];
}

/**
 * Valida un envío contra el reto de hoy (según el reloj del servidor):
 * día y semilla deben coincidir con el reto actual de Lima, la dificultad
 * debe ser la derivada de esa semilla y tiempo/puntos deben ser plausibles.
 */
export function validarEnvioRanking(
  datos: unknown,
  ahoraServidor: Date = new Date(),
): ResultadoValidacionRanking {
  const rechazar = (error: string): ResultadoValidacionRanking => ({ ok: false, error });
  if (typeof datos !== 'object' || datos === null) {
    return rechazar('Datos no válidos.');
  }
  const d = datos as Partial<EnvioRanking>;

  if (typeof d.jugadorId !== 'string') return rechazar('Falta el identificador del jugador.');
  const jugadorId = d.jugadorId.trim();
  if (jugadorId.length === 0 || jugadorId.length > RANKING_JUGADOR_ID_MAX) {
    return rechazar('Identificador de jugador no válido.');
  }

  const nombre =
    typeof d.nombre === 'string' && d.nombre.trim().length > 0
      ? d.nombre.trim().slice(0, RANKING_NOMBRE_MAX)
      : 'Jugador';

  if (typeof d.dia !== 'string' || !CLAVE_RE.test(d.dia)) {
    return rechazar('Fecha del reto no válida.');
  }
  if (d.dia !== claveHoyLima(ahoraServidor)) {
    return rechazar('Solo se registra el reto de hoy.');
  }

  if (typeof d.seed !== 'number' || !Number.isInteger(d.seed) || d.seed < 0 || d.seed > 0xffffffff) {
    return rechazar('Semilla no válida.');
  }
  if (d.seed !== semillaDeClave(d.dia)) {
    return rechazar('La semilla no coincide con el reto de hoy.');
  }
  const dificultad = varianteReto(d.seed).dificultad;
  if (d.dificultad !== dificultad) {
    return rechazar('La dificultad no coincide con el reto de hoy.');
  }

  if (
    typeof d.tiempoMs !== 'number' ||
    !Number.isInteger(d.tiempoMs) ||
    d.tiempoMs < RANKING_TIEMPO_MIN_MS ||
    d.tiempoMs > RANKING_TIEMPO_MAX_MS
  ) {
    return rechazar('Tiempo no válido.');
  }
  const puntosMaximos = Math.floor(d.tiempoMs / 1000) * RANKING_MAX_PUNTOS_POR_SEGUNDO + 1000;
  if (typeof d.puntos !== 'number' || !Number.isInteger(d.puntos) || d.puntos < 0 || d.puntos > puntosMaximos) {
    return rechazar('Puntuación no válida para ese tiempo.');
  }

  return {
    ok: true,
    envio: {
      jugadorId,
      nombre,
      dia: d.dia,
      dificultad,
      tiempoMs: d.tiempoMs,
      puntos: d.puntos,
      seed: d.seed,
    },
  };
}

export interface DatosEnvioRanking {
  jugadorId: string;
  nombre: string;
  /** Clave de fecha del reto (`YYYY-MM-DD` de Lima). */
  dia: string;
  /** Tiempo activo al completar las 3 metas, o null si no se completaron. */
  tiempoMs: number | null;
  /** Puntos logrados al completar las 3 metas. */
  puntos: number;
  /** Cuántas metas distintas se cumplieron en esta partida. */
  metasCompletadas: number;
}

/**
 * Construye el envío para el servidor, o null si la partida no completó las
 * 3 metas (o los datos no superan la misma validación del servidor).
 */
export function construirEnvioRanking(datos: DatosEnvioRanking): EnvioRanking | null {
  if (datos.tiempoMs == null || datos.metasCompletadas < 3) {
    return null;
  }
  const seed = semillaDeClave(datos.dia);
  const resultado = validarEnvioRanking({
    jugadorId: datos.jugadorId,
    nombre: datos.nombre,
    dia: datos.dia,
    dificultad: varianteReto(seed).dificultad,
    tiempoMs: datos.tiempoMs,
    puntos: datos.puntos,
    seed,
  });
  return resultado.ok ? resultado.envio : null;
}

/** Formatea milisegundos como `m:ss.d` (p. ej. 83400 → `1:23.4`). */
export function formatearTiempo(ms: number): string {
  const total = Math.max(0, Math.floor(ms));
  const minutos = Math.floor(total / 60000);
  const segundos = Math.floor((total % 60000) / 1000);
  const decimas = Math.floor((total % 1000) / 100);
  return `${minutos}:${String(segundos).padStart(2, '0')}.${decimas}`;
}
