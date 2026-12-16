export type DogState = 'walking' | 'yelping' | 'fleeing' | 'retrieving';

import { GAME_CONFIG } from './config.ts';
import type { RandomFn } from './seed.ts';

/** Perro del juego: cruza por el suelo, recoge las aves abatidas y se queja si le disparas. */
export interface Dog {
  /** Posición normalizada de pantalla [0,1] (centro del sprite). */
  x: number;
  y: number;
  /** Velocidad horizontal en unidades normalizadas/segundo. */
  vx: number;
  /** Dirección de dibujo (-1 izquierda / 1 derecha); se mantiene al parar. */
  facing?: 1 | -1;
  state: DogState;
  /** Instante en que entró en el estado actual (performance.now). */
  stateSince: number;
  /** Ave abatida que persigue/recoge en estado `retrieving` (id), si hay. */
  carryingId?: number | null;
  /** Aves abatidas en espera de ser recogidas tras la actual (ids). */
  queueIds?: number[];
  /** Aves ya atrapadas que el perro lleva en la boca (ids, en orden). */
  carriedIds?: number[];
  /** En `retrieving`: true cuando ya atrapó el ave y la está mostrando. */
  hasCaught?: boolean;
}

/** Altura a la que cruza el perro (sobre el suelo, bajo el horizonte). */
export const DOG_Y = 0.88;

/** Puntos que restan si alcanzas al perro. */
export const DOG_PENALTY = GAME_CONFIG.dogPenalty;

/** Cuánto dura el quejido («¡AUUU!») tras ser alcanzado antes de huir. */
export const DOG_YELP_MS = 900;

/** Cuánto muestra el perro el ave atrapada antes de salir llevándosela. */
export const DOG_RETRIEVE_SHOW_MS = 700;

/** Si quedan aves en cola, el orgullo dura poco: va a por la siguiente. */
export const DOG_RETRIEVE_QUEUE_SHOW_MS = 280;

/** Velocidad punta persiguiendo un ave que cae (u/s de pantalla). */
export const DOG_RETRIEVE_MAX_SPEED = 0.9;

/** Aceleración persiguiendo / frenando al atrapar (u/s²). */
export const DOG_RETRIEVE_ACCEL = 7;

/** Velocidad de salida trotando con el ave en la boca (u/s). */
export const DOG_EXIT_SPEED = 0.42;

/** Semiejes del hit-test del perro (generosos: cubren todo el sprite dibujado,
 *  cabeza incluida, no solo las patas). */
export const DOG_HIT_HALF_WIDTH = 0.15;
export const DOG_HIT_HALF_HEIGHT = 0.18;

/** Desplazamiento del centro del hitbox desde la posición del perro: el sprite
 *  se dibuja anclado por encima de `dog.y` (cuerpo completo sobre la hierba),
 *  así que el centro útil está más arriba que los pies. */
export const DOG_HIT_CENTER_DX = 0.02;
export const DOG_HIT_CENTER_DY = -0.14;

/** Crea un perro que entra por un lateral y cruza el suelo. */
export function createDog(now: number, random: RandomFn = Math.random): Dog {
  const desdeIzquierda = random() < 0.5;
  return {
    x: desdeIzquierda ? -0.08 : 1.08,
    y: DOG_Y,
    vx: (desdeIzquierda ? 1 : -1) * 0.13,
    state: 'walking',
    stateSince: now,
  };
}

/** Perro que emerge de la hierba bajo un ave abatida para recogerla. */
export function createRetrievingDog(x: number, now: number, duckId: number): Dog {
  return {
    x: Math.max(0.05, Math.min(0.95, x)),
    y: DOG_Y,
    vx: 0,
    facing: 1,
    state: 'retrieving',
    stateSince: now,
    carryingId: duckId,
    queueIds: [],
    carriedIds: [],
    hasCaught: false,
  };
}

/** Mueve `valor` hacia `objetivo` como mucho `paso` (aceleración suave). */
function acercarA(valor: number, objetivo: number, paso: number): number {
  if (valor < objetivo) {
    return Math.min(objetivo, valor + paso);
  }
  return Math.max(objetivo, valor - paso);
}

/**
 * Registra un ave abatida para que el perro la recoja: si no hay perro, el
 * reducer crea uno; si el perro pasea, se desvía a por ella; si ya recoge,
 * se encola tras las que queden.
 */
export function enqueueRetrieval(dog: Dog, duckId: number, now: number): Dog {
  const conocidos = [dog.carryingId, ...(dog.queueIds ?? []), ...(dog.carriedIds ?? [])];
  if (conocidos.includes(duckId)) {
    return dog;
  }
  if (dog.state === 'walking') {
    return {
      ...dog,
      state: 'retrieving',
      stateSince: now,
      carryingId: duckId,
      queueIds: dog.queueIds ?? [],
      carriedIds: dog.carriedIds ?? [],
      hasCaught: false,
    };
  }
  if (dog.state === 'retrieving' && dog.carryingId == null && !dog.hasCaught) {
    return { ...dog, carryingId: duckId, queueIds: dog.queueIds ?? [] };
  }
  return { ...dog, queueIds: [...(dog.queueIds ?? []), duckId] };
}

