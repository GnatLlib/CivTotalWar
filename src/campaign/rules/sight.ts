/** What a faction can see and has explored. */

import type { GameState } from '../types';
import { gridOf, tileFaction } from './state';

export function visibleTiles(s: GameState, f: number): Uint8Array {
  const v = new Uint8Array(s.tiles.length),
    g = gridOf(s);
  for (const c of s.cities) if (c.owner === f) for (const i of g.within(c.tile, 3)) v[i] = 1;
  s.tiles.forEach((t, i) => {
    if (t.owner && tileFaction(s, i) === f) v[i] = 1;
  });
  for (const a of s.armies)
    if (a.owner === f) {
      const r = (a.kind === 'scout' ? 3 : 2) + (s.tiles[a.tile].hill ? 1 : 0);
      for (const i of g.within(a.tile, r)) v[i] = 1;
    }
  return v;
}
export function refreshExplored(s: GameState): void {
  const v = visibleTiles(s, 0);
  for (let i = 0; i < v.length; i++) if (v[i]) s.explored[i] = 1;
}
