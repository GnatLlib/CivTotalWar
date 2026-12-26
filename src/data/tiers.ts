/** What a regiment or a piece of equipment of each tier should be worth. The tests hold every nation to it. */

import type { Tier, UnitClass } from './unit-types';

type Band = [least: number, most: number];
const FOOT: Record<Tier, Band> = { 1: [8, 15], 2: [13, 21], 3: [18, 28], 4: [24, 35], 5: [30, 44] };
export const STRENGTH: Record<UnitClass, Record<Tier, Band>> = {
  infantry: FOOT,
  spear: FOOT,
  missile: { 1: [8, 14], 2: [11, 18], 3: [14, 23], 4: [18, 28], 5: [22, 34] },
  cavalry: { 1: [9, 17], 2: [14, 24], 3: [19, 31], 4: [25, 39], 5: [31, 48] },
  siege: { 1: [8, 14], 2: [9, 16], 3: [12, 20], 4: [16, 26], 5: [20, 34] },
};
/** Share of a regiment's strength one piece of equipment adds, on the regiment it suits best. */
export const GAIN: Record<Tier, Band> = {
  1: [0.03, 0.08],
  2: [0.05, 0.11],
  3: [0.07, 0.15],
  4: [0.1, 0.19],
  5: [0.13, 0.24],
};
