import { CONTENT_FORMAT_VERSION } from '@pokeworld/core';
import { installShellAudio } from './audio-shell';

document.documentElement.dataset.contentFormatVersion = String(CONTENT_FORMAT_VERSION);
installShellAudio();
