import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  advanceQuests,
  applyQuestEffects,
  conditionFactsFromSave,
  questSchema,
  replaceSaveBody,
  runQuestHandler,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  repoRoot,
  runCli,
} from './support/content-fixtures';
import { gameSnapshot } from './support/game-content';

afterEach(cleanupTempDirs);

const TYPE_NULL = 'legendary.type-null';
const SILVALLY = 'legendary.silvally';
const KOKO = 'legendary.tapu-koko';
const LELE = 'legendary.tapu-lele';

function loadQuest(fileName: string) {
  const parsed = questSchema.parse(
    JSON.parse(
      readFileSync(
        path.join(repoRoot, `content/quests/quests/${fileName}`),
        'utf8',
      ),
    ),
  );
  if (parsed.kind !== 'legendary-mythical') {
    throw new Error(`${fileName} must be a Legendary/Mythical quest.`);
  }
  return parsed;
}

const typeNull = loadQuest('legendary.type-null.json');
const silvally = loadQuest('legendary.silvally.json');
const koko = loadQuest('legendary.tapu-koko.json');
const lele = loadQuest('legendary.tapu-lele.json');
const quests = [typeNull, silvally, koko, lele] as const;

const flagRegistry = JSON.parse(
  readFileSync(path.join(repoRoot, 'content/quests/flags.json'), 'utf8'),
) as {
  flags: {
    id: string;
    owner: string;
    initial: boolean;
    group?: string;
  }[];
};
const flagById = new Map(flagRegistry.flags.map((flag) => [flag.id, flag]));

function collectFlagIds(value: unknown): string[] {
  const out: string[] = [];
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (node === null || typeof node !== 'object') return;
    for (const [key, child] of Object.entries(node)) {
      if (key === 'flag' && typeof child === 'string') {
        out.push(child);
      } else if (
        key === 'flags' &&
        Array.isArray(child) &&
        child.every((item) => typeof item === 'string')
      ) {
        out.push(...(child as string[]));
      } else {
        visit(child);
      }
    }
  };
  visit(value);
  return out;
}

