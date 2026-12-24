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
  type SaveSnapshotV1,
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

const QUEST_ID = 'mythical.diancie';
const CARBINK_DANCE = 'mythical.diancie.carbink-dance';
const DIAMOND_STORM = 'mythical.diancie.diamond-storm';

const parsedQuest = questSchema.parse(
  JSON.parse(
    readFileSync(
      path.join(repoRoot, 'content/quests/quests/mythical.diancie.json'),
      'utf8',
    ),
  ),
);
if (parsedQuest.kind !== 'legendary-mythical') {
  throw new Error('mythical.diancie must be a Legendary/Mythical quest.');
}
const quest = parsedQuest;

function trialResult(
  handlerId: string,
  flags: readonly string[],
  interactionId: string,
) {
  const snapshot = gameSnapshot({ flags });
  return runQuestHandler(
    {
      handlerId,
      ownerQuestId: QUEST_ID,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId,
    },
    PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
    PRODUCTION_QUEST_HANDLER_REGISTRY,
  );
}

function withFlags(
  snapshot: SaveSnapshotV1,
  added: readonly string[],
): SaveSnapshotV1 {
  return replaceSaveBody(snapshot, {
    flags: [...new Set([...snapshot.flags, ...added])],
  });
}

function withDiancieSlot(
  snapshot: SaveSnapshotV1,
  state: 'acquired' | 'unacquired',
): SaveSnapshotV1 {
  return replaceSaveBody(snapshot, {
    uniqueSlots: snapshot.uniqueSlots.map((slot) =>
      slot.speciesId === 'diancie'
        ? state === 'acquired'
          ? {
              speciesId: 'diancie',
              state: 'acquired' as const,
              ownerInstanceId: 'diancie-owner',
            }
          : { speciesId: 'diancie', state: 'unacquired' as const }
        : slot,
    ),
  });
}

describe('mythical.diancie authored content', () => {
  it('authors four ordered beats, the signature trial, and the lair confrontation', () => {
    expect(quest).toMatchObject({
      id: QUEST_ID,
      kind: 'legendary-mythical',
      speciesId: 'diancie',
      journal: {
        lead:
          'The quarry-master says the Carbink stopped singing the day they cut the new seam, and three cracks have opened along the cutting face. The dance-marks on the gallery wall read in three steps: bow, brace, bloom.',
      },
      uniqueEncounter: {
        speciesId: 'diancie',
        site: { lairId: 'quarry-stair-lair' },
        level: 10,
        acquisition: 'capture',
      },
    });
    expect(quest.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(quest.beats.map((beat) => beat.id)).toEqual([
      'singing-seam',
      'carbink-dance',
      'diamond-storm',
      'heart-cut',
    ]);
    expect(quest.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(quest.beats[2]?.signatureId).toBe('mythical.diancie.diamond-storm');
    expect(quest.beats[3]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'diancie', state: 'acquired' },
    });
    expect(quest.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'diancie' } },
        { setFlag: 'mythical.diancie.colony-settled' },
      ]),
    );
  });

  it('grants no inventory item, currency, form choice, Mega form, or Diancite', () => {
    expect(quest.rewards ?? []).toEqual([]);
    const effects = quest.beats.flatMap((beat) => beat.effects ?? []);
    expect(
      effects.some(
        (effect) => 'grantItem' in effect || 'grantMoney' in effect,
      ),
    ).toBe(false);
    expect(
      effects.filter((effect) => 'grantItem' in effect),
    ).toEqual([]);
    expect(quest.uniqueEncounter.formChoice).toBeUndefined();
    expect(quest.speciesId).toBe('diancie');
  });

  it('declares and implements both code-owned trial handlers with choose-only writes', () => {
    const declarations = [
      {
        id: CARBINK_DANCE,
        flags: [
          'mythical.diancie.peg-bow-held',
          'mythical.diancie.peg-bow-unheld',
          'mythical.diancie.peg-brace-held',
          'mythical.diancie.peg-brace-unheld',
          'mythical.diancie.peg-bloom-held',
          'mythical.diancie.peg-bloom-unheld',
        ],
      },
      {
        id: DIAMOND_STORM,
        flags: [
          'mythical.diancie.strut-bow-held',
          'mythical.diancie.strut-bow-unheld',
          'mythical.diancie.strut-brace-held',
          'mythical.diancie.strut-brace-unheld',
          'mythical.diancie.strut-bloom-held',
          'mythical.diancie.strut-bloom-unheld',
        ],
      },
    ];
    for (const expected of declarations) {
      const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
        (candidate) => candidate.id === expected.id,
      );
      expect(declaration).toMatchObject({
        scope: QUEST_ID,
        milestone: 'M1',
        allowedEffectKinds: ['choose'],
      });
      expect([...(declaration?.allowedFlagWrites ?? [])].sort()).toEqual(
        [...expected.flags].sort(),
      );
      expect(
        typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[expected.id],
      ).toBe('function');
    }
  });
});

