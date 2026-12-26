/** The selected city: output, production and garrison. */

import { audio } from '../../audio';
import { clamp } from '../../core/noise';
import { BUILDING } from '../../data/buildings';
import { h, tooltip } from '../../ui/dom';
import { CLASS_NAME } from '../../ui/faction-facts';
import { icon, unitIcon } from '../../ui/icons';
import {
  armyAt,
  atWar,
  availableBuildings,
  buyCost,
  buyItem,
  cityReport,
  civOf,
  itemCost,
  itemName,
  militia,
  SETTLER_COST,
} from '../rules';
import type { City, QueueItem } from '../types';
import type { CampaignUi } from './context';
import { openArmoury } from './armoury';
import { panelHead, n1 } from './format';
import { armouryOff, CLASSES, recruits } from './regiment-facts';
import { regimentTip } from './regiment-view';

export function cityPanel(ui: CampaignUi, c: City): void {
  const s = ui.s,
    mine = c.owner === 0,
    civ = civOf(s, c.owner),
    r = cityReport(s, c);
  const ga = armyAt(s, c.tile),
    vis = ui.view.visible[c.tile] === 1;
  const head = panelHead(
    ui,
    c.name,
    `${c.palace ? 'Capital of ' : ''}${civ.name} · population ${c.pop}`,
    civ.color,
  );
  const garrison = h(
    'div.row',
    {},
    h('span', { html: icon('shield') }),
    h(
      'span',
      {},
      `Town watch: ${militia(c)} regiments at ${Math.round(c.guard * 100)}%${c.buildings.includes('walls') ? ', behind walls' : ''}`,
    ),
  );
  if (!mine) {
    ui.side.replaceChildren(
      head,
      vis ? garrison : h('p.hint', {}, 'Last seen from afar.'),
      vis && ga ? h('p', {}, `Garrison: ${ga.regs.length} regiments under ${ga.general.name}.`) : '',
      h(
        'p.hint',
        {},
        atWar(s, 0, c.owner) ? 'Attack with an army by right-clicking the city.' : 'You are at peace.',
      ),
    );
    return;
  }
  const y = (k: string, v: number, tip: string): HTMLElement =>
    tooltip(h('span', { class: `y-${k}`, html: `${icon(k)}<b class="num">${n1(v)}</b>` }), () => tip);
  const it = c.queue[0],
    cost = it ? itemCost(s, c, it) : 0,
    buy = buyCost(s, c);
  const focus = h(
    'div.seg',
    { role: 'group', 'aria-label': 'Citizen focus' },
    ...(['balanced', 'food', 'prod', 'gold'] as const).map((f) =>
      h(
        'button',
        {
          class: c.focus === f ? 'on' : '',
          'aria-pressed': c.focus === f,
          onclick: () => {
            c.focus = f;
            audio.play('click');
            ui.refresh();
          },
        },
        { balanced: 'Balanced', food: 'Food', prod: 'Production', gold: 'Gold' }[f],
      ),
    ),
  );
  const turns = (left: number): string => {
    const t = Math.max(1, Math.ceil(left / r.prod));
    return `${t} ${t === 1 ? 'turn' : 'turns'}`;
  };
  const add = (q: QueueItem, e: MouseEvent): void => {
    if (e.shiftKey || !c.queue.length) c.queue.push(q);
    else c.queue[0] = q;
    audio.play('click');
    ui.view.refresh();
    ui.refresh();
  };
  const item = (
    q: QueueItem,
    ic: string,
    price: number,
    tip: () => (Node | string | null)[],
    warn = '',
    off = false,
  ): HTMLElement =>
    tooltip(
      h(
        'button.build',
        {
          onclick: (e: MouseEvent) => (off ? ui.toast(`${itemName(q)}: ${warn}.`) : add(q, e)),
          class: it && it.id === q.id ? 'on' : '',
          'aria-disabled': off ? 'true' : undefined,
        },
        h('span', { html: ic }),
        h('span.what', {}, h('b', {}, itemName(q)), warn ? h('em', {}, warn) : null),
        off ? null : h('small.num', {}, turns(price - (c.queue.length ? 0 : c.prod))),
      ),
      tip,
    );
  const plain = (q: QueueItem, ic: string, price: number, desc: string, warn = ''): HTMLElement =>
    item(
      q,
      ic,
      price,
      () => [h('b', {}, itemName(q)), h('div', {}, desc), h('div.num', {}, `${price} production`)],
      warn,
    );
  /** Regiments class by class, the outdated ones folded away unless one is in production. */
  const regiments = (): HTMLElement[] => {
    const all = recruits(s, c),
      older = all.filter((x) => x.outdated && x.def.id !== it?.id),
      shown = all.filter((x) => ui.showOlder || !older.includes(x));
    return [
      ...CLASSES.map((cls) => shown.filter((x) => x.def.cls === cls))
        .filter((l) => l.length)
        .map((l) =>
          h(
            'div.buildgroup',
            { role: 'group', 'aria-label': CLASS_NAME[l[0].def.cls] },
            ...l.map(({ def, cost: price, why, short }) =>
              item(
                { kind: 'unit', id: def.id },
                unitIcon(def.id),
                price,
                () => regimentTip(def, [], [`${price} production · Upkeep ${def.upkeep}`]),
                why.replace(/^N/, 'n') || (short ? `no ${short}: +50%` : ''),
                !!why,
              ),
            ),
          ),
        ),
      ...(older.length
        ? [
            h(
              'button.link.older',
              {
                'aria-expanded': ui.showOlder ? 'true' : 'false',
                onclick: () => {
                  ui.showOlder = !ui.showOlder;
                  audio.play('click');
                  ui.renderSide();
                },
              },
              ui.showOlder ? 'Hide older regiments' : `Show older regiments (${older.length})`,
            ),
          ]
        : []),
    ];
  };
  const list =
    ui.tab === 'unit'
      ? [
          plain(
            { kind: 'unit', id: 'settler' },
            icon('settler'),
            SETTLER_COST,
            'Founds a new city. Uses 1 population.',
            c.pop < 2 ? 'needs 2 pop' : '',
          ),
          plain({ kind: 'unit', id: 'scout' }, icon('scout'), 18, 'Fast explorer.'),
          ...regiments(),
        ]
      : availableBuildings(s, c).map((b) =>
          plain(
            { kind: 'building', id: b.id },
            icon(b.id === 'walls' ? 'wall' : 'building'),
            b.cost,
            `${b.desc}${b.upkeep ? `. Upkeep ${b.upkeep}` : ''}`,
          ),
        );
  const tabBtn = (t: 'unit' | 'building', label: string): HTMLElement =>
    h(
      'button',
      {
        class: ui.tab === t ? 'on' : '',
        'aria-pressed': ui.tab === t,
        onclick: () => {
          ui.tab = t;
          audio.play('click');
          ui.renderSide();
        },
      },
      label,
    );
  // A long list stays where it was scrolled to while the player fills the queue.
  const listed = `${c.id} ${ui.tab}`,
    before = ui.side.querySelector<HTMLElement>('.buildlist'),
    keep = before?.dataset.for === listed ? before.scrollTop : 0;
  ui.side.replaceChildren(
    head,
    h(
      'div.yields.big',
      {},
      y('food', r.food, 'Food; each citizen eats 2'),
      y('prod', r.prod, 'Production'),
      y('gold', r.gold, 'Gold after building upkeep'),
      y('sci', r.sci, 'Science'),
      y('culture', r.culture, 'Culture claims new tiles'),
    ),
    c.unrest
      ? h('p.warn', {}, `Unrest for ${c.unrest} more turns. Output is reduced and nothing can be bought.`)
      : '',
    h(
      'p.hint',
      {},
      r.surplus > 0
        ? `Grows in ${r.growIn} ${r.growIn === 1 ? 'turn' : 'turns'}`
        : r.surplus === 0
          ? 'Not growing: food only just feeds the city'
          : 'Starving: switch focus to food',
    ),
    focus,
    h(
      'div.prod',
      {},
      it
        ? [
            h(
              'div',
              {},
              h('b', {}, itemName(it)),
              h('small', {}, turns(cost - c.prod)),
              h('span.bar', {}, h('i', { style: `transform:scaleX(${clamp(c.prod / cost, 0, 1)})` })),
            ),
            tooltip(
              h(
                'button.plain',
                {
                  disabled: ui.me.gold < buy || c.unrest > 0,
                  onclick: () => {
                    if (buyItem(s, c)) {
                      audio.play('coin');
                      ui.view.refresh();
                      ui.refresh();
                    } else
                      ui.toast(
                        it.id === 'settler'
                          ? 'Settlers need 2 population and an empty staging tile.'
                          : 'The garrison is full. Move it out first.',
                      );
                  },
                },
                h('span', { html: icon('gold') }),
                `Buy ${buy}`,
              ),
              () => 'Finish it now with gold',
            ),
          ]
        : h('p', {}, 'Nothing in production. Choose below.'),
    ),
    c.queue.length > 1
      ? h(
          'ol.queue',
          {},
          ...c.queue.slice(1).map((q, i) =>
            h(
              'li',
              {},
              itemName(q),
              h(
                'button.link',
                {
                  onclick: () => {
                    c.queue.splice(i + 1, 1);
                    ui.refresh();
                  },
                  'aria-label': `Remove ${itemName(q)}`,
                },
                'Remove',
              ),
            ),
          ),
        )
      : '',
    h('div.seg', {}, tabBtn('unit', 'Recruit'), tabBtn('building', 'Build')),
    h(
      'div.buildlist',
      { 'data-for': listed },
      ...(list.length
        ? list
        : [h('p.hint', {}, 'Nothing left to build here. New technologies unlock more buildings.')]),
    ),
    h('p.hint', {}, 'Click replaces the current item. Shift-click adds to the queue.'),
    garrison,
    ga
      ? h(
          'div.actions',
          {},
          h(
            'button.plain',
            { onclick: () => ui.select({ kind: 'army', id: ga.id }) },
            `Garrison: ${ga.regs.length} regiments`,
          ),
          h(
            'button.plain',
            { onclick: () => openArmoury(ui, ga), disabled: !!armouryOff(s, ga) },
            'Armoury',
            h('kbd', {}, 'R'),
          ),
        )
      : '',
    c.buildings.length
      ? h('p.built', {}, `Built: ${c.buildings.map((b) => BUILDING[b].name).join(', ')}`)
      : '',
    h(
      'label.check',
      {},
      h('input', {
        type: 'checkbox',
        checked: ui.me.autoImprove,
        onchange: (e: Event) => {
          ui.me.autoImprove = (e.target as HTMLInputElement).checked;
        },
      }),
      'Spend spare gold on tile improvements automatically',
    ),
  );
  if (keep) ui.side.querySelector('.buildlist')!.scrollTop = keep;
}
