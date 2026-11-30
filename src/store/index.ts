import { configureStore } from '@reduxjs/toolkit';
import exerciseReducer from './slices/exerciseSlice';
import workoutReducer from './slices/workoutSlice';
import userReducer from './slices/userSlice';
import customExerciseReducer from './slices/customExerciseSlice';
import exerciseHistoryReducer from './slices/exerciseHistorySlice';
import sharedWorkoutReducer from './slices/sharedWorkoutSlice';
import scheduleReducer from './slices/scheduleSlice';
import trackedLiftsReducer from './slices/trackedLiftsSlice';
import plannedWorkoutsReducer from './slices/plannedWorkoutsSlice';
import aiReducer from './slices/aiSlice';
import strengthMarkersReducer, { initStrengthMarkersPersistence } from './slices/strengthMarkersSlice';
import loadInventoryReducer, { initLoadInventoryPersistence } from './slices/loadInventorySlice';
import { initChatPersistence } from '../ai/chatPersistence';

export const store = configureStore({
  reducer: {
    exercise: exerciseReducer,
    workout: workoutReducer,
    user: userReducer,
    customExercise: customExerciseReducer,
    exerciseHistory: exerciseHistoryReducer,
    sharedWorkout: sharedWorkoutReducer,
    schedule: scheduleReducer,
    trackedLifts: trackedLiftsReducer,
    plannedWorkouts: plannedWorkoutsReducer,
    ai: aiReducer,
    strengthMarkers: strengthMarkersReducer,
    loadInventory: loadInventoryReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: ['persist/PERSIST', 'persist/REHYDRATE'],
      },
    }),
});

// The assistant conversation, kept per signed-in user across reloads.
initChatPersistence(store);
initStrengthMarkersPersistence(store);
// Owned plates, bar weights, and the last bar chosen per exercise.
initLoadInventoryPersistence(store);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;