export type UnitClass = 'infantry' | 'spear' | 'missile' | 'cavalry' | 'siege';

export interface UnitDef {
  id: string;
  name: string;
  cls: UnitClass;
  /** Full-strength headcount (engines for siege). */
  men: number;
  hp: number;
  atk: number;
  def: number;
  /** Percent of non-piercing damage absorbed. */
  armor: number;
  dmg: number;
  /** Share of damage that ignores armour. */
  ap: number;
  /** Extra attack and damage on impact, fading over a few seconds. */
  charge: number;
  morale: number;
  walk: number;
  run: number;
  reach: number;
  /** Seconds between blows. */
  interval: number;
  mass: number;
  vsCav: number;
  range: number;
  minRange: number;
  ammo: number;
  reload: number;
  mdmg: number;
  /** Shot scatter in metres per 100 m of range. */
  scatter: number;
  cost: number;
  upkeep: number;
  tech: string | null;
  needs: 'iron' | 'horses' | null;
  /** Campaign movement points. */
  mp: number;
  /** Weight used by auto-resolve and the AI. */
  power: number;
  files: number;
  spacing: number;
  /** How fast it tires; 1 is usual. */
  tire: number;
  desc: string;
  recruitable: boolean;
}

const base = {
  hp: 20,
  ap: 0.15,
  charge: 6,
  morale: 50,
  walk: 2.4,
  run: 4.6,
  reach: 1.7,
  interval: 1.7,
  mass: 1,
  vsCav: 0,
  range: 0,
  minRange: 0,
  ammo: 0,
  reload: 0,
  mdmg: 0,
  scatter: 0,
  needs: null,
  mp: 3,
  files: 20,
  spacing: 1.15,
  tire: 1,
  tech: null,
  recruitable: true,
} as const;

type Def = Omit<UnitDef, keyof typeof base> & Partial<UnitDef>;
const u = (d: Def): UnitDef => ({ ...base, ...d }) as UnitDef;

