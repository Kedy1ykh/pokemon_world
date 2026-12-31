import type { TutorialPromptCatalog } from './catalog';

/**
 * The production first-hour tutorial prompt catalog. These are content for
 * the existing device-level callout system: nothing here adds a save field,
 * an autosave trigger, or a new tutorial mechanism. Action tokens such as
 * `{interact}` resolve to the current primary binding when a prompt is
 * selected, so a remap changes the next callout without regenerating the
 * catalog.
 *
 * Catalog order is offer order: the guided-catch offer precedes its guide,
 * the field-ability concept precedes the per-task prompts, and the battle
 * callout precedes the catching pair.
 */
export const FIRST_HOUR_TUTORIAL_CATALOG: TutorialPromptCatalog = {
  prompts: [
    {
      id: 'first-hour-move-interact',
      trigger: {
        moment: 'first-control',
        zone: 'hearthplain',
        subAreaId: 'starter-town',
      },
      surfaces: ['overworld'],
      title: 'Move and interact',
      body:
        'Move with {move-up}, {move-left}, {move-down}, and {move-right}, and hold {run} to move faster. Face a person or object and press {interact} to talk, read, or interact; the on-screen action prompt shows what {interact} will do.',
    },
    {
      id: 'first-hour-pause-save',
      trigger: { moment: 'pause-hub' },
      surfaces: ['pause', 'overworld'],
      title: 'Pause hub and saving',
      body:
        'Open the pause hub with {menu} (Esc also opens it). It holds Party, Pokédex, Bag, Map, Journal, Storage, Save, Settings, and Exit to Title. Save writes your journey by hand; the game also autosaves as you play and shows its save status. Settings holds the tutorial switch and Reset tutorials.',
    },
    {
      id: 'first-hour-battle',
      trigger: { moment: 'battle' },
      surfaces: ['battle'],
      title: 'Battle commands',
      body:
        'Choose Fight, Bag, Party, or Run in the command panel. HP and PP belong to the active Pokémon, and type matchups change damage. Run works only in wild battles. With Shift style you may switch after an opponent faints; Set style skips that offer. Pause, Settings, and Save are not available in battle.',
    },
    {
      id: 'first-hour-catch-offer',
      trigger: { moment: 'catching' },
      surfaces: ['battle'],
      title: 'Try a guided first catch?',
      body:
        'Weaken this wild Pokémon, then choose Bag and a Poké Ball. Catch chance follows the normal Generation IX rule, so a throw is never guaranteed. Accept to see the steps, or Dismiss to battle normally.',
      accept: { label: 'Accept' },
      dismissAlso: ['first-hour-catch-guide'],
    },
    {
      id: 'first-hour-catch-guide',
      trigger: { moment: 'catching' },
      surfaces: ['battle'],
      title: 'Weaken, then throw a Poké Ball',
      body:
        'Lower the target’s HP if you can, then choose Bag and a Poké Ball. Each throw uses the normal Generation IX catch formula against the ordinary wild Pokémon you can see, at the level shown. If the ball breaks free, the battle continues.',
    },
    {
      id: 'first-hour-healing',
      trigger: { moment: 'healing' },
      surfaces: ['healing'],
      title: 'Healing and rest',
      body:
        'Heal Party restores your whole party for free and keeps the time of day. Rest also heals, advances one time phase, and refreshes wild respawns. If your party is defeated, you return to the last healing point with the party restored for free, losing no money or items.',
    },
    {
      id: 'first-hour-field-ability-concept',
      trigger: { moment: 'field-ability', fieldTaskStage: 'site' },
      surfaces: ['overworld'],
      title: 'Field abilities',
      body:
        'Field abilities are permanent and always on. They need no HM, no party slot, and no consumable item. Bike/dash makes {run} faster in the overworld and adds no new input.',
    },
    {
      id: 'first-hour-field-ability-bike-dash-site',
      trigger: {
        moment: 'field-ability',
        fieldTaskStage: 'site',
        fieldTaskId: 'bike-dash',
      },
      surfaces: ['overworld'],
      title: 'Marlow’s delivery bike',
      body:
        'Find the crank-pin at the flower-meadow edge, refit the mill delivery bike, and test-ride the millrace crossing.',
    },
    {
      id: 'first-hour-field-ability-bike-dash-earned',
      trigger: {
        moment: 'field-ability',
        fieldTaskStage: 'earned',
        fieldTaskId: 'bike-dash',
      },
      surfaces: ['overworld'],
      title: 'Bike/dash earned',
      body:
        'Travel is faster from now on. Bike/dash is always available, makes {run} faster in the overworld, and needs no HM, party slot, or item.',
    },
    {
      id: 'first-hour-field-ability-climb-site',
      trigger: {
        moment: 'field-ability',
        fieldTaskStage: 'site',
        fieldTaskId: 'climb',
      },
      surfaces: ['overworld'],
      title: 'Quarry Stair Climb',
      body:
        'Find the three fallen climbing pegs at the quarry’s tool crib and first landing, refit the handhold rail, and climb the repaired switchback.',
    },
    {
      id: 'first-hour-field-ability-climb-earned',
      trigger: {
        moment: 'field-ability',
        fieldTaskStage: 'earned',
        fieldTaskId: 'climb',
      },
      surfaces: ['overworld'],
      title: 'Climb earned',
      body: 'Climb is always available and needs no HM, party slot, or item.',
    },
    {
      id: 'first-hour-field-ability-swim-dive-site',
      trigger: {
        moment: 'field-ability',
        fieldTaskStage: 'site',
        fieldTaskId: 'swim-dive',
      },
      surfaces: ['overworld'],
      title: 'Clear the Sunken Lock',
      body:
        'Clear flood-wood from the sluice intake and turn the lock crank; Fenwick hands over the swim/dive kit.',
    },
    {
      id: 'first-hour-field-ability-swim-dive-earned',
      trigger: {
        moment: 'field-ability',
        fieldTaskStage: 'earned',
        fieldTaskId: 'swim-dive',
      },
      surfaces: ['overworld'],
      title: 'Swim/Dive earned',
      body:
        'Swim/Dive is always available and needs no HM, party slot, or item.',
    },
    {
      id: 'first-hour-field-ability-glide-site',
      trigger: {
        moment: 'field-ability',
        fieldTaskStage: 'site',
        fieldTaskId: 'glide',
      },
      surfaces: ['overworld'],
      title: 'The Canopy Sail',
      body:
        'Free the three tangled sail-lines from the treehouse gallery hooks, haul the sail full, and ride the first updraft.',
    },
    {
      id: 'first-hour-field-ability-glide-earned',
      trigger: {
        moment: 'field-ability',
        fieldTaskStage: 'earned',
        fieldTaskId: 'glide',
      },
      surfaces: ['overworld'],
      title: 'Glide earned',
      body: 'Glide is always available and needs no HM, party slot, or item.',
    },
    {
      id: 'first-hour-evolution',
      trigger: { moment: 'evolution' },
      surfaces: ['evolution'],
      title: 'Evolution',
      body:
        'Evolution can be cancelled. When it completes, the Pokémon’s species, stats, and ability change; its level, moves, and friendship carry over.',
    },
  ],
};
