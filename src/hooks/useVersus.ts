import { useCallback, useEffect, useRef, useState } from 'react';
import type { DataConnection, Peer } from 'peerjs';
import {
  generarCodigoSala,
  idPeerDeSala,
  normalizarCodigoSala,
  parseVersusMessage,
  type VersusMessage,
} from '../game/versus';

/** Estado de la sala versus (transporte WebRTC vía broker de PeerJS). */
export type VersusStatus = 'idle' | 'creating' | 'waiting' | 'joining' | 'connected' | 'error';

export type VersusRole = 'host' | 'guest';

interface UseVersusOptions {
  /** Mensajes validados del rival (ver parseVersusMessage). */
  onMessage?: (mensaje: VersusMessage) => void;
  /** Se invoca al abrirse el canal de datos con el rival. */
  onPeerConnected?: () => void;
}

const JOIN_TIMEOUT_MS = 12000;

/** Mensaje legible para errores típicos del broker/canal de PeerJS. */
function mensajeDeError(err: { type?: string } | undefined): string {
  switch (err?.type) {
    case 'peer-unavailable':
      return 'No se encontró ninguna sala con ese código. Revisa las letras e inténtalo de nuevo.';
    case 'unavailable-id':
      return 'Ese código de sala está en uso. Crea otra sala.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return 'Sin conexión con el servidor de salas. Revisa tu conexión a internet.';
    default:
      return 'No se pudo conectar con la sala. Inténtalo de nuevo.';
  }
}

/**
 * Transporte versus 1vs1 con PeerJS (WebRTC, broker en la nube de PeerJS):
 * el anfitrión registra su sala con un id derivado del código (`idPeerDeSala`)
 * y el invitado se conecta a ese id. PeerJS se carga de forma diferida
 * (`import('peerjs')`) para no engordar el bundle inicial.
 */
