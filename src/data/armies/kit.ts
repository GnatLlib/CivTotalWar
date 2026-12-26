/** Turns the short form in which a nation's army is written down into full table rows. */

import type { Banner, Gear } from '../gear-types';
import type { Look } from '../looks';
import { priceOf, rating, upkeepOf } from '../rating';
import { UNIT_BASE, type Tier, type UnitClass, type UnitDef } from '../unit-types';

/** A row of a tree. */
export interface TreeLine {
  id: string;
  name: string;
}
export type Era = 'early' | 'classical' | 'late';
export interface ArmyBook {
  civ: string;
  /** How this nation fights, in two or three sentences. */
  about: string;
  unitLines: TreeLine[];
  units: UnitDef[];
  gearLines: TreeLine[];
  gear: Gear[];
  banners: Banner[];
  /** Ready-made armies: unit ids and how many of each, the most typical first. */
  armies: Record<Era, [string, number][]>;
}

type Physical = Partial<UnitDef>;
/** Men and what they ride or work. A unit states only what differs. */
const FOOT: Physical = { men: 80 };
const MOUNT: Record<NonNullable<Look['mount']>, Physical> = {
  horse: { men: 40, hp: 34, walk: 4.2, run: 11, interval: 1.6, mass: 3.2, files: 14, spacing: 2, reach: 2.2 },
  camel: { men: 40, hp: 38, walk: 4, run: 9.6, interval: 1.6, mass: 3.4, files: 14, spacing: 2, reach: 2.3 },
  chariot: {
    men: 16,
    hp: 110,
    walk: 4,
    run: 10,
    interval: 1.4,
    mass: 7,
    files: 6,
    spacing: 4.4,
    reach: 2.6,
    girth: 1.5,
  },
  elephant: {
    men: 10,
    hp: 260,
    walk: 3.4,
    run: 7,
    interval: 1.5,
    mass: 14,
    files: 5,
    spacing: 5,
    reach: 3,
    girth: 1.8,
  },
};
const ENGINE: Record<NonNullable<Look['engine']>, Physical> = {
  catapult: { range: 210, minRange: 45, ammo: 22, reload: 11, mdmg: 32, ap: 0.8, scatter: 5 },
  trebuchet: { range: 240, minRange: 60, ammo: 16, reload: 14, mdmg: 46, ap: 0.85, scatter: 5, blast: 3.1 },
  ballista: { range: 200, minRange: 25, ammo: 26, reload: 8, mdmg: 40, ap: 0.9, scatter: 2, blast: 1.6 },
  // Smaller and closer together than the other engines, so that a long line of them fits on the field.
  scorpion: {
    men: 6,
    files: 6,
    spacing: 4.2,
    range: 160,
    minRange: 15,
    ammo: 34,
    reload: 5,
    mdmg: 26,
    ap: 0.85,
    scatter: 1.6,
    blast: 1.2,
  },
  firepot: { range: 170, minRange: 40, ammo: 18, reload: 11, mdmg: 24, ap: 0.5, scatter: 5.5, blast: 3.6 },
};
const CREW: Physical = { men: 4, hp: 130, walk: 1.5, run: 1.9, mass: 9, files: 4, spacing: 7, mp: 2 };
/** Missile weapons, given to every regiment of class 'missile' that holds one. */
const SHOT: Partial<Record<Look['weapon'], Physical>> = {
  bow: { range: 110, ammo: 24, reload: 5.2, mdmg: 9, scatter: 3.4 },
  crossbow: { range: 105, ammo: 20, reload: 7.4, mdmg: 17, scatter: 2.4, ap: 0.55 },
  sling: { range: 95, ammo: 28, reload: 4.6, mdmg: 7.5, scatter: 3.8, ap: 0.3 },
  javelin: { range: 48, ammo: 10, reload: 4, mdmg: 15, scatter: 3.6, ap: 0.35 },
};

function body(cls: UnitClass, look: Look): Physical {
  if (look.engine) return { ...CREW, ...ENGINE[look.engine] };
  const ride = look.mount ? { ...MOUNT[look.mount], mp: 5 } : FOOT;
  if (cls === 'missile') return { ...ride, men: 60, spacing: 1.4, run: 4.9, ...SHOT[look.weapon] };
  if (look.weapon === 'pike' && !look.mount)
    return { ...ride, men: 90, reach: 4.4, files: 15, spacing: 1, walk: 2, run: 3.7, mass: 1.2 };
  if (cls === 'spear') return { ...ride, reach: 2.4, mass: 1.1 };
  return ride;
}

/** Ids here are short; `book` puts the nation in front, so `hastati` becomes `rome-hastati`. */
export type UnitRow = {
  id: string;
  name: string;
  cls: UnitClass;
  tier: Tier;
  line: string;
  look: Look;
  atk: number;
  def: number;
  armor: number;
  dmg: number;
  desc: string;
} & Partial<Omit<UnitDef, 'power' | 'cost' | 'upkeep' | 'civ' | 'recruitable'>>;
export type GearRow = Omit<Gear, 'civ' | 'price' | 'power' | 'tier' | 'tech' | 'line'> & {
  tier: Tier;
  tech: string | null;
  line: string;
};
export type BannerRow = Omit<Banner, 'civ' | 'price' | 'tier' | 'tech'> & { tier: Tier; tech: string | null };

/** Gold for one piece of equipment, by tier. */
export const GEAR_PRICE: Record<Tier, number> = { 1: 10, 2: 18, 3: 28, 4: 42, 5: 60 };

export function book(b: {
  civ: string;
  about: string;
  unitLines: TreeLine[];
  units: UnitRow[];
  gearLines: TreeLine[];
  gear: GearRow[];
  banners: BannerRow[];
  armies: Record<Era, [string, number][]>;
}): ArmyBook {
  const full = (id: string): string => `${b.civ}-${id}`,
    all = (ids?: string[]) => (ids ? { from: ids.map(full) } : {});
  const own = { civ: b.civ };
  return {
    ...b,
    units: b.units.map((r) => {
      const d = {
        ...UNIT_BASE,
        ...body(r.cls, r.look),
        ...r,
        ...own,
        ...all(r.from),
        id: full(r.id),
      } as UnitDef;
      const power = Math.round(rating(d));
      return { ...d, power, cost: priceOf(d, power), upkeep: upkeepOf(power) };
    }),
    gear: b.gear.map((g) => ({
      ...g,
      ...own,
      ...all(g.from),
      ...(g.not && { not: g.not.map(full) }),
      id: full(g.id),
      price: GEAR_PRICE[g.tier],
    })),
    banners: b.banners.map((x) => ({
      ...x,
      ...own,
      ...(x.not && { not: x.not.map(full) }),
      id: full(x.id),
      price: GEAR_PRICE[x.tier] + 10,
    })),
    armies: Object.fromEntries(
      Object.entries(b.armies).map(([k, l]) => [k, l.map(([id, n]) => [full(id), n])]),
    ) as ArmyBook['armies'],
  };
}
