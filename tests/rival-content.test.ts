import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  RIVAL_BATTLE_MILESTONES,
  QUEST_FAMILY_IDS,
  castEntrySchema,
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
  loadLeagueCatalog,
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
const WREN_PRE_LINE = "Hey, neighbor! Let's see who's kept up.";
const WREN_POST_LINE = "Ha! You're still ahead of me. I'll catch up.";

/**
 * Wren's remaining four battles from the accepted #40 rival rows. The rolled
 * starter is the appended ace and is never authored in these records.
 */
const WREN_LATER_BATTLES = [
  {
    interactionId: 'wren-battle-2',
    scriptId: 'wren-battle-2-script',
    record: {
      id: 'rival-wren-2',
      castId: 'wren',
      trainerName: 'Wren',
      badgeCount: 2,
      level: 16,
      zoneId: 'harborline',
      subAreaId: 'market-port',
      objectId: 'wren',
      winFlag: 'world.rival.wren-2.won',
      ai: { tier: 'trainer' },
      partners: [
        {
          speciesId: 'pidgey',
          formKey: 'pidgey',
          level: 16,
          abilityId: 'keen-eye',
          natureId: 'jolly',
          moves: ['gust', 'quick-attack', 'sand-attack', 'tackle'],
        },
        {
          speciesId: 'herdier',
          formKey: 'herdier',
          level: 16,
          abilityId: 'intimidate',
          natureId: 'adamant',
          moves: ['retaliate', 'bite', 'leer', 'tackle'],
        },
      ],
    },
  },
  {
    interactionId: 'wren-battle-4',
    scriptId: 'wren-battle-4-script',
    record: {
      id: 'rival-wren-4',
      castId: 'wren',
      trainerName: 'Wren',
      badgeCount: 4,
      level: 27,
      zoneId: 'cinderworks',
      subAreaId: 'industrial-town',
      objectId: 'wren',
      winFlag: 'world.rival.wren-4.won',
      ai: { tier: 'trainer' },
      partners: [
        {
          speciesId: 'pidgeotto',
          formKey: 'pidgeotto',
          level: 27,
          abilityId: 'keen-eye',
          natureId: 'jolly',
          heldItemId: 'eviolite',
          moves: ['wing-attack', 'quick-attack', 'whirlwind', 'u-turn'],
        },
        {
          speciesId: 'herdier',
          formKey: 'herdier',
          level: 27,
          abilityId: 'intimidate',
          natureId: 'adamant',
          heldItemId: 'eviolite',
          moves: ['retaliate', 'play-rough', 'bite', 'baby-doll-eyes'],
        },
        {
          speciesId: 'dubwool',
          formKey: 'dubwool',
          level: 27,
          abilityId: 'fluffy',
          natureId: 'impish',
          heldItemId: 'sitrus-berry',
          moves: ['headbutt', 'double-kick', 'take-down', 'guard-split'],
        },
      ],
    },
  },
  {
    interactionId: 'wren-battle-6',
    scriptId: 'wren-battle-6-script',
    record: {
      id: 'rival-wren-6',
      castId: 'wren',
      trainerName: 'Wren',
      badgeCount: 6,
      level: 39,
      zoneId: 'cinder-caldera',
      subAreaId: 'hot-springs-town',
      objectId: 'wren',
      winFlag: 'world.rival.wren-6.won',
      ai: { tier: 'trainer' },
      partners: [
        {
          speciesId: 'pidgeot',
          formKey: 'pidgeot',
          level: 39,
          abilityId: 'keen-eye',
          natureId: 'jolly',
          heldItemId: 'sharp-beak',
          moves: ['air-slash', 'wing-attack', 'u-turn', 'roost'],
        },
        {
          speciesId: 'stoutland',
          formKey: 'stoutland',
          level: 39,
          abilityId: 'intimidate',
          natureId: 'adamant',
          heldItemId: 'silk-scarf',
          moves: ['retaliate', 'play-rough', 'crunch', 'thunder-fang'],
        },
        {
          speciesId: 'dubwool',
          formKey: 'dubwool',
          level: 39,
          abilityId: 'fluffy',
          natureId: 'impish',
          heldItemId: 'sitrus-berry',
          moves: ['headbutt', 'double-kick', 'take-down', 'reversal'],
        },
        {
          speciesId: 'talonflame',
          formKey: 'talonflame',
          level: 39,
          abilityId: 'flame-body',
          natureId: 'jolly',
          heldItemId: 'sharp-beak',
          moves: ['aerial-ace', 'flame-charge', 'acrobatics', 'agility'],
        },
      ],
    },
  },
  {
    interactionId: 'wren-battle-8',
    scriptId: 'wren-battle-8-script',
    record: {
      id: 'rival-wren-8',
      castId: 'wren',
      trainerName: 'Wren',
      badgeCount: 8,
      level: 55,
      zoneId: 'spireward',
      subAreaId: 'crown',
      objectId: 'wren',
      winFlag: 'world.rival.wren-8.won',
      ai: { tier: 'trainer' },
      partners: [
        {
          speciesId: 'pidgeot',
          formKey: 'pidgeot',
          level: 55,
          abilityId: 'keen-eye',
          natureId: 'jolly',
          heldItemId: 'sharp-beak',
          moves: ['air-slash', 'heat-wave', 'u-turn', 'roost'],
        },
        {
          speciesId: 'stoutland',
          formKey: 'stoutland',
          level: 55,
          abilityId: 'intimidate',
          natureId: 'adamant',
          heldItemId: 'silk-scarf',
          moves: ['retaliate', 'play-rough', 'crunch', 'thunder-fang'],
        },
        {
          speciesId: 'dubwool',
          formKey: 'dubwool',
          level: 55,
          abilityId: 'fluffy',
          natureId: 'impish',
          heldItemId: 'leftovers',
          moves: ['double-edge', 'headbutt', 'double-kick', 'cotton-guard'],
        },
        {
          speciesId: 'talonflame',
          formKey: 'talonflame',
          level: 55,
          abilityId: 'flame-body',
          natureId: 'jolly',
          heldItemId: 'sharp-beak',
          moves: ['brave-bird', 'flare-blitz', 'u-turn', 'roost'],
        },
        {
          speciesId: 'diggersby',
          formKey: 'diggersby',
          level: 55,
          abilityId: 'huge-power',
          natureId: 'adamant',
          heldItemId: 'life-orb',
          moves: ['earthquake', 'facade', 'swords-dance', 'quick-attack'],
        },
      ],
    },
  },
] as const;

