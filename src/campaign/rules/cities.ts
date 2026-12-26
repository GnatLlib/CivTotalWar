/** Founding, growing and capturing cities. */

import type { Army, City, GameState } from '../types';
import { removeArmy } from './armies';
import { refreshExplored } from './sight';
import { gridOf, citiesOf, armiesOf, tileFaction, civOf, log } from './state';
import { baseYields } from './tiles';

export const MIN_CITY_DIST = 3;

export function canFound(s: GameState, f: number, tile: number): string | null {
  const t = s.tiles[tile],
    o = tileFaction(s, tile);
  if (t.mountain || t.t === 'coast' || t.t === 'ocean') return 'Cities need open land.';
  if (o >= 0 && o !== f) return 'This land belongs to someone else.';
  if (t.camp) return 'Clear the raider camp first.';
  const g = gridOf(s);
  if (s.cities.some((c) => g.dist(c.tile, tile) < MIN_CITY_DIST)) return 'Too close to another city.';
  return null;
}
export function foundCity(s: GameState, a: Army): City | null {
  if (a.kind !== 'settler' || canFound(s, a.owner, a.tile)) return null;
  const f = s.factions[a.owner],
    civ = civOf(s, a.owner);
  const first = f.cityNames === 0;
  const base = civ.cities[f.cityNames % civ.cities.length];
  const c: City = {
    id: s.nextId++,
    name: f.cityNames >= civ.cities.length ? `New ${base}` : base,
    owner: a.owner,
    capitalOf: first ? a.owner : -1,
    palace: first,
    tile: a.tile,
    pop: 1,
    food: 0,
    prod: 0,
    culture: 0,
    queue: [],
    buildings: [],
    focus: 'balanced',
    guard: 1,
    unrest: 0,
  };
  f.cityNames++;
  s.cities.push(c);
  const t = s.tiles[a.tile];
  t.forest = false;
  t.imp = null;
  t.impTurns = 0;
  t.ruin = false;
  for (const i of gridOf(s).within(a.tile, 1)) if (!s.tiles[i].owner) s.tiles[i].owner = c.id;
  t.owner = c.id;
  removeArmy(s, a);
  if (a.owner === 0) refreshExplored(s);
  return c;
}
export function claimNext(s: GameState, c: City): number {
  const g = gridOf(s);
  let best = -1,
    bv = -1;
  for (const i of g.within(c.tile, 3)) {
    if (s.tiles[i].owner || !g.adj(i).some((n) => s.tiles[n].owner === c.id)) continue;
    const y = baseYields(s.tiles[i]);
    const v = y.food + y.prod + y.gold * 0.7 + (s.tiles[i].res ? 3 : 0) - g.dist(i, c.tile) * 1.2 + 5;
    if (v > bv) {
      bv = v;
      best = i;
    }
  }
  return best;
}
export function captureCity(s: GameState, c: City, by: number): void {
  const old = c.owner;
  c.owner = by;
  c.pop = Math.max(1, c.pop - 1);
  c.queue = [];
  c.prod = 0;
  c.food = 0;
  c.guard = 0.25;
  c.unrest = c.buildings.includes('temple') ? 3 : 5;
  if (c.palace) {
    c.palace = false;
    const next = citiesOf(s, old).sort((a, b) => b.pop - a.pop)[0];
    if (next) next.palace = true;
  }
  if (!citiesOf(s, by).some((x) => x.palace)) c.palace = true;
  s.factions[by].gold += 25 + c.pop * 10;
  log(
    s,
    `${civOf(s, by).name} captures ${c.name} from ${civOf(s, old).name}.`,
    by === 0 ? 'good' : old === 0 ? 'bad' : 'war',
    c.tile,
  );
  checkElimination(s, old);
}
export function checkElimination(s: GameState, f: number): void {
  const fac = s.factions[f];
  if (!fac.alive || f === s.raiders) return;
  if (citiesOf(s, f).length || armiesOf(s, f).some((a) => a.kind === 'settler')) return;
  fac.alive = false;
  s.armies = s.armies.filter((a) => a.owner !== f);
  log(s, `${civOf(s, f).name} is no more.`, 'war');
}
