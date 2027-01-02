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

const WO_CHIEN = 'legendary.wo-chien';
const CHIEN_PAO = 'legendary.chien-pao';
const TING_LU = 'legendary.ting-lu';
const CHI_YU = 'legendary.chi-yu';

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

const woChien = loadQuest('legendary.wo-chien.json');
const chienPao = loadQuest('legendary.chien-pao.json');
const tingLu = loadQuest('legendary.ting-lu.json');
const chiYu = loadQuest('legendary.chi-yu.json');
const quests = [woChien, chienPao, tingLu, chiYu] as const;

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

function step(interactionId: string, flagPrefix: string): TrialStepCase {
  return {
    interactionId,
    heldFlag: `${flagPrefix}-held`,
    resetFlag: `${flagPrefix}-unheld`,
  };
}

const TRIALS: readonly TrialCase[] = [
  {
    handlerId: 'legendary.wo-chien.scribes-last-line',
    questId: WO_CHIEN,
    groups: [
      [
        step('wo-chien-deed-greed', 'legendary.wo-chien.deed-greed'),
        step('wo-chien-deed-warning', 'legendary.wo-chien.deed-warning'),
        step('wo-chien-deed-fall', 'legendary.wo-chien.deed-fall'),
      ],
      [
        step('wo-chien-stake-one', 'legendary.wo-chien.stake-one'),
        step('wo-chien-stake-two', 'legendary.wo-chien.stake-two'),
        step('wo-chien-stake-three', 'legendary.wo-chien.stake-three'),
        step('wo-chien-stake-four', 'legendary.wo-chien.stake-four'),
      ],
      [
        step('wo-chien-pen-greed', 'legendary.wo-chien.pen-greed'),
        step('wo-chien-pen-warning', 'legendary.wo-chien.pen-warning'),
        step('wo-chien-pen-fall', 'legendary.wo-chien.pen-fall'),
      ],
    ],
  },
  {
    handlerId: 'legendary.chien-pao.hundred-ton-snow-play',
    questId: CHIEN_PAO,
    groups: [
      [
        step('chien-pao-second-half', 'legendary.chien-pao.second-half'),
        step('chien-pao-blade-memory', 'legendary.chien-pao.blade-memory'),
      ],
      [
        step('chien-pao-stake-one', 'legendary.chien-pao.stake-one'),
        step('chien-pao-stake-two', 'legendary.chien-pao.stake-two'),
        step('chien-pao-stake-three', 'legendary.chien-pao.stake-three'),
        step('chien-pao-stake-four', 'legendary.chien-pao.stake-four'),
      ],
      [
        step('chien-pao-slide-path-one', 'legendary.chien-pao.slide-path-one'),
        step('chien-pao-slide-path-two', 'legendary.chien-pao.slide-path-two'),
        step(
          'chien-pao-slide-path-three',
          'legendary.chien-pao.slide-path-three',
        ),
      ],
    ],
  },
  {
    handlerId: 'legendary.ting-lu.fissure-walk',
    questId: TING_LU,
    groups: [
      [
        step('ting-lu-stake-one', 'legendary.ting-lu.stake-one'),
        step('ting-lu-stake-two', 'legendary.ting-lu.stake-two'),
        step('ting-lu-stake-three', 'legendary.ting-lu.stake-three'),
        step('ting-lu-stake-four', 'legendary.ting-lu.stake-four'),
      ],
      [
        step(
          'ting-lu-fissure-bend-one',
          'legendary.ting-lu.fissure-bend-one',
        ),
        step(
          'ting-lu-fissure-bend-two',
          'legendary.ting-lu.fissure-bend-two',
        ),
        step(
          'ting-lu-fissure-bend-three',
          'legendary.ting-lu.fissure-bend-three',
        ),
      ],
    ],
  },
  {
    handlerId: 'legendary.chi-yu.jade-swim',
    questId: CHI_YU,
    groups: [
      [
        step('chi-yu-bidding-post-one', 'legendary.chi-yu.bidding-post-one'),
        step('chi-yu-bidding-post-two', 'legendary.chi-yu.bidding-post-two'),
        step(
          'chi-yu-bidding-post-three',
          'legendary.chi-yu.bidding-post-three',
        ),
      ],
      [
        step('chi-yu-stake-one', 'legendary.chi-yu.stake-one'),
        step('chi-yu-stake-two', 'legendary.chi-yu.stake-two'),
        step('chi-yu-stake-three', 'legendary.chi-yu.stake-three'),
        step('chi-yu-stake-four', 'legendary.chi-yu.stake-four'),
      ],
      [
        step('chi-yu-bridge-mark-one', 'legendary.chi-yu.bridge-mark-one'),
        step('chi-yu-bridge-mark-two', 'legendary.chi-yu.bridge-mark-two'),
        step('chi-yu-bridge-mark-three', 'legendary.chi-yu.bridge-mark-three'),
      ],
    ],
  },
];

