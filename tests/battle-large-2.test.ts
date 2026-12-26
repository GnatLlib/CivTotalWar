import { describe, expect, it } from 'vitest';
import { ALIVE } from '../src/battle/sim';
import { rep, run, setup, side } from './battle-kit';

const SEEDS = [3, 4];

describe('whole battles', () => {
  it('large mixed armies fight to a decision quickly enough to run live', { timeout: 120000 }, () => {
    const army = [
      ...rep(4, 'swordsmen'),
      ...rep(4, 'spearmen'),
      ...rep(4, 'archers'),
      ...rep(3, 'horsemen'),
      'catapults',
      ...rep(2, 'pikemen'),
    ];
    for (const seed of SEEDS) {
      const t0 = performance.now(),
        sim = run(
          setup(side(army, 2), side(army, 2), { seed: seed * 991, hills: seed === 2, forest: seed === 3 }),
        );
      const ms = (performance.now() - t0) / sim.tick,
        o = sim.outcome();
      console.log(
        `BATTLE ${sim.n} men: side ${sim.winner} wins at ${sim.time.toFixed(0)}s, ${ms.toFixed(2)}ms/tick, dead ${sim.losses(0)}/${sim.losses(1)}, outcome losses ${o.losses}, general dead ${o.generalDead}`,
      );
      expect(sim.time).toBeLessThan(900);
      expect(sim.time).toBeGreaterThan(60);
      expect(ms).toBeLessThan(12);
      for (let i = 0; i < sim.n; i++)
        if (sim.st[i] === ALIVE) expect(Number.isFinite(sim.px[i] + sim.pz[i])).toBe(true);
      for (const sd of sim.setup.sides)
        for (const u of sd.units) expect(o.men[u.regId]).toBeLessThanOrEqual(u.men);
    }
  });
});
