import { GAME_CONFIG, SPECIES_RULES, type Species } from './game/config.ts';
import {
  DOG_SKIN_IDS,
  RETICLE_SKIN_IDS,
  type DogSkinId,
  type ReticleSkinId,
} from './game/skins.ts';
import { mergeRecoilConfig, RECOIL_CONFIG, type RecoilConfig } from './vision/pistolDetector.ts';

/**
 * Ajustes del juego persistentes (Fase 6C): sensibilidad de recoil,
 * facilidad de acierto (radio de colisión), volumen/mute, modo zurdo
 * (invertir espejado) y resultado de la calibración inicial.
 * Se guardan en localStorage para que el usuario no tenga que reafinar
 * cada vez que vuelve.
 */
export interface AppSettings {
  /** Multiplicador de sensibilidad del recoil [0.5, 2]: mayor = dispara con gestos más suaves. */
  recoilSensitivity: number;
  /** Multiplicador del radio de colisión del pato [0.7, 1.8]: facilidad de acierto. */
  hitRadiusScale: number;
  /** Volumen maestro [0, 1]. */
  volume: number;
  muted: boolean;
  /** Modo zurdo: no espeja el eje X al proyectar la mira. */
  leftHanded: boolean;
  /**
   * false si en la calibración el pulgar no se detectó con fiabilidad por
   * extensión: el disparo sigue siendo solo por proximidad pulgar–índice,
   * con el umbral de «cerca» más permisivo (ver effectiveRecoilConfig).
   */
  thumbReliable: boolean;
  /** Instante (ms) de la última calibración aplicada; null si nunca se calibró. */
  calibratedAt: number | null;
  /** Multiplicador de frecuencia de aparición por especie [0, 3] (1 = peso base). */
  speciesMultipliers: Record<Species, number>;
  /** Multiplicador [0, 3] sobre la probabilidad base de ave dorada. */
  goldenChanceMultiplier: number;
  /** Penalización por alcanzar una protegida [0, 500] puntos. */
  protectedPenalty: number;
  /** Skin cosmética de la mira (gratuita). */
  reticleSkin: ReticleSkinId;
  /** Skin cosmética del perro (las no cobrizas exigen logro; ver game/skins.ts). */
  dogSkin: DogSkinId;
  /** Modo de control: cámara con mano-pistola o puntero (ratón/táctil, sin cámara ni MediaPipe). */
  controlMode: ControlMode;
  /**
   * Umbrales personales del gatillo medidos en la calibración (ratio 3D
   * pulgar–índice con el pulgar arriba/lejos y abajo/junto al índice);
   * null = usar los valores por defecto de RECOIL_CONFIG.
   */
  gatilloFar: number | null;
  gatilloNear: number | null;
}

/** Modos de control seleccionables en la pantalla de inicio. */
export type ControlMode = 'camara' | 'puntero';
export const CONTROL_MODES: ControlMode[] = ['camara', 'puntero'];

function todosLosMultiplicadores(): Record<Species, number> {
  return Object.fromEntries(
    (Object.keys(SPECIES_RULES) as Species[]).map((species) => [species, 1]),
  ) as Record<Species, number>;
}

export const DEFAULT_SETTINGS: AppSettings = {
  recoilSensitivity: 1,
  hitRadiusScale: 1,
  volume: 0.8,
  muted: false,
  leftHanded: false,
  thumbReliable: true,
  calibratedAt: null,
  speciesMultipliers: todosLosMultiplicadores(),
  goldenChanceMultiplier: 1,
  protectedPenalty: GAME_CONFIG.protectedPenalty,
  reticleSkin: 'clasica',
  dogSkin: 'cobrizo',
  controlMode: 'camara',
  gatilloFar: null,
  gatilloNear: null,
};

export const SETTINGS_STORAGE_KEY = 'mata-patos-ar.settings.v1';

const RANGES = {
  recoilSensitivity: [0.5, 2],
  hitRadiusScale: [0.7, 1.8],
  volume: [0, 1],
  goldenChanceMultiplier: [0, 3],
  protectedPenalty: [0, 500],
} as const;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function numeroSano(valor: unknown, fallback: number): number {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : fallback;
}

/** Número acotado o null si no es un número finito (umbrales de gatillo personales). */
function numeroONull(valor: unknown, min: number, max: number): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) ? clamp(valor, min, max) : null;
}

/** Devuelve el id solo si está entre los válidos; si no, el fallback (skins). */
function idSano<T extends string>(valor: unknown, validos: readonly T[], fallback: T): T {
  return typeof valor === 'string' && (validos as readonly string[]).includes(valor)
    ? (valor as T)
    : fallback;
}

