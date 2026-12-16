import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ACHIEVEMENTS,
  comprarMira,
  esMiraPropia,
  loadProgression,
  logrosDelDia,
  MONEDAS_EXTRA_TODAS,
  MONEDAS_POR_META,
  MONEDAS_RACHA,
  MONEDAS_TOP10,
  objetivosMetasDia,
  PRECIO_MIRAS,
  progresoLogro,
  rachaRetosHoy,
  recordRun,
  registrarAvanceDia,
  registrarPremioTop10,
  retoCompletoEn,
  sanitizeProgression,
  saveProgression,
  setRetoActivo,
  type ProgressionState,
} from '../src/game/achievements.ts';
import {
  claveHoyLima,
  codigoSemilla,
  decodificarSemilla,
  desplazarClave,
  semillaDeClave,
  semillaDelDia,
  siguienteAleatorio,
  varianteReto,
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
    // Sin retoClave de hoy no hay «Reto cumplido»: las metas del día no se cumplen.
    for (const id of ['primerave', 'dorado', 'perfecto', 'racha5', 'ronda5', 'puntos3000', 'amigo-perro']) {
      assert.ok(r.newlyUnlocked.includes(id as never), `falta ${id}`);
    }
    assert.ok(!r.newlyUnlocked.includes('caceria10'));
    assert.ok(!r.newlyUnlocked.includes('diaria'));
    const cargado = loadProgression(storage);
    assert.equal(cargado.stats.totalHunts, 1);
    assert.equal(cargado.stats.totalGames, 1);
    assert.equal(cargado.stats.goldenHunts, 1);
    assert.equal(cargado.stats.dailyCompleted, 0);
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

  it('progresoLogro refleja actual/objetivo de cada logro según las stats', () => {
    const vacio: ProgressionState['stats'] = {
      totalGames: 0,
      totalHunts: 0,
      goldenHunts: 0,
      bestScore: 0,
      bestRound: 0,
      bestStreak: 0,
      perfectRounds: 0,
      dailyCompleted: 0,
      dogHits: 0,
      protectedHits: 0,
      bestStreak: 0,
    };
    assert.deepEqual(progresoLogro('primerave', vacio), { actual: 0, objetivo: 1 });
    assert.deepEqual(progresoLogro('puntos3000', vacio), { actual: 0, objetivo: 3000 });
    const conStats: ProgressionState['stats'] = {
      ...vacio,
      totalHunts: 7,
      goldenHunts: 1,
      bestStreak: 3,
      bestRound: 4,
      bestScore: 1250,
      totalGames: 12,
    };
    assert.deepEqual(progresoLogro('caceria10', conStats), { actual: 7, objetivo: 10 });
    assert.deepEqual(progresoLogro('caceria50', conStats), { actual: 7, objetivo: 50 });
    assert.deepEqual(progresoLogro('dorado', conStats), { actual: 1, objetivo: 1 });
    assert.deepEqual(progresoLogro('racha5', conStats), { actual: 3, objetivo: 5 });
    assert.deepEqual(progresoLogro('ronda5', conStats), { actual: 4, objetivo: 5 });
    assert.deepEqual(progresoLogro('puntos3000', conStats), { actual: 1250, objetivo: 3000 });
    assert.deepEqual(progresoLogro('veterano', conStats), { actual: 12, objetivo: 10 });
    assert.deepEqual(progresoLogro('amigo-perro', conStats), { actual: 0, objetivo: 1 });
    for (const def of ACHIEVEMENTS) {
      const p = progresoLogro(def.id, conStats);
      assert.ok(p.objetivo > 0, def.id);
      assert.ok(p.actual >= 0, def.id);
    }
  });

  it('setRetoActivo setea un día pasado o el de hoy y persiste; null vuelve a hoy', () => {
    const storage = storageFalso();
    assert.equal(sanitizeProgression({ retoActivoClave: '2026-12-10' }).retoActivoClave, '2026-12-10');
    assert.equal(sanitizeProgression({ retoActivoClave: 'ayer' as never }).retoActivoClave, null);
    assert.equal(sanitizeProgression({}).retoActivoClave, null);

    const seteado = setRetoActivo('2026-12-01', storage);
    assert.equal(seteado.retoActivoClave, '2026-12-01');
    assert.equal(loadProgression(storage).retoActivoClave, '2026-12-01');

    const limpio = setRetoActivo(null, storage);
    assert.equal(limpio.retoActivoClave, null);
    assert.equal(loadProgression(storage).retoActivoClave, null);
    assert.equal(setRetoActivo('no-es-fecha', storage).retoActivoClave, null);
  });

  it('jugar el reto de hoy setea ese día y cumple las metas una sola vez; lo normal conserva el seteado', () => {
    const storage = storageFalso();
    // Instante fijo del 2026-12-03 en Lima (15:00 UTC = 10:00 Lima).
    const ahora = Date.UTC(2026, 11, 3, 15, 0, 0);
    assert.equal(claveHoyLima(new Date(ahora)), '2026-12-03');
    setRetoActivo('2026-12-05', storage);
    const normal = recordRun(
      {
        hunts: 3,
        goldenHunts: 0,
        score: 300,
        round: 1,
        perfectRounds: 0,
        dogHits: 0,
        protectedHits: 0,
        bestStreak: 2,
        daily: false,
      },
      storage,
      ahora,
    );
    assert.equal(normal.state.retoActivoClave, '2026-12-05');

    const objetivos = objetivosMetasDia(varianteReto(semillaDeClave('2026-12-03')).dificultad);
    const runReto = {
      hunts: objetivos.cacerias,
      goldenHunts: 0,
      score: objetivos.puntos,
      round: objetivos.ronda,
      perfectRounds: 0,
      dogHits: 0,
      protectedHits: 0,
      bestStreak: 4,
      daily: true,
      retoClave: '2026-12-03',
    };
    const reto = recordRun(runReto, storage, ahora);
    assert.equal(reto.state.retoActivoClave, '2026-12-03');
    assert.ok(reto.state.retosCompletados.includes('2026-12-03'));
    assert.equal(reto.state.stats.dailyCompleted, 1);
    assert.equal(loadProgression(storage).retoActivoClave, '2026-12-03');
    const dia = reto.state.retosProgreso['2026-12-03'];
    assert.equal(dia.completado, true);
    assert.equal(dia.cacerias, objetivos.cacerias);
    assert.equal(dia.mejorPuntuacion, objetivos.puntos);
    assert.equal(dia.mejorRonda, objetivos.ronda);
    const iso = new Date(ahora).toISOString();
    assert.deepEqual(dia.metasCumplidas, { ronda: iso, cacerias: iso, puntos: iso });
    assert.equal(retoCompletoEn('2026-12-03', dia), true);

    // Repetir la misma partida el mismo día no vuelve a contar el reto.
    const repetido = recordRun(runReto, storage, ahora + 60_000);
    assert.equal(repetido.state.stats.dailyCompleted, 1);
    assert.deepEqual(repetido.state.retosProgreso['2026-12-03'].metasCumplidas, {
      ronda: iso,
      cacerias: iso,
      puntos: iso,
    });
  });

  it('terminar el reto de hoy sin alcanzar las metas ya no lo marca completado', () => {
    const storage = storageFalso();
    const ahora = Date.UTC(2026, 11, 3, 15, 0, 0);
    const resultado = recordRun(
      {
        hunts: 1,
        goldenHunts: 0,
        score: 100,
        round: 1,
        perfectRounds: 0,
        dogHits: 0,
        protectedHits: 0,
        bestStreak: 1,
        daily: true,
        retoClave: '2026-12-03',
      },
      storage,
      ahora,
    );
    const dia = resultado.state.retosProgreso['2026-12-03'];
    assert.equal(dia.completado, false);
    assert.deepEqual(dia.metasCumplidas, {});
    assert.equal(resultado.state.stats.dailyCompleted, 0);
    assert.ok(!resultado.state.retosCompletados.includes('2026-12-03'));
    assert.equal(retoCompletoEn('2026-12-03', dia), false);
  });

  it('registrarAvanceDia fija cada meta una sola vez y rechaza días pasados', () => {
    const storage = storageFalso();
    const ahora = Date.UTC(2026, 11, 3, 15, 0, 0);
    const dificultadHoy = varianteReto(semillaDeClave('2026-12-03')).dificultad;
    const objetivos = objetivosMetasDia(dificultadHoy);
    const marcas = { ronda: 1, cacerias: objetivos.cacerias, puntuacion: 0 };
    const primero = registrarAvanceDia('2026-12-03', dificultadHoy, marcas, storage, ahora);
    assert.deepEqual(primero.nuevasMetas, ['cacerias']);
    assert.equal(
      primero.state.retosProgreso['2026-12-03'].metasCumplidas.cacerias,
      new Date(ahora).toISOString(),
    );
    const segundo = registrarAvanceDia('2026-12-03', dificultadHoy, marcas, storage, ahora + 60_000);
    assert.deepEqual(segundo.nuevasMetas, []);
    assert.equal(
      segundo.state.retosProgreso['2026-12-03'].metasCumplidas.cacerias,
      new Date(ahora).toISOString(),
    );
    const pasado = registrarAvanceDia('2026-12-01', 'normal', marcas, storage, ahora);
    assert.deepEqual(pasado.nuevasMetas, []);
    assert.equal(pasado.state.retosProgreso['2026-12-01'], undefined);
  });

  it('completar las metas en vivo cuenta el día (dailyCompleted, retosCompletados, logro) una sola vez', () => {
    const storage = storageFalso();
    const ahora = Date.UTC(2026, 11, 3, 15, 0, 0);
    const dificultadHoy = varianteReto(semillaDeClave('2026-12-03')).dificultad;
    const objetivos = objetivosMetasDia(dificultadHoy);
    const todas = { ronda: objetivos.ronda, cacerias: objetivos.cacerias, puntuacion: objetivos.puntos };

    const avance = registrarAvanceDia('2026-12-03', dificultadHoy, todas, storage, ahora);
    assert.equal(avance.state.stats.dailyCompleted, 1);
    assert.deepEqual(avance.state.retosCompletados, ['2026-12-03']);
    assert.equal(avance.state.unlocked['diaria'], new Date(ahora).toISOString());

    // Repetir el aviso en vivo el mismo día no vuelve a contar.
    const otraVez = registrarAvanceDia('2026-12-03', dificultadHoy, todas, storage, ahora + 60_000);
    assert.equal(otraVez.state.stats.dailyCompleted, 1);

    // Ni el cierre de partida posterior (recordRun) lo cuenta dos veces.
    const cierre = recordRun(
      {
        hunts: objetivos.cacerias,
        goldenHunts: 0,
        score: objetivos.puntos,
        round: objetivos.ronda,
        perfectRounds: 0,
        dogHits: 0,
        protectedHits: 0,
        bestStreak: 0,
        daily: true,
        retoClave: '2026-12-03',
      },
      storage,
      ahora + 120_000,
    );
    assert.equal(cierre.state.stats.dailyCompleted, 1);
    assert.deepEqual(cierre.state.retosCompletados, ['2026-12-03']);
  });

  it('rachaRetosHoy cuenta los días seguidos con las 3 metas (hoy incompleto no la rompe)', () => {
    const diaCompleto = (clave: string) => {
      const o = objetivosMetasDia(varianteReto(semillaDeClave(clave)).dificultad);
      const iso = '2026-12-01T00:00:00.000Z';
      return {
        mejorPuntuacion: o.puntos,
        mejorRonda: o.ronda,
        cacerias: o.cacerias,
        doradas: 0,
        completado: true,
        metasCumplidas: { ronda: iso, cacerias: iso, puntos: iso },
      };
    };
    const estado = sanitizeProgression({
      retosProgreso: {
        '2026-12-01': diaCompleto('2026-12-01'),
        '2026-12-02': diaCompleto('2026-12-02'),
        '2026-12-03': diaCompleto('2026-12-03'),
      },
    });
    assert.equal(rachaRetosHoy('2026-12-03', estado.retosProgreso), 3);
    const hoyIncompleto = sanitizeProgression({
      retosProgreso: {
        '2026-12-01': diaCompleto('2026-12-01'),
        '2026-12-02': diaCompleto('2026-12-02'),
        '2026-12-03': { mejorPuntuacion: 0, mejorRonda: 1, cacerias: 0, doradas: 0, completado: false },
      } as never,
    });
    assert.equal(rachaRetosHoy('2026-12-03', hoyIncompleto.retosProgreso), 2);
    assert.equal(rachaRetosHoy('2026-12-03', {}), 0);
  });

  it('logrosDelDia: cambian con la fecha seteada (objetivos y progreso por día)', () => {
    const storage = storageFalso();
    const ahora = Date.UTC(2026, 11, 3, 15, 0, 0);
    setRetoActivo('2026-12-03', storage);
    const dificultad = varianteReto(semillaDeClave('2026-12-03')).dificultad;
    const objetivos = objetivosMetasDia(dificultad);
    recordRun(
      {
        hunts: objetivos.cacerias,
        goldenHunts: 1,
        score: objetivos.puntos,
        round: objetivos.ronda - 1,
        perfectRounds: 0,
        dogHits: 0,
        protectedHits: 0,
        bestStreak: 4,
        daily: true,
        retoClave: '2026-12-03',
      },
      storage,
      ahora,
    );
    const estado = loadProgression(storage);
    const diaJugado = logrosDelDia(dificultad, estado.retosProgreso['2026-12-03'] ?? null);
    assert.deepEqual(
      diaJugado.map((o) => o.id),
      ['ronda', 'cacerias', 'puntos'],
    );
    assert.deepEqual([diaJugado[0].actual, diaJugado[0].objetivo], [objetivos.ronda - 1, objetivos.ronda]);
    assert.equal(diaJugado[0].cumplido, false);
    assert.equal(diaJugado[0].cumplidaEn, null);
    assert.deepEqual([diaJugado[1].actual, diaJugado[1].objetivo], [objetivos.cacerias, objetivos.cacerias]);
    assert.equal(diaJugado[1].cumplido, true);
    assert.equal(diaJugado[1].cumplidaEn, new Date(ahora).toISOString());
    assert.deepEqual([diaJugado[2].actual, diaJugado[2].objetivo], [objetivos.puntos, objetivos.puntos]);
    assert.equal(diaJugado[2].cumplido, true);

    // Otro día seteado (difícil, sin jugar): objetivos distintos y progreso a cero.
    const otroDia = logrosDelDia('hard', estado.retosProgreso['2026-12-01'] ?? null);
    assert.deepEqual([otroDia[0].actual, otroDia[0].objetivo], [0, 4]);
    assert.deepEqual([otroDia[1].actual, otroDia[1].objetivo], [0, 8]);
    assert.deepEqual([otroDia[2].actual, otroDia[2].objetivo], [0, 1000]);
    assert.ok(otroDia.every((o) => !o.cumplido));

    // Saneo: marcas y metas inválidas se descartan, las válidas se conservan.
    const saneado = sanitizeProgression({
      retosProgreso: {
        '2026-12-03': {
          mejorPuntuacion: 650,
          mejorRonda: 2,
          cacerias: 6,
          doradas: 1,
          completado: true,
          metasCumplidas: { ronda: '2026-12-03T15:00:00.000Z', cacerias: 123 },
        },
        'no-fecha': { mejorPuntuacion: 999 },
      } as never,
    });
    assert.equal(saneado.retosProgreso['2026-12-03'].cacerias, 6);
    assert.equal(saneado.retosProgreso['2026-12-03'].metasCumplidas.ronda, '2026-12-03T15:00:00.000Z');
    assert.equal(saneado.retosProgreso['2026-12-03'].metasCumplidas.cacerias, undefined);
    assert.equal(saneado.retosProgreso['no-fecha'], undefined);
  });
});

