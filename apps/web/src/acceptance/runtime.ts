import {
  ACCEPTANCE_BRIDGE_GLOBAL,
  bootstrapAccessFromWorld,
  createAcceptanceBridge,
  createAcceptanceSavePort,
  createDeterministicIdGenerator,
  createSeededRandomSource,
  validateAcceptanceManifest,
  type AcceptanceSaveFaultController,
} from '@pokeworld/application/acceptance';
import {
  CONTENT_FORMAT_VERSION,
  SAVE_SCHEMA_VERSION,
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

  return {
    random,
    ids,
    wrapSave: (base) => {
      savePort = createAcceptanceSavePort(base);
      return savePort.service;
    },
    install: (options: AcceptanceInstallOptions) => {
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
    },
  };
}
