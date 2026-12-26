/** Elephants and chariots: few, big and heavy. They run men down instead of picking one opponent each. */

import { TRAIT } from '../data/traits';
import { extraGirth, isElephant } from './kinds';
import { ALIVE, SHOCK, type BattleSim, type BUnit } from './sim';

export const BEAST = {
  /** Metres in front of the body within which men go down. */
  sweep: 1.3,
  /** Share of the charge that each man under the feet or wheels suffers. */
  crush: { elephant: 0.42, chariot: 0.42 },
  /** Seconds it drives on into foot, from the front and from elsewhere. */
  drive: { elephant: [1.2, 2], chariot: [0.6, 1.2] },
  /** Seconds between one stride through the ranks and the next. */
  stride: 0.4,
  /** Share of men in its way who are caught: from the front, from elsewhere, and by those braced for it. */
  catch: [0.6, 0.85, 0.3],
} as const;

const kindOf = (u: BUnit): 'elephant' | 'chariot' => (isElephant(u.def) ? 'elephant' : 'chariot');

/** How long beast `i` drives on after reaching foot. Spears take the way off it, but only stop a chariot dead. */
export function driveTime(u: BUnit, front: boolean, braced: boolean): number {
  const t = BEAST.drive[kindOf(u)][front ? 0 : 1];
  return braced ? (isElephant(u.def) ? t * 0.4 : 0) : t;
}
/** Everyone on foot in front of beast `i`, which moves along (dx, dz), risks being run down. */
export function overrun(sim: BattleSim, i: number, u: BUnit, dx: number, dz: number, braced: boolean): void {
  const { px, pz, rng } = sim,
    x = px[i],
    z = pz[i],
    force = u.def.charge * sim.setup.sides[u.side].mods.chargeMul * SHOCK * BEAST.crush[kindOf(u)];
  sim.around(x, z, u.def.girth! + BEAST.sweep, (j) => {
    const e = sim.units[sim.unit[j]];
    if (e.side === u.side || e.def.cls === 'cavalry' || e.def.cls === 'siege') return;
    if ((px[j] - x) * dx + (pz[j] - z) * dz < 0) return;
    const front = e.state === 'ready' && sim.aspect(i, j) === 0;
    if (!rng.chance(braced ? BEAST.catch[2] : BEAST.catch[front ? 0 : 1])) return;
    if (!front) e.flanked = Math.min(1.4, e.flanked + 1.2 / e.men0);
    sim.stun[j] = rng.range(0.7, 1.5);
    sim.vx[j] = dx * 5;
    sim.vz[j] = dz * 5;
    sim.damage(j, force * rng.range(0.7, 1.4), 0.35, u);
  });
}

/** Broken beasts bolt for home through the friends standing in their way: metres sideways for each metre back, towards the nearest. */
export function boltsAt(sim: BattleSim, u: BUnit): number {
  const home = u.side === 0 ? 1 : -1;
  let near = 70,
    x = 0;
  for (const f of sim.units) {
    const ahead = (f.cz - u.cz) * home;
    if (f.side !== u.side || f === u || f.state !== 'ready' || ahead < 4) continue;
    const d = sim.gap(u, f);
    if (d < near) {
      near = d;
      x = (f.cx - u.cx) / ahead;
    }
  }
  return Math.max(-1.2, Math.min(1.2, x));
}
/** A beast run amok hurts whoever is near it, whichever side he is on. */
export function trample(sim: BattleSim, i: number, u: BUnit): void {
  const { px, pz, rng } = sim,
    x = px[i],
    z = pz[i];
  sim.around(x, z, (u.def.girth ?? 0.92) + TRAIT.rampage.reach, (j, d) => {
    const e = sim.units[sim.unit[j]];
    if (e === u || !rng.chance(TRAIT.rampage.chance)) return;
    if (e.bulk === 1) {
      sim.stun[j] = rng.range(0.6, 1.2);
      sim.vx[j] = ((px[j] - x) / (d || 1)) * 5;
      sim.vz[j] = ((pz[j] - z) / (d || 1)) * 5;
    }
    sim.damage(j, TRAIT.rampage.damage * rng.range(0.6, 1.4), 0.35, u);
  });
}

/** The crowding pass looks one grid cell around, which is too near for two beasts. This finds the pairs it misses. */
export function keepApart(sim: BattleSim, beasts: number[]): void {
  for (const i of beasts) {
    if (sim.st[i] !== ALIVE) continue;
    const r = sim.units[sim.unit[i]].def.girth!;
    sim.around(sim.px[i], sim.pz[i], r + Math.max(2, 0.43 + sim.maxExtra), (j, d) => {
      const o = sim.units[sim.unit[j]].def;
      if (j === i || (extraGirth(o) && j < i) || sim.adjacent(i, j)) return;
      sim.shove(i, j, d);
    });
  }
}
