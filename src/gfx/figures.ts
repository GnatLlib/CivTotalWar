import * as THREE from 'three';
import { GeoBuilder } from './geo';

// Animated parts: 1/2 legs, 3 weapon arm, 4 shield arm, 5-8 horse legs, 9 rider.
const SKIN = 0xc99a74,
  IRON = 0x9aa0a6,
  BRONZE = 0xb08a4a,
  WOOD = 0x7a5632,
  LEATHER = 0x6b4a2f,
  CLOTH = 0xa8977a,
  DARK = 0x3a332c,
  TEAM = 0xffffff;

export type Style = 0 | 1 | 2 | 3;
interface Model {
  geo: THREE.BufferGeometry;
  style: Style;
  mounted: boolean;
}

interface Kit {
  helmet: 'none' | 'cap' | 'bronze' | 'iron' | 'kettle' | 'crest';
  body: number;
  bodyTeam?: number;
  shield: 'none' | 'round' | 'big' | 'tower' | 'small';
  weapon: 'axe' | 'sword' | 'spear' | 'pike' | 'lance' | 'bow' | 'crossbow' | 'staff';
  legs: number;
  cape?: boolean;
}

function torso(b: GeoBuilder, k: Kit, y: number, part: number): void {
  const o = { part };
  b.box(0.44, 0.58, 0.26, k.body, { ...o, p: [0, y + 0.29, 0], team: k.bodyTeam ?? 0 });
  b.box(0.48, 0.2, 0.3, TEAM, { ...o, p: [0, y - 0.04, 0], team: 1 });
  b.box(0.24, 0.26, 0.24, SKIN, { ...o, p: [0, y + 0.74, 0.01] });
  const hy = y + 0.84;
  if (k.helmet === 'cap') b.box(0.28, 0.12, 0.28, LEATHER, { ...o, p: [0, hy, 0] });
  if (k.helmet === 'bronze') b.cyl(0.05, 0.19, 0.24, 7, BRONZE, { ...o, p: [0, hy + 0.03, 0] });
  if (k.helmet === 'iron') b.cyl(0.07, 0.19, 0.22, 7, IRON, { ...o, p: [0, hy + 0.02, 0] });
  if (k.helmet === 'kettle') b.cyl(0.1, 0.27, 0.16, 8, IRON, { ...o, p: [0, hy + 0.02, 0] });
  if (k.helmet === 'crest') {
    b.cyl(0.08, 0.19, 0.22, 7, IRON, { ...o, p: [0, hy + 0.02, 0] });
    b.box(0.06, 0.18, 0.36, TEAM, { ...o, p: [0, hy + 0.2, -0.02], team: 1 });
  }
  if (k.helmet === 'none') b.box(0.27, 0.1, 0.27, DARK, { ...o, p: [0, hy, -0.01] });
  if (k.cape) b.box(0.5, 0.95, 0.05, TEAM, { ...o, p: [0, y + 0.12, -0.2], r: [0.14, 0, 0], team: 1 });

  const sy = y + 0.5,
    wp: [number, number, number] = [-0.28, sy, 0],
    sp: [number, number, number] = [0.28, sy, 0];
  const w = { part: 3, pivot: wp },
    s = { part: 4, pivot: sp };
  b.box(0.12, 0.12, 0.5, k.body === SKIN ? SKIN : k.body, { ...w, p: [-0.28, sy, 0.2] });
  const hx = -0.28,
    hz = 0.46;
  if (k.weapon === 'sword')
    b.box(0.05, 0.72, 0.09, 0xc9ced2, { ...w, p: [hx, sy + 0.38, hz + 0.08], r: [0.35, 0, 0] });
  if (k.weapon === 'axe') {
    b.box(0.05, 0.78, 0.05, WOOD, { ...w, p: [hx, sy + 0.3, hz + 0.06], r: [0.3, 0, 0] });
    b.box(0.05, 0.2, 0.26, IRON, { ...w, p: [hx, sy + 0.6, hz + 0.24], r: [0.3, 0, 0] });
  }
  const pole = (len: number, back: number, tip: number): void => {
    b.box(0.045, 0.045, len, WOOD, { ...w, p: [hx, sy, hz + len / 2 - back] });
    b.box(0.09, 0.05, tip, 0xd2d6d9, { ...w, p: [hx, sy, hz + len - back + tip / 2] });
  };
  if (k.weapon === 'spear') pole(2.3, 0.9, 0.26);
  if (k.weapon === 'pike') pole(5.2, 1.4, 0.3);
  if (k.weapon === 'lance') pole(3.4, 1.1, 0.34);
  if (k.weapon === 'staff') pole(1.8, 0.9, 0.02);
  if (k.weapon === 'bow') {
    b.box(0.05, 0.5, 0.05, WOOD, { ...w, p: [hx, sy + 0.26, hz + 0.1], r: [-0.35, 0, 0] });
    b.box(0.05, 0.5, 0.05, WOOD, { ...w, p: [hx, sy - 0.24, hz + 0.1], r: [0.35, 0, 0] });
    b.cyl(0.08, 0.07, 0.5, 5, LEATHER, { part, p: [0.1, y + 0.36, -0.2], r: [0, 0, 0.35] });
  }
  if (k.weapon === 'crossbow') {
    b.box(0.07, 0.07, 0.7, WOOD, { ...w, p: [hx, sy + 0.05, hz] });
    b.box(0.72, 0.05, 0.06, IRON, { ...w, p: [hx, sy + 0.05, hz + 0.28] });
  }
  b.box(0.12, 0.12, 0.36, k.body, { ...s, p: [0.28, sy - 0.08, 0.15] });
  const face: [number, number, number] = [Math.PI / 2, 0, 0];
  const disc = (r: number, x: number, yy: number, z: number): void => {
    b.cyl(r, r, 0.05, 9, TEAM, { ...s, p: [x, yy, z], r: face, team: 1 });
    b.cyl(r * 0.28, r * 0.34, 0.08, 6, BRONZE, { ...s, p: [x, yy, z + 0.03], r: face });
  };
  if (k.shield === 'small') disc(0.25, 0.26, sy - 0.1, 0.34);
  if (k.shield === 'round') disc(0.36, 0.2, sy - 0.12, 0.34);
  if (k.shield === 'big') disc(0.45, 0.14, sy - 0.14, 0.36);
  if (k.shield === 'tower') {
    b.box(0.62, 1.0, 0.06, TEAM, { ...s, p: [0.12, sy - 0.26, 0.36], team: 1 });
    b.box(0.12, 0.8, 0.05, BRONZE, { ...s, p: [0.12, sy - 0.26, 0.4] });
  }
}
function footman(k: Kit): GeoBuilder {
  const b = new GeoBuilder();
  b.box(0.17, 0.78, 0.19, k.legs, { part: 1, pivot: [0.12, 0.78, 0], p: [0.12, 0.39, 0] });
  b.box(0.17, 0.78, 0.19, k.legs, { part: 2, pivot: [-0.12, 0.78, 0], p: [-0.12, 0.39, 0] });
  torso(b, k, 0.82, 0);
  return b;
}
function rider(k: Kit, coat: number, barding: boolean): GeoBuilder {
  const b = new GeoBuilder();
  const leg = (x: number, z: number, part: number): void => {
    b.box(0.16, 0.95, 0.18, barding ? 0x59524b : coat, { part, pivot: [x, 0.95, z], p: [x, 0.47, z] });
  };
  leg(0.2, 0.62, 5);
  leg(-0.2, 0.62, 6);
  leg(0.2, -0.62, 7);
  leg(-0.2, -0.62, 8);
  b.box(0.56, 0.62, 1.7, barding ? 0x7f858a : coat, { p: [0, 1.2, 0] });
  if (barding) b.box(0.62, 0.5, 1.5, TEAM, { p: [0, 1.02, -0.02], team: 1 });
  else b.box(0.6, 0.12, 0.7, TEAM, { p: [0, 1.5, -0.05], team: 1 });
  b.box(0.3, 0.8, 0.4, barding ? 0x7f858a : coat, { p: [0, 1.72, 0.9], r: [0.6, 0, 0] });
  b.box(0.24, 0.28, 0.62, coat, { p: [0, 2.06, 1.24], r: [0.35, 0, 0] });
  b.box(0.08, 0.6, 0.16, DARK, { p: [0, 1.86, 0.68], r: [0.6, 0, 0] });
  b.box(0.12, 0.7, 0.12, DARK, { p: [0, 1.1, -0.95], r: [0.25, 0, 0] });
  b.box(0.16, 0.62, 0.22, k.legs, { part: 9, p: [0.34, 1.35, 0.06], r: [-0.2, 0, 0] });
  b.box(0.16, 0.62, 0.22, k.legs, { part: 9, p: [-0.34, 1.35, 0.06], r: [-0.2, 0, 0] });
  torso(b, k, 1.6, 9);
  return b;
}
function catapult(): GeoBuilder {
  const b = new GeoBuilder();
  for (const x of [-0.8, 0.8]) {
    b.box(0.22, 0.26, 3.4, WOOD, { p: [x, 0.65, 0] });
    b.box(0.2, 1.7, 0.24, WOOD, { p: [x, 1.45, 0.5] });
    b.box(0.16, 1.7, 0.18, 0x664525, { p: [x, 1.4, 0.05], r: [0.55, 0, 0] });
    for (const z of [-1.2, 1.2])
      b.cyl(0.55, 0.55, 0.16, 10, 0x5b3f24, { p: [x * 1.25, 0.55, z], r: [0, 0, Math.PI / 2] });
  }
  b.box(1.9, 0.24, 0.24, WOOD, { p: [0, 2.25, 0.5] });
  b.box(1.8, 0.2, 0.2, WOOD, { p: [0, 0.7, -1.5] });
  b.box(1.8, 0.35, 0.05, TEAM, { p: [0, 1.95, 0.66], team: 1 });
  const pv = { part: 3, pivot: [0, 0.95, 0.4] as [number, number, number] };
  b.box(0.2, 0.2, 2.5, 0x8a6238, { ...pv, p: [0, 0.98, -0.75] });
  b.cyl(0.38, 0.22, 0.26, 7, 0x4d3620, { ...pv, p: [0, 1.12, -1.95] });
  for (const [x, z] of [
    [-1.7, -1],
    [1.7, -0.4],
  ]) {
    b.box(0.36, 0.78, 0.22, DARK, { p: [x, 0.39, z] });
    b.box(0.44, 0.58, 0.26, TEAM, { p: [x, 1.07, z], team: 1 });
    b.box(0.24, 0.26, 0.24, SKIN, { p: [x, 1.52, z] });
  }
  return b;
}
function cart(): GeoBuilder {
  const b = new GeoBuilder();
  b.box(1.1, 0.4, 2, WOOD, { p: [0, 0.8, -1.1] });
  b.cyl(0.62, 0.62, 1.7, 9, 0xe4d9bd, { p: [0, 1.2, -1.1], r: [Math.PI / 2, 0, 0] });
  for (const x of [-0.66, 0.66])
    b.cyl(0.5, 0.5, 0.12, 10, 0x5b3f24, { p: [x, 0.5, -1.1], r: [0, 0, Math.PI / 2] });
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
  return b;
}

