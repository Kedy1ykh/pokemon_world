// Production-build Chromium slice journey. One save, real UI and real
// IndexedDB, no test bridge. See apps/web/e2e/README.md for the local browser
// caveat (system Chrome fallback when Playwright's bundled Chromium is absent).
import { test, expect } from 'playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  experienceForLevel,
  parseSaveExport,
  startingMoveIds,
  validateSaveSnapshot,
  type EvolutionOutcome,
  type FormRuntimeRecord,
  type LearnsetRecord,
  type MoveRecord,
  type SaveSnapshot,
  type SpeciesRecord,
} from '@pokeworld/core';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import {
  loadSaveContentFacts,
  openContent,
  type BattleRuntimeState,
} from '@pokeworld/application';
import { loadContent } from './content';
import { Navigator } from './support/navigator';

const contentDir = fileURLToPath(
  new URL('../../../.generated/content', import.meta.url),
);
const content = loadContent(contentDir);
const evolutions = content.family<EvolutionOutcome>('evolutions');
const species = content.family<SpeciesRecord>('species');
const moves = content.family<MoveRecord>('moves');
const forms = content.family<FormRuntimeRecord>('forms');
const learnsets = content.family<LearnsetRecord>('learnsets');
const speciesByDisplayName = new Map(
  Object.values(species).map((entry) => [entry.name, entry] as const),
);

/** STAB types for the battle HUD's active display name. */
function stabTypesForName(name: string | null): string[] {
  if (name === null) return [];
  const speciesRecord = speciesByDisplayName.get(name);
  if (speciesRecord === undefined) return [];
  const form = forms[speciesRecord.defaultFormKey];
  return form === undefined ? [] : [...form.types];
}

const time = (start: number): string => `${((Date.now() - start) / 1000).toFixed(1)}s`;

/** Click that tolerates a control disappearing between observation and click. */
async function tryClick(
  locator: import('playwright').Locator,
  timeout = 1500,
): Promise<boolean> {
  try {
    await locator.click({ timeout });
    return true;
  } catch {
    return false;
  }
}

/** How many Lv 5 Audino battles the full-pool starter grind may spend. */
const MAX_STARTER_EFFORT = 10;
/** The starter is ground to this level before Marlow's gym battle. */
const GYM_STARTER_LEVEL = 15;
/** How many times the capture loop tries to land a status move. */
const MAX_STATUS_ATTEMPTS = 4;

/** The starter default form's canonical level-5 moves. */
function starterMoves(speciesId: string): string[] {
  const record = species[speciesId];
  if (record === undefined) return [];
  const form = forms[record.defaultFormKey];
  if (form?.learnsetId === undefined) return [];
  const learnset = learnsets[form.learnsetId];
  return learnset === undefined ? [] : startingMoveIds(learnset.entries);
}

/** Whether a move can deal damage, including bespoke damaging handlers. */
function isDamagingMove(move: MoveRecord): boolean {
  if (move.category === 'status') return false;
  switch (move.effect.kind) {
    case 'damage':
    case 'secondary':
    case 'drain':
    case 'recoil':
    case 'multi-hit':
    case 'bespoke':
      return true;
    default:
      return false;
  }
}

/**
 * A starter can grind Audino only when it has a damaging starting move and
 * every damaging starting move is declarative and can hit a Normal target. A
 * bespoke move may have no implemented handler at this milestone, and a Ghost
 * move is immune against Audino, so either choice could stall the level-up
 * loop.
 */
function starterCanGrindAudino(speciesId: string): boolean {
  let hasDamagingMove = false;
  for (const moveId of starterMoves(speciesId)) {
    const move = moves[moveId];
    if (move === undefined) return false;
    if (!isDamagingMove(move)) continue;
    if (move.effect.kind === 'bespoke') return false;
    if (move.type === 'ghost') return false;
    hasDamagingMove = true;
  }
  return hasDamagingMove;
}

/** The status condition a move guarantees, or null when it guarantees none. */
function statusConditionForMove(moveId: string): string | null {
  const move = moves[moveId];
  if (move === undefined) return null;
  if (move.effect.kind === 'status') return move.effect.condition;
  if (
    move.effect.kind === 'bespoke' &&
    move.effect.handlerId === 'thunder-wave'
  ) {
    return 'par';
  }
  if (
    move.effect.kind === 'secondary' &&
    move.effect.secondary.status !== undefined &&
    move.effect.secondary.chance === 100
  ) {
    return move.effect.secondary.status;
  }
  return null;
}

function startingStatusMove(speciesId: string): string | null {
  return (
    starterMoves(speciesId).find(
      (moveId) => statusConditionForMove(moveId) !== null,
    ) ?? null
  );
}

/** Prefer a non-damaging status move so the status attempt cannot knock out. */
function statusMoveId(available: readonly string[]): string | null {
  let best: string | null = null;
  let bestPower = Number.POSITIVE_INFINITY;
  for (const moveId of available) {
    if (statusConditionForMove(moveId) === null) continue;
    const power = moves[moveId]?.basePower ?? 0;
    if (power < bestPower) {
      bestPower = power;
      best = moveId;
    }
  }
  return best;
}

/** How many Lv 5 Audino battles this starter needs to reach an evolution. */
function evolutionEffort(speciesId: string): number {
  const sp = species[speciesId];
  if (sp === undefined) return Number.POSITIVE_INFINITY;
  let effort = Number.POSITIVE_INFINITY;
  for (const evolution of Object.values(evolutions)) {
    if (evolution.sourceFormKey !== sp.defaultFormKey) continue;
    const conditions = evolution.conditions;
    if (evolution.method === 'friendship') {
      // Friendship evolves around five Audino battles (level-ups + battles),
      // but only when the outcome has no extra time/move condition.
      if (
        conditions.length > 0 &&
        conditions.every((condition) => condition.kind === 'friendship')
      ) {
        effort = Math.min(effort, 5);
      }
      continue;
    }
    if (evolution.method !== 'level-up') continue;
    if (
      conditions.length === 0 ||
      !conditions.every((condition) => condition.kind === 'level')
    ) {
      continue;
    }
    const level = Math.max(
      ...conditions.map((condition) =>
        condition.kind === 'level' ? condition.level : 0,
      ),
    );
    const needed =
      experienceForLevel(sp.growthRate, level) -
      experienceForLevel(sp.growthRate, 5);
    effort = Math.min(effort, Math.ceil(Math.max(0, needed) / 390));
  }
  return effort;
}

/** How many Lv 5 Audino battles this starter needs to reach a level. */
function battlesToLevel(speciesId: string, level: number): number {
  const sp = species[speciesId];
  if (sp === undefined) return Number.POSITIVE_INFINITY;
  const needed =
    experienceForLevel(sp.growthRate, level) -
    experienceForLevel(sp.growthRate, 5);
  return Math.ceil(Math.max(0, needed) / 390);
}

type MessageEntry = { kind: string; text: string };

async function pauseMessageLog(
  page: import('playwright').Page,
): Promise<MessageEntry[]> {
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.waitForSelector('[data-overlay="pause"]');
  await page.getByRole('button', { name: 'Message Log' }).click();
  await page.waitForSelector('[data-overlay="message-log"]');
  const entries = await page.locator('[data-message-id]').evaluateAll((nodes) =>
    nodes.map((node) => ({
      kind: node.getAttribute('data-message-kind') ?? '',
      text: (node.textContent ?? '').trim(),
    })),
  );
  await page.getByRole('button', { name: 'Back' }).click();
  await page.waitForSelector('[data-overlay="pause"]');
  // The pause hub closes with its own Back control (Escape also unwinds it).
  await page.getByRole('button', { name: 'Back' }).click();
  await page.waitForSelector('[data-overlay="pause"]', { state: 'detached' });
  return entries;
}

async function advanceDialogue(page: import('playwright').Page): Promise<void> {
  for (let guard = 0; guard < 200; guard += 1) {
    const prompt = page.locator('[data-prompt-option]');
    if ((await prompt.count()) > 0) {
      await tryClick(prompt.first());
      await page.waitForTimeout(30);
      continue;
    }
    const dialogue = page.locator('.pw-dialogue');
    if ((await dialogue.count()) === 0) return;
    const text = dialogue.locator('[data-dialogue-text="true"]');
    if ((await text.count()) > 0) {
      await tryClick(text);
    } else {
      await page.keyboard.press('Enter');
    }
    await page.waitForTimeout(30);
  }
  throw new Error('Dialogue did not finish');
}

