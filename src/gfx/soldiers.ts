/** Men, piece by piece: helmets, armour, weapons and shields. See figures.ts for the animated parts. */

import type { Armour, Helmet, Look, Shield, Weapon } from '../data/looks';
import type { GeoBuilder, PartOpts } from './geo';

export const SKIN = 0xc99a74,
  IRON = 0x9aa0a6,
  BRONZE = 0xb08a4a,
  WOOD = 0x7a5632,
  LEATHER = 0x6b4a2f,
  DARK = 0x3a332c,
  TEAM = 0xffffff;
const BLADE = 0xc9ced2,
  TIP = 0xd2d6d9,
  FUR = 0x7b5a38,
  HORN = 0xe6dcc0,
  FLAX = 0xe6dcc3;
export const METAL = { iron: IRON, bronze: BRONZE, gold: 0xe2b33c, dark: 0x4b4f57 };

/** A colour, and how much of the army's own colour is laid over it. */
export interface Dye {
  c: number;
  team: number;
}
const OURS: Dye = { c: TEAM, team: 1 };
type Vec = [number, number, number];
const FACE: Vec = [Math.PI / 2, 0, 0];

/** The parts of a man are measured from the middle of his waist. */
const SHOULDER = 0.5,
  HAND_X = -0.28,
  HAND_Z = 0.46;
const ARM: PartOpts = { part: 3, pivot: [-0.28, SHOULDER, 0] };
const SHIELD_ARM: PartOpts = { part: 4, pivot: [0.28, SHOULDER, 0] };

const shade = (c: number, k: number): number =>
  [16, 8, 0].reduce((sum, s) => sum + (Math.min(255, Math.round(((c >> s) & 255) * k)) << s), 0);

