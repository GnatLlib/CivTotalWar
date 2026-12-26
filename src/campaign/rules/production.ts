/** Research, recruiting, building and buying. */

import { BUILDING, BUILDINGS, type BuildingDef } from '../../data/buildings';
import { rosterOf } from '../../data/rosters';
import { TECHS, TECH } from '../../data/techs';
import { ARMY_CAP, UNITS, type UnitDef } from '../../data/units';
import type { City, Faction, GameState, QueueItem, Regiment } from '../types';
import { spawn } from './armies';
import { armyAt, civilianAt, civOf, tileFaction } from './state';

export const SETTLER_COST = 45;
export const SCOUT_COST = 18;
/** Share added to a regiment's cost while its nation lacks the iron or horses it needs. */
export const SHORTAGE = 0.5;

export const canResearch = (f: Faction, id: string): boolean =>
  !f.techs.includes(id) && TECH[id].req.every((r) => f.techs.includes(r));
export function setResearch(f: Faction, id: string): void {
  if (!canResearch(f, id)) return;
  f.research = id;
  if (f.progress.spare) {
    f.progress[id] = (f.progress[id] ?? 0) + f.progress.spare;
    delete f.progress.spare;
  }
}
export const researchable = (f: Faction) => TECHS.filter((t) => canResearch(f, t.id));

export function hasResource(s: GameState, f: number, res: 'iron' | 'horses'): boolean {
  return s.tiles.some(
    (t, i) => t.res === res && t.imp !== null && t.impTurns === 0 && tileFaction(s, i) === f,
  );
}
export function unitCost(s: GameState, c: City, def: UnitDef): number {
  let k = 1;
  if (def.cls === 'cavalry') {
    if (c.buildings.includes('stables')) k -= 0.2;
  } else if (def.cls !== 'siege') {
    if (c.buildings.includes('barracks')) k -= 0.15;
    k -= civOf(s, c.owner).bonus.footDiscount ?? 0;
  }
  if (def.needs && !hasResource(s, c.owner, def.needs)) k += SHORTAGE;
  return Math.round(def.cost * k);
}
/** Whether there still is such a thing. A saved campaign may ask for what later versions have dropped. */
export const isKnown = (it: QueueItem): boolean =>
  it.kind === 'building' ? it.id in BUILDING : it.id === 'settler' || it.id === 'scout' || it.id in UNITS;
export function itemCost(s: GameState, c: City, it: QueueItem): number {
  if (!isKnown(it)) return 0;
  if (it.kind === 'building') return BUILDING[it.id].cost;
  if (it.id === 'settler') return SETTLER_COST;
  if (it.id === 'scout') return SCOUT_COST;
  return unitCost(s, c, UNITS[it.id]);
}
export const itemName = (it: QueueItem): string =>
  !isKnown(it)
    ? 'Something forgotten'
    : it.kind === 'building'
      ? BUILDING[it.id].name
      : it.id === 'settler'
        ? 'Settlers'
        : it.id === 'scout'
          ? 'Scouts'
          : UNITS[it.id].name;
/** What the nation has the knowledge to raise. Some of it also takes a building: see `whyNotRaise`. */
export function availableUnits(s: GameState, f: number): UnitDef[] {
  const { civ, techs } = s.factions[f];
  return rosterOf(civ).filter((d) => d.recruitable && (!d.tech || techs.includes(d.tech)));
}
/** The building a regiment still lacks in this city, in words for the player, or an empty string. */
export function lacksBuilding(c: City, d: UnitDef): string {
  if (!d.building || c.buildings.includes(d.building)) return '';
  const name = BUILDING[d.building].name.toLowerCase();
  return `Needs ${name.endsWith('s') ? '' : 'a '}${name}`;
}
/** Why this city cannot raise the regiment, in words for the player, or an empty string. */
export function whyNotRaise(s: GameState, c: City, d: UnitDef): string {
  const { civ, techs } = s.factions[c.owner];
  if (!d.recruitable || !rosterOf(civ).includes(d)) return `${civOf(s, c.owner).name} does not raise them`;
  return d.tech && !techs.includes(d.tech) ? `Needs ${TECH[d.tech].name}` : lacksBuilding(c, d);
}
/** What this city can raise now. */
export const raisable = (s: GameState, c: City): UnitDef[] =>
  availableUnits(s, c.owner).filter((d) => !lacksBuilding(c, d));
export function availableBuildings(s: GameState, c: City): BuildingDef[] {
  const t = s.factions[c.owner].techs;
  return BUILDINGS.filter(
    (b) =>
      (!b.tech || t.includes(b.tech)) &&
      !c.buildings.includes(b.id) &&
      !c.queue.some((q) => q.kind === 'building' && q.id === b.id),
  );
}
export function buyCost(s: GameState, c: City): number {
  const it = c.queue[0];
  return it ? Math.ceil(Math.max(0, itemCost(s, c, it) - c.prod) * 2.4 + 10) : 0;
}
export function buyItem(s: GameState, c: City): boolean {
  const cost = buyCost(s, c),
    f = s.factions[c.owner];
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
  if (it.kind === 'building' || !isKnown(it)) return true;
  if (it.id === 'settler') return c.pop >= 2 && !civilianAt(s, c.tile);
  if (it.id === 'scout') return !civilianAt(s, c.tile);
  const a = armyAt(s, c.tile);
  return !a || a.regs.length < ARMY_CAP;
}
export function completeItem(s: GameState, c: City, it: QueueItem): void {
  if (!isKnown(it)) return;
  if (it.kind === 'building') {
    c.buildings.push(it.id);
    return;
  }
  if (it.id === 'settler' || it.id === 'scout') {
    if (it.id === 'settler') c.pop -= 1;
    spawn(s, c.owner, c.tile, it.id, []);
    return;
  }
  const def = UNITS[it.id];
  const xp =
    (def.cls === 'cavalry' && c.buildings.includes('stables')) ||
    (def.cls !== 'cavalry' && c.buildings.includes('barracks'))
      ? 2
      : 0;
  const reg: Regiment = { id: s.nextId++, type: it.id, men: def.men, xp };
  const a = armyAt(s, c.tile);
  if (a) a.regs.push(reg);
  else spawn(s, c.owner, c.tile, 'army', [reg]);
}
