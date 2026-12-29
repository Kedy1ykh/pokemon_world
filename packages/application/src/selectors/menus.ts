import {
  PARTY_LIMIT,
  canLearnMoveByMachine,
  calculateInstanceStats,
  computeSummaryEvolutionOffers,
  fieldItemEffect,
  formChangeOptions,
  hasFieldItemEffect,
  isUniqueOwnedInstance,
  moveReminderMoveIds,
  type BagPocketId,
  type GameContent,
  type InstanceStats,
  type MoveCategory,
  type PokemonInstance,
  type PokemonStatus,
} from '@pokeworld/core';
import type { MenuCatalog } from '../menu/catalog';
import type { MenuScreen } from '../state/app-state';
import type { AppState } from '../state/app-state';
import { currentEvolutionContext } from '../gameplay/evolution-context';
import type { WorldCatalog } from '../world/catalog';

/** Why a pause/save/menu action is unavailable, as a code the UI localizes. */
export type MenuBlockReason =
  | 'busy'
  | 'not-in-world'
  | 'battle'
  | 'cutscene'
  | 'scripted'
  | 'no-save'
  | 'pending-write'
  | 'feature-unavailable';

export interface MenuAvailability {
  readonly available: boolean;
  readonly reason: MenuBlockReason | null;
}

function blocked(state: AppState): MenuBlockReason | null {
  if (state.busy) return 'busy';
  // Dialogue is a scripted beat: it pauses the overworld and refuses the hub.
  if (state.dialogue !== null) return 'scripted';
  return state.blockers[0] ?? null;
}

/** The pause hub may open only in the overworld with no active blocker. */
export function selectPauseAvailability(state: AppState): MenuAvailability {
  const reason = blocked(state);
  if (reason !== null) return { available: false, reason };
  if (
    state.phase !== 'overworld' ||
    state.world === null ||
    state.save === null
  ) {
    return { available: false, reason: 'not-in-world' };
  }
  const pauseOpen = state.menuStack[0] === 'pause';
  if (state.screen !== 'overworld' && !pauseOpen) {
    return { available: false, reason: 'not-in-world' };
  }
  if (state.world.transitioning) return { available: false, reason: 'busy' };
  return { available: true, reason: null };
}

/** Manual save shares the pause gate and also refuses a non-save pending write. */
export function selectSaveAvailability(state: AppState): MenuAvailability {
  const reason = blocked(state);
  if (reason !== null) return { available: false, reason };
  if (state.save === null || state.activeSlotId === null) {
    return { available: false, reason: 'no-save' };
  }
  if (state.phase !== 'overworld' && state.phase !== 'handoff') {
    return { available: false, reason: 'not-in-world' };
  }
  if (
    state.pendingWrite !== null &&
    state.pendingWrite.purpose !== 'save'
  ) {
    return { available: false, reason: 'pending-write' };
  }
  return { available: true, reason: null };
}

export const PAUSE_ENTRY_IDS = [
  'party',
  'pokedex',
  'bag',
  'storage',
  'map',
  'journal',
  'save',
  'settings',
  'exit',
] as const;
export type PauseEntryId = (typeof PAUSE_ENTRY_IDS)[number];
export const PAUSE_FOOTER_ENTRY_IDS = [
  'message-log',
  'credits',
] as const;
export type PauseFooterEntryId = (typeof PAUSE_FOOTER_ENTRY_IDS)[number];

export interface PauseEntry {
  readonly id: PauseEntryId | PauseFooterEntryId;
  readonly available: boolean;
  readonly reason: MenuBlockReason | null;
}

const featureFor = (
  state: AppState,
  id: PauseEntryId | 'message-log',
): boolean => {
  switch (id) {
    case 'map':
      return state.menuFeatures.map;
    case 'journal':
      return state.menuFeatures.journal;
    case 'message-log':
      return state.menuFeatures.messageLog;
    default:
      return true;
  }
};

/**
 * The pause hub entries. Map, Journal, and the Message Log stay visible but
 * disabled until their owning tickets flip the feature flag.
 */
export function selectPauseEntries(state: AppState): readonly PauseEntry[] {
  const basic = selectPauseAvailability(state);
  const save = selectSaveAvailability(state);
  const unavailable: MenuBlockReason | null = basic.available
    ? null
    : basic.reason;
  const entries: PauseEntry[] = [];
  for (const id of PAUSE_ENTRY_IDS) {
    if (id === 'save') {
      entries.push({ id, available: save.available, reason: save.reason });
      continue;
    }
    if (!featureFor(state, id)) {
      entries.push({ id, available: false, reason: 'feature-unavailable' });
      continue;
    }
    entries.push({ id, available: unavailable === null, reason: unavailable });
  }
  for (const id of PAUSE_FOOTER_ENTRY_IDS) {
    const enabled = id === 'message-log' ? featureFor(state, id) : true;
    entries.push({
      id,
      available: unavailable === null && enabled,
      reason:
        unavailable ?? (enabled ? null : 'feature-unavailable'),
    });
  }
  return entries;
}

