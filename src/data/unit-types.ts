/** What a regiment is made of. The tables are in `units.ts` and, nation by nation, in `armies/`. */

import type { Look } from './looks';
import type { Trait } from './traits';

export type UnitClass = 'infantry' | 'spear' | 'missile' | 'cavalry' | 'siege';
/** From 1, open from the start, to 5. A technology unlocks regiments and equipment of its own tier. */
export type Tier = 1 | 2 | 3 | 4 | 5;

export interface UnitDef {
  id: string;
  name: string;
  cls: UnitClass;
  /** Full-strength headcount (engines for siege). */
  men: number;
  hp: number;
  atk: number;
  def: number;
  /** Percent of non-piercing damage absorbed. */
  armor: number;
  dmg: number;
  /** Share of damage that ignores armour. */
  ap: number;
  /** Extra attack and damage on impact, fading over a few seconds. */
  charge: number;
  morale: number;
  walk: number;
  run: number;
  reach: number;
  /** Seconds between blows. */
  interval: number;
  mass: number;
  vsCav: number;
  range: number;
  minRange: number;
  ammo: number;
  reload: number;
  mdmg: number;
  /** Shot scatter in metres per 100 m of range. */
  scatter: number;
  cost: number;
  upkeep: number;
  tech: string | null;
  needs: 'iron' | 'horses' | null;
  /** Campaign movement points. */
  mp: number;
  /** Weight used by auto-resolve and the AI. */
  power: number;
  files: number;
  spacing: number;
  /** How fast it tires; 1 is usual. */
  tire: number;
  /** Radius of one man, beast or engine in metres. Set by class if absent. */
  girth?: number;
  /** Metres around the point of impact that a siege engine's shot hurts. 2.7 if absent. */
  blast?: number;
  desc: string;
  recruitable: boolean;

  // Only regiments that belong to one nation have the rest.
  /** The nation that fields it. Common regiments have none. */
  civ?: string;
  tier?: Tier;
  /** Key of its row in the nation's tree. */
  line?: string;
  /** Regiments that can be retrained into this one: its parents in the tree. */
  from?: string[];
  /** Building a city needs to raise it. */
  building?: string;
  traits?: Trait[];
  look?: Look;
}

export const UNIT_BASE = {
  hp: 20,
  ap: 0.15,
  charge: 6,
  morale: 50,
  walk: 2.4,
  run: 4.6,
  reach: 1.7,
  interval: 1.7,
  mass: 1,
  vsCav: 0,
  range: 0,
  minRange: 0,
  ammo: 0,
  reload: 0,
  mdmg: 0,
  scatter: 0,
  needs: null,
  mp: 3,
  files: 20,
  spacing: 1.15,
  tire: 1,
  tech: null,
  recruitable: true,
} as const;
