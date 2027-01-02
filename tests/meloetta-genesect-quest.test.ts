import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
  PRODUCTION_QUEST_HANDLER_REGISTRY,
  advanceQuests,
  applyQuestEffects,
  conditionFactsFromSave,
  questSchema,
  replaceSaveBody,
  runQuestHandler,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  repoRoot,
  runCli,
} from './support/content-fixtures';
import { gameSnapshot } from './support/game-content';

afterEach(cleanupTempDirs);

const MELOETTA = 'mythical.meloetta';
const GENESECT = 'mythical.genesect';
const MELOETTA_VERSES = 'mythical.meloetta.three-verses';
const MELOETTA_ROUND = 'mythical.meloetta.three-part-round';
const GENESECT_NOTES = 'mythical.genesect.survey-notes';
const GENESECT_MOLTS = 'mythical.genesect.four-hunter-molts';

function loadLegendaryQuest(questId: string) {
  const parsed = questSchema.parse(
    JSON.parse(
      readFileSync(
        path.join(repoRoot, `content/quests/quests/${questId}.json`),
        'utf8',
      ),
    ),
  );
  if (parsed.kind !== 'legendary-mythical') {
    throw new Error(`${questId} must be a Legendary/Mythical quest.`);
  }
  return parsed;
}

const meloetta = loadLegendaryQuest(MELOETTA);
const genesect = loadLegendaryQuest(GENESECT);

const meloettaVerseHeld = [
  'mythical.meloetta.verse-one-held',
  'mythical.meloetta.verse-two-held',
  'mythical.meloetta.verse-three-held',
];
const meloettaRoundHeld = [
  'mythical.meloetta.round-one-held',
  'mythical.meloetta.round-two-held',
  'mythical.meloetta.round-three-held',
];
const genesectNoteHeld = [
  'mythical.genesect.note-one-held',
  'mythical.genesect.note-two-held',
  'mythical.genesect.note-three-held',
];
const genesectMoltHeld = [
  'mythical.genesect.molt-douse-held',
  'mythical.genesect.molt-burn-held',
  'mythical.genesect.molt-shock-held',
  'mythical.genesect.molt-chill-held',
];

function trialResult(
  handlerId: string,
  ownerQuestId: string,
  flags: readonly string[],
  interactionId: string,
) {
  const snapshot = gameSnapshot({ flags });
  return runQuestHandler(
    {
      handlerId,
      ownerQuestId,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId,
    },
    PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
    PRODUCTION_QUEST_HANDLER_REGISTRY,
  );
}

function withFlags(
  snapshot: SaveSnapshot,
  added: readonly string[],
): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    flags: [...new Set([...snapshot.flags, ...added])],
  });
}

function withAcquiredSlot(
  snapshot: SaveSnapshot,
  speciesId: string,
): SaveSnapshot {
  return replaceSaveBody(snapshot, {
    uniqueSlots: snapshot.uniqueSlots.map((slot) =>
      slot.speciesId === speciesId
        ? {
            speciesId,
            state: 'acquired' as const,
            ownerInstanceId: `${speciesId}-owner`,
          }
        : slot,
    ),
  });
}

function seed(
  questId: string,
  speciesId: string,
  beatId: string,
  flags: readonly string[],
): SaveSnapshot {
  const base = gameSnapshot();
  return replaceSaveBody(base, {
    uniqueSlots: [
      ...base.uniqueSlots,
      { speciesId, state: 'unacquired' as const },
    ],
    flags: [...flags],
    quests: { [questId]: { status: 'active', beatId } },
  });
}

