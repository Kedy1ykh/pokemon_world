import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
} from 'react';
import type {
  BattleStatusId,
  Combatant,
  GameContent,
  MapDirection,
} from '@pokeworld/core';
import { experienceForLevel } from '@pokeworld/core';
import {
  actionsForEvent,
  directionForCode,
  fixedArrowDirectionForCode,
  isFixedActivateEvent,
  keyboardCodeFromEvent,
  selectControlBindings,
  selectDialogueSettings,
  type ControlBindings,
} from '@pokeworld/application';
import type {
  AppCommand,
  AppState,
  AudioService,
  BattleCatalog,
  BattlePresentationBeat,
  BattleRuntimeState,
  BattleSoundCue,
  DialogueTextSpeed,
  MenuCatalog,
  TutorialPromptCatalog,
} from '@pokeworld/application';
import type {
  BattleSceneState,
  BattleSceneCombatant,
} from '../scenes/battle-scene';
import { useFocusTrap } from './focus';
import { onPhaserScene, type PhaserSceneHost } from './phaser-scene';
import { cssAssetUrl } from './skin';
import { UI_STRINGS } from './strings';
import { TutorialCallout } from './tutorial';

type BattleGameHandle = PhaserSceneHost & {
  destroy(removeCanvas: boolean): void;
};

export interface BattleViewProps {
  readonly state: AppState;
  readonly dispatch: (command: AppCommand) => void;
  readonly game?: GameContent;
  readonly menu?: MenuCatalog;
  readonly battleAssets?: BattleCatalog;
  readonly audio?: AudioService;
  readonly tutorial?: TutorialPromptCatalog;
}

interface BattleOpponentArtProps {
  readonly staticUrl: string | null;
  readonly animatedUrl: string | null;
  readonly fainted: boolean;
  readonly reducedMotion: boolean;
}

/**
 * The opponent front is animated (T1 Gen 5) when the manifest carries it and
 * the player asked for motion. A static front sits underneath until the GIF
 * loads, and remains the fallback if the animated file cannot load.
 */
function BattleOpponentArt({
  staticUrl,
  animatedUrl,
  fainted,
  reducedMotion,
}: BattleOpponentArtProps): ReactElement | null {
  const [animatedLoaded, setAnimatedLoaded] = useState(false);
  const [animatedFailed, setAnimatedFailed] = useState(false);
  const showAnimated =
    !reducedMotion && animatedUrl !== null && !animatedFailed;
  if (staticUrl === null && !showAnimated) return null;
  return (
    <div
      className="pw-battle-opponent-art"
      data-battle-opponent-art="true"
      data-fainted={fainted ? 'true' : 'false'}
      aria-hidden="true"
    >
      {staticUrl !== null && (!showAnimated || !animatedLoaded) && (
        <img
          className="pw-battle-opponent-art-image"
          data-battle-opponent-art-fallback="true"
          src={staticUrl}
          alt=""
          aria-hidden="true"
        />
      )}
      {showAnimated && (
        <img
          className="pw-battle-opponent-art-image pw-battle-opponent-art-image--animated"
          data-battle-opponent-art-animated="true"
          src={animatedUrl}
          alt=""
          aria-hidden="true"
          onLoad={() => setAnimatedLoaded(true)}
          onError={() => {
            setAnimatedFailed(true);
            setAnimatedLoaded(false);
          }}
        />
      )}
    </div>
  );
}

type BattleMode = 'commands' | 'moves' | 'bag' | 'bag-target' | 'party';

const TEXT_SPEED_MS: Readonly<Record<DialogueTextSpeed, number>> = {
  slow: 45,
  normal: 25,
  fast: 10,
  instant: 0,
};
const AUTO_ADVANCE_MS: Readonly<Record<string, number>> = {
  off: 0,
  slow: 1600,
  normal: 1000,
  fast: 500,
};
const STAT_ORDER = [
  'atk',
  'def',
  'spa',
  'spd',
  'spe',
  'accuracy',
  'evasion',
] as const;
const HAZARD_ORDER = [
  'stealth-rock',
  'spikes',
  'toxic-spikes',
  'sticky-web',
] as const;
const SCREEN_ORDER = ['reflect', 'light-screen', 'aurora-veil'] as const;

function activeOf(
  state: BattleRuntimeState['state'],
  side: 'player' | 'opponent',
): Combatant | null {
  return state[side].party[state[side].activeIndex] ?? null;
}

function displayNameOf(
  combatant: Combatant | null,
  game: GameContent | undefined,
): string {
  if (combatant === null) return '';
  if (combatant.nickname !== undefined && combatant.nickname.length > 0) {
    return combatant.nickname;
  }
  return (
    game?.progression.species[combatant.speciesId]?.name ??
    game?.progression.forms[combatant.formKey]?.label ??
    combatant.formKey
  );
}

function percent(current: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((current / max) * 100)));
}

function expPercentOf(
  combatant: Combatant,
  state: AppState,
  game: GameContent | undefined,
): number {
  const instance = state.save?.party.instances.find(
    (candidate) => candidate.id === combatant.instanceId,
  );
  const growthRate =
    game?.progression.species[combatant.speciesId]?.growthRate;
  if (instance === undefined || growthRate === undefined) return 0;
  if (instance.level >= 100) return 100;
  const start = experienceForLevel(growthRate, instance.level);
  const next = experienceForLevel(growthRate, instance.level + 1);
  if (next <= start) return 0;
  return percent(instance.experience - start, next - start);
}

