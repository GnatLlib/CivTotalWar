import * as THREE from 'three';
import { model, type Model } from './models';

// Animated parts: 1/2 legs, 3 weapon arm, 4 shield arm, 5-8 legs of a beast, 10 weapon turned in the hand,
// 11 head of an elephant, 12 wheels, 13 string and bolt of an engine. Everything else keeps still.

const HEAD = /* glsl */ `
#include <common>
attribute vec4 aAnim;
attribute vec2 aExtra;
attribute vec3 aTint;
attribute float aPart;
attribute vec3 aPivot;
attribute float aTeam;
// See Gait in models.ts: bob, stride, lift, swing.
uniform vec4 uGait;
vec3 figRx(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
vec3 figRz(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }
// From the moment a shot leaves: the arm snaps forward and comes back slowly, for engines and for men.
float figLoose() { return smoothstep(0.0, 0.05, aAnim.z) * (1.0 - smoothstep(0.25, 1.0, aAnim.z)); }
float figThrow() { return 1.75 * smoothstep(0.0, 0.05, aAnim.z) * (1.0 - smoothstep(0.15, 0.75, aAnim.z)); }
float figAngle() {
  float sw = sin(aAnim.x) * aAnim.y;
  if (aPart < 0.5 || aPart > 12.5) return 0.0;
  if (aPart > 11.5) return aAnim.x * 1.5;
  if (aPart > 10.5) return sw * 0.05 - 0.5 * sin(3.14159 * clamp(aAnim.z * 1.3, 0.0, 1.0)) * aExtra.x;
  if (aPart < 1.5) return sw * 0.62;
  if (aPart < 2.5) return -sw * 0.62;
  if (aPart < 3.5 || aPart > 9.5) {
    float t = aAnim.z;
    #if STYLE == 0
      return mix(0.75 + sw * 0.2, 0.0, aExtra.x) - 1.5 * smoothstep(0.0, 0.3, t) * (1.0 - smoothstep(0.3, 0.5, t)) + 0.7 * smoothstep(0.35, 0.5, t) * (1.0 - smoothstep(0.55, 1.0, t));
    #elif STYLE == 1
      return mix(-1.42, -0.04, aExtra.x);
    #elif STYLE == 2
      return mix(0.8, -0.42, aExtra.x) + 0.25 * (1.0 - smoothstep(0.0, 0.5, t));
    #elif STYLE == 4
      return mix(0.75 + sw * 0.2, -1.95, aExtra.x) + figThrow() * aExtra.x;
    #else
      return uGait.w * figLoose();
    #endif
  }
  if (aPart < 4.5) return -sw * 0.12;
  if (aPart < 5.5 || (aPart > 7.5 && aPart < 8.5)) return sw * uGait.y;
  if (aPart < 7.5) return -sw * uGait.y;
  return 0.0;
}
vec3 figPose(vec3 p, float w) {
  float a = figAngle();
  #if STYLE == 4
    if (aPart > 9.5 && aPart < 10.5) {
      // The hand turns against the arm: upright when carried, level over the shoulder when ready.
      vec3 hand = (aPivot + vec3(0.0, 0.0, 0.46)) * w;
      p = hand + figRx(p - hand, mix(-1.4, -0.1, aExtra.x) + 0.2 * figThrow() * aExtra.x - a);
    }
  #endif
  #if STYLE == 3
    if (aPart > 12.5) p.z += w * 0.8 * figLoose();
  #endif
  if (a != 0.0) p = aPivot * w + figRx(p - aPivot * w, a);
  #if STYLE == 1
    if (aPart > 2.5 && aPart < 3.5) p.z += w * 0.65 * sin(3.14159 * clamp(aAnim.z * 1.6, 0.0, 1.0)) * aExtra.x;
  #endif
  p.y += w * abs(sin(aAnim.x)) * aAnim.y * uGait.x;
  float d = aAnim.w * aAnim.w;
  if (d > 0.0) {
    #if STYLE == 3
      p.y *= mix(1.0, 0.45, d);
    #elif defined(MOUNTED)
      p = figRz(p, d * 1.45 * sign(aExtra.y)); p.y += w * d * uGait.z;
    #else
      p = figRx(p, d * 1.5 * sign(aExtra.y)); p.y += w * d * uGait.z;
    #endif
  }
  return p;
}`;

/** Models with the same answer share a shader. */
const programOf = (m: Model): string => `${m.style}${m.gait.rolls}`;

function patch(mat: THREE.Material, m: Model, color: boolean): void {
  const g = m.gait;
  mat.defines = {
    ...(mat.defines ?? {}),
    STYLE: m.style,
    ...(g.rolls ? { MOUNTED: '' } : {}),
  };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGait = { value: new THREE.Vector4(g.bob, g.stride, g.lift, g.swing) };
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
  mat.customProgramCacheKey = () => `fig${programOf(m)}${color}`;
}

const tmpColor = new THREE.Color();

/** All living and fallen men of one unit type, drawn in a single call and animated on the GPU. */
export class FigureBatch {
  readonly mesh: THREE.InstancedMesh;
  /** Which shader it needs. */
  readonly program: string;
  private readonly anim: THREE.InstancedBufferAttribute;
  private readonly extra: THREE.InstancedBufferAttribute;
  private readonly tints: THREE.InstancedBufferAttribute;

  constructor(
    id: string,
    readonly capacity: number,
  ) {
    const m = model(id),
      geo = new THREE.BufferGeometry();
    this.program = programOf(m);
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
