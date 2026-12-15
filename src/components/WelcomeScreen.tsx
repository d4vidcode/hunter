import { useState } from 'react';
import type { Difficulty } from '../game/gameState';
import type { Highscore } from '../game/highscore';
import type { LeaderboardEntry } from '../game/leaderboard';
import { ACHIEVEMENTS, type AchievementId } from '../game/achievements';
import { decodificarSemilla } from '../game/seed';
import type { ControlMode } from '../settings';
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
  /** Juega el reto diario (semilla de hoy para todos). */
  onDaily: () => void;
  /** Juega con una semilla compartida ya decodificada. */
  onSeedPlay: (seed: number) => void;
  /** Código del reto de hoy, para enseñar/compartir. */
  codigoDiario: string;
  /** Logros ya desbloqueados (progreso meta). */
  logrosDesbloqueados: AchievementId[];
  /** Modo de control: cámara (mano-pistola) o puntero (ratón/táctil sin cámara). */
  controlMode: ControlMode;
  onControlModeChange: (mode: ControlMode) => void;
}

const FOCO =
  'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-sky-900';

const RETRO_FONT = { fontFamily: '"Press Start 2P", monospace' };
const BODY_FONT = { fontFamily: '"VT323", monospace' };

/** Pantalla de inicio retro arcade: título, reglas rápidas y botón Jugar. */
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
  onDaily,
  onSeedPlay,
  codigoDiario,
  logrosDesbloqueados,
  controlMode,
  onControlModeChange,
}: WelcomeScreenProps) {
  const [codigoSemilla, setCodigoSemilla] = useState('');
  const [errorSemilla, setErrorSemilla] = useState<string | null>(null);
  const desbloqueados = new Set(logrosDesbloqueados);
  return (
    <main
      style={BODY_FONT}
      className="flex min-h-dvh w-full flex-col items-center justify-center overflow-y-auto bg-[linear-gradient(180deg,#083d63_0%,#0e6ba8_78%,#1b7a32_78%,#114b1f_100%)] px-4 py-6 text-center text-white select-none"
    >
      {/* Subtítulo superior */}
      <p
        style={RETRO_FONT}
        className="mb-3 text-xs tracking-widest text-amber-300 uppercase drop-shadow-[2px_2px_0_#000] sm:text-sm"
      >
        ★ Caza de aves · AR ★
      </p>

      {/* Título principal estilo Arcade */}
      <h1
        style={RETRO_FONT}
        className="text-5xl tracking-wider text-white drop-shadow-[0_6px_0_#000] sm:text-7xl"
      >
        HUNTER
      </h1>

      {/* Caja de instrucciones rápidas + diagrama */}
      <section
        aria-label="Cómo jugar"
        className="mt-6 flex w-full max-w-3xl flex-col items-center gap-6 border-4 border-sky-300 bg-slate-950/85 p-5 shadow-[6px_6px_0_#000] sm:flex-row sm:text-left"
      >
        <div className="shrink-0 border-2 border-white/20 bg-sky-950/70 p-2">
          <GestureDiagram />
        </div>

        <div className="flex w-full flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="border-2 border-sky-400/60 bg-sky-950/60 p-3 text-center">
              <p style={RETRO_FONT} className="text-xs text-amber-300">
                1. APUNTA
              </p>
              <p className="mt-1.5 text-2xl leading-none text-white">
                {controlMode === 'puntero'
                  ? 'Mueve el ratón o arrastra el dedo'
                  : 'Haz pistola con índice y anular'}
              </p>
            </div>

            <div className="border-2 border-sky-400/60 bg-sky-950/60 p-3 text-center">
              <p style={RETRO_FONT} className="text-xs text-amber-300">
                2. DISPARA
              </p>
              <p className="mt-1.5 text-2xl leading-none text-white">
                {controlMode === 'puntero'
                  ? 'Clic o suelta el dedo para disparar'
                  : 'Baja el pulgar o empuja la mano'}
              </p>
            </div>

            <div className="border-2 border-sky-400/60 bg-sky-950/60 p-3 text-center">
              <p style={RETRO_FONT} className="text-xs text-amber-300">
                3. 3 VIDAS
              </p>
              <p className="mt-1.5 text-2xl leading-none text-white">
                Cumple la meta de cada ronda
              </p>
            </div>
          </div>

          {/* Regla de especies en 1 sola línea visual */}
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 border-2 border-amber-400 bg-black/70 px-4 py-2 text-2xl sm:justify-between">
            <span className="font-bold text-emerald-400">✔ PATOS Y PALOMAS (+PTS)</span>
            <span className="font-bold text-rose-400">✖ PROTEGIDAS (-200 PTS)</span>
          </div>

          <p className="text-center text-xl text-white/85 sm:text-left">
            🔥 Encadena aciertos seguidos para sumar bonus de racha · 🌬️ El viento de cada ronda
            empuja a las aves · 🪶 Ojo con las bandadas y las aves evasivas, ¡esquivan tus tiros!
          </p>
        </div>
      </section>

      {/* Selector de modo de control: cámara o puntero sin cámara */}
      <div className="mt-6" role="group" aria-label="Modo de control">
        <div className="flex items-center justify-center gap-4">
          <button
            type="button"
            style={RETRO_FONT}
            aria-pressed={controlMode === 'camara'}
            onClick={() => onControlModeChange('camara')}
            className={`cursor-pointer border-4 border-black px-5 py-3 text-xs shadow-[4px_4px_0_#000] transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0_#000] sm:text-sm ${FOCO} ${
              controlMode === 'camara'
                ? 'bg-amber-400 text-black'
                : 'bg-sky-900 text-white hover:bg-sky-800'
            }`}
          >
            📷 CÁMARA
          </button>
          <button
            type="button"
            style={RETRO_FONT}
            aria-pressed={controlMode === 'puntero'}
            onClick={() => onControlModeChange('puntero')}
            className={`cursor-pointer border-4 border-black px-5 py-3 text-xs shadow-[4px_4px_0_#000] transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0_#000] sm:text-sm ${FOCO} ${
              controlMode === 'puntero'
                ? 'bg-amber-400 text-black'
                : 'bg-sky-900 text-white hover:bg-sky-800'
            }`}
          >
            🖱️ RATÓN/TÁCTIL
          </button>
        </div>
        <p className="mt-2.5 text-2xl tracking-wide text-amber-200 drop-shadow-[1px_1px_0_#000]">
          {controlMode === 'puntero'
            ? 'SIN CÁMARA • APUNTA Y DISPARA CON CLIC O DEDO'
            : 'MANO-PISTOLA CON WEBCAM • TODO LOCAL EN TU NAVEGADOR'}
        </p>
      </div>

      {/* Selector de dificultad */}
      <div className="mt-6" role="group" aria-label="Dificultad del juego">
        <div className="flex items-center justify-center gap-4">
          <button
            type="button"
            style={RETRO_FONT}
            aria-pressed={difficulty === 'normal'}
            onClick={() => onDifficultyChange('normal')}
            className={`cursor-pointer border-4 border-black px-5 py-3 text-xs shadow-[4px_4px_0_#000] transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0_#000] sm:text-sm ${FOCO} ${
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
            className={`cursor-pointer border-4 border-black px-5 py-3 text-xs shadow-[4px_4px_0_#000] transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-[2px_2px_0_#000] sm:text-sm ${FOCO} ${
              difficulty === 'hard'
                ? 'bg-rose-500 text-white'
                : 'bg-sky-900 text-white hover:bg-sky-800'
            }`}
          >
            🔥 DIFÍCIL
          </button>
        </div>

        <p className="mt-2.5 text-2xl tracking-wide text-amber-200 drop-shadow-[1px_1px_0_#000]">
          {difficulty === 'hard'
            ? 'META: 60% • 2 BALAS • 28s • AVES DORADAS ×5'
            : 'META: 50% • 4 BALAS • 35s • RITMO SUAVE'}
        </p>
      </div>

      {/* Leaderboard / Highscore */}
      {leaderboard.length > 0 ? (
        <section
          aria-label="Mejores puntuaciones"
          className="mt-4 w-full max-w-md border-4 border-white bg-slate-950/90 px-5 py-3 shadow-[4px_4px_0_#000]"
        >
          <h2 style={RETRO_FONT} className="text-xs tracking-wider text-amber-300 uppercase">
            🏆 TOP PUNTUACIONES
          </h2>
          <ol className="mt-2 space-y-1 text-left text-2xl">
            {leaderboard.slice(0, 3).map((entry, i) => (
              <li key={`${entry.date}-${i}`} className="flex items-baseline justify-between gap-3">
                <span className="font-bold text-white">
                  {['🥇', '🥈', '🥉'][i]} {entry.name}
                </span>
                <span className="text-amber-200 tabular-nums">
                  {entry.score} PTS · R{entry.round}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        highscore.puntuacion > 0 && (
          <p className="mt-4 border-4 border-amber-300 bg-slate-950/90 px-5 py-2 text-2xl font-bold text-amber-200 shadow-[4px_4px_0_#000]">
            🏆 RÉCORD: {highscore.puntuacion} PTS · RONDA {highscore.ronda}
          </p>
        )
      )}

      {/* Botón principal JUGAR */}
      <section
        aria-label="Reto diario y semillas"
        className="mt-6 w-full max-w-sm rounded-2xl bg-black/30 px-5 py-4 shadow-lg backdrop-blur-sm"
      >
        <h2 className="text-sm font-black tracking-widest text-amber-300 uppercase">
          📅 Reto diario
        </h2>
        <p className="mt-2 text-sm text-white/85">
          Hoy toca <code className="font-bold text-amber-200">{codigoDiario}</code>: las mismas
          aves para todo el mundo. Comparte el código y comparad puntuaciones.
        </p>
        <button
          type="button"
          onClick={onDaily}
          disabled={isRequesting}
          className={`mt-3 cursor-pointer rounded-full bg-emerald-400 px-6 py-2 font-black text-emerald-950 shadow-lg transition hover:bg-emerald-300 disabled:cursor-wait disabled:opacity-70 ${FOCO}`}
        >
          ▶ Jugar el reto de hoy
        </button>
        <form
          className="mt-4 flex flex-wrap items-end justify-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const semilla = decodificarSemilla(codigoSemilla);
            if (semilla === null) {
              setErrorSemilla('Código no válido: debe empezar por HUNT-…');
              return;
            }
            setErrorSemilla(null);
            onSeedPlay(semilla);
          }}
        >
          <div className="text-left">
            <label htmlFor="codigo-semilla" className="text-sm font-bold text-white/85">
              ¿Te han pasado un código?
            </label>
            <input
              id="codigo-semilla"
              type="text"
              value={codigoSemilla}
              onChange={(e) => setCodigoSemilla(e.target.value)}
              placeholder="HUNT-……"
              autoComplete="off"
              className={`mt-1 block w-44 rounded-xl bg-black/50 px-3 py-2 text-white uppercase ring-1 ring-white/30 placeholder:text-white/40 ${FOCO}`}
            />
          </div>
          <button
            type="submit"
            disabled={isRequesting}
            className={`cursor-pointer rounded-xl bg-white/15 px-4 py-2 font-bold text-white ring-1 ring-white/40 transition hover:bg-white/25 disabled:cursor-wait disabled:opacity-70 ${FOCO}`}
          >
            Jugar con ese código
          </button>
        </form>
        {errorSemilla && (
          <p role="alert" className="mt-2 text-sm font-bold text-red-300">
            {errorSemilla}
          </p>
        )}
      </section>

      <section
        aria-label="Logros"
        className="mt-6 w-full max-w-2xl rounded-2xl bg-black/30 px-5 py-4 shadow-lg backdrop-blur-sm"
      >
        <h2 className="text-sm font-black tracking-widest text-amber-300 uppercase">
          🏅 Logros · {desbloqueados.size}/{ACHIEVEMENTS.length}
        </h2>
        <ul className="mt-3 grid grid-cols-1 gap-2 text-left sm:grid-cols-2">
          {ACHIEVEMENTS.map((logro) => {
            const desbloqueado = desbloqueados.has(logro.id);
            return (
              <li
                key={logro.id}
                className={`flex items-start gap-2 rounded-xl px-3 py-2 ${desbloqueado ? 'bg-amber-400/20 ring-1 ring-amber-300/50' : 'bg-white/5 opacity-60'}`}
              >
                <span className="text-xl" aria-hidden="true">
                  {desbloqueado ? logro.icon : '🔒'}
                </span>
                <span>
                  <span className="block text-sm font-bold">{logro.name}</span>
                  <span className="block text-xs text-white/75">{logro.description}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <button
        type="button"
        onClick={onPlay}
        disabled={isRequesting}
        className={`mt-6 cursor-pointer border-4 border-black bg-amber-400 px-10 py-4 text-xl text-black shadow-[6px_6px_0_#000] transition hover:bg-amber-300 active:translate-x-[3px] active:translate-y-[3px] active:shadow-[3px_3px_0_#000] disabled:cursor-wait disabled:opacity-70 sm:text-2xl ${FOCO}`}
      >
        {isRequesting ? 'CARGANDO...' : error ? '↻ REINTENTAR' : '▶ JUGAR'}
      </button>

      {/* Botones secundarios */}
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={onPractice}
          disabled={isRequesting}
          className={`cursor-pointer border-2 border-sky-300 bg-slate-950/85 px-5 py-1.5 text-2xl text-white shadow-[3px_3px_0_#000] transition hover:bg-slate-900 disabled:cursor-wait disabled:opacity-70 ${FOCO}`}
        >
          🎯 MODO PRÁCTICA
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className={`cursor-pointer border-2 border-sky-300 bg-slate-950/85 px-5 py-1.5 text-2xl text-white shadow-[3px_3px_0_#000] transition hover:bg-slate-900 ${FOCO}`}
        >
          ⚙ AJUSTES (S)
        </button>
      </div>

      {/* Estado de calibración */}
      {calibrationSummary && (
        <p className="mt-3 border-2 border-emerald-400 bg-emerald-950/90 px-4 py-1 text-xl text-emerald-200 shadow-[3px_3px_0_#000]">
          {calibrationSummary}
        </p>
      )}

      {/* Error o aviso de webcam (el error de cámara no aplica en modo puntero) */}
      {error && controlMode === 'camara' ? (
        <p
          role="alert"
          className="mt-4 max-w-md border-2 border-white bg-red-600 px-4 py-2 text-xl font-bold shadow-[4px_4px_0_#000]"
        >
          {error}
        </p>
      ) : (
        <p className="mt-4 text-xl text-white/90 drop-shadow-[1px_1px_0_#000]">
          {controlMode === 'puntero'
            ? '🖱️ Sin cámara: ratón o pantalla táctil · También vale la barra espaciadora'
            : '📷 Requiere webcam · Todo se procesa localmente en tu navegador'}
        </p>
      )}
    </main>
  );
}