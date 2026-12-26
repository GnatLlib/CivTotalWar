/** Path finding, zones of control and marching. */

import { starter } from '../../data/rosters';
import { TECH } from '../../data/techs';
import { TERRAIN } from '../../data/terrain';
import { ARMY_CAP } from '../../data/units';
import type { Army, GameState, MoveResult } from '../types';
import { makeReg, marchMp, removeArmy, gainGeneralXp } from './armies';
import { atWar } from './diplomacy';
import { atSea, canSail, isWater, SEA_MP, stranded } from './naval';
import { refreshExplored } from './sight';
import { gridOf, withRng, cityAt, armyAt, civilianAt, tileFaction, civOf, log } from './state';

export function stepCost(s: GameState, tile: number, f: number): number {
  const t = s.tiles[tile];
  if (t.mountain) return Infinity;
  if (isWater(t)) return canSail(s, f, tile) ? 1 : Infinity;
  if (cityAt(s, tile)) return 1;
  return 1 + (t.hill ? 1 : 0) + (t.forest && !civOf(s, f).bonus.forestMarch ? 1 : 0);
}

interface Occ {
  mil: Int32Array;
  civ: Int32Array;
  city: Int32Array;
  zoc: Uint8Array;
  /** Faction whose land the army stands on, or -1. Being in foreign waters opens no borders. */
  here: number;
  stranded: boolean;
}
function occupancy(s: GameState, army: Army): Occ {
  const n = s.tiles.length,
    g = gridOf(s),
    f = army.owner;
  const o: Occ = {
    mil: new Int32Array(n).fill(-1),
    civ: new Int32Array(n).fill(-1),
    city: new Int32Array(n).fill(-1),
    zoc: new Uint8Array(n),
    here: atSea(s, army) ? -1 : tileFaction(s, army.tile),
    stranded: stranded(s, army),
  };
  for (const a of s.armies) {
    if (a.kind === 'army') {
      o.mil[a.tile] = a.owner;
      // Ships hold up ships and soldiers hold up soldiers, never each other.
      if (atWar(s, f, a.owner))
        for (const k of g.adj(a.tile)) if (isWater(s.tiles[k]) === atSea(s, a)) o.zoc[k] = 1;
    } else o.civ[a.tile] = a.owner;
  }
  for (const c of s.cities) o.city[c.tile] = c.owner;
  return o;
}

/** Whether an army may enter another faction's land (closed borders in peacetime). The sea is open to all. */
function borderOk(s: GameState, a: Army, o: Occ, tile: number): boolean {
  const f = tileFaction(s, tile);
  return (
    f < 0 ||
    f === a.owner ||
    a.kind === 'scout' ||
    isWater(s.tiles[tile]) ||
    atWar(s, a.owner, f) ||
    o.here === f ||
    o.stranded
  );
}

function blocked(s: GameState, a: Army, o: Occ, tile: number, isDest: boolean, hidden: boolean): boolean {
  if (hidden) return false;
  if (!borderOk(s, a, o, tile)) return true;
  const mil = o.mil[tile],
    civ = o.civ[tile],
    city = o.city[tile];
  if (city >= 0 && city !== a.owner) return !(isDest && a.kind === 'army' && atWar(s, a.owner, city));
  if (a.kind === 'army') {
    // There are no battles on water, so an enemy fleet cannot be a destination.
    if (mil >= 0)
      return !(isDest && (mil === a.owner || (atWar(s, a.owner, mil) && !isWater(s.tiles[tile]))));
    return civ >= 0 && civ !== a.owner && !atWar(s, a.owner, civ);
  }
  if (mil >= 0 && mil !== a.owner) return true;
  return civ >= 0;
}

/**
 * Water that somebody's ships are using: nobody else may stop there, but they may sail through to the
 * next free tile. Going past an enemy fleet takes the whole turn. This is why no fleet can seal a strait
 * for good or shut another one in.
 */
const crowded = (s: GameState, a: Army, o: Occ, tile: number): boolean =>
  isWater(s.tiles[tile]) && blocked(s, a, o, tile, false, false);
