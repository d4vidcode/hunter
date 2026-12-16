/**
 * Filtro predictivo de landmarks (alpha-beta con ganancia adaptativa) y
 * puente de dropouts para el tracking de la mano.
 *
 * Problema que resuelve: MediaPipe pierde la mano unos frames al girar la
 * muñeca en los bordes o con movimientos bruscos (recoil). Antes, cada
 * pérdida llegaba tal cual a la pistola: la mira se congelaba/saltaba y el
 * gesto «dejaba de reconocerse». Este filtro, sin estado de React ni DOM,
 * se puede testear en Node como el resto de `src/vision/`.
 *
 * - Con detección real: cada landmark lleva posición + velocidad (u/s).
 *   Se predice con la velocidad y se corrige con una fracción `alfa` del
 *   residuo; `alfa`/`beta` suben con la rapidez de la innovación (mano
 *   quieta → suaviza el jitter; gesto rápido —p. ej. el pulgar del gatillo—
 *   → sigue casi en crudo, sin retardo perceptible).
 * - Sin detección (dropout breve): se extrapola la POSICIÓN MEDIA de la
 *   mano (mediana de velocidades) con velocidad decreciente y desplazamiento
 *   total acotado, hasta `dropoutMs`. La pose NO se articula: al trasladar
 *   todos los landmarks igual, el ratio pulgar–índice se conserva y el
 *   puente no puede fabricar un gatillo que el usuario no hizo (además el
 *   hook del gatillo se inhibe en frames predichos). Pasado el puente se
 *   devuelve «perdido» y la siguiente detección reinicia el filtro.
 */

export interface LandmarkPoint {
  x: number;
  y: number;
  z?: number;
}

export interface LandmarkFilterConfig {
  /** Ms máximos de extrapolación tras la última detección real. */
  dropoutMs: number;
  /** Corrección mínima aplicada al residuo (mano quieta: anti-jitter). */
  alphaMin: number;
  /** Corrección máxima al residuo (movimiento rápido: sin retardo). */
  alphaMax: number;
  /** Ganancia mínima de velocidad. */
  betaMin: number;
  /** Ganancia máxima de velocidad. */
  betaMax: number;
  /** Velocidad máxima por landmark (u/s); recorta picos de la detección. */
  maxSpeedPerSec: number;
  /** Desplazamiento máximo (u. normalizadas) extrapolado en un dropout. */
  maxExtrapolation: number;
  /** Constante de decaimiento (ms) de la velocidad extrapolada. */
  velocityDecayMs: number;
  /**
   * Alfa máximo en el primer frame real tras un dropout predicho: la
   * corrección se reparte en 2–3 frames en vez de saltar de golpe de la
   * pose extrapolada a la medida (la mira no «brinca» al recuperar la mano).
   */
  reacquireAlphaMax: number;
}

export const LANDMARK_FILTER_CONFIG: LandmarkFilterConfig = {
  dropoutMs: 220,
  alphaMin: 0.25,
  alphaMax: 0.95,
  betaMin: 0.03,
  betaMax: 0.5,
  maxSpeedPerSec: 5,
  maxExtrapolation: 0.1,
  velocityDecayMs: 110,
  reacquireAlphaMax: 0.55,
};

export type LandmarkFilterState = 'tracking' | 'predicted' | 'lost';

export interface LandmarkFilterResult {
  /** Landmarks filtrados/predichos, o null si no hay mano que mostrar. */
  landmarks: { x: number; y: number; z: number }[] | null;
  estado: LandmarkFilterState;
  /** Ms desde la última detección real (0 en 'tracking'). */
  edadMs: number;
}

interface PuntoEstado {
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function mediana(valores: number[]): number {
  const orden = [...valores].sort((a, b) => a - b);
  const mitad = Math.floor(orden.length / 2);
  return orden.length % 2 === 1 ? orden[mitad] : (orden[mitad - 1] + orden[mitad]) / 2;
}

export class LandmarkFilter {
  private readonly config: LandmarkFilterConfig;
  private estado: PuntoEstado[] | null = null;
  private ultimoTsMs = 0;
  private ultimaDeteccionMs = 0;
  /** true si desde la última detección real se emitieron frames predichos. */
  private huboDropout = false;

  constructor(config: Partial<LandmarkFilterConfig> = {}) {
    this.config = { ...LANDMARK_FILTER_CONFIG, ...config };
  }

  reset(): void {
    this.estado = null;
    this.ultimoTsMs = 0;
    this.ultimaDeteccionMs = 0;
    this.huboDropout = false;
  }

