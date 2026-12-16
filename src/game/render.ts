import { HORIZON_Y, type Duck } from './duck.ts';
import { DOG_RETRIEVE_SHOW_MS, type Dog } from './dog.ts';
import { DOG_SKINS, type DogSkinId } from './skins.ts';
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

const ESCENA_CACHE_MS = 40;
let escenaCache: HTMLCanvasElement | null = null;
let escenaCacheAt = Number.NEGATIVE_INFINITY;

/**
 * Escena cacheada en un lienzo fuera de pantalla: dibujarla cuesta miles de
 * `fillRect` por frame. Se regenera como mucho cada ESCENA_CACHE_MS (las
 * nubes y el viento se mueven a ~25 fps, suficiente para el fondo) y el
 * resto de frames es un solo `drawImage`. Sin `document` (tests en Node) o
 * con lienzo vacío se dibuja sin caché.
 */
export function drawScene3D(ctx: CanvasRenderingContext2D, now: number = performance.now()): void {
  const { width, height } = ctx.canvas;
  if (width <= 0 || height <= 0 || typeof document === 'undefined') {
    drawScene3DUncached(ctx, now);
    return;
  }
  if (
    !escenaCache ||
    escenaCache.width !== width ||
    escenaCache.height !== height ||
    now - escenaCacheAt >= ESCENA_CACHE_MS
  ) {
    const cache = escenaCache ?? document.createElement('canvas');
    cache.width = width;
    cache.height = height;
    escenaCache = cache;
    const bctx = cache.getContext('2d');
    if (!bctx) {
      drawScene3DUncached(ctx, now);
      return;
    }
    bctx.imageSmoothingEnabled = false;
    drawScene3DUncached(bctx, now);
    escenaCacheAt = now;
  }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(escenaCache!, 0, 0);
  ctx.restore();
}

/**
 * Fondo NES de 3 franjas planas y opacas (R1): cielo 65%, césped 15% con
 * briznas en su borde superior y tierra 20% con motas. Sin gradientes ni
 * sol: el lienzo queda opaco y tapa el feed de la cámara (brief §9).
 * Todas las posiciones se redondean a píxel entero de la resolución lógica.
 */
