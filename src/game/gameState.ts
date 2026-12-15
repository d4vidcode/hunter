import { createDuck, duck3DOf, FALLEN_Y, updateDuck, type Duck } from './duck.ts';
import {
  createDog,
  createRetrievingDog,
  dogContainsPoint,
  enqueueRetrieval,
  nextDogAt,
  updateDog,
  DOG_PENALTY,
  type Dog,
} from './dog.ts';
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
  type Species,
} from './config.ts';
import { normalizeSeed, siguienteAleatorio, type RandomFn } from './seed.ts';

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
  /** Racha en el momento del acierto, solo si hubo bonus de combo (≥3). */
  combo?: number;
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
  /** Aciertos mínimos para superar la ronda (cupo según dificultad). */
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
  /** Semilla determinista de la partida (reto diario/código compartido), o null = azar normal. */
  seed: number | null;
  /** Estado del PRNG mulberry32 cuando hay semilla (ver seed.ts). */
  rngState: number;
  /** true si esta partida es el reto diario (misma semilla para todos ese día). */
  daily: boolean;
  /** true si es partida versus 1vs1 por sala (misma semilla que el rival). */
  versus: boolean;
  /** Aves doradas abatidas en la partida (logros). */
  goldenHits: number;
  /** Protegidas alcanzadas en la partida (logros/estadísticas). */
  protectedHits: number;
  /** Veces que se alcanzó al perro en la partida (logros). */
  dogHits: number;
  /** Rondas perfectas en la partida: todas las abatibles abatidas (logros). */
  perfectRounds: number;
  /** Racha de aciertos seguidos (combo): se rompe al fallar, al perro o a una protegida. */
  streak: number;
  /** Mejor racha de la partida (logros). */
  bestStreak: number;
  /** Viento de la ronda: deriva horizontal en unidades de pantalla/s (+ derecha). */
  wind: number;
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
/** Bonus de combo para una racha dada: 0 hasta comboStartStreak, luego +25/acierto (máx 100). */
export const comboBonusForStreak = (streak: number): number =>
  streak < GAME_CONFIG.comboStartStreak
    ? 0
    : Math.min(
        GAME_CONFIG.comboMaxBonus,
        (streak - GAME_CONFIG.comboStartStreak + 1) * GAME_CONFIG.comboPointsPerStreak,
      );
/** Viento de ronda uniforme en [-máx, +máx]; el máximo crece por ronda hasta windMax. */
export const windForRound = (round: number, random: RandomFn = Math.random): number => {
  const max = Math.min(
    GAME_CONFIG.windMax,
    GAME_CONFIG.windBaseMax + Math.max(0, round - 1) * GAME_CONFIG.windPerRound,
  );
  return (random() * 2 - 1) * max;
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
  seed: null,
  rngState: 0,
  daily: false,
  versus: false,
  goldenHits: 0,
  protectedHits: 0,
  dogHits: 0,
  perfectRounds: 0,
  streak: 0,
  bestStreak: 0,
  wind: 0,
  nextDuckId: 1,
  nextEffectId: 1,
  nextBulletId: 1,
};

export type GameAction =
  | { type: 'START_GAME'; difficulty?: Difficulty; practice?: boolean; seed?: number | null; daily?: boolean; versus?: boolean }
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

