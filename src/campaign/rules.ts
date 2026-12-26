import { gridFor, type HexGrid } from '../core/hex';
import { clamp } from '../core/noise';
import { Rng } from '../core/rng';
import { BUILDING, BUILDINGS, type BuildingDef } from '../data/buildings';
import { CIV } from '../data/civs';
import { TECHS, TECH } from '../data/techs';
import { IMPROVEMENT, RESOURCE, TERRAIN, type ImprovementId, type Yields } from '../data/terrain';
import { ARMY_CAP, RECRUITABLE, UNITS, type UnitDef } from '../data/units';
import type { Army, City, Encounter, Faction, GameState, LogKind, MoveResult, QueueItem, Regiment, Relation, Tile } from './types';

export const SETTLER_COST = 45;
export const SCOUT_COST = 18;
export const IMPROVE_COST = 35;
export const IMPROVE_TURNS = 3;
export const MIN_CITY_DIST = 3;

export const gridOf = (s: GameState): HexGrid => gridFor(s.w, s.h);

/** Run fn with the state's RNG and store the advanced state back. */
export function withRng<T>(s: GameState, fn: (r: Rng) => T): T {
  const r = new Rng(s.rng);
  const v = fn(r);
  s.rng = r.state;
  return v;
}

export const cityAt = (s: GameState, tile: number): City | undefined => s.cities.find((c) => c.tile === tile);
export const cityById = (s: GameState, id: number): City | undefined => s.cities.find((c) => c.id === id);
export const armyById = (s: GameState, id: number): Army | undefined => s.armies.find((a) => a.id === id);
export const armyAt = (s: GameState, tile: number): Army | undefined => s.armies.find((a) => a.tile === tile && a.kind === 'army');
export const civilianAt = (s: GameState, tile: number): Army | undefined => s.armies.find((a) => a.tile === tile && a.kind !== 'army');
export const citiesOf = (s: GameState, f: number): City[] => s.cities.filter((c) => c.owner === f);
export const armiesOf = (s: GameState, f: number): Army[] => s.armies.filter((a) => a.owner === f);
export const tileFaction = (s: GameState, tile: number): number => {
  const id = s.tiles[tile].owner;
  return id ? cityById(s, id)?.owner ?? -1 : -1;
};
export const civOf = (s: GameState, f: number) => CIV[s.factions[f].civ];

export function log(s: GameState, text: string, kind: LogKind = 'info', tile = -1): void {
  s.log.push({ turn: s.turn, text, kind, tile });
  if (s.log.length > 120) s.log.splice(0, s.log.length - 120);
}

// ---------- diplomacy ----------

const RAIDER_REL: Relation = { war: true, since: 0, opinion: -100, trade: false };
export function rel(s: GameState, a: number, b: number): Relation {
  if (a === s.raiders || b === s.raiders) return RAIDER_REL;
  const k = a < b ? `${a}-${b}` : `${b}-${a}`;
  return (s.rel[k] ??= { war: false, since: 1, opinion: 0, trade: false });
}
export const atWar = (s: GameState, a: number, b: number): boolean => a !== b && rel(s, a, b).war;

export function declareWar(s: GameState, a: number, b: number): void {
  const r = rel(s, a, b);
  if (r.war) return;
  Object.assign(r, { war: true, trade: false, since: s.turn, opinion: Math.min(r.opinion - 40, -30) });
  log(s, `${civOf(s, a).name} declares war on ${civOf(s, b).name}.`, 'war');
}
export function makePeace(s: GameState, a: number, b: number): void {
  const r = rel(s, a, b);
  Object.assign(r, { war: false, since: s.turn, opinion: Math.max(r.opinion, -10) });
  for (const arm of s.armies) if (arm.owner === a || arm.owner === b) arm.path = [];
  log(s, `${civOf(s, a).name} and ${civOf(s, b).name} make peace.`, 'good');
}

// ---------- yields ----------

