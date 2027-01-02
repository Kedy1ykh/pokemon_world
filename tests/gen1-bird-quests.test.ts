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
  type Quest,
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

interface TrialStep {
  readonly interactionId: string;
  readonly heldFlag: string;
  readonly resetFlag: string;
}

interface BirdDesign {
  readonly questId: string;
  readonly speciesId: string;
  readonly handlerId: string;
  readonly signatureId: string;
  readonly level: number;
  readonly lairId: string;
  readonly beatIds: readonly string[];
  readonly beatTitles: readonly string[];
  readonly steps: readonly TrialStep[];
  readonly formGroup: string;
  readonly baseFlag: string;
  readonly galarFlag: string;
  readonly baseFormKey: string;
  readonly galarFormKey: string;
  readonly signatureBeatId: string;
  readonly formBeatId: string;
  readonly finalBeatId: string;
  readonly signatureFlag: string;
  readonly roomOpenFlag: string;
  readonly worldChangeFlag: string;
  readonly worldFlags: readonly string[];
  readonly roomMapId: string;
}

const BIRDS: readonly BirdDesign[] = [
  {
    questId: 'legendary.articuno',
    speciesId: 'articuno',
    handlerId: 'legendary.articuno.whiteout-passage',
    signatureId: 'legendary.articuno.whiteout-passage',
    level: 36,
    lairId: 'aurora-spire-lair',
    beatIds: ['wing-in-whiteout', 'whiteout-passage', 'two-roosts', 'long-winter-nave'],
    beatTitles: [
      'A Wing in the Whiteout',
      'The Whiteout Passage',
      'The Two Roosts',
      'The Long-Winter Nave',
    ],
    steps: [
      {
        interactionId: 'articuno-keystone-first',
        heldFlag: 'legendary.articuno.keystone-first-held',
        resetFlag: 'legendary.articuno.keystone-first-unheld',
      },
      {
        interactionId: 'articuno-keystone-second',
        heldFlag: 'legendary.articuno.keystone-second-held',
        resetFlag: 'legendary.articuno.keystone-second-unheld',
      },
      {
        interactionId: 'articuno-keystone-third',
        heldFlag: 'legendary.articuno.keystone-third-held',
        resetFlag: 'legendary.articuno.keystone-third-unheld',
      },
    ],
    formGroup: 'articuno-roost-form',
    baseFlag: 'legendary.articuno.form-base',
    galarFlag: 'legendary.articuno.form-galar',
    baseFormKey: 'articuno',
    galarFormKey: 'articuno-galar',
    signatureBeatId: 'whiteout-passage',
    formBeatId: 'two-roosts',
    finalBeatId: 'long-winter-nave',
    signatureFlag: 'legendary.articuno.whiteout-passage',
    roomOpenFlag: 'legendary.articuno.long-winter-nave-open',
    worldChangeFlag: 'legendary.articuno.roost-reopened',
    worldFlags: [
      'world.articuno.winter-guide-heard',
      'world.articuno.keystone-ring-read',
    ],
    roomMapId: 'aurora-spire-long-winter-nave',
  },
  {
    questId: 'legendary.zapdos',
    speciesId: 'zapdos',
    handlerId: 'legendary.zapdos.struck-spire',
    signatureId: 'legendary.zapdos.struck-spire',
    level: 58,
    lairId: 'cloudspire-lair',
    beatIds: ['split-vane', 'struck-spire', 'two-songs', 'summer-storm'],
    beatTitles: [
      'The Split Vane',
      'The Struck Spire',
      'The Two Songs',
      'The Summer Storm',
    ],
    steps: [
      {
        interactionId: 'zapdos-coil-windward',
        heldFlag: 'legendary.zapdos.coil-windward-held',
        resetFlag: 'legendary.zapdos.coil-windward-unheld',
      },
      {
        interactionId: 'zapdos-coil-leeward',
        heldFlag: 'legendary.zapdos.coil-leeward-held',
        resetFlag: 'legendary.zapdos.coil-leeward-unheld',
      },
      {
        interactionId: 'zapdos-coil-crown',
        heldFlag: 'legendary.zapdos.coil-crown-held',
        resetFlag: 'legendary.zapdos.coil-crown-unheld',
      },
      {
        interactionId: 'zapdos-vane-ring',
        heldFlag: 'legendary.zapdos.vane-rung-held',
        resetFlag: 'legendary.zapdos.vane-rung-unheld',
      },
    ],
    formGroup: 'zapdos-storm-form',
    baseFlag: 'legendary.zapdos.form-base',
    galarFlag: 'legendary.zapdos.form-galar',
    baseFormKey: 'zapdos',
    galarFormKey: 'zapdos-galar',
    signatureBeatId: 'struck-spire',
    formBeatId: 'two-songs',
    finalBeatId: 'summer-storm',
    signatureFlag: 'legendary.zapdos.struck-spire',
    roomOpenFlag: 'legendary.zapdos.thunderhead-roost-open',
    worldChangeFlag: 'legendary.zapdos.summer-storm-returns',
    worldFlags: [
      'world.zapdos.storm-watch-heard',
      'world.zapdos.split-vane-read',
    ],
    roomMapId: 'cloudspire-thunderhead-roost',
  },
  {
    questId: 'legendary.moltres',
    speciesId: 'moltres',
    handlerId: 'legendary.moltres.borrowed-ember',
    signatureId: 'legendary.moltres.borrowed-ember',
    level: 28,
    lairId: 'boiling-crown-lair',
    beatIds: ['late-spring', 'borrowed-ember', 'two-hearths', 'phoenix-boiling-crown'],
    beatTitles: [
      'The Late Spring',
      'The Borrowed Ember',
      'The Two Hearths',
      'The Phoenix of the Boiling Crown',
    ],
    steps: [
      {
        interactionId: 'moltres-old-vent',
        heldFlag: 'legendary.moltres.ember-taken-held',
        resetFlag: 'legendary.moltres.ember-taken-unheld',
      },
      {
        interactionId: 'moltres-wind-shelter-lower',
        heldFlag: 'legendary.moltres.ember-sheltered-lower-held',
        resetFlag: 'legendary.moltres.ember-sheltered-lower-unheld',
      },
      {
        interactionId: 'moltres-wind-shelter-upper',
        heldFlag: 'legendary.moltres.ember-sheltered-upper-held',
        resetFlag: 'legendary.moltres.ember-sheltered-upper-unheld',
      },
      {
        interactionId: 'moltres-fire-bowl',
        heldFlag: 'legendary.moltres.fire-bowl-lit-held',
        resetFlag: 'legendary.moltres.fire-bowl-lit-unheld',
      },
    ],
    formGroup: 'moltres-hearth-form',
    baseFlag: 'legendary.moltres.form-base',
    galarFlag: 'legendary.moltres.form-galar',
    baseFormKey: 'moltres',
    galarFormKey: 'moltres-galar',
    signatureBeatId: 'borrowed-ember',
    formBeatId: 'two-hearths',
    finalBeatId: 'phoenix-boiling-crown',
    signatureFlag: 'legendary.moltres.borrowed-ember',
    roomOpenFlag: 'legendary.moltres.spring-caldera-open',
    worldChangeFlag: 'legendary.moltres.spring-returns',
    worldFlags: [
      'world.moltres.hot-springs-keeper-heard',
      'world.moltres.cold-hearth-read',
    ],
    roomMapId: 'boiling-crown-spring-caldera',
  },
];

