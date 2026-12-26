import * as THREE from 'three';
import { GeoBuilder } from './geo';

export type ShipKind = 'war' | 'cargo' | 'boat';

const WOOD = 0x7a5230,
  DARK = 0x523620,
  DECK = 0xa57b4b,
  CREAM = 0xe9dfc4;

/** A hull lofted through cross-sections along z: [z, half width, height of the rail]. The bow is at +z. */
function hull(b: GeoBuilder, ribs: [number, number, number][], keel: number): void {
  const side: number[] = [],
    deck: number[] = [];
  const quad = (out: number[], p: number[], q: number[], r: number[], s: number[]): void => {
    out.push(...p, ...q, ...r, ...p, ...r, ...s);
  };
  for (let i = 0; i + 1 < ribs.length; i++) {
    const [z0, w0, h0] = ribs[i],
      [z1, w1, h1] = ribs[i + 1];
    quad(side, [w0 * 0.45, keel, z0], [w0, h0, z0], [w1, h1, z1], [w1 * 0.45, keel, z1]);
    quad(side, [-w1 * 0.45, keel, z1], [-w1, h1, z1], [-w0, h0, z0], [-w0 * 0.45, keel, z0]);
    quad(deck, [w0, h0 - 0.02, z0], [-w0, h0 - 0.02, z0], [-w1, h1 - 0.02, z1], [w1, h1 - 0.02, z1]);
  }
  const [z, w, h] = ribs[0];
  quad(side, [-w * 0.45, keel, z], [-w, h, z], [w, h, z], [w * 0.45, keel, z]);
  const geo = (p: number[]): THREE.BufferGeometry =>
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  b.add(geo(side), WOOD).add(geo(deck), DECK);
}
/** Yards are braced round a little, so that a sail still shows on a ship seen from the side. */
const BRACE = 0.5;
/**
 * A square sail filled by the wind. `band` below 1 makes a vertical strip of the same sail instead, and
 * `lift` moves it off the cloth.
 */
function sail(
  b: GeoBuilder,
  [w, h, y, z]: [number, number, number, number],
  color: number,
  band = 1,
  lift = 0,
): void {
  const g = new THREE.PlaneGeometry(w * band, h, band < 1 ? 1 : 5, 4),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w,
      v = p.getY(i) / h;
    p.setZ(i, (0.25 - u * u) * (0.3 - v * v) * w * 3.2 + lift);
  }
  b.add(g, color, { p: [0, y, z], r: [0, BRACE, 0] });
}

function build(kind: ShipKind): { body: THREE.BufferGeometry; cloth: THREE.BufferGeometry } {
  const b = new GeoBuilder(),
    c = new GeoBuilder();
  if (kind === 'war') {
    hull(
      b,
      [
        [-0.4, 0.045, 0.2],
        [-0.28, 0.085, 0.12],
        [0, 0.105, 0.095],
        [0.24, 0.08, 0.11],
        [0.4, 0.012, 0.2],
      ],
      -0.04,
    );
    b.box(0.03, 0.03, 0.16, 0xb98a3c, { p: [0, 0.02, 0.44] })
      .box(0.025, 0.12, 0.03, DARK, { p: [0, 0.25, -0.41], r: [0.5, 0, 0] })
      .cyl(0.011, 0.014, 0.52, 5, DARK, { p: [0, 0.33, 0.02] })
      .box(0.42, 0.016, 0.016, DARK, { p: [0, 0.55, 0.03], r: [0, BRACE, 0] });
    for (let k = 0; k < 6; k++)
      for (const s of [-1, 1])
        b.box(0.2, 0.01, 0.014, 0xc9a877, {
          p: [s * 0.18, 0.035, -0.2 + k * 0.08],
          r: [0, s * 0.25, s * -0.38],
        });
    // Shields along the rail, in the owner's colour like the sail.
    for (let k = 0; k < 5; k++)
      for (const s of [-1, 1])
        c.cyl(0.028, 0.028, 0.012, 7, 0xffffff, {
          p: [s * 0.108, 0.1, -0.18 + k * 0.095],
          r: [0, 0, Math.PI / 2],
        });
  } else {
    const k = kind === 'cargo' ? 1 : 0.72;
    hull(
      b,
      [
        [-0.3 * k, 0.08 * k, 0.19 * k],
        [-0.18 * k, 0.13 * k, 0.13 * k],
        [0.06 * k, 0.14 * k, 0.12 * k],
        [0.24 * k, 0.09 * k, 0.15 * k],
        [0.34 * k, 0.012, 0.22 * k],
      ],
      -0.04,
    );
    b.cyl(0.011, 0.014, 0.46 * k, 5, DARK, { p: [0, 0.3 * k, 0.05 * k] }).box(0.34 * k, 0.015, 0.015, DARK, {
      p: [0, 0.5 * k, 0.06 * k],
      r: [0, BRACE, 0],
    });
    if (kind === 'cargo')
      b.box(0.09, 0.08, 0.09, 0xc7a56a, { p: [0.04, 0.15, -0.1] })
        .box(0.07, 0.07, 0.08, 0x9a7440, { p: [-0.055, 0.145, -0.06] })
        .cyl(0.035, 0.035, 0.08, 7, CREAM, { p: [-0.04, 0.15, -0.18] });
  }
  const cut: [number, number, number, number] =
    kind === 'war'
      ? [0.4, 0.3, 0.39, 0.035]
      : kind === 'cargo'
        ? [0.32, 0.26, 0.36, 0.06]
        : [0.23, 0.19, 0.26, 0.045];
  sail(c, cut, 0xffffff);
  // A pale stripe on both faces, so it reads as cloth rather than as a flag.
  sail(b, cut, CREAM, 0.26, 0.005);
  sail(b, cut, CREAM, 0.26, -0.005);
  return { body: b.build(), cloth: c.build() };
}

/** Every ship of one kind on the map. Hulls keep their wood colours, sails take the owner's. */
export class ShipBatch {
  readonly group = new THREE.Group();
  private readonly body: THREE.InstancedMesh;
  private readonly cloth: THREE.InstancedMesh;
  private readonly at = new THREE.Object3D();
  private readonly tint = new THREE.Color();

  constructor(
    kind: ShipKind,
    readonly capacity: number,
  ) {
    const g = build(kind),
      mat = (): THREE.Material =>
        new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.body = new THREE.InstancedMesh(g.body, mat(), capacity);
    this.cloth = new THREE.InstancedMesh(g.cloth, mat(), capacity);
    for (const m of [this.body, this.cloth]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = true;
      m.count = 0;
      this.group.add(m);
    }
    this.at.rotation.order = 'YXZ';
  }
  /** Place ship i on the water, rocking with the swell. */
  set(i: number, x: number, z: number, yaw: number, time: number, color: number): void {
    const swell = time * 1.5 + x * 2.1 + z * 1.3;
    this.at.position.set(x, 0.012 + Math.sin(swell) * 0.01, z);
    this.at.rotation.set(Math.sin(swell * 0.8 + 1) * 0.035, yaw, Math.sin(swell * 0.7) * 0.06);
    this.at.updateMatrix();
    this.body.setMatrixAt(i, this.at.matrix);
    this.cloth.setMatrixAt(i, this.at.matrix);
    this.cloth.setColorAt(i, this.tint.setHex(color));
  }
  commit(count: number): void {
    for (const m of [this.body, this.cloth]) {
      m.count = count;
      m.instanceMatrix.needsUpdate = true;
    }
    if (this.cloth.instanceColor) this.cloth.instanceColor.needsUpdate = true;
  }
}
