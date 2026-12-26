import { describe, expect, it, vi } from 'vitest';
import { GameAudio, audio } from '../src/audio';
import { BEDS, BIRDS, bird, type BedName } from '../src/audio/beds';
import { RATE, hz, type Rand } from '../src/audio/dsp';
import { EFFECTS, type TakeName } from '../src/audio/effects';
import { softClip } from '../src/audio/engine';
import { INSTRUMENTS, drawnAs, type Instrument } from '../src/audio/instruments';
import { MOODS, RANGE, compose, moodsFor, nextDegree, nextMood, pitch, type Scene } from '../src/audio/score';
import { EFFECTS_KEY, MUSIC_KEY, loadVolumes, loudness, type Store } from '../src/audio/settings';
import { Meter, Shuffle, VoicePool, type Voice } from '../src/audio/voices';
import { Rng } from '../src/core/rng';

const rand = (seed: number): Rand => {
  const r = new Rng(seed);
  return () => r.next();
};
const store = (init: Record<string, string> = {}): Store & { data: Record<string, string> } => ({
  data: init,
  getItem: (k) => init[k] ?? null,
  setItem: (k, v) => {
    init[k] = v;
  },
});
const peak = (d: Float32Array): number => d.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
const rms = (d: Float32Array): number => Math.sqrt(d.reduce((a, b) => a + b * b, 0) / d.length);
/** Strength of one frequency in a recording. */
function strength(d: Float32Array, rate: number, f: number): number {
  let re = 0,
    im = 0;
  for (let i = 0; i < d.length; i++) {
    const w = 0.5 - 0.5 * Math.cos((6.283185 * i) / d.length);
    re += d[i] * w * Math.cos((6.283185 * f * i) / rate);
    im += d[i] * w * Math.sin((6.283185 * f * i) / rate);
  }
  return Math.hypot(re, im);
}

describe('volume settings', () => {
  it('starts at half, and lets an old single volume cover music too', () => {
    expect(loadVolumes(store())).toEqual({ effects: 0.5, music: 0.5 });
    expect(loadVolumes(store({ [EFFECTS_KEY]: '0.8' }))).toEqual({ effects: 0.8, music: 0.8 });
    expect(loadVolumes(store({ [EFFECTS_KEY]: '0' }))).toEqual({ effects: 0, music: 0 });
    expect(loadVolumes(store({ [EFFECTS_KEY]: '0', [MUSIC_KEY]: '0.4' }))).toEqual({
      effects: 0,
      music: 0.4,
    });
  });
  it('survives nonsense and blocked storage', () => {
    expect(loadVolumes(store({ [EFFECTS_KEY]: 'loud', [MUSIC_KEY]: '7' }))).toEqual({
      effects: 0.5,
      music: 1,
    });
    const blocked: Store = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    const a = new GameAudio(blocked);
    a.setMusic(0.3);
    expect([a.volume, a.music]).toEqual([0.5, 0.3]);
  });
  it('keeps the two apart and saves both', () => {
    const s = store(),
      a = new GameAudio(s);
    a.setVolume(0.25);
    a.setMusic(0);
    expect(s.data).toEqual({ [EFFECTS_KEY]: '0.25', [MUSIC_KEY]: '0' });
    const b = new GameAudio(s);
    expect([b.volume, b.music]).toEqual([0.25, 0]);
  });
  it('maps the slider ends to silence and full', () => {
    expect([loudness(0), loudness(1)]).toEqual([0, 1]);
  });
});

it('does nothing, quietly, where there is no Web Audio', () => {
  const warn = vi.spyOn(console, 'warn'),
    error = vi.spyOn(console, 'error');
  audio.scene('battle');
  audio.play('clash');
  audio.unlock();
  audio.play('win', 0.5, 0);
  expect(audio.state).toBeNull();
  expect(warn).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
});

