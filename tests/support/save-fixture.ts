import { fileURLToPath } from 'node:url';
import {
  commitStarterChoice,
  createStarterPendingSnapshot,
  rollRivalStarter,
  rollStarterCandidates,
  type SaveSnapshot,
} from '@pokeworld/core';
import { starterPoolFacts } from '@pokeworld/application';
import type { ProductionSaveContent } from './save-content';
import { zeroRandom } from './save-facts';

export const SAVE_FIXTURE_V1_PATH = fileURLToPath(
  new URL('../fixtures/save/v1.json', import.meta.url),
);
export const SAVE_FIXTURE_V2_PATH = fileURLToPath(
  new URL('../fixtures/save/v2.json', import.meta.url),
);
/** The current-schema fixture. */
export const SAVE_FIXTURE_PATH = SAVE_FIXTURE_V2_PATH;

export const SAVE_FIXTURE_SAVED_AT = '2026-01-01T00:00:00.000Z';

/**
 * Deterministic current-schema fixture builder: a real new game whose starter
 * choice (Eevee, nicknamed Mochi) is committed. The checked-in v2 fixture is
 * the pure migration of the immutable v1 fixture; tests validate both files
 * themselves rather than regenerating them.
 */
export function buildSaveFixture(
  content: ProductionSaveContent,
): SaveSnapshot {
  const pool = starterPoolFacts(content.catalog);
  const roll = rollStarterCandidates(
    pool,
    content.catalog.natureIds,
    zeroRandom(),
  );
  const pending = createStarterPendingSnapshot({
    facts: content.facts,
    contentVersion: content.contentVersion,
    playerName: 'Player',
    starterRoll: roll,
    savedAt: SAVE_FIXTURE_SAVED_AT,
  });
  const candidate = roll.candidates.find(
    (entry) => entry.speciesId === 'eevee',
  )!;
  return commitStarterChoice(pending, {
    candidate,
    speciesFacts: content.catalog.factsById['eevee']!,
    nickname: 'Mochi',
    rivalStarter: rollRivalStarter(
      pool,
      candidate.speciesId,
      content.catalog.natureIds,
      zeroRandom(),
    ),
    instanceId: 'pokemon-1',
    savedAt: SAVE_FIXTURE_SAVED_AT,
    battleRules: content.catalog.battleRules,
  });
}
