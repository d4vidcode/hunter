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

/**
 * Ráfaga de ruido con filtro barrido y envolvente `volumen * (1-t)^exponente`,
 * a través de un compresor para que el estampido no sature. Base del tiro
 * (estruendo) y del golpe de impacto.
 */
function ruido(
  audio: AudioContext,
  duracion: number,
  frecDesde: number,
  frecHasta: number,
  tipo: BiquadFilterType,
  volumen: number,
  retardo = 0,
  exponente = 1,
): void {
  const t0 = audio.currentTime + retardo;
  const buffer = audio.createBuffer(
    1,
    Math.max(1, Math.floor(audio.sampleRate * duracion)),
    audio.sampleRate,
  );
  const datos = buffer.getChannelData(0);
  for (let i = 0; i < datos.length; i++) {
    datos[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / datos.length, exponente);
  }
  const fuente = audio.createBufferSource();
  fuente.buffer = buffer;
  const filtro = audio.createBiquadFilter();
  filtro.type = tipo;
  filtro.frequency.setValueAtTime(frecDesde, t0);
  filtro.frequency.exponentialRampToValueAtTime(Math.max(20, frecHasta), t0 + duracion);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(volumen * masterVolume, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + duracion);
  const compresor = audio.createDynamicsCompressor();
  compresor.threshold.value = -18;
  compresor.ratio.value = 12;
  compresor.attack.value = 0.003;
  compresor.release.value = 0.25;
  fuente.connect(filtro).connect(gain).connect(compresor).connect(audio.destination);
  fuente.start(t0);
}

/**
 * Disparo: estruendo general — crack agudo inicial, estampido de ruido grave
 * con barrido descendente y cuerpo subgrave. Fuerte y reconocible.
 */
export function playShootSound(muted: boolean): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    ruido(audio, 0.07, 6000, 2500, 'highpass', 0.45, 0, 1);
    ruido(audio, 0.34, 4200, 160, 'lowpass', 0.8, 0, 2.2);
    tono(audio, 160, 38, 0.28, 'sine', 0.5);
    tono(audio, 92, 40, 0.34, 'triangle', 0.32, 0.01);
  } catch {
    // Sin audio disponible: el juego sigue en silencio.
  }
}

/**
 * Impacto en ave abatible: golpe seco («thwack») + graznido descendente y
 * dos notas ascendentes de acierto. Distinto del estampido del tiro.
 */
export function playHitSound(muted: boolean, streak = 0): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    // Con racha (combo), las notas de acierto suben de tono: feedback de la escalada.
    const factor = 1 + Math.min(Math.max(0, streak), 12) * 0.045;
    ruido(audio, 0.14, 950, 170, 'lowpass', 0.55, 0, 1.6);
    tono(audio, 520, 140, 0.13, 'square', 0.16);
    tono(audio, 880 * factor, 880 * factor, 0.09, 'square', 0.1, 0.07);
    tono(audio, 1320 * factor, 1320 * factor, 0.16, 'square', 0.1, 0.16);
  } catch {
    // Sin audio disponible.
  }
}

/** Impacto en ave protegida: golpe sordo + zumbido descendente de error. */
export function playProtectedSound(muted: boolean): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    ruido(audio, 0.12, 520, 150, 'lowpass', 0.3, 0, 1.4);
    tono(audio, 220, 110, 0.18, 'sawtooth', 0.15);
    tono(audio, 165, 82, 0.24, 'sawtooth', 0.15, 0.13);
  } catch {
    // Sin audio disponible.
  }
}

/** Perro que atrapa el ave al caer: yap + golpe suave + dos notas de logro. */
export function playCatchSound(muted: boolean): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    tono(audio, 720, 260, 0.08, 'square', 0.14, 0.02);
    ruido(audio, 0.1, 700, 200, 'lowpass', 0.35, 0, 1.5);
    tono(audio, 660, 660, 0.09, 'square', 0.1, 0.08);
    tono(audio, 990, 990, 0.16, 'square', 0.1, 0.17);
  } catch {
    // Sin audio disponible.
  }
}

