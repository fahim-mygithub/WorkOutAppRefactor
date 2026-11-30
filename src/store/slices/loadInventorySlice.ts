/**
 * Load inventory: which plates the lifter owns (per unit), their bar weights,
 * and the last bar / calculator type chosen per exercise. Persisted per user
 * identity in localStorage, mirroring strengthMarkersSlice.
 */
import { createSlice, type PayloadAction, type Store } from '@reduxjs/toolkit';
import {
  ALL_PLATES,
  BARS,
  DEFAULT_BAR_WEIGHTS,
  DEFAULT_PLATES,
  type BarId,
  type LoadKind,
  type LoadUnit,
} from '../../lib/loadCalculator';
import { getSafeLocalStorage, type StorageLike } from '../../lib/workoutSession';

export const LOAD_INVENTORY_STORAGE_PREFIX = 'woapp:v1:loadInventory:';
const SCHEMA_VERSION = 1;

export const loadInventoryStorageKey = (idKey: string): string =>
  `${LOAD_INVENTORY_STORAGE_PREFIX}${idKey}`;

export interface LoadInventoryState {
  uid: string | null;
  /** Owned plate denominations per unit, heaviest first. */
  plates: Record<LoadUnit, number[]>;
  barWeights: Record<LoadUnit, Record<BarId, number>>;
  /** Keyed by `loadExerciseKey`. */
  lastBarByExercise: Record<string, BarId>;
  lastKindByExercise: Record<string, LoadKind>;
}

const defaultPlates = (): Record<LoadUnit, number[]> => ({
  lbs: [...DEFAULT_PLATES.lbs],
  kg: [...DEFAULT_PLATES.kg],
});

const defaultBarWeights = (): Record<LoadUnit, Record<BarId, number>> => ({
  lbs: { ...DEFAULT_BAR_WEIGHTS.lbs },
  kg: { ...DEFAULT_BAR_WEIGHTS.kg },
});

export const initialLoadInventoryState = (): LoadInventoryState => ({
  uid: null,
  plates: defaultPlates(),
  barWeights: defaultBarWeights(),
  lastBarByExercise: {},
  lastKindByExercise: {},
});

/** Stable per-exercise key (library id, else the name), lower-cased. */
export function loadExerciseKey(ex: { id?: string; name?: string }): string {
  return (ex.id?.trim() || ex.name?.trim() || '').toLowerCase();
}

const isUnit = (u: unknown): u is LoadUnit => u === 'lbs' || u === 'kg';
const BAR_IDS = new Set<string>(BARS.map((b) => b.id));
const isBarId = (v: unknown): v is BarId => typeof v === 'string' && BAR_IDS.has(v);
const isKind = (v: unknown): v is LoadKind => v === 'barbell' || v === 'dumbbell' || v === 'band';

const loadInventorySlice = createSlice({
  name: 'loadInventory',
  initialState: initialLoadInventoryState,
  reducers: {
    loadInventoryRestored(
      state,
      action: PayloadAction<{ uid: string | null } & Partial<Omit<LoadInventoryState, 'uid'>>>,
    ) {
      const fresh = initialLoadInventoryState();
      state.uid = action.payload.uid;
      state.plates = action.payload.plates ?? fresh.plates;
      state.barWeights = action.payload.barWeights ?? fresh.barWeights;
      state.lastBarByExercise = action.payload.lastBarByExercise ?? {};
      state.lastKindByExercise = action.payload.lastKindByExercise ?? {};
    },

    /** Own / don't own a plate denomination. */
    plateToggled(state, action: PayloadAction<{ unit: LoadUnit; plate: number }>) {
      const { unit, plate } = action.payload;
      if (!isUnit(unit) || !ALL_PLATES[unit].includes(plate)) return;
      const owned = state.plates[unit];
      state.plates[unit] = owned.includes(plate)
        ? owned.filter((p) => p !== plate)
        : [...owned, plate].sort((a, b) => b - a);
    },

    barWeightSet(state, action: PayloadAction<{ unit: LoadUnit; bar: BarId; weight: number }>) {
      const { unit, bar, weight } = action.payload;
      if (!isUnit(unit) || !isBarId(bar) || bar === 'none') return;
      if (!Number.isFinite(weight) || weight < 0 || weight > 200) return;
      state.barWeights[unit][bar] = Math.round(weight * 100) / 100;
    },

    lastBarChosen(state, action: PayloadAction<{ exerciseKey: string; bar: BarId }>) {
      const { exerciseKey, bar } = action.payload;
      if (!exerciseKey.trim() || !isBarId(bar)) return;
      state.lastBarByExercise[exerciseKey] = bar;
    },

    lastKindChosen(state, action: PayloadAction<{ exerciseKey: string; kind: LoadKind }>) {
      const { exerciseKey, kind } = action.payload;
      if (!exerciseKey.trim() || !isKind(kind)) return;
      state.lastKindByExercise[exerciseKey] = kind;
    },

    /** Back to the default plates and bar weights (keeps per-exercise choices). */
    inventoryReset(state) {
      state.plates = defaultPlates();
      state.barWeights = defaultBarWeights();
    },
  },
});

