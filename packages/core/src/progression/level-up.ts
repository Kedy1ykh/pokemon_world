import { experienceForLevel } from './exp';
import { computeSaveChecksum } from '../save/checksum';
import { replaceSaveBody } from '../save/mutate';
import type { PokemonInstance } from '../save/records';
import {
  saveSnapshotBodyV1Schema,
  type SaveSnapshotV1,
} from '../save/snapshot';
import { expShareGain, experienceGainForDefeat } from './exp';
import {
  instanceDisplayName,
  movesAtLevel,
  resolveMoveLearn,
} from './moves';
import { applyMaxHpChange, calculateInstanceStats } from './stats';
import type {
  BattleRewardInput,
  BattleRewardResult,
  ExperienceAward,
  MoveLearnDecision,
  MoveLearnOffer,
  ProgressionLine,
} from './types';

function cloneParty(instances: readonly PokemonInstance[]): PokemonInstance[] {
  return instances.map((instance) => ({
    ...instance,
    moves: instance.moves.map((move) => ({ ...move })),
    evolutionCounters: { ...instance.evolutionCounters },
  }));
}

function withParty(
  snapshot: SaveSnapshotV1,
  instances: readonly PokemonInstance[],
): SaveSnapshotV1 {
  const { checksum: _checksum, ...rest } = snapshot;
  const body = saveSnapshotBodyV1Schema.parse({
    ...rest,
    party: { instances: [...instances] },
  });
  return { ...body, checksum: computeSaveChecksum(body) };
}

function computeAwards(
  input: BattleRewardInput,
): {
  readonly awards: ReadonlyMap<string, number>;
  readonly participants: ReadonlySet<string>;
} {
  const { outcome, content } = input;
  const participants = new Set(outcome.playerParticipants);
  const awards = new Map<string, number>();
  const sources: {
    readonly baseExperience: number;
    readonly level: number;
    readonly trainerBattle: boolean;
  }[] = outcome.defeatedOpponents.map((opponent) => ({
    baseExperience: opponent.baseExperience,
    level: opponent.level,
    trainerBattle: outcome.trainerName !== null,
  }));
  if (outcome.capture !== null) {
    const species = content.species[outcome.capture.targetSpeciesId];
    if (species === undefined) {
      throw new Error(
        `Captured species "${outcome.capture.targetSpeciesId}" has no progression facts.`,
      );
    }
    sources.push({
      baseExperience:
        input.captureTarget?.baseExperience ?? species.baseExperience,
      level: input.captureTarget?.level ?? outcome.highestOpponentLevel,
      trainerBattle: false,
    });
  }
  for (const source of sources) {
    const full = experienceGainForDefeat({
      baseExperience: source.baseExperience,
      defeatedLevel: source.level,
      trainerBattle: source.trainerBattle,
    });
    for (const instance of input.snapshot.party.instances) {
      if (instance.currentHp <= 0) continue;
      const gain = expShareGain(full, participants.has(instance.id));
      if (gain > 0) {
        awards.set(instance.id, (awards.get(instance.id) ?? 0) + gain);
      }
    }
  }
  return {
    awards,
    participants,
  };
}

/**
 * Apply one settled battle's rewards: EXP and the always-on Exp. Share split,
 * the +5 battle friendship, then the per-level pipeline in party-slot order
 * with move learning offers. The result is a complete candidate snapshot and
 * the progression lines. It never writes a save; the application commits it,
 * with the battle-end autosave, after any move prompts are resolved.
 *
 * A full move set pauses the pipeline and returns `pendingOffer`; call again
 * with the same snapshot and outcome plus one more decision to continue.
 * Passing decisions for prompts that are never reached is harmless.
 */
