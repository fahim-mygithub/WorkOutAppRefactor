/**
 * Seed data for the demo build. Dispatches a believable in-memory profile +
 * stats so the published demo isn't empty, and supplies a few past workouts that
 * the Home calendar / streak / stats read (via the demo-guarded
 * ExerciseHistoryService.getWorkoutHistory). All RAM-only — nothing persists.
 */
import type { AppDispatch } from '../store';
import { setProfile, updateStats } from '../store/slices/userSlice';
import type { ExerciseHistory, PerformedSet, WorkoutSummary } from '../types/exerciseHistory';
import { DEMO_UID, DEMO_USER } from './demo';

const DAY_MS = 24 * 60 * 60 * 1000;

type DemoLift = {
  id: string;
  name: string;
  muscles: string[];
  notes?: string;
  /** [weight, reps], or [weight, 0, seconds] for a hold. */
  sets: [number, number, number?][];
};

const bench: DemoLift = {
  id: 'exercise-1335', name: 'Barbell Bench Press', muscles: ['Chest'],
  notes: 'Pause on the chest, then press.', sets: [[185, 8], [195, 8], [205, 6]],
};
const lateral: DemoLift = {
  id: 'exercise-980', name: 'Dumbbell Lateral Raise', muscles: ['Shoulders'], sets: [[25, 15], [25, 14], [25, 12]],
};
const press: DemoLift = {
  id: 'exercise-983', name: 'Dumbbell Seated Overhead Press', muscles: ['Shoulders'], sets: [[60, 10], [60, 9], [65, 7]],
};
const pullUps: DemoLift = {
  id: 'exercise-177', name: 'Pull Ups', muscles: ['Lats'], sets: [[0, 10], [0, 9], [0, 7]],
};
const curl: DemoLift = {
  id: 'exercise-1', name: 'Barbell Curl', muscles: ['Biceps'], sets: [[75, 12], [75, 10], [80, 8]],
};
const hold: DemoLift = {
  id: 'demo-grip-hold', name: 'Dumbbell Head Grip Hold', muscles: ['Forearms'], sets: [[25, 0, 40], [25, 0, 30]],
};
const squat: DemoLift = {
  id: 'exercise-546', name: 'Barbell Squat', muscles: ['Quads'], sets: [[245, 6], [255, 6], [270, 5]],
};
const rdl: DemoLift = {
  id: 'exercise-240', name: 'Barbell Romanian Deadlift', muscles: ['Hamstrings'], sets: [[205, 10], [215, 8], [225, 8]],
};

const DEMO_SESSIONS: DemoLift[][] = [
  [bench, press, lateral],
  [pullUps, curl, hold],
  [squat, rdl],
  [bench, pullUps, lateral, curl],
  [squat, bench, pullUps],
];

const demoSets = (lift: DemoLift): PerformedSet[] =>
  lift.sets.map(([weight, reps, time], i) => ({
    setNumber: i + 1,
    targetReps: reps,
    actualReps: reps,
    weight,
    unit: 'lbs',
    completed: true,
    ...(time ? { time } : {}),
  }));

const volumeOf = (lift: DemoLift) => lift.sets.reduce((n, [w, r]) => n + w * r, 0);
const repsOf = (lift: DemoLift) => lift.sets.reduce((n, [, r]) => n + r, 0);

/** The set-by-set records behind one demo workout. */
export function getDemoExerciseHistory(workoutId: string): ExerciseHistory[] {
  const workout = getDemoWorkoutHistory().find((w) => w.id === workoutId);
  const lifts = DEMO_SESSIONS[Number(workoutId.replace('demo-workout-', ''))];
  if (!workout || !lifts) return [];
  return lifts.map((lift) => ({
    id: `${workoutId}-${lift.id}`,
    userId: DEMO_UID,
    exerciseId: lift.id,
    exerciseName: lift.name,
    workoutId,
    workoutName: workout.name,
    workoutDate: workout.endTime,
    sets: demoSets(lift),
    configuration: '',
    muscleGroups: lift.muscles,
    equipment: '',
    totalVolume: volumeOf(lift),
    ...(lift.notes ? { notes: lift.notes } : {}),
  }));
}

/**
 * A handful of recent workouts for the demo account. Days 1/2/3 are consecutive
 * (a 3-day streak ending yesterday), with two more earlier in the week so the
 * calendar shows activity. TODAY is intentionally left free so the active plan's
 * "Today" workout still surfaces with a Start button (a logged-today workout
 * would otherwise mask it). Shape mirrors home-calendar-showcase.tsx.
 */
export function getDemoWorkoutHistory(): WorkoutSummary[] {
  const now = Date.now();
  const names = ['Push Day', 'Pull Day', 'Leg Day', 'Upper Body', 'Full Body'];
  const dayOffsets = [1, 2, 3, 5, 7];

  return dayOffsets.map((offset, i) => {
    const lifts = DEMO_SESSIONS[i];
    const end = new Date(now - offset * DAY_MS);
    const start = new Date(end.getTime() - (50 + i * 5) * 60 * 1000);
    return {
      id: `demo-workout-${i}`,
      userId: DEMO_UID,
      name: names[i % names.length],
      startTime: start,
      endTime: end,
      duration: 50 + i * 5,
      totalExercises: lifts.length,
      totalSets: lifts.reduce((n, l) => n + l.sets.length, 0),
      totalReps: lifts.reduce((n, l) => n + repsOf(l), 0),
      totalVolume: lifts.reduce((n, l) => n + volumeOf(l), 0),
      exercisesSummary: lifts.map((l) => ({
        exerciseId: l.id,
        exerciseName: l.name,
        sets: l.sets.length,
        reps: repsOf(l),
        volume: volumeOf(l),
      })),
    };
  });
}

/** Dispatch the demo identity + lifetime stats into the in-memory store. */
export function seedDemoState(dispatch: AppDispatch): void {
  const now = Date.now();

  dispatch(
    setProfile({
      uid: DEMO_USER.uid,
      email: DEMO_USER.email,
      displayName: DEMO_USER.displayName,
      createdAt: new Date(now - 30 * DAY_MS).toISOString(),
      lastActiveAt: new Date(now).toISOString(),
    }),
  );

  dispatch(
    updateStats({
      totalWorkouts: 5,
      totalWorkoutTime: 270,
      totalSets: 92,
      totalReps: 720,
      totalWeightLifted: 48000,
      currentStreak: 3,
      favoriteExercises: ['Barbell Bench Press', 'Back Squat', 'Deadlift'],
      lastWorkoutDate: new Date(now).toISOString(),
    }),
  );
}
