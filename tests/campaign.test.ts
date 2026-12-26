import { describe, expect, it } from 'vitest';
import { gridFor } from '../src/core/hex';
import { aiTurn, type AiHooks } from '../src/campaign/ai';
import { applyOutcome, autoResolve, buildSetup } from '../src/campaign/encounter';
import { generateMap, passable } from '../src/campaign/mapgen';
import { newGame } from '../src/campaign/newgame';
import {
  armyAt,
  citiesOf,
  cityAt,
  findPath,
  foundCity,
  gridOf,
  isWater,
  makeReg,
  orderMove,
  reachable,
  score,
  spawn,
  stepCost,
  declareWar,
  detach,
  armyMen,
} from '../src/campaign/rules';
import { endTurn } from '../src/campaign/turn';
import type { GameState, Regiment } from '../src/campaign/types';
import { bannerOf, gearOf } from '../src/data/gear';
import { UNITS } from '../src/data/units';

const hooks = (s: GameState, count = { n: 0 }): AiHooks => ({
  move() {},
  async fight(e) {
    count.n++;
    const setup = buildSetup(s, e);
    applyOutcome(s, e, setup, autoResolve(s, setup));
  },
  async peaceOffer() {
    return true;
  },
});

function check(s: GameState): void {
  const seen = new Set<number>();
  for (const a of s.armies) {
    expect(a.tile).toBeGreaterThanOrEqual(0);
    // On land, or on water its nation knows how to sail.
    expect(s.tiles[a.tile].mountain).toBe(false);
    expect(stepCost(s, a.tile, a.owner)).toBeLessThan(Infinity);
    if (a.owner === s.raiders) expect(isWater(s.tiles[a.tile])).toBe(false);
    if (a.kind === 'army') {
      expect(seen.has(a.tile), `two armies on tile ${a.tile} turn ${s.turn}`).toBe(false);
      seen.add(a.tile);
      expect(a.regs.length).toBeGreaterThan(0);
      expect(a.regs.length).toBeLessThanOrEqual(12);
      for (const r of a.regs) {
        expect(r.men).toBeGreaterThan(0);
        expect(r.men).toBeLessThanOrEqual(UNITS[r.type].men);
        checkKit(s, a.owner, r);
      }
      const c = cityAt(s, a.tile);
      if (c) expect(c.owner).toBe(a.owner);
    } else {
      const guard = armyAt(s, a.tile);
      if (guard) expect(guard.owner, `civilians under a foreign army, turn ${s.turn}`).toBe(a.owner);
    }
  }
  for (const c of s.cities) {
    expect(c.pop).toBeGreaterThan(0);
    expect(Number.isFinite(c.food + c.prod)).toBe(true);
  }
  for (const f of s.factions) expect(Number.isFinite(f.gold)).toBe(true);
}

/** Everyone fields common regiments or their own, and carries only what suits them and has been learned. */
function checkKit(s: GameState, f: number, r: Regiment): void {
  const { civ, techs } = s.factions[f],
    d = UNITS[r.type],
    gear = gearOf(r.type, r.equipment),
    flag = bannerOf(r.type, r.banner);
  if (d.civ) expect(d.civ).toBe(civ);
  expect(gear.map((g) => g.id)).toEqual(r.equipment ?? []);
  expect(flag?.id).toBe(r.banner);
  for (const x of [d, ...gear, ...(flag ? [flag] : [])])
    if (x.civ && x.tech) expect(techs, `${x.id} on turn ${s.turn}`).toContain(x.tech);
}

describe('hex grid', () => {
  const g = gridFor(20, 16);
  it('has symmetric neighbours at distance 1', () => {
    for (let i = 0; i < g.size; i++)
      for (const n of g.adj(i)) {
        expect(g.adj(n)).toContain(i);
        expect(g.dist(i, n)).toBe(1);
      }
  });
  it('picks the tile under its own centre and near its edges', () => {
    for (let i = 0; i < g.size; i++)
      for (const [dx, dz] of [
        [0, 0],
        [0.6, 0.2],
        [-0.5, -0.5],
      ])
        expect(g.pick(g.cx[i] + dx, g.cz[i] + dz)).toBe(i);
  });
  it('edges lie halfway to the matching neighbour', () => {
    const i = 8 * 20 + 9;
    g.neighbours[i].forEach((n, d) => {
      const [x1, z1, x2, z2] = g.edge(i, d);
      expect((x1 + x2) / 2).toBeCloseTo((g.cx[i] + g.cx[n]) / 2, 4);
      expect((z1 + z2) / 2).toBeCloseTo((g.cz[i] + g.cz[n]) / 2, 4);
    });
  });
});

describe('map generation', () => {
  it('gives every faction a connected, separated start', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const m = generateMap(44, 30, seed * 7919, 5, 6),
        g = gridFor(44, 30);
      expect(m.starts.length).toBe(5);
      const seen = new Set([m.starts[0]]),
        st = [m.starts[0]];
      while (st.length)
        for (const n of g.adj(st.pop()!))
          if (!seen.has(n) && passable(m.tiles[n])) {
            seen.add(n);
            st.push(n);
          }
      for (const a of m.starts) {
        expect(seen.has(a)).toBe(true);
        for (const b of m.starts) if (a !== b) expect(g.dist(a, b)).toBeGreaterThanOrEqual(6);
      }
    }
  });
});

