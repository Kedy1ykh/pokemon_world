import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAppController,
  leagueOpponents,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadGymCatalog,
  loadLeagueCatalog,
  loadQuestCatalog,
  loadWorldCatalog,
  type AppController,
  type DialogueCatalog,
  type GymCatalog,
  type LeagueCatalog,
  type QuestCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import {
  experienceForLevel,
  maxHpAtLevel,
  replaceSaveBody,
  typeEffectiveness,
  validateSaveSnapshot,
  type BattleContent,
  type BattleState,
  type GameContent,
  type LeagueRecord,
  type LocationState,
  type PokemonInstance,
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
import {
  faceAndInteract,
  startAtMap,
  waitUntil,
} from './support/world-navigation';

const FIXED_NOW = '2026-01-02T03:04:05.000Z';
const HALL: LocationState = {
  zoneId: 'spireward',
  subAreaId: 'crown-league-hall',
  anchorId: 'league-hall-entry',
};
const CHAMPION_ROOM: LocationState = {
  zoneId: 'spireward',
  subAreaId: 'crown-champion-room',
  anchorId: 'champion-room-entry',
};
const CROWN_AT_GATE: LocationState = {
  zoneId: 'spireward',
  subAreaId: 'crown',
  anchorId: 'at-22-11',
};
const CROWN_HEALING: LocationState = {
  zoneId: 'spireward',
  subAreaId: 'crown-healing',
  anchorId: 'crown-healing-start',
};

/** A level-100 party strong enough to take on the accepted League teams. */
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
  {
    speciesId: 'tyranitar',
    nature: 'adamant',
    moves: ['stone-edge', 'crunch', 'earthquake', 'iron-head'],
  },
  {
    speciesId: 'togekiss',
    nature: 'modest',
    moves: ['moonblast', 'dazzling-gleam', 'air-slash', 'aura-sphere'],
  },
  {
    speciesId: 'rotom',
    nature: 'timid',
    moves: ['thunderbolt', 'shadow-ball', 'ice-beam', 'flamethrower'],
  },
] as const;

let content: ProductionSaveContent;
let world: WorldCatalog;
let dialogue: DialogueCatalog;
let quests: QuestCatalog;
let gyms: GymCatalog;
let league: LeagueCatalog;
let game: GameContent;
let battleContent: BattleContent;
let opponents: readonly LeagueRecord[];
let badgeIds: readonly string[];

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

let strongMembers: readonly StrongMember[];

beforeAll(async () => {
  content = await loadProductionSaveContent();
  const session = content.session;
  [world, dialogue, quests, gyms, league, game, battleContent] =
    await Promise.all([
      loadWorldCatalog(session),
      loadDialogueCatalog(session),
      loadQuestCatalog(session),
      loadGymCatalog(session),
      loadLeagueCatalog(session),
      loadGameplayContent(session),
      loadBattleContent(session),
    ]);
  opponents = leagueOpponents(league);
  badgeIds = Object.values(gyms.gyms)
    .map((gym) => gym.badgeId)
    .sort();
  strongMembers = await Promise.all(
    STRONG_TEAM.map(async (entry) => {
      const species = await session.getSpecies(entry.speciesId);
      const form = await session.getForm(species.defaultFormKey);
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
}, 240000);

afterAll(cleanupTempDirs);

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
    quests,
    gyms,
    league,
    game,
    battleContent: async () => battleContent,
  });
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

function applyStrongParty(snapshot: SaveSnapshot): SaveSnapshot {
  const instances: PokemonInstance[] = strongMembers.map((member, index) => {
    return {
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
    };
  });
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
    moves: starter.moves.map((slot) => ({
      moveId: slot.moveId,
      currentPp: battleContent.moves[slot.moveId]?.pp ?? slot.currentPp,
    })),
  };
  return replaceSaveBody(snapshot, { party: { instances: [weak] } });
}

interface SnapshotOptions {
  readonly badges?: readonly string[];
  readonly flags?: readonly string[];
  readonly location: LocationState;
  readonly strong?: boolean;
  readonly weak?: boolean;
}

