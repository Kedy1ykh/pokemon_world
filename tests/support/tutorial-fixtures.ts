import type { TutorialPromptCatalog } from '@pokeworld/application';

/**
 * Test-only tutorial prompt content. The production first-hour catalog lives
 * in `packages/application/src/tutorial/first-hour.ts`; these neutral fixtures
 * keep the generic runtime tests stable.
 */
export function testTutorialCatalog(): TutorialPromptCatalog {
  return {
    prompts: [
      {
        id: 'fixture-first-control',
        trigger: { moment: 'first-control' },
        surfaces: ['overworld'],
        title: 'Moving around',
        body: 'Walk with WASD or the arrow keys, and press E to interact.',
      },
      {
        id: 'fixture-pause-hub',
        trigger: { moment: 'pause-hub' },
        surfaces: ['pause', 'overworld'],
        title: 'The pause hub',
        body: 'Open the pause hub for Party, Save, Settings, and the other screens.',
      },
      {
        id: 'fixture-battle',
        trigger: { moment: 'battle' },
        surfaces: ['battle'],
        title: 'Battling',
        body: 'Fight, Bag, Party, or Run. Run only works in wild battles.',
      },
      {
        id: 'fixture-catching',
        trigger: { moment: 'catching' },
        surfaces: ['battle'],
        title: 'Catching',
        body: 'Weaken the target, then choose Bag and a Poké Ball.',
      },
      {
        id: 'fixture-healing',
        trigger: { moment: 'healing' },
        surfaces: ['healing'],
        title: 'Healing and rest',
        body: 'Heal Party is free. Rest also advances the time of day.',
      },
      {
        id: 'fixture-field-ability',
        trigger: { moment: 'field-ability', fieldTaskStage: 'site' },
        surfaces: ['overworld'],
        title: 'Field abilities',
        body: 'Field abilities are permanent and never use a party slot.',
      },
      {
        id: 'fixture-evolution',
        trigger: { moment: 'evolution' },
        surfaces: ['evolution'],
        title: 'Evolution',
        body: 'Evolution can be cancelled; it changes species, stats, and moves.',
      },
    ],
  };
}
