import { clamp } from '../core/noise';
import { Rng } from '../core/rng';
import { bannerOf, equipped, gearOf, type Banner, type Gear } from '../data/gear';
import { TRAIT } from '../data/traits';
import { UNITS, type UnitDef } from '../data/units';
import { updateAuras } from './auras';
import { BEAST, boltsAt, driveTime, keepApart, overrun, trample } from './beasts';
import { FIELD_D, FIELD_W, Field } from './field';
import {
  ARROW,
  arcOf,
  BLAST,
  BOLT,
  breachDamage,
  bulkOf,
  extraGirth,
  fightsHand,
  isElephant,
  ramming,
  SHOT_SPEED,
  type Shot,
  shotOf,
  spearFear,
  standsOff,
  stopsHorse,
} from './kinds';
import { giveGround, turnBack } from './skirmish';
import { deployStealth, discover, emerge, springAmbush, STEALTH, updateStealth } from './stealth';
import { amok, attackEdge, gateForce, has, shootsMoving, standsFast } from './traits';
import type { BattleOutcome, BattleSetup, UnitSetup } from './types';

export const DT = 0.05;
export const ALIVE = 0,
  DEAD = 1,
  FLED = 2;
const HP_SCALE = 0.88;
/** Stretches melee so there is time to manoeuvre. */
const PACE = 1.4;
/** Share of the blows that would find a gap which do so in the press of a real fight. */
const LANDS = 0.78;
/**
 * How drawn out fighting is. Everything that wears a regiment down in a fight is measured against this, so that
 * men who take longer to die do not tire or lose heart any sooner. Marching is not affected.
 */
const GRIND = 2.5;
/** How hard a charge strikes home at first contact. */
export const SHOCK = 1.8;
/** Seconds after contact in which a charge still lends weight to each blow. */
const HEAT = 5 * GRIND;
const GC = 2.4;
const GX = Math.ceil(FIELD_W / GC) + 1,
  GZ = Math.ceil(FIELD_D / GC) + 1;
const MAX_SHOTS = 2400;

export type Formation = 'line' | 'loose' | 'wall' | 'wedge';
export type Order =
  | { type: 'idle' }
  | { type: 'move'; x: number; z: number; face: number }
  | { type: 'attack'; target: number }
  | { type: 'breach'; seg: number };
export type UnitState = 'ready' | 'routing' | 'shattered' | 'gone';

export interface BUnit {
  id: number;
  side: 0 | 1;
  regId: number;
  /** The unit table's figures, changed by what the regiment carries. */
  def: UnitDef;
  gear: Gear[];
  banner: Banner | null;
  general: boolean;
  name: string;
  xp: number;
  start: number;
  count: number;
  men0: number;
  alive: number;
  /** Formation anchor and facing. */
  x: number;
  z: number;
  face: number;
  /** Centre of living men. */
  cx: number;
  cz: number;
  radius: number;
  files: number;
  formation: Formation;
  order: Order;
  run: boolean;
  guard: boolean;
  fireAtWill: boolean;
  state: UnitState;
  morale: number;
  fatigue: number;
  ammo: number;
  maxAmmo: number;
  /** Seconds of melee contact left before the unit counts as disengaged. */
  melee: number;
  /** How long the unit has been charging at speed. */
  charge: number;
  /** Time since a charge made contact; large when none has. */
  impactT: number;
  recent: number;
  flanked: number;
  fired: number;
  shoot: number;
  /** Nearest living enemy unit distance, refreshed twice a second. */
  near: number;
  nearId: number;
  lag: number;
  /** Waiting to get through a wall. */
  storm: boolean;
  moving: boolean;
  routT: number;
  routs: number;
  kills: number;
  killsRecent: number;
  rally: number;
  rallyCd: number;
  /** Out of the enemy's sight in the woods; see stealth.ts. */
  hidden: boolean;
  /** How long it has been ready to slip back into hiding. */
  coverT: number;
  /** Seconds left in which an attack counts as an ambush. */
  surprise: number;
  /** Morale lost to an ambush, wearing off. */
  shock: number;
  /** Morale from banners and traits nearby; see auras.ts. */
  aura: number;
  /** Attack lost because something nearby frightens the horses. */
  spooked: number;
  /** Where riders who shoot are withdrawing to; see skirmish.ts. */
  retreat: { x: number; z: number } | null;
  /** Room one fighter takes, in men; see kinds.ts. */
  readonly bulk: number;
}

export type SimEvent =
  | { type: 'hit'; x: number; z: number; cav: boolean }
  | { type: 'death'; x: number; z: number }
  | { type: 'loose'; x: number; z: number; siege: boolean }
  | { type: 'stone'; x: number; z: number }
  | { type: 'bolt'; x: number; z: number }
  | { type: 'charge'; x: number; z: number }
  | { type: 'rout'; unit: number }
  | { type: 'rallied'; unit: number }
  | { type: 'general'; side: 0 | 1 }
  | { type: 'breach'; seg: number }
  /** An attack from hiding struck its target. */
  | { type: 'ambush'; unit: number; target: number }
  /** The enemy spotted a hidden regiment. */
  | { type: 'discovered'; unit: number }
  /** Scouts found all of this side's hidden regiments. */
  | { type: 'scouted'; side: 0 | 1 };

export const fwdX = (f: number): number => Math.sin(f);
export const fwdZ = (f: number): number => Math.cos(f);
export const angleTo = (dx: number, dz: number): number => Math.atan2(dx, dz);
const wrap = (a: number): number => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
export const HOME = [Math.PI, 0] as const;

export class BattleSim {
  readonly field: Field;
  readonly units: BUnit[] = [];
  readonly n: number;
  readonly px: Float32Array;
  readonly pz: Float32Array;
  readonly ox: Float32Array;
  readonly oz: Float32Array;
  readonly yaw: Float32Array;
  readonly oyaw: Float32Array;
  readonly vx: Float32Array;
  readonly vz: Float32Array;
  readonly hp: Float32Array;
  readonly unit: Int16Array;
  readonly st: Uint8Array;
  readonly cd: Float32Array;
  /** Seconds since this man last struck or loosed (drives the attack animation). */
  readonly atk: Float32Array;
  readonly dead: Float32Array;
  readonly stun: Float32Array;
  readonly tgt: Int32Array;
  private readonly pressure: Uint8Array;
  private readonly hitDone: Uint8Array;
  private readonly plough: Float32Array;
  private readonly sLat: Float32Array;
  private readonly sFwd: Float32Array;
  private readonly rad: Float32Array;
  /** Elephants and chariots, and how far the biggest reaches beyond a man's body. */
  private readonly beasts: number[] = [];
  readonly maxExtra: number;

  // Missiles in flight
  readonly shots = {
    n: 0,
    x0: new Float32Array(MAX_SHOTS),
    y0: new Float32Array(MAX_SHOTS),
    z0: new Float32Array(MAX_SHOTS),
    x1: new Float32Array(MAX_SHOTS),
    y1: new Float32Array(MAX_SHOTS),
    z1: new Float32Array(MAX_SHOTS),
    t: new Float32Array(MAX_SHOTS),
    T: new Float32Array(MAX_SHOTS),
    arc: new Float32Array(MAX_SHOTS),
    /** Unit that fired, or -1 for a tower. */
    from: new Int16Array(MAX_SHOTS),
    /** What flies; see kinds.ts. */
    kind: new Uint8Array(MAX_SHOTS),
    seg: new Int16Array(MAX_SHOTS),
  };

  private readonly cellStart = new Int32Array(GX * GZ + 1);
  private readonly cellItems: Int32Array;
  private readonly cellOf: Int32Array;

  time = 0;
  tick = 0;
  phase: 'deploy' | 'fight' | 'over' = 'deploy';
  winner: 0 | 1 = 1;
  generalDead: [boolean, boolean] = [false, false];
  generalDeadAt: [number, number] = [-999, -999];
  /** Seconds each side has gone without seeing an enemy. */
  readonly blind: [number, number] = [0, 0];
  /** Sides found by scouts, which cannot hide any more. */
  readonly exposed: [boolean, boolean] = [false, false];
  private placed = false;
  private endT = 0;
  events: SimEvent[] = [];
  readonly rng: Rng;
  readonly startMen: [number, number] = [0, 0];

