/** The band: lyre, double pipe, flute, drone and hand drums, each drawn a note at a time. */

import { Filter, HALF_RATE, RATE, Saw, Take, hz, type Rand } from './dsp';

export type Instrument = 'lyre' | 'flute' | 'reed' | 'drone' | 'dum' | 'tek' | 'war' | 'shaker';

export interface Sound {
  /** Loudness in the mix. */
  level: number;
  /** -1 left, 1 right. */
  pan: number;
  echo: number;
  rate: number;
  /** Seconds to fade in and out. Without it the note rings until it dies by itself. */
  hold?: [number, number];
  /** Drums ignore pitch and have several takes instead. */
  takes?: number;
  draw(r: Rand, midi: number): Float32Array;
}
/** Notes are drawn every three semitones and shifted to the ones between. */
export const drawnAs = (midi: number): number => Math.round(midi / 3) * 3;

/** Plucked string (Karplus-Strong): a burst of noise going round a delay one wave long. */
function lyre(r: Rand, midi: number): Float32Array {
  const f = hz(midi),
    n = Math.round(2.8 * RATE),
    out = new Float32Array(n),
    blend = 0.32,
    // The filter in the loop delays by `blend` samples, and an all-pass makes up the fraction.
    wave = RATE / f - blend,
    len = Math.floor(wave - 0.3),
    frac = wave - len,
    ap = (1 - frac) / (1 + frac),
    keep = 10 ** (-3 / (f * Math.min(4.5, 2.6 * (220 / f) ** 0.45))),
    line = new Float32Array(len),
    soft = new Filter(RATE, 2400 + f * 2, 0.6),
    pluck = Math.max(1, Math.round(len * 0.21));
  const raw = Array.from({ length: len }, () => soft.run(r() * 2 - 1).low);
  // Plucking a fifth of the way along the string thins out every fifth overtone.
  for (let i = 0; i < len; i++) line[i] = raw[i] - raw[(i + len - pluck) % len];
  let was = 0,
    x1 = 0,
    y1 = 0;
  const bowl = new Filter(RATE, 290, 1.2);
  for (let i = 0, p = 0; i < n; i++, p = (p + 1) % len) {
    const x = line[p],
      y = keep * ((1 - blend) * x + blend * was);
    was = x;
    const z = ap * (y - y1) + x1;
    x1 = y;
    y1 = z;
    line[p] = z;
    out[i] = x + bowl.run(x).band * 0.5;
  }
  const t = new Take(2.8, r).add(out, 0, 1);
  // Round off the first instant of the pluck, which would otherwise stand far above the note itself.
  return t
    .noise(0, 0.012, 0.12, { f: 1800 })
    .done()
    .map((x) => Math.tanh(2 * x) / Math.tanh(2));
}
function flute(r: Rand, midi: number): Float32Array {
  const f = hz(midi),
    t = new Take(4.2, r),
    d = t.data,
    air = new Filter(RATE, f, 5),
    wide = new Filter(RATE, Math.min(f * 3, 5000), 0.7);
  let p = 0;
  for (let i = 0; i < d.length; i++) {
    const s = i / RATE,
      deep = Math.min(1, Math.max(0, s - 0.25) / 0.7),
      vib = Math.sin(s * 6.28 * 4.9 + Math.sin(s * 1.7) * 0.8);
    p += (6.2832 * f * (1 - 0.018 * Math.exp(-s / 0.035)) * (1 + 0.0045 * deep * vib)) / RATE;
    const x = r() * 2 - 1,
      chiff = 1 + 2.5 * Math.exp(-s / 0.04);
    d[i] =
      (Math.sin(p) + 0.26 * Math.sin(2 * p) + 0.09 * Math.sin(3 * p) + 0.03 * Math.sin(4 * p)) *
        (1 + 0.09 * deep * vib) +
      (air.run(x).band * 0.5 + wide.run(x).band * 0.07) * chiff;
  }
  return t.done();
}
/** The aulos: a pair of reed pipes, never quite in tune with each other. */
function reed(r: Rand, midi: number): Float32Array {
  const f = hz(midi),
    t = new Take(4.2, r),
    d = t.data;
  for (const off of [1, 1.0028]) {
    const saw = new Saw(r()),
      nose = new Filter(RATE, 980, 1.1),
      bite = new Filter(RATE, 2100, 1.6),
      top = new Filter(RATE, 3000, 0.7);
    for (let i = 0; i < d.length; i++) {
      const s = i / RATE,
        deep = Math.min(1, s / 0.9),
        pitch =
          f * off * (1 - 0.03 * Math.exp(-s / 0.03)) * (1 + 0.004 * deep * Math.sin(s * 6.28 * 5.4 * off));
      const x = saw.next(pitch / RATE) + (r() - 0.5) * 0.04;
      d[i] += top.run(nose.run(x).band + bite.run(x).band * 0.35 + x * 0.12).low;
    }
  }
  return t.done();
}
/** Low strings, slowly shifting against each other. */
function drone(r: Rand, midi: number): Float32Array {
  const f = hz(midi),
    t = new Take(9, r, HALF_RATE),
    d = t.data;
  for (const off of [0.9975, 1, 1.0022]) {
    const saw = new Saw(r()),
      flt = new Filter(HALF_RATE, 400, 0.7),
      slow = 0.15 + r() * 0.2,
      at = r() * 6.28;
    let p = 0;
    for (let i = 0; i < d.length; i++) {
      const s = i / HALF_RATE;
      if (i % 64 === 0) flt.tune(f * 2.6 + 170 + 130 * Math.sin(s * slow * 6.28 + at));
      p += (6.2832 * f * off) / HALF_RATE;
      d[i] += flt.run(saw.next((f * off) / HALF_RATE)).low + 0.35 * Math.sin(p);
    }
  }
  return t.done();
}

