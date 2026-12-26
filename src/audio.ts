/**
 * All sound in the game: effects, battle noise, ambience and music. Everything is synthesised; no audio files
 * are loaded. This is the only file the rest of the game needs. See `audio/engine.ts` for the mixer.
 */

import type { EffectName } from './audio/effects';
import { Engine } from './audio/engine';
import { Library } from './audio/library';
import type { Scene } from './audio/score';
import {
  EFFECTS_KEY,
  MUSIC_KEY,
  browserStore,
  clampVolume,
  loadVolumes,
  loudness,
  saveVolume,
  type Store,
} from './audio/settings';

const TICK_MS = 200;

export class GameAudio {
  /** Effects, battle noise and ambience, 0 to 1. */
  volume: number;
  music: number;
  private ctx: AudioContext | null = null;
  private engine: Engine | null = null;
  private current: Scene | null = null;

  constructor(private readonly store: Store | null = browserStore()) {
    const v = loadVolumes(store);
    this.volume = v.effects;
    this.music = v.music;
  }
  setVolume(v: number): void {
    this.volume = clampVolume(v);
    saveVolume(this.store, EFFECTS_KEY, this.volume);
    this.level();
  }
  setMusic(v: number): void {
    this.music = clampVolume(v);
    saveVolume(this.store, MUSIC_KEY, this.music);
    this.level();
  }
  private level(): void {
    this.engine?.setLevels(loudness(this.volume), loudness(this.music));
  }

  /** Browsers only allow sound after a user gesture. Safe to call on every one. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume().catch(() => {});
      return;
    }
    if (typeof AudioContext === 'undefined') return;
    // Some keys, such as Escape, do not count as a gesture, and starting on one logs a warning.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try {
      this.ctx = new AudioContext();
      this.engine = new Engine(this.ctx, new Library());
    } catch {
      // No sound device, or too many contexts: play on in silence.
      this.ctx = this.engine = null;
      return;
    }
    this.level();
    if (this.current) this.engine.show(this.current);
    setInterval(() => {
      if (this.ctx?.state === 'running') this.engine?.tick();
    }, TICK_MS);
    document.addEventListener('visibilitychange', () => this.hide(document.hidden));
    if (document.hidden) this.hide(true);
  }
  /** Fade out and stop the clock while the tab is hidden, so that everything resumes where it left off. */
  private hide(hidden: boolean): void {
    const ctx = this.ctx!;
    if (!hidden) {
      void ctx.resume().catch(() => {});
      this.engine!.hush(false);
      return;
    }
    this.engine!.hush(true);
    setTimeout(() => {
      if (document.hidden) void ctx.suspend().catch(() => {});
    }, 120);
  }

  /** Say which screen is showing. Music and ambience cross over to it. */
  scene(s: Scene): void {
    this.current = s;
    this.engine?.show(s);
  }
  play(n: EffectName, vol = 1, gapMs = 30): void {
    if (this.ctx?.state === 'running') this.engine!.play(n, vol, gapMs);
  }
  /** For checking from the console: what is playing, and how much of it. */
  get state(): Engine['state'] | null {
    return this.engine?.state ?? null;
  }
}
export const audio = new GameAudio();
