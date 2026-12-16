export {
  createDuck,
  duckContainsPoint,
  duck3DOf,
  updateDuck,
  DUCK_BOUNDS,
  FALLEN_Y,
  HORIZON_Y,
  GOLDEN_SPEED_MULTIPLIER,
  GOLDEN_SCORE_MULTIPLIER,
} from './duck';
export type { Duck, DuckSpawnSide, DuckState } from './duck';
export {
  createDog,
  createRetrievingDog,
  dogContainsPoint,
  updateDog,
  DOG_PENALTY,
  DOG_RETRIEVE_QUEUE_SHOW_MS,
  DOG_RETRIEVE_SHOW_MS,
  DOG_Y,
  enqueueRetrieval,
} from './dog';
export type { Dog, DogState } from './dog';
export {
  gameReducer,
  initialGameState,
  ROUND_TIME_SECONDS,
  STARTING_LIVES,
  ducksForRound,
  simultaneousForRound,
  requiredHitsForRound,
  ammoForRound,
  roundTimeForDifficulty,
  goldenChanceFor,
  speedMultiplierForRound,
} from './gameState';
export type { Difficulty, GameAction, GameState, GameStatus, HitEffect } from './gameState';
export {
  createBullet,
  findBulletHit,
  planeCrossing,
  segmentSphereT,
  stepBullet,
} from './projectiles';
export type { Bullet } from './projectiles';
export {
  duckSphere,
  pointAtZOnRay,
  project,
  rayFromScreen,
  scaleAtZ,
  screenToWorldAtZ,
  WORLD,
} from './world3d';
export type { Duck3D, ScreenPoint, Sphere3D, Vec3 } from './world3d';
export {
  DIFFICULTY_CONFIG,
  GAME_CONFIG,
  getGoldenChanceMultiplier,
  getProtectedPenalty,
  isHuntableSpecies,
  pickSpecies,
  setGoldenChanceMultiplier,
  setProtectedPenalty,
  setSpeciesMultipliers,
  SPECIES_NAMES,
  SPECIES_RULES,
  SPECIES_SPAWN_WEIGHTS,
} from './config.ts';
export type { DifficultyParams, Species } from './config.ts';
export {
  codigoSemilla,
  claveFecha,
  claveFechaLima,
  claveHoyLima,
  decodificarSemilla,
  desplazarClave,
  fechaDeClave,
  hashTexto,
  medianocheLima,
  msHastaProximoReto,
  normalizeSeed,
  semillaDeClave,
  semillaDelDia,
  siguienteAleatorio,
} from './seed';
export type { RandomFn } from './seed';
export {
  ACHIEVEMENTS,
  comprarMira,
  checkAchievements,
  esMiraPropia,
  loadProgression,
  logrosDelDia,
  MONEDAS_EXTRA_TODAS,
  MONEDAS_POR_META,
  objetivosMetasDia,
  PRECIO_MIRAS,
  rachaRetosHoy,
  recordRun,
  registrarAvanceDia,
  retoCompletoEn,
  saveProgression,
  sanitizeProgression,
  setRetoActivo,
} from './achievements';
export type {
  AchievementDef,
  AchievementId,
  AvanceDiaResult,
  ComprarMiraResult,
  LogroDiaObjetivo,
  MarcasDia,
  MetaDiaId,
  MetasDiaCumplidas,
  ProgressionState,
  ProgressionStats,
  RetoDiaProgreso,
  RunResult,
} from './achievements';
export {
  compararRanking,
  construirEnvioRanking,
  formatearTiempo,
  mejorPorJugador,
  ordenarRanking,
  RANKING_MAX_PUNTOS_POR_SEGUNDO,
  RANKING_NOMBRE_MAX,
  RANKING_TIEMPO_MAX_MS,
  RANKING_TIEMPO_MIN_MS,
  RANKING_TOP,
  validarEnvioRanking,
} from './ranking';
export type {
  DatosEnvioRanking,
  DificultadReto,
  EntradaRanking,
  EnvioRanking,
  ResultadoValidacionRanking,
} from './ranking';
export {
  DOG_SKIN_IDS,
  DOG_SKINS,
  RETICLE_SKIN_IDS,
  RETICLE_SKINS,
  isDogSkinUnlocked,
} from './skins';
export type { DogSkin, DogSkinId, ReticleSkin, ReticleSkinId } from './skins';
export { loadHighscore, saveHighscore } from './highscore';
export type { Highscore } from './highscore';
export {
  loadLeaderboard,
  addLeaderboardEntry,
  entraEnLeaderboard,
  LEADERBOARD_MAX,
} from './leaderboard';
export type { LeaderboardEntry } from './leaderboard';
export {
  drawBullets,
  drawDog,
  drawDucks,
  drawForegroundGrass,
  drawHitEffects,
  drawScene3D,
  drawWorldDebug,
  NES_PALETTE,
} from './render';
export {
  musicParamsForRound,
  playCatchSound,
  playDogBarkSound,
  playDogHurtSound,
  playDogSniffSound,
  playDogYelpSound,
  playEscapeSound,
  playFailSound,
  playHitSound,
  playProtectedSound,
  playRoundClearSound,
  playShootSound,
  setBackgroundMusic,
  stopBackgroundMusic,
} from './sound';
