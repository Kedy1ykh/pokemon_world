import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ABILITY_HANDLER_IMPLEMENTATIONS,
  BATTLE_HANDLER_IMPLEMENTATIONS,
  BATTLE_HANDLER_REGISTRY,
  ITEM_HANDLER_IMPLEMENTATIONS,
  MOVE_HANDLER_IMPLEMENTATIONS,
  abilityRecordSchema,
  createBattle,
  formRuntimeRecordSchema,
  moveRecordSchema,
  resolveTurn,
  speciesRecordSchema,
  syncBattlePartyToSnapshot,
  transcriptMessages,
  type AbilityRecord,
  type BattleChoice,
  type BattleCombatantInit,
  type BattleContent,
  type BattleEvent,
  type BattleHandlerImplementation,
  type BattleRng,
  type BattleSideId,
  type BattleState,
  type FormRuntimeRecord,
  type MoveRecord,
  type SpeciesRecord,
} from '@pokeworld/core';
import {
  REAL_ITEMS,
  REAL_NATURES,
  REAL_TYPE_CHART,
  STANDARD_ABILITIES,
  STANDARD_FORMS,
  STANDARD_MOVES,
  STANDARD_SPECIES,
  TEST_RULES,
  buildBattleContent,
  constantRng,
  makeAbility,
  makeBattleInit,
  makeCombatant,
  makeMon,
  makeSide,
} from './support/battle-fixtures';
import {
  gameInstance,
  gameSnapshot,
  testGameContent,
} from './support/game-content';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const canonicalDir = path.join(repoRoot, 'content/pokemon/canonical');

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

function readFamilyRecords(
  family: string,
): Record<string, Record<string, unknown>> {
  return readJson<{ records: Record<string, Record<string, unknown>> }>(
    path.join(canonicalDir, family),
  ).records;
}

function readGenerationFamilyRecords(
  directory: string,
): Record<string, Record<string, unknown>> {
  const fullDir = path.join(canonicalDir, directory);
  const merged: Record<string, Record<string, unknown>> = {};
  for (const file of readdirSync(fullDir)
    .filter((name) => name.endsWith('.json'))
    .sort()) {
    Object.assign(merged, readJson<{ records: Record<string, Record<string, unknown>> }>(
      path.join(fullDir, file),
    ).records);
  }
  return merged;
}

const designFormRules = readJson<{
  records: readonly Record<string, unknown>[];
}>(path.join(repoRoot, 'content/pokemon/design/forms.json')).records;
const designFormById = new Map(
  designFormRules.map((rule) => [rule['id'] as string, rule]),
);
const canonicalForms = readGenerationFamilyRecords('forms');
/**
 * Apply the production hand-authored form overrides the same way the content
 * build does, so these battle tests use production form/ability facts.
 */
function applyFormOverrides(
  records: Record<string, Record<string, unknown>>,
): void {
  const overrideFile = path.join(
    repoRoot,
    'content/pokemon/overrides/forms.json',
  );
  if (!existsSync(overrideFile)) return;
  const overrides =
    readJson<{
      overrides?: readonly {
        readonly entity: string;
        readonly path: string;
        readonly operation: 'set' | 'remove';
        readonly value?: unknown;
      }[];
    }>(overrideFile).overrides ?? [];
  for (const override of overrides) {
    const record = records[override.entity];
    if (record === undefined) {
      throw new Error(
        `Form override targets unknown form "${override.entity}".`,
      );
    }
    const segments = override.path.split('.');
    let container: Record<string, unknown> = record;
    for (const segment of segments.slice(0, -1)) {
      const next = container[segment];
      if (typeof next !== 'object' || next === null || Array.isArray(next)) {
        throw new Error(
          `Form override path "${override.path}" is not a field path.`,
        );
      }
      container = next as Record<string, unknown>;
    }
    const leaf = segments[segments.length - 1]!;
    if (override.operation === 'remove') {
      delete container[leaf];
    } else {
      container[leaf] = override.value;
    }
  }
}
applyFormOverrides(canonicalForms);
const canonicalSpecies = readGenerationFamilyRecords('species');
const ALL_FORMS: readonly FormRuntimeRecord[] = Object.keys(canonicalForms)
  .sort()
  .map((key) => {
    const rule = designFormById.get(key);
    if (rule === undefined) throw new Error(`Missing form design rule ${key}.`);
    return formRuntimeRecordSchema.parse({
      ...canonicalForms[key],
      design: rule,
    });
  });
const ALL_SPECIES: readonly SpeciesRecord[] = Object.keys(canonicalSpecies)
  .sort()
  .map((key) => speciesRecordSchema.parse(canonicalSpecies[key]));
const ALL_ABILITIES: readonly AbilityRecord[] = Object.values(
  readFamilyRecords('abilities.json'),
).map((record) => abilityRecordSchema.parse(record));
const ALL_MOVES: readonly MoveRecord[] = Object.values(
  readFamilyRecords('moves.json'),
).map((record) => moveRecordSchema.parse(record));

