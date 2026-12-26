import type { MoveRecord } from '../../../content';
import { CANNOT_BE_SUPPRESSED_ABILITY_IDS } from '../../ability-suppression';
import { BATTLE_STAT_KEYS } from '../../stages';
import { usableBenchIndexes } from '../../state';
import type { BattleSideId, Combatant } from '../../types';
import type { BattleHandlerContext } from '../context';
import type { BattleHandlerImplementation } from '../registry';
import { moveMakesContact } from './move-helpers';

/** M2-05/06/07 remaining ability handlers for batch ability-c2 (issue #109). */

/**
 * Abilities carrying Showdown's `notrace` flag. Trace cannot copy them, and
 * `cantsuppress` abilities are also excluded because Showdown's `setAbility`
 * refuses to install them.
 */
const UNTRACEABLE_ABILITY_IDS: ReadonlySet<string> = new Set([
  'as-one-glastrier',
  'as-one-spectrier',
  'battle-bond',
  'comatose',
  'commander',
  'disguise',
  'embody-aspect-cornerstone',
  'embody-aspect-hearthflame',
  'embody-aspect-teal',
  'embody-aspect-wellspring',
  'flower-gift',
  'forecast',
  'hunger-switch',
  'ice-face',
  'illusion',
  'imposter',
  'multitype',
  'neutralizing-gas',
  'poison-puppeteer',
  'power-construct',
  'power-of-alchemy',
  'protosynthesis',
  'quark-drive',
  'receiver',
  'rks-system',
  'schooling',
  'shields-down',
  'stance-change',
  'teraform-zero',
  'tera-shell',
  'tera-shift',
  'trace',
  'zen-mode',
  'zero-to-hero',
]);

/** Abilities carrying Showdown's `failskillswap` flag (Wandering Spirit). */
const FAIL_SKILL_SWAP_ABILITY_IDS: ReadonlySet<string> = new Set([
  'as-one-glastrier',
  'as-one-spectrier',
  'battle-bond',
  'comatose',
  'commander',
  'disguise',
  'embody-aspect-cornerstone',
  'embody-aspect-hearthflame',
  'embody-aspect-teal',
  'embody-aspect-wellspring',
  'hunger-switch',
  'ice-face',
  'illusion',
  'multitype',
  'neutralizing-gas',
  'poison-puppeteer',
  'power-construct',
  'protosynthesis',
  'quark-drive',
  'rks-system',
  'schooling',
  'shields-down',
  'stance-change',
  'teraform-zero',
  'tera-shell',
  'tera-shift',
  'wonder-guard',
  'zen-mode',
  'zero-to-hero',
]);

function isUsable(combatant: Combatant): boolean {
  return !combatant.fainted && combatant.hp > 0;
}

function abilityTitle(
  context: BattleHandlerContext,
  side: BattleSideId,
): string {
  const active = context.active(side);
  return context.content.abilities[active.abilityId]?.name ?? active.abilityId;
}

function announce(
  context: BattleHandlerContext,
  side: BattleSideId = context.side,
): void {
  context.activateAbility(
    side,
    `${context.name(context.active(side))}'s ${abilityTitle(context, side)}!`,
  );
}

/** Half-trigger predicate: crossed from above half to at or below half. */
function crossesHalf(amount: number, remainingHp: number, maxHp: number): boolean {
  if (remainingHp <= 0) return false;
  if (remainingHp * 2 > maxHp) return false;
  return (remainingHp + amount) * 2 > maxHp;
}

function defenseStatFor(
  modifiers: {
    readonly defensiveStat: 'def' | 'spd' | null;
    readonly category: string;
  },
): 'def' | 'spd' {
  return (
    modifiers.defensiveStat ??
    (modifiers.category === 'physical' ? 'def' : 'spd')
  );
}

/** Grants the Charge effect exactly as Electromorphosis does. */
function grantCharge(context: BattleHandlerContext): void {
  context.setVolatile(context.side, {
    id: 'charge',
    handlerId: 'charge',
    sourceSide: context.side,
    sourceMoveId: 'charge',
  });
}

function hasTailwind(context: BattleHandlerContext): boolean {
  return context.state[context.side].effects.some(
    (effect) => effect.id === 'tailwind',
  );
}

function isTraceableAbility(abilityId: string): boolean {
  if (abilityId === 'no-ability' || abilityId === 'noability') return false;
  if (UNTRACEABLE_ABILITY_IDS.has(abilityId)) return false;
  if (CANNOT_BE_SUPPRESSED_ABILITY_IDS.has(abilityId)) return false;
  return true;
}

/**
 * Wandering Spirit's Skill Swap between the contact attacker and its holder.
 * The holder may already be marked fainted by the engine while Showdown's
 * `onDamagingHit` still swaps the attacker's ability, so the faint path skips
 * the holder-usability gate but still respects Ability Shield.
 */