async function waitForOverworld(
  page: import('playwright').Page,
  mapName: string,
): Promise<void> {
  await page.waitForSelector('.pw-overworld');
  await page.waitForFunction(
    (expected) =>
      document.querySelector('.pw-world-zone span')?.textContent === expected,
    mapName,
    { timeout: 30_000 },
  );
}

async function chooseStarter(
  page: import('playwright').Page,
  testInfo: import('playwright/test').TestInfo,
): Promise<{
  speciesId: string;
  effort: number;
  targetBattles: number;
  statusMove: string | null;
  rolls: number;
}> {
  let rolls = 0;
  for (;;) {
    rolls += 1;
    await page.waitForSelector('.pw-starter-select', { timeout: 30_000 });
    const cards = await page.locator('.pw-starter-card').evaluateAll((nodes) =>
      nodes.map((node) => ({
        speciesId: node.getAttribute('data-species') ?? '',
      })),
    );
    expect(cards).toHaveLength(6);
    const ranked = cards
      .map((card) => {
        const effort = evolutionEffort(card.speciesId);
        return {
          ...card,
          effort,
          targetBattles: Math.max(
            effort,
            battlesToLevel(card.speciesId, GYM_STARTER_LEVEL),
          ),
          statusMove: startingStatusMove(card.speciesId),
        };
      })
      .sort((left, right) => left.effort - right.effort);
    await testInfo.attach(`starter-roll-${rolls}.json`, {
      body: JSON.stringify(ranked, null, 2),
      contentType: 'application/json',
    });
    // The full 312-species pool offers six legal starters per roll. A starter
    // is suitable when it can evolve within the slice's Audino grind, can hit
    // a Normal target with its starting moves, and needs no bespoke damaging
    // move that may still lack a handler. A guaranteed starting status move is
    // preferred for the Diancie capture, whose loop generalizes to any status
    // condition; the no-status fallback remains reliable.
    const suitable = ranked.filter(
      (card) =>
        Number.isFinite(card.effort) &&
        card.effort <= MAX_STARTER_EFFORT &&
        starterCanGrindAudino(card.speciesId),
    );
    const chosen =
      suitable.find((card) => card.statusMove !== null) ?? suitable[0];
    if (chosen !== undefined) {
      await page
        .locator(`.pw-starter-card[data-species="${chosen.speciesId}"] input[type="radio"]`)
        .check();
      await page.getByRole('button', { name: 'Confirm starter' }).click();
      await page.waitForSelector('.pw-handoff', { timeout: 30_000 });
      return {
        speciesId: chosen.speciesId,
        effort: chosen.effort,
        targetBattles: chosen.targetBattles,
        statusMove: chosen.statusMove,
        rolls,
      };
    }
    if (rolls >= 40) {
      throw new Error(
        `No offered starter could evolve within ${MAX_STARTER_EFFORT} Lv 5 Audino battles and win Audino battles in 40 legal starter rolls`,
      );
    }
    // Legal reroll: abandon the pending save, delete it, start a new game.
    await page.getByRole('button', { name: 'Back to saves' }).click();
    await page.waitForSelector('.pw-save-list');
    await page
      .locator('[data-slot-id="slot-1"]')
      .getByRole('button', { name: 'Delete' })
      .click();
    await page.getByRole('button', { name: 'Delete save' }).click();
    await page.waitForFunction(
      () =>
        document.querySelector('[data-slot-id="slot-1"]')?.getAttribute('data-slot-state') ===
        'empty',
      null,
      { timeout: 30_000 },
    );
    await page
      .locator('[data-slot-id="slot-1"]')
      .getByRole('button', { name: 'New Game' })
      .click();
    await page.waitForSelector('.pw-overlay[data-overlay="name-entry"]');
    await page.locator('#pw-player-name').fill('Smoke');
    await page.getByRole('button', { name: 'Create save' }).click();
  }
}

function bestMoveId(available: string[], stabTypes: string[] = []): string | null {
  let best: string | null = null;
  let bestScore = -1;
  for (const moveId of available) {
    const move = moves[moveId];
    const power = move?.basePower ?? 0;
    const stab = move !== undefined && stabTypes.includes(move.type) ? 1.5 : 1;
    const score = power * stab;
    if (score > bestScore) {
      bestScore = score;
      best = moveId;
    }
  }
  return best;
}

/** Weakest damaging move: enough to lower HP, least likely to knock out. */
function weakestAttackId(available: string[]): string | null {
  let best: string | null = null;
  let bestPower = Number.POSITIVE_INFINITY;
  for (const moveId of available) {
    const move = moves[moveId];
    const power = move?.basePower ?? 0;
    if (power <= 0) continue;
    if (power < bestPower) {
      bestPower = power;
      best = moveId;
    }
  }
  return best ?? bestMoveId(available);
}

/**
 * Advance presentation with the real Confirm key. Playwright round-trips are
 * slow while the Phaser battle scene renders, so the key is dispatched inside
 * the page in a tight loop and stops the moment a decision control appears.
 */
async function mashConfirmUntil(
  page: import('playwright').Page,
  stopSelectors: string[],
  goneSelector?: string,
  key = 'Enter',
): Promise<'stop' | 'gone' | 'exhausted'> {
  const maxIterations = Number(process.env.PW_SMOKE_MASH_ITERS ?? '800');
  return page.evaluate(
    async ({ stopSelectors: stops, gone, keyName, maxIterations: limit }) => {
      const stopped = (): boolean =>
        stops.some((selector) => document.querySelector(selector) !== null);
      for (let iteration = 0; iteration < limit; iteration += 1) {
        if (stopped()) return 'stop';
        if (gone !== undefined && document.querySelector(gone) === null) {
          return 'gone';
        }
        document.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: keyName,
            code: keyName === 'Enter' ? 'Enter' : keyName,
            bubbles: true,
            cancelable: true,
          }),
        );
        await new Promise((resolve) => setTimeout(resolve, 12));
      }
      return 'exhausted';
    },
    { stopSelectors, gone: goneSelector, keyName: key, maxIterations },
  );
}

const BATTLE_STOPS = [
  '[data-battle-command]',
  '[data-battle-move]:not([disabled])',
  '[data-battle-bag-item]',
  '[data-battle-learn]',
  '[data-battle-shift]',
  '[data-battle-party]:not([disabled])',
];

/**
 * Play one battle to completion. Capture mode throws the chosen ball after one
 * weakening hit; fight mode uses the strongest available move; run mode only
 * attempts to flee. autoHeal uses a Potion when the active Pokémon is low.
 */
