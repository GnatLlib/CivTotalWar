import * as THREE from 'three';
import { GeoBuilder } from './geo';

const WOOD = 0x5b4024,
  GOLD = 0xd9b04a;

/** The pole, with the crossbar and the ball on top that every regiment has. */
const pole = (): GeoBuilder =>
  new GeoBuilder()
    .box(0.09, 4.6, 0.09, WOOD, { p: [0, 2.3, 0] })
    .box(0.9, 0.08, 0.08, WOOD, { p: [0.4, 4.45, 0] });

/** Points of a cloth hanging from the crossbar, or streaming from the pole, in metres. */
type Shape = [number, number][];
interface Design {
  /** What stands on top of the pole. */
  top: (b: GeoBuilder) => GeoBuilder;
  cloth: Shape;
  /** Drawn over the cloth, on the side that always faces the camera. */
  sign: Shape[];
  /** Colour of the sign. Without one it takes the army's second colour. */
  ink?: number;
  /** Colour of the cloth. Without one it takes the army's own. */
  dye?: number;
}
const box = (x0: number, y0: number, x1: number, y1: number): Shape => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const ball = (b: GeoBuilder): GeoBuilder => b.ico(0.14, GOLD, { p: [0, 4.7, 0] });

type Top = Design['top'];
const bird =
  (c: number): Top =>
  (b) =>
    b
      .ico(0.2, c, { p: [0, 4.95, 0], s: [0.8, 1.3, 0.7] })
      .box(0.75, 0.3, 0.06, c, { p: [-0.42, 5.15, 0], r: [0, 0, -0.5] })
      .box(0.75, 0.3, 0.06, c, { p: [0.42, 5.15, 0], r: [0, 0, 0.5] })
      .box(0.12, 0.14, 0.2, c, { p: [0, 5.28, 0.08] });
/** A beast on a small stand, seen from the side; `crown` adds what tells it from other beasts. */
const beast =
  (c: number, crown: Top): Top =>
  (b) => {
    b.box(1.0, 0.08, 0.24, WOOD, { p: [0, 4.65, 0] }).box(0.75, 0.32, 0.22, c, { p: [0, 5.05, 0] });
    for (const x of [-0.3, 0.3]) b.box(0.12, 0.28, 0.2, c, { p: [x, 4.8, 0] });
    return crown(b.box(0.3, 0.3, 0.2, c, { p: [0.46, 5.25, 0] }));
  };
const lion = beast(GOLD, (b) =>
  b.box(0.2, 0.52, 0.32, 0xa8701f, { p: [0.3, 5.22, 0] }).box(0.07, 0.5, 0.07, GOLD, {
    p: [-0.46, 5.3, 0],
    r: [0, 0, 0.4],
  }),
);
/** A disc facing the camera, with rays around it. */
const sun =
  (c: number, rays: number): Top =>
  (b) => {
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI;
      b.box(0.1, 1.15, 0.05, c, { p: [0, 5.15, 0], r: [0, 0, a] });
    }
    return b.cyl(0.32, 0.32, 0.1, 10, c, { p: [0, 5.15, 0], r: [Math.PI / 2, 0, 0] });
  };
/** A gaping head with a tube of cloth behind it. */
const dragon =
  (head: number, tail: number): Top =>
  (b) =>
    b
      .box(0.5, 0.3, 0.32, head, { p: [-0.25, 5.05, 0], r: [0, 0, 0.25] })
      .box(0.45, 0.1, 0.28, head, { p: [-0.3, 4.76, 0], r: [0, 0, -0.25] })
      .cyl(0.24, 0.2, 1.0, 6, tail, { p: [0.45, 4.95, 0], r: [0, 0, Math.PI / 2 - 0.1] })
      .cyl(0.2, 0.03, 1.3, 6, tail, { p: [1.55, 5.0, 0], r: [0, 0, Math.PI / 2 + 0.18] });

