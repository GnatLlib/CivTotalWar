/** What soldiers ride. Every beast faces +z and stands at the origin. */

import type { Look } from '../data/looks';
import type { GeoBuilder, PartOpts } from './geo';
import { DARK, IRON, man, METAL, plainTorso, TEAM, torso, WOOD, type Plain } from './soldiers';

const IVORY = 0xf0e8d2;
const legPart = (part: number, x: number, y: number, z: number): PartOpts => ({ part, pivot: [x, y, z] });
/** Diagonal pairs of legs swing together: see `figAngle`. */
const FEET: [number, number, number][] = [
  [1, 1, 5],
  [-1, 1, 6],
  [1, -1, 7],
  [-1, -1, 8],
];

export function horse(b: GeoBuilder, coat: number, barding?: Look['barding'], metal = 0x7f858a): void {
  const plated = barding === 'armour',
    hide = plated ? metal : coat;
  for (const [x, z, part] of FEET)
    b.box(0.16, 0.95, 0.18, plated ? 0x59524b : coat, {
      ...legPart(part, x * 0.2, 0.95, z * 0.62),
      p: [x * 0.2, 0.47, z * 0.62],
    });
  b.box(0.56, 0.62, 1.7, hide, { p: [0, 1.2, 0] });
  if (plated) b.box(0.62, 0.5, 1.5, TEAM, { p: [0, 1.02, -0.02], team: 1 });
  else if (barding === 'cloth') {
    b.box(0.64, 0.74, 1.76, TEAM, { p: [0, 1.17, -0.02], team: 1 });
    b.box(0.36, 0.5, 0.46, TEAM, { p: [0, 1.62, 0.84], r: [0.6, 0, 0], team: 1 });
  } else b.box(0.6, 0.12, 0.7, TEAM, { p: [0, 1.5, -0.05], team: 1 });
  b.box(0.3, 0.8, 0.4, hide, { p: [0, 1.72, 0.9], r: [0.6, 0, 0] });
  b.box(0.24, 0.28, 0.62, coat, { p: [0, 2.06, 1.24], r: [0.35, 0, 0] });
  b.box(0.08, 0.6, 0.16, DARK, { p: [0, 1.86, 0.68], r: [0.6, 0, 0] });
  b.box(0.12, 0.7, 0.12, DARK, { p: [0, 1.1, -0.95], r: [0.25, 0, 0] });
}
function camel(b: GeoBuilder, coat: number, barding: Look['barding'], metal: number): void {
  for (const [x, z, part] of FEET)
    b.box(0.15, 1.25, 0.17, coat, {
      ...legPart(part, x * 0.19, 1.25, z * 0.6),
      p: [x * 0.19, 0.62, z * 0.6],
    });
  b.box(0.54, 0.62, 1.6, coat, { p: [0, 1.5, 0] });
  b.cyl(0.16, 0.36, 0.44, 5, coat, { p: [0, 1.98, -0.42] });
  if (barding) {
    b.box(0.64, 0.7, 1.3, barding === 'armour' ? metal : TEAM, {
      p: [0, 1.5, 0],
      team: barding === 'armour' ? 0 : 1,
    });
    if (barding === 'armour') b.box(0.68, 0.2, 1.32, TEAM, { p: [0, 1.2, 0], team: 1 });
  } else b.box(0.6, 0.34, 0.62, TEAM, { p: [0, 1.68, 0.02], team: 1 });
  // The neck dips before it rises, which tells a camel from a horse at any distance.
  b.box(0.22, 0.3, 0.7, coat, { p: [0, 1.46, 1.02], r: [-0.25, 0, 0] });
  b.box(0.2, 1.0, 0.24, coat, { p: [0, 1.96, 1.38], r: [0.12, 0, 0] });
  b.box(0.22, 0.24, 0.56, coat, { p: [0, 2.44, 1.6], r: [0.1, 0, 0] });
  b.box(0.08, 0.6, 0.08, DARK, { p: [0, 1.25, -0.86], r: [0.2, 0, 0] });
}

const saddled = (b: GeoBuilder, y: number, legs: number, half: number): void => {
  for (const x of [half, -half]) b.box(0.16, 0.62, 0.22, legs, { p: [x, y - 0.25, 0.06], r: [-0.2, 0, 0] });
};
export function plainRider(b: GeoBuilder, k: Plain, coat: number, armoured: boolean): void {
  horse(b, coat, armoured ? 'armour' : undefined);
  saddled(b, 1.6, k.legs, 0.34);
  b.within({ p: [0, 1.6, 0] }, () => plainTorso(b, k));
}