export function applyBattleRewards(
  input: BattleRewardInput,
): BattleRewardResult {
  const { content } = input;
  const { awards, participants } = computeAwards(input);
  const prizeMoney =
    input.outcome.kind === 'victory'
      ? Math.max(0, Math.floor(input.outcome.prizeMoney))
      : 0;
  const base =
    prizeMoney > 0
      ? replaceSaveBody(input.snapshot, {
          player: {
            ...input.snapshot.player,
            money: input.snapshot.player.money + prizeMoney,
          },
        })
      : input.snapshot;
  const instances = cloneParty(base.party.instances);
  const decisions = input.moveDecisions ?? [];
  const lines: ProgressionLine[] = [];
  const levelsGained: Record<string, number> = {};

  const decisionFor = (
    instanceId: string,
    level: number,
    moveId: string,
  ): MoveLearnDecision | undefined =>
    decisions.find(
      (decision) =>
        decision.instanceId === instanceId &&
        decision.level === level &&
        decision.moveId === moveId,
    );
  const alreadyDeclined = (
    instanceId: string,
    moveId: string,
    level: number,
  ): boolean =>
    decisions.some(
      (decision) =>
        decision.instanceId === instanceId &&
        decision.moveId === moveId &&
        decision.action === 'decline' &&
        decision.level <= level,
    );

  for (let index = 0; index < instances.length; index += 1) {
    let current = instances[index]!;
    const award = awards.get(current.id) ?? 0;
    if (participants.has(current.id) && current.currentHp > 0) {
      current.friendship = Math.min(255, current.friendship + 5);
    }
    if (award <= 0) continue;
    const species = content.species[current.speciesId];
    if (species === undefined) {
      throw new Error(`Unknown species "${current.speciesId}".`);
    }
    const growthRate = species.growthRate;
    const beforeLevel = current.level;
    const totalExperience = current.experience + award;
    const capExperience = experienceForLevel(growthRate, 100);
    const storedTotal = Math.min(totalExperience, capExperience);
    let targetLevel = beforeLevel;
    while (
      targetLevel < 100 &&
      totalExperience >= experienceForLevel(growthRate, targetLevel + 1)
    ) {
      targetLevel += 1;
    }
    if (targetLevel === beforeLevel) {
      current.experience = storedTotal;
      instances[index] = current;
      continue;
    }
    for (let level = beforeLevel + 1; level <= targetLevel; level += 1) {
      const oldMaxHp = calculateInstanceStats(current, content).maxHp;
      current.level = level;
      current.experience = storedTotal;
      const newMaxHp = calculateInstanceStats(current, content).maxHp;
      current.currentHp = applyMaxHpChange(
        current.currentHp,
        oldMaxHp,
        newMaxHp,
      );
      current.friendship = Math.min(255, current.friendship + 10);
      levelsGained[current.id] = (levelsGained[current.id] ?? 0) + 1;
      lines.push({
        kind: 'level-up',
        message: `${instanceDisplayName(current, content)} grew to Lv. ${level}!`,
        instanceId: current.id,
        level,
      });
      for (const moveId of movesAtLevel(content, current, level)) {
        if (current.moves.some((slot) => slot.moveId === moveId)) continue;
        const decision = decisionFor(current.id, level, moveId);
        if (decision?.action === 'decline') continue;
        // A declined move is never offered again automatically.
        if (alreadyDeclined(current.id, moveId, level)) continue;
        if (current.moves.length < 4) {
          const resolution = resolveMoveLearn(
            current,
            moveId,
            { kind: 'learn' },
            content,
          );
          if (!resolution.ok) {
            throw new Error(
              `Unable to auto-learn "${moveId}" for "${current.id}": ${resolution.reason}.`,
            );
          }
          current = resolution.instance;
          instances[index] = current;
          if (resolution.line !== null) lines.push(resolution.line);
          continue;
        }
        if (decision === undefined) {
          const move = content.moves[moveId]!;
          const pendingOffer: MoveLearnOffer = {
            instanceId: current.id,
            level,
            moveId,
            knownMoves: current.moves.map((slot) => ({ ...slot })),
            move,
          };
          instances[index] = current;
          return {
            snapshot: withParty(base, instances),
            lines,
            pendingOffer,
            done: false,
            experienceAwards: awardsForParty(input, awards),
            levelsGained,
          };
        }
        const resolution = resolveMoveLearn(
          current,
          moveId,
          { kind: 'learn', forgetMoveId: decision.forgetMoveId },
          content,
        );
        if (!resolution.ok) {
          throw new Error(
            `Invalid move-learn decision for "${current.id}" at level ${level}: ${resolution.reason}.`,
          );
        }
        current = resolution.instance;
        instances[index] = current;
        if (resolution.line !== null) lines.push(resolution.line);
      }
    }
  }

  return {
    snapshot: withParty(base, instances),
    lines,
    pendingOffer: null,
    done: true,
    experienceAwards: awardsForParty(input, awards),
    levelsGained,
  };
}

function awardsForParty(
  input: BattleRewardInput,
  awards: ReadonlyMap<string, number>,
): readonly ExperienceAward[] {
  return input.snapshot.party.instances.flatMap((instance) => {
    const amount = awards.get(instance.id) ?? 0;
    return amount > 0 ? [{ instanceId: instance.id, amount }] : [];
  });
}
