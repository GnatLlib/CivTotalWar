/**
 * The mixer: effects, battle noise, ambience and music, from recordings to loudspeaker. It works on any audio
 * context, so a whole battle can be rendered offline and measured.
 *
 *   effects ──► compressor ─┐
 *   battle noise, ambience ─┴► effects volume ─┐
 *   music ──► dip under fanfares ► music volume ┴► fade ► soft clip ► out
 */

import { BIRDS, type BedName } from './beds';
import type { Rand } from './dsp';
import { EFFECTS, type EffectName, type TakeName } from './effects';
import { INSTRUMENTS, drawnAs, type Instrument } from './instruments';
import type { Key } from './draw';
import type { Library } from './library';
import { compose, nextMood, type Note, type Piece, type Scene } from './score';
import { Meter, Shuffle, VoicePool, type Voice } from './voices';

/** Overall balance. Raise or lower one group here; single effects are in effects.ts, instruments in instruments.ts. */
export const MIX = {
  effects: 1.35,
  music: 1.5,
  /** Battle noise at its loudest. */
  roar: 0.5,
  steel: 0.5,
  /** Ambience in each scene. */
  wind: { menu: 0.17, campaign: 0.15, battle: 0.18 } as Record<Scene, number>,
  waves: { menu: 0.2, campaign: 0.17, battle: 0 } as Record<Scene, number>,
  birds: { menu: 0.018, campaign: 0.04, battle: 0.027 } as Record<Scene, number>,
};
const MAX_EFFECTS = 18;
/** Seconds of music handed to the browser in advance, so a busy moment in the game leaves no gap. */
const AHEAD = 1.4;
const CROSSFADE = 3;
/** How much each call to `play` adds to the shouting and to the clash of arms. */
const FURY: Partial<Record<EffectName, number>> = { clash: 1, arrow: 0.25, charge: 4, thud: 0.6, win: 25 };
const STEEL: Partial<Record<EffectName, number>> = { clash: 1 };

interface LiveVoice extends Voice {
  src: AudioBufferSourceNode;
  gain: GainNode;
}

/** A gain that remembers its target, so that it is only touched when something changes. */
class Fader {
  private target = 0;
  constructor(
    private readonly ctx: BaseAudioContext,
    readonly node: GainNode,
    private readonly glide: number,
  ) {
    node.gain.value = 0;
  }
  set(v: number): void {
    if (Math.abs(v - this.target) < 0.0005 && v !== 0) return;
    if (v === this.target) return;
    this.target = v;
    this.node.gain.setTargetAtTime(v, this.ctx.currentTime, this.glide);
  }
}
/** A loop that only runs while it can be heard. */
class Bed {
  private src: AudioBufferSourceNode | null = null;
  private readonly fade: Fader;
  private quiet = 0;
  constructor(
    private readonly e: Engine,
    private readonly name: BedName,
    out: AudioNode,
    glide: number,
  ) {
    this.fade = new Fader(e.ctx, e.gain(0, out), glide);
  }
  set(level: number): void {
    const now = this.e.ctx.currentTime;
    if (level > 0.001) {
      this.quiet = now;
      if (!this.src) {
        const buffer = this.e.lib.peek(`bed/${this.name}`);
        if (!buffer) {
          this.e.lib.want([`bed/${this.name}`]);
          return;
        }
        this.src = new AudioBufferSourceNode(this.e.ctx, { buffer, loop: true });
        this.src.connect(this.fade.node);
        this.src.start(0, this.e.rand() * buffer.duration);
        this.e.sounding++;
      }
      this.fade.set(level);
      return;
    }
    this.fade.set(0);
    if (this.src && now - this.quiet > 12) {
      this.src.stop();
      this.src.disconnect();
      this.src = null;
      this.e.sounding--;
    }
  }
}

/** Every recording a piece will use. */
function needed(notes: Note[]): Set<Key> {
  const keys = new Set<Key>();
  for (const { inst, midi } of notes) {
    const { takes } = INSTRUMENTS[inst];
    if (takes) for (let i = 0; i < takes; i++) keys.add(`note/${inst}/${i}`);
    else keys.add(`note/${inst}/${drawnAs(midi)}`);
  }
  return keys;
}