interface TrialStepCase {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface TrialCase {
  readonly handlerId: string;
  readonly questId: string;
  readonly steps: readonly TrialStepCase[];
}

const TRIALS: readonly TrialCase[] = [
  {
    handlerId: 'legendary.type-null.suppression-array',
    questId: TYPE_NULL,
    steps: [
      {
        interactionId: 'type-null-signal-post-first',
        heldFlag: 'legendary.type-null.signal-first-held',
        resetFlag: 'legendary.type-null.signal-first-unheld',
      },
      {
        interactionId: 'type-null-signal-post-second',
        heldFlag: 'legendary.type-null.signal-second-held',
        resetFlag: 'legendary.type-null.signal-second-unheld',
      },
      {
        interactionId: 'type-null-signal-post-third',
        heldFlag: 'legendary.type-null.signal-third-held',
        resetFlag: 'legendary.type-null.signal-third-unheld',
      },
      {
        interactionId: 'type-null-array-first',
        heldFlag: 'legendary.type-null.key-first-held',
        resetFlag: 'legendary.type-null.key-first-unheld',
      },
      {
        interactionId: 'type-null-array-second',
        heldFlag: 'legendary.type-null.key-second-held',
        resetFlag: 'legendary.type-null.key-second-unheld',
      },
      {
        interactionId: 'type-null-array-third',
        heldFlag: 'legendary.type-null.key-third-held',
        resetFlag: 'legendary.type-null.key-third-unheld',
      },
    ],
  },
  {
    handlerId: 'legendary.silvally.memory-cradle',
    questId: SILVALLY,
    steps: [
      {
        interactionId: 'silvally-cradle-first',
        heldFlag: 'legendary.silvally.sign-first-held',
        resetFlag: 'legendary.silvally.sign-first-unheld',
      },
      {
        interactionId: 'silvally-cradle-second',
        heldFlag: 'legendary.silvally.sign-second-held',
        resetFlag: 'legendary.silvally.sign-second-unheld',
      },
      {
        interactionId: 'silvally-cradle-third',
        heldFlag: 'legendary.silvally.sign-third-held',
        resetFlag: 'legendary.silvally.sign-third-unheld',
      },
      {
        interactionId: 'silvally-memory-cradle-first',
        heldFlag: 'legendary.silvally.crest-first-held',
        resetFlag: 'legendary.silvally.crest-first-unheld',
      },
      {
        interactionId: 'silvally-memory-cradle-second',
        heldFlag: 'legendary.silvally.crest-second-held',
        resetFlag: 'legendary.silvally.crest-second-unheld',
      },
      {
        interactionId: 'silvally-memory-cradle-third',
        heldFlag: 'legendary.silvally.crest-third-held',
        resetFlag: 'legendary.silvally.crest-third-unheld',
      },
    ],
  },
  {
    handlerId: 'legendary.tapu-koko.storm-duel',
    questId: KOKO,
    steps: [
      {
        interactionId: 'tapu-koko-hold-first',
        heldFlag: 'legendary.tapu-koko.tide-mark-first-held',
        resetFlag: 'legendary.tapu-koko.tide-mark-first-unheld',
      },
      {
        interactionId: 'tapu-koko-hold-second',
        heldFlag: 'legendary.tapu-koko.tide-mark-second-held',
        resetFlag: 'legendary.tapu-koko.tide-mark-second-unheld',
      },
      {
        interactionId: 'tapu-koko-hold-third',
        heldFlag: 'legendary.tapu-koko.tide-mark-third-held',
        resetFlag: 'legendary.tapu-koko.tide-mark-third-unheld',
      },
      {
        interactionId: 'tapu-koko-seat-first',
        heldFlag: 'legendary.tapu-koko.rod-first-held',
        resetFlag: 'legendary.tapu-koko.rod-first-unheld',
      },
      {
        interactionId: 'tapu-koko-seat-second',
        heldFlag: 'legendary.tapu-koko.rod-second-held',
        resetFlag: 'legendary.tapu-koko.rod-second-unheld',
      },
      {
        interactionId: 'tapu-koko-seat-third',
        heldFlag: 'legendary.tapu-koko.rod-third-held',
        resetFlag: 'legendary.tapu-koko.rod-third-unheld',
      },
      {
        interactionId: 'tapu-koko-parry-first',
        heldFlag: 'legendary.tapu-koko.parry-first-held',
        resetFlag: 'legendary.tapu-koko.parry-first-unheld',
      },
      {
        interactionId: 'tapu-koko-parry-second',
        heldFlag: 'legendary.tapu-koko.parry-second-held',
        resetFlag: 'legendary.tapu-koko.parry-second-unheld',
      },
      {
        interactionId: 'tapu-koko-parry-third',
        heldFlag: 'legendary.tapu-koko.parry-third-held',
        resetFlag: 'legendary.tapu-koko.parry-third-unheld',
      },
    ],
  },
  {
    handlerId: 'legendary.tapu-lele.life-mending',
    questId: LELE,
    steps: [
      {
        interactionId: 'tapu-lele-pool-first',
        heldFlag: 'legendary.tapu-lele.cutting-first-held',
        resetFlag: 'legendary.tapu-lele.cutting-first-unheld',
      },
      {
        interactionId: 'tapu-lele-pool-second',
        heldFlag: 'legendary.tapu-lele.cutting-second-held',
        resetFlag: 'legendary.tapu-lele.cutting-second-unheld',
      },
      {
        interactionId: 'tapu-lele-pool-third',
        heldFlag: 'legendary.tapu-lele.cutting-third-held',
        resetFlag: 'legendary.tapu-lele.cutting-third-unheld',
      },
      {
        interactionId: 'tapu-lele-graft-first',
        heldFlag: 'legendary.tapu-lele.graft-first-held',
        resetFlag: 'legendary.tapu-lele.graft-first-unheld',
      },
      {
        interactionId: 'tapu-lele-graft-second',
        heldFlag: 'legendary.tapu-lele.graft-second-held',
        resetFlag: 'legendary.tapu-lele.graft-second-unheld',
      },
      {
        interactionId: 'tapu-lele-graft-third',
        heldFlag: 'legendary.tapu-lele.graft-third-held',
        resetFlag: 'legendary.tapu-lele.graft-third-unheld',
      },
      {
        interactionId: 'tapu-lele-outlet-first',
        heldFlag: 'legendary.tapu-lele.outlet-first-held',
        resetFlag: 'legendary.tapu-lele.outlet-first-unheld',
      },
      {
        interactionId: 'tapu-lele-outlet-second',
        heldFlag: 'legendary.tapu-lele.outlet-second-held',
        resetFlag: 'legendary.tapu-lele.outlet-second-unheld',
      },
      {
        interactionId: 'tapu-lele-outlet-third',
        heldFlag: 'legendary.tapu-lele.outlet-third-held',
        resetFlag: 'legendary.tapu-lele.outlet-third-unheld',
      },
    ],
  },
];

const STEP_FLAGS = TRIALS.flatMap((trial) =>
  trial.steps.flatMap((step) => [step.heldFlag, step.resetFlag]),
);

function trialResult(
  handlerId: string,
  ownerQuestId: string,
  flags: readonly string[],
  interactionId: string,
) {
  const snapshot = gameSnapshot({ flags });
  return runQuestHandler(
    {
      handlerId,
      ownerQuestId,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId,
    },
    PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
    PRODUCTION_QUEST_HANDLER_REGISTRY,
  );
}

function withFlags(
  snapshot: SaveSnapshot,
  added: readonly string[],
): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    flags: [...new Set([...snapshot.flags, ...added])],
  });
}

function withUniqueSlot(
  snapshot: SaveSnapshot,
  speciesId: string,
  state: 'acquired' | 'unacquired',
): SaveSnapshot {
  const slots = snapshot.uniqueSlots.some(
    (slot) => slot.speciesId === speciesId,
  )
    ? snapshot.uniqueSlots
    : [...snapshot.uniqueSlots, { speciesId, state: 'unacquired' as const }];
  return replaceSaveBody(snapshot, {
    uniqueSlots: slots.map((slot) =>
      slot.speciesId === speciesId
        ? state === 'acquired'
          ? {
              speciesId,
              state: 'acquired' as const,
              ownerInstanceId: `${speciesId}-owner`,
            }
          : { speciesId, state: 'unacquired' as const }
        : slot,
    ),
  });
}

