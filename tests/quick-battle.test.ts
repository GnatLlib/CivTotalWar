import { describe, expect, it } from 'vitest';
import { FIELD_D, FIELD_W } from '../src/battle/field';
import { BattleSim } from '../src/battle/sim';
import { CIV, CIVS } from '../src/data/civs';
import { ARMY_BOOKS } from '../src/data/armies';
import { gearFor, gearOf } from '../src/data/gear';
import { rosterOf, standIn } from '../src/data/rosters';
import { BATTLE_CAP, UNITS, type UnitClass } from '../src/data/units';
import {
  addRegiment,
  attacks,
  bestGear,
  capOf,
  choices,
  clearArmy,
  duplicate,
  equipAll,
  eraOf,
  fairStrength,
  GARRISON,
  KITS,
  kitTier,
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
/** The side's own match for common regiments, so tests can say 'archers' whatever the nation. */
const own = (p: QuickPlan, who: Who, list: string[]): string[] =>
  list.map((t) => standIn(t, p.sides[who].civ)!);
/** An army of exactly these regiments, or the nation's match for them, added one by one as a player would. */
function build(p: QuickPlan, who: Who, list: string[]): QuickPlan {
  return own(p, who, list).reduce((q, t) => addRegiment(q, who, t), clearArmy(p, who));
}
const powerOf = (l: string[]): number => l.reduce((n, t) => n + UNITS[t].power, 0);
const isSiege = (t: string): boolean => UNITS[t].cls === 'siege';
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
  it('offers every nation its own thirty or so, and neither the General’s Guard nor the Town Watch', () => {
    const seen = new Set<string>();
    for (const c of CIVS) {
      const ids = rosterOf(c.id).map((d) => d.id);
      expect(ids).toEqual(ARMY_BOOKS[c.id].units.map((d) => d.id));
      expect(ids.length).toBeGreaterThanOrEqual(29);
      expect(ids).not.toContain('general');
      expect(ids).not.toContain('militia');
      for (const id of ids) seen.add(id);
      let p = clearArmy(newPlan(c.id), 0);
      p = ids.slice(0, 5).reduce((q, t) => addRegiment(q, 0, t), p);
      expect(types(p, 0)).toEqual(ids.slice(0, 5));
      const foreign = rosterOf(c.id === 'rome' ? 'gaul' : 'rome')[0].id;
      expect(addRegiment(p, 0, foreign)).toBe(p);
    }
    expect(seen.size).toBe(CIVS.reduce((n, c) => n + rosterOf(c.id).length, 0));
  });
});

