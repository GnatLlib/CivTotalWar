import { describe, expect, it } from 'vitest';
import { BANNERS, GEAR } from '../src/data/gear';
import { UNITS } from '../src/data/units';
import { carry, mean, type Fighter } from './gear-kit';

const nameOf = (id: string): string => [...GEAR, ...BANNERS].find((g) => g.id === id)!.name;

describe('riders, archers and special weapons', () => {
  for (const [id, type] of [
    ['lances', 'horsemen'],
    ['barding', 'horsemen'],
    ['chargers', 'cataphracts'],
    ['barbs', 'archers'],
    ['ancestral', 'archers'],
  ])
    it(`${nameOf(id)} win among equal ${UNITS[type].name}`, { timeout: 30000 }, () => {
      expect(mean({ type, ...carry(id) }, { type })).toBeGreaterThan(0.1);
    });

  for (const [id, type] of [
    ['hammers', 'warband'],
    ['boarspears', 'spearmen'],
    ['bodkins', 'archers'],
  ])
    it(`${nameOf(id)} lose among equal ${UNITS[type].name}`, { timeout: 30000 }, () => {
      expect(mean({ type, ...carry(id) }, { type })).toBeLessThan(-0.1);
    });

  // Experience makes these fights close enough to show a difference.
  const against: [string, Fighter, string][] = [
    ['boarspears', { type: 'spearmen', xp: 1 }, 'cataphracts'],
    ['hammers', { type: 'swordsmen', xp: 8 }, 'heavy'],
    ['bodkins', { type: 'archers', xp: 9 }, 'heavy'],
  ];
  for (const [id, who, foe] of against)
    it(`${nameOf(id)} help ${UNITS[who.type].name} against ${UNITS[foe].name}`, { timeout: 30000 }, () => {
      expect(mean({ ...who, ...carry(id) }, { type: foe })).toBeGreaterThan(mean(who, { type: foe }));
    });
});