const LEAD_WORLD_FLAGS = {
  [TYPE_NULL]: [
    'world.type-null.rail-warden-heard',
    'world.type-null.lab-car-read',
    'world.type-null.override-mark-one-read',
    'world.type-null.override-mark-two-read',
    'world.type-null.override-mark-three-read',
    'world.type-null.stasis-lamp-read',
  ],
  [SILVALLY]: [
    'world.silvally.beast-watcher-heard',
    'world.silvally.plaque-one-read',
    'world.silvally.plaque-two-read',
    'world.silvally.plaque-three-read',
    'world.silvally.cradle-dim-read',
  ],
  [KOKO]: [
    'world.tapu-koko.storm-watch-fisher-heard',
    'world.tapu-koko.plinth-read',
    'world.tapu-koko.trial-post-one-read',
    'world.tapu-koko.trial-post-two-read',
    'world.tapu-koko.trial-post-three-read',
  ],
  [LELE]: [
    'world.tapu-lele.spring-keeper-heard',
    'world.tapu-lele.spring-read',
    'world.tapu-lele.torn-stem-one-read',
    'world.tapu-lele.torn-stem-two-read',
    'world.tapu-lele.torn-stem-three-read',
  ],
} as const;

describe('Gen VII-A authored Legendary/Mythical content', () => {
  it('authors Type: Null as four ordered beats with the Suppression Array signature', () => {
    expect(typeNull).toMatchObject({
      id: TYPE_NULL,
      kind: 'legendary-mythical',
      speciesId: 'type-null',
      title: 'The Suppression Array',
      uniqueEncounter: {
        speciesId: 'type-null',
        site: { lairId: 'dead-line-lair' },
        level: 22,
        acquisition: 'capture',
      },
    });
    expect(typeNull.journal.lead).toContain('rail-warden');
    expect(typeNull.journal.lead).toContain('override marks');
    expect(typeNull.leads).toMatchObject([
      { kind: 'social', source: { interactionId: 'hollis-talk' } },
      { kind: 'environmental', source: { interactionId: 'type-null-lab-car' } },
    ]);
    expect(typeNull.beats.map((beat) => [beat.id, beat.role])).toEqual([
      ['sealed-lab-car', 'lead'],
      ['three-override-marks', 'trial'],
      ['suppression-array', 'trial'],
      ['beast-killer-car', 'confrontation'],
    ]);
    expect(
      typeNull.beats.filter((beat) => beat.signatureId !== undefined),
    ).toMatchObject([
      { id: 'suppression-array', signatureId: `${TYPE_NULL}.suppression-array` },
    ]);
    expect(typeNull.beats[1]?.effects).toBeUndefined();
    expect(typeNull.beats[2]?.effects).toEqual([
      { setFlag: `${TYPE_NULL}.lab-car-open` },
      { setFlag: `${TYPE_NULL}.suppression-array` },
      { setFlag: `${TYPE_NULL}.helmet-released` },
    ]);
    expect(typeNull.beats[3]?.effects).toMatchObject([
      { acquireUnique: { speciesId: 'type-null' } },
      { setFlag: `${TYPE_NULL}.lamps-quiet` },
    ]);
    expect(typeNull.beats[3]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'type-null', state: 'acquired' },
    });
    expect(typeNull.rewards).toBeUndefined();
  });

  it('authors Silvally as four ordered beats with the Memory Cradle signature', () => {
    expect(silvally).toMatchObject({
      id: SILVALLY,
      kind: 'legendary-mythical',
      speciesId: 'silvally',
      title: 'The Memory Cradle',
      uniqueEncounter: {
        speciesId: 'silvally',
        site: { lairId: 'underthroat-lair' },
        level: 64,
        acquisition: 'capture',
      },
    });
    expect(silvally.journal.lead).toContain('beast-watcher');
    expect(silvally.journal.lead).toContain('Three plaques');
    expect(silvally.leads).toMatchObject([
      { kind: 'social', source: { interactionId: 'emrys-talk' } },
      {
        kind: 'environmental',
        source: { interactionId: 'silvally-beast-sign-plaque-one' },
      },
    ]);
    expect(silvally.beats.map((beat) => [beat.id, beat.role])).toEqual([
      ['beast-killer-station', 'lead'],
      ['three-memory-shards', 'trial'],
      ['memory-cradle', 'trial'],
      ['underthroat-station', 'confrontation'],
    ]);
    expect(
      silvally.beats.filter((beat) => beat.signatureId !== undefined),
    ).toMatchObject([
      { id: 'memory-cradle', signatureId: `${SILVALLY}.memory-cradle` },
    ]);
    expect(silvally.beats[2]?.effects).toEqual([
      { setFlag: `${SILVALLY}.rks-awake` },
      { setFlag: `${SILVALLY}.station-open` },
    ]);
    expect(silvally.beats[3]?.effects).toEqual([
      { acquireUnique: { speciesId: 'silvally' } },
      { setFlag: `${SILVALLY}.rks-light-wakes` },
      { setFlag: `${SILVALLY}.deep-stair-open` },
    ]);
    expect(silvally.beats[3]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'silvally', state: 'acquired' },
    });
    expect(silvally.rewards).toBeUndefined();
  });

  it('authors Tapu Koko as five ordered beats with the Storm-Duel signature', () => {
    expect(koko).toMatchObject({
      id: KOKO,
      kind: 'legendary-mythical',
      speciesId: 'tapu-koko',
      title: 'The Storm-Duel',
      uniqueEncounter: {
        speciesId: 'tapu-koko',
        site: { lairId: 'storm-wreck-lair' },
        level: 46,
        acquisition: 'capture',
      },
    });
    expect(koko.journal.lead).toContain('storm-watch fisher');
    expect(koko.journal.lead).toContain('shell-statue');
    expect(koko.leads).toMatchObject([
      { kind: 'social', source: { interactionId: 'heron-talk' } },
      {
        kind: 'environmental',
        source: { interactionId: 'tapu-koko-statue-plinth' },
      },
    ]);
    expect(koko.beats.map((beat) => [beat.id, beat.role])).toEqual([
      ['silent-storm-post', 'lead'],
      ['three-tide-marks', 'trial'],
      ['shell-statue-restored', 'trial'],
      ['storm-duel', 'trial'],
      ['conflict-post', 'confrontation'],
    ]);
    expect(
      koko.beats.filter((beat) => beat.signatureId !== undefined),
    ).toMatchObject([
      { id: 'storm-duel', signatureId: `${KOKO}.storm-duel` },
    ]);
    expect(koko.beats[3]?.effects).toEqual([
      { setFlag: `${KOKO}.conflict-light-relit` },
      { setFlag: `${KOKO}.conflict-post-open` },
    ]);
    expect(koko.beats[4]?.effects).toEqual([
      { acquireUnique: { speciesId: 'tapu-koko' } },
      { setFlag: `${KOKO}.trial-ring-shines` },
    ]);
    expect(koko.beats[4]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'tapu-koko', state: 'acquired' },
    });
    expect(koko.rewards).toBeUndefined();
  });

  it('authors Tapu Lele as five ordered beats with the Life-Mending signature', () => {
    expect(lele).toMatchObject({
      id: LELE,
      kind: 'legendary-mythical',
      speciesId: 'tapu-lele',
      title: 'The Life-Mending',
      uniqueEncounter: {
        speciesId: 'tapu-lele',
        site: { lairId: 'drowned-bell-lair' },
        level: 14,
        acquisition: 'capture',
      },
    });
    expect(lele.journal.lead).toContain('spring-keeper');
    expect(lele.journal.lead).toContain('bell-blossom');
    expect(lele.leads).toMatchObject([
      { kind: 'social', source: { interactionId: 'sedge-talk' } },
      {
        kind: 'environmental',
        source: { interactionId: 'tapu-lele-soured-spring' },
      },
    ]);
    expect(lele.beats.map((beat) => [beat.id, beat.role])).toEqual([
      ['soured-spring', 'lead'],
      ['three-bell-stems', 'trial'],
      ['life-mending', 'trial'],
      ['soured-outlets', 'trial'],
      ['life-spring', 'confrontation'],
    ]);
    expect(
      lele.beats.filter((beat) => beat.signatureId !== undefined),
    ).toMatchObject([
      { id: 'life-mending', signatureId: `${LELE}.life-mending` },
    ]);
    expect(lele.beats[2]?.effects).toEqual([
      { setFlag: `${LELE}.life-bell-rung` },
      { setFlag: `${LELE}.spring-chamber-open` },
    ]);
    expect(lele.beats[3]?.effects).toEqual([
      { setFlag: `${LELE}.spring-steady` },
    ]);
    expect(lele.beats[4]?.effects).toEqual([
      { acquireUnique: { speciesId: 'tapu-lele' } },
      { setFlag: `${LELE}.spring-healed` },
      { setFlag: `${LELE}.life-light-returns` },
    ]);
    expect(lele.beats[4]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'tapu-lele', state: 'acquired' },
    });
    expect(lele.rewards).toBeUndefined();
  });

  it('uses only its own and non-quest world facts in progression and never gates on badges, completion marks, or another quest', () => {
    for (const quest of quests) {
      const serialized = JSON.stringify({
        leads: quest.leads,
        beats: quest.beats.map((beat) => ({
          objectives: beat.objectives,
          completeWhen: beat.completeWhen,
        })),
      });
      const label = quest.id;
      expect(serialized, label).not.toContain('badgeAtLeast');
      expect(serialized, label).not.toContain('"badge"');
      expect(serialized, label).not.toContain('completionMark');
      expect(serialized, label).not.toContain('questStatus');
      expect(serialized, label).not.toContain('league');
      for (const beat of quest.beats) {
        for (const objective of beat.objectives) {
          const condition = objective.doneWhen;
          expect(JSON.stringify(condition), label).not.toContain(
            'completionMark',
          );
          const serializedCondition = JSON.stringify(condition);
          for (const other of quests) {
            if (other.speciesId === quest.speciesId) continue;
            expect(serializedCondition, `${label}/${objective.id}`).not.toContain(
              `"speciesId":"${other.speciesId}"`,
            );
          }
          for (const flagId of collectFlagIds(condition)) {
            expect(
              flagId.startsWith('discovery.'),
              `${label}/${objective.id}/${flagId}`,
            ).toBe(false);
            expect(
              flagId.startsWith('world.') || flagId.startsWith(`${quest.id}.`),
              `${label}/${objective.id}/${flagId}`,
            ).toBe(true);
            expect(flagById.has(flagId), `${label}/${flagId}`).toBe(true);
          }
        }
      }
      for (const lead of quest.leads) {
        expect(JSON.stringify(lead), label).not.toContain('questStatus');
        expect(JSON.stringify(lead), label).not.toContain('badgeAtLeast');
      }
    }
  });

  it('declares every authored step flag as an exclusive pair with no initial true member', () => {
    const groups = new Map<string, string[]>();
    for (const flagId of STEP_FLAGS) {
      const flag = flagById.get(flagId);
      expect(flag, flagId).toBeDefined();
      expect(flag?.initial, flagId).toBe(false);
      expect(flag?.group, flagId).toBeTruthy();
      const members = groups.get(flag!.group!) ?? [];
      members.push(flagId);
      groups.set(flag!.group!, members);
    }
    expect(groups.size).toBe(STEP_FLAGS.length / 2);
    for (const [group, members] of groups) {
      expect(members, group).toHaveLength(2);
      expect(members.some((flagId) => flagId.endsWith('-held'))).toBe(true);
      expect(members.some((flagId) => flagId.endsWith('-unheld'))).toBe(true);
      for (const flagId of members) {
        expect(flagById.get(flagId)?.owner).toBe(
          flagId.startsWith('legendary.') ? flagId.split('.').slice(0, 2).join('.') : 'world',
        );
      }
    }
  });

  it('keeps the accepted final-beat delivery free of inventory, moves, forms, and Z-moves', () => {
    for (const quest of quests) {
      const serialized = JSON.stringify(quest);
      expect(serialized, quest.id).not.toContain('grantItem');
      expect(serialized, quest.id).not.toContain('grantMoney');
      expect(serialized, quest.id).not.toContain('formChoice');
      expect(serialized, quest.id).not.toContain('setCompletionMark');
      expect(serialized, quest.id).not.toContain('Z-Move');
    }
  });
});

