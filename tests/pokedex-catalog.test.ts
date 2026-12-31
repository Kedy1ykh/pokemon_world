import { afterAll, describe, expect, it } from 'vitest';
import {
  loadMenuCatalog,
  loadPokedexCatalog,
  selectPokedexIndexView,
  selectPokedexVariantChecklist,
} from '@pokeworld/application';
import {
  POKEDEX_SPECIES_COUNT,
  VARIANT_FLAG_FORM_COUNT,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  loadProductionSaveContent,
} from './support/save-content';

afterAll(cleanupTempDirs);

describe('Pokedex catalog', () => {
  it('loads every species, form, and variant flag from production content', async () => {
    const { session } = await loadProductionSaveContent();
    const catalog = await loadPokedexCatalog(session);

    expect(catalog.totalSpecies).toBe(POKEDEX_SPECIES_COUNT);
    expect(catalog.species).toHaveLength(1025);
    expect(catalog.species.map((species) => species.dexNumber)).toEqual(
      Array.from({ length: 1025 }, (_, index) => index + 1),
    );
    expect(catalog.variantFlagFormKeys).toHaveLength(
      VARIANT_FLAG_FORM_COUNT,
    );
    expect(catalog.totalVariantFlags).toBe(VARIANT_FLAG_FORM_COUNT);

    for (const species of catalog.species) {
      expect(species.formKeys.length).toBeGreaterThan(0);
      for (const formKey of species.formKeys) {
        expect(catalog.forms[formKey]?.speciesId).toBe(species.id);
      }
      for (const flagKey of species.variantFlagFormKeys) {
        expect(catalog.forms[flagKey]?.speciesId).toBe(species.id);
        expect(catalog.forms[flagKey]?.variantFlag).toBe(true);
      }
      expect(new Set(species.formKeys).size).toBe(species.formKeys.length);
    }

    const everyVariantFlag = catalog.species.flatMap(
      (species) => species.variantFlagFormKeys,
    );
    expect(everyVariantFlag).toHaveLength(99);
    expect(new Set(everyVariantFlag).size).toBe(99);
  });

  it('carries canonical detail and evolution facts', async () => {
    const { session } = await loadProductionSaveContent();
    const catalog = await loadPokedexCatalog(session);
    const bulbasaur = catalog.speciesById['bulbasaur'];

    expect(bulbasaur).toMatchObject({
      id: 'bulbasaur',
      dexNumber: 1,
      name: 'Bulbasaur',
      generation: 1,
      category: 'ordinary',
      defaultFormKey: 'bulbasaur',
      types: ['grass', 'poison'],
      baseStats: { hp: 45, atk: 49, def: 49, spa: 65, spd: 65, spe: 45 },
    });
    expect(bulbasaur?.abilities).toEqual([
      { id: 'overgrow', name: 'Overgrow', hidden: false },
      { id: 'chlorophyll', name: 'Chlorophyll', hidden: true },
    ]);
    expect(bulbasaur?.evolutions).toEqual([
      expect.objectContaining({
        id: 'evo-ivysaur',
        sourceFormKey: 'bulbasaur',
        targetFormKey: 'ivysaur',
        targetSpeciesId: 'ivysaur',
        targetLabel: 'Ivysaur',
        designText: 'level up at level 16',
      }),
    ]);

    // A regional form is a form on the species, not a separate completion entry.
    const meowth = catalog.speciesById['meowth'];
    expect(meowth?.formKeys).toEqual(
      expect.arrayContaining(['meowth', 'meowth-alola', 'meowth-galar']),
    );
    expect(meowth?.variantFlagFormKeys).toEqual([
      'meowth-alola',
      'meowth-galar',
    ]);
    expect(meowth?.dexNumber).toBe(52);
  });

  it('resolves every Pokedex form to final art without the placeholder fallback', async () => {
    const { session } = await loadProductionSaveContent();
    const [catalog, menu, placeholder, assets] = await Promise.all([
      loadPokedexCatalog(session),
      loadMenuCatalog(session, {
        resolveAssetUrl: (file) => `/content/assets/${file}`,
      }),
      session.getAsset('placeholder:art'),
      session.listAssets(),
    ]);
    const assetsById = new Map(assets.map((asset) => [asset.id, asset]));
    const formKeys = Object.keys(catalog.forms);
    expect(formKeys).toHaveLength(1143);
    for (const formKey of formKeys) {
      const dexAsset = assetsById.get(`dex:${formKey}`);
      expect(dexAsset, formKey).toBeDefined();
      expect(dexAsset!.placeholder, formKey).toBe(false);
      expect(menu.sprites[formKey], formKey).toBe(
        `/content/assets/${dexAsset!.file}`,
      );
    }
    expect(Object.values(menu.sprites)).not.toContain(
      `/content/assets/${placeholder.file}`,
    );
  });

  it('projects all 1,025 entries, all 99 variant flags, and the category flags', async () => {
    const { session } = await loadProductionSaveContent();
    const catalog = await loadPokedexCatalog(session);
    const index = selectPokedexIndexView({ save: null }, catalog, undefined);
    expect(index.total).toBe(1025);
    expect(index.entries).toHaveLength(1025);
    expect(index.entries[0]).toMatchObject({
      id: 'bulbasaur',
      dexNumber: 1,
      numberLabel: '#0001',
    });
    expect(index.entries[1024]).toMatchObject({
      id: 'pecharunt',
      dexNumber: 1025,
      numberLabel: '#1025',
    });
    expect(index.entries.every((entry) => !entry.seen && !entry.caught)).toBe(
      true,
    );

    const checklist = selectPokedexVariantChecklist({ save: null }, catalog);
    expect(checklist.total).toBe(99);
    expect(checklist.items).toHaveLength(99);
    expect(checklist.items.every((item) => !item.obtained)).toBe(true);

    const withCategory = (category: string): number =>
      catalog.species.filter((species) =>
        species.categories.includes(
          category as (typeof species.categories)[number],
        ),
      ).length;
    expect(withCategory('legendary')).toBe(71);
    expect(withCategory('mythical')).toBe(23);
    expect(withCategory('ultra-beast')).toBe(11);
    expect(withCategory('paradox')).toBe(22);
    expect(withCategory('baby')).toBe(19);
  });
});
