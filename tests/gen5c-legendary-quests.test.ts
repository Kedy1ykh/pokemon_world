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
  expectIssuePrefix,
  repoRoot,
  runCli,
} from './support/content-fixtures';
import { gameSnapshot } from './support/game-content';

afterEach(cleanupTempDirs);

const LANDORUS = 'legendary.landorus';
const KYUREM = 'legendary.kyurem';
const KELDEO = 'mythical.keldeo';
const LANDORUS_TAILS_FURROW = 'legendary.landorus.tails-furrow';
const LANDORUS_REVEAL_GLASS = 'legendary.landorus.reveal-glass';
const KYUREM_UNFILLED_SEAT = 'legendary.kyurem.unfilled-seat';
const KELDEO_PLEDGE_BASIN = 'mythical.keldeo.pledge-basin';
const FIXED_NOW = '2026-01-02T03:04:05.000Z';
void FIXED_NOW;

function loadQuest(fileName: string) {
  const parsed = questSchema.parse(
    JSON.parse(
      readFileSync(path.join(repoRoot, `content/quests/quests/${fileName}`), 'utf8'),
    ),
  );
  if (parsed.kind !== 'legendary-mythical') {
    throw new Error(`${fileName} must be a Legendary/Mythical quest.`);
  }
  return parsed;
}

const landorus = loadQuest('legendary.landorus.json');
const kyurem = loadQuest('legendary.kyurem.json');
const keldeo = loadQuest('mythical.keldeo.json');
const quests = [landorus, kyurem, keldeo] as const;

const flagRegistry = JSON.parse(
  readFileSync(path.join(repoRoot, 'content/quests/flags.json'), 'utf8'),
) as {
  flags: {
    id: string;
    owner: string;
    initial: boolean;
    group?: string;
  }[];
};
const flagById = new Map(flagRegistry.flags.map((flag) => [flag.id, flag]));

function collectFlagIds(value: unknown): string[] {
  const out: string[] = [];
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (node === null || typeof node !== 'object') return;
    for (const [key, child] of Object.entries(node)) {
      if (key === 'flag' && typeof child === 'string') {
        out.push(child);
      } else if (
        key === 'flags' &&
        Array.isArray(child) &&
        child.every((item) => typeof item === 'string')
      ) {
        out.push(...(child as string[]));
      } else {
        visit(child);
      }
    }
  };
  visit(value);
  return out;
}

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

