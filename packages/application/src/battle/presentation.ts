import {
  eventFeedback,
  eventMessage,
  type BattleContent,
  type BattleEvent,
  type BattleEventKind,
  type BattleSideId,
  type BattleState,
  type MoveRecord,
  type MoveTarget,
  type ProgressionLine,
} from '@pokeworld/core';

/** The 16 accepted #29 move animation archetypes. */
export const BATTLE_ARCHETYPES = [
  'strike',
  'flurry',
  'projectile',
  'beam',
  'stream',
  'burst',
  'aura',
  'hex',
  'field',
  'drain',
  'sacrifice',
  'oneShot',
  'revive',
  'pivot',
  'counter',
  'vanish',
] as const;
export type BattleArchetype = (typeof BATTLE_ARCHETYPES)[number];

/**
 * The shared SFX slot names of the archetypes. The first-build audio package
 * has no archetype cues yet; the audio service resolves the documented
 * fallback/silence when the slot is absent, exactly like any other asset.
 */
export const BATTLE_ARCHETYPE_SFX: Readonly<Record<BattleArchetype, string>> =
  Object.fromEntries(
    BATTLE_ARCHETYPES.map((archetype) => [archetype, `sfx:battle-${archetype}`]),
  ) as Record<BattleArchetype, string>;

/** #29 beat timing table, in milliseconds (default / reduced motion). */
export const BATTLE_TIMING = {
  encounter: { defaultMs: 500, reducedMs: 0 },
  exit: { defaultMs: 400, reducedMs: 0 },
  trainer: { defaultMs: 300, reducedMs: 0 },
  sendOut: { defaultMs: 400, reducedMs: 0 },
  withdraw: { defaultMs: 300, reducedMs: 0 },
  strike: { defaultMs: 400, reducedMs: 0 },
  projectile: { defaultMs: 350, reducedMs: 0 },
  pivot: { defaultMs: 450, reducedMs: 0 },
  flurryHit: { defaultMs: 120, reducedMs: 0 },
  flurryFinish: { defaultMs: 150, reducedMs: 0 },
  beam: { defaultMs: 600, reducedMs: 0 },
  stream: { defaultMs: 600, reducedMs: 0 },
  field: { defaultMs: 600, reducedMs: 0 },
  drain: { defaultMs: 600, reducedMs: 0 },
  sacrifice: { defaultMs: 600, reducedMs: 0 },
  burst: { defaultMs: 500, reducedMs: 0 },
  aura: { defaultMs: 500, reducedMs: 0 },
  hex: { defaultMs: 500, reducedMs: 0 },
  oneShot: { defaultMs: 700, reducedMs: 0 },
  revive: { defaultMs: 600, reducedMs: 0 },
  counterGuard: { defaultMs: 300, reducedMs: 0 },
  counterReturn: { defaultMs: 300, reducedMs: 0 },
  vanish: { defaultMs: 400, reducedMs: 0 },
  hpBar: { defaultMs: 400, reducedMs: 0 },
  expLevel: { defaultMs: 500, reducedMs: 0 },
  expRemainder: { defaultMs: 250, reducedMs: 0 },
  chip: { defaultMs: 200, reducedMs: 0 },
  pulse: { defaultMs: 400, reducedMs: 0 },
  faint: { defaultMs: 500, reducedMs: 0 },
  defeatFade: { defaultMs: 800, reducedMs: 0 },
  catchThrow: { defaultMs: 500, reducedMs: 0 },
  catchDrawIn: { defaultMs: 300, reducedMs: 0 },
  catchDrop: { defaultMs: 200, reducedMs: 0 },
  catchShake: { defaultMs: 450, reducedMs: 0 },
  catchCriticalStars: { defaultMs: 400, reducedMs: 0 },
  catchClickStars: { defaultMs: 500, reducedMs: 0 },
  catchBreak: { defaultMs: 400, reducedMs: 0 },
} as const;

type Timing = { readonly defaultMs: number; readonly reducedMs: number };

export function timingMs(timing: Timing, reducedMotion: boolean): number {
  return reducedMotion ? timing.reducedMs : timing.defaultMs;
}

