import { describe, expect, it } from 'vitest';
import { aiTurn, type AiHooks } from '../src/campaign/ai';
import { applyOutcome, autoResolve, buildSetup, odds } from '../src/campaign/encounter';
import { outfit, pickUnit } from '../src/campaign/levy';
import { newGame, SAVE_VERSION } from '../src/campaign/newgame';
import {
  armiesOf,
  armouryAt,
  armyAt,
  armyPower,
  availableUnits,
  bannerOffers,
  buyItem,
  citiesOf,
  declareWar,
  defencePower,
  dropGear,
  fitGear,
  foundCity,
  gearOffers,
  giveBanner,
  gridOf,
  itemCost,
  itemName,
  makeReg,
  raisable,
  regPower,
  retrain,
  retrainOffers,
  spawn,
  unitCost,
  whyNotRaise,
} from '../src/campaign/rules';
import { economy, endTurn } from '../src/campaign/turn';
import type { Army, City, GameState, Regiment } from '../src/campaign/types';
import { ARMY_BOOKS } from '../src/data/armies';
import { CIVS } from '../src/data/civs';
import { bannersFor, gearFor, MAX_GEAR } from '../src/data/gear';
import { heirs, rosterOf, startingArmy, unlocks } from '../src/data/rosters';
import { TECHS } from '../src/data/techs';
import { ARMY_CAP, COMMON, RECRUITABLE, UNITS } from '../src/data/units';

const nations = CIVS.map((c) => c.id);
/** A nation's capital with its first army inside, plenty of gold and every technology. */
function capital(civ = 'rome', techs = TECHS.map((t) => t.id)): { s: GameState; city: City; army: Army } {
  const s = newGame({ civ, rivals: 2, size: 'small', difficulty: 'normal', seed: 42 });
  const city = foundCity(
    s,
    armiesOf(s, 0).find((a) => a.kind === 'settler')!,
  )!;
  Object.assign(s.factions[0], { gold: 5000, techs });
  return { s, city, army: armyAt(s, city.tile)! };
}
const only = (s: GameState, a: Army, type: string): Regiment => (a.regs = [makeReg(s, type)])[0];
const hooks = (s: GameState): AiHooks => ({
  move() {},
  async fight(e) {
    const setup = buildSetup(s, e);
    applyOutcome(s, e, setup, autoResolve(s, setup));
  },
  async peaceOffer() {
    return true;
  },
});

describe('raising regiments', () => {
  it.each(nations)('offers %s its own regiments and nobody else’s, as its knowledge grows', (civ) => {
    const { s, city } = capital(civ, ['farming']),
      f = s.factions[0];
    let had = 0;
    for (const { id } of TECHS) {
      if (!f.techs.includes(id)) f.techs.push(id);
      const now = availableUnits(s, 0);
      expect(now.every((d) => d.civ === civ && (!d.tech || f.techs.includes(d.tech)))).toBe(true);
      expect(now.length).toBeGreaterThanOrEqual(had);
      had = now.length;
      expect(raisable(s, city)).toEqual(rosterOf(civ).filter((d) => !whyNotRaise(s, city, d)));
    }
    expect(had).toBe(rosterOf(civ).length);
  });

  it('says what is missing', () => {
    const { s, city } = capital('rome', ['farming']),
      roster = rosterOf('rome'),
      late = roster.find((d) => d.tech === 'steel') ?? roster.find((d) => d.tier === 4)!;
    expect(whyNotRaise(s, city, late)).toMatch(/^Needs [A-Z]/);
    expect(whyNotRaise(s, city, rosterOf('gaul')[0])).toBe('Rome does not raise them');
    expect(whyNotRaise(s, city, UNITS.swordsmen)).toBe('Rome does not raise them');
    s.factions[0].techs = TECHS.map((t) => t.id);
    for (const [id, words] of [
      ['barracks', 'Needs barracks'],
      ['stables', 'Needs stables'],
      ['workshop', 'Needs a workshop'],
    ]) {
      const d = { ...roster[0], building: id };
      roster.push(d);
      expect(whyNotRaise(s, city, d)).toBe(words);
      expect(raisable(s, city)).not.toContain(d);
      city.buildings.push(id);
      expect(whyNotRaise(s, city, d)).toBe('');
      roster.pop();
    }
  });

  it('lists what each technology gives, every regiment and piece exactly once', () => {
    for (const civ of nations) {
      const all = [null, ...TECHS.map((t) => t.id)].map((t) => unlocks(civ, t)),
        b = ARMY_BOOKS[civ];
      expect(new Set(all.flatMap((x) => x.units))).toEqual(new Set(rosterOf(civ)));
      expect(all.reduce((n, x) => n + x.gear.length, 0)).toBe(b.gear.length);
      expect(all.reduce((n, x) => n + x.banners.length, 0)).toBe(b.banners.length);
    }
    // The texts of the tree are the same for everyone, so they must not name anybody's regiments.
    for (const t of TECHS) {
      expect(t.effect.length).toBeGreaterThan(5);
      for (const d of RECRUITABLE) expect(t.effect).not.toContain(d.name);
    }
  });

  it('starts every nation with four or five regiments of its own, about equally strong', () => {
    for (const civ of nations) {
      const l = startingArmy(civ),
        n = l.reduce((k, d) => k + d.power, 0);
      expect(l.every((d) => d.civ === civ && !d.tech && !d.needs)).toBe(true);
      expect(l.filter((d) => d.cls === 'infantry').length).toBeGreaterThanOrEqual(l.length / 2);
      expect(Math.abs(n - 40), `${civ}: ${n}`).toBeLessThanOrEqual(4);
    }
  });

  it('gives raiders and the town watch common regiments', () => {
    const { s } = capital();
    const raiders = armiesOf(s, s.raiders).flatMap((a) => a.regs);
    expect(raiders.length).toBeGreaterThan(0);
    expect(raiders.every((r) => !UNITS[r.type].civ)).toBe(true);
  });
});

