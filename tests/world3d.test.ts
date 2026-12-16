import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDuck, duck3DOf, updateDuck, type Duck } from '../src/game/duck.ts';
import {
  claveFechaLima,
  desplazarClave,
  medianocheLima,
  msHastaProximoReto,
  semillaDeClave,
  semillaDelDia,
  varianteReto,
} from '../src/game/seed.ts';
import { musicParamsForRound } from '../src/game/sound.ts';
import {
  createRetrievingDog,
  dogContainsPoint,
  enqueueRetrieval,
  updateDog,
  DOG_RETRIEVE_QUEUE_SHOW_MS,
  DOG_RETRIEVE_SHOW_MS,
  DOG_Y,
} from '../src/game/dog.ts';
import {
  DIFFICULTY_CONFIG,
  evasiveChanceFor,
  GAME_CONFIG,
  getProtectedPenalty,
  isHuntableSpecies,
  pickSpecies,
  setGoldenChanceMultiplier,
  setProtectedPenalty,
  setSpeciesMultipliers,
  SPECIES_RULES,
  SPECIES_SPAWN_WEIGHTS,
  type Species,
} from '../src/game/config.ts';
import {
  ammoForRound,
  comboBonusForStreak,
  ducksForRound,
  windForRound,
  ESCAPED_SCORE_PENALTY,
  gameReducer,
  goldenChanceFor,
  initialGameState,
  requiredHitsForRound,
  type GameState,
} from '../src/game/gameState.ts';
import {
  createBullet,
  findBulletHit,
  planeCrossing,
  segmentSphereT,
  stepBullet,
} from '../src/game/projectiles.ts';
import {
  duckSphere,
  getDuckRadiusScale,
  pointAtZOnRay,
  project,
  rayFromScreen,
  scaleAtZ,
  screenToWorldAtZ,
  setDuckRadiusScale,
  WORLD,
  worldSpeedToScreen,
  type Duck3D,
  type Vec3,
} from '../src/game/world3d.ts';

describe('world3d: proyección y rayo de apuntado', () => {
  it('project ∘ screenToWorldAtZ es la identidad', () => {
    for (const [sx, sy, z] of [
      [0.5, 0.5, 0],
      [0.3, 0.7, 10],
      [0.9, 0.1, 20],
      [0.05, 0.95, 3],
    ] as const) {
      const p = screenToWorldAtZ(sx, sy, z);
      const s = project(p);
      assert.ok(Math.abs(s.x - sx) < 1e-9, `x ${s.x} vs ${sx}`);
      assert.ok(Math.abs(s.y - sy) < 1e-9, `y ${s.y} vs ${sy}`);
    }
  });

  it('el rayo por el centro apunta en +Z desde la cámara', () => {
    const ray = rayFromScreen(0.5, 0.5);
    assert.deepEqual(ray.origin, { x: 0, y: 0, z: WORLD.cameraZ });
    assert.ok(Math.abs(ray.direction.x) < 1e-12);
    assert.ok(Math.abs(ray.direction.y) < 1e-12);
    assert.ok(Math.abs(ray.direction.z - 1) < 1e-12);
  });

  it('el rayo a una esquina es unitario y apunta en su cuadrante', () => {
    const ray = rayFromScreen(1, 0); // arriba a la derecha en pantalla
    const len = Math.hypot(ray.direction.x, ray.direction.y, ray.direction.z);
    assert.ok(Math.abs(len - 1) < 1e-12);
    assert.ok(ray.direction.x > 0 && ray.direction.y > 0 && ray.direction.z > 0);
  });

  it('el punto del rayo en Z=0 coincide con screenToWorldAtZ (P0)', () => {
    const ray = rayFromScreen(0.25, 0.75);
    const a = pointAtZOnRay(ray, 0);
    const b = screenToWorldAtZ(0.25, 0.75, 0);
    assert.ok(Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9 && a.z === 0);
  });

  it('la esfera del pato se ve en su posición 2D con radio razonable', () => {
    const duck: Duck3D = { id: 1, x: 0.5, y: 0.35, z: 10, radius: WORLD.duckRadius };
    const esfera = duckSphere(duck);
    const centro = project(esfera.center);
    assert.ok(Math.abs(centro.x - duck.x) < 1e-9 && Math.abs(centro.y - duck.y) < 1e-9);
    const borde = project({ ...esfera.center, x: esfera.center.x + esfera.radius });
    const radioPantalla = borde.x - centro.x;
    assert.ok(radioPantalla > 0.04 && radioPantalla < 0.065, `radio=${radioPantalla}`);
  });
});

