import { describe, expect, it } from 'vitest';
import { ARMY_BOOKS } from '../src/data/armies';
import { ALL_BANNERS, ALL_GEAR, bannersFor, gainOf, gearFor, MAX_GEAR } from '../src/data/gear';
import { TECH } from '../src/data/techs';
import { GAIN, STRENGTH } from '../src/data/tiers';
import type { Tier, UnitClass } from '../src/data/unit-types';
import { ARMY_CAP, UNITS } from '../src/data/units';

const MOVES = { early: 2, classical: 3, late: 5 } as const;
/** Everything wrong with a list, in one go, so an author can fix it all at once. */
const none = (faults: (string | false | undefined | null)[]): void =>
  expect(faults.filter(Boolean)).toEqual([]);
const dupes = (l: string[]): string[] => l.filter((x, i) => l.indexOf(x) !== i);

describe.each(Object.values(ARMY_BOOKS))('the army of $civ', (b) => {
  const units = b.units,
    unit = new Map(units.map((d) => [d.id, d])),
    piece = new Map(b.gear.map((g) => [g.id, g]));

  it('has about thirty regiments and sixty pieces of equipment, of every sort', () => {
    expect(units.length).toBeGreaterThanOrEqual(29);
    expect(units.length).toBeLessThanOrEqual(32);
    expect(b.gear.length).toBeGreaterThanOrEqual(60);
    expect(b.gear.length).toBeLessThanOrEqual(63);
    expect(b.banners.length).toBeGreaterThanOrEqual(3);
    const least: Record<UnitClass, number> = { infantry: 5, spear: 4, missile: 4, cavalry: 4, siege: 3 };
    none(
      Object.entries(least).map(
        ([c, n]) => units.filter((d) => d.cls === c).length < n && `fewer than ${n} ${c}`,
      ),
    );
    none([1, 2, 3, 4, 5].map((t) => units.filter((d) => d.tier === t).length < 4 && `few of tier ${t}`));
    none([1, 2, 3, 4, 5].map((t) => b.gear.filter((g) => g.tier === t).length < 9 && `little of tier ${t}`));
  });
  it('has names and ids of its own', () => {
    none(dupes([...units, ...b.gear, ...b.banners].map((x) => x.id)));
    none(dupes(units.map((x) => x.name)));
    none(dupes([...b.gear, ...b.banners].map((x) => x.name)));
    none(
      [...units, ...b.gear, ...b.banners].map(
        (x) =>
          (!/^[a-z]+-[a-z][a-z0-9-]*$/.test(x.id) && `${x.id}: id`) ||
          ((x.desc.length < 20 || x.desc.length > 130 || !x.desc.endsWith('.')) && `${x.id}: description`) ||
          (x.name.length > 26 && `${x.id}: name too long`),
      ),
    );
    expect(b.about.length).toBeGreaterThan(80);
  });
  it('unlocks each regiment and piece with research of its tier', () => {
    const wrong = (x: { id: string; tier?: Tier; tech?: string | null }): string | false =>
      x.tech
        ? !TECH[x.tech]
          ? `${x.id}: no technology ${x.tech}`
          : TECH[x.tech].tier !== x.tier && `${x.id}: ${x.tech} is tier ${TECH[x.tech].tier}`
        : x.tier !== 1 && `${x.id}: needs a technology`;
    none([...units, ...b.gear, ...b.banners].map(wrong));
    const spread = new Set(units.map((d) => d.tech).filter(Boolean));
    expect(spread.size).toBeGreaterThanOrEqual(11);
    none(
      units.map(
        (d) => d.building && !['barracks', 'stables', 'workshop'].includes(d.building) && `${d.id}: building`,
      ),
    );
  });
  it('can raise foot, spears and missiles from the start', () => {
    const open = units.filter((d) => !d.tech && !d.needs && !d.building).map((d) => d.cls);
    expect(open).toEqual(expect.arrayContaining(['infantry', 'spear', 'missile']));
  });
  it('is a tree: rows with one regiment of a tier at most, each grown from an earlier one', () => {
    const tree = (
      list: { id: string; tier?: Tier; line?: string; from?: string[] }[],
      lines: { id: string }[],
      find: (id: string) => { tier?: Tier } | undefined,
    ): void => {
      const rows = new Set(lines.map((l) => l.id));
      none([
        ...dupes(lines.map((l) => l.id)),
        ...lines.map((l) => !list.some((x) => x.line === l.id) && `row ${l.id} is empty`),
        ...list.map((x) => !rows.has(x.line!) && `${x.id}: no row ${x.line}`),
        ...dupes(list.map((x) => `${x.line} tier ${x.tier}`)).map((x) => `two in ${x}`),
        ...list.flatMap((x) =>
          (x.from ?? []).map((p) =>
            !find(p)
              ? `${x.id}: no parent ${p}`
              : find(p)!.tier! >= x.tier! && `${x.id}: parent ${p} is later`,
          ),
        ),
        ...list.map((x) => {
          const first = !list.some((y) => y.line === x.line && y.tier! < x.tier!);
          return !first && !x.from?.length && `${x.id}: grows from nothing`;
        }),
      ]);
    };
    tree(units, b.unitLines, (id) => unit.get(id));
    tree(b.gear, b.gearLines, (id) => piece.get(id));
    // Nobody learns to be an elephant.
    const ride = (id: string): string =>
      UNITS[id].look!.mount ?? UNITS[id].look!.engine?.replace(/.*/, 'engine') ?? 'foot';
    none(units.flatMap((d) => (d.from ?? []).map((p) => ride(p) !== ride(d.id) && `${d.id}: from ${p}`)));
    none(
      b.gear.flatMap((g) => (g.from ?? []).map((p) => piece.get(p)?.kind !== g.kind && `${g.id}: from ${p}`)),
    );
  });
  it('has regiments as strong as their tier promises, and each stronger than those it grows from', () => {
    none(
      units.map((d) => {
        const [lo, hi] = STRENGTH[d.cls][d.tier!];
        return (d.power < lo || d.power > hi) && `${d.id}: strength ${d.power}, not ${lo} to ${hi}`;
      }),
    );
    none(
      units.flatMap((d) =>
        (d.from ?? []).map((p) => UNITS[p].power >= d.power && `${d.id}: no stronger than ${p}`),
      ),
    );
    none(
      units.map(
        (d) =>
          ((d.armor > 75 && 'armour') ||
            (d.men > 110 && 'men') ||
            (d.morale < 35 && 'low morale') ||
            (d.morale > 85 && 'high morale') ||
            (d.look!.mount && d.cls !== 'cavalry' && 'riders must be cavalry') ||
            (d.look!.engine && d.cls !== 'siege' && 'engines must be siege') ||
            ((d.traits?.length ?? 0) > 2 && 'too many traits')) &&
          `${d.id}: check it`,
      ),
    );
  });
  it('has equipment worth its tier, and a use for every piece', () => {
    none(
      b.gear.map((g) => {
        const gains = units.filter((d) => gearFor(d.id).includes(g)).map((d) => gainOf(d.id, g)),
          best = Math.max(...gains),
          [lo, hi] = GAIN[g.tier!];
        return !gains.length
          ? `${g.id}: suits nobody`
          : best < lo || best > hi
            ? `${g.id}: adds ${best.toFixed(3)}, not ${lo} to ${hi}`
            : Math.min(...gains) < 0 && `${g.id}: makes a regiment weaker`;
      }),
    );
    none(
      b.gear.flatMap((g) =>
        (g.from ?? []).map((p) => {
          const both = units.filter((d) => [g, piece.get(p)!].every((x) => gearFor(d.id).includes(x)));
          return (
            (!both.length && `${g.id}: suits nobody who carries ${p}`) ||
            (both.some((d) => gainOf(d.id, g) <= gainOf(d.id, piece.get(p)!)) &&
              `${g.id}: no better than ${p}`)
          );
        }),
      ),
    );
  });
  it('leaves every regiment a choice of equipment and banners', () => {
    none(
      units.map((d) => {
        const kinds = new Set(gearFor(d.id).map((g) => g.kind));
        return (
          (kinds.size < MAX_GEAR + (d.cls === 'siege' ? 0 : 1) && `${d.id}: only ${[...kinds]}`) ||
          (gearFor(d.id).length < 8 && `${d.id}: only ${gearFor(d.id).length} pieces`) ||
          (d.cls !== 'siege' && bannersFor(d.id).length < 6 && `${d.id}: few banners`)
        );
      }),
    );
  });
  it('has ready-made armies from the right times', () => {
    for (const [era, list] of Object.entries(b.armies) as [keyof typeof MOVES, [string, number][]][]) {
      none([
        ...dupes(list.map(([id]) => id)),
        ...list.map(([id]) => !unit.has(id) && `${era}: no regiment ${id}`),
        ...list.map(([id]) => unit.has(id) && unit.get(id)!.tier! > MOVES[era] && `${era}: ${id} is later`),
      ]);
      const n = list.reduce((k, [, m]) => k + m, 0);
      expect(n, era).toBeGreaterThanOrEqual(era === 'early' ? 8 : ARMY_CAP - 1);
      expect(n, era).toBeLessThanOrEqual(era === 'late' ? 18 : 13);
    }
  });
});
it('shares no id between nations', () => {
  none(dupes([...ALL_GEAR, ...ALL_BANNERS].map((x) => x.id)));
});
