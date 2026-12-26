/** The selected army: its regiments and what they can do. */

import { audio } from '../../audio';
import { equipped } from '../../data/gear';
import { ARMY_CAP, UNITS } from '../../data/units';
import { h, hex, tooltip } from '../../ui/dom';
import { unitIcon } from '../../ui/icons';
import { ask } from '../../ui/modal';
import { armyMen, atSea, atWar, canFound, cityAt, civOf, foundCity, log, maxMp, removeArmy } from '../rules';
import type { Army } from '../types';
import { openArmoury } from './armoury';
import type { CampaignUi } from './context';
import { panelHead, n1 } from './format';
import { armouryOff, carriedBy, countedIn } from './regiment-facts';
import { carriedIcons, regimentTip } from './regiment-view';
import { shipIcon } from './sea';

export function armyPanel(ui: CampaignUi, a: Army): void {
  const s = ui.s,
    civ = civOf(s, a.owner),
    mine = a.owner === 0,
    sea = atSea(s, a);
  const aboard = (text: string): HTMLElement => h('p.aboard', { html: `${shipIcon}<span>${text}</span>` });
  const act = (
    label: string,
    key: string,
    f: () => void,
    o: { primary?: boolean; off?: string | null } = {},
  ): HTMLElement => {
    const b = h(
      `button.${o.primary ? 'primary' : 'plain'}`,
      {
        onclick: () => {
          audio.play('click');
          f();
        },
        disabled: !!o.off,
      },
      label,
      h('kbd', {}, key),
    );
    return o.off ? h('span', {}, b, h('small.why', {}, o.off)) : b;
  };
  if (a.kind !== 'army') {
    ui.side.replaceChildren(
      panelHead(
        ui,
        a.kind === 'settler' ? 'Settlers' : 'Scouts',
        mine ? `${n1(a.mp)} of ${maxMp(s, a)} movement` : civ.name,
        civ.color,
      ),
      h(
        'p',
        {},
        a.kind === 'settler'
          ? 'They can found a new city, at least 3 tiles from any other.'
          : 'Fast, unarmed explorers. They may cross closed borders.',
      ),
      sea ? aboard(mine ? 'Aboard ship. Landing takes the rest of the turn.' : 'Aboard ship.') : '',
      ...(mine
        ? [
            h(
              'div.actions',
              {},
              a.kind === 'settler'
                ? act('Found city', 'B', () => found(ui, a), { primary: true, off: canFound(s, 0, a.tile) })
                : null,
              act('Skip turn', 'Space', () => rest(ui, a)),
            ),
          ]
        : []),
    );
    return;
  }
  const gen = a.general;
  const cards = a.regs.map((r) => {
    const d = UNITS[r.type],
      carried = carriedBy(r.type, r);
    const el = h(
      'button.ucard',
      {
        style: `--c:${hex(civ.color)}`,
        'aria-pressed': ui.picked.has(r.id),
        'aria-label': `${d.name}, ${r.men} ${countedIn(d)}${carried.length ? `, carries ${carried.map((g) => g.name).join(', ')}` : ''}`,
        onclick: () => {
          if (!mine) return;
          if (ui.picked.has(r.id)) ui.picked.delete(r.id);
          else ui.picked.add(r.id);
          audio.play('click');
          ui.renderSide();
        },
      },
      h('span.glyph', { html: unitIcon(r.type) }),
      h('span.num.men', {}, r.men),
      h('span.bar', {}, h('i', { style: `transform:scaleX(${r.men / d.men})` })),
      r.xp >= 1 ? h('span.xp', {}, '›'.repeat(Math.min(3, Math.ceil(r.xp / 3)))) : null,
      carriedIcons(carried),
    );
    el.classList.toggle('on', ui.picked.has(r.id));
    return tooltip(el, () =>
      regimentTip(equipped(r.type, r), carried, [`Upkeep ${d.upkeep} · Experience ${Math.floor(r.xp)}`]),
    );
  });
  const c = cityAt(s, a.tile);
  ui.side.replaceChildren(
    panelHead(
      ui,
      a.owner === s.raiders ? 'Raiders' : `${gen.name}’s army`,
      `${mine ? `Rank ${gen.level} general · ${n1(a.mp)} of ${maxMp(s, a)} movement` : civ.name} · ${armyMen(a)} men`,
      civ.color,
    ),
    sea
      ? aboard(
          mine
            ? 'Aboard ship. Landing takes the rest of the turn, attacking from the sea is a disadvantage, and nobody recovers here.'
            : 'Aboard ship. No battles are fought at sea.',
        )
      : '',
    h('div.cards', {}, ...cards),
    mine
      ? h(
          'p.hint',
          {},
          ui.picked.size && ui.picked.size < a.regs.length
            ? `${ui.picked.size} picked. Right-click a tile to send only them.`
            : `${a.regs.length} of ${ARMY_CAP} regiments. Move onto another army to merge.`,
        )
      : h('p.hint', {}, atWar(s, 0, a.owner) ? 'At war with you.' : 'At peace with you.'),
    ...(mine
      ? [
          h(
            'div.actions',
            {},
            act(a.resting ? 'Stand to' : 'Hold here', 'Space', () => rest(ui, a)),
            a.path.length
              ? act('Cancel march', 'X', () => {
                  a.path = [];
                  ui.refresh();
                })
              : null,
            ui.picked.size ? act('Disband picked', '', () => void disband(ui, a)) : null,
            act('Armoury', 'R', () => openArmoury(ui, a), { off: armouryOff(s, a) }),
            c && c.owner === 0 ? act('Open city', 'C', () => ui.select({ kind: 'city', id: c.id })) : null,
          ),
        ]
      : []),
  );
}

export async function disband(ui: CampaignUi, a: Army): Promise<void> {
  const n = ui.picked.size;
  if (
    !(await ask(
      'Disband regiments?',
      `${n} ${n === 1 ? 'regiment' : 'regiments'} will go home for good. This lowers upkeep.`,
      'Disband',
      'Keep them',
      true,
    ))
  )
    return;
  a.regs = a.regs.filter((r) => !ui.picked.has(r.id));
  ui.picked.clear();
  if (!a.regs.length) removeArmy(ui.s, a);
  ui.view.refresh();
  ui.refresh();
}

export function rest(ui: CampaignUi, a: Army): void {
  a.resting = !a.resting;
  a.path = [];
  if (a.resting && a.kind !== 'army') {
    a.resting = false;
    a.mp = 0;
  }
  if (a.resting || a.mp === 0) {
    const l = ui.idle();
    if (l.length) {
      ui.next();
      return;
    }
  }
  ui.refresh();
}

export function found(ui: CampaignUi, a: Army): void {
  const c = foundCity(ui.s, a);
  if (!c) return;
  audio.play('horn', 0.6);
  log(ui.s, `${c.name} is founded.`, 'good', c.tile);
  ui.view.refresh();
  ui.select({ kind: 'city', id: c.id });
}
