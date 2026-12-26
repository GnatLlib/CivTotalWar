import { describe, expect, it } from 'vitest';
import { BattleAI } from '../src/battle/ai';
import { FIELD_D, FIELD_W } from '../src/battle/field';
import { BattleSim, type BUnit } from '../src/battle/sim';
import { STEALTH, unseen } from '../src/battle/stealth';
import type { BattleSetup } from '../src/battle/types';
import { rep, run, setup, side } from './battle-kit';

/** A flat field whose only wood is a disc. */
function field(sim: BattleSim, x = 0, z = -60, r = 30): void {
  const f = sim.field;
  f.h.fill(0);
  f.wood.fill(0);
  for (let j = 0; j < f.nz; j++)
    for (let i = 0; i < f.nx; i++)
      if (Math.hypot(i * 4 - FIELD_W / 2 - x, j * 4 - FIELD_D / 2 - z) < r) f.wood[j * f.nx + i] = 1;
}
/** One regiment a side: the defender in the wood, the attacker in the open. */
function pair(
  a = 'swordsmen',
  b = 'swordsmen',
  o: Partial<BattleSetup> = {},
): { sim: BattleSim; a: BUnit; b: BUnit } {
  const sim = new BattleSim(setup(side([a]), side([b]), o));
  field(sim);
  const [u, v] = sim.units;
  sim.teleport(u, 0, 100, Math.PI);
  sim.teleport(v, 0, -60, 0);
  return { sim, a: u, b: v };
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
const edge = (sim: BattleSim, a: BUnit, b: BUnit): number => sim.gap(a, b) - a.radius - b.radius;

describe('hiding', () => {
  it('a regiment in the woods is hidden from the start; one in the open is not', () => {
    const { sim, a, b } = pair();
    expect(b.hidden).toBe(true);
    expect(a.hidden).toBe(false);
    sim.start();
    steps(sim, 10);
    expect(b.hidden).toBe(true);
    expect(a.nearId).toBe(-1);
    expect(b.nearId).toBe(a.id);
  });
  it('most of the men must be under the trees', () => {
    const { sim, b } = pair();
    sim.teleport(b, 30, -60, 0);
    expect(b.hidden).toBe(false);
  });
  it('siege engines cannot hide', () => {
    expect(pair('swordsmen', 'catapults').b.hidden).toBe(false);
  });
  it('running gives a regiment away, walking does not', () => {
    const { sim, b } = pair();
    sim.start();
    sim.orderMove(b, 10, -60, 0, undefined, false);
    steps(sim, 2);
    expect(b.moving && b.hidden).toBe(true);
    sim.orderMove(b, -10, -60, 0, undefined, true);
    steps(sim, 1);
    expect(b.hidden).toBe(false);
  });
  it('shooting gives a regiment away; holding fire keeps it hidden', () => {
    for (const fire of [true, false]) {
      const { sim, a, b } = pair('swordsmen', 'archers');
      b.fireAtWill = fire;
      sim.teleport(a, 0, 20, Math.PI);
      sim.start();
      steps(sim, 10);
      expect(b.hidden).toBe(!fire);
    }
  });
  it('a regiment slips back into hiding once nobody is near', () => {
    const { sim, b } = pair();
    sim.start();
    sim.orderMove(b, 8, -60, 0, undefined, true);
    steps(sim, 2);
    expect(b.hidden).toBe(false);
    steps(sim, STEALTH.rehideTime + 8);
    expect(b.hidden).toBe(true);
  });
  it('the player is never shown a hidden enemy, but sees his own', () => {
    for (const player of [0, 1, -1] as const) {
      const { sim, b } = pair('swordsmen', 'swordsmen', { player });
      expect(unseen(sim, b)).toBe(player === 0);
    }
  });
});

describe('spotting', () => {
  const spottedAt = (move: boolean): number => {
    const { sim, a, b } = pair();
    sim.start();
    sim.orderMove(a, 0, -55, Math.PI, undefined, false);
    let at = -1;
    steps(sim, 70, () => {
      // Shuffle to and fro inside the wood.
      if (move && b.order.type === 'idle') sim.orderMove(b, b.cx > 0 ? -9 : 9, -60, 0, undefined, false);
      if (at < 0 && !b.hidden) at = edge(sim, a, b);
    });
    return at;
  };
  it('depends on distance, and moving is seen from further away', () => {
    const still = spottedAt(false),
      moving = spottedAt(true);
    expect(still).toBeLessThanOrEqual(STEALTH.spotStill + 1);
    expect(still).toBeGreaterThan(STEALTH.spotStill - 6);
    expect(moving).toBeLessThanOrEqual(STEALTH.spotMoving + 1);
    expect(moving).toBeGreaterThan(STEALTH.spotMoving - 6);
  });
  it('reports the find and spoils the surprise', () => {
    const { sim, a, b } = pair();
    sim.start();
    sim.orderMove(a, 0, -55, Math.PI, undefined, false);
    const seen = steps(sim, 60, () => {
      if (!b.hidden && b.order.type === 'idle') sim.orderAttack(b, a);
    });
    expect(seen).toContainEqual({ type: 'discovered', unit: b.id });
    expect(a.melee).toBeGreaterThan(0);
    expect(seen.some((e) => e.type === 'ambush')).toBe(false);
  });
  it('hidden regiments cannot be attacked, and pursuers only reach the last place they saw', () => {
    const { sim, a, b } = pair();
    sim.start();
    sim.orderAttack(a, b);
    expect(a.order.type).toBe('idle');
    b.hidden = false;
    sim.orderAttack(a, b);
    expect(a.order.type).toBe('attack');
    steps(sim, STEALTH.rehideTime + 1);
    expect(b.hidden).toBe(true);
    expect(a.order).toMatchObject({ type: 'move', x: b.cx, z: b.cz });
  });
  it('archers and towers do not shoot at what they cannot see', () => {
    const { sim, a, b } = pair('archers');
    sim.teleport(a, 0, 20, Math.PI);
    sim.start();
    steps(sim, 15);
    expect(sim.gap(a, b)).toBeLessThan(sim.range(a));
    expect(a.shoot).toBe(-1);
    expect(a.ammo).toBe(a.maxAmmo);
  });
});

describe('the shock of an ambush', () => {
  /** The defender bursts out of the wood at a regiment 46 m away that faces the given way. */
  const strike = (face: number, hidden = true): { drop: number; sim: BattleSim; a: BUnit; b: BUnit } => {
    const { sim, a, b } = pair();
    sim.teleport(a, 0, -14, face);
    sim.start();
    expect(b.hidden).toBe(true);
    if (!hidden) b.hidden = false;
    a.guard = true;
    sim.orderAttack(b, a);
    let before = a.morale,
      drop = 0;
    steps(sim, 15, () => {
      drop = Math.max(drop, before - a.morale);
      before = a.morale;
    });
    return { drop, sim, a, b };
  };
  it('costs the target morale at once, more from behind', () => {
    const front = strike(Math.PI).drop,
      rear = strike(0).drop;
    expect(front).toBeGreaterThanOrEqual(STEALTH.shock[0] - 1);
    expect(rear).toBeGreaterThanOrEqual(STEALTH.shock[2] - 1);
    expect(rear).toBeGreaterThan(front);
  });
  it('needs hiding: the same charge from plain sight has none', () => {
    expect(strike(Math.PI, false).drop).toBeLessThan(6);
  });
  it('wears off, and several ambushes do not add up', () => {
    const sim = new BattleSim(setup(side(['heavy']), side(rep(2, 'warband'))));
    field(sim, 0, -60, 60);
    const [t, u, v] = sim.units;
    sim.teleport(t, 0, 0, 0);
    sim.teleport(u, -16, -46, 0);
    sim.teleport(v, 16, -46, 0);
    sim.start();
    expect(u.hidden && v.hidden).toBe(true);
    t.guard = true;
    for (const x of [u, v]) sim.orderAttack(x, t);
    let top = 0;
    const seen = steps(sim, 16, () => (top = Math.max(top, t.shock)));
    expect(seen.filter((e) => e.type === 'ambush')).toHaveLength(2);
    expect(top).toBeLessThanOrEqual(STEALTH.shock[2]);
    // The second blow renews the shock, so allow for it landing last.
    steps(sim, STEALTH.shock[2] / STEALTH.shockFade + 10);
    expect(t.shock).toBe(0);
  });
  it('helps an even fight without letting a weak regiment beat a strong one', { timeout: 60000 }, () => {
    const wins = (a: string, b: string, amb: boolean, n = 16): number => {
      let w = 0;
      for (let seed = 1; seed <= n; seed++) {
        const { sim, a: t, b: u } = pair(b, a, { seed });
        sim.field.wood.fill(0);
        sim.teleport(t, 0, 0, 0);
        sim.teleport(u, 0, -40, 0);
        sim.start();
        sim.orderAttack(u, t);
        if (amb) u.surprise = 20;
        while (sim.phase !== 'over' && sim.time < 400) steps(sim, 5);
        w += sim.winner === 1 ? 1 : 0;
      }
      return w / n;
    };
    const even = wins('swordsmen', 'swordsmen', false),
      ambush = wins('swordsmen', 'swordsmen', true),
      weak = wins('warband', 'swordsmen', true, 6);
    console.log(`AMBUSH from behind, swords v swords: ${even} -> ${ambush}; warband v swords ${weak}`);
    expect(ambush).toBeGreaterThan(even);
    expect(weak).toBeLessThan(0.3);
  });
});

describe('the AI and hidden regiments', () => {
  /** Everything the AI's own army is doing. */
  const orders = (sim: BattleSim, s: 0 | 1): string =>
    JSON.stringify(sim.units.filter((u) => u.side === s).map((u) => [u.order, u.run, u.cx, u.cz, u.shoot]));
  it('acts the same wherever a hidden regiment stands', () => {
    // One spot would halt an advancing attacker or alarm a waiting defender, if only he knew. The other is far off.
    for (const [ai, near, far] of [
      [0, [130, 20], [-150, -130]],
      [1, [13, -26.5], [-150, 130]],
    ] as [0 | 1, [number, number], [number, number]][]) {
      const logs = [near, far].map(([x, z]) => {
        const army = [...rep(2, 'swordsmen'), 'archers', 'horsemen'],
          s = setup(side(army, 1), side(army, 1));
        s.sides[1 - ai].units[0].men = 15;
        const sim = new BattleSim(s);
        const foe = sim.units.filter((u) => u.side !== ai);
        field(sim, ...near, 16);
        const w = sim.field.wood.slice();
        field(sim, ...far, 16);
        w.forEach((on, i) => {
          if (on) sim.field.wood[i] = 1;
        });
        sim.teleport(foe[0], x, z, foe[0].face);
        expect(foe[0].hidden).toBe(true);
        const brain = new BattleAI(sim, ai),
          log: string[] = [];
        sim.start();
        for (let k = 0; k < 800; k++) {
          if (k % 20 === 0) {
            brain.update();
            log.push(orders(sim, ai));
          }
          sim.step();
          expect(foe[0].hidden).toBe(true);
        }
        return log;
      });
      expect(logs[0]).toEqual(logs[1]);
    }
  });
  it('goes looking for an army that is entirely hidden, and finds it', () => {
    const sim = new BattleSim(setup(side(rep(3, 'swordsmen')), side(['swordsmen'])));
    field(sim);
    sim.teleport(sim.units[3], 0, -60, 0);
    expect(sim.units[3].hidden).toBe(true);
    const ai = new BattleAI(sim, 0);
    sim.start();
    const seen = steps(sim, 110, () => {
      if (sim.tick % 20 === 0) ai.update();
    });
    expect(seen).toContainEqual({ type: 'discovered', unit: 3 });
  });
  it(
    'lays ambushes as defender in the woods, springs them, and leaves nobody waiting',
    { timeout: 60000 },
    () => {
      let laid = 0,
        sprung = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const army = [
          ...rep(3, 'swordsmen'),
          ...rep(3, 'spearmen'),
          ...rep(2, 'archers'),
          ...rep(2, 'horsemen'),
        ];
        const sim = new BattleSim(setup(side(army, 1), side(army, 1), { seed: seed * 101, forest: true }));
        const ais = [new BattleAI(sim, 0), new BattleAI(sim, 1)];
        const posted = [...ais[1].waiting].map((u) => u.id);
        expect(ais[0].waiting.size).toBe(0);
        for (const id of posted) {
          expect(sim.units[id].hidden).toBe(true);
          expect(sim.inDeployZone(1, sim.units[id].z)).toBe(true);
        }
        laid += posted.length;
        sim.start();
        while (sim.phase !== 'over') {
          if (sim.tick % 20 === 0) for (const a of ais) a.update();
          sim.step();
          for (const e of sim.events) if (e.type === 'ambush' && posted.includes(e.unit)) sprung++;
          sim.events.length = 0;
          if (sim.time > 160) expect(ais[1].waiting.size).toBe(0);
        }
      }
      console.log(`AMBUSH ${laid} regiments posted in 12 battles, ${sprung} struck from hiding`);
      expect(laid).toBeGreaterThan(5);
      expect(sprung).toBeGreaterThan(laid / 2);
    },
  );
});

