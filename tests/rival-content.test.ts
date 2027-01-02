import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  RIVAL_BATTLE_MILESTONES,
  QUEST_FAMILY_IDS,
  interactionSchema,
  replaceSaveBody,
  resolveRivalBattleRoster,
  resolveRivalStarterCombatant,
  rivalBattleState,
  startingMoveIds,
  type RivalStarter,
} from '@pokeworld/core';
import {
  findRivalAt,
  loadDialogueCatalog,
  loadGameplayContent,
  loadQuestCatalog,
  loadRivalCatalog,
} from '@pokeworld/application';
import { runProductionValidation } from '@pokeworld/content-pipeline';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  productionContentPath,
  runCli,
} from './support/content-fixtures';
import { buildSaveFixture } from './support/save-fixture';
import { loadProductionSaveContent } from './support/save-content';

afterAll(cleanupTempDirs);

const RIVAL_FILE = 'design/rival-battles.json';
const WEN_FLAG = 'world.rival.wren-0.won';

function validateCopy(
  mutate: (rivals: any) => void,
  extra?: (contentDir: string) => void,
) {
  const contentDir = copyProductionContent();
  editJson(path.join(contentDir, RIVAL_FILE), mutate);
  extra?.(contentDir);
  const result = runCli('validate', ['--content-dir', contentDir]);
  return { result, report: JSON.parse(result.stdout), contentDir };
}