export function baseYields(t: Tile): Yields {
  if (t.mountain) return { food: 0, prod: 0, gold: 0 };
  const y = { ...TERRAIN[t.t].y };
  if (t.hill) y.prod += 1;
  if (t.forest) y.prod += 1;
  if (t.res) for (const [k, v] of Object.entries(RESOURCE[t.res].y)) y[k as keyof Yields] += v!;
  return y;
}
export function tileYields(s: GameState, tile: number): Yields {
  const t = s.tiles[tile], y = baseYields(t);
  if (t.imp && t.impTurns === 0) {
    for (const [k, v] of Object.entries(IMPROVEMENT[t.imp].y)) y[k as keyof Yields] += v!;
    const f = tileFaction(s, tile);
    if (f >= 0) {
      const techs = s.factions[f].techs;
      if (t.imp === 'mine' && techs.includes('iron')) y.prod += 1;
      if (techs.includes('guilds')) {
        if (y.food >= y.prod) y.food += 1;
        else y.prod += 1;
      }
    }
  }
  return y;
}
/** The one improvement that suits a tile, or null. */
export function improvementFor(t: Tile): ImprovementId | null {
  if (t.mountain || t.t === 'snow' || t.t === 'ocean') return null;
  switch (t.res) {
    case 'fish': return 'boats';
    case 'cattle': case 'horses': return 'pasture';
    case 'deer': return 'camp';
    case 'wine': return 'vineyard';
    case 'stone': return 'quarry';
    case 'iron': case 'gold': return 'mine';
    case 'wheat': return 'farm';
  }
  if (t.t === 'coast') return null;
  if (t.forest) return 'lumber';
  if (t.hill) return 'mine';
  return t.t === 'tundra' || t.t === 'desert' ? null : 'farm';
}
export function canImprove(s: GameState, f: number, tile: number): { ok: boolean; why: string; imp: ImprovementId | null } {
  const t = s.tiles[tile], imp = improvementFor(t);
  if (tileFaction(s, tile) !== f || cityAt(s, tile)) return { ok: false, why: '', imp };
  if (!imp || t.imp) return { ok: false, why: '', imp };
  const def = IMPROVEMENT[imp];
  if (!s.factions[f].techs.includes(def.tech)) return { ok: false, why: `Needs ${TECH[def.tech].name}`, imp };
  if (s.factions[f].gold < IMPROVE_COST) return { ok: false, why: `Needs ${IMPROVE_COST} gold`, imp };
  return { ok: true, why: '', imp };
}
export function improve(s: GameState, f: number, tile: number): boolean {
  const c = canImprove(s, f, tile);
  if (!c.ok) return false;
  s.factions[f].gold -= IMPROVE_COST;
  s.tiles[tile].imp = c.imp;
  s.tiles[tile].impTurns = IMPROVE_TURNS;
  return true;
}

export interface CityReport {
  food: number; prod: number; gold: number; sci: number; culture: number;
  worked: number[];
  /** Food left after feeding the population. */
  surplus: number;
  need: number;
  /** Turns until the city grows; Infinity if it does not. */
  growIn: number;
}
export const growthNeed = (pop: number): number => Math.round(12 + 6 * (pop - 1) + Math.pow(pop - 1, 1.6));
export const cultureNeed = (owned: number): number => 10 + 5 * Math.max(0, owned - 7);

export const cityTiles = (s: GameState, c: City): number[] => {
  const out: number[] = [];
  for (const i of gridOf(s).within(c.tile, 3)) if (s.tiles[i].owner === c.id) out.push(i);
  return out;
};
const aiBonus = (s: GameState, f: number): number =>
  s.factions[f].human || f === s.raiders ? 1 : { easy: 0.8, normal: 1.05, hard: 1.35 }[s.difficulty];

