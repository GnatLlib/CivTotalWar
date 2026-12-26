import { clamp } from '../core/noise';
import { angleTo, HOME, type BattleSim, type BUnit } from './sim';

const isFoot = (u: BUnit): boolean => u.def.cls === 'infantry' || u.def.cls === 'spear';
const isHorse = (u: BUnit): boolean => u.def.cls === 'cavalry';

/** Commands one side of a battle. Call update() about once a second of battle time. */
export class BattleAI {
  private readonly stage = new Map<
    number,
    { goal: 'flank' | 'charge' | 'reform'; target: number; until: number }
  >();
  private readonly lane = new Map<number, number>();
  private committed = false;
  private firstShot = -1;

  constructor(
    private readonly sim: BattleSim,
    private readonly side: 0 | 1,
  ) {
    for (const u of sim.units) if (u.side === side) this.lane.set(u.id, u.x);
  }

  update(): void {
    const { sim, side } = this;
    if (sim.phase !== 'fight') return;
    const mine = sim.units.filter((u) => u.side === side && u.state === 'ready');
    const foes = sim.units.filter((u) => u.side !== side && u.state === 'ready');
    if (!mine.length) return;
    if (!foes.length) return;
    const dir = side === 0 ? -1 : 1; // direction of the enemy along z
    const foot = mine.filter(isFoot),
      bows = mine.filter((u) => u.def.cls === 'missile'),
      horse = mine.filter((u) => isHorse(u) && !u.general),
      guns = mine.filter((u) => u.def.cls === 'siege');
    const gen = mine.find((u) => u.general);
    const gap = (a: BUnit): number => Math.min(...foes.map((f) => sim.gap(a, f)));
    const lineDist = foot.length ? Math.min(...foot.map(gap)) : Math.min(...mine.map(gap));

    const shoot = (us: BUnit[]): number =>
      us.reduce(
        (n, u) => n + (u.ammo > 0 && u.def.range ? u.alive * u.def.mdmg * (u.ammo / u.maxAmmo) : 0),
        0,
      );
    const myFire = shoot(mine),
      theirFire = shoot(foes);
    const hurt = mine.some((u) => u.fired > 0.15);
    if (hurt && this.firstShot < 0) this.firstShot = sim.time;

    const wall = sim.field.wall;
    const breached = !wall || wall.segs.some((s) => s.open);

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
        (u.melee > 0 || sim.gap(u, sim.units[u.order.target]) < 40)
      )
        continue;
      const d = gap(u);
      const inside = !wall || side === 0 || foes.some((f) => f.cz < wall.z + 3 && sim.gap(u, f) < 60);
      if (this.committed && (side === 1 ? inside && (d < 60 || !wall) : true)) {
        const t = this.pick(
          u,
          foes,
          claimed,
          (f) =>
            (isHorse(f) ? (u.def.cls === 'spear' ? -8 : 45) : 0) +
            (wall && side === 1 && f.cz > wall.z ? 400 : 0),
        );
        if (t) {
          claimed.set(t.id, (claimed.get(t.id) ?? 0) + 1);
          sim.orderAttack(u, t, sim.gap(u, t) < 48 || (wall !== null && side === 0) || u.fired > 0.4);
        }
      } else if (side === 0 && !wall) {
        // Walk the line up together and stop short of contact.
        const front = Math.max(...foes.filter((f) => !isHorse(f)).map((f) => f.cz * dir * -1), -200) * -dir;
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
          const f = foes.slice().sort((a, b) => sim.gap(u, a) - sim.gap(u, b))[0],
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
    const battleOn = foot.some((u) => u.melee > 0) || foot.length === 0;
    for (const u of horse) this.cavalry(u, foes, battleOn || (this.committed && lineDist < 60), claimed);

    // --- general ---
    if (gen) {
      const winning = sim.ready(side) > sim.ready((1 - side) as 0 | 1) * 1.8;
      const shaky = mine.filter((u) => u.melee > 0 && u.morale < 24 && sim.gap(u, gen) < 65).length;
      if (shaky >= 1 && battleOn) sim.rally(side);
      const near = foes.slice().sort((a, b) => sim.gap(gen, a) - sim.gap(gen, b))[0];
      if (
        mine.every((u) => u === gen || u.def.cls === 'siege') ||
        (winning && near && near.melee > 0 && near.def.cls !== 'spear')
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

  private pick(
    u: BUnit,
    foes: BUnit[],
    claimed: Map<number, number>,
    bias: (f: BUnit) => number,
  ): BUnit | null {
    let best: BUnit | null = null,
      bv = 1e9;
    for (const f of foes) {
      const v = this.sim.gap(u, f) + (claimed.get(f.id) ?? 0) * 26 + bias(f);
      if (v < bv) {
        bv = v;
        best = f;
      }
    }
    return best;
  }

  private cavalry(u: BUnit, foes: BUnit[], go: boolean, claimed: Map<number, number>): void {
    const { sim, side, stage } = this,
      now = sim.time;
    const st = stage.get(u.id);
    const wall = sim.field.wall;
    if (wall && side === 0 && !wall.segs.some((s) => s.open)) return;

    // Pull out of a stalled melee and come again.
    if (u.melee > 0 && u.impactT > 11 && u.impactT < 90 && st?.goal === 'charge') {
      const t = sim.units[st.target];
      if (t.state === 'ready' && t.def.cls !== 'missile' && u.morale > 25) {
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
      if (t.state === 'ready') {
        if (st.goal === 'reform') {
          if (u.order.type === 'idle') {
            sim.orderAttack(u, t);
            stage.set(u.id, { goal: 'charge', target: t.id, until: now + 30 });
          }
          return;
        }
        if (st.goal === 'flank') {
          if (u.order.type === 'idle') {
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
      if (f.def.cls === 'missile' || f.def.cls === 'siege') v -= 65;
      if (f.melee > 0 && !isHorse(f)) v -= 35;
      if (f.def.cls === 'spear') v += f.melee > 0 ? 10 : 90;
      if (f === threat) v -= 40;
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
    if (front > 0.1 && !isHorse(best) && best.def.cls !== 'siege' && l > 30 && !wall) {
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
