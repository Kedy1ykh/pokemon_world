import { describe, expect, it } from 'vitest';
import {
  selectPokedexDetailView,
  selectPokedexIndexView,
  selectPokedexVariantChecklist,
} from '@pokeworld/application';
import { replaceSaveBody, type SaveSnapshot } from '@pokeworld/core';
import { testPokedexCatalog } from './support/pokedex-catalog';
import { testMenuCatalog } from './support/menu-catalog';
import { testCommittedSnapshot } from './support/snapshots';

function pokedexSave(): SaveSnapshot {
  const base = testCommittedSnapshot();
  return replaceSaveBody(base, {
    dexRecords: base.dexRecords.map((record) => {
      if (record.speciesId === 'species-a') {
        return {
          ...record,
          seen: true,
          caught: true,
          obtainedVariantFlags: ['species-a-alt'],
        };
      }
      if (record.speciesId === 'species-b') {
        return { ...record, seen: true, caught: false };
      }
      if (record.speciesId === 'species-d') {
        return { ...record, seen: true, caught: true };
      }
      return {
        ...record,
        seen: false,
        caught: false,
        obtainedVariantFlags: [],
      };
    }),
  });
}

const menu = {
  ...testMenuCatalog(),
  sprites: {
    'species-a': '/sprites/species-a.png',
    'species-a-alt': '/sprites/species-a-alt.png',
    'species-b': '/sprites/species-b.png',
  },
};

function ids(
  filters: Parameters<typeof selectPokedexIndexView>[3],
): readonly string[] {
  return selectPokedexIndexView(
    { save: pokedexSave() },
    testPokedexCatalog(),
    menu,
    filters,
  ).entries.map((entry) => entry.id);
}

