import * as THREE from 'three';
import { UNITS } from '../data/units';
import { FigureBatch } from './figures';

/** Pictures already drawn, by regiment and colour. They are plain image data and hold no GPU memory. */
const drawn = new Map<string, string>();
const SIZE = 144;

/** [height of the middle of the picture, half its height], in metres. */
const FRAME: Record<string, [number, number]> = {
  foot: [1.1, 1.2],
  mounted: [1.45, 1.65],
  engine: [1.2, 2.35],
};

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
    const cls = UNITS[type].cls;
    const [y, half] = FRAME[cls === 'cavalry' ? 'mounted' : cls === 'siege' ? 'engine' : 'foot'];
    const c = this.camera;
    c.left = c.bottom = -half;
    c.right = c.top = half;
    c.near = 0.1;
    c.far = 40;
    c.position.set(-7, y + 3, 10);
    c.lookAt(0, y, 0);
    c.updateProjectionMatrix();
    const b = new FigureBatch(type, 1);
    // Spears stand upright at rest; every other weapon shows better raised.
    const ready = ['spear', 'cavalry'].includes(cls) && type !== 'general' ? 0 : 1;
    b.set(0, 0, 0, 0, 0, 1, 0, 0, 0, 0, ready, 0.8);
    b.tint(0, color);
    b.commit();
    this.scene.add(b.mesh);
    try {
      this.renderer.render(this.scene, c);
      return this.renderer.domElement.toDataURL();
    } finally {
      this.scene.remove(b.mesh);
      b.dispose();
    }
  }
}
