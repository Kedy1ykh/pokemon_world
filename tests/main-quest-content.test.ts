import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  LEAGUE_FAMILY_ID,
  QUEST_FAMILY_IDS,
  castEntrySchema,
  dialogueScriptSchema,
  flagDeclarationSchema,
  interactionSchema,
  journalDiscoverySchema,
  leagueRecordSchema,
  objectVisibleWithFlags,
  type DialogueScript,
  type FlagDeclaration,
  type Interaction,
  type Quest,
} from '@pokeworld/core';
import {
  loadQuestCatalog,
  loadWorldCatalog,
  type QuestCatalog,
  type WorldCatalog,
} from '@pokeworld/application';
import { runProductionValidation } from '@pokeworld/content-pipeline';
import {
  cleanupTempDirs,
  copyProductionContent,
  editJson,
  expectIssue,
  productionContentPath,
  runCli,
} from './support/content-fixtures';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';

afterAll(cleanupTempDirs);

const MAIN_QUEST_ID = 'main.unfinished-bargain';
const FIELD_LEAD_ID = 'concord-field-lead';
const FIELD_LEAD_WIN_FLAG = `world.field-lead.${FIELD_LEAD_ID}.won`;
const RENEWED_BARGAIN_FLAG = 'main.unfinished-bargain.renewed-bargain';
const BEAT_IDS = [
  'the-cracked-road',
  'the-charter',
  'the-terms-in-the-land',
  'the-reckoning',
  'the-renewed-bargain',
  'epilogue',
] as const;
const CHAPTER_TITLES = [
  'The Cracked Road',
  'The Charter',
  'The Terms in the Land',
  'The Reckoning',
  'The Renewed Bargain',
  'The Epilogue',
] as const;
const ROUTE_FLAGS = [
  'world.mirewood.drowned-bell-route-read',
  'world.cinderworks.works-tunnels-route-read',
  'world.wayfarer.written-stair-script-read',
] as const;

let content: ProductionSaveContent;
let quests: QuestCatalog;
let world: WorldCatalog;

beforeAll(async () => {
  content = await loadProductionSaveContent();
  [quests, world] = await Promise.all([
    loadQuestCatalog(content.session),
    loadWorldCatalog(content.session),
  ]);
}, 240000);

function mainQuest(): Quest {
  const quest = quests.quests[MAIN_QUEST_ID];
  if (quest === undefined) throw new Error('The main quest is missing.');
  return quest;
}

async function script(id: string): Promise<DialogueScript> {
  return content.session.getRecord(
    QUEST_FAMILY_IDS.dialogue,
    id,
    dialogueScriptSchema,
  );
}

async function interaction(id: string): Promise<Interaction> {
  return content.session.getRecord(
    QUEST_FAMILY_IDS.interactions,
    id,
    interactionSchema,
  );
}

async function flag(id: string): Promise<FlagDeclaration> {
  return content.session.getRecord(
    QUEST_FAMILY_IDS.flags,
    id,
    flagDeclarationSchema,
  );
}

function questsDirFor(contentDir: string): string {
  return path.join(path.dirname(contentDir), 'quests');
}