function drawScene3DUncached(ctx: CanvasRenderingContext2D, now: number): void {
  const { width, height } = ctx.canvas;
  const W = 320;
  const H = 240;
  const escalaX = width / W;
  const escalaY = height / H;

  const rx = (x: number) => Math.round(x * escalaX);
  const ry = (y: number) => Math.round(y * escalaY);
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    const x0 = rx(x);
    const y0 = ry(y);
    const x1 = rx(x + w);
    const y1 = ry(y + h);
    if (x1 <= x0 || y1 <= y0) return;
    ctx.fillStyle = color;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  };

  // Paleta 16-bit de alta riqueza tonal (100% opaca)
  const PAL = {
    // Cielo y sol
    skyZenith: '#1B5EC2',
    skyTop: '#2B7DE0',
    skyMid: '#4FA8F8',
    skyLow: '#8AD2FF',
    skyHaze: '#D4F0FF',
    sunCore: '#FFFCE0',
    sunGlow: '#FFE680',
    // Nubes volumétricas
    cloudFar: '#7CB8F0',
    cloudFarShade: '#609CE0',
    cloudMidLight: '#E2F2FC',
    cloudMidShade: '#9EC6EA',
    cloudNearHi: '#FFFFFF',
    cloudNearMid: '#DCEEFB',
    cloudNearShade: '#9BC2E6',
    cloudNearDeep: '#76A2CE',
    // Montañas y bosque lejano
    mtnFarLight: '#6A9AD0',
    mtnFarShade: '#4B78B0',
    mtnSnowHi: '#FFFFFF',
    mtnSnowShade: '#C8E2FA',
    mtnHaze: '#A8D6F8',
    distantForest: '#2D6E5E',
    distantForestHi: '#3E8A6E',
    // Colinas medias
    hillLight: '#58B848',
    hillMid: '#3C9638',
    hillShade: '#266E2E',
    // Vegetación principal (5 niveles de luz)
    leafSpecular: '#D8FF68',
    leafHi: '#A8EC38',
    leafBase: NES_PALETTE.grass || '#78D018',
    leafMid: '#46A018',
    leafDark: NES_PALETTE.grassDark || '#186810',
    outline: '#0E200E',
    // Madera (árbol y valla)
    barkHi: '#C85820',
    barkBase: NES_PALETTE.trunk || '#882408',
    barkMid: '#6C1C06',
    barkDark: '#441004',
    woodHi: '#C89858',
    woodBase: '#9C6C34',
    woodDark: '#684218',
    // Tierra y rocas superficiales
    dirtTop: '#CC9C3C',
    dirtBase: NES_PALETTE.dirt || '#946C18',
    dirtDark: NES_PALETTE.dirtDark || '#6C4C10',
    dirtDeep: '#563B0A',
    stoneHi: '#C4BCB0',
    stoneMid: '#8C8478',
    stoneDark: '#524C44',
  };

  const horY = Math.round(HORIZON_Y * H);
  const dirtY = Math.round(DIRT_Y * H);
  const tSeg = now * 0.001;

  // Factores de viento suave (ondas desfasadas para movimiento orgánico y natural)
  const gust = Math.sin(tSeg * 1.4) * 0.65 + Math.sin(tSeg * 2.9) * 0.35;
  const treeSwayX = Math.round(gust * 1.2); // -1, 0 o +1 px lógico
  const bushSwayX = Math.round(Math.sin(tSeg * 1.9 + 1.1) * 0.8);
  const grassSwayX = Math.round(Math.sin(tSeg * 2.4 + 0.5) * 0.85);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // 0. BASE SÓLIDA DE SEGURIDAD
  ctx.fillStyle = PAL.skyMid;
  ctx.fillRect(0, 0, width, height);

  // 1. CIELO DEGRADADO CON BANDAS DE DITHERING
  const b0 = Math.max(6, Math.round(horY * 0.16));
  const b1 = Math.max(12, Math.round(horY * 0.36));
  const b2 = Math.max(20, Math.round(horY * 0.62));
  const b3 = Math.max(26, Math.round(horY * 0.84));

  rect(0, 0, W, b0 + 1, PAL.skyZenith);
  rect(0, b0, W, b1 - b0 + 1, PAL.skyTop);
  rect(0, b1, W, b2 - b1 + 1, PAL.skyMid);
  rect(0, b2, W, b3 - b2 + 1, PAL.skyLow);
  rect(0, b3, W, horY - b3 + 1, PAL.skyHaze);

  for (let x = 0; x < W; x += 2) {
    rect(x, b0, 1, 1, PAL.skyZenith);
    rect(x + 1, b0 + 1, 1, 1, PAL.skyZenith);
    rect(x, b1, 1, 1, PAL.skyTop);
    rect(x + 1, b1 + 1, 1, 1, PAL.skyTop);
    rect(x, b2, 1, 1, PAL.skyLow);
    rect(x + 1, b2 + 1, 1, 1, PAL.skyLow);
    rect(x, b3, 1, 1, PAL.skyHaze);
    rect(x + 1, b3 + 1, 1, 1, PAL.skyHaze);
  }

  // 2. SOL PIXEL ART ARRIBA A LA IZQUIERDA
  const sunX = 28;
  const sunY = Math.max(16, Math.round(horY * 0.18));
  const sunR = 11;
  for (let dy = -sunR - 2; dy <= sunR + 2; dy++) {
    for (let dx = -sunR - 2; dx <= sunR + 2; dx++) {
      const d2 = dx * dx + dy * dy;
      if (d2 <= (sunR - 2) * (sunR - 2)) {
        rect(sunX + dx, sunY + dy, 1, 1, PAL.sunCore);
      } else if (d2 <= sunR * sunR) {
        rect(sunX + dx, sunY + dy, 1, 1, PAL.sunGlow);
      } else if (d2 <= (sunR + 2) * (sunR + 2) && (dx + dy) % 2 === 0) {
        rect(sunX + dx, sunY + dy, 1, 1, PAL.sunGlow);
      }
    }
  }

  // 3. NUBES VOLUMÉTRICAS EN PARALAJE
  const wrapCloudX = (baseX: number, speed: number, margin: number): number => {
    const span = W + margin * 2;
    return (((baseX + tSeg * speed) % span) + span) % span - margin;
  };

  const drawCumulusCloud = (
    cx: number,
    cy: number,
    scale: number,
    cHi: string,
    cMid: string,
    cShade: string,
    cDeep: string,
  ) => {
    const lobes: Array<[number, number, number, number]> = [
      [-22, 3, 46, 5],
      [-17, -1, 36, 5],
      [-11, -5, 22, 5],
      [2, -4, 15, 5],
      [-5, -8, 12, 4],
    ];
    for (const [dx, dy, pw, ph] of lobes) {
      rect(
        cx + dx * scale,
        cy + (dy + 2) * scale,
        Math.max(2, Math.round(pw * scale)),
        Math.max(1, Math.round(ph * scale)),
        cDeep,
      );
    }
    for (const [dx, dy, pw, ph] of lobes) {
      rect(
        cx + dx * scale,
        cy + (dy + 1) * scale,
        Math.max(2, Math.round(pw * scale)),
        Math.max(1, Math.round(ph * scale)),
        cShade,
      );
    }
    for (const [dx, dy, pw, ph] of lobes) {
      rect(
        cx + dx * scale,
        cy + dy * scale,
        Math.max(2, Math.round(pw * scale)),
        Math.max(1, Math.round(Math.max(1, ph - 1) * scale)),
        cMid,
      );
    }
    for (const [dx, dy, pw, ph] of lobes) {
      rect(
        cx + dx * scale,
        cy + dy * scale,
        Math.max(2, Math.round(pw * 0.78 * scale)),
        Math.max(1, Math.round(Math.max(1, ph - 2) * scale)),
        cHi,
      );
    }
  };

  const yFar = Math.max(22, Math.round(horY * 0.58));
  drawCumulusCloud(wrapCloudX(35, 1.1, 35), yFar, 0.62, PAL.cloudFar, PAL.cloudFar, PAL.cloudFarShade, PAL.cloudFarShade);
  drawCumulusCloud(wrapCloudX(165, 1.1, 35), yFar - 5, 0.72, PAL.cloudFar, PAL.cloudFar, PAL.cloudFarShade, PAL.cloudFarShade);
  drawCumulusCloud(wrapCloudX(290, 1.1, 35), yFar + 2, 0.58, PAL.cloudFar, PAL.cloudFar, PAL.cloudFarShade, PAL.cloudFarShade);

  const yMid = Math.max(16, Math.round(horY * 0.38));
  drawCumulusCloud(wrapCloudX(110, 2.4, 42), yMid, 0.85, PAL.cloudMidLight, PAL.cloudMidLight, PAL.cloudMidShade, PAL.cloudMidShade);
  drawCumulusCloud(wrapCloudX(255, 2.4, 42), yMid + 7, 0.78, PAL.cloudMidLight, PAL.cloudMidLight, PAL.cloudMidShade, PAL.cloudMidShade);

  const yNear = Math.max(12, Math.round(horY * 0.20));
  drawCumulusCloud(wrapCloudX(85, 4.2, 52), yNear + 3, 1.12, PAL.cloudNearHi, PAL.cloudNearMid, PAL.cloudNearShade, PAL.cloudNearDeep);
  drawCumulusCloud(wrapCloudX(230, 4.2, 52), yNear - 2, 0.96, PAL.cloudNearHi, PAL.cloudNearMid, PAL.cloudNearShade, PAL.cloudNearDeep);

  // 4. CORDILLERA LEJANA CON CRESTAS NEVADAS Y BRUMA
  const peaks: Array<[number, number, number, number]> = [
    [88, 38, 52, -3],
    [138, 28, 40, 2],
    [186, 44, 58, -4],
    [238, 32, 46, 3],
    [284, 24, 38, -2],
  ];
  for (const [pxPeak, hPeak, halfW, ridgeSkew] of peaks) {
    for (let dy = 0; dy < hPeak; dy++) {
      const y = horY - hPeak + dy;
      if (y < 0) continue;
      const prog = dy / hPeak;
      const span = Math.round(prog * halfW);
      const ridgeX = pxPeak + Math.round(prog * ridgeSkew);
      const leftW = Math.max(1, ridgeX - (pxPeak - span));
      const rightW = Math.max(1, (pxPeak + span) - ridgeX);

      rect(pxPeak - span, y, leftW + 1, 2, PAL.mtnFarLight);
      rect(ridgeX, y, rightW + 1, 2, PAL.mtnFarShade);

      if (prog < 0.28) {
        const snowLeft = Math.max(1, Math.round(leftW * 0.9));
        const snowRight = Math.max(1, Math.round(rightW * 0.75));
        rect(ridgeX - snowLeft, y, snowLeft + 1, 2, PAL.mtnSnowHi);
        rect(ridgeX, y, snowRight + 1, 2, PAL.mtnSnowShade);
      }
    }
  }
  rect(50, horY - 12, W - 50, 4, PAL.mtnHaze);
  for (let x = 50; x < W; x += 2) {
    rect(x, horY - 13, 1, 1, PAL.mtnHaze);
  }

  // 5. COLINAS VERDES Y BOSQUE LEJANO
  const hills: Array<[number, number, number]> = [
    [72, 13, 68],
    [172, 16, 84],
    [285, 13, 62],
  ];
  for (const [hx, hh, hRad] of hills) {
    for (let dy = 0; dy < hh; dy++) {
      const y = horY - hh + dy;
      const span = Math.round(Math.sqrt(dy / hh) * hRad);
      rect(hx - span, y, span * 2 + 1, 2, dy < 3 ? PAL.hillLight : dy < 7 ? PAL.hillMid : PAL.hillShade);
    }
  }

  for (let tx = 86; tx < 248; tx += 7) {
    const th = 5 + ((tx * 11) % 6);
    for (let dy = 0; dy < th; dy++) {
      const wRow = Math.max(1, Math.round((dy / th) * 5));
      const xStart = tx - Math.floor(wRow / 2);
      rect(xStart, horY - th + dy, wRow, 2, PAL.distantForest);
      if (wRow >= 2) {
        rect(xStart, horY - th + dy, 1, 2, PAL.distantForestHi);
      }
    }
  }

  // 6. VALLA RÚSTICA DE MADERA EN EL PLANO MEDIO
  const fenceStartX = 114;
  const fencePosts = [0, 22, 44, 66];
  rect(fenceStartX - 2, horY - 11, 72, 2, PAL.woodBase);
  rect(fenceStartX - 2, horY - 11, 72, 1, PAL.woodHi);
  rect(fenceStartX - 2, horY - 5, 72, 2, PAL.woodDark);
  for (const pxOff of fencePosts) {
    const fx = fenceStartX + pxOff;
    rect(fx, horY - 15, 3, 16, PAL.woodBase);
    rect(fx, horY - 15, 1, 16, PAL.woodHi);
    rect(fx + 2, horY - 14, 1, 15, PAL.woodDark);
    rect(fx + 1, horY - 10, 1, 1, PAL.stoneHi);
    rect(fx + 1, horY - 5, 1, 1, PAL.stoneHi);
    rect(fx + 2, horY + 1, 5, 2, PAL.leafDark);
  }

  // 7. SILUETA DEL HORIZONTE DEL CÉSPED (briznas meciéndose con la brisa)
  for (let x = 0; x < W; x += 2) {
    const h1 = ((x * 7 + 13) % 5) + 2;
    const localWave = Math.round(Math.sin(tSeg * 2.5 + x * 0.08) * 0.75);
    const sway = h1 >= 4 ? localWave : 0;
    rect(x + sway, horY - h1, 1, h1 + 1, PAL.leafBase);
    if ((x / 2) % 3 === 0) {
      const hDark = ((x * 3 + 5) % 4) + 2;
      rect(x + 1 + (hDark >= 4 ? localWave : 0), horY - hDark, 1, hDark + 1, PAL.leafDark);
    }
  }
  for (const mata of MATAS_HORIZONTE) {
    const color = mata.oscura ? PAL.leafDark : PAL.leafBase;
    const bx = Math.round(mata.x);
    const bh = Math.max(2, Math.round(mata.alto));
    const localWave = Math.round(Math.sin(tSeg * 2.6 + bx * 0.1) * 0.8);
    rect(bx - 2, horY - Math.round(bh * 0.7), 1, Math.round(bh * 0.7) + 1, color);
    rect(bx + localWave, horY - bh, 1, bh + 1, color);
    rect(bx + 2, horY - Math.round(bh * 0.75), 1, Math.round(bh * 0.75) + 1, color);
  }

  // Helper para follaje 16-bit con balanceo de brisa y estremecimiento de hojas
  const drawRichFoliage = (
    cx: number,
    cy: number,
    rxRad: number,
    ryRad: number,
    swayOffset: number = 0,
    phase: number = 0,
  ) => {
    const animCx = cx + swayOffset;
    const flutter = Math.sin(tSeg * 3.8 + phase);

    for (let dy = -ryRad - 1; dy <= ryRad + 1; dy++) {
      for (let dx = -rxRad - 1; dx <= rxRad + 1; dx++) {
        // Borde dentado con leve vibración de hojas en la periferia
        const leafFlutter =
          Math.abs(dx) > rxRad * 0.65 && Math.sin(tSeg * 4.5 + phase + dy * 0.7) > 0.45 ? 0.08 : 0;
        const tooth = ((Math.abs(dx * 5 + dy * 3) % 3) - 1) * 0.13 + leafFlutter;
        const norm = (dx * dx) / (rxRad * rxRad) + (dy * dy) / (ryRad * ryRad);

        if (norm <= 1.0 + tooth) {
          // Destellos especulares que titilan suavemente cuando el viento mueve las hojas
          const shimmer = flutter * 0.08;
          const lightVal = dx / rxRad + (dy / ryRad) * 1.25 - shimmer;
          let color: string = PAL.leafBase;

          if (lightVal < -0.78) {
            color = PAL.leafSpecular;
          } else if (lightVal < -0.52) {
            color = PAL.leafHi;
          } else if (lightVal < -0.28 && (dx + dy) % 2 === 0) {
            color = PAL.leafHi;
          } else if (lightVal > 0.58) {
            color = PAL.leafDark;
          } else if (lightVal > 0.24) {
            color = (dx + dy) % 2 === 0 ? PAL.leafDark : PAL.leafMid;
          }
          rect(animCx + dx, cy + dy, 1, 1, color);
        } else if (norm <= 1.22 + tooth && dy > -ryRad * 0.35) {
          rect(animCx + dx, cy + dy, 1, 1, PAL.outline);
        }
      }
    }
  };

  // Helper para ramas pixeladas con volumen 3D
  const drawRichBranch = (x0: number, y0: number, x1: number, y1: number, thickness: number) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    const half = Math.floor(thickness / 2);
    for (let i = 0; i <= steps; i++) {
      const t = steps === 0 ? 0 : i / steps;
      const px = Math.round(x0 + (x1 - x0) * t);
      const py = Math.round(y0 + (y1 - y0) * t);
      rect(px - half, py - half, thickness, thickness, PAL.barkBase);
      if (thickness >= 2) {
        rect(px - half, py - half, 1, 1, PAL.barkHi);
        rect(px + half, py + half, 1, 1, PAL.barkDark);
      }
    }
  };

  // 8. ROCA MUSGOSA JUNTO AL ARBUSTO DERECHO
  const rockX = 236;
  rect(rockX, horY - 6, 14, 7, PAL.stoneMid);
  rect(rockX + 2, horY - 8, 10, 3, PAL.stoneHi);
  rect(rockX + 1, horY - 7, 6, 2, PAL.leafBase);
  rect(rockX + 10, horY - 5, 4, 6, PAL.stoneDark);
  rect(rockX + 12, horY + 1, 5, 2, PAL.leafDark);

  // 9. ARBUSTO DERECHO CON MOVIMIENTO SUTIL DE BRISA Y FLORES
  const bushX = 264;
  rect(bushX - 16, horY + 1, 36, 3, PAL.leafDark);
  drawRichFoliage(bushX - 8, horY - 11, 14, 11, bushSwayX, 0.4);
  drawRichFoliage(bushX + 9, horY - 10, 13, 10, bushSwayX, 1.7);
  drawRichFoliage(bushX, horY - 21, 15, 13, bushSwayX, 2.9);
  rect(bushX - 6 + bushSwayX, horY - 19, 1, 1, '#FF5838');
  rect(bushX + 5 + bushSwayX, horY - 15, 1, 1, '#FF5838');
  rect(bushX - 11 + bushSwayX, horY - 9, 1, 1, '#FFE050');
  rect(bushX + 11 + bushSwayX, horY - 8, 1, 1, '#FFE050');

  // 10. ARBUSTO IZQUIERDO DE APOYO (también se mece ligeramente)
  const leftBushSway = Math.round(Math.sin(tSeg * 2.1 + 2.3) * 0.7);
  drawRichFoliage(15, horY - 7, 11, 8, leftBushSway, 1.2);
  drawRichFoliage(25, horY - 5, 8, 6, leftBushSway, 2.5);

  // 11. ÁRBOL DE LA IZQUIERDA (base anclada sin raíces visibles, ramas y copas animadas)
  const treeX = 44;
  // Sombra proyectada en el césped
  rect(treeX - 8, horY + 1, 24, 3, PAL.leafDark);

  for (let y = horY; y >= horY - 82; y--) {
    const hRel = horY - y;
    let w = 6;
    let offset = 0;
    if (hRel < 8) {
      // Base ligeramente ensanchada de forma natural (sin raíces sobresaliendo)
      w = 8 - Math.floor(hRel * 0.25);
    } else if (hRel < 35) {
      w = 6;
    } else if (hRel < 60) {
      w = 5;
      offset = -1;
    } else {
      w = 3;
      offset = -3;
    }

    // Flexión mínima en la parte superior del tronco con el viento
    const upperBend = hRel > 48 ? Math.round(treeSwayX * 0.5) : 0;
    const xLeft = treeX - Math.floor(w / 2) + offset + upperBend;
    rect(xLeft, y, w, 2, PAL.barkBase);
    rect(xLeft, y, 1, 2, PAL.barkHi);
    if (w >= 5) {
      rect(xLeft + w - 2, y, 1, 2, PAL.barkMid);
    }
    rect(xLeft + w - 1, y, 1, 2, PAL.barkDark);

    if (hRel > 4 && hRel < 52 && hRel % 6 === 0) {
      rect(xLeft + 2, y, 1, 3, PAL.barkDark);
    }
  }
  // Nudo oscuro en el tronco
  rect(treeX - 1, horY - 22, 2, 3, PAL.barkDark);
  rect(treeX - 2, horY - 22, 1, 2, PAL.barkHi);

  // Ramas siguiendo sutilmente el balanceo superior
  const tipSway = Math.round(treeSwayX * 0.6);
  drawRichBranch(treeX - 2, horY - 34, treeX - 22 + tipSway, horY - 56, 3);
  drawRichBranch(treeX - 14, horY - 48, treeX - 9 + tipSway, horY - 53, 1);
  drawRichBranch(treeX + 2, horY - 30, treeX + 24 + tipSway, horY - 50, 3);
  drawRichBranch(treeX + 14, horY - 41, treeX + 19 + tipSway, horY - 42, 1);
  drawRichBranch(treeX - 1 + tipSway, horY - 55, treeX + 15 + treeSwayX, horY - 72, 2);
  drawRichBranch(treeX - 3 + tipSway, horY - 66, treeX - 12 + treeSwayX, horY - 82, 2);
  drawRichBranch(treeX - 8 + tipSway, horY - 74, treeX - 13 + treeSwayX, horY - 74, 1);

  // 5 copas de follaje con movimiento orgánico desfasado por rama
  const swayAlt = Math.round(Math.sin(tSeg * 1.8 + 0.9) * 1.1);
  drawRichFoliage(treeX - 25, horY - 62, 14, 11, treeSwayX, 0.0);
  drawRichFoliage(treeX + 27, horY - 54, 15, 12, swayAlt, 1.3);
  drawRichFoliage(treeX + 3, horY - 67, 11, 9, tipSway, 2.1);
  drawRichFoliage(treeX + 17, horY - 78, 14, 11, treeSwayX, 3.0);
  drawRichFoliage(treeX - 11, horY - 90, 16, 13, swayAlt, 4.2);

  // Hojas sueltas planeando suavemente con el viento
  for (let i = 0; i < 4; i++) {
    const cycle = (tSeg * 0.28 + i * 0.25) % 1;
    const driftX = cycle * 14 + Math.sin(tSeg * 2.8 + i * 2.1) * 4;
    const lx = Math.round(treeX - 14 + i * 13 + driftX);
    const ly = Math.round(horY - 58 + cycle * 56);
    rect(lx, ly, 2, 1, i % 2 === 0 ? PAL.leafHi : PAL.leafBase);
  }

  // 12. PRADO EN PRIMER PLANO CON MATAS QUE CUBREN LA BASE DEL TRONCO Y ARBUSTOS
  const grassH = dirtY - horY;
  rect(0, horY, W, grassH + 1, PAL.leafBase);
  rect(0, horY, W, Math.max(2, Math.round(grassH * 0.24)), PAL.leafHi);
  for (let x = 0; x < W; x += 2) {
    rect(x, horY + Math.max(2, Math.round(grassH * 0.24)), 1, 1, PAL.leafHi);
  }
  rect(0, dirtY - 5, W, 6, PAL.leafMid);

  // Matas de hierba en la base del árbol y arbustos para integrarlos naturalmente en el suelo
  const baseTufts = [treeX - 5, treeX - 2, treeX + 2, treeX + 5, bushX - 10, bushX + 4, 18];
  for (const tx of baseTufts) {
    rect(tx, horY - 2, 1, 3, PAL.leafDark);
    rect(tx + 1 + grassSwayX, horY - 3, 1, 4, PAL.leafBase);
  }

  for (let x = 4; x < W - 4; x += 8) {
    const yOff = (x * 13) % Math.max(6, grassH - 7);
    const by = horY + 3 + yOff;
    const bladeWave = (x % 16 === 4) ? grassSwayX : 0;
    rect(x, by, 1, 3, PAL.leafDark);
    rect(x + 2 + bladeWave, by - 1, 1, 4, PAL.leafDark);
    if (x % 24 === 4) {
      rect(x + 1 + bladeWave, by - 1, 1, 1, '#FFFFFF');
      rect(x + 1 + bladeWave, by, 1, 1, '#FFE050');
    } else if (x % 32 === 12) {
      rect(x + 1 + bladeWave, by, 1, 1, '#FF6848');
    }
  }
  for (const briznas of BRIZNAS) {
    const color = briznas.oscura ? PAL.leafDark : PAL.leafSpecular;
    rect(
      Math.round(briznas.x),
      Math.round(horY + briznas.y),
      1,
      Math.max(1, Math.round(briznas.h)),
      color,
    );
  }

  // 13. TIERRA DEL PRIMER PLANO (limpia, sin raíces subterráneas, con guijarros superficiales)
  rect(0, dirtY, W, H - dirtY, PAL.dirtBase);
  rect(0, dirtY, W, 1, PAL.outline);
  rect(0, dirtY + 1, W, 2, PAL.dirtTop);
  for (let x = 0; x < W; x += 2) {
    const diente = (x * 5 + 3) % 3;
    if (diente > 0) {
      rect(x, dirtY + 1, 1, diente, PAL.leafDark);
    }
  }

  // Estrato inferior sutil en la base
  const deepY = dirtY + Math.round((H - dirtY) * 0.65);
  if (deepY < H) {
    rect(0, deepY, W, H - deepY, PAL.dirtDeep);
    for (let x = 0; x < W; x += 2) {
      rect(x, deepY - 1, 1, 1, PAL.dirtDeep);
    }
  }

  // Guijarros / piedras con relieve 3D
  const stones: Array<[number, number, number, number]> = [
    [20, dirtY + 14, 6, 3],
    [88, dirtY + 9, 5, 3],
    [154, dirtY + 18, 7, 4],
    [218, dirtY + 11, 5, 3],
    [286, dirtY + 16, 5, 3],
  ];
  for (const [sx, sy, sw, sh] of stones) {
    if (sy + sh >= H) continue;
    rect(sx, sy, sw, sh, PAL.stoneMid);
    rect(sx, sy, sw - 1, 1, PAL.stoneHi);
    rect(sx + 1, sy + sh - 1, sw - 1, 1, PAL.stoneDark);
  }

  for (const mota of MOTAS) {
    const mx = Math.round(mota.x);
    const my = Math.round(dirtY + mota.y);
    rect(mx, my, Math.max(1, Math.round(mota.w)), Math.max(1, Math.round(mota.h)), PAL.dirtDark);
    rect(mx, my - 1, Math.max(1, Math.round(mota.w)), 1, PAL.dirtTop);
  }

  ctx.restore();
}

