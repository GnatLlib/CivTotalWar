/**
 * Writes the music. Each mood is a mode, a pace, a harmony and a set of rhythms; `compose` turns one into a
 * piece that is new every time. Nothing here needs a browser.
 */

import type { Instrument } from './instruments';
import { choose, type Rand } from './dsp';

export type Scene = 'menu' | 'campaign' | 'battle';

export interface Note {
  /** Seconds from the start of the piece. */
  t: number;
  inst: Instrument;
  midi: number;
  dur: number;
  vel: number;
  /** Played only while the fighting is at least, or at most, this fierce (0 to 1). */
  min?: number;
  max?: number;
}
export interface Piece {
  mood: string;
  notes: Note[];
  length: number;
  /** Seconds of ambience alone before the next piece. */
  rest: number;
}
/** A drum stroke: beat, instrument, strength, and optionally how fierce the fighting must be. */
type Stroke = [beat: number, inst: Instrument, vel: number, min?: number];

export interface Mood {
  name: string;
  scene: Scene;
  /** MIDI note of the lowest tonic. */
  root: number;
  /** Semitones above the tonic. */
  scale: number[];
  bpm: number;
  /** Beats in a bar; 3.5 is the lilting 3+2+2 still danced in Greece. */
  beats: number;
  /** Phrases of four bars. */
  phrases: number;
  /** Scale degree under each bar of a phrase. */
  harmony: number[][];
  /** Lyre figures: beat, and steps above the bar's degree. */
  figures: [beat: number, step: number][][];
  /** Who carries the tune, and how many octaves above the root. */
  lead: Instrument;
  octave: number;
  /** Bar rhythms the tune is built from; each adds up to `beats`. */
  rhythms: number[][];
  drums?: Stroke[];
  rest: [number, number];
}

/** Named as today; the Greeks called the first of these Dorian and the second Phrygian. */
export const MODES = {
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  /** The Phrygian mode with a raised third, common round the eastern Mediterranean. */
  hijaz: [0, 1, 4, 5, 7, 8, 10],
};

const FOUR = [
  [1.5, 0.5, 1, 1],
  [2, 1, 1],
  [1, 1, 2],
  [1, 0.5, 0.5, 2],
  [3, 1],
  [1.5, 0.5, 2],
];
const THREE = [[2, 1], [1, 1, 1], [1.5, 0.5, 1], [1, 2], [3]];
const SEVEN = [
  [1.5, 1, 1],
  [1, 0.5, 1, 1],
  [1.5, 2],
  [0.5, 0.5, 0.5, 1, 1],
  [1.5, 1, 0.5, 0.5],
];
type Figure = [number, number][];
const ROLL_FOUR: Figure[] = [
  [
    [0, 0],
    [0.5, 4],
    [1, 7],
    [2, 9],
    [2.5, 7],
    [3, 4],
  ],
  [
    [0, 0],
    [1, 4],
    [1.5, 7],
    [2, 8],
    [3, 7],
  ],
  [
    [0, 0],
    [0.5, 4],
    [1.5, 7],
    [2, 4],
    [3, 9],
    [3.5, 7],
  ],
];
const ROLL_THREE: Figure[] = [
  [
    [0, 0],
    [1, 4],
    [2, 7],
  ],
  [
    [0, 0],
    [0.5, 4],
    [1, 7],
    [1.5, 9],
    [2, 7],
  ],
  [
    [0, 0],
    [1, 7],
    [1.5, 4],
    [2, 8],
  ],
];
const ROLL_SEVEN: Figure[] = [
  [
    [0, 0],
    [1, 4],
    [1.5, 7],
    [2.5, 4],
    [3, 7],
  ],
  [
    [0, 0],
    [0.5, 4],
    [1, 7],
    [1.5, 4],
    [2.5, 9],
  ],
];

