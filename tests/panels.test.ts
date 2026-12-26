import { describe, expect, it } from 'vitest';
import { newGame } from '../src/campaign/newgame';
import {
  armiesOf,
  armouryAt,
  citiesOf,
  foundCity,
  gearOffers,
  fitGear,
  gridOf,
  isWater,
  retrain,
  retrainOffers,
} from '../src/campaign/rules';
import type { Army, City, GameState } from '../src/campaign/types';
import {
  armouryOff,
  carriedBy,
  changes,
  laterRetraining,
  leftBehind,
  outdatedGear,
  recruits,
  withPiece,
} from '../src/campaign/ui/regiment-facts';
import { ARMY_BOOKS } from '../src/data/armies';
import { equipped } from '../src/data/gear';
import { TECHS } from '../src/data/techs';
import { UNITS } from '../src/data/units';

const CIVS = Object.keys(ARMY_BOOKS);
const ALL = TECHS.map((t) => t.id);
/** A campaign whose player has a capital, an army in it, and the given knowledge. */
function start(civ: string, techs = ALL): { s: GameState; city: City; army: Army } {
  const s = newGame({ civ, rivals: 2, size: 'small', difficulty: 'normal', seed: 7 });
  s.factions[0].techs = techs;
  s.factions[0].gold = 1000;
  const mine = armiesOf(s, 0),
    settler = mine.find((a) => a.kind === 'settler')!;
  foundCity(s, settler);
  return { s, city: citiesOf(s, 0)[0], army: mine.find((a) => a.kind === 'army')! };
}

describe.each(CIVS)('recruiting for %s', (civ) => {
  it('folds a regiment away only for a stronger one the city can raise from the same row', () => {
    const { s, city } = start(civ);
    for (const buildings of [[], ['barracks', 'stables', 'workshop', 'temple', 'university']]) {
      city.buildings = buildings;
      const all = recruits(s, city),
        shown = all.filter((r) => !r.outdated);
      expect(all.length).toBeGreaterThan(shown.length);
      expect(shown.some((r) => !r.why)).toBe(true);
      for (const r of all.filter((x) => x.outdated))
        expect(
          shown.some((o) => o.def.line === r.def.line && !o.why && o.def.power > r.def.power),
          r.def.name,
        ).toBe(true);
    }
  });
  it('gives a reason for exactly the regiments whose building is missing', () => {
    const { s, city } = start(civ);
    for (const r of recruits(s, city))
      expect(!!r.why, r.def.name).toBe(!!r.def.building && !city.buildings.includes(r.def.building));
  });
});

describe('the armoury', () => {
  it('serves an army only in a city of its own that is at peace with itself', () => {
    const { s, city, army } = start('rome');
    expect(armouryOff(s, army)).toBeNull();
    city.unrest = 2;
    expect(armouryOff(s, army)).toBe('Closed during unrest');
    city.unrest = 0;
    army.tile = gridOf(s)
      .adj(city.tile)
      .find((t) => !isWater(s.tiles[t]))!;
    expect(armouryAt(s, army)).toBeNull();
    expect(armouryOff(s, army)).toBe('Only in one of your cities');
  });
  it.each(CIVS)('shows the figures the regiments of %s really get', (civ) => {
    const { s, army } = start(civ);
    for (const r of army.regs) {
      const { item, why } = gearOffers(s, army, r)[0],
        then = withPiece(r, item);
      expect(why).toBe('');
      expect(changes(equipped(r.type, r), then).length, item.name).toBeGreaterThan(0);
      expect(fitGear(s, army, r, item.id)).toBe(true);
      expect(equipped(r.type, r)).toEqual(then);
      expect(changes(then, then)).toEqual([]);
    }
  });
  it('calls a piece old when the regiment could have what grew out of it', () => {
    const { s, army } = start('rome'),
      r = army.regs[0],
      offers = gearOffers(s, army, r),
      old = outdatedGear(r, offers);
    expect(old.size).toBeGreaterThan(0);
    expect(old.size).toBeLessThan(offers.length);
    for (const g of offers.map((o) => o.item).filter((x) => x.from?.length))
      for (const o of offers) if (g.from!.includes(o.item.id)) expect(old.has(o.item)).toBe(true);
  });
  it.each(CIVS)('names what retraining leaves behind in %s, and what comes later', (civ) => {
    const { s, city, army } = start(civ);
    city.buildings = ['barracks', 'stables', 'workshop'];
    const r = army.regs[0];
    fitGear(s, army, r, gearOffers(s, army, r)[0].item.id);
    const o = retrainOffers(s, army, r).find((x) => !x.why)!;
    expect(o).toBeDefined();
    const before = carriedBy(r.type, r),
      lost = leftBehind(r, o.item.id);
    expect(retrain(s, army, r, o.item.id)).toBe(true);
    expect(carriedBy(r.type, r)).toEqual(before.filter((g) => !lost.includes(g)));

    const early = start(civ, ['farming']),
      next = laterRetraining(early.s.factions[0], early.army.regs[0]);
    expect(next.length).toBeGreaterThan(0);
    expect(next.every((d) => UNITS[d.id] === d && !!d.tech)).toBe(true);
  });
});
