import { describe, expect, it } from 'vitest';
import { updateAuras } from '../src/battle/auras';
import { BattleSim } from '../src/battle/sim';
import type { BattleSetup } from '../src/battle/types';
import { odds } from '../src/campaign/encounter';
import { CIV, CIVS } from '../src/data/civs';
import {
  ALL_BANNERS,
  ALL_GEAR,
  BANNERS,
  bannersFor,
  equipped,
  GEAR,
  gearFor,
  gearOf,
  MAX_GEAR,
  type Gear,
} from '../src/data/gear';
import { standIn } from '../src/data/rosters';
import { COMMON, UNITS, type UnitDef } from '../src/data/units';
import { effects } from '../src/ui/gear-facts';
import {
  addRegiment,
  clearArmy,
  duplicate,
  muster,
  newPlan,
  planText,
  PLACES,
  readPlan,
  regimentStats,
  setExtras,
  SOURCES,
  toBattleSetup,
  toggleGear,
  type QuickPlan,
  type RegimentExtras,
} from '../src/ui/quick-army';
import { run, setup, side } from './battle-kit';
import { carry } from './gear-kit';

describe('the table', () => {
  it('has unique ids, a price or a limit on everything, and something for every regiment', () => {
    const ids = [...GEAR, ...BANNERS].map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of GEAR) {
      const e = effects(g);
      expect(e.some((x) => x.good) && e.some((x) => !x.good), `${g.name} has two sides`).toBe(true);
    }
    for (const g of [...GEAR, ...BANNERS]) {
      expect(effects(g).length, g.name).toBeGreaterThan(0);
      expect(g.power, g.name).toBeGreaterThan(0);
    }
    for (const d of Object.values(UNITS)) {
      if (d.id === 'general') continue;
      expect(gearFor(d.id).length, d.name).toBeGreaterThan(1);
      expect(bannersFor(d.id).length > 0, d.name).toBe(d.cls !== 'siege');
    }
  });

  it('describes every nation’s equipment and banners in readable figures', () => {
    for (const g of [...ALL_GEAR, ...ALL_BANNERS]) {
      const e = effects(g);
      expect(
        e.some((x) => x.good),
        g.id,
      ).toBe(true);
      // A change too small to show would read '+0'.
      for (const { text } of e) expect(text, g.id).toMatch(/^[+−](?!0%? )\d+(\.[1-9])?%? [a-z]/);
    }
    const one = (add: Gear['add'], mul?: Gear['mul']): string[] =>
      effects({ id: '', name: '', desc: '', cls: [], add, mul }).map((x) => x.text);
    expect(one({ dmg: 0.3, atk: 4.5, def: 2 })).toEqual(['+0.3 damage', '+4.5 attack', '+2 defence']);
    expect(one({ ap: 0.15 }, { run: 0.95 })).toEqual(['+15% piercing', '−5% speed']);
  });

  it('offers only what suits the regiment', () => {
    const ids = (t: string): string[] => gearFor(t).map((g) => g.id);
    expect(ids('swordsmen')).not.toContain('bodkins');
    expect(ids('archers')).toContain('bodkins');
    expect(ids('crossbows')).not.toContain('bodkins');
    expect(ids('heavy')).not.toContain('mail');
    expect(ids('cataphracts')).not.toContain('barding');
    expect(gearFor('general')).toEqual([]);
    expect(bannersFor('general')).toEqual([]);
  });

  it('changes exactly the figures it names, and none that would alter the ranks', () => {
    for (const g of [...GEAR, ...BANNERS])
      for (const type of Object.keys(UNITS)) {
        const d = equipped(type, carry(g.id)),
          fits = [...gearFor(type), ...bannersFor(type)].includes(g as Gear);
        const changed = (Object.keys(d) as (keyof UnitDef)[]).filter((k) => d[k] !== UNITS[type][k]);
        // A figure may already be at its floor, such as the armour of a man without any.
        const named = fits ? Object.keys({ ...g.add, ...g.mul }) : [];
        for (const k of changed) expect(named, `${g.name} on ${type}`).toContain(k);
        if (fits && named.length) expect(changed.length).toBeGreaterThan(0);
        expect([d.men, d.files, d.spacing, d.cls]).toEqual(
          (['men', 'files', 'spacing', 'cls'] as const).map((k) => UNITS[type][k]),
        );
        expect(d.ap).toBeGreaterThanOrEqual(0);
        expect(d.ap).toBeLessThanOrEqual(1);
      }
  });

  it('refuses what does not fit together', () => {
    const ids = (type: string, l: unknown): string[] => gearOf(type, l).map((g) => g.id);
    expect(ids('swordsmen', ['axes', 'hammers'])).toEqual(['axes']);
    expect(ids('swordsmen', ['axes', 'shields', 'mail'])).toEqual(['axes', 'shields']);
    expect(ids('swordsmen', ['bodkins', 'mail', 'mail', 'dragon', null, 7])).toEqual(['mail']);
    for (const l of [undefined, null, 'mail', { 0: 'mail' }, 3]) expect(ids('swordsmen', l)).toEqual([]);
    expect(equipped('catapults', { banner: 'dread' })).toBe(UNITS.catapults);
    expect(equipped('archers', { banner: 'crimson' })).toBe(UNITS.archers);
  });
});

