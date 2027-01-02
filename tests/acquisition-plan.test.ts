import { describe, expect, it } from 'vitest';
import {
  computeAcquisitionPlanHash,
  deriveAcquisitionPlan,
  type AcquisitionPlannerInput,
} from '@pokeworld/core';

type SpeciesInput = AcquisitionPlannerInput['species'][number];
type FormInput = AcquisitionPlannerInput['forms'][number];

function species(
  id: string,
  overrides: Partial<SpeciesInput> = {},
): SpeciesInput {
  return {
    id,
    defaultFormKey: id,
    isLegendary: false,
    isMythical: false,
    ...overrides,
  };
}

function form(
  id: string,
  overrides: Partial<FormInput> = {},
): FormInput {
  return {
    id,
    speciesId: id,
    kind: 'default',
    variantFlag: false,
    acquisition: { kind: 'wild' },
    ...overrides,
  };
}

type EvolutionInput = AcquisitionPlannerInput['evolutions'][number];

function evolution(
  id: string,
  sourceFormKey: string,
  targetFormKey: string,
  overrides: Partial<EvolutionInput> = {},
): EvolutionInput {
  return {
    id,
    sourceFormKey,
    targetFormKey,
    method: 'level-up',
    conditions: [{ kind: 'level', level: 16 }],
    ...overrides,
  };
}

function input(overrides: Partial<AcquisitionPlannerInput> = {}): AcquisitionPlannerInput {
  return {
    contentVersion: 'sha256-test',
    scope: {
      zoneIds: ['zone-a'],
      questIds: [],
      wildEntryIds: ['w-alpha', 'w-beta'],
      itemIds: ['poke-ball'],
      ballIds: ['poke-ball'],
      evolutionOutcomeIds: ['evo-gamma'],
    },
    species: [
      species('alpha'),
      species('beta'),
      species('gamma'),
    ],
    forms: [
      form('alpha'),
      form('beta'),
      form('gamma', { acquisition: { kind: 'evolution' } }),
    ],
    evolutions: [
      {
        id: 'evo-gamma',
        sourceFormKey: 'beta',
        targetFormKey: 'gamma',
        method: 'level-up',
        conditions: [{ kind: 'level', level: 16 }],
      },
    ],
    wildEntries: [
      { id: 'w-alpha', speciesId: 'alpha', formKey: 'alpha' },
      { id: 'w-beta', speciesId: 'beta', formKey: 'beta' },
    ],
    zoneAppearances: [
      { entryId: 'w-alpha', zoneId: 'zone-a', placement: 'primary' },
      { entryId: 'w-beta', zoneId: 'zone-a', placement: 'primary' },
    ],
    quests: [],
    itemLimits: [],
    starterPoolIds: ['alpha', 'beta'],
    starterSelection: { kind: 'all' },
    ...overrides,
  };
}