let hierbaCache: HTMLCanvasElement | null = null;

/**
 * Hierba de primer plano cacheada: es estática por tamaño de lienzo (sin
 * `now`), así que se regenera solo al cambiar el tamaño y el resto de
 * frames es un solo `drawImage` con transparencia.
 */
export function drawForegroundGrass(ctx: CanvasRenderingContext2D): void {
  const { width, height } = ctx.canvas;
  if (width <= 0 || height <= 0 || typeof document === 'undefined') {
    drawForegroundGrassUncached(ctx);
    return;
  }
  if (!hierbaCache || hierbaCache.width !== width || hierbaCache.height !== height) {
    const cache = hierbaCache ?? document.createElement('canvas');
    cache.width = width;
    cache.height = height;
    hierbaCache = cache;
    const bctx = cache.getContext('2d');
    if (!bctx) {
      drawForegroundGrassUncached(ctx);
      return;
    }
    bctx.imageSmoothingEnabled = false;
    drawForegroundGrassUncached(bctx);
  }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(hierbaCache!, 0, 0);
  ctx.restore();
}

/**
 * Hierba en primer plano (se dibuja DESPUÉS del perro): franja densa estilo NES
 * con borde superior dentado, matas orgánicas escalonadas con brillo en las
 * puntas y transición pixelada (dithering) hacia la tierra.
 */
