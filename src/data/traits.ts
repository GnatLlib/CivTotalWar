/** What some regiments do that figures alone cannot say. Rules, AI and screens read the same numbers. */

export type Trait =
  | 'dread'
  | 'inspire'
  | 'dauntless'
  | 'woodsman'
  | 'parthian'
  | 'volley'
  | 'braced'
  | 'horsebane'
  | 'rampage'
  | 'frenzy'
  | 'laststand'
  | 'siegecraft';

export const TRAIT = {
  /** Metres between the centres of two regiments, for every trait that works at a distance. */
  dread: { range: 40, morale: -8 },
  inspire: { range: 45, morale: 5 },
  horsebane: { range: 35, morale: -8, attack: -6 },
  /** Damage to everyone near a beast that has broken, friends included, and how far it reaches. */
  rampage: { range: 7, morale: -10 },
  /** Attack gained at half strength; it grows with every man lost. */
  frenzy: { attack: 10 },
  /** Will not break before losing this share of its men. */
  laststand: { losses: 0.65 },
  /** How much harder it hits gates. */
  siegecraft: { gate: 2.5 },
} as const;

export const TRAITS: Record<Trait, { name: string; desc: string }> = {
  dread: { name: 'Dread', desc: 'Enemies within 40 m lose 8 morale.' },
  inspire: { name: 'Inspiring', desc: 'Friends within 45 m gain 5 morale.' },
  dauntless: { name: 'Dauntless', desc: 'Immune to dread, and not shaken by ambushes.' },
  woodsman: { name: 'Woodsmen', desc: 'Woods do not slow them, and they hide there more easily.' },
  parthian: { name: 'Parthian shot', desc: 'Shoots on the move.' },
  volley: { name: 'Volley', desc: 'Throws its missiles as it charges home.' },
  braced: { name: 'Braced', desc: 'Stops a charge from the front as spears do.' },
  horsebane: { name: 'Horsebane', desc: 'Enemy cavalry within 35 m lose 8 morale and 6 attack.' },
  rampage: { name: 'Rampage', desc: 'When it breaks it tramples whoever is near, friend or enemy.' },
  frenzy: { name: 'Frenzy', desc: 'Fights harder as it loses men: 10 more attack at half strength.' },
  laststand: { name: 'Last stand', desc: 'Never breaks before losing two thirds of its men.' },
  siegecraft: { name: 'Siegecraft', desc: 'Breaks gates two and a half times as fast.' },
};
