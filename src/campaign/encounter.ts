import type { BattleOutcome, BattleSetup, Biome, SideMods, SideSetup, UnitSetup } from '../battle/types';
import { clamp } from '../core/noise';
import { CIV } from '../data/civs';
import { carriedPower } from '../data/gear';
import { rating } from '../data/rating';
import { UNITS, BATTLE_CAP } from '../data/units';
import {
  armyById,
  armyAt,
  atSea,
  atWar,
  captureCity,
  checkElimination,
  cityById,
  civilianAt,
  civOf,
  gainGeneralXp,
  gridOf,
  hasEngines,
  isWater,
  log,
  militia,
  newGeneralName,
  refreshExplored,
  removeArmy,
  stepCost,
  tileFaction,
  WALLS,
  withRng,
} from './rules';
import type { Army, City, Encounter, GameState } from './types';

export interface Sides {
  att: Army;
  attHelp: Army[];
  def: Army | null;
  defHelp: Army[];
  city: City | null;
  attFaction: number;
  defFaction: number;
  /** The attack comes from ships. */
  landing: boolean;
}

/**
 * What troops lose by fighting their way ashore: no room to charge, wet bowstrings, shaken nerves.
 * In simulated battles this is worth about a fifth of their strength; LANDING_STRENGTH is the same
 * estimate for auto-resolve and the AI.
 */
const LANDING: Pick<SideMods, 'atk' | 'morale' | 'chargeMul' | 'ammoMul'> = {
  atk: -3,
  morale: -8,
  chargeMul: 0.5,
  ammoMul: 0.7,
};
const GENERAL_ATK = 1.5;

/**
 * Everyone who takes part: the two armies in contact plus friends standing next to the field. Forces
 * aboard ships only join a landing, on the attacker's side.
 */
export function sidesOf(s: GameState, e: Encounter): Sides {
  const att = armyById(s, e.attacker)!,
    def = armyById(s, e.defender) ?? null,
    city = cityById(s, e.city) ?? null;
  const defFaction = city ? city.owner : def!.owner;
  const g = gridOf(s),
    ring = new Set(g.adj(e.tile)),
    landing = atSea(s, att);
  const help = (f: number, main: Army | null, ships: boolean): Army[] =>
    s.armies.filter(
      (a) =>
        a.owner === f &&
        a.kind === 'army' &&
        a !== main &&
        ring.has(a.tile) &&
        (ships || !atSea(s, a)) &&
        !s.cities.some((c) => c.tile === a.tile && c.owner === f && c !== city),
    );
  return {
    att,
    attHelp: help(att.owner, att, landing),
    def,
    defHelp: help(defFaction, def, false),
    city,
    attFaction: att.owner,
    defFaction,
    landing,
  };
}

function modsFor(s: GameState, f: number, level: number): SideMods {
  const fac = s.factions[f],
    bonus = civOf(s, f).bonus;
  return {
    atk: level * GENERAL_ATK,
    armorMul: fac.techs.includes('steel') ? 1.1 : 1,
    morale:
      (bonus.morale ?? 0) + level * 2 + (!fac.human && f !== s.raiders && s.difficulty === 'hard' ? 4 : 0),
    chargeMul: bonus.chargeMul ?? 1,
    rangeMul: bonus.rangeMul ?? 1,
    ammoMul: bonus.ammoMul ?? 1,
  };
}

export function buildSetup(s: GameState, e: Encounter): BattleSetup {
  const d = sidesOf(s, e),
    t = s.tiles[e.tile];
  const side = (f: number, main: Army | null, help: Army[], city: City | null): SideSetup => {
    const civ = civOf(s, f),
      units: UnitSetup[] = [];
    for (const a of main ? [main, ...help] : help)
      for (const r of a.regs)
        if (units.length < BATTLE_CAP)
          units.push({
            regId: r.id,
            type: r.type,
            men: r.men,
            xp: r.xp,
            ...(r.equipment?.length && { equipment: [...r.equipment] }),
            ...(r.banner && { banner: r.banner }),
          });
    if (city) {
      for (let i = 0; i < militia(city) && units.length < BATTLE_CAP; i++) {
        const men = Math.round(UNITS.militia.men * city.guard);
        if (men > 5) units.push({ regId: -1 - i, type: 'militia', men, xp: 0 });
      }
    }
    const gen = (main ?? help[0])?.general ?? null;
    return {
      faction: f,
      civ: civ.id,
      name: civ.name,
      color: civ.color,
      accent: civ.accent,
      general: gen ? { name: gen.name, level: gen.level } : null,
      units,
      mods: modsFor(s, f, gen?.level ?? 0),
    };
  };
  const attS = side(d.attFaction, d.att, d.attHelp, null),
    defS = side(d.defFaction, d.def, d.defHelp, d.city);
  if (d.landing) {
    attS.mods.atk += LANDING.atk;
    attS.mods.morale += LANDING.morale;
    attS.mods.chargeMul *= LANDING.chargeMul;
    attS.mods.ammoMul *= LANDING.ammoMul;
  }
  // No battle is fought on water; the types cannot tell.
  const biome: Biome = t.t === 'coast' || t.t === 'ocean' ? 'grass' : t.t;
  return {
    seed: withRng(s, (r) => r.int(1e9)),
    sides: [attS, defS],
    player: s.factions[d.attFaction].human ? 0 : s.factions[d.defFaction].human ? 1 : -1,
    biome,
    hills: t.hill,
    forest: t.forest,
    city: d.city ? { name: d.city.name, walls: d.city.buildings.includes('walls'), pop: d.city.pop } : null,
    title: d.city
      ? `${d.landing ? 'Landing at' : 'Assault on'} ${d.city.name}`
      : d.landing
        ? 'Battle on the shore'
        : t.hill
          ? 'Battle in the hills'
          : t.forest
            ? 'Battle in the woods'
            : `Battle on the ${t.t === 'grass' ? 'grassland' : t.t}`,
  };
}