describe('projectiles: vuelo y barrido anti-tunnelling', () => {
  it('la bala nace en Z=0 con offset de pistola y sale hacia +Z a 60 u/s', () => {
    const central = createBullet(1, { x: 0.5, y: 0.5 });
    assert.deepEqual(central.position, {
      x: WORLD.gunOffset.x,
      y: WORLD.gunOffset.y,
      z: 0,
    });
    assert.ok(Math.abs(central.velocity.z - WORLD.bulletSpeed) < 1e-9);
    assert.equal(central.radius, WORLD.bulletRadius);
    assert.equal(central.alive, true);
    assert.equal(central.trailPoints.length, 1);

    const esquina = createBullet(2, { x: 0.9, y: 0.2 });
    const rapidez = Math.hypot(esquina.velocity.x, esquina.velocity.y, esquina.velocity.z);
    assert.ok(Math.abs(rapidez - WORLD.bulletSpeed) < 1e-9);
    assert.equal(esquina.position.z, WORLD.shotPlaneZ);
  });

  it('la bala cruza la pantalla convergiendo hacia la mira (no explota en la mano)', () => {
    const aim = { x: 0.5, y: 0.35 };
    let bala = createBullet(1, aim);
    const alNacer = project(bala.position);
    // Nace desplazada: abajo-derecha de la mira, dentro de la pantalla.
    assert.ok(alNacer.y > aim.y, `y=${alNacer.y} debería estar bajo la mira ${aim.y}`);
    assert.ok(alNacer.x > aim.x, `x=${alNacer.x} debería estar a la derecha de la mira`);
    for (let i = 0; i < 10; i++) {
      bala = stepBullet(bala, 1 / 60);
    }
    const avanzada = project(bala.position);
    const distNace = Math.hypot(alNacer.x - aim.x, alNacer.y - aim.y);
    const distAvanza = Math.hypot(avanzada.x - aim.x, avanzada.y - aim.y);
    assert.ok(distAvanza < distNace / 3, `de ${distNace} a ${distAvanza} (debería converger)`);
  });

  it('con muzzle: la bala nace EN la yema y cruza la mira en aimConvergeZ', () => {
    const aim = { x: 0.7, y: 0.4 };
    const muzzle = { x: 0.5, y: 0.6 };
    const bala = createBullet(1, aim, { muzzle });
    const alNacer = project(bala.position);
    assert.ok(Math.abs(alNacer.x - muzzle.x) < 1e-9 && Math.abs(alNacer.y - muzzle.y) < 1e-9);
    assert.equal(bala.position.z, WORLD.shotPlaneZ);
    const rapidez = Math.hypot(bala.velocity.x, bala.velocity.y, bala.velocity.z);
    assert.ok(Math.abs(rapidez - WORLD.bulletSpeed) < 1e-9);
    // En aimConvergeZ la bala está exactamente sobre la mira…
    const t = (WORLD.aimConvergeZ - bala.position.z) / bala.velocity.z;
    const enConvergencia: Vec3 = {
      x: bala.position.x + bala.velocity.x * t,
      y: bala.position.y + bala.velocity.y * t,
      z: WORLD.aimConvergeZ,
    };
    const enPantalla = project(enConvergencia);
    assert.ok(Math.abs(enPantalla.x - aim.x) < 1e-6 && Math.abs(enPantalla.y - aim.y) < 1e-6);
    // …y en pantalla salió de la yema (abajo-izquierda de la mira).
    assert.ok(alNacer.x < aim.x && alNacer.y > aim.y);
  });

  it('stepBullet avanza, guarda estela (máx 12) y muere en Z=25', () => {
    let bala = createBullet(1, { x: 0.5, y: 0.5 });
    bala = stepBullet(bala, 0.1);
    assert.ok(Math.abs(bala.position.z - 6) < 1e-9);
    assert.equal(bala.alive, true);

    for (let i = 0; i < 30; i++) {
      bala = stepBullet(bala, 0.01);
    }
    assert.ok(bala.trailPoints.length <= WORLD.trailMaxPoints);

    for (let i = 0; i < 20 && bala.alive; i++) {
      bala = stepBullet(bala, 0.1);
    }
    assert.equal(bala.alive, false);
    assert.ok(bala.position.z >= WORLD.endZ);
  });

  it('el segmento que salta sobre la esfera también impacta (sin tunnelling)', () => {
    const a: Vec3 = { x: 0, y: 0, z: 0 };
    const b: Vec3 = { x: 0, y: 0, z: 10 };
    const esfera = { center: { x: 0, y: 0, z: 5 }, radius: 1 };
    const t = segmentSphereT(a, b, esfera);
    assert.ok(t !== null && Math.abs(t - 0.4) < 1e-9, `t=${t}`);
    // Desplazada en X: no toca.
    assert.equal(segmentSphereT(a, b, { center: { x: 5, y: 0, z: 5 }, radius: 1 }), null);
  });

  it('planeCrossing interpola el cruce del plano del perro', () => {
    const cruce = planeCrossing({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, WORLD.dogZ);
    assert.deepEqual(cruce, { x: 0, y: 0, z: WORLD.dogZ });
    assert.equal(planeCrossing({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 2 }, WORLD.dogZ), null);
  });
});

describe('escena sintética: 1 pato y 1 bala', () => {
  const pato: Duck3D = { id: 7, x: 0.5, y: 0.35, z: 10, radius: WORLD.duckRadius };

  function simular(aim: { x: number; y: number }): { hitId: number | null; pasos: number } {
    let bala = createBullet(1, aim);
    for (let paso = 1; paso <= 240; paso++) {
      const desde = bala.position;
      bala = stepBullet(bala, 1 / 60);
      const impacto = findBulletHit(desde, bala, [pato]);
      if (impacto) {
        return { hitId: impacto.duckId, pasos: paso };
      }
      if (!bala.alive) {
        return { hitId: null, pasos: paso };
      }
    }
    return { hitId: null, pasos: 240 };
  }

  it('apuntar al pato lo impacta antes de llegar al final del mundo', () => {
    const { hitId, pasos } = simular({ x: 0.5, y: 0.35 });
    assert.equal(hitId, 7);
    assert.ok(pasos < 60, `impacto en el paso ${pasos} (debería ser < 1 s)`);
  });

  it('apuntar lejos falla y la bala muere en Z=25', () => {
    const { hitId } = simular({ x: 0.5, y: 0.8 });
    assert.equal(hitId, null);
  });
});

describe('createDuck con profundidad', () => {
  it('spawnea entre Z=8 y Z=17 con deriva acotada', () => {
    for (let i = 0; i < 50; i++) {
      const duck = createDuck(i + 1, 0);
      assert.ok(duck.z >= WORLD.duckSpawnZMin && duck.z <= WORLD.duckSpawnZMax, `z=${duck.z}`);
      assert.ok(Math.abs(duck.vz) <= 0.8);
      assert.equal(duck3DOf(duck).radius, WORLD.duckRadius);
    }
  });

  it('aparece también por los costados, no solo desde el centro-abajo', () => {
    const desdeIzquierda = createDuck(1, 0, { spawnSide: 'left' });
    assert.ok(desdeIzquierda.x < 0, `x=${desdeIzquierda.x}`);
    assert.ok(desdeIzquierda.vx > 0, 'entra volando hacia dentro');
    const desdeDerecha = createDuck(2, 0, { spawnSide: 'right' });
    assert.ok(desdeDerecha.x > 1, `x=${desdeDerecha.x}`);
    assert.ok(desdeDerecha.vx < 0, 'entra volando hacia dentro');
    const desdeAbajo = createDuck(3, 0, { spawnSide: 'bottom' });
    assert.ok(desdeAbajo.y > 0.55, `y=${desdeAbajo.y}`);
    assert.ok(desdeAbajo.vy < 0, 'emerge ascendiendo');

    let laterales = 0;
    let desdeAbajoCount = 0;
    for (let i = 0; i < 90; i++) {
      const duck = createDuck(i + 1, 0);
      if (duck.x < 0 || duck.x > 1) laterales += 1;
      if (duck.y > 0.55) desdeAbajoCount += 1;
    }
    assert.ok(laterales > 20, `costados en la muestra: ${laterales}/90`);
    assert.ok(desdeAbajoCount > 10, `desde abajo en la muestra: ${desdeAbajoCount}/90`);
  });

  it('el de un costado entra sin saltos y acaba dentro de la pantalla', () => {
    let duck: Duck | null = createDuck(1, 0, { spawnSide: 'left', z: 12 });
    const xInicial = duck.x;
    duck = updateDuck(duck, 1 / 60);
    assert.ok(duck !== null);
    // Sin clamp instantáneo al borde: avanza desde fuera de pantalla.
    assert.ok(duck.x > xInicial && duck.x < 0.05, `x tras 1 paso=${duck.x}`);
    for (let i = 0; i < 300 && duck; i++) {
      duck = updateDuck(duck, 1 / 60);
    }
    assert.ok(duck !== null, 'sigue volando tras 5 s');
    assert.ok(duck.x > 0.05 && duck.x < 0.95, `x a los 5 s=${duck.x}`);
    assert.ok(duck.y > 0.05 && duck.y < 0.7, `y a los 5 s=${duck.y}`);
    assert.ok(Number.isFinite(duck.wobblePhase));
  });

  it('la velocidad en pantalla crece al acercarse (perspectiva por Z)', () => {
    const base = createDuck(1, 0, { z: 17 });
    const lejos = updateDuck({ ...base, vx: base.speed, vy: 0 }, 1 / 60);
    const cerca = updateDuck({ ...base, z: 8, vx: base.speed, vy: 0 }, 1 / 60);
    assert.ok(lejos !== null && cerca !== null);
    const vLejos = Math.hypot(lejos.vx, lejos.vy);
    const vCerca = Math.hypot(cerca.vx, cerca.vy);
    assert.ok(vCerca > vLejos * 1.8, `vCerca=${vCerca} vLejos=${vLejos}`);
  });

  it('especies: solo pato y paloma son abatibles; las protegidas valen 0', () => {
    for (const species of Object.keys(SPECIES_RULES) as Species[]) {
      const abatible = species === 'pato' || species === 'paloma';
      assert.equal(isHuntableSpecies(species), abatible, species);
      assert.equal(SPECIES_RULES[species].protected, !abatible, species);
      const duck = createDuck(1, 0, { species });
      assert.equal(duck.species, species);
      assert.equal(duck.scoreValue, abatible ? GAME_CONFIG.pointsPerDuck : 0, species);
    }
    // El dorado es siempre un pato abatible.
    const dorado = createDuck(2, 0, { golden: true });
    assert.equal(dorado.species, 'pato');
    assert.equal(dorado.scoreValue, GAME_CONFIG.pointsPerDuck * GAME_CONFIG.goldenScoreMultiplier);
  });

  it('pickSpecies respeta los pesos de config (determinista con random inyectado)', () => {
    assert.equal(
      pickSpecies(() => 0),
      'pato',
    );
    assert.equal(
      pickSpecies(() => 0.645),
      'condor',
    );
    assert.equal(
      pickSpecies(() => 0.999),
      'colibri',
    );
    // Las abatibles son la inmensa mayoría de apariciones (≥90 % del peso).
    const total = Object.values(SPECIES_SPAWN_WEIGHTS).reduce((acc, w) => acc + w, 0);
    const cazables = (Object.entries(SPECIES_SPAWN_WEIGHTS) as Array<[Species, number]>)
      .filter(([species]) => isHuntableSpecies(species))
      .reduce((acc, [, w]) => acc + w, 0);
    assert.ok(cazables / total >= 0.9, `peso cazable=${cazables}/${total}`);
  });

  it('los ajustes en caliente alteran frecuencias, dorado y penalización (y se pueden resetear)', () => {
    setSpeciesMultipliers({ pato: 0, paloma: 0, condor: 10 });
    assert.equal(
      pickSpecies(() => 0),
      'condor',
    );
    setSpeciesMultipliers(null);
    assert.equal(
      pickSpecies(() => 0),
      'pato',
    );

    const base = DIFFICULTY_CONFIG.normal.goldenChance;
    setGoldenChanceMultiplier(2);
    assert.equal(goldenChanceFor('normal'), Math.min(1, base * 2));
    setGoldenChanceMultiplier(1);
    assert.equal(goldenChanceFor('normal'), base);

    setProtectedPenalty(350);
    assert.equal(getProtectedPenalty(), 350);
    setProtectedPenalty(GAME_CONFIG.protectedPenalty);
    assert.equal(getProtectedPenalty(), GAME_CONFIG.protectedPenalty);
  });
});

describe('integración con el reducer: la bala impacta al llegar', () => {
  function estadoConPato(): { estado: GameState; base: number } {
    const base = performance.now();
    const iniciado = gameReducer(initialGameState, { type: 'START_GAME' });
    const duck = iniciado.ducks[0];
    const fijo: Duck = {
      ...duck,
      x: 0.5,
      y: 0.35,
      vx: 0,
      vy: 0,
      z: 10,
      vz: 0,
      golden: false,
      species: 'pato',
      scoreValue: GAME_CONFIG.pointsPerDuck,
      spawnTime: base,
    };
    return { estado: { ...iniciado, ducks: [fijo] }, base };
  }

  function avanzar(estado: GameState, base: number, pasos: number): GameState {
    let actual = estado;
    for (let i = 1; i <= pasos; i++) {
      actual = gameReducer(actual, {
        type: 'TICK',
        deltaTime: 1 / 60,
        now: base + (i * 1000) / 60,
      });
    }
    return actual;
  }

  it('SHOOT gasta munición y spawnea la bala; el impacto suma al llegar', () => {
    const { estado, base } = estadoConPato();
    const ammoAntes = estado.ammoPerRound;
    const disparado = gameReducer(estado, {
      type: 'SHOOT',
      aim: { x: 0.5, y: 0.35 },
      now: base,
    });
    assert.equal(disparado.ammoPerRound, ammoAntes - 1);
    assert.equal(disparado.bullets.length, 1);
    assert.equal(disparado.hits, 0);

    let actual = disparado;
    for (let i = 1; i <= 120 && actual.hits === 0; i++) {
      actual = gameReducer(actual, {
        type: 'TICK',
        deltaTime: 1 / 60,
        now: base + (i * 1000) / 60,
      });
    }
    assert.equal(actual.hits, 1);
    assert.ok(actual.score > 0);
    assert.equal(actual.bullets.length, 0);
    const abatido = actual.ducks.find((d) => d.state === 'hit');
    assert.ok(abatido);
  });

  it('fallar el tiro cuenta el fallo cuando la bala muere al fondo', () => {
    const { estado, base } = estadoConPato();
    const disparado = gameReducer(estado, {
      type: 'SHOOT',
      aim: { x: 0.5, y: 0.9 },
      now: base,
    });
    const actual = avanzar(disparado, base, 120);
    assert.equal(actual.hits, 0);
    assert.equal(actual.misses, 1);
    assert.equal(actual.bullets.length, 0);
  });
});

describe('reglas Fase 6B: config centralizada', () => {
  it('patos por ronda: 5 + 1 cada 2 rondas, tope 10', () => {
    assert.equal(ducksForRound(1), 5);
    assert.equal(ducksForRound(2), 5);
    assert.equal(ducksForRound(3), 6);
    assert.equal(ducksForRound(7), 8);
    assert.equal(ducksForRound(20), 10);
    assert.equal(ducksForRound(20, 'hard'), 10);
  });

  it('cupo y munición por dificultad: normal suave (50 %, 4 balas/ave)', () => {
    assert.equal(requiredHitsForRound(5), 3);
    assert.equal(requiredHitsForRound(10), 5);
    assert.equal(requiredHitsForRound(6, 'hard'), 4);
    assert.equal(ammoForRound(5), 20);
    assert.equal(ammoForRound(5, 'hard'), 10);
    assert.equal(GAME_CONFIG.escapedPenalty, 0);
    assert.equal(ESCAPED_SCORE_PENALTY, 0);
    assert.equal(GAME_CONFIG.pointsPerDuck, 100);
    assert.equal(GAME_CONFIG.firstShotBonus, 50);
  });

  it('la perspectiva no deforma las proporciones: escala capada [0,62, 1,18]', () => {
    assert.ok(scaleAtZ(5) <= 1.18, `cerca no crece de más (${scaleAtZ(5)})`);
    assert.ok(scaleAtZ(3) <= 1.18);
    assert.ok(scaleAtZ(20) >= 0.62, `lejos no se encoge de más (${scaleAtZ(20)})`);
    assert.ok(Math.abs(scaleAtZ(10) - 1) < 1e-9, 'en la referencia Z=10, escala 1');
  });

  it('la música sube de tempo y capas con la ronda (dificultad sonora)', () => {
    const r1 = musicParamsForRound(1);
    const r3 = musicParamsForRound(3);
    const r6 = musicParamsForRound(6);
    const r30 = musicParamsForRound(30);
    assert.ok(r3.bpm > r1.bpm, `bpm ${r1.bpm} → ${r3.bpm}`);
    assert.ok(r6.nivel > r1.nivel && r30.nivel > r6.nivel, 'más capas al avanzar');
    assert.ok(r30.bpm <= 168, 'tempo capado');
    assert.ok(r30.nivel <= 4, 'capas capadas');
    assert.deepEqual(musicParamsForRound(0), musicParamsForRound(1), 'ronda 0 tratada como 1');
  });

  it('la velocidad del pato nunca supera el tope de la dificultad', () => {
    const cfg = DIFFICULTY_CONFIG.normal;
    for (let i = 0; i < 60; i++) {
      const duck = createDuck(i + 1, 0, { round: 50, difficulty: 'normal' });
      const topePantalla = worldSpeedToScreen(cfg.speedCapWorld, duck.z);
      assert.ok(duck.speed <= topePantalla * 1.000001, `speed=${duck.speed} tope=${topePantalla}`);
    }
  });
});

describe('reglas Fase 6B: bonus y cierre de ronda', () => {
  function estadoConPatoFijo(): { estado: GameState; base: number } {
    const base = performance.now();
    const iniciado = gameReducer(initialGameState, { type: 'START_GAME' });
    const fijo: Duck = {
      ...iniciado.ducks[0],
      x: 0.5,
      y: 0.35,
      vx: 0,
      vy: 0,
      z: 10,
      vz: 0,
      golden: false,
      species: 'pato',
      scoreValue: GAME_CONFIG.pointsPerDuck,
      speed: 0,
      spawnTime: base,
    };
    return {
      estado: {
        ...iniciado,
        ducks: [fijo],
        ducksToSpawnRemaining: 0,
        huntableInRound: 1,
        nextDogAt: base + 1e9,
      },
      base,
    };
  }

  function avanzarHasta(
    estado: GameState,
    base: number,
    condicion: (e: GameState) => boolean,
    maxPasos = 240,
  ): GameState {
    let actual = estado;
    for (let i = 1; i <= maxPasos && !condicion(actual); i++) {
      actual = gameReducer(actual, {
        type: 'TICK',
        deltaTime: 1 / 60,
        now: base + (i * 1000) / 60,
      });
    }
    return actual;
  }

  it('primer disparo de la ronda que acierta suma 100 + 50 de bonus', () => {
    const { estado, base } = estadoConPatoFijo();
    const disparado = gameReducer(estado, {
      type: 'SHOOT',
      aim: { x: 0.5, y: 0.35 },
      now: base,
    });
    assert.equal(disparado.bullets[0]?.firstOfRound, true);
    assert.equal(disparado.shotsInRound, 1);
    const actual = avanzarHasta(disparado, base, (e) => e.hits === 1);
    assert.equal(actual.hits, 1);
    assert.equal(actual.score, 150);
  });

  it('si el primer disparo falla, el segundo acierto no lleva bonus', () => {
    const { estado, base } = estadoConPatoFijo();
    const fallado = gameReducer(estado, { type: 'SHOOT', aim: { x: 0.5, y: 0.9 }, now: base });
    const trasFallo = avanzarHasta(fallado, base, (e) => e.misses === 1 && e.bullets.length === 0);
    assert.equal(trasFallo.misses, 1);
    assert.equal(trasFallo.shotsInRound, 1);

    const base2 = base + 5000;
    const segundo = gameReducer(trasFallo, { type: 'SHOOT', aim: { x: 0.5, y: 0.35 }, now: base2 });
    assert.equal(segundo.bullets[0]?.firstOfRound, false);
    const actual = avanzarHasta(segundo, base2, (e) => e.hits === 1);
    assert.equal(actual.hits, 1);
    assert.equal(actual.score, 100);
  });

  it('escapado sin penalización: al cerrar la ronda solo cuenta el umbral del 60 %', () => {
    const base = performance.now();
    const iniciado = gameReducer(initialGameState, { type: 'START_GAME' });
    const escapando: Duck = {
      ...iniciado.ducks[0],
      state: 'escaping',
      y: -0.09,
      vy: -1,
      spawnTime: base,
    };
    const estado: GameState = {
      ...iniciado,
      ducks: [escapando],
      bullets: [],
      effects: [],
      dog: null,
      nextDogAt: base + 1e9,
      ducksToSpawnRemaining: 0,
      ducksInRound: 5,
      requiredHits: 3,
      huntableInRound: 5,
      hitsInRound: 2,
      escapedInRound: 2,
      shotsInRound: 7,
      score: 200,
      lives: 3,
    };
    const actual = gameReducer(estado, { type: 'TICK', deltaTime: 1 / 60, now: base + 16 });
    // 2/5 < 60 %: pierde una vida, repite la ronda 1 y los puntos no bajan.
    assert.equal(actual.lives, 2);
    assert.equal(actual.round, 1);
    assert.equal(actual.score, 200);
    assert.equal(actual.shotsInRound, 0);
    // La nueva ronda fija su cupo según las abatibles que aparezcan.
    assert.equal(actual.requiredHits, requiredHitsForRound(actual.huntableInRound));
  });

  it('alcanzar el 60 % avanza de ronda sin perder vida', () => {
    const base = performance.now();
    const iniciado = gameReducer(initialGameState, { type: 'START_GAME' });
    const estado: GameState = {
      ...iniciado,
      ducks: [],
      bullets: [],
      effects: [],
      dog: null,
      nextDogAt: base + 1e9,
      ducksToSpawnRemaining: 0,
      ducksInRound: 5,
      requiredHits: 3,
      huntableInRound: 5,
      hitsInRound: 3,
      shotsInRound: 9,
      score: 200,
      lives: 2,
    };
    const actual = gameReducer(estado, { type: 'TICK', deltaTime: 1 / 60, now: base + 16 });
    assert.equal(actual.round, 2);
    assert.equal(actual.lives, 2);
    assert.equal(actual.score, 200);
    assert.equal(actual.shotsInRound, 0);
    assert.equal(actual.ammoPerRound, ammoForRound(ducksForRound(2)));
  });

  it('sin balas ni balas en vuelo la ronda se cierra en el acto, aunque queden patos por spawnear', () => {
    const { estado, base } = estadoConPatoFijo();
    // Última bala de la ronda y patos aún por aparecer.
    const conUnaBala: GameState = { ...estado, ammoPerRound: 1, ducksToSpawnRemaining: 4 };
    const disparado = gameReducer(conUnaBala, {
      type: 'SHOOT',
      aim: { x: 0.5, y: 0.9 },
      now: base,
    });
    assert.equal(disparado.ammoPerRound, 0);
    assert.equal(disparado.bullets.length, 1);

    // Mientras la bala vuela la ronda sigue abierta (puede acertar).
    const enVuelo = gameReducer(disparado, { type: 'TICK', deltaTime: 1 / 60, now: base + 16 });
    assert.equal(enVuelo.bullets.length, 1);
    assert.equal(enVuelo.lives, 3);
    assert.equal(enVuelo.shotsInRound, 1);

    // Al morir la bala se evalúa la ronda: 0 aciertos < 3 exigidos → −1 vida,
    // misma ronda con la munición repuesta, sin esperar al temporizador.
    const actual = avanzarHasta(disparado, base, (e) => e.shotsInRound === 0);
    assert.equal(actual.misses, 1);
    assert.equal(actual.lives, 2);
    assert.equal(actual.round, 1);
    assert.equal(actual.shotsInRound, 0);
    assert.equal(actual.ammoPerRound, ammoForRound(ducksForRound(1)));
  });

  it('la paloma sí es abatible y suma como un pato', () => {
    const { estado, base } = estadoConPatoFijo();
    const ave = estado.ducks[0];
    const conPaloma: GameState = {
      ...estado,
      ducks: [{ ...ave, species: 'paloma', scoreValue: GAME_CONFIG.pointsPerDuck }],
      huntableInRound: 1,
      requiredHits: 1,
      ducksToSpawnRemaining: 4,
    };
    const disparado = gameReducer(conPaloma, {
      type: 'SHOOT',
      aim: { x: 0.5, y: 0.35 },
      now: base,
    });
    const actual = avanzarHasta(disparado, base, (e) => e.hits === 1);
    assert.equal(actual.hits, 1);
    assert.equal(actual.score, 150);
  });

  it('alcanzar una protegida no la mata: huye con penalización y cuenta fallo', () => {
    const { estado, base } = estadoConPatoFijo();
    const ave = estado.ducks[0];
    const conCuervo: GameState = {
      ...estado,
      ducks: [{ ...ave, species: 'cuervo', scoreValue: 0 }],
      huntableInRound: 1,
      requiredHits: 1,
      ducksToSpawnRemaining: 4,
      score: 500,
    };
    const disparado = gameReducer(conCuervo, {
      type: 'SHOOT',
      aim: { x: 0.5, y: 0.35 },
      now: base,
    });
    const actual = avanzarHasta(disparado, base, (e) => e.misses === 1 && e.bullets.length === 0);
    assert.equal(actual.hits, 0);
    assert.equal(actual.misses, 1);
    assert.equal(actual.score, 500 - GAME_CONFIG.protectedPenalty);
    const cuervo = actual.ducks.find((d) => d.species === 'cuervo');
    assert.ok(cuervo, 'el cuervo sigue en escena');
    assert.equal(cuervo.state, 'escaping');
    assert.ok(actual.effects.some((e) => e.score === -GAME_CONFIG.protectedPenalty));
  });

  it('el perro recoge el ave abatida: la atrapa al caer, la muestra y se la lleva', () => {
    const base = 1000;
    const esperando = createRetrievingDog(0.5, base, 7);
    assert.equal(esperando.state, 'retrieving');
    assert.equal(esperando.hasCaught, false);
    const sigue = updateDog(esperando, 1 / 60, base + 16);
    assert.ok(sigue !== null);
    assert.equal(sigue.x, 0.5);
    assert.equal(sigue.hasCaught, false);

    const atrapada = { ...esperando, hasCaught: true, stateSince: base };
    const mostrando = updateDog(atrapada, 1 / 60, base + DOG_RETRIEVE_SHOW_MS - 1);
    assert.ok(mostrando !== null);
    assert.equal(mostrando.vx, 0);

    const saliendo = updateDog(atrapada, 1 / 60, base + DOG_RETRIEVE_SHOW_MS + 1);
    assert.ok(saliendo !== null);
    assert.notEqual(saliendo.vx, 0);

    let perro = saliendo;
    let now = base + DOG_RETRIEVE_SHOW_MS + 17;
    for (let i = 0; i < 400 && perro; i++) {
      perro = updateDog(perro, 0.05, (now += 50));
    }
    assert.equal(perro, null, 'sale de pantalla llevándose el ave');
  });

  it('integración: el ave abatida cae en la boca del perro y desaparece con él', () => {
    const { estado, base } = estadoConPatoFijo();
    const ave = estado.ducks[0];
    const conPerro: GameState = {
      ...estado,
      dog: createRetrievingDog(ave.x, base, ave.id),
      ducksToSpawnRemaining: 4,
    };
    const disparado = gameReducer(conPerro, { type: 'SHOOT', aim: { x: 0.5, y: 0.35 }, now: base });
    const cazada = avanzarHasta(disparado, base, (e) => e.dog?.hasCaught === true);
    assert.equal(cazada.dog?.state, 'retrieving');
    const llevada = cazada.ducks.find((d) => d.id === ave.id);
    assert.ok(llevada, 'el ave sigue en escena, llevada');
    assert.equal(llevada.state, 'carried');
    assert.ok(Math.abs(llevada.x - (cazada.dog?.x ?? 0)) < 0.12);

    const ido = avanzarHasta(
      cazada,
      base + 5000,
      (e) => e.dog === null && !e.ducks.some((d) => d.state === 'carried'),
    );
    assert.equal(ido.dog, null);
    assert.ok(!ido.ducks.some((d) => d.state === 'carried'));
  });

  it('toda ave abatida hace salir al perro a recogerla (sin azar)', () => {
    const { estado, base } = estadoConPatoFijo();
    const ave = estado.ducks[0];
    const disparado = gameReducer(estado, {
      type: 'SHOOT',
      aim: { x: 0.5, y: 0.35 },
      now: base,
    });
    const conPerro = avanzarHasta(disparado, base, (e) => e.hits === 1);
    assert.equal(conPerro.hits, 1);
    assert.equal(conPerro.dog?.state, 'retrieving');
    assert.equal(conPerro.dog?.carryingId, ave.id);
  });

  it('disparar al perro mientras recoge también le alcanza: se queja, suelta el ave y huye', () => {
    const { estado, base } = estadoConPatoFijo();
    const conPerro: GameState = {
      ...estado,
      score: 500,
      dog: { ...createRetrievingDog(0.5, base, 7), hasCaught: true, carriedIds: [7] },
    };
    const disparado = gameReducer(conPerro, {
      type: 'SHOOT',
      aim: { x: 0.5, y: 0.88 },
      muzzle: { x: 0.5, y: 0.88 },
      now: base,
    });
    const alcanzado = avanzarHasta(disparado, base, (e) => e.dogHits === 1);
    assert.equal(alcanzado.dogHits, 1);
    assert.equal(alcanzado.dog?.state, 'yelping');
    assert.equal(alcanzado.dog?.carryingId, null);
    assert.deepEqual(alcanzado.dog?.carriedIds, []);
    assert.equal(alcanzado.score, 500 - GAME_CONFIG.dogPenalty);
    const huyendo = avanzarHasta(alcanzado, base + 1000, (e) => e.dog?.state === 'fleeing');
    assert.equal(huyendo.dog?.state, 'fleeing');
  });

  it('con la mano desplazada, la mira sobre el perro también le alcanza (convergencia Z=10)', () => {
    const { estado, base } = estadoConPatoFijo();
    const conPerro: GameState = {
      ...estado,
      dog: {
        ...createRetrievingDog(0.3, base, 7),
        state: 'walking' as const,
        vx: 0,
        carryingId: null,
        queueIds: [],
        carriedIds: [],
        hasCaught: false,
      },
    };
    // Cámara: la yema está lejos a la derecha; la mira, sobre el perro (0.3, 0.88).
    const disparado = gameReducer(conPerro, {
      type: 'SHOOT',
      aim: { x: 0.3, y: 0.88 },
      muzzle: { x: 0.85, y: 0.9 },
      now: base,
    });
    const alcanzado = avanzarHasta(disparado, base, (e) => e.dogHits === 1);
    assert.equal(alcanzado.dogHits, 1);
    assert.equal(alcanzado.dog?.state, 'yelping');
  });

  it('el perro esprinta hacia el ave con aceleración y frena al llegar', () => {
    let perro = createRetrievingDog(0.2, 0, 7);
    let now = 0;
    let velocidadMaxima = 0;
    for (let i = 0; i < 90; i++) {
      const siguiente = updateDog(perro, 1 / 60, (now += 16), 0.8);
      assert.ok(siguiente !== null);
      perro = siguiente;
      velocidadMaxima = Math.max(velocidadMaxima, perro.vx);
    }
    assert.ok(velocidadMaxima > 0.4, 'alcanza velocidad de sprint');
    assert.ok(Math.abs(perro.x - 0.8) < 0.05, `llega al objetivo (x=${perro.x})`);
    assert.ok(Math.abs(perro.vx) < 0.2, 'frena al plantarse');
    assert.equal(perro.facing, 1);
  });

  it('con aves en cola, tras enseñar la primera va a por la siguiente', () => {
    const base = 1000;
    let perro = createRetrievingDog(0.5, base, 7);
    perro = enqueueRetrieval(perro, 9, base);
    assert.deepEqual(perro.queueIds, [9]);
    perro = enqueueRetrieval(perro, 9, base);
    assert.deepEqual(perro.queueIds, [9], 'sin duplicados');
    const atrapada = { ...perro, hasCaught: true, stateSince: base, carriedIds: [7] };
    const siguiente = updateDog(atrapada, 1 / 60, base + DOG_RETRIEVE_QUEUE_SHOW_MS + 1);
    assert.ok(siguiente !== null);
    assert.equal(siguiente.hasCaught, false);
    assert.equal(siguiente.carryingId, 9);
    assert.deepEqual(siguiente.carriedIds, [7], 'la primera sigue en la boca');
  });

  it('recoge TODAS las aves caídas y se las lleva fuera de pantalla con él', () => {
    const { estado, base } = estadoConPatoFijo();
    const ave = estado.ducks[0];
    const primera: Duck = {
      ...ave,
      x: 0.3,
      y: 0.9,
      vx: 0,
      vy: 0,
      state: 'hit',
    };
    const segunda: Duck = { ...ave, id: ave.id + 100, x: 0.7, state: 'hit' };
    const conPerro: GameState = {
      ...estado,
      ducks: [primera, segunda],
      huntableInRound: 2,
      dog: createRetrievingDog(0.3, base, primera.id),
    };
    let actual = conPerro;
    let vioAmbasLlevadas = false;
    let vioAveFueraConPerro = false;
    let vioPrimeraEnBocaYendoPorSegunda = false;
    let vioAvesSuperpuestasEnBoca = false;
    for (let i = 1; i <= 600; i++) {
      actual = gameReducer(actual, {
        type: 'TICK',
        deltaTime: 1 / 60,
        now: base + (i * 1000) / 60,
      });
      const llevadas = actual.ducks.filter((d) => d.state === 'carried').map((d) => d.id);
      if (llevadas.includes(primera.id) && llevadas.includes(segunda.id)) {
        vioAmbasLlevadas = true;
        const ave1 = actual.ducks.find((d) => d.id === primera.id);
        const ave2 = actual.ducks.find((d) => d.id === segunda.id);
        if (ave1 && ave2 && Math.abs(ave1.x - ave2.x) < 0.02 && Math.abs(ave1.y - ave2.y) < 0.02) {
          vioAvesSuperpuestasEnBoca = true;
        }
      }
      if (
        actual.dog?.state === 'retrieving' &&
        !actual.dog.hasCaught &&
        (actual.dog.carriedIds ?? []).includes(primera.id) &&
        actual.dog.x > 0.42
      ) {
        const avePrimera = actual.ducks.find((d) => d.id === primera.id);
        if (avePrimera?.state === 'carried' && Math.abs(avePrimera.x - actual.dog.x) < 0.12) {
          vioPrimeraEnBocaYendoPorSegunda = true;
        }
      }
      if (actual.dog !== null && actual.ducks.some((d) => d.state === 'carried' && d.x > 1)) {
        vioAveFueraConPerro = true;
      }
      if (
        actual.dog === null &&
        !actual.ducks.some((d) => d.id === primera.id || d.id === segunda.id)
      ) {
        break;
      }
    }
    assert.ok(vioAmbasLlevadas, 'llevó las dos aves en la boca');
    assert.ok(
      vioAvesSuperpuestasEnBoca,
      'las aves van superpuestas en el mismo punto de la boca, sin acumularse',
    );
    assert.ok(
      vioPrimeraEnBocaYendoPorSegunda,
      'la primera ave siguió en su boca mientras corría a por la segunda',
    );
    assert.ok(
      vioAveFueraConPerro,
      'el ave salió de pantalla con el perro (sin quedarse en el borde)',
    );
    assert.ok(
      !actual.ducks.some(
        (d) => d.state === 'carried' || d.id === primera.id || d.id === segunda.id,
      ),
      'ninguna ave muerta se queda en pantalla',
    );
  });
});

describe('varianteReto: cada reto diario es distinto y determinista', () => {
  it('la misma semilla da siempre la misma dificultad y no todos los días coinciden', () => {
    const hoy = new Date();
    const semilla = semillaDelDia(hoy);
    assert.equal(varianteReto(semilla).dificultad, varianteReto(semilla).dificultad);
    const dificultades = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const fecha = new Date(hoy);
      fecha.setDate(hoy.getDate() - i);
      dificultades.add(varianteReto(semillaDelDia(fecha)).dificultad);
    }
    assert.deepEqual([...dificultades].sort(), ['hard', 'normal']);
  });
});

