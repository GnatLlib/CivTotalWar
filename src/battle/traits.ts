/** What traits do in battle. The numbers, and what players are told, are in `data/traits.ts`. */

import { TRAIT, type Trait } from '../data/traits';
import type { BUnit } from './sim';

export const has = (u: BUnit, t: Trait): boolean => u.def.traits !== undefined && u.def.traits.includes(t);

/** Attack gained from frenzy and lost to horsebane. */
export const attackEdge = (u: BUnit): number =>
  (has(u, 'frenzy') ? TRAIT.frenzy.attack * 2 * (1 - u.alive / u.men0) : 0) - u.spooked;
/** Whether the regiment fights on whatever its morale. `lost` is the share of its men lost. */
export const standsFast = (u: BUnit, lost: number): boolean =>
  has(u, 'laststand') && lost < TRAIT.laststand.losses;
/** A broken regiment whose beasts have run amok. */
export const amok = (u: BUnit): boolean =>
  (u.state === 'routing' || u.state === 'shattered') && has(u, 'rampage');
/** Whether its men can loose without standing still. */
export const shootsMoving = (u: BUnit): boolean =>
  has(u, 'parthian') || (u.order.type === 'attack' && has(u, 'volley'));
/** Share of the usual distance at which an enemy notices the regiment in the woods. */
export const stealth = (u: BUnit): number => (has(u, 'woodsman') ? TRAIT.woodsman.spot : 1);
export const gateForce = (u: BUnit): number => (has(u, 'siegecraft') ? TRAIT.siegecraft.gate : 1);
