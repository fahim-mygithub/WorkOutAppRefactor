import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import {
  syncExerciseEmphasis,
  type ActiveWorkout,
  type Exercise,
  type RestTimer,
  type WorkoutExercise,
  type WorkoutSet,
} from '../../types/exercise';
import type { ExperienceLevel, ProgressionTracking } from '../../types/progression';
import { computeTargetEndTime } from '../../lib/restTimer';
import { prescribedFloor } from '../../lib/progression/setPrescription';
import { measureOf, type SetMeasure } from '../../lib/setMeasure';

export interface WorkoutState {
  activeWorkout: ActiveWorkout | null;
  /** True only for a workout restored from storage at launch, until the user picks Resume or it ends. */
  restoredFromSnapshot: boolean;
  restTimer: RestTimer;
  /**
   * Lifter's last rest-timer layout choice: docked (compact bar at the bottom of
   * the player) or expanded (full-screen). Session-only — not part of the
   * persisted workout snapshot — and kept across rests and workouts so a new
   * rest opens the way the lifter last left it. Defaults to expanded.
   */
  restTimerDocked: boolean;
  workoutHistory: string[];
  showCompletionModal: boolean;
  isLoading: boolean;
  error: string | null;
  // Progression related state
  experienceLevel: ExperienceLevel;
  progressionTracking: Record<string, ProgressionTracking>; // exerciseId -> tracking
}

/** One targeted set edit for `setsPatched`. */
export interface SetPatch {
  setId: string;
  changes: Partial<WorkoutSet>;
  /** Apply only while every listed field still equals this value (`undefined` = absent). */
  onlyIf?: Partial<WorkoutSet>;
}

const initialRestTimer: RestTimer = {
  isActive: false,
  timeRemaining: 0,
  duration: 120, // 2 minutes default
  targetEndTime: null,
};

const initialState: WorkoutState = {
  activeWorkout: null,
  restoredFromSnapshot: false,
  restTimer: initialRestTimer,
  restTimerDocked: false,
  workoutHistory: [],
  showCompletionModal: false,
  isLoading: false,
  error: null,
  experienceLevel: 'standard',
  progressionTracking: {},
};