function statChipsOf(combatant: Combatant | null): string[] {
  if (combatant === null) return [];
  const chips: string[] = [];
  for (const key of STAT_ORDER) {
    const value = combatant.statStages[key];
    if (value === 0) continue;
    chips.push(
      `${UI_STRINGS.battle.stageNames[key]} ${value > 0 ? '+' : ''}${value}`,
    );
  }
  return chips;
}

function isBallItemId(itemId: string): boolean {
  return itemId.endsWith('-ball');
}

function playCue(audio: AudioService | undefined, cue: BattleSoundCue): void {
  if (audio === undefined) return;
  try {
    if (cue.kind === 'sfx') void audio.playSfx(cue.id);
    else if (cue.kind === 'cry') void audio.playCry(cue.id);
    else void audio.playStinger(cue.id);
  } catch {
    // Audio is best-effort; a missing asset never blocks the battle.
  }
}

function shakePipsOf(
  beats: readonly BattlePresentationBeat[],
  index: number,
): number {
  for (
    let cursor = Math.min(index, beats.length - 1);
    cursor >= 0;
    cursor -= 1
  ) {
    const animation = beats[cursor]?.animation;
    if (animation?.kind === 'ball-shake') return animation.shakes ?? 0;
  }
  return 0;
}

function ballIdAt(
  beats: readonly BattlePresentationBeat[],
  index: number,
): string | null {
  for (
    let cursor = Math.min(index, beats.length - 1);
    cursor >= 0;
    cursor -= 1
  ) {
    const animation = beats[cursor]?.animation;
    if (animation?.ballId !== undefined) return animation.ballId;
  }
  return null;
}

function gridKeys(
  event: ReactKeyboardEvent<HTMLDivElement>,
  columns: number,
  bindings: ControlBindings,
): void {
  const code = keyboardCodeFromEvent(event);
  // Arrow keys are fixed DOM aliases for moving within a focused grid; the
  // other navigation keys follow the remappable movement bindings.
  let direction: MapDirection | null = fixedArrowDirectionForCode(code);
  if (direction === null) direction = directionForCode(code, bindings);
  if (direction === null) return;
  const offset =
    direction === 'left'
      ? -1
      : direction === 'right'
        ? 1
        : direction === 'up'
          ? -columns
          : columns;
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(
      'button:not(:disabled)',
    ),
  );
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (index < 0) return;
  const target = buttons[index + offset];
  if (target === undefined) return;
  event.preventDefault();
  target.focus();
}

interface StatusBadgeProps {
  readonly status: BattleStatusId | null;
  readonly assets: BattleCatalog | undefined;
}

function StatusBadge({ status, assets }: StatusBadgeProps): ReactElement | null {
  if (status === null) return null;
  const text = UI_STRINGS.battle.statuses[status];
  const image = assets?.statusBadges[status];
  return (
    <span className="pw-battle-status" data-status={status}>
      {image !== undefined && (
        <img src={image} alt="" aria-hidden="true" className="pw-battle-status-icon" />
      )}
      {text}
    </span>
  );
}

interface HudCardProps {
  readonly kind: 'player' | 'opponent';
  readonly combatant: Combatant | null;
  readonly game: GameContent | undefined;
  readonly state: AppState;
  readonly assets: BattleCatalog | undefined;
}

