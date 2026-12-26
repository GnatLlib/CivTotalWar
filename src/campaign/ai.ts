import { TERRAIN } from '../data/terrain';
import { ARMY_CAP, UNITS, type UnitDef } from '../data/units';

import {
  accessible,
  armiesOf,
  armyAt,
  armyPower,
  atSea,
  atWar,
  availableBuildings,
  availableUnits,
  buyCost,
  buyItem,
  canFound,
  canImprove,
  citiesOf,
  cityAt,
  cityReport,
  civOf,
  civilianAt,
  declareWar,
  defencePower,
  detach,
  factionReport,
  findPath,
  foundCity,
  gridOf,
  IMPROVE_COST,
  improve,
  isWater,
  itemCost,
  LANDING_STRENGTH,
  makePeace,
  militaryPower,
  orderMove,
  rejoin,
  regPower,
  rel,
  removeArmy,
  researchable,
  tileFaction,
  tileYields,
  withRng,
  log,
  makeReg,
} from './rules';
import type { Army, City, Encounter, GameState, MoveResult } from './types';

export interface AiHooks {
  move(army: Army, from: number, r: MoveResult): Promise<void> | void;
  fight(e: Encounter): Promise<void>;
  peaceOffer(from: number): Promise<boolean>;
}

const TECH_WEIGHT: Record<string, number> = {
  bronze: 1.2,
  pottery: 1.2,
  husbandry: 1.1,
  archery: 1,
  writing: 1.25,
  iron: 1.2,
  masonry: 0.9,
  riding: 0.9,
  philosophy: 1.1,
  currency: 1.15,
  drill: 1,
  mathematics: 1.05,
  steel: 1.2,
  engineering: 1.1,
  education: 1.2,
  stirrups: 1,
  machinery: 1,
  guilds: 1,
  banking: 1,
  enlightenment: 2,
};

export function aiResearch(s: GameState, f: number): void {
  const fac = s.factions[f];
  if (fac.research) return;
  const opts = researchable(fac);
  if (!opts.length) return;
  fac.research = withRng(
    s,
    (r) =>
      opts
        .map((t) => ({ id: t.id, v: ((TECH_WEIGHT[t.id] ?? 1) * r.range(0.8, 1.2)) / Math.sqrt(t.cost) }))
        .sort((a, b) => b.v - a.v)[0].id,
  );
}

function siteScore(s: GameState, f: number, i: number): number {
  const g = gridOf(s);
  if (canFound(s, f, i)) return -1;
  let v = 0;
  for (const k of g.within(i, 2)) {
    if (s.tiles[k].owner) {
      v -= 1;
      continue;
    }
    const y = tileYields(s, k);
    v += y.food * 1.2 + y.prod + y.gold * 0.5 + (s.tiles[k].res ? 1.5 : 0);
  }
  return v;
}
/** The best place for a city that f's settlers can get to, or -1. Looks overseas once the land nearby is full. */
export function bestSite(s: GameState, f: number, from: number, radius: number): number {
  const reach = accessible(s, f, from),
    near = searchSites(s, f, from, radius, 1.3, reach);
  // Ships cover the distance faster, so it counts for less.
  return near >= 0 || !s.factions[f].techs.includes(TERRAIN.coast.sail!)
    ? near
    : searchSites(s, f, from, 16, 0.8, reach);
}
function searchSites(
  s: GameState,
  f: number,
  from: number,
  radius: number,
  distCost: number,
  reach: Uint8Array,
): number {
  const g = gridOf(s);
  let best = -1,
    bv = 16;
  for (const i of g.within(from, radius)) {
    if (!reach[i]) continue;
    const v = siteScore(s, f, i);
    if (v < 0) continue;
    const crowd = s.cities.some((c) => g.dist(c.tile, i) < 4) ? 4 : 0;
    const enemy = s.armies.some((a) => a.kind === 'army' && atWar(s, f, a.owner) && g.dist(a.tile, i) <= 2)
      ? 12
      : 0;
    const score = v - g.dist(from, i) * distCost - crowd - enemy;
    if (score > bv) {
      bv = score;
      best = i;
    }
  }
  return best;
}

const wantCities = (s: GameState): number => Math.min(7, 2 + Math.floor(s.turn / 14));