describe('main quest content', () => {
  it('authors the single main quest with five chapters, an epilogue, and the Renewed Bargain mark', async () => {
    const report = await runProductionValidation(productionContentPath);
    expect(report.ok).toBe(true);
    expect(report.counts.quests).toBe(100);

    const mainQuests = Object.values(quests.quests).filter(
      (quest) => quest.kind === 'main',
    );
    expect(mainQuests.map((quest) => quest.id)).toEqual([MAIN_QUEST_ID]);
    const quest = mainQuest();
    expect(quest).toMatchObject({
      id: MAIN_QUEST_ID,
      kind: 'main',
      title: 'The Unfinished Bargain',
      journal: {
        lead: expect.any(String),
      },
    });
    expect(quest.leads).toEqual([
      {
        id: 'cracked-hearthmark',
        kind: 'environmental',
        source: { interactionId: 'starter-town-hearthmark' },
      },
    ]);
    expect(quest.handlerId).toBeUndefined();
    expect(quest.beats.map((beat) => beat.id)).toEqual([...BEAT_IDS]);
    expect(quest.beats.map((beat) => beat.title)).toEqual([...CHAPTER_TITLES]);
    expect(quest.beats.map((beat) => beat.role)).toEqual([
      'chapter',
      'chapter',
      'chapter',
      'chapter',
      'chapter',
      'epilogue',
    ]);
    for (const beat of quest.beats) {
      expect(beat.objectives.length, beat.id).toBeGreaterThanOrEqual(1);
      expect(beat.objectives.length, beat.id).toBeLessThanOrEqual(3);
      expect(beat.handlerId, beat.id).toBeUndefined();
    }
    for (const beat of quest.beats.slice(0, 5)) {
      expect(beat.journalLead, beat.id).toEqual(expect.any(String));
    }
    expect(quest.beats[5]?.journalLead).toEqual(expect.any(String));

    const objectives = Object.fromEntries(
      quest.beats.flatMap((beat) =>
        beat.objectives.map((objective) => [objective.id, objective]),
      ),
    );
    expect(objectives['inspect-hearthmark']?.doneWhen).toEqual({
      flag: 'world.main.hearthmark-inspected',
    });
    expect(objectives['read-charter']?.doneWhen).toEqual({
      flag: 'world.main.charter-read',
    });
    expect(objectives['read-drowned-bell']?.doneWhen).toEqual({
      flag: ROUTE_FLAGS[0],
    });
    expect(objectives['read-works-tunnels']?.doneWhen).toEqual({
      flag: ROUTE_FLAGS[1],
    });
    expect(objectives['read-written-stair']?.doneWhen).toEqual({
      flag: ROUTE_FLAGS[2],
    });
    expect(objectives['defeat-field-lead']?.doneWhen).toEqual({
      flag: FIELD_LEAD_WIN_FLAG,
    });
    expect(objectives['renew-bargain']?.doneWhen).toEqual({
      flag: 'world.main.renewal',
    });
    expect(objectives['see-the-land-settle']?.doneWhen).toEqual({
      flag: 'main.unfinished-bargain.restored',
    });

    // The epilogue closes the quest with the mark, the recovery flag, and the
    // permanent journal entry.
    const closes = quest.beats[5]?.effects ?? [];
    expect(closes).toContainEqual({
      setCompletionMark: 'renewed-bargain',
    });
    expect(closes).toContainEqual({ setFlag: RENEWED_BARGAIN_FLAG });
    expect(closes).toContainEqual({ recordDiscovery: 'renewed-bargain' });
    const discovery = await content.session.getRecord(
      QUEST_FAMILY_IDS.discoveries,
      'renewed-bargain',
      journalDiscoverySchema,
    );
    expect(discovery).toMatchObject({
      id: 'renewed-bargain',
      title: 'The Renewed Bargain',
    });
    expect(discovery.prose.length).toBeGreaterThan(120);

    // Main-quest effects stay inside the accepted main allowlist; the only
    // mark is the closing Renewed Bargain, and nothing stages a Legendary or
    // a second required battle.
    const effects = [
      ...(quest.rewards ?? []),
      ...quest.beats.flatMap((beat) => beat.effects ?? []),
    ];
    for (const effect of effects) {
      expect(
        'setFlag' in effect ||
          'recordDiscovery' in effect ||
          'setCompletionMark' in effect,
      ).toBe(true);
    }
    expect(JSON.stringify(quest)).not.toContain('acquireUnique');
    expect(JSON.stringify(quest)).not.toContain('uniqueEncounter');
    expect(JSON.stringify(quest)).not.toContain('badge');
    expect(JSON.stringify(quest)).not.toContain('world.league.');
    expect(JSON.stringify(quest)).not.toContain('legendary.');
    expect(JSON.stringify(quest)).not.toContain('mythical.');
    const progression = JSON.stringify(
      quest.beats.map((beat) => ({
        objectives: beat.objectives.map((objective) => objective.doneWhen),
        completeWhen: beat.completeWhen,
      })),
    );
    for (const forbidden of [
      'badge',
      'completionMark',
      'uniqueSlot',
      'questStatus',
      'world.league.',
    ]) {
      expect(progression).not.toContain(forbidden);
    }
  });

  it('wires the Hearthmark opening, charter ledger, route stones, and field-lead site', async () => {
    const hearthmark = await interaction('starter-town-hearthmark');
    expect(hearthmark).toEqual({
      id: 'starter-town-hearthmark',
      target: {
        kind: 'object',
        objectId: 'cracked-hearthmark',
        site: { zoneId: 'hearthplain', subAreaId: 'starter-town' },
      },
      event: 'enter',
      scriptId: 'hearthmark-examine-script',
      effects: [
        { discoverQuest: MAIN_QUEST_ID },
        { setFlag: 'world.main.hearthmark-inspected' },
      ],
    });

    const charter = await interaction('charter-ledger');
    expect(charter).toEqual({
      id: 'charter-ledger',
      target: {
        kind: 'object',
        objectId: 'charter-ledger',
        site: { zoneId: 'harborline', subAreaId: 'academy-library' },
      },
      event: 'interact',
      scriptId: 'charter-ledger-script',
      effects: [{ setFlag: 'world.main.charter-read' }],
    });
    const academy = await world.loadMap('academy-library');
    expect(academy.objects).toContainEqual(
      expect.objectContaining({
        kind: 'prop',
        id: 'charter-ledger',
        interactionId: 'charter-ledger',
      }),
    );
    const charterScript = await script('charter-ledger-script');
    expect(charterScript.variants[0]?.budgetFor).toEqual([
      { questId: MAIN_QUEST_ID, beatId: 'the-charter' },
    ]);

    for (const [index, flagId] of ROUTE_FLAGS.entries()) {
      const stoneIds = [
        'drowned-bell-route-stone',
        'works-tunnels-route-stone',
        'written-stair-route-stone',
      ] as const;
      const stone = await interaction(stoneIds[index]!);
      expect(stone, stoneIds[index]).toMatchObject({
        event: 'enter',
        scriptId: `${stoneIds[index]}-script`,
        effects: [{ setFlag: flagId }],
      });
    }

    const fieldLeadInteraction = await interaction('field-lead-battle');
    expect(fieldLeadInteraction).toEqual({
      id: 'field-lead-battle',
      target: { kind: 'npc', castId: FIELD_LEAD_ID },
      event: 'interact',
      handlerId: 'world.field-lead',
      scriptId: 'concord-field-lead-script',
    });
    const steamheart = await world.loadMap('steamheart');
    expect(steamheart.objects).toContainEqual(
      expect.objectContaining({
        kind: 'npc',
        id: FIELD_LEAD_ID,
        interactionId: 'field-lead-battle',
        visibleWhenFlag: 'main.unfinished-bargain.reckoning-open',
      }),
    );
    const fieldLead = await content.session.getRecord(
      LEAGUE_FAMILY_ID,
      FIELD_LEAD_ID,
      leagueRecordSchema,
    );
    expect(fieldLead).toMatchObject({
      category: 'field-lead',
      castId: FIELD_LEAD_ID,
      trainerName: 'The Concord field lead',
      zoneId: 'cinderworks',
      subAreaId: 'steamheart',
      objectId: FIELD_LEAD_ID,
      winFlag: FIELD_LEAD_WIN_FLAG,
      ai: { tier: 'boss' },
    });
    expect(fieldLead.leagueOrder).toBeUndefined();
    expect(fieldLead.roster).toHaveLength(6);
    expect(fieldLead.roster[5]?.speciesId).toBe('copperajah');
    expect(fieldLead.roster[5]?.level).toBe(48);

    for (const id of ['world.main.hearthmark-inspected', 'world.main.charter-read', 'world.main.renewal']) {
      expect(await flag(id), id).toEqual({
        id,
        owner: 'world',
        initial: false,
      });
    }
    const winFlag = await flag(FIELD_LEAD_WIN_FLAG);
    expect(winFlag).toEqual({
      id: FIELD_LEAD_WIN_FLAG,
      owner: 'world',
      initial: false,
    });
    expect(winFlag.refreshOnRest).toBeUndefined();
    for (const id of [
      'main.unfinished-bargain.cracked-road-opened',
      'main.unfinished-bargain.reckoning-open',
      'main.unfinished-bargain.restored',
      RENEWED_BARGAIN_FLAG,
    ]) {
      expect(await flag(id), id).toEqual({
        id,
        owner: MAIN_QUEST_ID,
        initial: false,
      });
    }

    for (const id of ['director', FIELD_LEAD_ID]) {
      const cast = await content.session.getRecord(
        QUEST_FAMILY_IDS.cast,
        id,
        castEntrySchema,
      );
      expect(cast, id).toMatchObject({ id, kind: 'core' });
    }
    expect(
      (await content.session.listRecordIds(QUEST_FAMILY_IDS.cast)).length,
    ).toBe(106);
  });

  it('authors optional epilogue conversations and additive world-state recovery', async () => {
    // The Archivist records the renewed bargain after the handoff, but the
    // conversation is never a main-quest objective.
    const archivist = await script('starter-handoff');
    const renewed = archivist.variants.find(
      (variant) => variant.id === 'renewed-bargain',
    );
    expect(renewed?.condition).toEqual({
      all: [
        { flag: 'world.handoff-complete' },
        { flag: RENEWED_BARGAIN_FLAG },
      ],
    });
    expect(
      renewed?.statements.some(
        (statement) =>
          statement.kind === 'line' &&
          statement.speakerId === 'archivist',
      ),
    ).toBe(true);

    const hearthmarkScript = await script('hearthmark-examine-script');
    const hearthmarkDefault =
      hearthmarkScript.variants[hearthmarkScript.variants.length - 1];
    expect(hearthmarkDefault?.condition).toBeUndefined();
    const renewalPrompt = hearthmarkScript.variants.find(
      (variant) => variant.id === 'the-renewed-bargain',
    );
    expect(renewalPrompt?.condition).toEqual({
      all: [
        {
          questStatus: MAIN_QUEST_ID,
          status: 'active',
          beatId: 'the-renewed-bargain',
        },
        { not: { flag: 'world.main.renewal' } },
      ],
    });
    expect(JSON.stringify(renewalPrompt)).toContain('world.main.renewal');
    expect(
      hearthmarkScript.variants.find(
        (variant) => variant.id === 'renewed-bargain',
      )?.condition,
    ).toEqual({ flag: RENEWED_BARGAIN_FLAG });

    const fieldLeadScript = await script('concord-field-lead-script');
    expect(
      fieldLeadScript.variants.find(
        (variant) => variant.id === 'after-win',
      )?.condition,
    ).toEqual({ flag: FIELD_LEAD_WIN_FLAG });
    expect(
      fieldLeadScript.variants[fieldLeadScript.variants.length - 1]?.condition,
    ).toBeUndefined();

    // Recovery is additive: props appear with the renewal flag and no object
    // or transition is hidden or removed by the main quest.
    const starterTown = await world.loadMap('starter-town');
    const flowers = starterTown.objects.find(
      (object) => object.id === 'hearthmark-renewal-flowers',
    );
    const planter = starterTown.objects.find(
      (object) => object.id === 'hearthmark-renewal-planter',
    );
    for (const object of [flowers, planter]) {
      expect(object).toMatchObject({
        kind: 'prop',
        visibleWhenFlag: RENEWED_BARGAIN_FLAG,
      });
      expect(objectVisibleWithFlags(object!, new Set())).toBe(false);
      expect(
        objectVisibleWithFlags(object!, new Set([RENEWED_BARGAIN_FLAG])),
      ).toBe(true);
    }
    const steamheart = await world.loadMap('steamheart');
    const steamheartPlanter = steamheart.objects.find(
      (object) => object.id === 'steamheart-renewal-planter',
    );
    expect(steamheartPlanter).toMatchObject({
      kind: 'prop',
      visibleWhenFlag: RENEWED_BARGAIN_FLAG,
    });
    for (const map of [starterTown, steamheart]) {
      for (const object of map.objects) {
        const hidden =
          'hiddenWhenFlag' in object ? object.hiddenWhenFlag : undefined;
        const visible =
          'visibleWhenFlag' in object ? object.visibleWhenFlag : undefined;
        expect(hidden ?? '', object.id).not.toMatch(
          /^(main\.unfinished-bargain\.|world\.main\.|world\.field-lead\.)/,
        );
        if (object.kind === 'transition') {
          expect(visible ?? '', object.id).not.toMatch(
            /^(main\.unfinished-bargain\.|world\.main\.|world\.field-lead\.)/,
          );
        }
      }
    }
    // The field lead appears for the Reckoning only; the world keeps its
    // supporting cast and every earlier quest.
    const fieldLeadNpc = steamheart.objects.find(
      (object) => object.id === FIELD_LEAD_ID,
    );
    expect(fieldLeadNpc).toMatchObject({
      kind: 'npc',
      visibleWhenFlag: 'main.unfinished-bargain.reckoning-open',
    });
    expect(
      objectVisibleWithFlags(fieldLeadNpc!, new Set()),
    ).toBe(false);
    expect(
      objectVisibleWithFlags(
        fieldLeadNpc!,
        new Set(['main.unfinished-bargain.reckoning-open']),
      ),
    ).toBe(true);
    expect(
      Object.values(quests.quests).filter(
        (quest) => quest.kind === 'side',
      ).length,
    ).toBe(31);
    expect(
      Object.values(quests.quests).filter(
        (quest) => quest.kind === 'legendary-mythical',
      ).length,
    ).toBe(68);
    expect(quests.quests['side.orchard-second-harvest']).toBeDefined();
    expect(quests.quests['mythical.diancie']).toBeDefined();
  });
});