export const MOODS: Mood[] = [
  {
    name: 'Harbour at dusk',
    scene: 'menu',
    root: 50,
    scale: MODES.dorian,
    bpm: 63,
    beats: 4,
    phrases: 6,
    harmony: [
      [0, 0, 6, 0],
      [0, 3, 6, 0],
      [2, 3, 6, 0],
    ],
    figures: ROLL_FOUR,
    lead: 'flute',
    octave: 1,
    rhythms: FOUR,
    rest: [5, 9],
  },
  {
    name: 'Old stones',
    scene: 'menu',
    root: 52,
    scale: MODES.phrygian,
    bpm: 66,
    beats: 3,
    phrases: 7,
    harmony: [
      [0, 0, 1, 0],
      [0, 6, 1, 0],
      [3, 2, 1, 0],
    ],
    figures: ROLL_THREE,
    lead: 'lyre',
    octave: 1,
    rhythms: THREE,
    rest: [5, 9],
  },
  {
    name: 'The coast road',
    scene: 'campaign',
    root: 45,
    scale: MODES.mixolydian,
    bpm: 92,
    beats: 3.5,
    phrases: 7,
    harmony: [
      [0, 0, 6, 0],
      [0, 3, 6, 0],
      [0, 4, 6, 0],
    ],
    figures: ROLL_SEVEN,
    lead: 'lyre',
    octave: 2,
    rhythms: SEVEN,
    drums: [
      [0, 'dum', 0.45],
      [1.5, 'tek', 0.4],
      [2.5, 'tek', 0.5],
      [3, 'shaker', 0.5],
    ],
    rest: [12, 24],
  },
  {
    name: 'Olive terraces',
    scene: 'campaign',
    root: 43,
    scale: MODES.lydian,
    bpm: 60,
    beats: 4,
    phrases: 5,
    harmony: [
      [0, 0, 1, 0],
      [0, 4, 1, 0],
    ],
    figures: ROLL_FOUR,
    lead: 'flute',
    octave: 2,
    rhythms: FOUR,
    rest: [14, 26],
  },
  {
    name: 'Long shadows',
    scene: 'campaign',
    root: 52,
    scale: MODES.phrygian,
    bpm: 58,
    beats: 4,
    phrases: 4,
    harmony: [
      [0, 1, 0, 0],
      [3, 2, 1, 0],
      [0, 6, 1, 0],
    ],
    figures: ROLL_FOUR,
    lead: 'lyre',
    octave: 1,
    rhythms: FOUR,
    rest: [14, 26],
  },
  {
    name: 'Fair wind',
    scene: 'campaign',
    root: 50,
    scale: MODES.dorian,
    bpm: 84,
    beats: 3,
    phrases: 7,
    harmony: [
      [0, 3, 6, 0],
      [0, 0, 6, 0],
      [2, 6, 4, 0],
    ],
    figures: ROLL_THREE,
    lead: 'reed',
    octave: 1,
    rhythms: THREE,
    drums: [
      [0, 'dum', 0.35],
      [1, 'tek', 0.25],
      [2, 'tek', 0.35],
    ],
    rest: [12, 24],
  },
  {
    name: 'Council fire',
    scene: 'campaign',
    root: 45,
    scale: MODES.aeolian,
    bpm: 56,
    beats: 4,
    phrases: 4,
    harmony: [
      [0, 0, 5, 0],
      [0, 3, 6, 0],
      [2, 6, 3, 0],
    ],
    figures: ROLL_FOUR,
    lead: 'flute',
    octave: 2,
    rhythms: FOUR,
    rest: [14, 26],
  },
  {
    name: 'Shield line',
    scene: 'battle',
    root: 38,
    scale: MODES.hijaz,
    bpm: 100,
    beats: 4,
    phrases: 10,
    harmony: [
      [0, 0, 1, 0],
      [0, 0, 6, 0],
      [0, 1, 6, 0],
    ],
    figures: [
      [
        [0, 0],
        [0.5, 7],
        [1, 4],
        [1.5, 7],
        [2, 0],
        [2.5, 7],
        [3, 5],
        [3.5, 4],
      ],
      [
        [0, 0],
        [0.5, 0],
        [1, 7],
        [1.5, 4],
        [2.5, 7],
        [3, 4],
      ],
    ],
    lead: 'reed',
    octave: 2,
    rhythms: [...FOUR, [0.5, 0.5, 1, 1, 1], [1, 0.5, 0.5, 0.5, 0.5, 1]],
    drums: [
      [0, 'war', 0.8],
      [1.5, 'war', 0.45, 0.3],
      [2, 'dum', 0.7],
      [3, 'dum', 0.6, 0.2],
      [3.5, 'dum', 0.45, 0.45],
      [1, 'tek', 0.5, 0.15],
      [2.5, 'tek', 0.45, 0.15],
      [0.5, 'shaker', 0.5, 0.4],
      [1.75, 'tek', 0.35, 0.55],
      [2.75, 'tek', 0.3, 0.55],
      [3.75, 'tek', 0.4, 0.55],
    ],
    rest: [1, 3],
  },
  {
    name: 'Dust',
    scene: 'battle',
    root: 40,
    scale: MODES.phrygian,
    bpm: 112,
    beats: 3.5,
    phrases: 11,
    harmony: [
      [0, 0, 1, 0],
      [0, 6, 1, 0],
      [0, 0, 6, 1],
    ],
    figures: [
      [
        [0, 0],
        [0.5, 7],
        [1, 4],
        [1.5, 0],
        [2, 7],
        [2.5, 5],
        [3, 4],
      ],
      [
        [0, 0],
        [1, 7],
        [1.5, 0],
        [2.5, 4],
        [3, 7],
      ],
    ],
    lead: 'reed',
    octave: 2,
    rhythms: SEVEN,
    drums: [
      [0, 'war', 0.8],
      [1.5, 'dum', 0.6],
      [2.5, 'dum', 0.65, 0.15],
      [1, 'tek', 0.45, 0.15],
      [2, 'tek', 0.4, 0.3],
      [3, 'tek', 0.5, 0.15],
      [0.5, 'shaker', 0.5, 0.45],
      [2.75, 'war', 0.4, 0.5],
      [3.25, 'tek', 0.35, 0.55],
    ],
    rest: [1, 3],
  },
];
export const moodsFor = (s: Scene): Mood[] => MOODS.filter((m) => m.scene === s);

