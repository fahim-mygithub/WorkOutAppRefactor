import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import workoutReducer, { activeWorkoutRestored, setRestTimerDocked } from '../../../store/slices/workoutSlice';
import type { ActiveWorkout, Exercise, WorkoutExercise } from '../../../types/exercise';
import { RestTimerBar } from './RestTimerBar';

// Mock Web Audio API
class AudioContextMock {
  currentTime = 0;
  destination = {};
  createOscillator() {
    return {
      connect: vi.fn(),
      frequency: { setValueAtTime: vi.fn() },
      start: vi.fn(),
      stop: vi.fn(),
    };
  }
  createGain() {
    return {
      connect: vi.fn(),
      gain: {
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
    };
  }
}
// @ts-expect-error test mock
window.AudioContext = AudioContextMock;

const cableRowEx = {
  id: 'x-cable-row',
  name: 'Cable Row',
  muscleGroup: 'Back',
  equipment: 'Cable',
} as unknown as Exercise;

const benchEx = {
  id: 'x-bench',
  name: 'Bench Press',
  muscleGroup: 'Chest',
  equipment: 'Barbell',
} as unknown as Exercise;

const inclineEx = {
  id: 'x-incline',
  name: 'Incline Dumbbell Press',
  muscleGroup: 'Chest',
  equipment: 'Dumbbells',
} as unknown as Exercise;

const lateralRaiseEx = {
  id: 'x-lateral-raise',
  name: 'Lateral Raise',
  muscleGroup: 'Shoulders',
  equipment: 'Dumbbells',
} as unknown as Exercise;

function createWorkout(exercises: WorkoutExercise[], currentExerciseIndex = 0, currentSetIndex = 0): ActiveWorkout {
  return {
    id: 'w-test',
    name: 'Test Workout',
    exercises,
    startTime: '2026-10-22T14:00:00.000Z',
    duration: 0,
    isActive: true,
    currentExerciseIndex,
    currentSetIndex,
  } as unknown as ActiveWorkout;
}

function renderBar(
  workout: ActiveWorkout,
  restTimer: { isActive: boolean; duration: number; timeRemaining: number; targetEndTime: number | null } = {
    isActive: true,
    duration: 90,
    timeRemaining: 90,
    targetEndTime: Date.now() + 90_000,
  },
) {
  const store = configureStore({
    reducer: {
      workout: workoutReducer,
    },
  });

  store.dispatch(
    activeWorkoutRestored({
      activeWorkout: workout,
      restTimer,
    }),
  );

  return {
    store,
    ...render(
      <Provider store={store}>
        <RestTimerBar />
      </Provider>
    ),
  };
}

describe('RestTimerBar Up next', () => {
  it('list-mode: card 1 logged, card 4 pre-logged -> up next is card 2 first unlogged set', () => {
    // 4 cards:
    // Card 1: Cable Row (single, 1 set completed)
    // Card 2: Superset (Incline DB Press + Lateral Raise, 1 set each uncompleted)
    // Card 3: Bench Press (single, 1 set uncompleted)
    // Card 4: Pre-logged single (1 set completed)
    const cableRow: WorkoutExercise = {
      id: 'we-1',
      exercise: cableRowEx,
      restTime: 60,
      sets: [{ id: 's1', reps: 10, weight: 120, unit: 'lbs', completed: true }],
    };

    const incline: WorkoutExercise = {
      id: 'we-2',
      exercise: inclineEx,
      restTime: 60,
      isSuperset: true,
      supersetId: 'ss-1',
      sets: [{ id: 's2', reps: 10, weight: 40, unit: 'lbs', completed: false }],
    };

    const lateralRaise: WorkoutExercise = {
      id: 'we-3',
      exercise: lateralRaiseEx,
      restTime: 60,
      isSuperset: true,
      supersetId: 'ss-1',
      sets: [{ id: 's3', reps: 12, weight: 20, unit: 'lbs', completed: false }],
    };

    const preLogged: WorkoutExercise = {
      id: 'we-4',
      exercise: benchEx,
      restTime: 60,
      sets: [{ id: 's4', reps: 8, weight: 185, unit: 'lbs', completed: true }],
    };

    // Card 1 was logged, cursor is at 0, 0
    const workout = createWorkout([cableRow, incline, lateralRaise, preLogged], 0, 0);

    renderBar(workout);

    // Cable Row is already logged, so it must NOT be named in Up next!
    expect(screen.queryByText(/Cable Row/i)).not.toBeInTheDocument();

    // Up next should be Incline Dumbbell Press (card 2's first unlogged set)
    expect(screen.getByText(/Up next:/i)).toBeInTheDocument();
    expect(screen.getByText('Incline Dumbbell Press')).toBeInTheDocument();
    expect(screen.getByText(/40 × 10/i)).toBeInTheDocument();
  });

  it('cards-mode / in-order: skips completed sets to find the next uncompleted set', () => {
    const bench: WorkoutExercise = {
      id: 'we-1',
      exercise: benchEx,
      restTime: 60,
      sets: [
        { id: 's1', reps: 10, weight: 135, unit: 'lbs', completed: true },
        { id: 's2', reps: 10, weight: 135, unit: 'lbs', completed: true },
        { id: 's3', reps: 10, weight: 135, unit: 'lbs', completed: false },
      ],
    };

    // Cursor is on set 0 or 1 which is already completed
    const workout = createWorkout([bench], 0, 0);
    renderBar(workout);

    expect(screen.getByText(/Up next: set 3/i)).toBeInTheDocument();
    expect(screen.getByText('Bench Press')).toBeInTheDocument();
  });

  it('cards-mode / superset rounds: picks the next uncompleted set in superset or next exercise', () => {
    const incline: WorkoutExercise = {
      id: 'we-1',
      exercise: inclineEx,
      restTime: 60,
      isSuperset: true,
      supersetId: 'ss-1',
      sets: [
        { id: 's1', reps: 10, weight: 40, unit: 'lbs', completed: true },
        { id: 's2', reps: 10, weight: 40, unit: 'lbs', completed: false },
      ],
    };

    const lateralRaise: WorkoutExercise = {
      id: 'we-2',
      exercise: lateralRaiseEx,
      restTime: 60,
      isSuperset: true,
      supersetId: 'ss-1',
      sets: [
        { id: 's3', reps: 12, weight: 20, unit: 'lbs', completed: false },
        { id: 's4', reps: 12, weight: 20, unit: 'lbs', completed: false },
      ],
    };

    // Incline set 1 is logged, lateral raise set 1 is next uncompleted
    const workout = createWorkout([incline, lateralRaise], 0, 0);
    renderBar(workout);

    expect(screen.getByText(/Up next: set 1/i)).toBeInTheDocument();
    expect(screen.getByText('Lateral Raise')).toBeInTheDocument();
  });

  it('everything logged -> no up-next (or workout complete voice)', () => {
    const cableRow: WorkoutExercise = {
      id: 'we-1',
      exercise: cableRowEx,
      restTime: 60,
      sets: [{ id: 's1', reps: 10, weight: 120, unit: 'lbs', completed: true }],
    };
    const bench: WorkoutExercise = {
      id: 'we-2',
      exercise: benchEx,
      restTime: 60,
      sets: [{ id: 's2', reps: 8, weight: 185, unit: 'lbs', completed: true }],
    };

    const workout = createWorkout([cableRow, bench], 1, 0);

    renderBar(workout);

    expect(screen.queryByText(/Up next:/i)).not.toBeInTheDocument();
  });
});

const idleTimer = { isActive: false, duration: 0, timeRemaining: 0, targetEndTime: null };

function loggedSingle(id: string, completed: boolean): WorkoutExercise {
  return {
    id,
    exercise: benchEx,
    restTime: 60,
    sets: [{ id: `${id}-s1`, reps: 8, weight: 185, unit: 'lbs', completed }],
  };
}

describe('RestTimerBar finish workout', () => {
  it('all sets logged: idle bar shows "Finish workout" instead of "Start rest"', () => {
    renderBar(createWorkout([loggedSingle('a', true), loggedSingle('b', true)], 0, 0), idleTimer);

    expect(screen.getByRole('button', { name: 'Finish workout' })).toBeInTheDocument();
    expect(screen.queryByText('Start rest')).not.toBeInTheDocument();
  });

  it('clicking "Finish workout" opens the completion modal', () => {
    const { store } = renderBar(createWorkout([loggedSingle('a', true)], 0, 0), idleTimer);

    fireEvent.click(screen.getByRole('button', { name: 'Finish workout' }));

    expect(store.getState().workout.showCompletionModal).toBe(true);
  });

  it('partially logged: idle bar still shows "Start rest" and no finish button', () => {
    renderBar(createWorkout([loggedSingle('a', true), loggedSingle('b', false)], 0, 0), idleTimer);

    expect(screen.getByText('Start rest')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Finish workout' })).not.toBeInTheDocument();
  });

  it('finished rest with all sets logged opens the modal even when the cursor is not on the last exercise', () => {
    vi.useFakeTimers();
    try {
      const { store } = renderBar(
        createWorkout([loggedSingle('a', true), loggedSingle('b', true)], 0, 0),
        { isActive: true, duration: 90, timeRemaining: 0, targetEndTime: Date.now() - 1000 },
      );

      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(store.getState().workout.showCompletionModal).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

// --- dock / expand ---------------------------------------------------------

function threeSetBench(): WorkoutExercise {
  return {
    id: 'we-bench',
    exercise: benchEx,
    restTime: 90,
    sets: [
      { id: 'b1', reps: 8, weight: 185, unit: 'lbs', completed: true },
      { id: 'b2', reps: 8, weight: 185, unit: 'lbs', completed: false },
      { id: 'b3', reps: 8, weight: 185, unit: 'lbs', completed: false },
    ],
  };
}

function renderRunning({ docked = false } = {}) {
  const result = renderBar(createWorkout([threeSetBench()], 0, 0));
  if (docked) act(() => void result.store.dispatch(setRestTimerDocked(true)));
  return result;
}

/**
 * Pointer drag on `el` by `dy` px (positive = down) and `dx` px, in a few moves.
 * With `durationMs`, the gesture clock (performance.now) reads 0 at press and
 * `durationMs` at release, so the swipe velocity is controlled.
 */
function drag(el: Element, dy: number, { dx = 0, durationMs }: { dx?: number; durationMs?: number } = {}) {
  let now = 0;
  const clock = durationMs == null ? null : vi.spyOn(performance, 'now').mockImplementation(() => now);
  try {
    const base = { pointerId: 1, pointerType: 'touch', button: 0 };
    fireEvent.pointerDown(el, { ...base, clientX: 100, clientY: 300 });
    for (let i = 1; i <= 4; i++) {
      fireEvent.pointerMove(el, { ...base, clientX: 100 + (dx * i) / 4, clientY: 300 + (dy * i) / 4 });
    }
    now = durationMs ?? 0;
    fireEvent.pointerUp(el, { ...base, clientX: 100 + dx, clientY: 300 + dy });
  } finally {
    clock?.mockRestore();
  }
}

const expandedRegion = () => screen.queryByRole('region', { name: 'Rest timer' });
const dockedRegion = () => screen.queryByRole('region', { name: 'Rest timer, docked' });

async function expectDocked() {
  expect(dockedRegion()).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Expand rest timer' })).toBeInTheDocument();
  await waitFor(() => expect(expandedRegion()).not.toBeInTheDocument());
}

function expectExpanded() {
  expect(expandedRegion()).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Dock rest timer' })).toBeInTheDocument();
  expect(dockedRegion()).not.toBeInTheDocument();
}

describe('RestTimerBar dock / expand', () => {
  it('a running timer renders expanded by default', () => {
    const { store } = renderRunning();
    expect(store.getState().workout.restTimerDocked).toBe(false);
    expectExpanded();
  });

  it('the dock button docks it and hands focus to the expand button', async () => {
    const { store } = renderRunning();
    fireEvent.click(screen.getByRole('button', { name: 'Dock rest timer' }));
    expect(store.getState().workout.restTimerDocked).toBe(true);
    await expectDocked();
    expect(screen.getByRole('button', { name: 'Expand rest timer' })).toHaveFocus();
    // Same countdown, now in the bar.
    expect(within(dockedRegion()!).getByRole('timer')).toHaveTextContent('1:30');
  });

  it('a downward drag past the threshold docks it', async () => {
    const { store } = renderRunning();
    drag(screen.getByTestId('rest-timer-expanded-surface'), 120);
    expect(store.getState().workout.restTimerDocked).toBe(true);
    await expectDocked();
  });

  it('the expand button expands it', () => {
    const { store } = renderRunning({ docked: true });
    fireEvent.click(screen.getByRole('button', { name: 'Expand rest timer' }));
    expect(store.getState().workout.restTimerDocked).toBe(false);
    expectExpanded();
    expect(screen.getByRole('button', { name: 'Dock rest timer' })).toHaveFocus();
  });

  it('an upward drag past the threshold expands it', () => {
    const { store } = renderRunning({ docked: true });
    drag(screen.getByTestId('rest-timer-docked-surface'), -120);
    expect(store.getState().workout.restTimerDocked).toBe(false);
    expectExpanded();
  });

  it('a short drag does nothing in either state', () => {
    const { store } = renderRunning();
    drag(screen.getByTestId('rest-timer-expanded-surface'), 20);
    expect(store.getState().workout.restTimerDocked).toBe(false);
    expectExpanded();

    act(() => void store.dispatch(setRestTimerDocked(true)));
    drag(screen.getByTestId('rest-timer-docked-surface'), -20);
    expect(store.getState().workout.restTimerDocked).toBe(true);
    expect(dockedRegion()).toBeInTheDocument();
  });

  it('a slow mid-length drag, a wrong-way drag and a sideways drag do nothing', () => {
    const { store } = renderRunning();
    const surface = screen.getByTestId('rest-timer-expanded-surface');

    // 40px over a full second: past the flick minimum but far too slow.
    drag(surface, 40, { durationMs: 1000 });
    expect(store.getState().workout.restTimerDocked).toBe(false);

    drag(surface, -150); // up on the expanded view
    expect(store.getState().workout.restTimerDocked).toBe(false);

    drag(surface, 60, { dx: 200 }); // mostly sideways
    expect(store.getState().workout.restTimerDocked).toBe(false);
    expectExpanded();
  });

  it('a quick short flick past the minimum docks it', () => {
    const { store } = renderRunning();
    // 40px in 40ms = 1 px/ms, above the flick velocity.
    drag(screen.getByTestId('rest-timer-expanded-surface'), 40, { durationMs: 40 });
    expect(store.getState().workout.restTimerDocked).toBe(true);
  });

  it('the click that ends a drag over Skip is swallowed; a plain tap still skips', () => {
    const { store } = renderRunning({ docked: true });
    const skip = within(dockedRegion()!).getByRole('button', { name: 'Skip' });

    drag(skip, -20); // a drag past the slop that starts on Skip, too short to expand
    fireEvent.click(skip);
    expect(store.getState().workout.restTimer.isActive).toBe(true);

    fireEvent.pointerDown(skip, { pointerId: 2, pointerType: 'touch', clientX: 10, clientY: 10 });
    fireEvent.pointerUp(skip, { pointerId: 2, pointerType: 'touch', clientX: 10, clientY: 10 });
    fireEvent.click(skip);
    expect(store.getState().workout.restTimer.isActive).toBe(false);
  });

  it('-15s / +15s / Skip still work in the docked state', () => {
    const { store } = renderRunning({ docked: true });
    const bar = within(dockedRegion()!);

    fireEvent.click(bar.getByRole('button', { name: '+15s' }));
    expect(store.getState().workout.restTimer.timeRemaining).toBe(105);
    expect(bar.getByRole('timer')).toHaveTextContent('1:45');

    fireEvent.click(bar.getByRole('button', { name: '−15s' }));
    expect(store.getState().workout.restTimer.timeRemaining).toBe(90);

    fireEvent.click(bar.getByRole('button', { name: 'Skip' }));
    const { restTimer, activeWorkout } = store.getState().workout;
    expect(restTimer.isActive).toBe(false);
    expect(activeWorkout?.currentSetIndex).toBe(1);
    expect(dockedRegion()).not.toBeInTheDocument();
    expect(screen.getByText('Start rest')).toBeInTheDocument();
  });

  it('a new rest after docking starts docked', async () => {
    const { store } = renderRunning();
    fireEvent.click(screen.getByRole('button', { name: 'Dock rest timer' }));
    await expectDocked(); // let the full-screen view finish leaving
    fireEvent.click(within(dockedRegion()!).getByRole('button', { name: 'Skip' }));
    expect(screen.getByText('Start rest')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Start rest'));
    expect(store.getState().workout.restTimer.isActive).toBe(true);
    expect(dockedRegion()).toBeInTheDocument();
    // Synchronously: the full-screen view never mounts for the new rest.
    expect(expandedRegion()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dock rest timer' })).not.toBeInTheDocument();
  });

  it('keeps counting down and completes the same way while docked', () => {
    vi.useFakeTimers();
    try {
      const { store } = renderBar(createWorkout([threeSetBench()], 0, 1), {
        isActive: true,
        duration: 90,
        timeRemaining: 3,
        targetEndTime: Date.now() + 3000,
      });
      act(() => void store.dispatch(setRestTimerDocked(true)));
      expect(within(dockedRegion()!).getByRole('timer')).toHaveTextContent('0:03');

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(within(dockedRegion()!).getByRole('timer')).toHaveTextContent('0:02');

      act(() => {
        vi.advanceTimersByTime(3000); // reaches 0, then the 1s completion delay
      });
      const { restTimer, activeWorkout } = store.getState().workout;
      expect(restTimer.isActive).toBe(false);
      expect(activeWorkout?.currentSetIndex).toBe(2);
      expect(store.getState().workout.restTimerDocked).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