describe('rival battle content family', () => {
  it("authors Wren's 0-badge battle from the accepted rival data", async () => {
    const report = await runProductionValidation(productionContentPath);
    expect(report.ok).toBe(true);
    expect(report.counts.rivalBattles).toBe(1);

    const { session } = await loadProductionSaveContent();
    expect(await session.listRivalBattles()).toHaveLength(1);
    const rival = await session.getRivalBattle('rival-wren-0');
    expect(rival).toEqual({
      id: 'rival-wren-0',
      castId: 'wren',
      trainerName: 'Wren',
      badgeCount: 0,
      level: 5,
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      objectId: 'wren',
      winFlag: WEN_FLAG,
      ai: { tier: 'trainer' },
      partners: [
        {
          speciesId: 'pidgey',
          formKey: 'pidgey',
          level: 5,
          abilityId: 'keen-eye',
          natureId: 'jolly',
          moves: ['tackle', 'sand-attack'],
        },
      ],
    });
    // The accepted two-Pokémon team is one fixed partner plus the starter ace.
    expect(rival.partners).toHaveLength(1);
    expect(RIVAL_BATTLE_MILESTONES).toContainEqual({
      badgeCount: 0,
      level: 5,
      teamSize: 2,
    });
  });

  it('places Wren in Starter Town after the handoff with the accepted pre/post battle lines', async () => {
    const { session } = await loadProductionSaveContent();
    const town = await session.getMap('starter-town');
    expect(town.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'wren',
        interactionId: 'wren-battle',
        visibleWhenFlag: 'world.handoff-complete',
      }),
    );
    const archive = await session.getMap('starter-archive');
    expect(archive.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'wren',
        interactionId: 'wren-talk',
        hiddenWhenFlag: 'world.handoff-complete',
      }),
    );

    const battleInteraction = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'wren-battle',
      interactionSchema,
    );
    expect(battleInteraction).toMatchObject({
      handlerId: 'world.rival',
      scriptId: 'wren-battle-script',
      condition: {
        all: [
          { flag: 'world.handoff-complete' },
          {
            subArea: {
              zoneId: 'hearthplain',
              subAreaId: 'starter-town',
            },
          },
        ],
      },
    });
    const talkInteraction = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'wren-talk',
      interactionSchema,
    );
    expect(talkInteraction).toMatchObject({
      scriptId: 'wren-talk-script',
      condition: {
        subArea: {
          zoneId: 'hearthplain',
          subAreaId: 'starter-archive',
        },
      },
    });
    expect(talkInteraction.handlerId).toBeUndefined();

    const dialogue = await loadDialogueCatalog(session);
    const script = await dialogue.getScript('wren-battle-script');
    const afterWin = script.variants.find((variant) => variant.id === 'after-win');
    expect(afterWin?.condition).toEqual({ flag: WEN_FLAG });
    expect(afterWin?.statements).toEqual([
      {
        kind: 'line',
        speakerId: 'wren',
        text: "Ha! You're still ahead of me. I'll catch up.",
      },
    ]);
    const preBattle = script.variants.find(
      (variant) => variant.condition === undefined,
    );
    expect(preBattle?.statements).toEqual([
      {
        kind: 'line',
        speakerId: 'wren',
        text: "Hey, neighbor! Let's see who's kept up.",
      },
    ]);
    const talk = await dialogue.getScript('wren-talk-script');
    expect(talk.variants[0]?.statements[0]).toMatchObject({
      kind: 'line',
      speakerId: 'wren',
      text: 'My partner and I will be right behind you.\nTry not to let the grass get the better of you both.',
    });
  });

  it('does not gate any quest, badge, or completion condition on the rival win', async () => {
    const { session } = await loadProductionSaveContent();
    const quests = await loadQuestCatalog(session);
    expect(JSON.stringify(quests.quests)).not.toContain(WEN_FLAG);
    const rival = await session.getRivalBattle('rival-wren-0');
    expect(rival.badgeCount).toBe(0);
  });

  it('selects the next eligible rival battle when several share a site', async () => {
    const content = await loadProductionSaveContent();
    const catalog = await loadRivalCatalog(content.session);
    const first = catalog.rivals['rival-wren-0']!;
    const second = {
      ...first,
      id: 'rival-wren-2',
      badgeCount: 2,
      level: 16,
      winFlag: 'world.rival.wren-2.won',
    };
    const catalogWithSecond = {
      rivals: { ...catalog.rivals, [second.id]: second },
    };
    const target = {
      zoneId: 'hearthplain',
      subAreaId: 'starter-town',
      objectId: 'wren',
    };
    const base = buildSaveFixture(content);
    expect(findRivalAt(catalogWithSecond, target, base)?.id).toBe(
      'rival-wren-0',
    );
    const withBadges = replaceSaveBody(base, {
      progress: {
        ...base.progress,
        badges: ['badge-a', 'badge-b'],
      },
    });
    expect(findRivalAt(catalogWithSecond, target, withBadges)?.id).toBe(
      'rival-wren-0',
    );
    const firstWon = replaceSaveBody(withBadges, {
      flags: [...withBadges.flags, first.winFlag],
    });
    expect(findRivalAt(catalogWithSecond, target, firstWon)?.id).toBe(
      'rival-wren-2',
    );
  });

  it('resolves the fixed Pidgey partner and the rolled starter ace at the battle level', async () => {
    const { session } = await loadProductionSaveContent();
    const [rivalCatalog, game] = await Promise.all([
      loadRivalCatalog(session),
      loadGameplayContent(session),
    ]);
    const rival = rivalCatalog.rivals['rival-wren-0']!;
    const bulbasaur: RivalStarter = {
      speciesId: 'bulbasaur',
      formKey: 'bulbasaur',
      abilityId: 'overgrow',
      nature: 'modest',
      gender: 'male',
      level: 5,
    };
    const team = resolveRivalBattleRoster(rival, bulbasaur, game.progression);
    expect(team).toHaveLength(2);
    expect(team[0]).toEqual({
      speciesId: 'pidgey',
      formKey: 'pidgey',
      level: 5,
      abilityId: 'keen-eye',
      natureId: 'jolly',
      moves: ['tackle', 'sand-attack'],
    });
    expect(team[0]!.heldItemId).toBeUndefined();
    const ace = team[1]!;
    expect(ace).toMatchObject({
      speciesId: 'bulbasaur',
      formKey: 'bulbasaur',
      level: 5,
      abilityId: 'overgrow',
      natureId: 'modest',
      gender: 'male',
    });
    expect(ace.heldItemId).toBeUndefined();
    expect(ace.moves).toEqual(
      startingMoveIds(game.progression.forms.bulbasaur!.learnsetEntries, 5),
    );
  });

  it('takes the highest level-up evolution legal at the battle level and keeps the rolled nature', async () => {
    const { session } = await loadProductionSaveContent();
    const game = await loadGameplayContent(session);
    const bulbasaur: RivalStarter = {
      speciesId: 'bulbasaur',
      formKey: 'bulbasaur',
      abilityId: 'overgrow',
      nature: 'modest',
      gender: 'male',
      level: 5,
    };
    expect(
      resolveRivalStarterCombatant(bulbasaur, 5, game.progression),
    ).toMatchObject({ speciesId: 'bulbasaur', level: 5 });
    expect(
      resolveRivalStarterCombatant(bulbasaur, 16, game.progression),
    ).toMatchObject({ speciesId: 'ivysaur', level: 16, natureId: 'modest' });
    const venusaur = resolveRivalStarterCombatant(
      bulbasaur,
      32,
      game.progression,
    );
    expect(venusaur).toMatchObject({
      speciesId: 'venusaur',
      formKey: 'venusaur',
      level: 32,
      abilityId: 'overgrow',
      natureId: 'modest',
    });
    expect(venusaur.moves).toEqual(
      startingMoveIds(game.progression.forms.venusaur!.learnsetEntries, 32),
    );

    // An ability that changes through an evolution line is mapped by slot,
    // exactly as an owned Pokémon's ability is when it evolves.
    const caterpie: RivalStarter = {
      speciesId: 'caterpie',
      formKey: 'caterpie',
      abilityId: 'shield-dust',
      nature: 'jolly',
      gender: 'female',
      level: 5,
    };
    expect(
      resolveRivalStarterCombatant(caterpie, 7, game.progression),
    ).toMatchObject({
      speciesId: 'metapod',
      abilityId: 'shed-skin',
      natureId: 'jolly',
    });

    // A gender-conditioned branch follows the rolled gender.
    const maleBurmy: RivalStarter = {
      speciesId: 'burmy',
      formKey: 'burmy',
      abilityId: 'shed-skin',
      nature: 'calm',
      gender: 'male',
      level: 5,
    };
    expect(
      resolveRivalStarterCombatant(maleBurmy, 20, game.progression).speciesId,
    ).toBe('mothim');
    expect(
      resolveRivalStarterCombatant(
        { ...maleBurmy, gender: 'female' },
        20,
        game.progression,
      ).speciesId,
    ).toBe('wormadam');
  });

  it('is optional, deferrable, loss-preserving, and no-rematch after a win', async () => {
    const content = await loadProductionSaveContent();
    const base = buildSaveFixture(content);
    const rival = await content.session.getRivalBattle('rival-wren-0');
    expect(base.flags).not.toContain(WEN_FLAG);
    expect(rivalBattleState(base, rival)).toEqual({
      available: true,
      won: false,
      badgesMet: true,
      starterReady: true,
    });
    const won = replaceSaveBody(base, {
      flags: [...base.flags, WEN_FLAG],
    });
    expect(rivalBattleState(won, rival)).toEqual({
      available: false,
      won: true,
      badgesMet: true,
      starterReady: true,
    });
    expect(rivalBattleState({ ...base, rivalStarter: null }, rival)).toEqual({
      available: false,
      won: false,
      badgesMet: true,
      starterReady: false,
    });
    expect(
      rivalBattleState(base, { ...rival, badgeCount: 2 }),
    ).toMatchObject({ available: false, badgesMet: false });
  });
});

