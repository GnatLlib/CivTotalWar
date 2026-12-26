import * as THREE from 'three';
import { clamp, fbm, lerp, makeNoise } from '../core/noise';
import { FigureBatch } from '../gfx/figures';
import { detailTexture, disposeScene, GeoBuilder, rayGround } from '../gfx/geo';
import { CameraRig } from '../gfx/rig';
import { standard } from '../gfx/standards';
import { FIELD_D, FIELD_W } from './field';
import { footprint, isElephant, levels, STONE, weaponOf } from './kinds';
import { ALIVE, DEAD, DT, FLED, type BattleSim, type BUnit } from './sim';
import { unseen } from './stealth';
import { shootsMoving } from './traits';
import type { Biome } from './types';

const LOOK: Record<
  Biome,
  { ground: number; alt: number; sky: number; horizon: number; sun: number; leaf: number[]; grass: number }
> = {
  grass: {
    ground: 0x6b8a4a,
    alt: 0x889a56,
    sky: 0x7fb0d6,
    horizon: 0xd6e3e4,
    sun: 0xfff0d2,
    leaf: [0x4d7a35, 0x5f8a3c, 0x3f6b32],
    grass: 0x7fa14c,
  },
  plains: {
    ground: 0x97945a,
    alt: 0xb3a56e,
    sky: 0x86b3d6,
    horizon: 0xe9e2c9,
    sun: 0xffeac0,
    leaf: [0x7a8a3e, 0x8f9340, 0x66783a],
    grass: 0xc2b064,
  },
  desert: {
    ground: 0xd3b67c,
    alt: 0xe0c891,
    sky: 0x8fbbd8,
    horizon: 0xf0dfba,
    sun: 0xffe6b0,
    leaf: [0x8c9450, 0x7c8748, 0x9a9a58],
    grass: 0xb9a566,
  },
  tundra: {
    ground: 0x858b69,
    alt: 0x9a9a80,
    sky: 0x9db7c6,
    horizon: 0xdfe5e4,
    sun: 0xfff2e0,
    leaf: [0x3e5a43, 0x4a664a, 0x36503d],
    grass: 0x9a9c70,
  },
  snow: {
    ground: 0xdfe5ea,
    alt: 0xc9d3da,
    sky: 0xa7bccb,
    horizon: 0xeaf0f3,
    sun: 0xfff6ea,
    leaf: [0x4a6653, 0x5a7461, 0x3f5a4b],
    grass: 0xb9bfb0,
  },
};
const STUCK = 1400;
const DUST = 700;

/** Scale of the ring under one fighter. */
const markSize = (u: BUnit): number =>
  u.def.cls === 'siege' ? 4 : u.def.cls === 'cavalry' ? footprint(u.def) * 2.07 : 1;

export class BattleView {
  readonly scene = new THREE.Scene();
  readonly rig: CameraRig;
  private readonly batches = new Map<string, FigureBatch>();
  private readonly slot: Int32Array;
  private readonly phase: Float32Array;
  private readonly ready: Float32Array;
  /** Width and length of what each regiment shoots, beside an arrow. */
  private readonly missile: [number, number][];
  private readonly rand: Float32Array;
  private readonly rings: THREE.InstancedMesh;
  private readonly ghosts: THREE.InstancedMesh;
  private readonly arrows: THREE.InstancedMesh;
  private readonly stones: THREE.InstancedMesh;
  private readonly stuck: THREE.InstancedMesh;
  private stuckN = 0;
  private readonly flags: THREE.Group[] = [];
  private readonly sun: THREE.DirectionalLight;
  private readonly wallMeshes = new Map<number, THREE.Object3D>();
  private readonly dust: {
    pos: Float32Array;
    vel: Float32Array;
    life: Float32Array;
    size: Float32Array;
    mesh: THREE.Points;
    next: number;
  };
  private readonly zone: THREE.Mesh;
  private readonly tmp = new THREE.Object3D();
  private readonly look;
  private shake = 0;

