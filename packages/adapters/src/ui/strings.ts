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
    body: 'Your journey is saved. The Archivist handoff continues from here.',
    chosenStarter: 'Your starter',
    backToTitle: 'Back to title',
    enterWorld: 'Enter Starter Town',
    notSaved: 'Your starter is not saved yet.',
  },
  world: {
    loading: 'Loading the world…',
    save: 'Save',
    title: 'Title',
    menu: 'Menu',
    menuHint: 'M or Esc',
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
  menus: {
    pause: {
      heading: 'Paused',
      resume: 'Resume',
      entries: {
        party: 'Party',
        bag: 'Bag',
        storage: 'Storage',
        map: 'Map',
        journal: 'Journal',
        save: 'Save',
        settings: 'Settings',
        exit: 'Exit to Title',
        'message-log': 'Message Log',
      },
      blockerNote: 'The game cannot be paused or saved right now.',
    },
    party: {
      heading: 'Party',
      summary: 'Summary',
      emptySlot: 'Empty slot',
      spriteAlt: (name: string) => `${name} sprite`,
      level: (level: number) => `Lv ${level}`,
      hp: 'HP',
      types: 'Types',
      stats: 'Stats',
      statLabels: {
        hp: 'HP',
        atk: 'Attack',
        def: 'Defense',
        spa: 'Sp. Atk',
        spd: 'Sp. Def',
        spe: 'Speed',
      },
      statusLabels: {
        none: 'OK',
        brn: 'Burn',
        par: 'Paralysis',
        psn: 'Poison',
        tox: 'Badly poisoned',
        slp: 'Sleep',
        frz: 'Frozen',
      } as Readonly<Record<string, string>>,
      status: 'Status',
      friendship: 'Friendship',
      experience: 'EXP',
      ability: 'Ability',
      nature: 'Nature',
      heldItem: 'Held item',
      none: 'None',
      movesHeading: 'Moves',
      noMoves: 'No moves.',
      pp: (current: number, maximum: number) => `${current}/${maximum} PP`,
      useItem: 'Use item',
      giveItem: 'Give item',
      takeItem: 'Take item',
      useItemNamed: (item: string) => `Use ${item}`,
      giveItemNamed: (item: string) => `Give ${item}`,
      alreadyHolds: 'Already holding an item.',
      noHeldItem: 'No held item.',
      useTrayHeading: (name: string) => `Use an item on ${name}`,
      giveTrayHeading: (name: string) => `Give an item to ${name}`,
      noUsableItems: 'No usable items in the Bag.',
      noHoldableItems: 'No holdable items in the Bag.',
      useOnMove: (move: string) => `Use on ${move}`,
      forget: (move: string) => `Forget ${move}`,
      forgetHeading: (name: string, move: string) =>
        `Forget ${move} from ${name}?`,
      forgetConfirm: 'Forget move',
      cancel: 'Cancel',
      closeTray: 'Close',
    },
    bag: {
      heading: 'Bag',
      categories: {
        medicine: 'Medicine',
        balls: 'Balls',
        items: 'Items',
        'key-items': 'Key items',
      },
      empty: 'No items.',
      quantity: (count: number) => `×${count}`,
      use: 'Use',
      give: 'Give',
      toss: 'Toss',
      useTargetHeading: (name: string) => `Use ${name} on`,
      giveTargetHeading: (name: string) => `Give ${name} to`,
      noTargets: 'No party Pokémon.',
      alreadyHolds: 'Already holding an item.',
      tossHeading: (name: string) => `Toss ${name}?`,
      tossQuantity: 'Quantity',
      tossQuantityFor: (item: string) => `Toss quantity for ${item}`,
      tossConfirm: 'Confirm toss',
      cancel: 'Cancel',
      tmsHiddenNote: 'TMs are not used in this slice.',
    },
    storage: {
      heading: 'Storage',
      party: 'Party',
      boxes: 'Boxes',
      box: (name: string) => name,
      deposit: 'Deposit',
      depositNamed: (name: string) => `Deposit ${name}`,
      withdraw: 'Withdraw',
      withdrawNamed: (name: string) => `Withdraw ${name}`,
      moveTo: (name: string) => `Move to ${name}`,
      moveUp: 'Move up',
      moveDown: 'Move down',
      newBox: 'New box',
      noBoxes: 'No boxes yet. Catch a Pokémon with a full party or create a box.',
      emptyBox: 'This box is empty.',
      partyFull: 'The party is full. Deposit a party Pokémon first.',
      summary: 'Summary',
      emptyParty: 'No Pokémon in the party.',
    },
    save: {
      heading: 'Save',
      slot: (number: number) => `Slot ${number}`,
      saveNow: 'Save Now',
      export: 'Export',
      exit: 'Exit to Title',
      retry: 'Retry save',
      notSaved: 'Not saved yet. Retry to write this journey.',
      noSave: 'There is no journey to save.',
      pendingNote: 'A save write is still pending.',
      statusSaved: 'Saved.',
      statusSaving: 'Saving…',
      statusFailed: 'Save failed. Your progress is not saved yet.',
    },
    exit: {
      heading: 'Exit to Title',
      body:
        'Exit to the title screen. Save & Exit writes this journey first; Exit without saving drops changes since the last successful write.',
      saveAndExit: 'Save & Exit',
      exitWithoutSaving: 'Exit without saving',
      cancel: 'Cancel',
      notSavedNow: 'The journey is not saved yet.',
    },
    settings: {
      heading: 'Settings',
      audioHeading: 'Audio',
      music: 'Music',
      sfx: 'SFX',
      cries: 'Pokémon Cries',
      mute: 'Mute all audio',
      value: (percent: number) => `${percent}%`,
      note:
        'Audio settings are stored on this device and apply to every save.',
    },
    future: {
      heading: 'Not available yet',
      body: 'This screen is not part of the slice yet.',
      back: 'Back',
    },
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
    'error.menu-unavailable': 'That action is not available right now.',
    'error.item-use-failed': 'That item could not be used.',
    'error.item-give-failed': 'That item could not be given.',
    'error.item-take-failed': 'The held item could not be taken.',
    'error.item-toss-failed': 'That item could not be tossed.',
    'error.move-forget-failed': 'That move could not be forgotten.',
    'error.storage-failed': 'That Storage change could not be made.',
    'error.settings-save-failed':
      'Settings changed for this session but could not be stored on this device.',
    'notice.recovered':
      'The latest save was damaged; the newest valid recovery copy was loaded.',
    'notice.exported': 'Save exported.',
    'notice.imported': 'Save imported.',
    'notice.deleted': 'Save deleted.',
    'notice.saved': 'Saved.',
    'notice.item-used': 'Item used.',
    'notice.item-given': 'Item given.',
    'notice.item-taken': 'Held item taken.',
    'notice.item-tossed': 'Item tossed.',
    'notice.move-forgotten': 'Move forgotten.',
    'notice.storage-updated': 'Storage updated.',
  } satisfies Record<AppMessageCode, string>,
  menuReasons: {
    busy: 'Wait for the current action to finish.',
    'not-in-world': 'Available only while walking the world.',
    battle: 'Not available during battle.',
    cutscene: 'Not available during a cutscene.',
    scripted: 'Not available during a scripted scene.',
    'no-save': 'There is no active save.',
    'pending-write': 'A previous save write is still pending.',
    'feature-unavailable': 'Not available in this slice yet.',
    'not-holdable': 'This item cannot be held.',
    'give-instead': 'Give this item to a Pokémon to hold instead.',
    'use-in-battle': 'Use this ball in battle.',
    'no-field-use': 'This item has no effect outside battle.',
    'key-item': 'Key items cannot be used, given, or tossed here.',
    'use-from-party': 'Use this item from the Party screen to choose a move.',
  } satisfies Record<string, string>,
  completionMarks: {
    'renewed-bargain': 'Renewed Bargain',
    champion: 'Champion',
    'pokedex-complete': 'Pokédex Complete',
  } as Readonly<Record<string, string>>,
} as const;

export function messageText(code: AppMessageCode): string {
  return UI_STRINGS.messages[code];
}

/** Localized explanation for any menu/Bag disabled reason code. */
export function menuReasonText(reason: string): string {
  return (
    UI_STRINGS.menuReasons[reason as keyof typeof UI_STRINGS.menuReasons] ??
    reason
  );
}
