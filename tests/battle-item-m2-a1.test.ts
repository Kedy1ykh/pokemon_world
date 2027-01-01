import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_REGISTRY,
  ITEM_HANDLER_IMPLEMENTATIONS,
  createBattle,
  resolveTurn,
  type BattleChoice,
  type BattleCombatantInit,
  type BattleContent,
  type BattleEvent,
  type BattleRng,
  type BattleSideId,
  type BattleState,
  type MoveRecord,
} from '@pokeworld/core';
import {
  REAL_ITEMS,
  STANDARD_ABILITIES,
  STANDARD_FORMS,
  STANDARD_MOVES,
  STANDARD_SPECIES,
  buildBattleContent,
  constantRng,
  makeAbility,
  makeBattleInit,
  makeCombatant,
  makeMon,
  makeMove,
  makeSide,
  sequenceRng,
  singleBattle,
} from './support/battle-fixtures';

const ASSIGNED_ITEM_IDS = [
  'ability-shield',
  'absorb-bulb',
  'adamant-crystal',
  'adamant-orb',
  'adrenaline-orb',
  'aguav-berry',
  'air-balloon',
  'apicot-berry',
  'aspear-berry',
  'assault-vest',
  'babiri-berry',
  'big-root',
  'binding-band',
  'black-belt',
  'black-glasses',
  'black-sludge',
  'blunder-policy',
  'booster-energy',
  'bright-powder',
  'bug-memory',
  'burn-drive',
  'cell-battery',
  'charcoal',
  'charti-berry',
  'cheri-berry',
  'chesto-berry',
  'chilan-berry',
  'chill-drive',
  'choice-band',
  'choice-scarf',
  'choice-specs',
  'chople-berry',
  'clear-amulet',
  'coba-berry',
] as const;

const ABILITY_IDS = [
  'gluttony',
  'intimidate',
  'klutz',
  'overgrow',
  'protosynthesis',
  'quark-drive',
] as const;

const IMPLEMENTED_ABILITY_IDS: ReadonlySet<string> = new Set([
  'gluttony',
  'intimidate',
  'klutz',
  'overgrow',
]);

function abilityRecord(id: string) {
  return IMPLEMENTED_ABILITY_IDS.has(id)
    ? makeAbility(id, undefined, id)
    : makeAbility(id);
}

const CUSTOM_MONS = [
  makeMon({ id: 'test-mid', types: ['normal'], baseStats: { spe: 120 } }),
  makeMon({ id: 'test-gluttony', types: ['normal'], abilityId: 'gluttony' }),
  makeMon({ id: 'test-intimidate', types: ['normal'], abilityId: 'intimidate' }),
  makeMon({ id: 'test-klutz', types: ['normal'], abilityId: 'klutz' }),
  makeMon({ id: 'test-overgrow', types: ['normal'], abilityId: 'overgrow' }),
  makeMon({
    id: 'test-protosynthesis',
    types: ['normal'],
    abilityId: 'protosynthesis',
  }),
  makeMon({
    id: 'test-quark-drive',
    types: ['normal'],
    abilityId: 'quark-drive',
  }),
] as const;

const DIALGA_MON = makeMon({ id: 'test-dialga', types: ['steel', 'dragon'] });
const DIALGA_SPECIES = { ...DIALGA_MON.species, dexNumber: 483 };

const SPECIES_ABILITY: Readonly<Record<string, string>> = {
  'test-gluttony': 'gluttony',
  'test-intimidate': 'intimidate',
  'test-klutz': 'klutz',
  'test-overgrow': 'overgrow',
  'test-protosynthesis': 'protosynthesis',
  'test-quark-drive': 'quark-drive',
};

const BATCH_MOVES: readonly MoveRecord[] = [
  makeMove({ id: 'test-steel-hit', type: 'steel', basePower: 80 }),
  makeMove({ id: 'test-dragon-hit', type: 'dragon', basePower: 80 }),
  makeMove({ id: 'test-fighting-hit', type: 'fighting', basePower: 80 }),
  makeMove({ id: 'test-dark-hit', type: 'dark', basePower: 80 }),
  makeMove({ id: 'test-flying-hit', type: 'flying', basePower: 80 }),
  makeMove({ id: 'test-inaccurate', basePower: 40, accuracy: 50 }),
  makeMove({ id: 'fissure', type: 'ground', basePower: 200, accuracy: 30 }),
  makeMove({
    id: 'test-self-drop',
    category: 'status',
    target: 'self',
    effect: { kind: 'stat-stage', boosts: { atk: -1 } },
  }),
  makeMove({ id: 'multi-attack', type: 'normal', basePower: 120 }),
  makeMove({
    id: 'techno-blast',
    type: 'normal',
    category: 'special',
    basePower: 120,
  }),
  makeMove({
    id: 'bind',
    type: 'normal',
    basePower: 15,
    effect: { kind: 'bespoke', handlerId: 'bind' },
  }),
  makeMove({
    id: 'leech-seed',
    type: 'grass',
    category: 'status',
    target: 'normal',
    effect: { kind: 'bespoke', handlerId: 'leech-seed' },
  }),
  makeMove({
    id: 'entrainment',
    type: 'normal',
    category: 'status',
    target: 'normal',
    effect: { kind: 'bespoke', handlerId: 'entrainment' },
  }),
  makeMove({
    id: 'skill-swap',
    type: 'psychic',
    category: 'status',
    target: 'normal',
    effect: { kind: 'bespoke', handlerId: 'skill-swap' },
  }),
  makeMove({
    id: 'knock-off',
    type: 'dark',
    basePower: 65,
    effect: { kind: 'bespoke', handlerId: 'knock-off' },
  }),
  makeMove({
    id: 'trick',
    type: 'psychic',
    category: 'status',
    target: 'normal',
    effect: { kind: 'bespoke', handlerId: 'trick' },
  }),
  makeMove({
    id: 'simple-beam',
    type: 'normal',
    category: 'status',
    target: 'normal',
    effect: { kind: 'bespoke', handlerId: 'simple-beam' },
  }),
  makeMove({
    id: 'worry-seed',
    type: 'grass',
    category: 'status',
    target: 'normal',
    effect: { kind: 'bespoke', handlerId: 'worry-seed' },
  }),
];