describe('día del reto en America/Lima: cambia a medianoche de Lima', () => {
  it('antes de las 05:00 UTC aún es el día anterior; desde las 05:00 UTC ya es el nuevo', () => {
    assert.equal(claveFechaLima(new Date('2026-01-16T04:59:59Z')), '2026-01-15');
    assert.equal(claveFechaLima(new Date('2026-01-16T05:00:00Z')), '2026-01-16');
    assert.equal(semillaDelDia(new Date('2026-01-16T04:59:59Z')), semillaDeClave('2026-01-15'));
    assert.notEqual(
      semillaDelDia(new Date('2026-01-16T04:59:59Z')),
      semillaDelDia(new Date('2026-01-16T05:00:00Z')),
    );
  });

  it('desplazarClave cruza meses y años; medianoche y cuenta atrás son exactos', () => {
    assert.equal(desplazarClave('2026-01-31', 1), '2026-02-01');
    assert.equal(desplazarClave('2026-03-01', -1), '2026-02-28');
    assert.equal(desplazarClave('2026-12-31', 1), '2027-01-01');
    assert.equal(medianocheLima('2026-01-16').toISOString(), '2026-01-16T05:00:00.000Z');
    assert.equal(msHastaProximoReto(new Date('2026-01-16T05:00:00Z')), 24 * 3600 * 1000);
    assert.equal(msHastaProximoReto(new Date('2026-01-16T04:00:00Z')), 3600 * 1000);
  });
});

