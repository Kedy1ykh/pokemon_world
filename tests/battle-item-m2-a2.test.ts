import { describe, expect, it } from 'vitest';
import {
  BATTLE_HANDLER_REGISTRY,
  ITEM_HANDLER_IMPLEMENTATIONS,
  applyAction,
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
  type SpeciesRecord,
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
  makeForm,
  makeMon,
  makeMove,
  makeSide,
  makeSpecies,
  sequenceRng,
  singleBattle,
} from './support/battle-fixtures';

const ASSIGNED_ITEM_IDS = [
  'colbur-berry',
  'cornerstone-mask',
  'covert-cloak',
  'custap-berry',
  'damp-rock',
  'dark-memory',
  'deep-sea-scale',
  'deep-sea-tooth',
  'destiny-knot',
  'douse-drive',
  'draco-plate',
  'dragon-fang',
  'dragon-memory',
  'dread-plate',
  'earth-plate',
  'eject-button',
  'eject-pack',
  'electric-memory',
  'electric-seed',
  'enigma-berry',
  'eviolite',
  'expert-belt',
  'fairy-feather',
  'fairy-memory',
  'fighting-memory',
  'figy-berry',
  'fire-memory',
  'fist-plate',
  'flame-orb',
  'flame-plate',
  'float-stone',
  'flying-memory',
  'focus-band',
] as const;

const ASSIGNED_ITEM_SET: ReadonlySet<string> = new Set(ASSIGNED_ITEM_IDS);

const CLAMPERL_MON = makeMon({ id: 'clamperl', types: ['water'] });
const ARCEUS_MON = makeMon({ id: 'arceus', types: ['normal'] });
const SILVALLY_MON = makeMon({ id: 'silvally', types: ['normal'] });
const GENESECT_MON = makeMon({ id: 'genesect', types: ['bug', 'steel'] });
const OGERPON_MON = makeMon({
  id: 'ogerpon',
  types: ['grass'],
  battleForms: [{ key: 'ogerpon-cornerstone-mask', types: ['grass', 'rock'] }],
});
const NFE_MON = makeMon({ id: 'test-nfe', types: ['normal'], isNfe: true });
const FULLY_EVOLVED_MON = makeMon({
  id: 'test-fully-evolved',
  types: ['normal'],
});
const GLUTTONY_MON = makeMon({
  id: 'test-gluttony',
  types: ['normal'],
  abilityId: 'gluttony',
});
const SLOW_GLUTTONY_MON = makeMon({
  id: 'test-slow-gluttony',
  types: ['normal'],
  abilityId: 'gluttony',
  baseStats: { spe: 50 },
});
const INTIMIDATE_MON = makeMon({
  id: 'test-intimidate',
  types: ['normal'],
  abilityId: 'intimidate',
});

const CUSTOM_SPECIES: readonly SpeciesRecord[] = [
  { ...CLAMPERL_MON.species, dexNumber: 366 },
  { ...ARCEUS_MON.species, dexNumber: 493 },
  { ...SILVALLY_MON.species, dexNumber: 773 },
  { ...GENESECT_MON.species, dexNumber: 649 },
  { ...OGERPON_MON.species, dexNumber: 1017 },
  NFE_MON.species,
  FULLY_EVOLVED_MON.species,
  GLUTTONY_MON.species,
  SLOW_GLUTTONY_MON.species,
  INTIMIDATE_MON.species,
  makeSpecies({ id: 'test-mid', formKeys: ['test-mid'] }),
];

const CUSTOM_FORMS = [
  ...CLAMPERL_MON.forms,
  ...ARCEUS_MON.forms,
  ...SILVALLY_MON.forms,
  ...GENESECT_MON.forms,
  ...OGERPON_MON.forms,
  ...NFE_MON.forms,
  ...FULLY_EVOLVED_MON.forms,
  ...GLUTTONY_MON.forms,
  ...SLOW_GLUTTONY_MON.forms,
  ...INTIMIDATE_MON.forms,
  makeForm({ key: 'test-mid', types: ['normal'], baseStats: { spe: 150 } }),
];

const BATCH_MOVES: readonly MoveRecord[] = [
  makeMove({ id: 'test-dragon-hit', type: 'dragon', basePower: 80 }),
  makeMove({ id: 'test-dark-hit', type: 'dark', basePower: 80 }),
  makeMove({ id: 'test-fairy-hit', type: 'fairy', basePower: 80 }),
  makeMove({ id: 'test-fighting-hit', type: 'fighting', basePower: 80 }),
  makeMove({
    id: 'multi-attack',
    type: 'normal',
    basePower: 120,
    effect: { kind: 'bespoke', handlerId: 'multi-attack' },
  }),
  makeMove({
    id: 'techno-blast',
    type: 'normal',
    category: 'special',
    basePower: 120,
    effect: { kind: 'bespoke', handlerId: 'techno-blast' },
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
    basePower: null,
    effect: { kind: 'bespoke', handlerId: 'trick' },
  }),
  makeMove({
    id: 'low-kick',
    type: 'fighting',
    basePower: 50,
    effect: { kind: 'bespoke', handlerId: 'low-kick' },
  }),
  makeMove({
    id: 'grassy-knot',
    type: 'grass',
    category: 'special',
    basePower: 20,
    effect: { kind: 'bespoke', handlerId: 'grass-knot' },
  }),
  makeMove({
    id: 'attract',
    type: 'normal',
    category: 'status',
    target: 'normal',
    basePower: null,
    effect: { kind: 'bespoke', handlerId: 'attract' },
  }),
  makeMove({
    id: 'parting-shot',
    type: 'dark',
    category: 'status',
    target: 'normal',
    basePower: null,
    effect: { kind: 'bespoke', handlerId: 'parting-shot' },
  }),
  makeMove({
    id: 'test-self-lower',
    category: 'status',
    target: 'self',
    basePower: null,
    effect: { kind: 'stat-stage', boosts: { atk: -1 } },
  }),
  makeMove({
    id: 'u-turn',
    type: 'bug',
    basePower: 60,
    effect: { kind: 'self-switch' },
  }),
  makeMove({
    id: 'test-self-boost-secondary',
    basePower: 40,
    effect: {
      kind: 'secondary',
      secondary: { chance: 100, selfBoosts: { atk: 1 } },
    },
  }),
  makeMove({
    id: 'test-stat-drop-secondary',
    basePower: 40,
    effect: {
      kind: 'secondary',
      secondary: { chance: 100, boosts: { atk: -1 } },
    },
  }),
];

const ABILITIES = [
  ...STANDARD_ABILITIES,
  makeAbility('gluttony', 'Gluttony'),
  makeAbility('intimidate', 'Intimidate', 'intimidate'),
];