export interface MenuMoveView {
  readonly moveId: string;
  readonly name: string;
  readonly type: string;
  readonly pp: number;
  readonly currentPp: number;
}

export interface MenuFormChangeView {
  readonly itemId: string;
  readonly formKey: string;
  readonly label: string;
}

export interface MenuMonView {
  readonly instanceId: string;
  readonly name: string;
  /** The saved nickname, or null when the species name is shown. */
  readonly nickname: string | null;
  readonly speciesName: string;
  readonly level: number;
  readonly types: readonly string[];
  readonly abilityName: string;
  readonly natureName: string;
  readonly gender: PokemonInstance['gender'];
  readonly heldItemId: string | null;
  readonly heldItemName: string | null;
  readonly currentHp: number;
  readonly maxHp: number | null;
  readonly status: PokemonStatus;
  readonly friendship: number;
  readonly experience: number;
  /** Accumulated recoil damage for a species with a recoil evolution rule. */
  readonly recoilDamage: number;
  /** True when the species or current form has a recoil evolution condition. */
  readonly showsRecoilCounter: boolean;
  readonly moves: readonly MenuMoveView[];
  readonly stats: InstanceStats['stats'] | null;
  readonly spriteUrl: string | null;
  /** True when the level-100 Party/summary Evolve action is available. */
  readonly canEvolve?: boolean;
  /** False for a Legendary/Mythical instance, which cannot be released. */
  readonly canRelease: boolean;
  readonly releaseBlockedReason: MenuMonReleaseBlock | null;
  /** Forms reachable from this mon with the owned form-change items. */
  readonly formChanges: readonly MenuFormChangeView[];
}

export type MenuMonReleaseBlock = 'unique';

export interface PartyView {
  readonly slots: readonly MenuMonView[];
  readonly emptySlots: number;
}

function monView(
  instance: PokemonInstance,
  game: GameContent,
  menu: MenuCatalog | undefined,
  ownedItemIds: readonly string[] = [],
  canEvolve = false,
  releaseBlockedReason: MenuMonReleaseBlock | null = null,
): MenuMonView {
  const content = game.progression;
  const formChangeItems =
    instance.heldItemId === null
      ? ownedItemIds
      : [...ownedItemIds, instance.heldItemId];
  const form = content.forms[instance.formKey];
  const species = content.species[instance.speciesId];
  const showsRecoilCounter = content.evolutionOutcomes.some(
    (outcome) =>
      (outcome.sourceFormKey === instance.formKey ||
        outcome.sourceFormKey === instance.speciesId) &&
      outcome.conditions.some((condition) => condition.kind === 'recoil-damage'),
  );
  let stats: InstanceStats['stats'] | null = null;
  let maxHp: number | null = null;
  if (form !== undefined) {
    try {
      const calculated = calculateInstanceStats(instance, content);
      stats = calculated.stats;
      maxHp = calculated.maxHp;
    } catch {
      stats = null;
      maxHp = null;
    }
  }
  return {
    instanceId: instance.id,
    name:
      instance.nickname !== null && instance.nickname.length > 0
        ? instance.nickname
        : species?.name ?? form?.label ?? instance.speciesId,
    nickname: instance.nickname,
    speciesName: species?.name ?? form?.label ?? instance.speciesId,
    level: instance.level,
    types: form?.types ?? [],
    abilityName:
      menu?.abilities[instance.abilityId]?.name ?? instance.abilityId,
    natureName: content.natures[instance.nature]?.name ?? instance.nature,
    gender: instance.gender,
    heldItemId: instance.heldItemId,
    heldItemName:
      instance.heldItemId === null
        ? null
        : menu?.items[instance.heldItemId]?.name ?? instance.heldItemId,
    currentHp: instance.currentHp,
    maxHp,
    status: instance.status,
    friendship: instance.friendship,
    experience: instance.experience,
    recoilDamage: instance.evolutionCounters.recoilDamage,
    showsRecoilCounter,
    moves: instance.moves.map((slot) => {
      const move = content.moves[slot.moveId];
      return {
        moveId: slot.moveId,
        name: move?.name ?? slot.moveId,
        type: move?.type ?? '',
        pp: move?.pp ?? 0,
        currentPp: slot.currentPp,
      };
    }),
    stats,
    spriteUrl: menu?.sprites[instance.formKey] ?? null,
    canEvolve,
    canRelease: releaseBlockedReason === null,
    releaseBlockedReason,
    formChanges: formChangeOptions(content, instance, formChangeItems).map(
      (option) => ({
        itemId: option.itemId,
        formKey: option.formKey,
        label: option.label,
      }),
    ),
  };
}