describe('hitbox del perro: cubre el cuerpo dibujado, no solo los pies', () => {
  it('impacta en la cabeza, el lomo y los pies; falla lejos del sprite', () => {
    const perro = createRetrievingDog(0.5, 0, 7);
    assert.equal(perro.y, DOG_Y);
    // Cabeza/lomo: el sprite se dibuja por encima de dog.y (antes solo
    // contaban los pies porque la elipse estaba centrada en dog.y).
    assert.ok(dogContainsPoint(perro, 0.52, DOG_Y - 0.18), 'la cabeza cuenta');
    assert.ok(dogContainsPoint(perro, 0.45, DOG_Y - 0.1), 'el lomo cuenta');
    // Pies y laterales del cuerpo siguen contando.
    assert.ok(dogContainsPoint(perro, 0.52, DOG_Y), 'los pies cuentan');
    assert.ok(dogContainsPoint(perro, 0.38, DOG_Y - 0.14), 'el lateral cuenta');
    // Puntos alejados del sprite fallan.
    assert.ok(!dogContainsPoint(perro, 0.5, DOG_Y - 0.45), 'muy por encima falla');
    assert.ok(!dogContainsPoint(perro, 0.9, DOG_Y - 0.14), 'muy a la derecha falla');
  });
});

describe('modo práctica y radio de colisión (Fase 6C)', () => {
  it('la práctica no pierde vidas ni cambia de ronda: solo trae oleadas', () => {
    const base = performance.now();
    const iniciado = gameReducer(initialGameState, { type: 'START_GAME', practice: true });
    assert.equal(iniciado.practice, true);
    assert.ok(iniciado.ammoPerRound >= 999);
    const estado: GameState = {
      ...iniciado,
      ducks: [],
      bullets: [],
      effects: [],
      dog: null,
      nextDogAt: base + 1e9,
      ducksToSpawnRemaining: 0,
      hitsInRound: 0,
      requiredHits: 3,
      shotsInRound: 5,
      lives: 1,
      score: 300,
    };
    const actual = gameReducer(estado, { type: 'TICK', deltaTime: 1 / 60, now: base + 16 });
    assert.equal(actual.practice, true);
    assert.equal(actual.round, 1);
    assert.equal(actual.lives, 1);
    assert.equal(actual.score, 300);
    assert.equal(actual.status, 'playing');
    assert.equal(actual.shotsInRound, 0);
    assert.ok(actual.ducks.length >= 1, 'la oleada siguiente ya está en escena');
  });

  it('el deslizador de facilidad escala el radio de la esfera del pato', () => {
    const duck = createDuck(1, 0);
    try {
      setDuckRadiusScale(1);
      assert.equal(getDuckRadiusScale(), 1);
      assert.ok(Math.abs(duck3DOf(duck).radius - WORLD.duckRadius) < 1e-9);
      setDuckRadiusScale(1.5);
      assert.ok(Math.abs(duck3DOf(duck).radius - WORLD.duckRadius * 1.5) < 1e-9);
    } finally {
      setDuckRadiusScale(1);
    }
  });
});

