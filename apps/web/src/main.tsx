import { createRoot } from 'react-dom/client';
import {
  App,
  UI_STRINGS,
  createBrowserClock,
  createBrowserIdGenerator,
  createBrowserRandomSource,
  createIdbSaveService,
  downloadTextFile,
} from '@pokeworld/adapters/browser';
import {
  createAppController,
  loadSaveContentFacts,
  loadStarterCatalog,
  loadWorldCatalog,
} from '@pokeworld/application';
import { validateSaveSnapshot } from '@pokeworld/core';
import { installShellAudio, loadShellContent } from './audio-shell';
import './styles.css';

const rootElement = document.getElementById('app');
if (rootElement === null) throw new Error('The app root element is missing.');
const root = createRoot(rootElement);
root.render(<p className="pw-loading">{UI_STRINGS.loading}</p>);

void (async () => {
  // The #70 audio shell unlocks on the first gesture and owns title music.
  installShellAudio();
  const contentBase = new URL('content/', document.baseURI);
  const session = await loadShellContent();
  const [facts, catalog, world] = await Promise.all([
    loadSaveContentFacts(session),
    loadStarterCatalog(session, {
      resolveAssetUrl: (file) => new URL(`assets/${file}`, contentBase).href,
    }),
    loadWorldCatalog(session),
  ]);
  const save = createIdbSaveService({
    validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
  });
  const controller = createAppController({
    save,
    catalog,
    facts,
    clock: createBrowserClock(),
    random: createBrowserRandomSource(),
    ids: createBrowserIdGenerator(),
    download: downloadTextFile,
    world,
  });
  root.render(
    <App
      store={controller.store}
      dispatch={controller.dispatch}
      catalog={catalog}
      world={world}
    />,
  );
})().catch((error: unknown) => {
  console.error(error);
  root.render(
    <main className="pw-boot-error" role="alert">
      <h1>{UI_STRINGS.appName}</h1>
      <p>{UI_STRINGS.bootFailed}</p>
    </main>,
  );
});