describe('the armoury', () => {
  it('equips only in a quiet city of one’s own, and only for gold', () => {
    const { s, city, army } = capital(),
      r = army.regs[0],
      g = gearFor(r.type)[0];
    expect(armouryAt(s, army)).toBe(city);
    const cost = gearOffers(s, army, r).find((o) => o.item === g)!.cost;
    s.factions[0].gold = cost - 1;
    expect(gearOffers(s, army, r).find((o) => o.item === g)!.why).toBe(`Costs ${cost} gold`);
    expect(fitGear(s, army, r, g.id)).toBe(false);
    s.factions[0].gold = cost;
    city.unrest = 2;
    expect(fitGear(s, army, r, g.id)).toBe(false);
    city.unrest = 0;
    const before = regPower(r);
    expect(fitGear(s, army, r, g.id)).toBe(true);
    expect([s.factions[0].gold, r.equipment]).toEqual([0, [g.id]]);
    expect(regPower(r)).toBeGreaterThan(before);
    const field = spawn(s, 0, gridOf(s).adj(city.tile)[0], 'army', [makeReg(s, r.type)]);
    s.factions[0].gold = 5000;
    for (const o of [
      ...gearOffers(s, field, field.regs[0]),
      ...bannerOffers(s, field, field.regs[0]),
      ...retrainOffers(s, field, field.regs[0]),
    ])
      expect(o.why).toBe('Only in one of your cities');
  });

  it('offers nothing the nation has not learned', () => {
    for (const civ of nations) {
      const { s, army } = capital(civ, ['farming']),
        r = army.regs[0];
      for (const o of [...gearOffers(s, army, r), ...bannerOffers(s, army, r), ...retrainOffers(s, army, r)])
        expect(o.item.tech ?? null).toBeNull();
    }
  });

  it('carries two pieces of different kinds, swaps within a kind, and pays only the difference for a better make', () => {
    for (const civ of nations)
      for (const d of rosterOf(civ)) {
        const { s, army } = capital(civ),
          r = only(s, army, d.id),
          child = gearFor(d.id).find((g) => g.from?.some((p) => gearFor(d.id).some((x) => x.id === p)));
        if (child) {
          const parent = gearFor(d.id).find((x) => child.from!.includes(x.id))!;
          expect(fitGear(s, army, r, parent.id)).toBe(true);
          const o = gearOffers(s, army, r).find((x) => x.item === child)!;
          expect(o.cost).toBe(child.price! - parent.price!);
          expect(fitGear(s, army, r, child.id)).toBe(true);
          expect(r.equipment).toEqual([child.id]);
        }
        const kinds = [...new Set(gearFor(d.id).map((g) => g.kind))];
        for (const k of kinds)
          fitGear(
            s,
            army,
            r,
            gearFor(d.id).find((g) => g.kind === k && !r.equipment?.includes(g.id))?.id ?? '',
          );
        expect(r.equipment!.length).toBe(MAX_GEAR);
        const third = gearOffers(s, army, r).find(
          (o) => !gearFor(d.id).some((g) => r.equipment!.includes(g.id) && g.kind === o.item.kind),
        );
        if (third) expect(third.why).toBe('Carries 2 pieces already');
        for (const id of [...r.equipment!]) dropGear(r, id);
        expect(r).not.toHaveProperty('equipment');
      }
  });

  it('gives banners of the nation', () => {
    const { s, army } = capital('persia'),
      r = army.regs[0],
      [o] = bannerOffers(s, army, r);
    expect(o.item.civ).toBe('persia');
    const gold = s.factions[0].gold;
    expect(giveBanner(s, army, r, o.item.id)).toBe(true);
    expect([r.banner, s.factions[0].gold]).toEqual([o.item.id, gold - o.cost]);
    expect(bannerOffers(s, army, r).map((x) => x.item)).not.toContain(o.item);
    expect(giveBanner(s, army, r, 'dread')).toBe(false);
  });
});