function pickUnit(s: GameState, f: number, c: City): UnitDef {
  const have: Record<string, number> = { line: 0, missile: 0, cavalry: 0, siege: 0 };
  let total = 1;
  for (const a of armiesOf(s, f))
    for (const r of a.regs) {
      const k = UNITS[r.type].cls;
      have[k === 'infantry' || k === 'spear' ? 'line' : k]++;
      total++;
    }
  const want: Record<string, number> = { line: 0.55, missile: 0.25, cavalry: 0.14, siege: 0.06 };
  return availableUnits(s, f)
    .map((d) => {
      const k = d.cls === 'infantry' || d.cls === 'spear' ? 'line' : d.cls;
      const lack = 1 + (want[k] - have[k] / total) * 2.4;
      return {
        d,
        v: (Math.pow(d.power, 1.25) / itemCost(s, c, { kind: 'unit', id: d.id })) * Math.max(0.1, lack),
      };
    })
    .sort((a, b) => b.v - a.v)[0].d;
}

export function aiProduction(s: GameState, f: number, c: City): void {
  if (c.queue.length) return;
  const cities = citiesOf(s, f),
    g = gridOf(s),
    rep = factionReport(s, f),
    fac = s.factions[f];
  const settlers =
    armiesOf(s, f).filter((a) => a.kind === 'settler').length +
    cities.filter((x) => x.queue[0]?.id === 'settler').length;
  const regs = armiesOf(s, f).reduce((n, a) => n + a.regs.length, 0);
  const war = s.factions.some((o) => o.id !== f && o.alive && o.id !== s.raiders && atWar(s, f, o.id));
  const danger = s.armies.some(
    (a) => a.kind === 'army' && atWar(s, f, a.owner) && g.dist(a.tile, c.tile) <= 4,
  );
  const wantRegs = (3 + cities.length * 2.2 + s.turn / 10) * civOf(s, f).aggression * (war ? 1.6 : 1);
  const canPay = rep.gold > 1 || fac.gold > 120;

  const unit = (): void => {
    c.queue.push({ kind: 'unit', id: pickUnit(s, f, c).id });
  };
  if (danger && regs < wantRegs * 1.5 && fac.gold > 0) return unit();
  if (cities.length + settlers < wantCities(s) && c.pop >= 2 && !settlers && bestSite(s, f, c.tile, 8) >= 0) {
    c.queue.push({ kind: 'unit', id: 'settler' });
    return;
  }
  if (regs < wantRegs * 0.6 && canPay) return unit();

  const order =
    rep.gold < 4
      ? [
          'market',
          'bank',
          'guildhall',
          'monument',
          'granary',
          'library',
          'workshop',
          'temple',
          'aqueduct',
          'university',
          'walls',
          'barracks',
          'stables',
        ]
      : [
          'monument',
          'granary',
          'library',
          'market',
          'workshop',
          'university',
          'aqueduct',
          'temple',
          'barracks',
          'guildhall',
          'bank',
          'walls',
          'stables',
        ];
  const avail = availableBuildings(s, c);
  const b = order
    .map((id) => avail.find((x) => x.id === id))
    .find((x) => x && !(x.id === 'barracks' && c.pop < 5) && !(x.id === 'stables' && c.pop < 6));
  const wantB = b && (regs >= wantRegs || withRng(s, (r) => r.chance(war ? 0.35 : 0.6)));
  if (wantB) c.queue.push({ kind: 'building', id: b.id });
  else if (regs < wantRegs * 1.4 && canPay) unit();
  else if (b) c.queue.push({ kind: 'building', id: b.id });
  else unit();
}

/** Would f accept peace with `other`? Positive means yes. */
export function peaceScore(s: GameState, f: number, other: number): number {
  const r = rel(s, f, other);
  const ratio = (militaryPower(s, other) + 10) / (militaryPower(s, f) + 10);
  const len = s.turn - r.since;
  return (ratio - 1) * 1.6 + len / 14 - civOf(s, f).aggression * 0.7;
}
export function tradeScore(s: GameState, f: number, other: number): number {
  const r = rel(s, f, other);
  return r.opinion / 20 + (s.turn - r.since) / 10 - civOf(s, f).aggression * 0.8;
}

function borderDist(s: GameState, a: number, b: number): number {
  const g = gridOf(s);
  let m = 99;
  for (const x of citiesOf(s, a)) for (const y of citiesOf(s, b)) m = Math.min(m, g.dist(x.tile, y.tile));
  return m;
}

