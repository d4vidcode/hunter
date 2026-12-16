import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  compararRanking,
  construirEnvioRanking,
  formatearTiempo,
  mejorPorJugador,
  ordenarRanking,
  RANKING_TIEMPO_MAX_MS,
  RANKING_TIEMPO_MIN_MS,
  validarEnvioRanking,
  type EntradaRanking,
} from '../src/game/ranking.ts';
import {
  claveHoyLima,
  desplazarClave,
  semillaDeClave,
  varianteReto,
} from '../src/game/seed.ts';

// Instante fijo del servidor: 2026-12-03 15:00 UTC = 10:00 en Lima del mismo día.
const AHORA_SERVIDOR = new Date('2026-12-03T15:00:00Z');
const DIA = claveHoyLima(AHORA_SERVIDOR);
const SEED = semillaDeClave(DIA);
const DIFICULTAD = varianteReto(SEED).dificultad;

function envioValido(extra: Partial<EntradaRanking> = {}): EntradaRanking {
  return {
    jugadorId: 'jugador-1',
    nombre: 'Alex',
    dia: DIA,
    dificultad: DIFICULTAD,
    tiempoMs: 83400,
    puntos: 1200,
    seed: SEED,
    ...extra,
  };
}

describe('ranking: formatearTiempo', () => {
  it('formatea como m:ss.d', () => {
    assert.equal(formatearTiempo(83400), '1:23.4');
    assert.equal(formatearTiempo(5000), '0:05.0');
    assert.equal(formatearTiempo(60000), '1:00.0');
    assert.equal(formatearTiempo(0), '0:00.0');
    assert.equal(formatearTiempo(59999), '0:59.9');
  });
});

describe('ranking: validarEnvioRanking', () => {
  it('acepta un envío válido del reto de hoy y limpia el nombre', () => {
    const resultado = validarEnvioRanking(
      envioValido({ nombre: '  AlexanderTheGreat  ' }),
      AHORA_SERVIDOR,
    );
    assert.equal(resultado.ok, true);
    if (resultado.ok) {
      assert.equal(resultado.envio.nombre, 'AlexanderThe');
      assert.equal(resultado.envio.dia, DIA);
      assert.equal(resultado.envio.dificultad, DIFICULTAD);
    }
  });

  it('rechaza un día pasado o futuro (solo el reto de hoy)', () => {
    const ayer = desplazarClave(DIA, -1);
    const manana = desplazarClave(DIA, 1);
    assert.equal(validarEnvioRanking(envioValido({ dia: ayer }), AHORA_SERVIDOR).ok, false);
    assert.equal(validarEnvioRanking(envioValido({ dia: manana }), AHORA_SERVIDOR).ok, false);
  });

  it('rechaza semilla o dificultad que no coinciden con el reto de hoy', () => {
    assert.equal(validarEnvioRanking(envioValido({ seed: SEED + 1 }), AHORA_SERVIDOR).ok, false);
    assert.equal(
      validarEnvioRanking(
        envioValido({ dificultad: DIFICULTAD === 'hard' ? 'normal' : 'hard' }),
        AHORA_SERVIDOR,
      ).ok,
      false,
    );
  });

  it('rechaza tiempos fuera de rango y puntos imposibles para ese tiempo', () => {
    assert.equal(
      validarEnvioRanking(envioValido({ tiempoMs: RANKING_TIEMPO_MIN_MS - 1 }), AHORA_SERVIDOR).ok,
      false,
    );
    assert.equal(
      validarEnvioRanking(envioValido({ tiempoMs: RANKING_TIEMPO_MAX_MS + 1 }), AHORA_SERVIDOR).ok,
      false,
    );
    // 5 s → máximo 5*300 + 1000 = 2500 pts.
    assert.equal(
      validarEnvioRanking(envioValido({ tiempoMs: 5000, puntos: 2500 }), AHORA_SERVIDOR).ok,
      true,
    );
    assert.equal(
      validarEnvioRanking(envioValido({ tiempoMs: 5000, puntos: 2501 }), AHORA_SERVIDOR).ok,
      false,
    );
  });

  it('rechaza jugadorId vacío, ausente o datos no objeto', () => {
    assert.equal(validarEnvioRanking(envioValido({ jugadorId: '   ' }), AHORA_SERVIDOR).ok, false);
    assert.equal(validarEnvioRanking({ nombre: 'Alex' }, AHORA_SERVIDOR).ok, false);
    assert.equal(validarEnvioRanking(null, AHORA_SERVIDOR).ok, false);
    assert.equal(validarEnvioRanking('texto', AHORA_SERVIDOR).ok, false);
  });
});

