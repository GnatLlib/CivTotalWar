/** The research dialog. */

import { audio } from '../../audio';
import { TECH, TECHS } from '../../data/techs';
import { h } from '../../ui/dom';
import { modal } from '../../ui/modal';
import { effects, iconOf } from '../../ui/gear-facts';
import { icon, unitIcon } from '../../ui/icons';
import { canResearch, factionReport, setResearch } from '../rules';
import type { CampaignUi } from './context';
import { otherEffects, unlocks, type Unlocks } from './regiment-facts';
import { tipped } from './regiment-view';

/** How many regiments, pieces of equipment and banners a technology brings, for its card. */
function counts({ units, gear, banners }: Unlocks): HTMLElement {
  const part = (ic: string, n: number, one: string, more: string): HTMLElement | null =>
    n
      ? h('span', { role: 'img', 'aria-label': `${n} ${n === 1 ? one : more}`, html: `${icon(ic)}${n}` })
      : null;
  return h(
    'span.tech-army.num',
    {},
    part('infantry', units.length, 'regiment', 'regiments'),
    part('shield', gear.length, 'piece of equipment', 'pieces of equipment'),
    part('flag', banners.length, 'banner', 'banners'),
  );
}
/** Everything it brings, by name. */
function unlockTip(name: string, other: string, { units, gear, banners }: Unlocks): (Node | null)[] {
  const list = (title: string, rows: [string, string, string][]): HTMLElement | null =>
    rows.length
      ? h(
          'div.tech-list',
          {},
          h('b.sub', {}, title),
          ...rows.map(([ic, n, what]) =>
            h('div', {}, h('span', { html: ic }), h('b', {}, n), what ? h('small', {}, what) : null),
          ),
        )
      : null;
  return [
    h('b', {}, name),
    other ? h('div', {}, other) : null,
    list(
      'Regiments',
      units.map((d) => [unitIcon(d.id), d.name, '']),
    ),
    list(
      'Equipment',
      gear.map((g) => [
        icon(iconOf(g)),
        g.name,
        effects(g)
          .map((e) => e.text)
          .join(', '),
      ]),
    ),
    list(
      'Banners',
      banners.map((b) => [icon('flag'), b.name, '']),
    ),
  ];
}

export function techTree(ui: CampaignUi): void {
  const me = ui.me,
    sci = Math.max(0.1, factionReport(ui.s, 0).sci);
  const W = 164,
    H = 94,
    GX = 26,
    X = (t: number): number => t * (W + GX),
    Y = (r: number): number => r * (H + 14);
  const lines = TECHS.flatMap((t) =>
    t.req.map((q) => {
      const a = TECH[q],
        x1 = X(a.tier) + W,
        y1 = Y(a.row) + H / 2,
        x2 = X(t.tier),
        y2 = Y(t.row) + H / 2;
      return `<path d="M${x1} ${y1}C${x1 + 20} ${y1} ${x2 - 20} ${y2} ${x2} ${y2}" class="${me.techs.includes(q) ? 'on' : ''}"/>`;
    }),
  ).join('');
  const close = modal({
    title: 'Research',
    cls: 'tech',
    closable: true,
    body: [
      h(
        'div.tree',
        { style: `width:${X(6) + W}px;height:${Y(3) + H}px` },
        h('div', { html: `<svg width="${X(6) + W}" height="${Y(3) + H}">${lines}</svg>` }),
        ...TECHS.map((t) => {
          const done = me.techs.includes(t.id),
            can = canResearch(me, t.id),
            p = me.progress[t.id] ?? 0,
            army = unlocks(me.civ, t.id),
            other = otherEffects(t.id);
          const card = h(
            'button.tech',
            {
              class: `${done ? 'done' : can ? 'can' : 'locked'}${me.research === t.id ? ' now' : ''}`,
              // Not `disabled`, which would also keep the pointer and the keyboard from its tooltip.
              'aria-disabled': can ? undefined : 'true',
              style: `left:${X(t.tier)}px;top:${Y(t.row)}px;width:${W}px;height:${H}px`,
              onclick: () => {
                if (!can) return;
                setResearch(me, t.id);
                audio.play('click');
                close();
                ui.refresh();
              },
            },
            h('b', {}, t.name),
            h('span.tech-other', {}, other),
            h(
              'small.num',
              {},
              done
                ? 'Known'
                : can
                  ? `${Math.max(1, Math.ceil((t.cost - p) / sci))} turns`
                  : `${t.cost} science`,
              counts(army),
            ),
          );
          return tipped(card, () => unlockTip(t.name, other, army));
        }),
      ),
    ],
  });
}