const PLAIN: Design = {
  top: ball,
  cloth: box(-0.025, 2.9, 0.925, 4.4),
  sign: [box(-0.025, 3.09, 0.925, 3.31)],
};
/** One shape for each banner of `data/gear.ts`, to be told apart from afar by outline. */
const DESIGNS: Record<string, Design> = {
  // A gilded eagle over a fringed cloth.
  ancestral: {
    top: bird(GOLD),
    cloth: box(-0.1, 2.7, 1.1, 4.4),
    sign: [box(-0.1, 2.7, 1.1, 2.9), box(0.42, 3.05, 0.58, 4.2), box(0.1, 3.6, 0.9, 3.76)],
    ink: GOLD,
  },
  // A long swallow-tailed flag with a sun.
  muster: {
    top: ball,
    cloth: [
      [0, 3.1],
      [2.5, 2.95],
      [1.8, 3.75],
      [2.5, 4.55],
      [0, 4.4],
    ],
    sign: [
      Array.from({ length: 16 }, (_, i): [number, number] => {
        const r = i % 2 ? 0.26 : 0.5,
          a = (i / 16) * Math.PI * 2;
        return [0.85 + Math.cos(a) * r, 3.75 + Math.sin(a) * r];
      }),
    ],
    ink: 0xf3d36a,
  },
  // Black rags and a skull.
  dread: {
    top: (b) =>
      b
        .ico(0.24, 0xe6e0cd, { p: [0, 4.9, 0] }, 1)
        .box(0.24, 0.16, 0.2, 0xe6e0cd, { p: [0, 4.7, 0.06] })
        .box(0.08, 0.09, 0.05, 0x14110f, { p: [-0.09, 4.92, 0.21] })
        .box(0.08, 0.09, 0.05, 0x14110f, { p: [0.09, 4.92, 0.21] }),
    cloth: [
      [-0.1, 4.4],
      [-0.1, 2.5],
      [0.15, 3],
      [0.4, 2.3],
      [0.65, 3],
      [0.9, 2.4],
      [1.1, 4.4],
    ],
    sign: [box(-0.1, 3.95, 1.1, 4.2)],
    dye: 0x1c1a1d,
  },
  // A blood-red streamer cut to flames.
  crimson: {
    top: (b) => b.cyl(0, 0.13, 0.6, 4, 0xd2d6d9, { p: [0, 4.9, 0] }),
    cloth: [
      [0, 3.2],
      [1.5, 3],
      [1.1, 3.35],
      [2.4, 3.4],
      [1.3, 3.8],
      [2.6, 4.1],
      [1.3, 4.2],
      [0, 4.4],
    ],
    sign: [box(0, 3.3, 0.35, 4.3)],
    dye: 0xb3161b,
  },
  // A white cloth with a cross, and a lantern.
  pilgrim: {
    top: (b) =>
      b.box(0.24, 0.34, 0.24, 0xffdf8a, { p: [0, 4.8, 0] }).cyl(0, 0.22, 0.2, 4, WOOD, { p: [0, 5.07, 0] }),
    cloth: [
      [-0.1, 4.4],
      [-0.1, 2.9],
      [0.5, 2.5],
      [1.1, 2.9],
      [1.1, 4.4],
    ],
    sign: [box(0.4, 2.8, 0.6, 4.3), box(0.05, 3.55, 0.95, 3.75)],
    dye: 0xece6d6,
  },
};

const SQUARE = box(-0.1, 3.1, 1.1, 4.4),
  LONG: Shape = [
    [-0.1, 4.4],
    [-0.1, 2.5],
    [0.5, 2.2],
    [1.1, 2.5],
    [1.1, 4.4],
  ],
  SWALLOWTAIL: Shape = [
    [0, 3.2],
    [2.3, 3.1],
    [1.7, 3.8],
    [2.3, 4.5],
    [0, 4.4],
  ],
  PENNON: Shape = [
    [0, 3.4],
    [2.9, 3.9],
    [0, 4.4],
  ],
  PURPLE = 0x6a2a7c;
