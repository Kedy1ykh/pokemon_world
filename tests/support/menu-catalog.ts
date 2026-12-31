import type { MenuCatalog, MenuItemInfo } from '@pokeworld/application';

function item(
  id: string,
  name: string,
  overrides: Partial<MenuItemInfo> = {},
): MenuItemInfo {
  return {
    id,
    name,
    holdable: false,
    consumable: true,
    ball: false,
    tm: false,
    ...overrides,
  };
}

export const TEST_MENU_ITEM_IDS = [
  'potion',
  'super-potion',
  'antidote',
  'revive',
  'x-attack',
  'poke-ball',
  'great-ball',
  'master-ball',
  'leftovers',
  'miracle-seed',
  'fire-stone',
  'pokedex',
  'sitrus-berry',
] as const;

/** Display facts matching the synthetic game content used by menu tests. */
export function testMenuCatalog(): MenuCatalog {
  const items: Record<string, MenuItemInfo> = {
    potion: item('potion', 'Potion'),
    'super-potion': item('super-potion', 'Super Potion'),
    antidote: item('antidote', 'Antidote'),
    revive: item('revive', 'Revive'),
    'x-attack': item('x-attack', 'X Attack'),
    'poke-ball': item('poke-ball', 'Poké Ball', { ball: true }),
    'great-ball': item('great-ball', 'Great Ball', { ball: true }),
    'master-ball': item('master-ball', 'Master Ball', { ball: true }),
    leftovers: item('leftovers', 'Leftovers', {
      holdable: true,
      consumable: false,
    }),
    'miracle-seed': item('miracle-seed', 'Miracle Seed', {
      holdable: true,
      consumable: false,
    }),
    'fire-stone': item('fire-stone', 'Fire Stone'),
    pokedex: item('pokedex', 'Pokédex', {
      holdable: false,
      consumable: false,
    }),
    'sitrus-berry': item('sitrus-berry', 'Sitrus Berry', {
      holdable: true,
      consumable: true,
    }),
  };
  return {
    contentVersion: `sha256-${'a'.repeat(64)}`,
    items,
    abilities: {
      'ability-a': { id: 'ability-a', name: 'Ability A' },
      'ability-b': { id: 'ability-b', name: 'Ability B' },
    },
    sprites: {},
    itemIconUrls: Object.fromEntries(
      TEST_MENU_ITEM_IDS.map((id) => [id, `/test-item-icons/${id}.png`]),
    ),
    itemIconUrl: '/test-item-icons.png',
    itemIconCells: {
      potion: 0,
      'super-potion': 1,
      antidote: 4,
      revive: 10,
      'poke-ball': 16,
      'great-ball': 17,
      'master-ball': 19,
      'x-attack': 20,
      'miracle-seed': 27,
    },
    fontUrl: null,
    skin: {
      panelUrl: '/test-panel.png',
      buttonUrl: '/test-button.png',
      buttonPrimaryUrl: '/test-button-primary.png',
      buttonDangerUrl: '/test-button-danger.png',
    },
    shops: {},
    sellPrices: {},
  };
}

export function menuTestItemIds(): string[] {
  return [...TEST_MENU_ITEM_IDS];
}
