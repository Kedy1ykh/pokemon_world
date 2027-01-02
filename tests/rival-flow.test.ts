import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAppController,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadGymCatalog,
  loadQuestCatalog,
  loadRivalCatalog,
  loadServiceCatalog,
  loadWorldCatalog,
  type AppController,
  type DialogueCatalog,
  type GymCatalog,
  type QuestCatalog,
  type RivalCatalog,
  type ServiceCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  experienceForLevel,
  maxHpAtLevel,
  replaceSaveBody,
  resolveRivalBattleRoster,
  rivalBattleState,
  startingMoveIds,
  validateSaveSnapshot,
  type BattleContent,
  type GameContent,
  type LocationState,
  type PokemonInstance,
  type RivalStarter,
  type SaveSnapshot,
} from '@pokeworld/core';
import { cleanupTempDirs } from './support/content-fixtures';
import {
  createMemorySaveService,
  type MemorySaveServiceHandle,
} from './support/memory-save-service';
import { buildSaveFixture } from './support/save-fixture';
import { zeroRandom } from './support/save-facts';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const WEN_FLAG = 'world.rival.wren-0.won';
const STARTER_TOWN: LocationState = {
  zoneId: 'hearthplain',
  subAreaId: 'starter-town',
  anchorId: 'starter-town-archive-door',
};

const WREN_BADGES = [
  'hearthplain-badge',
  'glimmerwood-badge',
  'sunscar-badge',
  'frostveil-badge',
  'skyreach-badge',
  'harborline-badge',
  'cinder-caldera-badge',
  'cinderworks-badge',
] as const;

/**
 * Wren's remaining milestones from #40. The anchor is the walkable tile next
 * to Wren's hub placement, so the test can turn and interact in one step.
 */
const WREN_LATER_BATTLES = [
  {
    id: 'rival-wren-2',
    badgeCount: 2,
    level: 16,
    zoneId: 'harborline',
    subAreaId: 'market-port',
    anchorId: 'at-20-20',
    approach: 'right',
    scriptId: 'wren-battle-2-script',
    winFlag: 'world.rival.wren-2.won',
    prize: 1600,
  },
  {
    id: 'rival-wren-4',
    badgeCount: 4,
    level: 27,
    zoneId: 'cinderworks',
    subAreaId: 'industrial-town',
    anchorId: 'at-20-20',
    approach: 'right',
    scriptId: 'wren-battle-4-script',
    winFlag: 'world.rival.wren-4.won',
    prize: 2700,
  },
  {
    id: 'rival-wren-6',
    badgeCount: 6,
    level: 39,
    zoneId: 'cinder-caldera',
    subAreaId: 'hot-springs-town',
    anchorId: 'at-20-20',
    approach: 'right',
    scriptId: 'wren-battle-6-script',
    winFlag: 'world.rival.wren-6.won',
    prize: 3900,
  },
  {
    id: 'rival-wren-8',
    badgeCount: 8,
    level: 55,
    zoneId: 'spireward',
    subAreaId: 'crown',
    anchorId: 'at-23-13',
    approach: 'left',
    scriptId: 'wren-battle-8-script',
    winFlag: 'world.rival.wren-8.won',
    prize: 5500,
  },
] as const;

type WrenLaterBattle = (typeof WREN_LATER_BATTLES)[number];

const WREN_WIN_FLAGS = [
  WEN_FLAG,
  ...WREN_LATER_BATTLES.map((battle) => battle.winFlag),
] as const;

/** A level-100 party strong enough to take on Wren's later teams. */
const STRONG_TEAM = [
  {
    speciesId: 'garchomp',
    nature: 'jolly',
    moves: ['outrage', 'earthquake', 'stone-edge', 'iron-head'],
  },
  {
    speciesId: 'dragonite',
    nature: 'adamant',
    moves: ['outrage', 'earthquake', 'extreme-speed', 'fire-blast'],
  },
  {
    speciesId: 'metagross',
    nature: 'adamant',
    moves: ['meteor-mash', 'zen-headbutt', 'earthquake', 'iron-head'],
  },
] as const;

