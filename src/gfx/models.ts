/** Which figure a regiment has, and how it moves. Built once each and kept. */

import type * as THREE from 'three';
import type { Look, Weapon } from '../data/looks';
import type { UnitClass } from '../data/unit-types';
import { UNITS } from '../data/units';
import { cart, catapult, engine, plainCrew } from './engines';
import { GeoBuilder } from './geo';
import { mounted, plainRider } from './mounts';
import { BRONZE, man, plainMan, SKIN, TEAM, type Plain } from './soldiers';

/** How the weapon moves: 0 swung, 1 thrust, 2 drawn like a bow, 3 an engine, 4 thrown. */
export type Style = 0 | 1 | 2 | 3 | 4;
/** How the whole figure moves. */
export interface Gait {
  /** It rolls over on its side when it dies, instead of falling on its back. */
  rolls: boolean;
  /** How far it rises with each step, in metres. */
  bob: number;
  /** How far the legs of a beast swing, in radians. */
  stride: number;
  /** How far up a body that lies on its side is lifted: half its width. */
  lift: number;
  /** How far the arm of an engine swings, in radians. */
  swing: number;
}
export interface Model {
  geo: THREE.BufferGeometry;
  style: Style;
  gait: Gait;
}

const FOOT: Gait = { rolls: false, bob: 0.05, stride: 0.75, lift: 0.14, swing: 1.45 };
const RIDDEN: Gait = { ...FOOT, rolls: true, bob: 0.13, lift: 0.3 };
const GAITS: Record<NonNullable<Look['mount']>, Gait> = {
  horse: RIDDEN,
  camel: { ...RIDDEN, stride: 0.6 },
  elephant: { ...RIDDEN, bob: 0.07, stride: 0.36, lift: 0.95 },
  chariot: { ...RIDDEN, bob: 0.05, lift: 0.75 },
};
const STYLES: Record<Weapon, Style> = {
  axe: 0,
  greataxe: 0,
  sword: 0,
  longsword: 0,
  khopesh: 0,
  falx: 0,
  mace: 0,
  club: 0,
  spear: 1,
  pike: 1,
  lance: 1,
  staff: 1,
  bow: 2,
  crossbow: 2,
  javelin: 4,
  sling: 4,
};

const make = (style: Style, gait: Gait, draw: (b: GeoBuilder) => void): Model => {
  const b = new GeoBuilder();
  draw(b);
  return { geo: b.build(true), style, gait };
};
export function modelOf(l: Look): Model {
  if (l.engine)
    return make(3, l.engine === 'trebuchet' ? { ...FOOT, swing: 2.5 } : FOOT, (b) => engine(b, l));
  const style = STYLES[l.weapon] ?? 0;
  return l.mount
    ? make(style, GAITS[l.mount] ?? RIDDEN, (b) => mounted(b, l))
    : make(style, FOOT, (b) => man(b, l));
}

const foot = (k: Plain): Model => make(STYLES[k.weapon], FOOT, (b) => plainMan(b, k)),
  ride = (k: Plain, coat: number, armoured = false): Model =>
    make(STYLES[k.weapon], RIDDEN, (b) => plainRider(b, k, coat, armoured));
const CLOTH = 0xa8977a;
/** The common regiments, and those who only walk the campaign map. */
const COMMON: Record<string, () => Model> = {
  militia: () => foot({ helmet: 'cap', body: CLOTH, shield: 'round', weapon: 'spear', legs: 0x6d6250 }),
  warband: () => foot({ helmet: 'none', body: 0x8a6d4c, shield: 'small', weapon: 'axe', legs: 0x5e5140 }),
  spearmen: () => foot({ helmet: 'bronze', body: 0xd8cdb2, shield: 'big', weapon: 'spear', legs: SKIN }),
  swordsmen: () => foot({ helmet: 'iron', body: 0x858b90, shield: 'big', weapon: 'sword', legs: 0x6b5a45 }),
  pikemen: () => foot({ helmet: 'bronze', body: BRONZE, shield: 'small', weapon: 'pike', legs: SKIN }),
  heavy: () => foot({ helmet: 'crest', body: 0xa9afb4, shield: 'tower', weapon: 'sword', legs: 0x7c8186 }),
  archers: () =>
    foot({ helmet: 'cap', body: TEAM, bodyTeam: 0.75, shield: 'none', weapon: 'bow', legs: 0x6d6250 }),
  crossbows: () =>
    foot({
      helmet: 'kettle',
      body: TEAM,
      bodyTeam: 0.75,
      shield: 'none',
      weapon: 'crossbow',
      legs: 0x4e463b,
    }),
  horsemen: () =>
    ride({ helmet: 'cap', body: CLOTH, shield: 'small', weapon: 'spear', legs: 0x6d6250 }, 0x6a4529),
  cataphracts: () =>
    ride(
      { helmet: 'crest', body: 0xa9afb4, shield: 'none', weapon: 'lance', legs: 0x7c8186 },
      0x3b2c22,
      true,
    ),
  general: () =>
    ride(
      { helmet: 'crest', body: BRONZE, shield: 'small', weapon: 'sword', legs: 0x7a5632, cape: true },
      0xd9d2c4,
    ),
  catapults: () =>
    make(3, FOOT, (b) => {
      catapult(b);
      plainCrew(b);
    }),
  scout: () =>
    foot({ helmet: 'cap', body: 0x6c7a4c, shield: 'none', weapon: 'staff', legs: 0x5e5140, cape: true }),
  settler: () => make(3, RIDDEN, cart),
};
/** For regiments nobody has drawn, such as one from the save of a newer version. */
const PLAIN: Record<UnitClass, string> = {
  infantry: 'swordsmen',
  spear: 'spearmen',
  missile: 'archers',
  cavalry: 'horsemen',
  siege: 'catapults',
};

const models = new Map<string, Model>();
export function model(id: string): Model {
  let m = models.get(id);
  if (m) return m;
  const d = Object.hasOwn(UNITS, id) ? UNITS[id] : undefined;
  if (Object.hasOwn(COMMON, id)) m = COMMON[id]();
  else m = d?.look ? modelOf(d.look) : model(PLAIN[d?.cls ?? 'infantry'] ?? 'swordsmen');
  models.set(id, m);
  return m;
}
