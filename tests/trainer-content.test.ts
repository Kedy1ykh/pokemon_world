import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ordinaryTrainerFlags,
  ordinaryTrainerLevel,
  ordinaryTrainerState,
  replaceSaveBody,
  restAtHealingPoint,
  resolveOrdinaryTrainerRoster,
} from '@pokeworld/core';
import {
  loadGameplayContent,
  loadServiceCatalog,
  loadTrainerCatalog,
  openContent,
  selectOrdinaryTrainerRoster,
} from '@pokeworld/application';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import {
  runProductionContentBuild,
  runProductionValidation,
} from '@pokeworld/content-pipeline';
import {
  cleanupTempDirs,
  copyProductionContent,
  csvRecords,
  editJson,
  expectIssue,
  expectIssuePrefix,
  makeTempDir,
  productionContentPath,
  readJson,
  runCli,
} from './support/content-fixtures';
import { gameSnapshot, testGameContent } from './support/game-content';
import { loadProductionSaveContent } from './support/save-content';

afterEach(cleanupTempDirs);

function validateCopy(mutate: (contentDir: string) => void) {
  const contentDir = copyProductionContent();
  mutate(contentDir);
  const result = runCli('validate', ['--content-dir', contentDir]);
  return { result, report: JSON.parse(result.stdout), contentDir };
}

const ROSTER_FILE = 'design/trainer-rosters.json';

describe('ordinary trainer class and roster content', () => {
  it('authors the 12 classes and 96 rosters (288 rows) from the accepted pack', async () => {
    const report = await runProductionValidation(productionContentPath);
    expect(report.ok).toBe(true);
    expect(report.counts.trainerClasses).toBe(12);
    expect(report.counts.trainerRosters).toBe(96);

    const { session } = await loadProductionSaveContent();
    const classes = await session.listTrainerClasses();
    const rosters = await session.listTrainerRosters();
    expect(classes).toHaveLength(12);
    expect(rosters).toHaveLength(96);
    expect(
      rosters.reduce((total, roster) => total + roster.rows.length, 0),
    ).toBe(288);

    const acceptedClasses = csvRecords('17-trainer-classes.csv');
    const classById = new Map(
      (await session.listTrainerClasses()).map((record) => [record.id, record]),
    );
    for (const row of acceptedClasses) {
      expect(classById.get(row.class_id ?? '')).toEqual({
        id: row.class_id,
        name: row.class_name,
        role: row.role,
        flavor: row.flavor,
        presentation: row.presentation,
        rosterModel: row.roster_model,
        notes: row.notes,
      });
    }

    // Every authored row matches the accepted CSV species/items exactly.
    const speciesByName = new Map(
      (await session.listSpecies()).map((species) => [species.name, species.id]),
    );
    const itemByName = new Map(
      (await session.listItems()).map((item) => [item.name, item.id]),
    );
    const expected = new Map<string, { speciesId: string; heldItemId?: string }[]>();
    for (const row of csvRecords('17-trainer-rosters.csv')) {
      const key = `${row.class_id}/${row.tier}/${row.variant}`;
      const expectedRows = expected.get(key) ?? [];
      const speciesId = speciesByName.get(row.species ?? '');
      expect(speciesId, `unknown species "${row.species}"`).toBeDefined();
      const itemId =
        row.item === '' ? undefined : itemByName.get(row.item ?? '');
      if (row.item !== '') {
        expect(itemId, `unknown item "${row.item}"`).toBeDefined();
      }
      expectedRows.push({
        speciesId: speciesId!,
        ...(itemId === undefined ? {} : { heldItemId: itemId }),
      });
      expected.set(key, expectedRows);
    }
    const rosterById = new Map(rosters.map((roster) => [roster.id, roster]));
    expect(rosterById.size).toBe(expected.size);
    for (const [key, rows] of expected) {
      expect(rosterById.get(key)?.rows, key).toEqual(rows);
    }
  });

  it('applies the accepted size and held-item rules across all 96 rosters', async () => {
    const { session } = await loadProductionSaveContent();
    const rosters = await session.listTrainerRosters();
    const baseSizes = { T1: 2, T2: 2, T3: 3, T4: 3 } as const;
    const rematchSizes = { T1: 3, T2: 3, T3: 4, T4: 4 } as const;
    for (const roster of rosters) {
      const expectedSize =
        roster.variant === 'base' ? baseSizes[roster.tier] : rematchSizes[roster.tier];
      expect(roster.rows, roster.id).toHaveLength(expectedSize);
      const itemized =
        roster.variant === 'rematch' &&
        (roster.tier === 'T2' || roster.tier === 'T3' || roster.tier === 'T4');
      roster.rows.forEach((row, index) => {
        if (itemized && index === roster.rows.length - 1) {
          expect(row.heldItemId, `${roster.id} ace`).toBeDefined();
        } else {
          expect(row.heldItemId, `${roster.id} row ${index}`).toBeUndefined();
        }
      });
    }
  });
});