describe('voice limits', () => {
  const v = (name: string, vol: number, end = 1): Voice => ({ name, vol, end });
  it('caps each kind, and all kinds together', () => {
    const p = new VoicePool<Voice>(3);
    for (const x of [v('clash', 0.5), v('clash', 0.6)]) {
      expect(p.admit(x.name, x.vol, 2, 0)).toBeNull();
      p.add(x);
    }
    expect(p.admit('clash', 0.4, 2, 0)).toBe('drop');
    expect(p.admit('arrow', 0.1, 2, 0)).toBeNull();
    p.add(v('arrow', 0.1));
    expect(p.admit('horn', 1, 1, 0)).toBe(p.live[2]);
    expect(p.admit('thud', 0.05, 2, 0)).toBe('drop');
  });
  it('gives way to louder sounds and forgets finished ones', () => {
    const p = new VoicePool<Voice>(9),
      quiet = v('clash', 0.2);
    p.add(v('clash', 0.7));
    p.add(quiet);
    expect(p.admit('clash', 0.9, 2, 0.5)).toBe(quiet);
    expect(p.admit('clash', 0.1, 2, 1.5)).toBeNull();
    expect(p.live).toHaveLength(0);
  });
  it('never repeats a take within half the set', () => {
    const s = new Shuffle(8),
      r = rand(3),
      seen = Array.from({ length: 200 }, () => s.next(r));
    for (let i = 0; i < seen.length; i++) expect(seen.slice(Math.max(0, i - 4), i)).not.toContain(seen[i]);
    expect(new Set(seen).size).toBe(8);
    const one = new Shuffle(1);
    expect([one.next(r), one.next(r)]).toEqual([0, 0]);
  });
});

describe('battle noise', () => {
  const run = (perSecond: number, vol: number, seconds = 10): Meter => {
    const m = new Meter(1.5, 9);
    for (let i = 0; i < perSecond * seconds; i++) m.add(vol, i / perSecond);
    return m;
  };
  it('rises with how much fighting there is and how near it is', () => {
    const at = 10,
      far = run(20, 0.05).level(at),
      few = run(3, 0.8).level(at),
      many = run(30, 0.8).level(at);
    expect(far).toBeLessThan(few);
    expect(few).toBeLessThan(many);
    expect(many).toBeGreaterThan(0.85);
    expect(many).toBeLessThanOrEqual(1);
  });
  it('dies away when the fighting stops', () => {
    const m = run(30, 0.8);
    expect(m.level(20)).toBeLessThan(0.02);
    expect(new Meter(1, 1).level(5)).toBe(0);
  });
});

describe('music', () => {
  const scenes: Scene[] = ['menu', 'campaign', 'battle'];
  it('has moods for every scene and does not play one twice running', () => {
    const r = rand(1);
    for (const s of scenes) {
      expect(moodsFor(s).length).toBeGreaterThan(1);
      let last = '';
      for (let i = 0; i < 40; i++) {
        const m = nextMood(s, last, r);
        expect(m.scene).toBe(s);
        expect(m.name).not.toBe(last);
        last = m.name;
      }
    }
  });
  it.each(MOODS.map((m) => [m.name, m] as const))('%s: rhythms fill the bar', (_, m) => {
    for (const r of m.rhythms) expect(r.reduce((a, b) => a + b, 0)).toBe(m.beats);
    for (const f of m.figures) for (const [beat] of f) expect(beat).toBeLessThan(m.beats);
    for (const [beat] of m.drums ?? []) expect(beat).toBeLessThan(m.beats);
  });
  it.each(MOODS.map((m) => [m.name, m] as const))('%s: pieces stay in the mode and in reach', (_, m) => {
    for (let seed = 1; seed <= 15; seed++) {
      const p = compose(m, rand(seed));
      expect(p.length).toBeGreaterThan(50);
      expect(p.length).toBeLessThan(150);
      let last = -1;
      for (const n of p.notes) {
        expect(n.t).toBeGreaterThanOrEqual(last);
        last = n.t;
        expect(n.vel).toBeGreaterThan(0);
        expect(n.vel).toBeLessThanOrEqual(1);
        if (INSTRUMENTS[n.inst].takes) continue;
        expect(m.scale).toContain((((n.midi - m.root) % 12) + 12) % 12);
        expect(n.midi).toBeGreaterThan(25);
        expect(n.midi).toBeLessThan(90);
      }
      expect(last).toBeLessThan(p.length);
      // A wind player has one breath: the tune never overlaps itself.
      if (m.lead !== 'lyre') {
        const tune = p.notes.filter((n) => n.inst === m.lead);
        expect(tune.length).toBeGreaterThan(15);
        for (let i = 1; i < tune.length; i++)
          expect(tune[i].t).toBeGreaterThan(tune[i - 1].t + tune[i - 1].dur - 0.05);
      }
    }
  });
  it('writes something new each time', () => {
    const a = compose(MOODS[0], rand(1)).notes.map((n) => n.midi),
      b = compose(MOODS[0], rand(2)).notes.map((n) => n.midi);
    expect(a).not.toEqual(b);
  });
  it('moves mostly by step, turns back after a leap, and stays in range', () => {
    const r = rand(9);
    let d = 3,
      step = 0,
      steps = 0,
      back = 0,
      leaps = 0;
    for (let i = 0; i < 4000; i++) {
      const to = nextDegree(d, step, 0, i % 2 === 0, r);
      expect(to).toBeGreaterThanOrEqual(RANGE[0]);
      expect(to).toBeLessThanOrEqual(RANGE[1]);
      if (Math.abs(to - d) <= 1) steps++;
      if (Math.abs(step) > 2) {
        leaps++;
        if (Math.sign(to - d) === -Math.sign(step)) back++;
      }
      step = to - d;
      d = to;
    }
    expect(steps / 4000).toBeGreaterThan(0.6);
    expect(back / leaps).toBeGreaterThan(0.7);
  });
  it('plays only sparse music before the lines meet, and more as the fighting grows', () => {
    for (const m of moodsFor('battle')) {
      const notes = compose(m, rand(4)).notes,
        heard = (heat: number): number =>
          notes.filter((n) => heat >= (n.min ?? 0) && heat <= (n.max ?? 1)).length;
      expect(heard(0)).toBeLessThan(heard(0.3) / 2);
      expect(heard(0.3)).toBeLessThan(heard(0.8));
    }
  });
  it('spells the scale across octaves', () => {
    const m = MOODS[0];
    expect([pitch(m, 0), pitch(m, 7), pitch(m, -1), pitch(m, 9)]).toEqual([50, 62, 48, 65]);
  });
});

