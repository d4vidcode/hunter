import { useCallback, useEffect, useRef, useState } from 'react';

interface UseCameraResult {
  /** Ref para asignar al <video> que mostrará el feed de la cámara. */
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Callback ref para el <video>: reasigna el stream si el elemento se remonta. */
  setVideoRef: (element: HTMLVideoElement | null) => void;
  /** Stream activo de la cámara, o null si aún no se ha concedido permiso. */
  stream: MediaStream | null;
  /** Mensaje claro en español si la solicitud falla, o null si no hay error. */
  error: string | null;
  /** true cuando hay un stream de cámara activo. */
  isReady: boolean;
  /** true mientras se espera la respuesta de getUserMedia. */
  isRequesting: boolean;
  /** Pide permiso y abre la cámara. Devuelve true si tuvo éxito. */
  start: () => Promise<boolean>;
  /** Detiene todas las pistas y libera la cámara (apaga la luz). */
  stop: () => void;
}

/** Traduce los errores típicos de getUserMedia a mensajes claros en español. */
function mensajeErrorCamara(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError') {
      return 'Permiso de cámara denegado. Permítelo en el navegador y pulsa Reintentar.';
    }
    if (err.name === 'NotFoundError' || err.name === 'OverconstrainedError') {
      return 'No se encontró ninguna cámara disponible en este dispositivo.';
    }
    if (err.name === 'NotReadableError') {
      return 'La cámara está en uso por otra aplicación. Ciérrala y pulsa Reintentar.';
    }
  }
  return 'No se pudo acceder a la cámara.';
}

/**
 * Gestiona el acceso a la webcam: permiso, stream y liberación de recursos.
 * El <video> se muestra espejado desde el componente (scaleX(-1)) para que
 * el movimiento se sienta natural, como frente a un espejo.
 */
export function useCamera(): UseCameraResult {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestRef = useRef<Promise<boolean> | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isRequesting, setIsRequesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    // Si la cámara ya está abierta, no abrir una segunda (evita leaks de tracks).
    if (streamRef.current) {
      return true;
    }
    // Si ya hay una petición en curso, reutilizarla: dos getUserMedia
    // simultáneos pueden provocar NotReadableError en Chrome/Edge.
    if (requestRef.current) {
      return requestRef.current;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('La cámara requiere un contexto seguro (https:// o http://localhost).');
      return false;
    }

    setError(null);
    setIsRequesting(true);
    const request = (async (): Promise<boolean> => {
      // Intentos de constraints decrecientes: algunos drivers USB rechazan
      // 1280x720 con NotReadableError en vez de negociar otra resolución.
      const intentos: MediaTrackConstraints[] = [
        { width: 1280, height: 720 },
        { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        { facingMode: 'user' },
      ];
      let lastError: unknown = null;
      for (const constraints of intentos) {
        try {
          const mediaStream = await navigator.mediaDevices.getUserMedia({
            video: constraints,
            audio: false,
          });
          streamRef.current = mediaStream;
          setStream(mediaStream);
          return true;
        } catch (err) {
          lastError = err;
          // Denegado o inexistente: reintentar no ayuda, no insistir.
          if (
            err instanceof DOMException &&
            (err.name === 'NotAllowedError' || err.name === 'NotFoundError')
          ) {
            break;
          }
        }
      }
      setError(mensajeErrorCamara(lastError));
      return false;
    })();

    requestRef.current = request;
    try {
      return await request;
    } finally {
      requestRef.current = null;
      setIsRequesting(false);
    }
  }, []);

  // Asigna el stream al <video> en cuanto ambos existen (el elemento puede
  // montarse en un render posterior al de la obtención del permiso). Al ser
  // un callback ref, también cubre remontajes (p. ej. tras Game Over).
  const setVideoRef = useCallback((element: HTMLVideoElement | null) => {
    videoRef.current = element;
    if (element && streamRef.current) {
      element.srcObject = streamRef.current;
      void element.play().catch(() => undefined);
    }
  }, []);

  // Libera la cámara al desmontar el componente.
  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  return {
    videoRef,
    setVideoRef,
    stream,
    error,
    isReady: stream !== null,
    isRequesting,
    start,
    stop,
  };
}