describe('retraining', () => {
  it('leads along the tree, and keeps experience, the share of men and whatever still suits', () => {
    for (const civ of nations)
      for (const d of rosterOf(civ))
        for (const p of d.from ?? []) {
          const { s, city, army } = capital(civ);
          city.buildings.push('barracks', 'stables', 'workshop');
          const r = only(s, army, p),
            old = UNITS[p];
          Object.assign(r, { men: Math.round(old.men / 2), xp: 4 });
          for (const g of gearFor(p)) if (r.equipment?.length !== MAX_GEAR) fitGear(s, army, r, g.id);
          giveBanner(s, army, r, bannersFor(p).find((b) => b.civ)?.id ?? '');
          const { gold } = s.factions[0],
            { cost } = retrainOffers(s, army, r).find((o) => o.item === d)!,
            carriedBefore = [...r.equipment!];
          expect(cost).toBeGreaterThanOrEqual(8);
          army.mp = 3;
          expect(retrain(s, army, r, d.id), `${p} to ${d.id}`).toBe(true);
          expect([r.type, r.xp, army.mp, s.factions[0].gold]).toEqual([d.id, 4, 0, gold - cost]);
          expect(Math.abs(r.men / d.men - 0.5)).toBeLessThan(0.13);
          const fits = gearFor(d.id).map((g) => g.id);
          expect(r.equipment ?? []).toEqual(carriedBefore.filter((id) => fits.includes(id)));
          if (r.banner) expect(bannersFor(d.id).map((b) => b.id)).toContain(r.banner);
        }
  });

  it('is dearer than nothing and cheaper than raising the regiment anew and buying it', () => {
    const { s, city, army } = capital('rome');
    for (const d of rosterOf('rome'))
      for (const p of d.from ?? []) {
        const r = only(s, army, p),
          { cost } = retrainOffers(s, army, r).find((o) => o.item === d)!;
        expect(cost).toBeLessThan(unitCost(s, city, d) * 2.4 + 10);
      }
  });

  it('asks for the building the regiment needs', () => {
    const { s, city, army } = capital(),
      all = nations.flatMap((civ) => rosterOf(civ)).filter((d) => d.building && d.from?.length);
    for (const d of all) {
      s.factions[0].civ = d.civ!;
      city.buildings = [];
      const r = only(s, army, d.from![0]),
        why = (): string => retrainOffers(s, army, r).find((o) => o.item === d)!.why;
      expect(why()).toMatch(/^Needs /);
      expect(retrain(s, army, r, d.id)).toBe(false);
      city.buildings = [d.building!];
      expect(why()).toBe('');
    }
  });

  it('makes a common regiment into a national one of its class', () => {
    for (const civ of nations)
      for (const c of RECRUITABLE) {
        const { s, city, army } = capital(civ);
        city.buildings.push('barracks', 'stables', 'workshop');
        const r = only(s, army, c.id),
          offers = retrainOffers(s, army, r);
        expect(offers.length, `${c.id} in ${civ}`).toBeGreaterThan(0);
        expect(offers.length).toBeLessThanOrEqual(3);
        for (const o of offers) {
          expect([o.item.civ, o.item.cls]).toEqual([civ, c.cls]);
          expect(['elephant', 'chariot']).not.toContain(o.item.look?.mount);
        }
        expect(retrain(s, army, r, offers[0].item.id)).toBe(true);
        // And from there along the nation's own tree.
        expect(retrainOffers(s, army, r).every((o) => o.item.from?.includes(r.type))).toBe(true);
      }
    expect(heirs('swordsmen', 'rome', ['farming']).every((d) => !d.tech)).toBe(true);
    expect(heirs('militia', 'rome', [])).toEqual([]);
  });
});