describe('gameplay: combos, viento, bandadas y evasivas', () => {
  it('comboBonusForStreak: 0 hasta la 3ª, +25 por acierto hasta 100', () => {
    assert.equal(comboBonusForStreak(0), 0);
    assert.equal(comboBonusForStreak(2), 0);
    assert.equal(comboBonusForStreak(3), 25);
    assert.equal(comboBonusForStreak(4), 50);
    assert.equal(comboBonusForStreak(5), 75);
    assert.equal(comboBonusForStreak(6), 100);
    assert.equal(comboBonusForStreak(20), 100);
  });

  it('windForRound crece por ronda hasta el tope y respeta el signo del azar', () => {
    assert.equal(windForRound(1, () => 1), GAME_CONFIG.windBaseMax);
    assert.equal(windForRound(1, () => 0), -GAME_CONFIG.windBaseMax);
    assert.equal(windForRound(50, () => 1), GAME_CONFIG.windMax);
    assert.ok(Math.abs(windForRound(3, () => 0.25)) <= GAME_CONFIG.windMax);
  });

  it('updateDuck deriva con el viento aunque el ave esté quieta', () => {
    const fija = {
      ...createDuck(1, 0, { species: 'pato', random: () => 0.5 }),
      x: 0.5,
      y: 0.3,
      vx: 0,
      vy: 0,
      speed: 0,
      speedWorld: 0,
      targetX: 0.9,
      targetY: 0.3,
      evasive: false,
      dash: 0,
    };
    const arrastrada = updateDuck(fija, 1, () => 0.5, 0.2);
    assert.ok(arrastrada);
    assert.ok(Math.abs(arrastrada.x - 0.7) < 1e-9);
    assert.equal(arrastrada.y, 0.3);
  });

  it('evasiveChanceFor: la paloma es más evasiva que el pato y el cóndor casi nada', () => {
    assert.ok(evasiveChanceFor(5, 'paloma') > evasiveChanceFor(5, 'pato'));
    assert.ok(evasiveChanceFor(5, 'condor') < evasiveChanceFor(5, 'pato'));
    assert.ok(evasiveChanceFor(10, 'pato') > evasiveChanceFor(1, 'pato'));
    assert.equal(createDuck(1, 0, { species: 'paloma', round: 5, random: () => 0 }).evasive, true);
    assert.equal(
      createDuck(1, 0, { species: 'paloma', round: 5, random: () => 0.999 }).evasive,
      false,
    );
  });

  it('disparar cerca de una evasiva le hace esquivar (dash) alejándose', () => {
    const base = gameReducer(initialGameState, { type: 'START_GAME', difficulty: 'normal' });
    const evasiva = {
      ...createDuck(700, 0, { species: 'paloma', random: () => 0.5 }),
      x: 0.5,
      y: 0.3,
      vx: 0,
      vy: 0,
      evasive: true,
      dash: 0,
    };
    const estado: GameState = { ...base, ducks: [evasiva], ammoPerRound: 10 };
    const tras = gameReducer(estado, {
      type: 'SHOOT',
      aim: { x: 0.52, y: 0.3 },
      muzzle: { x: 0.52, y: 0.3 },
      now: 1000,
    });
    assert.equal(tras.ducks[0].dash, 0.4);
    assert.ok(tras.ducks[0].vx < 0, 'huye hacia la izquierda, lejos de la mira');
  });

  it('la racha sube con aciertos seguidos, suma bonus desde la 3ª y se rompe al fallar', () => {
    let estado = gameReducer(initialGameState, { type: 'START_GAME', difficulty: 'normal' });
    let now = 1000;
    const aveFija = (id: number): Duck => ({
      ...createDuck(id, 0, { species: 'pato', random: () => 0.5 }),
      x: 0.5,
      y: 0.3,
      z: 10,
      vx: 0,
      vy: 0,
      speed: 0,
      speedWorld: 0,
      state: 'flying',
      evasive: false,
      dash: 0,
      spawnTime: 0,
      targetX: 0.5,
      targetY: 0.3,
      wobblePhase: 0,
    });
    const dispararYEsperar = (aim: { x: number; y: number }, hasta: (s: GameState) => boolean) => {
      estado = gameReducer(estado, { type: 'SHOOT', aim, muzzle: aim, now });
      for (let i = 0; i < 160 && !hasta(estado); i++) {
        now += 20;
        estado = gameReducer(estado, { type: 'TICK', deltaTime: 0.02, now });
      }
    };
    for (let id = 901; id <= 903; id++) {
      estado = {
        ...estado,
        ducks: [aveFija(id)],
        dog: null,
        nextDogAt: Number.MAX_SAFE_INTEGER,
        ducksToSpawnRemaining: 0,
        ammoPerRound: 20,
        requiredHits: 99,
        huntableInRound: 99,
        roundTimeRemaining: 35,
      };
      const puntosAntes = estado.score;
      dispararYEsperar({ x: 0.5, y: 0.3 }, (s) => s.score > puntosAntes);
      assert.ok(estado.score > puntosAntes, 'el disparo fijo acierta');
    }
    assert.equal(estado.streak, 3);
    assert.equal(estado.bestStreak, 3);
    // 100+50 (primero de ronda) + 100 + 100+25 (combo de la 3ª).
    assert.equal(estado.score, 375);
    dispararYEsperar({ x: 0.02, y: 0.05 }, (s) => s.bullets.length === 0 && s.streak === 0);
    assert.equal(estado.streak, 0);
    assert.equal(estado.bestStreak, 3);
  });

  it('bandadas: alguna semilla spawnea un grupo de ≥3 de la misma especie y lado', () => {
    let bandada: GameState | null = null;
    for (let seed = 1; seed <= 300 && !bandada; seed++) {
      const estado = gameReducer(initialGameState, {
        type: 'START_GAME',
        difficulty: 'normal',
        seed,
      });
      const aves = estado.ducks;
      if (
        aves.length >= 3 &&
        aves.every((d) => d.species === aves[0].species && d.spawnSide === aves[0].spawnSide)
      ) {
        bandada = estado;
      }
    }
    assert.ok(bandada, 'se encontró una bandada entre las semillas probadas');
    assert.ok(isHuntableSpecies(bandada.ducks[0].species), 'la bandada es cazable (no protegida)');
  });
});
