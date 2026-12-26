/** Score and military strength. */

import { TECH } from '../../data/techs';
import type { GameState } from '../types';
import { armyPower } from './armies';
import { citiesOf, armiesOf } from './state';

export function score(s: GameState, f: number): number {
  if (!s.factions[f].alive) return 0;
  let n = s.factions[f].techs.reduce((a, t) => a + TECH[t].tier * 4, 0);
  for (const c of citiesOf(s, f))
    n += 20 + c.pop * 6 + c.buildings.length * 4 + (c.capitalOf >= 0 && c.capitalOf !== f ? 40 : 0);
  for (const a of armiesOf(s, f)) n += armyPower(a) * 0.2;
  return Math.round(n);
}
export const militaryPower = (s: GameState, f: number): number =>
  armiesOf(s, f).reduce((n, a) => n + armyPower(a), 0) + citiesOf(s, f).length * 6;
