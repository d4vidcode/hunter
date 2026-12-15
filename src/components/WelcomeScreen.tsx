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
  'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200/90 focus-visible:ring-offset-2 focus-visible:ring-offset-sky-900';

/** Pantalla de inicio: título, instrucciones del gesto y botón Jugar. */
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
  return (
    <main className="flex h-dvh w-full flex-col items-center justify-center overflow-y-auto bg-gradient-to-b from-sky-900 via-sky-700 to-emerald-800 px-6 py-8 text-center text-white">
      <p className="mb-3 text-sm font-semibold tracking-[0.3em] text-amber-300 uppercase">
        Caza de aves · AR
      </p>
      <h1 className="text-6xl font-black tracking-tight drop-shadow-lg sm:text-7xl">HUNTER</h1>
      <p className="mt-4 max-w-xl text-lg text-white/90">
        Caza patos y palomas con tu mano en forma de pistola: apunta con índice y anular, y dispara
        con un micro-empujón o bajando el pulgar. Pero cuidado: las aves protegidas no se tocan.
      </p>

      <section
        aria-label="Cómo jugar"
        className="mt-8 flex w-full max-w-2xl flex-col items-center gap-6 rounded-3xl bg-black/25 px-6 py-6 shadow-xl backdrop-blur-sm sm:flex-row sm:text-left"
      >
        <GestureDiagram />
        <ol className="list-decimal space-y-3 pl-5 text-base text-white/95">
          <li>
            <strong>Forma la pistola:</strong> índice y anular extendidos hacia el ave, medio y
            meñique cerrados (el pulgar va libre).
          </li>
          <li>
            <strong>Apunta</strong> moviendo la mano: la mira sigue la punta de tus dedos índice y
            anular.
          </li>
          <li>
            <strong>Dispara</strong> con un pequeño micro-empujón de la mano o bajando el pulgar de
            golpe, como el martillo de una pistola.
          </li>
          <li>
            Tienes <strong>3 vidas</strong> y munición limitada. Caza al menos el{' '}
            <strong>60 %</strong> de las aves abatibles (patos y palomas) de cada ronda para no
            perder una vida; los escapados no restan puntos. El primer disparo de la ronda da{' '}
            <strong>+50</strong> de bonus si acierta. Y ojo: alcanzar una{' '}
            <strong>ave protegida</strong> resta 200 puntos (huye, no muere).
          </li>
        </ol>
      </section>

      <div className="mt-6" role="group" aria-label="Dificultad del juego">
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            aria-pressed={difficulty === 'normal'}
            onClick={() => onDifficultyChange('normal')}
            className={`cursor-pointer rounded-full px-6 py-2 font-bold shadow-lg transition ${FOCO} ${
              difficulty === 'normal'
                ? 'bg-amber-400 text-amber-950'
                : 'bg-white/15 text-white ring-1 ring-white/40 hover:bg-white/25'
            }`}
          >
            🦆 Normal
          </button>
          <button
            type="button"
            aria-pressed={difficulty === 'hard'}
            onClick={() => onDifficultyChange('hard')}
            className={`cursor-pointer rounded-full px-6 py-2 font-bold shadow-lg transition ${FOCO} ${
              difficulty === 'hard'
                ? 'bg-red-500 text-white'
                : 'bg-white/15 text-white ring-1 ring-white/40 hover:bg-white/25'
            }`}
          >
            🔥 Difícil
          </button>
        </div>
        <p className="mt-2 text-sm text-white/80">
          {difficulty === 'hard'
            ? 'Difícil: aves doradas (×5 pts y más rápidas), 2 balas por ave, 25 s por ronda y hay que cazar el 60 %.'
            : 'Normal: ritmo clásico, 3 balas por ave, 30 s por ronda y hay que cazar el 60 %.'}
        </p>
      </div>

      {leaderboard.length > 0 ? (
        <section
          aria-label="Mejores puntuaciones"
          className="mt-6 w-full max-w-sm rounded-2xl bg-black/30 px-5 py-4 shadow-lg backdrop-blur-sm"
        >
          <h2 className="text-sm font-black tracking-widest text-amber-300 uppercase">
            🏆 Mejores puntuaciones
          </h2>
          <ol className="mt-3 space-y-1.5 text-left">
            {leaderboard.slice(0, 3).map((entry, i) => (
              <li key={`${entry.date}-${i}`} className="flex items-baseline justify-between gap-3">
                <span className="font-bold">
                  {['🥇', '🥈', '🥉'][i]} {entry.name}
                </span>
                <span className="text-white/85 tabular-nums">
                  {entry.score} pts · ronda {entry.round}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        highscore.puntuacion > 0 && (
          <p className="mt-6 rounded-full bg-amber-400/20 px-5 py-2 font-bold text-amber-200 ring-1 ring-amber-300/50">
            🏆 Récord: {highscore.puntuacion} pts · ronda {highscore.ronda}
          </p>
        )
      )}

      <button
        type="button"
        onClick={onPlay}
        disabled={isRequesting}
        className={`mt-8 cursor-pointer rounded-full bg-amber-400 px-12 py-4 text-2xl font-black text-amber-950 shadow-lg transition hover:bg-amber-300 disabled:cursor-wait disabled:opacity-70 ${FOCO}`}
      >
        {isRequesting ? 'Pidiendo cámara…' : error ? '↻ Reintentar' : '▶ Jugar'}
      </button>

      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={onPractice}
          disabled={isRequesting}
          className={`cursor-pointer rounded-full bg-white/15 px-6 py-2.5 font-bold text-white shadow-lg ring-1 ring-white/40 transition hover:bg-white/25 disabled:cursor-wait disabled:opacity-70 ${FOCO}`}
        >
          🎯 Modo práctica
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className={`cursor-pointer rounded-full bg-white/15 px-6 py-2.5 font-bold text-white shadow-lg ring-1 ring-white/40 transition hover:bg-white/25 ${FOCO}`}
        >
          ⚙ Ajustes (S)
        </button>
      </div>

      {calibrationSummary && (
        <p className="mt-4 rounded-full bg-emerald-400/20 px-5 py-2 text-sm font-bold text-emerald-200 ring-1 ring-emerald-300/50">
          {calibrationSummary}
        </p>
      )}

      {error ? (
        <p
          role="alert"
          className="mt-6 max-w-md rounded-lg bg-red-600/90 px-4 py-3 text-sm font-medium"
        >
          {error}
        </p>
      ) : (
        <p className="mt-6 text-sm text-white/75">
          Necesitas una webcam. El video se procesa solo en tu navegador, sin enviarse a ningún
          servidor.
        </p>
      )}
    </main>
  );
}