const JOURNAL_LEADS: Readonly<Record<string, string>> = {
  'legendary.articuno':
    "The winter guide says the blue wing leads the faithful home through the whiteout, but no one has seen it since the pass began to drip. Three keystones are missing from the ring at the Aurora Spire's foot; the old mark says the far cold carries those who keep faith, not those who demand passage.",
  'legendary.zapdos':
    "The storm-watch says the storm has circled the spires since the lightning-vane split, and the bird that rides it has not come down. The vane at the Cloudspire's foot is split; three coil notches stand empty.",
  'legendary.moltres':
    "The hot-springs keeper says spring cannot come while the festival fire is cold, and the fire bird that migrates north with spring has not returned. The old mark on the cold hearth reads: when the crown is cold, carry the last ember to the rim.",
};

function parseQuest(questId: string): Extract<Quest, { kind: 'legendary-mythical' }> {
  const parsed = questSchema.parse(
    JSON.parse(
      readFileSync(
        path.join(repoRoot, `content/quests/quests/${questId}.json`),
        'utf8',
      ),
    ),
  );
  if (parsed.kind !== 'legendary-mythical') {
    throw new Error(`${questId} must be a Legendary/Mythical quest.`);
  }
  return parsed;
}

const QUESTS = new Map(
  BIRDS.map((bird) => [bird.questId, parseQuest(bird.questId)] as const),
);