describe('monedas del reto diario (Fase 3)', () => {
  const marcasPara = (parcial: boolean) => {
    const clave = claveHoyLima();
    const dificultad = varianteReto(semillaDeClave(clave)).dificultad;
    const obj = objetivosMetasDia(dificultad);
    return {
      clave,
      dificultad,
      todas: { ronda: obj.ronda, cacerias: obj.cacerias, puntuacion: obj.puntos },
      soloRonda: parcial
        ? { ronda: obj.ronda, cacerias: 0, puntuacion: 0 }
        : { ronda: obj.ronda, cacerias: obj.cacerias, puntuacion: obj.puntos },
    };
  };

  it('paga +10 por meta nueva y +20 extra por el trío (50/día), idempotente', () => {
    const storage = storageFalso();
    const { clave, dificultad, soloRonda, todas } = marcasPara(true);

    const parcial = registrarAvanceDia(clave, dificultad, soloRonda, storage);
    assert.deepEqual(parcial.nuevasMetas, ['ronda']);
    assert.equal(parcial.monedasGanadas, MONEDAS_POR_META);
    assert.equal(parcial.state.monedas, MONEDAS_POR_META);

    const completo = registrarAvanceDia(clave, dificultad, todas, storage);
    assert.equal(completo.monedasGanadas, 2 * MONEDAS_POR_META + MONEDAS_EXTRA_TODAS);
    assert.equal(completo.state.monedas, 50);

    // Re-registrar las mismas marcas no vuelve a pagar.
    const otraVez = registrarAvanceDia(clave, dificultad, todas, storage);
    assert.equal(otraVez.monedasGanadas, 0);
    assert.equal(otraVez.state.monedas, 50);
  });

  it('recordRun paga al cerrar la partida si el registro en vivo no lo hizo', () => {
    const storage = storageFalso();
    const { clave, todas } = marcasPara(false);
    const run = {
      hunts: todas.cacerias,
      goldenHunts: 0,
      score: todas.puntuacion,
      round: todas.ronda,
      perfectRounds: 0,
      dogHits: 0,
      protectedHits: 0,
      bestStreak: 0,
      daily: true,
      retoClave: clave,
    };
    const primera = recordRun(run, storage);
    assert.equal(primera.state.monedas, 50);
    const segunda = recordRun(run, storage);
    assert.equal(segunda.state.monedas, 50);
  });

  it('un día pasado jugado como reto no mueve monedas', () => {
    const storage = storageFalso();
    const clave = claveHoyLima();
    const ayer = desplazarClave(clave, -1);
    const { state } = recordRun(
      {
        hunts: 99,
        goldenHunts: 0,
        score: 9999,
        round: 9,
        perfectRounds: 0,
        dogHits: 0,
        protectedHits: 0,
        bestStreak: 0,
        daily: true,
        retoClave: ayer,
      },
      storage,
    );
    assert.equal(state.monedas, 0);
  });

  it('comprarMira descuenta una sola vez, exige saldo y la clásica es gratis', () => {
    const storage = storageFalso();
    const base: ProgressionState = {
      ...loadProgression(storage),
      monedas: 100,
    };
    saveProgression(base, storage);

    // Saldo insuficiente para la dorada (150): no cobra ni compra.
    const sinSaldo = comprarMira('dorada', storage);
    assert.equal(sinSaldo.comprada, false);
    assert.equal(sinSaldo.state.monedas, 100);
    assert.equal(esMiraPropia(sinSaldo.state, 'dorada'), false);

    const compra = comprarMira('neon', storage);
    assert.equal(compra.comprada, true);
    assert.equal(compra.state.monedas, 100 - PRECIO_MIRAS.neon);
    assert.equal(esMiraPropia(compra.state, 'neon'), true);

    // Comprarla de nuevo no vuelve a cobrar.
    const otraVez = comprarMira('neon', storage);
    assert.equal(otraVez.comprada, true);
    assert.equal(otraVez.state.monedas, 100 - PRECIO_MIRAS.neon);

    // La clásica va incluida desde el principio.
    assert.equal(esMiraPropia(compra.state, 'clasica'), true);
    assert.equal(comprarMira('clasica', storage).comprada, true);
    assert.equal(loadProgression(storage).monedas, 100 - PRECIO_MIRAS.neon);
  });

  it('el saneo descarta monedas inválidas y miras desconocidas o duplicadas', () => {
    const saneado = sanitizeProgression({
      monedas: -5,
      mirasCompradas: ['neon', 'neon', 'inventada', 'clasica'] as never,
    });
    assert.equal(saneado.monedas, 0);
    assert.deepEqual(saneado.mirasCompradas, ['neon']);
  });
});

