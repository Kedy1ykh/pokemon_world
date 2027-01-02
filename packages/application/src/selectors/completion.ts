import {
  COMPLETION_MARK_IDS,
  countCaughtSpecies,
  type CompletionMarkId,
  type SaveSnapshot,
} from '@pokeworld/core';
import type { PokedexCatalog } from '../pokedex/catalog';
import type { QuestCatalog } from '../quests/catalog';
import type { AppState } from '../state/app-state';

export interface CompletionTrackView {
  readonly id: CompletionMarkId;
  readonly achieved: boolean;
}

/** The journey facts the credits roll and the certificate show. */
export interface CompletionStatsView {
  readonly speciesSeen: number;
  readonly speciesCaught: number;
  readonly speciesTotal: number;
  readonly badges: number;
  readonly chaptersCompleted: number;
  readonly chaptersTotal: number;
  readonly playtimeSeconds: number;
}

export interface CompletionView {
  /** All three tracks in their canonical order, achieved or not. */
  readonly tracks: readonly CompletionTrackView[];
  readonly creditsSeen: boolean;
  readonly stats: CompletionStatsView | null;
  readonly hasMarks: boolean;
}

export interface CompletionViewOptions {
  readonly pokedex?: PokedexCatalog;
  readonly quests?: QuestCatalog;
}

/**
 * The save-level credits offer is still unresolved while a completion mark
 * exists and the save has not yet recorded credits-seen. Dismissing the
 * certificate offer or closing the credits screen resolves it. A certificate
 * opened for a newly acknowledged mark also re-offers the one shared roll
 * through the transient completionOffer state, so every new completion offers
 * the credits again without adding any per-track save field.
 */
export function creditsOfferPending(save: SaveSnapshot | null): boolean {
  return (
    save !== null &&
    save.completion.marks.length > 0 &&
    !save.completion.creditsSeen
  );
}

/** True when leaving the credits screen must record the one-time offer. */
export function creditsSeenPending(save: SaveSnapshot | null): boolean {
  return save !== null && !save.completion.creditsSeen;
}

function countSeenSpecies(
  records: readonly { readonly speciesId: string; readonly seen: boolean }[],
): number {
  return new Set(
    records.filter((record) => record.seen).map((record) => record.speciesId),
  ).size;
}

function chapterProgress(
  save: AppState['save'],
  quests: QuestCatalog | undefined,
): { readonly completed: number; readonly total: number } {
  if (save === null || quests === undefined) {
    return { completed: 0, total: 0 };
  }
  let completed = 0;
  let total = 0;
  for (const quest of Object.values(quests.quests)) {
    if (quest.kind !== 'main') continue;
    const chapters = quest.beats.filter((beat) => beat.role === 'chapter');
    total += chapters.length;
    const entry = save.quests[quest.id];
    if (entry === undefined) continue;
    if (entry.status === 'complete') {
      completed += chapters.length;
    } else {
      const index = quest.beats.findIndex((beat) => beat.id === entry.beatId);
      if (index > 0) {
        completed += quest.beats
          .slice(0, index)
          .filter((beat) => beat.role === 'chapter').length;
      }
    }
  }
  return { completed, total };
}

/**
 * The completion acknowledgement projection. It reads only the save's
 * completion marks, credits-seen flag, and journey facts; it never changes
 * them and never treats a form or variant flag as a completion entry.
 */
export function selectCompletionView(
  state: Pick<AppState, 'save'>,
  options: CompletionViewOptions = {},
): CompletionView {
  const save = state.save;
  if (save === null) {
    return {
      tracks: COMPLETION_MARK_IDS.map((id) => ({ id, achieved: false })),
      creditsSeen: false,
      stats: null,
      hasMarks: false,
    };
  }
  const marks = new Set(save.completion.marks);
  const chapters = chapterProgress(save, options.quests);
  const speciesIds = new Set(
    save.dexRecords.map((record) => record.speciesId),
  );
  return {
    tracks: COMPLETION_MARK_IDS.map((id) => ({
      id,
      achieved: marks.has(id),
    })),
    creditsSeen: save.completion.creditsSeen,
    stats: {
      speciesSeen: countSeenSpecies(save.dexRecords),
      speciesCaught: countCaughtSpecies(save.dexRecords),
      speciesTotal: options.pokedex?.totalSpecies ?? speciesIds.size,
      badges: save.progress.badges.length,
      chaptersCompleted: chapters.completed,
      chaptersTotal: chapters.total,
      playtimeSeconds: save.playtimeSeconds,
    },
    hasMarks: marks.size > 0,
  };
}