function drawForegroundGrassUncached(ctx: CanvasRenderingContext2D): void {
  const { width, height } = ctx.canvas;
  const escalaX = width / 320;
  const escalaY = height / 240;
  const pxW = Math.max(1, Math.round(escalaX));
  const pxH = Math.max(1, Math.round(escalaY));

  const raizY = Math.round(height * 0.865);

  // Paleta de 3 tonos para dar volumen y luz estilo NES
  const verdeOscuro = NES_PALETTE.grassDark || '#005800';
  const verdeBase = NES_PALETTE.grass || '#00A800';
  const verdeLuz = '#58D854'; // Brillo en las puntas iluminadas
  const contorno = NES_PALETTE.black || '#000000';

  // Helper cuantizado a la rejilla virtual de 320x240
  const fillVirtual = (vx: number, vy: number, vw: number, vh: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(
      Math.round(vx * escalaX),
      Math.round(vy * escalaY),
      Math.max(1, Math.round(vw * escalaX)),
      Math.max(1, Math.round(vh * escalaY)),
    );
  };

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // 1. MASA BASE DE HIERBA DENSA (crea fondo continuo de sierra pixelada)
  const baseVirtualY = 208; // Equivale a ~0.865 * 240
  for (let vx = 0; vx < 320; vx += 2) {
    // Altura determinista tipo diente de sierra usando funciones trigonométricas enteras
    const onda = Math.abs(Math.sin(vx * 0.19) + Math.cos(vx * 0.43)) * 3.5;
    const hBase = Math.max(3, Math.round(4 + onda));
    fillVirtual(vx, baseVirtualY - hBase, 2, hBase + 2, verdeOscuro);

    // Puntos de luz dispersos en la masa trasera
    if ((vx / 2) % 3 === 0) {
      fillVirtual(vx, baseVirtualY - hBase, 1, 2, verdeBase);
    }
  }

  // 2. MATAS ALTAS ESCULPIDAS (abanico de briznas escalonadas con luz y sombra)
  for (const mata of MATAS_PRIMER_PLANO) {
    const bx = Math.round(mata.x);
    const alto = Math.max(6, Math.round(mata.alto));
    const inc = mata.inclinacion; // -1, 0, +1 aprox.
    const colorPrincipal = mata.oscura ? verdeOscuro : verdeBase;
    const colorPunta = mata.oscura ? verdeBase : verdeLuz;

    // Brizna trasera de sombra (da grosor a la mata)
    const hSombra = Math.round(alto * 0.65);
    fillVirtual(bx - 1, baseVirtualY - hSombra, 3, hSombra, verdeOscuro);

    // Hoja lateral izquierda (curvada hacia afuera en pasos discretos)
    const hIzq = Math.round(alto * 0.72);
    for (let dy = 0; dy < hIzq; dy++) {
      const progreso = dy / hIzq; // 0 (base) -> 1 (punta)
      const curvaX = Math.round(-1 - progreso * 1.6 + inc * progreso * 0.4);
      fillVirtual(bx + curvaX, baseVirtualY - dy - 1, 1, 1, colorPrincipal);
    }

    // Hoja lateral derecha (curvada hacia afuera)
    const hDer = Math.round(alto * 0.68);
    for (let dy = 0; dy < hDer; dy++) {
      const progreso = dy / hDer;
      const curvaX = Math.round(1 + progreso * 1.6 + inc * progreso * 0.4);
      fillVirtual(bx + curvaX, baseVirtualY - dy - 1, 1, 1, colorPrincipal);
    }

    // Brizna central principal (más alta y afilada, con brillo en la punta)
    for (let dy = 0; dy < alto; dy++) {
      const progreso = dy / alto;
      const desvX = Math.round(inc * progreso * 1.8);
      // En la mitad inferior tiene grosor de 2px virtuales; arriba se afila a 1px
      const grosor = progreso < 0.55 ? 2 : 1;
      const colorBrizna = progreso > 0.78 ? colorPunta : colorPrincipal;
      fillVirtual(bx + desvX, baseVirtualY - dy - 1, grosor, 1, colorBrizna);
    }

    // Brizna secundaria corta de detalle en la base
    const hCorta = Math.max(3, Math.round(alto * 0.38));
    const ladoSec = inc >= 0 ? -2 : 2;
    fillVirtual(bx + ladoSec, baseVirtualY - hCorta, 1, hCorta, colorPunta);
  }

  // 3. TRANSICIÓN PIXELADA (DITHERING) EN LA LÍNEA DE RAÍCES
  // Une las raíces con la franja de tierra para evitar un corte horizontal duro
  ctx.fillStyle = verdeOscuro;
  for (let x = 0; x < width; x += pxW * 2) {
    ctx.fillRect(x, raizY, pxW, pxH);
    if ((x / (pxW * 2)) % 2 === 0) {
      ctx.fillRect(x + pxW, raizY + pxH, pxW, pxH);
    }
  }

  // Línea sutil de sombra en el arranque de las raíces
  ctx.fillStyle = contorno;
  for (let x = pxW; x < width; x += pxW * 4) {
    ctx.fillRect(x, raizY, pxW, Math.max(1, Math.round(pxH * 0.6)));
  }

  ctx.restore();
}

/** Las aves viven en su propio módulo (sprites en pixel art). */
export { drawDucks } from '../sprites/birds.ts';

const PERRO_CACHE = new Map<string, HTMLCanvasElement>();

