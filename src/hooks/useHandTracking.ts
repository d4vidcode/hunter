import type { HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useEffect, useRef, useState } from 'react';

/**
 * MediaPipe se carga con import dinámico (carga diferida): el chunk de
 * tasks-vision (~600 kB) no entra en el bundle inicial ni se descarga en
 * modo ratón/táctil, donde el tracking ni se habilita. Los tipos sí son
 * estáticos porque se borran al compilar.
 */
type VisionModule = typeof import('@mediapipe/tasks-vision');

function cargarModuloVision(): Promise<VisionModule> {
  return import('@mediapipe/tasks-vision');
}

export interface UseHandTrackingOptions {
  /** Si es false, no se carga el modelo ni se detecta (p. ej. fuera del juego). */
  enabled?: boolean;
}

export interface UseHandTrackingResult {
  /** Landmarks por mano detectada, o null si no hay mano. Coordenadas SIN espejar. */
  landmarks: NormalizedLandmark[][] | null;
  /** FPS medio de detección (actualizado ~2 veces/s). */
  fps: number;
  /** true cuando el modelo está creado y listo para detectar. */
  isLoaded: boolean;
  /** Mensaje en español si el modelo no pudo cargarse, o null. */
  error: string | null;
}

const BASE_URL = import.meta.env.BASE_URL ?? '/';
const WASM_PATH = `${BASE_URL}mediapipe/wasm`;
const MODEL_PATH = `${BASE_URL}models/hand_landmarker.task`;

/** Resolución de inferencia: los landmarks son coordenadas normalizadas, así
 *  que escalar la entrada no afecta a la proyección y acelera la detección.
 *  El render y el fondo de cámara siguen a resolución completa. El ancho es
 *  fijo y el alto se deriva del aspecto del video (sin deformar la mano:
 *  estirar 16:9 a 4:3 cambiaba los ángulos de los dedos y rompía el gesto). */
const INFERENCE_WIDTH = 640;

/** ¿Hay WebGL disponible? Sin WebGL se fuerza el delegate CPU de MediaPipe. */
function hayWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Crea el HandLandmarker con el delegate indicado. */
async function crearHandLandmarker(
  vision: VisionModule,
  delegate: 'GPU' | 'CPU',
): Promise<HandLandmarker> {
  const fileset = await vision.FilesetResolver.forVisionTasks(WASM_PATH);
  return vision.HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_PATH, delegate },
    runningMode: 'VIDEO',
    numHands: 1,
    // Umbrales permisivos: con movimientos bruscos (recoil) la presencia cae
    // unos frames; 0.5 la perdía y la mano «dejaba de reconocerse».
    minHandDetectionConfidence: 0.4,
    minHandPresenceConfidence: 0.3,
    minTrackingConfidence: 0.3,
  });
}

/**
 * Detección de landmarks de la mano en tiempo real (Fase 3) sobre el <video>
 * referenciado. Bucle con requestAnimationFrame detectando solo cuando el
 * video avanza a un frame nuevo. Los landmarks se devuelven en coordenadas
 * de la imagen original; el espejado visual lo aplica la capa de dibujo.
 */
