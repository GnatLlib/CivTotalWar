/** Draws any recording by name. Runs in the worker, or on the page where there is none. */

import { BEDS, bird, type BedName } from './beds';
import { HALF_RATE, RATE, type Rand } from './dsp';
import { EFFECTS, type TakeName } from './effects';
import { INSTRUMENTS, type Instrument } from './instruments';

/** 'fx/clash/3', 'note/lyre/57', 'bird/2' or 'bed/wind'. */
export type Key = string;
export interface Recording {
  key: Key;
  rate: number;
  channels: Float32Array[];
}

export function draw(key: Key, r: Rand): Recording {
  const [kind, name, n] = key.split('/');
  if (kind === 'fx') {
    const e = EFFECTS[name as TakeName];
    return { key, rate: e.rate ?? RATE, channels: [e.draw(r, Number(n))] };
  }
  if (kind === 'note') {
    const s = INSTRUMENTS[name as Instrument];
    return { key, rate: s.rate, channels: [s.draw(r, Number(n))] };
  }
  if (kind === 'bird') return { key, rate: RATE, channels: [bird(r, Number(name))] };
  return { key, rate: HALF_RATE, channels: BEDS[name as BedName](r) };
}
