import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import type { Difficulty } from '../game/gameState';
import type { Highscore } from '../game/highscore';
import type { LeaderboardEntry } from '../game/leaderboard';
import {
  ACHIEVEMENTS,
  logrosDelDia,
  progresoLogro,
  rachaRetosHoy,
  retoCompletoEn,
  type AchievementId,
  type LogroDiaObjetivo,
  type MetaDiaId,
  type MovimientoMoneda,
  type ProgressionStats,
  type RetoDiaProgreso,
  type TipoEquipable,
} from '../game/achievements';
import {
  claveHoyLima,
  codigoSemilla,
  decodificarSemilla,
  desplazarClave,
  fechaDeClave,
  msHastaProximoReto,
  semillaDeClave,
  varianteReto,
} from '../game/seed';
import type { ControlMode } from '../settings';
import { formatearTiempo, RANKING_NOMBRE_MAX } from '../game/ranking';
import {
  obtenerJugadorId,
  obtenerRanking,
  rankingConfigurado,
  type RespuestaRanking,
} from '../services/rankingApi';
import { WelcomeLiveBackground } from './WelcomeLiveBackground';
import { itemsPorTipo, obtenerItemTienda, type TipoItemTienda } from '../game/catalogo';
import { createDog, DOG_Y } from '../game/dog';
import { drawDog, drawEfectoDisparo, drawMascota, drawScene3D } from '../game/render';
import { RETICLE_SKINS, type DogSkinId, type ReticleSkinId } from '../game/skins';

interface WelcomeScreenProps {
  onPlay: () => void;
  onPractice: () => void;
  onOpenSettings: () => void;
  /** Abre el lobby versus 1vs1. */
  onOpenVersus?: () => void;
  isRequesting: boolean;
  error: string | null;
  highscore: Highscore;
  difficulty: Difficulty;
  onDifficultyChange: (difficulty: Difficulty) => void;
  leaderboard: LeaderboardEntry[];
  onDaily: () => void;
  onSeedPlay: (seed: number, diaria?: boolean) => void;
  codigoDiario: string;
  logrosDesbloqueados: AchievementId[];
  /** Claves de fecha de los retos diarios ya completados (para marcarlos ✅). */
  retosCompletados?: string[];
  /** Día seteado como reto activo (`YYYY-MM-DD`), de hoy o de una fecha anterior. */
  retoActivoClave?: string | null;
  /** Marcas por día en su reto (logros a cumplir del día seteado). */
  retosProgreso?: Record<string, RetoDiaProgreso>;
  /** Setea el día activo del reto (sin jugarlo); `null` vuelve al de hoy. */
  onSetRetoActivo?: (clave: string | null) => void;
  /** Nombre visible en el ranking online (Fase 2). */
  rankingNombre?: string;
  onRankingNombreChange?: (nombre: string) => void;
  /** Saldo de monedas del reto diario (Fase 3). */
  monedas?: number;
  /** Historial de movimientos de monedas (Fase 3b), del más antiguo al reciente. */
  movimientos?: MovimientoMoneda[];
  /** Ítems de la tienda ya comprados (Fase 4). */
  tiendaCompradas?: string[];
  /** Ropa equipada del perro (Fase 4) o null. */
  ropaPerro?: string | null;
  /** Efecto de disparo equipado (Fase 4). */
  efectoDisparo?: string;
  /** Mascota equipada (Fase 4) o null. */
  mascota?: string | null;
  /** Mira equipada (para marcarla en la tienda). */
  reticleSkin?: ReticleSkinId;
  /** Skin efectiva del perro (preview de la tienda y fondo vivo). */
  dogSkin?: DogSkinId;
  onComprarItem?: (id: string) => void;
  onEquiparItem?: (tipo: TipoEquipable, id: string | null) => void;
  onEquiparMira?: (id: ReticleSkinId) => void;
  /** Estadísticas acumuladas (para las barras de progreso de los logros). */
  statsProgreso?: ProgressionStats;
  controlMode: ControlMode;
  onControlModeChange: (mode: ControlMode) => void;
  /** Música chiptune retro del menú activada. */
  musicOn?: boolean;
  onToggleMusic?: () => void;
}

type Beep = (freq?: number, duration?: number) => void;
type Panel = 'ayuda' | 'top' | 'reto' | 'tienda';

/* ============================================================
   Tokens retro
   Títulos: Silkscreen · Texto: Jersey 15
   Sin esquinas redondeadas; bordes negros y sombras duras.
   ============================================================ */
const FONTS_CSS =
  "@import url('https://fonts.googleapis.com/css2?family=Jersey+15&family=Silkscreen:wght@400;700&display=swap');";

const FONT_DISPLAY = { fontFamily: '"Silkscreen", monospace' };
const FONT_BODY = { fontFamily: '"Jersey 15", monospace' };

const FOCO =
  'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#4DD6E8] focus-visible:ring-offset-2 focus-visible:ring-offset-black';

const SUPERFICIE =
  'border-4 border-black bg-[#14233F]/85 shadow-[inset_0_0_0_3px_#35507F,8px_8px_0_rgba(0,0,0,0.4)] backdrop-blur-md';

/** Botón de cartucho: relieve que se hunde al pulsar. */
const PULSABLE =
  'border-4 border-black transition-[transform,box-shadow,filter] duration-75 hover:brightness-110 active:translate-y-1 active:shadow-none';

const BOTON_SUAVE = `inline-flex cursor-pointer items-center justify-center gap-2 bg-[#233A63] px-4 py-2.5 text-lg sm:text-xl text-white shadow-[0_4px_0_#000] disabled:cursor-not-allowed disabled:opacity-40 ${PULSABLE} ${FOCO}`;

/** Entrada escalonada por pasos, como un sprite. */
const ANIMACIONES_CSS = `
@media (prefers-reduced-motion: no-preference) {
  .hunter-entrada > * { animation: hunter-entrar .3s steps(6) both; }
  .hunter-entrada > :nth-child(2) { animation-delay: .07s; }
  .hunter-entrada > :nth-child(3) { animation-delay: .14s; }
  .hunter-entrada > :nth-child(4) { animation-delay: .21s; }
}
@keyframes hunter-entrar { from { opacity: 0; transform: translateY(14px); } }
`;

/* ============================================================
   Hook: beep retro
   ============================================================ */
function useArcadeBeep() {
  const ctxRef = useRef<AudioContext | null>(null);
  const enabledRef = useRef(true);

  const beep = useCallback<Beep>((freq = 660, duration = 0.06) => {
    if (!enabledRef.current || typeof window === 'undefined') return;
    if (!ctxRef.current) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctxRef.current = new AC();
    }
    const ctx = ctxRef.current;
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
  }, []);

  const setEnabled = useCallback((value: boolean) => {
    enabledRef.current = value;
  }, []);

  return { beep, setEnabled };
}

/* ============================================================
   Piezas de interfaz
   ============================================================ */
/** Selector segmentado con indicador que se desliza entre opciones. */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
  beep,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  hint: string;
  beep: Beep;
}) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-2 text-xl text-white [@media(max-height:760px)]:sr-only">{label}</p>
      <div className="grid grid-cols-2 gap-1 border-4 border-black bg-[#0A1222] p-1">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => {
                beep(660);
                onChange(option.value);
              }}
              className={`relative cursor-pointer whitespace-nowrap px-1 py-2.5 text-xl [@media(max-width:400px)]:text-lg transition-colors ${FOCO} ${
                active
                  ? 'bg-[#4DD6E8] text-[#14233F] shadow-[inset_0_-4px_0_rgba(0,0,0,0.25)]'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-lg text-white/70 [@media(max-height:760px)]:hidden">{hint}</p>
    </div>
  );
}

function ToolbarButton({
  children,
  onClick,
  pressed,
  label,
}: {
  children: ReactNode;
  onClick: () => void;
  pressed?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      className={`flex h-10 min-w-10 cursor-pointer items-center justify-center gap-2 px-3 text-lg sm:text-xl transition hover:bg-white/10 ${FOCO} ${
        pressed === false ? 'text-white/45' : 'text-white'
      }`}
    >
      {children}
    </button>
  );
}

/* ============================================================
   Modal genérico
   ============================================================ */
function Modal({
  open,
  onClose,
  title,
  titleId,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  titleId: string;
  footer?: string;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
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
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="hunter-entrada fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-6"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden border-4 border-black bg-[#14233F] shadow-[inset_0_0_0_3px_#FACC15,10px_10px_0_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-center justify-between gap-3 border-b-4 border-black px-5 py-4">
          <h2
            id={titleId}
            style={FONT_DISPLAY}
            className="text-xl font-bold leading-snug text-[#FACC15] sm:text-2xl"
          >
            {title}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className={`h-10 w-10 cursor-pointer bg-[#F0506E] text-white shadow-[0_4px_0_#000] ${PULSABLE} ${FOCO}`}
          >
            ✕
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain p-4 sm:p-5">{children}</div>
        {footer && (
          <div className="border-t-4 border-black px-5 py-3.5 text-lg text-white/65">{footer}</div>
        )}
      </div>
    </div>
  );
}

