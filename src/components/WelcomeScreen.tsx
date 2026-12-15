import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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

/* ============================================================
   Tokens
   ============================================================ */
const FONT_PIXEL = { fontFamily: '"Press Start 2P", monospace' };
const FONT_BODY = { fontFamily: '"VT323", monospace' };

const FOCO =
  'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300/90 focus-visible:ring-offset-2 focus-visible:ring-offset-black';

/* ============================================================
   Hook: beep retro
   ============================================================ */
function useArcadeBeep() {
  const ctxRef = useRef<AudioContext | null>(null);
  const enabledRef = useRef(true);

  const ensureCtx = useCallback(() => {
    if (!ctxRef.current && typeof window !== 'undefined') {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) ctxRef.current = new AC();
    }
    return ctxRef.current;
  }, []);

  const beep = useCallback(
    (freq = 660, duration = 0.06) => {
      if (!enabledRef.current) return;
      const ctx = ensureCtx();
      if (!ctx) return;
      if (ctx.state === 'suspended') void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    },
    [ensureCtx],
  );

  const setEnabled = useCallback((v: boolean) => {
    enabledRef.current = v;
  }, []);

  return { beep, setEnabled };
}

/* ============================================================
   Primitivas CRT
   ============================================================ */

function CrtFrame({ children }: { children: ReactNode }) {
  return (
    <div className="relative w-full">
      <div className="relative mx-auto w-full max-w-6xl rounded-[28px] border-[10px] border-zinc-800 bg-zinc-900 p-2 shadow-[0_0_0_2px_#000,0_30px_60px_-15px_rgba(0,0,0,0.9),inset_0_0_0_2px_rgba(255,255,255,0.04)] sm:p-3">
        {['top-2 left-2', 'top-2 right-2', 'bottom-2 left-2', 'bottom-2 right-2'].map((pos) => (
          <span
            key={pos}
            aria-hidden="true"
            className={`pointer-events-none absolute ${pos} h-2 w-2 rounded-full bg-zinc-700 shadow-inner`}
          />
        ))}
        <div className="relative overflow-hidden rounded-2xl bg-black">
          {children}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(120deg,rgba(255,255,255,0.06)_0%,transparent_30%,transparent_70%,rgba(255,255,255,0.03)_100%)]"
          />
        </div>
      </div>
    </div>
  );
}

function Scanlines() {
  return (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 opacity-[0.18] [background:repeating-linear-gradient(0deg,rgba(0,0,0,0.6)_0px,rgba(0,0,0,0.6)_1px,transparent_1px,transparent_3px)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-20 h-24 animate-[scan_7s_linear_infinite] bg-[linear-gradient(180deg,transparent_0%,rgba(120,220,255,0.06)_50%,transparent_100%)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,0,0.65)_100%)]"
      />
    </>
  );
}

