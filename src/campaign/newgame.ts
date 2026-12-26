import { CIVS } from '../data/civs';
import { startingArmy } from '../data/rosters';
import { Rng } from '../core/rng';
import { generateMap } from './mapgen';
import { gridOf, log, makeReg, refreshExplored, spawn, withRng } from './rules';
import type { Faction, GameState, NewGame } from './types';

export const SAVE_VERSION = 1;
const SIZES = { small: [34, 24], standard: [44, 30], large: [56, 38] } as const;

export function newGame(o: NewGame): GameState {
  const [w, h] = SIZES[o.size];
  const rng = new Rng(o.seed);
  const others = rng.shuffle(CIVS.filter((c) => c.id !== o.civ)).slice(0, o.rivals);
  const civs = [o.civ, ...others.map((c) => c.id)];
  const n = civs.length;
  const map = generateMap(w, h, o.seed, n, Math.round((w * h) / 190));

  const factions: Faction[] = [...civs, 'raiders'].map((civ, id) => ({
    id,
    civ,
    human: id === 0,
    alive: true,
    gold: id === n ? 0 : 90,
    techs: ['farming'],
    research: null,
    progress: {},
    cityNames: 0,
    autoImprove: false,
  }));
  const s: GameState = {
    version: SAVE_VERSION,
    seed: o.seed,
    rng: o.seed ^ 0x9e3779b9,
    turn: 1,
    maxTurns: 150,
    difficulty: o.difficulty,
    w,
    h,
    tiles: map.tiles,
    factions,
    raiders: n,
    rel: {},
    cities: [],
    armies: [],
    nextId: 1,
    explored: new Array(w * h).fill(0),
    log: [],
    winner: null,
  };
  map.starts.forEach((tile, f) => {
    spawn(s, f, tile, 'settler', []);
    spawn(
      s,
      f,
      tile,
      'army',
      startingArmy(civs[f]).map((d) => makeReg(s, d.id)),
    );
    const side = gridOf(s)
      .adj(tile)
      .find((t) => !s.tiles[t].mountain && s.tiles[t].t !== 'coast' && s.tiles[t].t !== 'ocean');
    if (side !== undefined) spawn(s, f, side, 'scout', []);
  });
  for (const c of map.camps) {
    const k = withRng(s, (r) => 2 + r.int(2));
    spawn(
      s,
      n,
      c,
      'army',
      Array.from({ length: k }, () => makeReg(s, 'warband', 0, 0.8)),
    );
  }
  refreshExplored(s);
  log(s, 'Your people are ready to settle. Found your capital.', 'good', map.starts[0]);
  return s;
}
