/**
 * A nation's regiments or equipment as a tree: a row for each line, a column for each tier, and lines from
 * every node to what it grows into.
 */

import type { TreeLine } from '../data/armies';
import { TECH } from '../data/techs';
import type { Tier } from '../data/units';
import { h } from './dom';
import { family, NUMERAL, TIERS } from './faction-facts';

export interface TreeItem {
  id: string;
  tier?: Tier;
  tech?: string | null;
  line?: string;
  from?: string[];
}
export interface Tree {
  el: HTMLElement;
  /** Marks a node and whatever it is related to. */
  select(id: string | null): void;
  /** Moves to the next node in the direction of an arrow key. False if that is not what the key does. */
  key(name: string): boolean;
}

/** What opens a column: the start of the game, and the technologies this tree uses. */
function heading(tier: Tier, items: TreeItem[]): string {
  const of = items.filter((x) => x.tier === tier),
    techs = new Set(of.map((x) => x.tech).filter((t): t is string => !!t));
  return [
    ...(of.some((x) => !x.tech) ? ['From the start'] : []),
    ...Object.keys(TECH)
      .filter((t) => techs.has(t))
      .map((t) => TECH[t].name),
  ].join(' · ');
}

export function armyTree<T extends TreeItem>(o: {
  label: string;
  lines: TreeLine[];
  items: T[];
  /** What a node shows. */
  face(x: T): Node[];
  /** A node was clicked, or reached with the arrow keys. */
  pick(id: string): void;
}): Tree {
  const nodes = new Map<string, HTMLButtonElement>();
  const wires = h('div.at-wires', { 'aria-hidden': 'true' });
  const node = (x: T): HTMLElement => {
    const b = h('button.at-node', { tabIndex: -1, onclick: () => o.pick(x.id) }, ...o.face(x));
    nodes.set(x.id, b);
    return b;
  };
  const grid = h(
    'div.at-grid',
    {},
    wires,
    ...TIERS.map((t) => h('div.at-head', {}, h('b', {}, NUMERAL[t]), h('small', {}, heading(t, o.items)))),
    ...o.lines.flatMap((l) => [
      h('div.at-line', {}, h('span', {}, l.name)),
      ...TIERS.map((t) =>
        h('div.at-cell', {}, ...o.items.filter((x) => x.line === l.id && x.tier === t).map(node)),
      ),
    ]),
  );
  const el = h('div.at-box', { role: 'group', 'aria-label': o.label }, grid);

  let on: string | null = null,
    kin = new Set<string>();
  function wire(): void {
    const paths: [string, boolean][] = [];
    for (const x of o.items)
      for (const p of x.from ?? []) {
        const a = nodes.get(p),
          b = nodes.get(x.id);
        if (!a || !b) continue;
        const x1 = a.offsetLeft + a.offsetWidth,
          y1 = a.offsetTop + a.offsetHeight / 2,
          x2 = b.offsetLeft,
          y2 = b.offsetTop + b.offsetHeight / 2,
          // The turn is made just before the child, where no other node can be in the way.
          bend = x2 - 11,
          r = Math.min(5, Math.abs(y2 - y1) / 2),
          s = Math.sign(y2 - y1);
        paths.push([
          r < 1
            ? `M${x1} ${y1}H${x2}`
            : `M${x1} ${y1}H${bend - r}Q${bend} ${y1} ${bend} ${y1 + s * r}V${y2 - s * r}Q${bend} ${y2} ${bend + r} ${y2}H${x2}`,
          kin.has(p) && kin.has(x.id),
        ]);
      }
    // Marked lines last, so they lie on top.
    paths.sort((a, b) => Number(a[1]) - Number(b[1]));
    wires.innerHTML = `<svg width="${grid.offsetWidth}" height="${grid.offsetHeight}">${paths
      .map(([d, lit]) => `<path d="${d}"${lit ? ' class="on"' : ''}/>`)
      .join('')}</svg>`;
  }
  new ResizeObserver(wire).observe(grid);

  function select(id: string | null): void {
    on = id && nodes.has(id) ? id : null;
    kin = on ? family(on, o.items) : new Set();
    const stop = on ?? o.items[0]?.id;
    for (const [i, b] of nodes) {
      b.classList.toggle('on', i === on);
      b.classList.toggle('kin', i !== on && kin.has(i));
      b.setAttribute('aria-pressed', String(i === on));
      b.tabIndex = i === stop ? 0 : -1;
    }
    wire();
  }
  function key(name: string): boolean {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[name],
      at = [...nodes].find(([, b]) => b === document.activeElement)?.[1];
    if (!dir || !at) return false;
    const a = at.getBoundingClientRect();
    let best: string | null = null,
      least = Infinity;
    for (const [id, b] of nodes) {
      const r = b.getBoundingClientRect(),
        dx = r.x - a.x,
        dy = r.y - a.y,
        along = dx * dir[0] + dy * dir[1],
        aside = Math.abs(dir[0] ? dy : dx);
      // Left and right stay in the row; up and down take the nearest row, and there the nearest column.
      if (along < 1 || (dir[0] && aside > a.height / 2)) continue;
      const far = dir[0] ? along : along * 100 + aside;
      if (far < least) [best, least] = [id, far];
    }
    if (best) {
      nodes.get(best)!.focus({ preventScroll: true });
      nodes.get(best)!.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      o.pick(best);
    }
    return true;
  }
  select(null);
  return { el, select, key };
}