describe('main quest validation', () => {
  it('rejects a main quest without its closing mark, with a badge gate, or reading another quest', () => {
    {
      const contentDir = copyProductionContent();
      editJson(
        path.join(questsDirFor(contentDir), 'quests/main.unfinished-bargain.json'),
        (quest) => {
          quest.beats[5].effects = quest.beats[5].effects.filter(
            (effect: any) => effect.setCompletionMark === undefined,
          );
        },
      );
      const result = runCli('validate', ['--content-dir', contentDir]);
      expect(result.status).toBe(1);
      expectIssue(
        JSON.parse(result.stdout),
        'QST-MAIN',
        'quests/main.unfinished-bargain.json.beats[5].effects',
      );
    }
    {
      const contentDir = copyProductionContent();
      editJson(
        path.join(questsDirFor(contentDir), 'quests/main.unfinished-bargain.json'),
        (quest) => {
          const objective = quest.beats[0].objectives[0];
          objective.doneWhen = {
            all: [objective.doneWhen, { badgeAtLeast: 1 }],
          };
        },
      );
      const result = runCli('validate', ['--content-dir', contentDir]);
      expect(result.status).toBe(1);
      const report = JSON.parse(result.stdout);
      expectIssue(
        report,
        'QST-MAIN',
        expect.stringContaining(
          'main.unfinished-bargain.json.beats[0].objectives[0].doneWhen',
        ),
      );
      expectIssue(
        report,
        'QST-GATE',
        expect.stringContaining(
          'main.unfinished-bargain.json.beats[0].objectives[0].doneWhen',
        ),
      );
    }
    {
      const contentDir = copyProductionContent();
      editJson(
        path.join(questsDirFor(contentDir), 'quests/main.unfinished-bargain.json'),
        (quest) => {
          const objective = quest.beats[0].objectives[0];
          objective.doneWhen = {
            all: [
              objective.doneWhen,
              { flag: 'side.orchard-second-harvest.crates-recovered' },
            ],
          };
        },
      );
      const result = runCli('validate', ['--content-dir', contentDir]);
      expect(result.status).toBe(1);
      const report = JSON.parse(result.stdout);
      expectIssue(
        report,
        'QST-MAIN',
        expect.stringContaining(
          'main.unfinished-bargain.json.beats[0].objectives[0].doneWhen',
        ),
      );
      expectIssue(
        report,
        'QST-GATE',
        expect.stringContaining(
          'main.unfinished-bargain.json.beats[0].objectives[0].doneWhen',
        ),
      );
    }
  });

  it('rejects a Legendary staging, a fourth objective, and a broken beat count', () => {
    {
      const contentDir = copyProductionContent();
      editJson(
        path.join(questsDirFor(contentDir), 'quests/main.unfinished-bargain.json'),
        (quest) => {
          quest.beats[0].effects.push({
            acquireUnique: { speciesId: 'mew' },
          });
        },
      );
      const result = runCli('validate', ['--content-dir', contentDir]);
      expect(result.status).toBe(1);
      expectIssue(
        JSON.parse(result.stdout),
        'QST-MAIN',
        expect.stringContaining('quests/main.unfinished-bargain.json.beats[0].effects'),
      );
    }
    {
      const contentDir = copyProductionContent();
      editJson(
        path.join(questsDirFor(contentDir), 'quests/main.unfinished-bargain.json'),
        (quest) => {
          quest.beats[0].objectives.push(
            {
              id: 'extra-objective-2',
              text: 'One objective too many',
              doneWhen: { flag: 'world.main.charter-read' },
            },
            {
              id: 'extra-objective-3',
              text: 'Another objective too many',
              doneWhen: { flag: 'world.main.charter-read' },
            },
            {
              id: 'extra-objective-4',
              text: 'A fourth objective too many',
              doneWhen: { flag: 'world.main.charter-read' },
            },
          );
        },
      );
      const result = runCli('validate', ['--content-dir', contentDir]);
      expect(result.status).toBe(1);
      expectIssue(
        JSON.parse(result.stdout),
        'QST-BEAT',
        'quests/main.unfinished-bargain.json.beats[0].objectives',
      );
    }
    {
      const contentDir = copyProductionContent();
      editJson(
        path.join(questsDirFor(contentDir), 'quests/main.unfinished-bargain.json'),
        (quest) => {
          quest.beats.splice(0, 1);
        },
      );
      const result = runCli('validate', ['--content-dir', contentDir]);
      expect(result.status).toBe(1);
      expectIssue(
        JSON.parse(result.stdout),
        'QST-MAIN',
        'quests/main.unfinished-bargain.json.beats',
      );
    }
  });

  it('requires the field-lead win flag and its handler binding', () => {
    {
      const contentDir = copyProductionContent();
      editJson(
        path.join(questsDirFor(contentDir), 'flags.json'),
        (flags: any) => {
          flags.flags = flags.flags.filter(
            (entry: any) => entry.id !== FIELD_LEAD_WIN_FLAG,
          );
        },
      );
      const result = runCli('validate', ['--content-dir', contentDir]);
      expect(result.status).toBe(1);
      const report = JSON.parse(result.stdout);
      expectIssue(
        report,
        'QST-FLAG',
        'quests/main.unfinished-bargain.json.beats[3].objectives[0].doneWhen.flag',
      );
      expectIssue(
        report,
        'LEAGUE-WIN-FLAG',
        expect.stringContaining('design/league.json'),
      );
    }
    {
      const contentDir = copyProductionContent();
      editJson(
        path.join(questsDirFor(contentDir), 'interactions/field-lead-battle.json'),
        (record: any) => {
          delete record.handlerId;
        },
      );
      const result = runCli('validate', ['--content-dir', contentDir]);
      expect(result.status).toBe(1);
      const report = JSON.parse(result.stdout);
      expectIssue(
        report,
        'QST-REACH',
        'quests/main.unfinished-bargain.json.beats[3]',
      );
      expectIssue(
        report,
        'LEAGUE-BINDING',
        expect.stringContaining('design/league.json'),
      );
    }
  });
});
