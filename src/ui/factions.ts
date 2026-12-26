/** The faction overview, opened from the main menu. The figures come from `faction-facts.ts`. */

import { audio } from '../audio';
import { ARMY_BOOKS } from '../data/armies';
import { CIV, CIVS, type CivDef } from '../data/civs';
import { BANNERS } from '../data/gear';
import type { Banner, Gear } from '../data/gear-types';
import { UNITS, type UnitDef } from '../data/units';
import { effectList, gearDetail, unitDetail } from './army-detail';
import { armyTree, type Tree } from './army-tree';
import { h, hex, onColor, tooltip } from './dom';
import {
  altered,
  cell,
  CLASS_NAME,
  DETAIL_STATS,
  HELPERS,
  MAIN_STATS,
  needs,
  NUMERAL,
  roster,
  sorted,
  STRENGTH,
  temper,
  traits,
  type Stat,
} from './faction-facts';
import { moveTab } from './focus';
import { iconOf } from './gear-facts';
import { icon, unitIcon } from './icons';
import { modal } from './modal';
import { Pictures } from './pictures';

type View = 'nation' | 'units' | 'gear' | 'figures';
const VIEWS: [View, string][] = [
  ['nation', 'The nation'],
  ['units', 'Regiments'],
  ['gear', 'Equipment'],
  ['figures', 'Compare figures'],
];
/** The nation and page looked at last, so reopening the overview returns to them. */
let last = CIVS[0].id,
  lastView: View = 'nation';

/** Six nations, from the most to the least aggressive. */
const PLACE = ['most', '2nd most', '3rd most', '4th most', '5th most', 'least'];
const TABLES = [
  ['Main stats', [STRENGTH, ...MAIN_STATS]],
  ['Weapons and marching', DETAIL_STATS],
] as const;

const colours = (c: CivDef): string => `--c:${hex(c.color)};--t:${onColor(c.color)};--a:${hex(c.accent)}`;
/** Room for the details beside the tree. Below that they open underneath, once asked for. */
const roomy = (): boolean => window.matchMedia('(min-width: 1001px)').matches;