function questFor(bird: BirdDesign) {
  const quest = QUESTS.get(bird.questId);
  if (quest === undefined) throw new Error('Missing parsed quest.');
  return quest;
}

function trialResult(
  bird: BirdDesign,
  flags: readonly string[],
  interactionId: string,
) {
  const snapshot = gameSnapshot({ flags });
  return runQuestHandler(
    {
      handlerId: bird.handlerId,
      ownerQuestId: bird.questId,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId,
    },
    PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
    PRODUCTION_QUEST_HANDLER_REGISTRY,
  );
}

function withFlags(snapshot: SaveSnapshot, added: readonly string[]): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    flags: [...new Set([...snapshot.flags, ...added])],
  });
}

function withSlot(
  snapshot: SaveSnapshot,
  speciesId: string,
  state: 'acquired' | 'unacquired',
): SaveSnapshot {
  const existing = snapshot.uniqueSlots.some((slot) => slot.speciesId === speciesId);
  const uniqueSlots = existing
    ? snapshot.uniqueSlots.map((slot) =>
        slot.speciesId === speciesId
          ? state === 'acquired'
            ? {
                speciesId,
                state: 'acquired' as const,
                ownerInstanceId: `${speciesId}-owner`,
              }
            : { speciesId, state: 'unacquired' as const }
          : slot,
      )
    : [
        ...snapshot.uniqueSlots,
        state === 'acquired'
          ? {
              speciesId,
              state: 'acquired' as const,
              ownerInstanceId: `${speciesId}-owner`,
            }
          : { speciesId, state: 'unacquired' as const },
      ];
  return replaceSaveBody(snapshot, { uniqueSlots });
}

function seeded(
  bird: BirdDesign,
  beatId: string,
  flags: readonly string[],
  slot: 'acquired' | 'unacquired' = 'unacquired',
): SaveSnapshot {
  const base = withSlot(gameSnapshot(), bird.speciesId, slot);
  return replaceSaveBody(base, {
    flags: [...flags],
    quests: { [bird.questId]: { status: 'active', beatId } },
  });
}

function leafConditions(value: any, out: any[] = []): any[] {
  if (value === null || typeof value !== 'object') return out;
  if (Array.isArray(value)) {
    for (const entry of value) leafConditions(entry, out);
    return out;
  }
  if ('all' in value) return leafConditions(value.all, out);
  if ('any' in value) return leafConditions(value.any, out);
  if ('not' in value) return leafConditions(value.not, out);
  out.push(value);
  return out;
}

function progressionConditions(quest: Extract<Quest, { kind: 'legendary-mythical' }>) {
  const conditions: any[] = [];
  for (const lead of quest.leads) {
    if (lead.condition !== undefined) conditions.push(lead.condition);
  }
  for (const beat of quest.beats) {
    for (const objective of beat.objectives) conditions.push(objective.doneWhen);
    if (beat.completeWhen !== undefined) conditions.push(beat.completeWhen);
  }
  return conditions;
}