async function diplomacy(s: GameState, f: number, h: AiHooks): Promise<void> {
  const mine = militaryPower(s, f),
    ag = civOf(s, f).aggression * { easy: 0.7, normal: 1, hard: 1.25 }[s.difficulty];
  const wars = s.factions.filter(
    (o) => o.id !== f && o.id !== s.raiders && o.alive && atWar(s, f, o.id),
  ).length;
  for (const o of s.factions) {
    if (o.id === f || o.id === s.raiders || !o.alive) continue;
    const r = rel(s, f, o.id),
      d = borderDist(s, f, o.id);
    if (r.war) {
      if (s.turn - r.since >= 10 && peaceScore(s, f, o.id) > 0.4 && withRng(s, (x) => x.chance(0.35))) {
        if (o.human) {
          // A refusal buys some quiet before they ask again.
          if (r.refused !== undefined && s.turn - r.refused < 10) continue;
          if (await h.peaceOffer(f)) makePeace(s, f, o.id);
          else r.refused = s.turn;
        } else if (peaceScore(s, o.id, f) > 0) makePeace(s, f, o.id);
      }
      continue;
    }
    if (f < o.id || o.human)
      r.opinion = Math.max(
        -60,
        Math.min(60, r.opinion + (r.trade ? 1 : 0) - (d < 7 ? 0.7 : d < 10 ? 0.2 : -0.3)),
      );
    const peaceLen = s.turn - r.since;
    if (!r.trade && !o.human && tradeScore(s, f, o.id) > 0.5 && tradeScore(s, o.id, f) > 0.5) r.trade = true;
    if (peaceLen < 14 || s.turn < 22 || wars > 0 || d > 14 || !citiesOf(s, f).length) continue;
    const ratio = mine / (militaryPower(s, o.id) + 12);
    const want = (ratio * ag - 0.92) * 0.2 - r.opinion * 0.0012 - (r.trade ? 0.05 : 0);
    if (want > 0 && withRng(s, (x) => x.chance(Math.min(0.25, want)))) {
      declareWar(s, f, o.id);
      return;
    }
  }
}

async function go(s: GameState, a: Army, dest: number, h: AiHooks): Promise<void> {
  const from = a.tile,
    r = orderMove(s, a, dest);
  if (!r) return;
  if (r.steps.length) await h.move(a, from, r);
  if (r.encounter) await h.fight(r.encounter);
}

/** Make for the nearest land that will have us, our own if possible. Ships are no place to wait. */
async function goAshore(s: GameState, a: Army, h: AiHooks): Promise<void> {
  if (!atSea(s, a)) return;
  const g = gridOf(s),
    far = (i: number): number => g.dist(i, a.tile) + (tileFaction(s, i) === a.owner ? 0 : 4);
  const land = g
    .within(a.tile, 8)
    .filter((i) => !isWater(s.tiles[i]) && !s.tiles[i].mountain && !armyAt(s, i) && !cityAt(s, i))
    .sort((x, y) => far(x) - far(y));
  for (const i of land.slice(0, 12)) if (findPath(s, a, i)) return go(s, a, i, h);
}

async function settlerTurn(s: GameState, a: Army, h: AiHooks): Promise<void> {
  const noCity = !citiesOf(s, a.owner).length;
  if (noCity && !canFound(s, a.owner, a.tile)) {
    foundCity(s, a);
    return;
  }
  const goal = bestSite(s, a.owner, a.tile, noCity ? 5 : 9);
  if (goal === a.tile) {
    foundCity(s, a);
    return;
  }
  if (goal < 0 || !findPath(s, a, goal)) {
    if (!canFound(s, a.owner, a.tile)) foundCity(s, a);
    else {
      const c = cityAt(s, a.tile);
      if (c && s.turn % 4 === 0) {
        c.pop++;
        removeArmy(s, a);
      } else if (!c) {
        const home = citiesOf(s, a.owner)[0],
          before = a.tile;
        if (home) await go(s, a, home.tile, h);
        if (s.armies.includes(a) && a.tile === before) await goAshore(s, a, h);
      }
    }
    return;
  }
  await go(s, a, goal, h);
  if (s.armies.includes(a) && a.tile === goal && a.mp > 0 && !canFound(s, a.owner, a.tile)) foundCity(s, a);
}

