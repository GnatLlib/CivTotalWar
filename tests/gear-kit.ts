import { BattleSim, type BUnit } from '../src/battle/sim';
import type { UnitSetup } from '../src/battle/types';
import { BANNERS } from '../src/data/gear';
import { setup, side } from './battle-kit';

export type Fighter = Partial<UnitSetup> & { type: string };
export const carry = (id: string): Pick<UnitSetup, 'equipment' | 'banner'> =>
  BANNERS.some((b) => b.id === id) ? { banner: id } : { equipment: [id] };

/** Two regiments charge each other on flat, open ground: what is left of the first, less what is left of the other. */
function clash(a: Fighter, b: Fighter, seed: number, swap: boolean): number {
  const [x, y] = swap ? [b, a] : [a, b],
    s = setup(side([x.type]), side([y.type]), { seed });
  Object.assign(s.sides[0].units[0], x);
  Object.assign(s.sides[1].units[0], y);
  const sim = new BattleSim(s);
  sim.field.h.fill(0);
  sim.field.wood.fill(0);
  const [u, v] = sim.units;
  sim.teleport(u, 0, 30, Math.PI);
  sim.teleport(v, 0, -30, 0);
  sim.start();
  while (sim.phase !== 'over' && sim.time < 1000) {
    if (sim.tick % 40 === 0) {
      if (u.order.type === 'idle' && v.state === 'ready') sim.orderAttack(u, v, true);
      if (v.order.type === 'idle' && u.state === 'ready') sim.orderAttack(v, u, true);
    }
    sim.step();
    sim.events.length = 0;
  }
  const left = (p: BUnit): number => (p.state === 'ready' ? p.alive / p.men0 : 0);
  return (left(u) - left(v)) * (swap ? -1 : 1);
}
/** Mean over pairs of battles, each pair on one seed and fought from both ends. Equals score exactly 0. */
export function mean(a: Fighter, b: Fighter, pairs = 8): number {
  let m = 0;
  for (let i = 0; i < pairs; i++)
    for (const swap of [false, true]) m += clash(a, b, 500 + i * 41, swap) / (2 * pairs);
  return m;
}
