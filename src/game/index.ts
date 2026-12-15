export {
  createDuck,
  duckContainsPoint,
  duck3DOf,
  updateDuck,
  DUCK_BOUNDS,
  HORIZON_Y,
  GOLDEN_SPEED_MULTIPLIER,
  GOLDEN_SCORE_MULTIPLIER,
} from './duck';
export type { Duck, DuckSpawnSide, DuckState } from './duck';
export { createDog, dogContainsPoint, updateDog, DOG_PENALTY, DOG_Y } from './dog';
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
  playEscapeSound,
  playFailSound,
  playHitSound,
  playProtectedSound,
  playRoundClearSound,
  playShootSound,
  playDogLaughSound,
} from './sound';
