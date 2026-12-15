import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

/** Punto en coordenadas normalizadas [0,1] (x ya espejada al devolver detecciones). */
export interface AimPoint {
  x: number;
  y: number;
}

type Punto = { x: number; y: number; z?: number };

/** Scores de extensión [0,1] de cada dedo. */
export interface FingerExtensions {
  index: number;
  medio: number;
  anular: number;
  menique: number;
  pulgar: number;
}

export interface Velocity {
  /** Unidades normalizadas por segundo, ya en coords. de pantalla (espejadas). */
  vx: number;
  vy: number;
}

/** Dirección 3D unitaria (x espejada según mirror; z: -1 = hacia la cámara). */
export interface Direction3D {
  x: number;
  y: number;
  z: number;
}

export interface PistolDetection {
  /** Clasificación del frame actual (sin histéresis temporal). */
  isPistol: boolean;
  /** Confianza del gesto [0,1]. */
  confidence: number;
  /** Mira: promedio ponderado (0.65/0.35) de puntas índice/anular, espejado. */
  aimPoint: AimPoint;
  /**
   * Mira real de la «pistola»: intersección del rayo del índice (nudillo→yema
   * en 3D) prolongado más allá de la yema. Si el dedo apunta a la cámara,
   * ≈ la yema; si apunta de lado, se adelanta en esa dirección.
   */
  gunAimPoint: AimPoint;
  /** Dirección 3D unitaria del índice (nudillo lm5 → yema lm8), ya espejada. */
  gunDirection: Direction3D;
  /** Boca de la pistola: yema del índice espejada (origen visual del disparo). */
  muzzlePoint: AimPoint;
  /** Punta del índice (lm8) espejada. */
  indexTip: AimPoint;
  /** Punta del anular (lm16) espejada. */
  ringTip: AimPoint;
  /** Centro de la palma (media de lm0,5,9,13,17), espejado. */
  palmCenter: AimPoint;
  /** Velocidad del palmCenter; {0,0} sin frame previo. */
  velocity: Velocity;
  /** Scores de extensión por dedo (para barras de debug). */
  fingerExtensions: FingerExtensions;
  /**
   * Distancia de la punta del pulgar (lm4) al SEGMENTO del índice
   * (MCP lm5 → punta lm8), normalizada por la longitud de la palma
   * (muñeca→lm9). Señal de gatillo: pulgar arriba y separado ≈0,65–0,7;
   * al bajarlo junto al índice (en cualquier punto del dedo, no solo la
   * punta) cae a ≈0,2. Medir a la punta sola (lm8) nunca se armaba en
   * manos reales: el pulgar baja junto a la base/medial del índice.
   */
  thumbToIndexRatio: number;
  /** Instante de la detección (ms, mismo reloj que el llamante). */
  timestamp: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Distancia 3D (x, y, z de MediaPipe). Con z, un dedo que apunta hacia la
 * cámara (escorzo en 2D: parece corto y «doblado») sigue midiendo recto y
 * largo: al girar la muñeca para apuntar a los bordes, el gesto no se rompe.
 * Los tests sintéticos usan z=0 y el resultado coincide con el cálculo 2D.
 */
function distancia(a: Punto, b: Punto): number {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
}

/** Distancia 3D (x, y, z) de un punto al segmento a-b (0 si cae sobre él). */
function distanciaPuntoSegmento(p: Punto, a: Punto, b: Punto): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = (b.z ?? 0) - (a.z ?? 0);
  const len2 = abx * abx + aby * aby + abz * abz;
  if (len2 === 0) {
    return distancia(p, a);
  }
  const t = clamp01(
    ((p.x - a.x) * abx + (p.y - a.y) * aby + ((p.z ?? 0) - (a.z ?? 0)) * abz) / len2,
  );
  return Math.hypot(
    p.x - (a.x + abx * t),
    p.y - (a.y + aby * t),
    (p.z ?? 0) - ((a.z ?? 0) + abz * t),
  );
}