describe('without upgrades', () => {
  it('a regiment fights with the very figures of the unit table', () => {
    for (const type of Object.keys(UNITS)) {
      expect(equipped(type, {})).toBe(UNITS[type]);
      expect(equipped(type, { equipment: [], banner: '' })).toBe(UNITS[type]);
      expect(equipped(type, { equipment: ['nonsense'], banner: 'nonsense' })).toBe(UNITS[type]);
    }
    for (const d of COMMON) expect(d.tire).toBe(1);
  });

  it('a battle and its odds do not change', () => {
    const army = ['swordsmen', 'spearmen', 'archers', 'horsemen', 'catapults'],
      plain = setup(side(army, 2), side(army, 2)),
      odd: BattleSetup = structuredClone(plain);
    odd.sides[0].units.forEach((u, i) => Object.assign(u, i % 2 ? { equipment: [] } : { banner: 'gone' }));
    odd.sides[1].units.forEach((u) => Object.assign(u, { equipment: ['gone', 'winged'], banner: undefined }));
    expect(odds(odd)).toEqual(odds(plain));
    const [a, b] = [run(plain), run(odd)];
    expect(b.tick).toBe(a.tick);
    expect(b.outcome()).toEqual(a.outcome());
    expect(b.px).toEqual(a.px);
    expect(b.units.map((u) => [u.morale, u.fatigue, u.aura])).toEqual(
      a.units.map((u) => [u.morale, u.fatigue, 0]),
    );
  });

  it('ready-made and random armies carry nothing', () => {
    for (const place of PLACES)
      for (const source of SOURCES) {
        const p = muster(newPlan('rome', 'gaul', place), 1, source, 'large', 4);
        for (const s of toBattleSetup(p, 1).sides)
          for (const u of s.units) expect(u).not.toHaveProperty('equipment');
      }
  });
});

