import { createDuck, duck3DOf, updateDuck, type Duck } from './duck.ts';
import { createDog, dogContainsPoint, nextDogAt, updateDog, DOG_PENALTY, type Dog } from './dog.ts';
import {
  createBullet,
  findBulletHit,
  planeCrossing,
  stepBullet,
  type Bullet,
} from './projectiles.ts';
import { project, WORLD } from './world3d.ts';
import {
  DIFFICULTY_CONFIG,
  GAME_CONFIG,
  getGoldenChanceMultiplier,
  getProtectedPenalty,
  isHuntableSpecies,
  type Difficulty,
} from './config.ts';

export type { Difficulty } from './config.ts';

export type GameStatus = 'idle' | 'playing' | 'gameover';

/** Popup de puntos al acertar: sube y se desvanece en pantalla. */
export interface HitEffect {
  id: number;
  x: number;
  y: number;
  score: number;
  bornAt: number;
  lifeMs: number;
}

export const HIT_EFFECT_LIFE_MS = 900;

export interface GameState {
  status: GameStatus;
  score: number;
  lives: number;
  round: number;
  /** Balas restantes en la ronda actual. */
  ammoPerRound: number;
  ducks: Duck[];
  /** Balas en vuelo por el espacio 3D (Fase 5B). */
  bullets: Bullet[];
  /** Popups "+puntos" de los últimos aciertos (Fase 7). */
  effects: HitEffect[];
  /** Dificultad elegida para la partida (Fase 9). */
  difficulty: Difficulty;
  /** Perro risueño en escena, o null si no ha aparecido (Fase 9). */
  dog: Dog | null;
  /** Instante de la próxima aparición del perro. */
  nextDogAt: number;
  hits: number;
  misses: number;
  /** Segundos restantes de la ronda. */
  roundTimeRemaining: number;
  // --- Control de ronda (Fase 6) ---
  /** Patos totales de la ronda en curso. */
  ducksInRound: number;
  /** Patos que aún no han aparecido. */
  ducksToSpawnRemaining: number;
  /** Aciertos mínimos para superar la ronda (60 % de las abatibles aparecidas). */
  requiredHits: number;
  /** Abatibles (pato/paloma) que han aparecido en la ronda: base del cupo. */
  huntableInRound: number;
  /** Aciertos en la ronda actual. */
  hitsInRound: number;
  /** Escapados en la ronda actual (cuentan para el umbral, sin penalización). */
  escapedInRound: number;
  /** Disparos realizados en la ronda (el primero puede dar bonus). */
  shotsInRound: number;
  /** Modo práctica (Fase 6C): oleadas sin vidas, sin rondas y con munición casi infinita. */
  practice: boolean;
  nextDuckId: number;
  nextBulletId: number;
  nextEffectId: number;
}

// --- Parámetros de juego (Fase 6B): todos viven en config.ts (DIFFICULTY_CONFIG).
export const STARTING_LIVES = GAME_CONFIG.lives;
export const ROUND_TIME_SECONDS = DIFFICULTY_CONFIG.normal.roundTimeSeconds;
export const AMMO_PER_DUCK = DIFFICULTY_CONFIG.normal.ammoPerDuck;
export const ESCAPED_SCORE_PENALTY = GAME_CONFIG.escapedPenalty;

export const ducksForRound = (round: number, difficulty: Difficulty = 'normal'): number => {
  const cfg = DIFFICULTY_CONFIG[difficulty];
  return Math.min(cfg.ducksCap, cfg.ducksBase + Math.floor((round - 1) / cfg.ducksStepEveryRounds));
};
export const simultaneousForRound = (round: number): number => (round >= 3 ? 2 : 1);
export const requiredHitsForRound = (
  ducksInRound: number,
  difficulty: Difficulty = 'normal',
): number => Math.ceil(ducksInRound * DIFFICULTY_CONFIG[difficulty].requiredHitRatio);
export const ammoForRound = (ducksInRound: number, difficulty: Difficulty = 'normal'): number =>
  ducksInRound * DIFFICULTY_CONFIG[difficulty].ammoPerDuck;