describe('Gen VII-A code-owned handlers', () => {
  it('declares and implements every species handler with scoped writes', () => {
    const expected = [
      {
        id: 'legendary.type-null.suppression-array',
        scope: TYPE_NULL,
        flags: TRIALS[0]!.steps.flatMap((step) => [
          step.heldFlag,
          step.resetFlag,
        ]),
      },
      {
        id: 'legendary.silvally.memory-cradle',
        scope: SILVALLY,
        flags: TRIALS[1]!.steps.flatMap((step) => [
          step.heldFlag,
          step.resetFlag,
        ]),
      },
      {
        id: 'legendary.tapu-koko.storm-duel',
        scope: KOKO,
        flags: TRIALS[2]!.steps.flatMap((step) => [
          step.heldFlag,
          step.resetFlag,
        ]),
      },
      {
        id: 'legendary.tapu-lele.life-mending',
        scope: LELE,
        flags: TRIALS[3]!.steps.flatMap((step) => [
          step.heldFlag,
          step.resetFlag,
        ]),
      },
    ];
    for (const entry of expected) {
      const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
        (candidate) => candidate.id === entry.id,
      );
      expect(declaration).toMatchObject({
        scope: entry.scope,
        milestone: 'M3',
        allowedEffectKinds: ['choose'],
      });
      expect([...(declaration?.allowedFlagWrites ?? [])].sort()).toEqual(
        [...entry.flags].sort(),
      );
      expect(
        typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[entry.id],
      ).toBe('function');
    }
    const scopes = new Set(
      PRODUCTION_QUEST_HANDLER_REGISTRY.filter(
        (declaration) => declaration.milestone === 'M3',
      ).map((declaration) => declaration.scope),
    );
    for (const quest of quests) {
      expect(scopes.has(quest.id)).toBe(true);
    }
  });

  it('sets each ordered trial step in order and resets a step attempted out of turn', () => {
    for (const trial of TRIALS) {
      const groups: TrialStepCase[][] = [];
      for (let offset = 0; offset < trial.steps.length; offset += 3) {
        groups.push(trial.steps.slice(offset, offset + 3));
      }
      for (const group of groups) {
        for (let index = 0; index < group.length; index += 1) {
          const step = group[index]!;
          const heldBefore = group
            .slice(0, index)
            .map((earlier) => earlier.heldFlag);
          if (index > 0) {
            expect(
              trialResult(trial.handlerId, trial.questId, [], step.interactionId),
              `${trial.handlerId}/${step.interactionId} out of turn`,
            ).toMatchObject({ ok: true, effects: [{ choose: step.resetFlag }] });
          }
          expect(
            trialResult(
              trial.handlerId,
              trial.questId,
              heldBefore,
              step.interactionId,
            ),
            `${trial.handlerId}/${step.interactionId} in order`,
          ).toMatchObject({ ok: true, effects: [{ choose: step.heldFlag }] });
        }
        const first = group[0]!;
        const allHeld = group.map((step) => step.heldFlag);
        expect(
          trialResult(
            trial.handlerId,
            trial.questId,
            allHeld,
            first.interactionId,
          ),
          `${trial.handlerId}/repeat earlier step`,
        ).toMatchObject({ ok: true, effects: [{ choose: first.resetFlag }] });
      }
    }
  });

  it('clears a held step through its exclusive group when a reset is chosen', () => {
    const snapshot = gameSnapshot({
      flags: [
        'legendary.tapu-koko.tide-mark-first-held',
        'legendary.tapu-koko.tide-mark-second-held',
      ],
    });
    const applied = applyQuestEffects(
      snapshot,
      [{ choose: 'legendary.tapu-koko.tide-mark-first-unheld' }],
      {
        flagGroups: {
          'legendary.tapu-koko.tide-mark-first-held':
            'tapu-koko-tide-mark-first',
          'legendary.tapu-koko.tide-mark-first-unheld':
            'tapu-koko-tide-mark-first',
        },
      },
    );
    if (!applied.ok) throw new Error('The reset effect did not apply.');
    expect(applied.snapshot.flags).toContain(
      'legendary.tapu-koko.tide-mark-first-unheld',
    );
    expect(applied.snapshot.flags).not.toContain(
      'legendary.tapu-koko.tide-mark-first-held',
    );
    expect(applied.snapshot.flags).toContain(
      'legendary.tapu-koko.tide-mark-second-held',
    );
  });

  it('rejects every handler invocation with the wrong quest scope', () => {
    const snapshot = gameSnapshot();
    for (const trial of TRIALS) {
      expect(
        runQuestHandler(
          {
            handlerId: trial.handlerId,
            ownerQuestId: 'side.orchard-second-harvest',
            snapshot,
            facts: conditionFactsFromSave(snapshot),
            interactionId: trial.steps[0]!.interactionId,
          },
          PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
          PRODUCTION_QUEST_HANDLER_REGISTRY,
        ),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    }
  });

  it('guards undeclared effect kinds and flag writes', () => {
    const declaration = {
      id: 'legendary.tapu-koko.test-guard',
      scope: KOKO,
      milestone: 'M3' as const,
      allowedFlagWrites: [],
      allowedEffectKinds: [],
    };
    const snapshot = gameSnapshot();
    const invocation = {
      handlerId: declaration.id,
      ownerQuestId: KOKO,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId: 'tapu-koko-hold-first',
    };
    const implementation = () => [
      { setFlag: 'legendary.tapu-koko.conflict-post-open' as const },
    ];
    const registry = { [declaration.id]: implementation };
    expect(runQuestHandler(invocation, registry, [declaration])).toMatchObject({
      ok: false,
      reason: 'undeclared-effect',
    });
    expect(
      runQuestHandler(invocation, registry, [
        { ...declaration, allowedEffectKinds: ['setFlag'] },
      ]),
    ).toMatchObject({ ok: false, reason: 'undeclared-flag-write' });
  });
});