export function factionOverview(): void {
  const pictures = new Pictures();
  let civ = CIV[last],
    view = lastView,
    tree: Tree | null = null,
    chosen: string | null = null,
    stats: readonly Stat[] = TABLES[0][1],
    sort: Stat | null = null,
    flip = false;
  /** Nodes left behind by following links in the details, for the way back. */
  let trail: string[] = [];

  const page = h('div.fo-page');
  const side = h('aside.fo-side.panel', { 'aria-label': 'Details', hidden: true });
  const tabs = CIVS.map((c) =>
    h(
      'button.fo-tab',
      { style: colours(c), onclick: () => pickNation(c) },
      h('i.crest', { html: icon('shield') }),
      h('b', {}, c.name),
    ),
  );
  const views = VIEWS.map(([v, label]) => h('button', { onclick: () => turnTo(v) }, label));
  const press = (b: HTMLElement, on: boolean): void => {
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  };

  function pickNation(c: CivDef): void {
    audio.play('click');
    if (c === civ) return;
    civ = c;
    last = c.id;
    chosen = null;
    trail = [];
    draw();
  }
  function turnTo(v: View): void {
    audio.play('click');
    if (v === view) return;
    view = lastView = v;
    chosen = null;
    trail = [];
    draw();
  }

  function draw(): void {
    pictures.forget();
    tabs.forEach((b, i) => press(b, CIVS[i] === civ));
    views.forEach((b, i) => press(b, VIEWS[i][0] === view));
    page.style.cssText = side.style.cssText = colours(civ);
    page.classList.toggle('trees', view === 'units' || view === 'gear');
    tree = null;
    page.replaceChildren(...{ nation, units: unitTree, gear: gearTree, figures }[view]());
    page.scrollTop = 0;
    if (tree) choose(chosen ?? (roomy() ? firstOf(view) : null));
    else side.hidden = true;
  }

  // ---------- the nation ----------

  function nation(): HTMLElement[] {
    const t = temper(civ),
      book = ARMY_BOOKS[civ.id],
      best = book.units.filter((d) => d.tier === 5);
    return [
      h(
        'section.fo-profile',
        {},
        h(
          'div.fo-who',
          {},
          h('i.crest', { html: icon('shield') }),
          h(
            'div',
            {},
            h('h3', {}, civ.name),
            h('p.hint', {}, `Led by ${civ.leader} · capital ${civ.cities[0]}`),
          ),
          h('span.fo-colours', { role: 'img', 'aria-label': 'Army colours' }, h('i'), h('i')),
        ),
        h(
          'div.fo-words',
          {},
          h('div', {}, h('h4', {}, 'How it fights'), h('p.fo-about', {}, book.about)),
          h('div', {}, h('h4', {}, 'What sets it apart'), h('p.fo-about', {}, civ.about)),
        ),
        h(
          'div.fo-traits',
          {},
          ...traits(civ).map((x) =>
            h('div.fo-trait', {}, h('strong.num', {}, x.value), h('b', {}, x.label), h('p', {}, x.detail)),
          ),
          h(
            'div.fo-trait.temper',
            {},
            h('strong', {}, t.label),
            h('b', {}, `As a rival: ${PLACE[t.rank - 1]} aggressive of ${CIVS.length}`),
            h('p', {}, `${t.detail} Makes no difference when you play ${civ.name}.`),
          ),
        ),
      ),
      h(
        'section.fo-units',
        {},
        h('h3', {}, 'Its finest regiments'),
        h(
          'div.fo-best',
          {},
          ...best.map((d) => h('button.at-node', { onclick: () => go(d.id) }, ...unitFace(d))),
        ),
        h(
          'p.hint',
          {},
          `${civ.name} raises ${book.units.length} regiments and equips them with ${book.gear.length} pieces of equipment and ${book.banners.length} banners that no other nation has.`,
        ),
      ),
      h(
        'section.fo-notes',
        {},
        h('h3', {}, 'Good to know'),
        h(
          'p',
          {},
          'All figures are for a fresh regiment. Experience and a good general add to them, and so do these, for every nation:',
        ),
        h('dl', {}, ...HELPERS.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
        h(
          'p',
          {},
          'Quick battles count the bonuses that matter in a fight: morale, charge, range and ammunition.',
        ),
      ),
    ];
  }

  // ---------- the trees ----------

  const unitFace = (d: UnitDef): Node[] => [
    pictures.of(d.id, civ.color),
    h(
      'span',
      {},
      h('b', {}, d.name),
      h(
        'small.num',
        { html: unitIcon(d.id), title: `${CLASS_NAME[d.cls]}, strength ${d.power}` },
        `${d.power}`,
      ),
    ),
  ];
  const gearFace = (g: Gear | Banner): Node[] => [
    h('i', { html: icon(iconOf(g)) }),
    h('span', {}, h('b', {}, g.name), effectList(g)),
  ];
  function unitTree(): HTMLElement[] {
    const { units, unitLines } = ARMY_BOOKS[civ.id];
    tree = armyTree({
      label: `Regiments of ${civ.name}`,
      lines: unitLines,
      items: units,
      face: unitFace,
      pick,
    });
    return [tree.el];
  }
  function gearTree(): HTMLElement[] {
    const { gear, gearLines, banners } = ARMY_BOOKS[civ.id];
    tree = armyTree<Gear | (Banner & { line: string })>({
      label: `Equipment of ${civ.name}`,
      lines: [...gearLines, { id: 'banners', name: 'Banners' }],
      items: [...gear, ...banners.map((b) => ({ ...b, line: 'banners' }))],
      face: gearFace,
      pick,
    });
    tree.el.append(
      h(
        'p.hint.fo-common',
        {},
        `In quick battles every nation can also carry the common banners: ${BANNERS.map((b) => b.name).join(', ')}.`,
      ),
    );
    return [tree.el];
  }
  const gearById = (id: string): Gear | Banner | undefined => {
    const { gear, banners } = ARMY_BOOKS[civ.id];
    return gear.find((g) => g.id === id) ?? banners.find((b) => b.id === id);
  };
  const firstOf = (v: View): string | null =>
    ARMY_BOOKS[civ.id][v === 'gear' ? 'gear' : 'units'][0]?.id ?? null;

  function pick(id: string): void {
    audio.play('click');
    choose(id);
    // The details may have opened over it.
    page.querySelector('.at-node.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  /** Shows a node's details. Null closes them. */
  function choose(id: string | null): void {
    if (id !== chosen) trail = [];
    show(id);
  }
  function show(id: string | null): void {
    chosen = id;
    tree?.select(id);
    side.hidden = !id;
    if (!id) return;
    const d = UNITS[id],
      g = gearById(id);
    side.replaceChildren(
      h(
        'div.ad-bar',
        {},
        trail.length
          ? h('button.link', { onclick: goBack }, `Back to ${nameOf(trail[trail.length - 1])}`)
          : null,
        h('button.sq', { 'aria-label': 'Close details', html: icon('close'), onclick: () => choose(null) }),
      ),
      ...(d ? unitDetail(d, civ, pictures.of(d.id, civ.color), go) : g ? gearDetail(g, civ, go) : []),
    );
    side.scrollTop = 0;
  }
  const nameOf = (id: string): string => UNITS[id]?.name ?? gearById(id)?.name ?? '';
  /** Follows a link to another node, in the other tree if that is where it is. */
  function go(id: string): void {
    travel(id, chosen ? [...trail, chosen] : []);
  }
  function goBack(): void {
    travel(trail[trail.length - 1], trail.slice(0, -1));
  }
  function travel(id: string, back: string[]): void {
    const to: View = UNITS[id] ? 'units' : 'gear';
    audio.play('click');
    chosen = id;
    trail = back;
    if (view !== to) {
      view = lastView = to;
      draw();
    } else show(id);
    const node = page.querySelector<HTMLElement>('.at-node.on');
    node?.scrollIntoView({ block: 'center', inline: 'nearest' });
    node?.focus({ preventScroll: true });
  }

  // ---------- the table ----------

  function figures(): HTMLElement[] {
    const n = roster(civ.id).filter((d) => altered(d, civ)).length,
      all = roster(civ.id).length,
      status = h('p.hint', { 'aria-live': 'polite' }),
      headRow = h('tr'),
      rows = h('tbody');
    const sets = TABLES.map(([label, list]) => {
      const b = h('button', {}, label);
      b.addEventListener('click', () => {
        stats = list;
        sort = null;
        flip = false;
        audio.play('click');
        heads();
      });
      return { b, list };
    });
    const sortBy = (st: Stat | null): void => {
      flip = st !== null && st === sort && !flip;
      sort = st;
      audio.play('click');
      body();
    };
    function heads(): void {
      for (const s of sets) press(s.b, s.list === stats);
      const th = (st: Stat | null, label: string, hint: string): HTMLElement =>
        h(
          'th',
          { scope: 'col' },
          tooltip(
            h('button', { onclick: () => sortBy(st), 'aria-label': `Sort by ${label}. ${hint}` }, label),
            () => hint,
          ),
        );
      headRow.replaceChildren(
        th(null, 'Regiment', 'Foot first, then missiles, cavalry and siege.'),
        ...stats.map((st) => th(st, st.label, st.hint)),
        h('th.fo-needs', { scope: 'col' }, 'Available'),
      );
      body();
    }
    function body(): void {
      [...headRow.children].forEach((th, i) => {
        const on = i <= stats.length && (i ? stats[i - 1] : null) === sort;
        th.classList.toggle('on', on);
        // The lists run best first, which for most stats means from high to low.
        if (on && sort) th.setAttribute('aria-sort', !!sort.low !== flip ? 'ascending' : 'descending');
        else th.removeAttribute('aria-sort');
      });
      status.textContent = sort
        ? `${sort.label}: ${sort.hint} Sorted ${!!sort.low !== flip ? 'lowest' : 'highest'} first.`
        : 'Choose a heading to sort by it and see what it means.';
      pictures.forget();
      rows.replaceChildren(...sorted(sort, flip, civ).map(row));
    }
    heads();
    return [
      h(
        'section.fo-units',
        {},
        h(
          'div.fo-bar',
          {},
          h(
            'p',
            {},
            n
              ? h(
                  'span.fo-changed',
                  {},
                  `${civ.name}'s bonuses change ${n === all ? 'every regiment' : `${n} of these regiments`}. The changes are marked in green.`,
                )
              : `${civ.name}'s bonuses are in its cities and change none of these figures.`,
          ),
          h('div.seg', { role: 'group', 'aria-label': 'Figures to show' }, ...sets.map((v) => v.b)),
        ),
        status,
        h('table.fo-table', {}, h('thead', {}, headRow), rows),
      ),
    ];
  }
  function row(d: UnitDef): HTMLElement {
    const need = needs(d, civ);
    return h(
      'tr',
      {},
      h(
        'th',
        { scope: 'row' },
        h(
          'div.fo-unit',
          {},
          pictures.of(d.id, civ.color),
          h(
            'div',
            {},
            d.civ ? h('button.fo-name', { onclick: () => go(d.id) }, d.name) : h('b', {}, d.name),
            h(
              'small',
              { html: unitIcon(d.id) },
              `${CLASS_NAME[d.cls]}${d.tier ? `, tier ${NUMERAL[d.tier]}` : ''}`,
            ),
            h('p', {}, d.desc),
          ),
        ),
      ),
      ...stats.map((st) => {
        const c = cell(st, d, civ);
        return h(
          'td',
          { class: `num${c.value === null ? ' none' : ''}${c.delta ? ' fo-changed' : ''}` },
          h('span.fo-lbl', {}, st.label),
          h('b', {}, c.text, c.delta ? h('small', {}, c.delta) : null),
          h('span.bar', {}, h('i', { style: `transform:scaleX(${c.share.toFixed(3)})` })),
        );
      }),
      h(
        'td.fo-needs',
        {},
        h('span.fo-lbl', {}, 'Available'),
        h('span', {}, need.main),
        need.note ? h('small', {}, need.note) : null,
      ),
    );
  }

  // ---------- frame ----------

  /** The arrow keys walk through a tree; elsewhere left and right change the nation and the rest scroll. */
  const keys = (e: KeyboardEvent): void => {
    if (e.key === 'Tab') return moveTab(page.closest('.modal')!, e);
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (tree?.key(e.key)) return e.preventDefault();
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step && !side.contains(document.activeElement)) {
      const i = (CIVS.indexOf(civ) + step + CIVS.length) % CIVS.length,
        onTab = tabs.includes(document.activeElement as HTMLButtonElement);
      pickNation(CIVS[i]);
      if (onTab || !page.closest('.modal')!.contains(document.activeElement)) tabs[i].focus();
    } else {
      const box = side.contains(document.activeElement) ? side : (tree?.el ?? page),
        far = box.clientHeight * 0.8;
      const by = {
        ArrowUp: -60,
        ArrowDown: 60,
        PageUp: -far,
        PageDown: far,
        Home: -box.scrollHeight,
        End: box.scrollHeight,
      }[e.key];
      if (!by) return;
      box.scrollBy(0, by);
    }
    e.preventDefault();
  };
  // Before the dialog's own listener, which keeps keys from going any further.
  window.addEventListener('keydown', keys, true);

  modal({
    title: 'Faction overview',
    cls: 'factions',
    closable: true,
    onClose: () => {
      window.removeEventListener('keydown', keys, true);
      pictures.dispose();
    },
    body: [
      h('div.fo-tabs', { role: 'group', 'aria-label': 'Nation' }, ...tabs),
      h('div.seg.fo-views', { role: 'group', 'aria-label': 'Page' }, ...views),
      page,
    ],
  });
  page.closest('.modal')!.append(side);
  draw();
  tabs[CIVS.indexOf(civ)].focus();
}
