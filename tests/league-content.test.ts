import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  QUEST_FAMILY_IDS,
  LEAGUE_FAMILY_ID,
  castEntrySchema,
  flagDeclarationSchema,
  interactionSchema,
  leagueRecordSchema,
  type LeagueRecord,
} from '@pokeworld/core';
import { loadDialogueCatalog, loadQuestCatalog } from '@pokeworld/application';
import { runProductionValidation } from '@pokeworld/content-pipeline';
import {
  cleanupTempDirs,
  copyProductionContent,
  csvRecords,
  editJson,
  expectIssue,
  productionContentPath,
  runCli,
} from './support/content-fixtures';
import { loadProductionSaveContent } from './support/save-content';

afterAll(cleanupTempDirs);

const LEAGUE_IDS = ['hale', 'rook', 'oriel', 'linnet', 'tarn'] as const;
const FIELD_LEAD_ID = 'concord-field-lead';
const LEAGUE_DESIGN_FILE = 'design/league.json';

function kebab(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function castRows(): Record<string, string>[] {
  return csvRecords('17-cast.csv');
}

function leagueRows(): Record<string, string>[] {
  return csvRecords('17-league-teams.csv');
}

function fieldLeadRows(): Record<string, string>[] {
  return csvRecords('17-field-lead-team.csv');
}

function expectedRoster(
  castId: string,
  rows: Record<string, string>[] = leagueRows(),
): unknown[] {
  return rows
    .filter((row) => row.cast_id === castId)
    .sort((left, right) => Number(left.slot) - Number(right.slot))
    .map((row) => ({
      speciesId: kebab(row.species ?? ''),
      formKey: kebab(row.species ?? ''),
      level: Number(row.level),
      abilityId: kebab(row.ability ?? ''),
      natureId: kebab(row.nature ?? ''),
      heldItemId: kebab(row.item ?? ''),
      moves: [
        row.move_1,
        row.move_2,
        row.move_3,
        row.move_4,
      ].map((move) => kebab(move ?? '')),
    }));
}

describe('League content family', () => {
  it('authors the four Keepers and Champion Tarn from the accepted #40 data', async () => {
    const report = await runProductionValidation(productionContentPath);
    expect(report.ok).toBe(true);
    expect(report.counts.league).toBe(6);

    const { session } = await loadProductionSaveContent();
    expect([...session.listRecordIds(LEAGUE_FAMILY_ID)].sort()).toEqual(
      [...LEAGUE_IDS, FIELD_LEAD_ID].sort(),
    );
    const castById = new Map(castRows().map((row) => [row.cast_id, row]));
    const rows = leagueRows();
    for (const id of LEAGUE_IDS) {
      const record: LeagueRecord = await session.getRecord(
        LEAGUE_FAMILY_ID,
        id,
        leagueRecordSchema,
      );
      const cast = castById.get(id)!;
      const members = rows.filter((row) => row.cast_id === id);
      const category = cast.side === 'champion' ? 'champion' : 'elite-four';
      expect(record, id).toMatchObject({
        id,
        category,
        leagueOrder: Number(members[0]!.league_order),
        castId: id,
        trainerName: cast.name,
        type: cast.gym_type,
        zoneId: 'spireward',
        subAreaId:
          category === 'champion'
            ? 'crown-champion-room'
            : 'crown-league-hall',
        objectId: id,
        winFlag: `world.league.${id}.won`,
        ai: { tier: 'boss' },
      });
      expect(record.roster, id).toEqual(expectedRoster(id));
      // The accepted ace is the last roster slot (CSV ace=yes is last).
      const aces = members.filter((row) => row.ace === 'yes');
      expect(aces, id).toHaveLength(1);
      expect(Number(aces[0]!.slot), id).toBe(members.length);
      expect(record.ai.plan.lookahead, id).toBe(true);
      const speciesCounts = new Map<string, number>();
      for (const member of record.roster) {
        speciesCounts.set(
          member.speciesId,
          (speciesCounts.get(member.speciesId) ?? 0) + 1,
        );
      }
      const repeated = [...speciesCounts].filter(([, count]) => count > 1);
      // Rook fields the accepted Bisharp trio: defeating three Bisharp in
      // one battle is Kingambit's evolution condition.
      expect(repeated, id).toEqual(id === 'rook' ? [['bisharp', 3]] : []);
    }
  });

  it('reports only elite-four and champion records as M3 League opponents', async () => {
    const result = runCli('coverage-m3', ['--content-dir', productionContentPath]);
    const report = JSON.parse(result.stdout);
    expect(report.counts.families.league).toBe(6);
    expect(report.counts.leagueOpponents).toBe(5);
    expect(report.categories['league.opponents']).toMatchObject({
      expected: 5,
      actual: 5,
      ok: true,
    });
  });

  it('stores the main quest field lead as the accepted #40 field-lead record', async () => {
    const { session } = await loadProductionSaveContent();
    const record = await session.getRecord(
      LEAGUE_FAMILY_ID,
      FIELD_LEAD_ID,
      leagueRecordSchema,
    );
    expect(record).toMatchObject({
      id: FIELD_LEAD_ID,
      category: 'field-lead',
      castId: FIELD_LEAD_ID,
      trainerName: 'The Concord field lead',
      zoneId: 'cinderworks',
      subAreaId: 'steamheart',
      objectId: FIELD_LEAD_ID,
      winFlag: `world.field-lead.${FIELD_LEAD_ID}.won`,
      ai: { tier: 'boss' },
    });
    expect(record.leagueOrder).toBeUndefined();
    expect(record.roster).toEqual(expectedRoster(FIELD_LEAD_ID, fieldLeadRows()));
    expect(record.roster).toHaveLength(6);
    expect(record.roster.map((member) => member.level)).toEqual([46, 46, 47, 47, 48, 48]);
    expect(record.roster[record.roster.length - 1]?.speciesId).toBe('copperajah');
    expect(record.ai.plan.lookahead).toBe(true);
    expect(record.ai.plan.openingMoveId).toBe('sticky-web');

    const cast = await session.getRecord(
      QUEST_FAMILY_IDS.cast,
      FIELD_LEAD_ID,
      castEntrySchema,
    );
    expect(cast).toMatchObject({
      id: FIELD_LEAD_ID,
      name: 'The Concord field lead',
      kind: 'core',
    });

    const winFlag = await session.getRecord(
      QUEST_FAMILY_IDS.flags,
      `world.field-lead.${FIELD_LEAD_ID}.won`,
      flagDeclarationSchema,
    );
    expect(winFlag).toEqual({
      id: `world.field-lead.${FIELD_LEAD_ID}.won`,
      owner: 'world',
      initial: false,
    });
    expect(winFlag.refreshOnRest).toBeUndefined();

    const interaction = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'field-lead-battle',
      interactionSchema,
    );
    expect(interaction).toEqual({
      id: 'field-lead-battle',
      target: { kind: 'npc', castId: FIELD_LEAD_ID },
      event: 'interact',
      handlerId: 'world.field-lead',
      scriptId: 'concord-field-lead-script',
    });

    const steamheart = await session.getMap('steamheart');
    expect(steamheart.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: FIELD_LEAD_ID,
        assetId: 'sprite:npc-set',
        interactionId: 'field-lead-battle',
        visibleWhenFlag: 'main.unfinished-bargain.reckoning-open',
      }),
    );
  });
});

