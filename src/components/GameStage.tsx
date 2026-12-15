import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { HudState, RoundBanner } from '../types';
import { GestureDiagram } from './GestureDiagram';
import { Hud } from './Hud';
import type { Duck } from '../game/duck';
import type { Dog } from '../game/dog';
import type { HitEffect } from '../game/gameState';
import type { Bullet } from '../game/projectiles';
import {
  drawBullets,
  drawDog,
  drawDucks,
  drawForegroundGrass,
  drawHitEffects,
  drawScene3D,
  drawWorldDebug,
} from '../game/render';
import type { AimPoint, FingerExtensions, RecoilSignal, Velocity } from '../vision/pistolDetector';

// Conexiones estándar de los 21 landmarks de MediaPipe Hands (pares start/end).
const CONEXIONES_MANO: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
];

interface GameStageProps {
  /** Ref del <video> gestionada por useCamera. */
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Callback ref que (re)asigna el stream al montar el <video>. */
  setVideoRef: (element: HTMLVideoElement | null) => void;
  hud: HudState;
  /** true si la cámara está activa (alimenta el indicador visual). */
  isCameraReady: boolean;
  /** Libera la cámara y sale del escenario. */
  onStopCamera: () => void;
  /** Landmarks de la mano detectada (sin espejar), o null si no hay mano. */
  handLandmarks: NormalizedLandmark[][] | null;
  /** true si el modo debug (tecla D) está activado. */
  showDebug: boolean;
  /** FPS de detección para el chip de debug. */
  detectionFps: number;
  /** true cuando el modelo de manos está cargado. */
  isHandModelLoaded: boolean;
  /** Error de carga del modelo de manos, o null. */
  handTrackingError: string | null;
  /** Punto de mira confirmado y suavizado (normalizado espejado), o null. */
  pistolAimPoint: AimPoint | null;
  /** Estado confirmado del gesto pistola (tras histéresis). */
  isPistolGesture: boolean;
  /** Forma estable y fuera de cooldown: un recoil (pulgar o micro-empujón) dispara. */
  isArmed: boolean;
  /** Instante del último disparo (performance.now) para el flash de la mira; 0 si ninguno. */
  shotFlashAt: number;
  /** Scores de extensión por dedo para las barras de debug. */
  fingerExtensions: FingerExtensions;
  /** Velocidad de la palma para el debug. */
  recoilVelocity: Velocity;
  /** Última señal de recoil detectada para el debug. */
  lastRecoilSignal: RecoilSignal | null;
  /** Disparos válidos registrados (hits + misses del motor). */
  shotCount: number;
  /** Balas restantes en la ronda. */
  ammo: number;
  /** Patos del motor a renderizar. */
  ducks: Duck[];
  /** Perro risueño en escena, o null (Fase 9). */
  dog: Dog | null;
  /** Balas en vuelo por el espacio 3D (Fase 5B). */
  bullets: Bullet[];
  /** true si el debug del mundo 3D (tecla G) está activado. */
  showWorldDebug: boolean;
  /** Popups "+puntos" de los últimos aciertos. */
  effects: HitEffect[];
  /** Banner central de transición de ronda, o null. */
  roundBanner: RoundBanner | null;
  /** true si la partida está pausada (loop parado). */
  isPaused: boolean;
  /** true si la pausa es automática por pérdida de tracking (Fase 8). */
  isAutoPaused: boolean;
  /** Alterna pausa/reanudación. */
  onTogglePause: () => void;
  /** true si el sonido está silenciado. */
  isMuted: boolean;
  /** Alterna el silencio de los efectos de sonido. */
  onToggleMute: () => void;
  /** Abre el panel de ajustes (tecla S). */
  onOpenSettings?: () => void;
  /** true en modo práctica: muestra la insignia «sin rondas». */
  practice?: boolean;
}