export const roundTimeForDifficulty = (difficulty: Difficulty): number =>
  DIFFICULTY_CONFIG[difficulty].roundTimeSeconds;
/** Probabilidad de dorado según dificultad × multiplicador de ajustes (panel). */
export const goldenChanceFor = (difficulty: Difficulty): number =>
  Math.min(1, DIFFICULTY_CONFIG[difficulty].goldenChance * getGoldenChanceMultiplier());
/** Multiplicador de velocidad acumulado por ronda (sobre la base de cada dificultad). */
export const speedMultiplierForRound = (round: number, difficulty: Difficulty = 'normal'): number =>
  Math.pow(DIFFICULTY_CONFIG[difficulty].speedPerRound, round - 1);
/** Tiempo que un pato puede seguir volando antes de escapar por sí mismo. */
export const flightTimeMsForRound = (round: number, difficulty: Difficulty = 'normal'): number => {
  const cfg = DIFFICULTY_CONFIG[difficulty];
  return Math.max(cfg.flightTimeMinMs, cfg.flightTimeBaseMs - (round - 1) * cfg.flightTimeStepMs);
};

export const initialGameState: GameState = {
  status: 'idle',
  score: 0,
  lives: STARTING_LIVES,
  round: 1,
  ammoPerRound: ammoForRound(ducksForRound(1)),
  ducks: [],
  bullets: [],
  effects: [],
  difficulty: 'normal',
  dog: null,
  nextDogAt: 0,
  hits: 0,
  misses: 0,
  roundTimeRemaining: ROUND_TIME_SECONDS,
  ducksInRound: ducksForRound(1),
  ducksToSpawnRemaining: 0,
  requiredHits: requiredHitsForRound(ducksForRound(1)),
  huntableInRound: 0,
  hitsInRound: 0,
  escapedInRound: 0,
  shotsInRound: 0,
  practice: false,
  nextDuckId: 1,
  nextEffectId: 1,
  nextBulletId: 1,
};

export type GameAction =
  | { type: 'START_GAME'; difficulty?: Difficulty; practice?: boolean }
  | { type: 'RESET' }
  | { type: 'TICK'; deltaTime: number; now: number }
  | {
      type: 'SHOOT';
      aim: { x: number; y: number };
      /** Yema del índice en pantalla: la bala nace ahí y vuela a la mira. */
      muzzle?: { x: number; y: number };
      now: number;
    };

/** Marca patos volando como escapando (huyen hacia arriba y fuera). */
function marcarEscapando(duck: Duck): Duck {
  if (duck.state !== 'flying') {
    return duck;
  }
  return { ...duck, state: 'escaping' as const, vy: -0.45 };
}

/** Huecos de vuelo simultáneo disponibles en el estado dado. */
function slotsLibres(ducks: Duck[], round: number): number {
  const activos = ducks.filter((d) => d.state === 'flying' || d.state === 'escaping').length;
  return Math.max(0, simultaneousForRound(round) - activos);
}

/** Spawnea patos hasta llenar los huecos simultáneos o agotar la ronda. */
function spawnear(
  ducks: Duck[],
  restantes: number,
  round: number,
  difficulty: Difficulty,
  nextDuckId: number,
  now: number,
): { ducks: Duck[]; restantes: number; nextDuckId: number; cazables: number } {
  const resultado = [...ducks];
  let quedan = restantes;
  let siguienteId = nextDuckId;
  let cazables = 0;
  while (quedan > 0 && slotsLibres(resultado, round) > 0) {
    // Separar el nuevo pato del que ya vuele si aparecen dos a la vez.
    const otro = resultado.find((d) => d.state === 'flying');
    let x: number | undefined;
    if (otro && Math.random() < 0.7) {
      x = otro.x < 0.5 ? Math.min(0.85, otro.x + 0.35) : Math.max(0.15, otro.x - 0.35);
    }
    const ave = createDuck(siguienteId, now, {
      round,
      difficulty,
      x,
      golden: Math.random() < goldenChanceFor(difficulty),
    });
    resultado.push(ave);
    if (isHuntableSpecies(ave.species)) {
      cazables += 1;
    }
    siguienteId += 1;
    quedan -= 1;
  }
  return { ducks: resultado, restantes: quedan, nextDuckId: siguienteId, cazables };
}

