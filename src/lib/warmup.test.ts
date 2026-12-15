import { describe, expect, it } from 'vitest';
import type { WorkoutExercise } from '@/types/exercise';
import { isRepeatLift, warmupSets } from './warmup';

const lift = (name: string, reps: number, extra: object = {}, set: object = {}) =>
  ({
    id: name,
    exercise: { id: name, name, equipment: 'Unknown' },
    sets: [0, 1, 2].map((i) => ({ id: `s${i}`, reps, weight: 100, unit: 'lbs', completed: false, ...set })),
    ...extra,
  }) as unknown as WorkoutExercise;

const show = (ex: WorkoutExercise, w: number) => warmupSets(ex, w).map((s) => `${s.weight}x${s.reps}`);

describe('warmupSets', () => {
  it('builds to a heavy top set', () => {
    expect(show(lift('Barbell Bench Press', 2), 235)).toEqual(['135x5', '185x3', '215x1']);
  });
  it('uses two sets and no single for higher reps', () => {
    expect(show(lift('Barbell Hip Thrust', 10), 270)).toEqual(['135x8', '205x4']);
  });
  it('judges a rep range by its floor', () => {
    expect(show(lift('Low Incline Dumbbell Press', 6, {}, { repMin: 6, repMax: 10 }), 70)).toEqual(['40x5', '55x3', '65x1']);
  });
  it('adds a lighter opener for very heavy lifts', () => {
    expect(show(lift('Leg Press', 10), 380)).toEqual(['135x8', '190x8', '285x4']);
  });
  it('never goes below the bar', () => {
    expect(show(lift('Barbell Overhead Press', 5), 65)).toEqual(['45x5', '50x3', '60x1']);
    expect(show(lift('Barbell Back Squat', 5), 45)).toEqual([]);
  });
  it('snaps kg to 2.5', () => {
    expect(show(lift('Barbell Back Squat', 5, {}, { unit: 'kg' }), 100)).toEqual(['57.5x5', '77.5x3', '92.5x1']);
  });
  it('starts weighted pull-ups at bodyweight', () => {
    expect(show(lift('Weighted Pull Ups', 5), 45)).toEqual(['0x5', '25x3']);
  });
  it.each(['Cable Lateral Raise', 'EZ Bar Preacher Curl', 'Dumbbell Head Pinch Hold', 'Assisted Pull Ups'])(
    'shows nothing for %s', (name) => expect(show(lift(name, 8), 60)).toEqual([]),
  );
  it('shows nothing without a weight or once a set is logged', () => {
    expect(show(lift('Leg Press', 10), 0)).toEqual([]);
    expect(show(lift('Leg Press', 10, {}, { completed: true }), 200)).toEqual([]);
  });
});

describe('isRepeatLift', () => {
  const list = [
    lift('Barbell Bench Press - Top Set', 2),
    lift('Incline Dumbbell Press', 8),
    lift('Barbell Bench Press - Back-offs', 5),
  ];
  it('is true only for a later card of the same lift', () => {
    expect([0, 1, 2].map((i) => isRepeatLift(list, i))).toEqual([false, false, true]);
  });
});
