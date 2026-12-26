import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_REGISTRY,
  HANDLER_IMPLEMENTATIONS,
  createBattle,
  resolveTurn,
  transcriptMessages,
  type BattleChoice,
  type BattleContent,
  type BattleEvent,
  type BattleHandlerImplementation,
  type AbilityRecord,
  type ItemRecord,
  type MoveRecord,
  type BattleState,
} from '@pokeworld/core';
import {
  REAL_BALLS,
  STANDARD_ABILITIES,
  STANDARD_FORMS,
  STANDARD_MOVES,
  STANDARD_SPECIES,
  buildBattleContent,
  constantRng,
  makeAbility,
  makeItem,
  makeMon,
  makeMove,
  sequenceRng,
  singleBattle,
  throwingRng,
  type MonSpec,
} from './support/battle-fixtures';

function eventOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }> | undefined {
  return events.find(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

function active(state: BattleState, side: 'player' | 'opponent') {
  const sideState = side === 'player' ? state.player : state.opponent;
  return sideState.party[sideState.activeIndex]!;
}

function contentWith(options: {
  moves?: readonly MoveRecord[];
  abilities?: readonly AbilityRecord[];
  items?: readonly ItemRecord[];
  mon?: MonSpec;
  handlers?: readonly BattleHandlerImplementation[];
}): BattleContent {
  const mon = options.mon === undefined ? null : makeMon(options.mon);
  return buildBattleContent({
    moves: [...STANDARD_MOVES, ...(options.moves ?? [])],
    abilities: [...STANDARD_ABILITIES, ...(options.abilities ?? [])],
    items: [...REAL_BALLS, ...(options.items ?? [])],
    species: [
      ...STANDARD_SPECIES,
      ...(mon === null ? [] : [mon.species]),
    ],
    forms: [...STANDARD_FORMS, ...(mon === null ? [] : mon.forms)],
    handlers: options.handlers ?? [],
  });
}

describe('handler dispatch and deterministic reporting', () => {
  it('has a runtime hook implementation for every handler the coverage gate counts', () => {
    for (const entry of HANDLER_IMPLEMENTATIONS) {
      const implementation = BATTLE_HANDLER_REGISTRY.get(
        entry.kind,
        entry.handlerId,
      );
      const key = `${entry.kind}:${entry.handlerId}`;
      expect(implementation, key).toBeDefined();
      // A declaration or existence-list entry alone is not an implementation:
      // the handler must supply at least one runtime behavior.
      expect(
        Object.keys(implementation?.hooks ?? {}).length > 0 ||
          implementation?.ballModifier !== undefined,
        `${key} has no runtime behavior`,
      ).toBe(true);
    }
  });

  it('runs a bespoke move handler through move-effect and lets it deal damage', () => {
    let calls = 0;
    const handler: BattleHandlerImplementation = {
      kind: 'move',
      handlerId: 'test-bespoke',
      hooks: {
        'move-effect': (context) => {
          calls += 1;
          context.dealMoveDamage();
          context.message('Handler ran!');
        },
      },
    };
    const content = contentWith({
      moves: [
        makeMove({
          id: 'test-bespoke',
          effect: { kind: 'bespoke', handlerId: 'test-bespoke' },
        }),
      ],
      handlers: [handler],
    });
    const state = createBattle(
      singleBattle({ playerMoves: ['test-bespoke'] }),
      content,
      constantRng(1),
    ).state;
    const result = resolveTurn(
      state,
      { player: move('test-bespoke'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(calls).toBe(1);
    expect(eventOf(result.events, 'damage')?.amount).toBe(28);
    expect(eventOf(result.events, 'message')?.message).toBe('Handler ran!');
    expect(result.diagnostics).toEqual([]);
  });

  it('reports a missing handler deterministically and fails the move', () => {
    const content = contentWith({
      moves: [
        makeMove({
          id: 'test-missing-handler',
          effect: { kind: 'bespoke', handlerId: 'missing-handler-id' },
        }),
      ],
    });
    const state = createBattle(
      singleBattle({ playerMoves: ['test-missing-handler'] }),
      content,
      constantRng(1),
    ).state;
    const first = resolveTurn(
      state,
      { player: move('test-missing-handler'), opponent: pass },
      content,
      throwingRng(),
    );
    const second = resolveTurn(
      state,
      { player: move('test-missing-handler'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(first.diagnostics).toEqual([
      expect.objectContaining({
        code: 'BATTLE-HANDLER-MISSING',
        handlerKind: 'move',
        handlerId: 'missing-handler-id',
        hook: 'move-start',
      }),
    ]);
    expect(first.diagnostics).toEqual(second.diagnostics);
    expect(JSON.stringify(first.events)).toBe(JSON.stringify(second.events));
    expect(eventOf(first.events, 'move-failed')?.message).toBe(
      'But it failed!',
    );
    expect(eventOf(first.events, 'damage')).toBeUndefined();
  });

  it('reports a declared but unimplemented handler with its own code', () => {
    const content = contentWith({
      moves: [
        makeMove({
          id: 'test-trick',
          category: 'status',
          basePower: null,
          effect: { kind: 'bespoke', handlerId: 'trick-room' },
        }),
      ],
    });
    const state = createBattle(
      singleBattle({ playerMoves: ['test-trick'] }),
      content,
      constantRng(1),
    ).state;
    const result = resolveTurn(
      state,
      { player: move('test-trick'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: 'BATTLE-HANDLER-UNIMPLEMENTED',
        handlerKind: 'move',
        handlerId: 'trick-room',
      }),
    ]);
  });

  it('reports a missing ability and a missing item without crashing', () => {
    const abilityContent = contentWith({
      abilities: [makeAbility('levitate', 'Levitate', 'levitate')],
      mon: {
        id: 'test-levitate-mon',
        types: ['normal'],
        abilityId: 'levitate',
      },
      handlers: [],
    });
    const created = createBattle(
      singleBattle({
        playerSpecies: 'test-levitate-mon',
        playerExtra: { abilityId: 'levitate' },
      }),
      abilityContent,
      constantRng(1),
    );
    expect(created.diagnostics).toContainEqual(
      expect.objectContaining({
        code: 'BATTLE-HANDLER-UNIMPLEMENTED',
        handlerKind: 'ability',
        handlerId: 'levitate',
      }),
    );

    const item = makeItem({
      id: 'leftovers',
      name: 'Leftovers',
      holdable: true,
      consumable: false,
      behavior: { kind: 'handler', handlerId: 'leftovers' },
    });
    const itemContent = contentWith({
      items: [item],
      handlers: [],
    });
    const itemState = createBattle(
      singleBattle({ playerExtra: { heldItemId: 'leftovers' } }),
      itemContent,
      constantRng(1),
    ).state;
    const turn = resolveTurn(
      itemState,
      { player: pass, opponent: pass },
      itemContent,
      throwingRng(),
    );
    expect(turn.diagnostics).toContainEqual(
      expect.objectContaining({
        code: 'BATTLE-HANDLER-UNIMPLEMENTED',
        handlerKind: 'item',
        handlerId: 'leftovers',
      }),
    );
  });
});

describe('ability and item hooks', () => {
  it('dispatches switch-in and modify-damage hooks for an ability', () => {
    const ability: BattleHandlerImplementation = {
      kind: 'ability',
      handlerId: 'test-ability',
      hooks: {
        'switch-in': (context) => {
          context.activateAbility(context.side, 'Test Ability activated!');
        },
        'modify-damage': (context, event) => {
          if (event.side === context.side) {
            event.damage.finalMultiplier *= 2;
          }
        },
      },
    };
    const content = contentWith({
      abilities: [makeAbility('test-ability', 'Test Ability', 'test-ability')],
      mon: {
        id: 'test-ability-mon',
        types: ['normal'],
        abilityId: 'test-ability',
      },
      handlers: [ability],
    });
    const created = createBattle(
      singleBattle({
        playerSpecies: 'test-ability-mon',
        playerExtra: { abilityId: 'test-ability' },
        playerMoves: ['test-tackle'],
      }),
      content,
      constantRng(1),
    );
    expect(eventOf(created.events, 'ability-activated')?.message).toBe(
      'Test Ability activated!',
    );
    const result = resolveTurn(
      created.state,
      { player: move('test-tackle'), opponent: pass },
      content,
      sequenceRng([1, 15]),
    );
    expect(eventOf(result.events, 'damage')?.amount).toBe(56);
  });

  it('dispatches check-status to the target ability', () => {
    const blocker: BattleHandlerImplementation = {
      kind: 'ability',
      handlerId: 'test-blocker',
      hooks: {
        'check-status': (_context, event) => {
          event.blocked = true;
        },
      },
    };
    const content = contentWith({
      abilities: [makeAbility('test-blocker', 'Test Blocker', 'test-blocker')],
      mon: {
        id: 'test-blocker-mon',
        types: ['normal'],
        abilityId: 'test-blocker',
      },
      handlers: [blocker],
    });
    const state = createBattle(
      singleBattle({
        opponentSpecies: 'test-blocker-mon',
        opponentExtra: { abilityId: 'test-blocker' },
        playerMoves: ['test-will-o-wisp'],
      }),
      content,
      constantRng(1),
    ).state;
    const result = resolveTurn(
      state,
      { player: move('test-will-o-wisp'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(result.state, 'opponent').status).toBeNull();
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
  });

  it('dispatches item turn-end healing and activation', () => {
    const leftovers: BattleHandlerImplementation = {
      kind: 'item',
      handlerId: 'leftovers',
      hooks: {
        'turn-end': (context) => {
          const target = context.active(context.side);
          context.activateItem(
            context.side,
            `${context.name(target)} restored a little HP!`,
          );
          context.applyHeal(
            context.side,
            Math.max(1, Math.floor(target.maxHp / 16)),
            { source: 'item' },
          );
        },
      },
    };
    const content = contentWith({
      items: [
        makeItem({
          id: 'leftovers',
          name: 'Leftovers',
          holdable: true,
          consumable: false,
          behavior: { kind: 'handler', handlerId: 'leftovers' },
        }),
      ],
      handlers: [leftovers],
    });
    const state = createBattle(
      singleBattle({
        playerHp: 100,
        playerExtra: { heldItemId: 'leftovers' },
      }),
      content,
      constantRng(1),
    ).state;
    const result = resolveTurn(
      state,
      { player: pass, opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(result.state, 'player').hp).toBe(110);
    expect(eventOf(result.events, 'heal')?.source).toBe('item');
    expect(eventOf(result.events, 'item-activated')?.message).toBe(
      'Test Normal restored a little HP!',
    );
  });

  it('dispatches before-damage and can prevent a faint while consuming the item', () => {
    const sash: BattleHandlerImplementation = {
      kind: 'item',
      handlerId: 'test-sash',
      hooks: {
        'before-damage': (context, event) => {
          if (event.amount >= event.remainingHp) {
            event.preventFaint = true;
            context.activateItem(context.side, 'The Test Sash saved the Pokémon!');
            context.consumeHeldItem(context.side);
          }
        },
      },
    };
    const content = contentWith({
      items: [
        makeItem({
          id: 'test-sash',
          name: 'Test Sash',
          holdable: true,
          consumable: true,
          behavior: { kind: 'handler', handlerId: 'test-sash' },
        }),
      ],
      handlers: [sash],
    });
    const state = createBattle(
      singleBattle({
        playerHp: 10,
        playerExtra: { heldItemId: 'test-sash' },
      }),
      content,
      constantRng(1),
    ).state;
    const result = resolveTurn(
      state,
      { player: pass, opponent: move('test-tackle') },
      content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'player').hp).toBe(1);
    expect(active(result.state, 'player').heldItemId).toBeNull();
    expect(eventOf(result.events, 'item-consumed')?.itemId).toBe('test-sash');
    expect(eventOf(result.events, 'item-activated')?.message).toBe(
      'The Test Sash saved the Pokémon!',
    );
    expect(result.state.outcome).toBeNull();
  });

  it('dispatches bag item use and has no item effect when the handler is missing', () => {
    const potionHandler: BattleHandlerImplementation = {
      kind: 'item',
      handlerId: 'potion',
      hooks: {
        'use-item': (context, event) => {
          context.applyHeal(context.side, 20, {
            source: 'item',
            ...(event.targetPartyIndex === undefined
              ? {}
              : { partyIndex: event.targetPartyIndex }),
          });
          context.message('Potion used!');
        },
      },
    };
    const potion = makeItem({ id: 'potion', name: 'Potion', consumable: true });
    const content = contentWith({ items: [potion], handlers: [potionHandler] });
    const state = createBattle(
      singleBattle({ playerHp: 50, playerMoves: ['test-tackle'] }),
      content,
      constantRng(1),
    ).state;
    const result = resolveTurn(
      state,
      { player: { type: 'item', itemId: 'potion', targetPartyIndex: 0 }, opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(result.state, 'player').hp).toBe(70);
    expect(eventOf(result.events, 'bag-item-used')?.message).toBe(
      'Test Normal used the Potion!',
    );
    expect(transcriptMessages(result.events)).toContain('Potion used!');

    const missingContent = contentWith({ items: [potion], handlers: [] });
    const missingState = createBattle(
      singleBattle({ playerHp: 50, playerMoves: ['test-tackle'] }),
      missingContent,
      constantRng(1),
    ).state;
    const missing = resolveTurn(
      missingState,
      { player: { type: 'item', itemId: 'potion', targetPartyIndex: 0 }, opponent: pass },
      missingContent,
      throwingRng(),
    );
    expect(active(missing.state, 'player').hp).toBe(50);
    expect(missing.diagnostics).toContainEqual(
      expect.objectContaining({
        code: 'BATTLE-HANDLER-UNIMPLEMENTED',
        handlerKind: 'item',
        handlerId: 'potion',
        hook: 'use-item',
      }),
    );
    expect(transcriptMessages(missing.events)).toContain('But it failed!');
  });
});

describe('persistent move effects, forms, and ball handler hooks', () => {
  it('dispatches volatile-turn-end handlers registered by a move', () => {
    const seed: BattleHandlerImplementation = {
      kind: 'move',
      handlerId: 'test-seed',
      hooks: {
        'move-effect': (context, event) => {
          context.setVolatile(event.targetSide, {
            id: 'test-seed',
            handlerId: 'test-seed',
            sourceSide: context.side,
          });
          context.message('Seeded!');
        },
        'volatile-turn-end': (context) => {
          context.applyDamage(context.side, 10, { source: 'other' });
          context.message('Seed drains!');
        },
      },
    };
    const content = contentWith({
      moves: [
        makeMove({
          id: 'test-seed',
          category: 'status',
          basePower: null,
          effect: { kind: 'bespoke', handlerId: 'test-seed' },
        }),
      ],
      handlers: [seed],
    });
    const state = createBattle(
      singleBattle({ playerMoves: ['test-seed'] }),
      content,
      constantRng(1),
    ).state;
    const result = resolveTurn(
      state,
      { player: move('test-seed'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(transcriptMessages(result.events)).toContain('Seeded!');
    expect(transcriptMessages(result.events)).toContain('Seed drains!');
    expect(active(result.state, 'opponent').hp).toBe(165);
    expect(active(result.state, 'opponent').volatiles).toEqual([
      expect.objectContaining({ id: 'test-seed', handlerId: 'test-seed' }),
    ]);
  });

  it('prevents grounded confusion under Misty Terrain', () => {
    const confuse: BattleHandlerImplementation = {
      kind: 'move',
      handlerId: 'test-confuse',
      hooks: {
        'move-effect': (context, event) => {
          const applied = context.setVolatile(event.targetSide, {
            id: 'confusion',
            turnsRemaining: 2,
          });
          context.message(
            applied ? 'Confused!' : 'Blocked by terrain!',
          );
        },
      },
    };
    const content = contentWith({
      moves: [
        makeMove({
          id: 'test-confuse',
          category: 'status',
          basePower: null,
          effect: { kind: 'bespoke', handlerId: 'test-confuse' },
        }),
      ],
      handlers: [confuse],
    });
    const state = createBattle(
      singleBattle({
        playerMoves: ['test-misty-terrain', 'test-confuse'],
      }),
      content,
      constantRng(1),
    ).state;
    let result = resolveTurn(
      state,
      { player: move('test-misty-terrain'), opponent: pass },
      content,
      throwingRng(),
    );
    result = resolveTurn(
      result.state,
      { player: move('test-confuse'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(result.state, 'opponent').volatiles).toEqual([]);
    expect(transcriptMessages(result.events)).toContain('Blocked by terrain!');
  });

  it('copies a dance move through move-observed and useMove without spending PP', () => {
    const dancer: BattleHandlerImplementation = {
      kind: 'ability',
      handlerId: 'test-dancer',
      hooks: {
        'move-observed': (context, event) => {
          if (!event.move.flags.includes('dance')) return;
          context.message(
            `${context.name(context.active(context.side))} is dancing!`,
          );
          context.useMove(event.move.id);
        },
      },
    };
    const content = contentWith({
      abilities: [makeAbility('test-dancer', 'Test Dancer', 'test-dancer')],
      mon: {
        id: 'test-dancer-mon',
        types: ['normal'],
        abilityId: 'test-dancer',
      },
      moves: [makeMove({ id: 'test-dance', basePower: 40, flags: ['dance'] })],
      handlers: [dancer],
    });
    const state = createBattle(
      singleBattle({
        playerSpecies: 'test-dancer-mon',
        playerExtra: { abilityId: 'test-dancer' },
        playerMoves: ['test-tackle'],
        opponentMoves: ['test-dance'],
      }),
      content,
      constantRng(1),
    ).state;
    const result = resolveTurn(
      state,
      { player: pass, opponent: move('test-dance') },
      content,
      sequenceRng([1, 15, 1, 15]),
    );
    expect(
      result.events
        .filter(
          (
            event,
          ): event is Extract<BattleEvent, { kind: 'move-used' }> =>
            event.kind === 'move-used',
        )
        .map((event) => event.side),
    ).toEqual(['opponent', 'player']);
    expect(
      result.events.filter((event) => event.kind === 'damage'),
    ).toHaveLength(2);
    expect(transcriptMessages(result.events)).toContain(
      'Test Dancer Mon is dancing!',
    );
    expect(active(result.state, 'player').moves[0]!.pp).toBe(20);
  });

  it('allows a run check ability to guarantee escape', () => {
    const runner: BattleHandlerImplementation = {
      kind: 'ability',
      handlerId: 'test-runner',
      hooks: {
        'check-run': (context, event) => {
          event.success = true;
          context.message('Run Away!');
        },
      },
    };
    const content = contentWith({
      abilities: [makeAbility('test-runner', 'Test Runner', 'test-runner')],
      mon: {
        id: 'test-runner-mon',
        types: ['normal'],
        abilityId: 'test-runner',
      },
      handlers: [runner],
    });
    const state = createBattle(
      singleBattle({
        playerSpecies: 'test-runner-mon',
        playerExtra: { abilityId: 'test-runner' },
        opponentSpecies: 'test-fast',
      }),
      content,
      constantRng(1),
    ).state;
    const result = resolveTurn(
      state,
      { player: { type: 'run' }, opponent: pass },
      content,
      throwingRng(),
    );
    expect(result.outcome?.kind).toBe('fled');
    expect(transcriptMessages(result.events)).toContain('Run Away!');
    expect(transcriptMessages(result.events)).toContain('Got away safely!');
  });

  it('blocks a volatile through a check-volatile ability', () => {
    const confuseMove: BattleHandlerImplementation = {
      kind: 'move',
      handlerId: 'test-confuse',
      hooks: {
        'move-effect': (context, event) => {
          const applied = context.setVolatile(event.targetSide, {
            id: 'confusion',
            turnsRemaining: 2,
          });
          context.message(
            applied ? 'Confused!' : 'Blocked by ability!',
          );
        },
      },
    };
    const ownTempo: BattleHandlerImplementation = {
      kind: 'ability',
      handlerId: 'test-own-tempo',
      hooks: {
        'check-volatile': (_context, event) => {
          if (event.volatile.id === 'confusion') event.blocked = true;
        },
      },
    };
    const content = contentWith({
      abilities: [
        makeAbility('test-own-tempo', 'Test Own Tempo', 'test-own-tempo'),
      ],
      mon: {
        id: 'test-own-tempo-mon',
        types: ['normal'],
        abilityId: 'test-own-tempo',
      },
      moves: [
        makeMove({
          id: 'test-confuse',
          category: 'status',
          basePower: null,
          effect: { kind: 'bespoke', handlerId: 'test-confuse' },
        }),
      ],
      handlers: [confuseMove, ownTempo],
    });
    const state = createBattle(
      singleBattle({
        playerSpecies: 'test-own-tempo-mon',
        playerExtra: { abilityId: 'test-own-tempo' },
        playerMoves: ['test-tackle'],
        opponentMoves: ['test-confuse'],
      }),
      content,
      constantRng(1),
    ).state;
    const result = resolveTurn(
      state,
      { player: pass, opponent: move('test-confuse') },
      content,
      throwingRng(),
    );
    expect(active(result.state, 'player').volatiles).toEqual([]);
    expect(transcriptMessages(result.events)).toContain(
      'Blocked by ability!',
    );
  });

  it('dispatches after-item-consumed to the holder ability', () => {
    const cheek: BattleHandlerImplementation = {
      kind: 'ability',
      handlerId: 'test-cheek',
      hooks: {
        'after-item-consumed': (context) => {
          context.applyHeal(context.side, 10, { source: 'ability' });
          context.message('Cheek Pouch!');
        },
      },
    };
    const berry: BattleHandlerImplementation = {
      kind: 'item',
      handlerId: 'test-berry',
      hooks: {
        'turn-end': (context) => {
          context.consumeHeldItem(context.side);
        },
      },
    };
    const content = contentWith({
      abilities: [makeAbility('test-cheek', 'Test Cheek', 'test-cheek')],
      mon: {
        id: 'test-cheek-mon',
        types: ['normal'],
        abilityId: 'test-cheek',
      },
      items: [
        makeItem({
          id: 'test-berry',
          name: 'Test Berry',
          holdable: true,
          consumable: true,
          behavior: { kind: 'handler', handlerId: 'test-berry' },
        }),
      ],
      handlers: [cheek, berry],
    });
    const state = createBattle(
      singleBattle({
        playerSpecies: 'test-cheek-mon',
        playerHp: 100,
        playerExtra: {
          abilityId: 'test-cheek',
          heldItemId: 'test-berry',
        },
      }),
      content,
      constantRng(1),
    ).state;
    const result = resolveTurn(
      state,
      { player: pass, opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(result.state, 'player').heldItemId).toBeNull();
    expect(active(result.state, 'player').hp).toBe(110);
    expect(eventOf(result.events, 'item-consumed')?.itemId).toBe('test-berry');
    expect(transcriptMessages(result.events)).toContain('Cheek Pouch!');
  });

  it('supports reachable in-battle form changes and rejects unreachable ones', () => {
    const formChange: BattleHandlerImplementation = {
      kind: 'move',
      handlerId: 'test-form',
      hooks: {
        'move-effect': (context) => {
          const target =
            context.currentMove?.move.id === 'test-form-change'
              ? 'test-former-blade'
              : 'test-normal';
          const changed = context.changeForm(context.side, target);
          context.message(changed ? `Changed to ${target}!` : 'Not reachable!');
        },
      },
    };
    const content = contentWith({
      moves: [
        makeMove({
          id: 'test-form-change',
          category: 'status',
          target: 'self',
          basePower: null,
          accuracy: null,
          effect: { kind: 'bespoke', handlerId: 'test-form' },
        }),
        makeMove({
          id: 'test-bad-form',
          category: 'status',
          target: 'self',
          basePower: null,
          accuracy: null,
          effect: { kind: 'bespoke', handlerId: 'test-form' },
        }),
      ],
      handlers: [formChange],
    });
    const state = createBattle(
      singleBattle({
        playerSpecies: 'test-former',
        playerMoves: ['test-form-change'],
      }),
      content,
      constantRng(1),
    ).state;
    const changed = resolveTurn(
      state,
      { player: move('test-form-change'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(changed.state, 'player').formKey).toBe('test-former-blade');
    expect(active(changed.state, 'player').types).toEqual(['steel', 'ghost']);
    expect(active(changed.state, 'player').stats.atk).toBe(220);
    expect(eventOf(changed.events, 'form-changed')?.message).toBe(
      'Test Former changed into Test Former Blade!',
    );

    const badState = createBattle(
      singleBattle({
        playerSpecies: 'test-former',
        playerMoves: ['test-bad-form'],
      }),
      content,
      constantRng(1),
    ).state;
    const rejected = resolveTurn(
      badState,
      { player: move('test-bad-form'), opponent: pass },
      content,
      throwingRng(),
    );
    expect(active(rejected.state, 'player').formKey).toBe('test-former');
    expect(eventOf(rejected.events, 'form-changed')).toBeUndefined();
    expect(transcriptMessages(rejected.events)).toContain('Not reachable!');
  });

  it('dispatches ball-throw and ball-catch hooks for the ball handler', () => {
    const beast: BattleHandlerImplementation = {
      kind: 'item',
      handlerId: 'beast-ball',
      hooks: {
        'ball-throw': (context, event) => {
          const species = context.content.species[event.target.speciesId];
          const name = context.name(event.target);
          context.message(
            species?.isUltraBeast === true
              ? `The Beast Ball resonates with ${name}!`
              : `The Beast Ball seems to have little effect on ${name}...`,
          );
        },
        'ball-catch': (context) => {
          context.message('Ball catch hook!');
        },
        'ball-fail': (context) => {
          context.message('Ball fail hook!');
        },
      },
    };
    const content = contentWith({ handlers: [beast] });
    const ultraBeast = createBattle(
      singleBattle({ opponentSpecies: 'test-ub' }),
      content,
      constantRng(1),
    ).state;
    const caught = resolveTurn(
      ultraBeast,
      { player: { type: 'catch', ballId: 'beast-ball' }, opponent: pass },
      content,
      sequenceRng([0, 0, 0]),
    );
    expect(caught.outcome?.kind).toBe('captured');
    expect(transcriptMessages(caught.events)).toContain(
      'The Beast Ball resonates with Test Ub!',
    );
    expect(transcriptMessages(caught.events)).toContain('Ball catch hook!');

    const normal = createBattle(
      singleBattle({ opponentSpecies: 'test-normal' }),
      content,
      constantRng(1),
    ).state;
    const failed = resolveTurn(
      normal,
      { player: { type: 'catch', ballId: 'beast-ball' }, opponent: pass },
      content,
      sequenceRng([65535]),
    );
    expect(failed.outcome).toBeNull();
    expect(transcriptMessages(failed.events)).toContain(
      'The Beast Ball seems to have little effect on Test Normal...',
    );
    expect(transcriptMessages(failed.events)).toContain('Ball fail hook!');
  });

  it('reports an unimplemented ball handler deterministically', () => {
    const content = contentWith({ handlers: [] });
    const state = createBattle(
      singleBattle({ opponentSpecies: 'test-normal' }),
      content,
      constantRng(1),
    ).state;
    const result = resolveTurn(
      state,
      { player: { type: 'catch', ballId: 'poke-ball' }, opponent: pass },
      content,
      sequenceRng([65535]),
    );
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        code: 'BATTLE-HANDLER-UNIMPLEMENTED',
        handlerKind: 'item',
        handlerId: 'poke-ball',
        hook: 'ball-throw',
      }),
    );
  });
});
