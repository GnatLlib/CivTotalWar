import { describe, expect, it } from 'vitest';
import { BattleSim } from '../src/battle/sim';
import type { BattleSetup } from '../src/battle/types';
import { peaceScore, tradeScore } from '../src/campaign/ai';
import { buildSetup, odds } from '../src/campaign/encounter';
import { newGame } from '../src/campaign/newgame';
import {
  armouryAt,
  availableUnits,
  cityReport,
  declareWar,
  foundCity,
  gearOffers,
  gridOf,
  hasResource,
  isWater,
  lacksBuilding,
  makeReg,
  retrainOffers,
  spawn,
  stepCost,
  unitCost,
} from '../src/campaign/rules';
import type { City, GameState } from '../src/campaign/types';
import { CIV, CIVS, RAIDERS, type CivDef } from '../src/data/civs';
import { ARMY_BOOKS } from '../src/data/armies';
import { bannersFor, gearFor } from '../src/data/gear';
import { startingArmy } from '../src/data/rosters';
import { TECHS } from '../src/data/techs';
import { ARMY_CAP, UNITS, type UnitDef } from '../src/data/units';
import {
  DETAIL_STATS,
  MAIN_STATS,
  STATS,
  altered,
  carriers,
  cell,
  family,
  fielded,
  gearPrice,
  later,
  needs,
  roster,
  sorted,
  temper,
  traits,
} from '../src/ui/faction-facts';
import { newPlan, toBattleSetup } from '../src/ui/quick-army';

/** A nation without bonuses, to compare the others with. */
const PLAIN = RAIDERS;
const start = (civ: string): GameState =>
  newGame({ civ, rivals: 2, size: 'small', difficulty: 'normal', seed: 11 });
function capital(s: GameState): City {
  return foundCity(
    s,
    s.armies.find((a) => a.owner === 0 && a.kind === 'settler')!,
  )!;
}
/** What the nation can recruit. */
const recruits = (civ: string): UnitDef[] => roster(civ).filter((d) => d.recruitable);
/** The player's army holding up to a dozen of the nation's regiments, attacked next to its capital. */
function battle(civ: string, regs = recruits(civ).slice(0, ARMY_CAP)): BattleSetup {
  const s = start(civ);
  const c = capital(s);
  s.armies = s.armies.filter((a) => a.owner !== 0 || a.kind !== 'army');
  const def = spawn(
    s,
    0,
    c.tile,
    'army',
    regs.map((d) => makeReg(s, d.id)),
  );
  declareWar(s, 1, 0);
  const tile = gridOf(s)
    .adj(c.tile)
    .find((i) => !isWater(s.tiles[i]))!;
  const att = spawn(s, 1, tile, 'army', [makeReg(s, 'warband')]);
  return buildSetup(s, { attacker: att.id, tile: c.tile, defender: def.id, city: c.id });
}
const digits = (t: string): string[] => t.match(/\d+/g) ?? [];

