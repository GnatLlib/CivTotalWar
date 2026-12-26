/** The armoury: equipment, banners and retraining for the regiments of an army that stands in one of your cities. */

import { audio } from '../../audio';
import { bannerOf, equipped, gearOf, MAX_GEAR, type Banner, type Gear, type GearKind } from '../../data/gear';
import { TECH } from '../../data/techs';
import { TRAITS } from '../../data/traits';
import { UNITS, type UnitDef } from '../../data/units';
import { PortraitStudio } from '../../gfx/portraits';
import { h, hex, tooltip } from '../../ui/dom';
import { CLASS_NAME } from '../../ui/faction-facts';
import { effects, iconOf, type Effect } from '../../ui/gear-facts';
import { icon, unitIcon } from '../../ui/icons';
import { ask, modal } from '../../ui/modal';
import {
  armouryAt,
  bannerOffers,
  civOf,
  dropGear,
  fitGear,
  gearOffers,
  giveBanner,
  retrain,
  retrainOffers,
  type Offer,
} from '../rules';
import type { Army, Regiment } from '../types';
import type { CampaignUi } from './context';
import {
  armouryOff,
  carriedBy,
  changes,
  countedIn,
  figure,
  FIGURES,
  KINDS,
  laterRetraining,
  leftBehind,
  outdatedGear,
  withPiece,
} from './regiment-facts';
import { carriedIcons, effectList } from './regiment-view';

type Tab = 'gear' | 'banner' | 'retrain';
const KIND_NAME: Record<GearKind, string> = {
  weapon: 'Weapons',
  ammunition: 'Ammunition',
  shield: 'Shields',
  armour: 'Armour',
  mount: 'Mounts',
  training: 'Training',
};
const experience = (r: Regiment): string => (r.xp >= 1 ? `experience ${Math.floor(r.xp)}` : 'no experience');
/** A banner's effect on others. Its effect on the bearers shows in their figures. */
const auraOf = (g: Gear | Banner): Effect[] =>
  'aura' in g ? effects({ ...g, add: undefined, mul: undefined }) : [];

