import { useState } from 'react';
import type { Highscore } from '../game/highscore';
import type { LeaderboardEntry } from '../game/leaderboard';

interface GameOverScreenProps {
  puntuacion: number;
  ronda: number;
  aciertos: number;
  fallos: number;
  highscore: Highscore;
  /** true si esta partida ha batido el récord guardado. */
  isRecord: boolean;
  /** Leaderboard local top 5 (Fase 9). */
  leaderboard: LeaderboardEntry[];
  /** true si la puntuación entra en el leaderboard y puede guardarse con nombre. */
  canSaveScore: boolean;
  /** Clave de la entrada recién guardada para resaltarla, o null. */
  highlightKey: string | null;
  onSaveScore: (name: string) => void;
  /** Reintenta directamente con la cámara ya abierta. */
  onRetry: () => void;
  /** Vuelve al inicio deteniendo la cámara. */
  onHome: () => void;
}

const FOCO =
  'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200/90 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950';

/** Pantalla de fin de partida con estadísticas y récord persistido. */
export function GameOverScreen({
  puntuacion,
  ronda,
  aciertos,
  fallos,
  highscore,
  isRecord,
  leaderboard,
  canSaveScore,
  highlightKey,
  onSaveScore,
  onRetry,
  onHome,
}: GameOverScreenProps) {
  const [nombre, setNombre] = useState('');
  const [guardado, setGuardado] = useState(false);
  const estadisticas = [
    { etiqueta: 'Puntuación final', valor: String(puntuacion) },
    { etiqueta: 'Ronda alcanzada', valor: String(ronda) },
    { etiqueta: 'Aves abatidas', valor: String(aciertos) },
    { etiqueta: 'Disparos fallidos', valor: String(fallos) },
  ];
  return (
    <main className="flex h-dvh w-full flex-col items-center justify-center overflow-y-auto bg-neutral-950 px-6 py-6 text-center text-white">
      <p className="text-6xl" aria-hidden="true">
        🦆
      </p>
      <h1 className="mt-4 text-5xl font-black tracking-tight sm:text-6xl">GAME OVER</h1>
      <p className="mt-3 max-w-md text-white/75">
        Las aves protegidas te han ganado… y tú sin vidas. ¡A por la revancha!
      </p>

      {isRecord && puntuacion > 0 && (
        <p className="mt-5 animate-bounce rounded-full bg-amber-400 px-5 py-1.5 text-sm font-black tracking-wide text-amber-950 uppercase">
          ¡Nuevo récord!
        </p>
      )}

      <dl className="mt-8 grid w-full max-w-md grid-cols-2 gap-3">
        {estadisticas.map((stat) => (
          <div key={stat.etiqueta} className="rounded-xl bg-white/10 px-4 py-3">
            <dt className="text-[11px] tracking-widest text-white/65 uppercase">{stat.etiqueta}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{stat.valor}</dd>
          </div>
        ))}
      </dl>

      <p
        className={`mt-4 w-full max-w-md rounded-xl px-4 py-3 font-bold ${isRecord ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/60' : 'bg-white/5 text-white/80'}`}
        role="status"
      >
        🏆 Récord: {highscore.puntuacion} pts · ronda {highscore.ronda}
        {isRecord && puntuacion > 0 ? ' — ¡lo has batido!' : ''}
      </p>

      {canSaveScore && !guardado && (
        <form
          className="mt-5 flex w-full max-w-md flex-wrap items-end justify-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onSaveScore(nombre);
            setGuardado(true);
          }}
        >
          <div className="text-left">
            <label htmlFor="leaderboard-name" className="text-sm font-bold text-white/85">
              🏆 ¡Top 5! Tu nombre:
            </label>
            <input
              id="leaderboard-name"
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              maxLength={12}
              placeholder="Jugador"
              autoComplete="nickname"
              className={`mt-1 block w-48 rounded-xl bg-black/50 px-4 py-2.5 text-white ring-1 ring-white/30 placeholder:text-white/40 ${FOCO}`}
            />
          </div>
          <button
            type="submit"
            className={`cursor-pointer rounded-xl bg-emerald-400 px-5 py-2.5 font-black text-emerald-950 shadow-lg transition hover:bg-emerald-300 ${FOCO}`}
          >
            Guardar
          </button>
        </form>
      )}

      {leaderboard.length > 0 && (
        <section
          aria-label="Mejores puntuaciones"
          className="mt-5 w-full max-w-md rounded-xl bg-white/5 px-4 py-3 text-left"
        >
          <h2 className="text-center text-xs font-black tracking-widest text-amber-300 uppercase">
            🏆 Mejores puntuaciones
          </h2>
          <ol className="mt-2 space-y-1">
            {leaderboard.map((entry, i) => {
              const clave = `${entry.name}|${entry.score}|${entry.date}`;
              const destacada = clave === highlightKey;
              return (
                <li
                  key={clave}
                  className={`flex items-baseline justify-between gap-3 rounded-lg px-2 py-1 tabular-nums ${destacada ? 'bg-amber-400/25 font-bold text-amber-100' : ''}`}
                >
                  <span>
                    {['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} {entry.name}
                  </span>
                  <span>
                    {entry.score} pts · ronda {entry.round}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onRetry}
          autoFocus
          className={`cursor-pointer rounded-full bg-amber-400 px-10 py-3 text-xl font-black text-amber-950 shadow-lg transition hover:bg-amber-300 ${FOCO}`}
        >
          ↻ Reintentar
        </button>
        <button
          type="button"
          onClick={onHome}
          className={`cursor-pointer rounded-full bg-white/10 px-8 py-3 text-lg font-bold text-white ring-1 ring-white/30 transition hover:bg-white/20 ${FOCO}`}
        >
          Volver al inicio
        </button>
      </div>
    </main>
  );
}
