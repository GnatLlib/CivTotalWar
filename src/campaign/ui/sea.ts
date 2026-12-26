/** Words and icons for travel by sea. */

import { TECH } from '../../data/techs';
import { armyAt, atSea, atWar, canSail, isWater, sailTech, tileFaction } from '../rules';
import type { Army, GameState } from '../types';

export const shipIcon =
  '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 2h2v2.200c4 1.300 6 4.300 6 8.800h-6v2h9c-.6 4-3 6.500-6.500 6.500h-7C5 21.500 2.600 19 2 15h9v-2H5c0-4.500 2-7.500 6-8.800z" fill="currentColor"/></svg>';

/** What entering a water tile takes, for the tile panel. */
export function sailNote(s: GameState, tile: number): string {
  const need = sailTech(s.tiles[tile])!;
  return canSail(s, 0, tile)
    ? 'Costs 1 movement by ship. Boarding ships or landing takes the rest of the turn.'
    : `Your ships cannot sail here until you research ${TECH[need].name}.`;
}

/** Why the player's army has no route. `seen` is whether the player can see the tile now. */
export function noRoute(s: GameState, a: Army, dest: number, seen: boolean): string {
  const t = s.tiles[dest];
  if (!s.explored[dest]) return 'No way there.';
  if (t.mountain) return 'Nobody can cross mountains.';
  if (isWater(t)) {
    if (!canSail(s, a.owner, dest)) return `Needs ${TECH[sailTech(t)!].name} to sail there.`;
    const foe = seen ? armyAt(s, dest) : undefined;
    if (foe && atWar(s, a.owner, foe.owner)) return 'No battles are fought at sea. You can sail past them.';
  }
  const owner = tileFaction(s, dest);
  if (!isWater(t) && a.kind !== 'scout' && owner >= 0 && owner !== a.owner && !atWar(s, a.owner, owner))
    return 'Their borders are closed while you are at peace.';
  return 'No way there.';
}

/** How a route uses ships, or '' if it does not. Only speaks of tiles on the player's map. */
export function voyage(s: GameState, a: Army, path: number[]): string {
  const known = path.filter((t) => s.explored[t]);
  if (atSea(s, a)) return known.some((t) => !isWater(s.tiles[t])) ? 'Goes ashore' : '';
  if (!known.some((t) => isWater(s.tiles[t]))) return '';
  return isWater(s.tiles[path[path.length - 1]]) && s.explored[path[path.length - 1]]
    ? 'Boards ships'
    : 'Crosses by ship';
}
