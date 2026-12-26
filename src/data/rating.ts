/**
 * How strong a regiment is, worked out from its figures. Every nation's regiments and equipment are priced by
 * this, so a table never states a strength of its own that could drift from the numbers beside it. The
 * weights were fitted to simulated battles: see `tools/balance.ts`.
 */

import type { UnitDef } from './unit-types';
import type { Trait } from './traits';

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const hit = (edge: number): number => clamp(0.105 + edge * 0.004, 0.025, 0.42);
const through = (ap: number, armor: number): number => ap + (1 - ap) * (1 - clamp(armor / 100, 0, 0.8));

/** The foes a regiment is measured against: light, ordinary and heavy foot. */
const FOES = [
  { atk: 27, def: 20, armor: 10, dmg: 7, ap: 0.15 },
  { atk: 33, def: 32, armor: 30, dmg: 7.5, ap: 0.15 },
  { atk: 41, def: 41, armor: 54, dmg: 9, ap: 0.28 },
];

/**
 * Share of its strength each trait adds, measured with `node tools/run.mjs traits`. What helps only against some
 * enemies or on some ground counts for the part of its battles in which a regiment is likely to meet them.
 */
export const TRAIT_WORTH: Record<Trait, number> = {
  dread: 0.08,
  inspire: 0.04,
  dauntless: 0.02,
  woodsman: 0.02,
  parthian: 0.04,
  // Most of this is the missiles themselves: thrown to the last one before every fight, they do more than `fire`
  // makes of so small a supply.
  volley: 0.1,
  braced: 0.03,
  horsebane: 0.04,
  // It tramples as many enemies as friends.
  rampage: 0,
  frenzy: 0.11,
  laststand: 0.06,
  siegecraft: 0.02,
};

/** Blows given against blows taken, before anything that depends on the class. */
export function melee(d: UnitDef): number {
  let v = 0;
  for (const f of FOES) {
    const mine = (hit(d.atk - f.def) * d.dmg * through(d.ap, f.armor)) / d.interval,
      theirs = (hit(f.atk - d.def) * f.dmg * through(f.ap, d.armor)) / 1.7;
    v += Math.sqrt((mine * (d.hp / 2.5)) / theirs) / FOES.length;
  }
  return 0.0655 * Math.pow(v * d.men, 0.92);
}
/** What its missiles are worth: damage each second, how far they reach and how long they last. */
export function fire(d: UnitDef): number {
  if (!d.range || !d.ammo) return 0;
  const siege = d.cls === 'siege';
  let v = 0;
  for (const f of FOES) v += (d.mdmg * through(d.ap, f.armor)) / FOES.length;
  const lasts = Math.min(1.1, Math.pow((d.ammo * d.reload) / 250, 0.6)),
    reaches = Math.sqrt(d.range / (siege ? 210 : 110)),
    strays = Math.pow(3.4 / Math.max(1, d.scatter), 0.35),
    hits = siege ? 1.6 * Math.pow((d.blast ?? 2.7) / 2.7, 1.2) : 0.175;
  return hits * Math.pow((v * d.men) / d.reload, 0.92) * lasts * reaches * strays;
}
/** Strength on the scale of the common regiments: a Warband is 10, Heavy Infantry 28. */
export function rating(d: UnitDef): number {
  let m = melee(d);
  if (d.cls === 'cavalry') m *= 1 + 0.2 * (d.run / 11) + 0.004 * d.charge;
  else m *= Math.pow(d.run / 4.6, 0.3) * (1 + 0.0015 * (d.charge - 6));
  // Long pikes hold a front and are helpless anywhere else.
  if (d.reach >= 4) m *= 0.78;
  m *= 1 + 0.006 * d.vsCav * (d.cls === 'cavalry' ? 0.5 : 1);
  m *= 1 + 0.004 * (d.morale - 52) + 0.06 * (1 - d.tire);
  // Engine crews do not fight.
  if (d.cls === 'siege') m = 0;
  const gifts = (d.traits ?? []).reduce((n, t) => n + TRAIT_WORTH[t], 1);
  return (m + fire(d)) * gifts;
}
/** Production a regiment of this strength costs. */
export const priceOf = (d: UnitDef, power: number): number =>
  Math.round(2.35 * Math.pow(power, 1.06) * (d.cls === 'siege' ? 1.4 : d.cls === 'cavalry' ? 1.05 : 1));
export const upkeepOf = (power: number): number => Math.max(1, Math.round(power / 11));