const hem = (y: number): Shape[] => [box(-0.1, y, 1.1, y + 0.2)];
/** The banners of the nations, by what is carried on the pole. One that is missing here flies the plain flag. */
const NATIONAL: Record<string, Design> = {
  'rome-manus': {
    top: (b) => {
      for (const [i, x] of [-0.16, -0.05, 0.06, 0.17].entries())
        b.box(0.08, 0.36, 0.08, GOLD, { p: [x, 5.22 + (i % 3 ? 0.05 : 0), 0] });
      return b
        .box(0.44, 0.38, 0.1, GOLD, { p: [0, 4.88, 0] })
        .box(0.09, 0.3, 0.08, GOLD, { p: [-0.3, 4.95, 0], r: [0, 0, 0.6] });
    },
    cloth: SQUARE,
    sign: hem(3.1),
  },
  'rome-eagle': { top: bird(0xdfe3e6), cloth: SQUARE, sign: [...hem(3.1), ...hem(4.05)], ink: 0xdfe3e6 },
  'rome-draco': { top: dragon(0xb08a4a, 0xb3352b), cloth: box(0, 4.3, 0.1, 4.4), sign: [] },
  'rome-labarum': {
    top: sun(GOLD, 3),
    cloth: SQUARE,
    sign: [box(0.42, 3.25, 0.58, 4.3), box(0.1, 3.75, 0.9, 3.9)],
    dye: PURPLE,
    ink: GOLD,
  },
  'egypt-falcon-standard': { top: bird(GOLD), cloth: PENNON, sign: [box(0, 3.55, 0.3, 4.3)], ink: GOLD },
  'egypt-eye-of-ra': {
    top: (b) =>
      b
        .cyl(0.5, 0.5, 0.06, 12, 0xffd866, { p: [0, 5.15, 0], r: [Math.PI / 2, 0, 0] })
        .cyl(0.17, 0.17, 0.16, 8, 0x1d2a3a, { p: [0, 5.15, 0], r: [Math.PI / 2, 0, 0] }),
    cloth: LONG,
    sign: hem(4.1),
    ink: GOLD,
  },
  'egypt-barque-of-amun': {
    top: (b) =>
      b
        .slab(
          [
            [-1.1, 5.3],
            [-0.7, 4.75],
            [0.7, 4.75],
            [1.1, 5.3],
            [0.6, 5.0],
            [-0.6, 5.0],
          ],
          0.3,
          GOLD,
          { p: [0, 0, -0.15] },
        )
        .box(0.5, 0.45, 0.28, 0xece6d6, { p: [0, 5.2, 0] }),
    cloth: SQUARE,
    sign: hem(3.1),
    ink: GOLD,
  },
  'egypt-bull-of-montu': {
    top: beast(GOLD, (b) =>
      b
        .box(0.08, 0.45, 0.07, 0xece6d6, { p: [0.62, 5.55, 0], r: [0, 0, -0.45] })
        .box(0.08, 0.45, 0.07, 0xece6d6, { p: [0.36, 5.55, 0], r: [0, 0, 0.45] }),
    ),
    cloth: SWALLOWTAIL,
    sign: [box(0, 3.3, 0.3, 4.35)],
    ink: GOLD,
  },
  'carthage-tanit-sign': {
    top: (b) =>
      b
        .cyl(0.02, 0.4, 0.6, 4, GOLD, { p: [0, 4.9, 0], s: [1, 1, 0.3] })
        .box(1.0, 0.09, 0.09, GOLD, { p: [0, 5.2, 0] })
        .cyl(0.2, 0.2, 0.1, 9, GOLD, { p: [0, 5.45, 0], r: [Math.PI / 2, 0, 0] }),
    cloth: LONG,
    sign: hem(4.1),
  },
  'carthage-paymaster': {
    top: (b) =>
      b
        .box(0.8, 0.42, 0.5, WOOD, { p: [0, 4.86, 0] })
        .box(0.84, 0.1, 0.54, GOLD, { p: [0, 5.0, 0] })
        .ico(0.26, GOLD, { p: [0, 5.12, 0], s: [1.3, 0.8, 0.8] }),
    cloth: SQUARE,
    sign: hem(3.1),
    ink: GOLD,
  },
  'carthage-purple-sail': {
    top: ball,
    cloth: [
      [-0.9, 4.45],
      [-0.7, 2.7],
      [0.4, 2.45],
      [1.6, 2.7],
      [1.8, 4.45],
    ],
    sign: [box(-0.8, 3.6, 1.7, 3.8)],
    dye: PURPLE,
    ink: GOLD,
  },
  'carthage-barcid-lion': { top: lion, cloth: SWALLOWTAIL, sign: [box(0, 3.3, 0.3, 4.35)], ink: GOLD },
  'gaul-boarstandard': {
    top: beast(0xb08a4a, (b) =>
      b
        .box(0.7, 0.16, 0.05, 0x6b4a2f, { p: [0, 5.28, 0] })
        .cyl(0, 0.05, 0.25, 4, 0xece6d6, { p: [0.62, 5.25, 0.08], r: [0, 0, -0.5] }),
    ),
    cloth: SQUARE,
    sign: hem(3.1),
  },
  'gaul-ravenbanner': {
    top: bird(0x1c1a1d),
    cloth: [
      [0, 4.4],
      [0, 2.8],
      [0.6, 3.2],
      [1.2, 2.9],
      [1.5, 3.4],
      [2.1, 3.5],
      [1.9, 4.4],
    ],
    sign: [box(0.4, 3.6, 1.4, 3.85)],
    dye: 0x1c1a1d,
  },
  'gaul-wheelstandard': {
    top: (b) => {
      b.cyl(0.55, 0.55, 0.08, 12, WOOD, { p: [0, 5.2, 0], r: [Math.PI / 2, 0, 0] });
      b.cyl(0.43, 0.43, 0.1, 12, 0xd9c79a, { p: [0, 5.2, 0], r: [Math.PI / 2, 0, 0] });
      for (const a of [0, 1.05, 2.1]) b.box(0.08, 0.95, 0.13, WOOD, { p: [0, 5.2, 0], r: [0, 0, a] });
      return b;
    },
    cloth: LONG,
    sign: hem(4.1),
  },
  'gaul-unitedgaul': {
    top: bird(GOLD),
    cloth: SWALLOWTAIL,
    sign: [box(0, 3.72, 1.7, 3.9), box(0.6, 3.25, 0.8, 4.35)],
    ink: GOLD,
  },
  'persia-eagle': { top: bird(GOLD), cloth: SQUARE, sign: [box(0.15, 3.3, 0.85, 4.2)], ink: GOLD },
  'persia-tishtrya': { top: sun(0xe8eef2, 4), cloth: PENNON, sign: [box(0, 3.55, 0.3, 4.3)], ink: 0xe8eef2 },
  'persia-dragon': { top: dragon(GOLD, 0x7a3b8f), cloth: box(0, 4.3, 0.1, 4.4), sign: [] },
  'persia-kaviani': {
    top: ball,
    cloth: [
      [-0.5, 4.4],
      [-0.5, 2.9],
      [-0.3, 2.3],
      [0.1, 2.9],
      [0.5, 2.2],
      [0.9, 2.9],
      [1.3, 2.3],
      [1.5, 2.9],
      [1.5, 4.4],
    ],
    sign: [box(0.4, 3.0, 0.6, 4.3), box(-0.35, 3.55, 1.35, 3.75)],
    dye: PURPLE,
    ink: GOLD,
  },
  'macedon-sun-banner': { top: sun(GOLD, 4), cloth: SQUARE, sign: hem(3.1), ink: GOLD },
  'macedon-lion-standard': { top: lion, cloth: LONG, sign: hem(4.1), ink: GOLD },
  'macedon-charge-pennon': {
    top: (b) => b.cyl(0, 0.13, 0.6, 4, 0xd2d6d9, { p: [0, 4.9, 0] }),
    cloth: PENNON,
    sign: [box(0, 3.55, 0.3, 4.3)],
    dye: PURPLE,
    ink: GOLD,
  },
  'macedon-empty-throne': {
    top: (b) =>
      b
        .box(0.7, 0.12, 0.6, GOLD, { p: [0, 5.0, 0] })
        .box(0.7, 0.8, 0.1, GOLD, { p: [0, 5.4, -0.25] })
        .box(0.1, 0.36, 0.6, GOLD, { p: [-0.32, 4.83, 0] })
        .box(0.1, 0.36, 0.6, GOLD, { p: [0.32, 4.83, 0] })
        .box(0.5, 0.08, 0.5, PURPLE, { p: [0, 5.09, 0.03] }),
    cloth: LONG,
    sign: hem(4.1),
    dye: PURPLE,
    ink: GOLD,
  },
};

const flat = (shapes: Shape[]): THREE.ShapeGeometry =>
  new THREE.ShapeGeometry(shapes.map((s) => new THREE.Shape(s.map(([x, y]) => new THREE.Vector2(x, y)))));

/** A regiment's standard. Regiments with a banner of their own carry that in place of the plain one. */
export function standard(banner: string | null, color: number, accent: number): THREE.Group {
  const d = DESIGNS[banner ?? ''] ?? NATIONAL[banner ?? ''] ?? PLAIN,
    g = new THREE.Group();
  const lambert = (c: number): THREE.MeshLambertMaterial =>
    new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide });
  const staff = new THREE.Mesh(d.top(pole()).build(), new THREE.MeshLambertMaterial({ vertexColors: true })),
    cloth = new THREE.Mesh(flat([d.cloth]), lambert(d.dye ?? color)),
    sign = new THREE.Mesh(flat(d.sign), lambert(d.ink ?? (d.dye === undefined ? accent : color)));
  sign.position.z = 0.02;
  staff.castShadow = cloth.castShadow = true;
  g.add(staff, cloth, sign);
  return g;
}