describe('banners', () => {
  /** Regiments of spearmen at these distances in a row; the first of each side carries the banner. */
  function field(banner: string, own: number[], foes: number[]): BattleSim {
    const s = setup(side(own.map(() => 'spearmen')), side(foes.map(() => 'spearmen')));
    s.sides[0].units[0].banner = banner;
    const sim = new BattleSim(s);
    sim.units.forEach((u, i) => sim.teleport(u, [...own, ...foes][i], 0, 0));
    updateAuras(sim);
    return sim;
  }
  const auras = (sim: BattleSim): number[] => sim.units.map((u) => u.aura);
  const { friends, range } = BANNERS.find((b) => b.id === 'muster')!.aura!,
    { foes, range: near } = BANNERS.find((b) => b.id === 'dread')!.aura!,
    { fallen } = BANNERS.find((b) => b.id === 'ancestral')!.aura!;

  it('hearten friends within range and nobody else', () => {
    expect(auras(field('muster', [0, range - 1, range + 1], [10]))).toEqual([friends, friends, 0, 0]);
  });

  it('dismay enemies within range and nobody else', () => {
    const sim = field('dread', [0, 10], [near - 1, near + 1]);
    expect(auras(sim)).toEqual([0, 0, foes, 0]);
    sim.units[0].hidden = true;
    updateAuras(sim);
    expect(auras(sim)).toEqual([0, 0, 0, 0]);
  });

  it('do not add up, but different sorts do', () => {
    const sim = field('muster', [0, 5, 10], [15]),
      [a, b, , foe] = sim.units;
    b.banner = a.banner;
    foe.banner = BANNERS.find((x) => x.id === 'dread')!;
    updateAuras(sim);
    expect(auras(sim)).toEqual([friends! + foes!, friends! + foes!, friends! + foes!, 0]);
  });

  it('stop working when the bearers run, and the ancestral standard then costs its friends', () => {
    for (const [id, after] of [
      ['muster', 0],
      ['ancestral', fallen!],
    ] as const) {
      const sim = field(id, [0, 10, range + 5], [20]);
      for (const state of ['routing', 'shattered'] as const) {
        sim.units[0].state = state;
        updateAuras(sim);
        expect(auras(sim), `${id} ${state}`).toEqual([0, after || 0, 0, 0]);
      }
      sim.units[0].state = 'gone';
      updateAuras(sim);
      expect(auras(sim)).toEqual([0, 0, 0, 0]);
    }
  });

  it('move morale by as much as they say', () => {
    const settle = (banner?: string): number[] => {
      const s = setup(side(['swordsmen', 'swordsmen']), side(['swordsmen']));
      if (banner) s.sides[0].units[0].banner = banner;
      const sim = new BattleSim(s);
      sim.start();
      for (const u of sim.units) u.guard = true;
      // Near enough to see the banner, and nobody has orders.
      sim.teleport(sim.units[0], 0, 15, Math.PI);
      sim.teleport(sim.units[1], 30, 15, Math.PI);
      sim.teleport(sim.units[2], 0, -15, 0);
      for (let i = 0; i < 100; i++) sim.step();
      return sim.units.map((u) => u.morale);
    };
    const none = settle(),
      gain = (id: string): number[] => settle(id).map((m, i) => Math.round(m - none[i]));
    expect(gain('muster')).toEqual([friends, friends, 0]);
    expect(gain('dread')).toEqual([0, 0, foes]);
  });
});

