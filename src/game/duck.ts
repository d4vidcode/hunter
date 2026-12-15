export type DuckState = 'flying' | 'hit' | 'escaping' | 'escaped';

import { DIFFICULTY_CONFIG, GAME_CONFIG, type Difficulty } from './config.ts';
import { getDuckRadiusScale, WORLD, worldSpeedToScreen, type Duck3D } from './world3d.ts';

export interface Duck {
  id: number;
  /** Posición normalizada de pantalla [0,1] (centro del sprite). */
  x: number;
  y: number;
  /** Velocidad en unidades normalizadas/segundo. */
  vx: number;
  vy: number;
  state: DuckState;
  /** Fallback si el sprite SVG aún no ha cargado (Fase 7). */
  sprite: string;
  /** Momento de aparición (performance.now). */
  spawnTime: number;
  scoreValue: number;
  /** Magnitud de velocidad de vuelo, para giros sin cambiar el ritmo. */
  speed: number;
  /** Pato dorado (Fase 9): vale ×5 y vuela más rápido. */
  golden: boolean;
  /** Profundidad en el mundo 3D (Z): escala el sprite y la esfera de impacto. */
  z: number;
  /** Deriva de profundidad en unidades/s (acercarse/alejarse levemente). */
  vz: number;
}

/** Altura del horizonte en fracción de la altura: el cielo ocupa el 65% superior (R1). */
export const HORIZON_Y = 0.65;

/** Márgenes de rebote en coordenadas normalizadas: solo la franja de cielo. */
export const DUCK_BOUNDS = {
  minX: 0.06,
  maxX: 0.94,
  minY: 0.14,
  // El centro del pato no baja del cielo: deja margen para el sprite sobre el horizonte.
  maxY: HORIZON_Y - 0.1,
} as const;

/** Semieje del hit-test elíptico: tolerancia de ~60 px a 1280×720. */
export const DUCK_HIT_HALF_WIDTH = 60 / 1280;
export const DUCK_HIT_HALF_HEIGHT = 60 / 720;

export interface CreateDuckOptions {
  /** Número de ronda actual (curva de velocidad 1,12×/ronda con tope). */
  round?: number;
  /** Dificultad de la partida (velocidad base y demás parámetros). */
  difficulty?: Difficulty;
  /** Posición x normalizada de aparición (separación si hay 2 patos). */
  x?: number;
  /** Pato dorado: ×5 puntos y ×1,4 de velocidad. */
  golden?: boolean;
  /** Profundidad de aparición (si se omite, aleatoria entre Z=5 y Z=15). */
  z?: number;
}

/** Multiplicador de velocidad de los patos dorados. */
export const GOLDEN_SPEED_MULTIPLIER = GAME_CONFIG.goldenSpeedMultiplier;
/** Multiplicador de puntos de los patos dorados. */
export const GOLDEN_SCORE_MULTIPLIER = GAME_CONFIG.goldenScoreMultiplier;

/** Crea un pato que entra por la parte baja del cielo con trayectoria ascendente. */
export function createDuck(
  id: number,
  spawnTime: number = performance.now(),
  options: CreateDuckOptions = {},
): Duck {
  const golden = options.golden ?? false;
  const round = options.round ?? 1;
  const cfg = DIFFICULTY_CONFIG[options.difficulty ?? 'normal'];
  const z =
    options.z ?? WORLD.duckSpawnZMin + Math.random() * (WORLD.duckSpawnZMax - WORLD.duckSpawnZMin);
  // Velocidad del mundo (3 u/s base, 1,12×/ronda, tope 8) convertida a
  // velocidad de pantalla según la profundidad de aparición.
  const worldSpeed = Math.min(
    cfg.speedBaseWorld *
      Math.pow(cfg.speedPerRound, round - 1) *
      (0.85 + Math.random() * 0.3) *
      (golden ? GAME_CONFIG.goldenSpeedMultiplier : 1),
    cfg.speedCapWorld,
  );
  const speed = worldSpeedToScreen(worldSpeed, z);
  // Ángulo ascendente (±40° respecto a la vertical).
  const angulo = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
  return {
    id,
    x: options.x ?? 0.2 + Math.random() * 0.6,
    y: DUCK_BOUNDS.maxY,
    vx: Math.cos(angulo) * speed,
    vy: Math.sin(angulo) * speed,
    state: 'flying',
    sprite: '🦆',
    spawnTime,
    // +100 por pato (×5 si es dorado); el bonus de primer disparo va aparte.
    scoreValue: GAME_CONFIG.pointsPerDuck * (golden ? GAME_CONFIG.goldenScoreMultiplier : 1),
    speed,
    golden,
    z,
    vz: (Math.random() - 0.5) * 1.6,
  };
}

