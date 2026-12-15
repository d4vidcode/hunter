export type DuckState = 'flying' | 'hit' | 'escaping' | 'escaped' | 'carried';

/** Lado por el que entra el pato a la pantalla al aparecer. */
export type DuckSpawnSide = 'left' | 'right' | 'bottom';

import {
  DIFFICULTY_CONFIG,
  evasiveChanceFor,
  GAME_CONFIG,
  isHuntableSpecies,
  pickSpecies,
  type Difficulty,
  type Species,
} from './config.ts';
import { getDuckRadiusScale, WORLD, worldSpeedToScreen, type Duck3D } from './world3d.ts';
import type { RandomFn } from './seed.ts';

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
  /** Velocidad en el mundo (u/s): de ella se deriva la de pantalla según Z. */
  speedWorld: number;
  /** Waypoint actual del vuelo orgánico (hacia dónde gira suavemente). */
  targetX: number;
  targetY: number;
  /** Fase del bamboleo de rumbo (giro sinusoial suave en updateDuck). */
  wobblePhase: number;
  /** Lado por el que apareció (costados o desde abajo). */
  spawnSide: DuckSpawnSide;
  /** Especie (config.ts): solo pato y paloma son abatibles. */
  species: Species;
  /** Ave evasiva: zigzaguea (giro/bamboleo mayores) y esquiva al disparar cerca. */
  evasive: boolean;
  /** Segundos de dash de esquiva restantes (acelerón tras un disparo cercano). */
  dash: number;
}

/** Altura del horizonte en fracción de la altura: el cielo ocupa el 65% superior (R1). */
export const HORIZON_Y = 0.65;

/** Márgenes de rebote en coordenadas normalizadas: solo la franja de cielo. */
export const DUCK_BOUNDS = {
  minX: 0.05,
  maxX: 0.95,
  minY: 0.12,
  // El centro del pato no baja del cielo: deja margen para el sprite sobre el horizonte.
  maxY: HORIZON_Y - 0.1,
} as const;

/** Altura a la que un ave abatida toca suelo y se queda hasta que el perro la recoge. */
export const FALLEN_Y = 0.9;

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
  /** Lado de aparición; por defecto aleatorio (costados o abajo). */
  spawnSide?: DuckSpawnSide;
  /** Pato dorado: ×5 puntos y ×1,4 de velocidad. */
  golden?: boolean;
  /** Profundidad de aparición (si se omite, aleatoria entre Z=5 y Z=15). */
  z?: number;
  /** Especie; por defecto se elige por peso (el dorado siempre es pato). */
  species?: Species;
  /** Fuente de azar; con semilla, el reducer pasa su PRNG determinista. */
  random?: RandomFn;
  /** Fuerza el rasgo evasivo; por defecto, probabilidad de evasiveChanceFor. */
  evasive?: boolean;
}

/** Multiplicador de velocidad de los patos dorados. */
export const GOLDEN_SPEED_MULTIPLIER = GAME_CONFIG.goldenSpeedMultiplier;
/** Multiplicador de puntos de los patos dorados. */
export const GOLDEN_SCORE_MULTIPLIER = GAME_CONFIG.goldenScoreMultiplier;

/**
 * Crea un pato que entra a la pantalla de forma orgánica: desde un costado
 * (izquierda o derecha, volando hacia dentro) o desde abajo (emerger de la
 * línea del horizonte, como antes). Sin lado explícito se elige al azar:
 * 30 % izquierda, 30 % derecha, 40 % abajo. Con `x` explícita (separación
 * entre dos patos simultáneos) entra desde abajo en esa x.
 */
