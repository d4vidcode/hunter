import { useEffect } from 'react';
import { SPECIES_NAMES, SPECIES_RULES, type Species } from '../game/config';
import {
  DOG_SKIN_IDS,
  DOG_SKINS,
  RETICLE_SKIN_IDS,
  RETICLE_SKINS,
  isDogSkinUnlocked,
  type DogSkinId,
  type ReticleSkinId,
} from '../game/skins';
import type { AppSettings } from '../settings';
import { PRECIO_MIRAS } from '../game/achievements';
import { itemsPorTipo, obtenerItemTienda } from '../game/catalogo';
import type { TipoEquipable } from '../game/achievements';

interface SettingsPanelProps {
  settings: AppSettings;
  onChange: (partial: Partial<AppSettings>) => void;
  onClose: () => void;
  /** Recalibra el gesto (solo con la cámara activa; se omite en la pantalla de inicio). */
  onRecalibrate?: () => void;
  /** Ids de logros desbloqueados (abren las skins del perro). */
  unlockedAchievements?: readonly string[];
  /** Saldo de monedas del reto diario (Fase 3). */
  monedas?: number;
  /** Miras ya compradas con monedas (la clásica va incluida). */
  mirasCompradas?: readonly ReticleSkinId[];
  onBuyReticleSkin?: (id: ReticleSkinId) => void;
  /** Ítems de la tienda ya comprados (Fase 4). */
  tiendaCompradas?: readonly string[];
  /** Ropa equipada del perro (Fase 4) o null. */
  ropaPerro?: string | null;
  /** Efecto de disparo equipado (Fase 4). */
  efectoDisparo?: string;
  /** Mascota equipada (Fase 4) o null. */
  mascota?: string | null;
  onEquiparItem?: (tipo: TipoEquipable, id: string | null) => void;
}

const FOCO =
  'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200/90 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-900';

const ESPECIES = Object.keys(SPECIES_RULES) as Species[];

/**
 * Panel de ajustes (Fase 6C, tecla S): sensibilidad de recoil, facilidad de
 * acierto (radio de colisión), volumen/mute y modo zurdo. Todo se persiste
 * en localStorage al cambiar.
 */