function ownedBagItemIds(save: AppState['save']): string[] {
  if (save === null) return [];
  return [
    ...save.bag.items.map((stack) => stack.itemId),
    ...save.bag.keyItems.map((stack) => stack.itemId),
  ];
}

export function selectPartyView(
  state: AppState,
  game: GameContent | undefined,
  menu?: MenuCatalog,
  world?: Pick<WorldCatalog, 'zonesById'>,
): PartyView | null {
  if (state.save === null || game === undefined) return null;
  const instances = state.save.party.instances;
  const evolvable = new Set(
    computeSummaryEvolutionOffers({
      snapshot: state.save,
      content: game,
      context: currentEvolutionContext(state, world),
    }).map((offer) => offer.instanceId),
  );
  const ownedItemIds = ownedBagItemIds(state.save);
  const save = state.save;
  return {
    slots: instances.map((instance) =>
      monView(
        instance,
        game,
        menu,
        ownedItemIds,
        evolvable.has(instance.id),
        isUniqueOwnedInstance(save, instance, game.save) ? 'unique' : null,
      ),
    ),
    emptySlots: Math.max(0, PARTY_LIMIT - instances.length),
  };
}

export type BagCategoryId =
  | 'medicine'
  | 'balls'
  | 'items'
  | 'tms'
  | 'berries'
  | 'key-items';

/** Why an item action is unavailable; the UI maps it to catalog text. */
export type BagItemDisabledReason =
  | 'not-holdable'
  | 'give-instead'
  | 'use-in-battle'
  | 'no-field-use'
  | 'use-from-party'
  | 'key-item';

export interface BagItemView {
  readonly itemId: string;
  readonly name: string;
  readonly quantity: number;
  readonly category: BagCategoryId;
  readonly pocket: BagPocketId;
  readonly canUse: boolean;
  readonly useReason: BagItemDisabledReason | null;
  readonly canGive: boolean;
  readonly giveReason: BagItemDisabledReason | null;
  readonly canToss: boolean;
  readonly tossReason: BagItemDisabledReason | null;
  /** Ether/Max Ether pick a move target and are used from the Party screen. */
  readonly requiresMoveTarget: boolean;
  /** The one move a TM teaches, or null for every other item. */
  readonly tmMoveId: string | null;
  /** Moves, mints, and ability/level items confirm before they are used. */
  readonly confirmUse: boolean;
}

export interface BagCategoryView {
  readonly id: BagCategoryId;
  readonly items: readonly BagItemView[];
}

export interface BagView {
  readonly categories: readonly BagCategoryView[];
  /** Kept for callers from M1; the TM pocket is now a real visible pocket. */
  readonly tmsHidden: boolean;
}

function classifyItem(
  itemId: string,
  menu: MenuCatalog | undefined,
): BagCategoryId {
  const info = menu?.items[itemId];
  if (info?.ball === true) return 'balls';
  if (itemId.endsWith('-berry')) return 'berries';
  if (info?.holdable === true) return 'items';
  if (info?.tm === true || itemId.startsWith('tm-')) return 'tms';
  if (fieldItemEffect(itemId)?.kind === 'evolution') return 'items';
  if (hasFieldItemEffect(itemId)) return 'medicine';
  return 'items';
}

/**
 * The Bag's pockets: medicine, balls, items, TMs, and key items. The TM
 * catalogue is a real reusable pocket; the remaining unavailable items still
 * land in `items` with every action explaining why it is unavailable.
 */
