import { HORIZON_Y, type Duck } from './duck.ts';
import type { Dog } from './dog.ts';
import type { HitEffect } from './gameState.ts';
import type { Bullet } from './projectiles.ts';
import {
  duckSphere,
  getDuckRadiusScale,
  pointAtZOnRay,
  project,
  rayFromScreen,
  scaleAtZ,
  WORLD,
  type ScreenPoint,
  type Vec3,
} from './world3d.ts';

/**
 * Paleta estricta "Duck Hunt NES" (R1): los únicos colores del fondo.
 * Las fases R2/R3 reutilizan estas constantes para sprites y efectos.
 */
export const NES_PALETTE = {
  sky: '#5888C8',
  grass: '#88C800',
  grassDark: '#005800',
  dirt: '#708000',
  dirtDark: '#3A4A00',
  trunk: '#A82800',
  dog: '#A85000',
  black: '#000000',
  white: '#FFFFFF',
  red: '#D82800',
  yellow: '#F8B800',
  duckBlue: '#0058F8',
  duckGreen: '#00A800',
  ui: '#C8D800',
} as const;

/** Franja de tierra: empieza al 80% de la altura (el HUD se anclará aquí en R4). */
const DIRT_Y = 0.8;

/** RNG determinista (mulberry32): las briznas/motas son iguales cada partida. */
function mulberry32(semilla: number): () => number {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Speckle {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Briznas del borde del césped (coords. lógicas 320×240, semilla fija). */
function generarBriznas(): Array<Speckle & { oscura: boolean }> {
  const rand = mulberry32(0x1a2b3c);
  return Array.from({ length: 120 }, () => ({
    x: rand() * 320,
    y: -2 + rand() * 4,
    w: 1,
    h: 2 + Math.floor(rand() * 3),
    oscura: rand() < 0.5,
  }));
}

/** Motas de la tierra (coords. lógicas 320×240, semilla fija). */
function generarMotas(): Speckle[] {
  const rand = mulberry32(0x4d5e6f);
  return Array.from({ length: 160 }, () => ({
    x: rand() * 320,
    y: rand() * 48,
    w: 2 + Math.floor(rand() * 2),
    h: 1 + Math.floor(rand() * 2),
  }));
}

const BRIZNAS = generarBriznas();
const MOTAS = generarMotas();

interface Tuft {
  x: number;
  alto: number;
  oscura: boolean;
  inclinacion: number;
}

/** Matas de hierba del horizonte (detrás del perro), semilla fija. */
function generarMatas(cantidad: number, semilla: number, altoBase: number): Tuft[] {
  const rand = mulberry32(semilla);
  return Array.from({ length: cantidad }, () => ({
    x: rand() * 320,
    alto: altoBase + rand() * altoBase,
    oscura: rand() < 0.55,
    inclinacion: (rand() - 0.5) * 4,
  }));
}

const MATAS_HORIZONTE = generarMatas(64, 0x77a1b2, 8);
const MATAS_PRIMER_PLANO = generarMatas(90, 0x334455, 9);

/**
 * Fondo NES de 3 franjas planas y opacas (R1): cielo 65%, césped 15% con
 * briznas en su borde superior y tierra 20% con motas. Sin gradientes ni
 * sol: el lienzo queda opaco y tapa el feed de la cámara (brief §9).
 * Todas las posiciones se redondean a píxel entero de la resolución lógica.
 */
export function drawScene3D(ctx: CanvasRenderingContext2D): void {
  const { width, height } = ctx.canvas;
  const escalaX = width / 320;
  const escalaY = height / 240;
  const px = (v: number) => Math.max(1, Math.round(v));

  const cieloH = Math.round(height * HORIZON_Y);
  const tierraY = Math.round(height * DIRT_Y);

  ctx.fillStyle = NES_PALETTE.sky;
  ctx.fillRect(0, 0, width, cieloH);
  ctx.fillStyle = NES_PALETTE.grass;
  ctx.fillRect(0, cieloH, width, tierraY - cieloH);
  ctx.fillStyle = NES_PALETTE.dirt;
  ctx.fillRect(0, tierraY, width, height - tierraY);

  // Borde superior del césped: línea oscura de 1 px lógico + briznas.
  ctx.fillStyle = NES_PALETTE.grassDark;
  ctx.fillRect(0, cieloH, width, px(escalaY));
  for (const tone of [false, true]) {
    ctx.fillStyle = tone ? NES_PALETTE.grassDark : NES_PALETTE.white;
    for (const briznas of BRIZNAS) {
      if (briznas.oscura !== tone) {
        continue;
      }
      ctx.fillRect(
        Math.round(briznas.x * escalaX),
        Math.round(cieloH + briznas.y * escalaY),
        px(escalaX),
        px(briznas.h * escalaY),
      );
    }
  }

  // Motas de la tierra.
  ctx.fillStyle = NES_PALETTE.dirtDark;
  for (const mota of MOTAS) {
    ctx.fillRect(
      Math.round(mota.x * escalaX),
      Math.round(tierraY + mota.y * escalaY),
      px(mota.w * escalaX),
      px(mota.h * escalaY),
    );
  }

  // Arbustos bajos apoyados en el horizonte (copas con sombra abajo-derecha).
  const arbusto = (cx: number, ancho: number, alto: number): void => {
    const copas: Array<[number, number, number]> = [
      [-0.3, -0.5, 0.3],
      [0, -0.75, 0.36],
      [0.3, -0.5, 0.3],
      [0, -0.42, 0.44],
    ];
    for (const [desplazX, desplazY, radio] of copas) {
      ctx.beginPath();
      ctx.ellipse(
        cx + desplazX * ancho + 2 * escalaX,
        cieloH + desplazY * alto + 3 * escalaY,
        radio * ancho,
        radio * alto * 1.15,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = NES_PALETTE.grassDark;
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(
        cx + desplazX * ancho,
        cieloH + desplazY * alto,
        radio * ancho,
        radio * alto * 1.15,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = NES_PALETTE.grass;
      ctx.fill();
    }
  };
  arbusto(width * 0.055, width * 0.13, height * 0.085);
  arbusto(width * 0.905, width * 0.15, height * 0.095);
  arbusto(width * 0.5, width * 0.1, height * 0.06);

  // Árbol de la izquierda: tronco con ramas y copa de círculos sombreados.
  const arbolX = width * 0.115;
  const troncoAlto = height * 0.21;
  ctx.fillStyle = NES_PALETTE.trunk;
  ctx.fillRect(arbolX - px(width * 0.008), cieloH - troncoAlto, px(width * 0.016), troncoAlto);
  ctx.strokeStyle = NES_PALETTE.trunk;
  ctx.lineWidth = px(2.5 * escalaX);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(arbolX, cieloH - troncoAlto * 0.72);
  ctx.lineTo(arbolX - width * 0.035, cieloH - troncoAlto * 1.12);
  ctx.moveTo(arbolX, cieloH - troncoAlto * 0.8);
  ctx.lineTo(arbolX + width * 0.032, cieloH - troncoAlto * 1.18);
  ctx.stroke();
  const copa: Array<[number, number, number]> = [
    [-17, -78, 20],
    [-2, -92, 26],
    [15, -80, 21],
    [-9, -66, 22],
    [11, -64, 18],
  ];
  for (const [dx, dy, radio] of copa) {
    ctx.beginPath();
    ctx.ellipse(
      arbolX + (dx + 2) * escalaX,
      cieloH + (dy + 3) * escalaY,
      radio * escalaX,
      radio * escalaY,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = NES_PALETTE.grassDark;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(
      arbolX + dx * escalaX,
      cieloH + dy * escalaY,
      radio * escalaX,
      radio * escalaY,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = NES_PALETTE.grass;
    ctx.fill();
  }

  // Matas de hierba del horizonte: abanicos de 3 briznas verticales.
  for (const mata of MATAS_HORIZONTE) {
    ctx.fillStyle = mata.oscura ? NES_PALETTE.grassDark : NES_PALETTE.grass;
    const baseX = Math.round(mata.x * escalaX);
    for (const desplazamiento of [-2, 0, 2]) {
      const altoMata = mata.alto * escalaY * (desplazamiento === 0 ? 1 : 0.72);
      ctx.fillRect(
        baseX + Math.round((desplazamiento + mata.inclinacion * 0.3) * escalaX),
        Math.round(cieloH - altoMata),
        px(escalaX),
        px(altoMata),
      );
    }
  }
}

/**
 * Hierba en primer plano (se dibuja DESPUÉS del perro): matas altas y
 * deterministas en la franja de tierra que tapan las patas del perro al
 * pasar, como en la referencia (el perro se esconde entre la hierba).
 */
export function drawForegroundGrass(ctx: CanvasRenderingContext2D): void {
  const { width, height } = ctx.canvas;
  const escalaX = width / 320;
  const escalaY = height / 240;
  const px = (v: number) => Math.max(1, Math.round(v));
  const raizY = Math.round(height * 0.865);
  for (const mata of MATAS_PRIMER_PLANO) {
    ctx.fillStyle = mata.oscura ? NES_PALETTE.grassDark : NES_PALETTE.grass;
    const baseX = Math.round(mata.x * escalaX);
    for (const desplazamiento of [-2, 0, 2]) {
      const altoMata = mata.alto * escalaY * (desplazamiento === 0 ? 1 : 0.72);
      ctx.fillRect(
        baseX + Math.round((desplazamiento + mata.inclinacion * 0.3) * escalaX),
        Math.round(raizY - altoMata),
        px(escalaX),
        px(altoMata),
      );
    }
  }
}

/** Las aves viven en su propio módulo (sprites en pixel art). */
export { drawDucks } from '../sprites/birds.ts';

/**
 * Perro risueño (Fase 9 + sprite NES por código): cruza el suelo con rebote
 * y patas animadas; si le han disparado, se ríe con bocadillo «¡JAJA!» antes
 * de huir. Dibujado de perfil mirando a la derecha y espejado según `vx`.
 */
export function drawDog(ctx: CanvasRenderingContext2D, dog: Dog | null, now: number): void {
  if (!dog) {
    return;
  }
  const { width, height } = ctx.canvas;
  const rebote = dog.state === 'walking' ? Math.abs(Math.sin(now / 160)) * height * 0.012 : 0;
  const x = dog.x * width;
  const y = dog.y * height - rebote;
  const ancho = Math.max(34, width * 0.15);
  const u = ancho / 100;

  const elipse = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rot: number,
    fill: string,
  ): void => {
    ctx.beginPath();
    ctx.ellipse(cx * u, cy * u, rx * u, ry * u, rot, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const linea = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    lw: number,
  ): void => {
    ctx.beginPath();
    ctx.moveTo(x1 * u, y1 * u);
    ctx.lineTo(x2 * u, y2 * u);
    ctx.strokeStyle = color;
    ctx.lineWidth = lw * u;
    ctx.lineCap = 'round';
    ctx.stroke();
  };
  const poli = (pts: Array<[number, number]>, fill: string): void => {
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      if (i === 0) {
        ctx.moveTo(px * u, py * u);
      } else {
        ctx.lineTo(px * u, py * u);
      }
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };

  const oscuro = '#6B3400';
  const claro = '#E8B088';
  const fasePatas = dog.state === 'fleeing' ? now / 55 : now / 140;
  const zancada =
    dog.state === 'laughing' ? 0 : Math.sin(fasePatas) * (dog.state === 'fleeing' ? 14 : 9);

  ctx.save();
  ctx.translate(x, y);
  if (dog.state === 'laughing') {
    ctx.rotate(Math.sin(now / 40) * 0.06);
    ctx.translate(0, Math.sin(now / 40) * u * 2);
  }
  if (dog.state === 'fleeing') {
    ctx.rotate(0.08);
  }
  ctx.scale(dog.vx >= 0 ? 1 : -1, 1);

  // Patas lejanas (más oscuras, zancada contraria).
  linea(-26, 10, -26 - zancada, 32, oscuro, 7);
  linea(24, 10, 24 + zancada, 32, oscuro, 7);

  // Cola alzada y curvada, con la punta oscura.
  linea(-34, -6, -48, -20, NES_PALETTE.dog, 8);
  linea(-48, -20, -45, -31, NES_PALETTE.dog, 7);
  elipse(-45, -31, 4, 5, 0.4, oscuro);

  // Cuerpo y vientre claro, con un parche oscuro en el lomo.
  elipse(0, 0, 38, 19, -0.04, NES_PALETTE.dog);
  elipse(-12, -6, 11, 7, -0.2, 'rgba(107, 52, 0, 0.45)');
  elipse(4, 8, 26, 10, 0.03, claro);

  // Patas cercanas con zancada y patas oscuras al final.
  linea(-24, 12, -24 + zancada, 32, NES_PALETTE.dog, 7.5);
  linea(24, 12, 24 - zancada, 32, NES_PALETTE.dog, 7.5);
  elipse(-24 + zancada, 33, 6, 3.5, 0, oscuro);
  elipse(24 - zancada, 33, 6, 3.5, 0, oscuro);

  // Collar rojo en el cuello.
  poli(
    [
      [26, -22],
      [36, -18],
      [34, 4],
      [24, 0],
    ],
    NES_PALETTE.red,
  );

  // Cabeza: cráneo, mejilla clara, hocico y nariz negra.
  elipse(38, -15, 19, 16, 0, NES_PALETTE.dog);
  elipse(45, -7, 11, 8, 0, claro);
  elipse(56, -12, 13, 9, -0.08, claro);
  elipse(67, -15, 5, 4, 0, NES_PALETTE.black);

  // Oreja caída oscura sobre el cráneo.
  elipse(27, -18, 7, 14, 0.45, oscuro);

  if (dog.state === 'laughing') {
    // Ojo cerrado en carcajada y boca abierta con lengua fuera.
    ctx.beginPath();
    ctx.arc(42 * u, -19 * u, 5 * u, Math.PI * 1.15, Math.PI * 1.85);
    ctx.strokeStyle = NES_PALETTE.black;
    ctx.lineWidth = 2.4 * u;
    ctx.lineCap = 'round';
    ctx.stroke();
    elipse(56, -4, 8, 6, -0.15, NES_PALETTE.black);
    elipse(58, -1, 5, 3.5, -0.15, '#F87858');
    linea(50, -10, 62, -11, oscuro, 2);
  } else if (dog.state === 'fleeing') {
    // Ojo blanco alarmado y hocico en «o».
    elipse(43, -19, 5, 5.5, 0, '#FFFFFF');
    elipse(44, -19, 2.6, 2.6, 0, NES_PALETTE.black);
    elipse(60, -6, 3.5, 4.5, 0, NES_PALETTE.black);
  } else {
    // Ojo atento con brillo y sonrisa tranquila.
    elipse(42, -20, 3.2, 3.2, 0, NES_PALETTE.black);
    elipse(43.2, -21.2, 1.1, 1.1, 0, '#FFFFFF');
    linea(50, -7, 62, -9, oscuro, 2.2);
  }

  ctx.restore();

  if (dog.state === 'laughing') {
    const texto = '¡JAJA!';
    const tamLetra = Math.max(10, width * 0.018);
    ctx.font = `${tamLetra}px "Press Start 2P", monospace`;
    const anchoTexto = ctx.measureText(texto).width;
    const altoTexto = Math.max(20, width * 0.032);
    const yBurbuja = y - ancho * 0.66;
    const xBurbuja = x - anchoTexto / 2 - 10;
    const borde = Math.max(2, width * 0.003);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = NES_PALETTE.black;
    ctx.lineWidth = borde;
    ctx.beginPath();
    ctx.rect(xBurbuja, yBurbuja - altoTexto / 2, anchoTexto + 20, altoTexto);
    ctx.fill();
    ctx.stroke();
    // Rabillo del bocadillo hacia la cabeza del perro.
    const cabezaX = x + (dog.vx >= 0 ? ancho * 0.38 : -ancho * 0.38);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    const xRabillo = Math.min(Math.max(cabezaX, xBurbuja + 6), xBurbuja + anchoTexto + 14);
    ctx.moveTo(xRabillo - 7, yBurbuja + altoTexto / 2 - 1);
    ctx.lineTo(xRabillo + 7, yBurbuja + altoTexto / 2 - 1);
    ctx.lineTo(cabezaX, yBurbuja + altoTexto / 2 + altoTexto * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = NES_PALETTE.black;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texto, x, yBurbuja + 1);
  }
}

/**
 * Popups "+puntos" con partículas y anillo expansivo al acertar (Fase 7).
 * Las partículas se calculan por edad de forma determinista según el id.
 */
export function drawHitEffects(
  ctx: CanvasRenderingContext2D,
  effects: HitEffect[],
  now: number,
): void {
  const { width, height } = ctx.canvas;
  for (const effect of effects) {
    const p = Math.max(0, Math.min(1, (now - effect.bornAt) / effect.lifeMs));
    const x = effect.x * width;
    const yBase = effect.y * height;
    const alfa = 1 - p * p;
    const negativo = effect.score < 0;
    const texto = negativo ? `${effect.score}` : `+${effect.score}`;

    // Anillo expansivo.
    ctx.beginPath();
    ctx.arc(x, yBase, width * (0.02 + p * 0.05), 0, Math.PI * 2);
    ctx.strokeStyle = negativo
      ? `rgba(248, 113, 113, ${alfa * 0.85})`
      : `rgba(255, 209, 102, ${alfa * 0.8})`;
    ctx.lineWidth = Math.max(2, width * 0.0025);
    ctx.stroke();

    // Partículas radiales.
    for (let i = 0; i < 10; i++) {
      const angulo = effect.id * 0.9 + (i / 10) * Math.PI * 2;
      const distancia = width * (0.02 + p * 0.085);
      ctx.beginPath();
      ctx.arc(
        x + Math.cos(angulo) * distancia,
        yBase + Math.sin(angulo) * distancia - height * 0.02 * p,
        Math.max(1.5, width * 0.0035),
        0,
        Math.PI * 2,
      );
      ctx.fillStyle =
        i % 2 === 0
          ? negativo
            ? `rgba(248, 113, 113, ${alfa})`
            : `rgba(255, 209, 102, ${alfa})`
          : `rgba(255, 255, 255, ${alfa})`;
      ctx.fill();
    }

    // Plumas al acertar: elipses alargadas que caen con gravedad y giran.
    if (!negativo) {
      const dorada = effect.score >= 500;
      for (let i = 0; i < 6; i++) {
        const semilla = effect.id * 1.37 + i * 2.11;
        const angulo = semilla * 1.7;
        const distancia = width * (0.015 + p * 0.06);
        const fx = x + Math.cos(angulo) * distancia + Math.sin(semilla * 3.1) * p * width * 0.015;
        const fy = yBase + Math.sin(angulo) * distancia * 0.6 + height * 0.1 * p * p;
        ctx.beginPath();
        ctx.ellipse(
          fx,
          fy,
          Math.max(3, width * 0.009),
          Math.max(1.5, width * 0.0035),
          angulo + p * 4 * (i % 2 === 0 ? 1 : -1),
          0,
          Math.PI * 2,
        );
        ctx.fillStyle = dorada
          ? `rgba(255, 209, 102, ${alfa})`
          : i % 2 === 0
            ? `rgba(255, 255, 255, ${alfa})`
            : `rgba(251, 191, 36, ${alfa * 0.9})`;
        ctx.fill();
      }
    }

    // Texto "+puntos" (o "-100" en rojo) con contorno oscuro, subiendo.
    const escalaTexto = p < 0.18 ? 0.7 + (p / 0.18) * 0.3 : 1;
    ctx.font = `900 ${Math.max(18, width * 0.03) * escalaTexto}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(3, width * 0.004);
    ctx.strokeStyle = `rgba(20, 12, 0, ${alfa})`;
    ctx.strokeText(texto, x, yBase - height * 0.07 * p);
    ctx.fillStyle = negativo ? `rgba(248, 113, 113, ${alfa})` : `rgba(255, 209, 102, ${alfa})`;
    ctx.fillText(texto, x, yBase - height * 0.07 * p);
  }
}

/**
 * Balas en vuelo (Fase 5B): esfera luminosa proyectada en su posición 3D
 * con la estela de sus últimos puntos, también proyectados. La bala nace
 * desplazada por el offset de la pistola (abajo-derecha de la mira) y al
 * proyectar cruza la pantalla convergiendo hacia la mira encogiendo.
 */
export function drawBullets(ctx: CanvasRenderingContext2D, bullets: Bullet[]): void {
  const { width, height } = ctx.canvas;
  const aPixeles = (p: Vec3) => {
    const s = project(p);
    return { x: s.x * width, y: s.y * height };
  };

  for (const bullet of bullets) {
    if (!bullet.alive) {
      continue;
    }
    const trail = bullet.trailPoints;
    for (let i = 1; i < trail.length; i++) {
      const desde = aPixeles(trail[i - 1]);
      const hasta = aPixeles(trail[i]);
      const alfa = (i / trail.length) * 0.85;
      ctx.strokeStyle = `rgba(255, 180, 60, ${alfa})`;
      ctx.lineWidth = Math.max(1, width * 0.0022 * scaleAtZ(trail[i].z));
      ctx.beginPath();
      ctx.moveTo(desde.x, desde.y);
      ctx.lineTo(hasta.x, hasta.y);
      ctx.stroke();
    }

    const cabeza = aPixeles(bullet.position);
    const radio = Math.max(3, width * 0.007 * scaleAtZ(bullet.position.z));
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(cabeza.x, cabeza.y, radio, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 140, 0, 0.7)';
    ctx.lineWidth = Math.max(1.5, radio * 0.6);
    ctx.beginPath();
    ctx.arc(cabeza.x, cabeza.y, radio * 1.8, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * Debug del mundo 3D (tecla G): ejes del mundo, rayo de apuntado desde la
 * cámara y esferas de colisión de los patos con su profundidad Z.
 */
export function drawWorldDebug(
  ctx: CanvasRenderingContext2D,
  ducks: Duck[],
  aimPoint: ScreenPoint | null,
): void {
  const { width, height } = ctx.canvas;
  const aPixeles = (p: Vec3) => {
    const s = project(p);
    return { x: s.x * width, y: s.y * height };
  };
  const origen: Vec3 = { x: 0, y: 0, z: 0 };
  const origenPx = aPixeles(origen);
  const eje = (hasta: Vec3, color: string, etiqueta: string) => {
    const destino = aPixeles(hasta);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, width * 0.0018);
    ctx.beginPath();
    ctx.moveTo(origenPx.x, origenPx.y);
    ctx.lineTo(destino.x, destino.y);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = `700 ${Math.max(11, width * 0.013)}px system-ui, sans-serif`;
    ctx.fillText(etiqueta, destino.x + 6, destino.y - 6);
  };

  eje({ x: 6, y: 0, z: 0 }, '#f87171', 'X');
  eje({ x: 0, y: 4, z: 0 }, '#4ade80', 'Y');
  eje({ x: 0, y: 0, z: WORLD.endZ }, '#60a5fa', `Z=${WORLD.endZ}`);

  if (aimPoint) {
    const ray = rayFromScreen(aimPoint.x, aimPoint.y);
    const fin = aPixeles(pointAtZOnRay(ray, WORLD.endZ));
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.85)';
    ctx.lineWidth = Math.max(1.5, width * 0.0018);
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(origenPx.x, origenPx.y);
    ctx.lineTo(fin.x, fin.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.font = `700 ${Math.max(11, width * 0.013)}px system-ui, sans-serif`;
  for (const duck of ducks) {
    if (duck.state !== 'flying') {
      continue;
    }
    const esfera = duckSphere({
      id: duck.id,
      x: duck.x,
      y: duck.y,
      z: duck.z,
      radius: WORLD.duckRadius * getDuckRadiusScale(),
    });
    const centro = aPixeles(esfera.center);
    const borde = aPixeles({
      x: esfera.center.x + esfera.radius,
      y: esfera.center.y,
      z: esfera.center.z,
    });
    ctx.strokeStyle = 'rgba(34, 255, 136, 0.9)';
    ctx.lineWidth = Math.max(1.5, width * 0.0018);
    ctx.beginPath();
    ctx.arc(centro.x, centro.y, Math.abs(borde.x - centro.x), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#22ff88';
    ctx.fillText(`z=${duck.z.toFixed(0)}`, centro.x + 8, centro.y - 8);
  }
}