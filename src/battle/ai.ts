import { clamp } from '../core/noise';
import { Rng } from '../core/rng';
import { charge, elusive, leadRiders, leadThrowers, shootsFirst, throwsClose } from './ai-shooters';
import { FIELD_D, FIELD_W } from './field';
import { isElephant, stopsHorse } from './kinds';
import { angleTo, HOME, type BattleSim, type BUnit } from './sim';
import { coverOf, STEALTH } from './stealth';
import { has } from './traits';

const isFoot = (u: BUnit): boolean => u.def.cls === 'infantry' || u.def.cls === 'spear';
const isHorse = (u: BUnit): boolean => u.def.cls === 'cavalry';

/** Longest an ambush waits for the enemy to come within reach. */
const AMBUSH_PATIENCE = 150;

/**
 * Commands one side of a battle. Call update() about once a second of battle time. It must only ever look at
 * enemies through visible(), so that it knows no more than a player would.
 */
export class BattleAI {
  private readonly stage = new Map<
    number,
    { goal: 'flank' | 'charge' | 'reform'; target: number; until: number }
  >();
  private readonly lane = new Map<number, number>();
  private committed = false;
  private firstShot = -1;
  /** Regiments lying in wait, apart from the line. */
  readonly waiting = new Set<BUnit>();
  /** Until when a regiment that has just sprung an ambush keeps to its target. */
  private readonly sprung = new Map<number, number>();
  private lineFought = -1;
  /** Places in the woods worth searching, and those already seen to be empty. */
  private readonly haunts: { x: number; z: number }[] = [];
  private readonly searched = new Set<number>();
  private readonly searching = new Map<number, number>();

  constructor(
    private readonly sim: BattleSim,
    private readonly side: 0 | 1,
  ) {
    const f = sim.field;
    for (let j = 0; j < f.nz; j += 4)
      for (let i = 0; i < f.nx; i += 4)
        if (f.wood[j * f.nx + i]) this.haunts.push({ x: i * 4 - FIELD_W / 2, z: j * 4 - FIELD_D / 2 });
    if (sim.phase === 'deploy' && side === 1 && !f.wall) this.layAmbush();
    for (const u of sim.units) if (u.side === side) this.lane.set(u.id, u.x);
  }

