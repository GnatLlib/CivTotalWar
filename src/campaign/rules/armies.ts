/** Raising, splitting and weighing up armies. */

import { carriedPower } from '../../data/gear';
import { UNITS } from '../../data/units';
import type { Army, City, GameState, Regiment } from '../types';
import { atSea, SEA_MP } from './naval';
import { withRng, cityAt, armyAt, armiesOf, civOf } from './state';

export function newGeneralName(s: GameState, f: number): string {
  const names = civOf(s, f).generals,
    used = new Set(armiesOf(s, f).map((a) => a.general.name));
  const free = names.filter((n) => !used.has(n));
  return withRng(s, (r) => (free.length ? r.pick(free) : `${r.pick(names)} the Younger`));
}
export function spawn(s: GameState, owner: number, tile: number, kind: Army['kind'], regs: Regiment[]): Army {
  const a: Army = {
    id: s.nextId++,
    owner,
    tile,
    kind,
    mp: 0,
    regs,
    general: { name: '', level: 1, xp: 0 },
    path: [],
    resting: false,
  };
  if (kind === 'army') a.general.name = newGeneralName(s, owner);
  a.mp = maxMp(s, a);
  s.armies.push(a);
  return a;
}
export const makeReg = (s: GameState, type: string, xp = 0, frac = 1): Regiment => ({
  id: s.nextId++,
  type,
  men: Math.round(UNITS[type].men * frac),
  xp,
});
/** Movement per turn on foot. */
export const marchMp = (a: Army): number =>
  a.kind === 'scout'
    ? 5
    : a.kind === 'settler'
      ? 3
      : a.regs.length
        ? Math.min(...a.regs.map((r) => UNITS[r.type].mp))
        : 3;
/** Movement per turn where the army stands now. */
export const maxMp = (s: GameState, a: Army): number => (atSea(s, a) ? SEA_MP : marchMp(a));
/** Worked out once for each combination: the AI weighs up armies thousands of times a turn. */
const CARRIED = new Map<string, number>();
function carried(r: Regiment): number {
  if (!r.equipment && !r.banner) return 1;
  const key = `${r.type} ${r.equipment?.join() ?? ''} ${r.banner ?? ''}`;
  let k = CARRIED.get(key);
  if (k === undefined) CARRIED.set(key, (k = carriedPower(r.type, r)));
  return k;
}
export const regPower = (r: Regiment): number =>
  UNITS[r.type].power * (r.men / UNITS[r.type].men) * (1 + r.xp * 0.05) * carried(r);
export const armyPower = (a: Army): number =>
  a.regs.reduce((n, r) => n + regPower(r), 0) * (1 + a.general.level * 0.04);
export const armyMen = (a: Army): number => a.regs.reduce((n, r) => n + r.men, 0);
export const removeArmy = (s: GameState, a: Army): void => {
  s.armies = s.armies.filter((x) => x !== a);
};

export function militia(c: City): number {
  return 2 + Math.floor(c.pop / 3) + (c.buildings.includes('walls') ? 2 : 0);
}
/** What walls are worth to defenders, and what is left of that once engines open them. */
export const WALLS = { whole: 1.55, breached: 1.3 } as const;
/** Strength an attacker would face at a tile. */
export function defencePower(s: GameState, tile: number, engines = false): number {
  const a = armyAt(s, tile),
    c = cityAt(s, tile),
    t = s.tiles[tile];
  let p = a ? armyPower(a) : 0;
  if (c)
    p =
      (p + militia(c) * UNITS.militia.power * c.guard) *
      (c.buildings.includes('walls') ? WALLS[engines ? 'breached' : 'whole'] : 1.15);
  else p *= (t.hill ? 1.15 : 1) * (t.forest ? 1.08 : 1);
  return p;
}

export const hasEngines = (regs: { type: string }[]): boolean =>
  regs.some((r) => UNITS[r.type].cls === 'siege');

/** Split regiments into a new army standing on the same tile. The caller must move it off. */
export function detach(s: GameState, a: Army, ids: number[]): Army | null {
  const out = a.regs.filter((r) => ids.includes(r.id));
  if (!out.length || out.length === a.regs.length) return null;
  a.regs = a.regs.filter((r) => !ids.includes(r.id));
  const b = spawn(s, a.owner, a.tile, 'army', out);
  b.mp = Math.min(maxMp(s, b), a.mp);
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
