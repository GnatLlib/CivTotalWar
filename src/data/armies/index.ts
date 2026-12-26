/** Every nation's army: its regiments, equipment and banners. One file each. */

import { CARTHAGE } from './carthage';
import { EGYPT } from './egypt';
import { GAUL } from './gaul';
import type { ArmyBook } from './kit';
import { MACEDON } from './macedon';
import { PERSIA } from './persia';
import { ROME } from './rome';

export type { ArmyBook, Era, TreeLine } from './kit';

export const ARMY_BOOKS: Record<string, ArmyBook> = Object.fromEntries(
  [ROME, CARTHAGE, MACEDON, EGYPT, GAUL, PERSIA].map((b) => [b.civ, b]),
);
