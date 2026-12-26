import { computeSaveChecksum } from '../save/checksum';
import {
  saveSnapshotBodyV2Schema,
  type SaveSnapshot,
} from '../save/snapshot';
import type { BattleState } from '../battle/types';

/**
 * Carry the settled battle's player-side state back into the save: HP,
 * status, move PP, and held items (including a consumed held item). Species,
 * form, level, and experience are not changed here; level-up writes those.
 * Battle-only forms are derived and never persisted.
 */
export function syncBattlePartyToSnapshot(
  snapshot: SaveSnapshot,
  battleState: BattleState,
): SaveSnapshot {
  const combatants = new Map(
    battleState.player.party.map((combatant) => [
      combatant.instanceId,
      combatant,
    ]),
  );
  const instances = snapshot.party.instances.map((instance) => {
    const combatant = combatants.get(instance.id);
    if (combatant === undefined) return instance;
    const battleMoves = new Map(
      combatant.moves.map((move) => [move.moveId, move] as const),
    );
    return {
      ...instance,
      currentHp: combatant.fainted
        ? 0
        : Math.max(0, Math.min(combatant.hp, combatant.maxHp)),
      status: combatant.fainted ? ('none' as const) : (combatant.status ?? 'none'),
      moves: instance.moves.map((slot) => {
        const battleMove = battleMoves.get(slot.moveId);
        return battleMove === undefined
          ? { ...slot }
          : { ...slot, currentPp: Math.max(0, battleMove.pp) };
      }),
      heldItemId: combatant.heldItemId,
      evolutionCounters: {
        ...instance.evolutionCounters,
        recoilDamage:
          instance.evolutionCounters.recoilDamage +
          (combatant.recoilDamageTaken ?? 0),
      },
    };
  });
  const { checksum: _checksum, ...rest } = snapshot;
  const body = saveSnapshotBodyV2Schema.parse({
    ...rest,
    party: { instances },
  });
  return { ...body, checksum: computeSaveChecksum(body) };
}
