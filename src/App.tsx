import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  CalibrationScreen,
  GameOverScreen,
  GameStage,
  SettingsPanel,
  VersusLobby,
  WelcomeScreen,
} from './components';
import { gameReducer, initialGameState, type Difficulty } from './game/gameState';
import {
  setGoldenChanceMultiplier,
  setProtectedPenalty,
  setSpeciesMultipliers,
} from './game/config';
import { setDuckRadiusScale } from './game/world3d';
import {
  addLeaderboardEntry,
  entraEnLeaderboard,
  loadLeaderboard,
  type LeaderboardEntry,
} from './game/leaderboard';
import { loadHighscore, saveHighscore, type Highscore } from './game/highscore';
import {
  comprarItem,
  comprarMira,
  equiparItem,
  esItemPropio,
  esMiraPropia,
  loadProgression,
  objetivosMetasDia,
  recordRun,
  registrarAvanceDia,
  registrarPremioTop10,
  setRetoActivo,
  type AchievementId,
  type MetaDiaId,
  type ProgressionState,
  type TipoEquipable,
} from './game/achievements';
import { obtenerItemTienda } from './game/catalogo';
import {
  claveHoyLima,
  codigoSemilla,
  desplazarClave,
  semillaDeClave,
  semillaDelDia,
  varianteReto,
} from './game/seed';
import { construirEnvioRanking } from './game/ranking';
import {
  enviarRanking,
  guardarNombreRanking,
  obtenerJugadorId,
  obtenerNombreRanking,
  obtenerRanking,
  rankingConfigurado,
} from './services/rankingApi';
import {
  aplicarSnapshot,
  rivalHudDesdeSnapshot,
  semillaVersus,
  SNAPSHOT_VACIO,
  type VersusMessage,
  type VersusRivalHud,
  type VersusSnapshot,
} from './game/versus';
import { isDogSkinUnlocked, type DogSkinId, type ReticleSkinId } from './game/skins';
import {
  playCatchSound,
  playDogBarkSound,
  playDogHurtSound,
  playDogSniffSound,
  playEscapeSound,
  playFailSound,
  playHitSound,
  playProtectedSound,
  playRoundClearSound,
  playShootSound,
  precargarAudio,
  setBackgroundMusic,
  setMasterVolume,
  stopBackgroundMusic,
} from './game/sound';
import {
  computeCalibration,
  effectiveRecoilConfig,
  loadSettings,
  sanitizeSettings,
  saveSettings,
  type AppSettings,
  type CalibrationSample,
} from './settings';
import { useCamera } from './hooks/useCamera';
import { useGameLoop } from './hooks/useGameLoop';
import { useHandTracking } from './hooks/useHandTracking';
import { useVersus } from './hooks/useVersus';
import { usePistolTrigger } from './hooks/usePistolTrigger';
import { mergeRecoilConfig, RECOIL_CONFIG } from './vision/pistolDetector';
import type { GamePhase, HudState, RoundBanner } from './types';
import { aimVideoAPantalla } from './vision/aimProjection';

/** Feedback háptico en móvil si el navegador lo soporta (Fase 9). */
function vibrar(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Sin vibración disponible: el juego sigue sin feedback háptico.
  }
}

const DIFFICULTY_STORAGE_KEY = 'mata-patos-ar.difficulty';