  update(): void {
    const { sim, side } = this;
    if (sim.phase !== 'fight') return;
    const foes = this.visible();
    if (this.waiting.size) this.tendAmbush(foes);
    const mine = sim.units.filter((u) => u.side === side && u.state === 'ready' && !this.waiting.has(u));
    if (!mine.length) return;
    if (!foes.length) {
      // Attackers go looking for a hidden enemy. Defenders let him come, up to a point.
      if (side === 0 || (!sim.field.wall && (this.committed || sim.time > 200))) this.search(mine);
      return;
    }
    const dir = side === 0 ? -1 : 1; // direction of the enemy along z
    const wall = sim.field.wall;
    const breached = !wall || wall.segs.some((s) => s.open);
    const foot = mine.filter(isFoot),
      // Outside a city, riders who shoot can only do what archers do until there is a way in.
      bows = mine.filter(
        (u) => u.def.cls === 'missile' || (side === 0 && !breached && isHorse(u) && shootsFirst(u)),
      ),
      horse = mine.filter((u) => isHorse(u) && !u.general),
      guns = mine.filter((u) => u.def.cls === 'siege');
    const gen = mine.find((u) => u.general);
    // Riders who only come to shoot do not mean that the armies have met.
    const real = foes.filter((f) => !elusive(f)),
      army = real.length ? real : foes;
    const gap = (a: BUnit): number => Math.min(...army.map((f) => sim.gap(a, f)));
    // Javelin men run ahead of the line, which does not follow them in.
    const solid = foot.filter((u) => !shootsFirst(u)),
      line = solid.length ? solid : foot;
    const lineDist = line.length ? Math.min(...line.map(gap)) : Math.min(...mine.map(gap));

    const shoot = (us: BUnit[]): number =>
      us.reduce(
        (n, u) =>
          n +
          (u.ammo > 0 && u.def.range && !has(u, 'volley') ? u.alive * u.def.mdmg * (u.ammo / u.maxAmmo) : 0),
        0,
      );
    const myFire = shoot(mine),
      theirFire = shoot(foes);
    const hurt = mine.some((u) => u.fired > 0.15);
    if (hurt && this.firstShot < 0) this.firstShot = sim.time;

    if (!this.committed) {
      if (side === 0) {
        // Attackers soften the enemy first if they out-shoot him, but never for long.
        const patience = wall
          ? guns.some((g) => g.ammo > 0)
            ? 170
            : 12
          : myFire > theirFire * 1.15
            ? 75
            : 0;
        const reached = lineDist < 105;
        if (reached && (this.firstShot >= 0 ? sim.time - this.firstShot : sim.time - 45) > patience)
          this.committed = true;
        if (wall && breached && guns.length) this.committed = true;
        if (lineDist < 42 || sim.time > (wall ? 260 : 170)) this.committed = true;
      } else {
        // Defenders keep their ground until the enemy closes in or shoots them to pieces.
        if (lineDist < 40) this.committed = true;
        else if (!wall && this.firstShot >= 0 && theirFire > myFire * 1.2 && sim.time - this.firstShot > 18)
          this.committed = true;
        else if (!wall && sim.time > 200) this.committed = true;
      }
    }

    const claimed = new Map<number, number>();
    for (const u of mine)
      if (u.order.type === 'attack') claimed.set(u.order.target, (claimed.get(u.order.target) ?? 0) + 1);

    // --- foot ---
    for (const u of foot) {
      if (
        u.order.type === 'attack' &&
        sim.units[u.order.target].state === 'ready' &&
        (u.melee > 0 ||
          sim.time < (this.sprung.get(u.id) ?? 0) ||
          ((wall || !shootsFirst(u)) && sim.gap(u, sim.units[u.order.target]) < 40))
      )
        continue;
      if (!wall && shootsFirst(u)) {
        leadThrowers(sim, u, foes, foot, claimed, this.committed || (side === 0 && lineDist < 115));
        continue;
      }
      const d = gap(u);
      const inside = !wall || side === 0 || foes.some((f) => f.cz < wall.z + 3 && sim.gap(u, f) < 60);
      if (this.committed && (side === 1 ? inside && (d < 60 || !wall) : true)) {
        const t = this.pick(
          u,
          foes,
          claimed,
          (f) =>
            (isHorse(f) ? (elusive(f) ? 120 : stopsHorse(u.def) ? -8 : f.bulk > 1 ? 10 : 45) : 0) +
            (wall && side === 1 && f.cz > wall.z ? 400 : 0),
        );
        if (t) {
          claimed.set(t.id, (claimed.get(t.id) ?? 0) + 1);
          // From hiding, rush in before walking gives the regiment away.
          const near = sim.gap(u, t) < (u.hidden ? 62 : 48);
          sim.orderAttack(u, t, near || (wall !== null && side === 0) || u.fired > 0.4);
        }
      } else if (side === 0 && !wall) {
        // Walk the line up together and stop short of contact.
        const line = foes.some((f) => !isHorse(f)) ? foes.filter((f) => !isHorse(f)) : foes;
        const front = Math.max(...line.map((f) => f.cz * dir * -1), -200) * -dir;
        const z = front - dir * 72;
        if ((z - u.cz) * dir > 10 && u.order.type !== 'move')
          sim.orderMove(u, this.lane.get(u.id)!, z, HOME[side], undefined, false);
      } else if (side === 1 && d < 26) {
        const t = this.pick(
          u,
          foes.filter((f) => !wall || f.cz < wall.z + 2),
          claimed,
          () => 0,
        );
        if (t) sim.orderAttack(u, t);
      }
    }

    // --- bows ---
    for (const u of bows) {
      const near = foes
        .filter((f) => f.def.cls !== 'missile' && f.def.cls !== 'siege')
        .sort((a, b) => sim.gap(u, a) - sim.gap(u, b))[0];
      const nd = near ? sim.gap(u, near) : 999;
      if (!wall && throwsClose(u)) {
        leadThrowers(sim, u, foes, foot, claimed, this.committed || (side === 0 && lineDist < 115));
        continue;
      }
      const covered = !wall || side === 0 || (near && near.cz < wall.z);
      if (u.ammo <= 0) {
        // Out of arrows: join in only when the line is already winning.
        if (foot.length === 0 || (this.committed && (sim.time > 240 || foes.every((f) => f.melee > 0)))) {
          const t = this.pick(u, foes, claimed, () => 0);
          if (t && u.order.type !== 'attack') sim.orderAttack(u, t);
        }
        continue;
      }
      if (near && nd < 26 && covered && near.melee <= 0 && u.melee <= 0 && Math.abs(u.cz) < 130) {
        if (u.order.type !== 'move')
          sim.orderMove(u, u.cx + (u.cx - near.cx) * 0.4, u.cz - dir * 42, HOME[side], undefined, true);
        continue;
      }
      const range = sim.range(u) * 0.86,
        d = gap(u);
      if (side === 0 || this.committed) {
        if (d > range && u.order.type === 'idle') {
          const f = army.slice().sort((a, b) => sim.gap(u, a) - sim.gap(u, b))[0],
            k = (d - range + 4) / d;
          let z = u.cz + (f.cz - u.cz) * k;
          if (wall && side === 0) z = Math.max(z, wall.z + 48);
          if (wall && side === 1) z = Math.min(z, wall.z - 14);
          if (Math.abs(z - u.cz) > 3 || !wall)
            sim.orderMove(
              u,
              u.cx + (f.cx - u.cx) * k,
              z,
              angleTo(f.cx - u.cx, f.cz - u.cz),
              undefined,
              d - range > 40,
            );
        }
      }
    }

    // --- engines ---
    for (const u of guns) {
      if (u.ammo <= 0) continue;
      if (wall && side === 0 && !breached) {
        if (u.order.type === 'breach') continue;
        let best = -1,
          bd = 1e9;
        wall.segs.forEach((s, i) => {
          if (s.kind !== 'gate') return;
          const d = Math.abs((s.x0 + s.x1) / 2 - u.cx);
          if (d < bd) {
            bd = d;
            best = i;
          }
        });
        if (best >= 0) sim.orderBreach(u, best);
      } else if (side === 0 && gap(u) > sim.range(u) * 0.9 && u.order.type === 'idle')
        sim.orderMove(u, u.cx, u.cz + dir * 30, HOME[side]);
    }

    // --- horse ---
    const battleOn = foot.some((u) => u.melee > 0) || foot.length === 0,
      go = battleOn || (this.committed && lineDist < 60);
    for (const u of horse) {
      if (bows.includes(u)) continue;
      if (shootsFirst(u) && !wall) this.riders(u, foes, go, claimed);
      else {
        // Defenders of a city shoot from behind the wall until someone is through it.
        if (wall && side === 1 && !foes.some((f) => f.cz < wall.z + 3)) continue;
        if (u.def.range && go) u.fireAtWill = false;
        this.cavalry(u, foes, go, claimed);
      }
    }

    // --- general ---
    if (gen) {
      const winning = sim.ready(side) > foes.reduce((n, f) => n + f.alive, 0) * 1.8;
      const shaky = mine.filter((u) => u.melee > 0 && u.morale < 24 && sim.gap(u, gen) < 65).length;
      if (shaky >= 1 && battleOn) sim.rally(side);
      const near = foes.slice().sort((a, b) => sim.gap(gen, a) - sim.gap(gen, b))[0];
      if (
        mine.every((u) => u === gen || u.def.cls === 'siege') ||
        (winning && near && near.melee > 0 && !stopsHorse(near.def))
      ) {
        if (near) sim.orderAttack(gen, near);
      } else if (gen.order.type !== 'attack' || !battleOn) {
        const group = foot.length ? foot : mine.filter((u) => u !== gen);
        if (group.length) {
          const x = group.reduce((n, u) => n + u.cx, 0) / group.length,
            z = group.reduce((n, u) => n + u.cz, 0) / group.length - dir * 34;
          if (Math.hypot(gen.cx - x, gen.cz - z) > 18 && gen.order.type === 'idle')
            sim.orderMove(gen, x, z, HOME[side], undefined, false);
        }
      }
    }
  }

