import { useEffect, useRef } from 'react';

/** Delta máximo por frame (s): evita saltos al volver de una pestaña oculta. */
const MAX_DELTA_SECONDS = 0.05;

/**
 * Bucle de juego con requestAnimationFrame.
 * El callback recibe el delta-time en segundos (clampado). Al poner
 * isRunning a false se cancela el bucle; al reanudar, el último timestamp
 * se reinicia para que la simulación no dé un salto.
 */
export function useGameLoop(
  callback: (deltaTime: number) => void,
  isRunning: boolean = true,
): void {
  const callbackRef = useRef(callback);
  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!isRunning) {
      return;
    }

    let rafId = 0;
    let ultimoTimestamp = performance.now();

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const deltaTime = Math.min((now - ultimoTimestamp) / 1000, MAX_DELTA_SECONDS);
      ultimoTimestamp = now;
      callbackRef.current(deltaTime);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning]);
}
