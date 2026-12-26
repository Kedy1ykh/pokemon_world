import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  applyMaxHpChange,
  calculateInstanceStats,
  defaultMoveSlotsForLevel,
  experienceForLevel,
  formChangeItemIds,
  formChangeOptions,
  formLearnsetAllowsMove,
  isFormChangeItem,
  learnsetForInstance,
  moveReminderMoveIds,
  replaceSaveBody,
  useItemOnParty,
  validateSaveSnapshot,
  type GameContent,
  type PokemonInstance,
  type SaveSnapshot,
} from '@pokeworld/core';
import { loadGameplayContent } from '@pokeworld/application';
import { gameInstance, gameSnapshot } from './support/game-content';
import {
  FORM_CHANGE_ITEM_ID,
  FORM_CHANGE_TARGET_KEY,
  testFormChangeGame,
} from './support/form-change';
import { buildSaveFixture } from './support/save-fixture';
import {
  cleanupTempDirs,
  loadProductionSaveContent,
} from './support/save-content';

function bagWithCrystal(quantity = 1) {
  return {
    items: [{ itemId: FORM_CHANGE_ITEM_ID, quantity }],
    keyItems: [],
    tms: [],
  };
}

describe('persistent form switching outside battle', () => {
  it('switches with a reusable form-change item and preserves identity fields', () => {
    const game = testFormChangeGame();
    const mon = gameInstance(game, {
      id: 'mon-1',
      speciesId: 'species-a',
      formKey: 'species-a',
      level: 10,
      currentHp: 7,
      status: 'psn',
      heldItemId: 'leftovers',
      nickname: 'Mochi',
      gender: 'female',
      friendship: 120,
      moves: [
        { moveId: 'move-a', currentPp: 2 },
        { moveId: 'move-b', currentPp: 5 },
      ],
    });
    const snapshot = gameSnapshot({
      party: [mon],
      bag: bagWithCrystal(),
    });

    const result = useItemOnParty(
      snapshot,
      FORM_CHANGE_ITEM_ID,
      { instanceId: 'mon-1', formKey: FORM_CHANGE_TARGET_KEY },
      game.progression,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const after = result.snapshot.party.instances[0]!;
    expect(after.id).toBe('mon-1');
    expect(after.speciesId).toBe('species-a');
    expect(after.formKey).toBe(FORM_CHANGE_TARGET_KEY);
    expect(after.nickname).toBe('Mochi');
    expect(after.gender).toBe('female');
    expect(after.friendship).toBe(120);
    expect(after.heldItemId).toBe('leftovers');
    expect(after.status).toBe('psn');
    expect(after.level).toBe(10);
    expect(after.experience).toBe(mon.experience);
    expect(after.nature).toBe(mon.nature);
    expect(after.moves).toEqual(mon.moves);

    const oldMaxHp = calculateInstanceStats(mon, game.progression).maxHp;
    const stats = calculateInstanceStats(after, game.progression);
    expect(stats.maxHp).toBeGreaterThan(oldMaxHp);
    expect(after.currentHp).toBe(
      applyMaxHpChange(mon.currentHp, oldMaxHp, stats.maxHp),
    );
    expect(stats.stats.atk).not.toBe(
      calculateInstanceStats(mon, game.progression).stats.atk,
    );
    expect(after.abilityId).toBe('ability-b');

    expect(result.snapshot.bag.items).toEqual([
      { itemId: FORM_CHANGE_ITEM_ID, quantity: 1 },
    ]);
    expect(
      result.snapshot.dexRecords.find(
        (record) => record.speciesId === 'species-a',
      )?.obtainedVariantFlags,
    ).toEqual([FORM_CHANGE_TARGET_KEY]);
  });

  it('derives the reachable forms from the owned items and refuses bad targets', () => {
    const game = testFormChangeGame();
    const mon = gameInstance(game, {
      id: 'mon-1',
      speciesId: 'species-a',
      formKey: 'species-a',
    });
    const snapshot = gameSnapshot({
      party: [mon],
      bag: bagWithCrystal(),
    });
    expect(isFormChangeItem(game.progression, FORM_CHANGE_ITEM_ID)).toBe(true);
    expect(isFormChangeItem(game.progression, 'potion')).toBe(false);
    expect(formChangeOptions(game.progression, mon, [])).toEqual([]);
    expect(formChangeOptions(game.progression, mon, [FORM_CHANGE_ITEM_ID])).toEqual([
      { itemId: FORM_CHANGE_ITEM_ID, formKey: FORM_CHANGE_TARGET_KEY, label: 'Origin Forme' },
    ]);
    // One reachable form needs no explicit target.
    const implicit = useItemOnParty(
      snapshot,
      FORM_CHANGE_ITEM_ID,
      { instanceId: 'mon-1' },
      game.progression,
    );
    expect(implicit.ok).toBe(true);
    if (!implicit.ok) return;
    expect(implicit.snapshot.party.instances[0]!.formKey).toBe(
      FORM_CHANGE_TARGET_KEY,
    );

    expect(
      useItemOnParty(
        snapshot,
        FORM_CHANGE_ITEM_ID,
        { instanceId: 'mon-1', formKey: 'species-a' },
        game.progression,
      ),
    ).toEqual({ ok: false, reason: 'no-effect' });
    expect(
      useItemOnParty(
        snapshot,
        FORM_CHANGE_ITEM_ID,
        { instanceId: 'mon-1', formKey: 'missing-form' },
        game.progression,
      ),
    ).toEqual({ ok: false, reason: 'no-effect' });
    expect(
      useItemOnParty(
        snapshot,
        'potion',
        { instanceId: 'mon-1' },
        game.progression,
      ),
    ).toEqual({ ok: false, reason: 'item-not-found' });

    // The item is reusable: switching back leaves the bag untouched.
    const back = useItemOnParty(
      implicit.snapshot,
      FORM_CHANGE_ITEM_ID,
      { instanceId: 'mon-1', formKey: 'species-a' },
      game.progression,
    );
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.snapshot.party.instances[0]!.formKey).toBe('species-a');
    expect(back.snapshot.bag.items).toEqual([
      { itemId: FORM_CHANGE_ITEM_ID, quantity: 1 },
    ]);
    expect(
      back.snapshot.dexRecords.find(
        (record) => record.speciesId === 'species-a',
      )?.obtainedVariantFlags,
    ).toEqual([FORM_CHANGE_TARGET_KEY]);
  });

  it('accepts a form-change item held by its target and never consumes it', () => {
    const game = testFormChangeGame();
    const mon = gameInstance(game, {
      id: 'mon-1',
      speciesId: 'species-a',
      formKey: 'species-a',
      heldItemId: FORM_CHANGE_ITEM_ID,
    });
    const snapshot = gameSnapshot({ party: [mon] });
    const result = useItemOnParty(
      snapshot,
      FORM_CHANGE_ITEM_ID,
      { instanceId: 'mon-1', formKey: FORM_CHANGE_TARGET_KEY },
      game.progression,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.snapshot.party.instances[0]!;
    expect(after.formKey).toBe(FORM_CHANGE_TARGET_KEY);
    expect(after.heldItemId).toBe(FORM_CHANGE_ITEM_ID);
    expect(result.snapshot.bag.items).toEqual([]);
  });
});

let production: Awaited<ReturnType<typeof loadProductionSaveContent>>;
let content: GameContent;
let fixture: SaveSnapshot;

beforeAll(async () => {
  production = await loadProductionSaveContent();
  content = await loadGameplayContent(production.session);
  fixture = buildSaveFixture(production);
});

afterAll(cleanupTempDirs);

function productionInstance(
  formKey: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  const form = content.progression.forms[formKey];
  if (form === undefined) throw new Error(`Missing production form "${formKey}".`);
  const species = content.progression.species[form.speciesId];
  if (species === undefined) {
    throw new Error(`Missing production species "${form.speciesId}".`);
  }
  const abilityId =
    form.abilitySlots.find((slot) => !slot.hidden)?.abilityId ??
    form.abilitySlots[0]!.abilityId;
  const defaults: PokemonInstance = {
    id: 'real-mon',
    nickname: null,
    speciesId: form.speciesId,
    formKey,
    level: 50,
    experience: experienceForLevel(species.growthRate, 50),
    abilityId,
    nature: 'adamant',
    gender: 'male',
    friendship: 70,
    currentHp: 1,
    status: 'none',
    moves: defaultMoveSlotsForLevel(content.progression, form, 'male', 50),
    heldItemId: null,
    evolutionCounters: { recoilDamage: 0, partySteps: 0 },
  };
  const merged: PokemonInstance = { ...defaults, ...overrides };
  return overrides.currentHp === undefined
    ? {
        ...merged,
        currentHp: calculateInstanceStats(merged, content.progression).maxHp,
      }
    : merged;
}

function productionSnapshot(
  instance: PokemonInstance,
  itemIds: readonly string[] = [],
): SaveSnapshot {
  let snapshot = replaceSaveBody(fixture, {
    party: { instances: [instance] },
    bag: {
      items: itemIds.map((itemId) => ({ itemId, quantity: 1 })),
      keyItems: [],
      tms: [],
    },
    dexRecords: fixture.dexRecords.map((record) =>
      record.speciesId === instance.speciesId
        ? { ...record, seen: true, caught: true }
        : record,
    ),
  });
  if (content.save.uniqueSpeciesIds.includes(instance.speciesId)) {
    snapshot = replaceSaveBody(snapshot, {
      uniqueSlots: snapshot.uniqueSlots.map((slot) =>
        slot.speciesId === instance.speciesId
          ? {
              speciesId: slot.speciesId,
              state: 'acquired' as const,
              ownerInstanceId: instance.id,
            }
          : slot,
      ),
    });
  }
  return snapshot;
}

const itemSwitchForms = () =>
  Object.values(content.progression.forms).filter(
    (form) => (form.switchItemIds?.length ?? 0) > 0,
  );

describe('production form-change content', () => {
  it('derives exactly the 13 reusable items and the 14 base + 24 persistent switch rules', () => {
    const items = formChangeItemIds(content.progression);
    const forms = itemSwitchForms();
    const persistent = forms.filter((form) => form.kind === 'persistent');
    const baseForms = forms.filter((form) => form.kind === 'default');
    expect(items).toEqual([
      'adamant-crystal',
      'cornerstone-mask',
      'gracidea',
      'griseous-core',
      'hearthflame-mask',
      'lustrous-globe',
      'meteorite',
      'oricorio-nectar',
      'prison-bottle',
      'reveal-glass',
      'rotom-catalog',
      'wellspring-mask',
      'zygarde-cube',
    ]);
    expect(forms).toHaveLength(38);
    expect(persistent).toHaveLength(24);
    expect(baseForms).toHaveLength(14);
    for (const form of persistent) {
      expect(form.formChangeItemIds?.length ?? 0).toBeGreaterThan(0);
    }
    for (const form of baseForms) {
      expect(form.switchItemIds?.length ?? 0).toBeGreaterThan(0);
    }
    expect(
      validateSaveSnapshot(
        productionSnapshot(productionInstance('dialga'), ['adamant-crystal']),
        content.save,
      ),
    ).toEqual([]);
  });

  it('switches every persistent form and returns to every base form without consuming items or locking', () => {
    const items = formChangeItemIds(content.progression);
    const persistent = itemSwitchForms().filter(
      (form) => form.kind === 'persistent',
    );
    const baseForms = itemSwitchForms().filter(
      (form) => form.kind === 'default',
    );
    const touchedItems = new Set<string>();

    for (const target of persistent) {
      const baseFormKey = content.progression.species[target.speciesId]!
        .defaultFormKey;
      const itemId = target.formChangeItemIds![0]!;
      touchedItems.add(itemId);
      const start = productionInstance(baseFormKey);
      const snapshot = productionSnapshot(start, [itemId]);
      const switched = useItemOnParty(
        snapshot,
        itemId,
        { instanceId: 'real-mon', formKey: target.key },
        content.progression,
      );
      expect(switched.ok, target.key).toBe(true);
      if (!switched.ok) continue;
      expect(switched.snapshot.party.instances[0]!.formKey).toBe(target.key);
      expect(switched.snapshot.bag.items).toEqual([
        { itemId, quantity: 1 },
      ]);

      // No cooldown: the same item switches back and then forward again.
      const back = useItemOnParty(
        switched.snapshot,
        itemId,
        { instanceId: 'real-mon', formKey: baseFormKey },
        content.progression,
      );
      expect(back.ok, `back ${target.key}`).toBe(true);
      if (!back.ok) continue;
      expect(back.snapshot.party.instances[0]!.formKey).toBe(baseFormKey);
      const again = useItemOnParty(
        back.snapshot,
        itemId,
        { instanceId: 'real-mon', formKey: target.key },
        content.progression,
      );
      expect(again.ok, `again ${target.key}`).toBe(true);
    }
    expect([...touchedItems].sort()).toEqual(items);

    for (const baseForm of baseForms) {
      const child = persistent.find(
        (form) => form.speciesId === baseForm.speciesId,
      );
      expect(child, baseForm.key).toBeDefined();
      if (child === undefined) continue;
      const itemId = child.formChangeItemIds![0]!;
      const snapshot = productionSnapshot(
        productionInstance(child.key),
        [itemId],
      );
      const switched = useItemOnParty(
        snapshot,
        itemId,
        { instanceId: 'real-mon', formKey: baseForm.key },
        content.progression,
      );
      expect(switched.ok, baseForm.key).toBe(true);
      if (!switched.ok) continue;
      expect(switched.snapshot.party.instances[0]!.formKey).toBe(baseForm.key);
      expect(switched.snapshot.bag.items).toEqual([
        { itemId, quantity: 1 },
      ]);
    }
  });

  it('preserves HP damage, status, PP, friendship, held item, nickname, and gender across a max-HP change', () => {
    const tenPercent = productionInstance('zygarde-10', {
      nickname: 'Zed',
      status: 'brn',
      friendship: 200,
      gender: 'genderless',
      heldItemId: 'leftovers',
      currentHp: 30,
      moves: [
        { moveId: 'extreme-speed', currentPp: 2 },
        { moveId: 'bind', currentPp: 3 },
      ],
    });
    const snapshot = productionSnapshot(tenPercent, ['zygarde-cube']);
    const result = useItemOnParty(
      snapshot,
      'zygarde-cube',
      { instanceId: 'real-mon', formKey: 'zygarde' },
      content.progression,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.snapshot.party.instances[0]!;
    expect(after.formKey).toBe('zygarde');
    expect(after.nickname).toBe('Zed');
    expect(after.status).toBe('brn');
    expect(after.friendship).toBe(200);
    expect(after.gender).toBe('genderless');
    expect(after.heldItemId).toBe('leftovers');
    expect(after.moves).toEqual(tenPercent.moves);
    const oldMaxHp = calculateInstanceStats(tenPercent, content.progression).maxHp;
    const newMaxHp = calculateInstanceStats(after, content.progression).maxHp;
    expect(newMaxHp).toBeGreaterThan(oldMaxHp);
    expect(after.currentHp).toBe(
      applyMaxHpChange(tenPercent.currentHp, oldMaxHp, newMaxHp),
    );
    expect(calculateInstanceStats(after, content.progression).stats.def).not.toBe(
      calculateInstanceStats(tenPercent, content.progression).stats.def,
    );
    expect(after.abilityId).toBe('aura-break');
  });

  it('recomputes type and ability from the new form', () => {
    const land = productionInstance('shaymin');
    const snapshot = productionSnapshot(land, ['gracidea']);
    const result = useItemOnParty(
      snapshot,
      'gracidea',
      { instanceId: 'real-mon', formKey: 'shaymin-sky' },
      content.progression,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const sky = result.snapshot.party.instances[0]!;
    expect(sky.formKey).toBe('shaymin-sky');
    expect(content.progression.forms[sky.formKey]!.types).toEqual([
      'grass',
      'flying',
    ]);
    expect(sky.abilityId).toBe('serene-grace');
  });

  it('registers a form variant flag once and keeps the unique-slot ledger untouched', () => {
    const start = productionInstance('deoxys');
    let snapshot = productionSnapshot(start, ['meteorite']);
    const uniqueSlotsBefore = snapshot.uniqueSlots;
    const flagsOf = (candidate: SaveSnapshot) =>
      candidate.dexRecords.find((record) => record.speciesId === 'deoxys')
        ?.obtainedVariantFlags ?? [];

    expect(flagsOf(snapshot)).toEqual([]);
    const attack = useItemOnParty(
      snapshot,
      'meteorite',
      { instanceId: 'real-mon', formKey: 'deoxys-attack' },
      content.progression,
    );
    expect(attack.ok).toBe(true);
    if (!attack.ok) return;
    snapshot = attack.snapshot;
    expect(flagsOf(snapshot)).toEqual(['deoxys-attack']);
    expect(snapshot.uniqueSlots).toEqual(uniqueSlotsBefore);
    expect(
      snapshot.uniqueSlots.find((slot) => slot.speciesId === 'deoxys'),
    ).toEqual({
      speciesId: 'deoxys',
      state: 'acquired',
      ownerInstanceId: 'real-mon',
    });

    const defense = useItemOnParty(
      snapshot,
      'meteorite',
      { instanceId: 'real-mon', formKey: 'deoxys-defense' },
      content.progression,
    );
    expect(defense.ok).toBe(true);
    if (!defense.ok) return;
    snapshot = defense.snapshot;
    expect(flagsOf(snapshot)).toEqual(['deoxys-attack', 'deoxys-defense']);
    expect(snapshot.uniqueSlots).toEqual(uniqueSlotsBefore);

    const back = useItemOnParty(
      snapshot,
      'meteorite',
      { instanceId: 'real-mon', formKey: 'deoxys' },
      content.progression,
    );
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    snapshot = back.snapshot;
    expect(flagsOf(snapshot)).toEqual(['deoxys-attack', 'deoxys-defense']);

    const replay = useItemOnParty(
      snapshot,
      'meteorite',
      { instanceId: 'real-mon', formKey: 'deoxys-attack' },
      content.progression,
    );
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(flagsOf(replay.snapshot)).toEqual([
      'deoxys-attack',
      'deoxys-defense',
    ]);
    expect(validateSaveSnapshot(replay.snapshot, content.save)).toEqual([]);
  });

  it('never item-switches into a per-save alternative branch or a battle form', () => {
    const items = formChangeItemIds(content.progression);
    const alternatives: [string, string][] = [
      ['articuno', 'articuno-galar'],
      ['moltres', 'moltres-galar'],
      ['zapdos', 'zapdos-galar'],
      ['urshifu', 'urshifu-rapid-strike'],
    ];
    for (const [baseKey, alternativeKey] of alternatives) {
      for (const formKey of [baseKey, alternativeKey]) {
        const instance = productionInstance(formKey);
        expect(
          formChangeOptions(content.progression, instance, items),
          formKey,
        ).toEqual([]);
        for (const itemId of items) {
          const snapshot = productionSnapshot(instance, [itemId]);
          expect(
            useItemOnParty(
              snapshot,
              itemId,
              {
                instanceId: 'real-mon',
                formKey:
                  formKey === baseKey ? alternativeKey : baseKey,
              },
              content.progression,
            ),
            `${formKey} + ${itemId}`,
          ).toEqual({ ok: false, reason: 'no-effect' });
        }
      }
    }

    // A per-save alternative keeps its stored form on the same species slot.
    const galar = productionInstance('articuno-galar');
    const galarSnapshot = productionSnapshot(galar);
    expect(validateSaveSnapshot(galarSnapshot, content.save)).toEqual([]);
    expect(galarSnapshot.party.instances[0]!.formKey).toBe('articuno-galar');
    expect(
      galarSnapshot.uniqueSlots.find((slot) => slot.speciesId === 'articuno'),
    ).toEqual({
      speciesId: 'articuno',
      state: 'acquired',
      ownerInstanceId: 'real-mon',
    });

    for (const form of itemSwitchForms()) {
      const instance = productionInstance(form.key);
      for (const option of formChangeOptions(
        content.progression,
        instance,
        items,
      )) {
        const target = content.progression.forms[option.formKey];
        expect(target).toBeDefined();
        expect(target!.speciesId).toBe(instance.speciesId);
        expect(target!.kind).not.toBe('battle');
        expect(target!.key).not.toBe(form.key);
      }
    }

    const zygarde = productionInstance('zygarde');
    const options = formChangeOptions(content.progression, zygarde, items);
    expect(options.map((option) => option.formKey)).not.toContain(
      'zygarde-complete',
    );
    const battle = useItemOnParty(
      productionSnapshot(zygarde, ['zygarde-cube']),
      'zygarde-cube',
      { instanceId: 'real-mon', formKey: 'zygarde-complete' },
      content.progression,
    );
    expect(battle).toEqual({ ok: false, reason: 'no-effect' });
  });

  it('follows the new form for learnset, TM, and Move Reminder legality while keeping learned moves', () => {
    const baseForm = content.progression.forms['rotom']!;
    const heatForm = content.progression.forms['rotom-heat']!;
    const baseReminder = moveReminderMoveIds(content.progression, {
      ...productionInstance('rotom'),
    });
    const heatReminder = moveReminderMoveIds(content.progression, {
      ...productionInstance('rotom-heat'),
    });
    expect(baseReminder).not.toEqual(heatReminder);
    const machineMove = learnsetForInstance(baseForm, 'male').find(
      (entry) => entry.methods.machine === true,
    )!.moveId;
    expect(
      formLearnsetAllowsMove(baseForm, 'male', machineMove, 'machine'),
    ).toBe(true);
    expect(
      formLearnsetAllowsMove(heatForm, 'male', machineMove, 'machine'),
    ).toBe(false);

    const rotom = productionInstance('rotom', {
      moves: [
        { moveId: machineMove, currentPp: 4 },
        { moveId: 'tackle', currentPp: 1 },
      ],
    });
    const snapshot = productionSnapshot(rotom, ['rotom-catalog']);
    const result = useItemOnParty(
      snapshot,
      'rotom-catalog',
      { instanceId: 'real-mon', formKey: 'rotom-heat' },
      content.progression,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.snapshot.party.instances[0]!;
    const afterForm = content.progression.forms[after.formKey]!;
    expect(after.moves).toEqual(rotom.moves);
    expect(
      formLearnsetAllowsMove(afterForm, after.gender, machineMove, 'machine'),
    ).toBe(false);
    expect(moveReminderMoveIds(content.progression, after)).toEqual(
      heatReminder,
    );
  });
});