function snapshotResult(
  handlerId: string,
  ownerQuestId: string,
  snapshot: SaveSnapshot,
) {
  return runQuestHandler(
    {
      handlerId,
      ownerQuestId,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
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

function withUniqueSlot(
  snapshot: SaveSnapshot,
  speciesId: string,
  state: 'acquired' | 'unacquired',
): SaveSnapshot {
  const slots = snapshot.uniqueSlots.some(
    (slot) => slot.speciesId === speciesId,
  )
    ? snapshot.uniqueSlots
    : [...snapshot.uniqueSlots, { speciesId, state: 'unacquired' as const }];
  return replaceSaveBody(snapshot, {
    uniqueSlots: slots.map((slot) =>
      slot.speciesId === speciesId
        ? state === 'acquired'
          ? {
              speciesId,
              state: 'acquired' as const,
              ownerInstanceId: `${speciesId}-owner`,
            }
          : { speciesId, state: 'unacquired' as const }
        : slot,
    ),
  });
}

describe('Gen V-C authored Legendary/Mythical content', () => {
  it('authors Landorus as five ordered beats with the Tail\'s Furrow signature', () => {
    expect(landorus).toMatchObject({
      id: LANDORUS,
      kind: 'legendary-mythical',
      speciesId: 'landorus',
      title: 'The Hard Fields',
      handlerId: LANDORUS_REVEAL_GLASS,
      uniqueEncounter: {
        speciesId: 'landorus',
        site: { lairId: 'old-barrow-lair' },
        level: 10,
        acquisition: 'capture',
      },
    });
    expect(landorus.journal.lead).toContain('orchard-warden');
    expect(landorus.journal.lead).toContain('wind and bolt, laid together, feed.');
    expect(landorus.leads.map((lead) => [lead.kind, lead.source])).toEqual([
      ['social', { interactionId: 'orris-talk' }],
      ['environmental', { interactionId: 'landorus-furrows' }],
    ]);
    expect(landorus.beats.map((beat) => beat.id)).toEqual([
      'hard-fields',
      'cracked-boundaries',
      'tails-furrow',
      'seed-bowl',
      'under-barrow',
    ]);
    expect(landorus.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(landorus.beats.map((beat) => beat.title)).toEqual([
      'The Hard Fields',
      'The Cracked Boundaries',
      'The Tail\'s Furrow',
      'The Seed Bowl',
      'The Under-Barrow',
    ]);
    expect(
      landorus.beats.filter((beat) => beat.signatureId !== undefined),
    ).toHaveLength(1);
    expect(landorus.beats[2]?.signatureId).toBe(LANDORUS_TAILS_FURROW);
    expect(landorus.beats[3]?.effects).toEqual([
      { setFlag: 'legendary.landorus.under-barrow-open' },
    ]);
    expect(landorus.beats[4]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'landorus', state: 'acquired' },
    });
    expect(landorus.beats[4]?.effects).toEqual([
      { acquireUnique: { speciesId: 'landorus' } },
      { setFlag: 'legendary.landorus.fields-flowered' },
    ]);
  });

  it('authors Kyurem as five ordered beats with the Unfilled Seat signature', () => {
    expect(kyurem).toMatchObject({
      id: KYUREM,
      kind: 'legendary-mythical',
      speciesId: 'kyurem',
      title: 'The Unfilled Seat',
      uniqueEncounter: {
        speciesId: 'kyurem',
        site: { lairId: 'meteor-field-lair' },
        level: 58,
        acquisition: 'capture',
      },
    });
    expect(kyurem.handlerId).toBeUndefined();
    expect(kyurem.journal.lead).toContain('cold crater');
    expect(kyurem.journal.lead).toContain('what was left waits');
    expect(kyurem.leads.map((lead) => [lead.kind, lead.source])).toEqual([
      ['social', { interactionId: 'nim-talk' }],
      ['environmental', { interactionId: 'kyurem-star-iron-inscription' }],
    ]);
    expect(kyurem.beats.map((beat) => beat.id)).toEqual([
      'crater-that-should-not-be',
      'two-testaments',
      'unfilled-seat',
      'cold-watch',
      'unfilled-seat-confrontation',
    ]);
    expect(kyurem.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(kyurem.beats.map((beat) => beat.title)).toEqual([
      'The Crater That Should Not Be',
      'The Two Testaments',
      'The Unfilled Seat',
      'The Cold Watch',
      'The Unfilled Seat',
    ]);
    expect(
      kyurem.beats.filter((beat) => beat.signatureId !== undefined),
    ).toHaveLength(1);
    expect(kyurem.beats[2]?.signatureId).toBe(KYUREM_UNFILLED_SEAT);
    expect(kyurem.beats[3]?.effects).toEqual([
      { setFlag: 'legendary.kyurem.inner-door-open' },
    ]);
    expect(kyurem.beats[4]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'kyurem', state: 'acquired' },
    });
    expect(kyurem.beats[4]?.effects).toEqual([
      { acquireUnique: { speciesId: 'kyurem' } },
      { setFlag: 'legendary.kyurem.crater-settled' },
    ]);
  });

  it('authors Keldeo as five ordered beats with the Pledge Basin signature', () => {
    expect(keldeo).toMatchObject({
      id: KELDEO,
      kind: 'legendary-mythical',
      speciesId: 'keldeo',
      title: 'The Pledge Basin',
      uniqueEncounter: {
        speciesId: 'keldeo',
        site: { lairId: 'tanglefall-lair' },
        level: 32,
        acquisition: 'capture',
      },
    });
    expect(keldeo.handlerId).toBeUndefined();
    expect(keldeo.journal.lead).toContain('falls-warden');
    expect(keldeo.journal.lead).toContain('three teach, the fourth cuts.');
    expect(keldeo.leads.map((lead) => [lead.kind, lead.source])).toEqual([
      ['social', { interactionId: 'thistle-talk' }],
      ['environmental', { interactionId: 'keldeo-pledge-basin' }],
    ]);
    expect(keldeo.beats.map((beat) => beat.id)).toEqual([
      'dry-pledge',
      'three-teacher-pools',
      'pledge-basin',
      'fourth-lesson',
      'fourth-cut',
    ]);
    expect(keldeo.beats.map((beat) => beat.role)).toEqual([
      'lead',
      'trial',
      'trial',
      'trial',
      'confrontation',
    ]);
    expect(keldeo.beats.map((beat) => beat.title)).toEqual([
      'The Dry Pledge',
      'The Three Teacher-Pools',
      'The Pledge Basin',
      'The Fourth Lesson',
      'The Fourth Cut',
    ]);
    expect(
      keldeo.beats.filter((beat) => beat.signatureId !== undefined),
    ).toHaveLength(1);
    expect(keldeo.beats[2]?.signatureId).toBe(KELDEO_PLEDGE_BASIN);
    expect(keldeo.beats[3]?.effects).toEqual([
      { setFlag: 'mythical.keldeo.fourth-cut-open' },
    ]);
    expect(keldeo.beats[4]?.objectives[0]?.doneWhen).toEqual({
      uniqueSlot: { speciesId: 'keldeo', state: 'acquired' },
    });
    expect(keldeo.beats[4]?.effects).toEqual([
      { acquireUnique: { speciesId: 'keldeo' } },
      { setFlag: 'mythical.keldeo.falls-clear' },
    ]);
  });

  it('delivers the shared Reveal Glass only through the capture handler, never as a static effect', () => {
    for (const quest of quests) {
      expect(quest.rewards ?? []).toEqual([]);
      const effects = quest.beats.flatMap((beat) => beat.effects ?? []);
      expect(
        effects.some(
          (effect) =>
            'grantItem' in effect ||
            'grantMoney' in effect ||
            'grantFieldAbility' in effect ||
            'discoverWaypoint' in effect,
        ),
      ).toBe(false);
      expect(quest.uniqueEncounter.formChoice).toBeUndefined();
    }
    expect(landorus.handlerId).toBe(LANDORUS_REVEAL_GLASS);
    expect(kyurem.handlerId).toBeUndefined();
    expect(keldeo.handlerId).toBeUndefined();
    const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
      (candidate) => candidate.id === LANDORUS_REVEAL_GLASS,
    );
    expect(declaration).toMatchObject({
      scope: LANDORUS,
      milestone: 'M3',
      allowedFlagWrites: [],
      allowedEffectKinds: ['grantItem'],
    });
    expect(
      typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[LANDORUS_REVEAL_GLASS],
    ).toBe('function');
  });

  it('uses only its own and non-quest world facts in progression and never gates on badges, completion marks, or another quest', () => {
    for (const quest of quests) {
      const serialized = JSON.stringify(quest);
      expect(serialized).not.toContain('badgeAtLeast');
      expect(serialized).not.toContain('completionMark');
      expect(serialized).not.toContain('questStatus');
      for (const other of quests) {
        if (other.id === quest.id) continue;
        expect(serialized).not.toContain(
          `"uniqueSlot":{"speciesId":"${other.speciesId}"`,
        );
      }
      const readFlags = collectFlagIds({
        leads: quest.leads,
        beats: quest.beats,
      });
      expect(readFlags.length).toBeGreaterThan(0);
      for (const flagId of readFlags) {
        const declaration = flagById.get(flagId);
        expect(declaration, `${quest.id} reads unknown flag ${flagId}`).toBeDefined();
        expect([quest.id, 'world']).toContain(declaration?.owner);
      }
    }
    // Each species' progression reads only its own quest state and world facts.
    const landorusReads = collectFlagIds(landorus.beats);
    expect(landorusReads.some((flagId) => flagId.startsWith('legendary.kyurem.'))).toBe(false);
    expect(landorusReads.some((flagId) => flagId.startsWith('mythical.keldeo.'))).toBe(false);
    const kyuremReads = collectFlagIds(kyurem.beats);
    expect(kyuremReads.some((flagId) => flagId.startsWith('legendary.landorus.'))).toBe(false);
    expect(kyuremReads.some((flagId) => flagId.startsWith('mythical.keldeo.'))).toBe(false);
    const keldeoReads = collectFlagIds(keldeo.beats);
    expect(keldeoReads.some((flagId) => flagId.startsWith('legendary.landorus.'))).toBe(false);
    expect(keldeoReads.some((flagId) => flagId.startsWith('legendary.kyurem.'))).toBe(false);
  });

  it('declares every authored step flag as an exclusive pair with no initial true member', () => {
    const groups = new Map<string, string[]>();
    for (const flag of flagRegistry.flags) {
      if (flag.group === undefined) continue;
      const members = groups.get(flag.group) ?? [];
      members.push(flag.id);
      groups.set(flag.group, members);
    }
    for (const [group, members] of groups) {
      if (!group.startsWith('landorus-') && !group.startsWith('kyurem-') && !group.startsWith('keldeo-')) {
        continue;
      }
      expect(members).toHaveLength(2);
      for (const member of members) {
        expect(flagById.get(member)?.initial).toBe(false);
      }
    }
  });
});

