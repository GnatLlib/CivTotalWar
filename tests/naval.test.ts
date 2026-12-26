import { describe, expect, it } from 'vitest';
import { aiTurn, type AiHooks } from '../src/campaign/ai';
import { applyOutcome, autoResolve, buildSetup, odds, sidesOf } from '../src/campaign/encounter';
import { generateMap } from '../src/campaign/mapgen';
import { newGame } from '../src/campaign/newgame';
import {
  advance,
  armyAt,
  atSea,
  canFound,
  citiesOf,
  cityAt,
  declareWar,
  findPath,
  foundCity,
  gridOf,
  isWater,
  LANDING_STRENGTH,
  makePeace,
  makeReg,
  marchTurns,
  maxMp,
  orderMove,
  reachable,
  SEA_MP,
  spawn,
  stepCost,
} from '../src/campaign/rules';
import { refit } from '../src/campaign/turn';
import type { Army, Encounter, GameState } from '../src/campaign/types';
import { gridFor } from '../src/core/hex';

const W = 34;
const at = (c: number, r: number): number => r * W + c;
/** Rectangles of tiles, [first column, first row, last column, last row]. */
type Rect = [number, number, number, number];

/** An empty world: grassland where `land` says, coast around it, ocean beyond. Nations 0 and 1 can sail. */
function world(land: Rect[], techs = ['farming', 'pottery']): GameState {
  const s = newGame({ civ: 'rome', rivals: 2, size: 'small', difficulty: 'normal', seed: 9 }),
    g = gridOf(s),
    dry = new Set<number>();
  for (const [c0, r0, c1, r1] of land)
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) dry.add(at(c, r));
  s.tiles.forEach((t, i) => {
    Object.assign(t, { hill: false, mountain: false, forest: false, res: null, ruin: false, camp: false });
    t.t = dry.has(i) ? 'grass' : g.adj(i).some((n) => dry.has(n)) ? 'coast' : 'ocean';
  });
  s.armies = [];
  s.explored.fill(1);
  s.factions[0].techs = [...techs];
  s.factions[1].techs = [...techs];
  return s;
}
const army = (s: GameState, f: number, tile: number, n = 2, type = 'swordsmen'): Army =>
  spawn(
    s,
    f,
    tile,
    'army',
    Array.from({ length: n }, () => makeReg(s, type)),
  );
const city = (s: GameState, f: number, tile: number) => foundCity(s, spawn(s, f, tile, 'settler', []))!;
/** Give everyone their movement back, as the end of a turn does. */
const nextTurn = (s: GameState): void => s.factions.forEach((f) => refit(s, f.id));
function fight(s: GameState, e: Encounter, winner: 0 | 1): void {
  const setup = buildSetup(s, e),
    o = autoResolve(s, setup);
  // Half of every regiment survives, whoever wins, so there is somebody left to retreat.
  for (const sd of setup.sides) for (const u of sd.units) o.men[u.regId] = Math.ceil(u.men / 2);
  applyOutcome(s, e, setup, { ...o, winner, generalDead: [false, false] });
}

/** Two islands with two tiles of coast between them. */
const TWO: Rect[] = [
  [5, 8, 9, 12],
  [12, 8, 16, 12],
];

/** Somewhere to keep a city, so that a nation is not wiped out with its last army. */
const HOME: Rect = [30, 20, 30, 20];

