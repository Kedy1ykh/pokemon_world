import type { BattleOutcome } from '../battle/types';
import type {
  FormAbilitySlot,
  FormBaseStats,
  FormKind,
} from '../content/records/forms';
import type { LearnsetEntry } from '../content/records/learnsets';
import type { MoveCategory } from '../content/records/moves';
import type { GenderRatio, GrowthRate } from '../content/records/species';
import type { TypeId } from '../content/records/base-tables';
import type { BattleRules, Nature } from '../content/records/base-tables';
import type { EvolutionOutcome } from '../content/records/evolutions';
import type {
  PokemonGender,
  PokemonInstance,
  PokemonMoveSlot,
  PokemonStatus,
  SaveContentFacts,
} from '../save/records';

/**
 * The species facts progression needs. Content is always injected; rules
 * never read the loader, a save, or the clock.
 */
export interface ProgressionSpeciesFacts {
  readonly id: string;
  readonly name: string;
  readonly growthRate: GrowthRate;
  readonly baseExperience: number;
  readonly baseFriendship: number;
  readonly defaultFormKey: string;
  readonly formKeys: readonly string[];
  readonly genderRatio?: GenderRatio | null;
}

/** One resolved form's stat, type, ability, and learnset facts. */
export interface ProgressionFormFacts {
  readonly key: string;
  readonly speciesId: string;
  /** Display name for the form; the species name for a default form. */
  readonly label: string;
  readonly types: readonly TypeId[];
  readonly baseStats: FormBaseStats;
  readonly abilitySlots: readonly FormAbilitySlot[];
  readonly learnsetEntries: readonly LearnsetEntry[];
  /** Gender-resolved learnsets when the form differs by gender. */
  readonly maleLearnsetEntries?: readonly LearnsetEntry[];
  readonly femaleLearnsetEntries?: readonly LearnsetEntry[];
  readonly kind: FormKind;
  readonly variantFlag: boolean;
  /** The persisted base form when this is a battle-only form. */
  readonly battleBaseFormKey: string | null;
  /**
   * Items that can switch the current form, from the form's design switch
   * rule. Empty, or absent, when the form cannot be switched by an item.
   */
  readonly switchItemIds?: readonly string[];
  /**
   * Items that obtain this form through a form-change action, from the form's
   * design acquisition. Default forms have none because they are not obtained
   * by a form-change action.
   */
  readonly formChangeItemIds?: readonly string[];
}

export interface ProgressionMoveFacts {
  readonly id: string;
  readonly name: string;
  readonly type: TypeId;
  /** Present for production content; absent in minimal synthetic fixtures. */
  readonly category?: MoveCategory;
  readonly basePower?: number | null;
  readonly accuracy?: number | null;
  readonly pp: number;
}

export interface ProgressionContent {
  readonly species: Readonly<Record<string, ProgressionSpeciesFacts>>;
  readonly forms: Readonly<Record<string, ProgressionFormFacts>>;
  readonly natures: Readonly<Record<string, Nature>>;
  readonly moves: Readonly<Record<string, ProgressionMoveFacts>>;
  readonly evolutionOutcomes: readonly EvolutionOutcome[];
  readonly rules: BattleRules;
}

/** Everything the acquisition and progression seams need, injected at once. */
export interface GameContent {
  readonly save: SaveContentFacts;
  readonly progression: ProgressionContent;
}

export type ProgressionLineKind =
  | 'level-up'
  | 'move-learned'
  | 'move-replaced';

/** A progression message the presentation layer shows and logs. */
export interface ProgressionLine {
  readonly kind: ProgressionLineKind;
  readonly message: string;
  readonly instanceId: string;
  readonly level?: number;
  readonly moveId?: string;
  readonly forgottenMoveId?: string;
}

export interface MoveLearnOffer {
  readonly instanceId: string;
  readonly level: number;
  readonly moveId: string;
  /** The known moves at the moment the prompt opens. */
  readonly knownMoves: readonly PokemonMoveSlot[];
  readonly move: ProgressionMoveFacts;
}

