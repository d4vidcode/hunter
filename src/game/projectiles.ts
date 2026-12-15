/**
 * Proyectiles (Fase 5B + corrección de vuelo visible): la bala es una entidad
 * 3D que nace en el plano de disparo (Z=0) desplazada por el offset de la
 * pistola y recorre el mundo hasta Z=25 paralela al rayo de la mira.
 * Las colisiones barren el segmento entre frames contra esferas de patos,
 * así que no hay tunnelling aunque la bala avance ~1 m por frame.
 */
import {
  duckSphere,
  pointAtZOnRay,
  rayFromScreen,
  screenToWorldAtZ,
  WORLD,
  type Duck3D,
  type ScreenPoint,
  type Sphere3D,
  type Vec3,
} from './world3d.ts';

export interface Bullet {
  id: number;
  position: Vec3;
  velocity: Vec3;
  speed: number;
  radius: number;
  alive: boolean;
  /** Últimas posiciones (la más reciente al final), para dibujar la estela. */
  trailPoints: Vec3[];
  /** Si es el primer disparo de la ronda (bonus de puntos al acertar). */
  firstOfRound: boolean;
}

export interface CreateBulletOptions {
  speed?: number;
  radius?: number;
  firstOfRound?: boolean;
  /**
   * Yema del índice en pantalla (boca de la pistola): si viene, la bala nace
   * ahí en el plano de disparo y vuela hacia la mira convergiendo en
   * WORLD.aimConvergeZ — la trayectoria sale del dedo de verdad.
   */
  muzzle?: ScreenPoint;
}

/**
 * Crea la bala y la pone en vuelo:
 * - Con muzzle (uso normal): nace en la yema y apunta a la mira en
 *   aimConvergeZ; en pantalla se ve salir del dedo y cruzar hasta la mira.
 * - Sin muzzle (tests): nace en el plano Z=0 desplazada por WORLD.gunOffset
 *   y vuela paralela al rayo de la mira convergiendo al proyectarse.
 */
export function createBullet(
  id: number,
  aim: ScreenPoint,
  options: CreateBulletOptions = {},
): Bullet {
  const ray = rayFromScreen(aim.x, aim.y);
  const speed = options.speed ?? WORLD.bulletSpeed;
  let position: Vec3;
  let velocity: Vec3;
  if (options.muzzle) {
    position = screenToWorldAtZ(options.muzzle.x, options.muzzle.y, WORLD.shotPlaneZ);
    const target = pointAtZOnRay(ray, WORLD.aimConvergeZ);
    const dx = target.x - position.x;
    const dy = target.y - position.y;
    const dz = target.z - position.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    velocity = { x: (dx / len) * speed, y: (dy / len) * speed, z: (dz / len) * speed };
  } else {
    const base = screenToWorldAtZ(aim.x, aim.y, WORLD.shotPlaneZ);
    position = {
      x: base.x + WORLD.gunOffset.x,
      y: base.y + WORLD.gunOffset.y,
      z: base.z,
    };
    velocity = {
      x: ray.direction.x * speed,
      y: ray.direction.y * speed,
      z: ray.direction.z * speed,
    };
  }
  return {
    id,
    position,
    velocity,
    speed,
    radius: options.radius ?? WORLD.bulletRadius,
    alive: true,
    trailPoints: [{ ...position }],
    firstOfRound: options.firstOfRound ?? false,
  };
}

/** Avanza la bala un delta (s): nueva posición, estela y muerte en Z=25. */
export function stepBullet(bullet: Bullet, deltaTime: number): Bullet {
  if (!bullet.alive) {
    return bullet;
  }
  const vy = bullet.velocity.y - WORLD.gravity * deltaTime;
  const position: Vec3 = {
    x: bullet.position.x + bullet.velocity.x * deltaTime,
    y: bullet.position.y + vy * deltaTime,
    z: bullet.position.z + bullet.velocity.z * deltaTime,
  };
  const trailPoints = [...bullet.trailPoints, position].slice(-WORLD.trailMaxPoints);
  return {
    ...bullet,
    position,
    velocity: { ...bullet.velocity, y: vy },
    trailPoints,
    alive: position.z < WORLD.endZ,
  };
}

/**
 * ¿El segmento a->b toca la esfera? Devuelve el parámetro t del primer
 * contacto (0..1 sobre el segmento) o null si no lo toca. Barrer el
 * segmento (y no solo los extremos) es lo que evita el tunnelling.
 */
export function segmentSphereT(a: Vec3, b: Vec3, sphere: Sphere3D): number | null {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const fx = a.x - sphere.center.x;
  const fy = a.y - sphere.center.y;
  const fz = a.z - sphere.center.z;
  const r = sphere.radius;
  const dist2Inicio = fx * fx + fy * fy + fz * fz;
  if (dist2Inicio <= r * r) {
    return 0;
  }
  const qa = abx * abx + aby * aby + abz * abz;
  if (qa === 0) {
    return null;
  }
  const qb = 2 * (fx * abx + fy * aby + fz * abz);
  const qc = dist2Inicio - r * r;
  const discriminante = qb * qb - 4 * qa * qc;
  if (discriminante < 0) {
    return null;
  }
  const raiz = Math.sqrt(discriminante);
  const t1 = (-qb - raiz) / (2 * qa);
  if (t1 >= 0 && t1 <= 1) {
    return t1;
  }
  const t2 = (-qb + raiz) / (2 * qa);
  return t2 >= 0 && t2 <= 1 ? t2 : null;
}

/**
 * Impacto de una bala (segmento anterior->actual) contra los patos dados:
 * el primer contacto a lo largo del segmento, o null si no toca a ninguno.
 */
export function findBulletHit(
  from: Vec3,
  bullet: Bullet,
  ducks: Duck3D[],
): { duckId: number; t: number } | null {
  let mejor: { duckId: number; t: number } | null = null;
  for (const duck of ducks) {
    const esfera = duckSphere(duck);
    const esferaBala: Sphere3D = {
      center: esfera.center,
      radius: esfera.radius + bullet.radius,
    };
    const t = segmentSphereT(from, bullet.position, esferaBala);
    if (t !== null && (mejor === null || t < mejor.t)) {
      mejor = { duckId: duck.id, t };
    }
  }
  return mejor;
}

/**
 * Punto donde el segmento a->b cruza el plano Z=z, o null si no lo cruza.
 * Se usa para el perro (primer plano del suelo) antes que los patos.
 */
export function planeCrossing(a: Vec3, b: Vec3, z: number): Vec3 | null {
  const dz = b.z - a.z;
  if (dz === 0) {
    return null;
  }
  const t = (z - a.z) / dz;
  if (t < 0 || t > 1) {
    return null;
  }
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z,
  };
}
