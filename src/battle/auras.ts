import type { BattleSim } from './sim';

/**
 * Twice a second: what the banners nearby do to each regiment's morale. Banners of one sort do not add up; the
 * strongest in range counts. A banner hidden in the woods still heartens friends, but enemies cannot see it.
 */
export function updateAuras(sim: BattleSim): void {
  const bearers = sim.units.filter((b) => b.banner?.aura && b.state !== 'gone');
  for (const u of sim.units) {
    let hope = 0,
      dread = 0,
      loss = 0;
    for (const b of bearers) {
      const a = b.banner!.aura!;
      if (sim.gap(u, b) > a.range) continue;
      if (b.side !== u.side) {
        if (b.state === 'ready' && !b.hidden) dread = Math.min(dread, a.foes ?? 0);
      } else if (b.state === 'ready') hope = Math.max(hope, a.friends ?? 0);
      else if (b !== u) loss = Math.min(loss, a.fallen ?? 0);
    }
    u.aura = hope + dread + loss;
  }
}
