/** What each nation can field, and its answer to a common regiment. */

import { ARMY_BOOKS } from './armies';
import { COMMON, UNITS, type UnitClass, type UnitDef } from './units';

/** The common regiments, for anyone without an army of their own: raiders, and nothing else once every book is written. */
const COMMON_ROSTER = COMMON.filter((d) => d.id !== 'general');
/** The regiments a nation can raise. */
export function rosterOf(civ: string): UnitDef[] {
  const own = ARMY_BOOKS[civ]?.units ?? [];
  return own.length ? own : COMMON_ROSTER;
}
/** The nation's nearest match for a regiment: the same class, about as strong. */
export function standIn(type: string, civ: string): string | null {
  const roster = rosterOf(civ),
    d = UNITS[type];
  if (roster.includes(d)) return type;
  const near = roster
    .filter((x) => x.cls === d.cls && x.recruitable)
    .sort((a, b) => Math.abs(a.power - d.power) - Math.abs(b.power - d.power));
  return near[0]?.id ?? null;
}
/** The regiments a nation starts the campaign with: its first of a class that needs no research. */
export function starter(civ: string, cls: UnitClass = 'infantry'): UnitDef {
  const open = rosterOf(civ).filter((d) => d.recruitable && !d.tech && !d.needs && !d.building);
  return open.find((d) => d.cls === cls) ?? open[0];
}