/** One archetype's duration from the accepted table (hits for flurry). */
export function archetypeDurationMs(
  archetype: BattleArchetype,
  reducedMotion: boolean,
  hits = 2,
): number {
  if (reducedMotion) return 0;
  switch (archetype) {
    case 'strike':
      return BATTLE_TIMING.strike.defaultMs;
    case 'flurry':
      return (
        hits * BATTLE_TIMING.flurryHit.defaultMs +
        BATTLE_TIMING.flurryFinish.defaultMs
      );
    case 'projectile':
      return BATTLE_TIMING.projectile.defaultMs;
    case 'beam':
      return BATTLE_TIMING.beam.defaultMs;
    case 'stream':
      return BATTLE_TIMING.stream.defaultMs;
    case 'burst':
      return BATTLE_TIMING.burst.defaultMs;
    case 'aura':
      return BATTLE_TIMING.aura.defaultMs;
    case 'hex':
      return BATTLE_TIMING.hex.defaultMs;
    case 'field':
      return BATTLE_TIMING.field.defaultMs;
    case 'drain':
      return BATTLE_TIMING.drain.defaultMs;
    case 'sacrifice':
      return BATTLE_TIMING.sacrifice.defaultMs;
    case 'oneShot':
      return BATTLE_TIMING.oneShot.defaultMs;
    case 'revive':
      return BATTLE_TIMING.revive.defaultMs;
    case 'pivot':
      return BATTLE_TIMING.pivot.defaultMs;
    case 'counter':
      return (
        BATTLE_TIMING.counterGuard.defaultMs +
        BATTLE_TIMING.counterReturn.defaultMs
      );
    case 'vanish':
      return BATTLE_TIMING.vanish.defaultMs;
  }
}

const HANDLER_ARCHETYPE: Readonly<Record<string, BattleArchetype>> = {
  // sacrifice
  explosion: 'sacrifice',
  'self-destruct': 'sacrifice',
  memento: 'sacrifice',
  'healing-wish': 'sacrifice',
  'final-gambit': 'sacrifice',
  'misty-explosion': 'sacrifice',
  'mind-blown': 'sacrifice',
  // one-hit KO
  fissure: 'oneShot',
  guillotine: 'oneShot',
  'horn-drill': 'oneShot',
  'sheer-cold': 'oneShot',
  // revive
  'revival-blessing': 'revive',
  'lunar-blessing': 'revive',
  // counter stance
  counter: 'counter',
  'mirror-coat': 'counter',
  'metal-burst': 'counter',
  bide: 'counter',
  comeuppance: 'counter',
  // vanish
  fly: 'vanish',
  dig: 'vanish',
  dive: 'vanish',
  bounce: 'vanish',
  'phantom-force': 'vanish',
  'shadow-force': 'vanish',
  'sky-drop': 'vanish',
  // pivot
  'baton-pass': 'pivot',
  teleport: 'pivot',
  'parting-shot': 'pivot',
  'chilly-reception': 'pivot',
  'shed-tail': 'pivot',
  // field placement
  'future-sight': 'field',
  'doom-desire': 'field',
  wish: 'field',
  'trick-room': 'field',
  'magic-room': 'field',
  'wonder-room': 'field',
  gravity: 'field',
  tailwind: 'field',
  haze: 'field',
  defog: 'field',
  'court-change': 'field',
  rototiller: 'field',
  'heal-bell': 'field',
  aromatherapy: 'field',
  'wide-guard': 'field',
  'quick-guard': 'field',
  'crafty-shield': 'field',
  'lucky-chant': 'field',
  // repeated-hit bespoke moves
  'surging-strikes': 'flurry',
  'dragon-darts': 'flurry',
  'water-shuriken': 'flurry',
  'population-bomb': 'flurry',
  'double-iron-bash': 'flurry',
  'scale-shot': 'flurry',
  'triple-axel': 'flurry',
  'triple-kick': 'flurry',
  'armor-cannon': 'flurry',
  // beams
  'ice-beam': 'beam',
  thunderbolt: 'beam',
  'hyper-beam': 'beam',
  'solar-beam': 'beam',
  psybeam: 'beam',
  'aurora-beam': 'beam',
  'flash-cannon': 'beam',
  'charge-beam': 'beam',
  'signal-beam': 'beam',
  'steel-beam': 'beam',
  'meteor-beam': 'beam',
  'moongeist-beam': 'beam',
  'prismatic-laser': 'beam',
  'photon-geyser': 'beam',
  'simple-beam': 'hex',
  'fleur-cannon': 'beam',
  'dynamax-cannon': 'beam',
  eternabeam: 'beam',
  'electro-shot': 'beam',
};

