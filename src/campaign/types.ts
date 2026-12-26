import type { ImprovementId, ResourceId, TerrainId } from '../data/terrain';

export interface Tile {
  t: TerrainId;
  hill: boolean;
  mountain: boolean;
  forest: boolean;
  res: ResourceId | null;
  imp: ImprovementId | null;
  /** Turns until the improvement is finished. */
  impTurns: number;
  /** Owning city id, or 0. */
  owner: number;
  ruin: boolean;
  camp: boolean;
}
export interface Regiment {
  id: number;
  type: string;
  men: number;
  xp: number;
  /** Ids from the tables in `data/gear.ts`. Absent without any, and in campaigns saved before there was any. */
  equipment?: string[];
  banner?: string;
}
export interface General {
  name: string;
  level: number;
  xp: number;
}
export type ArmyKind = 'army' | 'settler' | 'scout';
export interface Army {
  id: number;
  owner: number;
  tile: number;
  kind: ArmyKind;
  mp: number;
  regs: Regiment[];
  general: General;
  /** Remaining tiles of a multi-turn march. */
  path: number[];
  resting: boolean;
}
export interface QueueItem {
  kind: 'unit' | 'building';
  id: string;
}
export type Focus = 'balanced' | 'food' | 'prod' | 'gold';
export interface City {
  id: number;
  name: string;
  owner: number;
  /** Faction whose original capital this is, or -1. */
  capitalOf: number;
  palace: boolean;
  tile: number;
  pop: number;
  food: number;
  prod: number;
  culture: number;
  queue: QueueItem[];
  buildings: string[];
  focus: Focus;
  /** Strength of the town watch, 0..1. */
  guard: number;
  unrest: number;
}
export interface Relation {
  war: boolean;
  since: number;
  opinion: number;
  trade: boolean;
  /** Turn the player last turned down peace. */ refused?: number;
}
export interface Faction {
  id: number;
  civ: string;
  human: boolean;
  alive: boolean;
  gold: number;
  techs: string[];
  research: string | null;
  progress: Record<string, number>;
  cityNames: number;
  autoImprove: boolean;
}
export type LogKind = 'info' | 'good' | 'bad' | 'war';
export interface LogEntry {
  turn: number;
  text: string;
  tile: number;
  kind: LogKind;
}
export type Difficulty = 'easy' | 'normal' | 'hard';
export interface GameState {
  version: number;
  seed: number;
  rng: number;
  turn: number;
  maxTurns: number;
  difficulty: Difficulty;
  w: number;
  h: number;
  tiles: Tile[];
  factions: Faction[];
  /** Index of the raider faction (always last). */
  raiders: number;
  rel: Record<string, Relation>;
  cities: City[];
  armies: Army[];
  nextId: number;
  explored: number[];
  /** Nations the player has met. */
  met?: number[];
  log: LogEntry[];
  winner: { faction: number; how: 'conquest' | 'scholarship' | 'score' } | null;
}
export interface Encounter {
  attacker: number;
  tile: number;
  /** Defending army id, or 0. */
  defender: number;
  /** Defending city id, or 0. */
  city: number;
}
export interface MoveResult {
  steps: number[];
  encounter: Encounter | null;
  merged: boolean;
  note?: string;
}
export interface NewGame {
  civ: string;
  rivals: number;
  size: 'small' | 'standard' | 'large';
  difficulty: Difficulty;
  seed: number;
}
