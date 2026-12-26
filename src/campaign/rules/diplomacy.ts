/** War, peace and relations between factions. */

import type { GameState, Relation } from '../types';
import { civOf, log } from './state';

const RAIDER_REL: Relation = { war: true, since: 0, opinion: -100, trade: false };
export function rel(s: GameState, a: number, b: number): Relation {
  if (a === s.raiders || b === s.raiders) return RAIDER_REL;
  const k = a < b ? `${a}-${b}` : `${b}-${a}`;
  return (s.rel[k] ??= { war: false, since: 1, opinion: 0, trade: false });
}
export const atWar = (s: GameState, a: number, b: number): boolean => a !== b && rel(s, a, b).war;

export function declareWar(s: GameState, a: number, b: number): void {
  const r = rel(s, a, b);
  if (r.war) return;
  Object.assign(r, { war: true, trade: false, since: s.turn, opinion: Math.min(r.opinion - 40, -30) });
  log(s, `${civOf(s, a).name} declares war on ${civOf(s, b).name}.`, 'war');
}
export function makePeace(s: GameState, a: number, b: number): void {
  const r = rel(s, a, b);
  Object.assign(r, { war: false, since: s.turn, opinion: Math.max(r.opinion, -10) });
  for (const arm of s.armies) if (arm.owner === a || arm.owner === b) arm.path = [];
  log(s, `${civOf(s, a).name} and ${civOf(s, b).name} make peace.`, 'good');
}
