import { useEffect, useRef } from 'react';
import type { Species } from '../game/config';
import { createDog, DOG_Y, type Dog } from '../game/dog';
import { createDuck, type Duck } from '../game/duck';
import { drawDog, drawDucks, drawForegroundGrass, drawMascota, drawScene3D } from '../game/render';
import type { DogSkinId } from '../game/skins';

/**
 * Fondo vivo de la pantalla de bienvenida: reutiliza el escenario pixel-art
 * del gameplay (`drawScene3D`: cielo, sol, nubes en parallax, árbol,
 * montañas, césped y tierra) con aves cruzando la pantalla (sprites reales
 * del juego con su ciclo de aleteo) y el perro patrullando la franja
 * inferior con pausas para olfatear. Todo detrás de la interfaz.
 *
 * El bucle rAF se cancela al desmontar (al pulsar JUGAR la welcome se
 * desmonta), así no quedan loops duplicados ni se gastan FPS en partida.
 * Con `prefers-reduced-motion` se dibuja un único fotograma estático.
 */

/** Reparto del spawner de aves: 45% pato, 40% paloma, 15% águila (protegida). */
function elegirEspecie(): Species {
  const r = Math.random();
  return r < 0.45 ? 'pato' : r < 0.85 ? 'paloma' : 'aguila';
}
const MAX_AVES = 4;

interface AveFondo {
  duck: Duck;
  /** Altura base del vuelo (deriva con vy); la y dibujada suma un bamboleo. */
  baseY: number;
  vy: number;
  fase: number;
}

interface WelcomeLiveBackgroundProps {
  /** Skin cosmética efectiva del perro (Fase 4). */
  dogSkin?: DogSkinId;
  /** Ropa equipada del perro (Tienda, Fase 4). */
  ropaPerro?: string | null;
  /** Mascota compañera equipada (Tienda, Fase 4). */
  mascota?: string | null;
}