  constructor(
    readonly sim: BattleSim,
    el: HTMLElement,
    private readonly mySide: 0 | 1,
  ) {
    const f = sim.field;
    this.look = LOOK[sim.setup.biome];
    this.scene.background = new THREE.Color(this.look.horizon);
    this.scene.fog = new THREE.Fog(this.look.horizon, 260, 780);
    this.rig = new CameraRig(
      el,
      {
        minDist: 9,
        maxDist: 230,
        minX: -FIELD_W / 2,
        maxX: FIELD_W / 2,
        minZ: -FIELD_D / 2,
        maxZ: FIELD_D / 2,
        nearPitch: 0.3,
        farPitch: 0.86,
      },
      120,
      (x, z) => this.ground(x, z),
      45,
    );
    // Open on your own front line, with the ground ahead of it in view.
    const front = Math.min(...sim.units.filter((u) => u.side === mySide).map((u) => Math.abs(u.cz)));
    this.rig.jump(0, (mySide === 0 ? 1 : -1) * Math.max(20, front - 12), 135, mySide === 0 ? 0 : Math.PI);

    this.scene.add(new THREE.HemisphereLight(0xdfeaf2, 0x6b6248, 1.55));
    this.sun = new THREE.DirectionalLight(this.look.sun, 2.7);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target);
    this.buildSky();
    this.buildGround();
    this.buildTrees();
    if (sim.setup.biome !== 'snow') this.buildGrass();
    if (sim.setup.city) this.buildCity();

