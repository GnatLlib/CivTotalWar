/** Siege engines and their crews, and the settlers' cart. */

import type { Look } from '../data/looks';
import type { GeoBuilder, PartOpts } from './geo';
import { DARK, man, SKIN, TEAM, WOOD } from './soldiers';

type Vec = [number, number, number];
const WHEEL = 0x5b3f24,
  ROPE = 0xcbb68a,
  STONE = 0x77716a,
  AXLE: Vec = [0, 0, Math.PI / 2];

export function catapult(b: GeoBuilder): void {
  for (const x of [-0.8, 0.8]) {
    b.box(0.22, 0.26, 3.4, WOOD, { p: [x, 0.65, 0] });
    b.box(0.2, 1.7, 0.24, WOOD, { p: [x, 1.45, 0.5] });
    b.box(0.16, 1.7, 0.18, 0x664525, { p: [x, 1.4, 0.05], r: [0.55, 0, 0] });
    for (const z of [-1.2, 1.2]) b.cyl(0.55, 0.55, 0.16, 10, WHEEL, { p: [x * 1.25, 0.55, z], r: AXLE });
  }
  b.box(1.9, 0.24, 0.24, WOOD, { p: [0, 2.25, 0.5] });
  b.box(1.8, 0.2, 0.2, WOOD, { p: [0, 0.7, -1.5] });
  b.box(1.8, 0.35, 0.05, TEAM, { p: [0, 1.95, 0.66], team: 1 });
  const arm: PartOpts = { part: 3, pivot: [0, 0.95, 0.4] };
  b.box(0.2, 0.2, 2.5, 0x8a6238, { ...arm, p: [0, 0.98, -0.75] });
  b.cyl(0.38, 0.22, 0.26, 7, 0x4d3620, { ...arm, p: [0, 1.12, -1.95] });
}
export function plainCrew(b: GeoBuilder): void {
  for (const [x, z] of [
    [-1.7, -1],
    [1.7, -0.4],
  ]) {
    b.box(0.36, 0.78, 0.22, DARK, { p: [x, 0.39, z] });
    b.box(0.44, 0.58, 0.26, TEAM, { p: [x, 1.07, z], team: 1 });
    b.box(0.24, 0.26, 0.24, SKIN, { p: [x, 1.52, z] });
  }
}

/** A stock with a sprung arm on either side. The bolt and the string are drawn back between shots. */
function boltThrower(b: GeoBuilder): void {
  const slide: PartOpts = { part: 13 };
  b.box(0.3, 0.22, 3.0, WOOD, { p: [0, 1.4, -0.2] });
  b.box(1.5, 0.14, 0.34, WOOD, { p: [0, 1.75, 0.95] });
  b.box(1.5, 0.14, 0.34, WOOD, { p: [0, 1.05, 0.95] });
  b.box(0.8, 0.3, 0.06, TEAM, { p: [0, 1.98, 1.0], team: 1 });
  for (const x of [-1, 1]) {
    b.cyl(0.15, 0.15, 0.6, 6, ROPE, { p: [x * 0.52, 1.4, 0.95] });
    b.box(1.15, 0.13, 0.13, 0x8a6238, { p: [x * 1.12, 1.4, 0.68], r: [0, x * 0.5, 0] });
    b.box(1.75, 0.05, 0.05, ROPE, { ...slide, p: [x * 0.8, 1.45, -0.17], r: [0, -x * 0.4, 0] });
  }
  b.box(0.07, 0.07, 1.7, 0xd8c9a4, { ...slide, p: [0, 1.56, 0.25] });
  b.cyl(0, 0.12, 0.34, 4, 0xd2d6d9, { ...slide, p: [0, 1.56, 1.25], r: [Math.PI / 2, 0, 0] });
  b.box(1.0, 0.1, 0.1, WOOD, { p: [0, 1.35, -1.6] });
}
function ballista(b: GeoBuilder): void {
  b.within({ p: [0, 0.2, 0] }, () => boltThrower(b));
  for (const x of [-1, 1]) {
    b.box(0.16, 0.2, 2.4, WOOD, { p: [x * 0.6, 0.6, -0.1] });
    b.box(0.16, 1.2, 0.18, 0x664525, { p: [x * 0.36, 1.05, 0.3], r: [0, 0, x * 0.35] });
    b.cyl(0.6, 0.6, 0.14, 10, WHEEL, { p: [x * 0.82, 0.6, 0.1], r: AXLE });
  }
  b.box(0.18, 1.1, 0.18, 0x664525, { p: [0, 1.0, -0.8], r: [-0.3, 0, 0] });
}
function scorpion(b: GeoBuilder): void {
  b.within({ p: [0, 0.35, 0], s: 0.66 }, () => boltThrower(b));
  for (const [x, z] of [
    [-0.45, 0.35],
    [0.45, 0.35],
    [0, -0.6],
  ])
    b.box(0.1, 1.3, 0.1, 0x664525, { p: [x / 2, 0.6, z / 2], r: [-z * 0.75, 0, x * 0.75] });
}
/** The arm is loaded low behind and the weight in front falls to throw it over. */
function trebuchet(b: GeoBuilder): void {
  for (const x of [-1, 1]) {
    b.box(0.24, 0.24, 4.2, WOOD, { p: [x * 0.95, 0.2, 0] });
    b.box(0.2, 3.7, 0.22, WOOD, { p: [x * 0.7, 1.85, 0.68], r: [-0.37, 0, x * 0.12] });
    b.box(0.2, 3.7, 0.22, WOOD, { p: [x * 0.7, 1.85, -0.68], r: [0.37, 0, x * 0.12] });
    b.box(0.12, 0.3, 2.0, TEAM, { p: [x * 0.84, 1.2, 0], team: 1 });
  }
  for (const z of [-1.9, 1.9]) b.box(2.1, 0.22, 0.22, WOOD, { p: [0, 0.22, z] });
  b.box(1.4, 0.2, 0.2, 0x4d3620, { p: [0, 3.5, 0] });
  const arm: PartOpts = { part: 3, pivot: [0, 3.5, 0] },
    a = -0.78,
    along = (d: number, up = 0): Vec => [
      0,
      3.5 + Math.sin(a) * d + Math.cos(a) * up,
      -Math.cos(a) * d + Math.sin(a) * up,
    ];
  b.box(0.24, 0.26, 5.4, 0x8a6238, { ...arm, p: along(1.35), r: [a, 0, 0] });
  b.box(0.95, 0.95, 0.85, 0x5f5a54, { ...arm, p: along(-1.5, -0.3), r: [a, 0, 0] });
  b.box(1.0, 0.24, 0.9, TEAM, { ...arm, p: along(-1.5, -0.3), r: [a, 0, 0], team: 1 });
  b.ico(0.36, STONE, { ...arm, p: along(4.05, 0.2) });
}
/** A light catapult that throws burning pots, with a brazier and a row of pots beside it. */
function firepot(b: GeoBuilder): void {
  const char = 0x4a3524,
    flame = (x: number, y: number, z: number, s: number, o: PartOpts = {}): void => {
      b.cyl(0, 0.26 * s, 0.7 * s, 5, 0xff8a1e, { ...o, p: [x, y + 0.3 * s, z] });
      b.cyl(0, 0.15 * s, 0.95 * s, 4, 0xffd34a, { ...o, p: [x + 0.05 * s, y + 0.4 * s, z] });
    };
  for (const x of [-0.6, 0.6]) {
    b.box(0.2, 0.22, 2.6, char, { p: [x, 0.5, 0] });
    b.box(0.18, 1.1, 0.2, char, { p: [x, 1.05, 0.5] });
    for (const z of [-0.85, 0.85]) b.cyl(0.42, 0.42, 0.14, 9, WHEEL, { p: [x * 1.3, 0.42, z], r: AXLE });
  }
  b.box(1.5, 0.22, 0.22, char, { p: [0, 1.6, 0.5] });
  b.box(1.4, 0.34, 0.05, TEAM, { p: [0, 1.36, 0.64], team: 1 });
  const arm: PartOpts = { part: 3, pivot: [0, 0.8, 0.4] };
  b.box(0.16, 0.16, 2.1, 0x8a6238, { ...arm, p: [0, 0.82, -0.6] });
  b.cyl(0.3, 0.2, 0.42, 7, 0x9c4f2c, { ...arm, p: [0, 1.1, -1.6] });
  flame(0, 1.25, -1.6, 1, arm);
  b.cyl(0.4, 0.22, 0.5, 7, 0x33302d, { p: [1.6, 0.6, 0.7] });
  b.box(0.1, 0.5, 0.1, 0x33302d, { p: [1.6, 0.25, 0.7] });
  flame(1.6, 0.8, 0.7, 1.35);
  for (const z of [0.5, 0.95]) b.cyl(0.14, 0.2, 0.42, 6, 0x9c4f2c, { p: [-1.45, 0.21, z] });
}

