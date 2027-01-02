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

const SOLGALEO = 'legendary.solgaleo';
const LUNALA = 'legendary.lunala';
const NECROZMA = 'legendary.necrozma';
const MAGEARNA = 'mythical.magearna';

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

const solgaleo = loadQuest('legendary.solgaleo.json');
const lunala = loadQuest('legendary.lunala.json');
const necrozma = loadQuest('legendary.necrozma.json');
const magearna = loadQuest('mythical.magearna.json');
const quests = [solgaleo, lunala, necrozma, magearna] as const;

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
  readonly groups: readonly (readonly TrialStepCase[])[];
}

function step(
  interactionId: string,
  flagPrefix: string,
): TrialStepCase {
  return {
    interactionId,
    heldFlag: `${flagPrefix}-held`,
    resetFlag: `${flagPrefix}-unheld`,
  };
}

const TRIALS: readonly TrialCase[] = [
  {
    handlerId: 'legendary.solgaleo.sun-reed-dawn',
    questId: SOLGALEO,
    groups: [
      [
        step('solgaleo-sun-mirror-sunset', 'legendary.solgaleo.segment-sunset'),
        step('solgaleo-sun-mirror-eclipse', 'legendary.solgaleo.segment-eclipse'),
        step('solgaleo-sun-mirror-sunrise', 'legendary.solgaleo.segment-sunrise'),
      ],
      [
        step('solgaleo-dawn-stone-sunset', 'legendary.solgaleo.stone-sunset'),
        step('solgaleo-dawn-stone-eclipse', 'legendary.solgaleo.stone-eclipse'),
        step('solgaleo-dawn-stone-sunrise', 'legendary.solgaleo.stone-sunrise'),
      ],
    ],
  },
  {
    handlerId: 'legendary.lunala.moon-phase-vigil',
    questId: LUNALA,
    groups: [
      [
        step('lunala-moon-lens-new', 'legendary.lunala.lens-new'),
        step('lunala-moon-lens-half', 'legendary.lunala.lens-half'),
        step('lunala-moon-lens-full', 'legendary.lunala.lens-full'),
      ],
      [
        step('lunala-clock-new', 'legendary.lunala.clock-new'),
        step('lunala-clock-half', 'legendary.lunala.clock-half'),
        step('lunala-clock-full', 'legendary.lunala.clock-full'),
      ],
      [
        step('lunala-vigil-new', 'legendary.lunala.vigil-new'),
        step('lunala-vigil-half', 'legendary.lunala.vigil-half'),
        step('lunala-vigil-full', 'legendary.lunala.vigil-full'),
      ],
    ],
  },
  {
    handlerId: 'legendary.necrozma.prism-wound',
    questId: NECROZMA,
    groups: [
      [
        step('necrozma-prism-shelf', 'legendary.necrozma.shard-crystal'),
        step('necrozma-sun-lamp', 'legendary.necrozma.shard-sun'),
        step('necrozma-moon-lantern', 'legendary.necrozma.shard-moon'),
      ],
      [
        step('necrozma-gate-crystal', 'legendary.necrozma.gate-crystal'),
        step('necrozma-gate-sun', 'legendary.necrozma.gate-sun'),
        step('necrozma-gate-moon', 'legendary.necrozma.gate-moon'),
      ],
      [
        step('necrozma-wound-crystal', 'legendary.necrozma.wound-crystal'),
        step('necrozma-wound-sun', 'legendary.necrozma.wound-sun'),
        step('necrozma-wound-moon', 'legendary.necrozma.wound-moon'),
      ],
    ],
  },
  {
    handlerId: 'mythical.magearna.soul-heart-winding',
    questId: MAGEARNA,
    groups: [
      [
        step('magearna-chamber-gear', 'mythical.magearna.heart-gear'),
        step('magearna-chamber-spring', 'mythical.magearna.heart-spring'),
        step('magearna-chamber-core', 'mythical.magearna.heart-core'),
      ],
      [
        step('magearna-wind-gear', 'mythical.magearna.wind-gear'),
        step('magearna-wind-spring', 'mythical.magearna.wind-spring'),
        step('magearna-wind-core', 'mythical.magearna.wind-core'),
      ],
    ],
  },
];

const STEP_FLAGS = TRIALS.flatMap((trial) =>
  trial.groups.flatMap((group) => group.flatMap((candidate) => [candidate.heldFlag, candidate.resetFlag])),
);