const BATCH_ITEM_IDS: ReadonlySet<string> = new Set(ASSIGNED_ITEM_IDS);
const BATCH_ITEMS = REAL_ITEMS.filter((item) => BATCH_ITEM_IDS.has(item.id));

const BATCH_CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...BATCH_MOVES],
  abilities: [...STANDARD_ABILITIES, ...ABILITY_IDS.map(abilityRecord)],
  items: [...BATCH_ITEMS],
  species: [
    ...STANDARD_SPECIES,
    ...CUSTOM_MONS.map((mon) => mon.species),
    DIALGA_SPECIES,
  ],
  forms: [
    ...STANDARD_FORMS,
    ...CUSTOM_MONS.flatMap((mon) => mon.forms),
    ...DIALGA_MON.forms,
  ],
});

interface BattleSetup {
  content?: BattleContent;
  playerSpecies?: string;
  opponentSpecies?: string;
  playerMoves?: readonly string[];
  opponentMoves?: readonly string[];
  playerHp?: number;
  opponentHp?: number;
  playerExtra?: Partial<BattleCombatantInit>;
  opponentExtra?: Partial<BattleCombatantInit>;
}

function startBattle(args: BattleSetup = {}) {
  const content = args.content ?? BATCH_CONTENT;
  const playerAbility =
    args.playerExtra?.abilityId ??
    SPECIES_ABILITY[args.playerSpecies ?? 'test-normal'];
  const opponentAbility =
    args.opponentExtra?.abilityId ??
    SPECIES_ABILITY[args.opponentSpecies ?? 'test-normal'];
  const playerExtra = {
    ...(playerAbility === undefined ? {} : { abilityId: playerAbility }),
    ...(args.playerExtra ?? {}),
  };
  const opponentExtra = {
    ...(opponentAbility === undefined ? {} : { abilityId: opponentAbility }),
    ...(args.opponentExtra ?? {}),
  };
  return {
    content,
    ...createBattle(
      singleBattle({
        playerSpecies: args.playerSpecies ?? 'test-normal',
        opponentSpecies: args.opponentSpecies ?? 'test-normal',
        playerMoves: args.playerMoves ?? ['test-tackle'],
        opponentMoves: args.opponentMoves ?? ['test-tackle'],
        ...(args.playerHp === undefined ? {} : { playerHp: args.playerHp }),
        ...(args.opponentHp === undefined
          ? {}
          : { opponentHp: args.opponentHp }),
        ...(Object.keys(playerExtra).length === 0
          ? {}
          : { playerExtra }),
        ...(Object.keys(opponentExtra).length === 0
          ? {}
          : { opponentExtra }),
      }),
      content,
      constantRng(1),
    ),
  };
}

const PASS: BattleChoice = { type: 'none' };