describe('ordinary trainer runtime resolution', () => {
  it('resolves every roster at its tier level with derived teammates', async () => {
    const { session } = await loadProductionSaveContent();
    const catalog = await loadTrainerCatalog(session);
    const game = await loadGameplayContent(session);
    expect(Object.keys(catalog.classes)).toHaveLength(12);
    expect(Object.keys(catalog.rosters)).toHaveLength(96);

    const tierMinimumBandTop = { T1: 10, T2: 18, T3: 32, T4: 50 } as const;
    for (const roster of Object.values(catalog.rosters)) {
      const bandTop = tierMinimumBandTop[roster.tier];
      const level = ordinaryTrainerLevel(bandTop, roster.variant);
      expect(level).toBe(
        roster.variant === 'base' ? bandTop - 2 : bandTop,
      );
      const members = resolveOrdinaryTrainerRoster(
        roster,
        level,
        game.progression,
      );
      expect(members, roster.id).toHaveLength(roster.rows.length);
      members.forEach((member, index) => {
        expect(member.speciesId).toBe(roster.rows[index]!.speciesId);
        expect(member.formKey).toBe(member.speciesId);
        expect(member.level).toBe(level);
        expect(member.natureId).toBe('hardy');
        expect(member.abilityId).toBeDefined();
        expect(member.moves.length).toBeGreaterThanOrEqual(1);
        expect(member.moves.length).toBeLessThanOrEqual(4);
        expect(game.progression.moves[member.moves[0]!]).toBeDefined();
        expect(
          member.heldItemId,
          `${roster.id} row ${index}`,
        ).toBe(roster.rows[index]!.heldItemId);
      });
    }
  });

  it('derives the last four level-up moves, first non-hidden ability, and Hardy nature', async () => {
    const { session } = await loadProductionSaveContent();
    const catalog = await loadTrainerCatalog(session);
    const game = await loadGameplayContent(session);

    const base = resolveOrdinaryTrainerRoster(
      catalog.rosters['ridgewalker/T1/base']!,
      8,
      game.progression,
    );
    expect(base).toEqual([
      {
        speciesId: 'wooper',
        formKey: 'wooper',
        level: 8,
        abilityId: 'damp',
        natureId: 'hardy',
        moves: ['tail-whip', 'water-gun', 'rain-dance', 'mud-shot'],
      },
      {
        speciesId: 'doduo',
        formKey: 'doduo',
        level: 8,
        abilityId: 'run-away',
        natureId: 'hardy',
        moves: ['growl', 'peck', 'quick-attack'],
      },
    ]);

    const rematch = resolveOrdinaryTrainerRoster(
      catalog.rosters['ridgewalker/T2/rematch']!,
      18,
      game.progression,
    );
    expect(rematch.map((member) => member.speciesId)).toEqual([
      'sandshrew',
      'staravia',
      'rhyhorn',
    ]);
    expect(rematch[2]).toMatchObject({
      abilityId: 'lightning-rod',
      natureId: 'hardy',
      heldItemId: 'soft-sand',
    });
    expect(rematch[2]!.moves).toEqual([
      'tail-whip',
      'smack-down',
      'bulldoze',
      'horn-attack',
    ]);
  });

  it('resolves the accepted first-hour mini-boss T1 rematch teams', async () => {
    const { session } = await loadProductionSaveContent();
    const catalog = await loadTrainerCatalog(session);
    const game = await loadGameplayContent(session);
    const expected: readonly [string, string, string, number][] = [
      ['tinker', 'T1', 'rematch', 10],
      ['duelist', 'T1', 'rematch', 14],
      ['angler', 'T1', 'rematch', 14],
    ];
    for (const [classId, tier, variant, bandTop] of expected) {
      const roster = catalog.rosters[`${classId}/${tier}/${variant}`]!;
      const members = resolveOrdinaryTrainerRoster(
        roster,
        bandTop,
        game.progression,
      );
      expect(members.every((member) => member.heldItemId === undefined)).toBe(
        true,
      );
    }
    expect(
      catalog.rosters['tinker/T1/rematch']!.rows.map((row) => row.speciesId),
    ).toEqual(['totodile', 'mareep', 'krabby']);
    expect(
      catalog.rosters['duelist/T1/rematch']!.rows.map((row) => row.speciesId),
    ).toEqual(['croagunk', 'murkrow', 'eevee']);
    expect(
      catalog.rosters['angler/T1/rematch']!.rows.map((row) => row.speciesId),
    ).toEqual(['magikarp', 'goldeen', 'barboach']);
  });
});

