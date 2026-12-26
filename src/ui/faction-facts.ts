/**
 * What the faction overview says, worked out from the data tables. No DOM, so tests can hold every number
 * against the rules.
 */

import { SHORTAGE } from '../campaign/rules/production';
import { BUILDING, BUILDINGS } from '../data/buildings';
import { ARMY_BOOKS } from '../data/armies';
import { CIVS, type CivDef } from '../data/civs';
import { bannersFor, gainOf, gearFor } from '../data/gear';
import type { Banner, Gear } from '../data/gear-types';
import { rosterOf } from '../data/rosters';
import { TECH } from '../data/techs';
import { UNITS, type Tier, type UnitClass, type UnitDef } from '../data/units';

const round1 = (v: number): number => Math.round(v * 10) / 10;
const signed = (v: number): string => `${v < 0 ? '−' : '+'}${Math.abs(round1(v))}`;
const percent = (share: number): string => `${signed(Math.round(share * 100))}%`;

const rosters = new Map<string, UnitDef[]>();
/** The nation's own regiments, foot first and weakest first, then the two that serve every nation. */
export function roster(civ: string): UnitDef[] {
  let l = rosters.get(civ);
  if (!l) {
    const own = rosterOf(civ).filter((d) => d.recruitable);
    l = [...CLASSES.flatMap((c) => byStrength(own.filter((d) => d.cls === c))), UNITS.militia, UNITS.general];
    rosters.set(civ, l);
  }
  return l;
}
const byStrength = (l: UnitDef[]): UnitDef[] =>
  l.sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0) || a.power - b.power);

export const CLASSES: UnitClass[] = ['infantry', 'spear', 'missile', 'cavalry', 'siege'];
export const TIERS: Tier[] = [1, 2, 3, 4, 5];
export const NUMERAL: Record<Tier, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V' };
export const CLASS_NAME: Record<UnitClass, string> = {
  infantry: 'Infantry',
  spear: 'Spears',
  missile: 'Missile',
  cavalry: 'Cavalry',
  siege: 'Siege',
};
/** Headcount in words: a regiment of elephants has no '10 men'. */
export function headcount(d: UnitDef): string {
  const many = d.look?.mount === 'elephant' ? 'elephants' : d.look?.mount === 'chariot' ? 'chariots' : 'men';
  return `${d.men} ${d.cls === 'siege' ? 'engines' : many}`;
}

/** Production for one regiment. `extra` is a share added on top, such as for missing iron. */
function price(d: UnitDef, civ: CivDef, extra = 0): number {
  const foot = d.cls !== 'cavalry' && d.cls !== 'siege';
  return Math.round(d.cost * (1 - (foot ? (civ.bonus.footDiscount ?? 0) : 0) + extra));
}
/** A regiment as this nation fields it: the same figures the rules arrive at, before generals and experience. */
export function fielded(d: UnitDef, civ: CivDef): UnitDef {
  const b = civ.bonus;
  return {
    ...d,
    morale: d.morale + (b.morale ?? 0),
    charge: d.charge * (b.chargeMul ?? 1),
    range: d.range * (b.rangeMul ?? 1),
    ammo: Math.round(d.ammo * (b.ammoMul ?? 1)),
    cost: price(d, civ),
  };
}

export interface Stat {
  id: string;
  label: string;
  /** What the number means, in one sentence. */
  hint: string;
  /** Null where the stat does not apply to the regiment. */
  get(d: UnitDef): number | null;
  unit?: string;
  /** Shown instead of a zero. */
  zero?: string;
  /** Lower is better, so sorting starts from the smallest. */
  low?: boolean;
}

const shoots = (get: (d: UnitDef) => number) => (d: UnitDef) => (d.range ? get(d) : null);
const recruits = (get: (d: UnitDef) => number) => (d: UnitDef) => (d.recruitable ? get(d) : null);