function makeSnapshot(options: SnapshotOptions): SaveSnapshot {
  let snapshot = buildSaveFixture(content);
  if (options.weak === true) {
    snapshot = applyWeakParty(snapshot);
  } else if (options.strong !== false) {
    snapshot = applyStrongParty(snapshot);
  }
  const flags = new Set([
    ...snapshot.flags,
    'world.handoff-complete',
    ...(options.flags ?? []),
  ]);
  return replaceSaveBody(snapshot, {
    flags: [...flags],
    progress: {
      ...snapshot.progress,
      badges: [...(options.badges ?? badgeIds)],
    },
    location: options.location,
    lastHealingPoint: CROWN_HEALING,
  });
}

async function advanceDialogue(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 30; guard += 1) {
    if (controller.store.getState().dialogue === null) return;
    controller.dispatch({ type: 'dialogue.advance' });
  }
  throw new Error('The dialogue did not finish.');
}

function chosenAttack(
  active: BattleState['player']['party'][number],
  opponent: BattleState['opponent']['party'][number] | undefined,
): string | null {
  const defenderTypes =
    opponent === undefined
      ? []
      : (battleContent.forms[opponent.formKey]?.types ?? []);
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
    .map(({ slot, move }) => {
      const resolved = move!;
      const effectiveness =
        defenderTypes.length === 0
          ? 1
          : typeEffectiveness(
              battleContent.typeChart,
              resolved.type,
              defenderTypes,
            );
      return {
        slot,
        basePower: resolved.basePower ?? 0,
        score: (resolved.basePower ?? 0) * effectiveness,
      };
    })
    .filter((candidate) => candidate.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score || right.basePower - left.basePower,
    );
  return (
    candidates[0]?.slot.moveId ??
    active.moves.find((slot) => slot.pp > 0)?.moveId ??
    null
  );
}

