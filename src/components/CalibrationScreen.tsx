import { GestureDiagram } from './GestureDiagram';

interface CalibrationScreenProps {
  /** Callback ref para el <video> de la cámara. */
  setVideoRef: (element: HTMLVideoElement | null) => void;
  isModelLoaded: boolean;
  trackingError: string | null;
  isPistol: boolean;
  isArmed: boolean;
  /** Progreso 0..1 del gesto mantenido durante la calibración (~3,2 s). */
  progress: number;
  onSkip: () => void;
  onBack: () => void;
}

const FOCO =
  'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200/90 focus-visible:ring-offset-2 focus-visible:ring-offset-black';

/**
 * Pantalla de calibración (Fase 8): pide mantener el gesto pistola unos
 * segundos (subiendo/bajando el pulgar) para validar la detección y medir
 * el recorrido del gatillo antes de empezar la partida.
 */
export function CalibrationScreen({
  setVideoRef,
  isModelLoaded,
  trackingError,
  isPistol,
  isArmed,
  progress,
  onSkip,
  onBack,
}: CalibrationScreenProps) {
  const porcentaje = Math.round(progress * 100);
  const mensaje = trackingError
    ? trackingError
    : !isModelLoaded
      ? 'Cargando el detector de manos…'
      : progress >= 1
        ? '¡Gesto detectado! Empezando…'
          : isPistol
            ? isArmed
              ? '¡Así! Mantén la pistola y sube/baja el pulgar junto al índice 3 o 4 veces…'
              : 'Gesto detectado, mantén la pistola unos instantes…'
          : 'Muestra tu mano con forma de pistola frente a la cámara';

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-black text-white">
      <video
        ref={setVideoRef}
        autoPlay
        playsInline
        muted
        aria-label="Vista de la cámara (espejada) para calibración"
        style={{ transform: 'scaleX(-1)' }}
        className="absolute inset-0 h-full w-full object-cover"
      />

      <div className="absolute inset-x-0 top-0 z-10 flex flex-col items-center px-6 pt-6 text-center">
        <h1 className="text-4xl font-black tracking-tight drop-shadow-lg sm:text-5xl">
          CALIBRACIÓN
        </h1>
        <p className="mt-2 max-w-md text-white/90 drop-shadow">
          Haz el gesto pistola durante <strong>3 segundos</strong>: comprobamos que te detecta bien
          y medimos la confianza de tu mano, la velocidad natural de tu recoil y el recorrido de
          tu pulgar (sube y bájalo junto al índice 3 o 4 veces, sin prisa) para ajustar la
          sensibilidad y el gatillo a tu estilo (se guarda para la próxima vez).
        </p>
      </div>

      <div className="absolute inset-x-0 bottom-0 z-10 flex justify-center px-4 pb-6">
        <section
          aria-label="Estado de la calibración"
          className="w-full max-w-2xl rounded-3xl bg-black/65 px-6 py-5 shadow-2xl backdrop-blur-sm"
        >
          <div className="flex flex-col items-center gap-5 sm:flex-row">
            <div className="hidden w-44 shrink-0 sm:block">
              <GestureDiagram />
            </div>
            <div className="w-full">
              <p
                role="status"
                className={`text-lg font-bold ${trackingError ? 'text-red-400' : ''}`}
              >
                {mensaje}
              </p>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={porcentaje}
                aria-label="Progreso de calibración del gesto pistola"
                className="mt-3 h-3 overflow-hidden rounded-full bg-white/20"
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-100 ${isPistol ? 'bg-amber-400' : 'bg-white/40'}`}
                  style={{ width: `${porcentaje}%` }}
                />
              </div>
              <p className="mt-2 text-sm text-white/70 tabular-nums">{porcentaje}%</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={onSkip}
                  className={`cursor-pointer rounded-full bg-amber-400 px-6 py-2.5 font-black text-amber-950 shadow-lg transition hover:bg-amber-300 ${FOCO}`}
                >
                  ▶ Empezar ahora
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className={`cursor-pointer rounded-full bg-white/10 px-6 py-2.5 font-bold text-white ring-1 ring-white/30 transition hover:bg-white/20 ${FOCO}`}
                >
                  Volver
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