  constructor(readonly setup: BattleSetup) {
    this.field = new Field(setup);
    this.rng = new Rng(setup.seed ^ 0x51ab);
    let n = 0;
    setup.sides.forEach((sd, si) => {
      const side = si as 0 | 1;
      const list: (UnitSetup & { general: boolean })[] = sd.units.map((u) => ({ ...u, general: false }));
      if (sd.general)
        list.push({ regId: 0, type: 'general', men: UNITS.general.men, xp: sd.general.level, general: true });
      for (const u of list) {
        const def = equipped(u.type, u);
        const ammo = Math.round(def.ammo * sd.mods.ammoMul);
        this.units.push({
          id: this.units.length,
          side,
          regId: u.regId,
          def,
          gear: gearOf(u.type, u.equipment),
          banner: bannerOf(u.type, u.banner),
          general: u.general,
          name: u.general ? `${sd.general!.name}'s Guard` : def.name,
          xp: u.xp,
          start: n,
          count: u.men,
          men0: u.men,
          alive: u.men,
          x: 0,
          z: 0,
          face: HOME[side],
          cx: 0,
          cz: 0,
          radius: 10,
          files: Math.max(1, Math.min(def.files, Math.ceil(u.men / 2))),
          formation: 'line',
          order: { type: 'idle' },
          run: false,
          guard: false,
          fireAtWill: true,
          state: 'ready',
          morale: 0,
          fatigue: 0,
          ammo,
          maxAmmo: ammo,
          melee: 0,
          charge: 0,
          impactT: 99,
          recent: 0,
          flanked: 0,
          fired: 0,
          shoot: -1,
          near: 999,
          nearId: -1,
          lag: 0,
          storm: false,
          moving: false,
          routT: 0,
          routs: 0,
          kills: 0,
          killsRecent: 0,
          rally: 0,
          rallyCd: 0,
          hidden: false,
          coverT: 0,
          surprise: 0,
          shock: 0,
          aura: 0,
          spooked: 0,
          retreat: null,
          bulk: bulkOf(def),
        });
        this.startMen[side] += u.men;
        n += u.men;
      }
    });
    this.n = n;
    const f = (): Float32Array => new Float32Array(n);
    this.px = f();
    this.pz = f();
    this.ox = f();
    this.oz = f();
    this.yaw = f();
    this.oyaw = f();
    this.vx = f();
    this.vz = f();
    this.hp = f();
    this.cd = f();
    this.atk = f().fill(9);
    this.dead = f();
    this.stun = f();
    this.plough = f();
    this.sLat = f();
    this.sFwd = f();
    this.rad = f();
    this.unit = new Int16Array(n);
    this.st = new Uint8Array(n);
    this.tgt = new Int32Array(n).fill(-1);
    this.pressure = new Uint8Array(n);
    this.hitDone = new Uint8Array(n);
    this.cellItems = new Int32Array(n);
    this.cellOf = new Int32Array(n);
    this.maxExtra = Math.max(0, ...this.units.map((u) => extraGirth(u.def)));
    for (const u of this.units) {
      u.morale = this.baseMorale(u);
      for (let i = u.start; i < u.start + u.count; i++) {
        this.unit[i] = u.id;
        this.hp[i] = u.def.hp * HP_SCALE;
        this.cd[i] = this.rng.range(0, 1) * Math.max(u.def.interval, u.def.reload * 0.5);
        this.rad[i] = u.def.girth ?? (u.def.cls === 'cavalry' ? 0.92 : u.def.cls === 'siege' ? 2 : 0.43);
        if (u.bulk > 1) this.beasts.push(i);
      }
    }
    this.deploy(0);
    this.deploy(1);
    this.placed = true;
    deployStealth(this);
  }

  // ---------- setup ----------

  /** Default battle line: foot in the centre, bows behind, horse on the wings. Leaves out regiments posted apart. */
  deploy(side: 0 | 1, apart: BUnit[] = []): void {
    const us = this.units.filter((u) => u.side === side && !apart.includes(u)),
      dir = side === 0 ? 1 : -1;
    const walls = this.field.wall !== null;
    const front = side === 0 ? (walls ? 92 : 66) : walls ? 44 : 66;
    const down: BUnit[] = [];
    const place = (u: BUnit, x: number, back: number): void => {
      this.teleport(u, x, dir * (front + back), HOME[side]);
      down.push(u);
    };
    const rowOf = (list: BUnit[], back: number, gap = 5): number => {
      const total = list.reduce((w, u) => w + this.width(u) + gap, -gap);
      let x = -total / 2;
      for (const u of list) {
        const w = this.width(u);
        place(u, x + w / 2, back);
        x += w + gap;
      }
      return total;
    };
    const foot = us
      .filter((u) => u.def.cls === 'infantry' || u.def.cls === 'spear')
      .sort((a, b) => b.def.power - a.def.power);
    // Strongest regiments in the middle.
    const centred: BUnit[] = [];
    foot.forEach((u, i) => (i % 2 ? centred.push(u) : centred.unshift(u)));
    const perRow = 9;
    let wide = 0;
    for (let r = 0; r * perRow < centred.length; r++)
      wide = Math.max(wide, rowOf(centred.slice(r * perRow, (r + 1) * perRow), r * 16));
    const rows = Math.max(1, Math.ceil(centred.length / perRow));
    const bows = us.filter((u) => u.def.cls === 'missile');
    wide = Math.max(wide, rowOf(bows, (rows - 1) * 16 + (centred.length ? 17 : 0)));
    rowOf(
      us.filter((u) => u.def.cls === 'siege'),
      (rows - 1) * 16 + 46,
      14,
    );
    const gen = us.find((u) => u.general);
    if (gen) place(gen, 0, (rows - 1) * 16 + 32);
    // Each wing fills outwards to the edge of the field, then forms further ranks behind. Behind a line too
    // wide to leave room for that, the horse left over stand in from the edge.
    const depth = (u: BUnit): number => 2 * this.slots(u, u.alive, u.files)[0][1] + 2 + 2 * extraGirth(u.def);
    const clear = (u: BUnit, x: number, back: number): boolean =>
      down.every(
        (o) =>
          Math.abs(o.x - x) >= (this.width(o) + this.width(u)) / 2 ||
          Math.abs(Math.abs(o.z) - front - back) >= (depth(o) + depth(u)) / 2,
      );
    const edge = 185,
      inner = Math.min(wide / 2 + 22, edge),
      spots: [number, number][] = [];
    for (const step of [32, -32])
      for (let back = 8; front + back < FIELD_D / 2 - 8; back += 16)
        for (let x = inner; x > 14 && x < edge + 32; x += step) spots.push([Math.min(x, edge), back]);
    us.filter((u) => u.def.cls === 'cavalry' && !u.general).forEach((u, i) => {
      const s = i % 2 ? -1 : 1,
        [x, back] = spots.find(([x, back]) => clear(u, s * x, back)) ?? spots[0];
      place(u, s * x, back);
    });
  }
  teleport(u: BUnit, x: number, z: number, face: number): void {
    u.x = x;
    u.z = z;
    u.face = face;
    u.order = { type: 'idle' };
    this.layout(u);
    const s = Math.sin(face),
      c = Math.cos(face);
    for (let i = u.start; i < u.start + u.count; i++) {
      if (this.st[i] !== ALIVE) continue;
      this.px[i] = this.ox[i] = x - c * this.sLat[i] + s * this.sFwd[i];
      this.pz[i] = this.oz[i] = z + s * this.sLat[i] + c * this.sFwd[i];
      this.yaw[i] = this.oyaw[i] = face;
      this.vx[i] = this.vz[i] = 0;
    }
    this.centre(u);
    if (this.placed && this.phase === 'deploy') deployStealth(this);
  }
  /** Player deployment is limited to a strip on their own side. */
  inDeployZone(side: 0 | 1, z: number): boolean {
    const d = side === 0 ? z : -z;
    return d > (this.field.wall ? (side === 0 ? 70 : 28) : 44) && d < FIELD_D / 2 - 8;
  }
  start(): void {
    deployStealth(this);
    this.phase = 'fight';
  }

  // ---------- formations ----------

