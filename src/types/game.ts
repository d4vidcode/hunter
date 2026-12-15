/** Fases de la partida mostradas como pantalla principal. */
export type GamePhase = 'welcome' | 'calibration' | 'playing' | 'practice' | 'gameover';

/** Estado mínimo del HUD (Fase 6: puntuación, ronda, vidas, balas y patos). */
export interface HudState {
  puntuacion: number;
  ronda: number;
  vidas: number;
  /** Balas restantes en la ronda. */
  municion: number;
  /** Patos restantes en la ronda (por spawnear + en escena). */
  patosRestantes: number;
  /** Segundos restantes de la ronda. */
  tiempoRestante: number;
  /** Modo práctica: sin límite de tiempo (el HUD muestra ∞). */
  sinTiempo?: boolean;
  /** Disparos efectuados en la ronda (panel inferior SHOT). */
  disparosRonda: number;
  /** Aciertos de pato en la ronda (panel inferior HIT). */
  aciertosRonda: number;
  /** Aciertos mínimos para superar la ronda (panel inferior HIT, denominador). */
  aciertosNecesarios: number;
  /** Racha de aciertos seguidos (combo); el HUD la muestra desde 2. */
  racha: number;
  /** Viento de la ronda en unidades de pantalla/s (+ a la derecha). */
  viento: number;
}

/** Banner central de transición entre rondas (Fase 7). */
export type RoundBannerKind = 'success' | 'perfect' | 'fail';

export interface RoundBanner {
  text: string;
  kind: RoundBannerKind;
  /** Cambia en cada banner para relanzar la animación CSS. */
  key: number;
}
