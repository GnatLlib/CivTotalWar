/** The choice before a battle and the report after an auto-resolved one. */

import { audio } from '../../audio';
import type { BattleOutcome, BattleSetup } from '../../battle/types';
import type { Banner, Gear } from '../../data/gear';
import { UNITS } from '../../data/units';
import { h, hex, tooltip } from '../../ui/dom';
import { unitIcon } from '../../ui/icons';
import { modal } from '../../ui/modal';
import { odds } from '../encounter';
import type { CampaignUi } from './context';
import { carriedBy } from './regiment-facts';
import { carriedIcons, regimentTip } from './regiment-view';

export function preBattle(
  ui: CampaignUi,
  setup: BattleSetup,
  landing: boolean,
): Promise<'fight' | 'auto' | 'leave'> {
  const [a, d] = odds(setup),
    me = setup.player as 0 | 1,
    share = (me === 0 ? a : d) / (a + d);
  const word =
    share > 0.68
      ? 'You should win easily'
      : share > 0.55
        ? 'The odds favour you'
        : share > 0.45
          ? 'An even fight'
          : share > 0.32
            ? 'The odds are against you'
            : 'You are badly outmatched';
  audio.play('horn', 0.7);
  const col = (i: 0 | 1): HTMLElement => {
    const sd = setup.sides[i],
      groups = new Map<string, { n: number; men: number; carried: Set<Gear | Banner> }>();
    for (const u of sd.units) {
      const g = groups.get(u.type) ?? { n: 0, men: 0, carried: new Set() };
      for (const x of carriedBy(u.type, u)) g.carried.add(x);
      g.n++;
      g.men += u.men;
      groups.set(u.type, g);
    }
    return h(
      'div.army-col',
      { style: `--c:${hex(sd.color)}` },
      h('h3', {}, sd.name),
      h('p', {}, sd.general ? `${sd.general.name}, rank ${sd.general.level}` : 'No general'),
      h(
        'ul',
        {},
        ...[...groups].map(([t, g]) =>
          tooltip(
            h(
              'li',
              {},
              h('span', { html: unitIcon(t) }),
              h('span', {}, `${g.n > 1 ? `${g.n} × ` : ''}${UNITS[t].name}`),
              carriedIcons([...g.carried]),
              h('b.num', {}, g.men),
            ),
            () => regimentTip(UNITS[t], [...g.carried], []),
          ),
        ),
      ),
    );
  };
  const notes = [
    landing
      ? `${me === 0 ? 'Your' : 'Enemy'} troops wade ashore: no weight in the charge, fewer arrows, lower morale.`
      : '',
    setup.city?.walls ? 'Walls: break the gates, or bring siege engines.' : '',
    setup.hills && !setup.city ? 'The defender holds the high ground.' : '',
    setup.forest && !setup.city ? 'Woods slow cavalry, shelter men from arrows and can hide an ambush.' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return new Promise((res) => {
    const m = setup.sides[me],
      f = setup.sides[1 - me];
    modal({
      title: setup.title,
      cls: 'prebattle',
      body: [
        h('div.cols', {}, col(me), col((1 - me) as 0 | 1)),
        h(
          'div.powerbar',
          { style: `--a:${hex(m.color)};--b:${hex(f.color)}` },
          h('i', { style: `width:${share * 100}%` }),
        ),
        h('p.odds', {}, `${word}. ${notes}`),
      ],
      actions: [
        ...(me === 0 ? [{ label: 'Withdraw', run: () => res('leave' as const) }] : []),
        { label: 'Auto-resolve', run: () => res('auto') },
        { label: 'Fight the battle', primary: true, run: () => res('fight') },
      ],
    });
  });
}

export function autoReport(ui: CampaignUi, setup: BattleSetup, o: BattleOutcome): Promise<void> {
  const me = setup.player as 0 | 1,
    won = o.winner === me;
  audio.play(won ? 'win' : 'lose', 0.6);
  return new Promise((res) =>
    modal({
      title: won ? 'Victory' : 'Defeat',
      body: [
        h(
          'p',
          {},
          `${won ? 'You carry the day.' : 'Your troops are beaten.'} You lose ${o.losses[me]} men, the enemy ${o.losses[1 - me]}.`,
        ),
      ],
      actions: [{ label: 'Continue', primary: true, run: () => res() }],
    }),
  );
}
