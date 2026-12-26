/**
 * Equipment and banners that set one regiment apart from others of its type. To add one, add a row: screens,
 * battle and strength estimates all read these numbers.
 */

import { ARMY_BOOKS } from './armies';
import type { Banner, Gear, GearStat, Upgrade } from './gear-types';
import { rating } from './rating';
import { UNITS, type UnitClass, type UnitDef } from './units';

export type { Aura, Banner, Gear, GearKind, GearStat } from './gear-types';

/** The most pieces of equipment one regiment carries. A banner comes on top. */
export const MAX_GEAR = 2;
const FOOT: UnitClass[] = ['infantry', 'spear'];

/** Common equipment, for regiments that belong to no nation. */
export const GEAR: Gear[] = [
  {
    id: 'axes',
    name: 'Great axes',
    kind: 'weapon',
    desc: 'Heavy two-handed blades that win quickly or not at all.',
    cls: ['infantry'],
    add: { atk: 7, dmg: 1, def: -5 },
    power: 0.08,
  },
  {
    id: 'hammers',
    name: 'War hammers',
    kind: 'weapon',
    desc: 'They crush armour, but do less to men who wear none.',
    cls: ['infantry', 'cavalry'],
    add: { ap: 0.45, dmg: -1 },
    power: 0.05,
  },
  {
    id: 'boarspears',
    name: 'Boar spears',
    kind: 'weapon',
    desc: 'Broad blades and a crossbar to stop a horse, clumsier against men on foot.',
    cls: ['spear'],
    not: ['pikemen'],
    add: { vsCav: 12, atk: -3 },
    power: 0.08,
  },
  {
    id: 'lances',
    name: 'Heavy lances',
    kind: 'weapon',
    desc: 'Everything for the attack, and no hand free to parry.',
    cls: ['cavalry'],
    add: { charge: 12, dmg: 2, def: -4 },
    power: 0.07,
  },
  {
    id: 'bows',
    name: 'Strong bows',
    kind: 'weapon',
    desc: 'They outrange other missile troops, but take longer to draw.',
    cls: ['missile'],
    add: { range: 20 },
    mul: { scatter: 0.75, reload: 1.1 },
    power: 0.12,
  },
  {
    id: 'winches',
    name: 'Geared winches',
    kind: 'weapon',
    desc: 'More stones in the air, thrown with less care.',
    cls: ['siege'],
    mul: { reload: 0.7, scatter: 1.1 },
    power: 0.1,
  },
  {
    id: 'bodkins',
    name: 'Bodkin arrows',
    kind: 'ammunition',
    desc: 'Narrow points that find their way through armour.',
    cls: ['missile'],
    not: ['crossbows'],
    add: { ap: 0.4, mdmg: -1 },
    power: 0.06,
  },
  {
    id: 'barbs',
    name: 'Barbed heads',
    kind: 'ammunition',
    desc: 'They tear flesh and glance off plate.',
    cls: ['missile'],
    add: { ap: -0.15 },
    mul: { mdmg: 1.12 },
    power: 0.12,
  },
  {
    id: 'stones',
    name: 'Rounded stones',
    kind: 'ammunition',
    desc: 'Cut to fly true, and slow to make.',
    cls: ['siege'],
    add: { ammo: -12 },
    mul: { scatter: 0.82 },
    power: 0.09,
  },
  {
    id: 'shields',
    name: 'Broad shields',
    kind: 'shield',
    desc: 'More cover from blows and arrows in front, less room to strike.',
    cls: FOOT,
    add: { def: 7, atk: -3 },
    power: 0.09,
  },
  {
    id: 'mail',
    name: 'Mail coats',
    kind: 'armour',
    desc: 'They stop blows and arrows alike, and weigh on every step.',
    cls: [...FOOT, 'missile'],
    not: ['heavy'],
    add: { armor: 12 },
    mul: { walk: 0.9, run: 0.9 },
    power: 0.09,
  },
  {
    id: 'barding',
    name: 'Barding',
    kind: 'mount',
    desc: 'Armour for the horses, at the price of speed.',
    cls: ['cavalry'],
    not: ['cataphracts'],
    add: { armor: 10 },
    mul: { walk: 0.9, run: 0.9 },
    power: 0.12,
  },
  {
    id: 'chargers',
    name: 'Trained chargers',
    kind: 'mount',
    desc: 'Horses that turn on the spot and keep their wind, as long as they carry little.',
    cls: ['cavalry'],
    add: { def: 7, charge: 8, armor: -5 },
    mul: { tire: 0.6 },
    power: 0.11,
  },
];

const CARRIERS: UnitClass[] = [...FOOT, 'missile', 'cavalry'];

/**
 * Common banners. Every nation's regiments can carry them too.
 * Auras do not add up: a regiment feels the strongest of each sort in range.
 */
