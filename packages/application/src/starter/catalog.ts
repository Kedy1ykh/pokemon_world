import {
  startingMoveIds,
  type EvolutionOutcome,
  type FormBaseStats,
  type StarterBattleRules,
  type StarterCandidate,
  type StarterRoll,
  type StarterSpeciesFacts,
} from '@pokeworld/core';
import type { ContentSession } from '../index';

export interface StarterMoveView {
  readonly moveId: string;
  readonly name: string;
  readonly type: string;
  readonly category: string;
  readonly pp: number;
}

export interface StarterEvolutionNode {
  readonly formKey: string;
  readonly speciesId: string;
  readonly name: string;
  /** The canonical prose condition for reaching this node; null for the root. */
  readonly via: string | null;
  readonly evolutions: readonly StarterEvolutionNode[];
}

export interface StarterSpeciesView {
  readonly speciesId: string;
  readonly formKey: string;
  readonly name: string;
  readonly types: readonly string[];
  readonly baseStats: FormBaseStats;
  readonly spriteUrl: string | null;
  readonly abilityNames: Readonly<Record<string, string>>;
  readonly startingMoves: readonly StarterMoveView[];
  readonly evolution: StarterEvolutionNode;
}

export interface StarterCandidateView {
  readonly candidate: StarterCandidate;
  readonly speciesId: string;
  readonly name: string;
  readonly types: readonly string[];
  readonly baseStats: FormBaseStats;
  readonly spriteUrl: string | null;
  readonly abilityName: string;
  readonly natureName: string;
  readonly startingMoves: readonly StarterMoveView[];
  readonly evolution: StarterEvolutionNode;
}

export interface StarterLocationView {
  readonly name: string;
  readonly levelBand: { readonly min: number; readonly max: number };
}

/**
 * Content-derived display and roll data for the configured starter selection.
 * It is not part of AppState; the controller and overlays receive it as static
 * content while state stays the single serializable tree.
 */
export interface StarterCatalog {
  readonly contentVersion: string;
  readonly natureIds: readonly string[];
  readonly natureNames: Readonly<Record<string, string>>;
  readonly poolSpeciesIds: readonly string[];
  readonly speciesById: Readonly<Record<string, StarterSpeciesView>>;
  readonly factsById: Readonly<Record<string, StarterSpeciesFacts>>;
  readonly battleRules: StarterBattleRules;
  readonly locations: Readonly<Record<string, StarterLocationView>>;
}

export interface LoadStarterCatalogOptions {
  /** Maps a manifest-local `file` to the local URL the UI loads. */
  resolveAssetUrl(file: string): string;
}

/**
 * Build the starter catalog from the content session: the configured pool
 * (the full 312-species pool in M2; M1 runs use the pinned 27-species
 * subset), each candidate's default-form data, standard abilities, canonical
 * starting moves, and full evolution preview.
 */
