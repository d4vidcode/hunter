import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LandmarkFilter } from '../src/vision/landmarkFilter.ts';
import {
  detectPistolGesture,
  RecoilDetector,
  type RecoilSample,
} from '../src/vision/pistolDetector.ts';

/** 21 puntos diagonales que se desplazan con dx (para medir el filtro). */
const manoPuntos = (dx: number) =>
  Array.from({ length: 21 }, (_, i) => ({ x: 0.3 + i * 0.01 + dx, y: 0.4, z: 0 }));

const BASE_PISTOLA: Array<[number, number]> = [
  [0.5, 0.82], // 0 muñeca
  [0.42, 0.74], // 1 pulgar CMC
  [0.39, 0.68], // 2 pulgar MCP
  [0.36, 0.61], // 3 pulgar IP
  [0.33, 0.53], // 4 pulgar TIP (arriba)
  [0.44, 0.66], // 5 índice MCP
  [0.45, 0.56], // 6 índice PIP
  [0.46, 0.47], // 7 índice DIP
  [0.47, 0.38], // 8 índice TIP
  [0.48, 0.64], // 9 medio MCP
  [0.49, 0.72], // 10 medio PIP (plegado)
  [0.47, 0.79], // 11 medio DIP
  [0.44, 0.76], // 12 medio TIP
  [0.52, 0.64], // 13 anular MCP
  [0.53, 0.55], // 14 anular PIP
  [0.54, 0.46], // 15 anular DIP
  [0.55, 0.37], // 16 anular TIP
  [0.56, 0.66], // 17 meñique MCP
  [0.58, 0.73], // 18 meñique PIP (plegado)
  [0.56, 0.8], // 19 meñique DIP
  [0.53, 0.77], // 20 meñique TIP
];
const PULGAR_ABAJO: Record<number, [number, number]> = {
  2: [0.41, 0.68],
  3: [0.44, 0.64],
  4: [0.48, 0.62],
};

/** Mano pistola sintética; blend 0 = pulgar arriba, 1 = junto al índice. */
function manoPistola(dx: number, blendPulgar: number) {
  return BASE_PISTOLA.map(([x, y], i) => {
    const abajo = PULGAR_ABAJO[i];
    return {
      x: (abajo ? x + (abajo[0] - x) * blendPulgar : x) + dx,
      y: abajo ? y + (abajo[1] - y) * blendPulgar : y,
      z: 0,
    };
  });
}

describe('LandmarkFilter (tracking)', () => {
  it('la primera detección se devuelve tal cual (copia, no referencia)', () => {
    const f = new LandmarkFilter();
    const entrada = manoPuntos(0);
    const r = f.update(entrada, 0);
    assert.equal(r.estado, 'tracking');
    assert.equal(r.edadMs, 0);
    assert.deepEqual(r.landmarks, entrada);
    assert.notEqual(r.landmarks?.[0], entrada[0]);
  });

  it('suaviza el jitter de una mano quieta sin mover la posición media', () => {
    const f = new LandmarkFilter();
    let maxDev = 0;
    for (let i = 0; i < 40; i++) {
      const off = (i % 2 === 0 ? 1 : -1) * 0.004;
      const r = f.update(manoPuntos(off), i * 16);
      if (i >= 10) {
        maxDev = Math.max(maxDev, Math.abs((r.landmarks?.[10].x ?? 0) - 0.4));
      }
    }
    // El crudo oscila ±0,004; el filtrado debe quedar muy por debajo.
    assert.ok(maxDev < 0.002, `maxDev=${maxDev}`);
  });

  it('sigue una rampa rápida sin retardo perceptible (lag < 0,01)', () => {
    const f = new LandmarkFilter();
    let maxLag = 0;
    let r = f.update(manoPuntos(0), 0);
    for (let i = 1; i <= 15; i++) {
      r = f.update(manoPuntos(i * 0.03), i * 16);
      const objetivo = 0.4 + i * 0.03;
      maxLag = Math.max(maxLag, Math.abs(objetivo - (r.landmarks?.[10].x ?? 0)));
    }
    assert.ok(maxLag < 0.01, `maxLag=${maxLag}`);
  });

  it('un salto brusco (movimiento del gatillo) se cubre casi en un frame', () => {
    const f = new LandmarkFilter();
    f.update(manoPuntos(0), 0);
    f.update(manoPuntos(0), 16);
    f.update(manoPuntos(0), 32);
    const r = f.update(manoPuntos(0.06), 48);
    const cubierto = ((r.landmarks?.[10].x ?? 0) - 0.4) / 0.06;
    assert.ok(cubierto > 0.85, `cubierto=${cubierto}`);
  });
});

