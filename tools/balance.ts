import { BattleSim, type BUnit } from '../src/battle/sim';
import { NO_MODS, type BattleSetup, type SideSetup } from '../src/battle/types';
import { BattleAI } from '../src/battle/ai';
import { ARMY_BOOKS } from '../src/data/armies';
import { book, type UnitRow } from '../src/data/armies/kit';
import { gainOf, gearFor } from '../src/data/gear';
import { fire, melee, rating, TRAIT_WORTH } from '../src/data/rating';
import { GAIN, STRENGTH } from '../src/data/tiers';
import type { Trait } from '../src/data/traits';
import { UNITS, type UnitDef } from '../src/data/units';

const [shard, shards] = [Number(process.argv[2]), Number(process.argv[3])],
  [cmd] = process.argv.slice(4);

const side = (type: string, men: number): SideSetup => ({
  faction: 0,
  civ: 'rome',
  name: 'x',
  color: 0,
  accent: 0,
  general: null,
  mods: { ...NO_MODS },
  units: [{ regId: 1, type, men, xp: 0 }],
});
function clash(a: string, am: number, b: string, bm: number, seed: number, swap: boolean): number {
  const x = side(a, am),
    y = side(b, bm);
  const s: BattleSetup = {
    seed,
    sides: swap ? [y, x] : [x, y],
    player: -1,
    biome: 'grass',
    hills: false,
    forest: false,
    city: null,
    title: '',
  };
  const sim = new BattleSim(s);
  sim.field.h.fill(0);
  sim.field.wood.fill(0);
  const [u, v] = sim.units;
  sim.teleport(u, 0, 40, Math.PI);
  sim.teleport(v, 0, -40, 0);
  sim.start();
  while (sim.phase !== 'over' && sim.time < 300) {
    if (sim.tick % 40 === 0) {
      if (u.order.type === 'idle' && v.state === 'ready') sim.orderAttack(u, v, true);
      if (v.order.type === 'idle' && u.state === 'ready') sim.orderAttack(v, u, true);
    }
    sim.step();
    sim.events.length = 0;
  }
  const left = (p: BUnit): number => (p.state === 'ready' ? p.alive / p.men0 : 0);
  return Math.sign(left(u) - left(v)) * (swap ? -1 : 1);
}
/** Strength against one foe: how many times its usual men the foe needs to win half the time. */
export function gauge(id: string, foe: string, pairs = 3): number {
  let lo = -2.2,
    hi = 2.2;
  for (let k = 0; k < 6; k++) {
    const m = (lo + hi) / 2,
      f = 2 ** m;
    // Both sides are scaled, so neither army gets unwieldy.
    const am = Math.max(2, Math.round(UNITS[id].men / Math.sqrt(f))),
      bm = Math.max(2, Math.round(UNITS[foe].men * Math.sqrt(f)));
    let w = 0;
    for (let i = 0; i < pairs; i++)
      for (const s of [false, true]) w += clash(id, am, foe, bm, 77 + i * 13 + k * 101, s);
    if (w > 0) lo = m;
    else hi = m;
  }
  return 2 ** ((lo + hi) / 2);
}
const say = (i: number, s: string): void => console.log(`${i}|${s}`);

/** Regiments of every kind that no common one stands for, built as the nations' files build theirs. */
const LOOK = {
    helmet: 'iron',
    shield: 'round',
    weapon: 'sword',
    armour: 'mail',
    cloth: 'team',
    legs: 0,
  } as const,
  row = (id: string, r: Partial<UnitRow>): UnitRow => ({
    id,
    name: id,
    cls: 'infantry',
    tier: 3,
    line: 'x',
    look: LOOK,
    atk: 34,
    def: 32,
    armor: 35,
    dmg: 8,
    charge: 8,
    morale: 62,
    desc: '',
    ...r,
  }),
  RIDER = { cls: 'cavalry', atk: 28, def: 22, armor: 15, charge: 24, morale: 54 } as const,
  BOW = { range: 95, ammo: 44, reload: 5.4, mdmg: 8, scatter: 4 },
  DART = { range: 48, ammo: 12, reload: 4, mdmg: 14, scatter: 3.6 };
