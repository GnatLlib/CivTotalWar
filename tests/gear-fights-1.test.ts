import { describe, expect, it } from 'vitest';
import { BANNERS, GEAR } from '../src/data/gear';
import { UNITS } from '../src/data/units';
import { carry, mean } from './gear-kit';

// Promises made in the descriptions, held against battles between otherwise equal regiments.
const nameOf = (id: string): string => [...GEAR, ...BANNERS].find((g) => g.id === id)!.name;

describe('among equals, upgrades win where they say they do', () => {
  for (const [id, type] of [
    ['axes', 'swordsmen'],
    ['hammers', 'heavy'],
    ['shields', 'spearmen'],
    ['mail', 'swordsmen'],
    ['crimson', 'swordsmen'],
    ['pilgrim', 'pikemen'],
  ])
    it(`${nameOf(id)}, ${UNITS[type].name}`, { timeout: 30000 }, () => {
      expect(mean({ type, ...carry(id) }, { type })).toBeGreaterThan(0.1);
    });
});