describe('synthetic acquisition plan', () => {
  it('builds one deterministic plan from one starter that covers the content scope', () => {
    const result = deriveAcquisitionPlan(input());
    expect(result.issues).toEqual([]);
    expect(result.plan).not.toBeNull();
    const plan = result.plan!;

    expect(plan.targets.speciesIds).toEqual(['alpha', 'beta', 'gamma']);
    expect(plan.targets.variantFormKeys).toEqual([]);
    expect(plan.starter).toMatchObject({ speciesId: 'alpha', formKey: 'alpha' });
    expect(plan.steps.map((step) => [step.kind, step.target.speciesId])).toEqual([
      ['starter', 'alpha'],
      ['wild', 'beta'],
      ['evolution', 'gamma'],
    ]);
    const evolution = plan.steps.find((step) => step.kind === 'evolution')!;
    const beta = plan.steps.find((step) => step.target.speciesId === 'beta')!;
    expect(evolution.dependsOn).toContain(beta.id);
    const gammaIndex = plan.steps.indexOf(evolution);
    const betaIndex = plan.steps.indexOf(beta);
    expect(gammaIndex).toBeGreaterThan(betaIndex);
    expect(computeAcquisitionPlanHash(plan)).toMatch(/^sha256-[0-9a-f]{64}$/);
  });

  it('is deterministic regardless of input record order', () => {
    const base = input();
    const reversed = input({
      species: [...base.species].reverse(),
      forms: [...base.forms].reverse(),
      evolutions: [...base.evolutions].reverse(),
      wildEntries: [...base.wildEntries].reverse(),
      zoneAppearances: [...base.zoneAppearances].reverse(),
      starterPoolIds: [...base.starterPoolIds].reverse(),
    });
    const first = deriveAcquisitionPlan(base);
    const second = deriveAcquisitionPlan(reversed);
    expect(second.issues).toEqual([]);
    expect(second.plan).toEqual(first.plan);
    expect(second.planHash).toBe(first.planHash);
  });

  it('derives targets from content rather than a hand-listed set', () => {
    const base = input();
    const expanded = input({
      scope: {
        ...base.scope,
        wildEntryIds: [...base.scope.wildEntryIds, 'w-delta'],
      },
      species: [...base.species, species('delta')],
      forms: [...base.forms, form('delta')],
      wildEntries: [
        ...base.wildEntries,
        { id: 'w-delta', speciesId: 'delta', formKey: 'delta' },
      ],
      zoneAppearances: [
        ...base.zoneAppearances,
        { entryId: 'w-delta', zoneId: 'zone-a', placement: 'primary' },
      ],
    });
    const result = deriveAcquisitionPlan(expanded);
    expect(result.issues).toEqual([]);
    expect(result.plan!.targets.speciesIds).toContain('delta');
    expect(
      result.plan!.steps.some(
        (step) => step.kind === 'wild' && step.target.speciesId === 'delta',
      ),
    ).toBe(true);
  });

  it('blocks a route that double-spends a limited consumed item', () => {
    const base = input();
    const limited = input({
      scope: {
        ...base.scope,
        wildEntryIds: ['w-alpha', 'w-beta'],
        evolutionOutcomeIds: ['evo-gamma', 'evo-delta'],
        itemIds: ['poke-ball', 'scroll'],
      },
      species: [...base.species, species('delta')],
      forms: [
        form('alpha'),
        form('beta'),
        form('gamma', { acquisition: { kind: 'evolution' } }),
        form('delta', { acquisition: { kind: 'evolution' } }),
      ],
      evolutions: [
        evolution('evo-gamma', 'beta', 'gamma', {
          method: 'use-item',
          itemUse: { itemId: 'scroll', consumed: true },
        }),
        evolution('evo-delta', 'beta', 'delta', {
          method: 'use-item',
          itemUse: { itemId: 'scroll', consumed: true },
        }),
      ],
      itemLimits: [
        { kind: 'item', id: 'scroll-limit', itemIds: ['scroll'], limit: 1 },
      ],
    });
    const result = deriveAcquisitionPlan(limited);
    expect(result.plan).toBeNull();
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'ACQUISITION-PLAN-LIMIT',
        location: 'acquisition-plan.limit.scroll-limit',
      }),
    );

    const enough = deriveAcquisitionPlan(
      input({
        ...limited,
        itemLimits: [
          { kind: 'item', id: 'scroll-limit', itemIds: ['scroll'], limit: 2 },
        ],
      }),
    );
    expect(enough.issues).toEqual([]);
    expect(enough.plan).not.toBeNull();
  });

  it('reuses a limited form-change item without double-spending it', () => {
    const base = input();
    const reusable = input({
      scope: { ...base.scope, itemIds: ['poke-ball', 'catalog'] },
      forms: [
        form('alpha'),
        form('beta'),
        form('beta-fire', {
          speciesId: 'beta',
          kind: 'persistent',
          variantFlag: true,
          acquisition: { kind: 'form-change', itemIds: ['catalog'] },
        }),
        form('beta-water', {
          speciesId: 'beta',
          kind: 'persistent',
          variantFlag: true,
          acquisition: { kind: 'form-change', itemIds: ['catalog'] },
        }),
      ],
      evolutions: [],
      itemLimits: [
        { kind: 'item', id: 'catalog-limit', itemIds: ['catalog'], limit: 1 },
      ],
    });
    const result = deriveAcquisitionPlan(reusable);
    expect(result.issues).toEqual([]);
    const plan = result.plan!;
    expect(plan.targets.variantFormKeys).toEqual(['beta-fire', 'beta-water']);
    const formChanges = plan.steps.filter(
      (step) => step.kind === 'form-change',
    );
    expect(formChanges).toHaveLength(2);
    const beta = plan.steps.find(
      (step) => step.kind === 'wild' && step.target.speciesId === 'beta',
    )!;
    for (const step of formChanges) {
      expect(step.dependsOn).toContain(beta.id);
      expect(step.consumes).toEqual([]);
      expect(step.requires).toEqual([{ itemId: 'catalog', quantity: 1 }]);
    }
  });

  it('consumes the coin minimum for an item evolution', () => {
    const base = input();
    const coins = input({
      scope: { ...base.scope, itemIds: ['poke-ball', 'coin'] },
      evolutions: [
        evolution('evo-gamma', 'beta', 'gamma', {
          method: 'use-item',
          conditions: [
            { kind: 'level', level: 16 },
            { kind: 'coins', itemId: 'coin', minimum: 999 },
          ],
          itemUse: { itemId: 'coin', consumed: true },
        }),
      ],
      itemLimits: [
        { kind: 'item', id: 'coin-limit', itemIds: ['coin'], limit: 999 },
      ],
    });
    const result = deriveAcquisitionPlan(coins);
    expect(result.issues).toEqual([]);
    const evolutionStep = result.plan!.steps.find(
      (step) => step.kind === 'evolution',
    )!;
    expect(evolutionStep.consumes).toEqual([{ itemId: 'coin', quantity: 999 }]);
    expect(evolutionStep.requires).toEqual([{ itemId: 'coin', quantity: 999 }]);
  });

  it('folds an add-on outcome into the main evolution step instead of planning a second source', () => {
    const base = input();
    const withAddOn = input({
      scope: {
        ...base.scope,
        evolutionOutcomeIds: ['evo-gamma', 'evo-delta'],
      },
      species: [...base.species, species('delta')],
      forms: [
        ...base.forms,
        form('delta', { acquisition: { kind: 'evolution' } }),
      ],
      evolutions: [
        ...base.evolutions,
        evolution('evo-delta', 'beta', 'delta', {
          method: 'special',
          conditions: [
            { kind: 'level', level: 16 },
            { kind: 'party', requirement: { kind: 'free-slot' } },
          ],
          itemUse: { itemId: 'poke-ball', consumed: true },
        }),
      ],
    });
    const result = deriveAcquisitionPlan(withAddOn);
    expect(result.issues).toEqual([]);
    const plan = result.plan!;
    expect(plan.targets.speciesIds).toEqual([
      'alpha',
      'beta',
      'delta',
      'gamma',
    ]);
    expect(plan.steps.map((step) => [step.kind, step.target.speciesId])).toEqual([
      ['starter', 'alpha'],
      ['wild', 'beta'],
      ['evolution', 'gamma'],
    ]);
    expect(plan.steps.some((step) => step.id === 'species:delta')).toBe(false);
    expect(
      plan.steps.some((step) => step.id.startsWith('materialize:beta')),
    ).toBe(false);
    const main = plan.steps.find((step) => step.id === 'species:gamma')!;
    expect(main.routeId).toBe('evo-gamma');
    expect(main.covers).toEqual([
      { kind: 'species', id: 'gamma' },
      { kind: 'species', id: 'delta' },
    ]);
    expect(main.consumes).toEqual([{ itemId: 'poke-ball', quantity: 1 }]);
    expect(main.requires).toEqual([]);
  });

  it('chooses the declared per-save alternative branch and never the base form', () => {
    const base = input();
    const alternative = input({
      scope: {
        ...base.scope,
        questIds: ['quest-legendary'],
        evolutionOutcomeIds: ['evo-legendary-alt'],
      },
      species: [
        species('alpha'),
        species('beta'),
        species('legendary', { isLegendary: true }),
      ],
      forms: [
        form('alpha'),
        form('beta'),
        form('legendary', { acquisition: { kind: 'quest' } }),
        form('legendary-alt', {
          speciesId: 'legendary',
          kind: 'regional',
          variantFlag: true,
          acquisition: { kind: 'evolution' },
          perSaveAlternative: { alternativeTo: 'legendary' },
        }),
      ],
      evolutions: [evolution('evo-legendary-alt', 'beta', 'legendary-alt')],
      quests: [
        {
          id: 'quest-legendary',
          kind: 'legendary-mythical',
          speciesId: 'legendary',
          uniqueEncounter: {
            speciesId: 'legendary',
            acquisition: 'capture',
            formChoice: {
              options: [{ formKey: 'legendary' }, { formKey: 'legendary-alt' }],
            },
          },
          handlerIds: ['handler-a'],
        },
      ],
    });
    const result = deriveAcquisitionPlan(alternative);
    expect(result.issues).toEqual([]);
    const plan = result.plan!;
    expect(plan.targets.speciesIds).toEqual(['alpha', 'beta', 'legendary']);
    expect(plan.targets.variantFormKeys).toEqual(['legendary-alt']);
    const acquisition = plan.steps.find(
      (step) => step.target.speciesId === 'legendary' && step.kind !== 'quest-resolve',
    )!;
    expect(acquisition.target.formKey).toBe('legendary-alt');
    expect(acquisition.covers).toEqual(
      expect.arrayContaining([
        { kind: 'species', id: 'legendary' },
        { kind: 'variant-form', id: 'legendary-alt' },
      ]),
    );
    expect(
      plan.steps.some(
        (step) =>
          step.kind !== 'quest-resolve' && step.target.formKey === 'legendary',
      ),
    ).toBe(false);
    const resolve = plan.steps.find((step) => step.kind === 'quest-resolve')!;
    expect(resolve.dependsOn).toContain(acquisition.id);
    expect(plan.steps.indexOf(resolve)).toBeGreaterThan(
      plan.steps.indexOf(acquisition),
    );
    expect(resolve.handlerIds).toEqual(['handler-a']);
  });

  it('fails rather than falling back to the base form when the alternative has no route', () => {
    const base = input();
    const alternative = input({
      scope: {
        ...base.scope,
        questIds: ['quest-legendary'],
        evolutionOutcomeIds: [],
      },
      species: [
        species('alpha'),
        species('beta'),
        species('legendary', { isLegendary: true }),
      ],
      forms: [
        form('alpha'),
        form('beta'),
        form('legendary', { acquisition: { kind: 'quest' } }),
        form('legendary-alt', {
          speciesId: 'legendary',
          kind: 'regional',
          variantFlag: true,
          acquisition: { kind: 'evolution' },
          perSaveAlternative: { alternativeTo: 'legendary' },
        }),
      ],
      evolutions: [],
      quests: [
        {
          id: 'quest-legendary',
          kind: 'legendary-mythical',
          speciesId: 'legendary',
          uniqueEncounter: {
            speciesId: 'legendary',
            acquisition: 'capture',
            formChoice: {
              options: [{ formKey: 'legendary' }, { formKey: 'legendary-alt' }],
            },
          },
        },
      ],
    });
    const result = deriveAcquisitionPlan(alternative);
    expect(result.plan).toBeNull();
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'ACQUISITION-PLAN-UNOBTAINABLE',
        location: 'acquisition-plan.species.legendary',
      }),
    );
  });

  it('rejects a species that declares both branches of a per-save alternative', () => {
    const base = input();
    const both = input({
      species: [...base.species, species('legendary', { isLegendary: true })],
      forms: [
        ...base.forms,
        form('legendary', { acquisition: { kind: 'quest' } }),
        form('legendary-a', {
          speciesId: 'legendary',
          kind: 'regional',
          variantFlag: true,
          acquisition: { kind: 'quest' },
          perSaveAlternative: { alternativeTo: 'legendary' },
        }),
        form('legendary-b', {
          speciesId: 'legendary',
          kind: 'regional',
          variantFlag: true,
          acquisition: { kind: 'quest' },
          perSaveAlternative: { alternativeTo: 'legendary' },
        }),
      ],
      quests: [
        {
          id: 'quest-legendary',
          kind: 'legendary-mythical',
          speciesId: 'legendary',
          uniqueEncounter: {
            speciesId: 'legendary',
            acquisition: 'capture',
            formChoice: {
              options: [{ formKey: 'legendary-a' }, { formKey: 'legendary-b' }],
            },
          },
        },
      ],
      scope: { ...base.scope, questIds: ['quest-legendary'] },
    });
    const result = deriveAcquisitionPlan(both);
    expect(result.plan).toBeNull();
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'ACQUISITION-PLAN-ALTERNATIVE',
      }),
    );
  });

  it('supplies a new source instance for each branching evolution', () => {
    const base = input();
    const branching = input({
      scope: {
        ...base.scope,
        wildEntryIds: ['w-alpha', 'w-beta'],
        evolutionOutcomeIds: ['evo-gamma', 'evo-delta'],
      },
      species: [
        species('alpha'),
        species('beta'),
        species('gamma', { defaultFormKey: 'gamma' }),
        species('delta'),
      ],
      forms: [
        form('alpha'),
        form('beta'),
        form('gamma', { acquisition: { kind: 'evolution' } }),
        form('delta', { acquisition: { kind: 'evolution' } }),
      ],
      evolutions: [
        evolution('evo-gamma', 'beta', 'gamma'),
        evolution('evo-delta', 'beta', 'delta'),
      ],
    });
    const result = deriveAcquisitionPlan(branching);
    expect(result.issues).toEqual([]);
    const plan = result.plan!;
    const betaSupplies = plan.steps.filter(
      (step) => step.target.formKey === 'beta' && step.kind === 'wild',
    );
    expect(betaSupplies).toHaveLength(2);
    const evolutions = plan.steps.filter((step) => step.kind === 'evolution');
    expect(evolutions).toHaveLength(2);
    const supplyIds = new Set(betaSupplies.map((step) => step.id));
    for (const step of evolutions) {
      expect(step.dependsOn.some((dependency) => supplyIds.has(dependency))).toBe(
        true,
      );
    }
    expect(new Set(evolutions.map((step) => step.dependsOn[0])).size).toBe(2);
  });

  it('blocks a unique species from supplying two branches', () => {
    const base = input();
    const branching = input({
      scope: {
        ...base.scope,
        wildEntryIds: ['w-alpha', 'w-cosmo'],
        evolutionOutcomeIds: ['evo-sol', 'evo-lun'],
      },
      species: [
        species('alpha'),
        species('cosmo', { isLegendary: true }),
        species('sol', { isLegendary: true }),
        species('lun', { isLegendary: true }),
      ],
      forms: [
        form('alpha'),
        form('cosmo'),
        form('sol', { acquisition: { kind: 'evolution' } }),
        form('lun', { acquisition: { kind: 'evolution' } }),
      ],
      evolutions: [
        evolution('evo-sol', 'cosmo', 'sol'),
        evolution('evo-lun', 'cosmo', 'lun'),
      ],
      wildEntries: [
        { id: 'w-alpha', speciesId: 'alpha', formKey: 'alpha' },
        { id: 'w-cosmo', speciesId: 'cosmo', formKey: 'cosmo' },
      ],
      zoneAppearances: [
        { entryId: 'w-alpha', zoneId: 'zone-a', placement: 'primary' },
        { entryId: 'w-cosmo', zoneId: 'zone-a', placement: 'primary' },
      ],
      starterPoolIds: ['alpha'],
    });
    const result = deriveAcquisitionPlan(branching);
    expect(result.plan).toBeNull();
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'ACQUISITION-PLAN-UNIQUE',
        location: 'acquisition-plan.instance.cosmo',
      }),
    );
  });

  it('does not evolve into a variant form of an already-filled unique species slot', () => {
    const base = input();
    const filled = input({
      scope: {
        ...base.scope,
        questIds: ['quest-legendary'],
        evolutionOutcomeIds: ['evo-legendary-alt'],
      },
      species: [
        species('alpha'),
        species('beta'),
        species('legendary', { isLegendary: true }),
      ],
      forms: [
        form('alpha'),
        form('beta'),
        form('legendary', { acquisition: { kind: 'quest' } }),
        form('legendary-alt', {
          speciesId: 'legendary',
          kind: 'regional',
          variantFlag: true,
          acquisition: { kind: 'evolution' },
        }),
      ],
      evolutions: [evolution('evo-legendary-alt', 'beta', 'legendary-alt')],
      quests: [
        {
          id: 'quest-legendary',
          kind: 'legendary-mythical',
          speciesId: 'legendary',
          uniqueEncounter: {
            speciesId: 'legendary',
            acquisition: 'capture',
          },
        },
      ],
    });
    const result = deriveAcquisitionPlan(filled);
    expect(result.plan).toBeNull();
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'ACQUISITION-PLAN-UNOBTAINABLE',
        location: 'acquisition-plan.variant-form.legendary-alt',
      }),
    );
  });

  it('blocks an ordering cycle between evolution routes', () => {
    const base = input();
    const cycled = input({
      scope: {
        ...base.scope,
        wildEntryIds: ['w-alpha', 'w-gamma'],
        evolutionOutcomeIds: ['evo-gamma', 'evo-delta'],
      },
      species: [
        species('alpha'),
        species('gamma'),
        species('delta'),
      ],
      forms: [
        form('alpha'),
        form('gamma', { acquisition: { kind: 'evolution' } }),
        form('delta', { acquisition: { kind: 'evolution' } }),
      ],
      evolutions: [
        evolution('evo-gamma', 'delta', 'gamma'),
        evolution('evo-delta', 'gamma', 'delta'),
      ],
      wildEntries: [
        { id: 'w-alpha', speciesId: 'alpha', formKey: 'alpha' },
        { id: 'w-gamma', speciesId: 'gamma', formKey: 'gamma' },
      ],
      zoneAppearances: [
        { entryId: 'w-alpha', zoneId: 'zone-a', placement: 'primary' },
        { entryId: 'w-gamma', zoneId: 'zone-a', placement: 'primary' },
      ],
      starterPoolIds: ['alpha'],
    });
    const result = deriveAcquisitionPlan(cycled);
    expect(result.plan).toBeNull();
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: 'ACQUISITION-PLAN-ORDER' }),
    );
  });

  it('fails when an in-scope species has no admitted route', () => {
    const base = input();
    const missing = input({
      species: [...base.species, species('delta')],
      forms: [
        form('alpha'),
        form('beta'),
        form('gamma', { acquisition: { kind: 'evolution' } }),
        form('delta', { acquisition: { kind: 'evolution' } }),
      ],
      wildEntries: [
        ...base.wildEntries,
        { id: 'w-delta', speciesId: 'delta', formKey: 'delta' },
      ],
      zoneAppearances: [
        ...base.zoneAppearances,
        { entryId: 'w-delta', zoneId: 'zone-a', placement: 'primary' },
      ],
      scope: {
        ...base.scope,
        wildEntryIds: [...base.scope.wildEntryIds, 'w-delta'],
      },
    });
    const result = deriveAcquisitionPlan(missing);
    expect(result.plan).toBeNull();
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'ACQUISITION-PLAN-UNOBTAINABLE',
        location: 'acquisition-plan.species.delta',
      }),
    );
  });

  it('fails when a quest root or its acquisition record is missing', () => {
    const base = input();
    const missingQuest = deriveAcquisitionPlan(
      input({
        scope: { ...base.scope, questIds: ['quest-absent'] },
      }),
    );
    expect(missingQuest.plan).toBeNull();
    expect(missingQuest.issues).toContainEqual(
      expect.objectContaining({
        code: 'ACQUISITION-PLAN-QUEST',
        location: 'acquisition-plan.quest.quest-absent',
      }),
    );

    const missingAcquisition = deriveAcquisitionPlan(
      input({
        scope: { ...base.scope, questIds: ['quest-broken'] },
        species: [...base.species, species('legendary', { isLegendary: true })],
        forms: [
          ...base.forms,
          form('legendary', { acquisition: { kind: 'quest' } }),
        ],
        quests: [
          {
            id: 'quest-broken',
            kind: 'legendary-mythical',
            speciesId: 'legendary',
          },
        ],
      }),
    );
    expect(missingAcquisition.plan).toBeNull();
    expect(missingAcquisition.issues).toContainEqual(
      expect.objectContaining({
        code: 'ACQUISITION-PLAN-QUEST',
        location: 'acquisition-plan.quest.quest-broken.uniqueEncounter',
      }),
    );
  });

  it('fails when capture balls are exhausted by the per-save limits', () => {
    const base = input();
    const limitedBalls = input({
      scope: {
        ...base.scope,
        wildEntryIds: ['w-alpha', 'w-beta', 'w-delta'],
        ballIds: ['limited-ball'],
        itemIds: ['limited-ball'],
      },
      species: [...base.species, species('delta')],
      forms: [...base.forms, form('delta')],
      wildEntries: [
        ...base.wildEntries,
        { id: 'w-delta', speciesId: 'delta', formKey: 'delta' },
      ],
      zoneAppearances: [
        ...base.zoneAppearances,
        { entryId: 'w-delta', zoneId: 'zone-a', placement: 'primary' },
      ],
      itemLimits: [
        { kind: 'item', id: 'ball-limit', itemIds: ['limited-ball'], limit: 1 },
      ],
    });
    const result = deriveAcquisitionPlan(limitedBalls);
    expect(result.plan).toBeNull();
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: 'ACQUISITION-PLAN-LIMIT' }),
    );
  });

  it('fails when no starter-eligible slice target exists', () => {
    const result = deriveAcquisitionPlan(
      input({
        starterSelection: { kind: 'subset', speciesIds: ['gamma'] },
      }),
    );
    expect(result.plan).toBeNull();
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'ACQUISITION-PLAN-STARTER',
        location: 'acquisition-plan.starter',
      }),
    );
  });

  it('materializes an extra intermediate source instance through its evolution chain', () => {
    const base = input();
    const chained = input({
      scope: {
        ...base.scope,
        wildEntryIds: ['w-alpha'],
        evolutionOutcomeIds: ['evo-beta', 'evo-gamma', 'evo-delta'],
      },
      species: [
        species('alpha'),
        species('beta'),
        species('gamma'),
        species('delta'),
      ],
      forms: [
        form('alpha'),
        form('beta', { acquisition: { kind: 'evolution' } }),
        form('gamma', { acquisition: { kind: 'evolution' } }),
        form('delta', { acquisition: { kind: 'evolution' } }),
      ],
      evolutions: [
        evolution('evo-beta', 'alpha', 'beta'),
        evolution('evo-gamma', 'beta', 'gamma'),
        evolution('evo-delta', 'beta', 'delta'),
      ],
      wildEntries: [{ id: 'w-alpha', speciesId: 'alpha', formKey: 'alpha' }],
      zoneAppearances: [
        { entryId: 'w-alpha', zoneId: 'zone-a', placement: 'primary' },
      ],
      starterPoolIds: ['alpha'],
    });
    const result = deriveAcquisitionPlan(chained);
    expect(result.issues).toEqual([]);
    const plan = result.plan!;
    const betaSupplies = plan.steps.filter(
      (step) => step.target.formKey === 'beta',
    );
    expect(betaSupplies.map((step) => step.id).sort()).toEqual([
      'materialize:beta:2',
      'species:beta',
    ]);
    expect(
      betaSupplies.find((step) => step.id === 'materialize:beta:2')!.kind,
    ).toBe('evolution');
    expect(
      plan.steps.some(
        (step) =>
          step.id === 'materialize:alpha:2' && step.kind === 'wild',
      ),
    ).toBe(true);
    const gamma = plan.steps.find(
      (step) => step.target.speciesId === 'gamma',
    )!;
    const delta = plan.steps.find(
      (step) => step.target.speciesId === 'delta',
    )!;
    const betaIds = new Set(betaSupplies.map((step) => step.id));
    expect(gamma.dependsOn.some((dependency) => betaIds.has(dependency))).toBe(
      true,
    );
    expect(delta.dependsOn.some((dependency) => betaIds.has(dependency))).toBe(
      true,
    );
    expect(gamma.dependsOn[0]).not.toBe(delta.dependsOn[0]);
  });

  it('fails a required species target with no route instead of shrinking the target set', () => {
    const base = input();
    const result = deriveAcquisitionPlan(
      input({
        requiredSpeciesIds: ['delta'],
        species: [...base.species, species('delta')],
        forms: [
          ...base.forms,
          form('delta', { acquisition: { kind: 'quest' } }),
        ],
      }),
    );
    expect(result.plan).toBeNull();
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'ACQUISITION-PLAN-UNOBTAINABLE',
        location: 'acquisition-plan.species.delta',
      }),
    );
  });

  it('fails a required variant form with no admitted route', () => {
    const base = input();
    const result = deriveAcquisitionPlan(
      input({
        requiredVariantFormKeys: ['beta-fire'],
        forms: [
          ...base.forms,
          form('beta-fire', {
            speciesId: 'beta',
            kind: 'persistent',
            variantFlag: true,
            acquisition: { kind: 'form-change', itemIds: ['catalog'] },
          }),
        ],
      }),
    );
    expect(result.plan).toBeNull();
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: 'ACQUISITION-PLAN-UNOBTAINABLE',
        location: 'acquisition-plan.variant-form.beta-fire',
      }),
    );
  });
});
