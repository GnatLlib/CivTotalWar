/** The selected tile, and the words used to describe any tile. */

import { audio } from '../../audio';
import { IMPROVEMENT, RESOURCE, TERRAIN } from '../../data/terrain';
import { h } from '../../ui/dom';
import { icon } from '../../ui/icons';
import {
  canImprove,
  civOf,
  improve,
  IMPROVE_COST,
  improvementFor,
  isWater,
  stepCost,
  tileFaction,
  tileYields,
} from '../rules';
import type { CampaignUi } from './context';
import { panelHead, yieldRow } from './format';
import { sailNote } from './sea';

export function tileDesc(ui: CampaignUi, t: number): { name: string; notes: string[] } {
  const s = ui.s,
    x = s.tiles[t];
  const name = x.mountain
    ? 'Mountain'
    : `${TERRAIN[x.t].name}${x.hill ? ' hills' : ''}${x.forest ? ', forest' : ''}`;
  const f = tileFaction(s, t),
    notes: string[] = [];
  if (x.res) notes.push(RESOURCE[x.res].name);
  if (x.imp)
    notes.push(
      x.impTurns ? `${IMPROVEMENT[x.imp].name} (${x.impTurns} turns left)` : IMPROVEMENT[x.imp].name,
    );
  if (x.camp) notes.push('Raider camp');
  if (x.ruin) notes.push('Ancient ruins');
  if (f >= 0) notes.push(civOf(s, f).name);
  return { name, notes };
}

export function tilePanel(ui: CampaignUi, t: number): void {
  const s = ui.s,
    d = tileDesc(ui, t),
    x = s.tiles[t],
    c = canImprove(s, 0, t),
    cost = stepCost(s, t, 0);
  const own = tileFaction(s, t) === 0,
    imp = improvementFor(x);
  ui.side.replaceChildren(
    panelHead(ui, d.name, d.notes.join(' · ') || (isWater(x) ? 'Open water' : 'Unclaimed land')),
    yieldRow(tileYields(s, t)),
    h(
      'p.hint',
      {},
      isWater(x)
        ? sailNote(s, t)
        : cost === Infinity
          ? 'Armies cannot cross mountains.'
          : `Costs ${cost} movement to enter.`,
    ),
    own && imp && !x.imp
      ? h(
          'div.actions',
          {},
          h(
            'button.primary',
            {
              disabled: !c.ok,
              onclick: () => {
                if (improve(s, 0, t)) {
                  audio.play('coin');
                  ui.view.refresh();
                  ui.refresh();
                }
              },
            },
            `Build ${IMPROVEMENT[imp].name}`,
            h('span.price', { html: `${icon('gold')}${IMPROVE_COST}` }),
          ),
          c.why ? h('small.why', {}, c.why) : null,
          h(
            'p.hint',
            {},
            `Takes 3 turns. Adds ${Object.entries(IMPROVEMENT[imp].y)
              .map(([k, v]) => `+${v} ${k === 'prod' ? 'production' : k}`)
              .join(', ')}${x.res === 'iron' || x.res === 'horses' ? ` and gives you ${x.res}` : ''}.`,
          ),
        )
      : '',
  );
}
