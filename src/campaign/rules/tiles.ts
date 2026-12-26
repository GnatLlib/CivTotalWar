/** Tile yields and improvements. */

import { TECH } from '../../data/techs';
import { IMPROVEMENT, RESOURCE, TERRAIN, type ImprovementId, type Yields } from '../../data/terrain';
import type { GameState, Tile } from '../types';
import { cityAt, tileFaction } from './state';

export const IMPROVE_COST = 35;
export const IMPROVE_TURNS = 3;

export function baseYields(t: Tile): Yields {
  if (t.mountain) return { food: 0, prod: 0, gold: 0 };
  const y = { ...TERRAIN[t.t].y };
  if (t.hill) y.prod += 1;
  if (t.forest) y.prod += 1;
  if (t.res) for (const [k, v] of Object.entries(RESOURCE[t.res].y)) y[k as keyof Yields] += v!;
  return y;
}
export function tileYields(s: GameState, tile: number): Yields {
  const t = s.tiles[tile],
    y = baseYields(t);
  if (t.imp && t.impTurns === 0) {
    for (const [k, v] of Object.entries(IMPROVEMENT[t.imp].y)) y[k as keyof Yields] += v!;
    const f = tileFaction(s, tile);
    if (f >= 0) {
      const techs = s.factions[f].techs;
      if (t.imp === 'mine' && techs.includes('iron')) y.prod += 1;
      if (techs.includes('guilds')) {
        if (y.food >= y.prod) y.food += 1;
        else y.prod += 1;
      }
    }
  }
  return y;
}
/** The one improvement that suits a tile, or null. */
export function improvementFor(t: Tile): ImprovementId | null {
  if (t.mountain || t.t === 'snow' || t.t === 'ocean') return null;
  switch (t.res) {
    case 'fish':
      return 'boats';
    case 'cattle':
    case 'horses':
      return 'pasture';
    case 'deer':
      return 'camp';
    case 'wine':
      return 'vineyard';
    case 'stone':
      return 'quarry';
    case 'iron':
    case 'gold':
      return 'mine';
    case 'wheat':
      return 'farm';
  }
  if (t.t === 'coast') return null;
  if (t.forest) return 'lumber';
  if (t.hill) return 'mine';
  return t.t === 'tundra' || t.t === 'desert' ? null : 'farm';
}
export function canImprove(
  s: GameState,
  f: number,
  tile: number,
): { ok: boolean; why: string; imp: ImprovementId | null } {
  const t = s.tiles[tile],
    imp = improvementFor(t);
  if (tileFaction(s, tile) !== f || cityAt(s, tile)) return { ok: false, why: '', imp };
  if (!imp || t.imp) return { ok: false, why: '', imp };
  const def = IMPROVEMENT[imp];
  if (!s.factions[f].techs.includes(def.tech)) return { ok: false, why: `Needs ${TECH[def.tech].name}`, imp };
  if (s.factions[f].gold < IMPROVE_COST) return { ok: false, why: `Needs ${IMPROVE_COST} gold`, imp };
  return { ok: true, why: '', imp };
}
export function improve(s: GameState, f: number, tile: number): boolean {
  const c = canImprove(s, f, tile);
  if (!c.ok) return false;
  s.factions[f].gold -= IMPROVE_COST;
  s.tiles[tile].imp = c.imp;
  s.tiles[tile].impTurns = IMPROVE_TURNS;
  return true;
}
