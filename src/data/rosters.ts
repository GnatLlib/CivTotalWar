/** What each nation can field, and its answer to a common regiment. */

import { ARMY_BOOKS } from './armies';
import type { Banner, Gear } from './gear-types';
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
/** The regiment a nation can raise before any research. The first of its class, or failing that of any. */
export function starter(civ: string, cls: UnitClass = 'infantry'): UnitDef {
  const open = openRoster(civ);
  return open.find((d) => d.cls === cls) ?? open[0];
}
const openRoster = (civ: string): UnitDef[] =>
  rosterOf(civ).filter((d) => d.recruitable && !d.tech && !d.needs && !d.building);

/** Strength of the army every nation starts with, as nearly as its own regiments allow. */
const START = 43;
/**
 * The regiments a nation starts the campaign with: mostly infantry, with at most one of spears and one of
 * missiles. Whichever mix comes nearest to the same strength for everyone.
 */
export function startingArmy(civ: string): UnitDef[] {
  const open = openRoster(civ),
    [foot, spear, shot] = (['infantry', 'spear', 'missile'] as const).map((c) =>
      open.find((d) => d.cls === c),
    );
  const mixes: UnitDef[][] = [];
  for (const n of [4, 3, 2, 5])
    for (const extra of [[], [spear], [shot], [spear, shot]])
      if (foot && extra.every(Boolean) && n + extra.length >= 4 && n + extra.length <= 5)
        mixes.push([...new Array<UnitDef>(n).fill(foot), ...(extra as UnitDef[])]);
  const off = (m: UnitDef[]): number => Math.abs(m.reduce((n, d) => n + d.power, -START));
  return mixes.sort((a, b) => off(a) - off(b))[0];
}

/** Those on elephants or in chariots learned it as boys; nobody else is retrained into them. */
const beast = (d: UnitDef): boolean => d.look?.mount === 'elephant' || d.look?.mount === 'chariot';
/** The national regiments a common one can be made into: the few of its class nearest to it in strength. */
export function heirs(type: string, civ: string, techs: string[]): UnitDef[] {
  const d = UNITS[type],
    off = (x: UnitDef): number => Math.abs(x.power - d.power);
  return d.civ || !d.recruitable
    ? []
    : rosterOf(civ)
        .filter((x) => x.civ && x.cls === d.cls && !beast(x) && (!x.tech || techs.includes(x.tech)))
        .sort((a, b) => off(a) - off(b))
        .slice(0, 3);
}

/** What a technology gives this nation's army, or with null what it has from the start. */
export function unlocks(
  civ: string,
  techId: string | null,
): { units: UnitDef[]; gear: Gear[]; banners: Banner[] } {
  const b = ARMY_BOOKS[civ],
    by = (x: { tech?: string | null }): boolean => (x.tech ?? null) === techId;
  return {
    units: rosterOf(civ).filter((d) => d.recruitable && by(d)),
    gear: b?.gear.filter(by) ?? [],
    banners: b?.banners.filter(by) ?? [],
  };
}