const WREN_WIN_FLAGS = [
  WEN_FLAG,
  ...WREN_LATER_BATTLES.map((battle) => battle.record.winFlag),
] as const;

const BADGE_IDS = [
  'hearthplain-badge',
  'glimmerwood-badge',
  'sunscar-badge',
  'frostveil-badge',
  'skyreach-badge',
  'harborline-badge',
  'cinder-caldera-badge',
  'cinderworks-badge',
] as const;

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
    expect(report.counts.rivalBattles).toBe(5);

    const { session } = await loadProductionSaveContent();
    expect(await session.listRivalBattles()).toHaveLength(5);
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

  it("authors Wren's remaining four battles from the accepted rival data", async () => {
    const { session } = await loadProductionSaveContent();
    expect(
      (await session.listRivalBattles()).map((battle) => battle.id).sort(),
    ).toEqual([
      'rival-wren-0',
      'rival-wren-2',
      'rival-wren-4',
      'rival-wren-6',
      'rival-wren-8',
    ]);
    for (const battle of WREN_LATER_BATTLES) {
      expect(await session.getRivalBattle(battle.record.id)).toEqual(
        battle.record,
      );
    }
  });

  it('places Wren at each accepted hub site with a milestone-gated battle, the accepted lines, and no duplicate cast entry', async () => {
    const { session } = await loadProductionSaveContent();
    const dialogue = await loadDialogueCatalog(session);
    for (const battle of WREN_LATER_BATTLES) {
      const record = battle.record;
      const map = await session.getMap(record.subAreaId);
      expect(map.objects).toContainEqual(
        expect.objectContaining({
          kind: 'npc',
          id: 'wren',
          label: 'Wren',
          assetId: 'sprite:npc-set',
          interactionId: battle.interactionId,
        }),
      );

      const interaction = await session.getRecord(
        QUEST_FAMILY_IDS.interactions,
        battle.interactionId,
        interactionSchema,
      );
      expect(interaction).toMatchObject({
        target: { kind: 'npc', castId: 'wren' },
        event: 'interact',
        condition: {
          all: [
            { badgeAtLeast: record.badgeCount },
            {
              subArea: {
                zoneId: record.zoneId,
                subAreaId: record.subAreaId,
              },
            },
          ],
        },
        handlerId: 'world.rival',
        scriptId: battle.scriptId,
      });
      // The milestone is the only gate; a prior rival win is never required.
      expect(JSON.stringify(interaction.condition)).not.toContain('world.rival.');

      const script = await dialogue.getScript(battle.scriptId);
      const afterWin = script.variants.find(
        (variant) => variant.id === 'after-win',
      );
      expect(afterWin?.condition).toEqual({ flag: record.winFlag });
      expect(afterWin?.statements).toEqual([
        { kind: 'line', speakerId: 'wren', text: WREN_POST_LINE },
      ]);
      const preBattle = script.variants.find(
        (variant) => variant.condition === undefined,
      );
      expect(preBattle?.statements).toEqual([
        { kind: 'line', speakerId: 'wren', text: WREN_PRE_LINE },
      ]);
    }

    // Wren stays one core-cast identity; no supporting or battle duplicate.
    const castIds = session.listRecordIds(QUEST_FAMILY_IDS.cast);
    const cast = await Promise.all(
      castIds.map((id) =>
        session.getRecord(QUEST_FAMILY_IDS.cast, id, castEntrySchema),
      ),
    );
    expect(cast.filter((entry) => entry.name === 'Wren')).toEqual([
      expect.objectContaining({ id: 'wren', name: 'Wren', kind: 'core' }),
    ]);
  });

  it('resolves each later battle to its fixed partners plus the rolled starter ace at the accepted level', async () => {
    const { session } = await loadProductionSaveContent();
    const [rivalCatalog, game] = await Promise.all([
      loadRivalCatalog(session),
      loadGameplayContent(session),
    ]);
    const bulbasaur: RivalStarter = {
      speciesId: 'bulbasaur',
      formKey: 'bulbasaur',
      abilityId: 'overgrow',
      nature: 'modest',
      gender: 'male',
      level: 5,
    };
    for (const battle of WREN_LATER_BATTLES) {
      const rival = rivalCatalog.rivals[battle.record.id]!;
      const team = resolveRivalBattleRoster(rival, bulbasaur, game.progression);
      expect(team).toHaveLength(rival.partners.length + 1);
      expect(team.slice(0, -1)).toEqual(rival.partners);
      const ace = team.at(-1)!;
      const expectedAce =
        battle.record.level >= 32 ? 'venusaur' : 'ivysaur';
      expect(ace).toMatchObject({
        speciesId: expectedAce,
        formKey: expectedAce,
        level: battle.record.level,
        abilityId: bulbasaur.abilityId,
        natureId: bulbasaur.nature,
        gender: bulbasaur.gender,
      });
      expect(ace.heldItemId).toBeUndefined();
      expect(ace.moves).toEqual(
        startingMoveIds(
          game.progression.forms[expectedAce]!.learnsetEntries,
          battle.record.level,
        ),
      );
    }
  });

  it('makes each later battle optional, milestone-gated, and closed only by its own win', async () => {
    const content = await loadProductionSaveContent();
    const { session } = content;
    const base = buildSaveFixture(content);
    for (const battle of WREN_LATER_BATTLES) {
      const rival = await session.getRivalBattle(battle.record.id);
      expect(rivalBattleState(base, rival)).toEqual({
        available: false,
        won: false,
        badgesMet: false,
        starterReady: true,
      });
      const ready = replaceSaveBody(base, {
        progress: {
          ...base.progress,
          badges: BADGE_IDS.slice(0, battle.record.badgeCount),
        },
      });
      expect(rivalBattleState(ready, rival)).toEqual({
        available: true,
        won: false,
        badgesMet: true,
        starterReady: true,
      });
      expect(
        rivalBattleState(
          replaceSaveBody(ready, {
            flags: [...ready.flags, battle.record.winFlag],
          }),
          rival,
        ),
      ).toEqual({
        available: false,
        won: true,
        badgesMet: true,
        starterReady: true,
      });
      expect(rivalBattleState({ ...ready, rivalStarter: null }, rival)).toEqual(
        {
          available: false,
          won: false,
          badgesMet: true,
          starterReady: false,
        },
      );
      const below = replaceSaveBody(base, {
        progress: {
          ...base.progress,
          badges: BADGE_IDS.slice(0, battle.record.badgeCount - 1),
        },
      });
      expect(rivalBattleState(below, rival)).toMatchObject({
        available: false,
        badgesMet: false,
      });
    }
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

  it('does not gate any quest, League, badge, or completion condition on a rival win', async () => {
    const { session } = await loadProductionSaveContent();
    const quests = await loadQuestCatalog(session);
    const league = await loadLeagueCatalog(session);
    const questText = JSON.stringify(quests.quests);
    const leagueText = JSON.stringify(league.records);
    for (const winFlag of WREN_WIN_FLAGS) {
      expect(questText, winFlag).not.toContain(winFlag);
      expect(leagueText, winFlag).not.toContain(winFlag);
    }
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

  it('rejects wrong badge counts, levels, and team sizes on the later battles', () => {
    const report = validateCopy((rivals) => {
      rivals.records[1].badgeCount = 3;
      rivals.records[2].level = 28;
      rivals.records[3].partners.push({ ...rivals.records[3].partners[0] });
    }).report;
    expectIssue(
      report,
      'RIVAL-BADGE-COUNT',
      `${RIVAL_FILE}.records.rival-wren-2.badgeCount`,
    );
    expectIssue(
      report,
      'RIVAL-LEVEL',
      `${RIVAL_FILE}.records.rival-wren-4.level`,
    );
    expectIssue(
      report,
      'RIVAL-TEAM-SIZE',
      `${RIVAL_FILE}.records.rival-wren-6.partners`,
    );
  });

  it('rejects item-rule and duplicate milestone/win-flag mistakes on the later battles', () => {
    const report = validateCopy((rivals) => {
      rivals.records[1].partners[0].heldItemId = 'silk-scarf';
      delete rivals.records[2].partners[0].heldItemId;
      rivals.records.push({
        ...rivals.records[1],
        id: 'rival-wren-2b',
        winFlag: 'world.rival.wren-2.won',
      });
    }).report;
    expectIssue(
      report,
      'RIVAL-ITEM-RULE',
      `${RIVAL_FILE}.records.rival-wren-2.partners[0].heldItemId`,
    );
    expectIssue(
      report,
      'RIVAL-ITEM-RULE',
      `${RIVAL_FILE}.records.rival-wren-4.partners[0].heldItemId`,
    );
    expectIssue(
      report,
      'RIVAL-MILESTONE-DUPLICATE',
      `${RIVAL_FILE}.records.rival-wren-2b.badgeCount`,
    );
    expectIssue(
      report,
      'RIVAL-WIN-FLAG-DUPLICATE',
      `${RIVAL_FILE}.records.rival-wren-2b.winFlag`,
    );
  });

  it('binds each later battle to its own site interaction', () => {
    const contentDir = copyProductionContent();
    const questsDir = path.dirname(contentDir);
    editJson(
      path.join(questsDir, 'quests/interactions/wren-battle-2.json'),
      (interaction) => {
        delete interaction.handlerId;
      },
    );
    editJson(
      path.join(questsDir, 'quests/interactions/wren-battle-4.json'),
      (interaction) => {
        interaction.condition.all[1].subArea = {
          zoneId: 'cinderworks',
          subAreaId: 'steamheart',
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expectIssue(
      report,
      'RIVAL-BINDING',
      `${RIVAL_FILE}.records.rival-wren-2.objectId`,
    );
    expectIssue(
      report,
      'RIVAL-BINDING',
      `${RIVAL_FILE}.records.rival-wren-4.objectId`,
    );
  });

});
