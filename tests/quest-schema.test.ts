import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  flagRegistryFileSchema,
  interactionSchema,
  journalDiscoverySchema,
  mainQuestChapterFragmentSchema,
  questSchema,
  questsVersionFileSchema,
} from '@pokeworld/core';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workedFixtures = path.join(repoRoot, 'packages/content-pipeline/fixtures/quests/worked');

function readJson(name: string): any {
  return JSON.parse(readFileSync(path.join(workedFixtures, name), 'utf8'));
}

describe('quest and dialogue schemas', () => {
  it('parses the worked #42 fixtures with the core schemas', () => {
    expect(questsVersionFileSchema.parse({ schemaVersion: 1 })).toEqual({ schemaVersion: 1 });

    expect(flagRegistryFileSchema.parse(readJson('flags.registry.json')).flags.length).toBe(32);

    const interactions = readJson('interactions.sample.json').interactions as unknown[];
    expect(interactions.length).toBe(16);
    for (const interaction of interactions) {
      expect(() => interactionSchema.parse(interaction)).not.toThrow();
    }

    const discoveries = readJson('discoveries.sample.json').discoveries as unknown[];
    expect(discoveries.length).toBe(1);
    for (const discovery of discoveries) {
      expect(() => journalDiscoverySchema.parse(discovery)).not.toThrow();
    }

    for (const name of [
      'side.orchard-second-harvest.json',
      'side.lantern-in-the-flower-glade.json',
      'side.siding-signal.json',
      'legendary.articuno.json',
    ]) {
      expect(() => questSchema.parse(readJson(name))).not.toThrow();
    }

    const fragment = mainQuestChapterFragmentSchema.parse(
      readJson('main.unfinished-bargain.chapter-1.json'),
    );
    expect(fragment.questId).toBe('main.unfinished-bargain');
    expect(fragment.beat.id).toBe('the-cracked-road');
  });

  it('keeps condition and effect vocabularies closed', () => {
    const quest = readJson('side.orchard-second-harvest.json');
    quest.beats[0].objectives[0].doneWhen = { removeFlag: 'world.orchard.crate.1' };
    expect(questSchema.safeParse(quest).success).toBe(false);

    const interaction = (readJson('interactions.sample.json').interactions as any[])[0];
    interaction.effects[0] = { clearQuest: 'side.orchard-second-harvest' };
    expect(interactionSchema.safeParse(interaction).success).toBe(false);
  });
});
