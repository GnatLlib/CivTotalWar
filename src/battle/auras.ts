import { TRAIT } from '../data/traits';
import { hasHorses } from './kinds';
import type { BattleSim } from './sim';
import { amok, has } from './traits';

/**
 * Twice a second: what the banners and traits of the regiments nearby do to each regiment. Effects of one sort do
 * not add up: of everything that heartens the strongest in range counts, and so it is with everything that
 * frightens. A regiment hidden in the woods still heartens friends, but enemies cannot see it and do not feel it.
 */
export function updateAuras(sim: BattleSim): void {
  const bearers = sim.units.filter(
    (b) =>
      b.state !== 'gone' &&
      (b.banner?.aura || has(b, 'dread') || has(b, 'inspire') || has(b, 'horsebane') || has(b, 'rampage')),
  );
  for (const u of sim.units) {
    let hope = 0,
      dread = 0,
      loss = 0,
      bane = 0;
    u.spooked = 0;
    for (const b of bearers) {
      const a = b.banner?.aura,
        d = sim.gap(u, b),
        near = (t: { range: number }): boolean => d <= t.range;
      if (b !== u && b.side === u.side && amok(b) && near(TRAIT.rampage))
        dread = Math.min(dread, TRAIT.rampage.morale);
      if (b.side !== u.side) {
        if (b.state !== 'ready' || b.hidden) continue;
        if (a && near(a)) dread = Math.min(dread, a.foes ?? 0);
        if (has(b, 'dread') && near(TRAIT.dread)) dread = Math.min(dread, TRAIT.dread.morale);
        if (has(b, 'horsebane') && near(TRAIT.horsebane) && hasHorses(u.def)) {
          bane = TRAIT.horsebane.morale;
          u.spooked = -TRAIT.horsebane.attack;
        }
      } else if (b.state === 'ready') {
        if (a && near(a)) hope = Math.max(hope, a.friends ?? 0);
        if (has(b, 'inspire') && near(TRAIT.inspire)) hope = Math.max(hope, TRAIT.inspire.morale);
      } else if (a && b !== u && near(a)) loss = Math.min(loss, a.fallen ?? 0);
    }
    // Brave men are still on frightened horses.
    u.aura = hope + Math.min(has(u, 'dauntless') ? 0 : dread, bane) + loss;
  }
}
