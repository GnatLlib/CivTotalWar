import { audio } from '../audio';
import { volumeControls } from '../audio/controls';
import { NO_MODS, type BattleSetup, type SideSetup } from '../battle/types';
import type { Difficulty, NewGame } from '../campaign/types';
import { CIVS, CIV } from '../data/civs';
import { UNITS } from '../data/units';
import { load } from '../save';
import type { GameState } from '../campaign/types';
import { h, hex, onColor } from './dom';
import { factionOverview } from './factions';
import { icon } from './icons';
import { modal } from './modal';

export interface MenuHost {
  start(o: NewGame): void;
  resume(s: GameState): void;
  quick(b: BattleSetup): void;
}

function pickers<T extends string>(
  label: string,
  opts: [T, string][],
  value: T,
  set: (v: T) => void,
): HTMLElement {
  const box = h('div.seg', { role: 'group', 'aria-label': label });
  const draw = (): void =>
    box.replaceChildren(
      ...opts.map(([v, t]) =>
        h(
          'button',
          {
            class: v === value ? 'on' : '',
            'aria-pressed': v === value,
            onclick: () => {
              value = v;
              set(v);
              audio.play('click');
              draw();
            },
          },
          t,
        ),
      ),
    );
  draw();
  return h('div.field', {}, h('span.lbl', {}, label), box);
}

export function mainMenu(host: MenuHost): () => void {
  const ui = document.getElementById('ui')!;
  const auto = load('auto'),
    manual = load('manual');
  const go = (f: () => void) => (): void => {
    audio.unlock();
    audio.play('click');
    f();
  };
  const recent = [auto, manual].filter((x): x is GameState => !!x).sort((a, b) => b.turn - a.turn)[0];
  const el = h(
    'main.menu',
    {},
    h(
      'div.title',
      {},
      h('h1', {}, 'Hexarch'),
      h('p', {}, 'Rule the map by turns. Win the field in real time.'),
    ),
    h(
      'nav',
      {},
      recent
        ? h(
            'button.primary',
            { onclick: go(() => host.resume(auto ?? recent)) },
            'Continue',
            h('small', {}, `${CIV[(auto ?? recent).factions[0].civ].name}, turn ${(auto ?? recent).turn}`),
          )
        : null,
      h(
        'button',
        { class: recent ? 'plain' : 'primary', onclick: go(() => newCampaign(host)) },
        'New campaign',
      ),
      manual && auto
        ? h(
            'button.plain',
            { onclick: go(() => host.resume(manual)) },
            'Load saved game',
            h('small', {}, `${CIV[manual.factions[0].civ].name}, turn ${manual.turn}`),
          )
        : null,
      h('button.plain', { onclick: go(() => quickBattle(host)) }, 'Quick battle'),
      h('button.plain', { onclick: go(factionOverview) }, 'Faction overview'),
      h('button.plain', { onclick: go(howToPlay) }, 'How to play'),
      volumeControls(),
    ),
  );
  ui.append(el);
  return () => el.remove();
}

