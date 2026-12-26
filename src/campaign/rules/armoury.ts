/** Equipping regiments, giving them banners and retraining them, all of it for gold in one of the nation's cities. */

import { bannerOf, bannersFor, gearFor, gearOf, MAX_GEAR, type Banner, type Gear } from '../../data/gear';
import { heirs, rosterOf } from '../../data/rosters';
import { UNITS, type UnitDef } from '../../data/units';
import type { Army, City, Faction, GameState, Regiment } from '../types';
import { hasResource, lacksBuilding, SHORTAGE, unitCost } from './production';
import { cityAt } from './state';

/** Gold for each point of production a retrained regiment gains, and for the trouble. */
export const RETRAIN = { perProduction: 2, fee: 8 } as const;

/** The city whose workshops serve this army, or null. */
export function armouryAt(s: GameState, a: Army): City | null {
  const c = cityAt(s, a.tile);
  return a.kind === 'army' && c && c.owner === a.owner && !c.unrest ? c : null;
}
export const knows = (f: Faction, x: { tech?: string | null }): boolean =>
  !x.tech || f.techs.includes(x.tech);

export interface Offer<T> {
  item: T;
  /** Gold. */
  cost: number;
  /** Why it cannot be had now, in words for the player, or an empty string. */
  why: string;
}
const poor = (s: GameState, a: Army, cost: number): string =>
  !armouryAt(s, a)
    ? 'Only in one of your cities'
    : s.factions[a.owner].gold < cost
      ? `Costs ${cost} gold`
      : '';

/** Everything the regiment could carry with what its nation knows, pieces it already has left out. */
export function gearOffers(s: GameState, a: Army, r: Regiment): Offer<Gear>[] {
  const has = gearOf(r.type, r.equipment);
  return gearFor(r.type)
    .filter((g) => !has.includes(g) && knows(s.factions[a.owner], g))
    .map((g) => {
      const old = has.find((x) => x.kind === g.kind),
        // A piece made from the one it replaces costs only the difference.
        cost = Math.max(1, (g.price ?? 30) - (old && g.from?.includes(old.id) ? (old.price ?? 0) : 0)),
        full = !old && has.length >= MAX_GEAR ? `Carries ${MAX_GEAR} pieces already` : '';
      return { item: g, cost, why: full || poor(s, a, cost) };
    });
}
/** What the regiment carries once it has taken up this piece, by id. */
export const withGear = (r: Regiment, g: Gear): string[] => [
  ...gearOf(r.type, r.equipment)
    .filter((x) => x.kind !== g.kind)
    .map((x) => x.id),
  g.id,
];
export function fitGear(s: GameState, a: Army, r: Regiment, id: string): boolean {
  const o = gearOffers(s, a, r).find((x) => x.item.id === id);
  if (!o || o.why) return false;
  s.factions[a.owner].gold -= o.cost;
  r.equipment = withGear(r, o.item);
  return true;
}
/** Leaves a piece behind, for nothing. */
export function dropGear(r: Regiment, id: string): void {
  r.equipment = r.equipment?.filter((x) => x !== id);
  if (!r.equipment?.length) delete r.equipment;
}

export function bannerOffers(s: GameState, a: Army, r: Regiment): Offer<Banner>[] {
  const has = bannerOf(r.type, r.banner);
  return bannersFor(r.type)
    .filter((b) => b !== has && b.civ && knows(s.factions[a.owner], b))
    .map((item) => {
      const cost = item.price ?? 40;
      return { item, cost, why: poor(s, a, cost) };
    });
}
export function giveBanner(s: GameState, a: Army, r: Regiment, id: string): boolean {
  const o = bannerOffers(s, a, r).find((x) => x.item.id === id);
  if (!o || o.why) return false;
  s.factions[a.owner].gold -= o.cost;
  r.banner = id;
  return true;
}

/**
 * What the regiment can become with what its nation knows: whatever grows from it in the nation's tree, or for
 * a common regiment the national ones most like it.
 */
export function retrainOffers(s: GameState, a: Army, r: Regiment): Offer<UnitDef>[] {
  const f = s.factions[a.owner],
    city = armouryAt(s, a),
    old = UNITS[r.type];
  const next = old.civ
    ? rosterOf(f.civ).filter((d) => d.from?.includes(r.type) && knows(f, d))
    : heirs(r.type, f.civ, f.techs);
  return next.map((d) => {
    // Whatever makes regiments cheaper or dearer here does the same for the step from one to the other.
    const rate = city
        ? unitCost(s, city, d) / d.cost
        : d.needs && !hasResource(s, f.id, d.needs)
          ? 1 + SHORTAGE
          : 1,
      cost = Math.round(Math.max(0, d.cost - old.cost) * rate * RETRAIN.perProduction + RETRAIN.fee);
    return { item: d, cost, why: poor(s, a, cost) || (city ? lacksBuilding(city, d) : '') };
  });
}
/** The regiment keeps its experience, its share of men and whatever still suits it. The army loses the turn. */
export function retrain(s: GameState, a: Army, r: Regiment, type: string): boolean {
  const o = retrainOffers(s, a, r).find((x) => x.item.id === type);
  if (!o || o.why) return false;
  s.factions[a.owner].gold -= o.cost;
  r.men = Math.max(1, Math.round((r.men / UNITS[r.type].men) * o.item.men));
  r.type = type;
  const keep = gearOf(type, r.equipment).map((g) => g.id);
  if (keep.length) r.equipment = keep;
  else delete r.equipment;
  if (!bannerOf(type, r.banner)) delete r.banner;
  a.mp = 0;
  a.path = [];
  return true;
}
