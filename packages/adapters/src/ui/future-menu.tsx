import type { ReactElement } from 'react';
import { MenuFrame } from './menu-frame';
import { UI_STRINGS } from './strings';
import type { MenuScreenProps } from './types';

/** Unimplemented pause entries stay inert until their owning ticket lands. */
export function FutureMenuScreen({
  screen,
  dispatch,
}: MenuScreenProps & { readonly screen: string }): ReactElement {
  return (
    <MenuFrame
      screen={screen}
      heading={UI_STRINGS.menus.future.heading}
      dispatch={dispatch}
    >
      <p className="pw-intro">{UI_STRINGS.menus.future.body}</p>
    </MenuFrame>
  );
}