async function scoutTurn(s: GameState, a: Army, h: AiHooks): Promise<void> {
  if (s.turn > 35) {
    removeArmy(s, a);
    return;
  }
  const g = gridOf(s);
  const ruins = g.within(a.tile, 7).filter((i) => s.tiles[i].ruin && findPath(s, a, i));
  const near = g.within(a.tile, 4).filter((i) => !isWater(s.tiles[i]) && findPath(s, a, i)?.length);
  if (ruins.length) await go(s, a, ruins.sort((x, y) => g.dist(a.tile, x) - g.dist(a.tile, y))[0], h);
  else if (near.length)
    await go(
      s,
      a,
      withRng(s, (r) => r.pick(near)),
      h,
    );
}

const threatAt = (s: GameState, f: number, tile: number, r: number): number => {
  const g = gridOf(s);
  let t = 0;
  for (const a of s.armies)
    if (a.kind === 'army' && atWar(s, f, a.owner) && g.dist(a.tile, tile) <= r) t += armyPower(a);
  return t;
};

async function armyTurn(s: GameState, army: Army, h: AiHooks): Promise<void> {
  const f = army.owner,
    g = gridOf(s),
    home = cityAt(s, army.tile);
  let a = army;
  const bold = { easy: 1.35, normal: 1.15, hard: 1.05 }[s.difficulty];

  // A garrison leaves a guard behind when it marches out.
  if (home && home.owner === f) {
    const threat = threatAt(s, f, home.tile, 3);
    if (threat > 0) {
      const foe = s.armies
        .filter(
          (x) => x.kind === 'army' && atWar(s, f, x.owner) && !atSea(s, x) && g.dist(x.tile, home.tile) <= 2,
        )
        .sort((x, y) => armyPower(x) - armyPower(y))[0];
      if (foe && armyPower(a) > defencePower(s, foe.tile) * bold && !cityAt(s, foe.tile))
        await go(s, a, foe.tile, h);
      return;
    }
    const keep = a.regs.length >= 4 ? 1 : a.regs.length;
    const ready = a.regs.filter((r) => r.men >= UNITS[r.type].men * 0.75);
    if (a.regs.length - keep < 3 || ready.length < a.regs.length * 0.7) return;
    const stay = [...a.regs]
      .sort((x, y) => regPower(x) - regPower(y))
      .slice(0, keep)
      .map((r) => r.id);
    const field = detach(
      s,
      a,
      a.regs.filter((r) => !stay.includes(r.id)).map((r) => r.id),
    );
    if (!field) return;
    [field.general, a.general] = [a.general, field.general];
    a = field;
  }
  const garrison = a !== army ? army : null;
  const start = a.tile;
  await campaign(s, a, h, bold);
  if (s.armies.includes(a) && a.tile === start && a.mp > 0) await goAshore(s, a, h);
  if (garrison && s.armies.includes(a) && a.tile === start && a.regs.length) {
    if (s.armies.includes(garrison) && garrison.tile === start) rejoin(s, garrison, a);
  }
}

/** A route worth taking: not a voyage round the continent because friends are blocking the road. */
function sensiblePath(s: GameState, a: Army, dest: number): number[] | null {
  const p = findPath(s, a, dest);
  const tooFar = p && p.length > gridOf(s).dist(a.tile, dest) * 2 + 6 && p.some((i) => isWater(s.tiles[i]));
  return tooFar ? null : p;
}

/**
 * Send an army against an enemy city. Storming it straight from the ships costs strength, so unless the
 * army is far stronger it lands nearby first and attacks from there. Returns false if neither is possible.
 */
async function attackCity(
  s: GameState,
  a: Army,
  city: City,
  h: AiHooks,
  strongEnoughToStorm: boolean,
): Promise<boolean> {
  const path = sensiblePath(s, a, city.tile);
  if (!path) return false;
  const from = path.length > 1 ? path[path.length - 2] : a.tile;
  if (isWater(s.tiles[from]) && !strongEnoughToStorm) {
    const g = gridOf(s);
    const beach = g
      .within(city.tile, 2)
      .filter((i) => !isWater(s.tiles[i]) && !armyAt(s, i) && !cityAt(s, i) && !civilianAt(s, i))
      .sort((x, y) => g.dist(x, city.tile) - g.dist(y, city.tile) || g.dist(x, a.tile) - g.dist(y, a.tile))
      .find((i) => findPath(s, a, i));
    if (beach === undefined) return false;
    await go(s, a, beach, h);
    return true;
  }
  await go(s, a, city.tile, h);
  return true;
}

