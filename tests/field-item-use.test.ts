import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  experienceForLevel,
  fieldItemEffect,
  hasFieldItemEffect,
  moveReminderMoveIds,
  useItemOnParty,
  useMoveReminder,
  type BagState,
  type LearnsetEntry,
  type ProgressionContent,
  type ProgressionFormFacts,
  type SaveSnapshot,
} from '@pokeworld/core';
import {
  gameInstance,
  gameSnapshot,
  testGameContent,
} from './support/game-content';
import { productionContentPath, readJson } from './support/content-fixtures';

const MACHINE_LEARNSET: readonly LearnsetEntry[] = [
  { moveId: 'move-a', methods: { 'level-up': 1 } },
  { moveId: 'move-b', methods: { machine: true } },
  { moveId: 'move-c', methods: { 'level-up': 5, machine: true } },
  { moveId: 'move-d', methods: { machine: true, egg: true } },
  { moveId: 'move-e', methods: { 'level-up': 1 } },
  { moveId: 'move-f', methods: { 'level-up': 1 } },
  { moveId: 'move-g', methods: { 'level-up': 3 } },
];

function contentWithForm(
  formKey: string,
  overrides: Partial<ProgressionFormFacts>,
): ProgressionContent {
  const base = testGameContent().progression;
  const form = base.forms[formKey]!;
  return {
    ...base,
    forms: { ...base.forms, [formKey]: { ...form, ...overrides } },
  };
}

const MACHINE_CONTENT = contentWithForm('species-a', {
  learnsetEntries: MACHINE_LEARNSET,
});

interface ProductionItem {
  readonly id: string;
  readonly tm?: { readonly moveId: string };
}

const PRODUCTION_ITEMS = readJson<{
  readonly records: Readonly<Record<string, ProductionItem>>;
}>(path.join(productionContentPath, 'canonical/items.json')).records;
const PRODUCTION_NATURES = readJson<{
  readonly records: Readonly<Record<string, unknown>>;
}>(path.join(productionContentPath, 'canonical/natures.json')).records;

function bag(overrides: Partial<BagState> = {}): BagState {
  return { items: [], keyItems: [], tms: [], ...overrides };
}

function snapshotWith(
  instance: ReturnType<typeof gameInstance>,
  bagState: BagState,
): SaveSnapshot {
  return gameSnapshot({ party: [instance], bag: bagState });
}

function tmSnapshot(
  instance: ReturnType<typeof gameInstance>,
  itemId = 'tm-move-b',
): SaveSnapshot {
  return snapshotWith(
    instance,
    bag({ items: [{ itemId: 'potion', quantity: 1 }], tms: [{ itemId, quantity: 1 }] }),
  );
}