const make = (b: GeoBuilder, style: Style, mounted = false): Model => ({
  geo: b.build(true),
  style,
  mounted,
});
const FACTORY: Record<string, () => Model> = {
  militia: () =>
    make(footman({ helmet: 'cap', body: CLOTH, shield: 'round', weapon: 'spear', legs: 0x6d6250 }), 1),
  warband: () =>
    make(footman({ helmet: 'none', body: 0x8a6d4c, shield: 'small', weapon: 'axe', legs: 0x5e5140 }), 0),
  spearmen: () =>
    make(footman({ helmet: 'bronze', body: 0xd8cdb2, shield: 'big', weapon: 'spear', legs: SKIN }), 1),
  swordsmen: () =>
    make(footman({ helmet: 'iron', body: 0x858b90, shield: 'big', weapon: 'sword', legs: 0x6b5a45 }), 0),
  pikemen: () =>
    make(footman({ helmet: 'bronze', body: BRONZE, shield: 'small', weapon: 'pike', legs: SKIN }), 1),
  heavy: () =>
    make(footman({ helmet: 'crest', body: 0xa9afb4, shield: 'tower', weapon: 'sword', legs: 0x7c8186 }), 0),
  archers: () =>
    make(
      footman({ helmet: 'cap', body: TEAM, bodyTeam: 0.75, shield: 'none', weapon: 'bow', legs: 0x6d6250 }),
      2,
    ),
  crossbows: () =>
    make(
      footman({
        helmet: 'kettle',
        body: TEAM,
        bodyTeam: 0.75,
        shield: 'none',
        weapon: 'crossbow',
        legs: 0x4e463b,
      }),
      2,
    ),
  horsemen: () =>
    make(
      rider(
        { helmet: 'cap', body: CLOTH, shield: 'small', weapon: 'spear', legs: 0x6d6250 },
        0x6a4529,
        false,
      ),
      1,
      true,
    ),
  cataphracts: () =>
    make(
      rider(
        { helmet: 'crest', body: 0xa9afb4, shield: 'none', weapon: 'lance', legs: 0x7c8186 },
        0x3b2c22,
        true,
      ),
      1,
      true,
    ),
  general: () =>
    make(
      rider(
        { helmet: 'crest', body: BRONZE, shield: 'small', weapon: 'sword', legs: 0x7a5632, cape: true },
        0xd9d2c4,
        false,
      ),
      0,
      true,
    ),
  catapults: () => make(catapult(), 3),
  scout: () =>
    make(
      footman({ helmet: 'cap', body: 0x6c7a4c, shield: 'none', weapon: 'staff', legs: 0x5e5140, cape: true }),
      1,
    ),
  settler: () => make(cart(), 3, true),
};
const models = new Map<string, Model>();
function model(id: string): Model {
  let m = models.get(id);
  if (!m) models.set(id, (m = FACTORY[id]()));
  return m;
}