export function useHandTracking(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  options: UseHandTrackingOptions = {},
): UseHandTrackingResult {
  const { enabled = true } = options;
  const [landmarks, setLandmarks] = useState<NormalizedLandmark[][] | null>(null);
  const [fps, setFps] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fpsRef = useRef(0);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let cancelado = false;
    let vision: VisionModule | null = null;
    let landmarker: HandLandmarker | null = null;
    let rafId = 0;
    let ultimoVideoTime = -1;
    let ultimoTimestamp = 0;
    let frames = 0;
    let ventanaInicio = performance.now();
    let delegateActual: 'GPU' | 'CPU' = 'GPU';
    let modeloCargado = false;
    let erroresConsecutivos = 0;
    let primeraDeteccion = false;
    let recreando = false;

    // Canvas de inferencia reutilizado en cada frame (Fase 8): se dibuja el
    // video escalado una sola vez por detección, sin crear buffers nuevos.
    // Su alto se ajusta al aspecto del video al conocerlo (ver INFERENCE_WIDTH).
    const canvasInferencia = document.createElement('canvas');
    canvasInferencia.width = INFERENCE_WIDTH;
    canvasInferencia.height = 480;
    const contextoInferencia = canvasInferencia.getContext('2d', { alpha: false });

    // Log de FPS de detección cada 2 segundos (verificación de la fase).
    const logInterval = window.setInterval(() => {
      if (modeloCargado) {
        console.log(`[HandTracking] FPS detección: ${fpsRef.current.toFixed(1)}`);
      }
    }, 2000);

    // Si la inferencia GPU falla de forma repetida (la creación puede pasar
    // pero detectForVideo no), se recrea el modelo con CPU automáticamente.
    const recrearConCPU = async () => {
      if (recreando || cancelado) {
        return;
      }
      recreando = true;
      landmarker?.close();
      landmarker = null;
      modeloCargado = false;
      setIsLoaded(false);
      try {
        vision ??= await cargarModuloVision();
        landmarker = await crearHandLandmarker(vision, 'CPU');
        if (cancelado) {
          landmarker.close();
          landmarker = null;
          return;
        }
        delegateActual = 'CPU';
        erroresConsecutivos = 0;
        modeloCargado = true;
        setIsLoaded(true);
        console.log('[HandTracking] Modelo recreado con delegate CPU');
      } catch (err) {
        console.error('[HandTracking] Fallo al recrear el modelo en CPU:', err);
        if (!cancelado) {
          setError('No se pudo cargar el modelo de detección de manos.');
        }
      } finally {
        recreando = false;
      }
    };

    const detectar = () => {
      if (cancelado) {
        return;
      }
      rafId = requestAnimationFrame(detectar);

      const video = videoRef.current;
      if (
        !video ||
        !landmarker ||
        !contextoInferencia ||
        video.readyState < 2 ||
        video.paused ||
        video.ended
      ) {
        return;
      }
      // Solo detectar ante un frame de video nuevo (evita repetir el mismo).
      if (video.currentTime === ultimoVideoTime) {
        return;
      }
      ultimoVideoTime = video.currentTime;

      // detectForVideo exige timestamps estrictamente crecientes.
      const ahora = performance.now();
      const timestamp = ahora > ultimoTimestamp ? ahora : ultimoTimestamp + 1;
      ultimoTimestamp = timestamp;

      let result;
      try {
        // Se infiere sobre la copia escalada reutilizada, sin deformar el
        // aspecto del video (si cambia el tamaño, se redimensiona el lienzo).
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          const alto = Math.round((INFERENCE_WIDTH * video.videoHeight) / video.videoWidth);
          if (canvasInferencia.height !== alto) {
            canvasInferencia.height = alto;
          }
        }
        contextoInferencia.drawImage(video, 0, 0, canvasInferencia.width, canvasInferencia.height);
        result = landmarker.detectForVideo(canvasInferencia, timestamp);
      } catch (err) {
        console.warn('[HandTracking] Error en detectForVideo:', err);
        erroresConsecutivos += 1;
        if (erroresConsecutivos >= 5 && delegateActual === 'GPU') {
          void recrearConCPU();
        }
        return;
      }
      erroresConsecutivos = 0;

      frames += 1;
      const transcurrido = ahora - ventanaInicio;
      if (transcurrido >= 500) {
        const fpsCalculado = (frames * 1000) / transcurrido;
        fpsRef.current = fpsCalculado;
        setFps(fpsCalculado);
        frames = 0;
        ventanaInicio = ahora;
      }

      // Sin mano -> null (la capa de dibujo limpia el overlay sin errores).
      if (result.landmarks.length === 0) {
        setLandmarks((prev) => (prev === null ? prev : null));
      } else {
        if (!primeraDeteccion) {
          primeraDeteccion = true;
          console.log(
            `[HandTracking] Primera detección: ${result.landmarks[0].length} landmarks (delegate ${delegateActual})`,
          );
        }
        setLandmarks(result.landmarks);
      }
    };

    void (async () => {
      try {
        let creado: HandLandmarker;
        // Sin WebGL se entra directamente con CPU (fallback Canvas 2D / wasm).
        const preferido: 'GPU' | 'CPU' = hayWebGL() ? 'GPU' : 'CPU';
        vision = await cargarModuloVision();
        if (cancelado) {
          return;
        }
        try {
          creado = await crearHandLandmarker(vision, preferido);
          delegateActual = preferido;
        } catch {
          creado = await crearHandLandmarker(vision, 'CPU');
          delegateActual = 'CPU';
        }
        if (cancelado) {
          creado.close();
          return;
        }
        landmarker = creado;
        modeloCargado = true;
        setIsLoaded(true);
        console.log(`[HandTracking] Modelo cargado (delegate ${delegateActual})`);
        rafId = requestAnimationFrame(detectar);
      } catch (err) {
        console.error('[HandTracking] No se pudo cargar el modelo:', err);
        if (!cancelado) {
          setError('No se pudo cargar el modelo de detección de manos.');
        }
      }
    })();

    return () => {
      cancelado = true;
      cancelAnimationFrame(rafId);
      window.clearInterval(logInterval);
      landmarker?.close();
      landmarker = null;
      setIsLoaded(false);
      setLandmarks(null);
      fpsRef.current = 0;
      setFps(0);
    };
  }, [enabled, videoRef]);

  return { landmarks, fps, isLoaded, error };
}
