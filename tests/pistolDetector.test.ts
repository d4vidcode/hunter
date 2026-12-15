import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  alphaAdaptativo,
  computeGunRay,
  detectPistolGesture,
  isFingerExtended,
  mergeRecoilConfig,
  RECOIL_CONFIG,
  RecoilDetector,
  type RecoilSample,
} from '../src/vision/pistolDetector.ts';

type ManoKind = 'valid' | 'validThumbDown' | 'open' | 'fist';

/** Mano sintética de 21 landmarks [x, y] por índice (muñeca = 0). */
function makeHand(kind: ManoKind, offsetX = 0): NormalizedLandmark[] {
  const base: Array<[number, number]> = [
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
  if (kind === 'validThumbDown') {
    base[2] = [0.41, 0.68];
    base[3] = [0.44, 0.64];
    base[4] = [0.48, 0.62];
  }
  if (kind === 'open') {
    base[10] = [0.49, 0.54];
    base[11] = [0.49, 0.45];
    base[12] = [0.5, 0.36];
    base[18] = [0.58, 0.58];
    base[19] = [0.6, 0.51];
    base[20] = [0.62, 0.44];
  }
  if (kind === 'fist') {
    base[4] = [0.5, 0.66];
    base[6] = [0.45, 0.72];
    base[7] = [0.47, 0.78];
    base[8] = [0.5, 0.75];
    base[10] = [0.49, 0.71];
    base[11] = [0.5, 0.78];
    base[12] = [0.52, 0.75];
    base[14] = [0.53, 0.71];
    base[15] = [0.54, 0.78];
    base[16] = [0.55, 0.75];
    base[18] = [0.57, 0.72];
    base[19] = [0.58, 0.78];
    base[20] = [0.59, 0.75];
  }
  return base.map(([x, y]) => ({ x: x + offsetX, y, z: 0 }));
}

const muestra = (t: number, palmX: number, thumb: number): RecoilSample => ({
  timestamp: t,
  palmCenter: { x: palmX, y: 0.5 },
  thumbExtension: thumb,
  aimDirection: { x: 1, y: 0 },
  confidence: 0.9,
});

describe('isFingerExtended', () => {
  it('índice extendido puntúa alto y medio plegado bajo', () => {
    const hand = makeHand('valid');
    assert.ok(isFingerExtended(hand, 5) > 0.8);
    assert.ok(isFingerExtended(hand, 13) > 0.8);
    assert.ok(isFingerExtended(hand, 9) < 0.5);
    assert.ok(isFingerExtended(hand, 17) < 0.5);
  });

  it('pulgar arriba puntúa más que pulgar abajo', () => {
    const up = isFingerExtended(makeHand('valid'), 1);
    const down = isFingerExtended(makeHand('validThumbDown'), 1);
    assert.ok(up > down, `${up} > ${down}`);
  });

  it('sin landmarks suficientes devuelve 0', () => {
    assert.equal(isFingerExtended([], 5), 0);
  });

  it('índice apuntando hacia la cámara (escorzo) sigue extendido gracias a z', () => {
    const hand = makeHand('valid');
    // Índice recto en 3D pero casi degenerado en 2D: solo avanza en profundidad.
    hand[5] = { x: 0.5, y: 0.6, z: 0 };
    hand[6] = { x: 0.5, y: 0.55, z: -0.08 };
    hand[7] = { x: 0.5, y: 0.55, z: -0.16 };
    hand[8] = { x: 0.5, y: 0.55, z: -0.24 };
    assert.ok(isFingerExtended(hand, 5) > 0.8, `ext=${isFingerExtended(hand, 5)}`);
  });
});

describe('detectPistolGesture', () => {
  it('mano pistola válida → isPistol true y confianza > 0.8', () => {
    const det = detectPistolGesture(makeHand('valid'), null, 1000);
    assert.equal(det.isPistol, true);
    assert.ok(det.confidence > 0.8, `confidence=${det.confidence}`);
  });

  it('pulgar abajo también es pistola (pulgar opcional)', () => {
    const det = detectPistolGesture(makeHand('validThumbDown'), null, 1000);
    assert.equal(det.isPistol, true);
    assert.ok(det.confidence > 0.7, `confidence=${det.confidence}`);
  });

  it('mano abierta → isPistol false', () => {
    const det = detectPistolGesture(makeHand('open'), null, 1000);
    assert.equal(det.isPistol, false);
  });

  it('puño → isPistol false', () => {
    const det = detectPistolGesture(makeHand('fist'), null, 1000);
    assert.equal(det.isPistol, false);
    assert.ok(det.confidence < 0.7, `confidence=${det.confidence}`);
  });

  it('aimPoint es el promedio ponderado espejado de índice y anular', () => {
    const hand = makeHand('valid');
    const det = detectPistolGesture(hand, null, 1000);
    const esperadoX = 1 - (hand[8].x * 0.65 + hand[16].x * 0.35);
    const esperadoY = hand[8].y * 0.65 + hand[16].y * 0.35;
    assert.ok(Math.abs(det.aimPoint.x - esperadoX) < 1e-9);
    assert.ok(Math.abs(det.aimPoint.y - esperadoY) < 1e-9);
    assert.ok(Math.abs(det.indexTip.x - (1 - hand[8].x)) < 1e-9);
    assert.ok(Math.abs(det.ringTip.x - (1 - hand[16].x)) < 1e-9);
  });

  it('velocity refleja el desplazamiento de la palma (espejado)', () => {
    const antes = detectPistolGesture(makeHand('valid'), null, 1000);
    const despues = detectPistolGesture(
      makeHand('valid', 0.05),
      {
        palmCenter: antes.palmCenter,
        timestamp: 1000,
      },
      1100,
    );
    assert.ok(Math.abs(despues.velocity.vx + 0.5) < 1e-6, `vx=${despues.velocity.vx}`);
    assert.ok(Math.abs(despues.velocity.vy) < 1e-6);
  });

  it('sin frame previo la velocidad es cero', () => {
    const det = detectPistolGesture(makeHand('valid'), null, 1000);
    assert.deepEqual(det.velocity, { vx: 0, vy: 0 });
  });

  it('mirror:false (modo zurdo) invierte la mira en X respecto al espejado por defecto', () => {
    const mano = makeHand('valid');
    const normal = detectPistolGesture(mano, null, 1000);
    const zurdo = detectPistolGesture(mano, null, 1000, { mirror: false });
    assert.ok(Math.abs(zurdo.aimPoint.x - (1 - normal.aimPoint.x)) < 1e-9);
    assert.ok(Math.abs(zurdo.aimPoint.y - normal.aimPoint.y) < 1e-9);
    assert.ok(Math.abs(zurdo.indexTip.x - (1 - normal.indexTip.x)) < 1e-9);
    assert.ok(Math.abs(zurdo.palmCenter.x - (1 - normal.palmCenter.x)) < 1e-9);
    // La confianza del gesto no depende del espejado.
    assert.ok(Math.abs(zurdo.confidence - normal.confidence) < 1e-9);
  });

  it('computeGunRay: dedo hacia la cámara → la mira ≈ la yema (apuntar = señalar)', () => {
    const rayo = computeGunRay({ x: 0.5, y: 0.5, z: 0 }, { x: 0.51, y: 0.49, z: -0.28 });
    assert.ok(rayo.direction.z < -0.9, `dirZ=${rayo.direction.z}`);
    assert.ok(Math.abs(rayo.aimPoint.x - rayo.muzzlePoint.x) < 0.05);
    assert.ok(Math.abs(rayo.aimPoint.y - rayo.muzzlePoint.y) < 0.05);
    assert.ok(Math.abs(rayo.muzzlePoint.x - 0.49) < 1e-9);
  });

  it('computeGunRay: dedo horizontal → la mira se adelanta en su dirección (y mirror la invierte)', () => {
    const base = { x: 0.3, y: 0.5, z: 0 };
    const punta = { x: 0.45, y: 0.5, z: 0 };
    const espejado = computeGunRay(base, punta);
    assert.ok(Math.abs(espejado.direction.x + 1) < 1e-9);
    assert.ok(Math.abs(espejado.muzzlePoint.x - 0.55) < 1e-9);
    // extensión = 0,15 × 2,8 = 0,42 a la izquierda; ganancia centrada ×1,3:
    // cruda 0,13 → 0,5 + (0,13−0,5)×1,3 = 0,019 (los bordes cuestan menos)
    assert.ok(Math.abs(espejado.aimPoint.x - 0.019) < 1e-6, `aimX=${espejado.aimPoint.x}`);
    const zurdo = computeGunRay(base, punta, { mirror: false });
    assert.ok(Math.abs(zurdo.aimPoint.x - 0.981) < 1e-6, `aimX=${zurdo.aimPoint.x}`);
  });

  it('computeGunRay: dirección unitaria y la mira más allá de la yema en diagonal', () => {
    const rayo = computeGunRay({ x: 0.4, y: 0.6, z: 0 }, { x: 0.5, y: 0.5, z: -0.1 });
    const len = Math.hypot(rayo.direction.x, rayo.direction.y, rayo.direction.z);
    assert.ok(Math.abs(len - 1) < 1e-9);
    // crudo apunta a la derecha-arriba: espejado → izquierda-arriba de la yema
    assert.ok(rayo.aimPoint.x < rayo.muzzlePoint.x);
    assert.ok(rayo.aimPoint.y < rayo.muzzlePoint.y);
  });

  it('detectPistolGesture expone gunAimPoint/muzzlePoint coherentes con el índice', () => {
    const hand = makeHand('valid');
    const det = detectPistolGesture(hand, null, 1000);
    const rayo = computeGunRay(hand[5], hand[8]);
    assert.ok(Math.abs(det.gunAimPoint.x - rayo.aimPoint.x) < 1e-9);
    assert.ok(Math.abs(det.gunAimPoint.y - rayo.aimPoint.y) < 1e-9);
    assert.ok(Math.abs(det.muzzlePoint.x - det.indexTip.x) < 1e-9);
    assert.ok(Math.abs(det.gunDirection.y - rayo.direction.y) < 1e-9);
  });

  it('thumbToIndexRatio (a segmento): lejos con el pulgar arriba, cerca con el puño', () => {
    const valida = detectPistolGesture(makeHand('valid'), null, 1000);
    assert.ok(valida.thumbToIndexRatio > 0.55, `ratio=${valida.thumbToIndexRatio}`);
    const puno = detectPistolGesture(makeHand('fist'), null, 1000);
    assert.ok(puno.thumbToIndexRatio < 0.4, `ratio=${puno.thumbToIndexRatio}`);
  });
});

describe('RecoilDetector', () => {
  it('bajar la extensión del pulgar SIN acercarlo al índice NO dispara; acercarlo sí', () => {
    const det = new RecoilDetector();
    const lejos = (t: number, ext: number) => ({
      ...muestra(t, 0.5, ext),
      thumbToIndexRatio: 0.65,
    });
    const cerca = (t: number, ext: number) => ({
      ...muestra(t, 0.5, ext),
      thumbToIndexRatio: 0.18,
    });
    assert.equal(det.push(lejos(0, 0.9)), null);
    assert.equal(det.push(lejos(16, 0.9)), null);
    // La extensión cae en picado, pero el pulgar sigue LEJOS del índice: nada.
    assert.equal(det.push(lejos(32, 0.25)), null);
    assert.equal(det.push(lejos(48, 0.25)), null);
    // Ahora el pulgar se acerca al índice: dispara al segundo frame junto.
    assert.equal(det.push(cerca(64, 0.25)), null);
    assert.equal(det.push(cerca(80, 0.25))?.signal, 'gatillo');
    assert.equal(det.push(cerca(96, 0.25)), null);
    // Rearme al alejar el pulgar y volver a acercarlo.
    assert.equal(det.push(lejos(112, 0.9)), null);
    assert.equal(det.push(cerca(128, 0.25)), null);
    assert.equal(det.push(cerca(144, 0.25))?.signal, 'gatillo');
  });

  it('micro-empujón rápido dispara una sola vez por flanco de subida (solo si se activa)', () => {
    const det = new RecoilDetector({ signals: { microEmpuje: true } });
    assert.equal(det.push(muestra(0, 0.5, 0.3)), null);
    const primero = det.push(muestra(16, 0.51, 0.3));
    assert.equal(primero?.signal, 'micro-empuje');
    // Sigue moviéndose rápido: sin flanco nuevo no hay segundo disparo.
    assert.equal(det.push(muestra(32, 0.52, 0.3)), null);
    assert.equal(det.push(muestra(48, 0.53, 0.3)), null);
  });

  it('movimiento suave no genera disparos fantasma', () => {
    const det = new RecoilDetector();
    for (let i = 0; i < 6; i++) {
      assert.equal(det.push(muestra(i * 16, 0.5 + i * 0.001, 0.3)), null);
    }
  });

  it('mover o retroceder la mano rápido NO dispara (sin acercar el pulgar)', () => {
    const det = new RecoilDetector();
    const lejos = (t: number, x: number) => ({
      ...muestra(t, x, 0.3),
      thumbToIndexRatio: 0.65,
    });
    assert.equal(det.push(lejos(0, 0.5)), null);
    assert.equal(det.push(lejos(16, 0.51)), null); // avance rápido: sin disparo
    assert.equal(det.push(lejos(32, 0.52)), null);
    assert.equal(det.push(lejos(48, 0.51)), null); // retroceso de la mano: sin disparo
    assert.equal(det.push(lejos(64, 0.5)), null);
  });

  it('micro-tirón funciona al activarlo en la configuración', () => {
    const det = new RecoilDetector({
      signals: { pulgar: false, microEmpuje: false, microTiron: true },
    });
    assert.equal(det.push(muestra(0, 0.5, 0.3)), null);
    assert.equal(det.push(muestra(16, 0.51, 0.3)), null);
    assert.equal(det.push(muestra(32, 0.52, 0.3)), null);
    const evento = det.push(muestra(48, 0.51, 0.3));
    assert.equal(evento?.signal, 'micro-tiron');
  });

  it('configuración por defecto: solo el gatillo; extensión, micro-empujón y tirón no', () => {
    assert.equal(RECOIL_CONFIG.signals.pulgar, false);
    assert.equal(RECOIL_CONFIG.signals.gatillo, true);
    // B desactivada: disparaba sola al mover la mano para apuntar.
    assert.equal(RECOIL_CONFIG.signals.microEmpuje, false);
    assert.equal(RECOIL_CONFIG.signals.microTiron, false);
    assert.equal(RECOIL_CONFIG.cooldownMs, 180);
    const merged = mergeRecoilConfig({ signals: { microTiron: true } });
    assert.equal(merged.signals.microTiron, true);
    assert.equal(merged.signals.pulgar, false);
    assert.equal(merged.gatillo.windowMs, RECOIL_CONFIG.gatillo.windowMs);
  });

  it('gatillo: bajar el pulgar junto al índice dispara una sola vez (2º frame junto)', () => {
    const det = new RecoilDetector();
    const lejos = (t: number) => ({ ...muestra(t, 0.5, 0.3), thumbToIndexRatio: 0.65 });
    const cerca = (t: number) => ({ ...muestra(t, 0.5, 0.3), thumbToIndexRatio: 0.18 });
    assert.equal(det.push(lejos(0)), null);
    assert.equal(det.push(lejos(16)), null);
    assert.equal(det.push(cerca(32)), null);
    assert.equal(det.push(cerca(48))?.signal, 'gatillo');
    // Sigue junto al índice: no repite hasta volver a alejar el pulgar.
    assert.equal(det.push(cerca(64)), null);
    assert.equal(det.push(lejos(80)), null);
    assert.equal(det.push(cerca(96)), null);
    assert.equal(det.push(cerca(112))?.signal, 'gatillo');
  });

  it('gatillo: un parpadeo de un frame junto al índice NO dispara (jitter al mover la mano)', () => {
    const det = new RecoilDetector();
    const en = (t: number, ratio: number) => ({
      ...muestra(t, 0.5, 0.3),
      thumbToIndexRatio: ratio,
    });
    assert.equal(det.push(en(0, 0.65)), null);
    assert.equal(det.push(en(16, 0.65)), null);
    assert.equal(det.push(en(32, 0.18)), null); // un solo frame junto: jitter
    assert.equal(det.push(en(48, 0.45)), null); // se aleja: racha reset
    assert.equal(det.push(en(64, 0.18)), null); // otro frame aislado: tampoco
    assert.equal(det.push(en(80, 0.5)), null);
  });

  it('gatillo: acercar el pulgar despacio no dispara (fuera de ventana)', () => {
    const det = new RecoilDetector();
    const ratios: Array<[number, number]> = [
      [0, 0.65],
      [200, 0.6], // sigue >= farMin (0.48): se mantiene armado, pico a t=200
      [400, 0.45], // ni lejos ni cerca (nearMax 0.4): sin disparo ni refresco
      [700, 0.18], // 500 ms desde el último «lejos» > ventana 480 ms
    ];
    for (const [t, ratio] of ratios) {
      assert.equal(det.push({ ...muestra(t, 0.5, 0.3), thumbToIndexRatio: ratio }), null);
    }
  });

  it('gatillo: funciona aunque la señal de extensión esté desactivada', () => {
    const det = new RecoilDetector({ signals: { pulgar: false } });
    assert.equal(det.push({ ...muestra(0, 0.5, 0.3), thumbToIndexRatio: 0.65 }), null);
    assert.equal(det.push({ ...muestra(16, 0.5, 0.3), thumbToIndexRatio: 0.18 }), null);
    assert.equal(
      det.push({ ...muestra(32, 0.5, 0.3), thumbToIndexRatio: 0.18 })?.signal,
      'gatillo',
    );
  });

  it('umbrales permisivos: la extensión sola no dispara; el gatillo 0,60→0,30 sí', () => {
    const soloExtension = new RecoilDetector();
    assert.equal(soloExtension.push(muestra(0, 0.5, 0.62)), null);
    assert.equal(soloExtension.push(muestra(100, 0.5, 0.38)), null);

    const porGatillo = new RecoilDetector();
    assert.equal(porGatillo.push({ ...muestra(0, 0.5, 0.3), thumbToIndexRatio: 0.6 }), null);
    assert.equal(porGatillo.push({ ...muestra(200, 0.5, 0.3), thumbToIndexRatio: 0.3 }), null);
    assert.equal(
      porGatillo.push({ ...muestra(216, 0.5, 0.3), thumbToIndexRatio: 0.3 })?.signal,
      'gatillo',
    );
  });

  it('micro-empujón lateral (apuntar rápido de lado) NO dispara: exige alinearse con el cañón', () => {
    const det = new RecoilDetector({
      signals: { microEmpuje: true, pulgar: false, gatillo: false },
    });
    const lateral = (t: number, palmY: number) => ({
      ...muestra(t, 0.5, 0.3),
      palmCenter: { x: 0.5, y: palmY },
    });
    assert.equal(det.push(lateral(0, 0.5)), null);
    // 0,01 en 16 ms = 0,625 u/s en Y, pero el cañón apunta en +X: no es disparo.
    assert.equal(det.push(lateral(16, 0.51)), null);
  });
});

describe('alphaAdaptativo (anti-vibración de la mira)', () => {
  it('mano quieta → alfa mínimo; movimiento rápido → alfa máximo', () => {
    assert.ok(Math.abs(alphaAdaptativo(0) - 0.165) < 1e-9);
    assert.ok(Math.abs(alphaAdaptativo(0.05) - 0.165) < 1e-9);
    assert.ok(Math.abs(alphaAdaptativo(2) - 0.75) < 1e-9);
    assert.ok(Math.abs(alphaAdaptativo(10) - 0.75) < 1e-9);
  });

  it('es monótona con la rapidez y respeta el techo al cambiarlo', () => {
    const media = alphaAdaptativo(0.65);
    assert.ok(media > alphaAdaptativo(0.05) && media < 0.75, `media=${media}`);
    assert.ok(Math.abs(media - 0.4575) < 1e-9);
    assert.ok(Math.abs(alphaAdaptativo(0, 0.5) - 0.11) < 1e-9);
    assert.ok(Math.abs(alphaAdaptativo(5, 0.5) - 0.5) < 1e-9);
  });
});