const hostileFleet = (s: GameState, a: Army, o: Occ, tile: number): boolean =>
  isWater(s.tiles[tile]) && o.mil[tile] >= 0 && atWar(s, a.owner, o.mil[tile]);
const hostileAt = (a: Army, o: Occ, tile: number): boolean =>
  (o.mil[tile] >= 0 && o.mil[tile] !== a.owner) || (o.city[tile] >= 0 && o.city[tile] !== a.owner);
/** Boarding ships or going ashore, which ends the turn's movement. */
const crossesShore = (s: GameState, from: number, to: number): boolean =>
  isWater(s.tiles[from]) !== isWater(s.tiles[to]);

/**
 * Cheapest route from the army to dest, excluding the start tile. With `fog`, unexplored
 * tiles count as open ground so the route does not leak what is hidden: neither land nor water,
 * so no boarding is planned there either.
 */
export function findPath(s: GameState, a: Army, dest: number, fog = false): number[] | null {
  if (dest === a.tile) return [];
  const g = gridOf(s),
    o = occupancy(s, a);
  const unknown = (i: number): boolean => fog && !s.explored[i];
  if (
    blocked(s, a, o, dest, true, unknown(dest)) ||
    (!unknown(dest) && stepCost(s, dest, a.owner) === Infinity)
  )
    return null;
  // Costs are in points of marching movement. Ships cover more tiles in a turn, and each boarding or
  // landing wastes about half a turn.
  const march = marchMp(a),
    sail = Math.min(1, march / SEA_MP),
    least = s.factions[a.owner].techs.includes(TERRAIN.coast.sail!) ? sail : 1;
  const attack = !unknown(dest) && hostileAt(a, o, dest);
  const cost = new Float64Array(g.size).fill(Infinity),
    from = new Int32Array(g.size).fill(-1);
  const heap: [number, number][] = [[g.dist(a.tile, dest) * least, a.tile]];
  cost[a.tile] = 0;
  while (heap.length) {
    const [pri, cur] = heapPop(heap);
    if (cur === dest) break;
    if (pri > cost[cur] + g.dist(cur, dest) * least + 1e-3) continue;
    const dark = unknown(cur),
      passing = cur !== a.tile && !dark && crowded(s, a, o, cur);
    for (const n of g.neighbours[cur]) {
      if (n < 0) continue;
      const hid = unknown(n);
      let sc = hid ? 1.5 : stepCost(s, n, a.owner);
      if (sc === Infinity) continue;
      if (n === dest) {
        // An attack starts from a tile the army can stand on.
        if (attack && passing) continue;
      } else if (blocked(s, a, o, n, false, hid)) {
        if (!crowded(s, a, o, n)) continue;
        // However many there are in a row, running past them takes one turn.
        if (hostileFleet(s, a, o, n) && !(passing && hostileFleet(s, a, o, cur))) sc += SEA_MP;
      }
      if (!hid) {
        if (isWater(s.tiles[n])) sc *= sail;
        if (!dark && crossesShore(s, cur, n)) sc += march / 2;
      }
      const c = cost[cur] + sc + (o.zoc[n] && n !== dest ? 1 : 0);
      if (c < cost[n]) {
        cost[n] = c;
        from[n] = cur;
        heapPush(heap, [c + g.dist(n, dest) * least, n]);
      }
    }
  }
  if (from[dest] < 0) return null;
  const path: number[] = [];
  for (let i = dest; i !== a.tile; i = from[i]) path.push(i);
  return path.reverse();
}
/** Turns until the army stands at the end of the path, this one included. Unexplored tiles count as open. */
export function marchTurns(s: GameState, a: Army, path: number[]): number {
  let mp = a.mp,
    turns = 1,
    sea = atSea(s, a);
  for (const t of path) {
    if (mp <= 0) {
      turns++;
      mp = sea ? SEA_MP : marchMp(a);
    }
    if (!s.explored[t]) mp -= 1;
    else if (isWater(s.tiles[t]) !== sea) {
      sea = !sea;
      mp = 0;
    } else mp -= stepCost(s, t, a.owner);
  }
  return turns;
}
function heapPush(h: [number, number][], v: [number, number]): void {
  let i = h.push(v) - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (h[p][0] <= h[i][0]) break;
    [h[p], h[i]] = [h[i], h[p]];
    i = p;
  }
}
function heapPop(h: [number, number][]): [number, number] {
  const top = h[0],
    last = h.pop()!;
  if (h.length) {
    h[0] = last;
    for (let i = 0; ;) {
      const l = 2 * i + 1,
        r = l + 1;
      let m = i;
      if (l < h.length && h[l][0] < h[m][0]) m = l;
      if (r < h.length && h[r][0] < h[m][0]) m = r;
      if (m === i) break;
      [h[m], h[i]] = [h[i], h[m]];
      i = m;
    }
  }
  return top;
}