export function SettingsPanel({
  settings,
  onChange,
  onClose,
  onRecalibrate,
  unlockedAchievements = [],
  monedas = 0,
  mirasCompradas = [],
  onBuyReticleSkin,
  tiendaCompradas = [],
  ropaPerro = null,
  efectoDisparo = 'clasico',
  mascota = null,
  onEquiparItem,
}: SettingsPanelProps) {
  const desbloqueados = new Set(unlockedAchievements);
  const esMiraPropiaLocal = (id: ReticleSkinId) => id === 'clasica' || mirasCompradas.includes(id);
  const esItemPropioLocal = (id: string) =>
    (obtenerItemTienda(id)?.precio ?? 0) === 0 || tiendaCompradas.includes(id);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ajustes del juego"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-neutral-900 px-6 py-6 text-white shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-black tracking-wide">⚙ AJUSTES</h2>
          <button
            type="button"
            onClick={onClose}
            autoFocus
            aria-label="Cerrar ajustes"
            className={`cursor-pointer rounded-full bg-white/10 px-3 py-1.5 text-sm font-bold transition hover:bg-white/20 ${FOCO}`}
          >
            ✕ Cerrar
          </button>
        </div>

        <div className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="ajuste-sensibilidad"
              className="flex items-baseline justify-between font-bold"
            >
              <span>Sensibilidad de recoil</span>
              <span className="tabular-nums text-amber-300">
                ×{settings.recoilSensitivity.toFixed(2)}
              </span>
            </label>
            <input
              id="ajuste-sensibilidad"
              type="range"
              min={0.5}
              max={2}
              step={0.05}
              value={settings.recoilSensitivity}
              onChange={(e) => onChange({ recoilSensitivity: Number(e.target.value) })}
              className="mt-1 w-full cursor-pointer accent-amber-400"
            />
            <p className="text-xs text-white/60">
              Mayor = disparas con un gesto más suave; menor = exige un gesto más claro.
            </p>
          </div>

          <div>
            <label
              htmlFor="ajuste-facilidad"
              className="flex items-baseline justify-between font-bold"
            >
              <span>Facilidad de acierto</span>
              <span className="tabular-nums text-amber-300">
                ×{settings.hitRadiusScale.toFixed(2)}
              </span>
            </label>
            <input
              id="ajuste-facilidad"
              type="range"
              min={0.7}
              max={1.8}
              step={0.05}
              value={settings.hitRadiusScale}
              onChange={(e) => onChange({ hitRadiusScale: Number(e.target.value) })}
              className="mt-1 w-full cursor-pointer accent-amber-400"
            />
            <p className="text-xs text-white/60">
              Radio de impacto del ave: mayor = basta apuntar más cerca para acertar.
            </p>
          </div>

          <div>
            <label
              htmlFor="ajuste-volumen"
              className="flex items-baseline justify-between font-bold"
            >
              <span>Volumen</span>
              <span className="tabular-nums text-amber-300">
                {Math.round(settings.volume * 100)}%
              </span>
            </label>
            <input
              id="ajuste-volumen"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.volume}
              onChange={(e) => onChange({ volume: Number(e.target.value) })}
              className="mt-1 w-full cursor-pointer accent-amber-400"
              disabled={settings.muted}
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between font-bold">
            <span>Silenciar (M)</span>
            <input
              type="checkbox"
              checked={settings.muted}
              onChange={(e) => onChange({ muted: e.target.checked })}
              className="h-5 w-5 cursor-pointer accent-amber-400"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between font-bold">
            <span>Modo zurdo</span>
            <input
              type="checkbox"
              checked={settings.leftHanded}
              onChange={(e) => onChange({ leftHanded: e.target.checked })}
              className="h-5 w-5 cursor-pointer accent-amber-400"
            />
          </label>
          <p className="-mt-3 text-xs text-white/60">
            Invierte el espejado del apuntado para jugar con la mano izquierda.
          </p>

          <div>
            <h3 className="font-black tracking-wide">APARIENCIA</h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ajuste-mira" className="font-bold">
                  Mira
                </label>
                <select
                  id="ajuste-mira"
                  value={settings.reticleSkin}
                  onChange={(e) => onChange({ reticleSkin: e.target.value as ReticleSkinId })}
                  className="mt-1 w-full cursor-pointer rounded-lg bg-black/50 px-3 py-2 text-white ring-1 ring-white/30"
                >
                  {RETICLE_SKIN_IDS.map((id) => {
                    const propia = esMiraPropiaLocal(id);
                    return (
                      <option key={id} value={id} disabled={!propia}>
                        {RETICLE_SKINS[id].name}
                        {propia ? '' : ` 🔒 🪙${PRECIO_MIRAS[id]}`}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label htmlFor="ajuste-perro" className="font-bold">
                  Perro
                </label>
                <select
                  id="ajuste-perro"
                  value={settings.dogSkin}
                  onChange={(e) => onChange({ dogSkin: e.target.value as DogSkinId })}
                  className="mt-1 w-full cursor-pointer rounded-lg bg-black/50 px-3 py-2 text-white ring-1 ring-white/30"
                >
                  {DOG_SKIN_IDS.map((id) => {
                    const bloqueada = !isDogSkinUnlocked(id, desbloqueados);
                    return (
                      <option key={id} value={id} disabled={bloqueada}>
                        {DOG_SKINS[id].name}
                        {bloqueada ? ` 🔒 ${DOG_SKINS[id].requirementLabel}` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="ajuste-ropa" className="font-bold">
                  Ropa del perro
                </label>
                <select
                  id="ajuste-ropa"
                  value={ropaPerro ?? 'ninguna'}
                  onChange={(e) =>
                    onEquiparItem?.('ropa', e.target.value === 'ninguna' ? null : e.target.value)
                  }
                  className="mt-1 w-full cursor-pointer rounded-lg bg-black/50 px-3 py-2 text-white ring-1 ring-white/30"
                >
                  <option value="ninguna">Ninguna</option>
                  {itemsPorTipo('ropa').map((item) => {
                    const propia = esItemPropioLocal(item.id);
                    return (
                      <option key={item.id} value={item.id} disabled={!propia}>
                        {item.emoji} {item.nombre}
                        {propia ? '' : ` 🔒 🪙${item.precio}`}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label htmlFor="ajuste-efecto" className="font-bold">
                  Efecto de disparo
                </label>
                <select
                  id="ajuste-efecto"
                  value={efectoDisparo}
                  onChange={(e) => onEquiparItem?.('efecto', e.target.value)}
                  className="mt-1 w-full cursor-pointer rounded-lg bg-black/50 px-3 py-2 text-white ring-1 ring-white/30"
                >
                  {itemsPorTipo('efecto').map((item) => {
                    const propia = esItemPropioLocal(item.id);
                    return (
                      <option key={item.id} value={item.id} disabled={!propia}>
                        {item.emoji} {item.nombre}
                        {propia ? '' : ` 🔒 🪙${item.precio}`}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label htmlFor="ajuste-mascota" className="font-bold">
                  Mascota
                </label>
                <select
                  id="ajuste-mascota"
                  value={mascota ?? 'ninguna'}
                  onChange={(e) =>
                    onEquiparItem?.(
                      'mascota',
                      e.target.value === 'ninguna' ? null : e.target.value,
                    )
                  }
                  className="mt-1 w-full cursor-pointer rounded-lg bg-black/50 px-3 py-2 text-white ring-1 ring-white/30"
                >
                  <option value="ninguna">Ninguna</option>
                  {itemsPorTipo('mascota').map((item) => {
                    const propia = esItemPropioLocal(item.id);
                    return (
                      <option key={item.id} value={item.id} disabled={!propia}>
                        {item.emoji} {item.nombre}
                        {propia ? '' : ` 🔒 🪙${item.precio}`}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>
            <p className="mt-1 text-xs text-white/60">
              Compra ropa, efectos y mascotas en la 🛒 Tienda de la pantalla de inicio: son
              cosméticos, sin ventajas en el juego.
            </p>
            <p className="mt-1 text-xs text-white/60">
              Las skins del perro se desbloquean consiguiendo logros (cazar 10 aves, una ronda
              perfecta, un ave dorada…).
            </p>
            <div className="mt-3 rounded-xl bg-black/40 px-3 py-2.5">
              <p className="text-sm text-white/85">
                🪙 Saldo: <strong className="text-amber-300">{monedas} monedas</strong> · se ganan
                +10 por cada meta del reto de hoy y +20 extra por completar las 3; +150 por racha
                de 7 días y +30 por top 10.
              </p>
              {RETICLE_SKIN_IDS.filter((id) => !esMiraPropiaLocal(id)).map((id) => {
                const precio = PRECIO_MIRAS[id];
                const faltan = precio - monedas;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={faltan > 0 || !onBuyReticleSkin}
                    onClick={() => onBuyReticleSkin?.(id)}
                    className={`mt-2 w-full cursor-pointer rounded-lg bg-amber-400 px-3 py-2 text-sm font-black text-amber-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-white/15 disabled:text-white/50 ${FOCO}`}
                  >
                    Comprar mira {RETICLE_SKINS[id].name} · 🪙{precio}
                    {faltan > 0 ? ` (te faltan ${faltan})` : ''}
                  </button>
                );
              })}
              {RETICLE_SKIN_IDS.every(esMiraPropiaLocal) && (
                <p className="mt-2 text-sm text-white/60">Ya tienes todas las miras.</p>
              )}
            </div>
          </div>

          <div>
            <h3 className="font-black tracking-wide">FRECUENCIA DE AVES</h3>
            <p className="mt-1 text-xs text-white/60">
              Multiplica la probabilidad de aparición de cada especie (100 % = base). 0 % = no
              aparece. Solo el pato y la paloma se pueden abatir.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              {ESPECIES.map((species) => (
                <div key={species}>
                  <label
                    htmlFor={`ajuste-ave-${species}`}
                    className="flex items-baseline justify-between text-sm font-bold"
                  >
                    <span>
                      {SPECIES_NAMES[species]}
                      {SPECIES_RULES[species].protected && (
                        <span className="ml-1 text-xs font-normal text-red-300">(protegida)</span>
                      )}
                    </span>
                    <span className="tabular-nums text-amber-300">
                      {Math.round(settings.speciesMultipliers[species] * 100)}%
                    </span>
                  </label>
                  <input
                    id={`ajuste-ave-${species}`}
                    type="range"
                    min={0}
                    max={3}
                    step={0.05}
                    value={settings.speciesMultipliers[species]}
                    onChange={(e) =>
                      onChange({
                        speciesMultipliers: {
                          ...settings.speciesMultipliers,
                          [species]: Number(e.target.value),
                        },
                      })
                    }
                    className="mt-1 w-full cursor-pointer accent-amber-400"
                  />
                </div>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="ajuste-dorado"
              className="flex items-baseline justify-between font-bold"
            >
              <span>Aves doradas</span>
              <span className="tabular-nums text-amber-300">
                ×{settings.goldenChanceMultiplier.toFixed(2)}
              </span>
            </label>
            <input
              id="ajuste-dorado"
              type="range"
              min={0}
              max={3}
              step={0.1}
              value={settings.goldenChanceMultiplier}
              onChange={(e) => onChange({ goldenChanceMultiplier: Number(e.target.value) })}
              className="mt-1 w-full cursor-pointer accent-amber-400"
            />
            <p className="text-xs text-white/60">
              Multiplica la probabilidad del ave dorada (×5 puntos). 0 = nunca aparece.
            </p>
          </div>

          <div>
            <label
              htmlFor="ajuste-protegida"
              className="flex items-baseline justify-between font-bold"
            >
              <span>Penalización por protegida</span>
              <span className="tabular-nums text-amber-300">{settings.protectedPenalty} pts</span>
            </label>
            <input
              id="ajuste-protegida"
              type="range"
              min={0}
              max={500}
              step={25}
              value={settings.protectedPenalty}
              onChange={(e) => onChange({ protectedPenalty: Number(e.target.value) })}
              className="mt-1 w-full cursor-pointer accent-amber-400"
            />
            <p className="text-xs text-white/60">
              Puntos que resta alcanzar a un ave protegida (huye, no muere).
            </p>
          </div>
        </div>

        <p className="mt-6 rounded-2xl bg-black/40 px-4 py-3 text-sm text-white/85">
          {settings.calibratedAt === null
            ? 'Sin calibrar todavía: pulsa Jugar y mantén la pistola 2 s para un ajuste a tu medida.'
            : settings.thumbReliable
              ? '✔ Calibración guardada: dispara acercando el pulgar al índice.'
              : '⚠ Tu pulgar no se detectó bien por extensión: dispara acercándolo al índice (gatillo por proximidad, umbral reforzado).'}
        </p>

        <div className="mt-5 flex flex-wrap gap-3">
          {onRecalibrate && (
            <button
              type="button"
              onClick={onRecalibrate}
              className={`cursor-pointer rounded-full bg-amber-400 px-5 py-2.5 font-black text-amber-950 shadow-lg transition hover:bg-amber-300 ${FOCO}`}
            >
              🎯 Recalibrar gesto
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`cursor-pointer rounded-full bg-white/10 px-5 py-2.5 font-bold text-white ring-1 ring-white/30 transition hover:bg-white/20 ${FOCO}`}
          >
            Hecho
          </button>
        </div>
      </div>
    </div>
  );
}