  /** The enemies this side can see. */
  private visible(): BUnit[] {
    return this.sim.units.filter((u) => u.side !== this.side && u.state === 'ready' && !u.hidden);
  }

  // ---------- ambushes ----------

  /** Sometimes post a regiment or two in woods beside the line, more often on a wooded field. */
  private layAmbush(): void {
    const { sim, side } = this,
      rng = new Rng(sim.setup.seed ^ 0xa3b5);
    if (!rng.chance(sim.setup.forest ? 0.75 : 0.3)) return;
    const own = sim.units.filter((u) => u.side === side);
    // Leave an army alone that someone has already moved out of its zone.
    if (own.some((u) => !sim.inDeployZone(side, u.z))) return;
    const foot = own.filter(isFoot),
      strikers = foot.filter((u) => u.def.cls === 'infantry'),
      horse = own.filter((u) => isHorse(u) && !u.general);
    const want = Math.min(2, Math.floor((foot.length + horse.length) / 4));
    rng.shuffle(strikers);
    rng.shuffle(horse);
    const woods = (a: BUnit, b: BUnit): number => Number(has(b, 'woodsman')) - Number(has(a, 'woodsman'));
    strikers.sort(woods);
    horse.sort(woods);
    const pool = strikers.flatMap((u, i) => (horse[i] ? [u, horse[i]] : [u])).slice(0, want);
    if (!pool.length || foot.length < 3) return;
    sim.deploy(side, pool);
    const line = foot.filter((u) => !pool.includes(u)),
      edge = Math.max(...line.map((u) => Math.abs(u.x) + sim.width(u) / 2), 20);
    const posted: BUnit[] = [];
    for (const u of pool) {
      let best: { x: number; z: number } | null = null,
        bv = 70;
      for (const h of this.haunts) {
        if (!sim.inDeployZone(side, h.z) || Math.abs(h.x) < edge + 8) continue;
        const v = Math.abs(h.x) - edge + (Math.abs(h.z) - 44) * 0.6 + rng.range(0, 12);
        if (v >= bv || !this.fits(u, h.x, h.z)) continue;
        if (posted.some((o) => Math.hypot(o.x - h.x, o.z - h.z) < o.radius + u.radius)) continue;
        bv = v;
        best = h;
      }
      if (!best) continue;
      sim.teleport(u, best.x, best.z, HOME[side]);
      posted.push(u);
    }
    if (posted.length < pool.length) sim.deploy(side, posted);
    for (const u of posted) if (u.hidden) this.waiting.add(u);
  }
  private fits(u: BUnit, x: number, z: number): boolean {
    const slots = this.sim.slots(u, u.alive, u.files);
    let n = 0;
    for (const [lat, fwd] of slots)
      if (this.sim.field.inWood(x + lat, z + fwd) && this.sim.field.inWood(x - lat, z - fwd)) n++;
    return n >= slots.length * Math.min(1, coverOf(u) + 0.1);
  }
  /** Strike when a target is in reach and looking the other way, and never wait for ever. */
  private tendAmbush(foes: BUnit[]): void {
    const { sim } = this;
    const line = sim.units.filter((u) => u.side === this.side && !this.waiting.has(u) && u.state === 'ready');
    if (this.lineFought < 0 && line.some((u) => u.melee > 0)) this.lineFought = sim.time;
    const late =
      sim.time > AMBUSH_PATIENCE ||
      (this.lineFought >= 0 && sim.time - this.lineFought > 12) ||
      !line.some((u) => u.def.cls !== 'siege');
    for (const u of [...this.waiting]) {
      let target: BUnit | null = null,
        bv = 1e9;
      const reach = isHorse(u) ? 70 : 42;
      for (const f of foes) {
        const edge = sim.gap(u, f) - u.radius - f.radius,
          open = f.melee > 0 || sim.unitAspect(f, u.cx, u.cz) > 0;
        if (edge > reach || (!open && edge > STEALTH.spotStill + 9)) continue;
        const v = edge - (open ? 30 : 0) + (isHorse(u) && stopsHorse(f.def) && !open ? 60 : 0);
        if (v < bv) {
          bv = v;
          target = f;
        }
      }
      if (!target && u.hidden && !late) continue;
      this.waiting.delete(u);
      if (!target || u.state !== 'ready') continue;
      if (u.def.range) charge(sim, u, target);
      else sim.orderAttack(u, target, true);
      this.sprung.set(u.id, sim.time + STEALTH.surprise + 2);
      if (isHorse(u)) this.stage.set(u.id, { goal: 'charge', target: target.id, until: sim.time + 30 });
      // The line goes in with the ambush.
      this.committed = true;
    }
  }