const CONTENT: BattleContent = buildBattleContent({
  rules: TEST_RULES,
  typeChart: REAL_TYPE_CHART,
  natures: REAL_NATURES,
  moves: [...STANDARD_MOVES, ...ALL_MOVES],
  abilities: [...STANDARD_ABILITIES, ...ALL_ABILITIES],
  items: [...REAL_ITEMS],
  species: [...STANDARD_SPECIES, ...ALL_SPECIES],
  forms: [...STANDARD_FORMS, ...ALL_FORMS],
});

const pass: BattleChoice = { type: 'none' };

function move(moveId: string): BattleChoice {
  return { type: 'move', moveId };
}

function switchTo(partyIndex: number): BattleChoice {
  return { type: 'switch', partyIndex };
}

function mon(
  instanceId: string,
  speciesId: string,
  extra: Partial<BattleCombatantInit> = {},
): BattleCombatantInit {
  return makeCombatant({ instanceId, speciesId, ...extra });
}

function startBattle(options: {
  player: BattleCombatantInit | readonly BattleCombatantInit[];
  opponent?: BattleCombatantInit | readonly BattleCombatantInit[];
  content?: BattleContent;
  playerActiveIndex?: number;
}) {
  const playerParty = Array.isArray(options.player)
    ? [...options.player]
    : [options.player];
  const opponentParty =
    options.opponent === undefined
      ? [mon('opponent-1', 'test-normal')]
      : Array.isArray(options.opponent)
        ? [...options.opponent]
        : [options.opponent];
  const init = makeBattleInit({
    player: makeSide(
      playerParty,
      options.playerActiveIndex === undefined
        ? {}
        : { activeIndex: options.playerActiveIndex },
    ),
    opponent: makeSide(opponentParty),
  });
  return createBattle(init, options.content ?? CONTENT, constantRng(1));
}

