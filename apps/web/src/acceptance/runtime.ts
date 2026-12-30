import {
  ACCEPTANCE_PILOT_GLOBAL,
  ACCEPTANCE_BRIDGE_GLOBAL,
  bootstrapAccessFromWorld,
  createAcceptanceBridge,
  createAcceptancePilotDriver,
  createAcceptanceRecordingSaveService,
  createAcceptanceSavePort,
  createDeterministicIdGenerator,
  createSeededRandomSource,
  validateAcceptanceManifest,
  type AcceptancePilotWriteRecord,
  type AcceptanceSaveFaultController,
} from '@pokeworld/application/acceptance';
import {
  CONTENT_FORMAT_VERSION,
  QUEST_FAMILY_IDS,
  SAVE_SCHEMA_VERSION,
  interactionSchema,
  type Interaction,
  type RuntimeMapRecord,
  type ZoneAppearanceRecord,
} from '@pokeworld/core';
import manifestInput from 'virtual:pokeworld-acceptance-manifest';
import type {
  AcceptanceInstallOptions,
  AcceptanceRuntimeHandle,
} from './contract';

declare const __POKEWORLD_ACCEPTANCE_BUILD__: boolean;

/**
 * Acceptance build only. The production Vite build aliases this module to
 * `runtime-disabled.ts`, so the bridge, deterministic seed plumbing, and
 * fault-injecting save port are compiled only into the acceptance build.
 */
export function createAcceptanceRuntime(
  contentVersion: string,
): AcceptanceRuntimeHandle | null {
  if (!__POKEWORLD_ACCEPTANCE_BUILD__) {
    throw new Error(
      'The acceptance runtime requires the acceptance build mode.',
    );
  }
  const validation = validateAcceptanceManifest(manifestInput, {
    contentVersion,
    contentFormatVersion: CONTENT_FORMAT_VERSION,
    saveSchemaVersion: SAVE_SCHEMA_VERSION,
    requirePlanHash: true,
  });
  if (validation.manifest === null || validation.issues.length > 0) {
    const details = validation.issues
      .map((issue) => `${issue.code} ${issue.location}: ${issue.message}`)
      .join('; ');
    throw new Error(
      `The checked-in acceptance manifest does not match this build: ${details}`,
    );
  }
  const manifest = validation.manifest;
  const random = createSeededRandomSource(manifest.seeds.bootstrap);
  const ids = createDeterministicIdGenerator(manifest.seeds.bootstrap);
  let savePort: AcceptanceSaveFaultController | null = null;
  let writeSequence = 0;
  const writeLog = {
    writes: [] as AcceptancePilotWriteRecord[],
    nextSequence: () => {
      writeSequence += 1;
      return writeSequence;
    },
  };

  return {
    random,
    ids,
    wrapSave: (base) => {
      savePort = createAcceptanceSavePort(
        createAcceptanceRecordingSaveService(base, writeLog),
      );
      return savePort.service;
    },
    install: async (options: AcceptanceInstallOptions) => {
      if (savePort === null) {
        throw new Error(
          'The acceptance save port must wrap the save service before install.',
        );
      }
      const bridge = createAcceptanceBridge({
        manifest,
        controller: options.controller,
        savePort,
        game: options.game,
        access: bootstrapAccessFromWorld(options.world),
        random,
        ids,
        clock: options.clock,
      });
      Object.defineProperty(globalThis, ACCEPTANCE_BRIDGE_GLOBAL, {
        value: bridge,
        configurable: true,
        enumerable: false,
        writable: false,
      });
      const maps: Record<string, RuntimeMapRecord> = {};
      for (const mapId of [...options.session.listMapIds()].sort()) {
        maps[mapId] = await options.session.getMap(mapId);
      }
      const interactionIds = [
        ...options.session.listRecordIds(QUEST_FAMILY_IDS.interactions),
      ].sort();
      const interactions: Interaction[] = await Promise.all(
        interactionIds.map((id) =>
          options.session.getRecord(
            QUEST_FAMILY_IDS.interactions,
            id,
            interactionSchema,
          ),
        ),
      );
      const appearances: ZoneAppearanceRecord[] = [
        ...(await options.session.listZoneAppearances()),
      ];
      const pilot = createAcceptancePilotDriver({
        bridge,
        content: {
          session: options.session,
          game: options.game,
          world: options.world,
          quests: options.quests,
          facts: options.facts,
          maps,
          interactions,
          appearances,
        },
        writeLog: () => writeLog.writes,
      });
      Object.defineProperty(globalThis, ACCEPTANCE_PILOT_GLOBAL, {
        value: pilot,
        configurable: true,
        enumerable: false,
        writable: false,
      });
    },
  };
}