/** Acota un ajuste parcial a los rangos válidos y rellena huecos con los valores por defecto. */
export function sanitizeSettings(partial: Partial<AppSettings> | null | undefined): AppSettings {
  const p = partial ?? {};
  const gatilloFar = numeroONull(p.gatilloFar, 0.38, 0.62);
  const gatilloNearRaw = numeroONull(p.gatilloNear, 0.15, 0.42);
  // «Cerca» siempre al menos 0,12 por debajo de «lejos» (si no, sin gatillo).
  const gatilloNear =
    gatilloFar !== null && gatilloNearRaw !== null && gatilloNearRaw > gatilloFar - 0.12
      ? Math.round((gatilloFar - 0.12) * 100) / 100
      : gatilloNearRaw;
  return {
    recoilSensitivity: clamp(
      numeroSano(p.recoilSensitivity, DEFAULT_SETTINGS.recoilSensitivity),
      RANGES.recoilSensitivity[0],
      RANGES.recoilSensitivity[1],
    ),
    hitRadiusScale: clamp(
      numeroSano(p.hitRadiusScale, DEFAULT_SETTINGS.hitRadiusScale),
      RANGES.hitRadiusScale[0],
      RANGES.hitRadiusScale[1],
    ),
    volume: clamp(
      numeroSano(p.volume, DEFAULT_SETTINGS.volume),
      RANGES.volume[0],
      RANGES.volume[1],
    ),
    muted: typeof p.muted === 'boolean' ? p.muted : DEFAULT_SETTINGS.muted,
    leftHanded: typeof p.leftHanded === 'boolean' ? p.leftHanded : DEFAULT_SETTINGS.leftHanded,
    thumbReliable:
      typeof p.thumbReliable === 'boolean' ? p.thumbReliable : DEFAULT_SETTINGS.thumbReliable,
    calibratedAt:
      typeof p.calibratedAt === 'number' && Number.isFinite(p.calibratedAt)
        ? p.calibratedAt
        : DEFAULT_SETTINGS.calibratedAt,
    speciesMultipliers: saneMultiplicadoresEspecies(p.speciesMultipliers),
    goldenChanceMultiplier: clamp(
      numeroSano(p.goldenChanceMultiplier, DEFAULT_SETTINGS.goldenChanceMultiplier),
      RANGES.goldenChanceMultiplier[0],
      RANGES.goldenChanceMultiplier[1],
    ),
    protectedPenalty: Math.round(
      clamp(
        numeroSano(p.protectedPenalty, DEFAULT_SETTINGS.protectedPenalty),
        RANGES.protectedPenalty[0],
        RANGES.protectedPenalty[1],
      ),
    ),
    reticleSkin: idSano(p.reticleSkin, RETICLE_SKIN_IDS, DEFAULT_SETTINGS.reticleSkin),
    dogSkin: idSano(p.dogSkin, DOG_SKIN_IDS, DEFAULT_SETTINGS.dogSkin),
    controlMode: idSano(p.controlMode, CONTROL_MODES, DEFAULT_SETTINGS.controlMode),
    gatilloFar,
    gatilloNear,
  };
}

/** Sanea los multiplicadores por especie [0, 3]; ausentes/inválidos = 1 (base). */
function saneMultiplicadoresEspecies(valor: unknown): Record<Species, number> {
  const resultado = todosLosMultiplicadores();
  if (valor && typeof valor === 'object') {
    const registro = valor as Partial<Record<Species, unknown>>;
    for (const species of Object.keys(SPECIES_RULES) as Species[]) {
      resultado[species] = clamp(numeroSano(registro[species], 1), 0, 3);
    }
  }
  return resultado;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Carga los ajustes guardados (o los valores por defecto si no hay nada válido). */
export function loadSettings(storage: StorageLike | null = defaultStorage()): AppSettings {
  if (!storage) {
    return { ...DEFAULT_SETTINGS };
  }
  try {
    const raw = storage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_SETTINGS };
    }
    return sanitizeSettings(JSON.parse(raw) as Partial<AppSettings>);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Guarda los ajustes ya saneados; si no hay almacenamiento disponible, no hace nada. */
export function saveSettings(
  settings: AppSettings,
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitizeSettings(settings)));
  } catch {
    // Sin persistencia disponible: los ajustes solo viven en memoria.
  }
}

// ---------------------------------------------------------------------------
// Calibración inicial (Fase 6C): de las muestras del gesto a unos umbrales.
// ---------------------------------------------------------------------------