export const {
  loadInventoryRestored,
  plateToggled,
  barWeightSet,
  lastBarChosen,
  lastKindChosen,
  inventoryReset,
} = loadInventorySlice.actions;

export const selectLoadInventory = (state: { loadInventory: LoadInventoryState }) => state.loadInventory;

export default loadInventorySlice.reducer;

// --- Local persistence (mirrors strengthMarkersSlice) -------------------------

interface PersistedInventory extends Omit<LoadInventoryState, 'uid'> {
  schemaVersion: number;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function parsePlates(v: unknown): Record<LoadUnit, number[]> {
  const out = defaultPlates();
  if (!isObj(v)) return out;
  for (const unit of ['lbs', 'kg'] as const) {
    const list = v[unit];
    if (Array.isArray(list)) {
      out[unit] = ALL_PLATES[unit].filter((p) => list.includes(p));
    }
  }
  return out;
}

function parseBarWeights(v: unknown): Record<LoadUnit, Record<BarId, number>> {
  const out = defaultBarWeights();
  if (!isObj(v)) return out;
  for (const unit of ['lbs', 'kg'] as const) {
    const rec = v[unit];
    if (!isObj(rec)) continue;
    for (const bar of BARS) {
      const w = rec[bar.id];
      if (bar.id !== 'none' && typeof w === 'number' && Number.isFinite(w) && w >= 0 && w <= 200) {
        out[unit][bar.id] = w;
      }
    }
  }
  return out;
}

function parseRecord<T>(v: unknown, ok: (x: unknown) => x is T): Record<string, T> {
  const out: Record<string, T> = {};
  if (!isObj(v)) return out;
  for (const [k, val] of Object.entries(v)) if (ok(val)) out[k] = val;
  return out;
}

export function loadLoadInventory(
  idKey: string,
  storage: StorageLike | null = getSafeLocalStorage(),
): Omit<LoadInventoryState, 'uid'> | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(loadInventoryStorageKey(idKey));
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (!isObj(data) || data.schemaVersion !== SCHEMA_VERSION) return null;
    return {
      plates: parsePlates(data.plates),
      barWeights: parseBarWeights(data.barWeights),
      lastBarByExercise: parseRecord(data.lastBarByExercise, isBarId),
      lastKindByExercise: parseRecord(data.lastKindByExercise, isKind),
    };
  } catch {
    return null;
  }
}

export function saveLoadInventory(
  idKey: string,
  state: Omit<LoadInventoryState, 'uid'>,
  storage: StorageLike | null = getSafeLocalStorage(),
): void {
  if (!storage) return;
  try {
    const payload: PersistedInventory = {
      schemaVersion: SCHEMA_VERSION,
      plates: state.plates,
      barWeights: state.barWeights,
      lastBarByExercise: state.lastBarByExercise,
      lastKindByExercise: state.lastKindByExercise,
    };
    storage.setItem(loadInventoryStorageKey(idKey), JSON.stringify(payload));
  } catch {
    // Quota or unavailable storage — non-fatal.
  }
}

interface PersistStoreState {
  user: { profile?: { uid?: string } | null };
  loadInventory: LoadInventoryState;
}

/**
 * Hydrate loadInventory whenever the signed-in uid changes (falling back to
 * 'anon' when signed out) and persist changes for that identity. Never throws.
 */
export function initLoadInventoryPersistence(
  store: Pick<Store<PersistStoreState>, 'getState' | 'dispatch' | 'subscribe'>,
  storage: StorageLike | null = getSafeLocalStorage(),
): () => void {
  try {
    let activeKey: string | undefined;
    let saved: LoadInventoryState | undefined;

    const sync = () => {
      const state = store.getState();
      const uid = state.user.profile?.uid ?? null;
      const idKey = uid ?? 'anon';
      if (idKey !== activeKey) {
        activeKey = idKey;
        const stored = loadLoadInventory(idKey, storage);
        store.dispatch(loadInventoryRestored({ uid, ...(stored ?? {}) }));
        saved = store.getState().loadInventory;
        return;
      }
      const current = state.loadInventory;
      if (current === saved) return;
      saved = current;
      if (current.uid === uid) saveLoadInventory(idKey, current, storage);
    };

    sync();
    return store.subscribe(sync);
  } catch {
    return () => {};
  }
}
