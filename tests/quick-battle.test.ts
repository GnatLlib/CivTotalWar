import { describe, expect, it } from 'vitest';
import { FIELD_D, FIELD_W } from '../src/battle/field';
import { BattleSim } from '../src/battle/sim';
import { CIV, CIVS } from '../src/data/civs';
import { rosterOf } from '../src/data/rosters';
import { BATTLE_CAP, RECRUITABLE, UNITS } from '../src/data/units';
import {
  addRegiment,
  attacks,
  capOf,
  CLASS_CAP,
  clearArmy,
  duplicate,
  GARRISON,
  MAX_XP,
  muster,
  newPlan,
  PLACES,
  planText,
  PRESETS,
  problems,
  readPlan,
  regimentStats,
  removeRegiment,
  setCiv,
  setExtras,
  setPlace,
  SIZES,
  SOURCES,
  toBattleSetup,
  whyFull,
  type QuickPlan,
  type Who,
} from '../src/ui/quick-army';
import { run } from './battle-kit';

const types = (p: QuickPlan, who: Who): string[] => p.sides[who].regiments.map((r) => r.type);
/** An army of exactly these regiments, added one by one as a player would. */
function build(p: QuickPlan, who: Who, list: string[]): QuickPlan {
  return list.reduce((q, t) => addRegiment(q, who, t), clearArmy(p, who));
}
const many = (n: number, type: string): string[] => Array<string>(n).fill(type);
/** Skips the limits, to see what lies beyond them. */
function force(p: QuickPlan, who: Who, list: string[]): QuickPlan {
  const q = structuredClone(p);
  q.sides[who].regiments = list.map((type, i) => ({ id: 1000 * (who + 1) + i, type }));
  return q;
}
function menOutside(p: QuickPlan): number {
  const sim = new BattleSim(toBattleSetup(p, 1));
  let n = 0;
  for (let i = 0; i < sim.n; i++)
    if (Math.abs(sim.px[i]) > FIELD_W / 2 || Math.abs(sim.pz[i]) > FIELD_D / 2) n++;
  return n;
}

describe('rosters', () => {
  it('offers every nation the same regiments today, without the General’s Guard', () => {
    const ids = rosterOf('rome').map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining(RECRUITABLE.map((d) => d.id)));
    expect(ids).not.toContain('general');
    expect(ids.length).toBe(Object.keys(UNITS).length - 1);
    for (const c of CIVS) expect(rosterOf(c.id).map((d) => d.id)).toEqual(ids);
  });

  it('gives a nation its own regiments, and withholds others, by data alone', () => {
    const table = { rome: { own: ['heavy'], lacks: ['warband'] }, gaul: { own: ['horsemen'] } };
    const ids = (civ: string): string[] => rosterOf(civ, table).map((d) => d.id);
    expect(ids('rome')).toContain('heavy');
    expect(ids('rome')).not.toContain('warband');
    expect(ids('rome')).not.toContain('horsemen');
    expect(ids('gaul')).toContain('horsemen');
    expect(ids('gaul')).toContain('warband');
    expect(ids('persia')).not.toContain('heavy');
  });
});

describe('ready-made armies', () => {
  it('can all start a battle, whatever the nation, size and ground', () => {
    for (const place of PLACES)
      for (const source of SOURCES)
        for (const size of SIZES) {
          let p = newPlan('gaul', 'egypt', place);
          for (const who of [0, 1] as const) p = muster(p, who, source, size, 77);
          expect(problems(p), `${place} ${source} ${size}`).toEqual([]);
          expect(menOutside(p)).toBe(0);
        }
  });

  it('come in three sizes', () => {
    for (const source of PRESETS) {
      const n = SIZES.map((size) => types(muster(newPlan(), 0, source, size), 0).length);
      expect(n[0]).toBeLessThan(n[1]);
      expect(n[1]).toBeLessThanOrEqual(n[2]);
    }
  });

  it('are random but repeatable, and about as strong as each other', () => {
    const at = (seed: number): string[] => types(muster(newPlan(), 1, 'random', 'standard', seed), 1);
    expect(at(5)).toEqual(at(5));
    expect(new Set([1, 2, 3, 4, 5, 6].map((n) => at(n).join())).size).toBeGreaterThan(3);
    const power = (l: string[]): number => l.reduce((n, t) => n + UNITS[t].power, 0),
      want = power(types(newPlan(), 0));
    for (let seed = 0; seed < 200; seed++) {
      expect(power(at(seed))).toBeLessThanOrEqual(want);
      expect(power(at(seed))).toBeGreaterThan(want * 0.8);
    }
  });

  it('change with the battlefield until the player changes them', () => {
    const p = newPlan(),
      early = muster(p, 0, 'early', 'standard');
    expect(types(early, 0)).not.toContain('catapults');
    expect(types(setPlace(early, 'storm'), 0)).toContain('catapults');
    const own = addRegiment(early, 0, 'heavy');
    expect(types(setPlace(own, 'storm'), 0)).toEqual(types(own, 0));
    expect(types(setPlace(setPlace(p, 'hold'), 'open'), 0)).toEqual(types(p, 0));
  });
});

