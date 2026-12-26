/**
 * The armies of a quick battle: what each side has chosen, the limits, ready-made and random armies, and the
 * step from there to a `BattleSetup`. No DOM, so tests can hold it against the simulation.
 */

import { NO_MODS, type BattleSetup, type SideMods, type SideSetup, type UnitSetup } from '../battle/types';
import { Rng } from '../core/rng';
import { CIV, CIVS, type CivBonus, type CivDef } from '../data/civs';
import { bannerOf, equipped, gearOf, MAX_GEAR, type Gear } from '../data/gear';
import { rosterOf } from '../data/rosters';
import { BATTLE_CAP, UNITS, type UnitClass, type UnitDef } from '../data/units';
import { CLASS_NAME, fielded } from './faction-facts';

/**
 * What can set one regiment apart from others of its type. Everything is optional, and absent means standard.
 *
 * Equipment and banners are rows in `data/gear.ts`. To make another attribute work: accept its values in
 * `cleanExtras`, give it an effect in `fieldUnit` (and in `regimentStats`, so the figures on screen agree), and
 * add its control to `extrasControls` in quick-battle.ts.
 */
export interface RegimentExtras {
  /** Experience, from 1 to `MAX_XP`, as regiments earn it in the campaign. */
  xp?: number;
  /** Ids of better weapons, armour and other gear, at most `MAX_GEAR` and one of each kind. */
  equipment?: string[];
  /** Id of a special banner. */
  banner?: string;
  /** Ids of any other bonuses. Not in the game yet. */
  bonuses?: string[];
}
export interface Regiment {
  /** Unique across both armies. */
  id: number;
  type: string;
  extras?: RegimentExtras;
}

export const PRESETS = ['early', 'classical', 'late'] as const;
export const SOURCES = [...PRESETS, 'random'] as const;
export const SIZES = ['small', 'standard', 'large'] as const;
export const PLACES = ['open', 'hills', 'forest', 'storm', 'hold'] as const;
type Preset = (typeof PRESETS)[number];
export type Source = (typeof SOURCES)[number];
export type Size = (typeof SIZES)[number];
export type Place = (typeof PLACES)[number];

export interface ArmyPlan {
  civ: string;
  /** Where the army came from, and whether it has been changed by hand since. */
  source: Source;
  size: Size;
  edited: boolean;
  regiments: Regiment[];
}
/** 0 is the player and 1 the enemy, whoever attacks. */
export type Who = 0 | 1;
export interface QuickPlan {
  place: Place;
  sides: [ArmyPlan, ArmyPlan];
  /** Id for the next regiment. */
  next: number;
}

/** As far as experience goes in the campaign. */
export const MAX_XP = 9;
/** Town Watch who defend a city beside the chosen army. */
export const GARRISON = 3;
/**
 * Missile regiments deploy in a single line, and a longer one runs off the edge of the field. The other
 * classes deploy inside it even with a full army.
 */
export const CLASS_CAP: Partial<Record<UnitClass, number>> = { missile: 13 };
const GENERAL_LEVEL = 2;

const ARMIES: Record<Preset, [string, number][]> = {
  early: [
    ['warband', 3],
    ['spearmen', 3],
    ['archers', 2],
    ['horsemen', 1],
  ],
  classical: [
    ['swordsmen', 3],
    ['spearmen', 3],
    ['archers', 3],
    ['horsemen', 2],
    ['catapults', 1],
  ],
  late: [
    ['heavy', 4],
    ['pikemen', 3],
    ['swordsmen', 2],
    ['crossbows', 3],
    ['archers', 1],
    ['cataphracts', 2],
    ['horsemen', 1],
    ['catapults', 2],
  ],
};
/** How often a random army draws from each class. */
const MIX: [UnitClass, number][] = [
  ['infantry', 35],
  ['spear', 22],
  ['missile', 22],
  ['cavalry', 16],
  ['siege', 5],
];

// ---------- the two sides ----------

