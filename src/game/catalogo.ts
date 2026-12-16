/**
 * Catálogo de la tienda cosmética (Fase 4): datos puros de los objetos
 * comprables con monedas del reto diario. Solo cosméticos: ningún ítem da
 * ventaja en el juego. La propiedad y el equipamiento se gestionan en
 * achievements.ts (`comprarItem` / `equiparItem`).
 */

export type TipoItemTienda = 'mira' | 'ropa' | 'efecto' | 'mascota';

export interface ItemTienda {
  id: string;
  tipo: TipoItemTienda;
  nombre: string;
  precio: number;
  descripcion: string;
  emoji: string;
}

export const CATALOGO_TIENDA: ItemTienda[] = [
  // Miras (los precios coinciden con PRECIO_MIRAS en achievements.ts).
  { id: 'clasica', tipo: 'mira', nombre: 'Clásica', precio: 0, descripcion: 'La mira de siempre.', emoji: '🎯' },
  { id: 'neon', tipo: 'mira', nombre: 'Neón', precio: 30, descripcion: 'Rosa neón estilo arcade.', emoji: '🎯' },
  { id: 'hielo', tipo: 'mira', nombre: 'Hielo', precio: 60, descripcion: 'Azul glacial y cristalina.', emoji: '🎯' },
  { id: 'inferno', tipo: 'mira', nombre: 'Inferno', precio: 100, descripcion: 'Fuego puro al apuntar.', emoji: '🎯' },
  { id: 'dorada', tipo: 'mira', nombre: 'Dorada', precio: 150, descripcion: 'Oro macizo de cazador.', emoji: '🎯' },
  // Ropa del perro.
  { id: 'gorro', tipo: 'ropa', nombre: 'Gorro rojo', precio: 80, descripcion: 'Gorro con pompón para el perro.', emoji: '🧢' },
  { id: 'panuelo', tipo: 'ropa', nombre: 'Pañuelo', precio: 50, descripcion: 'Pañuelo azul al cuello.', emoji: '🧣' },
  { id: 'chullo', tipo: 'ropa', nombre: 'Chullo', precio: 120, descripcion: 'Chullo andino morado con orejeras.', emoji: '🎿' },
  { id: 'poncho', tipo: 'ropa', nombre: 'Poncho', precio: 200, descripcion: 'Poncho verde con franjas y flecos.', emoji: '🥻' },
  // Efectos de disparo.
  { id: 'clasico', tipo: 'efecto', nombre: 'Clásico', precio: 0, descripcion: 'Destello cuadrado de siempre.', emoji: '💥' },
  { id: 'chispa', tipo: 'efecto', nombre: 'Chispa', precio: 60, descripcion: 'Chispas en ocho direcciones.', emoji: '✨' },
  { id: 'anillo', tipo: 'efecto', nombre: 'Anillo', precio: 90, descripcion: 'Una onda circular al disparar.', emoji: '⭕' },
  { id: 'burbujas', tipo: 'efecto', nombre: 'Burbujas', precio: 110, descripcion: 'Burbujas que suben flotando.', emoji: '🫧' },
  { id: 'estrella', tipo: 'efecto', nombre: 'Estrella', precio: 140, descripcion: 'Un estallido en forma de estrella.', emoji: '⭐' },
  // Mascotas compañeras.
  { id: 'vizcacha', tipo: 'mascota', nombre: 'Vizcacha', precio: 180, descripcion: 'Una vizcacha corre junto al perro.', emoji: '🐇' },
  { id: 'alpaca', tipo: 'mascota', nombre: 'Alpaca', precio: 250, descripcion: 'Una alpaca esponjosa de compañera.', emoji: '🦙' },
  { id: 'halcon', tipo: 'mascota', nombre: 'Halcón', precio: 300, descripcion: 'Un halcón sobrevuela al perro.', emoji: '🦅' },
];

const POR_ID = new Map(CATALOGO_TIENDA.map((item) => [item.id, item]));

/** Ítem del catálogo por id, o undefined si no existe. */
export function obtenerItemTienda(id: string): ItemTienda | undefined {
  return POR_ID.get(id);
}

/** Todos los ítems de un tipo de tienda, en orden de catálogo. */
export function itemsPorTipo(tipo: TipoItemTienda): ItemTienda[] {
  return CATALOGO_TIENDA.filter((item) => item.tipo === tipo);
}

export type RopaPerroId = 'gorro' | 'panuelo' | 'chullo' | 'poncho';
export type EfectoDisparoId = 'clasico' | 'chispa' | 'anillo' | 'burbujas' | 'estrella';
export type MascotaId = 'vizcacha' | 'alpaca' | 'halcon';

export const ROPA_IDS: RopaPerroId[] = ['gorro', 'panuelo', 'chullo', 'poncho'];
export const EFECTO_IDS: EfectoDisparoId[] = ['clasico', 'chispa', 'anillo', 'burbujas', 'estrella'];
export const MASCOTA_IDS: MascotaId[] = ['vizcacha', 'alpaca', 'halcon'];

/** Ids válidos por tipo equipable (ropa/efecto/mascota). */
export const IDS_EQUIPABLES: Record<'ropa' | 'efecto' | 'mascota', readonly string[]> = {
  ropa: ROPA_IDS,
  efecto: EFECTO_IDS,
  mascota: MASCOTA_IDS,
};