describe('Pokedex selectors', () => {
  it('lists the whole species roster in dex order with seen, caught, and variant counts', () => {
    const view = selectPokedexIndexView(
      { save: pokedexSave() },
      testPokedexCatalog(),
      menu,
    );
    expect(view.total).toBe(9);
    expect(view.shown).toBe(9);
    expect(view.seen).toBe(3);
    expect(view.caught).toBe(2);
    expect(view.variantFlagsObtained).toBe(1);
    expect(view.variantFlagsTotal).toBe(2);
    expect(view.entries.map((entry) => entry.id)).toEqual([
      'species-a',
      'species-b',
      'species-c',
      'species-d',
      'species-e',
      'species-f',
      'species-g',
      'unique-a',
      'unique-b',
    ]);
    expect(view.entries[0]).toMatchObject({
      id: 'species-a',
      dexNumber: 1,
      numberLabel: '#0001',
      seen: true,
      caught: true,
      variantFlagsObtained: 1,
      variantFlagsTotal: 1,
      spriteUrl: '/sprites/species-a.png',
    });
    expect(view.entries[2]).toMatchObject({
      id: 'species-c',
      seen: false,
      caught: false,
      spriteUrl: null,
    });
  });

  it('searches by name or number and filters by status, type, generation, and category', () => {
    expect(ids({ query: 'Species B' })).toEqual(['species-b']);
    expect(ids({ query: '#008' })).toEqual(['unique-a']);
    expect(ids({ query: '8' })).toEqual(['unique-a']);
    expect(ids({ status: 'seen' })).toEqual([
      'species-a',
      'species-b',
      'species-d',
    ]);
    expect(ids({ status: 'caught' })).toEqual(['species-a', 'species-d']);
    expect(ids({ status: 'unseen' })).toEqual([
      'species-c',
      'species-e',
      'species-f',
      'species-g',
      'unique-a',
      'unique-b',
    ]);
    expect(ids({ type: 'fire' })).toEqual(['species-e']);
    expect(ids({ type: 'normal' })).toEqual(['species-a']);
    expect(ids({ generation: 2 })).toEqual([
      'species-d',
      'species-e',
      'unique-b',
    ]);
    expect(ids({ category: 'legendary' })).toEqual(['unique-a']);
    expect(ids({ category: 'mythical' })).toEqual(['unique-b']);
    expect(ids({ category: 'baby' })).toEqual(['species-c']);
    expect(
      ids({ query: 'species', generation: 2, status: 'unseen' }),
    ).toEqual(['species-e']);
  });

  it('returns an empty list without losing the completion totals', () => {
    const view = selectPokedexIndexView(
      { save: pokedexSave() },
      testPokedexCatalog(),
      menu,
      { query: 'no-such-species' },
    );
    expect(view.entries).toEqual([]);
    expect(view.shown).toBe(0);
    expect(view.total).toBe(9);
    expect(view.seen).toBe(3);
    expect(view.caught).toBe(2);
  });

  it('projects canonical detail, the forms panel, and the species variant checklist', () => {
    const catalog = testPokedexCatalog();
    const speciesA = selectPokedexDetailView(
      { save: pokedexSave() },
      catalog,
      menu,
      'species-a',
    );
    expect(speciesA).toMatchObject({
      id: 'species-a',
      name: 'Species A',
      seen: true,
      caught: true,
      types: ['normal'],
      baseStats: { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 },
    });
    expect(speciesA?.abilities).toEqual([
      { id: 'ability-a', name: 'Ability A', hidden: false },
      { id: 'ability-b', name: 'Ability B', hidden: true },
    ]);
    expect(speciesA?.forms).toHaveLength(2);
    expect(speciesA?.forms[1]).toMatchObject({
      key: 'species-a-alt',
      label: 'Species A Alt',
      types: ['fire'],
      kind: 'regional',
      variantFlag: true,
      obtainedVariantFlag: true,
      spriteUrl: '/sprites/species-a-alt.png',
    });
    expect(speciesA?.variantFlags).toEqual([
      {
        formKey: 'species-a-alt',
        label: 'Species A Alt',
        kind: 'regional',
        obtained: true,
      },
    ]);
    expect(speciesA?.evolutions).toEqual([
      expect.objectContaining({
        id: 'evo-a-b',
        sourceFormKey: 'species-a',
        targetFormKey: 'species-b',
        targetLabel: 'Species B',
        designText: 'level up at level 6',
      }),
    ]);
    expect(speciesA?.preEvolutions).toEqual([]);

    const speciesB = selectPokedexDetailView(
      { save: pokedexSave() },
      catalog,
      menu,
      'species-b',
    );
    expect(speciesB).toMatchObject({ seen: true, caught: false });
    expect(speciesB?.forms.find((form) => form.key === 'species-b-alt')).toMatchObject({
      kind: 'persistent',
      variantFlag: true,
      obtainedVariantFlag: false,
    });
    expect(speciesB?.variantFlags).toEqual([
      {
        formKey: 'species-b-alt',
        label: 'Species B Alt',
        kind: 'persistent',
        obtained: false,
      },
    ]);
    expect(speciesB?.preEvolutions).toEqual([
      expect.objectContaining({ sourceFormKey: 'species-a' }),
    ]);
    expect(speciesB?.evolutions).toEqual([
      expect.objectContaining({ targetFormKey: 'species-d' }),
    ]);

    const unseen = selectPokedexDetailView(
      { save: pokedexSave() },
      catalog,
      menu,
      'species-c',
    );
    expect(unseen).toMatchObject({ seen: false, caught: false });
    expect(
      selectPokedexDetailView({ save: null }, catalog, menu, 'species-a'),
    ).toMatchObject({ seen: false, caught: false });
    expect(
      selectPokedexDetailView({ save: pokedexSave() }, catalog, menu, 'missing'),
    ).toBeNull();
  });

  it('projects the global variant-flag checklist with obtained state', () => {
    const view = selectPokedexVariantChecklist(
      { save: pokedexSave() },
      testPokedexCatalog(),
    );
    expect(view).toMatchObject({ obtained: 1, total: 2 });
    expect(view.items).toEqual([
      {
        formKey: 'species-a-alt',
        formLabel: 'Species A Alt',
        speciesId: 'species-a',
        speciesName: 'Species A',
        dexNumber: 1,
        kind: 'regional',
        obtained: true,
      },
      {
        formKey: 'species-b-alt',
        formLabel: 'Species B Alt',
        speciesId: 'species-b',
        speciesName: 'Species B',
        dexNumber: 2,
        kind: 'persistent',
        obtained: false,
      },
    ]);
  });
});
