import type {
  RivalBattleRecord,
} from '../content/records/rivals';
import type { EvolutionOutcome } from '../content/records/evolutions';
import type { EvolutionCondition } from '../content/records/evolutions';
import type { ProgressionContent } from '../progression/types';
import { selectFormAbility } from '../progression/evolution';
import { startingMoveIds } from '../save/starter';
import type { PokemonGender } from '../save/records';
import type { RivalStarter } from '../save/sections/starter';
import type { SaveSnapshot } from '../save/snapshot';

/**
 * One combatant of a resolved rival team, in the same shape a gym roster
 * member uses at battle start. Fixed partners keep their authored facts; the
 * rival's rolled starter is derived as the ace.
 */
export interface RivalBattleCombatant {
  readonly speciesId: string;
  readonly formKey: string;
  readonly level: number;
  readonly abilityId: string;
  readonly natureId: string;
  readonly heldItemId?: string;
  /** Present for the rolled starter; fixed partners draw a deterministic gender. */
  readonly gender?: PokemonGender;
  readonly moves: readonly string[];
}

export interface RivalBattleState {
  /** Whether the battle can be started now. */
  readonly available: boolean;
  /** Whether the rival has already been beaten, which disables a rematch. */
  readonly won: boolean;
  /** Whether the accepted badge threshold for this battle is met. */
  readonly badgesMet: boolean;
  /** Whether the starter handoff has committed the rival's starter. */
  readonly starterReady: boolean;
}

/**
 * Resolve one rival battle's state from a save. Rival battles are optional
 * and deferrable: a loss writes nothing and leaves the battle available, a
 * win sets the persistent win flag and disables the battle permanently, and
 * the accepted badge threshold is the only availability gate.
 */
export function rivalBattleState(
  snapshot: Pick<SaveSnapshot, 'flags' | 'rivalStarter' | 'progress'>,
  rival: Pick<RivalBattleRecord, 'winFlag' | 'badgeCount'>,
): RivalBattleState {
  const won = snapshot.flags.includes(rival.winFlag);
  const badgesMet = snapshot.progress.badges.length >= rival.badgeCount;
  const starterReady = snapshot.rivalStarter !== null;
  return {
    available: !won && badgesMet && starterReady,
    won,
    badgesMet,
    starterReady,
  };
}

/**
 * Resolve one rival battle's full team: the fixed partners in authored order
 * followed by the rival's separately rolled starter as the ace.
 */
export function resolveRivalBattleRoster(
  rival: RivalBattleRecord,
  starter: RivalStarter,
  content: ProgressionContent,
): readonly RivalBattleCombatant[] {
  const partners: RivalBattleCombatant[] = rival.partners.map((partner) => ({
    speciesId: partner.speciesId,
    formKey: partner.formKey,
    level: partner.level,
    abilityId: partner.abilityId,
    natureId: partner.natureId,
    ...(partner.heldItemId === undefined
      ? {}
      : { heldItemId: partner.heldItemId }),
    moves: [...partner.moves],
  }));
  return [
    ...partners,
    resolveRivalStarterCombatant(starter, rival.level, content),
  ];
}

/** The intrinsic rolled facts that distinguish one branch of an evolution. */
interface StarterEvolutionState {
  readonly formKey: string;
  readonly abilityId: string;
  readonly gender: RivalStarter['gender'];
  readonly natureId: string;
}

/**
 * Whether an evolution condition can be decided from the rival starter's own
 * facts and the battle level. Conditions that depend on battle context or
 * history (zone, time, weather, party, steps, ...) do not constrain the
 * level-up evolution chosen for a rival's starter; the highest legal stage is
 * taken regardless of where and when the battle happens.
 */
function intrinsicConditionHolds(
  condition: EvolutionCondition,
  state: StarterEvolutionState,
  level: number,
): boolean {
  switch (condition.kind) {
    case 'level':
      return level >= condition.level;
    case 'gender':
      return state.gender === condition.gender;
    case 'nature':
      return condition.natures.includes(state.natureId);
    case 'ability':
      return (state.abilityId === condition.abilityId) === condition.present;
    default:
      return true;
  }
}