export function cityReport(s: GameState, c: City): CityReport {
  const f = s.factions[c.owner];
  let food = 2, prod = 2, gold = 1, sci = c.pop, culture = 1;
  let pP = 0, gP = 0, sP = 0;
  if (c.palace) { prod += 2; gold += 4; sci += 3; culture += 1; }
  if (f.techs.includes('philosophy')) sci += 2;
  if (f.civ === 'egypt') food += 2;
  for (const id of c.buildings) {
    const b = BUILDING[id];
    food += b.food ?? 0; prod += b.prod ?? 0; gold += (b.gold ?? 0) - b.upkeep; sci += b.sci ?? 0; culture += b.culture ?? 0;
    pP += b.prodPct ?? 0; gP += b.goldPct ?? 0; sP += b.sciPct ?? 0;
  }
  if (f.civ === 'carthage') gP += 20;

  // Citizens take the best tiles one at a time, weighting food by how hungry the city is.
  const pool = cityTiles(s, c).filter((i) => i !== c.tile).map((i) => ({ i, y: tileYields(s, i) }));
  const worked: number[] = [];
  const w = { balanced: [1, 1.05, 0.7], food: [1.8, 0.8, 0.5], prod: [0.8, 2, 0.5], gold: [0.8, 0.8, 2] }[c.focus];
  for (let n = 0; n < c.pop && pool.length; n++) {
    const hungry = food < (n + 1) * 2 + 1 ? 1.7 : 1;
    let bi = 0, bv = -1;
    pool.forEach(({ y }, k) => {
      const v = y.food * w[0] * hungry + y.prod * w[1] + y.gold * w[2];
      if (v > bv) { bv = v; bi = k; }
    });
    const { i, y } = pool.splice(bi, 1)[0];
    worked.push(i);
    food += y.food; prod += y.prod; gold += y.gold;
  }
  gold += c.pop * 0.5;
  const bonus = aiBonus(s, c.owner), calm = c.unrest > 0 ? 0.35 : 1;
  prod *= (1 + pP / 100) * bonus * calm;
  sci *= (1 + sP / 100) * bonus * calm;
  if (gold > 0) gold *= (1 + gP / 100) * bonus * calm;
  const surplus = food - c.pop * 2, need = growthNeed(c.pop);
  return {
    food, prod: Math.max(1, prod), gold, sci, culture, worked, surplus, need,
    growIn: surplus > 0 ? Math.max(1, Math.ceil((need - c.food) / surplus)) : Infinity,
  };
}

export function armyUpkeep(s: GameState, f: number): number {
  let u = 0;
  for (const a of s.armies) if (a.owner === f) for (const r of a.regs) u += UNITS[r.type].upkeep;
  u = Math.max(0, u - 3);
  return s.factions[f].techs.includes('banking') ? u * 0.75 : u;
}
export const tradeValue = (s: GameState, f: number): number => (s.factions[f].techs.includes('currency') ? 5 : 3);

export interface FactionReport { gold: number; sci: number; upkeep: number; trade: number; cityGold: number }
export function factionReport(s: GameState, f: number): FactionReport {
  let cityGold = 0, sci = 0, trade = 0;
  for (const c of citiesOf(s, f)) {
    const r = cityReport(s, c);
    cityGold += r.gold;
    sci += r.sci;
  }
  for (const o of s.factions) if (o.id !== f && o.id !== s.raiders && o.alive && rel(s, f, o.id).trade) trade += tradeValue(s, f);
  const upkeep = armyUpkeep(s, f);
  return { gold: cityGold + trade - upkeep, sci, upkeep, trade, cityGold };
}

// ---------- research and production ----------

export const canResearch = (f: Faction, id: string): boolean => !f.techs.includes(id) && TECH[id].req.every((r) => f.techs.includes(r));
export function setResearch(f: Faction, id: string): void {
  if (!canResearch(f, id)) return;
  f.research = id;
  if (f.progress.spare) { f.progress[id] = (f.progress[id] ?? 0) + f.progress.spare; delete f.progress.spare; }
}
export const researchable = (f: Faction) => TECHS.filter((t) => canResearch(f, t.id));