const VESSEL_NOTE_FLAGS = [
  'legendary.ting-lu.vessel-note-held',
  'legendary.ting-lu.vessel-note-unheld',
];

const STEP_FLAGS = [
  ...TRIALS.flatMap((trial) =>
    trial.groups.flatMap((group) =>
      group.flatMap((candidate) => [candidate.heldFlag, candidate.resetFlag]),
    ),
  ),
  ...VESSEL_NOTE_FLAGS,
];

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
  [WO_CHIEN]: [
    'world.wo-chien.orchard-keeper-heard',
    'world.wo-chien.dead-leaf-rings-read',
    'world.wo-chien.wither-tablet-recovered',
    'world.wo-chien.deeds-read',
  ],
  [CHIEN_PAO]: [
    'world.chien-pao.avalanche-watch-heard',
    'world.chien-pao.cracked-seal-seen',
    'world.chien-pao.first-sword-half',
    'world.chien-pao.slide-scars-read',
  ],
  [TING_LU]: [
    'world.ting-lu.works-engineer-heard',
    'world.ting-lu.fault-found',
    'world.ting-lu.vessel-seen',
  ],
  [CHI_YU]: [
    'world.chi-yu.spring-keeper-heard',
    'world.chi-yu.collector-heard',
    'world.chi-yu.lava-lake-seen',
    'world.chi-yu.jade-glint-seen',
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
      readonly lairId: string;
      readonly beats: readonly string[];
      readonly signatureBeat: string;
      readonly signatureId: string;
      readonly finalBeat: string;
      readonly finalFlags: readonly string[];
      readonly secondBeat: string;
      readonly secondGroup: readonly TrialStepCase[] | null;
      readonly thirdBeat: string;
      readonly thirdGroup: readonly TrialStepCase[];
      readonly fourthBeat: string;
      readonly fourthGroup: readonly TrialStepCase[];
      readonly thirdEffects: readonly string[];
      readonly fourthEffects: readonly string[];
    }
  >