interface StrongMember {
  readonly speciesId: string;
  readonly formKey: string;
  readonly level: number;
  readonly experience: number;
  readonly abilityId: string;
  readonly nature: string;
  readonly gender: 'male' | 'female' | 'genderless';
  readonly currentHp: number;
  readonly moves: readonly { readonly moveId: string; readonly currentPp: number }[];
}

let content: ProductionSaveContent;
let world: WorldCatalog;
let dialogue: DialogueCatalog;
let services: ServiceCatalog;
let quests: QuestCatalog;
let gyms: GymCatalog;
let rivals: RivalCatalog;
let game: GameContent;
let battleContent: BattleContent;
let strongMembers: readonly StrongMember[];

beforeAll(async () => {
  content = await loadProductionSaveContent();
  const session = content.session;
  [world, dialogue, services, quests, gyms, rivals, game, battleContent] =
    await Promise.all([
      loadWorldCatalog(session),
      loadDialogueCatalog(session),
      loadServiceCatalog(session),
      loadQuestCatalog(session),
      loadGymCatalog(session),
      loadRivalCatalog(session),
      loadGameplayContent(session),
      loadBattleContent(session),
    ]);
  strongMembers = await Promise.all(
    STRONG_TEAM.map(async (entry) => {
      const species = await content.session.getSpecies(entry.speciesId);
      const form = await content.session.getForm(species.defaultFormKey);
      const level = 100;
      const ability =
        [...form.abilitySlots]
          .filter((slot) => !slot.hidden)
          .sort((left, right) => left.slot - right.slot)[0] ??
        form.abilitySlots[0];
      if (ability === undefined) {
        throw new Error(`No ability for ${entry.speciesId}.`);
      }
      return {
        speciesId: entry.speciesId,
        formKey: form.key,
        level,
        experience: experienceForLevel(species.growthRate, level),
        abilityId: ability.abilityId,
        nature: entry.nature,
        gender: species.genderRatio === null ? 'genderless' : 'male',
        currentHp: maxHpAtLevel(
          form.baseStats.hp,
          level,
          content.catalog.battleRules.ivs,
          content.catalog.battleRules.evs,
        ),
        moves: entry.moves.map((moveId) => {
          const move = battleContent.moves[moveId];
          if (move === undefined) throw new Error(`Missing move ${moveId}.`);
          return { moveId, currentPp: move.pp };
        }),
      };
    }),
  );
}, 180000);

afterAll(cleanupTempDirs);

async function until(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('The expected rival battle state was not reached.');
}

function createController(memory: MemorySaveServiceHandle): AppController {
  let counter = 0;
  return createAppController({
    save: memory.service,
    catalog: content.catalog,
    facts: content.facts,
    clock: { now: () => new Date(FIXED_NOW) },
    random: zeroRandom(),
    ids: { next: (prefix) => `${prefix}-${++counter}` },
    world,
    dialogue,
    services,
    quests,
    gyms,
    rivals,
    game,
    battleContent: async () => battleContent,
  });
}

function boostStarter(snapshot: SaveSnapshot, level: number): SaveSnapshot {
  const starter = snapshot.party.instances[0]!;
  const facts = content.catalog.factsById[starter.speciesId]!;
  const boosted: PokemonInstance = {
    ...starter,
    level,
    experience: experienceForLevel(facts.growthRate, level),
    currentHp: maxHpAtLevel(
      facts.baseStats.hp,
      level,
      content.catalog.battleRules.ivs,
      content.catalog.battleRules.evs,
    ),
    moves: startingMoveIds(facts.learnsetEntries, level).map((moveId) => ({
      moveId,
      currentPp: battleContent.moves[moveId]!.pp,
    })),
  };
  return replaceSaveBody(snapshot, {
    party: { instances: [boosted] },
  });
}

function townSnapshot(level: number): SaveSnapshot {
  const base = buildSaveFixture(content);
  const handedOff = replaceSaveBody(base, {
    flags: [...base.flags, 'world.handoff-complete'],
  });
  return replaceSaveBody(boostStarter(handedOff, level), {
    location: STARTER_TOWN,
    lastHealingPoint: STARTER_TOWN,
  });
}