  spacing(u: BUnit): number {
    return u.def.spacing * (u.formation === 'loose' ? 2 : u.formation === 'wall' ? 0.8 : 1);
  }
  width(u: BUnit, files = u.files): number {
    const n = Math.min(files, u.alive);
    return Math.max(4, (n - 1) * this.spacing(u) + 1 + 2 * extraGirth(u.def));
  }
  /** Local slot offsets (lateral, forward) for k men. */
  slots(u: BUnit, k: number, files: number): [number, number][] {
    const sp = this.spacing(u),
      dz = sp * (u.def.cls === 'cavalry' ? 1.5 : u.def.cls === 'siege' ? 1.2 : 1.12),
      out: [number, number][] = [];
    if (u.formation === 'wedge') {
      for (let r = 0; out.length < k; r++)
        for (let c = 0; c < 2 * r + 1 && out.length < k; c++) out.push([(c - r) * sp * 0.9, -r * dz]);
    } else {
      files = clamp(files, 1, k || 1);
      const rows = Math.ceil(k / files);
      for (let r = 0; r < rows; r++) {
        const m = Math.min(files, k - r * files);
        for (let c = 0; c < m; c++) out.push([(c - (m - 1) / 2) * sp, ((rows - 1) / 2 - r) * dz]);
      }
    }
    if (u.formation === 'wedge') {
      const mean = out.reduce((a, o) => a + o[1], 0) / (k || 1);
      for (const o of out) o[1] -= mean;
    }
    return out;
  }
  /** Give every living man the slot closest to where he already stands. */
  layout(u: BUnit): void {
    const ids: number[] = [];
    for (let i = u.start; i < u.start + u.count; i++) if (this.st[i] === ALIVE) ids.push(i);
    const slots = this.slots(u, ids.length, u.files);
    const s = Math.sin(u.face),
      c = Math.cos(u.face);
    const lat = (i: number): number => -(this.px[i] - u.x) * c + (this.pz[i] - u.z) * s;
    const fwd = (i: number): number => (this.px[i] - u.x) * s + (this.pz[i] - u.z) * c;
    ids.sort((a, b) => fwd(b) - fwd(a));
    let k = 0;
    while (k < ids.length) {
      let e = k + 1;
      while (e < ids.length && Math.abs(slots[e][1] - slots[k][1]) < 0.01) e++;
      const row = ids.slice(k, e).sort((a, b) => lat(a) - lat(b));
      row.forEach((id, j) => {
        this.sLat[id] = slots[k + j][0];
        this.sFwd[id] = slots[k + j][1];
      });
      k = e;
    }
  }
  setFormation(u: BUnit, f: Formation): void {
    if (u.formation === f) return;
    u.formation = f;
    this.layout(u);
  }

  // ---------- orders ----------

  canOrder(u: BUnit): boolean {
    return u.state === 'ready' && u.alive > 0;
  }
  orderMove(u: BUnit, x: number, z: number, face?: number, files?: number, run = u.run): void {
    if (!this.canOrder(u)) return;
    x = clamp(x, -FIELD_W / 2 + 6, FIELD_W / 2 - 6);
    z = clamp(z, -FIELD_D / 2 + 6, FIELD_D / 2 - 6);
    const dx = x - u.cx,
      dz = z - u.cz,
      d = Math.hypot(dx, dz);
    u.run = run;
    if (files) u.files = clamp(Math.round(files), 2, 40);
    const end = face ?? (d > 4 ? angleTo(dx, dz) : u.face);
    if (this.phase === 'deploy') {
      this.teleport(u, x, z, end);
      return;
    }
    u.order = { type: 'move', x, z, face: end };
    u.retreat = null;
    u.x = u.cx;
    u.z = u.cz;
    // Small adjustments keep the front; long marches turn the column.
    u.face = d < 22 || Math.abs(wrap(angleTo(dx, dz) - end)) < 0.5 ? end : angleTo(dx, dz);
    this.release(u);
    this.layout(u);
  }
  orderAttack(u: BUnit, target: BUnit, run = true): void {
    if (!this.canOrder(u) || this.phase === 'deploy' || target.hidden) return;
    if (u.order.type === 'attack' && u.order.target === target.id && u.run === run) return;
    u.order = { type: 'attack', target: target.id };
    u.retreat = null;
    u.run = run;
    u.x = u.cx;
    u.z = u.cz;
    u.face = angleTo(target.cx - u.cx, target.cz - u.cz);
    this.layout(u);
  }
  orderBreach(u: BUnit, seg: number): void {
    if (!this.canOrder(u) || !u.def.range || u.def.cls !== 'siege' || this.phase === 'deploy') return;
    u.order = { type: 'breach', seg };
  }
  halt(u: BUnit): void {
    if (!this.canOrder(u)) return;
    u.order = { type: 'idle' };
    u.retreat = null;
    u.x = u.cx;
    u.z = u.cz;
    this.layout(u);
  }
  /** The general steadies everyone nearby; usable every 60 seconds. */
  rally(side: 0 | 1): boolean {
    const g = this.units.find((u) => u.side === side && u.general && u.state === 'ready');
    if (!g || g.rallyCd > 0) return false;
    g.rallyCd = 60;
    for (const u of this.units)
      if (u.side === side && u.state !== 'gone' && Math.hypot(u.cx - g.cx, u.cz - g.cz) < 70) {
        u.rally = 15;
        u.morale += 14;
      }
    return true;
  }
  release(u: BUnit): void {
    for (let i = u.start; i < u.start + u.count; i++) this.setTarget(i, -1);
  }
  private setTarget(i: number, t: number): void {
    const o = this.tgt[i];
    if (o === t) return;
    if (o >= 0 && this.pressure[o]) this.pressure[o]--;
    this.tgt[i] = t;
    if (t >= 0) this.pressure[t]++;
  }

  // ---------- main loop ----------

  step(): void {
    this.ox.set(this.px);
    this.oz.set(this.pz);
    this.oyaw.set(this.yaw);
    if (this.phase === 'deploy') return;
    this.time += DT;
    this.tick++;
    if (this.tick % 5 === 1) for (const u of this.units) this.centre(u);
    if (this.tick % 10 === 1) this.think(0.5);
    this.buildGrid();
    for (const u of this.units) this.moveUnit(u);
    for (const u of this.units) if (u.state !== 'gone') this.moveMen(u);
    this.separate();
    this.flyShots();
    this.fortress();
    if (this.phase === 'fight') this.checkEnd();
  }

  private centre(u: BUnit): void {
    let x = 0,
      z = 0,
      k = 0;
    for (let i = u.start; i < u.start + u.count; i++)
      if (this.st[i] === ALIVE) {
        x += this.px[i];
        z += this.pz[i];
        k++;
      }
    u.alive = k;
    if (!k) {
      if (u.state !== 'gone') u.state = 'gone';
      return;
    }
    u.cx = x / k;
    u.cz = z / k;
    let r = 0;
    for (let i = u.start; i < u.start + u.count; i++)
      if (this.st[i] === ALIVE) r += Math.hypot(this.px[i] - u.cx, this.pz[i] - u.cz);
    u.radius = (r / k) * 1.7 + 1;
  }

  baseMorale(u: BUnit): number {
    return u.def.morale + this.setup.sides[u.side].mods.morale + u.xp * 2;
  }