const BUILD: Record<NonNullable<Look['engine']>, (b: GeoBuilder) => void> = {
  catapult,
  ballista,
  scorpion,
  trebuchet,
  firepot,
};
/** Where the crew stands, clear of the arm and of the wheels. */
const POSTS: Record<NonNullable<Look['engine']>, [number, number][]> = {
  catapult: [
    [-1.7, -1],
    [1.7, -0.4],
  ],
  ballista: [
    [-1.3, -1.2],
    [1.2, -1.5],
  ],
  scorpion: [
    [0.1, -1.55],
    [-1.0, -0.7],
  ],
  trebuchet: [
    [-1.7, -1.3],
    [1.7, -0.6],
  ],
  firepot: [
    [-1.4, -0.9],
    [1.5, -0.5],
  ],
};
export function engine(b: GeoBuilder, l: Look): void {
  const kind = l.engine!;
  (BUILD[kind] ?? catapult)(b);
  for (const [x, z] of POSTS[kind] ?? POSTS.catapult)
    b.within({ p: [x, 0, z] }, () => man(b, l, false, true));
}

export function cart(b: GeoBuilder): void {
  b.box(1.1, 0.4, 2, WOOD, { p: [0, 0.8, -1.1] });
  b.cyl(0.62, 0.62, 1.7, 9, 0xe4d9bd, { p: [0, 1.2, -1.1], r: [Math.PI / 2, 0, 0] });
  for (const x of [-0.66, 0.66]) b.cyl(0.5, 0.5, 0.12, 10, WHEEL, { p: [x, 0.5, -1.1], r: AXLE });
  b.box(0.5, 0.6, 1.3, 0x8d7f6d, { p: [0, 0.95, 1] });
  b.box(0.3, 0.34, 0.5, 0x8d7f6d, { p: [0, 1.25, 1.8] });
  for (const [x, z, part] of [
    [0.18, 1.45, 5],
    [-0.18, 1.45, 6],
    [0.18, 0.55, 7],
    [-0.18, 0.55, 8],
  ])
    b.box(0.14, 0.7, 0.16, 0x77695a, { part, pivot: [x, 0.7, z], p: [x, 0.35, z] });
  b.box(0.5, 0.3, 0.06, TEAM, { p: [0, 1.95, -0.2], team: 1 });
}
