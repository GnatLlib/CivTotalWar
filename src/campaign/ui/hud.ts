/** The top bar, research button, news feed and tips. */

import { audio } from '../../audio';
import { clamp } from '../../core/noise';
import { TECH } from '../../data/techs';
import { TERRAIN } from '../../data/terrain';
import { h, hex, onColor, tooltip } from '../../ui/dom';
import { icon } from '../../ui/icons';
import { armiesOf, armyUpkeep, atSea, citiesOf, civOf, factionReport } from '../rules';
import type { CampaignUi } from './context';
import { diplomacy } from './diplomacy';
import { n1, signed } from './format';
import { gameMenu } from './game-menu';
import { techTree } from './tech-tree';

export function renderTop(ui: CampaignUi, el: HTMLElement): void {
  const s = ui.s,
    civ = civOf(s, 0),
    r = factionReport(s, 0);
  const stat = (ic: string, main: string, sub: string, tip: () => (Node | string)[], cls = ''): HTMLElement =>
    tooltip(
      h(
        'div.stat',
        { class: cls },
        h('span', { html: icon(ic) }),
        h('b.num', {}, main),
        h('small.num', {}, sub),
      ),
      tip,
    );
  const btn = (ic: string, label: string, f: () => void): HTMLElement =>
    h('button.top', {
      onclick: () => {
        audio.play('click');
        if (!ui.busy) f();
      },
      html: `${icon(ic)}<span>${label}</span>`,
    });
  el.replaceChildren(
    h(
      'div.brand',
      { style: `--c:${hex(civ.color)};--t:${onColor(civ.color)}` },
      h('i.crest', { html: icon('shield') }),
      h('b', {}, civ.name),
    ),
    stat(
      'gold',
      Math.floor(ui.me.gold).toString(),
      signed(r.gold),
      () => [
        h('b', {}, 'Gold per turn'),
        h('div', {}, `Cities ${signed(r.cityGold)}`),
        h('div', {}, `Trade ${signed(r.trade)}`),
        h('div', {}, `Army upkeep ${signed(-r.upkeep)}`),
      ],
      `y-gold${r.gold < 0 ? ' neg' : ''}`,
    ),
    stat('sci', signed(r.sci), '', () => ['Science per turn, from people and libraries'], 'y-sci'),
    stat('infantry', String(armiesOf(s, 0).reduce((n, a) => n + a.regs.length, 0)), '', () => [
      `Regiments under arms. Upkeep ${n1(armyUpkeep(s, 0))} gold per turn; the first 3 gold are free.`,
    ]),
    h('span.grow'),
    stat('hourglass', `Turn ${Math.min(s.turn, s.maxTurns)}`, `of ${s.maxTurns}`, () => [
      'On the last turn the highest score wins',
    ]),
    btn('sci', 'Research', () => techTree(ui)),
    btn('handshake', 'Diplomacy', () => diplomacy(ui)),
    btn('menu', 'Menu', () => gameMenu(ui)),
  );
}

export function renderResearch(ui: CampaignUi, el: HTMLElement): void {
  const me = ui.me,
    id = me.research,
    sci = factionReport(ui.s, 0).sci;
  el.onclick = () => {
    if (!ui.busy) techTree(ui);
  };
  if (!id) {
    el.replaceChildren(
      h('span', { html: icon('sci') }),
      h('div', {}, h('b', {}, 'No research'), h('small', {}, 'Choose what to study')),
    );
    return;
  }
  const p = me.progress[id] ?? 0,
    t = TECH[id];
  el.replaceChildren(
    h('span', { html: icon('sci') }),
    h(
      'div',
      {},
      h('b', {}, t.name),
      h('small', {}, sci > 0 ? `${Math.max(1, Math.ceil((t.cost - p) / sci))} turns` : 'Stalled'),
      h('span.bar', {}, h('i', { style: `transform:scaleX(${clamp(p / t.cost, 0, 1)})` })),
    ),
  );
}

export function renderFeed(ui: CampaignUi, el: HTMLElement, since: number): void {
  const items = ui.s.log
    .slice(since)
    .filter((l) => l.kind !== 'info' || l.tile >= 0)
    .slice(-7);
  el.replaceChildren(
    ...items.map((l) =>
      h(
        'button.note',
        {
          class: l.kind,
          onclick: () => {
            if (l.tile >= 0) ui.view.focus(l.tile, 11);
          },
        },
        l.text,
      ),
    ),
  );
}

export function renderAdvice(ui: CampaignUi, el: HTMLElement): void {
  const s = ui.s,
    mine = citiesOf(s, 0),
    a = armiesOf(s, 0);
  let t = '';
  if (!mine.length)
    t =
      'Your settlers are selected. Choose Found city to settle here, or right-click a tile to move first. Rivers of food and nearby hills make a strong capital.'.replace(
        'Rivers of food',
        'Fertile land',
      );
  else if (s.turn < 4)
    t = 'Right-click a highlighted tile to move an army. Send scouts out to find ruins and good land.';
  else if (s.turn < 9 && mine.length < 2)
    t = 'Queue settlers once your capital reaches 2 population. More cities mean more of everything.';
  else if (s.turn < 16)
    t = 'Click a tile inside your borders to build a farm, mine or pasture on it for gold.';
  else if (s.turn < 26 && a.some((x) => x.regs.length > 5))
    t = 'To split an army, pick some regiment cards, then right-click where they should go.';
  else if (s.turn < 45 && ui.me.techs.includes(TERRAIN.coast.sail!) && !a.some((x) => atSea(s, x)))
    t =
      'Your people can sail. Right-click a coast tile to board ships, then any shore to land. Islands are good sites for settlers.';
  el.hidden = ui.adviceOff || !t;
  el.replaceChildren(
    h('p', {}, t),
    h(
      'button.link',
      {
        onclick: () => {
          ui.adviceOff = true;
          localStorage.setItem('hexarch.advice', 'off');
          renderAdvice(ui, el);
        },
      },
      'Hide tips',
    ),
  );
}
