import type { BattleOutcome, BattleSetup } from '../../battle/types';
import type { Army, Faction, GameState } from '../types';
import type { CampaignView } from '../view';

/** What the campaign asks of the program around it. */
export interface CampaignHost {
  battle(setup: BattleSetup): Promise<BattleOutcome>;
  quit(): void;
  restart(s: GameState): void;
  help(): void;
}

export type Sel = { kind: 'army' | 'city' | 'tile'; id: number } | null;

/**
 * What a panel or dialog may use. CampaignScreen implements it. A new panel is a new file in this
 * folder that takes a CampaignUi, so panels never need to touch each other or the screen's internals.
 */
export interface CampaignUi {
  readonly s: GameState;
  readonly me: Faction;
  readonly view: CampaignView;
  readonly host: CampaignHost;
  /** The panel on the right, filled by whatever is selected. */
  readonly side: HTMLElement;
  /** Regiment ids picked in the army panel. */
  readonly picked: Set<number>;
  /** True while a move, battle or rival turn is playing out; ignore input until it ends. */
  readonly busy: boolean;
  /** True once somebody has won. */
  readonly over: boolean;
  /** City panel tab. */
  tab: 'unit' | 'building';
  /** Whether the city panel lists regiments that a stronger one has replaced. */
  showOlder: boolean;
  adviceOff: boolean;
  select(sel: Sel, focus?: boolean): void;
  /** Redraw every panel from the state. Call after changing it. */
  refresh(): void;
  /** Redraw only the side panel. */
  renderSide(): void;
  /** The player's armies still waiting for orders. */
  idle(): Army[];
  /** Select the next idle army. */
  next(): void;
  toast(text: string): void;
}
