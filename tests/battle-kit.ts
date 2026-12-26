import { BattleAI } from '../src/battle/ai';
import { BattleSim } from '../src/battle/sim';
import { NO_MODS, type BattleSetup, type SideSetup } from '../src/battle/types';
import { UNITS } from '../src/data/units';

let reg = 1;
export const side = (units: string[], general = 0): SideSetup => ({
  faction: 0,
  civ: 'rome',
  name: 'x',
  color: 0,
  accent: 0,
  general: general ? { name: 'G', level: general } : null,
  mods: { ...NO_MODS },
  units: units.map((type) => ({ regId: reg++, type, men: UNITS[type].men, xp: 0 })),
});
export const setup = (a: SideSetup, b: SideSetup, o: Partial<BattleSetup> = {}): BattleSetup => ({
  seed: 5,
  sides: [a, b],
  player: -1,
  biome: 'grass',
  hills: false,
  forest: false,
  city: null,
  title: '',
  ...o,
});
export const rep = (n: number, ...t: string[]): string[] => t.flatMap((x) => Array<string>(n).fill(x));

export function run(s: BattleSetup, limit = 1500): BattleSim {
  const sim = new BattleSim(s),
    ais = [new BattleAI(sim, 0), new BattleAI(sim, 1)];
  sim.start();
  while (sim.phase !== 'over' && sim.time < limit) {
    if (sim.tick % 20 === 0) for (const a of ais) a.update();
    sim.step();
    sim.events.length = 0;
  }
  return sim;
}
/** Two units meet head on (or from behind) with no manoeuvre. */
export function duel(
  a: string,
  b: string,
  o: { behind?: boolean; seed?: number; run?: boolean; from?: number } = {},
): { sim: BattleSim; win: boolean; t: number; left: [number, number] } {
  const sim = new BattleSim(setup(side([a]), side([b]), { seed: o.seed ?? 1 }));
  sim.field.h.fill(0);
  sim.field.wood.fill(0);
  const [u, v] = sim.units;
  sim.teleport(u, 0, o.from ?? 45, Math.PI);
  sim.teleport(v, 0, 0, o.behind ? Math.PI : 0);
  sim.start();
  sim.orderAttack(u, v, true);
  if (o.behind) v.guard = true;
  while (sim.phase !== 'over' && sim.time < 1000) {
    sim.step();
    sim.events.length = 0;
  }
  return { sim, win: sim.winner === 0, t: sim.time, left: [u.alive, v.alive] };
}
/** `hurt` is the health side 0 lost, counted in whole men, so that wounds show as well as deaths. */
export const rate = (a: string, b: string, o = {}): { w: number; t: number; l: number[]; hurt: number } => {
  let w = 0,
    t = 0,
    hurt = 0;
  const l = [0, 0];
  for (let s = 1; s <= 6; s++) {
    const d = duel(a, b, { ...o, seed: s * 31 }),
      u = d.sim.units[0],
      whole = Math.max(...d.sim.hp.slice(u.start, u.start + u.count));
    for (let i = u.start; i < u.start + u.count; i++) hurt += (1 - Math.max(0, d.sim.hp[i]) / whole) / 6;
    w += d.win ? 1 : 0;
    t += d.t / 6;
    l[0] += d.left[0] / 6;
    l[1] += d.left[1] / 6;
  }
  return { w: w / 6, t: Math.round(t), l: l.map(Math.round), hurt };
};