export function helmet(b: GeoBuilder, kind: Helmet, metal: number, cloth: Dye): void {
  const y = 0.84;
  const pot = (c: number): GeoBuilder => b.cyl(0.07, 0.19, 0.22, 7, c, { p: [0, y + 0.02, 0] });
  const eyes = (z: number): GeoBuilder => b.box(0.17, 0.045, 0.02, 0x17130f, { p: [0, y - 0.07, z] });
  switch (kind) {
    case 'cap':
      b.box(0.28, 0.12, 0.28, LEATHER, { p: [0, y, 0] });
      break;
    case 'bronze':
      b.cyl(0.05, 0.19, 0.24, 7, BRONZE, { p: [0, y + 0.03, 0] });
      break;
    case 'iron':
      pot(metal);
      break;
    case 'kettle':
      b.cyl(0.1, 0.27, 0.16, 8, metal, { p: [0, y + 0.02, 0] });
      break;
    case 'crest':
      b.cyl(0.08, 0.19, 0.22, 7, metal, { p: [0, y + 0.02, 0] });
      b.box(0.06, 0.18, 0.36, TEAM, { p: [0, y + 0.2, -0.02], team: 1 });
      break;
    case 'transverse':
      pot(metal);
      b.box(0.56, 0.2, 0.08, TEAM, { p: [0, y + 0.2, 0], team: 1 });
      b.box(0.3, 0.12, 0.07, TEAM, { p: [0, y + 0.34, 0], team: 1 });
      break;
    case 'plume':
      pot(metal);
      for (const [x, tilt] of [
        [-0.12, 0.28],
        [0, 0],
        [0.12, -0.28],
      ])
        b.box(0.08, 0.5, 0.05, TEAM, {
          p: [x * 1.5, y + 0.34, -0.03],
          r: [-0.12, 0, tilt],
          team: x ? 1 : 0.4,
        });
      break;
    case 'conical':
      b.cyl(0, 0.2, 0.5, 7, metal, { p: [0, y + 0.15, 0] });
      b.box(0.3, 0.22, 0.1, shade(metal, 0.8), { p: [0, y - 0.14, -0.11] });
      break;
    case 'corinthian':
      b.cyl(0.15, 0.19, 0.4, 7, metal, { p: [0, y - 0.04, 0] });
      eyes(0.185);
      b.box(0.045, 0.2, 0.02, 0x17130f, { p: [0, y - 0.15, 0.185] });
      b.box(0.07, 0.2, 0.52, TEAM, { p: [0, y + 0.25, -0.06], team: 1 });
      b.box(0.07, 0.36, 0.12, TEAM, { p: [0, y + 0.02, -0.29], r: [0.2, 0, 0], team: 1 });
      break;
    case 'phrygian':
      b.cyl(0.1, 0.2, 0.3, 7, metal, { p: [0, y + 0.05, 0] });
      b.box(0.15, 0.24, 0.2, metal, { p: [0, y + 0.26, 0.05], r: [0.7, 0, 0] });
      b.box(0.3, 0.2, 0.08, shade(metal, 0.8), { p: [0, y - 0.12, -0.11] });
      break;
    case 'horned':
      pot(metal);
      for (const x of [-1, 1])
        b.cyl(0.0, 0.06, 0.4, 4, HORN, { p: [x * 0.27, y + 0.18, 0], r: [0, 0, -x * 0.7] });
      break;
    case 'hood':
      b.cyl(0.03, 0.23, 0.36, 6, cloth.c, { p: [0, y + 0.02, -0.04], team: cloth.team });
      b.cyl(0.18, 0.31, 0.2, 6, cloth.c, { p: [0, y - 0.24, -0.01], team: cloth.team });
      break;
    case 'turban':
      b.cyl(0.17, 0.25, 0.2, 8, 0xe9e0cb, { p: [0, y + 0.03, -0.01] });
      b.cyl(0.05, 0.15, 0.12, 6, TEAM, { p: [0, y + 0.18, -0.01], team: 1 });
      break;
    case 'nemes':
      // Wide at the shoulders, with a gold band over the brow.
      b.cyl(0.14, 0.2, 0.2, 6, 0xf0e6cb, { p: [0, y + 0.02, -0.02] });
      b.box(0.5, 0.4, 0.1, 0xf0e6cb, { p: [0, y - 0.18, -0.11] });
      for (const h of [-0.06, -0.2, -0.34]) b.box(0.52, 0.06, 0.12, TEAM, { p: [0, y + h, -0.11], team: 1 });
      b.box(0.3, 0.05, 0.05, METAL.gold, { p: [0, y - 0.03, 0.14] });
      break;
    case 'mask':
      b.cyl(0.08, 0.2, 0.26, 7, metal, { p: [0, y + 0.04, 0] });
      b.box(0.25, 0.28, 0.06, 0xd9dcdf, { p: [0, y - 0.11, 0.15] });
      eyes(0.185);
      b.cyl(0, 0.04, 0.2, 4, metal, { p: [0, y + 0.26, 0] });
      break;
    case 'pelt':
      b.box(0.32, 0.2, 0.36, FUR, { p: [0, y + 0.02, 0.02] });
      b.box(0.18, 0.12, 0.18, shade(FUR, 1.25), { p: [0, y + 0.03, 0.25] });
      for (const x of [-0.12, 0.12]) b.cyl(0, 0.06, 0.13, 4, FUR, { p: [x, y + 0.18, -0.04] });
      b.box(0.56, 0.16, 0.34, FUR, { p: [0, y - 0.27, -0.04] });
      break;
    default:
      b.box(0.27, 0.1, 0.27, DARK, { p: [0, y, -0.01] });
  }
}

