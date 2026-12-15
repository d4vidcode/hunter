import { useState, type ReactNode } from 'react';
import type { Difficulty } from '../game/gameState';
import type { Highscore } from '../game/highscore';
import type { LeaderboardEntry } from '../game/leaderboard';
import { ACHIEVEMENTS, type AchievementId } from '../game/achievements';
import { decodificarSemilla } from '../game/seed';
import type { ControlMode } from '../settings';
import { GestureDiagram } from './GestureDiagram';

interface WelcomeScreenProps {
  onPlay: () => void;
  onPractice: () => void;
  onOpenSettings: () => void;
  calibrationSummary?: string | null;
  isRequesting: boolean;
  error: string | null;
  highscore: Highscore;
  difficulty: Difficulty;
  onDifficultyChange: (difficulty: Difficulty) => void;
  leaderboard: LeaderboardEntry[];
  onDaily: () => void;
  onSeedPlay: (seed: number) => void;
  codigoDiario: string;
  logrosDesbloqueados: AchievementId[];
  controlMode: ControlMode;
  onControlModeChange: (mode: ControlMode) => void;
}

/* ---------- Design tokens ---------- */
const FONT_PIXEL = { fontFamily: '"Press Start 2P", monospace' };
const FONT_BODY = { fontFamily: '"VT323", monospace' };

const FOCO =
  'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300/80 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950';

const PIXEL_BORDER =
  'border-2 border-slate-700 shadow-[0_0_0_2px_#000,4px_4px_0_0_#000]';

/* ---------- Small primitives ---------- */

