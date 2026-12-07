import { combineReducers, type Reducer } from '@reduxjs/toolkit';

type ReducerMap = Record<string, Reducer>;

const registeredReducers: ReducerMap = {};
let listeners: Array<(reducers: ReducerMap) => void> = [];

export function registerFeatureReducers(reducers: ReducerMap): void {
  let changed = false;
  for (const [key, reducer] of Object.entries(reducers)) {
    if (!registeredReducers[key]) {
      registeredReducers[key] = reducer;
      changed = true;
    }
  }
  if (changed) {
    listeners.forEach((cb) => cb({ ...registeredReducers }));
  }
}

export function createRootReducer(baseReducers: ReducerMap) {
  return combineReducers({
    ...baseReducers,
    ...registeredReducers,
  });
}

export function subscribeReducerRegistry(cb: (reducers: ReducerMap) => void): () => void {
  listeners.push(cb);
  return () => {
    listeners = listeners.filter((fn) => fn !== cb);
  };
}
