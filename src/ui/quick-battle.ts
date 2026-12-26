/** The quick battle screen: both armies side by side, ready to change. The rules are in `quick-army.ts`. */

import { audio } from '../audio';
import { browserStore } from '../audio/settings';
import type { BattleSetup } from '../battle/types';
import { odds } from '../campaign/encounter';
import { CIV, CIVS, type CivDef } from '../data/civs';
import {
  bannerOf,
  bannersFor,
  gainOf,
  gearFor,
  gearOf,
  MAX_GEAR,
  type Banner,
  type Gear,
} from '../data/gear';
import { TRAITS } from '../data/traits';
import { UNITS, type UnitClass, type UnitDef } from '../data/units';
import { effectList, tierMark } from './army-detail';
import { h, hex, onColor, tooltip } from './dom';
import {
  cell,
  CLASS_NAME,
  CLASSES,
  DETAIL_STATS,
  FINE_STATS,
  headcount,
  MAIN_STATS,
  NUMERAL,
  roster,
  TIERS,
  traits,
} from './faction-facts';
import { moveTab } from './focus';
import { iconOf, KIND_NAME, KINDS } from './gear-facts';
import { icon } from './icons';
import { modal } from './modal';
import { Pictures } from './pictures';
import {
  addRegiment,
  attacks,
  battleBonus,
  choices,
  clearArmy,
  colours,
  countText,
  duplicate,
  equipAll,
  GARRISON,
  generalName,
  guards,
  MAX_XP,
  muster,
  planText,
  problems,
  readPlan,
  regimentStats,
  removeRegiment,
  setCiv,
  setExtras,
  setPlace,
  toBattleSetup,
  toggleGear,
  totals,
  whyFull,
  type Kit,
  type Place,
  type QuickPlan,
  type Regiment,
  type Size,
  type Source,
  type Who,
} from './quick-army';

const KEY = 'hexarch.quick';
const PLACE_NAMES: [Place, string][] = [
  ['open', 'Plains'],
  ['hills', 'Hills'],
  ['forest', 'Forest'],
  ['storm', 'Storm a city'],
  ['hold', 'Hold a city'],
];
const SOURCE_NAMES: [Source, string][] = [
  ['early', 'Early'],
  ['classical', 'Classical'],
  ['late', 'Late'],
  ['random', 'Random'],
];
const SIZE_NAMES: [Size, string][] = [
  ['small', 'Smaller'],
  ['standard', 'Standard'],
  ['large', 'Larger'],
];
const KIT_NAMES: [Kit, string][] = [
  ['none', 'None'],
  ['standard', 'Standard'],
  ['elite', 'Elite'],
];
const CLASS_NAMES: [UnitClass | 'all', string][] = [
  ['all', 'All'],
  ...CLASSES.map((c) => [c, CLASS_NAME[c]] as [UnitClass, string]),
];
const TIER_NAMES = TIERS.map((t) => [String(t), NUMERAL[t]] as [string, string]);
/** Cost and upkeep mean nothing outside the campaign. */
const STATS = MAIN_STATS.filter((s) => s.id !== 'cost' && s.id !== 'upkeep');
/** Finer figures, shown only where something the regiment carries changes them. */
const DEEP_STATS = [...DETAIL_STATS.filter((s) => s.id !== 'walk'), ...FINE_STATS];
const stat = (id: string, d: UnitDef): string =>
  String(Math.round(MAIN_STATS.find((s) => s.id === id)!.get(d) ?? 0));

const newSeed = (): number => Math.floor(Math.random() * 1e9);
const typing = (e: HTMLElement | null): boolean => e instanceof HTMLInputElement;

