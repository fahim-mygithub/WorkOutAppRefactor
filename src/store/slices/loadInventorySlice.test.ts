import { describe, it, expect } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import userReducer, { resetUser, setProfile } from './userSlice';
import type { StorageLike } from '../../lib/workoutSession';
import loadInventoryReducer, {
  barWeightSet,
  initLoadInventoryPersistence,
  initialLoadInventoryState,
  inventoryReset,
  lastBarChosen,
  lastKindChosen,
  loadExerciseKey,
  loadInventoryStorageKey,
  loadLoadInventory,
  plateToggled,
} from './loadInventorySlice';

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const profile = (uid: string) => ({
  uid,
  email: `${uid}@example.com`,
  displayName: uid,
  createdAt: '',
  lastActiveAt: '',
});

function boot(storage: StorageLike | null, uid?: string) {
  const store = configureStore({
    reducer: { user: userReducer, loadInventory: loadInventoryReducer },
  });
  initLoadInventoryPersistence(store, storage);
  if (uid) store.dispatch(setProfile(profile(uid)));
  return store;
}

describe('loadInventorySlice reducers', () => {
  it('starts with a typical gym: lb plates without 1.25s, kg plates with', () => {
    const s = initialLoadInventoryState();
    expect(s.plates.lbs).toEqual([45, 35, 25, 10, 5, 2.5]);
    expect(s.plates.kg).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
    expect(s.barWeights.lbs.olympic).toBe(45);
    expect(s.barWeights.lbs.smith).toBe(25);
    expect(s.barWeights.kg.olympic).toBe(20);
  });

  it('toggles plates on and off, keeping heaviest-first order', () => {
    let s = loadInventoryReducer(undefined, plateToggled({ unit: 'lbs', plate: 1.25 }));
    expect(s.plates.lbs).toEqual([45, 35, 25, 10, 5, 2.5, 1.25]);
    s = loadInventoryReducer(s, plateToggled({ unit: 'lbs', plate: 45 }));
    expect(s.plates.lbs).toEqual([35, 25, 10, 5, 2.5, 1.25]);
    s = loadInventoryReducer(s, plateToggled({ unit: 'lbs', plate: 45 }));
    expect(s.plates.lbs[0]).toBe(45);
    // Not a real denomination: ignored.
    expect(loadInventoryReducer(s, plateToggled({ unit: 'lbs', plate: 7 }))).toBe(s);
  });

  it('sets a bar weight, rejecting nonsense and the no-bar option', () => {
    let s = loadInventoryReducer(undefined, barWeightSet({ unit: 'lbs', bar: 'smith', weight: 15 }));
    expect(s.barWeights.lbs.smith).toBe(15);
    s = loadInventoryReducer(s, barWeightSet({ unit: 'lbs', bar: 'smith', weight: Number.NaN }));
    expect(s.barWeights.lbs.smith).toBe(15);
    s = loadInventoryReducer(s, barWeightSet({ unit: 'lbs', bar: 'none', weight: 10 }));
    expect(s.barWeights.lbs.none).toBe(0);
  });

  it('remembers the last bar and type per exercise', () => {
    let s = loadInventoryReducer(undefined, lastBarChosen({ exerciseKey: 'x-squat', bar: 'ssb' }));
    s = loadInventoryReducer(s, lastKindChosen({ exerciseKey: 'x-squat', kind: 'band' }));
    expect(s.lastBarByExercise['x-squat']).toBe('ssb');
    expect(s.lastKindByExercise['x-squat']).toBe('band');
    expect(loadInventoryReducer(s, lastBarChosen({ exerciseKey: ' ', bar: 'ez' }))).toBe(s);
  });

  it('reset restores plates and bars but keeps per-exercise choices', () => {
    let s = loadInventoryReducer(undefined, plateToggled({ unit: 'kg', plate: 25 }));
    s = loadInventoryReducer(s, lastBarChosen({ exerciseKey: 'a', bar: 'ez' }));
    s = loadInventoryReducer(s, inventoryReset());
    expect(s.plates.kg[0]).toBe(25);
    expect(s.lastBarByExercise.a).toBe('ez');
  });

  it('keys exercises by id, else name', () => {
    expect(loadExerciseKey({ id: 'X-Bench', name: 'Bench' })).toBe('x-bench');
    expect(loadExerciseKey({ id: '', name: 'Bench Press' })).toBe('bench press');
  });
});

describe('loadInventory persistence', () => {
  it('persists per user and restores on reload', () => {
    const storage = memoryStorage();
    const a = boot(storage, 'u1');
    a.dispatch(plateToggled({ unit: 'lbs', plate: 1.25 }));
    a.dispatch(lastBarChosen({ exerciseKey: 'x-curl', bar: 'ez' }));
    expect(storage.data.has(loadInventoryStorageKey('u1'))).toBe(true);

    const b = boot(storage, 'u1');
    expect(b.getState().loadInventory.plates.lbs).toContain(1.25);
    expect(b.getState().loadInventory.lastBarByExercise['x-curl']).toBe('ez');

    // Another user starts from defaults.
    const c = boot(storage, 'u2');
    expect(c.getState().loadInventory.plates.lbs).not.toContain(1.25);
  });

  it('switching identity rehydrates (signed out → anon)', () => {
    const storage = memoryStorage();
    const store = boot(storage, 'u1');
    store.dispatch(barWeightSet({ unit: 'lbs', bar: 'smith', weight: 20 }));
    store.dispatch(resetUser());
    expect(store.getState().loadInventory.barWeights.lbs.smith).toBe(25);
    expect(store.getState().loadInventory.uid).toBeNull();
  });

  it('drops corrupt or foreign data instead of throwing', () => {
    const storage = memoryStorage();
    storage.setItem(loadInventoryStorageKey('u1'), '{not json');
    expect(loadLoadInventory('u1', storage)).toBeNull();
    storage.setItem(
      loadInventoryStorageKey('u1'),
      JSON.stringify({
        schemaVersion: 1,
        plates: { lbs: [45, 7, 'x'], kg: 'nope' },
        barWeights: { lbs: { smith: -3, olympic: 44 } },
        lastBarByExercise: { a: 'ez', b: 'laser' },
        lastKindByExercise: { a: 'band', b: 'rocket' },
      }),
    );
    const parsed = loadLoadInventory('u1', storage);
    expect(parsed?.plates.lbs).toEqual([45]);
    expect(parsed?.plates.kg).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
    expect(parsed?.barWeights.lbs.smith).toBe(25);
    expect(parsed?.barWeights.lbs.olympic).toBe(44);
    expect(parsed?.lastBarByExercise).toEqual({ a: 'ez' });
    expect(parsed?.lastKindByExercise).toEqual({ a: 'band' });
  });

  it('works with no storage at all', () => {
    const store = boot(null, 'u1');
    store.dispatch(plateToggled({ unit: 'lbs', plate: 45 }));
    expect(store.getState().loadInventory.plates.lbs).not.toContain(45);
  });
});
