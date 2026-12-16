/**
 * Cliente del ranking online del reto diario (Fase 2): habla con el Worker
 * de `server/` si `VITE_RANKING_API_URL` está definida; si no, no hace nada
 * (el juego sigue solo con el ranking local, sin red).
 *
 * Identidad: un `jugadorId` UUID guardado en localStorage (clave
 * `mata-patos-ar.jugador.v1`) y el nombre visible elegido
 * (`mata-patos-ar.nombre.v1`, máx. 12 caracteres). No hay cuentas ni claves.
 */
import {
  RANKING_NOMBRE_MAX,
  type DificultadReto,
  type EntradaRanking,
  type EnvioRanking,
} from '../game/ranking';

const BASE = (import.meta.env.VITE_RANKING_API_URL ?? '').replace(/\/+$/, '');

/** ¿Está configurado el servidor de ranking? Sin URL no hay red que tocar. */
export const rankingConfigurado = BASE.length > 0;

export const JUGADOR_ID_STORAGE_KEY = 'mata-patos-ar.jugador.v1';
export const NOMBRE_RANKING_STORAGE_KEY = 'mata-patos-ar.nombre.v1';

function leerClave(clave: string): string | null {
  try {
    return window.localStorage.getItem(clave);
  } catch {
    return null;
  }
}

function guardarClave(clave: string, valor: string): void {
  try {
    window.localStorage.setItem(clave, valor);
  } catch {
    // Sin persistencia disponible: la identidad solo vive en memoria.
  }
}

function generarId(): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
      return crypto.randomUUID();
    }
  } catch {
    // Sin crypto utilizable: vale un id derivado de fecha + azar.
  }
  return `jugador-${Date.now().toString(36)}-${Math.floor(Math.random() * 0xffffffff).toString(36)}`;
}

/** Id estable de este jugador (se crea la primera vez y queda guardado). */
export function obtenerJugadorId(): string {
  const guardado = leerClave(JUGADOR_ID_STORAGE_KEY);
  if (guardado && guardado.length > 0) {
    return guardado.slice(0, 64);
  }
  const nuevo = generarId();
  guardarClave(JUGADOR_ID_STORAGE_KEY, nuevo);
  return nuevo;
}

/** Nombre visible guardado para el ranking ('' si aún no eligió ninguno). */
export function obtenerNombreRanking(): string {
  return (leerClave(NOMBRE_RANKING_STORAGE_KEY) ?? '').trim().slice(0, RANKING_NOMBRE_MAX);
}

/** Guarda el nombre visible (recortado a 12) y lo devuelve ya limpio. */
export function guardarNombreRanking(nombre: string): string {
  const limpio = nombre.trim().slice(0, RANKING_NOMBRE_MAX);
  guardarClave(NOMBRE_RANKING_STORAGE_KEY, limpio);
  return limpio;
}

/** Envía un tiempo al servidor; false si no hay servidor o algo falla. */
export async function enviarRanking(envio: EnvioRanking): Promise<boolean> {
  if (!rankingConfigurado) {
    return false;
  }
  try {
    const respuesta = await fetch(`${BASE}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(envio),
    });
    return respuesta.ok;
  } catch {
    return false;
  }
}

export interface RespuestaRanking {
  dia: string;
  dificultad: DificultadReto;
  top: EntradaRanking[];
  posicionPropia: number | null;
  total: number;
}

function esEntradaRanking(valor: unknown): valor is EntradaRanking {
  if (typeof valor !== 'object' || valor === null) return false;
  const e = valor as Partial<EntradaRanking>;
  return (
    typeof e.jugadorId === 'string' &&
    typeof e.nombre === 'string' &&
    typeof e.dia === 'string' &&
    (e.dificultad === 'normal' || e.dificultad === 'hard') &&
    typeof e.tiempoMs === 'number' &&
    Number.isFinite(e.tiempoMs) &&
    typeof e.puntos === 'number' &&
    Number.isFinite(e.puntos)
  );
}

/** Trae el top 10 de un día/dificultad; null si no hay servidor o falla. */
export async function obtenerRanking(
  dia: string,
  dificultad: DificultadReto,
  jugadorId?: string,
): Promise<RespuestaRanking | null> {
  if (!rankingConfigurado) {
    return null;
  }
  try {
    const parametros = new URLSearchParams({ dia, dificultad });
    if (jugadorId) parametros.set('jugadorId', jugadorId);
    const respuesta = await fetch(`${BASE}/api/scores?${parametros.toString()}`);
    if (!respuesta.ok) {
      return null;
    }
    const datos = (await respuesta.json()) as Partial<RespuestaRanking>;
    if (!Array.isArray(datos.top)) {
      return null;
    }
    return {
      dia: typeof datos.dia === 'string' ? datos.dia : dia,
      dificultad: datos.dificultad === 'hard' || datos.dificultad === 'normal' ? datos.dificultad : dificultad,
      top: datos.top.filter(esEntradaRanking),
      posicionPropia:
        typeof datos.posicionPropia === 'number' && Number.isFinite(datos.posicionPropia)
          ? datos.posicionPropia
          : null,
      total: typeof datos.total === 'number' && Number.isFinite(datos.total) ? datos.total : 0,
    };
  } catch {
    return null;
  }
}