async function campaign(s: GameState, a: Army, h: AiHooks, bold: number): Promise<void> {
  const f = a.owner,
    g = gridOf(s),
    p = armyPower(a);
  const strength = a.regs.reduce((n, r) => n + r.men / UNITS[r.type].men, 0) / Math.max(1, a.regs.length);

  const foes = s.armies.filter(
    (x) =>
      x.kind === 'army' &&
      atWar(s, f, x.owner) &&
      !atSea(s, x) &&
      g.dist(x.tile, a.tile) <= 5 &&
      !cityAt(s, x.tile),
  );
  const sea = atSea(s, a),
    ashore = sea ? LANDING_STRENGTH : 1;
  for (const x of foes.sort((m, n) => g.dist(m.tile, a.tile) - g.dist(n.tile, a.tile)))
    if (p * ashore > defencePower(s, x.tile) * bold && sensiblePath(s, a, x.tile)) return go(s, a, x.tile, h);

  const cities = citiesOf(s, f);
  const hot = cities
    .map((c) => ({ c, t: threatAt(s, f, c.tile, 3) }))
    .filter((x) => x.t > 0 && g.dist(x.c.tile, a.tile) <= 8)
    .sort((x, y) => y.t - x.t)[0];
  if (hot && hot.c.tile !== a.tile && sensiblePath(s, a, hot.c.tile)) return go(s, a, hot.c.tile, h);

  const base = cities.slice().sort((x, y) => g.dist(x.tile, a.tile) - g.dist(y.tile, a.tile))[0];
  if (strength < 0.55 && base) {
    if (base.tile !== a.tile) await go(s, a, base.tile, h);
    return;
  }

  // Gather before a real campaign.
  const mates = armiesOf(s, f).filter(
    (x) =>
      x !== a &&
      x.kind === 'army' &&
      !cityAt(s, x.tile) &&
      atSea(s, x) === sea &&
      x.regs.length + a.regs.length <= ARMY_CAP &&
      g.dist(x.tile, a.tile) <= 9,
  );
  const targets = s.cities
    .filter((c) => c.owner !== f && atWar(s, f, c.owner))
    .map((c) => ({ c, d: g.dist(c.tile, a.tile), def: defencePower(s, c.tile) }))
    .sort((x, y) => x.d + x.def * 0.12 - (y.d + y.def * 0.12));
  const pals = armiesOf(s, f)
    .filter((x) => x !== a && x.kind === 'army' && !cityAt(s, x.tile) && g.dist(x.tile, a.tile) <= 2)
    .reduce((n, x) => n + armyPower(x), 0);
  for (const t of targets.slice(0, 3)) {
    // A fleet that has set out may have to sail away from its target first; it does not turn back for that.
    if (t.d > (sea ? 22 : 16) || p + pals < t.def * bold) continue;
    if (await attackCity(s, a, t.c, h, (p + pals) * LANDING_STRENGTH > t.def * bold)) return;
  }
  // Joining up is not worth a boarding: one of the two would soon turn round.
  const nearby = (x: Army): boolean => !!findPath(s, a, x.tile)?.every((i) => isWater(s.tiles[i]) === sea);
  if (targets.length && mates.length && a.regs.length <= mates[0].regs.length && nearby(mates[0]))
    return go(s, a, mates[0].tile, h);

  const camps = [...s.tiles.keys()]
    .filter((i) => s.tiles[i].camp && g.dist(i, a.tile) <= 9 && p > defencePower(s, i) * bold)
    .sort((x, y) => g.dist(x, a.tile) - g.dist(y, a.tile));
  for (const c of camps.slice(0, 2)) if (findPath(s, a, c)) return go(s, a, c, h);

  if (!base) return;
  if (mates.length && a.id > mates[0].id && nearby(mates[0])) return go(s, a, mates[0].tile, h);
  const own = tileFaction(s, a.tile) === f;
  if ((!own || sea) && !cityAt(s, a.tile)) await go(s, a, base.tile, h);
}

