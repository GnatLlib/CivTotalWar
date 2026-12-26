import * as THREE from 'three';
import { SQ3 } from '../core/hex';
import { clamp, fbm, makeNoise, smooth } from '../core/noise';
import { starter } from '../data/rosters';
import { TERRAIN, type ImprovementId, type ResourceId } from '../data/terrain';
import { UNITS } from '../data/units';
import { FigureBatch } from '../gfx/figures';
import { detailTexture, disposeScene, GeoBuilder, rayGround } from '../gfx/geo';
import { CameraRig } from '../gfx/rig';
import { ShipBatch, type ShipKind } from '../gfx/ships';
import { h, hex, onColor } from '../ui/dom';
import { icon } from '../ui/icons';
import {
  atSea,
  atWar,
  cityReport,
  civOf,
  gridOf,
  isWater,
  itemName,
  militia,
  tileFaction,
  visibleTiles,
} from './rules';
import type { Army, City, GameState } from './types';
import { shipIcon } from './ui/sea';

const STEP = 0.15;
const FIG = 0.19;
/** Elephants, chariots and national siege engines, which would otherwise stand on their neighbours' toes. */
const BIG_FIG = 0.13;
const figScale = (type: string): number =>
  (UNITS[type]?.girth ?? 0) > 1.2 || UNITS[type]?.look?.engine ? BIG_FIG : FIG;

interface Mover {
  x: number;
  z: number;
  yaw: number;
  walk: number;
  phase: number;
  route: number[];
  done: (() => void) | null;
  speed: number;
  ghost: Army | null;
}

const RES_PATH: Record<ResourceId, string> = {
  wheat:
    'M32 56V20M32 30c-9-1-11-7-11-12 7 0 11 4 11 12zm0 0c9-1 11-7 11-12-7 0-11 4-11 12zm0 12c-9-1-11-7-11-12 7 0 11 4 11 12zm0 0c9-1 11-7 11-12-7 0-11 4-11 12zM32 20c-4-5-3-9 0-13 3 4 4 8 0 13z',
  cattle:
    'M14 14c0 8 4 12 10 12h16c6 0 10-4 10-12 6 8 2 17-6 18-1 12-5 22-12 22s-11-10-12-22c-8-1-12-10-6-18z',
  deer: 'M30 56V38L18 28 14 12l6 8 2-10 5 16 5 6 5-6 5-16 2 10 6-8-4 16-12 10v18z',
  fish: 'M8 32c8-14 26-16 36-4l12-9v26l-12-9C34 48 16 46 8 32zm10-3a3 3 0 1 0 .1 0z',
  horses: 'M20 56c0-10 1-16 8-21-6 1-9 4-13 5l-5-7c5-11 12-18 22-20l1-7 6 7c9 3 15 12 15 24 0 8-1 14-3 19z',
  iron: 'M10 44l8-16h28l8 16zM22 24l5-9h12l5 9z',
  gold: 'M32 10l18 14-7 24H21l-7-24zM32 18l-9 8 4 14h10l4-14z',
  stone: 'M8 48l8-18 14-4 6 10 10-6 10 18zM24 22l8-10 12 4 2 10-10 5z',
  wine: 'M22 18a6 6 0 1 0 .1 0zm20 0a6 6 0 1 0 .1 0zM32 20a6 6 0 1 0 .1 0zM27 31a6 6 0 1 0 .1 0zm11 0a6 6 0 1 0 .1 0zM32 42a6 6 0 1 0 .1 0zM30 18c0-6 4-10 10-11v4c-3 1-6 3-6 7z',
};
const RES_BG: Record<ResourceId, string> = {
  wheat: '#d8a72f',
  cattle: '#a4623a',
  deer: '#7d7a42',
  fish: '#3f88ad',
  horses: '#8a5f3f',
  iron: '#5f6c79',
  gold: '#d6a01c',
  stone: '#8d887f',
  wine: '#84305a',
};

export class CampaignView {
  readonly scene = new THREE.Scene();
  readonly rig: CameraRig;
  private readonly nx: number;
  private readonly nz: number;
  private readonly hgt: Float32Array;
  private readonly fogTex: THREE.DataTexture;
  private readonly fogTile: Int32Array;
  private readonly uni: Record<string, { value: unknown }>;
  private readonly sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
  visible: Uint8Array;
  private readonly movers = new Map<number, Mover>();
  private readonly batches = new Map<string, FigureBatch>();
  private readonly ships = new Map<ShipKind, ShipBatch>();
  private readonly cityObjs = new Map<number, { key: string; obj: THREE.Object3D }>();
  private readonly labels = h('div.map-labels');
  private readonly cityLabels = new Map<number, { el: HTMLElement; key: string }>();
  private readonly armyLabels = new Map<number, { el: HTMLElement; key: string }>();
  private readonly dyn = new THREE.Group();
  private readonly reach = new THREE.Group();
  private readonly trail = new THREE.Group();
  private readonly hoverLine: THREE.LineLoop;
  private readonly ring: THREE.Mesh;
  private readonly gridLines: THREE.LineSegments;
  private staticKey = '';
  private borderKey = '';
  private readonly resTex = new Map<ResourceId, THREE.Texture>();
  private readonly resGroup = new THREE.Group();
  selected = 0;
  private time = 0;