/** Tiles the army can reach this turn; attackable tiles are in `attack`. */
export function reachable(s: GameState, a: Army): { move: Set<number>; attack: Set<number> } {
  const g = gridOf(s),
    o = occupancy(s, a);
  const left = new Map<number, number>([[a.tile, a.mp]]);
  const move = new Set<number>(),
    attack = new Set<number>();
  const open = [a.tile];
  while (open.length) {
    open.sort((x, y) => left.get(x)! - left.get(y)!);
    const cur = open.pop()!,
      mp = left.get(cur)!;
    if (mp <= 0) continue;
    const passing = cur !== a.tile && crowded(s, a, o, cur);
    for (const n of g.neighbours[cur]) {
      if (n < 0) continue;
      const sc = stepCost(s, n, a.owner);
      if (sc === Infinity) continue;
      const pass = crowded(s, a, o, n);
      if (blocked(s, a, o, n, true, false)) {
        if (!pass) continue;
      } else {
        if (hostileAt(a, o, n)) {
          if (!passing) attack.add(n);
          continue;
        }
        move.add(n);
        if (!pass && blocked(s, a, o, n, false, false)) continue;
      }
      let rest = o.zoc[n] || crossesShore(s, cur, n) ? 0 : Math.max(0, mp - sc);
      // A sliver of movement always remains to clear a tile nobody can stop on.
      if (pass) rest = hostileFleet(s, a, o, n) ? SLIVER : Math.max(SLIVER, rest);
      if (rest > (left.get(n) ?? -1)) {
        left.set(n, rest);
        open.push(n);
      }
    }
  }
  move.delete(a.tile);
  return { move, attack };
}
const SLIVER = 1e-3;

/** March along a.path until out of movement, blocked, or in contact with an enemy. */
export function advance(s: GameState, a: Army): MoveResult {
  const res: MoveResult = { steps: [], encounter: null, merged: false };
  while (a.path.length && a.mp > 0) {
    const o = occupancy(s, a);
    // Ships in the way are passed in one go, up to the first tile the army can stop on.
    let passed = 0;
    while (
      passed < a.path.length - 1 &&
      canSail(s, a.owner, a.path[passed]) &&
      crowded(s, a, o, a.path[passed])
    )
      passed++;
    const via = a.path.slice(0, passed),
      next = a.path[passed],
      last = a.path.length === passed + 1;
    const sc = stepCost(s, next, a.owner);
    if (sc === Infinity || blocked(s, a, o, next, last, false) || (passed && hostileAt(a, o, next))) {
      a.path = [];
      res.note = 'The way is blocked.';
      break;
    }
    const mil = armyAt(s, next),
      city = cityAt(s, next);
    if (a.kind === 'army' && ((mil && mil.owner !== a.owner) || (city && city.owner !== a.owner))) {
      a.path = [];
      res.encounter = {
        attacker: a.id,
        tile: next,
        defender: mil && mil.owner !== a.owner ? mil.id : 0,
        city: city?.id ?? 0,
      };
      break;
    }
    const route = [a.tile, ...via, next];
    const halt =
      via.some((t) => hostileFleet(s, a, o, t)) ||
      route.some((t, i) => i && crossesShore(s, route[i - 1], t));
    const mpAfter = halt ? 0 : Math.max(0, a.mp - sc - passed);
    if (a.kind === 'army' && mil) {
      a.path = [];
      const room = ARMY_CAP - mil.regs.length;
      if (room <= 0) {
        res.note = 'That army is already full.';
        break;
      }
      mil.regs.push(...a.regs.splice(0, room));
      if (a.general.level > mil.general.level) [mil.general, a.general] = [a.general, mil.general];
      mil.mp = Math.min(mil.mp, mpAfter);
      mil.resting = false;
      if (!a.regs.length) {
        removeArmy(s, a);
        res.steps.push(...via, next);
        res.merged = true;
      } else res.note = 'Only some regiments fit in that army.';
      break;
    }
    a.path.splice(0, passed + 1);
    a.tile = next;
    a.mp = o.zoc[next] ? 0 : mpAfter;
    res.steps.push(...via, next);
    enterTile(s, a);
    if (a.owner === 0) {
      const planned = boardings(s, a);
      refreshExplored(s);
      // Nobody takes to the ships because of a gap in the player's map.
      if (s.factions[0].human && boardings(s, a) > planned) {
        a.path = [];
        res.note = 'There is unexpected water ahead. Give new orders.';
      }
    }
  }
  return res;
}
/** Times the army will board ships on the rest of its path, as far as the player's map shows. */
function boardings(s: GameState, a: Army): number {
  const p = [a.tile, ...a.path];
  return p.filter(
    (t, i) =>
      i && s.explored[t] && s.explored[p[i - 1]] && isWater(s.tiles[t]) && !isWater(s.tiles[p[i - 1]]),
  ).length;
}

