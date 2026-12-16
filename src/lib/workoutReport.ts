/**
 * A finished session as a set-by-set report: the one shape behind the History
 * detail sheet, the share picture and the share text, so all three agree.
 *
 * The workout summary only stores per-exercise totals; the sets live in
 * separate exercise-history records saved together, with no order of their own.
 * `buildWorkoutReport` lines them back up with the summary's exercise order.
 */
import type { ExerciseHistory, PerformedSet, WorkoutSummary } from '../types/exerciseHistory';
import type { ExerciseEmphasis } from '../types/exercise';
import { formatSeconds } from './setMeasure';

export interface ReportExercise {
  key: string;
  exerciseId: string;
  name: string;
  notes?: string;
  emphasis?: ExerciseEmphasis;
  muscleGroup: string;
  volume: number;
  /** Heading over the set readouts: "Weight & reps", "Time"… */
  setsLabel: string;
  /** One readout per logged set. Empty when only totals were saved. */
  sets: string[];
  /** Totals line, used in place of the sets when there are none. */
  totals: string;
}

const num = (n: number): string => (Math.round(n * 100) / 100).toLocaleString('en-US');
const plural = (n: number, word: string): string => `${num(n)} ${word}${n === 1 ? '' : 's'}`;

/** "180 lb × 8 reps", "Band 3 × 12 reps", "25 lb × 30s", "8 reps". */
export function formatReportSet(set: Partial<PerformedSet>): string {
  const count = (set.time ?? 0) > 0 ? formatSeconds(set.time!) : plural(set.actualReps ?? 0, 'rep');
  if (set.band != null) return `Band ${num(set.band)} × ${count}`;
  if ((set.weight ?? 0) > 0) return `${num(set.weight!)} ${set.unit === 'kg' ? 'kg' : 'lb'} × ${count}`;
  return count;
}

function setsLabel(sets: readonly PerformedSet[]): string {
  const count = sets.some((s) => (s.time ?? 0) > 0) ? 'time' : 'reps';
  const load = sets.some((s) => s.band != null)
    ? 'Band'
    : sets.some((s) => (s.weight ?? 0) > 0)
      ? 'Weight'
      : null;
  return load ? `${load} & ${count}` : count === 'time' ? 'Time' : 'Reps';
}

export function buildWorkoutReport(
  workout: Pick<WorkoutSummary, 'exercisesSummary'>,
  histories: readonly ExerciseHistory[],
): ReportExercise[] {
  const left = [...histories];
  const take = (match: (h: ExerciseHistory) => boolean): ExerciseHistory | undefined => {
    const i = left.findIndex(match);
    return i < 0 ? undefined : left.splice(i, 1)[0];
  };

  const fromHistory = (h: ExerciseHistory, key: string): ReportExercise => {
    const sets = [...(h.sets ?? [])]
      .filter((s) => s.completed !== false)
      .sort((a, b) => a.setNumber - b.setNumber);
    return {
      key,
      exerciseId: h.exerciseId,
      name: h.customTitle || h.exerciseName,
      notes: h.notes?.trim() || undefined,
      emphasis: h.emphasis,
      muscleGroup: (h.muscleGroups ?? []).join(','),
      volume: sets.reduce((n, s) => n + (s.weight || 0) * (s.actualReps || 0), 0),
      setsLabel: setsLabel(sets),
      sets: sets.map(formatReportSet),
      totals: plural(sets.length, 'set'),
    };
  };

  const out: ReportExercise[] = [];
  (workout.exercisesSummary ?? []).forEach((s, i) => {
    const key = `${s.exerciseId}-${i}`;
    const same = (h: ExerciseHistory) => h.exerciseId === s.exerciseId;
    // The same lift can appear twice (top set, then back-offs): totals tell them apart.
    const h =
      take((x) => same(x) && x.sets?.length === s.sets && x.totalVolume === s.volume) ??
      take((x) => same(x) && s.sets > 0);
    if (h) {
      const ex = fromHistory(h, key);
      out.push({ ...ex, emphasis: ex.emphasis ?? s.emphasis });
    } else if (s.sets > 0) {
      out.push({
        key,
        exerciseId: s.exerciseId,
        name: s.exerciseName,
        emphasis: s.emphasis,
        muscleGroup: '',
        volume: s.volume,
        setsLabel: '',
        sets: [],
        totals: [
          plural(s.sets, 'set'),
          ...(s.reps > 0 ? [`${plural(Math.round(s.reps / s.sets), 'rep')} avg`] : []),
        ].join(' · '),
      });
    }
  });
  // Logged but missing from the summary (older or hand-edited sessions).
  left.forEach((h, i) => out.push(fromHistory(h, `${h.exerciseId}-extra-${i}`)));
  return out;
}

/** The report as plain text, for pasting into a chat. */
export function workoutReportText(
  heading: { name: string; date: string; stats: readonly { label: string; value: string }[] },
  exercises: readonly ReportExercise[],
  includeNotes = true,
): string {
  const blocks = exercises.map((ex) =>
    [
      ex.name,
      ...(includeNotes && ex.notes ? [ex.notes] : []),
      ...(ex.sets.length ? ex.sets.map((s, i) => `${i + 1}. ${s}`) : [ex.totals]),
    ].join('\n'),
  );
  const top = [
    heading.name,
    heading.date,
    heading.stats.map((s) => `${s.label}: ${s.value}`).join(' · '),
  ].join('\n');
  return [top, ...blocks].join('\n\n');
}