function applyStrongParty(snapshot: SaveSnapshot): SaveSnapshot {
  const instances: PokemonInstance[] = strongMembers.map((member, index) => ({
    id: `strong-${index + 1}`,
    nickname: null,
    speciesId: member.speciesId,
    formKey: member.formKey,
    level: member.level,
    experience: member.experience,
    abilityId: member.abilityId,
    nature: member.nature,
    gender: member.gender,
    friendship: 70,
    currentHp: member.currentHp,
    status: 'none',
    moves: member.moves.map((move) => ({ ...move })),
    heldItemId: null,
    evolutionCounters: { recoilDamage: 0, partySteps: 0 },
  }));
  const owned = new Set<string>(STRONG_TEAM.map((entry) => entry.speciesId));
  const dexRecords = snapshot.dexRecords.map((record) =>
    owned.has(record.speciesId)
      ? { ...record, seen: true, caught: true }
      : record,
  );
  return replaceSaveBody(snapshot, { party: { instances }, dexRecords });
}

function applyWeakParty(snapshot: SaveSnapshot): SaveSnapshot {
  const starter = snapshot.party.instances[0]!;
  const weak: PokemonInstance = {
    ...starter,
    level: 2,
    experience: 0,
    currentHp: 1,
  };
  return replaceSaveBody(snapshot, { party: { instances: [weak] } });
}

function siteLocation(battle: WrenLaterBattle): LocationState {
  return {
    zoneId: battle.zoneId,
    subAreaId: battle.subAreaId,
    anchorId: battle.anchorId,
  };
}

function siteSnapshot(
  battle: WrenLaterBattle,
  options: { readonly badges: number; readonly strong?: boolean },
): SaveSnapshot {
  const base = buildSaveFixture(content);
  const handedOff = replaceSaveBody(base, {
    flags: [...base.flags, 'world.handoff-complete'],
  });
  const withProgress = replaceSaveBody(handedOff, {
    progress: {
      ...handedOff.progress,
      badges: [...WREN_BADGES.slice(0, options.badges)],
    },
    location: siteLocation(battle),
    lastHealingPoint: {
      zoneId: battle.zoneId,
      subAreaId: battle.subAreaId,
      anchorId: `${battle.subAreaId}-start`,
    },
  });
  return options.strong === true
    ? applyStrongParty(withProgress)
    : withProgress;
}

function seededMemory(snapshot: SaveSnapshot): MemorySaveServiceHandle {
  const memory = createMemorySaveService({
    validate: (candidate) => validateSaveSnapshot(candidate, content.facts),
  });
  memory.stored.set('slot-1', [{ id: 'seed', snapshot }]);
  return memory;
}

function newestStored(memory: MemorySaveServiceHandle): SaveSnapshot {
  const stored = memory.stored.get('slot-1')?.[0]?.snapshot;
  if (stored === undefined) throw new Error('No stored snapshot.');
  return stored;
}

async function startAtSite(
  controller: AppController,
  mapId: string,
): Promise<void> {
  await controller.ready;
  controller.dispatch({ type: 'title.openSaveList' });
  controller.dispatch({ type: 'slot.continue', slotId: 'slot-1' });
  await until(() => {
    const state = controller.store.getState();
    return (
      state.phase === 'overworld' &&
      state.world?.mapId === mapId &&
      !state.busy
    );
  });
}

function startInTown(controller: AppController): Promise<void> {
  return startAtSite(controller, 'starter-town');
}

async function approachAndTalk(
  controller: AppController,
  direction: 'left' | 'right',
): Promise<void> {
  controller.dispatch({ type: 'world.step', direction });
  await until(() => !controller.store.getState().busy);
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
}

async function approachWithoutDialogue(
  controller: AppController,
  direction: 'left' | 'right',
): Promise<void> {
  controller.dispatch({ type: 'world.step', direction });
  await until(() => !controller.store.getState().busy);
  controller.dispatch({ type: 'world.interact' });
  // The interaction condition is evaluated asynchronously; let it settle.
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 20; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}