> = {
  [WO_CHIEN]: {
    journal:
      "The orchard-keeper says the Overgrown Temple's canopy is withering in perfect rings. At the rings' center lies a buried tablet of the Gilded King's deeds — and its last line has been gnawed away. The dig-camp epigrapher reads the three lines and says the old Grasswither Shrine lies beneath the temple, its outer seal held by four shrine-stakes.",
    level: 32,
    lairId: 'overgrown-temple-lair',
    beats: [
      'withering-rings',
      'scribes-deeds',
      'four-shrine-stakes',
      'scribes-last-line',
      'grasswither-shrine',
    ],
    signatureBeat: 'scribes-last-line',
    signatureId: 'legendary.wo-chien.scribes-last-line',
    finalBeat: 'grasswither-shrine',
    finalFlags: ['legendary.wo-chien.canopy-regrows'],
    secondBeat: 'scribes-deeds',
    secondGroup: TRIALS[0]!.groups[0]!,
    thirdBeat: 'four-shrine-stakes',
    thirdGroup: TRIALS[0]!.groups[1]!,
    fourthBeat: 'scribes-last-line',
    fourthGroup: TRIALS[0]!.groups[2]!,
    thirdEffects: ['legendary.wo-chien.outer-court-revealed'],
    fourthEffects: [
      'legendary.wo-chien.scribes-last-line',
      'legendary.wo-chien.grasswither-shrine-open',
    ],
  },
  [CHIEN_PAO]: {
    journal:
      "The avalanche-watch says the slides have been coming down 'in play' — curling away at the last moment — since the Icerend Shrine's seal cracked. Two broken blade-halves lie out on the snow-field, and something has been sliding the snow for fun.",
    level: 36,
    lairId: 'ice-caves-lair',
    beats: [
      'playful-avalanche',
      'other-half',
      'four-shrine-stakes',
      'hundred-ton-snow-play',
      'icerend-shrine',
    ],
    signatureBeat: 'hundred-ton-snow-play',
    signatureId: 'legendary.chien-pao.hundred-ton-snow-play',
    finalBeat: 'icerend-shrine',
    finalFlags: ['legendary.chien-pao.slides-still'],
    secondBeat: 'other-half',
    secondGroup: TRIALS[1]!.groups[0]!,
    thirdBeat: 'four-shrine-stakes',
    thirdGroup: TRIALS[1]!.groups[1]!,
    fourthBeat: 'hundred-ton-snow-play',
    fourthGroup: TRIALS[1]!.groups[2]!,
    thirdEffects: ['legendary.chien-pao.stake-sites-shown'],
    fourthEffects: [
      'legendary.chien-pao.hundred-ton-snow-play',
      'legendary.chien-pao.icerend-shrine-open',
    ],
  },
  [TING_LU]: {
    journal:
      "The works-engineer says the Spoil Mines' ground has begun to split under the old shafts, and a cracked ritual vessel is wedged in the newest fault. Four old stakes stand along the crack, and the vessel's broken sides ring with three different fears.",
    level: 22,
    lairId: 'spoil-mines-lair',
    beats: [
      'splitting-ground',
      'vessels-note',
      'four-shrine-stakes',
      'fissure-walk',
      'groundblight-shrine',
    ],
    signatureBeat: 'fissure-walk',
    signatureId: 'legendary.ting-lu.fissure-walk',
    finalBeat: 'groundblight-shrine',
    finalFlags: ['legendary.ting-lu.fault-knits'],
    secondBeat: 'vessels-note',
    secondGroup: null,
    thirdBeat: 'four-shrine-stakes',
    thirdGroup: TRIALS[2]!.groups[0]!,
    fourthBeat: 'fissure-walk',
    fourthGroup: TRIALS[2]!.groups[1]!,
    thirdEffects: ['legendary.ting-lu.stake-order-learned'],
    fourthEffects: [
      'legendary.ting-lu.fissure-walk',
      'legendary.ting-lu.groundblight-shrine-open',
    ],
  },
  [CHI_YU]: {
    journal:
      "The spring-keeper says the caldera's springs are failing and the Lava Tubes' old lake has begun to run. A pair of jade beads is being bid over at the bathhouse, and the collectors who have touched them cannot stop bidding.",
    level: 28,
    lairId: 'lava-tubes-lair',
    beats: [
      'jade-bidding',
      'cooled-auction',
      'four-shrine-stakes',
      'jade-swim',
      'firescourge-shrine',
    ],
    signatureBeat: 'jade-swim',
    signatureId: 'legendary.chi-yu.jade-swim',
    finalBeat: 'firescourge-shrine',
    finalFlags: ['legendary.chi-yu.springs-return'],
    secondBeat: 'cooled-auction',
    secondGroup: TRIALS[3]!.groups[0]!,
    thirdBeat: 'four-shrine-stakes',
    thirdGroup: TRIALS[3]!.groups[1]!,
    fourthBeat: 'jade-swim',
    fourthGroup: TRIALS[3]!.groups[2]!,
    thirdEffects: ['legendary.chi-yu.beads-recovered'],
    fourthEffects: [
      'legendary.chi-yu.jade-swim',
      'legendary.chi-yu.firescourge-shrine-open',
    ],
  },
};