describe('LandmarkFilter (puente de dropouts)', () => {
  /** Deja el filtro siguiendo una mano que avanza 0,5 u/s hacia +x. */
  function filtroEnMovimiento(): { f: LandmarkFilter; baseX: number; tBase: number } {
    const f = new LandmarkFilter();
    let r = f.update(manoPuntos(0), 0);
    for (let i = 1; i <= 20; i++) {
      r = f.update(manoPuntos(i * 0.008), i * 16);
    }
    return { f, baseX: r.landmarks?.[10].x ?? 0, tBase: 20 * 16 };
  }

  it('sin mano y sin historial devuelve lost', () => {
    const f = new LandmarkFilter();
    const r = f.update(null, 1000);
    assert.equal(r.estado, 'lost');
    assert.equal(r.landmarks, null);
  });

  it('extrapola la mano durante un dropout breve siguiendo su velocidad', () => {
    const { f, baseX, tBase } = filtroEnMovimiento();
    const r = f.update(null, tBase + 100);
    assert.equal(r.estado, 'predicted');
    assert.equal(r.edadMs, 100);
    const desp = (r.landmarks?.[10].x ?? 0) - baseX;
    assert.ok(desp > 0.015 && desp < 0.07, `desp=${desp}`);
  });

  it('la extrapolación se frena (incrementos decrecientes), no acelera', () => {
    const { f, baseX, tBase } = filtroEnMovimiento();
    const d100 = (f.update(null, tBase + 100).landmarks?.[10].x ?? 0) - baseX;
    const d200 = (f.update(null, tBase + 200).landmarks?.[10].x ?? 0) - baseX;
    assert.ok(d200 - d100 < d100, `primeros100=${d100} siguientes100=${d200 - d100}`);
  });

  it('el desplazamiento extrapolado está acotado aunque la mano fuera rápida', () => {
    const f = new LandmarkFilter();
    let r = f.update(manoPuntos(0), 0);
    for (let i = 1; i <= 10; i++) {
      r = f.update(manoPuntos(i * 0.05), i * 16);
    }
    const baseX = r.landmarks?.[10].x ?? 0;
    const p = f.update(null, 10 * 16 + 200);
    const desp = Math.abs((p.landmarks?.[10].x ?? 0) - baseX);
    assert.ok(desp <= 0.1001, `desp=${desp}`);
  });

  it('a los 220 ms el puente expira: lost y landmarks null', () => {
    const { f, tBase } = filtroEnMovimiento();
    assert.equal(f.update(null, tBase + 220).estado, 'predicted');
    const r = f.update(null, tBase + 221);
    assert.equal(r.estado, 'lost');
    assert.equal(r.landmarks, null);
  });

  it('tras expirar, la siguiente detección reinicia sin arrastrar la pose vieja', () => {
    const { f, tBase } = filtroEnMovimiento();
    f.update(null, tBase + 300);
    const r = f.update(manoPuntos(-0.25), tBase + 400);
    assert.equal(r.estado, 'tracking');
    assert.ok(Math.abs((r.landmarks?.[10].x ?? 0) - 0.15) < 1e-9);
  });

  it('al reaparecer tras un dropout la corrección se reparte (la mira no brinca)', () => {
    const { f, baseX, tBase } = filtroEnMovimiento();
    const predicho = f.update(null, tBase + 100).landmarks?.[10].x ?? 0;
    assert.ok(predicho > baseX);
    // La mano real reaparece parada por detrás de lo extrapolado (crudo x=0,50).
    const r0 = f.update(manoPuntos(0.1), tBase + 116);
    const x0 = r0.landmarks?.[10].x ?? 0;
    assert.equal(r0.estado, 'tracking');
    // Ni pegado al crudo (salto de golpe) ni todavía en lo predicho.
    assert.ok(x0 > 0.52 && x0 < predicho, `x0=${x0} predicho=${predicho}`);
    f.update(manoPuntos(0.1), tBase + 132);
    const r2 = f.update(manoPuntos(0.1), tBase + 148);
    assert.ok(Math.abs((r2.landmarks?.[10].x ?? 0) - 0.5) < 0.01, `x2=${r2.landmarks?.[10].x}`);
  });
});