  /** Twice-a-second decisions: morale, nearest enemies, what to shoot at. */
  private think(dt: number): void {
    updateStealth(this, dt);
    updateAuras(this);
    const lost = [0, 1].map(
      (s) =>
        1 -
        this.units.reduce((n, u) => n + (u.side === s && u.state === 'ready' ? u.alive : 0), 0) /
          Math.max(1, this.startMen[s]),
    );
    for (const u of this.units) {
      if (u.state === 'gone') continue;
      u.near = 999;
      u.nearId = -1;
      let routNear = 0,
        support = 0,
        crowd = 0;
      for (const o of this.units) {
        if (o === u || o.state === 'gone' || (o.hidden && o.side !== u.side)) continue;
        const d = Math.hypot(o.cx - u.cx, o.cz - u.cz);
        if (o.side !== u.side) {
          const gap = Math.max(0, d - o.radius - u.radius);
          if (o.state === 'ready' && gap < u.near) {
            u.near = gap;
            u.nearId = o.id;
          }
          if (o.state === 'ready' && d < 28) crowd++;
        } else if (d < 45) {
          if (o.state === 'ready') support++;
          else routNear++;
        }
      }
      u.rally = Math.max(0, u.rally - dt);
      u.rallyCd = Math.max(0, u.rallyCd - dt);
      u.flanked = Math.max(0, u.flanked - dt * 0.35);
      u.fired = Math.max(0, u.fired - dt * 0.2);
      u.recent *= Math.pow(0.9, dt / GRIND);
      u.killsRecent *= Math.pow(0.9, dt / GRIND);

      const g = this.units.find((o) => o.general && o.side === u.side);
      const gNear = g && g !== u && g.state === 'ready' && Math.hypot(g.cx - u.cx, g.cz - u.cz) < 55;
      const cas = 1 - u.alive / u.men0;
      const gd = this.time - this.generalDeadAt[u.side];
      let m =
        this.baseMorale(u) -
        cas * 62 -
        u.recent * 105 -
        Math.min(1, u.flanked) * 24 -
        Math.min(1, u.fired) * 5 -
        Math.min(3, routNear) * 3.5 +
        Math.min(3, support) * 3 -
        Math.max(0, crowd - 1 - support) * 5 -
        u.fatigue * 12 -
        u.shock +
        u.aura +
        (gNear ? 10 : 0) +
        (u.rally > 0 ? 16 : 0) +
        clamp((u.killsRecent - u.recent) * 60, -8, 14) -
        (this.generalDead[u.side] ? (gd < 30 ? 14 : 7) : 0) -
        (lost[u.side] > 0.6 ? 12 : 0);
      if (this.field.wall && u.side === 1) m += 6;
      const diff = m - u.morale;
      u.morale += clamp(diff, (-4.5 / GRIND) * dt, 3 * dt);
      u.morale = clamp(u.morale, -20, 120);

      if (u.state === 'ready') {
        const alone =
          u.def.cls === 'siege' &&
          !this.units.some((o) => o.side === u.side && o.state === 'ready' && o.def.cls !== 'siege');
        if ((u.morale <= 0 && !standsFast(u, cas)) || alone) this.breakUnit(u);
      } else {
        u.routT += dt;
        if (u.state === 'routing' && u.routT > 9 && u.near > 38 && cas < 0.75 && m > 20) {
          u.state = 'ready';
          u.morale = 22;
          u.order = { type: 'idle' };
          u.x = u.cx;
          u.z = u.cz;
          u.face = HOME[u.side];
          this.layout(u);
          this.events.push({ type: 'rallied', unit: u.id });
        }
      }

      // Rest or tire
      const work =
        u.melee > 0
          ? 0.0045 / GRIND
          : u.moving && u.run
            ? u.def.cls === 'cavalry'
              ? 0.0035
              : 0.006
            : u.moving
              ? 0.0008
              : -0.009;
      u.fatigue = clamp(u.fatigue + work * dt * (1 + u.def.armor / 130) * (work > 0 ? u.def.tire : 1), 0, 1);

      if (u.state !== 'ready') {
        u.shoot = -1;
        continue;
      }

      // Close up ranks after losses, once out of contact.
      if (u.melee <= 0 && u.recent > 0.001 && this.tick % 40 === 1) this.layout(u);

      const range = this.range(u);
      u.shoot = -1;
      const moving = u.order.type === 'move' || u.retreat !== null,
        charging = u.order.type === 'attack' && !u.fireAtWill && fightsHand(u.def);
      if (range && u.ammo > 0 && u.melee <= 0 && !charging && (!moving || has(u, 'parthian'))) {
        if (u.order.type === 'attack') {
          const t = this.units[u.order.target];
          if (t.state !== 'gone' && this.gap(u, t) < range) u.shoot = t.id;
        }
        if (u.shoot < 0 && u.fireAtWill && (u.order.type === 'idle' || moving)) {
          let bv = 1e9;
          for (const o of this.units) {
            if (o.side === u.side || o.state !== 'ready' || o.hidden) continue;
            const d = this.gap(u, o);
            if (d > range || d < u.def.minRange) continue;
            const v = d + (o.melee > 0 ? 90 : 0) - (o.def.cls === 'cavalry' ? 12 : 0);
            if (v < bv) {
              bv = v;
              u.shoot = o.id;
            }
          }
        }
      }

      // Idle melee troops answer an enemy that comes to them.
      if (
        u.order.type === 'idle' &&
        u.melee > 0 &&
        !u.guard &&
        u.nearId >= 0 &&
        !(u.def.cls === 'missile' && u.near > 3)
      ) {
        u.order = { type: 'attack', target: u.nearId };
        u.run = true;
      }
      if (range) giveGround(this, u);
    }
  }
  range(u: BUnit): number {
    return u.def.range * this.setup.sides[u.side].mods.rangeMul;
  }
  gap(u: BUnit, t: BUnit): number {
    return Math.hypot(u.cx - t.cx, u.cz - t.cz);
  }

  private breakUnit(u: BUnit): void {
    u.routs++;
    u.state = u.routs > 1 || u.alive < u.men0 * 0.2 ? 'shattered' : 'routing';
    u.routT = 0;
    u.order = { type: 'idle' };
    u.retreat = null;
    u.melee = 0;
    u.charge = 0;
    u.hidden = false;
    this.release(u);
    this.events.push({ type: 'rout', unit: u.id });
  }

  // ---------- walls ----------

  /** Defenders may march out through their own gates; nobody fights through a closed one. */
  private canSally(u: BUnit): boolean {
    return u.side === 1 && (u.order.type === 'move' || u.state !== 'ready');
  }
  private opening(x: number, sally: boolean, extra = 0): WallHit | null {
    const w = this.field.wall!;
    for (const s of w.segs)
      if (x > s.x0 + 0.6 + extra && x < s.x1 - 0.6 - extra)
        return s.open || (s.kind === 'gate' && sally) ? s : null;
    return null;
  }
  /** If the wall stands between here and there, aim for the best way through instead. */
  steer(
    x: number,
    z: number,
    tx: number,
    tz: number,
    sally: boolean,
    out: { x: number; z: number; via: boolean },
    /** How far from the middle of a gap a fighter may pass: big ones have to keep clear of its sides. */
    room = 4.2,
  ): void {
    out.x = tx;
    out.z = tz;
    out.via = false;
    const w = this.field.wall;
    if (!w || z > w.z === tz > w.z) return;
    let best = 1e9,
      bx = 0;
    const anyOpen = sally || w.segs.some((s) => s.open);
    for (const s of w.segs) {
      const usable = s.open || (s.kind === 'gate' && (sally || !anyOpen));
      if (!usable) continue;
      const mx = (s.x0 + s.x1) / 2,
        v = Math.abs(x - mx) + Math.abs(tx - mx) * 0.6;
      if (v < best) {
        best = v;
        bx = mx;
      }
    }
    if (best > 1e8) return;
    const sgn = z > w.z ? 1 : -1;
    out.via = true;
    const inX = Math.abs(x - bx) < room,
      off = Math.min(3, room * 0.75);
    out.x = inX ? x : bx + clamp(x - bx, -off, off);
    out.z = inX ? w.z - sgn * 4 : w.z + sgn * 3.2;
  }
  private fortress(): void {
    const w = this.field.wall;
    if (!w) return;
    if (!this.units.some((u) => u.side === 1 && u.state === 'ready')) return;
    for (const t of w.towers) {
      t.cd -= DT;
      if (t.cd > 0) continue;
      t.cd = 3.4;
      let best: BUnit | null = null,
        bd = 88;
      for (const u of this.units) {
        if (u.side !== 0 || u.state !== 'ready' || u.hidden) continue;
        const d = Math.hypot(u.cx - t.x, u.cz - w.z);
        if (d < bd) {
          bd = d;
          best = u;
        }
      }
      if (best)
        for (let k = 0; k < 4; k++)
          this.loose(t.x + this.rng.range(-1.5, 1.5), 11, w.z, best, -1, 3.2, UNITS.archers);
    }
  }
  hurtWall(seg: number, dmg: number): void {
    const s = this.field.wall!.segs[seg];
    if (s.open) return;
    s.hp -= dmg;
    if (s.hp <= 0) {
      s.hp = 0;
      s.open = true;
      this.events.push({ type: 'breach', seg });
    }
  }

  // ---------- unit movement ----------

  speed(u: BUnit): number {
    const wood = this.field.inWood(u.cx, u.cz);
    let v = u.run && u.formation !== 'wall' ? u.def.run : u.def.walk;
    v *= 1 - 0.28 * u.fatigue;
    if (wood && !has(u, 'woodsman')) v *= u.def.cls === 'cavalry' && !isElephant(u.def) ? 0.5 : 0.78;
    if (u.formation === 'wall') v *= 0.75;
    return v;
  }
  private readonly sv = { x: 0, z: 0, via: false };