const BATCH_ITEMS = REAL_ITEMS.filter((item) =>
  ASSIGNED_ITEM_SET.has(item.id),
);

const BATCH_CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...BATCH_MOVES],
  abilities: ABILITIES,
  items: BATCH_ITEMS,
  species: [...STANDARD_SPECIES, ...CUSTOM_SPECIES],
  forms: [...STANDARD_FORMS, ...CUSTOM_FORMS],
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
        ...(args.playerExtra === undefined
          ? {}
          : { playerExtra: args.playerExtra }),
        ...(args.opponentExtra === undefined
          ? {}
          : { opponentExtra: args.opponentExtra }),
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
    args.rng ?? constantRng(1),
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
    args.rng ?? constantRng(1),
  );
  return { content: started.content, ...result };
}

function attackWithTrick(args: {
  playerSpecies: string;
  playerItem: string;
  opponentItem: string;
}) {
  const started = startBattle({
    playerSpecies: args.playerSpecies,
    playerMoves: ['trick'],
    playerExtra: { heldItemId: args.playerItem },
    opponentSpecies: 'test-normal',
    opponentExtra: { heldItemId: args.opponentItem },
  });
  return resolveTurn(
    started.state,
    { player: moveChoice('trick'), opponent: PASS },
    started.content,
    constantRng(1),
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

function partyMon(args: {
  instanceId: string;
  speciesId?: string;
  item?: string;
  moves?: readonly string[];
  hp?: number;
  extra?: Partial<BattleCombatantInit>;
}): BattleCombatantInit {
  return makeCombatant({
    instanceId: args.instanceId,
    speciesId: args.speciesId ?? 'test-normal',
    moves: (args.moves ?? ['test-tackle']).map((moveId) => ({ moveId })),
    ...(args.item === undefined ? {} : { heldItemId: args.item }),
    ...(args.hp === undefined ? {} : { currentHp: args.hp }),
    ...(args.extra ?? {}),
  });
}

function multiBattle(args: {
  player: readonly BattleCombatantInit[];
  opponent: readonly BattleCombatantInit[];
  rng?: BattleRng;
}) {
  const init = makeBattleInit({
    player: makeSide(args.player),
    opponent: makeSide(args.opponent),
  });
  return {
    content: BATCH_CONTENT,
    ...createBattle(init, BATCH_CONTENT, args.rng ?? constantRng(1)),
  };
}

function moveUsedSides(events: readonly BattleEvent[]): BattleSideId[] {
  return eventsOf(events, 'move-used').map((event) => event.side);
}

describe('batch item-a2 registration', () => {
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
    { handlerId: 'dragon-fang', moveId: 'test-dragon-hit' },
    { handlerId: 'fairy-feather', moveId: 'test-fairy-hit' },
    { handlerId: 'draco-plate', moveId: 'test-dragon-hit' },
    { handlerId: 'dread-plate', moveId: 'test-dark-hit' },
    { handlerId: 'earth-plate', moveId: 'test-earthquake' },
    { handlerId: 'fist-plate', moveId: 'test-fighting-hit' },
    { handlerId: 'flame-plate', moveId: 'test-fire-blast' },
  ] as const;

  for (const { handlerId, moveId } of cases) {
    it(`${handlerId} boosts its type by 4915/4096 and stays held`, () => {
      const baseline = playerAttack({ moveId });
      const boosted = playerAttack({
        moveId,
        playerExtra: { heldItemId: handlerId },
      });
      const baseDamage = eventOf(baseline.events, 'damage')!.amount;
      const boostedDamage = eventOf(boosted.events, 'damage')!.amount;
      expect(boostedDamage).toBe(
        Math.floor(baseDamage * (4915 / 4096)),
      );
      expect(boostedDamage).toBeGreaterThan(baseDamage);
      expect(eventOf(boosted.events, 'item-activated')).toMatchObject({
        side: 'player',
        itemId: handlerId,
      });
      expect(active(boosted.state, 'player').heldItemId).toBe(handlerId);

      const wrongType = playerAttack({
        moveId: 'test-tackle',
        playerExtra: { heldItemId: handlerId },
      });
      expect(eventOf(wrongType.events, 'item-activated')).toBeUndefined();
    });
  }

  it('Cornerstone Mask boosts only Ogerpon-Cornerstone', () => {
    const baseline = playerAttack({
      playerSpecies: 'ogerpon',
      playerExtra: { formKey: 'ogerpon-cornerstone-mask' },
      moveId: 'test-rock-slide',
    });
    const boosted = playerAttack({
      playerSpecies: 'ogerpon',
      playerExtra: {
        formKey: 'ogerpon-cornerstone-mask',
        heldItemId: 'cornerstone-mask',
      },
      moveId: 'test-rock-slide',
    });
    const baseDamage = eventOf(baseline.events, 'damage')!.amount;
    const boostedDamage = eventOf(boosted.events, 'damage')!.amount;
    expect(boostedDamage).toBe(Math.floor(baseDamage * (4915 / 4096)));
    expect(eventOf(boosted.events, 'item-activated')?.itemId).toBe(
      'cornerstone-mask',
    );

    const baseForm = playerAttack({
      playerSpecies: 'ogerpon',
      playerExtra: { heldItemId: 'cornerstone-mask' },
      moveId: 'test-rock-slide',
    });
    expect(eventOf(baseForm.events, 'item-activated')).toBeUndefined();
  });
});

describe('Memory and Drive type overrides', () => {
  const cases = [
    {
      handlerId: 'dark-memory',
      target: 'test-psychic',
    },
    {
      handlerId: 'dragon-memory',
      target: 'test-dragon',
    },
    {
      handlerId: 'electric-memory',
      target: 'test-water',
    },
    {
      handlerId: 'fairy-memory',
      target: 'test-dragon',
    },
    {
      handlerId: 'fighting-memory',
      target: 'test-normal',
    },
    {
      handlerId: 'fire-memory',
      target: 'test-grass',
    },
    {
      handlerId: 'flying-memory',
      target: 'test-grass',
    },
  ] as const;

  for (const { handlerId, target } of cases) {
    it(`${handlerId} changes Multi-Attack's type`, () => {
      const baseline = playerAttack({
        opponentSpecies: target,
        moveId: 'multi-attack',
      });
      const withMemory = playerAttack({
        opponentSpecies: target,
        moveId: 'multi-attack',
        playerExtra: { heldItemId: handlerId },
      });
      expect(eventOf(baseline.events, 'effectiveness')).toBeUndefined();
      expect(eventOf(withMemory.events, 'effectiveness')?.effectiveness).toBe(
        'super-effective',
      );
      expect(active(withMemory.state, 'player').heldItemId).toBe(handlerId);

      const unrelated = playerAttack({
        opponentSpecies: target,
        moveId: 'test-tackle',
        playerExtra: { heldItemId: handlerId },
      });
      expect(eventOf(unrelated.events, 'effectiveness')).toBeUndefined();
    });
  }

  it('Douse Drive changes Techno Blast to Water', () => {
    const baseline = playerAttack({
      opponentSpecies: 'test-fire',
      moveId: 'techno-blast',
    });
    const withDrive = playerAttack({
      opponentSpecies: 'test-fire',
      moveId: 'techno-blast',
      playerExtra: { heldItemId: 'douse-drive' },
    });
    expect(eventOf(baseline.events, 'effectiveness')).toBeUndefined();
    expect(eventOf(withDrive.events, 'effectiveness')?.effectiveness).toBe(
      'super-effective',
    );
    expect(active(withDrive.state, 'player').heldItemId).toBe('douse-drive');
  });
});

describe('signature-item take protections', () => {
  it('Arceus plates cannot be taken from Arceus', () => {
    const held = playerAttack({
      moveId: 'knock-off',
      opponentSpecies: 'arceus',
      opponentExtra: { heldItemId: 'draco-plate' },
    });
    expect(active(held.state, 'opponent').heldItemId).toBe('draco-plate');

    const exposed = playerAttack({
      moveId: 'knock-off',
      opponentSpecies: 'test-normal',
      opponentExtra: { heldItemId: 'draco-plate' },
    });
    expect(active(exposed.state, 'opponent').heldItemId).toBeNull();

    const arceusTaker = attackWithTrick({
      playerSpecies: 'arceus',
      playerItem: 'choice-band',
      opponentItem: 'draco-plate',
    });
    expect(active(arceusTaker.state, 'player').heldItemId).toBe('choice-band');
    expect(active(arceusTaker.state, 'opponent').heldItemId).toBe('draco-plate');

    const noArceus = attackWithTrick({
      playerSpecies: 'test-normal',
      playerItem: 'choice-band',
      opponentItem: 'draco-plate',
    });
    expect(active(noArceus.state, 'player').heldItemId).toBe('draco-plate');
    expect(active(noArceus.state, 'opponent').heldItemId).toBe('choice-band');
  });

  it('Memories cannot be taken from Silvally', () => {
    const held = playerAttack({
      moveId: 'knock-off',
      opponentSpecies: 'silvally',
      opponentExtra: { heldItemId: 'dark-memory' },
    });
    expect(active(held.state, 'opponent').heldItemId).toBe('dark-memory');

    const exposed = playerAttack({
      moveId: 'knock-off',
      opponentSpecies: 'test-normal',
      opponentExtra: { heldItemId: 'dark-memory' },
    });
    expect(active(exposed.state, 'opponent').heldItemId).toBeNull();

    const silvallyTaker = attackWithTrick({
      playerSpecies: 'silvally',
      playerItem: 'choice-band',
      opponentItem: 'dark-memory',
    });
    expect(active(silvallyTaker.state, 'player').heldItemId).toBe('choice-band');
    expect(active(silvallyTaker.state, 'opponent').heldItemId).toBe(
      'dark-memory',
    );
  });

  it('Douse Drive cannot be taken from Genesect', () => {
    const held = playerAttack({
      moveId: 'knock-off',
      opponentSpecies: 'genesect',
      opponentExtra: { heldItemId: 'douse-drive' },
    });
    expect(active(held.state, 'opponent').heldItemId).toBe('douse-drive');

    const exposed = playerAttack({
      moveId: 'knock-off',
      opponentSpecies: 'test-normal',
      opponentExtra: { heldItemId: 'douse-drive' },
    });
    expect(active(exposed.state, 'opponent').heldItemId).toBeNull();

    const genesectTaker = attackWithTrick({
      playerSpecies: 'genesect',
      playerItem: 'choice-band',
      opponentItem: 'douse-drive',
    });
    expect(active(genesectTaker.state, 'player').heldItemId).toBe('choice-band');
    expect(active(genesectTaker.state, 'opponent').heldItemId).toBe(
      'douse-drive',
    );
  });

  it('Cornerstone Mask cannot be taken from Ogerpon', () => {
    const held = playerAttack({
      moveId: 'knock-off',
      opponentSpecies: 'ogerpon',
      opponentExtra: { heldItemId: 'cornerstone-mask' },
    });
    expect(active(held.state, 'opponent').heldItemId).toBe('cornerstone-mask');

    const exposed = playerAttack({
      moveId: 'knock-off',
      opponentSpecies: 'test-normal',
      opponentExtra: { heldItemId: 'cornerstone-mask' },
    });
    expect(active(exposed.state, 'opponent').heldItemId).toBeNull();
  });
});

describe('damage-modifying held items', () => {
  it('Colbur Berry halves a super-effective Dark hit and is consumed', () => {
    const baseline = playerAttack({
      moveId: 'test-dark-hit',
      opponentSpecies: 'test-psychic',
    });
    const withBerry = playerAttack({
      moveId: 'test-dark-hit',
      opponentSpecies: 'test-psychic',
      opponentExtra: { heldItemId: 'colbur-berry' },
    });
    const baseDamage = eventOf(baseline.events, 'damage')!.amount;
    const reducedDamage = eventOf(withBerry.events, 'damage')!.amount;
    expect(reducedDamage).toBe(Math.floor(baseDamage * 0.5));
    expect(eventOf(withBerry.events, 'item-activated')).toMatchObject({
      side: 'opponent',
      itemId: 'colbur-berry',
    });
    expect(eventOf(withBerry.events, 'item-consumed')).toMatchObject({
      side: 'opponent',
      itemId: 'colbur-berry',
    });
    expect(active(withBerry.state, 'opponent').heldItemId).toBeNull();

    const neutral = playerAttack({
      moveId: 'test-dark-hit',
      opponentSpecies: 'test-normal',
      opponentExtra: { heldItemId: 'colbur-berry' },
    });
    expect(eventOf(neutral.events, 'item-activated')).toBeUndefined();
    expect(active(neutral.state, 'opponent').heldItemId).toBe('colbur-berry');

    const wrongType = playerAttack({
      moveId: 'test-fighting-hit',
      opponentSpecies: 'test-normal',
      opponentExtra: { heldItemId: 'colbur-berry' },
    });
    expect(eventOf(wrongType.events, 'item-activated')).toBeUndefined();
    expect(active(wrongType.state, 'opponent').heldItemId).toBe('colbur-berry');
  });

  it('Expert Belt boosts only super-effective moves', () => {
    const base = playerAttack({
      moveId: 'test-fighting-hit',
      opponentSpecies: 'test-normal',
    });
    const boosted = playerAttack({
      moveId: 'test-fighting-hit',
      opponentSpecies: 'test-normal',
      playerExtra: { heldItemId: 'expert-belt' },
    });
    const baseDamage = eventOf(base.events, 'damage')!.amount;
    const boostedDamage = eventOf(boosted.events, 'damage')!.amount;
    expect(boostedDamage).toBe(Math.floor(baseDamage * (4915 / 4096)));
    expect(eventOf(boosted.events, 'item-activated')?.itemId).toBe(
      'expert-belt',
    );
    expect(active(boosted.state, 'player').heldItemId).toBe('expert-belt');

    const neutralBase = playerAttack({ moveId: 'test-tackle' });
    const neutral = playerAttack({
      moveId: 'test-tackle',
      playerExtra: { heldItemId: 'expert-belt' },
    });
    expect(eventOf(neutral.events, 'damage')!.amount).toBe(
      eventOf(neutralBase.events, 'damage')!.amount,
    );
    expect(eventOf(neutral.events, 'item-activated')).toBeUndefined();
  });

  it('Eviolite raises an NFE holder Defense and Sp. Def', () => {
    for (const moveId of ['test-tackle', 'test-fire-blast'] as const) {
      const base = playerAttack({
        moveId,
        opponentSpecies: 'test-nfe',
      });
      const withEviolite = playerAttack({
        moveId,
        opponentSpecies: 'test-nfe',
        opponentExtra: { heldItemId: 'eviolite' },
      });
      expect(
        eventOf(withEviolite.events, 'damage')!.amount,
        moveId,
      ).toBeLessThan(eventOf(base.events, 'damage')!.amount);
      expect(eventOf(withEviolite.events, 'item-activated')?.itemId).toBe(
        'eviolite',
      );
      expect(active(withEviolite.state, 'opponent').heldItemId).toBe(
        'eviolite',
      );
    }

    for (const moveId of ['test-tackle', 'test-fire-blast'] as const) {
      const base = playerAttack({
        moveId,
        opponentSpecies: 'test-fully-evolved',
      });
      const withEviolite = playerAttack({
        moveId,
        opponentSpecies: 'test-fully-evolved',
        opponentExtra: { heldItemId: 'eviolite' },
      });
      expect(
        eventOf(withEviolite.events, 'damage')!.amount,
        moveId,
      ).toBe(eventOf(base.events, 'damage')!.amount);
    }
  });

  it('Deep Sea Scale doubles Clamperl Sp. Def for special moves only', () => {
    const baseSpecial = playerAttack({
      moveId: 'test-fire-blast',
      opponentSpecies: 'clamperl',
    });
    const scaledSpecial = playerAttack({
      moveId: 'test-fire-blast',
      opponentSpecies: 'clamperl',
      opponentExtra: { heldItemId: 'deep-sea-scale' },
    });
    expect(eventOf(scaledSpecial.events, 'damage')!.amount).toBeLessThan(
      eventOf(baseSpecial.events, 'damage')!.amount,
    );

    const basePhysical = playerAttack({
      moveId: 'test-tackle',
      opponentSpecies: 'clamperl',
    });
    const scaledPhysical = playerAttack({
      moveId: 'test-tackle',
      opponentSpecies: 'clamperl',
      opponentExtra: { heldItemId: 'deep-sea-scale' },
    });
    expect(eventOf(scaledPhysical.events, 'damage')!.amount).toBe(
      eventOf(basePhysical.events, 'damage')!.amount,
    );

    const otherSpeciesBase = playerAttack({
      moveId: 'test-fire-blast',
      opponentSpecies: 'test-normal',
    });
    const otherSpecies = playerAttack({
      moveId: 'test-fire-blast',
      opponentSpecies: 'test-normal',
      opponentExtra: { heldItemId: 'deep-sea-scale' },
    });
    expect(eventOf(otherSpecies.events, 'damage')!.amount).toBe(
      eventOf(otherSpeciesBase.events, 'damage')!.amount,
    );
  });

  it('Deep Sea Tooth doubles Clamperl Sp. Atk for special moves only', () => {
    const baseSpecial = playerAttack({
      playerSpecies: 'clamperl',
      moveId: 'test-fire-blast',
    });
    const toothedSpecial = playerAttack({
      playerSpecies: 'clamperl',
      moveId: 'test-fire-blast',
      playerExtra: { heldItemId: 'deep-sea-tooth' },
    });
    expect(eventOf(toothedSpecial.events, 'damage')!.amount).toBeGreaterThan(
      eventOf(baseSpecial.events, 'damage')!.amount,
    );

    const basePhysical = playerAttack({
      playerSpecies: 'clamperl',
      moveId: 'test-tackle',
    });
    const toothedPhysical = playerAttack({
      playerSpecies: 'clamperl',
      moveId: 'test-tackle',
      playerExtra: { heldItemId: 'deep-sea-tooth' },
    });
    expect(eventOf(toothedPhysical.events, 'damage')!.amount).toBe(
      eventOf(basePhysical.events, 'damage')!.amount,
    );

    const otherSpeciesBase = playerAttack({
      moveId: 'test-fire-blast',
    });
    const otherSpecies = playerAttack({
      moveId: 'test-fire-blast',
      playerExtra: { heldItemId: 'deep-sea-tooth' },
    });
    expect(eventOf(otherSpecies.events, 'damage')!.amount).toBe(
      eventOf(otherSpeciesBase.events, 'damage')!.amount,
    );
  });

  it('Covert Cloak blocks opposing secondary effects but preserves self boosts', () => {
    const burnedBase = opponentAttack({
      moveId: 'test-burn-hit',
      playerExtra: { heldItemId: 'covert-cloak' },
    });
    expect(active(burnedBase.state, 'player').status).toBeNull();
    expect(active(burnedBase.state, 'player').heldItemId).toBe('covert-cloak');

    const burned = opponentAttack({ moveId: 'test-burn-hit' });
    expect(active(burned.state, 'player').status).toBe('brn');

    const droppedBase = opponentAttack({
      moveId: 'test-stat-drop-secondary',
      playerExtra: { heldItemId: 'covert-cloak' },
    });
    expect(active(droppedBase.state, 'player').statStages.atk).toBe(0);
    const dropped = opponentAttack({ moveId: 'test-stat-drop-secondary' });
    expect(active(dropped.state, 'player').statStages.atk).toBe(-1);

    const selfBoost = opponentAttack({
      moveId: 'test-self-boost-secondary',
      playerExtra: { heldItemId: 'covert-cloak' },
    });
    expect(active(selfBoost.state, 'opponent').statStages.atk).toBe(1);

    const primaryDrop = opponentAttack({
      moveId: 'test-growl',
      playerExtra: { heldItemId: 'covert-cloak' },
    });
    expect(active(primaryDrop.state, 'player').statStages.atk).toBe(-1);
  });

  it('Covert Cloak prevents flinch from a secondary effect', () => {
    const flinched = (item: string | undefined) => {
      const started = startBattle({
        playerSpecies: 'test-slow',
        opponentSpecies: 'test-fast',
        playerMoves: ['test-tackle'],
        opponentMoves: ['test-flinch'],
        ...(item === undefined
          ? {}
          : { playerExtra: { heldItemId: item } }),
      });
      return resolveTurn(
        started.state,
        {
          player: moveChoice('test-tackle'),
          opponent: moveChoice('test-flinch'),
        },
        started.content,
        constantRng(1),
      );
    };

    const exposed = flinched(undefined);
    expect(
      eventsOf(exposed.events, 'move-blocked').some(
        (event) => event.reason === 'flinch',
      ),
    ).toBe(true);
    expect(
      eventsOf(exposed.events, 'damage').some(
        (event) => event.side === 'opponent',
      ),
    ).toBe(false);

    const cloaked = flinched('covert-cloak');
    expect(
      eventsOf(cloaked.events, 'move-blocked').some(
        (event) => event.reason === 'flinch',
      ),
    ).toBe(false);
    expect(
      eventsOf(cloaked.events, 'damage').some(
        (event) => event.side === 'opponent',
      ),
    ).toBe(true);
  });
});

describe('Focus Band', () => {
  it('gives a 10% chance to survive a fatal move at 1 HP without being consumed', () => {
    const survived = opponentAttack({
      moveId: 'test-tackle',
      opponentSpecies: 'test-strong',
      playerHp: 30,
      playerExtra: { heldItemId: 'focus-band' },
      rng: sequenceRng([1, 1, 0]),
    });
    expect(active(survived.state, 'player').hp).toBe(1);
    expect(active(survived.state, 'player').fainted).toBe(false);
    expect(eventOf(survived.events, 'item-activated')).toMatchObject({
      side: 'player',
      itemId: 'focus-band',
    });
    expect(eventOf(survived.events, 'item-consumed')).toBeUndefined();
    expect(active(survived.state, 'player').heldItemId).toBe('focus-band');

    const fainted = opponentAttack({
      moveId: 'test-tackle',
      opponentSpecies: 'test-strong',
      playerHp: 30,
      playerExtra: { heldItemId: 'focus-band' },
      rng: sequenceRng([1, 1, 9]),
    });
    expect(active(fainted.state, 'player').fainted).toBe(true);
    expect(eventOf(fainted.events, 'item-activated')).toBeUndefined();
  });

  it('does not consume or activate on non-fatal damage or non-move damage', () => {
    const nonFatal = opponentAttack({
      moveId: 'test-tackle',
      playerHp: 150,
      playerExtra: { heldItemId: 'focus-band' },
    });
    expect(eventOf(nonFatal.events, 'item-activated')).toBeUndefined();
    expect(active(nonFatal.state, 'player').heldItemId).toBe('focus-band');
    expect(active(nonFatal.state, 'player').hp).toBeGreaterThan(1);

    const residual = opponentAttack({
      moveId: 'test-sandstorm',
      playerHp: 1,
      playerExtra: { heldItemId: 'focus-band' },
    });
    expect(active(residual.state, 'player').fainted).toBe(true);
    expect(eventOf(residual.events, 'item-activated')).toBeUndefined();
  });
});

describe('pinch, reaction and residual held items', () => {
  it('Figy Berry restores a third of maximum HP at a quarter HP and is consumed', () => {
    const started = startBattle({
      playerHp: 30,
      playerExtra: { heldItemId: 'figy-berry' },
    });
    const player = active(started.state, 'player');
    const heal = eventOf(started.events, 'heal');
    expect(heal).toMatchObject({ side: 'player', source: 'item' });
    expect(heal?.amount).toBe(Math.floor(player.maxHp / 3));
    expect(player.heldItemId).toBeNull();
    expect(eventOf(started.events, 'item-activated')?.itemId).toBe(
      'figy-berry',
    );
  });

  it('Figy Berry confuses only a holder whose nature lowers Attack', () => {
    const confused = startBattle({
      playerHp: 30,
      playerExtra: { heldItemId: 'figy-berry', natureId: 'bold' },
    });
    expect(
      active(confused.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(true);

    const calm = startBattle({
      playerHp: 30,
      playerExtra: { heldItemId: 'figy-berry', natureId: 'hardy' },
    });
    expect(
      active(calm.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'confusion',
      ),
    ).toBe(false);
  });

  it('Figy Berry does not activate above the threshold', () => {
    const healthy = startBattle({
      playerHp: 150,
      playerExtra: { heldItemId: 'figy-berry' },
    });
    expect(active(healthy.state, 'player').heldItemId).toBe('figy-berry');
    expect(eventOf(healthy.events, 'heal')).toBeUndefined();
  });

  it('Gluttony raises the Figy Berry threshold to half maximum HP', () => {
    const gluttony = startBattle({
      playerHp: 80,
      playerSpecies: 'test-gluttony',
      playerExtra: { heldItemId: 'figy-berry', abilityId: 'gluttony' },
    });
    expect(active(gluttony.state, 'player').heldItemId).toBeNull();

    const noGluttony = startBattle({
      playerHp: 80,
      playerExtra: { heldItemId: 'figy-berry' },
    });
    expect(active(noGluttony.state, 'player').heldItemId).toBe('figy-berry');
  });

  it('Enigma Berry heals a quarter health after a super-effective hit', () => {
    const baseline = playerAttack({
      moveId: 'test-dark-hit',
      opponentSpecies: 'test-psychic',
    });
    const withBerry = playerAttack({
      moveId: 'test-dark-hit',
      opponentSpecies: 'test-psychic',
      opponentExtra: { heldItemId: 'enigma-berry' },
    });
    expect(eventOf(baseline.events, 'heal')).toBeUndefined();
    const heal = eventOf(withBerry.events, 'heal');
    expect(heal).toMatchObject({ side: 'opponent', source: 'item' });
    expect(heal?.amount).toBe(
      Math.floor(active(withBerry.state, 'opponent').maxHp / 4),
    );
    expect(eventOf(withBerry.events, 'item-consumed')).toMatchObject({
      side: 'opponent',
      itemId: 'enigma-berry',
    });
    expect(active(withBerry.state, 'opponent').heldItemId).toBeNull();

    const neutral = playerAttack({
      moveId: 'test-tackle',
      opponentSpecies: 'test-psychic',
      opponentExtra: { heldItemId: 'enigma-berry' },
    });
    expect(eventOf(neutral.events, 'heal')).toBeUndefined();
    expect(active(neutral.state, 'opponent').heldItemId).toBe('enigma-berry');
  });

  it('Flame Orb burns its holder at the end of the turn and stays held', () => {
    const started = startBattle({
      playerExtra: { heldItemId: 'flame-orb' },
    });
    const result = resolveTurn(
      started.state,
      { player: PASS, opponent: PASS },
      started.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').status).toBe('brn');
    expect(active(result.state, 'player').heldItemId).toBe('flame-orb');
    expect(eventOf(result.events, 'status-applied')).toMatchObject({
      side: 'player',
      status: 'brn',
    });

    const fire = startBattle({
      playerSpecies: 'test-fire',
      playerExtra: { heldItemId: 'flame-orb' },
    });
    const fireResult = resolveTurn(
      fire.state,
      { player: PASS, opponent: PASS },
      fire.content,
      constantRng(1),
    );
    expect(active(fireResult.state, 'player').status).toBeNull();
    expect(active(fireResult.state, 'player').heldItemId).toBe('flame-orb');

    const alreadyStatused = startBattle({
      playerExtra: { heldItemId: 'flame-orb', status: 'par' },
    });
    const statusedResult = resolveTurn(
      alreadyStatused.state,
      { player: PASS, opponent: PASS },
      alreadyStatused.content,
      constantRng(1),
    );
    expect(active(statusedResult.state, 'player').status).toBe('par');
  });
});

describe('turn-order and field-duration items', () => {
  it('Custap Berry makes a low-HP holder move first in its priority bracket', () => {
    const fight = (item: string | undefined) => {
      const started = startBattle({
        playerSpecies: 'test-slow',
        opponentSpecies: 'test-mid',
        playerHp: 40,
        playerMoves: ['test-tackle'],
        opponentMoves: ['test-tackle'],
        ...(item === undefined
          ? {}
          : { playerExtra: { heldItemId: item } }),
      });
      return resolveTurn(
        started.state,
        {
          player: moveChoice('test-tackle'),
          opponent: moveChoice('test-tackle'),
        },
        started.content,
        constantRng(1),
      );
    };

    const withoutBerry = fight(undefined);
    expect(moveUsedSides(withoutBerry.events)).toEqual([
      'opponent',
      'player',
    ]);

    const withBerry = fight('custap-berry');
    expect(moveUsedSides(withBerry.events)).toEqual([
      'player',
      'opponent',
    ]);
    expect(eventOf(withBerry.events, 'item-activated')?.itemId).toBe(
      'custap-berry',
    );
    expect(eventOf(withBerry.events, 'item-consumed')?.itemId).toBe(
      'custap-berry',
    );
  });

  it('Custap Berry does not activate above the threshold or for priority moves', () => {
    const healthyStarted = startBattle({
      playerSpecies: 'test-slow',
      opponentSpecies: 'test-mid',
      playerHp: 120,
      playerMoves: ['test-tackle'],
      opponentMoves: ['test-tackle'],
      playerExtra: { heldItemId: 'custap-berry' },
    });
    const healthy = resolveTurn(
      healthyStarted.state,
      {
        player: moveChoice('test-tackle'),
        opponent: moveChoice('test-tackle'),
      },
      healthyStarted.content,
      constantRng(1),
    );
    expect(active(healthy.state, 'player').heldItemId).toBe('custap-berry');
    expect(moveUsedSides(healthy.events)).toEqual(['opponent', 'player']);

    const priorityStarted = startBattle({
      playerSpecies: 'test-slow',
      opponentSpecies: 'test-mid',
      playerHp: 40,
      playerMoves: ['test-quick'],
      opponentMoves: ['test-tackle'],
      playerExtra: { heldItemId: 'custap-berry' },
    });
    const priority = resolveTurn(
      priorityStarted.state,
      {
        player: moveChoice('test-quick'),
        opponent: moveChoice('test-tackle'),
      },
      priorityStarted.content,
      constantRng(1),
    );
    expect(active(priority.state, 'player').heldItemId).toBe('custap-berry');
  });

  it('Gluttony lets Custap Berry activate at half HP', () => {
    const gluttonyStarted = startBattle({
      playerSpecies: 'test-slow-gluttony',
      opponentSpecies: 'test-mid',
      playerHp: 80,
      playerMoves: ['test-tackle'],
      opponentMoves: ['test-tackle'],
      playerExtra: { heldItemId: 'custap-berry', abilityId: 'gluttony' },
    });
    const gluttony = resolveTurn(
      gluttonyStarted.state,
      {
        player: moveChoice('test-tackle'),
        opponent: moveChoice('test-tackle'),
      },
      gluttonyStarted.content,
      constantRng(1),
    );
    expect(active(gluttony.state, 'player').heldItemId).toBeNull();
    expect(eventOf(gluttony.events, 'item-consumed')?.itemId).toBe(
      'custap-berry',
    );
  });

  it('Electric Seed raises Defense in Electric Terrain and is consumed', () => {
    const ready = opponentAttack({
      moveId: 'test-electric-terrain',
      playerExtra: { heldItemId: 'electric-seed' },
    });
    expect(active(ready.state, 'player').statStages.def).toBe(1);
    expect(active(ready.state, 'player').heldItemId).toBeNull();
    expect(eventOf(ready.events, 'item-consumed')?.itemId).toBe(
      'electric-seed',
    );

    const otherTerrain = opponentAttack({
      moveId: 'test-grassy-terrain',
      playerExtra: { heldItemId: 'electric-seed' },
    });
    expect(active(otherTerrain.state, 'player').statStages.def).toBe(0);
    expect(active(otherTerrain.state, 'player').heldItemId).toBe(
      'electric-seed',
    );
  });

  it('Electric Seed activates for a holder switching into Electric Terrain', () => {
    const init = makeBattleInit({
      player: makeSide(
        [
          makeCombatant({
            instanceId: 'player-1',
            speciesId: 'test-normal',
            moves: [{ moveId: 'test-tackle' }],
          }),
          makeCombatant({
            instanceId: 'player-2',
            speciesId: 'test-normal',
            heldItemId: 'electric-seed',
            moves: [{ moveId: 'test-tackle' }],
          }),
        ],
        { activeIndex: 0 },
      ),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'test-normal',
          moves: [{ moveId: 'test-electric-terrain' }],
        }),
      ]),
    });
    let state = createBattle(init, BATCH_CONTENT, constantRng(1)).state;
    state = resolveTurn(
      state,
      { player: PASS, opponent: moveChoice('test-electric-terrain') },
      BATCH_CONTENT,
      constantRng(1),
    ).state;
    const switched = resolveTurn(
      state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: PASS },
      BATCH_CONTENT,
      constantRng(1),
    );
    const incoming = switched.state.player.party[1]!;
    expect(switched.state.player.activeIndex).toBe(1);
    expect(incoming.statStages.def).toBe(1);
    expect(incoming.heldItemId).toBeNull();
  });

  it('Damp Rock extends only the setter-held rain', () => {
    const baseline = playerAttack({
      moveId: 'test-rain-dance',
      playerMoves: ['test-rain-dance'],
    });
    expect(eventOf(baseline.events, 'weather-set')?.turnsRemaining).toBe(5);

    const damp = playerAttack({
      moveId: 'test-rain-dance',
      playerMoves: ['test-rain-dance'],
      playerExtra: { heldItemId: 'damp-rock' },
    });
    expect(eventOf(damp.events, 'weather-set')?.turnsRemaining).toBe(8);
    expect(active(damp.state, 'player').heldItemId).toBe('damp-rock');

    const otherWeather = playerAttack({
      moveId: 'test-sunny-day',
      playerMoves: ['test-sunny-day'],
      playerExtra: { heldItemId: 'damp-rock' },
    });
    expect(eventOf(otherWeather.events, 'weather-set')?.turnsRemaining).toBe(5);

    const opponentRain = opponentAttack({
      moveId: 'test-rain-dance',
      playerExtra: { heldItemId: 'damp-rock' },
    });
    expect(eventOf(opponentRain.events, 'weather-set')?.turnsRemaining).toBe(5);
  });
});