describe('faction overview against the rules', () => {
  for (const civ of CIVS) {
    it(`${civ.name}: regiments match what takes the field`, () => {
      const seen = new Set<string>(),
        all = recruits(civ.id);
      for (let i = 0; i < all.length; i += ARMY_CAP) {
        const setup = battle(civ.id, all.slice(i, i + ARMY_CAP)),
          sim = new BattleSim(setup),
          mods = setup.sides[1].mods;
        expect(setup.sides[1].civ).toBe(civ.id);
        for (const u of sim.units.filter((x) => x.side === 1)) {
          seen.add(u.def.id);
          const f = fielded(u.def, civ);
          // A new general is level 1 and adds a little morale of their own, and so does the Guard's rank.
          const general = 2 + u.xp * 2;
          expect(sim.baseMorale(u) - general, u.def.id).toBe(f.morale);
          expect(u.def.charge * mods.chargeMul).toBe(f.charge);
          expect(sim.range(u)).toBe(f.range);
          expect(u.maxAmmo).toBe(f.ammo);
        }
      }
      expect([...seen].sort()).toEqual(
        roster(civ.id)
          .map((d) => d.id)
          .sort(),
      );
    });

    it(`${civ.name}: costs match the recruiting list`, () => {
      const s = start(civ.id),
        c = capital(s);
      for (const d of recruits(civ.id)) {
        const lacking = d.needs && !hasResource(s, 0, d.needs);
        const shown = lacking ? Number(digits(needs(d, civ).note)[0]) : fielded(d, civ).cost;
        expect(unitCost(s, c, d), d.id).toBe(shown);
        expect(unitCost(s, c, { ...d, needs: null }), d.id).toBe(fielded(d, civ).cost);
        // The building is named in the very words of the recruiting list, and only where it is needed.
        const { note } = needs(d, civ);
        if (d.building) expect(note, d.id).toContain(lacksBuilding(c, d));
        else expect((note.match(/Needs/g) ?? []).length, d.id).toBe(d.needs ? 1 : 0);
      }
    });

    it(`${civ.name}: city and marching bonuses are real`, () => {
      const s = start(civ.id),
        c = capital(s),
        mine = cityReport(s, c),
        forest = s.tiles.findIndex((t) => t.forest && !t.mountain && !t.hill && !isWater(t));
      const step = stepCost(s, forest, 0);
      s.factions[0].civ = PLAIN.id;
      const plain = cityReport(s, c);
      expect(mine.food - plain.food).toBe(civ.bonus.food ?? 0);
      expect(mine.gold / plain.gold).toBeCloseTo(1 + (civ.bonus.goldPct ?? 0) / 100);
      expect(stepCost(s, forest, 0) - step).toBe(civ.bonus.forestMarch ? 1 : 0);
    });

    it(`${civ.name}: every bonus is shown, and the one-line summary agrees`, () => {
      const shown = traits(civ);
      expect(shown.length).toBe(Object.keys(civ.bonus).length);
      expect(shown.length).toBeGreaterThan(0);
      const numbers = shown.flatMap((t) => digits(t.value));
      expect(digits(civ.perk).length).toBeGreaterThan(0);
      for (const n of digits(civ.perk)) expect(numbers).toContain(n);
      expect(civ.about.length).toBeGreaterThan(20);
      expect(digits(civ.about)).toEqual([]);
    });
  }

  it('says which bonuses automatic battles ignore', () => {
    const base = battle('rome'),
      str = (mods: object): number => {
        const b = structuredClone(base);
        Object.assign(b.sides[1].mods, mods);
        return odds(b)[1];
      };
    expect(str({ chargeMul: 2, rangeMul: 2, ammoMul: 2 })).toBe(str({}));
    expect(str({ morale: 20 })).toBeGreaterThan(str({}));
    for (const t of CIVS.flatMap(traits))
      expect(t.detail.includes('not in automatic'), t.label).toBe(
        ['Charge', 'Range', 'Ammunition'].includes(t.label),
      );
  });

  it('is right that quick battles count the bonuses that matter in a fight', () => {
    for (const c of CIVS) {
      const quick = toBattleSetup(newPlan(c.id), 1).sides[0].mods;
      // The campaign adds what its level 1 general is worth.
      expect(battle(c.id).sides[1].mods, c.id).toEqual({ ...quick, atk: 1.5, morale: quick.morale + 2 });
    }
  });

  it('is right that every nation recruits regiments of its own and nobody else’s', () => {
    for (const c of CIVS) {
      const s = start(c.id);
      s.factions[0].techs = TECHS.map((t) => t.id);
      const ids = (l: UnitDef[]): string[] => l.map((d) => d.id).sort();
      expect(ids(availableUnits(s, 0)), c.id).toEqual(ids(recruits(c.id)));
      expect(ids(recruits(c.id))).toEqual(ids(ARMY_BOOKS[c.id].units));
      for (const d of recruits(c.id)) expect(d.civ).toBe(c.id);
    }
  });

  it('is right that nobody starts ahead', () => {
    const power = CIVS.map((c) => {
      const s = start(c.id),
        mine = s.armies.filter((a) => a.owner === 0 && a.kind === 'army').flatMap((a) => a.regs);
      expect(mine.map((r) => r.type).sort()).toEqual(
        startingArmy(c.id)
          .map((d) => d.id)
          .sort(),
      );
      expect(s.factions[0].gold).toBe(start('rome').factions[0].gold);
      return mine.reduce((n, r) => n + UNITS[r.type].power, 0);
    });
    expect(Math.max(...power) / Math.min(...power)).toBeLessThan(1.25);
  });

  it('ranks tempers the way the computer acts on them', () => {
    const s = start('rome');
    declareWar(s, 1, 0);
    const by = [...CIVS].sort((a, b) => temper(a).rank - temper(b).rank);
    const will = by.map((c) => {
      s.factions[1].civ = c.id;
      return [peaceScore(s, 1, 0), tradeScore(s, 1, 0)];
    });
    for (let i = 1; i < will.length; i++) {
      expect(will[i][0]).toBeGreaterThanOrEqual(will[i - 1][0]);
      expect(will[i][1]).toBeGreaterThanOrEqual(will[i - 1][1]);
    }
    expect(temper(CIV.macedon)).toMatchObject({ label: 'Warlike', rank: 1 });
    expect(temper(CIV.egypt)).toMatchObject({ label: 'Peaceful', rank: 6 });
  });
});

