/**
 * Mundo pseudo-3D (Fase 5B): proyección perspectiva manual sin librerías 3D.
 *
 * Decisión (3D falso en Canvas 2D, no Three.js): la geometría necesaria
 * (cámara en Z=-1, rayo de apuntado, esferas y barrido de segmentos) es
 * sencilla y se resuelve con unas pocas funciones puras; Three.js añadiría
 * ~150 KB gzip, un segundo renderer WebGL sobre el vídeo y obligaría a
 * reescribir el pipeline de sprites/reglas ya verificado. El coste es cero
 * dependencias y la misma sensación 3D.
 *
 * Ejes: X derecha, Y arriba, Z profundidad (hacia el fondo). Origen en el
 * punto medio entre los ojos del jugador y la pantalla; la cámara está en
 * (0, 0, -1) mirando hacia +Z y el jugador "es" la cámara.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Punto en pantalla normalizada [0,1] (x derecha, y hacia abajo). */
export interface ScreenPoint {
  x: number;
  y: number;
}

/** Constantes del mundo 3D. */
export const WORLD = {
  /** Posición Z de la cámara (el jugador). */
  cameraZ: -1,
  /** Campo de visión vertical en grados. */
  fovYDeg: 60,
  /** Relación de aspecto del plano de imagen (16:9). */
  aspect: 16 / 9,
  /** Plano donde nace la bala (la «pistola virtual»). */
  shotPlaneZ: 0,
  /**
   * Profundidad donde la trayectoria desde la yema cruza la mira: la bala
   * sale de la yema (muzzle) y converge a la mira justo a esta Z (la zona
   * de los patos), como un arma real alineada a esa distancia.
   */
  aimConvergeZ: 10,
  /** Los patos aparecen lejos (Z=8..17) para que no nazcan enormes... */
  duckSpawnZMin: 8,
  duckSpawnZMax: 17,
  /** ...y su profundidad deriva entre Z_MIN y Z_MAX (nunca muy cerca). */
  duckZMin: 5,
  duckZMax: 20,
  /** Final del mundo: la bala se destruye al llegar aquí. */
  endZ: 25,
  /** Velocidad inicial de la bala (unidades/s). */
  bulletSpeed: 60,
  /**
   * Offset de la «pistola» respecto al rayo de la mira (unidades del mundo,
   * aplicado en el plano Z=0): la bala nace abajo-derecha de la mira y viaja
   * paralela al rayo, convergiendo hacia ella al proyectarse. Sin esto, la
   * bala seguiría exactamente el rayo cámara→mira y en pantalla quedaría
   * clavada en el mismo píxel encogiendo (el «chispazo» en la mano).
   */
  gunOffset: { x: 0.28, y: -0.4 },
  /** Radio de la esfera de la bala (generoso, para facilitar aciertos). */
  bulletRadius: 0.35,
  /** Gravedad sobre la bala: 0 para jugabilidad fácil y lectura clara. */
  gravity: 0,
  /** Radio de la esfera del pato en el mundo (incluye 1,2× de margen: apuntar bien basta). */
  duckRadius: 1.38,
  /**
   * Plano donde se comprueba el impacto en el perro: el mismo de convergencia
   * de la mira (aimConvergeZ). Ahí la trayectoria desde la yema cruza la mira,
   * así que lo que se ve bajo la mira es lo que impacta; comprobarlo antes
   * (p. ej. Z=3) desviaba el tiro hacia la mano y fallaba aunque apuntaras bien.
   */
  dogZ: 10,
  /** Puntos de estela conservados por bala. */
  trailMaxPoints: 12,
} as const;

const TAN_V = Math.tan((WORLD.fovYDeg * Math.PI) / 180 / 2);
const TAN_H = TAN_V * WORLD.aspect;

/**
 * Escala del radio de colisión del pato (Fase 6C, «facilidad de acierto»):
 * 1 por defecto; la ajusta el panel de ajustes y se aplica en duck3DOf.
 */
let duckRadiusScale = 1;

export function setDuckRadiusScale(scale: number): void {
  duckRadiusScale = Math.max(0.5, Math.min(2, Number.isFinite(scale) ? scale : 1));
}