describe('Generation I bird quest designs', () => {
  it('authors the accepted four beats, signature trials, form choices, and lair confrontations', () => {
    for (const bird of BIRDS) {
      const quest = questFor(bird);
      expect(quest).toMatchObject({
        id: bird.questId,
        kind: 'legendary-mythical',
        speciesId: bird.speciesId,
        journal: { lead: JOURNAL_LEADS[bird.questId] },
        uniqueEncounter: {
          speciesId: bird.speciesId,
          site: { lairId: bird.lairId },
          level: bird.level,
          acquisition: 'capture',
          formChoice: {
            groupId: bird.formGroup,
            options: [
              { formKey: bird.baseFormKey, flagId: bird.baseFlag },
              { formKey: bird.galarFormKey, flagId: bird.galarFlag },
            ],
          },
        },
      });
      expect(quest.leads.map((lead) => lead.kind).sort()).toEqual([
        'environmental',
        'social',
      ]);
      expect(quest.beats.map((beat) => beat.id)).toEqual([...bird.beatIds]);
      expect(quest.beats.map((beat) => beat.role)).toEqual([
        'lead',
        'trial',
        'trial',
        'confrontation',
      ]);
      expect(quest.beats.map((beat) => beat.title)).toEqual([...bird.beatTitles]);
      const signatures = quest.beats.filter((beat) => beat.signatureId !== undefined);
      expect(signatures).toHaveLength(1);
      expect(signatures[0]).toMatchObject({
        id: bird.signatureBeatId,
        signatureId: bird.signatureId,
      });
      expect(quest.beats[quest.beats.length - 1]?.objectives[0]?.doneWhen).toEqual({
        uniqueSlot: { speciesId: bird.speciesId, state: 'acquired' },
      });
      expect(quest.beats[quest.beats.length - 1]?.effects).toEqual(
        expect.arrayContaining([
          { acquireUnique: { speciesId: bird.speciesId } },
          { setFlag: bird.worldChangeFlag },
        ]),
      );
      expect(quest.beats[quest.beats.length - 1]?.id).toBe(bird.finalBeatId);
    }
  });

  it('delivers no item, currency, or other reward and no form-change item', () => {
    for (const bird of BIRDS) {
      const quest = questFor(bird);
      expect(quest.rewards ?? []).toEqual([]);
      expect(quest.handlerId).toBeUndefined();
      const effects = quest.beats.flatMap((beat) => beat.effects ?? []);
      expect(
        effects.some(
          (effect) => 'grantItem' in effect || 'grantMoney' in effect,
        ),
      ).toBe(false);
      expect(effects.some((effect) => 'recordDiscovery' in effect)).toBe(false);
      for (const beat of quest.beats) {
        expect(beat.handlerId).toBeUndefined();
      }
    }
  });

  it('keeps every progression condition on the quest own flags, own slot, or world facts', () => {
    const flagOwners = new Map<string, string>();
    const flags = JSON.parse(
      readFileSync(path.join(repoRoot, 'content/quests/flags.json'), 'utf8'),
    ) as { flags: { id: string; owner: string }[] };
    for (const flag of flags.flags) flagOwners.set(flag.id, flag.owner);

    for (const bird of BIRDS) {
      const quest = questFor(bird);
      const conditions = progressionConditions(quest);
      const serialized = JSON.stringify(conditions);
      expect(serialized).not.toContain('badgeAtLeast');
      expect(serialized).not.toContain('"badge"');
      expect(serialized).not.toContain('completionMark');
      expect(serialized).not.toContain('questStatus');

      for (const condition of conditions) {
        for (const leaf of leafConditions(condition)) {
          if ('uniqueSlot' in leaf) {
            expect(leaf.uniqueSlot.speciesId).toBe(bird.speciesId);
          }
          if ('flag' in leaf) {
            const owner = flagOwners.get(leaf.flag);
            expect(owner).toBeDefined();
            expect([bird.questId, 'world']).toContain(owner);
          }
          if ('countAtLeast' in leaf) {
            for (const flagId of leaf.countAtLeast.flags ?? []) {
              const owner = flagOwners.get(flagId);
              expect(owner).toBeDefined();
              expect([bird.questId, 'world']).toContain(owner);
            }
          }
        }
      }

      // Lead sources must be independent interactions that discover the quest.
      for (const lead of quest.leads) {
        if (!('interactionId' in lead.source)) {
          throw new Error('Bird leads are expected to use interactions.');
        }
        const interaction = JSON.parse(
          readFileSync(
            path.join(
              repoRoot,
              `content/quests/interactions/${lead.source.interactionId}.json`,
            ),
            'utf8',
          ),
        ) as { effects?: { discoverQuest?: string }[] };
        expect(
          interaction.effects?.some(
            (effect) => effect.discoverQuest === bird.questId,
          ),
        ).toBe(true);
      }
    }
  });
});