export const BANNERS: Banner[] = [
  {
    id: 'ancestral',
    name: 'Ancestral standard',
    desc: 'The regiment would rather die than lose it. Its loss dismays everyone who sees it.',
    cls: CARRIERS,
    add: { morale: 16 },
    aura: { range: 45, fallen: -8 },
    power: 0.07,
  },
  {
    id: 'muster',
    name: 'Muster banner',
    desc: 'Friends take heart while it flies.',
    cls: CARRIERS,
    aura: { range: 45, friends: 8 },
    power: 0.08,
  },
  {
    id: 'dread',
    name: 'Dread banner',
    desc: 'Enemies lose heart while it flies near them.',
    cls: CARRIERS,
    aura: { range: 40, foes: -10 },
    power: 0.07,
  },
  {
    id: 'crimson',
    name: 'Crimson banner',
    desc: 'A vow to give no ground and no quarter. They strike without a thought for cover.',
    cls: [...FOOT, 'cavalry'],
    add: { atk: 6, charge: 6, def: -3 },
    power: 0.05,
  },
  {
    id: 'pilgrim',
    name: 'Pilgrim banner',
    desc: 'Men who have walked this far together do not tire easily.',
    cls: [...FOOT, 'cavalry'],
    mul: { tire: 0.4 },
    power: 0.06,
  },
];

const byId = <T extends Upgrade>(list: T[]): Map<unknown, T> => new Map(list.map((g) => [g.id, g]));
const books = Object.values(ARMY_BOOKS);
/** Everything there is, common and national. */
export const ALL_GEAR: Gear[] = [...GEAR, ...books.flatMap((b) => b.gear)];
export const ALL_BANNERS: Banner[] = [...BANNERS, ...books.flatMap((b) => b.banners)];
const GEAR_BY_ID = byId(ALL_GEAR),
  BANNER_BY_ID = byId(ALL_BANNERS);

/** What a regiment carries, as stored and as passed to a battle. */
export interface Carried {
  equipment?: string[];
  banner?: string;
}

/** Shields need an arm free for one, ammunition something to shoot with, and tack something to ride. */
const HAS: Partial<Record<Gear['kind'], (d: UnitDef) => boolean>> = {
  shield: (d) => !d.look || d.look.shield !== 'none',
  ammunition: (d) => d.range > 0,
  mount: (d) => d.cls === 'cavalry',
};
const suits = (g: Upgrade & Partial<Pick<Gear, 'kind'>>, type: string): boolean => {
  const d = UNITS[type];
  // The general's own guard is not a regiment to equip.
  if (!d || type === 'general' || !g.cls.includes(d.cls) || g.not?.includes(type)) return false;
  if (g.lines && !g.lines.includes(d.line ?? '')) return false;
  if (!g.kind) return !g.civ || g.civ === d.civ;
  return g.civ === d.civ && (HAS[g.kind]?.(d) ?? true);
};
export const gearFor = (type: string): Gear[] => ALL_GEAR.filter((g) => suits(g, type));
export const bannersFor = (type: string): Banner[] => ALL_BANNERS.filter((b) => suits(b, type));

/** The pieces this type may really carry together: known ones that suit it, one of each kind, up to the limit. */
export function gearOf(type: string, ids: unknown): Gear[] {
  const out: Gear[] = [];
  for (const id of Array.isArray(ids) ? (ids as unknown[]) : []) {
    const g = GEAR_BY_ID.get(id);
    if (g && suits(g, type) && out.length < MAX_GEAR && !out.some((o) => o.kind === g.kind)) out.push(g);
  }
  return out;
}
export function bannerOf(type: string, id: unknown): Banner | null {
  const b = BANNER_BY_ID.get(id);
  return b && suits(b, type) ? b : null;
}

/** The regiment's figures with everything it carries. Without any, the entry of the unit table itself. */
export function equipped(type: string, { equipment, banner }: Carried): UnitDef {
  const flag = bannerOf(type, banner),
    all: Upgrade[] = [...gearOf(type, equipment), ...(flag ? [flag] : [])];
  if (!all.length) return UNITS[type];
  const d = { ...UNITS[type] };
  for (const { add } of all) for (const k in add) d[k as GearStat] += add[k as GearStat]!;
  for (const { mul } of all) for (const k in mul) d[k as GearStat] *= mul[k as GearStat]!;
  d.armor = Math.max(0, d.armor);
  return d;
}
/** Share of the regiment's strength one piece adds. */
export function gainOf(type: string, g: Upgrade): number {
  if (g.power !== undefined) return g.power;
  const d = UNITS[type],
    e = { ...d };
  for (const k in g.add) e[k as GearStat] += g.add[k as GearStat]!;
  for (const k in g.mul) e[k as GearStat] *= g.mul[k as GearStat]!;
  return rating(e) / rating(d) - 1;
}
/** How much stronger the regiment is for what it carries; 1 without anything. */
export function carriedPower(type: string, { equipment, banner }: Carried): number {
  const flag = bannerOf(type, banner);
  return gearOf(type, equipment).reduce((n, g) => n + gainOf(type, g), 1 + (flag ? gainOf(type, flag) : 0));
}
