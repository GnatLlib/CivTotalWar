/** The one-shot effects. Each is drawn several times over, slightly differently, so repeats do not match. */

import { HALF_RATE, Take, between, choose, type Rand } from './dsp';

export type EffectName =
  'click' | 'horn' | 'clash' | 'arrow' | 'thud' | 'charge' | 'win' | 'lose' | 'coin' | 'march' | 'war';
/** `falter` stands in for a quiet `lose`: a short falling horn as one of your regiments breaks. */
export type TakeName = EffectName | 'falter';

export interface Effect {
  /** Loudness when played at volume 1. Every take peaks at 1 before this is applied. */
  level: number;
  /** How many versions to draw. */
  takes: number;
  /** How many may sound at once. */
  voices: number;
  /** Random playback speed, as a fraction either way. */
  bend: number;
  /** How much is sent to the echo. */
  echo: number;
  /** Random left-right placement, 0 to 1. */
  spread: number;
  /** Random delay in seconds. Battle events arrive on a fixed beat, which this hides. */
  scatter?: number;
  /** True for sounds of the field, which grow duller as well as quieter with distance. */
  far?: boolean;
  /** How much music dips while it plays, 0 to 1. */
  duck?: number;
  rate?: number;
  draw(r: Rand, i: number): Float32Array;
}

/** Edge on edge: a hard contact, then many unrelated tones that die quickly. */
function blade(t: Take, at: number, amp: number): void {
  const r = t.rand,
    base = between(r, 1250, 2300);
  t.noise(at, 0.035, amp * 0.9, { f: between(r, 3200, 5200), q: 0.6 });
  t.ring(at, between(r, 240, 380), 0.05, amp * 0.5);
  [1, 1.46, 2.07, 2.61, 3.3, 4.05].forEach((k, i) => {
    const f = base * k * between(r, 0.96, 1.04);
    t.ring(at, f, between(r, 0.12, 0.34) / (1 + i * 0.28), (amp * between(r, 0.2, 0.5)) / (1 + i * 0.35));
  });
}
/** Wood and hide with a metal boss. */
function shield(t: Take, at: number, amp: number): void {
  const r = t.rand;
  t.noise(at, 0.06, amp * 0.8, { f: 1100, q: 0.5, kind: 'low' });
  t.ring(at, between(r, 150, 230), 0.11, amp * 0.6);
  t.ring(at, between(r, 320, 480), 0.09, amp * 0.6);
  t.ring(at, between(r, 700, 1050), 0.05, amp * 0.35);
  t.ring(at, between(r, 1300, 1900), 0.16, amp * 0.1);
}
/** A blow that lands on armour, with the mail shaking after it. */
function armour(t: Take, at: number, amp: number): void {
  const r = t.rand;
  t.noise(at, 0.08, amp, { f: 620, q: 0.6 });
  t.ring(at, between(r, 120, 180), 0.09, amp * 0.45);
  for (let k = 0; k < 9; k++)
    t.ring(at + r() * 0.11, between(r, 3200, 6800), between(r, 0.02, 0.06), amp * between(r, 0.06, 0.16));
}
function hoof(t: Take, at: number, amp: number): void {
  const r = t.rand;
  t.ring(at, between(r, 95, 150), 0.08, amp * 0.42, 70);
  t.ring(at, between(r, 230, 340), 0.045, amp * 0.4);
  t.noise(at, between(r, 0.05, 0.09), amp * 1.9, { f: between(r, 320, 1100), q: 0.7 });
}
function drum(t: Take, at: number, amp: number): void {
  t.ring(at, 98, 0.75, amp, 58);
  t.ring(at, 163, 0.3, amp * 0.35, 120);
  t.noise(at, 0.09, amp * 0.5, { f: 420, kind: 'low' });
}

