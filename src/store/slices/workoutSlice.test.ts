import { describe, it, expect } from 'vitest';
import reducer, {
  adjustRestTimer,
  endWorkout,
  setRestTimerDocked,
  startRestTimer,
  startWorkout,
  stopRestTimer,
  type WorkoutState,
} from './workoutSlice';

const init = (): WorkoutState => reducer(undefined, { type: '@@init' });

describe('workoutSlice rest-timer dock choice', () => {
  it('defaults to expanded (not docked)', () => {
    expect(init().restTimerDocked).toBe(false);
  });

  it('setRestTimerDocked toggles the choice without touching the countdown', () => {
    const running = reducer(init(), startRestTimer({ duration: 90 }));
    const docked = reducer(running, setRestTimerDocked(true));
    expect(docked.restTimerDocked).toBe(true);
    expect(docked.restTimer).toEqual(running.restTimer);

    const expanded = reducer(docked, setRestTimerDocked(false));
    expect(expanded.restTimerDocked).toBe(false);
    expect(expanded.restTimer).toEqual(running.restTimer);
  });

  it('the choice outlives a rest: stop, adjust and a new start keep it', () => {
    let s = reducer(init(), startRestTimer({ duration: 60 }));
    s = reducer(s, setRestTimerDocked(true));
    s = reducer(s, adjustRestTimer(15));
    expect(s.restTimerDocked).toBe(true);
    s = reducer(s, stopRestTimer());
    expect(s.restTimerDocked).toBe(true);
    s = reducer(s, startRestTimer({ duration: 120 }));
    expect(s.restTimer.isActive).toBe(true);
    expect(s.restTimerDocked).toBe(true);
  });

  it('the choice is kept for the session across workouts', () => {
    let s = reducer(init(), startWorkout({ name: 'A', exercises: [] }));
    s = reducer(s, setRestTimerDocked(true));
    s = reducer(s, endWorkout());
    s = reducer(s, startWorkout({ name: 'B', exercises: [] }));
    expect(s.restTimerDocked).toBe(true);
  });
});
