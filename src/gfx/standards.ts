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

const PLAIN: Design = {
  top: ball,
  cloth: box(-0.025, 2.9, 0.925, 4.4),
  sign: [box(-0.025, 3.09, 0.925, 3.31)],
};
/** One shape for each banner of `data/gear.ts`, to be told apart from afar by outline. */
const DESIGNS: Record<string, Design> = {
  // A gilded eagle over a fringed cloth.
  ancestral: {
    top: (b) =>
      b
        .ico(0.2, GOLD, { p: [0, 4.95, 0], s: [0.8, 1.3, 0.7] })
        .box(0.75, 0.3, 0.06, GOLD, { p: [-0.42, 5.15, 0], r: [0, 0, -0.5] })
        .box(0.75, 0.3, 0.06, GOLD, { p: [0.42, 5.15, 0], r: [0, 0, 0.5] })
        .box(0.12, 0.14, 0.2, GOLD, { p: [0, 5.28, 0.08] }),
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

const flat = (shapes: Shape[]): THREE.ShapeGeometry =>
  new THREE.ShapeGeometry(shapes.map((s) => new THREE.Shape(s.map(([x, y]) => new THREE.Vector2(x, y)))));

/** A regiment's standard. Regiments with a banner of their own carry that in place of the plain one. */
export function standard(banner: string | null, color: number, accent: number): THREE.Group {
  const d = DESIGNS[banner ?? ''] ?? PLAIN,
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