/**
 * Avanza el perro un delta (segundos). Devuelve null cuando sale de pantalla.
 * Tras quejarse (penalización ya aplicada al dispararle), huye rápidamente.
 * En `retrieving` persigue a `targetX` (punto de interceptación del ave que
 * cae) con aceleración suave; al atraparla frena, la muestra un instante y
 * o trota a por la siguiente ave de la cola o sale por el lateral cercano.
 */
export function updateDog(
  dog: Dog,
  deltaTime: number,
  now: number,
  targetX?: number | null,
): Dog | null {
  if (dog.state === 'yelping') {
    if (now - dog.stateSince < DOG_YELP_MS) {
      return dog;
    }
    return {
      ...dog,
      state: 'fleeing' as const,
      vx: Math.sign(dog.vx || dog.facing || 1) * 0.55,
      facing: (dog.vx < 0 || dog.facing === -1 ? -1 : 1) as 1 | -1,
      stateSince: now,
    };
  }
  if (dog.state === 'retrieving') {
    if (!dog.hasCaught) {
      // Persiguiendo: sprint con aceleración hacia el ave; al llegar, se planta.
      if (targetX == null) {
        return dog;
      }
      const deseada = Math.max(
        -DOG_RETRIEVE_MAX_SPEED,
        Math.min(DOG_RETRIEVE_MAX_SPEED, (targetX - dog.x) * 4),
      );
      const vx = acercarA(dog.vx, deseada, DOG_RETRIEVE_ACCEL * deltaTime);
      const x = Math.max(0.02, Math.min(0.98, dog.x + vx * deltaTime));
      const facing: 1 | -1 =
        vx < -0.02 ? -1 : vx > 0.02 ? 1 : targetX >= dog.x ? (dog.facing ?? 1) : -1;
      return { ...dog, x, vx, facing };
    }
    // Con el ave en la boca: frena (derrape) enseñándola un rato.
    const cola = dog.queueIds ?? [];
    const mostrarMs = cola.length > 0 ? DOG_RETRIEVE_QUEUE_SHOW_MS : DOG_RETRIEVE_SHOW_MS;
    if (now - dog.stateSince < mostrarMs) {
      const vx = acercarA(dog.vx, 0, DOG_RETRIEVE_ACCEL * deltaTime);
      return { ...dog, x: dog.x + vx * deltaTime, vx };
    }
    // A por la siguiente ave caída, si queda alguna en cola.
    if (cola.length > 0) {
      return {
        ...dog,
        carryingId: cola[0],
        queueIds: cola.slice(1),
        hasCaught: false,
        stateSince: now,
      };
    }
    // Sale trotando llevándose el ave por el lateral más cercano.
    const direccion = dog.x < 0.5 ? -1 : 1;
    const vx = acercarA(dog.vx, direccion * DOG_EXIT_SPEED, 3.5 * deltaTime);
    const x = dog.x + vx * deltaTime;
    if (x < -0.18 || x > 1.18) {
      return null;
    }
    return { ...dog, x, vx, facing: direccion as 1 | -1 };
  }
  if (dog.state === 'fleeing') {
    const deseada = Math.sign(dog.vx || dog.facing || 1) * 0.55;
    const vx = acercarA(dog.vx, deseada, 4 * deltaTime);
    const x = dog.x + vx * deltaTime;
    if (x < -0.15 || x > 1.15) {
      return null;
    }
    return { ...dog, x, vx, facing: vx < 0 ? -1 : 1 };
  }
  const x = dog.x + dog.vx * deltaTime;
  if (x < -0.15 || x > 1.15) {
    return null;
  }
  return { ...dog, x, facing: dog.vx < 0 ? -1 : 1 };
}

/** Hit-test elíptico del perro contra un punto normalizado de pantalla.
 *  La elipse se centra sobre el cuerpo dibujado (por encima de los pies),
 *  no sobre `dog.y`. */
export function dogContainsPoint(dog: Dog, px: number, py: number): boolean {
  const dx = (px - (dog.x + DOG_HIT_CENTER_DX)) / DOG_HIT_HALF_WIDTH;
  const dy = (py - (dog.y + DOG_HIT_CENTER_DY)) / DOG_HIT_HALF_HEIGHT;
  return dx * dx + dy * dy <= 1;
}

/** Espera hasta la próxima aparición del perro (10–18 s). */
export function nextDogAt(now: number, random: RandomFn = Math.random): number {
  return now + 10000 + random() * 8000;
}