const SAMPLES = book({
  civ: 'try',
  about: '',
  unitLines: [],
  gearLines: [],
  gear: [],
  banners: [],
  armies: { early: [], classical: [], late: [] },
  units: [
    row('foot', {}),
    row('spears', { cls: 'spear', atk: 23, def: 31, armor: 25, dmg: 6, vsCav: 16, morale: 55 }),
    row('horse', { ...RIDER, look: { ...LOOK, mount: 'horse' } }),
    row('camels', { ...RIDER, look: { ...LOOK, mount: 'camel' } }),
    row('elephants', {
      ...RIDER,
      look: { ...LOOK, mount: 'elephant' },
      atk: 34,
      def: 22,
      armor: 30,
      dmg: 24,
      ap: 0.4,
      charge: 44,
    }),
    row('chariots', {
      ...RIDER,
      look: { ...LOOK, mount: 'chariot' },
      atk: 32,
      armor: 20,
      dmg: 14,
      ap: 0.25,
      charge: 42,
    }),
    row('horsebows', { ...RIDER, ...BOW, look: { ...LOOK, mount: 'horse', weapon: 'bow' }, charge: 12 }),
    row('peltasts', { ...DART, look: { ...LOOK, weapon: 'javelin' }, atk: 27, def: 24, armor: 10 }),
    row('pila', { ...DART, range: 32, ammo: 4, mdmg: 16, ap: 0.3 }),
    row('legion', { ...DART, range: 32, ammo: 4, mdmg: 16, ap: 0.3, traits: ['volley'] }),
  ],
}).units;
for (const d of SAMPLES) UNITS[d.id] = d;

/** Whole battles led by the AI: how far the first side's three regiments of a kind carry the day, from -1 to 1. */
function campaignMargin(
  id: string,
  men: number,
  fights: number,
  foe = 'swordsmen',
  foes = UNITS[foe].men,
  mates = ['spearmen', 'spearmen', 'archers'],
  count = 3,
): number {
  let m = 0;
  for (let i = 0; i < fights; i++) {
    const army = (x: string, n: number): SideSetup => ({
      ...side(x, n),
      units: [
        ...Array.from({ length: count }, () => ({ regId: 1, type: x, men: n, xp: 0 })),
        ...mates.map((type) => ({ regId: 1, type, men: UNITS[type].men, xp: 0 })),
      ],
    });
    const a = army(id, men),
      b = army(foe, foes),
      swap = i % 2 === 1;
    const sim = new BattleSim({
      seed: 300 + (i >> 1) * 17,
      sides: swap ? [b, a] : [a, b],
      player: -1,
      biome: 'grass',
      hills: false,
      forest: false,
      city: null,
      title: '',
    });
    const ais = [new BattleAI(sim, 0), new BattleAI(sim, 1)];
    sim.start();
    while (sim.phase !== 'over' && sim.time < 900) {
      if (sim.tick % 20 === 0) for (const x of ais) x.update();
      sim.step();
      sim.events.length = 0;
    }
    const left = [0, 1].map((s) => {
      const us = sim.units.filter((u) => u.side === s);
      return us.reduce((n, u) => n + (u.state === 'ready' ? u.alive / u.men0 : 0), 0) / us.length;
    });
    m += ((left[0] - left[1]) * (swap ? -1 : 1)) / fights;
  }
  return m;
}
/**
 * node tools/run.mjs worth [fights]: every national regiment in whole battles, against common foot of the strength
 * it is rated at. Prints the class, the rating, and how much stronger or weaker it proved, as a factor.
 */
if (cmd === 'worth') {
  const fights = Number(process.argv[5] ?? 12),
    all = Object.values(ARMY_BOOKS).flatMap((b) => b.units);
  // Two of them beside a proper line, as in a real army.
  const line = ['swordsmen', 'swordsmen', 'swordsmen', 'spearmen', 'spearmen', 'archers'],
    margin = (id: string, men: number, n: number, foe?: string, foes?: number): number =>
      campaignMargin(id, men, n, foe, foes, line, 2);
  const against = (r: number): [string, number] => {
    const foe = r < 13 ? 'warband' : r < 23 ? 'swordsmen' : 'heavy';
    return [foe, Math.round((UNITS[foe].men * r) / rating(UNITS[foe]))];
  };
  // How the outcome answers to a known difference in strength.
  const slope = (margin('swordsmen', 120, 6) - margin('swordsmen', 53, 6)) / Math.log(120 / 53);
  if (!shard) console.error(`slope ${slope.toFixed(2)}`);
  all.forEach((d, i) => {
    if (i % shards !== shard) return;
    const r = rating(d),
      m = margin(d.id, d.men, fights, ...against(r));
    say(
      i,
      JSON.stringify({
        id: d.id,
        cls: d.cls,
        tier: d.tier,
        r: +r.toFixed(1),
        k: +Math.exp(m / slope).toFixed(2),
        look: d.look!.mount ?? d.look!.engine ?? d.look!.weapon,
        range: d.range,
        traits: d.traits ?? [],
      }),
    );
  });
}
// node tools/run.mjs field: the same question asked of whole battles. The first lines are Swordsmen in other numbers.
if (cmd === 'field') {
  const jobs: [string, string, number][] = [
    ...[0.5, 0.75, 1, 1.35, 1.8].map((k): [string, string, number] => [
      `swordsmen x${k} = ${(rating(UNITS.swordsmen) * k).toFixed(1)}`,
      'swordsmen',
      Math.round(80 * k),
    ]),
    ...[...SAMPLES.map((d) => d.id), 'horsemen', 'cataphracts', 'archers', 'crossbows'].map(
      (id): [string, string, number] => [`${id} rated ${rating(UNITS[id]).toFixed(1)}`, id, UNITS[id].men],
    ),
  ];
  jobs.forEach(([name, id, men], i) => {
    if (i % shards === shard) say(i, `${name.padEnd(32)} margin ${campaignMargin(id, men, 10).toFixed(2)}`);
  });
}