describe('Gen V-C code-owned handlers', () => {
  it('declares and implements every species handler with scoped writes', () => {
    const declarations = [
      {
        id: LANDORUS_TAILS_FURROW,
        questId: LANDORUS,
        kinds: ['choose', 'setFlag'],
        flags: [
          'legendary.landorus.boundary-barrow-held',
          'legendary.landorus.boundary-barrow-unheld',
          'legendary.landorus.boundary-orchard-held',
          'legendary.landorus.boundary-orchard-unheld',
          'legendary.landorus.boundary-terrace-held',
          'legendary.landorus.boundary-terrace-unheld',
          'legendary.landorus.furrow-bolt-held',
          'legendary.landorus.furrow-bolt-unheld',
          'legendary.landorus.furrow-seed-held',
          'legendary.landorus.furrow-seed-unheld',
          'legendary.landorus.furrow-wind-held',
          'legendary.landorus.furrow-wind-unheld',
          'legendary.landorus.seed-bowl-filled',
        ],
      },
      {
        id: LANDORUS_REVEAL_GLASS,
        questId: LANDORUS,
        kinds: ['grantItem'],
        flags: [],
      },
      {
        id: KYUREM_UNFILLED_SEAT,
        questId: KYUREM,
        kinds: ['choose'],
        flags: [
          'legendary.kyurem.scale-shed-scale-held',
          'legendary.kyurem.scale-shed-scale-unheld',
          'legendary.kyurem.scale-star-iron-held',
          'legendary.kyurem.scale-star-iron-unheld',
          'legendary.kyurem.scale-third-empty-held',
          'legendary.kyurem.scale-third-empty-unheld',
          'legendary.kyurem.testament-shed-scale-held',
          'legendary.kyurem.testament-shed-scale-unheld',
          'legendary.kyurem.testament-star-iron-held',
          'legendary.kyurem.testament-star-iron-unheld',
          'legendary.kyurem.watch-lamp-1-held',
          'legendary.kyurem.watch-lamp-1-unheld',
          'legendary.kyurem.watch-lamp-2-held',
          'legendary.kyurem.watch-lamp-2-unheld',
          'legendary.kyurem.watch-lamp-3-held',
          'legendary.kyurem.watch-lamp-3-unheld',
        ],
      },
      {
        id: KELDEO_PLEDGE_BASIN,
        questId: KELDEO,
        kinds: ['choose', 'setFlag'],
        flags: [
          'mythical.keldeo.cup-cobalion-held',
          'mythical.keldeo.cup-cobalion-unheld',
          'mythical.keldeo.cup-terrakion-held',
          'mythical.keldeo.cup-terrakion-unheld',
          'mythical.keldeo.cup-virizion-held',
          'mythical.keldeo.cup-virizion-unheld',
          'mythical.keldeo.fourth-lesson',
          'mythical.keldeo.pool-cobalion',
          'mythical.keldeo.pool-terrakion',
          'mythical.keldeo.pool-virizion',
        ],
      },
    ];
    for (const expected of declarations) {
      const declaration = PRODUCTION_QUEST_HANDLER_REGISTRY.find(
        (candidate) => candidate.id === expected.id,
      );
      expect(declaration).toMatchObject({
        scope: expected.questId,
        milestone: 'M3',
      });
      expect([...(declaration?.allowedEffectKinds ?? [])].sort()).toEqual(
        [...expected.kinds].sort(),
      );
      expect([...(declaration?.allowedFlagWrites ?? [])].sort()).toEqual(
        [...expected.flags].sort(),
      );
      expect(
        typeof PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS[expected.id],
      ).toBe('function');
    }
    const scopes = new Set(
      PRODUCTION_QUEST_HANDLER_REGISTRY.filter(
        (declaration) => declaration.milestone === 'M3',
      ).map((declaration) => declaration.scope),
    );
    for (const quest of quests) {
      expect(scopes.has(quest.id)).toBe(true);
    }
  });

  it('resets each boundary stone to the old alignment and sets the seed bowl', () => {
    for (const [interactionId, expected] of [
      ['landorus-boundary-orchard-old', 'legendary.landorus.boundary-orchard-held'],
      ['landorus-boundary-orchard-shifted', 'legendary.landorus.boundary-orchard-unheld'],
      ['landorus-boundary-terrace-old', 'legendary.landorus.boundary-terrace-held'],
      ['landorus-boundary-terrace-shifted', 'legendary.landorus.boundary-terrace-unheld'],
      ['landorus-boundary-barrow-old', 'legendary.landorus.boundary-barrow-held'],
      ['landorus-boundary-barrow-shifted', 'legendary.landorus.boundary-barrow-unheld'],
    ] as const) {
      expect(
        trialResult(LANDORUS_TAILS_FURROW, LANDORUS, [], interactionId),
      ).toMatchObject({ ok: true, effects: [{ choose: expected }] });
    }
    expect(
      trialResult(LANDORUS_TAILS_FURROW, LANDORUS, [], 'landorus-seed-bowl'),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'legendary.landorus.seed-bowl-filled' }],
    });
  });

  it('plows the wind, bolt, and seed furrows only in order', () => {
    let flags: string[] = [];
    for (const [interactionId, heldFlag] of [
      ['landorus-furrow-wind', 'legendary.landorus.furrow-wind-held'],
      ['landorus-furrow-bolt', 'legendary.landorus.furrow-bolt-held'],
      ['landorus-furrow-seed', 'legendary.landorus.furrow-seed-held'],
    ] as const) {
      expect(
        trialResult(LANDORUS_TAILS_FURROW, LANDORUS, flags, interactionId),
      ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }
    expect(
      trialResult(LANDORUS_TAILS_FURROW, LANDORUS, [], 'landorus-furrow-bolt'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.landorus.furrow-bolt-unheld' }],
    });
    expect(
      trialResult(
        LANDORUS_TAILS_FURROW,
        LANDORUS,
        [
          'legendary.landorus.furrow-wind-held',
          'legendary.landorus.furrow-bolt-held',
        ],
        'landorus-furrow-wind',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.landorus.furrow-wind-unheld' }],
    });
  });

  it('grants the single Reveal Glass only while the bag owns none', () => {
    const empty = gameSnapshot();
    const owned = gameSnapshot({
      bag: {
        items: [{ itemId: 'reveal-glass', quantity: 1 }],
        keyItems: [],
        tms: [],
      },
    });
    expect(snapshotResult(LANDORUS_REVEAL_GLASS, LANDORUS, empty)).toMatchObject({
      ok: true,
      effects: [{ grantItem: { itemId: 'reveal-glass', quantity: 1 } }],
    });
    expect(snapshotResult(LANDORUS_REVEAL_GLASS, LANDORUS, owned)).toMatchObject({
      ok: true,
      effects: [],
    });
  });

  it('recovers each testament from its correct source and leaves the unfilled seat empty', () => {
    for (const [interactionId, expected] of [
      ['kyurem-rim-star-iron', 'legendary.kyurem.testament-star-iron-held'],
      ['kyurem-rim-living-crystal', 'legendary.kyurem.testament-star-iron-unheld'],
      ['kyurem-wall-shed-scale', 'legendary.kyurem.testament-shed-scale-held'],
      ['kyurem-wall-false-shard', 'legendary.kyurem.testament-shed-scale-unheld'],
    ] as const) {
      expect(
        trialResult(KYUREM_UNFILLED_SEAT, KYUREM, [], interactionId),
      ).toMatchObject({ ok: true, effects: [{ choose: expected }] });
    }
    expect(
      trialResult(KYUREM_UNFILLED_SEAT, KYUREM, [], 'kyurem-scale-star-iron'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.kyurem.scale-star-iron-held' }],
    });
    expect(
      trialResult(
        KYUREM_UNFILLED_SEAT,
        KYUREM,
        ['legendary.kyurem.scale-star-iron-held'],
        'kyurem-scale-shed-scale',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.kyurem.scale-shed-scale-held' }],
    });
    expect(
      trialResult(
        KYUREM_UNFILLED_SEAT,
        KYUREM,
        [
          'legendary.kyurem.scale-star-iron-held',
          'legendary.kyurem.scale-shed-scale-held',
        ],
        'kyurem-scale-third-empty',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.kyurem.scale-third-empty-held' }],
    });
    expect(
      trialResult(KYUREM_UNFILLED_SEAT, KYUREM, [], 'kyurem-scale-third-empty'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.kyurem.scale-third-empty-unheld' }],
    });
    expect(
      trialResult(
        KYUREM_UNFILLED_SEAT,
        KYUREM,
        [
          'legendary.kyurem.scale-star-iron-held',
          'legendary.kyurem.scale-shed-scale-held',
        ],
        'kyurem-scale-third-fill',
      ),
    ).toMatchObject({
      ok: true,
      effects: [
        { choose: 'legendary.kyurem.scale-star-iron-unheld' },
        { choose: 'legendary.kyurem.scale-shed-scale-unheld' },
        { choose: 'legendary.kyurem.scale-third-empty-unheld' },
      ],
    });
  });

  it('lights the three cold watch-lamps only in passage order', () => {
    let flags: string[] = [];
    for (const [interactionId, heldFlag] of [
      ['kyurem-watch-lamp-1', 'legendary.kyurem.watch-lamp-1-held'],
      ['kyurem-watch-lamp-2', 'legendary.kyurem.watch-lamp-2-held'],
      ['kyurem-watch-lamp-3', 'legendary.kyurem.watch-lamp-3-held'],
    ] as const) {
      expect(
        trialResult(KYUREM_UNFILLED_SEAT, KYUREM, flags, interactionId),
      ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }
    expect(
      trialResult(KYUREM_UNFILLED_SEAT, KYUREM, [], 'kyurem-watch-lamp-2'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.kyurem.watch-lamp-2-unheld' }],
    });
    expect(
      trialResult(
        KYUREM_UNFILLED_SEAT,
        KYUREM,
        [
          'legendary.kyurem.watch-lamp-1-held',
          'legendary.kyurem.watch-lamp-2-held',
        ],
        'kyurem-watch-lamp-1',
      ),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'legendary.kyurem.watch-lamp-1-unheld' }],
    });
  });

  it('draws the three teacher-pools, orders the three cups, and calls the fourth cut', () => {
    for (const [interactionId, poolFlag] of [
      ['keldeo-pool-cobalion', 'mythical.keldeo.pool-cobalion'],
      ['keldeo-pool-terrakion', 'mythical.keldeo.pool-terrakion'],
      ['keldeo-pool-virizion', 'mythical.keldeo.pool-virizion'],
    ] as const) {
      expect(
        trialResult(KELDEO_PLEDGE_BASIN, KELDEO, [], interactionId),
      ).toMatchObject({ ok: true, effects: [{ setFlag: poolFlag }] });
    }
    let flags: string[] = [];
    for (const [interactionId, heldFlag] of [
      ['keldeo-cup-cobalion', 'mythical.keldeo.cup-cobalion-held'],
      ['keldeo-cup-terrakion', 'mythical.keldeo.cup-terrakion-held'],
      ['keldeo-cup-virizion', 'mythical.keldeo.cup-virizion-held'],
    ] as const) {
      expect(
        trialResult(KELDEO_PLEDGE_BASIN, KELDEO, flags, interactionId),
      ).toMatchObject({ ok: true, effects: [{ choose: heldFlag }] });
      flags = [...flags, heldFlag];
    }
    expect(
      trialResult(KELDEO_PLEDGE_BASIN, KELDEO, [], 'keldeo-cup-terrakion'),
    ).toMatchObject({
      ok: true,
      effects: [{ choose: 'mythical.keldeo.cup-terrakion-unheld' }],
    });
    expect(
      trialResult(KELDEO_PLEDGE_BASIN, KELDEO, [], 'keldeo-fourth-cut'),
    ).toMatchObject({
      ok: true,
      effects: [{ setFlag: 'mythical.keldeo.fourth-lesson' }],
    });
  });

  it('clears a held step through its exclusive group when a reset is chosen', () => {
    const snapshot = gameSnapshot({
      flags: [
        'legendary.landorus.furrow-wind-held',
        'legendary.landorus.furrow-bolt-held',
      ],
    });
    const applied = applyQuestEffects(
      snapshot,
      [{ choose: 'legendary.landorus.furrow-wind-unheld' }],
      {
        flagGroups: {
          'legendary.landorus.furrow-wind-held': 'landorus-furrow-wind',
          'legendary.landorus.furrow-wind-unheld': 'landorus-furrow-wind',
        },
      },
    );
    if (!applied.ok) throw new Error('The reset effect did not apply.');
    expect(applied.snapshot.flags).toContain(
      'legendary.landorus.furrow-wind-unheld',
    );
    expect(applied.snapshot.flags).not.toContain(
      'legendary.landorus.furrow-wind-held',
    );
    expect(applied.snapshot.flags).toContain(
      'legendary.landorus.furrow-bolt-held',
    );
  });

  it('rejects every handler invocation with the wrong quest scope', () => {
    const snapshot = gameSnapshot();
    for (const handlerId of [
      LANDORUS_TAILS_FURROW,
      LANDORUS_REVEAL_GLASS,
      KYUREM_UNFILLED_SEAT,
      KELDEO_PLEDGE_BASIN,
    ]) {
      expect(
        runQuestHandler(
          {
            handlerId,
            ownerQuestId: 'side.orchard-second-harvest',
            snapshot,
            facts: conditionFactsFromSave(snapshot),
            interactionId: 'landorus-furrow-wind',
          },
          PRODUCTION_QUEST_HANDLER_IMPLEMENTATIONS,
          PRODUCTION_QUEST_HANDLER_REGISTRY,
        ),
      ).toMatchObject({ ok: false, reason: 'scope-mismatch' });
    }
  });

  it('guards undeclared effect kinds and flag writes', () => {
    const declaration = {
      id: 'legendary.landorus.test-guard',
      scope: LANDORUS,
      milestone: 'M3' as const,
      allowedFlagWrites: [],
      allowedEffectKinds: [],
    };
    const snapshot = gameSnapshot();
    const invocation = {
      handlerId: declaration.id,
      ownerQuestId: LANDORUS,
      snapshot,
      facts: conditionFactsFromSave(snapshot),
      interactionId: 'landorus-furrow-wind',
    };
    const implementation = () => [
      { setFlag: 'legendary.landorus.seed-bowl-filled' as const },
    ];
    const registry = { [declaration.id]: implementation };
    expect(
      runQuestHandler(invocation, registry, [declaration]),
    ).toMatchObject({ ok: false, reason: 'undeclared-effect' });
    expect(
      runQuestHandler(
        invocation,
        registry,
        [{ ...declaration, allowedEffectKinds: ['setFlag'] }],
      ),
    ).toMatchObject({ ok: false, reason: 'undeclared-flag-write' });
  });
});