function Panel({
  title,
  icon,
  children,
  className = '',
  ariaLabel,
  glow = 'sky',
  compact = false,
}: {
  title?: string;
  icon?: string;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
  glow?: 'sky' | 'amber' | 'emerald' | 'rose';
  compact?: boolean;
}) {
  const glowMap: Record<string, string> = {
    sky: 'border-sky-400/40 shadow-[0_0_20px_-6px_rgba(56,189,248,0.6)]',
    amber: 'border-amber-400/40 shadow-[0_0_20px_-6px_rgba(251,191,36,0.6)]',
    emerald: 'border-emerald-400/40 shadow-[0_0_20px_-6px_rgba(52,211,153,0.6)]',
    rose: 'border-rose-400/40 shadow-[0_0_20px_-6px_rgba(251,113,133,0.6)]',
  };
  const cornerColor =
    glow === 'amber' ? '#fbbf24' : glow === 'emerald' ? '#34d399' : glow === 'rose' ? '#fb7185' : '#38bdf8';
  return (
    <section
      aria-label={ariaLabel ?? title}
      className={`relative rounded-xl border bg-black/60 backdrop-blur-sm ${compact ? 'p-3' : 'p-4 sm:p-5'} ${glowMap[glow]} ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 h-3 w-3 border-t-2 border-l-2 border-current opacity-60"
        style={{ color: cornerColor }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-0 bottom-0 h-3 w-3 border-r-2 border-b-2 border-current opacity-60"
        style={{ color: cornerColor }}
      />
      {title && (
        <h2
          style={FONT_PIXEL}
          className={`${compact ? 'mb-2 text-[9px]' : 'mb-3 text-[10px] sm:text-xs'} flex items-center gap-2 tracking-widest text-amber-300 uppercase`}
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
  beep,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
  size?: 'sm' | 'md' | 'lg';
  type?: 'button' | 'submit';
  ariaPressed?: boolean;
  className?: string;
  beep?: (freq?: number, dur?: number) => void;
}) {
  const variants: Record<string, string> = {
    primary:
      'bg-amber-400 text-black border-black hover:bg-amber-300 shadow-[0_6px_0_#000,0_0_24px_-4px_rgba(251,191,36,0.8)] active:shadow-[0_2px_0_#000,0_0_24px_-4px_rgba(251,191,36,0.8)]',
    secondary:
      'bg-sky-900 text-sky-100 border-sky-400/60 hover:bg-sky-800 shadow-[0_5px_0_#000,0_0_18px_-6px_rgba(56,189,248,0.7)] active:shadow-[0_2px_0_#000,0_0_18px_-6px_rgba(56,189,248,0.7)]',
    ghost:
      'bg-zinc-900 text-zinc-100 border-zinc-500/60 hover:bg-zinc-800 shadow-[0_5px_0_#000] active:shadow-[0_2px_0_#000]',
    danger:
      'bg-rose-600 text-white border-black hover:bg-rose-500 shadow-[0_6px_0_#000,0_0_24px_-4px_rgba(244,63,94,0.8)] active:shadow-[0_2px_0_#000]',
    success:
      'bg-emerald-400 text-emerald-950 border-black hover:bg-emerald-300 shadow-[0_6px_0_#000,0_0_24px_-4px_rgba(52,211,153,0.8)] active:shadow-[0_2px_0_#000]',
  };
  const sizes: Record<string, string> = {
    sm: 'px-3 py-1.5 text-sm',
    md: 'px-5 py-2.5 text-base',
    lg: 'px-8 py-4 text-lg sm:text-xl',
  };
  return (
    <button
      type={type}
      onClick={(e) => {
        beep?.();
        onClick?.();
        if (type === 'submit') e.stopPropagation();
      }}
      disabled={disabled}
      aria-pressed={ariaPressed}
      className={`inline-flex translate-y-0 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 font-bold tracking-wide transition-all duration-75 active:translate-y-[3px] disabled:cursor-wait disabled:opacity-60 ${variants[variant]} ${sizes[size]} ${FOCO} ${className}`}
    >
      {children}
    </button>
  );
}

function TogglePill({
  active,
  onClick,
  children,
  activeClass = 'bg-amber-400 text-black border-black shadow-[0_0_18px_-4px_rgba(251,191,36,0.9)]',
  inactiveClass = 'bg-zinc-900 text-zinc-300 border-zinc-600 hover:bg-zinc-800',
  beep,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  activeClass?: string;
  inactiveClass?: string;
  beep?: (freq?: number, dur?: number) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => {
        beep?.(active ? 440 : 660);
        onClick();
      }}
      style={FONT_PIXEL}
      className={`cursor-pointer rounded-md border-2 px-4 py-2 text-[10px] tracking-wider transition-all duration-75 active:translate-y-[2px] sm:text-xs ${FOCO} ${
        active ? activeClass : inactiveClass
      }`}
    >
      {children}
    </button>
  );
}

/* ============================================================
   Modal genérico reutilizable
   ============================================================ */

function ArcadeModal({
  open,
  onClose,
  title,
  titleId,
  icon,
  footerLeft,
  footerRight,
  children,
  beep,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  titleId: string;
  icon?: string;
  footerLeft?: ReactNode;
  footerRight?: ReactNode;
  children: ReactNode;
  beep?: (freq?: number, dur?: number) => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      previouslyFocused.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          beep?.(220, 0.08);
          onClose();
        }
      }}
    >
      <div aria-hidden="true" className="absolute inset-0 bg-black/80 backdrop-blur-sm" />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border-4 border-amber-400/70 bg-slate-950 shadow-[0_0_0_2px_#000,0_0_40px_-8px_rgba(251,191,36,0.8)]"
      >
        <div className="flex items-center justify-between gap-3 border-b-2 border-amber-400/40 bg-black/60 px-4 py-3 sm:px-5">
          <h2
            id={titleId}
            style={FONT_PIXEL}
            className="flex items-center gap-2 text-xs tracking-widest text-amber-300 uppercase sm:text-sm"
          >
            {icon && <span aria-hidden="true">{icon}</span>}
            {title}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={() => {
              beep?.(220, 0.08);
              onClose();
            }}
            aria-label="Cerrar"
            className={`rounded-md border-2 border-zinc-600 bg-zinc-900 px-3 py-1 text-sm font-bold text-white transition hover:bg-zinc-800 active:translate-y-[2px] ${FOCO}`}
          >
            ✕
          </button>
        </div>

        <div className="overflow-y-auto px-3 py-3 sm:px-5 sm:py-4">{children}</div>

        {(footerLeft || footerRight) && (
          <div className="flex items-center justify-between gap-3 border-t-2 border-amber-400/40 bg-black/60 px-4 py-2 text-sm text-white/60 sm:px-5">
            <span>{footerLeft}</span>
            <span className="hidden sm:inline">{footerRight}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================
   Modal: Top 100 puntuaciones
   ============================================================ */

function Top100Modal({
  open,
  onClose,
  entries,
  highlightScore,
  beep,
}: {
  open: boolean;
  onClose: () => void;
  entries: LeaderboardEntry[];
  highlightScore?: number;
  beep?: (freq?: number, dur?: number) => void;
}) {
  const top100 = useMemo(() => entries.slice(0, 100), [entries]);
  return (
    <ArcadeModal
      open={open}
      onClose={onClose}
      title="Top 100 puntuaciones"
      titleId="top100-title"
      icon="🏆"
      beep={beep}
      footerLeft={`Mostrando ${top100.length} de ${entries.length}`}
      footerRight="Pulsa Esc para cerrar"
    >
      {top100.length === 0 ? (
        <p className="py-10 text-center text-xl text-white/60">
          Aún no hay puntuaciones registradas.
        </p>
      ) : (
        <ol className="space-y-1.5 text-left text-lg sm:text-xl">
          {top100.map((entry, i) => {
            const isHighlight = highlightScore !== undefined && entry.score === highlightScore;
            const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : null;
            return (
              <li
                key={`${entry.date}-${entry.name}-${i}`}
                className={`flex items-baseline justify-between gap-3 rounded-md px-3 py-1.5 ${
                  isHighlight
                    ? 'bg-amber-400/20 ring-1 ring-amber-300/60'
                    : i < 3
                      ? 'bg-white/10'
                      : 'bg-white/5'
                }`}
              >
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="w-8 shrink-0 text-right text-sm tabular-nums text-white/50">
                    {medal ?? `#${i + 1}`}
                  </span>
                  <span className="truncate font-bold text-white">{entry.name}</span>
                </span>
                <span className="shrink-0 text-amber-200 tabular-nums">
                  {entry.score} PTS · R{entry.round}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </ArcadeModal>
  );
}

/* ============================================================
   Modal: Logros
   ============================================================ */

function AchievementsModal({
  open,
  onClose,
  desbloqueados,
  beep,
}: {
  open: boolean;
  onClose: () => void;
  desbloqueados: Set<AchievementId>;
  beep?: (freq?: number, dur?: number) => void;
}) {
  const [filter, setFilter] = useState<'all' | 'unlocked' | 'locked'>('all');

  const list = useMemo(() => {
    if (filter === 'unlocked') return ACHIEVEMENTS.filter((a) => desbloqueados.has(a.id));
    if (filter === 'locked') return ACHIEVEMENTS.filter((a) => !desbloqueados.has(a.id));
    return ACHIEVEMENTS;
  }, [filter, desbloqueados]);

  const total = ACHIEVEMENTS.length;
  const unlockedCount = desbloqueados.size;
  const pct = total > 0 ? Math.round((unlockedCount / total) * 100) : 0;

  return (
    <ArcadeModal
      open={open}
      onClose={onClose}
      title={`Logros · ${unlockedCount}/${total}`}
      titleId="achievements-title"
      icon="🏅"
      beep={beep}
      footerLeft={`${pct}% completado`}
      footerRight="Pulsa Esc para cerrar"
    >
      {/* Barra de progreso */}
      <div className="mb-4">
        <div
          className="h-3 w-full overflow-hidden rounded-full border border-white/15 bg-black/60"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={unlockedCount}
          aria-label="Progreso de logros"
        >
          <div
            className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Filtros */}
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar logros">
        {[
          { id: 'all' as const, label: `Todos (${total})` },
          { id: 'unlocked' as const, label: `Desbloqueados (${unlockedCount})` },
          { id: 'locked' as const, label: `Bloqueados (${total - unlockedCount})` },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => {
              beep?.(filter === f.id ? 440 : 660);
              setFilter(f.id);
            }}
            className={`cursor-pointer rounded-full border-2 px-3 py-1 text-sm font-bold transition ${
              filter === f.id
                ? 'border-amber-300 bg-amber-400/20 text-amber-200'
                : 'border-zinc-600 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
            } ${FOCO}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Grid de logros */}
      {list.length === 0 ? (
        <p className="py-10 text-center text-xl text-white/60">
          No hay logros en esta categoría.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 text-left sm:grid-cols-2">
          {list.map((logro) => {
            const ok = desbloqueados.has(logro.id);
            return (
              <li
                key={logro.id}
                className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 transition ${
                  ok
                    ? 'border-amber-300/50 bg-amber-400/10 shadow-[0_0_16px_-6px_rgba(251,191,36,0.6)]'
                    : 'border-white/10 bg-white/5 opacity-60'
                }`}
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md border text-xl ${
                    ok ? 'border-amber-300/60 bg-amber-400/20' : 'border-white/10 bg-black/40 grayscale'
                  }`}
                  aria-hidden="true"
                >
                  {ok ? logro.icon : '🔒'}
                </span>
                <span className="min-w-0">
                  <span className="block text-base font-bold text-white">{logro.name}</span>
                  <span className="mt-0.5 block text-sm leading-snug text-white/70">
                    {logro.description}
                  </span>
                  {ok && (
                    <span className="mt-1 inline-block rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold tracking-wider text-emerald-300 uppercase">
                      Desbloqueado
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </ArcadeModal>
  );
}

/* ============================================================
   Pantalla principal
   ============================================================ */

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
  const [soundOn, setSoundOn] = useState(true);
  const [topOpen, setTopOpen] = useState(false);
  const [achievementsOpen, setAchievementsOpen] = useState(false);
  const desbloqueados = useMemo(() => new Set(logrosDesbloqueados), [logrosDesbloqueados]);
  const { beep, setEnabled } = useArcadeBeep();

  useEffect(() => {
    setEnabled(soundOn);
  }, [soundOn, setEnabled]);

  const handleSeedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    beep(520, 0.05);
    const semilla = decodificarSemilla(codigoSemilla);
    if (semilla === null) {
      setErrorSemilla('Código no válido: debe empezar por HUNT-…');
      beep(180, 0.18);
      return;
    }
    setErrorSemilla(null);
    onSeedPlay(semilla);
  };

  const top3 = leaderboard.slice(0, 3);
  const totalLogros = ACHIEVEMENTS.length;
  const unlockedLogros = desbloqueados.size;

  return (
    <main
      style={FONT_BODY}
      className="relative flex min-h-dvh w-full flex-col items-center justify-center overflow-x-hidden bg-black px-3 py-6 text-white select-none sm:px-6 sm:py-10"
    >
      {/* Fondo */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[linear-gradient(180deg,#020617_0%,#0b1e3a_35%,#0e4a7a_65%,#0f7a3a_65%,#064e1f_100%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 opacity-70 [background-image:radial-gradient(1px_1px_at_20%_15%,#fff_50%,transparent_51%),radial-gradient(1px_1px_at_80%_25%,#fff_50%,transparent_51%),radial-gradient(1px_1px_at_45%_10%,#fff_50%,transparent_51%),radial-gradient(1px_1px_at_65%_5%,#fff_50%,transparent_51%),radial-gradient(1px_1px_at_10%_35%,#fff_50%,transparent_51%),radial-gradient(1px_1px_at_90%_40%,#fff_50%,transparent_51%)]"
      />

      <CrtFrame>
        <div className="relative flex flex-col items-center px-4 py-8 sm:px-8 sm:py-10">
          <Scanlines />

          {/* ===== MARQUESINA ===== */}
          <div className="relative z-10 flex w-full flex-col items-center">
            <p
              style={FONT_PIXEL}
              className="animate-[flicker_3s_ease-in-out_infinite] text-[10px] tracking-[0.3em] text-amber-300 uppercase sm:text-xs"
            >
              <span className="text-amber-500">★</span> CAZA DE AVES · AR{' '}
              <span className="text-amber-500">★</span>
            </p>

            <h1
              style={FONT_PIXEL}
              className="mt-3 text-[clamp(2.5rem,10vw,5.5rem)] leading-none tracking-wider text-amber-300 [text-shadow:0_0_8px_rgba(251,191,36,0.8),0_0_24px_rgba(251,191,36,0.5),0_4px_0_#000]"
            >
              HUNTER
            </h1>

            <p className="mt-3 max-w-md text-center text-lg text-sky-200/90 sm:text-xl">
              Arcade de puntería con cámara o ratón · 100% local en tu navegador
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm">
              <span className="rounded-full border border-emerald-400/50 bg-emerald-500/10 px-3 py-1 text-emerald-200">
                🔒 100% local
              </span>
              {highscore.puntuacion > 0 && (
                <span className="rounded-full border border-amber-400/50 bg-amber-500/10 px-3 py-1 text-amber-200">
                  🏆 Récord {highscore.puntuacion} · R{highscore.ronda}
                </span>
              )}
              {calibrationSummary && (
                <span className="rounded-full border border-sky-400/50 bg-sky-500/10 px-3 py-1 text-sky-200">
                  {calibrationSummary}
                </span>
              )}
            </div>
          </div>

          {/* ===== CTA PRINCIPAL ===== */}
          <div className="relative z-10 mt-6 flex w-full flex-col items-center gap-3">
            <ArcadeButton
              onClick={onPlay}
              disabled={isRequesting}
              variant="primary"
              size="lg"
              beep={beep}
              className="w-full max-w-xs sm:w-auto"
            >
              {isRequesting ? '⏳ CARGANDO…' : error ? '↻ REINTENTAR' : '▶ JUGAR'}
            </ArcadeButton>

            <div className="flex flex-wrap justify-center gap-2">
              <ArcadeButton onClick={onDaily} disabled={isRequesting} variant="success" size="sm" beep={beep}>
                📅 Reto diario
              </ArcadeButton>
              <ArcadeButton onClick={onPractice} disabled={isRequesting} variant="secondary" size="sm" beep={beep}>
                🎯 Práctica
              </ArcadeButton>
              <ArcadeButton onClick={onOpenSettings} variant="ghost" size="sm" beep={beep}>
                ⚙ Ajustes
              </ArcadeButton>
              <button
                type="button"
                onClick={() => {
                  setSoundOn((s) => !s);
                  beep(soundOn ? 220 : 880);
                }}
                aria-pressed={soundOn}
                className={`inline-flex cursor-pointer items-center justify-center rounded-lg border-2 border-zinc-500/60 bg-zinc-900 px-3 py-1.5 text-sm font-bold text-zinc-100 shadow-[0_5px_0_#000] transition-all duration-75 hover:bg-zinc-800 active:translate-y-[3px] active:shadow-[0_2px_0_#000] ${FOCO}`}
              >
                {soundOn ? '🔊 Sonido' : '🔇 Silencio'}
              </button>
            </div>
          </div>

          {/* ===== GRID PRINCIPAL ===== */}
          <div className="relative z-10 mt-8 grid w-full grid-cols-1 gap-4 lg:grid-cols-5 lg:gap-5">
            {/* Columna izquierda */}
            <div className="flex flex-col gap-4 lg:col-span-3 lg:gap-5">
              <Panel title="Cómo jugar" icon="🎮" glow="sky">
                <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
                  <div className="shrink-0 rounded-lg border border-white/15 bg-black/60 p-2">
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
                              ? 'Clic o suelta el dedo'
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
                          className="rounded-lg border border-sky-400/30 bg-sky-950/40 p-3 text-center"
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

                    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 rounded-lg border border-amber-400/40 bg-black/70 px-4 py-2 text-xl sm:justify-between">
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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5">
                <Panel title="Modo de control" icon="🎯" ariaLabel="Modo de control" glow="amber">
                  <div role="group" aria-label="Modo de control" className="flex flex-col gap-3">
                    <div className="flex flex-wrap justify-center gap-2">
                      <TogglePill
                        active={controlMode === 'camara'}
                        onClick={() => onControlModeChange('camara')}
                        beep={beep}
                      >
                        📷 CÁMARA
                      </TogglePill>
                      <TogglePill
                        active={controlMode === 'puntero'}
                        onClick={() => onControlModeChange('puntero')}
                        beep={beep}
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

                <Panel title="Dificultad" icon="⚡" ariaLabel="Dificultad del juego" glow="rose">
                  <div role="group" aria-label="Dificultad del juego" className="flex flex-col gap-3">
                    <div className="flex flex-wrap justify-center gap-2">
                      <TogglePill
                        active={difficulty === 'normal'}
                        onClick={() => onDifficultyChange('normal')}
                        beep={beep}
                      >
                        🦆 NORMAL
                      </TogglePill>
                      <TogglePill
                        active={difficulty === 'hard'}
                        onClick={() => onDifficultyChange('hard')}
                        activeClass="bg-rose-500 text-white border-black shadow-[0_0_18px_-4px_rgba(244,63,94,0.9)]"
                        beep={beep}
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

            {/* Columna derecha */}
            <div className="flex flex-col gap-4 lg:col-span-2 lg:gap-5">
              {/* TOP 3 */}
              <Panel title="Top puntuaciones" icon="🏆" ariaLabel="Mejores puntuaciones" glow="amber">
                {top3.length > 0 ? (
                  <ol className="space-y-1.5 text-left text-xl">
                    {top3.map((entry, i) => (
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

                <button
                  type="button"
                  onClick={() => {
                    beep?.(720, 0.06);
                    setTopOpen(true);
                  }}
                  disabled={leaderboard.length === 0}
                  className={`mt-3 w-full cursor-pointer rounded-lg border-2 border-amber-400/60 bg-amber-400/10 px-3 py-1.5 text-sm font-bold text-amber-200 transition hover:bg-amber-400/20 disabled:cursor-not-allowed disabled:opacity-40 ${FOCO}`}
                >
                  Ver Top 100 ({Math.min(leaderboard.length, 100)}) →
                </button>
              </Panel>

              {/* Reto diario */}
              <Panel title="Reto diario y semillas" icon="📅" glow="emerald">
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
                      className={`min-w-0 flex-1 rounded-lg bg-black/60 px-3 py-2 text-lg text-white uppercase ring-1 ring-white/25 placeholder:text-white/35 focus:ring-2 focus:ring-amber-300 ${FOCO}`}
                    />
                    <ArcadeButton type="submit" disabled={isRequesting} variant="ghost" size="sm" beep={beep}>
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

              {/* Logros compactos con botón a modal */}
              <Panel
                title={`Logros · ${unlockedLogros}/${totalLogros}`}
                icon="🏅"
                ariaLabel="Logros"
                glow="amber"
              >
                <ul className="flex flex-wrap gap-1.5">
                  {ACHIEVEMENTS.map((logro) => {
                    const ok = desbloqueados.has(logro.id);
                    return (
                      <li key={logro.id}>
                        <span
                          title={`${logro.name} — ${logro.description}`}
                          aria-label={`${logro.name}: ${logro.description}${ok ? ' (desbloqueado)' : ' (bloqueado)'}`}
                          className={`flex h-9 w-9 items-center justify-center rounded-md border text-lg transition ${
                            ok
                              ? 'border-amber-300/60 bg-amber-400/20 shadow-[0_0_10px_-2px_rgba(251,191,36,0.7)]'
                              : 'border-white/10 bg-white/5 opacity-50 grayscale'
                          }`}
                        >
                          <span aria-hidden="true">{ok ? logro.icon : '🔒'}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>

                <button
                  type="button"
                  onClick={() => {
                    beep?.(720, 0.06);
                    setAchievementsOpen(true);
                  }}
                  className={`mt-3 w-full cursor-pointer rounded-lg border-2 border-amber-400/60 bg-amber-400/10 px-3 py-1.5 text-sm font-bold text-amber-200 transition hover:bg-amber-400/20 ${FOCO}`}
                >
                  Ver logros ({unlockedLogros}/{totalLogros}) →
                </button>
              </Panel>
            </div>
          </div>

          {/* ===== FOOTER ===== */}
          <footer className="relative z-10 mt-6 w-full text-center">
            {error && controlMode === 'camara' ? (
              <p
                role="alert"
                aria-live="assertive"
                className="mx-auto max-w-md rounded-lg border border-rose-300/50 bg-rose-600/90 px-4 py-2 text-lg font-bold shadow-[0_4px_0_#000]"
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
      </CrtFrame>

      {/* ===== MODALES ===== */}
      <Top100Modal
        open={topOpen}
        onClose={() => setTopOpen(false)}
        entries={leaderboard}
        highlightScore={highscore.puntuacion > 0 ? highscore.puntuacion : undefined}
        beep={beep}
      />

      <AchievementsModal
        open={achievementsOpen}
        onClose={() => setAchievementsOpen(false)}
        desbloqueados={desbloqueados}
        beep={beep}
      />
    </main>
  );
}