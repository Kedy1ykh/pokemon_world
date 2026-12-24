import { canonicalJson } from '../canonical-json';
import type { BattleEvent, BattleEventKind } from './types';

export const BATTLE_MESSAGE_LOG_LABEL = 'Battle';

export type BattleFeedbackChannel = 'message' | 'readout' | 'animation';

export interface BattleEventFeedback {
  /**
   * Every event maps to at least one of the accepted feedback channels:
   * canonical message line, persistent readout update, or stage animation.
   */
  readonly channels: readonly BattleFeedbackChannel[];
  /** Presentation hint; move-used defers to the move's archetype mapping. */
  readonly animation?: string;
}

/**
 * Exhaustive mapping for every battle event kind to the #29 feedback
 * vocabulary. A missing entry is a type error, and the table is table-tested.
 */
export const BATTLE_EVENT_FEEDBACK: Readonly<
  Record<BattleEventKind, BattleEventFeedback>
> = {
  'wild-appeared': { channels: ['message', 'animation'], animation: 'encounter' },
  'trainer-intro': { channels: ['message', 'animation'], animation: 'trainer' },
  'sent-out': { channels: ['message', 'animation'], animation: 'send-out' },
  withdrawn: { channels: ['message', 'animation'], animation: 'withdraw' },
  'move-used': { channels: ['message', 'animation'], animation: 'move' },
  'move-blocked': { channels: ['message'] },
  'move-missed': { channels: ['message'] },
  'move-failed': { channels: ['message'] },
  'move-immune': { channels: ['message'] },
  'critical-hit': { channels: ['message'] },
  effectiveness: { channels: ['message'] },
  damage: { channels: ['readout'] },
  heal: { channels: ['readout'] },
  'pp-spent': { channels: ['readout'] },
  'multi-hit': { channels: ['message', 'animation'], animation: 'flurry' },
  recoil: { channels: ['message'] },
  'status-applied': { channels: ['message', 'readout'] },
  'status-cured': { channels: ['message', 'readout'] },
  'stat-stage': { channels: ['message', 'readout'] },
  'ability-activated': { channels: ['message', 'animation'], animation: 'pulse' },
  'item-activated': { channels: ['message', 'animation'], animation: 'pulse' },
  'item-consumed': { channels: ['readout'] },
  'bag-item-used': { channels: ['message'] },
  'weather-set': { channels: ['message', 'readout', 'animation'], animation: 'field' },
  'weather-end': { channels: ['message', 'readout'] },
  'terrain-set': { channels: ['message', 'readout', 'animation'], animation: 'field' },
  'terrain-end': { channels: ['message', 'readout'] },
  'hazard-set': { channels: ['message', 'readout', 'animation'], animation: 'field' },
  'hazard-cleared': { channels: ['message', 'readout'] },
  'screen-set': { channels: ['message', 'readout', 'animation'], animation: 'field' },
  'screen-end': { channels: ['message', 'readout'] },
  'side-effect-set': { channels: ['readout'] },
  'side-effect-ended': { channels: ['readout'] },
  faint: { channels: ['message', 'animation'], animation: 'faint' },
  'form-changed': { channels: ['message', 'animation'], animation: 'form-change' },
  'shift-prompt': { channels: ['message'] },
  'run-succeeded': { channels: ['message'] },
  'run-failed': { channels: ['message'] },
  'ball-thrown': { channels: ['animation'], animation: 'ball-throw' },
  'catch-critical': { channels: ['message', 'animation'], animation: 'catch' },
  'catch-shakes': { channels: ['animation', 'readout'], animation: 'ball-shake' },
  'catch-succeeded': { channels: ['message', 'animation'], animation: 'catch' },
  'catch-failed': { channels: ['message', 'animation'], animation: 'catch-break' },
  'pokedex-registered': { channels: ['message', 'readout'] },
  'sent-to-storage': { channels: ['message', 'readout'] },
  'unique-retreat': { channels: ['message', 'animation'], animation: 'exit' },
  'trainer-defeated': { channels: ['message', 'animation'], animation: 'victory' },
  'prize-money': { channels: ['message', 'readout'] },
  defeat: { channels: ['message'] },
  'action-rejected': { channels: ['message'] },
  message: { channels: ['message'] },
};

export function eventFeedback(event: BattleEvent): BattleEventFeedback {
  return BATTLE_EVENT_FEEDBACK[event.kind];
}

export function eventMessage(event: BattleEvent): string | undefined {
  if ('message' in event && typeof event.message === 'string') {
    return event.message;
  }
  return undefined;
}

/** Ordered canonical message lines for the battle box and Message Log. */
export function transcriptMessages(events: readonly BattleEvent[]): string[] {
  const messages: string[] = [];
  for (const event of events) {
    const message = eventMessage(event);
    if (message !== undefined) messages.push(message);
  }
  return messages;
}

/** Stable, key-sorted serialization used for golden transcript fixtures. */
export function serializeTranscript(events: readonly BattleEvent[]): string {
  return canonicalJson(events);
}