/** What covers the chest. Returns the colour of the sleeves. */
function armour(b: GeoBuilder, kind: Armour, metal: number, cloth: Dye, skin: number): Dye {
  const chest = (c: number, team = 0): GeoBuilder => b.box(0.44, 0.58, 0.26, c, { p: [0, 0.29, 0], team });
  const rows = (c: number, at: number[]): void => {
    for (const y of at) b.box(0.455, 0.05, 0.275, c, { p: [0, y, 0] });
  };
  switch (kind) {
    case 'bare':
      chest(skin);
      b.box(0.1, 0.66, 0.29, LEATHER, { p: [0, 0.3, 0], r: [0, 0, 0.55] });
      return { c: skin, team: 0 };
    case 'linen':
      chest(FLAX);
      b.box(0.52, 0.09, 0.3, shade(FLAX, 0.86), { p: [0, 0.55, 0] });
      return cloth;
    case 'mail':
      chest(shade(metal, 0.84));
      b.box(0.5, 0.1, 0.3, shade(metal, 0.7), { p: [0, 0.54, 0] });
      return { c: shade(metal, 0.76), team: 0 };
    case 'scale':
      chest(metal);
      rows(shade(metal, 0.66), [0.16, 0.3, 0.44]);
      return { c: shade(metal, 0.9), team: 0 };
    case 'cuirass':
      chest(shade(metal, 1.12));
      b.box(0.38, 0.2, 0.05, shade(metal, 1.25), { p: [0, 0.42, 0.13] });
      return { c: skin, team: 0 };
    case 'bands':
      chest(shade(metal, 1.06));
      rows(shade(metal, 0.62), [0.12, 0.27]);
      b.box(0.66, 0.13, 0.33, shade(metal, 1.16), { p: [0, 0.54, 0] });
      return cloth;
    default:
      chest(cloth.c, cloth.team);
      return cloth;
  }
}

/** Swung or aimed with both hands; the shield then hangs on the back. */
const TWO_HANDED: Weapon[] = ['greataxe', 'falx', 'bow', 'crossbow'];

export function weapon(b: GeoBuilder, kind: Weapon): void {
  const x = HAND_X,
    y = SHOULDER,
    z = HAND_Z,
    w = ARM;
  const pole = (len: number, back: number, tip: number, o: PartOpts = w): void => {
    b.box(0.045, 0.045, len, WOOD, { ...o, p: [x, y, z + len / 2 - back] });
    b.box(0.09, 0.05, tip, TIP, { ...o, p: [x, y, z + len - back + tip / 2] });
  };
  switch (kind) {
    case 'sword':
      b.box(0.05, 0.72, 0.09, BLADE, { ...w, p: [x, y + 0.38, z + 0.08], r: [0.35, 0, 0] });
      break;
    case 'longsword':
      b.box(0.05, 1.12, 0.12, BLADE, { ...w, p: [x, y + 0.6, z + 0.16], r: [0.3, 0, 0] });
      b.box(0.26, 0.06, 0.07, BRONZE, { ...w, p: [x, y + 0.07, z + 0.02], r: [0.3, 0, 0] });
      break;
    case 'khopesh':
      b.box(0.05, 0.4, 0.06, 0x8d6a36, { ...w, p: [x, y + 0.2, z + 0.03], r: [0.15, 0, 0] });
      b.box(0.05, 0.36, 0.13, 0xd9ab58, { ...w, p: [x, y + 0.5, z + 0.18], r: [0.85, 0, 0] });
      b.box(0.05, 0.3, 0.12, 0xd9ab58, { ...w, p: [x, y + 0.73, z + 0.27], r: [-0.2, 0, 0] });
      break;
    case 'axe':
      b.box(0.05, 0.78, 0.05, WOOD, { ...w, p: [x, y + 0.3, z + 0.06], r: [0.3, 0, 0] });
      b.box(0.05, 0.2, 0.26, IRON, { ...w, p: [x, y + 0.6, z + 0.24], r: [0.3, 0, 0] });
      break;
    case 'greataxe':
      b.box(0.07, 1.6, 0.07, WOOD, { ...w, p: [x, y + 0.4, z + 0.06], r: [0.2, 0, 0] });
      b.slab(
        [
          [-0.1, -0.1],
          [0.34, -0.3],
          [0.42, 0],
          [0.34, 0.3],
          [-0.1, 0.1],
          [-0.3, 0.2],
          [-0.3, -0.2],
        ],
        0.06,
        BLADE,
        { ...w, p: [x + 0.03, y + 1.02, z + 0.2], r: [0.2, -Math.PI / 2, 0] },
      );
      break;
    case 'falx':
      b.box(0.07, 1.05, 0.07, WOOD, { ...w, p: [x, y + 0.15, z], r: [0.1, 0, 0] });
      b.box(0.05, 0.55, 0.14, BLADE, { ...w, p: [x, y + 0.9, z + 0.13], r: [0.35, 0, 0] });
      b.box(0.05, 0.45, 0.13, BLADE, { ...w, p: [x, y + 1.24, z + 0.41], r: [1.05, 0, 0] });
      b.cyl(0, 0.08, 0.3, 4, BLADE, { ...w, p: [x, y + 1.24, z + 0.72], r: [1.9, 0, 0] });
      break;
    case 'mace':
      b.box(0.05, 0.7, 0.05, WOOD, { ...w, p: [x, y + 0.28, z + 0.05], r: [0.25, 0, 0] });
      b.ico(0.15, 0x858b91, { ...w, p: [x, y + 0.68, z + 0.15] });
      break;
    case 'club':
      b.cyl(0.13, 0.05, 0.95, 5, 0x6a4826, { ...w, p: [x, y + 0.4, z + 0.09], r: [0.25, 0, 0] });
      break;
    case 'spear':
      pole(2.3, 0.9, 0.26);
      break;
    case 'pike':
      pole(5.2, 1.4, 0.3);
      break;
    case 'lance':
      pole(3.4, 1.1, 0.34);
      break;
    case 'staff':
      pole(1.8, 0.9, 0.02);
      break;
    case 'javelin':
      pole(1.7, 0.75, 0.26, { ...w, part: 10 });
      for (const k of [0, 1])
        b.box(0.04, 1.5, 0.04, WOOD, {
          ...SHIELD_ARM,
          p: [0.36 + k * 0.08, y + 0.1, 0.26],
          r: [0.12, 0, -0.1 - k * 0.12],
        });
      break;
    case 'sling':
      // Trails from the hand, so it hangs down until the arm goes up.
      for (const dx of [-0.05, 0.05])
        b.box(0.03, 0.03, 0.66, 0xd8c9a4, { ...w, part: 10, p: [x + dx, y, z - 0.33], r: [0, dx, 0] });
      b.ico(0.12, 0x5e564d, { ...w, part: 10, p: [x, y, z - 0.7] });
      b.box(0.26, 0.24, 0.16, LEATHER, { p: [0.28, 0.02, 0.06] });
      break;
    case 'bow':
      b.box(0.05, 0.5, 0.05, WOOD, { ...w, p: [x, y + 0.26, z + 0.1], r: [-0.35, 0, 0] });
      b.box(0.05, 0.5, 0.05, WOOD, { ...w, p: [x, y - 0.24, z + 0.1], r: [0.35, 0, 0] });
      b.cyl(0.08, 0.07, 0.5, 5, LEATHER, { p: [0.1, 0.36, -0.2], r: [0, 0, 0.35] });
      break;
    case 'crossbow':
      b.box(0.07, 0.07, 0.7, WOOD, { ...w, p: [x, y + 0.05, z] });
      b.box(0.72, 0.05, 0.06, IRON, { ...w, p: [x, y + 0.05, z + 0.28] });
      break;
  }
}

