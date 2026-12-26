import { TRAIT } from '../data/traits';
import { standsOff } from './kinds';
import { ALIVE, type BattleSim, type BUnit } from './sim';
import { has, stealth } from './traits';

/** Every number behind hiding and ambushes. Distances are metres between the edges of two regiments. */
export const STEALTH = {
  /** Share of a regiment's men who must stand in the woods. */
  cover: 0.7,
  /** An enemy this close sees a regiment that stands still. */
  spotStill: 22,
  /** An enemy this close sees a regiment that walks. */
  spotMoving: 45,
  /** To slip back into hiding, a regiment must be this much further away than the spotting distance... */
  rehideMargin: 1.25,
  /** ...for this many seconds. */
  rehideTime: 6,
  /** Seconds after leaving hiding in which an attack still counts as an ambush. */
  surprise: 14,
  /** Morale the target loses when charged from its front, flank or rear. */
  shock: [12, 16, 20],
  /** Morale the target loses to a first volley loosed from hiding. */
  volleyShock: 6,
  /** A first volley only shocks a target whose centre is this close. */
  volleyRange: 70,
  /** Morale the target gets back each second. */
  shockFade: 0.8,
  /** Share of its defence a shocked regiment loses for each point of shock. */
  shockDefence: 0.02,
  /** After this many seconds without seeing any enemy, scouts find all of them for good. */
  scouts: 120,
} as const;

/** Share of this regiment's men who must stand in the woods. */
export const coverOf = (u: BUnit): number => (has(u, 'woodsman') ? TRAIT.woodsman.cover : STEALTH.cover);

/** Whether the regiment's position and behaviour let it hide, leaving aside who is near enough to see it. */
export function inCover(sim: BattleSim, u: BUnit): boolean {
  if (u.state !== 'ready' || u.def.cls === 'siege' || sim.exposed[u.side]) return false;
  if (u.melee > 0 || u.shoot >= 0 || (u.moving && u.run)) return false;
  // Every fifth man is a fair sample of where the regiment stands.
  let n = 0,
    wood = 0;
  for (let i = u.start; i < u.start + u.count; i += u.alive > 20 ? 5 : 1)
    if (sim.st[i] === ALIVE) {
      n++;
      if (sim.field.inWood(sim.px[i], sim.pz[i])) wood++;
    }
  return n > 0 && wood >= n * coverOf(u);
}
function nearestFoe(sim: BattleSim, u: BUnit): number {
  let near = 1e9;
  for (const o of sim.units)
    if (o.side !== u.side && o.state === 'ready')
      near = Math.min(near, Math.hypot(o.cx - u.cx, o.cz - u.cz) - o.radius - u.radius);
  return near;
}

/** Whether the player must not be shown this regiment. Spectators see everyone. */
export const unseen = (sim: BattleSim, u: BUnit): boolean => u.hidden && u.side === 1 - sim.setup.player;

/** Before the battle, whoever stands in the woods is hidden. */
export function deployStealth(sim: BattleSim): void {
  for (const u of sim.units)
    u.hidden = inCover(sim, u) && nearestFoe(sim, u) > STEALTH.spotStill * stealth(u);
}

/** Twice a second: who slips out of sight, who shows himself and who is spotted. */
export function updateStealth(sim: BattleSim, dt: number): void {
  for (const u of sim.units) {
    u.surprise = Math.max(0, u.surprise - dt);
    u.shock = Math.max(0, u.shock - STEALTH.shockFade * dt);
    if (!inCover(sim, u)) {
      u.coverT = 0;
      if (u.hidden) emerge(u);
      continue;
    }
    const near = nearestFoe(sim, u),
      spot = (u.moving ? STEALTH.spotMoving : STEALTH.spotStill) * stealth(u);
    if (u.hidden) {
      if (near < spot) discover(sim, u);
    } else if (near < spot * STEALTH.rehideMargin) u.coverT = 0;
    else {
      u.coverT += dt;
      if (u.coverT >= STEALTH.rehideTime) hide(sim, u);
    }
  }
  // Nobody can hide for ever: an army that has lost its enemy sends out scouts.
  for (const side of [0, 1] as const) {
    const foe = (1 - side) as 0 | 1;
    if (sim.units.some((u) => u.side === foe && u.state === 'ready' && !u.hidden)) sim.blind[side] = 0;
    else sim.blind[side] += dt;
    if (sim.blind[side] < STEALTH.scouts || sim.exposed[foe]) continue;
    sim.exposed[foe] = true;
    for (const u of sim.units) if (u.side === foe) u.hidden = false;
    sim.events.push({ type: 'scouted', side: foe });
  }
}

function hide(sim: BattleSim, u: BUnit): void {
  u.hidden = true;
  u.coverT = 0;
  // Pursuers go to where they last saw it; the rest let it go.
  for (const o of sim.units)
    if (o.order.type === 'attack' && o.order.target === u.id) {
      if (o.guard || standsOff(o)) sim.halt(o);
      else sim.orderMove(o, u.cx, u.cz);
    }
}
/** The regiment gives up its own cover, so an attack made at once is a surprise. */
export function emerge(u: BUnit): void {
  u.hidden = false;
  u.coverT = 0;
  u.surprise = STEALTH.surprise;
}
/** The enemy finds the regiment first: no surprise. */
export function discover(sim: BattleSim, u: BUnit): void {
  u.hidden = false;
  u.coverT = 0;
  u.surprise = 0;
  sim.events.push({ type: 'discovered', unit: u.id });
}

/**
 * First blow or volley from hiding. The shock costs the target morale and some of its defence, and wears off in
 * seconds. Several ambushes on one target do not add up: the strongest counts. Charge and flank effects apply on
 * top as usual.
 */
export function springAmbush(sim: BattleSim, u: BUnit, t: BUnit, volley: boolean): void {
  u.surprise = 0;
  if (t.state !== 'ready' || has(t, 'dauntless') || (volley && sim.gap(u, t) > STEALTH.volleyRange)) return;
  const s = volley ? STEALTH.volleyShock : STEALTH.shock[sim.unitAspect(t, u.cx, u.cz)];
  t.morale -= Math.max(0, s - t.shock);
  t.shock = Math.max(t.shock, s);
  sim.events.push({ type: 'ambush', unit: u.id, target: t.id });
}
