export {
  commitAcquisition,
  commitEvolution,
  acquisitionTrigger,
  type AcquisitionCommitFailure,
  type AcquisitionCommitResult,
  type EvolutionAcquisitionRequest,
  type GameplayAcquisitionResult,
} from './acquisition';
export {
  createBattleRewardSession,
  type BattleEndResult,
  type BattleRewardSession,
  type BattleRewardSessionOptions,
  type BattleRewardSessionState,
} from './battle-end';
export {
  consumeUsedBagItem,
  type BattleItemConsumeFailure,
  type BattleItemConsumeResult,
} from './battle-items';
export {
  consumeThrownBall,
  markObservedSpecies,
  type CaptureMutationFailure,
  type CaptureMutationResult,
} from './capture';
export { loadGameplayContent } from './content';
export {
  currentEvolutionContext,
  evolutionBattleFacts,
} from './evolution-context';
export type { GameplaySaveHost } from './host';
export { acquireUniqueInSnapshot } from './unique-acquire';
export { resolveActiveUniqueSpawns } from './unique-spawns';