export default function App() {
  const [phase, setPhase] = useState<GamePhase>('welcome');
  const [showDebug, setShowDebug] = useState(false);
  const [showWorldDebug, setShowWorldDebug] = useState(false);
  // Música chiptune del menú de bienvenida (solo memoria; OFF por defecto
  // por la política anti-autoplay: se activa desde el gesto del botón 🎵).
  const [welcomeMusic, setWelcomeMusic] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isAutoPaused, setIsAutoPaused] = useState(false);
  const [calibrationProgress, setCalibrationProgress] = useState(0);
  // Ajustes persistentes (Fase 6C): el mute vive dentro de settings.
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const settingsRef = useRef(settings);
  const isMuted = settings.muted;
  const [showSettings, setShowSettings] = useState(false);
  const updateSettings = useCallback((partial: Partial<AppSettings>) => {
    const next = sanitizeSettings({ ...settingsRef.current, ...partial });
    settingsRef.current = next;
    saveSettings(next);
    setSettings(next);
  }, []);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  // Volumen maestro y radio de colisión se aplican en caliente.
  useEffect(() => {
    setMasterVolume(settings.volume);
  }, [settings.volume]);
  useEffect(() => {
    setDuckRadiusScale(settings.hitRadiusScale);
  }, [settings.hitRadiusScale]);
  // Frecuencias de aves y reglas de juego (panel de ajustes) en caliente.
  useEffect(() => {
    setSpeciesMultipliers(settings.speciesMultipliers);
  }, [settings.speciesMultipliers]);
  useEffect(() => {
    setGoldenChanceMultiplier(settings.goldenChanceMultiplier);
  }, [settings.goldenChanceMultiplier]);
  useEffect(() => {
    setProtectedPenalty(settings.protectedPenalty);
  }, [settings.protectedPenalty]);
  const recoilConfig = useMemo(() => {
    // Umbrales personales del gatillo medidos en la calibración (si existen)
    // como base; la sensibilidad los escala sin solapar far/near.
    const base = mergeRecoilConfig({
      gatillo: {
        farMin: settings.gatilloFar ?? RECOIL_CONFIG.gatillo.farMin,
        nearMax: settings.gatilloNear ?? RECOIL_CONFIG.gatillo.nearMax,
        windowMs: RECOIL_CONFIG.gatillo.windowMs,
        minDrop: RECOIL_CONFIG.gatillo.minDrop,
        minNearFrames: RECOIL_CONFIG.gatillo.minNearFrames,
        minNearMs: RECOIL_CONFIG.gatillo.minNearMs,
        maxSpeedPerSec: RECOIL_CONFIG.gatillo.maxSpeedPerSec,
      },
    });
    return effectiveRecoilConfig(settings.recoilSensitivity, settings.thumbReliable, base);
  }, [
    settings.recoilSensitivity,
    settings.thumbReliable,
    settings.gatilloFar,
    settings.gatilloNear,
  ]);
  const [highscore, setHighscore] = useState<Highscore>(() => loadHighscore());
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() => loadLeaderboard());
  // Progreso meta: estadísticas acumuladas y logros desbloqueados.
  const [progression, setProgression] = useState<ProgressionState>(() => loadProgression());
  const [newlyUnlocked, setNewlyUnlocked] = useState<AchievementId[]>([]);
  const unlockedAchievementIds = useMemo(
    () => Object.keys(progression.unlocked) as AchievementId[],
    [progression],
  );
  const unlockedAchievementSet = useMemo(
    () => new Set<string>(unlockedAchievementIds),
    [unlockedAchievementIds],
  );
  const effectiveDogSkin: DogSkinId = isDogSkinUnlocked(settings.dogSkin, unlockedAchievementSet)
    ? settings.dogSkin
    : 'cobrizo';
  // Mira efectiva (Fase 3): la de ajustes si ya es propia (clásica o comprada).
  const effectiveReticleSkin: ReticleSkinId = esMiraPropia(progression, settings.reticleSkin)
    ? settings.reticleSkin
    : 'clasica';
  // Equipamiento de la tienda (Fase 4): saneado al cargar/guardar, así que
  // solo puede apuntar a ítems ya comprados.
  const ropaPerroEfectiva = progression.ropaPerro ?? null;
  const efectoDisparoEfectivo = progression.efectoDisparo ?? 'clasico';
  const mascotaEfectiva = progression.mascota ?? null;

  // Fase 3b: al arrancar, reclamar el premio de top 10 de ayer (+30, una
  // sola vez por día) si la posición propia quedó entre las 10 primeras.
  useEffect(() => {
    if (!rankingConfigurado) return;
    const ayer = desplazarClave(claveHoyLima(), -1);
    if ((loadProgression().top10Premiados ?? []).includes(ayer)) return;
    let cancelado = false;
    const dificultadAyer = varianteReto(semillaDeClave(ayer)).dificultad;
    obtenerRanking(ayer, dificultadAyer, obtenerJugadorId()).then((respuesta) => {
      if (cancelado || !respuesta || respuesta.posicionPropia == null) return;
      if (respuesta.posicionPropia > 10) return;
      const premio = registrarPremioTop10(ayer, respuesta.posicionPropia);
      if (premio.premiado) {
        setProgression(premio.state);
      }
    });
    return () => {
      cancelado = true;
    };
  }, []);
  const [highlightEntryKey, setHighlightEntryKey] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>(() => {
    try {
      return window.localStorage.getItem(DIFFICULTY_STORAGE_KEY) === 'hard' ? 'hard' : 'normal';
    } catch {
      return 'normal';
    }
  });
  const [isNewRecord, setIsNewRecord] = useState(false);
  // Nombre visible en el ranking online (Fase 2), sincronizado con el que se
  // guarda al entrar en el leaderboard local.
  const [rankingNombre, setRankingNombre] = useState<string>(() => obtenerNombreRanking());
  const [roundBanner, setRoundBanner] = useState<RoundBanner | null>(null);
  const roundBannerKeyRef = useRef(0);
  const [gameState, dispatch] = useReducer(gameReducer, initialGameState);

  // Ref del mute para leerlo dentro de handleShoot sin recrear el callback.
  const isMutedRef = useRef(false);
  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  // Refs para la pausa automática sin mano (Fase 8): último instante con mano
  // visible y espejo de pausa para leerlos desde intervalos/handlers.
  const lastHandSeenRef = useRef(performance.now());
  // Ranking online (Fase 2): tiempo activo acumulado de la partida y marcas
  // del instante en que se completaron las 3 metas del reto de hoy.
  const tiempoActivoMsRef = useRef(0);
  const tiempoFinalMetasRef = useRef<number | null>(null);
  const puntosFinalMetasRef = useRef<number | null>(null);
  const metasPartidaRef = useRef<Set<MetaDiaId>>(new Set());
  const rankingEnviadoRef = useRef(false);
  const isPausedRef = useRef(false);
  const isAutoPausedRef = useRef(false);
  useEffect(() => {
    isPausedRef.current = isPaused;
    isAutoPausedRef.current = isAutoPaused;
  }, [isPaused, isAutoPaused]);
  const calibrationStartRef = useRef(0);
  // Muestras del gesto durante la calibración (Fase 6C): confianza, pulgar y velocidad.
  const calibrationSamplesRef = useRef<CalibrationSample[]>([]);
  // A dónde volver tras recalibrar: partida normal o práctica (Fase 6C).
  const afterCalibrationRef = useRef<'playing' | 'practice'>('playing');
  // Semilla pendiente (reto diario/código) que se aplicará al terminar la calibración.
  const pendingSeedRef = useRef<{
    seed: number | null;
    daily: boolean;
    versus: boolean;
    dificultad: Difficulty | null;
  }>({
    seed: null,
    daily: false,
    versus: false,
    dificultad: null,
  });

  const isPointerMode = settings.controlMode === 'puntero';
  const { videoRef, setVideoRef, isReady, isRequesting, error, start, stop } = useCamera();
  const handTracking = useHandTracking(videoRef, {
    enabled:
      (phase === 'playing' || phase === 'practice' || phase === 'calibration') && !isPointerMode,
  });

  // Ref del estado para validar disparos sin recrear el callback de onShoot.
  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  // Disparo (Fase 5B + pistola real): la bala nace en la yema del índice
  // (muzzle) como proyectil 3D y vuela hacia la mira del rayo del dedo; el
  // impacto (pato o perro) se resuelve después en TICK.
  const handleShoot = useCallback(
    (event: { aimPoint: { x: number; y: number }; muzzlePoint: { x: number; y: number } }) => {
      const estado = gameStateRef.current;
      if (estado.status !== 'playing' || estado.ammoPerRound <= 0) {
        console.log('[Pistol] Disparo ignorado: motor no listo o sin munición');
        return;
      }
      const video = videoRef.current;
      const videoW = video?.videoWidth ?? 0;
      const videoH = video?.videoHeight ?? 0;
      // El canvas ocupa todo el viewport: la conversión vídeo→pantalla usa
      // las dimensiones de la ventana (object-cover sobre toda la pantalla).
      const aimPantalla = aimVideoAPantalla(
        event.aimPoint,
        videoW,
        videoH,
        window.innerWidth,
        window.innerHeight,
      );
      const muzzlePantalla = aimVideoAPantalla(
        event.muzzlePoint,
        videoW,
        videoH,
        window.innerWidth,
        window.innerHeight,
      );
      playShootSound(isMutedRef.current);
      vibrar(25);
      dispatch({ type: 'SHOOT', aim: aimPantalla, muzzle: muzzlePantalla, now: performance.now() });
    },
    [videoRef],
  );

  // Disparo en modo puntero (ratón/táctil, sin cámara): la mira ya viene en
  // coordenadas normalizadas de pantalla y la bala nace en la propia mira.
  const handlePointerShoot = useCallback((aim: { x: number; y: number }) => {
    const estado = gameStateRef.current;
    if (estado.status !== 'playing' || estado.ammoPerRound <= 0) {
      return;
    }
    playShootSound(isMutedRef.current);
    vibrar(25);
    dispatch({ type: 'SHOOT', aim, muzzle: aim, now: performance.now() });
  }, []);

  const pistol = usePistolTrigger(videoRef, handTracking.landmarks, {
    onShoot: (event) => handleShoot(event),
    enabled:
      (phase === 'playing' || phase === 'practice') && !isPaused && !showSettings && !isPointerMode,
    recoilConfig,
    mirror: !settings.leftHanded,
    landmarksPredicted: handTracking.isPredicted,
    rawLandmarks: handTracking.rawLandmarks,
  });

  // Empieza (o reinicia) la partida: limpia pausas/banner y da margen de tracking.
  // Con semilla (reto diario/código compartido) la secuencia de apariciones es determinista.
  const beginGame = useCallback(
    (seed?: number | null, daily = false, versus = false, dificultadOverride?: Difficulty | null) => {
      const semilla = typeof seed === 'number' ? seed : null;
      setIsPaused(false);
      setIsAutoPaused(false);
      setIsNewRecord(false);
      setNewlyUnlocked([]);
      setRoundBanner(null);
      setHighlightEntryKey(null);
      lastHandSeenRef.current = performance.now();
      // Ranking online (Fase 2): cada partida mide su tiempo activo desde 0.
      tiempoActivoMsRef.current = 0;
      tiempoFinalMetasRef.current = null;
      puntosFinalMetasRef.current = null;
      metasPartidaRef.current = new Set();
      rankingEnviadoRef.current = false;
      dispatch({
        type: 'START_GAME',
        difficulty: dificultadOverride ?? difficulty,
        seed: semilla,
        daily: semilla !== null && daily,
        versus,
      });
      setPhase('playing');
    },
    [difficulty],
  );

  // Modo práctica (Fase 6C): oleadas sin rondas ni vidas para probar gesto y disparo.
  const beginPractice = useCallback(() => {
    setIsPaused(false);
    setIsAutoPaused(false);
    setRoundBanner(null);
    lastHandSeenRef.current = performance.now();
    tiempoActivoMsRef.current = 0;
    tiempoFinalMetasRef.current = null;
    puntosFinalMetasRef.current = null;
    metasPartidaRef.current = new Set();
    rankingEnviadoRef.current = false;
    dispatch({ type: 'START_GAME', difficulty, practice: true });
    setPhase('practice');
  }, [difficulty]);

  // Calibración (Fase 6C): recoge muestras mientras la pistola está detectada
  // y, al completarla, ajusta la sensibilidad al estilo del usuario.
  useEffect(() => {
    // Las muestras predichas (puente de dropouts) no calibran: la pose es
    // extrapolada, no medida.
    if (phase !== 'calibration' || !pistol.isPistol || pistol.isPredicted) {
      return;
    }
    const muestras = calibrationSamplesRef.current;
    if (muestras.length < 600) {
      muestras.push({
        confidence: pistol.confidence,
        thumbExtension: pistol.fingerExtensions.pulgar,
        palmSpeed: Math.hypot(pistol.velocity.vx, pistol.velocity.vy),
        thumbToIndexRatio: pistol.thumbToIndexRatio,
      });
    }
  });
  const finishCalibration = useCallback(() => {
    const muestras = calibrationSamplesRef.current;
    if (muestras.length >= 10) {
      const resultado = computeCalibration(muestras);
      updateSettings({
        recoilSensitivity: resultado.recoilSensitivity,
        thumbReliable: resultado.thumbReliable,
        calibratedAt: Date.now(),
        gatilloFar: resultado.thumbFar,
        gatilloNear: resultado.thumbNear,
      });
    }
    calibrationSamplesRef.current = [];
  }, [updateSettings]);
  const startAfterCalibration = useCallback(() => {
    if (afterCalibrationRef.current === 'practice') {
      beginPractice();
      return;
    }
    const pendiente = pendingSeedRef.current;
    pendingSeedRef.current = { seed: null, daily: false, versus: false, dificultad: null };
    beginGame(pendiente.seed, pendiente.daily, pendiente.versus, pendiente.dificultad);
  }, [beginGame, beginPractice]);

  // Mano visible: refresca el temporizador y reanuda si fue pausa automática.
  useEffect(() => {
    if (handTracking.landmarks && handTracking.landmarks.length > 0) {
      lastHandSeenRef.current = performance.now();
      if (isAutoPausedRef.current) {
        setIsPaused(false);
        setIsAutoPaused(false);
      }
    }
  }, [handTracking.landmarks]);

  // Pausa automática suave: 3 s sin mano en juego pausan la partida (solo cámara).
  useEffect(() => {
    const intervalo = window.setInterval(() => {
      if (
        isPointerMode ||
        phase !== 'playing' ||
        gameState.status !== 'playing' ||
        isPausedRef.current
      ) {
        return;
      }
      if (performance.now() - lastHandSeenRef.current > 3000) {
        setIsPaused(true);
        setIsAutoPaused(true);
      }
    }, 250);
    return () => window.clearInterval(intervalo);
  }, [phase, gameState.status, isPointerMode]);

  // Calibración (Fase 8): gesto pistola sostenido 3,2 s -> a jugar. El tiempo
  // extra da para subir/bajar el pulgar 3-4 veces y medir bien su recorrido.
  useEffect(() => {
    if (phase !== 'calibration') {
      calibrationStartRef.current = 0;
      setCalibrationProgress(0);
      return;
    }
    if (!pistol.isPistol) {
      calibrationStartRef.current = 0;
      setCalibrationProgress((prev) => (prev === 0 ? prev : 0));
      return;
    }
    if (calibrationStartRef.current === 0) {
      calibrationStartRef.current = performance.now();
    }
    const intervalo = window.setInterval(() => {
      const progreso = Math.min(1, (performance.now() - calibrationStartRef.current) / 3200);
      setCalibrationProgress(progreso);
      if (progreso >= 1) {
        window.clearInterval(intervalo);
        calibrationStartRef.current = 0;
        finishCalibration();
        startAfterCalibration();
      }
    }, 100);
    return () => window.clearInterval(intervalo);
  }, [phase, pistol.isPistol, startAfterCalibration, finishCalibration]);

  // Efectos de sonido por transición del motor: acierto, escape, ronda superada
  // y vida perdida/game over (el disparo suena en handleShoot).
  const prevGameStateRef = useRef(gameState);
  const ultimoOlfateoRef = useRef(0);
  const ultimasMarcasRetoRef = useRef('');
  // Ranking online (Fase 2): envía una sola vez el tiempo con el que se
  // completaron las 3 metas del reto de hoy (solo si es el reto de hoy y el
  // servidor está configurado; silencioso si no).
  const intentarEnviarRanking = useCallback((estado: typeof gameState) => {
    if (rankingEnviadoRef.current) return;
    const tiempoMs = tiempoFinalMetasRef.current;
    const puntos = puntosFinalMetasRef.current;
    if (
      !estado.daily ||
      estado.seed == null ||
      tiempoMs == null ||
      puntos == null ||
      metasPartidaRef.current.size < 3
    ) {
      return;
    }
    const dia = claveHoyLima();
    if (semillaDeClave(dia) !== estado.seed) return;
    rankingEnviadoRef.current = true;
    const envio = construirEnvioRanking({
      jugadorId: obtenerJugadorId(),
      nombre: obtenerNombreRanking() || 'Jugador',
      dia,
      tiempoMs,
      puntos,
      metasCompletadas: metasPartidaRef.current.size,
    });
    if (envio) void enviarRanking(envio);
  }, []);
  useEffect(() => {
    const prev = prevGameStateRef.current;
    const actual = gameState;
    // Ranking online (Fase 2): metas alcanzadas EN ESTA partida (aunque ya
    // estuvieran cumplidas hoy en una partida anterior); al completar la
    // tercera se congela el tiempo activo y la puntuación de ese instante.
    const evaluarMetasPartida = () => {
      const objetivos = objetivosMetasDia(actual.difficulty);
      if (actual.round >= objetivos.ronda) metasPartidaRef.current.add('ronda');
      if (actual.hits >= objetivos.cacerias) metasPartidaRef.current.add('cacerias');
      if (actual.score >= objetivos.puntos) metasPartidaRef.current.add('puntos');
      if (metasPartidaRef.current.size >= 3 && tiempoFinalMetasRef.current == null) {
        tiempoFinalMetasRef.current = tiempoActivoMsRef.current;
        puntosFinalMetasRef.current = actual.score;
      }
    };
    if (prev.status === 'playing') {
      if (actual.hits > prev.hits) {
        playHitSound(isMuted, actual.streak);
        vibrar(50);
      }
      const perroAlcanzado =
        (prev.dog?.state === 'walking' || prev.dog?.state === 'retrieving') &&
        actual.dog?.state === 'yelping';
      if (perroAlcanzado) {
        // El impacto al perro ya lo resolvió la bala en el motor: ladra y se queja.
        playDogHurtSound(isMuted);
        vibrar([70, 40, 70]);
      }
      // Ladrido al aparecer paseando y al lanzarse a por un ave que cae.
      if (
        (!prev.dog && actual.dog?.state === 'walking') ||
        (prev.dog?.state === 'walking' && actual.dog?.state === 'retrieving')
      ) {
        playDogBarkSound(isMuted);
      }
      // Olfateo periódico mientras pasea o espera bajo el ave que cae.
      const olfateando =
        actual.dog?.state === 'walking' ||
        (actual.dog?.state === 'retrieving' && !actual.dog.hasCaught);
      if (olfateando && performance.now() - ultimoOlfateoRef.current > 3200) {
        ultimoOlfateoRef.current = performance.now();
        playDogSniffSound(isMuted);
      }
      // Impacto a una protegida: efecto negativo nuevo que no es el del perro.
      const ultimoIdEfectoPrev = prev.effects.reduce((max, e) => Math.max(max, e.id), -1);
      const impactoProtegida = actual.effects.some((e) => e.id > ultimoIdEfectoPrev && e.score < 0);
      if (impactoProtegida && !perroAlcanzado) {
        playProtectedSound(isMuted);
        vibrar(70);
      }
      if (
        prev.dog?.state === 'retrieving' &&
        actual.dog?.state === 'retrieving' &&
        actual.dog.hasCaught &&
        !prev.dog.hasCaught
      ) {
        playCatchSound(isMuted);
        vibrar(40);
      }
      if (actual.escapedInRound > prev.escapedInRound) {
        playEscapeSound(isMuted);
      }
      if (actual.round > prev.round) {
        playRoundClearSound(isMuted);
        const perfect = prev.ducksInRound > 0 && prev.hitsInRound >= prev.ducksInRound;
        const vientoAviso =
          Math.abs(actual.wind) > 0.04
            ? ` 🌬️${actual.wind > 0 ? '→' : '←'}`
            : '';
        roundBannerKeyRef.current += 1;
        setRoundBanner({
          text: perfect
            ? `¡PERFECT! 🦆${vientoAviso}`
            : `¡Ronda ${actual.round}! ${prev.hitsInRound}/${prev.ducksInRound} aves${vientoAviso}`,
          kind: perfect ? 'perfect' : 'success',
          key: roundBannerKeyRef.current,
        });
      } else if (actual.lives < prev.lives) {
        // Vida perdida (incluye el paso a game over, que siempre resta una vida).
        playFailSound(isMuted);
        if (actual.status === 'playing') {
          roundBannerKeyRef.current += 1;
          setRoundBanner({
            text: `¡Ronda fallida! ${prev.hitsInRound}/${prev.ducksInRound} aves −1 ♥`,
            kind: 'fail',
            key: roundBannerKeyRef.current,
          });
        }
      }
      // Metas del reto de hoy: se registran en vivo (con su fecha-hora, una
      // sola vez) y se avisan en partida cuando se cumplen por primera vez.
      if (actual.status === 'playing' && actual.daily && actual.seed != null) {
        evaluarMetasPartida();
        const claveHoy = claveHoyLima();
        if (semillaDeClave(claveHoy) === actual.seed) {
          const claveMarcas = `${actual.hits}|${actual.score}|${actual.round}|${actual.goldenHits}`;
          if (claveMarcas !== ultimasMarcasRetoRef.current) {
            ultimasMarcasRetoRef.current = claveMarcas;
            const avance = registrarAvanceDia(claveHoy, actual.difficulty, {
              ronda: actual.round,
              cacerias: actual.hits,
              puntuacion: actual.score,
              doradas: actual.goldenHits,
            });
            // El estado guardado se refleja siempre (marcas del día al día,
            // aunque en este tick no se estrenara ninguna meta).
            setProgression(avance.state);
            if (avance.nuevasMetas.length > 0) {
              const objetivos = objetivosMetasDia(actual.difficulty);
              const etiquetas: Record<MetaDiaId, string> = {
                ronda: `Llegar a la ronda ${objetivos.ronda}`,
                cacerias: `Cazar ${objetivos.cacerias} aves`,
                puntos: `Lograr ${objetivos.puntos} pts`,
              };
              roundBannerKeyRef.current += 1;
              setRoundBanner({
                text: `🏅 ¡Meta cumplida! ${avance.nuevasMetas.map((id) => etiquetas[id]).join(' · ')}${avance.monedasGanadas > 0 ? ` · +🪙${avance.monedasGanadas}` : ''}`,
                kind: 'success',
                key: roundBannerKeyRef.current,
              });
              playRoundClearSound(isMuted);
              vibrar([60, 40, 60]);
            }
          }
        }
      }
      if (prev.status === 'playing' && actual.status === 'gameover') {
        const resultado = saveHighscore(actual.score, actual.round);
        setHighscore(resultado.highscore);
        setIsNewRecord(resultado.isRecord);
        // Clave del reto diario (días en America/Lima) para ligarlo a las
        // metas del día: se busca entre los últimos 30 días de Lima.
        const retoClave = ((): string | null => {
          if (!actual.daily) return null;
          const hoy = claveHoyLima();
          for (let i = 0; i < 30; i++) {
            const clave = desplazarClave(hoy, -i);
            if (semillaDeClave(clave) === actual.seed) return clave;
          }
          return null;
        })();
        const resultadoProgreso = recordRun({
          hunts: actual.hits,
          goldenHunts: actual.goldenHits,
          score: actual.score,
          round: actual.round,
          perfectRounds: actual.perfectRounds,
          dogHits: actual.dogHits,
          protectedHits: actual.protectedHits,
          bestStreak: actual.bestStreak,
          daily: actual.daily,
          retoClave,
        });
        setProgression(resultadoProgreso.state);
        setNewlyUnlocked(resultadoProgreso.newlyUnlocked);
        // Ranking online: si las marcas finales cierran la tercera meta en
        // este mismo tick, el tiempo se congela ahora; luego se envía.
        evaluarMetasPartida();
        intentarEnviarRanking(actual);
      }
    }
    prevGameStateRef.current = actual;
  }, [gameState, isMuted, intentarEnviarRanking]);

  // Música de fondo: suena durante la partida (sin pausa ni mute) y la
  // intensidad/tempo crecen con la ronda (`musicParamsForRound` en sound.ts).
  useEffect(() => {
    const activa = gameState.status === 'playing' && !isPaused && !isAutoPaused && !isMuted;
    setBackgroundMusic(activa, gameState.round);
  }, [gameState.status, gameState.round, isMuted, isPaused, isAutoPaused]);
  // Música del menú: DEBE declararse después del efecto de partida para
  // ejecutarse el último en welcome (el de partida la para al no estar
  // jugando). Al salir de welcome no para nada: la partida toma el relevo.
  useEffect(() => {
    if (phase !== 'welcome') return;
    setBackgroundMusic(welcomeMusic && !isMuted, 1);
  }, [phase, welcomeMusic, isMuted]);
  useEffect(() => () => stopBackgroundMusic(), []);

  // El banner de ronda se apaga solo tras su animación.
  useEffect(() => {
    if (!roundBanner) {
      return;
    }
    const temporizador = window.setTimeout(() => setRoundBanner(null), 1800);
    return () => window.clearTimeout(temporizador);
  }, [roundBanner]);

  // Ranking online (Fase 2): acumula el tiempo ACTIVo de juego; las pausas
  // (manual, automática sin mano o ajustes abiertos) no cuentan.
  useEffect(() => {
    if (
      phase !== 'playing' ||
      gameState.status !== 'playing' ||
      isPaused ||
      isAutoPaused ||
      showSettings
    ) {
      return;
    }
    const intervalo = window.setInterval(() => {
      tiempoActivoMsRef.current += 100;
    }, 100);
    return () => window.clearInterval(intervalo);
  }, [phase, gameState.status, isPaused, isAutoPaused, showSettings]);

  // Loop del motor: delta-time en segundos; parado si hay pausa, ajustes abiertos o no se juega.
  const isGameRunning =
    (phase === 'playing' || phase === 'practice') &&
    gameState.status === 'playing' &&
    !isPaused &&
    !showSettings;
  useGameLoop(
    (deltaTime) => dispatch({ type: 'TICK', deltaTime, now: performance.now() }),
    isGameRunning,
  );

  // Tecla S global: abre/cierra el panel de ajustes (también en el inicio).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key.toLowerCase() === 's') {
        setShowSettings((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Teclas en el escenario: D = debug de landmarks, G = debug 3D, P = pausa/reanudar, M = mute.
  useEffect(() => {
    if (phase !== 'playing' && phase !== 'practice') {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const tecla = e.key.toLowerCase();
      if (tecla === 'd') {
        setShowDebug((v) => !v);
      } else if (tecla === 'g') {
        setShowWorldDebug((v) => !v);
      } else if (tecla === 'p') {
        setIsPaused((v) => !v);
      } else if (tecla === 'm') {
        updateSettings({ muted: !settingsRef.current.muted });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, updateSettings]);

  const handlePlay = useCallback(async () => {
    precargarAudio(); // dentro del gesto del usuario (política de autoplay)
    if (isPointerMode) {
      beginGame();
      return;
    }
    const ok = await start();
    if (ok) {
      pendingSeedRef.current = { seed: null, daily: false, versus: false, dificultad: null };
      lastHandSeenRef.current = performance.now();
      afterCalibrationRef.current = 'playing';
      calibrationStartRef.current = 0;
      calibrationSamplesRef.current = [];
      setCalibrationProgress(0);
      setPhase('calibration');
    } else {
      // Sin cámara disponible: jugar con ratón/táctil en vez de no hacer nada.
      updateSettings({ controlMode: 'puntero' });
      beginGame();
    }
  }, [start, isPointerMode, beginGame, updateSettings]);

  // Partida con semilla (reto diario o código compartido): calibra igual que
  // la normal y aplica la semilla al empezar (startAfterCalibration).
  const beginSeededPlay = useCallback(
    async (seed: number, daily: boolean, versus = false) => {
      precargarAudio();
      // Cada reto (diario o por código) trae su propia dificultad, derivada
      // de su semilla: así no son todos iguales y ambos jugadores coinciden.
      const dificultad = varianteReto(seed).dificultad;
      if (isPointerMode) {
        beginGame(seed, daily, versus, dificultad);
        return;
      }
      const ok = await start();
      if (ok) {
        pendingSeedRef.current = { seed, daily, versus, dificultad };
        lastHandSeenRef.current = performance.now();
        afterCalibrationRef.current = 'playing';
        calibrationStartRef.current = 0;
        calibrationSamplesRef.current = [];
        setCalibrationProgress(0);
        setPhase('calibration');
      } else {
        // Sin cámara disponible: jugar el reto con ratón/táctil.
        updateSettings({ controlMode: 'puntero' });
        beginGame(seed, daily, versus, dificultad);
      }
    },
    [start, isPointerMode, beginGame, updateSettings],
  );
  const handleDailyPlay = useCallback(() => {
    void beginSeededPlay(semillaDelDia(new Date()), true);
  }, [beginSeededPlay]);
  const handleSeedPlay = useCallback(
    (seed: number, diaria = false) => {
      void beginSeededPlay(seed, diaria);
    },
    [beginSeededPlay],
  );
  const handleSetRetoActivo = useCallback((clave: string | null) => {
    setProgression(setRetoActivo(clave));
  }, []);

  // --- Modo versus 1vs1 a distancia: salas por código (PeerJS/WebRTC) ---
  const [showVersusLobby, setShowVersusLobby] = useState(false);
  const [versusActivo, setVersusActivo] = useState(false);
  const [rivalSnapshot, setRivalSnapshot] = useState<VersusSnapshot>(SNAPSHOT_VACIO);
  const [rematchRequested, setRematchRequested] = useState(false);
  const rivalSeqRef = useRef(-1);
  const rivalSnapshotRef = useRef<VersusSnapshot>(SNAPSHOT_VACIO);
  const scoreSeqRef = useRef(0);
  const versusActivoRef = useRef(false);
  useEffect(() => {
    versusActivoRef.current = versusActivo;
  }, [versusActivo]);

  const reiniciarEstadoVersus = useCallback(() => {
    rivalSeqRef.current = -1;
    scoreSeqRef.current = 0;
    rivalSnapshotRef.current = SNAPSHOT_VACIO;
    setRivalSnapshot(SNAPSHOT_VACIO);
    setRematchRequested(false);
    setVersusActivo(true);
  }, []);

  const versusMessageHandlerRef = useRef<(mensaje: VersusMessage) => void>(() => undefined);
  const versus = useVersus({
    onMessage: (mensaje) => versusMessageHandlerRef.current(mensaje),
  });
  const {
    status: versusStatus,
    role: versusRole,
    roomCode: versusRoomCode,
    error: versusError,
    peerLeft: versusPeerLeft,
    createRoom: createRoomVersus,
    joinRoom: joinRoomVersus,
    send: versusSend,
    close: versusClose,
  } = versus;

  // Manejador de mensajes del rival: se refresca en cada render para leer
  // siempre el rol y las refs más recientes (el canal puede recibir en cualquier momento).
  versusMessageHandlerRef.current = (mensaje) => {
    switch (mensaje.type) {
      case 'start':
        // El anfitrión arranca la partida: misma semilla, con cámara/calibración propia.
        reiniciarEstadoVersus();
        setShowVersusLobby(false);
        void beginSeededPlay(mensaje.seed, false, true);
        break;
      case 'rematch':
        // Revancha inmediata: la cámara y la calibración ya están listas.
        reiniciarEstadoVersus();
        setShowVersusLobby(false);
        beginGame(mensaje.seed, false, true);
        break;
      case 'score': {
        const aplicado = aplicarSnapshot(rivalSnapshotRef.current, rivalSeqRef.current, mensaje);
        if (aplicado) {
          rivalSeqRef.current = aplicado.seq;
          rivalSnapshotRef.current = aplicado.snapshot;
          setRivalSnapshot(aplicado.snapshot);
        }
        break;
      }
      case 'rematch-request':
        if (
          versusRole === 'host' &&
          versusActivoRef.current &&
          gameStateRef.current.status === 'gameover'
        ) {
          const seed = semillaVersus();
          versusSend({ type: 'rematch', seed });
          reiniciarEstadoVersus();
          beginGame(seed, false, true);
        }
        break;
      case 'leave':
        break;
    }
  };

  // El anfitrión pulsa «Empezar»: reparte la semilla al rival y entra a jugar.
  const handleVersusStart = useCallback(() => {
    const seed = semillaVersus();
    versusSend({ type: 'start', seed });
    reiniciarEstadoVersus();
    setShowVersusLobby(false);
    void beginSeededPlay(seed, false, true);
  }, [versusSend, reiniciarEstadoVersus, beginSeededPlay]);

  // Botón de revancha en la pantalla de fin de partida versus.
  const handleVersusRetry = useCallback(() => {
    if (versusRole === 'host') {
      const seed = semillaVersus();
      versusSend({ type: 'rematch', seed });
      reiniciarEstadoVersus();
      beginGame(seed, false, true);
    } else {
      versusSend({ type: 'rematch-request' });
      setRematchRequested(true);
    }
  }, [versusRole, versusSend, reiniciarEstadoVersus, beginGame]);

  // Sincroniza mi marcador con el rival en cada cambio visible (seq creciente).
  useEffect(() => {
    if (!versusActivo || phase !== 'playing') {
      return;
    }
    scoreSeqRef.current += 1;
    versusSend({
      type: 'score',
      seq: scoreSeqRef.current,
      score: gameState.score,
      round: gameState.round,
      hits: gameState.hits,
      finished: gameState.status === 'gameover',
    });
  }, [
    versusActivo,
    phase,
    gameState.score,
    gameState.round,
    gameState.hits,
    gameState.status,
    versusSend,
  ]);

  // Chip del rival para el HUD (memoizado por sus campos visibles).
  const rivalHud = useMemo<VersusRivalHud | null>(() => {
    if (!versusActivo) {
      return null;
    }
    const base = rivalHudDesdeSnapshot(rivalSnapshot);
    return base ? { ...base, desconectado: versusPeerLeft } : null;
  }, [versusActivo, rivalSnapshot, versusPeerLeft]);

  // Práctica (Fase 6C): pide cámara y entra directo, sin pasar por calibración.
  const handlePractice = useCallback(async () => {
    precargarAudio();
    if (isPointerMode) {
      beginPractice();
      return;
    }
    const ok = await start();
    if (ok) {
      beginPractice();
    } else {
      // Sin cámara disponible: practicar con ratón/táctil.
      updateSettings({ controlMode: 'puntero' });
      beginPractice();
    }
  }, [start, beginPractice, isPointerMode, updateSettings]);

  // Recalibrar desde el panel (solo con la cámara activa, en partida o práctica).
  const handleRecalibrate = useCallback(() => {
    setShowSettings(false);
    if (phase !== 'playing' && phase !== 'practice') {
      return;
    }
    setIsPaused(false);
    setIsAutoPaused(false);
    afterCalibrationRef.current = phase;
    calibrationStartRef.current = 0;
    calibrationSamplesRef.current = [];
    setCalibrationProgress(0);
    setPhase('calibration');
  }, [phase]);

  const handleStopCamera = useCallback(() => {
    // Ranking online: si ya completó las 3 metas, el tiempo se envía
    // también al abandonar (no hace falta terminar la partida).
    intentarEnviarRanking(gameStateRef.current);
    if (versusActivoRef.current) {
      versusSend({ type: 'leave' });
      versusClose();
      setVersusActivo(false);
      setShowVersusLobby(false);
    }
    stop();
    dispatch({ type: 'RESET' });
    // Refresca el progreso desde storage: las metas guardadas en vivo durante
    // la partida deben verse al volver a la pantalla de inicio.
    setProgression(loadProgression());
    setShowSettings(false);
    setIsPaused(false);
    setIsAutoPaused(false);
    setHighlightEntryKey(null);
    setCalibrationProgress(0);
    calibrationStartRef.current = 0;
    setPhase('welcome');
  }, [stop, versusSend, versusClose, intentarEnviarRanking]);

  const handleTogglePause = useCallback(() => {
    if (isPaused) {
      // Al reanudar damos 3 s de margen para volver a mostrar la mano.
      lastHandSeenRef.current = performance.now();
      setIsAutoPaused(false);
    }
    setIsPaused((v) => !v);
  }, [isPaused]);

  const handleToggleMute = useCallback(() => {
    updateSettings({ muted: !settingsRef.current.muted });
  }, [updateSettings]);

  const handleDifficultyChange = useCallback((nueva: Difficulty) => {
    setDifficulty(nueva);
    try {
      window.localStorage.setItem(DIFFICULTY_STORAGE_KEY, nueva);
    } catch {
      // Sin persistencia disponible: la dificultad solo vive en memoria.
    }
  }, []);

  const handleSaveScore = useCallback((name: string) => {
    const estado = gameStateRef.current;
    const resultado = addLeaderboardEntry(name, estado.score, estado.round);
    setLeaderboard(resultado.entries);
    setHighlightEntryKey(
      `${resultado.entry.name}|${resultado.entry.score}|${resultado.entry.date}`,
    );
    // El mismo nombre vale para el ranking online (si está configurado).
    setRankingNombre(guardarNombreRanking(resultado.entry.name));
  }, []);

  // HUD memoizado (Fase 8): solo cambia cuando cambian sus valores visibles
  // (el tiempo se redondea a segundos enteros para no repintar cada tick).
  const patosEnEscena = gameState.ducks.filter(
    (d) => d.state === 'flying' || d.state === 'escaping',
  ).length;
  const segundosRestantes = Math.ceil(gameState.roundTimeRemaining);
  const hud = useMemo<HudState>(
    () => ({
      puntuacion: gameState.score,
      ronda: gameState.round,
      vidas: gameState.lives,
      municion: gameState.ammoPerRound,
      patosRestantes: gameState.ducksToSpawnRemaining + patosEnEscena,
      tiempoRestante: segundosRestantes,
      sinTiempo: gameState.practice,
      disparosRonda: gameState.shotsInRound,
      aciertosRonda: gameState.hitsInRound,
      aciertosNecesarios: gameState.requiredHits,
      racha: gameState.streak,
      viento: gameState.wind,
    }),
    [
      gameState.score,
      gameState.round,
      gameState.lives,
      gameState.ammoPerRound,
      gameState.ducksToSpawnRemaining,
      patosEnEscena,
      segundosRestantes,
      gameState.practice,
      gameState.shotsInRound,
      gameState.hitsInRound,
      gameState.requiredHits,
      gameState.streak,
      gameState.wind,
    ],
  );

  const openSettings = () => setShowSettings(true);
  // Comprar una mira con monedas (Fase 3): si la compra sale, queda puesta.
  const handleBuyReticleSkin = useCallback(
    (id: ReticleSkinId) => {
      const resultado = comprarMira(id);
      setProgression(resultado.state);
      if (resultado.comprada) {
        updateSettings({ reticleSkin: id });
      }
    },
    [updateSettings],
  );
  // Comprar cualquier ítem de la tienda (Fase 4): si es una mira, queda puesta.
  const handleComprarItem = useCallback(
    (id: string) => {
      const resultado = comprarItem(id);
      setProgression(resultado.state);
      if (resultado.comprada && obtenerItemTienda(id)?.tipo === 'mira') {
        updateSettings({ reticleSkin: id as ReticleSkinId });
      }
    },
    [updateSettings],
  );
  // Equipar ropa/efecto/mascota comprados (Fase 4); la validación vive en equiparItem.
  const handleEquiparItem = useCallback((tipo: TipoEquipable, id: string | null) => {
    const resultado = equiparItem(tipo, id);
    setProgression(resultado.state);
  }, []);
  // Equipar una mira ya propia desde la tienda (la selección vive en ajustes).
  const handleEquiparMira = useCallback(
    (id: ReticleSkinId) => {
      if (esItemPropio(progression, id)) {
        updateSettings({ reticleSkin: id });
      }
    },
    [progression, updateSettings],
  );
  const settingsPanel = showSettings ? (
    <SettingsPanel
      settings={settings}
      onChange={updateSettings}
      onClose={() => setShowSettings(false)}
      monedas={progression.monedas ?? 0}
      mirasCompradas={progression.mirasCompradas ?? []}
      onBuyReticleSkin={handleBuyReticleSkin}
      tiendaCompradas={progression.tiendaCompradas ?? []}
      ropaPerro={ropaPerroEfectiva}
      efectoDisparo={efectoDisparoEfectivo}
      mascota={mascotaEfectiva}
      onEquiparItem={handleEquiparItem}
      onRecalibrate={
        (phase === 'playing' || phase === 'practice') && !isPointerMode
          ? handleRecalibrate
          : undefined
      }
      unlockedAchievements={unlockedAchievementIds}
    />
  ) : null;

  if (phase === 'playing' || phase === 'practice') {
    if (phase === 'playing' && gameState.status === 'gameover') {
      return (
        <>
          <GameOverScreen
            puntuacion={gameState.score}
            ronda={gameState.round}
            aciertos={gameState.hits}
            fallos={gameState.misses}
            highscore={highscore}
            isRecord={isNewRecord}
            leaderboard={leaderboard}
            canSaveScore={entraEnLeaderboard(gameState.score, leaderboard)}
            highlightKey={highlightEntryKey}
            seedCode={gameState.seed !== null ? codigoSemilla(gameState.seed) : null}
            nuevosLogros={newlyUnlocked}
            versus={
              versusActivo
                ? { rival: rivalSnapshot, peerLeft: versusPeerLeft, revanchaSolicitada: rematchRequested }
                : null
            }
            onRematch={versusActivo ? handleVersusRetry : undefined}
            onSaveScore={handleSaveScore}
            onRetry={() => beginGame(gameState.seed, gameState.daily, gameState.versus, gameState.difficulty)}
            onHome={handleStopCamera}
          />
          {settingsPanel}
        </>
      );
    }
    return (
      <>
        <GameStage
          videoRef={videoRef}
          setVideoRef={setVideoRef}
          hud={hud}
          isCameraReady={isReady}
          onStopCamera={handleStopCamera}
          handLandmarks={handTracking.landmarks}
          showDebug={showDebug}
          onToggleDebug={() => setShowDebug((v) => !v)}
          detectionFps={handTracking.fps}
          detectionDelegate={handTracking.delegate}
          isHandModelLoaded={handTracking.isLoaded}
          handTrackingError={handTracking.error}
          pistolAimPoint={pistol.aimPoint}
          isPistolGesture={pistol.isPistol}
          isArmed={pistol.isArmed}
          shotFlashAt={pistol.onShoot?.timestamp ?? 0}
          fingerExtensions={pistol.fingerExtensions}
          recoilVelocity={pistol.velocity}
          lastRecoilSignal={pistol.lastRecoilSignal}
          shotCount={gameState.hits + gameState.misses}
          ammo={gameState.ammoPerRound}
          ducks={gameState.ducks}
          dog={gameState.dog}
          bullets={gameState.bullets}
          showWorldDebug={showWorldDebug}
          effects={gameState.effects}
          roundBanner={roundBanner}
          isPaused={isPaused}
          isAutoPaused={isAutoPaused}
          onTogglePause={handleTogglePause}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          onOpenSettings={openSettings}
          practice={phase === 'practice'}
          reticleSkin={effectiveReticleSkin}
          dogSkin={effectiveDogSkin}
          ropaPerro={ropaPerroEfectiva}
          mascota={mascotaEfectiva}
          efectoDisparo={efectoDisparoEfectivo}
          pointerMode={isPointerMode}
          onPointerShoot={handlePointerShoot}
          settingsOpen={showSettings}
          wind={gameState.wind}
          rivalHud={rivalHud}
        />
        {settingsPanel}
      </>
    );
  }

  if (phase === 'gameover') {
    return (
      <>
        <GameOverScreen
          puntuacion={gameState.score}
          ronda={gameState.round}
          aciertos={gameState.hits}
          fallos={gameState.misses}
          highscore={highscore}
          isRecord={isNewRecord}
          leaderboard={leaderboard}
          canSaveScore={entraEnLeaderboard(gameState.score, leaderboard)}
          highlightKey={highlightEntryKey}
          versus={
            versusActivo
              ? { rival: rivalSnapshot, peerLeft: versusPeerLeft, revanchaSolicitada: rematchRequested }
              : null
          }
          onRematch={versusActivo ? handleVersusRetry : undefined}
          onSaveScore={handleSaveScore}
          onRetry={() => beginGame(gameState.seed, gameState.daily, gameState.versus, gameState.difficulty)}
          onHome={handleStopCamera}
        />
        {settingsPanel}
      </>
    );
  }

  if (phase === 'calibration') {
    return (
      <>
        <CalibrationScreen
          setVideoRef={setVideoRef}
          isModelLoaded={handTracking.isLoaded}
          trackingError={handTracking.error}
          isPistol={pistol.isPistol}
          isArmed={pistol.isArmed}
          progress={calibrationProgress}
          onSkip={() => {
            finishCalibration();
            startAfterCalibration();
          }}
          onBack={handleStopCamera}
        />
        {settingsPanel}
      </>
    );
  }

  return (
    <>
      <WelcomeScreen
        onPlay={handlePlay}
        onPractice={handlePractice}
        onOpenSettings={openSettings}
        onOpenVersus={() => setShowVersusLobby(true)}
        isRequesting={isRequesting}
        error={error}
        highscore={highscore}
        difficulty={difficulty}
        onDifficultyChange={handleDifficultyChange}
        leaderboard={leaderboard}
        onDaily={handleDailyPlay}
        onSeedPlay={handleSeedPlay}
        codigoDiario={codigoSemilla(semillaDelDia(new Date()))}
        logrosDesbloqueados={unlockedAchievementIds}
        retosCompletados={progression.retosCompletados}
        retosProgreso={progression.retosProgreso ?? {}}
        retoActivoClave={progression.retoActivoClave ?? null}
        onSetRetoActivo={handleSetRetoActivo}
        rankingNombre={rankingNombre}
        monedas={progression.monedas ?? 0}
        movimientos={progression.movimientos ?? []}
        tiendaCompradas={progression.tiendaCompradas ?? []}
        ropaPerro={ropaPerroEfectiva}
        efectoDisparo={efectoDisparoEfectivo}
        mascota={mascotaEfectiva}
        reticleSkin={effectiveReticleSkin}
        dogSkin={effectiveDogSkin}
        onComprarItem={handleComprarItem}
        onEquiparItem={handleEquiparItem}
        onEquiparMira={handleEquiparMira}
        onRankingNombreChange={(nombre) => setRankingNombre(guardarNombreRanking(nombre))}
        statsProgreso={progression.stats}
        controlMode={settings.controlMode}
        onControlModeChange={(mode) => updateSettings({ controlMode: mode })}
        musicOn={welcomeMusic}
        onToggleMusic={() => {
          precargarAudio(); // dentro del gesto (política anti-autoplay)
          setWelcomeMusic((v) => !v);
        }}
      />
      {showVersusLobby && (
        <VersusLobby
          status={versusStatus}
          role={versusRole}
          roomCode={versusRoomCode}
          error={versusError}
          onCreate={() => void createRoomVersus()}
          onJoin={(codigo) => void joinRoomVersus(codigo)}
          onStart={handleVersusStart}
          onCancel={() => {
            versusClose();
            setShowVersusLobby(false);
          }}
        />
      )}
      {settingsPanel}
    </>
  );
}