/** One scene's music: writes a piece, plays it, rests, and writes another. */
class Deck {
  /** The band itself, and what goes to the echo. They fade together. */
  private readonly outs: [dry: GainNode, echo: GainNode];
  private readonly strips = new Map<Instrument, AudioNode>();
  private readonly parts: AudioNode[] = [];
  private readonly notes = new Set<AudioBufferSourceNode>();
  private piece: Piece | null = null;
  private needs = new Set<Key>();
  private start = 0;
  private next = 0;
  private mood = '';
  private ending = Infinity;
  constructor(
    private readonly e: Engine,
    readonly scene: Scene,
    fadeIn: number,
  ) {
    const now = e.ctx.currentTime;
    this.outs = [e.gain(0, e.musicIn), e.gain(0, e.hall)];
    for (const { gain } of this.outs) {
      gain.setValueAtTime(0, now);
      gain.linearRampToValueAtTime(1, now + fadeIn);
    }
    this.start = now + 0.4;
  }
  /** Mood now playing, for the curious and for tests. */
  get playing(): string {
    return this.piece ? this.mood : '';
  }
  get left(): boolean {
    return this.ending < Infinity;
  }
  leave(): void {
    if (this.left) return;
    const now = this.e.ctx.currentTime;
    this.ending = now + CROSSFADE;
    for (const { gain } of this.outs) {
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(0, this.ending);
    }
  }
  /** False once it has faded out and been taken apart. */
  tick(heat: number): boolean {
    const now = this.e.ctx.currentTime;
    if (now > this.ending + 0.05) {
      for (const s of this.notes) {
        s.onended = null;
        s.stop();
        s.disconnect();
        this.e.sounding--;
      }
      this.notes.clear();
      for (const o of [...this.parts, ...this.outs]) o.disconnect();
      return false;
    }
    if (this.left) return true;
    if (!this.piece) {
      const mood = nextMood(this.scene, this.mood, this.e.rand);
      this.mood = mood.name;
      this.piece = compose(mood, this.e.rand);
      this.next = 0;
      this.e.lib.want((this.needs = needed(this.piece.notes)), true);
    }
    // Wait for the instruments: notes must not be drawn one by one as they fall due.
    if (this.next === 0) {
      if (!this.e.lib.has(this.needs)) return true;
      this.start = Math.max(this.start, now + 0.1);
    }
    const { notes, length, rest } = this.piece;
    while (this.next < notes.length && this.start + notes[this.next].t < now + AHEAD) {
      const n = notes[this.next];
      // After a long stall, carry on from here rather than play the missed notes at once.
      if (this.start + n.t < now - 0.02) this.start = now - n.t + 0.05;
      if (heat >= (n.min ?? 0) && heat <= (n.max ?? 1)) this.play(n);
      this.next++;
    }
    if (this.next >= notes.length && now > this.start + length) {
      this.start = now + rest;
      this.piece = null;
    }
    return true;
  }
  private strip(inst: Instrument): AudioNode {
    let s = this.strips.get(inst);
    if (!s) {
      const o = INSTRUMENTS[inst],
        [dry, echo] = this.outs,
        pan = new StereoPannerNode(this.e.ctx, { pan: o.pan });
      const send = this.e.gain(o.echo, echo);
      s = this.e.gain(o.level, pan);
      pan.connect(dry);
      pan.connect(send);
      this.parts.push(s, pan, send);
      this.strips.set(inst, s);
    }
    return s;
  }
  private play(n: Note): void {
    const o = INSTRUMENTS[n.inst],
      ctx = this.e.ctx,
      take = o.takes ? Math.floor(this.e.rand() * o.takes) : drawnAs(n.midi),
      at = Math.max(ctx.currentTime, this.start + n.t),
      buffer = this.e.lib.get(`note/${n.inst}/${take}`),
      rate = o.takes ? 0.97 + this.e.rand() * 0.06 : 2 ** ((n.midi - take) / 12),
      src = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate }),
      g = new GainNode(ctx, { gain: n.vel });
    src.connect(g).connect(this.strip(n.inst));
    src.start(at);
    if (o.hold) {
      const [up, down] = o.hold,
        end = at + Math.min(n.dur, buffer.duration / rate - 0.01),
        off = Math.max(at + up, end - down);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(n.vel, at + up);
      g.gain.setValueAtTime(n.vel, off);
      g.gain.linearRampToValueAtTime(0, Math.max(off + 0.02, end));
      src.stop(Math.max(off + 0.02, end) + 0.01);
    }
    this.notes.add(src);
    this.e.sounding++;
    src.onended = () => {
      this.notes.delete(src);
      this.e.sounding--;
      src.disconnect();
      g.disconnect();
    };
  }
}

