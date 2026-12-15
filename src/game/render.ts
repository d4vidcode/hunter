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
}

/**
 * Paleta de cada variante de pato (brief §5 + dorado). El sombreado se hace
 * con veladuras blancas/negras sobre estos colores planos de la paleta NES.
 */
interface DuckPalette {
  head: string;
  body: string;
  belly: string;
  wing: string;
  speculum: string;
  tail: string;
  bill: string;
  billDark: string;
  /** Parche oscuro sobre la cabeza (variante C), o null. */
  cap: string | null;
  /** Dibujo oscuro sobre el lomo (variantes B/C), o null. */
  back: string | null;
}

const DUCK_PALETTES: DuckPalette[] = [
  // A: ánade real — cabeza verde, cuerpo negro con blanco, pico naranja.
  {
    head: '#00A800',
    body: '#000000',
    belly: '#FFFFFF',
    wing: '#000000',
    speculum: '#FFFFFF',
    tail: '#000000',
    bill: '#F8B800',
    billDark: '#A82800',
    cap: null,
    back: null,
  },
  // B: azul violáceo con alas extendidas y lomo oscuro.
  {
    head: '#0058F8',
    body: '#0058F8',
    belly: '#FFFFFF',
    wing: '#0058F8',
    speculum: '#000000',
    tail: '#0058F8',
    bill: '#F8B800',
    billDark: '#A82800',
    cap: null,
    back: '#000000',
  },
  // C: blanco y negro tipo ánade, pico amarillo.
  {
    head: '#FFFFFF',
    body: '#FFFFFF',
    belly: '#FFFFFF',
    wing: '#000000',
    speculum: '#FFFFFF',
    tail: '#000000',
    bill: '#F8B800',
    billDark: '#A82800',
    cap: '#000000',
    back: '#000000',
  },
];

const GOLDEN_DUCK_PALETTE: DuckPalette = {
  head: '#F8B800',
  body: '#F8B800',
  belly: '#F8B800',
  wing: '#A82800',
  speculum: '#D82800',
  tail: '#A82800',
  bill: '#D82800',
  billDark: '#A82800',
  cap: null,
  back: null,
};

/**
 * Pato detallado de perfil (mirando a la derecha) dibujado por código en un
 * espacio de 100×~50 unidades: cola en abanico, ala lejana y cercana por
 * capas con plumas y punta oscura, pecho blanco, anillo del cuello, cabeza
 * con brillo, pico en dos tonos con fosa nasal y ojo con punto de luz
 * (o en X si está abatido). `flap` ∈ [-1, 1] anima el aleteo.
 */
