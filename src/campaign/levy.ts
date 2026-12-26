/** How rival nations raise, retrain and equip their regiments. */

import { heirs, rosterOf } from '../data/rosters';
import type { UnitClass, UnitDef } from '../data/unit-types';
import { UNITS } from '../data/units';
import {
  armiesOf,
  armouryAt,
  atWar,
  bannerOffers,
  factionReport,
  fitGear,
  gearOffers,
  giveBanner,
  gridOf,
  raisable,
  regPower,
  retrain,
  retrainOffers,
  unitCost,
  withGear,
} from './rules';
import type { Army, City, GameState, Regiment } from './types';

/** Gold a nation keeps for bad times, and for finishing what its cities build. */
const RESERVE = 90;

/** Share of its regiments a nation would like of each class. */
const SHARE: Record<UnitClass, number> = {
  infantry: 0.34,
  spear: 0.2,
  missile: 0.25,
  cavalry: 0.17,
  siege: 0.04,
};
/** The same while the enemies in reach sit behind walls. */
const ENGINES = 0.11;

function facesWalls(s: GameState, f: number, c: City): boolean {
  const g = gridOf(s);
  return s.cities.some(
    (x) => x.buildings.includes('walls') && atWar(s, f, x.owner) && g.dist(x.tile, c.tile) <= 14,
  );
}

/** The regiment a city should raise next: good value, of a class that is short, and not always the same one. */
export function pickUnit(s: GameState, c: City): UnitDef {
  const f = c.owner,
    byClass: Partial<Record<UnitClass, number>> = {},
    byType: Record<string, number> = {};
  let total = 1;
  for (const a of armiesOf(s, f))
    for (const r of a.regs) {
      const k = UNITS[r.type].cls;
      byClass[k] = (byClass[k] ?? 0) + 1;
      byType[r.type] = (byType[r.type] ?? 0) + 1;
      total++;
    }
  // The poor count every coin. The rich pay for quality, since an army only has room for so many regiments.
  const { gold } = s.factions[f],
    income = factionReport(s, f).gold,
    taste = gold < 60 && income < 5 ? 0.85 : gold > 150 && income > 15 ? 1.4 : 1.2,
    engines = facesWalls(s, f, c) ? ENGINES : SHARE.siege;
  let best: UnitDef | null = null,
    most = -1;
  for (const d of raisable(s, c)) {
    const want = d.cls === 'siege' ? engines : SHARE[d.cls],
      lack = Math.max(0.05, 1 + ((want - (byClass[d.cls] ?? 0) / total) * 0.8) / want),
      same = (byType[d.id] ?? 0) / ((byClass[d.cls] ?? 0) + 2),
      v = (Math.pow(d.power, taste) / unitCost(s, c, d)) * lack * (1 - 0.5 * same);
    if (v > most) {
      most = v;
      best = d;
    }
  }
  return best!;
}

interface Deal {
  /** Strength gained for each piece of gold. */
  worth: number;
  cost: number;
  take: () => boolean;
}
/** Below this the money does more good in a city. */
const LEAST = 0.04;

/** A banner is worth more than its bearers' own strength shows, for everyone near them sees it. */
const BANNER = 1.6;

/** The best thing gold can do for this regiment here, or null. */
function bestDeal(s: GameState, a: Army, r: Regiment, purse: number, change: boolean): Deal | null {
  // Judged at full numbers: the regiment will be back to them long before the purchase wears out.
  const full = (x: Partial<Regiment>): number => {
      const y = { ...r, ...x };
      return regPower({ ...y, men: UNITS[y.type].men });
    },
    now = full({});
  let best: Deal | null = null;
  const weigh = (cost: number, x: Partial<Regiment>, take: () => boolean, k = 1): void => {
    if (cost > purse) return;
    const worth = ((full(x) - now) * k) / cost;
    if (worth > (best?.worth ?? LEAST)) best = { worth, cost, take };
  };
  if (change) {
    for (const o of retrainOffers(s, a, r))
      if (!o.why) weigh(o.cost, { type: o.item.id }, () => retrain(s, a, r, o.item.id));
    return best;
  }
  for (const o of gearOffers(s, a, r))
    if (!o.why) weigh(o.cost, { equipment: withGear(r, o.item) }, () => fitGear(s, a, r, o.item.id));
  // One banner is enough for a lifetime.
  if (!r.banner)
    for (const o of bannerOffers(s, a, r))
      if (!o.why) weigh(o.cost, { banner: o.item.id }, () => giveBanner(s, a, r, o.item.id), BANNER);
  return best;
}

/**
 * Spends spare gold on the regiments standing in the nation's cities, the best bargains first: equipment and
 * banners, or new training (`change`), which costs them the turn and so waits until no enemy is near.
 */
export function outfit(s: GameState, f: number, change: boolean): void {
  const fac = s.factions[f],
    purse = (): number => fac.gold - RESERVE;
  if (purse() < 10 || (change && factionReport(s, f).gold < 3)) return;
  const open = armiesOf(s, f)
    .filter((a) => armouryAt(s, a) && (!change || safeAt(s, a)))
    .flatMap((a) => a.regs.map((r) => ({ a, r, deal: bestDeal(s, a, r, purse(), change) })));
  while (purse() >= 10) {
    const x = open.reduce((m, y) => ((y.deal?.worth ?? 0) > (m.deal?.worth ?? 0) ? y : m), open[0]);
    if (!x?.deal) return;
    if (x.deal.cost <= purse()) x.deal.take();
    x.deal = bestDeal(s, x.a, x.r, purse(), change);
  }
}
function safeAt(s: GameState, a: Army): boolean {
  const g = gridOf(s);
  return !s.armies.some(
    (x) => x.kind === 'army' && atWar(s, a.owner, x.owner) && g.dist(x.tile, a.tile) <= 3,
  );
}
/** Whether an army with nothing better to do should go home to be brought up to date. */
export function outdated(s: GameState, a: Army): boolean {
  const { civ, gold, techs } = s.factions[a.owner];
  return (
    gold > RESERVE + 60 &&
    a.regs.some(({ type }) =>
      (UNITS[type].civ ? rosterOf(civ).filter((d) => d.from?.includes(type)) : heirs(type, civ, techs)).some(
        (d) => !d.tech || techs.includes(d.tech),
      ),
    )
  );
}