describe('limits', () => {
  it('needs a regiment on each side and says whose is missing', () => {
    const p = newPlan();
    expect(problems(p)).toEqual([]);
    expect(problems(clearArmy(p, 0)).join()).toMatch(/^Your army needs/);
    expect(problems(clearArmy(p, 1)).join()).toMatch(/^The enemy army needs/);
    const one = p.sides[1].regiments[0].id;
    expect(problems(removeRegiment(build(p, 1, ['heavy']), 1, one))).toEqual([]);
  });

  it('stops at the most a battle takes', () => {
    const p = build(newPlan(), 0, many(30, 'swordsmen'));
    expect(types(p, 0).length).toBe(BATTLE_CAP);
    expect(whyFull(p, 0, 'archers')).toContain('full');
    expect(duplicate(p, 0, p.sides[0].regiments[0].id)).toBe(p);
    expect(whyFull(p, 1, 'archers')).toBe('');
  });

  it('leaves room for the Town Watch, and explains an army that no longer fits', () => {
    const full = build(newPlan(), 0, many(18, 'swordsmen')),
      hold = setPlace(full, 'hold');
    expect(capOf('hold', 0)).toBe(BATTLE_CAP - GARRISON);
    expect(capOf('hold', 1)).toBe(BATTLE_CAP);
    expect(types(hold, 0).length).toBe(18);
    expect(problems(hold).join()).toContain(`Remove ${GARRISON}`);
  });

  it('will not send cavalry alone against a gate', () => {
    const p = setPlace(build(newPlan(), 0, many(4, 'horsemen')), 'storm');
    expect(problems(p).join()).toContain('gate');
    expect(problems(addRegiment(p, 0, 'warband'))).toEqual([]);
    expect(problems(setPlace(p, 'open'))).toEqual([]);
    expect(problems(setPlace(build(newPlan(), 1, ['horsemen']), 'hold')).join()).toContain('The enemy army');
  });

  // Holds CLASS_CAP against the simulation: fails if deployment, the field or a regiment's width changes.
  it('lets through exactly what deploys inside the field', () => {
    const most = CLASS_CAP.missile!;
    for (const type of rosterOf('rome').map((d) => d.id)) {
      const n = UNITS[type].cls === 'missile' ? most : BATTLE_CAP;
      const p = build(newPlan(), 0, many(BATTLE_CAP, type));
      expect(types(p, 0).length, type).toBe(n);
      expect(menOutside(p), type).toBe(0);
    }
    const over = force(newPlan(), 0, many(most + 1, 'archers'));
    expect(menOutside(over)).toBeGreaterThan(0);
    expect(problems(over).join()).toContain('Remove 1');
  });
});