export type MoveLearnDecision =
  | {
      readonly instanceId: string;
      readonly level: number;
      readonly moveId: string;
      readonly action: 'learn';
      /** The known move replaced by the new move. */
      readonly forgetMoveId: string;
    }
  | {
      readonly instanceId: string;
      readonly level: number;
      readonly moveId: string;
      readonly action: 'decline';
    };

export interface ExperienceAward {
  readonly instanceId: string;
  readonly amount: number;
}

export interface BattleRewardInput {
  readonly snapshot: import('../save/snapshot').SaveSnapshot;
  readonly outcome: BattleOutcome;
  readonly content: ProgressionContent;
  /**
   * Decisions already made for earlier full-set prompts. Replaying the same
   * input with one more decision continues the pipeline; the result is
   * deterministic and never mutates the input snapshot.
   */
  readonly moveDecisions?: readonly MoveLearnDecision[];
  /** Optional capture target facts when the outcome does not carry the level. */
  readonly captureTarget?: {
    readonly level?: number;
    readonly baseExperience?: number;
  };
}

export interface BattleRewardResult {
  readonly snapshot: import('../save/snapshot').SaveSnapshot;
  readonly lines: readonly ProgressionLine[];
  readonly pendingOffer: MoveLearnOffer | null;
  readonly done: boolean;
  readonly experienceAwards: readonly ExperienceAward[];
  /** Levels gained per instance, keyed by instance id. */
  readonly levelsGained: Readonly<Record<string, number>>;
}

/**
 * An evolution target after the post-battle check. Disabled options are kept
 * for branch lists; a filled unique target is refused before any prompt.
 */
export type EvolutionDisabledReason =
  | 'unique-slot-filled'
  | 'unique-slot-missing'
  | 'form-alternative-taken';

export interface EvolutionOption {
  readonly outcomeId: string;
  readonly targetFormKey: string;
  readonly targetSpeciesId: string;
  readonly targetName: string;
  readonly disabled: boolean;
  readonly disabledReason: EvolutionDisabledReason | null;
}

export interface EvolutionOffer {
  readonly instanceId: string;
  readonly sourceFormKey: string;
  readonly instanceName: string;
  /** Eligible plus disabled branch options, atomically derived. */
  readonly options: readonly EvolutionOption[];
  /** True when at least one option is not disabled. */
  readonly available: boolean;
}

export interface EvolutionBattleFacts {
  /** Per instance id: the member's largest single hit at the settled site. */
  readonly damageTakenByInstance?: Readonly<
    Record<
      string,
      {
        readonly zoneId: string;
        readonly site: string;
        readonly amount: number;
      }
    >
  >;
  /** Per instance id: critical hits that member landed in the settled battle. */
  readonly criticalHitsByInstance?: Readonly<Record<string, number>>;
  readonly defeatedSpeciesCounts?: Readonly<Record<string, number>>;
}

export interface EvolutionContext {
  readonly zoneId?: string | null;
  readonly timePhase?: import('../content/records/quests').TimePhase;
  readonly weatherState?: string;
  readonly battle?: EvolutionBattleFacts;
  /** True only after the whiteout restore has finished. */
  readonly afterWhiteout?: boolean;
  /** Instance ids that gained at least one level in the settled battle. */
  readonly leveledInstanceIds?: readonly string[];
}

export interface EvolutionInstanceResult {
  readonly instance: PokemonInstance;
  readonly previousSpeciesId: string;
  readonly previousFormKey: string;
  readonly targetSpeciesId: string;
  readonly targetFormKey: string;
}

/**
 * A new instance to commit through the one acquisition operation. Missing
 * moves use the canonical level-up moves for the level; missing form uses the
 * species default.
 */
export interface NewPokemonInstance {
  readonly id: string;
  readonly nickname?: string | null;
  readonly speciesId: string;
  readonly formKey?: string;
  readonly level: number;
  readonly abilityId: string;
  readonly nature: string;
  readonly gender: PokemonGender;
  readonly currentHp?: number;
  readonly status?: PokemonStatus;
  readonly moves?: readonly {
    readonly moveId: string;
    readonly currentPp?: number;
  }[];
  readonly heldItemId?: string | null;
}