/** Perro olfateando: tres sorbos nasales cortos por ruido filtrado. */
export function playDogSniffSound(muted: boolean): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    ruido(audio, 0.07, 850, 420, 'bandpass', 0.16, 0, 2);
    ruido(audio, 0.07, 780, 380, 'bandpass', 0.14, 0.11, 2);
    ruido(audio, 0.09, 900, 360, 'bandpass', 0.15, 0.23, 2);
  } catch {
    // Sin audio disponible.
  }
}

/** Perro ladrando: dos ladridos cortos y ásperos (al aparecer / ver caer un ave). */
export function playDogBarkSound(muted: boolean): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    for (const retardo of [0, 0.17]) {
      ruido(audio, 0.09, 1400, 500, 'bandpass', 0.3, retardo, 1.5);
      tono(audio, 340, 130, 0.1, 'sawtooth', 0.16, retardo);
      tono(audio, 210, 110, 0.09, 'square', 0.1, retardo);
    }
  } catch {
    // Sin audio disponible.
  }
}

/** Quejido corto y descendente del perro. */
export function playDogYelpSound(muted: boolean): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    tono(audio, 900, 300, 0.2, 'sine', 0.12);
    tono(audio, 700, 240, 0.16, 'square', 0.06, 0.05);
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

/** Perro alcanzado: ladrido de sobresalto y dos quejidos descendentes («¡AUUU!»). */
export function playDogHurtSound(muted: boolean): void {
  if (muted) return;
  const audio = getContext();
  if (!audio) return;
  try {
    // Ladrido brusco inicial.
    ruido(audio, 0.08, 1500, 500, 'bandpass', 0.3, 0, 1.5);
    tono(audio, 360, 140, 0.09, 'sawtooth', 0.16, 0);
    // Dos quejidos «¡AUUU!» descendentes.
    tono(audio, 850, 320, 0.18, 'sine', 0.13, 0.1);
    tono(audio, 780, 280, 0.2, 'sine', 0.13, 0.3);
    tono(audio, 700, 260, 0.14, 'square', 0.05, 0.32);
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

// ===========================================================================
// Música de fondo procedural: progresión Am–F–C–G en bucle, sintetizada en
// directo. Cada ronda sube el tempo y añade capas (arpegio agudo, hats,
// melodía), así la música «aprieta» con el avance de la partida.
// ===========================================================================

/** Parámetros musicales por ronda: más tempo y más capas al avanzar. */
export function musicParamsForRound(round: number): { bpm: number; nivel: number } {
  const r = Math.max(1, Math.floor(Number.isFinite(round) ? round : 1));
  return {
    bpm: Math.min(168, 104 + (r - 1) * 6),
    nivel: Math.min(4, Math.floor((r - 1) / 2)),
  };
}

interface PasoMusica {
  rootMidi: number;
  tonos: number[];
}

const PROGRESION: PasoMusica[] = [
  { rootMidi: 45, tonos: [0, 3, 7] },
  { rootMidi: 41, tonos: [0, 4, 7] },
  { rootMidi: 48, tonos: [0, 4, 7] },
  { rootMidi: 43, tonos: [0, 4, 7] },
];

let musicBus: GainNode | null = null;
let musicTimer: number | null = null;
let musicRound = 1;
let musicStep = 0;
let musicNextTime = 0;

function midiAFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function musicTone(
  audio: AudioContext,
  freq: number,
  when: number,
  duracion: number,
  tipo: OscillatorType,
  volumen: number,
): void {
  if (!musicBus) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = tipo;
  osc.frequency.setValueAtTime(freq, when);
  gain.gain.setValueAtTime(volumen, when);
  gain.gain.exponentialRampToValueAtTime(0.001, when + duracion);
  osc.connect(gain).connect(musicBus);
  osc.start(when);
  osc.stop(when + duracion + 0.02);
}

function musicHat(audio: AudioContext, when: number, volumen: number): void {
  if (!musicBus) return;
  const buffer = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.04), audio.sampleRate);
  const datos = buffer.getChannelData(0);
  for (let i = 0; i < datos.length; i++) {
    datos[i] = (Math.random() * 2 - 1) * (1 - i / datos.length);
  }
  const fuente = audio.createBufferSource();
  fuente.buffer = buffer;
  const filtro = audio.createBiquadFilter();
  filtro.type = 'highpass';
  filtro.frequency.value = 6500;
  const gain = audio.createGain();
  gain.gain.value = volumen;
  fuente.connect(filtro).connect(gain).connect(musicBus);
  fuente.start(when);
}