export function drawDog(
  ctx: CanvasRenderingContext2D,
  dog: Dog | null,
  now: number,
  dogSkin: DogSkinId = 'cobrizo',
  ropaPerro: string | null = null,
): void {
  if (!dog) {
    return;
  }
  const { width, height } = ctx.canvas;

  // Resolución interna del sprite en píxeles virtuales (alta definición 16-bit: 64x44)
  const SPRITE_W = 68;
  const SPRITE_H = 46;

  // Escala en pantalla: cada píxel del sprite equivale a `px` píxeles reales
  const targetWidth = Math.max(72, width * 0.21);
  const px = Math.max(1, Math.round(targetWidth / 52));

  // Emergencia al recoger un ave entre la hierba
  const subidaRetrieving =
    dog.state === 'retrieving' && !dog.hasCaught
      ? Math.round(((1 - Math.min(1, (now - dog.stateSince) / 450)) * targetWidth * 0.35) / px) * px
      : 0;

  // Elevamos sobre la línea del césped para que se vea de cuerpo completo por encima
  const grassOffset = Math.round(height * 0.045);
  // Al quejarse («¡AUUU!») el perro salta del susto y se sacude: el desplazamiento
  // se aplica al volcar el sprite (fuera del buffer) para que siempre se mueva.
  const saltoYelp =
    dog.state === 'yelping' ? Math.round(Math.abs(Math.sin((now - dog.stateSince) / 95)) * px * 2.5) : 0;
  const sacudidaX = dog.state === 'yelping' ? Math.round(Math.sin(now / 45) * px * 0.8) : 0;
  const x = Math.round(dog.x * width) + sacudidaX;
  const y = Math.round(dog.y * height - grassOffset + subidaRetrieving) - saltoYelp;

  // Buffer cacheado por pose/frame: el sprite solo depende de los periodos
  // discretos de cada pose (110/115/75/130 ms), así que el pase de contorno
  // se calcula una vez por frame en vez de en cada render. La posición, la
  // emergencia y el espejo se aplican al volcar, fuera del buffer.
  const moviendose = Math.abs(dog.vx) > 0.001;
  const claveBase =
    dog.state === 'yelping'
      ? `yelp:${Math.floor(now / 110) % 2}`
      : dog.state === 'fleeing'
        ? `flee:${Math.floor(now / 75) % 2}`
        : dog.state === 'retrieving' && dog.hasCaught
          ? moviendose
            ? `carry-m:${Math.floor(now / 115) % 4}`
            : `carry-s:${Math.floor(now / 240) % 2}`
          : `walk:${Math.floor(now / 130) % 4}`;
  const clavePerro = `${dogSkin}|${ropaPerro ?? '-'}|${claveBase}`;
  let buf = PERRO_CACHE.get(clavePerro) ?? null;
  const bufCacheado = buf !== null;
  if (!buf) {
    buf = document.createElement('canvas');
    buf.width = SPRITE_W;
    buf.height = SPRITE_H;
    PERRO_CACHE.set(clavePerro, buf);
  }
  const bctx = buf.getContext('2d')!;
  bctx.imageSmoothingEnabled = false;

  if (!bufCacheado) {

  // Paleta rica de 16 bits estilo Duck Hunt / SNES (pelaje según skin)
  const skinPerro = DOG_SKINS[dogSkin];
  const C = {
    furMain: skinPerro.furMain,
    furLight: skinPerro.furLight,
    furDark: skinPerro.furDark,
    muzzle: skinPerro.muzzle,
    muzzleShade: skinPerro.muzzleShade,
    earBlack: '#141418', // Negro azulado para orejas y nariz
    earHighlight: '#383844', // Brillo sutil en la oreja negra
    collar: skinPerro.collar,
    gold: '#F8D830', // Chapa dorada del collar
    tongue: '#F87858', // Lengua salmón
    tongueDark: '#B83828', // Línea central de la lengua
    birdGreen: '#00A800', // Cabeza verde del pato
    birdGreenLight: '#58D854',
    birdBeak: '#F8B800', // Pico naranja/amarillo
    birdBody: '#24242C', // Plumaje oscuro del ala
    birdWing: '#FFFFFF', // Franja blanca del ala
    birdFeet: '#F87858', // Patas del ave
    outline: '#000000', // Contorno negro exterior
  };

  // Helpers que pintan strictly en píxeles enteros dentro del buffer
  const pRect = (gx: number, gy: number, gw: number, gh: number, color: string) => {
    bctx.fillStyle = color;
    bctx.fillRect(Math.round(gx), Math.round(gy), Math.round(gw), Math.round(gh));
  };

  const pEllipse = (cx: number, cy: number, rx: number, ry: number, color: string) => {
    bctx.fillStyle = color;
    const x0 = Math.floor(cx - rx);
    const x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry);
    const y1 = Math.ceil(cy + ry);
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const dx = (px + 0.5 - cx) / rx;
        const dy = (py + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1.0) {
          bctx.fillRect(px, py, 1, 1);
        }
      }
    }
  };

  const pPoly = (pts: Array<[number, number]>, color: string) => {
    bctx.fillStyle = color;
    let minX = SPRITE_W,
      maxX = 0,
      minY = SPRITE_H,
      maxY = 0;
    for (const [px, py] of pts) {
      if (px < minX) minX = Math.floor(px);
      if (px > maxX) maxX = Math.ceil(px);
      if (py < minY) minY = Math.floor(py);
      if (py > maxY) maxY = Math.ceil(py);
    }
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const xTest = px + 0.5;
        const yTest = py + 0.5;
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, yi] = pts[i];
          const [xj, yj] = pts[j];
          const intersect =
            yi > yTest !== yj > yTest && xTest < ((xj - xi) * (yTest - yi)) / (yj - yi + 1e-9) + xi;
          if (intersect) inside = !inside;
        }
        if (inside) bctx.fillRect(px, py, 1, 1);
      }
    }
  };

  // Helper para dibujar una pata articulada (muslo + caña + zarpa con dedos)
  const drawLeg = (
    hipX: number,
    hipY: number,
    kneeX: number,
    kneeY: number,
    pawX: number,
    pawY: number,
    colorMain: string,
    colorShadow: string,
    thickness = 3.2,
  ) => {
    // Muslo superior
    pPoly(
      [
        [hipX - thickness * 0.7, hipY],
        [hipX + thickness * 0.7, hipY],
        [kneeX + thickness * 0.5, kneeY],
        [kneeX - thickness * 0.5, kneeY],
      ],
      colorMain,
    );
    // Caña inferior
    pPoly(
      [
        [kneeX - thickness * 0.45, kneeY],
        [kneeX + thickness * 0.45, kneeY],
        [pawX + thickness * 0.45, pawY],
        [pawX - thickness * 0.45, pawY],
      ],
      colorMain,
    );
    // Zarpa delantera
    pEllipse(pawX + 1.2, pawY, 2.6, 1.5, colorMain);
    pRect(pawX + 2, pawY, 1, 1, colorShadow); // Separación de dedos
  };

  // =========================================================================
  // CONSTRUCCIÓN ANATÓMICA POR ESTADO
  // =========================================================================
  const groundY = 39;
  const isMoving = Math.abs(dog.vx) > 0.001;

  if (dog.state === 'yelping') {
    // --- POSE: SUSTO («¡AUUU!») — salto con patas colgando, ladrando ---
    const frame = Math.floor(now / 110) % 2;
    const jump = frame === 0 ? 0 : -2;
    const pataColgando = frame === 0 ? 0 : 2;

    // Patas colgando: no llegan al suelo porque el perro salta del susto
    drawLeg(14, 24 + jump, 13, 30 + jump + pataColgando, 12, groundY - 5 + pataColgando, C.furDark, C.outline, 3.2);
    drawLeg(17, 24 + jump, 16, 30 + jump, 15, groundY - 4 + pataColgando, C.furMain, C.furDark, 3.5);
    drawLeg(31, 25 + jump, 31, 30 + jump + pataColgando, 32, groundY - 5 + pataColgando, C.furDark, C.outline, 3.0);
    drawLeg(29, 25 + jump, 29, 30 + jump, 28, groundY - 4 + pataColgando, C.furMain, C.furDark, 3.3);

    // Cola metida entre las patas (susto)
    pPoly(
      [
        [12, 22 + jump],
        [15, 24 + jump],
        [13, 30 + jump],
        [10, 27 + jump],
      ],
      C.furMain,
    );

    // Torso erguido hacia atrás
    pEllipse(23, 22 + jump, 11, 6.5, C.furMain);
    pEllipse(22, 18 + jump, 8, 2.5, C.furLight);
    pEllipse(30, 23 + jump, 5, 5.5, C.furMain);

    // Collar rojo + chapa dorada
    pPoly(
      [
        [29, 15 + jump],
        [33, 15 + jump],
        [35, 22 + jump],
        [31, 22 + jump],
      ],
      C.collar,
    );
    pRect(34, 21 + jump, 2, 2, C.gold);

    // Cabeza echada hacia atrás, ladrando al cielo
    pEllipse(36, 12 + jump, 6.5, 5.5, C.furMain);
    pEllipse(36, 8 + jump, 4, 2, C.furLight);

    // Hocico apuntando arriba
    pEllipse(43, 10 + jump, 5.2, 3.2, C.muzzle);
    pEllipse(47, 8 + jump, 1.8, 1.4, C.earBlack); // Nariz

    // Boca: frame 0 muy abierta ladrando; frame 1 se cierra (alterna a 110 ms)
    if (frame === 0) {
      pEllipse(42, 14.5 + jump, 4.6, 3.4, C.earBlack);
      pEllipse(43, 15.8 + jump, 3.2, 2.0, C.tongue);
    } else {
      pEllipse(42, 13.5 + jump, 3.6, 1.6, C.earBlack);
      pEllipse(43, 14.2 + jump, 2.4, 0.9, C.tongue);
    }

    // Ojo apretado en aspa (dolor/susto)
    pRect(37, 10 + jump, 1, 1, C.earBlack);
    pRect(38, 11 + jump, 1, 1, C.earBlack);
    pRect(39, 10 + jump, 1, 1, C.earBlack);
    pRect(37, 12 + jump, 1, 1, C.earBlack);
    pRect(39, 12 + jump, 1, 1, C.earBlack);

    // Oreja pegada hacia atrás, oscilando con el frame
    pEllipse(31, 15 + jump + frame, 3.2, 6.0, C.earBlack);
    pRect(30, 11 + jump + frame, 1, 5, C.earHighlight);
  } else if (dog.state === 'retrieving' && dog.hasCaught) {
    // --- POSE: LLEVÁNDOSE EL AVE EN EL HOCICO (TROTE ORGULLOSO) ---
    const frame = isMoving ? Math.floor(now / 115) % 4 : Math.floor(now / 240) % 2;
    const bounce = frame % 2 === 0 ? 0 : -1;
    const stride = isMoving ? [0, 3, 0, -3][frame] : 0;

    // Patas lejanas (oscuras)
    drawLeg(14, 24, 12 - stride, 31, 11 - stride * 1.3, groundY, C.furDark, C.outline, 3.2);
    drawLeg(31, 24, 32 + stride, 31, 33 + stride * 1.3, groundY, C.furDark, C.outline, 3.0);

    // Cola erguida alegre
    pPoly(
      [
        [10, 20 + bounce],
        [13, 22 + bounce],
        [6, 12 + bounce],
        [4, 13 + bounce],
      ],
      C.furMain,
    );

    // Torso atlético y pecho sacado con orgullo
    pEllipse(22, 22 + bounce, 11, 6.2, C.furMain);
    pEllipse(21, 17.5 + bounce, 8, 2.2, C.furLight);
    pEllipse(30, 22 + bounce, 5.5, 5.5, C.furMain);

    // Patas cercanas (cobrizas con luz)
    drawLeg(16, 24 + bounce, 15 + stride, 31, 15 + stride * 1.3, groundY, C.furMain, C.furDark, 3.5);
    drawLeg(30, 24 + bounce, 30 - stride, 31, 31 - stride * 1.3, groundY, C.furMain, C.furDark, 3.3);

    // Collar rojo + chapa dorada
    pPoly(
      [
        [29, 14 + bounce],
        [33, 14 + bounce],
        [35, 21 + bounce],
        [31, 21 + bounce],
      ],
      C.collar,
    );
    pRect(34, 20 + bounce, 2, 2, C.gold);

    // Cabeza alta y orgullosa
    pEllipse(37, 13 + bounce, 6.5, 5.5, C.furMain);
    pEllipse(37, 9 + bounce, 4, 2, C.furLight);

    // Hocico blanco sujeto al ave
    pEllipse(45, 13.5 + bounce, 5.0, 3.3, C.muzzle);
    pEllipse(49, 11.5 + bounce, 1.8, 1.4, C.earBlack); // Nariz

    // Ojo cerrado contento (^)
    pRect(38, 11 + bounce, 1, 1, C.earBlack);
    pRect(39, 10 + bounce, 2, 1, C.earBlack);
    pRect(41, 11 + bounce, 1, 1, C.earBlack);

    // Oreja negra caída
    pEllipse(33, 16 + bounce, 3.2, 7.0, C.earBlack);
    pRect(32, 12 + bounce, 1, 6, C.earHighlight);

    // El ave llevada NO se dibuja aquí: se pinta encima con su sprite y
    // especie reales (`drawDucks` sobre el perro), colgando de la boca.
  } else if (dog.state === 'fleeing') {
    // --- POSE: SORPRESA / HUYENDO (orejas alzadas, ojos grandes, lengua fuera) ---
    const frame = Math.floor(now / 75) % 2;
    const jump = frame === 0 ? 0 : -2;

    // Patas traseras impulsándose
    drawLeg(13, 25 + jump, 9, 31 + jump, 7, groundY + jump, C.furDark, C.outline, 3.2);
    drawLeg(16, 25 + jump, 13, 31 + jump, 12, groundY + jump, C.furMain, C.furDark, 3.5);
    // Patas delanteras estiradas al frente
    drawLeg(32, 25 + jump, 36, 30 + jump, 39, groundY - 1 + jump, C.furDark, C.outline, 3.0);
    drawLeg(30, 26 + jump, 34, 31 + jump, 37, groundY + jump, C.furMain, C.furDark, 3.3);

    // Cola vertical tiesa del susto
    pRect(10, 11 + jump, 2, 11, C.furMain);

    // Torso inclinado hacia adelante
    pEllipse(22, 23 + jump, 11, 6.2, C.furMain);
    pEllipse(21, 18.5 + jump, 8, 2.2, C.furLight);

    // Collar rojo
    pPoly(
      [
        [30, 16 + jump],
        [33, 16 + jump],
        [35, 23 + jump],
        [32, 23 + jump],
      ],
      C.collar,
    );

    // Orejas levantadas hacia arriba por la sorpresa
    pEllipse(34, 6 + jump, 2.2, 5.5, C.earBlack);
    pEllipse(38, 6 + jump, 2.2, 5.5, C.earBlack);
    pRect(34, 4 + jump, 1, 5, C.furMain);
    pRect(38, 4 + jump, 1, 5, C.furMain);

    // Cabeza
    pEllipse(38, 15 + jump, 6.5, 5.8, C.furMain);

    // Ojo blanco muy abierto mirando al frente
    pEllipse(40, 13 + jump, 2.8, 3.4, C.muzzle);
    pRect(41, 12 + jump, 2, 2, C.earBlack); // Pupila

    // Hocico blanco con nariz y lengua colgando
    pEllipse(46, 15.5 + jump, 4.8, 3.0, C.muzzle);
    pEllipse(50, 14 + jump, 1.8, 1.4, C.earBlack); // Nariz
    pEllipse(45, 20.5 + jump, 2.0, 3.5, C.tongue); // Lengua
    pRect(45, 19 + jump, 1, 3, C.tongueDark);
  } else {
    // --- POSE: CAMINANDO / RASTREANDO (sabueso olfateando el suelo) ---
    const frame = Math.floor(now / 130) % 4;
    const headBob = frame === 1 || frame === 3 ? 1 : 0;
    const stride = [0, 3, 0, -3][frame];

    // 1. Patas lejanas (sombra oscura `furDark`)
    drawLeg(14, 24, 12 - stride, 31, 11 - stride * 1.2, groundY, C.furDark, C.outline, 3.2);
    drawLeg(30, 26, 31 + stride, 32, 32 + stride * 1.2, groundY, C.furDark, C.outline, 3.0);

    // 2. Cola de sabueso levantada en diagonal
    pPoly(
      [
        [10, 20],
        [13, 22],
        [6, 12 + (frame % 2)],
        [4, 13 + (frame % 2)],
      ],
      C.furMain,
    );

    // 3. Torso agachado hacia adelante (cadera alta, pecho bajo)
    pPoly(
      [
        [11, 20],
        [20, 18],
        [33, 22 + headBob],
        [32, 29 + headBob],
        [16, 28],
        [11, 25],
      ],
      C.furMain,
    );
    // Luz cálida en el lomo
    pPoly(
      [
        [13, 19.5],
        [21, 18],
        [30, 21 + headBob],
        [21, 20.5],
      ],
      C.furLight,
    );

    // 4. Patas cercanas (cobrizo principal)
    drawLeg(16, 24, 15 + stride, 31, 15 + stride * 1.2, groundY, C.furMain, C.furDark, 3.5);
    drawLeg(29, 26, 29 - stride, 32, 30 - stride * 1.2, groundY, C.furMain, C.furDark, 3.3);

    // 5. Collar rojo con chapa dorada en el cuello inclinado
    pPoly(
      [
        [31, 20 + headBob],
        [34, 20 + headBob],
        [33, 28 + headBob],
        [30, 28 + headBob],
      ],
      C.collar,
    );
    pRect(32, 27 + headBob, 2, 2, C.gold);

    // 6. Cabeza de sabueso baja rastreando
    pEllipse(39, 23 + headBob, 6.5, 5.5, C.furMain);
    pEllipse(40, 19 + headBob, 3.8, 1.8, C.furLight); // Frente

    // Ceja fruncida + ojo mirando al frente/suelo
    pRect(40, 20 + headBob, 4, 1, C.earBlack);
    pEllipse(42, 22 + headBob, 2.0, 2.2, C.muzzle);
    pRect(43, 21 + headBob, 1, 2, C.earBlack);

    // Hocico blanco largo pegado al suelo con sombra inferior y bigotes
    pEllipse(48, 25 + headBob, 5.5, 3.5, C.muzzle);
    pEllipse(48, 27.5 + headBob, 4.5, 1.2, C.muzzleShade);
    pEllipse(53, 23.5 + headBob, 2.0, 1.6, C.earBlack); // Nariz grande

    // Mejilla/papada caída característica del perro de Duck Hunt
    pEllipse(42, 26.5 + headBob, 2.8, 3.0, C.furMain);

    // Puntos de bigote en el hocico
    pRect(48, 25 + headBob, 1, 1, C.earBlack);
    pRect(50, 26 + headBob, 1, 1, C.earBlack);
    pRect(47, 27 + headBob, 1, 1, C.earBlack);

    // Oreja larga negra caída sobre la nuca y el cuello
    pEllipse(35, 24.5 + headBob, 3.4, 7.2, C.earBlack);
    pRect(34, 20 + headBob, 1, 7, C.earHighlight);
  }

  // Ropa cosmética equipada (Fase 4): se pinta sobre la pose ya dibujada y
  // antes del pase de contorno, con el ancla de cabeza/cuello/torso de cada
  // pose (los desplazos replican los de las ramas anteriores).
  if (ropaPerro) {
    let cabeza = { x: 39, y: 23 };
    let cuello = { x1: 30, x2: 34, y1: 20, y2: 28 };
    let torso = { x: 22, y: 23 };
    if (dog.state === 'yelping') {
      const salto = Math.floor(now / 110) % 2 === 0 ? 0 : -2;
      cabeza = { x: 36, y: 12 + salto };
      cuello = { x1: 29, x2: 35, y1: 15 + salto, y2: 22 + salto };
      torso = { x: 23, y: 22 + salto };
    } else if (dog.state === 'retrieving' && dog.hasCaught) {
      const fr = isMoving ? Math.floor(now / 115) % 4 : Math.floor(now / 240) % 2;
      const b = fr % 2 === 0 ? 0 : -1;
      cabeza = { x: 37, y: 13 + b };
      cuello = { x1: 29, x2: 35, y1: 14 + b, y2: 21 + b };
      torso = { x: 22, y: 22 + b };
    } else if (dog.state === 'fleeing') {
      const salto = Math.floor(now / 75) % 2 === 0 ? 0 : -2;
      cabeza = { x: 38, y: 15 + salto };
      cuello = { x1: 30, x2: 35, y1: 16 + salto, y2: 23 + salto };
      torso = { x: 22, y: 23 + salto };
    } else {
      const hb = Math.floor(now / 130) % 4;
      const bob = hb === 1 || hb === 3 ? 1 : 0;
      cabeza = { x: 39, y: 23 + bob };
      cuello = { x1: 30, x2: 34, y1: 20 + bob, y2: 28 + bob };
      torso = { x: 22, y: 23 };
    }
    if (ropaPerro === 'gorro') {
      pEllipse(cabeza.x - 1, cabeza.y - 4.5, 6.2, 3, '#DC2626');
      pRect(cabeza.x - 6, cabeza.y - 4, 12, 2, '#991B1B');
      pRect(cabeza.x + 3, cabeza.y - 3, 7, 2, '#DC2626');
      pEllipse(cabeza.x - 7, cabeza.y - 6, 2, 2, '#FFFFFF');
    } else if (ropaPerro === 'panuelo') {
      pPoly(
        [
          [cuello.x1 - 1, cuello.y1 + 1],
          [cuello.x2 + 1, cuello.y1 + 2],
          [cuello.x2, cuello.y2 - 1],
          [cuello.x1, cuello.y2 - 2],
        ],
        '#2563EB',
      );
      pEllipse(cuello.x2 + 1, cuello.y2 + 1, 2.2, 2.6, '#1D4ED8');
      pPoly(
        [
          [cuello.x2 + 1, cuello.y2 + 2],
          [cuello.x2 + 4, cuello.y2 + 1],
          [cuello.x2 + 3, cuello.y2 + 5],
        ],
        '#2563EB',
      );
      pRect(cuello.x1 + 1, cuello.y1 + 3, 1, 1, '#FFFFFF');
      pRect(cuello.x2 - 1, cuello.y1 + 5, 1, 1, '#FFFFFF');
      pRect(cuello.x1 + 2, cuello.y2 - 3, 1, 1, '#FFFFFF');
    } else if (ropaPerro === 'chullo') {
      pEllipse(cabeza.x - 1, cabeza.y - 4.5, 6.4, 3.4, '#7C3AED');
      pRect(cabeza.x - 7, cabeza.y - 3, 3, 8, '#7C3AED');
      pRect(cabeza.x + 4, cabeza.y - 3, 3, 8, '#7C3AED');
      pRect(cabeza.x - 7, cabeza.y + 4, 3, 2, '#FACC15');
      pRect(cabeza.x + 4, cabeza.y + 4, 3, 2, '#FACC15');
      pRect(cabeza.x - 6, cabeza.y - 4, 12, 2, '#5B21B6');
      pEllipse(cabeza.x - 7, cabeza.y - 6, 2, 2, '#FFFFFF');
    } else if (ropaPerro === 'poncho') {
      pPoly(
        [
          [torso.x - 11, torso.y - 3],
          [torso.x + 12, torso.y - 2],
          [torso.x + 9, torso.y + 9],
          [torso.x - 9, torso.y + 9],
        ],
        '#059669',
      );
      pEllipse(torso.x + 8, torso.y - 2, 3.5, 2.2, '#065F46');
      pRect(torso.x - 10, torso.y + 2, 20, 1, '#FACC15');
      pRect(torso.x - 9, torso.y + 5, 18, 1, '#B91C1C');
      for (let fx = torso.x - 9; fx <= torso.x + 9; fx += 3) {
        pRect(fx, torso.y + 9, 1, 2, '#FACC15');
      }
    }
  }

  // =========================================================================
  // PASE AUTOMÁTICO DE CONTORNO NEGRO DE 1 PÍXEL (ESTILO SPRITE 16-BIT)
  // =========================================================================
  const imgData = bctx.getImageData(0, 0, SPRITE_W, SPRITE_H);
  const data = imgData.data;
  const outlineMask = new Uint8Array(SPRITE_W * SPRITE_H);

  for (let py = 1; py < SPRITE_H - 1; py++) {
    for (let pxIdx = 1; pxIdx < SPRITE_W - 1; pxIdx++) {
      const idx = (py * SPRITE_W + pxIdx) * 4;
      // Si el píxel actual es transparente, revisamos si tiene algún vecino opaco
      if (data[idx + 3] === 0) {
        const up = data[((py - 1) * SPRITE_W + pxIdx) * 4 + 3] > 0;
        const down = data[((py + 1) * SPRITE_W + pxIdx) * 4 + 3] > 0;
        const left = data[(py * SPRITE_W + (pxIdx - 1)) * 4 + 3] > 0;
        const right = data[(py * SPRITE_W + (pxIdx + 1)) * 4 + 3] > 0;
        if (up || down || left || right) {
          outlineMask[py * SPRITE_W + pxIdx] = 1;
        }
      }
    }
  }

  bctx.fillStyle = C.outline;
  for (let py = 0; py < SPRITE_H; py++) {
    for (let pxIdx = 0; pxIdx < SPRITE_W; pxIdx++) {
      if (outlineMask[py * SPRITE_W + pxIdx]) {
        bctx.fillRect(pxIdx, py, 1, 1);
      }
    }
  }

  // Sombra sutil bajo las patas en el suelo
  if (dog.state !== 'fleeing') {
    bctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    bctx.fillRect(9, groundY + 2, 32, 1);
  }
  }

  // =========================================================================
  // VOLCADO AL CANVAS PRINCIPAL CON ESCALADO NÍTIDO
  // =========================================================================
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = false;
  ctx.translate(x, y);
  if ((dog.facing ?? (dog.vx < 0 ? -1 : 1)) < 0) {
    ctx.scale(-1, 1);
  }

  const drawW = SPRITE_W * px;
  const drawH = SPRITE_H * px;
  ctx.drawImage(buf, Math.round(-drawW * 0.42), Math.round(-drawH * 0.78), drawW, drawH);
  ctx.restore();

  if (dog.state === 'yelping') {
    // Estrellas de impacto orbitando la cabeza: se dibujan en cada frame (sin
    // caché) para que la reacción se vea en movimiento continuo.
    const t = Math.max(1, Math.round(px * 0.8));
    const e = Math.max(2, Math.round(px * 2.2));
    for (let i = 0; i < 3; i++) {
      const ang = now / 140 + (i * Math.PI * 2) / 3;
      const sxc = Math.round(x + Math.cos(ang) * drawH * 0.3);
      const syc = Math.round(y - drawH * 0.62 + Math.sin(ang) * drawH * 0.1);
      ctx.fillStyle = '#000000';
      ctx.fillRect(sxc - t, syc - e - 1, t * 2, e * 2 + 2);
      ctx.fillRect(sxc - e - 1, syc - t, e * 2 + 2, t * 2);
      ctx.fillStyle = '#ffd23e';
      ctx.fillRect(sxc - Math.max(1, t - 1), syc - e, Math.max(1, t - 1) * 2, e * 2);
      ctx.fillRect(sxc - e, syc - Math.max(1, t - 1), e * 2, Math.max(1, t - 1) * 2);
    }
  }

  // =========================================================================
  // BOCADILLO RETRO (ESTILO NES)
  // =========================================================================
  const textoBurbuja =
    dog.state === 'yelping'
      ? '¡AUUU! ¡AUUU!'
      : dog.state === 'retrieving' &&
          dog.hasCaught &&
          now - dog.stateSince < DOG_RETRIEVE_SHOW_MS
        ? '¡ATRAPADA!'
        : null;

  if (textoBurbuja) {
    const tamLetra = Math.max(10, Math.round(width * 0.018));
    ctx.font = `${tamLetra}px "Press Start 2P", monospace`;
    const anchoTexto = Math.ceil(ctx.measureText(textoBurbuja).width);
    const altoTexto = Math.max(20, Math.round(width * 0.032));
    const borde = Math.max(2, Math.round(px * 0.85));

    const wBox = Math.round(anchoTexto + borde * 8);
    const hBox = Math.round(altoTexto);
    const xBurbuja = Math.round(x - wBox / 2);
    const yBurbuja = Math.round(y - drawH * 0.85 - hBox / 2);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(xBurbuja, yBurbuja, wBox, hBox);

    ctx.fillStyle = '#000000';
    ctx.fillRect(xBurbuja, yBurbuja - borde, wBox, borde);
    ctx.fillRect(xBurbuja, yBurbuja + hBox, wBox, borde);
    ctx.fillRect(xBurbuja - borde, yBurbuja, borde, hBox);
    ctx.fillRect(xBurbuja + wBox, yBurbuja, borde, hBox);

    const dir = dog.facing ?? (dog.vx >= 0 ? 1 : -1);
    const xPunta = Math.round(x + dir * px * 7);
    const yBaseRabillo = yBurbuja + hBox;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(xPunta - borde * 2, yBaseRabillo, borde * 4, borde * 2);
    ctx.fillRect(xPunta - borde, yBaseRabillo + borde * 2, borde * 2, borde * 2);

    ctx.fillStyle = '#000000';
    ctx.fillRect(xPunta - borde * 3, yBaseRabillo + borde, borde, borde);
    ctx.fillRect(xPunta + borde * 2, yBaseRabillo + borde, borde, borde);
    ctx.fillRect(xPunta - borde * 2, yBaseRabillo + borde * 2, borde, borde * 2);
    ctx.fillRect(xPunta + borde, yBaseRabillo + borde * 2, borde, borde * 2);
    ctx.fillRect(xPunta - borde, yBaseRabillo + borde * 4, borde * 2, borde);

    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(textoBurbuja, Math.round(x), Math.round(yBurbuja + hBox / 2 + 1));
  }
}