function moveChoice(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

function playerAttack(
  args: BattleSetup & {
    moveId: string;
    rng?: BattleRng;
    opponent?: BattleChoice;
  },
) {
  const started = startBattle({
    ...args,
    playerMoves: args.playerMoves ?? [args.moveId],
  });
  const result = resolveTurn(
    started.state,
    { player: moveChoice(args.moveId), opponent: args.opponent ?? PASS },
    started.content,
    args.rng ?? sequenceRng([1, 15]),
  );
  return { content: started.content, ...result };
}

function opponentAttack(
  args: BattleSetup & {
    moveId: string;
    rng?: BattleRng;
    player?: BattleChoice;
  },
) {
  const started = startBattle({
    ...args,
    opponentMoves: args.opponentMoves ?? [args.moveId],
  });
  const result = resolveTurn(
    started.state,
    { player: args.player ?? PASS, opponent: moveChoice(args.moveId) },
    started.content,
    args.rng ?? sequenceRng([1, 15]),
  );
  return { content: started.content, ...result };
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

function eventsOf<K extends BattleEvent['kind']>(
  events: readonly BattleEvent[],
  kind: K,
): Extract<BattleEvent, { kind: K }>[] {
  return events.filter(
    (event): event is Extract<BattleEvent, { kind: K }> =>
      event.kind === kind,
  );
}

function active(state: BattleState, side: BattleSideId) {
  const sideState = side === 'player' ? state.player : state.opponent;
  return sideState.party[sideState.activeIndex]!;
}

describe('batch item-a1 registration', () => {
  it('registers every assigned id in both registries with real behavior', () => {
    for (const handlerId of ASSIGNED_ITEM_IDS) {
      expect(ITEM_HANDLER_IMPLEMENTATIONS, handlerId).toContain(handlerId);
      const implementation = BATTLE_HANDLER_REGISTRY.get('item', handlerId);
      expect(implementation, handlerId).toBeDefined();
      expect(implementation?.kind, handlerId).toBe('item');
      expect(
        Object.keys(implementation?.hooks ?? {}).length,
        handlerId,
      ).toBeGreaterThan(0);
    }
  });
});

describe('type-boosting held items', () => {
  const cases = [
    { handlerId: 'charcoal', moveId: 'test-fire-blast' },
    { handlerId: 'black-belt', moveId: 'test-fighting-hit' },
    { handlerId: 'black-glasses', moveId: 'test-dark-hit' },
  ] as const;

  for (const { handlerId, moveId } of cases) {
    it(`${handlerId} boosts its type by 4915/4096 and stays held`, () => {
      const withoutItem = playerAttack({ moveId, opponentSpecies: 'test-normal' });
      const withItem = playerAttack({
        moveId,
        opponentSpecies: 'test-normal',
        playerExtra: { heldItemId: handlerId },
      });
      const baseDamage = eventOf(withoutItem.events, 'damage')!.amount;
      const boostedDamage = eventOf(withItem.events, 'damage')!.amount;
      expect(boostedDamage).toBe(
        Math.floor(baseDamage * (4915 / 4096)),
      );
      expect(boostedDamage).toBeGreaterThan(baseDamage);
      expect(eventOf(withItem.events, 'item-activated')).toMatchObject({
        side: 'player',
        itemId: handlerId,
      });
      expect(active(withItem.state, 'player').heldItemId).toBe(handlerId);

      const wrongType = playerAttack({
        moveId: 'test-tackle',
        opponentSpecies: 'test-normal',
        playerExtra: { heldItemId: handlerId },
      });
      expect(eventOf(wrongType.events, 'item-activated')).toBeUndefined();
    });
  }

  it('boosts Dialga Steel and Dragon moves only, for both Adamant items', () => {
    for (const handlerId of ['adamant-orb', 'adamant-crystal'] as const) {
      for (const moveId of ['test-steel-hit', 'test-dragon-hit'] as const) {
        const withoutItem = playerAttack({
          playerSpecies: 'test-dialga',
          moveId,
        });
        const withItem = playerAttack({
          playerSpecies: 'test-dialga',
          moveId,
          playerExtra: { heldItemId: handlerId },
        });
        const baseDamage = eventOf(withoutItem.events, 'damage')!.amount;
        const boostedDamage = eventOf(withItem.events, 'damage')!.amount;
        expect(boostedDamage, `${handlerId} ${moveId}`).toBe(
          Math.floor(baseDamage * (4915 / 4096)),
        );
        expect(eventOf(withItem.events, 'item-activated')?.itemId).toBe(
          handlerId,
        );
      }

      const nonDialga = playerAttack({
        playerSpecies: 'test-normal',
        moveId: 'test-dragon-hit',
        playerExtra: { heldItemId: handlerId },
      });
      expect(eventOf(nonDialga.events, 'item-activated')).toBeUndefined();

      const offType = playerAttack({
        playerSpecies: 'test-dialga',
        moveId: 'test-tackle',
        playerExtra: { heldItemId: handlerId },
      });
      expect(eventOf(offType.events, 'item-activated')).toBeUndefined();
    }
  });
});

describe('damage-reducing berries', () => {
  const cases = [
    {
      handlerId: 'babiri-berry',
      moveId: 'test-steel-hit',
      defender: 'test-ice',
    },
    {
      handlerId: 'charti-berry',
      moveId: 'test-rock-slide',
      defender: 'test-fire',
    },
    {
      handlerId: 'chople-berry',
      moveId: 'test-fighting-hit',
      defender: 'test-normal',
    },
    {
      handlerId: 'coba-berry',
      moveId: 'test-flying-hit',
      defender: 'test-grass',
    },
    { handlerId: 'chilan-berry', moveId: 'test-tackle', defender: 'test-normal' },
  ] as const;

  for (const { handlerId, moveId, defender } of cases) {
    it(`${handlerId} halves matching damage and is consumed`, () => {
      const withoutBerry = playerAttack({
        moveId,
        opponentSpecies: defender,
      });
      const withBerry = playerAttack({
        moveId,
        opponentSpecies: defender,
        opponentExtra: { heldItemId: handlerId },
      });
      const baseDamage = eventOf(withoutBerry.events, 'damage')!.amount;
      const reducedDamage = eventOf(withBerry.events, 'damage')!.amount;
      expect(reducedDamage).toBe(Math.floor(baseDamage * 0.5));
      expect(eventOf(withBerry.events, 'item-activated')).toMatchObject({
        side: 'opponent',
        itemId: handlerId,
      });
      expect(eventOf(withBerry.events, 'item-consumed')).toMatchObject({
        side: 'opponent',
        itemId: handlerId,
      });
      expect(active(withBerry.state, 'opponent').heldItemId).toBeNull();
    });
  }

  it('does not activate for a non-matching type or a non-super-effective hit', () => {
    const wrongType = playerAttack({
      moveId: 'test-water-gun',
      opponentExtra: { heldItemId: 'babiri-berry' },
    });
    expect(eventOf(wrongType.events, 'item-activated')).toBeUndefined();

    const notSuperEffective = playerAttack({
      moveId: 'test-rock-slide',
      opponentSpecies: 'test-normal',
      opponentExtra: { heldItemId: 'charti-berry' },
    });
    expect(eventOf(notSuperEffective.events, 'item-activated')).toBeUndefined();
    expect(active(notSuperEffective.state, 'opponent').heldItemId).toBe(
      'charti-berry',
    );

    const chilanWrongType = playerAttack({
      moveId: 'test-water-gun',
      opponentExtra: { heldItemId: 'chilan-berry' },
    });
    expect(eventOf(chilanWrongType.events, 'item-activated')).toBeUndefined();
  });
});

describe('status-curing berries', () => {
  const cases = [
    { handlerId: 'cheri-berry', moveId: 'test-thunder-wave', status: 'par' },
    { handlerId: 'chesto-berry', moveId: 'test-spore', status: 'slp' },
    { handlerId: 'aspear-berry', moveId: 'test-freeze', status: 'frz' },
  ] as const;

  for (const { handlerId, moveId, status } of cases) {
    it(`${handlerId} cures ${status} as soon as it is applied`, () => {
      const result = opponentAttack({
        moveId,
        playerExtra: { heldItemId: handlerId },
      });
      expect(active(result.state, 'player').status).toBeNull();
      expect(active(result.state, 'player').heldItemId).toBeNull();
      expect(eventOf(result.events, 'status-cured')).toMatchObject({
        side: 'player',
        status,
      });
      expect(eventOf(result.events, 'item-consumed')).toMatchObject({
        side: 'player',
        itemId: handlerId,
      });
    });
  }

  it('does not cure a different status', () => {
    const result = opponentAttack({
      moveId: 'test-spore',
      playerExtra: { heldItemId: 'cheri-berry' },
    });
    expect(active(result.state, 'player').status).toBe('slp');
    expect(active(result.state, 'player').heldItemId).toBe('cheri-berry');
  });

  it('cures a status the holder already had when it enters the battle', () => {
    const started = startBattle({
      playerExtra: { heldItemId: 'cheri-berry', status: 'par' },
    });
    expect(active(started.state, 'player').status).toBeNull();
    expect(active(started.state, 'player').heldItemId).toBeNull();
  });
});

describe('HP-threshold berries', () => {
  it('Aguav Berry heals a third of maximum HP at 25% and consumes itself', () => {
    const result = opponentAttack({
      moveId: 'test-tackle',
      playerHp: 50,
      playerExtra: { heldItemId: 'aguav-berry' },
    });
    const maxHp = active(result.state, 'player').maxHp;
    const heal = eventOf(result.events, 'heal');
    expect(heal).toMatchObject({ side: 'player', source: 'item' });
    expect(heal?.amount).toBe(Math.floor(maxHp / 3));
    expect(active(result.state, 'player').heldItemId).toBeNull();
    expect(eventOf(result.events, 'item-activated')?.itemId).toBe(
      'aguav-berry',
    );
  });

  it('Aguav Berry confuses only a holder whose nature lowers Sp. Def', () => {
    const confused = opponentAttack({
      moveId: 'test-tackle',
      playerHp: 50,
      playerExtra: { heldItemId: 'aguav-berry', natureId: 'rash' },
      rng: sequenceRng([1, 15, 0]),
    });
    expect(
      active(confused.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);

    const calm = opponentAttack({
      moveId: 'test-tackle',
      playerHp: 50,
      playerExtra: { heldItemId: 'aguav-berry', natureId: 'hardy' },
    });
    expect(
      active(calm.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(false);
  });

  it('does not activate above the threshold or when the holder faints', () => {
    const healthy = opponentAttack({
      moveId: 'test-tackle',
      playerHp: 150,
      playerExtra: { heldItemId: 'aguav-berry' },
    });
    expect(eventOf(healthy.events, 'item-activated')).toBeUndefined();
    expect(active(healthy.state, 'player').heldItemId).toBe('aguav-berry');

    const fainted = opponentAttack({
      moveId: 'test-tackle',
      opponentSpecies: 'test-strong',
      playerHp: 44,
      playerExtra: { heldItemId: 'aguav-berry' },
    });
    expect(eventOf(fainted.events, 'item-activated')).toBeUndefined();
    expect(active(fainted.state, 'player').heldItemId).toBe('aguav-berry');
  });

  it('Gluttony raises the activation threshold to half maximum HP', () => {
    const gluttony = opponentAttack({
      moveId: 'test-tackle',
      playerHp: 100,
      playerSpecies: 'test-gluttony',
      playerExtra: { heldItemId: 'aguav-berry' },
    });
    expect(active(gluttony.state, 'player').heldItemId).toBeNull();

    const noGluttony = opponentAttack({
      moveId: 'test-tackle',
      playerHp: 100,
      playerExtra: { heldItemId: 'aguav-berry' },
    });
    expect(active(noGluttony.state, 'player').heldItemId).toBe('aguav-berry');
  });

  it('Apicot Berry raises Sp. Def by one stage at the threshold', () => {
    const result = opponentAttack({
      moveId: 'test-tackle',
      playerHp: 50,
      playerExtra: { heldItemId: 'apicot-berry' },
    });
    expect(active(result.state, 'player').statStages.spd).toBe(1);
    expect(active(result.state, 'player').heldItemId).toBeNull();
    expect(eventOf(result.events, 'item-activated')?.itemId).toBe(
      'apicot-berry',
    );
  });

  it('eats a threshold berry immediately when switching in below the threshold', () => {
    const started = startBattle({
      playerHp: 40,
      playerExtra: { heldItemId: 'aguav-berry' },
    });
    expect(active(started.state, 'player').heldItemId).toBeNull();
    expect(eventOf(started.events, 'heal')?.source).toBe('item');
  });
});

describe('on-hit stat and balloon items', () => {
  const cases = [
    {
      handlerId: 'absorb-bulb',
      moveId: 'test-water-gun',
      stat: 'spa',
    },
    {
      handlerId: 'cell-battery',
      moveId: 'test-electric-blast',
      stat: 'atk',
    },
  ] as const;

  for (const { handlerId, moveId, stat } of cases) {
    it(`${handlerId} raises ${stat} after a matching hit and is consumed`, () => {
      const result = opponentAttack({
        moveId,
        playerHp: 150,
        playerExtra: { heldItemId: handlerId },
      });
      expect(active(result.state, 'player').statStages[stat]).toBe(1);
      expect(active(result.state, 'player').heldItemId).toBeNull();
      expect(eventOf(result.events, 'item-activated')?.itemId).toBe(handlerId);

      const wrongType = opponentAttack({
        moveId: 'test-tackle',
        playerHp: 150,
        playerExtra: { heldItemId: handlerId },
      });
      expect(active(wrongType.state, 'player').statStages[stat]).toBe(0);
      expect(active(wrongType.state, 'player').heldItemId).toBe(handlerId);
    });
  }

  it('Air Balloon blocks Ground moves and pops when the holder is hit', () => {
    const blocked = playerAttack({
      opponentSpecies: 'test-normal',
      opponentExtra: { heldItemId: 'air-balloon' },
      moveId: 'test-earthquake',
    });
    expect(eventOf(blocked.events, 'move-immune')).toMatchObject({
      moveId: 'test-earthquake',
    });
    expect(active(blocked.state, 'opponent').heldItemId).toBe('air-balloon');

    const popped = opponentAttack({
      moveId: 'test-tackle',
      playerHp: 150,
      playerExtra: { heldItemId: 'air-balloon' },
    });
    expect(eventOf(popped.events, 'item-consumed')).toMatchObject({
      side: 'player',
      itemId: 'air-balloon',
    });
    expect(active(popped.state, 'player').heldItemId).toBeNull();
  });

  it('Adrenaline Orb raises Speed when Intimidate lowers Attack', () => {
    const started = startBattle({
      opponentSpecies: 'test-intimidate',
      playerExtra: { heldItemId: 'adrenaline-orb' },
    });
    const player = active(started.state, 'player');
    expect(player.statStages.atk).toBe(-1);
    expect(player.statStages.spe).toBe(1);
    expect(player.heldItemId).toBeNull();
    expect(eventOf(started.events, 'item-consumed')?.itemId).toBe(
      'adrenaline-orb',
    );

    const noIntimidate = startBattle({
      playerExtra: { heldItemId: 'adrenaline-orb' },
    });
    expect(active(noIntimidate.state, 'player').heldItemId).toBe(
      'adrenaline-orb',
    );
  });

  it('Adrenaline Orb does not activate when Speed is +6 or Attack is already -6', () => {
    const speedCapped = startBattle({
      opponentSpecies: 'test-intimidate',
      playerExtra: {
        heldItemId: 'adrenaline-orb',
        statStages: { spe: 6 },
      },
    });
    expect(active(speedCapped.state, 'player').heldItemId).toBe(
      'adrenaline-orb',
    );

    const attackFloored = startBattle({
      opponentSpecies: 'test-intimidate',
      playerExtra: {
        heldItemId: 'adrenaline-orb',
        statStages: { atk: -6 },
      },
    });
    expect(active(attackFloored.state, 'player').heldItemId).toBe(
      'adrenaline-orb',
    );
  });

  it('Blunder Policy raises Speed by two stages after an accuracy miss', () => {
    const missed = playerAttack({
      moveId: 'test-inaccurate',
      playerMoves: ['test-inaccurate'],
      playerExtra: { heldItemId: 'blunder-policy' },
      rng: constantRng(99),
    });
    expect(eventOf(missed.events, 'move-missed')).toBeDefined();
    expect(active(missed.state, 'player').statStages.spe).toBe(2);
    expect(active(missed.state, 'player').heldItemId).toBeNull();

    const hit = playerAttack({
      moveId: 'test-inaccurate',
      playerMoves: ['test-inaccurate'],
      playerExtra: { heldItemId: 'blunder-policy' },
      rng: sequenceRng([0, 1, 15]),
    });
    expect(active(hit.state, 'player').statStages.spe).toBe(0);
    expect(active(hit.state, 'player').heldItemId).toBe('blunder-policy');
  });

  it('Blunder Policy does not activate on an OHKO move miss', () => {
    const missed = playerAttack({
      moveId: 'fissure',
      playerMoves: ['fissure'],
      playerExtra: { heldItemId: 'blunder-policy' },
      rng: constantRng(99),
    });
    expect(eventOf(missed.events, 'move-missed')).toBeDefined();
    expect(active(missed.state, 'player').heldItemId).toBe('blunder-policy');
    expect(active(missed.state, 'player').statStages.spe).toBe(0);
  });
});

describe('Booster Energy', () => {
  it('activates Protosynthesis outside sun and is consumed', () => {
    const started = startBattle({
      playerSpecies: 'test-protosynthesis',
      playerExtra: { heldItemId: 'booster-energy' },
    });
    const player = active(started.state, 'player');
    expect(player.heldItemId).toBeNull();
    expect(player.volatiles.some((volatile) => volatile.id === 'protosynthesis'))
      .toBe(true);
    expect(eventOf(started.events, 'item-activated')?.itemId).toBe(
      'booster-energy',
    );
  });

  it('activates Quark Drive outside Electric Terrain and is consumed', () => {
    const started = startBattle({
      playerSpecies: 'test-quark-drive',
      playerExtra: { heldItemId: 'booster-energy' },
    });
    const player = active(started.state, 'player');
    expect(player.heldItemId).toBeNull();
    expect(player.volatiles.some((volatile) => volatile.id === 'quarkdrive'))
      .toBe(true);
  });

  it('stays held for a Pokémon without the matching Paradox Ability', () => {
    const started = startBattle({
      playerExtra: { heldItemId: 'booster-energy' },
    });
    expect(active(started.state, 'player').heldItemId).toBe('booster-energy');
    expect(active(started.state, 'player').volatiles).toEqual([]);
  });
});

describe('passive modifiers', () => {
  it('Bright Powder lowers opposing accuracy by 3686/4096', () => {
    const withoutPowder = playerAttack({
      moveId: 'test-tackle',
      opponentSpecies: 'test-normal',
      rng: constantRng(89),
    });
    expect(eventOf(withoutPowder.events, 'damage')).toBeDefined();

    const withPowder = playerAttack({
      moveId: 'test-tackle',
      opponentSpecies: 'test-normal',
      opponentExtra: { heldItemId: 'bright-powder' },
      rng: constantRng(89),
    });
    expect(eventOf(withPowder.events, 'move-missed')).toBeDefined();
    expect(active(withPowder.state, 'opponent').heldItemId).toBe(
      'bright-powder',
    );
  });

  it('Assault Vest raises special defense and blocks status move selection', () => {
    const withoutVest = opponentAttack({
      moveId: 'test-fire-blast',
      playerHp: 150,
    });
    const withVest = opponentAttack({
      moveId: 'test-fire-blast',
      playerHp: 150,
      playerExtra: { heldItemId: 'assault-vest' },
    });
    const baseDamage = eventOf(withoutVest.events, 'damage')!.amount;
    const reducedDamage = eventOf(withVest.events, 'damage')!.amount;
    expect(reducedDamage).toBeLessThan(baseDamage);

    const started = startBattle({
      playerMoves: ['test-tackle', 'test-thunder-wave'],
      playerExtra: { heldItemId: 'assault-vest' },
    });
    const rejected = resolveTurn(
      started.state,
      { player: moveChoice('test-thunder-wave'), opponent: PASS },
      started.content,
      sequenceRng([1, 15]),
    );
    expect(eventOf(rejected.events, 'action-rejected')?.reason).toBe(
      'move-not-allowed',
    );
    expect(rejected.state.turn).toBe(started.state.turn);
    expect(active(rejected.state, 'player').heldItemId).toBe('assault-vest');

    const allowed = resolveTurn(
      started.state,
      { player: moveChoice('test-tackle'), opponent: PASS },
      started.content,
      sequenceRng([1, 15]),
    );
    expect(eventOf(allowed.events, 'action-rejected')).toBeUndefined();
  });

  it('Clear Amulet blocks opposing stat drops but not self-inflicted ones', () => {
    const blocked = opponentAttack({
      moveId: 'test-growl',
      playerExtra: { heldItemId: 'clear-amulet' },
    });
    expect(active(blocked.state, 'player').statStages.atk).toBe(0);
    expect(active(blocked.state, 'player').heldItemId).toBe('clear-amulet');
    expect(eventOf(blocked.events, 'item-activated')?.itemId).toBe(
      'clear-amulet',
    );

    const selfDrop = playerAttack({
      moveId: 'test-self-drop',
      playerMoves: ['test-self-drop'],
      playerExtra: { heldItemId: 'clear-amulet' },
    });
    expect(active(selfDrop.state, 'player').statStages.atk).toBe(-1);
  });

  it('Big Root boosts drain healing and leaves other heals alone', () => {
    const withoutRoot = playerAttack({
      moveId: 'test-drain',
      playerHp: 50,
    });
    const withRoot = playerAttack({
      moveId: 'test-drain',
      playerHp: 50,
      playerExtra: { heldItemId: 'big-root' },
    });
    const baseHeal = eventOf(withoutRoot.events, 'heal')!.amount;
    const boostedHeal = eventOf(withRoot.events, 'heal')!.amount;
    expect(boostedHeal).toBe(Math.floor(baseHeal * (5324 / 4096)));
    expect(boostedHeal).toBeGreaterThan(baseHeal);
    expect(active(withRoot.state, 'player').heldItemId).toBe('big-root');

    const baseRecover = eventOf(
      playerAttack({ moveId: 'test-recover', playerHp: 50 }).events,
      'heal',
    )!.amount;
    const rootRecover = eventOf(
      playerAttack({
        moveId: 'test-recover',
        playerHp: 50,
        playerExtra: { heldItemId: 'big-root' },
      }).events,
      'heal',
    )!.amount;
    expect(rootRecover).toBe(baseRecover);
  });

  it('Big Root boosts Leech Seed healing', () => {
    const withoutRoot = playerAttack({
      moveId: 'leech-seed',
      playerMoves: ['leech-seed'],
      playerHp: 50,
    });
    const withRoot = playerAttack({
      moveId: 'leech-seed',
      playerMoves: ['leech-seed'],
      playerHp: 50,
      playerExtra: { heldItemId: 'big-root' },
    });
    const baseHeal = eventOf(withoutRoot.events, 'heal')!.amount;
    const boostedHeal = eventOf(withRoot.events, 'heal')!.amount;
    expect(boostedHeal).toBe(Math.floor(baseHeal * (5324 / 4096)));
  });

  it('Binding Band raises partial-trapping residual damage to 1/6', () => {
    const withoutBand = playerAttack({
      moveId: 'bind',
      playerMoves: ['bind'],
      rng: sequenceRng([1, 15, 0]),
    });
    const withBand = playerAttack({
      moveId: 'bind',
      playerMoves: ['bind'],
      playerExtra: { heldItemId: 'binding-band' },
      rng: sequenceRng([1, 15, 0]),
    });
    const baseResidual = eventsOf(withoutBand.events, 'damage').find(
      (event) => event.source === 'other',
    )!.amount;
    const bandResidual = eventsOf(withBand.events, 'damage').find(
      (event) => event.source === 'other',
    )!.amount;
    expect(baseResidual).toBe(
      Math.floor(active(withoutBand.state, 'opponent').maxHp / 8),
    );
    expect(bandResidual).toBe(
      Math.floor(active(withBand.state, 'opponent').maxHp / 6),
    );
  });

  it('Black Sludge heals Poison-type holders and hurts other types', () => {
    const poisonStarted = startBattle({
      playerSpecies: 'test-poison',
      playerHp: 100,
      playerExtra: { heldItemId: 'black-sludge' },
    });
    const poisonEnd = resolveTurn(
      poisonStarted.state,
      { player: PASS, opponent: PASS },
      poisonStarted.content,
      constantRng(1),
    );
    const heal = eventOf(poisonEnd.events, 'heal');
    expect(heal).toMatchObject({ side: 'player', source: 'item' });
    expect(heal?.amount).toBe(
      Math.floor(active(poisonEnd.state, 'player').maxHp / 16),
    );

    const normalStarted = startBattle({
      playerHp: 100,
      playerExtra: { heldItemId: 'black-sludge' },
    });
    const normalEnd = resolveTurn(
      normalStarted.state,
      { player: PASS, opponent: PASS },
      normalStarted.content,
      constantRng(1),
    );
    const damage = eventOf(normalEnd.events, 'damage');
    expect(damage).toMatchObject({ side: 'player', source: 'item' });
    expect(damage?.amount).toBe(
      Math.floor(active(normalEnd.state, 'player').maxHp / 8),
    );
  });

  it('does not restore a Poison-type holder that fainted during the turn', () => {
    // Harborline's Maren gym fields a Poison-type Qwilfish with Black Sludge
    // and a bench. A fainted holder is no longer on the field, so its
    // end-of-turn item must not resurrect it while the battle continues.
    const init = makeBattleInit({
      kind: 'trainer',
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'test-normal',
          level: 50,
          moves: [{ moveId: 'test-tackle' }],
        }),
      ]),
      opponent: makeSide(
        [
          makeCombatant({
            instanceId: 'opponent-1',
            speciesId: 'test-poison',
            level: 50,
            currentHp: 1,
            heldItemId: 'black-sludge',
            moves: [{ moveId: 'test-tackle' }],
          }),
          makeCombatant({
            instanceId: 'opponent-2',
            speciesId: 'test-normal',
            level: 50,
            moves: [{ moveId: 'test-tackle' }],
          }),
        ],
        { trainerName: 'Trainer Test', trainerKind: 'regular' },
      ),
    });
    const started = createBattle(init, BATCH_CONTENT, constantRng(1));
    const result = resolveTurn(
      started.state,
      { player: moveChoice('test-tackle'), opponent: PASS },
      BATCH_CONTENT,
      sequenceRng([1, 15]),
    );
    expect(result.state.opponent.party[0]?.fainted).toBe(true);
    expect(
      eventsOf(result.events, 'heal').some(
        (event) => event.side === 'opponent' && event.source === 'item',
      ),
    ).toBe(false);
  });
});

describe('choice items', () => {
  const lockCases = [
    'choice-band',
    'choice-scarf',
    'choice-specs',
  ] as const;

  for (const handlerId of lockCases) {
    it(`${handlerId} locks the holder into its last selected move`, () => {
      const started = startBattle({
        playerMoves: ['test-tackle', 'test-fire-blast'],
        playerExtra: { heldItemId: handlerId },
      });
      const first = resolveTurn(
        started.state,
        { player: moveChoice('test-tackle'), opponent: PASS },
        started.content,
        sequenceRng([1, 15]),
      );
      expect(active(first.state, 'player').lastMoveId).toBe('test-tackle');

      const second = resolveTurn(
        first.state,
        { player: moveChoice('test-fire-blast'), opponent: PASS },
        started.content,
        sequenceRng([1, 15]),
      );
      expect(eventOf(second.events, 'action-rejected')?.reason).toBe(
        'move-not-allowed',
      );
      expect(second.state.turn).toBe(first.state.turn);
      expect(
        active(second.state, 'player').moves.find(
          (slot) => slot.moveId === 'test-fire-blast',
        )?.pp,
      ).toBe(
        active(first.state, 'player').moves.find(
          (slot) => slot.moveId === 'test-fire-blast',
        )?.pp,
      );

      const sameMove = resolveTurn(
        first.state,
        { player: moveChoice('test-tackle'), opponent: PASS },
        started.content,
        sequenceRng([1, 15]),
      );
      expect(eventOf(sameMove.events, 'action-rejected')).toBeUndefined();
    });
  }

  it('Choice Band boosts physical damage and Choice Specs boosts special damage', () => {
    const bandBase = eventOf(
      playerAttack({ moveId: 'test-tackle' }).events,
      'damage',
    )!.amount;
    const bandBoosted = eventOf(
      playerAttack({
        moveId: 'test-tackle',
        playerExtra: { heldItemId: 'choice-band' },
      }).events,
      'damage',
    )!.amount;
    expect(bandBoosted).toBeGreaterThan(bandBase);

    const specsBase = eventOf(
      playerAttack({ moveId: 'test-fire-blast' }).events,
      'damage',
    )!.amount;
    const specsBoosted = eventOf(
      playerAttack({
        moveId: 'test-fire-blast',
        playerExtra: { heldItemId: 'choice-specs' },
      }).events,
      'damage',
    )!.amount;
    expect(specsBoosted).toBeGreaterThan(specsBase);
  });

  it('Choice Scarf raises Speed in turn order', () => {
    const fight = (choiceItem: string | undefined) => {
      const started = startBattle({
        opponentSpecies: 'test-mid',
        playerMoves: ['test-tackle'],
        opponentMoves: ['test-tackle'],
        ...(choiceItem === undefined
          ? {}
          : { playerExtra: { heldItemId: choiceItem } }),
      });
      return resolveTurn(
        started.state,
        { player: moveChoice('test-tackle'), opponent: moveChoice('test-tackle') },
        started.content,
        sequenceRng([1, 15, 1, 15]),
      );
    };

    const withoutScarf = eventsOf(fight(undefined).events, 'move-used').map(
      (event) => event.side,
    );
    expect(withoutScarf).toEqual(['opponent', 'player']);

    const withScarf = eventsOf(fight('choice-scarf').events, 'move-used').map(
      (event) => event.side,
    );
    expect(withScarf).toEqual(['player', 'opponent']);
  });
});

describe('Ability Shield and ability-changing moves', () => {
  it('blocks Entrainment for a holder', () => {
    const result = opponentAttack({
      moveId: 'entrainment',
      opponentSpecies: 'test-overgrow',
      opponentMoves: ['entrainment'],
      playerExtra: { heldItemId: 'ability-shield' },
    });
    expect(active(result.state, 'player').abilityId).toBe('battery');
    expect(active(result.state, 'player').heldItemId).toBe('ability-shield');
    expect(eventOf(result.events, 'item-activated')?.itemId).toBe(
      'ability-shield',
    );

    const noShield = opponentAttack({
      moveId: 'entrainment',
      opponentSpecies: 'test-overgrow',
      opponentMoves: ['entrainment'],
    });
    expect(active(noShield.state, 'player').abilityId).toBe('overgrow');
  });

  it('blocks both sides of Skill Swap', () => {
    const result = opponentAttack({
      moveId: 'skill-swap',
      opponentSpecies: 'test-overgrow',
      opponentMoves: ['skill-swap'],
      playerExtra: { heldItemId: 'ability-shield' },
    });
    expect(active(result.state, 'player').abilityId).toBe('battery');
    expect(active(result.state, 'opponent').abilityId).toBe('overgrow');
    expect(active(result.state, 'player').heldItemId).toBe('ability-shield');
  });

  it('still blocks ability changes while the holder has Klutz', () => {
    const result = opponentAttack({
      moveId: 'entrainment',
      playerSpecies: 'test-klutz',
      opponentSpecies: 'test-overgrow',
      opponentMoves: ['entrainment'],
      playerExtra: { heldItemId: 'ability-shield' },
    });
    expect(active(result.state, 'player').abilityId).toBe('klutz');
    expect(active(result.state, 'player').heldItemId).toBe('ability-shield');
  });

  it('blocks Simple Beam and Worry Seed', () => {
    for (const moveId of ['simple-beam', 'worry-seed'] as const) {
      const result = opponentAttack({
        moveId,
        playerMoves: [moveId],
        opponentSpecies: 'test-overgrow',
        opponentMoves: [moveId],
        playerExtra: { heldItemId: 'ability-shield' },
      });
      expect(active(result.state, 'player').abilityId, moveId).toBe('battery');
      expect(
        active(result.state, 'player').heldItemId,
        moveId,
      ).toBe('ability-shield');
    }
  });
});

describe('Memory and Drive type overrides', () => {
  it('Bug Memory changes Multi-Attack to Bug', () => {
    const withoutMemory = playerAttack({
      playerSpecies: 'test-fire',
      opponentSpecies: 'test-psychic',
      moveId: 'multi-attack',
      playerMoves: ['multi-attack'],
    });
    const withMemory = playerAttack({
      playerSpecies: 'test-fire',
      opponentSpecies: 'test-psychic',
      moveId: 'multi-attack',
      playerMoves: ['multi-attack'],
      playerExtra: { heldItemId: 'bug-memory' },
    });
    expect(eventOf(withoutMemory.events, 'effectiveness')).toBeUndefined();
    expect(eventOf(withMemory.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );
    expect(active(withMemory.state, 'player').heldItemId).toBe('bug-memory');
  });

  it('Burn Drive and Chill Drive change Techno Blast to Fire and Ice', () => {
    for (const handlerId of ['burn-drive', 'chill-drive'] as const) {
      const withoutDrive = playerAttack({
        playerSpecies: 'test-water',
        opponentSpecies: 'test-grass',
        moveId: 'techno-blast',
        playerMoves: ['techno-blast'],
      });
      const withDrive = playerAttack({
        playerSpecies: 'test-water',
        opponentSpecies: 'test-grass',
        moveId: 'techno-blast',
        playerMoves: ['techno-blast'],
        playerExtra: { heldItemId: handlerId },
      });
      expect(
        eventOf(withoutDrive.events, 'effectiveness'),
        handlerId,
      ).toBeUndefined();
      expect(
        eventOf(withDrive.events, 'effectiveness')?.effectiveness,
        handlerId,
      ).toBe('super-effective');
      expect(active(withDrive.state, 'player').heldItemId).toBe(handlerId);

      const unrelated = playerAttack({
        playerSpecies: 'test-water',
        opponentSpecies: 'test-grass',
        moveId: 'test-tackle',
        playerExtra: { heldItemId: handlerId },
      });
      expect(eventOf(unrelated.events, 'effectiveness')).toBeUndefined();
    }
  });
});

describe('item take protections', () => {
  it('prevents Knock Off from removing Adamant Crystal from a Dialga', () => {
    const result = playerAttack({
      moveId: 'knock-off',
      playerMoves: ['knock-off'],
      opponentSpecies: 'test-dialga',
      opponentExtra: { heldItemId: 'adamant-crystal' },
    });
    expect(active(result.state, 'opponent').heldItemId).toBe('adamant-crystal');
  });

  it('lets Knock Off take Adamant Crystal when the holder is not a Dialga', () => {
    const result = playerAttack({
      moveId: 'knock-off',
      playerMoves: ['knock-off'],
      playerSpecies: 'test-dialga',
      opponentSpecies: 'test-normal',
      opponentExtra: { heldItemId: 'adamant-crystal' },
    });
    expect(active(result.state, 'opponent').heldItemId).toBeNull();
  });

  it('prevents Trick from taking Adamant Crystal from a Dialga', () => {
    const started = startBattle({
      playerMoves: ['trick'],
      playerExtra: { heldItemId: 'choice-band' },
      opponentSpecies: 'test-dialga',
      opponentExtra: { heldItemId: 'adamant-crystal' },
    });
    const result = resolveTurn(
      started.state,
      { player: moveChoice('trick'), opponent: PASS },
      started.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'player').heldItemId).toBe('choice-band');
    expect(active(result.state, 'opponent').heldItemId).toBe('adamant-crystal');
  });

  it('lets Trick swap Adamant Crystal when neither side is a Dialga', () => {
    const started = startBattle({
      playerMoves: ['trick'],
      playerExtra: { heldItemId: 'choice-band' },
      opponentSpecies: 'test-normal',
      opponentExtra: { heldItemId: 'adamant-crystal' },
    });
    const result = resolveTurn(
      started.state,
      { player: moveChoice('trick'), opponent: PASS },
      started.content,
      sequenceRng([1, 15]),
    );
    expect(active(result.state, 'player').heldItemId).toBe('adamant-crystal');
    expect(active(result.state, 'opponent').heldItemId).toBe('choice-band');
  });
});
