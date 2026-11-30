// Reads/writes the persisted load inventory from the app store when there is
// one; otherwise (a component rendered without <Provider>, e.g. an isolated
// test or a store built without the slice) falls back to local state driven by
// the same reducer, so the calculator always works.
import { useCallback, useContext, useReducer, useSyncExternalStore } from 'react';
import { ReactReduxContext } from 'react-redux';
import type { UnknownAction } from '@reduxjs/toolkit';
import loadInventoryReducer, {
  initialLoadInventoryState,
  type LoadInventoryState,
} from '../../../store/slices/loadInventorySlice';

type Dispatch = (action: UnknownAction) => void;

const noopUnsubscribe = () => {};

export function useLoadInventory(): { inventory: LoadInventoryState; dispatch: Dispatch } {
  const store = useContext(ReactReduxContext)?.store ?? null;
  const [local, localDispatch] = useReducer(loadInventoryReducer, undefined, initialLoadInventoryState);

  const subscribe = useCallback(
    (cb: () => void) => (store ? store.subscribe(cb) : noopUnsubscribe),
    [store],
  );
  const getSnapshot = useCallback(
    () => (store?.getState() as { loadInventory?: LoadInventoryState } | undefined)?.loadInventory,
    [store],
  );
  const fromStore = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  if (store && fromStore) return { inventory: fromStore, dispatch: store.dispatch };
  return { inventory: local, dispatch: localDispatch as Dispatch };
}