/**
 * Escenario de juego (R1 Duck Hunt NES + resolución adaptativa): el canvas
 * ocupa todo el viewport y su resolución interna se ajusta al tamaño real
 * de la ventana multiplicado por el DPR (capado), al redimensionar u rotar
 * la pantalla; el fondo NES opaco tapa el <video> espejado, que queda solo
 * para tracking (el PiP llega en R7).
 * En modo debug (tecla D) dibuja los landmarks de la mano sobre el canvas.
 */
export function GameStage({
  videoRef,
  setVideoRef,
  hud,
  isCameraReady,
  onStopCamera,
  handLandmarks,
  showDebug,
  detectionFps,
  isHandModelLoaded,
  handTrackingError,
  pistolAimPoint,
  isPistolGesture,
  isArmed,
  shotFlashAt,
  fingerExtensions,
  recoilVelocity,
  lastRecoilSignal,
  shotCount,
  ammo,
  ducks,
  dog,
  bullets,
  showWorldDebug,
  effects,
  roundBanner,
  isPaused,
  isAutoPaused,
  onTogglePause,
  isMuted,
  onToggleMute,
  onOpenSettings,
  practice,
}: GameStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Contadores para el FPS de render y el throttle del overlay debug (Fase 8).
  const framesRenderRef = useRef(0);
  const framesDebugRef = useRef(0);
  const [renderFps, setRenderFps] = useState(0);
  useEffect(() => {
    const intervalo = window.setInterval(() => {
      setRenderFps(framesRenderRef.current * 2);
      framesRenderRef.current = 0;
    }, 500);
    return () => window.clearInterval(intervalo);
  }, []);
  // Resolución adaptativa: backing = tamaño CSS × DPR (cap 2, borde largo
  // máx. 2560 px para no disparar el coste de fill en 4K), recalculado en
  // resize/orientación. Aspecto = el de la ventana: sin distorsión ni
  // letterbox en pantallas anchas, estrechas o verticales.
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>({ w: 320, h: 240 });
  useLayoutEffect(() => {
    const ajustar = () => {
      const canvas = canvasRef.current;
      if (!canvas) {
        return;
      }
      const cssW = canvas.clientWidth || window.innerWidth;
      const cssH = canvas.clientHeight || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const escala = Math.min(dpr, 2560 / Math.max(cssW, cssH));
      const w = Math.max(160, Math.round(cssW * escala));
      const h = Math.max(120, Math.round(cssH * escala));
      setCanvasSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    ajustar();
    window.addEventListener('resize', ajustar);
    return () => window.removeEventListener('resize', ajustar);
  }, []);

  // Dibujo debug: landmarks + conexiones, con espejado y mapeo object-cover.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Sprites sin suavizar: al escalar imágenes píxel-art (R3) quedan duros.
    ctx.imageSmoothingEnabled = false;
    framesRenderRef.current += 1;
    framesDebugRef.current += 1;
    const ahora = performance.now();
    // Espacio 3D, juego y mira siempre; el overlay de landmarks solo en debug.
    drawScene3D(ctx);
    drawDucks(ctx, ducks, ahora);
    drawDog(ctx, dog, ahora);
    drawForegroundGrass(ctx);
    drawBullets(ctx, bullets);
    drawHitEffects(ctx, effects, ahora);
    if (showWorldDebug) {
      drawWorldDebug(ctx, ducks, pistolAimPoint);
    }

    const video = videoRef.current;
    // Mismo cálculo que object-cover: escala para cubrir y recorta el sobrante.
    // Si el tamaño del video aún no se conoce, se mapea directo al canvas.
    const escala =
      video && video.videoWidth > 0
        ? Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight)
        : 1;
    const videoW = (video?.videoWidth ?? 0) * escala;
    const videoH = (video?.videoHeight ?? 0) * escala;
    const offsetX = (canvas.width - videoW) / 2;
    const offsetY = (canvas.height - videoH) / 2;

    const aPixeles = (lm: NormalizedLandmark) =>
      video && video.videoWidth > 0
        ? // X invertida: el video se muestra espejado con scaleX(-1).
          { x: offsetX + (1 - lm.x) * videoW, y: offsetY + lm.y * videoH }
        : { x: (1 - lm.x) * canvas.width, y: lm.y * canvas.height };

    // Overlay de landmarks solo en debug y a mitad de frames (throttle Fase 8).
    if (
      showDebug &&
      framesDebugRef.current % 2 === 0 &&
      handLandmarks &&
      handLandmarks.length > 0
    ) {
      const puntos = handLandmarks[0].map(aPixeles);

      ctx.lineWidth = Math.max(2, canvas.width * 0.0015);
      ctx.strokeStyle = '#22ff88';
      ctx.beginPath();
      for (const [start, end] of CONEXIONES_MANO) {
        const desde = puntos[start];
        const hasta = puntos[end];
        if (desde && hasta) {
          ctx.moveTo(desde.x, desde.y);
          ctx.lineTo(hasta.x, hasta.y);
        }
      }
      ctx.stroke();

      const radioPunto = Math.max(3, canvas.width * 0.004);
      puntos.forEach((punto, i) => {
        ctx.beginPath();
        ctx.arc(punto.x, punto.y, i === 0 ? radioPunto * 1.5 : radioPunto, 0, Math.PI * 2);
        ctx.fillStyle = i === 0 ? '#ffd166' : '#ff2d55';
        ctx.fill();
        ctx.lineWidth = Math.max(1, radioPunto * 0.35);
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      });
    }

    // Crosshair del punto de mira (aimPoint ya viene espejado [0,1] y suavizado).
    if (pistolAimPoint) {
      const radio = Math.max(5, canvas.width * 0.012);
      // Flash + retroceso de la mira tras el disparo (160 ms).
      const flashP = shotFlashAt > 0 ? Math.min(1, (ahora - shotFlashAt) / 160) : 1;
      const retroceso = flashP < 1 ? radio * 0.45 * (1 - flashP) : 0;
      const centroBase =
        video && video.videoWidth > 0
          ? {
              x: offsetX + pistolAimPoint.x * videoW,
              y: offsetY + pistolAimPoint.y * videoH,
            }
          : { x: pistolAimPoint.x * canvas.width, y: pistolAimPoint.y * canvas.height };
      const centro = { x: centroBase.x, y: centroBase.y - retroceso };
      const color = isArmed ? '#f8b800' : isPistolGesture ? '#22ff88' : '#e5e5e5';

      // Mira pixelada NES: cruz de bloques alineados a la rejilla lógica,
      // con sombra negra desplazada y esquinas en escuadra. Sin círculos.
      const unidad = Math.max(2, Math.round(Math.min(canvas.width / 320, canvas.height / 240)));
      const cx = Math.round(centro.x / unidad) * unidad;
      const cy = Math.round(centro.y / unidad) * unidad;
      const rU = Math.max(3, Math.round(radio / unidad));
      const bloque = (xU: number, yU: number, wU: number, hU: number, offU: number): void => {
        ctx.fillRect(
          cx + (xU + offU) * unidad,
          cy + (yU + offU) * unidad,
          wU * unidad,
          hU * unidad,
        );
      };
      const dibujarCruz = (fill: string, offU: number): void => {
        ctx.fillStyle = fill;
        // Brazos horizontales y verticales con hueco central.
        bloque(-rU * 2, 0, rU + 1, 1, offU);
        bloque(rU - 1, 0, rU + 1, 1, offU);
        bloque(0, -rU * 2, 1, rU + 1, offU);
        bloque(0, rU - 1, 1, rU + 1, offU);
        // Bloque central.
        bloque(0, 0, 1, 1, offU);
        // Escuadras de esquina a ±rU.
        for (const sx of [-1, 1] as const) {
          for (const sy of [-1, 1] as const) {
            bloque(sx * rU, sy * rU, sx > 0 ? 2 : -1, 1, offU);
            bloque(sx * rU, sy * rU, 1, sy > 0 ? 2 : -1, offU);
          }
        }
      };
      dibujarCruz('#000000', 1);
      dibujarCruz(color, 0);

      if (flashP < 1) {
        ctx.globalAlpha = 1 - flashP;
        ctx.strokeStyle = '#f8b800';
        ctx.lineWidth = Math.max(2, unidad);
        const lado = Math.round((radio * (1 + flashP * 1.8)) / unidad) * unidad * 2;
        ctx.strokeRect(cx - lado / 2, cy - lado / 2, lado, lado);
        ctx.globalAlpha = 1;
      }
    }
  }, [
    canvasSize,
    ducks,
    dog,
    bullets,
    showWorldDebug,
    effects,
    handLandmarks,
    showDebug,
    videoRef,
    pistolAimPoint,
    isPistolGesture,
    isArmed,
    shotFlashAt,
  ]);

  return (
    <div className="bg-nes-sky relative h-dvh w-full overflow-hidden">
      <video
        ref={setVideoRef}
        autoPlay
        playsInline
        muted
        aria-label="Vista de la cámara (espejada)"
        style={{ transform: 'scaleX(-1)' }}
        className="absolute inset-0 h-full w-full object-cover"
      />
      <canvas
        ref={canvasRef}
        width={canvasSize.w}
        height={canvasSize.h}
        aria-label="Escena del juego a pantalla completa (resolución interna adaptada a la ventana)"
        style={{ imageRendering: 'pixelated' }}
        className="crisp absolute inset-0 h-full w-full"
      />
      <Hud hud={hud} />

      {roundBanner && (
        <div
          key={roundBanner.key}
          role="status"
          className="round-banner-animation pointer-events-none absolute inset-x-0 top-[28%] z-20 flex justify-center px-6"
        >
          <p
            className={`rounded-3xl px-10 py-4 text-center text-5xl font-black tracking-wide shadow-2xl sm:text-7xl ${
              roundBanner.kind === 'perfect'
                ? 'bg-emerald-400 text-emerald-950'
                : roundBanner.kind === 'fail'
                  ? 'bg-red-500 text-white'
                  : 'bg-amber-400 text-amber-950'
            }`}
          >
            {roundBanner.text}
          </p>
        </div>
      )}

      {practice && (
        <p
          role="status"
          className="pointer-events-none absolute inset-x-0 bottom-20 z-10 text-center text-sm font-black tracking-widest text-amber-300 uppercase drop-shadow-lg"
        >
          🎯 Práctica · sin rondas ni vidas · S = ajustes
        </p>
      )}

      {isPaused && (
        <div
          role="status"
          className="absolute inset-0 z-10 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="flex max-h-full flex-col items-center overflow-y-auto rounded-3xl bg-black/75 px-8 py-6 text-center shadow-2xl">
            <p className="text-4xl font-black tracking-widest text-white">
              {isAutoPaused ? 'PAUSA AUTOMÁTICA' : 'PAUSA'}
            </p>
            {isAutoPaused && (
              <p className="mt-2 max-w-xs text-sm text-white/80">
                No se detecta tu mano. Muéstrala de nuevo para seguir jugando.
              </p>
            )}
            <div className="mt-4 hidden w-56 shrink-0 sm:block">
              <GestureDiagram />
            </div>
            <p className="mt-3 max-w-xs text-sm text-white/80">
              Índice y anular extendidos apuntan; dispara con un micro-empujón de la mano o bajando
              el pulgar.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={onTogglePause}
                className="cursor-pointer rounded-full bg-amber-400 px-6 py-2.5 font-black text-amber-950 shadow-lg transition hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200"
              >
                ▶ Reanudar
              </button>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="cursor-pointer rounded-full bg-white/15 px-5 py-2.5 font-bold text-white ring-1 ring-white/40 transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200"
                >
                  ⚙ Ajustes (S)
                </button>
              )}
              <button
                type="button"
                onClick={onStopCamera}
                className="cursor-pointer rounded-full bg-red-600 px-5 py-2.5 font-bold text-white shadow-lg transition hover:bg-red-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-300"
              >
                Salir
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between px-6 py-4">
        <div className="flex flex-col items-start gap-2">
          {showDebug && (
            <div className="w-64 space-y-2 rounded-2xl bg-black/60 px-4 py-3 font-mono text-xs text-lime-300 backdrop-blur-sm">
              <p>
                {handTrackingError
                  ? `⚠ ${handTrackingError}`
                  : !isHandModelLoaded
                    ? 'DEBUG · cargando modelo…'
                    : `DEBUG · ${handLandmarks ? '21 landmarks' : 'sin mano'} · tracking ${detectionFps.toFixed(0)} FPS · render ${renderFps.toFixed(0)} FPS · ${isPistolGesture ? (isArmed ? 'PISTOL · LISTO — baja el pulgar junto al índice' : 'PISTOL') : 'NO PISTOL'} · disparos: ${shotCount} · balas: ${ammo === Infinity ? '∞' : ammo}`}
              </p>
              {isHandModelLoaded && !handTrackingError && (
                <>
                  {(
                    [
                      ['índice', fingerExtensions.index],
                      ['anular', fingerExtensions.anular],
                      ['medio (cerrado)', 1 - fingerExtensions.medio],
                      ['meñique (cerrado)', 1 - fingerExtensions.menique],
                      ['pulgar', fingerExtensions.pulgar],
                    ] as const
                  ).map(([etiqueta, valor]) => (
                    <div key={etiqueta} className="flex items-center gap-2">
                      <span className="w-28 shrink-0">{etiqueta}</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/20">
                        <span
                          className="block h-full rounded-full bg-lime-400"
                          style={{ width: `${Math.round(Math.max(0, Math.min(1, valor)) * 100)}%` }}
                        />
                      </span>
                      <span className="w-8 text-right tabular-nums">
                        {Math.round(Math.max(0, Math.min(1, valor)) * 100)}%
                      </span>
                    </div>
                  ))}
                  <p>
                    recoil: {lastRecoilSignal ?? '—'} · vel ({recoilVelocity.vx.toFixed(2)},{' '}
                    {recoilVelocity.vy.toFixed(2)}) u/s
                  </p>
                </>
              )}
            </div>
          )}
          <p
            role="status"
            className="flex items-center gap-2 rounded-full bg-black/50 px-4 py-2 text-sm font-medium text-white backdrop-blur-sm"
          >
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 rounded-full ${isCameraReady ? 'animate-pulse bg-green-400' : 'bg-red-500'}`}
            />
            {isCameraReady ? 'Cámara activa' : 'Cámara inactiva'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Abrir ajustes (tecla S)"
              className="cursor-pointer rounded-full bg-white px-5 py-2.5 text-sm font-bold text-neutral-900 shadow-lg transition hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300"
            >
              ⚙ Ajustes
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={isMuted}
            aria-label={isMuted ? 'Activar sonido' : 'Silenciar sonido'}
            className="cursor-pointer rounded-full bg-white px-5 py-2.5 text-sm font-bold text-neutral-900 shadow-lg transition hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300"
          >
            {isMuted ? '🔇 Sonido' : '🔊 Silencio'}
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            aria-pressed={isPaused}
            className="cursor-pointer rounded-full bg-amber-400 px-5 py-2.5 text-sm font-bold text-amber-950 shadow-lg transition hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200"
          >
            {isPaused ? 'Reanudar' : 'Pausar'}
          </button>
          <button
            type="button"
            onClick={onStopCamera}
            aria-label="Detener la cámara y salir al inicio"
            className="cursor-pointer rounded-full bg-red-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg transition hover:bg-red-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-300"
          >
            Detener cámara
          </button>
        </div>
      </div>
    </div>
  );
}