export function useVersus(options: UseVersusOptions = {}) {
  const [status, setStatus] = useState<VersusStatus>('idle');
  const [role, setRole] = useState<VersusRole | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [peerLeft, setPeerLeft] = useState(false);

  const peerRef = useRef<Peer | null>(null);
  const connRef = useRef<DataConnection | null>(null);
  // Token de sesión: invalida callbacks async tras cerrar/recrear la sala.
  const sesionRef = useRef(0);
  const onMessageRef = useRef(options.onMessage);
  const onPeerConnectedRef = useRef(options.onPeerConnected);
  useEffect(() => {
    onMessageRef.current = options.onMessage;
    onPeerConnectedRef.current = options.onPeerConnected;
  });

  const destruirPeer = useCallback(() => {
    try {
      connRef.current?.close();
    } catch {
      // Canal ya cerrado: sin efecto.
    }
    try {
      peerRef.current?.destroy();
    } catch {
      // Peer ya destruido: sin efecto.
    }
    connRef.current = null;
    peerRef.current = null;
  }, []);

  const conectarEventos = useCallback(
    (conn: DataConnection, sesion: number) => {
      conn.on('data', (data: unknown) => {
        if (sesionRef.current !== sesion) {
          return;
        }
        const mensaje = parseVersusMessage(data);
        if (mensaje) {
          onMessageRef.current?.(mensaje);
        }
      });
      conn.on('close', () => {
        if (sesionRef.current === sesion) {
          setPeerLeft(true);
        }
      });
      conn.on('iceStateChanged', (estado: string) => {
        if (sesionRef.current === sesion && (estado === 'disconnected' || estado === 'closed')) {
          setPeerLeft(true);
        }
      });
    },
    [],
  );

  const alConectar = useCallback((sesion: number) => {
    if (sesionRef.current !== sesion) {
      return;
    }
    setStatus('connected');
    setPeerLeft(false);
    onPeerConnectedRef.current?.();
  }, []);

  /** Crea una sala nueva y deja el código listo para enseñar al rival. */
  const createRoom = useCallback(async () => {
    if (peerRef.current) {
      return;
    }
    const sesion = ++sesionRef.current;
    const codigo = generarCodigoSala();
    setRole('host');
    setRoomCode(codigo);
    setError(null);
    setPeerLeft(false);
    setStatus('creating');
    const { Peer } = await import('peerjs');
    if (sesionRef.current !== sesion || peerRef.current) {
      return;
    }
    const peer = new Peer(idPeerDeSala(codigo));
    peerRef.current = peer;
    peer.on('open', () => {
      if (sesionRef.current === sesion) {
        setStatus((prev) => (prev === 'creating' ? 'waiting' : prev));
      }
    });
    peer.on('connection', (conn: DataConnection) => {
      if (sesionRef.current !== sesion) {
        conn.close();
        return;
      }
      connRef.current = conn;
      conectarEventos(conn, sesion);
      conn.on('open', () => alConectar(sesion));
    });
    peer.on('error', (err: { type?: string }) => {
      if (sesionRef.current !== sesion) {
        return;
      }
      setError(mensajeDeError(err));
      setStatus('error');
      destruirPeer();
    });
  }, [alConectar, conectarEventos, destruirPeer]);

  /** Se une a la sala de otro jugador a partir de su código de 6 caracteres. */
  const joinRoom = useCallback(
    async (codigoEntrada: string) => {
      if (peerRef.current) {
        return;
      }
      const codigo = normalizarCodigoSala(codigoEntrada);
      if (codigo.length < 6) {
        setError('Escribe el código completo de 6 caracteres de la sala.');
        setStatus('error');
        return;
      }
      const sesion = ++sesionRef.current;
      setRole('guest');
      setRoomCode(codigo);
      setError(null);
      setPeerLeft(false);
      setStatus('joining');
      const { Peer } = await import('peerjs');
      if (sesionRef.current !== sesion || peerRef.current) {
        return;
      }
      const peer = new Peer();
      peerRef.current = peer;
      let timeout: number | undefined;
      const cancelarTimeout = () => {
        if (timeout !== undefined) {
          window.clearTimeout(timeout);
        }
      };
      peer.on('open', () => {
        if (sesionRef.current !== sesion) {
          return;
        }
        const conn = peer.connect(idPeerDeSala(codigo), { reliable: true });
        connRef.current = conn;
        conectarEventos(conn, sesion);
        conn.on('open', () => {
          cancelarTimeout();
          alConectar(sesion);
        });
        timeout = window.setTimeout(() => {
          if (sesionRef.current === sesion && connRef.current === conn && !conn.open) {
            setError('La sala no responde. Revisa el código e inténtalo de nuevo.');
            setStatus('error');
            destruirPeer();
          }
        }, JOIN_TIMEOUT_MS);
      });
      peer.on('error', (err: { type?: string }) => {
        if (sesionRef.current !== sesion) {
          return;
        }
        cancelarTimeout();
        setError(mensajeDeError(err));
        setStatus('error');
        destruirPeer();
      });
    },
    [alConectar, conectarEventos, destruirPeer],
  );

  /** Envía un mensaje al rival si el canal está abierto (silencioso si no). */
  const send = useCallback((mensaje: VersusMessage) => {
    const conn = connRef.current;
    if (conn && conn.open) {
      try {
        conn.send(mensaje);
      } catch {
        // Canal a medio cerrar: el siguiente snapshot/sondeo lo cubrirá.
      }
    }
  }, []);

  /** Cierra la sala y destruye el peer (vuelve a estado inicial). */
  const close = useCallback(() => {
    sesionRef.current += 1;
    destruirPeer();
    setStatus('idle');
    setRole(null);
    setRoomCode(null);
    setError(null);
    setPeerLeft(false);
  }, [destruirPeer]);

  // Limpieza al desmontar: nada de callbacks sobre un componente muerto.
  useEffect(
    () => () => {
      sesionRef.current += 1;
      destruirPeer();
    },
    [destruirPeer],
  );

  return { status, role, roomCode, error, peerLeft, createRoom, joinRoom, send, close };
}