  /** No enemy in sight: horse look through the woods one by one, everyone else moves from wood to wood. */
  private search(mine: BUnit[]): void {
    const { sim, haunts, searched } = this;
    const movers = mine.filter((u) => u.def.cls !== 'siege');
    if (!movers.length || !haunts.length) return;
    haunts.forEach((h, i) => {
      if (movers.some((u) => Math.hypot(u.cx - h.x, u.cz - h.z) < STEALTH.spotStill)) searched.add(i);
    });
    if (searched.size === haunts.length) searched.clear();
    const taken = new Set<number>();
    const next = (key: number, x: number, z: number): number => {
      const old = this.searching.get(key);
      let best = old !== undefined && !searched.has(old) ? old : -1,
        bd = 1e9;
      if (best < 0)
        haunts.forEach((h, i) => {
          const d = Math.hypot(h.x - x, h.z - z);
          if (d < bd && !searched.has(i) && !taken.has(i)) {
            bd = d;
            best = i;
          }
        });
      if (best >= 0) taken.add(best);
      this.searching.set(key, best);
      return best;
    };
    const go = (u: BUnit, x: number, z: number, run: boolean): void => {
      const o = u.order;
      if (u.melee <= 0 && (o.type !== 'move' || Math.hypot(o.x - x, o.z - z) > 12))
        if (Math.hypot(u.cx - x, u.cz - z) > 6) sim.orderMove(u, x, z, undefined, undefined, run);
    };
    const horse = movers.filter((u) => isHorse(u) && !u.general),
      foot = movers.filter((u) => !horse.includes(u));
    for (const u of horse) {
      const h = haunts[next(u.id, u.cx, u.cz)];
      if (h) go(u, h.x, h.z, true);
    }
    if (!foot.length) return;
    const x = foot.reduce((n, u) => n + u.cx, 0) / foot.length,
      z = foot.reduce((n, u) => n + u.cz, 0) / foot.length;
    const h = haunts[next(-1, x, z)];
    if (!h) return;
    const mid = foot.reduce((n, u) => n + this.lane.get(u.id)!, 0) / foot.length,
      l = Math.hypot(h.x - x, h.z - z) || 1;
    for (const u of foot) {
      const back = u.general ? 34 : u.def.cls === 'missile' ? 20 : 0;
      const side = (this.lane.get(u.id)! - mid) * 0.6;
      go(u, h.x + side - ((h.x - x) / l) * back, h.z - ((h.z - z) / l) * back, false);
    }
  }

