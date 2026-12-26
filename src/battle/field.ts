import { clamp, fbm, makeNoise, smooth } from '../core/noise';
import { Rng } from '../core/rng';
import type { BattleSetup } from './types';

export const FIELD_W = 420;
export const FIELD_D = 320;
const CELL = 4;

export interface WallSeg {
  x0: number;
  x1: number;
  kind: 'wall' | 'gate';
  hp: number;
  max: number;
  open: boolean;
}
export interface Wall {
  z: number;
  segs: WallSeg[];
  towers: { x: number; cd: number }[];
}

/** Ground of one battle: heights, woods and (for walled cities) a wall across the field. */
export class Field {
  readonly nx = Math.ceil(FIELD_W / CELL) + 1;
  readonly nz = Math.ceil(FIELD_D / CELL) + 1;
  readonly h: Float32Array;
  readonly wood: Uint8Array;
  readonly trees: { x: number; z: number; s: number }[] = [];
  readonly wall: Wall | null = null;
  private readonly rough: (x: number, y: number) => number;
  private readonly amp: number;
  private readonly seedOff: number;

  constructor(readonly setup: BattleSetup) {
    const rng = new Rng(setup.seed);
    this.rough = makeNoise(setup.seed & 0xffff);
    this.seedOff = rng.range(0, 500);
    this.amp = setup.city ? 3 : setup.hills ? 17 : 6;
    this.h = new Float32Array(this.nx * this.nz);
    this.wood = new Uint8Array(this.nx * this.nz);
    for (let j = 0; j < this.nz; j++)
      for (let i = 0; i < this.nx; i++)
        this.h[j * this.nx + i] = this.raw(i * CELL - FIELD_W / 2, j * CELL - FIELD_D / 2);

    const patches: [number, number, number][] = [];
    const n = setup.city ? 2 : setup.forest ? 9 : 3 + rng.int(2);
    for (let k = 0; k < n; k++) {
      const edge = !setup.forest || k < 3;
      const x = edge ? rng.range(110, 195) * (rng.chance(0.5) ? 1 : -1) : rng.range(-150, 150);
      const z = setup.city ? rng.range(30, 120) : rng.range(-120, 120);
      patches.push([x, z, rng.range(16, setup.forest ? 34 : 26)]);
    }
    const density =
      setup.biome === 'desert' ? 0.25 : setup.biome === 'snow' || setup.biome === 'tundra' ? 0.6 : 1;
    for (const [px, pz, r] of patches) {
      for (let j = 0; j < this.nz; j++)
        for (let i = 0; i < this.nx; i++) {
          const x = i * CELL - FIELD_W / 2,
            z = j * CELL - FIELD_D / 2;
          if (Math.hypot(x - px, z - pz) < r && density > 0.3) this.wood[j * this.nx + i] = 1;
        }
      const count = Math.round(r * r * 0.075 * density);
      for (let k = 0; k < count; k++) {
        const a = rng.range(0, Math.PI * 2),
          d = Math.sqrt(rng.next()) * r;
        this.trees.push({ x: px + Math.cos(a) * d, z: pz + Math.sin(a) * d, s: rng.range(0.8, 1.35) });
      }
    }
    // A treeline frames the field; it is outside the playable area.
    for (let k = 0; k < 260 * density; k++) {
      const a = rng.range(0, Math.PI * 2),
        d = rng.range(1.08, 1.5);
      const x = Math.cos(a) * FIELD_W * 0.62 * d,
        z = Math.sin(a) * FIELD_D * 0.66 * d;
      if (Math.abs(x) > FIELD_W / 2 + 4 || Math.abs(z) > FIELD_D / 2 + 4)
        this.trees.push({ x, z, s: rng.range(0.9, 1.6) });
    }

    if (setup.city?.walls) {
      const segs: WallSeg[] = [];
      const w = 12,
        count = Math.floor(FIELD_W / w);
      const x0 = (-count * w) / 2,
        mid = Math.floor(count / 2);
      for (let k = 0; k < count; k++) {
        const gate = k === mid || k === mid - 7 || k === mid + 7;
        segs.push({
          x0: x0 + k * w,
          x1: x0 + (k + 1) * w,
          kind: gate ? 'gate' : 'wall',
          hp: gate ? 800 : 1000,
          max: gate ? 800 : 1000,
          open: false,
        });
      }
      const towers = segs.flatMap((s, k) =>
        k % 4 === (mid + 2) % 4 ? [{ x: s.x0, cd: rng.range(0, 3) }] : [],
      );
      this.wall = { z: -22, segs, towers };
    }
  }

  /** Exact height, also valid outside the playable area. */
  raw(x: number, z: number): number {
    const o = this.seedOff;
    let y = (fbm(this.rough, x * 0.011 + o, z * 0.011 + o, 3) - 0.5) * this.amp * 2;
    if (this.setup.hills && !this.setup.city) y += 9 * Math.exp(-(((z + 62) / 48) ** 2) - (x / 150) ** 2);
    const out = Math.max(Math.abs(x) / (FIELD_W / 2), Math.abs(z) / (FIELD_D / 2));
    y += smooth(1.05, 2.2, out) * 26 * fbm(this.rough, x * 0.02 + 90, z * 0.02, 2);
    if (this.setup.city?.walls) y *= smooth(6, 34, Math.abs(z + 22));
    return y;
  }
  height(x: number, z: number): number {
    const fx = clamp((x + FIELD_W / 2) / CELL, 0, this.nx - 1.001),
      fz = clamp((z + FIELD_D / 2) / CELL, 0, this.nz - 1.001);
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * this.nx + i;
    return (
      (this.h[k] * (1 - u) + this.h[k + 1] * u) * (1 - v) +
      (this.h[k + this.nx] * (1 - u) + this.h[k + this.nx + 1] * u) * v
    );
  }
  inWood(x: number, z: number): boolean {
    const i = Math.round((x + FIELD_W / 2) / CELL),
      j = Math.round((z + FIELD_D / 2) / CELL);
    return i >= 0 && j >= 0 && i < this.nx && j < this.nz && this.wood[j * this.nx + i] === 1;
  }
}
