import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BATTLE_EVENT_FEEDBACK,
  BATTLE_EVENT_KINDS,
  applyAction,
  createBattle,
  eventFeedback,
  resolveTurn,
  seededPrng,
  serializeTranscript,
  transcriptMessages,
  type BattleEvent,
  type BattleState,
} from '@pokeworld/core';
import {
  buildBattleContent,
  constantRng,
  sequenceRng,
  singleBattle,
} from './support/battle-fixtures';
import { GOLDEN_SCENARIOS } from './support/battle-golden-scenarios';

const fixturePath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'battle',
  'golden-transcripts.json',
);

function runSeededBattle(seed: number): {
  events: BattleEvent[];
  state: BattleState;
} {
  const content = buildBattleContent();
  const rng = seededPrng(seed);
  const battle = createBattle(
    singleBattle({
      playerMoves: ['test-tackle'],
      opponentMoves: ['test-tackle', 'test-quick'],
    }),
    content,
    rng,
  );
  const events: BattleEvent[] = [...battle.events];
  let state = battle.state;
  for (let turn = 0; turn < 2; turn += 1) {
    const result = applyAction(
      state,
      { type: 'move', moveId: 'test-tackle' },
      content,
      rng,
    );
    events.push(...result.events);
    state = result.state;
  }
  return { events, state };
}

describe('seeded determinism', () => {
  it('produces identical events and final state from the same seed, state, and actions', () => {
    const first = runSeededBattle(2024);
    const second = runSeededBattle(2024);
    expect(serializeTranscript(first.events)).toBe(
      serializeTranscript(second.events),
    );
    expect(JSON.stringify(first.state)).toBe(JSON.stringify(second.state));

    const different = runSeededBattle(2025);
    expect(serializeTranscript(different.events)).not.toBe(
      serializeTranscript(first.events),
    );
  });

  it('is deterministic for explicit two-sided choices at the turn seam', () => {
    const content = buildBattleContent();
    const state = createBattle(
      singleBattle({}),
      content,
      constantRng(1),
    ).state;
    const run = () =>
      resolveTurn(
        state,
        { player: { type: 'move', moveId: 'test-tackle' }, opponent: { type: 'none' } },
        content,
        sequenceRng([1, 15]),
      );
    expect(serializeTranscript(run().events)).toBe(
      serializeTranscript(run().events),
    );
  });
});

describe('golden transcripts', () => {
  const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as Record<
    string,
    BattleEvent[]
  >;

  it('has one checked-in transcript for every scenario', () => {
    expect(Object.keys(fixture).sort()).toEqual(
      GOLDEN_SCENARIOS.map((scenario) => scenario.id).sort(),
    );
  });

  it('reproduces every golden transcript byte-for-byte', () => {
    for (const scenario of GOLDEN_SCENARIOS) {
      const run = scenario.run();
      expect(
        serializeTranscript(run.events),
        `scenario ${scenario.id}`,
      ).toBe(serializeTranscript(fixture[scenario.id]!));
    }
  });

  it('covers every critical scenario with the accepted feedback vocabulary', () => {
    const expectedKinds: Readonly<Record<string, readonly string[]>> = {
      'damage-and-crit': ['move-used', 'critical-hit', 'damage'],
      'priority-and-trick-room': ['move-used', 'message', 'damage'],
      'status-and-weather': [
        'status-applied',
        'weather-set',
        'damage',
      ],
      'hazards-and-screens': ['screen-set', 'hazard-set', 'damage'],
      'abilities-and-items': [
        'ability-activated',
        'item-activated',
        'heal',
      ],
      'ai-choice': ['move-used', 'damage'],
      'catch-shakes': ['ball-thrown', 'catch-shakes', 'catch-failed'],
      'catch-critical-capture': [
        'catch-critical',
        'catch-shakes',
        'catch-succeeded',
      ],
      'unique-retreat': ['faint', 'unique-retreat'],
      'unique-capture': [
        'ball-thrown',
        'catch-succeeded',
        'pokedex-registered',
      ],
    };
    for (const scenario of GOLDEN_SCENARIOS) {
      const kinds = scenario.run().events.map((event) => event.kind);
      expect(kinds, scenario.id).toEqual(
        expect.arrayContaining([...expectedKinds[scenario.id]!]),
      );
    }
  });

  it('maps every event kind to at least one feedback channel', () => {
    expect(Object.keys(BATTLE_EVENT_FEEDBACK).sort()).toEqual(
      [...BATTLE_EVENT_KINDS].sort(),
    );
    for (const kind of BATTLE_EVENT_KINDS) {
      expect(
        BATTLE_EVENT_FEEDBACK[kind].channels.length,
        kind,
      ).toBeGreaterThan(0);
    }
    for (const scenario of GOLDEN_SCENARIOS) {
      for (const event of scenario.run().events) {
        expect(eventFeedback(event).channels.length).toBeGreaterThan(0);
      }
    }
  });

  it('contains the accepted critical messages and Trick Room setup line', () => {
    expect(
      transcriptMessages(
        fixture['priority-and-trick-room'] ?? [],
      ),
    ).toContain('The dimensions were twisted!');
    expect(
      transcriptMessages(fixture['damage-and-crit'] ?? []),
    ).toContain('A critical hit!');
    expect(
      transcriptMessages(fixture['unique-retreat'] ?? []),
    ).toContain(
      "Test Frail's presence fades... it will be there when you return.",
    );
  });
});
