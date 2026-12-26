import { describe, expect, it } from 'vitest';
import { ALIVE, BattleSim } from '../src/battle/sim';
import { rep, run, setup, side } from './battle-kit';

describe('odds and sieges', () => {
  it('the bigger army nearly always wins', { timeout: 60000 }, () => {
    let w = 0;
    for (let seed = 1; seed <= 5; seed++)
      w +=
        run(setup(side(rep(6, 'warband'), 1), side(rep(3, 'warband'), 1), { seed: seed * 77 })).winner === 0
          ? 1
          : 0;
    expect(w).toBeGreaterThanOrEqual(4);
  });
  it('sieges resolve, with and without engines', { timeout: 120000 }, () => {
    const def = [...rep(3, 'militia'), ...rep(2, 'archers'), 'spearmen'];
    for (const [name, att] of [
      ['engines', [...rep(6, 'swordsmen'), ...rep(3, 'archers'), ...rep(2, 'catapults')]],
      ['no engines', [...rep(8, 'swordsmen'), ...rep(2, 'archers')]],
      ['weak', rep(4, 'warband')],
    ] as [string, string[]][]) {
      const sim = run(setup(side(att, 2), side(def), { city: { name: 'c', walls: true, pop: 5 } }));
      console.log(
        `SIEGE ${name}: side ${sim.winner} at ${sim.time.toFixed(0)}s dead ${sim.losses(0)}/${sim.losses(1)} open ${sim.field.wall!.segs.filter((s) => s.open).length}`,
      );
      expect(sim.winner).toBe(name === 'weak' ? 1 : 0);
    }
  });
  it('nobody walks through a standing wall', () => {
    const sim = new BattleSim(
      setup(side(rep(4, 'warband')), side(rep(2, 'militia')), { city: { name: 'c', walls: true, pop: 2 } }),
    );
    sim.start();
    for (const u of sim.units) if (u.side === 0) sim.orderMove(u, u.x, -90, Math.PI, undefined, true);
    const w = sim.field.wall!;
    while (sim.time < 60 && !w.segs.some((s) => s.open)) {
      sim.step();
      for (let i = 0; i < sim.n; i++)
        if (sim.st[i] === ALIVE && sim.units[sim.unit[i]].side === 0) expect(sim.pz[i]).toBeGreaterThan(w.z);
    }
  });
});