function stored(): string | null {
  try {
    return browserStore()?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
}
function store(p: QuickPlan): void {
  try {
    browserStore()?.setItem(KEY, planText(p));
  } catch {
    /* storage full or blocked: the armies last for this visit */
  }
}

export function quickBattle(start: (b: BattleSetup) => void): void {
  const pictures = new Pictures();
  let plan = readPlan(stored());
  const past: QuickPlan[] = [];
  /** The regiment shown in detail on each side. */
  const chosen: [number, number] = [first(0), first(1)];
  /** The army on show where there is no room for two. */
  let front: Who = 0;
  /** What each side shows below its army, and what the lists there are narrowed to. */
  const sieve = ([0, 1] as const).map(() => ({
    adding: false,
    cls: 'all' as UnitClass | 'all',
    tier: 'all',
    upTo: '5',
    lesser: false,
  }));

  function first(who: Who): number {
    return plan.sides[who].regiments[0]?.id ?? 0;
  }

  // ---------- parts ----------

  /** `data-k` names a control, so the focus can return to it after a redraw. */
  function seg<T extends string>(
    label: string,
    k: string,
    opts: [T, string][],
    on: T | null,
    pick: (v: T) => void,
  ): HTMLElement {
    return h(
      'div.field',
      {},
      h('span.lbl', {}, label),
      h(
        'div.seg',
        { role: 'group', 'aria-label': label },
        ...opts.map(([v, text]) =>
          h(
            'button',
            {
              class: v === on ? 'on' : '',
              'aria-pressed': v === on,
              'data-k': `${k}-${v}`,
              onclick: () => pick(v),
            },
            text,
          ),
        ),
      ),
    );
  }
  const picture = (type: string, who: Who): HTMLElement => pictures.of(type, colours(plan, who).color);
  /** Changes what is on show, not the armies. */
  function narrow(who: Who, change: Partial<(typeof sieve)[number]>): void {
    Object.assign(sieve[who], change);
    audio.play('click');
    draw();
  }

  function head(who: Who, civ: CivDef): HTMLElement {
    const bonus = traits({ ...civ, bonus: battleBonus(civ) });
    return h(
      'header.qb-head',
      {},
      h('i.crest', { html: icon('shield') }),
      h('h3', {}, civ.name),
      h('span.hint', {}, `${who ? 'Enemy' : 'You'}, ${attacks(plan.place, who) ? 'attacking' : 'defending'}`),
      h(
        'div.qb-civs',
        { role: 'group', 'aria-label': who ? 'Enemy nation' : 'Your nation' },
        ...CIVS.map((c) =>
          h(
            'button',
            {
              class: c === civ ? 'on' : '',
              style: `--c:${hex(c.color)}`,
              'aria-pressed': c === civ,
              'data-k': `${who}-civ-${c.id}`,
              onclick: () => pickCiv(who, c),
            },
            c.name,
          ),
        ),
      ),
      h(
        'p.qb-bonus',
        {},
        ...(bonus.length
          ? bonus.map((t) => h('span', {}, h('b.fo-changed', {}, t.value), ` ${t.label.toLowerCase()} `))
          : [h('span.hint', {}, `No bonus in battle. ${civ.name}'s advantage is in the campaign.`)]),
      ),
    );
  }

  function tile(who: Who, r: Regiment, civ: CivDef): HTMLElement {
    const d = regimentStats(r, civ),
      on = r.id === chosen[who],
      xp = r.extras?.xp ?? 0,
      flag = bannerOf(r.type, r.extras?.banner),
      carried = [...gearOf(r.type, r.extras?.equipment), ...(flag ? [flag] : [])];
    return h(
      'button.qb-tile',
      {
        class: on ? 'on' : '',
        'aria-pressed': on,
        'data-k': `r${r.id}`,
        'data-side': who,
        onclick: () => choose(who, r.id),
      },
      picture(r.type, who),
      h(
        'span',
        {},
        h('b', {}, d.name),
        h('small.num', {}, headcount(d)),
        h(
          'small.num',
          {},
          shoots(d) ? `Range ${stat('range', d)}` : `Att ${stat('atk', d)} · Def ${stat('def', d)}`,
        ),
      ),
      xp ? h('span.qb-xp', { role: 'img', 'aria-label': `Experience ${xp}` }, chevrons(xp)) : null,
      carried.length
        ? h('span.qb-carried', {
            role: 'img',
            'aria-label': `Carries ${carried.map((g) => g.name).join(', ')}`,
            html: carried.map((g) => icon(iconOf(g))).join(''),
          })
        : null,
    );
  }
  /** Whoever throws a volley and then goes in with the sword is a fighter first. */
  const shoots = (d: UnitDef): boolean => d.cls === 'missile' || d.cls === 'siege';
  /** The marks the campaign puts on experienced regiments. */
  const chevrons = (xp: number): string => '›'.repeat(Math.ceil(xp / 3));

  /** Controls for whatever sets this regiment apart. Each new attribute adds a field here. */
  function extrasControls(who: Who, r: Regiment): HTMLElement[] {
    const xp = r.extras?.xp ?? 0;
    const step = (by: number, label: string, mark: string): HTMLElement =>
      h(
        'button.sq',
        {
          'aria-label': label,
          'data-k': `${who}-xp${by}`,
          disabled: xp + by < 0 || xp + by > MAX_XP,
          onclick: () => commit(setExtras(plan, who, r.id, { xp: xp + by })),
        },
        mark,
      );
    return [
      h(
        'div.field',
        {},
        h('span.lbl', {}, 'Experience'),
        h(
          'div.qb-step',
          { role: 'group', 'aria-label': 'Experience' },
          step(-1, 'Less experience', '−'),
          h('b.num', {}, xp ? `${xp} of ${MAX_XP}` : 'Fresh'),
          step(1, 'More experience', '+'),
        ),
        h('p.hint', {}, 'Each level adds 2 to attack, defence and morale, and steadies the aim of archers.'),
      ),
      ...upgrades(who, r),
    ];
  }
  /** Buttons for what the regiment could carry, by kind, each pressed for what it does. */
  function upgrades(who: Who, r: Regiment): HTMLElement[] {
    const has = gearOf(r.type, r.extras?.equipment),
      flag = bannerOf(r.type, r.extras?.banner),
      { upTo, lesser } = sieve[who],
      flags = bannersFor(r.type).filter((b) => b === flag || (b.tier ?? 1) <= Number(upTo)),
      list = choices(r, Number(upTo), lesser),
      hidden = gearFor(r.type).filter((g) => (g.tier ?? 1) <= Number(upTo)).length;
    const pick = (g: Gear | Banner, on: boolean, full: boolean, next: () => QuickPlan): HTMLElement =>
      tooltip(
        h(
          'button.qb-pick',
          {
            class: on ? 'on' : '',
            'aria-pressed': on,
            'data-k': `${who}-take-${g.id}`,
            disabled: full,
            onclick: () => commit(next()),
          },
          h('b', {}, tierMark(g.tier), g.name),
          h('em.num', { 'aria-label': 'Strength' }, `+${Math.round(100 * gainOf(r.type, g))}%`),
          effectList(g),
        ),
        () => g.desc,
      );
    const group = (label: string, ic: string, picks: HTMLElement[]): HTMLElement =>
      h(
        'div.qb-kind',
        { role: 'group', 'aria-label': label },
        h('h5', { html: icon(ic) }, label),
        h('div.qb-picks', {}, ...picks),
      );
    return [
      h(
        'div.qb-gear',
        {},
        h(
          'div.qb-gearbar',
          {},
          h('h4', {}, 'Equipment'),
          h(
            'p.hint',
            {},
            `${has.length} of ${MAX_GEAR}, no two of a kind. ${has.length < MAX_GEAR ? 'Percentages are strength gained.' : 'Take one off to carry another kind.'}`,
          ),
          seg('Up to tier', `${who}-upto`, TIER_NAMES, upTo, (v) => narrow(who, { upTo: v })),
        ),
        ...KINDS.map((k) => ({ k, of: list.filter((g) => g.kind === k) }))
          .filter(({ of }) => of.length)
          .map(({ k, of }) =>
            group(
              KIND_NAME[k],
              iconOf(of[0]),
              of.map((g) =>
                pick(g, has.includes(g), has.length >= MAX_GEAR && !has.some((x) => x.kind === g.kind), () =>
                  toggleGear(plan, who, r, g),
                ),
              ),
            ),
          ),
        lesser || hidden > list.length
          ? h(
              'button.link',
              { 'data-k': `${who}-lesser`, onclick: () => narrow(who, { lesser: !lesser }) },
              lesser ? 'Show only the best of each line' : `Show all ${hidden} pieces, lesser ones too`,
            )
          : null,
        flags.length
          ? group(
              'Banner: one at most. Two of the same side by side do not add up.',
              'flag',
              flags.map((b) =>
                pick(b, b === flag, false, () =>
                  setExtras(plan, who, r.id, { banner: b === flag ? undefined : b.id }),
                ),
              ),
            )
          : null,
      ),
    ];
  }

  const kindOf = (d: UnitDef): string => `${CLASS_NAME[d.cls]}${d.tier ? `, tier ${NUMERAL[d.tier]}` : ''}`;
  const traitLines = (d: UnitDef): HTMLElement[] =>
    (d.traits ?? []).map((t) => h('p.qb-trait', {}, h('b', {}, TRAITS[t].name), ' ', TRAITS[t].desc));

  function detail(who: Who, civ: CivDef): HTMLElement {
    const r = plan.sides[who].regiments.find((x) => x.id === chosen[who]);
    if (!r)
      return h(
        'section.qb-detail.none',
        {},
        h('p.hint', {}, 'No regiments yet. Add some, or take a ready-made army.'),
      );
    const d = UNITS[r.type],
      mine = regimentStats(r, civ),
      full = whyFull(plan, who, r.type);
    return h(
      'section.qb-detail',
      { 'aria-label': `${d.name}, details` },
      picture(r.type, who),
      h(
        'div.qb-what',
        {},
        h('h4', {}, d.name, ' ', h('small', {}, kindOf(d))),
        h('p.hint', {}, d.desc),
        ...traitLines(d),
      ),
      h(
        'div.qb-acts',
        {},
        h(
          'button.plain',
          {
            'data-k': `${who}-copy`,
            disabled: !!full,
            title: full || 'Shortcut: D',
            onclick: () => copy(who, r.id),
          },
          'Duplicate',
        ),
        h(
          'button.plain',
          { 'data-k': `${who}-remove`, title: 'Shortcut: Delete', onclick: () => remove(who, r.id) },
          'Remove',
        ),
      ),
      h(
        'dl.qb-stats',
        {},
        ...[
          ...STATS.map((st) => ({ st, c: cell(st, d, civ, mine) })).filter(({ c }) => c.value !== null),
          ...DEEP_STATS.map((st) => ({ st, c: cell(st, d, civ, mine) })).filter(({ c }) => c.delta),
        ].map(({ st, c }) =>
          tooltip(
            h(
              'div',
              { class: c.delta ? (c.delta.startsWith('−') === !!st.low ? 'fo-changed' : 'qb-worse') : '' },
              h('dt', {}, st.label),
              h('dd.num', {}, c.text, c.delta ? h('small', {}, ` ${c.delta}`) : null),
            ),
            () => st.hint,
          ),
        ),
      ),
      ...extrasControls(who, r),
    );
  }

  function recruits(who: Who, civ: CivDef): HTMLElement {
    const all = roster(civ.id).filter((d) => d.recruitable),
      { cls, tier } = sieve[who],
      shown = all.filter(
        (d) => (cls === 'all' || d.cls === cls) && (tier === 'all' || d.tier === Number(tier)),
      ),
      why = [...new Set(shown.map((d) => whyFull(plan, who, d.id)).filter(Boolean))];
    return h(
      'section.qb-roster',
      {},
      h(
        'div.qb-sieve',
        {},
        seg('Class', `${who}-cls`, CLASS_NAMES, cls, (v) => narrow(who, { cls: v })),
        seg('Tier', `${who}-tier`, [['all', 'All'], ...TIER_NAMES], tier, (v) => narrow(who, { tier: v })),
      ),
      ...why.map((t) => h('p.warn', {}, t)),
      shown.length ? null : h('p.hint', {}, `${civ.name} has none of these.`),
      ...CLASSES.map((c) => shown.filter((d) => d.cls === c))
        .filter((l) => l.length)
        .map((l) =>
          h(
            'div.qb-kind',
            { role: 'group', 'aria-label': CLASS_NAME[l[0].cls] },
            h('h5', { html: icon(l[0].cls) }, CLASS_NAME[l[0].cls]),
            h('div.qb-grid', {}, ...l.map((d) => recruit(who, d, civ))),
          ),
        ),
    );
  }
  function recruit(who: Who, d: UnitDef, civ: CivDef): HTMLElement {
    const mine = regimentStats({ id: 0, type: d.id }, civ);
    return tooltip(
      h(
        'button.qb-tile.add',
        {
          'data-k': `${who}-add-${d.id}`,
          'aria-label': `Add ${d.name}, tier ${d.tier}, strength ${d.power}`,
          disabled: !!whyFull(plan, who, d.id),
          onclick: () => add(who, d.id),
        },
        picture(d.id, who),
        h('span', {}, h('b', {}, d.name), h('small.num', {}, tierMark(d.tier), `Strength ${d.power}`)),
        h('i', { 'aria-hidden': 'true' }, '+'),
      ),
      () => [
        h('p', {}, d.desc),
        h(
          'p.num',
          {},
          `${headcount(d)} · ${['atk', 'def', 'armor', 'morale'].map((k) => `${MAIN_STATS.find((s) => s.id === k)!.label} ${stat(k, mine)}`).join(' · ')}${d.range ? ` · Range ${stat('range', mine)}` : ''}`,
        ),
        ...traitLines(d),
      ],
    );
  }

  function army(who: Who): HTMLElement {
    const a = plan.sides[who],
      civ = CIV[a.civ],
      c = colours(plan, who),
      t = totals(plan, who),
      { adding } = sieve[who];
    return h(
      'section.qb-side',
      {
        'aria-label': who ? 'Enemy army' : 'Your army',
        class: who === front ? 'front' : '',
        style: `--c:${hex(c.color)};--t:${onColor(c.color)};--a:${hex(c.accent)}`,
      },
      head(who, civ),
      h(
        'div.qb-made',
        {},
        seg('Ready-made army', `${who}-source`, SOURCE_NAMES, a.edited ? null : a.source, (v) =>
          commit(muster(plan, who, v, a.size, newSeed())),
        ),
        seg('Size', `${who}-size`, SIZE_NAMES, a.size, (v) =>
          commit(muster(plan, who, a.source, v, newSeed())),
        ),
        tooltip(
          seg('Equip everyone', `${who}-kit`, KIT_NAMES, a.kit, (v) => commit(equipAll(plan, who, v))),
          () =>
            "Fits every regiment, and any that join, with two pieces that suit it. Elite takes the best of the army's own times, Standard what was good an age or two before.",
        ),
      ),
      h(
        'div.qb-sum',
        {},
        h('h4.num', {}, countText(t)),
        h('span.num', {}, `${t.men} men`),
        h(
          'button.link',
          {
            'data-k': `${who}-clear`,
            disabled: !t.regiments,
            onclick: () => commit(clearArmy(plan, who)),
          },
          'Remove all',
        ),
        h(
          'p.hint',
          {},
          `${generalName(plan, who)} and the General's Guard ride with them${
            guards(plan.place, who) ? `, and ${GARRISON} regiments of Town Watch defend the city` : ''
          }.`,
        ),
      ),
      h(
        'div.qb-grid',
        { role: 'group', 'aria-label': 'Regiments' },
        ...a.regiments.map((r) => tile(who, r, civ)),
      ),
      h(
        'div.seg.qb-below',
        { role: 'group', 'aria-label': 'Below the army' },
        ...(
          [
            [
              false,
              `About ${UNITS[a.regiments.find((r) => r.id === chosen[who])?.type ?? '']?.name ?? 'the regiment'}`,
            ],
            [true, 'Add regiments'],
          ] as const
        ).map(([v, label]) =>
          h(
            'button',
            {
              class: v === adding ? 'on' : '',
              'aria-pressed': v === adding,
              'data-k': `${who}-below-${v}`,
              onclick: () => narrow(who, { adding: v }),
            },
            label,
          ),
        ),
      ),
      adding ? recruits(who, civ) : detail(who, civ),
    );
  }

  // ---------- frame ----------

  const place = h('div'),
    tabs = h('div.seg.qb-tabs', { role: 'group', 'aria-label': 'Army on show' }),
    armies = h('div.qb-armies'),
    status = h('div.qb-status', { 'aria-live': 'polite' }),
    balance = h('div.powerbar', {}, h('i')),
    undo = h('button.plain', { 'data-k': 'undo', onclick: back }, 'Undo'),
    go = h('button.primary', { 'data-k': 'go', onclick: begin }, 'To battle'),
    foot = h('footer.qb-foot', {}, status, undo, go);
  tooltip(
    balance,
    () => 'Rough strength of both sides, with the ground, the walls and the generals counted.',
  );

  function draw(): void {
    const page = armies.closest('.body'),
      top = page?.scrollTop ?? 0,
      focus = (document.activeElement as HTMLElement | null)?.dataset?.k;
    pictures.forget();
    place.replaceChildren(
      seg('Battlefield', 'place', PLACE_NAMES, plan.place, (v) => commit(setPlace(plan, v))),
    );
    tabs.replaceChildren(
      ...([0, 1] as const).map((who) =>
        h(
          'button',
          {
            class: who === front ? 'on' : '',
            'aria-pressed': who === front,
            'data-k': `tab-${who}`,
            onclick: () => {
              front = who;
              audio.play('click');
              draw();
            },
          },
          `${who ? 'Enemy' : 'You'}: ${CIV[plan.sides[who].civ].name}, ${plan.sides[who].regiments.length}`,
        ),
      ),
    );
    armies.replaceChildren(army(0), army(1));

    const wrong = problems(plan);
    go.disabled = wrong.length > 0;
    undo.disabled = !past.length;
    if (wrong.length) status.replaceChildren(...wrong.map((t) => h('p.warn', {}, t)));
    else {
      const o = odds(toBattleSetup(plan, 0)),
        [mine, foe] = attacks(plan.place, 0) ? o : [o[1], o[0]];
      balance.style.cssText = `--a:${hex(colours(plan, 0).color)};--b:${hex(colours(plan, 1).color)}`;
      (balance.firstChild as HTMLElement).style.width = `${(100 * mine) / (mine + foe)}%`;
      status.replaceChildren(
        h('p.num', {}, `Strength: you ${Math.round(mine)}, enemy ${Math.round(foe)}`),
        balance,
      );
    }

    if (page) page.scrollTop = top;
    if (focus) refocus(focus);
  }
  function refocus(k: string): void {
    const find = (key: string): HTMLButtonElement | null =>
      document.querySelector(`.quick [data-k="${key}"]:not(:disabled)`);
    const who = k.startsWith('1-') ? 1 : 0;
    (find(k) ?? find(`r${chosen[who]}`) ?? find(`${who}-clear`) ?? go).focus({
      preventScroll: true,
    });
  }

  // ---------- actions ----------

  function commit(next: QuickPlan): void {
    audio.play('click');
    if (next === plan) return;
    past.push(plan);
    show(next);
  }
  function show(next: QuickPlan): void {
    plan = next;
    for (const who of [0, 1] as const) {
      if (!plan.sides[who].regiments.some((r) => r.id === chosen[who])) chosen[who] = first(who);
      if (!chosen[who]) sieve[who].adding = true;
    }
    store(plan);
    draw();
  }
  function back(): void {
    const p = past.pop();
    if (!p) return;
    audio.play('click');
    show(p);
  }
  function pickCiv(who: Who, c: CivDef): void {
    if (c.id !== plan.sides[who].civ) commit(setCiv(plan, who, c.id));
  }
  function choose(who: Who, id: number): void {
    chosen[who] = id;
    narrow(who, { adding: false });
  }
  /** The list stays open, so several can be added in a row. */
  function add(who: Who, type: string): void {
    const next = addRegiment(plan, who, type);
    if (next !== plan) chosen[who] = plan.next;
    commit(next);
  }
  function copy(who: Who, id: number): void {
    const next = duplicate(plan, who, id);
    if (next !== plan) chosen[who] = plan.next;
    commit(next);
  }
  /** Moves on to the neighbour, so several can be removed in a row. */
  function remove(who: Who, id: number): void {
    const list = plan.sides[who].regiments,
      i = list.findIndex((r) => r.id === id);
    chosen[who] = (list[i + 1] ?? list[i - 1])?.id ?? 0;
    commit(removeRegiment(plan, who, id));
  }
  function begin(): void {
    if (problems(plan).length) return;
    audio.play('click');
    close();
    start(toBattleSetup(plan, newSeed()));
  }

  /** Ctrl+Z anywhere; arrows, Delete and D while a regiment has the focus. */
  const keys = (e: KeyboardEvent): void => {
    const at = document.activeElement as HTMLElement | null;
    if (e.key === 'Tab') return moveTab(armies.closest('.modal')!, e);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing(at)) {
      e.preventDefault();
      back();
      return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey || !at?.dataset.side) return;
    const who = Number(at.dataset.side) as Who,
      all = [...at.parentElement!.children] as HTMLElement[],
      i = all.indexOf(at),
      id = Number(at.dataset.k!.slice(1));
    const across = all.filter((x) => x.offsetTop === all[0].offsetTop).length;
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -across, ArrowDown: across }[e.key];
    if (by) {
      const to = all[i + by];
      if (to) {
        to.focus();
        choose(who, Number(to.dataset.k!.slice(1)));
      }
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      remove(who, id);
      document.querySelector<HTMLElement>(`.quick [data-k="r${chosen[who]}"]`)?.focus();
    } else if (e.key.toLowerCase() === 'd') copy(who, id);
    else return;
    e.preventDefault();
  };
  // Before the dialog's own listener, which keeps keys from going any further.
  window.addEventListener('keydown', keys, true);

  draw();
  const close = modal({
    title: 'Quick battle',
    cls: 'quick',
    closable: true,
    onClose: () => {
      window.removeEventListener('keydown', keys, true);
      pictures.dispose();
    },
    body: [
      place,
      tabs,
      armies,
      h(
        'p.hint',
        {},
        'With a regiment in focus, the arrow keys move between regiments, D duplicates and Delete removes. Ctrl+Z undoes the last change.',
      ),
    ],
  });
  // Below the scrolling part, so the way into battle is always in sight.
  armies.closest('.modal')!.append(foot);
  go.focus();
}