/**
 * Mascota compañera equipada (Fase 4): la alpaca y la vizcacha trotan junto
 * al perro sobre el suelo; el halcón sobrevuela por encima. Cosmética pura:
 * no interactúa con el juego. Sin mascota o sin perro, no dibuja nada.
 */
export function drawMascota(
  ctx: CanvasRenderingContext2D,
  mascotaId: string | null,
  dog: Dog | null,
  now: number,
): void {
  if (!mascotaId || !dog) {
    return;
  }
  const { width, height } = ctx.canvas;
  const u = Math.max(2, Math.round(Math.min(width / 320, height / 240)));
  const dir = dog.facing ?? (dog.vx < 0 ? -1 : 1);
  const perroX = dog.x * width;
  const sueloY = dog.y * height - height * 0.045;
  const elipse = (cx: number, cy: number, rx: number, ry: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  const bloque = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  ctx.save();
  ctx.imageSmoothingEnabled = false;

  if (mascotaId === 'halcon') {
    const cx = perroX + Math.sin(now / 900) * u * 14 + dir * u * 6;
    const cy = sueloY - height * 0.3 + Math.sin(now / 280) * u * 3;
    const ala = Math.sin(now / 110);
    bloque(cx - dir * u * 7, cy + u, u * 3, u * 1.6, '#6B4226');
    for (const lado of [-1, 1] as const) {
      ctx.fillStyle = '#8B5A2B';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + lado * u * 9, cy - u * (2 + ala * 4));
      ctx.lineTo(cx + lado * u * 8, cy - u * (0.5 + ala * 4));
      ctx.closePath();
      ctx.fill();
    }
    elipse(cx, cy, u * 4, u * 2.1, '#A9713D');
    elipse(cx + dir * u * 4, cy - u, u * 1.9, u * 1.7, '#F5EFE0');
    bloque(cx + dir * u * 5.5, cy - u * 0.5, u * 1.6, u, '#F8B800');
    bloque(cx + dir * u * 4.4, cy - u * 1.6, u, u, '#111111');
  } else if (mascotaId === 'alpaca') {
    const cx = perroX + dir * width * 0.17;
    const salto = Math.abs(Math.sin(now / 180)) * u * 0.8;
    elipse(cx, sueloY + u, u * 7, u * 1.4, 'rgba(0, 0, 0, 0.3)');
    for (const dx of [-4.2, -1.4, 1.6, 4.2] as const) {
      bloque(cx + dx * u - u * 0.5, sueloY - u * 3.4 - salto, u, u * 3.4, '#E8E0CC');
    }
    elipse(cx, sueloY - u * 5 - salto, u * 6.2, u * 3.4, '#FFFFFF');
    elipse(cx - u * 3, sueloY - u * 7.6 - salto, u * 2, u * 1.4, '#FFFFFF');
    elipse(cx + u * 2.4, sueloY - u * 7.8 - salto, u * 2.2, u * 1.5, '#FFFFFF');
    bloque(cx + dir * u * 4 - u * 1.1, sueloY - u * 11.4 - salto, u * 2.2, u * 7, '#FFFFFF');
    elipse(cx + dir * u * 5.6, sueloY - u * 11.8 - salto, u * 2.3, u * 1.7, '#F5EFE0');
    bloque(cx + dir * u * 4.4, sueloY - u * 14 - salto, u * 1.1, u * 2.4, '#E8E0CC');
    bloque(cx + dir * u * 6.6, sueloY - u * 13.6 - salto, u * 1.1, u * 2, '#E8E0CC');
    bloque(cx + dir * u * 6, sueloY - u * 12.4 - salto, u, u, '#111111');
    elipse(cx + dir * u * 7.6, sueloY - u * 11.2 - salto, u * 0.9, u * 0.7, '#D8C8A8');
  } else if (mascotaId === 'vizcacha') {
    const cx = perroX + dir * width * 0.15;
    const salto = Math.abs(Math.sin(now / 160)) * u * 0.9;
    elipse(cx, sueloY + u, u * 5.6, u * 1.2, 'rgba(0, 0, 0, 0.3)');
    bloque(cx - dir * u * 6.4, sueloY - u * 1.6 - salto, u * 2.4, u * 1.2, '#9A8A70');
    elipse(cx, sueloY - u * 3.4 - salto, u * 5, u * 2.9, '#B8A88F');
    elipse(cx - dir * u, sueloY - u * 2.2 - salto, u * 3.2, u * 1.8, '#D8CCB4');
    for (const dx of [-2.6, 2.6] as const) {
      bloque(cx + dx * u - u * 0.5, sueloY - u * 1.8 - salto, u, u * 1.8, '#8A7A60');
    }
    elipse(cx + dir * u * 4.6, sueloY - u * 5.2 - salto, u * 2.5, u * 2.1, '#CBBFA6');
    for (const dx of [3.2, 5] as const) {
      ctx.fillStyle = '#A89878';
      ctx.beginPath();
      ctx.moveTo(cx + dx * u, sueloY - u * 6.4 - salto);
      ctx.lineTo(cx + (dx - 1.4) * u, sueloY - u * 11 - salto);
      ctx.lineTo(cx + (dx + 0.4) * u, sueloY - u * 11.2 - salto);
      ctx.closePath();
      ctx.fill();
    }
    bloque(cx + dir * u * 5.4, sueloY - u * 6 - salto, u, u, '#111111');
    elipse(cx + dir * u * 6.8, sueloY - u * 4.4 - salto, u * 0.8, u * 0.6, '#F8A8B8');
  }
  ctx.restore();
}