describe('changing an army', () => {
  it('keeps every regiment apart, copies extras, and never touches the old plan', () => {
    const p = build(newPlan(), 0, ['swordsmen', 'swordsmen']),
      before = planText(p),
      [a, b] = p.sides[0].regiments;
    const q = duplicate(setExtras(p, 0, a.id, { xp: 4 }), 0, a.id);
    expect(q.sides[0].regiments.map((r) => r.extras?.xp)).toEqual([4, 4, undefined]);
    expect(q.sides[0].regiments[2].id).toBe(b.id);
    const copy = q.sides[0].regiments[1];
    const z = setExtras(q, 0, copy.id, { xp: 0 });
    expect(z.sides[0].regiments.map((r) => r.extras?.xp)).toEqual([4, undefined, undefined]);
    expect(planText(p)).toBe(before);
    const ids = z.sides.flatMap((s) => s.regiments.map((r) => r.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps the army when the nation changes', () => {
    const p = setExtras(build(newPlan(), 0, ['heavy', 'archers']), 0, 0, {}),
      q = setCiv(p, 0, 'persia');
    expect(q.sides[0].civ).toBe('persia');
    expect(q.sides[0].regiments).toEqual(p.sides[0].regiments);
    expect(q.sides[1]).toEqual(p.sides[1]);
  });

  it('drops regiments the nation does not field', () => {
    const p = force(newPlan(), 0, ['heavy', 'general', 'archers']);
    expect(types(setCiv(p, 0, 'gaul'), 0)).toEqual(['heavy', 'archers']);
  });
});

describe('into battle', () => {
  it('fields exactly the chosen regiments on both sides', () => {
    const mine = ['heavy', 'archers', 'archers', 'cataphracts'],
      foe = ['warband', 'pikemen', 'catapults'];
    for (const place of PLACES) {
      const p = build(build(newPlan('macedon', 'persia', place), 0, mine), 1, foe),
        setup = toBattleSetup(p, 9),
        sim = new BattleSim(setup),
        me = setup.player as Who;
      expect(me === 0).toBe(attacks(place, 0));
      expect([setup.sides[me].civ, setup.sides[1 - me].civ]).toEqual(['macedon', 'persia']);
      for (const [side, list, who] of [
        [me, mine, 0],
        [1 - me, foe, 1],
      ] as const) {
        const units = sim.units.filter((u) => u.side === side && !u.general);
        const chosen = units.filter((u) => u.regId > 0);
        expect(chosen.map((u) => u.def.id)).toEqual(list);
        expect(chosen.map((u) => u.regId)).toEqual(p.sides[who].regiments.map((r) => r.id));
        for (const u of chosen) expect(u.alive).toBe(UNITS[u.def.id].men);
        const guard = setup.city && side === 1 ? GARRISON : 0;
        expect(units.length - chosen.length).toBe(guard);
      }
    }
  });

  it('gives each regiment the figures shown on screen', () => {
    for (const c of CIVS) {
      let p = build(newPlan(c.id), 0, ['archers', 'archers']);
      p = setExtras(p, 0, p.sides[0].regiments[1].id, { xp: 5 });
      const setup = toBattleSetup(p, 1),
        sim = new BattleSim(setup);
      p.sides[0].regiments.forEach((r, i) => {
        const u = sim.units[i],
          d = regimentStats(r, CIV[c.id]);
        expect(u.xp).toBe(r.extras?.xp ?? 0);
        expect(sim.baseMorale(u)).toBe(d.morale);
        expect(sim.range(u)).toBe(d.range);
        expect(u.maxAmmo).toBe(d.ammo);
        expect(u.def.charge * setup.sides[0].mods.chargeMul).toBe(d.charge);
      });
    }
  });

  it('tells the sides apart when both are one nation', () => {
    const light = (c: number): number => (c >> 16) + ((c >> 8) & 255) + (c & 255);
    for (const c of CIVS) {
      const p = newPlan(c.id, c.id),
        [a, b] = toBattleSetup(p, 1).sides;
      expect(a.color).toBe(c.color);
      expect(light(b.color) - light(a.color), c.id).toBeGreaterThan(120);
      expect(a.general!.name).not.toBe(b.general!.name);
    }
  });

  it('plays to an end and reports every chosen regiment', () => {
    const p = build(build(newPlan(), 0, ['heavy', 'heavy', 'horsemen']), 1, ['warband', 'archers']),
      sim = run({ ...toBattleSetup(p, 3), player: -1 });
    expect(sim.phase).toBe('over');
    expect(sim.winner).toBe(0);
    const ids = p.sides.flatMap((s) => s.regiments.map((r) => String(r.id)));
    expect(Object.keys(sim.outcome().men).sort()).toEqual(ids.sort());
  });
});

describe('remembered armies', () => {
  it('come back as they were', () => {
    let p = build(newPlan('gaul', 'persia', 'forest'), 0, ['heavy', 'archers', 'heavy']);
    p = muster(p, 1, 'random', 'large', 3);
    p = setExtras(p, 0, p.sides[0].regiments[2].id, { xp: 7 });
    const q = readPlan(planText(p)),
      plain = (x: QuickPlan): object => ({
        ...x,
        next: 0,
        sides: x.sides.map((s) => ({ ...s, regiments: s.regiments.map((r) => ({ ...r, id: 0 })) })),
      });
    expect(plain(q)).toEqual(plain(p));
    expect(readPlan(planText(clearArmy(p, 0))).sides[0].regiments).toEqual([]);
  });

  it('survive missing, unknown and broken data', () => {
    const usual = planText(newPlan());
    for (const t of [null, '', '{', 'null', '7', '[]', '{}', '{"sides":4}', '{"sides":[null,3]}'])
      expect(planText(readPlan(t)), String(t)).toBe(usual);
    const p = readPlan(
      JSON.stringify({
        place: 'moon',
        later: 1,
        sides: [
          {
            civ: 'atlantis',
            regiments: [
              { type: 'dragons' },
              null,
              { type: 'constructor' },
              { type: 'heavy', extras: { xp: 99, banner: 'eagle', wings: 2 } },
              { type: 'archers', extras: { xp: 'many' } },
            ],
          },
          { civ: 'gaul', regiments: [{ type: 'dragons' }] },
        ],
      }),
    );
    expect(p.place).toBe('open');
    expect(p.sides[0].civ).toBe('rome');
    expect(p.sides[0].regiments.map(({ type, extras }) => [type, extras])).toEqual([
      ['heavy', { xp: MAX_XP }],
      ['archers', undefined],
    ]);
    expect(p.sides[1].civ).toBe('gaul');
    expect(p.sides[1].regiments.length).toBeGreaterThan(3);
    expect(problems(p)).toEqual([]);
  });

  it('gives fresh ids, so stored ones cannot clash', () => {
    const same = {
        civ: 'rome',
        regiments: [
          { id: 1, type: 'heavy' },
          { id: 1, type: 'heavy' },
        ],
      },
      p = readPlan(JSON.stringify({ sides: [same, same] })),
      ids = p.sides.flatMap((s) => s.regiments.map((r) => r.id));
    expect(new Set(ids).size).toBe(4);
    expect(p.next).toBeGreaterThan(Math.max(...ids));
  });
});
