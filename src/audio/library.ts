/** Keeps every recording, and has missing ones drawn in the background. */

import { draw, type Key, type Recording } from './draw';
import type { Rand } from './dsp';

function startWorker(): Worker | null {
  try {
    return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
}

export class Library {
  private readonly ready = new Map<Key, AudioBuffer>();
  private queue: Key[] = [];
  /** What the worker is drawing now. */
  private busy: Key | null = null;
  private worker: Worker | null | undefined;
  constructor(private readonly rand: Rand = Math.random) {}

  /** Have these drawn, ahead of everything else waiting if they are needed `soon`. */
  want(keys: Iterable<Key>, soon = false): void {
    const add = [...keys].filter((k) => !this.ready.has(k) && k !== this.busy);
    this.queue = soon
      ? [...add, ...this.queue.filter((k) => !add.includes(k))]
      : [...this.queue, ...add.filter((k) => !this.queue.includes(k))];
    this.next();
  }
  has(keys: Iterable<Key>): boolean {
    for (const k of keys) if (!this.ready.has(k)) return false;
    return true;
  }
  peek(key: Key): AudioBuffer | null {
    return this.ready.get(key) ?? null;
  }
  /** The recording, drawn on the spot if need be. */
  get(key: Key): AudioBuffer {
    return this.ready.get(key) ?? this.keep(draw(key, this.rand));
  }
  private keep({ key, rate, channels }: Recording): AudioBuffer {
    const b = new AudioBuffer({
      length: channels[0].length,
      numberOfChannels: channels.length,
      sampleRate: rate,
    });
    channels.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    this.ready.set(key, b);
    return b;
  }
  private next(): void {
    if (this.busy) return;
    let key = this.queue.shift();
    while (key && this.ready.has(key)) key = this.queue.shift();
    if (!key) return;
    this.busy = key;
    if (this.worker === undefined) {
      this.worker = startWorker();
      if (this.worker) {
        this.worker.onmessage = (e: MessageEvent<Recording>) => this.drawn(e.data);
        // It could not load, so draw here instead.
        this.worker.onerror = (e) => {
          e.preventDefault();
          this.worker = null;
          this.here();
        };
      }
    }
    if (this.worker) this.worker.postMessage(key);
    else this.here();
  }
  private here(): void {
    setTimeout(() => this.busy && this.drawn(draw(this.busy, this.rand)), 30);
  }
  private drawn(r: Recording): void {
    this.busy = null;
    if (!this.ready.has(r.key)) this.keep(r);
    this.next();
  }
}
