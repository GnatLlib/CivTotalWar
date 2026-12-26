/** Lookups and small helpers over the game state. Everything else in rules/ builds on this. */

import { gridFor, type HexGrid } from '../../core/hex';
import { Rng } from '../../core/rng';
import { CIV } from '../../data/civs';
import type { Army, City, GameState, LogKind } from '../types';

export const gridOf = (s: GameState): HexGrid => gridFor(s.w, s.h);

/** Run fn with the state's RNG and store the advanced state back. */
export function withRng<T>(s: GameState, fn: (r: Rng) => T): T {
  const r = new Rng(s.rng);
  const v = fn(r);
  s.rng = r.state;
  return v;
}

export const cityAt = (s: GameState, tile: number): City | undefined => s.cities.find((c) => c.tile === tile);
export const cityById = (s: GameState, id: number): City | undefined => s.cities.find((c) => c.id === id);
export const armyById = (s: GameState, id: number): Army | undefined => s.armies.find((a) => a.id === id);
export const armyAt = (s: GameState, tile: number): Army | undefined =>
  s.armies.find((a) => a.tile === tile && a.kind === 'army');
export const civilianAt = (s: GameState, tile: number): Army | undefined =>
  s.armies.find((a) => a.tile === tile && a.kind !== 'army');
export const citiesOf = (s: GameState, f: number): City[] => s.cities.filter((c) => c.owner === f);
export const armiesOf = (s: GameState, f: number): Army[] => s.armies.filter((a) => a.owner === f);
export const tileFaction = (s: GameState, tile: number): number => {
  const id = s.tiles[tile].owner;
  return id ? (cityById(s, id)?.owner ?? -1) : -1;
};
export const civOf = (s: GameState, f: number) => CIV[s.factions[f].civ];

export function log(s: GameState, text: string, kind: LogKind = 'info', tile = -1): void {
  s.log.push({ turn: s.turn, text, kind, tile });
  if (s.log.length > 120) s.log.splice(0, s.log.length - 120);
}