describe('boarding and landing', () => {
  it('takes the rest of the turn each way, and ships are faster than marching', () => {
    const s = world(TWO),
      a = army(s, 0, at(8, 10));
    expect(a.mp).toBe(3);
    orderMove(s, a, at(13, 10));
    // One tile to the shore, one onto the water, and no further.
    expect(a.tile).toBe(at(10, 10));
    expect([atSea(s, a), a.mp]).toEqual([true, 0]);
    nextTurn(s);
    expect([a.mp, maxMp(s, a)]).toEqual([SEA_MP, SEA_MP]);
    expect(SEA_MP).toBeGreaterThan(5);
    advance(s, a);
    expect([a.tile, a.mp]).toEqual([at(12, 10), 0]);
    nextTurn(s);
    expect(a.mp).toBe(3);
    advance(s, a);
    expect(a.tile).toBe(at(13, 10));
  });
  it('works for settlers and scouts too, and settlers can found a city overseas', () => {
    const s = world(TWO);
    for (const kind of ['settler', 'scout'] as const) {
      const a = spawn(s, 0, at(9, 10), kind, []);
      orderMove(s, a, at(12, 10));
      expect(atSea(s, a)).toBe(true);
      expect(canFound(s, 0, a.tile)).not.toBeNull();
      nextTurn(s);
      advance(s, a);
      expect(a.tile).toBe(at(12, 10));
      if (kind === 'settler') expect(foundCity(s, a)).not.toBeNull();
    }
  });
  it('shows as reachable exactly what one turn allows', () => {
    const s = world(TWO),
      g = gridOf(s),
      a = army(s, 0, at(9, 10));
    const ashore = reachable(s, a).move;
    expect(ashore.has(at(10, 10))).toBe(true);
    expect(ashore.has(at(11, 10))).toBe(false);
    a.tile = at(10, 10);
    a.mp = SEA_MP;
    const afloat = reachable(s, a).move;
    for (const t of afloat) {
      const b = structuredClone(s),
        c = b.armies[0];
      orderMove(b, c, t);
      expect(c.tile, `tile ${t}`).toBe(t);
    }
    expect(afloat.has(at(12, 10))).toBe(true);
    expect(afloat.has(at(13, 10))).toBe(false);
    expect([...afloat].some((t) => g.dist(t, a.tile) === 6)).toBe(true);
  });
  it('estimates the turns a voyage takes', () => {
    const s = world(TWO);
    const a = army(s, 0, at(8, 10)),
      p = findPath(s, a, at(13, 10))!;
    const guess = marchTurns(s, a, p);
    let turns = 1;
    for (a.path = p; a.tile !== at(13, 10); turns++) {
      advance(s, a);
      if (a.tile === at(13, 10)) break;
      nextTurn(s);
    }
    expect(guess).toBe(turns);
    expect(turns).toBe(3);
  });
  it('gives no rest at sea', () => {
    const s = world(TWO),
      a = army(s, 0, at(10, 10)),
      b = army(s, 0, at(8, 10));
    for (const x of [a, b]) x.regs[0].men = 20;
    nextTurn(s);
    expect(a.regs[0].men).toBe(20);
    expect(b.regs[0].men).toBeGreaterThan(20);
  });
});

describe('technology', () => {
  const far: Rect[] = [
    [5, 8, 8, 12],
    [14, 8, 17, 12],
  ];
  it('opens the coast first and the ocean later', () => {
    const goal = at(14, 10),
      ocean = at(11, 10);
    const none = world(far, ['farming']);
    expect(none.tiles[ocean].t).toBe('ocean');
    expect(stepCost(none, at(9, 10), 0)).toBe(Infinity);
    expect(findPath(none, army(none, 0, at(8, 10)), at(9, 10))).toBeNull();
    const coast = world(far),
      a = army(coast, 0, at(8, 10));
    expect(findPath(coast, a, at(9, 10))).toEqual([at(9, 10)]);
    expect(stepCost(coast, ocean, 0)).toBe(Infinity);
    expect(findPath(coast, a, goal)).toBeNull();
    const both = world(far, ['farming', 'pottery', 'writing', 'bronze', 'archery', 'masonry', 'mathematics']);
    expect(findPath(both, army(both, 0, at(8, 10)), goal)).not.toBeNull();
  });
});