/* ============================================================
   Lista de puntuaciones (podio y Top 100)
   ============================================================ */
function ScoreList({
  entries,
  highlightScore,
}: {
  entries: LeaderboardEntry[];
  highlightScore?: number;
}) {
  return (
    <ol className="divide-y divide-white/[0.07]">
      {entries.map((entry, i) => (
        <li
          key={`${entry.date}-${entry.name}-${i}`}
          className={`flex items-center gap-3 px-2 py-3 text-xl ${
            highlightScore === entry.score ? 'bg-[#FACC15]/15' : ''
          }`}
        >
                                <span
                                  className={`w-8 shrink-0 text-2xl sm:text-3xl ${
              ['text-[#FACC15]', 'text-[#4DD6E8]', 'text-[#F0506E]'][i] ?? 'text-white/55'
            }`}
          >
            #{i + 1}
          </span>
          <span className="min-w-0 flex-1 truncate text-white">{entry.name}</span>
          <span className="text-lg text-white/55">Ronda {entry.round}</span>
          <span
            className="min-w-24 text-right text-lg font-bold text-[#FACC15]"
            style={FONT_DISPLAY}
          >
            {entry.score}
          </span>
        </li>
      ))}
    </ol>
  );
}

/* ============================================================
   Modal de logros
   ============================================================ */
