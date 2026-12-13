import { describe, expect, it } from 'vitest';
import {
  applyMeasureToSets,
  cleanMeasure,
  formatPerformedSet,
  formatSeconds,
  formatSetCompact,
  inferMeasureFromName,
  measureOf,
} from './setMeasure';
import { WorkoutParser } from '../parser/workoutParser';
import { workoutText } from '../ai/workoutText';

describe('inferMeasureFromName', () => {
  it('reads planks and holds as timed', () => {
    expect(inferMeasureFromName('Plank', 'Bodyweight')).toEqual({ metric: 'time', load: 'bodyweight' });
    expect(inferMeasureFromName('Wall Sit')).toEqual({ metric: 'time', load: 'bodyweight' });
    expect(inferMeasureFromName('Dead Hang', 'Pull-up bar')).toEqual({ metric: 'time', load: 'bodyweight' });
  });

  it('keeps a loaded hold on weight', () => {
    expect(inferMeasureFromName('Dumbbell Head Grip Hold', 'Dumbbell')).toEqual({ metric: 'time', load: 'weight' });
  });

  it('reads bands as band-loaded', () => {
    expect(inferMeasureFromName('Band Pull Apart', 'Resistance Band')).toEqual({ metric: 'reps', load: 'band' });
  });

  it('leaves ordinary lifts and olympic hang lifts as reps × weight', () => {
    expect(inferMeasureFromName('Bench Press', 'Barbell')).toEqual({ metric: 'reps', load: 'weight' });
    expect(inferMeasureFromName('Hang Power Clean', 'Barbell')).toEqual({ metric: 'reps', load: 'weight' });
    expect(inferMeasureFromName('Hanging Leg Raise')).toEqual({ metric: 'reps', load: 'weight' });
    // A reps bodyweight move keeps its weight field (0 = bodyweight).
    expect(inferMeasureFromName('Push Up', 'Bodyweight')).toEqual({ metric: 'reps', load: 'weight' });
  });
});

describe('measureOf', () => {
  it('prefers the explicit measure, field by field', () => {
    const ex = { name: 'Plank', measure: { metric: 'reps' as const }, sets: [] };
    expect(measureOf(ex)).toEqual({ metric: 'reps', load: 'weight' });
  });

  it('reads timed and band sets from the sets themselves', () => {
    expect(measureOf({ exercise: { name: 'Mystery' }, sets: [{ time: 30 }] }).metric).toBe('time');
    expect(measureOf({ exercise: { name: 'Mystery' }, sets: [{ band: 2 }] }).load).toBe('band');
  });

  it('defaults to reps × weight', () => {
    expect(measureOf(null)).toEqual({ metric: 'reps', load: 'weight' });
    expect(measureOf({ exercise: { name: 'Squat', equipment: 'Barbell' }, sets: [{ weight: 225 }] })).toEqual({
      metric: 'reps',
      load: 'weight',
    });
  });

  it('ignores garbage stored measures', () => {
    expect(cleanMeasure({ metric: 'laps', load: 42 })).toBeUndefined();
    expect(cleanMeasure({ metric: 'time', load: 'nope' })).toEqual({ metric: 'time' });
  });
});

describe('applyMeasureToSets', () => {
  it('gives sets seconds and drops pounds when switched to a timed band hold', () => {
    const out = applyMeasureToSets([{ reps: 10, weight: 50, unit: 'lbs' }], { metric: 'time', load: 'band' });
    expect(out[0]).toEqual({ reps: 10, time: 30, band: 1 });
  });

  it('gives a hold a real rep count back when switched to reps', () => {
    const out = applyMeasureToSets([{ reps: 1, time: 45 }], { metric: 'reps', load: 'weight' });
    expect(out[0]).toEqual({ reps: 10 });
  });

  it('carries the previous set’s seconds forward', () => {
    const out = applyMeasureToSets([{ reps: 0, time: 40 }, { reps: 0 }], { metric: 'time', load: 'bodyweight' });
    expect(out[1].time).toBe(40);
  });
});

describe('formatting', () => {
  it('formats compact set chips', () => {
    expect(formatSetCompact({ reps: 8, weight: 135 }, { metric: 'reps', load: 'weight' })).toBe('8×135');
    expect(formatSetCompact({ time: 30, weight: 25 }, { metric: 'time', load: 'weight' })).toBe('30s×25');
    expect(formatSetCompact({ time: 45 }, { metric: 'time', load: 'bodyweight' })).toBe('45s');
    expect(formatSetCompact({ reps: 12, band: 3 }, { metric: 'reps', load: 'band' })).toBe('12×B3');
  });

  it('formats logged history sets', () => {
    expect(formatPerformedSet({ actualReps: 8, weight: 135 })).toBe('135×8');
    expect(formatPerformedSet({ actualReps: 0, weight: 25, time: 30 })).toBe('25×30s');
    expect(formatPerformedSet({ actualReps: 0, weight: 0, time: 90 })).toBe('1:30');
    expect(formatPerformedSet({ actualReps: 12, weight: 0, band: 3 })).toBe('B3×12');
    expect(formatPerformedSet({ actualReps: 15, weight: 0 })).toBe('15 reps');
  });

  it('formats seconds', () => {
    expect(formatSeconds(5)).toBe('5s');
    expect(formatSeconds(65)).toBe('1:05');
  });
});

describe('workout text: seconds and bands', () => {
  const parse = (text: string) => {
    const result = new WorkoutParser().parse(text);
    expect(result.success).toBe(true);
    return result.workout!.exercises;
  };

  it('parses "3x30s Plank" as a timed hold', () => {
    const [ex] = parse('3x30s Plank');
    expect(ex.name).toBe('Plank');
    expect(ex.sets).toHaveLength(3);
    expect(ex.sets[0]).toMatchObject({ time: 30 });
    expect(ex.measure).toEqual({ metric: 'time' });
  });

  it('parses a weighted hold with "sec" and a load', () => {
    const [ex] = parse('Dumbbell Head Grip Hold 3x45 sec @25lbs');
    expect(ex.name).toBe('Dumbbell Head Grip Hold');
    expect(ex.sets[0]).toMatchObject({ time: 45, weight: 25, unit: 'lbs' });
  });

  it('parses "@band 3" as band tension, not pounds', () => {
    const [ex] = parse('3x12 Band Pull Apart @band 3');
    expect(ex.name).toBe('Band Pull Apart');
    expect(ex.sets[0]).toEqual({ reps: 12, band: 3 });
    expect(ex.measure).toEqual({ load: 'band' });
  });

  it('does not mistake a name starting with S for seconds', () => {
    const [ex] = parse('3x10 Shrugs @135lbs');
    expect(ex.name).toBe('Shrugs');
    expect(ex.sets[0]).toMatchObject({ reps: 10, weight: 135 });
  });

  it('round-trips through workout text', () => {
    const text = '3x30s Dumbbell Head Grip Hold @25lbs\n3x12 Band Pull Apart @band 3\n2x45s Plank';
    const exercises = parse(text);
    expect(workoutText({ exercises, supersets: [] })).toBe(text);
  });
});
