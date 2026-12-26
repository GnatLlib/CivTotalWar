export type TerrainId = 'ocean' | 'coast' | 'grass' | 'plains' | 'desert' | 'tundra' | 'snow';
export type ResourceId = 'wheat' | 'cattle' | 'deer' | 'fish' | 'horses' | 'iron' | 'gold' | 'stone' | 'wine';
export interface Yields {
  food: number;
  prod: number;
  gold: number;
}

export interface TerrainDef {
  name: string;
  color: number;
  y: Yields;
  /** Water only: the technology that lets ships cross it. */
  sail?: string;
}

export const TERRAIN: Record<TerrainId, TerrainDef> = {
  ocean: { name: 'Ocean', color: 0x24506b, y: { food: 1, prod: 0, gold: 0 }, sail: 'mathematics' },
  coast: { name: 'Coast', color: 0xcdbb86, y: { food: 1, prod: 0, gold: 1 }, sail: 'pottery' },
  grass: { name: 'Grassland', color: 0x6d9440, y: { food: 2, prod: 0, gold: 0 } },
  plains: { name: 'Plains', color: 0xb3a552, y: { food: 1, prod: 1, gold: 0 } },
  desert: { name: 'Desert', color: 0xdcc184, y: { food: 0, prod: 0, gold: 1 } },
  tundra: { name: 'Tundra', color: 0x8d9478, y: { food: 1, prod: 0, gold: 0 } },
  snow: { name: 'Snow', color: 0xe6eaec, y: { food: 0, prod: 0, gold: 0 } },
};

export const RESOURCE: Record<ResourceId, { name: string; y: Partial<Yields>; color: string }> = {
  wheat: { name: 'Wheat', y: { food: 1 }, color: '#e2b93b' },
  cattle: { name: 'Cattle', y: { food: 1 }, color: '#a8683a' },
  deer: { name: 'Deer', y: { food: 1 }, color: '#9b7b4c' },
  fish: { name: 'Fish', y: { food: 2 }, color: '#5aa3c4' },
  horses: { name: 'Horses', y: { prod: 1 }, color: '#7d5a3c' },
  iron: { name: 'Iron', y: { prod: 1 }, color: '#74808c' },
  gold: { name: 'Gold ore', y: { gold: 3 }, color: '#f0c419' },
  stone: { name: 'Stone', y: { prod: 1 }, color: '#a5a199' },
  wine: { name: 'Wine', y: { gold: 2 }, color: '#8b2f56' },
};

export type ImprovementId = 'farm' | 'mine' | 'pasture' | 'camp' | 'lumber' | 'quarry' | 'vineyard' | 'boats';
export const IMPROVEMENT: Record<ImprovementId, { name: string; tech: string; y: Partial<Yields> }> = {
  farm: { name: 'Farm', tech: 'farming', y: { food: 1 } },
  mine: { name: 'Mine', tech: 'bronze', y: { prod: 1 } },
  pasture: { name: 'Pasture', tech: 'husbandry', y: { food: 1, prod: 1 } },
  camp: { name: 'Hunting Camp', tech: 'archery', y: { food: 1, gold: 1 } },
  lumber: { name: 'Lumber Mill', tech: 'mathematics', y: { prod: 1 } },
  quarry: { name: 'Quarry', tech: 'masonry', y: { prod: 2 } },
  vineyard: { name: 'Vineyard', tech: 'pottery', y: { gold: 2 } },
  boats: { name: 'Fishing Boats', tech: 'farming', y: { food: 1, gold: 1 } },
};