function HudCard({
  kind,
  combatant,
  game,
  state,
  assets,
}: HudCardProps): ReactElement {
  const name = displayNameOf(combatant, game);
  const hp = combatant?.hp ?? 0;
  const maxHp = combatant?.maxHp ?? 0;
  const hpPercent = percent(hp, maxHp);
  const exp = combatant === null ? 0 : expPercentOf(combatant, state, game);
  return (
    <div
      className={`pw-battle-hud-card pw-battle-hud-card--${kind}`}
      data-hud={kind}
      data-name={name}
      data-level={combatant?.level ?? ''}
      data-hp={hp}
      data-max-hp={maxHp}
    >
      <div className="pw-battle-hud-line">
        <strong>{name}</strong>
        {combatant !== null && (
          <span>{UI_STRINGS.battle.level(combatant.level)}</span>
        )}
        <StatusBadge
          status={combatant?.status ?? null}
          assets={assets}
        />
      </div>
      <div className="pw-battle-bar pw-battle-bar--hp">
        <span className="pw-battle-bar-label">{UI_STRINGS.battle.hp}</span>
        <span
          className="pw-battle-bar-track"
          role="progressbar"
          aria-label={UI_STRINGS.battle.hpBar(name)}
          aria-valuemin={0}
          aria-valuemax={maxHp}
          aria-valuenow={hp}
        >
          <span
            className="pw-battle-bar-fill"
            style={{ width: `${hpPercent}%` }}
          />
        </span>
        {kind === 'player' && (
          <span className="pw-battle-hp-value" data-battle-hp-value="true">
            {UI_STRINGS.battle.hpValue(hp, maxHp)}
          </span>
        )}
      </div>
      {kind === 'player' && (
        <div className="pw-battle-bar pw-battle-bar--exp">
          <span className="pw-battle-bar-label">{UI_STRINGS.battle.exp}</span>
          <span
            className="pw-battle-bar-track"
            role="progressbar"
            aria-label={UI_STRINGS.battle.expBar(name)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={exp}
          >
            <span
              className="pw-battle-bar-fill pw-battle-bar-fill--exp"
              style={{ width: `${exp}%` }}
            />
          </span>
        </div>
      )}
      {combatant !== null && statChipsOf(combatant).length > 0 && (
        <ul className="pw-battle-chips">
          {statChipsOf(combatant).map((chip) => (
            <li key={chip} data-chip="stage">
              {chip}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface SideTagsProps {
  readonly state: AppState;
  readonly side: 'player' | 'opponent';
}

function SideTags({ state, side }: SideTagsProps): ReactElement | null {
  const battle = state.battle;
  if (battle === null) return null;
  const sideState = battle.state[side];
  const tags: string[] = [];
  for (const hazard of HAZARD_ORDER) {
    const count = sideState.hazards[hazard];
    if (count <= 0) continue;
    tags.push(
      count > 1
        ? `${UI_STRINGS.battle.hazards[hazard]} ×${count}`
        : UI_STRINGS.battle.hazards[hazard],
    );
  }
  for (const screen of SCREEN_ORDER) {
    const turns = sideState.screens[screen];
    if (turns <= 0) continue;
    tags.push(
      UI_STRINGS.battle.turns(UI_STRINGS.battle.screens[screen], turns),
    );
  }
  for (const effect of sideState.effects) {
    tags.push(UI_STRINGS.battle.turns(effect.id, effect.turnsRemaining));
  }
  if (tags.length === 0) return null;
  return (
    <ul className="pw-battle-chips pw-battle-sidetags" data-side={side}>
      {tags.map((tag) => (
        <li key={tag} data-chip="side">
          {tag}
        </li>
      ))}
    </ul>
  );
}

export function BattleView(props: BattleViewProps): ReactElement | null {
  const battle = props.state.battle;
  if (battle === null) return null;
  return <BattleSession {...props} battle={battle} />;
}

function BattleSession({
  state,
  dispatch,
  game,
  menu,
  battleAssets: assets,
  audio,
  tutorial,
  battle,
}: BattleViewProps & { readonly battle: BattleRuntimeState }): ReactElement {
  const rootRef = useRef<HTMLElement>(null);
  const stageHostRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<BattleMode>('commands');
  const [bagItemId, setBagItemId] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(0);
  const [animationDone, setAnimationDone] = useState(true);
  const [lastCommand, setLastCommand] = useState('fight');
  const loggedRef = useRef(new Set<string>());
  const cueTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const remainingRef = useRef(0);
  const lastFocusKeyRef = useRef('');
  const endSentRef = useRef(false);
  const sceneRef = useRef<{ applyState(state: BattleSceneState): void } | null>(
    null,
  );
  const sceneStateRef = useRef<BattleSceneState | null>(null);

  const settings = selectDialogueSettings(state);
  const controls = selectControlBindings(state);
  const paused = state.messageLog.open;
  const instant = settings.reducedMotion || settings.textSpeed === 'instant';
  // Result lines are post-battle narration: the battle closes after its own
  // beats, then the GBA system box shows the Progress lines (#44/#81).
  const beats = battle.beats;
  const beat = index < beats.length ? beats[index] ?? null : null;
  const beatMessage = beat?.message ?? null;
  const beatDuration =
    beat === null ? 0 : beat.animation?.durationMs ?? beat.holdMs;
  const beatKey = `${battle.battleId}:${battle.eventId}:${
    battle.finished ? 'f' : 'e'
  }:${index}`;
  const lastMessage = useMemo(() => {
    for (
      let cursor = Math.min(index, beats.length - 1);
      cursor >= 0;
      cursor -= 1
    ) {
      const message = beats[cursor]?.message;
      if (message !== null && message !== undefined) return message;
    }
    return '';
  }, [beats, index]);
  const player = activeOf(battle.state, 'player');
  const opponent = activeOf(battle.state, 'opponent');
  const opponentStaticUrl =
    opponent === null ? null : (assets?.sprites[opponent.formKey] ?? null);
  const opponentAnimatedUrl =
    opponent === null || settings.reducedMotion
      ? null
      : (assets?.animatedSprites[opponent.formKey] ?? null);
  const opponentArtInDom =
    opponent !== null &&
    (opponentStaticUrl !== null || opponentAnimatedUrl !== null);
  const done = index >= beats.length;
  const pendingMoveLearn = battle.reward?.pendingMoveLearn ?? null;
  const battleSkinStyle =
    assets?.battlePanelUrl === null ||
    assets?.battlePanelUrl === undefined
      ? undefined
      : ({
          '--pw-panel-url': cssAssetUrl(assets.battlePanelUrl),
        } as CSSProperties);
  const presentationComplete = done && !paused;
  const acceptedPhase =
    battle.state.phase === 'active' ||
    battle.state.phase === 'replacement' ||
    battle.state.phase === 'shift-prompt';
  const canCommand =
    presentationComplete &&
    !battle.finished &&
    pendingMoveLearn === null &&
    acceptedPhase &&
    !state.busy;
  const showShiftPrompt =
    presentationComplete && battle.state.phase === 'shift-prompt';
  const showReplacement =
    presentationComplete &&
    battle.state.phase === 'replacement' &&
    !battle.finished;
  const showMoveLearn = presentationComplete && pendingMoveLearn !== null;

  useEffect(() => {
    setIndex(0);
    setMode('commands');
    setBagItemId(null);
  }, [battle.eventId, battle.battleId]);

  useEffect(() => {
    if (beatMessage === null) {
      setRevealed(0);
      setAnimationDone(true);
      return;
    }
    setRevealed(instant ? beatMessage.length : 0);
    setAnimationDone(beatDuration <= 0);
    remainingRef.current = beatDuration;
    if (beat !== null && beatMessage.length > 0) {
      const logKey = `${battle.battleId}:${battle.eventId}:${index}:${beat.speaker}`;
      if (!loggedRef.current.has(logKey)) {
        loggedRef.current.add(logKey);
        dispatch({
          type: 'messageLog.append',
          kind: beat.speaker === 'progress' ? 'progress' : 'battle',
          text: beatMessage,
        });
      }
    }
    for (const cue of beat?.cues ?? []) {
      if (cue.atMs <= 0) {
        playCue(audio, cue);
      } else {
        cueTimersRef.current.push(
          setTimeout(() => playCue(audio, cue), cue.atMs),
        );
      }
    }
  }, [beatKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      for (const timer of cueTimersRef.current) clearTimeout(timer);
      cueTimersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (beatMessage === null || paused || instant) return undefined;
    if (revealed >= beatMessage.length) return undefined;
    const timer = setTimeout(() => {
      setRevealed((count) => Math.min(count + 1, beatMessage.length));
    }, TEXT_SPEED_MS[settings.textSpeed]);
    return () => clearTimeout(timer);
  }, [beatMessage, paused, instant, revealed, settings.textSpeed, beatKey]);

  useEffect(() => {
    if (beat === null || beatDuration <= 0 || animationDone || paused) {
      return undefined;
    }
    const started = Date.now();
    const duration = remainingRef.current;
    const timer = setTimeout(() => setAnimationDone(true), duration);
    return () => {
      clearTimeout(timer);
      const elapsed = Date.now() - started;
      remainingRef.current = Math.max(0, duration - elapsed);
    };
  }, [beatKey, beatDuration, animationDone, paused, beat]);

  const advance = (): void => {
    setIndex((current) => Math.min(current + 1, beats.length));
  };

  const skip = (): void => {
    if (paused || beat === null) return;
    if (beatMessage !== null) {
      if (!instant && revealed < beatMessage.length) {
        setRevealed(beatMessage.length);
        return;
      }
      if (!animationDone) {
        setAnimationDone(true);
        return;
      }
      advance();
      return;
    }
    // A readout-only beat (PP spent, an untyped stat readout, ...) has no
    // message to complete. Its silent auto-advance is the default path, but
    // Confirm/Space/click must still move the presentation forward once the
    // animation/hold is done instead of being swallowed.
    if (!animationDone) {
      setAnimationDone(true);
      return;
    }
    advance();
  };

  useEffect(() => {
    if (beat === null || paused || beatMessage !== null || !animationDone) {
      return;
    }
    advance();
  }, [beatKey, animationDone, paused, beatMessage, beat]);

  useEffect(() => {
    if (beat === null || paused || beatMessage === null) return undefined;
    if (!animationDone || revealed < beatMessage.length) return undefined;
    if (settings.autoAdvance === 'off') return undefined;
    const timer = setTimeout(
      () => advance(),
      AUTO_ADVANCE_MS[settings.autoAdvance] ?? 0,
    );
    return () => clearTimeout(timer);
  }, [
    beatKey,
    paused,
    beatMessage,
    animationDone,
    revealed,
    settings.autoAdvance,
    beat,
  ]);

  useEffect(() => {
    if (paused) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (beat === null) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        ['BUTTON', 'INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      ) {
        return;
      }
      const actions = actionsForEvent(event, controls);
      if (actions.includes('confirm') || isFixedActivateEvent(event)) {
        event.preventDefault();
        skip();
      } else if (event.key === 'Escape' || actions.includes('cancel')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [
    beat,
    paused,
    instant,
    revealed,
    animationDone,
    beatMessage,
    beats.length,
    controls,
  ]);

  useEffect(() => {
    if (
      endSentRef.current ||
      !battle.finished ||
      !done ||
      paused ||
      pendingMoveLearn !== null
    ) {
      return;
    }
    endSentRef.current = true;
    dispatch({ type: 'battle.end' });
  }, [battle.finished, done, paused, pendingMoveLearn, dispatch]);

  const handleEscape = (): void => {
    if (paused) return;
    if (showShiftPrompt) {
      dispatch({ type: 'battle.shift', accept: false });
      return;
    }
    if (showMoveLearn) {
      dispatch({ type: 'battle.resolveMoveLearn', action: 'decline' });
      return;
    }
    if (beat !== null) return;
    if (showReplacement) return;
    if (mode !== 'commands') {
      setMode('commands');
      setBagItemId(null);
    }
  };
  const handleEscapeRef = useRef(handleEscape);
  handleEscapeRef.current = handleEscape;

  useEffect(() => {
    if (paused) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      // Escape is the fixed DOM alias handled by the focus trap.
      if (event.key === 'Escape') return;
      if (!actionsForEvent(event, controls).includes('cancel')) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      handleEscapeRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [paused, controls]);

  useFocusTrap(rootRef, {
    active: !paused,
    onEscape: handleEscape,
    initialFocus: () => rootRef.current,
  });

  const focusKey = `${battle.battleId}:${battle.eventId}:${mode}:${
    battle.state.phase
  }:${pendingMoveLearn === null ? '' : pendingMoveLearn.moveId}:${
    done ? 1 : 0
  }:${battle.finished ? 1 : 0}`;
  useEffect(() => {
    if (paused) return;
    if (lastFocusKeyRef.current === focusKey) return;
    lastFocusKeyRef.current = focusKey;
    const root = rootRef.current;
    if (root === null) return;
    let selector: string | null = null;
    if (showMoveLearn) selector = '[data-battle-learn]';
    else if (showShiftPrompt) selector = '[data-battle-shift="yes"]';
    else if (showReplacement) selector = '[data-battle-party]:not(:disabled)';
    else if (canCommand) {
      if (mode === 'commands') {
        selector = `[data-battle-command="${lastCommand}"]`;
      } else if (mode === 'moves') {
        selector = '[data-battle-move]:not(:disabled)';
      } else if (mode === 'party') {
        selector = '[data-battle-party]:not(:disabled)';
      } else if (mode === 'bag') {
        selector = '[data-battle-bag-item]:not(:disabled)';
      } else {
        selector = '[data-battle-target]:not(:disabled)';
      }
    }
    if (selector === null) return;
    root.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  });

  const hasWebGl =
    typeof window !== 'undefined' &&
    typeof WebGL2RenderingContext !== 'undefined';
  const sceneState = useMemo<BattleSceneState>(() => {
    const toScene = (
      side: 'player' | 'opponent',
    ): BattleSceneCombatant | null => {
      const active = activeOf(battle.state, side);
      if (active === null) return null;
      return {
        formKey: active.formKey,
        name: displayNameOf(active, game),
        spriteUrl:
          side === 'player'
            ? assets?.backSprites[active.formKey] ?? null
            : assets?.sprites[active.formKey] ?? null,
        fainted: active.fainted,
      };
    };
    const currentAnimation = beat?.animation;
    const ballId = ballIdAt(beats, index);
    const ballVisible =
      currentAnimation?.kind === 'ball-throw' ||
      currentAnimation?.kind === 'ball-shake' ||
      currentAnimation?.kind === 'catch' ||
      currentAnimation?.kind === 'catch-break' ||
      currentAnimation?.kind === 'catch-critical';
    return {
      backdropUrl:
        assets?.backdrops?.[battle.backdrop] ?? assets?.backdropUrl ?? null,
      player: toScene('player'),
      opponent: toScene('opponent'),
      ball:
        ballId === null
          ? null
          : {
              ballId,
              spriteUrl: assets?.ballSprites[ballId] ?? null,
              visible: ballVisible,
            },
      reducedMotion: settings.reducedMotion,
      opponentSpriteInDom: opponentArtInDom,
    };
  }, [
    battle.state,
    battle.backdrop,
    assets,
    game,
    beat,
    beats,
    index,
    settings.reducedMotion,
    opponentArtInDom,
  ]);
  sceneStateRef.current = sceneState;

  useEffect(() => {
    if (!hasWebGl) return undefined;
    let cancelled = false;
    let gameHandle: BattleGameHandle | null = null;
    let stopWaiting: (() => void) | null = null;
    void (async () => {
      if (stageHostRef.current === null) return;
      const module = await import('../scenes/battle-scene');
      if (cancelled || stageHostRef.current === null) return;
      const created = module.createBattleGame({ parent: stageHostRef.current });
      gameHandle = created;
      stopWaiting = onPhaserScene<{
        applyState(state: BattleSceneState): void;
      }>(created, module.BATTLE_SCENE_KEY, (scene) => {
        if (cancelled) return;
        sceneRef.current = scene;
        const initial = sceneStateRef.current;
        if (initial !== null) scene.applyState(initial);
      });
    })();
    return () => {
      cancelled = true;
      stopWaiting?.();
      sceneRef.current = null;
      gameHandle?.destroy(true);
      gameHandle = null;
    };
  }, [hasWebGl]);

  useEffect(() => {
    if (sceneStateRef.current !== null) {
      sceneRef.current?.applyState(sceneStateRef.current);
    }
  });

  const assets_ = assets;
  const moveFor = (moveId: string) => game?.progression.moves[moveId];
  const bagStacks = state.save?.bag.items ?? [];
  const bagEntries = bagStacks
    .filter((stack) => stack.quantity > 0)
    .map((stack) => ({
      stack,
      info: menu?.items[stack.itemId],
    }))
    .filter(({ info, stack }) => {
      // Trainer battles cannot capture; keep balls out of the battle bag so
      // the command never offers an action the engine refuses.
      if (
        battle.kind === 'trainer' &&
        (info?.ball === true || isBallItemId(stack.itemId))
      ) {
        return false;
      }
      if (info === undefined) return isBallItemId(stack.itemId);
      return info.ball || info.consumable;
    });
  const holdingBall = bagEntries.some(
    ({ info, stack }) => info?.ball === true || isBallItemId(stack.itemId),
  );
  const currentAnimation = beat?.animation;
  const shakes = shakePipsOf(beats, index);
  const showShake =
    currentAnimation?.kind === 'ball-shake' ||
    currentAnimation?.kind === 'catch' ||
    currentAnimation?.kind === 'catch-break' ||
    currentAnimation?.kind === 'catch-critical';
  const usableParty = battle.state.player.party;
  const activeIndex = battle.state.player.activeIndex;

  const choose = (command: string, nextMode: BattleMode): void => {
    setLastCommand(command);
    setMode(nextMode);
    setBagItemId(null);
  };

  const commandButton = (
    command: string,
    label: string,
    nextMode: BattleMode,
    disabled = false,
  ): ReactElement => (
    <button
      key={command}
      type="button"
      data-battle-command={command}
      disabled={disabled}
      onClick={() => choose(command, nextMode)}
    >
      {label}
    </button>
  );

  const partyButton = (
    index_: number,
    combatant: Combatant,
    disabled: boolean,
    onClick: () => void,
    target: boolean,
  ): ReactElement => (
    <button
      key={`${target ? 'target' : 'party'}-${index_}`}
      type="button"
      data-battle-party={target ? undefined : index_}
      data-battle-target={target ? index_ : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      <span>
        {displayNameOf(combatant, game)} {UI_STRINGS.battle.level(combatant.level)}
      </span>
      <span>
        {UI_STRINGS.battle.hpValue(combatant.hp, combatant.maxHp)}
        {combatant.fainted
          ? ` · ${UI_STRINGS.battle.partyFainted}`
          : index_ === activeIndex
            ? ` · ${UI_STRINGS.battle.partyActive}`
            : ''}
      </span>
    </button>
  );

  return (
    <section
      ref={rootRef}
      className="pw-battle"
      data-skin={battleSkinStyle === undefined ? undefined : 't0'}
      style={battleSkinStyle}
      role="dialog"
      aria-modal="true"
      aria-label={UI_STRINGS.battle.label}
      aria-hidden={paused ? true : undefined}
      tabIndex={-1}
      data-battle-kind={battle.kind}
      data-battle-phase={battle.state.phase}
      data-battle-done={done ? 'true' : 'false'}
      data-reduced-motion={settings.reducedMotion ? 'true' : 'false'}
      data-paused={paused ? 'true' : 'false'}
      data-text-speed={settings.textSpeed}
      data-auto-advance={settings.autoAdvance}
    >
      <TutorialCallout
        state={state}
        dispatch={dispatch}
        catalog={tutorial}
        surface="battle"
        holdingBall={holdingBall}
      />
      <div className="pw-battle-stage">
        <div className="pw-battle-canvas" ref={stageHostRef} />
        {!hasWebGl && (
          <div className="pw-battle-stage-fallback">
            {sceneState.backdropUrl !== null && (
                <img
                  className="pw-battle-backdrop"
                  src={sceneState.backdropUrl}
                  alt=""
                  aria-hidden="true"
                />
              )}
            {opponent !== null && (
              opponentArtInDom ? null : (
                <div
                  className="pw-battle-token pw-battle-token--opponent"
                  aria-hidden="true"
                >
                  {opponent.formKey}
                </div>
              )
            )}
            {player !== null && (
              <div
                className="pw-battle-token pw-battle-token--player"
                aria-hidden="true"
              >
                {player.formKey}
              </div>
            )}
            {sceneState.ball !== null &&
              sceneState.ball.visible &&
              sceneState.ball.spriteUrl !== null && (
                <img
                  className="pw-battle-ball"
                  data-battle-ball={sceneState.ball.ballId}
                  src={sceneState.ball.spriteUrl}
                  alt=""
                  aria-hidden="true"
                />
              )}
          </div>
        )}
        {opponent !== null && opponentArtInDom && (
          <BattleOpponentArt
            key={`${opponent.formKey}:${opponentAnimatedUrl ?? opponentStaticUrl ?? ''}`}
            staticUrl={opponentStaticUrl}
            animatedUrl={opponentAnimatedUrl}
            fainted={opponent.fainted}
            reducedMotion={settings.reducedMotion}
          />
        )}
        <div
          className="pw-battle-fx"
          aria-hidden="true"
          style={
            {
              '--fx-ms': `${currentAnimation?.durationMs ?? 0}ms`,
            } as CSSProperties
          }
          data-fx-kind={currentAnimation?.kind ?? 'idle'}
          data-fx-archetype={currentAnimation?.archetype ?? ''}
          data-fx-side={currentAnimation?.side ?? ''}
          data-fx-type={currentAnimation?.type ?? ''}
          data-fx-hits={currentAnimation?.hits ?? ''}
          data-fx-shakes={currentAnimation?.shakes ?? ''}
        />
        {beatMessage !== null && (
          <p className="pw-battle-sr" role="status" aria-live="polite">
            {beatMessage}
          </p>
        )}
      </div>
      <div className="pw-battle-overlay">
        <div className="pw-battle-hud">
          <div className="pw-battle-field">
            {battle.state.field.weather !== null && (
              <span className="pw-battle-chip" data-chip="weather">
                {UI_STRINGS.battle.turns(
                  UI_STRINGS.battle.weather[battle.state.field.weather.kind],
                  battle.state.field.weather.turnsRemaining,
                )}
              </span>
            )}
            {battle.state.field.terrain !== null && (
              <span className="pw-battle-chip" data-chip="terrain">
                {UI_STRINGS.battle.turns(
                  UI_STRINGS.battle.terrain[battle.state.field.terrain.kind],
                  battle.state.field.terrain.turnsRemaining,
                )}
              </span>
            )}
            {battle.state.field.trickRoomTurns > 0 && (
              <span className="pw-battle-chip" data-chip="trick-room">
                {UI_STRINGS.battle.turns(
                  UI_STRINGS.battle.trickRoom,
                  battle.state.field.trickRoomTurns,
                )}
              </span>
            )}
          </div>
          <HudCard
            kind="opponent"
            combatant={opponent}
            game={game}
            state={state}
            assets={assets_}
          />
          <HudCard
            kind="player"
            combatant={player}
            game={game}
            state={state}
            assets={assets_}
          />
          <div className="pw-battle-sides">
            <SideTags state={state} side="player" />
            <SideTags state={state} side="opponent" />
          </div>
        </div>
        <div className="pw-battle-bottom">
          <div
            className="pw-battle-message"
            data-battle-message="true"
            data-beat-kind={beat?.kind ?? 'done'}
            onClick={skip}
          >
            <p className="pw-battle-message-text">
              {beat !== null
                ? (beatMessage ?? '').slice(0, instant ? undefined : revealed)
                : lastMessage}
            </p>
            {showShake && (
              <div className="pw-battle-shake">
                <span
                  className="pw-battle-pips"
                  aria-hidden="true"
                  data-shakes={shakes}
                >
                  {[1, 2, 3].map((pip) => (
                    <span
                      key={pip}
                      className="pw-battle-pip"
                      data-filled={pip <= shakes ? 'true' : 'false'}
                    />
                  ))}
                </span>
                <span
                  className={
                    settings.reducedMotion
                      ? 'pw-battle-shake-text'
                      : 'pw-visually-hidden'
                  }
                >
                  {UI_STRINGS.battle.shakes(shakes)}
                </span>
              </div>
            )}
            <div className="pw-battle-message-footer">
              <button
                type="button"
                className="pw-battle-log"
                onClick={(event) => {
                  event.stopPropagation();
                  dispatch({ type: 'messageLog.open' });
                }}
              >
                {UI_STRINGS.battle.messageLog}
              </button>
            </div>
          </div>
          <div
            className="pw-battle-controls"
            onKeyDown={(event) => {
              if (
                mode === 'commands' ||
                mode === 'moves'
              ) {
                gridKeys(event, 2, controls);
              } else {
                gridKeys(event, 1, controls);
              }
            }}
          >
            {showMoveLearn && pendingMoveLearn !== null && (
              <div
                className="pw-battle-learn"
                role="group"
                aria-label={UI_STRINGS.battle.learnHeading(
                  pendingMoveLearn.move.name,
                )}
              >
                <h2>
                  {UI_STRINGS.battle.learnHeading(pendingMoveLearn.move.name)}
                </h2>
                <p className="pw-hint">{UI_STRINGS.battle.learnHint}</p>
                <div className="pw-battle-grid" data-battle-learn-grid="true">
                  {pendingMoveLearn.knownMoves.map((slot) => (
                    <button
                      key={slot.moveId}
                      type="button"
                      data-battle-learn="learn"
                      data-battle-forget={slot.moveId}
                      onClick={() =>
                        dispatch({
                          type: 'battle.resolveMoveLearn',
                          action: 'learn',
                          moveId: slot.moveId,
                        })
                      }
                    >
                      {UI_STRINGS.battle.forgetMove(
                        moveFor(slot.moveId)?.name ?? slot.moveId,
                      )}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  data-battle-learn="decline"
                  onClick={() =>
                    dispatch({ type: 'battle.resolveMoveLearn', action: 'decline' })
                  }
                >
                  {UI_STRINGS.battle.dontLearn}
                </button>
              </div>
            )}
            {!showMoveLearn && showShiftPrompt && (
              <div className="pw-battle-shift-prompt" role="group">
                <p>
                  {UI_STRINGS.battle.shiftTo(
                    battle.state.shiftPrompt?.targetName ?? '',
                  )}
                </p>
                <div className="pw-battle-grid">
                  <button
                    type="button"
                    data-battle-shift="yes"
                    onClick={() => dispatch({ type: 'battle.shift', accept: true })}
                  >
                    {UI_STRINGS.battle.yes}
                  </button>
                  <button
                    type="button"
                    data-battle-shift="no"
                    onClick={() => dispatch({ type: 'battle.shift', accept: false })}
                  >
                    {UI_STRINGS.battle.no}
                  </button>
                </div>
              </div>
            )}
            {!showMoveLearn &&
              !showShiftPrompt &&
              showReplacement && (
                <div className="pw-battle-party" role="group">
                  <p>{UI_STRINGS.battle.choosePartyReplacement}</p>
                  <div className="pw-battle-grid">
                    {usableParty.map((combatant, index_) =>
                      partyButton(
                        index_,
                        combatant,
                        index_ === activeIndex || combatant.fainted,
                        () => {
                          dispatch({ type: 'battle.switch', partyIndex: index_ });
                          setMode('commands');
                        },
                        false,
                      ),
                    )}
                  </div>
                </div>
              )}
            {!showMoveLearn &&
              !showShiftPrompt &&
              !showReplacement &&
              canCommand &&
              mode === 'commands' && (
                <div className="pw-battle-grid pw-battle-grid--commands">
                  {commandButton('fight', UI_STRINGS.battle.commands.fight, 'moves')}
                  {commandButton('bag', UI_STRINGS.battle.commands.bag, 'bag')}
                  {commandButton('party', UI_STRINGS.battle.commands.party, 'party')}
                  <button
                    type="button"
                    data-battle-command="run"
                    disabled={battle.kind === 'trainer'}
                    onClick={() => {
                      setLastCommand('run');
                      dispatch({ type: 'battle.run' });
                    }}
                  >
                    {UI_STRINGS.battle.commands.run}
                  </button>
                  {battle.kind === 'trainer' && (
                    <p className="pw-hint pw-battle-run-hint">
                      {UI_STRINGS.battle.runUnavailable}
                    </p>
                  )}
                </div>
              )}
            {!showMoveLearn &&
              !showShiftPrompt &&
              !showReplacement &&
              canCommand &&
              mode === 'moves' &&
              player !== null && (
                <div className="pw-battle-full">
                  <div className="pw-battle-grid" data-battle-moves="true">
                    {player.moves.map((slot) => {
                      const move = moveFor(slot.moveId);
                      const disabled = slot.pp <= 0;
                      return (
                        <button
                          key={slot.moveId}
                          type="button"
                          data-battle-move={slot.moveId}
                          disabled={disabled}
                          aria-describedby={
                            disabled ? 'pw-battle-no-pp' : undefined
                          }
                          title={disabled ? UI_STRINGS.battle.noPp : undefined}
                          onClick={() => {
                            dispatch({ type: 'battle.useMove', moveId: slot.moveId });
                            setMode('commands');
                          }}
                        >
                          <span>{move?.name ?? slot.moveId}</span>
                          <span className="pw-battle-move-meta">
                            {move !== undefined && (
                              <>
                                {assets_?.typeBadges[move.type] !== undefined && (
                                  <img
                                    src={assets_.typeBadges[move.type]}
                                    alt=""
                                    aria-hidden="true"
                                    className="pw-battle-type-icon"
                                  />
                                )}
                                <span className="pw-battle-type">
                                  {UI_STRINGS.battle.types[
                                    move.type as keyof typeof UI_STRINGS.battle.types
                                  ] ?? move.type}
                                </span>
                              </>
                            )}
                            <span className="pw-battle-pp">
                              {UI_STRINGS.battle.pp(slot.pp, slot.maxPp)}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {player.moves.some((slot) => slot.pp <= 0) && (
                    <p id="pw-battle-no-pp" className="pw-hint">
                      {UI_STRINGS.battle.noPp}
                    </p>
                  )}
                  <button
                    type="button"
                    className="pw-battle-back"
                    onClick={() => setMode('commands')}
                  >
                    {UI_STRINGS.back}
                  </button>
                </div>
              )}
            {!showMoveLearn &&
              !showShiftPrompt &&
              !showReplacement &&
              canCommand &&
              mode === 'party' && (
                <div className="pw-battle-full">
                  <div className="pw-battle-grid" data-battle-party-list="true">
                    {usableParty.map((combatant, index_) =>
                      partyButton(
                        index_,
                        combatant,
                        index_ === activeIndex || combatant.fainted,
                        () => {
                          dispatch({ type: 'battle.switch', partyIndex: index_ });
                          setMode('commands');
                        },
                        false,
                      ),
                    )}
                  </div>
                  <button
                    type="button"
                    className="pw-battle-back"
                    onClick={() => setMode('commands')}
                  >
                    {UI_STRINGS.back}
                  </button>
                </div>
              )}
            {!showMoveLearn &&
              !showShiftPrompt &&
              !showReplacement &&
              canCommand &&
              mode === 'bag' && (
                <div className="pw-battle-full">
                  <div className="pw-battle-grid" data-battle-bag-list="true">
                    {bagEntries.length === 0 && (
                      <p className="pw-hint">{UI_STRINGS.battle.bagEmpty}</p>
                    )}
                    {bagEntries.map(({ stack, info }) => {
                      const ball =
                        info?.ball === true || isBallItemId(stack.itemId);
                      const name = info?.name ?? stack.itemId;
                      const sprite = assets_?.ballSprites[stack.itemId];
                      return (
                        <button
                          key={stack.itemId}
                          type="button"
                          data-battle-bag-item={stack.itemId}
                          onClick={() => {
                            if (ball) {
                              dispatch({
                                type: 'battle.throwBall',
                                ballId: stack.itemId,
                              });
                              setMode('commands');
                              return;
                            }
                            setBagItemId(stack.itemId);
                            setMode('bag-target');
                          }}
                        >
                          {sprite !== undefined && (
                            <img
                              src={sprite}
                              alt=""
                              aria-hidden="true"
                              className="pw-battle-ball-icon"
                            />
                          )}
                          <span>{name}</span>
                          <span className="pw-battle-pp">×{stack.quantity}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="pw-battle-back"
                    onClick={() => setMode('commands')}
                  >
                    {UI_STRINGS.back}
                  </button>
                </div>
              )}
            {!showMoveLearn &&
              !showShiftPrompt &&
              !showReplacement &&
              canCommand &&
              mode === 'bag-target' &&
              bagItemId !== null && (
                <div className="pw-battle-full">
                  <p>
                    {UI_STRINGS.battle.useItemOn(
                      menu?.items[bagItemId]?.name ?? bagItemId,
                    )}
                  </p>
                  <div className="pw-battle-grid" data-battle-target-list="true">
                    {usableParty.map((combatant, index_) =>
                      partyButton(
                        index_,
                        combatant,
                        combatant.fainted,
                        () => {
                          dispatch({
                            type: 'battle.useItem',
                            itemId: bagItemId,
                            targetPartyIndex: index_,
                          });
                          setMode('commands');
                          setBagItemId(null);
                        },
                        true,
                      ),
                    )}
                  </div>
                  <button
                    type="button"
                    className="pw-battle-back"
                    onClick={() => {
                      setBagItemId(null);
                      setMode('bag');
                    }}
                  >
                    {UI_STRINGS.back}
                  </button>
                </div>
              )}
          </div>
        </div>
      </div>
    </section>
  );
}
