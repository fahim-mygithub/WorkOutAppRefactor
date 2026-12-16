import { describe, expect, it } from 'vitest';
import { buildWorkoutReport, formatReportSet, workoutReportText } from './workoutReport';
import { wrapText } from './workoutReportImage';
import type { ExerciseHistory } from '../types/exerciseHistory';

const history = (id: string, sets: [number, number][], extra: Partial<ExerciseHistory> = {}): ExerciseHistory => ({
  id: `${id}-${sets.length}`,
  userId: 'u',
  exerciseId: id,
  exerciseName: id,
  workoutDate: new Date(0),
  sets: sets.map(([weight, reps], i) => ({
    setNumber: i + 1, targetReps: reps, actualReps: reps, weight, unit: 'lbs', completed: true,
  })),
  configuration: '',
  muscleGroups: [],
  equipment: '',
  totalVolume: sets.reduce((n, [w, r]) => n + w * r, 0),
  ...extra,
});
const summary = (id: string, sets: number, reps: number, volume: number) => ({
  exerciseId: id, exerciseName: id, sets, reps, volume,
});

describe('formatReportSet', () => {
  it('reads weight, bodyweight, holds and bands', () => {
    expect(formatReportSet({ weight: 180, actualReps: 8, unit: 'lbs' })).toBe('180 lb × 8 reps');
    expect(formatReportSet({ weight: 82.5, actualReps: 1, unit: 'kg' })).toBe('82.5 kg × 1 rep');
    expect(formatReportSet({ weight: 0, actualReps: 9 })).toBe('9 reps');
    expect(formatReportSet({ weight: 25, actualReps: 0, time: 40, unit: 'lbs' })).toBe('25 lb × 40s');
    expect(formatReportSet({ weight: 0, actualReps: 12, band: 3 })).toBe('Band 3 × 12 reps');
  });
});

describe('buildWorkoutReport', () => {
  it('follows the workout order, not the order the records come back in', () => {
    const out = buildWorkoutReport(
      { exercisesSummary: [summary('bench', 1, 8, 1440), summary('row', 1, 10, 1000)] },
      [history('row', [[100, 10]]), history('bench', [[180, 8]])],
    );
    expect(out.map((e) => e.name)).toEqual(['bench', 'row']);
  });

  it('keeps a top set and back-offs of the same lift apart', () => {
    const out = buildWorkoutReport(
      { exercisesSummary: [summary('bench', 1, 3, 705), summary('bench', 2, 10, 2050)] },
      [history('bench', [[205, 5], [205, 5]]), history('bench', [[235, 3]])],
    );
    expect(out.map((e) => e.sets)).toEqual([['235 lb × 3 reps'], ['205 lb × 5 reps', '205 lb × 5 reps']]);
  });

  it('drops exercises nobody logged and keeps totals when sets are missing', () => {
    const out = buildWorkoutReport(
      { exercisesSummary: [summary('skipped', 0, 0, 0), summary('old', 3, 30, 3000)] },
      [],
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ name: 'old', sets: [], totals: '3 sets · 10 reps avg' });
  });
});

it('writes the report as text, with notes optional', () => {
  const ex = buildWorkoutReport({ exercisesSummary: [] }, [history('bench', [[180, 8]], { notes: 'Easy' })]);
  const head = { name: 'Push', date: 'Dec 16', stats: [{ label: 'Sets', value: '1' }] };
  expect(workoutReportText(head, ex)).toBe('Push\nDec 16\nSets: 1\n\nbench\nEasy\n1. 180 lb × 8 reps');
  expect(workoutReportText(head, ex, false)).not.toContain('Easy');
});

it('wraps text to a width and splits words that are too long', () => {
  expect(wrapText((s) => s.length, 'one two three\nabcdefghij', 8)).toEqual(['one two', 'three', 'abcdefgh', 'ij']);
});