export function openArmoury(ui: CampaignUi, a: Army): void {
  const s = ui.s,
    city = armouryAt(s, a);
  if (!city) {
    ui.toast(`Armoury: ${armouryOff(s, a)!.toLowerCase()}.`);
    return;
  }
  const studio = new PortraitStudio(),
    color = civOf(s, a.owner).color;
  let reg = a.regs.find((r) => ui.picked.has(r.id)) ?? a.regs[0],
    tab: Tab = 'gear',
    old = false;

  const gold = h('b.num'),
    said = h('p.ar-said', { role: 'status' }),
    list = h('div.ar-list', { role: 'group', 'aria-label': 'Regiments' }),
    detail = h('section.ar-detail');

  /** Runs an order, and says what came of it. */
  function commit(done: boolean, text: string): void {
    if (done) {
      audio.play('coin');
      said.textContent = text;
      ui.refresh();
    }
    draw();
  }
  /** `data-k` names a control, so the focus can return to it after a redraw. */
  function draw(): void {
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.k,
      page = [list, detail].map((e) => e.scrollTop);
    studio.cancel();
    gold.textContent = String(Math.floor(ui.me.gold));
    list.replaceChildren(...a.regs.map(row));
    detail.replaceChildren(...regiment(reg));
    detail.setAttribute('aria-label', UNITS[reg.type].name);
    [list, detail].forEach((e, i) => (e.scrollTop = page[i]));
    if (!focus) return;
    const find = (k: string): HTMLElement | null =>
      document.querySelector(`.armoury [data-k="${k}"]:not(:disabled)`);
    (find(focus) ?? find(`tab-${tab}`) ?? find(`r${reg.id}`))?.focus({ preventScroll: true });
  }

  function row(r: Regiment): HTMLElement {
    const d = UNITS[r.type],
      on = r === reg;
    return h(
      'button.ar-reg',
      {
        class: on ? 'on' : '',
        'aria-pressed': on,
        'data-k': `r${r.id}`,
        onclick: () => {
          reg = r;
          said.textContent = '';
          audio.play('click');
          draw();
          detail.scrollTop = 0;
        },
      },
      h('span', { html: unitIcon(r.type) }),
      h('b', {}, d.name),
      h('small.num', {}, `${r.men} of ${d.men}`),
      carriedIcons(carriedBy(r.type, r)),
    );
  }

  function regiment(r: Regiment): HTMLElement[] {
    const d = UNITS[r.type],
      now = equipped(r.type, r),
      gear = gearOffers(s, a, r),
      banners = bannerOffers(s, a, r),
      next = retrainOffers(s, a, r);
    const pic = h('span.ar-pic', { html: unitIcon(r.type) });
    studio.request(r.type, color, (url) => pic.replaceChildren(h('img', { src: url, alt: '' })));

    const cells = FIGURES.map((st) => ({ st, el: h('dd.num'), was: figure(st, now) })).filter(
      (c) => c.was !== null,
    );
    /** The figures as they are, or as they would become. */
    const show = (then: UnitDef = now): void => {
      for (const { st, el, was } of cells) {
        const to = figure(st, then),
          up = (st.get(then) ?? 0) > (st.get(now) ?? 0);
        el.className = `num ${to === was ? '' : up !== !!st.low ? 'better' : 'worse'}`;
        el.textContent = to === was ? was! : `${was} → ${to ?? '–'}`;
      }
    };
    show();
    /** One thing to buy. It stays in reach of the keyboard when it cannot be had, so the reason can be read. */
    const option = <T extends { id: string; name: string; desc: string }>(
      o: Offer<T>,
      then: UnitDef,
      ic: string,
      gains: Effect[],
      notes: string[],
      buy: () => void,
    ): HTMLElement => {
      const el = h(
        'button.ar-opt',
        {
          'data-k': `take-${o.item.id}`,
          'aria-disabled': o.why ? 'true' : undefined,
          onclick: () => {
            if (o.why)
              said.textContent = `${o.item.name}: ${o.why.charAt(0).toLowerCase()}${o.why.slice(1)}.`;
            else buy();
          },
        },
        h('i', { html: ic }),
        h('b', {}, o.item.name),
        h('span.price.num', { 'aria-label': `${o.cost} gold`, html: `${icon('gold')}${o.cost}` }),
        h('small.ar-desc', {}, o.item.desc),
        effectList(gains),
        ...notes.map((t) => h('small.ar-note', {}, t)),
        o.why ? h('small.why', {}, o.why) : null,
      );
      const on = (): void => show(then),
        off = (): void => show();
      el.addEventListener('pointerenter', on);
      el.addEventListener('focus', on);
      el.addEventListener('pointerleave', off);
      el.addEventListener('blur', off);
      return el;
    };

    const carries = carriedBy(r.type, r),
      flag = bannerOf(r.type, r.banner);
    const piece = (g: Gear | Banner): HTMLElement =>
      h(
        'li',
        {},
        h('i', { html: icon(iconOf(g)) }),
        h('span', {}, h('b', {}, g.name), effectList(effects(g))),
        h(
          'button.link',
          {
            'data-k': `drop-${g.id}`,
            'aria-label': `Remove ${g.name}`,
            onclick: () => void remove(r, g),
          },
          'Remove',
        ),
      );

    const tabs: [Tab, string, number][] = [
      ['gear', 'Equipment', gear.length],
      ['banner', 'Banners', banners.length],
      ['retrain', 'Retrain', next.length],
    ];
    const body = { gear: () => equipment(r, gear, option), banner: flags, retrain: training }[tab]();

    function flags(): HTMLElement[] {
      if (!banners.length)
        return [h('p.hint', {}, flag ? 'You know no other banner.' : 'New technologies bring banners.')];
      return [
        h('p.hint', {}, 'One at most. Two of the same banner side by side do not add up.'),
        h(
          'div.ar-opts',
          {},
          ...banners.map((o) => {
            const then = withPiece(r, o.item);
            return option(
              o,
              then,
              icon('flag'),
              [...changes(now, then), ...auraOf(o.item)],
              flag ? [`Replaces ${flag.name}`] : [],
              () => commit(giveBanner(s, a, r, o.item.id), `${d.name}: ${o.item.name} for ${o.cost} gold.`),
            );
          }),
        ),
      ];
    }
    function training(): HTMLElement[] {
      const later = laterRetraining(ui.me, r);
      return [
        next.length
          ? h(
              'p.hint',
              {},
              'Keeps its experience and its share of men. The army cannot move again this turn.',
            )
          : h(
              'p.hint',
              {},
              later.length ? 'Nothing to retrain into yet.' : 'This regiment is at the end of its row.',
            ),
        h(
          'div.ar-opts',
          {},
          ...next.map((o) => {
            const then = equipped(o.item.id, r),
              lost = leftBehind(r, o.item.id),
              had = d.traits ?? [],
              has = o.item.traits ?? [];
            return option(
              o,
              then,
              unitIcon(o.item.id),
              [
                ...has.filter((t) => !had.includes(t)).map((t) => ({ text: TRAITS[t].name, good: true })),
                ...changes(now, then),
                ...had
                  .filter((t) => !has.includes(t))
                  .map((t) => ({ text: `No longer ${TRAITS[t].name.toLowerCase()}`, good: false })),
              ],
              lost.length ? [`Leaves behind: ${lost.map((g) => g.name).join(', ')}`] : [],
              () =>
                commit(retrain(s, a, r, o.item.id), `${d.name} are now ${o.item.name}, for ${o.cost} gold.`),
            );
          }),
        ),
        ...(later.length
          ? [
              h(
                'p.hint',
                {},
                `Later: ${later.map((x) => `${x.name} with ${TECH[x.tech!].name}`).join('; ')}.`,
              ),
            ]
          : []),
      ];
    }

    return [
      h(
        'header.ar-head',
        {},
        pic,
        h(
          'div',
          {},
          h('h3', {}, d.name),
          h(
            'p.hint.num',
            {},
            `${CLASS_NAME[d.cls]} · ${r.men} of ${d.men} ${countedIn(d)} · ${experience(r)}`,
          ),
          h('p', {}, d.desc),
          ...(d.traits ?? []).map((t) =>
            h('p.hint', {}, h('b.trait', {}, `${TRAITS[t].name}: `), TRAITS[t].desc),
          ),
        ),
      ),
      h(
        'dl.ar-stats',
        {},
        ...cells.map(({ st, el }) => tooltip(h('div', {}, h('dt', {}, st.label), el), () => st.hint)),
      ),
      h(
        'ul.ar-carries',
        { 'aria-label': 'Carries' },
        ...carries.map(piece),
        carries.length - (flag ? 1 : 0) < MAX_GEAR || !flag
          ? h('li.hint', {}, room(MAX_GEAR - carries.length + (flag ? 1 : 0), !flag))
          : null,
      ),
      h(
        'div.seg',
        { role: 'group', 'aria-label': 'What to change' },
        ...tabs.map(([t, label, n]) =>
          h(
            'button',
            {
              class: t === tab ? 'on' : '',
              'aria-pressed': t === tab,
              'data-k': `tab-${t}`,
              onclick: () => {
                tab = t;
                audio.play('click');
                draw();
              },
            },
            `${label} (${n})`,
          ),
        ),
      ),
      ...body,
    ];
  }

  function equipment(
    r: Regiment,
    offers: Offer<Gear>[],
    option: (
      o: Offer<Gear>,
      then: UnitDef,
      ic: string,
      gains: Effect[],
      notes: string[],
      buy: () => void,
    ) => HTMLElement,
  ): HTMLElement[] {
    if (!offers.length)
      return [h('p.hint', {}, 'Nothing for this regiment yet. New technologies bring equipment.')];
    const now = equipped(r.type, r),
      has = gearOf(r.type, r.equipment),
      past = outdatedGear(r, offers),
      list = offers.filter((o) => old || !past.has(o.item));
    return [
      ...KINDS.flatMap((k) => {
        const of = list
          .filter((o) => o.item.kind === k)
          .sort((x, y) => (y.item.tier ?? 0) - (x.item.tier ?? 0));
        if (!of.length) return [];
        const mine = has.find((g) => g.kind === k);
        return [
          h('h4', {}, KIND_NAME[k]),
          h(
            'div.ar-opts',
            { role: 'group', 'aria-label': KIND_NAME[k] },
            ...of.map((o) => {
              const then = withPiece(r, o.item);
              return option(
                o,
                then,
                icon(iconOf(o.item)),
                changes(now, then),
                mine ? [`Replaces ${mine.name}`] : [],
                () =>
                  commit(
                    fitGear(s, a, r, o.item.id),
                    `${UNITS[r.type].name}: ${o.item.name} for ${o.cost} gold.`,
                  ),
              );
            }),
          ),
        ];
      }),
      ...(past.size
        ? [
            h(
              'button.link.ar-old',
              {
                'data-k': 'old',
                'aria-expanded': old ? 'true' : 'false',
                onclick: () => {
                  old = !old;
                  draw();
                },
              },
              old ? 'Hide older equipment' : `Show older equipment (${past.size})`,
            ),
          ]
        : []),
    ];
  }

  async function remove(r: Regiment, g: Gear | Banner): Promise<void> {
    const name = UNITS[r.type].name;
    if (
      !(await ask(
        `Remove ${g.name}?`,
        `${name} will leave it behind for good. You get no gold back.`,
        'Remove',
        'Keep it',
        true,
      ))
    )
      return;
    if ('kind' in g) dropGear(r, g.id);
    else delete r.banner;
    commit(true, `${name}: ${g.name} removed.`);
  }

  modal({
    title: `Armoury of ${city.name}`,
    cls: 'armoury',
    closable: true,
    onClose: () => studio.dispose(),
    body: [
      h('div.ar-bar', {}, h('span.y-gold', { html: icon('gold') }), gold, h('span', {}, 'gold'), said),
      h('div.ar-main', { style: `--c:${hex(color)}` }, list, detail),
    ],
  });
  draw();
  list.querySelector<HTMLElement>('.on')?.focus();
}
const room = (n: number, flag: boolean): string =>
  `Room for ${[n ? `${n} ${n === 1 ? 'piece' : 'pieces'} of equipment` : '', flag ? 'a banner' : ''].filter(Boolean).join(' and ')}.`;