function Panel({
  title,
  icon,
  children,
  className = '',
  ariaLabel,
}: {
  title?: string;
  icon?: string;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <section
      aria-label={ariaLabel ?? title}
      className={`relative rounded-xl border border-sky-400/25 bg-slate-950/70 p-4 backdrop-blur-md sm:p-5 ${className}`}
    >
      {/* subtle neon top edge */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/60 to-transparent"
      />
      {title && (
        <h2
          style={FONT_PIXEL}
          className="mb-3 flex items-center gap-2 text-[10px] tracking-widest text-amber-300 uppercase sm:text-xs"
        >
          {icon && <span aria-hidden="true">{icon}</span>}
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

function ArcadeButton({
  children,
  onClick,
  disabled,
  variant = 'secondary',
  size = 'md',
  type = 'button',
  ariaPressed,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
  size?: 'sm' | 'md' | 'lg';
  type?: 'button' | 'submit';
  ariaPressed?: boolean;
  className?: string;
}) {
  const variants: Record<string, string> = {
    primary:
      'bg-amber-400 text-black border-black hover:bg-amber-300 shadow-[4px_4px_0_#000] active:shadow-[2px_2px_0_#000]',
    secondary:
      'bg-sky-900/90 text-white border-sky-300/60 hover:bg-sky-800 shadow-[3px_3px_0_#000] active:shadow-[1px_1px_0_#000]',
    ghost:
      'bg-white/5 text-white border-white/20 hover:bg-white/10 shadow-[3px_3px_0_#000] active:shadow-[1px_1px_0_#000]',
    danger:
      'bg-rose-500 text-white border-black hover:bg-rose-400 shadow-[4px_4px_0_#000] active:shadow-[2px_2px_0_#000]',
    success:
      'bg-emerald-400 text-emerald-950 border-black hover:bg-emerald-300 shadow-[4px_4px_0_#000] active:shadow-[2px_2px_0_#000]',
  };
  const sizes: Record<string, string> = {
    sm: 'px-3 py-1.5 text-sm',
    md: 'px-5 py-2.5 text-base',
    lg: 'px-8 py-3.5 text-lg sm:text-xl',
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={ariaPressed}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 border-2 font-bold tracking-wide transition-transform duration-100 active:translate-x-[2px] active:translate-y-[2px] disabled:cursor-wait disabled:opacity-60 ${variants[variant]} ${sizes[size]} ${FOCO} ${className}`}
    >
      {children}
    </button>
  );
}

function TogglePill({
  active,
  onClick,
  children,
  activeClass = 'bg-amber-400 text-black border-black',
  inactiveClass = 'bg-sky-950/80 text-white border-sky-400/40 hover:bg-sky-900',
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  activeClass?: string;
  inactiveClass?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      style={FONT_PIXEL}
      className={`cursor-pointer rounded-md border-2 px-4 py-2 text-[10px] tracking-wider shadow-[3px_3px_0_#000] transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-[1px_1px_0_#000] sm:text-xs ${FOCO} ${
        active ? activeClass : inactiveClass
      }`}
    >
      {children}
    </button>
  );
}

/* ---------- Screen ---------- */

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

  const handleSeedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const semilla = decodificarSemilla(codigoSemilla);
    if (semilla === null) {
      setErrorSemilla('Código no válido: debe empezar por HUNT-…');
      return;
    }
    setErrorSemilla(null);
    onSeedPlay(semilla);
  };

  return (
    <main
      style={FONT_BODY}
      className="relative flex min-h-dvh w-full flex-col items-center overflow-x-hidden bg-slate-950 px-4 py-8 text-white select-none sm:px-6 lg:px-8"
    >
      {/* Background: sky gradient + grass strip + scanlines + vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[linear-gradient(180deg,#041e33_0%,#0b4a75_45%,#0e6ba8_70%,#166534_70%,#0a3d1a_100%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 opacity-[0.07] [background:repeating-linear-gradient(0deg,#fff_0px,#fff_1px,transparent_1px,transparent_3px)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,0,0.55)_100%)]"
      />

      <div className="flex w-full max-w-6xl flex-col items-center">
        {/* ===== HERO ===== */}
        <header className="flex flex-col items-center text-center">
          <p
            style={FONT_PIXEL}
            className="mb-2 text-[10px] tracking-[0.3em] text-amber-300 uppercase drop-shadow-[2px_2px_0_#000] sm:text-xs"
          >
            ★ Caza de aves · AR ★
          </p>
          <h1
            style={FONT_PIXEL}
            className="bg-gradient-to-b from-white via-amber-100 to-amber-300 bg-clip-text text-4xl leading-none tracking-wider text-transparent drop-shadow-[0_4px_0_#000] sm:text-6xl lg:text-7xl"
          >
            HUNTER
          </h1>
          <p className="mt-2 max-w-md text-lg text-sky-100/80 sm:text-xl">
            Arcade de puntería con cámara o ratón · todo local en tu navegador
          </p>

          {/* Status chips */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-sm">
            <span className="rounded-full border border-emerald-400/40 bg-emerald-500/10 px-3 py-1 text-emerald-200">
              🔒 100% local
            </span>
            {highscore.puntuacion > 0 && (
              <span className="rounded-full border border-amber-400/40 bg-amber-500/10 px-3 py-1 text-amber-200">
                🏆 Récord {highscore.puntuacion} · R{highscore.ronda}
              </span>
            )}
            {calibrationSummary && (
              <span className="rounded-full border border-sky-400/40 bg-sky-500/10 px-3 py-1 text-sky-200">
                {calibrationSummary}
              </span>
            )}
          </div>
        </header>

        {/* ===== CTA PRINCIPAL ===== */}
        <div className="mt-6 flex w-full flex-col items-center gap-3">
          <ArcadeButton
            onClick={onPlay}
            disabled={isRequesting}
            variant="primary"
            size="lg"
            className="w-full max-w-xs sm:w-auto"
          >
            {isRequesting ? '⏳ CARGANDO…' : error ? '↻ REINTENTAR' : '▶ JUGAR'}
          </ArcadeButton>

          <div className="flex flex-wrap justify-center gap-2">
            <ArcadeButton onClick={onDaily} disabled={isRequesting} variant="success" size="sm">
              📅 Reto diario
            </ArcadeButton>
            <ArcadeButton onClick={onPractice} disabled={isRequesting} variant="secondary" size="sm">
              🎯 Práctica
            </ArcadeButton>
            <ArcadeButton onClick={onOpenSettings} variant="ghost" size="sm">
              ⚙ Ajustes
            </ArcadeButton>
          </div>
        </div>

        {/* ===== GRID PRINCIPAL ===== */}
        <div className="mt-8 grid w-full grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-5">
          {/* --- Columna 1: Cómo jugar + controles --- */}
          <div className="flex flex-col gap-4 lg:col-span-2 lg:gap-5">
            <Panel title="Cómo jugar" icon="🎮">
              <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
                <div className="shrink-0 rounded-lg border border-white/15 bg-sky-950/60 p-2">
                  <GestureDiagram />
                </div>

                <div className="flex w-full flex-col gap-3">
                  <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {[
                      {
                        n: '1',
                        t: 'APUNTA',
                        d:
                          controlMode === 'puntero'
                            ? 'Mueve el ratón o arrastra el dedo'
                            : 'Haz pistola con índice y anular',
                      },
                      {
                        n: '2',
                        t: 'DISPARA',
                        d:
                          controlMode === 'puntero'
                            ? 'Clic o suelta el dedo para disparar'
                            : 'Acerca el pulgar al índice',
                      },
                      {
                        n: '3',
                        t: '3 VIDAS',
                        d: 'Cumple la meta de cada ronda',
                      },
                    ].map((step) => (
                      <li
                        key={step.n}
                        className="rounded-lg border border-sky-400/25 bg-sky-950/50 p-3 text-center"
                      >
                        <span
                          style={FONT_PIXEL}
                          className="block text-[9px] tracking-wider text-amber-300"
                        >
                          {step.n}. {step.t}
                        </span>
                        <span className="mt-1.5 block text-xl leading-tight text-white">
                          {step.d}
                        </span>
                      </li>
                    ))}
                  </ol>

                  <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 rounded-lg border border-amber-400/40 bg-black/60 px-4 py-2 text-xl sm:justify-between">
                    <span className="font-bold text-emerald-400">✔ PATOS Y PALOMAS (+PTS)</span>
                    <span className="font-bold text-rose-400">✖ PROTEGIDAS (−200 PTS)</span>
                  </div>

                  <p className="text-center text-lg leading-snug text-sky-100/80 sm:text-left">
                    🔥 Encadena aciertos para bonus de racha · 🌬️ El viento empuja a las aves ·
                    🪶 Cuidado con bandadas y aves evasivas
                  </p>
                </div>
              </div>
            </Panel>

            {/* Controles + dificultad */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5">
              <Panel title="Modo de control" icon="🎯" ariaLabel="Modo de control">
                <div role="group" aria-label="Modo de control" className="flex flex-col gap-3">
                  <div className="flex flex-wrap justify-center gap-2">
                    <TogglePill
                      active={controlMode === 'camara'}
                      onClick={() => onControlModeChange('camara')}
                    >
                      📷 CÁMARA
                    </TogglePill>
                    <TogglePill
                      active={controlMode === 'puntero'}
                      onClick={() => onControlModeChange('puntero')}
                    >
                      🖱️ RATÓN/TÁCTIL
                    </TogglePill>
                  </div>
                  <p className="text-center text-lg leading-snug text-amber-200/90">
                    {controlMode === 'puntero'
                      ? 'Sin cámara · apunta y dispara con clic o dedo'
                      : 'Mano-pistola con webcam · procesado local'}
                  </p>
                </div>
              </Panel>

              <Panel title="Dificultad" icon="⚡" ariaLabel="Dificultad del juego">
                <div role="group" aria-label="Dificultad del juego" className="flex flex-col gap-3">
                  <div className="flex flex-wrap justify-center gap-2">
                    <TogglePill
                      active={difficulty === 'normal'}
                      onClick={() => onDifficultyChange('normal')}
                    >
                      🦆 NORMAL
                    </TogglePill>
                    <TogglePill
                      active={difficulty === 'hard'}
                      onClick={() => onDifficultyChange('hard')}
                      activeClass="bg-rose-500 text-white border-black"
                    >
                      🔥 DIFÍCIL
                    </TogglePill>
                  </div>
                  <p className="text-center text-lg leading-snug text-amber-200/90">
                    {difficulty === 'hard'
                      ? 'Meta 60% · 2 balas · 28s · doradas ×5'
                      : 'Meta 50% · 4 balas · 35s · ritmo suave'}
                  </p>
                </div>
              </Panel>
            </div>
          </div>

          {/* --- Columna 2: Leaderboard + Reto diario/semilla --- */}
          <div className="flex flex-col gap-4 lg:gap-5">
            <Panel title="Top puntuaciones" icon="🏆" ariaLabel="Mejores puntuaciones">
              {leaderboard.length > 0 ? (
                <ol className="space-y-1.5 text-left text-xl">
                  {leaderboard.slice(0, 3).map((entry, i) => (
                    <li
                      key={`${entry.date}-${i}`}
                      className="flex items-baseline justify-between gap-3 rounded-md bg-white/5 px-2 py-1"
                    >
                      <span className="truncate font-bold text-white">
                        {['🥇', '🥈', '🥉'][i]} {entry.name}
                      </span>
                      <span className="shrink-0 text-amber-200 tabular-nums">
                        {entry.score} · R{entry.round}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : highscore.puntuacion > 0 ? (
                <p className="text-center text-xl font-bold text-amber-200">
                  🏆 Récord: {highscore.puntuacion} PTS · Ronda {highscore.ronda}
                </p>
              ) : (
                <p className="text-center text-lg text-white/60">
                  Aún no hay puntuaciones. ¡Sé el primero!
                </p>
              )}
            </Panel>

            <Panel title="Reto diario y semillas" icon="📅">
              <p className="text-lg leading-snug text-white/85">
                Hoy toca{' '}
                <code className="rounded bg-amber-400/15 px-1.5 py-0.5 font-bold text-amber-200">
                  {codigoDiario}
                </code>
                : las mismas aves para todo el mundo.
              </p>

              <form className="mt-3 space-y-2" onSubmit={handleSeedSubmit}>
                <label
                  htmlFor="codigo-semilla"
                  className="block text-sm font-bold text-white/85"
                >
                  ¿Te han pasado un código?
                </label>
                <div className="flex gap-2">
                  <input
                    id="codigo-semilla"
                    type="text"
                    value={codigoSemilla}
                    onChange={(e) => setCodigoSemilla(e.target.value)}
                    placeholder="HUNT-……"
                    autoComplete="off"
                    aria-invalid={errorSemilla ? true : undefined}
                    aria-describedby={errorSemilla ? 'error-semilla' : undefined}
                    className={`min-w-0 flex-1 rounded-lg bg-black/50 px-3 py-2 text-lg text-white uppercase ring-1 ring-white/25 placeholder:text-white/35 focus:ring-2 focus:ring-amber-300 ${FOCO}`}
                  />
                  <ArcadeButton type="submit" disabled={isRequesting} variant="ghost" size="sm">
                    Jugar
                  </ArcadeButton>
                </div>
                {errorSemilla && (
                  <p
                    id="error-semilla"
                    role="alert"
                    aria-live="polite"
                    className="text-sm font-bold text-rose-300"
                  >
                    {errorSemilla}
                  </p>
                )}
              </form>
            </Panel>

            {/* Logros */}
            <Panel
              title={`Logros · ${desbloqueados.size}/${ACHIEVEMENTS.length}`}
              icon="🏅"
              ariaLabel="Logros"
            >
              <ul className="grid grid-cols-1 gap-1.5 text-left">
                {ACHIEVEMENTS.map((logro) => {
                  const desbloqueado = desbloqueados.has(logro.id);
                  return (
                    <li
                      key={logro.id}
                      className={`flex items-start gap-2 rounded-lg px-2 py-1.5 transition ${
                        desbloqueado
                          ? 'bg-amber-400/15 ring-1 ring-amber-300/40'
                          : 'bg-white/5 opacity-55'
                      }`}
                    >
                      <span className="text-lg leading-none" aria-hidden="true">
                        {desbloqueado ? logro.icon : '🔒'}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold">{logro.name}</span>
                        <span className="block truncate text-xs text-white/70">
                          {logro.description}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          </div>
        </div>

        {/* ===== FOOTER STATUS ===== */}
        <footer className="mt-6 w-full text-center">
          {error && controlMode === 'camara' ? (
            <p
              role="alert"
              aria-live="assertive"
              className="mx-auto max-w-md rounded-lg border border-rose-300/50 bg-rose-600/90 px-4 py-2 text-lg font-bold shadow-[3px_3px_0_#000]"
            >
              {error}
            </p>
          ) : (
            <p className="text-lg text-white/75">
              {controlMode === 'puntero'
                ? '🖱️ Sin cámara · ratón o táctil · barra espaciadora también dispara'
                : '📷 Requiere webcam · todo se procesa localmente en tu navegador'}
            </p>
          )}
        </footer>
      </div>
    </main>
  );
}