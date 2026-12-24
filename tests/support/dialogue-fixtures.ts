import {
  evaluateQuestCondition,
  type CastEntry,
  type Condition,
  type DialogueScript,
  type Effect,
  type Interaction,
  type RuntimeMapObject,
} from '@pokeworld/core';
import {
  dialogueFactsFromSave,
  type DialogueCatalog,
  type DialogueInteractionQuery,
  type StarterHandoffConfig,
} from '@pokeworld/application';
import { TEST_CONTENT_VERSION } from './save-facts';

export const TEST_HANDOFF_SCRIPT_ID = 'handoff-script';
export const TEST_HANDOFF_LOCATION = {
  zoneId: 'hearthplain',
  subAreaId: 'starter-archive',
  anchorId: 'lab-start',
} as const;

export const TEST_HANDOFF_CONFIG: StarterHandoffConfig = {
  scriptId: TEST_HANDOFF_SCRIPT_ID,
  location: TEST_HANDOFF_LOCATION,
};

export const TEST_HANDOFF_KIT_EFFECTS: Effect[] = [
  { grantItem: { itemId: 'poke-ball', quantity: 10 } },
  { grantItem: { itemId: 'potion', quantity: 5 } },
  { setFlag: 'world.starter-kit-given' },
  { setFlag: 'world.handoff-complete' },
];

function scripts(): Record<string, DialogueScript> {
  return {
    [TEST_HANDOFF_SCRIPT_ID]: {
      id: TEST_HANDOFF_SCRIPT_ID,
      variants: [
        {
          id: 'complete',
          condition: { flag: 'world.handoff-complete' },
          statements: [
            {
              kind: 'line',
              speakerId: 'archivist',
              text: 'The Hearthplain is yours to walk now.',
            },
          ],
        },
        {
          statements: [
            {
              kind: 'line',
              speakerId: 'archivist',
              text: 'Six companions answered the roll.\nOne of them chose you.',
            },
            {
              kind: 'line',
              speakerId: 'wren',
              text: 'My partner and I will be right behind you.',
            },
            {
              kind: 'line',
              speakerId: 'cobb',
              text: 'Take ten Poké Balls and five Potions.',
            },
            {
              kind: 'prompt',
              prompt: 'Take the starter kit?',
              options: [
                { label: 'Take the kit', effects: TEST_HANDOFF_KIT_EFFECTS },
              ],
            },
            {
              kind: 'line',
              speakerId: 'archivist',
              text: 'The Hearthplain is yours to walk.',
            },
          ],
        },
      ],
    },
    'townsfolk-talk-script': {
      id: 'townsfolk-talk-script',
      variants: [
        {
          statements: [
            {
              kind: 'line',
              speakerId: 'townsfolk',
              text: 'The archive keeps the Hearthplain records.',
            },
          ],
        },
      ],
    },
    'gated-talk-script': {
      id: 'gated-talk-script',
      variants: [
        {
          statements: [
            {
              kind: 'line',
              speakerId: 'gated',
              text: 'The gate is open now.',
            },
          ],
        },
      ],
    },
    'sign-examine-script': {
      id: 'sign-examine-script',
      variants: [
        {
          statements: [
            { kind: 'line', text: 'The sign reads: Starter Town.' },
          ],
        },
      ],
    },
  };
}

function cast(): Record<string, CastEntry> {
  return {
    archivist: {
      id: 'archivist',
      name: 'The Archivist',
      kind: 'core',
      handoff: true,
      scriptId: TEST_HANDOFF_SCRIPT_ID,
    },
    cobb: { id: 'cobb', name: 'Cobb', kind: 'supporting', supportingRole: 'site-resident' },
    wren: { id: 'wren', name: 'Wren', kind: 'core' },
    townsfolk: { id: 'townsfolk', name: 'Townsfolk', kind: 'one-off' },
    gated: { id: 'gated', name: 'Gated Speaker', kind: 'one-off' },
  };
}

