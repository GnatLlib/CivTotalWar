/** Path finding, zones of control and marching. */

import { TECH } from '../../data/techs';
import { ARMY_CAP } from '../../data/units';
import type { Army, GameState, MoveResult } from '../types';
import { makeReg, removeArmy, gainGeneralXp } from './armies';
import { atWar } from './diplomacy';
import { refreshExplored } from './sight';
import { gridOf, withRng, cityAt, armyAt, civilianAt, tileFaction, civOf, log } from './state';

export function stepCost(s: GameState, tile: number, f: number): number {
  const t = s.tiles[tile];
  if (t.mountain || t.t === 'ocean' || t.t === 'coast') return Infinity;
  if (cityAt(s, tile)) return 1;
  return 1 + (t.hill ? 1 : 0) + (t.forest && s.factions[f].civ !== 'gaul' ? 1 : 0);
}

interface Occ {
  mil: Int32Array;
  civ: Int32Array;
  city: Int32Array;
  zoc: Uint8Array;
}
function occupancy(s: GameState, f: number): Occ {
  const n = s.tiles.length,
    g = gridOf(s);
  const o: Occ = {
    mil: new Int32Array(n).fill(-1),
    civ: new Int32Array(n).fill(-1),
    city: new Int32Array(n).fill(-1),
    zoc: new Uint8Array(n),
  };
  for (const a of s.armies) {
    if (a.kind === 'army') {
      o.mil[a.tile] = a.owner;
      if (atWar(s, f, a.owner)) for (const k of g.adj(a.tile)) o.zoc[k] = 1;
    } else o.civ[a.tile] = a.owner;
  }
  for (const c of s.cities) o.city[c.tile] = c.owner;
  return o;
}

/** Whether faction f may enter another faction's land (closed borders in peacetime). */
function borderOk(s: GameState, a: Army, tile: number, here: number): boolean {
  const o = tileFaction(s, tile);
  return o < 0 || o === a.owner || a.kind === 'scout' || atWar(s, a.owner, o) || here === o;
}

function blocked(
  s: GameState,
  a: Army,
  o: Occ,
  tile: number,
  isDest: boolean,
  here: number,
  hidden: boolean,
): boolean {
  if (hidden) return false;
  if (!borderOk(s, a, tile, here)) return true;
  const mil = o.mil[tile],
    civ = o.civ[tile],
    city = o.city[tile];
  if (city >= 0 && city !== a.owner) return !(isDest && a.kind === 'army' && atWar(s, a.owner, city));
  if (a.kind === 'army') {
    if (mil >= 0) return !(isDest && (mil === a.owner || atWar(s, a.owner, mil)));
    return civ >= 0 && civ !== a.owner && !atWar(s, a.owner, civ);
  }
  if (mil >= 0 && mil !== a.owner) return true;
  return civ >= 0;
}

/**
 * Cheapest route from the army to dest, excluding the start tile. With `fog`, unexplored
 * tiles count as open ground so the route does not leak what is hidden.
 */
export function findPath(s: GameState, a: Army, dest: number, fog = false): number[] | null {
  if (dest === a.tile) return [];
  const g = gridOf(s),
    o = occupancy(s, a.owner),
    here = tileFaction(s, a.tile);
  const unknown = (i: number): boolean => fog && !s.explored[i];
  if (
    blocked(s, a, o, dest, true, here, unknown(dest)) ||
    (!unknown(dest) && stepCost(s, dest, a.owner) === Infinity)
  )
    return null;
  const cost = new Float32Array(g.size).fill(Infinity),
    from = new Int32Array(g.size).fill(-1);
  const heap: [number, number][] = [[g.dist(a.tile, dest), a.tile]];
  cost[a.tile] = 0;
  while (heap.length) {
    const [pri, cur] = heapPop(heap);
    if (cur === dest) break;
    if (pri > cost[cur] + g.dist(cur, dest) + 1e-3) continue;
    for (const n of g.neighbours[cur]) {
      if (n < 0) continue;
      const hid = unknown(n);
      const sc = hid ? 1.5 : stepCost(s, n, a.owner);
      if (sc === Infinity || (n !== dest && blocked(s, a, o, n, false, here, hid))) continue;
      const c = cost[cur] + sc + (o.zoc[n] && n !== dest ? 1 : 0);
      if (c < cost[n]) {
        cost[n] = c;
        from[n] = cur;
        heapPush(heap, [c + g.dist(n, dest), n]);
      }
    }
  }
  if (from[dest] < 0) return null;
  const path: number[] = [];
  for (let i = dest; i !== a.tile; i = from[i]) path.push(i);
  return path.reverse();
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
    o = occupancy(s, a.owner),
    here = tileFaction(s, a.tile);
  const left = new Map<number, number>([[a.tile, a.mp]]);
  const move = new Set<number>(),
    attack = new Set<number>();
  const open = [a.tile];
  while (open.length) {
    open.sort((x, y) => left.get(x)! - left.get(y)!);
    const cur = open.pop()!,
      mp = left.get(cur)!;
    if (mp <= 0) continue;
    for (const n of g.neighbours[cur]) {
      if (n < 0) continue;
      const sc = stepCost(s, n, a.owner);
      if (sc === Infinity || blocked(s, a, o, n, true, here, false)) continue;
      const hostile = (o.mil[n] >= 0 && o.mil[n] !== a.owner) || (o.city[n] >= 0 && o.city[n] !== a.owner);
      if (hostile) {
        attack.add(n);
        continue;
      }
      move.add(n);
      if (blocked(s, a, o, n, false, here, false)) continue;
      const rest = o.zoc[n] ? 0 : Math.max(0, mp - sc);
      if (rest > (left.get(n) ?? -1)) {
        left.set(n, rest);
        open.push(n);
      }
    }
  }
  move.delete(a.tile);
  return { move, attack };
}

/** March along a.path until out of movement, blocked, or in contact with an enemy. */
export function advance(s: GameState, a: Army): MoveResult {
  const res: MoveResult = { steps: [], encounter: null, merged: false };
  while (a.path.length && a.mp > 0) {
    const next = a.path[0],
      last = a.path.length === 1;
    const o = occupancy(s, a.owner);
    const sc = stepCost(s, next, a.owner);
    if (sc === Infinity || blocked(s, a, o, next, last, tileFaction(s, a.tile), false)) {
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
    if (a.kind === 'army' && mil) {
      a.path = [];
      const room = ARMY_CAP - mil.regs.length;
      if (room <= 0) {
        res.note = 'That army is already full.';
        break;
      }
      const mpAfter = Math.max(0, a.mp - sc);
      mil.regs.push(...a.regs.splice(0, room));
      if (a.general.level > mil.general.level) [mil.general, a.general] = [a.general, mil.general];
      mil.mp = Math.min(mil.mp, mpAfter);
      mil.resting = false;
      if (!a.regs.length) {
        removeArmy(s, a);
        res.steps.push(next);
        res.merged = true;
      } else res.note = 'Only some regiments fit in that army.';
      break;
    }
    a.path.shift();
    a.tile = next;
    a.mp = o.zoc[next] ? 0 : Math.max(0, a.mp - sc);
    res.steps.push(next);
    enterTile(s, a);
    if (a.owner === 0) refreshExplored(s);
  }
  return res;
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
      a.regs.push(makeReg(s, 'warband', 1));
      if (f.human) log(s, 'Exiles in the ruins join your army as a Warband.', 'good', a.tile);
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
