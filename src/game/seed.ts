/**
 * Semillas deterministas para el reto diario y los códigos compartibles:
 * un PRNG mulberry32 cuyo estado viaja dentro de GameState, de modo que dos
 * partidas con la misma semilla generan la misma secuencia de apariciones
 * (especie, dorado, lado, posición, velocidad y profundidad).
 */
export type RandomFn = () => number;

/** Normaliza una semilla cualquiera a uint32 (0 si no es finita). */
export function normalizeSeed(seed: number): number {
  return Number.isFinite(seed) ? seed >>> 0 : 0;
}

/** Un paso mulberry32: devuelve el valor [0,1) y el nuevo estado del PRNG. */
export function siguienteAleatorio(state: number): { value: number; state: number } {
  const a = (state + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: a };
}

/** Clave de fecha local `YYYY-MM-DD` para un instante dado. */
export function claveFecha(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

/** Hash FNV-1a 32-bit de un texto (base del reto diario). */
export function hashTexto(texto: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    hash ^= texto.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Semilla del reto diario: la misma para todos los jugadores en esa fecha local. */
export function semillaDelDia(fecha: Date = new Date()): number {
  return hashTexto(`hunter-diario-${claveFecha(fecha)}`);
}

const PREFIJO_CODIGO = 'HUNT-';

/** Código compartible de una semilla, p. ej. `HUNT-1Z141Z3`. */
export function codigoSemilla(seed: number): string {
  return `${PREFIJO_CODIGO}${normalizeSeed(seed).toString(36).toUpperCase().padStart(7, '0')}`;
}

/** Decodifica un código `HUNT-…` (acepta minúsculas y espacios); null si no vale. */
export function decodificarSemilla(codigo: string): number | null {
  const limpio = codigo.trim().toUpperCase().replace(/\s+/g, '');
  const cuerpo = limpio.startsWith(PREFIJO_CODIGO) ? limpio.slice(PREFIJO_CODIGO.length) : limpio;
  if (!/^[0-9A-Z]{1,7}$/.test(cuerpo)) {
    return null;
  }
  const valor = parseInt(cuerpo, 36);
  return Number.isFinite(valor) && valor <= 0xffffffff ? valor : null;
}