/** Tarjeta de una meta del reto diario (mismo formato que los logros globales). */
function TarjetaLogroDia({ obj }: { obj: LogroDiaObjetivo }) {
  const iconoDia: Record<MetaDiaId, string> = {
    ronda: '🏅',
    cacerias: '🦆',
    puntos: '⭐',
  };
  const faltan = Math.max(0, obj.objetivo - obj.actual);
  const pct = Math.min(100, Math.round((obj.actual / obj.objetivo) * 100));
  const fechaCumplida = obj.cumplidaEn
    ? new Date(obj.cumplidaEn).toLocaleString('es-ES', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;
  return (
    <li
      className={`flex items-start gap-3 border-4 p-3 ${
        obj.cumplido ? 'border-[#4DD6E8] bg-[#4DD6E8]/10' : 'border-black bg-black/30'
      }`}
    >
      <span
        aria-hidden="true"
        className="flex h-12 w-12 shrink-0 items-center justify-center bg-black/40 text-3xl"
      >
        {obj.cumplido ? iconoDia[obj.id] : '🔒'}
      </span>
      <span className="min-w-0">
        <span className="block text-xl text-white">{obj.label}</span>
        <span className="block text-lg leading-snug text-white/70">
          Meta del reto diario · 🪙 +10
        </span>
        {obj.cumplido ? (
          <span className="text-base text-[#5FD068]">
            Cumplido{fechaCumplida ? ` · ${fechaCumplida}` : ''}
          </span>
        ) : (
          <span className="mt-1 block">
            <span className="block h-2.5 w-full border border-black bg-black/50">
              <span
                className="block h-full bg-[#4DD6E8] transition-all"
                style={{ width: `${pct}%` }}
              />
            </span>
            <span className="mt-0.5 block text-base text-white/60">
              {obj.actual}/{obj.objetivo}
              {faltan > 0 ? ` · te faltan ${faltan}` : ''}
            </span>
          </span>
        )}
      </span>
    </li>
  );
}

function AchievementsList({
  desbloqueados,
  stats,
  logrosDia,
}: {
  desbloqueados: Set<AchievementId>;
  stats?: ProgressionStats;
  /** Logros a cumplir del día seteado (cambian al setear otra fecha). */
  logrosDia?: { etiqueta: string; objetivos: LogroDiaObjetivo[] } | null;
}) {
  const [filter, setFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const total = ACHIEVEMENTS.length;
  const unlocked = desbloqueados.size;

  const list = ACHIEVEMENTS.filter((a) => {
    if (filter === 'all') return true;
    return desbloqueados.has(a.id) === (filter === 'unlocked');
  });

  const filtros = [
    { id: 'all', label: `Todos (${total})` },
    { id: 'unlocked', label: `Desbloqueados (${unlocked})` },
    { id: 'locked', label: `Bloqueados (${total - unlocked})` },
  ] as const;

  return (
    <>
      {logrosDia ? (
        <p className="mb-3 text-lg text-white/80">
          🏅 Logros del día seteado · <span className="capitalize">{logrosDia.etiqueta}</span>{' '}
          <span className="text-white/60">(los 3 logros de ese día; cambian al setear otra fecha)</span>
        </p>
      ) : (
        <p className="mb-3 text-lg text-white/70">
          Sin día seteado: abre «📅 Reto de hoy» → Calendario y setea un día (de hoy o anterior)
          para ver aquí, como tarjetas de logro, los suyos a cumplir.
        </p>
      )}
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar logros">
        {filtros.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`cursor-pointer border-4 border-black px-4 py-2 text-lg ${FOCO} ${
              filter === f.id ? 'bg-[#4DD6E8] text-[#14233F]' : 'bg-[#233A63] text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {list.length === 0 && !logrosDia ? (
        <p className="py-10 text-center text-xl text-white/60">No hay logros en esta categoría.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {logrosDia?.objetivos.map((obj) => (
            <TarjetaLogroDia key={`dia-${obj.id}`} obj={obj} />
          ))}
          {list.map((logro) => {
            const ok = desbloqueados.has(logro.id);
            return (
              <li
                key={logro.id}
                className={`flex items-start gap-3 border-4 p-3 ${
                  ok ? 'border-[#FACC15] bg-[#FACC15]/10' : 'border-black bg-black/30'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="flex h-12 w-12 shrink-0 items-center justify-center bg-black/40 text-3xl"
                >
                  {ok ? logro.icon : '🔒'}
                </span>
                <span className="min-w-0">
                  <span className="block text-xl text-white">{logro.name}</span>
                  <span className="block text-lg leading-snug text-white/70">
                    {logro.description}
                  </span>
                  {ok && <span className="text-base text-[#5FD068]">Desbloqueado</span>}
                  {!ok &&
                    stats &&
                    (() => {
                      const p = progresoLogro(logro.id, stats);
                      const faltan = Math.max(0, p.objetivo - p.actual);
                      const pct = Math.min(100, Math.round((p.actual / p.objetivo) * 100));
                      return (
                        <span className="mt-1 block">
                          <span className="block h-2.5 w-full border border-black bg-black/50">
                            <span
                              className="block h-full bg-[#FACC15] transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </span>
                          <span className="mt-0.5 block text-base text-white/60">
                            {p.actual}/{p.objetivo}
                            {faltan > 0 ? ` · te faltan ${faltan}` : ''}
                          </span>
                        </span>
                      );
                    })()}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/* ============================================================
   Pantalla principal
   ============================================================ */
export function WelcomeScreen({
  onPlay,
  onPractice,
  onOpenSettings,
  onOpenVersus,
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
  retosCompletados = [],
  retoActivoClave = null,
  retosProgreso = {},
  onSetRetoActivo,
  rankingNombre = '',
  onRankingNombreChange,
  monedas = 0,
  movimientos = [],
  tiendaCompradas = [],
  ropaPerro = null,
  efectoDisparo = 'clasico',
  mascota = null,
  reticleSkin = 'clasica',
  dogSkin = 'cobrizo',
  onComprarItem,
  onEquiparItem,
  onEquiparMira,
  statsProgreso,
  controlMode,
  onControlModeChange,
  musicOn = false,
  onToggleMusic,
}: WelcomeScreenProps) {
  const [codigoInput, setCodigoInput] = useState('');
  const [errorSemilla, setErrorSemilla] = useState<string | null>(null);
  /** Reto diario elegido en la lista, aún sin confirmar: se muestra su ficha
   *  (reto que se está seteando y lo que hay que cumplir) antes de jugarlo. */
  const [retoPreview, setRetoPreview] = useState<{
    fecha: Date;
    clave: string;
    codigo: string;
    etiqueta: string;
    esHoy: boolean;
    dificultad: 'normal' | 'hard';
    completado: boolean;
  } | null>(null);
  /** Detalle expandido del reto en la ficha («ℹ️ MÁS INFORMACIÓN»). */
  const [infoRetoAbierta, setInfoRetoAbierta] = useState(false);
  const abrirRetoPreview = (reto: NonNullable<typeof retoPreview>) => {
    setRetoPreview(reto);
    setInfoRetoAbierta(false);
  };
  const [soundOn, setSoundOn] = useState(true);
  const [panel, setPanel] = useState<Panel | null>(null);
  /** Vista previa de la tienda (Fase 4): ropa/mascota/efecto candidatos a probar. */
  const [tiendaPreview, setTiendaPreview] = useState({
    ropa: ropaPerro,
    mascota,
    efecto: efectoDisparo,
  });
  const tiendaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (panel !== 'tienda') return;
    const canvas = tiendaCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.imageSmoothingEnabled = false;
    const now = performance.now();
    drawScene3D(ctx, now);
    const dog = createDog(now);
    dog.x = 0.36;
    dog.y = DOG_Y;
    dog.vx = 0.05;
    dog.facing = 1;
    dog.state = 'walking';
    dog.stateSince = now - 10000;
    drawDog(ctx, dog, now, dogSkin, tiendaPreview.ropa);
    drawMascota(ctx, tiendaPreview.mascota, dog, now);
    drawEfectoDisparo(ctx, tiendaPreview.efecto, canvas.width * 0.8, canvas.height * 0.35, 12, 0.25, '#FACC15');
  }, [panel, tiendaPreview, dogSkin]);
  /** Pestaña activa dentro del modal «Reto de hoy». */
  const [retoTab, setRetoTab] = useState<'hoy' | 'ranking' | 'calendario' | 'logros'>('hoy');
  /** Reloj para la cuenta atrás hasta el próximo reto (medianoche Lima). */
  const [ahoraTick, setAhoraTick] = useState(() => new Date());
  useEffect(() => {
    if (panel !== 'reto') return;
    setAhoraTick(new Date());
    const id = setInterval(() => setAhoraTick(new Date()), 1000);
    return () => clearInterval(id);
  }, [panel]);
  const abrirRetoHoy = () => {
    setRetoTab('hoy');
    setPanel('reto');
  };
  // Ranking online (Fase 2): se pide al abrir la pestaña; sin servidor
  // configurado queda null y la pestaña muestra el ranking local.
  const jugadorIdPropio = useMemo(() => obtenerJugadorId(), []);
  const [rankingOnline, setRankingOnline] = useState<RespuestaRanking | null>(null);
  const [rankingCargando, setRankingCargando] = useState(false);
  const [rankingError, setRankingError] = useState<string | null>(null);
  const [nombreRankingInput, setNombreRankingInput] = useState(rankingNombre);
  useEffect(() => {
    setNombreRankingInput(rankingNombre);
  }, [rankingNombre]);
  useEffect(() => {
    if (panel !== 'reto' || retoTab !== 'ranking' || !rankingConfigurado) return;
    const dia = claveHoyLima();
    const dificultad = varianteReto(semillaDeClave(dia)).dificultad;
    let cancelado = false;
    setRankingCargando(true);
    setRankingError(null);
    obtenerRanking(dia, dificultad, jugadorIdPropio)
      .then((respuesta) => {
        if (cancelado) return;
        if (respuesta) {
          setRankingOnline(respuesta);
        } else {
          setRankingError('No se pudo cargar el ranking online.');
        }
      })
      .finally(() => {
        if (!cancelado) setRankingCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [panel, retoTab, jugadorIdPropio]);
  const desbloqueados = useMemo(() => new Set(logrosDesbloqueados), [logrosDesbloqueados]);
  const { beep, setEnabled } = useArcadeBeep();

  // Estable para que el modal no robe el foco en cada render.
  const closePanel = useCallback(() => {
    setPanel(null);
    setRetoPreview(null);
    setInfoRetoAbierta(false);
  }, []);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setEnabled(next);
    beep(880);
  };

  const handleSeedSubmit = (e: FormEvent) => {
    e.preventDefault();
    const semilla = decodificarSemilla(codigoInput);
    if (semilla === null) {
      setErrorSemilla('Código no válido. Debe empezar por HUNT-');
      beep(180, 0.18);
      return;
    }
    setErrorSemilla(null);
    beep(520);
    closePanel();
    onSeedPlay(semilla);
  };

  const conClic = (accion: () => void) => () => {
    beep();
    accion();
  };

  const puntero = controlMode === 'puntero';
  const record = highscore.puntuacion > 0 ? highscore.puntuacion : undefined;

  /** Últimos 30 retos diarios en días de America/Lima (hoy primero). Se
   *  recalcula en cada render para que el reto de hoy cambie a medianoche
   *  de Lima; jugables desde el modal «Reto de hoy» → Calendario. */
  const claveHoy = claveHoyLima();
  const retosDiarios = Array.from({ length: 30 }, (_, i) => {
    const clave = desplazarClave(claveHoy, -i);
    const fecha = fechaDeClave(clave);
    const semilla = semillaDeClave(clave);
    return {
      fecha,
      clave,
      semilla,
      codigo: codigoSemilla(semilla),
      dificultad: varianteReto(semilla).dificultad,
      completado:
        retoCompletoEn(clave, retosProgreso[clave] ?? null) || retosCompletados.includes(clave),
      etiqueta: fecha.toLocaleDateString('es-ES', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }),
      esHoy: i === 0,
    };
  });

  /** Día seteado como reto activo (el «logro del día» se muestra sobre él). */
  const retoActivo = retosDiarios.find((r) => r.clave === retoActivoClave) ?? null;
  /** Logros a cumplir del día seteado: cambian al setear otra fecha. */
  const retoActivoLogros: LogroDiaObjetivo[] | null = retoActivo
    ? logrosDelDia(retoActivo.dificultad, retosProgreso[retoActivo.clave] ?? null)
    : null;
  /** Reto de hoy (Lima) y sus 3 metas, para la pestaña «Hoy». */
  const retoHoy = retosDiarios[0];
  const retosHoyLogros: LogroDiaObjetivo[] = retoHoy
    ? logrosDelDia(retoHoy.dificultad, retosProgreso[retoHoy.clave] ?? null)
    : [];
  const rachaHoy = rachaRetosHoy(claveHoy, retosProgreso);
  const msRestantes = msHastaProximoReto(ahoraTick);
  const cuentaAtras = (() => {
    const totalSegundos = Math.floor(msRestantes / 1000);
    const h = String(Math.floor(totalSegundos / 3600)).padStart(2, '0');
    const m = String(Math.floor((totalSegundos % 3600) / 60)).padStart(2, '0');
    const s = String(totalSegundos % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  })();
  
  /** Etiqueta legible de un concepto del ledger de monedas. */
  const etiquetaMovimiento = (concepto: string): string => {
    if (concepto.startsWith('meta:')) return `Meta de ${concepto.slice(5)}`;
    if (concepto === 'extra:todas') return 'Completar las 3 metas';
    if (concepto.startsWith('racha:')) return `Racha de ${concepto.slice(6)} días`;
    if (concepto.startsWith('top10:')) return 'Top 10 del día';
    if (concepto.startsWith('compra:mira:')) return `Compra: mira ${concepto.slice(11)}`;
    if (concepto.startsWith('compra:'))
      return `Compra: ${obtenerItemTienda(concepto.slice(7))?.nombre ?? concepto.slice(7)}`;
    return concepto;
  };

  /** Tienda (Fase 4): propiedad, equipamiento y botones por ítem. */
  const esItemPropioTienda = (id: string) =>
    (obtenerItemTienda(id)?.precio ?? 0) === 0 || tiendaCompradas.includes(id);
  const estaEquipado = (tipo: TipoItemTienda, id: string) =>
    tipo === 'mira'
      ? reticleSkin === id
      : tipo === 'ropa'
        ? ropaPerro === id
        : tipo === 'efecto'
          ? efectoDisparo === id
          : mascota === id;
  const equiparDesdeTienda = (tipo: TipoItemTienda, id: string) => {
    if (tipo === 'mira') onEquiparMira?.(id as ReticleSkinId);
    else onEquiparItem?.(tipo, id);
  };
  const verEnPreview = (tipo: TipoItemTienda, id: string) => {
    if (tipo === 'ropa') setTiendaPreview((p) => ({ ...p, ropa: id }));
    else if (tipo === 'mascota') setTiendaPreview((p) => ({ ...p, mascota: id }));
    else if (tipo === 'efecto') setTiendaPreview((p) => ({ ...p, efecto: id }));
  };

  const accesos: { id: Panel; icono: string; titulo: string; dato: string }[] = [
    { id: 'ayuda', icono: '🎮', titulo: 'Cómo jugar', dato: 'Gestos y reglas' },
    {
      id: 'top',
      icono: '🏆',
      titulo: 'Récords',
      dato: record ? `${record} pts` : 'Sin récord',
    },
  ];

  const pasos = [
    {
      titulo: 'Apunta',
      texto: puntero ? 'Mueve el ratón o arrastra el dedo' : 'Haz pistola con índice y anular',
    },
    {
      titulo: 'Dispara',
      texto: puntero ? 'Haz clic o suelta el dedo' : 'Acerca el pulgar al índice',
    },
    { titulo: 'Sobrevive', texto: 'Tienes 3 vidas. Cumple la meta de cada ronda' },
  ];

  return (
    <>
      <style>{FONTS_CSS + ANIMACIONES_CSS}</style>
      <main
        style={FONT_BODY}
        className="relative flex min-h-dvh w-full select-none tracking-wide flex-col items-center overflow-x-hidden text-white"
      >
        <WelcomeLiveBackground dogSkin={dogSkin} ropaPerro={ropaPerro} mascota={mascota} />
        {/* Velo para separar la interfaz del paisaje animado */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-[repeating-linear-gradient(to_bottom,transparent_0_3px,rgba(0,0,0,0.14)_3px_4px)]"
        />

        <div className="hunter-entrada relative z-10 flex min-h-dvh w-full flex-col gap-3 px-4 py-3 sm:gap-4 sm:px-6 sm:py-4 [@media(max-height:760px)]:!gap-2 [@media(max-height:760px)]:!py-2">
          {/* ===== Barra superior ===== */}
          <nav className="flex justify-end">
            <div className={`${SUPERFICIE} flex gap-1 p-2`}>
              <span
                aria-label={`Saldo: ${monedas} monedas`}
                title="Monedas del reto diario: +10 por meta, +20 extra por las 3. Gástalas en la Tienda"
                className="flex items-center px-2 text-xl text-[#FACC15]"
              >
                🪙 {monedas}
              </span>
              <ToolbarButton
                onClick={toggleSound}
                pressed={soundOn}
                label={soundOn ? 'Silenciar efectos' : 'Activar efectos'}
              >
                <span aria-hidden="true">{soundOn ? '🔊' : '🔇'}</span>
                <span className="hidden sm:inline">Efectos</span>
              </ToolbarButton>
              {onToggleMusic && (
                <ToolbarButton
                  onClick={conClic(onToggleMusic)}
                  pressed={musicOn}
                  label={musicOn ? 'Detener música del menú' : 'Reproducir música del menú'}
                >
                  <span aria-hidden="true">🎵</span>
                  <span className="hidden sm:inline">Música</span>
                </ToolbarButton>
              )}
              <ToolbarButton
                onClick={conClic(() => {
                  setTiendaPreview({ ropa: ropaPerro, mascota, efecto: efectoDisparo });
                  setPanel('tienda');
                })}
                label={`Tienda · ${monedas} monedas`}
              >
                <span aria-hidden="true">🛒</span>
                <span className="hidden sm:inline">Tienda</span>
              </ToolbarButton>
              <ToolbarButton onClick={conClic(onOpenSettings)} label="Ajustes">
                <span aria-hidden="true">⚙️</span>
                <span className="hidden sm:inline">Ajustes</span>
              </ToolbarButton>
            </div>
          </nav>

          {/* ===== Centro: título y jugar ===== */}
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <p className="border-4 border-black bg-[#14233F]/90 px-4 py-1 text-xl text-[#FACC15] [@media(max-height:760px)]:hidden">
              Caza de aves · AR
            </p>
            <h1
              style={FONT_DISPLAY}
              className="mt-3 text-[clamp(3rem,min(15vw,13dvh),6.5rem)] font-bold leading-none tracking-[-0.08em] text-[#FACC15] [text-shadow:0_6px_0_#92400E,0_11px_0_#000]"
            >
              HUNTER
            </h1>
            <p className="mt-4 text-2xl [text-shadow:2px_2px_0_#000] sm:text-4xl [@media(max-height:760px)]:mt-3 [@media(max-height:760px)]:text-xl">
              Arcade de puntería con cámara o ratón
            </p>
            <div className="mt-4 flex w-full max-w-sm flex-col gap-3 sm:max-w-xl sm:flex-row sm:flex-wrap sm:justify-center">
              <button
                id="btn-play"
                type="button"
                onClick={conClic(onPlay)}
                disabled={isRequesting}
                style={FONT_DISPLAY}
                className={`shrink-0 cursor-pointer bg-[#FACC15] py-3 sm:py-5 font-bold whitespace-nowrap text-[#0F172A] [@media(max-height:760px)]:py-3 shadow-[inset_0_-6px_0_#CA8A04,0_6px_0_#000] disabled:cursor-wait disabled:opacity-60 sm:min-w-64 ${error || isRequesting ? 'px-6 text-2xl' : 'px-8 text-3xl sm:text-4xl'} ${PULSABLE} ${FOCO}`}
              >
                {isRequesting ? 'CARGANDO…' : error ? 'REINTENTAR' : '▶ JUGAR'}
              </button>
              <div className="flex gap-3">
                {onOpenVersus && (
                  <button
                    type="button"
                    onClick={conClic(onOpenVersus)}
                    style={FONT_DISPLAY}
                    className={`cursor-pointer flex-1 bg-[#9810FA] px-6 py-3 sm:py-5 text-2xl sm:text-3xl font-bold text-white shadow-[inset_0_-6px_0_#6D28D9,0_6px_0_#000] ${PULSABLE} ${FOCO}`}
                  >
                    ⚔️ 1VS1
                  </button>
                )}
                <button
                  type="button"
                  onClick={conClic(onPractice)}
                  disabled={isRequesting}
                  style={FONT_DISPLAY}
                  className={`cursor-pointer flex-1 bg-[#233A63] px-6 py-3 sm:py-5 text-2xl sm:text-3xl font-bold text-white shadow-[inset_0_-6px_0_#16294A,0_6px_0_#000] disabled:cursor-not-allowed disabled:opacity-40 ${PULSABLE} ${FOCO}`}
                >
                  🎯 Práctica
                </button>
              </div>
            </div>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={conClic(abrirRetoHoy)}
              style={FONT_DISPLAY}
              className={`mt-3 w-full max-w-sm shrink-0 cursor-pointer border-4 border-black bg-[#14233F]/95 px-3 py-3 text-lg leading-tight font-bold break-words text-white shadow-[inset_0_-6px_0_#0B1526,0_6px_0_#000] sm:max-w-xl sm:px-6 sm:text-xl sm:py-4 [@media(max-height:760px)]:py-2.5 ${PULSABLE} ${FOCO}`}
            >
              📅 RETO DE HOY{' '}
              <span style={FONT_DISPLAY} className="whitespace-nowrap text-[#5FD068]">
                {codigoDiario}
              </span>
              <span className="block pt-0.5 text-base font-normal tracking-wide text-white/70 sm:text-lg">
                3 metas diarias · ranking · calendario · logros
              </span>
            </button>
            {error && (
              <p role="alert" className="mt-3 bg-black/80 px-3 py-1.5 text-xl text-[#FF8FA3]">
                {error}
              </p>
            )}
          </div>

          {/* ===== Ajustes de la partida ===== */}
          <div
            className={`${SUPERFICIE} mx-auto grid w-full max-w-3xl gap-3 p-2 sm:gap-5 sm:p-5 md:grid-cols-2`}
          >
            <Segmented<ControlMode>
              label="Control"
              value={controlMode}
              options={[
                { value: 'camara', label: '📷 Cámara' },
                { value: 'puntero', label: '🖱️ Ratón o táctil' },
              ]}
              onChange={onControlModeChange}
              hint={puntero ? 'No usa la cámara' : 'Tu webcam se procesa solo en este equipo'}
              beep={beep}
            />
            <Segmented<Difficulty>
              label="Dificultad"
              value={difficulty}
              options={[
                { value: 'normal', label: 'Normal' },
                { value: 'hard', label: 'Difícil' },
              ]}
              onChange={onDifficultyChange}
              hint={
                difficulty === 'hard'
                  ? 'Meta 60%, 2 balas, 28 s, doradas ×5'
                  : 'Meta 50%, 4 balas, 35 s, ritmo suave'
              }
              beep={beep}
            />
          </div>

          {/* ===== Accesos a los paneles ===== */}
          <div className="mx-auto grid w-full max-w-3xl grid-cols-2 gap-2 sm:gap-3">
            {accesos.map((acceso) => (
              <button
                key={acceso.id}
                type="button"
                aria-haspopup="dialog"
                onClick={conClic(() => setPanel(acceso.id))}
                className={`${BOTON_SUAVE} min-w-0 flex-col !gap-0.5 !px-1 !py-2 [@media(max-height:760px)]:!py-1`}
              >
                <span aria-hidden="true" className="text-2xl sm:text-3xl">
                  {acceso.icono}
                </span>
                <span className="text-base leading-tight sm:text-lg">{acceso.titulo}</span>
                <span className="hidden text-lg text-white/60 sm:block">{acceso.dato}</span>
              </button>
            ))}
          </div>
        </div>

        {/* ===== Modales ===== */}
        <Modal
          open={panel === 'ayuda'}
          onClose={closePanel}
          title="Cómo jugar"
          titleId="ayuda-title"
        >
          <img
            src="/images/gesture.jpeg"
            alt="Gesto de pistola con la mano para apuntar y disparar"
            className="mx-auto w-full max-w-xs border-4 border-black"
          />
          <ol className="mt-5 space-y-4">
            {pasos.map((paso, i) => (
              <li key={paso.titulo} className="flex items-start gap-3">
                <span
                  style={FONT_DISPLAY}
                  className="flex h-10 w-10 shrink-0 items-center justify-center border-4 border-black bg-[#22D3EE] text-lg sm:text-xl font-bold text-[#083344]"
                >
                  {i + 1}
                </span>
                <span>
                  <span style={FONT_DISPLAY} className="block text-base text-[#FACC15]">
                    {paso.titulo}
                  </span>
                  <span className="mt-1 block text-xl sm:text-2xl leading-snug text-white/85">
                    {paso.texto}
                  </span>
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-4 grid gap-2 text-xl">
            <span className="border-4 border-black bg-[#5FD068] px-3 py-2 text-[#0B2410]">
              ✅ Patos y palomas suman puntos
            </span>
            <span className="border-4 border-black bg-[#F0506E] px-3 py-2 text-[#2B0610]">
              ❌ Aves protegidas restan 200
            </span>
          </div>
          <ul className="space-y-2 pt-3 text-lg sm:text-xl leading-snug text-white/75">
            <li>🔥 Encadena aciertos para bonus de racha</li>
            <li>💨 El viento empuja a las aves</li>
            <li>🕊️ Cuidado con bandadas y aves evasivas</li>
          </ul>
        </Modal>
        <Modal
          open={panel === 'top'}
          onClose={closePanel}
          title="Top 100"
          titleId="top100-title"
          footer={`Mostrando ${Math.min(leaderboard.length, 100)} de ${leaderboard.length}`}
        >
          {leaderboard.length > 0 ? (
            <ScoreList entries={leaderboard.slice(0, 100)} highlightScore={record} />
          ) : (
            <p className="py-6 text-center text-xl sm:text-2xl text-white/70">
              {record
                ? `Tu récord: ${record} puntos, ronda ${highscore.ronda}`
                : 'Aún no hay puntuaciones. Juega una partida para estrenar la tabla.'}
            </p>
          )}
        </Modal>
        <Modal
          open={panel === 'reto'}
          onClose={closePanel}
          title="Reto de hoy"
          titleId="reto-title"
          footer="Las mismas aves para todos · el día cambia a medianoche (Lima)"
        >
          <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Secciones del reto de hoy">
            {(
              [
                ['hoy', '📅 Hoy'],
                ['ranking', '🏆 Ranking'],
                ['calendario', '🗓️ Calendario'],
                ['logros', '🏅 Logros'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={retoTab === id}
                onClick={conClic(() => setRetoTab(id))}
                style={FONT_DISPLAY}
                className={`cursor-pointer border-4 border-black px-3 py-2 text-base ${FOCO} ${
                  retoTab === id ? 'bg-[#4DD6E8] text-[#14233F]' : 'bg-[#233A63] text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {retoTab === 'hoy' && retoHoy && (
            <section aria-label="Reto de hoy">
              <p className="mb-1 text-center text-lg text-white/80">
                Reto de hoy · <span className="capitalize">{retoHoy.etiqueta}</span> ·{' '}
                {retoHoy.dificultad === 'hard' ? '🔥 difícil' : 'normal'}
              </p>
              <p className="mb-3 border-4 border-black bg-[#0A1222] py-4 text-center">
                <code style={FONT_DISPLAY} className="select-all text-2xl font-bold text-[#5FD068]">
                  {retoHoy.codigo}
                </code>
              </p>
              <ul className="mb-3 grid grid-cols-1 gap-2">
                {retosHoyLogros.map((obj) => (
                  <TarjetaLogroDia key={obj.id} obj={obj} />
                ))}
              </ul>
              <p className="mb-3 text-center text-lg leading-snug text-white/80">
                🔥 Racha: {rachaHoy} {rachaHoy === 1 ? 'día' : 'días'} seguidos · ⏳ Próximo reto en{' '}
                <span style={FONT_DISPLAY} className="text-[#FACC15]">
                  {cuentaAtras}
                </span>{' '}
                (medianoche Lima)
                <br />
                🪙 +10 por meta · +20 extra por las 3 (total +50) · +150 por racha de 7 días · +30
                si quedas en el top 10 (al día siguiente)
              </p>
              {movimientos.length > 0 && (
                <section aria-label="Movimientos recientes de monedas" className="mb-3">
                  <h3 style={FONT_DISPLAY} className="mb-1.5 text-base font-bold text-[#FACC15]">
                    🪙 Movimientos
                  </h3>
                  <ul className="divide-y divide-white/[0.07] border-4 border-black bg-[#0A1222]">
                    {[...movimientos].slice(-6).reverse().map((mov, i) => (
                      <li key={`${mov.fecha}-${i}`} className="flex items-center gap-2 px-3 py-1.5 text-lg">
                        <span className="min-w-0 flex-1 truncate text-white/85">
                          {etiquetaMovimiento(mov.concepto)}
                        </span>
                        <span className={mov.cantidad >= 0 ? 'text-[#5FD068]' : 'text-[#FF8FA3]'}>
                          {mov.cantidad >= 0 ? `+${mov.cantidad}` : mov.cantidad} 🪙
                        </span>
                        <span className="w-14 shrink-0 text-right text-base text-white/50">
                          saldo {mov.saldo}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <button
                type="button"
                disabled={isRequesting}
                onClick={conClic(() => {
                  onSetRetoActivo?.(retoHoy.clave);
                  closePanel();
                  onDaily();
                })}
                className={`${BOTON_SUAVE} w-full !bg-[#22D3EE] !text-[#083344]`}
              >
                ▶ JUGAR RETO DE HOY
              </button>
              <p className="mt-2 text-center text-base text-white/60">
                Las metas se guardan al cumplirse (con su fecha y hora), también si cierras la
                partida a mitad.
              </p>
            </section>
          )}
          {retoTab === 'ranking' && (
            <section aria-label="Ranking del reto de hoy">
              <p className="mb-3 text-lg leading-snug text-white/80">
                🏆 Top 10 del reto de hoy por menor tiempo completando las 3 metas
                {retoHoy ? ` (${retoHoy.dificultad === 'hard' ? '🔥 difícil' : 'normal'})` : ''}.
                El tiempo es de juego activo (las pausas no cuentan) y se envía al terminar la
                partida o al salir con las metas ya cumplidas. Terminar en el top 10 paga +🪙30
                al día siguiente.
              </p>
              {!rankingConfigurado ? (
                <>
                  <p className="mb-3 border-4 border-black bg-[#0A1222] px-3 py-2.5 text-lg leading-snug text-white/85">
                    Ranking online sin configurar: falta desplegar el servidor (Fase 2, ver{' '}
                    <code style={FONT_DISPLAY} className="text-base text-[#4DD6E8]">
                      server/README.md
                    </code>
                    ). Mientras tanto, tu ranking local:
                  </p>
                  {leaderboard.length > 0 ? (
                    <ScoreList entries={leaderboard.slice(0, 100)} highlightScore={record} />
                  ) : (
                    <p className="py-3 text-center text-lg sm:text-xl text-white/60">
                      Sin récords aún. Juega una partida y guarda tu nombre.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <form
                    className="mb-4 flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      beep(520);
                      onRankingNombreChange?.(nombreRankingInput.trim() || 'Jugador');
                    }}
                  >
                    <label htmlFor="nombre-ranking" className="sr-only">
                      Tu nombre en el ranking
                    </label>
                    <input
                      id="nombre-ranking"
                      type="text"
                      value={nombreRankingInput}
                      onChange={(e) =>
                        setNombreRankingInput(e.target.value.slice(0, RANKING_NOMBRE_MAX))
                      }
                      placeholder="Tu nombre (máx. 12)"
                      maxLength={RANKING_NOMBRE_MAX}
                      autoComplete="nickname"
                      className={`min-w-0 flex-1 border-4 border-black bg-[#0A1222] px-3 py-2 text-lg sm:text-xl text-white placeholder:text-white/35 ${FOCO}`}
                    />
                    <button type="submit" className={BOTON_SUAVE}>
                      Guardar
                    </button>
                  </form>
                  {rankingCargando && (
                    <p className="py-3 text-center text-lg sm:text-xl text-white/70">
                      Cargando ranking online…
                    </p>
                  )}
                  {rankingError && (
                    <p role="alert" className="mb-3 text-lg text-[#FF8FA3]">
                      {rankingError}
                    </p>
                  )}
                  {!rankingCargando && rankingOnline && rankingOnline.top.length > 0 && (
                    <>
                      <ol className="divide-y divide-white/[0.07] border-4 border-black bg-[#0A1222]">
                        {rankingOnline.top.map((entrada) => {
                          const esPropia = entrada.jugadorId === jugadorIdPropio;
                          return (
                            <li
                              key={`${entrada.jugadorId}-${entrada.tiempoMs}`}
                              className={`flex items-center gap-3 px-2 py-2.5 text-lg sm:text-xl ${
                                esPropia ? 'bg-[#FACC15]/15' : ''
                              }`}
                            >
                              <span
                                className={`w-10 shrink-0 text-3xl ${
                                  ['text-[#FACC15]', 'text-[#4DD6E8]', 'text-[#F0506E]'][
                                    (entrada.posicion ?? 1) - 1
                                  ] ?? 'text-white/55'
                                }`}
                              >
                                #{entrada.posicion ?? '–'}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-white">
                                {entrada.nombre}
                                {esPropia ? ' (tú)' : ''}
                              </span>
                              <span
                                className="shrink-0 text-lg font-bold text-[#4DD6E8]"
                                style={FONT_DISPLAY}
                              >
                                {formatearTiempo(entrada.tiempoMs)}
                              </span>
                              <span className="w-16 shrink-0 text-right text-lg text-white/55">
                                {entrada.puntos} pts
                              </span>
                            </li>
                          );
                        })}
                      </ol>
                      {rankingOnline.posicionPropia != null && (
                        <p className="mt-3 text-center text-lg text-[#FACC15]">
                          Tu posición hoy: #{rankingOnline.posicionPropia} de{' '}
                          {rankingOnline.total}
                        </p>
                      )}
                    </>
                  )}
                  {!rankingCargando && !rankingError && rankingOnline?.top.length === 0 && (
                    <p className="py-3 text-center text-lg sm:text-xl text-white/60">
                      Aún sin tiempos online hoy. Completa las 3 metas del reto de hoy para
                      estrenar la tabla.
                    </p>
                  )}
                  {(rankingError != null ||
                    (!rankingCargando && rankingOnline?.top.length === 0)) &&
                    leaderboard.length > 0 && (
                      <>
                        <p className="mb-2 mt-4 text-lg text-white/70">Tu ranking local:</p>
                        <ScoreList entries={leaderboard.slice(0, 100)} highlightScore={record} />
                      </>
                    )}
                </>
              )}
            </section>
          )}
          {retoTab === 'calendario' && (
            <>
          <p className="mb-1 text-center text-lg text-white/80">
            {retoActivo && !retoActivo.esHoy ? (
              <>
                Día seteado · <span className="capitalize">{retoActivo.etiqueta}</span>
              </>
            ) : (
              <>
                Reto de hoy · <span className="capitalize">{retosDiarios[0]?.etiqueta}</span>
              </>
            )}
          </p>
          <p className="mb-3 border-4 border-black bg-[#0A1222] py-3 text-center">
            <code style={FONT_DISPLAY} className="select-all text-xl sm:text-2xl font-bold text-[#5FD068]">
              {retoActivo && !retoActivo.esHoy ? retoActivo.codigo : codigoDiario}
            </code>
          </p>
          <p className="mb-4 text-center text-lg text-white/70">
            {retoActivo && !retoActivo.esHoy
              ? 'Este es el código del día seteado: sus logros a cumplir son los que se muestran abajo. Setea otro día para ver los suyos.'
              : 'Este es el código del reto de hoy: la partida del día, con las mismas aves para todos. Abajo tienes los retos de los días anteriores.'}
          </p>
          <h3 style={FONT_DISPLAY} className="mb-1 text-lg sm:text-xl text-[#FACC15]">
            Retos diarios
          </h3>
          <p className="mb-3 text-lg text-white/70">
            Cada día, un código distinto con las mismas aves para todos (el día cambia a medianoche
            de Lima). Pulsa un día para ver su reto y setearlo como día activo; los días pasados se
            juegan como práctica, sin metas, monedas ni ranking.
          </p>
          {retoActivo && (
            <section
              aria-label="Logro del día seteado"
              className="mb-4 border-4 border-black bg-[#0A1222] p-3 shadow-[inset_0_0_0_3px_#4DD6E8]"
            >
              <h4 style={FONT_DISPLAY} className="mb-1 text-lg sm:text-xl text-[#4DD6E8]">
                🏅 Logro del día seteado
              </h4>
              <p className="text-lg leading-snug text-white/85">
                <span className="capitalize">{retoActivo.etiqueta}</span> ·{' '}
                <code style={FONT_DISPLAY} className="text-[#5FD068]">
                  {retoActivo.codigo}
                </code>{' '}
                · {retoActivo.dificultad === 'hard' ? '🔥 reto difícil' : 'reto normal'} ·{' '}
                {retoActivo.completado
                  ? '✅ completado: este día ya cuenta para el logro «Reto cumplido» 📅'
                  : 'pendiente: completa estos logros del día jugando este reto'}
              </p>
              <ul className="mt-2 space-y-1 text-lg leading-snug text-white/85">
                {(retoActivoLogros ?? []).map((obj) => (
                  <li key={obj.id} className="flex items-baseline justify-between gap-3">
                    <span>
                      {obj.cumplido ? '✅' : '⬜'} {obj.label}
                    </span>
                    <span className="shrink-0 text-white/60">
                      {obj.actual}/{obj.objetivo}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <h4 style={FONT_DISPLAY} className="mb-1 text-xl text-[#FACC15]">
            📅 Tu progreso de retos cumplidos por días
          </h4>
          <p className="mb-2 text-lg text-white/70">
            {retosCompletados.length} retos cumplidos en total · últimos 30 días:{' '}
            {retosDiarios.filter((r) => r.completado).length}/30 ✅ (pulsa un día para jugar ese
            reto, aunque sea pasado)
          </p>
          <div className="mb-5 grid grid-cols-6 gap-1.5 sm:grid-cols-10" role="group" aria-label="Retos cumplidos por día">
            {[...retosDiarios].reverse().map((reto) => (
              <button
                key={reto.clave}
                type="button"
                onClick={conClic(() => abrirRetoPreview(reto))}
                aria-label={`${reto.etiqueta}${reto.completado ? ', completado' : ''}${reto.esHoy ? ', reto de hoy' : ''}`}
                title={reto.etiqueta}
                className={`cursor-pointer border-2 border-black px-1 py-1.5 text-center text-lg leading-none transition hover:brightness-125 ${reto.completado ? 'bg-[#5FD068] font-bold text-[#0B2410]' : 'bg-white/5 text-white/60'} ${reto.esHoy && !retoActivoClave ? 'ring-2 ring-[#FACC15]' : ''} ${reto.clave === retoActivoClave ? 'ring-2 ring-[#4DD6E8]' : ''} ${FOCO}`}
              >
                {reto.fecha.getDate()}
                {reto.completado ? ' ✅' : ''}
              </button>
            ))}
          </div>
          {retoPreview && (
            <section
              aria-label="Reto seleccionado"
              className="mb-5 border-4 border-black bg-[#0A1222] p-4 shadow-[inset_0_0_0_3px_#FACC15]"
            >
              <h4 style={FONT_DISPLAY} className="mb-2 text-xl text-[#FACC15]">
                🎯 Reto que se está seteando
              </h4>
              <p className="text-xl text-white">
                <span className="capitalize">{retoPreview.etiqueta}</span>
                {retoPreview.esHoy && (
                  <span className="ml-2 bg-[#FACC15] px-1.5 py-0.5 text-base font-bold text-[#0F172A]">
                    RETO DE HOY
                  </span>
                )}
                {retoActivoClave === retoPreview.clave && (
                  <span className="ml-2 bg-[#4DD6E8] px-1.5 py-0.5 text-base font-bold text-[#083344]">
                    📌 DÍA SETEADO
                  </span>
                )}
              </p>
              <p className="mt-1 text-xl">
                Código:{' '}
                <code style={FONT_DISPLAY} className="text-2xl text-[#5FD068]">
                  {retoPreview.codigo}
                </code>
              </p>
              <ul className="mt-3 space-y-1.5 text-lg leading-snug text-white/85">
                <li>
                  📋 Lo que debes cumplir: supera la meta de cada ronda ({' '}
                  {retoPreview.dificultad === 'hard' ? '60%' : '50%'} de aciertos) antes de quedarte
                  sin balas o sin tiempo.
                </li>
                <li>
                  🦆 Reto{' '}
                  {retoPreview.dificultad === 'hard'
                    ? 'difícil: 2 balas por ronda · 28 s · doradas ×5.'
                    : 'normal: 4 balas por ronda · 35 s · ritmo suave.'}
                </li>
                <li>
                  🎲 Secuencia determinista: las mismas aves, en el mismo orden y posiciones para
                  todos los jugadores de este reto.
                </li>
                <li>
                  🏅 Ligado a logros:{' '}
                  {retoPreview.esHoy
                    ? retoPreview.completado
                      ? 'este reto ya está completado (cuenta para el logro «Reto cumplido» 📅).'
                      : 'al cumplir sus 3 metas sumas un reto diario más y progresa el logro «Reto cumplido» 📅.'
                    : 'día pasado: se juega como práctica, sin metas, monedas ni ranking (sus marcas guardadas son históricas).'}
                </li>
              </ul>
              <p className="mt-3 text-lg text-white/70">🏅 Logros a cumplir de este día:</p>
              <ul className="mt-1 space-y-1 text-lg leading-snug text-white/85">
                {logrosDelDia(retoPreview.dificultad, retosProgreso[retoPreview.clave] ?? null).map(
                  (obj) => (
                    <li key={obj.id} className="flex items-baseline justify-between gap-3">
                      <span>
                        {obj.cumplido ? '✅' : '⬜'} {obj.label}
                      </span>
                      <span className="shrink-0 text-white/60">
                        {obj.actual}/{obj.objetivo}
                      </span>
                    </li>
                  ),
                )}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={retoActivoClave === retoPreview.clave}
                  onClick={conClic(() => onSetRetoActivo?.(retoPreview.clave))}
                  className={`${BOTON_SUAVE} !bg-[#FACC15] !text-[#0F172A] disabled:opacity-60`}
                >
                  {retoActivoClave === retoPreview.clave
                    ? '📌 DÍA SETEADO ✓'
                    : '📅 SETTEAR ESTE DÍA'}
                </button>
                <button
                  type="button"
                  disabled={isRequesting}
                  onClick={conClic(() => {
                    const { clave, esHoy } = retoPreview;
                    onSetRetoActivo?.(clave);
                    closePanel();
                    if (esHoy) onDaily();
                    else onSeedPlay(semillaDeClave(clave), false);
                  })}
                  className={`${BOTON_SUAVE} !bg-[#22D3EE] !text-[#083344]`}
                >
                  {retoPreview.esHoy ? '▶ JUGAR ESTE RETO' : '▶ JUGAR EN PRÁCTICA'}
                </button>
                <button
                  type="button"
                  aria-expanded={infoRetoAbierta}
                  onClick={conClic(() => setInfoRetoAbierta((v) => !v))}
                  className={`${BOTON_SUAVE} !bg-[#233A63]`}
                >
                  {infoRetoAbierta ? 'OCULTAR INFORMACIÓN' : 'ℹ️ MÁS INFORMACIÓN'}
                </button>
                <button
                  type="button"
                  onClick={conClic(() => {
                    setRetoPreview(null);
                    setInfoRetoAbierta(false);
                  })}
                  className={BOTON_SUAVE}
                >
                  Volver a la lista
                </button>
              </div>
              {infoRetoAbierta && (
                <div className="mt-4 border-4 border-black bg-black/40 p-3 text-lg leading-snug text-white/85">
                  <h5 style={FONT_DISPLAY} className="mb-2 text-xl text-[#4DD6E8]">
                    ℹ️ Detalle de este reto
                  </h5>
                  <ul className="space-y-2">
                    <li>
                      📅 <span className="capitalize">{retoPreview.etiqueta}</span> · código{' '}
                      <code style={FONT_DISPLAY} className="text-[#5FD068]">
                        {retoPreview.codigo}
                      </code>{' '}
                      · reto {retoPreview.dificultad === 'hard' ? '🔥 difícil' : 'normal'}.
                    </li>
                    <li>
                      🎯 <strong>Objetivo:</strong> en cada ronda, acierta al menos el{' '}
                      {retoPreview.dificultad === 'hard' ? '60%' : '50%'} de las aves abatibles
                      antes de quedarte sin balas o sin tiempo. Si no llegas a la meta, pierdes una
                      vida.
                    </li>
                    <li>
                      ⚙️ <strong>Ajustes de este reto:</strong>{' '}
                      {retoPreview.dificultad === 'hard'
                        ? '2 balas por ronda · 28 s por ronda · aves doradas con probabilidad ×5 · ritmo rápido.'
                        : '4 balas por ronda · 35 s por ronda · aves doradas con probabilidad ×1 · ritmo suave.'}
                    </li>
                    <li>
                      🦆 <strong>Qué cazar:</strong> patos y palomas valen 100 pts (las doradas ×5),
                      +50 pts extra si es tu primer acierto de la ronda; las rachas seguidas suman
                      bonus.
                    </li>
                    <li>
                      🚫 <strong>Especies protegidas</strong> (cuervo, cóndor, águila, búho…): no
                      les dispares — huyen y restan 200 pts.
                    </li>
                    <li>
                      🏅 <strong>Logros de este día</strong> (se cumplen jugando este reto y quedan
                      guardados para esta fecha):
                      <ul className="mt-1 space-y-1">
                        {logrosDelDia(
                          retoPreview.dificultad,
                          retosProgreso[retoPreview.clave] ?? null,
                        ).map((obj) => (
                          <li key={obj.id} className="flex items-baseline justify-between gap-3">
                            <span>
                              {obj.cumplido ? '✅' : '⬜'} {obj.label}
                            </span>
                            <span className="shrink-0 text-white/60">
                              {obj.actual}/{obj.objetivo}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {retoPreview.esHoy
                        ? 'Además, completar las 3 metas suma al logro global «Reto cumplido» 📅.'
                        : 'Día pasado: como práctica no suma metas ni logros nuevos.'}
                    </li>
                    <li>
                      📌 <strong>Al jugarlo</strong> queda seteado como día activo
                      {retoPreview.esHoy
                        ? ' y tus marcas y metas de hoy se guardan al cumplirse, también si cierras la partida.'
                        : ', sin mover metas ni ranking.'}
                    </li>
                    <li>
                      🎲 <strong>Misma partida para todos:</strong> con este código, la secuencia de
                      aves es idéntica para cualquier jugador; puedes compartir el código{' '}
                      <code style={FONT_DISPLAY} className="text-[#5FD068]">
                        {retoPreview.codigo}
                      </code>
                      .
                    </li>
                  </ul>
                </div>
              )}
            </section>
          )}
          <ul className="mb-5 divide-y divide-white/[0.07] border-4 border-black bg-[#0A1222]">
            {retosDiarios.map((reto) => (
              <li key={reto.clave}>
                <button
                  type="button"
                  disabled={isRequesting}
                  onClick={conClic(() => abrirRetoPreview(reto))}
                  className={`flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-left text-xl transition hover:bg-white/10 disabled:opacity-40 ${reto.clave === retoActivoClave ? 'bg-[#4DD6E8]/20' : reto.esHoy && !retoActivoClave ? 'bg-[#FACC15]/25' : ''} ${FOCO}`}
                >
                  <span>
                    <span className="text-white capitalize">{reto.etiqueta}</span>
                    <span
                      className={`ml-2 px-1.5 py-0.5 text-base font-bold ${
                        reto.dificultad === 'hard'
                          ? 'bg-[#F0506E] text-white'
                          : 'bg-[#233A63] text-white/85'
                      }`}
                    >
                      {reto.dificultad === 'hard' ? '🔥 Difícil' : 'Normal'}
                    </span>
                    {reto.completado && (
                      <span className="ml-2 bg-[#5FD068] px-1.5 py-0.5 text-base font-bold text-[#0B2410]">
                        ✅ Completado
                      </span>
                    )}
                    {reto.clave === retoActivoClave && (
                      <span className="ml-2 bg-[#4DD6E8] px-1.5 py-0.5 text-base font-bold text-[#083344]">
                        📌 Seteado
                      </span>
                    )}
                    {reto.esHoy && (
                      <span className="ml-2 bg-[#FACC15] px-1.5 py-0.5 text-base font-bold text-[#0F172A]">
                        RETO DE HOY
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <code style={FONT_DISPLAY} className="text-lg text-[#5FD068]">
                      {reto.codigo}
                    </code>
                    <span className="text-base font-bold text-[#FACC15]">▶ JUGAR</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={conClic(() => {
              const hoyReto = retosDiarios[0];
              if (hoyReto) setRetoPreview(hoyReto);
            })}
            disabled={isRequesting}
            className={`${BOTON_SUAVE} mb-5 w-full !bg-[#22D3EE] !text-[#083344]`}
          >
            Jugar el reto de hoy
          </button>
          <form onSubmit={handleSeedSubmit}>
            <label htmlFor="codigo-semilla" className="mb-2 block text-lg text-white/80">
              ¿Te pasaron un código?
            </label>
            <div className="flex gap-2">
              <input
                id="codigo-semilla"
                type="text"
                value={codigoInput}
                onChange={(e) => setCodigoInput(e.target.value)}
                placeholder="HUNT-……"
                autoComplete="off"
                aria-invalid={errorSemilla ? true : undefined}
                aria-describedby={errorSemilla ? 'error-semilla' : undefined}
                className={`min-w-0 flex-1 border-4 border-black bg-[#0A1222] px-3.5 py-2.5 text-xl uppercase text-white placeholder:text-white/35 ${FOCO}`}
              />
              <button type="submit" disabled={isRequesting} className={BOTON_SUAVE}>
                Jugar
              </button>
            </div>
            {errorSemilla && (
              <p id="error-semilla" role="alert" className="mt-2 text-lg text-[#FF8FA3]">
                {errorSemilla}
              </p>
            )}
          </form>
            </>
          )}
          {retoTab === 'logros' && (
            <AchievementsList
              desbloqueados={desbloqueados}
              stats={statsProgreso}
              logrosDia={
                retoActivo && retoActivoLogros
                  ? { etiqueta: retoActivo.etiqueta, objetivos: retoActivoLogros }
                  : null
              }
            />
          )}
        </Modal>
        <Modal
          open={panel === 'tienda'}
          onClose={closePanel}
          title="Tienda"
          titleId="tienda-title"
          footer="Solo cosméticos: sin ventajas en el juego · las monedas se ganan en el reto diario"
        >
          <p className="mb-3 text-lg sm:text-xl text-white/85">
            🪙 Saldo: <strong className="text-[#FACC15]">{monedas} monedas</strong> · Pulsa 👁 Vista
            previa para ver el ítem puesto en el perro antes de equiparlo.
          </p>
          <canvas
            ref={tiendaCanvasRef}
            width={640}
            height={360}
            aria-label="Vista previa del perro con la ropa, mascota y efecto elegidos"
            className="mb-4 w-full border-4 border-black [image-rendering:pixelated]"
          />
          {(['mira', 'ropa', 'efecto', 'mascota'] as TipoItemTienda[]).map((tipo) => (
            <section key={tipo} className="mb-5">
              <h3 style={FONT_DISPLAY} className="mb-2 text-lg font-bold text-[#FACC15]">
                {
                  {
                    mira: '🎯 Miras',
                    ropa: '🐕 Ropa del perro',
                    efecto: '💥 Efectos de disparo',
                    mascota: '🦙 Mascotas',
                  }[tipo]
                }
              </h3>
              <ul className="space-y-2">
                {itemsPorTipo(tipo).map((item) => {
                  const propio = esItemPropioTienda(item.id);
                  const equipado = estaEquipado(tipo, item.id);
                  const faltan = Math.max(0, item.precio - monedas);
                  const btnTienda = `cursor-pointer border-4 border-black px-3 py-1.5 text-lg font-bold shadow-[0_3px_0_#000] disabled:cursor-not-allowed disabled:opacity-40 ${PULSABLE} ${FOCO}`;
                  return (
                    <li
                      key={item.id}
                      className="flex items-center gap-3 border-4 border-black bg-black/30 p-3"
                    >
                      <span
                        aria-hidden="true"
                        className="flex h-10 w-10 shrink-0 items-center justify-center bg-black/40 text-2xl sm:text-3xl"
                      >
                        {item.emoji}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-lg sm:text-xl text-white">
                          {item.nombre}
                          {tipo === 'mira' && (
                            <span
                              aria-hidden="true"
                              className="inline-block h-3.5 w-3.5 border border-black"
                              style={{
                                background: RETICLE_SKINS[item.id as ReticleSkinId].armed,
                              }}
                            />
                          )}
                        </span>
                        <span className="block text-lg leading-snug text-white/70">
                          {item.descripcion}
                        </span>
                        <span className="block text-base font-bold text-[#FACC15]">
                          {propio ? '✔ Ya es tuyo' : `🪙 ${item.precio}`}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col gap-1.5">
                        {!propio && (
                          <button
                            type="button"
                            disabled={faltan > 0 || !onComprarItem}
                            onClick={conClic(() => onComprarItem?.(item.id))}
                            className={`${btnTienda} bg-[#FACC15] text-[#0F172A]`}
                          >
                            🛒 Comprar{faltan > 0 ? ` (faltan ${faltan})` : ''}
                          </button>
                        )}
                        {propio && !equipado && (
                          <button
                            type="button"
                            onClick={conClic(() => equiparDesdeTienda(tipo, item.id))}
                            className={`${btnTienda} bg-[#5FD068] text-[#0B2410]`}
                          >
                            Equipar
                          </button>
                        )}
                        {equipado && (
                          <span className="border-4 border-[#5FD068] px-3 py-1.5 text-center text-lg font-bold text-[#5FD068]">
                            ✔ Equipado
                          </span>
                        )}
                        {equipado && (tipo === 'ropa' || tipo === 'mascota') && (
                          <button
                            type="button"
                            onClick={conClic(() => onEquiparItem?.(tipo, null))}
                            className={`${btnTienda} bg-[#233A63] text-white`}
                          >
                            Quitar
                          </button>
                        )}
                        {tipo !== 'mira' && (
                          <button
                            type="button"
                            onClick={conClic(() => verEnPreview(tipo, item.id))}
                            className={`${btnTienda} bg-[#22D3EE] text-[#083344]`}
                          >
                            👁 Vista previa
                          </button>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </Modal>
      </main>
    </>
  );
}