describe('recordings', () => {
  const clean = (d: Float32Array): void => {
    expect(d.every(Number.isFinite)).toBe(true);
    expect(peak(d)).toBeCloseTo(1, 1);
    expect(rms(d)).toBeGreaterThan(0.01);
    expect(Math.abs(d.reduce((a, b) => a + b, 0) / d.length)).toBeLessThan(0.02);
  };
  it.each(Object.keys(EFFECTS) as TakeName[])('%s is clean and ends without a click', (n) => {
    const takes = Array.from({ length: EFFECTS[n].takes }, (_, i) => EFFECTS[n].draw(rand(i + 1), i));
    for (const d of takes) {
      clean(d);
      expect(peak(d.subarray(d.length - 20))).toBeLessThan(0.02);
    }
    for (let i = 1; i < takes.length; i++) expect(takes[i]).not.toEqual(takes[i - 1]);
  });
  it.each(Object.keys(INSTRUMENTS) as Instrument[])('%s is clean', (n) =>
    clean(INSTRUMENTS[n].draw(rand(2), 57)),
  );
  it.each(['lyre', 'flute', 'reed', 'drone'] as Instrument[])('%s is in tune', (n) => {
    const s = INSTRUMENTS[n];
    for (const midi of n === 'drone' ? [36, 45] : [48, 60, 72, 84]) {
      const d = s.draw(rand(5), midi).subarray(Math.round(0.4 * s.rate), Math.round(2.6 * s.rate));
      let best = 0,
        at = 0;
      for (let cents = -40; cents <= 40; cents += 2) {
        const x = strength(d, s.rate, hz(midi) * 2 ** (cents / 1200));
        if (x > best) [best, at] = [x, cents];
      }
      expect(Math.abs(at), `${n} ${midi} is ${at} cents out`).toBeLessThanOrEqual(8);
    }
  });
  it('draws every pitch within a tone and a half of a sample', () => {
    for (let m = 30; m < 90; m++) expect(Math.abs(drawnAs(m) - m)).toBeLessThanOrEqual(1.5);
  });
  it.each(Object.keys(BEDS) as BedName[])('%s loops without a seam or a hole', (n) => {
    const sides = BEDS[n](rand(3));
    expect(sides).toHaveLength(2);
    for (const d of sides) {
      clean(d);
      let jump = 0;
      for (let i = 1; i < d.length; i++) jump = Math.max(jump, Math.abs(d[i] - d[i - 1]));
      expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThanOrEqual(jump);
      const half = RATE / 4;
      const parts = Array.from({ length: Math.floor(d.length / half) }, (_, i) =>
        rms(d.subarray(i * half, (i + 1) * half)),
      );
      // Waves are meant to come and go; the rest should keep going.
      if (n !== 'waves') expect(Math.min(...parts)).toBeGreaterThan(rms(d) * 0.3);
    }
  });
  it('has birds', () => {
    for (let i = 0; i < BIRDS; i++) clean(bird(rand(i + 1), i));
  });
});

it('rounds off peaks without changing normal levels', () => {
  expect(softClip(0.5)).toBe(0.5);
  expect(softClip(-0.7)).toBe(-0.7);
  for (let x = 0; x < 4; x += 0.01) {
    expect(softClip(x + 0.01)).toBeGreaterThanOrEqual(softClip(x));
    expect(softClip(x)).toBeLessThan(1);
  }
});