/** Construye el estado al empezar una ronda (conserva puntos totales). */
function startRound(
  round: number,
  score: number,
  lives: number,
  hits: number,
  misses: number,
  nextDuckId: number,
  nextBulletId: number,
  nextEffectId: number,
  now: number,
  difficulty: Difficulty = 'normal',
  practice = false,
): GameState {
  const ducksInRound = ducksForRound(round);
  const spawned = spawnear([], ducksInRound, round, difficulty, nextDuckId, now);
  return {
    status: 'playing',
    score,
    lives,
    round,
    ammoPerRound: practice ? 999 : ammoForRound(ducksInRound, difficulty),
    ducks: spawned.ducks,
    bullets: [],
    effects: [],
    difficulty,
    dog: null,
    nextDogAt: nextDogAt(now),
    hits,
    misses,
    roundTimeRemaining: roundTimeForDifficulty(difficulty),
    ducksInRound,
    ducksToSpawnRemaining: spawned.restantes,
    // Cupo de ronda: 60 % de las abatibles aparecidas (las protegidas no cuentan).
    requiredHits: requiredHitsForRound(spawned.cazables, difficulty),
    huntableInRound: spawned.cazables,
    hitsInRound: 0,
    escapedInRound: 0,
    shotsInRound: 0,
    practice,
    nextDuckId: spawned.nextDuckId,
    nextBulletId,
    nextEffectId,
  };
}

/**
 * Evalúa la ronda cerrada: si se alcanzó el mínimo se avanza de ronda;
 * si no, se pierde una vida (y a 0 vidas, game over).
 */
function evaluateRound(state: GameState, now: number): GameState {
  if (state.practice) {
    // Práctica: nueva oleada de patos en la misma ronda, sin tocar vidas.
    return startRound(
      state.round,
      state.score,
      state.lives,
      state.hits,
      state.misses,
      state.nextDuckId,
      state.nextBulletId,
      state.nextEffectId,
      now,
      state.difficulty,
      true,
    );
  }
  if (state.hitsInRound >= state.requiredHits) {
    return startRound(
      state.round + 1,
      state.score,
      state.lives,
      state.hits,
      state.misses,
      state.nextDuckId,
      state.nextBulletId,
      state.nextEffectId,
      now,
      state.difficulty,
    );
  }
  const lives = state.lives - 1;
  if (lives <= 0) {
    return {
      ...state,
      status: 'gameover',
      lives: 0,
      ducks: [],
      bullets: [],
      effects: [],
      dog: null,
      ducksToSpawnRemaining: 0,
      roundTimeRemaining: 0,
    };
  }
  return startRound(
    state.round,
    state.score,
    lives,
    state.hits,
    state.misses,
    state.nextDuckId,
    state.nextBulletId,
    state.nextEffectId,
    now,
    state.difficulty,
  );
}

