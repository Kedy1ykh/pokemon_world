import type {
  BattleCategory,
  BattleScreen,
  BattleSideId,
  ScreenTurns,
} from './types';

export const DEFAULT_SCREEN_TURNS = 5;

export const SCREEN_IDS: readonly BattleScreen[] = [
  'reflect',
  'light-screen',
  'aurora-veil',
];

export const SCREEN_LABELS: Readonly<Record<BattleScreen, string>> = {
  reflect: 'Reflect',
  'light-screen': 'Light Screen',
  'aurora-veil': 'Aurora Veil',
};

export function emptyScreens(): ScreenTurns {
  return {
    reflect: 0,
    'light-screen': 0,
    'aurora-veil': 0,
  };
}

export function screenSetMessage(
  screen: BattleScreen,
  side: BattleSideId,
): string {
  const team = side === 'opponent' ? 'the opposing team' : 'your team';
  if (screen === 'reflect') {
    return `Reflect raised ${team}'s Defense!`;
  }
  if (screen === 'light-screen') {
    return `Light Screen raised ${team}'s Sp. Def!`;
  }
  return `Aurora Veil made ${team} stronger against physical and special moves!`;
}

export function screenEndMessage(screen: BattleScreen): string {
  return `${SCREEN_LABELS[screen]} wore off!`;
}

export function screenAppliesTo(
  screen: BattleScreen,
  category: BattleCategory,
): boolean {
  if (screen === 'reflect') return category === 'physical';
  if (screen === 'light-screen') return category === 'special';
  return true;
}
