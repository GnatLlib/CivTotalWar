import * as THREE from 'three';

export interface PartOpts {
  p?: [number, number, number];
  r?: [number, number, number];
  s?: [number, number, number];
  /** Animated part index, see figures.ts. */
  part?: number;
  pivot?: [number, number, number];
  /** 1 = painted in the owner's colour. */
  team?: number;
}

/** Merges coloured primitives into one flat-shaded geometry. */
export class GeoBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private part: number[] = [];
  private pivot: number[] = [];
  private team: number[] = [];
  private frame = new THREE.Matrix4();

  /** Whatever `draw` adds is moved by `p`, turned by `ry` and scaled by `s`, pivots included. */
  within(o: { p?: [number, number, number]; ry?: number; s?: number }, draw: () => void): this {
    const outer = this.frame;
    this.frame = outer
      .clone()
      .multiply(
        new THREE.Matrix4().compose(
          new THREE.Vector3(...(o.p ?? [0, 0, 0])),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.ry ?? 0),
          new THREE.Vector3().setScalar(o.s ?? 1),
        ),
      );
    draw();
    this.frame = outer;
    return this;
  }
  add(geo: THREE.BufferGeometry, color: number, o: PartOpts = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(o.p ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r ?? [0, 0, 0]))),
      new THREE.Vector3(...(o.s ?? [1, 1, 1])),
    );
    g.applyMatrix4(m.premultiply(this.frame));
    g.computeVertexNormals();
    const c = new THREE.Color(color),
      a = g.attributes.position,
      n = g.attributes.normal,
      pv = new THREE.Vector3(...(o.pivot ?? [0, 0, 0])).applyMatrix4(this.frame);
    for (let i = 0; i < a.count; i++) {
      this.pos.push(a.getX(i), a.getY(i), a.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(c.r, c.g, c.b);
      this.part.push(o.part ?? 0);
      this.pivot.push(pv.x, pv.y, pv.z);
      this.team.push(o.team ?? 0);
    }
    return this;
  }
  box(w: number, h: number, d: number, color: number, o?: PartOpts): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, o);
  }
  cyl(rt: number, rb: number, h: number, seg: number, color: number, o?: PartOpts): this {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, o);
  }
  ico(r: number, color: number, o?: PartOpts, detail = 0): this {
    return this.add(new THREE.IcosahedronGeometry(r, detail), color, o);
  }
  /** A flat piece cut to an outline in x and y, `d` thick from z = 0 forwards. */
  slab(outline: [number, number][], d: number, color: number, o?: PartOpts): this {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    return this.add(new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }), color, o);
  }
  build(animated = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const f = (a: number[], n: number): THREE.BufferAttribute =>
      new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.pos, 3));
    g.setAttribute('normal', f(this.nor, 3));
    g.setAttribute('color', f(this.col, 3));
    if (animated) {
      g.setAttribute('aPart', f(this.part, 1));
      g.setAttribute('aPivot', f(this.pivot, 3));
      g.setAttribute('aTeam', f(this.team, 1));
    }
    return g;
  }
}

/** Tiling greyscale noise used to break up flat ground colour. */
export function detailTexture(size = 256, contrast = 34): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d')!,
    d = x.createImageData(size, size);
  const n = 32,
    grid = Array.from({ length: n * n }, () => Math.random());
  const at = (u: number, v: number, f: number): number => {
    const X = (u * f) % n,
      Y = (v * f) % n,
      i = X | 0,
      j = Y | 0,
      a = X - i,
      b = Y - j;
    const g = (p: number, q: number): number => grid[(q % n) * n + (p % n)];
    return (
      (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b
    );
  };
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const u = (i / size) * n,
        v = (j / size) * n;
      const s = at(u, v, 1) * 0.45 + at(u, v, 2) * 0.3 + Math.random() * 0.25;
      const g = 255 - contrast * 1.4 + (s - 0.5) * contrast * 2.6;
      const k = (j * size + i) * 4;
      d.data[k] = d.data[k + 1] = d.data[k + 2] = g;
      d.data[k + 3] = 255;
    }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Walk a ray over a heightfield and return the hit point. */
export function rayGround(
  ray: THREE.Ray,
  height: (x: number, z: number) => number,
  max = 900,
): THREE.Vector3 | null {
  const p = new THREE.Vector3();
  let prev = 0;
  for (let t = 0; t < max;) {
    ray.at(t, p);
    const gap = p.y - height(p.x, p.z);
    if (gap <= 0) {
      let a = prev,
        b = t;
      for (let k = 0; k < 12; k++) {
        const m = (a + b) / 2;
        ray.at(m, p);
        if (p.y > height(p.x, p.z)) a = m;
        else b = m;
      }
      return ray.at(b, p);
    }
    prev = t;
    t += Math.max(0.03, gap * 0.5);
    if (ray.direction.y >= 0 && gap > 60) return null;
  }
  return null;
}

export function disposeScene(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const x of mats) {
      (x as THREE.MeshBasicMaterial).map?.dispose();
      x.dispose();
    }
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
  });
}