export function getDuckRadiusScale(): number {
  return duckRadiusScale;
}

/** Distancia de un punto a lo largo del eje de la cámara (Z - cameraZ). */
function profundidad(z: number): number {
  return Math.max(0.001, z - WORLD.cameraZ);
}

/** Proyecta un punto del mundo a pantalla normalizada [0,1]. */
export function project(p: Vec3): ScreenPoint {
  const d = profundidad(p.z);
  return {
    x: 0.5 + p.x / d / (2 * TAN_H),
    y: 0.5 - p.y / d / (2 * TAN_V),
  };
}

/**
 * Inverso de project(): punto del mundo en la profundidad z que se ve en el
 * punto de pantalla dado. Es la posición 3D de un pato cuya posición de
 * juego 2D es (x, y) a profundidad z.
 */
export function screenToWorldAtZ(sx: number, sy: number, z: number): Vec3 {
  const d = profundidad(z);
  return {
    x: (sx - 0.5) * 2 * TAN_H * d,
    y: (0.5 - sy) * 2 * TAN_V * d,
    z,
  };
}

export interface AimRay {
  origin: Vec3;
  /** Dirección unitaria desde la cámara a través del punto de pantalla. */
  direction: Vec3;
}

/**
 * Rayo de apuntado: desde la cámara (0, 0, -1) a través del aimPoint 2D.
 * La bala nace en el plano Z=0 sobre este rayo (P0) y sigue su dirección:
 * decisión documentada para que lo que se ve en la mira sea lo que impacta.
 */
export function rayFromScreen(sx: number, sy: number): AimRay {
  const origin: Vec3 = { x: 0, y: 0, z: WORLD.cameraZ };
  const dx = (sx - 0.5) * 2 * TAN_H;
  const dy = (0.5 - sy) * 2 * TAN_V;
  const len = Math.hypot(dx, dy, 1) || 1;
  return { origin, direction: { x: dx / len, y: dy / len, z: 1 / len } };
}

/** Punto del rayo (origen + dirección * t) que está en la profundidad z. */
export function pointAtZOnRay(ray: AimRay, z: number): Vec3 {
  const t = ray.direction.z !== 0 ? (z - ray.origin.z) / ray.direction.z : 0;
  return {
    x: ray.origin.x + ray.direction.x * t,
    y: ray.origin.y + ray.direction.y * t,
    z,
  };
}

/** Pato visto como esfera 3D: centro (desproyectado) + radio del mundo. */
export interface Duck3D {
  id: number;
  /** Posición normalizada de pantalla [0,1] (centro del sprite). */
  x: number;
  y: number;
  /** Profundidad en el mundo (Z). */
  z: number;
  radius: number;
}

export interface Sphere3D {
  center: Vec3;
  radius: number;
}

/** Esfera de colisión de un pato: su centro 2D desproyectado a su Z. */
export function duckSphere(duck: Duck3D): Sphere3D {
  return {
    center: screenToWorldAtZ(duck.x, duck.y, duck.z),
    radius: duck.radius,
  };
}

/**
 * Factor de escala visual de un objeto a profundidad z respecto a la
 * profundidad de referencia (Z=10): lo cercano se ve grande, lo lejano chico.
 * Capado a [0,62, 1,18] para que ninguna ave crezca desproporcionada al
 * acercarse ni se encoja en exceso al alejarse.
 */
export const DUCK_REFERENCE_Z = 10;
export function scaleAtZ(z: number): number {
  const factor = (DUCK_REFERENCE_Z - WORLD.cameraZ) / profundidad(z);
  return Math.min(1.18, Math.max(0.62, factor));
}

/**
 * Convierte una velocidad del mundo (u/s) en velocidad de pantalla
 * (normalizadas/s) para un objeto a profundidad z: lo lejano se mueve
 * menos en pantalla por unidad de mundo.
 */
export function worldSpeedToScreen(worldSpeed: number, z: number): number {
  return worldSpeed / (profundidad(z) * 2 * TAN_H);
}
