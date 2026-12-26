import { describe, expect, it } from 'vitest';
import { FIELD_D, FIELD_W } from '../src/battle/field';
import { BOLT, shotOf, standsOff, STONE } from '../src/battle/kinds';
import { ALIVE, BattleSim, DEAD, type BUnit } from '../src/battle/sim';
import { STEALTH } from '../src/battle/stealth';
import type { BattleSetup } from '../src/battle/types';
import { book, type UnitRow } from '../src/data/armies/kit';
import type { Look } from '../src/data/looks';
import { TRAIT, TRAITS, type Trait } from '../src/data/traits';
import { UNITS } from '../src/data/units';
import { mean } from './gear-kit';
import { rep, run, setup, side } from './battle-kit';

const LOOK: Look = {
  helmet: 'iron',
  shield: 'round',
  weapon: 'sword',
  armour: 'mail',
  cloth: 'team',
  legs: 0,
};
const row = (id: string, r: Partial<UnitRow>): UnitRow => ({
  id,
  name: id,
  cls: 'infantry',
  tier: 1,
  line: 'x',
  look: LOOK,
  atk: 34,
  def: 32,
  armor: 35,
  dmg: 8,
  morale: 62,
  desc: '',
  ...r,
});
const rides = (mount: Look['mount'], weapon: Look['weapon'] = 'spear'): Partial<UnitRow> => ({
  cls: 'cavalry',
  look: { ...LOOK, mount, weapon },
  atk: 30,
  def: 22,
  armor: 20,
  charge: 24,
  morale: 56,
});
const engine = (e: NonNullable<Look['engine']>): UnitRow =>
  row(e, { cls: 'siege', look: { ...LOOK, engine: e }, atk: 8, def: 6, armor: 20, dmg: 4, charge: 0 });
const DART = { range: 32, ammo: 4, reload: 3, mdmg: 14, scatter: 3.6 };
const BOW = { range: 90, ammo: 40, reload: 5, mdmg: 9, scatter: 4 };
for (const d of book({
  civ: 't',
  about: '',
  unitLines: [],
  gearLines: [],
  gear: [],
  banners: [],
  armies: { early: [], classical: [], late: [] },
  units: [
    row('foot', {}),
    ...(Object.keys(TRAITS) as Trait[]).map((t) => row(t, { traits: [t] })),
    row('dart', DART),
    row('pila', { ...DART, traits: ['volley'] }),
    row('horse', rides('horse')),
    row('camel', { ...rides('camel'), traits: ['horsebane'] }),
    row('chariot', { ...rides('chariot'), dmg: 14, charge: 42 }),
    row('elephant', { ...rides('elephant'), dmg: 24, armor: 30, ap: 0.4, charge: 44, traits: ['rampage'] }),
    row('horsebow', { ...rides('horse', 'bow'), ...BOW }),
    row('parthian-horse', { ...rides('horse', 'bow'), ...BOW, traits: ['parthian'] }),
    ...(['catapult', 'trebuchet', 'ballista', 'scorpion', 'firepot'] as const).map(engine),
  ],
}).units)
  UNITS[d.id] = d;

/** Flat, open ground with each side's regiments in a row, `gap` metres apart. */
function meet(a: string[], b: string[], gap = 80, o: Partial<BattleSetup> = {}): BattleSim {
  const sim = new BattleSim(setup(side(a), side(b), o));
  sim.field.h.fill(0);
  sim.field.wood.fill(0);
  for (const s of [0, 1] as const)
    sim.units
      .filter((u) => u.side === s)
      .forEach((u, i) => sim.teleport(u, i * 30, (s ? -gap : gap) / 2, s ? 0 : Math.PI));
  sim.start();
  return sim;
}
const steps = (sim: BattleSim, seconds: number, each?: () => void): BattleSim['events'] => {
  const all: BattleSim['events'] = [];
  for (const end = sim.time + seconds; sim.time < end && sim.phase !== 'over';) {
    sim.step();
    all.push(...sim.events);
    sim.events.length = 0;
    each?.();
  }
  return all;
};
const fallen = (sim: BattleSim, u: BUnit): number =>
  sim.st.subarray(u.start, u.start + u.count).reduce((n, s) => n + Number(s === DEAD), 0);