function interactions(): Interaction[] {
  return [
    {
      id: 'townsfolk-talk',
      target: { kind: 'npc', castId: 'townsfolk' },
      event: 'interact',
      scriptId: 'townsfolk-talk-script',
    },
    {
      id: 'gated-talk',
      target: { kind: 'npc', castId: 'gated' },
      event: 'interact',
      condition: { flag: 'world.gated-open' },
      scriptId: 'gated-talk-script',
    },
    {
      id: 'sign-examine',
      target: {
        kind: 'object',
        objectId: 'sign',
        site: { zoneId: 'hearthplain', subAreaId: 'starter-town' },
      },
      event: 'interact',
      scriptId: 'sign-examine-script',
    },
  ];
}

function sameSite(
  site: { readonly zoneId: string; readonly subAreaId: string },
  query: DialogueInteractionQuery,
): boolean {
  return site.zoneId === query.zoneId && site.subAreaId === query.subAreaId;
}

function matches(interaction: Interaction, query: DialogueInteractionQuery): boolean {
  if (interaction.event !== query.event) return false;
  const object: RuntimeMapObject = query.object;
  const target = interaction.target;
  if (object.kind === 'npc') {
    return target.kind === 'npc' && target.castId === object.id;
  }
  if (object.kind === 'prop') {
    return (
      target.kind === 'object' &&
      target.objectId === object.id &&
      sameSite(target.site, query)
    );
  }
  if (object.kind === 'site') {
    return (
      (target.kind === 'object' &&
        target.objectId === object.id &&
        sameSite(target.site, query)) ||
      (target.kind === 'site' && sameSite(target.site, query))
    );
  }
  return false;
}

/**
 * A small in-memory dialogue catalog for controller and RTL tests. It mirrors
 * the production seam: ordered condition-selected variants, prompt effects,
 * cast labels, and target-addressed interactions.
 */
export function testDialogueCatalog(
  options: {
    readonly extraInteractions?: readonly Interaction[];
    readonly extraCast?: readonly CastEntry[];
    /** Replace the default target bindings (for fallback/handler tests). */
    readonly overrideInteractions?: readonly Interaction[];
    /** Replace the default scripts (for typewriter/selection fixtures). */
    readonly overrideScripts?: Readonly<Record<string, DialogueScript>>;
  } = {},
): DialogueCatalog {
  const scriptsById = options.overrideScripts ?? scripts();
  const castById = new Map(
    [...Object.values(cast()), ...(options.extraCast ?? [])].map(
      (entry) => [entry.id, entry] as const,
    ),
  );
  const interactionsById =
    options.overrideInteractions !== undefined
      ? [...options.overrideInteractions]
      : [...interactions(), ...(options.extraInteractions ?? [])];

  const factsFor = dialogueFactsFromSave;
  const conditionHolds = (
    condition: Condition,
    snapshot: Parameters<typeof dialogueFactsFromSave>[0],
  ): boolean => evaluateQuestCondition(condition, factsFor(snapshot));

  return {
    contentVersion: TEST_CONTENT_VERSION,
    getScript: async (scriptId) => {
      const script = scriptsById[scriptId];
      if (script === undefined) throw new Error(`Unknown script ${scriptId}.`);
      return script;
    },
    getCastEntry: async (castId) => castById.get(castId) ?? null,
    getHandoffCast: async () =>
      [...castById.values()].find((entry) => entry.handoff === true) ?? null,
    getCastNames: async (castIds) => {
      const names: Record<string, string> = {};
      for (const castId of castIds) {
        const entry = castById.get(castId);
        if (entry !== undefined) names[castId] = entry.name;
      }
      return names;
    },
    findInteractions: async (query) => {
      const explicit =
        query.object.kind === 'npc' ||
        query.object.kind === 'site' ||
        query.object.kind === 'prop'
          ? query.object.interactionId
          : undefined;
      if (explicit !== undefined) {
        return interactionsById.filter(
          (interaction) =>
            interaction.id === explicit && interaction.event === query.event,
        );
      }
      return interactionsById.filter((interaction) => matches(interaction, query));
    },
    factsFor,
    conditionHolds,
  };
}