/** Not a figure of its own: it sums up the others. */
export const STRENGTH: Stat = {
  id: 'power',
  label: 'Strength',
  hint: 'What the regiment is worth overall, before bonuses. Cost and upkeep follow from it.',
  get: (d) => d.power,
};
export const MAIN_STATS: Stat[] = [
  {
    id: 'men',
    label: 'Men',
    hint: 'Soldiers at full strength. Elephants, chariots and engines count one each.',
    get: (d) => d.men,
  },
  { id: 'atk', label: 'Attack', hint: 'Raises the chance that a blow lands.', get: (d) => d.atk },
  {
    id: 'def',
    label: 'Defence',
    hint: 'Lowers the chance of being hit. Worth much less against the flank and rear.',
    get: (d) => d.def,
  },
  {
    id: 'armor',
    label: 'Armour',
    hint: 'Share of ordinary damage the armour stops.',
    get: (d) => d.armor,
    unit: '%',
  },
  { id: 'run', label: 'Speed', hint: 'Running speed in metres per second.', get: (d) => d.run },
  {
    id: 'morale',
    label: 'Morale',
    hint: 'How much a regiment can take before it breaks and runs.',
    get: (d) => d.morale,
  },
  {
    id: 'charge',
    label: 'Charge',
    hint: 'Extra attack and damage on impact, fading within seconds.',
    get: (d) => d.charge,
  },
  { id: 'range', label: 'Range', hint: 'How far it shoots, in metres.', get: shoots((d) => d.range) },
  { id: 'ammo', label: 'Ammo', hint: 'Shots each man carries into battle.', get: shoots((d) => d.ammo) },
  {
    id: 'cost',
    label: 'Cost',
    hint: 'Production to recruit one regiment.',
    get: (d) => d.cost,
    zero: 'Free',
    low: true,
  },
  {
    id: 'upkeep',
    label: 'Upkeep',
    hint: 'Gold to keep the regiment, each turn.',
    get: (d) => d.upkeep,
    low: true,
  },
];

export const DETAIL_STATS: Stat[] = [
  { id: 'hp', label: 'Health', hint: 'Damage one man, or one engine, can take.', get: (d) => d.hp },
  { id: 'dmg', label: 'Damage', hint: 'Typical damage of a blow that lands.', get: (d) => d.dmg },
  {
    id: 'ap',
    label: 'Piercing',
    hint: 'Share of its damage that ignores armour.',
    get: (d) => Math.round(d.ap * 100),
    unit: '%',
  },
  {
    id: 'vsCav',
    label: 'Against cavalry',
    hint: 'Extra attack when fighting cavalry.',
    get: (d) => d.vsCav,
  },
  { id: 'reach', label: 'Reach', hint: 'Length of the weapon in metres.', get: (d) => d.reach },
  {
    id: 'mdmg',
    label: 'Shot damage',
    hint: 'Damage of an arrow, bolt or stone that hits.',
    get: shoots((d) => d.mdmg),
  },
  {
    id: 'reload',
    label: 'Reload',
    hint: 'Seconds between shots.',
    get: shoots((d) => d.reload),
    unit: ' s',
    low: true,
  },
  {
    id: 'minRange',
    label: 'Closest shot',
    hint: 'Cannot shoot at anything nearer than this, in metres.',
    get: shoots((d) => d.minRange),
    low: true,
  },
  { id: 'walk', label: 'Walk', hint: 'Walking speed in metres per second.', get: (d) => d.walk },
  {
    id: 'mp',
    label: 'March',
    hint: 'Movement per turn on the map. An army goes at the pace of its slowest regiment.',
    get: recruits((d) => d.mp),
  },
];
/** Figures that only equipment changes for most regiments. */
export const FINE_STATS: Stat[] = [
  {
    id: 'scatter',
    label: 'Scatter',
    hint: 'How far shots stray, in metres for every 100 m they fly.',
    get: shoots((d) => d.scatter),
    low: true,
  },
  {
    id: 'tire',
    label: 'Tiring',
    hint: 'How fast it tires, compared with an ordinary regiment. Tired men are slower, weaker and less steady.',
    get: (d) => Math.round(d.tire * 100),
    unit: '%',
    low: true,
  },
];
export const STATS = [...MAIN_STATS, ...DETAIL_STATS];

