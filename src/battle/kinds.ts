/** What sort of fighter a regiment is made of, read from its figures and its look, never from its id. */

import type { Weapon } from '../data/looks';
import type { UnitDef } from '../data/units';
import type { BUnit } from './sim';
import { has } from './traits';

/** The common regiments have no look, so what some of them hold is noted here. */
const HOLDS: Record<string, Weapon> = {
  crossbows: 'crossbow',
  horsemen: 'spear',
  cataphracts: 'lance',
};
export const weaponOf = (d: UnitDef): Weapon | undefined => d.look?.weapon ?? HOLDS[d.id];
export const isElephant = (d: UnitDef): boolean => d.look?.mount === 'elephant';
/** Drawn or carried by horses, so camels and elephants frighten it. */
export const hasHorses = (d: UnitDef): boolean =>
  d.cls === 'cavalry' && d.look?.mount !== 'elephant' && d.look?.mount !== 'camel';
/** Foot that stops a charge from the front. */
export const stopsHorse = (d: UnitDef): boolean => d.cls === 'spear' || !!d.traits?.includes('braced');

/** How many men's worth of room and blows one fighter takes: 1 for men and horses, more for beasts and chariots. */
export const bulkOf = (d: UnitDef): number =>
  d.cls === 'cavalry' && d.girth ? 1 + 2 * Math.max(0, d.girth - 0.43) : 1;
/** How far a fighter reaches beyond a man's body, in metres. */
export const extraGirth = (d: UnitDef): number =>
  d.cls === 'cavalry' && d.girth ? Math.max(0, d.girth - 0.43) : 0;

/** Whether the regiment is meant to fight hand to hand, even if it can also shoot. */
export const fightsHand = (d: UnitDef): boolean => d.cls !== 'missile' && d.cls !== 'siege';

/** Metres across the ground one fighter takes up on either side, for marks and for picking with the mouse. */
export const footprint = (d: UnitDef): number =>
  d.girth ?? (d.cls === 'cavalry' ? 0.92 : d.cls === 'siege' ? 2 : 0.45);
/** Rider's weapons that are levelled for the charge. */
export const levels = (d: UnitDef): boolean =>
  d.cls === 'cavalry' && ['spear', 'lance', 'pike'].includes(weaponOf(d) ?? '');
/** What the player calls the regiment's fighters. */
export const headcount = (d: UnitDef): string =>
  d.cls === 'siege'
    ? 'Engines'
    : isElephant(d)
      ? 'Elephants'
      : d.look?.mount === 'chariot'
        ? 'Chariots'
        : 'Men';

/** Bonuses against cavalry count this much: an elephant minds a spear less than a horse does. */
export const spearFear = (d: UnitDef): number => (isElephant(d) ? 0.5 : 1);

/**
 * Whether an attack order means keeping at a distance and shooting. Men who can also fight hand to hand do so
 * once the enemy is upon them, and charge instead when told to hold their fire.
 */
export function standsOff(u: BUnit): boolean {
  if (!u.def.range || u.ammo <= 0) return false;
  if (!fightsHand(u.def)) return true;
  return u.fireAtWill && u.melee <= 0 && !has(u, 'volley');
}

/** What flies: an arrow (or javelin, or sling bullet), a stone, or a bolt from an engine. */
export const ARROW = 0,
  STONE = 1,
  BOLT = 2;
export type Shot = typeof ARROW | typeof STONE | typeof BOLT;
export const shotOf = (d: UnitDef): Shot =>
  d.cls !== 'siege' ? ARROW : d.look?.engine === 'ballista' || d.look?.engine === 'scorpion' ? BOLT : STONE;
/** Metres a second. */
export const SHOT_SPEED = [34, 30, 58] as const;
/** Height of the path for each metre of distance. */
export function arcOf(d: UnitDef): number {
  const shot = shotOf(d);
  if (shot) return shot === BOLT ? 0.03 : 0.24;
  const w = weaponOf(d);
  return w === 'crossbow' ? 0.07 : w === 'sling' || w === 'javelin' ? 0.13 : 0.2;
}

/** Radius within which an engine's shot hurts, in metres. */
export const BLAST = 2.7;
/** Damage one shot does to a wall or gate. A catapult's stone does 62. */
export const breachDamage = (d: UnitDef): number => 62 * (d.mdmg / 32) * ((d.blast ?? BLAST) / BLAST);
/** How hard one fighter hits a closed gate, compared with a man. */
export const ramming = (d: UnitDef): number => (isElephant(d) ? 8 : 1);
