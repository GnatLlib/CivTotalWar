import * as THREE from 'three';
import { clamp } from '../core/noise';

export interface RigLimits {
  minDist: number;
  maxDist: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  nearPitch: number;
  farPitch: number;
}

/** Orbiting strategy camera: WASD/arrows pan, Q/E or middle-drag turn, wheel zooms toward the cursor. */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  readonly target = new THREE.Vector3();
  dist: number;
  yaw = 0;
  private wantDist: number;
  private readonly want = new THREE.Vector3();
  private wantYaw = 0;
  private readonly keys = new Set<string>();
  private spin: { x: number; yaw: number } | null = null;
  enabled = true;
  private readonly off: (() => void)[] = [];

  constructor(
    el: HTMLElement,
    readonly lim: RigLimits,
    dist: number,
    private readonly height: (x: number, z: number) => number,
    fov = 42,
  ) {
    this.camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 2000);
    this.dist = this.wantDist = dist;
    const on = <K extends keyof WindowEventMap>(
      t: EventTarget,
      k: K,
      f: (e: WindowEventMap[K]) => void,
      o?: AddEventListenerOptions,
    ): void => {
      t.addEventListener(k, f as EventListener, o);
      this.off.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    on(window, 'keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).tagName === 'INPUT') return;
      this.keys.add(e.code);
    });
    on(window, 'keyup', (e) => this.keys.delete(e.code));
    on(window, 'blur', () => this.keys.clear());
    on(
      el,
      'wheel',
      (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        const k = Math.exp(clamp(e.deltaY, -160, 160) * 0.0016),
          nd = clamp(this.wantDist * k, lim.minDist, lim.maxDist);
        if (nd < this.wantDist) {
          const p = this.ground(e.clientX, e.clientY);
          if (p) this.want.lerp(p, 1 - nd / this.wantDist);
        }
        this.wantDist = nd;
      },
      { passive: false },
    );
    on(el, 'pointerdown', (e) => {
      if (e.button === 1) {
        e.preventDefault();
        this.spin = { x: e.clientX, yaw: this.wantYaw };
      }
    });
    on(window, 'pointermove', (e) => {
      if (this.spin) this.wantYaw = this.spin.yaw + (e.clientX - this.spin.x) * 0.006;
    });
    on(window, 'pointerup', (e) => {
      if (e.button === 1) this.spin = null;
    });
  }
  ray(cx: number, cy: number): THREE.Ray {
    const r = new THREE.Raycaster();
    r.setFromCamera(
      new THREE.Vector2((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1),
      this.camera,
    );
    return r.ray;
  }
  private ground(cx: number, cy: number): THREE.Vector3 | null {
    const r = this.ray(cx, cy);
    return r.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.target.y), new THREE.Vector3());
  }
  jump(x: number, z: number, dist?: number, yaw?: number): void {
    this.look(x, z, dist, yaw);
    this.target.copy(this.want);
    this.dist = this.wantDist;
    this.yaw = this.wantYaw;
    this.place();
  }
  look(x: number, z: number, dist?: number, yaw?: number): void {
    this.want.set(x, 0, z);
    if (dist) this.wantDist = dist;
    if (yaw !== undefined) this.wantYaw = yaw;
  }
  update(dt: number): void {
    if (this.enabled) {
      const k = (...c: string[]): number => (c.some((x) => this.keys.has(x)) ? 1 : 0);
      const px = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'),
        pz = k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp');
      const v = this.wantDist * 0.95 * dt * (k('ShiftLeft', 'ShiftRight') ? 2 : 1);
      const c = Math.cos(this.yaw),
        s = Math.sin(this.yaw);
      this.want.x += (px * c + pz * s) * v;
      this.want.z += (-px * s + pz * c) * v;
      this.wantYaw += (k('KeyQ') - k('KeyE')) * dt * 1.7;
    }
    const l = this.lim;
    this.want.x = clamp(this.want.x, l.minX, l.maxX);
    this.want.z = clamp(this.want.z, l.minZ, l.maxZ);
    const a = 1 - Math.exp(-dt * 11);
    this.want.y = this.height(this.want.x, this.want.z);
    this.target.lerp(this.want, a);
    this.dist += (this.wantDist - this.dist) * a;
    this.yaw += (this.wantYaw - this.yaw) * a;
    this.place();
  }
  private place(): void {
    const l = this.lim,
      t = clamp((this.dist - l.minDist) / (l.maxDist - l.minDist), 0, 1);
    const pitch = l.nearPitch + (l.farPitch - l.nearPitch) * Math.sqrt(t),
      h = Math.cos(pitch) * this.dist;
    const cam = this.camera;
    cam.position.set(
      this.target.x + Math.sin(this.yaw) * h,
      this.target.y + Math.sin(pitch) * this.dist,
      this.target.z + Math.cos(this.yaw) * h,
    );
    const floor = this.height(cam.position.x, cam.position.z) + this.lim.minDist * 0.12;
    if (cam.position.y < floor) cam.position.y = floor;
    cam.lookAt(this.target.x, this.target.y + this.lim.minDist * 0.08, this.target.z);
    cam.updateMatrixWorld();
  }
  resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  dispose(): void {
    for (const f of this.off) f();
  }
}
