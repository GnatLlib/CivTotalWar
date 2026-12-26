/** What the campaign panels say about regiments and what they carry, worked out from the rules. No DOM. */

import { ARMY_BOOKS } from '../../data/armies';
import { BUILDING } from '../../data/buildings';
import {
  ALL_GEAR,
  bannerOf,
  equipped,
  gearOf,
  type Banner,
  type Carried,
  type Gear,
  type GearKind,
} from '../../data/gear';
import { rosterOf } from '../../data/rosters';
import { TECH } from '../../data/techs';
import { COMMON, type UnitClass, type UnitDef } from '../../data/units';
import { STATS, type Stat } from '../../ui/faction-facts';
import type { Effect } from '../../ui/gear-facts';
import { armouryAt, availableUnits, cityAt, hasResource, knows, unitCost, type Offer } from '../rules';
import type { Army, City, Faction, GameState, Regiment } from '../types';

export const CLASSES: UnitClass[] = ['infantry', 'spear', 'missile', 'cavalry', 'siege'];

// ---------- recruiting ----------

export interface Recruit {
  def: UnitDef;
  /** Production. */
  cost: number;
  /** What the city lacks to raise it, in words for the player, or an empty string. */
  why: string;
  /** A resource the nation lacks, which makes the regiment dearer. */
  short: 'iron' | 'horses' | null;
  /** The city can raise a stronger regiment of the same row of the tree instead. */
  outdated: boolean;
}
/** Every regiment the nation knows how to raise, class by class, the strongest first. */
export function recruits(s: GameState, c: City): Recruit[] {
  const all = availableUnits(s, c.owner).map((def) => ({
    def,
    cost: unitCost(s, c, def),
    why: def.building && !c.buildings.includes(def.building) ? `needs ${BUILDING[def.building].name}` : '',
    short: def.needs && !hasResource(s, c.owner, def.needs) ? def.needs : null,
  }));
  return all
    .map((r) => ({
      ...r,
      outdated: all.some(
        (o) =>
          r.def.line !== undefined &&
          o.def.line === r.def.line &&
          o.def.cls === r.def.cls &&
          o.def.power > r.def.power &&
          !o.why &&
          // Without the iron the older regiment is still the sensible choice.
          (!o.short || !!r.short),
      ),
    }))
    .sort((a, b) => CLASSES.indexOf(a.def.cls) - CLASSES.indexOf(b.def.cls) || b.def.power - a.def.power);
}

// ---------- figures ----------

const stat = (id: string): Stat => STATS.find((x) => x.id === id)!;
/** The figures that tell regiments apart, in the order they are shown. */
export const FIGURES: Stat[] = [
  ...['men', 'atk', 'def', 'armor', 'morale', 'dmg', 'ap', 'charge', 'run', 'vsCav'].map(stat),
  ...['range', 'ammo', 'mdmg', 'reload'].map(stat),
  {
    id: 'scatter',
    label: 'Scatter',
    hint: 'How far shots stray, in metres for every 100 m they fly.',
    get: (d) => (d.range ? d.scatter : null),
    low: true,
  },
  {
    id: 'tire',
    label: 'Tiring',
    hint: 'How fast it tires, compared with an ordinary regiment.',
    get: (d) => d.tire * 100,
    unit: '%',
    low: true,
  },
  stat('upkeep'),
];
const round1 = (v: number): number => Math.round(v * 10) / 10;
export const figure = (st: Stat, d: UnitDef): string | null => {
  const v = st.get(d);
  return v === null ? null : `${round1(v)}${st.unit ?? ''}`;
};
/** What becomes different when a regiment turns from one set of figures into another, the good side first. */
export function changes(from: UnitDef, to: UnitDef): Effect[] {
  const out: Effect[] = [];
  if (!from.range !== !to.range)
    out.push(to.range ? { text: 'Shoots', good: true } : { text: 'No longer shoots', good: false });
  for (const st of FIGURES) {
    const a = st.get(from),
      b = st.get(to);
    if (a === null || b === null) continue;
    const by = round1(round1(b) - round1(a));
    if (by)
      out.push({
        text: `${by < 0 ? '−' : '+'}${Math.abs(by)}${st.unit ?? ''} ${st.label.toLowerCase()}`,
        good: by > 0 !== !!st.low,
      });
  }
  return out.sort((x, y) => Number(y.good) - Number(x.good));
}

// ---------- what a regiment carries ----------

export function carriedBy(type: string, c: Carried): (Gear | Banner)[] {
  const flag = bannerOf(type, c.banner);
  return [...gearOf(type, c.equipment), ...(flag ? [flag] : [])];
}
/** The figures the regiment would have with this piece, in place of any other of its kind. */
export function withPiece(r: Regiment, g: Gear | Banner): UnitDef {
  if (!('kind' in g)) return equipped(r.type, { equipment: r.equipment, banner: g.id });
  const rest = gearOf(r.type, r.equipment).filter((x) => x.kind !== g.kind);
  return equipped(r.type, { equipment: [...rest.map((x) => x.id), g.id], banner: r.banner });
}
/** What retraining into this type would leave behind, because the new regiment has no use for it. */
export function leftBehind(r: Regiment, type: string): (Gear | Banner)[] {
  const keep = carriedBy(type, r);
  return carriedBy(r.type, r).filter((g) => !keep.includes(g));
}

export const KINDS: GearKind[] = ['weapon', 'ammunition', 'shield', 'armour', 'mount', 'training'];
const PIECE = new Map(ALL_GEAR.map((g) => [g.id, g]));
/** Whether one piece grew out of the other, however many steps apart. */
const grewFrom = (g: Gear, id: string): boolean =>
  (g.from ?? []).some((p) => p === id || (PIECE.has(p) && grewFrom(PIECE.get(p)!, id)));
/** Pieces with a better version that the regiment has or could have. */
export function outdatedGear(r: Regiment, offers: Offer<Gear>[]): Set<Gear> {
  const all = [...gearOf(r.type, r.equipment), ...offers.map((o) => o.item)];
  return new Set(offers.map((o) => o.item).filter((g) => all.some((x) => grewFrom(x, g.id))));
}
/** What the regiment can be retrained into once its nation has learned more. */
export const laterRetraining = (f: Faction, r: Regiment): UnitDef[] =>
  rosterOf(f.civ).filter((d) => d.from?.includes(r.type) && !knows(f, d));

/** Why this army cannot use an armoury where it stands, or null if it can. */
export function armouryOff(s: GameState, a: Army): string | null {
  if (armouryAt(s, a)) return null;
  return cityAt(s, a.tile)?.owner === a.owner ? 'Closed during unrest' : 'Only in one of your cities';
}

// ---------- research ----------

export interface Unlocks {
  units: UnitDef[];
  gear: Gear[];
  banners: Banner[];
}
/** What a technology gives this nation's army. */
export function unlocks(civ: string, tech: string): Unlocks {
  const b = ARMY_BOOKS[civ],
    by = <T extends { tech?: string | null }>(l: T[] = []): T[] => l.filter((x) => x.tech === tech);
  return {
    units: by(rosterOf(civ)).filter((d) => d.recruitable),
    gear: by(b?.gear),
    banners: by(b?.banners),
  };
}
/** The technology's other effects. The table names common regiments, which a nation with its own never sees. */
export function otherEffects(tech: string): string {
  const parts = TECH[tech].effect.split('; ').filter((p) => !COMMON.some((d) => d.name === p)),
    text = parts.join('; ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
