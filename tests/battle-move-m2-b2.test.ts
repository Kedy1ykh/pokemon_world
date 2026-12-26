import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_IMPLEMENTATIONS,
  applyAction,
  createBattle,
  moveRecordSchema,
  resolveTurn,
  type AbilityRecord,
  type BattleChoice,
  type BattleContent,
  type BattleEvent,
  type BattleState,
  type FormRuntimeRecord,
  type ItemRecord,
  type MoveRecord,
  type SpeciesRecord,
} from '@pokeworld/core';
import {
  STANDARD_ABILITIES,
  STANDARD_FORMS,
  STANDARD_MOVES,
  STANDARD_SPECIES,
  buildBattleContent,
  constantRng,
  makeAbility,
  makeBattleInit,
  makeCombatant,
  makeItem,
  makeMon,
  makeMove,
  makeSide,
  sequenceRng,
  singleBattle,
} from './support/battle-fixtures';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const canonicalMoves = JSON.parse(
  readFileSync(
    path.join(repoRoot, 'content/pokemon/canonical/moves.json'),
    'utf8',
  ),
) as { records: Record<string, unknown> };
const CANONICAL_MOVES: readonly MoveRecord[] = Object.values(
  canonicalMoves.records,
).map((raw) => moveRecordSchema.parse(raw));

const ABILITY_RECORDS: readonly AbilityRecord[] = [
  makeAbility('comatose', 'Comatose'),
];

function weightMon(
  id: string,
  weightKg: number,
): { species: SpeciesRecord; forms: FormRuntimeRecord[] } {
  const mon = makeMon({ id, types: ['normal'] });
  mon.forms[0]!.weightKg = weightKg;
  return mon;
}

const CUSTOM_MONS: readonly {
  species: SpeciesRecord;
  forms: FormRuntimeRecord[];
}[] = [
  makeMon({
    id: 'test-comatose',
    types: ['water'],
    abilityId: 'comatose',
  }),
  makeMon({
    id: 'test-hp-even',
    types: ['normal'],
    baseStats: { hp: 101 },
  }),
  makeMon({ id: 'test-tank', types: ['normal'], baseStats: { hp: 400 } }),
  makeMon({
    id: 'test-tank-water',
    types: ['water'],
    baseStats: { hp: 400 },
  }),
  makeMon({
    id: 'hoopa',
    types: ['psychic', 'ghost'],
    battleForms: [
      { key: 'hoopa-unbound', types: ['psychic', 'dark'] },
    ],
  }),
  weightMon('test-weight-50', 50),
  weightMon('test-weight-100', 100),
  weightMon('test-weight-300', 300),
  weightMon('test-weight-400', 400),
  weightMon('test-weight-500', 500),
];

const TEST_ITEMS: readonly ItemRecord[] = [
  makeItem({
    id: 'test-berry',
    name: 'Test Berry',
    holdable: true,
    consumable: true,
  }),
  makeItem({
    id: 'test-gem',
    name: 'Test Gem',
    holdable: true,
    consumable: true,
  }),
  makeItem({
    id: 'test-cube',
    name: 'Test Cube',
    holdable: true,
    consumable: true,
  }),
];

const physicalMove = (id: string, type: MoveRecord['type'], basePower: number) =>
  makeMove({ id, type, category: 'physical', basePower });
const specialMove = (id: string, type: MoveRecord['type'], basePower: number) =>
  makeMove({ id, type, category: 'special', basePower });

const CUSTOM_MOVES: readonly MoveRecord[] = [
  physicalMove('test-steel-100', 'steel', 100),
  physicalMove('test-steel-50', 'steel', 50),
  physicalMove('test-steel-80', 'steel', 80),
  physicalMove('test-steel-120', 'steel', 120),
  physicalMove('test-steel-40', 'steel', 40),
  physicalMove('test-fire-120-phys', 'fire', 120),
  physicalMove('test-fire-100-phys', 'fire', 100),
  physicalMove('test-fire-40-phys', 'fire', 40),
  specialMove('test-ghost-65', 'ghost', 65),
  specialMove('test-ghost-130', 'ghost', 130),
  specialMove('test-ghost-60', 'ghost', 60),
  specialMove('test-ghost-120', 'ghost', 120),
  specialMove('test-water-80', 'water', 80),
  makeMove({
    id: 'test-drag',
    category: 'status',
    target: 'normal',
    basePower: null,
    accuracy: 100,
    effect: { kind: 'forced-switch', direction: 'target' },
  }),
];

const CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...CANONICAL_MOVES, ...CUSTOM_MOVES],
  abilities: [...STANDARD_ABILITIES, ...ABILITY_RECORDS],
  items: TEST_ITEMS,
  species: [...STANDARD_SPECIES, ...CUSTOM_MONS.map((mon) => mon.species)],
  forms: [...STANDARD_FORMS, ...CUSTOM_MONS.flatMap((mon) => mon.forms)],
  handlers: BATTLE_HANDLER_IMPLEMENTATIONS,
});