describe('ordinary trainer validation negative cases', () => {
  it('rejects an unknown class, a missing roster, and an unknown species', () => {
    const unknownClass = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        file.records[0].classId = 'not-a-class';
        file.records[0].id = 'not-a-class/T1/base';
      });
    });
    expect(unknownClass.result.status).toBe(1);
    expectIssue(
      unknownClass.report,
      'TRAINER-CLASS-UNKNOWN',
      `${ROSTER_FILE}.records.not-a-class/T1/base.classId`,
    );

    const missing = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        file.records = file.records.filter(
          (record: any) => record.id !== 'ridgewalker/T1/base',
        );
      });
    });
    expect(missing.result.status).toBe(1);
    expectIssue(
      missing.report,
      'TRAINER-ROSTER-MISSING',
      `${ROSTER_FILE}.records`,
    );

    const species = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        const roster = file.records.find(
          (record: any) => record.id === 'ridgewalker/T1/base',
        );
        roster.rows[0].speciesId = 'not-a-species';
      });
    });
    expect(species.result.status).toBe(1);
    expectIssue(
      species.report,
      'TRAINER-SPECIES-UNKNOWN',
      `${ROSTER_FILE}.records.ridgewalker/T1/base.rows[0].speciesId`,
    );
  });

  it('rejects a non-ordinary, non-local, duplicate, or level-illegal species', () => {
    const nonOrdinary = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        const roster = file.records.find(
          (record: any) => record.id === 'ridgewalker/T1/base',
        );
        roster.rows[0].speciesId = 'mewtwo';
      });
    });
    expectIssue(
      nonOrdinary.report,
      'TRAINER-SPECIES-NON-ORDINARY',
      `${ROSTER_FILE}.records.ridgewalker/T1/base.rows[0].speciesId`,
    );

    const notLocal = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        const roster = file.records.find(
          (record: any) => record.id === 'ridgewalker/T1/base',
        );
        roster.rows[0].speciesId = 'bagon';
      });
    });
    expectIssue(
      notLocal.report,
      'TRAINER-SPECIES-NOT-LOCAL',
      `${ROSTER_FILE}.records.ridgewalker/T1/base.rows[0].speciesId`,
    );

    const duplicate = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        const roster = file.records.find(
          (record: any) => record.id === 'ridgewalker/T1/base',
        );
        roster.rows[1].speciesId = 'wooper';
      });
    });
    expectIssue(
      duplicate.report,
      'TRAINER-SPECIES-DUPLICATE',
      `${ROSTER_FILE}.records.ridgewalker/T1/base.rows[1].speciesId`,
    );

    // Pidgeotto is a T1 evolution but only evolves at level 18, above the T1
    // base minimum of 8.
    const illegal = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        const roster = file.records.find(
          (record: any) => record.id === 'ridgewalker/T1/base',
        );
        roster.rows[1].speciesId = 'pidgeotto';
      });
    });
    expectIssue(
      illegal.report,
      'TRAINER-SPECIES-ILLEGAL-LEVEL',
      `${ROSTER_FILE}.records.ridgewalker/T1/base.rows[1].speciesId`,
    );
  });

  it('rejects roster sizes and the accepted held-item rules', () => {
    const size = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        const roster = file.records.find(
          (record: any) => record.id === 'ridgewalker/T1/base',
        );
        // T1 base rosters have two members; three is a size error within the
        // record schema bounds.
        roster.rows.push({ speciesId: 'rookidee' });
      });
    });
    expectIssue(
      size.report,
      'TRAINER-ROSTER-SIZE',
      `${ROSTER_FILE}.records.ridgewalker/T1/base.rows`,
    );

    const baseItem = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        const roster = file.records.find(
          (record: any) => record.id === 'ridgewalker/T1/base',
        );
        roster.rows[0].heldItemId = 'silk-scarf';
      });
    });
    expectIssue(
      baseItem.report,
      'TRAINER-ITEM-RULE',
      `${ROSTER_FILE}.records.ridgewalker/T1/base.rows[0].heldItemId`,
    );

    const rematchAceMissing = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        const roster = file.records.find(
          (record: any) => record.id === 'ridgewalker/T2/rematch',
        );
        delete roster.rows[roster.rows.length - 1].heldItemId;
      });
    });
    expectIssue(
      rematchAceMissing.report,
      'TRAINER-ITEM-RULE',
      `${ROSTER_FILE}.records.ridgewalker/T2/rematch.rows[2].heldItemId`,
    );

    const nonAceItem = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        const roster = file.records.find(
          (record: any) => record.id === 'ridgewalker/T2/rematch',
        );
        roster.rows[0].heldItemId = 'hard-stone';
      });
    });
    expectIssue(
      nonAceItem.report,
      'TRAINER-ITEM-RULE',
      `${ROSTER_FILE}.records.ridgewalker/T2/rematch.rows[0].heldItemId`,
    );

    const unknownItem = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        const roster = file.records.find(
          (record: any) => record.id === 'ridgewalker/T2/rematch',
        );
        roster.rows[2].heldItemId = 'not-an-item';
      });
    });
    expectIssue(
      unknownItem.report,
      'TRAINER-ITEM-UNKNOWN',
      `${ROSTER_FILE}.records.ridgewalker/T2/rematch.rows[2].heldItemId`,
    );

    // Rhyhorn is Ground, so Charcoal (Fire) is the wrong type-boost item.
    const wrongType = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        const roster = file.records.find(
          (record: any) => record.id === 'ridgewalker/T2/rematch',
        );
        roster.rows[2].heldItemId = 'charcoal';
      });
    });
    expectIssue(
      wrongType.report,
      'TRAINER-ITEM-TYPE',
      `${ROSTER_FILE}.records.ridgewalker/T2/rematch.rows[2].heldItemId`,
    );
  });

  it('rejects a roster tier above the ace item tier and a missing type-boost mapping', () => {
    const itemTier = validateCopy((contentDir) => {
      editJson(
        path.join(contentDir, 'design/item-economy.json'),
        (economy) => {
          const row = economy.records.find(
            (record: any) => record.itemId === 'soft-sand',
          );
          row.shopTier = 'T4';
        },
      );
    });
    expectIssue(
      itemTier.report,
      'TRAINER-ITEM-TIER',
      `${ROSTER_FILE}.records.ridgewalker/T2/rematch.rows[2].heldItemId`,
    );

    const mapping = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        file.typeBoostItems = file.typeBoostItems.filter(
          (entry: any) => entry.typeId !== 'ground',
        );
      });
    });
    expectIssue(
      mapping.report,
      'TRAINER-TYPE-BOOST-MISSING',
      `${ROSTER_FILE}.typeBoostItems`,
    );
  });

  it('rejects tier zone mappings that are unknown or duplicated', () => {
    const unknownZone = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        file.tiers[0].zoneIds.push('not-a-zone');
      });
    });
    expectIssue(
      unknownZone.report,
      'TRAINER-TIER-ZONE-UNKNOWN',
      `${ROSTER_FILE}.tiers[0].zoneIds[3]`,
    );

    const duplicateZone = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        file.tiers[1].zoneIds.push('hearthplain');
      });
    });
    expectIssue(
      duplicateZone.report,
      'TRAINER-TIER-ZONE-DUPLICATE',
      `${ROSTER_FILE}.tiers[1].zoneIds[4]`,
    );
  });

  it('rejects duplicate classes and rosters, a key mismatch, and a malformed record', () => {
    const duplicateClass = validateCopy((contentDir) => {
      editJson(path.join(contentDir, 'design/trainer-classes.json'), (file) => {
        file.records.push({ ...file.records[0] });
      });
    });
    expectIssue(
      duplicateClass.report,
      'TRAINER-CLASS-DUPLICATE',
      'design/trainer-classes.json.records[12].id',
    );

    const duplicateRoster = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        file.records.push({ ...file.records[0] });
      });
    });
    expectIssue(
      duplicateRoster.report,
      'TRAINER-ROSTER-DUPLICATE',
      `${ROSTER_FILE}.records[96].id`,
    );

    const key = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        file.records[0].id = 'wrong-key';
      });
    });
    expectIssue(
      key.report,
      'TRAINER-ROSTER-KEY',
      `${ROSTER_FILE}.records[0].id`,
    );

    const schema = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        file.records[0].rows = [];
      });
    });
    expectIssue(
      schema.report,
      'TRAINER-SCHEMA',
      `${ROSTER_FILE}.records.0.rows`,
    );
  });

  it('rejects duplicate or missing tier declarations and an unassigned zone', () => {
    const duplicateTier = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        file.tiers.push({ ...file.tiers[0] });
      });
    });
    expectIssue(
      duplicateTier.report,
      'TRAINER-TIER-DUPLICATE',
      `${ROSTER_FILE}.tiers[4].id`,
    );

    const missingTier = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        file.tiers = file.tiers.filter((tier: any) => tier.id !== 'T4');
      });
    });
    expectIssue(
      missingTier.report,
      'TRAINER-TIER-MISSING',
      `${ROSTER_FILE}.tiers`,
    );

    const unassigned = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        file.tiers[0].zoneIds = file.tiers[0].zoneIds.filter(
          (zoneId: string) => zoneId !== 'mirewood',
        );
      });
    });
    expectIssue(
      unassigned.report,
      'TRAINER-TIER-ZONE-UNASSIGNED',
      `${ROSTER_FILE}.tiers`,
    );
  });

  it('rejects an illegal ace item and duplicate type-boost mappings', () => {
    const illegalItem = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        const roster = file.records.find(
          (record: any) => record.id === 'ridgewalker/T2/rematch',
        );
        roster.rows[2].heldItemId = 'poke-ball';
      });
    });
    expectIssue(
      illegalItem.report,
      'TRAINER-ITEM-ILLEGAL',
      `${ROSTER_FILE}.records.ridgewalker/T2/rematch.rows[2].heldItemId`,
    );

    const duplicateBoost = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        file.typeBoostItems[1].itemId = file.typeBoostItems[0].itemId;
      });
    });
    expectIssue(
      duplicateBoost.report,
      'TRAINER-TYPE-BOOST-DUPLICATE',
      `${ROSTER_FILE}.typeBoostItems[1].itemId`,
    );
  });

  it('rejects a species whose default form is missing and an unknown type mapping', () => {
    const missingForm = validateCopy((contentDir) => {
      editJson(
        path.join(contentDir, 'canonical/forms/gen-02.json'),
        (file) => {
          delete file.records.wooper;
        },
      );
    });
    expectIssue(
      missingForm.report,
      'TRAINER-SPECIES-FORM',
      `${ROSTER_FILE}.records.ridgewalker/T1/base.rows[0].speciesId`,
    );

    const unknownType = validateCopy((contentDir) => {
      editJson(path.join(contentDir, 'canonical/types.json'), (file) => {
        delete file.records.steel;
      });
    });
    expectIssue(
      unknownType.report,
      'TRAINER-TYPE-BOOST-UNKNOWN',
      `${ROSTER_FILE}.typeBoostItems[16].typeId`,
    );
  });

  it('accepts a default-form evolution reached from a regional wild root', () => {
    // Galarian Farfetch'd is local to T4 and evolves into default-form
    // Sirfetch'd; the accepted validator seeds wild forms, so T4 rosters may
    // use Sirfetch'd.
    const regionalEvolution = validateCopy((contentDir) => {
      editJson(path.join(contentDir, ROSTER_FILE), (file) => {
        const roster = file.records.find(
          (record: any) => record.id === 'ridgewalker/T4/base',
        );
        roster.rows[0].speciesId = 'sirfetchd';
      });
    });
    expect(regionalEvolution.result.status, regionalEvolution.result.stdout).toBe(
      0,
    );
  });
});