export function hasResource(s: GameState, f: number, res: 'iron' | 'horses'): boolean {
  return s.tiles.some((t, i) => t.res === res && t.imp !== null && t.impTurns === 0 && tileFaction(s, i) === f);
}
export function unitCost(s: GameState, c: City, def: UnitDef): number {
  let k = 1;
  if (def.cls === 'cavalry') { if (c.buildings.includes('stables')) k -= 0.2; }
  else if (def.cls !== 'siege') {
    if (c.buildings.includes('barracks')) k -= 0.15;
    if (s.factions[c.owner].civ === 'rome') k -= 0.15;
  }
  if (def.needs && !hasResource(s, c.owner, def.needs)) k += 0.5;
  return Math.round(def.cost * k);
}
export function itemCost(s: GameState, c: City, it: QueueItem): number {
  if (it.kind === 'building') return BUILDING[it.id].cost;
  if (it.id === 'settler') return SETTLER_COST;
  if (it.id === 'scout') return SCOUT_COST;
  return unitCost(s, c, UNITS[it.id]);
}
export const itemName = (it: QueueItem): string =>
  it.kind === 'building' ? BUILDING[it.id].name : it.id === 'settler' ? 'Settlers' : it.id === 'scout' ? 'Scouts' : UNITS[it.id].name;
export function availableUnits(s: GameState, f: number): UnitDef[] {
  const t = s.factions[f].techs;
  return RECRUITABLE.filter((d) => !d.tech || t.includes(d.tech));
}
export function availableBuildings(s: GameState, c: City): BuildingDef[] {
  const t = s.factions[c.owner].techs;
  return BUILDINGS.filter((b) => (!b.tech || t.includes(b.tech)) && !c.buildings.includes(b.id) && !c.queue.some((q) => q.kind === 'building' && q.id === b.id));
}
export function buyCost(s: GameState, c: City): number {
  const it = c.queue[0];
  return it ? Math.ceil(Math.max(0, itemCost(s, c, it) - c.prod) * 2.4 + 10) : 0;
}
export function buyItem(s: GameState, c: City): boolean {
  const cost = buyCost(s, c), f = s.factions[c.owner];
  if (!c.queue.length || c.unrest > 0 || f.gold < cost) return false;
  const it = c.queue[0];
  if (!canComplete(s, c, it)) return false;
  f.gold -= cost;
  c.prod = 0;
  c.queue.shift();
  completeItem(s, c, it);
  return true;
}
/** Items can finish but have nowhere to go (full garrison) or need a bigger city. */
export function canComplete(s: GameState, c: City, it: QueueItem): boolean {
  if (it.kind === 'building') return true;
  if (it.id === 'settler') return c.pop >= 2 && !civilianAt(s, c.tile);
  if (it.id === 'scout') return !civilianAt(s, c.tile);
  const a = armyAt(s, c.tile);
  return !a || a.regs.length < ARMY_CAP;
}
export function completeItem(s: GameState, c: City, it: QueueItem): void {
  if (it.kind === 'building') { c.buildings.push(it.id); return; }
  if (it.id === 'settler' || it.id === 'scout') {
    if (it.id === 'settler') c.pop -= 1;
    spawn(s, c.owner, c.tile, it.id, []);
    return;
  }
  const def = UNITS[it.id];
  const xp = (def.cls === 'cavalry' && c.buildings.includes('stables')) || (def.cls !== 'cavalry' && c.buildings.includes('barracks')) ? 2 : 0;
  const reg: Regiment = { id: s.nextId++, type: it.id, men: def.men, xp };
  const a = armyAt(s, c.tile);
  if (a) a.regs.push(reg);
  else spawn(s, c.owner, c.tile, 'army', [reg]);
}

// ---------- armies ----------

export function newGeneralName(s: GameState, f: number): string {
  const names = civOf(s, f).generals, used = new Set(armiesOf(s, f).map((a) => a.general.name));
  const free = names.filter((n) => !used.has(n));
  return withRng(s, (r) => (free.length ? r.pick(free) : `${r.pick(names)} the Younger`));
}
export function spawn(s: GameState, owner: number, tile: number, kind: Army['kind'], regs: Regiment[]): Army {
  const a: Army = { id: s.nextId++, owner, tile, kind, mp: 0, regs, general: { name: '', level: 1, xp: 0 }, path: [], resting: false };
  if (kind === 'army') a.general.name = newGeneralName(s, owner);
  a.mp = maxMp(a);
  s.armies.push(a);
  return a;
}
export const makeReg = (s: GameState, type: string, xp = 0, frac = 1): Regiment => ({ id: s.nextId++, type, men: Math.round(UNITS[type].men * frac), xp });
export const maxMp = (a: Army): number =>
  a.kind === 'scout' ? 5 : a.kind === 'settler' ? 3 : a.regs.length ? Math.min(...a.regs.map((r) => UNITS[r.type].mp)) : 3;
