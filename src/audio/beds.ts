/** Long seamless loops (the noise of battle, wind and sea), and birds. */

import { EFFECTS } from './effects';
import { Filter, HALF_RATE, Take, between, choose, type Rand } from './dsp';

export type BedName = 'roar' | 'steel' | 'wind' | 'waves';

/** Two channels drawn separately, which is what makes a loop sound wide. */
function stereo(seconds: number, r: Rand, fill: (t: Take, side: number) => void): Float32Array[] {
  return [0, 1].map((side) => {
    const t = new Take(seconds, r, HALF_RATE, true);
    fill(t, side);
    return t.done();
  });
}

/** A crowd of men shouting over a low rumble. */
function roar(r: Rand): Float32Array[] {
  return stereo(11, r, (t) => {
    for (let k = 0; k < 150; k++) {
      t.shout(
        r() * 11,
        between(r, 0.35, 1.5),
        between(r, 95, 235),
        between(r, 0.1, 0.5) ** 1.4,
        choose(r, ['a', 'a', 'o', 'e']),
      );
    }
    for (let k = 0; k < 26; k++) {
      t.noise(k * 0.425, 2.2, 0.35, { f: between(r, 240, 620), q: 0.7, attack: 0.7 });
    }
  });
}
/** Hundreds of blows, none of them close. */
function steel(r: Rand): Float32Array[] {
  const blows: Float32Array[] = [];
  for (let i = 0; i < 12; i++) {
    // Skip the takes with a shout in them: the roar covers that.
    const full = EFFECTS.clash.draw(r, [0, 1, 2][i % 3]);
    blows.push(full.filter((_, k) => k % 2 === 0));
  }
  return stereo(9, r, (t) => {
    for (let k = 0; k < 420; k++) {
      t.add(choose(r, blows), r() * 9, between(r, 0.12, 0.75) ** 2);
    }
  });
}
function wind(r: Rand): Float32Array[] {
  return stereo(19, r, (t, side) => {
    const body = new Filter(HALF_RATE, 300, 0.9),
      whistle = new Filter(HALF_RATE, 700, 3),
      n = t.data.length,
      over = Math.round(HALF_RATE * 1.5);
    // Whole numbers of gusts per loop, so that it joins up.
    const gust = (u: number): number =>
      0.68 +
      0.2 * Math.sin(6.2832 * (2 * u + side * 0.08)) +
      0.12 * Math.sin(6.2832 * (5 * u + 0.3 + side * 0.1));
    for (let i = 0; i < n + over; i++) {
      const g = gust((i % n) / n);
      if (i % 64 === 0) {
        body.tune(190 + 420 * g);
        whistle.tune(480 + 520 * g);
      }
      const x = r() * 2 - 1,
        // The extra stretch at the end fades out as the start fades in.
        join =
          i < over
            ? Math.sin((Math.PI / 2) * (i / over))
            : i >= n
              ? Math.cos((Math.PI / 2) * ((i - n) / over))
              : 1;
      t.data[i % n] += (body.run(x).low * g ** 1.4 + whistle.run(x).band * 0.12 * g ** 3) * join;
    }
  });
}
function waves(r: Rand): Float32Array[] {
  return stereo(26, r, (t, side) => {
    const starts = [0, 6.1, 13.4, 19.2];
    for (const [k, at] of starts.entries()) {
      const size = [1, 0.7, 0.9, 0.6][k];
      // A swell, the break, then water running back down the shingle.
      t.noise(at + side * 0.25, 6, size * 0.8, { f: 240, to: 520, kind: 'low', attack: 2.4 });
      t.noise(at + 1.9 + side * 0.2, 4.5, size, { f: 900, to: 380, q: 0.5, attack: 0.7 });
      t.noise(at + 3.2 + side * 0.15, 5, size * 0.12, { f: 2400, to: 3400, q: 0.6, attack: 1.2 });
    }
  });
}
export const BEDS: Record<BedName, (r: Rand) => Float32Array[]> = { roar, steel, wind, waves };

export const BIRDS = 9;
/** One bird calling: a warbler, a two-note caller or a trill, by take. */
export function bird(r: Rand, i: number): Float32Array {
  const t = new Take(1.9, r),
    rate = t.rate;
  const chirp = (at: number, len: number, f: number, to: number, amp: number): void => {
    const n0 = Math.round(at * rate),
      n = Math.round(len * rate);
    let p = 0;
    for (let k = 0; k < n && n0 + k < t.data.length; k++) {
      const u = k / n;
      p += (6.2832 * (f + (to - f) * u + 90 * Math.sin(u * 19))) / rate;
      t.data[n0 + k] += (Math.sin(p) + 0.08 * Math.sin(2 * p)) * Math.sin(Math.PI * u) ** 1.5 * amp;
    }
  };
  if (i % 3 === 0) {
    let at = 0;
    while (at < 1.4) {
      const f = between(r, 2700, 4100),
        len = between(r, 0.05, 0.16);
      chirp(at, len, f, f * between(r, 0.78, 1.25), between(r, 0.5, 1));
      at += len + between(r, 0.02, 0.12);
    }
  } else if (i % 3 === 1) {
    const f = between(r, 2100, 2700);
    for (let k = 0; k < 2 + Math.floor(r() * 2); k++) {
      chirp(k * 0.55, 0.16, f * 1.22, f * 1.2, 1);
      chirp(k * 0.55 + 0.2, 0.24, f, f * 0.98, 0.8);
    }
  } else {
    const f = between(r, 3200, 4400),
      gap = between(r, 0.055, 0.085);
    for (let k = 0; k * gap < 1.1; k++)
      chirp(k * gap, gap * 0.8, f, f * 0.88, Math.sin((Math.PI * (k * gap + 0.08)) / 1.25));
  }
  return t.done();
}
