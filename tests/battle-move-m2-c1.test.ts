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
  type BattleCombatantInit,
  type BattleContent,
  type BattleEvent,
  type BattleHandlerImplementation,
  type BattleState,
  type Combatant,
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
  makeSide,
  singleBattle,
} from './support/battle-fixtures';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const canonicalMoves = JSON.parse(
  readFileSync(path.join(repoRoot, 'content/pokemon/canonical/moves.json'), 'utf8'),
) as { records: Record<string, unknown> };
const CANONICAL_MOVES: readonly MoveRecord[] = Object.values(
  canonicalMoves.records,
).map((raw) => moveRecordSchema.parse(raw));

const TATSUGIRI = makeMon({
  id: 'tatsugiri',
  types: ['dragon', 'water'],
  battleForms: [
    {
      key: 'tatsugiri-droopy',
      types: ['dragon', 'water'],
    },
    {
      key: 'tatsugiri-stretchy',
      types: ['dragon', 'water'],
    },
  ],
});

const BRUTE = makeMon({
  id: 'test-brute',
  types: ['normal'],
  baseStats: { atk: 200, spa: 50 },
});

const MYSTIC = makeMon({
  id: 'test-mystic',
  types: ['normal'],
  baseStats: { atk: 50, spa: 200 },
});

const IMMUNE_MON = makeMon({
  id: 'test-immune-mon',
  types: ['water'],
  abilityId: 'test-immunity',
});

const SHEER_FORCE_MON = makeMon({
  id: 'test-sheer-force',
  types: ['normal'],
  abilityId: 'sheer-force',
});

const MIRROR_ARMOR_MON = makeMon({
  id: 'test-mirror-armor',
  types: ['normal'],
  abilityId: 'mirror-armor',
});

const ABILITY_RECORDS: readonly AbilityRecord[] = [
  makeAbility('sheer-force', 'Sheer Force', 'sheer-force'),
  makeAbility('mirror-armor', 'Mirror Armor', 'mirror-armor'),
  makeAbility('test-immunity', 'Test Immunity', 'test-immunity'),
];

const TEST_ABILITY_HANDLERS: readonly BattleHandlerImplementation[] = [
  {
    kind: 'ability',
    handlerId: 'test-immunity',
    hooks: {
      'move-immunity': (_ctx, event) => {
        event.immune = true;
      },
    },
  },
];

const CONTENT: BattleContent = buildBattleContent({
  moves: [...STANDARD_MOVES, ...CANONICAL_MOVES],
  abilities: [...STANDARD_ABILITIES, ...ABILITY_RECORDS],
  items: [...REAL_ITEMS],
  species: [
    ...STANDARD_SPECIES,
    TATSUGIRI.species,
    BRUTE.species,
    MYSTIC.species,
    IMMUNE_MON.species,
    SHEER_FORCE_MON.species,
    MIRROR_ARMOR_MON.species,
  ],
  forms: [
    ...STANDARD_FORMS,
    ...TATSUGIRI.forms,
    ...BRUTE.forms,
    ...MYSTIC.forms,
    ...IMMUNE_MON.forms,
    ...SHEER_FORCE_MON.forms,
    ...MIRROR_ARMOR_MON.forms,
  ],
  handlers: [...BATTLE_HANDLER_IMPLEMENTATIONS, ...TEST_ABILITY_HANDLERS],
});

const PASS: BattleChoice = { type: 'none' };

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

function combatant(
  instanceId: string,
  speciesId: string,
  moves: readonly string[],
  extra: Partial<BattleCombatantInit> = {},
): BattleCombatantInit {
  return makeCombatant({
    instanceId,
    speciesId,
    moves: moves.map((moveId) => ({ moveId })),
    ...extra,
  });
}

function startBattle(
  playerParty: readonly BattleCombatantInit[],
  opponentParty: readonly BattleCombatantInit[],
): BattleState {
  return createBattle(
    makeBattleInit({
      player: makeSide(playerParty),
      opponent: makeSide(opponentParty),
    }),
    CONTENT,
    constantRng(1),
  ).state;
}

function start(
  args: Parameters<typeof singleBattle>[0],
): BattleState {
  return createBattle(singleBattle(args), CONTENT, constantRng(1)).state;
}

type TurnResult = ReturnType<typeof resolveTurn>;

function choice(
  value: BattleChoice | string,
): BattleChoice {
  return typeof value === 'string' ? move(value) : value;
}

function takeTurn(
  state: BattleState,
  player: BattleChoice | string,
  opponent: BattleChoice | string = PASS,
  rng = constantRng(1),
): TurnResult {
  return resolveTurn(
    state,
    { player: choice(player), opponent: choice(opponent) },
    CONTENT,
    rng,
  );
}

