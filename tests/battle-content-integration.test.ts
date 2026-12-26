import path from 'node:path';
import * as fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import {
  BATTLE_ARCHETYPES,
  loadBattleCatalog,
  loadBattleContent as loadBattleContentFromSession,
  moveArchetype,
  openContent,
  type ContentSession,
} from '@pokeworld/application';
import {
  chooseOpponentChoice,
  createBattle,
  createBattleHandlerRegistry,
  resolveTurn,
  seededPrng,
  type AbilityRecord,
  type BattleContent,
  type BattleInit,
  type FormRuntimeRecord,
  type MoveRecord,
  type Nature,
  type SpeciesRecord,
} from '@pokeworld/core';
import {
  cleanupTempDirs,
  makeTempDir,
  productionContentPath,
  readJson,
  runCli,
} from './support/content-fixtures';
import {
  makeBattleInit,
  makeCombatant,
  makeMon,
  makeSide,
} from './support/battle-fixtures';
import { assertBattleStateInvariants } from './support/battle-invariants';

let outDir = '';
let session: ContentSession;
let battleContent: BattleContent;

beforeAll(async () => {
  outDir = makeTempDir('battle-content');
  const built = runCli('build-content', [
    '--content-dir',
    productionContentPath,
    '--out',
    outDir,
  ]);
  if (built.status !== 0) {
    throw new Error(`build-content failed: ${built.stdout}\n${built.stderr}`);
  }
  const manifest = readJson(path.join(outDir, 'manifest.json'));
  session = await openContent(
    manifest,
    new DirectoryChunkSource(path.join(outDir, 'chunks')),
  );
  battleContent = await loadBattleContentFromSession(session);
});

describe('move archetype coverage', () => {
  it('assembles every record family into the injected battle content', async () => {
    const content = battleContent;
    expect(Object.keys(content.moves).sort()).toEqual(
      (await session.listMoves()).map((move) => move.id).sort(),
    );
    expect(Object.keys(content.abilities).sort()).toEqual(
      (await session.listAbilities()).map((ability) => ability.id).sort(),
    );
    expect(Object.keys(content.items).sort()).toEqual(
      (await session.listItems()).map((item) => item.id).sort(),
    );
    expect(Object.keys(content.species).sort()).toEqual(
      (await session.listSpecies()).map((species) => species.id).sort(),
    );
    expect(Object.keys(content.forms).sort()).toEqual(
      (await session.listForms()).map((form) => form.key).sort(),
    );
    expect(content.rules.generation).toBe(9);
    expect(content.rules.format).toBe('singles');
    expect(Object.keys(content.natures).length).toBeGreaterThan(0);
  });

  it('resolves the battle backdrop, front/back form sprites, 23 balls, and 18/6 badges', async () => {
    const catalog = await loadBattleCatalog(session, {
      resolveAssetUrl: (file) => file,
    });
    expect(catalog.backdropUrl).not.toBeNull();
    expect(catalog.battlePanelUrl).toBe('art/t0/ui/battle-panel.png');
    expect(Object.keys(catalog.ballSprites)).toHaveLength(23);
    expect(Object.keys(catalog.typeBadges)).toHaveLength(18);
    expect(Object.keys(catalog.statusBadges)).toHaveLength(6);
    const forms = await session.listForms();
    for (const form of forms) {
      expect(catalog.sprites[form.key]).toBeDefined();
      expect(catalog.backSprites[form.key]).toBeDefined();
    }
    expect(catalog.backSprites.pidgey).not.toBe(catalog.sprites.pidgey);
    expect(catalog.animatedSprites.pidgey).toMatch(/\.gif$/);
  });

  it('resolves every canonical move to exactly one of the 16 shared archetypes', async () => {
    const moves = await session.listMoves();
    expect(moves.length).toBeGreaterThan(0);
    for (const move of moves) {
      expect(BATTLE_ARCHETYPES).toContain(moveArchetype(move));
    }
  });

  it('maps the named archetype examples from #29', async () => {
    const expected: Readonly<Record<string, string>> = {
      tackle: 'strike',
      'double-kick': 'flurry',
      'rock-throw': 'projectile',
      'ice-beam': 'beam',
      flamethrower: 'stream',
      earthquake: 'burst',
      'swords-dance': 'aura',
      growl: 'hex',
      reflect: 'field',
      'giga-drain': 'drain',
      explosion: 'sacrifice',
      fissure: 'oneShot',
      'revival-blessing': 'revive',
      'u-turn': 'pivot',
      counter: 'counter',
      fly: 'vanish',
    };
    for (const [moveId, archetype] of Object.entries(expected)) {
      expect(moveArchetype(await session.getMove(moveId))).toBe(archetype);
    }
  });
});