describe('Gen IX-A authored Legendary content', () => {
  for (const [quest, slug, title] of [
    [woChien, 'wo-chien', "The Scribe's Last Line"],
    [chienPao, 'chien-pao', 'The Hundred-Ton Snow Play'],
    [tingLu, 'ting-lu', 'The Fissure Walk'],
    [chiYu, 'chi-yu', 'The Jade Swim'],
  ] as const) {
    it(`authors ${quest.id} as five ordered beats with its accepted signature and site`, () => {
      const expected = LEAD_PROGRESSION[quest.id]!;
      expect(quest).toMatchObject({
        id: quest.id,
        kind: 'legendary-mythical',
        speciesId: slug,
        title,
        journal: { lead: expected.journal },
        uniqueEncounter: {
          speciesId: slug,
          site: { lairId: expected.lairId },
          level: expected.level,
          acquisition: 'capture',
        },
      });
      expect(quest.beats.map((beat) => beat.id)).toEqual(expected.beats);
      expect(quest.beats.map((beat) => beat.role)).toEqual([
        'lead',
        'trial',
        'trial',
        'trial',
        'confrontation',
      ]);
      expect(quest.beats[3]?.signatureId).toBe(expected.signatureId);
      expect(quest.beats[4]?.objectives[0]?.doneWhen).toEqual({
        uniqueSlot: { speciesId: slug, state: 'acquired' },
      });
      expect(quest.beats[4]?.effects).toEqual(
        expect.arrayContaining([
          { acquireUnique: { speciesId: slug } },
          { setFlag: expected.finalFlags[0] },
        ]),
      );
      expect(quest.leads.some((lead) => lead.kind === 'social')).toBe(true);
      expect(quest.leads.some((lead) => lead.kind === 'environmental')).toBe(
        true,
      );
    });
  }

  it('declares only the accepted leads and discovers each from its source', () => {
    const expectedLeads: Readonly<Record<string, readonly string[]>> = {
      [WO_CHIEN]: ['merrin-talk', 'quill-talk', 'wo-chien-dead-leaf-rings'],
      [CHIEN_PAO]: ['pell-talk', 'chien-pao-seal-stone'],
      [TING_LU]: ['hollis-talk', 'ting-lu-fresh-fissure'],
      [CHI_YU]: ['rhea-talk', 'nell-talk', 'chi-yu-lava-lake'],
    };
    for (const quest of quests) {
      expect(
        quest.leads.map((lead) =>
          'interactionId' in lead.source
            ? lead.source.interactionId
            : lead.source.discoveryId,
        ),
      ).toEqual(expectedLeads[quest.id]);
      for (const lead of quest.leads) {
        const source = lead.source;
        if (!('interactionId' in source)) continue;
        const interaction = JSON.parse(
          readFileSync(
            path.join(
              repoRoot,
              `content/quests/interactions/${source.interactionId}.json`,
            ),
            'utf8',
          ),
        );
        expect(
          (interaction.effects ?? []).some(
            (effect: any) => effect.discoverQuest === quest.id,
          ),
          `${quest.id}/${source.interactionId}`,
        ).toBe(true);
      }
    }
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
    }
  });
});