function activeOf(
  state: BattleState,
  side: 'player' | 'opponent',
): Combatant {
  const sideState = side === 'player' ? state.player : state.opponent;
  return sideState.party[sideState.activeIndex]!;
}

function damageEvents(
  result: TurnResult,
  side: 'player' | 'opponent',
  moveId?: string,
): Extract<BattleEvent, { kind: 'damage' }>[] {
  return result.events.filter(
    (event): event is Extract<BattleEvent, { kind: 'damage' }> =>
      event.kind === 'damage' &&
      event.side === side &&
      (moveId === undefined || event.moveId === moveId),
  );
}

function eventKinds(result: TurnResult): BattleEvent['kind'][] {
  return result.events.map((event) => event.kind);
}

function hasVolatile(
  combatant: Combatant,
  id: string,
): boolean {
  return combatant.volatiles.some((volatile) => volatile.id === id);
}

function levels(
  combatant: Combatant,
  stat: keyof Combatant['statStages'],
): number {
  return combatant.statStages[stat];
}

describe('batch move-c1: self stat changes, fixed damage, and protection', () => {
  it('minimize raises evasion and lets minimize-flagged moves bypass accuracy and double damage', () => {
    const minimizedState = start({
      playerMoves: ['stomp'],
      opponentMoves: ['minimize', 'tackle'],
      opponentSpecies: 'test-water',
    });
    const setup = takeTurn(minimizedState, PASS, 'minimize');
    const minimized = activeOf(setup.state, 'opponent');
    expect(levels(minimized, 'evasion')).toBe(2);
    expect(hasVolatile(minimized, 'minimize')).toBe(true);

    const controlState = start({
      playerMoves: ['stomp'],
      opponentMoves: ['tackle'],
      opponentSpecies: 'test-water',
    });
    const doubled = takeTurn(setup.state, 'stomp', PASS, constantRng(99));
    const normal = takeTurn(controlState, 'stomp', PASS, constantRng(99));
    expect(eventKinds(doubled)).toContain('damage');
    expect(
      damageEvents(doubled, 'opponent', 'stomp')[0]!.amount,
    ).toBeGreaterThan(damageEvents(normal, 'opponent', 'stomp')[0]!.amount);
  });

  it('overheat deals damage and lowers the user Special Attack by two', () => {
    const state = start({
      playerMoves: ['overheat'],
      opponentSpecies: 'test-water',
    });
    const result = takeTurn(state, 'overheat');
    expect(damageEvents(result, 'opponent', 'overheat')).toHaveLength(1);
    expect(levels(activeOf(result.state, 'player'), 'spa')).toBe(-2);
  });

  it('no retreat raises every stat, traps the user, and fails when repeated', () => {
    const state = startBattle(
      [
        combatant('player-1', 'test-normal', ['no-retreat']),
        combatant('player-2', 'test-normal', ['tackle']),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const first = takeTurn(state, 'no-retreat');
    const user = activeOf(first.state, 'player');
    expect(user.statStages).toMatchObject({
      atk: 1,
      def: 1,
      spa: 1,
      spd: 1,
      spe: 1,
    });
    expect(hasVolatile(user, 'no-retreat')).toBe(true);

    const blockedSwitch = resolveTurn(
      first.state,
      {
        player: { type: 'switch', partyIndex: 1 },
        opponent: PASS,
      },
      CONTENT,
      constantRng(1),
    );
    expect(
      blockedSwitch.events.some(
        (event) =>
          event.kind === 'action-rejected' && event.reason === 'trapped',
      ),
    ).toBe(true);

    const second = takeTurn(first.state, 'no-retreat');
    expect(eventKinds(second)).toContain('move-failed');
    expect(levels(activeOf(second.state, 'player'), 'atk')).toBe(1);
  });

  it('night shade deals damage equal to the user level and respects Ghost immunity', () => {
    const state = start({
      playerMoves: ['night-shade'],
      opponentSpecies: 'test-water',
      playerLevel: 50,
    });
    const hit = takeTurn(state, 'night-shade');
    expect(damageEvents(hit, 'opponent', 'night-shade')[0]!.amount).toBe(50);

    const immuneState = start({
      playerMoves: ['night-shade'],
      opponentSpecies: 'test-normal',
    });
    const immune = takeTurn(immuneState, 'night-shade');
    expect(eventKinds(immune)).toContain('move-immune');
    expect(damageEvents(immune, 'opponent', 'night-shade')).toHaveLength(0);
  });

  it('natures madness halves the targets current HP and never deals zero', () => {
    const state = start({
      playerMoves: ['natures-madness'],
      opponentSpecies: 'test-water',
    });
    const maxHp = activeOf(state, 'opponent').maxHp;
    const hit = takeTurn(state, 'natures-madness');
    expect(damageEvents(hit, 'opponent', 'natures-madness')[0]).toMatchObject({
      amount: Math.floor(maxHp / 2),
      remainingHp: maxHp - Math.floor(maxHp / 2),
    });

    const lowState = start({
      playerMoves: ['natures-madness'],
      opponentSpecies: 'test-water',
      opponentExtra: { currentHp: 1 },
    });
    const low = takeTurn(lowState, 'natures-madness');
    expect(damageEvents(low, 'opponent', 'natures-madness')[0]!.amount).toBe(1);
  });

  it('pain split averages both combatants HP', () => {
    const state = start({
      playerMoves: ['pain-split'],
      opponentSpecies: 'test-water',
      playerExtra: { currentHp: 10 },
    });
    const targetStart = activeOf(state, 'opponent').hp;
    const average = Math.floor((10 + targetStart) / 2);
    const result = takeTurn(state, 'pain-split');
    expect(activeOf(result.state, 'player').hp).toBe(average);
    expect(activeOf(result.state, 'opponent').hp).toBe(average);
    expect(damageEvents(result, 'opponent', 'pain-split')[0]!.amount).toBe(
      targetStart - average,
    );
  });

  it('mist blocks opposing stat drops but not the user side own self drops', () => {
    const state = start({
      playerMoves: ['mist', 'overheat'],
      opponentMoves: ['growl'],
      opponentSpecies: 'test-water',
      playerSpecies: 'test-water',
    });
    const protectedTurn = takeTurn(state, 'mist');
    const opponentGrowl = takeTurn(protectedTurn.state, PASS, 'growl');
    expect(levels(activeOf(opponentGrowl.state, 'player'), 'atk')).toBe(0);
    expect(
      opponentGrowl.state.player.effects.some((effect) => effect.id === 'mist'),
    ).toBe(true);

    const selfDrop = takeTurn(protectedTurn.state, 'overheat', PASS);
    expect(levels(activeOf(selfDrop.state, 'player'), 'spa')).toBe(-2);

    const webState = startBattle(
      [
        combatant('player-1', 'test-normal', ['mist']),
        combatant('player-2', 'test-water', ['tackle']),
      ],
      [combatant('opponent-1', 'test-normal', ['sticky-web'])],
    );
    const webTurn = takeTurn(webState, 'mist', 'sticky-web');
    const switched = resolveTurn(
      webTurn.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: PASS },
      CONTENT,
      constantRng(1),
    );
    expect(levels(activeOf(switched.state, 'player'), 'spe')).toBe(0);
  });

  it('payback doubles its power only after the target has already moved', () => {
    const afterTarget = start({
      playerSpecies: 'test-slow',
      playerMoves: ['payback'],
      opponentSpecies: 'test-fast',
      opponentMoves: ['tackle'],
    });
    const beforeTarget = start({
      playerSpecies: 'test-fast',
      playerMoves: ['payback'],
      opponentSpecies: 'test-slow',
      opponentMoves: ['tackle'],
    });
    const doubled = takeTurn(afterTarget, 'payback', 'tackle');
    const normal = takeTurn(beforeTarget, 'payback', 'tackle');
    expect(
      damageEvents(doubled, 'opponent', 'payback')[0]!.amount,
    ).toBeGreaterThan(
      damageEvents(normal, 'opponent', 'payback')[0]!.amount,
    );
  });
});

describe('batch move-c1: damage, type, and ability-ignoring handlers', () => {
  it('multi attack changes its type from the held memory item without consuming it', () => {
    const ghostMemory = start({
      playerMoves: ['multi-attack'],
      opponentSpecies: 'test-ghost',
      playerExtra: { heldItemId: 'ghost-memory' },
    });
    const hit = takeTurn(ghostMemory, 'multi-attack');
    expect(damageEvents(hit, 'opponent', 'multi-attack')).toHaveLength(1);
    expect(activeOf(hit.state, 'player').heldItemId).toBe('ghost-memory');

    const noMemory = start({
      playerMoves: ['multi-attack'],
      opponentSpecies: 'test-ghost',
    });
    const immune = takeTurn(noMemory, 'multi-attack');
    expect(eventKinds(immune)).toContain('move-immune');
    expect(damageEvents(immune, 'opponent', 'multi-attack')).toHaveLength(0);
  });

  it('natural gift uses the berry type and power, consumes the berry, and consumes it before accuracy', () => {
    const fire = start({
      playerMoves: ['natural-gift'],
      opponentSpecies: 'test-water',
      playerExtra: { heldItemId: 'cheri-berry' },
    });
    const electric = start({
      playerMoves: ['natural-gift'],
      opponentSpecies: 'test-water',
      playerExtra: { heldItemId: 'pecha-berry' },
    });
    const fireHit = takeTurn(fire, 'natural-gift');
    const electricHit = takeTurn(electric, 'natural-gift');
    expect(damageEvents(fireHit, 'opponent', 'natural-gift')).toHaveLength(1);
    expect(
      damageEvents(electricHit, 'opponent', 'natural-gift')[0]!.amount,
    ).toBeGreaterThan(
      damageEvents(fireHit, 'opponent', 'natural-gift')[0]!.amount,
    );
    expect(activeOf(fireHit.state, 'player').heldItemId).toBeNull();
    expect(activeOf(fireHit.state, 'player').consumedItemIds).toContain(
      'cheri-berry',
    );

    const nonBerry = start({
      playerMoves: ['natural-gift'],
      opponentSpecies: 'test-water',
      playerExtra: { heldItemId: 'leftovers' },
    });
    const failed = takeTurn(nonBerry, 'natural-gift');
    expect(eventKinds(failed)).toContain('move-failed');
    expect(activeOf(failed.state, 'player').heldItemId).toBe('leftovers');

    const evasive = start({
      playerMoves: ['natural-gift'],
      opponentSpecies: 'test-water',
      opponentExtra: { statStages: { evasion: 6 } },
      playerExtra: { heldItemId: 'cheri-berry' },
    });
    const missed = takeTurn(evasive, 'natural-gift', PASS, constantRng(99));
    expect(eventKinds(missed)).toContain('move-missed');
    expect(activeOf(missed.state, 'player').heldItemId).toBeNull();
  });

  it('nature power calls Tri Attack normally and Thunderbolt in Electric Terrain', () => {
    const noTerrain = start({
      playerMoves: ['nature-power'],
      opponentSpecies: 'test-water',
    });
    const tri = takeTurn(noTerrain, 'nature-power');
    expect(damageEvents(tri, 'opponent', 'tri-attack')).toHaveLength(1);

    const electric = start({
      playerMoves: ['electric-terrain', 'nature-power'],
      opponentSpecies: 'test-water',
    });
    const terrain = takeTurn(electric, 'electric-terrain');
    const bolt = takeTurn(terrain.state, 'nature-power');
    expect(damageEvents(bolt, 'opponent', 'thunderbolt')).toHaveLength(1);
  });

  it('photon geyser uses the higher offensive stat and ignores the target ability', () => {
    const physical = start({
      playerSpecies: 'test-brute',
      playerMoves: ['photon-geyser'],
      opponentSpecies: 'test-water',
    });
    const burnedPhysical = start({
      playerSpecies: 'test-brute',
      playerMoves: ['photon-geyser'],
      opponentSpecies: 'test-water',
      playerExtra: { status: 'brn' },
    });
    const special = start({
      playerSpecies: 'test-mystic',
      playerMoves: ['photon-geyser'],
      opponentSpecies: 'test-water',
    });
    const burnedSpecial = start({
      playerSpecies: 'test-mystic',
      playerMoves: ['photon-geyser'],
      opponentSpecies: 'test-water',
      playerExtra: { status: 'brn' },
    });
    const physicalHit = takeTurn(physical, 'photon-geyser');
    const burnedPhysicalHit = takeTurn(burnedPhysical, 'photon-geyser');
    const specialHit = takeTurn(special, 'photon-geyser');
    const burnedSpecialHit = takeTurn(burnedSpecial, 'photon-geyser');
    expect(
      damageEvents(burnedPhysicalHit, 'opponent', 'photon-geyser')[0]!.amount,
    ).toBeLessThan(
      damageEvents(physicalHit, 'opponent', 'photon-geyser')[0]!.amount,
    );
    expect(
      damageEvents(burnedSpecialHit, 'opponent', 'photon-geyser')[0]!.amount,
    ).toBe(
      damageEvents(specialHit, 'opponent', 'photon-geyser')[0]!.amount,
    );

    const immuneTarget = start({
      playerSpecies: 'test-brute',
      playerMoves: ['photon-geyser'],
      opponentSpecies: 'test-immune-mon',
      opponentExtra: { abilityId: 'test-immunity' },
    });
    const ignored = takeTurn(immuneTarget, 'photon-geyser');
    expect(damageEvents(ignored, 'opponent', 'photon-geyser')).toHaveLength(1);

    const controlMove = start({
      playerSpecies: 'test-brute',
      playerMoves: ['tackle'],
      opponentSpecies: 'test-immune-mon',
      opponentExtra: { abilityId: 'test-immunity' },
    });
    expect(eventKinds(takeTurn(controlMove, 'tackle'))).toContain(
      'move-immune',
    );
  });

  it('moongeist beam ignores the target ability', () => {
    const target = start({
      playerMoves: ['moongeist-beam'],
      opponentSpecies: 'test-immune-mon',
      opponentExtra: { abilityId: 'test-immunity' },
    });
    const hit = takeTurn(target, 'moongeist-beam');
    expect(damageEvents(hit, 'opponent', 'moongeist-beam')).toHaveLength(1);

    const control = start({
      playerMoves: ['tackle'],
      opponentSpecies: 'test-immune-mon',
      opponentExtra: { abilityId: 'test-immunity' },
    });
    expect(eventKinds(takeTurn(control, 'tackle'))).toContain('move-immune');
  });

  it('misty explosion faints the user, is boosted by Misty Terrain, and faints even when the hit is blocked', () => {
    const base = start({
      playerMoves: ['misty-explosion'],
      opponentSpecies: 'test-water',
    });
    const hit = takeTurn(base, 'misty-explosion');
    expect(damageEvents(hit, 'opponent', 'misty-explosion')).toHaveLength(1);
    expect(activeOf(hit.state, 'player').fainted).toBe(true);

    const terrain = start({
      playerMoves: ['misty-terrain', 'misty-explosion'],
      opponentSpecies: 'test-water',
    });
    const setTerrain = takeTurn(terrain, 'misty-terrain');
    const boosted = takeTurn(setTerrain.state, 'misty-explosion');
    expect(
      damageEvents(boosted, 'opponent', 'misty-explosion')[0]!.amount,
    ).toBeGreaterThan(damageEvents(hit, 'opponent', 'misty-explosion')[0]!.amount);

    const boostedUser = start({
      playerMoves: ['misty-explosion'],
      opponentSpecies: 'test-water',
      playerExtra: { statStages: { spa: 2 } },
    });
    const boostedHit = takeTurn(boostedUser, 'misty-explosion');
    expect(
      damageEvents(boostedHit, 'opponent', 'misty-explosion')[0]!.amount,
    ).toBeGreaterThan(damageEvents(hit, 'opponent', 'misty-explosion')[0]!.amount);

    const blocked = start({
      playerMoves: ['misty-explosion'],
      opponentSpecies: 'test-immune-mon',
      opponentExtra: { abilityId: 'test-immunity' },
    });
    const blockedHit = takeTurn(blocked, 'misty-explosion');
    expect(eventKinds(blockedHit)).toContain('move-immune');
    expect(activeOf(blockedHit.state, 'player').fainted).toBe(true);
  });

  it('order up boosts the commanded user from its Tatsugiri form and does nothing without it', () => {
    const commanded = (formKey: string) =>
      start({
        playerMoves: ['order-up'],
        playerExtra: {
          volatiles: [
            {
              id: 'commanded',
              sourceSide: 'opponent',
              sourceInstanceId: 'opponent-1',
            },
          ],
        },
        opponentSpecies: 'tatsugiri',
        opponentExtra: { formKey },
      });

    const droopy = takeTurn(commanded('tatsugiri-droopy'), 'order-up');
    expect(levels(activeOf(droopy.state, 'player'), 'def')).toBe(1);
    expect(levels(activeOf(droopy.state, 'player'), 'atk')).toBe(0);

    const stretchy = takeTurn(commanded('tatsugiri-stretchy'), 'order-up');
    expect(levels(activeOf(stretchy.state, 'player'), 'spe')).toBe(1);

    const base = takeTurn(commanded('tatsugiri'), 'order-up');
    expect(levels(activeOf(base.state, 'player'), 'atk')).toBe(1);

    const plain = takeTurn(
      start({ playerMoves: ['order-up'], opponentSpecies: 'test-water' }),
      'order-up',
    );
    expect(levels(activeOf(plain.state, 'player'), 'atk')).toBe(0);
    expect(levels(activeOf(plain.state, 'player'), 'def')).toBe(0);
    expect(levels(activeOf(plain.state, 'player'), 'spe')).toBe(0);

    const sheerForce = start({
      playerSpecies: 'test-sheer-force',
      playerMoves: ['order-up'],
      playerExtra: {
        abilityId: 'sheer-force',
        volatiles: [
          {
            id: 'commanded',
            sourceSide: 'opponent',
            sourceInstanceId: 'opponent-1',
          },
        ],
      },
      opponentSpecies: 'tatsugiri',
      opponentExtra: { formKey: 'tatsugiri-droopy' },
    });
    const sheer = takeTurn(sheerForce, 'order-up');
    expect(levels(activeOf(sheer.state, 'player'), 'def')).toBe(1);
    expect(
      damageEvents(sheer, 'opponent', 'order-up')[0]!.amount,
    ).toBeGreaterThan(
      damageEvents(droopy, 'opponent', 'order-up')[0]!.amount,
    );
  });

  it('pollen puff damages the opponent in a singles battle', () => {
    const state = start({
      playerMoves: ['pollen-puff'],
      opponentSpecies: 'test-water',
    });
    const before = activeOf(state, 'opponent').hp;
    const result = takeTurn(state, 'pollen-puff');
    expect(damageEvents(result, 'opponent', 'pollen-puff')).toHaveLength(1);
    expect(activeOf(result.state, 'opponent').hp).toBeLessThan(before);
  });
});

describe('batch move-c1: volatile, protection, and locking handlers', () => {
  it('mortal spin poisons the target and clears the user side hazards, unless Sheer Force suppresses it', () => {
    const state = start({
      playerMoves: ['mortal-spin'],
      opponentMoves: ['stealth-rock'],
      opponentSpecies: 'test-water',
    });
    const hazardTurn = takeTurn(state, PASS, 'stealth-rock');
    expect(hazardTurn.state.player.hazards['stealth-rock']).toBe(1);
    const spun = takeTurn(hazardTurn.state, 'mortal-spin');
    expect(damageEvents(spun, 'opponent', 'mortal-spin')).toHaveLength(1);
    expect(activeOf(spun.state, 'opponent').status).toBe('psn');
    expect(spun.state.player.hazards['stealth-rock']).toBe(0);

    const sheer = start({
      playerSpecies: 'test-sheer-force',
      playerMoves: ['mortal-spin'],
      playerExtra: { abilityId: 'sheer-force' },
      opponentMoves: ['stealth-rock'],
      opponentSpecies: 'test-water',
    });
    const sheerHazard = takeTurn(sheer, PASS, 'stealth-rock');
    const sheerSpin = takeTurn(sheerHazard.state, 'mortal-spin');
    expect(activeOf(sheerSpin.state, 'opponent').status).toBeNull();
    expect(sheerSpin.state.player.hazards['stealth-rock']).toBe(1);
  });

  it('octolock traps the target, drops its defenses each turn, and ends when its user leaves', () => {
    const state = startBattle(
      [
        combatant('player-1', 'test-normal', ['octolock']),
        combatant('player-2', 'test-normal', ['tackle']),
      ],
      [
        combatant('opponent-1', 'test-water', ['tackle']),
        combatant('opponent-2', 'test-water', ['tackle']),
      ],
    );
    const locked = takeTurn(state, 'octolock');
    const target = activeOf(locked.state, 'opponent');
    expect(hasVolatile(target, 'octolock')).toBe(true);
    expect(
      target.volatiles.find((volatile) => volatile.id === 'octolock')!.traps,
    ).toBe(true);
    expect(target.statStages.def).toBe(-1);
    expect(target.statStages.spd).toBe(-1);

    const switchAttempt = resolveTurn(
      locked.state,
      { player: PASS, opponent: { type: 'switch', partyIndex: 1 } },
      CONTENT,
      constantRng(1),
    );
    expect(
      switchAttempt.events.some(
        (event) =>
          event.kind === 'action-rejected' && event.reason === 'trapped',
      ),
    ).toBe(true);

    const left = resolveTurn(
      locked.state,
      { player: { type: 'switch', partyIndex: 1 }, opponent: PASS },
      CONTENT,
      constantRng(1),
    );
    expect(hasVolatile(activeOf(left.state, 'opponent'), 'octolock')).toBe(
      false,
    );

    const ghost = takeTurn(
      start({ playerMoves: ['octolock'], opponentSpecies: 'test-ghost' }),
      'octolock',
    );
    expect(eventKinds(ghost)).toContain('move-immune');
    expect(hasVolatile(activeOf(ghost.state, 'opponent'), 'octolock')).toBe(
      false,
    );
  });

  it('odor sleuth identifies a Ghost so Normal moves hit and ignore evasion', () => {
    const state = start({
      playerMoves: ['odor-sleuth', 'tackle'],
      opponentSpecies: 'test-ghost',
      opponentExtra: { statStages: { evasion: 6 } },
    });
    const control = takeTurn(state, 'tackle', PASS, constantRng(99));
    expect(eventKinds(control)).toContain('move-immune');

    const identifiedTurn = takeTurn(state, 'odor-sleuth');
    expect(
      hasVolatile(activeOf(identifiedTurn.state, 'opponent'), 'foresight'),
    ).toBe(true);
    const hit = takeTurn(
      identifiedTurn.state,
      'tackle',
      PASS,
      constantRng(99),
    );
    expect(damageEvents(hit, 'opponent', 'tackle')).toHaveLength(1);

    const again = takeTurn(identifiedTurn.state, 'odor-sleuth');
    expect(eventKinds(again)).toContain('move-failed');
  });

  it('obstruct blocks moves, drops a contact attacker Defense, and can fail consecutively', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['obstruct'])],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const blocked = takeTurn(state, 'obstruct', 'tackle');
    expect(eventKinds(blocked)).toContain('move-missed');
    expect(damageEvents(blocked, 'player')).toHaveLength(0);
    expect(levels(activeOf(blocked.state, 'opponent'), 'def')).toBe(-2);

    const consecutive = takeTurn(
      blocked.state,
      'obstruct',
      'tackle',
      constantRng(1),
    );
    expect(eventKinds(consecutive)).toContain('move-failed');
    expect(damageEvents(consecutive, 'player', 'tackle')).toHaveLength(1);

    const special = startBattle(
      [combatant('player-1', 'test-normal', ['obstruct'])],
      [combatant('opponent-1', 'test-water', ['water-gun'])],
    );
    const blockedSpecial = takeTurn(special, 'obstruct', 'water-gun');
    expect(damageEvents(blockedSpecial, 'player')).toHaveLength(0);
    expect(levels(activeOf(blockedSpecial.state, 'opponent'), 'def')).toBe(0);
  });

  it('parting shot lowers both attacking stats and switches out, failing when no drop lands', () => {
    const state = startBattle(
      [
        combatant('player-1', 'test-normal', ['parting-shot']),
        combatant('player-2', 'test-normal', ['tackle']),
      ],
      [combatant('opponent-1', 'test-normal', ['tackle'])],
    );
    const result = takeTurn(state, 'parting-shot');
    const target = activeOf(result.state, 'opponent');
    expect(target.statStages.atk).toBe(-1);
    expect(target.statStages.spa).toBe(-1);
    expect(result.state.phase).toBe('replacement');
    const switched = applyAction(
      result.state,
      { type: 'switch', partyIndex: 1 },
      CONTENT,
      constantRng(1),
    );
    expect(activeOf(switched.state, 'player').instanceId).toBe('player-2');

    const cappedState = startBattle(
      [
        combatant('player-1', 'test-normal', ['parting-shot']),
        combatant('player-2', 'test-normal', ['tackle']),
      ],
      [
        combatant('opponent-1', 'test-normal', ['tackle'], {
          statStages: { atk: -6, spa: -6 },
        }),
      ],
    );
    const capped = takeTurn(cappedState, 'parting-shot');
    expect(eventKinds(capped)).toContain('move-failed');
    expect(capped.state.phase).toBe('active');

    const mirrorState = startBattle(
      [
        combatant('player-1', 'test-normal', ['parting-shot']),
        combatant('player-2', 'test-normal', ['tackle']),
      ],
      [
        combatant('opponent-1', 'test-mirror-armor', ['tackle'], {
          abilityId: 'mirror-armor',
        }),
      ],
    );
    const mirrored = takeTurn(mirrorState, 'parting-shot');
    expect(activeOf(mirrored.state, 'opponent').statStages.atk).toBe(0);
    expect(activeOf(mirrored.state, 'player').statStages.atk).toBe(-1);
    expect(mirrored.state.phase).toBe('replacement');
  });

  it('perish song starts a three-turn timer for every active and repeats fail', () => {
    const state = startBattle(
      [
        combatant('player-1', 'test-normal', ['perish-song']),
        combatant('player-2', 'test-normal', ['tackle']),
      ],
      [
        combatant('opponent-1', 'test-water', ['tackle']),
        combatant('opponent-2', 'test-water', ['tackle']),
      ],
    );
    const first = takeTurn(state, 'perish-song');
    for (const side of ['player', 'opponent'] as const) {
      expect(hasVolatile(activeOf(first.state, side), 'perish-song')).toBe(
        true,
      );
    }
    const repeat = takeTurn(first.state, 'perish-song');
    expect(eventKinds(repeat)).toContain('move-failed');

    const oneTurnLeft = takeTurn(repeat.state, PASS, PASS).state;
    expect(activeOf(oneTurnLeft, 'player').fainted).toBe(false);
    expect(
      activeOf(oneTurnLeft, 'player').volatiles.find(
        (volatile) => volatile.id === 'perish-song',
      )!.turnsRemaining,
    ).toBe(1);

    const final = takeTurn(oneTurnLeft, PASS, PASS);
    expect(activeOf(final.state, 'player').fainted).toBe(true);
    expect(activeOf(final.state, 'opponent').fainted).toBe(true);
  });

  it('phantom force vanishes for a turn, then breaks protect and strikes on the next', () => {
    const state = startBattle(
      [combatant('player-1', 'test-fast', ['phantom-force'])],
      [
        combatant('opponent-1', 'test-water', ['tackle', 'detect'], {
          statStages: { spe: -6 },
        }),
      ],
    );
    const charge = takeTurn(state, 'phantom-force', 'tackle');
    expect(eventKinds(charge)).toContain('move-missed');
    expect(damageEvents(charge, 'player')).toHaveLength(0);
    expect(
      hasVolatile(activeOf(charge.state, 'player'), 'semi-invulnerable'),
    ).toBe(true);
    expect(activeOf(charge.state, 'player').lockedMove).not.toBeNull();

    const strike = takeTurn(charge.state, PASS, 'detect');
    expect(damageEvents(strike, 'opponent', 'phantom-force')).toHaveLength(1);
    expect(
      hasVolatile(activeOf(strike.state, 'player'), 'semi-invulnerable'),
    ).toBe(false);
    expect(
      hasVolatile(activeOf(strike.state, 'opponent'), 'protect'),
    ).toBe(false);
    expect(activeOf(strike.state, 'player').lockedMove).toBeNull();

    const evasive = startBattle(
      [combatant('player-1', 'test-fast', ['phantom-force'])],
      [
        combatant('opponent-1', 'test-water', ['tackle'], {
          statStages: { evasion: 6 },
        }),
      ],
    );
    const chargeAgain = takeTurn(evasive, 'phantom-force', PASS);
    expect(
      hasVolatile(activeOf(chargeAgain.state, 'player'), 'semi-invulnerable'),
    ).toBe(true);
    const missed = takeTurn(chargeAgain.state, PASS, PASS, constantRng(99));
    expect(eventKinds(missed)).toContain('move-missed');
    expect(
      hasVolatile(activeOf(missed.state, 'player'), 'semi-invulnerable'),
    ).toBe(false);
  });

  it('outrage locks the user for two turns and confuses it at the end', () => {
    const state = startBattle(
      [combatant('player-1', 'test-normal', ['outrage', 'tackle'])],
      [combatant('opponent-1', 'test-water', ['tackle'])],
    );
    const first = takeTurn(state, 'outrage', PASS, constantRng(0));
    expect(damageEvents(first, 'opponent', 'outrage')).toHaveLength(1);
    expect(hasVolatile(activeOf(first.state, 'player'), 'outrage')).toBe(true);
    expect(activeOf(first.state, 'player').lockedMove).not.toBeNull();

    const second = takeTurn(first.state, PASS, PASS, constantRng(0));
    expect(damageEvents(second, 'opponent', 'outrage')).toHaveLength(1);
    expect(hasVolatile(activeOf(second.state, 'player'), 'outrage')).toBe(
      false,
    );
    expect(hasVolatile(activeOf(second.state, 'player'), 'confusion')).toBe(
      true,
    );
    expect(activeOf(second.state, 'player').lockedMove).toBeNull();
  });
});

