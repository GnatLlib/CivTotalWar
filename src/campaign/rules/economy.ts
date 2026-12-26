/** City output, upkeep and faction income. */

import { BUILDING } from '../../data/buildings';
import { UNITS } from '../../data/units';
import type { City, GameState } from '../types';
import { rel } from './diplomacy';
import { gridOf, citiesOf, civOf } from './state';
import { tileYields } from './tiles';

export interface CityReport {
  food: number;
  prod: number;
  gold: number;
  sci: number;
  culture: number;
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
  const f = s.factions[c.owner],
    perk = civOf(s, c.owner).bonus;
  let food = 2,
    prod = 2,
    gold = 1,
    sci = c.pop,
    culture = 1;
  let pP = 0,
    gP = 0,
    sP = 0;
  if (c.palace) {
    prod += 2;
    gold += 4;
    sci += 3;
    culture += 1;
  }
  if (f.techs.includes('philosophy')) sci += 2;
  food += perk.food ?? 0;
  for (const id of c.buildings) {
    const b = BUILDING[id];
    food += b.food ?? 0;
    prod += b.prod ?? 0;
    gold += (b.gold ?? 0) - b.upkeep;
    sci += b.sci ?? 0;
    culture += b.culture ?? 0;
    pP += b.prodPct ?? 0;
    gP += b.goldPct ?? 0;
    sP += b.sciPct ?? 0;
  }
  gP += perk.goldPct ?? 0;

  // Citizens take the best tiles one at a time, weighting food by how hungry the city is.
  const pool = cityTiles(s, c)
    .filter((i) => i !== c.tile)
    .map((i) => ({ i, y: tileYields(s, i) }));
  const worked: number[] = [];
  const w = { balanced: [1, 1.05, 0.7], food: [1.8, 0.8, 0.5], prod: [0.8, 2, 0.5], gold: [0.8, 0.8, 2] }[
    c.focus
  ];
  for (let n = 0; n < c.pop && pool.length; n++) {
    const hungry = food < (n + 1) * 2 + 1 ? 1.7 : 1;
    let bi = 0,
      bv = -1;
    pool.forEach(({ y }, k) => {
      const v = y.food * w[0] * hungry + y.prod * w[1] + y.gold * w[2];
      if (v > bv) {
        bv = v;
        bi = k;
      }
    });
    const { i, y } = pool.splice(bi, 1)[0];
    worked.push(i);
    food += y.food;
    prod += y.prod;
    gold += y.gold;
  }
  gold += c.pop * 0.5;
  const bonus = aiBonus(s, c.owner),
    calm = c.unrest > 0 ? 0.35 : 1;
  prod *= (1 + pP / 100) * bonus * calm;
  sci *= (1 + sP / 100) * bonus * calm;
  if (gold > 0) gold *= (1 + gP / 100) * bonus * calm;
  const surplus = food - c.pop * 2,
    need = growthNeed(c.pop);
  return {
    food,
    prod: Math.max(1, prod),
    gold,
    sci,
    culture,
    worked,
    surplus,
    need,
    growIn: surplus > 0 ? Math.max(1, Math.ceil((need - c.food) / surplus)) : Infinity,
  };
}

export function armyUpkeep(s: GameState, f: number): number {
  let u = 0;
  for (const a of s.armies) if (a.owner === f) for (const r of a.regs) u += UNITS[r.type].upkeep;
  u = Math.max(0, u - 3);
  return s.factions[f].techs.includes('banking') ? u * 0.75 : u;
}
export const tradeValue = (s: GameState, f: number): number =>
  s.factions[f].techs.includes('currency') ? 5 : 3;

export interface FactionReport {
  gold: number;
  sci: number;
  upkeep: number;
  trade: number;
  cityGold: number;
}
export function factionReport(s: GameState, f: number): FactionReport {
  let cityGold = 0,
    sci = 0,
    trade = 0;
  for (const c of citiesOf(s, f)) {
    const r = cityReport(s, c);
    cityGold += r.gold;
    sci += r.sci;
  }
  for (const o of s.factions)
    if (o.id !== f && o.id !== s.raiders && o.alive && rel(s, f, o.id).trade) trade += tradeValue(s, f);
  const upkeep = armyUpkeep(s, f);
  return { gold: cityGold + trade - upkeep, sci, upkeep, trade, cityGold };
}