const HEAD = /* glsl */ `
#include <common>
attribute vec4 aAnim;
attribute vec2 aExtra;
attribute vec3 aTint;
attribute float aPart;
attribute vec3 aPivot;
attribute float aTeam;
vec3 figRx(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
vec3 figRz(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }
float figAngle() {
  float sw = sin(aAnim.x) * aAnim.y;
  if (aPart < 0.5) return 0.0;
  if (aPart < 1.5) return sw * 0.62;
  if (aPart < 2.5) return -sw * 0.62;
  if (aPart < 3.5) {
    float t = aAnim.z;
    #if STYLE == 0
      return mix(0.75 + sw * 0.2, 0.0, aExtra.x) - 1.5 * smoothstep(0.0, 0.3, t) * (1.0 - smoothstep(0.3, 0.5, t)) + 0.7 * smoothstep(0.35, 0.5, t) * (1.0 - smoothstep(0.55, 1.0, t));
    #elif STYLE == 1
      return mix(-1.42, -0.04, aExtra.x);
    #elif STYLE == 2
      return mix(0.8, -0.42, aExtra.x) + 0.25 * (1.0 - smoothstep(0.0, 0.5, t));
    #else
      return 1.45 * smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.25, 1.0, t));
    #endif
  }
  if (aPart < 4.5) return -sw * 0.12;
  if (aPart < 5.5 || (aPart > 7.5 && aPart < 8.5)) return sw * 0.75;
  if (aPart < 7.5) return -sw * 0.75;
  return 0.0;
}
vec3 figPose(vec3 p, float w) {
  float a = figAngle();
  if (a != 0.0) p = aPivot * w + figRx(p - aPivot * w, a);
  #if STYLE == 1
    if (aPart > 2.5 && aPart < 3.5) p.z += w * 0.65 * sin(3.14159 * clamp(aAnim.z * 1.6, 0.0, 1.0)) * aExtra.x;
  #endif
  p.y += w * abs(sin(aAnim.x)) * aAnim.y * BOB;
  float d = aAnim.w * aAnim.w;
  if (d > 0.0) {
    #if STYLE == 3
      p.y *= mix(1.0, 0.45, d);
    #elif defined(MOUNTED)
      p = figRz(p, d * 1.45 * sign(aExtra.y)); p.y += w * d * 0.3;
    #else
      p = figRx(p, d * 1.5 * sign(aExtra.y)); p.y += w * d * 0.14;
    #endif
  }
  return p;
}`;