function leagueRecord(league: any, id: string): any {
  return league.records.find((record: any) => record.id === id);
}

function validateLeagueCopy(
  mutate: (league: any) => void,
  extra?: (contentDir: string) => void,
) {
  const contentDir = copyProductionContent();
  editJson(path.join(contentDir, LEAGUE_DESIGN_FILE), mutate);
  extra?.(contentDir);
  const result = runCli('validate', ['--content-dir', contentDir]);
  return { result, report: JSON.parse(result.stdout), contentDir };
}

describe('League venue, cast, flags, and dialogue', () => {
  it('places the League hall and Champion room at the Crown and gates entry on eight badges', async () => {
    const { session } = await loadProductionSaveContent();
    const crown = await session.getMap('crown');
    expect(crown.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'crown-league-gate',
        interactionId: 'crown-league-admission',
      }),
    );
    expect(
      crown.objects.find(
        (object) =>
          object.kind === 'transition' &&
          object.id === 'crown-to-league-hall',
      ),
    ).toMatchObject({
      kind: 'transition',
      target: {
        zoneId: 'spireward',
        subAreaId: 'crown-league-hall',
        anchorId: 'league-hall-entry',
      },
      visibleWhenFlag: 'world.league.admitted',
    });
    expect(crown.spawns).toContainEqual(
      expect.objectContaining({
        id: 'crown-league-hall-door',
        anchorId: 'crown-league-hall-door',
      }),
    );
    // The #181 League-complex site and entrance binding stay intact.
    expect(crown.objects).toContainEqual(
      expect.objectContaining({
        kind: 'site',
        id: 'crown-league-complex',
        interactionId: 'crown-league-entrance',
      }),
    );
    const entrance = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'crown-league-entrance',
      interactionSchema,
    );
    expect(entrance).toMatchObject({
      event: 'enter',
      scriptId: 'crown-league-entrance-script',
      effects: [{ setFlag: 'world.spireward.league-entrance-seen' }],
    });

    const hall = await session.getMap('crown-league-hall');
    expect(hall).toMatchObject({
      id: 'crown-league-hall',
      zoneId: 'spireward',
      subAreaId: 'crown-league-hall',
      environment: 'interior',
    });
    for (const id of ['hale', 'rook', 'oriel', 'linnet']) {
      expect(hall.objects, id).toContainEqual(
        expect.objectContaining({
          kind: 'npc',
          id,
          assetId: 'sprite:npc-set',
          interactionId: `league-${id}`,
        }),
      );
    }
    expect(hall.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'crown-league-hall-exit',
        target: {
          zoneId: 'spireward',
          subAreaId: 'crown',
          anchorId: 'crown-league-hall-door',
        },
      }),
    );
    expect(hall.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'crown-league-hall-to-champion-room',
        target: {
          zoneId: 'spireward',
          subAreaId: 'crown-champion-room',
          anchorId: 'champion-room-entry',
        },
        visibleWhenFlag: 'world.league.linnet.won',
      }),
    );

    const champion = await session.getMap('crown-champion-room');
    expect(champion).toMatchObject({
      id: 'crown-champion-room',
      zoneId: 'spireward',
      subAreaId: 'crown-champion-room',
      environment: 'interior',
    });
    expect(champion.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'tarn',
        assetId: 'sprite:npc-set',
        interactionId: 'league-tarn',
      }),
    );
    expect(champion.objects).toContainEqual(
      expect.objectContaining({
        kind: 'site',
        id: 'crown-champion-celebration',
        siteKind: 'poi',
        interactionId: 'crown-champion-celebration',
      }),
    );

    const admission = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'crown-league-admission',
      interactionSchema,
    );
    expect(admission).toEqual({
      id: 'crown-league-admission',
      target: {
        kind: 'object',
        objectId: 'crown-league-gate',
        site: { zoneId: 'spireward', subAreaId: 'crown' },
      },
      event: 'interact',
      condition: { badgeAtLeast: 8 },
      scriptId: 'crown-league-admission-script',
      effects: [{ setFlag: 'world.league.admitted' }],
    });
  });

  it('authors the five battle-cast entries, their win flags, and their handler bindings', async () => {
    const { session } = await loadProductionSaveContent();
    const castById = new Map(castRows().map((row) => [row.cast_id, row]));
    for (const id of LEAGUE_IDS) {
      const cast = await session.getRecord(
        QUEST_FAMILY_IDS.cast,
        id,
        castEntrySchema,
      );
      expect(cast, id).toMatchObject({
        id,
        name: castById.get(id)!.name,
        kind: 'battle',
      });
      expect(cast.scriptId, id).toBe(`league-${id}-script`);

      const winFlag = await session.getRecord(
        QUEST_FAMILY_IDS.flags,
        `world.league.${id}.won`,
        flagDeclarationSchema,
      );
      expect(winFlag, id).toEqual({
        id: `world.league.${id}.won`,
        owner: 'world',
        initial: false,
      });
      expect(winFlag.refreshOnRest, id).toBeUndefined();

      const interaction = await session.getRecord(
        QUEST_FAMILY_IDS.interactions,
        `league-${id}`,
        interactionSchema,
      );
      expect(interaction, id).toEqual({
        id: `league-${id}`,
        target: { kind: 'npc', castId: id },
        event: 'interact',
        handlerId: 'world.league',
        scriptId: `league-${id}-script`,
      });
    }
    expect(
      await session.getRecord(
        QUEST_FAMILY_IDS.flags,
        'world.league.admitted',
        flagDeclarationSchema,
      ),
    ).toEqual({
      id: 'world.league.admitted',
      owner: 'world',
      initial: false,
    });
  });

  it('plays the accepted pre/post battle lines and a clean Champion celebration', async () => {
    const { session } = await loadProductionSaveContent();
    const dialogue = await loadDialogueCatalog(session);
    const castById = new Map(castRows().map((row) => [row.cast_id, row]));
    for (const id of LEAGUE_IDS) {
      const script = await dialogue.getScript(`league-${id}-script`);
      const preBattle = script.variants.find(
        (variant) => variant.condition === undefined,
      );
      expect(preBattle, id).toBeDefined();
      expect(preBattle?.statements, id).toEqual([
        {
          kind: 'line',
          speakerId: id,
          text: castById.get(id)!.pre_battle_line,
        },
      ]);
      expect(
        script.variants[script.variants.length - 1]?.condition,
        id,
      ).toBeUndefined();
      const afterWin = script.variants.find((variant) => variant.id === 'after-win');
      expect(afterWin, id).toBeDefined();
      expect(afterWin?.statements, id).toEqual([
        {
          kind: 'line',
          speakerId: id,
          text: castById.get(id)!.post_battle_line,
        },
      ]);
      expect(afterWin?.condition, id).toEqual(
        id === 'tarn'
          ? { completionMark: 'champion' }
          : { flag: `world.league.${id}.won` },
      );
    }

    const celebration = await dialogue.getScript(
      'crown-champion-celebration-script',
    );
    const championVariant = celebration.variants.find(
      (variant) => variant.id === 'champion',
    );
    expect(championVariant?.condition).toEqual({
      completionMark: 'champion',
    });
    const speakers = new Set(
      championVariant?.statements.flatMap((statement) =>
        'speakerId' in statement && statement.speakerId !== undefined
          ? [statement.speakerId]
          : [],
      ),
    );
    expect(speakers).toEqual(new Set([...LEAGUE_IDS]));
    expect(
      celebration.variants[celebration.variants.length - 1]?.condition,
    ).toBeUndefined();
    const celebrationText = JSON.stringify(celebration).toLowerCase();
    for (const forbidden of [
      'main.',
      'world.main',
      'concord',
      'director',
      'hearthmark',
      'unfinished-bargain',
      'renewed-bargain',
      'bargain',
      'quest',
    ]) {
      expect(celebrationText, forbidden).not.toContain(forbidden);
    }
    const celebrationInteraction = await session.getRecord(
      QUEST_FAMILY_IDS.interactions,
      'crown-champion-celebration',
      interactionSchema,
    );
    expect(celebrationInteraction).toMatchObject({
      event: 'interact',
      scriptId: 'crown-champion-celebration-script',
    });
    expect(celebrationInteraction.condition).toBeUndefined();
    expect(celebrationInteraction.handlerId).toBeUndefined();
  });

  it('keeps every quest independent of League gauntlet state and the Champion mark', async () => {
    const { session } = await loadProductionSaveContent();
    const quests = await loadQuestCatalog(session);
    const text = JSON.stringify(quests.quests);
    expect(text).not.toContain('world.league.');
    expect(text).not.toContain('"setCompletionMark":"champion"');
  });
});

