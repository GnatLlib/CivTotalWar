import * as THREE from 'three';
import type { Look } from '../data/looks';
import { UNITS } from '../data/units';
import { FigureBatch } from './figures';

/** Pictures already drawn, by regiment and colour. They are plain image data and hold no GPU memory. */
const drawn = new Map<string, string>();
const SIZE = 144;

interface Pose {
  /** Height of the middle of the picture, and half its height, in metres. */
  y: number;
  half: number;
  /** How far in front of the figure's feet the middle lies. */
  z?: number;
  /** How far the weapon is levelled: 0 at rest, 1 in a fight. */
  ready: number;
}
const FOOT: Pose = { y: 1.1, half: 1.2, ready: 1 },
  RIDER: Pose = { y: 1.45, half: 1.65, ready: 1 },
  // Half lowered, so that the blade does not hide the face.
  SWORD: Pose = { ...FOOT, ready: 0.4 },
  // Leaning, and seen from further off, so that the point is in the picture.
  SPEAR: Pose = { y: 1.45, half: 1.55, z: 0.25, ready: 0.25 },
  GREAT: Pose = { y: 1.3, half: 1.4, z: 0.15, ready: 0.45 },
  PIKE: Pose = { y: 1.55, half: 1.75, z: 0.95, ready: 0.42 },
  ENGINE: Pose = { y: 1.2, half: 2.35, ready: 1 };
const MOUNTS: Record<NonNullable<Look['mount']>, Pose> = {
  horse: RIDER,
  camel: { y: 1.65, half: 1.85, z: 0.2, ready: 1 },
  elephant: { y: 2.45, half: 2.75, z: 0.3, ready: 1 },
  chariot: { y: 1.35, half: 2.1, z: 0.1, ready: 1 },
};
const ENGINES: Record<NonNullable<Look['engine']>, Pose> = {
  catapult: ENGINE,
  ballista: { y: 1.15, half: 2.1, ready: 1 },
  scorpion: { y: 0.95, half: 1.55, z: -0.3, ready: 1 },
  trebuchet: { y: 2.3, half: 3.1, ready: 1 },
  firepot: { y: 1.1, half: 2.2, z: 0.1, ready: 1 },
};
function poseOf(type: string): Pose {
  const d = Object.hasOwn(UNITS, type) ? UNITS[type] : undefined,
    l = d?.look;
  if (l?.engine) return ENGINES[l.engine] ?? ENGINE;
  if (!l) {
    if (type === 'pikemen') return PIKE;
    if (d?.cls === 'siege') return ENGINE;
    const p = d?.cls === 'cavalry' ? RIDER : FOOT;
    // Spears stand upright at rest; every other weapon shows better raised.
    return d && ['spear', 'cavalry'].includes(d.cls) && type !== 'general' ? { ...p, ready: 0 } : p;
  }
  const long = ['spear', 'pike', 'lance', 'staff'].includes(l.weapon);
  if (l.mount) {
    const p = MOUNTS[l.mount] ?? RIDER;
    return long ? { ...p, y: p.y + 0.15, half: p.half + 0.15, ready: 0.3 } : p;
  }
  if (l.weapon === 'pike') return PIKE;
  if (long) return SPEAR;
  if (['falx', 'greataxe', 'longsword'].includes(l.weapon)) return GREAT;
  return ['bow', 'crossbow', 'javelin', 'sling'].includes(l.weapon) ? FOOT : SWORD;
}

/**
 * Draws still pictures of the soldier figures, one at a time between frames so the page never stalls. It has
 * a small WebGL context of its own, made when the first picture is needed and released by `dispose`.
 */
export class PortraitStudio {
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera();
  private queue: { type: string; color: number; done: (url: string) => void }[] = [];
  private timer = 0;
  private broken = false;
  /** One figure for each shader in use, which keeps it alive. */
  private readonly shaders = new Map<string, FigureBatch>();

  constructor() {
    this.scene.add(new THREE.HemisphereLight(0xdfeaf2, 0x8a8068, 2.3));
    const sun = new THREE.DirectionalLight(0xfff2d8, 2.6);
    sun.position.set(-2, 4, 5);
    this.scene.add(sun);
  }

  /** Calls `done` with an image address, at once if the picture exists. Never calls it if WebGL is missing. */
  request(type: string, color: number, done: (url: string) => void): void {
    const url = drawn.get(`${type}:${color}`);
    if (url) done(url);
    else if (!this.broken) {
      this.queue.push({ type, color, done });
      this.timer ||= window.setTimeout(() => this.next(), 30);
    }
  }
  /** Forget pictures that are still waiting. */
  cancel(): void {
    this.queue = [];
  }
  dispose(): void {
    this.cancel();
    this.broken = true;
    window.clearTimeout(this.timer);
    for (const b of this.shaders.values()) b.dispose();
    this.shaders.clear();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = null;
  }

  private next(): void {
    this.timer = 0;
    const job = this.queue.shift();
    if (!job) return;
    try {
      const url = this.draw(job.type, job.color);
      drawn.set(`${job.type}:${job.color}`, url);
      job.done(url);
    } catch {
      this.dispose();
      return;
    }
    if (this.queue.length) this.timer = window.setTimeout(() => this.next(), 0);
  }
  private draw(type: string, color: number): string {
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
      this.renderer.setSize(SIZE, SIZE, false);
    }
    const { y, half, z = 0, ready } = poseOf(type);
    const c = this.camera;
    c.left = c.bottom = -half;
    c.right = c.top = half;
    c.near = 0.1;
    c.far = 40;
    c.position.set(-7, y + 3, 10 + z);
    c.lookAt(0, y, z);
    c.updateProjectionMatrix();
    const b = new FigureBatch(type, 1);
    b.set(0, 0, 0, 0, 0, 1, 0, 0, 0, 0, ready, 0.8);
    b.tint(0, color);
    b.commit();
    this.scene.add(b.mesh);
    try {
      this.renderer.render(this.scene, c);
      return this.renderer.domElement.toDataURL();
    } finally {
      this.scene.remove(b.mesh);
      // Three.js throws a shader away with its last user, and compiling one takes longer than drawing.
      if (this.shaders.has(b.program)) b.dispose();
      else this.shaders.set(b.program, b);
    }
  }
}