function trialResult(
  handlerId: string,
  questId: string,
  flags: readonly string[],
  interactionId: string,
) {
  const snapshot = gameSnapshot({ flags });
  return runQuestHandler(
    {
      handlerId,
      ownerQuestId: questId,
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

const LEAD_FLAGS: Readonly<Record<string, readonly string[]>> = {
  [SOLGALEO]: [
    'world.solgaleo.hot-springs-keeper-heard',
    'world.solgaleo.dawn-stone-one-read',
    'world.solgaleo.dawn-stone-two-read',
    'world.solgaleo.dawn-stone-three-read',
    'world.solgaleo.sun-reed-niche-read',
  ],
  [LUNALA]: [
    'world.lunala.observatory-keeper-heard',
    'world.lunala.lunar-clock-read',
    'world.lunala.moon-lens-read',
  ],
  [NECROZMA]: [
    'world.necrozma.epigrapher-heard',
    'world.necrozma.dimming-lamps-read',
    'world.necrozma.light-ledger-read',
    'world.necrozma.light-debt-crystal',
    'world.necrozma.light-debt-sun',
    'world.necrozma.light-debt-moon',
  ],
  [MAGEARNA]: [
    'world.magearna.lock-keeper-heard',
    'world.magearna.lock-gate-read',
    'world.magearna.mount-gear-read',
    'world.magearna.mount-spring-read',
    'world.magearna.mount-core-read',
  ],
};

function groupHeld(group: readonly TrialStepCase[]): string[] {
  return group.map((candidate) => candidate.heldFlag);
}

const LEAD_PROGRESSION: Readonly<
  Record<
    string,
    {
      readonly journal: string;
      readonly level: number;
      readonly lairId?: string;
      readonly seamLayer?: string;
      readonly beats: readonly string[];
      readonly signatureBeat: string;
      readonly signatureId: string;
      readonly finalBeat: string;
      readonly finalFlags: readonly string[];
      readonly secondBeat: string;
      readonly secondGroup: readonly TrialStepCase[];
      readonly thirdBeat: string;
      readonly thirdGroup: readonly TrialStepCase[];
      readonly fourthBeat?: string;
      readonly fourthGroup?: readonly TrialStepCase[];
      readonly fourthObjectiveFlag?: string;
      readonly thirdEffects: readonly string[];
      readonly fourthEffects: readonly string[];
    }
  >
> = {
  [SOLGALEO]: {
    journal:
      'The hot-springs keeper says the caldera has not seen a proper dawn since the eclipse settled, and the three dawn-stones on the rim have gone cold. An empty niche beside them is shaped for a reed, and the old marks say the sun waits below.',
    level: 28,
    lairId: 'boiling-crown-lair',
    beats: [
      'long-eclipse',
      'three-sun-segments',
      'dawn-stones',
      'sun-reed-dawn',
      'sun-heart',
    ],
    signatureBeat: 'sun-reed-dawn',
    signatureId: 'legendary.solgaleo.sun-reed-dawn',
    finalBeat: 'sun-heart',
    finalFlags: ['legendary.solgaleo.caldera-warm'],
    secondBeat: 'three-sun-segments',
    secondGroup: TRIALS[0]!.groups[0]!,
    thirdBeat: 'dawn-stones',
    thirdGroup: TRIALS[0]!.groups[1]!,
    fourthBeat: 'sun-reed-dawn',
    fourthObjectiveFlag: 'legendary.solgaleo.sun-reed-restored',
    thirdEffects: ['legendary.solgaleo.eclipse-receding'],
    fourthEffects: [
      'legendary.solgaleo.eclipse-lifted',
      'legendary.solgaleo.sun-heart-open',
    ],
  },
  [LUNALA]: {
    journal:
      'The observatory keeper says the moon has not risen for three nights and the lunar clock stopped at the dark of the moon. Three moon-lenses on the terrace are askew, and the Moon-Stair below waits for a full light.',
    level: 44,
    lairId: 'lunar-solar-observatory-lair',
    beats: [
      'stopped-lunar-clock',
      'three-moon-lenses',
      'lunar-clock',
      'moon-phase-vigil',
      'moon-stair',
    ],
    signatureBeat: 'moon-phase-vigil',
    signatureId: 'legendary.lunala.moon-phase-vigil',
    finalBeat: 'moon-stair',
    finalFlags: ['legendary.lunala.moon-rises'],
    secondBeat: 'three-moon-lenses',
    secondGroup: TRIALS[1]!.groups[0]!,
    thirdBeat: 'lunar-clock',
    thirdGroup: TRIALS[1]!.groups[1]!,
    fourthBeat: 'moon-phase-vigil',
    fourthGroup: TRIALS[1]!.groups[2]!,
    thirdEffects: [
      'legendary.lunala.lunar-clock-running',
      'legendary.lunala.moonlight-restored',
    ],
    fourthEffects: ['legendary.lunala.moon-stair-open'],
  },
  [NECROZMA]: {
    journal:
      'The dig-camp epigrapher says the old lamp-stones have been dimming west-to-east for a season, and a cracked tablet speaks of a Blinding One whose light was stolen and now takes light to live. The tablet lists three places where the light pools.',
    level: 70,
    seamLayer: 'warp',
    beats: [
      'dimming-ledger',
      'three-light-shards',
      'warps-light-gate',
      'prism-wound',
      'prism-core',
    ],
    signatureBeat: 'prism-wound',
    signatureId: 'legendary.necrozma.prism-wound',
    finalBeat: 'prism-core',
    finalFlags: ['legendary.necrozma.light-steadied'],
    secondBeat: 'three-light-shards',
    secondGroup: TRIALS[2]!.groups[0]!,
    thirdBeat: 'warps-light-gate',
    thirdGroup: TRIALS[2]!.groups[1]!,
    fourthBeat: 'prism-wound',
    fourthGroup: TRIALS[2]!.groups[2]!,
    thirdEffects: [
      'legendary.necrozma.light-gate-crossed',
      'legendary.necrozma.prism-core-open',
    ],
    fourthEffects: [
      'legendary.necrozma.lights-returned',
      'legendary.necrozma.hunger-calmed',
    ],
  },
  [MAGEARNA]: {
    journal:
      "The lock-keeper says the old gate has never opened in living memory, though the lock-works still tick now and then. Three empty mounts stand around a strange automaton, and a winding key hangs beside them.",
    level: 14,
    lairId: 'sunken-lock-lair',
    beats: [
      'locks-sleeping-keeper',
      'three-clockwork-hearts',
      'soul-heart-winding',
      'lock-works',
    ],
    signatureBeat: 'soul-heart-winding',
    signatureId: 'mythical.magearna.soul-heart-winding',
    finalBeat: 'lock-works',
    finalFlags: ['mythical.magearna.clocks-running'],
    secondBeat: 'three-clockwork-hearts',
    secondGroup: TRIALS[3]!.groups[0]!,
    thirdBeat: 'soul-heart-winding',
    thirdGroup: TRIALS[3]!.groups[1]!,
    thirdEffects: [
      'mythical.magearna.soul-heart-restored',
      'mythical.magearna.lock-gate-open',
    ],
    fourthEffects: [],
  },
};

describe('Gen VII-C authored Legendary/Mythical content', () => {
  it('authors Solgaleo as five ordered beats with the Sun-Reed Dawn signature', () => {
    const expected = LEAD_PROGRESSION[SOLGALEO]!;
    expect(solgaleo).toMatchObject({
      id: SOLGALEO,
      kind: 'legendary-mythical',
      speciesId: 'solgaleo',
      title: 'The Sun-Reed Dawn',
      journal: { lead: expected.journal },
      uniqueEncounter: {
        speciesId: 'solgaleo',
        site: { lairId: expected.lairId },
        level: expected.level,
        acquisition: 'capture',
      },
    });
    expect(solgaleo.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'social',
    ]);
    expect(solgaleo.beats.map((beat) => beat.id)).toEqual(expected.beats);
    expect(solgaleo.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(solgaleo.beats[3]?.signatureId).toBe(expected.signatureId);
    expect(solgaleo.beats[4]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'solgaleo', state: 'acquired' },
    });
    expect(solgaleo.beats[4]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'solgaleo' } },
        { setFlag: 'legendary.solgaleo.caldera-warm' },
      ]),
    );
  });

  it('authors Lunala as five ordered beats with the Moon-Phase Vigil signature and evolution route', () => {
    const expected = LEAD_PROGRESSION[LUNALA]!;
    expect(lunala).toMatchObject({
      id: LUNALA,
      speciesId: 'lunala',
      title: 'The Moon-Phase Vigil',
      journal: { lead: expected.journal },
      uniqueEncounter: {
        speciesId: 'lunala',
        site: { lairId: expected.lairId },
        level: expected.level,
        acquisition: 'capture',
      },
    });
    expect(lunala.beats.map((beat) => beat.id)).toEqual(expected.beats);
    expect(lunala.beats[3]?.signatureId).toBe(expected.signatureId);
    expect(lunala.beats[4]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'lunala', state: 'acquired' },
    });
    expect(lunala.beats[4]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'lunala' } },
        { setFlag: 'legendary.lunala.moon-rises' },
      ]),
    );
  });

  it('authors Necrozma as five ordered beats with the Prism Wound signature in the Warp', () => {
    const expected = LEAD_PROGRESSION[NECROZMA]!;
    expect(necrozma).toMatchObject({
      id: NECROZMA,
      speciesId: 'necrozma',
      title: 'The Prism Wound',
      journal: { lead: expected.journal },
      uniqueEncounter: {
        speciesId: 'necrozma',
        site: { seamLayer: 'warp' },
        level: 70,
        acquisition: 'capture',
      },
    });
    expect(necrozma.beats.map((beat) => beat.id)).toEqual(expected.beats);
    expect(necrozma.beats[3]?.signatureId).toBe(expected.signatureId);
    expect(necrozma.beats[4]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'necrozma', state: 'acquired' },
    });
    expect(necrozma.beats[4]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'necrozma' } },
        { setFlag: 'legendary.necrozma.light-steadied' },
      ]),
    );
  });

  it('authors Magearna as a four-beat Mythical quest with the Soul-Heart Winding signature', () => {
    const expected = LEAD_PROGRESSION[MAGEARNA]!;
    expect(magearna).toMatchObject({
      id: MAGEARNA,
      kind: 'legendary-mythical',
      speciesId: 'magearna',
      title: 'The Soul-Heart Winding',
      journal: { lead: expected.journal },
      uniqueEncounter: {
        speciesId: 'magearna',
        site: { lairId: expected.lairId },
        level: expected.level,
        acquisition: 'capture',
      },
    });
    expect(magearna.beats.map((beat) => beat.id)).toEqual(expected.beats);
    expect(magearna.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(magearna.beats[2]?.signatureId).toBe(expected.signatureId);
    expect(magearna.beats[3]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'magearna', state: 'acquired' },
    });
    expect(magearna.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'magearna' } },
        { setFlag: 'mythical.magearna.clocks-running' },
      ]),
    );
  });

  it('keeps every final delivery free of inventory, moves, forms, Z-moves, or arc gates', () => {
    for (const quest of quests) {
      const serialized = JSON.stringify(quest);
      const label = quest.id;
      expect(serialized, label).not.toContain('grantItem');
      expect(serialized, label).not.toContain('grantMoney');
      expect(serialized, label).not.toContain('formChoice');
      expect(serialized, label).not.toContain('setCompletionMark');
      expect(serialized, label).not.toContain('Z-Move');
      expect(serialized, label).not.toContain('world.arc.');
      expect(serialized, label).not.toContain('Light Ledger');
      expect(quest.rewards ?? []).toEqual([]);
    }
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
      expect(serialized, label).not.toContain('Light Ledger');
      for (const beat of quest.beats) {
        for (const objective of beat.objectives) {
          const condition = objective.doneWhen;
          const serializedCondition = JSON.stringify(condition);
          expect(serializedCondition, label).not.toContain('completionMark');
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
          flagId.startsWith('legendary.') || flagId.startsWith('mythical.')
            ? flagId.split('.').slice(0, 2).join('.')
            : 'world',
        );
      }
    }
  });
});