const workoutSlice = createSlice({
  name: 'workout',
  initialState,
  reducers: {
    startWorkout: (state, action: PayloadAction<{ name: string; exercises: WorkoutExercise[] }>) => {
      const { name } = action.payload;
      const exercises = action.payload.exercises.map(syncExerciseEmphasis);
      const firstExercise = exercises[0];
      state.restoredFromSnapshot = false;
      state.activeWorkout = {
        id: `workout-${Date.now()}`,
        name,
        exercises,
        currentExerciseIndex: 0,
        currentSetIndex: 0,
        startTime: new Date().toISOString(),
        duration: 0,
        isActive: true,
        // Initialize superset tracking
        isInSuperset: firstExercise?.isSuperset || false,
        currentSupersetIndex: 0,
      };
    },

    endWorkout: (state) => {
      state.restoredFromSnapshot = false;
      if (state.activeWorkout) {
        state.workoutHistory.unshift(state.activeWorkout.id);
        state.activeWorkout = null;
        state.restTimer = initialRestTimer;
      }
    },

    activeWorkoutRestored: (
      state,
      action: PayloadAction<{
        activeWorkout: ActiveWorkout;
        restTimer?: RestTimer | null;
      }>
    ) => {
      state.activeWorkout = action.payload.activeWorkout;
      state.restoredFromSnapshot = true;
      if (action.payload.restTimer) {
        state.restTimer = action.payload.restTimer;
      }
    },

    resumeAcknowledged: (state) => {
      state.restoredFromSnapshot = false;
    },

    nextExercise: (state) => {
      if (state.activeWorkout && state.activeWorkout.currentExerciseIndex < state.activeWorkout.exercises.length - 1) {
        state.activeWorkout.currentExerciseIndex += 1;
        state.activeWorkout.currentSetIndex = 0;
      }
    },

    previousExercise: (state) => {
      if (state.activeWorkout && state.activeWorkout.currentExerciseIndex > 0) {
        state.activeWorkout.currentExerciseIndex -= 1;
        state.activeWorkout.currentSetIndex = 0;
      }
    },

    nextSet: (state) => {
      if (!state.activeWorkout) return;

      const currentExercise = state.activeWorkout.exercises[state.activeWorkout.currentExerciseIndex];
      if (state.activeWorkout.currentSetIndex < currentExercise.sets.length - 1) {
        state.activeWorkout.currentSetIndex += 1;
      } else {
        // Move to next exercise if no more sets
        if (state.activeWorkout.currentExerciseIndex < state.activeWorkout.exercises.length - 1) {
          state.activeWorkout.currentExerciseIndex += 1;
          state.activeWorkout.currentSetIndex = 0;

          // Update superset status for new exercise
          const nextExercise = state.activeWorkout.exercises[state.activeWorkout.currentExerciseIndex];
          state.activeWorkout.isInSuperset = nextExercise?.isSuperset || false;
          state.activeWorkout.currentSupersetIndex = 0;
        }
      }
    },

    previousSet: (state) => {
      if (state.activeWorkout && state.activeWorkout.currentSetIndex > 0) {
        state.activeWorkout.currentSetIndex -= 1;
      }
    },

    jumpToSet: (state, action: PayloadAction<{ exerciseIndex: number; setIndex: number }>) => {
      if (!state.activeWorkout) return;

      const { exerciseIndex, setIndex } = action.payload;
      if (exerciseIndex >= 0 && exerciseIndex < state.activeWorkout.exercises.length) {
        const exercise = state.activeWorkout.exercises[exerciseIndex];
        if (setIndex >= 0 && setIndex < exercise.sets.length) {
          state.activeWorkout.currentExerciseIndex = exerciseIndex;
          state.activeWorkout.currentSetIndex = setIndex;

          // Update superset status for new exercise
          const newExercise = state.activeWorkout.exercises[exerciseIndex];
          state.activeWorkout.isInSuperset = newExercise?.isSuperset || false;
          state.activeWorkout.currentSupersetIndex = 0;
        }
      }
    },

    completeSet: (state, action: PayloadAction<{ exerciseIndex: number; setIndex: number; setData: Partial<WorkoutSet>; rir?: number }>) => {
      if (!state.activeWorkout) return;

      const { exerciseIndex, setIndex, setData, rir } = action.payload;
      const exercise = state.activeWorkout.exercises[exerciseIndex];
      if (exercise && exercise.sets[setIndex]) {
        const set = exercise.sets[setIndex];
        // `failed` is a real, written field: did the LOGGED reps fall below the
        // prescribed range floor (repMin, or the single configured reps)? Read the
        // prescription BEFORE the assign overwrites `reps` with the logged value.
        // A timed hold has no rep prescription to miss.
        const timed = measureOf(exercise).metric === 'time';
        const floor = prescribedFloor(set);
        const loggedReps = setData.reps ?? set.reps;
        Object.assign(set, setData, {
          completed: true,
          failed: !timed && loggedReps < floor,
        });
        // Optional effort tap; only written when the lifter actually logged it.
        if (rir !== undefined) set.rir = rir;
        // No additional logic here - the UI drives progression via the per-set
        // in-session decision and the nextSupersetExercise action.
      }
    },

    /**
     * Targeted set edits (AI apply/undo): each patch finds its set by id in the
     * CURRENT state and is skipped when the set is gone or any `onlyIf` field
     * differs, so a late apply or undo never clobbers sets changed since. A key
     * whose change is `undefined` clears that field.
     */
    setsPatched: (state, action: PayloadAction<{ exerciseId: string; patches: SetPatch[] }>) => {
      const exercise = state.activeWorkout?.exercises.find((ex) => ex.id === action.payload.exerciseId);
      if (!exercise) return;
      for (const { setId, changes, onlyIf } of action.payload.patches) {
        const set = exercise.sets.find((s) => s.id === setId) as Record<string, unknown> | undefined;
        if (!set) continue;
        if (onlyIf && Object.entries(onlyIf).some(([key, value]) => set[key] !== value)) continue;
        for (const [key, value] of Object.entries(changes)) {
          if (value === undefined) delete set[key];
          else set[key] = value;
        }
      }
    },

    uncompleteSet: (state, action: PayloadAction<{ exerciseIndex: number; setIndex: number }>) => {
      if (!state.activeWorkout) return;
      
      const { exerciseIndex, setIndex } = action.payload;
      const exercise = state.activeWorkout.exercises[exerciseIndex];
      if (exercise && exercise.sets[setIndex]) {
        exercise.sets[setIndex].completed = false;
      }
    },

    addSet: (state, action: PayloadAction<{ exerciseIndex?: number; exerciseId?: string; setData?: Partial<WorkoutSet> }>) => {
      if (!state.activeWorkout) return;

      const { exerciseIndex, exerciseId, setData = {} } = action.payload;
      const exercise = exerciseId !== undefined
        ? state.activeWorkout.exercises.find((ex) => ex.id === exerciseId)
        : exerciseIndex !== undefined
          ? state.activeWorkout.exercises[exerciseIndex]
          : undefined;
      if (exercise) {
        // Get default reps from the last set if it exists
        const lastSet = exercise.sets[exercise.sets.length - 1];
        const defaultReps = lastSet?.reps || 0;
        const defaultWeight = lastSet?.weight || 0;

        const newSet: WorkoutSet = {
          id: `set-${Date.now()}`,
          reps: defaultReps,
          weight: defaultWeight,
          ...((lastSet?.time ?? 0) > 0 && { time: lastSet!.time }),
          ...(lastSet?.band != null && { band: lastSet.band }),
          completed: false,
          ...setData,
        };
        exercise.sets.push(newSet);
      }
    },

    removeOpenSets: (
      state,
      action: PayloadAction<{ exerciseId: string; count?: number; setIds?: string[] }>,
    ) => {
      if (!state.activeWorkout) return;
      const exercise = state.activeWorkout.exercises.find((ex) => ex.id === action.payload.exerciseId);
      if (!exercise || exercise.sets.length <= 1) return;

      const { count, setIds } = action.payload;
      if (setIds && setIds.length > 0) {
        const idSet = new Set(setIds);
        const remaining: WorkoutSet[] = [];
        for (const s of exercise.sets) {
          if (idSet.has(s.id) && !s.completed) {
            // Drop candidate: skip it as long as we keep at least one set overall
          } else {
            remaining.push(s);
          }
        }
        if (remaining.length >= 1) {
          exercise.sets = remaining;
        } else {
          exercise.sets = [exercise.sets[0]];
        }
      } else if (count !== undefined && count > 0) {
        let dropped = 0;
        while (
          dropped < count &&
          exercise.sets.length > 1 &&
          !exercise.sets[exercise.sets.length - 1].completed
        ) {
          exercise.sets.pop();
          dropped++;
        }
      }

      if (state.activeWorkout.currentSetIndex >= exercise.sets.length) {
        state.activeWorkout.currentSetIndex = Math.max(0, exercise.sets.length - 1);
      }
    },

    addExerciseToWorkout: (
      state,
      action: PayloadAction<{ exercise: WorkoutExercise; afterExerciseId?: string }>,
    ) => {
      if (!state.activeWorkout) return;
      const { exercise, afterExerciseId } = action.payload;
      if (afterExerciseId) {
        const idx = state.activeWorkout.exercises.findIndex((ex) => ex.id === afterExerciseId);
        if (idx !== -1) {
          state.activeWorkout.exercises.splice(idx + 1, 0, exercise);
          return;
        }
      }
      state.activeWorkout.exercises.push(exercise);
    },

    removeExerciseFromWorkout: (
      state,
      action: PayloadAction<{ exerciseId: string }>,
    ) => {
      if (!state.activeWorkout) return;
      const { exerciseId } = action.payload;
      const index = state.activeWorkout.exercises.findIndex((ex) => ex.id === exerciseId);
      if (index === -1) return;
      const exercise = state.activeWorkout.exercises[index];
      if (exercise.sets.some((s) => s.completed)) return;
      if (state.activeWorkout.exercises.length <= 1) return;

      state.activeWorkout.exercises.splice(index, 1);

      if (state.activeWorkout.currentExerciseIndex >= state.activeWorkout.exercises.length) {
        state.activeWorkout.currentExerciseIndex = state.activeWorkout.exercises.length - 1;
        state.activeWorkout.currentSetIndex = 0;
      } else if (state.activeWorkout.currentExerciseIndex > index) {
        state.activeWorkout.currentExerciseIndex -= 1;
      }

      const current = state.activeWorkout.exercises[state.activeWorkout.currentExerciseIndex];
      state.activeWorkout.isInSuperset = current?.isSuperset || false;
      state.activeWorkout.currentSupersetIndex = 0;
    },

    // Starts (or resumes) the countdown. We anchor an absolute `targetEndTime`
    // (epoch ms) instead of decrementing a counter, so the remaining time can be
    // re-derived from the clock after the tab is backgrounded. `duration` is
    // both the initial length and the canonical length used for the progress
    // bar; on resume the caller passes the remaining-on-pause seconds.
    startRestTimer: (state, action: PayloadAction<{ duration?: number }>) => {
      const duration = action.payload.duration ?? 120;
      state.restTimer = {
        isActive: true,
        timeRemaining: duration,
        duration,
        targetEndTime: computeTargetEndTime(duration, Date.now()),
      };
    },

    // Tick/resume sync. The component derives the remaining seconds from
    // `targetEndTime` against the current clock (each second and on
    // visibilitychange) and dispatches the result here. Reaching 0 ends the
    // countdown and clears the anchor.
    updateRestTimer: (state, action: PayloadAction<number>) => {
      if (state.restTimer.isActive) {
        state.restTimer.timeRemaining = Math.max(0, action.payload);
        if (state.restTimer.timeRemaining === 0) {
          state.restTimer.isActive = false;
          state.restTimer.targetEndTime = null;
        }
      }
    },

    // Pause: freeze on the remaining seconds and drop the clock anchor so the
    // derived countdown stops advancing. Resuming re-dispatches startRestTimer
    // with this remaining value, re-anchoring a fresh targetEndTime.
    pauseRestTimer: (state, action: PayloadAction<number>) => {
      if (state.restTimer.isActive) {
        state.restTimer.isActive = false;
        state.restTimer.timeRemaining = Math.max(0, action.payload);
        state.restTimer.targetEndTime = null;
      }
    },

    // Nudge a running rest by ±seconds (the rest screen's -15s / +15s). Shifts
    // the absolute anchor, never below 1s left, and grows/shrinks `duration`
    // by the same amount so the ring's elapsed fraction stays continuous.
    adjustRestTimer: (state, action: PayloadAction<number>) => {
      const timer = state.restTimer;
      if (!timer.isActive || timer.targetEndTime == null) return;
      const now = Date.now();
      const remaining = Math.max(0, Math.ceil((timer.targetEndTime - now) / 1000));
      const nextRemaining = Math.max(1, remaining + action.payload);
      const delta = nextRemaining - remaining;
      timer.targetEndTime = computeTargetEndTime(nextRemaining, now);
      timer.timeRemaining = nextRemaining;
      timer.duration = Math.max(nextRemaining, timer.duration + delta);
    },

    stopRestTimer: (state) => {
      state.restTimer.isActive = false;
      state.restTimer.timeRemaining = 0;
      state.restTimer.targetEndTime = null;
    },

    // Dock (true) or expand (false) the running rest timer. Purely a layout
    // choice: the countdown is untouched, and the choice outlives this rest so
    // the next one starts in the same state.
    setRestTimerDocked: (state, action: PayloadAction<boolean>) => {
      state.restTimerDocked = action.payload;
    },

    // New action to advance to next superset round after rest
    advanceToNextSupersetRound: (state) => {
      if (!state.activeWorkout) return;

      const currentExercise = state.activeWorkout.exercises[state.activeWorkout.currentExerciseIndex];

      // Check if current exercise is part of a superset
      if (!currentExercise.isSuperset || !currentExercise.supersetId) return;

      // Find all exercises in this superset
      const allSupersetExercises = state.activeWorkout.exercises.filter(ex =>
        ex.supersetId === currentExercise.supersetId
      );

      if (allSupersetExercises.length > 1) {
        const isLastSet = state.activeWorkout.currentSetIndex >= currentExercise.sets.length - 1;

        if (!isLastSet) {
          // Move to next set and reset to first exercise in superset
          state.activeWorkout.currentSetIndex += 1;
          const firstExercise = allSupersetExercises[0];
          const firstExerciseIndex = state.activeWorkout.exercises.findIndex(ex => ex.id === firstExercise.id);
          if (firstExerciseIndex !== -1) {
            state.activeWorkout.currentExerciseIndex = firstExerciseIndex;
            state.activeWorkout.currentSupersetIndex = 0;
            state.activeWorkout.isInSuperset = true;
          }
        }
      }
    },

    updateWorkoutDuration: (state, action: PayloadAction<number>) => {
      if (state.activeWorkout) {
        state.activeWorkout.duration = action.payload;
      }
    },

    setLoading: (state, action: PayloadAction<boolean>) => {
      state.isLoading = action.payload;
    },

    setError: (state, action: PayloadAction<string>) => {
      state.error = action.payload;
    },

    clearError: (state) => {
      state.error = null;
    },

    // Superset-specific actions
    nextSupersetExercise: (state) => {
      if (!state.activeWorkout) return;

      const currentExercise = state.activeWorkout.exercises[state.activeWorkout.currentExerciseIndex];

      // Check if current exercise is part of a superset
      if (!currentExercise.isSuperset || !currentExercise.supersetId) return;

      // Find all exercises in this superset
      const allSupersetExercises = state.activeWorkout.exercises.filter(ex =>
        ex.supersetId === currentExercise.supersetId
      );

      if (allSupersetExercises.length > 1) {
        const currentIndexInSuperset = allSupersetExercises.findIndex(ex => ex.id === currentExercise.id);
        const nextIndexInSuperset = currentIndexInSuperset + 1;

        if (nextIndexInSuperset < allSupersetExercises.length) {
          // Move to next exercise in superset
          const nextExercise = allSupersetExercises[nextIndexInSuperset];
          const nextExerciseIndex = state.activeWorkout.exercises.findIndex(ex => ex.id === nextExercise.id);
          if (nextExerciseIndex !== -1) {
            state.activeWorkout.currentExerciseIndex = nextExerciseIndex;
            state.activeWorkout.currentSupersetIndex = nextIndexInSuperset;
            state.activeWorkout.isInSuperset = true;
          }
        }
        // No automatic set advancement here - let rest timer handle progression to next set
      }
    },

    completeSuperset: (state) => {
      if (!state.activeWorkout) return;

      const currentExercise = state.activeWorkout.exercises[state.activeWorkout.currentExerciseIndex];

      if (!currentExercise.isSuperset || !currentExercise.supersetId) return;

      // Find all exercises in this superset
      const allSupersetExercises = state.activeWorkout.exercises.filter(ex =>
        ex.supersetId === currentExercise.supersetId
      );

      if (allSupersetExercises.length > 0) {
        // Find the last exercise in the superset and move to the next one
        const lastSupersetExercise = allSupersetExercises[allSupersetExercises.length - 1];
        const lastSupersetIndex = state.activeWorkout.exercises.findIndex(ex => ex.id === lastSupersetExercise.id);
        const nextExerciseIndex = lastSupersetIndex + 1;

        if (nextExerciseIndex < state.activeWorkout.exercises.length) {
          state.activeWorkout.currentExerciseIndex = nextExerciseIndex;
          state.activeWorkout.currentSetIndex = 0;
          state.activeWorkout.currentSupersetIndex = 0;

          // Check if next exercise is also a superset
          const nextExercise = state.activeWorkout.exercises[nextExerciseIndex];
          state.activeWorkout.isInSuperset = nextExercise?.isSuperset || false;
        } else {
          // No more exercises, end workout
          state.activeWorkout.isInSuperset = false;
        }
      }
    },

    updateExercise: (state, action: PayloadAction<{ exerciseId: string; sets: WorkoutSet[]; restTime: number; measure?: SetMeasure }>) => {
      if (!state.activeWorkout) return;

      const { exerciseId, sets, restTime, measure } = action.payload;
      const exerciseIndex = state.activeWorkout.exercises.findIndex(ex => ex.id === exerciseId);

      if (exerciseIndex !== -1) {
        state.activeWorkout.exercises[exerciseIndex].sets = sets;
        state.activeWorkout.exercises[exerciseIndex].restTime = restTime;
        if (measure) state.activeWorkout.exercises[exerciseIndex].measure = measure;
      }
    },

    /**
     * Swap which movement an exercise is (e.g. the parser guessed wrong).
     * Sets, rest, superset links and the tracked-lift origin stay; the old
     * custom title is dropped since it described the old movement.
     */
    replaceExerciseMovement: (state, action: PayloadAction<{ exerciseId: string; exercise: Exercise }>) => {
      if (!state.activeWorkout) return;
      const target = state.activeWorkout.exercises.find((ex) => ex.id === action.payload.exerciseId);
      if (!target) return;
      target.exercise = action.payload.exercise;
      delete target.customTitle;
    },

    updateExerciseNotesAndTitle: (state, action: PayloadAction<{ exerciseId: string; notes?: string; customTitle?: string }>) => {
      if (!state.activeWorkout) return;

      const { exerciseId, notes, customTitle } = action.payload;
      const exerciseIndex = state.activeWorkout.exercises.findIndex(ex => ex.id === exerciseId);

      if (exerciseIndex !== -1) {
        if (notes !== undefined) {
          if (notes) {
            state.activeWorkout.exercises[exerciseIndex].notes = notes;
          } else {
            delete state.activeWorkout.exercises[exerciseIndex].notes;
          }
        }
        if (customTitle !== undefined) {
          state.activeWorkout.exercises[exerciseIndex].customTitle = customTitle;
        }
      }
    },

    setShowCompletionModal: (state, action: PayloadAction<boolean>) => {
      state.showCompletionModal = action.payload;
    },

    checkWorkoutCompletion: (state) => {
      if (!state.activeWorkout) return;

      const totalSets = state.activeWorkout.exercises.reduce((total, ex) => total + ex.sets.length, 0);
      const completedSets = state.activeWorkout.exercises.reduce((total, ex) =>
        total + ex.sets.filter(set => set.completed).length, 0
      );

      if (totalSets > 0 && completedSets === totalSets) {
        state.showCompletionModal = true;
      }
    },

    // Progression related actions
    setExperienceLevel: (state, action: PayloadAction<ExperienceLevel>) => {
      state.experienceLevel = action.payload;
    },

    setProgressionTracking: (state, action: PayloadAction<{ exerciseId: string; tracking: ProgressionTracking }>) => {
      const { exerciseId, tracking } = action.payload;
      state.progressionTracking[exerciseId] = tracking;
    },

    updateProgressionTracking: (state, action: PayloadAction<{ exerciseId: string; updates: Partial<ProgressionTracking> }>) => {
      const { exerciseId, updates } = action.payload;
      if (state.progressionTracking[exerciseId]) {
        state.progressionTracking[exerciseId] = {
          ...state.progressionTracking[exerciseId],
          ...updates,
        };
      }
    },

    clearProgressionTracking: (state) => {
      state.progressionTracking = {};
    },

    recordProgressionOutcome: (state, action: PayloadAction<{
      exerciseId: string;
      outcome: 'exceeded' | 'met' | 'failed';
      failureReason?: 'fatigue' | 'form' | 'weight-too-heavy' | 'other';
    }>) => {
      const { exerciseId, outcome, failureReason } = action.payload;
      if (state.progressionTracking[exerciseId]) {
        state.progressionTracking[exerciseId].outcomeRating = outcome;
        if (failureReason) {
          state.progressionTracking[exerciseId].failureReason = failureReason;
        }
      }
    },
  },
});

export const {
  startWorkout,
  endWorkout,
  activeWorkoutRestored,
  resumeAcknowledged,
  nextExercise,
  previousExercise,
  nextSet,
  previousSet,
  jumpToSet,
  completeSet,
  setsPatched,
  uncompleteSet,
  addSet,
  removeOpenSets,
  addExerciseToWorkout,
  removeExerciseFromWorkout,
  startRestTimer,
  updateRestTimer,
  pauseRestTimer,
  adjustRestTimer,
  stopRestTimer,
  setRestTimerDocked,
  advanceToNextSupersetRound,
  updateWorkoutDuration,
  setLoading,
  setError,
  clearError,
  nextSupersetExercise,
  completeSuperset,
  updateExercise,
  replaceExerciseMovement,
  updateExerciseNotesAndTitle,
  setShowCompletionModal,
  checkWorkoutCompletion,
  // Progression actions
  setExperienceLevel,
  setProgressionTracking,
  updateProgressionTracking,
  clearProgressionTracking,
  recordProgressionOutcome,
} = workoutSlice.actions;

export default workoutSlice.reducer;