  private moveUnit(u: BUnit): void {
    u.melee = Math.max(0, u.melee - DT);
    u.impactT += DT;
    u.moving = false;
    u.storm = false;
    if (u.state !== 'ready') {
      u.moving = u.state !== 'gone';
      return;
    }
    const o = u.order;
    let tx = u.x,
      tz = u.z,
      go = false,
      stopAt = 0.4;
    if (o.type === 'move') {
      tx = o.x;
      tz = o.z;
      go = true;
    } else if (o.type === 'attack') {
      const t = this.units[o.target];
      const lostSight =
        t.state === 'gone' ||
        (t.state !== 'ready' && (u.guard || this.gap(u, t) > (u.def.cls === 'cavalry' ? 90 : 26)));
      if (lostSight) {
        this.halt(u);
        return;
      }
      const d = this.gap(u, t),
        range = this.range(u);
      if (u.retreat) {
        tx = u.retreat.x;
        tz = u.retreat.z;
        go = true;
        stopAt = 2;
      } else if (standsOff(u)) {
        if (d > range * 0.94) {
          tx = t.cx;
          tz = t.cz;
          go = true;
          stopAt = 1;
        } else if (u.shoot < 0) {
          u.x = u.cx;
          u.z = u.cz;
        }
        if (!go) {
          u.face = angleTo(t.cx - u.cx, t.cz - u.cz);
          return;
        }
      } else {
        tx = t.cx;
        tz = t.cz;
        go = true;
        if (u.melee > 0) {
          // Locked in combat: the line leans into the enemy instead of marching through him.
          u.x += (u.cx - u.x) * 0.1;
          u.z += (u.cz - u.z) * 0.1;
          if (d > 2) {
            u.x += ((tx - u.cx) / d) * DT;
            u.z += ((tz - u.cz) / d) * DT;
          }
          u.charge = 0;
          return;
        }
        const want = angleTo(tx - u.x, tz - u.z),
          off = wrap(want - u.face);
        if (Math.abs(off) > 1.2) {
          u.face = want;
          this.layout(u);
        } else u.face = wrap(u.face + clamp(off, -1.4 * DT, 1.4 * DT));
      }
    } else if (o.type === 'breach') {
      const s = this.field.wall!.segs[o.seg],
        mx = (s.x0 + s.x1) / 2,
        wz = this.field.wall!.z;
      if (s.open || u.ammo <= 0) {
        u.order = { type: 'idle' };
        return;
      }
      if (Math.hypot(u.cx - mx, u.cz - wz) > this.range(u) * 0.95) {
        tx = mx;
        tz = wz;
        go = true;
      } else {
        u.face = angleTo(mx - u.cx, wz - u.cz);
        u.x = u.cx;
        u.z = u.cz;
        return;
      }
    }
    if (!go) {
      u.charge = 0;
      return;
    }
    this.steer(u.x, u.z, tx, tz, this.canSally(u), this.sv);
    const dx = this.sv.x - u.x,
      dz = this.sv.z - u.z,
      d = Math.hypot(dx, dz);
    u.storm = this.sv.via;
    if (d < stopAt && !this.sv.via) {
      if (o.type === 'move') {
        u.order = { type: 'idle' };
        u.x = o.x;
        u.z = o.z;
        if (Math.abs(wrap(u.face - o.face)) > 0.01) {
          u.face = o.face;
          this.layout(u);
        }
      }
      if (u.retreat) turnBack(this, u);
      u.charge = 0;
      return;
    }
    u.moving = true;
    const slope =
      d > 0.1 ? this.field.height(u.x + (dx / d) * 3, u.z + (dz / d) * 3) - this.field.height(u.x, u.z) : 0;
    let v = this.speed(u) * clamp(1 - slope * 0.12, 0.6, 1.12) * clamp(1.12 - (u.lag - 3) / 9, 0.12, 1);
    // A closed gate holds the column until it is broken down.
    if (this.sv.via && d < 0.6) v = 0;
    const m = Math.min(d, v * DT);
    if (d > 1e-4) {
      u.x += (dx / d) * m;
      u.z += (dz / d) * m;
    }
    if (o.type === 'attack' && !u.retreat && u.run && v > u.def.run * 0.55) u.charge += DT;
    else u.charge = Math.max(0, u.charge - DT);
    if (this.field.wall) {
      const w = this.field.wall;
      if (Math.abs(u.z - w.z) < 1 && !this.opening(u.x, this.canSally(u)))
        u.z = w.z + (u.cz > w.z ? 1.2 : -1.2);
    }
  }

  private moveMen(u: BUnit): void {
    const d = u.def,
      s = Math.sin(u.face),
      c = Math.cos(u.face);
    const cav = d.cls === 'cavalry',
      siege = d.cls === 'siege';
    const routing = u.state !== 'ready';
    const spd = this.speed(u);
    const wall = this.field.wall;
    const attacking = u.order.type === 'attack' && !standsOff(u);
    const target = u.order.type === 'attack' ? this.units[u.order.target] : null;
    const close = u.near < 30;
    const hunt = (attacking || u.melee > 0) && !u.guard;
    const leaving = u.order.type === 'move' || u.retreat !== null;
    const reachBase = d.reach + this.rad[u.start] - 0.4;
    const accel = cav ? 3 : siege ? 1.5 : 7;
    const sally = wall !== null && this.canSally(u);
    const big = u.bulk > 1,
      turn = (big ? 2.5 : cav ? 5 : siege ? 1 : 9) * DT,
      extra = 1.6 * extraGirth(d),
      room = big ? 5.2 - extra : 4.2,
      wild = routing && amok(u),
      swerve = wild ? boltsAt(this, u) : 0;
    let lag = 0,
      k = 0;

    for (let i = u.start; i < u.start + u.count; i++) {
      this.atk[i] += DT;
      if (this.st[i] !== ALIVE) {
        this.dead[i] += DT;
        continue;
      }
      const x = this.px[i],
        z = this.pz[i];
      let wx = 0,
        wz = 0,
        cap = spd * 1.35,
        look = u.face,
        fight = false;

      if (this.stun[i] > 0) {
        this.stun[i] -= DT;
        this.vx[i] *= 0.88;
        this.vz[i] *= 0.88;
        this.px[i] += this.vx[i] * DT;
        this.pz[i] += this.vz[i] * DT;
        if (wall) this.collideWall(i, z, sally, extra);
        continue;
      }
      if (routing) {
        const ez = u.side === 0 ? FIELD_D / 2 + 6 : -FIELD_D / 2 - 6;
        this.steer(x, z, x + (x - u.cx) * 0.2 + swerve * Math.abs(ez - z), ez, sally, this.sv, room);
        wx = this.sv.x - x;
        wz = this.sv.z - z;
        cap = d.run * 1.08 * (1 - 0.2 * u.fatigue);
        const l = Math.hypot(wx, wz) || 1;
        wx = (wx / l) * cap;
        wz = (wz / l) * cap;
        if (wild) {
          // Each beast weaves its own way through whoever is there.
          if (!this.sv.via) {
            const a = 0.6 * Math.sin(this.time * 0.9 + i * 2.4),
              ax = wx * Math.cos(a) + wz * Math.sin(a);
            wz = wz * Math.cos(a) - wx * Math.sin(a);
            wx = ax;
          }
          if (u.routT > TRAIT.rampage.after && (this.tick + i) % 10 === 0) trample(this, i, u);
        }
        look = angleTo(wx, wz);
        if (Math.abs(z) > FIELD_D / 2 - 3 && z > 0 === (u.side === 0)) {
          this.st[i] = FLED;
          this.setTarget(i, -1);
          u.alive--;
          continue;
        }
      } else {
        // --- find someone to fight ---
        let t = this.tgt[i];
        if (t >= 0 && this.st[t] !== ALIVE) {
          this.setTarget(i, -1);
          t = -1;
        }
        if (close && !siege && (t < 0 ? (this.tick + i) % 4 === 0 : (this.tick + i) % 24 === 0)) {
          t = this.findEnemy(i, u.side, leaving ? reachBase * 0.8 : hunt ? 11 : reachBase + 1);
          this.setTarget(i, t);
        }
        let toSlot = true;
        if (t >= 0) {
          const dx = this.px[t] - x,
            dz = this.pz[t] - z,
            dist = Math.hypot(dx, dz),
            reach = reachBase + this.rad[t];
          if (dist <= reach) {
            fight = true;
            toSlot = false;
            look = angleTo(dx, dz);
            u.melee = 2.5;
            if (u.hidden) emerge(u);
            if (u.surprise > 0 && u.order.type === 'attack')
              springAmbush(this, u, this.units[this.unit[t]], false);
            if (cav && u.charge > 0.8 && !this.hitDone[i]) {
              this.hitDone[i] = 1;
              if (u.impactT > 6) {
                u.impactT = 0;
                this.events.push({ type: 'charge', x, z });
              }
              this.impact(i, t, u, dx / (dist || 1), dz / (dist || 1));
            } else if (!cav && u.charge > 0.6 && u.impactT > 6) {
              u.impactT = 0;
              this.events.push({ type: 'charge', x, z });
            }
            // Whoever has just thrown a javelin has his sword out sooner than another javelin.
            if (d.range && fightsHand(d) && this.cd[i] > d.interval) this.cd[i] = d.interval;
            this.cd[i] -= DT * (1 - 0.3 * u.fatigue);
            if (this.cd[i] <= 0) {
              this.cd[i] = d.interval * PACE * this.rng.range(0.8, 1.2);
              this.atk[i] = 0;
              this.strike(i, t, u);
            }
            if (this.plough[i] > 0) {
              const p = (this.plough[i] -= DT);
              if (big && Math.floor(p / BEAST.stride) !== Math.floor((p + DT) / BEAST.stride))
                overrun(this, i, u, dx / (dist || 1), dz / (dist || 1), false);
              wx = (dx / dist) * d.run * 0.7;
              wz = (dz / dist) * d.run * 0.7;
            } else if (dist > reach * 0.8 && d.reach < 4) {
              wx = dx * 0.6;
              wz = dz * 0.6;
            }
          } else if (hunt || dist < reach + 1) {
            if (dist > 16) this.setTarget(i, -1);
            else {
              toSlot = false;
              cap = (u.charge > 0 || cav ? d.run : d.run * 0.75) * (1 - 0.28 * u.fatigue);
              this.steer(x, z, this.px[t], this.pz[t], sally, this.sv, room);
              const ex = this.sv.x - x,
                ez = this.sv.z - z,
                l = Math.hypot(ex, ez) || 1;
              wx = (ex / l) * cap;
              wz = (ez / l) * cap;
            }
          }
        }
        if (toSlot) {
          let gx = u.x - c * this.sLat[i] + s * this.sFwd[i],
            gz = u.z + s * this.sLat[i] + c * this.sFwd[i];
          if (hunt && u.melee > 0 && target && target.state !== 'gone') {
            gx = gx * 0.5 + target.cx * 0.5;
            gz = gz * 0.5 + target.cz * 0.5;
          }
          if (wall && gz > wall.z !== u.z > wall.z) gz = wall.z + (u.z > wall.z ? 2.2 : -2.2);
          this.steer(x, z, gx, gz, sally, this.sv, room);
          const ex = this.sv.x - x,
            ez = this.sv.z - z,
            l = Math.hypot(ex, ez);
          const off = Math.hypot(gx - x, gz - z);
          lag += Math.min(off, 25);
          k++;
          if (off > 6 && !siege) cap = Math.max(cap, d.walk * 1.8);
          if (l > 0.12) {
            const v = Math.min(cap, l * 2.6);
            wx = (ex / l) * v;
            wz = (ez / l) * v;
          }
          if (wall && u.storm && u.side === 0 && (!cav || isElephant(d)) && !siege) this.batter(i, x, z, u);
          if (l > 1.4 && Math.hypot(wx, wz) > 0.8) look = angleTo(wx, wz);
        }
        if (!fight && d.range && u.melee <= 0) this.shootMan(i, u, x, z);
      }

      const a = Math.min(1, accel * DT);
      this.vx[i] += (wx - this.vx[i]) * a;
      this.vz[i] += (wz - this.vz[i]) * a;
      this.px[i] = clamp(x + this.vx[i] * DT, -FIELD_W / 2 + 1, FIELD_W / 2 - 1);
      this.pz[i] = clamp(z + this.vz[i] * DT, -FIELD_D / 2 + 1, FIELD_D / 2 - 1);
      if (wall) this.collideWall(i, z, sally, extra);
      this.yaw[i] = wrap(this.yaw[i] + clamp(wrap(look - this.yaw[i]), -turn, turn));
    }
    u.lag = k ? lag / k : 0;
    if (u.melee <= 0 && u.impactT > 7) for (let i = u.start; i < u.start + u.count; i++) this.hitDone[i] = 0;
  }