describe('League validation', () => {
  it('rejects a wrong gauntlet order, category, team size, level, and Champion ace', () => {
    const { report } = validateLeagueCopy((league) => {
      const hale = leagueRecord(league, 'hale');
      const tarn = leagueRecord(league, 'tarn');
      hale.leagueOrder = 5;
      hale.roster.pop();
      hale.roster[0].level = 54;
      tarn.roster[tarn.roster.length - 1].level = 69;
    });
    expectIssue(
      report,
      'LEAGUE-ORDER-DUPLICATE',
      `${LEAGUE_DESIGN_FILE}.records.tarn.leagueOrder`,
    );
    expectIssue(
      report,
      'LEAGUE-CATEGORY',
      `${LEAGUE_DESIGN_FILE}.records.hale.category`,
    );
    expectIssue(
      report,
      'LEAGUE-TEAM-SIZE',
      `${LEAGUE_DESIGN_FILE}.records.hale.roster`,
    );
    expectIssue(
      report,
      'LEAGUE-LEVEL',
      `${LEAGUE_DESIGN_FILE}.records.hale.roster[0].level`,
    );
    expectIssue(
      report,
      'LEAGUE-ACE-LEVEL',
      `${LEAGUE_DESIGN_FILE}.records.tarn.roster[5].level`,
    );
  });

  it('rejects illegal member abilities, natures, moves, and held items', () => {
    const { report } = validateLeagueCopy((league) => {
      const member = leagueRecord(league, 'hale').roster[0];
      member.abilityId = 'adaptability';
      member.natureId = 'not-a-nature';
      member.moves[0] = 'roar-of-time';
      delete member.heldItemId;
    });
    expectIssue(
      report,
      'LEAGUE-ABILITY-ILLEGAL',
      `${LEAGUE_DESIGN_FILE}.records.hale.roster[0].abilityId`,
    );
    expectIssue(
      report,
      'LEAGUE-NATURE-UNKNOWN',
      `${LEAGUE_DESIGN_FILE}.records.hale.roster[0].natureId`,
    );
    expectIssue(
      report,
      'LEAGUE-MOVE-ILLEGAL',
      `${LEAGUE_DESIGN_FILE}.records.hale.roster[0].moves[0]`,
    );
    expectIssue(
      report,
      'LEAGUE-ITEM-RULE',
      `${LEAGUE_DESIGN_FILE}.records.hale.roster[0].heldItemId`,
    );
  });

  it('rejects repeated species, gym-shared species, and species shared across League teams', () => {
    const { report } = validateLeagueCopy((league) => {
      const hale = leagueRecord(league, 'hale');
      const rook = leagueRecord(league, 'rook');
      hale.roster[1] = { ...hale.roster[0] };
      hale.roster[2] = {
        speciesId: 'eevee',
        formKey: 'eevee',
        level: 55,
        abilityId: 'adaptability',
        natureId: 'jolly',
        heldItemId: 'life-orb',
        moves: ['tackle', 'quick-attack', 'bite', 'take-down'],
      };
      rook.roster[0] = {
        speciesId: 'gengar',
        formKey: 'gengar',
        level: 59,
        abilityId: 'cursed-body',
        natureId: 'timid',
        heldItemId: 'life-orb',
        moves: ['shadow-ball', 'sludge-wave', 'thunderbolt', 'nasty-plot'],
      };
    });
    expectIssue(
      report,
      'LEAGUE-SPECIES-DUPLICATE',
      `${LEAGUE_DESIGN_FILE}.records.hale.roster[1].speciesId`,
    );
    expectIssue(
      report,
      'LEAGUE-SPECIES-SHARED',
      `${LEAGUE_DESIGN_FILE}.records.hale.roster[2].speciesId`,
    );
    expectIssue(
      report,
      'LEAGUE-SPECIES-SHARED',
      `${LEAGUE_DESIGN_FILE}.records.rook.roster[0].speciesId`,
    );
  });

  it('rejects an undeclared win flag, a rest-refreshed win flag, and an unbound handler', () => {
    const flag = validateLeagueCopy((league) => {
      leagueRecord(league, 'hale').winFlag = 'world.rival.hale.won';
    });
    expectIssue(
      flag.report,
      'LEAGUE-WIN-FLAG',
      `${LEAGUE_DESIGN_FILE}.records.hale.winFlag`,
    );

    const refresh = validateLeagueCopy(
      () => undefined,
      (contentDir) => {
        editJson(
          path.join(path.dirname(contentDir), 'quests/flags.json'),
          (flags) => {
            const entry = flags.flags.find(
              (candidate: any) => candidate.id === 'world.league.hale.won',
            );
            entry.refreshOnRest = true;
          },
        );
        editJson(
          path.join(
            path.dirname(contentDir),
            'quests/interactions/league-hale.json',
          ),
          (interaction) => {
            delete interaction.handlerId;
          },
        );
      },
    );
    expectIssue(
      refresh.report,
      'LEAGUE-WIN-FLAG',
      `${LEAGUE_DESIGN_FILE}.records.hale.winFlag`,
    );
    expectIssue(
      refresh.report,
      'QST-FLAG',
      expect.stringContaining('flags.json'),
    );
    expectIssue(
      refresh.report,
      'LEAGUE-BINDING',
      `${LEAGUE_DESIGN_FILE}.records.hale.objectId`,
    );
  });

  it('rejects a cast name mismatch and Boss plan moves outside the roster', () => {
    const { report } = validateLeagueCopy((league) => {
      const hale = leagueRecord(league, 'hale');
      hale.trainerName = 'Not Hale';
      hale.ai.plan.openingMoveId = 'roar-of-time';
      hale.ai.plan.preferredMoveIds.push('roar-of-time');
    });
    expectIssue(
      report,
      'LEAGUE-CAST-NAME',
      `${LEAGUE_DESIGN_FILE}.records.hale.trainerName`,
    );
    expectIssue(
      report,
      'LEAGUE-PLAN-OPENING',
      `${LEAGUE_DESIGN_FILE}.records.hale.ai.plan.openingMoveId`,
    );
    expectIssue(
      report,
      'LEAGUE-PLAN-MOVE',
      expect.stringContaining('ai.plan.preferredMoveIds'),
    );
  });

  it('rejects a quest that reads League state or authors the Champion mark', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/quests/side.orchard-second-harvest.json',
      ),
      (quest) => {
        const objective = quest.beats[0].objectives[0];
        objective.doneWhen = {
          all: [objective.doneWhen, { flag: 'world.league.hale.won' }],
        };
        quest.beats[0].effects = [
          ...(quest.beats[0].effects ?? []),
          { setCompletionMark: 'champion' },
        ];
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expectIssue(
      report,
      'QST-GATE',
      expect.stringContaining('side.orchard-second-harvest.json'),
    );
    expectIssue(
      report,
      'QST-EFFECT',
      expect.stringContaining('side.orchard-second-harvest.json'),
    );
  });

  it('keeps field-lead records out of the M3 League opponent count', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, LEAGUE_DESIGN_FILE), (league) => {
      const tarn = leagueRecord(league, 'tarn');
      tarn.category = 'field-lead';
      delete tarn.leagueOrder;
      tarn.winFlag = 'world.field-lead.tarn.won';
    });
    editJson(
      path.join(path.dirname(contentDir), 'quests/flags.json'),
      (flags) => {
        flags.flags.push({
          id: 'world.field-lead.tarn.won',
          owner: 'world',
          initial: false,
        });
      },
    );
    const result = runCli('coverage-m3', ['--content-dir', contentDir]);
    const report = JSON.parse(result.stdout);
    expect(report.counts.families.league).toBe(6);
    expect(report.counts.leagueOpponents).toBe(4);
    expect(report.categories['league.opponents']).toMatchObject({
      expected: 5,
      actual: 4,
      ok: false,
    });
  });

  it('reports a missing League opponent as an M3 gap', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, LEAGUE_DESIGN_FILE), (league) => {
      league.records = league.records.filter(
        (record: any) => record.id !== 'tarn',
      );
    });
    const result = runCli('validate', [
      '--content-dir',
      contentDir,
      '--m3-gate',
    ]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.issues).toContainEqual(
      expect.objectContaining({
        code: 'M3-GAP',
        location: 'm3.league.opponents',
        expected: 5,
        actual: 4,
      }),
    );
  });

  it('rejects a field-lead team with the wrong size, level range, or ace', () => {
    {
      const { report } = validateLeagueCopy((league) => {
        leagueRecord(league, FIELD_LEAD_ID).roster.pop();
      });
      expectIssue(
        report,
        'LEAGUE-TEAM-SIZE',
        expect.stringContaining(`records.${FIELD_LEAD_ID}.roster`),
      );
    }
    {
      const { report } = validateLeagueCopy((league) => {
        leagueRecord(league, FIELD_LEAD_ID).roster[0].level = 45;
      });
      expectIssue(
        report,
        'LEAGUE-LEVEL',
        expect.stringContaining(`records.${FIELD_LEAD_ID}.roster[0].level`),
      );
    }
    {
      const { report } = validateLeagueCopy((league) => {
        const roster = leagueRecord(league, FIELD_LEAD_ID).roster;
        roster[roster.length - 1].level = 47;
      });
      expectIssue(
        report,
        'LEAGUE-ACE-LEVEL',
        expect.stringContaining(
          `records.${FIELD_LEAD_ID}.roster[5].level`,
        ),
      );
    }
  });
});
