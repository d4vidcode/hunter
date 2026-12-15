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

/** Devuelve el id solo si está entre los válidos; si no, el fallback (skins). */
function idSano<T extends string>(valor: unknown, validos: readonly T[], fallback: T): T {
  return typeof valor === 'string' && (validos as readonly string[]).includes(valor)
    ? (valor as T)
    : fallback;
}

/** Acota un ajuste parcial a los rangos válidos y rellena huecos con los valores por defecto. */
export function sanitizeSettings(partial: Partial<AppSettings> | null | undefined): AppSettings {
  const p = partial ?? {};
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

  return {
    recoilSensitivity: Math.round(clamp(sensibilidad, 0.6, 1.8) * 100) / 100,
    thumbReliable: maxThumbExtension >= 0.5,
    avgConfidence: Math.round(avgConfidence * 100) / 100,
    palmSpeedP90: Math.round(palmSpeedP90 * 100) / 100,
    maxThumbExtension: Math.round(maxThumbExtension * 100) / 100,
    samples: samples.length,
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
  cfg.gatillo = {
    // Más sensible: basta acercar el pulgar un poco más lejos / disparar antes.
    farMin: clamp(cfg.gatillo.farMin / s, 0.4, 0.85),
    nearMax: clamp(cfg.gatillo.nearMax + (s - 1) * 0.1, 0.2, 0.5),
    windowMs: Math.round(cfg.gatillo.windowMs * clamp(s, 0.8, 1.3)),
    minDrop: Math.max(0.1, cfg.gatillo.minDrop / s),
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
    // proximidad al índice, solo que con un «cerca» más permisivo.
    cfg.gatillo = {
      ...cfg.gatillo,
      nearMax: clamp(cfg.gatillo.nearMax + 0.08, 0.2, 0.5),
    };
  }
  return cfg;
}
