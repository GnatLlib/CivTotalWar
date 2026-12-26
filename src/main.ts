import '@fontsource/marcellus/latin-400.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import './styles/index.css';
import * as THREE from 'three';
import { audio } from './audio';
import { BattleScreen } from './battle/screen';
import type { BattleOutcome, BattleSetup } from './battle/types';
import { newGame } from './campaign/newgame';
import { CampaignScreen } from './campaign/screen';
import type { GameState } from './campaign/types';
import { howToPlay, mainMenu, quickSetup } from './ui/menu';
import { BattleSim } from './battle/sim';
import { BattleAI } from './battle/ai';
import { BattleView } from './battle/view';

const canvas = document.getElementById('gl') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

interface Screen {
  scene: THREE.Scene;
  camera: THREE.Camera;
  update(dt: number): void;
  resize(w: number, h: number): void;
  dispose(): void;
}

/** A battle that plays itself behind the main menu. */
class Backdrop implements Screen {
  private readonly sim: BattleSim;
  private readonly view: BattleView;
  private readonly ais: BattleAI[] = [];
  private acc = 0;
  private next = 0;
  private t = 0;
  constructor() {
    this.sim = new BattleSim({
      ...quickSetup({ era: 'classical', place: 'hills', odds: 'even', civ: 'macedon', foe: 'persia' }),
      player: -1,
      seed: 4242,
    });
    this.view = new BattleView(this.sim, document.createElement('div'), 0);
    this.view.rig.enabled = false;
    // Open on lines about to meet rather than on an empty hillside.
    for (const u of this.sim.units) this.sim.teleport(u, u.x, u.z - Math.sign(u.z) * 46, u.face);
    this.ais.push(new BattleAI(this.sim, 0), new BattleAI(this.sim, 1));
    this.sim.start();
    while (this.sim.time < 5) this.tick();
    this.aim(true);
  }
  get scene(): THREE.Scene {
    return this.view.scene;
  }
  get camera(): THREE.Camera {
    return this.view.rig.camera;
  }
  private tick(): void {
    if (this.sim.time >= this.next) {
      this.next = this.sim.time + 1;
      for (const a of this.ais) a.update();
    }
    this.sim.step();
    this.sim.events.length = 0;
  }
  private aim(jump: boolean): void {
    const live = this.sim.units.filter((u) => u.state === 'ready' && u.def.cls !== 'siege');
    if (!live.length) return;
    const yaw = 0.75 + this.t * 0.012,
      x = live.reduce((n, u) => n + u.cx, 0) / live.length,
      z = live.reduce((n, u) => n + u.cz, 0) / live.length;
    // Keep the fighting right of the menu.
    const args = [x - Math.cos(yaw) * 14, z + Math.sin(yaw) * 14, 52, yaw] as const;
    if (jump) this.view.rig.jump(...args);
    else this.view.rig.look(...args);
  }
  update(dt: number): void {
    this.acc = Math.min(this.acc + dt, 0.2);
    while (this.acc >= 0.05) {
      this.acc -= 0.05;
      this.tick();
    }
    this.t += dt;
    this.aim(false);
    this.view.render(this.acc / 0.05, dt, dt);
  }
  resize(w: number, h: number): void {
    this.view.rig.resize(w, h);
  }
  dispose(): void {
    this.view.dispose();
  }
}

let screen: Screen | null = null;
let campaign: CampaignScreen | null = null;
let closeMenu: (() => void) | null = null;

function show(s: Screen): void {
  screen = s;
  s.resize(window.innerWidth, window.innerHeight);
  audio.scene(s instanceof BattleScreen ? 'battle' : s === campaign ? 'campaign' : 'menu');
}
function clear(): void {
  closeMenu?.();
  closeMenu = null;
  if (screen && screen !== campaign) screen.dispose();
  campaign?.dispose();
  campaign = null;
  screen = null;
}
function openMenu(): void {
  clear();
  show(new Backdrop());
  closeMenu = mainMenu({
    start: (o) => openCampaign(newGame(o)),
    resume: openCampaign,
    quick: (b) => {
      clear();
      const bs = new BattleScreen(b, canvas, () => openMenu());
      show(bs);
    },
  });
}
function openCampaign(s: GameState): void {
  clear();
  campaign = new CampaignScreen(s, canvas, {
    quit: openMenu,
    restart: openCampaign,
    help: howToPlay,
    battle: (setup: BattleSetup) =>
      new Promise<BattleOutcome>((res) => {
        const map = campaign!;
        const b: BattleScreen = new BattleScreen(setup, canvas, (o) => {
          b.dispose();
          show(map);
          res(o);
        });
        show(b);
      }),
  });
  show(campaign);
}

/** Render scale; drops automatically when the GPU cannot keep up. */
let scale = Math.min(window.devicePixelRatio, 1.5);
let slow = 0,
  seen = 0;
function adapt(ms: number): void {
  // Very long gaps mean the tab was hidden or throttled, not that drawing is slow.
  if (ms > 200) return;
  seen++;
  if (ms > 24) slow++;
  if (seen < 90) return;
  if (slow > 45 && scale > 0.8) {
    scale = Math.max(0.8, scale - 0.2);
    resize();
  }
  seen = slow = 0;
}
function resize(): void {
  renderer.setPixelRatio(scale);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  screen?.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
// Touch counts as a gesture only when the finger lifts.
for (const e of ['pointerdown', 'pointerup', 'keydown'])
  window.addEventListener(e, () => audio.unlock(), true);
resize();

let last = performance.now();
renderer.setAnimationLoop((now: number) => {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  adapt(now - last);
  last = now;
  if (!screen) return;
  screen.update(dt);
  // update() may have switched screens
  if (screen) renderer.render(screen.scene, screen.camera);
});
openMenu();

if (import.meta.env.DEV)
  Object.assign(window, {
    hexarch: {
      get screen() {
        return screen;
      },
      get campaign() {
        return campaign;
      },
      renderer,
      audio,
      openCampaign,
      newGame,
      quickSetup,
      BattleScreen,
      show,
      clear,
      canvas,
    },
  });
