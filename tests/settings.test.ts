import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeCalibration,
  effectiveRecoilConfig,
  loadSettings,
  sanitizeSettings,
  saveSettings,
  SETTINGS_STORAGE_KEY,
  type CalibrationSample,
} from '../src/settings.ts';
import { RECOIL_CONFIG, RecoilDetector } from '../src/vision/pistolDetector.ts';

function muestras(
  palmSpeed: number,
  thumb: number,
  confidence: number,
  n = 20,
): CalibrationSample[] {
  return Array.from({ length: n }, () => ({ palmSpeed, thumbExtension: thumb, confidence }));
}

describe('calibración Fase 6C: de las muestras a la sensibilidad', () => {
  it('mano lenta → más sensible (basta un gesto suave)', () => {
    const r = computeCalibration(muestras(0.3, 0.8, 0.9));
    assert.equal(r.recoilSensitivity, 1.45);
    assert.equal(r.thumbReliable, true);
    assert.equal(r.samples, 20);
  });

  it('mano brusca → menos sensible (se exigen gestos más claros)', () => {
    const r = computeCalibration(muestras(2.2, 0.8, 0.9));
    assert.equal(r.recoilSensitivity, 0.8);
  });

  it('pulgar que nunca despega → no fiable por extensión', () => {
    const r = computeCalibration(muestras(0.9, 0.3, 0.9));
    assert.equal(r.thumbReliable, false);
    assert.equal(r.maxThumbExtension, 0.3);
  });

  it('confianza media baja suma sensibilidad', () => {
    const r = computeCalibration(muestras(0.9, 0.8, 0.6));
    assert.equal(r.recoilSensitivity, 1.15);
  });

  it('sin muestras devuelve los valores por defecto', () => {
    const r = computeCalibration([]);
    assert.equal(r.recoilSensitivity, 1);
    assert.equal(r.thumbReliable, true);
    assert.equal(r.samples, 0);
    assert.equal(r.thumbFar, null);
    assert.equal(r.thumbNear, null);
  });

  it('el recorrido del pulgar en la calibración fija los umbrales del gatillo', () => {
    const recorridas: CalibrationSample[] = Array.from({ length: 40 }, (_, i) => ({
      confidence: 0.9,
      palmSpeed: 0.9,
      thumbExtension: 0.6,
      thumbToIndexRatio: i % 2 ? 0.18 : 0.66,
    }));
    const r = computeCalibration(recorridas);
    assert.ok(r.thumbFar !== null && r.thumbNear !== null);
    assert.ok(r.thumbFar > r.thumbNear + 0.15, `far=${r.thumbFar} near=${r.thumbNear}`);
    assert.ok(r.thumbFar >= 0.38 && r.thumbFar <= 0.62);
    assert.ok(r.thumbNear >= 0.15 && r.thumbNear <= 0.42);
  });

  it('sin recorrido del pulgar no hay umbrales personales del gatillo', () => {
    const quieto: CalibrationSample[] = Array.from({ length: 20 }, () => ({
      confidence: 0.9,
      palmSpeed: 0.9,
      thumbExtension: 0.6,
      thumbToIndexRatio: 0.5,
    }));
    const r = computeCalibration(quieto);
    assert.equal(r.thumbFar, null);
    assert.equal(r.thumbNear, null);
    assert.equal(computeCalibration(muestras(0.9, 0.8, 0.9)).thumbFar, null);
  });
});