export const regPower = (r: Regiment): number => UNITS[r.type].power * (r.men / UNITS[r.type].men) * (1 + r.xp * 0.05);
export const armyPower = (a: Army): number => a.regs.reduce((n, r) => n + regPower(r), 0) * (1 + a.general.level * 0.04);
export const armyMen = (a: Army): number => a.regs.reduce((n, r) => n + r.men, 0);
export const removeArmy = (s: GameState, a: Army): void => { s.armies = s.armies.filter((x) => x !== a); };

export function militia(c: City): number {
  return 2 + Math.floor(c.pop / 3) + (c.buildings.includes('walls') ? 2 : 0);
}
/** Strength an attacker would face at a tile. */
export function defencePower(s: GameState, tile: number): number {
  const a = armyAt(s, tile), c = cityAt(s, tile), t = s.tiles[tile];
  let p = a ? armyPower(a) : 0;
  if (c) p = (p + militia(c) * UNITS.militia.power * c.guard) * (c.buildings.includes('walls') ? 1.55 : 1.15);
  else p *= (t.hill ? 1.15 : 1) * (t.forest ? 1.08 : 1);
  return p;
}
export function stepCost(s: GameState, tile: number, f: number): number {
  const t = s.tiles[tile];
  if (t.mountain || t.t === 'ocean' || t.t === 'coast') return Infinity;
  if (cityAt(s, tile)) return 1;
  return 1 + (t.hill ? 1 : 0) + (t.forest && s.factions[f].civ !== 'gaul' ? 1 : 0);
}

