/** Pointy-top hex grid, odd-row offset storage, hex radius 1 world unit. */
export const SQ3 = Math.sqrt(3);

const DIRS: [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
];

export class HexGrid {
  readonly size: number;
  /** neighbours[i][d] is the tile index in direction d, or -1 off-map. */
  readonly neighbours: number[][];
  readonly cx: Float32Array;
  readonly cz: Float32Array;
  readonly worldW: number;
  readonly worldH: number;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.size = w * h;
    this.cx = new Float32Array(this.size);
    this.cz = new Float32Array(this.size);
    this.neighbours = [];
    this.worldW = SQ3 * (w + 0.5);
    this.worldH = 1.5 * h + 0.5;
    for (let i = 0; i < this.size; i++) {
      const c = i % w,
        r = (i / w) | 0;
      this.cx[i] = SQ3 * (c + 0.5 * (r & 1)) + SQ3 / 2;
      this.cz[i] = 1.5 * r + 1;
      const q = c - ((r - (r & 1)) >> 1);
      this.neighbours.push(DIRS.map(([dq, dr]) => this.fromAxial(q + dq, r + dr)));
    }
  }
  fromAxial(q: number, r: number): number {
    if (r < 0 || r >= this.h) return -1;
    const c = q + ((r - (r & 1)) >> 1);
    return c < 0 || c >= this.w ? -1 : r * this.w + c;
  }
  /** Tiles adjacent to i (only on-map ones). */
  adj(i: number): number[] {
    return this.neighbours[i].filter((n) => n >= 0);
  }
  dist(a: number, b: number): number {
    const ar = (a / this.w) | 0,
      br = (b / this.w) | 0;
    const aq = (a % this.w) - ((ar - (ar & 1)) >> 1),
      bq = (b % this.w) - ((br - (br & 1)) >> 1);
    const dq = aq - bq,
      dr = ar - br;
    return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
  }
  within(i: number, n: number): number[] {
    const r0 = (i / this.w) | 0,
      q0 = (i % this.w) - ((r0 - (r0 & 1)) >> 1);
    const out: number[] = [];
    for (let dq = -n; dq <= n; dq++)
      for (let dr = Math.max(-n, -dq - n); dr <= Math.min(n, -dq + n); dr++) {
        const t = this.fromAxial(q0 + dq, r0 + dr);
        if (t >= 0) out.push(t);
      }
    return out;
  }
  pick(x: number, z: number): number {
    const px = x - SQ3 / 2,
      pz = z - 1;
    const r = (2 / 3) * pz,
      q = px / SQ3 - pz / 3;
    let rq = Math.round(q),
      rr = Math.round(r);
    const rs = Math.round(-q - r);
    const dq = Math.abs(rq - q),
      dr = Math.abs(rr - r),
      ds = Math.abs(rs + q + r);
    if (dq > dr && dq > ds) rq = -rr - rs;
    else if (dr > ds) rr = -rq - rs;
    return this.fromAxial(rq, rr);
  }
  /** The two corner points (world x,z) of the edge facing direction d. */
  edge(i: number, d: number, radius = 1): [number, number, number, number] {
    const a = (d * Math.PI) / 3;
    return [
      this.cx[i] + Math.cos(a - Math.PI / 6) * radius,
      this.cz[i] + Math.sin(a - Math.PI / 6) * radius,
      this.cx[i] + Math.cos(a + Math.PI / 6) * radius,
      this.cz[i] + Math.sin(a + Math.PI / 6) * radius,
    ];
  }
}

const cache = new Map<string, HexGrid>();
export function gridFor(w: number, h: number): HexGrid {
  const k = `${w}x${h}`;
  let g = cache.get(k);
  if (!g) cache.set(k, (g = new HexGrid(w, h)));
  return g;
}