describe('Generation I bird signature trial handlers', () => {
  it('declares and implements one scoped, write-checked handler per species', () => {
    for (const bird of BIRDS) {
      const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
        (candidate) => candidate.id === bird.handlerId,
      );
      expect(declaration).toMatchObject({
        id: bird.handlerId,
        scope: bird.questId,
        milestone: 'M3',
        allowedEffectKinds: ['choose'],
      });
      expect([...(declaration?.allowedFlagWrites ?? [])].sort()).toEqual(
        bird.steps
          .flatMap((step) => [step.heldFlag, step.resetFlag])
          .sort(),
      );
      expect(typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[bird.handlerId]).toBe(
        'function',
      );
      expect(questFor(bird).beats[1]?.signatureId).toBe(bird.signatureId);
      expect(bird.signatureId).toBe(bird.handlerId);
    }
  });

  it('holds each trial step only in order and resets a wrong attempt', () => {
    for (const bird of BIRDS) {
      let flags: string[] = [];
      for (const step of bird.steps) {
        expect(
          trialResult(bird, flags, step.interactionId),
        ).toMatchObject({
          ok: true,
          effects: [{ choose: step.heldFlag }],
        });
        flags = [...flags, step.heldFlag];
      }

      // Every step is rejected when attempted before its predecessors.
      for (let index = 1; index < bird.steps.length; index += 1) {
        const step = bird.steps[index]!;
        const earlier = bird.steps
          .slice(0, index - 1)
          .map((candidate) => candidate.heldFlag);
        expect(trialResult(bird, earlier, step.interactionId)).toMatchObject({
          ok: true,
          effects: [{ choose: step.resetFlag }],
        });
      }
      // A later step already held sends an earlier attempt back to its reset.
      const first = bird.steps[0]!;
      expect(
        trialResult(bird, [bird.steps[1]!.heldFlag], first.interactionId),
      ).toMatchObject({ ok: true, effects: [{ choose: first.resetFlag }] });
      // An unknown interaction id does nothing.
      expect(trialResult(bird, [], 'not-a-trial-step')).toMatchObject({
        ok: true,
        effects: [],
      });
    }
  });

  it('rejects wrong scope, undeclared writes, undeclared effects, and missing handlers', () => {
    const bird = BIRDS[0]!;
    const snapshot = gameSnapshot();
    const invocation = (interactionId = bird.steps[0]!.interactionId) => ({
      handlerId: bird.handlerId,
      ownerQuestId: bird.questId,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId,
    });

    expect(
      runQuestHandler(
        { ...invocation(), ownerQuestId: 'legendary.zapdos' },
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
        PRODUCTION_QUEST_HANDLER_REGISTRY,
      ),
    ).toMatchObject({ ok: false, reason: 'scope-mismatch' });

    expect(
      runQuestHandler(
        { ...invocation(), handlerId: 'legendary.articuno.unknown' },
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
        PRODUCTION_QUEST_HANDLER_REGISTRY,
      ),
    ).toMatchObject({ ok: false, reason: 'handler-unregistered' });

    expect(
      runQuestHandler(
        invocation(),
        {},
        PRODUCTION_QUEST_HANDLER_REGISTRY,
      ),
    ).toMatchObject({ ok: false, reason: 'handler-unimplemented' });

    const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
      (candidate) => candidate.id === bird.handlerId,
    )!;
    expect(
      runQuestHandler(
        invocation(),
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
        [{ ...declaration, allowedFlagWrites: [] }],
      ),
    ).toMatchObject({ ok: false, reason: 'undeclared-flag-write' });
    expect(
      runQuestHandler(
        invocation(),
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
        [{ ...declaration, allowedEffectKinds: [] }],
      ),
    ).toMatchObject({ ok: false, reason: 'undeclared-effect' });
  });

  it('keeps the form choice exclusive and never grants the other branch', () => {
    for (const bird of BIRDS) {
      const flagGroups = {
        [bird.baseFlag]: bird.formGroup,
        [bird.galarFlag]: bird.formGroup,
      };

      const toGalar = applyQuestEffects(
        gameSnapshot(),
        [{ choose: bird.galarFlag }],
        { flagGroups },
      );
      if (!toGalar.ok) throw new Error('The Galarian choice did not apply.');
      expect(toGalar.snapshot.flags).toContain(bird.galarFlag);
      expect(toGalar.snapshot.flags).not.toContain(bird.baseFlag);

      const toBase = applyQuestEffects(
        toGalar.snapshot,
        [{ choose: bird.baseFlag }],
        { flagGroups },
      );
      if (!toBase.ok) throw new Error('The base choice did not apply.');
      expect(toBase.snapshot.flags).toContain(bird.baseFlag);
      expect(toBase.snapshot.flags).not.toContain(bird.galarFlag);
    }
  });
});