export interface Cell {
  value: number | null;
  text: string;
  /** Difference from a nation without bonuses, such as "+8"; empty if there is none. */
  delta: string;
  /** Length of the comparison bar, 0 to 1. */
  share: number;
}
const peaks = new Map<Stat, number>();
/** The highest value any nation reaches, so bars compare across nations too. */
function peak(st: Stat): number {
  let p = peaks.get(st);
  if (p === undefined) {
    p = Math.max(...CIVS.flatMap((c) => roster(c.id).map((d) => st.get(fielded(d, c)) ?? 0)));
    peaks.set(st, p);
  }
  return p;
}
/** `mine` is the regiment as it stands, if more than its nation sets it apart. */
export function cell(st: Stat, d: UnitDef, civ: CivDef, mine = fielded(d, civ)): Cell {
  const value = st.get(mine),
    plain = st.get(d);
  if (value === null || plain === null) return { value: null, text: '–', delta: '', share: 0 };
  const diff = round1(value - plain);
  return {
    value,
    text: value === 0 && st.zero ? st.zero : `${round1(value)}${st.unit ?? ''}`,
    delta: diff ? signed(diff) : '',
    share: value / (peak(st) || 1),
  };
}
/** Whether the nation's bonuses change the regiment's figures. */
export const altered = (d: UnitDef, civ: CivDef): boolean =>
  STATS.some((st) => cell(st, d, civ).delta !== '');

/** Rows in the order of one stat, best first or reversed. Regiments without the stat always come last. */
export function sorted(st: Stat | null, flip: boolean, civ: CivDef): UnitDef[] {
  const all = roster(civ.id);
  if (!st) return all;
  const dir = (st.low ? 1 : -1) * (flip ? -1 : 1),
    v = (d: UnitDef): number => cell(st, d, civ).value ?? dir * Infinity;
  return [...all].sort((a, b) => (v(a) === v(b) ? 0 : (v(a) - v(b)) * dir));
}

/** What it takes to field the regiment. */
export function needs(d: UnitDef, civ: CivDef): { main: string; note: string } {
  if (d.id === 'general') return { main: 'Rides with every general', note: '' };
  if (!d.recruitable) return { main: 'Guards every city', note: '' };
  return {
    main: d.tech ? `With ${TECH[d.tech].name}` : 'From the start',
    note: [
      d.needs ? `Needs ${d.needs}, or costs ${price(d, civ, SHORTAGE)}` : '',
      d.building ? `Needs ${a(BUILDING[d.building].name.toLowerCase())}` : '',
    ]
      .filter(Boolean)
      .join('. '),
  };
}
const a = (name: string): string => (name.endsWith('s') ? name : `a ${name}`);

// ---------- the trees ----------

/** Whatever grows from this in the tree. */
export const later = <T extends { id: string; from?: string[] }>(x: T, all: T[]): T[] =>
  all.filter((y) => y.from?.includes(x.id));
/** Everything it can have come from and everything it can lead to, itself included. */
export function family<T extends { id: string; from?: string[] }>(id: string, all: T[]): Set<string> {
  const out = new Set([id]);
  const up = (i: string): void =>
    all
      .find((x) => x.id === i)
      ?.from?.forEach((p) => {
        out.add(p);
        up(p);
      });
  const down = (i: string): void =>
    all.forEach((x) => {
      if (!x.from?.includes(i)) return;
      out.add(x.id);
      down(x.id);
    });
  up(id);
  down(id);
  return out;
}
/** The nation's regiments that can carry the piece or the banner, and how much strength it adds to them. */
export function carriers(g: Gear | Banner, civ: string): { units: UnitDef[]; gain: [number, number] } {
  const units = roster(civ).filter((d) =>
      ('kind' in g ? gearFor(d.id) : bannersFor(d.id)).includes(g as Gear),
    ),
    gains = units.map((d) => Math.round(100 * gainOf(d.id, g)));
  return { units, gain: [Math.min(...gains), Math.max(...gains)] };
}
/** What a piece costs in the campaign, in gold: in full, and in place of the piece it is made from. */
export function gearPrice(g: Gear | Banner): { full: number; over: { name: string; cost: number }[] } {
  const full = g.price ?? 0,
    own = ARMY_BOOKS[g.civ ?? '']?.gear ?? [];
  const from = ('kind' in g ? (g.from ?? []) : []).map((id) => own.find((p) => p.id === id)!);
  return { full, over: from.map((p) => ({ name: p.name, cost: Math.max(1, full - (p.price ?? 0)) })) };
}