function programarPaso(audio: AudioContext, step: number, when: number): void {
  const { bpm, nivel } = musicParamsForRound(musicRound);
  const pasoDur = 60 / bpm / 4;
  const acorde = PROGRESION[Math.floor(step / 16) % PROGRESION.length];
  const paso16 = step % 16;
  // Bajo: raíz en los tiempos; con nivel ≥2 también en contratiempos.
  if (paso16 % 4 === 0 || (nivel >= 2 && paso16 % 2 === 0)) {
    musicTone(audio, midiAFreq(acorde.rootMidi), when, pasoDur * 1.8, 'triangle', 0.16);
  }
  // Arpegio: tresillos ascendentes en corcheas.
  if (paso16 % 2 === 0) {
    const tono = acorde.tonos[Math.floor(paso16 / 2) % 3];
    const octava = nivel >= 1 && paso16 >= 8 ? 12 : 0;
    musicTone(
      audio,
      midiAFreq(acorde.rootMidi + 12 + tono + octava),
      when,
      pasoDur * 1.7,
      'triangle',
      nivel === 0 ? 0.05 : 0.065,
    );
  }
  // Melodía con nivel ≥2 (ronda 5+): notas largas en el 2º y 4º tiempo.
  if (nivel >= 2 && (paso16 === 6 || paso16 === 14)) {
    musicTone(
      audio,
      midiAFreq(acorde.rootMidi + 24 + acorde.tonos[2]),
      when,
      pasoDur * 3.5,
      'square',
      0.035,
    );
  }
  // Hats: desde nivel 1 suaves en contratiempo; nivel ≥3 en cada corchea.
  if (nivel >= 1 && paso16 % 4 === 2) {
    musicHat(audio, when, 0.05);
  }
  if (nivel >= 3 && paso16 % 2 === 1) {
    musicHat(audio, when, 0.035);
  }
  // Destello agudo con nivel máximo.
  if (nivel >= 4 && paso16 === 12) {
    musicTone(audio, midiAFreq(acorde.rootMidi + 36), when, pasoDur * 2, 'sine', 0.03);
  }
}

function programarMusica(audio: AudioContext): void {
  if (!musicBus) return;
  musicBus.gain.setTargetAtTime(0.8 * masterVolume, audio.currentTime, 0.15);
  while (musicNextTime < audio.currentTime + 0.32) {
    programarPaso(audio, musicStep, musicNextTime);
    const { bpm } = musicParamsForRound(musicRound);
    musicNextTime += 60 / bpm / 4;
    musicStep = (musicStep + 1) % 64;
  }
}

/**
 * Activa/pausa la música de fondo. Se llama desde la UI con el estado de la
 * partida: suena solo en `playing` sin pausa, y la ronda manda en tempo/capas.
 */
export function setBackgroundMusic(activa: boolean, round: number): void {
  musicRound = Math.max(1, Math.floor(Number.isFinite(round) ? round : 1));
  if (!activa) {
    if (musicTimer !== null) {
      window.clearInterval(musicTimer);
      musicTimer = null;
    }
    if (musicBus) {
      try {
        musicBus.disconnect();
      } catch {
        // Bus ya desconectado.
      }
      musicBus = null;
    }
    musicStep = 0;
    return;
  }
  const audio = getContext();
  if (!audio) return;
  try {
    if (!musicBus) {
      musicBus = audio.createGain();
      musicBus.gain.value = 0.8 * masterVolume;
      musicBus.connect(audio.destination);
    }
    if (musicTimer !== null) {
      return;
    }
    musicStep = 0;
    musicNextTime = audio.currentTime + 0.08;
    programarMusica(audio);
    musicTimer = window.setInterval(() => programarMusica(audio), 80);
  } catch {
    // Sin audio disponible: el juego sigue en silencio.
  }
}

/** Detiene la música de fondo (al salir de partida o desmontar). */
export function stopBackgroundMusic(): void {
  setBackgroundMusic(false, musicRound);
}