describe('Gen V-C beat progression', () => {
  const definitions = {
    [LANDORUS]: landorus,
    [KYUREM]: kyurem,
    [KELDEO]: keldeo,
  };

  function seed(
    questId: string,
    beatId: string,
    flags: readonly string[],
  ): SaveSnapshot {
    let base = gameSnapshot();
    for (const speciesId of ['landorus', 'kyurem', 'keldeo']) {
      base = withUniqueSlot(base, speciesId, 'unacquired');
    }
    return replaceSaveBody(base, {
      flags: [...flags],
      quests: { [questId]: { status: 'active', beatId } },
    });
  }

  it('walks Landorus from the hard fields through both trials to the capture', () => {
    let current = seed(LANDORUS, 'hard-fields', [
      'world.landorus.warden-heard',
      'world.landorus.furrows-read',
      'world.landorus.boundaries-read',
      'world.landorus.almanac-read',
    ]);
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[LANDORUS]).toEqual({
      status: 'active',
      beatId: 'cracked-boundaries',
    });

    current = withFlags(result.snapshot, [
      'world.landorus.claimants-heard',
      'legendary.landorus.boundary-orchard-held',
      'legendary.landorus.boundary-terrace-held',
      'legendary.landorus.boundary-barrow-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[LANDORUS]).toEqual({
      status: 'active',
      beatId: 'tails-furrow',
    });

    current = withFlags(result.snapshot, [
      'legendary.landorus.furrow-wind-held',
      'legendary.landorus.furrow-bolt-held',
      'legendary.landorus.furrow-seed-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[LANDORUS]).toEqual({
      status: 'active',
      beatId: 'seed-bowl',
    });
    expect(result.snapshot.flags).toContain(
      'legendary.landorus.field-shrine-awake',
    );

    current = withFlags(result.snapshot, [
      'legendary.landorus.seed-bowl-filled',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[LANDORUS]).toEqual({
      status: 'active',
      beatId: 'under-barrow',
    });
    expect(result.snapshot.flags).toContain(
      'legendary.landorus.under-barrow-open',
    );

    current = withUniqueSlot(result.snapshot, 'landorus', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[LANDORUS]).toEqual({
      status: 'complete',
      beatId: 'under-barrow',
    });
    expect(result.snapshot.flags).toContain('legendary.landorus.fields-flowered');
    expect(result.events).toEqual([
      { type: 'beat-complete', questId: LANDORUS, beatId: 'under-barrow' },
      { type: 'quest-complete', questId: LANDORUS },
    ]);

    const notYet = advanceQuests(seed(LANDORUS, 'under-barrow', []), {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
    expect(notYet.snapshot.quests[LANDORUS]).toEqual({
      status: 'active',
      beatId: 'under-barrow',
    });
  });

  it('walks Kyurem from the crater inscriptions through the cold watch to the capture', () => {
    let current = seed(KYUREM, 'crater-that-should-not-be', [
      'world.kyurem.star-reader-heard',
      'world.kyurem.star-iron-inscription-read',
      'world.kyurem.shed-shell-inscription-read',
      'world.kyurem.old-line-read',
    ]);
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[KYUREM]).toEqual({
      status: 'active',
      beatId: 'two-testaments',
    });

    current = withFlags(result.snapshot, [
      'legendary.kyurem.testament-star-iron-held',
      'legendary.kyurem.testament-shed-scale-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[KYUREM]).toEqual({
      status: 'active',
      beatId: 'unfilled-seat',
    });

    current = withFlags(result.snapshot, [
      'legendary.kyurem.scale-star-iron-held',
      'legendary.kyurem.scale-shed-scale-held',
      'legendary.kyurem.scale-third-empty-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[KYUREM]).toEqual({
      status: 'active',
      beatId: 'cold-watch',
    });

    current = withFlags(result.snapshot, [
      'legendary.kyurem.watch-lamp-1-held',
      'legendary.kyurem.watch-lamp-2-held',
      'legendary.kyurem.watch-lamp-3-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[KYUREM]).toEqual({
      status: 'active',
      beatId: 'unfilled-seat-confrontation',
    });
    expect(result.snapshot.flags).toContain('legendary.kyurem.inner-door-open');

    current = withUniqueSlot(result.snapshot, 'kyurem', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[KYUREM]).toEqual({
      status: 'complete',
      beatId: 'unfilled-seat-confrontation',
    });
    expect(result.snapshot.flags).toContain('legendary.kyurem.crater-settled');

    const notYet = advanceQuests(seed(KYUREM, 'unfilled-seat-confrontation', []), {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
  });

  it('walks Keldeo from the dry pledge through the basin to the capture', () => {
    let current = seed(KELDEO, 'dry-pledge', [
      'world.keldeo.falls-warden-heard',
      'world.keldeo.pledge-basin-dry',
      'world.keldeo.four-cut-mark-read',
    ]);
    let result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[KELDEO]).toEqual({
      status: 'active',
      beatId: 'three-teacher-pools',
    });

    current = withFlags(result.snapshot, [
      'mythical.keldeo.pool-cobalion',
      'mythical.keldeo.pool-terrakion',
      'mythical.keldeo.pool-virizion',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[KELDEO]).toEqual({
      status: 'active',
      beatId: 'pledge-basin',
    });

    current = withFlags(result.snapshot, [
      'mythical.keldeo.cup-cobalion-held',
      'mythical.keldeo.cup-terrakion-held',
      'mythical.keldeo.cup-virizion-held',
    ]);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[KELDEO]).toEqual({
      status: 'active',
      beatId: 'fourth-lesson',
    });

    current = withFlags(result.snapshot, ['mythical.keldeo.fourth-lesson']);
    result = advanceQuests(current, { questDefinitions: definitions });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[KELDEO]).toEqual({
      status: 'active',
      beatId: 'fourth-cut',
    });
    expect(result.snapshot.flags).toContain('mythical.keldeo.fourth-cut-open');

    current = withUniqueSlot(result.snapshot, 'keldeo', 'acquired');
    result = advanceQuests(current, {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshot.quests[KELDEO]).toEqual({
      status: 'complete',
      beatId: 'fourth-cut',
    });
    expect(result.snapshot.flags).toContain('mythical.keldeo.falls-clear');

    const notYet = advanceQuests(seed(KELDEO, 'fourth-cut', []), {
      questDefinitions: definitions,
      acquireUnique: (snapshot) => snapshot,
    });
    if (!notYet.ok) throw new Error(notYet.reason);
    expect(notYet.events).toEqual([]);
  });
});

describe('Gen V-C negative validator mutations', () => {
  it('emits QST-UNIQUE when Landorus loses acquireUnique', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/legendary.landorus.json'),
      (value) => {
        value.beats[4].effects = value.beats[4].effects.filter(
          (effect: any) => effect.acquireUnique === undefined,
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/legendary.landorus.json.beats[4].effects',
    );
  });

  it('emits QST-UNIQUE when the Keldeo encounter level drifts from the lair band', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.keldeo.json'),
      (value) => {
        value.uniqueEncounter.level = 31;
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-UNIQUE',
      'quests/mythical.keldeo.json.uniqueEncounter.level',
    );
  });

  it('emits QST-LEAD when the Kyurem crater inscription no longer discovers the quest', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/kyurem-star-iron-inscription.json',
      ),
      (value) => {
        value.effects = value.effects.filter(
          (effect: any) => effect.discoverQuest === undefined,
        );
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-LEAD',
      expect.stringContaining('quests/legendary.kyurem.json.leads[1].source'),
    );
  });

  it('emits QST-HANDLER for an unregistered Landorus trial handler', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(
        path.dirname(contentDir),
        'quests/interactions/landorus-furrow-wind.json',
      ),
      (value) => {
        value.handlerId = 'legendary.landorus.unknown';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-HANDLER',
      'interactions/landorus-furrow-wind.json.handlerId',
    );
  });

  it('emits QST-FLAG when the Landorus trial handler stops producing its step flags', () => {
    const contentDir = copyProductionContent();
    for (const interactionId of [
      'landorus-boundary-orchard-old',
      'landorus-boundary-orchard-shifted',
      'landorus-boundary-terrace-old',
      'landorus-boundary-terrace-shifted',
      'landorus-boundary-barrow-old',
      'landorus-boundary-barrow-shifted',
      'landorus-furrow-wind',
      'landorus-furrow-bolt',
      'landorus-furrow-seed',
      'landorus-seed-bowl',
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
  });

  it('emits QST-FLAG when a quest flag is reassigned outside its owner namespace', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/flags.json'),
      (value) => {
        const flag = value.flags.find(
          (candidate: any) =>
            candidate.id === 'legendary.landorus.under-barrow-open',
        );
        flag.owner = 'mythical.keldeo';
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssue(
      JSON.parse(result.stdout),
      'QST-FLAG',
      expect.stringContaining('flags.json'),
    );
  });

  it('emits QST-GATE for a badge read in a Keldeo objective', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/mythical.keldeo.json'),
      (value) => {
        value.beats[1].objectives[0].doneWhen = {
          all: [
            value.beats[1].objectives[0].doneWhen,
            { badgeAtLeast: 1 },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/mythical.keldeo.json',
    );
  });

  it('emits QST-GATE when a Kyurem objective reads another quest state', () => {
    const contentDir = copyProductionContent();
    editJson(
      path.join(path.dirname(contentDir), 'quests/quests/legendary.kyurem.json'),
      (value) => {
        value.beats[2].objectives[0].doneWhen = {
          all: [
            value.beats[2].objectives[0].doneWhen,
            { questStatus: 'legendary.landorus', status: 'complete' },
          ],
        };
      },
    );
    const result = runCli('validate', ['--content-dir', contentDir]);
    expect(result.status).toBe(1);
    expectIssuePrefix(
      JSON.parse(result.stdout),
      'QST-GATE',
      'quests/legendary.kyurem.json',
    );
  });
});
