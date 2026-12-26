import * as THREE from 'three';
import { audio } from '../audio';
import { clamp } from '../core/noise';
import type { Banner, Gear } from '../data/gear';
import { TRAITS } from '../data/traits';
import { clearTips, h, hex, tooltip } from '../ui/dom';
import { effects, iconOf } from '../ui/gear-facts';
import { icon, unitIcon } from '../ui/icons';
import { BattleAI } from './ai';
import { FIELD_D, FIELD_W } from './field';
import { extraGirth, fightsHand, footprint, headcount, isElephant } from './kinds';
import { ALIVE, angleTo, BattleSim, DT, HOME, type BUnit, type Formation } from './sim';
import { unseen } from './stealth';
import { amok } from './traits';
import type { BattleOutcome, BattleSetup } from './types';
import { BattleView } from './view';

const MINE = 0x8ff0c0,
  HOVER_FOE = 0xff6b57,
  GHOST = 0xf2d16b;
/** A struck-out eye, for regiments the enemy cannot see. */
const HIDDEN_ICON =
  '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6C7 6 3.500 9.500 2 12c1.500 2.500 5 6 10 6s8.500-3.500 10-6c-1.500-2.500-5-6-10-6zm0 9.500a3.500 3.500 0 1 1 0-7 3.500 3.500 0 0 1 0 7z" fill="currentColor"/><path d="M4 21 20 3" stroke="currentColor" stroke-width="2.600"/></svg>';

interface Card {
  el: HTMLElement;
  men: HTMLElement;
  bar: HTMLElement;
  ammo: HTMLElement | null;
  state: HTMLElement;
}

const carried = (u: BUnit): (Gear | Banner)[] => [...u.gear, ...(u.banner ? [u.banner] : [])];

const traitsOf = (u: BUnit): { name: string; desc: string }[] => (u.def.traits ?? []).map((t) => TRAITS[t]);

/** A live battle: runs the simulation, takes player orders and draws the HUD. */
export class BattleScreen {
  readonly sim: BattleSim;
  readonly view: BattleView;
  private readonly ais: BattleAI[];
  private readonly me: 0 | 1;
  private readonly root: HTMLElement;
  private readonly selected = new Set<number>();
  private readonly groups = new Map<number, number[]>();
  private readonly cards = new Map<number, Card>();
  private readonly banners = new Map<number, HTMLElement>();
  private paused = false;
  private speed = 1;
  private acc = 0;
  private nextAi = 0;
  private hud = 0;
  private hover = -1;
  private hoverWall = -1;
  private left: { x: number; y: number } | null = null;
  private right: {
    x: number;
    y: number;
    g: THREE.Vector3;
    now: THREE.Vector3 | null;
    unit: number;
    wall: number;
  } | null = null;
  private lastRight = { t: 0, x: 0, y: 0 };
  private readonly boxEl = h('div.selbox');
  private readonly map = h('canvas.minimap', { width: 210, height: 160 });
  private readonly power = h('i');
  private readonly clock = h('span.num');
  private readonly msgs = h('div.battle-log', { role: 'status' });
  private readonly info = h('div.unit-info.panel');
  private readonly orders = h('div.orders');
  private readonly speedBtns = h('div.speed');
  private readonly deployBar = h('div.deploybar.panel');
  private readonly bannerLayer = h('div.banners');
  private readonly off: (() => void)[] = [];
  private ended = false;
  private lost = false;

  constructor(
    setup: BattleSetup,
    private readonly canvas: HTMLElement,
    private readonly done: (o: BattleOutcome) => void,
  ) {
    this.sim = new BattleSim(setup);
    this.me = setup.player === 1 ? 1 : 0;
    this.view = new BattleView(this.sim, canvas, this.me);
    this.ais =
      setup.player === -1
        ? [new BattleAI(this.sim, 0), new BattleAI(this.sim, 1)]
        : [new BattleAI(this.sim, (1 - this.me) as 0 | 1)];
    this.root = h('div.battle-ui');
    document.getElementById('ui')!.append(this.root);
    this.buildHud();
    this.bind();
    if (setup.player === -1) this.begin();
  }
  get scene(): THREE.Scene {
    return this.view.scene;
  }
  get camera(): THREE.Camera {
    return this.view.rig.camera;
  }

  private mine(): BUnit[] {
    return this.sim.units.filter((u) => u.side === this.me);
  }
  private unseen(id: number): boolean {
    return unseen(this.sim, this.sim.units[id]);
  }
  private sel(): BUnit[] {
    return [...this.selected].map((i) => this.sim.units[i]).filter((u) => u.state === 'ready');
  }

  // ---------- HUD ----------