/** MIDI note of a scale degree, which may run past the octave either way. */
export function pitch(m: Mood, degree: number): number {
  const n = m.scale.length,
    oct = Math.floor(degree / n);
  return m.root + 12 * oct + m.scale[degree - oct * n];
}

/** Lowest and highest degree the tune may touch, counted from the tonic it is written around. */
export const RANGE: [number, number] = [-2, 9];
const inRange = (d: number): number => Math.min(RANGE[1], Math.max(RANGE[0], d));

/**
 * The next step of a tune: mostly to a neighbour, sometimes a small leap, and after a leap usually back the
 * other way. On a strong beat it leans towards the root, third and fifth of the bar.
 */
export function nextDegree(from: number, lastStep: number, under: number, strong: boolean, r: Rand): number {
  const steps = [-4, -3, -2, -1, 0, 1, 2, 3, 4],
    base = [0.25, 0.4, 1.4, 4, 0.7, 4, 1.4, 0.5, 0.35];
  const w = steps.map((s, i) => {
    const to = from + s;
    if (to < RANGE[0] || to > RANGE[1]) return 0;
    let x = base[i];
    if (Math.abs(lastStep) > 2) x *= Math.sign(s) === -Math.sign(lastStep) && Math.abs(s) < 3 ? 3 : 0.15;
    if (strong) x *= [0, 2, 4].includes((((to - under) % 7) + 7) % 7) ? 3 : 0.6;
    // Drift home from the edges.
    return x * (1 - Math.abs(to - 3) / 14);
  });
  let x = r() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) if ((x -= w[i]) <= 0 && w[i] > 0) return from + steps[i];
  return from;
}

export interface TuneNote {
  /** Beats from the start of the phrase. */
  beat: number;
  len: number;
  degree: number;
}
interface Cell {
  rhythm: number[];
  degrees: number[];
}
function cell(rhythm: number[], start: number, under: number, r: Rand): Cell {
  const degrees: number[] = [];
  let d = start,
    step = 0,
    beat = 0;
  for (const [i, len] of rhythm.entries()) {
    if (i > 0) {
      const to = nextDegree(d, step, under, beat % 1 === 0 && len >= 1, r);
      step = to - d;
      d = to;
    }
    degrees.push(d);
    beat += len;
  }
  return { rhythm, degrees };
}
/**
 * Four bars of tune: an idea, its answer, the idea again moved with the harmony, and a close that is left
 * open or comes home to the tonic. Repeating the idea is what makes it sound like a tune.
 */
export function phrase(m: Mood, harmony: number[], idea: Cell, home: boolean, r: Rand): TuneNote[] {
  const near = (d: number, to: number): number => d + Math.sign(to - d);
  const last = (c: Cell): number => c.degrees[c.degrees.length - 1];
  const answer = cell(choose(r, m.rhythms), inRange(near(last(idea), 2)), harmony[1], r);
  const shift = [0, 0, -1, 1, 2][Math.floor(r() * 5)];
  const again: Cell = { rhythm: idea.rhythm, degrees: idea.degrees.map((d) => inRange(d + shift)) };
  const goal = home ? (last(again) > 4 ? 7 : 0) : 4,
    lead = home ? goal + 1 : goal + choose(r, [-1, 1]);
  const close: Cell = { rhythm: [1, m.beats - 1], degrees: [lead, goal] };
  const out: TuneNote[] = [];
  [idea, answer, again, close].forEach((c, bar) => {
    let beat = bar * m.beats;
    c.rhythm.forEach((len, i) => {
      out.push({ beat, len, degree: c.degrees[i] });
      beat += len;
    });
  });
  return out;
}