/** What a nation's gift for shooting or charging adds to one of its regiments, by nation and type. */
const PERKS = new Map<string, number>();
function perk(civ: string, type: string): number {
  const { rangeMul, ammoMul, chargeMul } = CIV[civ]?.bonus ?? {};
  if (!rangeMul && !ammoMul && !chargeMul) return 1;
  const key = `${civ} ${type}`,
    d = UNITS[type];
  let k = PERKS.get(key);
  if (k === undefined) {
    const gifted = {
      ...d,
      range: d.range * (rangeMul ?? 1),
      ammo: d.ammo * (ammoMul ?? 1),
      charge: d.charge * (chargeMul ?? 1),
    };
    PERKS.set(key, (k = rating(gifted) / rating(d)));
  }
  return k;
}

/** Rough strength of each side including terrain, used for the odds bar and auto-resolve. */
export function odds(setup: BattleSetup): [number, number] {
  const pow = (i: 0 | 1): number => {
    const sd = setup.sides[i];
    let p = sd.units.reduce((n, u) => {
      const d = UNITS[u.type];
      return (
        n + d.power * (u.men / d.men) * (1 + u.xp * 0.05) * carriedPower(u.type, u) * perk(sd.civ, u.type)
      );
    }, 0);
    if (sd.general) p = (p + 8) * (1 + sd.general.level * 0.04);
    // The general's own bonus is counted above, so this is only what the situation adds or takes away.
    p *= 1 + (sd.mods.atk - (sd.general?.level ?? 0) * GENERAL_ATK) * 0.05;
    return p * (1 + sd.mods.morale * 0.005) * (sd.mods.armorMul > 1 ? 1.05 : 1);
  };
  let d = pow(1);
  if (setup.city?.walls) d *= WALLS[hasEngines(setup.sides[0].units) ? 'breached' : 'whole'];
  else if (setup.city) d *= 1.1;
  else d *= (setup.hills ? 1.15 : 1) * (setup.forest ? 1.08 : 1);
  return [pow(0), d];
}

export function autoResolve(s: GameState, setup: BattleSetup): BattleOutcome {
  return withRng(s, (r) => {
    let [a, d] = odds(setup);
    a *= r.range(0.86, 1.14);
    d *= r.range(0.86, 1.14);
    const winner: 0 | 1 = a > d ? 0 : 1;
    const ratio = clamp(Math.min(a, d) / Math.max(a, d, 0.01), 0, 1);
    const loss = [0, 0];
    loss[winner] = 0.05 + 0.5 * Math.pow(ratio, 1.6);
    loss[1 - winner] = 0.55 + 0.3 * (1 - ratio);
    const men: Record<number, number> = {},
      losses: [number, number] = [0, 0];
    setup.sides.forEach((sd, i) => {
      for (const u of sd.units) {
        const l = clamp(loss[i] * r.range(0.55, 1.45), 0, 1);
        const lost = Math.round(u.men * l);
        men[u.regId] = u.men - lost;
        losses[i] += lost;
      }
    });
    // Militia of both sides share negative ids only on the defending side, so the map is unambiguous.
    return {
      winner,
      men,
      losses,
      kills: [losses[1], losses[0]],
      generalDead: [winner !== 0 && r.chance(0.3), winner !== 1 && r.chance(0.3)],
      auto: true,
    };
  });
}