export interface Trait {
  value: string;
  label: string;
  detail: string;
}
const list = (names: string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
const NOT_AUTO = 'Counts only in battles you command, not in automatic ones.';

/** The nation's bonuses as numbers. */
export function traits({ bonus: b }: CivDef): Trait[] {
  const out: Trait[] = [];
  if (b.footDiscount)
    out.push({
      value: percent(-b.footDiscount),
      label: 'Cost of foot regiments',
      detail: `Infantry, spears and missile troops. Adds to the discount from ${BUILDING.barracks.name}.`,
    });
  if (b.goldPct)
    out.push({
      value: percent(b.goldPct / 100),
      label: 'Gold in every city',
      detail: `Adds to the bonus from ${list(BUILDINGS.filter((x) => x.goldPct).map((x) => x.name))}.`,
    });
  if (b.food)
    out.push({
      value: signed(b.food),
      label: 'Food in every city',
      detail: 'Every turn, from the day a city is founded. Each citizen eats 2.',
    });
  if (b.morale)
    out.push({
      value: signed(b.morale),
      label: 'Morale of every regiment',
      detail: "Includes the Town Watch and the General's Guard. Helps in automatic battles too.",
    });
  if (b.chargeMul)
    out.push({ value: percent(b.chargeMul - 1), label: 'Charge', detail: `Every regiment. ${NOT_AUTO}` });
  if (b.forestMarch)
    out.push({
      value: signed(-1),
      label: 'Movement to enter a forest',
      detail: 'Woods cost armies, settlers and scouts no more than open ground.',
    });
  const shooters = 'Everything that shoots, siege engines included';
  if (b.rangeMul)
    out.push({ value: percent(b.rangeMul - 1), label: 'Range', detail: `${shooters}. ${NOT_AUTO}` });
  if (b.ammoMul)
    out.push({ value: percent(b.ammoMul - 1), label: 'Ammunition', detail: `${shooters}. ${NOT_AUTO}` });
  return out;
}

export interface Temper {
  label: string;
  detail: string;
  /** Place among the playable nations, 1 being the most aggressive. */
  rank: number;
}
/** How the computer plays the nation. */
export function temper(civ: CivDef): Temper {
  const a = civ.aggression,
    more = Math.round((a - 1) * 100);
  const army = more
    ? `Wants an army ${Math.abs(more)}% ${more > 0 ? 'larger' : 'smaller'} than an even-tempered nation would.`
    : 'Wants an army of ordinary size.';
  const talk =
    a >= 1.05
      ? 'Quicker to declare war, and harder to win over to peace or trade.'
      : a <= 0.95
        ? 'Slower to declare war, and easier to win over to peace or trade.'
        : 'Neither quick nor slow to declare war, make peace or trade.';
  return {
    label:
      a >= 1.2
        ? 'Warlike'
        : a >= 1.05
          ? 'Bold'
          : a > 0.95
            ? 'Even-tempered'
            : a > 0.8
              ? 'Cautious'
              : 'Peaceful',
    detail: `${army} ${talk}`,
    rank: 1 + CIVS.filter((c) => c.aggression > a).length,
  };
}

/** Buildings and research that change regiments for everybody, in the words of the tables. */
export const HELPERS: [string, string][] = [
  [BUILDING.barracks.name, BUILDING.barracks.desc],
  [BUILDING.stables.name, BUILDING.stables.desc],
  [TECH.steel.name, TECH.steel.effect],
  [TECH.banking.name, TECH.banking.effect],
];