describe('armies', () => {
  const s = newGame({ civ: 'rome', rivals: 3, size: 'small', difficulty: 'normal', seed: 42 });
  const settler = s.armies.find((a) => a.owner === 0 && a.kind === 'settler')!;
  const city = foundCity(s, settler)!;
  const army = armyAt(s, city.tile)!;
  it('founds a capital', () => {
    expect(city.palace).toBe(true);
    expect(citiesOf(s, 0).length).toBe(1);
  });
  it('moves only to tiles shown as reachable, and splits and merges without losing men', () => {
    const { move } = reachable(s, army);
    const dest = [...move].find((t) => findPath(s, army, t)!.length === 1)!;
    const men = armyMen(army),
      b = detach(s, army, [army.regs[0].id])!;
    expect(orderMove(s, b, dest)!.steps).toEqual([dest]);
    b.mp = 3;
    const r = orderMove(s, b, city.tile)!;
    expect(r.merged).toBe(true);
    expect(armyMen(army)).toBe(men);
  });
  it('respects closed borders until war is declared', () => {
    const g = gridOf(s),
      foe = s.armies.find((a) => a.owner === 1 && a.kind === 'settler')!;
    const fc = foundCity(s, foe)!;
    s.armies = s.armies.filter((a) => a.owner !== 1);
    const out = g.within(fc.tile, 2).filter((t) => g.dist(t, fc.tile) === 2 && passable(s.tiles[t]))[0];
    const raid = spawn(
      s,
      0,
      out,
      'army',
      Array.from({ length: 8 }, () => makeReg(s, 'swordsmen')),
    );
    expect(findPath(s, raid, fc.tile)).toBeNull();
    declareWar(s, 0, 1);
    expect(findPath(s, raid, fc.tile)).not.toBeNull();
    raid.mp = 9;
    const r = orderMove(s, raid, fc.tile)!;
    expect(r.encounter?.city).toBe(fc.id);
    const setup = buildSetup(s, r.encounter!);
    applyOutcome(s, r.encounter!, setup, autoResolve(s, setup));
    expect(fc.owner).toBe(0);
  });
});

describe('full AI campaigns', () => {
  const start = (seed: number, civ = 'rome', rivals = 5): GameState => {
    const s = newGame({ civ, rivals, size: 'standard', difficulty: 'normal', seed });
    s.factions[0].human = false;
    return s;
  };
  it('run to a winner without breaking invariants', { timeout: 120000 }, async () => {
    for (const [seed, civ, rivals] of [
      [11, 'rome', 4],
      [222, 'carthage', 5],
      [3333, 'macedon', 5],
      [44, 'egypt', 5],
      [55, 'gaul', 5],
      [66, 'persia', 5],
    ] as const) {
      const s = start(seed, civ, rivals);
      const n = { n: 0 },
        h = hooks(s, n);
      const t0 = performance.now();
      while (!s.winner) {
        await aiTurn(s, 0, h);
        await endTurn(s, h);
        check(s);
      }
      const ms = (performance.now() - t0) / s.turn,
        all = s.armies.filter((a) => a.owner !== s.raiders).flatMap((a) => a.regs);
      console.log(
        `seed ${seed}: ${s.factions[s.winner.faction].civ} by ${s.winner.how} on turn ${s.turn}, ${n.n} battles, ${s.cities.filter((c) => c.capitalOf >= 0 && c.capitalOf !== c.owner).length} capitals taken, ${ms.toFixed(0)}ms/turn | ` +
          s.factions
            .slice(0, -1)
            .map(
              (f) =>
                `${f.civ}${f.alive ? '' : '(dead)'} cities ${citiesOf(s, f.id).length} pop ${citiesOf(s, f.id).reduce((a, c) => a + c.pop, 0)} techs ${f.techs.length} regs ${s.armies.filter((a) => a.owner === f.id).reduce((a, x) => a + x.regs.length, 0)} gold ${f.gold | 0} score ${score(s, f.id)}`,
            )
            .join(' | '),
      );
      expect(n.n).toBeGreaterThan(5);
      expect(JSON.parse(JSON.stringify(s))).toEqual(s);
      // Nations use what they have: many kinds of regiment, and a good number carrying something.
      expect(new Set(all.map((r) => r.type)).size).toBeGreaterThan(20);
      expect(all.filter((r) => r.equipment).length).toBeGreaterThan(all.length / 5);
      expect(all.some((r) => r.banner)).toBe(true);
    }
  });
  it(
    'go the same way from the same seed, saved and loaded in between or not',
    { timeout: 60000 },
    async () => {
      const play = async (s: GameState, turns: number): Promise<GameState> => {
        const h = hooks(s);
        for (let i = 0; i < turns && !s.winner; i++) {
          await aiTurn(s, 0, h);
          await endTurn(s, h);
        }
        return s;
      };
      const through = await play(start(77), 70),
        half = await play(start(77), 35);
      expect(await play(JSON.parse(JSON.stringify(half)) as GameState, 35)).toEqual(through);
    },
  );
});
