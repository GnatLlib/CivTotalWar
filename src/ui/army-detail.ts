/** Everything about one regiment or piece of equipment, beside the trees of the faction overview. */

import { ARMY_BOOKS } from '../data/armies';
import type { CivDef } from '../data/civs';
import { bannersFor, gearFor, MAX_GEAR } from '../data/gear';
import type { Banner, Gear } from '../data/gear-types';
import { TECH } from '../data/techs';
import { TRAITS } from '../data/traits';
import { UNITS, type Tier, type UnitDef } from '../data/units';
import { h, tooltip } from './dom';
import {
  carriers,
  cell,
  CLASS_NAME,
  fielded,
  FINE_STATS,
  gearPrice,
  headcount,
  later,
  needs,
  NUMERAL,
  STATS,
} from './faction-facts';
import { effects, iconOf, KIND_NAME, KINDS } from './gear-facts';
import { icon, unitIcon } from './icons';

type Named = { id: string; name: string; tier?: Tier };
type Go = (id: string) => void;

export const tierMark = (t?: Tier): HTMLElement | null =>
  t ? h('i.tier', { role: 'img', 'aria-label': `Tier ${t}` }, NUMERAL[t]) : null;
export const effectList = (g: Gear | Banner): HTMLElement =>
  h(
    'small.fx.num',
    {},
    ...effects(g).map((e) => h('span', { class: e.good ? 'fo-changed' : 'qb-worse' }, e.text)),
  );

/** Buttons that lead to other nodes. */
const links = (list: Named[], go: Go, about: (x: Named) => string): HTMLElement =>
  h(
    'div.ad-links',
    {},
    ...list.map((x) =>
      tooltip(h('button', { onclick: () => go(x.id) }, tierMark(x.tier), x.name), () => about(x)),
    ),
  );
const part = (title: string, ...kids: (Node | string | null)[]): HTMLElement =>
  h('section', {}, h('h4', {}, title), ...kids);
const descOf = (x: Named): string => (x as UnitDef).desc;

export function unitDetail(d: UnitDef, civ: CivDef, picture: HTMLElement, go: Go): HTMLElement[] {
  const need = needs(d, civ),
    all = ARMY_BOOKS[civ.id].units,
    from = (d.from ?? []).map((id) => UNITS[id]),
    into = later(d, all),
    gear = gearFor(d.id),
    flags = bannersFor(d.id),
    mine = fielded(d, civ);
  return [
    h(
      'div.ad-top',
      {},
      picture,
      h(
        'div',
        {},
        h('h3', {}, d.name),
        h('p.ad-kind', { html: unitIcon(d.id) }, `Tier ${NUMERAL[d.tier!]} · ${CLASS_NAME[d.cls]}`),
        h('p.ad-kind.num', {}, `Strength ${d.power} · ${headcount(d)}`),
      ),
    ),
    h('p', {}, d.desc),
    ...(d.traits ?? []).map((t) => h('p.ad-trait', {}, h('b', {}, TRAITS[t].name), ' ', TRAITS[t].desc)),
    h(
      'dl.ad-needs',
      {},
      h('dt', {}, 'Available'),
      h('dd', {}, need.main, need.note ? `. ${need.note}` : ''),
      h('dt', {}, 'Cost'),
      h('dd.num', {}, `${mine.cost} production, then ${mine.upkeep} gold a turn`),
    ),
    part(
      'Figures',
      h(
        'dl.qb-stats',
        {},
        ...[...STATS, ...FINE_STATS]
          .filter((st) => st.id !== 'cost' && st.id !== 'upkeep' && st.id !== 'men')
          .map((st) => ({ st, c: cell(st, d, civ) }))
          .filter(({ c }) => c.value !== null)
          .map(({ st, c }) =>
            tooltip(
              h(
                'div',
                { class: c.delta ? 'fo-changed' : '' },
                h('dt', {}, st.label),
                h('dd.num', {}, c.text, c.delta ? h('small', {}, ` ${c.delta}`) : null),
              ),
              () => st.hint,
            ),
          ),
      ),
    ),
    part(
      'Retraining',
      from.length ? h('p.hint', {}, 'Grows from') : null,
      from.length ? links(from, go, descOf) : h('p.hint', {}, 'Always raised new.'),
      into.length ? h('p.hint', {}, 'Can become') : null,
      into.length ? links(into, go, descOf) : h('p.hint', {}, 'The last of its line.'),
    ),
    part(
      'Equipment that suits it',
      h('p.hint', {}, `It carries up to ${MAX_GEAR} pieces of different kinds, and a banner.`),
      ...KINDS.map((k) => ({ k, list: gear.filter((g) => g.kind === k) }))
        .filter(({ list }) => list.length)
        .map(({ k, list }) =>
          h(
            'div.ad-gear',
            {},
            h('b', { html: icon(iconOf(list[0])) }, KIND_NAME[k]),
            links(
              [...list].sort((a, b) => a.tier! - b.tier!),
              go,
              (g) =>
                effects(g as Gear)
                  .map((e) => e.text)
                  .join(', '),
            ),
          ),
        ),
      flags.some((b) => b.civ)
        ? h(
            'div.ad-gear',
            {},
            h('b', { html: icon('flag') }, 'Banner'),
            links(
              flags.filter((b) => b.civ),
              go,
              (b) =>
                effects(b as Banner)
                  .map((e) => e.text)
                  .join(', '),
            ),
          )
        : null,
    ),
  ];
}

export function gearDetail(g: Gear | Banner, civ: CivDef, go: Go): HTMLElement[] {
  const book = ARMY_BOOKS[civ.id],
    piece = 'kind' in g ? g : null,
    { units, gain } = carriers(g, civ.id),
    cost = gearPrice(g),
    from = piece ? book.gear.filter((p) => piece.from?.includes(p.id)) : [],
    into = piece ? later(piece, book.gear) : [];
  return [
    h(
      'div.ad-top',
      {},
      h('i.ad-icon', { html: icon(iconOf(g)) }),
      h(
        'div',
        {},
        h('h3', {}, g.name),
        h('p.ad-kind', {}, `Tier ${NUMERAL[g.tier!]} · ${piece ? KIND_NAME[piece.kind] : 'Banner'}`),
        h(
          'p.ad-kind.num',
          {},
          `Adds ${gain[0] === gain[1] ? gain[0] : `${gain[0]} to ${gain[1]}`}% strength`,
        ),
      ),
    ),
    h('p', {}, g.desc),
    effectList(g),
    h(
      'dl.ad-needs',
      {},
      h('dt', {}, 'Available'),
      h('dd', {}, g.tech ? `With ${TECH[g.tech].name}` : 'From the start'),
      h('dt', {}, 'Cost'),
      h(
        'dd.num',
        {},
        `${cost.full} gold for one regiment`,
        ...cost.over.map((o) => `, or ${o.cost} in place of ${o.name}`),
      ),
    ),
    piece
      ? part(
          'Made from',
          from.length ? links(from, go, descOf) : h('p.hint', {}, 'The first of its line.'),
          into.length ? h('p.hint', {}, 'Can be made into') : h('p.hint', {}, 'Nothing better follows it.'),
          into.length ? links(into, go, descOf) : null,
        )
      : null,
    part(`Who can carry it: ${units.length} regiments`, links(units, go, descOf)),
  ].filter((x) => x !== null);
}