export function createDuck(
  id: number,
  spawnTime: number = performance.now(),
  options: CreateDuckOptions = {},
): Duck {
  const golden = options.golden ?? false;
  const round = options.round ?? 1;
  const cfg = DIFFICULTY_CONFIG[options.difficulty ?? 'normal'];
  const random = options.random ?? Math.random;
  const z =
    options.z ?? WORLD.duckSpawnZMin + random() * (WORLD.duckSpawnZMax - WORLD.duckSpawnZMin);
  // Velocidad del mundo (3 u/s base, 1,12×/ronda, tope 8) convertida a
  // velocidad de pantalla según la profundidad de aparición.
  const worldSpeed = Math.min(
    cfg.speedBaseWorld *
      Math.pow(cfg.speedPerRound, round - 1) *
      (0.85 + random() * 0.3) *
      (golden ? GAME_CONFIG.goldenSpeedMultiplier : 1),
    cfg.speedCapWorld,
  );
  const speed = worldSpeedToScreen(worldSpeed, z);

  const azar = random();
  const spawnSide: DuckSpawnSide =
    options.spawnSide ??
    (options.x !== undefined ? 'bottom' : azar < 0.3 ? 'left' : azar < 0.6 ? 'right' : 'bottom');

  let x: number;
  let y: number;
  let angulo: number;
  let targetX: number;
  let targetY: number;
  if (spawnSide === 'left') {
    x = -0.06;
    y = 0.18 + random() * 0.3;
    angulo = (random() - 0.5) * 0.7;
    targetX = 0.3 + random() * 0.45;
    targetY = 0.18 + random() * 0.3;
  } else if (spawnSide === 'right') {
    x = 1.06;
    y = 0.18 + random() * 0.3;
    angulo = Math.PI + (random() - 0.5) * 0.7;
    targetX = 0.25 + random() * 0.45;
    targetY = 0.18 + random() * 0.3;
  } else {
    x = options.x ?? 0.08 + random() * 0.84;
    y = DUCK_BOUNDS.maxY + 0.08;
    angulo = -Math.PI / 2 + (random() - 0.5) * 1.9;
    targetX = Math.min(0.9, Math.max(0.1, x + (random() - 0.5) * 0.5));
    targetY = 0.16 + random() * 0.28;
  }

  // Especie: explícita, pato si es dorado, o por peso (mayoría abatibles).
  const species: Species = options.species ?? (golden ? 'pato' : pickSpecies(random));
  const abatible = isHuntableSpecies(species);

  return {
    id,
    x,
    y,
    vx: Math.cos(angulo) * speed,
    vy: Math.sin(angulo) * speed,
    state: 'flying',
    sprite: '🦆',
    spawnTime,
    // +100 por ave abatible (×5 si es dorada); las protegidas valen 0.
    scoreValue: abatible
      ? GAME_CONFIG.pointsPerDuck * (golden ? GAME_CONFIG.goldenScoreMultiplier : 1)
      : 0,
    speed,
    golden,
    z,
    vz: (random() - 0.5) * 1.1,
    speedWorld: worldSpeed,
    targetX,
    targetY,
    wobblePhase: random() * Math.PI * 2,
    spawnSide,
    species,
    evasive: options.evasive ?? random() < evasiveChanceFor(round, species),
    dash: 0,
  };
}

