export interface TechDef {
  id: string;
  name: string;
  tier: number;
  row: number;
  cost: number;
  req: string[];
  /** What it does for every nation. Its regiments and equipment differ: see `unlocks` in rosters.ts. */
  effect: string;
}

const t = (
  id: string,
  name: string,
  tier: number,
  row: number,
  cost: number,
  req: string[],
  effect: string,
): TechDef => ({ id, name, tier, row, cost, req, effect });

export const TECHS: TechDef[] = [
  t('farming', 'Farming', 0, 2, 0, [], 'Farms and fishing boats'),
  t('bronze', 'Bronze Working', 1, 0, 25, ['farming'], 'Mines on hills'),
  t('archery', 'Archery', 1, 1, 25, ['farming'], 'Hunting camps'),
  t('pottery', 'Pottery', 1, 2, 25, ['farming'], 'Granary; vineyards; ships on coasts'),
  t('husbandry', 'Husbandry', 1, 3, 25, ['farming'], 'Pastures for cattle and horses'),
  t('iron', 'Iron Working', 2, 0, 80, ['bronze'], '+1 from mines'),
  t('masonry', 'Masonry', 2, 1, 70, ['bronze', 'archery'], 'City walls; quarries'),
  t('writing', 'Writing', 2, 2, 70, ['pottery'], 'Library'),
  t('riding', 'Horseback Riding', 2, 3, 80, ['husbandry'], 'Stables'),
  t('drill', 'Drill', 3, 0, 215, ['iron'], 'Barracks'),
  t('mathematics', 'Mathematics', 3, 1, 225, ['masonry', 'writing'], 'Lumber mills; ships on oceans'),
  t('philosophy', 'Philosophy', 3, 2, 215, ['writing'], 'Temple; +2 science in every city'),
  t('currency', 'Currency', 3, 3, 200, ['writing', 'riding'], 'Market; richer trade pacts'),
  t('steel', 'Steel', 4, 0, 485, ['drill'], '+10% regiment armour'),
  t('engineering', 'Engineering', 4, 1, 450, ['mathematics', 'drill'], 'Aqueduct; workshop'),
  t('education', 'Education', 4, 2, 485, ['philosophy', 'mathematics'], 'University'),
  t('stirrups', 'Stirrups', 4, 3, 470, ['currency'], 'Saddles for the heaviest cavalry'),
  t(
    'machinery',
    'Machinery',
    5,
    0,
    850,
    ['steel', 'engineering'],
    'The strongest engines and missile weapons',
  ),
  t('guilds', 'Guilds', 5, 1, 805, ['engineering', 'education'], 'Guildhall; +1 from every improvement'),
  t('banking', 'Banking', 5, 3, 805, ['education', 'stirrups'], 'Bank; regiments cost 25% less to maintain'),
  t(
    'enlightenment',
    'Enlightenment',
    6,
    2,
    2880,
    ['machinery', 'guilds', 'banking'],
    'Wins the game by scholarship',
  ),
];
export const TECH: Record<string, TechDef> = Object.fromEntries(TECHS.map((x) => [x.id, x]));
