/** Small pieces shared by the campaign panels. */

import { h, hex } from '../../ui/dom';
import { icon } from '../../ui/icons';
import type { CampaignUi } from './context';

export const n1 = (v: number): string =>
  Math.abs(v) < 10 ? (Math.round(v * 10) / 10).toString() : Math.round(v).toString();
export const signed = (v: number): string => (v >= 0 ? '+' : '−') + n1(Math.abs(v));
export const yieldRow = (y: { food: number; prod: number; gold: number }): HTMLElement =>
  h(
    'span.yields',
    {},
    ...(['food', 'prod', 'gold'] as const)
      .filter((k) => y[k] > 0)
      .map((k) => h('span', { class: `y-${k}`, html: `${icon(k)}<b class="num">${n1(y[k])}</b>` })),
  );

export function panelHead(ui: CampaignUi, title: string, sub: string, color?: number): HTMLElement {
  return h(
    'header',
    { style: color !== undefined ? `--c:${hex(color)}` : '' },
    h('div', {}, h('h2', {}, title), h('p', {}, sub)),
    h('button.sq', { onclick: () => ui.select(null), 'aria-label': 'Close panel', html: icon('close') }),
  );
}
