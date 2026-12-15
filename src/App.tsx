import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  CalibrationScreen,
  GameOverScreen,
  GameStage,
  SettingsPanel,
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
  playDogLaughSound,
  playEscapeSound,
  playFailSound,
  playHitSound,
  playProtectedSound,
  playRoundClearSound,
  playShootSound,
  precargarAudio,
  setMasterVolume,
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
import { usePistolTrigger } from './hooks/usePistolTrigger';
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
  const recoilConfig = useMemo(
    () => effectiveRecoilConfig(settings.recoilSensitivity, settings.thumbReliable),
    [settings.recoilSensitivity, settings.thumbReliable],
  );
  const [highscore, setHighscore] = useState<Highscore>(() => loadHighscore());
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() => loadLeaderboard());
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

  const { videoRef, setVideoRef, isReady, isRequesting, error, start, stop } = useCamera();
  const handTracking = useHandTracking(videoRef, {
    enabled: phase === 'playing' || phase === 'practice' || phase === 'calibration',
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

  const pistol = usePistolTrigger(videoRef, handTracking.landmarks, {
    onShoot: (event) => handleShoot(event),
    enabled: (phase === 'playing' || phase === 'practice') && !isPaused && !showSettings,
    recoilConfig,
    mirror: !settings.leftHanded,
  });

  // Empieza (o reinicia) la partida: limpia pausas/banner y da margen de tracking.
  const beginGame = useCallback(() => {
    setIsPaused(false);
    setIsAutoPaused(false);
    setIsNewRecord(false);
    setRoundBanner(null);
    setHighlightEntryKey(null);
    lastHandSeenRef.current = performance.now();
    dispatch({ type: 'START_GAME', difficulty });
    setPhase('playing');
  }, [difficulty]);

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
      });
    }
    calibrationSamplesRef.current = [];
  }, [updateSettings]);
  const startAfterCalibration = useCallback(() => {
    if (afterCalibrationRef.current === 'practice') {
      beginPractice();
    } else {
      beginGame();
    }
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

  // Pausa automática suave: 3 s sin mano en juego pausan la partida.
  useEffect(() => {
    const intervalo = window.setInterval(() => {
      if (phase !== 'playing' || gameState.status !== 'playing' || isPausedRef.current) {
        return;
      }
      if (performance.now() - lastHandSeenRef.current > 3000) {
        setIsPaused(true);
        setIsAutoPaused(true);
      }
    }, 250);
    return () => window.clearInterval(intervalo);
  }, [phase, gameState.status]);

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
  useEffect(() => {
    const prev = prevGameStateRef.current;
    const actual = gameState;
    if (prev.status === 'playing') {
      if (actual.hits > prev.hits) {
        playHitSound(isMuted);
        vibrar(50);
      }
      const perroAlcanzado = prev.dog?.state === 'walking' && actual.dog?.state === 'laughing';
      if (perroAlcanzado) {
        // El impacto al perro risueño ya lo resolvió la bala en el motor.
        playDogLaughSound(isMuted);
        vibrar([70, 40, 70]);
      }
      // Impacto a una protegida: efecto negativo nuevo que no es el del perro.
      const ultimoIdEfectoPrev = prev.effects.reduce((max, e) => Math.max(max, e.id), -1);
      const impactoProtegida = actual.effects.some((e) => e.id > ultimoIdEfectoPrev && e.score < 0);
      if (impactoProtegida && !perroAlcanzado) {
        playProtectedSound(isMuted);
        vibrar(70);
      }
      if (actual.escapedInRound > prev.escapedInRound) {
        playEscapeSound(isMuted);
      }
      if (actual.round > prev.round) {
        playRoundClearSound(isMuted);
        const perfect = prev.ducksInRound > 0 && prev.hitsInRound >= prev.ducksInRound;
        roundBannerKeyRef.current += 1;
        setRoundBanner({
          text: perfect
            ? '¡PERFECT! 🦆'
            : `¡Ronda ${actual.round}! ${prev.hitsInRound}/${prev.ducksInRound} aves`,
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
      }
    }
    prevGameStateRef.current = actual;
  }, [gameState, isMuted]);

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
    const ok = await start();
    if (ok) {
      lastHandSeenRef.current = performance.now();
      afterCalibrationRef.current = 'playing';
      calibrationStartRef.current = 0;
      calibrationSamplesRef.current = [];
      setCalibrationProgress(0);
      setPhase('calibration');
    }
  }, [start]);

  // Práctica (Fase 6C): pide cámara y entra directo, sin pasar por calibración.
  const handlePractice = useCallback(async () => {
    precargarAudio();
    const ok = await start();
    if (ok) {
      beginPractice();
    }
  }, [start, beginPractice]);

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
    stop();
    dispatch({ type: 'RESET' });
    setShowSettings(false);
    setIsPaused(false);
    setIsAutoPaused(false);
    setHighlightEntryKey(null);
    setCalibrationProgress(0);
    calibrationStartRef.current = 0;
    setPhase('welcome');
  }, [stop]);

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
    ],
  );

  const calibrationSummary =
    settings.calibratedAt === null
      ? null
      : `🎚 Calibración guardada · sensibilidad ×${settings.recoilSensitivity.toFixed(2)} · ${settings.thumbReliable ? 'pulgar fiable' : 'gatillo por proximidad al índice'}`;
  const openSettings = () => setShowSettings(true);
  const settingsPanel = showSettings ? (
    <SettingsPanel
      settings={settings}
      onChange={updateSettings}
      onClose={() => setShowSettings(false)}
      onRecalibrate={phase === 'playing' || phase === 'practice' ? handleRecalibrate : undefined}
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
            onSaveScore={handleSaveScore}
            onRetry={beginGame}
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
          onSaveScore={handleSaveScore}
          onRetry={beginGame}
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
      />
      {settingsPanel}
    </>
  );
}