describe('Gen VII-A beat progression', () => {
  const definitions = {
    [TYPE_NULL]: typeNull,
    [SILVALLY]: silvally,
    [KOKO]: koko,
    [LELE]: lele,
  };

  function seed(
    questId: string,
    beatId: string,
    flags: readonly string[],
  ): SaveSnapshot {
    let base = gameSnapshot();
    for (const speciesId of ['type-null', 'silvally', 'tapu-koko', 'tapu-lele']) {
      base = withUniqueSlot(base, speciesId, 'unacquired');
    }
    return replaceSaveBody(base, {
      flags: [...flags],
      quests: { [questId]: { status: 'active', beatId } },
    });
  }

  function advance(snapshot: SaveSnapshot, acquireUnique = false) {
    const result = advanceQuests(snapshot, {
      questDefinitions: definitions,
      ...(acquireUnique
        ? { acquireUnique: (candidate: SaveSnapshot) => candidate }
        : {}),
    });
    if (!result.ok) throw new Error(result.reason);
    return result;
  }

  it('walks Type: Null from the sealed lab-car through the array to the capture', () => {
    let result = advance(seed(TYPE_NULL, 'sealed-lab-car', LEAD_WORLD_FLAGS[TYPE_NULL]));
    expect(result.snapshot.quests[TYPE_NULL]).toEqual({
      status: 'active',
      beatId: 'three-override-marks',
    });

    result = advance(
      withFlags(result.snapshot, [
        'legendary.type-null.signal-first-held',
        'legendary.type-null.signal-second-held',
        'legendary.type-null.signal-third-held',
        'world.type-null.key-one-taken',
        'world.type-null.key-two-taken',
        'world.type-null.key-three-taken',
      ]),
    );
    expect(result.snapshot.quests[TYPE_NULL]).toEqual({
      status: 'active',
      beatId: 'suppression-array',
    });

    result = advance(
      withFlags(result.snapshot, [
        'legendary.type-null.key-first-held',
        'legendary.type-null.key-second-held',
        'legendary.type-null.key-third-held',
      ]),
    );
    expect(result.snapshot.quests[TYPE_NULL]).toEqual({
      status: 'active',
      beatId: 'beast-killer-car',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        `${TYPE_NULL}.lab-car-open`,
        `${TYPE_NULL}.suppression-array`,
        `${TYPE_NULL}.helmet-released`,
      ]),
    );

    result = advance(
      withUniqueSlot(result.snapshot, 'type-null', 'acquired'),
      true,
    );
    expect(result.snapshot.quests[TYPE_NULL]).toEqual({
      status: 'complete',
      beatId: 'beast-killer-car',
    });
    expect(result.snapshot.flags).toContain(`${TYPE_NULL}.lamps-quiet`);
    expect(result.events).toEqual([
      { type: 'beat-complete', questId: TYPE_NULL, beatId: 'beast-killer-car' },
      { type: 'quest-complete', questId: TYPE_NULL },
    ]);

    const notYet = advance(seed(TYPE_NULL, 'beast-killer-car', []), true);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[TYPE_NULL]).toEqual({
      status: 'active',
      beatId: 'beast-killer-car',
    });
  });

  it('walks Silvally from the station plaques through the Memory Cradle to the capture', () => {
    let result = advance(seed(SILVALLY, 'beast-killer-station', LEAD_WORLD_FLAGS[SILVALLY]));
    expect(result.snapshot.quests[SILVALLY]).toEqual({
      status: 'active',
      beatId: 'three-memory-shards',
    });

    result = advance(
      withFlags(result.snapshot, [
        'legendary.silvally.sign-first-held',
        'legendary.silvally.sign-second-held',
        'legendary.silvally.sign-third-held',
        'world.silvally.shard-one-taken',
        'world.silvally.shard-two-taken',
        'world.silvally.shard-three-taken',
      ]),
    );
    expect(result.snapshot.quests[SILVALLY]).toEqual({
      status: 'active',
      beatId: 'memory-cradle',
    });

    result = advance(
      withFlags(result.snapshot, [
        'legendary.silvally.crest-first-held',
        'legendary.silvally.crest-second-held',
        'legendary.silvally.crest-third-held',
      ]),
    );
    expect(result.snapshot.quests[SILVALLY]).toEqual({
      status: 'active',
      beatId: 'underthroat-station',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        `${SILVALLY}.rks-awake`,
        `${SILVALLY}.station-open`,
      ]),
    );

    result = advance(
      withUniqueSlot(result.snapshot, 'silvally', 'acquired'),
      true,
    );
    expect(result.snapshot.quests[SILVALLY]).toEqual({
      status: 'complete',
      beatId: 'underthroat-station',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        `${SILVALLY}.rks-light-wakes`,
        `${SILVALLY}.deep-stair-open`,
      ]),
    );
  });

  it('completes the Silvally quest against an evolution-first owned Silvally', () => {
    let snapshot = seed(SILVALLY, 'memory-cradle', [
      'legendary.silvally.crest-first-held',
      'legendary.silvally.crest-second-held',
      'legendary.silvally.crest-third-held',
    ]);
    snapshot = withUniqueSlot(snapshot, 'silvally', 'acquired');
    const result = advance(snapshot, true);
    expect(result.snapshot.quests[SILVALLY]).toEqual({
      status: 'complete',
      beatId: 'underthroat-station',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        `${SILVALLY}.rks-awake`,
        `${SILVALLY}.station-open`,
        `${SILVALLY}.rks-light-wakes`,
        `${SILVALLY}.deep-stair-open`,
      ]),
    );
  });

  it('walks Tapu Koko from the silent storm-post through the storm-duel to the capture', () => {
    let result = advance(seed(KOKO, 'silent-storm-post', LEAD_WORLD_FLAGS[KOKO]));
    expect(result.snapshot.quests[KOKO]).toEqual({
      status: 'active',
      beatId: 'three-tide-marks',
    });

    result = advance(
      withFlags(result.snapshot, [
        'legendary.tapu-koko.tide-mark-first-held',
        'legendary.tapu-koko.tide-mark-second-held',
        'legendary.tapu-koko.tide-mark-third-held',
        'world.tapu-koko.piece-one-taken',
        'world.tapu-koko.piece-two-taken',
        'world.tapu-koko.piece-three-taken',
      ]),
    );
    expect(result.snapshot.quests[KOKO]).toEqual({
      status: 'active',
      beatId: 'shell-statue-restored',
    });

    result = advance(
      withFlags(result.snapshot, [
        'legendary.tapu-koko.rod-first-held',
        'legendary.tapu-koko.rod-second-held',
        'legendary.tapu-koko.rod-third-held',
      ]),
    );
    expect(result.snapshot.quests[KOKO]).toEqual({
      status: 'active',
      beatId: 'storm-duel',
    });

    result = advance(
      withFlags(result.snapshot, [
        'legendary.tapu-koko.parry-first-held',
        'legendary.tapu-koko.parry-second-held',
        'legendary.tapu-koko.parry-third-held',
      ]),
    );
    expect(result.snapshot.quests[KOKO]).toEqual({
      status: 'active',
      beatId: 'conflict-post',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        `${KOKO}.conflict-light-relit`,
        `${KOKO}.conflict-post-open`,
      ]),
    );

    result = advance(withUniqueSlot(result.snapshot, 'tapu-koko', 'acquired'), true);
    expect(result.snapshot.quests[KOKO]).toEqual({
      status: 'complete',
      beatId: 'conflict-post',
    });
    expect(result.snapshot.flags).toContain(`${KOKO}.trial-ring-shines`);
  });

  it('walks Tapu Lele from the soured spring through the outlets to the capture', () => {
    let result = advance(seed(LELE, 'soured-spring', LEAD_WORLD_FLAGS[LELE]));
    expect(result.snapshot.quests[LELE]).toEqual({
      status: 'active',
      beatId: 'three-bell-stems',
    });

    result = advance(
      withFlags(result.snapshot, [
        'world.tapu-lele.stem-ring-one-read',
        'world.tapu-lele.stem-ring-two-read',
        'world.tapu-lele.stem-ring-three-read',
        'legendary.tapu-lele.cutting-first-held',
        'legendary.tapu-lele.cutting-second-held',
        'legendary.tapu-lele.cutting-third-held',
      ]),
    );
    expect(result.snapshot.quests[LELE]).toEqual({
      status: 'active',
      beatId: 'life-mending',
    });

    result = advance(
      withFlags(result.snapshot, [
        'legendary.tapu-lele.graft-first-held',
        'legendary.tapu-lele.graft-second-held',
        'legendary.tapu-lele.graft-third-held',
      ]),
    );
    expect(result.snapshot.quests[LELE]).toEqual({
      status: 'active',
      beatId: 'soured-outlets',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        `${LELE}.life-bell-rung`,
        `${LELE}.spring-chamber-open`,
      ]),
    );

    result = advance(
      withFlags(result.snapshot, [
        'legendary.tapu-lele.outlet-first-held',
        'legendary.tapu-lele.outlet-second-held',
        'legendary.tapu-lele.outlet-third-held',
      ]),
    );
    expect(result.snapshot.quests[LELE]).toEqual({
      status: 'active',
      beatId: 'life-spring',
    });
    expect(result.snapshot.flags).toContain(`${LELE}.spring-steady`);

    result = advance(withUniqueSlot(result.snapshot, 'tapu-lele', 'acquired'), true);
    expect(result.snapshot.quests[LELE]).toEqual({
      status: 'complete',
      beatId: 'life-spring',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([`${LELE}.spring-healed`, `${LELE}.life-light-returns`]),
    );
  });
});