  /**
   * Avanza el filtro un frame. `mano` null/undefined = dropout (sin
   * detección este frame). Devuelve siempre una copia nueva de los
   * landmarks para no exponer el estado interno.
   */
  update(
    mano: readonly LandmarkPoint[] | null | undefined,
    ahoraMs: number,
  ): LandmarkFilterResult {
    if (!mano || mano.length === 0) {
      return this.predecir(ahoraMs);
    }

    const cfg = this.config;
    const reiniciar =
      !this.estado ||
      this.estado.length !== mano.length ||
      ahoraMs <= this.ultimoTsMs ||
      ahoraMs - this.ultimaDeteccionMs > cfg.dropoutMs;
    if (reiniciar) {
      this.estado = mano.map((p) => ({
        px: p.x,
        py: p.y,
        pz: p.z ?? 0,
        vx: 0,
        vy: 0,
        vz: 0,
      }));
      this.ultimoTsMs = ahoraMs;
      this.ultimaDeteccionMs = ahoraMs;
      this.huboDropout = false;
      return { landmarks: this.copia(), estado: 'tracking', edadMs: 0 };
    }

    const estado = this.estado;
    if (!estado) {
      // Inalcanzable: `reiniciar` ya cubre el caso sin estado.
      return { landmarks: null, estado: 'lost', edadMs: Number.POSITIVE_INFINITY };
    }
    const dtSec = (ahoraMs - this.ultimoTsMs) / 1000;
    const tauSec = Math.max(0.01, cfg.velocityDecayMs / 1000);
    // Integral de la velocidad con decaimiento exponencial en el paso:
    // con dt normal ≈ v·dt; tras un dropout largo el avance satura en v·tau.
    const factorAvance = tauSec * (1 - Math.exp(-dtSec / tauSec));
    // Primer frame real tras el puente: corrección repartida (ver config).
    const trasDropout = this.huboDropout;

    for (let i = 0; i < mano.length; i++) {
      const e = estado[i];
      const m = mano[i];
      const predX = e.px + e.vx * factorAvance;
      const predY = e.py + e.vy * factorAvance;
      const predZ = e.pz + e.vz * factorAvance;
      const rx = m.x - predX;
      const ry = m.y - predY;
      const rz = (m.z ?? 0) - predZ;
      const rapidezInnovacion = Math.hypot(rx, ry, rz) / dtSec;
      const rapidezPredicha = Math.hypot(e.vx, e.vy, e.vz);
      const factor = clamp01(
        (Math.max(rapidezInnovacion, rapidezPredicha) - 0.06) / 1.1,
      );
      const alfaBase = cfg.alphaMin + (cfg.alphaMax - cfg.alphaMin) * factor;
      const betaBase = cfg.betaMin + (cfg.betaMax - cfg.betaMin) * factor;
      const alfa = trasDropout ? Math.min(alfaBase, cfg.reacquireAlphaMax) : alfaBase;
      const beta = trasDropout ? betaBase * 0.5 : betaBase;

      e.px = predX + alfa * rx;
      e.py = predY + alfa * ry;
      e.pz = predZ + alfa * rz;
      e.vx += (beta / dtSec) * rx;
      e.vy += (beta / dtSec) * ry;
      e.vz += (beta / dtSec) * rz;
      const rapidez = Math.hypot(e.vx, e.vy, e.vz);
      if (rapidez > cfg.maxSpeedPerSec && rapidez > 0) {
        const escala = cfg.maxSpeedPerSec / rapidez;
        e.vx *= escala;
        e.vy *= escala;
        e.vz *= escala;
      }
    }

    this.ultimoTsMs = ahoraMs;
    this.ultimaDeteccionMs = ahoraMs;
    this.huboDropout = false;
    return { landmarks: this.copia(), estado: 'tracking', edadMs: 0 };
  }

  /** Extrapola la mano completa (traslación mediana) durante el dropout. */
  private predecir(ahoraMs: number): LandmarkFilterResult {
    const cfg = this.config;
    if (!this.estado) {
      return { landmarks: null, estado: 'lost', edadMs: Number.POSITIVE_INFINITY };
    }
    const edadMs = ahoraMs - this.ultimaDeteccionMs;
    if (edadMs > cfg.dropoutMs) {
      this.reset();
      return { landmarks: null, estado: 'lost', edadMs };
    }
    this.huboDropout = true;

    const tauSec = Math.max(0.01, cfg.velocityDecayMs / 1000);
    const dtSec = Math.max(0, edadMs / 1000);
    const factorAvance = tauSec * (1 - Math.exp(-dtSec / tauSec));
    const mvx = mediana(this.estado.map((e) => e.vx));
    const mvy = mediana(this.estado.map((e) => e.vy));
    const mvz = mediana(this.estado.map((e) => e.vz));
    let dx = mvx * factorAvance;
    let dy = mvy * factorAvance;
    let dz = mvz * factorAvance;
    const magnitud = Math.hypot(dx, dy, dz);
    if (magnitud > cfg.maxExtrapolation && magnitud > 0) {
      const escala = cfg.maxExtrapolation / magnitud;
      dx *= escala;
      dy *= escala;
      dz *= escala;
    }

    return {
      landmarks: this.estado.map((e) => ({
        x: e.px + dx,
        y: e.py + dy,
        z: e.pz + dz,
      })),
      estado: 'predicted',
      edadMs,
    };
  }

  private copia(): { x: number; y: number; z: number }[] {
    return (this.estado ?? []).map((e) => ({ x: e.px, y: e.py, z: e.pz }));
  }
}
