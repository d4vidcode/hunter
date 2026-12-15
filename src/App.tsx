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
  loadProgression,
  recordRun,
  type AchievementId,
  type ProgressionState,
} from './game/achievements';
import { codigoSemilla, semillaDelDia } from './game/seed';
import {
  aplicarSnapshot,
  rivalHudDesdeSnapshot,
  semillaVersus,
  SNAPSHOT_VACIO,
  type VersusMessage,
  type VersusRivalHud,
  type VersusSnapshot,
} from './game/versus';
import { isDogSkinUnlocked, type DogSkinId } from './game/skins';
import {
  playCatchSound,
  playDogBarkSound,
  playDogLaughSound,
  playDogSniffSound,
  playDogYelpSound,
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
  const [highlightEntryKey, setHighlightEntryKey] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>(() => {
    try {
      return window.localStorage.getItem(DIFFICULTY_STORAGE_KEY) === 'hard' ? 'hard' : 'normal';
    } catch {
      return 'normal';
    }
  });
  const [isNewRecord, setIsNewRecord] = useState(false);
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
  const pendingSeedRef = useRef<{ seed: number | null; daily: boolean; versus: boolean }>({
    seed: null,
    daily: false,
    versus: false,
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
  });

  // Empieza (o reinicia) la partida: limpia pausas/banner y da margen de tracking.
  // Con semilla (reto diario/código compartido) la secuencia de apariciones es determinista.
  const beginGame = useCallback(
    (seed?: number | null, daily = false, versus = false) => {
      const semilla = typeof seed === 'number' ? seed : null;
      setIsPaused(false);
      setIsAutoPaused(false);
      setIsNewRecord(false);
      setNewlyUnlocked([]);
      setRoundBanner(null);
      setHighlightEntryKey(null);
      lastHandSeenRef.current = performance.now();
      dispatch({
        type: 'START_GAME',
        difficulty,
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
    dispatch({ type: 'START_GAME', difficulty, practice: true });
    setPhase('practice');
  }, [difficulty]);

  // Calibración (Fase 6C): recoge muestras mientras la pistola está detectada
  // y, al completarla, ajusta la sensibilidad al estilo del usuario.
  useEffect(() => {
    if (phase !== 'calibration' || !pistol.isPistol) {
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
    pendingSeedRef.current = { seed: null, daily: false, versus: false };
    beginGame(pendiente.seed, pendiente.daily, pendiente.versus);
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

  // Calibración (Fase 8): gesto pistola sostenido 2 s -> a jugar.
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
      const progreso = Math.min(1, (performance.now() - calibrationStartRef.current) / 2000);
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
  useEffect(() => {
    const prev = prevGameStateRef.current;
    const actual = gameState;
    if (prev.status === 'playing') {
      if (actual.hits > prev.hits) {
        playHitSound(isMuted, actual.streak);
        vibrar(50);
      }
      const perroAlcanzado = prev.dog?.state === 'walking' && actual.dog?.state === 'laughing';
      if (perroAlcanzado) {
        // El impacto al perro risueño ya lo resolvió la bala en el motor.
        playDogLaughSound(isMuted);
        vibrar([70, 40, 70]);
      }
      // Ladrido al aparecer paseando y al lanzarse a por un ave que cae.
      if (
        (!prev.dog && actual.dog?.state === 'walking') ||
        (prev.dog?.state === 'walking' && actual.dog?.state === 'retrieving')
      ) {
        playDogBarkSound(isMuted);
      }
      // Quejido al pasar de reírse a huir.
      if (prev.dog?.state === 'laughing' && actual.dog?.state === 'fleeing') {
        playDogYelpSound(isMuted);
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
      if (prev.status === 'playing' && actual.status === 'gameover') {
        const resultado = saveHighscore(actual.score, actual.round);
        setHighscore(resultado.highscore);
        setIsNewRecord(resultado.isRecord);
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
        });
        setProgression(resultadoProgreso.state);
        setNewlyUnlocked(resultadoProgreso.newlyUnlocked);
      }
    }
    prevGameStateRef.current = actual;
  }, [gameState, isMuted]);

  // Música de fondo: suena durante la partida (sin pausa ni mute) y la
  // intensidad/tempo crecen con la ronda (`musicParamsForRound` en sound.ts).
  useEffect(() => {
    const activa = gameState.status === 'playing' && !isPaused && !isAutoPaused && !isMuted;
    setBackgroundMusic(activa, gameState.round);
  }, [gameState.status, gameState.round, isMuted, isPaused, isAutoPaused]);
  useEffect(() => () => stopBackgroundMusic(), []);

  // El banner de ronda se apaga solo tras su animación.
  useEffect(() => {
    if (!roundBanner) {
      return;
    }
    const temporizador = window.setTimeout(() => setRoundBanner(null), 1800);
    return () => window.clearTimeout(temporizador);
  }, [roundBanner]);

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
      pendingSeedRef.current = { seed: null, daily: false, versus: false };
      lastHandSeenRef.current = performance.now();
      afterCalibrationRef.current = 'playing';
      calibrationStartRef.current = 0;
      calibrationSamplesRef.current = [];
      setCalibrationProgress(0);
      setPhase('calibration');
    }
  }, [start, isPointerMode, beginGame]);

  // Partida con semilla (reto diario o código compartido): calibra igual que
  // la normal y aplica la semilla al empezar (startAfterCalibration).
  const beginSeededPlay = useCallback(
    async (seed: number, daily: boolean, versus = false) => {
      precargarAudio();
      if (isPointerMode) {
        beginGame(seed, daily, versus);
        return;
      }
      const ok = await start();
      if (ok) {
        pendingSeedRef.current = { seed, daily, versus };
        lastHandSeenRef.current = performance.now();
        afterCalibrationRef.current = 'playing';
        calibrationStartRef.current = 0;
        calibrationSamplesRef.current = [];
        setCalibrationProgress(0);
        setPhase('calibration');
      }
    },
    [start, isPointerMode, beginGame],
  );
  const handleDailyPlay = useCallback(() => {
    void beginSeededPlay(semillaDelDia(new Date()), true);
  }, [beginSeededPlay]);
  const handleSeedPlay = useCallback(
    (seed: number) => {
      void beginSeededPlay(seed, false);
    },
    [beginSeededPlay],
  );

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
    }
  }, [start, beginPractice, isPointerMode]);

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
    if (versusActivoRef.current) {
      versusSend({ type: 'leave' });
      versusClose();
      setVersusActivo(false);
      setShowVersusLobby(false);
    }
    stop();
    dispatch({ type: 'RESET' });
    setShowSettings(false);
    setIsPaused(false);
    setIsAutoPaused(false);
    setHighlightEntryKey(null);
    setCalibrationProgress(0);
    calibrationStartRef.current = 0;
    setPhase('welcome');
  }, [stop, versusSend, versusClose]);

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

  const calibrationSummary =
    settings.calibratedAt === null
      ? null
      : `🎚 Calibración guardada · sensibilidad ×${settings.recoilSensitivity.toFixed(2)} · ${settings.thumbReliable ? 'pulgar fiable' : 'gatillo por proximidad al índice'}${settings.gatilloFar !== null ? ' · gatillo calibrado a tu mano' : ''}`;
  const openSettings = () => setShowSettings(true);
  const settingsPanel = showSettings ? (
    <SettingsPanel
      settings={settings}
      onChange={updateSettings}
      onClose={() => setShowSettings(false)}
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
            onRetry={() => beginGame(gameState.seed, gameState.daily)}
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
          detectionFps={handTracking.fps}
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
          reticleSkin={settings.reticleSkin}
          dogSkin={effectiveDogSkin}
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
          onRetry={() => beginGame(gameState.seed, gameState.daily)}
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
        calibrationSummary={calibrationSummary}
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
        controlMode={settings.controlMode}
        onControlModeChange={(mode) => updateSettings({ controlMode: mode })}
      />
      <button
        type="button"
        onClick={() => setShowVersusLobby(true)}
        className="font-pixel fixed right-4 bottom-4 z-40 cursor-pointer rounded-full bg-purple-600 px-5 py-3 text-sm font-black text-white shadow-lg ring-2 ring-white/40 transition hover:bg-purple-500 focus-visible:ring-4 focus-visible:ring-amber-200/90 focus-visible:outline-none"
      >
        ⚔️ 1 VS 1
      </button>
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