describe('rest-refreshed rematch flags', () => {
  it('carries a content-declared ordinary-trainer rematch flag for rest to clear', async () => {
    const contentDir = copyProductionContent();
    const flagsFile = path.join(
      path.dirname(contentDir),
      'quests/flags.json',
    );
    editJson(flagsFile, (flags) => {
      flags.flags.push({
        id: 'world.rematch.ordinary-trainer',
        owner: 'world',
        initial: true,
        refreshOnRest: true,
      });
      flags.flags.push({
        id: 'world.other.not-refreshed',
        owner: 'world',
        initial: true,
      });
    });
    const validation = runCli('validate', ['--content-dir', contentDir]);
    expect(validation.status, validation.stdout).toBe(0);

    const outDir = makeTempDir('trainer-rematch-content');
    const build = await runProductionContentBuild(contentDir, outDir);
    expect(build.ok, JSON.stringify(build.issues)).toBe(true);
    const manifest = readJson(path.join(outDir, 'manifest.json'));
    const session = await openContent(
      manifest,
      new DirectoryChunkSource(path.join(outDir, 'chunks')),
    );
    const services = await loadServiceCatalog(session);
    expect(services.restResetFlags).toContain('world.rematch.ordinary-trainer');
    expect(services.restResetFlags).not.toContain(
      'world.other.not-refreshed',
    );
  }, 240_000);

  it('rejects a rematch flag that is not rest-refreshed and a rest-refreshed defeat record', () => {
    const rematch = validateCopy((contentDir) => {
      const flagsFile = path.join(
        path.dirname(contentDir),
        'quests/flags.json',
      );
      editJson(flagsFile, (flags) => {
        flags.flags.push({
          id: 'world.rematch.ordinary-a',
          owner: 'world',
          initial: true,
        });
      });
    });
    expectIssuePrefix(rematch.report, 'QST-FLAG', 'flags.json.flags[');

    const defeated = validateCopy((contentDir) => {
      const flagsFile = path.join(
        path.dirname(contentDir),
        'quests/flags.json',
      );
      editJson(flagsFile, (flags) => {
        flags.flags.push({
          id: 'world.trainer.ordinary-a.defeated',
          owner: 'world',
          initial: true,
          refreshOnRest: true,
        });
      });
    });
    expectIssuePrefix(defeated.report, 'QST-FLAG', 'flags.json.flags[');
  });
});