describe('fleets in the way', () => {
  /** A channel one tile wide along row 10, between the only two strips of land. Mountains all round. */
  const channel = (war = true): GameState => {
    const s = world([
      [6, 6, 20, 9],
      [6, 11, 20, 14],
    ]);
    s.tiles.forEach((t, i) => {
      if (![9, 10, 11].includes((i / W) | 0) || i % W < 6 || i % W > 20) t.mountain = true;
    });
    if (war) declareWar(s, 0, 1);
    return s;
  };
  it('cannot be attacked, from the water or from the shore', () => {
    const s = channel();
    const foe = army(s, 1, at(12, 10));
    for (const t of [at(11, 10), at(12, 9)]) {
      const a = army(s, 0, t);
      expect(findPath(s, a, foe.tile)).toBeNull();
      expect(reachable(s, a).attack.has(foe.tile)).toBe(false);
      expect(reachable(s, a).move.has(foe.tile)).toBe(false);
      s.armies = s.armies.filter((x) => x !== a);
    }
  });
  it.each(['army', 'settler', 'scout'] as const)('hold up an enemy %s but never seal a strait', (kind) => {
    const s = channel();
    // Three in a row and no way round by land.
    for (let c = 6; c <= 20; c++) for (const r of [9, 11]) s.tiles[at(c, r)].mountain = true;
    for (const c of [12, 13, 14]) army(s, 1, at(c, 10));
    const a = kind === 'army' ? army(s, 0, at(8, 10)) : spawn(s, 0, at(8, 10), kind, []);
    orderMove(s, a, at(18, 10));
    expect(a.tile, 'stops on contact').toBe(at(11, 10));
    expect(a.mp).toBe(0);
    expect(reachable(s, a).move.size).toBe(0);
    nextTurn(s);
    expect(reachable(s, a).move.has(at(15, 10))).toBe(true);
    expect(reachable(s, a).move.has(at(13, 10))).toBe(false);
    advance(s, a);
    expect(a.tile, 'slips past in one turn').toBe(at(15, 10));
    expect(a.mp).toBe(0);
    nextTurn(s);
    advance(s, a);
    expect(a.tile).toBe(at(18, 10));
  });
  it('let friends and neutrals through without delay', () => {
    const s = channel(false);
    army(s, 1, at(10, 10));
    army(s, 0, at(11, 10));
    const a = army(s, 0, at(9, 10));
    orderMove(s, a, at(14, 10));
    expect([a.tile, a.mp]).toEqual([at(14, 10), 1]);
    expect(findPath(s, a, at(10, 10))).toBeNull();
  });
  it('merge with their own, up to the limit', () => {
    const s = channel();
    const fleet = army(s, 0, at(12, 10), 5),
      a = army(s, 0, at(10, 10), 3);
    expect(orderMove(s, a, fleet.tile)!.merged).toBe(true);
    expect(fleet.regs.length).toBe(8);
  });
  it('capture enemy settlers they catch at sea', () => {
    const s = channel(),
      prey = spawn(s, 1, at(12, 10), 'settler', []),
      a = army(s, 0, at(10, 10));
    orderMove(s, a, prey.tile);
    expect(a.tile).toBe(at(12, 10));
    expect(prey.owner).toBe(0);
  });
  it('do not hold up troops marching along the shore, or the other way round', () => {
    const s = channel();
    army(s, 1, at(12, 10));
    const a = army(s, 0, at(11, 9));
    orderMove(s, a, at(14, 9));
    expect(a.tile).toBe(at(14, 9));
    const t = channel();
    army(t, 1, at(12, 9));
    const b = army(t, 0, at(10, 10));
    orderMove(t, b, at(15, 10));
    expect(b.tile).toBe(at(15, 10));
  });
});

describe('closed borders', () => {
  it('leave the sea open but not the shore', () => {
    const s = world(TWO);
    const c = city(s, 1, at(13, 10));
    for (const i of gridOf(s).within(c.tile, 3)) if (!s.tiles[i].owner) s.tiles[i].owner = c.id;
    const a = army(s, 0, at(9, 10));
    s.tiles[a.tile].owner = 0;
    expect(findPath(s, a, at(11, 10))).not.toBeNull();
    // Being in their waters does not open their land.
    a.tile = at(11, 10);
    expect(findPath(s, a, at(12, 10))).toBeNull();
    declareWar(s, 0, 1);
    expect(findPath(s, a, at(12, 10))).not.toBeNull();
  });
  it('never strand a fleet that has no other shore to go to', () => {
    // A lake inside the land of nation 1.
    const s = world([[5, 5, 15, 15]]);
    for (const t of [at(9, 10), at(10, 10), at(11, 10)]) s.tiles[t].t = 'coast';
    const c = city(s, 1, at(10, 13));
    s.tiles.forEach((t) => {
      if (t.t === 'grass') t.owner = c.id;
    });
    declareWar(s, 0, 1);
    const a = army(s, 0, at(10, 10));
    makePeace(s, 0, 1);
    expect(findPath(s, a, at(8, 10))).not.toBeNull();
    // With one shore of its own it has to use that one.
    s.tiles[at(12, 10)].owner = 0;
    expect(findPath(s, a, at(8, 10))).toBeNull();
    expect(findPath(s, a, at(12, 10))).not.toBeNull();
  });
});

