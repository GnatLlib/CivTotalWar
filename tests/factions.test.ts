import { describe, expect, it } from 'vitest';
import { BattleSim } from '../src/battle/sim';
import type { BattleSetup } from '../src/battle/types';
import { peaceScore, tradeScore } from '../src/campaign/ai';
import { buildSetup, odds } from '../src/campaign/encounter';
import { newGame } from '../src/campaign/newgame';
import {
  availableUnits,
  cityReport,
  declareWar,
  foundCity,
  gridOf,
  hasResource,
  isWater,
  makeReg,
  spawn,
  stepCost,
  unitCost,
} from '../src/campaign/rules';
import type { City, GameState } from '../src/campaign/types';
import { CIV, CIVS, RAIDERS, type CivDef } from '../src/data/civs';
import { TECHS } from '../src/data/techs';
import { RECRUITABLE, UNITS } from '../src/data/units';
import {
  DETAIL_STATS,
  MAIN_STATS,
  ROSTER,
  STATS,
  altered,
  cell,
  fielded,
  needs,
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
/** The player's army holding one of everything, attacked next to its capital. */
function battle(civ: string): BattleSetup {
  const s = start(civ);
  const c = capital(s);
  s.armies = s.armies.filter((a) => a.owner !== 0 || a.kind !== 'army');
  const def = spawn(
    s,
    0,
    c.tile,
    'army',
    RECRUITABLE.map((d) => makeReg(s, d.id)),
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
      const setup = battle(civ.id),
        sim = new BattleSim(setup),
        mods = setup.sides[1].mods;
      expect(setup.sides[1].civ).toBe(civ.id);
      const seen = new Set<string>();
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
      expect([...seen].sort()).toEqual(ROSTER.map((d) => d.id).sort());
    });

    it(`${civ.name}: costs match the recruiting list`, () => {
      const s = start(civ.id),
        c = capital(s);
      for (const d of RECRUITABLE) {
        const lacking = d.needs && !hasResource(s, 0, d.needs);
        const shown = lacking ? Number(digits(needs(d, civ).note)[0]) : fielded(d, civ).cost;
        expect(unitCost(s, c, d), d.id).toBe(shown);
        expect(unitCost(s, c, { ...d, needs: null }), d.id).toBe(fielded(d, civ).cost);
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

  it('is right that every nation recruits the same regiments and starts alike', () => {
    const kit = (civ: string): object => {
      const s = start(civ),
        f = s.factions[0];
      f.techs = TECHS.map((t) => t.id);
      return {
        units: availableUnits(s, 0).map((d) => d.id),
        gold: f.gold,
        armies: s.armies.filter((a) => a.owner === 0).map((a) => [a.kind, a.regs.map((r) => r.type)]),
      };
    };
    for (const c of CIVS) expect(kit(c.id)).toEqual(kit('rome'));
    expect((kit('rome') as { units: string[] }).units).toEqual(RECRUITABLE.map((d) => d.id));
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
    expect(ROSTER.map((d) => d.id).sort()).toEqual(Object.keys(UNITS).sort());
    expect(new Set(STATS.map((s) => s.id)).size).toBe(MAIN_STATS.length + DETAIL_STATS.length);
    for (const civ of CIVS)
      for (const d of ROSTER) {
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
    expect(at(CIV.persia, 'archers', 'ammo')).toEqual(['31', '+7']);
    const n = (id: string): number => ROSTER.filter((d) => altered(d, CIV[id])).length;
    expect(CIVS.map((c) => [c.id, n(c.id)])).toEqual([
      ['rome', 7],
      ['carthage', 0],
      ['macedon', ROSTER.length],
      ['egypt', 0],
      ['gaul', ROSTER.length - 1],
      ['persia', 3],
    ]);
  });

  it('sorts best first, keeps regiments without the stat last, and can be turned round', () => {
    const by = (id: string, flip = false): string[] =>
      sorted(
        STATS.find((s) => s.id === id)!,
        flip,
        CIV.rome,
      ).map((d) => d.id);
    expect(by('atk')[0]).toBe('heavy');
    expect(by('range').slice(0, 3)).toEqual(['catapults', 'archers', 'crossbows']);
    expect(by('range', true).slice(0, 3)).toEqual(['crossbows', 'archers', 'catapults']);
    expect(by('cost').slice(-1)).toEqual(['cataphracts']);
    expect(sorted(null, false, CIV.rome)).toEqual(ROSTER);
  });
});