  private collideWall(i: number, oldZ: number, sally: boolean, extra: number): void {
    const w = this.field.wall!,
      z = this.pz[i];
    if (Math.abs(z - w.z) > 1.4 && z > w.z === oldZ > w.z) return;
    if (this.opening(this.px[i], sally, extra)) return;
    this.pz[i] = w.z + (oldZ > w.z ? 1.45 : -1.45);
  }
  private batter(i: number, x: number, z: number, u: BUnit): void {
    const w = this.field.wall!;
    if (z < w.z || z > w.z + 5) return;
    const k = w.segs.findIndex((s) => s.kind === 'gate' && !s.open && x > s.x0 - 1 && x < s.x1 + 1);
    if (k < 0) return;
    this.hurtWall(k, 0.55 * DT * ramming(u.def) * gateForce(u));
    if (this.atk[i] > 1.4 + (i % 7) * 0.1) this.atk[i] = 0;
  }

  // ---------- combat ----------

  private findEnemy(i: number, side: 0 | 1, r: number): number {
    const x = this.px[i],
      z = this.pz[i];
    // Distances count to where a man's body would end, so a beast is found from further away.
    const s = r + this.maxExtra;
    const x0 = Math.max(0, ((x - s + FIELD_W / 2) / GC) | 0),
      x1 = Math.min(GX - 1, ((x + s + FIELD_W / 2) / GC) | 0);
    const z0 = Math.max(0, ((z - s + FIELD_D / 2) / GC) | 0),
      z1 = Math.min(GZ - 1, ((z + s + FIELD_D / 2) / GC) | 0);
    const w = this.field.wall;
    let best = -1,
      bd = r;
    for (let gz = z0; gz <= z1; gz++) {
      // Rows are contiguous in the grid, so one scan covers the whole x span.
      const a = this.cellStart[gz * GX + x0],
        b = this.cellStart[gz * GX + x1 + 1];
      for (let k = a; k < b; k++) {
        const j = this.cellItems[k];
        const o = this.units[this.unit[j]];
        if (o.side === side || o.hidden) continue;
        const dx = this.px[j] - x,
          dz = this.pz[j] - z;
        const d = Math.hypot(dx, dz) - (o.bulk - 1) / 2 + (this.pressure[j] * 0.7) / o.bulk;
        if (d < bd) {
          if (w && z > w.z !== this.pz[j] > w.z && !this.opening((x + this.px[j]) / 2, false)) continue;
          bd = d;
          best = j;
        }
      }
    }
    return best;
  }

  /** 0 = front, 1 = flank, 2 = rear, from the defender's point of view. */
  aspect(i: number, t: number): 0 | 1 | 2 {
    const dx = this.px[i] - this.px[t],
      dz = this.pz[i] - this.pz[t],
      l = Math.hypot(dx, dz) || 1;
    const dot = (Math.sin(this.yaw[t]) * dx + Math.cos(this.yaw[t]) * dz) / l;
    return dot > 0.35 ? 0 : dot > -0.45 ? 1 : 2;
  }
  unitAspect(t: BUnit, x: number, z: number): 0 | 1 | 2 {
    const dx = x - t.cx,
      dz = z - t.cz,
      l = Math.hypot(dx, dz) || 1;
    const dot = (Math.sin(t.face) * dx + Math.cos(t.face) * dz) / l;
    return dot > 0.25 ? 0 : dot > -0.5 ? 1 : 2;
  }

  private strike(i: number, t: number, u: BUnit): void {
    const e = this.units[this.unit[t]],
      mods = this.setup.sides[u.side].mods,
      d = u.def,
      ed = e.def;
    const heat = u.impactT < HEAT ? (1 - u.impactT / HEAT) * d.charge * mods.chargeMul : 0;
    const cavT = ed.cls === 'cavalry';
    let a =
      d.atk +
      mods.atk +
      u.xp * 2 +
      heat * 0.7 -
      u.fatigue * 9 +
      (cavT ? d.vsCav * spearFear(ed) : 0) +
      (u.formation === 'wall' ? -6 : 0);
    a += attackEdge(u);
    a += clamp(
      (this.field.height(this.px[i], this.pz[i]) - this.field.height(this.px[t], this.pz[t])) * 6,
      -5,
      5,
    );
    const asp = e.state === 'ready' ? this.aspect(i, t) : 2;
    const def =
      (ed.def + e.xp * 2 + (e.formation === 'wall' ? 12 : 0) + (e.formation === 'loose' ? -6 : 0)) *
      (asp === 0 ? 1 : asp === 1 ? 0.55 : 0.2) *
      (1 - e.shock * STEALTH.shockDefence);
    if (this.unitAspect(e, this.px[i], this.pz[i]) === 2)
      e.flanked = Math.min(1.4, e.flanked + 1.1 / (e.men0 * e.bulk));
    else if (this.unitAspect(e, this.px[i], this.pz[i]) === 1 && asp > 0)
      e.flanked = Math.min(0.7, e.flanked + 0.5 / (e.men0 * e.bulk));
    if (this.rng.next() > LANDS * clamp(0.105 + (a - def) * 0.004, 0.025, 0.42)) return;
    this.damage(
      t,
      (d.dmg + heat * 0.12 + (cavT ? d.vsCav * 0.35 * spearFear(ed) : 0)) * this.rng.range(0.45, 1.95),
      d.ap,
      u,
    );
    if (this.rng.next() < 0.25)
      this.events.push({ type: 'hit', x: this.px[t], z: this.pz[t], cav: d.cls === 'cavalry' });
  }