export function selectBagView(
  state: AppState,
  menu?: MenuCatalog,
): BagView | null {
  if (state.save === null) return null;
  const make = (
    itemId: string,
    quantity: number,
    category: BagCategoryId,
    keyItem: boolean,
    pocket: BagPocketId,
  ): BagItemView => {
    const info = menu?.items[itemId];
    const hasEffect = hasFieldItemEffect(itemId);
    const effect = fieldItemEffect(itemId);
    const requiresMoveTarget =
      effect !== null &&
      effect.kind === 'restore-pp' &&
      effect.scope === 'one';
    const tmMoveId =
      effect !== null && effect.kind === 'teach-move' ? effect.moveId : null;
    const confirmUse =
      effect !== null &&
      (effect.kind === 'teach-move' ||
        effect.kind === 'change-nature' ||
        effect.kind === 'ability-capsule' ||
        effect.kind === 'ability-patch' ||
        effect.kind === 'rare-candy');
    const holdable = info?.holdable === true;
    const isBall = info?.ball === true;
    const canUse = !keyItem && hasEffect && !requiresMoveTarget;
    const useReason: BagItemDisabledReason | null = canUse
      ? null
      : keyItem
        ? 'key-item'
        : requiresMoveTarget
          ? 'use-from-party'
          : isBall
            ? 'use-in-battle'
            : holdable
              ? 'give-instead'
              : 'no-field-use';
    const canGive = !keyItem && holdable;
    const giveReason: BagItemDisabledReason | null = canGive
      ? null
      : keyItem
        ? 'key-item'
        : 'not-holdable';
    return {
      itemId,
      name: info?.name ?? itemId,
      quantity,
      category,
      pocket,
      canUse,
      useReason,
      canGive,
      giveReason,
      canToss: !keyItem,
      tossReason: keyItem ? 'key-item' : null,
      requiresMoveTarget,
      tmMoveId,
      confirmUse,
    };
  };
  const byCategory: Record<BagCategoryId, BagItemView[]> = {
    medicine: [],
    balls: [],
    items: [],
    tms: [],
    berries: [],
    'key-items': [],
  };
  for (const stack of state.save.bag.items) {
    const category = classifyItem(stack.itemId, menu);
    byCategory[category].push(
      make(stack.itemId, stack.quantity, category, false, 'items'),
    );
  }
  for (const stack of state.save.bag.tms) {
    byCategory.tms.push(
      make(stack.itemId, stack.quantity, 'tms', false, 'tms'),
    );
  }
  for (const stack of state.save.bag.keyItems) {
    byCategory['key-items'].push(
      make(stack.itemId, stack.quantity, 'key-items', true, 'keyItems'),
    );
  }
  return {
    categories: [
      { id: 'medicine', items: byCategory.medicine },
      { id: 'balls', items: byCategory.balls },
      { id: 'items', items: byCategory.items },
      { id: 'tms', items: byCategory.tms },
      { id: 'berries', items: byCategory.berries },
      { id: 'key-items', items: byCategory['key-items'] },
    ],
    tmsHidden: false,
  };
}

export type MoveLearnSource = 'tm' | 'reminder';
export type MoveLearnTargetBlock = 'cannot-learn' | 'already-known';

/** One party target as the shared move-learning prompt presents it. */
export interface MoveLearnTargetView {
  readonly instanceId: string;
  readonly name: string;
  readonly canLearn: boolean;
  readonly reason: MoveLearnTargetBlock | null;
  readonly knownMoves: readonly MenuMoveView[];
}

/**
 * Party targets with current-form legality for a TM or Move Reminder move.
 * The UI only offers enabled targets; the core item rules still enforce the
 * same legality when the command resolves.
 */
export function selectMoveLearnTargets(
  state: AppState,
  game: GameContent | undefined,
  menu: MenuCatalog | undefined,
  moveId: string,
  source: MoveLearnSource,
): readonly MoveLearnTargetView[] {
  if (state.save === null || game === undefined) return [];
  return state.save.party.instances.map((instance) => {
    const view = monView(instance, game, menu);
    const legal =
      source === 'tm'
        ? canLearnMoveByMachine(game.progression, instance, moveId)
        : moveReminderMoveIds(game.progression, instance).includes(moveId);
    const known = instance.moves.some((slot) => slot.moveId === moveId);
    const reason: MoveLearnTargetBlock | null = known
      ? 'already-known'
      : !legal
        ? 'cannot-learn'
        : null;
    return {
      instanceId: instance.id,
      name: view.name,
      canLearn: reason === null,
      reason,
      knownMoves: view.moves,
    };
  });
}

/** One non-machine current-form learnset move offered by the Move Reminder. */
export interface MoveReminderMoveView {
  readonly moveId: string;
  readonly name: string;
  readonly type: string;
  readonly category: MoveCategory | null;
  readonly basePower: number | null;
  readonly accuracy: number | null;
  readonly pp: number;
  readonly known: boolean;
}

