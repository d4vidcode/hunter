import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDuck, duck3DOf, type Duck } from '../src/game/duck.ts';
import { DIFFICULTY_CONFIG, GAME_CONFIG } from '../src/game/config.ts';
import {
  ammoForRound,
  ducksForRound,
  ESCAPED_SCORE_PENALTY,
  gameReducer,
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
  it('spawnea entre Z=5 y Z=15 con deriva acotada', () => {
    for (let i = 0; i < 50; i++) {
      const duck = createDuck(i + 1, 0);
      assert.ok(duck.z >= WORLD.duckSpawnZMin && duck.z <= WORLD.duckSpawnZMax, `z=${duck.z}`);
      assert.ok(Math.abs(duck.vz) <= 0.8);
      assert.equal(duck3DOf(duck).radius, WORLD.duckRadius);
    }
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

  it('umbral del 60 % y munición por pato según dificultad', () => {
    assert.equal(requiredHitsForRound(5), 3);
    assert.equal(requiredHitsForRound(10), 6);
    assert.equal(requiredHitsForRound(6, 'hard'), 4);
    assert.equal(ammoForRound(5), 15);
    assert.equal(ammoForRound(5, 'hard'), 10);
    assert.equal(GAME_CONFIG.escapedPenalty, 0);
    assert.equal(ESCAPED_SCORE_PENALTY, 0);
    assert.equal(GAME_CONFIG.pointsPerDuck, 100);
    assert.equal(GAME_CONFIG.firstShotBonus, 50);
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
      scoreValue: GAME_CONFIG.pointsPerDuck,
      speed: 0,
      spawnTime: base,
    };
    return {
      estado: {
        ...iniciado,
        ducks: [fijo],
        ducksToSpawnRemaining: 0,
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
    assert.equal(actual.requiredHits, 3);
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
