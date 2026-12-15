/**
 * Modo 1 vs 1 a distancia: salas por código, mensajes WebRTC (PeerJS) y
 * comparación de resultados. Todo este módulo es puro (sin red ni DOM) para
 * poder testearlo; el transporte vive en `src/hooks/useVersus.ts`.
 *
 * Flujo: el anfitrión crea una sala con un código de 6 caracteres y lo pasa a
 * su rival. Al pulsar «Empezar» envía la semilla de la partida; ambos juegan
 * simultáneamente con la MISMA secuencia de aves (semilla determinista de
 * `seed.ts`) y se intercambian snapshots de puntuación (con número de
 * secuencia: solo vale el más reciente). Al terminar ambos, se compara el
 * resultado: gana quien tenga más puntos (desempate: ronda y aciertos).
 */
import { normalizeSeed, type RandomFn } from './seed.ts';

/** Longitud del código de sala que se enseña al jugador. */
export const ROOM_CODE_LENGTH = 6;

/** Prefijo del id de PeerJS de la sala (namespace para no colisionar). */
export const ROOM_ID_PREFIX = 'hunter-vs1-';

/**
 * Alfabeto del código de sala: sin caracteres ambiguos (I, O, 0, 1 fuera)
 * para dictarlo/leerlo sin errores. 32 símbolos → 32^6 ≈ 10^9 salas.
 */
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Genera un código de sala de 6 caracteres (p. ej. `K7QX2M`). */
export function generarCodigoSala(random: RandomFn = Math.random): string {
  let codigo = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const indice = Math.floor(random() * ROOM_ALPHABET.length) % ROOM_ALPHABET.length;
    codigo += ROOM_ALPHABET[indice];
  }
  return codigo;
}

/** Normaliza lo tecleado por el jugador: mayúsculas y solo símbolos válidos. */
export function normalizarCodigoSala(entrada: string): string {
  return entrada
    .toUpperCase()
    .split('')
    .filter((c) => ROOM_ALPHABET.includes(c))
    .join('')
    .slice(0, ROOM_CODE_LENGTH);
}

/** true si el texto (ya normalizado o no) forma un código de sala completo. */
export function esCodigoSalaValido(entrada: string): boolean {
  return normalizarCodigoSala(entrada).length === ROOM_CODE_LENGTH;
}

/** Id de PeerJS (broker en la nube) de la sala con ese código. */
export function idPeerDeSala(codigo: string): string {
  return `${ROOM_ID_PREFIX}${normalizarCodigoSala(codigo)}`;
}

/** Semilla uint32 al azar para la partida versus (la elige el anfitrión). */
export function semillaVersus(random: RandomFn = Math.random): number {
  return normalizeSeed(Math.floor(random() * 0x100000000));
}

// --- Mensajes del canal de datos -------------------------------------------

/** El anfitrión arranca la partida: misma semilla para ambos jugadores. */
export interface VersusStartMessage {
  type: 'start';
  seed: number;
}

/** Snapshot de puntuación en curso (gana el de mayor `seq`). */
export interface VersusScoreMessage {
  type: 'score';
  seq: number;
  score: number;
  round: number;
  hits: number;
  finished: boolean;
}

/** El invitado pide revancha al terminar (el anfitrión responde reiniciando). */
export interface VersusRematchRequestMessage {
  type: 'rematch-request';
}

/** El anfitrión concede la revancha con una semilla nueva. */
export interface VersusRematchMessage {
  type: 'rematch';
  seed: number;
}

/** Un jugador abandona la sala / vuelve al inicio. */
export interface VersusLeaveMessage {
  type: 'leave';
}

export type VersusMessage =
  | VersusStartMessage
  | VersusScoreMessage
  | VersusRematchRequestMessage
  | VersusRematchMessage
  | VersusLeaveMessage;

/** Entero finito >= 0 o null (rechaza NaN, negativos y decimales). */
function enteroNoNegativo(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0
    ? Math.floor(valor)
    : null;
}

