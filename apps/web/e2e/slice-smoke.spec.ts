// Production-build Chromium slice journey. One save, real UI and real
// IndexedDB, no test bridge. See apps/web/e2e/README.md for the local browser
// caveat (system Chrome fallback when Playwright's bundled Chromium is absent).
import { test, expect } from 'playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseSaveExport,
  validateSaveSnapshot,
  type SaveSnapshotV1,
} from '@pokeworld/core';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { loadSaveContentFacts, openContent } from '@pokeworld/application';
import { loadContent } from './content.mjs';
import { Navigator } from './support/navigator';

const contentDir = fileURLToPath(
  new URL('../../../.generated/content', import.meta.url),
);
const content = loadContent(contentDir);
const evolutions = content.family('evolutions');
const species = content.family('species');
const moves = content.family('moves');

const time = (start: number): string => `${((Date.now() - start) / 1000).toFixed(1)}s`;

function experienceForLevel(growthRate: string, level: number): number {
  const n = level;
  if (n === 1) return 0;
  const n3 = n * n * n;
  switch (growthRate) {
    case 'fast':
      return Math.floor((4 * n3) / 5);
    case 'medium-fast':
      return n3;
    case 'medium-slow':
      return Math.max(0, Math.floor((6 * n3) / 5 - 15 * n * n + 100 * n - 140));
    case 'slow':
      return Math.floor((5 * n3) / 4);
    default:
      return 0;
  }
}

/** How many Lv 5 Audino battles this starter needs to reach an evolution. */
function evolutionEffort(speciesId: string): number {
  const sp: any = species[speciesId];
  if (sp === undefined) return Number.POSITIVE_INFINITY;
  let effort = Number.POSITIVE_INFINITY;
  for (const evolution of Object.values(evolutions) as any[]) {
    if (evolution.sourceFormKey !== speciesId) continue;
    if (evolution.method === 'friendship') {
      // Friendship evolves around five Audino battles (level-ups + battles).
      effort = Math.min(effort, 5);
      continue;
    }
    if (evolution.method !== 'level-up') continue;
    const levelCondition = evolution.conditions.find((c: any) => c.kind === 'level');
    if (levelCondition === undefined) continue;
    const needed =
      experienceForLevel(sp.growthRate, levelCondition.level) -
      experienceForLevel(sp.growthRate, 5);
    effort = Math.min(effort, Math.ceil(needed / 390));
  }
  return effort;
}

type MessageEntry = { kind: string; text: string };