function drawDuckSprite(
  ctx: CanvasRenderingContext2D,
  ancho: number,
  paleta: DuckPalette,
  flap: number,
  hit: boolean,
): void {
  const u = ancho / 100;
  const elipse = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    rot: number,
    fill: string,
  ): void => {
    ctx.beginPath();
    ctx.ellipse(x * u, y * u, rx * u, ry * u, rot, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const poli = (pts: Array<[number, number]>, fill: string): void => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      if (i === 0) {
        ctx.moveTo(x * u, y * u);
      } else {
        ctx.lineTo(x * u, y * u);
      }
    });
    ctx.closePath();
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
    ctx.stroke();
  };

  // Ala lejana (detrás del cuerpo, semitransparente y retrasada).
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.translate(-2 * u, -6 * u);
  ctx.rotate(0.3 + flap * 0.55);
  elipse(-24, -4, 26, 9, -0.12, paleta.wing);
  elipse(-42, -5, 9, 5, -0.12, 'rgba(0, 0, 0, 0.6)');
  ctx.restore();
  ctx.globalAlpha = 1;

  // Cola en abanico de tres plumas.
  poli(
    [
      [-28, -6],
      [-52, -14],
      [-47, -3],
      [-54, 1],
      [-45, 6],
      [-50, 13],
      [-28, 10],
    ],
    paleta.tail,
  );

  // Cuerpo: lomo, dibujo del lomo si lo hay, vientre y pecho blancos.
  elipse(0, 1, 34, 19, -0.06, paleta.body);
  if (paleta.back) {
    elipse(-6, -7, 22, 9, -0.1, paleta.back);
  }
  elipse(7, 7, 25, 11.5, 0.05, paleta.belly);
  elipse(22, 0, 13, 12, 0, paleta.belly);

  // Cuello y anillo blanco.
  poli(
    [
      [16, -12],
      [32, -22],
      [37, -6],
      [23, 3],
    ],
    paleta.head,
  );
  poli(
    [
      [21, -1],
      [28, -11],
      [34, -5],
      [27, 5],
    ],
    '#FFFFFF',
  );

  // Cabeza con parche si lo hay y brillo superior.
  elipse(34, -16, 13, 12.5, 0, paleta.head);
  if (paleta.cap) {
    elipse(34, -21, 8, 4.5, -0.2, paleta.cap);
  }
  elipse(30, -21, 6, 3, -0.4, 'rgba(255, 255, 255, 0.25)');

  // Pico en dos tonos: culmen naranja, borde inferior oscuro, fosa nasal.
  poli(
    [
      [44, -20],
      [63, -15],
      [61, -11],
      [45, -12],
    ],
    paleta.bill,
  );
  poli(
    [
      [45, -12],
      [61, -11],
      [47, -8],
    ],
    paleta.billDark,
  );
  linea(46, -12, 60, -11.5, 'rgba(0, 0, 0, 0.45)', 1.2);
  elipse(51, -16, 2.2, 1.2, 0, 'rgba(0, 0, 0, 0.55)');

  // Ojo: punto de luz en vuelo; X si está abatido.
  if (hit) {
    linea(34.5, -22, 39.5, -17, '#000000', 1.8);
    linea(34.5, -17, 39.5, -22, '#000000', 1.8);
  } else {
    elipse(37, -19, 3, 3, 0, '#000000');
    elipse(38.1, -20.1, 1.1, 1.1, 0, '#FFFFFF');
  }

  // Ala cercana por capas: pluma principal, capa de plumas claras,
  // separación entre primarias, espejuelo y punta oscura.
  ctx.save();
  ctx.translate(-6 * u, -4 * u);
  ctx.rotate(0.18 + flap * 0.72);
  ctx.beginPath();
  ctx.moveTo(2 * u, 0);
  ctx.quadraticCurveTo(-18 * u, -13 * u, -44 * u, -7 * u);
  ctx.quadraticCurveTo(-47 * u, 0, -26 * u, 5 * u);
  ctx.quadraticCurveTo(-10 * u, 8 * u, 2 * u, 0);
  ctx.fillStyle = paleta.wing;
  ctx.fill();
  elipse(-20, -1, 17, 6, -0.08, 'rgba(255, 255, 255, 0.28)');
  linea(-12, -4, -38, -6, 'rgba(0, 0, 0, 0.35)', 1);
  linea(-12, 1, -36, 0, 'rgba(0, 0, 0, 0.35)', 1);
  elipse(-36, -3.5, 8, 3.2, -0.1, paleta.speculum);
  poli(
    [
      [-44, -7],
      [-50, -4],
      [-44, 1],
    ],
    'rgba(0, 0, 0, 0.65)',
  );
  ctx.restore();

  // Patas traseras recogidas bajo el vientre, con dedos.
  ctx.lineCap = 'round';
  linea(-4, 15, -16, 19, paleta.bill, 2.6);
  linea(-1, 16, -11, 22, paleta.bill, 2.6);
  linea(-16, 19, -20, 17, paleta.bill, 1.6);
  linea(-11, 22, -15, 24, paleta.bill, 1.6);
}

