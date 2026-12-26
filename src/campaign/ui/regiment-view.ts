/** How the campaign shows a regiment: its tooltip and the marks for what it carries. */

import type { Banner, Gear } from '../../data/gear';
import { TRAITS } from '../../data/traits';
import type { UnitDef } from '../../data/units';
import { h, tooltip } from '../../ui/dom';
import { CLASS_NAME } from '../../ui/faction-facts';
import { effects, iconOf, type Effect } from '../../ui/gear-facts';
import { icon } from '../../ui/icons';
import { n1 } from './format';
import { countedIn } from './regiment-facts';

/** A tooltip that keyboard users get as well, when the control has the focus. */
export function tipped<T extends HTMLElement>(el: T, body: () => (Node | string | null)[]): T {
  tooltip(el, body);
  el.addEventListener('focus', () => {
    if (el.matches(':focus-visible')) el.dispatchEvent(new PointerEvent('pointerenter'));
  });
  el.addEventListener('blur', () => el.dispatchEvent(new PointerEvent('pointerleave')));
  return el;
}

/** Small icons for equipment and banner. */
export const carriedIcons = (l: (Gear | Banner)[]): HTMLElement | null =>
  l.length
    ? h('span.carried', {
        role: 'img',
        'aria-label': `Carries ${l.map((g) => g.name).join(', ')}`,
        html: l.map((g) => icon(iconOf(g))).join(''),
      })
    : null;
export const effectList = (l: Effect[]): HTMLElement =>
  h('span.effects.num', {}, ...l.map((e) => h('span', { class: e.good ? 'better' : 'worse' }, e.text)));

/** One line of figures to a string, short enough for a tooltip. */
export function figureLines(d: UnitDef): string[] {
  return [
    `Attack ${n1(d.atk)} · Defence ${n1(d.def)} · Armour ${n1(d.armor)}`,
    `Morale ${n1(d.morale)} · Charge ${n1(d.charge)} · Speed ${n1(d.run)}`,
    d.range ? `Range ${n1(d.range)} · Ammo ${n1(d.ammo)} · Shot damage ${n1(d.mdmg)}` : '',
    d.vsCav ? `${n1(d.vsCav)} more attack against cavalry` : '',
  ].filter(Boolean);
}
/** Everything about a regiment, for a tooltip. `last` are lines such as its price. */
export const regimentTip = (d: UnitDef, carried: (Gear | Banner)[], last: string[]): (Node | null)[] => [
  h('b', {}, d.name),
  h('div.sub', {}, `${CLASS_NAME[d.cls]} · ${d.men} ${countedIn(d)}`),
  h('div', {}, d.desc),
  ...figureLines(d).map((t) => h('div.num', {}, t)),
  ...(d.traits ?? []).map((t) => h('div', {}, h('b.trait', {}, `${TRAITS[t].name}: `), TRAITS[t].desc)),
  ...carried.map((g) =>
    h(
      'div',
      {},
      h('b', {}, `${g.name}: `),
      effects(g)
        .map((e) => e.text)
        .join(', '),
    ),
  ),
  ...last.map((t) => h('div.num', {}, t)),
];