describe('ordinary trainer rematch state', () => {
  it('uses the base roster first, is blocked after a win, and offers the rematch after rest', async () => {
    const { session } = await loadProductionSaveContent();
    const catalog = await loadTrainerCatalog(session);
    const placementId = 'ridgewalker-hearthplain-1';
    const flags = ordinaryTrainerFlags(placementId);
    expect(flags).toEqual({
      defeated: 'world.trainer.ridgewalker-hearthplain-1.defeated',
      rematch: 'world.rematch.ridgewalker-hearthplain-1',
    });

    const initial = { flags: [] as string[] };
    expect(
      selectOrdinaryTrainerRoster({
        catalog,
        snapshot: initial,
        placementId,
        classId: 'ridgewalker',
        tier: 'T1',
        zoneBandHigh: 10,
      }),
    ).toMatchObject({
      variant: 'base',
      level: 8,
      roster: { id: 'ridgewalker/T1/base' },
    });

    const content = testGameContent();
    const base = gameSnapshot();
    const defeated = replaceSaveBody(base, {
      flags: [...base.flags, flags.defeated, flags.rematch],
    });
    expect(ordinaryTrainerState(defeated, placementId)).toEqual({
      available: false,
      variant: 'rematch',
    });
    expect(
      selectOrdinaryTrainerRoster({
        catalog,
        snapshot: defeated,
        placementId,
        classId: 'ridgewalker',
        tier: 'T1',
        zoneBandHigh: 10,
      }),
    ).toBeNull();

    const rested = restAtHealingPoint(
      defeated,
      content.progression,
      {
        zoneId: 'hearthplain',
        subAreaId: 'starter-town',
        anchorId: 'starter-town-healing-door',
      },
      { refreshFlags: [flags.rematch] },
    );
    expect(rested.snapshot.flags).not.toContain(flags.rematch);
    expect(rested.snapshot.flags).toContain(flags.defeated);
    expect(ordinaryTrainerState(rested.snapshot, placementId)).toEqual({
      available: true,
      variant: 'rematch',
    });
    expect(
      selectOrdinaryTrainerRoster({
        catalog,
        snapshot: rested.snapshot,
        placementId,
        classId: 'ridgewalker',
        tier: 'T1',
        zoneBandHigh: 10,
      }),
    ).toMatchObject({
      variant: 'rematch',
      level: 10,
      roster: { id: 'ridgewalker/T1/rematch' },
    });
  });
});