function elephant(b: GeoBuilder, l: Look): void {
  const coat = l.coat ?? 0x8c8782,
    metal = METAL[l.metal ?? 'iron'] ?? IRON,
    plated = l.barding === 'armour';
  for (const [x, z, part] of FEET)
    b.cyl(0.27, 0.31, 1.6, 6, coat, {
      ...legPart(part, x * 0.52, 1.6, z * 0.85),
      p: [x * 0.52, 0.8, z * 0.85],
    });
  b.ico(1, coat, { p: [0, 2.15, -0.1], s: [0.98, 0.95, 1.6] }, 1);
  b.box(0.09, 0.9, 0.09, coat, { p: [0, 1.8, -1.68], r: [0.15, 0, 0] });
  // The cloth hangs from the back to the belly, so an elephant is a block of its army's colour.
  if (l.barding) {
    b.box(2.0, 1.15, 1.7, plated ? metal : TEAM, { p: [0, 2.2, -0.2], team: plated ? 0 : 1 });
    b.box(2.04, 0.2, 1.74, plated ? TEAM : METAL.gold, { p: [0, 1.66, -0.2], team: plated ? 1 : 0 });
  } else b.box(1.9, 0.5, 1.2, TEAM, { p: [0, 2.6, -0.2], team: 1 });

  const head: PartOpts = { part: 11, pivot: [0, 2.6, 1.2] };
  b.ico(0.62, coat, { ...head, p: [0, 2.6, 1.72], s: [0.95, 1.1, 0.95] }, 1);
  for (const x of [-1, 1]) {
    b.box(0.85, 0.95, 0.07, coat, { ...head, p: [x * 0.85, 2.55, 1.42], r: [0, x * 0.45, x * 0.12] });
    b.cyl(0.02, 0.09, 1.0, 5, IVORY, { ...head, p: [x * 0.3, 2.0, 2.42], r: [1.2, 0, 0] });
  }
  b.cyl(0.22, 0.26, 0.6, 6, coat, { ...head, p: [0, 2.18, 2.22], r: [-0.35, 0, 0] });
  b.cyl(0.16, 0.21, 0.75, 6, coat, { ...head, p: [0, 1.6, 2.34] });
  b.cyl(0.13, 0.15, 0.6, 5, coat, { ...head, p: [0, 1.02, 2.44], r: [-0.4, 0, 0] });
  if (l.barding)
    b.box(0.66, 0.8, 0.1, plated ? metal : TEAM, {
      ...head,
      p: [0, 2.82, 2.24],
      r: [-0.25, 0, 0],
      team: plated ? 0 : 1,
    });

  b.within({ p: [0, 3.0, 0.98] }, () => torso(b, { ...l, shield: 'none', cape: undefined }, false));
  // A tower with its walls hung with shields.
  b.box(1.5, 0.16, 1.6, WOOD, { p: [0, 3.08, -0.3] });
  for (const s of [-1, 1]) {
    b.box(0.09, 0.8, 1.6, 0x93693c, { p: [s * 0.72, 3.5, -0.3] });
    b.box(1.5, 0.8, 0.09, 0x93693c, { p: [0, 3.5, -0.3 + s * 0.78] });
    b.box(0.06, 0.52, 1.1, TEAM, { p: [s * 0.78, 3.52, -0.3], team: 1 });
    b.box(1.0, 0.52, 0.06, TEAM, { p: [0, 3.52, -0.3 + s * 0.84], team: 1 });
  }
  const crew: Look = { ...l, shield: 'none', cape: undefined };
  b.within({ p: [0.18, 3.62, 0.02] }, () => torso(b, crew));
  b.within({ p: [-0.18, 3.62, -0.68] }, () => torso(b, crew));
}

function chariot(b: GeoBuilder, l: Look): void {
  const metal = METAL[l.metal ?? 'iron'] ?? IRON,
    plated = l.barding === 'armour';
  for (const x of [-0.46, 0.46])
    b.within({ p: [x, 0, 1.05], s: 0.94 }, () =>
      horse(b, l.coat ?? (x < 0 ? 0x6a4529 : 0x7d5533), l.barding, metal),
    );
  b.box(0.1, 0.1, 2.3, WOOD, { p: [0, 1.0, 0.3] });
  b.box(1.2, 0.09, 0.09, WOOD, { p: [0, 1.5, 1.45] });
  b.box(1.36, 0.12, 1.25, WOOD, { p: [0, 0.78, -1.35] });
  b.box(1.36, 0.8, 0.09, TEAM, { p: [0, 1.2, -0.74], team: 1 });
  b.box(1.4, 0.08, 0.14, METAL.gold, { p: [0, 1.62, -0.74] });
  for (const x of [-1, 1]) {
    b.box(0.08, 0.62, 1.0, TEAM, { p: [x * 0.66, 1.1, -1.22], team: 1 });
    const hub: [number, number, number] = [x * 0.88, 0.64, -1.45],
      wheel: PartOpts = { part: 12, pivot: hub, p: hub };
    b.cyl(0.64, 0.64, 0.1, 10, 0x5b3f24, { ...wheel, r: [0, 0, Math.PI / 2] });
    b.cyl(0.5, 0.5, 0.12, 8, 0xb99a68, { ...wheel, r: [0, 0, Math.PI / 2] });
    for (const r of [0, Math.PI / 2]) b.box(0.15, 1.06, 0.1, 0x4a321c, { ...wheel, r: [r, 0, 0] });
    if (plated)
      b.cyl(0, 0.09, 0.85, 4, 0xd2d6d9, { ...wheel, p: [x * 1.36, 0.64, -1.45], r: [0, 0, -x * 1.57] });
  }
  b.within({ p: [0.3, 0.82, -1.12] }, () =>
    man(b, { ...l, helmet: l.helmet === 'crest' ? 'iron' : l.helmet, cape: undefined }, false, true),
  );
  b.within({ p: [-0.28, 0.82, -1.5] }, () => man(b, l, true, true));
}

/** The beast with everyone on it. */
export function mounted(b: GeoBuilder, l: Look): void {
  const metal = METAL[l.metal ?? 'iron'] ?? IRON;
  if (l.mount === 'elephant') return elephant(b, l);
  if (l.mount === 'chariot') return chariot(b, l);
  const high = l.mount === 'camel' ? 1.92 : 1.6;
  if (l.mount === 'camel') camel(b, l.coat ?? 0xc2a06a, l.barding, metal);
  else horse(b, l.coat ?? 0x6a4529, l.barding, l.metal && l.metal !== 'iron' ? metal : undefined);
  saddled(b, high, l.legs, l.barding ? 0.38 : 0.34);
  b.within({ p: [0, high, high > 1.6 ? 0.08 : 0] }, () => torso(b, l));
}