/** X donde estará un ave que cae cuando llegue a la boca del perro (Y del perro − margen). */
function interceptX(ave: Duck, dogY: number): number {
  const objetivoY = dogY - 0.08;
  const dy = objetivoY - ave.y;
  if (dy <= 0 || ave.y >= FALLEN_Y) {
    return Math.max(0.03, Math.min(0.97, ave.x));
  }
  // Misma gravedad que updateDuck (vy += 2.4·dt): resolver y(t) = objetivoY.
  const discriminante = ave.vy * ave.vy + 4 * 1.2 * dy;
  const t = (-ave.vy + Math.sqrt(Math.max(0, discriminante))) / 2.4;
  return Math.max(0.03, Math.min(0.97, ave.x + ave.vx * 0.3 * t));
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
  random: RandomFn = Math.random,
): { ducks: Duck[]; restantes: number; nextDuckId: number; cazables: number } {
  const resultado = [...ducks];
  let quedan = restantes;
  let siguienteId = nextDuckId;
  let cazables = 0;
  while (quedan > 0 && slotsLibres(resultado, round) > 0) {
    // Bandada: de vez en cuando entra un grupo en formación (misma especie
    // cazable y mismo lado, compartiendo rumbo) que cuenta para el total
    // de la ronda y desborda el límite de simultáneas hasta disolverse.
    if (quedan >= 3 && random() < GAME_CONFIG.flockChance) {
      const tamBandada = Math.min(quedan, 3 + (round >= 3 && random() < 0.5 ? 1 : 0));
      const especieBandada: Species = random() < 0.7 ? 'pato' : 'paloma';
      const lider = createDuck(siguienteId, now, {
        round,
        difficulty,
        species: especieBandada,
        golden: especieBandada === 'pato' && random() < goldenChanceFor(difficulty),
        random,
      });
      resultado.push(lider);
      cazables += 1;
      siguienteId += 1;
      quedan -= 1;
      const dirX = lider.spawnSide === 'right' ? -1 : 1;
      for (let i = 1; i < tamBandada; i++) {
        const ave = createDuck(siguienteId, now, {
          round,
          difficulty,
          species: especieBandada,
          golden: false,
          random,
        });
        const xSeguidor =
          lider.spawnSide === 'bottom'
            ? Math.max(0.03, Math.min(0.97, lider.x - dirX * i * 0.08))
            : lider.x - dirX * i * 0.08;
        resultado.push({
          ...ave,
          x: xSeguidor,
          y: lider.y + (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * 0.05,
          vx: lider.vx,
          vy: lider.vy,
          targetX: lider.targetX,
          targetY: lider.targetY,
        });
        cazables += 1;
        siguienteId += 1;
        quedan -= 1;
      }
      break;
    }
    // Separar el nuevo pato del que ya vuele si aparecen dos a la vez.
    const otro = resultado.find((d) => d.state === 'flying');
    let x: number | undefined;
    if (otro && random() < 0.7) {
      x = otro.x < 0.5 ? Math.min(0.85, otro.x + 0.35) : Math.max(0.15, otro.x - 0.35);
    }
    const ave = createDuck(siguienteId, now, {
      round,
      difficulty,
      x,
      golden: random() < goldenChanceFor(difficulty),
      random,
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
  extras: {
    seed?: number | null;
    rngState?: number;
    daily?: boolean;
    versus?: boolean;
    goldenHits?: number;
    protectedHits?: number;
    dogHits?: number;
    perfectRounds?: number;
    streak?: number;
    bestStreak?: number;
  } = {},
): GameState {
  const ducksInRound = ducksForRound(round);
  const seed = extras.seed ?? null;
  let rngState = normalizeSeed(extras.rngState ?? seed ?? 0);
  const random: RandomFn =
    seed === null
      ? Math.random
      : () => {
          const r = siguienteAleatorio(rngState);
          rngState = r.state;
          return r.value;
        };
  const spawned = spawnear([], ducksInRound, round, difficulty, nextDuckId, now, random);
  const wind = windForRound(round, random);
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
    nextDogAt: nextDogAt(now, random),
    hits,
    misses,
    roundTimeRemaining: roundTimeForDifficulty(difficulty),
    ducksInRound,
    ducksToSpawnRemaining: spawned.restantes,
    // Cupo de ronda: según dificultad (50 % normal / 60 % difícil) de las abatibles aparecidas.
    requiredHits: requiredHitsForRound(spawned.cazables, difficulty),
    huntableInRound: spawned.cazables,
    hitsInRound: 0,
    escapedInRound: 0,
    shotsInRound: 0,
    practice,
    seed,
    rngState,
    daily: extras.daily ?? false,
    versus: extras.versus ?? false,
    goldenHits: extras.goldenHits ?? 0,
    protectedHits: extras.protectedHits ?? 0,
    dogHits: extras.dogHits ?? 0,
    perfectRounds: extras.perfectRounds ?? 0,
    streak: extras.streak ?? 0,
    bestStreak: extras.bestStreak ?? 0,
    wind,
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
  const esPerfecta = state.huntableInRound > 0 && state.hitsInRound >= state.huntableInRound;
  const extras = {
    seed: state.seed,
    rngState: state.rngState,
    daily: state.daily,
    versus: state.versus,
    goldenHits: state.goldenHits,
    protectedHits: state.protectedHits,
    dogHits: state.dogHits,
    perfectRounds: state.perfectRounds,
    streak: state.streak,
    bestStreak: state.bestStreak,
  };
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
      { ...extras, perfectRounds: extras.perfectRounds + (esPerfecta ? 1 : 0) },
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
      false,
      { ...extras, perfectRounds: extras.perfectRounds + (esPerfecta ? 1 : 0) },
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
    false,
    extras,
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
        {
          seed: action.seed ?? null,
          rngState: action.seed ?? 0,
          daily: action.daily ?? false,
          versus: action.versus ?? false,
        },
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
      let rngState = state.rngState;
      const random: RandomFn =
        state.seed === null
          ? Math.random
          : () => {
              const r = siguienteAleatorio(rngState);
              rngState = r.state;
              return r.value;
            };

      // 1) Mover los patos. Los nuevos escapes se marcan tras resolver las
      // balas en vuelo: la última bala aún puede acertar a un pato volando.
      const escapandoAntes = state.ducks.filter((d) => d.state === 'escaping').length;
      let ducks = state.ducks
        .map((duck) => updateDuck(duck, action.deltaTime, random, state.wind))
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
      let goldenHitsDelta = 0;
      let protectedHitsDelta = 0;
      let dogHitsDelta = 0;
      let streak = state.streak;
      let bestStreak = state.bestStreak;
      for (const bullet of state.bullets) {
        if (!bullet.alive) {
          continue;
        }
        const movida = stepBullet(bullet, action.deltaTime);
        let consumida = false;

        if (dogTrasBalas?.state === 'walking' || dogTrasBalas?.state === 'retrieving') {
          const cruce = planeCrossing(bullet.position, movida.position, WORLD.dogZ);
          if (cruce) {
            const pantalla = project(cruce);
            if (dogContainsPoint(dogTrasBalas, pantalla.x, pantalla.y)) {
              // Alcanzado: se queja («¡AUUU!»), suelta el ave si la llevaba y huye.
              dogTrasBalas = {
                ...dogTrasBalas,
                state: 'yelping' as const,
                stateSince: action.now,
                carryingId: null,
                queueIds: [],
                carriedIds: [],
                hasCaught: false,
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
              dogHitsDelta += 1;
              streak = 0;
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
              streak += 1;
              bestStreak = Math.max(bestStreak, streak);
              const comboBonus = comboBonusForStreak(streak);
              const puntos = abatido.scoreValue + bonus + comboBonus;
              ducks = ducks.map((d) =>
                d.id === abatido.id ? { ...d, state: 'hit' as const, vx: d.vx * 0.2, vy: 0.05 } : d,
              );
              effects = [
                ...effects,
                {
                  id: nextEffectId,
                  x: abatido.x,
                  y: abatido.y,
                  score: puntos,
                  bornAt: action.now,
                  lifeMs: HIT_EFFECT_LIFE_MS,
                  ...(comboBonus > 0 ? { combo: streak } : {}),
                },
              ];
              nextEffectId += 1;
              hitsDelta += 1;
              hitsInRoundDelta += 1;
              if (abatido.golden) {
                goldenHitsDelta += 1;
              }
              scoreDelta += puntos;
              // El perro recoge SIEMPRE el ave abatida: sale a por ella (o se
              // encola tras las que ya esté recogiendo).
              if (!dogTrasBalas) {
                dogTrasBalas = createRetrievingDog(abatido.x, action.now, abatido.id);
              } else {
                dogTrasBalas = enqueueRetrieval(dogTrasBalas, abatido.id, action.now);
              }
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
                protectedHitsDelta += 1;
                streak = 0;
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
          streak = 0;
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
          random,
        );
        ducks.length = 0;
        ducks.push(...spawned.ducks);
        ducksToSpawnRemaining = spawned.restantes;
        huntableInRound += spawned.cazables;
        nextDuckId = spawned.nextDuckId;
      }

      // Perro risueño (Fase 9): aparece de vez en cuando y cruza el suelo.
      // Recogida: TODA ave abatida en el suelo queda registrada; si no hay
      // perro (o pasea), uno sale/esprinta a por ella. El perro persigue el
      // punto de interceptación, atrapa lo que caiga en su boca y se lo
      // lleva fuera de pantalla (sin clampar el ave a los bordes).
      const caidas = ducks.filter((d) => d.state === 'hit' && isHuntableSpecies(d.species));
      let dogProvisional = dogTrasBalas;
      if (caidas.length > 0 && (dogProvisional === null || dogProvisional.state === 'walking')) {
        const objetivoRecogida = caidas.reduce((m, d) => (d.y > m.y ? d : m), caidas[0]);
        dogProvisional =
          dogProvisional === null
            ? createRetrievingDog(objetivoRecogida.x, action.now, objetivoRecogida.id)
            : enqueueRetrieval(dogProvisional, objetivoRecogida.id, action.now);
      }
      if (dogProvisional?.state === 'retrieving') {
        // Auto-encola cualquier ave abatida en el suelo que falte por recoger.
        for (const aveCaida of caidas) {
          dogProvisional = enqueueRetrieval(dogProvisional, aveCaida.id, action.now);
        }
      }
      let objetivoX: number | null = null;
      if (dogProvisional?.state === 'retrieving' && !dogProvisional.hasCaught) {
        const llevadas = dogProvisional.carriedIds ?? [];
        const objetivoActual =
          caidas.find((d) => d.id === dogProvisional?.carryingId) ??
          caidas.find((d) => !llevadas.includes(d.id));
        if (objetivoActual && dogProvisional && objetivoActual.id !== dogProvisional.carryingId) {
          dogProvisional = {
            ...dogProvisional,
            carryingId: objetivoActual.id,
            queueIds: (dogProvisional.queueIds ?? []).filter((id) => id !== objetivoActual.id),
          };
        }
        if (objetivoActual && dogProvisional) {
          objetivoX = interceptX(objetivoActual, dogProvisional.y);
        }
      }
      let dog = dogProvisional
        ? updateDog(dogProvisional, action.deltaTime, action.now, objetivoX)
        : null;
      if (dog?.state === 'retrieving') {
        const perro = dog;
        if (!perro.hasCaught) {
          // Atrapa todo lo que caiga en su boca (pueden ser varias a la vez).
          const enBoca = ducks.filter(
            (d) =>
              d.state === 'hit' &&
              isHuntableSpecies(d.species) &&
              d.y >= perro.y - 0.18 &&
              d.y <= perro.y + 0.06 &&
              Math.abs(d.x - perro.x) <= 0.15,
          );
          if (enBoca.length > 0) {
            const ids = enBoca.map((d) => d.id);
            const carriedIds = [
              ...(perro.carriedIds ?? []),
              ...ids.filter((id) => !(perro.carriedIds ?? []).includes(id)),
            ];
            dog = {
              ...perro,
              hasCaught: true,
              stateSince: action.now,
              carriedIds,
              carryingId: ids.includes(perro.carryingId ?? -1)
                ? perro.carryingId
                : carriedIds[carriedIds.length - 1],
              queueIds: (perro.queueIds ?? []).filter((id) => !carriedIds.includes(id)),
            };
            ducks = ducks.map((d) =>
              ids.includes(d.id) ? { ...d, state: 'carried' as const } : d,
            );
          }
        }
        // Toda ave atrapada sigue en la boca en CADA tick: enseñándola
        // (hasCaught) y también corriendo a por la siguiente de la cola.
        const perroActual = dog;
        if (
          perroActual &&
          (perroActual.hasCaught ||
            (perroActual.carriedIds?.length ?? 0) > 0 ||
            ducks.some((d) => d.state === 'carried'))
        ) {
          const direccion = perroActual.facing ?? (perroActual.vx < 0 ? -1 : 1);
          const orden = [
            ...(perroActual.carriedIds ?? []),
            ...ducks
              .filter(
                (d) => d.state === 'carried' && !(perroActual.carriedIds ?? []).includes(d.id),
              )
              .map((d) => d.id),
          ];
          ducks = ducks.map((d) => {
            if (d.state !== 'carried') {
              return d;
            }
            const i = Math.max(0, orden.indexOf(d.id));
            // Todas agarradas en el MISMO punto de la boca, superpuestas (con
            // un minidesplazamiento cíclico para que se distingan los bordes).
            // El ancla es el hocico: alto en la pose de trote orgulloso
            // (hasCaught) y más bajo/adelantado rastreando la siguiente ave.
            const faseApilado = i % 3;
            const bocaX = perroActual.hasCaught ? 0.08 : 0.095;
            const bocaY = perroActual.hasCaught ? 0.185 : 0.15;
            return {
              ...d,
              // Sin clampar a [0,1]: el ave sale de pantalla con el perro.
              x: perroActual.x + direccion * (bocaX + (faseApilado - 1) * 0.005),
              y: perroActual.y - bocaY - faseApilado * 0.006,
              vx: direccion * 0.2,
              vy: 0,
            };
          });
        }
      }
      if (!dog) {
        ducks = ducks.filter((d) => d.state !== 'carried');
      }
      let proximoPerro = state.nextDogAt;
      if (!dog && state.dog) {
        proximoPerro = nextDogAt(action.now, random);
      } else if (!dog && action.now >= proximoPerro && !tiempoAgotado) {
        dog = createDog(action.now, random);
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
        goldenHits: state.goldenHits + goldenHitsDelta,
        protectedHits: state.protectedHits + protectedHitsDelta,
        dogHits: state.dogHits + dogHitsDelta,
        streak,
        bestStreak,
        rngState,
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
      // Esquiva: las aves evasivas cercanas al tiro salen en dash alejándose
      // de la mira (con cooldown: no re-esquivan mientras dura el dash).
      const ducks = state.ducks.map((duck) => {
        if (!duck.evasive || duck.state !== 'flying' || (duck.dash ?? 0) > 0) {
          return duck;
        }
        const dx = duck.x - action.aim.x;
        const dy = duck.y - action.aim.y;
        if (Math.hypot(dx, dy * 1.5) > 0.22) {
          return duck;
        }
        const len = Math.hypot(dx, dy);
        const ux = len > 0.001 ? dx / len : 0;
        const uy = len > 0.001 ? dy / len : -1;
        const rapidez = Math.max(duck.speed, 0.15) * 1.8;
        return { ...duck, dash: 0.4, vx: ux * rapidez, vy: uy * rapidez };
      });
      return {
        ...state,
        ducks,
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