export const atCity = (place: Place): boolean => place === 'storm' || place === 'hold';
/** The player attacks, except when holding a city. */
export const attacks = (place: Place, who: Who): boolean => (who === 0) === (place !== 'hold');
export const guards = (place: Place, who: Who): boolean => atCity(place) && !attacks(place, who);

/** For a nation whose second colour is too dark to pick out on the minimap. */
const BONE = 0xeee7d6;
const isDark = (c: number): boolean => (c >> 16) + ((c >> 8) & 255) + (c & 255) < 300;
/** Army colours. When both sides pick one nation, the enemy wears its colours the other way round. */
export function colours(p: QuickPlan, who: Who): { color: number; accent: number } {
  const { color, accent } = CIV[p.sides[who].civ];
  return who === 1 && p.sides[0].civ === p.sides[1].civ
    ? { color: isDark(accent) ? BONE : accent, accent: color }
    : { color, accent };
}

// ---------- limits ----------

/** The most regiments this side may choose. */
export const capOf = (place: Place, who: Who): number => BATTLE_CAP - (guards(place, who) ? GARRISON : 0);

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
const ofClass = (a: ArmyPlan, cls: UnitClass): number =>
  a.regiments.filter((r) => UNITS[r.type].cls === cls).length;

/** Why this side cannot take one more regiment of the type, or an empty string if it can. */
export function whyFull(p: QuickPlan, who: Who, type: string): string {
  const a = p.sides[who],
    cap = capOf(p.place, who),
    cls = UNITS[type].cls,
    most = CLASS_CAP[cls];
  if (a.regiments.length >= cap)
    return `This army is full. ${cap} regiments is the most it can field${cap < BATTLE_CAP ? ' beside the Town Watch' : ''}.`;
  if (most !== undefined && ofClass(a, cls) >= most)
    return `${most} ${CLASS_NAME[cls].toLowerCase()} regiments is the most that fit across the field.`;
  return '';
}

/** Everything that keeps the battle from starting, in words for the player. */
export function problems(p: QuickPlan): string[] {
  return ([0, 1] as const).flatMap((who) => {
    const a = p.sides[who],
      n = a.regiments.length,
      cap = capOf(p.place, who),
      name = who ? 'The enemy army' : 'Your army',
      out: string[] = [];
    if (!n) return [`${name} needs at least one regiment.`];
    if (n > cap)
      out.push(
        `${name} has ${n} regiments, but can field ${cap}${cap < BATTLE_CAP ? ' beside the Town Watch' : ''}. Remove ${n - cap}.`,
      );
    for (const [cls, most] of Object.entries(CLASS_CAP) as [UnitClass, number][]) {
      const k = ofClass(a, cls);
      if (k > most)
        out.push(
          `${name} has ${k} ${CLASS_NAME[cls].toLowerCase()} regiments, but ${most} fit across the field. Remove ${k - most}.`,
        );
    }
    if (atCity(p.place) && attacks(p.place, who) && ofClass(a, 'cavalry') === n)
      out.push(`${name} cannot break into the city: cavalry cannot batter a gate. Add any other regiment.`);
    return out;
  });
}

// ---------- ready-made and random armies ----------

/** The type itself, or the nation's nearest match for it if the nation does not field it. */
function standIn(type: string, roster: UnitDef[]): string | null {
  const d = UNITS[type],
    near = roster
      .filter((x) => x.cls === d.cls && x.recruitable)
      .sort((a, b) => Math.abs(a.power - d.power) - Math.abs(b.power - d.power));
  return roster.includes(d) ? type : (near[0]?.id ?? null);
}
function presetTypes(civ: string, source: Preset, size: Size, place: Place, who: Who): string[] {
  const list = ARMIES[source].flatMap(([t, n]) => Array<string>(n).fill(t)),
    quarter = Math.ceil(list.length / 4);
  let out = [
    ...list.slice(0, size === 'small' ? -quarter : undefined),
    ...(size === 'large' ? list.slice(0, quarter) : []),
  ];
  if (atCity(place) && attacks(place, who) && !out.includes('catapults')) out.push('catapults');
  // Walls and the Town Watch make up for a smaller army.
  if (guards(place, who)) out = out.filter((_, i) => i % 5 !== 4);
  const roster = rosterOf(civ);
  return out
    .map((t) => standIn(t, roster))
    .filter((t) => t !== null)
    .slice(0, capOf(place, who));
}
const powerOf = (types: string[]): number => types.reduce((n, t) => n + UNITS[t].power, 0);

