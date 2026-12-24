import type { AppMessageCode } from '@pokeworld/application';

/**
 * The one English UI string catalog. Dialogue, quest, and journal prose stay
 * in content; every player-facing chrome label, button, and status message
 * comes from here so later localization needs no component rewrite.
 */
export const UI_STRINGS = {
  appName: 'PokéWorld',
  bootFailed: 'PokéWorld could not start. Reload the page to try again.',
  loading: 'Loading…',
  saving: 'Saving…',
  saved: 'Saved.',
  retry: 'Retry',
  back: 'Back',
  cancel: 'Cancel',
  title: {
    tagline: 'The Hearthplain is waiting.',
    play: 'Play',
    settings: 'Settings',
    settingsPending: 'Audio settings arrive with the pause menus.',
    loadingSaves: 'Loading saves…',
  },
  saveList: {
    heading: 'Saves',
    slotLabel: (slotNumber: number) => `Slot ${slotNumber}`,
    backToTitle: 'Back to title',
    importSave: 'Import Save',
    importFileLabel: 'Import save file',
    newGame: 'New Game',
    continue: 'Continue',
    export: 'Export',
    exportRaw: 'Export raw data',
    delete: 'Delete',
    emptyBadge: 'Empty',
    emptyHint: 'Start a new journey here.',
    starterPendingBadge: 'Starter not chosen',
    recoveryBadge: 'Recovery available',
    recoveryHint:
      'The newest save is damaged. Continue loads the newest valid recovery copy.',
    unrecoverableBadge: 'Recovery needed',
    unrecoverableHint:
      'No saved copy could be validated. Open recovery to export the raw data.',
    player: 'Player',
    playtime: 'Playtime',
    pokedex: 'Pokédex',
    caughtCount: (count: number) => `Caught ${count}`,
    location: 'Location',
    lastSaved: 'Last saved',
    completionMarks: 'Completion marks',
    noCompletionMarks: 'None',
    notYetInWorld: 'Not yet in the world',
    starterPendingLocation: 'Starter selection',
  },
  nameEntry: {
    heading: 'New Game',
    slotTarget: (slotNumber: number) => `Slot ${slotNumber}`,
    replacing:
      'Saving will replace the existing save and its recovery history in this slot.',
    nameLabel: 'Player name',
    nameHint:
      '1–12 characters: Latin letters, digits, spaces, and basic punctuation.',
    submit: 'Create save',
    notSaved: 'Not saved. Retry to save this new game.',
  },
  starterSelect: {
    heading: 'Choose your starter',
    intro:
      'Six species were rolled for this save. Every candidate keeps the ability and nature below; confirming locks your choice.',
    candidatesLegend: 'Rolled starter candidates',
    candidateName: (name: string) => name,
    chooseCandidate: (name: string) => `Choose ${name}`,
    spriteAlt: (name: string) => `${name} sprite`,
    types: 'Types',
    baseStats: 'Base stats',
    statLabels: {
      hp: 'HP',
      atk: 'Attack',
      def: 'Defense',
      spa: 'Sp. Atk',
      spd: 'Sp. Def',
      spe: 'Speed',
    },
    ability: 'Ability',
    nature: 'Nature',
    gender: 'Gender',
    genders: {
      male: 'Male',
      female: 'Female',
      genderless: 'Genderless',
    },
    evolution: 'Evolution preview',
    noEvolution: 'No evolution in the canonical data.',
    startingMoves: 'Starting moves',
    noStartingMoves:
      'No level-up moves are learnable at level 5 in the latest canonical learnset.',
    moveLine: (name: string, type: string, pp: number) =>
      `${name} — ${type}, ${pp} PP`,
    nicknameLabel: 'Starter nickname (optional)',
    nicknameHint: 'Leave blank to use the species name.',
    confirm: 'Confirm starter',
    confirmNote: 'Confirming locks your choice.',
    back: 'Back to saves',
    selected: (name: string) => `Selected: ${name}`,
    noSprite: 'No sprite',
  },
  handoff: {
    heading: 'Starter chosen',
    body: 'The Archivist has the handoff ready in the archive.',
    chosenStarter: 'Your starter',
    rivalStarter: "Wren's partner",
    rolledCompanions: 'Companions rolled for this save',
    chosenBadge: 'Chosen',
    rollLabel: (name: string) => name,
    summaryLabel: 'Starter handoff summary',
    backToTitle: 'Back to title',
    enterWorld: 'Enter the Archive',
    notSaved: 'Your starter is not saved yet.',
    dialogueLoading: 'The handoff dialogue is loading…',
  },
  dialogue: {
    log: 'Message Log',
    logHint: 'Open the last 100 dialogue and system messages.',
    promptLabel: 'Choose a response',
    paused: 'Paused while the message log is open.',
  },
  messageLog: {
    heading: 'Message Log',
    empty: 'No messages yet.',
    close: 'Close',
    speakerLabel: (label: string) => label,
    narration: '—',
  },
  world: {
    loading: 'Loading the world…',
    save: 'Save',
    title: 'Title',
    mapLabel: (name: string) => name,
    interactPrompt: (label: string) => `E  ${label}`,
    timePhases: {
      dawn: 'Dawn',
      day: 'Day',
      dusk: 'Dusk',
      night: 'Night',
    },
    weatherLabel: (weather: string) =>
      weather.length === 0
        ? weather
        : `${weather[0]!.toUpperCase()}${weather.slice(1).replace(/_/g, ' ')}`,
  },
  recovery: {
    heading: 'Recovery needed',
    body:
      'No saved copy in this slot could be validated. Export the raw data to keep it, or start a new game. Nothing is deleted until you confirm.',
    exportRaw: 'Export raw data',
    startNewGame: 'Start a new game here',
    back: 'Back to saves',
  },
  importSave: {
    heading: 'Import Save',
    body:
      'Import writes the file as a new save slot. Existing saves are only replaced when all three slots are full and you choose one.',
    summaryHeading: 'File summary',
    upgraded: (version: number) =>
      `This file uses schema version ${version} and will be upgraded on import.`,
    newSlot: (slotNumber: number) => `Import as a new save in Slot ${slotNumber}.`,
    replaceHeading: 'All three slots are full. Choose the save to replace:',
    replaceLegend: 'Choose the save slot to replace',
    replaceNote:
      'The chosen slot and its recovery history are removed when the import is written.',
    slotOption: (slotNumber: number, playerName: string) =>
      `Replace Slot ${slotNumber} — ${playerName}`,
    emptySlotOption: (slotNumber: number) => `Slot ${slotNumber}`,
    confirm: 'Import save',
    cancel: 'Cancel',
    notSaved: 'Not imported. Retry to write the imported save.',
  },
  confirmOverwrite: {
    heading: 'Replace this save?',
    body: (slotNumber: number) =>
      `The save in Slot ${slotNumber} and its recovery history are removed when the new starter-pending save is written. Export it first if you want a copy.`,
    damagedBody: (slotNumber: number) =>
      `The damaged data in Slot ${slotNumber} is removed when the new starter-pending save is written. Export it first if you want a copy.`,
    exportFirst: 'Export this save',
    replace: 'Replace and continue',
    cancel: 'Cancel',
  },
  confirmDelete: {
    heading: 'Delete this save?',
    body: (slotNumber: number) =>
      `The save in Slot ${slotNumber} and its recovery history are removed. This cannot be undone. Export it first if you want a copy.`,
    exportFirst: 'Export this save',
    delete: 'Delete save',
    cancel: 'Cancel',
  },
  messages: {
    'error.name-empty': 'Enter a name.',
    'error.name-too-long': 'Names are 1–12 characters.',
    'error.name-invalid-character':
      'Use Latin letters, digits, spaces, and basic punctuation.',
    'error.nickname-invalid':
      'That nickname is not valid. Leave it blank to use the species name.',
    'error.unknown-starter':
      'That Pokémon is not one of the six rolled choices.',
    'error.save-failed-quota':
      'Save failed: storage is full. Your progress was not saved.',
    'error.save-failed-unavailable':
      'Save failed: storage is unavailable. Your progress was not saved.',
    'error.save-failed-aborted':
      'Save failed: the write was interrupted. Your progress was not saved.',
    'error.save-failed-invalid':
      'Save failed: the save data was not valid. Your progress was not saved.',
    'error.save-failed-unknown':
      'Save failed. Your progress was not saved.',
    'error.load-failed': 'The save could not be loaded.',
    'error.delete-failed': 'The save could not be deleted.',
    'error.export-failed': 'The save could not be exported.',
    'error.import-invalid': 'That file is not a valid PokéWorld save export.',
    'error.import-failed': 'The import could not be read.',
    'error.storage-unavailable':
      'Save storage is unavailable in this browser.',
    'error.build-failed': 'The new game could not be prepared.',
    'error.world-failed':
      'The world could not be loaded. Try again or return to the title.',
    'error.dialogue-failed':
      'The dialogue could not be loaded. Your save is safe.',
    'error.effect-failed': 'That action could not be completed.',
    'notice.recovered':
      'The latest save was damaged; the newest valid recovery copy was loaded.',
    'notice.exported': 'Save exported.',
    'notice.imported': 'Save imported.',
    'notice.deleted': 'Save deleted.',
    'notice.saved': 'Saved.',
    'notice.interaction-unavailable': 'Nothing more happens here yet.',
  } satisfies Record<AppMessageCode, string>,
  completionMarks: {
    'renewed-bargain': 'Renewed Bargain',
    champion: 'Champion',
    'pokedex-complete': 'Pokédex Complete',
  } as Readonly<Record<string, string>>,
} as const;

export function messageText(code: AppMessageCode): string {
  return UI_STRINGS.messages[code];
}