export function applyOutcome(s: GameState, e: Encounter, setup: BattleSetup, o: BattleOutcome): void {
  const d = sidesOf(s, e);
  const won = o.winner === 0;
  const groups: [Army[], 0 | 1][] = [
    [[d.att, ...d.attHelp], 0],
    [[...(d.def ? [d.def] : []), ...d.defHelp], 1],
  ];

  for (const [armies, side] of groups) {
    const victory = o.winner === side;
    for (const a of armies) {
      for (const r of a.regs) {
        if (!(r.id in o.men)) continue;
        r.men = o.men[r.id];
        r.xp = Math.min(9, r.xp + (victory ? 1 : 0.5));
      }
      a.regs = a.regs.filter((r) => r.men >= Math.max(1, UNITS[r.type].men * 0.1));
      a.resting = false;
      a.path = [];
      gainGeneralXp(a, victory ? 40 : 15);
    }
    if (o.generalDead[side] && armies[0]) {
      const old = armies[0].general.name;
      armies[0].general = { name: newGeneralName(s, armies[0].owner), level: 1, xp: 0 };
      if (s.factions[armies[0].owner].human)
        log(s, `${old} fell in battle. ${armies[0].general.name} takes command.`, 'bad', e.tile);
    }
    for (const a of armies) if (!a.regs.length) removeArmy(s, a);
  }
  d.att.mp = 0;

  if (d.city) {
    const init = setup.sides[1].units.filter((u) => u.regId < 0);
    const start = init.reduce((n, u) => n + u.men, 0),
      left = init.reduce((n, u) => n + (o.men[u.regId] ?? 0), 0);
    d.city.guard = start ? clamp(d.city.guard * (left / start), 0.1, 1) : 0.1;
  }

  const names = `${civOf(s, d.attFaction).adj} attack ${d.city ? `on ${d.city.name}` : `on the ${civOf(s, d.defFaction).adj} army`}`;
  if (d.attFaction === 0 || d.defFaction === 0)
    log(
      s,
      `${names} ${won ? 'succeeds' : 'is beaten back'}: ${o.losses[0]} attackers and ${o.losses[1]} defenders lost.`,
      (won ? d.attFaction : d.defFaction) === 0 ? 'good' : 'bad',
      e.tile,
    );

  if (won) {
    if (d.def && s.armies.includes(d.def)) retreat(s, d.def, d.att.tile);
    if (d.city) {
      // Civilians in the city are lost with it.
      s.armies = s.armies.filter((a) => a.tile !== e.tile || a.owner === d.attFaction);
      if (d.attFaction === s.raiders) {
        d.city.pop = Math.max(1, d.city.pop - 1);
        const loot = Math.min(80, Math.max(0, s.factions[d.defFaction].gold * 0.5));
        s.factions[d.defFaction].gold -= loot;
        d.city.unrest = 2;
        if (d.defFaction === 0)
          log(s, `Raiders sack ${d.city.name} and carry off ${Math.round(loot)} gold.`, 'bad', d.city.tile);
      } else captureCity(s, d.city, d.attFaction);
    }
    const raidedCity = d.city && d.attFaction === s.raiders;
    if (s.armies.includes(d.att) && !armyAt(s, e.tile) && !raidedCity) {
      d.att.tile = e.tile;
      const t = s.tiles[e.tile];
      if (t.camp && d.attFaction !== s.raiders) {
        t.camp = false;
        s.factions[d.attFaction].gold += 60;
        if (d.attFaction === 0) log(s, 'Raider camp burned. You recover 60 gold.', 'good', e.tile);
      }
      for (const c of s.armies.filter(
        (a) => a.tile === e.tile && a.kind !== 'army' && atWar(s, a.owner, d.attFaction),
      )) {
        if (c.kind === 'settler' && d.attFaction !== s.raiders) {
          c.owner = d.attFaction;
          c.path = [];
          c.mp = 0;
        } else removeArmy(s, c);
      }
    }
  }
  if (d.attFaction !== s.raiders && d.defFaction !== s.raiders) checkElimination(s, d.defFaction);

  refreshExplored(s);
}

function retreat(s: GameState, a: Army, from: number): void {
  const g = gridOf(s);
  const opts = g.adj(a.tile).filter(
    (n) =>
      // Beaten troops have no time to board ships.
      !isWater(s.tiles[n]) &&
      stepCost(s, n, a.owner) < Infinity &&
      !armyAt(s, n) &&
      (civilianAt(s, n)?.owner ?? a.owner) === a.owner &&
      n !== from &&
      !s.cities.some((c) => c.tile === n && c.owner !== a.owner) &&
      (tileFaction(s, n) < 0 || tileFaction(s, n) === a.owner || atWar(s, a.owner, tileFaction(s, n))),
  );
  opts.sort((x, y) => g.dist(y, from) - g.dist(x, from));
  if (!opts.length) {
    removeArmy(s, a);
    return;
  }
  a.tile = opts[0];
  a.mp = 0;
}
