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

const CUSTOM_MONS: readonly {
  species: SpeciesRecord;
  forms: FormRuntimeRecord[];
}[] = [
  makeMon({
    id: 'test-tank',
    types: ['normal'],
    baseStats: { hp: 400, atk: 100, def: 200, spa: 100, spd: 200, spe: 100 },
  }),
  makeMon({
    id: 'test-ghost-tank',
    types: ['ghost'],
    baseStats: { hp: 400, atk: 100, def: 200, spa: 100, spd: 200, spe: 100 },
  }),
  makeMon({ id: 'test-ogerpon-wellspring', types: ['grass'] }),
  makeMon({ id: 'test-ogerpon-hearthflame', types: ['grass'] }),
  makeMon({ id: 'test-ogerpon-cornerstone', types: ['grass'] }),
  makeMon({ id: 'test-long-reach', types: ['normal'], abilityId: 'long-reach' }),
];

const TEST_ITEMS: readonly ItemRecord[] = [
  makeItem({
    id: 'flame-plate',
    holdable: true,
    consumable: false,
  }),
  makeItem({
    id: 'leftovers',
    holdable: true,
    consumable: false,
    behavior: { kind: 'handler', handlerId: 'leftovers' },
  }),
];

const LONG_REACH = makeAbility('long-reach', 'Long Reach', 'long-reach');

const CUSTOM_MOVES: readonly MoveRecord[] = [
  makeMove({
    id: 'test-contact',
    basePower: 40,
    flags: ['contact', 'protect'],
  }),
  makeMove({
    id: 'test-no-contact',
    basePower: 40,
    flags: ['protect'],
  }),
  makeMove({ id: 'test-dark-75', type: 'dark', basePower: 75 }),
  makeMove({ id: 'test-dark-150', type: 'dark', basePower: 150 }),
  makeMove({ id: 'test-ghost-50', type: 'ghost', basePower: 50 }),
  makeMove({ id: 'test-ghost-150', type: 'ghost', basePower: 150 }),
  makeMove({ id: 'test-half-accuracy', basePower: 40, accuracy: 50 }),
  makeMove({
    id: 'test-reflectable-par',
    category: 'status',
    target: 'normal',
    basePower: null,
    accuracy: null,
    effect: { kind: 'status', condition: 'par' },
    flags: ['metronome', 'mirror', 'protect', 'reflectable'],
  }),
  makeMove({
    id: 'test-metronome-a',
    basePower: 40,
    flags: ['metronome'],
  }),
  makeMove({
    id: 'test-metronome-b',
    basePower: 60,
    flags: ['metronome'],
  }),
];

const CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...CANONICAL_MOVES, ...CUSTOM_MOVES],
  abilities: [...STANDARD_ABILITIES, LONG_REACH],
  items: TEST_ITEMS,
  species: [...STANDARD_SPECIES, ...CUSTOM_MONS.map((mon) => mon.species)],
  forms: [...STANDARD_FORMS, ...CUSTOM_MONS.flatMap((mon) => mon.forms)],
  handlers: BATTLE_HANDLER_IMPLEMENTATIONS,
});

const METRONOME_MOVE = CANONICAL_MOVES.find(
  (move) => move.id === 'metronome',
)!;
const METRONOME_CONTENT: BattleContent = buildBattleContent({
  moves: [
    ...STANDARD_MOVES,
    METRONOME_MOVE,
    ...CUSTOM_MOVES.filter(
      (move) =>
        move.id === 'test-metronome-a' || move.id === 'test-metronome-b',
    ),
  ],
  abilities: STANDARD_ABILITIES,
  items: TEST_ITEMS,
  species: STANDARD_SPECIES,
  forms: STANDARD_FORMS,
  handlers: BATTLE_HANDLER_IMPLEMENTATIONS,
});

type Side = 'player' | 'opponent';

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

const pass: BattleChoice = { type: 'none' };

function start(
  init: ReturnType<typeof singleBattle>,
  content: BattleContent = CONTENT,
): BattleState {
  return createBattle(init, content, constantRng(1)).state;
}

type TurnResult = ReturnType<typeof resolveTurn>;

function takeTurn(
  state: BattleState,
  content: BattleContent,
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
    content,
    rng,
  );
}