/** Curve that leaves normal levels alone and rounds off anything near the ceiling. */
export function softClip(x: number): number {
  const a = Math.abs(x),
    knee = 0.7;
  return a <= knee ? x : Math.sign(x) * (knee + (0.97 - knee) * Math.tanh((a - knee) / (0.97 - knee)));
}
/** The sound of a space: noise that dies away and dulls as it goes. */
function space(ctx: BaseAudioContext, seconds: number, dull: number, r: Rand): AudioBuffer {
  const n = Math.round(seconds * ctx.sampleRate),
    b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (const side of [0, 1]) {
    const d = b.getChannelData(side);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      y += (r() * 2 - 1 - y) * (dull * (1 - 0.8 * u));
      d[i] = y * Math.exp(-6.5 * u) * Math.min(1, i / (0.012 * ctx.sampleRate));
    }
  }
  return b;
}

export class Engine {
  readonly musicIn: GainNode;
  readonly hall: ConvolverNode;
  /** Recordings playing or queued. It must not creep up over time. */
  sounding = 0;
  private readonly master: GainNode;
  private readonly fxVolume: GainNode;
  private readonly musicVolume: GainNode;
  private readonly duck: GainNode;
  private readonly fxIn: GainNode;
  private readonly field: ConvolverNode;
  private readonly pool = new VoicePool<LiveVoice>(MAX_EFFECTS);
  private readonly shuffles = new Map<TakeName, Shuffle>();
  private readonly last = new Map<EffectName, number>();
  private readonly fury = new Meter(1.8, 3.5);
  private readonly blows = new Meter(1.4, 2.4);
  /** Slower than the noise, so that the music does not flicker with every lull. */
  private heat = 0;
  private heatAt = 0;
  private readonly beds: Record<BedName, Bed>;
  private readonly crowd: BiquadFilterNode;
  private readonly birdsOut: GainNode;
  private readonly birdOrder = new Shuffle(BIRDS);
  private nextBird = 0;
  private decks: Deck[] = [];
  private scene: Scene | null = null;
  private levels = { effects: 0, music: 0 };

