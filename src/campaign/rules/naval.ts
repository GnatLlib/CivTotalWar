/**
 * Travel by sea. There are no ship units: any force standing on a water tile is aboard ships.
 * Which technology opens which water is `sail` in data/terrain.ts.
 */

import { TERRAIN } from '../../data/terrain';
import type { Army, GameState, Tile } from '../types';
import { atWar } from './diplomacy';
import { gridOf, tileFaction } from './state';

/** Movement per turn aboard ship, the same for every force. */
export const SEA_MP = 6;
/** What an army is worth when it attacks from its ships. The handicap itself is in encounter.ts. */
export const LANDING_STRENGTH = 0.82;

/** The technology needed to sail this terrain, or undefined on land. */
export const sailTech = (t: Tile): string | undefined => TERRAIN[t.t].sail;
export const isWater = (t: Tile): boolean => sailTech(t) !== undefined;
export const atSea = (s: GameState, a: Army): boolean => isWater(s.tiles[a.tile]);
/** Whether a faction's ships can enter this tile. False on land. */
export function canSail(s: GameState, f: number, tile: number): boolean {
  const need = sailTech(s.tiles[tile]);
  return need !== undefined && s.factions[f].techs.includes(need);
}

/** Every tile f could get to from here by land and sea, going by terrain alone. */
export function accessible(s: GameState, f: number, from: number): Uint8Array {
  const g = gridOf(s),
    seen = new Uint8Array(g.size),
    stack = [from];
  seen[from] = 1;
  while (stack.length)
    for (const n of g.neighbours[stack.pop()!]) {
      if (n < 0 || seen[n] || s.tiles[n].mountain || (isWater(s.tiles[n]) && !canSail(s, f, n))) continue;
      seen[n] = 1;
      stack.push(n);
    }
  return seen;
}

/**
 * True for a force at sea with no shore it may land on: every coast in these waters belongs to nations
 * it is at peace with. Closed borders do not apply to it, or it could never leave its ships.
 */
export function stranded(s: GameState, a: Army): boolean {
  if (!atSea(s, a)) return false;
  const g = gridOf(s),
    seen = new Uint8Array(g.size),
    stack = [a.tile];
  seen[a.tile] = 1;
  while (stack.length)
    for (const n of g.neighbours[stack.pop()!]) {
      if (n < 0 || seen[n] || s.tiles[n].mountain) continue;
      seen[n] = 1;
      if (isWater(s.tiles[n])) {
        if (canSail(s, a.owner, n)) stack.push(n);
        continue;
      }
      const o = tileFaction(s, n);
      if (o < 0 || o === a.owner || atWar(s, a.owner, o)) return false;
    }
  return true;
}