export const INSTRUMENTS: Record<Instrument, Sound> = {
  lyre: { level: 0.28, pan: -0.22, echo: 0.3, rate: RATE, draw: lyre },
  flute: { level: 0.1, pan: 0.25, echo: 0.5, rate: RATE, hold: [0.05, 0.16], draw: flute },
  reed: { level: 0.13, pan: 0.3, echo: 0.45, rate: RATE, hold: [0.03, 0.09], draw: reed },
  drone: { level: 0.08, pan: 0, echo: 0.2, rate: HALF_RATE, hold: [2.2, 2.6], draw: drone },
  dum: {
    level: 0.3,
    pan: 0.08,
    echo: 0.2,
    rate: RATE,
    takes: 3,
    draw: (r) =>
      new Take(0.7, r)
        .ring(0, 104 + r() * 6, 0.55, 1, 78)
        .ring(0, 176, 0.2, 0.35, 150)
        .noise(0, 0.05, 0.35, { f: 700, kind: 'low' })
        .done(),
  },
  tek: {
    level: 0.12,
    pan: 0.14,
    echo: 0.22,
    rate: RATE,
    takes: 4,
    draw: (r) =>
      new Take(0.25, r)
        .ring(0, 330 + r() * 40, 0.1, 0.8)
        .ring(0, 610 + r() * 60, 0.07, 0.5)
        .noise(0, 0.05, 0.8, { f: 1700, q: 0.8 })
        .done(),
  },
  war: {
    level: 0.32,
    pan: -0.05,
    echo: 0.3,
    rate: HALF_RATE,
    takes: 3,
    draw: (r) =>
      new Take(1.2, r, HALF_RATE)
        .ring(0, 82 + r() * 5, 1, 1, 52)
        .ring(0, 131, 0.35, 0.4, 98)
        .noise(0, 0.12, 0.6, { f: 320, kind: 'low' })
        .done(),
  },
  shaker: {
    level: 0.05,
    pan: -0.35,
    echo: 0.15,
    rate: RATE,
    takes: 4,
    draw: (r) => new Take(0.16, r).noise(0, 0.13, 1, { f: 6200, q: 1, attack: 0.02 }).done(),
  },
};
