import type { Difficulty } from '../game/gameState';
import type { Highscore } from '../game/highscore';
import type { LeaderboardEntry } from '../game/leaderboard';
import { GestureDiagram } from './GestureDiagram';

interface WelcomeScreenProps {
  onPlay: () => void;
  /** Modo práctica sin rondas (Fase 6C): entra directo, sin calibración. */
  onPractice: () => void;
  onOpenSettings: () => void;
  /** Resumen de la calibración guardada (chip), o null si aún no se calibró. */
  calibrationSummary?: string | null;
  isRequesting: boolean;
  error: string | null;
  highscore: Highscore;
  difficulty: Difficulty;
  onDifficultyChange: (difficulty: Difficulty) => void;
  leaderboard: LeaderboardEntry[];
}

const FOCO =
  'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-sky-900';

const RETRO_FONT = { fontFamily: '"Press Start 2P", monospace' };
const BODY_FONT = { fontFamily: '"VT323", monospace' };

/** Pantalla de inicio retro compacta: entra en una pantalla sin saturar. */
export function WelcomeScreen({
  onPlay,
  onPractice,
  onOpenSettings,
  calibrationSummary,
  isRequesting,
  error,
  highscore,
  difficulty,
  onDifficultyChange,
  leaderboard,
}: WelcomeScreenProps) {
  const topEntry = leaderboard[0];

  return (
    <main
      style={BODY_FONT}
      className="flex min-h-dvh w-full flex-col justify-between bg-[linear-gradient(180deg,#083d63_0%,#0e6ba8_80%,#1b7a32_80%,#114b1f_100%)] px-4 py-4 text-white select-none lg:h-dvh lg:overflow-hidden lg:px-8 lg:py-5"
    >
      {/* Cabecera compacta */}
      <header className="text-center">
        <p
          style={RETRO_FONT}
          className="text-[11px] tracking-widest text-amber-300 uppercase drop-shadow-[2px_2px_0_#000]"
        >
          ★ CAZA AR ★
        </p>
        <h1
          style={RETRO_FONT}
          className="mt-1 text-4xl tracking-wider text-white drop-shadow-[0_5px_0_#000] sm:text-5xl"
        >
          HUNTER
        </h1>
      </header>

      {/* Cuerpo principal: 2 columnas en escritorio para ahorrar altura */}
      <div className="mx-auto my-auto grid w-full max-w-5xl grid-cols-1 items-center gap-4 lg:grid-cols-12 lg:gap-6">
        {/* Columna izquierda: Gestos + Regla de objetivos */}
        <section
          aria-label="Cómo jugar"
          className="flex flex-col gap-3 border-4 border-sky-300 bg-slate-950/85 p-3.5 shadow-[5px_5px_0_#000] sm:p-4 lg:col-span-7"
        >
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-center sm:text-left">
            <div className="shrink-0 scale-90 border-2 border-white/20 bg-sky-950/70 p-1.5 sm:scale-95">
              <GestureDiagram />
            </div>

            <ul className="w-full space-y-2 text-xl leading-tight sm:text-2xl">
              <li>
                <span style={RETRO_FONT} className="text-xs text-amber-300">
                  1. APUNTA:{' '}
                </span>
                Pistola con índice y anular.
              </li>
              <li>
                <span style={RETRO_FONT} className="text-xs text-amber-300">
                  2. DISPARA:{' '}
                </span>
                Baja el pulgar o empuja la mano.
              </li>
              <li>
                <span style={RETRO_FONT} className="text-xs text-amber-300">
                  3. 3 VIDAS:{' '}
                </span>
                Cumple la meta de cada ronda.
              </li>
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-2 border-amber-400 bg-black/75 px-3 py-1.5 text-xl sm:text-2xl">
            <span className="font-bold text-emerald-400">✔ PATOS Y PALOMAS</span>
            <span className="font-bold text-rose-400">✖ PROTEGIDAS (-200)</span>
          </div>
        </section>

        {/* Columna derecha: Dificultad, Récord y Botón Jugar */}
        <section
          aria-label="Inicio rápido"
          className="flex flex-col items-center gap-3 border-4 border-white/80 bg-slate-950/85 p-4 text-center shadow-[5px_5px_0_#000] lg:col-span-5"
        >
          {/* Selector de dificultad */}
          <div className="w-full" role="group" aria-label="Dificultad del juego">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                style={RETRO_FONT}
                aria-pressed={difficulty === 'normal'}
                onClick={() => onDifficultyChange('normal')}
                className={`cursor-pointer border-3 border-black px-3 py-2.5 text-xs shadow-[3px_3px_0_#000] transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none ${FOCO} ${
                  difficulty === 'normal'
                    ? 'bg-amber-400 text-black'
                    : 'bg-sky-900 text-white hover:bg-sky-800'
                }`}
              >
                🦆 NORMAL
              </button>
              <button
                type="button"
                style={RETRO_FONT}
                aria-pressed={difficulty === 'hard'}
                onClick={() => onDifficultyChange('hard')}
                className={`cursor-pointer border-3 border-black px-3 py-2.5 text-xs shadow-[3px_3px_0_#000] transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none ${FOCO} ${
                  difficulty === 'hard'
                    ? 'bg-rose-500 text-white'
                    : 'bg-sky-900 text-white hover:bg-sky-800'
                }`}
              >
                🔥 DIFÍCIL
              </button>
            </div>
            <p className="mt-1.5 text-xl text-amber-200">
              {difficulty === 'hard'
                ? 'Meta 60% · 2 balas · 28s · Doradas ×5'
                : 'Meta 50% · 4 balas · 35s · Ritmo suave'}
            </p>
          </div>

          {/* Récord compacto (solo el top 1 para no ocupar altura) */}
          {topEntry ? (
            <div className="w-full border-2 border-amber-300/70 bg-black/65 px-3 py-1.5 text-xl">
              <span style={RETRO_FONT} className="mr-2 text-[10px] text-amber-300">
                🏆 TOP
              </span>
              <span className="font-bold">
                {topEntry.name}: {topEntry.score} PTS (R{topEntry.round})
              </span>
            </div>
          ) : (
            highscore.puntuacion > 0 && (
              <div className="w-full border-2 border-amber-300/70 bg-black/65 px-3 py-1.5 text-xl font-bold text-amber-200">
                🏆 RÉCORD: {highscore.puntuacion} PTS · R{highscore.ronda}
              </div>
            )
          )}

          {/* CTA principal */}
          <button
            type="button"
            style={RETRO_FONT}
            onClick={onPlay}
            disabled={isRequesting}
            className={`mt-1 w-full cursor-pointer border-4 border-black bg-amber-400 px-6 py-3.5 text-lg text-black shadow-[5px_5px_0_#000] transition hover:bg-amber-300 active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0_#000] disabled:cursor-wait disabled:opacity-70 sm:text-xl ${FOCO}`}
          >
            {isRequesting ? 'CARGANDO...' : error ? '↻ REINTENTAR' : '▶ JUGAR'}
          </button>

          {/* Acciones secundarias */}
          <div className="grid w-full grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onPractice}
              disabled={isRequesting}
              className={`cursor-pointer border-2 border-sky-300 bg-sky-950/90 px-3 py-1.5 text-xl text-white shadow-[3px_3px_0_#000] transition hover:bg-sky-900 disabled:cursor-wait disabled:opacity-70 ${FOCO}`}
            >
              🎯 PRÁCTICA
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className={`cursor-pointer border-2 border-sky-300 bg-sky-950/90 px-3 py-1.5 text-xl text-white shadow-[3px_3px_0_#000] transition hover:bg-sky-900 ${FOCO}`}
            >
              ⚙ AJUSTES (S)
            </button>
          </div>
        </section>
      </div>

      {/* Pie compacto: calibración + error o aviso de cámara */}
      <footer className="flex flex-wrap items-center justify-center gap-2 text-center">
        {calibrationSummary && (
          <span className="border-2 border-emerald-400 bg-emerald-950/90 px-3 py-0.5 text-lg text-emerald-200 shadow-[2px_2px_0_#000]">
            {calibrationSummary}
          </span>
        )}

        {error ? (
          <p
            role="alert"
            className="border-2 border-white bg-red-600 px-3 py-1 text-lg font-bold shadow-[3px_3px_0_#000]"
          >
            {error}
          </p>
        ) : (
          <p className="text-lg text-white/90 drop-shadow-[1px_1px_0_#000]">
            📷 Webcam local · Sin envío a servidores
          </p>
        )}
      </footer>
    </main>
  );
}