describe('rival battle validation', () => {
  it('rejects a badge count, level, or team size outside the accepted milestones', () => {
    const badge = validateCopy((rivals) => {
      rivals.records[0].badgeCount = 1;
    });
    expectIssue(
      badge.report,
      'RIVAL-BADGE-COUNT',
      `${RIVAL_FILE}.records.rival-wren-0.badgeCount`,
    );

    const level = validateCopy((rivals) => {
      rivals.records[0].level = 6;
      rivals.records[0].partners[0].level = 6;
    });
    expectIssue(
      level.report,
      'RIVAL-LEVEL',
      `${RIVAL_FILE}.records.rival-wren-0.level`,
    );

    const size = validateCopy((rivals) => {
      rivals.records[0].partners.push({ ...rivals.records[0].partners[0] });
    });
    expectIssue(
      size.report,
      'RIVAL-TEAM-SIZE',
      `${RIVAL_FILE}.records.rival-wren-0.partners`,
    );
  });

  it('rejects illegal partner moves, abilities, forms, and item rules', () => {
    const partner = validateCopy((rivals) => {
      const member = rivals.records[0].partners[0];
      member.abilityId = 'adaptability';
      member.natureId = 'not-a-nature';
      // Pidgey has no latest-generation learnset method for Spore.
      member.moves[1] = 'spore';
      member.heldItemId = 'silk-scarf';
    });
    expectIssue(
      partner.report,
      'RIVAL-ABILITY-ILLEGAL',
      `${RIVAL_FILE}.records.rival-wren-0.partners[0].abilityId`,
    );
    expectIssue(
      partner.report,
      'RIVAL-NATURE-UNKNOWN',
      `${RIVAL_FILE}.records.rival-wren-0.partners[0].natureId`,
    );
    expectIssue(
      partner.report,
      'RIVAL-MOVE-ILLEGAL',
      `${RIVAL_FILE}.records.rival-wren-0.partners[0].moves[1]`,
    );
    expectIssue(
      partner.report,
      'RIVAL-ITEM-RULE',
      `${RIVAL_FILE}.records.rival-wren-0.partners[0].heldItemId`,
    );

    const species = validateCopy((rivals) => {
      const member = rivals.records[0].partners[0];
      member.speciesId = 'not-a-species';
    });
    expectIssue(
      species.report,
      'RIVAL-SPECIES-UNKNOWN',
      `${RIVAL_FILE}.records.rival-wren-0.partners[0].speciesId`,
    );
  });

  it('accepts a latest-generation learnset move above the partner level', () => {
    const { result, report } = validateCopy((rivals) => {
      // Pidgey learns Gust at level 9; the accepted rule is not level-gated,
      // so the move is legal for the level 5 fixed partner.
      rivals.records[0].partners[0].moves[1] = 'gust';
    });
    expect(result.status).toBe(0);
    expect(report.ok).toBe(true);
  }, 420_000);

  it('rejects a non-Trainer AI, a missing win flag declaration, and an unbound handler', () => {
    const ai = validateCopy((rivals) => {
      rivals.records[0].ai.tier = 'boss';
    });
    expectIssue(
      ai.report,
      'RIVAL-SCHEMA',
      `${RIVAL_FILE}.records.0.ai.tier`,
    );

    const winFlag = validateCopy((rivals) => {
      rivals.records[0].winFlag = 'world.rival.other.won';
    });
    expectIssue(
      winFlag.report,
      'RIVAL-WIN-FLAG',
      `${RIVAL_FILE}.records.rival-wren-0.winFlag`,
    );

    const binding = copyProductionContent();
    editJson(
      path.join(
        path.dirname(binding),
        'quests/interactions/wren-battle.json',
      ),
      (interaction) => {
        delete interaction.handlerId;
      },
    );
    const result = runCli('validate', ['--content-dir', binding]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'RIVAL-BINDING',
      `${RIVAL_FILE}.records.rival-wren-0.objectId`,
    );
  });

  it('rejects a rival win flag that would refresh on rest', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/flags.json'),
      (flags) => {
        const flag = flags.flags.find((entry: any) => entry.id === WEN_FLAG);
        flag.refreshOnRest = true;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expectIssue(report, 'QST-FLAG', expect.stringContaining('flags.json'));
    expectIssue(
      report,
      'RIVAL-WIN-FLAG',
      `${RIVAL_FILE}.records.rival-wren-0.winFlag`,
    );
  });

});