async function readDialogueLog(page: import('playwright').Page): Promise<MessageEntry[]> {
  const logButton = page.locator('[data-action="message-log"]');
  if ((await logButton.count()) === 0) return [];
  await logButton.first().click();
  await page.waitForSelector('[data-message-log-dialog]');
  const entries = await page
    .locator('[data-message-id]')
    .evaluateAll((nodes) =>
      nodes.map((node) => ({
        kind: node.getAttribute('data-message-kind') ?? '',
        text: (node.textContent ?? '').trim(),
      })),
    );
  await page.getByRole('button', { name: 'Close' }).click();
  return entries;
}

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
      await prompt.first().click();
      await page.waitForTimeout(30);
      continue;
    }
    const dialogue = page.locator('.pw-dialogue');
    if ((await dialogue.count()) === 0) return;
    const text = dialogue.locator('[data-dialogue-text="true"]');
    if ((await text.count()) > 0) {
      await text.click();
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
  testInfo: import('playwright').TestInfo,
): Promise<{ speciesId: string; effort: number; rolls: number }> {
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
      .map((card) => ({ ...card, effort: evolutionEffort(card.speciesId) }))
      .sort((left, right) => left.effort - right.effort);
    await testInfo.attach(`starter-roll-${rolls}.json`, {
      body: JSON.stringify(ranked, null, 2),
      contentType: 'application/json',
    });
    if (ranked[0]!.effort <= 9) {
      const chosen = ranked[0]!;
      await page
        .locator(`.pw-starter-card[data-species="${chosen.speciesId}"] input[type="radio"]`)
        .check();
      await page.getByRole('button', { name: 'Confirm starter' }).click();
      await page.waitForSelector('.pw-handoff', { timeout: 30_000 });
      return { speciesId: chosen.speciesId, effort: chosen.effort, rolls };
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

function bestMoveId(available: string[]): string | null {
  let best: string | null = null;
  let bestPower = -1;
  for (const moveId of available) {
    const move: any = moves[moveId];
    const power = move?.basePower ?? 0;
    if (power > bestPower) {
      bestPower = power;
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
    const move: any = moves[moveId];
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
  return page.evaluate(
    async ({ stopSelectors: stops, gone, keyName }) => {
      const stopped = (): boolean =>
        stops.some((selector) => document.querySelector(selector) !== null);
      for (let iteration = 0; iteration < 800; iteration += 1) {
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
    { stopSelectors, gone: goneSelector, keyName: key },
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
 * Play one battle to completion. Capture mode throws the chosen ball on the
 * first command; fight mode uses the strongest available move.
 */
async function playBattle(
  page: import('playwright').Page,
  mode: 'capture' | 'fight',
  ballId = 'poke-ball',
): Promise<void> {
  const root = page.locator('[data-battle-kind]');
  let weakenPending = mode === 'capture';
  for (let guard = 0; guard < 400; guard += 1) {
    if ((await root.count()) === 0) return;
    const debug = process.env.PW_SMOKE_DEBUG === '1';
    const learnDecline = page.locator('[data-battle-learn="decline"]');
    if (await learnDecline.isVisible().catch(() => false)) {
      if (debug) console.log('battle: decline move');
      await learnDecline.click();
      await page.waitForTimeout(40);
      continue;
    }
    const shiftNo = page.locator('[data-battle-shift="no"]');
    if (await shiftNo.isVisible().catch(() => false)) {
      if (debug) console.log('battle: shift no');
      await shiftNo.click();
      await page.waitForTimeout(40);
      continue;
    }
    const bagItem = page.locator(`[data-battle-bag-item="${ballId}"]`);
    if (await bagItem.isVisible().catch(() => false)) {
      if (debug) console.log('battle: throw', ballId);
      await bagItem.click();
      await page.waitForTimeout(40);
      continue;
    }
    const moveButtons = page.locator('[data-battle-move]:not([disabled])');
    if ((await moveButtons.count()) > 0) {
      const ids = await moveButtons.evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute('data-battle-move') ?? ''),
      );
      const weakening = mode === 'capture' && weakenPending;
      const moveId = weakening ? weakestAttackId(ids) : bestMoveId(ids);
      if (moveId !== null && (mode === 'fight' || weakening)) {
        if (debug) console.log('battle: use move', moveId, weakening ? '(weaken)' : '');
        weakenPending = false;
        await page.locator(`[data-battle-move="${moveId}"]`).click();
        await page.waitForTimeout(40);
        continue;
      }
    }
    const commands = page.locator('[data-battle-command]');
    if ((await commands.count()) > 0) {
      const command =
        mode === 'capture' && weakenPending
          ? page.locator('[data-battle-command="fight"]')
          : mode === 'capture'
            ? page.locator('[data-battle-command="bag"]')
            : page.locator('[data-battle-command="fight"]');
      if ((await command.count()) > 0) {
        if (debug) console.log('battle: choose', mode);
        await command.click();
        await page.waitForTimeout(40);
        continue;
      }
    }
    const replacement = page.locator('[data-battle-party]:not([disabled])');
    if (await replacement.first().isVisible().catch(() => false)) {
      if (debug) console.log('battle: switch');
      await replacement.first().click();
      await page.waitForTimeout(40);
      continue;
    }
    // No decision is available: the game is playing a message/animation beat.
    const result = await mashConfirmUntil(page, BATTLE_STOPS, '[data-battle-kind]');
    if (result === 'gone') return;
    if (result === 'exhausted') throw new Error('Battle presentation did not reach a decision');
  }
  throw new Error('Battle did not finish');
}

async function finishPostBattle(
  page: import('playwright').Page,
): Promise<{ evolved: boolean; targetName: string }> {
  let evolved = false;
  let targetName = '';
  for (let guard = 0; guard < 400; guard += 1) {
    const confirm = page.locator('[data-evolution-confirm="true"]');
    if ((await confirm.count()) > 0) {
      const evolve = page.locator('[data-evolution-evolve="true"]');
      if (await evolve.isDisabled()) {
        const option = page.locator('[data-evolution-option]:not([disabled])').first();
        await option.click();
        await page.waitForTimeout(40);
      }
      const targetLabel = await page
        .locator('.pw-evolution-target')
        .innerText()
        .catch(() => '');
      const match = /^Evolve into (.+)\?$/.exec(targetLabel.trim());
      if (match !== null) targetName = match[1]!;
      await page.locator('[data-evolution-evolve="true"]').click();
      evolved = true;
      await page.waitForTimeout(60);
      continue;
    }
    const scene = page.locator('[data-evolution-scene="true"]');
    if ((await scene.count()) > 0) {
      await mashConfirmUntil(page, [], '[data-evolution-scene="true"]');
      continue;
    }
    const box = page.locator('[data-system-box]');
    if ((await box.count()) > 0) {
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

async function readParty(page: import('playwright').Page): Promise<string[]> {
  await openPauseScreen(page, 'Party', 'party');
  const members = await page
    .locator('.pw-mon')
    .evaluateAll((nodes) => nodes.map((node) => (node.textContent ?? '').trim()));
  await closePauseScreen(page);
  return members;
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

async function saveNow(page: import('playwright').Page): Promise<void> {
  await openPauseScreen(page, 'Save', 'save-menu');
  await page.getByRole('button', { name: 'Save Now' }).click();
  await page.waitForFunction(
    () => {
      const menu = document.querySelector('[data-overlay="save-menu"]');
      return menu?.textContent?.includes('Saved.') ?? false;
    },
    null,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(200);
  await closePauseScreen(page);
}

async function exportSnapshot(
  page: import('playwright').Page,
  testInfo: import('playwright').TestInfo,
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
): SaveSnapshotV1 {
  const parsed = parseSaveExport(JSON.parse(text));
  if (!parsed.ok) {
    throw new Error(`Export ${label} is invalid: ${parsed.code} ${parsed.message}`);
  }
  const issues = validateSaveSnapshot(parsed.snapshot, facts);
  expect(issues, `save invariants for ${label}`).toEqual([]);
  return parsed.snapshot;
}

async function ensureAudino(nav: Navigator): Promise<void> {
  if (nav.nearestSpawn(new Set(['audino'])) !== null) return;
  // Respawns refresh after leaving the sub-area: step into the archive and
  // straight back out through its real door.
  await nav.crossTransition('starter-archive');
  await nav.crossTransition('starter-town');
}

async function interactAndAdvance(
  page: import('playwright').Page,
  nav: Navigator,
  objectId: string,
): Promise<void> {
  await nav.faceAndInteract(objectId);
  await page.waitForSelector('.pw-dialogue', { timeout: 30_000 });
  await advanceDialogue(page);
}

async function enterObjectAndAdvance(
  page: import('playwright').Page,
  nav: Navigator,
  objectId: string,
): Promise<void> {
  await nav.stepOntoObject(objectId);
  await page.waitForSelector('.pw-dialogue', { timeout: 30_000 });
  await advanceDialogue(page);
}

test('production slice journey on one save', async ({ page }, testInfo) => {
  const started = Date.now();
  test.setTimeout(Number(process.env.PW_SMOKE_TIMEOUT_MS ?? String(10 * 60 * 1000)));
  const collected: MessageEntry[] = [];
  const step = async (name: string): Promise<void> => {
    console.log(`[slice-smoke] ${time(started)} ${name}`);
  };

  await page.goto('/');
  await page.waitForSelector('.pw-title');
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
  await step(`starter chosen ${starter.speciesId} (effort ${starter.effort}, rolls ${starter.rolls})`);

  // Handoff: the Archivist dialogue, kit prompt, then entering the archive.
  await advanceDialogue(page);
  await page.waitForFunction(
    () =>
      document.querySelector('.pw-handoff')?.getAttribute('data-handoff-stage') ===
      'ready',
    null,
    { timeout: 30_000 },
  );
  await page.getByRole('button', { name: 'Enter the Archive' }).click();
  await waitForOverworld(page, "The Archivist's Archive");
  await page.waitForSelector('.pw-world-canvas canvas');
  await page.waitForTimeout(400);
  await step('handoff and archive');

  const nav = new Navigator(page, content);
  nav.setMap('starter-archive', { x: 10, y: 12 });
  await nav.crossTransition('starter-town');
  await step(`starter town at ${nav.describe()}`);

  // Wild encounter: weaken and catch an Audino (town habitat, high EXP
  // yield), then repeat Audino battles until a level-up evolution is offered.
  let captured = false;
  let evolved = false;
  let evolvedName = '';
  let battlesFought = 0;
  while (!captured || !evolved) {
    if (battlesFought > starter.effort + 6) {
      throw new Error(
        `No capture+evolution after ${battlesFought} Audino battles ` +
          `(captured=${captured}, evolved=${evolved})`,
      );
    }
    await ensureAudino(nav);
    const spawn = await nav.triggerSpawn(new Set(['audino']));
    if (battlesFought === 0) {
      await step(`wild battle vs ${spawn.speciesId} Lv${spawn.level}`);
    }
    const wantCapture = !captured;
    await playBattle(page, wantCapture ? 'capture' : 'fight');
    const post = await finishPostBattle(page);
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
    `captured and evolved into ${evolvedName} after ${battlesFought} Audino battles`,
  );

  // Save, reload the page, Continue from IndexedDB, then export and validate.
  const speciesIdByName = new Map(
    Object.values(species).map((entry: any) => [entry.name, entry.id]),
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
  await step('export validated with real content invariants');

  // Healing: enter the service interior, Heal Party, and leave healed.
  await nav.crossTransition('starter-town-healing');
  await nav.faceAndInteract('healer');
  await page.waitForSelector('[data-overlay="healing"]', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Heal Party' }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-message="notice.healed"]') !== null,
    null,
    { timeout: 30_000 },
  );
  const healedParty = await page.locator('.pw-healing-party li').allInnerTexts();
  expect(healedParty.length).toBeGreaterThan(0);
  for (const line of healedParty) {
    const match = /HP (\d+)\/(\d+)/.exec(line);
    if (match !== null) expect(Number(match[1])).toBe(Number(match[2]));
  }
  await page.getByRole('button', { name: 'Back' }).click();
  await page.waitForSelector('[data-overlay="healing"]', { state: 'detached' });
  await nav.crossTransition('starter-town');
  await step('healing service');

  // Shop: buy one Potion, confirm, and check the wallet changes.
  await nav.crossTransition('starter-town-shop');
  await nav.faceAndInteract('shopkeeper');
  await page.waitForSelector('[data-overlay="shop"]', { timeout: 30_000 });
  expect(await page.locator('.pw-shop-money').innerText()).toContain('₽3000');
  await page.getByRole('button', { name: /^Buy Potion — / }).click();
  await page.getByRole('button', { name: 'Confirm purchase' }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-message="notice.purchased"]') !== null,
    null,
    { timeout: 30_000 },
  );
  expect(await page.locator('.pw-shop-money').innerText()).toContain('₽2800');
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

  // Bike/dash: crank-pin, mill refit, and the test ride.
  await nav.crossTransition('millrace-run');
  await enterObjectAndAdvance(page, nav, 'bike-crank-pin');
  await enterObjectAndAdvance(page, nav, 'delivery-bike');
  await enterObjectAndAdvance(page, nav, 'millrace-crossing');
  await step('bike/dash task complete');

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
    ]),
  );
  expect(finalExport.world.fieldAbilities).toContain('bike-dash');
  expect(finalExport.player.money).toBe(3800);
  const bagQuantity = (itemId: string): number =>
    finalExport.bag.items.find((stack) => stack.itemId === itemId)?.quantity ?? 0;
  expect(bagQuantity('miracle-seed')).toBe(1);
  expect(bagQuantity('potion')).toBe(6);
  const finalStarter = finalExport.party.instances.find(
    (instance) => instance.id === finalExport.chosenStarter?.instanceId,
  );
  expect(finalStarter?.speciesId).toBe(evolvedSpeciesId);

  const journal = await readJournal(page);
  const orchardEntry = journal.find(
    (entry) => entry.id === 'side.orchard-second-harvest',
  );
  expect(orchardEntry, 'Orris quest journal entry').toBeDefined();
  expect(orchardEntry!.text).toContain("The Orchard's Second Harvest");
  expect(orchardEntry!.text).toContain('Done');
  expect(orchardEntry!.text).toContain('Recover the seed crates');
  const finalLog = await pauseMessageLog(page);
  collected.push(...finalLog);
  expect(finalLog.length).toBeGreaterThan(0);
  expect(
    finalLog.some((entry) =>
      entry.text.includes('The storm scattered the new orchard'),
    ),
  ).toBe(true);
  expect(
    finalLog.some((entry) => entry.text.includes('The millrace crossing holds.')),
  ).toBe(true);
  await step('journal and message log verified');

  // #83 (Marlow's gym) and #84 (Diancie) journey beats are appended once those
  // tickets have merged into m1-integration; the content is not present yet.
  await testInfo.attach('journey-messages.json', {
    body: JSON.stringify(collected, null, 2),
    contentType: 'application/json',
  });
  console.log(`[slice-smoke] completed in ${time(started)} (${battlesFought} Audino battles)`);
});
