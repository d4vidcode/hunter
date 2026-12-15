import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ACHIEVEMENTS,
  loadProgression,
  recordRun,
  sanitizeProgression,
} from '../src/game/achievements.ts';
import {
  codigoSemilla,
  decodificarSemilla,
  semillaDelDia,
  siguienteAleatorio,
} from '../src/game/seed.ts';
import { DOG_SKINS, isDogSkinUnlocked } from '../src/game/skins.ts';
import { gameReducer, initialGameState } from '../src/game/gameState.ts';
import { sanitizeSettings } from '../src/settings.ts';

function storageFalso() {
  const datos = new Map<string, string>();
  return {
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => {
      datos.set(clave, valor);
    },
  };
}

describe('semillas: PRNG determinista y códigos compartibles', () => {
  it('mulberry32: misma secuencia desde el mismo estado, valores en [0,1)', () => {
    const secuencia = (estadoInicial: number) => {
      let estado = estadoInicial;
      const valores: number[] = [];
      for (let i = 0; i < 5; i++) {
        const r = siguienteAleatorio(estado);
        estado = r.state;
        valores.push(r.value);
      }
      return valores;
    };
    const a = secuencia(12345);
    const b = secuencia(12345);
    assert.deepEqual(a, b);
    assert.ok(a.every((v) => v >= 0 && v < 1));
    assert.notDeepEqual(a, secuencia(54321));
  });

  it('código HUNT-… roundtrip, incluso con la semilla máxima', () => {
    for (const semilla of [0, 1, 987654321, 0xffffffff]) {
      assert.equal(decodificarSemilla(codigoSemilla(semilla)), semilla);
    }
    assert.equal(decodificarSemilla('  hunt-0000001 '), 1);
    assert.equal(decodificarSemilla('HUNT-'), null);
    assert.equal(decodificarSemilla('HUNT-***'), null);
    assert.equal(decodificarSemilla(''), null);
  });

  it('la semilla del día es estable en la fecha y distinta al día siguiente', () => {
    const manana = semillaDelDia(new Date(2026, 0, 15, 8, 0));
    const noche = semillaDelDia(new Date(2026, 0, 15, 23, 59));
    assert.equal(manana, noche);
    assert.notEqual(manana, semillaDelDia(new Date(2026, 0, 16, 0, 0)));
  });

  it('dos partidas con la misma semilla generan las mismas aves y evolución', () => {
    const campos = (s: typeof initialGameState) =>
      s.ducks.map((d) => ({
        species: d.species,
        golden: d.golden,
        spawnSide: d.spawnSide,
        z: d.z,
        x: d.x,
        y: d.y,
        speedWorld: d.speedWorld,
        vz: d.vz,
        wobblePhase: d.wobblePhase,
        targetX: d.targetX,
        targetY: d.targetY,
      }));
    const iniciar = () =>
      gameReducer(initialGameState, {
        type: 'START_GAME',
        difficulty: 'normal',
        seed: 987654321,
        daily: true,
      });
    let a = iniciar();
    let b = iniciar();
    assert.equal(a.seed, 987654321);
    assert.equal(a.daily, true);
    assert.deepEqual(campos(a), campos(b));
    for (let i = 1; i <= 120; i++) {
      const now = i * 16;
      a = gameReducer(a, { type: 'TICK', deltaTime: 0.016, now });
      b = gameReducer(b, { type: 'TICK', deltaTime: 0.016, now });
    }
    assert.deepEqual(campos(a), campos(b));
    assert.equal(a.rngState, b.rngState);
    assert.notEqual(a.rngState, 987654321);
  });
});

describe('logros: recordRun acumula y desbloquea una sola vez', () => {
  it('primera partida con hito desbloquea varios logros y persiste', () => {
    const storage = storageFalso();
    const r = recordRun(
      {
        hunts: 1,
        goldenHunts: 1,
        score: 3000,
        round: 5,
        perfectRounds: 1,
        dogHits: 1,
        protectedHits: 2,
        bestStreak: 5,
        daily: true,
      },
      storage,
      Date.UTC(2026, 0, 15),
    );
    for (const id of ['primerave', 'dorado', 'perfecto', 'racha5', 'ronda5', 'puntos3000', 'diaria', 'amigo-perro']) {
      assert.ok(r.newlyUnlocked.includes(id as never), `falta ${id}`);
    }
    assert.ok(!r.newlyUnlocked.includes('caceria10'));
    const cargado = loadProgression(storage);
    assert.equal(cargado.stats.totalHunts, 1);
    assert.equal(cargado.stats.totalGames, 1);
    assert.equal(cargado.stats.goldenHunts, 1);
    assert.equal(cargado.stats.dailyCompleted, 1);
    assert.ok(cargado.unlocked.dorado);
  });

  it('segunda partida no repite logros; las 10 aves abren caceria10', () => {
    const storage = storageFalso();
    const base = {
      hunts: 1,
      goldenHunts: 0,
      score: 100,
      round: 1,
      perfectRounds: 0,
      dogHits: 0,
      protectedHits: 0,
      bestStreak: 0,
      daily: false,
    };
    recordRun(base, storage);
    const segunda = recordRun({ ...base }, storage);
    assert.deepEqual(segunda.newlyUnlocked, []);
    const tercera = recordRun({ ...base, hunts: 8 }, storage);
    assert.deepEqual(tercera.newlyUnlocked, ['caceria10']);
    assert.equal(loadProgression(storage).stats.totalHunts, 10);
    assert.equal(loadProgression(storage).stats.totalGames, 3);
  });

  it('el progreso antiguo sin bestStreak se sanea a racha 0', () => {
    const saneado = sanitizeProgression({ stats: { totalHunts: 3 } as never });
    assert.equal(saneado.stats.bestStreak, 0);
    assert.equal(saneado.stats.totalHunts, 3);
  });
});

describe('skins: ajustes saneados y desbloqueo por logro', () => {
  it('ids inválidos de skin vuelven a los valores por defecto', () => {
    const saneado = sanitizeSettings({
      reticleSkin: 'inexistente' as never,
      dogSkin: 'tambien-mal' as never,
    });
    assert.equal(saneado.reticleSkin, 'clasica');
    assert.equal(saneado.dogSkin, 'cobrizo');
    const validas = sanitizeSettings({ reticleSkin: 'neon', dogSkin: 'dorado' });
    assert.equal(validas.reticleSkin, 'neon');
    assert.equal(validas.dogSkin, 'dorado');
  });

  it('controlMode inválido vuelve a cámara; puntero se conserva', () => {
    assert.equal(sanitizeSettings({ controlMode: 'telequinesis' as never }).controlMode, 'camara');
    assert.equal(sanitizeSettings({ controlMode: 'puntero' }).controlMode, 'puntero');
  });

  it('la skin cobriza es libre y el resto exige su logro', () => {
    assert.equal(isDogSkinUnlocked('cobrizo', new Set()), true);
    assert.equal(isDogSkinUnlocked('dorado', new Set()), false);
    assert.equal(isDogSkinUnlocked('dorado', new Set(['dorado'])), true);
    const idsLogros = new Set(ACHIEVEMENTS.map((a) => a.id));
    for (const skin of Object.values(DOG_SKINS)) {
      if (skin.requirement !== null) {
        assert.ok(idsLogros.has(skin.requirement as never), `requisito ${skin.requirement}`);
      }
    }
  });
});