  constructor(
    private s: GameState,
    el: HTMLElement,
    private readonly onLabel: (kind: 'city' | 'army', id: number, button: number) => void,
  ) {
    const g = gridOf(s);
    this.nx = Math.ceil(g.worldW / STEP) + 1;
    this.nz = Math.ceil(g.worldH / STEP) + 1;
    this.hgt = new Float32Array(this.nx * this.nz);
    this.visible = visibleTiles(s, 0);

    const fw = Math.ceil(g.worldW * 3),
      fh = Math.ceil(g.worldH * 3);
    this.fogTile = new Int32Array(fw * fh);
    for (let j = 0; j < fh; j++)
      for (let i = 0; i < fw; i++)
        this.fogTile[j * fw + i] = g.pick(((i + 0.5) / fw) * g.worldW, ((j + 0.5) / fh) * g.worldH);
    this.fogTex = new THREE.DataTexture(new Uint8Array(fw * fh * 4), fw, fh, THREE.RGBAFormat);
    this.fogTex.magFilter = this.fogTex.minFilter = THREE.LinearFilter;
    this.uni = {
      uFog: { value: this.fogTex },
      uWorld: { value: new THREE.Vector2(g.worldW, g.worldH) },
      uTime: { value: 0 },
      uPaper: { value: new THREE.Color(0xc4b48c) },
    };

    this.scene.background = new THREE.Color(0xc4b48c);
    this.scene.add(new THREE.HemisphereLight(0xe3edf4, 0x7b6b4a, 1.6), this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.02;
    this.rig = new CameraRig(
      el,
      {
        minDist: 4.5,
        maxDist: 34,
        minX: 1,
        maxX: g.worldW - 1,
        minZ: 1,
        maxZ: g.worldH - 1,
        nearPitch: 0.62,
        farPitch: 1.05,
      },
      16,
      (x, z) => Math.max(0, this.height(x, z)),
      40,
    );

    this.buildTerrain();
    this.gridLines = this.buildGrid();
    this.scene.add(this.gridLines, this.dyn, this.reach, this.trail, this.resGroup);
    this.hoverLine = new THREE.LineLoop(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(24 * 3), 3),
      ),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false }),
    );
    this.hoverLine.visible = false;
    this.hoverLine.renderOrder = 5;
    this.hoverLine.frustumCulled = false;
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.61, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, depthTest: false, opacity: 0.95 }),
    );
    this.ring.renderOrder = 4;
    this.scene.add(this.hoverLine, this.ring);
    document.getElementById('ui')!.prepend(this.labels);
    this.refresh();
  }

  // ---------- fog-aware materials ----------

  /** Hide or dim anything standing on tiles the player has not seen. */
  private fogged<T extends THREE.Material>(m: T, ground = false): T {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = sh.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec2 vFogUv;\nuniform vec2 uWorld;\nuniform sampler2D uFog;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 fwp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            fwp = instanceMatrix * fwp;
          #endif
          fwp = modelMatrix * fwp;
          vFogUv = fwp.xz / uWorld;
          ${ground ? 'transformed.y = mix(0.015, transformed.y, smoothstep(0.45, 0.8, texture2D(uFog, vFogUv).r));' : ''}`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec2 vFogUv;\nuniform sampler2D uFog;\nuniform vec2 uWorld;\nuniform vec3 uPaper;\nuniform float uTime;',
        )
        .replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
          vec4 fg = texture2D(uFog, vFogUv);
          float grey = dot(gl_FragColor.rgb, vec3(0.3, 0.55, 0.15));
          gl_FragColor.rgb = mix(mix(gl_FragColor.rgb, vec3(grey), 0.45) * 0.55, gl_FragColor.rgb, smoothstep(0.3, 0.7, fg.g));
          ${
            ground
              ? `
          vec2 w = vFogUv * uWorld;
          float hatch = smoothstep(0.42, 0.5, abs(fract((w.x + w.y) * 1.1) - 0.5)) * 0.05 + sin(w.x * 1.7 + sin(w.y * 1.3) * 2.0) * 0.018;
          float seen = smoothstep(0.42, 0.62, fg.r);
          vec3 paper = uPaper * (1.0 - hatch) * (1.0 - 0.35 * smoothstep(0.05, 0.42, fg.r));
          gl_FragColor.rgb = mix(paper, gl_FragColor.rgb, seen);
          gl_FragColor.a = mix(1.0, gl_FragColor.a, seen);`
              : 'if (fg.r < 0.55) discard;'
          }`,
        );
    };
    m.customProgramCacheKey = () => `fog${ground}`;
    return m;
  }
  private updateFog(): void {
    const d = this.fogTex.image.data as Uint8Array;
    for (let i = 0; i < this.fogTile.length; i++) {
      const t = this.fogTile[i];
      d[i * 4] = t >= 0 && this.s.explored[t] ? 255 : 0;
      d[i * 4 + 1] = t >= 0 && this.visible[t] ? 255 : 0;
    }
    this.fogTex.needsUpdate = true;
  }

  // ---------- ground ----------

  height(x: number, z: number): number {
    const fx = clamp(x / STEP, 0, this.nx - 1.001),
      fz = clamp(z / STEP, 0, this.nz - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * this.nx + i,
      a = this.hgt;
    return (
      (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + this.nx] * (1 - u) + a[k + this.nx + 1] * u) * v
    );
  }
  private top(x: number, z: number): number {
    return Math.max(0.02, this.height(x, z));
  }

  private buildTerrain(): void {
    const s = this.s,
      g = gridOf(s),
      { nx, nz } = this;
    const nA = makeNoise(s.seed + 7),
      nB = makeNoise(s.seed + 8),
      nC = makeNoise(s.seed + 9);
    const pos = new Float32Array(nx * nz * 3),
      col = new Float32Array(nx * nz * 3),
      uv = new Float32Array(nx * nz * 2);
    const tileCol = s.tiles.map((t) => {
      const c = new THREE.Color(TERRAIN[t.t].color);
      if (t.t === 'ocean') c.setHex(0x3a5a5e);
      if (t.forest) c.lerp(new THREE.Color(0x4f6b34), 0.5);
      if (t.hill) c.lerp(new THREE.Color(0x8b7a4e), 0.32);
      if (t.mountain) c.setHex(t.t === 'desert' ? 0x9a8266 : 0x7f7a70);
      return c;
    });
    const rock = new THREE.Color(0x736c62),
      snow = new THREE.Color(0xf2f5f7),
      sand = new THREE.Color(0xd9c78f),
      c = new THREE.Color();
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const x = i * STEP,
          z = j * STEP,
          k = j * nx + i;
        const wx = x + (nA(x * 1.1, z * 1.1) - 0.5) * 0.75,
          wz = z + (nB(x * 1.1, z * 1.1) - 0.5) * 0.75;
        const at = g.pick(clamp(wx, 0.9, g.worldW - 0.9), clamp(wz, 0.6, g.worldH - 0.6));
        let y = -0.5,
          hill = 0,
          mount = 0,
          W = 0;
        c.setRGB(0, 0, 0);
        let base = 0;
        if (at >= 0)
          for (const n of [at, ...g.neighbours[at]]) {
            if (n < 0) continue;
            const t = s.tiles[n],
              d = Math.hypot(g.cx[n] - wx, g.cz[n] - wz),
              w = Math.pow(Math.max(0, 1 - d / 1.5), 2);
            if (!w) continue;
            W += w;
            base += w * (t.t === 'ocean' ? -0.62 : t.t === 'coast' ? -0.26 : 0.15);
            if (t.hill) hill += w;
            if (t.mountain) mount += w;
            const tc = tileCol[n],
              cw = w * w;
            c.r += tc.r * cw;
            c.g += tc.g * cw;
            c.b += tc.b * cw;
          }
        if (W) {
          y = base / W;
          hill /= W;
          mount /= W;
          const cs = c.r + c.g + c.b;
          if (cs > 0) {
            let sw = 0;
            for (const n of [at, ...g.neighbours[at]])
              if (n >= 0) {
                const d = Math.hypot(g.cx[n] - wx, g.cz[n] - wz);
                sw += Math.pow(Math.max(0, 1 - d / 1.5), 4);
              }
            c.multiplyScalar(1 / sw);
          }
          y += hill * (0.12 + fbm(nC, x * 1.5, z * 1.5, 3) * 0.34);
          const ridge = 1 - Math.abs(fbm(nA, x * 0.95 + 40, z * 0.95, 4) - 0.5) * 2;
          y += smooth(0.12, 0.85, mount) * (0.45 + Math.pow(ridge, 2.2) * 1.15);
          if (y > 0) y += (nB(x * 3, z * 3) - 0.5) * 0.045;
        }
        if (i === 0 || j === 0 || i === nx - 1 || j === nz - 1) y = Math.min(y, -0.5);
        this.hgt[k] = y;
        c.multiplyScalar(0.9 + fbm(nB, x * 0.8, z * 0.8, 3) * 0.24);
        if (mount > 0.2) {
          c.lerp(rock, clamp(mount * 1.1, 0, 0.8));
          c.lerp(snow, smooth(0.95, 1.35, y + (nA(x * 5, z * 5) - 0.5) * 0.3));
        }
        if (y < 0.075 && y > -0.35) c.lerp(sand, smooth(-0.35, 0.02, y) * 0.8);
        pos.set([x, y, z], k * 3);
        col.set([c.r, c.g, c.b], k * 3);
        uv.set([x / 7, z / 7], k * 2);
      }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let q = 0;
    for (let j = 0; j < nz - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const k = j * nx + i;
        idx[q++] = k;
        idx[q++] = k + nx;
        idx[q++] = k + 1;
        idx[q++] = k + 1;
        idx[q++] = k + nx;
        idx[q++] = k + nx + 1;
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(
      geo,
      this.fogged(new THREE.MeshLambertMaterial({ vertexColors: true, map: detailTexture(256, 22) }), true),
    );
    m.receiveShadow = m.castShadow = true;
    this.scene.add(m);

    const water = this.fogged(
      new THREE.MeshPhongMaterial({
        color: 0x2f7288,
        specular: 0x9fc4cc,
        shininess: 70,
        transparent: true,
        opacity: 0.8,
      }),
      true,
    );
    const prev = water.onBeforeCompile;
    water.onBeforeCompile = (sh, r) => {
      prev.call(water, sh, r);
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 ww = vFogUv * uWorld;
        normal = normalize(normal + 0.09 * vec3(sin(ww.x * 5.0 + uTime * 1.1 + sin(ww.y * 3.0)), 0.0, cos(ww.y * 6.0 - uTime * 0.9 + sin(ww.x * 4.0))));`,
      );
    };
    water.customProgramCacheKey = () => 'water';
    const wg = new THREE.PlaneGeometry(g.worldW, g.worldH)
      .rotateX(-Math.PI / 2)
      .translate(g.worldW / 2, 0, g.worldH / 2);
    const wm = new THREE.Mesh(wg, water);
    wm.receiveShadow = true;
    this.scene.add(wm);
  }
  private buildGrid(): THREE.LineSegments {
    const g = gridOf(this.s),
      p: number[] = [];
    for (let i = 0; i < g.size; i++)
      for (let d = 0; d < 3; d++) {
        const n = g.neighbours[i][d],
          t = this.s.tiles[i];
        if (t.t === 'ocean' && (n < 0 || this.s.tiles[n].t === 'ocean')) continue;
        const [x1, z1, x2, z2] = g.edge(i, d);
        for (let k = 0; k < 4; k++) {
          const a = k / 4,
            b = (k + 1) / 4,
            ax = x1 + (x2 - x1) * a,
            az = z1 + (z2 - z1) * a,
            bx = x1 + (x2 - x1) * b,
            bz = z1 + (z2 - z1) * b;
          p.push(ax, this.top(ax, az) + 0.025, az, bx, this.top(bx, bz) + 0.025, bz);
        }
      }
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    return new THREE.LineSegments(
      geo,
      this.fogged(new THREE.LineBasicMaterial({ color: 0x1d2a24, transparent: true, opacity: 0.2 })),
    );
  }
  toggleGrid(): void {
    this.gridLines.visible = !this.gridLines.visible;
  }

  // ---------- things on the map ----------

  setState(s: GameState): void {
    this.s = s;
    this.refresh();
  }

  /** Bring every map object in line with the game state. */
  refresh(): void {
    const s = this.s;
    this.visible = visibleTiles(s, 0);
    this.updateFog();
    const sk =
      s.tiles
        .map(
          (t) =>
            `${t.forest ? 'f' : ''}${t.imp ? t.imp[0] + t.imp[1] + (t.impTurns ? '.' : '') : ''}${t.camp ? 'c' : ''}${t.ruin ? 'r' : ''}`,
        )
        .join(',') + s.cities.map((c) => c.tile).join();
    if (sk !== this.staticKey) {
      this.staticKey = sk;
      this.buildProps();
    }
    const bk = s.tiles.map((_, i) => tileFaction(s, i)).join();
    if (bk !== this.borderKey) {
      this.borderKey = bk;
      this.buildBorders();
    }
    this.syncCities();
    this.resGroup.children.forEach((o) => {
      o.visible = !!s.explored[o.userData.tile as number];
    });
  }
  private inst(geo: THREE.BufferGeometry, mats: THREE.Matrix4[], cols?: THREE.Color[], shadow = true): void {
    if (!mats.length) return;
    const m = new THREE.InstancedMesh(
      geo,
      this.fogged(new THREE.MeshLambertMaterial({ vertexColors: true })),
      mats.length,
    );
    mats.forEach((x, i) => {
      m.setMatrixAt(i, x);
      if (cols) m.setColorAt(i, cols[i]);
    });
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.frustumCulled = false;
    this.dyn.add(m);
  }
  private buildProps(): void {
    disposeScene(this.dyn);
    this.dyn.clear();
    const s = this.s,
      g = gridOf(s),
      o = new THREE.Object3D(),
      noise = makeNoise(s.seed + 55);
    const cityTile = new Set(s.cities.map((c) => c.tile));
    const leafA: THREE.Matrix4[] = [],
      leafC: THREE.Color[] = [],
      pineA: THREE.Matrix4[] = [],
      pineC: THREE.Color[] = [];
    const put = (x: number, z: number, sc: number, r: number): THREE.Matrix4 => {
      o.position.set(x, this.top(x, z) - 0.01, z);
      o.rotation.set(0, r, 0);
      o.scale.setScalar(sc);
      o.updateMatrix();
      return o.matrix.clone();
    };
    s.tiles.forEach((t, i) => {
      if (!t.forest || cityTile.has(i)) return;
      const n = t.imp === 'lumber' && !t.impTurns ? 8 : 13;
      for (let k = 0; k < n; k++) {
        const a = noise(i * 1.7, k * 3.1) * 40,
          r = 0.22 + 0.68 * Math.sqrt(noise(i * 2.3 + 9, k * 5.7));
        const x = g.cx[i] + Math.cos(a) * r * 0.92,
          z = g.cz[i] + Math.sin(a) * r * 0.92;
        const m = put(x, z, 0.8 + noise(k, i * 0.7) * 0.6, a),
          shade = 0.8 + noise(i, k) * 0.4;
        if (t.t === 'tundra' || t.hill) {
          pineA.push(m);
          pineC.push(new THREE.Color(0x3f6044).multiplyScalar(shade));
        } else {
          leafA.push(m);
          leafC.push(new THREE.Color(t.t === 'plains' ? 0x7f8c3a : 0x4f7d36).multiplyScalar(shade));
        }
      }
    });
    this.inst(
      new GeoBuilder()
        .cyl(0.015, 0.025, 0.14, 4, 0x6a4e34, { p: [0, 0.07, 0] })
        .ico(0.13, 0xffffff, { p: [0, 0.22, 0], s: [1, 0.95, 1] })
        .build(),
      leafA,
      leafC,
    );
    this.inst(
      new GeoBuilder()
        .cyl(0, 0.12, 0.2, 6, 0xffffff, { p: [0, 0.15, 0] })
        .cyl(0, 0.09, 0.18, 6, 0xffffff, { p: [0, 0.27, 0] })
        .build(),
      pineA,
      pineC,
    );

    const at = (f: (t: GameState['tiles'][number]) => boolean, dx = 0, dz = 0): THREE.Matrix4[] => {
      const out: THREE.Matrix4[] = [];
      s.tiles.forEach((t, i) => {
        if (f(t) && !cityTile.has(i)) out.push(put(g.cx[i] + dx, g.cz[i] + dz, 1, 0));
      });
      return out;
    };
    const imp = (id: ImprovementId, geo: THREE.BufferGeometry): void =>
      this.inst(
        geo,
        at((t) => t.imp === id && t.impTurns === 0),
      );
    const farm = new GeoBuilder();
    for (const [x, z, r] of [
      [-0.38, -0.3, 0.2],
      [0.36, -0.22, -0.1],
      [0, 0.42, 0.05],
    ])
      for (let k = 0; k < 5; k++)
        farm.box(0.46, 0.05, 0.05, k % 2 ? 0xd8b84a : 0x9aa83f, {
          p: [x, 0.05, z + (k - 2) * 0.075],
          r: [0, r, 0],
        });
    farm
      .box(0.16, 0.13, 0.13, 0xd9cbb0, { p: [-0.42, 0.08, 0.3] })
      .cyl(0, 0.14, 0.1, 4, 0xa8553a, { p: [-0.42, 0.19, 0.3], r: [0, 0.78, 0] });
    imp('farm', farm.build());
    imp(
      'mine',
      new GeoBuilder()
        .box(0.3, 0.3, 0.2, 0x2a251f, { p: [0.2, 0.13, 0.2] })
        .box(0.05, 0.36, 0.05, 0x7a5632, { p: [0.05, 0.17, 0.32] })
        .box(0.05, 0.36, 0.05, 0x7a5632, { p: [0.35, 0.17, 0.32] })
        .box(0.4, 0.05, 0.06, 0x7a5632, { p: [0.2, 0.36, 0.32] })
        .ico(0.09, 0x6d6a66, { p: [-0.1, 0.06, 0.42] })
        .ico(0.07, 0x8a7a55, { p: [-0.22, 0.05, 0.34] })
        .build(),
    );
    const pen = new GeoBuilder();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      pen
        .box(0.4, 0.03, 0.02, 0x8a6a44, {
          p: [Math.cos(a) * 0.52, 0.12, Math.sin(a) * 0.52],
          r: [0, -a + Math.PI / 2, 0],
        })
        .box(0.03, 0.16, 0.03, 0x7a5632, { p: [Math.cos(a + 0.39) * 0.55, 0.07, Math.sin(a + 0.39) * 0.55] });
    }
    for (const [x, z] of [
      [0.1, 0.12],
      [-0.2, -0.1],
      [0.22, -0.2],
    ])
      pen.box(0.09, 0.08, 0.17, 0x8b5a38, { p: [x, 0.11, z] });
    imp('pasture', pen.build());
    const tent = (c: number): GeoBuilder =>
      new GeoBuilder()
        .cyl(0, 0.2, 0.28, 5, c, { p: [0.15, 0.14, 0.3] })
        .cyl(0, 0.16, 0.22, 5, c, { p: [-0.25, 0.11, 0.35] });
    imp('camp', tent(0xb39466).build());
    imp(
      'lumber',
      new GeoBuilder()
        .box(0.3, 0.2, 0.22, 0x8a6238, { p: [0, 0.1, 0] })
        .cyl(0, 0.24, 0.14, 4, 0x5e4a35, { p: [0, 0.27, 0], r: [0, 0.78, 0] })
        .cyl(0.04, 0.04, 0.36, 6, 0xa57b4b, { p: [0.28, 0.05, 0.12], r: [Math.PI / 2, 0, 0] })
        .cyl(0.04, 0.04, 0.36, 6, 0xa57b4b, { p: [0.36, 0.05, 0.12], r: [Math.PI / 2, 0, 0] })
        .build(),
    );
    imp(
      'quarry',
      new GeoBuilder()
        .box(0.5, 0.1, 0.4, 0xc9c3b6, { p: [0, 0.06, 0.2] })
        .box(0.34, 0.12, 0.26, 0xb6b0a2, { p: [-0.06, 0.16, 0.14] })
        .box(0.14, 0.12, 0.12, 0xdad4c7, { p: [0.32, 0.08, 0.42] })
        .build(),
    );
    const vine = new GeoBuilder();
    for (let k = 0; k < 5; k++)
      vine.box(0.85, 0.12, 0.07, k % 2 ? 0x5d7a35 : 0x6d5a3a, { p: [0, 0.08, (k - 2) * 0.19] });
    imp('vineyard', vine.build());
    imp(
      'boats',
      new GeoBuilder()
        .box(0.12, 0.07, 0.36, 0x7a5632, { p: [0.1, 0.03, 0] })
        .box(0.02, 0.36, 0.02, 0x5b4024, { p: [0.1, 0.22, 0] })
        .box(0.01, 0.22, 0.2, 0xe9e0c8, { p: [0.11, 0.26, 0.05] })
        .box(0.1, 0.06, 0.28, 0x6a4a2a, { p: [-0.3, 0.03, 0.25] })
        .build(),
    );
    this.inst(
      new GeoBuilder()
        .box(0.5, 0.03, 0.4, 0xa58d62, { p: [0, 0.03, 0.1] })
        .box(0.03, 0.3, 0.03, 0x7a5632, { p: [-0.2, 0.15, 0] })
        .box(0.03, 0.3, 0.03, 0x7a5632, { p: [0.2, 0.15, 0] })
        .box(0.45, 0.03, 0.03, 0x7a5632, { p: [0, 0.28, 0] })
        .build(),
      at((t) => t.impTurns > 0),
    );
    const camp = tent(0x5a4336);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * 6.28;
      camp.cyl(0.005, 0.03, 0.26, 4, 0x4a3826, {
        p: [Math.cos(a) * 0.62, 0.12, Math.sin(a) * 0.62],
        r: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3],
      });
    }
    camp.ico(0.06, 0xf08a3a, { p: [0, 0.06, 0.05] });
    this.inst(
      camp.build(),
      at((t) => t.camp),
    );
    const ruin = new GeoBuilder();
    for (let k = 0; k < 5; k++)
      ruin.cyl(0.05, 0.055, 0.16 + ((k * 7) % 5) * 0.07, 7, 0xd9d2c0, {
        p: [(k - 2) * 0.2, 0.1 + ((k * 7) % 5) * 0.03, 0.1 + (k % 2) * 0.3],
      });
    ruin.box(0.42, 0.06, 0.1, 0xcfc7b2, { p: [0.05, 0.04, -0.2], r: [0, 0.6, 0.1] });
    this.inst(
      ruin.build(),
      at((t) => t.ruin),
    );

    // Resource badges
    this.resGroup.clear();
    s.tiles.forEach((t, i) => {
      if (!t.res || cityTile.has(i)) return;
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.badge(t.res),
          depthTest: false,
          transparent: true,
          opacity: t.imp && !t.impTurns ? 0.55 : 0.95,
        }),
      );
      sp.position.set(g.cx[i] - 0.5, this.top(g.cx[i] - 0.5, g.cz[i] + 0.2) + 0.24, g.cz[i] + 0.2);
      sp.scale.setScalar(0.36);
      sp.renderOrder = 3;
      sp.userData.tile = i;
      this.resGroup.add(sp);
    });
  }
  private badge(r: ResourceId): THREE.Texture {
    let t = this.resTex.get(r);
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    x.fillStyle = '#17232d';
    x.beginPath();
    x.arc(32, 32, 31, 0, 7);
    x.fill();
    x.fillStyle = RES_BG[r];
    x.beginPath();
    x.arc(32, 32, 27, 0, 7);
    x.fill();
    x.translate(32, 32);
    x.scale(0.68, 0.68);
    x.translate(-32, -32);
    x.fillStyle = x.strokeStyle = '#fbf5e6';
    x.lineWidth = 3;
    const p = new Path2D(RES_PATH[r]);
    x.fill(p, 'evenodd');
    if (r === 'wheat') x.stroke(p);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.resTex.set(r, t);
    return t;
  }

  private borders: THREE.Mesh | null = null;
  private buildBorders(): void {
    if (this.borders) {
      this.scene.remove(this.borders);
      disposeScene(this.borders);
    }
    const s = this.s,
      g = gridOf(s),
      p: number[] = [],
      c: number[] = [],
      col = new THREE.Color();
    for (let i = 0; i < g.size; i++) {
      const f = tileFaction(s, i);
      if (f < 0) continue;
      col.setHex(civOf(s, f).color);
      for (let d = 0; d < 6; d++) {
        const n = g.neighbours[i][d];
        if (n >= 0 && tileFaction(s, n) === f) continue;
        const o = g.edge(i, d, 0.985),
          m = g.edge(i, d, 0.89),
          q = g.edge(i, d, 0.6),
          K = 4;
        const strip = (a: number[], b: number[], a0: number, a1: number): void => {
          for (let k = 0; k < K; k++) {
            const v = (e: number[], t: number): [number, number, number] => {
              const x = e[0] + (e[2] - e[0]) * t,
                z = e[1] + (e[3] - e[1]) * t;
              return [x, this.top(x, z) + 0.035, z];
            };
            const t0 = k / K,
              t1 = (k + 1) / K,
              A = v(a, t0),
              B = v(a, t1),
              C = v(b, t0),
              D = v(b, t1);
            p.push(...A, ...C, ...B, ...B, ...C, ...D);
            for (const al of [a0, a1, a0, a0, a1, a1]) c.push(col.r, col.g, col.b, al);
          }
        };
        strip(o, m, 0.95, 0.95);
        strip(m, q, 0.42, 0);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
    this.borders = new THREE.Mesh(
      geo,
      this.fogged(
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      ),
    );
    this.borders.renderOrder = 1;
    this.scene.add(this.borders);
  }

  private syncCities(): void {
    const s = this.s,
      g = gridOf(s);
    for (const [id, o] of this.cityObjs)
      if (!s.cities.some((c) => c.id === id)) {
        this.scene.remove(o.obj);
        this.cityObjs.delete(id);
      }
    for (const c of s.cities) {
      const key = `${c.owner}|${Math.min(14, c.pop)}|${c.buildings.join()}|${c.palace}`;
      const old = this.cityObjs.get(c.id);
      if (old?.key !== key) {
        if (old) {
          this.scene.remove(old.obj);
          disposeScene(old.obj);
        }
        const obj = this.cityMesh(c);
        obj.position.set(g.cx[c.tile], this.top(g.cx[c.tile], g.cz[c.tile]), g.cz[c.tile]);
        this.scene.add(obj);
        this.cityObjs.set(c.id, { key, obj });
      }
    }
  }
  private cityMesh(c: City): THREE.Object3D {
    const b = new GeoBuilder(),
      rnd = makeNoise(c.id * 31),
      col = civOf(this.s, c.owner).color;
    const plaster = [0xe5dac0, 0xd8c8a4, 0xeee4cc],
      roof = [0xb0573a, 0xa04c33, 0xbd6a45];
    b.cyl(0.74, 0.8, 0.1, 16, 0xb7a57c, { p: [0, 0, 0] });
    const n = 6 + Math.min(14, c.pop) * 2;
    for (let k = 0; k < n; k++) {
      const a = k * 2.399,
        r = 0.2 + 0.46 * Math.sqrt((k + 0.5) / n),
        x = Math.cos(a) * r,
        z = Math.sin(a) * r,
        w = 0.1 + rnd(k, 1.5) * 0.07,
        hh = 0.1 + rnd(k, 7.5) * 0.12;
      b.box(w, hh, w * 0.9, plaster[k % 3], { p: [x, 0.05 + hh / 2, z], r: [0, a, 0] });
      b.cyl(0, w * 0.82, 0.07, 4, roof[k % 3], { p: [x, 0.085 + hh, z], r: [0, a + 0.785, 0] });
    }
    // Citadel, larger for a capital
    const big = c.palace ? 1.25 : 0.85;
    b.box(0.3 * big, 0.08, 0.24 * big, 0xd8d0bd, { p: [0, 0.09, 0] });
    for (let k = -2; k <= 2; k++)
      for (const z of [-0.09, 0.09])
        b.cyl(0.013, 0.014, 0.17 * big, 5, 0xf3eddc, { p: [k * 0.058 * big, 0.13 + 0.085 * big, z * big] });
    b.box(0.2 * big, 0.14 * big, 0.12 * big, 0xe9e0c9, { p: [0, 0.13 + 0.07 * big, 0] });
    b.cyl(0.001, 0.2 * big, 0.09 * big, 4, col, {
      p: [0, 0.17 + 0.2 * big, 0],
      r: [0, 0.785, 0],
      s: [1.15, 1, 0.8],
    });
    if (c.buildings.includes('walls')) {
      const N = 10;
      for (let k = 0; k < N; k++) {
        const a = ((k + 0.5) / N) * Math.PI * 2,
          e = (k / N) * Math.PI * 2;
        b.box(0.5, 0.17, 0.05, 0xbfb092, {
          p: [Math.cos(a) * 0.77, 0.12, Math.sin(a) * 0.77],
          r: [0, Math.PI / 2 - a, 0],
        });
        b.cyl(0.055, 0.065, 0.27, 7, 0xa99a7c, { p: [Math.cos(e) * 0.8, 0.14, Math.sin(e) * 0.8] });
      }
    }
    const m = new THREE.Mesh(b.build(), this.fogged(new THREE.MeshLambertMaterial({ vertexColors: true })));
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  // ---------- armies ----------

  private mover(a: Army): Mover {
    let m = this.movers.get(a.id);
    if (!m) {
      const g = gridOf(this.s);
      m = {
        x: g.cx[a.tile],
        z: g.cz[a.tile],
        yaw: 0.4,
        walk: 0,
        phase: Math.random() * 6,
        route: [],
        done: null,
        speed: 4,
        ghost: null,
      };
      this.movers.set(a.id, m);
    }
    return m;
  }
  /** Walk an army along tiles; resolves when it arrives. Unseen moves finish at once. */
  walk(a: Army, steps: number[], speed: number): Promise<void> {
    const m = this.mover(a);
    if (!steps.length || !steps.some((t) => this.visible[t])) {
      const g = gridOf(this.s),
        t = steps[steps.length - 1] ?? a.tile;
      m.x = g.cx[t];
      m.z = g.cz[t];
      m.route = [];
      return Promise.resolve();
    }
    return new Promise((res) => {
      m.route = [...steps];
      m.speed = speed;
      m.done = res;
      // A merged army no longer exists in the state but should still be seen arriving.
      m.ghost = this.s.armies.includes(a)
        ? null
        : {
            ...a,
            regs: a.regs.length
              ? a.regs
              : [{ id: 0, type: starter(civOf(this.s, a.owner).id).id, men: 1, xp: 0 }],
          };
    });
  }
  private batch(t: string): FigureBatch {
    let b = this.batches.get(t);
    if (!b) {
      b = new FigureBatch(t, 160);
      this.batches.set(t, b);
      this.scene.add(b.mesh);
    }
    return b;
  }
  /** Draw a force at sea: one ship for civilians, up to three for an army. */
  private drawShips(a: Army, m: Mover, used: Map<ShipKind, number>): void {
    const kind = a.kind === 'army' ? 'war' : a.kind === 'settler' ? 'cargo' : 'boat';
    let b = this.ships.get(kind);
    if (!b) {
      b = new ShipBatch(kind, 160);
      this.ships.set(kind, b);
      this.scene.add(b.group);
    }
    const spots =
      a.kind !== 'army'
        ? [[0.42, 0.42]]
        : [
            [0, 0.12],
            [-0.36, -0.2],
            [0.36, -0.26],
          ].slice(0, Math.ceil(a.regs.length / 4) || 1);
    const cos = Math.cos(m.yaw),
      sin = Math.sin(m.yaw),
      color = civOf(this.s, a.owner).color;
    for (const [lx, lz] of spots) {
      const i = used.get(kind) ?? 0;
      if (i >= b.capacity) return;
      used.set(kind, i + 1);
      const x = a.kind === 'army' ? lx * cos + lz * sin : lx,
        z = a.kind === 'army' ? lz * cos - lx * sin : lz;
      b.set(i, m.x + x, m.z + z, m.yaw, this.time, color);
    }
  }
  private drawArmies(dt: number): void {
    const s = this.s,
      g = gridOf(s),
      used = new Map<string, number>(),
      afloat = new Map<ShipKind, number>(),
      alive = new Set<number>();
    const list = [...s.armies];
    for (const m of this.movers.values()) if (m.ghost && m.route.length) list.push(m.ghost);
    const garrison = new Set(s.cities.map((c) => c.tile));
    for (const a of list) {
      alive.add(a.id);
      const m = this.mover(a);
      if (m.route.length) {
        const t = m.route[0],
          dx = g.cx[t] - m.x,
          dz = g.cz[t] - m.z,
          d = Math.hypot(dx, dz),
          v = m.speed * SQ3 * dt;
        m.walk = 1;
        if (d > 0.01) {
          const want = Math.atan2(dx, dz);
          let e = want - m.yaw;
          while (e > Math.PI) e -= 6.2832;
          while (e < -Math.PI) e += 6.2832;
          m.yaw += e * Math.min(1, dt * 14);
        }
        if (d <= v) {
          m.x = g.cx[t];
          m.z = g.cz[t];
          m.route.shift();
          if (!m.route.length) {
            m.ghost = null;
            const f = m.done;
            m.done = null;
            f?.();
          }
        } else {
          m.x += (dx / d) * v;
          m.z += (dz / d) * v;
        }
        m.phase += dt * 11;
      } else {
        m.walk = Math.max(0, m.walk - dt * 6);
        const dx = g.cx[a.tile] - m.x,
          dz = g.cz[a.tile] - m.z;
        if (Math.hypot(dx, dz) > 0.01) {
          m.x += dx * Math.min(1, dt * 8);
          m.z += dz * Math.min(1, dt * 8);
        }
      }
      const here = g.pick(m.x, m.z);
      const seen = here >= 0 && this.visible[here] === 1;
      const inCity = garrison.has(a.tile) && !m.route.length;
      if (!seen || inCity) continue;
      if (isWater(s.tiles[here])) {
        this.drawShips(a, m, afloat);
        continue;
      }
      const figs: [string, number, number][] = [];
      if (a.kind === 'army') {
        const byType = [...new Set(a.regs.map((r) => r.type))].slice(0, 4);
        while (byType.length < Math.min(4, a.regs.length)) byType.push(a.regs[byType.length].type);
        const spots: [number, number][] = [
          [-0.24, -0.02],
          [0.24, -0.02],
          [-0.24, -0.38],
          [0.24, -0.38],
        ];
        byType.forEach((t, k) => figs.push([t, spots[k][0], spots[k][1]]));
        figs.push([a.owner === s.raiders ? 'horsemen' : 'general', 0, 0.34]);
      } else if (a.kind === 'settler') figs.push(['settler', 0, 0], ['militia', 0.32, 0.2]);
      else figs.push(['scout', 0, 0]);
      const cos = Math.cos(m.yaw),
        sin = Math.sin(m.yaw),
        off = a.kind === 'army' ? 0 : 0.42;
      for (const [t, lx, lz] of figs) {
        const b = this.batch(t),
          i = used.get(t) ?? 0;
        if (i >= b.capacity) continue;
        used.set(t, i + 1);
        const x = m.x + lx * cos + lz * sin + off,
          z = m.z - lx * sin + lz * cos + off;
        b.set(
          i,
          x,
          this.top(x, z),
          z,
          m.yaw,
          figScale(t),
          m.phase + lx,
          m.walk * 0.9,
          1,
          0,
          0,
          lx > 0 ? 0.5 : -0.5,
        );
        b.tint(i, civOf(s, a.owner).color);
      }
    }
    for (const [t, b] of this.batches) {
      b.mesh.count = used.get(t) ?? 0;
      b.commit();
    }
    for (const [k, b] of this.ships) b.commit(afloat.get(k) ?? 0);
    for (const id of this.movers.keys())
      if (!alive.has(id)) {
        this.movers.get(id)!.done?.();
        this.movers.delete(id);
      }
  }
  get busy(): boolean {
    for (const m of this.movers.values()) if (m.route.length) return true;
    return false;
  }

  // ---------- overlays ----------

  private hexFill(tiles: Iterable<number>, color: number, opacity: number): THREE.Mesh {
    const g = gridOf(this.s),
      p: number[] = [],
      R = [0, 0.32, 0.65, 0.97];
    for (const i of tiles)
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 - Math.PI / 6,
          b = a + Math.PI / 3;
        const v = (r: number, an: number): number[] => {
          const x = g.cx[i] + Math.cos(an) * r,
            z = g.cz[i] + Math.sin(an) * r;
          return [x, this.top(x, z) + 0.04, z];
        };
        for (let q = 0; q < 3; q++)
          p.push(
            ...v(R[q], a),
            ...v(R[q + 1], b),
            ...v(R[q + 1], a),
            ...v(R[q], a),
            ...v(R[q], b),
            ...v(R[q + 1], b),
          );
      }
    const m = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      }),
    );
    m.renderOrder = 2;
    m.frustumCulled = false;
    return m;
  }
  /** `afloat` says whether the army is on ships: tiles across the shore end its move and are tinted apart. */
  showReach(move: Iterable<number>, attack: Iterable<number>, afloat = false): void {
    disposeScene(this.reach);
    this.reach.clear();
    const known = [...move].filter((t) => this.s.explored[t]),
      across = (t: number): boolean => isWater(this.s.tiles[t]) !== afloat;
    this.reach.add(
      this.hexFill(
        known.filter((t) => !across(t)),
        0xd8fff4,
        0.2,
      ),
      this.hexFill(known.filter(across), 0xffd77a, 0.26),
      this.hexFill(
        [...attack].filter((t) => this.visible[t]),
        0xff5a43,
        0.45,
      ),
    );
  }
  showWorked(owned: number[], worked: number[]): void {
    disposeScene(this.reach);
    this.reach.clear();
    this.reach.add(
      this.hexFill(worked, 0xffe08a, 0.3),
      this.hexFill(
        owned.filter((t) => !worked.includes(t)),
        0xffffff,
        0.07,
      ),
    );
  }
  showPath(from: number, path: number[], hostile: boolean): void {
    disposeScene(this.trail);
    this.trail.clear();
    if (!path.length) return;
    const g = gridOf(this.s),
      pts: [number, number][] = [],
      col: THREE.Color[] = [],
      land = new THREE.Color(hostile ? 0xff5a43 : 0xffe9a8),
      sea = new THREE.Color(hostile ? 0xff5a43 : 0x9fe4ff);
    let prev = from;
    for (const t of path) {
      for (let k = 1; k <= 4; k++) {
        pts.push([
          g.cx[prev] + ((g.cx[t] - g.cx[prev]) * k) / 4,
          g.cz[prev] + ((g.cz[t] - g.cz[prev]) * k) / 4,
        ]);
        const on = k < 2 ? prev : t;
        col.push(this.s.explored[on] && isWater(this.s.tiles[on]) ? sea : land);
      }
      prev = t;
    }
    const m = new THREE.InstancedMesh(
        new THREE.CircleGeometry(0.07, 10).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }),
        pts.length,
      ),
      o = new THREE.Object3D();
    pts.forEach(([x, z], i) => {
      o.position.set(x, this.top(x, z) + 0.05, z);
      o.scale.setScalar(i === pts.length - 1 ? 2.6 : i % 4 === 3 ? 1.6 : 0.85);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, col[i]);
    });
    m.renderOrder = 4;
    m.frustumCulled = false;
    this.trail.add(m);
  }
  clearOverlays(): void {
    this.showReach([], []);
    this.showPath(0, [], false);
  }
  setHover(tile: number): void {
    this.hoverLine.visible = tile >= 0;
    if (tile < 0) return;
    const g = gridOf(this.s),
      a = this.hoverLine.geometry.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < 24; k++) {
      const d = (k / 4) | 0,
        e = g.edge(tile, d, 0.97),
        t = (k % 4) / 4,
        x = e[0] + (e[2] - e[0]) * t,
        z = e[1] + (e[3] - e[1]) * t;
      a.setXYZ(k, x, this.s.explored[tile] ? this.top(x, z) + 0.05 : 0.05, z);
    }
    a.needsUpdate = true;
  }
  pickTile(cx: number, cy: number): number {
    const p = rayGround(
      this.rig.ray(cx, cy),
      (x, z) => {
        const t = gridOf(this.s).pick(x, z);
        return t >= 0 && this.s.explored[t] ? this.top(x, z) : 0.015;
      },
      200,
    );
    return p ? gridOf(this.s).pick(p.x, p.z) : -1;
  }
  focus(tile: number, dist?: number): void {
    const g = gridOf(this.s);
    this.rig.look(g.cx[tile], g.cz[tile], dist);
  }

  // ---------- labels ----------

  private syncLabels(): void {
    const s = this.s,
      g = gridOf(s),
      v = new THREE.Vector3(),
      W = window.innerWidth,
      H = window.innerHeight,
      far = this.rig.dist > 26;
    const place = (el: HTMLElement, x: number, y: number, z: number): void => {
      v.set(x, y, z).project(this.rig.camera);
      const off = v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1;
      el.style.display = off ? 'none' : '';
      if (!off)
        el.style.transform = `translate(${(((v.x + 1) / 2) * W).toFixed(1)}px, ${(((1 - v.y) / 2) * H).toFixed(1)}px) translate(-50%, -100%)`;
    };
    const cityIds = new Set<number>(),
      armyIds = new Set<number>();
    for (const c of s.cities) {
      if (!s.explored[c.tile]) continue;
      cityIds.add(c.id);
      const mine = c.owner === 0,
        col = civOf(s, c.owner).color,
        ga = s.armies.find((a) => a.tile === c.tile && a.kind === 'army');
      const men = (ga && this.visible[c.tile] ? ga.regs.length : 0) + (this.visible[c.tile] ? militia(c) : 0);
      const rep = mine ? cityReport(s, c) : null,
        it = c.queue[0];
      const key = [
        c.name,
        c.owner,
        c.pop,
        men,
        c.unrest,
        it?.id,
        rep && Math.round((100 * c.food) / rep.need),
        c.palace,
        this.selected === c.id,
      ].join('|');
      let l = this.cityLabels.get(c.id);
      if (!l) {
        const el = h('button.city-label');
        el.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          this.onLabel('city', c.id, e.button);
        });
        el.addEventListener('contextmenu', (e) => e.preventDefault());
        this.labels.append(el);
        this.cityLabels.set(c.id, (l = { el, key: '' }));
      }
      if (l.key !== key) {
        l.key = key;
        l.el.style.cssText = `--c:${hex(col)};--t:${onColor(col)}`;
        l.el.className = `city-label${this.selected === c.id ? ' on' : ''}`;
        l.el.replaceChildren(
          h('span.cl-pop.num', {}, c.pop),
          h('span.cl-name', { html: `${c.palace ? icon('star') : ''}` }, c.name),
          h('span.cl-men.num', { html: icon('shield') }, men || ''),
          ...(mine
            ? [h('span.cl-sub', {}, c.unrest ? `Unrest ${c.unrest}` : it ? itemName(it) : 'Idle')]
            : []),
          ...(rep ? [h('i.cl-food', { style: `transform:scaleX(${clamp(c.food / rep.need, 0, 1)})` })] : []),
        );
      }
      place(l.el, g.cx[c.tile], this.top(g.cx[c.tile], g.cz[c.tile]) + 0.95, g.cz[c.tile] - 0.15);
    }
    const cityTiles = new Set(s.cities.map((c) => c.tile));
    for (const a of s.armies) {
      const m = this.mover(a),
        at = g.pick(m.x, m.z);
      if (
        at < 0 ||
        !this.visible[at] ||
        (cityTiles.has(a.tile) && a.kind === 'army') ||
        (far && a.kind === 'scout')
      )
        continue;
      armyIds.add(a.id);
      const col = civOf(s, a.owner).color,
        mine = a.owner === 0,
        idle = mine && a.mp > 0 && !a.resting && !a.path.length;
      const key = [
        a.owner,
        a.regs.length,
        a.kind,
        idle,
        this.selected === a.id,
        a.resting,
        atSea(s, a),
        atWar(s, 0, a.owner),
      ].join('|');
      let l = this.armyLabels.get(a.id);
      if (!l) {
        const el = h('button.army-label');
        el.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          this.onLabel('army', a.id, e.button);
        });
        el.addEventListener('contextmenu', (e) => e.preventDefault());
        this.labels.append(el);
        this.armyLabels.set(a.id, (l = { el, key: '' }));
      }
      if (l.key !== key) {
        l.key = key;
        l.el.style.cssText = `--c:${hex(col)};--t:${onColor(col)}`;
        l.el.className = `army-label${this.selected === a.id ? ' on' : ''}${idle ? ' idle' : ''}${a.resting ? ' rest' : ''}`;
        l.el.setAttribute('aria-label', `${civOf(s, a.owner).adj} ${a.kind}${atSea(s, a) ? ' at sea' : ''}`);
        l.el.innerHTML =
          a.kind === 'army'
            ? `${atSea(s, a) ? shipIcon : icon(a.resting ? 'shield' : 'infantry')}<b class="num">${a.regs.length}</b>`
            : icon(a.kind);
      }
      {
        const o = a.kind === 'army' ? 0 : 0.42;
        place(l.el, m.x + o, this.top(m.x + o, m.z + o) + (a.kind === 'army' ? 0.82 : 0.6), m.z + o);
      }
    }
    for (const [map, ids] of [
      [this.cityLabels, cityIds],
      [this.armyLabels, armyIds],
    ] as const)
      for (const [id, l] of map)
        if (!ids.has(id)) {
          l.el.remove();
          map.delete(id);
        }
  }

  update(dt: number): void {
    this.time += dt;
    this.uni.uTime.value = this.time;
    this.rig.update(dt);
    this.drawArmies(dt);
    this.syncLabels();
    const a = this.s.armies.find((x) => x.id === this.selected),
      c = this.s.cities.find((x) => x.id === this.selected);
    this.ring.visible = !!(a || c);
    if (a || c) {
      const g = gridOf(this.s),
        m = a ? this.mover(a) : { x: g.cx[c!.tile], z: g.cz[c!.tile] };
      this.ring.position.set(m.x, this.top(m.x, m.z) + 0.06, m.z);
      this.ring.scale.setScalar((c ? 1.55 : 1.05) + Math.sin(this.time * 4) * 0.04);
    }
    const r = clamp(this.rig.dist * 1.15, 7, 34),
      sc = this.sun.shadow.camera,
      t = this.rig.target,
      st = (r * 2) / 2048,
      x = Math.round(t.x / st) * st,
      z = Math.round((t.z - r * 0.15) / st) * st;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x - 14, 22, z + 9);
    if (Math.abs(sc.right - r) > 0.1) {
      sc.left = -r;
      sc.right = r;
      sc.top = r;
      sc.bottom = -r;
      sc.near = 0.5;
      sc.far = 80;
      sc.updateProjectionMatrix();
    }
  }
  setHidden(v: boolean): void {
    this.labels.style.display = v ? 'none' : '';
    this.rig.enabled = !v;
  }
  dispose(): void {
    this.rig.dispose();
    this.labels.remove();
    for (const b of this.batches.values()) b.dispose();
    this.fogTex.dispose();
    for (const t of this.resTex.values()) t.dispose();
    disposeScene(this.scene);
  }
}