// node tools/run.mjs kinds: rated strength of new kinds of regiment against the strength shown in duels
if (cmd === 'kinds')
  [...SAMPLES.map((d) => d.id), 'swordsmen', 'spearmen', 'horsemen', 'cataphracts'].forEach((id, i) => {
    if (i % shards !== shard) return;
    const g = ['warband', 'spearmen', 'swordsmen', 'heavy', 'horsemen', 'archers'].map((f) =>
        gauge(id, f, 2),
      ),
      eq = Math.cbrt(g[0] * 10 * g[2] * 18 * g[3] * 28),
      r = rating(UNITS[id]);
    say(
      i,
      `${id.padEnd(16)} rated ${r.toFixed(1).padStart(5)}  head-on ${eq.toFixed(1).padStart(5)}  ratio ${(eq / r).toFixed(2)}  against warband, spearmen, swordsmen, heavy, horsemen, archers: ${g.map((x) => x.toFixed(2)).join(' ')}`,
    );
  });

/** Lines of regiments charge each other head on: what is left of the first, less what is left of the second. */
function lines(
  a: string[],
  b: string[],
  men: number,
  fights: number,
  o: { wooded?: boolean; stand?: boolean } = {},
): number {
  let m = 0;
  for (let i = 0; i < fights; i++) {
    const swap = i % 2 === 1,
      army = (l: string[], k: number): SideSetup => ({
        ...side(l[0], 1),
        units: l.map((type, j) => ({
          regId: 1,
          type,
          men: Math.round(UNITS[type].men * (j ? 1 : k)),
          xp: 0,
        })),
      });
    const x = army(a, men),
      y = army(b, 1),
      sim = new BattleSim({
        seed: 900 + (i >> 1) * 29,
        sides: swap ? [y, x] : [x, y],
        player: -1,
        biome: 'grass',
        hills: false,
        forest: false,
        city: null,
        title: '',
      });
    sim.field.h.fill(0);
    sim.field.wood.fill(o.wooded ? 1 : 0);
    // The first regiment, whose trait is on trial, stands in the middle.
    const at = [0, -30, 30];
    for (const s of [0, 1] as const)
      sim.units
        .filter((u) => u.side === s)
        .forEach((u, j) => sim.teleport(u, at[j], s ? -35 : 35, s ? 0 : Math.PI));
    sim.start();
    const waits = (u: BUnit): boolean => !!o.stand && u.side === (swap ? 1 : 0) && sim.time < 12;
    while (sim.phase !== 'over' && sim.time < 300) {
      if (sim.tick % 20 === 0)
        for (const u of sim.units)
          if (!waits(u) && u.state === 'ready' && u.order.type === 'idle') {
            const foe = sim.units
              .filter((o) => o.side !== u.side && o.state === 'ready' && !o.hidden)
              .sort((p, q) => sim.gap(u, p) - sim.gap(u, q))[0];
            if (foe) sim.orderAttack(u, foe, true);
          }
      sim.step();
      sim.events.length = 0;
    }
    const left = [0, 1].map((s) => {
      const us = sim.units.filter((u) => u.side === s);
      return us.reduce((n, u) => n + (u.state === 'ready' ? u.alive / u.men0 : 0), 0) / us.length;
    });
    m += ((left[0] - left[1]) * (swap ? -1 : 1)) / fights;
  }
  return m;
}
/**
 * node tools/run.mjs traits [care] [trait]: what each trait adds to a regiment, as a share of its strength. The change in the
 * outcome is compared with that of having a quarter more or fewer men. With care 1 it takes a minute
 * and errs by 0.05 or so; 4 is good for setting the table by.
 */