function starterEvolutionCandidates(
  state: StarterEvolutionState,
  level: number,
  content: ProgressionContent,
): readonly EvolutionOutcome[] {
  return content.evolutionOutcomes.filter(
    (outcome) =>
      outcome.sourceFormKey === state.formKey &&
      outcome.method === 'level-up' &&
      outcome.conditions.every((condition) =>
        intrinsicConditionHolds(condition, state, level),
      ),
  );
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * The length of the longest legal level-up evolution chain from a form at a
 * level. Used to take the highest stage when several branches are legal.
 */
function evolutionDepth(
  state: StarterEvolutionState,
  level: number,
  content: ProgressionContent,
  visited: ReadonlySet<string>,
): number {
  let deepest = 0;
  for (const outcome of starterEvolutionCandidates(state, level, content)) {
    if (visited.has(outcome.targetFormKey)) continue;
    const target = content.forms[outcome.targetFormKey];
    if (target === undefined) continue;
    const source = content.forms[state.formKey];
    if (source === undefined) continue;
    const next: StarterEvolutionState = {
      ...state,
      formKey: target.key,
      abilityId: selectFormAbility(
        { abilityId: state.abilityId },
        source,
        target,
      ),
    };
    const nextVisited = new Set(visited);
    nextVisited.add(target.key);
    deepest = Math.max(
      deepest,
      1 + evolutionDepth(next, level, content, nextVisited),
    );
  }
  return deepest;
}

/**
 * Resolve the rival's rolled starter at a battle level (#40): the highest
 * level-up evolution legal at that level, the rolled nature, its ability
 * mapped through the evolution line the same way a party member's is, the
 * best four level-up moves at or below the level, and no held item. The
 * starter is level 5 when rolled, so battle 1 uses it unchanged.
 */
export function resolveRivalStarterCombatant(
  starter: RivalStarter,
  level: number,
  content: ProgressionContent,
): RivalBattleCombatant {
  if (!Number.isInteger(level) || level < 1 || level > 100) {
    throw new Error(`Rival battle level must be 1-100, got ${level}.`);
  }
  let state: StarterEvolutionState = {
    formKey: starter.formKey,
    abilityId: starter.abilityId,
    gender: starter.gender,
    natureId: starter.nature,
  };
  const visited = new Set<string>([state.formKey]);
  for (;;) {
    const candidates = starterEvolutionCandidates(state, level, content).filter(
      (outcome) => !visited.has(outcome.targetFormKey),
    );
    if (candidates.length === 0) break;
    const source = content.forms[state.formKey];
    if (source === undefined) {
      throw new Error(`Unknown rival starter form "${state.formKey}".`);
    }
    const scored = candidates.flatMap((outcome) => {
      const target = content.forms[outcome.targetFormKey];
      if (target === undefined) return [];
      const next: StarterEvolutionState = {
        ...state,
        formKey: target.key,
        abilityId: selectFormAbility(
          { abilityId: state.abilityId },
          source,
          target,
        ),
      };
      const nextVisited = new Set(visited);
      nextVisited.add(target.key);
      const species = content.species[target.speciesId];
      return [
        {
          target,
          next,
          depth: evolutionDepth(next, level, content, nextVisited),
          isDefaultForm: species?.defaultFormKey === target.key,
        },
      ];
    });
    if (scored.length === 0) break;
    scored.sort(
      (left, right) =>
        right.depth - left.depth ||
        Number(right.isDefaultForm) - Number(left.isDefaultForm) ||
        compareText(left.target.key, right.target.key),
    );
    const chosen = scored[0]!;
    state = chosen.next;
    visited.add(state.formKey);
  }
  const form = content.forms[state.formKey];
  if (form === undefined) {
    throw new Error(`Unknown rival starter form "${state.formKey}".`);
  }
  const moves = startingMoveIds(form.learnsetEntries, level);
  if (moves.length === 0) {
    throw new Error(
      `Rival starter form "${form.key}" has no level-up moves at level ${level}.`,
    );
  }
  return {
    speciesId: form.speciesId,
    formKey: form.key,
    level,
    abilityId: state.abilityId,
    natureId: state.natureId,
    gender: state.gender,
    moves,
  };
}