type Side = 'player' | 'opponent';

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

function start(init: ReturnType<typeof singleBattle>): BattleState {
  return createBattle(init, CONTENT, constantRng(1)).state;
}

type TurnResult = ReturnType<typeof resolveTurn>;

function attack(
  state: BattleState,
  player: BattleChoice | string,
  opponent: BattleChoice | string = pass,
  rng = constantRng(1),
): TurnResult {
  return resolveTurn(
    state,
    {
      player: typeof player === 'string' ? move(player) : player,
      opponent: typeof opponent === 'string' ? move(opponent) : opponent,
    },
    CONTENT,
    rng,
  );
}

function active(state: BattleState, side: Side) {
  const sideState = state[side];
  return sideState.party[sideState.activeIndex]!;
}

function eventsOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }>[] {
  return events.filter(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

function eventOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }> | undefined {
  return events.find(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

function damageEvents(
  result: TurnResult,
  options: { side?: Side; moveId?: string; source?: string } = {},
) {
  return eventsOf(result.events, 'damage').filter(
    (event) =>
      (options.side === undefined || event.side === options.side) &&
      (options.moveId === undefined || event.moveId === options.moveId) &&
      (options.source === undefined || event.source === options.source),
  );
}

function messages(result: TurnResult): string[] {
  return eventsOf(result.events, 'message').map((event) => event.message);
}

describe('M2 move batch b2 — secondary effects and stat control', () => {
  it('Headlong Rush lowers the user Defense and Sp. Def after hitting', () => {
    const state = start(
      singleBattle({
        playerMoves: ['headlong-rush'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const result = attack(state, 'headlong-rush', 'test-swords-dance');
    expect(damageEvents(result, { moveId: 'headlong-rush' }).length).toBeGreaterThan(0);
    const user = active(result.state, 'player');
    expect(user.statStages.def).toBe(-1);
    expect(user.statStages.spd).toBe(-1);
  });

  it('Headlong Rush does not drop stats when it misses', () => {
    const state = start(
      singleBattle({
        playerMoves: ['headlong-rush'],
        playerExtra: { statStages: { accuracy: -6 } },
        opponentExtra: { statStages: { evasion: 6 } },
      }),
    );
    const result = attack(state, 'headlong-rush', pass, sequenceRng([99]));
    expect(eventOf(result.events, 'move-missed')).toBeDefined();
    const user = active(result.state, 'player');
    expect(user.statStages.def).toBe(0);
    expect(user.statStages.spd).toBe(0);
  });

  it('Ice Hammer lowers the user Speed after hitting', () => {
    const state = start(
      singleBattle({
        playerMoves: ['ice-hammer'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const result = attack(state, 'ice-hammer', 'test-swords-dance');
    expect(damageEvents(result, { moveId: 'ice-hammer' }).length).toBeGreaterThan(0);
    expect(active(result.state, 'player').statStages.spe).toBe(-1);
  });

  it('Haze clears every stat stage on both active Pokémon', () => {
    const state = start(
      singleBattle({
        playerMoves: ['haze'],
        playerExtra: { statStages: { atk: 2, def: -1, evasion: 1 } },
        opponentExtra: { statStages: { spa: -2, spe: 3, accuracy: -1 } },
      }),
    );
    const result = attack(state, 'haze');
    expect(active(result.state, 'player').statStages).toEqual({
      atk: 0,
      def: 0,
      spa: 0,
      spd: 0,
      spe: 0,
      accuracy: 0,
      evasion: 0,
    });
    expect(active(result.state, 'opponent').statStages).toEqual({
      atk: 0,
      def: 0,
      spa: 0,
      spd: 0,
      spe: 0,
      accuracy: 0,
      evasion: 0,
    });
  });

  it('Heart Swap exchanges all stat stages and leaves crit stage alone', () => {
    const state = start(
      singleBattle({
        playerMoves: ['heart-swap'],
        playerExtra: {
          statStages: { atk: 2, def: -1, accuracy: 1 },
          critStage: 1,
        },
        opponentExtra: {
          statStages: { atk: -2, spa: 3, evasion: -1 },
          critStage: 2,
        },
      }),
    );
    const result = attack(state, 'heart-swap');
    const user = active(result.state, 'player');
    const target = active(result.state, 'opponent');
    expect(user.statStages).toEqual({
      atk: -2,
      def: 0,
      spa: 3,
      spd: 0,
      spe: 0,
      accuracy: 0,
      evasion: -1,
    });
    expect(target.statStages).toEqual({
      atk: 2,
      def: -1,
      spa: 0,
      spd: 0,
      spe: 0,
      accuracy: 1,
      evasion: 0,
    });
    expect(user.critStage).toBe(1);
    expect(target.critStage).toBe(2);
  });

  it('Hyperspace Hole breaks Detect and still damages the target', () => {
    const state = start(
      singleBattle({
        playerMoves: ['hyperspace-hole'],
        opponentMoves: ['detect'],
        opponentSpecies: 'test-tank',
      }),
    );
    const result = attack(state, 'hyperspace-hole', 'detect');
    expect(
      damageEvents(result, { moveId: 'hyperspace-hole' }).length,
    ).toBeGreaterThan(0);
    expect(messages(result)).toContain('It broke through the protection!');
    expect(
      active(result.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'protect',
      ),
    ).toBe(false);
  });

  it('Hyperspace Fury fails for a Pokémon that is not Hoopa Unbound', () => {
    const state = start(
      singleBattle({ playerMoves: ['hyperspace-fury'] }),
    );
    const result = attack(state, 'hyperspace-fury');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(damageEvents(result, { moveId: 'hyperspace-fury' })).toHaveLength(0);
  });

  it('Hyperspace Fury works for Hoopa Unbound and lowers its Defense', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'hoopa',
        playerExtra: { formKey: 'hoopa-unbound' },
        playerMoves: ['hyperspace-fury'],
      }),
    );
    const result = attack(state, 'hyperspace-fury');
    expect(
      damageEvents(result, { moveId: 'hyperspace-fury' }).length,
    ).toBeGreaterThan(0);
    expect(active(result.state, 'player').statStages.def).toBe(-1);
  });

  it('High Jump Kick deals damage without crash damage when it hits', () => {
    const state = start(
      singleBattle({
        playerMoves: ['high-jump-kick'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const before = active(state, 'player').hp;
    const result = attack(state, 'high-jump-kick', 'test-swords-dance');
    expect(
      damageEvents(result, { moveId: 'high-jump-kick' }).length,
    ).toBeGreaterThan(0);
    expect(active(result.state, 'player').hp).toBe(before);
  });

  it('High Jump Kick crashes the user for half its max HP when it misses', () => {
    const state = start(
      singleBattle({
        playerMoves: ['high-jump-kick'],
        playerHp: 175,
      }),
    );
    const maxHp = active(state, 'player').maxHp;
    const result = attack(state, 'high-jump-kick', pass, sequenceRng([99]));
    expect(eventOf(result.events, 'move-missed')).toBeDefined();
    expect(active(result.state, 'player').hp).toBe(maxHp - Math.floor(maxHp / 2));
    expect(
      damageEvents(result, { side: 'player', moveId: 'high-jump-kick' })[0]
        ?.source,
    ).toBe('other');
  });

  it('High Jump Kick crashes the user when the target is immune', () => {
    const state = start(
      singleBattle({
        playerMoves: ['high-jump-kick'],
        opponentSpecies: 'test-ghost',
      }),
    );
    const maxHp = active(state, 'player').maxHp;
    const result = attack(state, 'high-jump-kick');
    expect(eventOf(result.events, 'move-immune')).toBeDefined();
    expect(active(result.state, 'player').hp).toBe(maxHp - Math.floor(maxHp / 2));
  });

  it.each(['guillotine', 'horn-drill'] as const)(
    '%s knocks out a lower-level target and reports the max-HP damage',
    (moveId) => {
      const state = start(
        singleBattle({
          playerLevel: 100,
          opponentLevel: 50,
          playerMoves: [moveId],
        }),
      );
      const result = attack(state, moveId, pass, sequenceRng([25]));
      expect(eventOf(result.events, 'move-missed')).toBeUndefined();
      expect(active(result.state, 'opponent').fainted).toBe(true);
      expect(damageEvents(result, { moveId })[0]?.amount).toBe(
        active(result.state, 'opponent').maxHp,
      );
    },
  );

  it.each(['guillotine', 'horn-drill'] as const)(
    '%s fails against a higher-level target',
    (moveId) => {
      const state = start(
        singleBattle({
          playerLevel: 50,
          opponentLevel: 100,
          playerMoves: [moveId],
        }),
      );
      const result = attack(state, moveId);
      expect(eventOf(result.events, 'move-failed')).toBeDefined();
      expect(active(result.state, 'opponent').hp).toBe(
        active(result.state, 'opponent').maxHp,
      );
    },
  );

  it('Guillotine ignores accuracy and evasion stages', () => {
    const state = start(
      singleBattle({
        playerLevel: 100,
        opponentLevel: 50,
        playerMoves: ['guillotine'],
        playerExtra: { statStages: { accuracy: -6 } },
        opponentExtra: { statStages: { evasion: 6 } },
      }),
    );
    const result = attack(state, 'guillotine', pass, sequenceRng([79]));
    expect(eventOf(result.events, 'move-missed')).toBeUndefined();
    expect(active(result.state, 'opponent').fainted).toBe(true);
  });

  it('Guillotine keeps its level-based accuracy while Gravity is active', () => {
    const gravityTurn = attack(
      start(
        singleBattle({
          playerLevel: 100,
          opponentLevel: 50,
          playerMoves: ['gravity', 'guillotine'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'gravity',
      'test-swords-dance',
    );
    const missed = attack(
      gravityTurn.state,
      'guillotine',
      'test-swords-dance',
      sequenceRng([85]),
    );
    expect(eventOf(missed.events, 'move-missed')).toBeDefined();
    const hit = attack(
      missed.state,
      'guillotine',
      'test-swords-dance',
      sequenceRng([79]),
    );
    expect(eventOf(hit.events, 'move-missed')).toBeUndefined();
    expect(active(hit.state, 'opponent').fainted).toBe(true);
  });

  it.each(['hydro-cannon', 'hyper-beam'] as const)(
    '%s forces a recharge turn without spending another move PP',
    (moveId) => {
      const state = start(
        singleBattle({
          playerMoves: [moveId, 'test-tackle'],
          opponentSpecies: 'test-tank',
        }),
      );
      const first = attack(state, moveId);
      expect(damageEvents(first, { moveId }).length).toBeGreaterThan(0);
      expect(
        active(first.state, 'player').volatiles.some(
          (volatile) => volatile.id === 'mustrecharge',
        ),
      ).toBe(true);

      const recharge = attack(first.state, 'test-tackle');
      expect(eventOf(recharge.events, 'move-blocked')?.reason).toBe('recharge');
      expect(
        damageEvents(recharge, { moveId: 'test-tackle' }),
      ).toHaveLength(0);
      const tackle = active(recharge.state, 'player').moves.find(
        (slot) => slot.moveId === 'test-tackle',
      );
      expect(tackle?.pp).toBe(tackle?.maxPp);

      const next = attack(recharge.state, 'test-tackle');
      expect(
        damageEvents(next, { moveId: 'test-tackle' }).length,
      ).toBeGreaterThan(0);
    },
  );

  it('Ice Spinner clears any active terrain after it hits', () => {
    const gr = attack(
      start(
        singleBattle({
          playerMoves: ['test-grassy-terrain', 'ice-spinner'],
          opponentSpecies: 'test-tank',
        }),
      ),
      'test-grassy-terrain',
    );
    expect(gr.state.field.terrain?.kind).toBe('grassy');
    const result = attack(gr.state, 'ice-spinner');
    expect(damageEvents(result, { moveId: 'ice-spinner' }).length).toBeGreaterThan(0);
    expect(result.state.field.terrain).toBeNull();
    expect(eventOf(result.events, 'terrain-end')).toBeDefined();
  });

  it('Incinerate burns away a held Berry', () => {
    const state = start(
      singleBattle({
        playerMoves: ['incinerate'],
        opponentSpecies: 'test-tank',
        opponentExtra: { heldItemId: 'test-berry' },
      }),
    );
    const result = attack(state, 'incinerate');
    expect(active(result.state, 'opponent').heldItemId).toBeNull();
    expect(eventOf(result.events, 'item-consumed')?.itemId).toBe('test-berry');
  });

  it('Incinerate burns away a held Gem', () => {
    const state = start(
      singleBattle({
        playerMoves: ['incinerate'],
        opponentSpecies: 'test-tank',
        opponentExtra: { heldItemId: 'test-gem' },
      }),
    );
    const result = attack(state, 'incinerate');
    expect(active(result.state, 'opponent').heldItemId).toBeNull();
    expect(eventOf(result.events, 'item-consumed')?.itemId).toBe('test-gem');
  });

  it('Incinerate leaves a non-Berry, non-Gem item alone', () => {
    const state = start(
      singleBattle({
        playerMoves: ['incinerate'],
        opponentSpecies: 'test-tank',
        opponentExtra: { heldItemId: 'test-cube' },
      }),
    );
    const result = attack(state, 'incinerate');
    expect(active(result.state, 'opponent').heldItemId).toBe('test-cube');
  });

  it('Hard Press lowers its base power as the target loses HP', () => {
    const full = attack(
      start(
        singleBattle({
          playerMoves: ['hard-press'],
          opponentSpecies: 'test-hp-even',
        }),
      ),
      'hard-press',
    );
    const fullBaseline = attack(
      start(
        singleBattle({
          playerMoves: ['test-steel-100'],
          opponentSpecies: 'test-hp-even',
        }),
      ),
      'test-steel-100',
    );
    expect(damageEvents(full, { moveId: 'hard-press' })[0]?.amount).toBe(
      damageEvents(fullBaseline, { moveId: 'test-steel-100' })[0]?.amount,
    );

    const halfState = start(
      singleBattle({
        playerMoves: ['hard-press'],
        opponentSpecies: 'test-hp-even',
      }),
    );
    const halfTarget = active(halfState, 'opponent');
    halfTarget.hp = Math.floor(halfTarget.maxHp / 2);
    const half = attack(halfState, 'hard-press');
    const halfBaselineState = start(
      singleBattle({
        playerMoves: ['test-steel-50'],
        opponentSpecies: 'test-hp-even',
      }),
    );
    const halfBaselineTarget = active(halfBaselineState, 'opponent');
    halfBaselineTarget.hp = Math.floor(halfBaselineTarget.maxHp / 2);
    const halfBaseline = attack(halfBaselineState, 'test-steel-50');
    expect(damageEvents(half, { moveId: 'hard-press' })[0]?.amount).toBe(
      damageEvents(halfBaseline, { moveId: 'test-steel-50' })[0]?.amount,
    );
  });

  it('Hex doubles its power against a statused target', () => {
    const statused = attack(
      start(
        singleBattle({
          playerMoves: ['hex'],
          opponentSpecies: 'test-water',
          opponentExtra: { status: 'par' },
        }),
      ),
      'hex',
    );
    const baseline130 = attack(
      start(
        singleBattle({
          playerMoves: ['test-ghost-130'],
          opponentSpecies: 'test-water',
          opponentExtra: { status: 'par' },
        }),
      ),
      'test-ghost-130',
    );
    expect(
      damageEvents(statused, { moveId: 'hex' })[0]?.amount,
    ).toBeGreaterThan(0);
    expect(damageEvents(statused, { moveId: 'hex' })[0]?.amount).toBe(
      damageEvents(baseline130, { moveId: 'test-ghost-130' })[0]?.amount,
    );

    const healthy = attack(
      start(
        singleBattle({
          playerMoves: ['hex'],
          opponentSpecies: 'test-water',
        }),
      ),
      'hex',
    );
    const baseline65 = attack(
      start(
        singleBattle({
          playerMoves: ['test-ghost-65'],
          opponentSpecies: 'test-water',
        }),
      ),
      'test-ghost-65',
    );
    expect(
      damageEvents(healthy, { moveId: 'hex' })[0]?.amount,
    ).toBeGreaterThan(0);
    expect(damageEvents(healthy, { moveId: 'hex' })[0]?.amount).toBe(
      damageEvents(baseline65, { moveId: 'test-ghost-65' })[0]?.amount,
    );
  });

  it('Hex doubles against a Comatose target with no status condition', () => {
    const comatose = attack(
      start(
        singleBattle({
          playerMoves: ['hex'],
          opponentSpecies: 'test-comatose',
          opponentExtra: { abilityId: 'comatose' },
        }),
      ),
      'hex',
    );
    const baseline130 = attack(
      start(
        singleBattle({
          playerMoves: ['test-ghost-130'],
          opponentSpecies: 'test-comatose',
          opponentExtra: { abilityId: 'comatose' },
        }),
      ),
      'test-ghost-130',
    );
    expect(
      damageEvents(comatose, { moveId: 'hex' })[0]?.amount,
    ).toBeGreaterThan(0);
    expect(damageEvents(comatose, { moveId: 'hex' })[0]?.amount).toBe(
      damageEvents(baseline130, { moveId: 'test-ghost-130' })[0]?.amount,
    );
  });

  it('Infernal Parade doubles its power against a statused target', () => {
    const statused = attack(
      start(
        singleBattle({
          playerMoves: ['infernal-parade'],
          opponentSpecies: 'test-water',
          opponentExtra: { status: 'par' },
        }),
      ),
      'infernal-parade',
    );
    const baseline120 = attack(
      start(
        singleBattle({
          playerMoves: ['test-ghost-120'],
          opponentSpecies: 'test-water',
          opponentExtra: { status: 'par' },
        }),
      ),
      'test-ghost-120',
    );
    expect(
      damageEvents(statused, { moveId: 'infernal-parade' })[0]?.amount,
    ).toBeGreaterThan(0);
    expect(damageEvents(statused, { moveId: 'infernal-parade' })[0]?.amount).toBe(
      damageEvents(baseline120, { moveId: 'test-ghost-120' })[0]?.amount,
    );

    const healthy = attack(
      start(
        singleBattle({
          playerMoves: ['infernal-parade'],
          opponentSpecies: 'test-water',
        }),
      ),
      'infernal-parade',
    );
    const baseline60 = attack(
      start(
        singleBattle({
          playerMoves: ['test-ghost-60'],
          opponentSpecies: 'test-water',
        }),
      ),
      'test-ghost-60',
    );
    expect(
      damageEvents(healthy, { moveId: 'infernal-parade' })[0]?.amount,
    ).toBeGreaterThan(0);
    expect(damageEvents(healthy, { moveId: 'infernal-parade' })[0]?.amount).toBe(
      damageEvents(baseline60, { moveId: 'test-ghost-60' })[0]?.amount,
    );
  });

  it('Infernal Parade has a 30% chance to burn the target', () => {
    const state = start(
      singleBattle({
        playerMoves: ['infernal-parade'],
        opponentSpecies: 'test-tank-water',
      }),
    );
    const result = attack(state, 'infernal-parade');
    expect(active(result.state, 'opponent').status).toBe('brn');
  });

  it('Heat Crash scales with the user weight relative to the target', () => {
    const heavy = attack(
      start(
        singleBattle({
          playerSpecies: 'test-weight-500',
          opponentSpecies: 'test-weight-100',
          playerMoves: ['heat-crash'],
        }),
      ),
      'heat-crash',
    );
    const heavyBaseline = attack(
      start(
        singleBattle({
          playerSpecies: 'test-weight-500',
          opponentSpecies: 'test-weight-100',
          playerMoves: ['test-fire-120-phys'],
        }),
      ),
      'test-fire-120-phys',
    );
    expect(damageEvents(heavy, { moveId: 'heat-crash' })[0]?.amount).toBe(
      damageEvents(heavyBaseline, { moveId: 'test-fire-120-phys' })[0]?.amount,
    );

    const light = attack(
      start(
        singleBattle({
          playerSpecies: 'test-weight-50',
          opponentSpecies: 'test-weight-100',
          playerMoves: ['heat-crash'],
        }),
      ),
      'heat-crash',
    );
    const lightBaseline = attack(
      start(
        singleBattle({
          playerSpecies: 'test-weight-50',
          opponentSpecies: 'test-weight-100',
          playerMoves: ['test-fire-40-phys'],
        }),
      ),
      'test-fire-40-phys',
    );
    expect(damageEvents(light, { moveId: 'heat-crash' })[0]?.amount).toBe(
      damageEvents(lightBaseline, { moveId: 'test-fire-40-phys' })[0]?.amount,
    );
  });

  it('Heavy Slam scales with the user weight relative to the target', () => {
    const ratioFour = attack(
      start(
        singleBattle({
          playerSpecies: 'test-weight-400',
          opponentSpecies: 'test-weight-100',
          playerMoves: ['heavy-slam'],
        }),
      ),
      'heavy-slam',
    );
    const baseline100 = attack(
      start(
        singleBattle({
          playerSpecies: 'test-weight-400',
          opponentSpecies: 'test-weight-100',
          playerMoves: ['test-steel-100'],
        }),
      ),
      'test-steel-100',
    );
    expect(damageEvents(ratioFour, { moveId: 'heavy-slam' })[0]?.amount).toBe(
      damageEvents(baseline100, { moveId: 'test-steel-100' })[0]?.amount,
    );

    const ratioThree = attack(
      start(
        singleBattle({
          playerSpecies: 'test-weight-300',
          opponentSpecies: 'test-weight-100',
          playerMoves: ['heavy-slam'],
        }),
      ),
      'heavy-slam',
    );
    const baseline80 = attack(
      start(
        singleBattle({
          playerSpecies: 'test-weight-300',
          opponentSpecies: 'test-weight-100',
          playerMoves: ['test-steel-80'],
        }),
      ),
      'test-steel-80',
    );
    expect(damageEvents(ratioThree, { moveId: 'heavy-slam' })[0]?.amount).toBe(
      damageEvents(baseline80, { moveId: 'test-steel-80' })[0]?.amount,
    );
  });

  it('Hydro Steam is boosted by Sun and thaws a frozen target', () => {
    const sunTurn = attack(
      start(
        singleBattle({
          playerMoves: ['test-sunny-day', 'hydro-steam'],
          opponentSpecies: 'test-tank',
        }),
      ),
      'test-sunny-day',
    );
    const hydro = attack(sunTurn.state, 'hydro-steam');
    const rainTurn = attack(
      start(
        singleBattle({
          playerMoves: ['test-rain-dance', 'test-water-80'],
          opponentSpecies: 'test-tank',
        }),
      ),
      'test-rain-dance',
    );
    const baseline = attack(rainTurn.state, 'test-water-80');
    expect(damageEvents(hydro, { moveId: 'hydro-steam' })[0]?.amount).toBe(
      damageEvents(baseline, { moveId: 'test-water-80' })[0]?.amount,
    );

    const thaw = attack(
      start(
        singleBattle({
          playerMoves: ['hydro-steam'],
          opponentSpecies: 'test-tank',
          opponentExtra: { status: 'frz' },
        }),
      ),
      'hydro-steam',
    );
    expect(active(thaw.state, 'opponent').status).toBeNull();
  });

  it('Grudge drains all PP from the move that knocks out its user', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['grudge'],
        opponentMoves: ['test-tackle', 'test-swords-dance'],
        playerHp: 1,
      }),
    );
    const result = attack(state, 'grudge', 'test-tackle');
    const attacker = active(result.state, 'opponent');
    expect(attacker.moves.find((slot) => slot.moveId === 'test-tackle')?.pp).toBe(
      0,
    );
    expect(
      attacker.moves.find((slot) => slot.moveId === 'test-swords-dance')?.pp,
    ).toBe(20);
    expect(eventOf(result.events, 'faint')).toBeDefined();
  });

  it('Grudge is removed before the user next moves', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['grudge', 'test-tackle'],
        opponentMoves: ['test-swords-dance', 'test-tackle'],
        playerHp: 1,
      }),
    );
    const first = attack(state, 'grudge', 'test-swords-dance');
    expect(
      active(first.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'grudge',
      ),
    ).toBe(true);
    const second = attack(first.state, 'test-tackle', 'test-tackle');
    expect(
      active(second.state, 'opponent').moves.find(
        (slot) => slot.moveId === 'test-tackle',
      )?.pp,
    ).toBe(19);
  });

  it('Imprison blocks the opponent from using moves the user knows', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['imprison', 'test-tackle'],
        opponentMoves: ['test-tackle', 'test-growl'],
      }),
    );
    const hpBefore = active(state, 'player').hp;
    const result = attack(state, 'imprison', 'test-tackle');
    expect(eventOf(result.events, 'move-blocked')?.reason).toBe('imprison');
    expect(active(result.state, 'player').hp).toBe(hpBefore);
    expect(
      active(result.state, 'opponent').moves.find(
        (slot) => slot.moveId === 'test-tackle',
      )?.pp,
    ).toBe(20);
  });

  it('Imprison leaves moves the user does not know usable', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['imprison', 'test-tackle'],
        opponentMoves: ['test-growl', 'test-tackle'],
      }),
    );
    const first = attack(state, 'imprison', pass);
    const second = attack(first.state, pass, 'test-growl');
    expect(active(second.state, 'player').statStages.atk).toBe(-1);
    expect(
      active(second.state, 'opponent').moves.find(
        (slot) => slot.moveId === 'test-growl',
      )?.pp,
    ).toBe(19);
  });

  it('Instruct makes the target repeat its last move without spending PP', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['instruct', 'test-tackle'],
        opponentMoves: ['test-swords-dance', 'test-tackle'],
      }),
    );
    const first = attack(state, pass, 'test-swords-dance');
    expect(active(first.state, 'opponent').statStages.atk).toBe(2);
    const second = attack(first.state, 'instruct', pass);
    const target = active(second.state, 'opponent');
    expect(target.statStages.atk).toBe(4);
    expect(
      target.moves.find((slot) => slot.moveId === 'test-swords-dance')?.pp,
    ).toBe(19);
  });

  it('Instruct fails when the target has not moved yet', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['instruct'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const result = attack(state, 'instruct', pass);
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(active(result.state, 'opponent').statStages.atk).toBe(0);
  });

  it('Healing Wish faints the user and heals the replacement', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'healing-wish' }],
        }),
        makeCombatant({
          instanceId: 'player-2',
          speciesId: 'test-normal',
          currentHp: 40,
          status: 'brn',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    const state = createBattle(init, CONTENT, constantRng(1)).state;
    const result = resolveTurn(
      state,
      { player: move('healing-wish'), opponent: pass },
      CONTENT,
      constantRng(1),
    );
    expect(active(result.state, 'player').fainted).toBe(true);
    expect(result.state.phase).toBe('replacement');
    const resumed = applyAction(
      result.state,
      { type: 'switch', partyIndex: 1 },
      CONTENT,
      constantRng(1),
    );
    const incoming = active(resumed.state, 'player');
    expect(incoming.instanceId).toBe('player-2');
    expect(incoming.hp).toBe(incoming.maxHp);
    expect(incoming.status).toBeNull();
    expect(
      resumed.state.player.effects.some(
        (effect) => effect.id === 'healing-wish',
      ),
    ).toBe(false);
  });

  it('Healing Wish fails when there is no usable replacement', () => {
    const state = start(
      singleBattle({
        playerMoves: ['healing-wish'],
        opponentMoves: ['test-tackle'],
      }),
    );
    const result = attack(state, 'healing-wish', 'test-tackle');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(active(result.state, 'player').fainted).toBe(false);
    expect(
      result.state.player.effects.some(
        (effect) => effect.id === 'healing-wish',
      ),
    ).toBe(false);
  });

  it('Healing Wish waits for a replacement that needs healing', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'healing-wish' }],
        }),
        makeCombatant({
          instanceId: 'player-2',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
        makeCombatant({
          instanceId: 'player-3',
          speciesId: 'test-normal',
          currentHp: 30,
          status: 'brn',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    const state = createBattle(init, CONTENT, constantRng(1)).state;
    const faint = resolveTurn(
      state,
      { player: move('healing-wish'), opponent: pass },
      CONTENT,
      constantRng(1),
    );
    const switched = applyAction(
      faint.state,
      { type: 'switch', partyIndex: 1 },
      CONTENT,
      constantRng(1),
    );
    expect(
      switched.state.player.effects.some(
        (effect) => effect.id === 'healing-wish',
      ),
    ).toBe(true);
    const next = resolveTurn(
      switched.state,
      { player: { type: 'switch', partyIndex: 2 }, opponent: pass },
      CONTENT,
      constantRng(1),
    );
    const incoming = active(next.state, 'player');
    expect(incoming.instanceId).toBe('player-3');
    expect(incoming.hp).toBe(incoming.maxHp);
    expect(incoming.status).toBeNull();
    expect(
      next.state.player.effects.some(
        (effect) => effect.id === 'healing-wish',
      ),
    ).toBe(false);
  });

  it('Infestation traps the target and damages it every turn', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-fast',
          moves: [{ moveId: 'infestation' }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-tank',
          moves: [{ moveId: 'test-tackle' }],
        }),
        makeCombatant({
          instanceId: 'opponent-2',
          speciesId: 'test-tank',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    const state = createBattle(init, CONTENT, constantRng(1)).state;
    const result = resolveTurn(
      state,
      { player: move('infestation'), opponent: pass },
      CONTENT,
      constantRng(1),
    );
    const target = active(result.state, 'opponent');
    const trap = target.volatiles.find(
      (volatile) =>
        volatile.id === 'partially-trapped' &&
        volatile.handlerId === 'infestation',
    );
    expect(trap?.traps).toBe(true);
    expect(
      damageEvents(result, { moveId: 'infestation' })[0]?.amount,
    ).toBeGreaterThan(0);
    const residual = damageEvents(result, {
      side: 'opponent',
      source: 'other',
    });
    expect(residual[residual.length - 1]?.amount).toBe(
      Math.max(1, Math.floor(target.maxHp / 8)),
    );
    const attempt = resolveTurn(
      result.state,
      { player: pass, opponent: { type: 'switch', partyIndex: 1 } },
      CONTENT,
      constantRng(1),
    );
    expect(
      attempt.events.some(
        (event) =>
          event.kind === 'action-rejected' && event.reason === 'trapped',
      ),
    ).toBe(true);
  });

  it('Ingrain heals the user each turn', () => {
    const state = start(
      singleBattle({ playerMoves: ['ingrain'], playerHp: 50 }),
    );
    const maxHp = active(state, 'player').maxHp;
    const heal = Math.max(1, Math.floor(maxHp / 16));
    const first = attack(state, 'ingrain');
    expect(active(first.state, 'player').hp).toBe(50 + heal);
    expect(
      active(first.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'ingrain' && volatile.traps === true,
      ),
    ).toBe(true);
    const second = attack(first.state, pass);
    expect(active(second.state, 'player').hp).toBe(50 + 2 * heal);
  });

  it('Ingrain prevents voluntary switching', () => {
    const init = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'ingrain' }],
        }),
        makeCombatant({
          instanceId: 'player-2',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
    });
    const state = createBattle(init, CONTENT, constantRng(1)).state;
    const rooted = resolveTurn(
      state,
      { player: move('ingrain'), opponent: pass },
      CONTENT,
      constantRng(1),
    );
    const attempt = resolveTurn(
      rooted.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: pass },
      CONTENT,
      constantRng(1),
    );
    expect(
      attempt.events.some(
        (event) =>
          event.kind === 'action-rejected' && event.reason === 'trapped',
      ),
    ).toBe(true);
  });

  it('Ingrain prevents forced switching', () => {
    const dragInit = (rooted: boolean) =>
      makeBattleInit({
        player: makeSide([
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            moves: [{ moveId: rooted ? 'ingrain' : 'test-tackle' }],
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ]),
        opponent: makeSide([
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-drag' }],
          }),
        ]),
      });

    const control = resolveTurn(
      createBattle(dragInit(false), CONTENT, constantRng(1)).state,
      { player: pass, opponent: pass },
      CONTENT,
      constantRng(1),
    );
    const dragged = resolveTurn(
      control.state,
      { player: pass, opponent: move('test-drag') },
      CONTENT,
      constantRng(1),
    );
    expect(dragged.state.phase).toBe('replacement');
    expect(dragged.state.pendingReplacement?.reason).toBe('forced-switch');

    const rootedState = createBattle(
      dragInit(true),
      CONTENT,
      constantRng(1),
    ).state;
    const rooted = resolveTurn(
      rootedState,
      { player: move('ingrain'), opponent: pass },
      CONTENT,
      constantRng(1),
    );
    const blocked = resolveTurn(
      rooted.state,
      { player: pass, opponent: move('test-drag') },
      CONTENT,
      constantRng(1),
    );
    expect(blocked.state.phase).toBe('active');
    expect(blocked.state.player.activeIndex).toBe(0);
  });

  it('Ingrain grounds the user so Ground moves can hit it', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-flying',
        playerMoves: ['test-swords-dance', 'ingrain'],
        opponentMoves: ['test-earthquake'],
      }),
    );
    const airborne = attack(state, 'test-swords-dance', 'test-earthquake');
    expect(
      damageEvents(airborne, { moveId: 'test-earthquake' }),
    ).toHaveLength(0);
    const rooted = attack(airborne.state, 'ingrain', pass);
    const grounded = attack(rooted.state, pass, 'test-earthquake');
    expect(
      damageEvents(grounded, { moveId: 'test-earthquake' }).length,
    ).toBeGreaterThan(0);
  });
});