function enterTile(s: GameState, a: Army): void {
  const t = s.tiles[a.tile],
    f = s.factions[a.owner];
  if (a.kind === 'army') {
    const civ = civilianAt(s, a.tile);
    if (civ && atWar(s, a.owner, civ.owner)) {
      if (civ.kind === 'settler' && a.owner !== s.raiders) {
        if (a.owner === 0 || civ.owner === 0)
          log(
            s,
            `${civOf(s, a.owner).name} captures ${civOf(s, civ.owner).adj} settlers.`,
            a.owner === 0 ? 'good' : 'bad',
            a.tile,
          );
        civ.owner = a.owner;
        civ.path = [];
        civ.mp = 0;
      } else {
        if (civ.owner === 0)
          log(
            s,
            `Your ${civ.kind === 'scout' ? 'scouts' : 'settlers'} were caught by ${civOf(s, a.owner).name}.`,
            'bad',
            a.tile,
          );
        removeArmy(s, civ);
      }
    }
    if (t.camp && a.owner !== s.raiders) {
      t.camp = false;
      f.gold += 60;
      gainGeneralXp(a, 30);
      if (f.human) log(s, 'Raider camp burned. You recover 60 gold.', 'good', a.tile);
    }
  }
  if (t.ruin && a.owner !== s.raiders) {
    t.ruin = false;
    const roll = withRng(s, (r) => r.next());
    if (roll < 0.4 || (a.kind !== 'army' && roll > 0.7)) {
      f.gold += 50;
      if (f.human) log(s, 'Your people find 50 gold in the ruins.', 'good', a.tile);
    } else if (roll < 0.7 && f.research) {
      f.progress[f.research] = (f.progress[f.research] ?? 0) + 25;
      if (f.human) log(s, `Old tablets speed your work on ${TECH[f.research].name}.`, 'good', a.tile);
    } else if (a.kind === 'army' && a.regs.length < ARMY_CAP) {
      const exiles = starter(f.civ);
      a.regs.push(makeReg(s, exiles.id, 1));
      if (f.human) log(s, `Exiles in the ruins join your army: ${exiles.name}.`, 'good', a.tile);
    } else {
      f.gold += 40;
      if (f.human) log(s, 'Your people find 40 gold in the ruins.', 'good', a.tile);
    }
  }
}

export function orderMove(s: GameState, a: Army, dest: number, fog = false): MoveResult | null {
  const p = findPath(s, a, dest, fog);
  if (!p) return null;
  a.path = p;
  a.resting = false;
  return advance(s, a);
}
