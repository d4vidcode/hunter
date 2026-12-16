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

/** Zona horaria oficial del reto diario: el día cambia a medianoche aquí. */
export const ZONA_HORARIA_RETO = 'America/Lima';

/** Clave de fecha `YYYY-MM-DD` de un instante en America/Lima. */
export function claveFechaLima(fecha: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_HORARIA_RETO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(fecha);
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}

/** Clave del reto de hoy (día actual en America/Lima). */
export function claveHoyLima(ahora: Date = new Date()): string {
  return claveFechaLima(ahora);
}

/** Semilla de una clave de día concreta (`YYYY-MM-DD`). */
export function semillaDeClave(clave: string): number {
  return hashTexto(`hunter-diario-${clave}`);
}

/** Semilla del reto diario: la misma para todos los jugadores en el día
 *  actual de America/Lima (cambia a medianoche de Lima, no del dispositivo). */
export function semillaDelDia(fecha: Date = new Date()): number {
  return semillaDeClave(claveFechaLima(fecha));
}

/** Fecha local al mediodía para mostrar una clave (etiquetas de fecha). */
export function fechaDeClave(clave: string): Date {
  const [y, m, d] = clave.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0);
}

/** Desplaza una clave de día en N días (aritmética de calendario UTC). */
export function desplazarClave(clave: string, dias: number): string {
  const [y, m, d] = clave.split('-').map(Number);
  const f = new Date(Date.UTC(y, (m ?? 1) - 1, (d ?? 1) + dias));
  const mm = String(f.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(f.getUTCDate()).padStart(2, '0');
  return `${f.getUTCFullYear()}-${mm}-${dd}`;
}

/** Instante en que abre el día de una clave: 00:00 en America/Lima (UTC-5 fijo). */
export function medianocheLima(clave: string): Date {
  const [y, m, d] = clave.split('-').map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1, 5, 0, 0, 0));
}

/** Milisegundos hasta el próximo reto (la siguiente medianoche de Lima). */
export function msHastaProximoReto(ahora: Date = new Date()): number {
  const manana = desplazarClave(claveFechaLima(ahora), 1);
  return Math.max(0, medianocheLima(manana).getTime() - ahora.getTime());
}

/**
 * Variante de un reto con semilla: su dificultad sale del PRNG de la propia
 * semilla, así cada día (y cada código compartido) tiene su propio reto
 * —meta, balas, tiempo y doradas según la dificultad— y todos ven el mismo.
 */
export function varianteReto(seed: number): { dificultad: 'normal' | 'hard' } {
  const { value } = siguienteAleatorio(normalizeSeed(seed));
  return { dificultad: value < 0.5 ? 'normal' : 'hard' };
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
