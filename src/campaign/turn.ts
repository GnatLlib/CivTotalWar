import { unlocks } from '../data/rosters';
import { UNITS } from '../data/units';
import { TECH } from '../data/techs';
import { aiTurn, autoImprove, raiderTurn, type AiHooks } from './ai';
import {
  advance,
  armiesOf,
  atSea,
  atWar,
  canComplete,
  citiesOf,
  cityAt,
  cityReport,
  cityTiles,
  claimNext,
  completeItem,
  cultureNeed,
  factionReport,
  growthNeed,
  isKnown,
  itemCost,
  itemName,
  log,
  maxMp,
  refreshExplored,
  removeArmy,
  score,
  tileFaction,
} from './rules';
import type { GameState } from './types';

/** Advance one faction's economy by a turn. */
export function economy(s: GameState, f: number): void {
  const fac = s.factions[f];
  if (!fac.alive || f === s.raiders) return;
  const rep = factionReport(s, f);
  fac.gold += rep.gold;

  if (fac.research) {
    const id = fac.research;
    fac.progress[id] = (fac.progress[id] ?? 0) + rep.sci;
    if (fac.progress[id] >= TECH[id].cost) {
      fac.techs.push(id);
      const over = fac.progress[id] - TECH[id].cost;
      delete fac.progress[id];
      fac.research = null;
      if (fac.human) {
        const raise = unlocks(fac.civ, id).units.map((d) => d.name);
        log(
          s,
          `${TECH[id].name} discovered: ${TECH[id].effect}.${raise.length ? ` New regiments: ${raise.join(', ')}.` : ''}`,
          'good',
        );
        fac.progress.spare = (fac.progress.spare ?? 0) + over;
      }
    }
  }

  for (const c of citiesOf(s, f)) {
    const r = cityReport(s, c);
    c.food += r.surplus;
    const need = growthNeed(c.pop);
    if (c.food >= need) {
      c.pop++;
      c.food -= need;
      if (fac.human) log(s, `${c.name} grows to ${c.pop}.`, 'info', c.tile);
    } else if (c.food < 0) {
      if (c.pop > 1 && c.food < -6) {
        c.pop--;
        c.food = 0;
        if (fac.human) log(s, `${c.name} is starving.`, 'bad', c.tile);
      } else c.food = Math.max(c.food, -8);
    }
    c.queue = c.queue.filter(isKnown);
    const it = c.queue[0];
    if (it) {
      c.prod += r.prod;
      const cost = itemCost(s, c, it);
      if (c.prod >= cost) {
        if (canComplete(s, c, it)) {
          c.prod = Math.min(c.prod - cost, 40);
          c.queue.shift();
          completeItem(s, c, it);
          if (fac.human) log(s, `${c.name} completes ${itemName(it)}.`, 'info', c.tile);
        } else {
          c.prod = cost;
          if (fac.human)
            log(
              s,
              it.id === 'settler'
                ? `${c.name} needs 2 population to send settlers.`
                : `${c.name} has no room for ${itemName(it)}. Move the garrison out.`,
              'bad',
              c.tile,
            );
        }
      }
    } else c.prod = Math.min(40, c.prod + r.prod * 0.5);
    c.culture += r.culture;
    const cn = cultureNeed(cityTiles(s, c).length);
    if (c.culture >= cn) {
      const t = claimNext(s, c);
      if (t >= 0) {
        c.culture -= cn;
        s.tiles[t].owner = c.id;
      }
    }
    if (c.unrest > 0) c.unrest--;
    const besieged = s.armies.some(
      (a) => a.kind === 'army' && atWar(s, f, a.owner) && cityTiles(s, c).includes(a.tile),
    );
    c.guard = Math.min(1, c.guard + (besieged ? 0.04 : 0.15));
  }
  s.tiles.forEach((t, i) => {
    if (t.impTurns > 0 && tileFaction(s, i) === f) t.impTurns--;
  });

  // Unpaid soldiers go home.
  if (fac.gold < 0) {
    fac.gold = 0;
    const armies = armiesOf(s, f).filter((a) => a.regs.length);
    for (const a of armies) for (const r of a.regs) if (UNITS[r.type].upkeep) r.men = Math.floor(r.men * 0.9);
    if (fac.human && armies.length) log(s, 'The treasury is empty. Unpaid soldiers are deserting.', 'bad');
  }
}

export function refit(s: GameState, f: number): void {
  for (const a of armiesOf(s, f)) {
    const rested = a.mp >= maxMp(s, a);
    const own = f === s.raiders ? s.tiles[a.tile].camp : tileFaction(s, a.tile) === f;
    const city = cityAt(s, a.tile);
    // Nobody recovers aboard ship.
    const heal = atSea(s, a) ? 0 : city ? 0.25 : own ? 0.12 : rested ? 0.05 : 0;
    for (const r of a.regs) {
      const m = UNITS[r.type].men;
      if (r.men < m) r.men = Math.min(m, Math.ceil(r.men + m * heal));
    }
    a.regs = a.regs.filter((r) => r.men >= Math.max(1, UNITS[r.type].men * 0.1));
    if (a.kind === 'army' && !a.regs.length) {
      removeArmy(s, a);
      continue;
    }
    a.mp = maxMp(s, a);
  }
}

export function checkVictory(s: GameState): void {
  if (s.winner) return;
  const majors = s.factions.filter((f) => f.id !== s.raiders);
  for (const f of majors)
    if (f.techs.includes('enlightenment')) {
      s.winner = { faction: f.id, how: 'scholarship' };
      return;
    }
  const alive = majors.filter((f) => f.alive);
  if (alive.length === 1) {
    s.winner = { faction: alive[0].id, how: 'conquest' };
    return;
  }
  const caps = s.cities.filter((c) => c.capitalOf >= 0);
  if (caps.length === majors.length && caps.every((c) => c.owner === caps[0].owner)) {
    s.winner = { faction: caps[0].owner, how: 'conquest' };
    return;
  }
  if (!s.factions[0].alive) {
    s.winner = { faction: alive.sort((a, b) => score(s, b.id) - score(s, a.id))[0].id, how: 'conquest' };
    return;
  }
  if (s.turn > s.maxTurns)
    s.winner = { faction: alive.sort((a, b) => score(s, b.id) - score(s, a.id))[0].id, how: 'score' };
}

/** Finish the human's marches, run every other faction, then roll the turn over. */
export async function endTurn(s: GameState, h: AiHooks): Promise<void> {
  for (const a of armiesOf(s, 0)) {
    if (!a.path.length || a.mp <= 0 || !s.armies.includes(a)) continue;
    const from = a.tile,
      r = advance(s, a);
    if (r.steps.length) await h.move(a, from, r);
    if (r.encounter) await h.fight(r.encounter);
  }
  for (const f of s.factions) if (!f.human && f.id !== s.raiders && !s.winner) await aiTurn(s, f.id, h);
  await raiderTurn(s, h);
  s.turn++;
  for (const f of s.factions) {
    economy(s, f.id);
    refit(s, f.id);
  }
  if (s.factions[0].autoImprove) autoImprove(s, 0, 60);
  refreshExplored(s);
  checkVictory(s);
}