const arc = (r: number, from: number, to: number, n: number, y = 0): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [Math.cos(a) * r, y + Math.sin(a) * r];
  });
const CRESCENT = [...arc(0.46, 140, 400, 9), ...arc(0.31, -10, -170, 4, 0.2)];
const ROUND_TOP: [number, number][] = [[-0.33, -0.6], [0.33, -0.6], ...arc(0.33, 0, 180, 5, 0.3)];
const LOZENGE: [number, number][] = [
  [-0.13, -0.78],
  [0.13, -0.78],
  [0.27, -0.35],
  [0.27, 0.35],
  [0.13, 0.78],
  [-0.13, 0.78],
  [-0.27, 0.35],
  [-0.27, -0.35],
];

export function shield(b: GeoBuilder, kind: Shield, o: PartOpts = SHIELD_ARM): void {
  const y = SHOULDER;
  const disc = (r: number, x: number, h: number, z: number): void => {
    b.cyl(r, r, 0.05, 9, TEAM, { ...o, p: [x, h, z], r: FACE, team: 1 });
    b.cyl(r * 0.28, r * 0.34, 0.08, 6, BRONZE, { ...o, p: [x, h, z + 0.03], r: FACE });
  };
  switch (kind) {
    case 'small':
      disc(0.25, 0.26, y - 0.1, 0.34);
      break;
    case 'round':
      disc(0.36, 0.2, y - 0.12, 0.34);
      break;
    case 'big':
      disc(0.45, 0.14, y - 0.14, 0.36);
      break;
    case 'tower':
      b.box(0.36, 1.1, 0.06, TEAM, { ...o, p: [0.12, y - 0.26, 0.42], team: 1 });
      for (const x of [-1, 1])
        b.box(0.24, 1.1, 0.06, TEAM, {
          ...o,
          p: [0.12 + x * 0.27, y - 0.26, 0.36],
          r: [0, x * 0.55, 0],
          team: 1,
        });
      b.box(0.09, 0.95, 0.04, METAL.gold, { ...o, p: [0.12, y - 0.26, 0.46] });
      b.box(0.26, 0.24, 0.07, METAL.gold, { ...o, p: [0.12, y - 0.26, 0.47] });
      break;
    case 'oval':
      b.cyl(0.36, 0.36, 0.05, 10, TEAM, {
        ...o,
        p: [0.13, y - 0.2, 0.36],
        r: FACE,
        s: [1, 1, 1.6],
        team: 1,
      });
      b.box(0.08, 0.95, 0.06, HORN, { ...o, p: [0.13, y - 0.2, 0.39] });
      b.box(0.24, 0.16, 0.08, IRON, { ...o, p: [0.13, y - 0.2, 0.41] });
      break;
    case 'pelta':
      b.slab(CRESCENT, 0.05, TEAM, { ...o, p: [0.18, y - 0.12, 0.33], team: 1 });
      b.box(0.36, 0.07, 0.04, HORN, { ...o, p: [0.18, y - 0.3, 0.39] });
      break;
    case 'hide':
      b.slab(ROUND_TOP, 0.05, 0xeadfc6, { ...o, p: [0.12, y - 0.2, 0.34] });
      b.box(0.26, 0.3, 0.03, 0x6f4a2c, { ...o, p: [0.24, y - 0.56, 0.39] });
      b.box(0.67, 0.3, 0.03, TEAM, { ...o, p: [0.12, y - 0.1, 0.39], team: 1 });
      break;
    case 'wicker':
      b.box(0.82, 1.32, 0.06, 0xcdab68, { ...o, p: [0.12, y - 0.24, 0.36] });
      for (const h of [-0.42, 0.42])
        b.box(0.84, 0.1, 0.07, 0x8a6a38, { ...o, p: [0.12, y - 0.24 + h, 0.365] });
      b.box(0.46, 0.5, 0.05, TEAM, { ...o, p: [0.12, y - 0.24, 0.385], team: 1 });
      break;
    case 'long':
      b.slab(LOZENGE, 0.05, TEAM, { ...o, p: [0.14, y - 0.2, 0.34], team: 1 });
      b.box(0.07, 1.3, 0.05, 0xd6cba8, { ...o, p: [0.14, y - 0.2, 0.4] });
      b.box(0.3, 0.15, 0.08, IRON, { ...o, p: [0.14, y - 0.2, 0.41] });
      break;
  }
}

