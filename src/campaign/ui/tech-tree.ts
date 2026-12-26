/** The research dialog. */

import { audio } from '../../audio';
import { unlocks } from '../../data/rosters';
import { TECH, TECHS, type TechDef } from '../../data/techs';
import { h } from '../../ui/dom';
import { modal } from '../../ui/modal';
import { effects, iconOf } from '../../ui/gear-facts';
import { icon, unitIcon } from '../../ui/icons';
import { canResearch, factionReport, setResearch } from '../rules';
import type { CampaignUi } from './context';
import { tipped } from './regiment-view';

type Unlocks = ReturnType<typeof unlocks>;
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
function unlockTip(name: string, effect: string, { units, gear, banners }: Unlocks): (Node | null)[] {
  const list = (title: string, rows: [string, string, string][]): HTMLElement | null =>
    rows.length
      ? h(
          'div.tech-list',
          {},
          h('b.sub', {}, title),
          ...rows.map(([ic, n, what]) =>
            h(
              'div',
              {},
              h('span', { html: ic }),
              h('div', {}, h('b', {}, n), what ? h('small', {}, what) : null),
            ),
          ),
        )
      : null;
  return [
    h('b', {}, name),
    h('div', {}, effect),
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
  // Where the tree does not fit across the window it grows downwards instead, so nobody scrolls sideways.
  const room = window.innerWidth - 70,
    tall = room < 1210,
    COLS = tall ? 4 : 7,
    GX = tall ? 18 : 16,
    GY = tall ? 24 : 14,
    W = Math.min(164, Math.floor((room - (tall ? 16 : 0) - (COLS - 1) * GX) / COLS)),
    H = 94,
    X = (t: TechDef): number => (tall ? t.row : t.tier) * (W + GX),
    Y = (t: TechDef): number => (tall ? t.tier : t.row) * (H + GY),
    width = COLS * (W + GX) - GX,
    height = (tall ? 7 : 4) * (H + GY) - GY;
  const lines = TECHS.flatMap((t) =>
    t.req.map((q) => {
      const a = TECH[q],
        [x1, y1, x2, y2] = tall
          ? [X(a) + W / 2, Y(a) + H, X(t) + W / 2, Y(t)]
          : [X(a) + W, Y(a) + H / 2, X(t), Y(t) + H / 2],
        bend = tall ? `${x1} ${y1 + 16} ${x2} ${y2 - 16}` : `${x1 + 20} ${y1} ${x2 - 20} ${y2}`;
      return `<path d="M${x1} ${y1}C${bend} ${x2} ${y2}" class="${me.techs.includes(q) ? 'on' : ''}"/>`;
    }),
  ).join('');
  const close = modal({
    title: 'Research',
    cls: 'tech',
    closable: true,
    body: [
      h(
        'div.tree',
        { style: `width:${width}px;height:${height}px` },
        h('div', { html: `<svg width="${width}" height="${height}">${lines}</svg>` }),
        ...TECHS.map((t) => {
          const done = me.techs.includes(t.id),
            can = canResearch(me, t.id),
            p = me.progress[t.id] ?? 0,
            army = unlocks(me.civ, t.id);
          const card = h(
            'button.tech',
            {
              class: `${done ? 'done' : can ? 'can' : 'locked'}${me.research === t.id ? ' now' : ''}`,
              // Not `disabled`, which would also keep the pointer and the keyboard from its tooltip.
              'aria-disabled': can ? undefined : 'true',
              style: `left:${X(t)}px;top:${Y(t)}px;width:${W}px;height:${H}px`,
              onclick: () => {
                if (!can) return;
                setResearch(me, t.id);
                audio.play('click');
                close();
                ui.refresh();
              },
            },
            h('b', {}, t.name),
            h('span', {}, t.effect),
            h(
              'small.num',
              {},
              done
                ? 'Known'
                : can
                  ? `${Math.max(1, Math.ceil((t.cost - p) / sci))} turns`
                  : h('span', {
                      role: 'img',
                      'aria-label': `${t.cost} science`,
                      html: `${t.cost} ${icon('sci')}`,
                    }),
              counts(army),
            ),
          );
          return tipped(card, () => unlockTip(t.name, t.effect, army));
        }),
      ),
    ],
  });
}