if (cmd === 'traits') {
  const wear = (base: string, t: Trait): string => {
    const id = `${base}+${t}`;
    UNITS[id] = { ...UNITS[base], id, traits: [...(UNITS[base].traits ?? []), t] };
    return id;
  };
  const care = Number(process.argv[5] ?? 1),
    mates = ['try-foot', 'try-foot'],
    three = ['try-foot', ...mates],
    line =
      (foes: string[], fights = 16 * care, o = {}) =>
      (id: string, men: number): number =>
        lines([id, ...mates], foes, men, fights, o),
    duel =
      (foe: string, o = {}, fights = 24 * care) =>
      (id: string, men: number): number =>
        lines([id], [foe], men, fights, o),
    battle = (id: string, men: number): number =>
      campaignMargin(id, Math.round(UNITS[id].men * men), 6 * care);
  const trials: [Trait, string, string, (id: string, men: number) => number][] = [
    ['dread', 'try-foot', 'in a line of three', line(three)],
    ['inspire', 'try-foot', 'in a line of three', line(three)],
    ['dauntless', 'try-foot', 'against dread', line([wear('try-foot', 'dread'), ...mates])],
    ['woodsman', 'try-foot', 'in the woods', line(three, 16 * care, { wooded: true })],
    ['parthian', 'try-horsebows', 'in battle', battle],
    ['volley', 'try-pila', 'in a duel', duel('try-foot')],
    ['volley', 'try-pila', 'in battle', battle],
    ['braced', 'try-foot', 'standing, Cataphracts', duel('cataphracts', { stand: true })],
    ['braced', 'try-foot', 'standing, chariots', duel('try-chariots', { stand: true })],
    ['horsebane', 'try-foot', 'against Cataphracts', duel('cataphracts')],
    ['horsebane', 'try-foot', 'in line against horse', line(['cataphracts', 'horsemen', 'horsemen'])],
    ['rampage', 'try-elephants', 'in a line of three', line(three)],
    ['rampage', 'try-elephants', 'in battle', battle],
    ['frenzy', 'try-foot', 'in a duel', duel('try-foot')],
    ['frenzy', 'try-foot', 'in a line of three', line(three)],
    ['laststand', 'try-foot', 'in a duel', duel('try-foot')],
    ['laststand', 'try-foot', 'in a line of three', line(three)],
  ];
  trials.forEach(([t, base, how, run], i) => {
    if (process.argv[6] && process.argv[6] !== t) return;
    if (i % shards !== shard) return;
    const plain = run(base, 1),
      slope = (run(base, 1.25) - run(base, 0.75)) / 0.5,
      gain = run(wear(base, t), 1) - plain;
    say(
      i,
      `${t.padEnd(10)} ${base.padEnd(14)} ${how.padEnd(24)} worth ${(gain / slope).toFixed(2).padStart(5)}  (outcome ${plain.toFixed(2)} ${gain < 0 ? '' : '+'}${gain.toFixed(2)}, slope ${slope.toFixed(2)})  now ${TRAIT_WORTH[t]}`,
    );
  });
}

