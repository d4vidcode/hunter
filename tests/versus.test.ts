import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  aplicarSnapshot,
  compararResultados,
  esCodigoSalaValido,
  generarCodigoSala,
  idPeerDeSala,
  normalizarCodigoSala,
  parseVersusMessage,
  rivalHudDesdeSnapshot,
  semillaVersus,
  SNAPSHOT_VACIO,
  voyPorDelante,
  type VersusSnapshot,
} from '../src/game/versus.ts';

/** Random determinista simple (LCG) para generar códigos/seed repetibles. */
function randomSemilla(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 0x100000000;
  };
}

describe('versus: códigos de sala', () => {
  it('genera códigos de 6 caracteres del alfabeto sin ambigüedades', () => {
    const random = randomSemilla(42);
    for (let i = 0; i < 50; i++) {
      const codigo = generarCodigoSala(random);
      assert.equal(codigo.length, 6);
      assert.match(codigo, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
      assert.doesNotMatch(codigo, /[IO01]/);
    }
  });

  it('determinista: misma semilla de random → mismo código', () => {
    assert.equal(generarCodigoSala(randomSemilla(7)), generarCodigoSala(randomSemilla(7)));
  });

  it('normaliza minúsculas, espacios y guiones; recorta a 6', () => {
    assert.equal(normalizarCodigoSala(' k7-qx2m '), 'K7QX2M');
    assert.equal(normalizarCodigoSala('K7QX2MZZZ'), 'K7QX2M');
    assert.equal(normalizarCodigoSala('io01'), '');
    assert.equal(normalizarCodigoSala('ab-2'), 'AB2');
  });

  it('valida códigos completos tras normalizar', () => {
    assert.equal(esCodigoSalaValido('K7QX2M'), true);
    assert.equal(esCodigoSalaValido('k7qx2m'), true);
    assert.equal(esCodigoSalaValido('K7QX2'), false);
    assert.equal(esCodigoSalaValido(''), false);
  });

  it('el id de PeerJS lleva el prefijo y el código normalizado', () => {
    assert.equal(idPeerDeSala('k7qx2m'), 'hunter-vs1-K7QX2M');
  });
});

describe('versus: semilla de partida', () => {
  it('siempre es un entero uint32', () => {
    const random = randomSemilla(1234);
    for (let i = 0; i < 50; i++) {
      const seed = semillaVersus(random);
      assert.ok(Number.isInteger(seed));
      assert.ok(seed >= 0 && seed <= 0xffffffff);
    }
  });
});

describe('versus: parseo de mensajes del rival', () => {
  it('acepta mensajes bien formados', () => {
    assert.deepEqual(parseVersusMessage({ type: 'start', seed: 123 }), { type: 'start', seed: 123 });
    assert.deepEqual(parseVersusMessage({ type: 'rematch', seed: 0xffffffff }), {
      type: 'rematch',
      seed: 0xffffffff,
    });
    assert.deepEqual(
      parseVersusMessage({ type: 'score', seq: 3, score: 250.7, round: 2, hits: 4, finished: true }),
      { type: 'score', seq: 3, score: 250, round: 2, hits: 4, finished: true },
    );
    assert.deepEqual(parseVersusMessage({ type: 'rematch-request' }), { type: 'rematch-request' });
    assert.deepEqual(parseVersusMessage({ type: 'leave' }), { type: 'leave' });
  });

  it('rechaza datos malformados sin lanzar', () => {
    assert.equal(parseVersusMessage(null), null);
    assert.equal(parseVersusMessage('start'), null);
    assert.equal(parseVersusMessage({ type: 'otro' }), null);
    assert.equal(parseVersusMessage({ type: 'start' }), null);
    assert.equal(parseVersusMessage({ type: 'start', seed: -1 }), null);
    assert.equal(parseVersusMessage({ type: 'start', seed: Number.NaN }), null);
    assert.equal(parseVersusMessage({ type: 'score', seq: 1, score: -5, round: 1, hits: 0 }), null);
    assert.equal(parseVersusMessage({ type: 'score', seq: '1', score: 0, round: 1, hits: 0 }), null);
  });

  it('finished solo es true con boolean true expreso', () => {
    const mensaje = parseVersusMessage({ type: 'score', seq: 1, score: 0, round: 1, hits: 0, finished: 1 });
    assert.equal(mensaje?.type, 'score');
    assert.equal(mensaje?.type === 'score' ? mensaje.finished : null, false);
  });
});

describe('versus: snapshots del rival', () => {
  it('aplica solo secuencias nuevas y nunca retrocede el marcador', () => {
    const primero = aplicarSnapshot(SNAPSHOT_VACIO, -1, {
      type: 'score', seq: 0, score: 100, round: 1, hits: 1, finished: false,
    });
    assert.deepEqual(primero, {
      snapshot: { score: 100, round: 1, hits: 1, finished: false },
      seq: 0,
    });
    // Duplicado/obsoleto: se ignora.
    assert.equal(
      aplicarSnapshot(primero!.snapshot, primero!.seq, {
        type: 'score', seq: 0, score: 9999, round: 9, hits: 9, finished: true,
      }),
      null,
    );
    // Secuencia nueva con valores menores (reordenación): no retrocede.
    const segundo = aplicarSnapshot(primero!.snapshot, primero!.seq, {
      type: 'score', seq: 1, score: 50, round: 1, hits: 1, finished: true,
    });
    assert.deepEqual(segundo?.snapshot, { score: 100, round: 1, hits: 1, finished: true });
  });

  it('rivalHudDesdeSnapshot refleja el marcador o null sin datos', () => {
    assert.equal(rivalHudDesdeSnapshot(null), null);
    assert.deepEqual(rivalHudDesdeSnapshot({ score: 300, round: 2, hits: 5, finished: false }), {
      puntuacion: 300,
      ronda: 2,
      terminado: false,
    });
  });
});

describe('versus: comparación de resultados', () => {
  const fin = (score: number, round: number, hits: number): VersusSnapshot => ({
    score,
    round,
    hits,
    finished: true,
  });

  it('gana quien tiene más puntos; desempate por ronda y aciertos', () => {
    assert.equal(compararResultados(fin(500, 2, 5), fin(300, 4, 9)), 'yo');
    assert.equal(compararResultados(fin(300, 4, 9), fin(500, 2, 5)), 'rival');
    assert.equal(compararResultados(fin(300, 3, 5), fin(300, 2, 9)), 'yo');
    assert.equal(compararResultados(fin(300, 2, 9), fin(300, 3, 5)), 'rival');
    assert.equal(compararResultados(fin(300, 2, 9), fin(300, 2, 5)), 'yo');
    assert.equal(compararResultados(fin(300, 2, 5), fin(300, 2, 5)), 'empate');
  });

  it('sin terminar ambos no hay ganador', () => {
    assert.equal(compararResultados(fin(500, 2, 5), { ...fin(300, 2, 5), finished: false }), null);
    assert.equal(compararResultados({ ...fin(500, 2, 5), finished: false }, fin(300, 2, 5)), null);
  });

  it('voyPorDelante solo con más puntos', () => {
    assert.equal(voyPorDelante(fin(200, 1, 2), fin(100, 5, 9)), true);
    assert.equal(voyPorDelante(fin(100, 1, 2), fin(100, 5, 9)), false);
  });
});