describe('Gen IX-A code-owned handlers', () => {
  it('declares and implements every species handler with scoped writes', () => {
    const expected = TRIALS.map((trial) => ({
      id: trial.handlerId,
      scope: trial.questId,
      flags: trial.groups.flatMap((group) =>
        group.flatMap((candidate) => [
          candidate.heldFlag,
          candidate.resetFlag,
        ]),
      ),
    }));
    const tingLu = expected.find(
      (entry) => entry.scope === TING_LU,
    )!;
    tingLu.flags.push(...VESSEL_NOTE_FLAGS);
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

  it('holds only the greed side of the Ting-Lu vessel note and resets the wrong sides', () => {
    for (const interactionId of [
      'ting-lu-vessel-hunger',
      'ting-lu-vessel-darkness',
    ]) {
      expect(
        trialResult(
          'legendary.ting-lu.fissure-walk',
          TING_LU,
          [],
          interactionId,
        ),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: 'legendary.ting-lu.vessel-note-unheld' }],
      });
    }
    expect(
      trialResult(
        'legendary.ting-lu.fissure-walk',
        TING_LU,
        [],
        'ting-lu-vessel-greed',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.ting-lu.vessel-note-held' }],
    });
  });

  it('clears a held step through its exclusive group when a reset is chosen', () => {
    const snapshot = gameSnapshot({
      flags: [
        'legendary.wo-chien.deed-greed-held',
        'legendary.wo-chien.deed-warning-held',
      ],
    });
    const applied = applyQuestEffects(
      snapshot,
      [{ choose: 'legendary.wo-chien.deed-greed-unheld' }],
      {
        flagGroups: {
          'legendary.wo-chien.deed-greed-held': 'wo-chien-deed-greed',
          'legendary.wo-chien.deed-greed-unheld': 'wo-chien-deed-greed',
        },
      },
    );
    if (!applied.ok) throw new Error('The reset effect did not apply.');
    expect(applied.snapshot.flags).toContain(
      'legendary.wo-chien.deed-greed-unheld',
    );
    expect(applied.snapshot.flags).not.toContain(
      'legendary.wo-chien.deed-greed-held',
    );
    expect(applied.snapshot.flags).toContain(
      'legendary.wo-chien.deed-warning-held',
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
      id: 'legendary.wo-chien.test-guard',
      scope: WO_CHIEN,
      milestone: 'M3' as const,
      allowedFlagWrites: [],
      allowedEffectKinds: [],
    };
    const snapshot = gameSnapshot();
    const invocation = {
      handlerId: declaration.id,
      ownerQuestId: WO_CHIEN,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId: 'wo-chien-deed-greed',
    };
    const implementation = () => [
      { setFlag: 'legendary.wo-chien.canopy-regrows' as const },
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

describe('Gen IX-A beat progression', () => {
  const definitions = {
    [WO_CHIEN]: woChien,
    [CHIEN_PAO]: chienPao,
    [TING_LU]: tingLu,
    [CHI_YU]: chiYu,
  };

  function seed(
    questId: string,
    beatId: string,
    flags: readonly string[],
  ): SaveSnapshot {
    let base = gameSnapshot();
    for (const speciesId of ['wo-chien', 'chien-pao', 'ting-lu', 'chi-yu']) {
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

  it('walks Wo-Chien from the withering rings through the Scribe’s Last Line to the capture', () => {
    let result = advance(
      seed(WO_CHIEN, 'withering-rings', LEAD_FLAGS[WO_CHIEN]!),
    );
    expect(result.snapshot.quests[WO_CHIEN]).toEqual({
      status: 'active',
      beatId: 'scribes-deeds',
    });

    result = advance(
      withFlags(
        result.snapshot,
        groupHeld(LEAD_PROGRESSION[WO_CHIEN]!.secondGroup!),
      ),
    );
    expect(result.snapshot.quests[WO_CHIEN]).toEqual({
      status: 'active',
      beatId: 'four-shrine-stakes',
    });
    expect(result.snapshot.flags).toContain(
      'legendary.wo-chien.outer-court-revealed',
    );

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[WO_CHIEN]!.thirdGroup)),
    );
    expect(result.snapshot.quests[WO_CHIEN]).toEqual({
      status: 'active',
      beatId: 'scribes-last-line',
    });
    expect(result.snapshot.flags).toContain('legendary.wo-chien.outer-seal-open');

    result = advance(
      withFlags(
        result.snapshot,
        groupHeld(LEAD_PROGRESSION[WO_CHIEN]!.fourthGroup),
      ),
    );
    expect(result.snapshot.quests[WO_CHIEN]).toEqual({
      status: 'active',
      beatId: 'grasswither-shrine',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.wo-chien.scribes-last-line',
        'legendary.wo-chien.grasswither-shrine-open',
      ]),
    );

    result = advance(
      withUniqueSlot(result.snapshot, 'wo-chien', 'acquired'),
      true,
    );
    expect(result.snapshot.quests[WO_CHIEN]).toEqual({
      status: 'complete',
      beatId: 'grasswither-shrine',
    });
    expect(result.snapshot.flags).toContain('legendary.wo-chien.canopy-regrows');
    expect(result.events).toEqual([
      { type: 'beat-complete', questId: WO_CHIEN, beatId: 'grasswither-shrine' },
      { type: 'quest-complete', questId: WO_CHIEN },
    ]);

    const notYet = advance(seed(WO_CHIEN, 'grasswither-shrine', []), true);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[WO_CHIEN]).toEqual({
      status: 'active',
      beatId: 'grasswither-shrine',
    });
  });

  it('walks Chien-Pao from the playful avalanche through the Hundred-Ton Snow Play to the capture', () => {
    let result = advance(
      seed(CHIEN_PAO, 'playful-avalanche', LEAD_FLAGS[CHIEN_PAO]!),
    );
    expect(result.snapshot.quests[CHIEN_PAO]).toEqual({
      status: 'active',
      beatId: 'other-half',
    });

    result = advance(
      withFlags(
        result.snapshot,
        groupHeld(LEAD_PROGRESSION[CHIEN_PAO]!.secondGroup!),
      ),
    );
    expect(result.snapshot.quests[CHIEN_PAO]).toEqual({
      status: 'active',
      beatId: 'four-shrine-stakes',
    });
    expect(result.snapshot.flags).toContain('legendary.chien-pao.stake-sites-shown');

    result = advance(
      withFlags(
        result.snapshot,
        groupHeld(LEAD_PROGRESSION[CHIEN_PAO]!.thirdGroup),
      ),
    );
    expect(result.snapshot.quests[CHIEN_PAO]).toEqual({
      status: 'active',
      beatId: 'hundred-ton-snow-play',
    });
    expect(result.snapshot.flags).toContain('legendary.chien-pao.outer-seal-open');

    result = advance(
      withFlags(
        result.snapshot,
        groupHeld(LEAD_PROGRESSION[CHIEN_PAO]!.fourthGroup),
      ),
    );
    expect(result.snapshot.quests[CHIEN_PAO]).toEqual({
      status: 'active',
      beatId: 'icerend-shrine',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.chien-pao.hundred-ton-snow-play',
        'legendary.chien-pao.icerend-shrine-open',
      ]),
    );

    result = advance(
      withUniqueSlot(result.snapshot, 'chien-pao', 'acquired'),
      true,
    );
    expect(result.snapshot.quests[CHIEN_PAO]).toEqual({
      status: 'complete',
      beatId: 'icerend-shrine',
    });
    expect(result.snapshot.flags).toContain('legendary.chien-pao.slides-still');
  });

  it('walks Ting-Lu from the splitting ground through the Fissure Walk to the capture', () => {
    let result = advance(
      seed(TING_LU, 'splitting-ground', LEAD_FLAGS[TING_LU]!),
    );
    expect(result.snapshot.quests[TING_LU]).toEqual({
      status: 'active',
      beatId: 'vessels-note',
    });

    result = advance(
      withFlags(result.snapshot, ['legendary.ting-lu.vessel-note-held']),
    );
    expect(result.snapshot.quests[TING_LU]).toEqual({
      status: 'active',
      beatId: 'four-shrine-stakes',
    });
    expect(result.snapshot.flags).toContain('legendary.ting-lu.stake-order-learned');

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[TING_LU]!.thirdGroup)),
    );
    expect(result.snapshot.quests[TING_LU]).toEqual({
      status: 'active',
      beatId: 'fissure-walk',
    });
    expect(result.snapshot.flags).toContain('legendary.ting-lu.outer-seal-open');

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[TING_LU]!.fourthGroup)),
    );
    expect(result.snapshot.quests[TING_LU]).toEqual({
      status: 'active',
      beatId: 'groundblight-shrine',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.ting-lu.fissure-walk',
        'legendary.ting-lu.groundblight-shrine-open',
      ]),
    );

    result = advance(
      withUniqueSlot(result.snapshot, 'ting-lu', 'acquired'),
      true,
    );
    expect(result.snapshot.quests[TING_LU]).toEqual({
      status: 'complete',
      beatId: 'groundblight-shrine',
    });
    expect(result.snapshot.flags).toContain('legendary.ting-lu.fault-knits');
  });

  it('walks Chi-Yu from the jade bidding through the Jade Swim to the capture', () => {
    let result = advance(seed(CHI_YU, 'jade-bidding', LEAD_FLAGS[CHI_YU]!));
    expect(result.snapshot.quests[CHI_YU]).toEqual({
      status: 'active',
      beatId: 'cooled-auction',
    });

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[CHI_YU]!.secondGroup!)),
    );
    expect(result.snapshot.quests[CHI_YU]).toEqual({
      status: 'active',
      beatId: 'four-shrine-stakes',
    });
    expect(result.snapshot.flags).toContain('legendary.chi-yu.beads-recovered');

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[CHI_YU]!.thirdGroup)),
    );
    expect(result.snapshot.quests[CHI_YU]).toEqual({
      status: 'active',
      beatId: 'jade-swim',
    });
    expect(result.snapshot.flags).toContain('legendary.chi-yu.outer-seal-open');

    result = advance(
      withFlags(result.snapshot, groupHeld(LEAD_PROGRESSION[CHI_YU]!.fourthGroup)),
    );
    expect(result.snapshot.quests[CHI_YU]).toEqual({
      status: 'active',
      beatId: 'firescourge-shrine',
    });
    expect(result.snapshot.flags).toEqual(
      expect.arrayContaining([
        'legendary.chi-yu.jade-swim',
        'legendary.chi-yu.firescourge-shrine-open',
      ]),
    );

    result = advance(
      withUniqueSlot(result.snapshot, 'chi-yu', 'acquired'),
      true,
    );
    expect(result.snapshot.quests[CHI_YU]).toEqual({
      status: 'complete',
      beatId: 'firescourge-shrine',
    });
    expect(result.snapshot.flags).toContain('legendary.chi-yu.springs-return');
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