export function selectMoveReminderMoves(
  state: AppState,
  game: GameContent | undefined,
  instanceId: string,
): readonly MoveReminderMoveView[] {
  if (state.save === null || game === undefined) return [];
  const instance = state.save.party.instances.find(
    (candidate) => candidate.id === instanceId,
  );
  if (instance === undefined) return [];
  return moveReminderMoveIds(game.progression, instance).flatMap((moveId) => {
    const move = game.progression.moves[moveId];
    if (move === undefined) return [];
    return [
      {
        moveId,
        name: move.name,
        type: move.type,
        category: move.category ?? null,
        basePower: move.basePower ?? null,
        accuracy: move.accuracy ?? null,
        pp: move.pp,
        known: instance.moves.some((slot) => slot.moveId === moveId),
      },
    ];
  });
}

export interface StorageBoxView {
  readonly id: string;
  readonly name: string;
  readonly instances: readonly StorageMonView[];
  /** Total instance count in the saved box, before any search filter. */
  readonly size: number;
}

/** One boxed Pokémon with its index in the saved box order. */
export interface StorageMonView extends MenuMonView {
  readonly index: number;
}

export interface StorageBoxTargetView {
  readonly id: string;
  readonly name: string;
}

export interface StorageView {
  readonly party: readonly MenuMonView[];
  readonly boxes: readonly StorageBoxView[];
  /** Every box as a move destination, independent of the search filter. */
  readonly moveTargets: readonly StorageBoxTargetView[];
  readonly partyFull: boolean;
  readonly query: string;
  readonly totalInstances: number;
  readonly visibleInstances: number;
}

export function selectStorageView(
  state: AppState,
  game: GameContent | undefined,
  menu?: MenuCatalog,
  rawQuery = '',
): StorageView | null {
  if (state.save === null || game === undefined) return null;
  const save = state.save;
  const ownedItemIds = ownedBagItemIds(state.save);
  const query = rawQuery.trim().toLowerCase();
  const boxes = state.save.boxes.boxes.map((box) => {
    const instances = box.instances.map((instance, index) => ({
      ...monView(
        instance,
        game,
        menu,
        ownedItemIds,
        false,
        isUniqueOwnedInstance(save, instance, game.save) ? 'unique' : null,
      ),
      index,
    }));
    return {
      id: box.id,
      name: box.name,
      instances,
      size: box.instances.length,
    };
  });
  const allInstances = boxes.flatMap((box) => box.instances);
  const matches =
    query.length === 0
      ? boxes
      : boxes
          .map((box) => ({
            ...box,
            instances: box.instances.filter(
              (mon) =>
                mon.name.toLowerCase().includes(query) ||
                mon.speciesName.toLowerCase().includes(query),
            ),
          }))
          .filter((box) => box.instances.length > 0);
  return {
    party: state.save.party.instances.map((instance) =>
      monView(
        instance,
        game,
        menu,
        ownedItemIds,
        false,
        isUniqueOwnedInstance(save, instance, game.save) ? 'unique' : null,
      ),
    ),
    boxes: matches,
    moveTargets: boxes.map((box) => ({ id: box.id, name: box.name })),
    partyFull: state.save.party.instances.length >= PARTY_LIMIT,
    query,
    totalInstances: allInstances.length,
    visibleInstances: matches.reduce(
      (count, box) => count + box.instances.length,
      0,
    ),
  };
}

export interface SaveScreenView {
  readonly available: boolean;
  readonly reason: MenuBlockReason | null;
  readonly canRetry: boolean;
  readonly canExport: boolean;
  readonly canExit: boolean;
  readonly exportReason: MenuBlockReason | null;
  readonly exitReason: MenuBlockReason | null;
}

export function selectSaveScreen(state: AppState): SaveScreenView {
  const availability = selectSaveAvailability(state);
  const exportReason: MenuBlockReason | null = state.busy
    ? 'busy'
    : state.activeSlotId === null
      ? 'no-save'
      : null;
  const exitReason: MenuBlockReason | null = state.busy
    ? 'busy'
    : state.activeSlotId === null
      ? 'no-save'
      : (state.blockers[0] ?? null);
  return {
    available: availability.available,
    reason: availability.reason,
    canRetry:
      !state.busy &&
      state.pendingWrite !== null &&
      state.pendingWrite.purpose === 'save',
    canExport: exportReason === null,
    canExit: exitReason === null,
    exportReason,
    exitReason,
  };
}

/** The feature flag for a future pause-hub screen, for the owning ticket. */
export function menuScreenFeature(
  state: AppState,
  screen: MenuScreen,
): boolean {
  switch (screen) {
    case 'map':
      return state.menuFeatures.map;
    case 'journal':
      return state.menuFeatures.journal;
    case 'message-log':
      return state.menuFeatures.messageLog;
    default:
      return true;
  }
}