describe('mythical.meloetta authored content', () => {
  it('authors four ordered beats, the signature round, and the Island Shrines confrontation', () => {
    expect(meloetta).toMatchObject({
      id: MELOETTA,
      kind: 'legendary-mythical',
      speciesId: 'meloetta',
      journal: {
        lead:
          "The festival-master says Harborline has lost the last verse of its harbor song, and the old bell-stand below the Island Shrines has begun ringing a tune no one knows at high tide. Three song-steles stand blank at the harbour; the oldest one's fourth line reads: three bells, one round.",
      },
      uniqueEncounter: {
        speciesId: 'meloetta',
        site: { lairId: 'island-shrines-lair' },
        level: 46,
        acquisition: 'capture',
      },
    });
    expect(meloetta.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'environmental',
      'social',
    ]);
    expect(meloetta.leads.map((lead) => lead.source)).toEqual(
      expect.arrayContaining([
        { interactionId: 'tilda-talk' },
        { interactionId: 'meloetta-song-stele-1' },
        { interactionId: 'meloetta-bell-stand' },
      ]),
    );
    expect(meloetta.beats.map((beat) => beat.id)).toEqual([
      'forgotten-verse',
      'three-verses',
      'three-part-round',
      'sunken-choir',
    ]);
    expect(meloetta.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(meloetta.beats[2]?.signatureId).toBe(
      'mythical.meloetta.three-part-round',
    );
    expect(meloetta.beats[3]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'meloetta', state: 'acquired' },
    });
    expect(meloetta.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'meloetta' } },
        { setFlag: 'mythical.meloetta.harbor-song-returns' },
      ]),
    );
    expect(meloetta.beats[2]?.effects).toEqual(
      expect.arrayContaining([
        { setFlag: 'mythical.meloetta.sunken-choir-open' },
      ]),
    );
  });

  it('grants no inventory item, currency, form choice, or Pirouette form', () => {
    expect(meloetta.rewards ?? []).toEqual([]);
    const effects = meloetta.beats.flatMap((beat) => beat.effects ?? []);
    expect(
      effects.some(
        (effect) => 'grantItem' in effect || 'grantMoney' in effect,
      ),
    ).toBe(false);
    expect(meloetta.uniqueEncounter.formChoice).toBeUndefined();
    expect(meloetta.speciesId).toBe('meloetta');
  });

  it('never gates progression on another quest, a badge, a completion mark, or another unique slot', () => {
    const serialized = JSON.stringify(meloetta);
    for (const forbidden of [
      'badgeAtLeast',
      '"badge"',
      'completionMark',
      'questStatus',
      'world.arc',
      'mythical.diancie',
      'mythical.genesect',
      '"speciesId":"diancie"',
      '"speciesId":"genesect"',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('declares and implements both code-owned trial handlers with choose-only writes', () => {
    const declarations = [
      {
        id: MELOETTA_VERSES,
        flags: [
          'mythical.meloetta.verse-one-held',
          'mythical.meloetta.verse-one-unheld',
          'mythical.meloetta.verse-two-held',
          'mythical.meloetta.verse-two-unheld',
          'mythical.meloetta.verse-three-held',
          'mythical.meloetta.verse-three-unheld',
        ],
      },
      {
        id: MELOETTA_ROUND,
        flags: [
          'mythical.meloetta.round-one-held',
          'mythical.meloetta.round-one-unheld',
          'mythical.meloetta.round-two-held',
          'mythical.meloetta.round-two-unheld',
          'mythical.meloetta.round-three-held',
          'mythical.meloetta.round-three-unheld',
          'mythical.meloetta.niche-one-lit',
          'mythical.meloetta.niche-one-dark',
          'mythical.meloetta.niche-two-lit',
          'mythical.meloetta.niche-two-dark',
          'mythical.meloetta.niche-three-lit',
          'mythical.meloetta.niche-three-dark',
        ],
      },
    ];
    for (const expected of declarations) {
      const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
        (candidate) => candidate.id === expected.id,
      );
      expect(declaration).toMatchObject({
        scope: MELOETTA,
        milestone: 'M3',
        allowedEffectKinds: ['choose'],
      });
      expect([...(declaration?.allowedFlagWrites ?? [])].sort()).toEqual(
        [...expected.flags].sort(),
      );
      expect(
        typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[expected.id],
      ).toBe('function');
    }
  });
});

describe('mythical.genesect authored content', () => {
  it('authors four ordered beats, the signature molt trial, and the Bone Quarry confrontation', () => {
    expect(genesect).toMatchObject({
      id: GENESECT,
      kind: 'legendary-mythical',
      speciesId: 'genesect',
      journal: {
        lead:
          "The Fossil Lab's apprentice says the Bone Quarry dig has broken into an amber seam older than any fossil in the lab, and a sealed lift beneath the quarry has begun to hum. The faded warning on the lift reads: the strongest hunter was never the point.",
      },
      uniqueEncounter: {
        speciesId: 'genesect',
        site: { lairId: 'bone-quarry-lair' },
        level: 26,
        acquisition: 'capture',
      },
    });
    expect(genesect.leads.map((lead) => lead.kind).sort()).toEqual([
      'environmental',
      'environmental',
      'social',
    ]);
    expect(genesect.leads.map((lead) => lead.source)).toEqual(
      expect.arrayContaining([
        { interactionId: 'tobin-talk' },
        { interactionId: 'genesect-amber-seam' },
        { interactionId: 'genesect-sealed-lift' },
      ]),
    );
    expect(genesect.beats.map((beat) => beat.id)).toEqual([
      'amber-seam',
      'survey-notes',
      'four-hunter-molts',
      'deep-cradle',
    ]);
    expect(genesect.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(genesect.beats[2]?.signatureId).toBe(
      'mythical.genesect.four-hunter-molts',
    );
    expect(genesect.beats[3]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'genesect', state: 'acquired' },
    });
    expect(genesect.beats[3]?.effects).toEqual(
      expect.arrayContaining([
        { acquireUnique: { speciesId: 'genesect' } },
        { setFlag: 'mythical.genesect.seam-sealed' },
      ]),
    );
    expect(genesect.beats[2]?.effects).toEqual(
      expect.arrayContaining([{ setFlag: 'mythical.genesect.lift-open' }]),
    );
  });

  it('grants no inventory item, currency, form choice, or Drive', () => {
    expect(genesect.rewards ?? []).toEqual([]);
    const effects = genesect.beats.flatMap((beat) => beat.effects ?? []);
    expect(
      effects.some(
        (effect) => 'grantItem' in effect || 'grantMoney' in effect,
      ),
    ).toBe(false);
    expect(genesect.uniqueEncounter.formChoice).toBeUndefined();
    expect(genesect.speciesId).toBe('genesect');
  });

  it('never gates progression on another quest, a badge, a completion mark, or another unique slot', () => {
    const serialized = JSON.stringify(genesect);
    for (const forbidden of [
      'badgeAtLeast',
      '"badge"',
      'completionMark',
      'questStatus',
      'world.arc',
      'mythical.diancie',
      'mythical.meloetta',
      '"speciesId":"diancie"',
      '"speciesId":"meloetta"',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('declares and implements both code-owned trial handlers with choose-only writes', () => {
    const declarations = [
      {
        id: GENESECT_NOTES,
        flags: [
          'mythical.genesect.note-one-held',
          'mythical.genesect.note-one-unheld',
          'mythical.genesect.note-two-held',
          'mythical.genesect.note-two-unheld',
          'mythical.genesect.note-three-held',
          'mythical.genesect.note-three-unheld',
        ],
      },
      {
        id: GENESECT_MOLTS,
        flags: [
          'mythical.genesect.molt-douse-held',
          'mythical.genesect.molt-douse-unheld',
          'mythical.genesect.molt-burn-held',
          'mythical.genesect.molt-burn-unheld',
          'mythical.genesect.molt-shock-held',
          'mythical.genesect.molt-shock-unheld',
          'mythical.genesect.molt-chill-held',
          'mythical.genesect.molt-chill-unheld',
        ],
      },
    ];
    for (const expected of declarations) {
      const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
        (candidate) => candidate.id === expected.id,
      );
      expect(declaration).toMatchObject({
        scope: GENESECT,
        milestone: 'M3',
        allowedEffectKinds: ['choose'],
      });
      expect([...(declaration?.allowedFlagWrites ?? [])].sort()).toEqual(
        [...expected.flags].sort(),
      );
      expect(
        typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[expected.id],
      ).toBe('function');
    }
  });
});

describe('Meloetta trial handlers', () => {
  it('sets the three verses only in order and only after each harbor folk is heard', () => {
    const heard = [
      'world.meloetta.festival-master-heard',
      'world.meloetta.boat-song-singer-heard',
      'world.meloetta.tune-keeper-heard',
    ];
    let flags: string[] = [...heard];
    for (const [interactionId, heldFlag] of [
      ['meloetta-set-verse-one', 'mythical.meloetta.verse-one-held'],
      ['meloetta-set-verse-two', 'mythical.meloetta.verse-two-held'],
      ['meloetta-set-verse-three', 'mythical.meloetta.verse-three-held'],
    ] as const) {
      const result = trialResult(MELOETTA_VERSES, MELOETTA, flags, interactionId);
      expect(result).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }
    expect(
      trialResult(MELOETTA_VERSES, MELOETTA, flags, 'meloetta-set-verse-two'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.meloetta.verse-two-unheld' }],
    });
    // A verse is refused until the harbor folk who remembers it has been heard.
    expect(
      trialResult(
        MELOETTA_VERSES,
        MELOETTA,
        ['world.meloetta.festival-master-heard'],
        'meloetta-set-verse-two',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.meloetta.verse-two-unheld' }],
    });
  });

  it('rings the three rounds in order, lighting a niche per round and darkening on a miss', () => {
    let flags: string[] = [...meloettaVerseHeld];
    for (const [interactionId, heldFlag, nicheFlag] of [
      [
        'meloetta-round-one',
        'mythical.meloetta.round-one-held',
        'mythical.meloetta.niche-one-lit',
      ],
      [
        'meloetta-round-two',
        'mythical.meloetta.round-two-held',
        'mythical.meloetta.niche-two-lit',
      ],
      [
        'meloetta-round-three',
        'mythical.meloetta.round-three-held',
        'mythical.meloetta.niche-three-lit',
      ],
    ] as const) {
      const result = trialResult(MELOETTA_ROUND, MELOETTA, flags, interactionId);
      expect(result).toMatchObject({
        ok: true,
        effects: [{ choose: heldFlag }, { choose: nicheFlag }],
      });
      flags = [...flags, heldFlag, nicheFlag];
    }
    expect(
      trialResult(MELOETTA_ROUND, MELOETTA, [...meloettaVerseHeld], 'meloetta-round-three'),
    ).toMatchObject({
      ok: true,
      effects: [
        { choose: 'mythical.meloetta.round-three-unheld' },
        { choose: 'mythical.meloetta.niche-three-dark' },
      ],
    });
    expect(
      trialResult(
        MELOETTA_ROUND,
        MELOETTA,
        ['mythical.meloetta.verse-one-held'],
        'meloetta-round-one',
      ),
    ).toMatchObject({
      ok: true,
      effects: [
        { choose: 'mythical.meloetta.round-one-held' },
        { choose: 'mythical.meloetta.niche-one-lit' },
      ],
    });
  });

  it('clears a held verse through its exclusive group when the chime resets', () => {
    const snapshot = gameSnapshot({
      flags: [
        'mythical.meloetta.verse-one-held',
        'mythical.meloetta.verse-two-held',
      ],
    });
    const applied = applyQuestEffects(
      snapshot,
      [{ choose: 'mythical.meloetta.verse-one-unheld' }],
      {
        flagGroups: {
          'mythical.meloetta.verse-one-held': 'meloetta-verse-one',
          'mythical.meloetta.verse-one-unheld': 'meloetta-verse-one',
        },
      },
    );
    if (!applied.ok) throw new Error('The reset effect did not apply.');
    expect(applied.snapshot.flags).not.toContain(
      'mythical.meloetta.verse-one-held',
    );
    expect(applied.snapshot.flags).toContain(
      'mythical.meloetta.verse-one-unheld',
    );
    expect(applied.snapshot.flags).toContain(
      'mythical.meloetta.verse-two-held',
    );
  });
});

describe('Genesect trial handlers', () => {
  it('reads the three survey notes in strata order and resets a cut read early', () => {
    let flags: string[] = [];
    for (const [interactionId, heldFlag] of [
      ['genesect-survey-note-1', 'mythical.genesect.note-one-held'],
      ['genesect-survey-note-2', 'mythical.genesect.note-two-held'],
      ['genesect-survey-note-3', 'mythical.genesect.note-three-held'],
    ] as const) {
      const result = trialResult(GENESECT_NOTES, GENESECT, flags, interactionId);
      expect(result).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }
    expect(
      trialResult(GENESECT_NOTES, GENESECT, [], 'genesect-survey-note-2'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.genesect.note-two-unheld' }],
    });
    expect(
      trialResult(GENESECT_NOTES, GENESECT, flags, 'genesect-survey-note-1'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.genesect.note-one-unheld' }],
    });
  });

  it('frees the four hunter-molts only in douse, burn, shock, chill order', () => {
    let flags: string[] = [];
    for (const [interactionId, heldFlag] of [
      ['genesect-molt-douse', 'mythical.genesect.molt-douse-held'],
      ['genesect-molt-burn', 'mythical.genesect.molt-burn-held'],
      ['genesect-molt-shock', 'mythical.genesect.molt-shock-held'],
      ['genesect-molt-chill', 'mythical.genesect.molt-chill-held'],
    ] as const) {
      const result = trialResult(GENESECT_MOLTS, GENESECT, flags, interactionId);
      expect(result).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }
    for (const [flags, interactionId, resetFlag] of [
      [
        ['mythical.genesect.molt-douse-held'],
        'genesect-molt-shock',
        'mythical.genesect.molt-shock-unheld',
      ],
      [
        ['mythical.genesect.molt-burn-held'],
        'genesect-molt-douse',
        'mythical.genesect.molt-douse-unheld',
      ],
      [[], 'genesect-molt-chill', 'mythical.genesect.molt-chill-unheld'],
    ] as const) {
      expect(
        trialResult(GENESECT_MOLTS, GENESECT, [...flags], interactionId),
      ).toMatchObject({
        ok: true,
        effects: [{ choose: resetFlag }],
      });
    }
  });

  it('rejects handlers invoked with another quest scope and writes the registry forbids', () => {
    for (const handlerId of [
      MELOETTA_VERSES,
      MELOETTA_ROUND,
      GENESECT_NOTES,
      GENESECT_MOLTS,
    ]) {
      expect(
        trialResult(handlerId, 'side.orchard-second-harvest', [], 'unknown'),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    }
    const narrowed = PRODUCTION_QUEST_HANDLER_REGISTRY.map((declaration) =>
      declaration.id === MELOETTA_VERSES
        ? {
            ...declaration,
            allowedFlagWrites: declaration.allowedFlagWrites.filter(
              (flag) => flag !== 'mythical.meloetta.verse-one-held',
            ),
          }
        : declaration,
    );
    const snapshot = gameSnapshot({
      flags: ['world.meloetta.festival-master-heard'],
    });
    expect(
      runQuestHandler(
        {
          handlerId: MELOETTA_VERSES,
          ownerQuestId: MELOETTA,
          snapshot,
          facts: conditionFactsFromSave(snapshot),
          interactionId: 'meloetta-set-verse-one',
        },
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
        narrowed,
      ),
    ).toMatchObject({ ok: false, reason: 'undeclared-flag-write' });
    const noKinds = PRODUCTION_QUEST_HANDLER_REGISTRY.map((declaration) =>
      declaration.id === GENESECT_NOTES
        ? { ...declaration, allowedEffectKinds: [] }
        : declaration,
    );
    expect(
      runQuestHandler(
        {
          handlerId: GENESECT_NOTES,
          ownerQuestId: GENESECT,
          snapshot: gameSnapshot(),
          facts: conditionFactsFromSave(gameSnapshot()),
          interactionId: 'genesect-survey-note-1',
        },
        PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
        noKinds,
      ),
    ).toMatchObject({ ok: false, reason: 'undeclared-effect' });
  });
});

describe('Meloetta runtime beats', () => {
  const definitions = { [MELOETTA]: meloetta };

  it('walks the four beats from the Forgotten Verse to the capture and the returning song', () => {
    let current = seed(MELOETTA, 'meloetta', 'forgotten-verse', [
      'world.meloetta.festival-master-heard',
      'world.meloetta.song-stele.1',
      'world.meloetta.song-stele.2',
      'world.meloetta.song-stele.3',
      'world.meloetta.bell-stand-read',
      'world.meloetta.tide-chime-taken',
    ]);
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MELOETTA]).toEqual({
      status: 'active',
      beatId: 'three-verses',
    });

    current = withFlags(result.snapshot, meloettaVerseHeld);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MELOETTA]).toEqual({
      status: 'active',
      beatId: 'three-part-round',
    });

    current = withFlags(result.snapshot, meloettaRoundHeld);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MELOETTA]).toEqual({
      status: 'active',
      beatId: 'sunken-choir',
    });
    expect(result.snapshot.flags).toContain(
      'mythical.meloetta.sunken-choir-open',
    );

    current = withAcquiredSlot(result.snapshot, 'meloetta');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[MELOETTA]).toEqual({
      status: 'complete',
      beatId: 'sunken-choir',
    });
    expect(result.snapshot.flags).toContain(
      'mythical.meloetta.harbor-song-returns',
    );
    expect(result.events).toEqual([
      { type: 'beat-complete', questId: MELOETTA, beatId: 'sunken-choir' },
      { type: 'quest-complete', questId: MELOETTA },
    ]);

    const notYet = advanceQuests(seed(MELOETTA, 'meloetta', 'sunken-choir', []), {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[MELOETTA]).toEqual({
      status: 'active',
      beatId: 'sunken-choir',
    });
  });
});