describe('full-roster AI choices', () => {
  it('chooses only legal deterministic moves for wild, trainer, and boss across the production roster', () => {
    const moveIds = Object.keys(battleContent.moves).sort();
    const playerAbility =
      battleContent.forms['charjabug']!.abilitySlots[0]!.abilityId;
    const opponentAbility =
      battleContent.forms['stonjourner']!.abilitySlots[0]!.abilityId;

    fc.assert(
      fc.property(
        fc.constantFrom('wild' as const, 'trainer' as const, 'boss' as const),
        fc.integer({ min: 0, max: 0x7fffffff }),
        fc.subarray(moveIds, { minLength: 1, maxLength: 4 }),
        (tier, seed, moves) => {
          const init = makeBattleInit({
            kind: tier === 'wild' ? 'wild' : 'trainer',
            player: makeSide([
              makeCombatant({
                instanceId: 'player-1',
                speciesId: 'charjabug',
                abilityId: playerAbility,
                moves: [{ moveId: 'tackle' }],
              }),
            ]),
            opponent: makeSide(
              [
                makeCombatant({
                  instanceId: 'opponent-1',
                  speciesId: 'stonjourner',
                  abilityId: opponentAbility,
                  moves: moves.map((moveId) => ({ moveId })),
                }),
              ],
              tier === 'wild' ? {} : { trainerName: 'Trainer Test' },
            ),
            ai: {
              tier,
              ...(tier === 'boss' ? { plan: {} } : {}),
            },
          });
          const created = createBattle(
            init,
            battleContent,
            seededPrng(seed),
          );
          expect(created.diagnostics).toEqual([]);
          const first = chooseOpponentChoice(
            created.state,
            battleContent,
            seededPrng(seed),
          );
          const second = chooseOpponentChoice(
            created.state,
            battleContent,
            seededPrng(seed),
          );
          expect(second).toEqual(first);
          expect(first.type).toBe('move');
          if (first.type !== 'move') return;
          expect(moves).toContain(first.moveId);
        },
      ),
      { seed: 20261227, numRuns: 30 },
    );
  });
});

describe('full-roster ability and item invariants', () => {
  it('keeps generated production battles in bounds for every sampled ability, held item, and damaging move', () => {
    const abilityIds = Object.keys(battleContent.abilities)
      .filter((id) => battleContent.abilities[id]!.handlerId !== undefined)
      .sort();
    const heldItemIds = Object.keys(battleContent.items)
      .filter((id) => battleContent.items[id]!.holdable)
      .sort();
    const damagingMoveIds = Object.keys(battleContent.moves)
      .filter((id) => {
        const move = battleContent.moves[id]!;
        return move.category !== 'status' && move.basePower !== null;
      })
      .sort();

    fc.assert(
      fc.property(
        fc.constantFrom(...abilityIds),
        fc.constantFrom(...heldItemIds),
        fc.constantFrom(...damagingMoveIds),
        fc.integer({ min: 0, max: 0x7fffffff }),
        (abilityId, heldItemId, moveId, seed) => {
          const attacker = makeMon({
            id: 'property-attacker',
            types: ['normal'],
            abilityId,
          });
          const defender = makeMon({
            id: 'property-defender',
            types: ['normal'],
            abilityId,
          });
          const content: BattleContent = {
            ...battleContent,
            species: {
              ...battleContent.species,
              [attacker.species.id]: attacker.species,
              [defender.species.id]: defender.species,
            },
            forms: {
              ...battleContent.forms,
              ...Object.fromEntries(
                [...attacker.forms, ...defender.forms].map((form) => [
                  form.key,
                  form,
                ]),
              ),
            },
          };
          const init = makeBattleInit({
            player: makeSide([
              makeCombatant({
                instanceId: 'player-1',
                speciesId: attacker.species.id,
                abilityId,
                heldItemId,
                moves: [{ moveId }],
              }),
            ]),
            opponent: makeSide([
              makeCombatant({
                instanceId: 'opponent-1',
                speciesId: defender.species.id,
                abilityId,
                heldItemId,
                moves: [{ moveId }],
              }),
            ]),
          });
          const rng = seededPrng(seed);
          const created = createBattle(init, content, rng);
          expect(created.diagnostics).toEqual([]);
          assertBattleStateInvariants(created.state);
          const result = resolveTurn(
            created.state,
            {
              player: { type: 'move', moveId },
              opponent: { type: 'none' },
            },
            content,
            rng,
          );
          expect(result.diagnostics).toEqual([]);
          assertBattleStateInvariants(result.state);
        },
      ),
      { seed: 20261227, numRuns: 25 },
    );
  });
});

afterAll(cleanupTempDirs);

async function pickDamagingMoves(
  contentSession: ContentSession,
  formKey: string,
): Promise<string[]> {
  const learnset = await contentSession.getFormLearnset(formKey);
  const candidates = learnset.entries
    .filter(
      (entry) =>
        typeof entry.methods['level-up'] === 'number' &&
        entry.methods['level-up'] <= 50,
    )
    .sort((left, right) => {
      const leftLevel = Number(left.methods['level-up']);
      const rightLevel = Number(right.methods['level-up']);
      return leftLevel - rightLevel || left.moveId.localeCompare(right.moveId);
    });
  const picked: string[] = [];
  for (const entry of candidates) {
    const move = await contentSession.getMove(entry.moveId);
    if (move.category === 'status') continue;
    if (move.effect.kind === 'bespoke') continue;
    picked.push(move.id);
    if (picked.length === 2) break;
  }
  return picked;
}