/** Gira la velocidad un ángulo manteniendo la magnitud (curvas de vuelo). */
function girar(duck: Duck, angulo: number): Pick<Duck, 'vx' | 'vy'> {
  const actual = Math.hypot(duck.vx, duck.vy) || duck.speed;
  const theta = Math.atan2(duck.vy, duck.vx) + angulo;
  return { vx: Math.cos(theta) * actual, vy: Math.sin(theta) * actual };
}

/**
 * Avanza un pato un delta (segundos).
 * Devuelve el nuevo pato, o null si debe eliminarse (cayó tras ser alcanzado
 * o escapó por arriba). En vuelo rebota en los márgenes sin salir de pantalla.
 */
export function updateDuck(duck: Duck, deltaTime: number): Duck | null {
  if (duck.state === 'escaped') {
    return null;
  }

  if (duck.state === 'hit') {
    const vy = duck.vy + 2.4 * deltaTime;
    const y = duck.y + vy * deltaTime;
    if (y > 1.08) {
      return null;
    }
    return { ...duck, vy, y, x: duck.x + duck.vx * 0.3 * deltaTime };
  }

  if (duck.state === 'escaping') {
    const y = duck.y + duck.vy * deltaTime;
    return y < -0.1
      ? null
      : { ...duck, y, x: duck.x + duck.vx * deltaTime, z: Math.min(30, duck.z + 2.5 * deltaTime) };
  }

  // flying: cambios de dirección ocasionales y rebote en bordes.
  let { vx, vy } = duck;
  if (Math.random() < deltaTime * 0.4) {
    ({ vx, vy } = girar(duck, (Math.random() - 0.5) * 1.1));
    // Evitar trayectorias casi verticales sostenidas: mantener avance lateral.
    if (Math.abs(vx) < duck.speed * 0.3) {
      vx = duck.speed * 0.3 * (vx < 0 ? -1 : 1);
      const escala = duck.speed / Math.hypot(vx, vy);
      vx *= escala;
      vy *= escala;
    }
  }

  let x = duck.x + vx * deltaTime;
  let y = duck.y + vy * deltaTime;
  if (x < DUCK_BOUNDS.minX) {
    x = DUCK_BOUNDS.minX;
    vx = Math.abs(vx);
  } else if (x > DUCK_BOUNDS.maxX) {
    x = DUCK_BOUNDS.maxX;
    vx = -Math.abs(vx);
  }
  if (y < DUCK_BOUNDS.minY) {
    y = DUCK_BOUNDS.minY;
    vy = Math.abs(vy);
  } else if (y > DUCK_BOUNDS.maxY) {
    y = DUCK_BOUNDS.maxY;
    vy = -Math.abs(vy);
  }

  let z = duck.z + duck.vz * deltaTime;
  let vzNueva = duck.vz;
  if (z < WORLD.duckZMin) {
    z = WORLD.duckZMin;
    vzNueva = Math.abs(duck.vz);
  } else if (z > WORLD.duckZMax) {
    z = WORLD.duckZMax;
    vzNueva = -Math.abs(duck.vz);
  }

  return { ...duck, x, y, vx, vy, z, vz: vzNueva };
}

/** Hit-test elíptico del pato contra un punto normalizado de pantalla. */
export function duckContainsPoint(duck: Duck, px: number, py: number): boolean {
  const dx = (px - duck.x) / DUCK_HIT_HALF_WIDTH;
  const dy = (py - duck.y) / DUCK_HIT_HALF_HEIGHT;
  return dx * dx + dy * dy <= 1;
}

/** Vista 3D del pato para colisiones de proyectiles (esfera en el mundo). */
export function duck3DOf(duck: Duck): Duck3D {
  return {
    id: duck.id,
    x: duck.x,
    y: duck.y,
    z: duck.z,
    radius: WORLD.duckRadius * getDuckRadiusScale(),
  };
}