/** Diferencia angular normalizada a [-π, π]. */
function diferenciaAngulo(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Nuevo waypoint del vuelo: a veces cruza al otro lado, si no, al azar. */
function nuevoDestino(duck: Duck, random: RandomFn): { targetX: number; targetY: number } {
  const cruzar = random() < 0.45;
  return {
    targetX: cruzar
      ? duck.x < 0.5
        ? 0.65 + random() * 0.3
        : 0.05 + random() * 0.3
      : 0.08 + random() * 0.84,
    targetY: 0.16 + random() * 0.34,
  };
}

/**
 * Avanza un pato un delta (segundos).
 * Devuelve el nuevo pato, o null si debe eliminarse (cayó tras ser alcanzado
 * o escapó por arriba). En vuelo rebota en los márgenes sin salir de pantalla.
 */
export function updateDuck(
  duck: Duck,
  deltaTime: number,
  random: RandomFn = Math.random,
  wind = 0,
): Duck | null {
  if (duck.state === 'escaped') {
    return null;
  }

  if (duck.state === 'carried') {
    // La lleva el perro en la boca: el reducer la recoloca cada tick.
    return duck;
  }

  if (duck.state === 'hit') {
    const vy = duck.vy + 2.4 * deltaTime;
    const y = duck.y + vy * deltaTime;
    const x = duck.x + duck.vx * 0.3 * deltaTime;
    // Al tocar suelo se queda tumbada: el perro la recoge y se la lleva
    // (no desaparece por abajo ni se queda en pantalla para siempre).
    if (y >= FALLEN_Y) {
      return { ...duck, x, y: FALLEN_Y, vx: 0, vy: 0 };
    }
    return { ...duck, vy, y, x };
  }

  if (duck.state === 'escaping') {
    const y = duck.y + duck.vy * deltaTime;
    return y < -0.1
      ? null
      : { ...duck, y, x: duck.x + duck.vx * deltaTime, z: Math.min(30, duck.z + 2.5 * deltaTime) };
  }

  // flying: vuelo orgánico por waypoints. El pato gira suavemente hacia su
  // destino (giro máximo limitado + bamboleo sinusoidal), la velocidad en
  // pantalla se recalcula desde el mundo según su Z actual (perspectiva: al
  // alejarse se ve más chico y se mueve menos; al acercarse, más y más
  // rápido) y al llegar elige un nuevo destino. Un pato con speed=0 (patos
  // fijos de tests/entrenamiento) se queda quieto.
  const fase = (duck.wobblePhase ?? 0) + deltaTime * 1.3;
  const evasiva = duck.evasive ?? false;
  const dashRestante = Math.max(0, (duck.dash ?? 0) - deltaTime);
  let destinoX = duck.targetX ?? 0.5;
  let destinoY = duck.targetY ?? 0.3;
  // Las evasivas cambian de rumbo antes (zigzag más cerrado).
  if (Math.hypot(destinoX - duck.x, destinoY - duck.y) < (evasiva ? 0.16 : 0.1)) {
    ({ targetX: destinoX, targetY: destinoY } = nuevoDestino(duck, random));
  }

  let vx = duck.vx;
  let vy = duck.vy;
  if (duck.speed > 0) {
    const angDestino = Math.atan2(destinoY - duck.y, destinoX - duck.x);
    const sinDireccion = vx === 0 && vy === 0;
    const angActual = sinDireccion ? angDestino : Math.atan2(vy, vx);
    const maxGiro = (evasiva ? 2.8 : 1.5) * deltaTime;
    const giro = Math.max(-maxGiro, Math.min(maxGiro, diferenciaAngulo(angDestino, angActual)));
    const angNuevo = angActual + giro + Math.sin(fase) * (evasiva ? 0.9 : 0.35) * deltaTime;
    const velocidad =
      (duck.speedWorld !== undefined
        ? worldSpeedToScreen(duck.speedWorld * (0.92 + 0.08 * Math.sin(fase * 0.8)), duck.z)
        : Math.hypot(vx, vy) || duck.speed) *
      (dashRestante > 0 ? 2.1 : 1);
    vx = Math.cos(angNuevo) * velocidad;
    vy = Math.sin(angNuevo) * velocidad;
  }

  let x = duck.x + vx * deltaTime;
  // Deriva del viento de la ronda: empuja en horizontal a toda ave en vuelo.
  x += wind * deltaTime;
  let y = duck.y + vy * deltaTime;
  // Red de seguridad en los bordes: solo corrige si el pato ya entró y sale
  // hacia fuera; los que están entrando (costados/abajo) pasan sin saltos.
  const margenX = 0.04;
  const margenY = 0.03;
  if (x < DUCK_BOUNDS.minX - margenX && vx < 0) {
    x = DUCK_BOUNDS.minX - margenX;
    vx = Math.abs(vx);
  } else if (x > DUCK_BOUNDS.maxX + margenX && vx > 0) {
    x = DUCK_BOUNDS.maxX + margenX;
    vx = -Math.abs(vx);
  }
  if (y < DUCK_BOUNDS.minY - margenY && vy < 0) {
    y = DUCK_BOUNDS.minY - margenY;
    vy = Math.abs(vy);
  } else if (y > DUCK_BOUNDS.maxY + margenY && vy > 0) {
    y = DUCK_BOUNDS.maxY + margenY;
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

  return {
    ...duck,
    x,
    y,
    vx,
    vy,
    z,
    vz: vzNueva,
    targetX: destinoX,
    targetY: destinoY,
    wobblePhase: fase,
    dash: dashRestante,
  };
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