  private pick(
    u: BUnit,
    foes: BUnit[],
    claimed: Map<number, number>,
    bias: (f: BUnit) => number,
  ): BUnit | null {
    let best: BUnit | null = null,
      bv = 1e9;
    for (const f of foes) {
      // Its own claim on the enemy it is already making for does not count, or it would drop him again at once.
      const others =
        (claimed.get(f.id) ?? 0) - (u.order.type === 'attack' && u.order.target === f.id ? 1 : 0);
      const v = this.sim.gap(u, f) + others * 26 + bias(f);
      if (v < bv) {
        bv = v;
        best = f;
      }
    }
    return best;
  }

  private riders(u: BUnit, foes: BUnit[], joined: boolean, claimed: Map<number, number>): void {
    const { sim, stage } = this,
      st = stage.get(u.id);
    if (st?.goal === 'charge' && sim.time < st.until && sim.units[st.target].state === 'ready') {
      this.cavalry(u, foes, joined, claimed);
      return;
    }
    const prey = leadRiders(sim, u, foes, claimed, joined);
    if (!prey) return;
    claimed.set(prey.id, (claimed.get(prey.id) ?? 0) + 1);
    charge(sim, u, prey);
    stage.set(u.id, { goal: 'charge', target: prey.id, until: sim.time + 25 });
  }

  /** Enemies on foot who stand in the way of a ride from u to f. */
  private between(u: BUnit, f: BUnit, foes: BUnit[]): number {
    const dx = f.cx - u.cx,
      dz = f.cz - u.cz,
      l2 = dx * dx + dz * dz || 1;
    return foes.filter((o) => {
      if (o === f || isHorse(o)) return false;
      const t = ((o.cx - u.cx) * dx + (o.cz - u.cz) * dz) / l2;
      return (
        t > 0.1 &&
        t < 0.95 &&
        Math.hypot(u.cx + dx * t - o.cx, u.cz + dz * t - o.cz) < this.sim.width(o) / 2 + 4
      );
    }).length;
  }