describe('LandmarkFilter + pistola (sin disparos espurios en dropout)', () => {
  const muestra = (det: ReturnType<typeof detectPistolGesture>): RecoilSample => ({
    timestamp: det.timestamp,
    palmCenter: det.palmCenter,
    thumbExtension: det.fingerExtensions.pulgar,
    thumbToIndexRatio: det.thumbToIndexRatio,
    aimDirection: det.gunDirection,
    confidence: det.confidence,
  });

  it('con detección real, bajar el pulgar hasta el índice sí dispara', () => {
    const f = new LandmarkFilter();
    const recoil = new RecoilDetector();
    const eventos: string[] = [];
    const pasos: Array<[number, number]> = [
      [0, 0],
      [16, 0],
      [32, 0.4],
      [48, 0.6],
      [64, 0.8],
      [80, 0.8],
      [96, 0.8],
      [112, 0.8],
      [128, 0.8],
    ];
    for (const [t, blend] of pasos) {
      const r = f.update(manoPistola(0, blend), t);
      assert.equal(r.estado, 'tracking');
      const det = detectPistolGesture(r.landmarks ?? [], null, t);
      const evento = recoil.push(muestra(det));
      if (evento) eventos.push(evento.signal);
    }
    assert.deepEqual(eventos, ['gatillo']);
  });

  it('un dropout a mitad del gatillo NO fabrica el disparo (pose congelada + gate)', () => {
    const f = new LandmarkFilter();
    const recoil = new RecoilDetector();
    const eventos: string[] = [];
    // Pulgar arriba, mano avanzando despacio.
    let t = 0;
    let r = f.update(manoPistola(0, 0), t);
    for (let i = 1; i <= 4; i++) {
      t = i * 16;
      r = f.update(manoPistola(i * 0.002, 0), t);
      const evento = recoil.push(muestra(detectPistolGesture(r.landmarks ?? [], null, t)));
      if (evento) eventos.push(evento.signal);
    }
    // El pulgar baja: blend 0,4 aún no es «cerca»; 0,6 sí (1er frame junto,
    // el detector exige 2 consecutivos: si el dropout alimentara el recoil,
    // el frame predicho siguiente cerraría el disparo sin dedo real).
    t += 16;
    r = f.update(manoPistola(0.01, 0.4), t);
    assert.equal(recoil.push(muestra(detectPistolGesture(r.landmarks ?? [], null, t))), null);
    t += 16;
    r = f.update(manoPistola(0.012, 0.6), t);
    const detPreDropout = detectPistolGesture(r.landmarks ?? [], null, t);
    assert.ok(detPreDropout.thumbToIndexRatio <= 0.33, `ratio=${detPreDropout.thumbToIndexRatio}`);
    assert.equal(recoil.push(muestra(detPreDropout)), null);

    // Dropout: el puente extrapola pero NO articula el pulgar (la pose se
    // traslada entera: el ratio queda congelado en el último valor real).
    for (const extra of [50, 100, 150]) {
      const p = f.update(null, t + extra);
      assert.equal(p.estado, 'predicted');
      const detP = detectPistolGesture(p.landmarks ?? [], null, t + extra);
      assert.ok(
        Math.abs(detP.thumbToIndexRatio - detPreDropout.thumbToIndexRatio) < 0.01,
        `ratio predicho=${detP.thumbToIndexRatio} vs real=${detPreDropout.thumbToIndexRatio}`,
      );
      // Gate del hook: en frames predichos no se alimenta el recoil.
      if (p.estado === 'tracking') {
        const evento = recoil.push(muestra(detP));
        if (evento) eventos.push(evento.signal);
      }
    }
    assert.deepEqual(eventos, []);

    // El puente expira y, al reaparecer la mano con el pulgar arriba, nada dispara.
    assert.equal(f.update(null, t + 221).estado, 'lost');
    const r2 = f.update(manoPistola(0.05, 0), t + 300);
    assert.equal(r2.estado, 'tracking');
    assert.equal(
      recoil.push(muestra(detectPistolGesture(r2.landmarks ?? [], null, t + 300))),
      null,
    );
    assert.deepEqual(eventos, []);
  });
});