describe('batch move-c1: field-wide handlers', () => {
  it('mud sport halves Electric damage for five turns and fails while active', () => {
    const controlState = start({
      playerMoves: ['thunderbolt'],
      opponentSpecies: 'test-water',
    });
    const control = takeTurn(controlState, 'thunderbolt');

    const sportState = start({
      playerMoves: ['mud-sport', 'thunderbolt'],
      opponentSpecies: 'test-water',
    });
    const set = takeTurn(sportState, 'mud-sport');
    expect(
      set.state.field.fieldEffects.some((effect) => effect.id === 'mud-sport'),
    ).toBe(true);
    const reduced = takeTurn(set.state, 'thunderbolt');
    expect(
      damageEvents(reduced, 'opponent', 'thunderbolt')[0]!.amount,
    ).toBeLessThan(
      damageEvents(control, 'opponent', 'thunderbolt')[0]!.amount,
    );

    const againState = start({
      playerMoves: ['mud-sport'],
      opponentSpecies: 'test-water',
    });
    const activeSport = takeTurn(againState, 'mud-sport');
    const again = takeTurn(activeSport.state, 'mud-sport');
    expect(eventKinds(again)).toContain('move-failed');

    let expiring = takeTurn(againState, 'mud-sport').state;
    for (let turn = 0; turn < 4; turn += 1) {
      expiring = takeTurn(expiring, PASS, PASS).state;
    }
    expect(
      expiring.field.fieldEffects.some(
        (effect) => effect.id === 'mud-sport',
      ),
    ).toBe(false);
  });

  it('plasma fists makes later Normal moves Electric for the rest of the turn', () => {
    const normalControl = start({
      playerSpecies: 'test-ghost',
      playerMoves: ['tackle'],
      opponentSpecies: 'test-slow',
      opponentMoves: ['tackle'],
    });
    const control = takeTurn(normalControl, PASS, 'tackle');
    expect(eventKinds(control)).toContain('move-immune');
    expect(damageEvents(control, 'player')).toHaveLength(0);

    const plasmaState = start({
      playerSpecies: 'test-ghost',
      playerMoves: ['plasma-fists'],
      opponentSpecies: 'test-slow',
      opponentMoves: ['tackle'],
    });
    const plasma = takeTurn(plasmaState, 'plasma-fists', 'tackle');
    expect(damageEvents(plasma, 'opponent', 'plasma-fists')).toHaveLength(1);
    expect(damageEvents(plasma, 'player', 'tackle')).toHaveLength(1);
    expect(
      plasma.state.field.fieldEffects.some(
        (effect) => effect.id === 'ion-deluge',
      ),
    ).toBe(false);

    const nextTurn = takeTurn(plasma.state, PASS, 'tackle');
    expect(eventKinds(nextTurn)).toContain('move-immune');
    expect(damageEvents(nextTurn, 'player', 'tackle')).toHaveLength(0);
  });
});