/**
 * Render del pato: sprite detallado por código (3 variantes de color según
 * el id + dorado), aleteo continuo con las dos alas (más rápido al escapar),
 * leve inclinación según la velocidad vertical y balanceo al batir. Se
 * espeja según la dirección de vuelo. El tamaño depende de la profundidad
 * Z y del ancho del canvas (relativo, válido a cualquier resolución).
 */
export function drawDucks(ctx: CanvasRenderingContext2D, ducks: Duck[], now: number): void {
  const { width, height } = ctx.canvas;

  for (const duck of ducks) {
    // Profundidad real (Z): lo cercano se ve grande y lo lejano, chico.
    const escalaProfundidad = scaleAtZ(duck.z);
    const periodoAleteo = duck.state === 'escaping' ? 110 : 170;
    const fase = ((now + duck.id * 97) / periodoAleteo) * Math.PI;
    const hit = duck.state === 'hit';
    const flap = hit ? 1 : Math.sin(fase);
    // Tamaño relativo al ancho del canvas (resolución adaptativa).
    const ancho = Math.max(20, width * 0.13) * escalaProfundidad;
    const paleta = duck.golden ? GOLDEN_DUCK_PALETTE : DUCK_PALETTES[((duck.id % 3) + 3) % 3];

    ctx.save();
    ctx.translate(duck.x * width, duck.y * height);
    if (hit) {
      ctx.rotate(0.7);
      ctx.globalAlpha = 0.85;
    } else {
      // Inclinación suave siguiendo el ascenso/descenso del vuelo.
      ctx.rotate(Math.max(-0.35, Math.min(0.35, duck.vy * 0.9)));
    }
    // El sprite mira a la derecha: espejar si vuela a la izquierda.
    ctx.scale(duck.vx >= 0 ? 1 : -1, 1);
    // Balanceo vertical acompasado con el aleteo.
    ctx.translate(0, Math.sin(fase) * ancho * 0.02);
    drawDuckSprite(ctx, ancho, paleta, flap, hit);
    if (duck.golden) {
      ctx.beginPath();
      ctx.arc(0, 0, ancho * 0.62, 0, Math.PI * 2);
      ctx.strokeStyle = NES_PALETTE.yellow;
      ctx.lineWidth = Math.max(2, width * 0.004);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Perro risueño (Fase 9): cruza el suelo con rebote al caminar; si le han
 * disparado, se ríe con bocadillo «¡JAJA!» antes de huir.
 */
export function drawDog(ctx: CanvasRenderingContext2D, dog: Dog | null, now: number): void {
  if (!dog) {
    return;
  }
  const { width, height } = ctx.canvas;
  const fontSize = Math.max(40, width * 0.085);
  const rebote = dog.state === 'walking' ? Math.abs(Math.sin(now / 160)) * height * 0.012 : 0;
  const x = dog.x * width;
  const y = dog.y * height - rebote;

  ctx.save();
  ctx.translate(x, y);
  if (dog.state === 'laughing') {
    ctx.rotate(Math.sin(now / 40) * 0.06);
  }
  // El emoji 🐕 mira a la izquierda: espejar si avanza a la derecha.
  ctx.scale(dog.vx >= 0 ? -1 : 1, 1);
  ctx.font = `${fontSize}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(dog.state === 'laughing' ? '🐶' : '🐕', 0, 0);
  ctx.restore();

  if (dog.state === 'laughing') {
    const texto = '¡JAJA!';
    ctx.font = `900 ${Math.max(14, width * 0.02)}px system-ui, sans-serif`;
    const anchoTexto = ctx.measureText(texto).width;
    const altoTexto = Math.max(22, width * 0.03);
    const yBurbuja = y - fontSize * 1.15;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath();
    ctx.rect(x - anchoTexto / 2 - 10, yBurbuja - altoTexto / 2, anchoTexto + 20, altoTexto);
    ctx.fill();
    ctx.fillStyle = '#7c2d12';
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