  private buildHud(): void {
    const s = this.sim.setup,
      a = s.sides[this.me],
      b = s.sides[1 - this.me];
    const bar = h('div.powerbar', { style: `--a:${hex(a.color)};--b:${hex(b.color)}` }, this.power);
    tooltip(bar, () => 'Balance of power: your troops still fighting against the enemies in sight');
    this.root.append(
      this.bannerLayer,
      h(
        'header.battle-top',
        {},
        h('div.side', {}, h('b', { style: `--c:${hex(a.color)}` }, a.name), this.clockWrap()),
        h('div.mid', {}, h('h1', {}, s.title), bar),
        h('div.side.r', {}, this.speedBtns, h('b', { style: `--c:${hex(b.color)}` }, b.name)),
      ),
      this.msgs,
      this.boxEl,
      h(
        'footer.battle-bottom',
        {},
        h('div.map-wrap.panel', {}, this.map),
        h('div.command', {}, this.info, this.orders, h('div.cards')),
      ),
    );
    const bt = (ic: string, label: string, f: () => void, on: () => boolean): HTMLElement => {
      const e = h('button.sq', {
        onclick: () => {
          f();
          audio.play('click');
          this.refreshSpeed();
        },
        'aria-label': label,
        html: icon(ic),
      });
      e.dataset.on = '';
      (e as unknown as { on: () => boolean }).on = on;
      return tooltip(e, () => label);
    };
    this.speedBtns.append(
      bt(
        'pause',
        'Pause (Space). You can still give orders.',
        () => {
          this.paused = !this.paused;
        },
        () => this.paused,
      ),
      bt(
        'play',
        'Normal speed',
        () => {
          this.paused = false;
          this.speed = 1;
        },
        () => !this.paused && this.speed === 1,
      ),
      bt(
        'fast',
        'Triple speed (+ and - keys)',
        () => {
          this.paused = false;
          this.speed = 3;
        },
        () => !this.paused && this.speed > 1,
      ),
    );
    const cards = this.root.querySelector('.cards')!;
    for (const u of this.mine()) {
      const men = h('span.num.men'),
        barEl = h('i'),
        ammo = u.def.range ? h('em') : null,
        state = h('span.state');
      const el = h(
        'button.ucard',
        {
          onclick: (e: MouseEvent) => {
            this.pickUnit(u.id, e.ctrlKey || e.shiftKey);
          },
          ondblclick: () => this.view.rig.look(u.cx, u.cz, 55),
          'aria-label': u.name,
          style: `--c:${hex(a.color)}`,
        },
        h('span.glyph', { html: unitIcon(u.def.id) }),
        men,
        h('span.bar', {}, barEl),
        ammo && h('span.bar.ammo', {}, ammo),
        state,
      );
      tooltip(el, () => [
        h('b', {}, u.name),
        h('div', {}, u.def.desc),
        ...traitsOf(u).map((t) => h('div', {}, h('b', {}, `${t.name}: `), t.desc)),
        ...carried(u).map((g) =>
          h(
            'div',
            {},
            h('b', {}, `${g.name}: `),
            effects(g)
              .map((e) => e.text)
              .join(', '),
          ),
        ),
      ]);
      cards.append(el);
      this.cards.set(u.id, { el, men, bar: barEl, ammo, state });
    }
    for (const u of this.sim.units) {
      const el = h('button.banner', {
        style: `--c:${hex(s.sides[u.side].color)}`,
        html: `<span class="veil">${HIDDEN_ICON}</span>${unitIcon(u.def.id)}${u.banner ? `<span class="flag">${icon('flag')}</span>` : ''}<i></i>`,
        'aria-label': u.banner ? `${u.name}, ${u.banner.name}` : u.name,
      });
      el.classList.toggle('foe', u.side !== this.me);
      el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (e.button === 0 && u.side === this.me) this.pickUnit(u.id, e.ctrlKey || e.shiftKey);
        if (e.button === 2 && u.side !== this.me) this.attack(u);
      });
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      this.bannerLayer.append(el);
      this.banners.set(u.id, el);
    }
    this.deployBar.append(
      h(
        'div',
        {},
        h('b', {}, 'Deploy your army'),
        h(
          'p',
          {},
          'Select regiments and right-click to place them. Hold and drag the right button to draw a battle line. Regiments placed in woods start hidden.',
        ),
      ),
      h('button.primary', { onclick: () => this.begin() }, 'Start battle'),
    );
    this.root.append(this.deployBar);
    this.refreshSpeed();
    this.refresh();
  }
  private clockWrap(): HTMLElement {
    return h('span.clock', {}, this.clock);
  }
  private refreshSpeed(): void {
    for (const e of this.speedBtns.children)
      e.classList.toggle('on', (e as unknown as { on: () => boolean }).on());
    this.root.classList.toggle('paused', this.paused && this.sim.phase === 'fight');
  }
  private begin(): void {
    if (this.sim.phase !== 'deploy') return;
    this.sim.start();
    this.deployBar.remove();
    audio.play('horn');
    this.say('The battle begins.');
  }
  private say(t: string, cls = ''): void {
    const e = h('p', { class: cls }, t);
    this.msgs.append(e);
    while (this.msgs.children.length > 5) this.msgs.firstChild!.remove();
    setTimeout(() => e.remove(), 7000);
  }

  private pickUnit(id: number, add = false): void {
    if (!add) this.selected.clear();
    if (add && this.selected.has(id)) this.selected.delete(id);
    else if (this.sim.units[id].state !== 'gone') this.selected.add(id);
    audio.play('click');
    this.refresh();
  }

  private refreshOrders(): void {
    const us = this.sel();
    const key =
      us
        .map((u) => `${u.id}${u.run ? 'r' : ''}${u.guard ? 'g' : ''}${u.fireAtWill ? 'f' : ''}${u.formation}`)
        .join() + this.rallyLabel();
    if (this.orders.dataset.key === key) return;
    this.orders.dataset.key = key;
    clearTips();
    this.orders.replaceChildren();
    if (!us.length) {
      this.orders.append(
        h(
          'p.hint',
          {},
          this.sim.phase === 'deploy'
            ? 'Click a regiment, or drag a box around several.'
            : 'No regiment selected.',
        ),
      );
      return;
    }
    const b = (ic: string, name: string, k: string, tipText: string, on: boolean, f: () => void): void => {
      const e = h('button.order', {
        onclick: () => {
          f();
          audio.play('click');
          this.refresh();
        },
        html: `${icon(ic)}<span>${name}</span><kbd>${k}</kbd>`,
      });
      e.classList.toggle('on', on);
      this.orders.append(tooltip(e, () => tipText));
    };
    const every = (p: (u: BUnit) => boolean): boolean => us.every(p);
    b('halt', 'Halt', 'H', 'Stop and re-form', false, () => this.cmd('halt'));
    b(
      'run',
      'Run',
      'R',
      'Faster, but tires the men',
      every((u) => u.run),
      () => this.cmd('run'),
    );
    b(
      'shield',
      'Hold',
      'G',
      'Keep formation and never chase',
      every((u) => u.guard),
      () => this.cmd('guard'),
    );
    if (us.some((u) => u.def.range))
      b(
        'fire',
        'Fire at will',
        'F',
        us.some((u) => u.def.range && fightsHand(u.def))
          ? 'Shoot any enemy in range. Turn it off and regiments that can also fight charge when you order an attack.'
          : 'Shoot any enemy in range. Turn it off to keep archers hidden in the woods.',
        every((u) => !u.def.range || u.fireAtWill),
        () => this.cmd('fire'),
      );
    b(
      'loose',
      'Loose',
      'L',
      'Wide spacing: fewer arrow hits, weaker in melee',
      every((u) => u.formation === 'loose'),
      () => this.form('loose'),
    );
    if (us.some((u) => u.def.cls === 'spear' || u.def.cls === 'infantry'))
      b(
        'wall',
        'Shield wall',
        'B',
        'Dense and slow: strong defence, weaker attack',
        us.some((u) => u.formation === 'wall'),
        () => this.form('wall'),
      );
    if (us.some((u) => u.def.cls === 'cavalry'))
      b(
        'wedge',
        'Wedge',
        'V',
        'Arrowhead for driving through a line',
        us.some((u) => u.formation === 'wedge'),
        () => this.form('wedge'),
      );
    if (us.some((u) => u.general))
      b('horn', this.rallyLabel(), 'T', 'Steady every regiment near the general', false, () =>
        this.cmd('rally'),
      );
  }
  private rallyLabel(): string {
    const g = this.sim.units.find((u) => u.general && u.side === this.me);
    return g && g.rallyCd > 0 ? `Rally ${Math.ceil(g.rallyCd)}` : 'Rally';
  }
  private cmd(c: 'halt' | 'run' | 'guard' | 'fire' | 'rally'): void {
    const us = this.sel();
    if (c === 'halt') us.forEach((u) => this.sim.halt(u));
    if (c === 'run') {
      const v = !us.every((u) => u.run);
      us.forEach((u) => {
        u.run = v;
      });
    }
    if (c === 'guard') {
      const v = !us.every((u) => u.guard);
      us.forEach((u) => {
        u.guard = v;
      });
    }
    if (c === 'fire') {
      const v = !us.every((u) => u.fireAtWill);
      us.forEach((u) => {
        u.fireAtWill = v;
      });
    }
    if (c === 'rally' && this.sim.rally(this.me)) {
      audio.play('horn');
      this.say('Your general rallies the troops.', 'good');
    }
  }
  private form(f: Formation): void {
    const ok = this.sel().filter((u) =>
      f === 'wall'
        ? u.def.cls === 'spear' || u.def.cls === 'infantry'
        : f === 'wedge'
          ? u.def.cls === 'cavalry'
          : true,
    );
    const v = ok.every((u) => u.formation === f) ? 'line' : f;
    ok.forEach((u) => this.sim.setFormation(u, v));
  }

  private describe(u: BUnit): string {
    if (u.state === 'gone') return 'Destroyed';
    if (u.state === 'shattered') return 'Shattered';
    if (u.state === 'routing') return 'Routing';
    if (u.melee > 0) return u.morale < 18 ? 'Wavering' : u.shock > 0 ? 'Ambushed' : 'Fighting';
    if (u.hidden) return u.moving ? 'Hidden, moving' : 'Hidden';
    if (u.shoot >= 0 || (u.order.type === 'breach' && !u.moving)) return 'Shooting';
    if (u.retreat) return 'Giving ground';
    if (u.moving)
      return u.order.type === 'attack'
        ? u.charge > 0.5
          ? 'Charging'
          : 'Advancing'
        : u.run
          ? 'Running'
          : 'Marching';
    return 'Ready';
  }
  private refresh(): void {
    for (const [id, c] of this.cards) {
      const u = this.sim.units[id];
      c.men.textContent = String(u.alive);
      c.bar.style.transform = `scaleX(${clamp(u.morale / Math.max(60, this.sim.baseMorale(u)), 0, 1)})`;
      c.bar.className = u.morale < 18 ? 'bad' : u.morale < 36 ? 'warn' : '';
      if (c.ammo) c.ammo.style.transform = `scaleX(${u.maxAmmo ? u.ammo / u.maxAmmo : 0})`;
      c.el.classList.toggle('on', this.selected.has(id));
      c.el.classList.toggle('dead', u.state === 'gone' || u.state === 'shattered');
      c.el.classList.toggle('rout', u.state === 'routing');
      c.el.classList.toggle('melee', u.melee > 0);
      c.el.classList.toggle('hid', u.hidden);
      c.state.textContent = u.state === 'routing' ? 'Routing' : u.hidden ? 'Hidden' : '';
    }
    const a = this.sim.ready(this.me),
      b = this.sim.units.reduce(
        (n, u) => n + (u.side !== this.me && u.state === 'ready' && !this.unseen(u.id) ? u.alive : 0),
        0,
      );
    this.power.style.width = `${(100 * a) / Math.max(1, a + b)}%`;
    const t = Math.floor(this.sim.time);
    this.clock.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    this.refreshOrders();

    const one = this.sel()[0] ?? (this.hover >= 0 ? this.sim.units[this.hover] : undefined);
    const show = this.hover >= 0 ? this.sim.units[this.hover] : one;
    if (show && show.state !== 'gone') {
      const mor =
        show.morale < 18 ? 'Wavering' : show.morale < 36 ? 'Shaken' : show.morale < 60 ? 'Steady' : 'Eager';
      const tired =
        show.fatigue < 0.25
          ? 'Fresh'
          : show.fatigue < 0.5
            ? 'Winded'
            : show.fatigue < 0.75
              ? 'Tired'
              : 'Exhausted';
      const row = (k: string, v: string | number): HTMLElement =>
        h('div', {}, h('dt', {}, k), h('dd.num', {}, v));
      this.info.replaceChildren(
        h('b', { style: `--c:${hex(this.sim.setup.sides[show.side].color)}` }, show.name),
        h(
          'dl',
          {},
          row('Status', this.describe(show)),
          row(headcount(show.def), `${show.alive} of ${show.men0}`),
          row('Morale', mor),
          row('Stamina', tired),
          row('Kills', show.kills),
          show.def.range ? row('Missiles', Math.ceil(show.ammo)) : null,
          row('Attack', show.def.atk),
          row('Defence', show.def.def),
          row('Armour', show.def.armor),
          show.def.charge > 9 ? row('Charge', show.def.charge) : null,
        ),
        carried(show).length
          ? h(
              'ul',
              { 'aria-label': 'Carries' },
              ...carried(show).map((g) => h('li', {}, h('span', { html: icon(iconOf(g)) }), g.name)),
            )
          : '',
        show.def.traits?.length
          ? h(
              'ul',
              { 'aria-label': 'Traits' },
              ...traitsOf(show).map((t) => h('li', {}, h('span', {}, h('strong', {}, t.name), ` ${t.desc}`))),
            )
          : '',
      );
      this.info.hidden = false;
    } else this.info.hidden = true;
    this.drawMap();
  }
  private drawMap(): void {
    const c = this.map.getContext('2d')!,
      W = this.map.width,
      H = this.map.height,
      flip = this.me === 1 ? -1 : 1;
    const X = (x: number): number => W / 2 + (flip * x * W) / FIELD_W,
      Y = (z: number): number => H / 2 + (flip * z * H) / FIELD_D;
    c.fillStyle = '#24312c';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#33473a';
    const f = this.sim.field;
    for (let j = 0; j < f.nz; j += 2)
      for (let i = 0; i < f.nx; i += 2)
        if (f.wood[j * f.nx + i]) c.fillRect(X(i * 4 - FIELD_W / 2) - 2, Y(j * 4 - FIELD_D / 2) - 2, 5, 5);
    if (f.wall)
      for (const s of f.wall.segs) {
        c.fillStyle = s.open ? '#7fd6c2' : s.kind === 'gate' ? '#d9a441' : '#a99b80';
        c.fillRect(Math.min(X(s.x0), X(s.x1)), Y(f.wall.z) - 1, W / f.wall.segs.length, 3);
      }
    for (const u of this.sim.units) {
      if (u.state === 'gone' || this.unseen(u.id)) continue;
      const w = Math.max(5, (this.sim.width(u) * W) / FIELD_W);
      c.save();
      c.translate(X(u.cx), Y(u.cz));
      c.rotate(-u.face);
      c.globalAlpha = u.state === 'ready' ? 1 : 0.4;
      c.fillStyle = hex(this.sim.setup.sides[u.side].color);
      // Your own hidden regiments are drawn hollow.
      if (!u.hidden) c.fillRect(-w / 2, -2.5, w, 5);
      else c.setLineDash([3, 2]);
      c.strokeStyle = this.selected.has(u.id) ? '#fff' : u.side === this.me ? '#cfe9dd' : '#0008';
      c.lineWidth = this.selected.has(u.id) ? 2 : 1;
      c.strokeRect(-w / 2, -2.5, w, 5);
      c.restore();
    }
    const t = this.view.rig.target;
    c.strokeStyle = '#ece5d3';
    const vr = clamp(this.view.rig.dist * 0.16, 8, 30);
    c.strokeRect(X(t.x) - vr, Y(t.z) - vr * 0.7, vr * 2, vr * 1.4);
  }

  // ---------- input ----------

  private bind(): void {
    const on = <K extends keyof WindowEventMap>(
      t: EventTarget,
      k: K,
      f: (e: WindowEventMap[K]) => void,
    ): void => {
      t.addEventListener(k, f as EventListener);
      this.off.push(() => t.removeEventListener(k, f as EventListener));
    };
    on(this.canvas, 'contextmenu', (e) => e.preventDefault());
    on(this.canvas, 'pointerdown', (e) => {
      if (this.ended) return;
      if (e.button === 0) this.left = { x: e.clientX, y: e.clientY };
      if (e.button === 2) {
        const g = this.view.pick(e.clientX, e.clientY);
        if (g)
          this.right = {
            x: e.clientX,
            y: e.clientY,
            g,
            now: null,
            unit: this.unitAt(e.clientX, e.clientY, true),
            wall: this.wallAtCursor(e.clientX, e.clientY),
          };
      }
    });
    on(window, 'pointermove', (e) => {
      if (this.left) {
        const l = this.left,
          w = Math.abs(e.clientX - l.x),
          hh = Math.abs(e.clientY - l.y);
        const big = w + hh > 8;
        this.boxEl.style.cssText = big
          ? `display:block;left:${Math.min(l.x, e.clientX)}px;top:${Math.min(l.y, e.clientY)}px;width:${w}px;height:${hh}px`
          : '';
      }
      if (this.right) {
        if (Math.hypot(e.clientX - this.right.x, e.clientY - this.right.y) > 14) {
          this.right.now = this.view.pick(e.clientX, e.clientY);
          this.preview();
        }
      } else if (e.target === this.canvas) {
        this.hover = this.unitAt(e.clientX, e.clientY);
        this.hoverWall = this.sel().some((u) => u.def.cls === 'siege')
          ? this.wallAtCursor(e.clientX, e.clientY)
          : -1;
        this.canvas.style.cursor =
          this.hoverWall >= 0 ||
          (this.hover >= 0 && this.sim.units[this.hover].side !== this.me && this.selected.size)
            ? 'crosshair'
            : this.hover >= 0
              ? 'pointer'
              : 'default';
      } else this.hover = -1;
    });
    on(window, 'pointerup', (e) => {
      if (e.button === 0 && this.left) this.finishLeft(e);
      if (e.button === 2 && this.right) this.finishRight(e);
    });
    on(this.map, 'pointerdown', (e) => {
      const r = this.map.getBoundingClientRect(),
        flip = this.me === 1 ? -1 : 1;
      const x = flip * ((e.clientX - r.left) / r.width - 0.5) * FIELD_W,
        z = flip * ((e.clientY - r.top) / r.height - 0.5) * FIELD_D;
      this.view.rig.look(x, z);
    });
    on(window, 'keydown', (e) => this.key(e));
  }
  private key(e: KeyboardEvent): void {
    if (this.ended || (e.target as HTMLElement).tagName === 'INPUT') return;
    const digit = /^Digit([1-9])$/.exec(e.code);
    if (digit) {
      const n = Number(digit[1]);
      if (e.ctrlKey) {
        e.preventDefault();
        this.groups.set(n, [...this.selected]);
        this.say(`Group ${n} set.`);
      } else if (this.groups.has(n)) {
        this.selected.clear();
        for (const i of this.groups.get(n)!) if (this.sim.units[i].state !== 'gone') this.selected.add(i);
      }
    } else if (e.ctrlKey && e.code === 'KeyA') {
      e.preventDefault();
      this.selected.clear();
      for (const u of this.mine()) if (u.state !== 'gone') this.selected.add(u.id);
    } else if (e.ctrlKey || e.metaKey || e.altKey) return;
    else
      switch (e.code) {
        case 'Space':
          e.preventDefault();
          if (this.sim.phase === 'deploy') this.begin();
          else this.paused = !this.paused;
          this.refreshSpeed();
          break;
        case 'Escape':
          this.selected.clear();
          break;
        case 'KeyH':
          this.cmd('halt');
          break;
        case 'KeyR':
          this.cmd('run');
          break;
        case 'KeyG':
          this.cmd('guard');
          break;
        case 'KeyF':
          this.cmd('fire');
          break;
        case 'KeyT':
          this.cmd('rally');
          break;
        case 'KeyL':
          this.form('loose');
          break;
        case 'KeyB':
          this.form('wall');
          break;
        case 'KeyV':
          this.form('wedge');
          break;
        case 'Equal':
        case 'NumpadAdd':
          this.speed = Math.min(4, this.speed + 1);
          this.refreshSpeed();
          break;
        case 'Minus':
        case 'NumpadSubtract':
          this.speed = Math.max(1, this.speed - 1);
          this.refreshSpeed();
          break;
        default:
          return;
      }
    this.refresh();
  }
  private unitAt(cx: number, cy: number, foeOnly = false): number {
    const p = this.view.pick(cx, cy, 0.9);
    if (!p) return -1;
    const s = this.sim;
    let best = -1,
      bd = 3.4 + this.view.rig.dist * 0.018;
    for (let i = 0; i < s.n; i++) {
      if (s.st[i] !== ALIVE || (foeOnly && s.units[s.unit[i]].side === this.me)) continue;
      if (this.unseen(s.unit[i])) continue;
      const d = Math.hypot(s.px[i] - p.x, s.pz[i] - p.z) - extraGirth(s.units[s.unit[i]].def);
      if (d < bd) {
        bd = d;
        best = s.unit[i];
      }
    }
    return best;
  }
  private wallAtCursor(cx: number, cy: number): number {
    if (!this.sim.field.wall) return -1;
    const p = this.view.pick(cx, cy, 3);
    return p ? this.view.wallAt(p.x, p.z) : -1;
  }
  private finishLeft(e: PointerEvent): void {
    const l = this.left!;
    this.left = null;
    this.boxEl.style.cssText = '';
    const add = e.ctrlKey || e.shiftKey;
    if (Math.abs(e.clientX - l.x) + Math.abs(e.clientY - l.y) <= 8) {
      const u = this.unitAt(e.clientX, e.clientY);
      if (u >= 0 && this.sim.units[u].side === this.me) this.pickUnit(u, add);
      else if (!add) this.selected.clear();
    } else {
      if (!add) this.selected.clear();
      const x0 = Math.min(l.x, e.clientX),
        x1 = Math.max(l.x, e.clientX),
        y0 = Math.min(l.y, e.clientY),
        y1 = Math.max(l.y, e.clientY);
      const v = new THREE.Vector3(),
        s = this.sim;
      for (const u of this.mine())
        for (let i = u.start; i < u.start + u.count; i += u.count > 20 ? 3 : 1) {
          if (s.st[i] !== ALIVE) continue;
          v.set(s.px[i], this.view.ground(s.px[i], s.pz[i]) + 1, s.pz[i]).project(this.camera);
          const sx = ((v.x + 1) / 2) * window.innerWidth,
            sy = ((1 - v.y) / 2) * window.innerHeight;
          if (v.z < 1 && sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) {
            this.selected.add(u.id);
            break;
          }
        }
    }
    this.refresh();
  }

  /** Split a drawn line between the selected regiments, or keep their layout on a plain click. */
  private plan(): { u: BUnit; x: number; z: number; face: number; files: number }[] {
    const us = this.sel(),
      r = this.right!;
    if (!us.length) return [];
    if (r.now) {
      const dx = r.now.x - r.g.x,
        dz = r.now.z - r.g.z,
        L = Math.hypot(dx, dz);
      if (L > 5) {
        const face = angleTo(dz, -dx),
          nx = dx / L,
          nz = dz / L;
        us.sort((a, b) => a.cx * nx + a.cz * nz - (b.cx * nx + b.cz * nz));
        const gap = 3,
          sp = us.map((u) => this.sim.spacing(u)),
          need = us.map((u, i) => u.alive * sp[i]);
        const total = need.reduce((a, b) => a + b, 0),
          room = Math.max(us.length * 4, L - gap * (us.length - 1));
        let at = 0;
        return us.map((u, i) => {
          const w = clamp((room * need[i]) / total, 4 * sp[i], (u.alive / 2) * sp[i]);
          const files = Math.max(3, Math.round(w / sp[i]));
          const x = r.g.x + nx * (at + w / 2),
            z = r.g.z + nz * (at + w / 2);
          at += w + gap;
          return { u, x, z, face, files };
        });
      }
    }
    const gx = us.reduce((a, u) => a + u.cx, 0) / us.length,
      gz = us.reduce((a, u) => a + u.cz, 0) / us.length;
    const s = us.reduce((a, u) => a + Math.sin(u.face), 0),
      c = us.reduce((a, u) => a + Math.cos(u.face), 0),
      old = Math.atan2(s, c);
    const dx = r.g.x - gx,
      dz = r.g.z - gz;
    const deploy = this.sim.phase === 'deploy';
    const face = deploy ? HOME[this.me] : Math.hypot(dx, dz) > 25 ? angleTo(dx, dz) : old;
    const rot = face - old,
      cr = Math.cos(rot),
      sr = Math.sin(rot);
    return us.map((u) => {
      const ox = u.cx - gx,
        oz = u.cz - gz;
      return { u, x: r.g.x + ox * cr + oz * sr, z: r.g.z - ox * sr + oz * cr, face, files: u.files };
    });
  }
  private preview(): void {
    const pts: { x: number; z: number; s: number }[] = [];
    let ok = true;
    for (const p of this.plan()) {
      const s = Math.sin(p.face),
        c = Math.cos(p.face);
      if (this.sim.phase === 'deploy' && !this.sim.inDeployZone(this.me, p.z)) ok = false;
      for (const [lat, fwd] of this.sim.slots(p.u, p.u.alive, p.files))
        pts.push({
          x: p.x - c * lat + s * fwd,
          z: p.z + s * lat + c * fwd,
          s: p.u.def.cls === 'siege' ? 3.5 : p.u.def.cls === 'cavalry' ? footprint(p.u.def) * 1.95 : 1,
        });
    }
    this.view.setGhosts(pts, ok ? GHOST : HOVER_FOE);
  }
  private attack(t: BUnit): void {
    const us = this.sel();
    if (!us.length || this.sim.phase !== 'fight' || this.unseen(t.id)) return;
    us.forEach((u) => this.sim.orderAttack(u, t, true));
    audio.play('march');
  }
  private finishRight(e: PointerEvent): void {
    const r = this.right!,
      us = this.sel();
    const plan = this.plan();
    this.right = null;
    this.view.setGhosts([], 0);
    if (!us.length) return;
    const dbl =
      performance.now() - this.lastRight.t < 380 &&
      Math.hypot(e.clientX - this.lastRight.x, e.clientY - this.lastRight.y) < 24;
    this.lastRight = { t: performance.now(), x: e.clientX, y: e.clientY };
    if (!r.now && this.sim.phase === 'fight') {
      if (r.unit >= 0) {
        this.attack(this.sim.units[r.unit]);
        return;
      }
      const guns = us.filter((u) => u.def.cls === 'siege');
      if (r.wall >= 0 && guns.length) {
        guns.forEach((u) => this.sim.orderBreach(u, r.wall));
        audio.play('march');
        if (guns.length === us.length) return;
      }
    }
    for (const p of plan) {
      if (this.sim.phase === 'deploy' && !this.sim.inDeployZone(this.me, p.z)) {
        this.say('Place regiments inside the shaded zone.');
        break;
      }
      this.sim.orderMove(p.u, p.x, p.z, p.face, p.files, dbl || p.u.run);
    }
    audio.play('march');
    this.refresh();
  }

  // ---------- loop ----------

  update(dt: number): void {
    const run = this.sim.phase !== 'deploy' && !this.paused;
    let simDt = 0;
    if (run) {
      this.acc = Math.min(this.acc + dt * (this.ended ? 1 : this.speed), 0.5);
      simDt = dt * this.speed;
      while (this.acc >= DT) {
        this.acc -= DT;
        if (this.sim.time >= this.nextAi) {
          this.nextAi = this.sim.time + 1;
          for (const a of this.ais) a.update();
        }
        this.sim.step();
        this.consume();
      }
    }
    if (this.hover >= 0 && this.unseen(this.hover)) this.hover = -1;
    this.lookout();
    const marks = [...this.selected]
      .map((i) => ({ unit: this.sim.units[i], color: MINE }))
      .filter((m) => m.unit.state === 'ready');
    if (this.hover >= 0 && !this.selected.has(this.hover))
      marks.push({
        unit: this.sim.units[this.hover],
        color: this.sim.units[this.hover].side === this.me ? 0xd8efe6 : HOVER_FOE,
      });
    this.view.setMarks(this.ended ? [] : marks);
    this.view.render(run ? this.acc / DT : 1, dt, simDt);
    this.placeBanners();
    this.hud += dt;
    if (this.hud > 0.15) {
      this.hud = 0;
      this.refresh();
    }
    if (this.sim.phase === 'over' && !this.ended) this.finish();
  }
  private placeBanners(): void {
    const v = new THREE.Vector3(),
      W = window.innerWidth,
      H = window.innerHeight;
    for (const [id, el] of this.banners) {
      const u = this.sim.units[id];
      if (u.state === 'gone' || this.ended || this.unseen(id)) {
        el.style.display = 'none';
        continue;
      }
      const lift = (isElephant(u.def) ? 9 : u.def.cls === 'cavalry' ? 7 : 6) + (u.banner ? 1.2 : 0);
      v.set(u.cx, this.view.ground(u.cx, u.cz) + lift, u.cz).project(this.camera);
      if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) {
        el.style.display = 'none';
        continue;
      }
      el.style.display = '';
      el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px) translate(-50%, -100%)`;
      (el.lastElementChild as HTMLElement).style.transform = `scaleX(${clamp(u.alive / u.men0, 0, 1)})`;
      el.classList.toggle('on', this.selected.has(id));
      el.classList.toggle('rout', u.state !== 'ready');
      el.classList.toggle('hid', u.hidden);
      el.classList.toggle('waver', u.state === 'ready' && u.morale < 18);
    }
  }
  /** Tell the player when the battle goes on but no enemy is in view. */
  private lookout(): void {
    if (this.sim.phase !== 'fight' || this.sim.setup.player === -1) return;
    const lost = this.sim.blind[this.me] > 1;
    if (lost && !this.lost) this.say('No enemy in sight. Search the woods.');
    this.lost = lost;
  }
  private near(x: number, z: number): number {
    const t = this.view.rig.target,
      d = Math.hypot(t.x - x, t.z - z) + this.view.rig.dist * 0.7;
    return clamp(1.15 - d / 210, 0.05, 1);
  }
  private consume(): void {
    for (const e of this.sim.events)
      switch (e.type) {
        case 'hit':
          audio.play('clash', this.near(e.x, e.z), 45);
          break;
        case 'loose':
          audio.play(e.siege ? 'thud' : 'arrow', this.near(e.x, e.z) * (e.siege ? 0.5 : 1), 70);
          break;
        case 'stone':
          audio.play('thud', this.near(e.x, e.z), 60);
          this.view.stoneHit(e.x, e.z);
          break;
        case 'bolt':
          audio.play('arrow', this.near(e.x, e.z), 60);
          this.view.boltHit(e.x, e.z);
          break;
        case 'charge':
          audio.play('charge', this.near(e.x, e.z), 250);
          for (let k = 0; k < 12; k++)
            this.view.puff(
              e.x + (Math.random() - 0.5) * 14,
              this.view.ground(e.x, e.z) + 0.5,
              e.z + (Math.random() - 0.5) * 8,
              2.4,
              1.4,
            );
          break;
        case 'breach':
          this.view.breach(e.seg);
          audio.play('thud');
          this.say(
            this.sim.field.wall!.segs[e.seg].kind === 'gate' ? 'A gate is down.' : 'The wall is breached.',
            this.me === 0 ? 'good' : 'bad',
          );
          break;
        case 'rout': {
          const u = this.sim.units[e.unit],
            m = u.side === this.me;
          this.say(
            amok(u)
              ? `${m ? 'Your' : 'Enemy'} ${u.name} run amok.`
              : `${m ? 'Your' : 'Enemy'} ${u.name} ${u.state === 'shattered' ? 'shatter' : 'break and run'}.`,
            m ? 'bad' : 'good',
          );
          if (m) audio.play('lose', 0.25, 4000);
          break;
        }
        case 'rallied': {
          const u = this.sim.units[e.unit];
          if (u.side === this.me) this.say(`Your ${u.name} return to the fight.`, 'good');
          break;
        }
        case 'ambush': {
          const u = this.sim.units[e.unit],
            t = this.sim.units[e.target],
            m = u.side === this.me;
          this.say(
            m
              ? `Ambush! Your ${u.name} surprise the enemy ${t.name}.`
              : `Ambush! Enemy ${u.name} surprise your ${t.name}.`,
            m ? 'good' : 'bad',
          );
          audio.play('horn');
          break;
        }
        case 'discovered': {
          const u = this.sim.units[e.unit],
            m = u.side === this.me;
          this.say(
            m ? `Your ${u.name} have been discovered.` : `Enemy ${u.name} discovered in the woods.`,
            m ? 'bad' : 'good',
          );
          break;
        }
        case 'scouted': {
          const m = e.side === this.me;
          this.say(
            m ? 'Enemy scouts have found your hidden troops.' : 'Your scouts have found the enemy.',
            m ? 'bad' : 'good',
          );
          break;
        }
        case 'general':
          this.say(
            e.side === this.me ? 'Your general has fallen.' : 'The enemy general has fallen.',
            e.side === this.me ? 'bad' : 'good',
          );
          audio.play('war');
          break;
      }
    this.sim.events.length = 0;
  }
  private finish(): void {
    this.ended = true;
    this.selected.clear();
    clearTips();
    const o = this.sim.outcome(),
      won = o.winner === this.me,
      s = this.sim.setup,
      foe = (1 - this.me) as 0 | 1;
    audio.play(won ? 'win' : 'lose');
    const best = this.mine().sort((a, b) => b.kills - a.kills)[0];
    const row = (k: string, a: number, b: number): HTMLElement =>
      h('tr', {}, h('td.num', {}, a), h('th', {}, k), h('td.num', {}, b));
    this.root.querySelector('.battle-bottom')?.remove();
    const btn = h('button.primary', { onclick: () => this.done(o) }, 'Continue');
    this.root.append(
      h(
        'div.result.panel',
        { role: 'dialog', 'aria-label': 'Battle result' },
        h('h2', {}, s.player === -1 ? `${s.sides[o.winner].name} wins` : won ? 'Victory' : 'Defeat'),
        h(
          'p',
          {},
          won
            ? 'The field is yours. A quarter of your fallen recover from their wounds.'
            : 'Your survivors leave the field.',
        ),
        h(
          'table',
          {},
          h(
            'thead',
            {},
            h('tr', {}, h('th', {}, s.sides[this.me].name), h('th'), h('th', {}, s.sides[foe].name)),
          ),
          h(
            'tbody',
            {},
            row('Fielded', this.sim.startMen[this.me], this.sim.startMen[foe]),
            row('Lost', o.losses[this.me], o.losses[foe]),
            row('Kills', o.kills[this.me], o.kills[foe]),
          ),
        ),
        best && best.kills > 0 ? h('p.best', {}, `Most kills: ${best.name}, ${best.kills}`) : null,
        btn,
      ),
    );
    btn.focus();
  }
  resize(w: number, hh: number): void {
    this.view.rig.resize(w, hh);
  }
  dispose(): void {
    for (const f of this.off) f();
    clearTips();
    this.canvas.style.cursor = 'default';
    this.root.remove();
    this.view.dispose();
  }
}
