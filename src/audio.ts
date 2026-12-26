/** Small synthesised sound set; no audio files are loaded. */
type Name =
  'click' | 'horn' | 'clash' | 'arrow' | 'thud' | 'charge' | 'win' | 'lose' | 'coin' | 'march' | 'war';

class Audio {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private last = new Map<string, number>();
  volume = Number(localStorage.getItem('hexarch.volume') ?? 0.5);

  setVolume(v: number): void {
    this.volume = v;
    localStorage.setItem('hexarch.volume', String(v));
    if (this.out) this.out.gain.value = v;
  }
  /** Browsers only allow sound after a user gesture. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    this.ctx = new AudioContext();
    this.out = this.ctx.createGain();
    this.out.gain.value = this.volume;
    const lim = this.ctx.createDynamicsCompressor();
    this.out.connect(lim).connect(this.ctx.destination);
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  private tone(f: number, t: number, len: number, vol: number, type: OscillatorType, slide = 0): void {
    const c = this.ctx!,
      o = c.createOscillator(),
      g = c.createGain(),
      at = c.currentTime + t;
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    if (slide) o.frequency.linearRampToValueAtTime(f + slide, at + len);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + Math.min(0.05, len * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0008, at + len);
    o.connect(g).connect(this.out!);
    o.start(at);
    o.stop(at + len);
  }
  private hiss(
    t: number,
    len: number,
    vol: number,
    freq: number,
    q: number,
    type: BiquadFilterType = 'bandpass',
  ): void {
    const c = this.ctx!,
      s = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain(),
      at = c.currentTime + t;
    s.buffer = this.noise;
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0008, at + len);
    s.connect(f).connect(g).connect(this.out!);
    s.start(at, Math.random() * 0.5, len);
  }
  play(n: Name, vol = 1, gapMs = 30): void {
    if (!this.ctx || !this.out || this.volume <= 0 || vol < 0.02) return;
    const now = performance.now();
    if (now - (this.last.get(n) ?? -1e9) < gapMs) return;
    this.last.set(n, now);
    const r = 0.85 + Math.random() * 0.3;
    switch (n) {
      case 'click':
        this.tone(620, 0, 0.05, 0.06 * vol, 'triangle');
        break;
      case 'coin':
        this.tone(1250, 0, 0.12, 0.07 * vol, 'triangle');
        this.tone(1680, 0.06, 0.2, 0.06 * vol, 'triangle');
        break;
      case 'march':
        for (let i = 0; i < 4; i++) this.hiss(i * 0.11, 0.07, 0.09 * vol, 260, 1.2, 'lowpass');
        break;
      case 'clash':
        this.tone(1900 * r, 0, 0.16, 0.035 * vol, 'square');
        this.tone(2870 * r, 0, 0.1, 0.025 * vol, 'triangle');
        this.hiss(0, 0.07, 0.16 * vol, 3400 * r, 1.6);
        break;
      case 'arrow':
        this.hiss(0, 0.28, 0.1 * vol, 2300 * r, 2.5);
        break;
      case 'thud':
        this.tone(85 * r, 0, 0.5, 0.35 * vol, 'sine', -45);
        this.hiss(0, 0.3, 0.3 * vol, 380, 0.8, 'lowpass');
        break;
      case 'charge':
        for (let i = 0; i < 7; i++)
          this.hiss(i * 0.075, 0.08, 0.22 * vol, 150 + (i % 3) * 50, 1.4, 'lowpass');
        break;
      case 'horn':
        this.tone(196, 0, 0.75, 0.1 * vol, 'sawtooth');
        this.tone(294, 0.02, 0.75, 0.06 * vol, 'sawtooth');
        this.tone(294, 0.7, 1.2, 0.1 * vol, 'sawtooth');
        break;
      case 'war':
        this.tone(98, 0, 1.4, 0.16 * vol, 'sawtooth');
        this.tone(147, 0, 1.4, 0.1 * vol, 'sawtooth');
        this.tone(82, 0.4, 0.9, 0.3 * vol, 'sine', -25);
        break;
      case 'win':
        [262, 330, 392, 523].forEach((f, i) => this.tone(f, i * 0.16, 0.7, 0.09 * vol, 'sawtooth'));
        break;
      case 'lose':
        [262, 233, 196, 147].forEach((f, i) => this.tone(f, i * 0.24, 0.9, 0.09 * vol, 'sawtooth'));
        break;
    }
  }
}
export const audio = new Audio();