export async function loadStarterCatalog(
  session: ContentSession,
  options: LoadStarterCatalogOptions,
): Promise<StarterCatalog> {
  const [
    poolEntries,
    natures,
    battleRules,
    outcomes,
    zones,
  ] = await Promise.all([
    session.selectStarters(),
    session.listNatures(),
    session.getBattleRules(),
    session.listEvolutionOutcomes(),
    session.listZones(),
  ]);

  const natureIds = natures.map((nature) => nature.id);
  const natureNames: Record<string, string> = {};
  for (const nature of natures) natureNames[nature.id] = nature.name;

  const outcomesBySource = new Map<string, EvolutionOutcome[]>();
  for (const outcome of outcomes) {
    const bucket = outcomesBySource.get(outcome.sourceFormKey) ?? [];
    bucket.push(outcome);
    outcomesBySource.set(outcome.sourceFormKey, bucket);
  }

  const formCache = new Map<string, Awaited<ReturnType<ContentSession['getForm']>> | null>();
  const loadForm = async (formKey: string) => {
    if (formCache.has(formKey)) return formCache.get(formKey) ?? null;
    try {
      const form = await session.getForm(formKey);
      formCache.set(formKey, form);
      return form;
    } catch {
      formCache.set(formKey, null);
      return null;
    }
  };

  const abilityName = async (abilityId: string): Promise<string> => {
    try {
      return (await session.getAbility(abilityId)).name;
    } catch {
      return abilityId;
    }
  };

  const resolveSpriteUrl = async (formKey: string): Promise<string | null> => {
    for (const assetId of [`dex:${formKey}`, `battle:${formKey}`, 'placeholder:art']) {
      try {
        const entry = await session.getAsset(assetId);
        return options.resolveAssetUrl(entry.file);
      } catch {
        // Try the next documented fallback slot.
      }
    }
    return null;
  };

  const buildEvolutionNode = async (
    formKey: string,
    via: string | null,
    path: ReadonlySet<string>,
  ): Promise<StarterEvolutionNode> => {
    const form = await loadForm(formKey);
    const children: StarterEvolutionNode[] = [];
    const nextPath = new Set(path);
    nextPath.add(formKey);
    const branches = [...(outcomesBySource.get(formKey) ?? [])].sort(
      (left, right) => left.targetFormKey.localeCompare(right.targetFormKey),
    );
    for (const outcome of branches) {
      if (nextPath.has(outcome.targetFormKey)) continue;
      children.push(
        await buildEvolutionNode(
          outcome.targetFormKey,
          outcome.designText,
          nextPath,
        ),
      );
    }
    return {
      formKey,
      speciesId: form?.speciesId ?? formKey,
      name: form?.label ?? formKey,
      via,
      evolutions: children,
    };
  };

  const speciesById: Record<string, StarterSpeciesView> = {};
  const factsById: Record<string, StarterSpeciesFacts> = {};

  for (const entry of poolEntries) {
    const species = await session.getSpecies(entry.id);
    const formKey = species.defaultFormKey;
    const form = await session.getForm(formKey);
    const learnset = await session.getFormLearnset(formKey);
    const standardAbilityIds = form.abilitySlots
      .filter((slot) => !slot.hidden)
      .sort((left, right) => left.slot - right.slot)
      .map((slot) => slot.abilityId);
    const abilityNames: Record<string, string> = {};
    for (const abilityId of standardAbilityIds) {
      abilityNames[abilityId] = await abilityName(abilityId);
    }
    const moveIds = startingMoveIds(learnset.entries);
    const movePpById: Record<string, number> = {};
    const startingMoves: StarterMoveView[] = [];
    for (const moveId of moveIds) {
      const move = await session.getMove(moveId);
      movePpById[moveId] = move.pp;
      startingMoves.push({
        moveId,
        name: move.name,
        type: move.type,
        category: move.category,
        pp: move.pp,
      });
    }

    speciesById[species.id] = {
      speciesId: species.id,
      formKey,
      name: species.name,
      types: [...form.types],
      baseStats: form.baseStats,
      spriteUrl: await resolveSpriteUrl(formKey),
      abilityNames,
      startingMoves,
      evolution: await buildEvolutionNode(formKey, null, new Set()),
    };
    factsById[species.id] = {
      speciesId: species.id,
      formKey,
      standardAbilityIds,
      growthRate: species.growthRate,
      baseStats: form.baseStats,
      genderRatio: species.genderRatio,
      learnsetEntries: learnset.entries,
      movePpById,
    };
  }

  const locations: Record<string, StarterLocationView> = {};
  for (const zone of zones) {
    locations[zone.id] = {
      name: zone.name,
      levelBand: { min: zone.levelBand.min, max: zone.levelBand.max },
    };
  }

  return {
    contentVersion: session.contentVersion,
    natureIds,
    natureNames,
    poolSpeciesIds: poolEntries.map((entry) => entry.id),
    speciesById,
    factsById,
    battleRules: {
      ivs: battleRules.stats.ivs,
      evs: battleRules.stats.evs,
      startingFriendship: battleRules.friendship.starting,
    },
    locations,
  };
}

/** Turn the six stored roll values into display data without rerolling. */
export function buildStarterCandidateViews(
  catalog: StarterCatalog,
  roll: StarterRoll,
): StarterCandidateView[] {
  return roll.candidates.map((candidate) => {
    const species = catalog.speciesById[candidate.speciesId];
    if (species === undefined) {
      throw new Error(
        `Starter species "${candidate.speciesId}" is missing from the catalog.`,
      );
    }
    return {
      candidate,
      speciesId: species.speciesId,
      name: species.name,
      types: species.types,
      baseStats: species.baseStats,
      spriteUrl: species.spriteUrl,
      abilityName:
        species.abilityNames[candidate.abilityId] ?? candidate.abilityId,
      natureName: catalog.natureNames[candidate.nature] ?? candidate.nature,
      startingMoves: species.startingMoves,
      evolution: species.evolution,
    };
  });
}

/** The configured pool as roll facts, preserving the selection order. */
export function starterPoolFacts(catalog: StarterCatalog): StarterSpeciesFacts[] {
  return catalog.poolSpeciesIds.map((speciesId) => {
    const facts = catalog.factsById[speciesId];
    if (facts === undefined) {
      throw new Error(`Starter species "${speciesId}" has no catalog facts.`);
    }
    return facts;
  });
}