describe('in battle', () => {
  /** An army with something to carry in front of a walled city. */
  function siege(): { s: GameState; army: Army; town: City; e: Parameters<typeof buildSetup>[1] } {
    const { s, army } = capital();
    const settler = armiesOf(s, 1).find((a) => a.kind === 'settler')!,
      town = foundCity(s, settler)!;
    declareWar(s, 0, 1);
    s.armies = s.armies.filter((a) => a.owner !== 1);
    army.tile = gridOf(s).adj(town.tile)[0];
    return { s, army, town, e: { attacker: army.id, tile: town.tile, defender: 0, city: town.id } };
  }
  it('takes equipment and banners along, counts them, and brings them home', () => {
    const { s, army, e } = siege(),
      bare = armyPower(army),
      [low] = odds(buildSetup(s, e));
    const [a, b] = army.regs,
      g = gearFor(a.type)[0].id,
      flag = bannersFor(b.type).find((x) => x.civ)!.id;
    a.equipment = [g];
    b.banner = flag;
    expect(armyPower(army)).toBeGreaterThan(bare);
    const setup = buildSetup(s, e),
      units = setup.sides[0].units;
    expect(units[0]).toEqual({ regId: a.id, type: a.type, men: a.men, xp: 0, equipment: [g] });
    expect(units[1]).toEqual({ regId: b.id, type: b.type, men: b.men, xp: 0, banner: flag });
    expect(units[2]).not.toHaveProperty('equipment');
    expect(odds(setup)[0]).toBeGreaterThan(low);
    applyOutcome(s, e, setup, autoResolve(s, setup));
    for (const r of [a, b].filter((x) => army.regs.includes(x)))
      expect([r.equipment, r.banner]).toEqual(r === a ? [[g], undefined] : [undefined, flag]);
  });
  it('opens walls with any nation’s engines', () => {
    const { s, army, town, e } = siege();
    town.buildings.push('walls');
    const whole = odds(buildSetup(s, e))[1];
    for (const d of [...COMMON, ...nations.flatMap(rosterOf)].filter((x) => x.cls === 'siege')) {
      army.regs = [makeReg(s, army.regs[0].type), makeReg(s, d.id)];
      expect(odds(buildSetup(s, e))[1], d.id).toBeCloseTo((whole * 1.3) / 1.55, 5);
    }
    expect(defencePower(s, town.tile, true)).toBeLessThan(defencePower(s, town.tile));
  });
});