async function playBattle(
  page: import('playwright').Page,
  mode: 'capture' | 'fight' | 'run',
  ballId = 'poke-ball',
  autoHeal = false,
): Promise<void> {
  const root = page.locator('[data-battle-kind]');
  let weakenPending = mode === 'capture';
  let pendingHeal = false;
  let healUnavailable = false;
  let stallAttempts = 0;
  for (let guard = 0; guard < 600; guard += 1) {
    if ((await root.count()) === 0) return;
    const debug = process.env.PW_SMOKE_DEBUG === '1';
    const learnDecline = page.locator('[data-battle-learn="decline"]');
    if (await learnDecline.isVisible().catch(() => false)) {
      if (debug) console.log('battle: decline move');
      await tryClick(learnDecline);
      await page.waitForTimeout(40);
      continue;
    }
    const shiftNo = page.locator('[data-battle-shift="no"]');
    if (await shiftNo.isVisible().catch(() => false)) {
      if (debug) console.log('battle: shift no');
      await tryClick(shiftNo);
      await page.waitForTimeout(40);
      continue;
    }
    // Target selection for a non-ball item (only auto-heal uses this).
    const target = page.locator('[data-battle-target]:not([disabled])').first();
    if (pendingHeal && (await target.isVisible().catch(() => false))) {
      await tryClick(target);
      pendingHeal = false;
      await page.waitForTimeout(40);
      continue;
    }
    // The Bag list: either choose the healing Potion or throw a ball.
    if (await page.locator('[data-battle-bag-list]').isVisible().catch(() => false)) {
      if (pendingHeal) {
        const potion = page.locator('[data-battle-bag-item="potion"]');
        if (await potion.isVisible().catch(() => false)) {
          await tryClick(potion);
        } else {
          healUnavailable = true;
          pendingHeal = false;
          await tryClick(page.locator('.pw-battle-back').first());
        }
        await page.waitForTimeout(40);
        continue;
      }
      const ball = page.locator(`[data-battle-bag-item="${ballId}"]`);
      if (await ball.isVisible().catch(() => false)) {
        if (debug) console.log('battle: throw', ballId);
        await tryClick(ball);
      } else {
        const back = page.locator('.pw-battle-back');
        if ((await back.count()) > 0) await back.first().click();
      }
      await page.waitForTimeout(40);
      continue;
    }
    const moveButtons = page.locator('[data-battle-move]:not([disabled])');
    if ((await moveButtons.count()) > 0) {
      const ids = await moveButtons.evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute('data-battle-move') ?? ''),
      );
      const weakening = mode === 'capture' && weakenPending;
      const playerName = await page
        .locator('[data-hud="player"]')
        .getAttribute('data-name')
        .catch(() => null);
      const moveId = weakening
        ? weakestAttackId(ids)
        : bestMoveId(ids, stabTypesForName(playerName));
      if (moveId !== null && (mode === 'fight' || weakening)) {
        if (debug) console.log('battle: use move', moveId, weakening ? '(weaken)' : '');
        weakenPending = false;
        await tryClick(page.locator(`[data-battle-move="${moveId}"]`));
        await page.waitForTimeout(40);
        continue;
      }
    }
    const commands = page.locator('[data-battle-command]');
    if ((await commands.count()) > 0) {
      if (mode === 'run') {
        await tryClick(page.locator('[data-battle-command="run"]'));
        await page.waitForTimeout(40);
        continue;
      }
      if (autoHeal && !healUnavailable) {
        const playerHud = page.locator('[data-hud="player"]');
        const hp = Number((await playerHud.getAttribute('data-hp')) ?? '0');
        const maxHp = Number((await playerHud.getAttribute('data-max-hp')) ?? '1');
        if (maxHp > 0 && hp / maxHp < 0.5) {
          if (debug) console.log('battle: auto-heal', hp, '/', maxHp);
          await tryClick(page.locator('[data-battle-command="bag"]'));
          pendingHeal = true;
          await page.waitForTimeout(40);
          continue;
        }
      }
      const command =
        mode === 'capture' && weakenPending
          ? page.locator('[data-battle-command="fight"]')
          : mode === 'capture'
            ? page.locator('[data-battle-command="bag"]')
            : page.locator('[data-battle-command="fight"]');
      if ((await command.count()) > 0) {
        if (debug) console.log('battle: choose', mode);
        await tryClick(command);
        await page.waitForTimeout(40);
        continue;
      }
    }
    const replacement = page.locator('[data-battle-party]:not([disabled])');
    if (await replacement.first().isVisible().catch(() => false)) {
      if (debug) console.log('battle: switch');
      await tryClick(replacement.first());
      await page.waitForTimeout(40);
      continue;
    }
    // No decision is available: the game is playing a message/animation beat.
    const result = await mashConfirmUntil(page, BATTLE_STOPS, '[data-battle-kind]');
    if (result === 'gone') return;
    if (result === 'exhausted') {
      stallAttempts += 1;
      if (process.env.PW_SMOKE_DEBUG === '1') {
        console.log('battle stall', stallAttempts, JSON.stringify(await battleDiagnostics(page)));
      }
      if (stallAttempts > Number(process.env.PW_SMOKE_STALL_LIMIT ?? '4')) throw new Error('Battle presentation did not reach a decision');
      // Stop spamming and let React's passive effects (the silent-beat
      // auto-advance) run before pressing more keys.
      await page.waitForTimeout(700);
    }
  }
  throw new Error('Battle did not finish');
}

async function battleDiagnostics(page: import('playwright').Page): Promise<unknown> {
  return page.evaluate(() => {
    const root = document.querySelector('[data-battle-kind]');
    const player = document.querySelector('[data-hud="player"]');
    const opponent = document.querySelector('[data-hud="opponent"]');
    const message = document.querySelector('.pw-battle-message-text');
    const buttons = Array.from(
      document.querySelectorAll(
        '[data-battle-command],[data-battle-move],[data-battle-bag-item],[data-battle-party],[data-battle-target],[data-battle-learn],[data-battle-shift]',
      ),
    ).map((node) => ({
      text: (node.textContent ?? '').slice(0, 40),
      tag: node.tagName,
      disabled: (node as HTMLButtonElement).disabled,
    }));
    // Read-only React inspection for diagnosing a stalled battle. This never
    // mutates the app; it locates the BattleSession fiber and reports its
    // current beat/index so a failure names the exact presentation state.
    interface FiberNode {
      readonly memoizedProps?: { readonly battle?: BattleRuntimeState } | null;
      readonly memoizedState?: HookNode | null;
      readonly return: FiberNode | null;
    }
    interface HookNode {
      readonly memoizedState?: unknown;
      readonly next?: HookNode | null;
    }
    let reactState: unknown = null;
    try {
      const fiberKey = root
        ? Object.keys(root).find((key) => key.startsWith('__reactFiber$'))
        : undefined;
      const rootRecord =
        root === null ? null : (root as unknown as Record<string, unknown>);
      let fiber = (
        rootRecord !== null && fiberKey !== undefined
          ? rootRecord[fiberKey]
          : null
      ) as FiberNode | null;
      while (fiber !== null && fiber.memoizedProps?.battle === undefined) {
        fiber = fiber.return;
      }
      const battle = fiber?.memoizedProps?.battle;
      if (fiber !== null && battle !== undefined) {
        const hooks: unknown[] = [];
        const effects: unknown[] = [];
        let hook = fiber.memoizedState ?? null;
        let guard = 0;
        let index: number | null = null;
        while (hook !== null && guard < 40) {
          const value = hook.memoizedState;
          if (
            value !== null &&
            typeof value === 'object' &&
            'create' in value &&
            'deps' in value
          ) {
            const effect = value as { create: unknown; deps: unknown };
            effects.push({
              deps: effect.deps,
              create:
                typeof effect.create === 'function'
                  ? String(effect.create).slice(0, 260)
                  : null,
            });
          } else if (
            value !== null &&
            typeof value === 'object' &&
            'current' in value
          ) {
            hooks.push('ref');
          } else {
            if (typeof value === 'number' && Number.isInteger(value) && index === null) {
              index = value;
            }
            hooks.push(value);
          }
          hook = hook.next ?? null;
          guard += 1;
        }
        const currentBeat = battle.beats[index ?? 0] ?? null;
        reactState = {
          battleId: battle.battleId,
          eventId: battle.eventId,
          finished: battle.finished,
          phase: battle.state.phase,
          beats: battle.beats.length,
          index,
          currentBeat,
          hooks,
          effects,
          reward: battle.reward
            ? {
                pendingMoveLearn:
                  battle.reward.pendingMoveLearn?.moveId ?? null,
                lines: battle.reward.lines.length,
              }
            : null,
        };
      }
    } catch (error) {
      reactState = { error: String(error) };
    }
    return {
      kind: root?.getAttribute('data-battle-kind'),
      phase: root?.getAttribute('data-battle-phase'),
      done: root?.getAttribute('data-battle-done'),
      paused: root?.getAttribute('data-paused'),
      reactState,
      playerName: player?.getAttribute('data-name'),
      playerHp: player?.getAttribute('data-hp'),
      playerMax: player?.getAttribute('data-max-hp'),
      opponentName: opponent?.getAttribute('data-name'),
      opponentHp: opponent?.getAttribute('data-hp'),
      opponentMax: opponent?.getAttribute('data-max-hp'),
      opponentStatus: opponent?.querySelector('[data-status]')?.getAttribute('data-status'),
      message: message?.textContent ?? null,
      controls: document.querySelectorAll('[data-battle-command]').length,
      learn: document.querySelectorAll('[data-battle-learn]').length,
      shift: document.querySelectorAll('[data-battle-shift]').length,
      party: document.querySelectorAll('[data-battle-party]').length,
      buttons,
    };
  });
}

