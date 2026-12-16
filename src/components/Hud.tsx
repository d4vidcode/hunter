import { memo } from 'react';
import type { VersusRivalHud } from '../game/versus';
import type { HudState } from '../types';

interface HudProps {
  hud: HudState;
  /** Marcador en directo del rival en el modo versus 1vs1 (null si no hay). */
  rival?: VersusRivalHud | null;
}

const MAX_LIVES = 3;
/** Casquillos visibles como máximo; el resto se indica con «+N». */
const MAX_BULLETS_SHOWN = 18;

/** Casquillo de escopeta/cartucho como elemento CSS (latón + cuerpo rojo). */
function Casquillo() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-3.5 w-1.5 flex-col overflow-hidden rounded-t-full shadow-sm sm:h-5 sm:w-2.5"
    >
      <span className="h-1 w-full bg-amber-300 sm:h-2" />
      <span className="h-2.5 w-full bg-red-600 sm:h-3" />
    </span>
  );
}

/**
 * HUD por esquinas (Fase 7): puntuación arriba a la izquierda, ronda arriba
 * en el centro, vidas arriba a la derecha y munición en casquillos bajo la
 * puntuación. Memoizado: solo se repinta si cambian sus valores visibles.
 */
export const Hud = memo(function Hud({ hud, rival = null }: HudProps) {
  const balasVisibles = Math.min(hud.municion, MAX_BULLETS_SHOWN);
  const balasOcultas = hud.municion - balasVisibles;
  const corazones = Array.from({ length: MAX_LIVES }, (_, i) => i < hud.vidas);
  const magnitudViento = Math.abs(hud.viento);
  const nivelViento = magnitudViento < 0.04 ? 0 : magnitudViento < 0.09 ? 1 : magnitudViento < 0.14 ? 2 : 3;
  const flechaViento = hud.viento > 0 ? '→' : '←';

  return (
    <header className="font-pixel pointer-events-none absolute inset-0 z-10 text-white">
      {/* Puntuación (arriba izquierda) + munición. */}
      <div className="absolute top-2 left-2 sm:top-5 sm:left-6">
        <div className="rounded-lg bg-black/40 px-2.5 py-1 shadow-lg backdrop-blur-sm sm:rounded-xl sm:bg-black/60 sm:px-4 sm:py-2">
          <span className="block text-[8px] tracking-widest text-white/80 uppercase sm:text-xs">
            Puntuación
          </span>
          <p className="text-lg leading-tight font-bold tabular-nums sm:text-3xl">
            {hud.puntuacion}
          </p>
        </div>
        <div
          className="mt-1 flex max-w-36 flex-wrap items-center gap-x-1 gap-y-1 rounded-lg bg-black/40 px-2 py-1 shadow-lg backdrop-blur-sm sm:mt-2 sm:max-w-52 sm:rounded-xl sm:bg-black/60 sm:px-3 sm:py-2"
          role="img"
          aria-label={`${hud.municion} balas restantes`}
        >
          {Array.from({ length: balasVisibles }, (_, i) => (
            <Casquillo key={i} />
          ))}
          {balasOcultas > 0 && <span className="text-[11px] font-bold sm:text-sm">+{balasOcultas}</span>}
          <span className="ml-1 text-[11px] font-bold tabular-nums sm:text-sm">×{hud.municion}</span>
        </div>
        {hud.racha >= 2 && (
          <p
            role="status"
            aria-label={`Racha de ${hud.racha} aciertos seguidos${hud.racha >= 3 ? ' con bonus de combo' : ''}`}
            className="mt-1 inline-block rounded-full bg-orange-500/85 px-2 py-px text-[10px] font-black text-white shadow-lg backdrop-blur-sm sm:mt-2 sm:px-3 sm:py-1 sm:text-sm"
          >
            🔥 RACHA ×{hud.racha}
          </p>
        )}
      </div>

      {/* Ronda (arriba centro) + patos y tiempo restantes. */}
      <div className="absolute top-2 left-1/2 -translate-x-1/2 text-center sm:top-5">
        <div className="rounded-lg bg-black/40 px-2.5 py-1 shadow-lg backdrop-blur-sm sm:rounded-xl sm:bg-black/60 sm:px-5 sm:py-2">
          <span className="block text-[8px] tracking-widest text-white/80 uppercase sm:text-xs">
            Ronda
          </span>
          <p className="text-lg leading-tight font-bold tabular-nums sm:text-3xl">{hud.ronda}</p>
        </div>
        <p
          className={`mt-1 inline-block rounded-full bg-black/40 px-2 py-px text-[10px] font-bold tabular-nums shadow-lg backdrop-blur-sm sm:mt-2 sm:bg-black/60 sm:px-3 sm:py-1 sm:text-sm ${!hud.sinTiempo && hud.tiempoRestante <= 5 ? 'text-red-400' : ''}`}
          aria-label={`${hud.patosRestantes} aves restantes, ${hud.sinTiempo ? 'sin límite de tiempo' : `${Math.max(0, Math.ceil(hud.tiempoRestante))} segundos`}`}
        >
          🦆 ×{hud.patosRestantes} ·{' '}
          {hud.sinTiempo ? '∞' : `${Math.max(0, Math.ceil(hud.tiempoRestante))}s`}
        </p>
        {nivelViento > 0 && (
          <p
            className="mt-1 ml-1.5 inline-block rounded-full bg-sky-700/80 px-2 py-px text-[10px] font-bold text-white shadow-lg backdrop-blur-sm sm:mt-2 sm:ml-2 sm:px-3 sm:py-1 sm:text-sm"
            aria-label={`Viento hacia la ${hud.viento > 0 ? 'derecha' : 'izquierda'}, fuerza ${nivelViento} de 3`}
          >
            🌬️ {flechaViento.repeat(nivelViento)}
          </p>
        )}
        {rival && (
          <p
            className="mt-1 inline-block max-w-[52vw] truncate align-middle rounded-full bg-purple-700/80 px-2 py-px text-[10px] font-bold text-white shadow-lg backdrop-blur-sm sm:mt-2 sm:max-w-none sm:px-3 sm:py-1 sm:text-sm"
            aria-label={
              rival.desconectado
                ? 'El rival se ha desconectado'
                : `Rival: ${rival.puntuacion} puntos, ronda ${rival.ronda}${rival.terminado ? ', partida terminada' : ''}`
            }
          >
            {rival.desconectado
              ? '⚔️ Rival desconectado'
              : `⚔️ Rival: ${rival.puntuacion} pts${rival.terminado ? ' ✓' : ''}`}
          </p>
        )}
      </div>

      {/* Vidas (arriba derecha). */}
      <div className="absolute top-2 right-2 sm:top-5 sm:right-6">
        <div className="rounded-lg bg-black/40 px-2.5 py-1 text-right shadow-lg backdrop-blur-sm sm:rounded-xl sm:bg-black/60 sm:px-4 sm:py-2">
          <span className="block text-[8px] tracking-widest text-white/80 uppercase sm:text-xs">
            Vidas
          </span>
          <p
            role="img"
            aria-label={`${hud.vidas} de ${MAX_LIVES} vidas`}
            className="text-lg leading-tight sm:text-3xl"
          >
            {corazones.map((lleno, i) => (
              <span key={i} aria-hidden="true" className={lleno ? 'text-red-500' : 'text-white/25'}>
                ♥
              </span>
            ))}
          </p>
        </div>
      </div>

      {/* Barra inferior NES: paneles cuadrados negros con borde blanco
          SHOT / HIT / SCORE sobre la tierra. Oculta en pantallas estrechas
          para no pisar los botones del escenario (la puntuación ya sale
          arriba a la izquierda). */}
      <div
        className="absolute bottom-4 left-1/2 hidden -translate-x-1/2 gap-2 min-[1024px]:flex"
        role="img"
        aria-label={`Disparos en la ronda: ${hud.disparosRonda}. Aciertos: ${hud.aciertosRonda} de ${hud.aciertosNecesarios} necesarios. Puntuación: ${hud.puntuacion}`}
      >
        <div className="border-2 border-white bg-black px-3 py-1.5 text-center shadow-[4px_4px_0_rgba(0,0,0,0.45)]">
          <span className="block text-[8px] tracking-widest text-nes-yellow uppercase">Shot</span>
          <p className="text-base leading-tight tabular-nums">{hud.disparosRonda}</p>
        </div>
        <div className="border-2 border-white bg-black px-3 py-1.5 text-center shadow-[4px_4px_0_rgba(0,0,0,0.45)]">
          <span className="block text-[8px] tracking-widest text-nes-yellow uppercase">Hit</span>
          <p
            className={`text-base leading-tight tabular-nums ${hud.aciertosRonda >= hud.aciertosNecesarios && hud.aciertosNecesarios > 0 ? 'text-nes-ui' : ''}`}
          >
            {hud.aciertosRonda}/{hud.aciertosNecesarios}
          </p>
        </div>
        <div className="border-2 border-white bg-black px-3 py-1.5 text-center shadow-[4px_4px_0_rgba(0,0,0,0.45)]">
          <span className="block text-[8px] tracking-widest text-nes-yellow uppercase">Score</span>
          <p className="text-base leading-tight tabular-nums">{hud.puntuacion}</p>
        </div>
      </div>
    </header>
  );
});