describe('Gen VII-C code-owned handlers', () => {
  it('declares and implements every species handler with scoped writes', () => {
    const expected = TRIALS.map((trial) => ({
      id: trial.handlerId,
      scope: trial.questId,
      flags: [
        ...trial.groups.flatMap((group) =>
          group.flatMap((candidate) => [
            candidate.heldFlag,
            candidate.resetFlag,
          ]),
        ),
        ...(trial.questId === SOLGALEO
          ? ['legendary.solgaleo.sun-reed-restored']
          : []),
      ],
    }));
    for (const entry of expected) {
      const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
        (candidate) => candidate.id === entry.id,
      );
      expect(declaration).toMatchObject({
        scope: entry.scope,
        milestone: 'M3',
        allowedEffectKinds:
          entry.id === 'legendary.solgaleo.sun-reed-dawn'
            ? ['choose', 'setFlag']
            : ['choose'],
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
      for (const group of trial.groups) {
        for (let index = 0; index < group.length; index += 1) {
          const candidate = group[index]!;
          const heldBefore = group
            .slice(0, index)
            .map((earlier) => earlier.heldFlag);
          if (index > 0) {
            expect(
              trialResult(
                trial.handlerId,
                trial.questId,
                [],
                candidate.interactionId,
              ),
              `${trial.handlerId}/${candidate.interactionId} out of turn`,
            ).toMatchObject({
              ok: true,
              effects: [{ choose: candidate.resetFlag }],
            });
          }
          expect(
            trialResult(
              trial.handlerId,
              trial.questId,
              heldBefore,
              candidate.interactionId,
            ),
            `${trial.handlerId}/${candidate.interactionId} in order`,
          ).toMatchObject({
            ok: true,
            effects: [{ choose: candidate.heldFlag }],
          });
        }
        const first = group[0]!;
        const allHeld = group.map((candidate) => candidate.heldFlag);
        expect(
          trialResult(trial.handlerId, trial.questId, allHeld, first.interactionId),
          `${trial.handlerId}/repeat earlier step`,
        ).toMatchObject({
          ok: true,
          effects: [{ choose: first.resetFlag }],
        });
      }
    }
  });

  it('sets the Solgaleo Sun-Reed flag through the signature interaction handler', () => {
    expect(
      trialResult(
        'legendary.solgaleo.sun-reed-dawn',
        SOLGALEO,
        [],
        'solgaleo-sun-reed-dawn',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'legendary.solgaleo.sun-reed-restored' }],
    });
  });

  it('clears a held step through its exclusive group when a reset is chosen', () => {
    const snapshot = gameSnapshot({
      flags: [
        'legendary.lunala.vigil-new-held',
        'legendary.lunala.vigil-half-held',
      ],
    });
    const applied = applyQuestEffects(
      snapshot,
      [{ choose: 'legendary.lunala.vigil-new-unheld' }],
      {
        flagGroups: {
          'legendary.lunala.vigil-new-held': 'lunala-vigil-new',
          'legendary.lunala.vigil-new-unheld': 'lunala-vigil-new',
        },
      },
    );
    if (!applied.ok) throw new Error('The reset effect did not apply.');
    expect(applied.snapshot.flags).toContain(
      'legendary.lunala.vigil-new-unheld',
    );
    expect(applied.snapshot.flags).not.toContain(
      'legendary.lunala.vigil-new-held',
    );
    expect(applied.snapshot.flags).toContain(
      'legendary.lunala.vigil-half-held',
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
            interactionId: trial.groups[0]![0]!.interactionId,
          },
          PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
          PRODUCTION_QUEST_HANDLER_REGISTRY,
        ),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    }
  });

  it('guards undeclared effect kinds and flag writes', () => {
    const declaration = {
      id: 'legendary.solgaleo.test-guard',
      scope: SOLGALEO,
      milestone: 'M3' as const,
      allowedFlagWrites: [],
      allowedEffectKinds: [],
    };
    const snapshot = gameSnapshot();
    const invocation = {
      handlerId: declaration.id,
      ownerQuestId: SOLGALEO,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId: 'solgaleo-sun-mirror-sunset',
    };
    const implementation = () => [
      { setFlag: 'legendary.solgaleo.caldera-warm' as const },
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

describe('Gen VII-C beat progression', () => {
  const definitions = {
    [SOLGALEO]: solgaleo,
    [LUNALA]: lunala,
    [NECROZMA]: necrozma,
    [MAGEARNA]: magearna,
  };

  function seed(
    questId: string,
    beatId: string,
    flags: readonly string[],
  ): SaveSnapshot {
    let base = gameSnapshot();
    for (const speciesId of ['solgaleo', 'lunala', 'necrozma', 'magearna']) {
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

  it('walks Solgaleo from the long eclipse through the Sun-Reed Dawn to the capture', () => {
    let result = advance(seed(SOLGALEO, 'long-eclipse', LEAD_FLAGS[SOLGALEO]!));
    expect(result.snapshot.quests[SOLGALEO]).toEqual({
      status: 'active',
      beatId: 'three-sun-segments',
    });

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[SOLGALEO]!.secondGroup)),
    );
    expect(result.snapshot.quests[SOLGALEO]).toEqual({
      status: 'active',
      beatId: 'dawn-stones',
    });

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[SOLGALEO]!.thirdGroup)),
    );
    expect(result.snapshot.quests[SOLGALEO]).toEqual({
      status: 'active',
      beatId: 'sun-reed-dawn',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining(['legendary.solgaleo.eclipse-receding']),
    );

    result = advance(
      withFlags(result.snapshot, ['legendary.solgaleo.sun-reed-restored']),
    );
    expect(result.snapshot.quests[SOLGALEO]).toEqual({
      status: 'active',
      beatId: 'sun-heart',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.solgaleo.eclipse-lifted',
        'legendary.solgaleo.sun-heart-open',
      ]),
    );

    result = advance(
      withUniqueSlot(result.snapshot, 'solgaleo', 'acquired'),
      true,
    );
    expect(result.snapshot.quests[SOLGALEO]).toEqual({
      status: 'complete',
      beatId: 'sun-heart',
    });
    expect(result.snapshot.flags).toContain('legendary.solgaleo.caldera-warm');
    expect(result.events).toEqual([
      { type: 'beat-complete', questId: SOLGALEO, beatId: 'sun-heart' },
      { type: 'quest-complete', questId: SOLGALEO },
    ]);

    const notYet = advance(seed(SOLGALEO, 'sun-heart', []), true);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[SOLGALEO]).toEqual({
      status: 'active',
      beatId: 'sun-heart',
    });
  });

  it('walks Lunala from the stopped clock through the Moon-Phase Vigil to the capture', () => {
    let result = advance(seed(LUNALA, 'stopped-lunar-clock', LEAD_FLAGS[LUNALA]!));
    expect(result.snapshot.quests[LUNALA]).toEqual({
      status: 'active',
      beatId: 'three-moon-lenses',
    });

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[LUNALA]!.secondGroup)),
    );
    expect(result.snapshot.quests[LUNALA]).toEqual({
      status: 'active',
      beatId: 'lunar-clock',
    });

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[LUNALA]!.thirdGroup)),
    );
    expect(result.snapshot.quests[LUNALA]).toEqual({
      status: 'active',
      beatId: 'moon-phase-vigil',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.lunala.lunar-clock-running',
        'legendary.lunala.moonlight-restored',
      ]),
    );

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[LUNALA]!.fourthGroup!)),
    );
    expect(result.snapshot.quests[LUNALA]).toEqual({
      status: 'active',
      beatId: 'moon-stair',
    });
    expect(result.snapshot.flags).toContain('legendary.lunala.moon-stair-open');

    result = advance(
      withUniqueSlot(result.snapshot, 'lunala', 'acquired'),
      true,
    );
    expect(result.snapshot.quests[LUNALA]).toEqual({
      status: 'complete',
      beatId: 'moon-stair',
    });
    expect(result.snapshot.flags).toContain('legendary.lunala.moon-rises');
  });

  it('walks Necrozma from the dimming ledger through the Prism Wound to the capture', () => {
    let result = advance(seed(NECROZMA, 'dimming-ledger', LEAD_FLAGS[NECROZMA]!));
    expect(result.snapshot.quests[NECROZMA]).toEqual({
      status: 'active',
      beatId: 'three-light-shards',
    });

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[NECROZMA]!.secondGroup)),
    );
    expect(result.snapshot.quests[NECROZMA]).toEqual({
      status: 'active',
      beatId: 'warps-light-gate',
    });

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[NECROZMA]!.thirdGroup)),
    );
    expect(result.snapshot.quests[NECROZMA]).toEqual({
      status: 'active',
      beatId: 'prism-wound',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.necrozma.light-gate-crossed',
        'legendary.necrozma.prism-core-open',
      ]),
    );

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[NECROZMA]!.fourthGroup!)),
    );
    expect(result.snapshot.quests[NECROZMA]).toEqual({
      status: 'active',
      beatId: 'prism-core',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.necrozma.lights-returned',
        'legendary.necrozma.hunger-calmed',
      ]),
    );

    result = advance(
      withUniqueSlot(result.snapshot, 'necrozma', 'acquired'),
      true,
    );
    expect(result.snapshot.quests[NECROZMA]).toEqual({
      status: 'complete',
      beatId: 'prism-core',
    });
    expect(result.snapshot.flags).toContain('legendary.necrozma.light-steadied');
  });

  it('walks Magearna from the sleeping lock through the Soul-Heart Winding to the capture', () => {
    let result = advance(
      seed(MAGEARNA, 'locks-sleeping-keeper', LEAD_FLAGS[MAGEARNA]!),
    );
    expect(result.snapshot.quests[MAGEARNA]).toEqual({
      status: 'active',
      beatId: 'three-clockwork-hearts',
    });
    expect(result.snapshot.flags).toContain('mythical.magearna.lock-works-open');

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[MAGEARNA]!.secondGroup)),
    );
    expect(result.snapshot.quests[MAGEARNA]).toEqual({
      status: 'active',
      beatId: 'soul-heart-winding',
    });

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[MAGEARNA]!.thirdGroup)),
    );
    expect(result.snapshot.quests[MAGEARNA]).toEqual({
      status: 'active',
      beatId: 'lock-works',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'mythical.magearna.soul-heart-restored',
        'mythical.magearna.lock-gate-open',
      ]),
    );

    result = advance(
      withUniqueSlot(result.snapshot, 'magearna', 'acquired'),
      true,
    );
    expect(result.snapshot.quests[MAGEARNA]).toEqual({
      status: 'complete',
      beatId: 'lock-works',
    });
    expect(result.snapshot.flags).toContain('mythical.magearna.clocks-running');
  });

  it('completes the Solgaleo quest against an evolution-first owned Solgaleo', () => {
    let snapshot = seed(SOLGALEO, 'sun-reed-dawn', [
      'legendary.solgaleo.sun-reed-restored',
    ]);
    snapshot = withUniqueSlot(snapshot, 'solgaleo', 'acquired');
    const result = advance(snapshot, true);
    expect(result.snapshot.quests[SOLGALEO]).toEqual({
      status: 'complete',
      beatId: 'sun-heart',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.solgaleo.eclipse-lifted',
        'legendary.solgaleo.sun-heart-open',
        'legendary.solgaleo.caldera-warm',
      ]),
    );
  });

  it('completes the Lunala quest against an evolution-first owned Lunala', () => {
    let snapshot = seed(
      LUNALA,
      'moon-phase-vigil',
      groupHeld(LEAD_PROGRESSION[LUNALA]!.fourthGroup!),
    );
    snapshot = withUniqueSlot(snapshot, 'lunala', 'acquired');
    const result = advance(snapshot, true);
    expect(result.snapshot.quests[LUNALA]).toEqual({
      status: 'complete',
      beatId: 'moon-stair',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.lunala.moon-stair-open',
        'legendary.lunala.moon-rises',
      ]),
    );
  });
});