if (cmd === 'fit') {
  const v = (id: string, base: string, d: Partial<UnitDef>): string => {
    UNITS[id] = { ...UNITS[base], ...d, id };
    return id;
  };
  const S = UNITS.swordsmen,
    ids = [
      'warband',
      'spearmen',
      'swordsmen',
      'heavy',
      'pikemen',
      'militia',
      'horsemen',
      'cataphracts',
      'archers',
      'crossbows',
      v('atk+12', 'swordsmen', { atk: S.atk + 12 }),
      v('atk-12', 'swordsmen', { atk: S.atk - 12 }),
      v('def+12', 'swordsmen', { def: S.def + 12 }),
      v('def-12', 'swordsmen', { def: S.def - 12 }),
      v('arm+25', 'swordsmen', { armor: S.armor + 25 }),
      v('arm-25', 'swordsmen', { armor: S.armor - 25 }),
      v('dmg+3', 'swordsmen', { dmg: S.dmg + 3 }),
      v('ap+.35', 'swordsmen', { ap: S.ap + 0.35 }),
      v('hp+20', 'swordsmen', { hp: S.hp + 20 }),
      v('mor+18', 'swordsmen', { morale: S.morale + 18 }),
      v('mor-14', 'swordsmen', { morale: S.morale - 14 }),
      v('chg+14', 'swordsmen', { charge: S.charge + 14 }),
      v('int-.4', 'swordsmen', { interval: S.interval - 0.4 }),
      v('reach+.9', 'swordsmen', { reach: S.reach + 0.9 }),
      v('men100', 'swordsmen', { men: 100 }),
      v('men60', 'swordsmen', { men: 60 }),
      v('mass1.6', 'swordsmen', { mass: 1.6 }),
      v('horse chg+16', 'horsemen', { charge: 40 }),
      v('horse atk+12', 'horsemen', { atk: 40 }),
      v('horse arm+30', 'horsemen', { armor: 45 }),
      v('elephants', 'horsemen', {
        men: 10,
        hp: 650,
        atk: 36,
        def: 20,
        armor: 30,
        dmg: 24,
        ap: 0.4,
        charge: 46,
        run: 7,
        mass: 14,
        files: 5,
        spacing: 5,
        morale: 55,
        interval: 1.5,
        reach: 2.6,
      }),
      v('chariots', 'horsemen', {
        men: 16,
        hp: 275,
        atk: 32,
        def: 22,
        armor: 20,
        dmg: 14,
        ap: 0.25,
        charge: 44,
        run: 10,
        mass: 7,
        files: 6,
        spacing: 4.4,
        morale: 52,
        interval: 1.4,
        reach: 2.4,
      }),
    ];
  ids.forEach((id, i) => {
    if (i % shards !== shard) return;
    const g = ['warband', 'swordsmen', 'heavy'].map((f) => gauge(id, f));
    const eq = Math.cbrt(g[0] * 10 * g[1] * 18 * g[2] * 28);
    say(
      i,
      `${id.padEnd(14)} power ${String(UNITS[id].power).padStart(3)}  measured ${eq.toFixed(1).padStart(5)}  [${g.map((x) => x.toFixed(2)).join(' ')}]  melee ${melee(UNITS[id]).toFixed(1)} fire ${fire(UNITS[id]).toFixed(1)}`,
    );
  });
}

// node tools/run.mjs table <nation>: every regiment and piece of equipment with its worth
if (cmd === 'table' && shard === 0) {
  let n = 0;
  if (!process.argv[5])
    for (const d of Object.values(UNITS))
      say(n++, `${d.id.padEnd(14)} table ${d.power} rating ${rating(d).toFixed(1)}`);
  else {
    const b = ARMY_BOOKS[process.argv[5]];
    for (const d of b.units) {
      const [lo, hi] = STRENGTH[d.cls][d.tier!];
      say(
        n++,
        `${`${d.line} ${d.tier}`.padEnd(14)} ${d.id.padEnd(30)} ${d.cls.padEnd(9)} strength ${rating(d).toFixed(1).padStart(5)} (${lo}-${hi}) cost ${String(d.cost).padStart(3)} upkeep ${d.upkeep}  ${d.tech ?? '-'}`,
      );
    }
    for (const g of b.gear) {
      const u = b.units.filter((d) => gearFor(d.id).includes(g)),
        k = u.map((d) => gainOf(d.id, g)),
        [lo, hi] = GAIN[g.tier!];
      say(
        n++,
        `${`${g.line} ${g.tier}`.padEnd(14)} ${g.id.padEnd(30)} ${g.kind.padEnd(10)} adds ${Math.min(...k).toFixed(3)} to ${Math.max(...k).toFixed(3)} (best should be ${lo}-${hi}) on ${u.length} regiments  ${g.tech ?? '-'}`,
      );
    }
  }
}
// node tools/run.mjs gauge <nation>: rated strength against the strength shown in simulated duels
if (cmd === 'gauge')
  ARMY_BOOKS[process.argv[5]].units
    .filter((d) => d.cls !== 'siege')
    .forEach((d, i) => {
      if (i % shards !== shard) return;
      const g = ['warband', 'swordsmen', 'heavy'].map((f) => gauge(d.id, f, 2)),
        eq = Math.cbrt(g[0] * 10 * g[1] * 18 * g[2] * 28);
      say(
        i,
        `${d.id.padEnd(30)} ${d.cls.padEnd(9)} tier ${d.tier} rated ${rating(d).toFixed(1).padStart(5)}  head-on duels ${eq.toFixed(1).padStart(5)}  ratio ${(eq / rating(d)).toFixed(2)}`,
      );
    });