/** Ángulo 3D en grados formado en `b` por b->a y b->c (180 = recto). */
function anguloEnB(a: Punto, b: Punto, c: Punto): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v1z = (a.z ?? 0) - (b.z ?? 0);
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const v2z = (c.z ?? 0) - (b.z ?? 0);
  const len1 = Math.hypot(v1x, v1y, v1z);
  const len2 = Math.hypot(v2x, v2y, v2z);
  if (len1 === 0 || len2 === 0) {
    return 0;
  }
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y + v1z * v2z) / (len1 * len2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * Extensión del pulgar [0,1]. Discriminante clave: ángulo de apertura en la
 * muñeca (meñique -> punta del pulgar), amplio con el pulgar arriba (~55°) y
 * cerrado al bajarlo sobre la palma (~15°), aunque las falanges sigan rectas.
 */
function extensionPulgar(lm: NormalizedLandmark[]): number {
  const scoreAnguloMcp = clamp01((anguloEnB(lm[1], lm[2], lm[3]) - 105) / (155 - 105));
  const scoreAnguloIp = clamp01((anguloEnB(lm[2], lm[3], lm[4]) - 105) / (155 - 105));
  const scoreRectitud = (scoreAnguloMcp + scoreAnguloIp) / 2;

  const apertura = anguloEnB(lm[17], lm[0], lm[4]);
  const scoreApertura = clamp01((apertura - 18) / (50 - 18));

  const refIndice = distancia(lm[3], lm[5]);
  const ratioAlIndice = refIndice > 0 ? distancia(lm[4], lm[5]) / refIndice : 0;
  const scoreAlIndice = clamp01((ratioAlIndice - 1.05) / (1.65 - 1.05));

  const refMuneca = distancia(lm[0], lm[17]);
  const separacion = refMuneca > 0 ? distancia(lm[4], lm[17]) / refMuneca : 0;
  const scoreSeparacion = clamp01((separacion - 0.65) / (1.25 - 0.65));

  return scoreApertura * 0.4 + scoreRectitud * 0.25 + scoreAlIndice * 0.15 + scoreSeparacion * 0.2;
}

/**
 * Confianza de extensión [0,1] de un dedo, combinando dos señales:
 * - Rectitud: ángulos en PIP y DIP (casi recto = extendido).
 * - Distancia punta->muñeca normalizada por la longitud de palma
 *   (muñeca -> MCP del medio): un dedo extendido la supera ~1.7x.
 * `fingerIndex` es el landmark MCP del dedo (5 índice, 9 medio, 13 anular,
 * 17 meñique); cualquier valor < 5 selecciona el pulgar.
 */
export function isFingerExtended(landmarks: NormalizedLandmark[], fingerIndex: number): number {
  if (!landmarks || landmarks.length < 21) {
    return 0;
  }
  if (fingerIndex < 5) {
    return clamp01(extensionPulgar(landmarks));
  }
  if (fingerIndex !== 5 && fingerIndex !== 9 && fingerIndex !== 13 && fingerIndex !== 17) {
    return 0;
  }
  const [mcp, pip, dip, tip] = [
    landmarks[fingerIndex],
    landmarks[fingerIndex + 1],
    landmarks[fingerIndex + 2],
    landmarks[fingerIndex + 3],
  ];
  const wrist = landmarks[0];

  const scoreAnguloPip = clamp01((anguloEnB(mcp, pip, dip) - 115) / (160 - 115));
  const scoreAnguloDip = clamp01((anguloEnB(pip, dip, tip) - 110) / (155 - 110));
  const scoreAngulos = (scoreAnguloPip + scoreAnguloDip) / 2;

  const palmLen = distancia(wrist, landmarks[9]);
  const ratioPalma = palmLen > 0 ? distancia(tip, wrist) / palmLen : 0;
  const scoreDistancia = clamp01((ratioPalma - 0.95) / (1.65 - 0.95));

  return clamp01(0.55 * scoreAngulos + 0.45 * scoreDistancia);
}

/** Umbral de confianza para entrar en estado PISTOL (con histéresis en el hook). */
export const PISTOL_ENTER_CONFIDENCE = 0.7;
/** Por debajo de esta confianza se sale del estado PISTOL (con histéresis). */
export const PISTOL_EXIT_CONFIDENCE = 0.3;

/**
 * Modelo de pistola («la mano ES la pistola», sustituye a las ganancias
 * palma/dirección anteriores, que se sentían artificiales):
 * el cañón es el índice (lm5→lm8) en 3D. La mira es la yema prolongada en
 * su propia dirección ×GUN_AIM_EXTENSION veces la longitud del dedo:
 * - dedo hacia la cámara: dirección casi solo en Z → mira ≈ yema (apuntar
 *   es mover la yema al objetivo, como señalar la pantalla);
 * - dedo inclinado: la mira se adelanta hacia donde apunta el dedo;
 * - dedo de lado: la mira llega al borde en esa dirección.
 * La bala nace en `muzzlePoint` (la yema) y vuela hacia esta mira.
 * Ajuste de facilidad (corrección "la mira no se mueve con facilidad"):
 * EXTENSION larga (2,8× el dedo más allá de la yema) + ganancia centrada
 * suave ×1,3 sobre la desviación del centro: los bordes se alcanzan con
 * menos recorrido de mano, sin volver a las ganancias palma/dirección.
 */
export const GUN_AIM_EXTENSION = 2.8;
/** Ganancia sobre la desviación del rayo respecto al centro de pantalla. */
export const GUN_AIM_CENTER_GAIN = 1.3;

export interface GunRay {
  aimPoint: AimPoint;
  muzzlePoint: AimPoint;
  direction: Direction3D;
}

/** Rayo del índice: nudillo `base` → yema `tip` (coords. crudas, con z). */
export function computeGunRay(base: Punto, tip: Punto, options: { mirror?: boolean } = {}): GunRay {
  const mirror = options.mirror ?? true;
  const muzzlePoint: AimPoint = {
    x: clamp01(mirror ? 1 - tip.x : tip.x),
    y: clamp01(tip.y),
  };
  const dx = tip.x - base.x;
  const dy = tip.y - base.y;
  const dz = (tip.z ?? 0) - (base.z ?? 0);
  const len = Math.hypot(dx, dy, dz);
  const direction: Direction3D =
    len > 0
      ? { x: (mirror ? -1 : 1) * (dx / len), y: dy / len, z: dz / len }
      : { x: 0, y: 0, z: -1 };
  const extension = len * GUN_AIM_EXTENSION;
  const rawAim = {
    x: muzzlePoint.x + direction.x * extension,
    y: muzzlePoint.y + direction.y * extension,
  };
  return {
    aimPoint: {
      x: clamp01(0.5 + (rawAim.x - 0.5) * GUN_AIM_CENTER_GAIN),
      y: clamp01(0.5 + (rawAim.y - 0.5) * GUN_AIM_CENTER_GAIN),
    },
    muzzlePoint,
    direction,
  };
}

/**
 * Suavizado adaptativo de la mira (anti-vibración, estilo One-Euro
 * simplificado): la mano quieta deja pasar el jitter de los landmarks si el
 * EMA es fijo y rápido, así que el alfa depende de la velocidad del objetivo:
 * casi inmóvil → alfa mínimo (firme); moviéndose rápido → alfa máximo
 * (sin retardo perceptible). `rapidez` en unidades normalizadas/s.
 */
export function alphaAdaptativo(rapidezPorSegundo: number, alphaMax = 0.75): number {
  const alphaMin = alphaMax * 0.22;
  const factor = clamp01((rapidezPorSegundo - 0.05) / 1.2);
  return alphaMin + (alphaMax - alphaMin) * factor;
}

/**
 * Clasifica el gesto pistola de UNA mano (función pura, sin estado).
 * Definición tolerante y de orientación libre:
 * - Índice y anular extendidos; medio y meñique cerrados.
 * - Pulgar opcional: solo aporta un bonus de confianza (x0.05).
 * La confianza combina índice (0.35), anular (0.30), medio cerrado (0.175),
 * meñique cerrado (0.175) reescalado a 0.95 + bonus de pulgar.
 * `prev` (palmCenter/timestamp del frame anterior) permite calcular la
 * velocidad de la palma entre frames.
 * `options.mirror` (true por defecto): espeja el eje X de las coordenadas
 * crudas de la cámara a coordenadas de pantalla. El modo zurdo (Fase 6C)
 * lo desactiva para invertir el apuntado.
 */
export function detectPistolGesture(
  landmarks: NormalizedLandmark[],
  prev: { palmCenter: Punto; timestamp: number } | null = null,
  timestamp: number = Date.now(),
  options: { mirror?: boolean } = {},
): PistolDetection {
  const mirror = options.mirror ?? true;
  const sinDeteccion: PistolDetection = {
    isPistol: false,
    confidence: 0,
    aimPoint: { x: 0.5, y: 0.5 },
    gunAimPoint: { x: 0.5, y: 0.5 },
    gunDirection: { x: 0, y: 0, z: -1 },
    muzzlePoint: { x: 0.5, y: 0.5 },
    indexTip: { x: 0.5, y: 0.5 },
    ringTip: { x: 0.5, y: 0.5 },
    palmCenter: { x: 0.5, y: 0.5 },
    velocity: { vx: 0, vy: 0 },
    fingerExtensions: { index: 0, medio: 0, anular: 0, menique: 0, pulgar: 0 },
    thumbToIndexRatio: 0,
    timestamp,
  };
  if (!landmarks || landmarks.length < 21) {
    return sinDeteccion;
  }

  const fingerExtensions: FingerExtensions = {
    index: isFingerExtended(landmarks, 5),
    medio: isFingerExtended(landmarks, 9),
    anular: isFingerExtended(landmarks, 13),
    menique: isFingerExtended(landmarks, 17),
    pulgar: isFingerExtended(landmarks, 1),
  };

  const base =
    fingerExtensions.index * 0.35 +
    fingerExtensions.anular * 0.3 +
    (1 - fingerExtensions.medio) * 0.175 +
    (1 - fingerExtensions.menique) * 0.175;
  const confidence = clamp01(base * 0.95 + fingerExtensions.pulgar * 0.05);

  const isPistol =
    confidence > PISTOL_ENTER_CONFIDENCE &&
    fingerExtensions.index >= 0.5 &&
    fingerExtensions.anular >= 0.5 &&
    fingerExtensions.medio <= 0.5 &&
    fingerExtensions.menique <= 0.5;

  const espejar = (p: Punto): AimPoint =>
    mirror ? { x: clamp01(1 - p.x), y: clamp01(p.y) } : { x: clamp01(p.x), y: clamp01(p.y) };
  const indexTip = espejar(landmarks[8]);
  const ringTip = espejar(landmarks[16]);

  const palmRaw = [0, 5, 9, 13, 17].reduce(
    (acc, i) => ({ x: acc.x + landmarks[i].x / 5, y: acc.y + landmarks[i].y / 5 }),
    { x: 0, y: 0 },
  );
  const palmCenter = espejar(palmRaw);

  const aimPoint: AimPoint = {
    x: clamp01(indexTip.x * 0.65 + ringTip.x * 0.35),
    y: clamp01(indexTip.y * 0.65 + ringTip.y * 0.35),
  };
  // Rayo de la pistola: el índice completo (nudillo→yema) en 3D.
  const gunRay = computeGunRay(landmarks[5], landmarks[8], { mirror });
  // Distancia pulgar→segmento del índice EN 3D normalizada por la palma 3D:
  // numerador y denominador en el mismo espacio, para que girar la mano al
  // apuntar (escorzo) no desplome el ratio y dispare sin mover el pulgar.
  const palmLen = distancia(landmarks[0], landmarks[9]);
  const thumbToIndexRatio =
    palmLen > 0 ? distanciaPuntoSegmento(landmarks[4], landmarks[5], landmarks[8]) / palmLen : 0;

  let velocity: Velocity = { vx: 0, vy: 0 };
  if (prev) {
    const dtSec = (timestamp - prev.timestamp) / 1000;
    if (dtSec > 0) {
      velocity = {
        vx: (palmCenter.x - prev.palmCenter.x) / dtSec,
        vy: (palmCenter.y - prev.palmCenter.y) / dtSec,
      };
    }
  }

  return {
    isPistol,
    confidence,
    aimPoint,
    gunAimPoint: gunRay.aimPoint,
    gunDirection: gunRay.direction,
    muzzlePoint: gunRay.muzzlePoint,
    indexTip,
    ringTip,
    palmCenter,
    velocity,
    fingerExtensions,
    thumbToIndexRatio,
    timestamp,
  };
}

// ---------------------------------------------------------------------------
// Detección de recoil (disparo): tres señales combinables y configurables.
// ---------------------------------------------------------------------------

export type RecoilSignal = 'pulgar' | 'gatillo' | 'micro-empuje' | 'micro-tiron';

export interface RecoilConfig {
  /** Guard entre disparos (ms) aplicado por el hook. */
  cooldownMs: number;
  /** Señales activas. Por defecto SOLO el gatillo (A2): el pulgar se acerca al índice. */
  signals: { pulgar: boolean; gatillo: boolean; microEmpuje: boolean; microTiron: boolean };
  /**
   * Señal A (gatillazo con pulgar): tras un pico >= peakMin, el pulgar cae a
   * <= downMax con una caída >= minDrop dentro de windowMs desde el pico.
   */
  pulgar: { peakMin: number; downMax: number; windowMs: number; minDrop: number };
  /**
   * Señal A2 (gatillo junto al índice): la distancia pulgar→segmento del
   * índice cae de >= farMin a <= nearMax (caída >= minDrop) dentro de
   * windowMs desde el último frame «lejos». Es geométrica, así que funciona
   * aunque la extensión del pulgar se mida mal (fallback de calibración).
   */
  gatillo: { farMin: number; nearMax: number; windowMs: number; minDrop: number };
  /**
   * Señal B (micro-empujón): la velocidad del palmCenter cruza al alza
   * speedUpPerSec (unidades normalizadas/s; 0.3 ≈ 30% de la altura/s).
   */
  microEmpuje: { speedUpPerSec: number };
  /**
   * Señal C (micro-tirón hacia atrás): avance >= minDisplacement hacia la
   * mira dentro de windowMs seguido de un paso en dirección opuesta.
   */
  microTiron: { windowMs: number; minDisplacement: number; minSpeedPerSec: number };
}

/** Umbrales por defecto del recoil: ajustables desde la configuración del juego. */
export const RECOIL_CONFIG: RecoilConfig = {
  cooldownMs: 180,
  // ÚNICA señal de disparo: el gatillo por proximidad (A2). La extensión del
  // pulgar (A), el micro-empujón (B) y el micro-tirón/retroceso (C) quedan
  // DESACTIVADOS: mover o retroceder la mano para apuntar NO debe disparar;
  // solo dispara acercar el pulgar al segmento del índice.
  signals: { pulgar: false, gatillo: true, microEmpuje: false, microTiron: false },
  pulgar: { peakMin: 0.55, downMax: 0.45, windowMs: 450, minDrop: 0.2 },
  gatillo: { farMin: 0.5, nearMax: 0.33, windowMs: 480, minDrop: 0.24 },
  microEmpuje: { speedUpPerSec: 0.5 },
  microTiron: { windowMs: 250, minDisplacement: 0.02, minSpeedPerSec: 0.2 },
};

/** Fusiona una configuración parcial sobre RECOIL_CONFIG (por señal). */
export function mergeRecoilConfig(partial?: Partial<RecoilConfig>): RecoilConfig {
  return {
    cooldownMs: partial?.cooldownMs ?? RECOIL_CONFIG.cooldownMs,
    signals: { ...RECOIL_CONFIG.signals, ...partial?.signals },
    pulgar: { ...RECOIL_CONFIG.pulgar, ...partial?.pulgar },
    gatillo: { ...RECOIL_CONFIG.gatillo, ...partial?.gatillo },
    microEmpuje: { ...RECOIL_CONFIG.microEmpuje, ...partial?.microEmpuje },
    microTiron: { ...RECOIL_CONFIG.microTiron, ...partial?.microTiron },
  };
}

/** Muestra por frame que consume el RecoilDetector (solo en estado PISTOL). */
export interface RecoilSample {
  timestamp: number;
  palmCenter: Punto;
  thumbExtension: number;
  /** Distancia pulgar↔índice normalizada (señal gatillo); opcional en tests antiguos. */
  thumbToIndexRatio?: number;
  /** Dirección de tiro unitaria (palma -> mira), en coords. espejadas. */
  aimDirection: Punto;
  confidence: number;
}

export interface RecoilEvent {
  signal: RecoilSignal;
  timestamp: number;
  velocity: Velocity;
  confidence: number;
}

/**
 * Detector de recoil con estado, testeable sin React ni cámara.
 * Se alimenta con muestras mientras el gesto pistola está confirmado y
 * devuelve un evento al detectar una señal (con prioridad A > A2 > B > C).
 * Cada señal se consume al disparar: exige rearmarse (re-pico de pulgar,
 * nueva subida de velocidad...) para volver a disparar.
 */
export class RecoilDetector {
  private readonly config: RecoilConfig;
  private prev: RecoilSample | null = null;
  private prevSpeed = 0;
  private thumbArmed = false;
  private thumbPeakAt = 0;
  private thumbPeakValue = 0;
  private gatilloArmed = false;
  private gatilloPeakAt = 0;
  private gatilloPeakValue = 0;
  /** Frames consecutivos con el pulgar ya junto al índice (confirmación anti-jitter). */
  private gatilloNearStreak = 0;
  private history: RecoilSample[] = [];

  constructor(config?: Partial<RecoilConfig>) {
    this.config = mergeRecoilConfig(config);
  }

  reset(): void {
    this.prev = null;
    this.prevSpeed = 0;
    this.thumbArmed = false;
    this.thumbPeakAt = 0;
    this.thumbPeakValue = 0;
    this.gatilloArmed = false;
    this.gatilloPeakAt = 0;
    this.gatilloPeakValue = 0;
    this.gatilloNearStreak = 0;
    this.history = [];
  }

  push(sample: RecoilSample): RecoilEvent | null {
    const cfg = this.config;
    const prev = this.prev;
    const dtSec = prev ? (sample.timestamp - prev.timestamp) / 1000 : 0;
    const velocity: Velocity =
      prev && dtSec > 0
        ? {
            vx: (sample.palmCenter.x - prev.palmCenter.x) / dtSec,
            vy: (sample.palmCenter.y - prev.palmCenter.y) / dtSec,
          }
        : { vx: 0, vy: 0 };
    const speed = Math.hypot(velocity.vx, velocity.vy);

    let event: RecoilEvent | null = null;

    // Señal A: gatillazo con pulgar (pico reciente + caída rápida).
    if (sample.thumbExtension >= cfg.pulgar.peakMin) {
      if (!this.thumbArmed) {
        this.thumbArmed = true;
        this.thumbPeakValue = sample.thumbExtension;
      }
      this.thumbPeakAt = sample.timestamp;
      this.thumbPeakValue = Math.max(this.thumbPeakValue, sample.thumbExtension);
    } else if (
      cfg.signals.pulgar &&
      this.thumbArmed &&
      sample.thumbExtension <= cfg.pulgar.downMax &&
      this.thumbPeakValue - sample.thumbExtension >= cfg.pulgar.minDrop &&
      sample.timestamp - this.thumbPeakAt <= cfg.pulgar.windowMs
    ) {
      event = {
        signal: 'pulgar',
        timestamp: sample.timestamp,
        velocity,
        confidence: sample.confidence,
      };
      this.thumbArmed = false;
    }

    // Señal A2: gatillo — el pulgar baja junto al índice simulando el martillo
    // (la distancia 3D pulgar↔índice se acorta de golpe desde lejos). Exige
    // DOS frames consecutivos junto al índice: un parpadeo de un solo frame
    // al mover/girar la mano (jitter de landmarks) no dispara.
    const ratio = sample.thumbToIndexRatio;
    if (ratio !== undefined) {
      if (ratio >= cfg.gatillo.farMin) {
        if (!this.gatilloArmed) {
          this.gatilloArmed = true;
          this.gatilloPeakValue = ratio;
        }
        this.gatilloPeakAt = sample.timestamp;
        this.gatilloPeakValue = Math.max(this.gatilloPeakValue, ratio);
        this.gatilloNearStreak = 0;
      } else if (cfg.signals.gatillo && this.gatilloArmed) {
        if (sample.timestamp - this.gatilloPeakAt > cfg.gatillo.windowMs) {
          // La bajada llegó demasiado tarde: hay que volver a alejar el pulgar.
          this.gatilloArmed = false;
          this.gatilloNearStreak = 0;
        } else if (
          ratio <= cfg.gatillo.nearMax &&
          this.gatilloPeakValue - ratio >= cfg.gatillo.minDrop
        ) {
          this.gatilloNearStreak += 1;
          if (!event && this.gatilloNearStreak >= 2) {
            event = {
              signal: 'gatillo',
              timestamp: sample.timestamp,
              velocity,
              confidence: sample.confidence,
            };
            this.gatilloArmed = false;
            this.gatilloNearStreak = 0;
          }
        } else if (ratio > cfg.gatillo.nearMax) {
          this.gatilloNearStreak = 0;
        }
      }
    }

    // Señal B: micro-empujón — flanco de subida de la velocidad de la palma
    // ADEMÁS alineado con la dirección del cañón: empujar siguiendo el dedo
    // cuenta (disparo intencionado); barrer de lado apuntando, no.
    if (
      !event &&
      cfg.signals.microEmpuje &&
      prev &&
      this.prevSpeed < cfg.microEmpuje.speedUpPerSec &&
      speed >= cfg.microEmpuje.speedUpPerSec
    ) {
      const lenAim = Math.hypot(sample.aimDirection.x, sample.aimDirection.y);
      const alineado =
        lenAim < 1e-6 ||
        (() => {
          const ax = sample.aimDirection.x / lenAim;
          const ay = sample.aimDirection.y / lenAim;
          const proy = velocity.vx * ax + velocity.vy * ay;
          const perp = Math.abs(-velocity.vx * ay + velocity.vy * ax);
          return proy >= cfg.microEmpuje.speedUpPerSec && proy >= perp * 1.2;
        })();
      if (alineado) {
        event = {
          signal: 'micro-empuje',
          timestamp: sample.timestamp,
          velocity,
          confidence: sample.confidence,
        };
      }
    }

    // Señal C: micro-tirón hacia atrás (avance hacia la mira + paso opuesto).
    if (!event && cfg.signals.microTiron && prev) {
      const lenAim = Math.hypot(sample.aimDirection.x, sample.aimDirection.y);
      if (lenAim > 0) {
        const ax = sample.aimDirection.x / lenAim;
        const ay = sample.aimDirection.y / lenAim;
        const desde = sample.timestamp - cfg.microTiron.windowMs;
        const vieja = this.history.find((s) => s.timestamp >= desde);
        if (vieja) {
          const avance =
            (prev.palmCenter.x - vieja.palmCenter.x) * ax +
            (prev.palmCenter.y - vieja.palmCenter.y) * ay;
          const retroceso = -(
            (sample.palmCenter.x - prev.palmCenter.x) * ax +
            (sample.palmCenter.y - prev.palmCenter.y) * ay
          );
          if (
            avance >= cfg.microTiron.minDisplacement &&
            retroceso >= cfg.microTiron.minDisplacement * 0.5 &&
            speed >= cfg.microTiron.minSpeedPerSec
          ) {
            event = {
              signal: 'micro-tiron',
              timestamp: sample.timestamp,
              velocity,
              confidence: sample.confidence,
            };
          }
        }
      }
    }

    this.prev = sample;
    this.prevSpeed = speed;
    this.history.push(sample);
    const corte = sample.timestamp - (cfg.microTiron.windowMs + 100);
    this.history = this.history.filter((s) => s.timestamp >= corte);
    return event;
  }
}
