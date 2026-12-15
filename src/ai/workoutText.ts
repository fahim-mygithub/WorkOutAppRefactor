/**
 * Parser-format text for workouts the AI writes or reads ("3x8-12 Bench Press
 * @135lbs", supersets joined by " ss "), so a saved workout opens in Build's
 * Text tab the same way a typed one does.
 */
import type { ParsedExercise, ParsedWorkout } from '../parser/types';
import { summaryWeight } from '../lib/compoundRamp';
import { DEFAULT_BAND_LEVEL, DEFAULT_HOLD_SECONDS, cleanMeasure } from '../lib/setMeasure';

/** One exercise as a parser line, from its first set and its set count. */
export function exerciseLine(e: ParsedExercise): string {
  const first = e.sets[0];
  const tag = e.emphasis ? ` [${e.emphasis}]` : '';
  if (!first) return `${e.name}${tag}`;
  // Only what the sets or an explicit pick state — never the name guess, so
  // typed text ("3x1 Plank") is written back the way it was typed.
  const stated = cleanMeasure(e.measure);
  const timed = stated?.metric === 'time' || (stated?.metric !== 'reps' && e.sets.some((s) => (s.time ?? 0) > 0));
  const band = stated?.load === 'band' || (!stated?.load && e.sets.some((s) => s.band != null));
  const reps = timed
    ? `${first.time && first.time > 0 ? first.time : DEFAULT_HOLD_SECONDS}s`
    : typeof first.reps === 'number'
      ? `${first.reps}`
      : `${first.reps.min}-${first.reps.max}`;
  const load = band
    ? ` @band ${first.band ?? DEFAULT_BAND_LEVEL}`
    : stated?.load !== 'bodyweight' && first.weight
      ? ` @${summaryWeight(e.sets.map((s) => s.weight), first.unit ?? 'lbs')}${first.unit ?? 'lbs'}`
      : '';
  return `${e.sets.length}x${reps} ${e.name}${load}${tag}`;
}

/** One superset as a parser line. */
export const supersetLine = (group: readonly ParsedExercise[]): string => group.map(exerciseLine).join(' ss ');

/** The whole workout as parser text: straight sets, then supersets. */
export function workoutText(w: ParsedWorkout): string {
  return [...w.exercises.map(exerciseLine), ...(w.supersets ?? []).map(supersetLine)].join('\n');
}