describe('Genesect runtime beats', () => {
  const definitions = { [GENESECT]: genesect };

  it('walks the four beats from the Amber Seam to the capture and the sealed lift', () => {
    let current = seed(GENESECT, 'genesect', 'amber-seam', [
      'world.genesect.fossil-apprentice-heard',
      'world.genesect.amber-seam-read',
      'world.genesect.sealed-lift-read',
    ]);
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[GENESECT]).toEqual({
      status: 'active',
      beatId: 'survey-notes',
    });

    current = withFlags(result.snapshot, genesectNoteHeld);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[GENESECT]).toEqual({
      status: 'active',
      beatId: 'four-hunter-molts',
    });

    current = withFlags(result.snapshot, genesectMoltHeld);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[GENESECT]).toEqual({
      status: 'active',
      beatId: 'deep-cradle',
    });
    expect(result.snapshot.flags).toContain('mythical.genesect.lift-open');

    current = withAcquiredSlot(result.snapshot, 'genesect');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[GENESECT]).toEqual({
      status: 'complete',
      beatId: 'deep-cradle',
    });
    expect(result.snapshot.flags).toContain('mythical.genesect.seam-sealed');
    expect(result.events).toEqual([
      { type: 'beat-complete', questId: GENESECT, beatId: 'deep-cradle' },
      { type: 'quest-complete', questId: GENESECT },
    ]);

    const notYet = advanceQuests(seed(GENESECT, 'genesect', 'deep-cradle', []), {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[GENESECT]).toEqual({
      status: 'active',
      beatId: 'deep-cradle',
    });
  });
});