async function finishPostBattle(
  page: import('playwright').Page,
): Promise<{ evolved: boolean; targetName: string }> {
  let evolved = false;
  let targetName = '';
  let lastState = '';
  const debugPost = process.env.PW_SMOKE_DEBUG === '1';
  for (let guard = 0; guard < 400; guard += 1) {
    const confirm = page.locator('[data-evolution-confirm="true"]');
    if (debugPost && ((await confirm.count()) > 0) !== (lastState === 'confirm')) {
      lastState = (await confirm.count()) > 0 ? 'confirm' : lastState;
      console.log('post: evolution confirm visible');
    }
    if ((await confirm.count()) > 0) {
      const evolve = page.locator('[data-evolution-evolve="true"]');
      if (await evolve.isDisabled()) {
        const option = page.locator('[data-evolution-option]:not([disabled])').first();
        await tryClick(option);
        await page.waitForTimeout(40);
      }
      const targetLabel = await page
        .locator('.pw-evolution-target')
        .innerText()
        .catch(() => '');
      const match = /^Evolve into (.+)\?$/.exec(targetLabel.trim());
      if (match !== null) targetName = match[1]!;
      if (debugPost) console.log('post: clicking evolve', targetName);
      await tryClick(page.locator('[data-evolution-evolve="true"]'));
      evolved = true;
      await page.waitForTimeout(60);
      continue;
    }
    const scene = page.locator('[data-evolution-scene="true"]');
    if ((await scene.count()) > 0) {
      if (debugPost && lastState !== 'scene') {
        lastState = 'scene';
        console.log('post: evolution scene visible');
      }
      await mashConfirmUntil(page, [], '[data-evolution-scene="true"]');
      continue;
    }
    const box = page.locator('[data-system-box]');
    if ((await box.count()) > 0) {
      if (debugPost && lastState !== 'box') {
        lastState = 'box';
        console.log('post: system box visible');
      }
      const result = await mashConfirmUntil(page, [], '[data-system-box]');
      if (result === 'exhausted') throw new Error('Progress box did not clear');
      continue;
    }
    if (
      (await page.locator('.pw-overworld').count()) > 0 &&
      (await page.locator('[data-overlay="pause"]').count()) === 0
    ) {
      return { evolved, targetName };
    }
    await page.waitForTimeout(20);
  }
  throw new Error('Post-battle sequence did not finish');
}

/**
 * The Heart-Cut confrontation. The unique target is a Lv 10 Mythical with a
 * base catch rate of 3, so the journey inflicts any major status its starter's
 * moves guarantee (Mareep's Thunder Wave or another status-condition move),
 * weakens it carefully with HUD readouts, then throws T1 balls until caught or
 * out. A starter without a status move falls back to weakening and balls.
 * Balls are ordinary Bag items; every throw is a real catch attempt.
 */
async function playDiancieCapture(
  page: import('playwright').Page,
): Promise<void> {
  const root = page.locator('[data-battle-kind]');
  let pendingMove: 'status' | 'attack' | null = null;
  let pendingHeal = false;
  let healUnavailable = false;
  let statusUnavailable = false;
  let statusAttempts = 0;
  let outOfBalls = false;
  let stallAttempts = 0;
  // The slice currently has no battle-use handler for Potions; this journey
  // never spends a turn on a battle item and heals at the Hearthmark instead.
  const allowBattleItems = false;
  const debug = process.env.PW_SMOKE_DEBUG === '1';
  for (let guard = 0; guard < 800; guard += 1) {
    if ((await root.count()) === 0) return;
    const learnDecline = page.locator('[data-battle-learn="decline"]');
    if (await learnDecline.isVisible().catch(() => false)) {
      await tryClick(learnDecline);
      await page.waitForTimeout(40);
      continue;
    }
    const shiftNo = page.locator('[data-battle-shift="no"]');
    if (await shiftNo.isVisible().catch(() => false)) {
      await tryClick(shiftNo);
      await page.waitForTimeout(40);
      continue;
    }
    const target = page.locator('[data-battle-target]:not([disabled])').first();
    if (pendingHeal && (await target.isVisible().catch(() => false))) {
      await tryClick(target);
      pendingHeal = false;
      await page.waitForTimeout(40);
      continue;
    }
    if (await page.locator('[data-battle-bag-list]').isVisible().catch(() => false)) {
      if (pendingHeal) {
        const potion = page.locator('[data-battle-bag-item="potion"]');
        if (await potion.isVisible().catch(() => false)) {
          await tryClick(potion);
        } else {
          healUnavailable = true;
          pendingHeal = false;
          await tryClick(page.locator('.pw-battle-back').first());
        }
        await page.waitForTimeout(40);
        continue;
      }
      const great = page.locator('[data-battle-bag-item="great-ball"]');
      const poke = page.locator('[data-battle-bag-item="poke-ball"]');
      if (await great.isVisible().catch(() => false)) {
        await tryClick(great);
      } else if (await poke.isVisible().catch(() => false)) {
        await tryClick(poke);
      } else {
        outOfBalls = true;
        await page.locator('.pw-battle-back').first().click();
      }
      await page.waitForTimeout(40);
      continue;
    }
    const moveButtons = page.locator('[data-battle-move]:not([disabled])');
    if ((await moveButtons.count()) > 0) {
      const ids = await moveButtons.evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute('data-battle-move') ?? ''),
      );
      const opponent = page.locator('[data-hud="opponent"]');
      const hp = Number((await opponent.getAttribute('data-hp')) ?? '0');
      const maxHp = Number((await opponent.getAttribute('data-max-hp')) ?? '1');
      const ratio = maxHp > 0 ? hp / maxHp : 1;
      let moveId: string | null;
      const playerName = await page
        .locator('[data-hud="player"]')
        .getAttribute('data-name')
        .catch(() => null);
      const stabTypes = stabTypesForName(playerName);
      const statusMove = pendingMove === 'status' ? statusMoveId(ids) : null;
      if (pendingMove === 'status' && statusMove === null) {
        statusUnavailable = true;
      }
      if (statusMove !== null) {
        moveId = statusMove;
      } else {
        moveId = ratio > 0.6 ? bestMoveId(ids, stabTypes) : weakestAttackId(ids);
      }
      if (moveId !== null) {
        await tryClick(page.locator(`[data-battle-move="${moveId}"]`));
      }
      pendingMove = null;
      await page.waitForTimeout(40);
      continue;
    }
    const commands = page.locator('[data-battle-command]');
    if ((await commands.count()) > 0) {
      if (outOfBalls) {
        await tryClick(page.locator('[data-battle-command="run"]'));
        await page.waitForTimeout(40);
        continue;
      }
      if (allowBattleItems && !healUnavailable) {
        const player = page.locator('[data-hud="player"]');
        const hp = Number((await player.getAttribute('data-hp')) ?? '0');
        const maxHp = Number((await player.getAttribute('data-max-hp')) ?? '1');
        if (maxHp > 0 && hp / maxHp < 0.5) {
          if (debug) console.log('battle: auto-heal', hp, '/', maxHp);
          await tryClick(page.locator('[data-battle-command="bag"]'));
          pendingHeal = true;
          await page.waitForTimeout(40);
          continue;
        }
      }
      const statusBadge = page.locator('[data-hud="opponent"] [data-status]');
      const status = (await statusBadge.count()) > 0
        ? await statusBadge.first().getAttribute('data-status')
        : null;
      const opponent = page.locator('[data-hud="opponent"]');
      const hp = Number((await opponent.getAttribute('data-hp')) ?? '0');
      const maxHp = Number((await opponent.getAttribute('data-max-hp')) ?? '1');
      const ratio = maxHp > 0 ? hp / maxHp : 1;
      if (!statusUnavailable && status === null) {
        if (statusAttempts >= MAX_STATUS_ATTEMPTS) {
          statusUnavailable = true;
        } else {
          await tryClick(page.locator('[data-battle-command="fight"]'));
          pendingMove = 'status';
          statusAttempts += 1;
          await page.waitForTimeout(40);
          continue;
        }
      }
      if (ratio > 0.45) {
        await tryClick(page.locator('[data-battle-command="fight"]'));
        pendingMove = 'attack';
        await page.waitForTimeout(40);
        continue;
      }
      await tryClick(page.locator('[data-battle-command="bag"]'));
      await page.waitForTimeout(40);
      continue;
    }
    const replacement = page.locator('[data-battle-party]:not([disabled])');
    if (await replacement.first().isVisible().catch(() => false)) {
      await tryClick(replacement.first());
      await page.waitForTimeout(40);
      continue;
    }
    const result = await mashConfirmUntil(page, BATTLE_STOPS, '[data-battle-kind]');
    if (result === 'gone') return;
    if (result === 'exhausted') {
      stallAttempts += 1;
      if (process.env.PW_SMOKE_DEBUG === '1') {
        console.log('diancie battle stall', stallAttempts, JSON.stringify(await battleDiagnostics(page)));
      }
      if (stallAttempts > Number(process.env.PW_SMOKE_STALL_LIMIT ?? '4')) throw new Error('Diancie battle presentation stalled');
      await page.waitForTimeout(700);
    }
  }
  throw new Error('Diancie battle did not finish');
}