const LIST: UnitDef[] = [
  u({
    id: 'militia',
    name: 'Town Watch',
    cls: 'spear',
    men: 60,
    atk: 20,
    def: 22,
    armor: 10,
    dmg: 6,
    morale: 40,
    reach: 2.2,
    vsCav: 8,
    cost: 0,
    upkeep: 0,
    power: 7,
    recruitable: false,
    desc: 'Townsfolk with spears who defend their city for free.',
  }),
  u({
    id: 'warband',
    name: 'Warband',
    cls: 'infantry',
    men: 80,
    atk: 27,
    def: 20,
    armor: 10,
    dmg: 7,
    charge: 10,
    morale: 48,
    cost: 24,
    upkeep: 1,
    power: 10,
    desc: 'Cheap axemen. They hit hard on the charge and tire of a long fight.',
  }),
  u({
    id: 'spearmen',
    name: 'Spearmen',
    cls: 'spear',
    men: 80,
    atk: 23,
    def: 31,
    armor: 25,
    dmg: 6,
    charge: 4,
    morale: 55,
    reach: 2.4,
    vsCav: 16,
    mass: 1.1,
    cost: 34,
    upkeep: 1,
    tech: 'bronze',
    power: 13,
    desc: 'A steady shield line that stops cavalry from the front.',
  }),
  u({
    id: 'swordsmen',
    name: 'Swordsmen',
    cls: 'infantry',
    men: 80,
    atk: 34,
    def: 32,
    armor: 35,
    dmg: 8,
    charge: 8,
    morale: 62,
    cost: 50,
    upkeep: 2,
    tech: 'iron',
    needs: 'iron',
    power: 18,
    desc: 'Dependable line infantry that beats spears in a straight fight.',
  }),
  u({
    id: 'pikemen',
    name: 'Pikemen',
    cls: 'spear',
    men: 90,
    atk: 33,
    def: 48,
    armor: 35,
    dmg: 8,
    charge: 5,
    morale: 66,
    reach: 4.4,
    vsCav: 26,
    mass: 1.2,
    walk: 2,
    run: 3.7,
    files: 15,
    spacing: 1,
    cost: 62,
    upkeep: 2,
    tech: 'drill',
    power: 21,
    desc: 'Nearly unbreakable from the front, slow to turn and helpless from behind.',
  }),
  u({
    id: 'heavy',
    name: 'Heavy Infantry',
    cls: 'infantry',
    men: 80,
    atk: 42,
    def: 42,
    armor: 55,
    dmg: 9,
    ap: 0.3,
    charge: 9,
    morale: 74,
    mass: 1.25,
    walk: 2.2,
    run: 4.1,
    cost: 80,
    upkeep: 3,
    tech: 'steel',
    needs: 'iron',
    power: 28,
    desc: 'Armoured professionals who can hold any line and break most of them.',
  }),
  u({
    id: 'archers',
    name: 'Archers',
    cls: 'missile',
    men: 60,
    atk: 14,
    def: 12,
    armor: 5,
    dmg: 5,
    charge: 2,
    morale: 42,
    run: 4.9,
    range: 110,
    ammo: 24,
    reload: 5.2,
    mdmg: 9,
    scatter: 3.4,
    files: 20,
    spacing: 1.4,
    cost: 34,
    upkeep: 1,
    tech: 'archery',
    power: 12,
    desc: 'Volleys at long range. Keep them behind something solid.',
  }),
  u({
    id: 'crossbows',
    name: 'Crossbowmen',
    cls: 'missile',
    men: 60,
    atk: 18,
    def: 18,
    armor: 25,
    dmg: 5,
    charge: 2,
    morale: 50,
    range: 105,
    ammo: 20,
    reload: 7.4,
    mdmg: 17,
    ap: 0.55,
    scatter: 2.4,
    files: 20,
    spacing: 1.4,
    cost: 64,
    upkeep: 2,
    tech: 'machinery',
    power: 18,
    desc: 'Slow to load, but their bolts punch through armour.',
  }),
  u({
    id: 'horsemen',
    name: 'Horsemen',
    cls: 'cavalry',
    men: 40,
    hp: 34,
    atk: 28,
    def: 22,
    armor: 15,
    dmg: 8,
    charge: 24,
    morale: 54,
    walk: 4.2,
    run: 11,
    reach: 2.4,
    interval: 1.6,
    mass: 3.2,
    files: 14,
    spacing: 2,
    mp: 5,
    cost: 50,
    upkeep: 2,
    tech: 'riding',
    needs: 'horses',
    power: 16,
    desc: 'Fast flankers for running down archers and broken men.',
  }),
  u({
    id: 'cataphracts',
    name: 'Cataphracts',
    cls: 'cavalry',
    men: 40,
    hp: 44,
    atk: 38,
    def: 34,
    armor: 55,
    dmg: 10,
    ap: 0.35,
    charge: 38,
    morale: 72,
    walk: 3.8,
    run: 9.4,
    reach: 2.8,
    interval: 1.7,
    mass: 4.2,
    files: 14,
    spacing: 2,
    mp: 5,
    cost: 95,
    upkeep: 3,
    tech: 'stirrups',
    needs: 'horses',
    power: 32,
    desc: 'Armoured lancers. One good charge can end a battle.',
  }),
  u({
    id: 'catapults',
    name: 'Catapults',
    cls: 'siege',
    men: 4,
    hp: 130,
    atk: 8,
    def: 6,
    armor: 20,
    dmg: 4,
    charge: 0,
    morale: 45,
    walk: 1.5,
    run: 1.9,
    reach: 2.4,
    mass: 9,
    range: 210,
    minRange: 45,
    ammo: 22,
    reload: 11,
    mdmg: 32,
    ap: 0.8,
    scatter: 5,
    files: 4,
    spacing: 7,
    mp: 2,
    cost: 60,
    upkeep: 2,
    tech: 'mathematics',
    power: 15,
    desc: 'Stones for walls, gates and packed formations.',
  }),
  u({
    id: 'general',
    name: "General's Guard",
    cls: 'cavalry',
    men: 20,
    hp: 48,
    atk: 40,
    def: 38,
    armor: 45,
    dmg: 10,
    ap: 0.3,
    charge: 26,
    morale: 84,
    walk: 4,
    run: 10,
    reach: 2.5,
    interval: 1.6,
    mass: 3.6,
    files: 10,
    spacing: 2,
    mp: 5,
    cost: 0,
    upkeep: 0,
    power: 10,
    recruitable: false,
    desc: 'Your general and sworn riders. Nearby troops fight harder while they live.',
  }),
];

export const UNITS: Record<string, UnitDef> = Object.fromEntries(LIST.map((d) => [d.id, d]));
export const RECRUITABLE = LIST.filter((d) => d.recruitable);
export const ARMY_CAP = 12;
/** Most regiments one side may field once neighbouring armies join in. */
export const BATTLE_CAP = 18;