/** The common regiments have no look: their colours are set by hand. */
export interface Plain {
  helmet: Helmet;
  body: number;
  bodyTeam?: number;
  shield: Shield;
  weapon: Weapon;
  legs: number;
  cape?: boolean;
}
const cloak = (b: GeoBuilder): GeoBuilder =>
  b.box(0.5, 0.95, 0.05, TEAM, { p: [0, 0.12, -0.2], r: [0.14, 0, 0], team: 1 });
const arm = (b: GeoBuilder, d: Dye): GeoBuilder =>
  b.box(0.12, 0.12, 0.5, d.c, { ...ARM, p: [-0.28, SHOULDER, 0.2], team: d.team });
const offArm = (b: GeoBuilder, d: Dye): GeoBuilder =>
  b.box(0.12, 0.12, 0.36, d.c, { ...SHIELD_ARM, p: [0.28, SHOULDER - 0.08, 0.15], team: d.team });

export function plainTorso(b: GeoBuilder, k: Plain): void {
  const bare = { c: k.body, team: 0 };
  b.box(0.44, 0.58, 0.26, k.body, { p: [0, 0.29, 0], team: k.bodyTeam ?? 0 });
  b.box(0.48, 0.2, 0.3, TEAM, { p: [0, -0.04, 0], team: 1 });
  b.box(0.24, 0.26, 0.24, SKIN, { p: [0, 0.74, 0.01] });
  helmet(b, k.helmet, IRON, bare);
  if (k.cape) cloak(b);
  arm(b, bare);
  weapon(b, k.weapon);
  offArm(b, bare);
  if (k.shield === 'tower') {
    b.box(0.62, 1.0, 0.06, TEAM, { ...SHIELD_ARM, p: [0.12, SHOULDER - 0.26, 0.36], team: 1 });
    b.box(0.12, 0.8, 0.05, BRONZE, { ...SHIELD_ARM, p: [0.12, SHOULDER - 0.26, 0.4] });
  } else shield(b, k.shield);
}