  constructor(
    readonly ctx: BaseAudioContext,
    readonly lib: Library,
    readonly rand: Rand = Math.random,
  ) {
    const curve = new Float32Array(4097).map((_, i) => softClip((i / 2048 - 1) * 2));
    // The curve covers inputs up to twice full scale, hence the half before it.
    const clip = new WaveShaperNode(ctx, { curve });
    clip.connect(ctx.destination);
    this.master = this.gain(0.5, clip);
    this.fxVolume = this.gain(0, this.master);
    this.musicVolume = this.gain(0, this.master);
    const glue = new DynamicsCompressorNode(ctx, {
      threshold: -20,
      knee: 12,
      ratio: 4,
      attack: 0.004,
      release: 0.16,
    });
    glue.connect(this.fxVolume);
    this.fxIn = this.gain(MIX.effects, glue);
    this.field = new ConvolverNode(ctx, { buffer: space(ctx, 1.3, 0.35, rand) });
    this.field.connect(this.fxIn);
    this.duck = this.gain(1, this.musicVolume);
    this.musicIn = this.gain(MIX.music, this.duck);
    this.hall = new ConvolverNode(ctx, { buffer: space(ctx, 2.4, 0.3, rand) });
    this.hall.connect(this.musicIn);
    this.crowd = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1200, Q: 0.4 });
    this.crowd.connect(this.fxVolume);
    this.birdsOut = this.gain(1, this.fxVolume);
    this.birdsOut.connect(this.gain(0.5, this.field));
    this.beds = {
      roar: new Bed(this, 'roar', this.crowd, 0.35),
      steel: new Bed(this, 'steel', this.crowd, 0.3),
      wind: new Bed(this, 'wind', this.fxVolume, 1.2),
      waves: new Bed(this, 'waves', this.fxVolume, 1.2),
    };
    // What a click may need at once, then the rest in the background.
    const all = (Object.keys(EFFECTS) as TakeName[]).flatMap((n) =>
      Array.from({ length: EFFECTS[n].takes }, (_, i) => `fx/${n}/${i}`),
    );
    lib.want(all);
    lib.want(Array.from({ length: BIRDS }, (_, i) => `bird/${i}`));
  }
  gain(value: number, to: AudioNode): GainNode {
    const g = new GainNode(this.ctx, { gain: value });
    g.connect(to);
    return g;
  }

  /** Gains, not slider positions. */
  setLevels(effects: number, music: number): void {
    const now = this.ctx.currentTime;
    this.fxVolume.gain.setTargetAtTime(effects, now, 0.03);
    this.musicVolume.gain.setTargetAtTime(music, now, 0.05);
    this.levels = { effects, music };
    this.tick();
  }
  /** Fade everything out, or back in. */
  hush(on: boolean): void {
    const now = this.ctx.currentTime,
      g = this.master.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(on ? 0 : 0.5, now, on ? 0.012 : 0.25);
  }
  show(scene: Scene): void {
    if (scene === this.scene) return;
    this.scene = scene;
    if (scene === 'battle') {
      this.heat = 0;
      this.lib.want(['bed/steel', 'bed/roar'], true);
    }
    this.nextBird = this.ctx.currentTime + 3 + this.rand() * 5;
    this.tick();
  }
  get state(): { scene: Scene | null; mood: string; heat: number; sounding: number; effects: number } {
    return {
      scene: this.scene,
      mood: this.decks.find((d) => d.scene === this.scene)?.playing ?? '',
      heat: this.heat,
      sounding: this.sounding,
      effects: this.pool.live.length,
    };
  }

  /** Call a few times a second. */
  tick(): void {
    const now = this.ctx.currentTime,
      scene = this.scene;
    if (!scene) return;
    const fight = scene === 'battle' && this.levels.effects + this.levels.music > 0,
      fury = fight ? this.fury.level(now) : 0,
      steel = fight ? this.blows.level(now) : 0,
      dt = Math.max(0, now - this.heatAt);
    this.heatAt = now;
    this.heat += (fury - this.heat) * (1 - Math.exp(-dt / (fury > this.heat ? 2 : 6)));

    const heard = this.levels.effects > 0 ? 1 : 0,
      // Wind and sea come and go over a few minutes, never together at their height.
      drift = Math.sin(now / 41),
      quiet = 1 - 0.7 * this.heat;
    this.beds.roar.set(heard * MIX.roar * fury ** 1.3);
    this.beds.steel.set(heard * MIX.steel * steel ** 1.2);
    this.crowd.frequency.setTargetAtTime(700 + 5200 * Math.max(fury, steel) ** 1.5, now, 0.4);
    this.beds.wind.set(heard * MIX.wind[scene] * (0.75 + 0.25 * drift) * quiet);
    this.beds.waves.set(heard * MIX.waves[scene] * (scene === 'menu' ? 0.8 : 0.5 - 0.5 * drift));
    if (now > this.nextBird) {
      this.nextBird = now + 1.5 + this.rand() ** 2 * 14;
      if (heard && this.heat < 0.08) this.bird(MIX.birds[scene]);
    }

    const top = this.decks[this.decks.length - 1],
      wanted = this.levels.music > 0 ? scene : null;
    if (top?.scene !== wanted || top.left) {
      top?.leave();
      if (wanted) this.decks.push(new Deck(this, wanted, top ? CROSSFADE : 1.5));
    }
    this.decks = this.decks.filter((d) => d.tick(this.heat));
  }
  private bird(level: number): void {
    const i = this.birdOrder.next(this.rand),
      buffer = this.lib.peek(`bird/${i}`);
    if (!buffer) return;
    this.fire(buffer, {
      at: this.ctx.currentTime,
      rate: 0.92 + this.rand() * 0.16,
      gain: level * (0.35 + 0.65 * this.rand()),
      pan: this.rand() * 1.6 - 0.8,
      out: this.birdsOut,
    });
  }

  play(name: EffectName, vol: number, gapMs: number): void {
    if (this.levels.effects + this.levels.music <= 0 || !(vol >= 0.02)) return;
    const now = this.ctx.currentTime;
    // The battle noise counts every call, including those too close together to be heard singly.
    if (this.scene === 'battle') {
      const v = Math.min(1, vol);
      if (FURY[name]) this.fury.add(FURY[name] * v, now);
      if (STEEL[name]) this.blows.add(STEEL[name] * v, now);
    }
    if (this.levels.effects <= 0) return;
    if (now - (this.last.get(name) ?? -1e9) < gapMs / 1000) return;
    const take: TakeName = name === 'lose' && vol < 0.4 ? 'falter' : name,
      o = EFFECTS[take];
    const cut = this.pool.admit(take, vol, o.voices, now);
    if (cut === 'drop') return;
    if (cut) this.stop(cut);
    this.last.set(name, now);

    let order = this.shuffles.get(take);
    if (!order) this.shuffles.set(take, (order = new Shuffle(o.takes)));
    const buffer = this.lib.get(`fx/${take}/${order.next(this.rand)}`),
      rate = 1 + (this.rand() * 2 - 1) * o.bend,
      at = now + (o.scatter ?? 0) * this.rand(),
      loud = o.far ? 0.8 + 0.4 * this.rand() : 1,
      // In the thick of it the crowd carries the noise, and single blows step back.
      room = o.far ? 1 - 0.35 * this.heat : 1;
    const v = this.fire(buffer, {
      at,
      rate,
      gain: o.level * vol * loud * room,
      pan: (this.rand() * 2 - 1) * o.spread,
      out: this.fxIn,
      echo: o.echo,
      dull: o.far ? 900 * 18 ** Math.min(1, vol) : 0,
    });
    const voice: LiveVoice = { ...v, name: take, vol, end: at + buffer.duration / rate };
    this.pool.add(voice);
    v.src.addEventListener('ended', () => this.pool.remove(voice));
    if (o.duck && vol >= 0.4) this.dip(o.duck, buffer.duration);
  }
  /** Lower the music under a fanfare. */
  private dip(by: number, seconds: number): void {
    const g = this.duck.gain,
      now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(1 - by, now, 0.08);
    g.setTargetAtTime(1, now + seconds * 0.8, 0.9);
  }
  private stop(v: LiveVoice): void {
    const now = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(0, now, 0.008);
    v.src.stop(now + 0.05);
    this.pool.remove(v);
  }
  /** Play a recording once, and take its nodes apart afterwards. */
  private fire(
    buffer: AudioBuffer,
    o: { at: number; rate: number; gain: number; pan: number; out: AudioNode; echo?: number; dull?: number },
  ): { src: AudioBufferSourceNode; gain: GainNode } {
    const src = new AudioBufferSourceNode(this.ctx, { buffer, playbackRate: o.rate }),
      gain = new GainNode(this.ctx, { gain: o.gain }),
      nodes: AudioNode[] = [src, gain];
    if (o.dull) nodes.push(new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: o.dull, Q: 0.3 }));
    if (o.pan) nodes.push(new StereoPannerNode(this.ctx, { pan: o.pan }));
    const last = nodes.reduce((a, b) => a.connect(b));
    last.connect(o.out);
    if (o.echo) {
      const send = this.gain(o.echo, this.field);
      last.connect(send);
      nodes.push(send);
    }
    src.start(o.at);
    this.sounding++;
    src.addEventListener('ended', () => {
      this.sounding--;
      for (const n of nodes) n.disconnect();
    });
    return { src, gain };
  }
}