describe('effectiveRecoilConfig: la sensibilidad afecta claramente al disparo', () => {
  it('sensibilidad alta baja los umbrales; baja los sube', () => {
    const alta = effectiveRecoilConfig(2, true);
    const baja = effectiveRecoilConfig(0.5, true);
    // Señal única: el gatillo por proximidad. Ni extensión ni movimiento.
    assert.equal(alta.signals.gatillo, true);
    assert.equal(alta.signals.pulgar, false);
    assert.equal(alta.signals.microEmpuje, false);
    assert.equal(alta.signals.microTiron, false);
    assert.equal(baja.signals.gatillo, true);
    assert.equal(baja.signals.microEmpuje, false);
    // Gatillo: con sensibilidad alta arma antes y exige menos caída, pero
    // far/near NUNCA se solapan (hueco >= 0,12) y la caída mínima siempre cabe
    // en ese hueco: un pico justo en farMin puede disparar.
    assert.ok(alta.gatillo.farMin < RECOIL_CONFIG.gatillo.farMin);
    assert.ok(alta.gatillo.minDrop < RECOIL_CONFIG.gatillo.minDrop);
    assert.ok(alta.gatillo.farMin - alta.gatillo.nearMax >= 0.12);
    assert.ok(alta.gatillo.minDrop <= (alta.gatillo.farMin - alta.gatillo.nearMax) * 0.86);
    assert.ok(baja.gatillo.farMin > RECOIL_CONFIG.gatillo.farMin);
    assert.ok(baja.gatillo.farMin - baja.gatillo.nearMax >= 0.12);
    assert.ok(baja.gatillo.minDrop <= (baja.gatillo.farMin - baja.gatillo.nearMax) * 0.86);
  });

  it('con sensibilidad alta, un pico justo en farMin sí puede disparar (caída viable)', () => {
    const cfg = effectiveRecoilConfig(2, true);
    const det = new RecoilDetector(cfg);
    const en = (t: number, ratio: number) => ({
      timestamp: t,
      palmCenter: { x: 0.5, y: 0.5 },
      thumbExtension: 0.3,
      thumbToIndexRatio: ratio,
      aimDirection: { x: 1, y: 0 },
      confidence: 0.9,
    });
    assert.equal(det.push(en(0, cfg.gatillo.farMin)), null);
    assert.equal(det.push(en(16, cfg.gatillo.nearMax)), null);
    assert.equal(det.push(en(56, cfg.gatillo.nearMax)), null);
    assert.equal(det.push(en(96, cfg.gatillo.nearMax))?.signal, 'gatillo');
  });

  it('sin pulgar fiable: solo gatillo reforzado; el movimiento nunca dispara', () => {
    const cfg = effectiveRecoilConfig(1, false);
    assert.equal(cfg.signals.pulgar, false);
    assert.equal(cfg.signals.gatillo, true);
    assert.ok(cfg.gatillo.nearMax > RECOIL_CONFIG.gatillo.nearMax);
    assert.equal(cfg.signals.microEmpuje, false);
    assert.equal(cfg.signals.microTiron, false);
  });

  it('no muta la configuración base', () => {
    effectiveRecoilConfig(2, false);
    assert.equal(RECOIL_CONFIG.microEmpuje.speedUpPerSec, 0.5);
    assert.equal(RECOIL_CONFIG.signals.pulgar, false);
    assert.equal(RECOIL_CONFIG.signals.gatillo, true);
  });

  it('los umbrales personales del gatillo se sanean con separación garantizada', () => {
    const s = sanitizeSettings({ gatilloFar: 0.5, gatilloNear: 0.48 });
    assert.equal(s.gatilloFar, 0.5);
    assert.equal(s.gatilloNear, 0.38);
    assert.equal(sanitizeSettings({ gatilloFar: 5 }).gatilloFar, 0.62);
    assert.equal(sanitizeSettings({}).gatilloFar, null);
    assert.equal(sanitizeSettings({}).gatilloNear, null);
    assert.equal(sanitizeSettings({ gatilloFar: 'x' as never }).gatilloFar, null);
  });
});

describe('persistencia de ajustes (localStorage)', () => {
  function storageStub() {
    const datos = new Map<string, string>();
    return {
      datos,
      getItem: (k: string) => datos.get(k) ?? null,
      setItem: (k: string, v: string) => void datos.set(k, v),
    };
  }

  it('save + load conserva los valores', () => {
    const storage = storageStub();
    saveSettings(
      {
        recoilSensitivity: 1.6,
        hitRadiusScale: 1.4,
        volume: 0.5,
        muted: true,
        leftHanded: true,
        thumbReliable: false,
        calibratedAt: 12345,
        speciesMultipliers: {
          pato: 0,
          condor: 1,
          cuervo: 3,
          gallito: 1,
          aguila: 1,
          buho: 1,
          guacamayo: 1,
          pelicano: 1,
          ciguena: 1,
          paloma: 2,
          carpintero: 1,
          colibri: 0.5,
        },
        goldenChanceMultiplier: 2,
        protectedPenalty: 350,
      },
      storage,
    );
    const cargados = loadSettings(storage);
    assert.equal(cargados.recoilSensitivity, 1.6);
    assert.equal(cargados.hitRadiusScale, 1.4);
    assert.equal(cargados.volume, 0.5);
    assert.equal(cargados.muted, true);
    assert.equal(cargados.leftHanded, true);
    assert.equal(cargados.thumbReliable, false);
    assert.equal(cargados.calibratedAt, 12345);
    assert.equal(cargados.speciesMultipliers.pato, 0);
    assert.equal(cargados.speciesMultipliers.cuervo, 3);
    assert.equal(cargados.speciesMultipliers.paloma, 2);
    assert.equal(cargados.goldenChanceMultiplier, 2);
    assert.equal(cargados.protectedPenalty, 350);
    assert.ok(storage.datos.has(SETTINGS_STORAGE_KEY));
  });

  it('sanea valores fuera de rango o corruptos', () => {
    const s = sanitizeSettings({
      recoilSensitivity: 99,
      hitRadiusScale: 0.1,
      volume: -3,
      calibratedAt: Number.NaN,
      speciesMultipliers: { pato: -1, cuervo: 99 },
      goldenChanceMultiplier: 99,
      protectedPenalty: -50,
    });
    assert.equal(s.recoilSensitivity, 2);
    assert.equal(s.hitRadiusScale, 0.7);
    assert.equal(s.volume, 0);
    assert.equal(s.calibratedAt, null);
    assert.equal(s.speciesMultipliers.pato, 0);
    assert.equal(s.speciesMultipliers.cuervo, 3);
    assert.equal(s.speciesMultipliers.paloma, 1);
    assert.equal(s.goldenChanceMultiplier, 3);
    assert.equal(s.protectedPenalty, 0);

    const storage = storageStub();
    storage.datos.set(SETTINGS_STORAGE_KEY, '{esto no es json');
    assert.equal(loadSettings(storage).recoilSensitivity, 1);
    assert.equal(loadSettings(null).hitRadiusScale, 1);
  });
});