function questPath(contentDir: string, questId: string): string {
  return path.join(path.dirname(contentDir), 'quests/quests', `${questId}.json`);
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

describe('Gen VII-C validator mutations', () => {
  it('emits QST-UNIQUE when Solgaleo drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, SOLGALEO), (value) => {
      value.beats[4].effects = value.beats[4].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.solgaleo.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when Necrozma drifts from the Seam level rule', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, NECROZMA), (value) => {
      value.uniqueEncounter.level = 69;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.necrozma.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Lunala loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(
      interactionPath(contentDir, 'lunala-stopped-clock'),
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
      'quests/legendary.lunala.json.leads[1].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Magearna trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'magearna-chamber-gear'), (value) => {
      value.handlerId = 'mythical.magearna.unknown';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/magearna-chamber-gear.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Necrozma shard handler stops producing its held flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'necrozma-prism-shelf',
      'necrozma-sun-lamp',
      'necrozma-moon-lantern',
      'necrozma-gate-crystal',
      'necrozma-gate-sun',
      'necrozma-gate-moon',
      'necrozma-wound-crystal',
      'necrozma-wound-sun',
      'necrozma-wound-moon',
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

  it('emits QST-GATE when Magearna progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, MAGEARNA), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        all: [
          { flag: 'world.magearna.lock-keeper-heard' },
          { badgeAtLeast: 1 },
        ],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/mythical.magearna.json.beats[0].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-GATE when Solgaleo progression reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, SOLGALEO), (value) => {
      const existing = value.beats[0].objectives[0].doneWhen;
      value.beats[0].objectives[0].doneWhen = {
        all: [existing, { questStatus: LUNALA, status: 'complete' }],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.solgaleo.json.beats[0].objectives[0].doneWhen.all[1].questStatus',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) =>
          entry.id === 'mythical.magearna.heart-gear-held',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      expect.stringContaining('mythical.magearna.heart-gear-held'),
    );
  });
});
