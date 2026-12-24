/**
 * Tiny typed external store. UI reads it through `useSyncExternalStore` and
 * dispatches semantic commands; no Redux/Zustand/XState dependency.
 */
export interface Store<S> {
  getState(): S;
  setState(next: S | ((current: S) => S)): void;
  subscribe(listener: () => void): () => void;
}

export function createStore<S>(initialState: S): Store<S> {
  let state = initialState;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    setState: (next) => {
      const resolved =
        typeof next === 'function'
          ? (next as (current: S) => S)(state)
          : next;
      if (Object.is(resolved, state)) return;
      state = resolved;
      for (const listener of [...listeners]) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export interface CommandOutcome<S, E> {
  readonly state: S;
  readonly effects: readonly E[];
}

export interface CommandStore<S, C, E> {
  readonly store: Store<S>;
  /** Pure reduce; returns the effects the caller must interpret. */
  dispatch(command: C): readonly E[];
}

export function createCommandStore<S, C, E>(
  initialState: S,
  reduce: (state: S, command: C) => CommandOutcome<S, E>,
): CommandStore<S, C, E> {
  const store = createStore(initialState);
  return {
    store,
    dispatch: (command) => {
      const current = store.getState();
      const outcome = reduce(current, command);
      if (!Object.is(outcome.state, current)) store.setState(outcome.state);
      return outcome.effects;
    },
  };
}
