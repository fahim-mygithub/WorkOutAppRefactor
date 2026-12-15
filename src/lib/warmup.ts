import type { WorkoutExercise } from '@/types/exercise';
import { isCompoundExercise } from './compoundRamp';
import { DEFAULT_BAR_WEIGHTS, guessLoad } from './loadCalculator';
import { prescribedFloor } from './progression/setPrescription';
import { measureOf } from './setMeasure';

/**
 * Warm-up sets for compound lifts, worked out from the first working set.
 * Guidance only: they are never logged and never count as volume.
 */
export interface WarmupSet {
  /** Load in `unit`; 0 = bodyweight. */
  weight: number;
  reps: number;
  unit: 'lbs' | 'kg';
}

/** [fraction of the first working set, reps]. 235 → 135×5, 185×3, 215×1. */
const HEAVY: ReadonlyArray<[number, number]> = [[0.575, 5], [0.785, 3], [0.915, 1]];
/** Higher-rep work is lighter, so it needs less of a build-up and no single. */
const MODERATE: ReadonlyArray<[number, number]> = [[0.5, 8], [0.75, 4]];
/** Added load on pull-ups and dips: your own body is the first warm-up. */
const ADDED_LOAD: ReadonlyArray<[number, number]> = [[0, 5], [0.5, 3]];
/** One lighter opener once the working weight makes the first jump a big one. */
const OPENER: [number, number] = [0.35, 8];
const OPENER_FROM = { lbs: 315, kg: 140 } as const;

const HEAVY_REPS = 6;
const STEP = { lbs: 5, kg: 2.5 } as const;

const BODYWEIGHT_LIFT = /\b(pull[- ]?ups?|chin[- ]?ups?|dips?)\b/i;

/** Warm-up sets before `workingWeight`; empty when there is nothing to show. */
export function warmupSets(ex: WorkoutExercise, workingWeight: number): WarmupSet[] {
  const first = ex.sets?.[0];
  const name = ex.customTitle || ex.exercise?.name || '';
  if (!first || !(workingWeight > 0)) return [];
  if (ex.sets.some((s) => s.completed)) return [];
  const measure = measureOf(ex);
  if (measure.metric !== 'reps' || measure.load !== 'weight') return [];
  if (!isCompoundExercise(name)) return [];

  const unit = first.unit === 'kg' ? 'kg' : 'lbs';
  const step = STEP[unit];
  const addedLoad = BODYWEIGHT_LIFT.test(name) && !/\bmachine\b/i.test(name);

  let ladder = MODERATE;
  if (addedLoad) ladder = ADDED_LOAD;
  else {
    if (prescribedFloor(first) <= HEAVY_REPS) ladder = HEAVY;
    if (workingWeight >= OPENER_FROM[unit]) ladder = [OPENER, ...ladder];
  }

  // A bar can't be loaded lighter than itself.
  const guess = addedLoad ? null : guessLoad({ name, equipment: ex.exercise?.equipment });
  const floor = addedLoad ? 0 : guess?.kind === 'barbell' ? DEFAULT_BAR_WEIGHTS[unit][guess.bar] : step;

  const out: WarmupSet[] = [];
  for (const [fraction, reps] of ladder) {
    const weight = Math.max(floor, Math.round((workingWeight * fraction) / step) * step);
    const last = out[out.length - 1];
    if (weight >= workingWeight || (last && weight <= last.weight)) continue;
    out.push({ weight, reps, unit });
  }
  return out;
}

/** "Barbell Bench Press - Back-offs" → "barbell bench press". */
const liftKey = (ex: WorkoutExercise) =>
  (ex.customTitle || ex.exercise?.name || '').split(/\s+[-–—]\s+|\s*\(/)[0].trim().toLowerCase();

/** True when an earlier exercise in the workout is the same lift (top set, then back-offs). */
export function isRepeatLift(exercises: readonly WorkoutExercise[], index: number): boolean {
  const key = exercises[index] ? liftKey(exercises[index]) : '';
  return key !== '' && exercises.slice(0, index).some((e) => liftKey(e) === key);
}
