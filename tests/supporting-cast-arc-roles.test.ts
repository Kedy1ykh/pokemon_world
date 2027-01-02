import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  QUEST_FAMILY_IDS,
  castEntrySchema,
  dialogueScriptSchema,
  evaluateQuestCondition,
  flagDeclarationSchema,
  interactionSchema,
  questSchema,
  selectDialogueVariant,
} from '@pokeworld/core';
import { cleanupTempDirs, csvRecords } from './support/content-fixtures';
import {
  loadProductionSaveContent,
  type ProductionSaveContent,
} from './support/save-content';

const ARC_ROLES = [
  {
    id: 'corwin',
    name: 'Corwin',
    scriptId: 'corwin-talk-script',
    claimFlag: 'world.arc.maskwright.claim-heard',
    siteFlag: 'world.harborline.old-cemetery-route-read',
    homeMap: 'market-port',
  },
  {
    id: 'alaric',
    name: 'Alaric',
    scriptId: 'alaric-talk-script',
    claimFlag: 'world.arc.crown-wards.claim-heard',
    siteFlag: 'world.canopy.tanglefall-trail-read',
    homeMap: 'terraced-camp',
  },
  {
    id: 'edda',
    name: 'Edda',
    scriptId: 'edda-talk-script',
    claimFlag: 'world.arc.crown-wards.claim-heard',
    siteFlag: 'world.canopy.tanglefall-trail-read',
    homeMap: 'terraced-camp',
  },
] as const;

/** The accepted M3-68 maskwright-heir lead: Corwin points at the four Gen IX-B legendaries. */
const CORWIN_LEGENDARY_LEADS = [
  { discoverQuest: 'legendary.okidogi' },
  { setFlag: 'world.okidogi.heir-heard' },
  { discoverQuest: 'legendary.munkidori' },
  { setFlag: 'world.munkidori.heir-heard' },
  { discoverQuest: 'legendary.fezandipiti' },
  { setFlag: 'world.fezandipiti.heir-heard' },
  { discoverQuest: 'legendary.ogerpon' },
  { setFlag: 'world.ogerpon.heir-heard' },
] as const;

let content: ProductionSaveContent;
let session: ProductionSaveContent['session'];

beforeAll(async () => {
  content = await loadProductionSaveContent();
  session = content.session;
}, 180_000);

afterAll(cleanupTempDirs);

async function castEntries() {
  const ids = session.listRecordIds(QUEST_FAMILY_IDS.cast);
  return Promise.all(
    ids.map((id) =>
      session.getRecord(QUEST_FAMILY_IDS.cast, id, castEntrySchema),
    ),
  );
}

async function questRecords() {
  const ids = session.listRecordIds(QUEST_FAMILY_IDS.quests);
  return Promise.all(
    ids.map((id) =>
      session.getRecord(QUEST_FAMILY_IDS.quests, id, questSchema),
    ),
  );
}