describe('traits that reach other regiments', () => {
  it('dread frightens enemies in range, and only the worst fright counts', () => {
    const sim = meet(
      ['foot', 'foot'].map((x) => `t-${x}`),
      ['t-dread', 't-dread'],
      36,
    );
    steps(sim, 1);
    expect(sim.units[0].aura).toBe(TRAIT.dread.morale);
    expect(sim.units[2].aura).toBe(0);
    expect(meet(['t-foot'], ['t-dread'], 60).units[0].aura).toBe(0);
  });
  it('a dread banner beside the trait does not add to it', () => {
    const s = setup(side(['t-foot']), side(['t-dread', 't-foot']));
    s.sides[1].units[1].banner = 'dread';
    const sim = new BattleSim(s);
    sim.teleport(sim.units[0], 0, 15, Math.PI);
    sim.teleport(sim.units[1], 0, -15, 0);
    sim.teleport(sim.units[2], 20, -15, 0);
    sim.field.wood.fill(0);
    sim.start();
    steps(sim, 1);
    expect(sim.units[0].aura).toBe(-10);
  });
  it('a hidden regiment frightens nobody', () => {
    // Small regiments, so that they can be in range without being seen.
    const s = setup(side(['t-foot']), side(['t-dread']));
    for (const x of s.sides) x.units[0].men = 16;
    const sim = new BattleSim(s);
    sim.field.h.fill(0);
    sim.field.wood.fill(1);
    sim.teleport(sim.units[0], 0, 19, Math.PI);
    sim.teleport(sim.units[1], 0, -19, 0);
    sim.start();
    sim.step();
    expect(sim.gap(sim.units[0], sim.units[1])).toBeLessThan(TRAIT.dread.range);
    expect(sim.units[1].hidden).toBe(true);
    expect(sim.units[0].aura).toBe(0);
  });
  it('the dauntless feel neither dread nor an ambush', () => {
    const sim = meet(['t-dauntless'], ['t-dread'], 30);
    steps(sim, 1);
    expect(sim.units[0].aura).toBe(0);
    const [u, v] = sim.units;
    v.surprise = STEALTH.surprise;
    sim.orderAttack(v, u);
    steps(sim, 8);
    expect(u.shock).toBe(0);
  });
  it('inspiring troops lift friends and themselves, once', () => {
    const sim = meet(['t-inspire', 't-inspire', 't-foot'], ['t-foot'], 100);
    steps(sim, 1);
    expect(sim.units.map((u) => u.aura)).toEqual([5, 5, 5, 0]);
  });
  it('horsebane frightens horses, but not camels, elephants or men', () => {
    const riders = ['t-horse', 't-chariot', 't-camel', 't-elephant', 't-foot'],
      felt = riders.map((r) => {
        const sim = meet([r], ['t-camel'], 32);
        steps(sim, 0.1);
        return [sim.units[0].aura, sim.units[0].spooked];
      });
    expect(felt).toEqual([
      [-8, 6],
      [-8, 6],
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
  });
});

describe('traits of the men themselves', () => {
  it('woodsmen keep their pace in the woods and are found later', () => {
    const speeds = ['t-foot', 't-woodsman'].map((t) => {
      const sim = meet([t], ['t-foot']);
      const open = sim.speed(sim.units[0]);
      sim.field.wood.fill(1);
      return sim.speed(sim.units[0]) / open;
    });
    expect(speeds).toEqual([0.78, 1]);
    const found = ['t-foot', 't-woodsman'].map((t) => {
      const sim = meet(['t-foot'], [t], 160);
      const [u, v] = sim.units;
      sim.field.wood.fill(1);
      v.hidden = true;
      sim.orderMove(u, 0, v.cz, Math.PI);
      let at = 0;
      steps(sim, 110, () => {
        if (!at && !v.hidden) at = sim.gap(u, v) - u.radius - v.radius;
      });
      return at;
    });
    expect(found[1]).toBeLessThanOrEqual(STEALTH.spotStill * TRAIT.woodsman.spot + 1);
    expect(found[0]).toBeGreaterThan(found[1] + 4);
  });
  it('a last stand holds until four fifths are down', () => {
    const sim = meet(['t-foot', 't-laststand'], ['t-foot']);
    const [u, v] = sim.units;
    const lose = (x: BUnit, n: number): void => {
      for (let i = x.start; i < x.start + n; i++) sim.st[i] = DEAD;
    };
    for (const x of [u, v]) lose(x, 40);
    u.morale = v.morale = -15;
    steps(sim, 1);
    expect([u.state, v.state]).toEqual(['routing', 'ready']);
    expect(TRAIT.laststand.losses).toBeLessThan(66 / 80);
    lose(v, 66);
    v.morale = -15;
    steps(sim, 1);
    expect(v.state).not.toBe('ready');
  });
  it('frenzy and last stand win fights that plain men draw', { timeout: 30000 }, () => {
    for (const type of ['t-frenzy', 't-laststand'])
      expect(mean({ type }, { type: 't-foot' }), type).toBeGreaterThan(0.03);
  });
  it('braced foot stops a charge as spears do', () => {
    const lost = ['t-foot', 't-braced'].map((t) => {
      let n = 0;
      for (let seed = 1; seed <= 4; seed++) {
        const sim = meet(['cataphracts'], [t], 90, { seed });
        sim.orderAttack(sim.units[0], sim.units[1]);
        steps(sim, 300, () => {
          if (sim.units[0].impactT > 2 && sim.units[0].impactT < 3) sim.concede(0);
        });
        n += fallen(sim, sim.units[1]);
      }
      return n;
    });
    expect(lost[1]).toBeLessThan(lost[0] * 0.6);
  });
  it('siegecraft brings a gate down faster', () => {
    const time = ['t-foot', 't-siegecraft'].map((t) => {
      const sim = new BattleSim(
        setup(side([t]), side(['militia']), { city: { name: 'c', walls: true, pop: 2 } }),
      );
      sim.start();
      sim.orderMove(sim.units[0], 0, -60, undefined, undefined, true);
      let near = 0;
      const gate = sim.field.wall!.segs.find((s) => s.kind === 'gate' && Math.abs(s.x0 + s.x1) < 14)!;
      steps(sim, 200, () => {
        if (gate.hp < gate.max && !gate.open) near += 0.05;
      });
      expect(gate.open).toBe(true);
      return near;
    });
    expect(time[1]).toBeLessThan(time[0] * 0.65);
  });
});

describe('missiles in the hands of fighters', () => {
  it('volley troops throw on the run and go straight in; others throw first', () => {
    const hit = ['t-dart', 't-pila'].map((t) => {
      const sim = meet([t], ['t-foot'], 80),
        [u, v] = sim.units;
      v.guard = true;
      sim.orderAttack(u, v);
      let contact = 0,
        thrown = 0;
      steps(sim, 60, () => {
        if (!contact && u.melee > 0) {
          contact = sim.time;
          thrown = u.maxAmmo - u.ammo;
        }
      });
      expect(thrown).toBeGreaterThan(0.4);
      return contact;
    });
    expect(hit[1]).toBeGreaterThan(0);
    expect(hit[1]).toBeLessThan(hit[0] - 3);
  });
  it('nobody with missiles refuses to fight', () => {
    for (const t of ['t-dart', 't-pila', 't-horsebow'])
      for (const guard of [false, true]) {
        const sim = meet([t], ['t-foot'], 60),
          [u, v] = sim.units;
        u.guard = guard;
        const fresh = sim.hp[v.start];
        sim.orderAttack(v, u);
        steps(sim, 225, () => {
          if (v.order.type === 'idle' && u.state === 'ready') sim.orderAttack(v, u);
        });
        // Wounds count too: what they shoot off during the approach mostly does not kill yet.
        let hurt = 0;
        for (let i = v.start; i < v.start + v.count; i++) hurt += fresh - Math.max(0, sim.hp[i]);
        expect(hurt / fresh, `${t} ${guard}`).toBeGreaterThan(8);
      }
  });
  it('told to hold their fire, they charge at once', () => {
    const sim = meet(['t-dart'], ['t-foot'], 60),
      [u, v] = sim.units;
    u.fireAtWill = false;
    expect(standsOff(u)).toBe(false);
    sim.orderAttack(u, v);
    steps(sim, 16);
    expect(u.melee).toBeGreaterThan(0);
    expect(u.ammo).toBe(u.maxAmmo);
  });
  it('mounted archers keep away from foot until their arrows are gone, then charge', () => {
    const sim = meet(['t-horsebow'], ['t-foot'], 100),
      [u, v] = sim.units;
    sim.orderAttack(u, v);
    let caught = 0,
      last = 0;
    steps(sim, 400, () => {
      if (sim.tick % 20 === 0 && v.state === 'ready') sim.orderAttack(v, u);
      if (u.melee > 0 && !caught) {
        caught = sim.time;
        last = u.ammo;
      }
    });
    expect(caught === 0 || last < u.maxAmmo * 0.2).toBe(true);
    expect(fallen(sim, v)).toBeGreaterThan(20);
  });
  it('only a Parthian shot is loosed on the move', () => {
    const shot = ['t-horsebow', 't-parthian-horse'].map((t) => {
      const sim = meet([t], ['t-foot'], 60);
      sim.orderMove(sim.units[0], 0, 110, undefined, undefined, true);
      steps(sim, 5);
      return sim.units[0].maxAmmo - sim.units[0].ammo;
    });
    expect(shot[0]).toBe(0);
    expect(shot[1]).toBeGreaterThan(0.3);
  });
});

describe('beasts and chariots', () => {
  it('start clear of each other and of everyone else', () => {
    const wrong: string[] = [];
    for (const city of [null, { name: 'X', walls: true, pop: 8 }])
      for (const foot of [0, 4, 9, 12])
        for (const [n, m] of [
          [1, 0],
          [0, 1],
          [3, 2],
          [6, 0],
          [0, 6],
          [2, 7],
        ]) {
          if (foot + n + m > 18) continue;
          const army = [
            ...rep(foot, 'spearmen'),
            ...rep(n, 't-elephant'),
            ...rep(m, 't-chariot'),
            ...rep(Math.min(2, 18 - foot - n - m), 'horsemen'),
          ];
          const sim = new BattleSim(setup(side(army, 1), side(army, 1), { city }));
          const box = sim.units.map((u) => {
            const x = sim.px.subarray(u.start, u.start + u.count),
              z = sim.pz.subarray(u.start, u.start + u.count),
              r = u.def.girth ?? 0.4;
            return [Math.min(...x) - r, Math.max(...x) + r, Math.min(...z) - r, Math.max(...z) + r];
          });
          box.forEach(([a, b, c, d], i) => {
            const name = `${foot} foot, ${n} elephants, ${m} chariots${city ? ' at a city' : ''}: ${sim.units[i].name}`;
            if (a < -FIELD_W / 2 || b > FIELD_W / 2 || c < -FIELD_D / 2 || d > FIELD_D / 2)
              wrong.push(`${name} outside the field`);
            box.slice(0, i).forEach(([p, q, r, s], j) => {
              if (Math.min(b, q) > Math.max(a, p) && Math.min(d, s) > Math.max(c, r))
                wrong.push(`${name} on ${sim.units[j].name}`);
            });
          });
        }
    expect(wrong).toEqual([]);
  });
  it('do not stand inside one another', () => {
    const sim = meet(['t-elephant'], ['t-elephant'], 60),
      [u, v] = sim.units;
    sim.orderAttack(u, v);
    sim.orderAttack(v, u);
    let worst = 0,
      n = 0;
    steps(sim, 20, () => {
      if (sim.tick % 10) return;
      for (let i = 0; i < sim.n; i++)
        for (let j = 0; j < i; j++)
          if (sim.st[i] === ALIVE && sim.st[j] === ALIVE) {
            const lap = 3.6 - Math.hypot(sim.px[i] - sim.px[j], sim.pz[i] - sim.pz[j]);
            n++;
            if (lap > 1.4) worst++;
          }
    });
    expect(worst / n).toBeLessThan(0.01);
  });
  it('elephants plough through foot, suffer from spears, and fall to arrows', () => {
    const charge = (foe: string): [number, number] => {
      const sim = meet(['t-elephant'], [foe], 80),
        [u, v] = sim.units;
      const fresh = sim.hp[u.start];
      sim.orderAttack(u, v);
      steps(sim, 300, () => {
        if (u.impactT > 10 && u.impactT < 11) sim.concede(0);
      });
      let hurt = 0;
      for (let i = u.start; i < u.start + u.count; i++) hurt += fresh - Math.max(0, sim.hp[i]);
      return [fallen(sim, v), hurt];
    };
    const foot = charge('t-foot'),
      pikes = charge('pikemen');
    expect(foot[0]).toBeGreaterThan(12);
    expect(pikes[0]).toBeLessThan(foot[0]);
    expect(pikes[1]).toBeGreaterThan(foot[1]);
    const sim = meet(['t-elephant'], ['archers', 'archers'], 100);
    sim.units[0].guard = true;
    steps(sim, 225);
    expect(fallen(sim, sim.units[0])).toBeGreaterThan(4);
  });
  it('broken elephants trample friends', () => {
    const lost = [true, false].map((wild) => {
      const sim = meet(['t-elephant', 't-foot'], ['t-foot'], 60),
        [e, f, v] = sim.units;
      sim.teleport(e, 0, 0, Math.PI);
      sim.teleport(f, 0, 25, Math.PI);
      sim.teleport(v, 0, -100, 0);
      sim.phase = 'fight';
      if (!wild) e.def = { ...e.def, traits: [] };
      e.morale = -20;
      const ran = steps(sim, 9).some((x) => x.type === 'rout' && x.unit === e.id);
      expect(ran).toBe(true);
      return fallen(sim, f);
    });
    expect(lost[0]).toBeGreaterThan(4);
    expect(lost[1]).toBe(0);
  });
  it('get through an open gate, and elephants through a closed one', () => {
    for (const t of ['t-elephant', 't-chariot']) {
      const sim = new BattleSim(
        setup(side([t]), side(['militia']), { city: { name: 'c', walls: true, pop: 2 } }),
      );
      sim.teleport(sim.units[1], 150, -120, 0);
      sim.start();
      const w = sim.field.wall!;
      if (t === 't-chariot') for (const s of w.segs) if (s.kind === 'gate') s.open = true;
      const u = sim.units[0];
      sim.orderMove(u, 0, -70, undefined, undefined, true);
      steps(sim, 120, () => {
        if (u.order.type === 'idle' && u.cz > w.z) sim.orderMove(u, 0, -70, undefined, undefined, true);
      });
      let inside = 0;
      for (let i = u.start; i < u.start + u.count; i++)
        inside += Number(sim.st[i] === ALIVE && sim.pz[i] < w.z);
      expect(inside, t).toBe(u.alive);
      expect(inside, t).toBeGreaterThan(5);
    }
  });
});

describe('engines', () => {
  it('bolt throwers shoot bolts, the rest stones', () => {
    const shots = ['ballista', 'scorpion', 'catapult', 'trebuchet', 'firepot'].map((e) =>
      shotOf(UNITS[`t-${e}`]),
    );
    expect(shots).toEqual([BOLT, BOLT, STONE, STONE, STONE]);
  });
  it('all bring a gate down before they run out of shot', () => {
    for (const e of ['catapult', 'trebuchet', 'ballista', 'scorpion', 'firepot']) {
      const sim = new BattleSim(
        setup(side([`t-${e}`, 't-foot']), side(['militia']), { city: { name: 'c', walls: true, pop: 2 } }),
      );
      sim.start();
      const k = sim.field.wall!.segs.findIndex((s) => s.kind === 'gate');
      sim.orderBreach(sim.units[0], k);
      steps(sim, 200);
      expect(sim.field.wall!.segs[k].open, e).toBe(true);
    }
  });
});

describe('whole battles with the new kinds', () => {
  it('end in good time, stay fast and leave nobody nowhere', { timeout: 120000 }, () => {
    const army = [
      't-elephant',
      't-chariot',
      't-parthian-horse',
      't-horsebow',
      't-dart',
      't-pila',
      't-camel',
      't-scorpion',
      't-dread',
      't-woodsman',
      ...rep(4, 't-foot'),
      ...rep(3, 'archers'),
    ];
    for (const seed of [3, 4]) {
      const t0 = performance.now(),
        sim = run(setup(side(army, 2), side(army, 2), { seed: seed * 131, forest: seed === 4 }));
      const ms = (performance.now() - t0) / sim.tick;
      expect(sim.time).toBeLessThan(900);
      expect(sim.time).toBeGreaterThan(50);
      expect(ms).toBeLessThan(12);
      for (let i = 0; i < sim.n; i++)
        if (sim.st[i] === ALIVE) expect(Number.isFinite(sim.px[i] + sim.pz[i])).toBe(true);
    }
  });
});