describe('ready-made armies', () => {
  it('can all start a battle, whatever the nation, size and ground', () => {
    for (const place of PLACES)
      for (const source of SOURCES)
        for (const size of SIZES) {
          for (const [mine, foe] of [
            ['gaul', 'egypt'],
            ['rome', 'carthage'],
            ['persia', 'macedon'],
          ]) {
            let p = newPlan(mine, foe, place);
            for (const who of [0, 1] as const) p = muster(p, who, source, size, 77);
            expect(problems(p), `${mine} ${foe} ${place} ${source} ${size}`).toEqual([]);
            expect(menOutside(p)).toBe(0);
          }
        }
  });

  it('come in three sizes', () => {
    for (const c of CIVS)
      for (const source of PRESETS) {
        const n = SIZES.map((size) => types(muster(newPlan(c.id), 0, source, size), 0).length);
        expect(n[0]).toBeLessThan(n[1]);
        expect(n[1]).toBeLessThanOrEqual(n[2]);
      }
  });

  it('come from the nation’s book', () => {
    for (const c of CIVS)
      for (const source of PRESETS) {
        const book = ARMY_BOOKS[c.id].armies[source].flatMap(([t, n]) => many(n, t));
        expect(types(muster(newPlan(c.id), 0, source, 'standard'), 0)).toEqual(book.slice(0, BATTLE_CAP));
      }
  });

  it('bring a siege engine to a city, of their own times if there is one, and still fit', () => {
    for (const c of CIVS)
      for (const source of SOURCES)
        for (const size of SIZES) {
          const l = types(muster(newPlan(c.id, 'rome', 'storm'), 0, source, size, 5), 0);
          expect(l.some(isSiege), `${c.id} ${source} ${size}`).toBe(true);
          expect(l.length).toBeLessThanOrEqual(BATTLE_CAP);
        }
  });

  it('are random but repeatable, and about as strong as each other', () => {
    const at = (seed: number): string[] => types(muster(newPlan(), 1, 'random', 'standard', seed), 1);
    expect(at(5)).toEqual(at(5));
    expect(new Set([1, 2, 3, 4, 5, 6].map((n) => at(n).join())).size).toBeGreaterThan(3);
    for (const c of CIVS)
      for (const size of SIZES) {
        const want = fairStrength(size, 'open', 0);
        for (let seed = 0; seed < 40; seed++) {
          const l = types(muster(newPlan(c.id), 0, 'random', size, seed), 0),
            tiers = l.map((t) => UNITS[t].tier!);
          expect(powerOf(l), `${c.id} ${size} ${seed}`).toBeLessThanOrEqual(want);
          expect(powerOf(l), `${c.id} ${size} ${seed}`).toBeGreaterThan(want * 0.85);
          expect(Math.max(...tiers) - Math.min(...tiers)).toBeLessThanOrEqual(2);
          for (const t of l) expect(UNITS[t].civ).toBe(c.id);
        }
      }
  });

  it('change with the battlefield until the player changes them', () => {
    const p = newPlan(),
      early = muster(p, 0, 'early', 'standard');
    expect(types(early, 0).some(isSiege)).toBe(false);
    expect(types(setPlace(early, 'storm'), 0).some(isSiege)).toBe(true);
    const mine = addRegiment(early, 0, 'rome-hastati');
    expect(types(mine, 0).length).toBe(types(early, 0).length + 1);
    expect(types(setPlace(mine, 'storm'), 0)).toEqual(types(mine, 0));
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
    expect(whyFull(p, 0, standIn('archers', 'rome')!)).toContain('full');
    expect(duplicate(p, 0, p.sides[0].regiments[0].id)).toBe(p);
    expect(whyFull(p, 1, standIn('archers', 'carthage')!)).toBe('');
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
    expect(problems(addRegiment(p, 0, standIn('warband', 'rome')!))).toEqual([]);
    expect(problems(setPlace(p, 'open'))).toEqual([]);
    expect(problems(setPlace(build(newPlan(), 1, ['horsemen']), 'hold')).join()).toContain('The enemy army');
  });

  // Holds the reckoning of a line's width against the simulation: fails if deployment, the field or a
  // regiment's width changes. Elephants, chariots and pikes are among them.
  for (const c of CIVS)
    it(`lets through exactly what deploys inside the field: ${c.name}`, () => {
      for (const { id, cls } of rosterOf(c.id)) {
        const p = build(newPlan(c.id), 0, many(BATTLE_CAP, id)),
          n = types(p, 0).length;
        expect(menOutside(p), id).toBe(0);
        if (n === BATTLE_CAP) continue;
        expect(['missile', 'siege']).toContain(cls);
        expect(whyFull(p, 0, id)).toContain('width of the field');
        const over = force(newPlan(c.id), 0, many(n + 1, id));
        expect(menOutside(over), id).toBeGreaterThan(0);
        expect(problems(over).join()).toContain('Remove one or more');
      }
    });

  it('deploys any mixture of a nation’s regiments inside the field', () => {
    for (const c of CIVS)
      for (let k = 0; k < 6; k++) {
        const all = rosterOf(c.id),
          // Every fifth regiment and so on, until the army is full: a different jumble each time.
          list = Array.from({ length: 40 }, (_, i) => all[(k * 7 + i * (k + 1)) % all.length].id),
          p = build(newPlan(c.id), 0, list);
        expect(types(p, 0).length).toBe(BATTLE_CAP);
        expect(menOutside(p), `${c.id} ${k}`).toBe(0);
      }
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

  it('exchanges every regiment for the new nation’s nearest match, and keeps its experience', () => {
    let p = build(newPlan(), 0, ['heavy', 'archers', 'horsemen', 'catapults', 'pikemen']);
    p = setExtras(p, 0, p.sides[0].regiments[0].id, { xp: 5 });
    p = setExtras(p, 0, p.sides[0].regiments[1].id, {
      equipment: [gearFor(p.sides[0].regiments[1].type)[0].id],
      banner: 'dread',
    });
    for (const c of CIVS) {
      const q = setCiv(p, 0, c.id),
        old = p.sides[0].regiments;
      expect(q.sides[0].civ).toBe(c.id);
      expect(q.sides[1]).toEqual(p.sides[1]);
      expect(types(q, 0)).toEqual(old.map((r) => standIn(r.type, c.id)));
      q.sides[0].regiments.forEach((r, i) => {
        expect(r.id).toBe(old[i].id);
        expect(UNITS[r.type]).toMatchObject({ civ: c.id, cls: UNITS[old[i].type].cls });
      });
      expect(q.sides[0].regiments[0].extras).toEqual({ xp: 5 });
      // Common banners suit everyone; another nation's equipment does not.
      expect(q.sides[0].regiments[1].extras).toEqual(c.id === 'rome' ? old[1].extras : { banner: 'dread' });
    }
  });

  it('turns a ready-made army into the new nation’s own', () => {
    const p = equipAll(muster(newPlan(), 0, 'late', 'large'), 0, 'elite');
    for (const c of CIVS) {
      const q = setCiv(p, 0, c.id),
        fresh = equipAll(muster(newPlan(c.id), 0, 'late', 'large'), 0, 'elite');
      expect(q.sides[0].regiments.map(({ type, extras }) => [type, extras])).toEqual(
        fresh.sides[0].regiments.map(({ type, extras }) => [type, extras]),
      );
    }
  });
});

describe('equipping everyone', () => {
  const gear = (p: QuickPlan): string[][] => p.sides[0].regiments.map((r) => r.extras?.equipment ?? []);

  it('fits what suits each regiment, no later than the army’s own times', () => {
    for (const c of CIVS)
      for (const source of PRESETS) {
        const plain = muster(newPlan(c.id), 0, source, 'standard'),
          era = eraOf(types(plain, 0)),
          odds = KITS.map((kit) => {
            const p = equipAll(plain, 0, kit);
            for (const r of p.sides[0].regiments) {
              const has = gearOf(r.type, r.extras?.equipment);
              expect(has.map((g) => g.id)).toEqual(r.extras?.equipment ?? []);
              for (const g of has) expect(g.tier).toBeLessThanOrEqual(kitTier(kit, era));
              if (kit === 'none') expect(r.extras).toBeUndefined();
              if (kit === 'elite') expect(has.length, r.type).toBeGreaterThan(0);
            }
            expect(p.sides[0].edited).toBe(false);
            return gear(p).flat().length;
          });
        expect(odds[0]).toBe(0);
        expect(odds[2]).toBeGreaterThanOrEqual(odds[1]);
      }
  });

  it('lasts through a new size, a new place and new recruits, until changed', () => {
    let p = equipAll(newPlan(), 0, 'elite');
    p = muster(p, 0, 'late', 'small');
    const era = eraOf(types(p, 0)),
      best = (q: QuickPlan): string[][] => types(q, 0).map((t) => bestGear(t, kitTier('elite', era)));
    expect(gear(p)).toEqual(best(p));
    const more = addRegiment(p, 0, 'rome-hastati');
    expect(gear(more)).toEqual(best(more));
    expect(gear(setPlace(p, 'storm')).every((l) => l.length)).toBe(true);
    expect(gear(readPlan(planText(p)))).toEqual(gear(p));
    expect(readPlan(planText(p)).sides[0].kit).toBe('elite');
    expect(gear(equipAll(p, 0, 'none')).flat()).toEqual([]);
  });

  it('keeps banners and experience, except that nothing means nothing', () => {
    let p = newPlan();
    const { id } = p.sides[0].regiments[0];
    p = setExtras(p, 0, id, { xp: 3, banner: 'dread' });
    expect(equipAll(p, 0, 'elite').sides[0].regiments[0].extras).toMatchObject({ xp: 3, banner: 'dread' });
    expect(equipAll(p, 0, 'none').sides[0].regiments[0].extras).toEqual({ xp: 3 });
  });
});

describe('the choice of equipment', () => {
  it('shows the best of each line up to a tier, all of them on request, and always what is carried', () => {
    for (const c of CIVS)
      for (const { id: type } of rosterOf(c.id)) {
        const all = gearFor(type);
        for (const tier of [1, 3, 5]) {
          const few = choices({ id: 1, type }, tier, false),
            many = choices({ id: 1, type }, tier, true);
          expect(many).toEqual(all.filter((g) => g.tier! <= tier));
          expect(new Set(few.map((g) => g.line)).size).toBe(few.length);
          for (const g of many)
            expect(
              few.some((x) => x.line === g.line && x.tier! >= g.tier!),
              g.id,
            ).toBe(true);
        }
        const last = all[all.length - 1];
        expect(choices({ id: 1, type, extras: { equipment: [last.id] } }, 0, false)).toEqual([last]);
      }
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
        expect(chosen.map((u) => u.def.id)).toEqual(own(p, who, list));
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
        expect(u.def.charge * setup.sides[0].mods.chargeMul).toBeCloseTo(d.charge);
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
      [standIn('heavy', 'rome'), { xp: MAX_XP }],
      [standIn('archers', 'rome'), undefined],
    ]);
    expect(p.sides[1].civ).toBe('gaul');
    expect(p.sides[1].regiments.length).toBeGreaterThan(3);
    expect(problems(p)).toEqual([]);
  });

  it('from before nations had their own regiments are exchanged, not lost', () => {
    const old = ['swordsmen', 'spearmen', 'archers', 'horsemen', 'catapults', 'militia'];
    for (const c of CIVS) {
      const p = readPlan(
          JSON.stringify({
            place: 'hills',
            sides: [
              {
                civ: c.id,
                source: 'classical',
                size: 'large',
                edited: true,
                regiments: old.map((type, i) => ({
                  id: i,
                  type,
                  extras: { xp: 2, equipment: ['axes', 'mail'], banner: 'muster' },
                })),
              },
            ],
          }),
        ),
        a = p.sides[0];
      expect(p.place).toBe('hills');
      expect(a.kit).toBe('none');
      const classes = a.regiments.map((r): UnitClass => UNITS[r.type].cls);
      expect(classes).toEqual(old.map((t) => UNITS[t].cls));
      for (const r of a.regiments) {
        expect(UNITS[r.type].civ).toBe(c.id);
        // Common equipment is for common regiments; common banners are for everyone who can carry one.
        expect(r.extras).toEqual({ xp: 2, ...(!isSiege(r.type) && { banner: 'muster' }) });
      }
      expect(problems(p)).toEqual([]);
    }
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
