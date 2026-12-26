export interface SideMods {
  atk: number;
  armorMul: number;
  morale: number;
  chargeMul: number;
  rangeMul: number;
  ammoMul: number;
}
export interface UnitSetup {
  /** Campaign regiment id; negative for troops that exist only in this battle. */
  regId: number;
  type: string;
  men: number;
  xp: number;
  /** Ids from the tables in `data/gear.ts`. Whatever does not suit the type is left behind. */
  equipment?: string[];
  banner?: string;
}
export interface SideSetup {
  faction: number;
  civ: string;
  name: string;
  color: number;
  accent: number;
  general: { name: string; level: number } | null;
  units: UnitSetup[];
  mods: SideMods;
}
export type Biome = 'grass' | 'plains' | 'desert' | 'tundra' | 'snow';
export interface BattleSetup {
  seed: number;
  /** [attacker, defender] */
  sides: [SideSetup, SideSetup];
  /** Side the human commands, or -1 for a spectator battle. */
  player: 0 | 1 | -1;
  biome: Biome;
  hills: boolean;
  forest: boolean;
  /** Set when the fight is for a city. */
  city: { name: string; walls: boolean; pop: number } | null;
  title: string;
}
export interface BattleOutcome {
  winner: 0 | 1;
  /** Survivors per regiment id. */
  men: Record<number, number>;
  kills: [number, number];
  losses: [number, number];
  generalDead: [boolean, boolean];
  auto: boolean;
}
export const NO_MODS: SideMods = { atk: 0, armorMul: 1, morale: 0, chargeMul: 1, rangeMul: 1, ammoMul: 1 };