describe('on the setup screen', () => {
  const build = (list: string[]): QuickPlan =>
    list.reduce((q, t) => addRegiment(q, 0, mine(t)), clearArmy(newPlan(), 0));
  /** Rome's match for a common regiment, and its pieces of one kind. */
  const mine = (type: string): string => standIn(type, 'rome')!;
  const pieces = (type: string, kind: Gear['kind']): Gear[] =>
    gearFor(mine(type)).filter((g) => g.kind === kind);
  const extras = (p: QuickPlan): (RegimentExtras | undefined)[] => p.sides[0].regiments.map((r) => r.extras);

  it('takes up, swaps and lays down equipment within the limit', () => {
    let p = build(['swordsmen']);
    const take = (g: Gear): (string[] | undefined)[] => {
      p = toggleGear(p, 0, p.sides[0].regiments[0], g);
      return extras(p).map((e) => e?.equipment);
    };
    const [axes, hammers] = pieces('swordsmen', 'weapon'),
      [mail] = pieces('swordsmen', 'armour'),
      [shields] = pieces('swordsmen', 'shield');
    expect(take(axes)).toEqual([[axes.id]]);
    expect(take(hammers)).toEqual([[hammers.id]]);
    expect(take(mail)).toEqual([[hammers.id, mail.id]]);
    const full = p;
    expect(take(shields)).toEqual([[hammers.id, mail.id]]);
    expect(p).toBe(full);
    expect(take(axes)).toEqual([[mail.id, axes.id]]);
    take(axes);
    expect(take(mail)).toEqual([undefined]);
    expect(MAX_GEAR).toBe(2);
  });

  it('copies what a regiment carries, and refuses what it cannot', () => {
    const p = build(['archers']),
      id = p.sides[0].regiments[0].id;
    const [bodkins] = pieces('archers', 'ammunition'),
      [mail] = pieces('archers', 'armour'),
      [sword] = pieces('swordsmen', 'weapon');
    const q = setExtras(p, 0, id, {
      equipment: [bodkins.id, sword.id, mail.id],
      banner: 'dread',
      xp: 2,
    });
    const want = { xp: 2, equipment: [bodkins.id, mail.id], banner: 'dread' };
    expect(extras(q)).toEqual([want]);
    const twice = duplicate(q, 0, id);
    expect(extras(twice)).toEqual([want, want]);
    // Changing the copy leaves the original alone.
    const copy = twice.sides[0].regiments[1];
    expect(extras(setExtras(twice, 0, copy.id, { banner: undefined, equipment: [] }))).toEqual([
      want,
      { xp: 2 },
    ]);
    expect(extras(setExtras(p, 0, id, { banner: 'crimson' }))).toEqual([undefined]);
  });

  it('shows the figures the battle uses', () => {
    for (const c of CIVS)
      for (const type of ['archers', 'horsemen', 'spearmen', 'catapults'].map((t) => standIn(t, c.id)!))
        for (const g of [...gearFor(type), ...bannersFor(type)]) {
          let p = clearArmy(newPlan(c.id), 0);
          p = addRegiment(p, 0, type);
          p = setExtras(p, 0, p.sides[0].regiments[0].id, {
            ...('kind' in g ? { equipment: [g.id] } : { banner: g.id }),
            xp: 3,
          });
          const s = toBattleSetup(p, 1),
            sim = new BattleSim(s),
            [u] = sim.units,
            shown = regimentStats(p.sides[0].regiments[0], CIV[c.id]);
          expect([...u.gear, u.banner].filter(Boolean)).toEqual([g]);
          expect(sim.range(u)).toBe(shown.range);
          expect(u.maxAmmo).toBe(shown.ammo);
          expect(sim.baseMorale(u)).toBe(shown.morale);
          expect(u.def.charge * s.sides[0].mods.chargeMul).toBeCloseTo(shown.charge);
          expect([u.def.atk + 6, u.def.def + 6]).toEqual([shown.atk, shown.def]);
          for (const k of ['armor', 'ap', 'dmg', 'run', 'walk', 'reload', 'mdmg', 'scatter', 'tire'] as const)
            expect(u.def[k], `${g.name} ${k}`).toBe(shown[k]);
        }
  });

  it('counts upgrades on either side in the strength comparison', () => {
    const p = newPlan(),
      s = toBattleSetup(p, 1),
      [mine, foe] = odds(s);
    for (const who of [0, 1] as const) {
      const r = p.sides[who].regiments[0],
        q = odds(
          toBattleSetup(setExtras(p, who, r.id, { equipment: [gearFor(r.type)[0].id], banner: 'muster' }), 1),
        );
      expect(q[who]).toBeGreaterThan([mine, foe][who]);
      expect(q[1 - who]).toBe([mine, foe][1 - who]);
    }
  });

  it('remembers equipment, and drops what is unknown or no longer allowed', () => {
    let p = build(['swordsmen', 'archers']);
    const [a, b] = p.sides[0].regiments,
      [axes, hammers] = pieces('swordsmen', 'weapon'),
      [mail] = pieces('swordsmen', 'armour'),
      [shields] = pieces('swordsmen', 'shield'),
      [bows] = pieces('archers', 'ammunition');
    p = setExtras(p, 0, a.id, { equipment: [axes.id, mail.id], banner: 'crimson' });
    p = setExtras(p, 0, b.id, { equipment: [bows.id], banner: 'dread', xp: 1 });
    expect(extras(p).map((e) => e?.equipment?.length)).toEqual([2, 1]);
    expect(extras(readPlan(planText(p)))).toEqual(extras(p));
    const stored = (e: unknown): RegimentExtras | undefined =>
      readPlan(
        JSON.stringify({ sides: [{ civ: 'rome', regiments: [{ type: mine('swordsmen'), extras: e }] }] }),
      ).sides[0].regiments[0].extras;
    expect(
      stored({ equipment: [bows.id, 'gone', axes.id, hammers.id, shields.id, mail.id], banner: 'gone' }),
    ).toEqual({ equipment: [axes.id, shields.id] });
    for (const e of [
      { equipment: axes.id },
      { equipment: { a: 1 }, banner: 3 },
      { banner: ['dread'] },
      [],
      4,
    ])
      expect(stored(e), JSON.stringify(e)).toBeUndefined();
    expect(stored({ banner: 'constructor', equipment: ['__proto__'] })).toBeUndefined();
  });
});
