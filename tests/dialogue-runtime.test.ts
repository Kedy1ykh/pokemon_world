import { describe, expect, it } from 'vitest';
import {
  activeDialogueStatement,
  advanceDialogueCursor,
  evaluateQuestCondition,
  isDialogueComplete,
  selectDialogueVariant,
  startDialogueCursor,
  type ConditionFacts,
  type DialogueScript,
  type Statement,
} from '@pokeworld/core';
import {
  createDefaultDeviceSettings,
  normalizeDeviceSettings,
} from '@pokeworld/application';

function script(): DialogueScript {
  return {
    id: 'variant-script',
    variants: [
      {
        id: 'request',
        condition: { flag: 'world.request-open' },
        statements: [{ kind: 'line', speakerId: 'archivist', text: 'The request is open.' }],
      },
      {
        id: 'complete',
        condition: { all: [{ flag: 'world.request-open' }, { flag: 'world.request-done' }] },
        statements: [{ kind: 'line', speakerId: 'archivist', text: 'The request is done.' }],
      },
      {
        statements: [{ kind: 'line', speakerId: 'archivist', text: 'Nothing to report yet.' }],
      },
    ],
  };
}

describe('dialogue variant selection', () => {
  it('selects the first matching variant and falls back to the unconditional default', () => {
    const selected = selectDialogueVariant(script(), (condition) =>
      evaluateQuestCondition(condition, { flags: new Set(['world.request-open']) }),
    );
    expect(selected.variantIndex).toBe(0);
    expect(selected.variant.id).toBe('request');

    const complete = selectDialogueVariant(script(), (condition) =>
      evaluateQuestCondition(condition, {
        flags: new Set(['world.request-open', 'world.request-done']),
      }),
    );
    // Ordered selection: the first match wins even when a later one also matches.
    expect(complete.variantIndex).toBe(0);

    const fallback = selectDialogueVariant(script(), (condition) =>
      evaluateQuestCondition(condition, { flags: new Set() }),
    );
    expect(fallback.variantIndex).toBe(2);
    expect(fallback.variant.condition).toBeUndefined();
  });

  it('reads flags, quest status, items, money, dex, ownership, badges, and location', () => {
    const facts: ConditionFacts = {
      flags: new Set(['world.a']),
      quests: {
        'side.example': {
          status: 'active',
          beatId: 'return-crates',
        },
      },
      items: { potion: 5, 'poke-ball': 10 },
      money: 3000,
      dex: { pidgey: { seen: true, caught: false } },
      owned: new Set(['pidgey', 'eevee/eevee']),
      fieldAbilities: new Set(['bike-dash']),
      badges: 1,
      earnedBadges: new Set(['hearthplain-badge']),
      completionMarks: new Set(['champion']),
      zone: 'hearthplain',
      subArea: { zoneId: 'hearthplain', subAreaId: 'starter-town' },
      timePhase: 'day',
      weather: 'clear',
    };
    expect(evaluateQuestCondition({ flag: 'world.a' }, facts)).toBe(true);
    expect(evaluateQuestCondition({ flag: 'world.b' }, facts)).toBe(false);
    expect(
      evaluateQuestCondition(
        { questStatus: 'side.example', status: 'active', beatId: 'return-crates' },
        facts,
      ),
    ).toBe(true);
    expect(
      evaluateQuestCondition(
        { questStatus: 'side.example', status: 'active', beatId: 'recover' },
        facts,
      ),
    ).toBe(false);
    expect(
      evaluateQuestCondition({ itemAtLeast: { itemId: 'potion', count: 5 } }, facts),
    ).toBe(true);
    expect(
      evaluateQuestCondition({ itemAtLeast: { itemId: 'potion', count: 6 } }, facts),
    ).toBe(false);
    expect(evaluateQuestCondition({ moneyAtLeast: 3000 }, facts)).toBe(true);
    expect(evaluateQuestCondition({ dex: { speciesId: 'pidgey', state: 'seen' } }, facts)).toBe(true);
    expect(evaluateQuestCondition({ dex: { speciesId: 'pidgey', state: 'caught' } }, facts)).toBe(false);
    expect(evaluateQuestCondition({ owned: { speciesId: 'pidgey' } }, facts)).toBe(true);
    expect(
      evaluateQuestCondition({ owned: { speciesId: 'eevee', formKey: 'eevee' } }, facts),
    ).toBe(true);
    expect(evaluateQuestCondition({ fieldAbility: 'bike-dash' }, facts)).toBe(true);
    expect(evaluateQuestCondition({ badgeAtLeast: 1 }, facts)).toBe(true);
    expect(evaluateQuestCondition({ badgeAtLeast: 2 }, facts)).toBe(false);
    expect(evaluateQuestCondition({ badge: 'hearthplain-badge' }, facts)).toBe(true);
    expect(evaluateQuestCondition({ badge: 'glimmerwood-badge' }, facts)).toBe(false);
    expect(evaluateQuestCondition({ completionMark: 'champion' }, facts)).toBe(true);
    expect(evaluateQuestCondition({ zone: 'hearthplain' }, facts)).toBe(true);
    expect(
      evaluateQuestCondition(
        { subArea: { zoneId: 'hearthplain', subAreaId: 'starter-town' } },
        facts,
      ),
    ).toBe(true);
    expect(evaluateQuestCondition({ timePhase: 'day' }, facts)).toBe(true);
    expect(evaluateQuestCondition({ weather: 'rain' }, facts)).toBe(false);
    expect(
      evaluateQuestCondition({ countAtLeast: { flags: ['world.a', 'world.b'], n: 1 } }, facts),
    ).toBe(true);
    expect(
      evaluateQuestCondition({ countAtLeast: { flags: ['world.a', 'world.b'], n: 2 } }, facts),
    ).toBe(false);
  });

  it('treats missing facts as false rather than permissive defaults', () => {
    expect(evaluateQuestCondition({ flag: 'world.a' }, {})).toBe(false);
    expect(evaluateQuestCondition({ moneyAtLeast: 1 }, {})).toBe(false);
    expect(evaluateQuestCondition({ badge: 'hearthplain-badge' }, {})).toBe(false);
    expect(evaluateQuestCondition({ uniqueSlot: { speciesId: 'diancie', state: 'unacquired' } }, {})).toBe(true);
    expect(evaluateQuestCondition({ uniqueSlot: { speciesId: 'diancie', state: 'acquired' } }, {})).toBe(false);
    expect(evaluateQuestCondition({ any: [] }, {})).toBe(false);
    expect(evaluateQuestCondition({ all: [] }, {})).toBe(true);
  });
});

