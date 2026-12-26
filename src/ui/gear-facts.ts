/**
 * What equipment and banners do, in words, with the numbers of `data/gear.ts`. The battle uses this too, so it
 * must not import anything from the campaign.
 */

import type { Banner, Gear, GearStat } from '../data/gear';
import type { UnitClass } from '../data/units';

/** The name of each figure, and whether less of it is better. Walking goes unsaid: it changes with running. */
const WORDS: Record<Exclude<GearStat, 'walk'>, [name: string, low?: true]> = {
  atk: ['attack'],
  def: ['defence'],
  armor: ['armour'],
  dmg: ['damage'],
  ap: ['piercing'],
  charge: ['charge'],
  morale: ['morale'],
  run: ['speed'],
  vsCav: ['against cavalry'],
  range: ['range'],
  ammo: ['ammo'],
  reload: ['reload', true],
  mdmg: ['shot damage'],
  scatter: ['scatter', true],
  tire: ['tiring', true],
};

export interface Effect {
  text: string;
  /** Whether it helps the regiment that carries it. */
  good: boolean;
}
const signed = (v: number, unit = ''): string =>
  `${v < 0 ? '−' : '+'}${Math.abs(Math.round(v * 10) / 10)}${unit}`;

/** Every effect as a short text, such as "+7 defence", the good ones first. */
export function effects(g: Gear | Banner): Effect[] {
  const out: Effect[] = [];
  const put = (k: GearStat, value: string, up: boolean): void => {
    if (k === 'walk') return;
    const [name, low] = WORDS[k];
    out.push({ text: `${value} ${name}`, good: up !== !!low });
  };
  for (const [k, v] of Object.entries(g.add ?? {}) as [GearStat, number][])
    put(k, k === 'ap' ? signed(Math.round(v * 100), '%') : signed(v), v > 0);
  for (const [k, v] of Object.entries(g.mul ?? {}) as [GearStat, number][])
    put(k, signed(Math.round((v - 1) * 100), '%'), v > 1);
  const a = 'aura' in g ? g.aura : undefined;
  if (a?.friends)
    out.push({ text: `${signed(a.friends)} morale for itself and friends within ${a.range} m`, good: true });
  if (a?.foes) out.push({ text: `${signed(a.foes)} morale for enemies within ${a.range} m`, good: true });
  if (a?.fallen)
    out.push({ text: `${signed(a.fallen)} morale for friends within ${a.range} m if it runs`, good: false });
  return out.sort((x, y) => Number(y.good) - Number(x.good));
}

export const KINDS: Gear['kind'][] = ['weapon', 'ammunition', 'shield', 'armour', 'mount', 'training'];
export const KIND_NAME: Record<Gear['kind'], string> = {
  weapon: 'Weapon',
  ammunition: 'Ammunition',
  shield: 'Shield',
  armour: 'Armour',
  mount: 'Mount',
  training: 'Training',
};

const ICONS: Record<Gear['kind'], string> = {
  weapon: 'infantry',
  ammunition: 'spear',
  shield: 'shield',
  armour: 'armour',
  mount: 'cavalry',
  training: 'flag',
};
/** Spears, bows and engines are weapons too, but nothing like a sword. */
const ARMS: Partial<Record<UnitClass, string>> = { spear: 'spear', missile: 'missile', siege: 'siege' };
export const iconOf = (g: Gear | Banner): string =>
  !('kind' in g) ? 'flag' : (g.kind === 'weapon' && ARMS[g.cls[0]]) || ICONS[g.kind];