function patch(mat: THREE.Material, m: Model, color: boolean): void {
  mat.defines = {
    ...(mat.defines ?? {}),
    STYLE: m.style,
    BOB: m.mounted ? '0.13' : '0.05',
    ...(m.mounted ? { MOUNTED: '' } : {}),
  };
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', HEAD)
      .replace('#include <begin_vertex>', 'vec3 transformed = figPose(position, 1.0);');
    if (color)
      sh.vertexShader = sh.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = figPose(normal, 0.0);')
        .replace(
          '#include <color_vertex>',
          '#include <color_vertex>\nvColor.rgb = mix(vColor.rgb, aTint, aTeam) * (0.9 + 0.2 * abs(aExtra.y)) * (1.0 - 0.35 * aAnim.w);',
        );
  };
  mat.customProgramCacheKey = () => `fig${m.style}${m.mounted}${color}`;
}

const tmpColor = new THREE.Color();

/** All living and fallen men of one unit type, drawn in a single call and animated on the GPU. */
export class FigureBatch {
  readonly mesh: THREE.InstancedMesh;
  private readonly anim: THREE.InstancedBufferAttribute;
  private readonly extra: THREE.InstancedBufferAttribute;
  private readonly tints: THREE.InstancedBufferAttribute;

  constructor(
    id: string,
    readonly capacity: number,
  ) {
    const m = model(id),
      geo = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(m.geo.attributes))
      geo.setAttribute(k, (a as THREE.BufferAttribute).clone());
    const inst = (n: number, usage: THREE.Usage): THREE.InstancedBufferAttribute =>
      new THREE.InstancedBufferAttribute(new Float32Array(capacity * n), n).setUsage(
        usage,
      ) as THREE.InstancedBufferAttribute;
    this.anim = inst(4, THREE.DynamicDrawUsage);
    this.extra = inst(2, THREE.DynamicDrawUsage);
    this.tints = inst(3, THREE.StaticDrawUsage);
    geo.setAttribute('aAnim', this.anim);
    geo.setAttribute('aExtra', this.extra);
    geo.setAttribute('aTint', this.tints);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    patch(mat, m, true);
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    patch(depth, m, false);
    this.mesh.customDepthMaterial = depth;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    const e = this.mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < capacity; i++) e[i * 16 + 15] = 1;
  }
  set(
    i: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    scale: number,
    phase: number,
    move: number,
    atk: number,
    dead: number,
    ready: number,
    rand: number,
  ): void {
    const e = this.mesh.instanceMatrix.array as Float32Array,
      o = i * 16,
      c = Math.cos(yaw) * scale,
      s = Math.sin(yaw) * scale;
    e[o] = c;
    e[o + 2] = -s;
    e[o + 5] = scale;
    e[o + 8] = s;
    e[o + 10] = c;
    e[o + 12] = x;
    e[o + 13] = y;
    e[o + 14] = z;
    const a = this.anim.array as Float32Array,
      k = i * 4;
    a[k] = phase;
    a[k + 1] = move;
    a[k + 2] = atk;
    a[k + 3] = dead;
    const q = this.extra.array as Float32Array;
    q[i * 2] = ready;
    q[i * 2 + 1] = rand;
  }
  hide(i: number): void {
    const e = this.mesh.instanceMatrix.array as Float32Array,
      o = i * 16;
    e[o] = e[o + 2] = e[o + 5] = e[o + 8] = e[o + 10] = 0;
  }
  tint(i: number, hex: number): void {
    tmpColor.setHex(hex);
    this.tints.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
    this.tints.needsUpdate = true;
  }
  commit(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.anim.needsUpdate = true;
    this.extra.needsUpdate = true;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.customDepthMaterial?.dispose();
    this.mesh.dispose();
  }
}