describe('faction overview table', () => {
  it('has a readable cell for every stat of every unit in every nation', () => {
    expect(new Set(STATS.map((s) => s.id)).size).toBe(MAIN_STATS.length + DETAIL_STATS.length);
    for (const civ of CIVS)
      for (const d of roster(civ.id)) {
        expect(needs(d, civ).main).toBeTruthy();
        for (const st of STATS) {
          const c = cell(st, d, civ);
          expect(c.text).toMatch(/^(–|Free|\d+(\.\d)?( s|%)?)$/);
          expect(c.share).toBeGreaterThanOrEqual(0);
          expect(c.share).toBeLessThanOrEqual(1);
        }
      }
  });

  it('marks exactly the figures a nation changes', () => {
    const at = (civ: CivDef, unit: string, stat: string): string[] => {
      const c = cell(
        STATS.find((s) => s.id === stat)!,
        UNITS[unit],
        civ,
      );
      return [c.text, c.delta];
    };
    expect(at(CIV.macedon, 'spearmen', 'morale')).toEqual(['63', '+8']);
    expect(at(CIV.rome, 'spearmen', 'morale')).toEqual(['55', '']);
    expect(at(CIV.rome, 'spearmen', 'cost')).toEqual(['29', '−5']);
    expect(at(CIV.rome, 'horsemen', 'cost')).toEqual(['50', '']);
    expect(at(CIV.gaul, 'cataphracts', 'charge')).toEqual(['47.5', '+9.5']);
    expect(at(CIV.persia, 'archers', 'range')).toEqual(['126.5', '+16.5']);
    expect(at(CIV.persia, 'archers', 'ammo')).toEqual(['62', '+14']);
    const which = (id: string): string[] =>
      roster(id)
        .filter((d) => altered(d, CIV[id]))
        .map((d) => d.id);
    const all = (id: string, f: (d: UnitDef) => boolean = () => true): string[] =>
      roster(id)
        .filter(f)
        .map((d) => d.id);
    expect(which('rome')).toEqual(
      all('rome', (d) => d.recruitable && d.cls !== 'cavalry' && d.cls !== 'siege'),
    );
    expect(which('carthage')).toEqual([]);
    expect(which('macedon')).toEqual(all('macedon'));
    expect(which('egypt')).toEqual([]);
    expect(which('gaul')).toEqual(all('gaul', (d) => d.charge > 0));
    expect(which('persia')).toEqual(all('persia', (d) => d.range > 0));
  });

  it('sorts best first, keeps regiments without the stat last, and can be turned round', () => {
    for (const { id } of CIVS) {
      const by = (stat: string, flip = false): UnitDef[] =>
        sorted(
          STATS.find((s) => s.id === stat)!,
          flip,
          CIV[id],
        );
      const best = (l: UnitDef[], get: (d: UnitDef) => number): number[] => l.map(get);
      const high = (a: number, b: number): number => b - a;
      const atk = best(by('atk'), (d) => d.atk),
        shoot = roster(id).filter((d) => d.range),
        range = by('range').map((d) => d.range);
      expect(atk).toEqual([...atk].sort(high));
      expect(range.slice(0, shoot.length)).toEqual(shoot.map((d) => d.range).sort(high));
      expect(range.slice(shoot.length).every((v) => !v)).toBe(true);
      expect(by('range', true)[0].range).toBe(Math.min(...shoot.map((d) => d.range)));
      const cost = by('cost').map((d) => fielded(d, CIV[id]).cost);
      expect(cost).toEqual([...cost].sort((a, b) => a - b));
      expect(sorted(null, false, CIV[id])).toEqual(roster(id));
    }
  });
});