/** A man from the waist up. Crews and drivers go without arms. */
export function torso(b: GeoBuilder, l: Look, armed = true): void {
  const cloth: Dye = l.cloth === 'team' ? { c: DARK, team: 0.8 } : { c: l.cloth, team: 0 },
    metal = METAL[l.metal ?? 'iron'] ?? IRON,
    skin = l.skin ?? SKIN;
  const sleeve = armour(b, l.armour, metal, cloth, skin);
  // A belt in the army's colour over the skirt of the tunic.
  b.box(0.47, 0.24, 0.29, cloth.c, { p: [0, -0.12, 0], team: cloth.team });
  b.box(0.49, 0.1, 0.31, TEAM, { p: [0, 0.02, 0], team: 1 });
  b.box(0.24, 0.26, 0.24, skin, { p: [0, 0.74, 0.01] });
  helmet(b, l.helmet, metal, cloth);
  if (l.cape === 'team') cloak(b);
  if (l.cape === 'pelt') {
    b.box(0.5, 0.8, 0.07, FUR, { p: [0, 0.2, -0.2], r: [0.14, 0, 0] });
    b.box(0.58, 0.14, 0.34, shade(FUR, 0.8), { p: [0, 0.57, -0.02] });
  }
  const both = TWO_HANDED.includes(l.weapon),
    carried = armed && l.shield !== 'none';
  // From above the shoulders show most, so someone with nothing else in the army's colour wears it there.
  if (!carried && !cloth.team && l.cape !== 'team')
    b.box(0.5, 0.1, 0.31, TEAM, { p: [0, 0.6, 0], team: OURS.team });
  arm(b, sleeve);
  if (armed && (l.weapon === 'greataxe' || l.weapon === 'falx'))
    b.box(0.12, 0.12, 0.66, sleeve.c, {
      part: 3,
      pivot: [0.28, SHOULDER, 0],
      p: [0.04, SHOULDER - 0.02, 0.23],
      r: [0, -0.8, 0],
      team: sleeve.team,
    });
  else offArm(b, sleeve);
  if (!armed) return;
  weapon(b, l.weapon);
  if (carried && both) b.within({ p: [0.12, 0, 0.12], ry: Math.PI }, () => shield(b, l.shield, {}));
  else shield(b, l.shield);
}

const legs = (b: GeoBuilder, c: number, part: boolean): void => {
  for (const [k, x] of [
    [1, 0.12],
    [2, -0.12],
  ])
    b.box(0.17, 0.78, 0.19, c, { part: part ? k : 0, pivot: [x, 0.78, 0], p: [x, 0.39, 0] });
};
const WAIST = 0.82;
export function plainMan(b: GeoBuilder, k: Plain): void {
  legs(b, k.legs, true);
  b.within({ p: [0, WAIST, 0] }, () => plainTorso(b, k));
}
/** A man on foot. `still` is for those who stand on something that moves. */
export function man(b: GeoBuilder, l: Look, armed = true, still = false): void {
  legs(b, l.legs, !still);
  b.within({ p: [0, WAIST, 0] }, () => torso(b, l, armed));
}
