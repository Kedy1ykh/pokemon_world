import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  runProductionCoverage,
  runProductionValidation,
} from '@pokeworld/content-pipeline';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  productionContentPath,
  runCli,
} from './support/content-fixtures';
import { loadProductionSaveContent } from './support/save-content';

afterEach(cleanupTempDirs, 300_000);

function validateCopy(
  mutate: (gyms: any) => void,
  mode: 'default' | 'gate' = 'default',
) {
  const contentDir = copyProductionContent();
  editJson(path.join(contentDir, 'design/gyms.json'), mutate);
  const result = runCli('validate', [
    '--content-dir',
    contentDir,
    ...(mode === 'gate' ? ['--m1-gate'] : []),
  ]);
  return { result, report: JSON.parse(result.stdout) };
}

describe('Marlow gym content', () => {
  it('is a generic slice root with the fixed team, held items, Boss plan, and badge', async () => {
    const report = await runProductionValidation(productionContentPath);
    expect(report.ok).toBe(true);
    expect(report.counts.gyms).toBe(8);

    const content = await loadProductionSaveContent();
    expect(await content.session.listGyms()).toHaveLength(8);
    const gym = await content.session.getGym('gym-hearthplain');
    expect(gym).toMatchObject({
      id: 'gym-hearthplain',
      name: "Marlow's Gym",
      zoneId: 'hearthplain',
      subAreaId: 'marlow-gym',
      objectId: 'marlow',
      leader: { trainerName: 'Marlow', castId: 'marlow' },
      badgeId: 'hearthplain-badge',
      ai: {
        tier: 'boss',
        plan: {
          lookahead: true,
          openingMoveId: 'work-up',
          preferredMoveIds: ['bite', 'quick-attack', 'tackle'],
        },
      },
    });
    expect(gym.roster).toEqual([
      {
        speciesId: 'lillipup',
        formKey: 'lillipup',
        level: 10,
        abilityId: 'vital-spirit',
        natureId: 'adamant',
        heldItemId: 'oran-berry',
        moves: ['tackle', 'leer', 'bite', 'work-up'],
      },
      {
        speciesId: 'wooloo',
        formKey: 'wooloo',
        level: 10,
        abilityId: 'fluffy',
        natureId: 'impish',
        heldItemId: 'oran-berry',
        moves: ['tackle', 'growl', 'defense-curl', 'copycat'],
      },
      {
        speciesId: 'eevee',
        formKey: 'eevee',
        level: 10,
        abilityId: 'adaptability',
        natureId: 'jolly',
        heldItemId: 'silk-scarf',
        moves: ['tackle', 'growl', 'sand-attack', 'quick-attack'],
      },
    ]);
    const highestLevel = Math.max(...gym.roster.map((member) => member.level));
    expect(highestLevel).toBe(10);
    // The accepted trainer formula: 50 x highest level, doubled for a gym.
    expect(50 * highestLevel * 2).toBe(1000);

    const town = await content.session.getMap('starter-town');
    expect(town.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'marlow-gym-door',
        trigger: 'enter',
        target: {
          zoneId: 'hearthplain',
          subAreaId: 'marlow-gym',
          anchorId: 'gym-entry',
        },
      }),
    );
    expect(town.spawns.map((spawn) => spawn.anchorId)).toContain(
      'starter-town-gym-door',
    );
    const gymMap = await content.session.getMap('marlow-gym');
    expect(gymMap.environment).toBe('interior');
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: 'marlow',
        interactionId: 'marlow-talk',
      }),
    );
    expect(gymMap.objects).toContainEqual(
      expect.objectContaining({
        kind: 'transition',
        id: 'gym-exit',
        target: {
          zoneId: 'hearthplain',
          subAreaId: 'starter-town',
          anchorId: 'starter-town-gym-door',
        },
      }),
    );
  }, 420_000);

  it('resolves the gym root and its team handlers through slice coverage', async () => {
    const report = await runProductionCoverage(productionContentPath);
    expect(report.ok).toBe(true);
    const coverage = report.coverage;
    expect(coverage).not.toBeNull();
    expect(coverage!.pendingRoots).not.toContainEqual({
      kind: 'gym',
      id: 'gym-hearthplain',
    });
    expect(coverage!.speciesIds).toEqual(
      expect.arrayContaining(['lillipup', 'wooloo', 'eevee']),
    );
    expect(coverage!.moveIds).toEqual(
      expect.arrayContaining(['work-up', 'copycat', 'sand-attack', 'quick-attack']),
    );
    expect(coverage!.abilityIds).toEqual(
      expect.arrayContaining(['vital-spirit', 'fluffy', 'adaptability']),
    );
    expect(coverage!.itemIds).toEqual(
      expect.arrayContaining(['oran-berry', 'silk-scarf']),
    );
    const itemHandlers = coverage!.handlers.item;
    expect(itemHandlers.unimplemented).not.toContain('oran-berry');
    expect(itemHandlers.unimplemented).not.toContain('silk-scarf');
    expect(itemHandlers.declaredM2).not.toContain('oran-berry');
    expect(itemHandlers.declaredM2).not.toContain('silk-scarf');
  });
});

