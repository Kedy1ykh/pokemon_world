export type {
  AudioBackend,
  AudioHandle,
  AudioPlayOptions,
} from './backend';
export {
  createAudioService,
  type AudioAssetLookup,
  type CreateAudioServiceOptions,
} from './service';
export {
  bindAudioVisibility,
  type AudioVisibilitySource,
} from './lifecycle';
