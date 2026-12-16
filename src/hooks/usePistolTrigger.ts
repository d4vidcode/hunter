import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  AimSmoother,
  detectPistolGesture,
  PISTOL_ENTER_CONFIDENCE,
  PISTOL_EXIT_CONFIDENCE,
  RECOIL_CONFIG,
  RecoilDetector,
  thumbToIndexRatioDe,
  type AimPoint,
  type FingerExtensions,
  type RecoilConfig,
  type RecoilSignal,
  type Velocity,
} from '../vision/pistolDetector';

/** Disparo emitido por el hook (evento que recibe onShoot). */
export interface ShotEvent {
  aimPoint: AimPoint;
  /** Yema del índice (boca de la pistola): la bala nace ahí en el mundo. */
  muzzlePoint: AimPoint;
  /** Dirección del disparo: velocidad del recoil o, si es nula, palma -> mira. */
  direction: AimPoint;
  timestamp: number;
  confidence: number;
  /** Señal de recoil que originó el disparo. */
  signal: RecoilSignal;
  velocity: Velocity;
}

export interface UsePistolTriggerOptions {
  /** Se invoca al disparar, ya aplicados cooldown y gating de estado. */
  onShoot?: (event: ShotEvent) => void;
  /** Milisegundos mínimos entre disparos. Por defecto RECOIL_CONFIG.cooldownMs (180). */
  cooldownMs?: number;
  /**
   * Si es false el gesto se sigue detectando, pero no se dispara
   * (p. ej. fuera de la fase 'playing' o en pausa).
   */
  enabled?: boolean;
  /** Frames con confianza > PISTOL_ENTER_CONFIDENCE y forma básica (índice fuera, medio/meñique cerrados) para entrar en PISTOL. Por defecto 2. */
  enterFrames?: number;
  /** Frames con confianza < PISTOL_EXIT_CONFIDENCE para salir de PISTOL. Por defecto 14 (tolera pérdidas breves). */
  exitFrames?: number;
  /** Ajuste fino de umbrales de recoil sobre RECOIL_CONFIG. */
  recoilConfig?: Partial<RecoilConfig>;
  /**
   * Espejar el eje X al proyectar la mira (true por defecto). El modo zurdo
   * (Fase 6C) lo pone a false para invertir el apuntado.
   */
  mirror?: boolean;
  /**
   * true si los landmarks actuales son extrapolados (puente de dropouts de
   * useHandTracking, sin detección real): se usan para sostener la mira pero
   * NO alimentan el recoil, así un dropout nunca fabrica un disparo.
   */
  landmarksPredicted?: boolean;
  /**
   * Landmarks REALES sin filtrar (useHandTracking.rawLandmarks): de aquí sale
   * el ratio pulgar–índice que alimenta el gatillo y la calibración. El filtro
   * predictivo sobreimpulsa el pulgar al girar la mano y disparaba en falso;
   * la mira y la forma siguen usando los landmarks filtrados.
   */
  rawLandmarks?: NormalizedLandmark[][] | null;
}

export interface UsePistolTriggerResult {
  /** Estado PISTOL con histéresis temporal aplicada. */
  isPistol: boolean;
  /** PISTOL estable (>= 120 ms) y fuera de cooldown: listo para disparar. */
  isArmed: boolean;
  /** Confianza del frame actual [0,1]. */
  confidence: number;
  /** Mira suavizada, o null fuera del estado PISTOL. */
  aimPoint: AimPoint | null;
  /** Scores de extensión por dedo del frame actual (debug). */
  fingerExtensions: FingerExtensions;
  /** Velocidad de la palma del frame actual (debug). */
  velocity: Velocity;
  /** Última señal de recoil detectada, o null si aún no hubo ninguna. */
  lastRecoilSignal: RecoilSignal | null;
  /** Ratio 3D pulgar–índice del último frame (para calibrar el gatillo). */
  thumbToIndexRatio: number;
  /** Último disparo emitido, o null si aún no hubo ninguno. */
  onShoot: ShotEvent | null;
  /** true si el frame actual viene extrapolado por el puente de dropouts. */
  isPredicted: boolean;
}

/** Estabilidad mínima del gesto antes de habilitar el disparo. */
const STABLE_MS = 120;

/**
 * Detecta el gesto pistola (índice+anular) y el recoil como disparo.
 * - Histéresis: entra en PISTOL tras 2 frames con confianza > 0,62 y la forma
 *   básica (índice extendido, medio/meñique cerrados) y sale tras 14 frames
 *   con confianza < 0,22 sostenida (tolera pérdidas breves de tracking y el
 *   recoil; antes salía al instante y la mano «dejaba de reconocerse»).
 * - Disparo: SOLO el gatillo por proximidad (el pulgar se acerca al índice)
 *   del RecoilDetector; mover o retroceder la mano nunca dispara.
 *   alimentado solo en estado PISTOL estable; cooldown y `enabled` como guardas.
 * `videoRef` queda reservado para futuras lecturas de dimensiones; los
 * landmarks llegan ya calculados por useHandTracking.
 */
