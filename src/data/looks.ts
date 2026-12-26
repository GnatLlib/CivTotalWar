/** How soldiers look, as data. `gfx/figures.ts` builds the figures from it. */

export type Helmet =
  | 'none'
  | 'cap'
  | 'bronze'
  | 'iron'
  | 'kettle'
  /** Iron with a crest of the army's colour. */
  | 'crest'
  /** Crest from side to side, for officers and guards. */
  | 'transverse'
  /** Tall feathers or horsehair. */
  | 'plume'
  | 'conical'
  /** Closed Greek helmet. */
  | 'corinthian'
  | 'phrygian'
  | 'horned'
  | 'hood'
  | 'turban'
  /** Striped Egyptian headcloth. */
  | 'nemes'
  /** Iron face mask. */
  | 'mask'
  /** Wolf or lion skin over the head. */
  | 'pelt';
export type Shield =
  | 'none'
  | 'small'
  | 'round'
  | 'big'
  /** Curved rectangle. */
  | 'tower'
  | 'oval'
  /** Crescent. */
  | 'pelta'
  /** Tall, with a rounded top. */
  | 'hide'
  /** Tall wicker rectangle. */
  | 'wicker'
  /** Long and narrow, with a spine. */
  | 'long';
export type Weapon =
  | 'axe'
  /** Two-handed axe. */
  | 'greataxe'
  | 'sword'
  | 'longsword'
  | 'khopesh'
  /** Long inward-curving blade on a haft, two-handed. */
  | 'falx'
  | 'mace'
  | 'club'
  | 'spear'
  | 'pike'
  | 'lance'
  | 'javelin'
  | 'bow'
  | 'crossbow'
  | 'sling'
  | 'staff';
export type Armour = 'none' | 'linen' | 'mail' | 'scale' | 'cuirass' | 'bands' | 'bare';
export type Mount = 'horse' | 'camel' | 'elephant' | 'chariot';
export type Engine =
  | 'catapult'
  /** Two-armed bolt thrower on a stand. */
  | 'ballista'
  /** Small bolt thrower. */
  | 'scorpion'
  /** Long-armed stone thrower. */
  | 'trebuchet'
  /** Pots of fire. */
  | 'firepot';

export interface Look {
  helmet: Helmet;
  shield: Shield;
  weapon: Weapon;
  armour: Armour;
  /** Colour of the tunic, or 'team' for the army's. Armour is drawn over it in its own metal. */
  cloth: number | 'team';
  /** Metal of helmet and armour. Iron if absent. */
  metal?: 'iron' | 'bronze' | 'gold' | 'dark';
  legs: number;
  skin?: number;
  /** A cape of the army's colour, or an animal skin. */
  cape?: 'team' | 'pelt';
  mount?: Mount;
  /** Colour of the mount. */
  coat?: number;
  /** Cloth of the army's colour, or armour, over the mount. */
  barding?: 'cloth' | 'armour';
  /** For siege engines, in place of soldiers. The rest then dresses the crew. */
  engine?: Engine;
}