  /** First contact of a charging rider. */
  private impact(i: number, t: number, u: BUnit, dx: number, dz: number): void {
    const e = this.units[this.unit[t]],
      mods = this.setup.sides[u.side].mods;
    const front = e.state === 'ready' && this.aspect(i, t) === 0;
    const braced = front && stopsHorse(e.def) && !e.moving;
    const force = u.def.charge * mods.chargeMul * SHOCK;
    if (braced) {
      const hit = (e.def.dmg + e.def.vsCav * 1.15 * spearFear(u.def)) * SHOCK;
      this.damage(i, hit * this.rng.range(0.7, 1.3), 0.45, e);
      if (isElephant(u.def)) {
        this.plough[i] = driveTime(u, true, true);
        overrun(this, i, u, dx, dz, true);
        return;
      }
      this.vx[i] *= 0.1;
      this.vz[i] *= 0.1;
      if (this.rng.chance(0.35)) this.damage(t, force * 0.5, 0.2, u);
      return;
    }
    if (e.def.cls === 'cavalry') {
      this.damage(t, force * 0.7 * this.rng.range(0.5, 1.2), 0.3, u);
      return;
    }
    if (u.bulk > 1) {
      this.plough[i] = driveTime(u, front, false);
      overrun(this, i, u, dx, dz, false);
      return;
    }
    this.plough[i] = front ? 0.3 : 0.7;
    if (!front) e.flanked = Math.min(1.4, e.flanked + 2.4 / e.men0);
    if (this.rng.chance(front ? 0.62 : 0.88)) {
      this.stun[t] = this.rng.range(0.7, 1.5);
      this.vx[t] = dx * 5;
      this.vz[t] = dz * 5;
      this.damage(t, force * this.rng.range(0.7, 1.4), 0.35, u);
    }
  }

  damage(t: number, dmg: number, ap: number, by: BUnit | null): void {
    if (this.st[t] !== ALIVE) return;
    const e = this.units[this.unit[t]];
    const armor = clamp((e.def.armor * this.setup.sides[e.side].mods.armorMul) / 100, 0, 0.8);
    this.hp[t] -= dmg * (ap + (1 - ap) * (1 - armor));
    if (this.hp[t] > 0) return;
    this.st[t] = DEAD;
    this.dead[t] = 0;
    // A stray missile that finds a hidden regiment gives it away.
    if (e.hidden) discover(this, e);
    this.setTarget(t, -1);
    e.alive--;
    e.recent += 1 / e.men0;
    if (by && by.side !== e.side) {
      by.kills++;
      by.killsRecent += 1 / (by.men0 * by.bulk);
    }
    this.events.push({ type: 'death', x: this.px[t], z: this.pz[t] });
    if (e.alive <= 0) {
      e.state = 'gone';
      if (e.general) {
        this.generalDead[e.side] = true;
        this.generalDeadAt[e.side] = this.time;
        this.events.push({ type: 'general', side: e.side });
      }
    }
  }

  // ---------- missiles ----------

  private shootMan(i: number, u: BUnit, x: number, z: number): void {
    this.cd[i] -= DT;
    if (this.cd[i] > 0 || u.ammo <= 0) return;
    const breach = u.order.type === 'breach' && !u.moving ? u.order.seg : -1;
    if (breach < 0 && u.shoot < 0) return;
    const onTheMove = this.vx[i] ** 2 + this.vz[i] ** 2 > 1;
    if (onTheMove && !shootsMoving(u)) return;
    if (u.hidden) emerge(u);
    if (u.surprise > 0 && u.shoot >= 0) springAmbush(this, u, this.units[u.shoot], true);
    this.cd[i] = u.def.reload * this.rng.range(0.85, 1.2) * (1 + 0.25 * u.fatigue);
    this.atk[i] = 0;
    u.ammo = Math.max(0, u.ammo - 1 / Math.max(1, u.alive));
    const y = this.field.height(x, z) + 1.6;
    if (breach >= 0) {
      const s = this.field.wall!.segs[breach];
      this.addShot(
        x,
        y + 1,
        z,
        (s.x0 + s.x1) / 2 + this.rng.range(-5, 5),
        3,
        this.field.wall!.z,
        u.id,
        shotOf(u.def),
        this.rng.chance(0.8) ? breach : -1,
        shotOf(u.def) === BOLT ? arcOf(u.def) : 0.2,
      );
    } else
      this.loose(
        x,
        y,
        z,
        this.units[u.shoot],
        u.id,
        u.def.scatter *
          (u.formation === 'loose' ? 1.05 : 1) *
          (1 - u.xp * 0.03) *
          (onTheMove && has(u, 'parthian') ? TRAIT.parthian.scatter : 1),
        u.def,
      );
    if (this.rng.next() < (u.def.cls === 'siege' ? 1 : 0.08))
      this.events.push({ type: 'loose', x, z, siege: u.def.cls === 'siege' });
  }
  private loose(x: number, y: number, z: number, t: BUnit, from: number, scatter: number, by: UnitDef): void {
    const kind = shotOf(by);
    let j = -1;
    for (let k = 0; k < 8 && j < 0; k++) {
      const c = t.start + this.rng.int(t.count);
      if (this.st[c] === ALIVE) j = c;
    }
    if (j < 0) return;
    const d = Math.hypot(this.px[j] - x, this.pz[j] - z);
    const T = clamp(d / SHOT_SPEED[kind], 0.4, 6);
    const e = (scatter * d) / 100;
    const g = (): number => (this.rng.next() + this.rng.next() + this.rng.next() - 1.5) * 1.6;
    const tx = this.px[j] + this.vx[j] * T * 0.85 + g() * e,
      tz = this.pz[j] + this.vz[j] * T * 0.85 + g() * e;
    this.addShot(x, y, z, tx, this.field.height(tx, tz) + (kind ? 0 : 0.9), tz, from, kind, -1, arcOf(by));
  }
  private addShot(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    from: number,
    kind: Shot,
    seg: number,
    arc: number,
  ): void {
    const s = this.shots;
    if (s.n >= MAX_SHOTS) return;
    const k = s.n++,
      d = Math.hypot(x1 - x0, z1 - z0);
    s.x0[k] = x0;
    s.y0[k] = y0;
    s.z0[k] = z0;
    s.x1[k] = x1;
    s.y1[k] = y1;
    s.z1[k] = z1;
    s.t[k] = 0;
    s.T[k] = clamp(d / SHOT_SPEED[kind], 0.4, 6);
    s.arc[k] = d * arc;
    s.from[k] = from;
    s.kind[k] = kind;
    s.seg[k] = seg;
  }
  private flyShots(): void {
    const s = this.shots;
    for (let k = 0; k < s.n; k++) {
      s.t[k] += DT;
      if (s.t[k] < s.T[k]) continue;
      this.land(k);
      const l = --s.n;
      if (k < l)
        for (const a of [s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, s.t, s.T, s.arc, s.from, s.kind, s.seg])
          a[k] = a[l];
      k--;
    }
  }
  private land(k: number): void {
    const s = this.shots,
      x = s.x1[k],
      z = s.z1[k],
      by = s.from[k] >= 0 ? this.units[s.from[k]] : null;
    const def = by ? by.def : UNITS.archers;
    if (s.kind[k] !== ARROW) {
      this.events.push({ type: s.kind[k] === BOLT ? 'bolt' : 'stone', x, z });
      if (s.seg[k] >= 0) {
        const gate = this.field.wall!.segs[s.seg[k]].kind === 'gate';
        this.hurtWall(s.seg[k], breachDamage(def) * (gate && by ? gateForce(by) : 1));
        return;
      }
      const blast = def.blast ?? BLAST;
      this.around(x, z, blast + this.maxExtra, (j, dist) => {
        const e = this.units[this.unit[j]],
          d = Math.max(0, dist - extraGirth(e.def));
        if (d > blast) return;
        e.fired = Math.min(1.5, e.fired + 0.25);
        if (!this.rng.chance(0.5 - d * 0.12 * (BLAST / blast))) return;
        if (e.bulk > 1) {
          this.damage(j, def.mdmg * this.rng.range(0.6, 1.3), def.ap, by);
          return;
        }
        const l = dist || 1;
        this.stun[j] = 1.2;
        this.vx[j] = ((this.px[j] - x) / l) * 6;
        this.vz[j] = ((this.pz[j] - z) / l) * 6;
        this.damage(j, def.mdmg * this.rng.range(0.6, 1.3), def.ap, by);
      });
      return;
    }
    let best = -1,
      bd = 1.15;
    this.around(x, z, 1.15 + this.maxExtra, (j, dist) => {
      const d = dist - extraGirth(this.units[this.unit[j]].def);
      if (d > 1.15) return;
      if (d - this.rad[j] * 0.5 < bd) {
        bd = d - this.rad[j] * 0.5;
        best = j;
      }
    });
    if (best < 0) return;
    const e = this.units[this.unit[best]];
    const dx = s.x0[k] - x,
      dz = s.z0[k] - z,
      l = Math.hypot(dx, dz) || 1;
    const front = (Math.sin(this.yaw[best]) * dx + Math.cos(this.yaw[best]) * dz) / l > 0.2;
    let p = 0.86;
    if (front && e.def.cls !== 'missile' && e.def.cls !== 'cavalry') p -= 0.12 + e.def.def * 0.004;
    if (e.formation === 'wall' && front) p -= 0.28;
    if (this.field.inWood(x, z)) p *= 0.55;
    e.fired = Math.min(1.5, e.fired + 3 / (e.men0 * e.bulk));
    if (this.rng.next() < p) this.damage(best, def.mdmg * this.rng.range(0.7, 1.3), def.ap, by);
  }
  around(x: number, z: number, r: number, fn: (j: number, d: number) => void): void {
    const x0 = Math.max(0, ((x - r + FIELD_W / 2) / GC) | 0),
      x1 = Math.min(GX - 1, ((x + r + FIELD_W / 2) / GC) | 0);
    const z0 = Math.max(0, ((z - r + FIELD_D / 2) / GC) | 0),
      z1 = Math.min(GZ - 1, ((z + r + FIELD_D / 2) / GC) | 0);
    for (let gz = z0; gz <= z1; gz++)
      for (let k = this.cellStart[gz * GX + x0]; k < this.cellStart[gz * GX + x1 + 1]; k++) {
        const j = this.cellItems[k];
        if (this.st[j] !== ALIVE) continue;
        const d = Math.hypot(this.px[j] - x, this.pz[j] - z);
        if (d <= r) fn(j, d);
      }
  }