describe('Diancie trial handlers', () => {
  it('holds the Carbink Dance pegs only in bow, brace, bloom order', () => {
    let flags: string[] = [];
    for (const [interactionId, heldFlag] of [
      ['diancie-ledge-bow', 'mythical.diancie.peg-bow-held'],
      ['diancie-ledge-brace', 'mythical.diancie.peg-brace-held'],
      ['diancie-ledge-bloom', 'mythical.diancie.peg-bloom-held'],
    ] as const) {
      const result = trialResult(CARBINK_DANCE, flags, interactionId);
      expect(result).toMatchObject({
        ok: true,
        effects: [{ choose: heldFlag }],
      });
      flags = [...flags, heldFlag];
    }
  });

  it('resets the attempted Carbink ledge when the order is wrong', () => {
    expect(
      trialResult(CARBINK_DANCE, [], 'diancie-ledge-brace'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.diancie.peg-brace-unheld' }],
    });
    expect(
      trialResult(
        CARBINK_DANCE,
        [
          'mythical.diancie.peg-bow-held',
          'mythical.diancie.peg-brace-held',
        ],
        'diancie-ledge-bow',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.diancie.peg-bow-unheld' }],
    });
  });

  it('holds the Diamond Storm struts in the same order and resets wrong seams', () => {
    let flags: string[] = [];
    for (const [interactionId, heldFlag] of [
      ['diancie-seam-bow', 'mythical.diancie.strut-bow-held'],
      ['diancie-seam-brace', 'mythical.diancie.strut-brace-held'],
      ['diancie-seam-bloom', 'mythical.diancie.strut-bloom-held'],
    ] as const) {
      expect(
        trialResult(DIAMOND_STORM, flags, interactionId),
      ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }
    expect(
      trialResult(DIAMOND_STORM, [], 'diancie-seam-bloom'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.diancie.strut-bloom-unheld' }],
    });
  });

  it('clears the held flag through the exclusive group when a wrong peg resets', () => {
    const snapshot = gameSnapshot({
      flags: [
        'mythical.diancie.peg-bow-held',
        'mythical.diancie.peg-brace-held',
      ],
    });
    const applied = applyQuestEffects(
      snapshot,
      [{ choose: 'mythical.diancie.peg-bow-unheld' }],
      {
        flagGroups: {
          'mythical.diancie.peg-bow-held': 'diancie-peg-bow',
          'mythical.diancie.peg-bow-unheld': 'diancie-peg-bow',
        },
      },
    );
    if (!applied.ok) throw new Error('The reset effect did not apply.');
    expect(applied.snapshot.flags).toContain(
      'mythical.diancie.peg-bow-unheld',
    );
    expect(applied.snapshot.flags).not.toContain(
      'mythical.diancie.peg-bow-held',
    );
    expect(applied.snapshot.flags).toContain(
      'mythical.diancie.peg-brace-held',
    );
  });

  it('rejects a handler invocation with the wrong quest scope', () => {
    const snapshot = gameSnapshot();
    expect(
      runQuestHandler(
        {
          handlerId: CARBINK_DANCE,
          ownerQuestId: 'side.orchard-second-harvest',
          snapshot,
          facts: conditionFactsFromSave(snapshot),
          interactionId: 'diancie-ledge-bow',
        },
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
        PRODUCTION_QUEST_HANDLER_REGISTRY,
      ),
    ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
  });
});

describe('mythical.diancie runtime beats', () => {
  const definitions = { [QUEST_ID]: quest };

  function seed(beatId: string, flags: readonly string[]): SaveSnapshotV1 {
    const base = replaceSaveBody(gameSnapshot(), {
      uniqueSlots: [
        ...gameSnapshot().uniqueSlots,
        { speciesId: 'diancie', state: 'unacquired' as const },
      ],
    });
    return replaceSaveBody(base, {
      flags: [...flags],
      quests: { [QUEST_ID]: { status: 'active', beatId } },
    });
  }

  it('walks the four beats from the Singing Seam to the capture and settling', () => {
    let current = seed('singing-seam', [
      'world.diancie.quarry-master-heard',
      'world.diancie.crack-line.1',
      'world.diancie.crack-line.2',
      'world.diancie.crack-line.3',
      'world.diancie.dance-marks-read',
    ]);
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'carbink-dance',
    });

    current = withFlags(result.snapshot, [
      'mythical.diancie.peg-bow-held',
      'mythical.diancie.peg-brace-held',
      'mythical.diancie.peg-bloom-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'diamond-storm',
    });
    expect(result.snapshot.flags).toContain('mythical.diancie.dance-learned');

    current = withFlags(result.snapshot, [
      'mythical.diancie.strut-bow-held',
      'mythical.diancie.strut-brace-held',
      'mythical.diancie.strut-bloom-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'heart-cut',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'mythical.diancie.diamond-storm',
        'mythical.diancie.heart-cut-open',
      ]),
    );

    current = withDiancieSlot(result.snapshot, 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[QUEST_ID]).toEqual({
      status: 'complete',
      beatId: 'heart-cut',
    });
    expect(result.snapshot.flags).toContain(
      'mythical.diancie.colony-settled',
    );
    expect(result.events).toEqual([
      { type: 'beat-complete', questId: QUEST_ID, beatId: 'heart-cut' },
      { type: 'quest-complete', questId: QUEST_ID },
    ]);

    // The confrontation does not close before the unique slot is filled.
    const notYet = advanceQuests(seed('heart-cut', []), {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[QUEST_ID]).toEqual({
      status: 'active',
      beatId: 'heart-cut',
    });
  });
});

