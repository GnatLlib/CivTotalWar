/** The faction overview, opened from the main menu. The figures come from `faction-facts.ts`. */

import { audio } from '../audio';
import { CIV, CIVS, type CivDef } from '../data/civs';
import type { UnitDef } from '../data/units';
import { PortraitStudio } from '../gfx/portraits';
import { h, hex, onColor, tooltip } from './dom';
import {
  altered,
  cell,
  CLASS_NAME,
  DETAIL_STATS,
  HELPERS,
  MAIN_STATS,
  needs,
  ROSTER,
  sorted,
  temper,
  traits,
  type Stat,
} from './faction-facts';
import { icon, unitIcon } from './icons';
import { modal } from './modal';

/** The nation looked at last, so reopening the page returns to it. */
let last = CIVS[0].id;

/** Six nations, from the most to the least aggressive. */
const PLACE = ['most', '2nd most', '3rd most', '4th most', '5th most', 'least'];

const colours = (c: CivDef): string => `--c:${hex(c.color)};--t:${onColor(c.color)};--a:${hex(c.accent)}`;

export function factionOverview(): void {
  const studio = new PortraitStudio();
  let civ = CIV[last],
    stats = MAIN_STATS,
    sort: Stat | null = null,
    flip = false;

  const profile = h('section.fo-profile');
  const intro = h('p');
  const status = h('p.hint', { 'aria-live': 'polite' });
  const headRow = h('tr');
  const rows = h('tbody');

  const tabs = CIVS.map((c) =>
    h(
      'button.fo-tab',
      { style: colours(c), onclick: () => pick(c) },
      h('i.crest', { html: icon('shield') }),
      h('b', {}, c.name),
    ),
  );
  const views = (
    [
      ['Main stats', MAIN_STATS],
      ['Weapons and marching', DETAIL_STATS],
    ] as const
  ).map(([label, list]) => {
    const b = h(
      'button',
      {
        onclick: () => {
          stats = list;
          sort = null;
          flip = false;
          audio.play('click');
          drawView();
        },
      },
      label,
    );
    return { b, list };
  });

  function pick(c: CivDef): void {
    civ = c;
    last = c.id;
    audio.play('click');
    drawNation();
  }
  function sortBy(st: Stat | null): void {
    flip = st !== null && st === sort && !flip;
    sort = st;
    audio.play('click');
    drawTable();
  }

  function drawNation(): void {
    tabs.forEach((b, i) => {
      b.classList.toggle('on', CIVS[i] === civ);
      b.setAttribute('aria-pressed', String(CIVS[i] === civ));
    });
    const t = temper(civ);
    profile.style.cssText = colours(civ);
    profile.replaceChildren(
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
      h('p.fo-about', {}, civ.about),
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
    );
    const n = ROSTER.filter((d) => altered(d, civ)).length;
    intro.replaceChildren(
      `${civ.name} has no regiments of its own: every nation fields the same ${ROSTER.length}, unlocked by the same research. `,
      n
        ? h(
            'span.fo-changed',
            {},
            `${civ.name}'s bonuses change ${n === ROSTER.length ? 'all of them' : `${n} of them`}; the main stats mark the changes in green.`,
          )
        : `${civ.name}'s bonuses are in its cities, so its regiments have the standard figures.`,
    );
    drawTable();
  }

  function drawView(): void {
    for (const v of views) {
      v.b.classList.toggle('on', v.list === stats);
      v.b.setAttribute('aria-pressed', String(v.list === stats));
    }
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
    drawTable();
  }

  function row(d: UnitDef): HTMLElement {
    const pic = h('span.fo-pic', { html: unitIcon(d.id) }),
      need = needs(d, civ);
    studio.request(d.id, civ.color, (url) => pic.replaceChildren(h('img', { src: url, alt: '' })));
    return h(
      'tr',
      {},
      h(
        'th',
        { scope: 'row' },
        h(
          'div.fo-unit',
          {},
          pic,
          h(
            'div',
            {},
            h('b', {}, d.name),
            h('small', { html: unitIcon(d.id) }, CLASS_NAME[d.cls]),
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
  function drawTable(): void {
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
    studio.cancel();
    rows.replaceChildren(...sorted(sort, flip, civ).map(row));
  }

  /** Left and right change the nation; the usual keys scroll, wherever the focus is. */
  const keys = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) {
      const i = (CIVS.indexOf(civ) + step + CIVS.length) % CIVS.length;
      pick(CIVS[i]);
      if (tabs.includes(document.activeElement as HTMLButtonElement)) tabs[i].focus();
    } else {
      const page = profile.closest('.body')!,
        far = page.clientHeight * 0.8;
      const by = {
        ArrowUp: -60,
        ArrowDown: 60,
        PageUp: -far,
        PageDown: far,
        Home: -page.scrollHeight,
        End: page.scrollHeight,
      }[e.key];
      if (!by) return;
      page.scrollBy(0, by);
    }
    e.preventDefault();
  };
  // Before the dialog's own listener, which keeps keys from going any further.
  window.addEventListener('keydown', keys, true);

  drawView();
  drawNation();
  modal({
    title: 'Faction overview',
    cls: 'factions',
    closable: true,
    onClose: () => {
      window.removeEventListener('keydown', keys, true);
      studio.dispose();
    },
    body: [
      h('div.fo-tabs', { role: 'group', 'aria-label': 'Nation' }, ...tabs),
      profile,
      h(
        'section.fo-units',
        {},
        h(
          'div.fo-bar',
          {},
          h('h3', {}, 'Regiments'),
          h('div.seg', { role: 'group', 'aria-label': 'Figures to show' }, ...views.map((v) => v.b)),
        ),
        intro,
        status,
        h('table.fo-table', {}, h('thead', {}, headRow), rows),
      ),
      h(
        'section.fo-notes',
        {},
        h('h3', {}, 'Good to know'),
        h(
          'p',
          {},
          'The figures are for a fresh regiment. Experience and a good general add to them, and so do these, for every nation:',
        ),
        h('dl', {}, ...HELPERS.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
        h(
          'p',
          {},
          'Quick battles count the bonuses that matter in a fight: morale, charge, range and ammunition.',
        ),
      ),
    ],
    actions: [{ label: 'Close', primary: true }],
  });
  tabs[CIVS.indexOf(civ)].focus();
}
