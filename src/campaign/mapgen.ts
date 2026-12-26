import { gridFor } from '../core/hex';
import { clamp, fbm, makeNoise, smooth } from '../core/noise';
import { Rng } from '../core/rng';
import type { ResourceId } from '../data/terrain';
import { baseYields } from './rules';
import type { Tile } from './types';

export interface MapResult {
  tiles: Tile[];
  starts: number[];
  camps: number[];
}

const quantile = (v: number[], q: number): number =>
  [...v].sort((a, b) => a - b)[clamp(Math.floor(v.length * q), 0, v.length - 1)];

export const passable = (t: Tile): boolean => t.t !== 'ocean' && t.t !== 'coast' && !t.mountain;

export function generateMap(
  w: number,
  h: number,
  seed: number,
  players: number,
  raiderCamps: number,
): MapResult {
  const g = gridFor(w, h);
  const rng = new Rng(seed ^ 0x5bd1e995);
  const nE = makeNoise(seed),
    nR = makeNoise(seed + 101),
    nM = makeNoise(seed + 202),
    nT = makeNoise(seed + 303),
    nF = makeNoise(seed + 404);

  const elev: number[] = [];
  for (let i = 0; i < g.size; i++) {
    const x = g.cx[i],
      z = g.cz[i];
    const dx = Math.abs(x / g.worldW - 0.5) * 2,
      dz = Math.abs(z / g.worldH - 0.5) * 2;
    const edge = Math.max(dx, dz);
    elev.push(fbm(nE, x * 0.09, z * 0.09, 5) - 0.75 * smooth(0.55, 1.02, edge) - 0.12 * (dx * dx + dz * dz));
  }
  const sea = quantile(elev, 0.46);
  const land = elev.map((e, i) => {
    const c = i % w,
      r = (i / w) | 0;
    return e > sea && c > 0 && r > 0 && c < w - 1 && r < h - 1;
  });

  const ridge = elev.map((_, i) => 1 - Math.abs(fbm(nR, g.cx[i] * 0.13, g.cz[i] * 0.13, 4) - 0.5) * 2);
  const landIdx = [...land.keys()].filter((i) => land[i]);
  const rough = landIdx.map((i) => ridge[i] + (elev[i] - sea) * 0.5);
  const mCut = quantile(rough, 0.93),
    hCut = quantile(rough, 0.68);

  const tiles: Tile[] = [];
  for (let i = 0; i < g.size; i++) {
    const x = g.cx[i],
      z = g.cz[i];
    const tile: Tile = {
      t: 'ocean',
      hill: false,
      mountain: false,
      forest: false,
      res: null,
      imp: null,
      impTurns: 0,
      owner: 0,
      ruin: false,
      camp: false,
    };
    if (land[i]) {
      const lat = Math.abs(z / g.worldH - 0.5) * 2;
      const temp = 1 - lat + (fbm(nT, x * 0.1, z * 0.1, 3) - 0.5) * 0.45;
      const moist = fbm(nM, x * 0.11, z * 0.11, 4);
      const rg = ridge[i] + (elev[i] - sea) * 0.5;
      tile.t =
        temp < 0.09
          ? 'snow'
          : temp < 0.24
            ? 'tundra'
            : moist < 0.4 && temp > 0.62
              ? 'desert'
              : moist < 0.5
                ? 'plains'
                : 'grass';
      tile.mountain = rg > mCut;
      tile.hill = !tile.mountain && rg > hCut;
      const f = fbm(nF, x * 0.22, z * 0.22, 3);
      tile.forest =
        !tile.mountain && tile.t !== 'desert' && tile.t !== 'snow' && f > (tile.t === 'grass' ? 0.55 : 0.6);
    } else if (g.adj(i).some((n) => land[n])) tile.t = 'coast';
    tiles.push(tile);
  }

  // Everyone must be able to reach everyone on foot, so use the biggest walkable region.
  const comp = new Int32Array(g.size).fill(-1);
  let best = -1,
    bestSize = 0,
    id = 0;
  for (let i = 0; i < g.size; i++) {
    if (comp[i] >= 0 || !passable(tiles[i])) continue;
    const stack = [i];
    comp[i] = id;
    let n = 0;
    while (stack.length) {
      const c = stack.pop()!;
      n++;
      for (const k of g.adj(c))
        if (comp[k] < 0 && passable(tiles[k])) {
          comp[k] = id;
          stack.push(k);
        }
    }
    if (n > bestSize) {
      bestSize = n;
      best = id;
    }
    id++;
  }

  // Resources
  for (let i = 0; i < g.size; i++) {
    const t = tiles[i];
    if (t.mountain || t.t === 'snow' || t.t === 'ocean') continue;
    if (!rng.chance(t.t === 'coast' ? 0.12 : 0.17)) continue;
    let opts: ResourceId[];
    if (t.t === 'coast') opts = ['fish'];
    else if (t.forest) opts = ['deer', 'deer', 'wine'];
    else if (t.hill) opts = ['iron', 'iron', 'stone', 'gold'];
    else if (t.t === 'desert') opts = ['gold', 'stone', 'horses'];
    else if (t.t === 'tundra') opts = ['deer', 'iron', 'horses'];
    else opts = ['wheat', 'wheat', 'cattle', 'cattle', 'horses', 'wine'];
    t.res = rng.pick(opts);
  }

  // Starts: fertile tiles, spread as far apart as possible.
  const fert = (i: number): number =>
    g.within(i, 2).reduce((s, k) => {
      const y = baseYields(tiles[k]);
      return (
        s +
        y.food * 1.2 +
        y.prod +
        y.gold * 0.4 +
        (tiles[k].t === 'coast' || tiles[k].t === 'ocean' ? -0.8 : 0)
      );
    }, 0);
  const cand = [...tiles.keys()].filter(
    (i) =>
      comp[i] === best &&
      tiles[i].t !== 'snow' &&
      tiles[i].t !== 'tundra' &&
      !tiles[i].hill &&
      g.adj(i).filter((n) => passable(tiles[n])).length >= 4,
  );
  const score = new Map(cand.map((i) => [i, fert(i)]));
  const cut = quantile([...score.values()], 0.5);
  let good = cand.filter((i) => score.get(i)! >= cut);
  if (good.length < players * 4) good = cand;
  let starts: number[] = [],
    bestMin = -1;
  for (let attempt = 0; attempt < 24; attempt++) {
    const s = [rng.pick(good)];
    while (s.length < players) {
      let bi = good[0],
        bv = -1;
      for (const i of good) {
        const v = Math.min(...s.map((o) => g.dist(o, i))) + score.get(i)! * 0.12;
        if (v > bv) {
          bv = v;
          bi = i;
        }
      }
      s.push(bi);
    }
    let mn = Infinity;
    for (let a = 0; a < s.length; a++)
      for (let b = a + 1; b < s.length; b++) mn = Math.min(mn, g.dist(s[a], s[b]));
    if (mn > bestMin) {
      bestMin = mn;
      starts = s;
    }
  }
  rng.shuffle(starts);

  for (const s of starts) {
    const t = tiles[s];
    t.forest = false;
    t.res = null;
    if (t.t === 'desert') t.t = 'plains';
    const near = rng.shuffle(g.within(s, 2).filter((i) => i !== s && passable(tiles[i])));
    const flat = near.filter((i) => !tiles[i].hill && !tiles[i].forest);
    flat.slice(0, 2).forEach((i, k) => {
      tiles[i].t = 'grass';
      tiles[i].res = k ? 'cattle' : 'wheat';
    });
    // Both strategic resources in reach, so no start is locked out of a unit line.
    const mid = rng.shuffle(
      g.within(s, 3).filter((i) => g.dist(s, i) >= 2 && passable(tiles[i]) && !tiles[i].res),
    );
    if (mid[0] !== undefined) {
      tiles[mid[0]].res = 'iron';
      tiles[mid[0]].hill = true;
      tiles[mid[0]].forest = false;
    }
    if (mid[1] !== undefined) {
      tiles[mid[1]].res = 'horses';
      tiles[mid[1]].hill = false;
      tiles[mid[1]].forest = false;
    }
  }

  const wild = rng.shuffle(
    [...tiles.keys()].filter((i) => comp[i] === best && starts.every((s) => g.dist(s, i) >= 5)),
  );
  const camps: number[] = [];
  for (const i of wild) {
    if (camps.length >= raiderCamps) break;
    if (camps.every((c) => g.dist(c, i) >= 5)) {
      camps.push(i);
      tiles[i].camp = true;
      tiles[i].res = null;
    }
  }
  let ruins = 0;
  for (const i of wild) {
    if (ruins >= players * 2) break;
    if (!tiles[i].camp && !tiles[i].res && g.adj(i).every((n) => !tiles[n].ruin && !tiles[n].camp)) {
      tiles[i].ruin = true;
      ruins++;
    }
  }
  return { tiles, starts, camps };
}