describe('reusable TMs', () => {
  it('exposes a teach-move effect for every tm-<move> item id', () => {
    expect(fieldItemEffect('tm-move-b')).toEqual({
      kind: 'teach-move',
      moveId: 'move-b',
    });
    expect(fieldItemEffect('tm-toxic')).toEqual({
      kind: 'teach-move',
      moveId: 'toxic',
    });
    expect(hasFieldItemEffect('tm-move-b')).toBe(true);
  });

  it('teaches a current-form machine move and never consumes the TM', () => {
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      moves: [{ moveId: 'move-a', currentPp: 10 }],
    });
    const base = tmSnapshot(mon);
    const result = useItemOnParty(
      base,
      'tm-move-b',
      { instanceId: 'mon-1' },
      MACHINE_CONTENT,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.party.instances[0]!.moves).toEqual([
      { moveId: 'move-a', currentPp: 10 },
      { moveId: 'move-b', currentPp: 40 },
    ]);
    // Reusable: both the TM pocket and the unrelated item pocket are unchanged.
    expect(result.snapshot.bag.tms).toEqual([
      { itemId: 'tm-move-b', quantity: 1 },
    ]);
    expect(result.snapshot.bag.items).toEqual([
      { itemId: 'potion', quantity: 1 },
    ]);
  });

  it('also finds a TM stored in the items pocket', () => {
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      moves: [{ moveId: 'move-a', currentPp: 10 }],
    });
    const base = snapshotWith(
      mon,
      bag({ items: [{ itemId: 'tm-move-b', quantity: 1 }] }),
    );
    const result = useItemOnParty(
      base,
      'tm-move-b',
      { instanceId: 'mon-1' },
      MACHINE_CONTENT,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.bag.items).toEqual([
      { itemId: 'tm-move-b', quantity: 1 },
    ]);
  });

  it('refuses a move outside the current form machine learnset without consuming it', () => {
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      moves: [{ moveId: 'move-a', currentPp: 10 }],
    });
    const base = tmSnapshot(mon, 'tm-move-e');
    expect(
      useItemOnParty(
        base,
        'tm-move-e',
        { instanceId: 'mon-1' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'move-not-legal' });
    expect(base.bag.tms).toEqual([{ itemId: 'tm-move-e', quantity: 1 }]);
  });

  it('follows the current form when the same species has another form', () => {
    const content = {
      ...MACHINE_CONTENT,
      forms: {
        ...MACHINE_CONTENT.forms,
        'species-a-alt': {
          ...MACHINE_CONTENT.forms['species-a']!,
          key: 'species-a-alt',
          label: 'Species A Alt',
          learnsetEntries: [
            { moveId: 'move-e', methods: { machine: true } },
          ] satisfies LearnsetEntry[],
        },
      },
    } satisfies ProgressionContent;
    const alt = {
      ...gameInstance(testGameContent(), {
        id: 'mon-1',
        moves: [{ moveId: 'move-a', currentPp: 10 }],
      }),
      formKey: 'species-a-alt',
    };
    // move-b is legal in the base form but not in the alt form.
    expect(
      useItemOnParty(
        tmSnapshot(alt, 'tm-move-b'),
        'tm-move-b',
        { instanceId: 'mon-1' },
        content,
      ),
    ).toEqual({ ok: false, reason: 'move-not-legal' });
    const taught = useItemOnParty(
      tmSnapshot(alt, 'tm-move-e'),
      'tm-move-e',
      { instanceId: 'mon-1' },
      content,
    );
    expect(taught.ok).toBe(true);
    if (!taught.ok) return;
    expect(
      taught.snapshot.party.instances[0]!.moves.map((move) => move.moveId),
    ).toContain('move-e');
  });

  it('asks for a move to forget when the target already knows four moves', () => {
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      moves: [
        { moveId: 'move-a', currentPp: 10 },
        { moveId: 'move-c', currentPp: 9 },
        { moveId: 'move-e', currentPp: 8 },
        { moveId: 'move-f', currentPp: 7 },
      ],
    });
    const base = tmSnapshot(mon);
    expect(
      useItemOnParty(
        base,
        'tm-move-b',
        { instanceId: 'mon-1' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'moves-full' });
    expect(
      useItemOnParty(
        base,
        'tm-move-b',
        { instanceId: 'mon-1', forgetMoveId: 'not-known' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'forget-move-not-known' });
    const taught = useItemOnParty(
      base,
      'tm-move-b',
      { instanceId: 'mon-1', forgetMoveId: 'move-a' },
      MACHINE_CONTENT,
    );
    expect(taught.ok).toBe(true);
    if (!taught.ok) return;
    expect(
      taught.snapshot.party.instances[0]!.moves.map((move) => move.moveId),
    ).toEqual(['move-b', 'move-c', 'move-e', 'move-f']);
  });

  it('refuses a move the target already knows and never consumes the TM', () => {
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      moves: [
        { moveId: 'move-a', currentPp: 10 },
        { moveId: 'move-b', currentPp: 9 },
      ],
    });
    const base = tmSnapshot(mon);
    expect(
      useItemOnParty(
        base,
        'tm-move-b',
        { instanceId: 'mon-1' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'no-effect' });
    expect(base.bag.tms).toEqual([{ itemId: 'tm-move-b', quantity: 1 }]);
  });

  it('needs the TM in the Bag and an unknown TM move is not usable', () => {
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      moves: [{ moveId: 'move-a', currentPp: 10 }],
    });
    expect(
      useItemOnParty(
        snapshotWith(mon, bag()),
        'tm-move-b',
        { instanceId: 'mon-1' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'item-not-found' });
    expect(
      useItemOnParty(
        tmSnapshot(mon, 'tm-not-a-move'),
        'tm-not-a-move',
        { instanceId: 'mon-1' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'move-unknown' });
  });
});