export const EFFECTS: Record<TakeName, Effect> = {
  click: {
    level: 0.16,
    takes: 3,
    voices: 2,
    bend: 0.04,
    echo: 0,
    spread: 0,
    draw: (r) =>
      new Take(0.09, r)
        .ring(0, between(r, 760, 860), 0.05, 1)
        .ring(0, between(r, 1750, 2050), 0.025, 0.45)
        .ring(0, 240, 0.04, 0.4)
        .noise(0, 0.008, 0.4, { f: 3000 })
        .done(),
  },
  coin: {
    level: 0.2,
    takes: 4,
    voices: 2,
    bend: 0.03,
    echo: 0.08,
    spread: 0.1,
    draw(r) {
      const t = new Take(0.6, r);
      let at = 0;
      for (let k = 0; k < 4; k++) {
        const f = between(r, 2500, 3500),
          a = 1 / (1 + k * 0.5);
        t.noise(at, 0.006, a * 0.4, { f: 5000 });
        [1, 1.58, 2.24, 2.92].forEach((m, i) =>
          t.ring(at, f * m, between(r, 0.18, 0.4) / (1 + i * 0.4), (a * 0.5) / (1 + i * 0.6)),
        );
        at += between(r, 0.045, 0.1);
      }
      return t.done();
    },
  },
  march: {
    level: 0.34,
    takes: 4,
    voices: 2,
    bend: 0.05,
    echo: 0.05,
    spread: 0.12,
    draw(r) {
      const t = new Take(1.05, r);
      for (let step = 0; step < 4; step++) {
        const a = [0.8, 1, 0.75, 0.55][step];
        for (let k = 0; k < 8; k++) {
          const at = step * 0.235 + r() * 0.045;
          t.noise(at, between(r, 0.05, 0.1), a * between(r, 0.9, 1.6), { f: between(r, 350, 1300), q: 0.6 });
          t.ring(at, between(r, 90, 150), 0.06, a * 0.2);
        }
        for (let k = 0; k < 5; k++)
          t.ring(step * 0.235 + 0.02 + r() * 0.09, between(r, 2600, 5200), 0.04, a * between(r, 0.03, 0.08));
      }
      return t.done();
    },
  },
  clash: {
    level: 0.3,
    takes: 16,
    voices: 7,
    bend: 0.12,
    echo: 0.05,
    spread: 0.75,
    scatter: 0.05,
    far: true,
    draw(r, i) {
      const t = new Take(0.5, r),
        kind = i % 4;
      if (kind === 0) {
        blade(t, 0, 1);
        // Steel often meets twice, or slides.
        if (r() < 0.6) blade(t, between(r, 0.05, 0.11), 0.4);
        else t.noise(0.02, 0.16, 0.3, { f: 2800, to: 5600, q: 2.5, attack: 0.03 });
      } else if (kind === 1) {
        shield(t, 0, 1);
        if (r() < 0.5) armour(t, between(r, 0.08, 0.15), 0.4);
      } else if (kind === 2) {
        armour(t, 0, 1);
        blade(t, between(r, 0, 0.04), 0.3);
      } else {
        shield(t, 0, 0.9);
        t.shout(
          between(r, 0, 0.06),
          between(r, 0.2, 0.36),
          between(r, 115, 175),
          0.5,
          choose(r, ['a', 'o', 'e']),
        );
      }
      return t.done();
    },
  },
  arrow: {
    level: 0.2,
    takes: 10,
    voices: 5,
    bend: 0.14,
    echo: 0.04,
    spread: 0.7,
    scatter: 0.05,
    far: true,
    draw(r) {
      const t = new Take(0.75, r),
        n = 1 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const at = k * between(r, 0.03, 0.09),
          a = 1 - k * 0.22,
          f = between(r, 105, 165);
        // The string and bow limbs, then the shaft passing.
        t.ring(at, f, 0.12, a * 0.5)
          .ring(at, f * 2.02, 0.08, a * 0.3)
          .ring(at, f * 3.1, 0.05, a * 0.2);
        t.noise(at, 0.02, a * 0.45, { f: 1900, q: 0.6 });
        t.noise(at + 0.01, between(r, 0.3, 0.5), a * 1.3, {
          f: between(r, 2600, 3600),
          to: between(r, 750, 1200),
          q: 2.2,
          attack: 0.05,
        });
      }
      return t.done();
    },
  },
  thud: {
    level: 0.62,
    takes: 5,
    voices: 4,
    bend: 0.1,
    echo: 0.12,
    spread: 0.5,
    far: true,
    draw(r) {
      const t = new Take(1, r);
      t.ring(0, between(r, 92, 116), 0.42, 0.7, between(r, 46, 54));
      t.ring(0, between(r, 190, 270), 0.2, 0.6, 150);
      t.noise(0, 0.32, 1.6, { f: 1100, to: 260, kind: 'low' });
      t.noise(0, 0.03, 0.5, { f: 1800, q: 0.6 });
      for (let k = 0; k < 22; k++) {
        const at = 0.04 + r() * r() * 0.7;
        t.noise(at, between(r, 0.02, 0.07), 0.6 * (1 - at), { f: between(r, 350, 2200), q: 1.4 });
      }
      return t.done();
    },
  },
  charge: {
    level: 0.5,
    takes: 5,
    voices: 3,
    bend: 0.07,
    echo: 0.06,
    spread: 0.45,
    far: true,
    draw(r) {
      const t = new Take(1.7, r);
      for (let horse = 0; horse < 6; horse++) {
        const stride = between(r, 0.36, 0.45);
        for (let at = r() * stride; at < 1.45; at += stride)
          // Three beats and a gap: a gallop.
          for (const [k, a] of [
            [0, 0.7],
            [0.23, 0.85],
            [0.44, 1],
          ]) {
            const when = at + k * stride + r() * 0.012;
            hoof(t, when, a * Math.min(1, 0.35 + when * 1.6) * Math.min(1, (1.65 - when) * 2));
          }
      }
      t.shout(between(r, 0.1, 0.4), 0.8, between(r, 140, 190), 0.35, 'a');
      return t.done();
    },
  },
  horn: {
    level: 0.22,
    takes: 3,
    voices: 1,
    bend: 0.012,
    echo: 0.35,
    spread: 0.15,
    duck: 0.4,
    rate: HALF_RATE,
    draw(r, i) {
      const t = new Take(2.3, r, HALF_RATE);
      // Three calls on the same two notes, a fifth apart.
      if (i === 0) t.brass(0, 0.6, 196, 0.8).brass(0.55, 1.5, 294, 1, 0.8);
      else if (i === 1) t.brass(0, 0.28, 196, 0.8).brass(0.3, 0.28, 196, 0.8).brass(0.6, 1.5, 294, 1, 0.8);
      else t.brass(0, 0.45, 294, 0.9, 0.7).brass(0.45, 0.3, 196, 0.7).brass(0.75, 1.4, 294, 1, 0.8);
      return t.done();
    },
  },
  war: {
    level: 0.32,
    takes: 2,
    voices: 1,
    bend: 0.012,
    echo: 0.35,
    spread: 0.1,
    duck: 0.6,
    rate: HALF_RATE,
    draw(r) {
      const t = new Take(3, r, HALF_RATE);
      drum(t, 0, 0.9);
      drum(t, 0.42, 0.55);
      drum(t, 0.63, 0.95);
      drum(t, 1.26, 0.8);
      t.brass(0.08, 2.4, 98, 0.8, 0.5).brass(0.12, 2.3, 147, 0.6, 0.6).brass(0.66, 1.7, 155.6, 0.4, 0.7, 147);
      return t.done();
    },
  },
  win: {
    level: 0.32,
    takes: 2,
    voices: 1,
    bend: 0,
    echo: 0.35,
    spread: 0,
    duck: 0.75,
    rate: HALF_RATE,
    draw(r) {
      const t = new Take(3.7, r, HALF_RATE),
        d = 146.83,
        a = 220,
        hi = d * 2;
      t.brass(0, 0.2, d, 0.8).brass(0.2, 0.2, d, 0.8).brass(0.4, 0.42, a, 0.9, 0.7);
      t.brass(0.8, 0.2, d, 0.8)
        .brass(1, 0.2, a, 0.8)
        .brass(1.2, 0.42, d * (5 / 3), 0.9, 0.8);
      t.brass(1.6, 1.9, hi, 0.8, 0.9).brass(1.6, 1.9, a, 0.7, 0.7).brass(1.62, 1.85, d, 0.6, 0.5);
      for (const [at, v] of [
        [0, 0.6],
        [0.4, 0.8],
        [0.8, 0.6],
        [1.2, 0.8],
        [1.6, 1],
        [1.8, 0.4],
        [2, 0.6],
      ])
        drum(t, at, v);
      return t.done();
    },
  },
  lose: {
    level: 0.25,
    takes: 2,
    voices: 1,
    bend: 0,
    echo: 0.45,
    spread: 0,
    duck: 0.75,
    rate: HALF_RATE,
    draw(r) {
      const t = new Take(4, r, HALF_RATE);
      t.brass(0, 0.75, 220, 0.8, 0.35).brass(0.7, 0.75, 196, 0.8, 0.32).brass(1.4, 0.75, 174.6, 0.8, 0.3);
      t.brass(2.1, 1.8, 146.8, 0.9, 0.28, 143).brass(2.1, 1.8, 73.4, 0.6, 0.25);
      for (const at of [0, 1.4, 2.1]) drum(t, at, 0.6);
      return t.done();
    },
  },
  falter: {
    level: 0.55,
    takes: 3,
    voices: 1,
    bend: 0.03,
    echo: 0.4,
    spread: 0.3,
    rate: HALF_RATE,
    draw: (r) =>
      new Take(1.7, r, HALF_RATE)
        .brass(0, 0.45, 174.6, 0.8, 0.3)
        .brass(0.42, 1.2, 146.8, 1, 0.3, between(r, 128, 138))
        .done(),
  },
};