describe('monedas Fase 3b: ledger, racha y top 10', () => {
  const diaCompleto = (clave: string) => {
    const obj = objetivosMetasDia(varianteReto(semillaDeClave(clave)).dificultad);
    return {
      mejorPuntuacion: obj.puntos,
      mejorRonda: obj.ronda,
      cacerias: obj.cacerias,
      doradas: 0,
      completado: true,
      metasCumplidas: {
        ronda: '2026-01-01T00:00:00.000Z',
        cacerias: '2026-01-01T00:00:00.000Z',
        puntos: '2026-01-01T00:00:00.000Z',
      },
    };
  };
  const marcasTodas = () => {
    const clave = claveHoyLima();
    const obj = objetivosMetasDia(varianteReto(semillaDeClave(clave)).dificultad);
    return { clave, dificultad: varianteReto(semillaDeClave(clave)).dificultad, obj };
  };

  it('el ledger anota cada meta y el extra con su saldo, sin duplicar', () => {
    const storage = storageFalso();
    const { clave, dificultad, obj } = marcasTodas();
    const avance = registrarAvanceDia(
      clave,
      dificultad,
      { ronda: obj.ronda, cacerias: obj.cacerias, puntuacion: obj.puntos },
      storage,
    );
    assert.deepEqual(
      avance.state.movimientos.map((m) => m.concepto),
      ['meta:ronda', 'meta:cacerias', 'meta:puntos', 'extra:todas'],
    );
    assert.deepEqual(
      avance.state.movimientos.map((m) => m.cantidad),
      [10, 10, 10, 20],
    );
    assert.deepEqual(
      avance.state.movimientos.map((m) => m.saldo),
      [10, 20, 30, 50],
    );
    const otraVez = registrarAvanceDia(
      clave,
      dificultad,
      { ronda: obj.ronda, cacerias: obj.cacerias, puntuacion: obj.puntos },
      storage,
    );
    assert.equal(otraVez.state.movimientos.length, 4);
    assert.equal(otraVez.state.monedas, 50);
  });

  it('sumar la 7ª racha paga +150 una sola vez (vía registro en vivo)', () => {
    const storage = storageFalso();
    const { clave, dificultad, obj } = marcasTodas();
    const retosProgreso: Record<string, ReturnType<typeof diaCompleto>> = {};
    for (let i = 1; i <= 6; i++) {
      retosProgreso[desplazarClave(clave, -i)] = diaCompleto(desplazarClave(clave, -i));
    }
    saveProgression({ ...loadProgression(storage), retosProgreso }, storage);

    const avance = registrarAvanceDia(
      clave,
      dificultad,
      { ronda: obj.ronda, cacerias: obj.cacerias, puntuacion: obj.puntos },
      storage,
    );
    assert.equal(avance.monedasGanadas, 50 + MONEDAS_RACHA);
    assert.equal(avance.state.monedas, 50 + MONEDAS_RACHA);
    const movRacha = avance.state.movimientos.at(-1);
    assert.equal(movRacha?.concepto, 'racha:7');
    assert.equal(movRacha?.cantidad, MONEDAS_RACHA);
    assert.equal(movRacha?.saldo, 50 + MONEDAS_RACHA);

    const otraVez = registrarAvanceDia(
      clave,
      dificultad,
      { ronda: obj.ronda, cacerias: obj.cacerias, puntuacion: obj.puntos },
      storage,
    );
    assert.equal(otraVez.state.monedas, 50 + MONEDAS_RACHA);
  });

  it('sin llegar a 7 días seguidos no hay premio de racha', () => {
    const storage = storageFalso();
    const { clave, dificultad, obj } = marcasTodas();
    const retosProgreso: Record<string, ReturnType<typeof diaCompleto>> = {};
    for (let i = 1; i <= 5; i++) {
      retosProgreso[desplazarClave(clave, -i)] = diaCompleto(desplazarClave(clave, -i));
    }
    saveProgression({ ...loadProgression(storage), retosProgreso }, storage);
    const avance = registrarAvanceDia(
      clave,
      dificultad,
      { ronda: obj.ronda, cacerias: obj.cacerias, puntuacion: obj.puntos },
      storage,
    );
    assert.equal(avance.state.monedas, 50);
    assert.ok(!avance.state.movimientos.some((m) => m.concepto.startsWith('racha:')));
  });

  it('recordRun también paga la racha al cerrar la partida', () => {
    const storage = storageFalso();
    const { clave, obj } = marcasTodas();
    const retosProgreso: Record<string, ReturnType<typeof diaCompleto>> = {};
    for (let i = 1; i <= 6; i++) {
      retosProgreso[desplazarClave(clave, -i)] = diaCompleto(desplazarClave(clave, -i));
    }
    saveProgression({ ...loadProgression(storage), retosProgreso }, storage);
    const { state } = recordRun(
      {
        hunts: obj.cacerias,
        goldenHunts: 0,
        score: obj.puntos,
        round: obj.ronda,
        perfectRounds: 0,
        dogHits: 0,
        protectedHits: 0,
        bestStreak: 0,
        daily: true,
        retoClave: clave,
      },
      storage,
    );
    assert.equal(state.monedas, 50 + MONEDAS_RACHA);
    assert.ok(state.movimientos.some((m) => m.concepto === 'racha:7'));
  });

  it('el premio top 10 paga +30 una sola vez y solo dentro del top 10', () => {
    const storage = storageFalso();
    const ayer = desplazarClave(claveHoyLima(), -1);
    const anteayer = desplazarClave(claveHoyLima(), -2);

    const fuera = registrarPremioTop10(ayer, 11, storage);
    assert.equal(fuera.premiado, false);
    assert.equal(fuera.state.monedas, 0);

    const dentro = registrarPremioTop10(ayer, 10, storage);
    assert.equal(dentro.premiado, true);
    assert.equal(dentro.state.monedas, MONEDAS_TOP10);
    assert.equal(dentro.state.movimientos.at(-1)?.concepto, `top10:${ayer}`);
    assert.deepEqual(dentro.state.top10Premiados, [ayer]);

    const otraVez = registrarPremioTop10(ayer, 1, storage);
    assert.equal(otraVez.premiado, false);
    assert.equal(otraVez.state.monedas, MONEDAS_TOP10);

    assert.equal(registrarPremioTop10(anteayer, null, storage).premiado, false);
  });

  it('comprar una mira anota el gasto en el ledger con el saldo resultante', () => {
    const storage = storageFalso();
    saveProgression({ ...loadProgression(storage), monedas: 100 }, storage);
    const compra = comprarMira('neon', storage);
    assert.equal(compra.comprada, true);
    const mov = compra.state.movimientos.at(-1);
    assert.equal(mov?.concepto, 'compra:mira:neon');
    assert.equal(mov?.cantidad, -PRECIO_MIRAS.neon);
    assert.equal(mov?.saldo, 100 - PRECIO_MIRAS.neon);
    assert.equal(compra.state.monedas, mov?.saldo);
  });

  it('el saneo filtra movimientos inválidos y días premiados inválidos', () => {
    const saneado = sanitizeProgression({
      monedas: 40,
      movimientos: [
        { fecha: '2026-12-01T00:00:00.000Z', concepto: 'meta:ronda', cantidad: 10, saldo: 10 },
        { fecha: '', concepto: 'meta:puntos', cantidad: 10, saldo: 20 },
        { fecha: '2026-12-01T00:00:00.000Z', concepto: 'extra:todas', cantidad: 0, saldo: 20 },
        null,
      ] as never,
      top10Premiados: ['2026-12-01', '2026-12-01', 'no-fecha'] as never,
    });
    assert.equal(saneado.monedas, 40);
    assert.deepEqual(saneado.movimientos, [
      { fecha: '2026-12-01T00:00:00.000Z', concepto: 'meta:ronda', cantidad: 10, saldo: 10 },
    ]);
    assert.deepEqual(saneado.top10Premiados, ['2026-12-01']);

    // Datos antiguos sin los campos nuevos: saldo intacto, listas vacías.
    const antiguo = sanitizeProgression({ monedas: 25 } as never);
    assert.equal(antiguo.monedas, 25);
    assert.deepEqual(antiguo.movimientos, []);
    assert.deepEqual(antiguo.top10Premiados, []);
  });
});