async function finishPostBattlePanels(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 50; guard += 1) {
    const state = controller.store.getState();
    if (state.progressBox !== null) {
      controller.dispatch({ type: 'progress.advance' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    if (state.evolution !== null) {
      if (state.evolution.scene !== null) {
        throw new Error('Unexpected evolution scene in the rival flow test.');
      }
      controller.dispatch({ type: 'evolution.cancel' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    return;
  }
  throw new Error('The post-battle panels did not close.');
}

function chosenAttack(active: {
  readonly moves: readonly { readonly moveId: string; readonly pp: number }[];
}): string | null {
  const candidates = active.moves
    .filter((slot) => slot.pp > 0)
    .map((slot) => ({ slot, move: battleContent.moves[slot.moveId] }))
    .filter(
      ({ move }) =>
        move !== undefined &&
        move.category !== 'status' &&
        (move.basePower ?? 0) > 0 &&
        move.effect.kind !== 'bespoke',
    )
    .sort(
      (left, right) =>
        (right.move?.basePower ?? 0) - (left.move?.basePower ?? 0),
    );
  return (
    candidates[0]?.slot.moveId ??
    active.moves.find((slot) => slot.pp > 0)?.moveId ??
    null
  );
}

async function fightToEnd(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 300; guard += 1) {
    await until(() => !controller.store.getState().busy);
    const state = controller.store.getState();
    const battle = state.battle;
    if (battle === null) return;
    if (battle.reward?.pendingMoveLearn !== null && battle.reward !== null) {
      const pending = battle.reward.pendingMoveLearn;
      controller.dispatch({
        type: 'battle.resolveMoveLearn',
        action: 'decline',
      });
      await until(() => {
        const next = controller.store.getState().battle;
        return (
          next === null ||
          next.finished ||
          next.reward?.pendingMoveLearn !== pending
        );
      });
      continue;
    }
    if (battle.state.outcome !== null || battle.finished) {
      await until(() => {
        const next = controller.store.getState().battle;
        return next === null || next.finished;
      });
      return;
    }
    if (battle.state.phase === 'shift-prompt') {
      controller.dispatch({ type: 'battle.shift', accept: false });
      await until(() => !controller.store.getState().busy);
      continue;
    }
    if (battle.state.phase === 'replacement') {
      const activeIndex = battle.state.player.activeIndex;
      const bench = battle.state.player.party.findIndex(
        (combatant, index) => index !== activeIndex && !combatant.fainted,
      );
      if (bench < 0) return;
      controller.dispatch({ type: 'battle.switch', partyIndex: bench });
      await until(() => !controller.store.getState().busy);
      continue;
    }
    if (battle.state.phase !== 'active') {
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    const active =
      battle.state.player.party[battle.state.player.activeIndex];
    if (active === undefined) throw new Error('No active player Pokémon.');
    const moveId = chosenAttack(active);
    if (moveId === null) throw new Error('The player has no usable move.');
    controller.dispatch({ type: 'battle.useMove', moveId });
    await until(() => !controller.store.getState().busy);
  }
  throw new Error('The rival battle did not finish.');
}

async function talkToWren(controller: AppController): Promise<void> {
  controller.dispatch({ type: 'world.interact' });
  await until(() => controller.store.getState().dialogue !== null);
}

describe("Wren's optional 0-badge battle", () => {
  it('is offered in Starter Town after the handoff, not forced, and can be deferred', async () => {
    const memory = seededMemory(townSnapshot(60));
    const controller = createController(memory);
    await startInTown(controller);
    const state = controller.store.getState();
    expect(state.battle).toBeNull();
    expect(state.dialogue).toBeNull();
    expect(state.world?.player).toMatchObject({ tileX: 6, tileY: 8 });
    expect(state.save?.flags).not.toContain(WEN_FLAG);
    controller.dispose();
  });

  it('starts on talk with the accepted pre-battle line and the rolled starter ace', async () => {
    const memory = seededMemory(townSnapshot(60));
    const controller = createController(memory);
    await startInTown(controller);
    const saveBefore = controller.store.getState().save!;

    await talkToWren(controller);
    let state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('wren-battle-script');
    expect(state.dialogue?.variantId).toBeNull();
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);

    state = controller.store.getState();
    const battle = state.battle!;
    expect(battle.kind).toBe('trainer');
    expect(battle.state.opponent.trainerName).toBe('Wren');
    expect(battle.state.opponent.trainerKind).toBe('rival');
    expect(battle.state.ai.tier).toBe('trainer');
    expect(battle.state.ai.plan).toBeNull();
    expect(battle.state.opponent.party[1]!.gender).toBe(
      saveBefore.rivalStarter!.gender,
    );
    expect(
      battle.state.opponent.party.map((member) => ({
        speciesId: member.speciesId,
        formKey: member.formKey,
        level: member.level,
        abilityId: member.abilityId,
        natureId: member.natureId,
        heldItemId: member.heldItemId,
        moves: member.moves.map((move) => move.moveId),
      })),
    ).toEqual([
      {
        speciesId: 'pidgey',
        formKey: 'pidgey',
        level: 5,
        abilityId: 'keen-eye',
        natureId: 'jolly',
        heldItemId: null,
        moves: ['tackle', 'sand-attack'],
      },
      {
        speciesId: saveBefore.rivalStarter!.speciesId,
        formKey: saveBefore.rivalStarter!.formKey,
        level: 5,
        abilityId: saveBefore.rivalStarter!.abilityId,
        natureId: saveBefore.rivalStarter!.nature,
        heldItemId: null,
        moves: startingMoveIds(
          game.progression.forms[saveBefore.rivalStarter!.formKey]!
            .learnsetEntries,
          5,
        ),
      },
    ]);
    controller.dispose();
  });

  it('pays the doubled rival prize, records the win flag once, and never rematches after save/load', async () => {
    const memory = seededMemory(townSnapshot(60));
    const controller = createController(memory);
    await startInTown(controller);
    const moneyBefore = controller.store.getState().save!.player.money;

    await talkToWren(controller);
    await advanceDialogue(controller);
    await until(() => controller.store.getState().battle !== null);
    await fightToEnd(controller);
    await until(() => controller.store.getState().battle?.finished === true);

    let state = controller.store.getState();
    expect(state.battle!.state.outcome?.kind).toBe('victory');
    // 50 x the highest level on the team (5) x 2 for a rival battle.
    expect(state.battle!.state.outcome?.prizeMoney).toBe(500);
    expect(state.save!.player.money).toBe(moneyBefore + 500);
    expect(state.save!.flags).toContain(WEN_FLAG);
    expect(state.save!.progress.badges).toEqual([]);
    expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
    const storedAfterWin = newestStored(memory);
    expect(storedAfterWin.flags).toContain(WEN_FLAG);
    expect(storedAfterWin.player.money).toBe(moneyBefore + 500);

    controller.dispatch({ type: 'battle.end' });
    await until(() => controller.store.getState().battle === null);
    await finishPostBattlePanels(controller);

    await talkToWren(controller);
    state = controller.store.getState();
    expect(state.dialogue?.variantId).toBe('after-win');
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().battle).toBeNull();
    controller.dispose();

    // Reload from the stored save: the win persists and the battle stays closed.
    const reloadMemory = seededMemory(newestStored(memory));
    const reloaded = createController(reloadMemory);
    await startInTown(reloaded);
    expect(reloaded.store.getState().save?.flags).toContain(WEN_FLAG);
    expect(reloaded.store.getState().battle).toBeNull();
    await talkToWren(reloaded);
    expect(reloaded.store.getState().dialogue?.variantId).toBe('after-win');
    await advanceDialogue(reloaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reloaded.store.getState().battle).toBeNull();
    reloaded.dispose();
  });

  it('does not lock out after a loss and allows a retry', async () => {
    const weakBase = townSnapshot(2);
    const weakStarter = weakBase.party.instances[0]!;
    const weakSnapshot = replaceSaveBody(weakBase, {
      party: { instances: [{ ...weakStarter, currentHp: 1 }] },
    });
    const weakMemory = seededMemory(weakSnapshot);
    const weakController = createController(weakMemory);
    await startInTown(weakController);
    await talkToWren(weakController);
    await advanceDialogue(weakController);
    await until(() => weakController.store.getState().battle !== null);
    await fightToEnd(weakController);
    await until(() => {
      const state = weakController.store.getState();
      return (
        state.battle?.finished === true &&
        state.notice?.code === 'notice.whiteout' &&
        !state.busy
      );
    });
    let lost = weakController.store.getState();
    expect(lost.battle!.state.outcome?.kind).toBe('defeat');
    expect(lost.battle!.state.outcome?.prizeMoney).toBe(0);
    expect(lost.save!.flags).not.toContain(WEN_FLAG);
    expect(lost.save!.player.money).toBe(buildSaveFixture(content).player.money);
    const rival = await content.session.getRivalBattle('rival-wren-0');
    expect(rivalBattleState(lost.save!, rival)).toMatchObject({
      available: true,
      won: false,
    });
    expect(lost.save!.party.instances[0]!.currentHp).toBeGreaterThan(0);
    weakController.dispatch({ type: 'battle.end' });
    await until(() => weakController.store.getState().battle === null);
    lost = weakController.store.getState();
    weakController.dispose();

    // Retry from the post-defeat snapshot with a healed, stronger party.
    const retrySnapshot = replaceSaveBody(boostStarter(lost.save!, 60), {
      location: STARTER_TOWN,
      lastHealingPoint: STARTER_TOWN,
    });
    const retryController = createController(seededMemory(retrySnapshot));
    await startInTown(retryController);
    await talkToWren(retryController);
    expect(retryController.store.getState().dialogue?.variantId).toBeNull();
    await advanceDialogue(retryController);
    await until(() => retryController.store.getState().battle !== null);
    expect(retryController.store.getState().battle?.state.opponent.trainerKind).toBe(
      'rival',
    );
    retryController.dispose();
  });
});

describe("Wren's remaining optional rival battles", () => {
  for (const battle of WREN_LATER_BATTLES) {
    it(`${battle.id} is gated by its badge milestone, starts with the accepted team, pays the doubled prize, and never rematches after save/load`, async () => {
      // Below the milestone Wren does not offer the battle.
      const belowMemory = seededMemory(
        siteSnapshot(battle, {
          badges: battle.badgeCount - 1,
          strong: true,
        }),
      );
      const below = createController(belowMemory);
      await startAtSite(below, battle.subAreaId);
      await approachWithoutDialogue(below, battle.approach);
      expect(below.store.getState().dialogue).toBeNull();
      expect(below.store.getState().battle).toBeNull();
      expect(below.store.getState().save?.flags).not.toContain(battle.winFlag);
      below.dispose();

      // At the milestone the accepted pre-battle line starts the fixed team.
      const memory = seededMemory(
        siteSnapshot(battle, {
          badges: battle.badgeCount,
          strong: true,
        }),
      );
      const controller = createController(memory);
      await startAtSite(controller, battle.subAreaId);
      const saveBefore = controller.store.getState().save!;
      await approachAndTalk(controller, battle.approach);
      let state = controller.store.getState();
      expect(state.dialogue?.scriptId).toBe(battle.scriptId);
      expect(state.dialogue?.variantId).toBeNull();
      await advanceDialogue(controller);
      await until(() => controller.store.getState().battle !== null);

      state = controller.store.getState();
      const runtimeBattle = state.battle!;
      expect(runtimeBattle.kind).toBe('trainer');
      expect(runtimeBattle.state.opponent.trainerName).toBe('Wren');
      expect(runtimeBattle.state.opponent.trainerKind).toBe('rival');
      expect(runtimeBattle.state.ai.tier).toBe('trainer');
      expect(runtimeBattle.state.ai.plan).toBeNull();
      const rival = rivals.rivals[battle.id]!;
      const rivalStarter = saveBefore.rivalStarter as RivalStarter;
      const expectedTeam = resolveRivalBattleRoster(
        rival,
        rivalStarter,
        game.progression,
      );
      expect(
        runtimeBattle.state.opponent.party.map((member) => ({
          speciesId: member.speciesId,
          formKey: member.formKey,
          level: member.level,
          abilityId: member.abilityId,
          natureId: member.natureId,
          heldItemId: member.heldItemId,
          moves: member.moves.map((move) => move.moveId),
        })),
      ).toEqual(
        expectedTeam.map((member) => ({
          speciesId: member.speciesId,
          formKey: member.formKey,
          level: member.level,
          abilityId: member.abilityId,
          natureId: member.natureId,
          heldItemId: member.heldItemId ?? null,
          moves: [...member.moves],
        })),
      );

      const moneyBefore = state.save!.player.money;
      await fightToEnd(controller);
      await until(
        () => controller.store.getState().battle?.finished === true,
      );
      state = controller.store.getState();
      expect(state.battle!.state.outcome?.kind).toBe('victory');
      // 50 x the highest level on the team x 2 for a rival battle.
      expect(state.battle!.state.outcome?.prizeMoney).toBe(battle.prize);
      expect(state.save!.player.money).toBe(moneyBefore + battle.prize);
      expect(state.save!.flags).toContain(battle.winFlag);
      expect(
        WREN_WIN_FLAGS.filter((flag) => state.save!.flags.includes(flag)),
      ).toEqual([battle.winFlag]);
      expect(state.save!.progress.badges).toEqual([
        ...WREN_BADGES.slice(0, battle.badgeCount),
      ]);
      expect(validateSaveSnapshot(state.save!, content.facts)).toEqual([]);
      expect(newestStored(memory).flags).toContain(battle.winFlag);

      controller.dispatch({ type: 'battle.end' });
      await until(() => controller.store.getState().battle === null);
      await finishPostBattlePanels(controller);
      await until(() => !controller.store.getState().busy);
      await approachAndTalk(controller, battle.approach);
      expect(controller.store.getState().dialogue?.variantId).toBe('after-win');
      await advanceDialogue(controller);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(controller.store.getState().battle).toBeNull();
      controller.dispose();

      // Reload from the stored save: the win persists and the battle stays closed.
      const reloadMemory = seededMemory(newestStored(memory));
      const reloaded = createController(reloadMemory);
      await startAtSite(reloaded, battle.subAreaId);
      expect(reloaded.store.getState().save?.flags).toContain(battle.winFlag);
      await approachAndTalk(reloaded, battle.approach);
      expect(reloaded.store.getState().dialogue?.variantId).toBe('after-win');
      await advanceDialogue(reloaded);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(reloaded.store.getState().battle).toBeNull();
      reloaded.dispose();
    });

    it(`${battle.id} does not lock out after a loss and allows a retry`, async () => {
      const weakMemory = seededMemory(
        applyWeakParty(
          siteSnapshot(battle, {
            badges: battle.badgeCount,
            strong: false,
          }),
        ),
      );
      const weakController = createController(weakMemory);
      await startAtSite(weakController, battle.subAreaId);
      await approachAndTalk(weakController, battle.approach);
      expect(weakController.store.getState().dialogue?.scriptId).toBe(
        battle.scriptId,
      );
      await advanceDialogue(weakController);
      await until(() => weakController.store.getState().battle !== null);
      await fightToEnd(weakController);
      await until(() => {
        const state = weakController.store.getState();
        return (
          state.battle?.finished === true &&
          state.notice?.code === 'notice.whiteout' &&
          !state.busy
        );
      });
      let lost = weakController.store.getState();
      expect(lost.battle!.state.outcome?.kind).toBe('defeat');
      expect(lost.battle!.state.outcome?.prizeMoney).toBe(0);
      expect(lost.save!.flags).not.toContain(battle.winFlag);
      expect(lost.save!.player.money).toBe(
        buildSaveFixture(content).player.money,
      );
      expect(
        rivalBattleState(
          lost.save!,
          await content.session.getRivalBattle(battle.id),
        ),
      ).toMatchObject({ available: true, won: false });
      weakController.dispatch({ type: 'battle.end' });
      await until(() => weakController.store.getState().battle === null);
      lost = weakController.store.getState();
      weakController.dispose();

      // Retry from the post-defeat snapshot with a healed, stronger party.
      const retrySnapshot = replaceSaveBody(applyStrongParty(lost.save!), {
        location: siteLocation(battle),
        lastHealingPoint: {
          zoneId: battle.zoneId,
          subAreaId: battle.subAreaId,
          anchorId: `${battle.subAreaId}-start`,
        },
      });
      const retryController = createController(seededMemory(retrySnapshot));
      await startAtSite(retryController, battle.subAreaId);
      await approachAndTalk(retryController, battle.approach);
      expect(retryController.store.getState().dialogue?.variantId).toBeNull();
      await advanceDialogue(retryController);
      await until(() => retryController.store.getState().battle !== null);
      expect(
        retryController.store.getState().battle?.state.opponent.trainerKind,
      ).toBe('rival');
      retryController.dispose();
    });
  }
});