    // Soldiers
    const n = sim.n,
      counts = new Map<string, number>();
    this.missile = sim.units.map(({ def: d }) => {
      const w = weaponOf(d);
      return d.cls === 'siege'
        ? [2.4, 2]
        : w === 'sling'
          ? [1.1, 0.12]
          : w === 'javelin'
            ? [1.2, 1.5]
            : [1, 1];
    });
    this.slot = new Int32Array(n);
    this.phase = new Float32Array(n);
    this.ready = new Float32Array(n);
    this.rand = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = sim.units[sim.unit[i]].def.id,
        k = counts.get(t) ?? 0;
      this.slot[i] = k;
      counts.set(t, k + 1);
      this.phase[i] = Math.random() * 6.28;
      this.rand[i] = Math.random() * 2 - 1;
    }
    for (const [t, c] of counts) {
      const b = new FigureBatch(t, c);
      this.batches.set(t, b);
      this.scene.add(b.mesh);
    }
    for (let i = 0; i < n; i++) {
      const u = sim.units[sim.unit[i]];
      this.batches.get(u.def.id)!.tint(this.slot[i], sim.setup.sides[u.side].color);
    }

    const ringGeo = new THREE.RingGeometry(0.42, 0.62, 14).rotateX(-Math.PI / 2);
    const ring = (count: number, opacity: number): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        }),
        count,
      );
      m.frustumCulled = false;
      m.count = 0;
      m.renderOrder = 2;
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      this.scene.add(m);
      return m;
    };
    this.rings = ring(n, 0.85);
    this.ghosts = ring(n, 0.75);

    const shaft = new GeoBuilder()
      .box(0.05, 0.05, 1.1, 0x5b4630)
      .box(0.14, 0.03, 0.22, 0xe8e2d0, { p: [0, 0, -0.45] })
      .build();
    const inst = (g: THREE.BufferGeometry, c: number): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), c);
      m.frustumCulled = false;
      m.count = 0;
      this.scene.add(m);
      return m;
    };
    this.arrows = inst(shaft, 2400);
    this.stuck = inst(shaft, STUCK);
    this.stones = inst(new GeoBuilder().ico(0.42, 0x77716a).build(), 80);

    // Unit standards
    for (const u of sim.units) {
      const sd = sim.setup.sides[u.side],
        g = standard(u.banner?.id ?? null, sd.color, sd.accent);
      g.scale.setScalar(u.general || u.banner ? 1.25 : 1);
      this.flags.push(g);
      this.scene.add(g);
    }

    // Dust and debris
    const dg = new THREE.BufferGeometry(),
      pos = new Float32Array(DUST * 3).fill(-999),
      life = new Float32Array(DUST),
      size = new Float32Array(DUST);
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    dg.setAttribute('aLife', new THREE.BufferAttribute(life, 1).setUsage(THREE.DynamicDrawUsage));
    dg.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    const dm = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        c: { value: new THREE.Color(this.look.alt).lerp(new THREE.Color(0xd9cdb4), 0.5) },
        h: { value: 800 },
      },
      vertexShader:
        'attribute float aLife; attribute float aSize; varying float v; uniform float h; void main(){ v = aLife; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = aSize * (1.6 - aLife) * h / -p.z; }',
      fragmentShader:
        'uniform vec3 c; varying float v; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(c, (1.0 - smoothstep(0.1, 1.0, d)) * v * 0.32); }',
    });
    const mesh = new THREE.Points(dg, dm);
    mesh.frustumCulled = false;
    this.dust = { pos, vel: new Float32Array(DUST * 3), life, size, mesh, next: 0 };
    this.scene.add(mesh);

    const zc = (mySide === 0 ? 1 : -1) * ((FIELD_D / 2 - 8 + (f.wall ? (mySide === 0 ? 70 : 28) : 44)) / 2),
      zd = FIELD_D / 2 - 8 - (f.wall ? (mySide === 0 ? 70 : 28) : 44);
    const zg = new THREE.PlaneGeometry(FIELD_W - 16, zd, 60, 16).rotateX(-Math.PI / 2);
    const zp = zg.attributes.position;
    for (let i = 0; i < zp.count; i++) {
      zp.setZ(i, zp.getZ(i) + zc);
      zp.setY(i, f.height(zp.getX(i), zp.getZ(i)) + 0.18);
    }
    this.zone = new THREE.Mesh(
      zg,
      new THREE.MeshBasicMaterial({ color: 0x7fd6c2, transparent: true, opacity: 0.13, depthWrite: false }),
    );
    this.scene.add(this.zone);
  }

  ground(x: number, z: number): number {
    return Math.abs(x) <= FIELD_W / 2 && Math.abs(z) <= FIELD_D / 2
      ? this.sim.field.height(x, z)
      : this.sim.field.raw(x, z);
  }
  pick(cx: number, cy: number, lift = 0): THREE.Vector3 | null {
    return rayGround(this.rig.ray(cx, cy), (x, z) => this.ground(x, z) + lift);
  }

  // ---------- scenery ----------

  private buildSky(): void {
    const g = new THREE.SphereGeometry(900, 24, 12),
      top = new THREE.Color(this.look.sky),
      low = new THREE.Color(this.look.horizon);
    const p = g.attributes.position,
      c = new Float32Array(p.count * 3),
      t = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      t.copy(low).lerp(top, clamp(p.getY(i) / 420, 0, 1));
      c.set([t.r, t.g, t.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.scene.add(
      new THREE.Mesh(
        g,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          side: THREE.BackSide,
          fog: false,
          depthWrite: false,
        }),
      ),
    );
  }
  private buildGround(): void {
    const f = this.sim.field,
      pad = 62,
      nx = f.nx + pad * 2,
      nz = f.nz + pad * 2,
      C = 4;
    const pos = new Float32Array(nx * nz * 3),
      col = new Float32Array(nx * nz * 3),
      uv = new Float32Array(nx * nz * 2);
    const a = new THREE.Color(this.look.ground),
      b = new THREE.Color(this.look.alt),
      dirt = new THREE.Color(0x7d6a4a),
      t = new THREE.Color(),
      noise = makeNoise(this.sim.setup.seed + 9);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const x = (i - pad) * C - FIELD_W / 2,
          z = (j - pad) * C - FIELD_D / 2,
          k = j * nx + i;
        const y = this.ground(x, z);
        pos.set([x, y, z], k * 3);
        uv.set([x / 26, z / 26], k * 2);
        t.copy(a).lerp(b, clamp(fbm(noise, x * 0.03, z * 0.03, 3) * 1.8 - 0.45, 0, 1));
        const slope = Math.abs(this.ground(x + 2, z) - y) + Math.abs(this.ground(x, z + 2) - y);
        t.lerp(dirt, clamp(slope * 0.45 - 0.28, 0, 0.6) + (f.inWood(x, z) ? 0.34 : 0));
        if (f.wall && z < f.wall.z) t.lerp(dirt, 0.45);
        col.set([t.r, t.g, t.b], k * 3);
      }
    const idx: number[] = [];
    for (let j = 0; j < nz - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const k = j * nx + i;
        idx.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, map: detailTexture() }));
    m.receiveShadow = true;
    this.scene.add(m);
  }
  private buildTrees(): void {
    const { biome } = this.sim.setup,
      cold = biome === 'tundra' || biome === 'snow',
      trees = this.sim.field.trees;
    const trunk = new GeoBuilder(),
      crown = new GeoBuilder();
    if (cold) {
      trunk.cyl(0.16, 0.26, 1.6, 5, 0x5b4530, { p: [0, 0.8, 0] });
      for (const [y, r, hh] of [
        [2.4, 1.7, 2.6],
        [4, 1.3, 2.4],
        [5.5, 0.85, 2.2],
      ])
        crown.cyl(0, r, hh, 7, 0xffffff, { p: [0, y, 0] });
    } else {
      trunk.cyl(0.18, 0.3, 2.6, 5, 0x6a4e34, { p: [0, 1.3, 0] });
      crown
        .ico(1.7, 0xffffff, { p: [0, 3.9, 0], s: [1, 0.85, 1] }, 1)
        .ico(1.15, 0xe4e4e4, { p: [0.9, 3.2, 0.5] }, 1)
        .ico(1.2, 0xf2f2f2, { p: [-0.8, 3.3, -0.4] }, 1);
    }
    const tm = new THREE.InstancedMesh(
      trunk.build(),
      new THREE.MeshLambertMaterial({ vertexColors: true }),
      trees.length,
    );
    const cm = new THREE.InstancedMesh(
      crown.build(),
      new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
      trees.length,
    );
    const c = new THREE.Color();
    trees.forEach((t, i) => {
      this.tmp.position.set(t.x, this.ground(t.x, t.z) - 0.1, t.z);
      this.tmp.rotation.set(0, i * 1.7, 0);
      this.tmp.scale.setScalar(t.s * 1.5);
      this.tmp.updateMatrix();
      tm.setMatrixAt(i, this.tmp.matrix);
      cm.setMatrixAt(i, this.tmp.matrix);
      cm.setColorAt(i, c.setHex(this.look.leaf[i % 3]).multiplyScalar(0.85 + ((i * 37) % 30) / 100));
    });
    for (const m of [tm, cm]) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      this.scene.add(m);
    }
  }
  private buildGrass(): void {
    const n = this.sim.setup.biome === 'desert' ? 2500 : 16000;
    const g = new THREE.BufferGeometry(),
      p: number[] = [],
      nor: number[] = [];
    for (const [a, l] of [
      [0, 0.5],
      [2.1, 0.42],
      [4.2, 0.46],
    ]) {
      const c = Math.cos(a),
        s = Math.sin(a);
      const A = [-0.07 * c, 0, -0.07 * s],
        B = [0.07 * c, 0, 0.07 * s],
        T = [0.14 * s, l, 0.14 * c];
      // Both windings with upward normals, so blades take the ground's light from every side.
      p.push(...A, ...B, ...T, ...B, ...A, ...T);
      for (let k = 0; k < 6; k++) nor.push(0, 1, 0);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: this.look.grass }), n),
      c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const x = (Math.random() - 0.5) * FIELD_W * 1.1,
        z = (Math.random() - 0.5) * FIELD_D * 1.1;
      this.tmp.position.set(x, this.ground(x, z), z);
      this.tmp.rotation.set(0, Math.random() * 6, 0);
      this.tmp.scale.setScalar(0.7 + Math.random() * 0.9);
      this.tmp.updateMatrix();
      m.setMatrixAt(i, this.tmp.matrix);
      m.setColorAt(i, c.setScalar(0.8 + Math.random() * 0.4));
    }
    m.frustumCulled = false;
    m.receiveShadow = true;
    this.scene.add(m);
  }
  private buildCity(): void {
    const f = this.sim.field,
      w = f.wall,
      stone = 0xb8a88a,
      dark = 0x988a70,
      wood = 0x6b4a2c;
    if (w) {
      w.segs.forEach((s, i) => {
        const b = new GeoBuilder(),
          L = s.x1 - s.x0;
        if (s.kind === 'wall') {
          b.box(L, 7, 2.2, stone, { p: [0, 3.5, 0] }).box(L, 0.5, 2.8, dark, { p: [0, 7, 0] });
          for (let k = -2; k <= 2; k++) b.box(1.2, 1, 0.5, stone, { p: [k * 2.4, 7.7, 1.1] });
        } else {
          for (const x of [-L / 2 + 0.9, L / 2 - 0.9])
            b.box(1.8, 9.5, 3.4, dark, { p: [x, 4.75, 0] }).box(2.3, 0.6, 3.9, stone, { p: [x, 9.6, 0] });
          b.box(L - 3.6, 2.6, 2.6, stone, { p: [0, 7.4, 0] });
          b.box(L - 3.6, 6.1, 0.6, wood, { p: [0, 3.05, 0] });
          for (const y of [1.4, 3.2, 5]) b.box(L - 3.6, 0.3, 0.75, 0x3b332b, { p: [0, y, 0] });
        }
        const m = new THREE.Mesh(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
        m.position.set((s.x0 + s.x1) / 2, 0, w.z);
        m.castShadow = m.receiveShadow = true;
        this.wallMeshes.set(i, m);
        this.scene.add(m);
      });
      const tg = new GeoBuilder()
        .box(5, 11, 5, dark, { p: [0, 5.5, 0] })
        .box(6, 0.7, 6, stone, { p: [0, 11, 0] });
      for (const [x, z] of [
        [-2.4, -2.4],
        [2.4, -2.4],
        [-2.4, 2.4],
        [2.4, 2.4],
        [0, 2.4],
        [0, -2.4],
      ])
        tg.box(1.1, 1.1, 1.1, stone, { p: [x, 11.8, z] });
      const g = tg.build();
      for (const t of w.towers) {
        const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
        m.position.set(t.x, 0, w.z);
        m.castShadow = m.receiveShadow = true;
        this.scene.add(m);
      }
    }
    // Rooftops behind the defenders.
    const b = new GeoBuilder(),
      roofs = [0xa8553a, 0xb5653f, 0x94503a, 0xc0a878];
    const rnd = makeNoise(this.sim.setup.seed);
    let k = 0;
    for (let z = -FIELD_D / 2 - 8; z > -FIELD_D / 2 - 90; z -= 13)
      for (let x = -170; x <= 170; x += 13) {
        const r = rnd(k * 1.37, 3.1);
        k++;
        if (r < 0.32) continue;
        const jx = x + (r - 0.5) * 7,
          y = this.ground(jx, z),
          ww = 6 + r * 4,
          hh = 4 + ((k * 7) % 5);
        b.box(ww, hh + 3, ww * 0.85, [0xd9cbb0, 0xcdbb9a, 0xe0d5bf][k % 3], { p: [jx, y + hh / 2 - 1.5, z] });
        b.cyl(0.4, ww * 0.78, 2.6, 4, roofs[k % 4], { p: [jx, y + hh + 1.2, z], r: [0, Math.PI / 4, 0] });
      }
    const m = new THREE.Mesh(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.castShadow = m.receiveShadow = true;
    this.scene.add(m);
  }
  breach(seg: number): void {
    const s = this.sim.field.wall!.segs[seg],
      old = this.wallMeshes.get(seg),
      w = this.sim.field.wall!,
      L = s.x1 - s.x0,
      mx = (s.x0 + s.x1) / 2;
    if (!old) return;
    this.scene.remove(old);
    const b = new GeoBuilder();
    if (s.kind === 'gate') {
      for (const x of [-L / 2 + 0.9, L / 2 - 0.9])
        b.box(1.8, 9.5, 3.4, 0x988a70, { p: [x, 4.75, 0] }).box(2.3, 0.6, 3.9, 0xb8a88a, { p: [x, 9.6, 0] });
      b.box(L - 3.6, 2.6, 2.6, 0xb8a88a, { p: [0, 7.4, 0] });
      for (let k = 0; k < 7; k++)
        b.box(0.5, 0.2, 3, 0x6b4a2c, { p: [(k - 3) * 1.1, 0.15, -1.5 + (k % 3)], r: [0.05, k * 0.7, 0.1] });
    } else {
      for (let k = 0; k < 26; k++)
        b.box(0.8 + (k % 4) * 0.3, 0.7, 0.9, k % 2 ? 0xb8a88a : 0x988a70, {
          p: [((k * 5.3) % L) - L / 2, 0.15 + (k % 3) * 0.12, ((k * 3.7) % 7) - 3.5],
          r: [k, k * 2, k * 3],
        });
      for (const x of [-L / 2 + 0.5, L / 2 - 0.5]) b.box(1.2, 3.4, 2.2, 0xb8a88a, { p: [x, 1.7, 0] });
    }
    const m = new THREE.Mesh(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.position.set(mx, 0, w.z);
    m.castShadow = m.receiveShadow = true;
    this.scene.add(m);
    for (let k = 0; k < 40; k++)
      this.puff(
        mx + (Math.random() - 0.5) * L,
        1 + Math.random() * 4,
        w.z + (Math.random() - 0.5) * 4,
        3.5,
        2,
      );
    this.shake = 0.6;
  }
  /** Highlighted wall piece under the cursor for siege orders. */
  wallAt(x: number, z: number): number {
    const w = this.sim.field.wall;
    if (!w || Math.abs(z - w.z) > 9) return -1;
    return w.segs.findIndex((s) => !s.open && x >= s.x0 && x < s.x1);
  }

  // ---------- effects ----------

  puff(x: number, y: number, z: number, size: number, up = 0.8): void {
    const d = this.dust,
      i = d.next;
    d.next = (i + 1) % DUST;
    d.pos.set([x, y, z], i * 3);
    d.vel.set([(Math.random() - 0.5) * 1.6, up * (0.5 + Math.random()), (Math.random() - 0.5) * 1.6], i * 3);
    d.life[i] = 1;
    d.size[i] = size * (0.7 + Math.random() * 0.6);
  }
  stoneHit(x: number, z: number): void {
    const y = this.ground(x, z);
    for (let k = 0; k < 9; k++)
      this.puff(x + (Math.random() - 0.5) * 2, y + 0.4, z + (Math.random() - 0.5) * 2, 2.6, 2.6);
    const d = Math.hypot(this.rig.target.x - x, this.rig.target.z - z);
    if (d < 60) this.shake = Math.max(this.shake, 0.28 * (1 - d / 60));
  }

  boltHit(x: number, z: number): void {
    for (let k = 0; k < 3; k++) this.puff(x, this.ground(x, z) + 0.3, z, 1.5, 1.6);
  }

  // ---------- per frame ----------

  setMarks(marks: { unit: BUnit; color: number }[]): void {
    let k = 0;
    const s = this.sim,
      c = new THREE.Color();
    for (const { unit: u, color } of marks) {
      c.setHex(color);
      const sc = markSize(u);
      for (let i = u.start; i < u.start + u.count; i++) {
        if (s.st[i] !== ALIVE) continue;
        this.tmp.position.set(s.px[i], this.ground(s.px[i], s.pz[i]) + 0.09, s.pz[i]);
        this.tmp.rotation.set(0, 0, 0);
        this.tmp.scale.setScalar(sc);
        this.tmp.updateMatrix();
        this.rings.setMatrixAt(k, this.tmp.matrix);
        this.rings.setColorAt(k++, c);
      }
    }
    this.rings.count = k;
    this.rings.instanceMatrix.needsUpdate = true;
    if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
  }
  setGhosts(pts: { x: number; z: number; s: number }[], color: number): void {
    const n = Math.min(pts.length, this.ghosts.instanceMatrix.count),
      c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const p = pts[k];
      this.tmp.position.set(p.x, this.ground(p.x, p.z) + 0.1, p.z);
      this.tmp.rotation.set(0, 0, 0);
      this.tmp.scale.setScalar(p.s);
      this.tmp.updateMatrix();
      this.ghosts.setMatrixAt(k, this.tmp.matrix);
      this.ghosts.setColorAt(k, c);
    }
    this.ghosts.count = n;
    this.ghosts.instanceMatrix.needsUpdate = true;
    if (this.ghosts.instanceColor) this.ghosts.instanceColor.needsUpdate = true;
  }

  render(alpha: number, dt: number, simDt: number): void {
    const s = this.sim,
      f = s.field,
      fighting = s.phase !== 'deploy';
    this.zone.visible = !fighting;
    for (const u of s.units) {
      const b = this.batches.get(u.def.id)!,
        d = u.def;
      const cav = d.cls === 'cavalry',
        siege = d.cls === 'siege',
        // Long legs take fewer steps.
        tall = isElephant(d),
        stride = tall ? 0.75 : cav ? 1.15 : siege ? 0 : 2.5;
      const atkLen = siege ? 5 : d.cls === 'missile' || (d.range > 0 && u.melee <= 0) ? 1.4 : 0.85;
      const wantReady =
        u.state === 'ready' &&
        (u.melee > 0 ||
          u.near < (d.reach > 3 ? 40 : 16) ||
          (d.range > 0 && u.shoot >= 0 && (!u.moving || shootsMoving(u))))
          ? 1
          : 0;
      const canted = levels(d) && u.charge > 0.5 ? 1 : wantReady;
      const gone = unseen(s, u);
      const dusty = simDt > 0 && cav && u.moving && !gone && this.sim.setup.biome !== 'snow';
      for (let i = u.start; i < u.start + u.count; i++) {
        const k = this.slot[i],
          st = s.st[i];
        if (st === FLED || (gone && st === ALIVE)) {
          b.hide(k);
          continue;
        }
        const x = lerp(s.ox[i], s.px[i], alpha),
          z = lerp(s.oz[i], s.pz[i], alpha);
        let dy = s.yaw[i] - s.oyaw[i];
        if (dy > Math.PI) dy -= Math.PI * 2;
        else if (dy < -Math.PI) dy += Math.PI * 2;
        const v = st === DEAD ? 0 : Math.hypot(s.vx[i], s.vz[i]);
        this.phase[i] += v * stride * simDt;
        this.ready[i] += (canted - this.ready[i]) * Math.min(1, dt * 5);
        const move = Math.min(1.25, v / (tall ? 3.6 : cav ? 4.5 : 2.3));
        const fall =
          st === DEAD
            ? Math.min(1, s.dead[i] / 0.55)
            : s.stun[i] > 0 && !cav
              ? Math.min(0.85, s.stun[i] * 1.4)
              : 0;
        b.set(
          k,
          x,
          f.height(x, z),
          z,
          s.oyaw[i] + dy * alpha,
          1,
          this.phase[i],
          move,
          Math.min(1, s.atk[i] / atkLen),
          fall,
          this.ready[i],
          this.rand[i],
        );
        if (dusty && v > 5 && Math.random() < 0.02 * u.bulk)
          this.puff(x, f.height(x, z) + 0.3, z, 1.8 + (u.bulk - 1) * 0.5);
      }
    }
    for (const b of this.batches.values()) b.commit();

    // Standards
    const now = performance.now() / 1000;
    s.units.forEach((u, i) => {
      const g = this.flags[i];
      g.visible = u.state !== 'gone' && u.state !== 'shattered';
      if (!g.visible) return;
      const x = u.cx,
        z = u.cz,
        follow = fighting && !unseen(s, u) ? Math.min(1, dt * 4) : 1;
      g.visible = !unseen(s, u);
      g.position.x += (x - g.position.x) * follow;
      g.position.z += (z - g.position.z) * follow;
      g.position.y =
        this.ground(g.position.x, g.position.z) +
        (isElephant(u.def) ? 2.6 : u.def.cls === 'cavalry' ? 0.8 : 0);
      g.rotation.y = this.rig.yaw + Math.sin(now * 1.7 + i) * 0.18;
    });

    // Missiles
    const q = s.shots,
      m = this.tmp;
    let ka = 0,
      kb = 0;
    for (let i = 0; i < q.n; i++) {
      const t = clamp((q.t[i] - DT * (1 - alpha)) / q.T[i], 0, 1),
        t2 = Math.min(1.02, t + 0.02);
      const at = (w: number): [number, number, number] => [
        lerp(q.x0[i], q.x1[i], w),
        lerp(q.y0[i], q.y1[i], w) + q.arc[i] * 4 * w * (1 - w),
        lerp(q.z0[i], q.z1[i], w),
      ];
      const p = at(t);
      m.position.set(...p);
      m.scale.setScalar(1);
      if (q.kind[i] === STONE) {
        if (kb >= 80) continue;
        m.rotation.set(t * 9, t * 5, 0);
        m.updateMatrix();
        this.stones.setMatrixAt(kb++, m.matrix);
      } else {
        if (q.from[i] >= 0) {
          const [w, l] = this.missile[q.from[i]];
          m.scale.set(w, w, l);
        }
        m.lookAt(...at(t2));
        m.updateMatrix();
        this.arrows.setMatrixAt(ka++, m.matrix);
        if (simDt > 0 && q.t[i] >= q.T[i] - DT && Math.random() < 0.3) {
          this.stuck.setMatrixAt(this.stuckN % STUCK, m.matrix);
          this.stuckN++;
          this.stuck.count = Math.min(STUCK, this.stuckN);
          this.stuck.instanceMatrix.needsUpdate = true;
        }
      }
    }
    this.arrows.count = ka;
    this.stones.count = kb;
    this.arrows.instanceMatrix.needsUpdate = true;
    this.stones.instanceMatrix.needsUpdate = true;

    // Dust
    const d = this.dust;
    for (let i = 0; i < DUST; i++)
      if (d.life[i] > 0) {
        d.life[i] = Math.max(0, d.life[i] - simDt * 0.75);
        for (let k = 0; k < 3; k++) d.pos[i * 3 + k] += d.vel[i * 3 + k] * simDt;
        if (d.life[i] === 0) d.pos[i * 3 + 1] = -999;
      }
    for (const a of ['position', 'aLife', 'aSize'])
      (d.mesh.geometry.attributes[a] as THREE.BufferAttribute).needsUpdate = true;
    (d.mesh.material as THREE.ShaderMaterial).uniforms.h.value = window.innerHeight * window.devicePixelRatio;

    this.rig.update(dt);
    if (this.shake > 0.01) {
      this.shake *= Math.exp(-dt * 5);
      this.rig.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.rig.camera.position.y += (Math.random() - 0.5) * this.shake;
    }
    // Keep shadows sharp by fitting them to what the camera sees.
    const r = clamp(this.rig.dist * 1.05, 26, 190),
      sc = this.sun.shadow.camera,
      t = this.rig.target;
    const step = (r * 2) / 2048;
    const sx = Math.round(t.x / step) * step,
      sz = Math.round((t.z - Math.cos(this.rig.yaw) * r * 0.3) / step) * step;
    this.sun.target.position.set(sx, t.y, sz);
    this.sun.position.set(sx + 95, t.y + 150, sz + 70);
    if (Math.abs(sc.right - r) > 0.5) {
      sc.left = -r;
      sc.right = r;
      sc.top = r;
      sc.bottom = -r;
      sc.near = 1;
      sc.far = 480;
      sc.updateProjectionMatrix();
    }
  }
  get side(): 0 | 1 {
    return this.mySide;
  }
  dispose(): void {
    this.rig.dispose();
    for (const b of this.batches.values()) b.dispose();
    disposeScene(this.scene);
  }
}