export function compose(m: Mood, r: Rand): Piece {
  const beat = 60 / m.bpm,
    bar = beat * m.beats,
    notes: Note[] = [],
    battle = m.scene === 'battle';
  const add = (
    t: number,
    inst: Instrument,
    midi: number,
    dur: number,
    vel: number,
    o: Partial<Note> = {},
  ): void => {
    // Nobody plays exactly on the beat, or exactly as hard twice.
    const loose = inst === 'drone' ? 0 : (r() - 0.5) * 0.018;
    notes.push({
      t: Math.max(0, t + loose),
      inst,
      midi,
      dur,
      vel: Math.min(1, vel * (0.9 + r() * 0.2)),
      ...o,
    });
  };
  const total = m.phrases * 4;
  // Two ideas per piece. The tune comes back to the first.
  const ideas = [0, 1].map((k) => cell(choose(r, m.rhythms), k ? 4 : choose(r, [0, 2, 4]), 0, r));
  const chords = [choose(r, m.harmony), choose(r, m.harmony)],
    figs = [choose(r, m.figures), choose(r, m.figures)];
  for (let ph = 0; ph < m.phrases; ph++) {
    const second = ph % 4 === 3,
      harmony = chords[second ? 1 : 0],
      closing = ph === m.phrases - 1,
      t0 = ph * 4 * bar;
    // The tune waits for the second phrase, then rests every third one.
    const sings = ph > 0 && !closing && ph % 3 !== 0;
    if (sings) {
      const home = ph % 3 === 2;
      for (const n of phrase(m, harmony, ideas[second ? 1 : 0], home, r)) {
        const midi = pitch(m, n.degree + 7 * m.octave),
          t = t0 + n.beat * beat,
          len = n.len * beat,
          vel = (n.beat % m.beats === 0 ? 0.85 : 0.68) + Math.sin((n.beat / (4 * m.beats)) * Math.PI) * 0.12;
        // A quick upper neighbour leaning into some of the long notes.
        if (n.len >= 1.5 && r() < 0.35) {
          add(t, m.lead, pitch(m, n.degree + 7 * m.octave + 1), 0.09, vel * 0.7, battle ? { min: 0.3 } : {});
          add(t + 0.085, m.lead, midi, len * 0.92 - 0.085, vel, battle ? { min: 0.3 } : {});
        } else add(t, m.lead, midi, len * 0.92, vel, battle ? { min: 0.3 } : {});
      }
    }
    for (let b = 0; b < 4; b++) {
      const at = t0 + b * bar,
        n = ph * 4 + b;
      if (closing && b >= 2) continue;
      const root = harmony[b],
        fig = figs[(ph + (b === 3 ? 1 : 0)) % 2];
      for (const [bt, step] of fig) {
        // Thin the first bars and leave room under the tune.
        if (bt > 0 && r() < (n < 2 ? 0.45 : sings && m.lead === 'lyre' ? 0.35 : 0.14)) continue;
        const o = battle ? { min: bt % 1 ? 0.25 : bt ? 0.08 : 0 } : {};
        const up = battle || m.root < 47 ? 7 : 0;
        add(at + bt * beat, 'lyre', pitch(m, root + step + up), 2.5, bt === 0 ? 0.62 : 0.42, o);
      }
      for (const [bt, inst, vel, min] of m.drums ?? []) {
        if (!battle && (n < 4 || (bt > 0 && r() < 0.2))) continue;
        // Before the lines meet, one slow drum.
        add(at + bt * beat, inst, 0, 0.5, vel, battle ? { min: min ?? (bt || b % 2 ? 0.1 : 0) } : {});
      }
      if (battle && r() < 0.16)
        add(at + beat, 'lyre', pitch(m, 14 + choose(r, [0, 2, 4])), 2.5, 0.5, { max: 0.1 });
    }
    // The drone holds the tonic and fifth, renewed every phrase and overlapping itself.
    const hold = Math.min(8.6, 4 * bar + 2.4);
    for (let t = t0; t < t0 + (closing ? 2 : 4) * bar - 1; t += hold - 2.4) {
      const low = m.root - (m.root >= 47 ? 12 : 0);
      add(t, 'drone', low, hold, 0.8);
      if (ph > 0) add(t, 'drone', low + 7, hold, 0.45);
    }
    if (closing) {
      const at = t0 + 2 * bar;
      [0, 4, 7, 9, 14].forEach((s, i) =>
        add(at + i * 0.13, 'lyre', pitch(m, s + (m.root < 47 ? 7 : 0)), 2.8, 0.6 - i * 0.05),
      );
    }
  }
  notes.sort((a, b) => a.t - b.t);
  return {
    mood: m.name,
    notes,
    length: (total - 2) * bar + 3.5,
    rest: m.rest[0] + (m.rest[1] - m.rest[0]) * r(),
  };
}
/** Anything but the mood just heard, as long as there is a choice. */
export function nextMood(s: Scene, last: string, r: Rand): Mood {
  const all = moodsFor(s),
    fresh = all.filter((m) => m.name !== last);
  return choose(r, fresh.length ? fresh : all);
}
