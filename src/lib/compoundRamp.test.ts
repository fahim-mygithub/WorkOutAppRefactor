import { describe, expect, it } from 'vitest';
import { isCompoundExercise, rampedWeights, summaryWeight } from './compoundRamp';

describe('rampedWeights', () => {
  it('builds 5% under, at, and 5% over the target', () => {
    expect(rampedWeights(285, 3)).toEqual([270, 285, 300]);
  });

  it('holds the top weight on a 4th set and beyond', () => {
    expect(rampedWeights(360, 4)).toEqual([340, 360, 380, 380]);
    expect(rampedWeights(225, 5)).toEqual([215, 225, 235, 235, 235]);
  });

  it('snaps kg to 2.5', () => {
    expect(rampedWeights(100, 3, 'kg')).toEqual([95, 100, 105]);
  });

  it('leaves single sets and unloaded sets flat', () => {
    expect(rampedWeights(285, 1)).toEqual([285]);
    expect(rampedWeights(0, 3)).toEqual([0, 0, 0]);
  });

  it('never makes the first set heavier than the target', () => {
    expect(rampedWeights(5, 3)).toEqual([5, 5, 5]);
  });
});

describe('isCompoundExercise', () => {
  it.each([
    'Barbell Hip Thrust', 'Leg Press', 'Bulgarian Split Squat', 'Barbell Back Squat',
    'Romanian Deadlift', 'Barbell Bench Press', 'Overhead Press', 'Seated Cable Row', 'Lat Pulldown',
    'Low Incline Dumbbell Press', 'Incline Barbell Press', 'Machine Neutral Overhead Press', 'Hack Squat', 'Weighted Pull Ups',
  ])('%s is a compound', (name) => expect(isCompoundExercise(name)).toBe(true));

  it.each([
    'Leg Press Calf Raise', 'Leg Extension', 'Lying Leg Curl', 'Hip Adduction Machine',
    'Reverse Pec Deck', 'Dumbbell Wrist Curl', 'Dumbbell Head Pinch Hold', 'Cable Lateral Raise',
    'Cable Rope Overhead Tricep Extension', 'Pallof Press', 'Cable Single Arm Pushdown', 'Assisted Pull Ups',
  ])('%s is an accessory', (name) => expect(isCompoundExercise(name)).toBe(false));
});

describe('summaryWeight', () => {
  it('names the target of a ramp', () => {
    expect(summaryWeight([270, 285, 300])).toBe(285);
    expect(summaryWeight([340, 360, 380, 380])).toBe(360);
  });

  it('falls back to the first set for anything else', () => {
    expect(summaryWeight([135, 135, 135])).toBe(135);
    expect(summaryWeight([100, 90, 80])).toBe(100);
    expect(summaryWeight([135])).toBe(135);
  });
});