function swapWanderingSpiritAbilities(
  context: BattleHandlerContext,
  attackerSide: BattleSideId,
  holderFainted: boolean,
): void {
  if (attackerSide === context.side) return;
  const attacker = context.active(attackerSide);
  const holder = context.active(context.side);
  if (!isUsable(attacker)) return;
  if (!holderFainted && !isUsable(holder)) return;
  const attackerAbility = attacker.abilityId;
  const holderAbility = holder.abilityId;
  if (attackerAbility === holderAbility) return;
  if (
    FAIL_SKILL_SWAP_ABILITY_IDS.has(attackerAbility) ||
    FAIL_SKILL_SWAP_ABILITY_IDS.has(holderAbility)
  ) {
    return;
  }
  if (!context.canChangeAbility(attackerSide, holderAbility)) return;
  if (!holderFainted) {
    if (!context.canChangeAbility(context.side, attackerAbility)) return;
  } else if (holder.heldItemId === 'ability-shield') {
    return;
  }
  announce(context);
  attacker.abilityId = holderAbility;
  holder.abilityId = attackerAbility;
  context.message(
    `${context.name(attacker)} and ${context.name(holder)} swapped Abilities!`,
  );
  // Showdown's skillSwap starts both newly acquired abilities. Wandering
  // Spirit itself has no start behavior, but the attacker's old ability may.
  context.refreshAbility(context.side);
  context.refreshAbility(attackerSide);
}

function contactMoveFor(
  context: BattleHandlerContext,
  move: MoveRecord | undefined,
  sourceSide: BattleSideId,
): boolean {
  const source = context.active(sourceSide);
  if (!isUsable(source)) return false;
  return moveMakesContact(
    source,
    move,
    context.currentMove?.modifiers,
  );
}

