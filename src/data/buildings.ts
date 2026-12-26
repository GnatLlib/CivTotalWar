export interface BuildingDef {
  id: string;
  name: string;
  cost: number;
  upkeep: number;
  tech: string | null;
  food?: number;
  prod?: number;
  gold?: number;
  sci?: number;
  culture?: number;
  prodPct?: number;
  goldPct?: number;
  sciPct?: number;
  desc: string;
  needsCoast?: boolean;
}

export const BUILDINGS: BuildingDef[] = [
  {
    id: 'monument',
    name: 'Monument',
    cost: 28,
    upkeep: 0,
    tech: null,
    culture: 2,
    desc: '+2 culture, which expands borders',
  },
  { id: 'granary', name: 'Granary', cost: 40, upkeep: 1, tech: 'pottery', food: 3, desc: '+3 food' },
  {
    id: 'library',
    name: 'Library',
    cost: 55,
    upkeep: 1,
    tech: 'writing',
    sci: 2,
    sciPct: 25,
    desc: '+2 science, +25% science',
  },
  {
    id: 'walls',
    name: 'City Walls',
    cost: 60,
    upkeep: 0,
    tech: 'masonry',
    desc: 'Attackers must breach walls and gates; larger watch',
  },
  {
    id: 'stables',
    name: 'Stables',
    cost: 50,
    upkeep: 1,
    tech: 'riding',
    desc: 'Cavalry cost 20% less and gain experience',
  },
  {
    id: 'barracks',
    name: 'Barracks',
    cost: 65,
    upkeep: 1,
    tech: 'drill',
    desc: 'Foot regiments cost 15% less and gain experience',
  },
  {
    id: 'temple',
    name: 'Temple',
    cost: 70,
    upkeep: 1,
    tech: 'philosophy',
    culture: 3,
    gold: 1,
    desc: '+3 culture, +1 gold, halves unrest',
  },
  {
    id: 'market',
    name: 'Market',
    cost: 70,
    upkeep: 0,
    tech: 'currency',
    gold: 3,
    goldPct: 25,
    desc: '+3 gold, +25% gold',
  },
  { id: 'aqueduct', name: 'Aqueduct', cost: 100, upkeep: 1, tech: 'engineering', food: 5, desc: '+5 food' },
  {
    id: 'workshop',
    name: 'Workshop',
    cost: 100,
    upkeep: 1,
    tech: 'engineering',
    prod: 2,
    prodPct: 25,
    desc: '+2 production, +25% production',
  },
  {
    id: 'university',
    name: 'University',
    cost: 130,
    upkeep: 2,
    tech: 'education',
    sci: 4,
    sciPct: 40,
    desc: '+4 science, +40% science',
  },
  {
    id: 'guildhall',
    name: 'Guildhall',
    cost: 150,
    upkeep: 0,
    tech: 'guilds',
    gold: 3,
    prodPct: 20,
    goldPct: 20,
    desc: '+3 gold, +20% gold and production',
  },
  {
    id: 'bank',
    name: 'Bank',
    cost: 150,
    upkeep: 0,
    tech: 'banking',
    gold: 4,
    goldPct: 40,
    desc: '+4 gold, +40% gold',
  },
];
export const BUILDING: Record<string, BuildingDef> = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));
