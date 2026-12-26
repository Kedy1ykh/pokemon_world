import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  commitStarterChoice,
  createStarterPendingSnapshot,
  rollRivalStarter,
  rollStarterCandidates,
  validateSaveSnapshot,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  buildStarterCandidateViews,
  loadWorldCatalog,
  starterPoolFacts,
} from '@pokeworld/application';
import {
  cleanupTempDirs,
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';
import { sequenceRandom, zeroRandom } from './support/save-facts';

const SAVED_AT = '2026-01-01T00:00:00.000Z';

let content: ProductionSaveContent;

beforeAll(async () => {
  content = await loadProductionSaveContent();
}, 180000);
afterAll(cleanupTempDirs);

describe('save content facts from production content', () => {
  it('covers the full 1,025-species dex and all 94 unique species', () => {
    expect(content.facts.species).toHaveLength(1025);
    expect(content.facts.uniqueSpeciesIds).toHaveLength(94);
    expect(content.facts.variantFlagFormKeys).toHaveLength(99);
    expect(content.facts.perSaveAlternatives).toHaveLength(4);
    expect(content.facts.forms.length).toBeGreaterThan(1100);
    expect(content.catalog.poolSpeciesIds).toHaveLength(312);
  });

  it('selects the full 312-species pool for new games', async () => {
    const pool = await content.session.listStarters();
    const selection = await content.session.selectStarters();
    expect(pool).toHaveLength(312);
    expect(selection).toHaveLength(312);
    expect(selection.map((entry) => entry.id)).toEqual(
      content.catalog.poolSpeciesIds,
    );
    expect(selection.map((entry) => entry.id)).toEqual(
      pool.map((entry) => entry.id),
    );
    expect(content.facts.starterPoolSpeciesIds).toEqual(
      content.catalog.poolSpeciesIds,
    );
    expect(content.catalog.poolSpeciesIds).toEqual(
      expect.arrayContaining(['bulbasaur', 'pidgey', 'mareep', 'sprigatito']),
    );
  });

  it('exposes every authored map site as a pin location', async () => {
    const world = await loadWorldCatalog(content.session);
    const expected = [
      ...new Set(
        Object.values(world.worldIndexByMapId).flatMap((record) =>
          record.sites.map((site) => site.id),
        ),
      ),
    ].sort();
    expect(expected.length).toBeGreaterThan(0);
    expect(content.facts.mapSiteIds).toEqual(expected);
  });

  it('loads display data for every configured candidate', () => {
    const speciesById = new Map(
      content.facts.species.map((species) => [species.id, species] as const),
    );
    for (const speciesId of content.catalog.poolSpeciesIds) {
      const view = content.catalog.speciesById[speciesId];
      expect(view, speciesId).toBeDefined();
      expect(view!.formKey, speciesId).toBe(
        speciesById.get(speciesId)!.defaultFormKey,
      );
      expect(view!.name.length).toBeGreaterThan(0);
      expect(view!.types.length).toBeGreaterThan(0);
      expect(view!.startingMoves.length).toBeLessThanOrEqual(4);
      expect(view!.startingMoves.length, speciesId).toBeGreaterThan(0);
      expect(Object.keys(view!.abilityNames).length).toBeGreaterThan(0);
      expect(view!.spriteUrl).toMatch(/^\/content\/assets\//);
      const facts = content.catalog.factsById[speciesId];
      expect(facts, speciesId).toBeDefined();
      expect(facts!.standardAbilityIds.length).toBeGreaterThan(0);
      expect(view!.evolution.evolutions.length, speciesId).toBeGreaterThan(0);
      for (const move of view!.startingMoves) {
        expect(facts!.movePpById[move.moveId]).toBe(move.pp);
        expect(
          facts!.learnsetEntries.some(
            (entry) =>
              entry.moveId === move.moveId &&
              typeof entry.methods['level-up'] === 'number' &&
              entry.methods['level-up'] <= 5,
          ),
          `${speciesId}: ${move.moveId}`,
        ).toBe(true);
      }
    }
    const eevee = content.catalog.speciesById['eevee']!;
    expect(eevee.evolution.evolutions.length).toBeGreaterThan(2);
    expect(
      eevee.evolution.evolutions.map((branch) => branch.name),
    ).toEqual(expect.arrayContaining(['Vaporeon', 'Espeon', 'Sylveon']));
    expect(
      content.catalog.speciesById['pidgey']!.evolution.evolutions[0]?.name,
    ).toBe('Pidgeotto');
  });

  it('can offer each of the 312 starters with a legal ability and nature', () => {
    const pool = starterPoolFacts(content.catalog);
    expect(pool).toHaveLength(312);
    for (const [index, fact] of pool.entries()) {
      const roll = rollStarterCandidates(
        pool,
        content.catalog.natureIds,
        sequenceRandom([index, 0]),
      );
      const candidate = roll.candidates[0]!;
      expect(candidate.speciesId, fact.speciesId).toBe(fact.speciesId);
      expect(candidate.formKey, fact.speciesId).toBe(fact.formKey);
      expect(fact.standardAbilityIds).toContain(candidate.abilityId);
      expect(content.catalog.natureIds).toContain(candidate.nature);
      expect(new Set(roll.candidates.map((entry) => entry.speciesId)).size).toBe(
        6,
      );
    }
  });

  it('rolls, commits, and validates a real starter save against production facts', () => {
    const facts = content.facts;
    const pool = starterPoolFacts(content.catalog);
    expect(pool).toHaveLength(312);
    const roll = rollStarterCandidates(
      pool,
      content.catalog.natureIds,
      zeroRandom(),
    );
    expect(roll.candidates.map((candidate) => candidate.speciesId)).toEqual([
      'abra',
      'aipom',
      'amaura',
      'anorith',
      'applin',
      'archen',
    ]);
    const candidates = buildStarterCandidateViews(content.catalog, roll);
    expect(candidates).toHaveLength(6);
    expect(new Set(candidates.map((view) => view.speciesId)).size).toBe(6);
    for (const view of candidates) {
      expect(view.abilityName.length).toBeGreaterThan(0);
      expect(view.natureName.length).toBeGreaterThan(0);
      expect(view.startingMoves.length).toBeLessThanOrEqual(4);
    }

    const pending = createStarterPendingSnapshot({
      facts,
      contentVersion: content.contentVersion,
      playerName: 'Player',
      starterRoll: roll,
      savedAt: SAVED_AT,
    });
    expect(pending.dexRecords).toHaveLength(1025);
    expect(pending.uniqueSlots).toHaveLength(94);
    expect(validateSaveSnapshot(pending, facts)).toEqual([]);

    const candidate = roll.candidates[0]!;
    const rival = rollRivalStarter(
      pool,
      candidate.speciesId,
      content.catalog.natureIds,
      zeroRandom(),
    );
    expect(rival.speciesId).not.toBe(candidate.speciesId);
    expect(content.catalog.poolSpeciesIds).toContain(rival.speciesId);
    const committed: SaveSnapshot = commitStarterChoice(pending, {
      candidate,
      speciesFacts: content.catalog.factsById[candidate.speciesId]!,
      nickname: null,
      rivalStarter: rival,
      instanceId: 'pokemon-1',
      savedAt: SAVED_AT,
      battleRules: content.catalog.battleRules,
    });
    expect(validateSaveSnapshot(committed, facts)).toEqual([]);
    const instance = committed.party.instances[0]!;
    expect(instance.level).toBe(5);
    expect(instance.moves.length).toBeGreaterThan(0);
    expect(instance.moves.length).toBeLessThanOrEqual(4);
    expect(instance.currentHp).toBeGreaterThan(0);
    expect(instance.experience).toBeGreaterThanOrEqual(0);
    expect(instance.heldItemId).toBeNull();
  });
});