describe('Destiny Knot', () => {
  it('infatuates the source when the holder becomes infatuated', () => {
    const result = opponentAttack({
      moveId: 'attract',
      opponentMoves: ['attract'],
      opponentExtra: { gender: 'male' },
      playerExtra: { gender: 'female', heldItemId: 'destiny-knot' },
    });
    const playerAttract = active(result.state, 'player').volatiles.find(
      (volatile) => volatile.id === 'attract',
    );
    const opponentAttract = active(result.state, 'opponent').volatiles.find(
      (volatile) => volatile.id === 'attract',
    );
    expect(playerAttract?.sourceSide).toBe('opponent');
    expect(opponentAttract?.sourceSide).toBe('player');
    expect(active(result.state, 'player').heldItemId).toBe('destiny-knot');
  });

  it('does not infatuate the source when attraction fails on gender', () => {
    const result = opponentAttack({
      moveId: 'attract',
      opponentMoves: ['attract'],
      opponentExtra: { gender: 'male' },
      playerExtra: { gender: 'male', heldItemId: 'destiny-knot' },
    });
    expect(
      active(result.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'attract',
      ),
    ).toBe(false);
    expect(
      active(result.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'attract',
      ),
    ).toBe(false);
  });

  it('does not recurse when both sides hold Destiny Knot', () => {
    const result = opponentAttack({
      moveId: 'attract',
      opponentMoves: ['attract'],
      opponentExtra: { gender: 'male', heldItemId: 'destiny-knot' },
      playerExtra: { gender: 'female', heldItemId: 'destiny-knot' },
    });
    expect(
      active(result.state, 'player').volatiles.some(
        (volatile) => volatile.id === 'attract',
      ),
    ).toBe(true);
    expect(
      active(result.state, 'opponent').volatiles.some(
        (volatile) => volatile.id === 'attract',
      ),
    ).toBe(true);
  });
});

