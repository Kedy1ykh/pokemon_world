import { describe, expect, it } from 'vitest';
import {
  INPUT_ACTIONS,
  TUTORIAL_MOMENTS,
  type TutorialPrompt,
  type TutorialPromptCatalog,
} from '@pokeworld/application';
import { FIRST_HOUR_TUTORIAL_CATALOG } from '@pokeworld/application';
import { FIELD_ABILITY_IDS } from '@pokeworld/core';

function promptsForMoment(
  catalog: TutorialPromptCatalog,
  moment: TutorialPrompt['trigger']['moment'],
): readonly TutorialPrompt[] {
  return catalog.prompts.filter(
    (prompt) => prompt.trigger.moment === moment,
  );
}

function tokensIn(text: string): readonly string[] {
  return [...text.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1]!);
}

function withoutTokens(text: string): string {
  return text.replace(/\{([^{}]*)\}/g, '');
}

describe('first-hour tutorial prompt catalog', () => {
  it('authors the seven accepted families with unique ids, ordered offers, and their surfaces', () => {
    const catalog = FIRST_HOUR_TUTORIAL_CATALOG;
    const ids = catalog.prompts.map((prompt) => prompt.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(catalog.prompts).toHaveLength(16);

    expect(
      new Set(catalog.prompts.map((prompt) => prompt.trigger.moment)),
    ).toEqual(new Set(TUTORIAL_MOMENTS));

    expect(
      promptsForMoment(catalog, 'first-control').map((p) => p.surfaces),
    ).toEqual([['overworld']]);
    expect(
      promptsForMoment(catalog, 'pause-hub').map((p) => p.surfaces),
    ).toEqual([['pause', 'overworld']]);
    expect(
      promptsForMoment(catalog, 'battle').map((p) => p.surfaces),
    ).toEqual([['battle']]);
    expect(
      promptsForMoment(catalog, 'catching').map((p) => p.surfaces),
    ).toEqual([['battle'], ['battle']]);
    expect(
      promptsForMoment(catalog, 'healing').map((p) => p.surfaces),
    ).toEqual([['healing']]);
    expect(
      promptsForMoment(catalog, 'field-ability').map((p) => p.surfaces),
    ).toEqual(
      Array.from({ length: 9 }, () => ['overworld'] as const),
    );
    expect(
      promptsForMoment(catalog, 'evolution').map((p) => p.surfaces),
    ).toEqual([['evolution']]);

    // Every prompt has a title and a body, and the catching offer comes
    // before the guide it reveals.
    for (const prompt of catalog.prompts) {
      expect(prompt.title.trim().length).toBeGreaterThan(0);
      expect(prompt.body.trim().length).toBeGreaterThan(0);
    }
    const catchingIds = promptsForMoment(catalog, 'catching').map((p) => p.id);
    expect(catchingIds).toEqual([
      'first-hour-catch-offer',
      'first-hour-catch-guide',
    ]);
  });

  it('offers the guided first catch as an explicit accept/dismiss prompt with a reveal-only guide', () => {
    const offer = FIRST_HOUR_TUTORIAL_CATALOG.prompts.find(
      (prompt) => prompt.id === 'first-hour-catch-offer',
    );
    const guide = FIRST_HOUR_TUTORIAL_CATALOG.prompts.find(
      (prompt) => prompt.id === 'first-hour-catch-guide',
    );
    expect(offer?.trigger).toEqual({ moment: 'catching' });
    expect(offer?.accept).toEqual({ label: 'Accept' });
    expect(offer?.dismissAlso).toEqual(['first-hour-catch-guide']);
    expect(offer?.body).toMatch(/normal Generation IX rule/);
    expect(offer?.body).toMatch(/never guaranteed/);
    expect(guide?.trigger).toEqual({ moment: 'catching' });
    expect(guide?.accept).toBeUndefined();
    expect(guide?.body).toMatch(/normal Generation IX catch formula/);
    expect(guide?.body).toMatch(/ordinary wild Pokémon/);

    // Declining marks the offer and its reveal-only guide together.
    for (const id of offer?.dismissAlso ?? []) {
      expect(FIRST_HOUR_TUTORIAL_CATALOG.prompts.some((p) => p.id === id)).toBe(
        true,
      );
    }
  });

  it('scopes the first-control prompt to Hearthplain Starter Town', () => {
    const [prompt] = promptsForMoment(FIRST_HOUR_TUTORIAL_CATALOG, 'first-control');
    expect(prompt?.trigger).toEqual({
      moment: 'first-control',
      zone: 'hearthplain',
      subAreaId: 'starter-town',
    });
  });

  it('covers every accepted field ability with a site and earned prompt, matched by task id only', () => {
    const fieldPrompts = promptsForMoment(
      FIRST_HOUR_TUTORIAL_CATALOG,
      'field-ability',
    );
    const concept = fieldPrompts[0]!;
    expect(concept.id).toBe('first-hour-field-ability-concept');
    expect(concept.trigger.fieldTaskStage).toBe('site');
    expect(concept.trigger.fieldTaskId).toBeUndefined();
    expect(concept.trigger.fieldTaskStepId).toBeUndefined();

    for (const abilityId of FIELD_ABILITY_IDS) {
      const site = fieldPrompts.find(
        (prompt) =>
          prompt.trigger.fieldTaskStage === 'site' &&
          prompt.trigger.fieldTaskId === abilityId,
      );
      const earned = fieldPrompts.find(
        (prompt) =>
          prompt.trigger.fieldTaskStage === 'earned' &&
          prompt.trigger.fieldTaskId === abilityId,
      );
      expect(site, `missing ${abilityId} site prompt`).toBeDefined();
      expect(earned, `missing ${abilityId} earned prompt`).toBeDefined();
    }

    // The concept wildcard is first so it is the first task-site offer.
    expect(
      fieldPrompts.findIndex((prompt) => prompt.trigger.fieldTaskId !== undefined),
    ).toBeGreaterThan(0);
    for (const prompt of FIRST_HOUR_TUTORIAL_CATALOG.prompts) {
      expect(prompt.trigger.fieldTaskStepId).toBeUndefined();
    }
  });

  it('uses only valid action tokens and leaves no unresolved token anywhere in the catalog', () => {
    const actions = new Set<string>(INPUT_ACTIONS);
    const tokens: string[] = [];
    for (const prompt of FIRST_HOUR_TUTORIAL_CATALOG.prompts) {
      for (const text of [prompt.title, prompt.body]) {
        for (const token of tokensIn(text)) tokens.push(token);
        expect(withoutTokens(text)).not.toMatch(/[{}]/);
      }
    }
    expect(tokens.length).toBeGreaterThan(0);
    for (const token of tokens) expect(actions.has(token)).toBe(true);
  });
});
