import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BATTLE_HANDLER_REGISTRY,
  HANDLER_REGISTRY,
  TYPE_IDS,
  createBattleHandlerRegistry,
  itemRecordSchema,
  natureSchema,
  typeChartRowSchema,
  type AbilityRecord,
  type BattleCombatantInit,
  type BattleContent,
  type BattleHandlerImplementation,
  type BattleInit,
  type BattleRules,
  type BattleRng,
  type BattleSideInit,
  type FormAbilitySlot,
  type FormBaseStats,
  type FormRuntimeRecord,
  type ItemRecord,
  type MoveRecord,
  type Nature,
  type SpeciesRecord,
  type TypeChart,
  type TypeChartRow,
  type TypeEffectiveness,
  type TypeId,
} from '@pokeworld/core';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
const canonicalDir = path.join(repoRoot, 'content/pokemon/canonical');

function readCanonicalRecords(file: string): unknown[] {
  const parsed = JSON.parse(
    readFileSync(path.join(canonicalDir, file), 'utf8'),
  ) as { records: Record<string, unknown> };
  return Object.values(parsed.records);
}

export const REAL_TYPE_CHART: TypeChart = (() => {
  const chart = {} as Record<TypeId, TypeChartRow>;
  for (const raw of readCanonicalRecords('type-chart.json')) {
    const row = typeChartRowSchema.parse(raw);
    chart[row.id] = row;
  }
  return chart;
})();

export const REAL_NATURES: Readonly<Record<string, Nature>> = (() => {
  const natures: Record<string, Nature> = {};
  for (const raw of readCanonicalRecords('natures.json')) {
    const nature = natureSchema.parse(raw);
    natures[nature.id] = nature;
  }
  return natures;
})();

export const REAL_ITEMS: readonly ItemRecord[] = readCanonicalRecords(
  'items.json',
).map((raw) => itemRecordSchema.parse(raw));

export const REAL_BALLS: readonly (ItemRecord & {
  readonly ball: NonNullable<ItemRecord['ball']>;
})[] = REAL_ITEMS.filter(
  (
    item,
  ): item is ItemRecord & { readonly ball: NonNullable<ItemRecord['ball']> } =>
    item.ball !== undefined,
);

export function realBall(id: string): ItemRecord & {
  ball: NonNullable<ItemRecord['ball']>;
} {
  const ball = REAL_BALLS.find((item) => item.id === id);
  if (ball === undefined) throw new Error(`No real ball "${id}".`);
  return ball;
}

export const TEST_RULES: BattleRules = {
  id: 'gen-ix',
  generation: 9,
  format: 'singles',
  levelCap: 100,
  stats: { ivs: 31, evs: 0 },
  expShare: { alwaysOn: true },
  friendship: { starting: 70 },
  obedienceCap: null,
};

export const INERT_ABILITY_ID = 'battery';

const DEFAULT_STATS: FormBaseStats = {
  hp: 100,
  atk: 100,
  def: 100,
  spa: 100,
  spd: 100,
  spe: 100,
};