/** Any mix of the nation's regiments, about as strong as the classical army of that size. */
function randomTypes(civ: string, size: Size, place: Place, who: Who, rng: Rng): string[] {
  const roster = rosterOf(civ).filter((d) => d.recruitable),
    cap = capOf(place, who),
    out: string[] = [];
  let left = powerOf(presetTypes(civ, 'classical', size, place, who));
  const add = (d: UnitDef): void => {
    out.push(d.id);
    left -= d.power;
  };
  const siege = roster.filter((d) => d.cls === 'siege');
  if (atCity(place) && attacks(place, who) && siege.length) add(rng.pick(siege));
  while (out.length < cap) {
    const can = roster.filter(
      (d) => d.power <= left && out.filter((t) => UNITS[t].cls === d.cls).length < (CLASS_CAP[d.cls] ?? cap),
    );
    const mix = MIX.filter(([cls]) => can.some((d) => d.cls === cls));
    if (!mix.length) break;
    let k = rng.next() * mix.reduce((n, [, w]) => n + w, 0);
    const [cls] = mix.find(([, w]) => (k -= w) < 0) ?? mix[0];
    add(rng.pick(can.filter((d) => d.cls === cls)));
  }
  const order = roster.map((d) => d.id);
  return out.sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

// ---------- changes ----------
// Each returns a new plan and leaves the old one alone, which is what makes undo simple.

const withSide = (p: QuickPlan, who: Who, a: Partial<ArmyPlan>, next = p.next): QuickPlan => {
  const sides: QuickPlan['sides'] = [...p.sides];
  sides[who] = { ...sides[who], ...a };
  return { ...p, sides, next };
};

/** Replace an army with a ready-made or random one. The seed matters only to random armies. */
export function muster(p: QuickPlan, who: Who, source: Source, size: Size, seed = 0): QuickPlan {
  const { civ } = p.sides[who],
    types =
      source === 'random'
        ? randomTypes(civ, size, p.place, who, new Rng(seed))
        : presetTypes(civ, source, size, p.place, who);
  return withSide(
    p,
    who,
    { source, size, edited: false, regiments: types.map((type, i) => ({ id: p.next + i, type })) },
    p.next + types.length,
  );
}
export function newPlan(civ = 'rome', foe = 'carthage', place: Place = 'open'): QuickPlan {
  const side = (c: string): ArmyPlan => ({
    civ: c,
    source: 'classical',
    size: 'standard',
    edited: false,
    regiments: [],
  });
  const p: QuickPlan = { place, sides: [side(civ), side(foe)], next: 1 };
  return muster(muster(p, 0, 'classical', 'standard'), 1, 'classical', 'standard');
}
/** Ready-made armies are made again to suit the new ground. Random ones and those changed by hand stay. */
export function setPlace(p: QuickPlan, place: Place): QuickPlan {
  let out: QuickPlan = { ...p, place };
  for (const who of [0, 1] as const) {
    const a = p.sides[who];
    if (!a.edited && a.source !== 'random') out = muster(out, who, a.source, a.size);
  }
  return out;
}
/** The army stays, apart from regiments the new nation does not field. */
export function setCiv(p: QuickPlan, who: Who, civ: string): QuickPlan {
  const ok = new Set(rosterOf(civ).map((d) => d.id)),
    a = p.sides[who],
    regiments = a.regiments.filter((r) => ok.has(r.type));
  return withSide(p, who, { civ, regiments, edited: a.edited || regiments.length < a.regiments.length });
}
export function addRegiment(p: QuickPlan, who: Who, type: string): QuickPlan {
  const a = p.sides[who];
  if (whyFull(p, who, type) || !rosterOf(a.civ).some((d) => d.id === type)) return p;
  return withSide(p, who, { edited: true, regiments: [...a.regiments, { id: p.next, type }] }, p.next + 1);
}
/** The copy has the same extras and stands next to the original. */
export function duplicate(p: QuickPlan, who: Who, id: number): QuickPlan {
  const list = p.sides[who].regiments,
    i = list.findIndex((r) => r.id === id);
  if (i < 0 || whyFull(p, who, list[i].type)) return p;
  const copy = { ...structuredClone(list[i]), id: p.next };
  return withSide(
    p,
    who,
    { edited: true, regiments: [...list.slice(0, i + 1), copy, ...list.slice(i + 1)] },
    p.next + 1,
  );
}
export const removeRegiment = (p: QuickPlan, who: Who, id: number): QuickPlan =>
  withSide(p, who, { edited: true, regiments: p.sides[who].regiments.filter((r) => r.id !== id) });
export const clearArmy = (p: QuickPlan, who: Who): QuickPlan =>
  withSide(p, who, { edited: true, regiments: [] });
/** Takes up a piece of equipment, in place of another of its kind, or lays it down if the regiment has it. */
export function toggleGear(p: QuickPlan, who: Who, r: Regiment, g: Gear): QuickPlan {
  const has = gearOf(r.type, r.extras?.equipment),
    rest = has.filter((x) => x.kind !== g.kind);
  if (!has.includes(g) && rest.length >= MAX_GEAR) return p;
  const next = has.includes(g) ? rest : [...rest, g];
  return setExtras(p, who, r.id, { equipment: next.map((x) => x.id) });
}
export function setExtras(p: QuickPlan, who: Who, id: number, change: RegimentExtras): QuickPlan {
  const regiments = p.sides[who].regiments.map((r) => {
    if (r.id !== id) return r;
    const extras = cleanExtras(r.type, { ...r.extras, ...change });
    return { id, type: r.type, ...(extras && { extras }) };
  });
  return withSide(p, who, { edited: true, regiments });
}

// ---------- into battle ----------

/** The part of a nation's bonus that counts on the battlefield. The rest belongs to cities and marching. */
export const battleBonus = ({ bonus: b }: CivDef): CivBonus => ({
  morale: b.morale,
  chargeMul: b.chargeMul,
  rangeMul: b.rangeMul,
  ammoMul: b.ammoMul,
});
/** One chosen regiment as the battle takes it. Whatever sets a regiment apart is applied here. */
const fieldUnit = ({ id, type, extras: { xp = 0, equipment, banner } = {} }: Regiment): UnitSetup => ({
  regId: id,
  type,
  men: UNITS[type].men,
  xp,
  ...(equipment && { equipment }),
  ...(banner && { banner }),
});
/** The figures a regiment fights with, its nation's bonus and its own extras included. */
export function regimentStats(r: Regiment, civ: CivDef): UnitDef {
  const d = fielded(equipped(r.type, r.extras ?? {}), civ),
    // The simulation counts each level as two points.
    xp = 2 * (r.extras?.xp ?? 0);
  return { ...d, atk: d.atk + xp, def: d.def + xp, morale: d.morale + xp };
}

export const generalName = (p: QuickPlan, who: Who): string =>
  CIV[p.sides[who].civ].generals[who === 1 && p.sides[0].civ === p.sides[1].civ ? 1 : 0];

export function toBattleSetup(p: QuickPlan, seed: number): BattleSetup {
  const side = (who: Who): SideSetup => {
    const civ = CIV[p.sides[who].civ],
      b = battleBonus(civ),
      mods: SideMods = {
        ...NO_MODS,
        morale: b.morale ?? 0,
        chargeMul: b.chargeMul ?? 1,
        rangeMul: b.rangeMul ?? 1,
        ammoMul: b.ammoMul ?? 1,
      };
    const watch = Array.from({ length: guards(p.place, who) ? GARRISON : 0 }, (_, i) => ({
      regId: -1 - i,
      type: 'militia',
      men: UNITS.militia.men,
      xp: 0,
    }));
    return {
      faction: who,
      civ: civ.id,
      name: civ.name,
      ...colours(p, who),
      general: { name: generalName(p, who), level: GENERAL_LEVEL },
      units: [...p.sides[who].regiments.map(fieldUnit), ...watch],
      mods,
    };
  };
  const first = attacks(p.place, 0),
    city = atCity(p.place) ? CIV[p.sides[first ? 1 : 0].civ].cities[0] : '';
  return {
    seed,
    sides: first ? [side(0), side(1)] : [side(1), side(0)],
    player: first ? 0 : 1,
    biome: p.place === 'forest' ? 'grass' : 'plains',
    hills: p.place === 'hills',
    forest: p.place === 'forest',
    city: city ? { name: city, walls: true, pop: 8 } : null,
    title: city ? (first ? `Storming ${city}` : `The defence of ${city}`) : 'Quick battle',
  };
}

// ---------- kept between visits ----------

export const planText = (p: QuickPlan): string => JSON.stringify(p);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const oneOf = <T extends string>(list: readonly T[], v: unknown, or: T): T =>
  list.includes(v as T) ? (v as T) : or;

/** Keeps what the game understands and the regiment can use. Undefined for a standard regiment. */
function cleanExtras(type: string, v: unknown): RegimentExtras | undefined {
  if (!isObject(v)) return undefined;
  const xp = Math.min(MAX_XP, Math.floor(Number(v.xp))),
    equipment = gearOf(type, v.equipment).map((g) => g.id),
    banner = bannerOf(type, v.banner)?.id;
  const out: RegimentExtras = {
    ...(xp > 0 && { xp }),
    ...(equipment.length && { equipment }),
    ...(banner && { banner }),
  };
  return Object.keys(out).length ? out : undefined;
}
/** Reads a stored plan. Anything missing or unknown falls back to the usual setup; it never fails. */
export function readPlan(text: string | null): QuickPlan {
  let raw: unknown;
  try {
    raw = JSON.parse(text ?? 'null');
  } catch {
    raw = null;
  }
  if (!isObject(raw)) return newPlan();
  const saved = Array.isArray(raw.sides) ? (raw.sides as unknown[]) : [],
    civOf = (i: Who, or: string): string => {
      const s = saved[i];
      return oneOf(
        CIVS.map((c) => c.id),
        isObject(s) ? s.civ : null,
        or,
      );
    };
  let p = newPlan(civOf(0, 'rome'), civOf(1, 'carthage'), oneOf(PLACES, raw.place, 'open'));
  for (const who of [0, 1] as const) {
    const s = saved[who];
    if (!isObject(s)) continue;
    const source = oneOf(SOURCES, s.source, 'classical'),
      size = oneOf(SIZES, s.size, 'standard'),
      list = Array.isArray(s.regiments) ? (s.regiments as unknown[]) : null,
      ok = new Set(rosterOf(p.sides[who].civ).map((d) => d.id));
    const known = (list ?? []).filter(
      (r): r is Record<string, unknown> => isObject(r) && ok.has(r.type as string),
    );
    // An army emptied on purpose stays empty; one that was lost is made anew.
    if (!list || (list.length && !known.length)) {
      p = muster(p, who, source === 'random' ? 'classical' : source, size);
      continue;
    }
    const regiments = known.slice(0, BATTLE_CAP).map((r, i): Regiment => {
      const type = r.type as string,
        extras = cleanExtras(type, r.extras);
      return { id: p.next + i, type, ...(extras && { extras }) };
    });
    const edited = s.edited !== false || regiments.length < list.length;
    p = withSide(p, who, { source, size, edited, regiments }, p.next + regiments.length);
  }
  return p;
}

/** Numbers for the head of an army. */
export function totals(p: QuickPlan, who: Who): { regiments: number; cap: number; men: number } {
  const { regiments } = p.sides[who];
  return {
    regiments: regiments.length,
    cap: capOf(p.place, who),
    men: regiments.reduce((n, r) => n + UNITS[r.type].men, 0),
  };
}
export const countText = (t: { regiments: number; cap: number }): string =>
  `${t.regiments} of ${plural(t.cap, 'regiment')}`;