interface Occ { mil: Int32Array; civ: Int32Array; city: Int32Array; zoc: Uint8Array }
function occupancy(s: GameState, f: number): Occ {
  const n = s.tiles.length, g = gridOf(s);
  const o: Occ = { mil: new Int32Array(n).fill(-1), civ: new Int32Array(n).fill(-1), city: new Int32Array(n).fill(-1), zoc: new Uint8Array(n) };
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

function blocked(s: GameState, a: Army, o: Occ, tile: number, isDest: boolean, here: number, hidden: boolean): boolean {
  if (hidden) return false;
  if (!borderOk(s, a, tile, here)) return true;
  const mil = o.mil[tile], civ = o.civ[tile], city = o.city[tile];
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
  const g = gridOf(s), o = occupancy(s, a.owner), here = tileFaction(s, a.tile);
  const unknown = (i: number): boolean => fog && !s.explored[i];
  if (blocked(s, a, o, dest, true, here, unknown(dest)) || (!unknown(dest) && stepCost(s, dest, a.owner) === Infinity)) return null;
  const cost = new Float32Array(g.size).fill(Infinity), from = new Int32Array(g.size).fill(-1);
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
  const top = h[0], last = h.pop()!;
  if (h.length) {
    h[0] = last;
    for (let i = 0; ;) {
      const l = 2 * i + 1, r = l + 1;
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
  const g = gridOf(s), o = occupancy(s, a.owner), here = tileFaction(s, a.tile);
  const left = new Map<number, number>([[a.tile, a.mp]]);
  const move = new Set<number>(), attack = new Set<number>();
  const open = [a.tile];
  while (open.length) {
    open.sort((x, y) => left.get(x)! - left.get(y)!);
    const cur = open.pop()!, mp = left.get(cur)!;
    if (mp <= 0) continue;
    for (const n of g.neighbours[cur]) {
      if (n < 0) continue;
      const sc = stepCost(s, n, a.owner);
      if (sc === Infinity || blocked(s, a, o, n, true, here, false)) continue;
      const hostile = (o.mil[n] >= 0 && o.mil[n] !== a.owner) || (o.city[n] >= 0 && o.city[n] !== a.owner);
      if (hostile) { attack.add(n); continue; }
      move.add(n);
      if (blocked(s, a, o, n, false, here, false)) continue;
      const rest = o.zoc[n] ? 0 : Math.max(0, mp - sc);
      if (rest > (left.get(n) ?? -1)) { left.set(n, rest); open.push(n); }
    }
  }
  move.delete(a.tile);
  return { move, attack };
}

/** March along a.path until out of movement, blocked, or in contact with an enemy. */
export function advance(s: GameState, a: Army): MoveResult {
  const res: MoveResult = { steps: [], encounter: null, merged: false };
  while (a.path.length && a.mp > 0) {
    const next = a.path[0], last = a.path.length === 1;
    const o = occupancy(s, a.owner);
    const sc = stepCost(s, next, a.owner);
    if (sc === Infinity || blocked(s, a, o, next, last, tileFaction(s, a.tile), false)) { a.path = []; res.note = 'The way is blocked.'; break; }
    const mil = armyAt(s, next), city = cityAt(s, next);
    if (a.kind === 'army' && ((mil && mil.owner !== a.owner) || (city && city.owner !== a.owner))) {
      a.path = [];
      res.encounter = { attacker: a.id, tile: next, defender: mil && mil.owner !== a.owner ? mil.id : 0, city: city?.id ?? 0 };
      break;
    }
    if (a.kind === 'army' && mil) {
      a.path = [];
      const room = ARMY_CAP - mil.regs.length;
      if (room <= 0) { res.note = 'That army is already full.'; break; }
      const mpAfter = Math.max(0, a.mp - sc);
      mil.regs.push(...a.regs.splice(0, room));
      if (a.general.level > mil.general.level) [mil.general, a.general] = [a.general, mil.general];
      mil.mp = Math.min(mil.mp, mpAfter);
      mil.resting = false;
      if (!a.regs.length) { removeArmy(s, a); res.steps.push(next); res.merged = true; }
      else res.note = 'Only some regiments fit in that army.';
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
  const t = s.tiles[a.tile], f = s.factions[a.owner];
  if (a.kind === 'army') {
    const civ = civilianAt(s, a.tile);
    if (civ && atWar(s, a.owner, civ.owner)) {
      if (civ.kind === 'settler' && a.owner !== s.raiders) {
        if (a.owner === 0 || civ.owner === 0) log(s, `${civOf(s, a.owner).name} captures ${civOf(s, civ.owner).adj} settlers.`, a.owner === 0 ? 'good' : 'bad', a.tile);
        civ.owner = a.owner; civ.path = []; civ.mp = 0;
      } else {
        if (civ.owner === 0) log(s, `Your ${civ.kind === 'scout' ? 'scouts' : 'settlers'} were caught by ${civOf(s, a.owner).name}.`, 'bad', a.tile);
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
/** Split regiments into a new army standing on the same tile. The caller must move it off. */
export function detach(s: GameState, a: Army, ids: number[]): Army | null {
  const out = a.regs.filter((r) => ids.includes(r.id));
  if (!out.length || out.length === a.regs.length) return null;
  a.regs = a.regs.filter((r) => !ids.includes(r.id));
  const b = spawn(s, a.owner, a.tile, 'army', out);
  b.mp = Math.min(maxMp(b), a.mp);
  return b;
}
export function rejoin(s: GameState, from: Army, into: Army): void {
  into.regs.push(...from.regs);
  removeArmy(s, from);
}

export function gainGeneralXp(a: Army, xp: number): void {
  const g = a.general;
  g.xp += xp;
  while (g.level < 6 && g.xp >= [0, 80, 200, 380, 620, 950][g.level]) g.level++;
}

// ---------- cities ----------

export function canFound(s: GameState, f: number, tile: number): string | null {
  const t = s.tiles[tile], o = tileFaction(s, tile);
  if (t.mountain || t.t === 'coast' || t.t === 'ocean') return 'Cities need open land.';
  if (o >= 0 && o !== f) return 'This land belongs to someone else.';
  if (t.camp) return 'Clear the raider camp first.';
  const g = gridOf(s);
  if (s.cities.some((c) => g.dist(c.tile, tile) < MIN_CITY_DIST)) return 'Too close to another city.';
  return null;
}
export function foundCity(s: GameState, a: Army): City | null {
  if (a.kind !== 'settler' || canFound(s, a.owner, a.tile)) return null;
  const f = s.factions[a.owner], civ = civOf(s, a.owner);
  const first = f.cityNames === 0;
  const base = civ.cities[f.cityNames % civ.cities.length];
  const c: City = {
    id: s.nextId++, name: f.cityNames >= civ.cities.length ? `New ${base}` : base, owner: a.owner, capitalOf: first ? a.owner : -1, palace: first,
    tile: a.tile, pop: 1, food: 0, prod: 0, culture: 0, queue: [], buildings: [], focus: 'balanced', guard: 1, unrest: 0,
  };
  f.cityNames++;
  s.cities.push(c);
  const t = s.tiles[a.tile];
  t.forest = false; t.imp = null; t.impTurns = 0; t.ruin = false;
  for (const i of gridOf(s).within(a.tile, 1)) if (!s.tiles[i].owner) s.tiles[i].owner = c.id;
  t.owner = c.id;
  removeArmy(s, a);
  if (a.owner === 0) refreshExplored(s);
  return c;
}
export function claimNext(s: GameState, c: City): number {
  const g = gridOf(s);
  let best = -1, bv = -1;
  for (const i of g.within(c.tile, 3)) {
    if (s.tiles[i].owner || !g.adj(i).some((n) => s.tiles[n].owner === c.id)) continue;
    const y = baseYields(s.tiles[i]);
    const v = y.food + y.prod + y.gold * 0.7 + (s.tiles[i].res ? 3 : 0) - g.dist(i, c.tile) * 1.2 + 5;
    if (v > bv) { bv = v; best = i; }
  }
  return best;
}
export function captureCity(s: GameState, c: City, by: number): void {
  const old = c.owner;
  c.owner = by;
  c.pop = Math.max(1, c.pop - 1);
  c.queue = []; c.prod = 0; c.food = 0; c.guard = 0.25;
  c.unrest = c.buildings.includes('temple') ? 3 : 5;
  if (c.palace) {
    c.palace = false;
    const next = citiesOf(s, old).sort((a, b) => b.pop - a.pop)[0];
    if (next) next.palace = true;
  }
  if (!citiesOf(s, by).some((x) => x.palace)) c.palace = true;
  s.factions[by].gold += 25 + c.pop * 10;
  log(s, `${civOf(s, by).name} captures ${c.name} from ${civOf(s, old).name}.`, by === 0 ? 'good' : old === 0 ? 'bad' : 'war', c.tile);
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

// ---------- sight ----------

export function visibleTiles(s: GameState, f: number): Uint8Array {
  const v = new Uint8Array(s.tiles.length), g = gridOf(s);
  for (const c of s.cities) if (c.owner === f) for (const i of g.within(c.tile, 3)) v[i] = 1;
  s.tiles.forEach((t, i) => { if (t.owner && tileFaction(s, i) === f) v[i] = 1; });
  for (const a of s.armies) if (a.owner === f) {
    const r = (a.kind === 'scout' ? 3 : 2) + (s.tiles[a.tile].hill ? 1 : 0);
    for (const i of g.within(a.tile, r)) v[i] = 1;
  }
  return v;
}
export function refreshExplored(s: GameState): void {
  const v = visibleTiles(s, 0);
  for (let i = 0; i < v.length; i++) if (v[i]) s.explored[i] = 1;
}

export function score(s: GameState, f: number): number {
  if (!s.factions[f].alive) return 0;
  let n = s.factions[f].techs.reduce((a, t) => a + TECH[t].tier * 4, 0);
  for (const c of citiesOf(s, f)) n += 20 + c.pop * 6 + c.buildings.length * 4 + (c.capitalOf >= 0 && c.capitalOf !== f ? 40 : 0);
  for (const a of armiesOf(s, f)) n += armyPower(a) * 0.2;
  return Math.round(n);
}
export const militaryPower = (s: GameState, f: number): number =>
  armiesOf(s, f).reduce((n, a) => n + armyPower(a), 0) + citiesOf(s, f).length * 6;
export const pct = (n: number): number => clamp(Math.round(n * 100), 0, 100);
export type { Encounter };