function titleCase(id: string): string {
  return id
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function makeAbility(
  id: string,
  name = titleCase(id),
  handlerId?: string,
): AbilityRecord {
  return handlerId === undefined
    ? { id, name, inertInSingles: true }
    : { id, name, handlerId };
}

export function makeForm(args: {
  key: string;
  speciesId?: string;
  types: readonly TypeId[];
  baseStats?: Partial<FormBaseStats>;
  abilitySlots?: readonly FormAbilitySlot[];
  abilityId?: string;
  weightKg?: number;
  design?: FormRuntimeRecord['design'];
}): FormRuntimeRecord {
  const speciesId = args.speciesId ?? args.key;
  const abilityId = args.abilityId ?? INERT_ABILITY_ID;
  return {
    key: args.key,
    speciesId,
    label: titleCase(args.key),
    types: [...args.types],
    baseStats: { ...DEFAULT_STATS, ...args.baseStats },
    abilitySlots: args.abilitySlots
      ? args.abilitySlots.map((slot) => ({ ...slot }))
      : [{ slot: 1, abilityId, hidden: false }],
    weightKg: args.weightKg ?? 100,
    assetKeys: {
      battle: `battle:${args.key}`,
      dex: `dex:${args.key}`,
      overworld: `overworld:${args.key}`,
    },
    design: args.design ?? {
      id: args.key,
      speciesId,
      kind: 'default',
      variantFlag: false,
      acquisition: { kind: 'wild' },
      switchRule: { kind: 'fixed' },
    },
  };
}

export function makeSpecies(args: {
  id: string;
  name?: string;
  catchRate?: number;
  baseExperience?: number;
  growthRate?: SpeciesRecord['growthRate'];
  isUltraBeast?: boolean;
  isLegendary?: boolean;
  isMythical?: boolean;
  isNfe?: boolean;
  formKeys?: readonly string[];
}): SpeciesRecord {
  const formKeys = args.formKeys ?? [args.id];
  return {
    id: args.id,
    dexNumber: 1,
    name: args.name ?? titleCase(args.id),
    generation: 9,
    isLegendary: args.isLegendary ?? false,
    isMythical: args.isMythical ?? false,
    isUltraBeast: args.isUltraBeast ?? false,
    isParadox: false,
    isBaby: false,
    ...(args.isNfe === undefined ? {} : { isNfe: args.isNfe }),
    growthRate: args.growthRate ?? 'medium-fast',
    baseExperience: args.baseExperience ?? 100,
    catchRate: args.catchRate ?? 45,
    baseFriendship: 70,
    genderRatio: null,
    defaultFormKey: formKeys[0]!,
    formKeys: [...formKeys],
  };
}

export interface MonSpec {
  id: string;
  types: readonly TypeId[];
  baseStats?: Partial<FormBaseStats>;
  abilityId?: string;
  abilitySlots?: readonly FormAbilitySlot[];
  catchRate?: number;
  isUltraBeast?: boolean;
  isNfe?: boolean;
  formKeys?: readonly string[];
  battleForms?: readonly {
    key: string;
    types: readonly TypeId[];
    baseStats?: Partial<FormBaseStats>;
    abilityId?: string;
  }[];
}

export function makeMon(spec: MonSpec): {
  species: SpeciesRecord;
  forms: FormRuntimeRecord[];
} {
  const battleFormKeys = (spec.battleForms ?? []).map((form) => form.key);
  const species = makeSpecies({
    id: spec.id,
    catchRate: spec.catchRate,
    isUltraBeast: spec.isUltraBeast,
    isNfe: spec.isNfe,
    formKeys: [spec.id, ...battleFormKeys],
  });
  const forms: FormRuntimeRecord[] = [
    makeForm({
      key: spec.id,
      types: spec.types,
      baseStats: spec.baseStats,
      abilityId: spec.abilityId,
      abilitySlots: spec.abilitySlots,
    }),
    ...(spec.battleForms ?? []).map((form) =>
      makeForm({
        key: form.key,
        speciesId: spec.id,
        types: form.types,
        baseStats: form.baseStats,
        abilityId: form.abilityId ?? spec.abilityId,
        design: {
          id: form.key,
          speciesId: spec.id,
          kind: 'battle',
          variantFlag: false,
          acquisition: { kind: 'derived' },
          switchRule: { kind: 'none' },
          battleForm: {
            baseFormKey: spec.id,
            trigger: { kind: 'ability', id: 'stance-change' },
          },
        },
      }),
    ),
  ];
  return { species, forms };
}

const TYPE_SPECIES: readonly TypeId[] = TYPE_IDS;

export const STANDARD_SPECIES: readonly SpeciesRecord[] = [
  ...TYPE_SPECIES.map(
    (type) => makeMon({ id: `test-${type}`, types: [type] }).species,
  ),
  makeMon({ id: 'test-strong', types: ['normal'], baseStats: { atk: 200, spa: 200 } })
    .species,
  makeMon({ id: 'test-fast', types: ['normal'], baseStats: { spe: 200 } }).species,
  makeMon({ id: 'test-slow', types: ['normal'], baseStats: { spe: 50 } }).species,
  makeMon({ id: 'test-frail', types: ['normal'], baseStats: { hp: 40 } }).species,
  makeMon({
    id: 'test-bulky',
    types: ['normal'],
    baseStats: { def: 200, spd: 200 },
  }).species,
  makeMon({
    id: 'test-former',
    types: ['normal'],
    battleForms: [
      {
        key: 'test-former-blade',
        types: ['steel', 'ghost'],
        baseStats: { atk: 200, spe: 150 },
      },
    ],
  }).species,
  makeMon({ id: 'test-ub', types: ['psychic'], isUltraBeast: true }).species,
];

export const STANDARD_FORMS: readonly FormRuntimeRecord[] = [
  ...TYPE_SPECIES.map(
    (type) => makeForm({ key: `test-${type}`, types: [type] }),
  ),
  makeForm({
    key: 'test-strong',
    types: ['normal'],
    baseStats: { atk: 200, spa: 200 },
  }),
  makeForm({ key: 'test-fast', types: ['normal'], baseStats: { spe: 200 } }),
  makeForm({ key: 'test-slow', types: ['normal'], baseStats: { spe: 50 } }),
  makeForm({ key: 'test-frail', types: ['normal'], baseStats: { hp: 40 } }),
  makeForm({ key: 'test-bulky', types: ['normal'], baseStats: { def: 200, spd: 200 } }),
  makeForm({ key: 'test-former', types: ['normal'] }),
  makeForm({
    key: 'test-former-blade',
    speciesId: 'test-former',
    types: ['steel', 'ghost'],
    baseStats: { atk: 200, spe: 150 },
    design: {
      id: 'test-former-blade',
      speciesId: 'test-former',
      kind: 'battle',
      variantFlag: false,
      acquisition: { kind: 'derived' },
      switchRule: { kind: 'none' },
      battleForm: {
        baseFormKey: 'test-former',
        trigger: { kind: 'ability', id: 'stance-change' },
      },
    },
  }),
  makeForm({ key: 'test-ub', types: ['psychic'] }),
];

export const STANDARD_ABILITIES: readonly AbilityRecord[] = [
  makeAbility(INERT_ABILITY_ID, 'Battery'),
];

export function makeMove(
  args: Partial<MoveRecord> & { id: string },
): MoveRecord {
  return {
    id: args.id,
    name: args.name ?? titleCase(args.id),
    type: args.type ?? 'normal',
    category: args.category ?? 'physical',
    target: args.target ?? 'normal',
    basePower: args.basePower ?? (args.category === 'status' ? null : 40),
    accuracy: args.accuracy === undefined ? 100 : args.accuracy,
    pp: args.pp ?? 20,
    priority: args.priority ?? 0,
    critStage: args.critStage ?? 0,
    flags: args.flags ? [...args.flags] : [],
    effect: args.effect ?? { kind: 'damage' },
  };
}

export const STANDARD_MOVES: readonly MoveRecord[] = [
  makeMove({ id: 'test-tackle' }),
  makeMove({ id: 'test-quick', priority: 1 }),
  makeMove({ id: 'test-fire-blast', type: 'fire', category: 'special', basePower: 90 }),
  makeMove({ id: 'test-water-gun', type: 'water', category: 'special', basePower: 90 }),
  makeMove({ id: 'test-electric-blast', type: 'electric', category: 'special', basePower: 90 }),
  makeMove({ id: 'test-ice-beam', type: 'ice', category: 'special', basePower: 90 }),
  makeMove({ id: 'test-rock-slide', type: 'rock', basePower: 75 }),
  makeMove({ id: 'test-earthquake', type: 'ground', basePower: 100 }),
  makeMove({
    id: 'test-drain',
    type: 'grass',
    basePower: 50,
    effect: { kind: 'drain', fraction: [1, 2] },
  }),
  makeMove({
    id: 'test-recoil',
    basePower: 50,
    effect: { kind: 'recoil', fraction: [1, 4] },
  }),
  makeMove({
    id: 'test-multi-2',
    basePower: 25,
    effect: { kind: 'multi-hit', min: 2, max: 2 },
  }),
  makeMove({
    id: 'test-multi-25',
    basePower: 25,
    effect: { kind: 'multi-hit', min: 2, max: 5 },
  }),
  makeMove({
    id: 'test-flinch',
    basePower: 40,
    effect: { kind: 'secondary', secondary: { chance: 100, flinch: true } },
  }),
  makeMove({
    id: 'test-burn-hit',
    basePower: 40,
    effect: { kind: 'secondary', secondary: { chance: 100, status: 'brn' } },
  }),
  makeMove({
    id: 'test-spore',
    category: 'status',
    basePower: null,
    effect: { kind: 'status', condition: 'slp' },
  }),
  makeMove({
    id: 'test-toxic',
    category: 'status',
    basePower: null,
    effect: { kind: 'status', condition: 'tox' },
  }),
  makeMove({
    id: 'test-thunder-wave',
    category: 'status',
    basePower: null,
    effect: { kind: 'status', condition: 'par' },
  }),
  makeMove({
    id: 'test-will-o-wisp',
    category: 'status',
    basePower: null,
    effect: { kind: 'status', condition: 'brn' },
  }),
  makeMove({
    id: 'test-poison',
    category: 'status',
    basePower: null,
    effect: { kind: 'status', condition: 'psn' },
  }),
  makeMove({
    id: 'test-freeze',
    category: 'status',
    basePower: null,
    effect: { kind: 'status', condition: 'frz' },
  }),
  makeMove({
    id: 'test-swords-dance',
    category: 'status',
    target: 'self',
    basePower: null,
    effect: { kind: 'stat-stage', boosts: { atk: 2 } },
  }),
  makeMove({
    id: 'test-growl',
    category: 'status',
    target: 'all-adjacent-foes',
    basePower: null,
    effect: { kind: 'stat-stage', boosts: { atk: -1 } },
  }),
  makeMove({
    id: 'test-recover',
    category: 'status',
    target: 'self',
    basePower: null,
    effect: { kind: 'heal', fraction: [1, 2] },
  }),
  makeMove({
    id: 'test-reflect',
    category: 'status',
    target: 'ally-side',
    basePower: null,
    effect: { kind: 'screen', screen: 'reflect' },
  }),
  makeMove({
    id: 'test-light-screen',
    category: 'status',
    target: 'ally-side',
    basePower: null,
    effect: { kind: 'screen', screen: 'light-screen' },
  }),
  makeMove({
    id: 'test-stealth-rock',
    category: 'status',
    target: 'foe-side',
    basePower: null,
    effect: { kind: 'hazard', hazard: 'stealth-rock' },
  }),
  makeMove({
    id: 'test-spikes',
    category: 'status',
    target: 'foe-side',
    basePower: null,
    effect: { kind: 'hazard', hazard: 'spikes' },
  }),
  makeMove({
    id: 'test-toxic-spikes',
    category: 'status',
    target: 'foe-side',
    basePower: null,
    effect: { kind: 'hazard', hazard: 'toxic-spikes' },
  }),
  makeMove({
    id: 'test-sticky-web',
    category: 'status',
    target: 'foe-side',
    basePower: null,
    effect: { kind: 'hazard', hazard: 'sticky-web' },
  }),
  makeMove({
    id: 'test-rain-dance',
    category: 'status',
    target: 'all',
    basePower: null,
    effect: { kind: 'weather', weather: 'rain' },
  }),
  makeMove({
    id: 'test-sunny-day',
    category: 'status',
    target: 'all',
    basePower: null,
    effect: { kind: 'weather', weather: 'sun' },
  }),
  makeMove({
    id: 'test-sandstorm',
    category: 'status',
    target: 'all',
    basePower: null,
    effect: { kind: 'weather', weather: 'sandstorm' },
  }),
  makeMove({
    id: 'test-snowscape',
    category: 'status',
    target: 'all',
    basePower: null,
    effect: { kind: 'weather', weather: 'snow' },
  }),
  makeMove({
    id: 'test-electric-terrain',
    category: 'status',
    target: 'all',
    basePower: null,
    effect: { kind: 'terrain', terrain: 'electric' },
  }),
  makeMove({
    id: 'test-grassy-terrain',
    category: 'status',
    target: 'all',
    basePower: null,
    effect: { kind: 'terrain', terrain: 'grassy' },
  }),
  makeMove({
    id: 'test-misty-terrain',
    category: 'status',
    target: 'all',
    basePower: null,
    effect: { kind: 'terrain', terrain: 'misty' },
  }),
  makeMove({
    id: 'test-psychic-terrain',
    category: 'status',
    target: 'all',
    basePower: null,
    effect: { kind: 'terrain', terrain: 'psychic' },
  }),
];

function indexById<T extends { id: string }>(
  records: readonly T[],
): Record<string, T> {
  const map: Record<string, T> = {};
  for (const record of records) map[record.id] = record;
  return map;
}

function indexForms(
  forms: readonly FormRuntimeRecord[],
): Record<string, FormRuntimeRecord> {
  const map: Record<string, FormRuntimeRecord> = {};
  for (const form of forms) map[form.key] = form;
  return map;
}

export interface TestContentOptions {
  rules?: BattleRules;
  typeChart?: TypeChart;
  natures?: Readonly<Record<string, Nature>>;
  moves?: readonly MoveRecord[];
  abilities?: readonly AbilityRecord[];
  items?: readonly ItemRecord[];
  species?: readonly SpeciesRecord[];
  forms?: readonly FormRuntimeRecord[];
  handlers?: readonly BattleHandlerImplementation[];
}

export function buildBattleContent(
  options: TestContentOptions = {},
): BattleContent {
  return {
    rules: options.rules ?? TEST_RULES,
    typeChart: options.typeChart ?? REAL_TYPE_CHART,
    natures: options.natures ?? REAL_NATURES,
    moves: indexById(options.moves ?? STANDARD_MOVES),
    abilities: indexById(options.abilities ?? STANDARD_ABILITIES),
    items: indexById(options.items ?? REAL_BALLS),
    species: indexById(options.species ?? STANDARD_SPECIES),
    forms: indexForms(options.forms ?? STANDARD_FORMS),
    // A content fixture with no explicit handlers stands in for the real
    // engine default: the production code-owned handler registry.
    handlers:
      options.handlers === undefined
        ? BATTLE_HANDLER_REGISTRY
        : createBattleHandlerRegistry(options.handlers),
    // Tests exercise the declaration/implementation diagnostics distinction;
    // the production app intentionally omits this build/validation metadata.
    handlerDeclarations: HANDLER_REGISTRY,
  };
}

export function makeCombatant(
  args: Partial<BattleCombatantInit> & {
    instanceId: string;
    speciesId: string;
  },
): BattleCombatantInit {
  return {
    instanceId: args.instanceId,
    speciesId: args.speciesId,
    ...(args.formKey === undefined ? {} : { formKey: args.formKey }),
    ...(args.nickname === undefined ? {} : { nickname: args.nickname }),
    level: args.level ?? 50,
    abilityId: args.abilityId ?? INERT_ABILITY_ID,
    natureId: args.natureId ?? 'hardy',
    gender: args.gender ?? 'genderless',
    ...(args.currentHp === undefined ? {} : { currentHp: args.currentHp }),
    ...(args.status === undefined ? {} : { status: args.status }),
    ...(args.sleepTurns === undefined ? {} : { sleepTurns: args.sleepTurns }),
    ...(args.toxicCounter === undefined
      ? {}
      : { toxicCounter: args.toxicCounter }),
    moves: args.moves ?? [{ moveId: 'test-tackle' }],
    ...(args.heldItemId === undefined ? {} : { heldItemId: args.heldItemId }),
    ...(args.statStages === undefined ? {} : { statStages: args.statStages }),
    ...(args.volatiles === undefined ? {} : { volatiles: args.volatiles }),
    ...(args.critStage === undefined ? {} : { critStage: args.critStage }),
    ...(args.display === undefined ? {} : { display: args.display }),
  };
}

export function makeSide(
  party: readonly BattleCombatantInit[],
  options: Partial<BattleSideInit> = {},
): BattleSideInit {
  return {
    ...(options.trainerName === undefined
      ? {}
      : { trainerName: options.trainerName }),
    ...(options.trainerKind === undefined
      ? {}
      : { trainerKind: options.trainerKind }),
    party,
    ...(options.activeIndex === undefined
      ? {}
      : { activeIndex: options.activeIndex }),
  };
}

export function makeItem(
  args: Partial<ItemRecord> & { id: string },
): ItemRecord {
  return {
    id: args.id,
    name: args.name ?? titleCase(args.id),
    holdable: args.holdable ?? false,
    consumable: args.consumable ?? true,
    behavior: args.behavior ?? { kind: 'inert' },
    ...(args.tm === undefined ? {} : { tm: args.tm }),
    ...(args.ball === undefined ? {} : { ball: args.ball }),
  };
}

export function sequenceRng(values: readonly number[]): BattleRng {
  let index = 0;
  return {
    nextInt: (maxExclusive: number): number => {
      if (index >= values.length) {
        throw new Error(
          `Unexpected RNG draw (bound ${maxExclusive}); sequence exhausted.`,
        );
      }
      const value = values[index]!;
      index += 1;
      if (!Number.isInteger(value) || value < 0 || value >= maxExclusive) {
        throw new Error(
          `RNG value ${value} is outside [0, ${maxExclusive}).`,
        );
      }
      return value;
    },
  };
}

export function constantRng(value = 1): BattleRng {
  return {
    nextInt: (maxExclusive: number): number =>
      Math.max(0, Math.min(value, maxExclusive - 1)),
  };
}

export function throwingRng(): BattleRng {
  return {
    nextInt: (maxExclusive: number): number => {
      throw new Error(`Unexpected RNG draw (bound ${maxExclusive}).`);
    },
  };
}

export function makeBattleInit(args: {
  kind?: BattleInit['kind'];
  player: BattleInit['player'];
  opponent: BattleInit['opponent'];
  style?: BattleInit['style'];
  ai?: BattleInit['ai'];
  battleId?: string;
}): BattleInit {
  return {
    battleId: args.battleId ?? 'test-battle',
    kind: args.kind ?? 'wild',
    ...(args.style === undefined ? {} : { style: args.style }),
    player: args.player,
    opponent: args.opponent,
    ...(args.ai === undefined ? {} : { ai: args.ai }),
  };
}

export function singleBattle(args: {
  kind?: BattleInit['kind'];
  playerSpecies?: string;
  opponentSpecies?: string;
  playerMoves?: readonly string[];
  opponentMoves?: readonly string[];
  playerLevel?: number;
  opponentLevel?: number;
  playerHp?: number;
  opponentHp?: number;
  ai?: BattleInit['ai'];
  style?: BattleInit['style'];
  opponentTrainerName?: string;
  opponentTrainerKind?: BattleSideInit['trainerKind'];
  playerExtra?: Partial<BattleCombatantInit>;
  opponentExtra?: Partial<BattleCombatantInit>;
}): BattleInit {
  const kind = args.kind ?? 'wild';
  return makeBattleInit({
    kind,
    ...(args.ai === undefined ? {} : { ai: args.ai }),
    ...(args.style === undefined ? {} : { style: args.style }),
    player: makeSide([
      makeCombatant({
        instanceId: 'player-1',
        speciesId: args.playerSpecies ?? 'test-normal',
        level: args.playerLevel ?? 50,
        ...(args.playerHp === undefined ? {} : { currentHp: args.playerHp }),
        moves: (args.playerMoves ?? ['test-tackle']).map((moveId) => ({
          moveId,
        })),
        ...args.playerExtra,
      }),
    ]),
    opponent: makeSide(
      [
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: args.opponentSpecies ?? 'test-normal',
          level: args.opponentLevel ?? 50,
          ...(args.opponentHp === undefined
            ? {}
            : { currentHp: args.opponentHp }),
          moves: (args.opponentMoves ?? ['test-tackle']).map((moveId) => ({
            moveId,
          })),
          ...args.opponentExtra,
        }),
      ],
      {
        ...(kind === 'trainer'
          ? {
              trainerName: args.opponentTrainerName ?? 'Trainer Test',
              trainerKind: args.opponentTrainerKind ?? 'regular',
            }
          : {}),
      },
    ),
  });
}

export function overrideTypeChart(
  overrides: Partial<
    Record<TypeId, Partial<Record<TypeId, TypeEffectiveness>>>
  >,
): TypeChart {
  const chart = {} as Record<TypeId, TypeChartRow>;
  for (const type of TYPE_IDS) {
    chart[type] = {
      id: type,
      multipliers: { ...(overrides[type] ?? {}) },
    };
  }
  return chart;
}

export const REAL_MOVE_IDS = [
  'tackle',
  'ember',
  'water-gun',
  'absorb',
  'quick-attack',
  'thunder-shock',
  'rock-throw',
  'mud-slap',
] as const;

export { DEFAULT_STATS };
