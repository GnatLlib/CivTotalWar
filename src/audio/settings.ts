/** Volume settings, kept between visits. */

export interface Volumes {
  effects: number;
  music: number;
}
export type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const EFFECTS_KEY = 'hexarch.volume';
export const MUSIC_KEY = 'hexarch.music';
const DEFAULT = 0.5;

/** Null where there is no browser, or where it blocks storage. */
export function browserStore(): Store | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}
export function clampVolume(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT;
}
function read(store: Store | null, key: string): number | null {
  try {
    const v = store?.getItem(key);
    return v ? clampVolume(Number(v)) : null;
  } catch {
    return null;
  }
}
/** Before music had its own setting one volume covered everything, so someone who muted that stays muted. */
export function loadVolumes(store: Store | null): Volumes {
  const effects = read(store, EFFECTS_KEY) ?? DEFAULT;
  return { effects, music: read(store, MUSIC_KEY) ?? effects };
}
export function saveVolume(store: Store | null, key: string, v: number): void {
  try {
    store?.setItem(key, String(v));
  } catch {
    /* storage full or blocked: the setting lasts for this visit */
  }
}
/** Slider position to gain. Steeper than linear, because hearing is. */
export const loudness = (v: number): number => clampVolume(v) ** 1.5;