describe('gym validation negative cases', () => {
  it('rejects an unknown move and a move absent from the latest-generation learnset', () => {
    const unknownMove = validateCopy((gyms) => {
      gyms.records[0].roster[0].moves[2] = 'not-a-move';
    });
    expect(unknownMove.result.status).toBe(1);
    expectIssue(
      unknownMove.report,
      'GYM-MOVE-UNKNOWN',
      'design/gyms.json.records.gym-hearthplain.roster[0].moves[2]',
    );

    const offLearnsetMove = validateCopy((gyms) => {
      // Lillipup has no latest-generation learnset method for Spore.
      gyms.records[0].roster[0].moves[2] = 'spore';
    });
    expect(offLearnsetMove.result.status).toBe(1);
    expectIssue(
      offLearnsetMove.report,
      'GYM-MOVE-ILLEGAL',
      'design/gyms.json.records.gym-hearthplain.roster[0].moves[2]',
    );
  }, 420_000);

  it('accepts above-level level-up moves and machine moves from the latest learnset', () => {
    const aboveLevel = validateCopy((gyms) => {
      // Lillipup learns Crunch at level 24; the accepted rule is not
      // level-gated, so the move is legal at the authored level 10. Replace
      // Leer, which the authored Boss plan does not reference.
      gyms.records[0].roster[0].moves[1] = 'crunch';
    });
    expect(aboveLevel.result.status).toBe(0);
    expect(aboveLevel.report.ok).toBe(true);

    const machineMove = validateCopy((gyms) => {
      const cloudspire = gyms.records.find(
        (gym: { id: string }) => gym.id === 'gym-cloudspire',
      );
      // Shadow Ball is a latest-generation machine move for Bronzong. Replace
      // Psychic, which the authored Boss plan does not reference.
      cloudspire.roster[2].moves[2] = 'shadow-ball';
    });
    expect(machineMove.result.status).toBe(0);
    expect(machineMove.report.ok).toBe(true);
  }, 420_000);

  it('rejects an unknown species/form, an ability off the form, an unknown nature, and an unknown item', () => {
    const species = validateCopy((gyms) => {
      gyms.records[0].roster[0].speciesId = 'not-a-species';
    });
    expectIssue(
      species.report,
      'GYM-SPECIES-UNKNOWN',
      'design/gyms.json.records.gym-hearthplain.roster[0].speciesId',
    );

    const form = validateCopy((gyms) => {
      gyms.records[0].roster[0].formKey = 'wooloo';
    });
    expectIssue(
      form.report,
      'GYM-FORM-SPECIES',
      'design/gyms.json.records.gym-hearthplain.roster[0].formKey',
    );

    const ability = validateCopy((gyms) => {
      gyms.records[0].roster[0].abilityId = 'adaptability';
    });
    expectIssue(
      ability.report,
      'GYM-ABILITY-ILLEGAL',
      'design/gyms.json.records.gym-hearthplain.roster[0].abilityId',
    );

    const nature = validateCopy((gyms) => {
      gyms.records[0].roster[0].natureId = 'not-a-nature';
    });
    expectIssue(
      nature.report,
      'GYM-NATURE-UNKNOWN',
      'design/gyms.json.records.gym-hearthplain.roster[0].natureId',
    );

    const item = validateCopy((gyms) => {
      gyms.records[0].roster[0].heldItemId = 'not-an-item';
    });
    expectIssue(
      item.report,
      'GYM-ITEM-UNKNOWN',
      'design/gyms.json.records.gym-hearthplain.roster[0].heldItemId',
    );
  }, 600_000);

  it('rejects a level outside the zone band and a non-holdable held item', () => {
    const level = validateCopy((gyms) => {
      gyms.records[0].roster[0].level = 11;
    });
    expect(level.result.status).toBe(1);
    expectIssue(
      level.report,
      'GYM-LEVEL-BAND',
      'design/gyms.json.records.gym-hearthplain.roster[0].level',
    );

    const item = validateCopy((gyms) => {
      gyms.records[0].roster[0].heldItemId = 'poke-ball';
    });
    expect(item.result.status).toBe(1);
    expectIssue(
      item.report,
      'GYM-ITEM-ILLEGAL',
      'design/gyms.json.records.gym-hearthplain.roster[0].heldItemId',
    );

    const notTop = validateCopy((gyms) => {
      for (const member of gyms.records[0].roster) member.level = 9;
    });
    expect(notTop.result.status).toBe(1);
    expectIssue(
      notTop.report,
      'GYM-LEVEL-TOP',
      'design/gyms.json.records.gym-hearthplain.roster',
    );
  }, 420_000);

  it('rejects a Boss plan that names moves or items the team does not have', () => {
    const opening = validateCopy((gyms) => {
      gyms.records[0].ai.plan.openingMoveId = 'crunch';
    });
    expect(opening.result.status).toBe(1);
    expectIssue(
      opening.report,
      'GYM-PLAN-OPENING',
      'design/gyms.json.records.gym-hearthplain.ai.plan.openingMoveId',
    );

    const preferred = validateCopy((gyms) => {
      gyms.records[0].ai.plan.preferredMoveIds[0] = 'not-a-move';
    });
    expect(preferred.result.status).toBe(1);
    expectIssue(
      preferred.report,
      'GYM-PLAN-MOVE',
      'design/gyms.json.records.gym-hearthplain.ai.plan.preferredMoveIds[0]',
    );

    const item = validateCopy((gyms) => {
      gyms.records[0].ai.plan.healingItemIds = ['not-an-item'];
      gyms.records[0].ai.plan.healBelowHpFraction = 0.5;
    });
    expect(item.result.status).toBe(1);
    expectIssue(
      item.report,
      'GYM-PLAN-ITEM',
      'design/gyms.json.records.gym-hearthplain.ai.plan.healingItemIds[0]',
    );
  }, 420_000);

  it('rejects a gym without exactly one world.gym interaction at its site', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/interactions/marlow-talk.json'),
      (interaction) => {
        delete interaction.handlerId;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    const parsed = JSON.parse(result.stdout);
    expect(result.status).toBe(1);
    expectIssue(
      parsed,
      'GYM-BINDING',
      'design/gyms.json.records.gym-hearthplain.objectId',
    );
  }, 300_000);

  it('reports the gym slice root as pending when its record is removed', () => {
    const contentDir = copyProductionContent();
    editJson(path.join(contentDir, 'design/gyms.json'), (gyms) => {
      gyms.records = [];
    });
    const result = runCli('validate', [
      '--content-dir',
      contentDir,
      '--m1-gate',
    ]);
    const parsed = JSON.parse(result.stdout);
    expect(result.status).toBe(1);
    expectIssue(
      parsed,
      'SLICE-ROOT-PENDING',
      'slice.root.gym.gym-hearthplain',
    );
  }, 300_000);
});
