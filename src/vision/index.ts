// Visión por computadora (MediaPipe Hands se integra desde hooks/useHandTracking).
export {
  LandmarkFilter,
  LANDMARK_FILTER_CONFIG,
} from './landmarkFilter';
export type {
  LandmarkFilterConfig,
  LandmarkFilterResult,
  LandmarkFilterState,
  LandmarkPoint,
} from './landmarkFilter';
export {
  AimSmoother,
  AIM_SMOOTHER_CONFIG,
  detectPistolGesture,
  isFingerExtended,
  mergeRecoilConfig,
  PISTOL_ENTER_CONFIDENCE,
  PISTOL_EXIT_CONFIDENCE,
  RECOIL_CONFIG,
  RecoilDetector,
} from './pistolDetector';
export type {
  AimPoint,
  AimSmootherConfig,
  FingerExtensions,
  PistolDetection,
  RecoilConfig,
  RecoilEvent,
  RecoilSample,
  RecoilSignal,
  Velocity,
} from './pistolDetector';