describe('dialogue statement cursor', () => {
  it('skips stage statements, collects their actions, and reaches the end', () => {
    const statements: Statement[] = [
      {
        kind: 'stage' as const,
        actions: [{ cameraPan: 'left' }, { wait: 0 }],
      },
      {
        kind: 'line' as const,
        speakerId: 'archivist',
        text: 'One line.',
      },
      { kind: 'stage' as const, actions: [{ move: { actor: 'archivist', to: 'counter' } }] },
      {
        kind: 'prompt' as const,
        prompt: 'Take the kit?',
        options: [{ label: 'Take it', effects: [] }],
      },
    ];

    const start = startDialogueCursor(0, statements);
    expect(start.cursor.index).toBe(1);
    expect(start.stageActions).toHaveLength(2);
    expect(activeDialogueStatement(start.cursor)).toMatchObject({
      kind: 'line',
      text: 'One line.',
    });

    const prompt = advanceDialogueCursor(start.cursor);
    expect(prompt.cursor.index).toBe(3);
    expect(prompt.stageActions).toEqual([
      { move: { actor: 'archivist', to: 'counter' } },
    ]);
    expect(activeDialogueStatement(prompt.cursor)?.kind).toBe('prompt');

    const done = advanceDialogueCursor(prompt.cursor);
    expect(isDialogueComplete(done.cursor)).toBe(true);
    expect(activeDialogueStatement(done.cursor)).toBeNull();
    expect(done.stageActions).toEqual([]);
  });
});

describe('dialogue device settings', () => {
  it('defaults text speed to normal, auto-advance to off, and reduced motion to off', () => {
    const defaults = createDefaultDeviceSettings();
    expect(defaults.dialogue).toEqual({
      textSpeed: 'normal',
      autoAdvance: 'off',
    });
    expect(defaults.accessibility.reducedMotion).toBe(false);
    expect(normalizeDeviceSettings(defaults)).toEqual(defaults);

    const legacy = normalizeDeviceSettings({
      schemaVersion: 1,
      audio: { music: 0.7, sfx: 0.8, cries: 0.7, muted: false },
    });
    expect(legacy.dialogue).toEqual(defaults.dialogue);
    expect(legacy.accessibility).toEqual(defaults.accessibility);

    const chosen = normalizeDeviceSettings({
      ...defaults,
      dialogue: { textSpeed: 'fast', autoAdvance: 'normal' },
      accessibility: { ...defaults.accessibility, reducedMotion: true },
    });
    expect(chosen.dialogue).toEqual({
      textSpeed: 'fast',
      autoAdvance: 'normal',
    });
    expect(chosen.accessibility.reducedMotion).toBe(true);
  });
});
