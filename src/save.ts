import { SAVE_VERSION } from './campaign/newgame';
import type { GameState } from './campaign/types';

export type Slot = 'auto' | 'manual';
const key = (s: Slot): string => `hexarch.save.${s}`;

export function save(slot: Slot, s: GameState): boolean {
  try {
    localStorage.setItem(key(slot), JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}
export function load(slot: Slot): GameState | null {
  try {
    const s = JSON.parse(localStorage.getItem(key(slot)) ?? 'null') as GameState | null;
    return s && s.version === SAVE_VERSION ? s : null;
  } catch {
    return null;
  }
}
/** A finished campaign should not be offered under Continue. */
export function clearSave(slot: Slot): void {
  try {
    localStorage.removeItem(key(slot));
  } catch {
    /* storage blocked: nothing was saved either */
  }
}
