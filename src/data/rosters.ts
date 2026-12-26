import { UNITS, type UnitDef } from './units';

export interface Roster {
  /** Regiments of this nation alone. No other nation is offered them. */
  own?: string[];
  /** Common regiments this nation does not field. */
  lacks?: string[];
}
/** What sets a nation's army list apart. A nation without an entry fields every common regiment. */
export const ROSTERS: Record<string, Roster> = {};

/** The regiments a nation can choose from. The General's Guard is not among them: it comes with the general. */
export function rosterOf(civ: string, rosters: Record<string, Roster> = ROSTERS): UnitDef[] {
  const { own = [], lacks = [] } = rosters[civ] ?? {},
    special = new Set(Object.values(rosters).flatMap((r) => r.own ?? []));
  return Object.values(UNITS).filter(
    (d) => d.id !== 'general' && (special.has(d.id) ? own.includes(d.id) : !lacks.includes(d.id)),
  );
}
