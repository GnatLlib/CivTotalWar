/** How the AI leads regiments that both shoot and fight, and all who throw from close by. */

import { melee } from '../data/rating';
import { FIELD_D } from './field';
import { fightsHand, hasHorses, isElephant, stopsHorse } from './kinds';
import { HOME, type BattleSim, type BUnit } from './sim';
import { has } from './traits';

/** A regiment that shoots first and can fight afterwards. Volley troops throw as they charge, so they are plain foot. */
export const shootsFirst = (u: BUnit): boolean =>
  fightsHand(u.def) && u.def.range > 0 && u.ammo > 0 && !has(u, 'volley');

/** Javelin men and the like: they have to come so near that the enemy can catch them. */
const CLOSE = 70;
export const throwsClose = (u: BUnit): boolean =>
  u.def.cls === 'missile' && u.ammo > 0 && u.def.range < CLOSE;
/** Riders nobody on foot will ever catch. */
export const elusive = (u: BUnit): boolean => u.def.cls === 'cavalry' && shootsFirst(u) && !isElephant(u.def);

const worths = new WeakMap<BUnit['def'], number>();
/** What the men still standing are worth hand to hand. */
export function worth(u: BUnit): number {
  let w = worths.get(u.def);
  if (w === undefined) worths.set(u.def, (w = melee(u.def) / u.def.men));
  return w * u.alive;
}
const fights = (f: BUnit): boolean => f.def.cls !== 'missile' && f.def.cls !== 'siege';
const nearest = (sim: BattleSim, u: BUnit, foes: BUnit[]): BUnit | undefined => {
  let best: BUnit | undefined;
  for (const f of foes) if (!best || sim.gap(u, f) < sim.gap(u, best)) best = f;
  return best;
};
/** Whom to shoot at: near, not yet anyone's target, and not in a press where friends would be hit. */
function mark(sim: BattleSim, u: BUnit, foes: BUnit[], claimed: Map<number, number>): BUnit | undefined {
  let best: BUnit | undefined,
    bv = 1e9;
  for (const f of foes) {
    const v =
      sim.gap(u, f) +
      (claimed.get(f.id) ?? 0) * 22 +
      (f.melee > 0 ? (sim.range(u) < CLOSE ? 25 : 60) : 0) +
      (f.def.cls === 'cavalry' && f.bulk === 1 ? 35 : 0) +
      // Archers on foot win a shooting match against riders.
      (f.def.cls === 'missile' && u.def.cls === 'cavalry' ? 30 : 0) -
      (sim.unitAspect(f, u.cx, u.cz) > 0 ? 15 : 0) -
      (u.order.type === 'attack' && u.order.target === f.id ? 12 : 0);
    if (v < bv) {
      bv = v;
      best = f;
    }
  }
  return best;
}
function shootAt(sim: BattleSim, u: BUnit, foes: BUnit[], claimed: Map<number, number>): void {
  const t = mark(sim, u, foes, claimed);
  if (!t) return;
  u.fireAtWill = true;
  claimed.set(t.id, (claimed.get(t.id) ?? 0) + 1);
  sim.orderAttack(u, t, u.def.cls === 'cavalry' || sim.gap(u, t) > sim.range(u) + 25);
}
export function charge(sim: BattleSim, u: BUnit, t: BUnit): void {
  u.fireAtWill = false;
  sim.orderAttack(u, t, true);
}

/**
 * Foot that shoots before it fights, and javelin men: they shoot from in front of the line, and those quick enough
 * slip back behind it when the enemy comes on. The rest meet him, spears standing still.
 */
export function leadThrowers(
  sim: BattleSim,
  u: BUnit,
  foes: BUnit[],
  line: BUnit[],
  claimed: Map<number, number>,
  advance: boolean,
): void {
  if (u.order.type === 'move' && u.run) return;
  if (u.melee > 0 && fightsHand(u.def)) return;
  const near = nearest(sim, u, foes.filter(fights));
  // Even an enemy busy with somebody else is no company for men with javelins.
  const busy = near && near.melee > 0 && sim.gap(u, near) - u.radius - near.radius > 8;
  if (near && !busy && sim.gap(u, near) < 34) {
    const support = line.some((o) => o !== u && !shootsFirst(o) && sim.gap(u, o) < 90),
      strong = fightsHand(u.def) && worth(u) > 1.25 * worth(near);
    if (strong || near.def.run >= u.def.run || !support || Math.abs(u.cz) > 125) {
      if (u.def.cls !== 'spear' && fightsHand(u.def)) charge(sim, u, near);
    } else {
      const back = u.side === 0 ? 42 : -42,
        z = Math.min(FIELD_D / 2 - 14, Math.max(14 - FIELD_D / 2, u.cz + back));
      sim.orderMove(u, u.cx + (u.cx - near.cx) * 0.4, z, HOME[u.side], undefined, true);
    }
    return;
  }
  if (advance) shootAt(sim, u, foes, claimed);
}

/**
 * Riders who shoot. Returns the enemy to charge, if a charge pays better than another volley; otherwise it has
 * given its orders. The simulation makes them give ground by themselves.
 */
export function leadRiders(
  sim: BattleSim,
  u: BUnit,
  foes: BUnit[],
  claimed: Map<number, number>,
  joined: boolean,
): BUnit | null {
  if (u.melee > 0) {
    // Caught: get away from spears and from anyone stronger, unless the fight goes well.
    const by = u.nearId >= 0 ? sim.units[u.nearId] : undefined;
    if (by && u.order.type !== 'move' && (stopsHorse(by.def) || worth(by) > 1.3 * worth(u))) {
      const l = sim.gap(u, by) || 1;
      sim.orderMove(
        u,
        u.cx + ((u.cx - by.cx) / l) * 50,
        u.cz + ((u.cz - by.cz) / l) * 50,
        undefined,
        undefined,
        true,
      );
    }
    return null;
  }
  if (u.retreat || (u.order.type === 'move' && u.run)) return null;
  // With javelins there is no harassing an army whose archers have nothing better to shoot at.
  if (
    !joined &&
    sim.range(u) < CLOSE &&
    foes.some((f) => f.def.range >= CLOSE && f.ammo > 0 && f.def.cls !== 'siege') &&
    !foes.some((f) => sim.gap(u, f) < 60)
  )
    return null;
  let prey: BUnit | null = null,
    pd = 85;
  for (const f of foes) {
    const d = sim.gap(u, f);
    if (d >= pd || (claimed.get(f.id) ?? 0) > 1 || worth(u) < 0.8 * worth(f)) continue;
    const soft =
      !fights(f) &&
      !foes.some((o) => o !== f && (stopsHorse(o.def) || hasHorses(o.def)) && sim.gap(o, f) < 32);
    const open =
      joined && u.def.charge >= 20 && f.melee > 0 && !stopsHorse(f.def) && sim.unitAspect(f, u.cx, u.cz) > 0;
    if (soft || open) {
      pd = d;
      prey = f;
    }
  }
  if (!prey) shootAt(sim, u, foes, claimed);
  return prey;
}
