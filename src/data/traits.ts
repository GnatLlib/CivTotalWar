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

/** `battle/traits.ts` and its neighbours put these to use. */
export const TRAIT = {
  /**
   * Metres between the centres of two regiments, for every trait that works at a distance. A regiment feels only
   * the worst fright in range, whether it comes from a trait or a banner, and only the best encouragement.
   */
  dread: { range: 40, morale: -8 },
  inspire: { range: 45, morale: 5 },
  horsebane: { range: 35, morale: -8, attack: -6 },
  /**
   * Once broken: damage, twice a second and by chance, to everyone within reach of a beast's body, friends
   * included, and the fright it gives its own side. The enemy is glad to see it go. It needs some seconds to turn
   * and get up speed, so those who broke it are mostly spared.
   */
  rampage: { reach: 0.8, chance: 0.5, damage: 14, after: 2.5, range: 30, morale: -10 },
  /** Attack gained at half strength; it grows with every man lost. */
  frenzy: { attack: 10 },
  /** Will not break before losing this share of its men. */
  laststand: { losses: 0.8 },
  /** How much harder it hits gates. */
  siegecraft: { gate: 2.5 },
  /** How much further its shots stray when loosed on the move. */
  parthian: { scatter: 1.4 },
  /** Share of the usual distance at which it is noticed in the woods, and of its men who must be under the trees. */
  woodsman: { spot: 0.6, cover: 0.5 },
} as const;

export const TRAITS: Record<Trait, { name: string; desc: string }> = {
  dread: { name: 'Dread', desc: 'Enemies within 40 m lose 8 morale.' },
  inspire: { name: 'Inspiring', desc: 'They and friends within 45 m gain 5 morale.' },
  dauntless: { name: 'Dauntless', desc: 'Immune to dread and rampaging beasts, and not shaken by ambushes.' },
  woodsman: {
    name: 'Woodsmen',
    desc: 'Woods do not slow them, and enemies must come 40% closer to find them there.',
  },
  parthian: { name: 'Parthian shot', desc: 'Shoots on the move, though less accurately.' },
  volley: { name: 'Volley', desc: 'Throws its missiles as it charges home.' },
  braced: { name: 'Braced', desc: 'Stops a charge from the front as spears do.' },
  horsebane: {
    name: 'Horsebane',
    desc: 'Enemy horsemen and chariots within 35 m lose 8 morale and 6 attack.',
  },
  rampage: {
    name: 'Rampage',
    desc: 'When it breaks it tramples whoever is near, friend or enemy, and friends within 30 m lose 10 morale.',
  },
  frenzy: { name: 'Frenzy', desc: 'Fights harder as it loses men: 10 more attack at half strength.' },
  laststand: { name: 'Last stand', desc: 'Never breaks before losing four fifths of its men.' },
  siegecraft: { name: 'Siegecraft', desc: 'Breaks gates two and a half times as fast.' },
};