function newCampaign(host: MenuHost): void {
  const o: NewGame = {
    civ: 'rome',
    rivals: 3,
    size: 'standard',
    difficulty: 'normal',
    seed: Math.floor(Math.random() * 1e9),
  };
  const grid = h('div.civs');
  const draw = (): void =>
    grid.replaceChildren(
      ...CIVS.map((c) =>
        h(
          'button.civ',
          {
            class: c.id === o.civ ? 'on' : '',
            'aria-pressed': c.id === o.civ,
            style: `--c:${hex(c.color)};--t:${onColor(c.color)}`,
            onclick: () => {
              o.civ = c.id;
              audio.play('click');
              draw();
            },
          },
          h('i.crest', { html: icon('shield') }),
          h('b', {}, c.name),
          h('small', {}, c.leader),
          h('span', {}, c.perk),
        ),
      ),
    );
  draw();
  const seed = h('input', {
    type: 'text',
    inputMode: 'numeric',
    value: String(o.seed),
    'aria-label': 'Map seed',
  });
  modal({
    title: 'New campaign',
    cls: 'newgame',
    closable: true,
    body: [
      grid,
      h(
        'div.fields',
        {},
        pickers(
          'Rivals',
          [
            ['2', '2'],
            ['3', '3'],
            ['4', '4'],
            ['5', '5'],
          ],
          '3',
          (v) => {
            o.rivals = Number(v);
          },
        ),
        pickers(
          'Map',
          [
            ['small', 'Small'],
            ['standard', 'Standard'],
            ['large', 'Large'],
          ],
          'standard',
          (v) => {
            o.size = v as NewGame['size'];
          },
        ),
        pickers(
          'Difficulty',
          [
            ['easy', 'Easy'],
            ['normal', 'Normal'],
            ['hard', 'Hard'],
          ],
          'normal',
          (v) => {
            o.difficulty = v as Difficulty;
          },
        ),
        h('label.field', {}, h('span.lbl', {}, 'Map seed'), seed),
      ),
    ],
    actions: [
      {
        label: 'Begin',
        primary: true,
        run: () => {
          o.seed = Math.abs(Math.floor(Number(seed.value))) % 2147483647 || o.seed;
          host.start(o);
        },
      },
    ],
  });
}

const ROSTER: Record<string, string[]> = {
  early: [
    'warband',
    'warband',
    'warband',
    'spearmen',
    'spearmen',
    'spearmen',
    'archers',
    'archers',
    'horsemen',
  ],
  classical: [
    'swordsmen',
    'swordsmen',
    'swordsmen',
    'spearmen',
    'spearmen',
    'spearmen',
    'archers',
    'archers',
    'archers',
    'horsemen',
    'horsemen',
    'catapults',
  ],
  late: [
    'heavy',
    'heavy',
    'heavy',
    'heavy',
    'pikemen',
    'pikemen',
    'pikemen',
    'swordsmen',
    'swordsmen',
    'crossbows',
    'crossbows',
    'crossbows',
    'archers',
    'cataphracts',
    'cataphracts',
    'horsemen',
    'catapults',
    'catapults',
  ],
};
export function quickSetup(o: {
  era: string;
  place: string;
  odds: string;
  civ?: string;
  foe?: string;
}): BattleSetup {
  let id = 1;
  const mk = (civ: string, list: string[], level: number): SideSetup => ({
    faction: 0,
    civ,
    name: CIV[civ].name,
    color: CIV[civ].color,
    accent: CIV[civ].accent,
    general: { name: CIV[civ].generals[0], level },
    units: list.map((type) => ({ regId: id++, type, men: UNITS[type].men, xp: 0 })),
    mods: { ...NO_MODS },
  });
  const list = ROSTER[o.era],
    extra = o.odds === 'hard' ? list.slice(0, Math.ceil(list.length / 4)) : [],
    less = o.odds === 'easy' ? Math.ceil(list.length / 4) : 0;
  const siege = o.place === 'storm' || o.place === 'hold';
  const mine = mk(
    o.civ ?? 'rome',
    siege && o.place === 'storm' && !list.includes('catapults') ? [...list, 'catapults'] : list,
    2,
  );
  const foe = mk(o.foe ?? 'carthage', [...list.slice(0, list.length - less), ...extra].slice(0, 18), 2);
  if (siege) {
    const d = o.place === 'storm' ? foe : mine;
    d.units = d.units.filter((_, i) => i % 5 !== 4);
    d.units.push(...[-1, -2, -3].map((regId) => ({ regId, type: 'militia', men: 60, xp: 0 })));
  }
  const att = o.place !== 'hold';
  return {
    seed: Math.floor(Math.random() * 1e9),
    sides: att ? [mine, foe] : [foe, mine],
    player: att ? 0 : 1,
    biome: o.place === 'forest' ? 'grass' : 'plains',
    hills: o.place === 'hills',
    forest: o.place === 'forest',
    city: siege ? { name: att ? 'Carthago' : 'Roma', walls: true, pop: 8 } : null,
    title: siege ? (att ? 'Storming Carthago' : 'The defence of Roma') : 'Quick battle',
  };
}
function quickBattle(host: MenuHost): void {
  const o = { era: 'classical', place: 'open', odds: 'even' };
  modal({
    title: 'Quick battle',
    cls: 'newgame',
    closable: true,
    body: [
      h(
        'div.fields',
        {},
        pickers(
          'Armies',
          [
            ['early', 'Early'],
            ['classical', 'Classical'],
            ['late', 'Late'],
          ],
          o.era,
          (v) => {
            o.era = v;
          },
        ),
        pickers(
          'Battlefield',
          [
            ['open', 'Plains'],
            ['hills', 'Hills'],
            ['forest', 'Forest'],
            ['storm', 'Storm a city'],
            ['hold', 'Hold a city'],
          ],
          o.place,
          (v) => {
            o.place = v;
          },
        ),
        pickers(
          'Enemy',
          [
            ['easy', 'Weaker'],
            ['even', 'Equal'],
            ['hard', 'Stronger'],
          ],
          o.odds,
          (v) => {
            o.odds = v;
          },
        ),
      ),
    ],
    actions: [{ label: 'To battle', primary: true, run: () => host.quick(quickSetup(o)) }],
  });
}