describe('rival nations', () => {
  it('raise a mixture, and cheaper regiments when poor', () => {
    for (const civ of nations) {
      const { s, city, army } = capital(civ);
      const raise = (gold: number): string[] => {
        s.factions[0].gold = gold;
        army.regs = [];
        for (let i = 0; i < 24; i++) army.regs.push(makeReg(s, pickUnit(s, city).id));
        return army.regs.map((r) => r.type);
      };
      const rich = raise(2000),
        classes = new Set(rich.map((t) => UNITS[t].cls)),
        cost = (l: string[]): number => l.reduce((n, t) => n + UNITS[t].cost, 0);
      expect(classes.size, civ).toBeGreaterThanOrEqual(4);
      expect(new Set(rich).size, civ).toBeGreaterThanOrEqual(6);
      expect(cost(raise(0)), civ).toBeLessThan(cost(rich));
    }
  });

  it('build engines when their enemies have walls', () => {
    const { s, city, army } = capital(),
      count = (): number => {
        army.regs = [];
        for (let i = 0; i < 30; i++) army.regs.push(makeReg(s, pickUnit(s, city).id));
        return army.regs.filter((r) => UNITS[r.type].cls === 'siege').length;
      };
    const calm = count(),
      town = foundCity(
        s,
        armiesOf(s, 1).find((a) => a.kind === 'settler')!,
      )!;
    town.tile = gridOf(s).within(city.tile, 5).at(-1)!;
    town.buildings.push('walls');
    declareWar(s, 0, 1);
    expect(count()).toBeGreaterThan(calm);
  });

  it('spend spare gold on their regiments, never the last of it', () => {
    for (const civ of nations) {
      const { s, army, city } = capital(civ);
      city.pop = 12;
      const power = armyPower(army);
      s.factions[0].gold = 95;
      outfit(s, 0, false);
      expect(s.factions[0].gold).toBe(95);
      s.factions[0].gold = 400;
      outfit(s, 0, false);
      expect(s.factions[0].gold).toBeGreaterThanOrEqual(90);
      expect(s.factions[0].gold).toBeLessThan(400);
      expect(armyPower(army)).toBeGreaterThan(power);
      const types = army.regs.map((r) => r.type).join();
      s.factions[0].gold = 400;
      outfit(s, 0, true);
      expect(army.regs.map((r) => r.type).join()).not.toBe(types);
      expect(s.factions[0].gold).toBeGreaterThanOrEqual(90);
    }
  });
});

describe('a campaign saved before nations had armies of their own', () => {
  /** The same format: common regiments, no equipment, and work begun on more of them. */
  function old(): GameState {
    const s = newGame({ civ: 'gaul', rivals: 3, size: 'small', difficulty: 'normal', seed: 7 });
    for (let f = 0; f < 4; f++) {
      const city = foundCity(
        s,
        armiesOf(s, f).find((a) => a.kind === 'settler')!,
      )!;
      city.pop = 4;
      city.queue = ['swordsmen', 'catapults', 'archers'].map((id) => ({ kind: 'unit', id }));
      s.factions[f].techs = ['farming', 'bronze', 'archery', 'iron', 'husbandry', 'riding'];
      armyAt(s, city.tile)!.regs = ['warband', 'swordsmen', 'archers', 'horsemen', 'pikemen'].map(
        (type, i) => ({ id: s.nextId++, type, men: UNITS[type].men - i, xp: i }),
      );
    }
    return JSON.parse(JSON.stringify(s)) as GameState;
  }
  it('loads, finishes what was begun and keeps its regiments', () => {
    expect(SAVE_VERSION).toBe(1);
    const s = old(),
      [city] = citiesOf(s, 0),
      army = armyAt(s, city.tile)!;
    s.factions[0].gold = 1000;
    expect(itemName(city.queue[0])).toBe('Swordsmen');
    expect(buyItem(s, city)).toBe(true);
    expect(army.regs.map((r) => r.type)).toEqual([
      'warband',
      'swordsmen',
      'archers',
      'horsemen',
      'pikemen',
      'swordsmen',
    ]);
    expect(availableUnits(s, 0).every((d) => d.civ === 'gaul')).toBe(true);
    expect(retrain(s, army, army.regs[0], retrainOffers(s, army, army.regs[0])[0].item.id)).toBe(true);
    expect(UNITS[army.regs[0].type].civ).toBe('gaul');
  });
  it('drops work on what no longer exists', () => {
    const s = old(),
      [city] = citiesOf(s, 0);
    city.queue = [
      { kind: 'unit', id: 'gaul-forgotten' },
      { kind: 'building', id: 'colossus' },
      { kind: 'unit', id: 'scout' },
    ];
    expect(itemCost(s, city, city.queue[0])).toBe(0);
    expect(itemName(city.queue[1])).toBeTruthy();
    economy(s, 0);
    expect(city.queue.every((q) => q.id === 'scout')).toBe(true);
  });
  it('plays on, and its nations bring their armies up to date', { timeout: 60000 }, async () => {
    const s = old(),
      h = hooks(s);
    s.factions[0].human = false;
    while (!s.winner && s.turn < 60) {
      await aiTurn(s, 0, h);
      await endTurn(s, h);
    }
    const regs = s.armies.filter((a) => a.owner !== s.raiders).flatMap((a) => a.regs);
    expect(regs.some((r) => UNITS[r.type].civ)).toBe(true);
    expect(s.armies.every((a) => a.regs.length <= ARMY_CAP)).toBe(true);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});
