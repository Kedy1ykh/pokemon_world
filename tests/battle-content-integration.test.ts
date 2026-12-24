import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DirectoryChunkSource } from '@pokeworld/adapters';
import { openContent, type ContentSession } from '@pokeworld/application';
import {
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
  makeSide,
} from './support/battle-fixtures';

let outDir = '';
let session: ContentSession;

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
