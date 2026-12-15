import { describe, expect, it } from 'vitest';
import { DEFAULT_HOLD_SECONDS, holdSeconds } from './setMeasure';

describe('holdSeconds', () => {
  it('uses the set\'s own seconds first', () => {
    expect(holdSeconds({ time: 20, reps: 1 })).toBe(20);
  });

  it('reads a hold\'s rep target as seconds ("2x15-20 Head Pinch Hold")', () => {
    expect(holdSeconds({ reps: 15, repMin: 15 })).toBe(15);
    expect(holdSeconds({ reps: { min: 15, max: 20 } })).toBe(15);
    expect(holdSeconds({ reps: 45 })).toBe(45);
  });

  it('falls back to the default for the parser placeholder or nothing', () => {
    expect(holdSeconds({ reps: 1 })).toBe(DEFAULT_HOLD_SECONDS);
    expect(holdSeconds({ reps: 0 })).toBe(DEFAULT_HOLD_SECONDS);
    expect(holdSeconds(undefined)).toBe(DEFAULT_HOLD_SECONDS);
  });
});