/* ------------------------------------------------------------------ */
/* Negative validator mutations                                       */
/* ------------------------------------------------------------------ */

function questPath(contentDir: string, questId: string): string {
  return path.join(
    path.dirname(contentDir),
    'quests/quests',
    `${questId}.json`,
  );
}

function interactionPath(contentDir: string, interactionId: string): string {
  return path.join(
    path.dirname(contentDir),
    'quests/interactions',
    `${interactionId}.json`,
  );
}

function flagsPath(contentDir: string): string {
  return path.join(path.dirname(contentDir), 'quests/flags.json');
}

describe('Gen VII-A validator mutations', () => {
  it('emits QST-UNIQUE when Type: Null drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, TYPE_NULL), (value) => {
      value.beats[3].effects = value.beats[3].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.type-null.json.beats[3].effects',
    );
  });

  it('emits QST-UNIQUE when Tapu Koko drifts from the Storm-Wreck level band', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, KOKO), (value) => {
      value.uniqueEncounter.level = 45;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.tapu-koko.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Silvally loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(
      interactionPath(contentDir, 'silvally-beast-sign-plaque-one'),
      (value) => {
        value.effects = value.effects.filter(
          (effect: any) => effect.discoverQuest === undefined,
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.silvally.json.leads[1].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Tapu Lele trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'tapu-lele-pool-first'), (value) => {
      value.handlerId = 'legendary.tapu-lele.unknown';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/tapu-lele-pool-first.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Tapu Koko tide handler stops producing its held flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'tapu-koko-hold-first',
      'tapu-koko-hold-second',
      'tapu-koko-hold-third',
      'tapu-koko-seat-first',
      'tapu-koko-seat-second',
      'tapu-koko-seat-third',
      'tapu-koko-parry-first',
      'tapu-koko-parry-second',
      'tapu-koko-parry-third',
    ]) {
      editJson(interactionPath(contentDir, interactionId), (value) => {
        delete value.handlerId;
      });
    }
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-FLAG',
      expect.stringContaining('flags.json'),
    );
  });

  it('emits QST-GATE when Type: Null progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, TYPE_NULL), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        all: [
          { flag: 'world.type-null.rail-warden-heard' },
          { badgeAtLeast: 1 },
        ],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.type-null.json.beats[0].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-GATE when Tapu Lele progression reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, LELE), (value) => {
      const existing = value.beats[0].objectives[0].doneWhen;
      value.beats[0].objectives[0].doneWhen = {
        all: [existing, { questStatus: KOKO, status: 'complete' }],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.tapu-lele.json.beats[0].objectives[0].doneWhen.all[1].questStatus',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) => entry.id === 'legendary.tapu-lele.cutting-first-held',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      expect.stringContaining(
        'handlers.legendary.tapu-lele.life-mending.allowedFlagWrites[0]',
      ),
    );
  });
});
