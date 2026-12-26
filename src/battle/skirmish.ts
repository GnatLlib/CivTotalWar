/** Riders who shoot do not wait for the enemy to reach them: they give ground and turn to shoot again. */

import { FIELD_D, FIELD_W } from './field';
import { hasHorses, isElephant, standsOff } from './kinds';
import { angleTo, type BattleSim, type BUnit } from './sim';

export const SKIRMISH = {
  /** They ride off when enemy foot or horse comes this close, in metres between the edges of the regiments... */
  foot: 15,
  horse: 26,
  /** ...or at this share of their own range, if that is less. */
  share: 0.35,
  /** How far they ride at a time. */
  leap: 46,
} as const;

/** Twice a second: starts a withdrawal, or ends it. Only regiments ordered to attack from a distance do this. */
export function giveGround(sim: BattleSim, u: BUnit): void {
  const may =
    u.def.cls === 'cavalry' &&
    !isElephant(u.def) &&
    u.order.type === 'attack' &&
    !u.guard &&
    (u.retreat ? u.ammo > 0 && u.fireAtWill : standsOff(u));
  if (!may) {
    if (u.retreat) turnBack(sim, u);
    return;
  }
  const cap = sim.range(u) * SKIRMISH.share,
    foes = sim.units.filter((f) => f.side !== u.side && f.state === 'ready' && !f.hidden),
    edge = (f: BUnit): number => sim.gap(u, f) - u.radius - f.radius;
  let threat: BUnit | null = null,
    worst = 0;
  for (const f of foes) {
    if (f.def.cls === 'missile' || f.def.cls === 'siege' || f.melee > 0) continue;
    const near = Math.min(cap, f.def.cls === 'cavalry' ? SKIRMISH.horse : SKIRMISH.foot) - edge(f);
    if (near > worst) {
      worst = near;
      threat = f;
    }
  }
  if (u.retreat) {
    if (!foes.some((f) => f.def.cls !== 'missile' && f.def.cls !== 'siege' && edge(f) < 2 * SKIRMISH.horse))
      turnBack(sim, u);
    return;
  }
  if (!threat) return;
  // Of the ways that lead away from the threat, take the one that ends furthest from everybody.
  const away = angleTo(u.cx - threat.cx, u.cz - threat.cz),
    wall = sim.field.wall;
  let best = edge(threat) + 8,
    go: { x: number; z: number } | null = null;
  for (let k = -4; k <= 4; k++) {
    const a = away + k * 0.36,
      x = u.cx + Math.sin(a) * SKIRMISH.leap,
      z = u.cz + Math.cos(a) * SKIRMISH.leap;
    if (Math.abs(x) > FIELD_W / 2 - 14 || Math.abs(z) > FIELD_D / 2 - 14) continue;
    if (wall && z > wall.z !== u.cz > wall.z) continue;
    if (hasHorses(u.def) && sim.field.inWood(x, z)) continue;
    const v = Math.min(...foes.map((f) => Math.hypot(f.cx - x, f.cz - z) - f.radius)) - Math.abs(k) * 2;
    if (v > best) {
      best = v;
      go = { x, z };
    }
  }
  // With no way out they stand and shoot, and fight whoever reaches them.
  if (!go) return;
  u.retreat = go;
  u.run = true;
  u.x = u.cx;
  u.z = u.cz;
  u.face = angleTo(go.x - u.cx, go.z - u.cz);
  sim.release(u);
  sim.layout(u);
}
/** Face the target again. */
export function turnBack(sim: BattleSim, u: BUnit): void {
  u.retreat = null;
  if (u.state !== 'ready') return;
  u.x = u.cx;
  u.z = u.cz;
  if (u.order.type === 'attack') {
    const t = sim.units[u.order.target];
    u.face = angleTo(t.cx - u.cx, t.cz - u.cz);
  }
  sim.layout(u);
}