/** Reducer del juego con reglas clásicas de rondas (Fase 6). */
export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'START_GAME':
      return startRound(
        1,
        0,
        STARTING_LIVES,
        0,
        0,
        1,
        1,
        1,
        performance.now(),
        action.difficulty ?? 'normal',
        action.practice ?? false,
      );

    case 'RESET':
      return initialGameState;

    case 'TICK': {
      if (state.status !== 'playing') {
        return state;
      }
      const roundTimeRemaining = state.practice
        ? state.roundTimeRemaining
        : Math.max(0, state.roundTimeRemaining - action.deltaTime);
      const tiempoAgotado = !state.practice && roundTimeRemaining <= 0;
      const tiempoVueloMs = flightTimeMsForRound(state.round, state.difficulty);

      // 1) Mover los patos. Los nuevos escapes se marcan tras resolver las
      // balas en vuelo: la última bala aún puede acertar a un pato volando.
      const escapandoAntes = state.ducks.filter((d) => d.state === 'escaping').length;
      let ducks = state.ducks
        .map((duck) => updateDuck(duck, action.deltaTime))
        .filter((duck): duck is Duck => duck !== null);
      const escapadosAhora = Math.max(
        0,
        escapandoAntes - ducks.filter((d) => d.state === 'escaping').length,
      );

      // 2) Balas en vuelo: avanzar y resolver impactos por barrido 3D.
      // El perro (primer plano) se cruza antes que los patos; al impactar,
      // la bala se consume. Sin impacto, muere en Z=25 y cuenta como fallo.
      const bullets: Bullet[] = [];
      let dogTrasBalas = state.dog;
      let effects = state.effects.filter((e) => action.now - e.bornAt <= e.lifeMs);
      let nextEffectId = state.nextEffectId;
      let hitsDelta = 0;
      let hitsInRoundDelta = 0;
      let missesDelta = 0;
      let scoreDelta = 0;
      for (const bullet of state.bullets) {
        if (!bullet.alive) {
          continue;
        }
        const movida = stepBullet(bullet, action.deltaTime);
        let consumida = false;

        if (dogTrasBalas?.state === 'walking') {
          const cruce = planeCrossing(bullet.position, movida.position, WORLD.dogZ);
          if (cruce) {
            const pantalla = project(cruce);
            if (dogContainsPoint(dogTrasBalas, pantalla.x, pantalla.y)) {
              dogTrasBalas = {
                ...dogTrasBalas,
                state: 'laughing' as const,
                stateSince: action.now,
              };
              effects = [
                ...effects,
                {
                  id: nextEffectId,
                  x: dogTrasBalas.x,
                  y: dogTrasBalas.y,
                  score: -DOG_PENALTY,
                  bornAt: action.now,
                  lifeMs: HIT_EFFECT_LIFE_MS,
                },
              ];
              nextEffectId += 1;
              scoreDelta -= DOG_PENALTY;
              missesDelta += 1;
              consumida = true;
            }
          }
        }

        if (!consumida) {
          // Solo las abatibles (pato/paloma) pueden morir; impactar en una
          // protegida la hace huir con penalización, sin sumar acierto.
          const impacto = findBulletHit(
            bullet.position,
            movida,
            ducks.filter((d) => d.state === 'flying' && isHuntableSpecies(d.species)).map(duck3DOf),
          );
          if (impacto) {
            const abatido = ducks.find((d) => d.id === impacto.duckId);
            if (abatido) {
              const bonus = bullet.firstOfRound ? GAME_CONFIG.firstShotBonus : 0;
              ducks = ducks.map((d) =>
                d.id === abatido.id ? { ...d, state: 'hit' as const, vx: d.vx * 0.2, vy: 0.05 } : d,
              );
              effects = [
                ...effects,
                {
                  id: nextEffectId,
                  x: abatido.x,
                  y: abatido.y,
                  score: abatido.scoreValue + bonus,
                  bornAt: action.now,
                  lifeMs: HIT_EFFECT_LIFE_MS,
                },
              ];
              nextEffectId += 1;
              hitsDelta += 1;
              hitsInRoundDelta += 1;
              scoreDelta += abatido.scoreValue + bonus;
              consumida = true;
            }
          }
          if (!consumida) {
            const impactoProtegida = findBulletHit(
              bullet.position,
              movida,
              ducks
                .filter((d) => d.state === 'flying' && !isHuntableSpecies(d.species))
                .map(duck3DOf),
            );
            if (impactoProtegida) {
              const ave = ducks.find((d) => d.id === impactoProtegida.duckId);
              if (ave) {
                ducks = ducks.map((d) => (d.id === ave.id ? marcarEscapando(d) : d));
                effects = [
                  ...effects,
                  {
                    id: nextEffectId,
                    x: ave.x,
                    y: ave.y,
                    score: -getProtectedPenalty(),
                    bornAt: action.now,
                    lifeMs: HIT_EFFECT_LIFE_MS,
                  },
                ];
                nextEffectId += 1;
                scoreDelta -= getProtectedPenalty();
                missesDelta += 1;
                consumida = true;
              }
            }
          }
        }

        if (consumida) {
          continue;
        }
        if (!movida.alive) {
          missesDelta += 1;
          continue;
        }
        bullets.push(movida);
      }

      // 3) Sin tiempo, tras su vuelo o sin balas (y sin balas en vuelo): a escapar.
      // `sinBalas` también cierra la ronda en el paso 5: si quedaran patos por
      // spawnear, nunca saldrían (sin munición no se spawnea) y la ronda solo
      // terminaría al agotar el temporizador.
      const sinBalas = state.ammoPerRound <= 0 && bullets.length === 0;
      ducks = ducks.map((duck) =>
        duck.state === 'flying' &&
        (tiempoAgotado ||
          action.now - duck.spawnTime > tiempoVueloMs ||
          (state.ammoPerRound <= 0 && bullets.length === 0))
          ? marcarEscapando(duck)
          : duck,
      );

      let ducksToSpawnRemaining = tiempoAgotado || sinBalas ? 0 : state.ducksToSpawnRemaining;
      let huntableInRound = state.huntableInRound;
      let nextDuckId = state.nextDuckId;
      if (!tiempoAgotado && state.ammoPerRound > 0 && roundTimeRemaining > 0) {
        const spawned = spawnear(
          ducks,
          ducksToSpawnRemaining,
          state.round,
          state.difficulty,
          nextDuckId,
          action.now,
        );
        ducks.length = 0;
        ducks.push(...spawned.ducks);
        ducksToSpawnRemaining = spawned.restantes;
        huntableInRound += spawned.cazables;
        nextDuckId = spawned.nextDuckId;
      }

      // Perro risueño (Fase 9): aparece de vez en cuando y cruza el suelo.
      let dog = dogTrasBalas ? updateDog(dogTrasBalas, action.deltaTime, action.now) : null;
      let proximoPerro = state.nextDogAt;
      if (!dog && state.dog) {
        proximoPerro = nextDogAt(action.now);
      } else if (!dog && action.now >= proximoPerro && !tiempoAgotado) {
        dog = createDog(action.now);
      }

      const siguiente: GameState = {
        ...state,
        ducks,
        bullets,
        dog,
        nextDogAt: proximoPerro,
        ducksToSpawnRemaining,
        huntableInRound,
        // El cupo crece conforme aparecen abatibles (las protegidas no cuentan).
        requiredHits: requiredHitsForRound(huntableInRound, state.difficulty),
        nextDuckId,
        roundTimeRemaining,
        escapedInRound: state.escapedInRound + escapadosAhora,
        score: Math.max(0, state.score + scoreDelta - escapadosAhora * ESCAPED_SCORE_PENALTY),
        hits: state.hits + hitsDelta,
        hitsInRound: state.hitsInRound + hitsInRoundDelta,
        misses: state.misses + missesDelta,
        effects,
        nextEffectId,
      };

      // Ronda cerrada: al quedarte sin balas (y sin ninguna en vuelo) se
      // evalúa en el acto aunque queden patos en escena o por spawnear; si
      // no, cuando no queden abatibles por spawnear o en escena (las
      // protegidas que sobrevuelen no bloquean el cierre) ni balas en vuelo.
      const quedanCazables = siguiente.ducks.some(
        (d) => d.state !== 'escaped' && isHuntableSpecies(d.species),
      );
      if (
        sinBalas ||
        (siguiente.ducksToSpawnRemaining === 0 && siguiente.bullets.length === 0 && !quedanCazables)
      ) {
        return evaluateRound(siguiente, action.now);
      }
      return siguiente;
    }

    case 'SHOOT': {
      // Solo válido en juego y con munición: crea la bala en el plano Z=0
      // sobre el rayo de la mira. El impacto se resuelve en TICK al llegar,
      // y los patos sin balas huyen cuando ya no queda ninguna en vuelo.
      if (state.status !== 'playing' || state.ammoPerRound <= 0) {
        return state;
      }
      const bullet = createBullet(state.nextBulletId, action.aim, {
        firstOfRound: state.shotsInRound === 0,
        muzzle: action.muzzle,
      });
      return {
        ...state,
        ammoPerRound: state.ammoPerRound - 1,
        bullets: [...state.bullets, bullet],
        nextBulletId: state.nextBulletId + 1,
        shotsInRound: state.shotsInRound + 1,
      };
    }

    default:
      return state;
  }
}
