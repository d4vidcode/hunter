// Visión por computadora (MediaPipe Hands se integra desde hooks/useHandTracking).
export {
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
  FingerExtensions,
  PistolDetection,
  RecoilConfig,
  RecoilEvent,
  RecoilSample,
  RecoilSignal,
  Velocity,
} from './pistolDetector';
