export type DogState = 'walking' | 'laughing' | 'fleeing';

import { GAME_CONFIG } from './config.ts';

/** Perro risueño (parodia): cruza por el suelo y se ríe si le disparas. */
export interface Dog {
  /** Posición normalizada de pantalla [0,1] (centro del sprite). */
  x: number;
  y: number;
  /** Velocidad horizontal en unidades normalizadas/segundo. */
  vx: number;
  state: DogState;
  /** Instante en que entró en el estado actual (performance.now). */
  stateSince: number;
}

/** Altura a la que cruza el perro (sobre el suelo, bajo el horizonte). */
export const DOG_Y = 0.88;

/** Puntos que restan si alcanzas al perro. */
export const DOG_PENALTY = GAME_CONFIG.dogPenalty;

/** Cuánto dura la carcajada antes de huir. */
export const DOG_LAUGH_MS = 900;

/** Semiejes del hit-test del perro. */
export const DOG_HIT_HALF_WIDTH = 0.075;
export const DOG_HIT_HALF_HEIGHT = 0.085;

/** Crea un perro que entra por un lateral y cruza el suelo. */
export function createDog(now: number): Dog {
  const desdeIzquierda = Math.random() < 0.5;
  return {
    x: desdeIzquierda ? -0.08 : 1.08,
    y: DOG_Y,
    vx: (desdeIzquierda ? 1 : -1) * 0.13,
    state: 'walking',
    stateSince: now,
  };
}

/**
 * Avanza el perro un delta (segundos). Devuelve null cuando sale de pantalla.
 * Tras reírse (penalización ya aplicada al dispararle), huye rápidamente.
 */
export function updateDog(dog: Dog, deltaTime: number, now: number): Dog | null {
  if (dog.state === 'laughing') {
    if (now - dog.stateSince < DOG_LAUGH_MS) {
      return dog;
    }
    return {
      ...dog,
      state: 'fleeing' as const,
      vx: Math.sign(dog.vx || 1) * 0.55,
      stateSince: now,
    };
  }
  const x = dog.x + dog.vx * deltaTime;
  if (x < -0.15 || x > 1.15) {
    return null;
  }
  return { ...dog, x };
}

/** Hit-test elíptico del perro contra un punto normalizado de pantalla. */
export function dogContainsPoint(dog: Dog, px: number, py: number): boolean {
  const dx = (px - dog.x) / DOG_HIT_HALF_WIDTH;
  const dy = (py - dog.y) / DOG_HIT_HALF_HEIGHT;
  return dx * dx + dy * dy <= 1;
}

/** Espera hasta la próxima aparición del perro (10–18 s). */
export function nextDogAt(now: number): number {
  return now + 10000 + Math.random() * 8000;
}