describe('Eject Button', () => {
  it('switches the holder out after an opposing damaging move and is consumed', () => {
    const started = multiBattle({
      player: [
        partyMon({ instanceId: 'player-1', item: 'eject-button' }),
        partyMon({ instanceId: 'player-2', speciesId: 'test-mid' }),
      ],
      opponent: [partyMon({ instanceId: 'opponent-1' })],
    });
    const result = resolveTurn(
      started.state,
      { player: PASS, opponent: moveChoice('test-tackle') },
      started.content,
      constantRng(1),
    );
    expect(eventOf(result.events, 'item-consumed')).toMatchObject({
      side: 'player',
      itemId: 'eject-button',
    });
    expect(active(result.state, 'player').heldItemId).toBeNull();
    expect(result.state.phase).toBe('replacement');
    expect(result.state.pendingReplacement).toEqual({
      side: 'player',
      reason: 'forced-switch',
    });

    const after = applyAction(
      result.state,
      { type: 'switch', partyIndex: 1 },
      started.content,
      constantRng(1),
    );
    expect(after.state.player.activeIndex).toBe(1);
    expect(after.state.phase).toBe('active');
  });

  it('does not activate for a status move, without a bench, or on a fainting hit', () => {
    const statusStarted = multiBattle({
      player: [
        partyMon({ instanceId: 'player-1', item: 'eject-button' }),
        partyMon({ instanceId: 'player-2', speciesId: 'test-mid' }),
      ],
      opponent: [
        partyMon({ instanceId: 'opponent-1', moves: ['test-growl'] }),
      ],
    });
    const status = resolveTurn(
      statusStarted.state,
      { player: PASS, opponent: moveChoice('test-growl') },
      startedContent(statusStarted),
      constantRng(1),
    );
    expect(active(status.state, 'player').heldItemId).toBe('eject-button');
    expect(status.state.phase).toBe('active');

    const noBenchStarted = multiBattle({
      player: [partyMon({ instanceId: 'player-1', item: 'eject-button' })],
      opponent: [partyMon({ instanceId: 'opponent-1' })],
    });
    const noBench = resolveTurn(
      noBenchStarted.state,
      { player: PASS, opponent: moveChoice('test-tackle') },
      startedContent(noBenchStarted),
      constantRng(1),
    );
    expect(active(noBench.state, 'player').heldItemId).toBe('eject-button');

    const faintingStarted = multiBattle({
      player: [
        partyMon({
          instanceId: 'player-1',
          item: 'eject-button',
          hp: 20,
        }),
        partyMon({ instanceId: 'player-2', speciesId: 'test-mid' }),
      ],
      opponent: [
        partyMon({ instanceId: 'opponent-1', speciesId: 'test-strong' }),
      ],
    });
    const fainting = resolveTurn(
      faintingStarted.state,
      { player: PASS, opponent: moveChoice('test-tackle') },
      startedContent(faintingStarted),
      constantRng(1),
    );
    expect(active(fainting.state, 'player').fainted).toBe(true);
    expect(active(fainting.state, 'player').heldItemId).toBe('eject-button');
  });

  it('cancels the attacker self-switch when it activates against U-turn', () => {
    const started = multiBattle({
      player: [
        partyMon({
          instanceId: 'player-1',
          moves: ['u-turn'],
        }),
        partyMon({ instanceId: 'player-2', speciesId: 'test-mid' }),
      ],
      opponent: [
        partyMon({ instanceId: 'opponent-1', item: 'eject-button' }),
        partyMon({ instanceId: 'opponent-2', speciesId: 'test-mid' }),
      ],
    });
    const result = resolveTurn(
      started.state,
      { player: moveChoice('u-turn'), opponent: PASS },
      started.content,
      constantRng(1),
    );
    expect(eventOf(result.events, 'item-consumed')).toMatchObject({
      side: 'opponent',
      itemId: 'eject-button',
    });
    expect(result.state.opponent.activeIndex).toBe(1);
    expect(result.state.player.activeIndex).toBe(0);
    expect(result.state.phase).toBe('active');
  });
});