describe('Generation I bird runtime beats', () => {
  const definitionsFor = (bird: BirdDesign) => ({
    [bird.questId]: questFor(bird),
  });

  it('walks each bird from the lead through the trial, form lock, and capture', () => {
    for (const bird of BIRDS) {
      const definitions = definitionsFor(bird);
      let current = seeded(bird, bird.beatIds[0]!, bird.worldFlags);
      let result = advanceQuests(current, { questDefinitions: definitions });
      if (!result.ok) throw new Error(result.reason);
      expect(result.snapshot.quests[bird.questId]).toEqual({
        status: 'active',
        beatId: bird.beatIds[1],
      });

      current = withFlags(
        result.snapshot,
        bird.steps.map((step) => step.heldFlag),
      );
      result = advanceQuests(current, { questDefinitions: definitions });
      if (!result.ok) throw new Error(result.reason);
      expect(result.snapshot.quests[bird.questId]).toEqual({
        status: 'active',
        beatId: bird.formBeatId,
      });
      expect(result.snapshot.flags).toContain(bird.signatureFlag);

      // The form-choice beat does not complete until one form flag is chosen.
      const noForm = advanceQuests(result.snapshot, {
        questDefinitions: definitions,
      });
      if (!noForm.ok) throw new Error(noForm.reason);
      expect(noForm.events).toEqual([]);
      expect(noForm.snapshot.quests[bird.questId]).toEqual({
        status: 'active',
        beatId: bird.formBeatId,
      });

      current = withFlags(result.snapshot, [bird.baseFlag]);
      result = advanceQuests(current, { questDefinitions: definitions });
      if (!result.ok) throw new Error(result.reason);
      expect(result.snapshot.quests[bird.questId]).toEqual({
        status: 'active',
        beatId: bird.finalBeatId,
      });
      expect(result.snapshot.flags).toContain(bird.roomOpenFlag);

      // The confrontation does not close before the unique slot is filled.
      const notYet = advanceQuests(result.snapshot, {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      });
      if (!notYet.ok) throw new Error(notYet.reason);
      expect(notYet.events).toEqual([]);
      expect(notYet.snapshot.quests[bird.questId]).toEqual({
        status: 'active',
        beatId: bird.finalBeatId,
      });

      current = withSlot(result.snapshot, bird.speciesId, 'acquired');
      result = advanceQuests(current, {
        questDefinitions: definitions,
        acquireUnique: (snapshot) => snapshot,
      });
      if (!result.ok) throw new Error(result.reason);
      expect(result.snapshot.quests[bird.questId]).toEqual({
        status: 'complete',
        beatId: bird.finalBeatId,
      });
      expect(result.snapshot.flags).toContain(bird.worldChangeFlag);
      expect(result.events).toEqual([
        { type: 'beat-complete', questId: bird.questId, beatId: bird.finalBeatId },
        { type: 'quest-complete', questId: bird.questId },
      ]);
    }
  });
});

describe('real Generation I bird corpus through the QST rules', () => {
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
      counts: { quests: 118 },
    });
  });

  it('emits QST-UNIQUE when a bird confrontation loses acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/legendary.articuno.json'),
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
      'quests/legendary.articuno.json.beats[3].effects',
    );
  });

  it('emits QST-UNIQUE when a bird encounter level drifts from its lair band', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/legendary.zapdos.json'),
      (value) => {
        value.uniqueEncounter.level = 57;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.zapdos.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when a bird lead stops discovering the quest', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/moltres-hot-springs-keeper-talk.json',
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
      expect.stringContaining('quests/legendary.moltres.json.leads[0].source'),
    );
  });

  it('emits QST-HANDLER for an unregistered bird trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/articuno-keystone-first.json',
      ),
      (value) => {
        value.handlerId = 'legendary.articuno.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/articuno-keystone-first.json.handlerId',
    );
  });

  it('emits QST-HANDLER for a handler scoped to another bird quest', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/legendary.articuno.json'),
      (value) => {
        value.beats[1].handlerId = 'legendary.zapdos.struck-spire';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'quests/legendary.articuno.json.beats[1].handlerId',
    );
  });

  it('emits QST-FLAG when a bird trial handler stops producing its held flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'articuno-keystone-first',
      'articuno-keystone-second',
      'articuno-keystone-third',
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

  it('emits QST-FLAG when a form-choice flag leaves its exclusive group', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/flags.json'),
      (value) => {
        const flag = value.flags.find(
          (entry: any) => entry.id === 'legendary.articuno.form-base',
        );
        delete flag.group;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-FLAG',
      expect.stringContaining('articuno-two-roosts-script.json'),
    );
  });

  it('emits QST-GATE when a bird objective reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/legendary.articuno.json'),
      (value) => {
        value.beats[0].objectives[0].doneWhen = {
          all: [
            value.beats[0].objectives[0].doneWhen,
            { questStatus: 'side.orchard-second-harvest', status: 'complete' },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.articuno.json.beats[0].objectives[0].doneWhen.all[1].questStatus',
    );
  });
});
