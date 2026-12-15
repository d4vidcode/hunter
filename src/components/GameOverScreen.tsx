import { useState } from 'react';
import { ACHIEVEMENTS, type AchievementId } from '../game/achievements';
import type { Highscore } from '../game/highscore';
import type { LeaderboardEntry } from '../game/leaderboard';
import { compararResultados, type VersusSnapshot } from '../game/versus';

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
  /** Código de la semilla de esta partida (reto diario/compartido), o null si fue normal. */
  seedCode?: string | null;
  /** Logros desbloqueados por esta partida. */
  nuevosLogros?: AchievementId[];
  /** Estado versus 1vs1: marcador del rival y si abandonó la sala. null en solitario. */
  versus?: { rival: VersusSnapshot; peerLeft: boolean; revanchaSolicitada?: boolean } | null;
  /** Revancha versus: reinicia con semilla nueva acordada por la sala. */
  onRematch?: () => void;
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
  seedCode = null,
  nuevosLogros = [],
  versus = null,
  onRematch,
}: GameOverScreenProps) {
  const [nombre, setNombre] = useState('');
  const [guardado, setGuardado] = useState(false);
  const [mensajeCompartir, setMensajeCompartir] = useState<string | null>(null);
  const compartirReto = async () => {
    if (!seedCode) {
      return;
    }
    const texto = `🦆 Hunter · Reto ${seedCode}: he hecho ${puntuacion} pts (ronda ${ronda}). ¿Lo igualas? Pega el código en la pantalla de inicio.`;
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({ title: 'Hunter — Reto', text: texto });
        return;
      } catch {
        // Compartir cancelado o no disponible: seguimos al portapapeles.
      }
    }
    try {
      await navigator.clipboard.writeText(texto);
      setMensajeCompartir('¡Reto copiado! Pégalo donde quieras.');
    } catch {
      setMensajeCompartir(texto);
    }
  };
  const estadisticas = [
    { etiqueta: 'Puntuación final', valor: String(puntuacion) },
    { etiqueta: 'Ronda alcanzada', valor: String(ronda) },
    { etiqueta: 'Aves abatidas', valor: String(aciertos) },
    { etiqueta: 'Disparos fallidos', valor: String(fallos) },
  ];
  const resultadoVersus = versus
    ? compararResultados(
        { score: puntuacion, round: ronda, hits: aciertos, finished: true },
        versus.rival,
      )
    : null;
  const victoriaPorAbandono = !!versus && versus.peerLeft && !versus.rival.finished;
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

      {versus && (
        <section
          aria-label="Resultado del versus"
          className="mt-4 w-full max-w-md rounded-xl bg-purple-500/15 px-4 py-3 ring-1 ring-purple-300/50"
        >
          <h2 className="text-xs font-black tracking-widest text-purple-200 uppercase">
            ⚔️ Versus 1vs1
          </h2>
          {resultadoVersus && (
            <p className="mt-2 text-lg font-black">
              {resultadoVersus === 'yo'
                ? '🏆 ¡Has ganado el versus!'
                : resultadoVersus === 'rival'
                  ? '💥 El rival ha ganado'
                  : '🤝 ¡Empate!'}
            </p>
          )}
          {victoriaPorAbandono && (
            <p className="mt-2 text-lg font-black">🏆 Victoria: el rival abandonó la sala 📴</p>
          )}
          <p className="mt-1 text-sm text-white/80">
            Rival: {versus.rival.score} pts · ronda {versus.rival.round} · {versus.rival.hits}{' '}
            aciertos
            {!versus.rival.finished && !versus.peerLeft ? ' (aún jugando…)' : ''}
          </p>
          {!versus.rival.finished && !versus.peerLeft && (
            <p role="status" className="mt-1 text-sm text-white/70">
              Su partida sigue en curso; el resultado se decide cuando terminéis ambos.
            </p>
          )}
          {versus.revanchaSolicitada && (
            <p role="status" className="mt-1 text-sm font-bold text-purple-200">
              ⚔️ Revancha solicitada — esperando al anfitrión…
            </p>
          )}
        </section>
      )}

      {nuevosLogros.length > 0 && (
        <section
          aria-label="Logros desbloqueados"
          className="mt-4 w-full max-w-md rounded-xl bg-amber-400/15 px-4 py-3 ring-1 ring-amber-300/50"
        >
          <h2 className="text-xs font-black tracking-widest text-amber-300 uppercase">
            🏅 Logros desbloqueados
          </h2>
          <ul className="mt-2 space-y-1 text-left">
            {nuevosLogros.map((id) => {
              const logro = ACHIEVEMENTS.find((a) => a.id === id);
              return (
                <li key={id} className="flex items-baseline gap-2">
                  <span aria-hidden="true">{logro?.icon ?? '🏅'}</span>
                  <span className="font-bold">{logro?.name ?? id}</span>
                  {logro && <span className="text-sm text-white/70">{logro.description}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {seedCode && (
        <div className="mt-4 flex w-full max-w-md flex-col items-center gap-2 rounded-xl bg-white/5 px-4 py-3">
          <p className="font-bold text-white/85">
            Reto <code className="text-amber-200">{seedCode}</code> · comparte la caza
          </p>
          <button
            type="button"
            onClick={() => void compartirReto()}
            className={`cursor-pointer rounded-full bg-white/15 px-5 py-2 font-bold text-white ring-1 ring-white/30 transition hover:bg-white/25 ${FOCO}`}
          >
            🔗 Compartir reto
          </button>
          {mensajeCompartir && (
            <p role="status" className="text-sm text-emerald-200">
              {mensajeCompartir}
            </p>
          )}
        </div>
      )}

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
          onClick={onRematch ?? onRetry}
          autoFocus
          className={`cursor-pointer rounded-full bg-amber-400 px-10 py-3 text-xl font-black text-amber-950 shadow-lg transition hover:bg-amber-300 ${FOCO}`}
        >
          {onRematch ? '⚔️ Revancha' : '↻ Reintentar'}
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
