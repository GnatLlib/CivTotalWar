import { describe, expect, it } from 'vitest';
import { FIELD_D, FIELD_W } from '../src/battle/field';
import { BattleSim, type BUnit } from '../src/battle/sim';
import { rep, setup, side } from './battle-kit';

/** The ground a regiment's men stand on: [left, right, near, far]. */
function ground(sim: BattleSim, u: BUnit): [number, number, number, number] {
  const x = sim.px.subarray(u.start, u.start + u.count),
    z = sim.pz.subarray(u.start, u.start + u.count);
  return [Math.min(...x), Math.max(...x), Math.min(...z), Math.max(...z)];
}
/** What is wrong with where the armies start, in words. */
function faults(sim: BattleSim): string[] {
  const at = sim.units.map((u) => ground(sim, u)),
    out: string[] = [];
  sim.units.forEach((u, i) => {
    const [a, b, c, d] = at[i];
    if (a < -FIELD_W / 2 || b > FIELD_W / 2 || c < -FIELD_D / 2 || d > FIELD_D / 2)
      out.push(`${u.name} outside the field`);
    if (u.def.cls === 'cavalry' && !sim.inDeployZone(u.side, u.z)) out.push(`${u.name} outside its zone`);
    for (let j = 0; j < i; j++) {
      const [p, q, r, s] = at[j];
      if (Math.min(b, q) > Math.max(a, p) && Math.min(d, s) > Math.max(c, r))
        out.push(`${u.name} on ${sim.units[j].name}`);
    }
  });
  return out;
}

describe('starting positions', () => {
  // 18 regiments is the most a side may have, and 13 missile regiments the most that fit in their line.
  for (const city of [null, { name: 'X', walls: true, pop: 8 }])
    it(`never put one regiment on another, ${city ? 'at a city' : 'in the open'}`, () => {
      const wrong: string[] = [];
      for (let foot = 0; foot <= 18; foot += 3)
        for (const bows of [0, 2, 9, 13])
          for (let horse = 0; foot + bows + horse <= 18; horse++)
            for (const siege of [0, 4]) {
              const n = foot + bows + horse + siege;
              if (!n || n > 18) continue;
              const army = [
                ...rep(foot, 'spearmen'),
                ...rep(bows, 'archers'),
                ...rep(horse, 'horsemen'),
                ...rep(siege, 'catapults'),
              ];
              for (const f of faults(new BattleSim(setup(side(army, 1), side(army, 1), { city }))))
                wrong.push(`${foot} foot, ${bows} bows, ${horse} horse, ${siege} siege: ${f}`);
            }
      expect(wrong).toEqual([]);
    });

  it('fill each wing before forming a second rank behind it', () => {
    const army = [...rep(9, 'spearmen'), ...rep(6, 'horsemen')],
      sim = new BattleSim(setup(side(army), side(army))),
      horse = sim.units.filter((u) => u.side === 0 && u.def.cls === 'cavalry');
    const [a, b, c, d, e, f] = horse;
    for (const [right, left] of [
      [a, b],
      [c, d],
      [e, f],
    ]) {
      expect(right.x).toBeCloseTo(-left.x);
      expect(right.z).toBeCloseTo(left.z);
    }
    expect(c.x).toBeGreaterThan(a.x);
    expect(c.z).toBeCloseTo(a.z);
    expect(e.x).toBeCloseTo(a.x);
    expect(e.z).toBeGreaterThan(a.z);
  });
});