describe('real Meloetta/Genesect corpus through the QST rules', () => {
  it('validates the real quest corpus green', () => {
    const result = runCli('validate', [
      '--content-dir',
      copyProductionContent(),
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(result.stdout);
    expect(report).toMatchObject({
      ok: true,
      scope: 'production',
      issues: [],
      counts: { quests: 115 },
    });
  }, 600_000);

  it('emits QST-UNIQUE when a confrontation loses acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.meloetta.json'),
      (value) => {
        value.beats[3].effects = value.beats[3].effects.filter(
          (effect: any) => effect.acquireUnique === undefined,
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.meloetta.json.beats[3].effects',
    );
  }, 600_000);

  it('emits QST-UNIQUE when the encounter level drifts off the lair band', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.genesect.json'),
      (value) => {
        value.uniqueEncounter.level = 25;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.genesect.json.uniqueEncounter.level',
    );
  }, 600_000);

  it('emits QST-LEAD when the festival-master no longer discovers Meloetta', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/tilda-talk.json',
      ),
      (value) => {
        value.effects = value.effects.filter(
          (effect: any) => effect.discoverQuest !== 'mythical.meloetta',
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      expect.stringContaining('quests/mythical.meloetta.json.leads[0].source'),
    );
  }, 600_000);

  it('emits QST-LEAD when the Fossil Lab apprentice no longer discovers Genesect', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/tobin-talk.json',
      ),
      (value) => {
        value.effects = value.effects.filter(
          (effect: any) => effect.discoverQuest !== 'mythical.genesect',
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      expect.stringContaining('quests/mythical.genesect.json.leads[0].source'),
    );
  }, 600_000);

  it('emits QST-HANDLER for an unregistered trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/meloetta-set-verse-one.json',
      ),
      (value) => {
        value.handlerId = 'mythical.meloetta.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/meloetta-set-verse-one.json.handlerId',
    );
  }, 600_000);

  it('emits QST-FLAG when the Genesect trial stops producing a note flag', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'genesect-survey-note-1',
      'genesect-survey-note-2',
      'genesect-survey-note-3',
    ]) {
      editJson(
        path.join(
          path.dirname(contentDir),
          `quests/interactions/${interactionId}.json`,
        ),
        (value) => {
          delete value.handlerId;
        },
      );
    }
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-FLAG',
      expect.stringContaining('flags.json'),
    );
  }, 600_000);

  it('emits QST-GATE when a trial objective reads badge progress', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.meloetta.json'),
      (value) => {
        value.beats[0].objectives[0].doneWhen = {
          all: [
            { flag: 'world.meloetta.festival-master-heard' },
            { badgeAtLeast: 1 },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-GATE',
      expect.stringContaining(
        'quests/mythical.meloetta.json.beats[0].objectives[0].doneWhen',
      ),
    );
  }, 600_000);

  it('emits QST-FLAG and QST-HANDLER when a trial flag changes owner', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/flags.json'),
      (value) => {
        const flag = value.flags.find(
          (entry: any) => entry.id === 'mythical.genesect.molt-douse-held',
        );
        flag.owner = 'world';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expectIssue(report, 'QST-FLAG', expect.stringContaining('flags.json'));
    expectIssue(report, 'QST-HANDLER', expect.stringContaining('handlers.'));
  }, 600_000);
});
