/**
 * Building blocks that draw sound into arrays. Everything the game plays is drawn once with these and then
 * played back as short recordings, which costs far less than running dozens of oscillators in a battle.
 * Nothing here needs a browser.
 */

export const RATE = 44100;
/** Dull, distant or low sounds lose nothing at half the rate and take half the time and memory. */
export const HALF_RATE = 22050;
export type Rand = () => number;

export const between = (r: Rand, a: number, b: number): number => a + (b - a) * r();
export const choose = <T>(r: Rand, a: readonly T[]): T =>
  a[Math.min(a.length - 1, Math.floor(r() * a.length))];
export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Two-pole filter (Simper's state variable form) that stays stable while its cutoff moves. */
export class Filter {
  low = 0;
  band = 0;
  high = 0;
  private s1 = 0;
  private s2 = 0;
  private g = 0;
  private k = 1;
  private a = 0;
  constructor(
    private readonly rate: number,
    f: number,
    q = 0.7,
  ) {
    this.tune(f, q);
  }
  tune(f: number, q = 1 / this.k): void {
    this.g = Math.tan((Math.PI * Math.min(f, this.rate * 0.45)) / this.rate);
    this.k = 1 / q;
    this.a = 1 / (1 + this.g * (this.g + this.k));
  }
  run(x: number): this {
    const v3 = x - this.s2,
      v1 = this.a * (this.s1 + this.g * v3),
      v2 = this.s2 + this.g * v1;
    this.s1 = 2 * v1 - this.s1;
    this.s2 = 2 * v2 - this.s2;
    this.low = v2;
    this.band = v1 * this.k;
    this.high = x - this.k * v1 - v2;
    return this;
  }
}

/** Sawtooth with its corners rounded, so that high notes do not whistle. */
export class Saw {
  constructor(private phase = 0) {}
  next(inc: number): number {
    this.phase += inc;
    if (this.phase >= 1) this.phase -= 1;
    const p = this.phase;
    let v = 2 * p - 1;
    if (p < inc) {
      const t = p / inc;
      v -= t + t - t * t - 1;
    } else if (p > 1 - inc) {
      const t = (p - 1) / inc;
      v -= t * t + t + t + 1;
    }
    return v;
  }
}

export interface NoiseShape {
  /** Filter frequency, and where it slides to. */
  f: number;
  to?: number;
  q?: number;
  kind?: 'low' | 'band' | 'high';
  attack?: number;
}
/** Vowel formants, for shouting. */
const VOWELS = { a: [730, 1150, 2600], o: [480, 880, 2450], e: [470, 1850, 2550] } as const;
export type Vowel = keyof typeof VOWELS;

/** A mono recording being drawn. With `loop`, whatever runs past the end wraps round to the start. */
export class Take {
  readonly data: Float32Array;
  constructor(
    seconds: number,
    readonly rand: Rand,
    readonly rate = RATE,
    private readonly loop = false,
  ) {
    this.data = new Float32Array(Math.round(seconds * rate));
  }
  private put(i: number, v: number): void {
    if (i < this.data.length) this.data[i] += v;
    else if (this.loop) this.data[i % this.data.length] += v;
  }

  /** A struck object: a sine that dies away over `decay` seconds, optionally sliding to `to`. */
  ring(at: number, f: number, decay: number, amp: number, to = f): this {
    const n0 = Math.round(at * this.rate),
      n = Math.round(decay * this.rate),
      fall = Math.exp(-6.9 / n);
    let e = amp,
      p = 0;
    for (let i = 0; i < n; i++) {
      this.put(n0 + i, Math.sin(p) * e);
      p += (2 * Math.PI * (to + (f - to) * Math.exp((-6 * i) / n))) / this.rate;
      e *= fall;
    }
    return this;
  }
  /** A burst of filtered noise that dies away over `len` seconds. */
  noise(at: number, len: number, amp: number, o: NoiseShape): this {
    const n0 = Math.round(at * this.rate),
      n = Math.round(len * this.rate),
      up = Math.max(1, (o.attack ?? 0.001) * this.rate),
      kind = o.kind ?? 'band',
      flt = new Filter(this.rate, o.f, o.q ?? 0.8);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      if (o.to && i % 32 === 0) flt.tune(o.f * (o.to / o.f) ** u);
      const e = Math.min(1, i / up) * Math.exp(-5.5 * u) * (1 - u);
      this.put(n0 + i, flt.run(this.rand() * 2 - 1)[kind] * e * amp);
    }
    return this;
  }
  /** Several horn players on one note. `bright` is how far the tone opens up, 0 to 1. */
  brass(at: number, len: number, f: number, amp: number, bright = 0.6, to = f): this {
    const n0 = Math.round(at * this.rate),
      n = Math.round(len * this.rate);
    for (let v = 0; v < 3; v++) {
      const late = Math.round(this.rand() * 0.025 * this.rate),
        off = 1 + (v - 1) * 0.0035 + (this.rand() - 0.5) * 0.002,
        saw = new Saw(this.rand()),
        flt = new Filter(this.rate, 400, 0.8),
        wob = between(this.rand, 4.4, 5.6);
      for (let i = 0; i < n; i++) {
        const t = i / this.rate,
          u = i / n,
          env = Math.min(1, t / 0.06) * (1 - 0.25 * Math.min(1, t / 0.4)) * Math.min(1, (1 - u) * 5);
        // The lips reach the note from slightly below, and the tone brightens with the breath.
        const scoop = 1 - 0.035 * Math.exp(-t / 0.03),
          pitch = f * (to / f) ** (u * u) * off * scoop * (1 + 0.004 * Math.sin(t * wob * 6.28) * u);
        if (i % 16 === 0) flt.tune(f * 1.2 + 2600 * bright * env * env);
        this.put(n0 + late + i, flt.run(saw.next(pitch / this.rate)).low * env * amp * 0.45);
      }
    }
    return this;
  }
  /** One man shouting. */
  shout(at: number, len: number, f: number, amp: number, vowel: Vowel = 'a'): this {
    const n0 = Math.round(at * this.rate),
      n = Math.round(len * this.rate),
      saw = new Saw(this.rand()),
      size = between(this.rand, 0.92, 1.12),
      form = VOWELS[vowel].map((x) => new Filter(this.rate, x * size, 6));
    let rough = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n,
        env = Math.min(1, u * 9) * (1 - u) ** 0.8;
      if (i % 64 === 0) rough = (this.rand() - 0.5) * 0.05;
      const pitch = f * (0.86 + 0.3 * Math.sin(Math.PI * Math.min(1, u * 1.5)) - 0.2 * u) * (1 + rough);
      const x = saw.next(pitch / this.rate) + (this.rand() - 0.5) * 0.7;
      const y = form[0].run(x).band + form[1].run(x).band * 0.7 + form[2].run(x).band * 0.35;
      this.put(n0 + i, y * env * amp);
    }
    return this;
  }
  /** Mix in another recording. */
  add(from: Float32Array, at: number, amp: number): this {
    const n0 = Math.round(at * this.rate);
    for (let i = 0; i < from.length; i++) this.put(n0 + i, from[i] * amp);
    return this;
  }
  /** Remove rumble, bring the peak to 1 and, unless it loops, fade the last few milliseconds. */
  done(): Float32Array {
    const d = this.data,
      hp = new Filter(this.rate, 28, 0.7);
    // A loop runs through the filter twice so that its end meets its start.
    if (this.loop) for (let i = 0; i < d.length; i++) hp.run(d[i]);
    let peak = 1e-9;
    for (let i = 0; i < d.length; i++) {
      d[i] = hp.run(d[i]).high;
      peak = Math.max(peak, Math.abs(d[i]));
    }
    const tail = this.loop ? 0 : Math.min(d.length, Math.round(0.008 * this.rate));
    for (let i = 0; i < d.length; i++) d[i] *= Math.min(1, (d.length - i) / (tail || 1)) / peak;
    return d;
  }
}
