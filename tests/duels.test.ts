import { describe, expect, it } from 'vitest';
import { rate } from './battle-kit';

describe('unit match-ups', () => {
  const table: [string, string, object, (w: number) => boolean][] = [
    ['swordsmen', 'warband', {}, (w) => w > 0.8],
    ['swordsmen', 'spearmen', {}, (w) => w > 0.8],
    ['spearmen', 'warband', {}, (w) => w > 0.5],
    ['heavy', 'swordsmen', {}, (w) => w > 0.8],
    ['horsemen', 'spearmen', {}, (w) => w < 0.2],
    ['cataphracts', 'pikemen', {}, (w) => w < 0.2],
    ['cataphracts', 'swordsmen', { behind: true }, (w) => w > 0.8],
    ['horsemen', 'warband', { behind: true }, (w) => w > 0.8],
    ['cataphracts', 'warband', {}, (w) => w > 0.8],
    ['pikemen', 'swordsmen', {}, (w) => w > 0.5],
    ['heavy', 'pikemen', { behind: true }, (w) => w > 0.8],
  ];
  for (const [a, b, o, ok] of table)
    it(`${a} v ${b} ${JSON.stringify(o)}`, () => {
      const r = rate(a, b, o);
      console.log(
        `DUEL ${a} v ${b} ${'behind' in o ? 'rear' : ''}: win ${r.w.toFixed(2)} in ${r.t}s, left ${r.l}`,
      );
      expect(ok(r.w)).toBe(true);
      expect(r.t).toBeGreaterThan(8);
    });
  it('horsemen catch and beat archers; archers bleed an advance', () => {
    const r = rate('horsemen', 'archers'),
      q = rate('warband', 'archers', { from: 95 });
    console.log(
      `DUEL horsemen v archers win ${r.w} left ${r.l} ${r.t}s; warband v archers win ${q.w} left ${q.l} ${q.t}s`,
    );
    expect(r.w).toBeGreaterThan(0.8);
    // Wounds count too: a man now takes several arrows to fall, so the volleys mostly wear the advance down.
    console.log(`DUEL warband lost the health of ${q.hurt.toFixed(1)} men to archers`);
    expect(q.hurt).toBeGreaterThan(4);
  });
});