export const BATTLE_ABILITY_HANDLERS_M2_C2: readonly BattleHandlerImplementation[] = [
  {
    kind: 'ability',
    handlerId: 'swarm',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.type !== 'bug') return;
        if (event.attacker.hp * 3 > event.attacker.maxHp) return;
        event.damage.attack = Math.floor(event.damage.attack * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'swift-swim',
    hooks: {
      'modify-speed': (context, event) => {
        if (context.effectiveWeather() === 'rain') event.speed *= 2;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'sword-of-ruin',
    hooks: {
      'switch-in': (context) => announce(context),
      'modify-damage': (context, event) => {
        if (defenseStatFor(event.current.modifiers) !== 'def') return;
        if (context.hasAbility(event.current.targetSide, 'sword-of-ruin')) {
          return;
        }
        event.damage.defense = Math.floor(event.damage.defense * 0.75);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'tablets-of-ruin',
    hooks: {
      'switch-in': (context) => announce(context),
      'modify-damage': (context, event) => {
        if (event.current.modifiers.category !== 'physical') return;
        if (context.hasAbility(event.current.side, 'tablets-of-ruin')) {
          return;
        }
        event.damage.attack = Math.floor(event.damage.attack * 0.75);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'tangling-hair',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        const move = event.move ?? event.current?.move;
        if (!contactMoveFor(context, move, event.sourceSide)) return;
        announce(context);
        context.changeStages(event.sourceSide, { spe: -1 }, {
          sourceSide: context.side,
        });
      },
      'faint': (context, event) => {
        if (event.source !== 'move') return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        if (!contactMoveFor(context, event.move, event.sourceSide)) return;
        announce(context);
        context.changeStages(event.sourceSide, { spe: -1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'tera-shift',
    switchInPriority: 2,
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (active.speciesId !== 'terapagos') return;
        if (active.formKey === 'terapagos-terastal') return;
        announce(context);
        context.changeForm(context.side, 'terapagos-terastal');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'teravolt',
    hooks: {
      'switch-in': (context) => announce(context),
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        context.suppressTargetAbility();
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'thermal-exchange',
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (active.status !== 'brn') return;
        announce(context);
        context.cureStatus(context.side);
      },
      'check-status': (context, event) => {
        if (event.status !== 'brn') return;
        event.blocked = true;
        announce(context);
      },
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        const type = event.current?.modifiers.type ?? event.move?.type;
        if (type !== 'fire') return;
        announce(context);
        context.changeStages(context.side, { atk: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'tinted-lens',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.damage.typeEffectiveness >= 1) return;
        event.damage.finalMultiplier *= 2;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'torrent',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.type !== 'water') return;
        if (event.attacker.hp * 3 > event.attacker.maxHp) return;
        event.damage.attack = Math.floor(event.damage.attack * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'tough-claws',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (!event.current.modifiers.contact) return;
        event.damage.power = Math.floor((event.damage.power * 5325) / 4096);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'toxic-boost',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.category !== 'physical') return;
        if (event.attacker.status !== 'psn' && event.attacker.status !== 'tox') {
          return;
        }
        event.damage.power = Math.floor(event.damage.power * 1.5);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'toxic-chain',
    hooks: {
      'move-end': (context, event) => {
        const current = event.current;
        if (context.side !== current.side) return;
        if (!current.hit || current.hitSubstitute) return;
        if (current.damageDealt <= 0) return;
        const targetSide = current.targetSide;
        if (targetSide === context.side) return;
        const target = context.active(targetSide);
        if (!isUsable(target)) return;
        if (target.status !== null) return;
        if (context.hasAbility(targetSide, 'shield-dust')) return;
        if (target.heldItemId === 'covert-cloak') return;
        if (context.rng.nextInt(100) >= 30) return;
        announce(context);
        context.applyStatus(targetSide, 'tox', { sourceSide: context.side });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'toxic-debris',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        const category =
          event.current?.modifiers.category ?? event.move?.category;
        if (category !== 'physical') return;
        const sourceSide = event.sourceSide;
        if (sourceSide === undefined || sourceSide === context.side) return;
        if (context.state[sourceSide].hazards['toxic-spikes'] >= 2) return;
        announce(context);
        context.addHazard(sourceSide, 'toxic-spikes');
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'trace',
    hooks: {
      'switch-in': (context) => {
        const holder = context.active(context.side);
        const targetSide = context.opponent(context.side);
        const target = context.active(targetSide);
        if (!isUsable(holder) || !isUsable(target)) return;
        if (!isTraceableAbility(target.abilityId)) return;
        if (!context.canChangeAbility(context.side, target.abilityId)) return;
        announce(context);
        holder.abilityId = target.abilityId;
        const abilityName =
          context.content.abilities[target.abilityId]?.name ?? target.abilityId;
        context.message(
          `${context.name(holder)} traced ${context.name(target)}'s ${abilityName}!`,
        );
        // Showdown's setAbility starts the copied ability immediately.
        context.refreshAbility(context.side);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'transistor',
    hooks: {
      'modify-damage': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.current.modifiers.type !== 'electric') return;
        event.damage.attack = Math.floor((event.damage.attack * 5325) / 4096);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'truant',
    hooks: {
      'switch-in': (context) => {
        context.removeVolatile(context.side, 'truant');
      },
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        if (event.flags.preventMove) return;
        const active = context.active(context.side);
        if (!isUsable(active)) return;
        // Showdown's sleep/freeze checks run before Truant's BeforeMove.
        if (
          active.status === 'slp' &&
          event.move.id !== 'snore' &&
          event.move.id !== 'sleep-talk'
        ) {
          return;
        }
        if (
          active.status === 'frz' &&
          !event.move.flags.includes('defrost')
        ) {
          return;
        }
        if (context.removeVolatile(context.side, 'truant')) {
          event.flags.preventMove = true;
          context.emit({
            kind: 'move-blocked',
            side: context.side,
            reason: 'truant',
            moveId: event.move.id,
            message: `${context.name(active)} is loafing around!`,
          });
          return;
        }
        context.setVolatile(context.side, { id: 'truant' });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'turboblaze',
    hooks: {
      'switch-in': (context) => announce(context),
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        context.suppressTargetAbility();
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'unseen-fist',
    hooks: {
      'move-start': (context, event) => {
        if (context.side !== event.current.side) return;
        if (!event.current.modifiers.contact) return;
        event.modifiers.ignoreProtect = true;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'vessel-of-ruin',
    hooks: {
      'switch-in': (context) => announce(context),
      'modify-damage': (context, event) => {
        if (event.current.modifiers.category !== 'special') return;
        if (context.hasAbility(event.current.side, 'vessel-of-ruin')) {
          return;
        }
        event.damage.attack = Math.floor(event.damage.attack * 0.75);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'victory-star',
    hooks: {
      'modify-accuracy': (context, event) => {
        if (context.side !== event.current.side) return;
        event.accuracy *= 4506 / 4096;
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'volt-absorb',
    hooks: {
      'move-immunity': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.side === context.side) return;
        if (event.current.modifiers.type !== 'electric') return;
        event.immune = true;
        event.silent = true;
        announce(context);
        const active = context.active(context.side);
        context.applyHeal(
          context.side,
          Math.max(1, Math.floor(active.maxHp / 4)),
          { source: 'ability' },
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'wandering-spirit',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        const move = event.move ?? event.current?.move;
        if (!contactMoveFor(context, move, event.sourceSide)) return;
        swapWanderingSpiritAbilities(context, event.sourceSide, false);
      },
      'faint': (context, event) => {
        if (event.source !== 'move') return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        const source = context.active(event.sourceSide);
        if (!isUsable(source)) return;
        if (!moveMakesContact(source, event.move, context.currentMove?.modifiers)) {
          return;
        }
        swapWanderingSpiritAbilities(context, event.sourceSide, true);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'water-absorb',
    hooks: {
      'move-immunity': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.side === context.side) return;
        if (event.current.modifiers.type !== 'water') return;
        event.immune = true;
        event.silent = true;
        announce(context);
        const active = context.active(context.side);
        context.applyHeal(
          context.side,
          Math.max(1, Math.floor(active.maxHp / 4)),
          { source: 'ability' },
        );
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'water-bubble',
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (active.status !== 'brn') return;
        announce(context);
        context.cureStatus(context.side);
      },
      'check-status': (context, event) => {
        if (event.status !== 'brn') return;
        event.blocked = true;
        announce(context);
      },
      'modify-damage': (context, event) => {
        const type = event.current.modifiers.type;
        if (
          context.side === event.current.targetSide &&
          type === 'fire'
        ) {
          event.damage.attack = Math.floor(event.damage.attack * 0.5);
          return;
        }
        if (context.side === event.current.side && type === 'water') {
          event.damage.attack = Math.floor(event.damage.attack * 2);
        }
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'water-compaction',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        const type = event.current?.modifiers.type ?? event.move?.type;
        if (type !== 'water') return;
        announce(context);
        context.changeStages(context.side, { def: 2 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'water-veil',
    hooks: {
      'switch-in': (context) => {
        const active = context.active(context.side);
        if (active.status !== 'brn') return;
        announce(context);
        context.cureStatus(context.side);
      },
      'check-status': (context, event) => {
        if (event.status !== 'brn') return;
        event.blocked = true;
        announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'weak-armor',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        const category =
          event.current?.modifiers.category ?? event.move?.category;
        if (category !== 'physical') return;
        announce(context);
        context.changeStages(context.side, { def: -1, spe: 2 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'white-smoke',
    hooks: {
      'stat-stage': (context, event) => {
        if (event.sourceSide === context.side) return;
        let blocked = false;
        for (const stat of BATTLE_STAT_KEYS) {
          const delta = event.boosts[stat];
          if (delta === undefined || delta >= 0) continue;
          delete event.boosts[stat];
          blocked = true;
        }
        if (blocked) announce(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'wimp-out',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source === 'hazard' || event.source === 'confusion') return;
        if (!crossesHalf(event.amount, event.remainingHp, event.maxHp)) {
          return;
        }
        const holder = context.active(context.side);
        if (!isUsable(holder)) return;
        if (usableBenchIndexes(context.state, context.side).length === 0) {
          return;
        }
        announce(context);
        context.requestSwitchOut(context.side);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'wind-power',
    hooks: {
      'after-damage': (context, event) => {
        if (event.source !== 'move' || event.amount <= 0) return;
        if (event.sourceSide === undefined || event.sourceSide === context.side) {
          return;
        }
        const move = event.move ?? event.current?.move;
        if (!move?.flags.includes('wind')) return;
        announce(context);
        grantCharge(context);
      },
      'side-effect-start': (context, event) => {
        if (event.effectId !== 'tailwind') return;
        announce(context);
        grantCharge(context);
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'wind-rider',
    hooks: {
      'switch-in': (context) => {
        if (!hasTailwind(context)) return;
        announce(context);
        context.changeStages(context.side, { atk: 1 }, {
          sourceSide: context.side,
        });
      },
      'move-immunity': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.side === context.side) return;
        if (!event.move.flags.includes('wind')) return;
        event.immune = true;
        event.silent = true;
        announce(context);
        context.changeStages(context.side, { atk: 1 }, {
          sourceSide: context.side,
        });
      },
      'side-effect-start': (context, event) => {
        if (event.effectId !== 'tailwind') return;
        announce(context);
        context.changeStages(context.side, { atk: 1 }, {
          sourceSide: context.side,
        });
      },
    },
  },
  {
    kind: 'ability',
    handlerId: 'wonder-guard',
    hooks: {
      'move-immunity': (context, event) => {
        if (context.side !== event.current.targetSide) return;
        if (event.current.side === context.side) return;
        if (event.current.modifiers.category === 'status') return;
        if (event.move.id === 'struggle') return;
        if (
          context.typeEffectiveness(
            event.current.modifiers.type,
            context.side,
          ) > 1
        ) {
          return;
        }
        event.immune = true;
        event.silent = false;
        event.message = `${context.name(context.active(context.side))}'s ${abilityTitle(context, context.side)}!`;
      },
    },
  },
];