export function howToPlay(): void {
  const keys = (rows: [string, string][]): HTMLElement =>
    h('dl.keys', {}, ...rows.flatMap(([k, t]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, t)]));
  modal({
    title: 'How to play',
    cls: 'help',
    closable: true,
    body: [
      h(
        'div.cols',
        {},
        h(
          'section',
          {},
          h('h3', {}, 'The campaign'),
          h(
            'p',
            {},
            'Found cities, research, recruit regiments and march them as armies. Win by taking every rival capital, by completing Enlightenment, or by leading the score on the last turn.',
          ),
          h(
            'p',
            {},
            'Pottery lets your people sail. March onto a coast to board ships, and onto a shore to land; either ends the move. Mathematics opens the ocean.',
          ),
          keys([
            ['Left click', 'Select. Click again to cycle what stands on a tile'],
            ['Right click', 'March, merge or attack'],
            ['Enter', 'Next thing to do, then end turn'],
            ['N', 'Next idle army'],
            ['Space', 'Hold here'],
            ['B', 'Found city'],
            ['T', 'Research'],
            ['G', 'Hex grid'],
          ]),
        ),
        h(
          'section',
          {},
          h('h3', {}, 'The battle'),
          h(
            'p',
            {},
            'Men break before they die. Pin the enemy with infantry, then hit the flank or rear with cavalry. Keep horses away from spear fronts, and keep your general close but alive.',
          ),
          h(
            'p',
            {},
            'Regiments standing in woods are hidden until spotted. Charge from hiding to shock the enemy.',
          ),
          keys([
            ['Left drag', 'Select several regiments'],
            ['Right click', 'March, or attack an enemy. Double-click to run'],
            ['Right drag', 'Draw a battle line and its facing'],
            ['Space', 'Pause and give orders'],
            ['Ctrl+1…9', 'Set a group; press the number to recall it'],
            ['H R G F', 'Halt, run, hold, fire at will'],
            ['L B V', 'Loose order, shield wall, wedge'],
            ['T', 'Rally nearby troops'],
          ]),
        ),
        h(
          'section',
          {},
          h('h3', {}, 'Camera'),
          keys([
            ['W A S D', 'Move'],
            ['Q E', 'Turn, or drag the middle button'],
            ['Wheel', 'Zoom'],
            ['Shift', 'Move faster'],
          ]),
        ),
      ),
    ],
    actions: [{ label: 'Close', primary: true }],
  });
}