export async function aiTurn(s: GameState, f: number, h: AiHooks): Promise<void> {
  const fac = s.factions[f];
  if (!fac.alive) return;
  aiResearch(s, f);
  await diplomacy(s, f, h);
  for (const a of armiesOf(s, f)) {
    if (!s.armies.includes(a) || s.winner) continue;
    if (a.kind === 'settler') await settlerTurn(s, a, h);
    else if (a.kind === 'scout') await scoutTurn(s, a, h);
    else await armyTurn(s, a, h);
  }
  for (const c of citiesOf(s, f)) {
    aiProduction(s, f, c);
    if (c.queue[0]?.id !== 'settler' && fac.gold > 160 && buyCost(s, c) < fac.gold - 80) buyItem(s, c);
    aiProduction(s, f, c);
  }
  autoImprove(s, f, 45);
}

/** Spend spare gold on the tiles citizens already work. */
export function autoImprove(s: GameState, f: number, reserve: number): void {
  for (const c of citiesOf(s, f)) {
    if (s.factions[f].gold < reserve + IMPROVE_COST) return;
    const t = cityReport(s, c).worked.find((i) => canImprove(s, f, i).ok);
    if (t !== undefined) improve(s, f, t);
  }
}

export async function raiderTurn(s: GameState, h: AiHooks): Promise<void> {
  const f = s.raiders,
    g = gridOf(s);
  const cap = 3 + Math.floor(s.turn / 25);
  const roaming = armiesOf(s, f).filter((a) => !s.tiles[a.tile].camp);
  s.tiles.forEach((t, i) => {
    if (!t.camp) return;
    const here = armyAt(s, i);
    if (!withRng(s, (r) => r.chance(0.075))) return;
    const type = s.turn > 70 ? 'swordsmen' : s.turn > 35 ? 'spearmen' : 'warband';
    const n = 2 + Math.floor(s.turn / 30);
    const regs = Array.from({ length: n }, (_, k) =>
      makeReg(s, k === n - 1 && s.turn > 20 ? 'archers' : type, 0, 0.85),
    );
    if (!here) spawnRaiders(s, i, regs);
    else if (roaming.length < cap && s.turn > 12) {
      const free = g
        .adj(i)
        .find(
          (k) =>
            !armyAt(s, k) &&
            !civilianAt(s, k) &&
            !cityAt(s, k) &&
            !s.tiles[k].mountain &&
            !isWater(s.tiles[k]),
        );
      if (free !== undefined) spawnRaiders(s, free, regs);
    }
  });
  for (const a of roaming) {
    if (!s.armies.includes(a)) continue;
    const p = armyPower(a);
    const goals = [
      ...s.armies
        .filter((x) => x.owner !== f && !atSea(s, x) && g.dist(x.tile, a.tile) <= 5 && !cityAt(s, x.tile))
        .map((x) => ({ tile: x.tile, def: x.kind === 'army' ? defencePower(s, x.tile) : 0 })),
      ...s.cities
        .filter((c) => g.dist(c.tile, a.tile) <= 11 && c.unrest === 0)
        .map((c) => ({ tile: c.tile, def: defencePower(s, c.tile) })),
    ]
      .filter((t) => p > t.def * 1.05)
      .sort((x, y) => g.dist(x.tile, a.tile) - g.dist(y.tile, a.tile));
    const t = goals.find((x) => findPath(s, a, x.tile));
    if (t) await go(s, a, t.tile, h);
    else {
      const near = g.adj(a.tile).filter((i) => findPath(s, a, i)?.length && !cityAt(s, i));
      if (near.length)
        await go(
          s,
          a,
          withRng(s, (r) => r.pick(near)),
          h,
        );
    }
  }
}
function spawnRaiders(s: GameState, tile: number, regs: Army['regs']): void {
  s.armies.push({
    id: s.nextId++,
    owner: s.raiders,
    tile,
    kind: 'army',
    mp: 3,
    regs,
    general: { name: withRng(s, (r) => r.pick(civOf(s, s.raiders).generals)), level: 1, xp: 0 },
    path: [],
    resting: false,
  });
  if (s.explored[tile] && s.cities.some((c) => c.owner === 0 && gridOf(s).dist(c.tile, tile) <= 7))
    log(s, 'Raiders are gathering near your borders.', 'bad', tile);
}
