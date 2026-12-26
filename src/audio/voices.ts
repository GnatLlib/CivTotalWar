/** Decides which effects are heard, and how fierce the fighting sounds. Nothing here needs a browser. */

import type { Rand } from './dsp';

export interface Voice {
  name: string;
  vol: number;
  end: number;
}
/**
 * Limits how many effects sound at once, in total and of each kind. When full, a louder sound takes the place
 * of the quietest one and a quieter sound is dropped.
 */
export class VoicePool<V extends Voice> {
  readonly live: V[] = [];
  constructor(readonly max: number) {}

  /** The voice to cut short, null if there is room anyway, or 'drop'. */
  admit(name: string, vol: number, limit: number, now: number): V | null | 'drop' {
    for (let i = this.live.length - 1; i >= 0; i--) if (this.live[i].end <= now) this.live.splice(i, 1);
    const same = this.live.filter((v) => v.name === name),
      from = same.length >= limit ? same : this.live.length >= this.max ? this.live : null;
    if (!from) return null;
    const weakest = from.reduce((a, b) => (b.vol < a.vol ? b : a));
    return weakest.vol < vol ? weakest : 'drop';
  }
  add(v: V): void {
    this.live.push(v);
  }
  remove(v: V): void {
    const i = this.live.indexOf(v);
    if (i >= 0) this.live.splice(i, 1);
  }
}

/** Adds up recent events, forgetting them over `memory` seconds. */
export class Meter {
  private sum = 0;
  private at = 0;
  constructor(
    private readonly memory: number,
    /** Events per second, at full volume, that count as about two thirds of the maximum. */
    private readonly busy: number,
  ) {}
  add(amount: number, now: number): void {
    this.sum = this.rest(now) + amount;
    this.at = now;
  }
  private rest(now: number): number {
    return this.sum * Math.exp(-Math.max(0, now - this.at) / this.memory);
  }
  /** 0 to 1. */
  level(now: number): number {
    return 1 - Math.exp(-this.rest(now) / this.memory / this.busy);
  }
}

/** Picks takes at random without repeating a recent one. */
export class Shuffle {
  private readonly recent: number[] = [];
  constructor(private readonly count: number) {}
  next(r: Rand): number {
    const free = Array.from({ length: this.count }, (_, i) => i).filter((i) => !this.recent.includes(i));
    const pick = free[Math.min(free.length - 1, Math.floor(r() * free.length))];
    this.recent.push(pick);
    if (this.recent.length > Math.floor(this.count / 2)) this.recent.shift();
    return pick;
  }
}