function attack(
  state: BattleState,
  player: BattleChoice | string,
  opponent: BattleChoice | string = pass,
  rng = constantRng(1),
): TurnResult {
  return takeTurn(state, CONTENT, player, opponent, rng);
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

function eventOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }> | undefined {
  return events.find(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

describe('M2 move batch b3 — remaining move handlers', () => {
  it('Ivy Cudgel changes type for the Ogerpon mask forms', () => {
    const wellspring = attack(
      start(
        singleBattle({
          playerSpecies: 'test-ogerpon-wellspring',
          opponentSpecies: 'test-fire',
          playerMoves: ['ivy-cudgel'],
        }),
      ),
      'ivy-cudgel',
    );
    expect(eventOf(wellspring.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );

    const hearthflame = attack(
      start(
        singleBattle({
          playerSpecies: 'test-ogerpon-hearthflame',
          opponentSpecies: 'test-grass',
          playerMoves: ['ivy-cudgel'],
        }),
      ),
      'ivy-cudgel',
    );
    expect(eventOf(hearthflame.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );

    const cornerstone = attack(
      start(
        singleBattle({
          playerSpecies: 'test-ogerpon-cornerstone',
          opponentSpecies: 'test-fire',
          playerMoves: ['ivy-cudgel'],
        }),
      ),
      'ivy-cudgel',
    );
    expect(eventOf(cornerstone.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );

    const base = attack(
      start(
        singleBattle({
          playerSpecies: 'test-normal',
          opponentSpecies: 'test-fire',
          playerMoves: ['ivy-cudgel'],
        }),
      ),
      'ivy-cudgel',
    );
    expect(eventOf(base.events, 'effectiveness')?.effectiveness).toBe(
      'not-very-effective',
    );
  });

  it('Jaw Lock traps both sides and prevents switching', () => {
    const state = createBattle(
      makeBattleInit({
        player: makeSide([
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'jaw-lock' }],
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
            moves: [{ moveId: 'test-swords-dance' }],
          }),
        ]),
      }),
      CONTENT,
      constantRng(1),
    ).state;
    const locked = attack(state, 'jaw-lock', 'test-swords-dance');
    expect(
      active(locked.state, 'player').volatiles.some(
        (volatile) =>
          volatile.id === 'trapped' && volatile.handlerId === 'jaw-lock',
      ),
    ).toBe(true);
    expect(
      active(locked.state, 'opponent').volatiles.some(
        (volatile) =>
          volatile.id === 'trapped' && volatile.handlerId === 'jaw-lock',
      ),
    ).toBe(true);

    const blocked = resolveTurn(
      locked.state,
      {
        player: { type: 'switch', partyIndex: 1 },
        opponent: move('test-swords-dance'),
      },
      CONTENT,
      constantRng(1),
    );
    expect(active(blocked.state, 'player').instanceId).toBe('player-1');
    expect(eventOf(blocked.events, 'action-rejected')).toBeDefined();
  });

  it('Jaw Lock does not trap when either side is a Ghost', () => {
    const ghostTarget = attack(
      start(
        singleBattle({
          opponentSpecies: 'test-ghost-tank',
          playerMoves: ['jaw-lock'],
        }),
      ),
      'jaw-lock',
    );
    expect(
      active(ghostTarget.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'trapped',
      ),
    ).toBe(false);
    expect(
      active(ghostTarget.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'trapped',
      ),
    ).toBe(false);
  });

  it('Judgment changes type with a held plate and ignores it under Magic Room', () => {
    const withPlate = attack(
      start(
        singleBattle({
          opponentSpecies: 'test-grass',
          playerMoves: ['judgment'],
          playerExtra: { heldItemId: 'flame-plate' },
        }),
      ),
      'judgment',
    );
    expect(eventOf(withPlate.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );

    const unplated = attack(
      start(
        singleBattle({
          opponentSpecies: 'test-ghost',
          playerMoves: ['judgment'],
        }),
      ),
      'judgment',
    );
    expect(eventOf(unplated.events, 'move-immune')).toBeDefined();

    const state = start(
      singleBattle({
        opponentSpecies: 'test-ghost',
        playerMoves: ['magic-room', 'judgment'],
        playerExtra: { heldItemId: 'flame-plate' },
      }),
    );
    const room = attack(state, 'magic-room');
    const ignored = attack(room.state, 'judgment');
    expect(eventOf(ignored.events, 'move-immune')).toBeDefined();
  });

  it.each(['jungle-healing', 'lunar-blessing'] as const)(
    '%s heals a quarter of max HP and cures status',
    (moveId) => {
      const state = start(
        singleBattle({
          playerHp: 10,
          playerMoves: [moveId],
          playerExtra: { status: 'brn' },
        }),
      );
      const before = active(state, 'player');
      const maxHp = before.maxHp;
      const result = attack(state, moveId);
      expect(active(result.state, 'player').status).toBeNull();
      expect(active(result.state, 'player').hp).toBe(
        Math.min(maxHp, 10 + Math.floor(maxHp / 4)),
      );

      const full = start(singleBattle({ playerMoves: [moveId] }));
      expect(
        eventOf(attack(full, moveId).events, 'move-failed'),
      ).toBeDefined();

      const statusOnly = start(
        singleBattle({
          playerMoves: [moveId],
          playerExtra: { status: 'par' },
        }),
      );
      // A paralysis roll of 50 lets the paralyzed user act.
      const cured = attack(statusOnly, moveId, pass, constantRng(50));
      expect(
        eventOf(cured.events, 'move-failed'),
      ).toBeUndefined();
      expect(active(cured.state, 'player').status).toBeNull();
    },
  );

  it('King’s Shield blocks attacks and lowers a contact attacker’s Attack', () => {
    const contact = attack(
      start(
        singleBattle({
          playerMoves: ['kings-shield'],
          opponentMoves: ['test-contact'],
        }),
      ),
      'kings-shield',
      'test-contact',
    );
    expect(damageEvents(contact, { side: 'player' })).toHaveLength(0);
    expect(active(contact.state, 'opponent').statStages.atk).toBe(-1);

    const nonContact = attack(
      start(
        singleBattle({
          playerMoves: ['kings-shield'],
          opponentMoves: ['test-no-contact'],
        }),
      ),
      'kings-shield',
      'test-no-contact',
    );
    expect(damageEvents(nonContact, { side: 'player' })).toHaveLength(0);
    expect(active(nonContact.state, 'opponent').statStages.atk).toBe(0);

    const longReach = attack(
      start(
        singleBattle({
          playerMoves: ['kings-shield'],
          opponentSpecies: 'test-long-reach',
          opponentMoves: ['test-contact'],
          opponentExtra: { abilityId: 'long-reach' },
        }),
      ),
      'kings-shield',
      'test-contact',
    );
    expect(damageEvents(longReach, { side: 'player' })).toHaveLength(0);
    expect(active(longReach.state, 'opponent').statStages.atk).toBe(0);
  });

  it('King’s Shield fails when used in succession', () => {
    const state = start(
      singleBattle({
        playerMoves: ['kings-shield'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const first = attack(state, 'kings-shield', 'test-swords-dance');
    expect(eventOf(first.events, 'move-failed')).toBeUndefined();
    const second = attack(
      first.state,
      'kings-shield',
      'test-swords-dance',
      constantRng(1),
    );
    expect(eventOf(second.events, 'move-failed')).toBeDefined();
  });

  it('Lash Out doubles its power when the user’s stats fell this turn', () => {
    const lowered = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['lash-out'],
          opponentMoves: ['test-growl'],
        }),
      ),
      'lash-out',
      'test-growl',
    );
    const loweredBaseline = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['test-dark-150'],
          opponentMoves: ['test-growl'],
        }),
      ),
      'test-dark-150',
      'test-growl',
    );
    expect(
      damageEvents(lowered, { side: 'opponent' })[0]?.amount,
    ).toBe(damageEvents(loweredBaseline, { side: 'opponent' })[0]?.amount);

    const normal = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['lash-out'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'lash-out',
      'test-swords-dance',
    );
    const normalBaseline = attack(
      start(
        singleBattle({
          playerSpecies: 'test-slow',
          opponentSpecies: 'test-fast',
          playerMoves: ['test-dark-75'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-dark-75',
      'test-swords-dance',
    );
    expect(
      damageEvents(normal, { side: 'opponent' })[0]?.amount,
    ).toBe(damageEvents(normalBaseline, { side: 'opponent' })[0]?.amount);
  });

  it('Last Respects gains power for each fainted ally', () => {
    const state = createBattle(
      makeBattleInit({
        player: makeSide(
          [
            makeCombatant({
              instanceId: 'player-1',
              speciesId: 'test-normal',
              currentHp: 0,
              moves: [{ moveId: 'test-tackle' }],
            }),
            makeCombatant({
              instanceId: 'player-2',
              speciesId: 'test-normal',
              currentHp: 0,
              moves: [{ moveId: 'test-tackle' }],
            }),
            makeCombatant({
              instanceId: 'player-3',
              speciesId: 'test-normal',
              moves: [{ moveId: 'last-respects' }],
            }),
          ],
          { activeIndex: 2 },
        ),
        opponent: makeSide([
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-tank',
            moves: [{ moveId: 'test-swords-dance' }],
          }),
        ]),
      }),
      CONTENT,
      constantRng(1),
    ).state;
    const scaled = attack(state, 'last-respects', 'test-swords-dance');
    const baseline = attack(
      start(
        singleBattle({
          opponentSpecies: 'test-tank',
          playerMoves: ['test-ghost-150'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-ghost-150',
      'test-swords-dance',
    );
    expect(
      damageEvents(scaled, { side: 'opponent' })[0]?.amount,
    ).toBe(damageEvents(baseline, { side: 'opponent' })[0]?.amount);

    const fresh = attack(
      start(
        singleBattle({
          opponentSpecies: 'test-tank',
          playerMoves: ['last-respects'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'last-respects',
      'test-swords-dance',
    );
    const freshBaseline = attack(
      start(
        singleBattle({
          opponentSpecies: 'test-tank',
          playerMoves: ['test-ghost-50'],
          opponentMoves: ['test-swords-dance'],
        }),
      ),
      'test-ghost-50',
      'test-swords-dance',
    );
    expect(
      damageEvents(fresh, { side: 'opponent' })[0]?.amount,
    ).toBe(damageEvents(freshBaseline, { side: 'opponent' })[0]?.amount);
  });

  it.each(['lock-on', 'mind-reader'] as const)(
    '%s guarantees the user’s next move hits',
    (moveId) => {
      const state = start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: [moveId, 'test-half-accuracy'],
          opponentMoves: ['test-swords-dance'],
          playerExtra: { statStages: { accuracy: -6 } },
          opponentExtra: { statStages: { evasion: 6 } },
        }),
      );
      const aimed = attack(state, moveId, 'test-swords-dance');
      expect(
        active(aimed.state, 'player').volatiles.some(
          (volatile) => volatile.id === 'lockon',
        ),
      ).toBe(true);
      const hit = attack(aimed.state, 'test-half-accuracy', 'test-swords-dance');
      expect(eventOf(hit.events, 'move-missed')).toBeUndefined();
      expect(damageEvents(hit, { side: 'opponent' })).not.toHaveLength(0);
    },
  );

  it.each(['lock-on', 'mind-reader'] as const)(
    '%s fails when already locked on',
    (moveId) => {
      const state = start(
        singleBattle({
          playerMoves: [moveId],
          opponentMoves: ['test-swords-dance'],
        }),
      );
      const aimed = attack(state, moveId, 'test-swords-dance');
      const again = attack(aimed.state, moveId, 'test-swords-dance');
      expect(eventOf(again.events, 'move-failed')).toBeDefined();
    },
  );

  it('Lock-On lets its user hit a semi-invulnerable target', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['lock-on', 'test-tackle'],
        opponentMoves: ['fly'],
      }),
    );
    const aimed = attack(state, 'lock-on', 'fly');
    expect(
      active(aimed.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'semi-invulnerable',
      ),
    ).toBe(true);
    const strike = attack(aimed.state, 'test-tackle', 'fly');
    expect(
      damageEvents(strike, { side: 'opponent', moveId: 'test-tackle' }),
    ).not.toHaveLength(0);
  });

  it('Lucky Chant blocks critical hits from the protected side', () => {
    const chant = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: ['lucky-chant'],
          opponentMoves: ['frost-breath'],
        }),
      ),
      'lucky-chant',
      'frost-breath',
    );
    expect(eventOf(chant.events, 'critical-hit')).toBeUndefined();

    const noChant = attack(
      start(
        singleBattle({
          playerSpecies: 'test-fast',
          opponentSpecies: 'test-slow',
          playerMoves: ['test-swords-dance'],
          opponentMoves: ['frost-breath'],
        }),
      ),
      'test-swords-dance',
      'frost-breath',
    );
    expect(eventOf(noChant.events, 'critical-hit')).toBeDefined();
  });

  it('Lucky Chant fails while already active', () => {
    const state = start(
      singleBattle({
        playerMoves: ['lucky-chant'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const first = attack(state, 'lucky-chant', 'test-swords-dance');
    const second = attack(first.state, 'lucky-chant', 'test-swords-dance');
    expect(eventOf(second.events, 'move-failed')).toBeDefined();
  });

  it('Lunar Dance faints the user and restores the next Pokémon', () => {
    const state = createBattle(
      makeBattleInit({
        player: makeSide([
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'lunar-dance' }],
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-tank',
            currentHp: 5,
            status: 'brn',
            moves: [{ moveId: 'test-tackle', pp: 1, maxPp: 20 }],
          }),
        ]),
        opponent: makeSide([
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-tank',
            moves: [{ moveId: 'test-swords-dance' }],
          }),
        ]),
      }),
      CONTENT,
      constantRng(1),
    ).state;
    const used = attack(state, 'lunar-dance', 'test-swords-dance');
    expect(active(used.state, 'player').fainted).toBe(true);
    expect(used.state.phase).toBe('replacement');

    const replaced = applyAction(
      used.state,
      { type: 'switch', partyIndex: 1 },
      CONTENT,
      constantRng(1),
    );
    const incoming = active(replaced.state, 'player');
    expect(incoming.instanceId).toBe('player-2');
    expect(incoming.hp).toBe(incoming.maxHp);
    expect(incoming.status).toBeNull();
    expect(
      incoming.moves.find((slot) => slot.moveId === 'test-tackle')?.pp,
    ).toBe(20);
    expect(
      replaced.state.player.effects.some(
        (effect) => effect.id === 'lunar-dance',
      ),
    ).toBe(false);
  });

  it('Lunar Dance fails when there is no benched Pokémon', () => {
    const state = start(singleBattle({ playerMoves: ['lunar-dance'] }));
    const result = attack(state, 'lunar-dance');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
    expect(active(result.state, 'player').fainted).toBe(false);
  });

  it('Magic Coat reflects a reflectable move back at its user', () => {
    const state = start(
      singleBattle({
        playerMoves: ['magic-coat'],
        opponentMoves: ['test-reflectable-par'],
      }),
    );
    const result = attack(state, 'magic-coat', 'test-reflectable-par');
    expect(active(result.state, 'player').status).toBeNull();
    expect(active(result.state, 'opponent').status).toBe('par');
  });

  it('Magic Coat does not reflect non-reflectable moves', () => {
    const state = start(
      singleBattle({
        playerMoves: ['magic-coat'],
        opponentMoves: ['test-contact'],
      }),
    );
    const result = attack(state, 'magic-coat', 'test-contact');
    expect(active(result.state, 'player').hp).toBeLessThan(
      active(result.state, 'player').maxHp,
    );
  });

  it('Magic Powder turns the target into a Psychic type until it switches out', () => {
    const state = createBattle(
      makeBattleInit({
        player: makeSide([
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'magic-powder' }],
          }),
        ]),
        opponent: makeSide([
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-swords-dance' }],
          }),
          makeCombatant({
            instanceId: 'opponent-2',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-swords-dance' }],
          }),
        ]),
      }),
      CONTENT,
      constantRng(1),
    ).state;
    const powdered = attack(state, 'magic-powder', 'test-swords-dance');
    expect(active(powdered.state, 'opponent').types).toEqual(['psychic']);

    const switched = resolveTurn(
      powdered.state,
      {
        player: pass,
        opponent: { type: 'switch', partyIndex: 1 },
      },
      CONTENT,
      constantRng(1),
    );
    expect(switched.state.opponent.party[0]!.types).toEqual(['normal']);
  });

  it('Magic Powder fails on a Psychic-type target', () => {
    const state = start(
      singleBattle({
        opponentSpecies: 'test-psychic',
        playerMoves: ['magic-powder'],
      }),
    );
    const result = attack(state, 'magic-powder');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
  });

  it('Magic Room suppresses held item effects while active', () => {
    const base = start(
      singleBattle({
        playerHp: 20,
        playerMoves: ['test-swords-dance'],
        opponentMoves: ['test-swords-dance'],
        playerExtra: { heldItemId: 'leftovers' },
      }),
    );
    const withoutRoom = attack(base, 'test-swords-dance', 'test-swords-dance');
    expect(active(withoutRoom.state, 'player').hp).toBeGreaterThan(20);

    const roomState = start(
      singleBattle({
        playerHp: 20,
        playerMoves: ['magic-room'],
        opponentMoves: ['test-swords-dance'],
        playerExtra: { heldItemId: 'leftovers' },
      }),
    );
    const withRoom = attack(roomState, 'magic-room', 'test-swords-dance');
    expect(
      withRoom.state.field.fieldEffects.some(
        (effect) => effect.id === 'magic-room',
      ),
    ).toBe(true);
    expect(active(withRoom.state, 'player').hp).toBe(20);
  });

  it('Magic Room lasts five turns and items recover after it ends', () => {
    const state = start(
      singleBattle({
        playerHp: 20,
        playerMoves: ['magic-room', 'test-swords-dance'],
        opponentMoves: ['test-swords-dance'],
        playerExtra: { heldItemId: 'leftovers' },
      }),
    );
    let result = attack(state, 'magic-room', 'test-swords-dance');
    expect(
      result.state.field.fieldEffects.find(
        (effect) => effect.id === 'magic-room',
      )?.turnsRemaining,
    ).toBe(4);
    for (let turn = 0; turn < 3; turn += 1) {
      result = attack(result.state, 'test-swords-dance', 'test-swords-dance');
      expect(active(result.state, 'player').hp).toBe(20);
    }
    result = attack(result.state, 'test-swords-dance', 'test-swords-dance');
    expect(
      result.state.field.fieldEffects.some(
        (effect) => effect.id === 'magic-room',
      ),
    ).toBe(false);
    expect(active(result.state, 'player').hp).toBe(20);

    result = attack(result.state, 'test-swords-dance', 'test-swords-dance');
    expect(active(result.state, 'player').hp).toBeGreaterThan(20);
  });

  it('Magma Storm traps the target and hurts it every turn', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-tank',
        playerMoves: ['magma-storm'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const result = attack(state, 'magma-storm', 'test-swords-dance');
    const target = active(result.state, 'opponent');
    expect(
      target.volatiles.some(
        (volatile) =>
          volatile.id === 'partially-trapped' &&
          volatile.handlerId === 'magma-storm' &&
          volatile.traps === true,
      ),
    ).toBe(true);
    const residual = damageEvents(result, {
      side: 'opponent',
      moveId: 'magma-storm',
      source: 'other',
    });
    expect(residual[0]?.amount).toBe(Math.floor(target.maxHp / 8));
  });

  it('Magnet Rise makes a non-Flying user immune to Ground moves', () => {
    const state = start(
      singleBattle({
        playerMoves: ['magnet-rise'],
        opponentMoves: ['test-swords-dance', 'test-earthquake'],
      }),
    );
    const risen = attack(state, 'magnet-rise', 'test-swords-dance');
    expect(
      active(risen.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'magnet-rise',
      ),
    ).toBe(true);
    const ground = attack(risen.state, 'test-swords-dance', 'test-earthquake');
    expect(damageEvents(ground, { side: 'player' })).toHaveLength(0);

    const baseline = attack(
      start(
        singleBattle({
          playerMoves: ['test-swords-dance'],
          opponentMoves: ['test-earthquake'],
        }),
      ),
      'test-swords-dance',
      'test-earthquake',
    );
    expect(damageEvents(baseline, { side: 'player' })).not.toHaveLength(0);
  });

  it('Magnet Rise fails while already active', () => {
    const state = start(
      singleBattle({
        playerMoves: ['magnet-rise'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const first = attack(state, 'magnet-rise', 'test-swords-dance');
    const second = attack(first.state, 'magnet-rise', 'test-swords-dance');
    expect(eventOf(second.events, 'move-failed')).toBeDefined();
  });

  it('Make It Rain lowers the user’s Sp. Atk after dealing damage', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-tank',
        opponentSpecies: 'test-tank',
        playerMoves: ['make-it-rain'],
      }),
    );
    const result = attack(state, 'make-it-rain');
    expect(damageEvents(result, { side: 'opponent' })).not.toHaveLength(0);
    expect(active(result.state, 'player').statStages.spa).toBe(-1);
  });

  it('Matcha Gotcha drains half the damage and can burn', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-tank',
        opponentSpecies: 'test-tank',
        playerHp: 20,
        playerMoves: ['matcha-gotcha'],
      }),
    );
    const result = attack(state, 'matcha-gotcha', pass, constantRng(1));
    const dealt =
      damageEvents(result, {
        side: 'opponent',
        moveId: 'matcha-gotcha',
      })[0]?.amount ?? 0;
    const player = active(result.state, 'player');
    expect(player.hp).toBe(
      Math.min(player.maxHp, 20 + Math.floor(dealt / 2)),
    );
    expect(active(result.state, 'opponent').status).toBe('brn');
  });

  it('Matcha Gotcha thaws a frozen target', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-tank',
        opponentSpecies: 'test-tank',
        playerMoves: ['matcha-gotcha'],
        opponentExtra: { status: 'frz' },
      }),
    );
    // Accuracy 25 < 90 hits, and the secondary roll 25 >= 20 does not burn.
    const result = attack(state, 'matcha-gotcha', pass, constantRng(25));
    expect(active(result.state, 'opponent').status).toBeNull();
  });

  it('Memento lowers the target’s offenses and faints the user', () => {
    const state = start(
      singleBattle({
        playerMoves: ['memento'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const result = attack(state, 'memento');
    expect(active(result.state, 'opponent').statStages.atk).toBe(-2);
    expect(active(result.state, 'opponent').statStages.spa).toBe(-2);
    expect(active(result.state, 'player').fainted).toBe(true);
  });

  it('Metal Burst returns 1.5x the damage taken this turn', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-slow',
        opponentSpecies: 'test-fast',
        playerMoves: ['metal-burst'],
        opponentMoves: ['test-tackle'],
      }),
    );
    const result = attack(state, 'metal-burst', 'test-tackle');
    const taken =
      damageEvents(result, { side: 'player', moveId: 'test-tackle' })[0]
        ?.amount ?? 0;
    expect(taken).toBeGreaterThan(0);
    expect(
      damageEvents(result, { side: 'opponent', moveId: 'metal-burst' })[0]
        ?.amount,
    ).toBe(Math.max(1, Math.floor(taken * 1.5)));
  });

  it('Metal Burst fails when the user has not been damaged this turn', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-fast',
        opponentSpecies: 'test-slow',
        playerMoves: ['metal-burst'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const result = attack(state, 'metal-burst', 'test-swords-dance');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
  });

  it('Meteor Assault deals damage and forces a recharge turn', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-tank',
        opponentSpecies: 'test-tank',
        playerMoves: ['meteor-assault', 'test-tackle'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const first = attack(state, 'meteor-assault', 'test-swords-dance');
    expect(
      damageEvents(first, { side: 'opponent', moveId: 'meteor-assault' }),
    ).not.toHaveLength(0);
    expect(
      active(first.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'mustrecharge',
      ),
    ).toBe(true);

    const second = attack(first.state, 'test-tackle', 'test-swords-dance');
    expect(eventOf(second.events, 'move-blocked')?.reason).toBe('recharge');
    expect(
      damageEvents(second, { side: 'opponent', moveId: 'test-tackle' }),
    ).toHaveLength(0);

    const third = attack(second.state, 'test-tackle', 'test-swords-dance');
    expect(
      damageEvents(third, { side: 'opponent', moveId: 'test-tackle' }),
    ).not.toHaveLength(0);
  });

  it('Meteor Beam charges, boosts Sp. Atk, then strikes next turn', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-tank',
        opponentSpecies: 'test-tank',
        playerMoves: ['meteor-beam'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const charge = attack(state, 'meteor-beam', 'test-swords-dance');
    expect(
      damageEvents(charge, { side: 'opponent', moveId: 'meteor-beam' }),
    ).toHaveLength(0);
    expect(active(charge.state, 'player').statStages.spa).toBe(1);
    expect(active(charge.state, 'player').lockedMove?.moveId).toBe(
      'meteor-beam',
    );

    const strike = attack(charge.state, 'meteor-beam', 'test-swords-dance');
    expect(
      damageEvents(strike, { side: 'opponent', moveId: 'meteor-beam' }),
    ).not.toHaveLength(0);
    expect(active(strike.state, 'player').statStages.spa).toBe(1);
  });

  it('Metronome calls a random move carrying the metronome flag', () => {
    const state = start(
      singleBattle({
        playerMoves: ['metronome'],
        opponentMoves: ['test-swords-dance'],
      }),
      METRONOME_CONTENT,
    );
    const first = takeTurn(
      state,
      METRONOME_CONTENT,
      'metronome',
      pass,
      constantRng(0),
    );
    expect(
      damageEvents(first, { side: 'opponent', moveId: 'test-metronome-a' }),
    ).not.toHaveLength(0);
    expect(first.state.lastMoveId).toBe('test-metronome-a');

    const second = takeTurn(
      state,
      METRONOME_CONTENT,
      'metronome',
      pass,
      constantRng(1),
    );
    expect(
      damageEvents(second, { side: 'opponent', moveId: 'test-metronome-b' }),
    ).not.toHaveLength(0);
    expect(second.state.lastMoveId).toBe('test-metronome-b');
  });

  it('Metronome fails when no callable move exists', () => {
    const content = buildBattleContent({
      moves: [...STANDARD_MOVES, METRONOME_MOVE],
      abilities: STANDARD_ABILITIES,
      items: TEST_ITEMS,
      species: STANDARD_SPECIES,
      forms: STANDARD_FORMS,
      handlers: BATTLE_HANDLER_IMPLEMENTATIONS,
    });
    const state = start(
      singleBattle({
        playerMoves: ['metronome'],
        opponentMoves: ['test-swords-dance'],
      }),
      content,
    );
    const result = takeTurn(state, content, 'metronome');
    expect(eventOf(result.events, 'move-failed')).toBeDefined();
  });

  it('Mind Blown deals damage and recoils half the user’s max HP', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-tank',
        opponentSpecies: 'test-tank',
        playerMoves: ['mind-blown'],
        opponentMoves: ['test-swords-dance'],
      }),
    );
    const result = attack(state, 'mind-blown', 'test-swords-dance');
    const user = active(result.state, 'player');
    expect(
      damageEvents(result, { side: 'player', source: 'recoil' })[0]?.amount,
    ).toBe(Math.round(user.maxHp / 2));
  });

  it('Mind Blown still recoils when it misses', () => {
    const state = start(
      singleBattle({
        playerSpecies: 'test-tank',
        opponentSpecies: 'test-slow',
        playerMoves: ['mind-blown'],
        opponentMoves: ['test-swords-dance'],
        opponentExtra: { statStages: { evasion: 6 } },
      }),
    );
    const result = attack(
      state,
      'mind-blown',
      'test-swords-dance',
      sequenceRng([99]),
    );
    expect(eventOf(result.events, 'move-missed')).toBeDefined();
    const user = active(result.state, 'player');
    expect(
      damageEvents(result, { side: 'player', source: 'recoil' })[0]?.amount,
    ).toBe(Math.round(user.maxHp / 2));
  });

  it('registers every batch id in the runtime implementation list', () => {
    const assigned = [
      'ivy-cudgel',
      'jaw-lock',
      'judgment',
      'jungle-healing',
      'kings-shield',
      'lash-out',
      'last-respects',
      'lock-on',
      'lucky-chant',
      'lunar-blessing',
      'lunar-dance',
      'magic-coat',
      'magic-powder',
      'magic-room',
      'magma-storm',
      'magnet-rise',
      'make-it-rain',
      'matcha-gotcha',
      'memento',
      'metal-burst',
      'meteor-assault',
      'meteor-beam',
      'metronome',
      'mind-blown',
      'mind-reader',
    ];
    for (const handlerId of assigned) {
      expect(
        BATTLE_HANDLER_IMPLEMENTATIONS.some(
          (implementation) =>
            implementation.kind === 'move' &&
            implementation.handlerId === handlerId,
        ),
      ).toBe(true);
    }
  });
});
