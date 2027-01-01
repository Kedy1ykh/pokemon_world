import { createRoot } from 'react-dom/client';
import {
  App,
  UI_STRINGS,
  createBrowserClock,
  createBrowserIdGenerator,
  createBrowserRandomSource,
  createIdbSaveService,
  createOfflineContentService,
  downloadTextFile,
} from '@pokeworld/adapters/browser';
import {
  FIRST_HOUR_TUTORIAL_CATALOG,
  createAppController,
  findNpcMapIndex,
  installWorldAudioDirector,
  loadBattleCatalog,
  loadBattleContent,
  loadDialogueCatalog,
  loadGameplayContent,
  loadGymCatalog,
  loadLeagueCatalog,
  loadRivalCatalog,
  loadTrainerCatalog,
  loadMenuCatalog,
  loadPokedexCatalog,
  loadQuestCatalog,
  loadSaveContentFacts,
  loadServiceCatalog,
  loadStarterCatalog,
  loadWorldCatalog,
} from '@pokeworld/application';
import { validateSaveSnapshot } from '@pokeworld/core';
import {
  installShellAudio,
  loadShellContent,
  shellAudio,
} from './audio-shell';
import { createAcceptanceRuntime } from './acceptance/runtime';
import './styles.css';

const rootElement = document.getElementById('app');
if (rootElement === null) throw new Error('The app root element is missing.');
const root = createRoot(rootElement);
root.render(<p className="pw-loading">{UI_STRINGS.loading}</p>);

void (async () => {
  // The #70 audio shell unlocks on the first gesture and owns title music;
  // the #80 menus consume the same AudioService port for the device mix.
  installShellAudio();
  const contentBase = new URL('content/', document.baseURI);
  const session = await loadShellContent();
  const [
    audio,
    facts,
    catalog,
    world,
    game,
    menu,
    pokedex,
    dialogue,
    services,
    gyms,
    rivals,
    league,
    trainers,
    quests,
    battle,
  ] =
    await Promise.all([
      shellAudio(),
      loadSaveContentFacts(session),
      loadStarterCatalog(session, {
        resolveAssetUrl: (file) => new URL(`assets/${file}`, contentBase).href,
      }),
      loadWorldCatalog(session, {
        resolveAssetUrl: (file) => new URL(`assets/${file}`, contentBase).href,
      }),
      loadGameplayContent(session),
      loadMenuCatalog(session, {
        resolveAssetUrl: (file) => new URL(`assets/${file}`, contentBase).href,
      }),
      loadPokedexCatalog(session),
      loadDialogueCatalog(session),
      loadServiceCatalog(session),
      loadGymCatalog(session),
      loadRivalCatalog(session),
      loadLeagueCatalog(session),
      loadTrainerCatalog(session),
      loadQuestCatalog(session),
      loadBattleCatalog(session, {
        resolveAssetUrl: (file) => new URL(`assets/${file}`, contentBase).href,
      }),
    ]);
  // The handoff happens wherever the content-marked handoff cast is placed.
  // The cast, script id, and destination all come from content, not a
  // slice-only code path.
  const handoffCast = await dialogue.getHandoffCast();
  const handoffMap =
    handoffCast === null
      ? null
      : await findNpcMapIndex(world, handoffCast.id);
  const handoff =
    handoffCast?.scriptId !== undefined && handoffMap !== null
      ? {
          scriptId: handoffCast.scriptId,
          location: {
            zoneId: handoffMap.zoneId,
            subAreaId: handoffMap.subAreaId,
            anchorId: handoffMap.startAnchorId,
          },
        }
      : undefined;
  // The production build resolves `./acceptance/runtime` to a no-op module;
  // only the acceptance build gets the deterministic runtime and save port.
  const acceptanceRuntime = createAcceptanceRuntime(session.contentVersion);
  const clock = createBrowserClock();
  const random = acceptanceRuntime?.random ?? createBrowserRandomSource();
  const ids = acceptanceRuntime?.ids ?? createBrowserIdGenerator();
  const baseSave = createIdbSaveService({
    validate: (snapshot) => validateSaveSnapshot(snapshot, facts),
  });
  const save = acceptanceRuntime?.wrapSave(baseSave) ?? baseSave;
  const offline = createOfflineContentService({
    source: session,
    contentBaseUrl: contentBase,
  });
  if (menu.fontUrl !== null && typeof FontFace !== 'undefined') {
    const face = new FontFace(
      'PokeSilkscreen',
      `url("${menu.fontUrl}")`,
    );
    void face
      .load()
      .then((loaded) => document.fonts.add(loaded))
      .catch(() => undefined);
  }
  const controller = createAppController({
    save,
    catalog,
    facts,
    clock,
    random,
    ids,
    download: downloadTextFile,
    world,
    dialogue,
    ...(handoff === undefined ? {} : { handoff }),
    game,
    audio,
    services,
    gyms,
    rivals,
    league,
    trainers,
    quests,
    battleContent: () => loadBattleContent(session),
  });
  await acceptanceRuntime?.install({
    controller,
    game,
    world,
    clock,
    session,
    facts,
    quests,
  });
  installWorldAudioDirector({
    store: controller.store,
    audio,
    catalog: world,
  });
  // The accepted #25 best-effort tab-hidden write uses the shared controller
  // autosave path; it never adds a new trigger.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      controller.triggerAutosave('tab-hidden');
    }
  });
  root.render(
    <App
      store={controller.store}
      dispatch={controller.dispatch}
      catalog={catalog}
      world={world}
      game={game}
      menu={menu}
      pokedex={pokedex}
      quests={quests}
      battle={battle}
      audio={audio}
      offline={offline}
      tutorial={FIRST_HOUR_TUTORIAL_CATALOG}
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
