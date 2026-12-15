import { useState } from 'react';
import { normalizarCodigoSala, esCodigoSalaValido } from '../game/versus';
import type { VersusRole, VersusStatus } from '../hooks/useVersus';

interface VersusLobbyProps {
  status: VersusStatus;
  role: VersusRole | null;
  roomCode: string | null;
  error: string | null;
  onCreate: () => void;
  onJoin: (codigo: string) => void;
  /** El anfitrión arranca la partida (envía la semilla al invitado). */
  onStart: () => void;
  onCancel: () => void;
}

const FOCO =
  'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200/90 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950';

/**
 * Sala versus 1vs1 a distancia: crear sala con código de 6 caracteres para
 * dictar al rival, o unirse con el código de otra persona. Ambos juegan a la
 * vez con la misma semilla y se intercambian la puntuación en directo.
 */
export function VersusLobby({
  status,
  role,
  roomCode,
  error,
  onCreate,
  onJoin,
  onStart,
  onCancel,
}: VersusLobbyProps) {
  const [codigoEntrada, setCodigoEntrada] = useState('');
  const [copiado, setCopiado] = useState(false);
  const ocupado = status === 'creating' || status === 'joining';
  const enSala = status === 'waiting' || status === 'connected' || ocupado;

  const copiarCodigo = async () => {
    if (!roomCode) {
      return;
    }
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-label="Sala versus 1 contra 1"
    >
      <div className="font-pixel w-full max-w-md rounded-2xl bg-neutral-950 px-5 py-6 text-white shadow-2xl ring-2 ring-amber-400/70 sm:px-7">
        <h2 className="text-center text-lg font-black tracking-wide sm:text-xl">
          ⚔️ 1 VS 1 A DISTANCIA
        </h2>
        <p className="mt-3 text-center font-sans text-sm text-white/75">
          Crea una sala, dicta el código a tu rival y… ¡a cazar! Ambos tendréis las mismas aves:
          gana quien más puntos haga.
        </p>

        {!enSala && (
          <>
            <button
              type="button"
              onClick={onCreate}
              autoFocus
              className={`mt-5 w-full cursor-pointer rounded-full bg-amber-400 px-6 py-3 text-base font-black text-amber-950 shadow-lg transition hover:bg-amber-300 ${FOCO}`}
            >
              🦆 Crear sala
            </button>
            <div className="my-5 flex items-center gap-3" aria-hidden="true">
              <span className="h-px flex-1 bg-white/20" />
              <span className="font-sans text-xs font-bold tracking-widest text-white/50 uppercase">
                o únete a una
              </span>
              <span className="h-px flex-1 bg-white/20" />
            </div>
            <form
              className="flex flex-wrap items-end justify-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (esCodigoSalaValido(codigoEntrada)) {
                  onJoin(codigoEntrada);
                }
              }}
            >
              <div className="text-left">
                <label htmlFor="versus-join-code" className="font-sans text-sm font-bold text-white/85">
                  Código de la sala:
                </label>
                <input
                  id="versus-join-code"
                  type="text"
                  value={codigoEntrada}
                  onChange={(e) => setCodigoEntrada(normalizarCodigoSala(e.target.value))}
                  maxLength={6}
                  placeholder="EJ. K7QX2M"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  className={`mt-1 block w-44 rounded-xl bg-black/60 px-4 py-2.5 font-mono text-lg font-black tracking-[0.3em] text-white uppercase ring-1 ring-white/30 placeholder:text-white/30 ${FOCO}`}
                />
              </div>
              <button
                type="submit"
                disabled={!esCodigoSalaValido(codigoEntrada)}
                className={`cursor-pointer rounded-xl bg-emerald-400 px-5 py-2.5 font-black text-emerald-950 shadow-lg transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40 ${FOCO}`}
              >
                Unirme
              </button>
            </form>
          </>
        )}

        {status === 'creating' && (
          <p role="status" className="mt-5 text-center font-sans font-bold text-white/85">
            Creando sala…
          </p>
        )}

        {role === 'host' && status === 'waiting' && roomCode && (
          <div className="mt-5 text-center">
            <p className="font-sans text-sm font-bold text-white/75">Tu código de sala es:</p>
            <p className="mt-2 font-mono text-4xl font-black tracking-[0.35em] text-amber-300">
              {roomCode}
            </p>
            <button
              type="button"
              onClick={() => void copiarCodigo()}
              className={`mt-3 cursor-pointer rounded-full bg-white/15 px-4 py-1.5 font-sans text-sm font-bold ring-1 ring-white/30 transition hover:bg-white/25 ${FOCO}`}
            >
              {copiado ? '¡Copiado!' : '📋 Copiar código'}
            </button>
            <p role="status" className="mt-4 animate-pulse font-sans font-bold text-white/85">
              Esperando a que tu rival entre en la sala…
            </p>
          </div>
        )}

        {role === 'host' && status === 'connected' && (
          <div className="mt-5 text-center">
            <p role="status" className="font-sans text-base font-black text-emerald-300">
              ¡Rival conectado! 🎉
            </p>
            <button
              type="button"
              onClick={onStart}
              autoFocus
              className={`mt-4 w-full cursor-pointer rounded-full bg-amber-400 px-6 py-3 text-base font-black text-amber-950 shadow-lg transition hover:bg-amber-300 ${FOCO}`}
            >
              ▶ Empezar la partida
            </button>
            <p className="mt-3 font-sans text-xs text-white/60">
              Al empezar, tu rival recibirá la misma secuencia de aves.
            </p>
          </div>
        )}

        {status === 'joining' && (
          <p role="status" className="mt-5 animate-pulse text-center font-sans font-bold text-white/85">
            Conectando con la sala {roomCode}…
          </p>
        )}

        {role === 'guest' && status === 'connected' && (
          <p role="status" className="mt-5 animate-pulse text-center font-sans font-bold text-white/85">
            ✅ Conectado a la sala {roomCode}. Esperando a que el anfitrión empiece…
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="mt-5 rounded-xl bg-red-500/20 px-4 py-3 text-center font-sans text-sm font-bold text-red-200 ring-1 ring-red-400/50"
          >
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={onCancel}
          className={`mt-6 block cursor-pointer rounded-full bg-white/10 px-6 py-2 font-sans text-sm font-bold text-white ring-1 ring-white/30 transition hover:bg-white/20 ${FOCO}`}
        >
          ✕ Cerrar {enSala ? 'y salir de la sala' : ''}
        </button>
      </div>
    </div>
  );
}