/**
 * Efecto de destello al disparar (Fase 4): forma según el efecto equipado,
 * con `progreso` 0→1 durante el flash de la mira. El clásico conserva el
 * cuadrado expansivo histórico.
 */
export function drawEfectoDisparo(
  ctx: CanvasRenderingContext2D,
  efectoId: string,
  cx: number,
  cy: number,
  radio: number,
  progreso: number,
  color: string,
): void {
  const p = Math.max(0, Math.min(1, progreso));
  ctx.save();
  ctx.globalAlpha = 1 - p;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, radio * 0.12);
  if (efectoId === 'chispa') {
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4 + p * 0.4;
      const r0 = radio * (0.6 + p * 0.6);
      const r1 = radio * (1.1 + p * 1.8);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }
  } else if (efectoId === 'anillo') {
    ctx.beginPath();
    ctx.arc(cx, cy, radio * (0.7 + p * 2.2), 0, Math.PI * 2);
    ctx.stroke();
  } else if (efectoId === 'estrella') {
    const exterior = radio * (1 + p * 1.5);
    const interior = radio * 0.45;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4 + p * 0.5 - Math.PI / 2;
      const r = i % 2 === 0 ? exterior : interior;
      const x = cx + Math.cos(ang) * r;
      const y = cy + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  } else if (efectoId === 'burbujas') {
    for (let i = 0; i < 5; i++) {
      const bx = cx + (i - 2) * radio * 0.55;
      const by = cy - p * radio * 2.4 - (i % 3) * radio * 0.35;
      const br = radio * (0.22 + (i % 3) * 0.09) * (1 - p * 0.3);
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(1.5, br), 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    const lado = Math.round(radio * (1 + p * 1.8)) * 2;
    ctx.strokeRect(cx - lado / 2, cy - lado / 2, lado, lado);
  }
  ctx.restore();
}
/**
 * Rachas de viento: trazos horizontales que cruzan el cielo en la dirección
 * del viento de la ronda, con longitud y alfa según su fuerza. Deterministas
 * por índice y tiempo (sin estado). Sin viento apreciable, no dibuja nada.
 */