describe('ranking: construirEnvioRanking', () => {
  it('devuelve null si no se completaron las 3 metas o no hay tiempo', () => {
    const base = {
      jugadorId: 'jugador-1',
      nombre: 'Alex',
      dia: claveHoyLima(),
      tiempoMs: 83400,
      puntos: 1200,
    };
    assert.equal(construirEnvioRanking({ ...base, metasCompletadas: 2 }), null);
    assert.equal(construirEnvioRanking({ ...base, metasCompletadas: 3, tiempoMs: null }), null);
  });

  it('construye un envío válido con la dificultad derivada de la semilla', () => {
    const envio = construirEnvioRanking({
      jugadorId: 'jugador-1',
      nombre: 'Alex',
      dia: claveHoyLima(),
      tiempoMs: 83400,
      puntos: 1200,
      metasCompletadas: 3,
    });
    assert.ok(envio);
    assert.equal(envio.dificultad, varianteReto(envio.seed).dificultad);
    assert.equal(envio.dia, claveHoyLima());
    assert.equal(envio.seed, semillaDeClave(envio.dia));
  });
});

describe('ranking: orden y mejor por jugador', () => {
  it('ordena por tiempo asc, puntos desc y llegada asc; asigna posiciones', () => {
    const ordenadas = ordenarRanking([
      envioValido({ jugadorId: 'a', tiempoMs: 60000, puntos: 500, llegada: '2026-12-03T10:00:00Z' }),
      envioValido({ jugadorId: 'b', tiempoMs: 50000, puntos: 300, llegada: '2026-12-03T10:01:00Z' }),
      envioValido({ jugadorId: 'c', tiempoMs: 50000, puntos: 900, llegada: '2026-12-03T10:02:00Z' }),
      envioValido({ jugadorId: 'd', tiempoMs: 50000, puntos: 900, llegada: '2026-12-03T09:59:00Z' }),
    ]);
    assert.deepEqual(
      ordenadas.map((e) => e.jugadorId),
      ['d', 'c', 'b', 'a'],
    );
    assert.deepEqual(
      ordenadas.map((e) => e.posicion),
      [1, 2, 3, 4],
    );
    // compararRanking: el primero es estrictamente mejor que el último.
    assert.ok(compararRanking(ordenadas[0], ordenadas[3]) < 0);
    assert.ok(compararRanking(ordenadas[3], ordenadas[0]) > 0);
  });

  it('mejorPorJugador conserva el mejor tiempo de cada jugador/día/dificultad', () => {
    const mejores = mejorPorJugador([
      envioValido({ jugadorId: 'a', tiempoMs: 90000 }),
      envioValido({ jugadorId: 'a', tiempoMs: 70000, puntos: 100 }),
      envioValido({ jugadorId: 'b', tiempoMs: 80000 }),
      // Otro día: cuenta como clave distinta aunque sea el mismo jugador.
      envioValido({ jugadorId: 'a', tiempoMs: 120000, dia: desplazarClave(DIA, -1) }),
    ]);
    assert.equal(mejores.length, 3);
    const deA = mejores.find((e) => e.jugadorId === 'a' && e.dia === DIA);
    assert.equal(deA?.tiempoMs, 70000);
  });
});