describe('real Diancie corpus through the sixteen QST rules', () => {
  it('validates the real quest corpus green', () => {
    const result = runCli('validate', [
      '--content-dir',
      copyProductionContent(),
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: { quests: 2 },
    });
  });

  it('emits QST-UNIQUE when the confrontation loses acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.diancie.json'),
      (value) => {
        value.beats[3].effects = value.beats[3].effects.filter(
          (effect: any) => effect.acquireUnique === undefined,
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.diancie.json.beats[3].effects',
    );
  });

  it('emits QST-UNIQUE when the encounter level drifts from the lair band', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.diancie.json'),
      (value) => {
        value.uniqueEncounter.level = 9;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.diancie.json.uniqueEncounter.level',
    );
  });

  it('emits QST-HANDLER for an unregistered Diancie trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/diancie-ledge-bow.json',
      ),
      (value) => {
        value.handlerId = 'mythical.diancie.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/diancie-ledge-bow.json.handlerId',
    );
  });

  it('emits QST-LEAD when the quarry-master no longer discovers the quest', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/quarry-master-talk.json',
      ),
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
      expect.stringContaining('quests/mythical.diancie.json.leads[0].source'),
    );
  });

  it('emits QST-FLAG when a trial handler stops producing a held flag', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'diancie-ledge-bow',
      'diancie-ledge-brace',
      'diancie-ledge-bloom',
    ]) {
      editJson(
        path.join(
          path.dirname(contentDir),
          `quests/interactions/${interactionId}.json`,
        ),
        (value) => {
          delete value.handlerId;
        },
      );
    }
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-FLAG',
      expect.stringContaining('flags.json'),
    );
  });
});
