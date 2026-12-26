/**
 * All nations' ready-made armies against each other, both ways round: `node tools/run.mjs nations [rounds]`.
 * Prints how often each nation wins in each age.
 */
import { BattleAI } from '../src/battle/ai';
import { BattleSim } from '../src/battle/sim';
import { NO_MODS, type SideSetup } from '../src/battle/types';
import { ARMY_BOOKS, type Era } from '../src/data/armies';
import { CIV } from '../src/data/civs';
import { UNITS } from '../src/data/units';

const [shard, shards] = [Number(process.argv[2]), Number(process.argv[3])],
  rounds = Number(process.argv[5] ?? 1),
  names = Object.keys(ARMY_BOOKS).filter((c) => ARMY_BOOKS[c].units.length),
  ERAS: Era[] = ['early', 'classical', 'late'];

function army(civ: string, era: Era): SideSetup {
  const b = CIV[civ].bonus;
  let id = 1;
  return {
    faction: 0,
    civ,
    name: civ,
    color: 0,
    accent: 0,
    general: { name: 'G', level: 2 },
    mods: {
      ...NO_MODS,
      morale: b.morale ?? 0,
      chargeMul: b.chargeMul ?? 1,
      rangeMul: b.rangeMul ?? 1,
      ammoMul: b.ammoMul ?? 1,
    },
    units: ARMY_BOOKS[civ].armies[era].flatMap(([type, n]) =>
      Array.from({ length: n }, () => ({ regId: id++, type, men: UNITS[type].men, xp: 0 })),
    ),
  };
}
let job = 0;
for (const era of ERAS)
  for (const a of names)
    for (const b of names)
      for (let r = 0; r < rounds; r++) {
        if (a === b) continue;
        const i = job++;
        if (i % shards !== shard) continue;
        const sim = new BattleSim({
          seed: 1000 + i * 7,
          sides: [army(a, era), army(b, era)],
          player: -1,
          biome: 'grass',
          hills: r % 3 === 1,
          forest: r % 3 === 2,
          city: null,
          title: '',
        });
        const ais = [new BattleAI(sim, 0), new BattleAI(sim, 1)];
        sim.start();
        while (sim.phase !== 'over' && sim.time < 2400) {
          if (sim.tick % 20 === 0) for (const x of ais) x.update();
          sim.step();
          sim.events.length = 0;
        }
        const men = [0, 0],
          start = [0, 0];
        for (const u of sim.units) {
          start[u.side] += u.men0;
          men[u.side] += u.alive;
        }
        console.log(
          `${i}|${JSON.stringify({ era, a, b, w: sim.winner, t: Math.round(sim.time), left: men.map((m, k) => +(m / start[k]).toFixed(2)), n: sim.n })}`,
        );
      }