describe('battles always end', () => {
  it('scouts find an army that hides for ever', () => {
    const { sim, b } = pair();
    sim.start();
    const seen = steps(sim, STEALTH.scouts + 2);
    expect(seen).toContainEqual({ type: 'scouted', side: 1 });
    expect(b.hidden).toBe(false);
    steps(sim, 30);
    expect(b.hidden).toBe(false);
  });
  it('even when both armies start out of sight', { timeout: 60000 }, () => {
    for (const seed of [3, 4, 5]) {
      const army = [...rep(2, 'swordsmen'), 'archers'];
      const sim = new BattleSim(setup(side(army), side(army), { seed }));
      field(sim, 0, 0, 1000);
      for (const u of sim.units) sim.teleport(u, u.x, u.z, u.face);
      expect(sim.units.every((u) => u.hidden)).toBe(true);
      const ais = [new BattleAI(sim, 0), new BattleAI(sim, 1)];
      sim.start();
      while (sim.phase !== 'over') {
        if (sim.tick % 20 === 0) for (const a of ais) a.update();
        sim.step();
        sim.events.length = 0;
      }
      expect(sim.time).toBeLessThan(600);
    }
  });
  it('and the same seed gives the same wooded battle', { timeout: 60000 }, () => {
    const fight = (): unknown => {
      const s = setup(side(rep(4, 'swordsmen'), 1), side(rep(4, 'swordsmen'), 1), { seed: 77, forest: true });
      s.sides.forEach((sd, k) => sd.units.forEach((u, i) => (u.regId = k * 10 + i + 1)));
      const sim = run(s);
      return [sim.tick, sim.outcome()];
    };
    expect(fight()).toEqual(fight());
  });
});