  // ---------- crowding ----------

  private buildGrid(): void {
    const cs = this.cellStart;
    cs.fill(0);
    for (let i = 0; i < this.n; i++) {
      if (this.st[i] !== ALIVE) {
        this.cellOf[i] = -1;
        continue;
      }
      const c =
        clamp(((this.pz[i] + FIELD_D / 2) / GC) | 0, 0, GZ - 1) * GX +
        clamp(((this.px[i] + FIELD_W / 2) / GC) | 0, 0, GX - 1);
      this.cellOf[i] = c;
      cs[c + 1]++;
    }
    for (let c = 0; c < GX * GZ; c++) cs[c + 1] += cs[c];
    const fill = this.fill;
    fill.set(cs);
    for (let i = 0; i < this.n; i++) if (this.cellOf[i] >= 0) this.cellItems[fill[this.cellOf[i]]++] = i;
  }
  private readonly fill = new Int32Array(GX * GZ + 1);

  private separate(): void {
    const cs = this.cellStart,
      it = this.cellItems,
      px = this.px,
      pz = this.pz;
    for (let i = 0; i < this.n; i++) {
      const c = this.cellOf[i];
      if (c < 0 || this.st[i] !== ALIVE) continue;
      const gx = c % GX,
        gz = (c / GX) | 0,
        ri = this.rad[i];
      const x1 = Math.min(GX - 1, gx + 1);
      for (let row = gz; row <= Math.min(GZ - 1, gz + 1); row++) {
        const from = row === gz ? gx : Math.max(0, gx - 1);
        const a = cs[row * GX + from],
          b = cs[row * GX + x1 + 1];
        for (let k = a; k < b; k++) {
          const j = it[k];
          if (this.st[j] !== ALIVE || (this.cellOf[j] === c && j <= i)) continue;
          const dx = px[j] - px[i],
            dz = pz[j] - pz[i],
            min = ri + this.rad[j],
            d2 = dx * dx + dz * dz;
          if (d2 >= min * min) continue;
          this.shove(i, j, Math.sqrt(d2));
        }
      }
    }
    if (this.beasts.length) keepApart(this, this.beasts);
    if (this.field.wall)
      for (let i = 0; i < this.n; i++)
        if (this.st[i] === ALIVE) {
          const u = this.units[this.unit[i]];
          this.collideWall(i, this.oz[i], this.canSally(u), 1.6 * extraGirth(u.def));
        }
  }
  /** Whether the pass above compares these two. */
  adjacent(i: number, j: number): boolean {
    const a = this.cellOf[i],
      b = this.cellOf[j];
    return Math.abs((a % GX) - (b % GX)) <= 1 && Math.abs(((a / GX) | 0) - ((b / GX) | 0)) <= 1;
  }
  /** Push two overlapping fighters apart, the lighter one more. `dist` is between their centres. */
  shove(i: number, j: number, dist: number): void {
    const min = this.rad[i] + this.rad[j];
    if (dist >= min) return;
    const { px, pz } = this,
      ui = this.units[this.unit[i]],
      uj = this.units[this.unit[j]],
      d = dist || 0.01;
    let push = (min - d) * (ui.side !== uj.side ? 0.55 : ui === uj ? 0.4 : 0.22);
    if (ui.state !== 'ready' || uj.state !== 'ready') push *= 0.4;
    const mi = ui.def.mass,
      mj = uj.def.mass,
      wi = mj / (mi + mj),
      nx = (px[j] - px[i]) / d,
      nz = (pz[j] - pz[i]) / d;
    px[i] -= nx * push * wi;
    pz[i] -= nz * push * wi;
    px[j] += nx * push * (1 - wi);
    pz[j] += nz * push * (1 - wi);
  }

  // ---------- result ----------

  ready(side: 0 | 1): number {
    let n = 0;
    for (const u of this.units) if (u.side === side && u.state === 'ready') n += u.alive;
    return n;
  }
  private checkEnd(): void {
    const a = this.ready(0),
      b = this.ready(1);
    if (this.time > 3000) {
      this.finish(1);
      return;
    }
    if (a && b) {
      this.endT = 0;
      return;
    }
    this.endT += DT;
    if (this.endT > 2.5) this.finish(a > 0 ? 0 : b > 0 ? 1 : 1);
  }
  /** The given side gives up the field. */
  concede(side: 0 | 1): void {
    this.finish((1 - side) as 0 | 1);
  }
  private finish(w: 0 | 1): void {
    this.winner = w;
    this.phase = 'over';
    for (const u of this.units) u.hidden = false;
  }

  losses(side: 0 | 1): number {
    let n = 0;
    for (let i = 0; i < this.n; i++) if (this.st[i] === DEAD && this.units[this.unit[i]].side === side) n++;
    return n;
  }
  outcome(): BattleOutcome {
    const men: Record<number, number> = {},
      losses: [number, number] = [0, 0],
      kills: [number, number] = [0, 0];
    for (const u of this.units) {
      let out = 0,
        dead = 0;
      for (let i = u.start; i < u.start + u.count; i++)
        if (this.st[i] === DEAD) dead++;
        else out++;
      // Whoever holds the field recovers some of the wounded; the beaten side loses stragglers.
      const back = u.side === this.winner ? Math.round(dead * 0.25) : -Math.round(out * 0.12);
      const total = clamp(out + back, 0, u.men0);
      kills[u.side] += u.kills;
      losses[u.side] += u.men0 - total;
      if (!u.general) men[u.regId] = total;
    }
    return { winner: this.winner, men, kills, losses, generalDead: [...this.generalDead], auto: false };
  }
}
type WallHit = import('./field').WallSeg;