describe('M3-42 supporting cast arc roles', () => {
  it('registers only the three accepted arc roles and places them at their home sites', async () => {
    const supportRows = csvRecords('18-supporting-cast.csv');
    const acceptedSupporting = new Set(
      supportRows.map((row) => row.cast_id ?? ''),
    );
    const acceptedArcRoles = supportRows
      .filter((row) => row.kind === 'arc_role')
      .map((row) => row.cast_id)
      .sort();
    expect(acceptedArcRoles).toEqual(['alaric', 'corwin', 'edda']);

    const entries = await castEntries();
    for (const role of ARC_ROLES) {
      expect(
        await session.getRecord(
          QUEST_FAMILY_IDS.cast,
          role.id,
          castEntrySchema,
        ),
      ).toMatchObject({
        id: role.id,
        name: role.name,
        kind: 'supporting',
        supportingRole: 'arc-role',
        scriptId: role.scriptId,
      });
    }

    // No supporting entry is added outside the accepted 30-name roster, and
    // the arc roles are exactly the three accepted ones.
    for (const entry of entries.filter((candidate) => candidate.kind === 'supporting')) {
      expect(
        acceptedSupporting.has(entry.id),
        `${entry.id} is not in the accepted supporting roster`,
      ).toBe(true);
    }
    expect(
      entries
        .filter((entry) => entry.supportingRole === 'arc-role')
        .map((entry) => entry.id)
        .sort(),
    ).toEqual(acceptedArcRoles);

    // The accepted arc-role state keys are the four dialogue states each.
    for (const role of ARC_ROLES) {
      const row = supportRows.find((candidate) => candidate.cast_id === role.id);
      expect(row, role.id).toMatchObject({
        kind: 'arc_role',
        dialogue_states: '4',
        state_keys: 'base;arc-early;arc-late;arc-done',
      });
    }

    // Each arc role is a placed NPC at the accepted home site.
    for (const role of ARC_ROLES) {
      const map = await session.getMap(role.homeMap);
      const npc = map.objects.find(
        (object) => object.kind === 'npc' && object.id === role.id,
      );
      expect(npc, `${role.id} on ${role.homeMap}`).toMatchObject({
        kind: 'npc',
        label: role.name,
        interactionId: `${role.id}-talk`,
      });
    }
  });

  it('keys each arc-role script to the four states and selects the right one', async () => {
    for (const role of ARC_ROLES) {
      const script = await session.getRecord(
        QUEST_FAMILY_IDS.dialogue,
        role.scriptId,
        dialogueScriptSchema,
      );
      expect(script.variants.map((variant) => variant.id).sort()).toEqual([
        'arc-done',
        'arc-early',
        'arc-late',
        'base',
      ]);
      expect(script.variants.at(-1)?.id).toBe('base');
      expect(script.variants.at(-1)?.condition).toBeUndefined();
      for (const variant of script.variants) {
        if (variant.id === 'base') continue;
        expect(variant.condition).toBeDefined();
        const text = JSON.stringify(variant.condition);
        expect(text).not.toContain('questStatus');
        expect(text).not.toContain('badgeAtLeast');
      }
      const conditions = Object.fromEntries(
        script.variants
          .filter((variant) => variant.id !== 'base')
          .map((variant) => [variant.id, variant.condition]),
      );
      expect(conditions, role.scriptId).toEqual({
        'arc-done': {
          all: [
            { flag: role.claimFlag },
            { flag: role.siteFlag },
          ],
        },
        'arc-late': {
          all: [
            { flag: role.siteFlag },
            { not: { flag: role.claimFlag } },
          ],
        },
        'arc-early': {
          all: [
            { flag: role.claimFlag },
            { not: { flag: role.siteFlag } },
          ],
        },
      });

      // All four states are reachable through the real condition evaluator.
      const select = (flags: readonly string[]) =>
        selectDialogueVariant(script, (condition) =>
          evaluateQuestCondition(condition, { flags: new Set(flags) }),
        ).variant.id;
      expect(select([]), role.id).toBe('base');
      expect(select([role.claimFlag]), role.id).toBe('arc-early');
      expect(select([role.siteFlag]), role.id).toBe('arc-late');
      expect(
        select([role.claimFlag, role.siteFlag]),
        role.id,
      ).toBe('arc-done');
    }
  });

  it('produces the accepted arc flags through the talk scripts, routes the Gen IX-B leads through Corwin, and never makes the roles side-quest givers', async () => {
    const claimFlags = [...new Set(ARC_ROLES.map((role) => role.claimFlag))];
    for (const flagId of claimFlags) {
      expect(
        await session.getRecord(
          QUEST_FAMILY_IDS.flags,
          flagId,
          flagDeclarationSchema,
        ),
      ).toMatchObject({ id: flagId, owner: 'world', initial: false });
    }
    for (const flagId of [
      ...new Set(ARC_ROLES.map((role) => role.siteFlag)),
    ]) {
      expect(
        await session.getRecord(
          QUEST_FAMILY_IDS.flags,
          flagId,
          flagDeclarationSchema,
        ),
      ).toMatchObject({ id: flagId, owner: 'world', initial: false });
    }

    for (const role of ARC_ROLES) {
      const interaction = await session.getRecord(
        QUEST_FAMILY_IDS.interactions,
        `${role.id}-talk`,
        interactionSchema,
      );
      expect(interaction).toMatchObject({
        id: `${role.id}-talk`,
        target: { kind: 'npc', castId: role.id },
        event: 'interact',
        scriptId: role.scriptId,
      });
      // M3-68's accepted maskwright-heir lead makes Corwin the source of the
      // four Gen IX-B legendary discoveries; the other arc roles carry no
      // interaction effects.
      expect(interaction.effects ?? [], role.id).toEqual(
        role.id === 'corwin' ? CORWIN_LEGENDARY_LEADS : [],
      );

      // The claim is heard through a prompt option in the base and site-only
      // states. The prompt runs after the state's lines are shown, so the
      // base state is not skipped by an interaction-level effect.
      const script = await session.getRecord(
        QUEST_FAMILY_IDS.dialogue,
        role.scriptId,
        dialogueScriptSchema,
      );
      for (const variantId of ['base', 'arc-late']) {
        const variant = script.variants.find(
          (candidate) => candidate.id === variantId,
        );
        expect(variant, `${role.scriptId} ${variantId}`).toBeDefined();
        const promptEffects = variant!.statements.flatMap((statement) =>
          statement.kind === 'prompt'
            ? statement.options.flatMap((option) => option.effects)
            : [],
        );
        expect(promptEffects, `${role.scriptId} ${variantId}`).toContainEqual({
          setFlag: role.claimFlag,
        });
      }
    }

    // No side quest is led by, or gives through, an arc role. Corwin's
    // interaction-level effects discover legendaries, not side quests.
    const sideQuests = (await questRecords()).filter(
      (quest) => quest.kind === 'side',
    );
    const arcTalkIds = new Set(ARC_ROLES.map((role) => `${role.id}-talk`));
    for (const quest of sideQuests) {
      for (const lead of quest.leads) {
        if ('interactionId' in lead.source) {
          expect(
            arcTalkIds.has(lead.source.interactionId),
            `${quest.id} lead ${lead.id}`,
          ).toBe(false);
        }
      }
    }
  });
});
