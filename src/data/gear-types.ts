/** What equipment and banners are made of. The tables are in `gear.ts` and, nation by nation, in `armies/`. */

import type { Tier, UnitClass } from './unit-types';

/** Figures that equipment and banners may change. The headcount and the ranks stay as they are. */
export type GearStat =
  | 'atk'
  | 'def'
  | 'armor'
  | 'dmg'
  | 'ap'
  | 'charge'
  | 'morale'
  | 'walk'
  | 'run'
  | 'vsCav'
  | 'range'
  | 'ammo'
  | 'reload'
  | 'mdmg'
  | 'scatter'
  | 'tire';
/** 'training' is what the men have learned; the rest they carry or ride. */
export type GearKind = 'weapon' | 'ammunition' | 'shield' | 'armour' | 'mount' | 'training';

export interface Upgrade {
  id: string;
  name: string;
  /** What it is good for, in one sentence. The numbers are added on screen. */
  desc: string;
  cls: UnitClass[];
  /** Regiments of those classes that cannot take it. */
  not?: string[];
  add?: Partial<Record<GearStat, number>>;
  /** Applied after `add`. */
  mul?: Partial<Record<GearStat, number>>;
  /** Share of a regiment's strength it adds. Worked out from its figures if absent; see `rating.ts`. */
  power?: number;

  // Only what belongs to one nation has the rest.
  /** The nation whose regiments use it. Common pieces are for common regiments. */
  civ?: string;
  tier?: Tier;
  tech?: string | null;
  /** Gold to fit it to one regiment. */
  price?: number;
  /** Rows of the nation's unit tree that can use it. Every row if absent. */
  lines?: string[];
}
export interface Gear extends Upgrade {
  /** A regiment carries at most one of each kind. */
  kind: GearKind;
  /** Key of its row in the nation's equipment tree. */
  line?: string;
  /** The pieces it can be made from: its parents in the tree. */
  from?: string[];
}
export interface Aura {
  /** Metres between the centres of two regiments. */
  range: number;
  /** Morale of friends in range while the banner flies, the bearers included. */
  friends?: number;
  /** Morale of enemies in range while the banner flies. */
  foes?: number;
  /** Morale of friends in range while the bearers are running away. */
  fallen?: number;
}
export interface Banner extends Upgrade {
  aura?: Aura;
}