  private cavalry(u: BUnit, foes: BUnit[], go: boolean, claimed: Map<number, number>): void {
    const { sim, side, stage } = this,
      now = sim.time;
    const st = stage.get(u.id);
    const wall = sim.field.wall;
    // Elephants go straight at the enemy, and at a gate; they are too slow to ride round him and come again.
    const brute = isElephant(u.def);
    if (wall && side === 0 && !(brute && this.committed) && !wall.segs.some((s) => s.open)) return;

    // Pull out of a stalled melee and come again.
    // A charge order lasts 30 seconds, so what is left of it tells how long ago it was given.
    const stalled = u.impactT < 90 ? u.impactT > 11 : !!st && st.until - now < 17;
    if (!brute && u.melee > 0 && stalled && st?.goal === 'charge') {
      const t = sim.units[st.target];
      if (t.state === 'ready' && !t.hidden && t.def.cls !== 'missile' && u.morale > 25) {
        const dx = u.cx - t.cx,
          dz = u.cz - t.cz,
          l = Math.hypot(dx, dz) || 1;
        sim.orderMove(u, u.cx + (dx / l) * 52, u.cz + (dz / l) * 52, angleTo(-dx, -dz), undefined, true);
        stage.set(u.id, { goal: 'reform', target: t.id, until: now + 9 });
        return;
      }
    }
    if (st && now < st.until) {
      const t = sim.units[st.target];
      if (t.state === 'ready' && !t.hidden) {
        if (st.goal === 'reform') {
          if (u.order.type === 'idle') {
            sim.orderAttack(u, t);
            stage.set(u.id, { goal: 'charge', target: t.id, until: now + 30 });
          }
          return;
        }
        if (st.goal === 'flank') {
          // Caught on the way round: turn on whoever is there instead of trying to ride through him.
          // Better still, ride him down before he gets that far.
          const near = u.nearId >= 0 ? sim.units[u.nearId] : null;
          if (near && (u.melee > 0 || (u.near < 16 && !stopsHorse(near.def)))) {
            sim.orderAttack(u, near);
            stage.set(u.id, { goal: 'charge', target: near.id, until: now + 30 });
          } else if (u.order.type === 'idle') {
            sim.orderAttack(u, t);
            stage.set(u.id, { goal: 'charge', target: t.id, until: now + 30 });
          }
          return;
        }
        if (u.order.type === 'attack') return;
      }
    }
    const threat = foes.filter((f) => isHorse(f)).find((f) => sim.gap(u, f) < 60);
    if (!go && !threat) return;

    let best: BUnit | null = null,
      bv = 1e9;
    for (const f of foes) {
      if (wall && side === 1 && f.cz > wall.z) continue;
      let v = sim.gap(u, f) * 0.6 + (claimed.get(f.id) ?? 0) * 15;
      if (f.def.cls === 'missile' || f.def.cls === 'siege') v -= brute ? 15 : 65;
      if (f.melee > 0 && !isHorse(f)) v -= brute ? 15 : 35;
      if (stopsHorse(f.def)) v += f.melee > 0 ? 10 : brute ? 25 : 90;
      if (f === threat) v -= 40;
      if (!brute) v += 45 * this.between(u, f, foes);
      if (v < bv) {
        bv = v;
        best = f;
      }
    }
    if (!best) return;
    claimed.set(best.id, (claimed.get(best.id) ?? 0) + 1);
    const dx = u.cx - best.cx,
      dz = u.cz - best.cz,
      l = Math.hypot(dx, dz) || 1;
    const front = (Math.sin(best.face) * dx + Math.cos(best.face) * dz) / l;
    if (!brute && front > 0.1 && !isHorse(best) && best.def.cls !== 'siege' && l > 30 && !wall) {
      const s = Math.sin(best.face),
        c = Math.cos(best.face),
        lat = dx * -c + dz * s >= 0 ? 1 : -1;
      const off = sim.width(best) / 2 + 34;
      const x = clamp(best.cx - c * lat * off - s * 22, -195, 195),
        z = best.cz + s * lat * off - c * 22;
      sim.orderMove(u, x, z, angleTo(best.cx - x, best.cz - z), undefined, true);
      stage.set(u.id, { goal: 'flank', target: best.id, until: now + 22 });
    } else {
      sim.orderAttack(u, best);
      stage.set(u.id, { goal: 'charge', target: best.id, until: now + 30 });
    }
  }
}