describe('ordinary trainer placement validation negative cases', () => {
  it('rejects an unknown class/tier, a missing NPC binding, and a missing rematch flag', () => {
    const { result, report } = validateCopy((contentDir) => {
      editJson(path.join(contentDir, 'design/trainer-placements.json'), (value) => {
        value.records[0].trainerClassId = 'bogus-class';
        value.records[0].tier = 'T1';
        value.records[1].objectId = 'missing-npc';
      });
      editJson(
        path.join(path.dirname(contentDir), 'quests/flags.json'),
        (flags) => {
          flags.flags = flags.flags.filter(
            (flag: { id: string }) =>
              flag.id !== 'world.rematch.harborline-angler-1',
          );
        },
      );
    });
    expect(result.status).toBe(1);
    expectIssuePrefix(
      report,
      'TRAINER-PLACEMENT-CLASS',
      'design/trainer-placements.json.records.harborline-duelist-1',
    );
    expectIssuePrefix(
      report,
      'TRAINER-PLACEMENT-ROSTER',
      'design/trainer-placements.json.records.harborline-duelist-1',
    );
    expectIssuePrefix(
      report,
      'TRAINER-PLACEMENT-TIER',
      'design/trainer-placements.json.records.harborline-duelist-1',
    );
    expectIssuePrefix(
      report,
      'TRAINER-PLACEMENT-ASSET',
      'design/trainer-placements.json.records.harborline-duelist-1',
    );
    expectIssuePrefix(
      report,
      'TRAINER-PLACEMENT-SITE',
      'design/trainer-placements.json.records.harborline-road-carrier-1',
    );
    expectIssuePrefix(
      report,
      'TRAINER-PLACEMENT-INTERACTION',
      'design/trainer-placements.json.records.harborline-road-carrier-1',
    );
    expectIssuePrefix(
      report,
      'TRAINER-PLACEMENT-FLAG',
      'design/trainer-placements.json.records.harborline-angler-1',
    );
  });
});