export function WelcomeLiveBackground({
  dogSkin = 'cobrizo',
  ropaPerro = null,
  mascota = null,
}: WelcomeLiveBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }
    ctx.imageSmoothingEnabled = false;

    const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const ajustarTamano = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const escala = Math.min(dpr, 1920 / Math.max(1, window.innerWidth));
      canvas.width = Math.max(1, Math.round(window.innerWidth * escala));
      canvas.height = Math.max(1, Math.round(window.innerHeight * escala));
    };
    ajustarTamano();

    const inicio = performance.now();
    let siguienteId = 1;
    let proximoSpawn = inicio + 500;
    const aves: AveFondo[] = [];

    const spawnearAve = (now: number) => {
      const desdeIzquierda = Math.random() < 0.5;
      const species = elegirEspecie();
      const duck = createDuck(siguienteId++, now, {
        species,
        spawnSide: desdeIzquierda ? 'left' : 'right',
        round: 1,
        difficulty: 'normal',
      });
      duck.x = desdeIzquierda ? -0.07 : 1.07;
      duck.vx = (desdeIzquierda ? 1 : -1) * (0.055 + Math.random() * 0.04);
      duck.vy = 0;
      duck.z = 8 + Math.random() * 7;
      duck.state = 'flying';
      aves.push({
        duck,
        baseY: 0.12 + Math.random() * 0.36,
        vy: (Math.random() - 0.5) * 0.025,
        fase: Math.random() * Math.PI * 2,
      });
    };

    // Perro patrulla: camina de un lado a otro y se para a olfatear (pose
    // congelada + más hundido en la hierba) unos instantes cada tanto.
    const dog: Dog = createDog(inicio);
    dog.x = 0.18;
    dog.y = DOG_Y;
    dog.vx = 0.055;
    dog.facing = 1;
    dog.state = 'walking';
    dog.stateSince = inicio - 10_000;
    // WALK hacia la derecha; al salir por el borde espera 2 s y reaparece
    // por la izquierda. Cada 4-6 s se detiene 1.5 s a olfatear (SNIFF).
    let perroEsperando = false;
    let esperarHasta = 0;
    let proximaPausa = inicio + 4000 + Math.random() * 2000;
    let pausaHasta = 0;
    let pausaInicio = inicio;

    let raf = 0;
    let ultimo = inicio;

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - ultimo) / 1000));
      ultimo = now;

      drawScene3D(ctx, now);

      // Aves: spawnear periódicamente y cruzar con bamboleo suave.
      if (now >= proximoSpawn && aves.length < MAX_AVES) {
        spawnearAve(now);
        proximoSpawn = now + 1800 + Math.random() * 1700;
      }
      for (let i = aves.length - 1; i >= 0; i--) {
        const ave = aves[i];
        ave.duck.x += ave.duck.vx * dt;
        ave.baseY += ave.vy * dt;
        if (ave.baseY < 0.12 || ave.baseY > 0.48) {
          ave.vy *= -1;
          ave.baseY = Math.min(0.48, Math.max(0.12, ave.baseY));
        }
        ave.duck.y = ave.baseY + Math.sin(now / 900 + ave.fase) * 0.01;
        if (ave.duck.x < -0.14 || ave.duck.x > 1.14) {
          aves.splice(i, 1);
        }
      }
      drawDucks(ctx, aves.map((a) => a.duck), now);

      // Perro: WALK hacia la derecha con pausas SNIFF (pose congelada y más
      // hundido entre la hierba, como olfateando el suelo).
      let nowPerro = now;
      const olfateando = now < pausaHasta;
      if (perroEsperando) {
        dog.x = -0.15;
        if (now >= esperarHasta) {
          perroEsperando = false;
          dog.x = -0.08;
          proximaPausa = now + 4000 + Math.random() * 2000;
        }
      } else if (olfateando) {
        nowPerro = pausaInicio;
        dog.y = DOG_Y + 0.01;
      } else {
        dog.y = DOG_Y;
        dog.x += 0.045 * dt;
        if (dog.x > 1.08) {
          perroEsperando = true;
          esperarHasta = now + 2000;
          dog.x = -0.15;
        } else if (now >= proximaPausa) {
          pausaInicio = now;
          pausaHasta = now + 1500;
          proximaPausa = pausaHasta + 4000 + Math.random() * 2000;
        }
      }
      dog.vx = olfateando || perroEsperando ? 0 : 0.045;
      dog.facing = 1;
      drawDog(ctx, dog, nowPerro, dogSkin, ropaPerro);
      drawMascota(ctx, mascota, dog, nowPerro);
      drawForegroundGrass(ctx);

      raf = requestAnimationFrame(frame);
    };

    if (reducirMovimiento) {
      // Un solo fotograma estático (escena + dos aves + perro quieto).
      spawnearAve(inicio);
      spawnearAve(inicio);
      for (const ave of aves) {
        ave.duck.x = 0.25 + Math.random() * 0.5;
        ave.duck.y = ave.baseY;
      }
      drawScene3D(ctx, inicio);
      drawDucks(ctx, aves.map((a) => a.duck), inicio);
      drawDog(ctx, dog, inicio, dogSkin, ropaPerro);
      drawMascota(ctx, mascota, dog, inicio);
      drawForegroundGrass(ctx);
      const alRedimensionar = () => {
        ajustarTamano();
        drawScene3D(ctx, inicio);
        drawDucks(ctx, aves.map((a) => a.duck), inicio);
        drawDog(ctx, dog, inicio, dogSkin, ropaPerro);
        drawMascota(ctx, mascota, dog, inicio);
        drawForegroundGrass(ctx);
      };
      window.addEventListener('resize', alRedimensionar);
      return () => window.removeEventListener('resize', alRedimensionar);
    }

    raf = requestAnimationFrame(frame);
    const alRedimensionar = () => ajustarTamano();
    window.addEventListener('resize', alRedimensionar);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', alRedimensionar);
    };
  }, [dogSkin, ropaPerro, mascota]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <canvas id="bg-attract-canvas" ref={canvasRef} className="absolute inset-0 h-full w-full [image-rendering:pixelated]" />
      {/* Viñeta: contraste para tipografía y tarjetas sobre cielo y césped. */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(10,15,25,0.45)_0%,rgba(10,15,25,0.15)_45%,rgba(10,15,25,0.35)_100%)]" />
    </div>
  );
}
