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
import { RECOIL_CONFIG } from '../src/vision/pistolDetector.ts';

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

  it('pulgar que nunca despega → no fiable: disparo solo con micro-empujón', () => {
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
  });
});

describe('effectiveRecoilConfig: la sensibilidad afecta claramente al disparo', () => {
  it('sensibilidad alta baja los umbrales; baja los sube', () => {
    const alta = effectiveRecoilConfig(2, true);
    const baja = effectiveRecoilConfig(0.5, true);
    assert.ok(alta.microEmpuje.speedUpPerSec < RECOIL_CONFIG.microEmpuje.speedUpPerSec);
    assert.ok(baja.microEmpuje.speedUpPerSec > RECOIL_CONFIG.microEmpuje.speedUpPerSec);
    assert.ok(Math.abs(alta.microEmpuje.speedUpPerSec - 0.25) < 1e-9);
    assert.ok(Math.abs(baja.microEmpuje.speedUpPerSec - 1) < 1e-9);
    assert.ok(alta.pulgar.peakMin < RECOIL_CONFIG.pulgar.peakMin);
    assert.ok(baja.pulgar.peakMin > RECOIL_CONFIG.pulgar.peakMin);
    // Gatillo: más sensible dispara antes (nearMax mayor) y arma más fácil.
    assert.ok(alta.gatillo.nearMax > RECOIL_CONFIG.gatillo.nearMax);
    assert.ok(baja.gatillo.nearMax < RECOIL_CONFIG.gatillo.nearMax);
    assert.ok(alta.gatillo.farMin < RECOIL_CONFIG.gatillo.farMin);
  });

  it('sin pulgar fiable: A off, gatillo reforzado y micro-empujón estricto activo', () => {
    const cfg = effectiveRecoilConfig(1, false);
    assert.equal(cfg.signals.pulgar, false);
    assert.equal(cfg.signals.gatillo, true);
    assert.ok(cfg.gatillo.nearMax > RECOIL_CONFIG.gatillo.nearMax);
    assert.equal(cfg.signals.microEmpuje, true);
    assert.ok(cfg.microEmpuje.speedUpPerSec >= 0.85);
  });

  it('no muta la configuración base', () => {
    effectiveRecoilConfig(2, false);
    assert.equal(RECOIL_CONFIG.microEmpuje.speedUpPerSec, 0.5);
    assert.equal(RECOIL_CONFIG.signals.pulgar, true);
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