describe('landing attacks', () => {
  const beach = (n = 3): { s: GameState; a: Army; d: Army; e: Encounter } => {
    const s = world([...TWO, HOME]);
    city(s, 1, at(30, 20));
    declareWar(s, 0, 1);
    const a = army(s, 0, at(11, 10), n),
      d = army(s, 1, at(12, 10), n);
    const r = orderMove(s, a, d.tile)!;
    return { s, a, d, e: r.encounter! };
  };
  it('open a land battle in which only the attacker is worse off', () => {
    const { s, e } = beach();
    expect(e.tile).toBe(at(12, 10));
    const sea = buildSetup(s, e);
    armyAt(s, at(11, 10))!.tile = at(13, 10);
    const land = buildSetup(s, e);
    expect(sea.biome).toBe('grass');
    const [m, n] = [sea.sides[0].mods, land.sides[0].mods];
    for (const k of ['atk', 'morale', 'chargeMul', 'ammoMul'] as const) expect(m[k]).toBeLessThan(n[k]);
    expect(sea.sides[1].mods).toEqual(land.sides[1].mods);
    expect(odds(sea)[0] / odds(land)[0]).toBeCloseTo(LANDING_STRENGTH, 1);
    expect(odds(sea)[1]).toBe(odds(land)[1]);
  });
  it('leave a beaten attacker on the ships it came from', () => {
    const { s, a, d, e } = beach();
    fight(s, e, 1);
    expect(s.armies).toContain(a);
    expect([a.tile, d.tile]).toEqual([at(11, 10), at(12, 10)]);
    expect(atSea(s, a)).toBe(true);
    nextTurn(s);
    expect(findPath(s, a, at(9, 10))).not.toBeNull();
  });
  it('put a victorious attacker ashore and drive the defender inland', () => {
    const { s, a, d, e } = beach();
    fight(s, e, 0);
    expect(a.tile).toBe(at(12, 10));
    expect(s.armies).toContain(d);
    expect(isWater(s.tiles[d.tile])).toBe(false);
  });
  it('can take a city', () => {
    const s = world(TWO);
    declareWar(s, 0, 1);
    const c = city(s, 1, at(12, 10)),
      a = army(s, 0, at(11, 10), 8);
    const r = orderMove(s, a, c.tile)!;
    expect(buildSetup(s, r.encounter!).title).toContain('Landing');
    fight(s, r.encounter!, 0);
    expect(c.owner).toBe(0);
    expect(a.tile).toBe(c.tile);
  });
  it('are joined by other ships, which stay out of every other battle', () => {
    const { s, a, d, e } = beach();
    const escort = army(
      s,
      0,
      gridOf(s)
        .adj(d.tile)
        .find((t) => t !== a.tile && isWater(s.tiles[t]))!,
    );
    const theirs = army(
      s,
      1,
      gridOf(s)
        .adj(d.tile)
        .find((t) => isWater(s.tiles[t]) && !armyAt(s, t)) ?? at(11, 12),
    );
    expect(sidesOf(s, e).attHelp).toEqual([escort]);
    expect(sidesOf(s, e).defHelp).not.toContain(theirs);
    a.tile = at(13, 10);
    expect(sidesOf(s, e).attHelp).toEqual([]);
  });
  it('are not launched while slipping past a fleet', () => {
    const s = world(TWO);
    declareWar(s, 0, 1);
    const a = army(s, 0, at(10, 10)),
      d = army(s, 1, at(12, 10));
    // Every tile next to the defender is taken by an enemy fleet.
    for (const t of gridOf(s).adj(d.tile)) if (isWater(s.tiles[t])) army(s, 1, t);
    for (const r of [8, 9, 10, 11, 12])
      for (let c = 12; c <= 16; c++) if (at(c, r) !== d.tile) s.tiles[at(c, r)].mountain = true;
    expect(findPath(s, a, d.tile)).toBeNull();
    expect(reachable(s, a).attack.size).toBe(0);
  });
});

describe('retreat', () => {
  it('never goes into the water: troops with no land behind them are lost', () => {
    const s = world([[10, 10, 11, 10], HOME]);
    city(s, 1, at(30, 20));
    declareWar(s, 0, 1);
    const a = army(s, 0, at(10, 10), 4),
      d = army(s, 1, at(11, 10), 4);
    const r = orderMove(s, a, d.tile)!;
    fight(s, r.encounter!, 0);
    expect(s.armies).not.toContain(d);
    expect(a.tile).toBe(at(11, 10));
  });
  it('does not end on top of somebody else’s settlers', () => {
    const s = world([[9, 10, 11, 10], HOME]);
    city(s, 1, at(30, 20));
    declareWar(s, 0, 1);
    const a = army(s, 0, at(12, 10), 4),
      d = army(s, 1, at(11, 10), 4);
    spawn(s, 0, at(10, 10), 'settler', []);
    fight(s, orderMove(s, a, d.tile)!.encounter!, 0);
    expect(s.armies).not.toContain(d);
  });
});