describe('mints', () => {
  it('exposes a change-nature effect and changes nature as authored', () => {
    expect(fieldItemEffect('bold-mint')).toEqual({
      kind: 'change-nature',
      nature: 'bold',
    });
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      nature: 'adamant',
    });
    const base = snapshotWith(
      mon,
      bag({ items: [{ itemId: 'bold-mint', quantity: 2 }] }),
    );
    const result = useItemOnParty(
      base,
      'bold-mint',
      { instanceId: 'mon-1' },
      MACHINE_CONTENT,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.party.instances[0]!.nature).toBe('bold');
    expect(result.snapshot.bag.items).toEqual([
      { itemId: 'bold-mint', quantity: 1 },
    ]);
  });

  it('refuses the mint for the nature the target already has and consumes nothing', () => {
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      nature: 'bold',
    });
    const base = snapshotWith(
      mon,
      bag({ items: [{ itemId: 'bold-mint', quantity: 1 }] }),
    );
    expect(
      useItemOnParty(
        base,
        'bold-mint',
        { instanceId: 'mon-1' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'no-effect' });
    expect(base.bag.items).toEqual([{ itemId: 'bold-mint', quantity: 1 }]);
  });

  it('refuses a mint whose nature is not in content and requires a party target', () => {
    const mon = gameInstance(testGameContent(), { id: 'mon-1' });
    const base = snapshotWith(
      mon,
      bag({ items: [{ itemId: 'not-a-nature-mint', quantity: 1 }] }),
    );
    expect(
      useItemOnParty(
        base,
        'not-a-nature-mint',
        { instanceId: 'mon-1' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'item-not-usable' });
    const boxed = gameSnapshot({
      party: [mon],
      boxes: [[gameInstance(testGameContent(), { id: 'boxed' })]],
      bag: bag({ items: [{ itemId: 'bold-mint', quantity: 1 }] }),
    });
    expect(
      useItemOnParty(
        boxed,
        'bold-mint',
        { instanceId: 'boxed' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'target-not-in-party' });
  });
});

describe('Ability Capsule and Ability Patch', () => {
  const ABILITY_CONTENT = contentWithForm('species-a', {
    abilitySlots: [
      { slot: 1, abilityId: 'ability-a', hidden: false },
      { slot: 2, abilityId: 'ability-b', hidden: false },
      { slot: 3, abilityId: 'ability-hidden', hidden: true },
    ],
  });

  it('Ability Capsule cycles among the non-hidden abilities and consumes one', () => {
    expect(fieldItemEffect('ability-capsule')).toEqual({
      kind: 'ability-capsule',
    });
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      abilityId: 'ability-a',
    });
    const base = snapshotWith(
      mon,
      bag({ items: [{ itemId: 'ability-capsule', quantity: 2 }] }),
    );
    const first = useItemOnParty(
      base,
      'ability-capsule',
      { instanceId: 'mon-1' },
      ABILITY_CONTENT,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.snapshot.party.instances[0]!.abilityId).toBe('ability-b');
    expect(first.snapshot.bag.items).toEqual([
      { itemId: 'ability-capsule', quantity: 1 },
    ]);
    const second = useItemOnParty(
      first.snapshot,
      'ability-capsule',
      { instanceId: 'mon-1' },
      ABILITY_CONTENT,
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.snapshot.party.instances[0]!.abilityId).toBe('ability-a');
  });

  it('Ability Patch switches to the hidden ability and back', () => {
    expect(fieldItemEffect('ability-patch')).toEqual({
      kind: 'ability-patch',
    });
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      abilityId: 'ability-a',
    });
    const base = snapshotWith(
      mon,
      bag({ items: [{ itemId: 'ability-patch', quantity: 2 }] }),
    );
    const toHidden = useItemOnParty(
      base,
      'ability-patch',
      { instanceId: 'mon-1' },
      ABILITY_CONTENT,
    );
    expect(toHidden.ok).toBe(true);
    if (!toHidden.ok) return;
    expect(toHidden.snapshot.party.instances[0]!.abilityId).toBe(
      'ability-hidden',
    );
    const toNormal = useItemOnParty(
      toHidden.snapshot,
      'ability-patch',
      { instanceId: 'mon-1' },
      ABILITY_CONTENT,
    );
    expect(toNormal.ok).toBe(true);
    if (!toNormal.ok) return;
    expect(toNormal.snapshot.party.instances[0]!.abilityId).toBe('ability-a');
    expect(toNormal.snapshot.bag.items).toEqual([]);
  });

  it('refuses Capsule on a hidden ability and refuses Patch on a form with no hidden ability', () => {
    const hidden = gameInstance(testGameContent(), {
      id: 'mon-1',
      abilityId: 'ability-hidden',
    });
    const capsuleBase = snapshotWith(
      hidden,
      bag({ items: [{ itemId: 'ability-capsule', quantity: 1 }] }),
    );
    expect(
      useItemOnParty(
        capsuleBase,
        'ability-capsule',
        { instanceId: 'mon-1' },
        ABILITY_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'no-effect' });
    expect(capsuleBase.bag.items).toEqual([
      { itemId: 'ability-capsule', quantity: 1 },
    ]);

    const normal = gameInstance(testGameContent(), {
      id: 'mon-1',
      abilityId: 'ability-b',
    });
    const patchBase = snapshotWith(
      normal,
      bag({ items: [{ itemId: 'ability-patch', quantity: 1 }] }),
    );
    // The default test form has two non-hidden abilities and no hidden one.
    expect(
      useItemOnParty(
        patchBase,
        'ability-patch',
        { instanceId: 'mon-1' },
        contentWithForm('species-a', {
          abilitySlots: [
            { slot: 1, abilityId: 'ability-a', hidden: false },
            { slot: 2, abilityId: 'ability-b', hidden: false },
          ],
        }),
      ),
    ).toEqual({ ok: false, reason: 'no-effect' });
    expect(patchBase.bag.items).toEqual([
      { itemId: 'ability-patch', quantity: 1 },
    ]);
  });

  it('refuses Capsule when the form has only one non-hidden ability', () => {
    const oneAbility = contentWithForm('species-a', {
      abilitySlots: [
        { slot: 1, abilityId: 'ability-a', hidden: false },
        { slot: 2, abilityId: 'ability-hidden', hidden: true },
      ],
    });
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      abilityId: 'ability-a',
    });
    const base = snapshotWith(
      mon,
      bag({ items: [{ itemId: 'ability-capsule', quantity: 1 }] }),
    );
    expect(
      useItemOnParty(
        base,
        'ability-capsule',
        { instanceId: 'mon-1' },
        oneAbility,
      ),
    ).toEqual({ ok: false, reason: 'no-effect' });
  });
});

