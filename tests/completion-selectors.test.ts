import { describe, expect, it } from 'vitest';
import {
  selectCompletionView,
  type QuestCatalog,
} from '@pokeworld/application';
import {
  COMPLETION_MARK_IDS,
  replaceSaveBody,
  type CompletionMarkId,
  type Quest,
  type SaveSnapshot,
} from '@pokeworld/core';
import { testPokedexCatalog } from './support/pokedex-catalog';
import { testCommittedSnapshot } from './support/snapshots';

function completionSave(
  marks: SaveSnapshot['completion']['marks'],
  creditsSeen: boolean,
): SaveSnapshot {
  const base = testCommittedSnapshot();
  return replaceSaveBody(base, {
    completion: { marks, creditsSeen },
    progress: {
      badges: ['badge-a', 'badge-b'],
      league: { championDefeated: marks.includes('champion') },
    },
    playtimeSeconds: 3661,
    quests: {
      'main.bargain': { status: 'active', beatId: 'chapter-two' },
      'main.champion': { status: 'complete', beatId: 'chapter-one' },
      'side.lamp': { status: 'active', beatId: 'lead' },
    },
    dexRecords: base.dexRecords.map((record) => {
      if (record.speciesId === 'species-a' || record.speciesId === 'species-b') {
        return { ...record, seen: true, caught: true };
      }
      if (record.speciesId === 'species-c') {
        return { ...record, seen: true, caught: false };
      }
      return { ...record, seen: false, caught: false };
    }),
  });
}

function mainQuest(
  id: string,
  beats: readonly {
    readonly id: string;
    readonly role: 'chapter' | 'epilogue';
  }[],
): Quest {
  return {
    id,
    kind: 'main',
    title: id,
    journal: { lead: 'A lead.' },
    leads: [],
    beats: beats.map((beat) => ({
      id: beat.id,
      role: beat.role,
      title: beat.id,
      goal: 'A goal.',
      objectives: [],
    })),
  };
}

function mainQuests(): QuestCatalog {
  return {
    contentVersion: `sha256-${'b'.repeat(64)}`,
    quests: {
      'main.bargain': mainQuest('main.bargain', [
        { id: 'chapter-one', role: 'chapter' },
        { id: 'chapter-two', role: 'chapter' },
        { id: 'chapter-three', role: 'chapter' },
        { id: 'epilogue', role: 'epilogue' },
      ]),
      'main.champion': mainQuest('main.champion', [
        { id: 'chapter-one', role: 'chapter' },
      ]),
      'side.lamp': {
        id: 'side.lamp',
        kind: 'side',
        shape: 'request',
        zoneId: 'hearthplain',
        title: 'Lamp',
        journal: { lead: 'A lead.' },
        leads: [],
        beats: [
          { id: 'lead', title: 'Lead', goal: 'A goal.', objectives: [] },
        ],
      },
    },
    discoveries: {},
    flags: [],
    flagGroups: {},
  };
}

describe('completion selectors', () => {
  it('reads the three completion tracks and the credits-seen state', () => {
    const view = selectCompletionView({
      save: completionSave(['champion'], false),
    });
    expect(view.tracks).toEqual([
      { id: 'renewed-bargain', achieved: false },
      { id: 'champion', achieved: true },
      { id: 'pokedex-complete', achieved: false },
    ]);
    expect(
      view.tracks.filter((track) => track.achieved).map((track) => track.id),
    ).toEqual(['champion']);
    expect(view.creditsSeen).toBe(false);
    expect(view.stats).not.toBeNull();
  });

  it('reports the save journey statistics for credits and the certificate', () => {
    const view = selectCompletionView(
      { save: completionSave(['champion'], true) },
      {
        pokedex: testPokedexCatalog(),
        quests: mainQuests(),
      },
    );
    expect(view.creditsSeen).toBe(true);
    expect(view.stats).toEqual({
      speciesSeen: 3,
      speciesCaught: 2,
      speciesTotal: 9,
      badges: 2,
      chaptersCompleted: 2,
      chaptersTotal: 4,
      playtimeSeconds: 3661,
    });
  });

  it('derives the species total from the save when no Pokedex catalog is supplied', () => {
    const view = selectCompletionView({
      save: completionSave([], false),
    });
    expect(view.stats).toMatchObject({
      speciesSeen: 3,
      speciesCaught: 2,
      speciesTotal: 9,
      chaptersCompleted: 0,
      chaptersTotal: 0,
    });
  });

  it('reports an empty, locked state with no active save', () => {
    const view = selectCompletionView({ save: null });
    expect(view.tracks).toEqual([
      { id: 'renewed-bargain', achieved: false },
      { id: 'champion', achieved: false },
      { id: 'pokedex-complete', achieved: false },
    ]);
    expect(
      view.tracks.filter((track) => track.achieved).map((track) => track.id),
    ).toEqual([]);
    expect(view.creditsSeen).toBe(false);
    expect(view.stats).toBeNull();
  });

  it('acknowledges each track independently and regardless of mark order', () => {
    const cases: readonly (readonly CompletionMarkId[])[] = [
      ['renewed-bargain'],
      ['champion'],
      ['pokedex-complete'],
      ['pokedex-complete', 'renewed-bargain'],
      ['champion', 'renewed-bargain', 'pokedex-complete'],
    ];
    for (const marks of cases) {
      const view = selectCompletionView({
        save: completionSave([...marks], false),
      });
      expect(view.tracks.map((track) => track.id)).toEqual([
        ...COMPLETION_MARK_IDS,
      ]);
      expect(
        view.tracks.filter((track) => track.achieved).map((track) => track.id),
      ).toEqual(COMPLETION_MARK_IDS.filter((id) => marks.includes(id)));
    }
  });
});
