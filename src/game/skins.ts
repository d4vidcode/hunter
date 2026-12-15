/**
 * Skins cosméticas de mira y perro. Las de la mira son gratuitas; las del
 * perro (excepto la cobriza) se desbloquean con logros (achievements.ts):
 * `requirement` es el id del logro que abre la skin, o null si es libre.
 */

/** Colores de la mira por estado: armado (listo para disparar), pistola, reposo y flash. */
export interface ReticleSkin {
  name: string;
  armed: string;
  pistol: string;
  idle: string;
  flash: string;
}

export const RETICLE_SKINS = {
  clasica: { name: 'Clásica', armed: '#f8b800', pistol: '#22ff88', idle: '#e5e5e5', flash: '#f8b800' },
  neon: { name: 'Neón', armed: '#ff2fd6', pistol: '#00e5ff', idle: '#ffe9fb', flash: '#ff2fd6' },
  hielo: { name: 'Hielo', armed: '#7df9ff', pistol: '#4da3ff', idle: '#eafcff', flash: '#7df9ff' },
  inferno: { name: 'Inferno', armed: '#ff5722', pistol: '#ffc107', idle: '#ffe0b2', flash: '#ff5722' },
  dorada: { name: 'Dorada', armed: '#ffd700', pistol: '#fff176', idle: '#fff8e1', flash: '#ffd700' },
} satisfies Record<string, ReticleSkin>;

export type ReticleSkinId = keyof typeof RETICLE_SKINS;
export const RETICLE_SKIN_IDS = Object.keys(RETICLE_SKINS) as ReticleSkinId[];

/** Pelaje y collar del perro por skin (el resto del sprite comparte paleta). */
export interface DogSkin {
  name: string;
  furMain: string;
  furLight: string;
  furDark: string;
  muzzle: string;
  muzzleShade: string;
  collar: string;
  /** Id del logro que desbloquea esta skin; null = libre desde el inicio. */
  requirement: string | null;
  requirementLabel: string;
}

export const DOG_SKINS = {
  cobrizo: {
    name: 'Cobrizo',
    furMain: '#C84C0C',
    furLight: '#E87830',
    furDark: '#7C2000',
    muzzle: '#FFFFFF',
    muzzleShade: '#D8DCE8',
    collar: '#D82800',
    requirement: null,
    requirementLabel: '',
  },
  chocolate: {
    name: 'Chocolate',
    furMain: '#6B3A1F',
    furLight: '#8A5A33',
    furDark: '#3E2110',
    muzzle: '#E8D8C8',
    muzzleShade: '#CBB59E',
    collar: '#2255CC',
    requirement: 'caceria10',
    requirementLabel: 'Caza 10 aves en total',
  },
  nieve: {
    name: 'Nieve',
    furMain: '#E8E4DA',
    furLight: '#FFFFFF',
    furDark: '#B8B2A4',
    muzzle: '#FFFFFF',
    muzzleShade: '#D8DCE8',
    collar: '#00A8A8',
    requirement: 'perfecto',
    requirementLabel: 'Completa una ronda perfecta',
  },
  carbon: {
    name: 'Carbón',
    furMain: '#34343C',
    furLight: '#55555F',
    furDark: '#17171D',
    muzzle: '#CFCFD8',
    muzzleShade: '#A9A9B8',
    collar: '#F8D830',
    requirement: 'veterano',
    requirementLabel: 'Juega 10 partidas',
  },
  dorado: {
    name: 'Dorado',
    furMain: '#E8A812',
    furLight: '#FFD94D',
    furDark: '#9A6B00',
    muzzle: '#FFF3C4',
    muzzleShade: '#E8D79A',
    collar: '#B01030',
    requirement: 'dorado',
    requirementLabel: 'Caza un ave dorada',
  },
} satisfies Record<string, DogSkin>;

export type DogSkinId = keyof typeof DOG_SKINS;
export const DOG_SKIN_IDS = Object.keys(DOG_SKINS) as DogSkinId[];

/** true si el jugador ya cumple el requisito de la skin del perro. */
export function isDogSkinUnlocked(skinId: DogSkinId, unlocked: ReadonlySet<string>): boolean {
  const requirement = DOG_SKINS[skinId].requirement;
  return requirement === null || unlocked.has(requirement);
}
