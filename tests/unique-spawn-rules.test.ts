import { describe, expect, it } from 'vitest';
import {
  replaceSaveBody,
  type Quest,
  type RuntimeMapRecord,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  resolveActiveUniqueSpawns,
  type QuestCatalog,
} from '@pokeworld/application';
import {
  extendGameContent,
  gameSnapshot,
  testGameContent,
} from './support/game-content';

const QUEST_ID = 'mythical.test-bird';
const SPECIES_ID = 'unique-a';
const GALAR_FORM = 'unique-a-galar';

function gameWithGalarForm() {
  const base = testGameContent();
  const baseForm = base.progression.forms[SPECIES_ID]!;
  return extendGameContent(base, {
    forms: [
      {
        ...baseForm,
        key: GALAR_FORM,
        label: 'Unique A Galar',
        kind: 'regional',
        variantFlag: true,
      },
    ],
    formsBySpecies: {
      [SPECIES_ID]: [SPECIES_ID, GALAR_FORM],
    },
    variantFlagFormKeys: [GALAR_FORM],
  });
}

function testQuest(
  acquisition: 'capture' | 'gift' | 'choice' | 'evolution',
  formChoice?: NonNullable<
    Extract<Quest, { kind: 'legendary-mythical' }>['uniqueEncounter']['formChoice']
  >,
): Quest {
  return {
    id: QUEST_ID,
    kind: 'legendary-mythical',
    speciesId: SPECIES_ID,
    title: 'The Test Bird',
    journal: { lead: 'A unique species waits at the test site.' },
    leads: [
      {
        id: 'social-lead',
        kind: 'social',
        source: { interactionId: 'social-lead' },
      },
      {
        id: 'environmental-lead',
        kind: 'environmental',
        source: { interactionId: 'environmental-lead' },
      },
    ],
    beats: [
      {
        id: 'confrontation',
        title: 'The Test Bird',
        goal: 'Meet the unique species.',
        objectives: [
          {
            id: 'unique-acquired',
            text: 'Acquire the unique species',
            doneWhen: {
              uniqueSlot: { speciesId: SPECIES_ID, state: 'acquired' },
            },
          },
        ],
        effects: [{ acquireUnique: { speciesId: SPECIES_ID } }],
      },
    ],
    uniqueEncounter: {
      speciesId: SPECIES_ID,
      site: { lairId: 'test-lair' },
      level: 37,
      acquisition,
      ...(formChoice === undefined ? {} : { formChoice }),
    },
  };
}

function catalogFor(quest: Quest): QuestCatalog {
  return {
    contentVersion: 'sha256-test',
    quests: { [quest.id]: quest },
    discoveries: {},
    flags: [],
    flagGroups: {},
  };
}

function readySnapshot(quest: Quest, flags: readonly string[]): SaveSnapshot {
  const finalBeat = quest.beats[quest.beats.length - 1]!;
  return replaceSaveBody(gameSnapshot(), {
    quests: {
      [quest.id]: { status: 'active', beatId: finalBeat.id },
    },
    flags: [...flags],
  });
}

function uniqueMap(): Pick<RuntimeMapRecord, 'spawns'> {
  return {
    spawns: [
      {
        id: 'test-unique-node',
        role: 'unique',
        anchorId: 'test-unique-node',
        tileX: 2,
        tileY: 1,
        facing: 'down',
        referenceId: SPECIES_ID,
      },
    ],
  };
}

const formChoice = {
  groupId: 'test-bird-form',
  options: [
    { formKey: SPECIES_ID, flagId: 'world.test-bird.form-base' },
    { formKey: GALAR_FORM, flagId: 'world.test-bird.form-galar' },
  ],
};

describe('unique encounter formChoice runtime', () => {
  it('spawns the base or Galarian form selected by the quest option flag', () => {
    const game = gameWithGalarForm();
    const quest = testQuest('capture', formChoice);
    const catalog = catalogFor(quest);
    const map = uniqueMap();

    const base = resolveActiveUniqueSpawns({
      map,
      snapshot: readySnapshot(quest, ['world.test-bird.form-base']),
      catalog,
      game,
    });
    expect(base).toEqual([
      expect.objectContaining({
        questId: QUEST_ID,
        speciesId: SPECIES_ID,
        formKey: SPECIES_ID,
        level: 37,
      }),
    ]);

    const galar = resolveActiveUniqueSpawns({
      map,
      snapshot: readySnapshot(quest, ['world.test-bird.form-galar']),
      catalog,
      game,
    });
    expect(galar).toEqual([
      expect.objectContaining({
        questId: QUEST_ID,
        speciesId: SPECIES_ID,
        formKey: GALAR_FORM,
        level: 37,
      }),
    ]);
  });

  it('falls back to the species default form when no option flag is set', () => {
    const game = gameWithGalarForm();
    const quest = testQuest('capture', formChoice);
    const active = resolveActiveUniqueSpawns({
      map: uniqueMap(),
      snapshot: readySnapshot(quest, []),
      catalog: catalogFor(quest),
      game,
    });
    expect(active).toEqual([
      expect.objectContaining({
        speciesId: SPECIES_ID,
        formKey: game.save.species.find((species) => species.id === SPECIES_ID)!
          .defaultFormKey,
        level: 37,
      }),
    ]);
  });
});

describe('unique encounter acquisition runtime', () => {
  it.each(['gift', 'choice', 'evolution'] as const)(
    'never activates a role: unique node for a %s acquisition',
    (acquisition) => {
      const game = testGameContent();
      const quest = testQuest(acquisition);
      const map = uniqueMap();
      expect(map.spawns.some((spawn) => spawn.role === 'unique')).toBe(true);
      expect(
        resolveActiveUniqueSpawns({
          map,
          snapshot: readySnapshot(quest, []),
          catalog: catalogFor(quest),
          game,
        }),
      ).toEqual([]);
    },
  );

  it('still activates the capture route at the final beat', () => {
    const game = testGameContent();
    const quest = testQuest('capture');
    expect(
      resolveActiveUniqueSpawns({
        map: uniqueMap(),
        snapshot: readySnapshot(quest, []),
        catalog: catalogFor(quest),
        game,
      }),
    ).toHaveLength(1);
  });
});