/** Muestra recogida durante la calibración (2 s con la pistola frente a la cámara). */
export interface CalibrationSample {
  confidence: number;
  thumbExtension: number;
  /** Velocidad de la palma en unidades normalizadas/s (hipot de velocity). */
  palmSpeed: number;
  /** Ratio 3D pulgar–índice del frame (para medir el recorrido del gatillo). */
  thumbToIndexRatio?: number;
}

export interface CalibrationResult {
  /** Sensibilidad de recoil recomendada [0.6, 1.8]. */
  recoilSensitivity: number;
  /** false si el pulgar no alcanzó nunca un pico fiable por extensión (el gatillo por proximidad se refuerza). */
  thumbReliable: boolean;
  avgConfidence: number;
  /** Percentil 90 de la velocidad de la palma durante la calibración. */
  palmSpeedP90: number;
  maxThumbExtension: number;
  samples: number;
  /**
   * Umbrales personales del gatillo derivados del recorrido del pulgar
   * durante la calibración (pulgar lejos/arriba → thumbFar, junto al índice
   * → thumbNear); null si el recorrido observado no fue suficiente.
   */
  thumbFar: number | null;
  thumbNear: number | null;
}

/** Percentil `p` (0..1) de una lista de números; 0 si está vacía. */
function percentil(valores: number[], p: number): number {
  if (valores.length === 0) {
    return 0;
  }
  const ordenados = [...valores].sort((a, b) => a - b);
  const indice = Math.min(ordenados.length - 1, Math.floor(p * ordenados.length));
  return ordenados[indice];
}

/**
 * Traduce las muestras de calibración a unos ajustes de recoil a medida:
 * - Mano lenta (p90 bajo): sensibilidad alta, gesto suave basta para disparar.
 * - Mano brusca (p90 alto): sensibilidad baja, se exigen gestos más claros
 *   para evitar disparos fantasma al mover la mano.
 * - Confianza media baja: un poco más de sensibilidad compensa.
 * - Pulgar que nunca despega: no fiable → la proximidad pulgar–índice se refuerza.
 */
export function computeCalibration(samples: CalibrationSample[]): CalibrationResult {
  if (samples.length === 0) {
    return {
      recoilSensitivity: DEFAULT_SETTINGS.recoilSensitivity,
      thumbReliable: true,
      avgConfidence: 0,
      palmSpeedP90: 0,
      maxThumbExtension: 0,
      samples: 0,
      thumbFar: null,
      thumbNear: null,
    };
  }
  const avgConfidence = samples.reduce((acc, s) => acc + s.confidence, 0) / samples.length;
  const maxThumbExtension = Math.max(...samples.map((s) => s.thumbExtension));
  const palmSpeedP90 = percentil(
    samples.map((s) => s.palmSpeed),
    0.9,
  );

  let sensibilidad = 1;
  if (palmSpeedP90 < 0.45) {
    sensibilidad = 1.45;
  } else if (palmSpeedP90 < 0.75) {
    sensibilidad = 1.2;
  } else if (palmSpeedP90 > 1.8) {
    sensibilidad = 0.8;
  } else if (palmSpeedP90 > 1.3) {
    sensibilidad = 0.9;
  }
  if (avgConfidence < 0.8) {
    sensibilidad += 0.15;
  }

  // Recorrido personal del gatillo: con el pulgar arriba (p95 del ratio) y
  // junto al índice (p5) se fijan los dos umbrales de ESTA mano. Solo si el
  // recorrido observado es claro (spread >= 0,18); si no, valores por defecto.
  const ratios = samples
    .map((s) => s.thumbToIndexRatio)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  let thumbFar: number | null = null;
  let thumbNear: number | null = null;
  if (ratios.length >= 10) {
    const p5 = percentil(ratios, 0.05);
    const spread = percentil(ratios, 0.95) - p5;
    if (spread >= 0.18) {
      const far = clamp(p5 + spread * 0.62, 0.38, 0.62);
      const near = clamp(p5 + spread * 0.3, 0.15, 0.42);
      if (near <= far - 0.15) {
        thumbFar = Math.round(far * 100) / 100;
        thumbNear = Math.round(near * 100) / 100;
      }
    }
  }

  return {
    recoilSensitivity: Math.round(clamp(sensibilidad, 0.6, 1.8) * 100) / 100,
    thumbReliable: maxThumbExtension >= 0.5,
    avgConfidence: Math.round(avgConfidence * 100) / 100,
    palmSpeedP90: Math.round(palmSpeedP90 * 100) / 100,
    maxThumbExtension: Math.round(maxThumbExtension * 100) / 100,
    samples: samples.length,
    thumbFar,
    thumbNear,
  };
}