describe('faction overview trees', () => {
  for (const civ of CIVS) {
    const { units, gear, banners } = ARMY_BOOKS[civ.id];
    /** The capital with every technology, and an army in it. */
    const armoury = (): { s: GameState; army: GameState['armies'][number] } => {
      const s = start(civ.id),
        c = capital(s);
      s.factions[0].techs = TECHS.map((t) => t.id);
      s.factions[0].gold = 9999;
      const army = spawn(s, 0, c.tile, 'army', [makeReg(s, units[0].id)]);
      expect(armouryAt(s, army)).toBe(c);
      return { s, army };
    };

    it(`${civ.name}: what a regiment can become is what the campaign offers`, () => {
      const { s, army } = armoury();
      for (const d of units) {
        const offers = retrainOffers(s, army, makeReg(s, d.id)).map((o) => o.item.id);
        expect(offers.sort(), d.id).toEqual(
          later(d, units)
            .map((x) => x.id)
            .sort(),
        );
      }
    });

    it(`${civ.name}: who can carry a piece, and its price, are what the campaign says`, () => {
      const { s, army } = armoury();
      for (const g of [...gear, ...banners]) {
        const { units: all, gain } = carriers(g, civ.id);
        const suits = units.filter((d) => [...gearFor(d.id), ...bannersFor(d.id)].some((x) => x.id === g.id));
        expect(all.map((d) => d.id).sort(), g.id).toEqual(suits.map((d) => d.id).sort());
        expect(gain[1]).toBeGreaterThanOrEqual(gain[0]);
      }
      for (const g of gear) {
        const { full, over } = gearPrice(g),
          { units: all } = carriers(g, civ.id);
        const price = (equipment: string[], on = all[0]): number | undefined =>
          gearOffers(s, army, { ...makeReg(s, on.id), equipment }).find((o) => o.item === g)?.cost;
        expect(price([]), g.id).toBe(full);
        expect(over.length).toBe(g.from?.length ?? 0);
        (g.from ?? []).forEach((p, i) => {
          const both = all.find((d) => gearFor(d.id).some((x) => x.id === p));
          expect(price([p], both), `${g.id} over ${p}`).toBe(over[i].cost);
        });
      }
    });

    it(`${civ.name}: nothing another nation fields shows up among its own`, () => {
      for (const d of units) for (const g of gearFor(d.id)) expect(g.civ).toBe(civ.id);
      for (const x of [...units, ...gear]) expect(x.id.startsWith(`${civ.id}-`)).toBe(true);
    });
  }

  it('marks parents and children all the way, but not cousins', () => {
    const all = [
      { id: 'a' },
      { id: 'b', from: ['a'] },
      { id: 'c', from: ['b'] },
      { id: 'd', from: ['a'] },
      { id: 'e', from: ['b', 'd'] },
      { id: 'z' },
    ];
    const of = (id: string): string => [...family(id, all)].sort().join('');
    expect(of('b')).toBe('abce');
    expect(of('d')).toBe('ade');
    expect(of('a')).toBe('abcde');
    expect(of('z')).toBe('z');
  });
});