export function usePistolTrigger(
  videoRef: RefObject<HTMLVideoElement | null> | null,
  landmarks: NormalizedLandmark[][] | null,
  options: UsePistolTriggerOptions = {},
): UsePistolTriggerResult {
  void videoRef;
  const {
    onShoot,
    cooldownMs = RECOIL_CONFIG.cooldownMs,
    enabled = true,
    enterFrames = 2,
    exitFrames = 14,
    recoilConfig,
    mirror = true,
    landmarksPredicted = false,
    rawLandmarks = null,
  } = options;

  const [isPistol, setIsPistol] = useState(false);
  const [isArmed, setIsArmed] = useState(false);
  const [confidence, setConfidence] = useState(0);
  const [aimPoint, setAimPoint] = useState<AimPoint | null>(null);
  const [fingerExtensions, setFingerExtensions] = useState<FingerExtensions>({
    index: 0,
    medio: 0,
    anular: 0,
    menique: 0,
    pulgar: 0,
  });
  const [velocity, setVelocity] = useState<Velocity>({ vx: 0, vy: 0 });
  const [lastRecoilSignal, setLastRecoilSignal] = useState<RecoilSignal | null>(null);
  const [thumbToIndexRatio, setThumbToIndexRatio] = useState(0);
  const [lastShot, setLastShot] = useState<ShotEvent | null>(null);

  const onShootRef = useRef(onShoot);
  const detectorRef = useRef<RecoilDetector | null>(null);
  if (!detectorRef.current) {
    detectorRef.current = new RecoilDetector(recoilConfig);
  }
  const recoilConfigRef = useRef(recoilConfig);
  const mirrorRef = useRef(mirror);
  const prevDetectionRef = useRef<{ palmCenter: AimPoint; timestamp: number } | null>(null);
  const estadoRef = useRef(false);
  const stableAtRef = useRef(0);
  const enterCountRef = useRef(0);
  const exitCountRef = useRef(0);
  const aimSmootherRef = useRef<AimSmoother | null>(null);
  if (!aimSmootherRef.current) {
    aimSmootherRef.current = new AimSmoother();
  }
  const muzzleSmootherRef = useRef<AimSmoother | null>(null);
  if (!muzzleSmootherRef.current) {
    muzzleSmootherRef.current = new AimSmoother();
  }
  const ultimoDisparoRef = useRef(0);
  // Anclaje (usabilidad en ángulos): último frame que sostenía la forma
  // (confianza ≥ salida o índice extendido) y última salida de PISTOL.
  const ultimoSostenRef = useRef(0);
  const ultimaSalidaRef = useRef(0);

  useEffect(() => {
    onShootRef.current = onShoot;
  }, [onShoot]);

  // Si cambian los umbrales (sensibilidad/calibración) o el espejado (zurdo),
  // se recrea el detector y se limpia la velocidad previa para no disparar
  // con un pico fantasma al cambiar de modo en caliente.
  useEffect(() => {
    if (recoilConfigRef.current !== recoilConfig) {
      recoilConfigRef.current = recoilConfig;
      detectorRef.current = new RecoilDetector(recoilConfig);
    }
    if (mirrorRef.current !== mirror) {
      mirrorRef.current = mirror;
      prevDetectionRef.current = null;
      detectorRef.current?.reset();
      aimSmootherRef.current?.reset();
      muzzleSmootherRef.current?.reset();
    }
  }, [recoilConfig, mirror]);

  useEffect(() => {
    const ahora = performance.now();
    const mano = landmarks && landmarks.length > 0 ? landmarks[0] : null;
    const det = mano
      ? detectPistolGesture(mano, prevDetectionRef.current, ahora, { mirror })
      : null;
    prevDetectionRef.current = det ? { palmCenter: det.palmCenter, timestamp: ahora } : null;
    // Señal del gatillo: ratio sobre landmarks reales sin filtrar (sin el
    // sobreimpulso del filtro al girar la mano, que disparaba en falso).
    const manoRaw = rawLandmarks && rawLandmarks.length > 0 ? rawLandmarks[0] : null;
    const ratioSenal = manoRaw ? thumbToIndexRatioDe(manoRaw) : (det?.thumbToIndexRatio ?? 0);

    const conf = det?.confidence ?? 0;
    setConfidence(conf);
    if (det) {
      setFingerExtensions(det.fingerExtensions);
      setVelocity(det.velocity);
      setThumbToIndexRatio(ratioSenal);
    }

    // Histéresis temporal sobre la confianza cruda, con ANCLAJE de sostén:
    // al girar la muñeca para apuntar a los bordes, la confianza cae y el
    // tracking puede perderse unos frames, pero mientras el ÍNDICE (o el
    // anular) siga a medio extender la forma se sostiene (no se sale de
    // PISTOL). La salida exige además 700 ms sin sostén y la gracia de
    // 800 ms tras disparar. La ENTRADA exige confianza + forma básica
    // (índice fuera y medio/meñique cerrados): con el umbral de confianza
    // más bajo, una mano abierta no debe colarse como pistola.
    const sostiene = det
      ? conf >= PISTOL_EXIT_CONFIDENCE ||
        det.fingerExtensions.index >= 0.45 ||
        det.fingerExtensions.anular >= 0.4
      : false;
    const formaEntrada = det
      ? det.fingerExtensions.index >= 0.45 &&
        det.fingerExtensions.medio <= 0.65 &&
        det.fingerExtensions.menique <= 0.65
      : false;
    if (sostiene) {
      ultimoSostenRef.current = ahora;
    }
    if (conf > PISTOL_ENTER_CONFIDENCE && formaEntrada) {
      enterCountRef.current += 1;
      exitCountRef.current = 0;
    } else if (!sostiene) {
      enterCountRef.current = 0;
      if (ahora - ultimoDisparoRef.current >= 800 && ahora - ultimoSostenRef.current >= 700) {
        exitCountRef.current += 1;
      }
    } else {
      enterCountRef.current = 0;
      exitCountRef.current = 0;
    }

    if (!estadoRef.current && enterCountRef.current >= enterFrames) {
      estadoRef.current = true;
      // Reentrada rápida tras una pérdida breve en ángulo: ya estaba estable.
      stableAtRef.current = ahora - ultimaSalidaRef.current <= 2500 ? ahora - STABLE_MS : ahora;
      setIsPistol(true);
    } else if (estadoRef.current && exitCountRef.current >= exitFrames) {
      estadoRef.current = false;
      ultimaSalidaRef.current = ahora;
      detectorRef.current?.reset();
      setIsPistol(false);
      setIsArmed(false);
      setAimPoint(null);
      aimSmootherRef.current?.reset();
      muzzleSmootherRef.current?.reset();
    }

    if (!estadoRef.current) {
      return;
    }

    // La mano ES la pistola: la mira es el rayo del índice (gunAimPoint del
    // detector, nudillo→yema en 3D prolongado), sin ganancias artificiales.
    // Suavizado One-Euro sobre mira y boca (AimSmoother): corte en Hz
    // independiente de los fps —la EMA por frame temblaba a 60 fps y con
    // zona muerta saltaba al acumular distancia—. En dropout predicho el
    // objetivo extrapolado también pasa por aquí (sostiene la mira), pero
    // el recoil sigue inhibido más abajo.
    let aimActual = aimSmootherRef.current?.valor() ?? null;
    let muzzleActual = muzzleSmootherRef.current?.valor() ?? null;
    if (det) {
      aimActual = aimSmootherRef.current?.update(det.gunAimPoint, ahora) ?? null;
      muzzleActual = muzzleSmootherRef.current?.update(det.muzzlePoint, ahora) ?? null;
    }
    setAimPoint(aimActual ? { ...aimActual } : null);

    const estable = ahora - stableAtRef.current >= STABLE_MS;
    const fueraDeCooldown = ahora - ultimoDisparoRef.current >= cooldownMs;
    setIsArmed(estable && fueraDeCooldown);

    // Recoil: solo en estado PISTOL estable, con el disparo habilitado y con
    // detección real (los frames predichos del puente NO alimentan el recoil:
    // un dropout jamás debe terminar en disparo).
    if (enabled && estable && det && aimActual && !landmarksPredicted) {
      // Dirección del cañón (índice en 3D) para el tirón; si el dedo apunta
      // a la cámara su proyección XY es ~0 y se usa el fallback de siempre.
      let dirX = det.gunDirection.x;
      let dirY = det.gunDirection.y;
      const lenDir = Math.hypot(dirX, dirY);
      if (lenDir > 0) {
        dirX /= lenDir;
        dirY /= lenDir;
      } else {
        dirX = 1;
        dirY = 0;
      }
      const evento =
        detectorRef.current?.push({
          timestamp: ahora,
          palmCenter: det.palmCenter,
          thumbExtension: det.fingerExtensions.pulgar,
          thumbToIndexRatio: ratioSenal,
          aimDirection: { x: dirX, y: dirY },
          confidence: det.confidence,
        }) ?? null;

      if (evento) {
        setLastRecoilSignal(evento.signal);
        if (fueraDeCooldown) {
          ultimoDisparoRef.current = ahora;
          const speed = Math.hypot(evento.velocity.vx, evento.velocity.vy);
          const direction: AimPoint =
            speed > 1e-6
              ? { x: evento.velocity.vx / speed, y: evento.velocity.vy / speed }
              : { x: dirX, y: dirY };
          const disparo: ShotEvent = {
            aimPoint: { ...aimActual },
            muzzlePoint: muzzleActual ? { ...muzzleActual } : { ...det.muzzlePoint },
            direction,
            timestamp: ahora,
            confidence: det.confidence,
            signal: evento.signal,
            velocity: evento.velocity,
          };
          setLastShot(disparo);
          onShootRef.current?.(disparo);
        }
      }
    }
  }, [landmarks, rawLandmarks, cooldownMs, enabled, enterFrames, exitFrames, mirror, landmarksPredicted]);

  return {
    isPistol,
    isArmed,
    confidence,
    aimPoint,
    fingerExtensions,
    velocity,
    lastRecoilSignal,
    thumbToIndexRatio,
    onShoot: lastShot,
    isPredicted: landmarksPredicted,
  };
}