/**
 * Aplica la sensibilidad a la configuración de recoil y FUERZA la única
 * señal de disparo: el gatillo por proximidad (el pulgar se acerca al
 * índice). La extensión del pulgar (A), el micro-empujón (B) y el
 * micro-tirón/retroceso (C) quedan siempre desactivados: apuntar moviendo
 * o retrocediendo la mano nunca dispara. Sensibilidad > 1 acerca los
 * umbrales del gatillo (disparo más fácil), < 1 los aleja. Si el pulgar no
 * fue fiable por extensión en la calibración, el «cerca» del gatillo se
 * hace más permisivo (la geometría pulgar–índice sigue siendo la señal).
 */
export function effectiveRecoilConfig(
  sensitivity: number,
  thumbReliable: boolean,
  base: RecoilConfig = RECOIL_CONFIG,
): RecoilConfig {
  const s = clamp(Number.isFinite(sensitivity) ? sensitivity : 1, 0.5, 2);
  const cfg = mergeRecoilConfig(base);
  // Única señal posible en el juego: gatillo por proximidad pulgar–índice.
  // Nunca disparan la extensión del pulgar ni el movimiento/retroceso de la
  // mano, sea cual sea la calibración guardada.
  cfg.signals = { pulgar: false, gatillo: true, microEmpuje: false, microTiron: false };
  cfg.pulgar = {
    peakMin: clamp(cfg.pulgar.peakMin / s, 0.3, 0.8),
    downMax: clamp(cfg.pulgar.downMax / s, 0.15, 0.8),
    windowMs: Math.round(cfg.pulgar.windowMs * clamp(s, 0.8, 1.3)),
    minDrop: Math.max(0.08, cfg.pulgar.minDrop / s),
  };
  const gatilloFarMin = clamp(cfg.gatillo.farMin / Math.sqrt(s), 0.38, 0.58);
  const gatilloNearMax = Math.min(
    clamp(cfg.gatillo.nearMax + (s - 1) * 0.07, 0.24, 0.42),
    gatilloFarMin - 0.12,
  );
  // La caída exigida nunca puede superar el hueco far↔near: si un pico justo
  // en farMin necesitara caer más que ese hueco, el disparo sería imposible
  // («a veces no dispara» con el pulgar no del todo arriba).
  const minDropGatillo = clamp(
    Math.min(cfg.gatillo.minDrop / s, (gatilloFarMin - gatilloNearMax) * 0.85),
    0.07,
    0.32,
  );
  cfg.gatillo = {
    // Sensibilidad alta: arma antes (farMin menor) y dispara antes (nearMax
    // mayor), pero nearMax queda SIEMPRE al menos 0,12 por debajo de farMin
    // y minDrop cabe dentro de ese hueco: basta una caída real del pulgar.
    farMin: gatilloFarMin,
    nearMax: gatilloNearMax,
    windowMs: Math.round(cfg.gatillo.windowMs * clamp(s, 0.9, 1.25)),
    minDrop: minDropGatillo,
    minNearFrames: cfg.gatillo.minNearFrames,
    minNearMs: cfg.gatillo.minNearMs,
    maxSpeedPerSec: cfg.gatillo.maxSpeedPerSec,
  };
  cfg.microEmpuje = {
    speedUpPerSec: Math.max(0.08, cfg.microEmpuje.speedUpPerSec / s),
  };
  cfg.microTiron = {
    windowMs: cfg.microTiron.windowMs,
    minDisplacement: Math.max(0.005, cfg.microTiron.minDisplacement / s),
    minSpeedPerSec: Math.max(0.05, cfg.microTiron.minSpeedPerSec / s),
  };
  if (!thumbReliable) {
    // El pulgar no se detectó bien por extensión: la señal sigue siendo la
    // proximidad al índice, solo que con un «cerca» más permisivo (y la
    // caída mínima reajustada para seguir cabiendo en el hueco far↔near).
    const nearNuevo = Math.min(
      clamp(cfg.gatillo.nearMax + 0.04, 0.24, 0.42),
      cfg.gatillo.farMin - 0.12,
    );
    cfg.gatillo = {
      ...cfg.gatillo,
      nearMax: nearNuevo,
      minDrop: clamp(
        Math.min(cfg.gatillo.minDrop, (cfg.gatillo.farMin - nearNuevo) * 0.85),
        0.07,
        0.32,
      ),
    };
  }
  return cfg;
}
