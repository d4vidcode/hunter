import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { HudState, RoundBanner } from '../types';
import type { VersusRivalHud } from '../game/versus';
import { Hud } from './Hud';
import type { Duck } from '../game/duck';
import type { Dog } from '../game/dog';
import type { HitEffect } from '../game/gameState';
import type { Bullet } from '../game/projectiles';
import { RETICLE_SKINS, type DogSkinId, type ReticleSkinId } from '../game/skins';
import {
  drawBullets,
  drawDog,
  drawDucks,
  drawEfectoDisparo,
  drawForegroundGrass,
  drawHitEffects,
  drawMascota,
  drawScene3D,
  drawWind,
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
  /** Marcador del rival en el versus 1vs1 para el chip del HUD, o null. */
  rivalHud?: VersusRivalHud | null;
  /** true si la cámara está activa (alimenta el indicador visual). */
  isCameraReady: boolean;
  /** Libera la cámara y sale del escenario. */
  onStopCamera: () => void;
  /** Landmarks de la mano detectada (sin espejar), o null si no hay mano. */
  handLandmarks: NormalizedLandmark[][] | null;
  /** true si el modo debug (tecla D) está activado. */
  showDebug: boolean;
  /** Alterna el overlay de depuración (botón 🐞; en escritorio equivale a la tecla D). */
  onToggleDebug?: () => void;
  /** FPS de detección para el chip de debug. */
  detectionFps: number;
  /** Delegate del modelo de manos ('GPU' | 'CPU') para el chip de debug. */
  detectionDelegate?: 'GPU' | 'CPU' | null;
  /** true cuando el modelo de manos está cargado. */
  isHandModelLoaded: boolean;
  /** Error de carga del modelo de manos, o null. */
  handTrackingError: string | null;
  /** Punto de mira confirmado y suavizado (normalizado espejado), o null. */
  pistolAimPoint: AimPoint | null;
  /** Estado confirmado del gesto pistola (tras histéresis). */
  isPistolGesture: boolean;
  /** Forma estable y fuera de cooldown: acercar el pulgar al índice dispara. */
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
  /** Skin cosmética de la mira (por defecto, la clásica). */
  reticleSkin?: ReticleSkinId;
  /** Skin cosmética del perro ya desbloqueada y efectiva (por defecto, cobrizo). */
  dogSkin?: DogSkinId;
  /** Ropa equipada del perro (Tienda, Fase 4) o null. */
  ropaPerro?: string | null;
  /** Mascota compañera equipada (Tienda, Fase 4) o null. */
  mascota?: string | null;
  /** Efecto de destello al disparar equipado (Tienda, Fase 4). */
  efectoDisparo?: string;
  /** Modo puntero sin cámara: mira y disparo con ratón/táctil sobre el canvas. */
  pointerMode?: boolean;
  /** Disparo con puntero en coordenadas normalizadas de pantalla [0,1]. */
  onPointerShoot?: (aim: { x: number; y: number }) => void;
  /** true si el panel de ajustes está abierto: bloquea el disparo con puntero. */
  settingsOpen?: boolean;
  /** Viento de la ronda (deriva horizontal/s): dibuja sus rachas en el cielo. */
  wind?: number;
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
  rivalHud = null,
  isCameraReady,
  onStopCamera,
  handLandmarks,
  showDebug,
  onToggleDebug,
  detectionFps,
  detectionDelegate = null,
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
  reticleSkin = 'clasica',
  dogSkin = 'cobrizo',
  ropaPerro = null,
  mascota = null,
  efectoDisparo = 'clasico',
  pointerMode = false,
  onPointerShoot,
  settingsOpen = false,
  wind = 0,
}: GameStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Modo puntero (sin cámara): posición normalizada de ratón/dedo arrastrando
  // y flash local de disparo (el ratón dispara al bajar; el dedo, al soltar).
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);
  const pointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const [lastPointerShotAt, setLastPointerShotAt] = useState(0);
  const aimingPointerIdRef = useRef<number | null>(null);
  const apuntarConPuntero = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return { x: 0.5, y: 0.5 };
    }
    const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
    return {
      x: clamp01((e.clientX - rect.left) / rect.width),
      y: clamp01((e.clientY - rect.top) / rect.height),
    };
  };
  const dispararConPuntero = (punto: { x: number; y: number }) => {
    setLastPointerShotAt(performance.now());
    onPointerShoot?.(punto);
  };
  // Barra espaciadora: disparo extra en modo puntero (con ratón/táctil ya apuntado).
  useEffect(() => {
    if (!pointerMode) {
      return;
    }
    const alPulsar = (e: KeyboardEvent) => {
      if (e.code === 'Space' && pointerPosRef.current && !isPaused && !settingsOpen) {
        e.preventDefault();
        dispararConPuntero(pointerPosRef.current);
      }
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointerMode, isPaused, settingsOpen, onPointerShoot]);
  // Contadores para el FPS de render y el throttle del overlay debug (Fase 8).
  const framesRenderRef = useRef(0);
  const framesDebugRef = useRef(0);
  const [renderFps, setRenderFps] = useState(0);
  // Resolución adaptativa por FPS real: si el render cae <45 FPS se baja la
  // escala del backing (pasos de 0,1 hasta 0,5); si vuelve a ≥57 FPS durante
  // ~2 s se sube un paso hasta 1 (histéresis para no oscilar).
  const [perfScale, setPerfScale] = useState(1);
  const rachaAltaRef = useRef(0);
  useEffect(() => {
    const intervalo = window.setInterval(() => {
      const fps = framesRenderRef.current * 2;
      framesRenderRef.current = 0;
      setRenderFps(fps);
      if (fps > 0 && fps < 45) {
        rachaAltaRef.current = 0;
        setPerfScale((s) => Math.max(0.5, Math.round((s - 0.1) * 100) / 100));
      } else if (fps >= 57) {
        rachaAltaRef.current += 1;
        if (rachaAltaRef.current >= 4) {
          rachaAltaRef.current = 0;
          setPerfScale((s) => Math.min(1, Math.round((s + 0.1) * 100) / 100));
        }
      } else {
        rachaAltaRef.current = 0;
      }
    }, 500);
    return () => window.clearInterval(intervalo);
  }, []);
  // Tamaño base (escala 1): backing = tamaño CSS × DPR (cap 2, borde largo
  // máx. 2560 px), recalculado en resize/orientación. Aspecto = el de la
  // ventana: sin distorsión ni letterbox. El tamaño efectivo = base × escala
  // adaptativa; las cachés de render se invalidan solas al cambiar el tamaño.
  const [baseSize, setBaseSize] = useState<{ w: number; h: number }>({ w: 320, h: 240 });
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
      setBaseSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    ajustar();
    window.addEventListener('resize', ajustar);
    // En móvil la barra de URL cambia el alto útil sin un resize de ventana
    // fiable: el visualViewport avisa también de esos cambios.
    window.visualViewport?.addEventListener('resize', ajustar);
    return () => {
      window.removeEventListener('resize', ajustar);
      window.visualViewport?.removeEventListener('resize', ajustar);
    };
  }, []);
  const canvasSize = useMemo(
    () => ({
      w: Math.max(160, Math.round(baseSize.w * perfScale)),
      h: Math.max(120, Math.round(baseSize.h * perfScale)),
    }),
    [baseSize, perfScale],
  );

  // Dibujo del frame completo. useLayoutEffect (no useEffect): se ejecuta ANTES
  // del pintado, así un cambio de tamaño del backing (resize de móvil, escala
  // adaptativa) nunca deja un frame transparente sobre el vídeo de la cámara.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Fondo opaco siempre primero: si la escena fallara al dibujar, el lienzo
    // nunca queda transparente y la cámara no se ve a través de él.
    ctx.fillStyle = '#4fa8f8';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Sprites sin suavizar: al escalar imágenes píxel-art (R3) quedan duros.
    ctx.imageSmoothingEnabled = false;
    framesRenderRef.current += 1;
    framesDebugRef.current += 1;
    const ahora = performance.now();
    // Espacio 3D, juego y mira siempre; el overlay de landmarks solo en debug.
    drawScene3D(ctx);
    drawWind(ctx, wind, ahora);
    // Las aves llevadas se dibujan ANTES del perro: su cuello queda bajo el
    // hocico y el perro parece agarrarlas de verdad con la boca.
    drawDucks(ctx, ducks, ahora);
    // La hierba de primer plano va DEBAJO del perro: no debe taparlo.
    drawForegroundGrass(ctx);
    drawDog(ctx, dog, ahora, dogSkin, ropaPerro);
    drawMascota(ctx, mascota, dog, ahora);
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

    // Crosshair del punto de mira (mano con cámara, o puntero ratón/táctil).
    if (pistolAimPoint || (pointerMode && pointerPos)) {
      const radio = Math.max(5, canvas.width * 0.012);
      // Flash + retroceso de la mira tras el disparo (160 ms).
      const flashAt = Math.max(shotFlashAt, lastPointerShotAt);
      const flashP = flashAt > 0 ? Math.min(1, (ahora - flashAt) / 160) : 1;
      const retroceso = flashP < 1 ? radio * 0.45 * (1 - flashP) : 0;
      let centroBase: { x: number; y: number };
      if (!pistolAimPoint && pointerPos) {
        // Puntero: normalizado sobre el canvas a pantalla completa, sin mapeo de video.
        centroBase = { x: pointerPos.x * canvas.width, y: pointerPos.y * canvas.height };
      } else if (video && video.videoWidth > 0) {
        centroBase = {
          x: offsetX + (pistolAimPoint?.x ?? 0.5) * videoW,
          y: offsetY + (pistolAimPoint?.y ?? 0.5) * videoH,
        };
      } else {
        centroBase = {
          x: (pistolAimPoint?.x ?? 0.5) * canvas.width,
          y: (pistolAimPoint?.y ?? 0.5) * canvas.height,
        };
      }
      const centro = { x: centroBase.x, y: centroBase.y - retroceso };
      const skinMira = RETICLE_SKINS[reticleSkin];
      const color =
        !pistolAimPoint && pointerMode
          ? skinMira.pistol
          : isArmed
            ? skinMira.armed
            : isPistolGesture
              ? skinMira.pistol
              : skinMira.idle;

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
        drawEfectoDisparo(ctx, efectoDisparo, cx, cy, radio, flashP, skinMira.flash);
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
    reticleSkin,
    dogSkin,
    ropaPerro,
    mascota,
    efectoDisparo,
    pointerMode,
    pointerPos,
    lastPointerShotAt,
    wind,
  ]);

  return (
    <div className="bg-nes-sky relative h-dvh w-full overflow-hidden">
      {!pointerMode && (
        <video
          ref={setVideoRef}
          autoPlay
          playsInline
          muted
          aria-label="Vista de la cámara (espejada)"
          style={{ transform: 'scaleX(-1)' }}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      <canvas
        ref={canvasRef}
        width={canvasSize.w}
        height={canvasSize.h}
        aria-label="Escena del juego a pantalla completa (resolución interna adaptada a la ventana)"
        style={{ imageRendering: 'pixelated' }}
        className={`crisp absolute inset-0 h-full w-full ${pointerMode ? 'cursor-none touch-none' : ''}`}
        onPointerDown={(e) => {
          if (!pointerMode || isPaused || settingsOpen) {
            return;
          }
          const punto = apuntarConPuntero(e);
          setPointerPos(punto);
          pointerPosRef.current = punto;
          if (e.pointerType === 'touch') {
            // Táctil: el dedo primero apunta/arrastra; dispara al soltar (pointerup).
            aimingPointerIdRef.current = e.pointerId;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Sin captura explícita el arrastre sigue llegando al canvas.
            }
          } else {
            dispararConPuntero(punto);
          }
        }}
        onPointerMove={(e) => {
          if (!pointerMode) {
            return;
          }
          if (e.pointerType === 'touch' && aimingPointerIdRef.current !== e.pointerId) {
            return;
          }
          const punto = apuntarConPuntero(e);
          setPointerPos(punto);
          pointerPosRef.current = punto;
        }}
        onPointerUp={(e) => {
          if (
            !pointerMode ||
            e.pointerType !== 'touch' ||
            aimingPointerIdRef.current !== e.pointerId
          ) {
            return;
          }
          aimingPointerIdRef.current = null;
          const punto = apuntarConPuntero(e);
          setPointerPos(punto);
          pointerPosRef.current = punto;
          dispararConPuntero(punto);
        }}
        onPointerCancel={() => {
          aimingPointerIdRef.current = null;
        }}
      />
      <Hud hud={hud} rival={rivalHud} />

      {roundBanner && (
        <div
          key={roundBanner.key}
          role="status"
          className="round-banner-animation pointer-events-none absolute inset-x-0 top-[28%] z-20 flex justify-center px-6"
        >
          <p
            className={`rounded-2xl px-4 py-2 text-center text-2xl font-black tracking-wide shadow-2xl sm:rounded-3xl sm:px-10 sm:py-4 sm:text-7xl ${roundBanner.kind === 'perfect'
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
          className="pointer-events-none absolute inset-x-0 bottom-14 z-10 text-center text-[10px] font-black tracking-widest text-amber-300 uppercase drop-shadow-lg sm:bottom-20 sm:text-sm"
        >
          🎯 Práctica · sin rondas ni vidas · S = ajustes
        </p>
      )}

      {isPaused && (
        <div
          role="status"
          className="absolute inset-0 z-10 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="flex max-h-full flex-col items-center overflow-y-auto rounded-3xl bg-black/75 px-5 py-4 text-center shadow-2xl sm:px-8 sm:py-6">
            <p className="text-3xl font-black tracking-widest text-white sm:text-4xl">
              {isAutoPaused ? 'PAUSA AUTOMÁTICA' : 'PAUSA'}
            </p>
            {isAutoPaused && (
              <p className="mt-2 max-w-xs text-sm text-white/80">
                No se detecta tu mano. Muéstrala de nuevo para seguir jugando.
              </p>
            )}
            {!pointerMode && (
              <div className="mt-4 hidden w-56 shrink-0 sm:block">
                <img
                  src="/images/gesture.jpeg"
                  alt="Gesto de pistola con la mano para apuntar y disparar"
                  className="mx-auto w-full max-w-xs border-4 border-black"
                />
              </div>
            )}
            <p className="mt-3 max-w-xs text-sm text-white/80">
              {pointerMode
                ? 'Apunta con el ratón o arrastrando el dedo y dispara con clic, al soltar o con la barra espaciadora.'
                : 'Índice y anular extendidos apuntan; dispara acercando el pulgar al índice. Mover o retroceder la mano no dispara.'}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2 sm:mt-5 sm:gap-3">
              <button
                type="button"
                onClick={onTogglePause}
                className="cursor-pointer rounded-full bg-amber-400 px-5 py-2 text-sm font-black text-amber-950 shadow-lg transition hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200 sm:px-6 sm:py-2.5 sm:text-base"
              >
                ▶ Reanudar
              </button>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="cursor-pointer rounded-full bg-white/15 px-4 py-2 text-sm font-bold text-white ring-1 ring-white/40 transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200 sm:px-5 sm:py-2.5 sm:text-base"
                >
                  ⚙ Ajustes (S)
                </button>
              )}
              <button
                type="button"
                onClick={onStopCamera}
                className="cursor-pointer rounded-full bg-red-600 px-4 py-2 text-sm font-bold text-white shadow-lg transition hover:bg-red-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-300 sm:px-5 sm:py-2.5 sm:text-base"
              >
                Salir
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between px-2 py-1.5 sm:px-6 sm:py-4">
        <div className="flex flex-col items-start gap-2">
          {showDebug && (
            <div className="w-64 space-y-2 rounded-2xl bg-black/60 px-4 py-3 font-mono text-xs text-lime-300 backdrop-blur-sm">
              <p>
                {handTrackingError
                  ? `⚠ ${handTrackingError}`
                  : !isHandModelLoaded
                    ? 'DEBUG · cargando modelo…'
                    : `DEBUG · ${handLandmarks ? '21 landmarks' : 'sin mano'} · tracking ${detectionFps.toFixed(0)} FPS${detectionDelegate ? ` (${detectionDelegate})` : ''} · render ${renderFps.toFixed(0)} FPS · escala ${Math.round(perfScale * 100)}% · ${isPistolGesture ? (isArmed ? 'PISTOL · LISTO — baja el pulgar junto al índice' : 'PISTOL') : 'NO PISTOL'} · disparos: ${shotCount} · balas: ${ammo === Infinity ? '∞' : ammo}`}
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
            className="flex items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm sm:gap-2 sm:bg-black/50 sm:px-4 sm:py-2 sm:text-sm"
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full sm:h-2.5 sm:w-2.5 ${pointerMode ? 'animate-pulse bg-amber-400' : isCameraReady ? 'animate-pulse bg-green-400' : 'bg-red-500'}`}
            />
            {pointerMode ? 'Ratón/táctil' : isCameraReady ? 'Cámara activa' : 'Cámara inactiva'}
          </p>
          {onToggleDebug && (
            <button
              type="button"
              onClick={onToggleDebug}
              aria-pressed={showDebug}
              aria-label={showDebug ? 'Ocultar depuración' : 'Mostrar depuración (tecla D)'}
              className={`cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-bold shadow-lg backdrop-blur-sm transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 sm:px-3 sm:py-1.5 sm:text-xs ${showDebug
                  ? 'bg-amber-400 text-amber-950 hover:bg-amber-300'
                  : 'bg-black/50 text-white hover:bg-black/70'
                }`}
            >
              🐞<span className="hidden sm:inline"> Debug</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Abrir ajustes (tecla S)"
              className="cursor-pointer rounded-full bg-white px-3 py-1.5 text-base font-bold text-neutral-900 shadow-lg transition hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 sm:px-5 sm:py-2.5 sm:text-sm"
            >
              ⚙<span className="hidden sm:inline"> Ajustes</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={isMuted}
            aria-label={isMuted ? 'Activar sonido' : 'Silenciar sonido'}
            className="cursor-pointer rounded-full bg-white px-3 py-1.5 text-base font-bold text-neutral-900 shadow-lg transition hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            {isMuted ? '🔇' : '🔊'}
            <span className="hidden sm:inline"> {isMuted ? 'Sonido' : 'Silencio'}</span>
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            aria-pressed={isPaused}
            aria-label={isPaused ? 'Reanudar partida' : 'Pausar partida'}
            className="cursor-pointer rounded-full bg-amber-400 px-3 py-1.5 text-base font-bold text-amber-950 shadow-lg transition hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            {isPaused ? '▶' : '⏸'}
            <span className="hidden sm:inline"> {isPaused ? 'Reanudar' : 'Pausar'}</span>
          </button>
          <button
            type="button"
            onClick={onStopCamera}
            aria-label={pointerMode ? 'Salir al inicio' : 'Detener la cámara y salir al inicio'}
            className="cursor-pointer rounded-full bg-red-600 px-3 py-1.5 text-base font-bold text-white shadow-lg transition hover:bg-red-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-300 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            ✕<span className="hidden sm:inline"> {pointerMode ? 'Salir' : 'Detener cámara'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