describe('fog', () => {
  it('routes say nothing about hidden land or water', () => {
    const s = world(TWO);
    const a = army(s, 0, at(7, 10));
    s.explored.fill(0);
    for (const t of gridOf(s).within(a.tile, 3)) s.explored[t] = 1;
    const before = [at(13, 10), at(11, 10), at(7, 20), at(20, 3)].map((t) => findPath(s, a, t, true));
    expect(before.every(Boolean)).toBe(true);
    s.tiles.forEach((t, i) => {
      if (!s.explored[i]) t.t = t.t === 'grass' ? 'ocean' : 'grass';
    });
    const after = [at(13, 10), at(11, 10), at(7, 20), at(20, 3)].map((t) => findPath(s, a, t, true));
    expect(after).toEqual(before);
  });
  it('a march stops when an unknown shore turns up on the way', () => {
    const s = world([
      [2, 10, 8, 10],
      [11, 10, 18, 10],
    ]);
    const a = army(s, 0, at(4, 10));
    s.explored.fill(0);
    for (const t of gridOf(s).within(a.tile, 2)) s.explored[t] = 1;
    const r = orderMove(s, a, at(14, 10), true)!;
    for (let k = 0; k < 6 && a.path.length; k++) {
      nextTurn(s);
      advance(s, a);
    }
    expect(r.encounter).toBeNull();
    expect(atSea(s, a)).toBe(false);
    expect(a.path).toEqual([]);
    // Now that the water is known, the same order takes ship.
    nextTurn(s);
    orderMove(s, a, at(14, 10), true);
    for (let k = 0; k < 8 && a.tile !== at(14, 10) && a.path.length; k++) {
      nextTurn(s);
      advance(s, a);
    }
    expect(a.tile).toBe(at(14, 10));
  });
});

describe('rival nations', () => {
  const hooks = (s: GameState): AiHooks => ({
    move() {},
    async fight(e) {
      const setup = buildSetup(s, e);
      applyOutcome(s, e, setup, autoResolve(s, setup));
    },
    async peaceOffer() {
      return false;
    },
  });
  it('settle good land overseas once their own is full', async () => {
    const s = world([
      [7, 9, 9, 11],
      [12, 8, 16, 12],
    ]);
    city(s, 1, at(8, 10));
    spawn(s, 1, at(9, 10), 'settler', []);
    for (let k = 0; k < 10 && citiesOf(s, 1).length < 2; k++) {
      await aiTurn(s, 1, hooks(s));
      nextTurn(s);
      s.turn++;
    }
    const [, colony] = citiesOf(s, 1);
    expect(colony, 'a second city').toBeDefined();
    expect(colony.tile % W).toBeGreaterThanOrEqual(12);
  });
  it('cross the water to take an enemy city', async () => {
    const s = world(TWO);
    city(s, 1, at(6, 10));
    const goal = city(s, 0, at(14, 10));
    declareWar(s, 0, 1);
    army(s, 1, at(8, 10), 10);
    for (let k = 0; k < 12 && goal.owner === 0; k++) {
      await aiTurn(s, 1, hooks(s));
      nextTurn(s);
      s.turn++;
    }
    expect(goal.owner).toBe(1);
    expect(cityAt(s, goal.tile)).toBe(goal);
  });
});

describe('islands', () => {
  it('lie off every new map, clear of the mainland, some of them beyond the ocean', () => {
    let beyond = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const m = generateMap(44, 30, seed * 7919, 5, 6),
        g = gridFor(44, 30);
      const flood = (from: number, ok: (i: number) => boolean): Set<number> => {
        const seen = new Set([from]),
          todo = [from];
        while (todo.length)
          for (const n of g.adj(todo.pop()!))
            if (!seen.has(n) && ok(n)) {
              seen.add(n);
              todo.push(n);
            }
        return seen;
      };
      const main = flood(m.starts[0], (i) => !isWater(m.tiles[i])),
        coastal = flood(m.starts[0], (i) => m.tiles[i].t !== 'ocean'),
        isles = [...m.tiles.keys()].filter((i) => !isWater(m.tiles[i]) && !main.has(i));
      expect(isles.length).toBeGreaterThan(8);
      if (isles.some((i) => !coastal.has(i))) beyond++;
    }
    expect(beyond).toBeGreaterThan(15);
  });
});