/**
 * Valida un dato recibido por el canal: devuelve el mensaje tipado o null si
 * no cumple la estructura (nunca se actúa sobre datos malformados del rival).
 */
export function parseVersusMessage(data: unknown): VersusMessage | null {
  if (typeof data !== 'object' || data === null) {
    return null;
  }
  const mensaje = data as Record<string, unknown>;
  switch (mensaje.type) {
    case 'start':
    case 'rematch': {
      const seed = enteroNoNegativo(mensaje.seed);
      return seed === null ? null : { type: mensaje.type, seed: normalizeSeed(seed) };
    }
    case 'score': {
      const seq = enteroNoNegativo(mensaje.seq);
      const score = enteroNoNegativo(mensaje.score);
      const round = enteroNoNegativo(mensaje.round);
      const hits = enteroNoNegativo(mensaje.hits);
      if (seq === null || score === null || round === null || hits === null) {
        return null;
      }
      return { type: 'score', seq, score, round, hits, finished: mensaje.finished === true };
    }
    case 'rematch-request':
      return { type: 'rematch-request' };
    case 'leave':
      return { type: 'leave' };
    default:
      return null;
  }
}

// --- Snapshots del rival ----------------------------------------------------

/** Estado visible del rival: su puntuación en curso o final. */
export interface VersusSnapshot {
  score: number;
  round: number;
  hits: number;
  finished: boolean;
}

/** Snapshot inicial (sin datos recibidos todavía). */
export const SNAPSHOT_VACIO: VersusSnapshot = { score: 0, round: 0, hits: 0, finished: false };

/**
 * Aplica un mensaje `score` si su secuencia es más nueva que la última
 * aplicada; devuelve el snapshot nuevo o null si es duplicado/obsoleto.
 */
export function aplicarSnapshot(
  actual: VersusSnapshot,
  ultimoSeq: number,
  mensaje: VersusScoreMessage,
): { snapshot: VersusSnapshot; seq: number } | null {
  if (mensaje.seq <= ultimoSeq) {
    return null;
  }
  return {
    snapshot: {
      // El marcador nunca retrocede aunque el rival mande un valor menor.
      score: Math.max(actual.score, mensaje.score),
      round: Math.max(actual.round, mensaje.round),
      hits: Math.max(actual.hits, mensaje.hits),
      finished: mensaje.finished || actual.finished,
    },
    seq: mensaje.seq,
  };
}

// --- Comparación de resultados ----------------------------------------------

export type VersusOutcome = 'yo' | 'rival' | 'empate';

/**
 * Compara marcadores finales: más puntos gana; desempate por ronda alcanzada
 * y después por aciertos. Devuelve null si alguno sigue jugando.
 */
export function compararResultados(
  mio: VersusSnapshot,
  rival: VersusSnapshot,
): VersusOutcome | null {
  if (!mio.finished || !rival.finished) {
    return null;
  }
  if (mio.score !== rival.score) {
    return mio.score > rival.score ? 'yo' : 'rival';
  }
  if (mio.round !== rival.round) {
    return mio.round > rival.round ? 'yo' : 'rival';
  }
  if (mio.hits !== rival.hits) {
    return mio.hits > rival.hits ? 'yo' : 'rival';
  }
  return 'empate';
}

/** true si en el marcador en curso voy por delante del rival. */
export function voyPorDelante(mio: VersusSnapshot, rival: VersusSnapshot): boolean {
  return mio.score > rival.score;
}

/** Datos que pinta el chip del rival en el HUD. */
export interface VersusRivalHud {
  puntuacion: number;
  ronda: number;
  terminado: boolean;
  /** El rival cerró la pestaña/salió de la sala (sin marca de fin de partida). */
  desconectado?: boolean;
}

/** Convierte el snapshot del rival a lo que muestra el HUD (null si no hay). */
export function rivalHudDesdeSnapshot(snapshot: VersusSnapshot | null): VersusRivalHud | null {
  return snapshot === null
    ? null
    : { puntuacion: snapshot.score, ronda: snapshot.round, terminado: snapshot.finished };
}