describe('Eject Pack', () => {
  it('switches out after a self-inflicted stat drop', () => {
    const started = multiBattle({
      player: [
        partyMon({
          instanceId: 'player-1',
          item: 'eject-pack',
          moves: ['test-self-lower'],
        }),
        partyMon({ instanceId: 'player-2', speciesId: 'test-mid' }),
      ],
      opponent: [partyMon({ instanceId: 'opponent-1' })],
    });
    const result = resolveTurn(
      started.state,
      { player: moveChoice('test-self-lower'), opponent: PASS },
      started.content,
      constantRng(1),
    );
    expect(eventOf(result.events, 'item-consumed')).toMatchObject({
      side: 'player',
      itemId: 'eject-pack',
    });
    expect(active(result.state, 'player').statStages.atk).toBe(-1);
    expect(result.state.phase).toBe('replacement');
    expect(result.state.pendingReplacement).toEqual({
      side: 'player',
      reason: 'self-switch',
    });

    const after = applyAction(
      result.state,
      { type: 'switch', partyIndex: 1 },
      started.content,
      constantRng(1),
    );
    expect(after.state.player.activeIndex).toBe(1);
    expect(after.state.phase).toBe('active');
  });

  it('switches out after an opponent-inflicted stat drop', () => {
    const started = multiBattle({
      player: [
        partyMon({ instanceId: 'player-1', item: 'eject-pack' }),
        partyMon({ instanceId: 'player-2', speciesId: 'test-mid' }),
      ],
      opponent: [
        partyMon({ instanceId: 'opponent-1', moves: ['test-growl'] }),
      ],
    });
    const result = resolveTurn(
      started.state,
      { player: PASS, opponent: moveChoice('test-growl') },
      started.content,
      constantRng(1),
    );
    expect(eventOf(result.events, 'item-consumed')?.itemId).toBe('eject-pack');
    expect(active(result.state, 'player').statStages.atk).toBe(-1);
    expect(result.state.phase).toBe('replacement');
    expect(result.state.pendingReplacement?.reason).toBe('forced-switch');
  });

  it('does not activate for Parting Shot or when no switch is available', () => {
    const partingShotStarted = multiBattle({
      player: [
        partyMon({ instanceId: 'player-1', item: 'eject-pack' }),
        partyMon({ instanceId: 'player-2', speciesId: 'test-mid' }),
      ],
      opponent: [
        partyMon({ instanceId: 'opponent-1', moves: ['parting-shot'] }),
      ],
    });
    const partingShot = resolveTurn(
      partingShotStarted.state,
      { player: PASS, opponent: moveChoice('parting-shot') },
      startedContent(partingShotStarted),
      constantRng(1),
    );
    expect(active(partingShot.state, 'player').heldItemId).toBe('eject-pack');
    expect(active(partingShot.state, 'player').statStages.atk).toBe(-1);
    expect(partingShot.state.pendingReplacement).toBeNull();
    expect(partingShot.state.phase).toBe('active');

    const noBenchStarted = multiBattle({
      player: [
        partyMon({
          instanceId: 'player-1',
          item: 'eject-pack',
          moves: ['test-self-lower'],
        }),
      ],
      opponent: [partyMon({ instanceId: 'opponent-1' })],
    });
    const noBench = resolveTurn(
      noBenchStarted.state,
      { player: moveChoice('test-self-lower'), opponent: PASS },
      startedContent(noBenchStarted),
      constantRng(1),
    );
    expect(active(noBench.state, 'player').heldItemId).toBe('eject-pack');
    expect(noBench.state.pendingReplacement).toBeNull();
  });

  it('switches out when Intimidate lowers its Attack on entry', () => {
    const started = multiBattle({
      player: [
        partyMon({ instanceId: 'player-1', item: 'eject-pack' }),
        partyMon({ instanceId: 'player-2', speciesId: 'test-mid' }),
      ],
      opponent: [
        partyMon({
          instanceId: 'opponent-1',
          speciesId: 'test-intimidate',
          extra: { abilityId: 'intimidate' },
        }),
      ],
    });
    expect(eventOf(started.events, 'item-consumed')).toMatchObject({
      side: 'player',
      itemId: 'eject-pack',
    });
    expect(active(started.state, 'player').heldItemId).toBeNull();
    expect(active(started.state, 'player').statStages.atk).toBe(-1);
    expect(started.state.phase).toBe('replacement');
    expect(started.state.pendingReplacement).toEqual({
      side: 'player',
      reason: 'forced-switch',
    });

    const after = applyAction(
      started.state,
      { type: 'switch', partyIndex: 1 },
      started.content,
      constantRng(1),
    );
    expect(after.state.player.activeIndex).toBe(1);
    expect(after.state.phase).toBe('active');
  });

  it('does not activate when the stat cannot drop further', () => {
    const started = multiBattle({
      player: [
        partyMon({
          instanceId: 'player-1',
          item: 'eject-pack',
          moves: ['test-self-lower'],
          extra: { statStages: { atk: -6 } },
        }),
        partyMon({ instanceId: 'player-2', speciesId: 'test-mid' }),
      ],
      opponent: [partyMon({ instanceId: 'opponent-1' })],
    });
    const result = resolveTurn(
      started.state,
      { player: moveChoice('test-self-lower'), opponent: PASS },
      started.content,
      constantRng(1),
    );
    expect(active(result.state, 'player').heldItemId).toBe('eject-pack');
    expect(result.state.pendingReplacement).toBeNull();
  });
});

describe('Float Stone', () => {
  it('halves the holder weight for low kick and grass knot', () => {
    for (const moveId of ['low-kick', 'grassy-knot'] as const) {
      const baseline = playerAttack({
        moveId,
        opponentSpecies: 'test-normal',
      });
      const withStone = playerAttack({
        moveId,
        opponentSpecies: 'test-normal',
        opponentExtra: { heldItemId: 'float-stone' },
      });
      expect(
        eventOf(withStone.events, 'damage')!.amount,
        moveId,
      ).toBeLessThan(eventOf(baseline.events, 'damage')!.amount);
      expect(active(withStone.state, 'opponent').heldItemId).toBe(
        'float-stone',
      );
    }
  });
});

function startedContent(value: {
  content: BattleContent;
}): BattleContent {
  return value.content;
}