async function loadBattleContent(ids: {
  playerSpeciesId: string;
  opponentSpeciesId: string;
  playerMoves: readonly string[];
  opponentMoves: readonly string[];
}): Promise<BattleContent> {
  const species: SpeciesRecord[] = [];
  const forms: FormRuntimeRecord[] = [];
  const abilityIds = new Set<string>();
  for (const speciesId of [ids.playerSpeciesId, ids.opponentSpeciesId]) {
    const record = await session.getSpecies(speciesId);
    species.push(record);
    for (const formKey of record.formKeys) {
      const form = await session.getForm(formKey);
      forms.push(form);
      for (const slot of form.abilitySlots) abilityIds.add(slot.abilityId);
    }
  }
  const abilities: AbilityRecord[] = [];
  for (const abilityId of [...abilityIds].sort()) {
    abilities.push(await session.getAbility(abilityId));
  }
  const moves: MoveRecord[] = [];
  for (const moveId of [
    ...new Set([...ids.playerMoves, ...ids.opponentMoves]),
  ]) {
    moves.push(await session.getMove(moveId));
  }
  const natures: Nature[] = [...(await session.listNatures())];
  return {
    rules: await session.getBattleRules(),
    typeChart: await session.getTypeChart(),
    natures: Object.fromEntries(
      natures.map((nature) => [nature.id, nature]),
    ),
    moves: Object.fromEntries(moves.map((move) => [move.id, move])),
    abilities: Object.fromEntries(
      abilities.map((ability) => [ability.id, ability]),
    ),
    items: {},
    species: Object.fromEntries(
      species.map((record) => [record.id, record]),
    ),
    forms: Object.fromEntries(forms.map((form) => [form.key, form])),
    handlers: createBattleHandlerRegistry([]),
  };
}

describe('battle content through the content loader', () => {
  it('builds a battle from loader-resolved content and resolves a real turn', async () => {
    const playerMoves = await pickDamagingMoves(session, 'charjabug');
    const opponentMoves = await pickDamagingMoves(session, 'stonjourner');
    expect(playerMoves.length).toBeGreaterThan(0);
    expect(opponentMoves.length).toBeGreaterThan(0);

    const content = await loadBattleContent({
      playerSpeciesId: 'charjabug',
      opponentSpeciesId: 'stonjourner',
      playerMoves,
      opponentMoves,
    });
    expect(await session.getBattleRules()).toMatchObject({
      generation: 9,
      format: 'singles',
      levelCap: 100,
      stats: { ivs: 31, evs: 0 },
      expShare: { alwaysOn: true },
      obedienceCap: null,
    });
    const form = content.forms['charjabug']!;
    const ability = form.abilitySlots[0]!.abilityId;
    const init: BattleInit = makeBattleInit({
      player: makeSide([
        makeCombatant({
          instanceId: 'player-1',
          speciesId: 'charjabug',
          level: 50,
          abilityId: ability,
          natureId: 'hardy',
          moves: playerMoves.map((moveId) => ({ moveId })),
        }),
      ]),
      opponent: makeSide([
        makeCombatant({
          instanceId: 'opponent-1',
          speciesId: 'stonjourner',
          level: 50,
          abilityId: 'power-spot',
          natureId: 'hardy',
          moves: opponentMoves.map((moveId) => ({ moveId })),
        }),
      ]),
    });

    const rng = seededPrng(2026);
    const started = createBattle(init, content, rng);
    expect(started.diagnostics).toEqual([]);
    expect(started.events[0]).toMatchObject({
      kind: 'wild-appeared',
      speciesName: 'Stonjourner',
    });
    expect(started.state.player.party[0]!.speciesId).toBe('charjabug');
    expect(started.state.player.party[0]!.types).toEqual(form.types);
    expect(started.state.opponent.party[0]!.speciesId).toBe('stonjourner');
    expect(started.state.opponent.party[0]!.abilityId).toBe('power-spot');

    const turn = resolveTurn(
      started.state,
      {
        player: { type: 'move', moveId: playerMoves[0]! },
        opponent: { type: 'move', moveId: opponentMoves[0]! },
      },
      content,
      rng,
    );
    expect(turn.diagnostics).toEqual([]);
    expect(turn.events.some((event) => event.kind === 'damage')).toBe(true);
    expect(
      turn.events.some(
        (event) =>
          event.kind === 'move-used' &&
          event.message.includes('used'),
      ),
    ).toBe(true);
    expect(turn.state.turn).toBe(1);
  });
});