async function fightToEnd(controller: AppController): Promise<void> {
  for (let guard = 0; guard < 400; guard += 1) {
    await waitUntil(() => !controller.store.getState().busy);
    const state = controller.store.getState();
    const battle = state.battle;
    if (battle === null) return;
    if (battle.reward !== null && battle.reward.pendingMoveLearn !== null) {
      const pending = battle.reward.pendingMoveLearn;
      controller.dispatch({
        type: 'battle.resolveMoveLearn',
        action: 'decline',
      });
      await waitUntil(() => {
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
      await waitUntil(() => {
        const next = controller.store.getState().battle;
        return next === null || next.finished;
      });
      return;
    }
    if (battle.state.phase === 'shift-prompt') {
      controller.dispatch({ type: 'battle.shift', accept: false });
      await waitUntil(() => !controller.store.getState().busy);
      continue;
    }
    if (battle.state.phase === 'replacement') {
      const activeIndex = battle.state.player.activeIndex;
      const bench = battle.state.player.party.findIndex(
        (combatant, index) =>
          index !== activeIndex && !combatant.fainted,
      );
      if (bench < 0) return;
      controller.dispatch({ type: 'battle.switch', partyIndex: bench });
      await waitUntil(() => !controller.store.getState().busy);
      continue;
    }
    if (battle.state.phase !== 'active') {
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    const active = battle.state.player.party[battle.state.player.activeIndex];
    if (active === undefined) throw new Error('No active player Pokémon.');
    const opponent =
      battle.state.opponent.party[battle.state.opponent.activeIndex];
    const moveId = chosenAttack(active, opponent);
    if (moveId === null) throw new Error('The player has no usable move.');
    controller.dispatch({ type: 'battle.useMove', moveId });
    await waitUntil(() => !controller.store.getState().busy);
  }
  throw new Error('The League battle did not finish.');
}

async function finishPostBattlePanels(
  controller: AppController,
): Promise<void> {
  for (let guard = 0; guard < 200; guard += 1) {
    const state = controller.store.getState();
    if (state.progressBox !== null) {
      controller.dispatch({ type: 'progress.advance' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    if (state.evolution !== null) {
      if (state.evolution.scene !== null) {
        throw new Error('Unexpected evolution scene in the League flow test.');
      }
      controller.dispatch({ type: 'evolution.cancel' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      continue;
    }
    return;
  }
  throw new Error('The post-battle panels did not close.');
}

function priorWinFlags(opponent: LeagueRecord): string[] {
  return opponents
    .filter(
      (candidate) =>
        candidate.leagueOrder !== undefined &&
        opponent.leagueOrder !== undefined &&
        candidate.leagueOrder < opponent.leagueOrder,
    )
    .map((candidate) => candidate.winFlag);
}

describe('League entry gate', () => {
  it('opens the hall only after all eight badges are earned', async () => {
    const memory = seededMemory(makeSnapshot({ location: CROWN_AT_GATE }));
    const controller = createController(memory);
    await startAtMap(controller, 'crown', waitUntil);
    expect(controller.store.getState().save?.progress.badges).toHaveLength(8);
    // Bump the blocked gate to face it, then interact.
    controller.dispatch({ type: 'world.step', direction: 'right' });
    await waitUntil(() => !controller.store.getState().busy);
    controller.dispatch({ type: 'world.interact' });
    await waitUntil(() => controller.store.getState().dialogue !== null);
    let state = controller.store.getState();
    expect(state.dialogue?.scriptId).toBe('crown-league-admission-script');
    expect(state.save?.flags).toContain('world.league.admitted');
    await advanceDialogue(controller);
    // Walk off the gate tile and onto the League-complex site to enter.
    controller.dispatch({ type: 'world.step', direction: 'down' });
    await waitUntil(() => !controller.store.getState().busy);
    controller.dispatch({ type: 'world.step', direction: 'right' });
    await waitUntil(
      () => controller.store.getState().world?.mapId === 'crown-league-hall',
    );
    state = controller.store.getState();
    expect(state.world?.mapId).toBe('crown-league-hall');
    expect(state.save?.flags).toContain('world.league.admitted');
    controller.dispose();
  });

  it('keeps a seven-badge challenger out of the hall', async () => {
    const memory = seededMemory(
      makeSnapshot({
        badges: badgeIds.slice(0, 7),
        location: CROWN_AT_GATE,
      }),
    );
    const controller = createController(memory);
    await startAtMap(controller, 'crown', waitUntil);
    controller.dispatch({ type: 'world.step', direction: 'right' });
    await waitUntil(() => !controller.store.getState().busy);
    controller.dispatch({ type: 'world.interact' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().dialogue).toBeNull();
    expect(controller.store.getState().save?.flags).not.toContain(
      'world.league.admitted',
    );
    // The League site still greets the challenger, but no transition opens.
    controller.dispatch({ type: 'world.step', direction: 'down' });
    await waitUntil(() => !controller.store.getState().busy);
    controller.dispatch({ type: 'world.step', direction: 'right' });
    await waitUntil(() => controller.store.getState().dialogue !== null);
    expect(controller.store.getState().dialogue?.scriptId).toBe(
      'crown-league-entrance-script',
    );
    await advanceDialogue(controller);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.store.getState().world?.mapId).toBe('crown');
    controller.dispose();
  });
});

describe('League gauntlet', () => {
  it('starts and wins every accepted battle with its prize, win flag, and no rematch', async () => {
    expect(opponents).toHaveLength(5);
    for (const opponent of opponents) {
      const champion = opponent.category === 'champion';
      const prior = priorWinFlags(opponent);
      const memory = seededMemory(
        makeSnapshot({
          location: champion ? CHAMPION_ROOM : HALL,
          flags: ['world.league.admitted', ...prior],
        }),
      );
      const controller = createController(memory);
      await startAtMap(
        controller,
        champion ? 'crown-champion-room' : 'crown-league-hall',
        waitUntil,
      );
      let state = controller.store.getState();
      expect(state.battle, opponent.id).toBeNull();
      const moneyBefore = state.save!.player.money;
      const questsBefore = JSON.stringify(state.save!.quests);

      await faceAndInteract(controller, opponent.id, waitUntil);
      state = controller.store.getState();
      expect(state.dialogue?.scriptId, opponent.id).toBe(
        `league-${opponent.id}-script`,
      );
      expect(state.dialogue?.variantId, opponent.id).toBeNull();
      await advanceDialogue(controller);
      await waitUntil(() => controller.store.getState().battle !== null);

      state = controller.store.getState();
      const battle = state.battle!;
      expect(battle.kind, opponent.id).toBe('trainer');
      expect(battle.state.opponent.trainerName, opponent.id).toBe(
        opponent.trainerName,
      );
      expect(battle.state.opponent.trainerKind, opponent.id).toBe(
        opponent.category,
      );
      expect(battle.state.ai.tier, opponent.id).toBe('boss');
      expect(battle.state.ai.plan, opponent.id).toEqual(opponent.ai.plan);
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
        opponent.id,
      ).toEqual(
        opponent.roster.map((member) => ({
          speciesId: member.speciesId,
          formKey: member.formKey,
          level: member.level,
          abilityId: member.abilityId,
          natureId: member.natureId,
          heldItemId: member.heldItemId ?? null,
          moves: [...member.moves],
        })),
      );

      await fightToEnd(controller);
      await waitUntil(
        () => controller.store.getState().battle?.finished === true,
      );
      state = controller.store.getState();
      const prize =
        50 * Math.max(...opponent.roster.map((member) => member.level)) * 2;
      expect(state.battle!.state.outcome?.kind, opponent.id).toBe('victory');
      expect(state.battle!.state.outcome?.prizeMoney, opponent.id).toBe(prize);
      expect(state.save!.player.money, opponent.id).toBe(moneyBefore + prize);
      expect(state.save!.flags, opponent.id).toContain(opponent.winFlag);
      expect(JSON.stringify(state.save!.quests), opponent.id).toBe(
        questsBefore,
      );
      expect(
        validateSaveSnapshot(state.save!, content.facts),
        opponent.id,
      ).toEqual([]);

      const wonSnapshot = newestStored(memory);
      expect(wonSnapshot.flags, opponent.id).toContain(opponent.winFlag);
      if (champion) {
        expect(wonSnapshot.progress.league.championDefeated).toBe(true);
        expect(wonSnapshot.completion.marks).toContain('champion');
        expect(wonSnapshot.completion.marks).not.toContain('renewed-bargain');
        expect(wonSnapshot.completion.marks).not.toContain('pokedex-complete');
      } else {
        expect(wonSnapshot.progress.league.championDefeated).toBe(false);
        expect(wonSnapshot.completion.marks).not.toContain('champion');
      }

      controller.dispatch({ type: 'battle.end' });
      await waitUntil(() => controller.store.getState().battle === null);
      await finishPostBattlePanels(controller);
      state = controller.store.getState();

      if (champion) {
        // The Champion mark opens the existing certificate acknowledgement.
        expect(state.screen, opponent.id).toBe('certificate');
        expect(state.save?.completion.marks).toContain('champion');
        controller.dispatch({ type: 'completion.leave' });
        await waitUntil(() => {
          const next = controller.store.getState();
          return next.screen === 'overworld' && !next.busy;
        });
        // The Champion's room celebration reads only the League cast/mark.
        await faceAndInteract(
          controller,
          'crown-champion-celebration',
          waitUntil,
        );
        state = controller.store.getState();
        expect(state.dialogue?.scriptId).toBe(
          'crown-champion-celebration-script',
        );
        expect(state.dialogue?.variantId).toBe('champion');
        await advanceDialogue(controller);
        expect(controller.store.getState().battle, opponent.id).toBeNull();
        // Tarn's own after-win line never rematches.
        await faceAndInteract(controller, 'tarn', waitUntil);
        state = controller.store.getState();
        expect(state.dialogue?.variantId).toBe('after-win');
        await advanceDialogue(controller);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(controller.store.getState().battle, opponent.id).toBeNull();
        controller.dispose();
        continue;
      }

      expect(state.screen, opponent.id).not.toBe('certificate');
      expect(state.save?.completion.marks, opponent.id).not.toContain(
        'champion',
      );
      // A won Keeper never rematches; the post-battle line plays instead.
      await faceAndInteract(controller, opponent.id, waitUntil);
      state = controller.store.getState();
      expect(state.dialogue?.variantId, opponent.id).toBe('after-win');
      await advanceDialogue(controller);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(controller.store.getState().battle, opponent.id).toBeNull();

      if (opponent.id === 'hale') {
        // The win survives save/load and the battle stays closed.
        controller.dispose();
        const reloaded = createController(seededMemory(newestStored(memory)));
        await startAtMap(reloaded, 'crown-league-hall', waitUntil);
        await faceAndInteract(reloaded, 'hale', waitUntil);
        expect(reloaded.store.getState().dialogue?.variantId).toBe('after-win');
        await advanceDialogue(reloaded);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(reloaded.store.getState().battle).toBeNull();
        reloaded.dispose();
        continue;
      }
      controller.dispose();
    }
  }, 600000);

  it('enforces the Keeper order and the eight-badge gauntlet gate', async () => {
    {
      const memory = seededMemory(
        makeSnapshot({
          location: HALL,
          flags: ['world.league.admitted'],
        }),
      );
      const controller = createController(memory);
      await startAtMap(controller, 'crown-league-hall', waitUntil);
      await faceAndInteract(controller, 'rook', waitUntil);
      expect(controller.store.getState().dialogue?.variantId).toBe('needs-hale');
      await advanceDialogue(controller);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(controller.store.getState().battle).toBeNull();
      // Hale is the only Keeper available first.
      await faceAndInteract(controller, 'hale', waitUntil);
      expect(controller.store.getState().dialogue?.variantId).toBeNull();
      await advanceDialogue(controller);
      await waitUntil(() => controller.store.getState().battle !== null);
      expect(
        controller.store.getState().battle?.state.opponent.trainerName,
      ).toBe('Hale');
      controller.dispose();
    }
    {
      const memory = seededMemory(
        makeSnapshot({
          location: CHAMPION_ROOM,
          flags: ['world.league.admitted'],
        }),
      );
      const controller = createController(memory);
      await startAtMap(controller, 'crown-champion-room', waitUntil);
      await faceAndInteract(controller, 'tarn', waitUntil);
      expect(controller.store.getState().dialogue?.variantId).toBe(
        'needs-four-keepers',
      );
      await advanceDialogue(controller);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(controller.store.getState().battle).toBeNull();
      controller.dispose();
    }
    {
      const memory = seededMemory(
        makeSnapshot({
          badges: badgeIds.slice(0, 7),
          location: HALL,
          flags: ['world.league.admitted'],
        }),
      );
      const controller = createController(memory);
      await startAtMap(controller, 'crown-league-hall', waitUntil);
      await faceAndInteract(controller, 'hale', waitUntil);
      expect(controller.store.getState().dialogue?.variantId).toBe(
        'needs-all-badges',
      );
      await advanceDialogue(controller);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(controller.store.getState().battle).toBeNull();
      controller.dispose();
    }
  });

  it('writes nothing on a loss and allows the same Keeper to be retried', async () => {
    const weakMemory = seededMemory(
      makeSnapshot({
        weak: true,
        strong: false,
        location: HALL,
        flags: ['world.league.admitted'],
      }),
    );
    const weakController = createController(weakMemory);
    await startAtMap(weakController, 'crown-league-hall', waitUntil);
    const moneyBefore = weakController.store.getState().save!.player.money;
    await faceAndInteract(weakController, 'hale', waitUntil);
    expect(weakController.store.getState().dialogue?.variantId).toBeNull();
    await advanceDialogue(weakController);
    await waitUntil(() => weakController.store.getState().battle !== null);
    await fightToEnd(weakController);
    await waitUntil(() => {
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
    expect(lost.save!.flags).not.toContain('world.league.hale.won');
    expect(lost.save!.progress.league.championDefeated).toBe(false);
    expect(lost.save!.completion.marks).not.toContain('champion');
    expect(lost.save!.player.money).toBe(moneyBefore);
    expect(validateSaveSnapshot(lost.save!, content.facts)).toEqual([]);
    weakController.dispatch({ type: 'battle.end' });
    await waitUntil(() => weakController.store.getState().battle === null);
    lost = weakController.store.getState();
    weakController.dispose();

    // Retry the same record from the post-loss save with a strong party.
    const retrySnapshot = replaceSaveBody(applyStrongParty(lost.save!), {
      location: HALL,
    });
    const retry = createController(seededMemory(retrySnapshot));
    await startAtMap(retry, 'crown-league-hall', waitUntil);
    await faceAndInteract(retry, 'hale', waitUntil);
    expect(retry.store.getState().dialogue?.variantId).toBeNull();
    await advanceDialogue(retry);
    await waitUntil(() => retry.store.getState().battle !== null);
    expect(retry.store.getState().battle?.state.opponent.trainerName).toBe(
      'Hale',
    );
    retry.dispose();
  }, 600000);
});