export function drawWind(ctx: CanvasRenderingContext2D, wind: number, now: number): void {
  const magnitud = Math.abs(wind);
  if (magnitud < 0.015) {
    return;
  }
  const { width, height } = ctx.canvas;
  const direccion = wind > 0 ? 1 : -1;
  const cantidad = Math.round(6 + magnitud * 140);
  const largo = width * (0.02 + magnitud * 0.3);
  ctx.save();
  ctx.lineWidth = Math.max(1, width * 0.0015);
  for (let i = 0; i < cantidad; i++) {
    const semilla = i * 0.6180339887;
    const fraccionY = semilla - Math.floor(semilla);
    const progreso =
      (now * 0.00005 * (1 + magnitud * 10) * direccion + i * 0.37) % 1;
    const fraccionX = progreso < 0 ? progreso + 1 : progreso;
    const x = fraccionX * (width + largo * 2) - largo;
    const y = height * (0.06 + fraccionY * 0.5);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.1 + magnitud * 1.1})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + largo * direccion, y + largo * 0.08 * direccion);
    ctx.stroke();
  }
  ctx.restore();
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
    if (effect.combo && effect.combo >= 3) {
      ctx.font = `900 ${Math.max(13, width * 0.021) * escalaTexto}px system-ui, sans-serif`;
      ctx.lineWidth = Math.max(2, width * 0.003);
      ctx.strokeText(`🔥 RACHA ×${effect.combo}`, x, yBase - height * 0.07 * p + height * 0.045);
      ctx.fillStyle = `rgba(251, 146, 60, ${alfa})`;
      ctx.fillText(`🔥 RACHA ×${effect.combo}`, x, yBase - height * 0.07 * p + height * 0.045);
    }
  }
}

// --- SPRITE PIXEL ART DE BALA (14x7 px, apuntando a la derecha) ---
const BULLET_SPRITE_W = 14;
const BULLET_SPRITE_H = 7;

const BULLET_PALETTE: Record<string, string> = {
  K: '#101018', // Contorno negro 8-bit (igual que las aves)
  W: '#FFF4B0', // Brillo especular superior / núcleo caliente
  Y: '#F8D848', // Latón / oro claro
  B: '#F8B800', // Cobre / dorado medio
  D: '#B84800', // Sombra cobre oscuro / ranura (cannelure)
  R: '#F85018', // Fuego propulsor trasero
};

const BULLET_PIXELS: string[] = [
  '..KKKKKKKK....',
  '.KRYYYYYYYKK..',
  'KRRWWWWWWWWYKK',
  'KRRBBBBBDYYYYK',
  'KRRBBBBBDYYYKK',
  '.KRDDDDDDDKK..',
  '..KKKKKKKK....',
];

let bulletSpriteCache: HTMLCanvasElement | null = null;

function getBulletSprite(): HTMLCanvasElement {
  if (bulletSpriteCache) return bulletSpriteCache;

  const canvas = document.createElement('canvas');
  canvas.width = BULLET_SPRITE_W;
  canvas.height = BULLET_SPRITE_H;
  const bctx = canvas.getContext('2d')!;

  BULLET_PIXELS.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = BULLET_PALETTE[row[x]];
      if (color) {
        bctx.fillStyle = color;
        bctx.fillRect(x, y, 1, 1);
      }
    }
  });

  bulletSpriteCache = canvas;
  return canvas;
}

/**
 * Balas en vuelo (Fase 5B - Estilo Pixel Art 8-bit): sprite de proyectil
 * con contorno oscuro, reflejo especular, propulsión trasera y estela
 * de bloques pixelados escalados por profundidad Z.
 */
export function drawBullets(ctx: CanvasRenderingContext2D, bullets: Bullet[]): void {
  const { width, height } = ctx.canvas;
  const aPixeles = (p: Vec3) => {
    const s = project(p);
    return { x: s.x * width, y: s.y * height };
  };

  const sprite = getBulletSprite();

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  for (const bullet of bullets) {
    if (!bullet.alive) {
      continue;
    }

    const trail = bullet.trailPoints;
    const cabeza = aPixeles(bullet.position);
    const escalaZ = scaleAtZ(bullet.position.z);

    // 1. ESTELA PIXELADA (bloques cuadrados discretos de humo y chispas retro)
    if (trail.length > 1) {
      for (let i = 1; i < trail.length; i++) {
        const desde = aPixeles(trail[i - 1]);
        const hasta = aPixeles(trail[i]);
        const progreso = i / trail.length; // 0 (cola vieja) -> 1 (cerca de la bala)
        const escalaSeg = scaleAtZ(trail[i].z);

        // Tamaño del píxel de estela (cuantizado a enteros para mantener estética 8-bit)
        const pxSize = Math.max(2, Math.round(width * 0.0032 * escalaSeg * (0.4 + progreso * 0.8)));
        const pasos = Math.max(1, Math.ceil(Math.hypot(hasta.x - desde.x, hasta.y - desde.y) / (pxSize * 0.85)));

        for (let s = 0; s < pasos; s++) {
          const t = s / pasos;
          const x = Math.round((desde.x + (hasta.x - desde.x) * t) / pxSize) * pxSize;
          const y = Math.round((desde.y + (hasta.y - desde.y) * t) / pxSize) * pxSize;

          // Capa exterior: humo cálido / estela de aire
          if (progreso > 0.25) {
            ctx.fillStyle = progreso > 0.65
              ? 'rgba(248, 184, 0, 0.45)'
              : 'rgba(220, 220, 235, 0.30)';
            ctx.fillRect(
              x - Math.floor(pxSize * 0.5),
              y - Math.floor(pxSize * 0.5),
              pxSize,
              pxSize,
            );
          }

          // Núcleo brillante cercano a la bala (chispas cuadradas)
          if (progreso > 0.55) {
            const coreSize = Math.max(1, Math.floor(pxSize * 0.5));
            ctx.fillStyle = progreso > 0.82 ? '#FFF4B0' : '#F8D848';
            ctx.fillRect(
              x - Math.floor(coreSize * 0.5),
              y - Math.floor(coreSize * 0.5),
              coreSize,
              coreSize,
            );
          }
        }
      }
    }

    // 2. ÁNGULO DE TRAYECTORIA EN PANTALLA
    let angulo = -Math.PI / 4;
    if (trail.length >= 2) {
      const prev = aPixeles(trail[trail.length - 2]);
      const dx = cabeza.x - prev.x;
      const dy = cabeza.y - prev.y;
      if (Math.hypot(dx, dy) > 0.5) {
        angulo = Math.atan2(dy, dx);
      }
    } else if (trail.length === 1) {
      const prev = aPixeles(trail[0]);
      const dx = cabeza.x - prev.x;
      const dy = cabeza.y - prev.y;
      if (Math.hypot(dx, dy) > 0.5) {
        angulo = Math.atan2(dy, dx);
      }
    }

    // 3. ESCALA ENTERA / CUANTIZADA DEL SPRITE SEGÚN PROFUNDIDAD Z
    const anchoDeseado = Math.max(10, width * 0.018 * escalaZ);
    const pixelScale = Math.max(1, Math.round((anchoDeseado / BULLET_SPRITE_W) * 2) / 2);
    const w = Math.round(BULLET_SPRITE_W * pixelScale);
    const h = Math.round(BULLET_SPRITE_H * pixelScale);

    // 4. DESTELLO CRUZADO 8-BIT EN LA COLA (como el brillo del pato dorado)
    const p = Math.max(1, Math.round(pixelScale));
    const tailDist = w * 0.55;
    const tailX = Math.round(cabeza.x - Math.cos(angulo) * tailDist);
    const tailY = Math.round(cabeza.y - Math.sin(angulo) * tailDist);

    ctx.fillStyle = '#FFF4B0';
    ctx.fillRect(tailX - p * 2, tailY, p * 5, p);
    ctx.fillRect(tailX, tailY - p * 2, p, p * 5);

    // 5. DIBUJAR SPRITE DE BALA ROTADO SIN SUAVIZADO
    ctx.save();
    ctx.translate(Math.round(cabeza.x), Math.round(cabeza.y));
    ctx.rotate(angulo);
    ctx.drawImage(sprite, Math.round(-w * 0.55), Math.round(-h * 0.5), w, h);
    ctx.restore();
  }

  ctx.restore();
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