const SPREAD_TARGETS: ReadonlySet<MoveTarget> = new Set([
  'all',
  'all-adjacent',
  'all-adjacent-foes',
  'allies',
]);
const SELF_TARGETS: ReadonlySet<MoveTarget> = new Set([
  'self',
  'adjacent-ally-or-self',
  'ally-side',
  'ally-team',
]);

function damagingArchetype(move: MoveRecord): BattleArchetype {
  if (SPREAD_TARGETS.has(move.target)) return 'burst';
  if (move.flags.includes('bullet')) return 'projectile';
  if (move.flags.includes('pulse')) return 'beam';
  if (move.category === 'physical') {
    return move.flags.includes('contact') ? 'strike' : 'projectile';
  }
  return 'stream';
}

/**
 * Resolve every move to exactly one of the 16 shared archetypes. Authored
 * overrides cover the named archetype families; the remainder is inferred
 * from effect kind, target, category and shared flags. No move is unmapped.
 */
export function moveArchetype(move: MoveRecord): BattleArchetype {
  const override = HANDLER_ARCHETYPE[move.id];
  if (override !== undefined) return override;
  const effect = move.effect;
  switch (effect.kind) {
    case 'multi-hit':
      return 'flurry';
    case 'drain':
      return 'drain';
    case 'self-switch':
      return 'pivot';
    case 'weather':
    case 'terrain':
    case 'hazard':
    case 'screen':
      return 'field';
    case 'heal':
      return 'aura';
    case 'bespoke': {
      const mapped = HANDLER_ARCHETYPE[effect.handlerId];
      if (mapped !== undefined) return mapped;
      if (move.category === 'status') {
        if (SELF_TARGETS.has(move.target)) return 'aura';
        return SPREAD_TARGETS.has(move.target) || move.target === 'foe-side'
          ? 'field'
          : 'hex';
      }
      return damagingArchetype(move);
    }
    case 'status':
      if (SELF_TARGETS.has(move.target)) return 'aura';
      return move.target === 'all' || move.target === 'foe-side'
        ? 'field'
        : 'hex';
    case 'stat-stage':
      return SELF_TARGETS.has(move.target) ? 'aura' : 'hex';
    case 'forced-switch':
      if (move.category === 'status') return 'field';
      return damagingArchetype(move);
    case 'secondary':
    case 'damage':
    case 'recoil':
      return damagingArchetype(move);
  }
}

export interface BattleBeatAnimation {
  readonly kind:
    | 'archetype'
    | 'encounter'
    | 'trainer'
    | 'send-out'
    | 'withdraw'
    | 'faint'
    | 'pulse'
    | 'form-change'
    | 'exit'
    | 'victory'
    | 'ball-throw'
    | 'ball-shake'
    | 'catch-critical'
    | 'catch'
    | 'catch-break';
  readonly durationMs: number;
  readonly archetype?: BattleArchetype;
  readonly side?: BattleSideId;
  readonly moveId?: string;
  readonly formKey?: string;
  readonly ballId?: string;
  readonly hits?: number;
  readonly shakes?: number;
  readonly type?: string;
}

export interface BattleSoundCue {
  readonly kind: 'sfx' | 'cry' | 'stinger';
  /** Asset id for `sfx`/`stinger`; form key for `cry`. */
  readonly id: string;
  readonly atMs: number;
}

export interface BattlePresentationBeat {
  readonly kind: BattleEventKind | 'progress';
  readonly message: string | null;
  readonly speaker: 'battle' | 'progress';
  readonly animation: BattleBeatAnimation | null;
  readonly cues: readonly BattleSoundCue[];
  /** Readout-only hold (HP bar, chip highlight) before the next beat. */
  readonly holdMs: number;
}

