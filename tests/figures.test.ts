import { describe, expect, it } from 'vitest';
import type { Look } from '../src/data/looks';
import { UNITS } from '../src/data/units';
import { model, modelOf, type Model } from '../src/gfx/models';

const PLAIN: Look = {
  helmet: 'none',
  shield: 'none',
  weapon: 'sword',
  armour: 'none',
  cloth: 'team',
  legs: 0x6d6250,
};
/** Most vertices of one figure. Regiments of few figures may spend more on each. */
const budget = (l: Look): number =>
  l.engine ? 3000 : l.mount === 'elephant' || l.mount === 'chariot' ? 3400 : l.mount ? 1500 : 1000;

function check(m: Model, most: number): void {
  const { position, aPart, aTeam } = m.geo.attributes,
    p = position.array;
  expect(position.count).toBeGreaterThan(200);
  expect(position.count).toBeLessThanOrEqual(most);
  expect(p.every(Number.isFinite)).toBe(true);
  m.geo.computeBoundingBox();
  const { min, max } = m.geo.boundingBox!;
  expect(min.y).toBeGreaterThan(-0.1);
  expect(max.y).toBeGreaterThan(1.6);
  // Everybody shows whose side they are on, and something moves.
  expect(aTeam.array.some((t) => t === 1)).toBe(true);
  expect(aPart.array.some((x) => x > 0)).toBe(true);
}

describe('soldier figures', () => {
  it('draws every regiment within its budget', () => {
    for (const d of Object.values(UNITS)) check(model(d.id), d.look ? budget(d.look) : 1200);
  });

  // Listed by type, so that a new value in looks.ts has to be added here.
  const all = <K extends string>(o: Record<K, 1>): K[] => Object.keys(o) as K[];
  const looks: Partial<Look>[] = [
    ...all<Look['helmet']>({
      none: 1,
      cap: 1,
      bronze: 1,
      iron: 1,
      kettle: 1,
      crest: 1,
      transverse: 1,
      plume: 1,
      conical: 1,
      corinthian: 1,
      phrygian: 1,
      horned: 1,
      hood: 1,
      turban: 1,
      nemes: 1,
      mask: 1,
      pelt: 1,
    }).map((helmet) => ({ helmet })),
    ...all<Look['shield']>({
      none: 1,
      small: 1,
      round: 1,
      big: 1,
      tower: 1,
      oval: 1,
      pelta: 1,
      hide: 1,
      wicker: 1,
      long: 1,
    }).map((shield) => ({ shield })),
    ...all<Look['weapon']>({
      axe: 1,
      greataxe: 1,
      sword: 1,
      longsword: 1,
      khopesh: 1,
      falx: 1,
      mace: 1,
      club: 1,
      spear: 1,
      pike: 1,
      lance: 1,
      javelin: 1,
      bow: 1,
      crossbow: 1,
      sling: 1,
      staff: 1,
    }).map((weapon) => ({ weapon })),
    ...all<Look['armour']>({ none: 1, linen: 1, mail: 1, scale: 1, cuirass: 1, bands: 1, bare: 1 }).map(
      (armour) => ({ armour }),
    ),
    ...all<NonNullable<Look['mount']>>({ horse: 1, camel: 1, elephant: 1, chariot: 1 }).flatMap((mount) => [
      { mount },
      { mount, barding: 'cloth' as const },
      { mount, barding: 'armour' as const },
    ]),
    ...all<NonNullable<Look['engine']>>({
      catapult: 1,
      ballista: 1,
      scorpion: 1,
      trebuchet: 1,
      firepot: 1,
    }).map((engine) => ({ engine })),
  ];
  it('draws every piece a look can name, each different', () => {
    const seen = new Map<string, string>();
    for (const x of looks) {
      const l = { ...PLAIN, ...x },
        m = modelOf(l),
        shape = m.geo.attributes.position.array.join();
      check(m, budget(l));
      const name = JSON.stringify(x),
        plain = Object.entries(x).every(([k, v]) => PLAIN[k as keyof Look] === v);
      // Some armours share a shape, but never the colours too.
      const key = `${shape}|${m.geo.attributes.color.array.join()}`;
      if (!plain) expect(seen.get(key), name).toBeUndefined();
      if (!plain) seen.set(key, name);
    }
  });
  it('moves each weapon in its own way', () => {
    const style = (x: Partial<Look>): number => modelOf({ ...PLAIN, ...x }).style;
    expect(style({ weapon: 'falx' })).toBe(0);
    expect(style({ weapon: 'pike' })).toBe(1);
    expect(style({ weapon: 'bow', mount: 'horse' })).toBe(2);
    expect(style({ weapon: 'sword', engine: 'ballista' })).toBe(3);
    expect(style({ weapon: 'sling' })).toBe(4);
  });
  it('draws a plain soldier for a regiment it does not know', () => {
    for (const id of ['', 'rome-nobody', 'constructor']) check(model(id), 1000);
  });
});