describe('Rare Candy', () => {
  it('exposes a rare-candy effect and raises the level by one, consuming one', () => {
    expect(fieldItemEffect('rare-candy')).toEqual({ kind: 'rare-candy' });
    const mon = gameInstance(testGameContent(), { id: 'mon-1', level: 5 });
    const base = snapshotWith(
      mon,
      bag({ items: [{ itemId: 'rare-candy', quantity: 2 }] }),
    );
    const result = useItemOnParty(
      base,
      'rare-candy',
      { instanceId: 'mon-1' },
      MACHINE_CONTENT,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const raised = result.snapshot.party.instances[0]!;
    expect(raised.level).toBe(6);
    expect(raised.experience).toBe(
      experienceForLevel('medium-fast', 6),
    );
    expect(raised.currentHp).toBeGreaterThan(mon.currentHp);
    expect(raised.friendship).toBe(Math.min(255, mon.friendship + 10));
    expect(result.snapshot.bag.items).toEqual([
      { itemId: 'rare-candy', quantity: 1 },
    ]);
  });

  it('refuses at the level cap and consumes nothing', () => {
    const mon = gameInstance(testGameContent(), { id: 'mon-1', level: 100 });
    const base = snapshotWith(
      mon,
      bag({ items: [{ itemId: 'rare-candy', quantity: 1 }] }),
    );
    expect(
      useItemOnParty(
        base,
        'rare-candy',
        { instanceId: 'mon-1' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'level-cap' });
    expect(base.bag.items).toEqual([{ itemId: 'rare-candy', quantity: 1 }]);
  });

  it('keeps a fainted Pokémon fainted when its level rises', () => {
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      level: 50,
      currentHp: 0,
    });
    const result = useItemOnParty(
      snapshotWith(
        mon,
        bag({ items: [{ itemId: 'rare-candy', quantity: 1 }] }),
      ),
      'rare-candy',
      { instanceId: 'mon-1' },
      MACHINE_CONTENT,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const raised = result.snapshot.party.instances[0]!;
    expect(raised.level).toBe(51);
    expect(raised.currentHp).toBe(0);
  });
});

describe('Move Reminder', () => {
  it('teaches every non-machine move in the current form learnset for free', () => {
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      moves: [{ moveId: 'move-a', currentPp: 10 }],
    });
    const base = snapshotWith(mon, bag({ items: [{ itemId: 'potion', quantity: 1 }] }));
    expect(moveReminderMoveIds(MACHINE_CONTENT, mon)).toEqual([
      'move-a',
      'move-c',
      'move-d',
      'move-e',
      'move-f',
      'move-g',
    ]);
    const taught = useMoveReminder(
      base,
      { instanceId: 'mon-1', moveId: 'move-c' },
      MACHINE_CONTENT,
    );
    expect(taught.ok).toBe(true);
    if (!taught.ok) return;
    expect(
      taught.snapshot.party.instances[0]!.moves.map((move) => move.moveId),
    ).toEqual(['move-a', 'move-c']);
    // The service is free and unlimited: no money or Bag change.
    expect(taught.snapshot.bag).toEqual(base.bag);
    expect(taught.snapshot.player).toEqual(base.player);
    // A move with both machine and level-up methods is also a reminder move.
    const second = useMoveReminder(
      taught.snapshot,
      { instanceId: 'mon-1', moveId: 'move-d' },
      MACHINE_CONTENT,
    );
    expect(second.ok).toBe(true);
  });

  it('refuses a machine-only move, an unknown move, and a missing move target', () => {
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      moves: [{ moveId: 'move-a', currentPp: 10 }],
    });
    const base = snapshotWith(mon, bag());
    expect(
      useMoveReminder(
        base,
        { instanceId: 'mon-1', moveId: 'move-b' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'move-not-legal' });
    expect(
      useMoveReminder(
        base,
        { instanceId: 'mon-1', moveId: 'not-a-move' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'move-unknown' });
    expect(
      useMoveReminder(base, { instanceId: 'mon-1' }, MACHINE_CONTENT),
    ).toEqual({ ok: false, reason: 'move-required' });
    expect(
      useMoveReminder(
        base,
        { instanceId: 'mon-1', moveId: 'move-c' },
        MACHINE_CONTENT,
      ).ok,
    ).toBe(true);
  });

  it('needs a party target, refuses a known move, and replaces on a full set', () => {
    const mon = gameInstance(testGameContent(), {
      id: 'mon-1',
      moves: [
        { moveId: 'move-a', currentPp: 10 },
        { moveId: 'move-c', currentPp: 9 },
        { moveId: 'move-e', currentPp: 8 },
        { moveId: 'move-f', currentPp: 7 },
      ],
    });
    const base = gameSnapshot({
      party: [mon],
      boxes: [[gameInstance(testGameContent(), { id: 'boxed' })]],
    });
    expect(
      useMoveReminder(
        base,
        { instanceId: 'boxed', moveId: 'move-a' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'target-not-in-party' });
    expect(
      useMoveReminder(
        base,
        { instanceId: 'mon-1', moveId: 'move-a' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'no-effect' });
    expect(
      useMoveReminder(
        base,
        { instanceId: 'mon-1', moveId: 'move-g' },
        MACHINE_CONTENT,
      ),
    ).toEqual({ ok: false, reason: 'moves-full' });
    const replaced = useMoveReminder(
      base,
      { instanceId: 'mon-1', moveId: 'move-g', forgetMoveId: 'move-a' },
      MACHINE_CONTENT,
    );
    expect(replaced.ok).toBe(true);
    if (!replaced.ok) return;
    expect(
      replaced.snapshot.party.instances[0]!.moves.map((move) => move.moveId),
    ).toEqual(['move-g', 'move-c', 'move-e', 'move-f']);
  });
});

describe('production field item catalogue', () => {
  it('resolves all 277 TMs to their canonical overlaid move', () => {
    const items = Object.values(PRODUCTION_ITEMS).filter(
      (item) => item.tm !== undefined,
    );
    expect(items).toHaveLength(277);
    for (const item of items) {
      expect(fieldItemEffect(item.id), item.id).toEqual({
        kind: 'teach-move',
        moveId: item.tm!.moveId,
      });
    }
  });

  it('resolves all 21 mints to an admitted nature and the ability/level items', () => {
    const mints = Object.keys(PRODUCTION_ITEMS).filter((itemId) =>
      itemId.endsWith('-mint'),
    );
    expect(mints).toHaveLength(21);
    for (const mintId of mints) {
      const effect = fieldItemEffect(mintId);
      expect(effect, mintId).toEqual({
        kind: 'change-nature',
        nature: mintId.slice(0, -'-mint'.length),
      });
      expect(
        PRODUCTION_NATURES[(effect as { nature: string }).nature],
        mintId,
      ).toBeDefined();
    }
    expect(fieldItemEffect('ability-capsule')).toEqual({
      kind: 'ability-capsule',
    });
    expect(fieldItemEffect('ability-patch')).toEqual({
      kind: 'ability-patch',
    });
    expect(fieldItemEffect('rare-candy')).toEqual({ kind: 'rare-candy' });
    expect(PRODUCTION_ITEMS['rare-candy']).toBeDefined();
  });
});