export interface BattleBeatContext {
  readonly state: BattleState;
  readonly content: BattleContent;
  readonly reducedMotion: boolean;
}

function activeFormKey(
  state: BattleState,
  side: BattleSideId,
): string | undefined {
  return state[side].party[state[side].activeIndex]?.formKey;
}

function moveAnimation(
  move: MoveRecord | undefined,
  reducedMotion: boolean,
): BattleBeatAnimation {
  const archetype = move === undefined ? 'strike' : moveArchetype(move);
  const hits =
    move?.effect.kind === 'multi-hit' ? Math.max(2, move.effect.min) : 2;
  return {
    kind: 'archetype',
    archetype,
    durationMs: archetypeDurationMs(archetype, reducedMotion, hits),
  };
}

function beatForEvent(
  event: BattleEvent,
  context: BattleBeatContext,
): BattlePresentationBeat {
  const { state, content, reducedMotion } = context;
  const feedback = eventFeedback(event);
  const message = feedback.channels.includes('message')
    ? eventMessage(event) ?? null
    : null;
  const cues: BattleSoundCue[] = [];
  let animation: BattleBeatAnimation | null = null;
  let holdMs = 0;

  switch (event.kind) {
    case 'wild-appeared':
      animation = {
        kind: 'encounter',
        durationMs: timingMs(BATTLE_TIMING.encounter, reducedMotion),
      };
      cues.push({ kind: 'sfx', id: 'sfx:encounter-whoosh', atMs: 0 });
      break;
    case 'trainer-intro':
      animation = {
        kind: 'trainer',
        durationMs: timingMs(BATTLE_TIMING.trainer, reducedMotion),
      };
      break;
    case 'sent-out':
      animation = {
        kind: 'send-out',
        durationMs: timingMs(BATTLE_TIMING.sendOut, reducedMotion),
        side: event.side,
        formKey: event.formKey,
      };
      cues.push({ kind: 'cry', id: event.formKey, atMs: 0 });
      break;
    case 'withdrawn':
      animation = {
        kind: 'withdraw',
        durationMs: timingMs(BATTLE_TIMING.withdraw, reducedMotion),
        side: event.side,
      };
      break;
    case 'move-used': {
      const move = content.moves[event.moveId];
      animation = {
        ...moveAnimation(move, reducedMotion),
        side: event.side,
        moveId: event.moveId,
        ...(move === undefined ? {} : { type: move.type }),
      };
      if (animation.archetype !== undefined) {
        cues.push({
          kind: 'sfx',
          id: BATTLE_ARCHETYPE_SFX[animation.archetype],
          atMs: 0,
        });
      }
      if (move !== undefined && move.basePower !== null && move.basePower > 0) {
        cues.push({
          kind: 'sfx',
          id: 'sfx:hit',
          atMs: animation.durationMs,
        });
      }
      break;
    }
    case 'multi-hit':
      animation = {
        kind: 'archetype',
        archetype: 'flurry',
        durationMs: archetypeDurationMs('flurry', reducedMotion, event.hits),
        hits: event.hits,
      };
      break;
    case 'ability-activated':
    case 'item-activated':
      animation = {
        kind: 'pulse',
        durationMs: timingMs(BATTLE_TIMING.pulse, reducedMotion),
        side: event.side,
      };
      break;
    case 'weather-set':
    case 'terrain-set':
    case 'hazard-set':
    case 'screen-set':
      animation = {
        kind: 'archetype',
        archetype: 'field',
        durationMs: archetypeDurationMs('field', reducedMotion),
      };
      break;
    case 'faint': {
      animation = {
        kind: 'faint',
        durationMs: timingMs(BATTLE_TIMING.faint, reducedMotion),
        side: event.side,
      };
      const formKey = activeFormKey(state, event.side);
      cues.push({ kind: 'sfx', id: 'sfx:faint', atMs: 0 });
      if (formKey !== undefined) {
        cues.push({ kind: 'cry', id: formKey, atMs: 0 });
      }
      break;
    }
    case 'form-changed':
      animation = { kind: 'form-change', durationMs: 0, side: event.side };
      break;
    case 'unique-retreat':
      animation = {
        kind: 'exit',
        durationMs: timingMs(BATTLE_TIMING.exit, reducedMotion),
      };
      break;
    case 'trainer-defeated':
      animation = { kind: 'victory', durationMs: 0 };
      break;
    case 'ball-thrown':
      animation = {
        kind: 'ball-throw',
        durationMs: timingMs(BATTLE_TIMING.catchThrow, reducedMotion),
        ballId: event.ballId,
      };
      cues.push({ kind: 'sfx', id: 'sfx:ball-throw', atMs: 0 });
      break;
    case 'catch-critical':
      animation = {
        kind: 'catch-critical',
        durationMs: timingMs(BATTLE_TIMING.catchCriticalStars, reducedMotion),
      };
      // The first-build SFX set has no dedicated critical star cue; the
      // confirm chime is the distinct, already-shipped stand-in.
      cues.push({ kind: 'sfx', id: 'sfx:confirm', atMs: 0 });
      break;
    case 'catch-shakes':
      animation = {
        kind: 'ball-shake',
        durationMs:
          event.shakes *
          timingMs(BATTLE_TIMING.catchShake, reducedMotion),
        shakes: event.shakes,
      };
      for (let index = 0; index < event.shakes; index += 1) {
        cues.push({
          kind: 'sfx',
          id: 'sfx:ball-shake',
          atMs: index * timingMs(BATTLE_TIMING.catchShake, reducedMotion),
        });
      }
      break;
    case 'catch-succeeded':
      animation = {
        kind: 'catch',
        durationMs: timingMs(BATTLE_TIMING.catchClickStars, reducedMotion),
        ballId: event.ballId,
      };
      cues.push({ kind: 'sfx', id: 'sfx:ball-catch', atMs: 0 });
      break;
    case 'catch-failed':
      animation = {
        kind: 'catch-break',
        durationMs: timingMs(BATTLE_TIMING.catchBreak, reducedMotion),
        ballId: event.ballId,
      };
      cues.push({ kind: 'sfx', id: 'sfx:ball-break', atMs: 0 });
      break;
    default:
      break;
  }

  if (feedback.channels.includes('readout')) {
    if (event.kind === 'damage' || event.kind === 'heal') {
      holdMs = timingMs(BATTLE_TIMING.hpBar, reducedMotion);
    } else if (
      event.kind === 'stat-stage' ||
      event.kind === 'status-applied' ||
      event.kind === 'status-cured' ||
      event.kind === 'weather-set' ||
      event.kind === 'weather-end' ||
      event.kind === 'terrain-set' ||
      event.kind === 'terrain-end' ||
      event.kind === 'hazard-set' ||
      event.kind === 'hazard-cleared' ||
      event.kind === 'screen-set' ||
      event.kind === 'screen-end'
    ) {
      holdMs = timingMs(BATTLE_TIMING.chip, reducedMotion);
    }
  }

  return {
    kind: event.kind,
    message,
    speaker: 'battle',
    animation,
    cues,
    holdMs,
  };
}

/** Turn one settled event batch into the ordered beat stream (#29). */
export function buildBattleBeats(
  events: readonly BattleEvent[],
  context: BattleBeatContext,
): BattlePresentationBeat[] {
  return events.map((event) => beatForEvent(event, context));
}

/** Post-battle progression lines use the fixed Progress log label (#44). */
export function buildProgressBeats(
  lines: readonly ProgressionLine[],
): BattlePresentationBeat[] {
  return lines.map((line) => ({
    kind: 'progress' as const,
    message: line.message,
    speaker: 'progress' as const,
    animation: null,
    cues:
      line.kind === 'level-up'
        ? [{ kind: 'sfx' as const, id: 'sfx:level-up', atMs: 0 }]
        : line.kind === 'move-learned' || line.kind === 'move-replaced'
          ? [{ kind: 'sfx' as const, id: 'sfx:confirm', atMs: 0 }]
          : [],
    holdMs: 0,
  }));
}
