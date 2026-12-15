/**
 * Efectos de sonido sintetizados con WebAudio (sin assets externos).
 * El contexto se crea perezosamente en el primer disparo; si el navegador
 * lo tiene suspendido, se reanuda. Todas las funciones respetan `muted`.
 */

let ctx: AudioContext | null = null;

/** Volumen maestro [0, 1] (Fase 6C): lo fija el panel de ajustes. */
let masterVolume = 1;

export function setMasterVolume(volume: number): void {
  masterVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 1));
}

function getContext(): AudioContext | null {
  try {
    if (!ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) {
        return null;
      }
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    return ctx;
  } catch {
    return null;
  }
}

/** Tono con barrido de frecuencia y envolvente suave. */
function tono(
  audio: AudioContext,
  desde: number,
  hasta: number,
  duracion: number,
  tipo: OscillatorType,
  volumen: number,
  retardo = 0,
): void {
  const t0 = audio.currentTime + retardo;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = tipo;
  osc.frequency.setValueAtTime(desde, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, hasta), t0 + duracion);
  gain.gain.setValueAtTime(volumen * masterVolume, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + duracion);
  osc.connect(gain).connect(audio.destination);
  osc.start(t0);
  osc.stop(t0 + duracion + 0.02);
}

/** Crea/reanuda el contexto de audio dentro de un gesto del usuario (Fase 8). */
export function precargarAudio(): void {
  getContext();
}

/** Disparo: ruido corto con filtro que baja (como el estampido de un juguete). */
export function playShootSound(muted: boolean): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    const duracion = 0.18;
    const buffer = audio.createBuffer(1, Math.floor(audio.sampleRate * duracion), audio.sampleRate);
    const datos = buffer.getChannelData(0);
    for (let i = 0; i < datos.length; i++) {
      datos[i] = (Math.random() * 2 - 1) * (1 - i / datos.length);
    }
    const fuente = audio.createBufferSource();
    fuente.buffer = buffer;
    const filtro = audio.createBiquadFilter();
    filtro.type = 'lowpass';
    const t0 = audio.currentTime;
    filtro.frequency.setValueAtTime(2200, t0);
    filtro.frequency.exponentialRampToValueAtTime(300, t0 + duracion);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.28 * masterVolume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duracion);
    fuente.connect(filtro).connect(gain).connect(audio.destination);
    fuente.start(t0);
  } catch {
    // Sin audio disponible: el juego sigue en silencio.
  }
}

/** Acierto: dos notas ascendentes breves. */
export function playHitSound(muted: boolean): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    tono(audio, 880, 880, 0.09, 'square', 0.08, 0.06);
    tono(audio, 1320, 1320, 0.14, 'square', 0.08, 0.15);
  } catch {
    // Sin audio disponible.
  }
}

/** Pato escapado: silbido descendente. */
export function playEscapeSound(muted: boolean): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    tono(audio, 900, 280, 0.35, 'sine', 0.12);
  } catch {
    // Sin audio disponible.
  }
}

/** Ronda superada: arpegio ascendente. */
export function playRoundClearSound(muted: boolean): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    tono(audio, 523, 523, 0.12, 'triangle', 0.12);
    tono(audio, 659, 659, 0.12, 'triangle', 0.12, 0.11);
    tono(audio, 784, 784, 0.22, 'triangle', 0.12, 0.22);
  } catch {
    // Sin audio disponible.
  }
}

/** Perro alcanzado: graznido descendente de burla. */
export function playDogLaughSound(muted: boolean): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    tono(audio, 500, 180, 0.3, 'square', 0.09);
    tono(audio, 420, 150, 0.25, 'square', 0.07, 0.12);
  } catch {
    // Sin audio disponible.
  }
}

/** Vida perdida / game over: descenso grave. */
export function playFailSound(muted: boolean): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    tono(audio, 392, 392, 0.16, 'sawtooth', 0.07);
    tono(audio, 294, 294, 0.16, 'sawtooth', 0.07, 0.15);
    tono(audio, 196, 147, 0.3, 'sawtooth', 0.07, 0.3);
  } catch {
    // Sin audio disponible.
  }
}