function active(state: BattleState, side: BattleSideId) {
  const sideState = side === 'player' ? state.player : state.opponent;
  return sideState.party[sideState.activeIndex]!;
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

function resolve(
  state: BattleState,
  player: BattleChoice,
  opponent: BattleChoice,
  content: BattleContent = CONTENT,
  rng: BattleRng = constantRng(1),
) {
  return resolveTurn(
    state,
    { player, opponent },
    content,
    rng,
  );
}

function statAt50(base: number): number {
  return Math.floor(((2 * base + 31) * 50) / 100) + 5;
}

function maxHpAt50(base: number): number {
  return Math.floor(((2 * base + 31) * 50) / 100) + 50 + 10;
}

describe('weather-driven battle form triggers', () => {
  it('Forecast changes Castform with each weather and returns it to normal', () => {
    const created = startBattle({
      player: mon('player-1', 'castform', {
        abilityId: 'forecast',
        moves: [
          { moveId: 'test-sunny-day' },
          { moveId: 'test-rain-dance' },
          { moveId: 'test-snowscape' },
          { moveId: 'test-sandstorm' },
        ],
      }),
    });
    expect(active(created.state, 'player').formKey).toBe('castform');

    const sunny = resolve(created.state, move('test-sunny-day'), pass);
    expect(active(sunny.state, 'player')).toMatchObject({
      formKey: 'castform-sunny',
      types: ['fire'],
      abilityId: 'forecast',
    });
    expect(eventOf(sunny.events, 'form-changed')).toMatchObject({
      previousFormKey: 'castform',
      formKey: 'castform-sunny',
      message: 'Castform changed into Sunny Form!',
    });
    expect(transcriptMessages(sunny.events)).toContain(
      'Castform changed into Sunny Form!',
    );

    const rainy = resolve(sunny.state, move('test-rain-dance'), pass);
    expect(active(rainy.state, 'player')).toMatchObject({
      formKey: 'castform-rainy',
      types: ['water'],
    });

    const snowy = resolve(rainy.state, move('test-snowscape'), pass);
    expect(active(snowy.state, 'player')).toMatchObject({
      formKey: 'castform-snowy',
      types: ['ice'],
    });

    const normal = resolve(snowy.state, move('test-sandstorm'), pass);
    expect(active(normal.state, 'player')).toMatchObject({
      formKey: 'castform',
      types: ['normal'],
    });
  });

  it('Forecast reverts Castform when weather expires at the end of a turn', () => {
    const created = startBattle({
      player: mon('player-1', 'castform', {
        abilityId: 'forecast',
        moves: [{ moveId: 'test-sunny-day' }],
      }),
    });
    const sunny = resolve(created.state, move('test-sunny-day'), pass);
    expect(active(sunny.state, 'player').formKey).toBe('castform-sunny');
    let state = sunny.state;
    let events: BattleEvent[] = [];
    for (let turn = 0; turn < 10 && state.field.weather !== null; turn += 1) {
      const next = resolve(state, pass, pass);
      state = next.state;
      events = [...events, ...next.events];
    }
    expect(state.field.weather).toBeNull();
    expect(eventOf(events, 'weather-end')).toBeDefined();
    expect(active(state, 'player')).toMatchObject({
      formKey: 'castform',
      types: ['normal'],
    });
  });

  it('Flower Gift changes Cherrim in harsh sunlight and reverts it when sun ends', () => {
    const created = startBattle({
      player: mon('player-1', 'cherrim', {
        abilityId: 'flower-gift',
        moves: [{ moveId: 'test-sunny-day' }],
      }),
    });
    const sunny = resolve(created.state, move('test-sunny-day'), pass);
    expect(active(sunny.state, 'player')).toMatchObject({
      formKey: 'cherrim-sunshine',
      types: ['grass'],
      abilityId: 'flower-gift',
    });
    expect(eventOf(sunny.events, 'form-changed')).toMatchObject({
      previousFormKey: 'cherrim',
      formKey: 'cherrim-sunshine',
      message: 'Cherrim changed into Cherrim-Sunshine!',
    });
    let state = sunny.state;
    for (let turn = 0; turn < 10 && state.field.weather !== null; turn += 1) {
      state = resolve(state, pass, pass).state;
    }
    expect(state.field.weather).toBeNull();
    expect(active(state, 'player')).toMatchObject({
      formKey: 'cherrim',
      types: ['grass'],
    });
  });
});

describe('damage-interception battle form triggers', () => {
  it('Disguise blocks one damaging hit, busts Mimikyu and charges 1/8 max HP', () => {
    const created = startBattle({
      player: mon('player-1', 'mimikyu', {
        abilityId: 'disguise',
        moves: [{ moveId: 'test-tackle' }],
      }),
      opponent: mon('opponent-1', 'test-normal', {
        moves: [{ moveId: 'test-fire-blast' }],
      }),
    });
    const before = active(created.state, 'player');
    expect(before.formKey).toBe('mimikyu');
    const first = resolve(created.state, pass, move('test-fire-blast'));
    const after = active(first.state, 'player');
    expect(after.formKey).toBe('mimikyu-busted');
    expect(after.abilityId).toBe('disguise');
    expect(after.types).toEqual(['ghost', 'fairy']);
    expect(after.hp).toBe(
      before.hp - Math.max(1, Math.floor(before.maxHp / 8)),
    );
    expect(eventOf(first.events, 'form-changed')).toMatchObject({
      previousFormKey: 'mimikyu',
      formKey: 'mimikyu-busted',
      message: 'Mimikyu changed into Busted Form!',
    });

    const second = resolve(first.state, pass, move('test-fire-blast'));
    const afterSecond = active(second.state, 'player');
    expect(afterSecond.formKey).toBe('mimikyu-busted');
    expect(afterSecond.hp).toBeLessThan(after.hp);
  });

  it('Ice Face blocks a physical hit, moves Eiscue to Noice Face and restores it in snow', () => {
    const created = startBattle({
      player: mon('player-1', 'eiscue', {
        abilityId: 'ice-face',
        moves: [{ moveId: 'test-snowscape' }],
      }),
      opponent: mon('opponent-1', 'test-normal', {
        moves: [{ moveId: 'test-tackle' }],
      }),
    });
    const before = active(created.state, 'player');
    const blocked = resolve(created.state, pass, move('test-tackle'));
    const after = active(blocked.state, 'player');
    expect(after.formKey).toBe('eiscue-noice');
    expect(after.hp).toBe(before.hp);
    expect(after.abilityId).toBe('ice-face');
    expect(eventOf(blocked.events, 'form-changed')).toMatchObject({
      previousFormKey: 'eiscue',
      formKey: 'eiscue-noice',
      message: 'Eiscue changed into Noice Face!',
    });

    const snowy = resolve(blocked.state, move('test-snowscape'), pass);
    expect(snowy.state.field.weather?.kind).toBe('snow');
    expect(active(snowy.state, 'player')).toMatchObject({
      formKey: 'eiscue',
      types: ['ice'],
    });
  });

  it('Ice Face ignores special damage and does not change form', () => {
    const created = startBattle({
      player: mon('player-1', 'eiscue', {
        abilityId: 'ice-face',
        moves: [{ moveId: 'test-tackle' }],
      }),
      opponent: mon('opponent-1', 'test-normal', {
        moves: [{ moveId: 'test-water-gun' }],
      }),
    });
    const before = active(created.state, 'player');
    const hit = resolve(created.state, pass, move('test-water-gun'));
    const after = active(hit.state, 'player');
    expect(after.formKey).toBe('eiscue');
    expect(after.hp).toBeLessThan(before.hp);
  });
});

describe('move- and hit-driven battle form triggers', () => {
  it('Stance Change becomes Blade before a damaging move and preserves battle state', () => {
    const created = startBattle({
      player: mon('player-1', 'aegislash', {
        abilityId: 'stance-change',
        nickname: 'Slash',
        gender: 'male',
        status: 'par',
        heldItemId: 'leftovers',
        statStages: { atk: 2 },
        moves: [{ moveId: 'test-tackle', pp: 7, maxPp: 20 }],
      }),
      opponent: mon('opponent-1', 'test-normal'),
    });
    const before = active(created.state, 'player');
    expect(before.formKey).toBe('aegislash');
    expect(before.types).toEqual(['steel', 'ghost']);
    expect(before.hp).toBe(maxHpAt50(60));
    expect(before.stats.atk).toBe(statAt50(50));
    expect(before.stats.def).toBe(statAt50(140));

    const result = resolve(
      created.state,
      move('test-tackle'),
      pass,
      CONTENT,
      constantRng(50),
    );
    const after = active(result.state, 'player');
    expect(after).toMatchObject({
      formKey: 'aegislash-blade',
      abilityId: 'stance-change',
      types: ['steel', 'ghost'],
      status: 'par',
      heldItemId: 'leftovers',
      nickname: 'Slash',
      gender: 'male',
      hp: before.hp,
      maxHp: before.maxHp,
      statStages: before.statStages,
    });
    expect(after.stats.atk).toBe(statAt50(140));
    expect(after.stats.def).toBe(statAt50(50));
    expect(after.moves[0]).toMatchObject({ moveId: 'test-tackle', pp: 6 });
    expect(eventOf(result.events, 'form-changed')).toMatchObject({
      previousFormKey: 'aegislash',
      formKey: 'aegislash-blade',
      message: 'Slash changed into Blade Forme!',
    });
    expect(result.state.player.party).toHaveLength(1);
    expect(after.instanceId).toBe(before.instanceId);
  });

  it('Stance Change reverts Aegislash to Shield form when it switches out', () => {
    const created = startBattle({
      player: [
        mon('player-1', 'aegislash', {
          abilityId: 'stance-change',
          moves: [{ moveId: 'test-tackle' }],
        }),
        mon('player-2', 'test-normal'),
      ],
      opponent: mon('opponent-1', 'test-normal'),
    });
    const blade = resolve(created.state, move('test-tackle'), pass);
    expect(active(blade.state, 'player').formKey).toBe('aegislash-blade');
    const switched = resolve(blade.state, switchTo(1), pass);
    expect(switched.state.player.party[0]!.formKey).toBe('aegislash');
    expect(active(switched.state, 'player').instanceId).toBe('player-2');
  });

  it('Gulp Missile changes Cramorant to Gulping after Surf and retaliates when hit', () => {
    const created = startBattle({
      player: mon('player-1', 'cramorant', {
        abilityId: 'gulp-missile',
        moves: [{ moveId: 'surf' }],
      }),
      opponent: mon('opponent-1', 'test-bulky', {
        moves: [{ moveId: 'test-tackle' }],
      }),
    });
    const surfed = resolve(created.state, move('surf'), pass);
    expect(active(surfed.state, 'player').formKey).toBe('cramorant-gulping');
    expect(eventOf(surfed.events, 'form-changed')).toMatchObject({
      previousFormKey: 'cramorant',
      formKey: 'cramorant-gulping',
      message: 'Cramorant changed into Gulping Form!',
    });
    const attackerBefore = active(surfed.state, 'opponent');
    const hit = resolve(surfed.state, pass, move('test-tackle'));
    expect(active(hit.state, 'player').formKey).toBe('cramorant');
    const attackerAfter = active(hit.state, 'opponent');
    expect(attackerAfter.hp).toBe(
      attackerBefore.hp -
        Math.max(1, Math.floor(attackerBefore.maxHp / 4)),
    );
    expect(attackerAfter.statStages.def).toBe(-1);
  });

  it('Gulp Missile changes Cramorant to Gorging after Dive at half HP or less', () => {
    const created = startBattle({
      player: mon('player-1', 'cramorant', {
        abilityId: 'gulp-missile',
        currentHp: 70,
        moves: [{ moveId: 'dive' }],
      }),
      opponent: mon('opponent-1', 'test-normal', {
        moves: [{ moveId: 'test-tackle' }],
      }),
    });
    const charged = resolve(created.state, move('dive'), pass);
    expect(active(charged.state, 'player').formKey).toBe('cramorant');
    const attacked = resolve(charged.state, pass, pass);
    expect(active(attacked.state, 'player').formKey).toBe('cramorant-gorging');

    const hit = resolve(attacked.state, pass, move('test-tackle'));
    expect(active(hit.state, 'player').formKey).toBe('cramorant');
    expect(active(hit.state, 'opponent').status).toBe('par');
  });

  it('Relic Song changes Meloetta to Pirouette, can revert it, and rolls its sleep secondary', () => {
    const created = startBattle({
      player: mon('player-1', 'meloetta', {
        abilityId: 'serene-grace',
        moves: [{ moveId: 'relic-song' }],
      }),
      opponent: mon('opponent-1', 'test-bulky'),
    });
    const opponentBefore = active(created.state, 'opponent');
    const sung = resolve(created.state, move('relic-song'), pass);
    expect(active(sung.state, 'player')).toMatchObject({
      formKey: 'meloetta-pirouette',
      types: ['normal', 'fighting'],
      abilityId: 'serene-grace',
    });
    expect(active(sung.state, 'player').stats.atk).toBe(statAt50(128));
    expect(active(sung.state, 'opponent').hp).toBeLessThan(opponentBefore.hp);
    expect(active(sung.state, 'opponent').status).toBe('slp');
    expect(eventOf(sung.events, 'form-changed')).toMatchObject({
      previousFormKey: 'meloetta',
      formKey: 'meloetta-pirouette',
      message: 'Meloetta changed into Pirouette Forme!',
    });

    const again = resolve(sung.state, move('relic-song'), pass);
    expect(active(again.state, 'player')).toMatchObject({
      formKey: 'meloetta',
      types: ['normal', 'psychic'],
    });
  });

  it('Relic Song reverts Meloetta to Aria form when Meloetta switches out', () => {
    const created = startBattle({
      player: [
        mon('player-1', 'meloetta', {
          abilityId: 'serene-grace',
          moves: [{ moveId: 'relic-song' }],
        }),
        mon('player-2', 'test-normal'),
      ],
      opponent: mon('opponent-1', 'test-bulky'),
    });
    const sung = resolve(created.state, move('relic-song'), pass);
    expect(active(sung.state, 'player').formKey).toBe('meloetta-pirouette');
    const switched = resolve(sung.state, switchTo(1), pass);
    expect(switched.state.player.party[0]!.formKey).toBe('meloetta');
  });

  it('Relic Song leaves Meloetta unchanged when the move is immune', () => {
    const created = startBattle({
      player: mon('player-1', 'meloetta', {
        abilityId: 'serene-grace',
        moves: [{ moveId: 'relic-song' }],
      }),
      opponent: mon('opponent-1', 'test-ghost'),
    });
    const immune = resolve(created.state, move('relic-song'), pass);
    expect(active(immune.state, 'player').formKey).toBe('meloetta');
    expect(eventOf(immune.events, 'form-changed')).toBeUndefined();
  });
});

describe('end-of-turn battle form triggers', () => {
  it('Hunger Switch alternates Morpeko at the end of each turn', () => {
    const created = startBattle({
      player: mon('player-1', 'morpeko', {
        abilityId: 'hunger-switch',
      }),
    });
    const first = resolve(created.state, pass, pass);
    expect(active(first.state, 'player').formKey).toBe('morpeko-hangry');
    expect(eventOf(first.events, 'form-changed')).toMatchObject({
      previousFormKey: 'morpeko',
      formKey: 'morpeko-hangry',
      message: 'Morpeko changed into Hangry Mode!',
    });
    const second = resolve(first.state, pass, pass);
    expect(active(second.state, 'player').formKey).toBe('morpeko');
  });

  it('Schooling schools Wishiwashi at level 20 or higher and reverts at or below 25% HP', () => {
    const created = startBattle({
      player: mon('player-1', 'wishiwashi', {
        abilityId: 'schooling',
        moves: [{ moveId: 'test-tackle' }],
      }),
    });
    expect(active(created.state, 'player')).toMatchObject({
      formKey: 'wishiwashi-school',
      types: ['water'],
      abilityId: 'schooling',
    });
    expect(active(created.state, 'player').stats.atk).toBe(statAt50(140));

    const near = startBattle({
      player: mon('player-1', 'wishiwashi', {
        abilityId: 'schooling',
        currentHp: 31,
        moves: [{ moveId: 'test-tackle' }],
      }),
      opponent: mon('opponent-1', 'test-normal', {
        moves: [{ moveId: 'test-tackle' }],
      }),
    });
    expect(active(near.state, 'player').formKey).toBe('wishiwashi-school');
    const hit = resolve(near.state, pass, move('test-tackle'));
    const after = active(hit.state, 'player');
    expect(after.hp).toBeLessThanOrEqual(Math.floor(after.maxHp / 4));
    expect(after.formKey).toBe('wishiwashi');
    expect(after.stats.atk).toBe(statAt50(20));
  });

  it('Schooling does not school a level 19 Wishiwashi', () => {
    const created = startBattle({
      player: mon('player-1', 'wishiwashi', {
        abilityId: 'schooling',
        level: 19,
      }),
    });
    expect(active(created.state, 'player').formKey).toBe('wishiwashi');
    const after = resolve(created.state, pass, pass);
    expect(active(after.state, 'player').formKey).toBe('wishiwashi');
  });

  it('Shields Down changes Minior to Core at half HP or less and back when healed above half', () => {
    const created = startBattle({
      player: mon('player-1', 'minior', {
        abilityId: 'shields-down',
        currentHp: 60,
        moves: [{ moveId: 'test-recover' }],
      }),
    });
    expect(active(created.state, 'player')).toMatchObject({
      formKey: 'minior-core',
      types: ['rock', 'flying'],
      abilityId: 'shields-down',
    });
    expect(active(created.state, 'player').stats.atk).toBe(statAt50(100));
    const healed = resolve(created.state, move('test-recover'), pass);
    const after = active(healed.state, 'player');
    expect(after.hp).toBeGreaterThan(Math.floor(after.maxHp / 2));
    expect(after.formKey).toBe('minior');
    expect(after.stats.atk).toBe(statAt50(60));
  });

  it('Shields Down blocks status while Minior is in Meteor form', () => {
    const created = startBattle({
      player: mon('player-1', 'minior', {
        abilityId: 'shields-down',
      }),
      opponent: mon('opponent-1', 'test-normal', {
        moves: [{ moveId: 'test-spore' }],
      }),
    });
    const spored = resolve(created.state, pass, move('test-spore'));
    expect(active(spored.state, 'player').status).toBeNull();
    expect(active(spored.state, 'player').formKey).toBe('minior');
  });

  it.each([
    ['darmanitan', 'darmanitan-zen', ['fire', 'psychic'] as const],
    ['darmanitan-galar', 'darmanitan-galar-zen', ['ice', 'fire'] as const],
  ])(
    'Zen Mode changes %s at half HP or less and reverts it above half',
    (baseForm, zenForm, zenTypes) => {
      const created = startBattle({
        player: mon('player-1', 'darmanitan', {
          abilityId: 'zen-mode',
          formKey: baseForm,
          currentHp: 95,
          moves: [
            { moveId: 'test-tackle' },
            { moveId: 'test-recover' },
          ],
        }),
        opponent: mon('opponent-1', 'test-normal', {
          moves: [{ moveId: 'test-tackle' }],
        }),
      });
      expect(active(created.state, 'player').formKey).toBe(baseForm);
      const damaged = resolve(created.state, pass, move('test-tackle'));
      const zen = active(damaged.state, 'player');
      expect(zen.formKey).toBe(zenForm);
      expect(zen.types).toEqual([...zenTypes]);
      expect(zen.abilityId).toBe('zen-mode');
      if (baseForm === 'darmanitan') {
        expect(zen.stats.atk).toBe(statAt50(30));
        expect(zen.stats.spa).toBe(statAt50(140));
      }
      const healed = resolve(damaged.state, move('test-recover'), pass);
      expect(active(healed.state, 'player').formKey).toBe(baseForm);
    },
  );

  it('Power Construct changes Zygarde to Complete at half HP or less and keeps it above half', () => {
    expect(
      CONTENT.forms['zygarde']?.abilitySlots.some(
        (slot) => slot.abilityId === 'power-construct',
      ),
    ).toBe(true);
    const created = startBattle({
      player: mon('player-1', 'zygarde', {
        abilityId: 'power-construct',
        currentHp: 95,
        moves: [{ moveId: 'test-recover' }],
      }),
      opponent: mon('opponent-1', 'test-normal', {
        moves: [{ moveId: 'test-tackle' }],
      }),
    });
    const before = active(created.state, 'player');
    expect(before.formKey).toBe('zygarde');
    expect(before.maxHp).toBe(maxHpAt50(108));
    expect(before.abilityId).toBe('power-construct');
    expect(before.stats.spa).toBe(statAt50(81));
    expect(before.stats.spe).toBe(statAt50(95));

    const damaged = resolve(
      created.state,
      pass,
      move('test-tackle'),
    );
    const complete = active(damaged.state, 'player');
    const damageTaken = damaged.events
      .filter(
        (event): event is Extract<BattleEvent, { kind: 'damage' }> =>
          event.kind === 'damage' && event.side === 'player',
      )
      .reduce((total, event) => total + event.amount, 0);
    expect(complete.formKey).toBe('zygarde-complete');
    expect(complete.abilityId).toBe('power-construct');
    expect(complete.types).toEqual(['dragon', 'ground']);
    expect(complete.maxHp).toBe(maxHpAt50(216));
    expect(complete.hp).toBe(
      before.hp - damageTaken + (complete.maxHp - before.maxHp),
    );
    expect(complete.stats.spa).toBe(statAt50(91));
    expect(complete.stats.spe).toBe(statAt50(85));

    const healed = resolve(
      damaged.state,
      move('test-recover'),
      pass,
    );
    expect(active(healed.state, 'player').formKey).toBe('zygarde-complete');
  });
});

describe('engine form-change recomputation', () => {
  const shapeHandler: BattleHandlerImplementation = {
    kind: 'ability',
    handlerId: 'test-shape',
    hooks: {
      'switch-in': (context) => {
        context.changeForm(context.side, 'test-shape-blade');
      },
    },
  };
  const shapeMon = makeMon({
    id: 'test-shape',
    types: ['normal'],
    abilityId: 'test-shape',
    battleForms: [
      {
        key: 'test-shape-blade',
        types: ['steel', 'ghost'],
        baseStats: { atk: 200 },
        abilityId: 'battery',
      },
    ],
  });
  const shapeContent = buildBattleContent({
    rules: TEST_RULES,
    typeChart: REAL_TYPE_CHART,
    natures: REAL_NATURES,
    moves: [...STANDARD_MOVES, ...ALL_MOVES],
    abilities: [
      ...STANDARD_ABILITIES,
      ...ALL_ABILITIES,
      makeAbility('test-shape', 'Test Shape', 'test-shape'),
    ],
    items: [...REAL_ITEMS],
    species: [...STANDARD_SPECIES, ...ALL_SPECIES, shapeMon.species],
    forms: [...STANDARD_FORMS, ...ALL_FORMS, ...shapeMon.forms],
    handlers: [...BATTLE_HANDLER_IMPLEMENTATIONS, shapeHandler],
  });

  it('recomputes type, stats and ability from the new form', () => {
    const created = startBattle({
      content: shapeContent,
      player: mon('player-1', 'test-shape', {
        abilityId: 'test-shape',
      }),
    });
    const activeMon = active(created.state, 'player');
    expect(activeMon.formKey).toBe('test-shape-blade');
    expect(activeMon.types).toEqual(['steel', 'ghost']);
    expect(activeMon.stats.atk).toBe(statAt50(200));
    expect(activeMon.abilityId).toBe('battery');
    expect(eventOf(created.events, 'form-changed')?.formKey).toBe(
      'test-shape-blade',
    );
  });
});

describe('switch-out and held-item battle form triggers', () => {
  it('Zero to Hero turns Palafin into Hero when it switches out and keeps it across switch-ins', () => {
    const created = startBattle({
      player: [
        mon('player-1', 'palafin', {
          abilityId: 'zero-to-hero',
          moves: [{ moveId: 'test-tackle' }],
        }),
        mon('player-2', 'test-normal'),
      ],
      opponent: mon('opponent-1', 'test-normal'),
    });
    expect(active(created.state, 'player').formKey).toBe('palafin');
    const switched = resolve(created.state, switchTo(1), pass);
    const palafin = switched.state.player.party[0]!;
    expect(palafin).toMatchObject({
      formKey: 'palafin-hero',
      types: ['water'],
      abilityId: 'zero-to-hero',
    });
    expect(palafin.stats.atk).toBe(statAt50(160));
    expect(eventOf(switched.events, 'form-changed')).toMatchObject({
      previousFormKey: 'palafin',
      formKey: 'palafin-hero',
      message: 'Palafin changed into Hero Form!',
    });
    const back = resolve(switched.state, switchTo(0), pass);
    expect(active(back.state, 'player')).toMatchObject({
      instanceId: 'player-1',
      formKey: 'palafin-hero',
    });
  });

  it('Rusted Sword crowns Zacian at battle start while held', () => {
    const created = startBattle({
      player: mon('player-1', 'zacian', {
        abilityId: 'intrepid-sword',
        heldItemId: 'rusted-sword',
      }),
    });
    const crowned = active(created.state, 'player');
    expect(crowned).toMatchObject({
      formKey: 'zacian-crowned',
      types: ['fairy', 'steel'],
      abilityId: 'intrepid-sword',
      heldItemId: 'rusted-sword',
    });
    expect(crowned.stats.atk).toBe(statAt50(150));
    expect(crowned.stats.spe).toBe(statAt50(148));
    expect(crowned.hp).toBe(maxHpAt50(92));
    expect(eventOf(created.events, 'form-changed')).toMatchObject({
      previousFormKey: 'zacian',
      formKey: 'zacian-crowned',
      message: 'Zacian changed into Crowned Sword!',
    });

    const plain = startBattle({
      player: mon('player-1', 'zacian', { abilityId: 'intrepid-sword' }),
    });
    expect(active(plain.state, 'player').formKey).toBe('zacian');
    const wrongItem = startBattle({
      player: mon('player-1', 'zacian', {
        abilityId: 'intrepid-sword',
        heldItemId: 'rusted-shield',
      }),
    });
    expect(active(wrongItem.state, 'player').formKey).toBe('zacian');
  });

  it('Rusted Shield crowns Zamazenta when it enters battle with the item', () => {
    const created = startBattle({
      player: [
        mon('player-1', 'test-normal'),
        mon('player-2', 'zamazenta', {
          abilityId: 'dauntless-shield',
          heldItemId: 'rusted-shield',
        }),
      ],
      opponent: mon('opponent-1', 'test-normal'),
    });
    expect(active(created.state, 'player').instanceId).toBe('player-1');
    const switched = resolve(created.state, switchTo(1), pass);
    const crowned = active(switched.state, 'player');
    expect(crowned).toMatchObject({
      instanceId: 'player-2',
      formKey: 'zamazenta-crowned',
      types: ['fighting', 'steel'],
      abilityId: 'dauntless-shield',
      heldItemId: 'rusted-shield',
    });
    expect(crowned.stats.atk).toBe(statAt50(120));
    expect(crowned.stats.def).toBe(statAt50(140));
    expect(crowned.stats.spd).toBe(statAt50(140));
    expect(crowned.stats.spe).toBe(statAt50(128));
    expect(eventOf(switched.events, 'form-changed')).toMatchObject({
      previousFormKey: 'zamazenta',
      formKey: 'zamazenta-crowned',
      message: 'Zamazenta changed into Crowned Shield!',
    });
  });

  it('keeps Rusted Sword on Zacian when Knock Off hits', () => {
    const created = startBattle({
      player: mon('player-1', 'zacian', {
        abilityId: 'intrepid-sword',
        heldItemId: 'rusted-sword',
      }),
      opponent: mon('opponent-1', 'test-normal', {
        moves: [{ moveId: 'knock-off' }],
      }),
    });
    const knocked = resolve(created.state, pass, move('knock-off'));
    expect(active(knocked.state, 'player')).toMatchObject({
      formKey: 'zacian-crowned',
      heldItemId: 'rusted-sword',
    });
  });
});

const FORM_TRIGGER_ABILITY_IDS = [
  'disguise',
  'flower-gift',
  'forecast',
  'gulp-missile',
  'hunger-switch',
  'ice-face',
  'power-construct',
  'schooling',
  'shields-down',
  'stance-change',
  'zen-mode',
  'zero-to-hero',
] as const;
const FORM_TRIGGER_MOVE_IDS = ['relic-song'] as const;
const FORM_TRIGGER_ITEM_IDS = ['rusted-shield', 'rusted-sword'] as const;

describe('battle form trigger registration and persistence', () => {
  it('registers every assigned trigger handler with real runtime hooks', () => {
    expect(FORM_TRIGGER_ABILITY_IDS).toHaveLength(12);
    for (const handlerId of FORM_TRIGGER_ABILITY_IDS) {
      expect(
        BATTLE_HANDLER_REGISTRY.has('ability', handlerId),
        handlerId,
      ).toBe(true);
      expect(ABILITY_HANDLER_IMPLEMENTATIONS, handlerId).toContain(handlerId);
      expect(
        Object.keys(
          BATTLE_HANDLER_REGISTRY.get('ability', handlerId)?.hooks ?? {},
        ).length,
        handlerId,
      ).toBeGreaterThan(0);
    }
    for (const handlerId of FORM_TRIGGER_MOVE_IDS) {
      expect(
        BATTLE_HANDLER_REGISTRY.has('move', handlerId),
        handlerId,
      ).toBe(true);
      expect(MOVE_HANDLER_IMPLEMENTATIONS, handlerId).toContain(handlerId);
      expect(
        Object.keys(
          BATTLE_HANDLER_REGISTRY.get('move', handlerId)?.hooks ?? {},
        ).length,
        handlerId,
      ).toBeGreaterThan(0);
    }
    for (const handlerId of FORM_TRIGGER_ITEM_IDS) {
      expect(
        BATTLE_HANDLER_REGISTRY.has('item', handlerId),
        handlerId,
      ).toBe(true);
      expect(ITEM_HANDLER_IMPLEMENTATIONS, handlerId).toContain(handlerId);
      expect(
        Object.keys(
          BATTLE_HANDLER_REGISTRY.get('item', handlerId)?.hooks ?? {},
        ).length,
        handlerId,
      ).toBeGreaterThan(0);
    }
    expect(
      new Set([
        ...FORM_TRIGGER_ABILITY_IDS,
        ...FORM_TRIGGER_MOVE_IDS,
        ...FORM_TRIGGER_ITEM_IDS,
      ]).size,
    ).toBe(15);
  });

  it('resolves all 19 admitted battle forms to a registered trigger handler', () => {
    const battleForms = ALL_FORMS.filter(
      (form) => form.design.kind === 'battle',
    );
    expect(battleForms).toHaveLength(19);
    const triggerIds = new Set<string>();
    for (const form of battleForms) {
      const trigger = form.design.battleForm?.trigger;
      expect(trigger, form.key).toBeDefined();
      if (trigger === undefined) continue;
      triggerIds.add(`${trigger.kind}:${trigger.id}`);
      expect(
        BATTLE_HANDLER_REGISTRY.has(trigger.kind, trigger.id),
        `${form.key} -> ${trigger.id}`,
      ).toBe(true);
      if (trigger.kind === 'ability') {
        const baseFormKey = form.design.battleForm?.baseFormKey;
        const base =
          baseFormKey === undefined ? undefined : CONTENT.forms[baseFormKey];
        expect(base, `${form.key} base form`).toBeDefined();
        expect(
          base?.abilitySlots.some((slot) => slot.abilityId === trigger.id),
          `${form.key} -> base ${baseFormKey} must carry ${trigger.id}`,
        ).toBe(true);
      } else if (trigger.kind === 'move') {
        expect(ALL_MOVES.some((entry) => entry.id === trigger.id)).toBe(true);
      } else {
        expect(REAL_ITEMS.some((entry) => entry.id === trigger.id)).toBe(true);
      }
    }
    expect(triggerIds.size).toBe(15);
  });

  it('keeps Busted Mimikyu across a switch-out', () => {
    const created = startBattle({
      player: [
        mon('player-1', 'mimikyu', { abilityId: 'disguise' }),
        mon('player-2', 'test-normal'),
      ],
      opponent: mon('opponent-1', 'test-normal', {
        moves: [{ moveId: 'test-fire-blast' }],
      }),
    });
    const busted = resolve(created.state, pass, move('test-fire-blast'));
    expect(active(busted.state, 'player').formKey).toBe('mimikyu-busted');
    const switched = resolve(busted.state, switchTo(1), pass);
    expect(switched.state.player.party[0]!.formKey).toBe('mimikyu-busted');
  });

  it('does not copy a battle form from battle state into a saved instance', () => {
    const created = startBattle({
      player: mon('player-1', 'aegislash', {
        abilityId: 'stance-change',
        moves: [{ moveId: 'test-tackle' }],
      }),
    });
    const blade = resolve(created.state, move('test-tackle'), pass);
    expect(active(blade.state, 'player').formKey).toBe('aegislash-blade');
    const baseInstance = gameInstance(testGameContent(), {
      id: 'player-1',
      speciesId: 'species-a',
    });
    const snapshot = gameSnapshot({
      party: [
        {
          ...baseInstance,
          speciesId: 'aegislash',
          formKey: 'aegislash',
          abilityId: 'stance-change',
          moves: [{ moveId: 'test-tackle', currentPp: 20 }],
        },
      ],
    });
    const synced = syncBattlePartyToSnapshot(snapshot, blade.state);
    expect(synced.party.instances[0]).toMatchObject({
      id: 'player-1',
      speciesId: 'aegislash',
      formKey: 'aegislash',
    });
    expect(synced.party.instances[0]!.formKey).not.toBe('aegislash-blade');
  });
});