describe('Gen IX-A validator mutations', () => {
  it('emits QST-UNIQUE when Wo-Chien drops acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, WO_CHIEN), (value) => {
      value.beats[4].effects = value.beats[4].effects.filter(
        (effect: any) => effect.acquireUnique === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.wo-chien.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when Chien-Pao drifts from the lair level rule', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, CHIEN_PAO), (value) => {
      value.uniqueEncounter.level = 35;
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.chien-pao.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when Ting-Lu loses its environmental lead source', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'ting-lu-fresh-fissure'), (value) => {
      value.effects = value.effects.filter(
        (effect: any) => effect.discoverQuest === undefined,
      );
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      'quests/legendary.ting-lu.json.leads[1].source',
    );
  });

  it('emits QST-HANDLER for an unregistered Wo-Chien trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(interactionPath(contentDir, 'wo-chien-deed-greed'), (value) => {
      value.handlerId = 'legendary.wo-chien.unknown';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/wo-chien-deed-greed.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Chi-Yu trial handler stops producing its flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'chi-yu-bidding-post-one',
      'chi-yu-bidding-post-two',
      'chi-yu-bidding-post-three',
      'chi-yu-stake-one',
      'chi-yu-stake-two',
      'chi-yu-stake-three',
      'chi-yu-stake-four',
      'chi-yu-bridge-mark-one',
      'chi-yu-bridge-mark-two',
      'chi-yu-bridge-mark-three',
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

  it('emits QST-GATE when Chien-Pao progression reads a badge', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, CHIEN_PAO), (value) => {
      value.beats[0].objectives[0].doneWhen = {
        all: [
          { flag: 'world.chien-pao.avalanche-watch-heard' },
          { badgeAtLeast: 1 },
        ],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.chien-pao.json.beats[0].objectives[0].doneWhen.all[1].badgeAtLeast',
    );
  });

  it('emits QST-GATE when Chi-Yu progression reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(questPath(contentDir, CHI_YU), (value) => {
      const existing = value.beats[0].objectives[0].doneWhen;
      value.beats[0].objectives[0].doneWhen = {
        all: [existing, { questStatus: WO_CHIEN, status: 'complete' }],
      };
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.chi-yu.json.beats[0].objectives[0].doneWhen.all[1].questStatus',
    );
  });

  it('emits QST-HANDLER when a handler declares a write outside its flag owner scope', () => {
    const contentDir = copyProductionContent();
    editJson(flagsPath(contentDir), (value) => {
      const flag = value.flags.find(
        (entry: any) => entry.id === 'legendary.wo-chien.deed-greed-held',
      );
      flag.owner = 'world';
    });
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'handlers.legendary.wo-chien.scribes-last-line.allowedFlagWrites[0]',
    );
  });
});