async function createPendingSaveInSlot(
  page: import('playwright').Page,
  slotId: string,
  playerName: string,
): Promise<void> {
  const card = page.locator(`[data-slot-id="${slotId}"]`);
  if ((await card.getAttribute('data-slot-state')) !== 'empty') return;
  await card.getByRole('button', { name: 'New Game' }).click();
  await page.waitForSelector('.pw-overlay[data-overlay="name-entry"]');
  await page.locator('#pw-player-name').fill(playerName);
  await page.getByRole('button', { name: 'Create save' }).click();
  await page.waitForSelector('.pw-starter-select', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Back to saves' }).click();
  await page.waitForSelector('.pw-save-list');
  await page.waitForFunction(
    (id) =>
      document.querySelector(`[data-slot-id="${id}"]`)?.getAttribute('data-slot-state') !==
      'empty',
    slotId,
    { timeout: 30_000 },
  );
}

/**
 * A failed low-rate capture would otherwise need unlimited balls. The save
 * contract deliberately permits export/import replay, so the journey keeps a
 * pre-confrontation export and imports it back into its own slot when a real
 * attempt runs out of balls. The two spare slots are filled so the import
 * replaces the journey's slot instead of creating another save.
 */
async function importSaveReplacingSlot(
  page: import('playwright').Page,
  filePath: string,
  slotId: string,
): Promise<void> {
  await createPendingSaveInSlot(page, 'slot-2', 'Spare');
  await createPendingSaveInSlot(page, 'slot-3', 'Spare');
  const input = page.locator('input[type="file"]');
  await input.setInputFiles(filePath);
  await page.waitForSelector('[data-overlay="import"]');
  await page.waitForSelector(`#pw-import-target-${slotId}`, { timeout: 30_000 });
  await page.locator(`#pw-import-target-${slotId}`).check();
  await page.getByRole('button', { name: 'Import save' }).click();
  await page.waitForSelector('[data-overlay="import"]', {
    state: 'detached',
    timeout: 30_000,
  });
}

async function healPartyFromOverlay(
  page: import('playwright').Page,
): Promise<string[]> {
  await page.getByRole('button', { name: 'Heal Party' }).click();
  // Heal Party schedules an autosave whose saved notice can replace the
  // healed notice almost immediately; assert the healed HP readout instead.
  await page.waitForTimeout(200);
  const lines = await page.locator('.pw-healing-party li').allInnerTexts();
  for (const line of lines) {
    const match = /HP (\d+)\/(\d+)/.exec(line);
    if (match !== null) expect(Number(match[1])).toBe(Number(match[2]));
  }
  await page.getByRole('button', { name: 'Back' }).click();
  await page.waitForSelector('[data-overlay="healing"]', { state: 'detached' });
  return lines;
}

async function openPause(page: import('playwright').Page): Promise<void> {
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.waitForSelector('[data-overlay="pause"]');
}

async function closePause(page: import('playwright').Page): Promise<void> {
  await page.getByRole('button', { name: 'Back' }).click();
  await page.waitForSelector('[data-overlay="pause"]', { state: 'detached' });
}

async function openPauseScreen(
  page: import('playwright').Page,
  name: string,
  overlay: string,
): Promise<void> {
  await openPause(page);
  await page.getByRole('button', { name, exact: true }).click();
  await page.waitForSelector(`[data-overlay="${overlay}"]`);
}

async function closePauseScreen(
  page: import('playwright').Page,
): Promise<void> {
  await page.getByRole('button', { name: 'Back' }).click();
  await page.waitForSelector('[data-overlay="pause"]');
  await closePause(page);
}

async function readJournal(
  page: import('playwright').Page,
): Promise<Array<{ id: string; text: string }>> {
  await openPauseScreen(page, 'Journal', 'journal');
  const entries = await page
    .locator('.pw-journal-entry')
    .evaluateAll((nodes) =>
      nodes.map((node) => ({
        id: node.getAttribute('data-journal-id') ?? '',
        text: (node.textContent ?? '').trim(),
      })),
    );
  await closePauseScreen(page);
  return entries;
}

async function readStoredActiveSnapshot(
  page: import('playwright').Page,
): Promise<{
  id: string;
  revision: number;
  lastSavedAt: string | null;
  money: number | null;
} | null> {
  return page.evaluate(async () => {
    interface StoredSlot {
      readonly activeSnapshotId?: string | null;
    }
    interface StoredSnapshotRow {
      readonly id: string;
      readonly revision: number;
      readonly snapshot?: {
        readonly lastSavedAt?: string | null;
        readonly player?: { readonly money?: number | null } | null;
      } | null;
    }
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('pokeworld-saves');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    try {
      const slot = await new Promise<StoredSlot | undefined>((resolve, reject) => {
        const tx = db.transaction('slots', 'readonly');
        const request = tx.objectStore('slots').get('slot-1');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      const activeId: string | null = slot?.activeSnapshotId ?? null;
      if (activeId === null) return null;
      const snapshot = await new Promise<StoredSnapshotRow | undefined>((resolve, reject) => {
        const tx = db.transaction('snapshots', 'readonly');
        const request = tx.objectStore('snapshots').get(activeId);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      if (snapshot === null || snapshot === undefined) return null;
      return {
        id: snapshot.id,
        revision: snapshot.revision,
        lastSavedAt: snapshot.snapshot?.lastSavedAt ?? null,
        money: snapshot.snapshot?.player?.money ?? null,
      };
    } finally {
      db.close();
    }
  });
}

async function waitForSaveCommit(
  page: import('playwright').Page,
  before: Awaited<ReturnType<typeof readStoredActiveSnapshot>>,
  timeoutMs = 30_000,
): Promise<void> {
  const started = Date.now();
  for (;;) {
    const current = await readStoredActiveSnapshot(page);
    if (
      current !== null &&
      (before === null ||
        current.id !== before.id ||
        current.revision !== before.revision ||
        current.lastSavedAt !== before.lastSavedAt)
    ) {
      return;
    }
    if (Date.now() - started > timeoutMs) {
      throw new Error('Manual save did not commit to IndexedDB within 30s');
    }
    await page.waitForTimeout(100);
  }
}

async function saveNow(page: import('playwright').Page): Promise<void> {
  const before = await readStoredActiveSnapshot(page);
  await openPauseScreen(page, 'Save', 'save-menu');
  await page.getByRole('button', { name: 'Save Now' }).click({ timeout: 10_000 });
  // The menu's "Saved." label can already be on screen from an earlier write;
  // wait for the actual stored snapshot to change before relying on it.
  await waitForSaveCommit(page, before);
  await closePauseScreen(page);
}

async function exportSnapshot(
  page: import('playwright').Page,
  testInfo: import('playwright/test').TestInfo,
  fileName: string,
): Promise<string> {
  await openPauseScreen(page, 'Save', 'save-menu');
  const downloadPromise = page.waitForEvent('download', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const download = await downloadPromise;
  const file = testInfo.outputPath(fileName);
  await download.saveAs(file);
  await closePauseScreen(page);
  return readFileSync(file, 'utf8');
}

async function contentFacts(): Promise<import('@pokeworld/core').SaveContentFacts> {
  const source = new DirectoryChunkSource(path.join(contentDir, 'chunks'));
  const session = await openContent(content.manifest, source);
  return loadSaveContentFacts(session);
}

function validateExport(
  text: string,
  facts: import('@pokeworld/core').SaveContentFacts,
  label: string,
): SaveSnapshot {
  const parsed = parseSaveExport(JSON.parse(text));
  if (!parsed.ok) {
    throw new Error(`Export ${label} is invalid: ${parsed.code} ${parsed.message}`);
  }
  const issues = validateSaveSnapshot(parsed.snapshot, facts);
  expect(issues, `save invariants for ${label}`).toEqual([]);
  return parsed.snapshot;
}

function savedLocationTile(
  nav: Navigator,
  location: { readonly subAreaId: string; readonly anchorId: string },
): { mapId: string; tile: { x: number; y: number } } {
  const mapId = nav.mapIdForSubArea(location.subAreaId);
  const map = nav.maps[mapId]!;
  const at = /^at-(\d+)-(\d+)$/.exec(location.anchorId);
  if (at !== null) {
    return { mapId, tile: { x: Number(at[1]), y: Number(at[2]) } };
  }
  const spawn = map.spawns.find((candidate) => candidate.anchorId === location.anchorId);
  if (spawn === undefined) {
    throw new Error(`Saved location anchor ${location.anchorId} is not on ${mapId}`);
  }
  return { mapId, tile: { x: spawn.tileX, y: spawn.tileY } };
}

async function ensureAudino(nav: Navigator): Promise<void> {
  if (nav.nearestSpawn(new Set(['audino'])) !== null) return;
  // Respawns refresh after leaving the sub-area: step into the archive and
  // straight back out through its real door.
  await nav.crossTransition('starter-archive');
  await nav.crossTransition('starter-town');
}

async function waitForOverworldFree(
  page: import('playwright').Page,
): Promise<void> {
  // The dialogue box can be gone for a frame while its close, quest-beat
  // autosave or blocker cleanup finishes. The Menu action is available only
  // when the dialogue is fully closed, nothing is busy and no blocker owns
  // the world; waiting for it keeps the next target's movement from being
  // swallowed (or its first Interact from consuming a leftover dialogue).
  await page.waitForFunction(
    () => {
      const button = document.querySelector<HTMLButtonElement>(
        '.pw-world-actions button',
      );
      return button !== null && !button.disabled;
    },
    null,
    { timeout: 15_000 },
  );
  await page.waitForTimeout(250);
}

async function interactAndAdvance(
  page: import('playwright').Page,
  nav: Navigator,
  objectId: string,
): Promise<void> {
  await nav.faceAndInteract(objectId);
  await page.waitForSelector('.pw-dialogue', { timeout: 30_000 });
  await advanceDialogue(page);
  await waitForOverworldFree(page);
}

async function enterObjectAndAdvance(
  page: import('playwright').Page,
  nav: Navigator,
  objectId: string,
): Promise<void> {
  await nav.stepOntoObject(objectId);
  await page.waitForSelector('.pw-dialogue', { timeout: 30_000 });
  await advanceDialogue(page);
  await waitForOverworldFree(page);
}

test('production slice journey on one save', async ({ page }, testInfo) => {
  const started = Date.now();
  test.setTimeout(Number(process.env.PW_SMOKE_TIMEOUT_MS ?? String(10 * 60 * 1000)));
  const collected: MessageEntry[] = [];
  page.on('pageerror', (error) => console.log('[pageerror]', error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') console.log('[console.error]', message.text());
  });
  const step = async (name: string): Promise<void> => {
    console.log(`[slice-smoke] ${time(started)} ${name}`);
  };

  await page.goto('/');
  await page.waitForSelector('.pw-title');
  const t0Skin = await page.locator('.pw-app').evaluate((node) => ({
    skin: node.getAttribute('data-skin'),
    panel: getComputedStyle(node).getPropertyValue('--pw-panel-url'),
  }));
  expect(t0Skin.skin).toBe('t0');
  expect(t0Skin.panel).toContain('art/t0/ui/panel.png');
  expect(
    await page
      .getByRole('button', { name: 'Play' })
      .evaluate((node) => getComputedStyle(node).borderImageSource),
  ).toMatch(/art\/t0\/ui\/button(?:-primary)?\.png/);
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
  await page.getByRole('button', { name: 'Play' }).click();
  await page.waitForSelector('.pw-save-list');
  await step('title');

  // New game: name entry writes the starter-pending save, then six are rolled.
  await page
    .locator('[data-slot-id="slot-1"]')
    .getByRole('button', { name: 'New Game' })
    .click();
  await page.waitForSelector('.pw-overlay[data-overlay="name-entry"]');
  await page.locator('#pw-player-name').fill('Smoke');
  await page.getByRole('button', { name: 'Create save' }).click();
  const starter = await chooseStarter(page, testInfo);
  await step(
    `starter chosen ${starter.speciesId} (effort ${starter.effort}, target battles ${starter.targetBattles}, status ${starter.statusMove ?? 'none'}, rolls ${starter.rolls})`,
  );

  // Handoff: the Archivist dialogue, kit prompt, the intro screen, then
  // entering the archive.
  await advanceDialogue(page);
  await page.waitForFunction(
    () =>
      document.querySelector('.pw-handoff')?.getAttribute('data-handoff-stage') ===
      'ready',
    null,
    { timeout: 30_000 },
  );
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Begin' }).click();
  await waitForOverworld(page, "The Archivist's Archive");
  await page.waitForSelector('.pw-world-canvas canvas');
  await page.waitForTimeout(400);
  await step('handoff and archive');

  const nav = new Navigator(page, content);
  nav.setMap('starter-archive', { x: 10, y: 12 });
  await nav.crossTransition('starter-town');
  await step(`starter town at ${nav.describe()}`);

  // Wild encounter: weaken and catch an Audino (town habitat, high EXP
  // yield), then repeat Audino battles until a level-up evolution is offered
  // and the starter is ground to the level needed for Marlow's gym.
  let captured = false;
  let evolved = false;
  let evolvedName = '';
  let battlesFought = 0;
  while (!captured || !evolved || battlesFought < starter.targetBattles) {
    if (battlesFought > starter.targetBattles + 10) {
      throw new Error(
        `No capture, evolution, and level ${GYM_STARTER_LEVEL} after ${battlesFought} Audino battles ` +
          `(captured=${captured}, evolved=${evolved}, target=${starter.targetBattles})`,
      );
    }
    // Battle Potions are not usable in the current slice handler set; the
    // field-heal point restores HP/PP/status for free before each real battle.
    await nav.stepOntoObject('hearthmark-field-heal');
    await page.waitForSelector('[data-overlay="healing"]', { timeout: 30_000 });
    await healPartyFromOverlay(page);
    await ensureAudino(nav);
    const spawn = await nav.triggerSpawn(new Set(['audino']));
    if (battlesFought === 0) {
      await step(`wild battle vs ${spawn.speciesId} Lv${spawn.level}`);
    } else if (process.env.PW_SMOKE_DEBUG === '1') {
      console.log(`[slice-smoke] ${time(started)} battle ${battlesFought + 1} vs ${spawn.speciesId}`);
    }
    const wantCapture = !captured;
    await playBattle(page, wantCapture ? 'capture' : 'fight');
    if (process.env.PW_SMOKE_DEBUG === '1') {
      console.log(`[slice-smoke] ${time(started)} battle settled, post-battle`);
    }
    const post = await finishPostBattle(page);
    if (process.env.PW_SMOKE_DEBUG === '1') {
      console.log(`[slice-smoke] ${time(started)} post-battle done, evolved=${post.evolved}`);
    }
    nav.removeSpawn(spawn.spawnId);
    battlesFought += 1;
    if (post.evolved) {
      evolved = true;
      evolvedName = post.targetName;
    }
    if (wantCapture) {
      const log = await pauseMessageLog(page);
      collected.push(...log);
      captured = log.some((entry) => /Gotcha! .*was caught!/.test(entry.text));
    }
  }
  const evolutionLog = await pauseMessageLog(page);
  collected.push(...evolutionLog);
  expect(captured, 'a wild capture happened').toBe(true);
  expect(evolved, 'at least one evolution happened').toBe(true);
  expect(evolvedName.length).toBeGreaterThan(0);
  expect(collected.some((entry) => /grew to Lv\./.test(entry.text))).toBe(true);
  expect(collected.some((entry) => /evolved into/.test(entry.text))).toBe(true);
  await step(
    `captured, evolved into ${evolvedName}, and reached Lv${GYM_STARTER_LEVEL}+ after ${battlesFought} Audino battles`,
  );

  // Save, reload the page, Continue from IndexedDB, then export and validate.
  const speciesIdByName = new Map(
    Object.values(species).map((entry) => [entry.name, entry.id] as const),
  );
  const evolvedSpeciesId = speciesIdByName.get(evolvedName);
  expect(evolvedSpeciesId, `a species named ${evolvedName}`).toBeDefined();
  const savedTile = { ...nav.tile! };
  await saveNow(page);
  await step('manual save');
  await page.reload();
  await page.waitForSelector('.pw-title');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
  await page.getByRole('button', { name: 'Play' }).click();
  await page.waitForSelector('.pw-save-list');
  await page
    .locator('[data-slot-id="slot-1"]')
    .getByRole('button', { name: 'Continue' })
    .click();
  await waitForOverworld(page, 'Starter Town');
  await page.waitForSelector('.pw-world-canvas canvas');
  await page.waitForTimeout(500);
  nav.setMap('starter-town', savedTile);
  await step('reloaded and continued the save');
  const facts = await contentFacts();
  const evolutionExport = validateExport(
    await exportSnapshot(page, testInfo, 'export-after-evolution.json'),
    facts,
    'after evolution',
  );
  expect(evolutionExport.player.name).toBe('Smoke');
  expect(evolutionExport.chosenStarter?.speciesId).toBe(starter.speciesId);
  expect(evolutionExport.rivalStarter?.speciesId).not.toBe(starter.speciesId);
  const starterInstance = evolutionExport.party.instances.find(
    (instance) => instance.id === evolutionExport.chosenStarter?.instanceId,
  );
  expect(starterInstance?.speciesId).toBe(evolvedSpeciesId);
  expect(
    evolutionExport.dexRecords.find((record) => record.speciesId === 'audino')
      ?.caught,
  ).toBe(true);
  expect(evolutionExport.flags).toEqual(
    expect.arrayContaining(['world.handoff-complete', 'world.starter-kit-given']),
  );
  expect(evolutionExport.location).not.toBeNull();
  const reloadedAt = savedLocationTile(nav, evolutionExport.location!);
  if (process.env.PW_SMOKE_DEBUG === '1') {
    console.log(
      `[slice-smoke] local tile ${JSON.stringify(savedTile)} but save loaded at ${JSON.stringify(evolutionExport.location)}`,
    );
  }
  nav.setMap(reloadedAt.mapId, reloadedAt.tile);
  await step('export validated with real content invariants');

  // Healing: enter the service interior, Heal Party, and leave healed.
  await nav.crossTransition('starter-town-healing');
  await nav.faceAndInteract('healer');
  await page.waitForSelector('[data-overlay="healing"]', { timeout: 30_000 });
  const healedParty = await healPartyFromOverlay(page);
  expect(healedParty.length).toBeGreaterThan(0);
  await nav.crossTransition('starter-town');
  await step('healing service');

  // Shop: buy a Great Ball, confirm, and check the wallet changes. The
  // Great Ball is saved for the low-catch-rate Heart-Cut confrontation.
  await nav.crossTransition('starter-town-shop');
  await nav.faceAndInteract('shopkeeper');
  await page.waitForSelector('[data-overlay="shop"]', { timeout: 30_000 });
  expect(await page.locator('.pw-shop-money').innerText()).toContain('₽3000');
  await page.getByRole('button', { name: /^Buy Great Ball — / }).click();
  await page.getByRole('button', { name: 'Confirm purchase' }).click();
  await page.waitForFunction(
    () =>
      document.querySelector('.pw-shop-money')?.textContent?.includes('₽2400') ??
      false,
    null,
    { timeout: 30_000 },
  );
  await page.getByRole('button', { name: 'Back' }).click();
  await page.waitForSelector('[data-overlay="shop"]', { state: 'detached' });
  await nav.crossTransition('starter-town');
  await step('shop purchase');

  // Orris: discover the side quest in Starter Town, recover the three seed
  // crates in Millrace Run, and return them.
  await interactAndAdvance(page, nav, 'orris');
  await step('orris quest discovered');
  await nav.crossTransition('millrace-run');
  for (const crate of [
    'orchard-seed-crate-1',
    'orchard-seed-crate-2',
    'orchard-seed-crate-3',
  ]) {
    await nav.faceAndInteract(crate);
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(300);
  await step('seed crates recovered');
  await nav.crossTransition('starter-town');
  await interactAndAdvance(page, nav, 'orris');
  await step('orris quest returned');
  await saveNow(page);
  const afterOrris = validateExport(
    await exportSnapshot(page, testInfo, 'export-after-orris.json'),
    facts,
    'after Orris',
  );
  console.log(
    '[slice-smoke] after Orris',
    JSON.stringify({
      money: afterOrris.player.money,
      quest: afterOrris.quests['side.orchard-second-harvest'],
      miracleSeed:
        afterOrris.bag.items.find((stack) => stack.itemId === 'miracle-seed')
          ?.quantity ?? 0,
    }),
  );
  expect(afterOrris.quests['side.orchard-second-harvest']).toMatchObject({
    status: 'complete',
  });
  expect(afterOrris.player.money).toBe(3400);
  expect(
    afterOrris.bag.items.find((stack) => stack.itemId === 'miracle-seed')
      ?.quantity,
  ).toBe(1);

  // Marlow's gym: enter the gym, read the pre-battle line, win the trainer
  // battle, then talk to Marlow again for the badge line.
  await nav.crossTransition('marlow-gym');
  await nav.faceAndInteract('marlow');
  await page.waitForSelector('.pw-dialogue', { timeout: 30_000 });
  await advanceDialogue(page);
  await page.waitForSelector('[data-battle-kind]', { timeout: 30_000 });
  expect(await page.locator('[data-battle-kind]').getAttribute('data-battle-kind')).toBe(
    'trainer',
  );
  await playBattle(page, 'fight');
  await finishPostBattle(page);
  const gymLog = await pauseMessageLog(page);
  collected.push(...gymLog);
  expect(gymLog.some((entry) => entry.text.includes('You defeated Marlow!'))).toBe(true);
  expect(
    gymLog.some((entry) => entry.text.includes('You got ₽1000 for winning!')),
  ).toBe(true);
  await interactAndAdvance(page, nav, 'marlow');
  await nav.crossTransition('starter-town');
  await step('Marlow gym battle and badge');
  await saveNow(page);
  const afterGym = validateExport(
    await exportSnapshot(page, testInfo, 'export-after-gym.json'),
    facts,
    'after gym',
  );
  console.log(
    '[slice-smoke] after gym',
    JSON.stringify({
      money: afterGym.player.money,
      badges: afterGym.progress.badges,
      orris: afterGym.quests['side.orchard-second-harvest'],
    }),
  );
  expect(afterGym.progress.badges).toContain('hearthplain-badge');
  expect(afterGym.quests['side.orchard-second-harvest']).toMatchObject({
    status: 'complete',
  });
  expect(afterGym.player.money).toBe(4400);

  // Heal at the Hearthmark field point (an enter-bound site) before the final
  // stretch.
  await nav.stepOntoObject('hearthmark-field-heal');
  await page.waitForSelector('[data-overlay="healing"]', { timeout: 30_000 });
  await healPartyFromOverlay(page);
  await step('hearthmark field heal');

  // Second shop visit: spend the Orris and gym money on Great Balls for the
  // low-catch-rate Diancie confrontation.
  await nav.crossTransition('starter-town-shop');
  await nav.faceAndInteract('shopkeeper');
  await page.waitForSelector('[data-overlay="shop"]', { timeout: 30_000 });
  expect(await page.locator('.pw-shop-money').innerText()).toContain('₽4400');
  await page.getByRole('button', { name: /^Buy Great Ball — / }).click();
  for (let index = 1; index < 7; index += 1) {
    await page.getByRole('button', { name: 'Increase quantity' }).click();
  }
  await page.getByRole('button', { name: 'Confirm purchase' }).click();
  await page.waitForFunction(
    () =>
      document.querySelector('.pw-shop-money')?.textContent?.includes('₽200') ??
      false,
    null,
    { timeout: 30_000 },
  );
  await page.getByRole('button', { name: 'Back' }).click();
  await page.waitForSelector('[data-overlay="shop"]', { state: 'detached' });
  await nav.crossTransition('starter-town');
  await step('bought Great Balls for the Heart-Cut');

  // Bike/dash: crank-pin, mill refit, and the test ride.
  await nav.crossTransition('millrace-run');
  await enterObjectAndAdvance(page, nav, 'bike-crank-pin');
  await enterObjectAndAdvance(page, nav, 'delivery-bike');
  await enterObjectAndAdvance(page, nav, 'millrace-crossing');
  await step('bike/dash task complete');
  const beforeDiancieLog = await pauseMessageLog(page);
  collected.push(...beforeDiancieLog);
  expect(
    beforeDiancieLog.some((entry) =>
      entry.text.includes('The storm scattered the new orchard'),
    ),
  ).toBe(true);
  expect(
    beforeDiancieLog.some((entry) =>
      entry.text.includes('The millrace crossing holds.'),
    ),
  ).toBe(true);

  // Diancie: learn the Singing Seam, set the pattern-pegs in bow/brace/bloom
  // order, then set the diamond struts in the same order to open the Heart-Cut.
  await nav.crossTransition('quarry-stair');
  await interactAndAdvance(page, nav, 'quarry-master');
  for (const id of [
    'diancie-crack-line-1',
    'diancie-crack-line-2',
    'diancie-crack-line-3',
    'diancie-dance-marks',
  ]) {
    await interactAndAdvance(page, nav, id);
  }
  await step('diancie singing seam');
  for (const id of [
    'diancie-ledge-bow',
    'diancie-ledge-brace',
    'diancie-ledge-bloom',
  ]) {
    await interactAndAdvance(page, nav, id);
  }
  await step('diancie carbink dance');
  await saveNow(page);
  const afterDance = validateExport(
    await exportSnapshot(page, testInfo, 'export-after-dance.json'),
    facts,
    'after carbink dance',
  );
  console.log(
    '[slice-smoke] after dance',
    JSON.stringify({
      quest: afterDance.quests['mythical.diancie'],
      flags: afterDance.flags.filter((flag) => flag.startsWith('mythical.diancie.')),
    }),
  );
  expect(afterDance.quests['mythical.diancie']).toMatchObject({
    status: 'active',
    beatId: 'diamond-storm',
  });
  expect(afterDance.flags).toEqual(
    expect.arrayContaining([
      'mythical.diancie.peg-bow-held',
      'mythical.diancie.peg-brace-held',
      'mythical.diancie.peg-bloom-held',
    ]),
  );
  for (const id of [
    'diancie-seam-bow',
    'diancie-seam-brace',
    'diancie-seam-bloom',
  ]) {
    await interactAndAdvance(page, nav, id);
  }
  await step('diancie diamond storm: Heart-Cut open');

  // Export the pre-confrontation journey. It is the legal replay point if the
  // low catch rate exhausts the T1 balls.
  await saveNow(page);
  const preDianciePath = testInfo.outputPath('export-before-diancie.json');
  const preDiancie = validateExport(
    await exportSnapshot(page, testInfo, 'export-before-diancie.json'),
    facts,
    'before Diancie',
  );
  expect(preDiancie.quests['mythical.diancie']).toMatchObject({
    status: 'active',
    beatId: 'heart-cut',
  });
  expect(preDiancie.flags).toContain('mythical.diancie.heart-cut-open');
  expect(
    preDiancie.uniqueSlots.find((slot) => slot.speciesId === 'diancie')?.state,
  ).toBe('unacquired');
  await step('pre-Diancie save exported');

  // Heart-Cut: run from the first confrontation to prove the retryable unique
  // retreat, then re-engage and capture.
  await nav.crossTransition('quarry-stair-heart-cut');
  await nav.triggerUniqueSpawn();
  expect(await page.locator('[data-battle-kind]').getAttribute('data-battle-kind')).toBe(
    'unique',
  );
  await playBattle(page, 'run');
  await finishPostBattle(page);
  const retreatLog = await pauseMessageLog(page);
  collected.push(...retreatLog);
  expect(
    retreatLog.some((entry) =>
      entry.text.includes('presence fades... it will be there when you return.'),
    ),
  ).toBe(true);
  expect(retreatLog.some((entry) => /Gotcha! Diancie was caught/.test(entry.text))).toBe(
    false,
  );
  await step('unique retreat');

  await nav.triggerUniqueSpawn();
  let capturedDiancie = false;
  let attempts = 0;
  while (!capturedDiancie) {
    attempts += 1;
    await playDiancieCapture(page);
    await finishPostBattle(page);
    const captureLog = await pauseMessageLog(page);
    collected.push(...captureLog);
    capturedDiancie = captureLog.some((entry) =>
      /Gotcha! Diancie was caught!/.test(entry.text),
    );
    if (capturedDiancie) break;
    if (attempts >= 6) throw new Error('Diancie was not captured after six attempts');
    await step(`Diancie attempt ${attempts} failed; replaying the pre-Diancie save`);
    await page.reload();
    await page.waitForSelector('.pw-title');
    await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
    await page.getByRole('button', { name: 'Play' }).click();
    await page.waitForSelector('.pw-save-list');
    await importSaveReplacingSlot(page, preDianciePath, 'slot-1');
    await page
      .locator('[data-slot-id="slot-1"]')
      .getByRole('button', { name: 'Continue' })
      .click();
    await waitForOverworld(page, 'Quarry Stair');
    await page.waitForSelector('.pw-world-canvas canvas');
    await page.waitForTimeout(500);
    const replayAt = savedLocationTile(nav, preDiancie.location!);
    nav.setMap(replayAt.mapId, replayAt.tile);
    await nav.crossTransition('quarry-stair-heart-cut');
    await nav.triggerUniqueSpawn();
  }
  await step(`Diancie captured after ${attempts} attempt(s)`);

  await nav.crossTransition('quarry-stair');
  await step('left the Heart-Cut');

  // Final save/export, journal and message log.
  await saveNow(page);
  const finalExport = validateExport(
    await exportSnapshot(page, testInfo, 'export-final.json'),
    facts,
    'final',
  );
  expect(finalExport.quests['side.orchard-second-harvest']).toMatchObject({
    status: 'complete',
  });
  expect(finalExport.quests['mythical.diancie']).toMatchObject({
    status: 'complete',
  });
  expect(finalExport.progress.badges).toContain('hearthplain-badge');
  expect(finalExport.flags).toEqual(
    expect.arrayContaining([
      'world.handoff-complete',
      'world.starter-kit-given',
      'world.orchard.crate.1',
      'world.orchard.crate.2',
      'world.orchard.crate.3',
      'side.orchard-second-harvest.crates-recovered',
      'world.orchard.crates-returned',
      'side.orchard-second-harvest.orchard-replanted',
      'world.bike-dash.crank-pin',
      'world.bike-dash.refit',
      'world.bike-dash.complete',
      'world.diancie.quarry-master-heard',
      'world.diancie.crack-line.1',
      'world.diancie.crack-line.2',
      'world.diancie.crack-line.3',
      'world.diancie.dance-marks-read',
      'mythical.diancie.dance-learned',
      'mythical.diancie.peg-bow-held',
      'mythical.diancie.peg-brace-held',
      'mythical.diancie.peg-bloom-held',
      'mythical.diancie.diamond-storm',
      'mythical.diancie.strut-bow-held',
      'mythical.diancie.strut-brace-held',
      'mythical.diancie.strut-bloom-held',
      'mythical.diancie.heart-cut-open',
      'mythical.diancie.colony-settled',
    ]),
  );
  expect(finalExport.world.fieldAbilities).toContain('bike-dash');
  expect(finalExport.player.money).toBe(200);
  expect(finalExport.lastHealingPoint).not.toBeNull();
  const bagQuantity = (itemId: string): number =>
    finalExport.bag.items.find((stack) => stack.itemId === itemId)?.quantity ?? 0;
  expect(bagQuantity('miracle-seed')).toBe(1);
  expect(bagQuantity('potion')).toBeLessThanOrEqual(5);
  expect(bagQuantity('great-ball')).toBeLessThanOrEqual(8);
  const finalStarter = finalExport.party.instances.find(
    (instance) => instance.id === finalExport.chosenStarter?.instanceId,
  );
  expect(finalStarter?.speciesId).toBe(evolvedSpeciesId);
  const diancieSlot = finalExport.uniqueSlots.find(
    (slot) => slot.speciesId === 'diancie',
  );
  expect(diancieSlot).toMatchObject({ speciesId: 'diancie', state: 'acquired' });
  const allInstances = [
    ...finalExport.party.instances,
    ...finalExport.boxes.boxes.flatMap((box) => box.instances),
  ];
  const diancieInstance = allInstances.find(
    (instance) => instance.speciesId === 'diancie',
  );
  expect(diancieInstance).toMatchObject({ speciesId: 'diancie', level: 10 });
  expect((diancieSlot as { ownerInstanceId?: string } | undefined)?.ownerInstanceId).toBe(
    diancieInstance?.id,
  );
  expect(
    finalExport.dexRecords.find((record) => record.speciesId === 'diancie'),
  ).toMatchObject({ seen: true, caught: true });

  const journal = await readJournal(page);
  const orchardEntry = journal.find(
    (entry) => entry.id === 'side.orchard-second-harvest',
  );
  expect(orchardEntry, 'Orris quest journal entry').toBeDefined();
  expect(orchardEntry!.text).toContain("The Orchard's Second Harvest");
  expect(orchardEntry!.text).toContain('Done');
  // A finished quest shows its final beat, so the return objective is the
  // visible one; the recovered-crates beat is covered by the save flags.
  expect(orchardEntry!.text).toContain('Return them');
  expect(orchardEntry!.text).toContain('Bring the seed crates back to Orris');
  expect(orchardEntry!.text).toContain('Return the seed crates to Orris');
  const diancieEntry = journal.find((entry) => entry.id === 'mythical.diancie');
  expect(diancieEntry, 'Diancie quest journal entry').toBeDefined();
  expect(diancieEntry!.text).toContain("The Heart-Cut's Song");
  expect(diancieEntry!.text).toContain('Done');
  const finalLog = await pauseMessageLog(page);
  collected.push(...finalLog);
  expect(finalLog.length).toBeGreaterThan(0);
  expect(
    finalLog.some((entry) => /Gotcha! Diancie was caught!/.test(entry.text)),
  ).toBe(true);
  await step('journal and message log verified');

  await testInfo.attach('journey-messages.json', {
    body: JSON.stringify(collected, null, 2),
    contentType: 'application/json',
  });
  console.log(`[slice-smoke] completed in ${time(started)} (${battlesFought} Audino battles)`);
});
